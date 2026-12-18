// Kiểm thử tích hợp trên cơ sở dữ liệu thật (đọc cấu hình từ .env): hàng đợi tác vụ nền → FSRS → hồ sơ điểm yếu.
// Gemini được thay bằng bản giả để không gọi dịch vụ ngoài; dữ liệu tạo ra được xóa sau khi chạy.
// Chạy: npx jest --config ./test/jest-int.json
import { randomUUID } from 'crypto';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { AppModule } from '@/app.module';
import { GeminiService } from '@/modules/gemini/gemini.service';
import { JobQueueService } from '@/modules/job-queue/job-queue.service';
import { VocabPracticeService } from '@/modules/vocab-practice/vocab-practice.service';
import { PersonalizationService } from '@/modules/personalization/personalization.service';
import { EnglishWordsService } from '@/modules/english-words/english-words.service';

process.env.JOB_POLL_MS = '300';
process.env.JOB_BACKOFF_SECONDS = '0';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

//gọi lại cho đến khi điều kiện đúng hoặc hết thời gian
const waitFor = async (check: () => Promise<boolean>, timeoutMs = 30000): Promise<void> => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        if (await check()) return;
        await sleep(300);
    }
    throw new Error('Hết thời gian chờ điều kiện');
};

//Gemini giả: chấm mọi câu ví dụ 7 điểm (q = 4, đánh giá Good)
const fakeGemini = {
    generateStructured: async (options: { parts: { text?: string }[] }) => {
        const text = options.parts.map((p) => p.text ?? '').join('\n');
        const ids = [...text.matchAll(/senseId=(\d+)/g)].map((m) => Number(m[1]));
        return {
            sessionNote: 'Bản giả để kiểm thử',
            results: ids.map((senseId) => ({
                senseId,
                exampleBand: 7,
                exampleFeedback: { isGrammaticallyCorrect: true, usesSenseCorrectly: true, improvement: 'ok' },
                pendingSynonymValidations: [],
            })),
        };
    },
};

describe('Hàng đợi nền, FSRS và hồ sơ điểm yếu (cơ sở dữ liệu thật)', () => {
    let app: any;
    let ds: DataSource;
    let queue: JobQueueService;
    let vocab: VocabPracticeService;
    let personalization: PersonalizationService;
    const userId = randomUUID();
    const marker = `inttest-${Date.now()}`;

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(GeminiService)
            .useValue(fakeGemini)
            .compile();
        app = moduleRef.createNestApplication();
        await app.init();
        ds = app.get(DataSource);
        queue = app.get(JobQueueService);
        vocab = app.get(VocabPracticeService);
        personalization = app.get(PersonalizationService);
        await ds.query(
            `insert into users (id, name, email, password, role, "accountType", "learnLang", "transLang", "isActive")
             values ($1, 'Int Test', $2, 'x', 'USER', 'LOCAL', 'en', 'vi', true)`,
            [userId, `${marker}@example.com`],
        );
    }, 60000);

    afterAll(async () => {
        if (ds) {
            await ds.query(`delete from vocab_attempts where "sessionId" in (select id from vocab_sessions where "userId" = $1)`, [userId]);
            await ds.query(`delete from vocab_sessions where "userId" = $1`, [userId]);
            await ds.query(`delete from vocab_practice_runs where "userId" = $1`, [userId]);
            await ds.query(`delete from user_sense_progress where "userId" = $1`, [userId]);
            await ds.query(`delete from review_logs where "userId" = $1`, [userId]);
            await ds.query(`delete from user_fsrs_params where "userId" = $1`, [userId]);
            await ds.query(`delete from user_weakness_profile where "userId" = $1`, [userId]);
            await ds.query(`delete from job_queue where type like 'inttest.%' or payload::text like $1`, [`%${userId}%`]);
            await ds.query(`delete from users where id = $1`, [userId]);
        }
        if (app) await app.close();
    }, 60000);

    it('các bảng mới đã được tạo', async () => {
        const rows: { table_name: string }[] = await ds.query(
            `select table_name from information_schema.tables where table_schema = 'public'
             and table_name in ('job_queue', 'review_logs', 'user_fsrs_params', 'user_weakness_profile')`,
        );
        expect(rows.map((r) => r.table_name).sort()).toEqual(['job_queue', 'review_logs', 'user_fsrs_params', 'user_weakness_profile']);
        const cols: { column_name: string }[] = await ds.query(
            `select column_name from information_schema.columns where table_name = 'user_sense_progress' and column_name in ('stability', 'difficulty')`,
        );
        expect(cols).toHaveLength(2);
    });

    it('worker chạy việc và đánh dấu done', async () => {
        let handled = 0;
        queue.register('inttest.ok', async () => {
            handled++;
        });
        const job = await queue.enqueue('inttest.ok', { marker });
        await waitFor(async () => (await ds.query('select status from job_queue where id = $1', [job.id]))[0].status === 'done');
        expect(handled).toBe(1);
    });

    it('việc lỗi được thử lại rồi failed và gọi onFinalFailure', async () => {
        let calls = 0;
        let finalFailure = 0;
        queue.register(
            'inttest.fail',
            async () => {
                calls++;
                throw new Error('lỗi giả');
            },
            { onFinalFailure: async () => { finalFailure++; } },
        );
        const job = await queue.enqueue('inttest.fail', { marker }, { maxAttempts: 2 });
        await waitFor(async () => (await ds.query('select status from job_queue where id = $1', [job.id]))[0].status === 'failed');
        const row = (await ds.query('select attempts, "lastError" from job_queue where id = $1', [job.id]))[0];
        expect(calls).toBe(2);
        expect(row.attempts).toBe(2);
        expect(row.lastError).toBe('lỗi giả');
        expect(finalFailure).toBe(1);
    });

    it('việc đang xử lý dở được khôi phục rồi chạy lại', async () => {
        let handled = 0;
        queue.register('inttest.recover', async () => {
            handled++;
        });
        //mô phỏng máy chủ chết giữa chừng: việc kẹt ở processing từ 10 phút trước
        const [row] = await ds.query(
            `insert into job_queue (type, payload, status, attempts, "maxAttempts", "lockedAt", "runAt")
             values ('inttest.recover', '{}'::jsonb, 'processing', 1, 3, now() - interval '10 minutes', now() - interval '10 minutes')
             returning id`,
        );
        expect(await queue.recoverStuck(5)).toBeGreaterThanOrEqual(1);
        await waitFor(async () => (await ds.query('select status from job_queue where id = $1', [row.id]))[0].status === 'done');
        expect(handled).toBe(1);
    });

    it('hồ sơ điểm yếu nói được cập nhật qua hàng đợi', async () => {
        await queue.enqueue('profile.speaking', { userId, bands: { fluency: 4.5, lexical: 6, grammar: 7.5, pronunciation: 9 } });
        await waitFor(async () => (await personalization.getProfile(userId)).speaking.length === 4);
        const rec = await personalization.getRecommendations(userId);
        expect(rec.speaking).toMatchObject({ criterion: 'fluency', suggestedPart: 2 });
    });

    it('phiên từ vựng: chấm nền → FSRS, nhật ký ôn tập và hồ sơ điểm yếu', async () => {
        const topics = await app.get(EnglishWordsService).getTopics();
        expect(topics.length).toBeGreaterThan(0);
        const { run, session, senses } = await vocab.startRun(userId, { targetTopic: topics[0], sessionCount: 1 } as any);
        expect(senses.length).toBeGreaterThan(0);
        await vocab.submitSession(userId, session.id, {
            attempts: senses.map((s) => ({
                senseId: s.id,
                //điền đúng một từ đồng nghĩa có sẵn nếu có, để câu ví dụ 7 điểm cho q = 4 (Good); không điền thì q bị chặn ở mức 2 (Again)
                synonymsInput: s.synonyms?.length ? [s.synonyms[0]] : [],
                exampleInput: 'This is a test sentence for the sense.',
            })),
        } as any);

        //việc chấm được xử lý bởi worker; chờ đến khi mọi bài làm có kết quả
        await waitFor(async () => {
            const rows = await ds.query(`select resolved from vocab_attempts where "sessionId" = $1`, [session.id]);
            return rows.length === senses.length && rows.every((r: { resolved: boolean }) => r.resolved);
        });

        //bài làm được đánh dấu resolved trước khi cập nhật lịch ôn của nghĩa cuối, nên chờ đến khi đủ bản ghi
        await waitFor(async () => {
            const n = await ds.query(`select count(*)::int as n from review_logs where "userId" = $1`, [userId]);
            return n[0].n === senses.length;
        });
        const progress = await ds.query(`select stability, difficulty, "nextReview", "lastReview" from user_sense_progress where "userId" = $1`, [userId]);
        expect(progress).toHaveLength(senses.length);
        for (const p of progress) {
            expect(p.stability).toBeGreaterThan(0);
            expect(p.difficulty).toBeGreaterThanOrEqual(1);
            expect(p.difficulty).toBeLessThanOrEqual(10);
        }

        const logs = await ds.query(`select "senseId", rating, "scheduledDays", retrievability from review_logs where "userId" = $1`, [userId]);
        expect(logs).toHaveLength(senses.length);
        //có điền từ đồng nghĩa: 7 điểm → q = 4 → Good (3); không điền: q ≤ 2 → Again (1); lần ôn đầu nên chưa có xác suất nhớ
        for (const log of logs) {
            const sense = senses.find((x) => x.id === log.senseId);
            expect(log.rating).toBe(sense.synonyms?.length ? 3 : 1);
            expect(log.scheduledDays).toBeGreaterThanOrEqual(1);
            expect(log.retrievability).toBeNull();
        }

        const params = await ds.query(`select "desiredRetention", jsonb_array_length(weights) as n from user_fsrs_params where "userId" = $1`, [userId]);
        expect(params).toHaveLength(1);
        expect(params[0].n).toBe(17);

        //việc cập nhật hồ sơ từ vựng chạy sau việc chấm
        await waitFor(async () => (await personalization.getProfile(userId)).vocabSenses.length === senses.length);
        const profile = await personalization.getProfile(userId);
        expect(profile.vocabTopics.some((t) => t.key === topics[0])).toBe(true);
        const rec = await personalization.getRecommendations(userId);
        expect(rec.vocab.topic).not.toBeNull();

        //không còn việc nào kẹt ở pending/processing cho người dùng này
        await waitFor(async () => {
            const left = await ds.query(`select count(*)::int as n from job_queue where payload::text like $1 and status in ('pending', 'processing')`, [`%${userId}%`]);
            return left[0].n === 0;
        });
        expect(run.id).toBeGreaterThan(0);
    }, 60000);
});
