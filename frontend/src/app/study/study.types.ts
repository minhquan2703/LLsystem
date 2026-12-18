export type StageKey = 'foundation' | 'intermediate' | 'advanced';

export interface StudyPlan {
    currentBand: number | null;
    targetBand: number | null;
    daysToExam: number | null;
    streak: number;
    week: { date: string; active: boolean }[];
    stage: StageKey | null;
    tasks: {
        review: { done: number; left: number };
        newWords: { done: number; left: number };
        listening: { done: boolean; lesson: { id: number; title: string } | null };
        speaking: { done: boolean; part: number; question: { id: number; text: string } | null };
    } | null;
}
