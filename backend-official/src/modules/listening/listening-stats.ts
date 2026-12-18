import { AcousticTag, DiffOp, ErrorTag } from './dictation-grader';
import {
    AcousticStat,
    AttemptLite,
    DictationSummary,
    ErrorTagStat,
    ListeningInsight,
    ListeningProfile,
    MistakeWord,
    SegmentLite,
    SegmentSummary,
} from './listening.types';

const OPS: DiffOp[] = ['match', 'spelling', 'homophone', 'substitution', 'missing', 'extra'];
const ACOUSTIC_TAGS: AcousticTag[] = ['short_word', 'weak_energy', 'linked_speech', 'final_stop'];
const ERROR_OPS = new Set<DiffOp>(['spelling', 'homophone', 'substitution', 'missing']);

export const INSIGHT_MIN_EXPOSURES = 12;
export const INSIGHT_MIN_GAP = 0.12;
export const INSIGHT_MIN_TAG_ERRORS = 5;
export const INSIGHT_MIN_TAG_SHARE = 0.2;

export const isPerfectAttempt = (attempt: AttemptLite): boolean =>
    attempt.total > 0 && attempt.correct === attempt.total && attempt.result.diff.every((entry) => entry.op !== 'extra');

const round = (value: number, digits = 4): number => {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
};

const emptyOpCounts = (): Record<DiffOp, number> => OPS.reduce((acc, op) => ({ ...acc, [op]: 0 }), {} as Record<DiffOp, number>);

export interface Aggregate {
    opCounts: Record<DiffOp, number>;
    errorTags: ErrorTagStat[];
    acoustic: AcousticStat[];
    topMistakes: MistakeWord[];
    baselineMissRate: number;
}

export function aggregateFinalAttempts(finals: AttemptLite[], topLimit = 8): Aggregate {
    const opCounts = emptyOpCounts();
    const tagCounts = new Map<ErrorTag, number>();
    const exposures = new Map<AcousticTag, number>();
    const misses = new Map<AcousticTag, number>();
    const mistakes = new Map<string, number>();
    let expectedEntries = 0;
    let missedEntries = 0;

    for (const attempt of finals) {
        for (const entry of attempt.result.diff) {
            opCounts[entry.op] += 1;
            if (entry.expected !== undefined) {
                expectedEntries += 1;
                if (entry.op !== 'match') missedEntries += 1;
            }
            if (ERROR_OPS.has(entry.op)) {
                for (const tag of entry.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
                if (entry.expected) {
                    const key = entry.expected.toLowerCase();
                    mistakes.set(key, (mistakes.get(key) ?? 0) + 1);
                }
            }
            if (entry.ax && entry.expected !== undefined) {
                for (const tag of entry.ax) {
                    exposures.set(tag, (exposures.get(tag) ?? 0) + 1);
                    if (entry.op !== 'match') misses.set(tag, (misses.get(tag) ?? 0) + 1);
                }
            }
        }
    }

    const errorTags: ErrorTagStat[] = Array.from(tagCounts.entries())
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    const acoustic: AcousticStat[] = ACOUSTIC_TAGS.filter((tag) => (exposures.get(tag) ?? 0) > 0).map((tag) => {
        const exposed = exposures.get(tag) ?? 0;
        const missed = misses.get(tag) ?? 0;
        return { tag, exposures: exposed, misses: missed, missRate: round(missed / exposed) };
    });
    const topMistakes: MistakeWord[] = Array.from(mistakes.entries())
        .map(([word, count]) => ({ word, count }))
        .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
        .slice(0, topLimit);

    return {
        opCounts,
        errorTags,
        acoustic,
        topMistakes,
        baselineMissRate: expectedEntries === 0 ? 0 : round(missedEntries / expectedEntries),
    };
}

export function buildSummary(segments: SegmentLite[], attempts: AttemptLite[]): DictationSummary {
    const bySegment = new Map<number, AttemptLite[]>();
    for (const attempt of attempts) {
        const list = bySegment.get(attempt.segmentIdx) ?? [];
        list.push(attempt);
        bySegment.set(attempt.segmentIdx, list);
    }

    const finals: AttemptLite[] = [];
    const segmentSummaries: SegmentSummary[] = [];
    let totalWords = 0;
    let correctWords = 0;
    let firstTotal = 0;
    let firstCorrect = 0;
    let perfectFirstTry = 0;
    let perfectAfterRetry = 0;
    let revealedCount = 0;
    let totalReplays = 0;
    let totalHints = 0;
    let totalTimeMs = 0;

    for (const segment of segments) {
        const list = (bySegment.get(segment.idx) ?? []).sort((a, b) => a.attemptNo - b.attemptNo);
        const first = list[0];
        const final = list.find((item) => item.isFinal) ?? list[list.length - 1];
        for (const item of list) {
            totalReplays += item.replayCount;
            totalHints += item.hintsUsed;
            totalTimeMs += item.durationMs;
        }
        const segmentTotal = final?.total ?? segment.wordCount;
        totalWords += segmentTotal;
        correctWords += final?.correct ?? 0;
        firstTotal += first?.total ?? segment.wordCount;
        firstCorrect += first?.correct ?? 0;

        const firstPerfect = first ? isPerfectAttempt(first) : false;
        if (firstPerfect) perfectFirstTry += 1;
        else if (final && !final.revealed && isPerfectAttempt(final)) perfectAfterRetry += 1;
        if (final?.revealed) revealedCount += 1;
        if (final) finals.push(final);

        segmentSummaries.push({
            idx: segment.idx,
            speaker: segment.speaker,
            text: segment.text,
            accuracy: final?.accuracy ?? 0,
            correct: final?.correct ?? 0,
            total: segmentTotal,
            attempts: list.length,
            revealed: final?.revealed ?? false,
            firstTryPerfect: firstPerfect,
            replayCount: list.reduce((sum, item) => sum + item.replayCount, 0),
            hintsUsed: list.reduce((sum, item) => sum + item.hintsUsed, 0),
            unitStatus: final?.result.unitStatus ?? [],
            diff: final?.result.diff ?? [],
        });
    }

    const aggregate = aggregateFinalAttempts(finals);
    return {
        overallAccuracy: totalWords === 0 ? 0 : round(correctWords / totalWords),
        firstTryAccuracy: firstTotal === 0 ? 0 : round(firstCorrect / firstTotal),
        totalWords,
        correctWords,
        segmentCount: segments.length,
        perfectFirstTry,
        perfectAfterRetry,
        revealedCount,
        totalReplays,
        totalHints,
        totalTimeMs,
        opCounts: aggregate.opCounts,
        errorTags: aggregate.errorTags,
        acoustic: aggregate.acoustic,
        topMistakes: aggregate.topMistakes,
        segments: segmentSummaries,
    };
}

export function buildInsights(aggregate: Aggregate): ListeningInsight[] {
    const scored: { insight: ListeningInsight; weight: number }[] = [];
    const pct = (value: number) => Math.round(value * 100);

    for (const stat of aggregate.acoustic) {
        const gap = stat.missRate - aggregate.baselineMissRate;
        if (stat.exposures >= INSIGHT_MIN_EXPOSURES && gap >= INSIGHT_MIN_GAP) {
            scored.push({
                weight: gap,
                insight: {
                    code: `acoustic.${stat.tag}`,
                    params: {
                        missRate: pct(stat.missRate),
                        baseline: pct(aggregate.baselineMissRate),
                        exposures: stat.exposures,
                        misses: stat.misses,
                    },
                },
            });
        }
    }

    const totalErrors =
        aggregate.opCounts.spelling + aggregate.opCounts.homophone + aggregate.opCounts.substitution + aggregate.opCounts.missing;
    if (totalErrors >= INSIGHT_MIN_TAG_ERRORS) {
        for (const stat of aggregate.errorTags) {
            const share = stat.count / totalErrors;
            if (stat.count >= INSIGHT_MIN_TAG_ERRORS && share >= INSIGHT_MIN_TAG_SHARE) {
                scored.push({
                    weight: share,
                    insight: { code: `tag.${stat.tag}`, params: { count: stat.count, share: pct(share) } },
                });
            }
        }
        const spellingShare = aggregate.opCounts.spelling / totalErrors;
        if (aggregate.opCounts.spelling >= INSIGHT_MIN_TAG_ERRORS && spellingShare >= 0.25) {
            scored.push({
                weight: spellingShare,
                insight: { code: 'op.spelling', params: { count: aggregate.opCounts.spelling, share: pct(spellingShare) } },
            });
        }
        const homophoneShare = aggregate.opCounts.homophone / totalErrors;
        if (aggregate.opCounts.homophone >= 3 && homophoneShare >= 0.1) {
            scored.push({
                weight: homophoneShare,
                insight: { code: 'op.homophone', params: { count: aggregate.opCounts.homophone, share: pct(homophoneShare) } },
            });
        }
    }

    return scored.sort((a, b) => b.weight - a.weight).map((item) => item.insight);
}

export interface ProfileInput {
    finals: AttemptLite[];
    sessionsCompleted: number;
    recentSessions: { id: number; lessonTitle: string; accuracy: number; completedAt: string }[];
}

export function buildProfile(input: ProfileInput): ListeningProfile {
    const aggregate = aggregateFinalAttempts(input.finals, 10);
    let words = 0;
    let correct = 0;
    for (const attempt of input.finals) {
        words += attempt.total;
        correct += attempt.correct;
    }
    return {
        sessionsCompleted: input.sessionsCompleted,
        segmentsFinished: input.finals.length,
        wordsHeard: words,
        overallAccuracy: words === 0 ? 0 : round(correct / words),
        baselineMissRate: aggregate.baselineMissRate,
        opCounts: aggregate.opCounts,
        errorTags: aggregate.errorTags,
        acoustic: aggregate.acoustic,
        topMistakes: aggregate.topMistakes,
        recentSessions: input.recentSessions,
        insights: buildInsights(aggregate),
        byDifficulty: (['gap', 'full'] as const)
            .map((difficulty) => {
                const mine = input.finals.filter((attempt) => (attempt.difficulty ?? 'full') === difficulty);
                const total = mine.reduce((sum, attempt) => sum + attempt.total, 0);
                const right = mine.reduce((sum, attempt) => sum + attempt.correct, 0);
                return { difficulty, words: total, accuracy: total === 0 ? 0 : round(right / total) };
            })
            .filter((item) => item.words > 0),
    };
}
