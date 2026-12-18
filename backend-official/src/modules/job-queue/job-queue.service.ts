import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Job } from '@/modules/job-queue/entities/job.entity';

export interface JobHandlerOptions<P = object> {
    //gọi khi việc đã hết số lần thử và chuyển sang failed (ví dụ để đánh dấu trạng thái ở bảng nghiệp vụ)
    onFinalFailure?: (payload: P, error: Error) => Promise<void> | void;
}

interface RegisteredHandler extends JobHandlerOptions {
    handle: (payload: object) => Promise<void>;
}

const DEFAULT_POLL_MS = 2000;
const DEFAULT_BACKOFF_SECONDS = 30;
const STUCK_AFTER_MINUTES = 5;

@Injectable()
export class JobQueueService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(JobQueueService.name);
    private readonly handlers = new Map<string, RegisteredHandler>();
    private timer: NodeJS.Timeout | null = null;
    private busy = false;
    private ticks = 0;

    constructor(
        @InjectRepository(Job)
        private readonly jobRepo: Repository<Job>,
        private readonly dataSource: DataSource,
        private readonly configService: ConfigService,
    ) {}

    register<P extends object>(type: string, handle: (payload: P) => Promise<void>, options: JobHandlerOptions<P> = {}): void {
        this.handlers.set(type, { handle, ...options } as RegisteredHandler);
    }

    async enqueue(
        type: string,
        payload: object,
        options: { maxAttempts?: number; delaySeconds?: number } = {},
    ): Promise<Job> {
        const job = this.jobRepo.create({
            type,
            payload,
            status: 'pending',
            attempts: 0,
            maxAttempts: options.maxAttempts ?? 3,
            runAt: new Date(Date.now() + (options.delaySeconds ?? 0) * 1000),
        });
        return this.jobRepo.save(job);
    }

    async onModuleInit(): Promise<void> {
        if (this.configService.get<string>('JOB_WORKER_ENABLED') === 'false') {
            this.logger.warn('Job worker bị tắt (JOB_WORKER_ENABLED=false)');
            return;
        }
        try {
            await this.recoverStuck(0);
        } catch (error) {
            this.logger.error(`Không khôi phục được việc dở: ${(error as Error).message}`);
        }
        const pollMs = Number(this.configService.get<string>('JOB_POLL_MS') ?? DEFAULT_POLL_MS);
        this.timer = setInterval(() => void this.tick(), pollMs);
        this.timer.unref?.();
    }

    onModuleDestroy(): void {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
    }

    //đưa các việc đang xử lý dở (máy chủ tắt giữa chừng) về pending để chạy lại
    async recoverStuck(olderThanMinutes: number = STUCK_AFTER_MINUTES): Promise<number> {
        const result = await this.dataSource.query(
            `UPDATE job_queue SET status = 'pending', "lockedAt" = NULL, "updatedAt" = now()
             WHERE status = 'processing' AND "lockedAt" < now() - ($1 || ' minutes')::interval
             RETURNING id`,
            [String(olderThanMinutes)],
        );
        const rows: object[] = Array.isArray(result?.[0]) ? result[0] : result;
        if (rows.length > 0) this.logger.warn(`Khôi phục ${rows.length} việc đang xử lý dở`);
        return rows.length;
    }

    //lấy một việc đến hạn; FOR UPDATE SKIP LOCKED để nhiều tiến trình không lấy trùng
    async claimNext(): Promise<Job | null> {
        const result = await this.dataSource.query(
            `UPDATE job_queue SET status = 'processing', "lockedAt" = now(), attempts = attempts + 1, "updatedAt" = now()
             WHERE id = (
                 SELECT id FROM job_queue
                 WHERE status = 'pending' AND "runAt" <= now()
                 ORDER BY "runAt", id
                 FOR UPDATE SKIP LOCKED
                 LIMIT 1
             )
             RETURNING *`,
        );
        const rows: Job[] = Array.isArray(result?.[0]) ? result[0] : result;
        return rows.length > 0 ? rows[0] : null;
    }

    private backoffSeconds(attempt: number): number {
        const base = Number(this.configService.get<string>('JOB_BACKOFF_SECONDS') ?? DEFAULT_BACKOFF_SECONDS);
        return base * Math.pow(2, Math.max(0, attempt - 1));
    }

    //chạy một việc; trả về false nếu hàng đợi rỗng
    async processOne(): Promise<boolean> {
        const job = await this.claimNext();
        if (!job) return false;

        const handler = this.handlers.get(job.type);
        if (!handler) {
            await this.jobRepo.update(job.id, { status: 'failed', lastError: `Không có handler cho loại việc "${job.type}"` });
            return true;
        }

        try {
            await handler.handle(job.payload);
            await this.jobRepo.update(job.id, { status: 'done', lockedAt: null, lastError: null });
        } catch (error) {
            const err = error instanceof Error ? error : new Error(String(error));
            if (job.attempts >= job.maxAttempts) {
                await this.jobRepo.update(job.id, { status: 'failed', lockedAt: null, lastError: err.message.slice(0, 2000) });
                this.logger.error(`Việc #${job.id} (${job.type}) thất bại sau ${job.attempts} lần: ${err.message}`);
                try {
                    await handler.onFinalFailure?.(job.payload, err);
                } catch (hookError) {
                    this.logger.error(`onFinalFailure lỗi: ${(hookError as Error).message}`);
                }
            } else {
                const delay = this.backoffSeconds(job.attempts);
                await this.jobRepo.update(job.id, {
                    status: 'pending',
                    lockedAt: null,
                    lastError: err.message.slice(0, 2000),
                    runAt: new Date(Date.now() + delay * 1000),
                });
                this.logger.warn(`Việc #${job.id} (${job.type}) lỗi lần ${job.attempts}, thử lại sau ${delay}s: ${err.message}`);
            }
        }
        return true;
    }

    async tick(): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        try {
            this.ticks++;
            //định kỳ khôi phục việc kẹt do tiến trình khác chết
            if (this.ticks % 30 === 0) await this.recoverStuck();
            for (let i = 0; i < 20; i++) {
                if (!(await this.processOne())) break;
            }
        } catch (error) {
            this.logger.error(`Worker lỗi: ${(error as Error).message}`);
        } finally {
            this.busy = false;
        }
    }

    async getStats(): Promise<Record<string, number>> {
        const rows: { status: string; n: string }[] = await this.dataSource.query(
            'SELECT status, count(*)::int AS n FROM job_queue GROUP BY status',
        );
        return Object.fromEntries(rows.map((r) => [r.status, Number(r.n)]));
    }
}
