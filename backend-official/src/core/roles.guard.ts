import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '@/decorator/customize';
import { AppErrorCode } from '@/common/errors.enum';

@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private reflector: Reflector) {}

    canActivate(context: ExecutionContext): boolean {
        const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
        if (!roles?.length) {
            return true;
        }
        const user = context.switchToHttp().getRequest().user;
        if (!user || !roles.includes(user.role)) {
            throw new ForbiddenException(AppErrorCode.FORBIDDEN);
        }
        return true;
    }
}
