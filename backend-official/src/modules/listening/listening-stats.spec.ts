import { gradeDictation, WordFeatures } from './dictation-grader';
import { AttemptLite, SegmentLite } from './listening.types';
import {
    aggregateFinalAttempts,
    buildInsights,
    buildProfile,
    buildSummary,
    INSIGHT_MIN_EXPOSURES,
    isPerfectAttempt,
} from './listening-stats';

const feature = (t: string, durMs: number, extra: Partial<WordFeatures> = {}): WordFeatures => ({
    t,
    start: 0,
    end: durMs,
    durMs,
    gapAfterMs: 0,
    rmsRelDb: 0,
    f0RelSt: null,
    cls: 'content',
    nPhones: 3,
    finalStop: false,
    linkedNext: false,
    lastPhone: '',
    ...extra,
});

const makeAttempt = (
    segmentIdx: number,
    attemptNo: number,
    expected: string,
    typed: string,
    options: { isFinal?: boolean; revealed?: boolean; features?: WordFeatures[]; replay?: number } = {},
): AttemptLite => {
    const grade = gradeDictation(expected, typed, options.features);
    return {
        segmentIdx,
        attemptNo,
        accuracy: grade.accuracy,
        correct: grade.correct,
        total: grade.total,
        result: { diff: grade.diff, unitStatus: grade.unitStatus },
        revealed: options.revealed ?? false,
        isFinal: options.isFinal ?? true,
        hintsUsed: 0,
        replayCount: options.replay ?? 2,
        durationMs: 5000,
    };
};

const segments: SegmentLite[] = [
    { idx: 0, speaker: 'A', text: 'I want to hire a car', wordCount: 6 },
    { idx: 1, speaker: 'B', text: 'Good morning', wordCount: 2 },
    { idx: 2, speaker: 'A', text: 'It starts in San Francisco', wordCount: 5 },
];

describe('listening-stats — buildSummary', () => {
    it('tính độ chính xác tổng, lần đầu, số câu đúng ngay / sau sửa / xem đáp án', () => {
        const attempts = [
            makeAttempt(0, 1, segments[0].text, 'I want to hire a car'),
            makeAttempt(1, 1, segments[1].text, 'good', { isFinal: false }),
            makeAttempt(1, 2, segments[1].text, 'good morning'),
            makeAttempt(2, 1, segments[2].text, 'it starts', { isFinal: true, revealed: true }),
        ];
        const summary = buildSummary(segments, attempts);
        expect(summary.segmentCount).toBe(3);
        expect(summary.perfectFirstTry).toBe(1);
        expect(summary.perfectAfterRetry).toBe(1);
        expect(summary.revealedCount).toBe(1);
        expect(summary.totalWords).toBe(6 + 2 + 5);
        expect(summary.correctWords).toBe(6 + 2 + 2);
        expect(summary.overallAccuracy).toBeCloseTo(10 / 13, 3);
        expect(summary.firstTryAccuracy).toBeCloseTo((6 + 1 + 2) / 13, 3);
        expect(summary.totalReplays).toBe(2 * 4);
        expect(summary.totalTimeMs).toBe(5000 * 4);
        expect(summary.segments).toHaveLength(3);
        expect(summary.segments[2].revealed).toBe(true);
    });

    it('phân đoạn chưa làm vẫn được tính vào tổng với 0 đúng', () => {
        const summary = buildSummary(segments, [makeAttempt(0, 1, segments[0].text, 'I want to hire a car')]);
        expect(summary.totalWords).toBe(6 + 2 + 5);
        expect(summary.correctWords).toBe(6);
        expect(summary.segments[1].attempts).toBe(0);
    });

    it('không có attempt nào thì không chia cho 0', () => {
        const summary = buildSummary(segments, []);
        expect(summary.overallAccuracy).toBe(0);
        expect(summary.firstTryAccuracy).toBe(0);
    });

    it('top lỗi đếm theo từ đáp án bị sót', () => {
        const attempts = [
            makeAttempt(0, 1, 'I want to hire a car', 'I want hire car'),
            makeAttempt(1, 1, 'to be or not to be', 'be or not be'),
        ];
        const summary = buildSummary(segments.slice(0, 2), attempts);
        const to = summary.topMistakes.find((m) => m.word === 'to');
        expect(to?.count).toBe(3);
    });
});

describe('listening-stats — isPerfectAttempt', () => {
    it('từ thừa làm mất hoàn hảo', () => {
        expect(isPerfectAttempt(makeAttempt(0, 1, 'good morning', 'good good morning'))).toBe(false);
        expect(isPerfectAttempt(makeAttempt(0, 1, 'good morning', 'good morning'))).toBe(true);
    });
});

describe('listening-stats — acoustic & insights', () => {
    const shortWeak = (t: string) => feature(t, 90, { rmsRelDb: -6 });
    const normal = (t: string) => feature(t, 320);

    const manyAttempts = (): AttemptLite[] => {
        const attempts: AttemptLite[] = [];
        for (let i = 0; i < 10; i += 1) {
            attempts.push(
                makeAttempt(i, 1, 'I want to hire a car', 'I want hire car', {
                    features: [normal('I'), normal('want'), shortWeak('to'), normal('hire'), shortWeak('a'), normal('car')],
                }),
            );
        }
        return attempts;
    };

    it('tỉ lệ sót theo cờ âm học', () => {
        const aggregate = aggregateFinalAttempts(manyAttempts());
        const short = aggregate.acoustic.find((a) => a.tag === 'short_word');
        expect(short?.exposures).toBe(20);
        expect(short?.misses).toBe(20);
        expect(short?.missRate).toBe(1);
        expect(aggregate.baselineMissRate).toBeCloseTo(20 / 60, 3);
    });

    it('sinh insight khi vượt ngưỡng và đủ mẫu', () => {
        const insights = buildInsights(aggregateFinalAttempts(manyAttempts()));
        const codes = insights.map((i) => i.code);
        expect(codes).toContain('acoustic.short_word');
        expect(codes).toContain('acoustic.weak_energy');
        expect(codes).toContain('tag.function_word');
    });

    it('không sinh insight khi quá ít mẫu', () => {
        const few = manyAttempts().slice(0, 1);
        expect(INSIGHT_MIN_EXPOSURES).toBeGreaterThan(2);
        expect(buildInsights(aggregateFinalAttempts(few))).toEqual([]);
    });

    it('buildProfile tổng hợp số liệu', () => {
        const profile = buildProfile({
            finals: manyAttempts(),
            sessionsCompleted: 3,
            recentSessions: [{ id: 1, lessonTitle: 'A', accuracy: 0.7, completedAt: '2026-12-01T00:00:00.000Z' }],
        });
        expect(profile.sessionsCompleted).toBe(3);
        expect(profile.segmentsFinished).toBe(10);
        expect(profile.wordsHeard).toBe(60);
        expect(profile.overallAccuracy).toBeCloseTo(40 / 60, 3);
        expect(profile.insights.length).toBeGreaterThan(0);
    });

    it('hồ sơ rỗng không lỗi', () => {
        const profile = buildProfile({ finals: [], sessionsCompleted: 0, recentSessions: [] });
        expect(profile.wordsHeard).toBe(0);
        expect(profile.overallAccuracy).toBe(0);
        expect(profile.insights).toEqual([]);
    });
});
