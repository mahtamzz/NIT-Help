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

  describe('BOLA / IDOR Domain Policy Safeguards', () => {
    const managerNoDept = {
      id: 'mgr-null',
      role: UserRole.MANAGER,
      departmentId: null,
    };
    const managerDept1 = {
      id: 'mgr-1',
      role: UserRole.MANAGER,
      departmentId: 'dept-1',
    };
    const ticketDept2 = {
      requesterId: 'stu-1',
      assignedToId: null,
      department: { id: 'dept-2' },
    };

    it('denies manager with null departmentId across view, claim, status, reassign, message, assign, and objection review', () => {
      expect(() =>
        TicketPolicy.assertCanViewTicket(ticketDept2, managerNoDept),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanClaimTicket(ticketDept2, managerNoDept, false),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanUpdateStatus(
          ticketDept2,
          managerNoDept,
          TicketStatus.IN_PROGRESS,
        ),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanReassignTicket(ticketDept2, managerNoDept),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.resolveMessageCreation(ticketDept2, managerNoDept, true),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanDirectAssignSpecialist(ticketDept2, managerNoDept),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanReviewObjection(ticketDept2, managerNoDept),
      ).toThrow(TicketForbiddenError);
    });

    it('denies manager of department 1 from accessing or mutating department 2 ticket', () => {
      expect(() =>
        TicketPolicy.assertCanViewTicket(ticketDept2, managerDept1),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanDirectAssignSpecialist(ticketDept2, managerDept1),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanReviewObjection(ticketDept2, managerDept1),
      ).toThrow(TicketForbiddenError);
    });

    it('restricts specialist/manager acting as requester on unrelated department ticket to requester-only permissions', () => {
      const staffRequester = {
        id: 'spec-dept1',
        role: UserRole.SPECIALIST,
        departmentId: 'dept-1',
      };
      const ownTicketOtherDept = {
        requesterId: 'spec-dept1',
        assignedToId: 'spec-dept2',
        department: { id: 'dept-2' },
      };

      expect(() =>
        TicketPolicy.assertCanViewTicket(ownTicketOtherDept, staffRequester),
      ).not.toThrow();

      expect(() =>
        TicketPolicy.assertCanUpdateStatus(
          ownTicketOtherDept,
          staffRequester,
          TicketStatus.CLOSED,
        ),
      ).not.toThrow();

      expect(() =>
        TicketPolicy.assertCanUpdateStatus(
          ownTicketOtherDept,
          staffRequester,
          TicketStatus.RESOLVED,
        ),
      ).toThrow(TicketForbiddenError);

      const messageAuth = TicketPolicy.resolveMessageCreation(
        ownTicketOtherDept,
        staffRequester,
        true,
        false,
      );
      expect(messageAuth).toEqual({
        isRequester: true,
        isInternal: false,
        isStaff: false,
      });
    });

    it('restricts direct specialist assignment to Admin or department Manager', () => {
      const specialist = {
        id: 'spec-1',
        role: UserRole.SPECIALIST,
        departmentId: 'dept-1',
      };
      const ticketDept1 = {
        requesterId: 'stu-1',
        assignedToId: 'spec-1',
        department: { id: 'dept-1' },
      };

      expect(() =>
        TicketPolicy.assertCanDirectAssignSpecialist(ticketDept1, specialist),
      ).toThrow(TicketForbiddenError);
      expect(() =>
        TicketPolicy.assertCanDirectAssignSpecialist(ticketDept1, managerDept1),
      ).not.toThrow();
    });
  });
});
