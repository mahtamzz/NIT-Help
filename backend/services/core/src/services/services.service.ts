import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  EVENT_PATTERNS,
  EventBusService,
} from '@nit-help/microservice-common';
import { TicketPriority, UserRole } from '.prisma/core-client';
import { UserDirectoryService } from '../clients/user-directory.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
    private readonly userDirectory: UserDirectoryService,
  ) { }

  private canViewSpecialistsForService(
    actor: AuthenticatedUser | undefined,
    departmentId: string,
  ): boolean {
    if (!actor) return false;
    if (actor.role === UserRole.ADMIN) return true;
    if (actor.role === UserRole.MANAGER && actor.departmentId === departmentId) {
      return true;
    }
    return false;
  }

  private formatSpecialists(specialists: any[] = []) {
    return specialists
      .filter((s) => s.isActive && s.user)
      .map((s) => ({
        userId: s.userId,
        fullName: s.user.fullName,
        email: s.user.email ?? null,
        role: s.user.role,
        isActive: s.user.isActive,
      }));
  }

  private async validateCategoryAndDepartment(
    categoryId?: string,
    departmentId?: string,
  ) {
    if (categoryId) {
      const cat = await this.prisma.serviceCategory.findUnique({
        where: { id: categoryId },
        select: { id: true, isActive: true },
      });
      if (!cat) {
        throw new BadRequestException('دسته‌بندی انتخاب شده یافت نشد');
      }
    }

    if (departmentId) {
      const dept = await this.prisma.department.findUnique({
        where: { id: departmentId },
        select: { id: true, isActive: true },
      });
      if (!dept || !dept.isActive) {
        throw new BadRequestException('دپارتمان انتخاب شده معتبر یا فعال نیست');
      }
    }
  }

  private async validateSpecialistIds(specialistIds: string[]): Promise<string[]> {
    const uniqueIds = Array.from(new Set((specialistIds || []).filter(Boolean)));
    if (uniqueIds.length === 0) {
      return [];
    }

    const userMap = await this.userDirectory.resolveUsersByIds(uniqueIds);
    for (const id of uniqueIds) {
      const user = userMap.get(id);
      if (!user || !user.isActive) {
        throw new BadRequestException('یکی از کارشناسان انتخاب شده معتبر یا فعال نیست');
      }
      if (user.role !== UserRole.SPECIALIST && user.role !== UserRole.MANAGER) {
        throw new BadRequestException('مسئول خدمت فقط می‌تواند از بین کارشناسان یا مدیران باشد');
      }
    }

    return uniqueIds;
  }

  async getCategories(onlyActive = true, actor?: AuthenticatedUser) {
    const effectiveOnlyActive = actor?.role === UserRole.ADMIN ? onlyActive : true;
    const categories = await this.prisma.serviceCategory.findMany({
      where: effectiveOnlyActive ? { isActive: true } : undefined,
      include: {
        services: {
          where: effectiveOnlyActive ? { isActive: true } : undefined,
          include: {
            department: {
              select: { id: true, name: true, code: true },
            },
            specialists: {
              where: { isActive: true, user: { isActive: true } },
              include: {
                user: {
                  select: { id: true, fullName: true, email: true, role: true, isActive: true },
                },
              },
            },
          },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { displayOrder: 'asc' },
    });

    return categories.map((c) => ({
      ...c,
      services: c.services.map((s) => {
        const { specialists, ...rest } = s;
        return this.canViewSpecialistsForService(actor, s.departmentId)
          ? { ...rest, specialists: this.formatSpecialists(specialists) }
          : rest;
      }),
    }));
  }

  async getServices(
    params?: {
      categoryId?: string;
      departmentId?: string;
      onlyActive?: boolean;
    },
    actor?: AuthenticatedUser,
  ) {
    const effectiveOnlyActive =
      actor?.role === UserRole.ADMIN ? params?.onlyActive !== false : true;
    const where: any = {};
    if (effectiveOnlyActive) {
      where.isActive = true;
    }
    if (params?.categoryId) {
      where.categoryId = params.categoryId;
    }
    if (params?.departmentId) {
      where.departmentId = params.departmentId;
    }

    const services = await this.prisma.service.findMany({
      where,
      include: {
        category: true,
        department: {
          select: { id: true, name: true, code: true },
        },
        specialists: {
          where: { isActive: true, user: { isActive: true } },
          include: {
            user: {
              select: { id: true, fullName: true, email: true, role: true, isActive: true },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    return services.map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      categoryId: s.categoryId,
      categoryName: s.category?.name,
      departmentId: s.departmentId,
      departmentName: s.department?.name,
      defaultPriority: s.defaultPriority,
      targetResolutionHours: s.targetResolutionHours,
      isActive: s.isActive,
      ...(this.canViewSpecialistsForService(actor, s.departmentId)
        ? { specialists: this.formatSpecialists(s.specialists) }
        : {}),
    }));
  }

  async getServiceById(id: string, actor?: AuthenticatedUser) {
    const service = await this.prisma.service.findUnique({
      where: { id },
      include: {
        category: true,
        department: true,
        specialists: {
          where: { isActive: true, user: { isActive: true } },
          include: {
            user: {
              select: { id: true, fullName: true, email: true, role: true, isActive: true },
            },
          },
        },
      },
    });

    if (!service || (!service.isActive && actor?.role !== UserRole.ADMIN)) {
      throw new NotFoundException('خدمت مورد نظر یافت نشد');
    }

    const { specialists, ...rest } = service;
    return this.canViewSpecialistsForService(actor, service.departmentId)
      ? { ...rest, specialists: this.formatSpecialists(specialists) }
      : rest;
  }

  async getServiceSpecialists(id: string, actor?: AuthenticatedUser) {
    const service = await this.prisma.service.findUnique({
      where: { id },
      include: {
        specialists: {
          where: { isActive: true, user: { isActive: true } },
          include: {
            user: {
              select: { id: true, fullName: true, email: true, role: true, isActive: true },
            },
          },
        },
      },
    });

    if (!service) {
      throw new NotFoundException('خدمت مورد نظر یافت نشد');
    }

    if (actor?.role === UserRole.MANAGER) {
      if (!actor.departmentId || service.departmentId !== actor.departmentId) {
        throw new ForbiddenException('شما دسترسی مشاهده کارشناسان خدمات سایر دپارتمان‌ها را ندارید');
      }
    }

    return this.formatSpecialists(service.specialists);
  }

  async createCategory(
    data: { name: string; description?: string; icon?: string; displayOrder?: number },
    actor?: AuthenticatedUser,
  ) {
    if (!data?.name?.trim()) {
      throw new BadRequestException('نام دسته‌بندی الزامی است');
    }

    const created = await this.prisma.serviceCategory.create({
      data: {
        name: data.name.trim(),
        description: data.description?.trim(),
        icon: data.icon || 'Folder',
        displayOrder: data.displayOrder ?? 0,
        isActive: true,
      },
    });

    await this.eventBus.publish(EVENT_PATTERNS.SERVICE_CATEGORY_CREATED, {
      category: created,
      actor,
    });

    return created;
  }

  async updateCategory(
    id: string,
    data: { name?: string; description?: string; icon?: string; displayOrder?: number; isActive?: boolean },
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.serviceCategory.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('دسته‌بندی مورد نظر یافت نشد');
    }

    const updated = await this.prisma.serviceCategory.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.description !== undefined && { description: data.description?.trim() ?? null }),
        ...(data.icon !== undefined && { icon: data.icon }),
        ...(data.displayOrder !== undefined && { displayOrder: Number(data.displayOrder) }),
        ...(data.isActive !== undefined && { isActive: Boolean(data.isActive) }),
      },
    });

    await this.eventBus.publish(EVENT_PATTERNS.SERVICE_CATEGORY_UPDATED, {
      category: updated,
      actor,
    });

    return updated;
  }

  async createService(
    data: {
      name: string;
      description?: string;
      categoryId: string;
      departmentId: string;
      defaultPriority?: TicketPriority;
      targetResolutionHours?: number;
      isActive?: boolean;
      specialistIds?: string[];
    },
    actor?: AuthenticatedUser,
  ) {
    if (!data?.name?.trim() || !data?.categoryId || !data?.departmentId) {
      throw new BadRequestException('نام، دسته‌بندی و دپارتمان خدمت الزامی است');
    }

    await this.validateCategoryAndDepartment(data.categoryId, data.departmentId);

    const targetIsActive = data.isActive !== false;
    const validSpecialistIds = await this.validateSpecialistIds(data.specialistIds || []);

    if (targetIsActive && validSpecialistIds.length === 0) {
      throw new BadRequestException(
        'هر خدمت فعال باید حداقل یک کارشناس مسئول فعال داشته باشد',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const service = await tx.service.create({
        data: {
          name: data.name.trim(),
          description: data.description?.trim(),
          categoryId: data.categoryId,
          departmentId: data.departmentId,
          defaultPriority: data.defaultPriority || TicketPriority.NORMAL,
          targetResolutionHours: data.targetResolutionHours || 48,
          isActive: targetIsActive,
        },
      });

      if (validSpecialistIds.length > 0) {
        await tx.serviceSpecialist.createMany({
          data: validSpecialistIds.map((userId) => ({
            serviceId: service.id,
            userId,
            isActive: true,
          })),
        });
      }

      return tx.service.findUniqueOrThrow({
        where: { id: service.id },
        include: {
          specialists: {
            where: { isActive: true, user: { isActive: true } },
            include: {
              user: {
                select: { id: true, fullName: true, email: true, role: true, isActive: true },
              },
            },
          },
        },
      });
    });

    await this.eventBus.publish(EVENT_PATTERNS.SERVICE_CREATED, {
      service: created,
      actor,
    });

    return {
      ...created,
      specialists: this.formatSpecialists(created.specialists),
    };
  }

  async updateService(
    id: string,
    data: {
      name?: string;
      description?: string;
      categoryId?: string;
      departmentId?: string;
      defaultPriority?: TicketPriority;
      targetResolutionHours?: number;
      isActive?: boolean;
      specialistIds?: string[];
    },
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.service.findUnique({
      where: { id },
      include: {
        specialists: {
          where: { isActive: true, user: { isActive: true } },
          select: { userId: true },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('خدمت مورد نظر یافت نشد');
    }

    await this.validateCategoryAndDepartment(data.categoryId, data.departmentId);

    const targetIsActive = data.isActive ?? existing.isActive;
    const validSpecialistIds =
      data.specialistIds !== undefined
        ? await this.validateSpecialistIds(data.specialistIds)
        : undefined;

    if (targetIsActive) {
      const resultingActiveCount =
        validSpecialistIds !== undefined
          ? validSpecialistIds.length
          : existing.specialists.length;

      if (resultingActiveCount === 0) {
        throw new BadRequestException(
          'هر خدمت فعال باید حداقل یک کارشناس مسئول فعال داشته باشد',
        );
      }
    }

    const whitelistedUpdate: any = {};
    if (data.name !== undefined) whitelistedUpdate.name = data.name.trim();
    if (data.description !== undefined) whitelistedUpdate.description = data.description?.trim() ?? null;
    if (data.categoryId !== undefined) whitelistedUpdate.categoryId = data.categoryId;
    if (data.departmentId !== undefined) whitelistedUpdate.departmentId = data.departmentId;
    if (data.defaultPriority !== undefined) whitelistedUpdate.defaultPriority = data.defaultPriority;
    if (data.targetResolutionHours !== undefined) {
      whitelistedUpdate.targetResolutionHours = Number(data.targetResolutionHours);
    }
    if (data.isActive !== undefined) whitelistedUpdate.isActive = Boolean(data.isActive);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (validSpecialistIds !== undefined) {
        await tx.serviceSpecialist.updateMany({
          where: {
            serviceId: id,
            userId: { notIn: validSpecialistIds },
            isActive: true,
          },
          data: { isActive: false },
        });

        for (const userId of validSpecialistIds) {
          await tx.serviceSpecialist.upsert({
            where: { serviceId_userId: { serviceId: id, userId } },
            update: { isActive: true },
            create: { serviceId: id, userId, isActive: true },
          });
        }
      }

      return tx.service.update({
        where: { id },
        data: whitelistedUpdate,
        include: {
          specialists: {
            where: { isActive: true, user: { isActive: true } },
            include: {
              user: {
                select: { id: true, fullName: true, email: true, role: true, isActive: true },
              },
            },
          },
        },
      });
    });

    await this.eventBus.publish(EVENT_PATTERNS.SERVICE_UPDATED, {
      service: updated,
      actor,
    });

    return {
      ...updated,
      specialists: this.formatSpecialists(updated.specialists),
    };
  }

  async updateServiceSpecialists(
    id: string,
    specialistIds: string[],
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.prisma.service.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('خدمت مورد نظر یافت نشد');
    }

    if (actor?.role === UserRole.MANAGER) {
      if (!actor.departmentId || existing.departmentId !== actor.departmentId) {
        throw new ForbiddenException('شما دسترسی مدیریت کارشناسان خدمات سایر دپارتمان‌ها را ندارید');
      }
    }

    return this.updateService(id, { specialistIds }, actor);
  }
}
