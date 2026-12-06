import { EVENT_PATTERNS } from '@nit-help/microservice-common';
import {
  TicketHistoryAction,
  TicketPriority,
  TicketStatus,
  UserRole,
} from '@nit-help/shared';
import { TicketAttachmentsPort } from './application/ports/ticket-attachments.port';
import { TicketEventPublisherPort } from './application/ports/ticket-event-publisher.port';
import { TicketRepositoryPort } from './application/ports/ticket-repository.port';
import { UserDirectoryPort } from './application/ports/user-directory.port';
import { AddTicketMessageUseCase } from './application/use-cases/add-ticket-message.use-case';
import { AssignTicketUseCase } from './application/use-cases/assign-ticket.use-case';
import { ClaimTicketUseCase } from './application/use-cases/claim-ticket.use-case';
import { CreateTicketUseCase } from './application/use-cases/create-ticket.use-case';
import { GetTicketDetailUseCase } from './application/use-cases/get-ticket-detail.use-case';
import { ListTicketsUseCase } from './application/use-cases/list-tickets.use-case';
import { UpdateTicketStatusUseCase } from './application/use-cases/update-ticket-status.use-case';
import {
  TicketConflictError,
  TicketForbiddenError,
  TicketValidationError,
} from './domain/ticket.errors';
import { TicketActorContext } from './domain/ticket.types';

describe('Ticket Use Cases (Clean Architecture Application Layer)', () => {
  const mockTicketRepo: jest.Mocked<TicketRepositoryPort> = {
    findActiveServiceWithDepartment: jest.fn(),
    isServiceSpecialist: jest.fn(),
    findLatestTicketNumberByPrefix: jest.fn(),
    createTicketWithInitialActivity: jest.fn(),
    findTickets: jest.fn(),
    findTicketDetailsById: jest.fn(),
    findTicketForMutation: jest.fn(),
    claimTicketWithHistory: jest.fn(),
    updateStatusWithHistory: jest.fn(),
    findDepartmentById: jest.fn(),
    reassignTicketServiceWithHistory: jest.fn(),
    assignTicketWithHistory: jest.fn(),
    addMessageWithOptionalTransition: jest.fn(),
    createFeedback: jest.fn(),
    createObjectionWithHistory: jest.fn(),
    reviewObjectionWithHistory: jest.fn(),
    getTicketAccessContext: jest.fn(),
    exportAnalyticsSeed: jest.fn(),
  };

  const mockUserDirectory: jest.Mocked<UserDirectoryPort> = {
    resolveUsersByIds: jest.fn(),
    getFreshUserById: jest.fn(),
  };

  const mockAttachmentsPort: jest.Mocked<TicketAttachmentsPort> = {
    getTicketAttachments: jest.fn(),
    getAttachmentsCountByTickets: jest.fn(),
  };

  const mockEventPublisher: jest.Mocked<TicketEventPublisherPort> = {
    publish: jest.fn(),
  };

  const studentActor: TicketActorContext = {
    id: 'student-1',
    nationalId: '0010000008',
    email: null,
    fullName: 'علی اکبری',
    role: UserRole.STUDENT,
    departmentId: null,
  };

  const specialistActor: TicketActorContext = {
    id: 'spec-1',
    nationalId: '0010000005',
    email: 'spec@nit.ac.ir',
    fullName: 'کارشناس',
    role: UserRole.SPECIALIST,
    departmentId: 'dept-1',
  };

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('scopes ListTicketsUseCase to requesterId for Student role', async () => {
    const listUseCase = new ListTicketsUseCase(
      mockTicketRepo,
      mockUserDirectory,
      mockAttachmentsPort,
    );
    mockTicketRepo.findTickets.mockResolvedValue({ total: 0, items: [] });
    mockUserDirectory.resolveUsersByIds.mockResolvedValue(new Map());
    mockAttachmentsPort.getAttachmentsCountByTickets.mockResolvedValue({});

    await listUseCase.execute(studentActor, {});

    expect(mockTicketRepo.findTickets).toHaveBeenCalledWith(
      expect.objectContaining({
        scopeRole: UserRole.STUDENT,
        scopeUserId: 'student-1',
      }),
    );
  });

  it('creates unassigned ticket (assignedToId=null) and publishes responsibleSpecialistIds', async () => {
    const createUseCase = new CreateTicketUseCase(
      mockTicketRepo,
      mockEventPublisher,
    );

    mockTicketRepo.findActiveServiceWithDepartment.mockResolvedValue({
      id: 'srv-1',
      name: 'اینترنت',
      departmentId: 'dept-1',
      defaultPriority: TicketPriority.NORMAL,
      isActive: true,
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
      activeSpecialistIds: ['spec-1', 'spec-2'],
    });
    mockTicketRepo.findLatestTicketNumberByPrefix.mockResolvedValue(null);

    const now = new Date();
    mockTicketRepo.createTicketWithInitialActivity.mockResolvedValue({
      id: 't-new',
      ticketNumber: 'NIT-20261205-1001',
      subject: 'اختلال شبکه',
      description: 'توضیحات',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: null,
      status: TicketStatus.NEW,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
    });

    const created = await createUseCase.execute(studentActor, {
      serviceId: 'srv-1',
      subject: 'اختلال شبکه',
      description: 'توضیحات',
    });

    expect(created.assignedToId).toBeNull();
    expect(mockEventPublisher.publish).toHaveBeenCalledWith(
      EVENT_PATTERNS.TICKET_CREATED,
      expect.objectContaining({
        ticket: expect.objectContaining({
          responsibleSpecialistIds: ['spec-1', 'spec-2'],
          assignedToId: null,
        }),
      }),
    );
  });

  it('rejects ticket creation if service has no active responsible specialists', async () => {
    const createUseCase = new CreateTicketUseCase(
      mockTicketRepo,
      mockEventPublisher,
    );

    mockTicketRepo.findActiveServiceWithDepartment.mockResolvedValue({
      id: 'srv-1',
      name: 'اینترنت',
      departmentId: 'dept-1',
      defaultPriority: TicketPriority.NORMAL,
      isActive: true,
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
      activeSpecialistIds: [],
    });

    await expect(
      createUseCase.execute(studentActor, {
        serviceId: 'srv-1',
        subject: 'اختلال شبکه',
        description: 'توضیحات',
      }),
    ).rejects.toThrow(TicketValidationError);
  });

  it('throws TicketForbiddenError when a student requests another student ticket', async () => {
    const detailUseCase = new GetTicketDetailUseCase(
      mockTicketRepo,
      mockUserDirectory,
      mockAttachmentsPort,
    );

    mockTicketRepo.findTicketDetailsById.mockResolvedValue({
      ticket: {
        id: 't-123',
        ticketNumber: 'NIT-20261107-1001',
        subject: 'اینترنت',
        description: 'قطع است',
        requesterId: 'student-2',
        serviceId: 'srv-1',
        assignedToId: null,
        status: TicketStatus.NEW,
        priority: TicketPriority.NORMAL,
        resolvedAt: null,
        closedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
        department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: null },
        history: [],
      },
      messages: [],
      internalMessageIds: [],
    });

    await expect(detailUseCase.execute('t-123', studentActor)).rejects.toThrow(
      TicketForbiddenError,
    );
  });

  it('viewing an unassigned ticket as responsible specialist does NOT claim or assign it', async () => {
    const detailUseCase = new GetTicketDetailUseCase(
      mockTicketRepo,
      mockUserDirectory,
      mockAttachmentsPort,
    );

    mockTicketRepo.findTicketDetailsById.mockResolvedValue({
      ticket: {
        id: 't-123',
        ticketNumber: 'NIT-20261107-1001',
        subject: 'اینترنت',
        description: 'قطع است',
        requesterId: 'student-1',
        serviceId: 'srv-1',
        assignedToId: null,
        status: TicketStatus.NEW,
        priority: TicketPriority.NORMAL,
        resolvedAt: null,
        closedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
        department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: null },
        history: [],
      },
      messages: [],
      internalMessageIds: [],
    });
    mockTicketRepo.isServiceSpecialist.mockResolvedValue(true);
    mockAttachmentsPort.getTicketAttachments.mockResolvedValue([]);
    mockUserDirectory.resolveUsersByIds.mockResolvedValue(new Map());

    const detail = await detailUseCase.execute('t-123', specialistActor);
    expect(detail.assignedToId).toBeNull();
    expect(mockTicketRepo.claimTicketWithHistory).not.toHaveBeenCalled();
  });

  it('explicitly claims unassigned ticket via ClaimTicketUseCase and rejects concurrent claim', async () => {
    const claimUseCase = new ClaimTicketUseCase(mockTicketRepo, mockEventPublisher);
    const now = new Date();

    mockTicketRepo.findTicketForMutation.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: null,
      status: TicketStatus.NEW,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
    });
    mockTicketRepo.isServiceSpecialist.mockResolvedValue(true);
    mockTicketRepo.claimTicketWithHistory.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: 'spec-1',
      status: TicketStatus.ASSIGNED,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const claimed = await claimUseCase.execute('t-1', specialistActor);
    expect(claimed.assignedToId).toBe('spec-1');
    expect(mockTicketRepo.claimTicketWithHistory).toHaveBeenCalledTimes(1);

    mockTicketRepo.findTicketForMutation.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: 'spec-2',
      status: TicketStatus.ASSIGNED,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
    });

    await expect(claimUseCase.execute('t-1', specialistActor)).rejects.toThrow(
      TicketConflictError,
    );
  });

  it('auto-claims unassigned ticket on specialist first response', async () => {
    const addMsgUseCase = new AddTicketMessageUseCase(
      mockTicketRepo,
      mockEventPublisher,
    );
    const now = new Date();

    mockTicketRepo.findTicketForMutation.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: null,
      status: TicketStatus.NEW,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
    });
    mockTicketRepo.isServiceSpecialist.mockResolvedValue(true);
    mockTicketRepo.addMessageWithOptionalTransition.mockResolvedValue({
      message: {
        id: 'm-1',
        ticketId: 't-1',
        authorId: 'spec-1',
        content: 'پاسخ کارشناس',
        isInternal: false,
        createdAt: now,
      },
      updatedTicket: {
        id: 't-1',
        ticketNumber: 'NIT-20261107-1001',
        subject: 'اینترنت',
        description: 'desc',
        requesterId: 'student-1',
        serviceId: 'srv-1',
        assignedToId: 'spec-1',
        status: TicketStatus.IN_PROGRESS,
        priority: TicketPriority.NORMAL,
        resolvedAt: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
        service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
        department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
      },
      claimedByAuthor: true,
    });

    await addMsgUseCase.execute('t-1', specialistActor, {
      content: 'پاسخ کارشناس',
      isInternal: false,
    });

    expect(mockTicketRepo.addMessageWithOptionalTransition).toHaveBeenCalledWith(
      expect.objectContaining({
        claimIfUnassignedForUserId: 'spec-1',
      }),
    );
  });

  it('reassigns ticket to another Service, clears assignedToId, and notifies new service specialists', async () => {
    const assignUseCase = new AssignTicketUseCase(
      mockTicketRepo,
      mockUserDirectory,
      mockEventPublisher,
    );
    const now = new Date();

    mockTicketRepo.findTicketForMutation.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: 'spec-1',
      status: TicketStatus.IN_PROGRESS,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
    });
    mockTicketRepo.isServiceSpecialist.mockResolvedValue(true);
    mockUserDirectory.resolveUsersByIds.mockResolvedValue(
      new Map([
        [
          'spec-1',
          {
            id: 'spec-1',
            fullName: 'کارشناس ۱',
            email: 's1@nit.ac.ir',
            role: UserRole.SPECIALIST,
            departmentId: 'dept-1',
            isActive: true,
          },
        ],
      ]),
    );
    mockTicketRepo.findActiveServiceWithDepartment.mockResolvedValue({
      id: 'srv-edu',
      name: 'گواهی اشتغال',
      departmentId: 'dept-edu',
      defaultPriority: TicketPriority.NORMAL,
      isActive: true,
      department: { id: 'dept-edu', name: 'آموزش', code: 'EDU', managerId: 'mgr-edu' },
      activeSpecialistIds: ['spec-edu'],
    });
    mockTicketRepo.reassignTicketServiceWithHistory.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-edu',
      assignedToId: null,
      status: TicketStatus.NEW,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const result = await assignUseCase.execute('t-1', specialistActor, {
      serviceId: 'srv-edu',
      note: 'مربوط به آموزش است',
    });

    expect(result.serviceId).toBe('srv-edu');
    expect(result.assignedToId).toBeNull();
    expect(mockEventPublisher.publish).toHaveBeenCalledWith(
      EVENT_PATTERNS.TICKET_ASSIGNED,
      expect.objectContaining({
        serviceChanged: true,
        oldServiceId: 'srv-1',
        newServiceId: 'srv-edu',
        oldDepartmentId: 'dept-1',
        newDepartmentId: 'dept-edu',
        responsibleSpecialistIds: ['spec-edu'],
      }),
    );
  });

  it('updates ticket status via repository port with TicketHistoryAction and publishes domain event', async () => {
    const updateStatusUseCase = new UpdateTicketStatusUseCase(
      mockTicketRepo,
      mockEventPublisher,
    );

    const now = new Date();
    mockTicketRepo.findTicketForMutation.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: 'spec-1',
      status: TicketStatus.IN_PROGRESS,
      priority: TicketPriority.NORMAL,
      resolvedAt: null,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
      service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
      department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
    });
    mockTicketRepo.isServiceSpecialist.mockResolvedValue(true);

    mockTicketRepo.updateStatusWithHistory.mockResolvedValue({
      id: 't-1',
      ticketNumber: 'NIT-20261107-1001',
      subject: 'اینترنت',
      description: 'desc',
      requesterId: 'student-1',
      serviceId: 'srv-1',
      assignedToId: 'spec-1',
      status: TicketStatus.RESOLVED,
      priority: TicketPriority.NORMAL,
      resolvedAt: now,
      closedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const result = await updateStatusUseCase.execute('t-1', specialistActor, {
      status: TicketStatus.RESOLVED,
      note: 'مشکل برطرف شد',
    });

    expect(result.status).toBe(TicketStatus.RESOLVED);
    expect(mockTicketRepo.updateStatusWithHistory).toHaveBeenCalledWith(
      expect.objectContaining({
        historyAction: TicketHistoryAction.RESOLVED,
      }),
    );
  });

  describe('IDOR / BOLA Use-Case Protections', () => {
    const managerNoDept: TicketActorContext = {
      id: 'mgr-null',
      nationalId: '0010000099',
      email: 'mgrnull@nit.ac.ir',
      fullName: 'مدیر بدون دپارتمان',
      role: UserRole.MANAGER,
      departmentId: null,
    };

    it('prevents Manager from overriding department scope in ListTicketsUseCase', async () => {
      const listUseCase = new ListTicketsUseCase(
        mockTicketRepo,
        mockUserDirectory,
        mockAttachmentsPort,
      );

      await expect(
        listUseCase.execute(managerNoDept, {}),
      ).rejects.toThrow(TicketForbiddenError);

      const managerDept1: TicketActorContext = {
        ...managerNoDept,
        id: 'mgr-1',
        departmentId: 'dept-1',
      };
      mockTicketRepo.findTickets.mockResolvedValue({ total: 0, items: [] });
      mockUserDirectory.resolveUsersByIds.mockResolvedValue(new Map());
      mockAttachmentsPort.getAttachmentsCountByTickets.mockResolvedValue({});

      await listUseCase.execute(managerDept1, { departmentId: 'dept-2' });
      expect(mockTicketRepo.findTickets).toHaveBeenCalledWith(
        expect.objectContaining({
          scopeDepartmentId: 'dept-1',
          departmentId: undefined,
        }),
      );
    });

    it('prevents Specialist from querying tickets assigned to another specialist', async () => {
      const listUseCase = new ListTicketsUseCase(
        mockTicketRepo,
        mockUserDirectory,
        mockAttachmentsPort,
      );
      mockTicketRepo.findTickets.mockResolvedValue({ total: 0, items: [] });
      mockUserDirectory.resolveUsersByIds.mockResolvedValue(new Map());
      mockAttachmentsPort.getAttachmentsCountByTickets.mockResolvedValue({});

      await listUseCase.execute(specialistActor, { assignedToId: 'spec-other' });

      expect(mockTicketRepo.findTickets).toHaveBeenCalledWith(
        expect.objectContaining({
          scopeRole: UserRole.SPECIALIST,
          scopeUserId: 'spec-1',
          assignedToId: undefined,
        }),
      );
    });

    it('hides internal notes & internal attachments when a staff member views their own ticket in another department', async () => {
      const getDetailUseCase = new GetTicketDetailUseCase(
        mockTicketRepo,
        mockUserDirectory,
        mockAttachmentsPort,
      );

      const now = new Date();
      mockTicketRepo.findTicketDetailsById.mockResolvedValue({
        ticket: {
          id: 't-cross',
          ticketNumber: 'NIT-20261201-1001',
          subject: 'مشکل آموزشی',
          description: 'شرح',
          requesterId: 'spec-1',
          serviceId: 'srv-edu',
          assignedToId: 'spec-edu',
          status: TicketStatus.IN_PROGRESS,
          priority: TicketPriority.NORMAL,
          resolvedAt: null,
          closedAt: null,
          createdAt: now,
          updatedAt: now,
          service: { id: 'srv-edu', name: 'آموزش', departmentId: 'dept-edu' },
          department: { id: 'dept-edu', name: 'آموزش', code: 'EDU', managerId: 'mgr-edu' },
          history: [],
          feedback: null,
          objection: null,
        } as any,
        messages: [
          {
            id: 'msg-pub',
            ticketId: 't-cross',
            authorId: 'spec-edu',
            content: 'پاسخ عمومی',
            isInternal: false,
            createdAt: now,
          },
          {
            id: 'msg-int',
            ticketId: 't-cross',
            authorId: 'spec-edu',
            content: 'یادداشت محرمانه کارشناسان',
            isInternal: true,
            createdAt: now,
          },
        ],
        internalMessageIds: ['msg-int'],
      });
      mockTicketRepo.isServiceSpecialist.mockResolvedValue(false);
      mockUserDirectory.resolveUsersByIds.mockResolvedValue(new Map());
      mockAttachmentsPort.getTicketAttachments.mockResolvedValue([
        {
          id: 'att-pub',
          ticketId: 't-cross',
          messageId: 'msg-pub',
          uploadedById: 'spec-edu',
          originalName: 'pub.pdf',
          storageKey: 'pub-key.pdf',
          mimeType: 'application/pdf',
          size: 10,
        },
        {
          id: 'att-int',
          ticketId: 't-cross',
          messageId: 'msg-int',
          uploadedById: 'spec-edu',
          originalName: 'secret.pdf',
          storageKey: 'secret-key.pdf',
          mimeType: 'application/pdf',
          size: 10,
        },
      ]);

      const detail = await getDetailUseCase.execute('t-cross', specialistActor);
      expect(detail.messages).toHaveLength(1);
      expect(detail.messages[0].id).toBe('msg-pub');
      expect(detail.attachments).toHaveLength(1);
      expect(detail.attachments[0].id).toBe('att-pub');
    });

    it('blocks Specialist from directly assigning ticket to another specialist', async () => {
      const assignUseCase = new AssignTicketUseCase(
        mockTicketRepo,
        mockUserDirectory,
        mockEventPublisher,
      );

      const now = new Date();
      mockTicketRepo.findTicketForMutation.mockResolvedValue({
        id: 't-1',
        ticketNumber: 'NIT-20261107-1001',
        subject: 'اینترنت',
        description: 'desc',
        requesterId: 'student-1',
        serviceId: 'srv-1',
        assignedToId: 'spec-1',
        status: TicketStatus.IN_PROGRESS,
        priority: TicketPriority.NORMAL,
        resolvedAt: null,
        closedAt: null,
        createdAt: now,
        updatedAt: now,
        service: { id: 'srv-1', name: 'اینترنت', departmentId: 'dept-1' },
        department: { id: 'dept-1', name: 'فاوا', code: 'IT', managerId: 'mgr-1' },
      });

      await expect(
        assignUseCase.execute('t-1', specialistActor, {
          assignedToId: 'spec-2',
        }),
      ).rejects.toThrow(TicketForbiddenError);
    });
  });
});
