import { randomUUID } from 'crypto';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MailerService } from '@nestjs-modules/mailer';
import { DataSource } from 'typeorm';
import { signTestToken } from './int-token';
import { AppModule } from '@/app.module';
import { ReminderService } from '@/modules/study/reminder.service';

const request = require('supertest');

process.env.JOB_WORKER_ENABLED = 'false';
process.env.REMINDERS_ENABLED = 'false';

const MARKER = `study-${Date.now()}`;

describe('Lộ trình học hôm nay', () => {
    let app: any;
    let ds: DataSource;
    const userId = randomUUID();
    const email = `${MARKER}@example.com`;
    const sendMail = jest.fn().mockResolvedValue(true);
    let token = '';
    const server = () => app.getHttpServer();
    const get = (url: string) => request(server()).get(`/api/v1${url}`).set({ Authorization: `Bearer ${token}` });
    const post = (url: string, body: object) => request(server()).post(`/api/v1${url}`).set({ Authorization: `Bearer ${token}` }).send(body);
    const setBand = (band: number) =>
        request(server()).patch('/api/v1/account').set({ Authorization: `Bearer ${token}` }).send({ currentBand: band });

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
            .overrideProvider(MailerService)
            .useValue({ sendMail })
            .compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api/v1', { exclude: [''] });
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
        await app.init();
        ds = app.get(DataSource);
        await ds.query(
            `insert into users (id, name, email, password, role, "accountType", "learnLang", "transLang", "isActive")
             values ($1, 'Study Test', $2, 'x', 'USER', 'LOCAL', 'en', 'vi', true)`,
            [userId, email],
        );
        token = await signTestToken(app, email, userId);
    });

    afterAll(async () => {
        if (ds) {
            for (const table of ['review_logs', 'user_sense_progress', 'user_fsrs_params', 'user_sessions']) {
                await ds.query(`delete from ${table} where "userId"::text = $1`, [userId]);
            }
            await ds.query('delete from users where id = $1', [userId]);
        }
        if (app) await app.close();
    });

    it('asks for a level before making a plan', async () => {
        const res = await get('/study/today');
        expect(res.status).toBe(200);
        expect(res.body.data.stage).toBeNull();
        expect(res.body.data.tasks).toBeNull();
    });

    it('gives each stage its own words, lesson and speaking part', async () => {
        const expected = [
            { band: 4, stage: 'foundation', words: 8, levels: ['A2', 'B1'], sections: [1, 2], parts: [1] },
            { band: 5.5, stage: 'intermediate', words: 12, levels: ['B2'], sections: [2, 3, 1], parts: [1, 2, 3] },
            { band: 7, stage: 'advanced', words: 15, levels: ['C1', 'C2'], sections: [3, 4], parts: [2, 3] },
        ];
        for (const item of expected) {
            expect((await setBand(item.band)).status).toBe(200);
            const plan = (await get('/study/today')).body.data;
            expect(plan.stage).toBe(item.stage);
            expect(plan.tasks.newWords).toEqual({ done: 0, left: item.words });
            expect(item.parts).toContain(plan.tasks.speaking.part);
            const [lesson] = await ds.query('select section from listening_lessons where id = $1', [plan.tasks.listening.lesson.id]);
            expect(item.sections).toContain(lesson.section);
            const cards = (await get('/study/cards?kind=new')).body.data;
            expect(cards).toHaveLength(item.words);
            for (const card of cards) expect(item.levels).toContain(card.word.level);
        }
    });

    it('counts answered cards and brings due ones back', async () => {
        await setBand(5.5);
        const cards = (await get('/study/cards?kind=new')).body.data;
        expect((await post(`/study/cards/${cards[0].id}`, { rating: 3 })).status).toBe(201);
        expect((await post(`/study/cards/${cards[1].id}`, { rating: 1 })).status).toBe(201);

        let plan = (await get('/study/today')).body.data;
        expect(plan.tasks.newWords).toEqual({ done: 2, left: 10 });
        expect(plan.streak).toBe(1);
        expect((await get('/study/cards?kind=new')).body.data.map((card: { id: number }) => card.id)).not.toContain(cards[0].id);

        //pretend both were learned three days ago and are due now
        await ds.query(`update user_sense_progress set "nextReview" = current_date - 1 where "userId"::text = $1`, [userId]);
        await ds.query(`update review_logs set "reviewedAt" = now() - interval '3 days' where "userId"::text = $1`, [userId]);
        plan = (await get('/study/today')).body.data;
        expect(plan.tasks.review).toEqual({ done: 0, left: 2 });
        const due = (await get('/study/cards?kind=review')).body.data;
        expect(due.map((card: { id: number }) => card.id).sort()).toEqual([cards[0].id, cards[1].id].sort());

        await post(`/study/cards/${cards[0].id}`, { rating: 3 });
        plan = (await get('/study/today')).body.data;
        expect(plan.tasks.review).toEqual({ done: 1, left: 1 });
        expect(plan.tasks.newWords.done).toBe(0);
    });

    it('rejects bad answers', async () => {
        const [sense] = await ds.query('select id from english_word_senses limit 1');
        expect((await post(`/study/cards/${sense.id}`, { rating: 9 })).status).toBe(400);
        expect((await post('/study/cards/999999999', { rating: 3 })).status).toBe(400);
        expect((await request(server()).get('/api/v1/study/today')).status).toBe(401);
    });

    it('sends one reminder a day, only when nothing was studied', async () => {
        const reminders = app.get(ReminderService) as ReminderService;
        const evening = new Date();
        evening.setHours(21, 0, 0, 0);
        const toMe = () => sendMail.mock.calls.filter(([mail]) => mail.to === email).length;

        await reminders.run(evening);
        expect(toMe()).toBe(0);

        await ds.query('update users set "reminderEnabled" = true where id = $1', [userId]);
        await ds.query(`update review_logs set "reviewedAt" = now() - interval '3 days' where "userId"::text = $1`, [userId]);
        const noon = new Date();
        noon.setHours(12, 0, 0, 0);
        await reminders.run(noon);
        expect(toMe()).toBe(0);
        await reminders.run(evening);
        await reminders.run(evening);
        expect(toMe()).toBe(1);
    });
});
