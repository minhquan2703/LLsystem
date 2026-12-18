import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { AppErrorCode } from '@/common/errors.enum';
import { StorageService } from '@/modules/storage/storage.service';
import { ListeningLesson } from './entities/listening-lesson.entity';
import { ListeningSegment } from './entities/listening-segment.entity';
import { DictationMode, DictationSession } from './entities/dictation-session.entity';
import { DictationAttempt } from './entities/dictation-attempt.entity';
import { buildHint, buildMarks, excludeUnits, gradeDictation, gradeGaps } from './dictation-grader';
import { BlankRange, Difficulty, Weakness, buildLayout, buildParts, chooseBlanks, givenNames, spelledLetters, coreOf, wordKey } from './gap-selector';
import { aggregateFinalAttempts, buildProfile, buildSummary, isPerfectAttempt } from './listening-stats';
import { AttemptLite, ListeningProfile, SegmentState, SubmitResponse } from './listening.types';
import { AttemptTelemetryDto } from './dto/attempt-telemetry.dto';
import { ListLessonsQueryDto } from './dto/list-lessons.query.dto';
import { UpdateSessionDto } from './dto/update-session.dto';

export const MAX_TYPED_LENGTH = 2000;
export const MAX_REVISIONS = 1;
export const DUPLICATE_SUBMIT_WINDOW_MS = 3000;
export const SIGNED_URL_TTL_SECONDS = 3600;
const DEFAULT_MODE: DictationMode = 'revise';
const WEAK_TAG_MIN_EXPOSURES = 8;
const WEAK_TAG_MIN_GAP = 0.08;
const PG_UNIQUE_VIOLATION = '23505';
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (match) => `\\${match}`);

const toLite = (attempt: DictationAttempt): AttemptLite => ({
    segmentIdx: attempt.segmentIdx,
    attemptNo: attempt.attemptNo,
    accuracy: attempt.accuracy,
    correct: attempt.correct,
    total: attempt.total,
    result: attempt.result,
    revealed: attempt.revealed,
    isFinal: attempt.isFinal,
    hintsUsed: attempt.hintsUsed,
    replayCount: attempt.replayCount,
    durationMs: attempt.durationMs,
    difficulty: attempt.difficulty,
});

export const pickNextIdx = (finished: Set<number>, total: number, from: number): number | null => {
    for (let step = 1; step <= total; step += 1) {
        const candidate = (from + step) % total;
        if (!finished.has(candidate)) return candidate;
    }
    return null;
};

export const sanitizeTypedText = (value: string): string => value.replace(CONTROL_CHARS, '').trim();

@Injectable()
export class ListeningService {
    private readonly logger = new Logger(ListeningService.name);

    constructor(
        @InjectRepository(ListeningLesson) private readonly lessons: Repository<ListeningLesson>,
        @InjectRepository(ListeningSegment) private readonly segments: Repository<ListeningSegment>,
        @InjectRepository(DictationSession) private readonly sessions: Repository<DictationSession>,
        @InjectRepository(DictationAttempt) private readonly attempts: Repository<DictationAttempt>,
        private readonly dataSource: DataSource,
        private readonly storage: StorageService,
    ) {}

    async listLessons(userId: string, query: ListLessonsQueryDto) {
        const section = query.section === undefined ? undefined : Number(query.section);
        const qb = this.lessons.createQueryBuilder('l').where(`l.status = 'published'`).andWhere('l.segmentCount > 0');
        if (section !== undefined && Number.isInteger(section)) qb.andWhere('l.section = :section', { section });
        const keyword = query.q?.trim();
        if (keyword) qb.andWhere(`l.title ILIKE :q ESCAPE '\\'`, { q: `%${escapeLike(keyword)}%` });
        const lessons = await qb.orderBy('l.section', 'ASC').addOrderBy('l.id', 'ASC').getMany();
        if (lessons.length === 0) return [];

        const sessions = await this.sessions.find({ where: { userId, lessonId: In(lessons.map((l) => l.id)) } });
        const activeIds = sessions.filter((s) => s.status === 'in_progress').map((s) => s.id);
        const finishedBySession = new Map<number, number>();
        if (activeIds.length > 0) {
            const rows = await this.attempts
                .createQueryBuilder('a')
                .select('a.sessionId', 'sessionId')
                .addSelect('COUNT(*)', 'finished')
                .where('a.sessionId IN (:...ids)', { ids: activeIds })
                .andWhere('a.isFinal = true')
                .groupBy('a.sessionId')
                .getRawMany<{ sessionId: number; finished: string }>();
            rows.forEach((row) => finishedBySession.set(Number(row.sessionId), Number(row.finished)));
        }

        return lessons.map((lesson) => {
            const mine = sessions.filter((s) => s.lessonId === lesson.id);
            const active = mine.find((s) => s.status === 'in_progress');
            const completed = mine
                .filter((s) => s.status === 'completed')
                .sort((a, b) => (b.completedAt?.getTime() ?? 0) - (a.completedAt?.getTime() ?? 0));
            return {
                id: lesson.id,
                key: lesson.key,
                title: lesson.title,
                section: lesson.section,
                level: lesson.level,
                source: lesson.source,
                durationMs: lesson.durationMs,
                segmentCount: lesson.segmentCount,
                wordCount: lesson.wordCount,
                progress: {
                    status: active ? 'in_progress' : completed.length > 0 ? 'completed' : 'new',
                    sessionId: active?.id ?? null,
                    finished: active ? (finishedBySession.get(active.id) ?? 0) : 0,
                    bestAccuracy: completed.length > 0 ? Math.max(...completed.map((s) => s.finalAccuracy ?? 0)) : null,
                    lastAccuracy: completed.length > 0 ? (completed[0].finalAccuracy ?? 0) : null,
                    completedCount: completed.length,
                },
            };
        });
    }

    async startSession(userId: string, lessonId: number, mode?: DictationMode, difficulty?: Difficulty) {
        const lesson = await this.lessons.findOne({ where: { id: lessonId, status: 'published' } });
        if (!lesson || lesson.segmentCount === 0) throw new NotFoundException(AppErrorCode.LISTENING_LESSON_NOT_FOUND);

        const existing = await this.sessions.findOne({ where: { userId, lessonId, status: 'in_progress' } });
        if (existing) {
            if ((mode && mode !== existing.mode) || (difficulty && difficulty !== existing.difficulty)) {
                existing.mode = mode ?? existing.mode;
                existing.difficulty = difficulty ?? existing.difficulty;
                await this.sessions.save(existing);
            }
            return this.getSessionState(userId, existing.id);
        }

        try {
            const created = await this.sessions.save(
                this.sessions.create({
                    userId,
                    lessonId,
                    mode: mode ?? DEFAULT_MODE,
                    difficulty: difficulty ?? 'full',
                    status: 'in_progress',
                    currentIdx: 0,
                }),
            );
            return await this.getSessionState(userId, created.id);
        } catch (error) {
            if ((error as { code?: string }).code !== PG_UNIQUE_VIOLATION) throw error;
            const winner = await this.sessions.findOne({ where: { userId, lessonId, status: 'in_progress' } });
            if (!winner) throw error;
            return this.getSessionState(userId, winner.id);
        }
    }

    async restartLesson(userId: string, lessonId: number, mode?: DictationMode, difficulty?: Difficulty) {
        const lesson = await this.lessons.findOne({ where: { id: lessonId, status: 'published' } });
        if (!lesson) throw new NotFoundException(AppErrorCode.LISTENING_LESSON_NOT_FOUND);
        await this.sessions.delete({ userId, lessonId, status: 'in_progress' });
        return this.startSession(userId, lessonId, mode, difficulty);
    }

    async getSessionState(userId: string, sessionId: number) {
        const session = await this.requireSession(userId, sessionId);
        const lesson = await this.lessons.findOneOrFail({ where: { id: session.lessonId } });
        const segments = await this.segments.find({ where: { lessonId: session.lessonId }, order: { idx: 'ASC' } });
        const attempts = await this.attempts.find({ where: { sessionId }, order: { segmentIdx: 'ASC', attemptNo: 'ASC' } });

        const bySegment = new Map<number, DictationAttempt[]>();
        attempts.forEach((attempt) => {
            const list = bySegment.get(attempt.segmentIdx) ?? [];
            list.push(attempt);
            bySegment.set(attempt.segmentIdx, list);
        });

        const blanks = await this.ensureBlanks(session, segments);
        const states: SegmentState[] = segments.map((segment) => {
            const layout = buildLayout(segment.text, segment.words);
            const list = bySegment.get(segment.idx) ?? [];
            const last = list[list.length - 1];
            const final = list.find((item) => item.isFinal);
            const first = list[0];
            return {
                idx: segment.idx,
                speaker: segment.speaker,
                wordCount: segment.wordCount,
                durationMs: segment.endMs - segment.startMs,
                attempts: list.length,
                finished: Boolean(final),
                revealed: final?.revealed ?? false,
                accuracy: final ? final.accuracy : null,
                firstTryPerfect: first ? isPerfectAttempt(toLite(first)) : false,
                pending:
                    last && !final
                        ? {
                              marks: this.marksFor(segment, last, blanks[segment.idx] ?? []),
                              typedText: last.typedText,
                              difficulty: last.difficulty,
                              answers: last.answers,
                          }
                        : null,
                parts: session.difficulty === 'gap' ? buildParts(layout, blanks[segment.idx] ?? []) : [],
                names: givenNames(layout),
                result: final
                    ? {
                          expectedText: segment.text,
                          diff: final.result.diff,
                          unitStatus: final.result.unitStatus,
                          correct: final.correct,
                          total: final.total,
                          typedText: final.typedText,
                      }
                    : null,
            };
        });

        const finished = states.filter((s) => s.finished).length;
        return {
            session: {
                id: session.id,
                lessonId: session.lessonId,
                mode: session.mode,
                difficulty: session.difficulty,
                status: session.status,
                currentIdx: Math.min(session.currentIdx, Math.max(segments.length - 1, 0)),
                startedAt: session.startedAt,
                completedAt: session.completedAt,
                finalAccuracy: session.finalAccuracy,
            },
            lesson: {
                id: lesson.id,
                title: lesson.title,
                section: lesson.section,
                level: lesson.level,
                durationMs: lesson.durationMs,
                segmentCount: lesson.segmentCount,
            },
            segments: states,
            progress: { finished, total: segments.length, completed: session.status === 'completed' },
        };
    }

    async getSegmentAudio(userId: string, sessionId: number, idx: number, baseUrl?: string) {
        const session = await this.requireSession(userId, sessionId);
        const segment = await this.segments.findOne({
            where: { lessonId: session.lessonId, idx },
            select: { id: true, clipPath: true, startMs: true, endMs: true },
        });
        if (!segment) throw new NotFoundException(AppErrorCode.LISTENING_SEGMENT_NOT_FOUND);
        const url = await this.storage.createSignedUrl(
            this.storage.getListeningBucket(),
            segment.clipPath,
            SIGNED_URL_TTL_SECONDS,
            baseUrl,
        );
        return { url, expiresIn: SIGNED_URL_TTL_SECONDS, durationMs: segment.endMs - segment.startMs };
    }

    async getFullAudio(userId: string, sessionId: number, baseUrl?: string) {
        const session = await this.requireSession(userId, sessionId);
        if (session.status !== 'completed') throw new ConflictException(AppErrorCode.LISTENING_SESSION_NOT_COMPLETED);
        const lesson = await this.lessons.findOneOrFail({ where: { id: session.lessonId } });
        const url = await this.storage.createSignedUrl(
            this.storage.getListeningBucket(),
            lesson.audioPath,
            SIGNED_URL_TTL_SECONDS,
            baseUrl,
        );
        return { url, expiresIn: SIGNED_URL_TTL_SECONDS, durationMs: lesson.durationMs };
    }

    async getHint(userId: string, sessionId: number, idx: number) {
        const session = await this.requireSession(userId, sessionId);
        const segment = await this.segments.findOne({ where: { lessonId: session.lessonId, idx }, select: { id: true, text: true } });
        if (!segment) throw new NotFoundException(AppErrorCode.LISTENING_SEGMENT_NOT_FOUND);
        return { hint: buildHint(segment.text) };
    }

    submitAttempt(userId: string, sessionId: number, idx: number, typedText: string, telemetry: AttemptTelemetryDto, answers?: string[]) {
        return this.recordAttempt(userId, sessionId, idx, typedText, false, telemetry, answers);
    }

    revealSegment(
        userId: string,
        sessionId: number,
        idx: number,
        typedText: string | undefined,
        telemetry: AttemptTelemetryDto,
        answers?: string[],
    ) {
        return this.recordAttempt(userId, sessionId, idx, typedText ?? '', true, telemetry, answers);
    }

    async updateSession(userId: string, sessionId: number, dto: UpdateSessionDto) {
        const session = await this.requireSession(userId, sessionId);
        if (dto.mode) session.mode = dto.mode;
        if (dto.difficulty) session.difficulty = dto.difficulty;
        if (dto.currentIdx !== undefined) {
            const total = await this.segments.count({ where: { lessonId: session.lessonId } });
            if (dto.currentIdx >= total) throw new NotFoundException(AppErrorCode.LISTENING_SEGMENT_NOT_FOUND);
            if (session.status === 'in_progress') session.currentIdx = dto.currentIdx;
        }
        await this.sessions.save(session);
        return { id: session.id, mode: session.mode, difficulty: session.difficulty, currentIdx: session.currentIdx };
    }

    async deleteSession(userId: string, sessionId: number) {
        await this.requireSession(userId, sessionId);
        await this.sessions.delete({ id: sessionId, userId });
        return { deleted: true };
    }

    async getSummary(userId: string, sessionId: number) {
        const session = await this.requireSession(userId, sessionId);
        if (session.status !== 'completed' || !session.summary) throw new ConflictException(AppErrorCode.LISTENING_SESSION_NOT_COMPLETED);
        const lesson = await this.lessons.findOneOrFail({ where: { id: session.lessonId } });
        return {
            session: {
                id: session.id,
                lessonId: session.lessonId,
                mode: session.mode,
                startedAt: session.startedAt,
                completedAt: session.completedAt,
                finalAccuracy: session.finalAccuracy,
            },
            lesson: { id: lesson.id, title: lesson.title, section: lesson.section, level: lesson.level, durationMs: lesson.durationMs },
            summary: session.summary,
        };
    }

    async getProfile(userId: string): Promise<ListeningProfile> {
        const rows = await this.attempts.find({
            where: { userId, isFinal: true },
            order: { id: 'DESC' },
            take: 3000,
        });
        const completed = await this.sessions.find({
            where: { userId, status: 'completed' },
            order: { completedAt: 'DESC' },
            take: 10,
            relations: { lesson: true },
        });
        const completedCount = await this.sessions.count({ where: { userId, status: 'completed' } });
        return buildProfile({
            finals: rows.map(toLite),
            sessionsCompleted: completedCount,
            recentSessions: completed.map((s) => ({
                id: s.id,
                lessonTitle: s.lesson?.title ?? '',
                accuracy: s.finalAccuracy ?? 0,
                completedAt: (s.completedAt ?? s.updatedAt).toISOString(),
            })),
        });
    }

    private async ensureBlanks(session: DictationSession, segments: ListeningSegment[]): Promise<Record<string, BlankRange[]>> {
        if (session.blanks && segments.every((segment) => session.blanks![segment.idx])) return session.blanks;
        const weakness = await this.findWeakness(session.userId);
        const blanks: Record<string, BlankRange[]> = {};
        for (const segment of segments) {
            blanks[segment.idx] =
                session.blanks?.[segment.idx] ??
                chooseBlanks(buildLayout(segment.text, segment.words), segment.words, weakness, [session.id, segment.idx]);
        }
        await this.sessions.update({ id: session.id }, { blanks });
        session.blanks = blanks;
        return blanks;
    }

    private async findWeakness(userId: string): Promise<Weakness> {
        const rows = await this.attempts.find({ where: { userId, isFinal: true }, order: { id: 'DESC' }, take: 1000 });
        const aggregate = aggregateFinalAttempts(rows.map(toLite), 60);
        return {
            words: new Set(aggregate.topMistakes.map((item) => wordKey(item.word))),
            acoustic: new Set(
                aggregate.acoustic
                    .filter((s) => s.exposures >= WEAK_TAG_MIN_EXPOSURES && s.missRate - aggregate.baselineMissRate >= WEAK_TAG_MIN_GAP)
                    .map((s) => s.tag),
            ),
        };
    }

    private gradeBlanks(segment: ListeningSegment, blanks: BlankRange[], answers: string[]) {
        const layout = buildLayout(segment.text, segment.words);
        return gradeGaps(
            layout.units.length,
            blanks.map((range, i) => {
                const isSpelled = layout.spelled.some((item) => item.start === range.start);
                const raw = layout.units.slice(range.start, range.end + 1).join(' ');
                const typed = sanitizeTypedText(answers[i] ?? '');
                return {
                    ...range,
                    expected: isSpelled ? spelledLetters(raw) : coreOf(raw),
                    typed: isSpelled ? typed.replace(/[^\p{L}\p{N}]/gu, '') : typed,
                };
            }),
            segment.words,
        );
    }

    private marksFor(segment: ListeningSegment, attempt: DictationAttempt, blanks: BlankRange[]) {
        if (attempt.difficulty !== 'gap') return buildMarks(attempt.result.diff);
        return this.gradeBlanks(segment, blanks, attempt.answers ?? []).marks;
    }

    private async requireSession(userId: string, sessionId: number): Promise<DictationSession> {
        const session = await this.sessions.findOne({ where: { id: sessionId, userId } });
        if (!session) throw new NotFoundException(AppErrorCode.LISTENING_SESSION_NOT_FOUND);
        return session;
    }

    private async recordAttempt(
        userId: string,
        sessionId: number,
        idx: number,
        rawTyped: string,
        revealRequested: boolean,
        telemetry: AttemptTelemetryDto,
        rawAnswers?: string[],
    ): Promise<SubmitResponse> {
        const answers = rawAnswers?.map(sanitizeTypedText) ?? null;
        const typedText = answers ? answers.join(' | ') : sanitizeTypedText(rawTyped);
        if (typedText.length > MAX_TYPED_LENGTH) throw new BadRequestException(AppErrorCode.LISTENING_ANSWER_TOO_LONG);
        if (!revealRequested && (answers ? answers.every((item) => !item) : !typedText)) throw new BadRequestException(AppErrorCode.LISTENING_EMPTY_ANSWER);

        if (answers) {
            const owned = await this.requireSession(userId, sessionId);
            const segments = await this.segments.find({ where: { lessonId: owned.lessonId }, order: { idx: 'ASC' } });
            await this.ensureBlanks(owned, segments);
        }

        return this.dataSource.transaction(async (manager) => {
            const session = await manager
                .getRepository(DictationSession)
                .createQueryBuilder('s')
                .setLock('pessimistic_write')
                .where('s.id = :sessionId AND s.userId = :userId', { sessionId, userId })
                .getOne();
            if (!session) throw new NotFoundException(AppErrorCode.LISTENING_SESSION_NOT_FOUND);

            const segment = await manager.getRepository(ListeningSegment).findOne({ where: { lessonId: session.lessonId, idx } });
            if (!segment) throw new NotFoundException(AppErrorCode.LISTENING_SEGMENT_NOT_FOUND);

            const existing = await manager.getRepository(DictationAttempt).find({
                where: { sessionId, segmentIdx: idx },
                order: { attemptNo: 'ASC' },
            });
            const last = existing[existing.length - 1];
            const total = await manager.getRepository(ListeningSegment).count({ where: { lessonId: session.lessonId } });

            if (
                last &&
                last.typedText === typedText &&
                last.revealed === revealRequested &&
                Date.now() - last.createdAt.getTime() < DUPLICATE_SUBMIT_WINDOW_MS
            ) {
                return this.toResponse(manager, session, segment, last, total);
            }
            if (session.status === 'completed') throw new ConflictException(AppErrorCode.LISTENING_SESSION_COMPLETED);
            if (existing.some((item) => item.isFinal)) throw new ConflictException(AppErrorCode.LISTENING_SEGMENT_FINISHED);

            const blanks = session.blanks?.[idx] ?? [];
            const layout = buildLayout(segment.text, segment.words);
            const grade = answers
                ? this.gradeBlanks(segment, blanks, answers)
                : excludeUnits(gradeDictation(segment.text, typedText, segment.words), new Set([...layout.given, ...layout.masked]));
            const attemptNo = existing.length + 1;
            const isFinal = revealRequested || grade.isPerfect || session.mode === 'immediate' || attemptNo > MAX_REVISIONS;
            const attempt = await manager.getRepository(DictationAttempt).save(
                manager.getRepository(DictationAttempt).create({
                    sessionId,
                    userId,
                    segmentId: segment.id,
                    segmentIdx: idx,
                    attemptNo,
                    typedText,
                    difficulty: answers ? 'gap' : 'full',
                    answers,
                    accuracy: grade.accuracy,
                    correct: grade.correct,
                    total: grade.total,
                    result: { diff: grade.diff, unitStatus: grade.unitStatus },
                    revealed: revealRequested && !grade.isPerfect,
                    isFinal,
                    hintsUsed: telemetry.hintsUsed ?? 0,
                    replayCount: telemetry.replayCount ?? 0,
                    durationMs: telemetry.durationMs ?? 0,
                    playbackRate: telemetry.playbackRate ?? 1,
                    createdAt: new Date(),
                }),
            );
            return this.toResponse(manager, session, segment, attempt, total);
        });
    }

    private async toResponse(
        manager: EntityManager,
        session: DictationSession,
        segment: ListeningSegment,
        attempt: DictationAttempt,
        totalSegments: number,
    ): Promise<SubmitResponse> {
        const finals = await manager.getRepository(DictationAttempt).find({
            where: { sessionId: session.id, isFinal: true },
            select: { segmentIdx: true },
        });
        const finishedSet = new Set(finals.map((item) => item.segmentIdx));
        const completed = finishedSet.size >= totalSegments;

        if (attempt.isFinal) {
            const nextIdx = pickNextIdx(finishedSet, totalSegments, segment.idx);
            if (session.status !== 'completed') {
                session.currentIdx = nextIdx ?? segment.idx;
                if (completed) await this.completeSession(manager, session);
                else await manager.getRepository(DictationSession).save(session);
            }
        }

        const lite = toLite(attempt);
        const nextIdx = completed ? null : pickNextIdx(finishedSet, totalSegments, segment.idx);
        return {
            attemptNo: attempt.attemptNo,
            accuracy: attempt.accuracy,
            correct: attempt.correct,
            total: attempt.total,
            isPerfect: isPerfectAttempt(lite),
            final: attempt.isFinal,
            revealed: attempt.revealed,
            canRetry: !attempt.isFinal,
            mode: session.mode,
            marks: attempt.isFinal ? null : this.marksFor(segment, attempt, session.blanks?.[segment.idx] ?? []),
            reveal: attempt.isFinal
                ? { expectedText: segment.text, diff: attempt.result.diff, unitStatus: attempt.result.unitStatus }
                : null,
            progress: { finished: finishedSet.size, total: totalSegments, completed, nextIdx },
        };
    }

    private async completeSession(manager: EntityManager, session: DictationSession): Promise<void> {
        const segments = await manager
            .getRepository(ListeningSegment)
            .find({ where: { lessonId: session.lessonId }, order: { idx: 'ASC' } });
        const attempts = await manager.getRepository(DictationAttempt).find({ where: { sessionId: session.id } });
        const summary = buildSummary(
            segments.map((s) => ({ idx: s.idx, speaker: s.speaker, text: s.text, wordCount: s.wordCount })),
            attempts.map(toLite),
        );
        session.status = 'completed';
        session.completedAt = new Date();
        session.finalAccuracy = summary.overallAccuracy;
        session.summary = summary;
        await manager.getRepository(DictationSession).save(session);
        this.logger.log(`Hoàn thành session ${session.id} (user ${session.userId}) accuracy=${summary.overallAccuracy}`);
    }
}
