import { EVENT_PATTERNS } from '@nit-help/microservice-common';
import { TicketStatus, UserRole } from '@nit-help/shared';
import {
  TicketNotFoundError,
  TicketValidationError,
} from '../../domain/ticket.errors';
import { TicketPolicy } from '../../domain/ticket.policy';
import { TicketActorContext } from '../../domain/ticket.types';
import { TicketEventPublisherPort } from '../ports/ticket-event-publisher.port';
import { TicketRepositoryPort } from '../ports/ticket-repository.port';
import { UserDirectoryPort } from '../ports/user-directory.port';
import { toTicketEventSnapshot } from '../ticket-snapshot.mapper';

export class AssignTicketUseCase {
  constructor(
    private readonly ticketRepository: TicketRepositoryPort,
    private readonly userDirectory: UserDirectoryPort,
    private readonly eventPublisher: TicketEventPublisherPort,
  ) {}

  async execute(
    ticketId: string,
    user: TicketActorContext,
    command: {
      serviceId?: string;
      departmentId?: string;
      assignedToId?: string | null;
      note?: string;
    },
  ) {
    const ticket = await this.ticketRepository.findTicketForMutation(ticketId);
    if (!ticket) {
      throw new TicketNotFoundError('تیکت یافت نشد');
    }

    const isResponsibleForService =
      user.role === UserRole.SPECIALIST
        ? await this.ticketRepository.isServiceSpecialist(ticket.serviceId, user.id)
        : false;

    TicketPolicy.assertCanReassignTicket(ticket, user, isResponsibleForService);

    if (ticket.status === TicketStatus.CLOSED) {
      throw new TicketValidationError('تیکت بسته شده قابل ارجاع مجدد نیست');
    }

    const userMap = await this.userDirectory.resolveUsersByIds([ticket.assignedToId]);
    const oldAssigneeName =
      (ticket.assignedToId && userMap.get(ticket.assignedToId)?.fullName) ||
      'بدون تخصیص';

    // Service-based reassignment (clears assignedToId so new service specialists receive it)
    if (command.serviceId && command.serviceId !== ticket.serviceId) {
      const targetService =
        await this.ticketRepository.findActiveServiceWithDepartment(command.serviceId);

      if (!targetService || !targetService.isActive) {
        throw new TicketValidationError('خدمت مقصد معتبر نیست یا غیرفعال شده است');
      }

      if (
        !targetService.activeSpecialistIds ||
        targetService.activeSpecialistIds.length === 0
      ) {
        throw new TicketValidationError(
          'برای خدمت مقصد کارشناس مسئول فعالی تعریف نشده است',
        );
      }

      const newStatus = TicketStatus.NEW;
      const updated = await this.ticketRepository.reassignTicketServiceWithHistory({
        ticketId,
        actorId: user.id,
        oldServiceId: ticket.serviceId,
        oldServiceName: ticket.service.name,
        newServiceId: targetService.id,
        newServiceName: targetService.name,
        oldDepartmentId: ticket.department.id,
        oldDepartmentName: ticket.department.name,
        newDepartmentId: targetService.department.id,
        newDepartmentName: targetService.department.name,
        oldStatus: ticket.status,
        newStatus,
        note:
          command.note?.trim() ||
          `ارجاع تیکت به خدمت "${targetService.name}" (${targetService.department.name})`,
      });

      await this.eventPublisher.publish(EVENT_PATTERNS.TICKET_ASSIGNED, {
        ticket: toTicketEventSnapshot(
          updated,
          targetService.name,
          targetService.department,
          targetService.activeSpecialistIds,
        ),
        oldAssigneeId: ticket.assignedToId,
        oldAssigneeName,
        newAssigneeId: null,
        newAssigneeName: 'بدون تخصیص',
        serviceChanged: true,
        oldServiceId: ticket.serviceId,
        newServiceId: targetService.id,
        oldDepartmentId: ticket.department.id,
        newDepartmentId: targetService.department.id,
        responsibleSpecialistIds: targetService.activeSpecialistIds,
        note: command.note,
        actor: user,
      });

      return updated;
    }

    if (command.assignedToId === undefined) {
      throw new TicketValidationError('لطفاً خدمت یا کارشناس مقصد را مشخص کنید');
    }

    TicketPolicy.assertCanDirectAssignSpecialist(ticket, user);

    let assigneeUser = null;
    if (command.assignedToId) {
      assigneeUser = await this.userDirectory.getFreshUserById(
        command.assignedToId,
      );
      if (!assigneeUser || !assigneeUser.isActive) {
        throw new TicketValidationError('کارشناس انتخاب شده معتبر یا فعال نیست');
      }
      if (
        assigneeUser.role !== UserRole.SPECIALIST &&
        assigneeUser.role !== UserRole.MANAGER
      ) {
        throw new TicketValidationError('فقط کارشناس یا مدیر قابل تخصیص به تیکت است');
      }
      const isTargetResponsible = await this.ticketRepository.isServiceSpecialist(
        ticket.serviceId,
        assigneeUser.id,
      );
      if (!isTargetResponsible && assigneeUser.departmentId !== ticket.department.id) {
        throw new TicketValidationError(
          'کارشناس انتخاب‌شده عضو این دپارتمان یا مسئول این خدمت نیست',
        );
      }
    }

    const newAssigneeName = assigneeUser?.fullName || 'بدون تخصیص';
    const newStatus =
      command.assignedToId && ticket.status === TicketStatus.NEW
        ? TicketStatus.ASSIGNED
        : ticket.status;

    const updated = await this.ticketRepository.assignTicketWithHistory({
      ticketId,
      actorId: user.id,
      assignedToId: command.assignedToId,
      oldStatus: ticket.status,
      newStatus,
      oldAssigneeId: ticket.assignedToId,
      oldAssigneeName,
      newAssigneeName,
      note: command.note || `ارجاع تیکت به ${newAssigneeName}`,
    });

    await this.eventPublisher.publish(EVENT_PATTERNS.TICKET_ASSIGNED, {
      ticket: toTicketEventSnapshot(updated, ticket.service.name, ticket.department),
      oldAssigneeId: ticket.assignedToId,
      oldAssigneeName,
      newAssigneeId: command.assignedToId,
      newAssigneeName,
      note: command.note,
      actor: user,
    });

    return updated;
  }
}
