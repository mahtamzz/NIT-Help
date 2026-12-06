import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser } from '@nit-help/microservice-common';
import { UserRole } from '@nit-help/shared';
import { ProjectionSyncService } from '../events/projection-sync.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReportsService } from './reports.service';

describe('ReportsService (IDOR & Department Scoping)', () => {
  let service: ReportsService;

  const mockPrisma = {
    ticketAnalytics: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    departmentAnalytics: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    userAnalytics: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockProjectionSync = {
    syncAll: jest.fn().mockResolvedValue(undefined),
  };

  const managerDept1: AuthenticatedUser = {
    id: 'mgr-1',
    nationalId: '0010000002',
    email: 'mgr1@nit.ac.ir',
    fullName: 'مدیر فاوا',
    role: UserRole.MANAGER,
    departmentId: 'dept-1',
  };

  const managerNoDept: AuthenticatedUser = {
    ...managerDept1,
    id: 'mgr-null',
    departmentId: null,
  };

  const studentActor: AuthenticatedUser = {
    id: 'stu-1',
    nationalId: '0010000008',
    email: null,
    fullName: 'دانشجو',
    role: UserRole.STUDENT,
    departmentId: null,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ProjectionSyncService, useValue: mockProjectionSync },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('denies non-manager/non-admin and managers without departmentId', async () => {
    await expect(service.getOverview(studentActor)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getOverview(managerNoDept)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getSpecialistsWorkload(managerNoDept)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('scopes overview and workload strictly to manager own departmentId even when another departmentId is requested', async () => {
    mockPrisma.departmentAnalytics.findMany.mockResolvedValue([
      { departmentId: 'dept-1', name: 'فاوا', isActive: true },
    ]);
    mockPrisma.ticketAnalytics.groupBy.mockResolvedValue([
      { departmentId: 'dept-1', _count: { _all: 5 } },
    ]);

    const overview = await service.getOverview(managerDept1, 'dept-other');

    expect(mockPrisma.departmentAnalytics.findMany).toHaveBeenCalledWith({
      where: { isActive: true, departmentId: 'dept-1' },
    });
    expect(mockPrisma.ticketAnalytics.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { departmentId: 'dept-1' },
      }),
    );
    expect(overview.ticketsByDepartment).toEqual([
      { departmentName: 'فاوا', count: 5 },
    ]);

    await service.getSpecialistsWorkload(managerDept1, 'dept-other');
    expect(mockPrisma.userAnalytics.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ departmentId: 'dept-1' }),
      }),
    );
    expect(mockPrisma.ticketAnalytics.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ departmentId: 'dept-1' }),
      }),
    );
  });
});
