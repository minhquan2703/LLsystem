import { BACKLOG_LIMIT, daysUntil, newWordQuota, STAGES, stageOf, streakOf } from './stages';

describe('study stages', () => {
    const today = new Date(2026, 11, 15, 10);

    it('splits the bands at 5.0 and 6.5', () => {
        expect(stageOf(0).key).toBe('foundation');
        expect(stageOf(4.5).key).toBe('foundation');
        expect(stageOf(5).key).toBe('intermediate');
        expect(stageOf(6).key).toBe('intermediate');
        expect(stageOf(6.5).key).toBe('advanced');
        expect(stageOf(8).key).toBe('advanced');
    });

    it('halves new words for a backlog or a close exam', () => {
        const stage = STAGES.intermediate;
        expect(newWordQuota(stage, 0, null)).toBe(12);
        expect(newWordQuota(stage, BACKLOG_LIMIT + 1, null)).toBe(6);
        expect(newWordQuota(stage, 0, 10)).toBe(6);
        expect(newWordQuota(stage, 0, -3)).toBe(12);
    });

    it('counts days to the exam from the calendar date', () => {
        expect(daysUntil('2026-12-16', today)).toBe(1);
        expect(daysUntil('2026-12-15', today)).toBe(0);
        expect(daysUntil(null, today)).toBeNull();
    });

    it('keeps the streak while today is still open', () => {
        expect(streakOf(new Set(['2026-12-13', '2026-12-14']), today)).toBe(2);
        expect(streakOf(new Set(['2026-12-13', '2026-12-14', '2026-12-15']), today)).toBe(3);
        expect(streakOf(new Set(['2026-12-12']), today)).toBe(0);
    });
});
