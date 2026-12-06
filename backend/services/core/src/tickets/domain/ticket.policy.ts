import { TicketStatus, UserRole } from '@nit-help/shared';
import {
  TicketForbiddenError,
  TicketValidationError,
} from './ticket.errors';
import {
  DepartmentSummaryEntity,
  TicketActorContext,
  TicketAttachmentRecord,
  TicketWithRelations,
} from './ticket.types';

export class TicketPolicy {
  static isStaffRole(role: UserRole | string): boolean {
    return (
      role === UserRole.SPECIALIST ||
      role === UserRole.MANAGER ||
      role === UserRole.ADMIN
    );
  }

  private static canManagerAccessDepartment(
    user: Pick<TicketActorContext, 'role' | 'departmentId'>,
    departmentId: string,
  ): boolean {
    return (
      user.role === UserRole.MANAGER &&
      Boolean(user.departmentId) &&
      user.departmentId === departmentId
    );
  }

  static assertCanViewTicket(
    ticket: {
      requesterId: string;
      assignedToId: string | null;
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'id' | 'role' | 'departmentId'>,
    isResponsibleForService = false,
  ): void {
    const isRequester = ticket.requesterId === user.id;
    if (isRequester) {
      return;
    }

    if (user.role === UserRole.ADMIN) {
      return;
    }

    if (user.role === UserRole.SPECIALIST) {
      const canAccessAsAssigned = ticket.assignedToId === user.id;
      const canAccessInUnassignedInbox =
        ticket.assignedToId === null && isResponsibleForService;

      if (!canAccessAsAssigned && !canAccessInUnassignedInbox) {
        throw new TicketForbiddenError('شما دسترسی مشاهده این تیکت را ندارید');
      }
      return;
    }

    if (user.role === UserRole.MANAGER) {
      if (!this.canManagerAccessDepartment(user, ticket.department.id)) {
        throw new TicketForbiddenError('شما دسترسی به تیکت‌های این دپارتمان را ندارید');
      }
      return;
    }

    throw new TicketForbiddenError('شما دسترسی مشاهده این تیکت را ندارید');
  }

  static assertCanClaimTicket(
    ticket: {
      assignedToId: string | null;
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'id' | 'role' | 'departmentId'>,
    isResponsibleForService: boolean,
  ): void {
    if (!this.isStaffRole(user.role)) {
      throw new TicketForbiddenError('فقط کارشناسان و مدیران امکان پذیرش تیکت را دارند');
    }

    if (user.role === UserRole.SPECIALIST && !isResponsibleForService) {
      throw new TicketForbiddenError(
        'شما به عنوان کارشناس مسئول این خدمت تعریف نشده‌اید',
      );
    }

    if (
      user.role === UserRole.MANAGER &&
      !this.canManagerAccessDepartment(user, ticket.department.id)
    ) {
      throw new TicketForbiddenError('شما دسترسی پذیرش تیکت‌های این دپارتمان را ندارید');
    }
  }

  static assertCanUpdateStatus(
    ticket: {
      requesterId: string;
      assignedToId: string | null;
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'id' | 'role' | 'departmentId'>,
    newStatus: TicketStatus,
    isResponsibleForService = false,
  ): void {
    const isRequester = ticket.requesterId === user.id;
    const isAdmin = user.role === UserRole.ADMIN;
    const isAuthorizedManager = this.canManagerAccessDepartment(
      user,
      ticket.department.id,
    );
    const isAuthorizedSpecialist =
      user.role === UserRole.SPECIALIST &&
      (ticket.assignedToId === user.id ||
        (ticket.assignedToId === null && isResponsibleForService));

    if (isAdmin || isAuthorizedManager || isAuthorizedSpecialist) {
      return;
    }

    if (isRequester) {
      if (
        newStatus !== TicketStatus.CLOSED &&
        newStatus !== TicketStatus.IN_PROGRESS
      ) {
        throw new TicketForbiddenError(
          'درخواست‌کننده فقط امکان بستن یا بازگشایی مجدد تیکت را دارد',
        );
      }
      return;
    }

    throw new TicketForbiddenError('شما دسترسی تغییر وضعیت این تیکت را ندارید');
  }

  static assertCanReassignTicket(
    ticket: {
      assignedToId: string | null;
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'id' | 'role' | 'departmentId'>,
    isResponsibleForService = false,
  ): void {
    if (!this.isStaffRole(user.role)) {
      throw new TicketForbiddenError('شما مجوز ارجاع یا تغییر خدمت تیکت را ندارید');
    }

    if (user.role === UserRole.ADMIN) {
      return;
    }

    if (user.role === UserRole.SPECIALIST) {
      const ownsTicket = ticket.assignedToId === user.id;
      const canHandleUnassigned =
        ticket.assignedToId === null && isResponsibleForService;
      if (!ownsTicket && !canHandleUnassigned) {
        throw new TicketForbiddenError(
          'فقط کارشناس مسئول یا کارشناس خدمت مربوطه امکان ارجاع تیکت را دارد',
        );
      }
      return;
    }

    if (
      user.role === UserRole.MANAGER &&
      !this.canManagerAccessDepartment(user, ticket.department.id)
    ) {
      throw new TicketForbiddenError('شما دسترسی ارجاع تیکت‌های این دپارتمان را ندارید');
    }
  }

  static assertCanDirectAssignSpecialist(
    ticket: {
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'role' | 'departmentId'>,
  ): void {
    if (user.role === UserRole.ADMIN) {
      return;
    }
    if (
      user.role === UserRole.MANAGER &&
      this.canManagerAccessDepartment(user, ticket.department.id)
    ) {
      return;
    }
    throw new TicketForbiddenError(
      'فقط مدیر واحد یا مدیر ارشد امکان تخصیص مستقیم کارشناس را دارد',
    );
  }

  static resolveMessageCreation(
    ticket: {
      requesterId: string;
      assignedToId: string | null;
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'id' | 'role' | 'departmentId'>,
    requestedInternal?: boolean,
    isResponsibleForService = false,
  ): { isRequester: boolean; isStaff: boolean; isInternal: boolean } {
    const isRequester = ticket.requesterId === user.id;
    const isAdmin = user.role === UserRole.ADMIN;
    const isAuthorizedManager = this.canManagerAccessDepartment(
      user,
      ticket.department.id,
    );
    const isAuthorizedSpecialist =
      user.role === UserRole.SPECIALIST &&
      (ticket.assignedToId === user.id ||
        (ticket.assignedToId === null && isResponsibleForService));

    const canActAsStaff = isAdmin || isAuthorizedManager || isAuthorizedSpecialist;

    if (!canActAsStaff && !isRequester) {
      throw new TicketForbiddenError(
        'شما دسترسی ارسال پیام در این تیکت را ندارید',
      );
    }

    // Requesters (or staff acting on their own unrelated ticket) cannot create internal notes
    const isInternal = canActAsStaff ? (requestedInternal ?? false) : false;
    return { isRequester, isStaff: canActAsStaff, isInternal };
  }

  static assertCanSubmitFeedback(
    ticket: Pick<TicketWithRelations, 'requesterId' | 'status' | 'feedback'>,
    user: Pick<TicketActorContext, 'id'>,
  ): void {
    if (ticket.requesterId !== user.id) {
      throw new TicketForbiddenError(
        'فقط درخواست‌کننده تیکت می‌تواند نظرسنجی را تکمیل کند',
      );
    }

    if (
      ticket.status !== TicketStatus.RESOLVED &&
      ticket.status !== TicketStatus.CLOSED
    ) {
      throw new TicketValidationError(
        'نظرسنجی تنها پس از حل یا بسته شدن تیکت امکان‌پذیر است',
      );
    }

    if (ticket.feedback) {
      throw new TicketValidationError('نظر شما قبلاً برای این تیکت ثبت شده است');
    }
  }

  static assertCanSubmitObjection(
    ticket: Pick<TicketWithRelations, 'requesterId' | 'status' | 'objection'>,
    user: Pick<TicketActorContext, 'id'>,
  ): void {
    if (ticket.requesterId !== user.id) {
      throw new TicketForbiddenError('تنها درخواست‌کننده تیکت امکان ثبت اعتراض را دارد');
    }

    if (
      ticket.status !== TicketStatus.RESOLVED &&
      ticket.status !== TicketStatus.CLOSED
    ) {
      throw new TicketValidationError(
        'اعتراض فقط پس از پاسخ نهایی یا حل تیکت قابل ثبت است',
      );
    }

    if (ticket.objection) {
      throw new TicketValidationError('برای این تیکت قبلاً اعتراض ثبت شده است');
    }
  }

  static assertCanReviewObjection(
    ticket: {
      assignedToId: string | null;
      department: Pick<DepartmentSummaryEntity, 'id'>;
    },
    user: Pick<TicketActorContext, 'id' | 'role' | 'departmentId'>,
    isResponsibleForService = false,
  ): void {
    if (!this.isStaffRole(user.role)) {
      throw new TicketForbiddenError('شما مجوز بررسی اعتراض را ندارید');
    }

    if (user.role === UserRole.ADMIN) {
      return;
    }

    if (user.role === UserRole.SPECIALIST) {
      const ownsTicket = ticket.assignedToId === user.id;
      const canHandleUnassigned =
        ticket.assignedToId === null && isResponsibleForService;
      if (!ownsTicket && !canHandleUnassigned) {
        throw new TicketForbiddenError('شما مجوز بررسی اعتراض این تیکت را ندارید');
      }
      return;
    }

    if (
      user.role === UserRole.MANAGER &&
      !this.canManagerAccessDepartment(user, ticket.department.id)
    ) {
      throw new TicketForbiddenError('شما مجوز بررسی اعتراض تیکت‌های این دپارتمان را ندارید');
    }
  }

  static filterVisibleAttachments(
    attachments: TicketAttachmentRecord[],
    isStaff: boolean,
    internalMessageIds: Set<string>,
  ): TicketAttachmentRecord[] {
    if (isStaff) {
      return attachments;
    }
    return attachments.filter(
      (a) => !a.messageId || !internalMessageIds.has(a.messageId),
    );
  }

  static formatDatePrefix(now = new Date()): string {
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `NIT-${year}${month}${day}-`;
  }

  static nextTicketNumber(
    latestTicketNumber: string | null,
    datePrefix: string,
  ): string {
    if (!latestTicketNumber || !latestTicketNumber.startsWith(datePrefix)) {
      return `${datePrefix}1001`;
    }
    const lastSeq = Number(latestTicketNumber.slice(datePrefix.length));
    const nextSeq = Number.isFinite(lastSeq) && lastSeq >= 1001 ? lastSeq + 1 : 1001;
    return `${datePrefix}${nextSeq}`;
  }

  static clampRating(rating: number): number {
    return Math.max(1, Math.min(5, rating));
  }
}
