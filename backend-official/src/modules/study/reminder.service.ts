import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailerService } from '@nestjs-modules/mailer';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '@/modules/users/entities/user.entity';
import { dayKey } from './stages';
import { StudyService } from './study.service';

const CHECK_EVERY_MS = 15 * 60 * 1000;
const DEFAULT_HOUR = 19;

@Injectable()
export class ReminderService implements OnModuleInit, OnModuleDestroy {
    private readonly logger = new Logger(ReminderService.name);
    private timer: NodeJS.Timeout | null = null;

    constructor(
        @InjectRepository(User) private readonly users: Repository<User>,
        private readonly study: StudyService,
        private readonly mailer: MailerService,
        private readonly config: ConfigService,
    ) {}

    onModuleInit(): void {
        if (this.config.get('REMINDERS_ENABLED') === 'false') return;
        this.timer = setInterval(() => {
            this.run(new Date()).catch((error: Error) => this.logger.error(`Gửi nhắc học thất bại: ${error.message}`));
        }, CHECK_EVERY_MS);
        this.timer.unref();
    }

    onModuleDestroy(): void {
        if (this.timer) clearInterval(this.timer);
    }

    //only learners who turned reminders on and have not studied today
    run = async (now: Date): Promise<number> => {
        if (now.getHours() < Number(this.config.get('REMINDER_HOUR') ?? DEFAULT_HOUR)) return 0;
        const today = dayKey(now);
        const waiting = await this.users
            .createQueryBuilder('user')
            .where('user.reminderEnabled = true AND user.isActive = true AND user.isLocked = false')
            .andWhere('(user.lastRemindedOn IS NULL OR user.lastRemindedOn < :today)', { today })
            .getMany();
        let sent = 0;
        for (const user of waiting) {
            //claim the day first so two servers cannot send twice
            const claim = await this.users
                .createQueryBuilder()
                .update(User)
                .set({ lastRemindedOn: today })
                .where('id = :id AND ("lastRemindedOn" IS NULL OR "lastRemindedOn" < :today)', { id: user.id, today })
                .execute();
            if (!claim.affected) continue;
            const plan = await this.study.getToday(user.id);
            if (plan.week[plan.week.length - 1].active) continue;
            try {
                await this.mailer.sendMail({
                    to: user.email,
                    subject: 'LLsystem: đến giờ ôn bài',
                    template: 'reminder',
                    context: {
                        name: user.name || user.email,
                        due: plan.tasks?.review.left ?? 0,
                        streak: plan.streak,
                        link: (this.config.get<string>('APP_URL') ?? 'http://localhost:8610').replace(/\/$/, ''),
                    },
                });
                sent++;
            } catch (error) {
                this.logger.error(`Không gửi được mail nhắc học: ${(error as Error).message}`);
            }
        }
        return sent;
    };
}
