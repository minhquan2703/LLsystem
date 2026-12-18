import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, ILike, In } from 'typeorm';
import { AppErrorCode } from '@/common/errors.enum';
import { SpeakingQuestion } from '@/modules/speaking/entities/speaking-question.entity';
import { SpeakingAttempt } from '@/modules/speaking/entities/speaking-attempt.entity';
import { EnglishWord } from '@/modules/english-words/entities/english-word.entity';
import { EnglishWordSense } from '@/modules/english-words/entities/english-word-sense.entity';
import { VocabAttempt } from '@/modules/vocab-practice/entities/vocab-attempt.entity';
import { UserSenseProgress } from '@/modules/vocab-practice/entities/user-sense-progress.entity';
import { ListeningLesson } from '@/modules/listening/entities/listening-lesson.entity';
import { ListeningSegment } from '@/modules/listening/entities/listening-segment.entity';
import { Job } from '@/modules/job-queue/entities/job.entity';
import { LessonDto, QuestionDto, SenseDto, WordDto } from './admin.dto';

const ACTIVITY_DAYS = 14;
const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const JOB_STATUSES = ['pending', 'processing', 'done', 'failed'];

const paging = (current: number, pageSize: number) => {
    const page = current > 0 ? current : 1;
    const size = Math.min(pageSize > 0 ? pageSize : 10, 100);
    return { page, size, skip: (page - 1) * size };
};

const paged = <T>(results: T[], total: number, page: number, size: number) => ({
    meta: { current: page, pageSize: size, pages: Math.ceil(total / size), total },
    results,
});

const likePattern = (search: string) => `%${search.replace(/[\\%_]/g, '\\$&')}%`;

@Injectable()
export class AdminService {
    constructor(@InjectDataSource() private readonly db: DataSource) {}

    async stats() {
        const [totals] = await this.db.query(`
            SELECT
                (SELECT COUNT(*) FROM users)::int AS "users",
                (SELECT COUNT(*) FROM users WHERE "isActive" AND NOT "isLocked")::int AS "activeUsers",
                (SELECT COUNT(*) FROM users WHERE "createdAt" > now() - interval '7 days')::int AS "newUsers",
                (SELECT COUNT(*) FROM speaking_attempts)::int AS "speakingAttempts",
                (SELECT COUNT(*) FROM vocab_sessions WHERE "isCompleted")::int AS "vocabSessions",
                (SELECT COUNT(*) FROM dictation_sessions)::int AS "dictationSessions",
                (SELECT COUNT(*) FROM speaking_questions)::int AS "questions",
                (SELECT COUNT(*) FROM english_word_senses)::int AS "senses",
                (SELECT COUNT(*) FROM listening_lessons WHERE status = 'published')::int AS "lessons",
                (SELECT COUNT(*) FROM job_queue WHERE status = 'failed')::int AS "failedJobs"
        `);
        const activity = await this.db.query(
            `
            WITH days AS (
                SELECT generate_series((now() AT TIME ZONE $1)::date - ($2::int - 1), (now() AT TIME ZONE $1)::date, interval '1 day')::date AS day
            ), events AS (
                SELECT (("createdAt"::timestamptz) AT TIME ZONE $1)::date AS day, 'speaking' AS kind FROM speaking_attempts
                UNION ALL SELECT ("completedAt" AT TIME ZONE $1)::date, 'vocab' FROM vocab_sessions WHERE "completedAt" IS NOT NULL
                UNION ALL SELECT ("createdAt" AT TIME ZONE $1)::date, 'dictation' FROM dictation_attempts
            )
            SELECT to_char(days.day, 'YYYY-MM-DD') AS day,
                COUNT(*) FILTER (WHERE events.kind = 'speaking')::int AS speaking,
                COUNT(*) FILTER (WHERE events.kind = 'vocab')::int AS vocab,
                COUNT(*) FILTER (WHERE events.kind = 'dictation')::int AS dictation
            FROM days LEFT JOIN events ON events.day = days.day
            GROUP BY days.day ORDER BY days.day
            `,
            [TIME_ZONE, ACTIVITY_DAYS],
        );
        return { totals, activity };
    }

    async questions(search: string, part: number, current: number, pageSize: number) {
        const { page, size, skip } = paging(current, pageSize);
        const query = this.db.getRepository(SpeakingQuestion).createQueryBuilder('q');
        if (search) {
            query.andWhere('(q.topic ILIKE :pattern OR q.questionText ILIKE :pattern)', { pattern: likePattern(search) });
        }
        if (part >= 1 && part <= 3) {
            query.andWhere('q.part = :part', { part });
        }
        const [results, total] = await query
            .orderBy('q.part', 'ASC')
            .addOrderBy('q.orderIndex', 'ASC')
            .addOrderBy('q.id', 'ASC')
            .skip(skip)
            .take(size)
            .getManyAndCount();
        return paged(results, total, page, size);
    }

    async saveQuestion(dto: QuestionDto, id?: number) {
        const repo = this.db.getRepository(SpeakingQuestion);
        const existing = id ? await repo.findOneBy({ id }) : null;
        if (id && !existing) {
            throw new BadRequestException(AppErrorCode.SPEAKING_QUESTION_NOT_FOUND);
        }
        const cueCardPoints = dto.part === 2 && dto.cueCardPoints?.length ? dto.cueCardPoints : null;
        return repo.save(repo.create({ ...existing, ...dto, cueCardPoints }));
    }

    async deleteQuestion(id: number) {
        if (await this.db.getRepository(SpeakingAttempt).existsBy({ questionId: id })) {
            throw new BadRequestException(AppErrorCode.QUESTION_IN_USE);
        }
        const result = await this.db.getRepository(SpeakingQuestion).delete({ id });
        if (!result.affected) {
            throw new BadRequestException(AppErrorCode.SPEAKING_QUESTION_NOT_FOUND);
        }
        return { id };
    }

    async words(search: string, current: number, pageSize: number) {
        const { page, size, skip } = paging(current, pageSize);
        const [results, total] = await this.db.getRepository(EnglishWord).findAndCount({
            where: search ? { lemma: ILike(likePattern(search)) } : {},
            relations: { senses: true },
            order: { lemma: 'ASC' },
            skip,
            take: size,
        });
        //sort senses here: ordering by a joined column in the query breaks the page size
        results.forEach((word) => word.senses.sort((a, b) => a.id - b.id));
        return paged(results, total, page, size);
    }

    async createWord(dto: WordDto) {
        const { lemma, level, ...sense } = dto;
        const words = this.db.getRepository(EnglishWord);
        if (await words.existsBy({ lemma })) {
            throw new BadRequestException(AppErrorCode.LEMMA_EXISTS);
        }
        return this.db.transaction(async (manager) => {
            const word = await manager.save(manager.create(EnglishWord, { lemma, level: level ?? null }));
            await manager.save(manager.create(EnglishWordSense, { ...sense, wordId: word.id }));
            return word;
        });
    }

    private async assertSensesUnused(senseIds: number[]) {
        if (!senseIds.length) {
            return;
        }
        const used =
            (await this.db.getRepository(VocabAttempt).existsBy({ senseId: In(senseIds) })) ||
            (await this.db.getRepository(UserSenseProgress).existsBy({ senseId: In(senseIds) }));
        if (used) {
            throw new BadRequestException(AppErrorCode.SENSE_IN_USE);
        }
    }

    async deleteWord(id: number) {
        const senses = await this.db.getRepository(EnglishWordSense).findBy({ wordId: id });
        await this.assertSensesUnused(senses.map((sense) => sense.id));
        const result = await this.db.getRepository(EnglishWord).delete({ id });
        if (!result.affected) {
            throw new BadRequestException(AppErrorCode.WORD_NOT_FOUND);
        }
        return { id };
    }

    async addSense(wordId: number, dto: SenseDto) {
        if (!(await this.db.getRepository(EnglishWord).existsBy({ id: wordId }))) {
            throw new BadRequestException(AppErrorCode.WORD_NOT_FOUND);
        }
        const repo = this.db.getRepository(EnglishWordSense);
        return repo.save(repo.create({ ...dto, wordId }));
    }

    async updateSense(id: number, dto: SenseDto) {
        const repo = this.db.getRepository(EnglishWordSense);
        const sense = await repo.findOneBy({ id });
        if (!sense) {
            throw new BadRequestException(AppErrorCode.SENSE_NOT_FOUND);
        }
        return repo.save({ ...sense, ...dto });
    }

    async deleteSense(id: number) {
        await this.assertSensesUnused([id]);
        const result = await this.db.getRepository(EnglishWordSense).delete({ id });
        if (!result.affected) {
            throw new BadRequestException(AppErrorCode.SENSE_NOT_FOUND);
        }
        return { id };
    }

    lessons() {
        return this.db.query(`
            SELECT l.id, l.key, l.title, l.section, l.status, l.source, l."durationMs", l."segmentCount", l."wordCount",
                COUNT(s.id)::int AS "sessionCount",
                COUNT(s.id) FILTER (WHERE s.status = 'completed')::int AS "completedCount",
                ROUND(AVG(s."finalAccuracy")::numeric, 3)::float AS "averageAccuracy"
            FROM listening_lessons l LEFT JOIN dictation_sessions s ON s."lessonId" = l.id
            GROUP BY l.id ORDER BY l.key
        `);
    }

    segments(lessonId: number) {
        return this.db.getRepository(ListeningSegment).find({
            where: { lessonId },
            select: { id: true, idx: true, speaker: true, text: true, startMs: true, endMs: true, confidence: true },
            order: { idx: 'ASC' },
        });
    }

    async updateLesson(id: number, dto: LessonDto) {
        const repo = this.db.getRepository(ListeningLesson);
        const lesson = await repo.findOneBy({ id });
        if (!lesson) {
            throw new BadRequestException(AppErrorCode.LISTENING_LESSON_NOT_FOUND);
        }
        return repo.save({ ...lesson, ...dto });
    }

    async jobs(status: string, current: number, pageSize: number) {
        const { page, size, skip } = paging(current, pageSize);
        const [results, total] = await this.db.getRepository(Job).findAndCount({
            where: JOB_STATUSES.includes(status) ? { status: status as Job['status'] } : {},
            order: { id: 'DESC' },
            skip,
            take: size,
        });
        return paged(results, total, page, size);
    }

    async retryJob(id: number) {
        const result = await this.db
            .getRepository(Job)
            .update({ id, status: 'failed' }, { status: 'pending', attempts: 0, lastError: null, lockedAt: null, runAt: new Date() });
        if (!result.affected) {
            throw new BadRequestException(AppErrorCode.JOB_NOT_FOUND);
        }
        return { id };
    }

    async clearDoneJobs() {
        const result = await this.db.getRepository(Job).delete({ status: 'done' });
        return { deleted: result.affected ?? 0 };
    }
}
