import { Injectable } from '@nestjs/common';
import {
  ObjectionStatus,
  TicketHistoryAction,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '@nit-help/shared';
import {
  TicketHistoryAction as PrismaTicketHistoryAction,
  TicketPriority as PrismaTicketPriority,
  TicketStatus as PrismaTicketStatus,
} from '.prisma/core-client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  TicketListFilter,
  TicketRepositoryPort,
} from '../../application/ports/ticket-repository.port';
import { TicketConflictError } from '../../domain/ticket.errors';
import {
  DepartmentSummaryEntity,
  ServiceSummaryEntity,
  TicketEntity,
  TicketFeedbackEntity,
  TicketListRow,
  TicketMessageEntity,
  TicketObjectionEntity,
  TicketWithRelations,
} from '../../domain/ticket.types';

@Injectable()
export class PrismaTicketRepository implements TicketRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  private toTicketEntity(row: any): TicketEntity {
    return {
      id: row.id,
      ticketNumber: row.ticketNumber,
      subject: row.subject,
      description: row.description,
      requesterId: row.requesterId,
      serviceId: row.serviceId,
      assignedToId: row.assignedToId,
      status: row.status as TicketStatus,
      priority: row.priority as TicketPriority,
      resolvedAt: row.resolvedAt ?? null,
      closedAt: row.closedAt ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private toTicketWithRelations(row: any): TicketWithRelations {
    const department: DepartmentSummaryEntity = row.service?.department || {
      id: row.service?.departmentId || '',
      name: '',
      code: '',
      managerId: null,
    };

    const responsibleSpecialistIds: string[] = Array.isArray(row.service?.specialists)
      ? row.service.specialists
          .filter((s: any) => s.isActive && s.user?.isActive !== false)
          .map((s: any) => s.userId)
      : [];

    const firstObjection = Array.isArray(row.objections)
      ? row.objections[0] ?? null
      : row.objection ?? null;

    return {
      ...this.toTicketEntity(row),
      service: row.service
        ? {
            id: row.service.id,
            name: row.service.name,
            departmentId: row.service.departmentId,
            category: row.service.category ?? null,
          }
        : { id: row.serviceId, name: '', departmentId: '' },
      department,
      responsibleSpecialistIds,
      feedback: row.feedback ?? null,
      objection: firstObjection
        ? {
            ...firstObjection,
            status: firstObjection.status as ObjectionStatus,
          }
        : null,
      history: Array.isArray(row.history)
        ? row.history.map((h: any) => ({
            ...h,
            action: h.action as TicketHistoryAction,
            oldValue: (h.oldValue as Record<string, any> | null) ?? null,
            newValue: (h.newValue as Record<string, any> | null) ?? null,
          }))
        : undefined,
    };
  }

  async findActiveServiceWithDepartment(
    serviceId: string,
  ): Promise<ServiceSummaryEntity | null> {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      include: {
        department: true,
        specialists: {
          where: { isActive: true, user: { isActive: true } },
          select: { userId: true },
        },
      },
    });
    if (!service) return null;
    return {
      id: service.id,
      name: service.name,
      departmentId: service.departmentId,
      defaultPriority: service.defaultPriority as TicketPriority,
      isActive: service.isActive,
      department: service.department,
      activeSpecialistIds: service.specialists.map((s) => s.userId),
    };
  }

  async isServiceSpecialist(serviceId: string, userId: string): Promise<boolean> {
    const match = await this.prisma.serviceSpecialist.findFirst({
      where: {
        serviceId,
        userId,
        isActive: true,
        user: { isActive: true },
      },
      select: { userId: true },
    });
    return Boolean(match);
  }

  async findLatestTicketNumberByPrefix(datePrefix: string): Promise<string | null> {
    const latest = await this.prisma.ticket.findFirst({
      where: { ticketNumber: { startsWith: datePrefix } },
      orderBy: { ticketNumber: 'desc' },
      select: { ticketNumber: true },
    });
    return latest?.ticketNumber ?? null;
  }

  async createTicketWithInitialActivity(input: {
    ticketNumber: string;
    subject: string;
    description: string;
    requesterId: string;
    serviceId: string;
    departmentId: string;
    priority: TicketPriority;
    initialHistoryNote: string;
  }): Promise<TicketWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.ticket.create({
        data: {
          ticketNumber: input.ticketNumber,
          subject: input.subject,
          description: input.description,
          requesterId: input.requesterId,
          serviceId: input.serviceId,
          assignedToId: null,
          status: PrismaTicketStatus.NEW,
          priority: input.priority as unknown as PrismaTicketPriority,
        },
        include: {
          service: {
            include: {
              department: true,
              specialists: {
                where: { isActive: true, user: { isActive: true } },
                select: { userId: true, isActive: true, user: { select: { isActive: true } } },
              },
            },
          },
        },
      });

      await tx.ticketMessage.create({
        data: {
          ticketId: created.id,
          authorId: input.requesterId,
          content: input.description,
          isInternal: false,
        },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: created.id,
          actorId: input.requesterId,
          action: PrismaTicketHistoryAction.CREATED,
          newValue: {
            status: TicketStatus.NEW,
            serviceId: input.serviceId,
            departmentId: input.departmentId,
          },
          note: input.initialHistoryNote,
        },
      });

      return this.toTicketWithRelations(created);
    });
  }

  async findTickets(filter: TicketListFilter): Promise<{
    total: number;
    items: TicketListRow[];
  }> {
    const skip = (filter.page - 1) * filter.limit;
    const andConditions: any[] = [];

    if (
      filter.scopeRole === UserRole.STUDENT ||
      filter.scopeRole === UserRole.FACULTY
    ) {
      andConditions.push({ requesterId: filter.scopeUserId });
    } else if (filter.scopeRole === UserRole.SPECIALIST) {
      const unassignedInboxFilter = {
        assignedToId: null,
        service: {
          specialists: {
            some: {
              userId: filter.scopeUserId,
              isActive: true,
              user: { isActive: true },
            },
          },
        },
      };

      if (filter.inboxMode === 'unassigned') {
        andConditions.push(unassignedInboxFilter);
      } else if (filter.inboxMode === 'mine') {
        andConditions.push({ assignedToId: filter.scopeUserId });
      } else {
        andConditions.push({
          OR: [
            { assignedToId: filter.scopeUserId },
            unassignedInboxFilter,
          ],
        });
      }
    } else if (filter.scopeRole === UserRole.MANAGER) {
      if (!filter.scopeDepartmentId) {
        return { total: 0, items: [] };
      }
      andConditions.push({
        service: { departmentId: filter.scopeDepartmentId },
      });
    }

    if (filter.search) {
      const q = filter.search.trim();
      andConditions.push({
        OR: [
          { ticketNumber: { contains: q, mode: 'insensitive' } },
          { subject: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      });
    }

    if (filter.status) andConditions.push({ status: filter.status });
    if (filter.priority) andConditions.push({ priority: filter.priority });
    if (filter.serviceId) andConditions.push({ serviceId: filter.serviceId });
    if (filter.departmentId) {
      andConditions.push({ service: { departmentId: filter.departmentId } });
    }
    if (filter.assignedToId) {
      andConditions.push({
        assignedToId:
          filter.assignedToId === 'unassigned' ? null : filter.assignedToId,
      });
    }
    if (filter.requesterId) andConditions.push({ requesterId: filter.requesterId });

    const ALLOWED_SORT_FIELDS = new Set([
      'createdAt',
      'updatedAt',
      'ticketNumber',
      'priority',
      'status',
    ]);
    const safeSortBy = ALLOWED_SORT_FIELDS.has(filter.sortBy)
      ? filter.sortBy
      : 'createdAt';
    const safeSortOrder = filter.sortOrder === 'asc' ? 'asc' : 'desc';

    const where = andConditions.length > 0 ? { AND: andConditions } : {};
    const orderBy: any = { [safeSortBy]: safeSortOrder };

    const [total, tickets] = await Promise.all([
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.findMany({
        where,
        skip,
        take: filter.limit,
        orderBy,
        include: {
          service: {
            select: {
              id: true,
              name: true,
              departmentId: true,
              department: {
                select: { id: true, name: true, code: true, managerId: true },
              },
            },
          },
          feedback: { select: { rating: true } },
          objections: { select: { status: true } },
          _count: { select: { messages: true } },
        },
      }),
    ]);

    return {
      total,
      items: tickets.map((t) => ({
        ...this.toTicketEntity(t),
        service: t.service,
        feedback: t.feedback,
        objection: t.objections?.[0]
          ? { status: t.objections[0].status as ObjectionStatus }
          : null,
        messagesCount: t._count.messages,
      })),
    };
  }

  async findTicketDetailsById(
    id: string,
    includeInternalMessages: boolean,
  ): Promise<{
    ticket: TicketWithRelations;
    messages: TicketMessageEntity[];
    internalMessageIds: string[];
  } | null> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id },
      include: {
        service: {
          include: {
            category: true,
            department: true,
            specialists: {
              where: { isActive: true, user: { isActive: true } },
              select: { userId: true, isActive: true, user: { select: { isActive: true } } },
            },
          },
        },
        feedback: true,
        objections: true,
        history: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!ticket) {
      return null;
    }

    const messageWhere: any = { ticketId: id };
    if (!includeInternalMessages) {
      messageWhere.isInternal = false;
    }

    const messages = await this.prisma.ticketMessage.findMany({
      where: messageWhere,
      orderBy: { createdAt: 'asc' },
    });

    let internalMessageIds: string[] = [];
    if (!includeInternalMessages) {
      const internalRows = await this.prisma.ticketMessage.findMany({
        where: { ticketId: id, isInternal: true },
        select: { id: true },
      });
      internalMessageIds = internalRows.map((m) => m.id);
    }

    return {
      ticket: this.toTicketWithRelations(ticket),
      messages,
      internalMessageIds,
    };
  }

  async findTicketForMutation(id: string): Promise<TicketWithRelations | null> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id },
      include: {
        service: {
          include: {
            department: true,
            specialists: {
              where: { isActive: true, user: { isActive: true } },
              select: { userId: true, isActive: true, user: { select: { isActive: true } } },
            },
          },
        },
        feedback: true,
        objections: true,
      },
    });
    return ticket ? this.toTicketWithRelations(ticket) : null;
  }

  async claimTicketWithHistory(input: {
    ticketId: string;
    actorId: string;
    oldStatus: TicketStatus;
    newStatus: TicketStatus;
    note: string;
  }): Promise<TicketEntity> {
    return this.prisma.$transaction(async (tx) => {
      const claimResult = await tx.ticket.updateMany({
        where: {
          id: input.ticketId,
          assignedToId: null,
        },
        data: {
          assignedToId: input.actorId,
          status: input.newStatus as unknown as PrismaTicketStatus,
        },
      });

      if (claimResult.count === 0) {
        throw new TicketConflictError(
          'این تیکت هم‌زمان توسط کارشناس دیگری بر عهده گرفته شده است',
        );
      }

      const updated = await tx.ticket.findUniqueOrThrow({
        where: { id: input.ticketId },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.actorId,
          action: PrismaTicketHistoryAction.STATUS_CHANGED,
          oldValue: {
            status: input.oldStatus,
            assignedToId: null,
          },
          newValue: {
            status: input.newStatus,
            assignedToId: input.actorId,
          },
          note: input.note,
        },
      });

      return this.toTicketEntity(updated);
    });
  }

  async updateStatusWithHistory(input: {
    ticketId: string;
    actorId: string;
    oldStatus: TicketStatus;
    newStatus: TicketStatus;
    historyAction: TicketHistoryAction;
    claimIfUnassignedForUserId?: string;
    resolvedAt?: Date;
    closedAt?: Date;
    note: string;
  }): Promise<TicketEntity> {
    return this.prisma.$transaction(async (tx) => {
      if (input.claimIfUnassignedForUserId) {
        const claimResult = await tx.ticket.updateMany({
          where: {
            id: input.ticketId,
            OR: [
              { assignedToId: null },
              { assignedToId: input.claimIfUnassignedForUserId },
            ],
          },
          data: {
            assignedToId: input.claimIfUnassignedForUserId,
          },
        });
        if (claimResult.count === 0) {
          throw new TicketConflictError(
            'این تیکت هم‌زمان توسط کارشناس دیگری بر عهده گرفته شده است',
          );
        }
      }

      const data: any = { status: input.newStatus };
      if (input.resolvedAt) data.resolvedAt = input.resolvedAt;
      if (input.closedAt) data.closedAt = input.closedAt;

      const updated = await tx.ticket.update({
        where: { id: input.ticketId },
        data,
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.actorId,
          action: input.historyAction as unknown as PrismaTicketHistoryAction,
          oldValue: { status: input.oldStatus },
          newValue: { status: input.newStatus },
          note: input.note,
        },
      });

      return this.toTicketEntity(updated);
    });
  }

  async findDepartmentById(id: string): Promise<DepartmentSummaryEntity | null> {
    return this.prisma.department.findUnique({
      where: { id },
      select: { id: true, name: true, code: true, managerId: true },
    });
  }

  async reassignTicketServiceWithHistory(input: {
    ticketId: string;
    actorId: string;
    oldServiceId: string;
    oldServiceName: string;
    newServiceId: string;
    newServiceName: string;
    oldDepartmentId: string;
    oldDepartmentName: string;
    newDepartmentId: string;
    newDepartmentName: string;
    oldStatus: TicketStatus;
    newStatus: TicketStatus;
    note: string;
  }): Promise<TicketEntity> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id: input.ticketId },
        data: {
          serviceId: input.newServiceId,
          assignedToId: null,
          status: input.newStatus as unknown as PrismaTicketStatus,
        },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.actorId,
          action: PrismaTicketHistoryAction.SERVICE_CHANGED,
          oldValue: {
            serviceId: input.oldServiceId,
            serviceName: input.oldServiceName,
          },
          newValue: {
            serviceId: input.newServiceId,
            serviceName: input.newServiceName,
          },
          note: input.note,
        },
      });

      if (input.oldDepartmentId !== input.newDepartmentId) {
        await tx.ticketHistory.create({
          data: {
            ticketId: input.ticketId,
            actorId: input.actorId,
            action: PrismaTicketHistoryAction.DEPARTMENT_CHANGED,
            oldValue: {
              departmentId: input.oldDepartmentId,
              departmentName: input.oldDepartmentName,
            },
            newValue: {
              departmentId: input.newDepartmentId,
              departmentName: input.newDepartmentName,
            },
            note: input.note,
          },
        });
      }

      if (input.oldStatus !== input.newStatus) {
        await tx.ticketHistory.create({
          data: {
            ticketId: input.ticketId,
            actorId: input.actorId,
            action: PrismaTicketHistoryAction.STATUS_CHANGED,
            oldValue: { status: input.oldStatus },
            newValue: { status: input.newStatus },
            note: input.note,
          },
        });
      }

      return this.toTicketEntity(updated);
    });
  }

  async assignTicketWithHistory(input: {
    ticketId: string;
    actorId: string;
    assignedToId: string | null;
    oldStatus: TicketStatus;
    newStatus: TicketStatus;
    oldAssigneeId: string | null;
    oldAssigneeName: string;
    newAssigneeName: string;
    note: string;
  }): Promise<TicketEntity> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.ticket.update({
        where: { id: input.ticketId },
        data: {
          assignedToId: input.assignedToId,
          status: input.newStatus as unknown as PrismaTicketStatus,
        },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.actorId,
          action: PrismaTicketHistoryAction.STATUS_CHANGED,
          oldValue: {
            status: input.oldStatus,
            assignedToId: input.oldAssigneeId,
            assignedToName: input.oldAssigneeName,
          },
          newValue: {
            status: input.newStatus,
            assignedToId: input.assignedToId,
            assignedToName: input.newAssigneeName,
          },
          note: input.note,
        },
      });

      return this.toTicketEntity(updated);
    });
  }

  async addMessageWithOptionalTransition(input: {
    ticketId: string;
    authorId: string;
    content: string;
    isInternal: boolean;
    claimIfUnassignedForUserId?: string;
    transitionToInProgressFrom?: TicketStatus;
    transitionNote?: string;
  }): Promise<{
    message: TicketMessageEntity;
    updatedTicket: TicketWithRelations | null;
    claimedByAuthor: boolean;
  }> {
    return this.prisma.$transaction(async (tx) => {
      let claimedByAuthor = false;
      let updatedTicket: TicketWithRelations | null = null;

      if (input.claimIfUnassignedForUserId) {
        const current = await tx.ticket.findUniqueOrThrow({
          where: { id: input.ticketId },
          select: { assignedToId: true, status: true },
        });

        if (current.assignedToId === null) {
          const nextStatus =
            current.status === PrismaTicketStatus.NEW ||
            current.status === PrismaTicketStatus.ASSIGNED
              ? PrismaTicketStatus.IN_PROGRESS
              : current.status;

          const claimRes = await tx.ticket.updateMany({
            where: {
              id: input.ticketId,
              assignedToId: null,
            },
            data: {
              assignedToId: input.claimIfUnassignedForUserId,
              status: nextStatus,
            },
          });

          if (claimRes.count === 0) {
            throw new TicketConflictError(
              'این تیکت هم‌زمان توسط کارشناس دیگری بر عهده گرفته شد',
            );
          }

          claimedByAuthor = true;

          await tx.ticketHistory.create({
            data: {
              ticketId: input.ticketId,
              actorId: input.authorId,
              action: PrismaTicketHistoryAction.STATUS_CHANGED,
              oldValue: {
                status: current.status,
                assignedToId: null,
              },
              newValue: {
                status: nextStatus,
                assignedToId: input.claimIfUnassignedForUserId,
              },
              note: 'تیکت با ارسال اولین پاسخ به کارشناس اختصاص یافت',
            },
          });

          const loaded = await tx.ticket.findUniqueOrThrow({
            where: { id: input.ticketId },
            include: { service: { include: { department: true } } },
          });
          updatedTicket = this.toTicketWithRelations(loaded);
        } else if (current.assignedToId !== input.claimIfUnassignedForUserId) {
          throw new TicketConflictError(
            'این تیکت هم‌زمان توسط کارشناس دیگری بر عهده گرفته شد',
          );
        }
      }

      const message = await tx.ticketMessage.create({
        data: {
          ticketId: input.ticketId,
          authorId: input.authorId,
          content: input.content,
          isInternal: input.isInternal,
        },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.authorId,
          action: PrismaTicketHistoryAction.MESSAGE_ADDED,
          newValue: {
            messageId: message.id,
            isInternal: input.isInternal,
          },
          note: input.isInternal ? 'ثبت یادداشت داخلی همکاران' : 'ارسال پیام جدید',
        },
      });

      if (input.transitionToInProgressFrom) {
        const updated = await tx.ticket.update({
          where: { id: input.ticketId },
          data: { status: PrismaTicketStatus.IN_PROGRESS },
          include: { service: { include: { department: true } } },
        });
        updatedTicket = this.toTicketWithRelations(updated);

        await tx.ticketHistory.create({
          data: {
            ticketId: input.ticketId,
            actorId: input.authorId,
            action: PrismaTicketHistoryAction.STATUS_CHANGED,
            oldValue: { status: input.transitionToInProgressFrom },
            newValue: { status: PrismaTicketStatus.IN_PROGRESS },
            note: input.transitionNote,
          },
        });
      }

      return { message, updatedTicket, claimedByAuthor };
    });
  }

  async createFeedback(input: {
    ticketId: string;
    requesterId: string;
    rating: number;
    comment?: string;
  }): Promise<TicketFeedbackEntity> {
    return this.prisma.ticketFeedback.create({
      data: {
        ticketId: input.ticketId,
        requesterId: input.requesterId,
        rating: input.rating,
        comment: input.comment,
      },
    });
  }

  async createObjectionWithHistory(input: {
    ticketId: string;
    requesterId: string;
    description: string;
    historyNote: string;
  }): Promise<TicketObjectionEntity> {
    return this.prisma.$transaction(async (tx) => {
      const objection = await tx.ticketObjection.create({
        data: {
          ticketId: input.ticketId,
          requesterId: input.requesterId,
          description: input.description,
        },
      });

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.requesterId,
          action: PrismaTicketHistoryAction.STATUS_CHANGED,
          newValue: {
            objectionId: objection.id,
            objectionStatus: ObjectionStatus.PENDING,
          },
          note: input.historyNote,
        },
      });

      return {
        ...objection,
        status: objection.status as ObjectionStatus,
      };
    });
  }

  async reviewObjectionWithHistory(input: {
    ticketId: string;
    actorId: string;
    status: ObjectionStatus;
    resolutionNote: string;
    reopenTicket: boolean;
  }): Promise<{
    objection: TicketObjectionEntity;
    updatedTicket: TicketWithRelations | null;
  }> {
    return this.prisma.$transaction(async (tx) => {
      const currentTicket = await tx.ticket.findUniqueOrThrow({
        where: { id: input.ticketId },
        select: { status: true },
      });

      const objection = await tx.ticketObjection.update({
        where: { ticketId: input.ticketId },
        data: {
          status: input.status as any,
          resolutionNote: input.resolutionNote,
        },
      });

      let updatedTicket: TicketWithRelations | null = null;
      if (input.reopenTicket) {
        const updated = await tx.ticket.update({
          where: { id: input.ticketId },
          data: { status: PrismaTicketStatus.IN_PROGRESS },
          include: { service: { include: { department: true } } },
        });
        updatedTicket = this.toTicketWithRelations(updated);
      }

      await tx.ticketHistory.create({
        data: {
          ticketId: input.ticketId,
          actorId: input.actorId,
          action: input.reopenTicket
            ? PrismaTicketHistoryAction.REOPENED
            : PrismaTicketHistoryAction.STATUS_CHANGED,
          oldValue: input.reopenTicket ? { status: currentTicket.status } : undefined,
          newValue: input.reopenTicket
            ? { status: TicketStatus.IN_PROGRESS, objectionStatus: input.status }
            : { objectionStatus: input.status },
          note: input.resolutionNote,
        },
      });

      return {
        objection: {
          ...objection,
          status: objection.status as ObjectionStatus,
        },
        updatedTicket,
      };
    });
  }

  async getTicketAccessContext(ticketId: string, messageId?: string | null) {
    const ticket = await this.prisma.ticket.findUnique({
      where: { id: ticketId },
      select: {
        id: true,
        requesterId: true,
        serviceId: true,
        assignedToId: true,
        service: {
          select: {
            departmentId: true,
            specialists: {
              where: { isActive: true, user: { isActive: true } },
              select: { userId: true },
            },
          },
        },
      },
    });

    if (!ticket) {
      return { exists: false, ticketId };
    }

    let messageExists = false;
    let messageBelongsToTicket = false;
    let messageAuthorId: string | undefined;
    let messageIsInternal = false;
    if (messageId) {
      const msg = await this.prisma.ticketMessage.findUnique({
        where: { id: messageId },
        select: { ticketId: true, authorId: true, isInternal: true },
      });
      if (msg) {
        messageExists = true;
        messageBelongsToTicket = msg.ticketId === ticket.id;
        messageAuthorId = msg.authorId;
        messageIsInternal = Boolean(msg.isInternal);
      }
    }

    return {
      exists: true,
      ticketId: ticket.id,
      requesterId: ticket.requesterId,
      departmentId: ticket.service.departmentId,
      serviceId: ticket.serviceId,
      assignedToId: ticket.assignedToId,
      responsibleSpecialistIds: ticket.service.specialists.map((s) => s.userId),
      messageExists,
      messageBelongsToTicket,
      messageAuthorId,
      messageIsInternal,
    };
  }

  async exportAnalyticsSeed() {
    const [departments, tickets] = await Promise.all([
      this.prisma.department.findMany({
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
        },
      }),
      this.prisma.ticket.findMany({
        include: {
          service: {
            select: {
              departmentId: true,
              department: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return {
      departments: departments.map((d) => ({
        departmentId: d.id,
        name: d.name,
        code: d.code,
        isActive: d.isActive,
      })),
      tickets: tickets.map((t) => ({
        ticketId: t.id,
        ticketNumber: t.ticketNumber,
        departmentId: t.service.departmentId,
        departmentName: t.service.department.name,
        serviceId: t.serviceId,
        assignedToId: t.assignedToId,
        status: t.status as TicketStatus,
        priority: t.priority as TicketPriority,
        createdAt: t.createdAt.toISOString(),
        resolvedAt: t.resolvedAt?.toISOString() || null,
        closedAt: t.closedAt?.toISOString() || null,
        updatedAt: t.updatedAt.toISOString(),
      })),
    };
  }
}
