import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EnglishWordSense } from '@/modules/english-words/entities/english-word-sense.entity';
import { DictationSession } from '@/modules/listening/entities/dictation-session.entity';
import { ListeningLesson } from '@/modules/listening/entities/listening-lesson.entity';
import { SpeakingAttempt } from '@/modules/speaking/entities/speaking-attempt.entity';
import { SpeakingQuestion } from '@/modules/speaking/entities/speaking-question.entity';
import { User } from '@/modules/users/entities/user.entity';
import { ReviewLog } from '@/modules/vocab-practice/entities/review-log.entity';
import { UserSenseProgress } from '@/modules/vocab-practice/entities/user-sense-progress.entity';
import { VocabPracticeModule } from '@/modules/vocab-practice/vocab-practice.module';
import { ReminderService } from './reminder.service';
import { StudyController } from './study.controller';
import { StudyService } from './study.service';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            User,
            EnglishWordSense,
            UserSenseProgress,
            ReviewLog,
            ListeningLesson,
            DictationSession,
            SpeakingQuestion,
            SpeakingAttempt,
        ]),
        VocabPracticeModule,
    ],
    controllers: [StudyController],
    providers: [StudyService, ReminderService],
})
export class StudyModule {}
