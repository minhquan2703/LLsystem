// FSRS-4.5 (Free Spaced Repetition Scheduler) — hàm thuần túy, không phụ thuộc framework nên dễ kiểm thử.
// Mô hình trí nhớ: mỗi thẻ (ở đây là một nghĩa của từ) có độ ổn định S (số ngày để xác suất nhớ giảm còn 90%)
// và độ khó D (1–10). Xác suất nhớ sau t ngày: R(t, S) = (1 + FACTOR · t / S) ^ DECAY.
// Tham khảo: Ye, Su, Cao (2022), "A stochastic shortest path algorithm for optimizing spaced repetition scheduling".

export type Rating = 1 | 2 | 3 | 4; // 1 = Again, 2 = Hard, 3 = Good, 4 = Easy

//17 tham số mặc định của FSRS-4.5; có thể thay bằng tham số tối ưu theo từng người (bảng user_fsrs_params)
export const FSRS_DEFAULT_WEIGHTS: number[] = [
    0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587,
    0.2272, 2.8755,
];
export const FSRS_DEFAULT_RETENTION = 0.9;
export const FSRS_MAX_INTERVAL = 365;

const DECAY = -0.5;
const FACTOR = 19 / 81;
const DAY_MS = 24 * 60 * 60 * 1000;

const clamp = (value: number, min: number, max: number): number => Math.min(Math.max(value, min), max);

export interface FsrsCard {
    stability: number | null;
    difficulty: number | null;
    lastReview: Date | null;
}

export interface FsrsResult {
    stability: number;
    difficulty: number;
    elapsedDays: number;
    scheduledDays: number;
    retrievability: number | null;
    nextReview: Date;
}

//xác suất nhớ sau elapsedDays ngày với độ ổn định stability
export const retrievability = (elapsedDays: number, stability: number): number =>
    Math.pow(1 + (FACTOR * elapsedDays) / stability, DECAY);

//số ngày cần chờ để xác suất nhớ giảm đúng bằng mức mong muốn
export const nextInterval = (
    stability: number,
    desiredRetention: number = FSRS_DEFAULT_RETENTION,
    maxInterval: number = FSRS_MAX_INTERVAL,
): number => {
    const days = (stability / FACTOR) * (Math.pow(desiredRetention, 1 / DECAY) - 1);
    return clamp(Math.round(days), 1, maxInterval);
};

export const initialStability = (rating: Rating, w: number[]): number => Math.max(w[rating - 1], 0.1);

export const initialDifficulty = (rating: Rating, w: number[]): number => clamp(w[4] - w[5] * (rating - 3), 1, 10);

export const nextDifficulty = (difficulty: number, rating: Rating, w: number[]): number => {
    const shifted = difficulty - w[6] * (rating - 3);
    //hồi quy về giá trị trung bình D0(Good) để độ khó không trôi quá xa
    return clamp(w[7] * initialDifficulty(3, w) + (1 - w[7]) * shifted, 1, 10);
};

export const nextRecallStability = (difficulty: number, stability: number, r: number, rating: Rating, w: number[]): number => {
    const hardPenalty = rating === 2 ? w[15] : 1;
    const easyBonus = rating === 4 ? w[16] : 1;
    return (
        stability *
        (1 +
            Math.exp(w[8]) * (11 - difficulty) * Math.pow(stability, -w[9]) * (Math.exp((1 - r) * w[10]) - 1) * hardPenalty * easyBonus)
    );
};

export const nextForgetStability = (difficulty: number, stability: number, r: number, w: number[]): number =>
    w[11] * Math.pow(difficulty, -w[12]) * (Math.pow(stability + 1, w[13]) - 1) * Math.exp((1 - r) * w[14]);

//quy đổi chất lượng q (0–5, từ điểm band của câu ví dụ) thành đánh giá FSRS 1–4
export const qualityToRating = (quality: number): Rating => {
    if (quality < 3) return 1;
    if (quality === 3) return 2;
    if (quality === 4) return 3;
    return 4;
};

const daysBetween = (from: Date, to: Date): number => Math.max(0, (to.getTime() - from.getTime()) / DAY_MS);

//tính trạng thái mới của thẻ sau một lần ôn
export const scheduleReview = (
    card: FsrsCard,
    rating: Rating,
    now: Date = new Date(),
    weights: number[] = FSRS_DEFAULT_WEIGHTS,
    desiredRetention: number = FSRS_DEFAULT_RETENTION,
): FsrsResult => {
    let stability: number;
    let difficulty: number;
    let elapsedDays = 0;
    let r: number | null = null;

    if (card.stability === null || card.difficulty === null || card.lastReview === null) {
        //lần ôn đầu tiên của thẻ
        stability = initialStability(rating, weights);
        difficulty = initialDifficulty(rating, weights);
    } else {
        elapsedDays = daysBetween(card.lastReview, now);
        r = retrievability(elapsedDays, card.stability);
        difficulty = nextDifficulty(card.difficulty, rating, weights);
        stability =
            rating === 1
                ? Math.min(nextForgetStability(card.difficulty, card.stability, r, weights), card.stability)
                : nextRecallStability(card.difficulty, card.stability, r, rating, weights);
        stability = Math.max(stability, 0.1);
    }

    //trả lời sai thì hôm sau ôn lại; còn lại ôn khi xác suất nhớ giảm xuống mức mong muốn
    const scheduledDays = rating === 1 ? 1 : nextInterval(stability, desiredRetention);
    const nextReview = new Date(now.getTime() + scheduledDays * DAY_MS);

    return { stability, difficulty, elapsedDays, scheduledDays, retrievability: r, nextReview };
};
