import {
  NotificationType,
  ObjectionStatus,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '@nit-help/shared';

export interface AuthenticatedUser {
  id: string;
  nationalId?: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  departmentName?: string | null;
  emailPromptDismissed?: boolean;
}

export function encodeUserContext(user: AuthenticatedUser): string {
  return Buffer.from(JSON.stringify(user), 'utf8').toString('base64url');
}

export function decodeUserContext(raw: string): AuthenticatedUser | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (
      !parsed?.id ||
      typeof parsed.id !== 'string' ||
      !parsed?.role ||
      !Object.values(UserRole).includes(parsed.role)
    ) {
      return null;
    }
    return {
      id: parsed.id,
      nationalId: typeof parsed.nationalId === 'string' ? parsed.nationalId : undefined,
      email: typeof parsed.email === 'string' ? parsed.email : null,
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      role: parsed.role as UserRole,
      departmentId: typeof parsed.departmentId === 'string' ? parsed.departmentId : null,
      departmentName: typeof parsed.departmentName === 'string' ? parsed.departmentName : null,
      emailPromptDismissed: Boolean(parsed.emailPromptDismissed),
    };
  } catch {
    return null;
  }
}

export interface DomainEvent<T = Record<string, any>> {
  eventId: string;
  eventType: string;
  occurredAt: string;
  payload: T;
}

export interface TicketAccessContextRequest {
  ticketId: string;
  messageId?: string | null;
}

export interface TicketAccessContextResponse {
  exists: boolean;
  ticketId: string;
  requesterId?: string;
  departmentId?: string;
  serviceId?: string;
  assignedToId?: string | null;
  responsibleSpecialistIds?: string[];
  messageExists?: boolean;
  messageBelongsToTicket?: boolean;
  messageAuthorId?: string;
  messageIsInternal?: boolean;
}

export interface UserSyncPayload {
  id: string;
  fullName: string;
  nationalId?: string;
  email: string | null;
  role: UserRole;
  departmentId: string | null;
  departmentName?: string | null;
  isActive: boolean;
  actorId?: string;
}

export interface DepartmentSyncPayload {
  id: string;
  name: string;
  code: string;
  managerId: string | null;
  isActive: boolean;
  actorId?: string;
}

export interface TicketEventSnapshot {
  id: string;
  ticketNumber: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  requesterId: string;
  serviceId: string;
  serviceName: string;
  departmentId: string;
  departmentName: string;
  departmentManagerId: string | null;
  assignedToId: string | null;
  responsibleSpecialistIds?: string[];
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
}

export interface TicketCreatedEventPayload {
  ticket: TicketEventSnapshot;
  actor: AuthenticatedUser;
}

export interface TicketStatusChangedEventPayload {
  ticket: TicketEventSnapshot;
  oldStatus: TicketStatus;
  newStatus: TicketStatus;
  note?: string;
  actor: AuthenticatedUser;
}

export interface TicketAssignedEventPayload {
  ticket: TicketEventSnapshot;
  oldAssigneeId: string | null;
  oldAssigneeName: string;
  newAssigneeId: string | null;
  newAssigneeName: string;
  serviceChanged?: boolean;
  oldServiceId?: string;
  newServiceId?: string;
  oldDepartmentId?: string;
  newDepartmentId?: string;
  responsibleSpecialistIds?: string[];
  note?: string;
  actor: AuthenticatedUser;
}

export interface TicketMessageCreatedEventPayload {
  ticket: TicketEventSnapshot;
  messageId: string;
  isInternal: boolean;
  statusTransitionedFrom?: TicketStatus;
  actor: AuthenticatedUser;
}

export interface TicketFeedbackSubmittedEventPayload {
  ticketId: string;
  ticketNumber: string;
  rating: number;
  actor: AuthenticatedUser;
}

export interface TicketObjectionSubmittedEventPayload {
  ticket: TicketEventSnapshot;
  objectionId: string;
  actor: AuthenticatedUser;
}

export interface TicketObjectionReviewedEventPayload {
  ticket: TicketEventSnapshot;
  objectionStatus: ObjectionStatus;
  resolutionNote: string;
  actor: AuthenticatedUser;
}

export interface AttachmentUploadedEventPayload {
  attachmentId: string;
  ticketId: string;
  messageId: string | null;
  uploadedById: string;
  originalName: string;
  size: number;
  mimeType: string;
}

export interface NotificationCreateInput {
  recipientId: string;
  ticketId?: string;
  type: NotificationType;
  title: string;
  message: string;
}
