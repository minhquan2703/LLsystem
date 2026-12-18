import { ExtractJwt, Strategy } from 'passport-jwt';
import { PassportStrategy } from '@nestjs/passport';
import { JwtPayload } from './jwt-payload';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '@/modules/users/users.service';
import { AppErrorCode } from '@/common/errors.enum';
import { SessionsService } from '@/modules/users/sessions.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        private configService: ConfigService,
        private usersService: UsersService,
        private sessions: SessionsService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: configService.get<string>('JWT_SECRET'),
        });
    }

    async validate(payload: JwtPayload) {
        const state = await this.usersService.getAuthState(payload.sub);
        if (!state || state.isLocked) {
            throw new UnauthorizedException(AppErrorCode.ACCOUNT_LOCKED);
        }
        //a signed out or revoked device must stop working before its token expires
        if (!payload.sid || !(await this.sessions.isActive(payload.sid, payload.sub))) {
            throw new UnauthorizedException(AppErrorCode.INVALID_REFRESH_TOKEN);
        }
        return { _id: payload.sub, username: payload.username, role: state.role, sid: payload.sid };
    }
}