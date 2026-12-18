import type { Request } from 'express';
import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

//signed in users are counted by user id
//anonymous calls are counted by address plus the account they target, so one person
//typing a wrong password does not block everybody else
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
    protected async getTracker(req: Request & { user?: { _id?: string } }): Promise<string> {
        const userId = req.user?._id;
        if (userId) {
            return `user-${userId}`;
        }
        const body: Record<string, string> = req.body ?? {};
        const account = String(body.username ?? body.email ?? body._id ?? '').trim().toLowerCase();
        return account ? `${req.ip}|${account}` : req.ip;
    }
}
