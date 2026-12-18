export type StageKey = 'foundation' | 'intermediate' | 'advanced';

export interface Stage {
    key: StageKey;
    //new words a day
    newWords: number;
    //CEFR levels in the order new words are picked
    wordLevels: string[];
    listeningSections: number[];
    speakingParts: number[];
}

export const STAGES: Record<StageKey, Stage> = {
    foundation: { key: 'foundation', newWords: 8, wordLevels: ['A2', 'B1', 'B2', 'C1'], listeningSections: [1, 2], speakingParts: [1] },
    intermediate: { key: 'intermediate', newWords: 12, wordLevels: ['B2', 'B1', 'C1', 'A2'], listeningSections: [2, 3, 1], speakingParts: [2, 1, 3] },
    advanced: { key: 'advanced', newWords: 15, wordLevels: ['C1', 'C2', 'B2', 'B1'], listeningSections: [4, 3], speakingParts: [3, 2] },
};

//with this many cards waiting, new words are halved so the pile can shrink
export const BACKLOG_LIMIT = 60;
export const FINAL_DAYS = 30;
export const REVIEW_LIMIT = 40;

export const stageOf = (band: number): Stage => {
    if (band < 5) return STAGES.foundation;
    if (band < 6.5) return STAGES.intermediate;
    return STAGES.advanced;
};

export const newWordQuota = (stage: Stage, dueCount: number, daysToExam: number | null): number => {
    const busy = dueCount > BACKLOG_LIMIT;
    const examSoon = daysToExam !== null && daysToExam >= 0 && daysToExam <= FINAL_DAYS;
    return busy || examSoon ? Math.ceil(stage.newWords / 2) : stage.newWords;
};

export const dayKey = (date: Date): string => {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const addDays = (date: Date, days: number): Date => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
};

export const daysUntil = (examDate: string | null, today: Date): number | null => {
    if (!examDate) return null;
    const [year, month, day] = examDate.split('-').map(Number);
    return Math.round((new Date(year, month - 1, day).getTime() - startOfDay(today).getTime()) / 86400000);
};

//today does not break the streak until it is over
export const streakOf = (activeDays: Set<string>, today: Date): number => {
    let cursor = activeDays.has(dayKey(today)) ? today : addDays(today, -1);
    let streak = 0;
    while (activeDays.has(dayKey(cursor))) {
        streak++;
        cursor = addDays(cursor, -1);
    }
    return streak;
};
