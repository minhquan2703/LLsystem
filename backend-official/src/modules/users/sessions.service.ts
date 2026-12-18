import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, MoreThan, Not, Repository } from 'typeorm';
import { hashToken } from '@/helpers/util';
import { UserSession } from './entities/user-session.entity';

const CACHE_TTL_MS = 15000;

export interface NewSession {
    id: string;
    userId: string;
    refreshToken: string;
    userAgent: string | null;
    expiresAt: Date;
}

@Injectable()
export class SessionsService {
    //remember active sessions for a short time, so not every request hits the database
    private readonly active = new Map<string, number>();

    constructor(
        @InjectRepository(UserSession)
        private readonly repo: Repository<UserSession>,
    ) {}

    async create({ id, userId, refreshToken, userAgent, expiresAt }: NewSession) {
        await this.repo.delete({ userId, expiresAt: LessThan(new Date()) });
        await this.repo.insert({
            id,
            userId,
            tokenHash: hashToken(refreshToken),
            userAgent: userAgent?.slice(0, 255) ?? null,
            lastUsedAt: new Date(),
            expiresAt,
        });
    }

    async matches(id: string, userId: string, refreshToken: string) {
        return !!(await this.repo.findOne({
            where: { id, userId, tokenHash: hashToken(refreshToken), expiresAt: MoreThan(new Date()) },
            select: { id: true },
        }));
    }

    //the old token is part of the condition, so one token cannot be used twice
    async rotate(id: string, oldToken: string, newToken: string, expiresAt: Date) {
        const result = await this.repo.update(
            { id, tokenHash: hashToken(oldToken) },
            { tokenHash: hashToken(newToken), lastUsedAt: new Date(), expiresAt },
        );
        return result.affected === 1;
    }

    async isActive(id: string, userId: string) {
        const key = `${userId}:${id}`;
        if ((this.active.get(key) ?? 0) > Date.now()) {
            return true;
        }
        const found = await this.repo.findOne({ where: { id, userId, expiresAt: MoreThan(new Date()) }, select: { id: true } });
        if (!found) {
            this.active.delete(key);
            return false;
        }
        this.active.set(key, Date.now() + CACHE_TTL_MS);
        return true;
    }

    list(userId: string) {
        return this.repo.find({ where: { userId, expiresAt: MoreThan(new Date()) }, order: { lastUsedAt: 'DESC' } });
    }

    async revoke(userId: string, id: string) {
        await this.repo.delete({ id, userId });
        this.active.delete(`${userId}:${id}`);
    }

    async revokeAll(userId: string, keepId?: string) {
        await this.repo.delete(keepId ? { userId, id: Not(keepId) } : { userId });
        for (const key of this.active.keys()) {
            if (key.startsWith(`${userId}:`) && key !== `${userId}:${keepId}`) {
                this.active.delete(key);
            }
        }
    }
}
