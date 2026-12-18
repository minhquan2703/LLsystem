export type DictationMode = 'immediate' | 'revise';
export type Difficulty = 'gap' | 'full';
export type GapPart = { t: 'text'; text: string } | { t: 'masked' } | { t: 'blank'; i: number; unit: number; pre: string; post: string };
export type DiffOp = 'match' | 'spelling' | 'homophone' | 'substitution' | 'missing' | 'extra';
export type ErrorTag = 'article' | 'function_word' | 'inflection_s' | 'inflection_ed' | 'number' | 'proper_noun' | 'spelled_letters';
export type AcousticTag = 'short_word' | 'weak_energy' | 'linked_speech' | 'final_stop';
export type UnitStatus = 'ok' | 'near' | 'wrong';
export type MarkKind = 'ok' | 'near' | 'wrong' | 'extra' | 'gap';

export interface DiffEntry {
    op: DiffOp;
    expected?: string;
    typed?: string;
    unit?: number;
    tags: ErrorTag[];
    ax?: AcousticTag[];
}

export interface Mark {
    kind: MarkKind;
    text?: string;
}

export interface RevealPayload {
    expectedText: string;
    diff: DiffEntry[];
    unitStatus: UnitStatus[];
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
    mode: DictationMode;
    marks: Mark[] | null;
    reveal: RevealPayload | null;
    progress: { finished: number; total: number; completed: boolean; nextIdx: number | null };
}

export interface LessonProgress {
    status: 'new' | 'in_progress' | 'completed';
    sessionId: number | null;
    finished: number;
    bestAccuracy: number | null;
    lastAccuracy: number | null;
    completedCount: number;
}

export interface LessonListItem {
    id: number;
    key: string;
    title: string;
    section: number;
    level: string | null;
    source: string;
    durationMs: number;
    segmentCount: number;
    wordCount: number;
    progress: LessonProgress;
}

export interface SegmentView {
    idx: number;
    speaker: string | null;
    wordCount: number;
    durationMs: number;
    attempts: number;
    finished: boolean;
    revealed: boolean;
    accuracy: number | null;
    firstTryPerfect: boolean;
    pending: { marks: Mark[]; typedText: string; difficulty: Difficulty; answers: string[] | null } | null;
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

export interface SessionState {
    session: {
        id: number;
        lessonId: number;
        mode: DictationMode;
        difficulty: Difficulty;
        status: 'in_progress' | 'completed';
        currentIdx: number;
        startedAt: string;
        completedAt: string | null;
        finalAccuracy: number | null;
    };
    lesson: { id: number; title: string; section: number; level: string | null; durationMs: number; segmentCount: number };
    segments: SegmentView[];
    progress: { finished: number; total: number; completed: boolean };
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

export interface SummaryResponse {
    session: { id: number; lessonId: number; mode: DictationMode; startedAt: string; completedAt: string | null; finalAccuracy: number | null };
    lesson: { id: number; title: string; section: number; level: string | null; durationMs: number };
    summary: DictationSummary;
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
    byDifficulty: { difficulty: Difficulty; words: number; accuracy: number }[];
}

export interface AudioPayload {
    url: string;
    expiresIn: number;
    durationMs: number;
}
