import { Injectable, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AppErrorCode } from '@/common/errors.enum';
import { SessionsService } from '@/modules/users/sessions.service';
import { UsersService } from '@/modules/users/users.service';
import { comparePasswordHelper } from '@/helpers/util';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ChangePasswordAuthDto, CodeAuthDto, CreateAuthDto } from '@/auth/dto/create-auth.dto';
import { User } from '@/modules/users/entities/user.entity';

@Injectable()
export class AuthService {
    constructor(
        private usersService: UsersService,
        private jwtService: JwtService,
        private configService: ConfigService,
        private sessions: SessionsService,
    ) {}

    validateUser = async (username: string, password: string): Promise<User | null> => {
        const user = await this.usersService.findByEmail(username);
        if (!user) {
            return null;
        }
        const isValidPassword = await comparePasswordHelper(password, user.password);
        if (!isValidPassword) {
            return null;
        }
        return user;
    }

    private signPair(user: User, sid: string) {
        const payload = { username: user.email, sub: user.id, sid };
        const accessToken = this.jwtService.sign(payload);
        //the random id makes two tokens signed in the same second different
        const refreshToken = this.jwtService.sign(
            { ...payload, jti: randomUUID() },
            {
                secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
                expiresIn: this.configService.get<string>('JWT_REFRESH_TOKEN_EXPIRED'),
            },
        );
        const { exp } = this.jwtService.decode<{ exp: number }>(refreshToken);
        return { accessToken, refreshToken, expiresAt: new Date(exp * 1000) };
    }

    login = async (user: User, userAgent: string | null) => {
        const sid = randomUUID();
        const { accessToken, refreshToken, expiresAt } = this.signPair(user, sid);
        await this.sessions.create({ id: sid, userId: user.id, refreshToken, userAgent, expiresAt });
        await this.usersService.touchLogin(user.id);
        return {
            user: {
                email: user.email,
                _id: user.id,
                name: user.name,
                role: user.role,
            },
            access_token: accessToken,
            refresh_token: refreshToken,
        };
    }

    refreshTokens = async (user: User, sid: string, oldToken: string) => {
        const { accessToken, refreshToken, expiresAt } = this.signPair(user, sid);
        if (!(await this.sessions.rotate(sid, oldToken, refreshToken, expiresAt))) {
            throw new UnauthorizedException(AppErrorCode.INVALID_REFRESH_TOKEN);
        }
        return {
            access_token: accessToken,
            refresh_token: refreshToken,
        };
    }

    logout = async (userId: string, sid: string) => {
        await this.sessions.revoke(userId, sid);
    }

    handleRegister = async (registerDto: CreateAuthDto) => {
        return await this.usersService.handleRegister(registerDto);
    }

    checkCode = async (data: CodeAuthDto) => {
        return await this.usersService.handleActive(data);
    }

    retryActive = async (data: string) => {
        return await this.usersService.retryActive(data);
    }

    retryPassword = async (data: string) => {
        return await this.usersService.retryPassword(data);
    }

    changePassword = async (data: ChangePasswordAuthDto) => {
        return await this.usersService.changePassword(data);
    }

    getProfile = async (id: string) => {
        return await this.usersService.findOne(id);
    }
}
