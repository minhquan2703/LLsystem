import { randomUUID } from 'crypto';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { signTestToken } from './int-token';
import { AppModule } from '@/app.module';
import { StorageService } from '@/modules/storage/storage.service';

const request = require('supertest');

const LOCAL_STORAGE = process.env.INT_STORAGE !== 'supabase';
if (LOCAL_STORAGE) process.env.LISTENING_STORAGE_DRIVER = 'local';
process.env.JOB_WORKER_ENABLED = 'false';

const MARKER = `lt-${Date.now()}`;
const PASSWORD = 'Test@2026';

const feature = (t: string, durMs: number, extra: Record<string, unknown> = {}) => ({
    t,
    start: 0,
    end: durMs,
    durMs,
    gapAfterMs: 0,
    rmsRelDb: 0,
    f0RelSt: null,
    cls: 'content',
    nPhones: 3,
    finalStop: false,
    linkedNext: false,
    lastPhone: '',
    ...extra,
});

const SEGMENTS = [
    {
        text: 'Good morning, how can I help you?',
        speaker: 'Agent',
        words: ['Good', 'morning,', 'how', 'can', 'I', 'help', 'you?'].map((w, i) =>
            feature(w, i === 4 ? 40 : 300, i === 4 ? { rmsRelDb: -6, cls: 'function' } : {}),
        ),
    },
    {
        text: 'I want to hire a car.',
        speaker: 'Customer',
        words: ['I', 'want', 'to', 'hire', 'a', 'car.'].map((w, i) =>
            feature(w, [40, 300, 60, 300, 50, 300][i], i === 2 ? { rmsRelDb: -5, cls: 'function' } : {}),
        ),
    },
    {
        text: 'It costs 525 pounds per person.',
        speaker: 'Both',
        words: ['It', 'costs', '525', 'pounds', 'per', 'person.'].map((w) => feature(w, 280)),
    },
];

describe('Nghe chép chính tả — API trên cơ sở dữ liệu thật', () => {
    let app: any;
    let ds: DataSource;
    let storage: StorageService;
    let lessonId: number;
    const lessonKey = `inttest-${MARKER}`;
    const GROUPS = 10;
    const emails = Array.from({ length: GROUPS * 2 }, (_, i) => `${MARKER}-${i}@example.com`);
    let P = 0;
    let S = 1;
    const selectUsers = (group: number) => {
        P = group * 2;
        S = group * 2 + 1;
    };
    const tokens: string[] = [];
    const userIds: string[] = [];
    const server = () => app.getHttpServer();
    const auth = (who: number) => ({ Authorization: `Bearer ${tokens[who]}` });
    const base = '/api/v1/listening';

    const startSession = async (who = P, mode?: string) => {
        const res = await request(server())
            .post(`${base}/lessons/${lessonId}/sessions`)
            .set(auth(who))
            .send(mode ? { mode } : {});
        return res;
    };
    const submit = (sessionId: number, idx: number, typedText: unknown, extra: Record<string, unknown> = {}, who = P) =>
        request(server())
            .post(`${base}/sessions/${sessionId}/segments/${idx}/attempts`)
            .set(auth(who))
            .send({ typedText, ...extra });
    const reveal = (sessionId: number, idx: number, body: Record<string, unknown> = {}, who = P) =>
        request(server()).post(`${base}/sessions/${sessionId}/segments/${idx}/reveal`).set(auth(who)).send(body);
    const attemptCount = async (sessionId: number) =>
        Number((await ds.query('select count(*) c from dictation_attempts where "sessionId" = $1', [sessionId]))[0].c);
    const freshSession = async (mode = 'revise') => {
        await ds.query(`delete from dictation_sessions where "userId" = $1 and "lessonId" = $2 and status = 'in_progress'`, [
            userIds[P],
            lessonId,
        ]);
        const res = await startSession(P, mode);
        return res.body.data.session.id as number;
    };
    const finishAllPerfect = async (sessionId: number) => {
        for (let idx = 0; idx < SEGMENTS.length; idx += 1) {
            const res = await submit(sessionId, idx, SEGMENTS[idx].text);
            expect(res.status).toBe(201);
        }
    };

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api/v1', { exclude: [''] });
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
        await app.init();
        ds = app.get(DataSource);
        storage = app.get(StorageService);

        const hash = await bcrypt.hash(PASSWORD, 10);
        for (const email of emails) {
            const id = randomUUID();
            userIds.push(id);
            await ds.query(
                `insert into users (id, name, email, password, role, "accountType", "learnLang", "transLang", "isActive")
                 values ($1, 'Listening Test', $2, $3, 'USER', 'LOCAL', 'en', 'vi', true)`,
                [id, email, hash],
            );
            tokens.push(await signTestToken(app, email, id));
        }

        const bucket = storage.getListeningBucket();
        await storage.ensurePrivateBucket(bucket);
        const fakeMp3 = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(4000, 7)]);
        const inserted = await ds.query(
            `insert into listening_lessons (key, title, section, level, source, license, "audioPath", "durationMs", "segmentCount", "wordCount", status)
             values ($1, $2, 1, 'band-5', 'inttest', 'test', $3, 30000, $4, 20, 'published') returning id`,
            [lessonKey, `Bài kiểm thử ${MARKER} 100% _ test`, `${lessonKey}/full.mp3`, SEGMENTS.length],
        );
        lessonId = inserted[0].id;
        await storage.uploadPrivateObject(bucket, `${lessonKey}/full.mp3`, fakeMp3, 'audio/mpeg');
        for (let idx = 0; idx < SEGMENTS.length; idx += 1) {
            const segment = SEGMENTS[idx];
            const clipPath = `${lessonKey}/clips/${String(idx + 1).padStart(3, '0')}.mp3`;
            await storage.uploadPrivateObject(bucket, clipPath, fakeMp3, 'audio/mpeg');
            await ds.query(
                `insert into listening_segments ("lessonId", idx, speaker, text, "startMs", "endMs", "clipPath", "wordCount", confidence, words)
                 values ($1,$2,$3,$4,$5,$6,$7,$8,0.9,$9::jsonb)`,
                [
                    lessonId,
                    idx,
                    segment.speaker,
                    segment.text,
                    idx * 3000,
                    idx * 3000 + 2800,
                    clipPath,
                    segment.words.length,
                    JSON.stringify(segment.words),
                ],
            );
        }
    }, 90000);

    afterAll(async () => {
        if (ds) {
            await ds.query(`delete from dictation_attempts where "userId" = any($1)`, [userIds]);
            await ds.query(`delete from dictation_sessions where "userId" = any($1)`, [userIds]);
            if (lessonId) await ds.query(`delete from listening_lessons where id = $1`, [lessonId]);
            await ds.query(`delete from users where id = any($1)`, [userIds]);
        }
        if (storage && lessonKey) {
            const paths = [`${lessonKey}/full.mp3`, ...SEGMENTS.map((_, i) => `${lessonKey}/clips/${String(i + 1).padStart(3, '0')}.mp3`)];
            await storage.removePrivateObjects(storage.getListeningBucket(), paths);
        }
        if (app) await app.close();
    });

    describe('xác thực và danh sách bài', () => {
        beforeAll(() => selectUsers(0));

        it('không có token thì 401 ở mọi endpoint cần đăng nhập', async () => {
            const urls: [string, string][] = [
                ['get', `${base}/lessons`],
                ['get', `${base}/profile`],
                ['post', `${base}/lessons/${lessonId}/sessions`],
                ['get', `${base}/sessions/1`],
                ['post', `${base}/sessions/1/segments/0/attempts`],
                ['get', `${base}/sessions/1/segments/0/audio`],
            ];
            for (const [method, url] of urls) {
                const res = await (request(server()) as any)[method](url).send({});
                expect(res.status).toBe(401);
            }
        });

        it('token sai thì 401', async () => {
            const res = await request(server()).get(`${base}/lessons`).set({ Authorization: 'Bearer abc.def.ghi' });
            expect(res.status).toBe(401);
        });

        it('liệt kê bài kèm tiến độ "new"', async () => {
            const res = await request(server()).get(`${base}/lessons`).set(auth(P));
            expect(res.status).toBe(200);
            const lesson = res.body.data.find((item: { id: number }) => item.id === lessonId);
            expect(lesson).toBeDefined();
            expect(lesson.progress).toMatchObject({ status: 'new', sessionId: null, finished: 0, completedCount: 0 });
            expect(lesson.segmentCount).toBe(3);
        });

        it('lọc theo section và từ khóa; ký tự đặc biệt không phá câu truy vấn', async () => {
            const bySection = await request(server()).get(`${base}/lessons?section=1`).set(auth(P));
            expect(bySection.body.data.some((l: { id: number }) => l.id === lessonId)).toBe(true);
            const otherSection = await request(server()).get(`${base}/lessons?section=3`).set(auth(P));
            expect(otherSection.body.data.some((l: { id: number }) => l.id === lessonId)).toBe(false);
            const keyword = await request(server()).get(`${base}/lessons`).query({ q: MARKER }).set(auth(P));
            expect(keyword.body.data.map((l: { id: number }) => l.id)).toEqual([lessonId]);
            const percent = await request(server()).get(`${base}/lessons`).query({ q: '100% _' }).set(auth(P));
            expect(percent.body.data.some((l: { id: number }) => l.id === lessonId)).toBe(true);
            const wildcardOnly = await request(server()).get(`${base}/lessons`).query({ q: '%' }).set(auth(P));
            expect(wildcardOnly.status).toBe(200);
            const injection = await request(server()).get(`${base}/lessons`).query({ q: "'; DROP TABLE users; --" }).set(auth(P));
            expect(injection.status).toBe(200);
            expect(injection.body.data).toEqual([]);
            const stillThere = await ds.query('select count(*) c from users');
            expect(Number(stillThere[0].c)).toBeGreaterThan(0);
        });

        it('section không hợp lệ thì 400', async () => {
            for (const value of ['9', '0', 'abc', '-1', '1.5']) {
                const res = await request(server()).get(`${base}/lessons`).query({ section: value }).set(auth(P));
                expect(res.status).toBe(400);
            }
        });
    });

    describe('bắt đầu và tiếp tục phiên', () => {
        beforeAll(() => selectUsers(1));

        it('bài không tồn tại và id không hợp lệ', async () => {
            const missing = await request(server()).post(`${base}/lessons/999999/sessions`).set(auth(P)).send({});
            expect(missing.status).toBe(404);
            expect(missing.body.message).toBe('LISTENING_LESSON_NOT_FOUND');
            for (const bad of ['0', 'abc', '99999999999', '-5', '1.5']) {
                const res = await request(server()).post(`${base}/lessons/${bad}/sessions`).set(auth(P)).send({});
                expect(res.status).toBe(400);
            }
        });

        it('mode không hợp lệ hoặc trường lạ thì 400', async () => {
            const badMode = await request(server()).post(`${base}/lessons/${lessonId}/sessions`).set(auth(P)).send({ mode: 'cheat' });
            expect(badMode.status).toBe(400);
            const extra = await request(server())
                .post(`${base}/lessons/${lessonId}/sessions`)
                .set(auth(P))
                .send({ mode: 'revise', admin: true });
            expect(extra.status).toBe(400);
        });

        it('trạng thái phiên không lộ đáp án', async () => {
            const res = await startSession(P, 'revise');
            expect(res.status).toBe(201);
            const body = JSON.stringify(res.body.data);
            expect(body).not.toContain('morning');
            expect(body).not.toContain('hire');
            expect(body).not.toContain('525');
            expect(res.body.data.segments).toHaveLength(3);
            expect(res.body.data.segments[0]).toMatchObject({ idx: 0, finished: false, pending: null, result: null });
            expect(res.body.data.session.mode).toBe('revise');
            await request(server()).delete(`${base}/sessions/${res.body.data.session.id}`).set(auth(P));
        });

        it('gọi lại thì tiếp tục đúng phiên cũ, đổi mode nếu truyền mode khác', async () => {
            const first = await startSession(P, 'revise');
            const again = await startSession(P);
            expect(again.body.data.session.id).toBe(first.body.data.session.id);
            const switched = await startSession(P, 'immediate');
            expect(switched.body.data.session.id).toBe(first.body.data.session.id);
            expect(switched.body.data.session.mode).toBe('immediate');
            await request(server()).delete(`${base}/sessions/${first.body.data.session.id}`).set(auth(P));
        });

        it('nhiều yêu cầu bắt đầu đồng thời chỉ tạo một phiên', async () => {
            await ds.query(`delete from dictation_sessions where "userId" = $1`, [userIds[S]]);
            const results = await Promise.all(Array.from({ length: 8 }, () => startSession(S)));
            results.forEach((res) => expect([200, 201]).toContain(res.status));
            const ids = new Set(results.map((res) => res.body.data.session.id));
            expect(ids.size).toBe(1);
            const rows = await ds.query(
                `select count(*) c from dictation_sessions where "userId" = $1 and "lessonId" = $2 and status = 'in_progress'`,
                [userIds[S], lessonId],
            );
            expect(Number(rows[0].c)).toBe(1);
            await request(server())
                .delete(`${base}/sessions/${[...ids][0]}`)
                .set(auth(S));
        });

        it('liệt kê bài phản ánh phiên đang làm', async () => {
            const sessionId = await freshSession();
            await submit(sessionId, 0, SEGMENTS[0].text);
            const res = await request(server()).get(`${base}/lessons`).set(auth(P));
            const lesson = res.body.data.find((item: { id: number }) => item.id === lessonId);
            expect(lesson.progress).toMatchObject({ status: 'in_progress', sessionId, finished: 1 });
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });
    });

    describe('quyền truy cập chéo người dùng', () => {
        beforeAll(() => selectUsers(2));

        it('người khác nhận 404 ở mọi thao tác trên phiên', async () => {
            const sessionId = await freshSession();
            const calls = [
                request(server()).get(`${base}/sessions/${sessionId}`).set(auth(S)),
                request(server()).get(`${base}/sessions/${sessionId}/segments/0/audio`).set(auth(S)),
                request(server()).get(`${base}/sessions/${sessionId}/segments/0/hint`).set(auth(S)),
                request(server()).get(`${base}/sessions/${sessionId}/summary`).set(auth(S)),
                request(server()).get(`${base}/sessions/${sessionId}/full-audio`).set(auth(S)),
                request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(S)).send({ mode: 'immediate' }),
                request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(S)),
                submit(sessionId, 0, 'good morning', {}, S),
                reveal(sessionId, 0, {}, S),
            ];
            const results = await Promise.all(calls);
            results.forEach((res) => {
                expect(res.status).toBe(404);
                expect(res.body.message).toBe('LISTENING_SESSION_NOT_FOUND');
            });
            const mine = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(mine.status).toBe(200);
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('id phiên không hợp lệ thì 400, không tồn tại thì 404', async () => {
            for (const bad of ['abc', '0', '99999999999', '-1']) {
                const res = await request(server()).get(`${base}/sessions/${bad}`).set(auth(P));
                expect(res.status).toBe(400);
            }
            const missing = await request(server()).get(`${base}/sessions/2147483000`).set(auth(P));
            expect(missing.status).toBe(404);
        });
    });

    describe('audio có chữ ký', () => {
        beforeAll(() => selectUsers(3));

        let sessionId: number;
        beforeAll(async () => {
            sessionId = await freshSession();
        });
        afterAll(async () => {
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('trả URL có hạn và tải được file audio, hỗ trợ Range', async () => {
            const res = await request(server()).get(`${base}/sessions/${sessionId}/segments/0/audio`).set(auth(P));
            expect(res.status).toBe(200);
            expect(res.body.data.expiresIn).toBe(3600);
            expect(res.body.data.durationMs).toBe(2800);
            if (LOCAL_STORAGE) {
                const url = new URL(res.body.data.url);
                const path = `${url.pathname}${url.search}`;
                const full = await request(server()).get(path);
                expect(full.status).toBe(200);
                expect(full.headers['content-type']).toContain('audio/mpeg');
                expect(full.headers['accept-ranges']).toBe('bytes');
                const range = await request(server()).get(path).set('Range', 'bytes=0-99');
                expect(range.status).toBe(206);
                expect(range.headers['content-range']).toMatch(/^bytes 0-99\//);
            } else {
                const ranged = await fetch(res.body.data.url, { headers: { Range: 'bytes=0-99' } });
                expect([200, 206]).toContain(ranged.status);
                expect(ranged.headers.get('content-type')).toContain('audio/mpeg');
                const publicUrl = res.body.data.url.replace('/object/sign/', '/object/public/').split('?')[0];
                const exposed = await fetch(publicUrl);
                expect(exposed.status).not.toBe(200);
            }
        });

        (LOCAL_STORAGE ? it : it.skip)('chữ ký sai, hết hạn, sửa đường dẫn hoặc thiếu tham số thì 404', async () => {
            const res = await request(server()).get(`${base}/sessions/${sessionId}/segments/1/audio`).set(auth(P));
            const url = new URL(res.body.data.url);
            const query = (changes: Record<string, string | null>) => {
                const params = new URLSearchParams(url.search);
                Object.entries(changes).forEach(([key, value]) => (value === null ? params.delete(key) : params.set(key, value)));
                return `${base}/media?${params.toString()}`;
            };
            const original = Object.fromEntries(new URLSearchParams(url.search));
            const flipped = original.s.replace(/.$/, original.s.endsWith('0') ? '1' : '0');
            const cases = [
                query({ s: flipped }),
                query({ e: String(Number(original.e) + 10) }),
                query({ e: String(Math.floor(Date.now() / 1000) - 5) }),
                query({ p: `${lessonKey}/clips/001.mp3` }),
                query({ p: `../../${lessonKey}/full.mp3` }),
                query({ p: '..%2F..%2F..%2Fpackage.json' }),
                query({ s: 'zzz' }),
                query({ s: null }),
                query({ p: null }),
                query({ e: 'abc' }),
            ];
            for (const target of cases) {
                const r = await request(server()).get(target);
                expect(r.status).toBe(404);
            }
        });

        it('chỉ số câu sai thì 404/400', async () => {
            const outOfRange = await request(server()).get(`${base}/sessions/${sessionId}/segments/7/audio`).set(auth(P));
            expect(outOfRange.status).toBe(404);
            for (const bad of ['-1', 'abc', '10000', '99999999999']) {
                const r = await request(server()).get(`${base}/sessions/${sessionId}/segments/${bad}/audio`).set(auth(P));
                expect(r.status).toBe(400);
            }
        });

        it('audio cả bài chỉ mở sau khi hoàn thành', async () => {
            const early = await request(server()).get(`${base}/sessions/${sessionId}/full-audio`).set(auth(P));
            expect(early.status).toBe(409);
            expect(early.body.message).toBe('LISTENING_SESSION_NOT_COMPLETED');
            await finishAllPerfect(sessionId);
            const late = await request(server()).get(`${base}/sessions/${sessionId}/full-audio`).set(auth(P));
            expect(late.status).toBe(200);
            expect(late.body.data.url).toContain(LOCAL_STORAGE ? '/listening/media' : '/object/sign/');
        });
    });

    describe('nộp câu — chế độ sửa trước', () => {
        beforeAll(() => selectUsers(4));

        let sessionId: number;
        beforeEach(async () => {
            sessionId = await freshSession('revise');
        });
        afterEach(async () => {
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('đúng ngay lần đầu → kết thúc câu', async () => {
            const res = await submit(sessionId, 0, 'good morning how can i help you', {
                replayCount: 2,
                hintsUsed: 0,
                durationMs: 4000,
                playbackRate: 1,
            });
            expect(res.status).toBe(201);
            expect(res.body.data).toMatchObject({ attemptNo: 1, accuracy: 1, isPerfect: true, final: true, canRetry: false, marks: null });
            expect(res.body.data.reveal.expectedText).toBe(SEGMENTS[0].text);
            expect(res.body.data.progress).toMatchObject({ finished: 1, total: 3, completed: false, nextIdx: 1 });
        });

        it('sai lần đầu → chỉ trả marks, không lộ từ đáp án; lần hai mới lộ', async () => {
            const first = await submit(sessionId, 0, 'Good evening how can I assist you');
            expect(first.status).toBe(201);
            expect(first.body.data).toMatchObject({ attemptNo: 1, final: false, canRetry: true, reveal: null, isPerfect: false });
            const serialized = JSON.stringify(first.body.data);
            expect(serialized).not.toContain('morning');
            expect(serialized).not.toMatch(/\bhelp\b/);
            expect(first.body.data.marks.some((m: { kind: string }) => m.kind === 'wrong')).toBe(true);

            const state = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(state.body.data.segments[0].pending.typedText).toBe('Good evening how can I assist you');
            expect(JSON.stringify(state.body.data)).not.toContain('morning');

            const second = await submit(sessionId, 0, 'Good morning how can I helpp you');
            expect(second.body.data).toMatchObject({ attemptNo: 2, final: true, canRetry: false });
            expect(second.body.data.reveal.expectedText).toBe(SEGMENTS[0].text);
            expect(second.body.data.reveal.diff.some((d: { op: string }) => d.op === 'spelling')).toBe(true);
        });

        it('sửa đúng ở lần hai → hoàn hảo nhưng không tính "đúng ngay lần đầu"', async () => {
            await submit(sessionId, 1, 'I want hire car');
            const second = await submit(sessionId, 1, 'I want to hire a car');
            expect(second.body.data).toMatchObject({ attemptNo: 2, isPerfect: true, final: true });
            const state = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(state.body.data.segments[1]).toMatchObject({ finished: true, firstTryPerfect: false, attempts: 2 });
        });

        it('số trong đáp án chấp nhận cả chữ và số', async () => {
            const res = await submit(sessionId, 2, 'it costs five hundred and twenty five pounds per person');
            expect(res.body.data).toMatchObject({ isPerfect: true, final: true });
        });

        it('câu đã xong thì nộp thêm trả 409', async () => {
            await submit(sessionId, 0, SEGMENTS[0].text);
            const again = await submit(sessionId, 0, 'something different');
            expect(again.status).toBe(409);
            expect(again.body.message).toBe('LISTENING_SEGMENT_FINISHED');
            const revealAfter = await reveal(sessionId, 0, {});
            expect(revealAfter.status).toBe(409);
        });

        it('gửi trùng trong 3 giây trả lại cùng kết quả, không tạo thêm bản ghi', async () => {
            const a = await submit(sessionId, 0, 'Good evening how can I assist you');
            const b = await submit(sessionId, 0, 'Good evening how can I assist you');
            expect(b.status).toBe(201);
            expect(b.body.data.attemptNo).toBe(a.body.data.attemptNo);
            expect(await attemptCount(sessionId)).toBe(1);
        });

        it('nhiều lần gửi giống hệt đồng thời chỉ tạo một bản ghi', async () => {
            const results = await Promise.all(Array.from({ length: 6 }, () => submit(sessionId, 0, 'Good evening how can I assist you')));
            results.forEach((res) => expect(res.status).toBe(201));
            expect(new Set(results.map((r) => r.body.data.attemptNo)).size).toBe(1);
            expect(await attemptCount(sessionId)).toBe(1);
        });

        it('hai lần gửi khác nhau đồng thời được đánh số tuần tự, không lỗi 500', async () => {
            const results = await Promise.all([
                submit(sessionId, 0, 'Good evening how can I assist you'),
                submit(sessionId, 0, 'Good afternoon how can I assist you'),
            ]);
            results.forEach((res) => expect(res.status).toBe(201));
            expect(results.map((r) => r.body.data.attemptNo).sort()).toEqual([1, 2]);
            expect(await attemptCount(sessionId)).toBe(2);
        });

        it('kiểm tra đầu vào', async () => {
            const empty = await submit(sessionId, 0, '');
            expect(empty.status).toBe(400);
            expect(empty.body.message).toBe('LISTENING_EMPTY_ANSWER');
            const spaces = await submit(sessionId, 0, '   \n\t  ');
            expect(spaces.body.message).toBe('LISTENING_EMPTY_ANSWER');
            const controlOnly = await submit(sessionId, 0, '\u0000\u0001\u0002');
            expect(controlOnly.body.message).toBe('LISTENING_EMPTY_ANSWER');
            const tooLong = await submit(sessionId, 0, 'a '.repeat(1001));
            expect(tooLong.status).toBe(400);
            expect(tooLong.body.message).toBe('LISTENING_ANSWER_TOO_LONG');
            const wayTooLong = await submit(sessionId, 0, 'a'.repeat(4001));
            expect(wayTooLong.status).toBe(400);
            for (const bad of [undefined, null, 123, ['x'], { a: 1 }, true]) {
                const res = await submit(sessionId, 0, bad);
                expect(res.status).toBe(400);
            }
            const extra = await submit(sessionId, 0, 'hello', { isFinal: true });
            expect(extra.status).toBe(400);
            for (const telemetry of [
                { replayCount: -1 },
                { replayCount: 1.5 },
                { replayCount: 5000 },
                { hintsUsed: 101 },
                { durationMs: -5 },
                { playbackRate: 0 },
                { playbackRate: 9 },
                { playbackRate: 'fast' },
            ]) {
                const res = await submit(sessionId, 0, 'hello', telemetry);
                expect(res.status).toBe(400);
            }
            expect(await attemptCount(sessionId)).toBe(0);
        });

        it('ký tự điều khiển bị loại bỏ, Unicode lạ, HTML và emoji không gây lỗi', async () => {
            const withControl = await submit(sessionId, 0, 'Good\u0000 morning how can I help you');
            expect(withControl.status).toBe(201);
            expect(withControl.body.data.isPerfect).toBe(true);
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
            sessionId = await freshSession('revise');
            const weird = await submit(sessionId, 1, '<script>alert(1)</script> 😀 xin chào 你好 ✓');
            expect(weird.status).toBe(201);
            expect(JSON.stringify(weird.body)).not.toContain('hire');
            const stored = await ds.query('select "typedText" from dictation_attempts where "sessionId" = $1', [sessionId]);
            expect(stored[0].typedText).toContain('<script>');
        });

        it('chỉ số câu ngoài phạm vi thì 404', async () => {
            const res = await submit(sessionId, 5, 'hello');
            expect(res.status).toBe(404);
            expect(res.body.message).toBe('LISTENING_SEGMENT_NOT_FOUND');
            const huge = await submit(sessionId, 10000, 'hello');
            expect(huge.status).toBe(400);
        });
    });

    describe('nộp câu — chế độ xem ngay và xem đáp án', () => {
        beforeAll(() => selectUsers(5));

        it('chế độ immediate: sai ngay lần đầu vẫn hiện đáp án và kết thúc câu', async () => {
            const sessionId = await freshSession('immediate');
            const res = await submit(sessionId, 1, 'I want a car');
            expect(res.body.data).toMatchObject({ attemptNo: 1, final: true, canRetry: false, marks: null, mode: 'immediate' });
            expect(res.body.data.reveal.expectedText).toBe(SEGMENTS[1].text);
            expect(
                res.body.data.reveal.diff.filter((d: { op: string }) => d.op === 'missing').map((d: { expected: string }) => d.expected),
            ).toEqual(['to', 'hire']);
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('đổi mode giữa phiên có hiệu lực ở lần nộp kế tiếp', async () => {
            const sessionId = await freshSession('revise');
            const patch = await request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(P)).send({ mode: 'immediate' });
            expect(patch.status).toBe(200);
            const res = await submit(sessionId, 0, 'wrong answer entirely');
            expect(res.body.data.final).toBe(true);
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('nút xem đáp án: có thể không gõ gì, kết quả được ghi nhận và idempotent', async () => {
            const sessionId = await freshSession('revise');
            const res = await reveal(sessionId, 0, { replayCount: 3, durationMs: 9000 });
            expect(res.status).toBe(201);
            expect(res.body.data).toMatchObject({ final: true, revealed: true, accuracy: 0, isPerfect: false });
            expect(res.body.data.reveal.expectedText).toBe(SEGMENTS[0].text);
            const again = await reveal(sessionId, 0, { replayCount: 3, durationMs: 9000 });
            expect(again.status).toBe(201);
            expect(again.body.data.attemptNo).toBe(1);
            expect(await attemptCount(sessionId)).toBe(1);
            const afterSubmit = await submit(sessionId, 0, 'good morning');
            expect(afterSubmit.status).toBe(409);
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('xem đáp án sau khi đã gõ sai một lần: tính vào attempt thứ hai', async () => {
            const sessionId = await freshSession('revise');
            await submit(sessionId, 0, 'Good evening how can I assist you');
            const res = await reveal(sessionId, 0, { typedText: 'Good morning how can I assist you' });
            expect(res.body.data).toMatchObject({ attemptNo: 2, final: true, revealed: true });
            expect(res.body.data.accuracy).toBeGreaterThan(0.5);
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('xem đáp án nhưng bài gõ đã hoàn hảo thì không tính là "đã xem"', async () => {
            const sessionId = await freshSession('revise');
            const res = await reveal(sessionId, 0, { typedText: SEGMENTS[0].text });
            expect(res.body.data).toMatchObject({ isPerfect: true, revealed: false, final: true });
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('gợi ý chỉ hiện chữ cái đầu', async () => {
            const sessionId = await freshSession('revise');
            const res = await request(server()).get(`${base}/sessions/${sessionId}/segments/1/hint`).set(auth(P));
            expect(res.status).toBe(200);
            expect(res.body.data.hint).toBe('I w··· t· h··· a c··.');
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });
    });

    describe('cập nhật và xóa phiên', () => {
        beforeAll(() => selectUsers(6));

        it('PATCH kiểm tra đầu vào', async () => {
            const sessionId = await freshSession();
            const ok = await request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(P)).send({ currentIdx: 2 });
            expect(ok.status).toBe(200);
            expect(ok.body.data.currentIdx).toBe(2);
            const state = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(state.body.data.session.currentIdx).toBe(2);
            const beyond = await request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(P)).send({ currentIdx: 3 });
            expect(beyond.status).toBe(404);
            for (const bad of [
                { currentIdx: -1 },
                { currentIdx: 'x' },
                { currentIdx: 1.5 },
                { currentIdx: 10000 },
                { mode: 'x' },
                { foo: 1 },
            ]) {
                const res = await request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(P)).send(bad);
                expect(res.status).toBe(400);
            }
            await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
        });

        it('xóa phiên kéo theo xóa các lần nộp', async () => {
            const sessionId = await freshSession();
            await submit(sessionId, 0, 'wrong one');
            expect(await attemptCount(sessionId)).toBe(1);
            const del = await request(server()).delete(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(del.status).toBe(200);
            expect(await attemptCount(sessionId)).toBe(0);
            const gone = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(gone.status).toBe(404);
        });

        it('làm lại bài xóa phiên đang làm và tạo phiên mới trống', async () => {
            const sessionId = await freshSession();
            await submit(sessionId, 0, SEGMENTS[0].text);
            const restart = await request(server()).post(`${base}/lessons/${lessonId}/sessions/restart`).set(auth(P)).send({});
            expect(restart.status).toBe(201);
            expect(restart.body.data.session.id).not.toBe(sessionId);
            expect(restart.body.data.progress.finished).toBe(0);
            await request(server()).delete(`${base}/sessions/${restart.body.data.session.id}`).set(auth(P));
        });
    });

    describe('hoàn thành bài, tổng kết và hồ sơ nghe', () => {
        beforeAll(() => selectUsers(7));

        let sessionId: number;
        beforeAll(async () => {
            await ds.query(`delete from dictation_attempts where "userId" = $1`, [userIds[P]]);
            await ds.query(`delete from dictation_sessions where "userId" = $1`, [userIds[P]]);
            sessionId = await freshSession('revise');
        });

        it('tổng kết chưa mở khi chưa xong', async () => {
            const res = await request(server()).get(`${base}/sessions/${sessionId}/summary`).set(auth(P));
            expect(res.status).toBe(409);
            expect(res.body.message).toBe('LISTENING_SESSION_NOT_COMPLETED');
        });

        it('xong câu cuối thì phiên hoàn thành và có tổng kết đúng số liệu', async () => {
            const a = await submit(sessionId, 0, 'Good morning how can help you', { replayCount: 3, durationMs: 8000 });
            expect(a.body.data.final).toBe(false);
            const a2 = await submit(sessionId, 0, 'Good morning how can I help you', { replayCount: 1, durationMs: 4000 });
            expect(a2.body.data).toMatchObject({ final: true, isPerfect: true });
            const b = await submit(sessionId, 1, 'I want hire a car');
            expect(b.body.data.final).toBe(false);
            const b2 = await reveal(sessionId, 1, { typedText: 'I want hire a car' });
            expect(b2.body.data).toMatchObject({ final: true, revealed: true });
            const c = await submit(sessionId, 2, 'it costs 525 pounds per person');
            expect(c.body.data.progress).toMatchObject({ finished: 3, total: 3, completed: true, nextIdx: null });

            const summary = await request(server()).get(`${base}/sessions/${sessionId}/summary`).set(auth(P));
            expect(summary.status).toBe(200);
            const data = summary.body.data.summary;
            expect(data.segmentCount).toBe(3);
            expect(data.perfectFirstTry).toBe(1);
            expect(data.perfectAfterRetry).toBe(1);
            expect(data.revealedCount).toBe(1);
            expect(data.totalReplays).toBe(4);
            expect(data.totalWords).toBe(7 + 6 + 6);
            expect(data.correctWords).toBe(7 + 5 + 6);
            expect(data.overallAccuracy).toBeCloseTo(18 / 19, 3);
            expect(data.topMistakes.map((m: { word: string }) => m.word)).toEqual(expect.arrayContaining(['to']));
            expect(data.errorTags.some((t: { tag: string }) => t.tag === 'function_word')).toBe(true);
            const acoustic = data.acoustic.find((s: { tag: string }) => s.tag === 'short_word');
            expect(acoustic.exposures).toBeGreaterThan(0);
            expect(data.segments).toHaveLength(3);
            expect(data.segments[1].revealed).toBe(true);
            expect(summary.body.data.session.finalAccuracy).toBeCloseTo(18 / 19, 3);
        });

        it('nộp thêm sau khi hoàn thành trả 409; xem đáp án sau hoàn thành cũng 409', async () => {
            const res = await submit(sessionId, 0, 'anything new here');
            expect(res.status).toBe(409);
            expect(res.body.message).toBe('LISTENING_SESSION_COMPLETED');
            const r = await reveal(sessionId, 2, {});
            expect(r.status).toBe(409);
        });

        it('liệt kê bài cho thấy đã hoàn thành với điểm gần nhất', async () => {
            const res = await request(server()).get(`${base}/lessons`).set(auth(P));
            const lesson = res.body.data.find((item: { id: number }) => item.id === lessonId);
            expect(lesson.progress.status).toBe('completed');
            expect(lesson.progress.completedCount).toBe(1);
            expect(lesson.progress.lastAccuracy).toBeCloseTo(18 / 19, 3);
        });

        it('hồ sơ nghe tổng hợp từ các câu đã xong', async () => {
            const res = await request(server()).get(`${base}/profile`).set(auth(P));
            expect(res.status).toBe(200);
            const profile = res.body.data;
            expect(profile.sessionsCompleted).toBe(1);
            expect(profile.segmentsFinished).toBe(3);
            expect(profile.wordsHeard).toBe(19);
            expect(profile.recentSessions[0].lessonTitle).toContain(MARKER);
            expect(Array.isArray(profile.insights)).toBe(true);
        });

        it('người dùng khác có hồ sơ rỗng, không thấy dữ liệu của người này', async () => {
            const res = await request(server()).get(`${base}/profile`).set(auth(S));
            expect(res.status).toBe(200);
            expect(res.body.data).toMatchObject({ sessionsCompleted: 0, segmentsFinished: 0, wordsHeard: 0 });
        });

        it('làm lại sau khi xong tạo phiên mới trong khi tổng kết cũ vẫn còn', async () => {
            const fresh = await startSession(P, 'revise');
            expect(fresh.body.data.session.id).not.toBe(sessionId);
            expect(fresh.body.data.session.status).toBe('in_progress');
            const old = await request(server()).get(`${base}/sessions/${sessionId}/summary`).set(auth(P));
            expect(old.status).toBe(200);
            await request(server()).delete(`${base}/sessions/${fresh.body.data.session.id}`).set(auth(P));
        });
    });

    describe('bài chưa xuất bản', () => {
        beforeAll(() => selectUsers(8));

        it('bài nháp không xuất hiện và không thể bắt đầu', async () => {
            await ds.query(`update listening_lessons set status = 'draft' where id = $1`, [lessonId]);
            try {
                const list = await request(server()).get(`${base}/lessons`).set(auth(P));
                expect(list.body.data.some((l: { id: number }) => l.id === lessonId)).toBe(false);
                const start = await startSession(P);
                expect(start.status).toBe(404);
            } finally {
                await ds.query(`update listening_lessons set status = 'published' where id = $1`, [lessonId]);
            }
        });
    });

    describe('cấp điền từ', () => {
        beforeAll(() => selectUsers(9));

        const open = async () => {
            const sessionId = await freshSession('revise');
            const res = await request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(P)).send({ difficulty: 'gap' });
            expect(res.status).toBe(200);
            const state = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            const parts = state.body.data.segments[0].parts as { t: string; unit?: number }[];
            const units = SEGMENTS[0].text.split(' ');
            const right = parts.filter((part) => part.t === 'blank').map((part) => units[part.unit!].replace(/[^A-Za-z]/g, ''));
            return { sessionId, parts, right, state: state.body.data };
        };
        const answer = (sessionId: number, answers: unknown) =>
            request(server()).post(`${base}/sessions/${sessionId}/segments/0/attempts`).set(auth(P)).send({ answers });

        it('không gửi đáp án xuống máy khách và giữ nguyên chỗ trống khi tải lại', async () => {
            const { sessionId, parts, right, state } = await open();
            expect(right.length).toBeGreaterThan(0);
            expect(state.session.difficulty).toBe('gap');
            expect(JSON.stringify(parts).split('"blank"').length - 1).toBe(right.length);
            const again = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(again.body.data.segments[0].parts).toEqual(parts);
        });

        it('sai thì đánh dấu từng ô và cho sửa, đúng thì hoàn thành', async () => {
            const { sessionId, right } = await open();
            const wrong = right.map((word, i) => (i === 0 ? 'zzzz' : word));
            const first = await answer(sessionId, wrong);
            expect(first.status).toBe(201);
            expect(first.body.data.final).toBe(false);
            expect(first.body.data.reveal).toBeNull();
            expect(first.body.data.marks[0].kind).toBe('wrong');
            expect(first.body.data.total).toBe(right.length);
            const resumed = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(resumed.body.data.segments[0].pending.answers).toEqual(wrong);
            const second = await answer(sessionId, right);
            expect(second.body.data.isPerfect).toBe(true);
            expect(second.body.data.final).toBe(true);
        });

        it('chuyển sang chép cả câu thì không còn gửi từ nào của câu', async () => {
            const { sessionId } = await open();
            await request(server()).patch(`${base}/sessions/${sessionId}`).set(auth(P)).send({ difficulty: 'full' });
            const state = await request(server()).get(`${base}/sessions/${sessionId}`).set(auth(P));
            expect(state.body.data.segments.every((segment: { parts: unknown[] }) => segment.parts.length === 0)).toBe(true);
        });

        it('từ chối ô trống toàn bộ và dữ liệu sai kiểu', async () => {
            const { sessionId, right } = await open();
            expect((await answer(sessionId, right.map(() => '  '))).status).toBe(400);
            expect((await answer(sessionId, 'abc')).status).toBe(400);
            expect((await answer(sessionId, [1, 2])).status).toBe(400);
            expect((await answer(sessionId, Array(61).fill('a'))).status).toBe(400);
        });
    });
});
