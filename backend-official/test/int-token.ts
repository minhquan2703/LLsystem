import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'crypto';
import { SessionsService } from '@/modules/users/sessions.service';

//a token is only accepted when its session exists, so tests open one first
export const signTestToken = async (app: INestApplication, username: string, userId: string) => {
    const sid = randomUUID();
    await app.get(SessionsService).create({ id: sid, userId, refreshToken: sid, userAgent: 'test', expiresAt: new Date(Date.now() + 3600000) });
    return app.get(JwtService).sign({ username, sub: userId, sid });
};
