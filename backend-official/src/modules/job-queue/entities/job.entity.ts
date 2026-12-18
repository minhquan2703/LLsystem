import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export type JobStatus = 'pending' | 'processing' | 'done' | 'failed';

//hàng đợi tác vụ nền lưu trong PostgreSQL: việc không bị mất khi máy chủ khởi động lại
@Entity('job_queue')
@Index(['status', 'runAt'])
export class Job {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ type: 'varchar', length: 50 })
    type: string;

    @Column({ type: 'jsonb', default: () => "'{}'" })
    payload: object;

    @Column({ type: 'varchar', length: 12, default: 'pending' })
    status: JobStatus;

    @Column({ type: 'int', default: 0 })
    attempts: number;

    @Column({ type: 'int', default: 3 })
    maxAttempts: number;

    //thời điểm sớm nhất được chạy (dùng cho thử lại với thời gian chờ tăng dần)
    @Column({ type: 'timestamptz', default: () => 'now()' })
    runAt: Date;

    @Column({ type: 'timestamptz', nullable: true })
    lockedAt: Date | null;

    @Column({ type: 'text', nullable: true })
    lastError: string | null;

    @CreateDateColumn()
    createdAt: Date;

    @UpdateDateColumn()
    updatedAt: Date;
}
