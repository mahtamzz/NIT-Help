import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NotificationType } from '../../node_modules/.prisma/ops-client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

describe('NotificationsService (Email Dispatch)', () => {
  let service: NotificationsService;

  const mockPrisma = {
    notification: {
      create: jest.fn(),
      findMany: jest.fn(),
    },
    userAnalytics: {
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<NotificationsService>(NotificationsService);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('dispatches email notification when recipient has a registered email', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    mockPrisma.notification.create.mockResolvedValue({ id: 'n-1' });
    mockPrisma.userAnalytics.findUnique.mockResolvedValue({
      email: 'student@example.com',
    });

    await service.createNotification({
      recipientId: 'stu-1',
      ticketId: 't-1',
      type: NotificationType.STATUS_CHANGED,
      title: 'تغییر وضعیت تیکت',
      message: 'تیکت شما حل شد.',
    });

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Sent email to student@example.com'),
    );
  });

  it('skips email dispatch when student has no email registered', async () => {
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    mockPrisma.notification.create.mockResolvedValue({ id: 'n-2' });
    mockPrisma.userAnalytics.findUnique.mockResolvedValue({
      email: null,
    });

    await service.createNotification({
      recipientId: 'stu-1',
      ticketId: 't-1',
      type: NotificationType.STATUS_CHANGED,
      title: 'تغییر وضعیت تیکت',
      message: 'تیکت شما در حال بررسی است.',
    });

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Skipped email for User stu-1'),
    );
  });

  it('scopes getUserNotifications strictly to the current user and clamps limit', async () => {
    const createdAt = new Date();
    mockPrisma.notification.findMany.mockResolvedValue([
      {
        id: 'n-own',
        recipientId: 'stu-1',
        ticketId: 't-1',
        type: NotificationType.STATUS_CHANGED,
        title: 'به‌روزرسانی تیکت',
        message: 'وضعیت تغییر کرد.',
        createdAt,
      },
    ]);

    const res = await service.getUserNotifications('stu-1', 500);

    expect(mockPrisma.notification.findMany).toHaveBeenCalledWith({
      where: { recipientId: 'stu-1' },
      take: 100,
      orderBy: { createdAt: 'desc' },
    });
    expect(res).toEqual([
      {
        id: 'n-own',
        recipientId: 'stu-1',
        ticketId: 't-1',
        type: NotificationType.STATUS_CHANGED,
        title: 'به‌روزرسانی تیکت',
        message: 'وضعیت تغییر کرد.',
        createdAt: createdAt.toISOString(),
      },
    ]);
  });
});
