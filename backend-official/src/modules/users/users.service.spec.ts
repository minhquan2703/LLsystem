import { Test, TestingModule } from '@nestjs/testing';
import { SessionsService } from './sessions.service';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MailerService } from '@nestjs-modules/mailer';
import dayjs from 'dayjs';

import { UsersService } from './users.service';
import { StorageService } from '@/modules/storage/storage.service';
import { User } from './entities/user.entity';
import { AppErrorCode } from '@/common/errors.enum';
import * as util from '@/helpers/util';

jest.mock('@/helpers/util');

// ---------- helpers ----------

const makeUser = (overrides?: Partial<User>): User => ({
  id: 'user-id-1',
  name: 'Test User',
  email: 'test@example.com',
  password: 'hashed-password',
  phone: null,
  address: null,
  image: null,
  role: 'USER',
  accountType: 'LOCAL',
  learnLang: 'zh',
  transLang: 'vi',
  hskLevel: null,
  isActive: true,
  codeId: 'some-code',
  codeExpired: dayjs().add(5, 'minutes').toDate(),
  codeAttempts: 0,
  isLocked: false,
  currentBand: null,
  reminderEnabled: false,
  lastRemindedOn: null,
  targetBand: null,
  examDate: null,
  lastLoginAt: null,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  ...overrides,
});

// Tạo mock QueryBuilder chainable (mỗi method trả về `this` để chain được)
// — Query Builder là design pattern "Builder": mỗi method trả về chính object đó
//   để có thể viết `.where(...).skip(...).take(...)` liên tiếp.
const makeQB = (getOneResult: User | null = null, getManyAndCountResult: [User[], number] = [[], 0]) => ({
  addSelect: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  andWhere: jest.fn().mockReturnThis(),
  getOne: jest.fn().mockResolvedValue(getOneResult),
  skip: jest.fn().mockReturnThis(),
  take: jest.fn().mockReturnThis(),
  orderBy: jest.fn().mockReturnThis(),
  getManyAndCount: jest.fn().mockResolvedValue(getManyAndCountResult),
});

// ---------- test suite ----------

describe('UsersService', () => {
  let service: UsersService;
  let usersRepo: any;
  let mailerService: jest.Mocked<MailerService>;
  let manager: any;
  let sessions: jest.Mocked<SessionsService>;

  const found = (user: User | null) => {
    const qb = makeQB(user);
    usersRepo.createQueryBuilder.mockReturnValue(qb);
    return qb;
  };

  beforeEach(async () => {
    manager = {
      find: jest.fn().mockResolvedValue([]),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
      transaction: jest.fn(async (work: (m: any) => Promise<void>) => work(manager)),
    };
    usersRepo = {
      manager,
      increment: jest.fn(),
      findOneBy: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      delete: jest.fn(),
      createQueryBuilder: jest.fn().mockReturnValue(makeQB()),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: SessionsService, useValue: { revokeAll: jest.fn(), matches: jest.fn() } },
        { provide: getRepositoryToken(User), useValue: usersRepo },
        { provide: StorageService, useValue: { deleteSpeakingAudio: jest.fn() } },
        {
          provide: MailerService,
          useValue: { sendMail: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
    mailerService = module.get(MailerService);
    sessions = module.get(SessionsService);
  });

  afterEach(() => jest.clearAllMocks());

  // ------------------------------------------------------------------ //
  describe('isEmailExist', () => {
    it('compares email case-insensitively', async () => {
      const qb = found(makeUser());
      expect(await service.isEmailExist(' Taken@Example.com ')).toBe(true);
      expect(qb.where).toHaveBeenCalledWith('LOWER(user.email) = :email', { email: 'taken@example.com' });
    });

    it('returns false when email is available', async () => {
      found(null);
      expect(await service.isEmailExist('free@example.com')).toBe(false);
    });
  });

  // ------------------------------------------------------------------ //
  describe('create', () => {
    it('hashes password, saves user, returns id', async () => {
      found(null);
      (util.hashPasswordHelper as jest.Mock).mockResolvedValue('hashed-pw');
      const created = makeUser({ id: 'new-id' });
      usersRepo.create.mockReturnValue(created);
      usersRepo.save.mockResolvedValue(created);

      const result = await service.create({
        name: 'Test', email: 'new@example.com', password: 'pass',
        phone: null, address: null, role: 'USER',
      });

      expect(result).toEqual({ id: 'new-id' });
      expect(usersRepo.save).toHaveBeenCalled();
    });

    it('throws EMAIL_EXISTS when email is already registered', async () => {
      found(makeUser());

      await expect(
        service.create({ name: 'T', email: 'taken@example.com', password: 'p', phone: null, address: null, role: 'USER' }),
      ).rejects.toThrow(new BadRequestException(AppErrorCode.EMAIL_EXISTS));
    });
  });

  // ------------------------------------------------------------------ //
  describe('findOne', () => {
    it('returns the user by id', async () => {
      const user = makeUser();
      usersRepo.findOneBy.mockResolvedValue(user);

      const result = await service.findOne('user-id-1');

      expect(result).toEqual(user);
      expect(usersRepo.findOneBy).toHaveBeenCalledWith({ id: 'user-id-1' });
    });
  });

  // ------------------------------------------------------------------ //
  describe('findByEmail', () => {
    it('selects password field and queries by email', async () => {
      const user = makeUser({ password: 'exposed-hash' });
      const qb = makeQB(user);
      usersRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findByEmail('test@example.com');

      expect(result).toEqual(user);
      // addSelect('user.password') là điểm quan trọng — field này bị `select: false` trong entity
      expect(qb.addSelect).toHaveBeenCalledWith('user.password');
      expect(qb.where).toHaveBeenCalledWith('LOWER(user.email) = :email', { email: 'test@example.com' });
    });
  });

  // ------------------------------------------------------------------ //
  describe('findAll', () => {
    it('returns paginated results without a WHERE clause when no search term', async () => {
      const users = [makeUser()];
      usersRepo.createQueryBuilder.mockReturnValue(makeQB(null, [users, 1]));

      const result = await service.findAll('', 1, 10);

      expect(result.meta).toEqual({ current: 1, pageSize: 10, pages: 1, total: 1 });
      expect(result.results).toEqual(users);
    });

    it('adds WHERE ILIKE clause when search term is provided', async () => {
      const qb = makeQB(null, [[], 0]);
      usersRepo.createQueryBuilder.mockReturnValue(qb);

      await service.findAll('john', 1, 10);

      expect(qb.andWhere).toHaveBeenCalledWith(
        '(user.name ILIKE :searchPattern OR user.email ILIKE :searchPattern)',
        { searchPattern: '%john%' },
      );
    });

    it('defaults current to 1 and pageSize to 10 when not provided', async () => {
      usersRepo.createQueryBuilder.mockReturnValue(makeQB(null, [[], 0]));

      const result = await service.findAll('', 0, 0);

      expect(result.meta.current).toBe(1);
      expect(result.meta.pageSize).toBe(10);
    });
  });

  // ------------------------------------------------------------------ //
  describe('remove', () => {
    it('deletes learning data and the user in one transaction', async () => {
      usersRepo.findOneBy.mockResolvedValue(makeUser());

      const result = await service.remove('user-id-1', 'admin-id');

      expect(result).toEqual({ id: 'user-id-1' });
      expect(manager.delete).toHaveBeenCalledWith(User, { id: 'user-id-1' });
      expect(manager.delete.mock.calls.length).toBeGreaterThan(1);
    });

    it('refuses to delete the acting admin', async () => {
      await expect(service.remove('admin-id', 'admin-id')).rejects.toThrow(
        new BadRequestException(AppErrorCode.ADMIN_SELF_ACTION),
      );
    });

    it('throws USER_NOT_FOUND when user does not exist', async () => {
      usersRepo.findOneBy.mockResolvedValue(null);

      await expect(service.remove('ghost-id', 'admin-id')).rejects.toThrow(
        new BadRequestException(AppErrorCode.USER_NOT_FOUND),
      );
    });
  });

  // ------------------------------------------------------------------ //
  describe('update', () => {
    it('refuses to lock the acting admin', async () => {
      usersRepo.findOneBy.mockResolvedValue(makeUser({ id: 'admin-id', role: 'ADMIN' }));

      await expect(service.update({ id: 'admin-id', isLocked: true }, 'admin-id')).rejects.toThrow(
        new BadRequestException(AppErrorCode.ADMIN_SELF_ACTION),
      );
    });

    it('drops the refresh token when locking', async () => {
      usersRepo.findOneBy.mockResolvedValue(makeUser());

      await service.update({ id: 'user-id-1', isLocked: true }, 'admin-id');

      expect(usersRepo.update).toHaveBeenCalledWith('user-id-1', { isLocked: true });
      expect(sessions.revokeAll).toHaveBeenCalledWith('user-id-1');
    });
  });

  // ------------------------------------------------------------------ //
  describe('handleRegister', () => {
    const dto = { name: 'New', email: 'New@Example.com', password: 'pass123' };

    const prepare = () => {
      found(null);
      (util.hashPasswordHelper as jest.Mock).mockResolvedValue('hashed-pw');
      const created = makeUser({ id: 'new-id', isActive: false, email: 'new@example.com' });
      usersRepo.create.mockReturnValue(created);
      usersRepo.save.mockResolvedValue(created);
      return created;
    };

    it('creates an inactive user with a 6-digit code and sends it', async () => {
      const created = prepare();

      expect(await service.handleRegister(dto)).toEqual({ id: 'new-id' });
      expect(usersRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ email: 'new@example.com', codeId: expect.stringMatching(/^\d{6}$/) }),
      );
      expect(mailerService.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ to: created.email, template: 'register' }),
      );
    });

    it('removes the new account when the mail cannot be sent', async () => {
      prepare();
      mailerService.sendMail.mockRejectedValueOnce(new Error('smtp down'));

      await expect(service.handleRegister(dto)).rejects.toThrow(AppErrorCode.MAIL_SEND_FAILED);
      expect(usersRepo.delete).toHaveBeenCalledWith('new-id');
    });

    it('throws EMAIL_EXISTS without saving or sending email', async () => {
      found(makeUser());

      await expect(service.handleRegister(dto)).rejects.toThrow(new BadRequestException(AppErrorCode.EMAIL_EXISTS));
      expect(usersRepo.save).not.toHaveBeenCalled();
      expect(mailerService.sendMail).not.toHaveBeenCalled();
    });
  });

  // ------------------------------------------------------------------ //
  describe('handleActive', () => {
    const dto = { _id: 'user-id-1', code: '123456' };

    it('activates the account and clears the code', async () => {
      found(makeUser({ codeId: '123456' }));

      expect(await service.handleActive(dto)).toEqual({ isBeforeCheck: true });
      expect(usersRepo.update).toHaveBeenCalledWith('user-id-1', {
        isActive: true, codeId: null, codeExpired: null, codeAttempts: 0,
      });
    });

    it('counts a wrong code', async () => {
      found(makeUser({ codeId: '654321' }));

      await expect(service.handleActive(dto)).rejects.toThrow(new BadRequestException(AppErrorCode.INVALID_CODE));
      expect(usersRepo.increment).toHaveBeenCalledWith({ id: 'user-id-1' }, 'codeAttempts', 1);
    });

    it('stops accepting codes after too many attempts', async () => {
      found(makeUser({ codeId: '123456', codeAttempts: 5 }));

      await expect(service.handleActive(dto)).rejects.toThrow(
        new BadRequestException(AppErrorCode.CODE_TOO_MANY_ATTEMPTS),
      );
      expect(usersRepo.update).not.toHaveBeenCalled();
    });

    it('rejects an expired code', async () => {
      found(makeUser({ codeId: '123456', codeExpired: dayjs().subtract(1, 'hour').toDate() }));

      await expect(service.handleActive(dto)).rejects.toThrow(new BadRequestException(AppErrorCode.CODE_EXPIRED));
    });
  });

  // ------------------------------------------------------------------ //
  describe('retryActive', () => {
    it('generates a new code and re-sends the mail', async () => {
      const user = makeUser({ isActive: false });
      found(user);

      expect(await service.retryActive('test@example.com')).toEqual({ id: user.id });
      expect(usersRepo.update).toHaveBeenCalledWith(user.id, expect.objectContaining({ codeAttempts: 0 }));
      expect(mailerService.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ to: user.email, template: 'register' }),
      );
    });

    it('throws USER_NOT_FOUND when email is not registered', async () => {
      found(null);

      await expect(service.retryActive('ghost@example.com')).rejects.toThrow(
        new BadRequestException(AppErrorCode.USER_NOT_FOUND),
      );
    });

    it('throws ACCOUNT_ALREADY_ACTIVE for an active account', async () => {
      found(makeUser({ isActive: true }));

      await expect(service.retryActive('test@example.com')).rejects.toThrow(
        new BadRequestException(AppErrorCode.ACCOUNT_ALREADY_ACTIVE),
      );
    });
  });

  // ------------------------------------------------------------------ //
  describe('retryPassword', () => {
    it('sends a reset code', async () => {
      const user = makeUser();
      found(user);

      expect(await service.retryPassword('test@example.com')).toEqual({ id: user.id, email: user.email });
      expect(mailerService.sendMail).toHaveBeenCalledWith(
        expect.objectContaining({ to: user.email, template: 'reset-password' }),
      );
    });

    it('throws USER_NOT_FOUND when email is not registered', async () => {
      found(null);

      await expect(service.retryPassword('ghost@example.com')).rejects.toThrow(
        new BadRequestException(AppErrorCode.USER_NOT_FOUND),
      );
    });
  });

  // ------------------------------------------------------------------ //
  describe('validateRefreshToken', () => {
    it('returns the user when the session holds this token', async () => {
      const user = makeUser({ isActive: true });
      usersRepo.findOneBy.mockResolvedValue(user);
      sessions.matches.mockResolvedValue(true);

      await expect(service.validateRefreshToken(user.id, 'sid-1', 'raw-rt')).resolves.toEqual(user);
      expect(sessions.matches).toHaveBeenCalledWith('sid-1', user.id, 'raw-rt');
    });

    it('rejects when the user is inactive, locked or the token does not match', async () => {
      sessions.matches.mockResolvedValue(false);
      for (const user of [null, makeUser({ isActive: false }), makeUser({ isLocked: true }), makeUser()]) {
        usersRepo.findOneBy.mockResolvedValue(user);
        await expect(service.validateRefreshToken('uid', 'sid-1', 'token')).rejects.toThrow(
          new UnauthorizedException(AppErrorCode.INVALID_REFRESH_TOKEN),
        );
      }
    });
  });

  // ------------------------------------------------------------------ //
  describe('changePassword', () => {
    const dto = { email: 'test@example.com', code: '123456', password: 'NewPass123', confirmPassword: 'NewPass123' };

    it('saves the new password, clears the code and signs out other sessions', async () => {
      found(makeUser({ codeId: '123456' }));
      (util.hashPasswordHelper as jest.Mock).mockResolvedValue('new-hashed-pw');

      expect(await service.changePassword(dto)).toEqual({ isBeforeCheck: true });
      expect(usersRepo.update).toHaveBeenCalledWith('user-id-1', {
        password: 'new-hashed-pw', isActive: true, codeId: null, codeExpired: null, codeAttempts: 0,
      });
    });

    it('rejects mismatching confirmation', async () => {
      await expect(service.changePassword({ ...dto, confirmPassword: 'other1' })).rejects.toThrow(
        new BadRequestException(AppErrorCode.PASSWORD_MISMATCH),
      );
    });

    it('rejects a wrong code', async () => {
      found(makeUser({ codeId: '999999' }));

      await expect(service.changePassword(dto)).rejects.toThrow(new BadRequestException(AppErrorCode.INVALID_CODE));
      expect(usersRepo.update).not.toHaveBeenCalled();
    });
  });
});
