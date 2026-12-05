import { TicketStatus, UserRole } from '@nit-help/shared';
import {
  TicketForbiddenError,
  TicketValidationError,
} from './ticket.errors';
import { TicketPolicy } from './ticket.policy';

describe('TicketPolicy (Pure Domain Rules)', () => {
  it('allows requester to view own ticket and denies other requesters', () => {
    const ticket = {
      requesterId: 'stu-1',
      assignedToId: null,
      department: { id: 'dept-1' },
    };

    expect(() =>
      TicketPolicy.assertCanViewTicket(ticket, {
        id: 'stu-1',
        role: UserRole.STUDENT,
        departmentId: null,
      }),
    ).not.toThrow();

    expect(() =>
      TicketPolicy.assertCanViewTicket(ticket, {
        id: 'stu-2',
        role: UserRole.STUDENT,
        departmentId: null,
      }),
    ).toThrow(TicketForbiddenError);
  });

  it('allows responsible specialist to view unassigned ticket and denies non-responsible or other-owner tickets', () => {
    const unassignedTicket = {
      requesterId: 'stu-1',
      assignedToId: null,
      department: { id: 'dept-it' },
    };

    expect(() =>
      TicketPolicy.assertCanViewTicket(
        unassignedTicket,
        { id: 'spec-1', role: UserRole.SPECIALIST, departmentId: 'dept-it' },
        true,
      ),
    ).not.toThrow();

    expect(() =>
      TicketPolicy.assertCanViewTicket(
        unassignedTicket,
        { id: 'spec-other', role: UserRole.SPECIALIST, departmentId: 'dept-it' },
        false,
      ),
    ).toThrow(TicketForbiddenError);

    const claimedByOther = {
      requesterId: 'stu-1',
      assignedToId: 'spec-1',
      department: { id: 'dept-it' },
    };

    expect(() =>
      TicketPolicy.assertCanViewTicket(
        claimedByOther,
        { id: 'spec-2', role: UserRole.SPECIALIST, departmentId: 'dept-it' },
        true,
      ),
    ).toThrow(TicketForbiddenError);
  });

  it('allows requesters only to close or reopen tickets', () => {
    const ticket = {
      requesterId: 'stu-1',
      assignedToId: null,
      department: { id: 'dept-1' },
    };

    expect(() =>
      TicketPolicy.assertCanUpdateStatus(
        ticket,
        { id: 'stu-1', role: UserRole.STUDENT, departmentId: null },
        TicketStatus.CLOSED,
      ),
    ).not.toThrow();

    expect(() =>
      TicketPolicy.assertCanUpdateStatus(
        ticket,
        { id: 'stu-1', role: UserRole.STUDENT, departmentId: null },
        TicketStatus.RESOLVED,
      ),
    ).toThrow(TicketForbiddenError);
  });

  it('forces isInternal=false for requester and blocks unrelated specialist from posting internal notes', () => {
    const result = TicketPolicy.resolveMessageCreation(
      { requesterId: 'stu-1', assignedToId: null, department: { id: 'dept-1' } },
      { id: 'stu-1', role: UserRole.STUDENT, departmentId: null },
      true,
    );
    expect(result.isInternal).toBe(false);
    expect(result.isRequester).toBe(true);

    expect(() =>
      TicketPolicy.resolveMessageCreation(
        { requesterId: 'stu-1', assignedToId: 'spec-1', department: { id: 'dept-1' } },
        { id: 'spec-2', role: UserRole.SPECIALIST, departmentId: 'dept-1' },
        true,
        true,
      ),
    ).toThrow(TicketForbiddenError);
  });

  it('enforces claim & reassignment authorization', () => {
    expect(() =>
      TicketPolicy.assertCanClaimTicket(
        { assignedToId: null, department: { id: 'dept-1' } },
        { id: 'spec-1', role: UserRole.SPECIALIST, departmentId: 'dept-1' },
        false,
      ),
    ).toThrow(TicketForbiddenError);

    expect(() =>
      TicketPolicy.assertCanReassignTicket(
        { assignedToId: 'spec-1', department: { id: 'dept-1' } },
        { id: 'spec-2', role: UserRole.SPECIALIST, departmentId: 'dept-1' },
        true,
      ),
    ).toThrow(TicketForbiddenError);
  });

  it('validates feedback preconditions in domain', () => {
    expect(() =>
      TicketPolicy.assertCanSubmitFeedback(
        {
          requesterId: 'stu-1',
          status: TicketStatus.IN_PROGRESS,
          feedback: null,
        },
        { id: 'stu-1' },
      ),
    ).toThrow(TicketValidationError);
  });

  it('generates sequential ticket numbers from latest sequence', () => {
    expect(TicketPolicy.nextTicketNumber(null, 'NIT-20261125-')).toBe(
      'NIT-20261125-1001',
    );
    expect(
      TicketPolicy.nextTicketNumber('NIT-20261125-1004', 'NIT-20261125-'),
    ).toBe('NIT-20261125-1005');
  });
});
