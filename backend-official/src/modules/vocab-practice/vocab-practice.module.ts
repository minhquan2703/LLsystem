import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserSenseProgress } from './entities/user-sense-progress.entity';
import { VocabPracticeRun } from './entities/vocab-practice-run.entity';
import { VocabSession } from './entities/vocab-session.entity';
import { VocabAttempt } from './entities/vocab-attempt.entity';
import { ReviewLog } from './entities/review-log.entity';
import { UserFsrsParams } from './entities/user-fsrs-params.entity';
import { VocabPracticeService } from './vocab-practice.service';
import { VocabPracticeController } from './vocab-practice.controller';
import { EnglishWordsModule } from '@/modules/english-words/english-words.module';
import { JobQueueModule } from '@/modules/job-queue/job-queue.module';

@Module({
    imports: [
        TypeOrmModule.forFeature([UserSenseProgress, VocabPracticeRun, VocabSession, VocabAttempt, ReviewLog, UserFsrsParams]),
        EnglishWordsModule,
        JobQueueModule,
    ],
    controllers: [VocabPracticeController],
    providers: [VocabPracticeService],
    exports: [VocabPracticeService],
})
export class VocabPracticeModule {}
