import { EntityManager } from 'typeorm';
import { DictationAttempt } from '@/modules/listening/entities/dictation-attempt.entity';
import { DictationSession } from '@/modules/listening/entities/dictation-session.entity';
import { VocabSession } from '@/modules/vocab-practice/entities/vocab-session.entity';
import { VocabPracticeRun } from '@/modules/vocab-practice/entities/vocab-practice-run.entity';
import { ReviewLog } from '@/modules/vocab-practice/entities/review-log.entity';
import { UserFsrsParams } from '@/modules/vocab-practice/entities/user-fsrs-params.entity';
import { UserSenseProgress } from '@/modules/vocab-practice/entities/user-sense-progress.entity';
import { UserWeaknessProfile } from '@/modules/personalization/entities/user-weakness-profile.entity';
import { SpeakingAttempt } from '@/modules/speaking/entities/speaking-attempt.entity';
import { UserWord } from '@/modules/learning/entities/user-word.entity';
import { QuizAttempt } from '@/modules/quiz/entities/quiz-attempt.entity';

const OWNED = [
    DictationAttempt,
    DictationSession,
    VocabSession,
    VocabPracticeRun,
    ReviewLog,
    UserFsrsParams,
    UserSenseProgress,
    UserWeaknessProfile,
    SpeakingAttempt,
    UserWord,
    QuizAttempt,
];

export const deleteUserData = async (manager: EntityManager, userId: string): Promise<void> => {
    for (const entity of OWNED) {
        await manager.delete(entity, { userId });
    }
};
