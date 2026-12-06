import { AuthenticatedUser, EVENT_PATTERNS } from '@nit-help/microservice-common';
import {
  AttachmentForbiddenError,
  AttachmentValidationError,
} from '../../domain/attachment.errors';
import { AttachmentPolicy } from '../../domain/attachment.policy';
import { AttachmentRepositoryPort } from '../ports/attachment-repository.port';
import { MediaEventPublisherPort } from '../ports/media-event-publisher.port';
import { StoragePort } from '../ports/storage.port';
import { TicketAccessPort } from '../ports/ticket-access.port';

export interface UploadAttachmentFileInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export class UploadAttachmentUseCase {
  constructor(
    private readonly attachmentRepository: AttachmentRepositoryPort,
    private readonly storagePort: StoragePort,
    private readonly ticketAccessPort: TicketAccessPort,
    private readonly eventPublisher: MediaEventPublisherPort,
  ) {}

  async execute(
    file: UploadAttachmentFileInput,
    user: AuthenticatedUser,
    ticketId: string,
    messageId?: string,
  ) {
    if (!ticketId) {
      throw new AttachmentValidationError('شناسه تیکت الزامی است');
    }

    const ctx = await this.ticketAccessPort.getTicketAccessContext(
      ticketId,
      messageId || null,
    );
    AttachmentPolicy.assertTicketAccess(ctx, user);

    if (messageId) {
      if (!ctx.messageExists || !ctx.messageBelongsToTicket) {
        throw new AttachmentForbiddenError(
          'پیام انتخاب‌شده متعلق به این تیکت نیست',
        );
      }
      if (
        ctx.messageAuthorId &&
        ctx.messageAuthorId !== user.id &&
        user.role !== 'ADMIN'
      ) {
        throw new AttachmentForbiddenError(
          'امکان پیوست فایل به پیام سایر کاربران وجود ندارد',
        );
      }
      if (
        ctx.messageIsInternal &&
        user.role !== 'ADMIN' &&
        user.role !== 'MANAGER' &&
        user.role !== 'SPECIALIST'
      ) {
        throw new AttachmentForbiddenError(
          'امکان پیوست فایل به یادداشت داخلی وجود ندارد',
        );
      }
    }

    const storageKey = AttachmentPolicy.buildStorageKey(file.originalname);
    const originalName = AttachmentPolicy.decodeOriginalFilename(file.originalname);

    await this.storagePort.save(storageKey, file.buffer);

    let attachment;
    try {
      attachment = await this.attachmentRepository.create({
        ticketId,
        messageId: messageId || null,
        uploadedById: user.id,
        originalName,
        storageKey,
        mimeType: file.mimetype,
        size: file.size,
      });
    } catch (error) {
      await this.storagePort.delete(storageKey).catch(() => undefined);
      throw error;
    }

    await this.eventPublisher.publish(EVENT_PATTERNS.ATTACHMENT_UPLOADED, {
      attachmentId: attachment.id,
      ticketId,
      messageId: attachment.messageId,
      uploadedById: user.id,
      originalName: attachment.originalName,
      size: attachment.size,
      mimeType: attachment.mimeType,
      actor: user,
    });

    return attachment;
  }
}
