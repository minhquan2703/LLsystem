import {
    FSRS_DEFAULT_WEIGHTS as W,
    initialDifficulty,
    initialStability,
    nextInterval,
    qualityToRating,
    retrievability,
    scheduleReview,
} from './fsrs';

describe('FSRS-4.5', () => {
    const now = new Date('2026-11-19T00:00:00Z');
    const DAY = 24 * 60 * 60 * 1000;

    it('xác suất nhớ đúng 90% khi t = S', () => {
        expect(retrievability(10, 10)).toBeCloseTo(0.9, 6);
        expect(retrievability(0, 10)).toBeCloseTo(1, 6);
    });

    it('khoảng ôn bằng độ ổn định khi mức nhớ mong muốn là 90%', () => {
        expect(nextInterval(10, 0.9)).toBe(10);
        expect(nextInterval(3.7145, 0.9)).toBe(4);
        //mong muốn nhớ cao hơn thì phải ôn sớm hơn
        expect(nextInterval(10, 0.95)).toBeLessThan(10);
        //giới hạn trên
        expect(nextInterval(10000, 0.9, 365)).toBe(365);
    });

    it('lần ôn đầu: độ ổn định và độ khó khởi tạo theo đánh giá', () => {
        expect(initialStability(3, W)).toBeCloseTo(3.7145, 4);
        expect(initialDifficulty(3, W)).toBeCloseTo(5.1618, 4);
        expect(initialDifficulty(1, W)).toBeGreaterThan(initialDifficulty(4, W));

        const good = scheduleReview({ stability: null, difficulty: null, lastReview: null }, 3, now);
        expect(good.stability).toBeCloseTo(3.7145, 4);
        expect(good.scheduledDays).toBe(4);
        expect(good.nextReview.getTime()).toBe(now.getTime() + 4 * DAY);

        const again = scheduleReview({ stability: null, difficulty: null, lastReview: null }, 1, now);
        expect(again.scheduledDays).toBe(1);
        const easy = scheduleReview({ stability: null, difficulty: null, lastReview: null }, 4, now);
        expect(easy.scheduledDays).toBe(14);
    });

    it('trả lời đúng đúng hạn thì độ ổn định tăng, Easy > Good > Hard', () => {
        const base = { stability: 10, difficulty: 5, lastReview: new Date(now.getTime() - 10 * DAY) };
        const hard = scheduleReview(base, 2, now);
        const good = scheduleReview(base, 3, now);
        const easy = scheduleReview(base, 4, now);
        expect(good.stability).toBeGreaterThan(10);
        expect(hard.stability).toBeLessThan(good.stability);
        expect(easy.stability).toBeGreaterThan(good.stability);
        expect(good.retrievability).toBeCloseTo(0.9, 6);
        expect(good.elapsedDays).toBeCloseTo(10, 6);
    });

    it('quên (Again) thì độ ổn định giảm và hôm sau ôn lại', () => {
        const base = { stability: 10, difficulty: 5, lastReview: new Date(now.getTime() - 10 * DAY) };
        const again = scheduleReview(base, 1, now);
        expect(again.stability).toBeLessThan(10);
        expect(again.scheduledDays).toBe(1);
        //độ khó tăng khi quên
        expect(again.difficulty).toBeGreaterThan(5);
    });

    it('ôn muộn hơn hạn thì được thưởng nhiều hơn khi vẫn nhớ', () => {
        const onTime = scheduleReview({ stability: 10, difficulty: 5, lastReview: new Date(now.getTime() - 10 * DAY) }, 3, now);
        const late = scheduleReview({ stability: 10, difficulty: 5, lastReview: new Date(now.getTime() - 30 * DAY) }, 3, now);
        expect(late.stability).toBeGreaterThan(onTime.stability);
    });

    it('độ khó luôn nằm trong khoảng 1–10', () => {
        let card = { stability: null as number | null, difficulty: null as number | null, lastReview: null as Date | null };
        let t = now;
        for (let i = 0; i < 30; i++) {
            const r = scheduleReview(card, 1, t);
            card = { stability: r.stability, difficulty: r.difficulty, lastReview: t };
            t = new Date(t.getTime() + DAY);
            expect(r.difficulty).toBeGreaterThanOrEqual(1);
            expect(r.difficulty).toBeLessThanOrEqual(10);
        }
    });

    it('quy đổi chất lượng q thành đánh giá 1–4', () => {
        expect([0, 1, 2, 3, 4, 5].map(qualityToRating)).toEqual([1, 1, 1, 2, 3, 4]);
    });
});
