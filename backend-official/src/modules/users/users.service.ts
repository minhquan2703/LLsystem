import { BadRequestException, Injectable, Logger, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomInt } from 'crypto';
import dayjs from 'dayjs';
import { MailerService } from '@nestjs-modules/mailer';
import { CreateUserDto } from '@/modules/users/dto/create-user.dto';
import { ChangeOwnPasswordDto, UpdateProfileDto, UpdateUserDto } from '@/modules/users/dto/update-user.dto';
import { User } from '@/modules/users/entities/user.entity';
import { comparePasswordHelper, hashPasswordHelper } from '@/helpers/util';
import { ChangePasswordAuthDto, CodeAuthDto, CreateAuthDto } from '@/auth/dto/create-auth.dto';
import { AppErrorCode } from '@/common/errors.enum';
import { StorageService } from '@/modules/storage/storage.service';
import { SpeakingAttempt } from '@/modules/speaking/entities/speaking-attempt.entity';
import { deleteUserData } from './user-data';
import { SessionsService } from './sessions.service';

export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;
const AUTH_STATE_TTL_MS = 15000;

type AuthState = { role: string; isLocked: boolean };
type MailTemplate = 'register' | 'reset-password';

const SUBJECTS: Record<MailTemplate, string> = {
    register: 'Mã kích hoạt tài khoản LLsystem',
    'reset-password': 'Mã đặt lại mật khẩu LLsystem',
};

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

const newCode = () => String(randomInt(0, 1000000)).padStart(6, '0');

const codeFields = () => ({
    codeId: newCode(),
    codeExpired: dayjs().add(CODE_TTL_MINUTES, 'minutes').toDate(),
    codeAttempts: 0,
});

const CLEARED_CODE = { codeId: null, codeExpired: null, codeAttempts: 0 };

@Injectable()
export class UsersService {
    private readonly logger = new Logger(UsersService.name);
    private readonly authStates = new Map<string, { state: AuthState; expires: number }>();

    constructor(
        @InjectRepository(User)
        private usersRepo: Repository<User>,
        private readonly mailerService: MailerService,
        private readonly storageService: StorageService,
        private readonly sessions: SessionsService,
    ) {}

    private queryByEmail(email: string) {
        return this.usersRepo
            .createQueryBuilder('user')
            .where('LOWER(user.email) = :email', { email: normalizeEmail(email) });
    }

    async isEmailExist(email: string) {
        return !!(await this.queryByEmail(email).getOne());
    }

    async create(createUserDto: CreateUserDto) {
        const { name, email, password, phone, address, role } = createUserDto;

        if (await this.isEmailExist(email)) {
            throw new BadRequestException(AppErrorCode.EMAIL_EXISTS);
        }

        const newUser = this.usersRepo.create({
            name,
            email: normalizeEmail(email),
            password: await hashPasswordHelper(password),
            phone: phone ?? undefined,
            address: address ?? undefined,
            role: role ?? 'USER',
            isActive: true,
        });
        await this.usersRepo.save(newUser);
        return { id: newUser.id };
    }

    async findAll(search: string, current: number, pageSize: number, role?: string, status?: string) {
        const page = current > 0 ? current : 1;
        const size = Math.min(pageSize > 0 ? pageSize : 10, 100);

        const queryBuilder = this.usersRepo.createQueryBuilder('user');

        if (search) {
            queryBuilder.andWhere('(user.name ILIKE :searchPattern OR user.email ILIKE :searchPattern)', {
                searchPattern: `%${search}%`,
            });
        }
        if (role === 'USER' || role === 'ADMIN') {
            queryBuilder.andWhere('user.role = :role', { role });
        }
        if (status === 'active') {
            queryBuilder.andWhere('user.isActive = true AND user.isLocked = false');
        } else if (status === 'inactive') {
            queryBuilder.andWhere('user.isActive = false AND user.isLocked = false');
        } else if (status === 'locked') {
            queryBuilder.andWhere('user.isLocked = true');
        }

        const [results, total] = await queryBuilder
            .skip((page - 1) * size)
            .take(size)
            .orderBy('user.createdAt', 'DESC')
            .getManyAndCount();

        return {
            meta: { current: page, pageSize: size, pages: Math.ceil(total / size), total },
            results,
        };
    }

    async findOne(id: string) {
        return await this.usersRepo.findOneBy({ id });
    }

    private async requireUser(id: string) {
        const user = await this.usersRepo.findOneBy({ id });
        if (!user) {
            throw new BadRequestException(AppErrorCode.USER_NOT_FOUND);
        }
        return user;
    }

    async findDetail(id: string) {
        const user = await this.requireUser(id);
        const [activity] = await this.usersRepo.query(
            `SELECT
                (SELECT COUNT(*) FROM speaking_attempts WHERE "userId"::text = $1)::int AS "speakingAttempts",
                (SELECT ROUND(AVG("bandOverall")::numeric, 1) FROM speaking_attempts WHERE "userId"::text = $1)::float AS "speakingBand",
                (SELECT COUNT(*) FROM vocab_sessions WHERE "userId"::text = $1 AND "isCompleted")::int AS "vocabSessions",
                (SELECT COUNT(*) FROM user_sense_progress WHERE "userId"::text = $1)::int AS "senses",
                (SELECT COUNT(*) FROM dictation_sessions WHERE "userId"::text = $1 AND status = 'completed')::int AS "dictationLessons",
                (SELECT ROUND(AVG("finalAccuracy")::numeric, 3) FROM dictation_sessions WHERE "userId"::text = $1 AND status = 'completed')::float AS "dictationAccuracy"`,
            [id],
        );
        return { ...user, activity };
    }

    async findByEmail(email: string) {
        return await this.queryByEmail(email).addSelect('user.password').getOne();
    }

    async update(updateUserDto: UpdateUserDto, actorId: string) {
        const { id, ...fields } = updateUserDto;
        const user = await this.requireUser(id);
        if (id === actorId && (fields.isLocked || fields.isActive === false || (fields.role && fields.role !== user.role))) {
            throw new BadRequestException(AppErrorCode.ADMIN_SELF_ACTION);
        }
        const patch = { ...fields } as Partial<User>;
        if (patch.name === null) {
            delete patch.name;
        }
        if (Object.keys(patch).length > 0) {
            await this.usersRepo.update(id, patch);
        }
        if (fields.isLocked || fields.isActive === false) {
            await this.sessions.revokeAll(id);
        }
        this.authStates.delete(id);
        return await this.usersRepo.findOneBy({ id });
    }

    async updateProfile(userId: string, dto: UpdateProfileDto) {
        await this.requireUser(userId);
        const patch = { ...dto } as Partial<User>;
        if (patch.name === null) {
            delete patch.name;
        }
        if (Object.keys(patch).length > 0) {
            await this.usersRepo.update(userId, patch);
        }
        return await this.usersRepo.findOneBy({ id: userId });
    }

    async changeOwnPassword(userId: string, dto: ChangeOwnPasswordDto) {
        if (dto.password !== dto.confirmPassword) {
            throw new BadRequestException(AppErrorCode.PASSWORD_MISMATCH);
        }
        const user = await this.usersRepo
            .createQueryBuilder('user')
            .addSelect('user.password')
            .where('user.id = :id', { id: userId })
            .getOne();
        if (!user) {
            throw new BadRequestException(AppErrorCode.USER_NOT_FOUND);
        }
        if (!(await comparePasswordHelper(dto.currentPassword, user.password))) {
            throw new BadRequestException(AppErrorCode.WRONG_CURRENT_PASSWORD);
        }
        await this.usersRepo.update(userId, { password: await hashPasswordHelper(dto.password) });
        await this.sessions.revokeAll(userId);
        return { changed: true };
    }

    async remove(id: string, actorId: string) {
        if (id === actorId) {
            throw new BadRequestException(AppErrorCode.ADMIN_SELF_ACTION);
        }
        await this.requireUser(id);
        const audio = await this.usersRepo.manager.find(SpeakingAttempt, {
            where: { userId: id },
            select: { id: true, audioUrl: true },
            loadEagerRelations: false,
        });
        await this.usersRepo.manager.transaction(async (manager) => {
            await deleteUserData(manager, id);
            await manager.delete(User, { id });
        });
        this.authStates.delete(id);
        for (const attempt of audio) {
            await this.storageService.deleteSpeakingAudio(attempt.audioUrl);
        }
        return { id };
    }

    async getAuthState(id: string): Promise<AuthState | null> {
        const cached = this.authStates.get(id);
        if (cached && cached.expires > Date.now()) {
            return cached.state;
        }
        const user = await this.usersRepo.findOne({ where: { id }, select: { id: true, role: true, isLocked: true } });
        if (!user) {
            this.authStates.delete(id);
            return null;
        }
        const state = { role: user.role, isLocked: user.isLocked };
        this.authStates.set(id, { state, expires: Date.now() + AUTH_STATE_TTL_MS });
        return state;
    }

    touchLogin = async (userId: string) => {
        await this.usersRepo.update(userId, { lastLoginAt: new Date() });
    }

    private async sendCode(template: MailTemplate, user: { email: string; name: string }, code: string) {
        try {
            await this.mailerService.sendMail({
                to: user.email,
                subject: SUBJECTS[template],
                template,
                context: { name: user.name || user.email, activationCode: code, minutes: CODE_TTL_MINUTES },
            });
        } catch (error) {
            this.logger.error(`Gửi mail thất bại: ${(error as Error).message}`);
            throw new ServiceUnavailableException(AppErrorCode.MAIL_SEND_FAILED);
        }
    }

    async handleRegister(registerDto: CreateAuthDto) {
        const { name, password } = registerDto;
        const email = normalizeEmail(registerDto.email);

        if (await this.isEmailExist(email)) {
            throw new BadRequestException(AppErrorCode.EMAIL_EXISTS);
        }

        const code = codeFields();
        const newUser = this.usersRepo.create({
            name,
            email,
            password: await hashPasswordHelper(password),
            isActive: false,
            ...code,
        });
        await this.usersRepo.save(newUser);

        //if the mail fails, delete the new account so the user can register again
        try {
            await this.sendCode('register', newUser, code.codeId);
        } catch (error) {
            await this.usersRepo.delete(newUser.id);
            throw error;
        }

        return { id: newUser.id };
    }

    private withCode() {
        return this.usersRepo
            .createQueryBuilder('user')
            .addSelect(['user.codeId', 'user.codeExpired', 'user.codeAttempts']);
    }

    private async consumeCode(user: User | null, code: string): Promise<User> {
        if (!user || !user.codeId) {
            throw new BadRequestException(AppErrorCode.INVALID_CODE);
        }
        if (user.codeAttempts >= CODE_MAX_ATTEMPTS) {
            throw new BadRequestException(AppErrorCode.CODE_TOO_MANY_ATTEMPTS);
        }
        if (!dayjs().isBefore(user.codeExpired)) {
            throw new BadRequestException(AppErrorCode.CODE_EXPIRED);
        }
        if (user.codeId !== code) {
            await this.usersRepo.increment({ id: user.id }, 'codeAttempts', 1);
            throw new BadRequestException(AppErrorCode.INVALID_CODE);
        }
        return user;
    }

    async handleActive(data: CodeAuthDto) {
        const user = await this.withCode().where('user.id = :id', { id: data._id }).getOne();
        await this.consumeCode(user, data.code);
        await this.usersRepo.update(data._id, { isActive: true, ...CLEARED_CODE });
        return { isBeforeCheck: true };
    }

    private async issueCode(template: MailTemplate, user: User) {
        const code = codeFields();
        await this.usersRepo.update(user.id, code);
        await this.sendCode(template, user, code.codeId);
    }

    async retryActive(email: string) {
        const user = await this.queryByEmail(email).getOne();
        if (!user) {
            throw new BadRequestException(AppErrorCode.USER_NOT_FOUND);
        }
        if (user.isActive) {
            throw new BadRequestException(AppErrorCode.ACCOUNT_ALREADY_ACTIVE);
        }
        await this.issueCode('register', user);
        return { id: user.id };
    }

    async retryPassword(email: string) {
        const user = await this.queryByEmail(email).getOne();
        if (!user) {
            throw new BadRequestException(AppErrorCode.USER_NOT_FOUND);
        }
        await this.issueCode('reset-password', user);
        return { id: user.id, email: user.email };
    }

    validateRefreshToken = async (userId: string, sessionId: string, refreshToken: string) => {
        const user = await this.usersRepo.findOneBy({ id: userId });
        if (!user || !user.isActive || user.isLocked || !sessionId) {
            throw new UnauthorizedException(AppErrorCode.INVALID_REFRESH_TOKEN);
        }
        if (!(await this.sessions.matches(sessionId, userId, refreshToken))) {
            throw new UnauthorizedException(AppErrorCode.INVALID_REFRESH_TOKEN);
        }
        return user;
    }

    async changePassword(data: ChangePasswordAuthDto) {
        if (data.confirmPassword !== data.password) {
            throw new BadRequestException(AppErrorCode.PASSWORD_MISMATCH);
        }
        const found = await this.withCode()
            .where('LOWER(user.email) = :email', { email: normalizeEmail(data.email) })
            .getOne();
        const user = await this.consumeCode(found, data.code);
        await this.usersRepo.update(user.id, {
            password: await hashPasswordHelper(data.password),
            isActive: true,
            ...CLEARED_CODE,
        });
        await this.sessions.revokeAll(user.id);
        return { isBeforeCheck: true };
    }
}
