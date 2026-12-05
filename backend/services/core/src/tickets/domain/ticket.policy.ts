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
    const isStaff = this.isStaffRole(user.role);

    if (!isStaff && !isRequester) {
      throw new TicketForbiddenError('شما دسترسی مشاهده این تیکت را ندارید');
    }

    if (user.role === UserRole.SPECIALIST) {
      const canAccessAsAssigned = ticket.assignedToId === user.id;
      const canAccessInUnassignedInbox =
        ticket.assignedToId === null && isResponsibleForService;

      if (!canAccessAsAssigned && !canAccessInUnassignedInbox && !isRequester) {
        throw new TicketForbiddenError(
          'شما دسترسی مشاهده این تیکت را ندارید',
        );
      }
    }

    if (user.role === UserRole.MANAGER) {
      if (user.departmentId && ticket.department.id !== user.departmentId && !isRequester) {
        throw new TicketForbiddenError('شما دسترسی به تیکت‌های این دپارتمان را ندارید');
      }
    }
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
      user.departmentId &&
      ticket.department.id !== user.departmentId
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
    const isStaff = this.isStaffRole(user.role);
    const isRequester = ticket.requesterId === user.id;

    if (!isStaff && !isRequester) {
      throw new TicketForbiddenError('شما دسترسی تغییر وضعیت این تیکت را ندارید');
    }

    if (!isStaff && isRequester) {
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

    if (user.role === UserRole.SPECIALIST) {
      const ownsTicket = ticket.assignedToId === user.id;
      const canHandleUnassigned =
        ticket.assignedToId === null && isResponsibleForService;
      if (!ownsTicket && !canHandleUnassigned) {
        throw new TicketForbiddenError(
          'این تیکت به شما تخصیص نیافته است یا در حیطه مسئولیت شما نیست',
        );
      }
    }

    if (
      user.role === UserRole.MANAGER &&
      user.departmentId &&
      ticket.department.id !== user.departmentId
    ) {
      throw new TicketForbiddenError('شما دسترسی مدیریت تیکت‌های این دپارتمان را ندارید');
    }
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

    if (user.role === UserRole.SPECIALIST) {
      const ownsTicket = ticket.assignedToId === user.id;
      const canHandleUnassigned =
        ticket.assignedToId === null && isResponsibleForService;
      if (!ownsTicket && !canHandleUnassigned) {
        throw new TicketForbiddenError(
          'فقط کارشناس مسئول یا کارشناس خدمت مربوطه امکان ارجاع تیکت را دارد',
        );
      }
    }

    if (
      user.role === UserRole.MANAGER &&
      user.departmentId &&
      ticket.department.id !== user.departmentId
    ) {
      throw new TicketForbiddenError('شما دسترسی ارجاع تیکت‌های این دپارتمان را ندارید');
    }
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
    const isStaff = this.isStaffRole(user.role);

    if (!isRequester && !isStaff) {
      throw new TicketForbiddenError('شما دسترسی ارسال پیام در این تیکت را ندارید');
    }

    if (user.role === UserRole.SPECIALIST) {
      const ownsTicket = ticket.assignedToId === user.id;
      const canRespondUnassigned =
        ticket.assignedToId === null && isResponsibleForService;

      if (!ownsTicket && !canRespondUnassigned) {
        if (isRequester) {
          return { isRequester: true, isStaff: false, isInternal: false };
        }
        throw new TicketForbiddenError(
          'این تیکت توسط کارشناس دیگری در حال پیگیری است یا در حیطه مسئولیت شما نیست',
        );
      }
    }

    if (
      user.role === UserRole.MANAGER &&
      user.departmentId &&
      ticket.department.id !== user.departmentId
    ) {
      if (isRequester) {
        return { isRequester: true, isStaff: false, isInternal: false };
      }
      throw new TicketForbiddenError('شما دسترسی ارسال پیام در تیکت‌های این دپارتمان را ندارید');
    }

    // Requesters can never create internal staff notes
    const isInternal = isStaff ? (requestedInternal ?? false) : false;
    return { isRequester, isStaff, isInternal };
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

    if (user.role === UserRole.SPECIALIST) {
      const ownsTicket = ticket.assignedToId === user.id;
      const canHandleUnassigned =
        ticket.assignedToId === null && isResponsibleForService;
      if (!ownsTicket && !canHandleUnassigned) {
        throw new TicketForbiddenError('شما مجوز بررسی اعتراض این تیکت را ندارید');
      }
    }

    if (
      user.role === UserRole.MANAGER &&
      user.departmentId &&
      ticket.department.id !== user.departmentId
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
