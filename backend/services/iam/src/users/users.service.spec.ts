import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  EVENT_PATTERNS,
  EventBusService,
} from '@nit-help/microservice-common';
import { UserRole as SharedUserRole } from '@nit-help/shared';
import { UserRole } from '../../node_modules/.prisma/iam-client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthCacheService } from '../redis/auth-cache.service';
import { UsersService } from './users.service';

describe('UsersService (IAM Microservice)', () => {
  let service: UsersService;

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    refreshToken: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    departmentReplica: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockEventBus = {
    publish: jest.fn(),
  };

  const mockAuthCache = {
    invalidateUserSessionState: jest.fn(),
    revokeRefreshTokensBatch: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EventBusService, useValue: mockEventBus },
        { provide: AuthCacheService, useValue: mockAuthCache },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('allows creating a STUDENT without an email', async () => {
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.user.create.mockResolvedValue({
      id: 'stu-1',
      fullName: 'دانشجو تست',
      nationalId: '0012345678',
      email: null,
      emailPromptDismissed: false,
      role: UserRole.STUDENT,
      departmentId: null,
      isActive: true,
    });

    const created = await service.create({
      fullName: 'دانشجو تست',
      nationalId: '۰۰۱۲۳۴۵۶۷۸',
      email: null,
      password: 'Password123',
      role: UserRole.STUDENT,
    });

    expect(created.nationalId).toBe('0012345678');
    expect(created.email).toBeNull();
    expect(mockEventBus.publish).toHaveBeenCalledWith(
      EVENT_PATTERNS.USER_CREATED,
      expect.objectContaining({ id: 'stu-1', email: null }),
    );
  });

  it('requires an email when creating non-student roles', async () => {
    await expect(
      service.create({
        fullName: 'استاد تست',
        nationalId: '0012345679',
        email: null,
        password: 'Password123',
        role: UserRole.FACULTY,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('updates student own email, rejects duplicates, and publishes USER_UPDATED', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'stu-1',
      fullName: 'علی اکبری',
      nationalId: '0010000008',
      email: null,
      emailPromptDismissed: false,
      role: UserRole.STUDENT,
      departmentId: null,
      isActive: true,
    });
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.user.update.mockResolvedValue({
      id: 'stu-1',
      fullName: 'علی اکبری',
      nationalId: '0010000008',
      email: 'ali.akbari@example.com',
      emailPromptDismissed: false,
      role: UserRole.STUDENT,
      departmentId: null,
      isActive: true,
    });

    const updated = await service.updateOwnEmail('stu-1', '  Ali.Akbari@Example.com ');
    expect(updated.email).toBe('ali.akbari@example.com');
    expect(mockEventBus.publish).toHaveBeenCalledWith(
      EVENT_PATTERNS.USER_UPDATED,
      expect.objectContaining({ id: 'stu-1', email: 'ali.akbari@example.com' }),
    );

    mockPrisma.user.findFirst.mockResolvedValue({ id: 'other-user' });
    await expect(
      service.updateOwnEmail('stu-1', 'taken@example.com'),
    ).rejects.toThrow(ConflictException);
  });

  it('persists email prompt permanent dismissal for student', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'stu-1' });
    mockPrisma.user.update.mockResolvedValue({
      id: 'stu-1',
      emailPromptDismissed: true,
    });

    const res = await service.dismissEmailPrompt('stu-1');
    expect(res).toEqual({ emailPromptDismissed: true });
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'stu-1' },
      data: { emailPromptDismissed: true },
    });
  });

  describe('IDOR & Privilege Escalation Protections', () => {
    const managerDept1 = {
      id: 'mgr-1',
      nationalId: '0010000002',
      email: 'mgr1@nit.ac.ir',
      fullName: 'مدیر یک',
      role: SharedUserRole.MANAGER,
      departmentId: 'dept-1',
    };

    const managerNoDept = {
      ...managerDept1,
      id: 'mgr-null',
      departmentId: null,
    };

    const adminActor = {
      id: 'admin-1',
      nationalId: '0010000001',
      email: 'admin@nit.ac.ir',
      fullName: 'ادمین',
      role: SharedUserRole.ADMIN,
      departmentId: null,
    };

    it('blocks manager without departmentId from listing users or specialists', async () => {
      await expect(service.findAll({}, managerNoDept)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.findSpecialists(undefined, managerNoDept)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('forces manager user/specialist queries to own departmentId even when another departmentId is requested', async () => {
      mockPrisma.user.findMany.mockResolvedValue([]);

      await service.findAll({ departmentId: 'dept-2' }, managerDept1);
      expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ departmentId: 'dept-1' }),
        }),
      );

      await service.findSpecialists('dept-2', managerDept1);
      expect(mockPrisma.user.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            departmentId: 'dept-1',
            isActive: true,
          }),
        }),
      );
    });

    it('blocks manager from reading a user belonging to another department', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'spec-dept-2',
        fullName: 'کارشناس ۲',
        nationalId: '0012345670',
        email: 's2@nit.ac.ir',
        role: UserRole.SPECIALIST,
        departmentId: 'dept-2',
        isActive: true,
        emailPromptDismissed: false,
      });

      await expect(service.findOne('spec-dept-2', managerDept1)).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.findOne('spec-dept-2', managerNoDept)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('blocks admin from deactivating or demoting their own account', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'admin-1',
        fullName: 'ادمین',
        nationalId: '0010000001',
        email: 'admin@nit.ac.ir',
        role: UserRole.ADMIN,
        departmentId: null,
        isActive: true,
        emailPromptDismissed: false,
      });

      await expect(service.toggleStatus('admin-1', adminActor)).rejects.toThrow(
        BadRequestException,
      );
      await expect(
        service.update(
          'admin-1',
          { role: UserRole.STUDENT },
          adminActor,
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects invalid roles and weak passwords on create', async () => {
      await expect(
        service.create({
          fullName: 'کاربر جدید',
          nationalId: '0012345678',
          email: 'x@nit.ac.ir',
          password: '123',
          role: UserRole.STUDENT,
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.create({
          fullName: 'کاربر جدید',
          nationalId: '0012345678',
          email: 'x@nit.ac.ir',
          password: 'Password123',
          role: 'SUPERUSER' as UserRole,
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Redis Cache Invalidation on User Mutations', () => {
    it('invalidates user session cache and revokes active refresh tokens when deactivating user', async () => {
      const expiresAt = new Date(Date.now() + 60_000);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'stu-1',
        fullName: 'علی اکبری',
        nationalId: '0010000008',
        email: null,
        emailPromptDismissed: false,
        role: UserRole.STUDENT,
        departmentId: null,
        isActive: true,
      });
      mockPrisma.user.update.mockResolvedValue({
        id: 'stu-1',
        fullName: 'علی اکبری',
        nationalId: '0010000008',
        email: null,
        emailPromptDismissed: false,
        role: UserRole.STUDENT,
        departmentId: null,
        isActive: false,
      });
      mockPrisma.refreshToken.findMany.mockResolvedValue([
        { id: 'sid-1', userId: 'stu-1', tokenHash: 'hash-1', expiresAt },
      ]);
      mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.toggleStatus('stu-1', {
        id: 'admin-1',
        nationalId: '0010000001',
        email: 'admin@nit.ac.ir',
        fullName: 'ادمین',
        role: SharedUserRole.ADMIN,
        departmentId: null,
      });

      expect(result.isActive).toBe(false);
      expect(mockAuthCache.invalidateUserSessionState).toHaveBeenCalledWith('stu-1');
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'stu-1', revokedAt: null },
        }),
      );
      expect(mockAuthCache.revokeRefreshTokensBatch).toHaveBeenCalledWith(
        [{ id: 'sid-1', userId: 'stu-1', tokenHash: 'hash-1', expiresAt }],
        expect.any(Date),
      );
    });

    it('invalidates user session cache when updating email or dismissing email prompt', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'stu-1',
        fullName: 'علی اکبری',
        nationalId: '0010000008',
        email: null,
        emailPromptDismissed: false,
        role: UserRole.STUDENT,
        departmentId: null,
        isActive: true,
      });
      mockPrisma.user.findFirst.mockResolvedValue(null);
      mockPrisma.user.update.mockResolvedValue({
        id: 'stu-1',
        fullName: 'علی اکبری',
        nationalId: '0010000008',
        email: 'new@nit.ac.ir',
        emailPromptDismissed: true,
        role: UserRole.STUDENT,
        departmentId: null,
        isActive: true,
      });

      await service.updateOwnEmail('stu-1', 'new@nit.ac.ir');
      await service.dismissEmailPrompt('stu-1');

      expect(mockAuthCache.invalidateUserSessionState).toHaveBeenCalledTimes(2);
      expect(mockAuthCache.invalidateUserSessionState).toHaveBeenCalledWith('stu-1');
    });
  });
});
