//Tạo một người dùng demo cùng lịch sử học "nhiều tháng" (luyện nói, luyện từ vựng, lịch ôn, hồ sơ điểm yếu).
//Dữ liệu là DỮ LIỆU MINH HỌA phục vụ demo, không phải kết quả thật của người học.
//
//  npx ts-node -r tsconfig-paths/register scripts/seed-demo-user.ts --yes        tạo (hoặc làm mới) người dùng demo
//  npx ts-node -r tsconfig-paths/register scripts/seed-demo-user.ts --remove --yes   xóa người dùng demo và toàn bộ dữ liệu của họ
//  npx ts-node -r tsconfig-paths/register scripts/seed-demo-user.ts --dry-run    sinh dữ liệu giả lập, không chạm cơ sở dữ liệu
//
//Cần có backend-official/.env (DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_NAME). Cần đã chạy backend ít nhất một lần
//(để TypeORM tạo bảng) và đã có câu hỏi luyện nói + từ vựng tiếng Anh trong cơ sở dữ liệu.

import * as fs from 'fs';
import * as path from 'path';
import { FSRS_DEFAULT_RETENTION, FSRS_DEFAULT_WEIGHTS, qualityToRating, scheduleReview } from '../src/modules/vocab-practice/fsrs';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { Client } = require('pg');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const bcrypt = require('bcrypt');

const DEMO_EMAIL = 'demo.hocvien@example.com';
const DEMO_NAME = 'Trần Thu Hà';
const DEMO_PASSWORD = 'Demo@2026';
const HISTORY_DAYS = 155;
const VN_OFFSET_HOURS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const args = new Set(process.argv.slice(2));

const loadEnv = (): Record<string, string> => {
    const file = path.join(__dirname, '..', '.env');
    const env: Record<string, string> = { ...(process.env as Record<string, string>) };
    if (fs.existsSync(file)) {
        for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
            if (match && env[match[1]] === undefined) {
                env[match[1]] = match[2].replace(/^["']|["']$/g, '');
            }
        }
    }
    return env;
};

//bộ sinh số ngẫu nhiên có hạt giống: mỗi lần chạy cho cùng một lịch sử
const makeRng = (seed: number) => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
const rand = makeRng(20261119);
const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)];
const chance = (p: number): boolean => rand() < p;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const roundHalf = (v: number): number => Math.round(v * 2) / 2;
const round1 = (v: number): number => Math.round(v * 10) / 10;

//thời điểm theo giờ Việt Nam (UTC+7) của một ngày cách hôm nay `daysAgo` ngày
const vnTime = (daysAgo: number, hour: number, minute: number): Date => {
    const now = new Date();
    const vnNow = new Date(now.getTime() + VN_OFFSET_HOURS * 3600 * 1000);
    const y = vnNow.getUTCFullYear();
    const m = vnNow.getUTCMonth();
    const d = vnNow.getUTCDate();
    return new Date(Date.UTC(y, m, d - daysAgo, hour - VN_OFFSET_HOURS, minute, 0));
};

interface Question {
    id: number;
    part: number;
    topic: string;
    questionText: string;
}
interface Sense {
    id: number;
    wordId: number;
    pos: string | null;
    glossEn: string;
    synonyms: string[];
    contextTags: string[];
    exampleEn: string | null;
    lemma: string;
}

// ===================== luyện nói =====================
const ERROR_SENTENCES = [
    { bad: 'I am agree with this idea', good: 'I agree with this idea', issue: "Không dùng 'am' trước động từ 'agree'." },
    { bad: 'it is more better than before', good: 'it is much better than before', issue: "'more better' là so sánh kép; dùng 'much better'." },
    { bad: 'my friends is very friendly', good: 'my friends are very friendly', issue: 'Chủ ngữ số nhiều phải đi với động từ số nhiều.' },
    { bad: 'I very like this place', good: 'I really like this place', issue: "'very' không bổ nghĩa cho động từ; dùng 'really' hoặc 'very much'." },
    { bad: "he don't have much free time", good: "he doesn't have much free time", issue: "Ngôi thứ ba số ít cần 'doesn't'." },
    { bad: 'I go there since three years', good: 'I have been going there for three years', issue: "Dùng hiện tại hoàn thành tiếp diễn với 'for' + khoảng thời gian." },
    { bad: 'there are many informations online', good: 'there is a lot of information online', issue: "'information' là danh từ không đếm được." },
    { bad: 'I made a progress in my speaking', good: 'I made progress in my speaking', issue: "'progress' không đếm được, không dùng mạo từ 'a'." },
];
const NEUTRAL_SENTENCES = [
    'It plays quite an important role in my daily routine.',
    'I usually spend a couple of hours on it after work.',
    'One reason is that it helps me relax after a long day.',
    'For example, last month I tried something new and it turned out to be really rewarding.',
    'On the other hand, I sometimes find it difficult to balance it with my job.',
    'Looking back, I think my attitude has changed quite a lot over the years.',
    'In my opinion, it would be great if more people had the chance to try it.',
    'I think it is very important because it brings a lot of good things to my life.',
    'Another thing worth mentioning is that my family also supports me in this.',
    'To sum up, I would say it has had a positive influence on how I see the world.',
];
const FILLERS = ['um', 'uh', 'you know', 'like'];
const VOCAB_PAIRS = [
    { original: 'good', better: 'beneficial' },
    { original: 'very important', better: 'crucial' },
    { original: 'a lot of', better: 'a great deal of' },
    { original: 'I like', better: 'I am fond of' },
    { original: 'big', better: 'considerable' },
    { original: 'I think', better: 'in my view' },
];
const PRON_NOTES = [
    "Phụ âm cuối như /s/, /t/ đôi khi bị bỏ, ví dụ trong 'months', 'asked'.",
    "Trọng âm từ nhiều âm tiết (ví dụ 'information', 'photograph') đôi khi đặt sai âm tiết.",
    "Âm /θ/ trong 'think', 'three' thường bị thay bằng /t/.",
    'Ngữ điệu cuối câu còn phẳng; thử xuống giọng rõ ràng ở câu khẳng định.',
    "Cặp /ɪ/ và /iː/ trong 'ship' và 'sheep' chưa phân biệt rõ.",
];
const STRENGTHS = [
    'Trả lời đúng trọng tâm và triển khai ý theo thứ tự hợp lý.',
    'Dùng được nhiều từ nối (however, for example, in addition) khá tự nhiên.',
    'Tốc độ nói ổn định, ít dừng quá lâu giữa các ý.',
    'Vốn từ theo chủ đề khá phong phú, có dùng một số cụm từ cố định.',
    'Phát âm nhìn chung dễ hiểu, ngữ điệu có lên xuống.',
];
const IMPROVEMENTS = [
    'Giảm từ đệm (um, uh, you know) bằng cách nghỉ ngắn thay vì chêm từ.',
    'Kiểm tra lại sự hòa hợp chủ ngữ - động từ và thì của động từ.',
    'Mở rộng câu trả lời bằng ví dụ cụ thể để tăng độ thuyết phục.',
    'Dùng thêm từ vựng ít phổ biến thay cho các từ như good, big, very.',
    'Luyện trọng âm từ và ngữ điệu cuối câu để nghe tự nhiên hơn.',
];

const sentenceCountFor = (part: number): number => (part === 2 ? 15 : part === 3 ? 8 : 5);

const buildAnswer = (q: Question, p: number) => {
    const topic = q.topic.toLowerCase();
    const count = sentenceCountFor(q.part);
    const errorBudget = p < 0.3 ? 3 : p < 0.65 ? 2 : chance(0.5) ? 1 : 0;
    const errors = [...ERROR_SENTENCES].sort(() => rand() - 0.5).slice(0, Math.min(errorBudget, ERROR_SENTENCES.length));
    const sentences: string[] = [`Well, when it comes to ${topic}, I would say it is something that matters to me.`];
    const pool = [...NEUTRAL_SENTENCES].sort(() => rand() - 0.5);
    while (sentences.length < count) {
        sentences.push(pool[(sentences.length - 1) % pool.length]);
    }
    const slots = [...Array(count - 1).keys()].map((i) => i + 1).sort(() => rand() - 0.5);
    errors.forEach((e, index) => {
        const slot = slots[index];
        if (slot !== undefined) {
            sentences[slot] = `${e.bad.charAt(0).toUpperCase()}${e.bad.slice(1)}.`;
        }
    });
    const fillerCount: Record<string, number> = {};
    const fillerRate = 0.55 - 0.4 * p;
    const withFillers = sentences.map((s) => {
        if (chance(fillerRate)) {
            const f = pick(FILLERS);
            fillerCount[f] = (fillerCount[f] ?? 0) + 1;
            return `${f.charAt(0).toUpperCase()}${f.slice(1)}, ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
        }
        return s;
    });
    const transcript = withFillers.join(' ');
    return { transcript, errors, fillerCount };
};

const buildAttempt = (q: Question, index: number, total: number, createdAt: Date) => {
    const p = total <= 1 ? 1 : index / (total - 1);
    const jitter = () => (rand() - 0.5) * 0.8;
    const fluency = clamp(roundHalf(5.0 + 1.5 * p + jitter()), 4, 8);
    const lexical = clamp(roundHalf(5.0 + 1.0 * p + jitter()), 4, 8);
    const grammar = clamp(roundHalf(4.5 + 1.5 * p + jitter()), 4, 8);
    const pronunciation = clamp(roundHalf(5.5 + 1.0 * p + jitter()), 4, 8);
    const overall = roundHalf((fluency + lexical + grammar + pronunciation) / 4);

    const { transcript, errors, fillerCount } = buildAnswer(q, p);
    const wordCount = transcript.split(/\s+/).filter(Boolean).length;
    const targetWpm = 92 + 30 * p + (rand() - 0.5) * 10;
    const durationSeconds = round1(clamp((wordCount / targetWpm) * 60, 6, 170));
    const wordsPerMinute = Math.round(wordCount / (durationSeconds / 60));
    const fillerWordCount = Object.values(fillerCount).reduce((a, b) => a + b, 0);
    const pauseCount = Math.max(1, Math.round((q.part === 2 ? 16 : 7) * (1.15 - 0.5 * p) + (rand() - 0.5) * 3));
    const longPauseCount = p < 0.4 ? (chance(0.6) ? 1 : 0) + (chance(0.25) ? 1 : 0) : chance(0.15) ? 1 : 0;
    const totalPauseSeconds = round1(pauseCount * (0.8 + rand() * 0.4) + longPauseCount * 1.6);

    const corrections = errors.map((e) => ({ quote: e.bad, issue: e.issue, suggestion: e.good }));
    const vocabularySuggestions = [...VOCAB_PAIRS].sort(() => rand() - 0.5).slice(0, 2 + (chance(0.4) ? 1 : 0));
    const pronunciationNotes = [...PRON_NOTES].sort(() => rand() - 0.5).slice(0, p < 0.5 ? 3 : 2);
    const feedback = {
        corrections,
        vocabularySuggestions,
        pronunciationNotes,
        strengths: [...STRENGTHS].sort(() => rand() - 0.5).slice(0, 2),
        improvements: [...IMPROVEMENTS].sort(() => rand() - 0.5).slice(0, 2),
        modelAnswer: `Honestly, ${q.topic.toLowerCase()} is a big part of my life. I would say the main reason is that it gives me a chance to learn and relax at the same time. For instance, last month I spent a whole weekend on it and I felt much more motivated afterwards. Of course, it is not always easy, but I have been making steady progress, and I believe it will keep benefiting me in the long run.`,
    };
    const metrics = { wordCount, wordsPerMinute, fillerWordCount, fillerWords: fillerCount, pauseCount, totalPauseSeconds, longPauseCount };

    //dữ liệu nhịp điệu và ngữ điệu minh họa (nPVI tăng dần theo thời gian)
    const nPVI = round1(clamp(45 + 12 * p + (rand() - 0.5) * 5, 38, 68));
    const contourPoints = 60;
    const f0Base = 198 + (rand() - 0.5) * 10;
    const pitchContour = Array.from({ length: contourPoints }, (_, i) => {
        const t = round1((i / (contourPoints - 1)) * durationSeconds * 100) / 100;
        const voiced = chance(0.72);
        const f0 = f0Base + 22 * Math.sin(i / 3.2) + 10 * Math.sin(i / 1.3) - 0.5 * i + (rand() - 0.5) * 6;
        return { t, f0: voiced ? Math.round(f0 * 10) / 10 : null };
    });
    const prosody = {
        intonation: {
            pitchRangeSemitones: round1(5.2 + 2.6 * p + rand()),
            f0Mean: round1(f0Base),
            f0Std: round1(24 + (rand() - 0.5) * 6),
            declinationSlope: round1(-0.8 - rand() * 0.6),
            voicedRatio: round1(0.55 + rand() * 0.15 + p * 0.05),
            terminalTone: chance(0.75) ? 'falling' : 'level',
            pitchContour,
        },
        alignment: null,
        rhythm: {
            nPVI,
            rPVI: round1(nPVI * 0.62 + rand() * 3),
            percentV: round1(38 + rand() * 6),
            varcoV: round1(46 + 14 * p + (rand() - 0.5) * 6),
            vocalicCount: Math.round(wordCount * 1.35),
            consonantalCount: Math.round(wordCount * 1.3),
            nativeRefNPVI: 65,
        },
        pronunciation: null,
        vowelSpace: null,
        error: null,
    };
    return { q, createdAt, durationSeconds, transcript, bands: { fluency, lexical, grammar, pronunciation, overall }, feedback, metrics, prosody };
};

const planSpeaking = (questions: Question[]) => {
    const perWeek = [2, 2, 3, 2, 2, 0, 2, 3, 2, 2, 2, 3, 0, 2, 2, 3, 2, 2, 3, 2, 2, 3];
    const dates: { daysAgo: number; hour: number; minute: number }[] = [];
    const startDaysAgo = HISTORY_DAYS;
    perWeek.forEach((n, week) => {
        const weekStart = startDaysAgo - week * 7;
        const dayOffsets = [0, 2, 4, 5, 6].sort(() => rand() - 0.5).slice(0, n).sort((a, b) => a - b);
        dayOffsets.forEach((off) => {
            const daysAgo = weekStart - off;
            if (daysAgo >= 1) {
                dates.push({ daysAgo, hour: 19 + Math.floor(rand() * 3), minute: Math.floor(rand() * 60) });
            }
        });
    });
    dates.sort((a, b) => b.daysAgo - a.daysAgo || a.hour - b.hour);

    const byPart = new Map<number, Question[]>();
    for (const q of questions) {
        byPart.set(q.part, [...(byPart.get(q.part) ?? []), q]);
    }
    const partCycle = [1, 1, 2, 3, 1, 2, 3, 1, 3, 2];
    const used: Question[] = [];
    return dates.map((d, i) => {
        const part = partCycle[i % partCycle.length];
        let q: Question;
        if (i >= 8 && i % 7 === 0 && used.length > 0) {
            q = used[Math.floor(i / 7) % Math.min(used.length, 6)];
        } else {
            const list = byPart.get(part) ?? questions;
            q = list[(i * 3) % list.length];
        }
        used.push(q);
        return buildAttempt(q, i, dates.length, vnTime(d.daysAgo, d.hour, d.minute));
    });
};

// ===================== từ vựng =====================
const EXAMPLE_FEEDBACK_POOL = [
    'Câu đúng ngữ pháp, dùng đúng nghĩa của từ. Có thể thêm chi tiết cụ thể để câu tự nhiên hơn.',
    'Dùng từ đúng nghĩa nhưng câu còn đơn giản; thử dùng cấu trúc phức hơn.',
    'Cần kiểm tra lại mạo từ và thì của động từ trong câu.',
    'Từ được dùng đúng ngữ cảnh và có kết hợp từ tự nhiên.',
];
const GEMINI_NOTES = [
    'Bạn dùng từ đồng nghĩa khá chính xác. Hãy chú ý sắc thái trang trọng giữa các từ.',
    'Các ví dụ ngày càng tự nhiên. Thử đặt câu có hai mệnh đề để tăng độ phức tạp.',
    'Nhiều từ đồng nghĩa hợp lý; một vài từ chưa đúng ngữ cảnh học thuật.',
];

const computeQuality = (synonymScore: number | null, exampleBand: number | null): number => {
    let quality = 3;
    if (exampleBand !== null) {
        if (exampleBand < 4) quality = 0;
        else if (exampleBand < 5) quality = 1;
        else if (exampleBand < 6) quality = 2;
        else if (exampleBand < 6.5) quality = 3;
        else if (exampleBand < 7.5) quality = 4;
        else quality = 5;
    }
    if (synonymScore !== null && synonymScore <= 0) quality = Math.min(2, quality);
    return quality;
};

interface Sm2 {
    repetitions: number;
    easeFactor: number;
    interval: number;
    lapseCount: number;
    streak: number;
}
const sm2Step = (s: Sm2, quality: number): Sm2 => {
    const next = { ...s };
    if (quality >= 3) {
        next.interval = s.repetitions === 0 ? 1 : s.repetitions === 1 ? 6 : Math.round(s.interval * s.easeFactor);
        next.interval = Math.min(next.interval, 365);
        next.easeFactor = clamp(s.easeFactor + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02) + (quality === 5 ? 0.05 : 0), 1.3, 2.8);
        next.repetitions = s.repetitions + 1;
        next.streak = s.streak + 1;
    } else {
        next.lapseCount = s.lapseCount + 1;
        next.streak = 0;
        next.repetitions = 0;
        next.interval = 1;
        next.easeFactor = clamp(s.easeFactor - (quality === 2 ? 0.1 : 0.2), 1.3, 2.8);
    }
    return next;
};

const planVocab = (senses: Sense[]) => {
    const topicMap = new Map<string, Sense[]>();
    for (const s of senses) {
        const topic = s.contextTags[0] ?? 'general';
        topicMap.set(topic, [...(topicMap.get(topic) ?? []), s]);
    }
    const topics = [...topicMap.keys()];
    const runCount = 20;
    const runs: any[] = [];
    for (let r = 0; r < runCount; r++) {
        const daysAgo = Math.round(HISTORY_DAYS - 3 - (r * (HISTORY_DAYS - 6)) / (runCount - 1) + (rand() - 0.5) * 2);
        const topic = topics[r % topics.length];
        const pool = [...(topicMap.get(topic) ?? senses)].sort(() => rand() - 0.5);
        const sessionCount = Math.min(2, Math.max(1, Math.floor(pool.length / 4)));
        const sessions: any[] = [];
        for (let si = 0; si < sessionCount; si++) {
            const chosen = pool.slice(si * 4, si * 4 + 4);
            const when = vnTime(daysAgo, 20 + si, 5 + Math.floor(rand() * 40));
            sessions.push({ index: si + 1, senses: chosen.length ? chosen : pool.slice(0, 4), createdAt: when });
        }
        runs.push({ topic, daysAgo, sessionCount, sessions });
    }
    runs.sort((a, b) => b.daysAgo - a.daysAgo);
    const total = runs.length;

    //mô phỏng từng lần ôn theo thời gian để có lịch ôn (FSRS + SM-2) và nhật ký ôn nhất quán
    const sm2: Map<number, Sm2> = new Map();
    const fsrs: Map<number, { stability: number | null; difficulty: number | null; lastReview: Date | null; nextReview: Date }> = new Map();
    const reviewLogs: any[] = [];
    const events: { senseId: number; topics: string[]; quality: number; at: Date }[] = [];

    runs.forEach((run, runIndex) => {
        const p = total <= 1 ? 1 : runIndex / (total - 1);
        run.attempts = [] as any[];
        for (const session of run.sessions) {
            session.attempts = session.senses.map((sense: Sense) => {
                const synPool = [...sense.synonyms].sort(() => rand() - 0.5);
                const matchCount = synPool.length ? clamp(Math.round(1 + p * 1.2 + rand()), 1, Math.min(3, synPool.length)) : 0;
                const synonymsInput = synPool.slice(0, matchCount);
                let rejected = 0;
                if (chance(0.3 - 0.2 * p)) {
                    synonymsInput.push(pick(['nice', 'thing', 'very', 'make', 'stuff']));
                    rejected = 1;
                }
                const synonymScore = synonymsInput.length ? matchCount - rejected : null;
                const exampleBand = clamp(roundHalf(4.5 + 2.5 * p + (rand() - 0.5) * 2), 3.5, 8);
                const model = sense.exampleEn && chance(0.5 + 0.3 * p) ? sense.exampleEn : null;
                const exampleInput = model
                    ? model.replace(/\.$/, '') + (chance(0.4) ? ' in my daily life.' : '.')
                    : `In my opinion, the word "${sense.lemma}" is useful when we talk about ${(sense.contextTags[0] ?? 'daily life').toLowerCase()}.`;
                const quality = computeQuality(synonymScore, exampleBand);
                const reviewAt = new Date(session.createdAt.getTime() + (events.length % 7) * 90 * 1000);

                const prev = fsrs.get(sense.id);
                const result = scheduleReview(
                    { stability: prev?.stability ?? null, difficulty: prev?.difficulty ?? null, lastReview: prev?.lastReview ?? null },
                    qualityToRating(quality),
                    reviewAt,
                    FSRS_DEFAULT_WEIGHTS,
                    FSRS_DEFAULT_RETENTION,
                );
                fsrs.set(sense.id, { stability: result.stability, difficulty: result.difficulty, lastReview: reviewAt, nextReview: result.nextReview });
                sm2.set(sense.id, sm2Step(sm2.get(sense.id) ?? { repetitions: 0, easeFactor: 2.5, interval: 1, lapseCount: 0, streak: 0 }, quality));
                reviewLogs.push({
                    senseId: sense.id,
                    rating: qualityToRating(quality),
                    elapsedDays: round1(result.elapsedDays),
                    scheduledDays: result.scheduledDays,
                    stability: result.stability,
                    difficulty: result.difficulty,
                    retrievability: result.retrievability,
                    reviewedAt: reviewAt,
                });
                events.push({ senseId: sense.id, topics: sense.contextTags.length ? sense.contextTags : [run.topic], quality, at: reviewAt });
                return {
                    senseId: sense.id,
                    synonymsInput,
                    synonymScore,
                    exampleInput,
                    exampleBand,
                    exampleFeedback: {
                        isGrammaticallyCorrect: exampleBand >= 5.5,
                        usesSenseCorrectly: exampleBand >= 5,
                        improvement: pick(EXAMPLE_FEEDBACK_POOL),
                    },
                    createdAt: reviewAt,
                };
            });
            session.note = pick(GEMINI_NOTES);
        }
    });

    //vài nghĩa đến hạn ôn hôm nay hoặc hôm qua để trang từ vựng có việc cần làm
    const senseIds = [...fsrs.keys()];
    const dueNow = [...senseIds].sort(() => rand() - 0.5).slice(0, Math.min(6, senseIds.length));
    dueNow.forEach((id, i) => {
        const entry = fsrs.get(id)!;
        entry.nextReview = vnTime(i % 3 === 0 ? 1 : 0, 6, 0);
    });

    return { runs, sm2, fsrs, reviewLogs, events };
};

// ===================== hồ sơ điểm yếu =====================
const buildProfile = (attempts: any[], events: { senseId: number; topics: string[]; quality: number; at: Date }[]) => {
    const rows = new Map<string, { dimension: string; key: string; score: number; observations: number; updatedAt: Date }>();
    const apply = (dimension: string, key: string, value: number, at: Date) => {
        const id = `${dimension}|${key}`;
        const cur = rows.get(id);
        const obs = clamp(value, 0, 1);
        if (cur) {
            cur.score = 0.3 * obs + 0.7 * cur.score;
            cur.observations += 1;
            cur.updatedAt = at;
        } else {
            rows.set(id, { dimension, key, score: obs, observations: 1, updatedAt: at });
        }
    };
    const timeline: { at: Date; run: () => void }[] = [];
    for (const a of attempts) {
        timeline.push({
            at: a.createdAt,
            run: () => {
                for (const c of ['fluency', 'lexical', 'grammar', 'pronunciation'] as const) {
                    apply('speaking_criterion', c, a.bands[c] / 9, a.createdAt);
                }
            },
        });
    }
    for (const e of events) {
        timeline.push({
            at: e.at,
            run: () => {
                apply('vocab_sense', String(e.senseId), e.quality / 5, e.at);
                for (const t of new Set(e.topics)) {
                    apply('vocab_topic', t, e.quality / 5, e.at);
                }
            },
        });
    }
    timeline.sort((x, y) => x.at.getTime() - y.at.getTime()).forEach((t) => t.run());
    return [...rows.values()];
};

// ===================== dữ liệu giả lập cho --dry-run =====================
const fakeQuestions = (): Question[] =>
    Array.from({ length: 30 }, (_, i) => ({
        id: i + 1,
        part: (i % 3) + 1,
        topic: ['Hometown', 'Technology', 'Work', 'Food', 'Travel', 'Education'][i % 6],
        questionText: `Question ${i + 1}`,
    }));
const fakeSenses = (): Sense[] =>
    Array.from({ length: 31 }, (_, i) => ({
        id: i + 1,
        wordId: i + 1,
        pos: 'noun',
        glossEn: 'gloss',
        synonyms: ['alpha', 'beta', 'gamma'],
        contextTags: [['education', 'environment', 'technology', 'health'][i % 4]],
        exampleEn: `This is an example sentence number ${i + 1}.`,
        lemma: `word${i + 1}`,
    }));

// ===================== ghi cơ sở dữ liệu =====================
const removeUserData = async (db: any, userId: string): Promise<void> => {
    await db.query('DELETE FROM vocab_attempts WHERE "sessionId" IN (SELECT id FROM vocab_sessions WHERE "userId" = $1)', [userId]);
    await db.query('DELETE FROM vocab_sessions WHERE "userId" = $1', [userId]);
    await db.query('DELETE FROM vocab_practice_runs WHERE "userId" = $1', [userId]);
    await db.query('DELETE FROM user_sense_progress WHERE "userId" = $1', [userId]);
    await db.query('DELETE FROM review_logs WHERE "userId" = $1', [userId]);
    await db.query('DELETE FROM user_fsrs_params WHERE "userId" = $1', [userId]);
    await db.query('DELETE FROM user_weakness_profile WHERE "userId" = $1', [userId]);
    await db.query('DELETE FROM speaking_attempts WHERE "userId" = $1', [userId]);
    await db.query(`DELETE FROM job_queue WHERE payload::text LIKE $1`, [`%${userId}%`]).catch(() => undefined);
    await db.query('DELETE FROM users WHERE id = $1', [userId]);
};

const main = async (): Promise<void> => {
    const dry = args.has('--dry-run');
    const remove = args.has('--remove');
    if (!dry && !args.has('--yes')) {
        console.error('Thêm --yes để xác nhận ghi vào cơ sở dữ liệu (hoặc dùng --dry-run để chỉ sinh dữ liệu thử).');
        process.exit(1);
    }

    let db: any = null;
    let questions: Question[];
    let senses: Sense[];
    if (dry) {
        questions = fakeQuestions();
        senses = fakeSenses();
    } else {
        const env = loadEnv();
        for (const key of ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_NAME']) {
            if (!env[key]) {
                console.error(`Thiếu ${key} trong backend-official/.env`);
                process.exit(1);
            }
        }
        db = new Client({
            host: env.DB_HOST,
            port: Number(env.DB_PORT),
            user: env.DB_USERNAME,
            password: env.DB_PASSWORD,
            database: env.DB_NAME,
            ssl: { rejectUnauthorized: false },
        });
        await db.connect();
        console.log(`Kết nối ${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`);

        const existing = await db.query('SELECT id FROM users WHERE email = $1', [DEMO_EMAIL]);
        if (existing.rowCount) {
            await removeUserData(db, existing.rows[0].id);
            console.log('Đã xóa người dùng demo cũ cùng dữ liệu của họ.');
        }
        if (remove) {
            await db.end();
            console.log('Xong (--remove).');
            return;
        }
        questions = (await db.query('SELECT id, part, topic, "questionText" FROM speaking_questions ORDER BY id')).rows;
        senses = (
            await db.query(
                `SELECT s.id, s."wordId", s.pos, s."glossEn", s.synonyms, s."contextTags", s."exampleEn", w.lemma
                   FROM english_word_senses s JOIN english_words w ON w.id = s."wordId" ORDER BY s.id`,
            )
        ).rows;
    }
    if (questions.length === 0 || senses.length === 0) {
        console.error('Cơ sở dữ liệu chưa có câu hỏi luyện nói hoặc từ vựng tiếng Anh; hãy chạy các script seed trước.');
        process.exit(1);
    }

    const attempts = planSpeaking(questions);
    const vocab = planVocab(senses);
    const profile = buildProfile(attempts, vocab.events);

    const lastAttempt = attempts[attempts.length - 1];
    console.log(
        `Sinh ${attempts.length} lượt luyện nói (band tổng ${attempts[0].bands.overall} -> ${lastAttempt.bands.overall}), ` +
            `${vocab.runs.length} lượt từ vựng, ${vocab.runs.reduce((n: number, r: any) => n + r.sessions.length, 0)} phiên, ` +
            `${vocab.reviewLogs.length} lần ôn, ${vocab.fsrs.size} nghĩa đang theo dõi, ${profile.length} dòng hồ sơ điểm yếu.`,
    );
    if (dry) {
        console.log('Chế độ --dry-run: không ghi cơ sở dữ liệu.');
        return;
    }

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const createdAt = vnTime(HISTORY_DAYS + 3, 9, 12);
    const user = await db.query(
        `INSERT INTO users (name, email, password, role, "accountType", "learnLang", "transLang", "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, 'USER', 'LOCAL', 'en', 'vi', true, $4, $4) RETURNING id`,
        [DEMO_NAME, DEMO_EMAIL, passwordHash, createdAt],
    );
    const userId: string = user.rows[0].id;

    await db.query('BEGIN');
    try {
        for (const a of attempts) {
            await db.query(
                `INSERT INTO speaking_attempts ("userId", "questionId", "durationSeconds", transcript, "audioUrl", "bandFluency", "bandLexical",
                    "bandGrammar", "bandPronunciation", "bandOverall", feedback, metrics, prosody, "prosodyStatus", "createdAt")
                 VALUES ($1,$2,$3,$4,NULL,$5,$6,$7,$8,$9,$10,$11,$12,'done',$13)`,
                [userId, a.q.id, a.durationSeconds, a.transcript, a.bands.fluency, a.bands.lexical, a.bands.grammar, a.bands.pronunciation,
                    a.bands.overall, JSON.stringify(a.feedback), JSON.stringify(a.metrics), JSON.stringify(a.prosody), a.createdAt],
            );
        }

        for (const run of vocab.runs) {
            const firstAt: Date = run.sessions[0].createdAt;
            const lastSession = run.sessions[run.sessions.length - 1];
            const completedAt = new Date(lastSession.attempts[lastSession.attempts.length - 1].createdAt.getTime() + 5 * 60 * 1000);
            const runRow = await db.query(
                `INSERT INTO vocab_practice_runs ("userId", mode, "targetTopic", "sessionCount", "completedSessions", "completedAt", "createdAt")
                 VALUES ($1,'topic',$2,$3,$3,$4,$5) RETURNING id`,
                [userId, run.topic, run.sessionCount, completedAt, firstAt],
            );
            for (const session of run.sessions) {
                const sessionDone = new Date(session.attempts[session.attempts.length - 1].createdAt.getTime() + 2 * 60 * 1000);
                const sessionRow = await db.query(
                    `INSERT INTO vocab_sessions ("runId", "userId", "sessionIndex", "senseIds", "draftAnswers", "currentSenseIndex", "geminiNote",
                        "isCompleted", "completedAt", "createdAt")
                     VALUES ($1,$2,$3,$4,NULL,0,$5,true,$6,$7) RETURNING id`,
                    [runRow.rows[0].id, userId, session.index, JSON.stringify(session.senses.map((s: Sense) => s.id)), session.note, sessionDone, session.createdAt],
                );
                for (const at of session.attempts) {
                    await db.query(
                        `INSERT INTO vocab_attempts ("sessionId", "senseId", "synonymsInput", "synonymScore", "exampleInput", "exampleBand",
                            "exampleFeedback", resolved, "createdAt")
                         VALUES ($1,$2,$3,$4,$5,$6,$7,true,$8)`,
                        [sessionRow.rows[0].id, at.senseId, at.synonymsInput, at.synonymScore, at.exampleInput, at.exampleBand,
                            JSON.stringify(at.exampleFeedback), at.createdAt],
                    );
                }
            }
        }

        for (const [senseId, f] of vocab.fsrs) {
            const s = vocab.sm2.get(senseId)!;
            await db.query(
                `INSERT INTO user_sense_progress ("userId","senseId",repetitions,"easeFactor",interval,"nextReview","lastReview","lapseCount",streak,
                    stability,difficulty,state,"createdAt")
                 VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9,$10,$11,$12,$13)`,
                [userId, senseId, s.repetitions, round1(s.easeFactor * 100) / 100, s.interval, f.nextReview, f.lastReview, s.lapseCount, s.streak,
                    f.stability, f.difficulty, s.repetitions >= 3 ? 'review' : 'learning', f.lastReview],
            );
        }
        for (const log of vocab.reviewLogs) {
            await db.query(
                `INSERT INTO review_logs ("userId","senseId",rating,"elapsedDays","scheduledDays",stability,difficulty,retrievability,"reviewedAt")
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
                [userId, log.senseId, log.rating, log.elapsedDays, log.scheduledDays, log.stability, log.difficulty, log.retrievability, log.reviewedAt],
            );
        }
        await db.query(`INSERT INTO user_fsrs_params ("userId", weights, "desiredRetention") VALUES ($1,$2,$3)`, [userId, JSON.stringify(FSRS_DEFAULT_WEIGHTS), FSRS_DEFAULT_RETENTION]);
        for (const row of profile) {
            await db.query(
                `INSERT INTO user_weakness_profile ("userId", dimension, key, score, observations, "updatedAt") VALUES ($1,$2,$3,$4,$5,$6)`,
                [userId, row.dimension, row.key, row.score, row.observations, row.updatedAt],
            );
        }
        await db.query('COMMIT');
    } catch (error) {
        await db.query('ROLLBACK');
        await db.query('DELETE FROM users WHERE id = $1', [userId]);
        throw error;
    }
    await db.end();

    console.log('\nXong. Đăng nhập thử:');
    console.log(`  Email:    ${DEMO_EMAIL}`);
    console.log(`  Mật khẩu: ${DEMO_PASSWORD}`);
    console.log('Xóa dữ liệu demo sau khi dùng: npx ts-node -r tsconfig-paths/register scripts/seed-demo-user.ts --remove --yes');
};

main().catch((error) => {
    console.error(error);
    process.exit(1);
});
