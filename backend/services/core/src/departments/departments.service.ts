import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  EVENT_PATTERNS,
  EventBusService,
} from '@nit-help/microservice-common';
import { TicketStatus, UserRole } from '.prisma/core-client';
import { UserDirectoryService } from '../clients/user-directory.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly userDirectory: UserDirectoryService,
    private readonly eventBus: EventBusService,
  ) {}

  async findAll(actor?: AuthenticatedUser) {
    const isAdmin = actor?.role === UserRole.ADMIN;
    const isManager = actor?.role === UserRole.MANAGER;

    const [departments, openTickets] = await Promise.all([
      this.prisma.department.findMany({
        where: isAdmin || isManager ? undefined : { isActive: true },
        include: {
          _count: {
            select: {
              services: true,
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      isAdmin || isManager
        ? this.prisma.ticket.findMany({
            where: {
              status: {
                in: [
                  TicketStatus.NEW,
                  TicketStatus.ASSIGNED,
                  TicketStatus.IN_PROGRESS,
                  TicketStatus.WAITING_FOR_REQUESTER,
                ],
              },
              ...(isManager && actor?.departmentId
                ? { service: { departmentId: actor.departmentId } }
                : isManager
                ? { id: '__none__' }
                : {}),
            },
            select: {
              service: {
                select: { departmentId: true },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const openTicketsCountMap = new Map<string, number>();
    for (const t of openTickets) {
      const deptId = t.service?.departmentId;
      if (deptId) {
        openTicketsCountMap.set(deptId, (openTicketsCountMap.get(deptId) || 0) + 1);
      }
    }

    if (!isAdmin && !isManager) {
      return departments.map((d) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        description: d.description,
        isActive: d.isActive,
        servicesCount: d._count.services,
      }));
    }

    const memberCounts = await Promise.all(
      departments.map(async (d) => {
        if (!isAdmin && d.id !== actor?.departmentId) {
          return [d.id, undefined] as const;
        }
        const members = await this.userDirectory.getDepartmentMembers(d.id);
        return [d.id, members.length] as const;
      }),
    );
    const membersCountMap = new Map(memberCounts);

    return departments.map((d) => {
      const canSeeDeptMetrics = isAdmin || (isManager && actor?.departmentId === d.id);
      return {
        id: d.id,
        name: d.name,
        code: d.code,
        description: d.description,
        isActive: d.isActive,
        membersCount: canSeeDeptMetrics ? (membersCountMap.get(d.id) ?? 0) : undefined,
        servicesCount: d._count.services,
        openTicketsCount: canSeeDeptMetrics ? (openTicketsCountMap.get(d.id) ?? 0) : undefined,
      };
    });
  }

  async findOne(id: string, actor?: AuthenticatedUser) {
    if (actor?.role === UserRole.MANAGER) {
      if (!actor.departmentId || actor.departmentId !== id) {
        throw new ForbiddenException('شما دسترسی مشاهده جزئیات سایر دپارتمان‌ها را ندارید');
      }
    }

    const department = await this.prisma.department.findUnique({
      where: { id },
      include: {
        services: {
          where: { isActive: true },
        },
      },
    });

    if (!department) {
      throw new NotFoundException('واحد مورد نظر یافت نشد');
    }

    const members = await this.userDirectory.getDepartmentMembers(department.id);

    return {
      ...department,
      members,
    };
  }

  async findByIdForRpc(id: string) {
    return this.prisma.department.findUnique({
      where: { id },
      select: { id: true, name: true, code: true, isActive: true },
    });
  }

  async create(
    data: { name: string; code: string; description?: string },
    actor?: AuthenticatedUser,
  ) {
    if (!data?.name?.trim() || !data?.code?.trim()) {
      throw new BadRequestException('نام و کد دپارتمان الزامی است');
    }

    const normalizedCode = data.code.toUpperCase().trim();
    const existing = await this.prisma.department.findUnique({
      where: { code: normalizedCode },
    });

    if (existing) {
      throw new ConflictException('کد واحد تکراری است');
    }

    const created = await this.prisma.department.create({
      data: {
        name: data.name.trim(),
        code: normalizedCode,
        description: data.description?.trim(),
        isActive: true,
      },
    });

    await this.eventBus.publish(EVENT_PATTERNS.DEPARTMENT_CREATED, {
      id: created.id,
      name: created.name,
      code: created.code,
      isActive: created.isActive,
      actorId: actor?.id,
      actor,
    });

    return created;
  }

  async update(
    id: string,
    data: { name?: string; description?: string; isActive?: boolean },
    actor?: AuthenticatedUser,
  ) {
    await this.findOne(id, actor);

    const updated = await this.prisma.department.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name.trim() }),
        ...(data.description !== undefined && { description: data.description?.trim() ?? null }),
        ...(data.isActive !== undefined && { isActive: Boolean(data.isActive) }),
      },
    });

    await this.eventBus.publish(EVENT_PATTERNS.DEPARTMENT_UPDATED, {
      id: updated.id,
      name: updated.name,
      code: updated.code,
      isActive: updated.isActive,
      actorId: actor?.id,
      actor,
    });

    return updated;
  }
}
