import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuthenticatedUser, EventBusService } from '@nit-help/microservice-common';
import { UserRole } from '@nit-help/shared';
import { UserDirectoryService } from '../clients/user-directory.service';
import { DepartmentsService } from '../departments/departments.service';
import { PrismaService } from '../prisma/prisma.service';
import { ServicesService } from './services.service';

describe('Services & Departments IDOR / Mass Assignment Protections', () => {
  let servicesService: ServicesService;
  let departmentsService: DepartmentsService;

  const mockPrisma = {
    serviceCategory: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    service: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    department: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    ticket: {
      findMany: jest.fn(),
    },
    serviceSpecialist: {
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockEventBus = {
    publish: jest.fn(),
  };

  const mockUserDirectory = {
    resolveUsersByIds: jest.fn(),
    getDepartmentMembers: jest.fn(),
    getFreshUserById: jest.fn(),
  };

  const studentActor: AuthenticatedUser = {
    id: 'stu-1',
    nationalId: '0010000008',
    email: null,
    fullName: 'دانشجو',
    role: UserRole.STUDENT,
    departmentId: null,
  };

  const managerDept1: AuthenticatedUser = {
    id: 'mgr-1',
    nationalId: '0010000002',
    email: 'mgr1@nit.ac.ir',
    fullName: 'مدیر یک',
    role: UserRole.MANAGER,
    departmentId: 'dept-1',
  };

  const adminActor: AuthenticatedUser = {
    id: 'admin-1',
    nationalId: '0010000001',
    email: 'admin@nit.ac.ir',
    fullName: 'ادمین',
    role: UserRole.ADMIN,
    departmentId: null,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ServicesService,
        DepartmentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: EventBusService, useValue: mockEventBus },
        { provide: UserDirectoryService, useValue: mockUserDirectory },
      ],
    }).compile();

    servicesService = module.get<ServicesService>(ServicesService);
    departmentsService = module.get<DepartmentsService>(DepartmentsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('strips specialists from service listings for students and unrelated department managers', async () => {
    mockPrisma.service.findMany.mockResolvedValue([
      {
        id: 'srv-2',
        name: 'خوابگاه',
        description: 'desc',
        categoryId: 'cat-1',
        category: { name: 'رفاهی' },
        departmentId: 'dept-2',
        department: { name: 'دانشجویی' },
        defaultPriority: 'NORMAL',
        targetResolutionHours: 48,
        isActive: true,
        specialists: [
          {
            isActive: true,
            userId: 'spec-2',
            user: {
              id: 'spec-2',
              fullName: 'کارشناس ۲',
              email: 's2@nit.ac.ir',
              role: 'SPECIALIST',
              isActive: true,
            },
          },
        ],
      },
    ]);

    const studentResult = await servicesService.getServices({}, studentActor);
    expect(studentResult[0]).not.toHaveProperty('specialists');

    const crossDeptManagerResult = await servicesService.getServices(
      { onlyActive: false },
      managerDept1,
    );
    expect(mockPrisma.service.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ isActive: true }),
      }),
    );
    expect(crossDeptManagerResult[0]).not.toHaveProperty('specialists');
  });

  it('blocks Manager from viewing specialists of a service outside their department', async () => {
    mockPrisma.service.findUnique.mockResolvedValue({
      id: 'srv-2',
      departmentId: 'dept-2',
      specialists: [],
    });

    await expect(
      servicesService.getServiceSpecialists('srv-2', managerDept1),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      servicesService.getServiceSpecialists('srv-2', {
        ...managerDept1,
        departmentId: null,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('ignores mass-assigned fields when updating service categories', async () => {
    mockPrisma.serviceCategory.findUnique.mockResolvedValue({
      id: 'cat-1',
      name: 'قدیمی',
    });
    mockPrisma.serviceCategory.update.mockResolvedValue({
      id: 'cat-1',
      name: 'جدید',
    });

    await servicesService.updateCategory(
      'cat-1',
      {
        name: 'جدید',
        id: 'tampered-id',
        createdAt: '2020-01-01',
      } as any,
      adminActor,
    );

    expect(mockPrisma.serviceCategory.update).toHaveBeenCalledWith({
      where: { id: 'cat-1' },
      data: { name: 'جدید' },
    });
  });

  it('strips internal metrics from DepartmentsService.findAll for students and blocks cross-dept findOne for managers', async () => {
    mockPrisma.department.findMany.mockResolvedValue([
      {
        id: 'dept-1',
        name: 'فاوا',
        code: 'IT',
        description: 'فناوری اطلاعات',
        managerId: 'mgr-1',
        isActive: true,
        _count: { services: 3 },
      },
    ]);

    const res = await departmentsService.findAll(studentActor);
    expect(res).toEqual([
      {
        id: 'dept-1',
        name: 'فاوا',
        code: 'IT',
        description: 'فناوری اطلاعات',
        isActive: true,
        servicesCount: 3,
      },
    ]);

    await expect(
      departmentsService.findOne('dept-2', managerDept1),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      departmentsService.findOne('dept-2', {
        ...managerDept1,
        departmentId: null,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
