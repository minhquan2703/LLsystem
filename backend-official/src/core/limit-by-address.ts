import { ExecutionContext, SetMetadata } from '@nestjs/common';

const LIMIT_BY_ADDRESS = 'limitByAddress';

//a second limit per network address, so one machine cannot try many accounts
export const LimitByAddress = () => SetMetadata(LIMIT_BY_ADDRESS, true);

export const ADDRESS_THROTTLER = {
    name: 'address',
    ttl: 60000,
    limit: 30,
    skipIf: (context: ExecutionContext) => !Reflect.getMetadata(LIMIT_BY_ADDRESS, context.getHandler()),
    getTracker: (req: Record<string, string>) => req.ip,
};
