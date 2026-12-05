import { EVENT_PATTERNS } from '@nit-help/microservice-common';
import { TicketStatus, UserRole } from '@nit-help/shared';
import {
  TicketConflictError,
  TicketNotFoundError,
} from '../../domain/ticket.errors';
import { TicketPolicy } from '../../domain/ticket.policy';
import { TicketActorContext } from '../../domain/ticket.types';
import { TicketEventPublisherPort } from '../ports/ticket-event-publisher.port';
import { TicketRepositoryPort } from '../ports/ticket-repository.port';
import { toTicketEventSnapshot } from '../ticket-snapshot.mapper';

export class ClaimTicketUseCase {
  constructor(
    private readonly ticketRepository: TicketRepositoryPort,
    private readonly eventPublisher: TicketEventPublisherPort,
  ) {}

  async execute(ticketId: string, user: TicketActorContext, note?: string) {
    const ticket = await this.ticketRepository.findTicketForMutation(ticketId);
    if (!ticket) {
      throw new TicketNotFoundError('تیکت مورد نظر یافت نشد');
    }

    const isResponsibleForService =
      user.role === UserRole.SPECIALIST
        ? await this.ticketRepository.isServiceSpecialist(ticket.serviceId, user.id)
        : false;

    TicketPolicy.assertCanClaimTicket(ticket, user, isResponsibleForService);

    if (ticket.assignedToId) {
      throw new TicketConflictError(
        'این تیکت پیش‌تر توسط کارشناس دیگری بر عهده گرفته شده است',
      );
    }

    const oldStatus = ticket.status;
    const newStatus =
      oldStatus === TicketStatus.NEW ? TicketStatus.ASSIGNED : oldStatus;

    const updated = await this.ticketRepository.claimTicketWithHistory({
      ticketId,
      actorId: user.id,
      oldStatus,
      newStatus,
      note: note?.trim() || `تیکت توسط ${user.fullName} بر عهده گرفته شد`,
    });

    await this.eventPublisher.publish(EVENT_PATTERNS.TICKET_ASSIGNED, {
      ticket: toTicketEventSnapshot(
        updated,
        ticket.service.name,
        ticket.department,
      ),
      oldAssigneeId: null,
      oldAssigneeName: 'بدون تخصیص',
      newAssigneeId: user.id,
      newAssigneeName: user.fullName,
      note: note?.trim(),
      actor: user,
    });

    return updated;
  }
}
