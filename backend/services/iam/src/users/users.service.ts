import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  EVENT_PATTERNS,
  EventBusService,
} from '@nit-help/microservice-common';
import { UserRole as SharedUserRole } from '@nit-help/shared';
import * as bcrypt from 'bcrypt';
import { UserRole } from '.prisma/iam-client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthCacheService } from '../redis/auth-cache.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eventBus: EventBusService,
    @Optional() private readonly authCache?: AuthCacheService,
  ) {}

  private async invalidateUserAuthCache(
    userId: string,
    revokeTokens: boolean,
  ): Promise<void> {
    await this.authCache?.invalidateUserSessionState(userId);

    if (!revokeTokens || !this.prisma.refreshToken?.findMany) {
      return;
    }

    const now = new Date();
    const activeTokens = await this.prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true, userId: true, tokenHash: true, expiresAt: true },
    });

    if (activeTokens.length > 0) {
      await this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.authCache?.revokeRefreshTokensBatch(activeTokens, now);
    }
  }

  private async getDepartmentNameMap(departmentIds: Array<string | null | undefined>) {
    const ids = Array.from(new Set(departmentIds.filter((id): id is string => Boolean(id))));
    if (ids.length === 0) {
      return new Map<string, string>();
    }
    const depts = await this.prisma.departmentReplica.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    return new Map(depts.map((d) => [d.id, d.name]));
  }

  private normalizeNationalId(raw: string): string {
    const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    return (raw || '')
      .trim()
      .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
  }

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  private formatUser(user: any, deptMap: Map<string, string>) {
    return {
      id: user.id,
      fullName: user.fullName,
      nationalId: user.nationalId,
      email: user.email ?? null,
      emailPromptDismissed: user.emailPromptDismissed ?? false,
      role: user.role as SharedUserRole,
      isActive: user.isActive,
      departmentId: user.departmentId ?? null,
      departmentName: user.departmentId ? deptMap.get(user.departmentId) || null : null,
    };
  }

  async findAll(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      role?: UserRole;
      departmentId?: string;
      isActive?: boolean;
    },
    actor?: AuthenticatedUser,
  ) {
    if (actor?.role === SharedUserRole.MANAGER && !actor.departmentId) {
      throw new ForbiddenException('حساب مدیر به هیچ دپارتمانی متصل نیست');
    }

    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(params.limit) || 20));
    const skip = (page - 1) * limit;

    const where: any = {};

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { nationalId: { contains: this.normalizeNationalId(q), mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    if (params.role) {
      where.role = params.role;
    }

    if (actor?.role === SharedUserRole.MANAGER) {
      where.departmentId = actor.departmentId;
    } else if (params.departmentId) {
      where.departmentId = params.departmentId;
    }

    if (params.isActive !== undefined) {
      where.isActive = params.isActive;
    }

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { fullName: 'asc' },
      }),
    ]);

    const deptMap = await this.getDepartmentNameMap(users.map((u) => u.departmentId));

    return {
      data: users.map((u) => this.formatUser(u, deptMap)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findSpecialists(departmentId?: string, actor?: AuthenticatedUser) {
    if (actor?.role === SharedUserRole.MANAGER && !actor.departmentId) {
      throw new ForbiddenException('حساب مدیر به هیچ دپارتمانی متصل نیست');
    }

    const scopedDepartmentId =
      actor?.role === SharedUserRole.MANAGER ? actor.departmentId : departmentId;

    const where: any = {
      isActive: true,
      role: { in: [UserRole.SPECIALIST, UserRole.MANAGER] },
    };

    if (scopedDepartmentId) {
      where.departmentId = scopedDepartmentId;
    }

    const users = await this.prisma.user.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        departmentId: true,
      },
      orderBy: { fullName: 'asc' },
    });

    const deptMap = await this.getDepartmentNameMap(users.map((u) => u.departmentId));

    return users.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      role: u.role,
      departmentId: u.departmentId,
      departmentName: u.departmentId ? deptMap.get(u.departmentId) || null : null,
    }));
  }

  async findOne(id: string, actor?: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('کاربر مورد نظر یافت نشد');
    }

    if (actor?.role === SharedUserRole.MANAGER) {
      if (!actor.departmentId || user.departmentId !== actor.departmentId) {
        throw new ForbiddenException('شما دسترسی مشاهده اطلاعات کاربران سایر دپارتمان‌ها را ندارید');
      }
    }

    const deptMap = await this.getDepartmentNameMap([user.departmentId]);
    return this.formatUser(user, deptMap);
  }

  async create(
    data: {
      fullName: string;
      nationalId: string;
      email?: string | null;
      password: string;
      role: UserRole;
      departmentId?: string | null;
    },
    actor?: AuthenticatedUser,
  ) {
    const trimmedName = data.fullName?.trim() || '';
    if (trimmedName.length < 2) {
      throw new BadRequestException('نام و نام خانوادگی حداقل باید ۲ کاراکتر باشد');
    }

    if (!data.password || data.password.length < 6) {
      throw new BadRequestException('رمز عبور باید حداقل ۶ کاراکتر باشد');
    }

    if (!Object.values(SharedUserRole).includes(data.role as SharedUserRole)) {
      throw new BadRequestException('نقش کاربری انتخاب‌شده معتبر نیست');
    }

    const normalizedNationalId = this.normalizeNationalId(data.nationalId);
    if (!/^\d{10}$/.test(normalizedNationalId)) {
      throw new BadRequestException('کد ملی باید ۱۰ رقم باشد');
    }

    const normalizedEmail = data.email?.trim()
      ? data.email.trim().toLowerCase()
      : null;

    if (data.role !== UserRole.STUDENT && !normalizedEmail) {
      throw new BadRequestException('ایمیل برای نقش‌های غیردانشجو الزامی است');
    }

    if (normalizedEmail && !this.isValidEmail(normalizedEmail)) {
      throw new BadRequestException('ایمیل وارد شده معتبر نیست');
    }

    const orClauses: any[] = [{ nationalId: normalizedNationalId }];
    if (normalizedEmail) {
      orClauses.push({ email: normalizedEmail });
    }

    const existing = await this.prisma.user.findFirst({
      where: { OR: orClauses },
    });

    if (existing) {
      throw new ConflictException('کد ملی یا ایمیل تکراری است');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    const user = await this.prisma.user.create({
      data: {
        fullName: data.fullName.trim(),
        nationalId: normalizedNationalId,
        email: normalizedEmail,
        passwordHash,
        role: data.role,
        departmentId: data.departmentId || null,
        isActive: true,
      },
    });

    const deptMap = await this.getDepartmentNameMap([user.departmentId]);
    const formatted = this.formatUser(user, deptMap);

    await this.eventBus.publish(EVENT_PATTERNS.USER_CREATED, {
      ...formatted,
      actorId: actor?.id,
      actor,
    });

    return formatted;
  }

  async update(
    id: string,
    data: {
      fullName?: string;
      nationalId?: string;
      email?: string | null;
      role?: UserRole;
      departmentId?: string | null;
      isActive?: boolean;
      password?: string;
    },
    actor?: AuthenticatedUser,
  ) {
    const existing = await this.findOne(id);
    if (
      actor?.id === id &&
      (data.isActive === false || (data.role && data.role !== existing.role))
    ) {
      throw new ForbiddenException('امکان غیرفعال‌سازی یا تغییر نقش حساب کاربری خودتان وجود ندارد');
    }

    if (
      data.role !== undefined &&
      !Object.values(SharedUserRole).includes(data.role as SharedUserRole)
    ) {
      throw new BadRequestException('نقش کاربری انتخاب‌شده معتبر نیست');
    }

    const targetRole = data.role ?? existing.role;

    const updateData: any = {};
    if (data.fullName !== undefined) {
      const trimmedName = data.fullName.trim();
      if (trimmedName.length < 2) {
        throw new BadRequestException('نام و نام خانوادگی حداقل باید ۲ کاراکتر باشد');
      }
      updateData.fullName = trimmedName;
    }

    if (data.nationalId !== undefined) {
      const trimmedName = data.fullName?.trim() || '';
    if (trimmedName.length < 2) {
      throw new BadRequestException('نام و نام خانوادگی حداقل باید ۲ کاراکتر باشد');
    }

    if (!data.password || data.password.length < 6) {
      throw new BadRequestException('رمز عبور باید حداقل ۶ کاراکتر باشد');
    }

    if (!Object.values(SharedUserRole).includes(data.role as SharedUserRole)) {
      throw new BadRequestException('نقش کاربری انتخاب‌شده معتبر نیست');
    }

    const normalizedNationalId = this.normalizeNationalId(data.nationalId);
      if (!/^\d{10}$/.test(normalizedNationalId)) {
        throw new BadRequestException('کد ملی باید ۱۰ رقم باشد');
      }
      const dupNational = await this.prisma.user.findFirst({
        where: { nationalId: normalizedNationalId, id: { not: id } },
      });
      if (dupNational) {
        throw new ConflictException('این کد ملی قبلاً ثبت شده است');
      }
      updateData.nationalId = normalizedNationalId;
    }

    if (data.email !== undefined) {
      const normalizedEmail = data.email?.trim()
        ? data.email.trim().toLowerCase()
        : null;
      if (targetRole !== UserRole.STUDENT && !normalizedEmail) {
        throw new BadRequestException('ایمیل برای نقش‌های غیردانشجو الزامی است');
      }
      if (normalizedEmail) {
        if (!this.isValidEmail(normalizedEmail)) {
          throw new BadRequestException('ایمیل وارد شده معتبر نیست');
        }
        const dupEmail = await this.prisma.user.findFirst({
          where: { email: normalizedEmail, id: { not: id } },
        });
        if (dupEmail) {
          throw new ConflictException('این ایمیل قبلاً ثبت شده است');
        }
      }
      updateData.email = normalizedEmail;
    } else if (data.role !== undefined && data.role !== UserRole.STUDENT && !existing.email) {
      throw new BadRequestException('ایمیل برای نقش‌های غیردانشجو الزامی است');
    }

    if (data.role) updateData.role = data.role;
    if (data.departmentId !== undefined) updateData.departmentId = data.departmentId;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.password) {
      if (data.password.length < 6) {
        throw new BadRequestException('رمز عبور باید حداقل ۶ کاراکتر باشد');
      }
      updateData.passwordHash = await bcrypt.hash(data.password, 10);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data: updateData,
    });

    const shouldRevokeTokens =
      data.isActive === false ||
      Boolean(data.password) ||
      (data.role !== undefined && data.role !== existing.role);
    await this.invalidateUserAuthCache(id, shouldRevokeTokens);

    const deptMap = await this.getDepartmentNameMap([updated.departmentId]);
    const formatted = this.formatUser(updated, deptMap);

    await this.eventBus.publish(EVENT_PATTERNS.USER_UPDATED, {
      ...formatted,
      actorId: actor?.id,
      actor,
    });

    return formatted;
  }

  async updateOwnEmail(userId: string, rawEmail: string) {
    const normalizedEmail = (rawEmail || '').trim().toLowerCase();
    if (!normalizedEmail || !this.isValidEmail(normalizedEmail)) {
      throw new BadRequestException('ایمیل وارد شده معتبر نیست');
    }

    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      throw new NotFoundException('کاربر مورد نظر یافت نشد');
    }

    const duplicate = await this.prisma.user.findFirst({
      where: {
        email: normalizedEmail,
        id: { not: userId },
      },
    });
    if (duplicate) {
      throw new ConflictException('این ایمیل قبلاً توسط کاربر دیگری ثبت شده است');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { email: normalizedEmail },
    });

    await this.invalidateUserAuthCache(userId, false);

    const deptMap = await this.getDepartmentNameMap([updated.departmentId]);
    const formatted = this.formatUser(updated, deptMap);

    await this.eventBus.publish(EVENT_PATTERNS.USER_UPDATED, {
      ...formatted,
      actorId: updated.id,
      actor: formatted,
    });

    return formatted;
  }

  async dismissEmailPrompt(userId: string) {
    const existing = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      throw new NotFoundException('کاربر مورد نظر یافت نشد');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { emailPromptDismissed: true },
    });

    await this.invalidateUserAuthCache(userId, false);

    return { emailPromptDismissed: updated.emailPromptDismissed };
  }

  async toggleStatus(id: string, actor?: AuthenticatedUser) {
    if (actor?.id === id) {
      throw new BadRequestException('امکان غیرفعال‌سازی حساب کاربری خودتان وجود ندارد');
    }
    const existing = await this.findOne(id);
    const updated = await this.prisma.user.update({
      where: { id },
      data: { isActive: !existing.isActive },
    });

    await this.invalidateUserAuthCache(id, !updated.isActive);

    const deptMap = await this.getDepartmentNameMap([updated.departmentId]);
    const formatted = this.formatUser(updated, deptMap);

    await this.eventBus.publish(EVENT_PATTERNS.USER_STATUS_CHANGED, {
      ...formatted,
      actorId: actor?.id,
      actor,
    });

    return { id: updated.id, isActive: updated.isActive };
  }

  // Internal RPC Helpers
  async findByIdForRpc(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) return null;
    const deptMap = await this.getDepartmentNameMap([user.departmentId]);
    return this.formatUser(user, deptMap);
  }

  async findByIdsForRpc(ids: string[]) {
    const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: { id: { in: uniqueIds } },
    });
    const deptMap = await this.getDepartmentNameMap(users.map((u) => u.departmentId));
    return users.map((u) => this.formatUser(u, deptMap));
  }

  async findUsersByDepartmentForRpc(departmentId: string) {
    const users = await this.prisma.user.findMany({
      where: { departmentId, isActive: true },
      select: { id: true, fullName: true, email: true, role: true },
      orderBy: { fullName: 'asc' },
    });
    return users;
  }

  async exportAllForRpc() {
    const users = await this.prisma.user.findMany({
      orderBy: { fullName: 'asc' },
    });
    const deptMap = await this.getDepartmentNameMap(users.map((u) => u.departmentId));
    return users.map((u) => this.formatUser(u, deptMap));
  }
}
