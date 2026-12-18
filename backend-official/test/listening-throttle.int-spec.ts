import { randomUUID } from 'crypto';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { signTestToken } from './int-token';
import { AppModule } from '@/app.module';

const request = require('supertest');

process.env.JOB_WORKER_ENABLED = 'false';

describe('Nghe chép chính tả — giới hạn tần suất', () => {
    let app: any;
    let ds: DataSource;
    const userId = randomUUID();
    const email = `lt-throttle-${Date.now()}@example.com`;
    let token = '';

    beforeAll(async () => {
        const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api/v1', { exclude: [''] });
        app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
        await app.init();
        ds = app.get(DataSource);
        await ds.query(
            `insert into users (id, name, email, password, role, "accountType", "learnLang", "transLang", "isActive")
             values ($1, 'Throttle', $2, $3, 'USER', 'LOCAL', 'en', 'vi', true)`,
            [userId, email, await bcrypt.hash('Test@2026', 10)],
        );
        token = await signTestToken(app, email, userId);
    }, 90000);

    afterAll(async () => {
        if (ds) await ds.query('delete from users where id = $1', [userId]);
        if (app) await app.close();
    });

    it('endpoint làm lại bài bị giới hạn 10 lần mỗi phút', async () => {
        const statuses: number[] = [];
        for (let i = 0; i < 13; i += 1) {
            const res = await request(app.getHttpServer()).post('/api/v1/listening/lessons/2147483000/sessions/restart').set({ Authorization: `Bearer ${token}` }).send({});
            statuses.push(res.status);
        }
        expect(statuses.slice(0, 10).every((code) => code === 404)).toBe(true);
        expect(statuses.slice(10).every((code) => code === 429)).toBe(true);
    });

    it('endpoint nộp câu bị giới hạn 60 lần mỗi phút', async () => {
        const statuses = await Promise.all(
            Array.from({ length: 65 }, () =>
                request(app.getHttpServer()).post('/api/v1/listening/sessions/2147483000/segments/0/attempts').set({ Authorization: `Bearer ${token}` }).send({ typedText: 'x' }).then((r: { status: number }) => r.status),
            ),
        );
        expect(statuses.filter((code) => code === 429).length).toBeGreaterThanOrEqual(5);
        expect(statuses.filter((code) => code === 404).length).toBeLessThanOrEqual(60);
    });
});
