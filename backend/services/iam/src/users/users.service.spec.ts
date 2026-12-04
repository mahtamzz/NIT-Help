import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { EVENT_PATTERNS, EventBusService } from '@nit-help/microservice-common';
import { UserRole } from '../../node_modules/.prisma/iam-client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService (IAM Microservice)', () => {
  let service: UsersService;

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    departmentReplica: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockEventBus = {
    publish: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EventBusService, useValue: mockEventBus },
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
      username: null,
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
      username: 'student',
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
      username: 'student',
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
});
