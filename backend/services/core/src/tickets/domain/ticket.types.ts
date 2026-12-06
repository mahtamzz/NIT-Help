import {
  ObjectionStatus,
  TicketHistoryAction,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '@nit-help/shared';

export interface TicketEntity {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  requesterId: string;
  serviceId: string;
  assignedToId: string | null;
  status: TicketStatus;
  priority: TicketPriority;
  resolvedAt: Date | null;
  closedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DepartmentSummaryEntity {
  id: string;
  name: string;
  code: string;
  managerId: string | null;
  isActive?: boolean;
}

export interface ServiceSummaryEntity {
  id: string;
  name: string;
  departmentId: string;
  defaultPriority: TicketPriority;
  isActive: boolean;
  department: DepartmentSummaryEntity;
  activeSpecialistIds: string[];
}

export interface TicketMessageEntity {
  id: string;
  ticketId: string;
  authorId: string;
  content: string;
  isInternal: boolean;
  createdAt: Date;
}

export interface TicketHistoryEntity {
  id: string;
  ticketId: string;
  actorId: string;
  action: TicketHistoryAction;
  oldValue: Record<string, any> | null;
  newValue: Record<string, any> | null;
  note: string | null;
  createdAt: Date;
}

export interface TicketFeedbackEntity {
  id: string;
  ticketId: string;
  requesterId: string;
  rating: number;
  comment: string | null;
  createdAt: Date;
}

export interface TicketObjectionEntity {
  id: string;
  ticketId: string;
  requesterId: string;
  description: string;
  status: ObjectionStatus;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TicketWithRelations extends TicketEntity {
  service: {
    id: string;
    name: string;
    departmentId: string;
    category?: { id: string; name: string } | null;
  };
  department: DepartmentSummaryEntity;
  responsibleSpecialistIds?: string[];
  feedback?: TicketFeedbackEntity | null;
  objection?: TicketObjectionEntity | null;
  history?: TicketHistoryEntity[];
}

export interface TicketListRow extends TicketEntity {
  service: {
    id: string;
    name: string;
    departmentId: string;
    department: DepartmentSummaryEntity;
  };
  feedback: { rating: number } | null;
  objection: { status: ObjectionStatus } | null;
  messagesCount: number;
}

export interface TicketAttachmentRecord {
  id: string;
  ticketId: string;
  messageId: string | null;
  uploadedById: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  size: number;
}

export interface TicketActorContext {
  id: string;
  nationalId?: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  departmentId: string | null;
  departmentName?: string | null;
}

export interface DirectoryUserRecord {
  id: string;
  fullName: string;
  nationalId?: string | null;
  email: string | null;
  role: UserRole;
  departmentId: string | null;
  isActive: boolean;
}
