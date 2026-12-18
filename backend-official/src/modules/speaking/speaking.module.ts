import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SpeakingController } from '@/modules/speaking/speaking.controller';
import { SpeakingService } from '@/modules/speaking/speaking.service';
import { SpeakingQuestion } from '@/modules/speaking/entities/speaking-question.entity';
import { SpeakingAttempt } from '@/modules/speaking/entities/speaking-attempt.entity';
import { JobQueueModule } from '@/modules/job-queue/job-queue.module';

@Module({
    imports: [TypeOrmModule.forFeature([SpeakingQuestion, SpeakingAttempt]), JobQueueModule],
    controllers: [SpeakingController],
    providers: [SpeakingService],
})
export class SpeakingModule {}
