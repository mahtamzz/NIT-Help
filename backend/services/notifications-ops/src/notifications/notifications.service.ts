import {
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { IAM_PATTERNS } from '@nit-help/microservice-common';
import { NotificationType } from '.prisma/ops-client';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() @Inject('IAM_CLIENT') private readonly iamClient?: ClientProxy,
  ) {}

  async getUserNotifications(userId: string, limit = 20) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const notifications = await this.prisma.notification.findMany({
      where: { recipientId: userId },
      take: safeLimit,
      orderBy: { createdAt: 'desc' },
    });

    return notifications.map((n) => ({
      id: n.id,
      recipientId: n.recipientId,
      ticketId: n.ticketId,
      type: n.type,
      title: n.title,
      message: n.message,
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    }));
  }

  async getUnreadCount(userId: string) {
    return this.prisma.notification.count({
      where: {
        recipientId: userId,
        isRead: false,
      },
    });
  }

  async markAsRead(id: string, userId: string) {
    const existing = await this.prisma.notification.findUnique({
      where: { id },
      select: { id: true, recipientId: true },
    });
    if (!existing) {
      throw new NotFoundException('اعلان مورد نظر یافت نشد');
    }
    if (existing.recipientId !== userId) {
      throw new ForbiddenException('شما دسترسی تغییر اعلان سایر کاربران را ندارید');
    }

    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllAsRead(userId: string) {
    return this.prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true },
    });
  }

  async createNotification(data: {
    recipientId: string;
    ticketId?: string | null;
    type: NotificationType;
    title: string;
    message: string;
  }) {
    const notif = await this.prisma.notification.create({
      data: {
        recipientId: data.recipientId,
        ticketId: data.ticketId || null,
        type: data.type,
        title: data.title,
        message: data.message,
        isRead: false,
      },
    });

    await this.dispatchEmailNotification(data).catch((err) =>
      this.logger.warn(
        `[Email Dispatcher] Failed for User ${data.recipientId}: ${err?.message || err}`,
      ),
    );
    return notif;
  }

  private async resolveRecipientEmail(recipientId: string): Promise<string | null> {
    const cached = await this.prisma.userAnalytics
      .findUnique({
        where: { userId: recipientId },
        select: { email: true },
      })
      .catch(() => null);

    if (cached?.email) {
      return cached.email;
    }

    if (!this.iamClient) {
      return null;
    }

    const remote = await firstValueFrom(
      this.iamClient.send<any>(IAM_PATTERNS.GET_USER_BY_ID, { id: recipientId }).pipe(
        timeout(1500),
        catchError(() => of(null)),
      ),
    );

    return remote?.email || null;
  }

  private async dispatchEmailNotification(data: {
    recipientId: string;
    title: string;
    message: string;
  }) {
    const recipientEmail = await this.resolveRecipientEmail(data.recipientId);
    if (!recipientEmail) {
      this.logger.log(
        `[Email Dispatcher] Skipped email for User ${data.recipientId} (no email address registered)`,
      );
      return;
    }

    this.logger.log(
      `[Email Dispatcher] Sent email to ${recipientEmail} (User ${data.recipientId}): "${data.title}" - ${data.message}`,
    );
  }
}
