import {
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ClientProxy } from '@nestjs/microservices';
import {
  AuthenticatedUser,
  CORE_PATTERNS,
  DEFAULT_JWT_ACCESS_SECRET,
  DEFAULT_JWT_REFRESH_SECRET,
  EVENT_PATTERNS,
  EventBusService,
} from '@nit-help/microservice-common';
import { UserRole } from '@nit-help/shared';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { Response } from 'express';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { AuthCacheService, CachedUserSessionState } from '../redis/auth-cache.service';
import { parseDurationToMs } from '../redis/duration.util';

const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly eventBus: EventBusService,
    @Optional() @Inject('CORE_CLIENT') private readonly coreClient?: ClientProxy,
    @Optional() private readonly authCache?: AuthCacheService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private getRefreshTtlMs(): number {
    return this.authCache
      ? this.authCache.getRefreshTtlMs()
      : parseDurationToMs(process.env.JWT_REFRESH_EXPIRES_IN, DEFAULT_REFRESH_TTL_MS);
  }

  private toAuthenticatedUser(state: CachedUserSessionState): AuthenticatedUser {
    return {
      id: state.id,
      nationalId: state.nationalId,
      email: state.email ?? null,
      fullName: state.fullName,
      role: state.role,
      departmentId: state.departmentId ?? null,
      departmentName: state.departmentName ?? null,
      emailPromptDismissed: state.emailPromptDismissed ?? false,
    };
  }

  /**
   * Cache-Aside loader for user session state.
   * PostgreSQL remains the source of truth on Cache Miss or Redis unavailability.
   */
  private async getUserSessionState(userId: string): Promise<CachedUserSessionState> {
    const cached = await this.authCache?.getUserSessionState(userId);
    if (cached?.hit) {
      return cached.data;
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new UnauthorizedException('حساب کاربری یافت نشد یا غیرفعال است');
    }

    const departmentName = await this.resolveDepartmentName(user.departmentId);
    const state: Omit<CachedUserSessionState, 'cachedAt'> = {
      id: user.id,
      nationalId: user.nationalId,
      email: user.email ?? null,
      fullName: user.fullName,
      role: user.role as UserRole,
      isActive: Boolean(user.isActive),
      departmentId: user.departmentId ?? null,
      departmentName,
      emailPromptDismissed: user.emailPromptDismissed ?? false,
    };

    await this.authCache?.setUserSessionState(userId, state);
    return { ...state, cachedAt: new Date().toISOString() };
  }

  private async cacheRevokedTokenAndSession(params: {
    tokenHash: string;
    userId: string;
    sessionId?: string | null;
    expiresAt: Date;
    revokedAt?: Date;
  }): Promise<void> {
    if (!this.authCache) {
      return;
    }
    const revokedAt = params.revokedAt ?? new Date();
    const tasks: Promise<void>[] = [
      this.authCache.setRefreshTokenRevoked(params.tokenHash, {
        userId: params.userId,
        sessionId: params.sessionId,
        expiresAt: params.expiresAt,
        revokedAt,
      }),
    ];
    if (params.sessionId) {
      tasks.push(
        this.authCache.setSessionRevoked(params.sessionId, {
          userId: params.userId,
          expiresAt: params.expiresAt,
          revokedAt,
        }),
      );
    }
    await Promise.all(tasks);
  }

  /**
   * Verifies session revocation state using Redis Cache-Aside with PostgreSQL as source of truth.
   * On Cache Miss (e.g. Redis restart/eviction), always falls back to PostgreSQL so revoked sessions
   * can never become valid again.
   */
  private async assertSessionNotRevoked(sessionId: string): Promise<void> {
    const now = new Date();
    const cached = await this.authCache?.getSessionStatus(sessionId);
    if (cached?.hit) {
      if (cached.data.status === 'REVOKED' || new Date(cached.data.expiresAt) <= now) {
        throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
      }
      return;
    }

    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: { id: sessionId },
    });

    if (!tokenRecord || tokenRecord.revokedAt !== null || tokenRecord.expiresAt <= now) {
      if (tokenRecord && tokenRecord.expiresAt > now) {
        await this.authCache?.setSessionRevoked(sessionId, {
          userId: tokenRecord.userId,
          expiresAt: tokenRecord.expiresAt,
          revokedAt: tokenRecord.revokedAt ?? now,
        });
      }
      throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
    }

    await this.authCache?.setSessionActive(sessionId, {
      userId: tokenRecord.userId,
      expiresAt: tokenRecord.expiresAt,
    });
  }

  private async resolveDepartmentName(departmentId?: string | null): Promise<string | null> {
    if (!departmentId) {
      return null;
    }

    const replica = await this.prisma.departmentReplica.findUnique({
      where: { id: departmentId },
    });
    if (replica) {
      return replica.name;
    }

    if (!this.coreClient) {
      return null;
    }

    const dept = await firstValueFrom(
      this.coreClient.send(CORE_PATTERNS.GET_DEPARTMENT_BY_ID, { id: departmentId }).pipe(
        timeout(1500),
        catchError(() => of(null)),
      ),
    );
    if (dept?.id && dept?.name) {
      await this.prisma.departmentReplica
        .upsert({
          where: { id: dept.id },
          update: { name: dept.name, code: dept.code || '', isActive: dept.isActive ?? true },
          create: { id: dept.id, name: dept.name, code: dept.code || '', isActive: dept.isActive ?? true },
        })
        .catch(() => undefined);
      return dept.name;
    }

    return null;
  }

  private normalizeNationalId(raw: string): string {
    const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
    const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
    return (raw || '')
      .trim()
      .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
  }

  async validateUser(nationalId: string, pass: string) {
    const normalized = this.normalizeNationalId(nationalId);
    if (!normalized) {
      throw new UnauthorizedException('کد ملی یا رمز عبور اشتباه است');
    }

    const user = await this.prisma.user.findUnique({
      where: { nationalId: normalized },
    });

    if (!user) {
      throw new UnauthorizedException('کد ملی یا رمز عبور اشتباه است');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'حساب کاربری شما غیرفعال شده است. لطفاً با مدیر سامانه تماس بگیرید',
      );
    }

    const isMatch = await bcrypt.compare(pass, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('کد ملی یا رمز عبور اشتباه است');
    }

    return user;
  }

  async login(user: any, res: Response) {
    const departmentName =
      user.departmentName !== undefined
        ? user.departmentName
        : await this.resolveDepartmentName(user.departmentId);

    const sessionId = randomUUID();
    const payload = {
      sub: user.id,
      nationalId: user.nationalId,
      email: user.email ?? null,
      fullName: user.fullName,
      role: user.role,
      departmentId: user.departmentId || null,
      departmentName,
      emailPromptDismissed: user.emailPromptDismissed ?? false,
      sid: sessionId,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_ACCESS_SECRET || DEFAULT_JWT_ACCESS_SECRET,
      expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
    });

    const refreshToken = this.jwtService.sign(
      { ...payload, jti: randomUUID() },
      {
        secret: process.env.JWT_REFRESH_SECRET || DEFAULT_JWT_REFRESH_SECRET,
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
      },
    );

    const refreshTtlMs = this.getRefreshTtlMs();
    const expiresAt = new Date(Date.now() + refreshTtlMs);
    const tokenHash = this.hashToken(refreshToken);

    await this.prisma.refreshToken.create({
      data: {
        id: sessionId,
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    await Promise.all([
      this.authCache?.setRefreshTokenActive(tokenHash, {
        userId: user.id,
        sessionId,
        expiresAt,
      }),
      this.authCache?.setSessionActive(sessionId, {
        userId: user.id,
        expiresAt,
      }),
      this.authCache?.setUserSessionState(user.id, {
        id: user.id,
        nationalId: user.nationalId,
        email: user.email ?? null,
        fullName: user.fullName,
        role: user.role as UserRole,
        isActive: user.isActive ?? true,
        departmentId: user.departmentId ?? null,
        departmentName,
        emailPromptDismissed: user.emailPromptDismissed ?? false,
      }),
    ]);

    const isProduction = process.env.NODE_ENV === 'production';
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/api/auth',
      maxAge: refreshTtlMs,
    });

    await this.eventBus.publish(EVENT_PATTERNS.AUTH_LOGGED_IN, {
      userId: user.id,
      nationalId: user.nationalId,
      email: user.email || '',
      fullName: user.fullName,
      role: user.role,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        nationalId: user.nationalId,
        email: user.email ?? null,
        fullName: user.fullName,
        role: user.role,
        departmentId: user.departmentId,
        departmentName,
        emailPromptDismissed: user.emailPromptDismissed ?? false,
      },
    };
  }

  private async consumeRefreshToken(tokenHash: string): Promise<void> {
    const now = new Date();
    const cached = await this.authCache?.getRefreshTokenState(tokenHash);

    if (cached?.hit) {
      if (cached.data.status === 'REVOKED' || new Date(cached.data.expiresAt) <= now) {
        throw new UnauthorizedException('توکن بازنشانی نامعتبر یا منقضی شده است');
      }

      const rotated = await this.prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });

      if (!rotated || rotated.count === 0) {
        const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
        await this.cacheRevokedTokenAndSession({
          tokenHash,
          userId: stored?.userId ?? cached.data.userId,
          sessionId: stored?.id ?? cached.data.sessionId,
          expiresAt: stored?.expiresAt ?? new Date(cached.data.expiresAt),
          revokedAt: stored?.revokedAt ?? now,
        });
        throw new UnauthorizedException('توکن بازنشانی نامعتبر یا منقضی شده است');
      }

      await this.cacheRevokedTokenAndSession({
        tokenHash,
        userId: cached.data.userId,
        sessionId: cached.data.sessionId,
        expiresAt: new Date(cached.data.expiresAt),
        revokedAt: now,
      });
      return;
    }

    // Cache Miss (including Redis restart/eviction): PostgreSQL is the source of truth
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!storedToken) {
      throw new UnauthorizedException('توکن بازنشانی نامعتبر یا منقضی شده است');
    }

    if (storedToken.revokedAt !== null || storedToken.expiresAt <= now) {
      await this.cacheRevokedTokenAndSession({
        tokenHash,
        userId: storedToken.userId,
        sessionId: storedToken.revokedAt ? storedToken.id : null,
        expiresAt: storedToken.expiresAt,
        revokedAt: storedToken.revokedAt ?? now,
      });
      throw new UnauthorizedException('توکن بازنشانی نامعتبر یا منقضی شده است');
    }

    const rotated = await this.prisma.refreshToken.updateMany({
      where: { id: storedToken.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });

    await this.cacheRevokedTokenAndSession({
      tokenHash,
      userId: storedToken.userId,
      sessionId: storedToken.id,
      expiresAt: storedToken.expiresAt,
      revokedAt: now,
    });

    if (!rotated || rotated.count === 0) {
      throw new UnauthorizedException('توکن بازنشانی نامعتبر یا منقضی شده است');
    }
  }

  async refresh(refreshToken: string, res: Response) {
    if (!refreshToken) {
      throw new UnauthorizedException('توکن بازنشانی یافت نشد');
    }

    try {
      const payload = this.jwtService.verify(refreshToken, {
        secret: process.env.JWT_REFRESH_SECRET || DEFAULT_JWT_REFRESH_SECRET,
      });

      const tokenHash = this.hashToken(refreshToken);
      await this.consumeRefreshToken(tokenHash);

      const userState = await this.getUserSessionState(payload.sub);
      if (!userState.isActive) {
        throw new UnauthorizedException('حساب کاربری نامعتبر یا غیرفعال است');
      }

      return this.login(userState, res);
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException('توکن بازنشانی نامعتبر یا منقضی شده است');
    }
  }

  async logout(
    refreshToken: string | undefined,
    res: Response,
    authHeader?: string,
  ) {
    const now = new Date();
    let revokedSessionId: string | null = null;

    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken);
      const decoded = this.jwtService.decode(refreshToken) as Record<string, any> | null;

      const storedToken = await this.prisma.refreshToken
        .findUnique({ where: { tokenHash } })
        .catch(() => null);

      await this.prisma.refreshToken
        .updateMany({
          where: { tokenHash, revokedAt: null },
          data: { revokedAt: now },
        })
        .catch(() => undefined);

      const expiresAt =
        storedToken?.expiresAt ??
        (typeof decoded?.exp === 'number'
          ? new Date(decoded.exp * 1000)
          : new Date(Date.now() + this.getRefreshTtlMs()));
      const sessionId =
        storedToken?.id ?? (typeof decoded?.sid === 'string' ? decoded.sid : null);
      const userId =
        storedToken?.userId ?? (typeof decoded?.sub === 'string' ? decoded.sub : '');

      revokedSessionId = sessionId;

      await this.cacheRevokedTokenAndSession({
        tokenHash,
        userId,
        sessionId,
        expiresAt,
        revokedAt: now,
      });
    }

    if (authHeader?.startsWith('Bearer ')) {
      const accessToken = authHeader.slice(7).trim();
      let payload: Record<string, any> | null = null;
      try {
        payload = this.jwtService.verify(accessToken, {
          secret: process.env.JWT_ACCESS_SECRET || DEFAULT_JWT_ACCESS_SECRET,
        });
      } catch {
        payload = null;
      }

      const sid = typeof payload?.sid === 'string' ? payload.sid.trim() : '';
      if (sid && sid !== revokedSessionId) {
        const storedSession = await this.prisma.refreshToken
          .findUnique({ where: { id: sid } })
          .catch(() => null);

        await this.prisma.refreshToken
          .updateMany({
            where: { id: sid, revokedAt: null },
            data: { revokedAt: now },
          })
          .catch(() => undefined);

        const expiresAt =
          storedSession?.expiresAt ??
          (typeof payload?.exp === 'number'
            ? new Date(payload.exp * 1000)
            : new Date(Date.now() + this.getRefreshTtlMs()));
        const userId =
          storedSession?.userId ??
          (typeof payload?.sub === 'string' ? payload.sub : '');

        if (storedSession?.tokenHash) {
          await this.cacheRevokedTokenAndSession({
            tokenHash: storedSession.tokenHash,
            userId,
            sessionId: sid,
            expiresAt,
            revokedAt: now,
          });
        } else {
          await this.authCache?.setSessionRevoked(sid, {
            userId,
            expiresAt,
            revokedAt: now,
          });
        }
      }
    }

    res.clearCookie('refreshToken', {
      httpOnly: true,
      path: '/api/auth',
    });

    return { success: true, message: 'با موفقیت از سامانه خارج شدید' };
  }

  async verifyAccessToken(authHeader?: string): Promise<AuthenticatedUser> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
    }

    const token = authHeader.slice(7).trim();
    let payload: any;
    try {
      payload = this.jwtService.verify(token, {
        secret: process.env.JWT_ACCESS_SECRET || DEFAULT_JWT_ACCESS_SECRET,
      });
    } catch {
      throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
    }

    if (typeof payload?.sid !== 'string' || !payload.sid.trim()) {
      throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
    }
    await this.assertSessionNotRevoked(payload.sid);

    const userState = await this.getUserSessionState(payload.sub);
    if (!userState.isActive) {
      throw new UnauthorizedException('حساب کاربری یافت نشد یا غیرفعال است');
    }

    return this.toAuthenticatedUser(userState);
  }

  async getProfile(userId: string, authHeader?: string): Promise<AuthenticatedUser> {
    if (authHeader?.startsWith('Bearer ')) {
      let payload: Record<string, any>;
      try {
        payload = this.jwtService.verify(authHeader.slice(7).trim(), {
          secret: process.env.JWT_ACCESS_SECRET || DEFAULT_JWT_ACCESS_SECRET,
        });
      } catch {
        throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
      }

      if (typeof payload?.sid !== 'string' || !payload.sid.trim()) {
        throw new UnauthorizedException('لطفاً جهت دسترسی به این بخش وارد سامانه شوید');
      }
      await this.assertSessionNotRevoked(payload.sid);
    }

    const userState = await this.getUserSessionState(userId);
    if (!userState.isActive) {
      throw new UnauthorizedException('حساب کاربری یافت نشد یا غیرفعال است');
    }

    return this.toAuthenticatedUser(userState);
  }
}
