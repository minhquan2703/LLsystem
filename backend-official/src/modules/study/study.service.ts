import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EnglishWordSense } from '@/modules/english-words/entities/english-word-sense.entity';
import { DictationSession } from '@/modules/listening/entities/dictation-session.entity';
import { ListeningLesson } from '@/modules/listening/entities/listening-lesson.entity';
import { SpeakingAttempt } from '@/modules/speaking/entities/speaking-attempt.entity';
import { SpeakingQuestion } from '@/modules/speaking/entities/speaking-question.entity';
import { User } from '@/modules/users/entities/user.entity';
import { ReviewLog } from '@/modules/vocab-practice/entities/review-log.entity';
import { UserSenseProgress } from '@/modules/vocab-practice/entities/user-sense-progress.entity';
import { VocabPracticeService } from '@/modules/vocab-practice/vocab-practice.service';
import { AppErrorCode } from '@/common/errors.enum';
import { addDays, dayKey, daysUntil, newWordQuota, REVIEW_LIMIT, Stage, stageOf, startOfDay, streakOf } from './stages';

export type CardKind = 'review' | 'new';

const HISTORY_DAYS = 90;
const OWN_SOURCE = 'llsystem-original';

@Injectable()
export class StudyService {
    constructor(
        @InjectRepository(User) private readonly users: Repository<User>,
        @InjectRepository(EnglishWordSense) private readonly senses: Repository<EnglishWordSense>,
        @InjectRepository(UserSenseProgress) private readonly progress: Repository<UserSenseProgress>,
        @InjectRepository(ReviewLog) private readonly reviewLogs: Repository<ReviewLog>,
        @InjectRepository(ListeningLesson) private readonly lessons: Repository<ListeningLesson>,
        @InjectRepository(DictationSession) private readonly sessions: Repository<DictationSession>,
        @InjectRepository(SpeakingQuestion) private readonly questions: Repository<SpeakingQuestion>,
        @InjectRepository(SpeakingAttempt) private readonly attempts: Repository<SpeakingAttempt>,
        private readonly vocab: VocabPracticeService,
    ) {}

    getToday = async (userId: string) => {
        const user = await this.users.findOneByOrFail({ id: userId });
        const today = new Date();
        const activeDays = await this.activeDays(userId, today);
        const summary = {
            currentBand: user.currentBand,
            targetBand: user.targetBand,
            daysToExam: daysUntil(user.examDate, today),
            streak: streakOf(activeDays, today),
            week: Array.from({ length: 7 }, (_, i) => {
                const date = dayKey(addDays(today, i - 6));
                return { date, active: activeDays.has(date) };
            }),
        };
        if (user.currentBand === null) return { ...summary, stage: null, tasks: null };

        const stage = stageOf(user.currentBand);
        const [counts, dueCount] = await Promise.all([this.reviewedToday(userId, today), this.dueCount(userId, today)]);
        const quota = newWordQuota(stage, dueCount, summary.daysToExam);
        const newLeft = await this.newCards(userId, stage, Math.max(0, quota - counts.fresh));
        const reviewLeft = Math.min(dueCount, Math.max(0, REVIEW_LIMIT - counts.review));
        const [listening, speaking] = await Promise.all([this.listeningTask(userId, stage, today), this.speakingTask(userId, stage, today)]);

        return {
            ...summary,
            stage: stage.key,
            tasks: {
                review: { done: counts.review, left: reviewLeft },
                newWords: { done: counts.fresh, left: newLeft.length },
                listening,
                speaking,
            },
        };
    };

    getCards = async (userId: string, kind: CardKind) => {
        const user = await this.users.findOneByOrFail({ id: userId });
        const today = new Date();
        const counts = await this.reviewedToday(userId, today);
        if (kind === 'review') {
            const rows = await this.progress
                .createQueryBuilder('progress')
                .innerJoinAndSelect('progress.sense', 'sense')
                .innerJoinAndSelect('sense.word', 'word')
                .where('progress.userId = :userId AND progress.state != :suspended AND progress.nextReview <= :today', {
                    userId,
                    suspended: 'suspended',
                    today: dayKey(today),
                })
                .orderBy('progress.nextReview', 'ASC')
                .addOrderBy('progress.id', 'ASC')
                .take(Math.max(0, REVIEW_LIMIT - counts.review))
                .getMany();
            return rows.map((row) => row.sense);
        }
        const stage = stageOf(user.currentBand ?? 0);
        const quota = newWordQuota(stage, await this.dueCount(userId, today), daysUntil(user.examDate, today));
        return this.newCards(userId, stage, Math.max(0, quota - counts.fresh));
    };

    answer = async (userId: string, senseId: number, rating: number) => {
        if (!(await this.senses.existsBy({ id: senseId }))) {
            throw new BadRequestException(AppErrorCode.VOCAB_NO_SENSES_AVAILABLE);
        }
        await this.vocab.reviewSense(userId, senseId, rating);
        return { saved: true };
    };

    private dueCount = (userId: string, today: Date): Promise<number> =>
        this.progress
            .createQueryBuilder('progress')
            .where('progress.userId = :userId AND progress.state != :suspended AND progress.nextReview <= :today', {
                userId,
                suspended: 'suspended',
                today: dayKey(today),
            })
            .getCount();

    //words never studied, level by level; the hash mixes topics and stays the same between reloads
    private newCards = (userId: string, stage: Stage, limit: number): Promise<EnglishWordSense[]> => {
        if (limit <= 0) return Promise.resolve([]);
        return this.senses
            .createQueryBuilder('sense')
            .innerJoinAndSelect('sense.word', 'word')
            .where('NOT EXISTS (SELECT 1 FROM user_sense_progress p WHERE p."senseId" = sense.id AND p."userId" = :userId)', { userId })
            .addSelect('array_position(ARRAY[:...levels]::text[], word.level::text)', 'level_rank')
            .addSelect('md5(sense.id::text || :seed)', 'mix')
            .setParameters({ levels: stage.wordLevels, seed: userId })
            .orderBy('level_rank', 'ASC', 'NULLS LAST')
            .addOrderBy('mix', 'ASC')
            .limit(limit)
            .getMany();
    };

    //a sense counts as new when its first ever review was today
    private reviewedToday = async (userId: string, today: Date) => {
        const rows = await this.reviewLogs
            .createQueryBuilder('log')
            .select('MIN(log.reviewedAt)', 'first')
            .where('log.userId = :userId', { userId })
            .groupBy('log.senseId')
            .having('MAX(log.reviewedAt) >= :start', { start: startOfDay(today) })
            .getRawMany<{ first: Date }>();
        const fresh = rows.filter((row) => new Date(row.first) >= startOfDay(today)).length;
        return { fresh, review: rows.length - fresh };
    };

    private listeningTask = async (userId: string, stage: Stage, today: Date) => {
        const history = await this.sessions.find({ where: { userId }, select: { id: true, lessonId: true, status: true, completedAt: true } });
        const done = history.some((item) => item.completedAt && item.completedAt >= startOfDay(today));
        const completed = new Set(history.filter((item) => item.status === 'completed').map((item) => item.lessonId));
        const all = await this.lessons.find({ where: { status: 'published' }, order: { section: 'ASC', id: 'ASC' } });
        //our own lessons come first, they are the ones we may publish
        const published = [...all].sort((a, b) => Number(b.source === OWN_SOURCE) - Number(a.source === OWN_SOURCE));
        const unfinished = history.find((item) => item.status === 'in_progress');
        //lessons of this stage first, then anything not done yet
        const lesson =
            published.find((item) => item.id === unfinished?.lessonId) ??
            stage.listeningSections.map((section) => published.find((item) => item.section === section && !completed.has(item.id))).find(Boolean) ??
            published.find((item) => !completed.has(item.id)) ??
            published[0];
        return { done, lesson: lesson ? { id: lesson.id, title: lesson.title } : null };
    };

    private speakingTask = async (userId: string, stage: Stage, today: Date) => {
        const done = (await this.attempts
            .createQueryBuilder('attempt')
            .where('attempt.userId = :userId AND attempt.createdAt >= :start', { userId, start: startOfDay(today) })
            .getCount()) > 0;
        const dayNumber = Math.floor(startOfDay(today).getTime() / 86400000);
        const part = stage.speakingParts[dayNumber % stage.speakingParts.length];
        const question = await this.questions
            .createQueryBuilder('question')
            .where('question.part = :part', { part })
            .addSelect('EXISTS (SELECT 1 FROM speaking_attempts a WHERE a."questionId" = question.id AND a."userId" = :userId)', 'answered')
            .addSelect('md5(question.id::text || :seed)', 'mix')
            .setParameters({ userId, seed: `${userId}${dayKey(today)}` })
            .orderBy('answered', 'ASC')
            .addOrderBy('mix', 'ASC')
            .limit(1)
            .getOne();
        return { done, part, question: question ? { id: question.id, text: question.questionText } : null };
    };

    private activeDays = async (userId: string, today: Date): Promise<Set<string>> => {
        const since = addDays(startOfDay(today), -HISTORY_DAYS);
        const rows = await this.users.query(
            `SELECT "reviewedAt" AS at FROM review_logs WHERE "userId" = $1 AND "reviewedAt" >= $2
             UNION ALL SELECT "completedAt" FROM dictation_sessions WHERE "userId" = $1 AND "completedAt" >= $2
             UNION ALL SELECT "createdAt" FROM speaking_attempts WHERE "userId"::text = $1 AND "createdAt" >= $2`,
            [userId, since],
        );
        return new Set<string>(rows.map((row: { at: Date }) => dayKey(new Date(row.at))));
    };
}
