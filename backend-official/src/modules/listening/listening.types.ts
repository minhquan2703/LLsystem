import { AcousticTag, DiffEntry, DiffOp, ErrorTag, Mark, UnitStatus } from './dictation-grader';
import type { GapPart } from './gap-selector';

export interface AttemptResultPayload {
    diff: DiffEntry[];
    unitStatus: UnitStatus[];
}

export interface SegmentSummary {
    idx: number;
    speaker: string | null;
    text: string;
    accuracy: number;
    correct: number;
    total: number;
    attempts: number;
    revealed: boolean;
    firstTryPerfect: boolean;
    replayCount: number;
    hintsUsed: number;
    unitStatus: UnitStatus[];
    diff: DiffEntry[];
}

export interface AcousticStat {
    tag: AcousticTag;
    exposures: number;
    misses: number;
    missRate: number;
}

export interface ErrorTagStat {
    tag: ErrorTag;
    count: number;
}

export interface MistakeWord {
    word: string;
    count: number;
}

export interface DictationSummary {
    overallAccuracy: number;
    firstTryAccuracy: number;
    totalWords: number;
    correctWords: number;
    segmentCount: number;
    perfectFirstTry: number;
    perfectAfterRetry: number;
    revealedCount: number;
    totalReplays: number;
    totalHints: number;
    totalTimeMs: number;
    opCounts: Record<DiffOp, number>;
    errorTags: ErrorTagStat[];
    acoustic: AcousticStat[];
    topMistakes: MistakeWord[];
    segments: SegmentSummary[];
}

export interface ListeningInsight {
    code: string;
    params: Record<string, number | string>;
}

export interface ListeningProfile {
    sessionsCompleted: number;
    segmentsFinished: number;
    wordsHeard: number;
    overallAccuracy: number;
    baselineMissRate: number;
    opCounts: Record<DiffOp, number>;
    errorTags: ErrorTagStat[];
    acoustic: AcousticStat[];
    topMistakes: MistakeWord[];
    recentSessions: { id: number; lessonTitle: string; accuracy: number; completedAt: string }[];
    insights: ListeningInsight[];
    byDifficulty: { difficulty: 'gap' | 'full'; words: number; accuracy: number }[];
}

export interface SegmentLite {
    idx: number;
    speaker: string | null;
    text: string;
    wordCount: number;
}

export interface AttemptLite {
    segmentIdx: number;
    attemptNo: number;
    accuracy: number;
    correct: number;
    total: number;
    result: AttemptResultPayload;
    revealed: boolean;
    isFinal: boolean;
    hintsUsed: number;
    replayCount: number;
    durationMs: number;
    difficulty?: 'gap' | 'full';
}

export interface SubmitResponse {
    attemptNo: number;
    accuracy: number;
    correct: number;
    total: number;
    isPerfect: boolean;
    final: boolean;
    revealed: boolean;
    canRetry: boolean;
    mode: 'immediate' | 'revise';
    marks: Mark[] | null;
    reveal: { expectedText: string; diff: DiffEntry[]; unitStatus: UnitStatus[] } | null;
    progress: { finished: number; total: number; completed: boolean; nextIdx: number | null };
}

export interface SegmentState {
    idx: number;
    speaker: string | null;
    wordCount: number;
    durationMs: number;
    attempts: number;
    finished: boolean;
    revealed: boolean;
    accuracy: number | null;
    firstTryPerfect: boolean;
    pending: { marks: Mark[]; typedText: string; difficulty: 'gap' | 'full'; answers: string[] | null } | null;
    parts: GapPart[];
    names: string[];
    result: {
        expectedText: string;
        diff: DiffEntry[];
        unitStatus: UnitStatus[];
        correct: number;
        total: number;
        typedText: string;
    } | null;
}
