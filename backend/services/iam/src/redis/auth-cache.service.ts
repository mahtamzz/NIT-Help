import { Injectable, Logger } from '@nestjs/common';
import { UserRole } from '@nit-help/shared';
import { parseDurationToMs } from './duration.util';
import { RedisService } from './redis.service';

export type CacheTokenStatus = 'ACTIVE' | 'REVOKED';

export interface CachedRefreshTokenState {
  status: CacheTokenStatus;
  userId: string;
  sessionId: string | null;
  expiresAt: string;
  revokedAt: string | null;
  updatedAt: string;
}

export interface CachedSessionStatus {
  status: CacheTokenStatus;
  userId: string;
  expiresAt: string;
  revokedAt: string | null;
  updatedAt: string;
}

export interface CachedUserSessionState {
  id: string;
  nationalId: string;
  email: string | null;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  departmentId: string | null;
  departmentName: string | null;
  emailPromptDismissed: boolean;
  cachedAt: string;
}

export type CacheLookupResult<T> =
  | { hit: true; data: T }
  | { hit: false; data: null };

export interface CacheStats {
  hits: number;
  misses: number;
  writes: number;
  invalidations: number;
}

const DEFAULT_ACCESS_TTL_MS = 15 * 60 * 1000;
const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

@Injectable()
export class AuthCacheService {
  private readonly logger = new Logger(AuthCacheService.name);
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    writes: 0,
    invalidations: 0,
  };

  constructor(private readonly redis: RedisService) {}

  static refreshTokenKey(tokenHash: string): string {
    return `auth:rt:${tokenHash}`;
  }

  static sessionStatusKey(sessionId: string): string {
    return `auth:session:sid:${sessionId}`;
  }

  static userSessionKey(userId: string): string {
    return `auth:session:user:${userId}`;
  }

  getStats(): CacheStats {
    return { ...this.stats };
  }

  resetStats(): void {
    this.stats = { hits: 0, misses: 0, writes: 0, invalidations: 0 };
  }

  getRefreshTtlMs(): number {
    return parseDurationToMs(process.env.JWT_REFRESH_EXPIRES_IN, DEFAULT_REFRESH_TTL_MS);
  }

  getSessionStateTtlSeconds(): number {
    const configured = Number(process.env.REDIS_SESSION_TTL_SECONDS);
    if (Number.isFinite(configured) && configured > 0) {
      return Math.floor(configured);
    }
    const accessTtlMs = parseDurationToMs(
      process.env.JWT_ACCESS_EXPIRES_IN,
      DEFAULT_ACCESS_TTL_MS,
    );
    return Math.max(1, Math.ceil(accessTtlMs / 1000));
  }

  computeRemainingTtlSeconds(expiresAt: Date): number | null {
    const remainingMs = expiresAt.getTime() - Date.now();
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
      return null;
    }
    return Math.max(1, Math.ceil(remainingMs / 1000));
  }

  private async getJson<T>(key: string, label: string): Promise<CacheLookupResult<T>> {
    const raw = await this.redis.get(key);
    if (!raw) {
      this.stats.misses += 1;
      this.logger.debug(`Cache MISS [${label}] (${key})`);
      return { hit: false, data: null };
    }

    try {
      const parsed = JSON.parse(raw) as T;
      this.stats.hits += 1;
      this.logger.debug(`Cache HIT [${label}] (${key})`);
      return { hit: true, data: parsed };
    } catch {
      this.stats.misses += 1;
      this.logger.warn(`Corrupted cache JSON [${label}] (${key}); treating as miss`);
      return { hit: false, data: null };
    }
  }

  private async setJson(
    key: string,
    value: unknown,
    ttlSeconds: number,
    label: string,
  ): Promise<void> {
    const ok = await this.redis.set(key, JSON.stringify(value), ttlSeconds);
    if (ok) {
      this.stats.writes += 1;
      this.logger.debug(`Cache WRITE [${label}] (${key}) TTL=${ttlSeconds}s`);
    }
  }

  async getRefreshTokenState(
    tokenHash: string,
  ): Promise<CacheLookupResult<CachedRefreshTokenState>> {
    return this.getJson<CachedRefreshTokenState>(
      AuthCacheService.refreshTokenKey(tokenHash),
      'refresh-token',
    );
  }

  async setRefreshTokenActive(
    tokenHash: string,
    params: { userId: string; sessionId?: string | null; expiresAt: Date },
  ): Promise<void> {
    const ttlSeconds = this.computeRemainingTtlSeconds(params.expiresAt);
    if (!ttlSeconds) {
      return;
    }

    const payload: CachedRefreshTokenState = {
      status: 'ACTIVE',
      userId: params.userId,
      sessionId: params.sessionId ?? null,
      expiresAt: params.expiresAt.toISOString(),
      revokedAt: null,
      updatedAt: new Date().toISOString(),
    };
    await this.setJson(
      AuthCacheService.refreshTokenKey(tokenHash),
      payload,
      ttlSeconds,
      'refresh-token:active',
    );
  }

  async setRefreshTokenRevoked(
    tokenHash: string,
    params: {
      userId: string;
      sessionId?: string | null;
      expiresAt: Date;
      revokedAt?: Date;
    },
  ): Promise<void> {
    const ttlSeconds = this.computeRemainingTtlSeconds(params.expiresAt);
    if (!ttlSeconds) {
      return;
    }

    const payload: CachedRefreshTokenState = {
      status: 'REVOKED',
      userId: params.userId,
      sessionId: params.sessionId ?? null,
      expiresAt: params.expiresAt.toISOString(),
      revokedAt: (params.revokedAt ?? new Date()).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await this.setJson(
      AuthCacheService.refreshTokenKey(tokenHash),
      payload,
      ttlSeconds,
      'refresh-token:revoked',
    );
  }

  async getSessionStatus(sessionId: string): Promise<CacheLookupResult<CachedSessionStatus>> {
    return this.getJson<CachedSessionStatus>(
      AuthCacheService.sessionStatusKey(sessionId),
      'session-status',
    );
  }

  async setSessionActive(
    sessionId: string,
    params: { userId: string; expiresAt: Date },
  ): Promise<void> {
    const ttlSeconds = this.computeRemainingTtlSeconds(params.expiresAt);
    if (!ttlSeconds) {
      return;
    }

    const payload: CachedSessionStatus = {
      status: 'ACTIVE',
      userId: params.userId,
      expiresAt: params.expiresAt.toISOString(),
      revokedAt: null,
      updatedAt: new Date().toISOString(),
    };
    await this.setJson(
      AuthCacheService.sessionStatusKey(sessionId),
      payload,
      ttlSeconds,
      'session-status:active',
    );
  }

  async setSessionRevoked(
    sessionId: string,
    params: { userId: string; expiresAt: Date; revokedAt?: Date },
  ): Promise<void> {
    const ttlSeconds = this.computeRemainingTtlSeconds(params.expiresAt);
    if (!ttlSeconds) {
      return;
    }

    const payload: CachedSessionStatus = {
      status: 'REVOKED',
      userId: params.userId,
      expiresAt: params.expiresAt.toISOString(),
      revokedAt: (params.revokedAt ?? new Date()).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    await this.setJson(
      AuthCacheService.sessionStatusKey(sessionId),
      payload,
      ttlSeconds,
      'session-status:revoked',
    );
  }

  async getUserSessionState(
    userId: string,
  ): Promise<CacheLookupResult<CachedUserSessionState>> {
    return this.getJson<CachedUserSessionState>(
      AuthCacheService.userSessionKey(userId),
      'user-session',
    );
  }

  async setUserSessionState(
    userId: string,
    state: Omit<CachedUserSessionState, 'cachedAt'>,
  ): Promise<void> {
    const ttlSeconds = this.getSessionStateTtlSeconds();
    const payload: CachedUserSessionState = {
      ...state,
      cachedAt: new Date().toISOString(),
    };
    await this.setJson(
      AuthCacheService.userSessionKey(userId),
      payload,
      ttlSeconds,
      'user-session',
    );
  }

  async invalidateUserSessionState(userId: string): Promise<void> {
    const key = AuthCacheService.userSessionKey(userId);
    const deleted = await this.redis.del(key);
    this.stats.invalidations += 1;
    this.logger.debug(`Cache INVALIDATE [user-session] (${key}) deleted=${deleted}`);
  }

  async invalidateUsersSessionState(userIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return;
    }
    const keys = uniqueIds.map((id) => AuthCacheService.userSessionKey(id));
    const deleted = await this.redis.del(...keys);
    this.stats.invalidations += uniqueIds.length;
    this.logger.debug(
      `Cache INVALIDATE [user-session:batch] count=${uniqueIds.length} deleted=${deleted}`,
    );
  }

  async revokeRefreshTokensBatch(
    tokens: Array<{ id: string; userId: string; tokenHash: string; expiresAt: Date }>,
    revokedAt: Date = new Date(),
  ): Promise<void> {
    if (tokens.length === 0) {
      return;
    }
    await Promise.all(
      tokens.flatMap((token) => [
        this.setRefreshTokenRevoked(token.tokenHash, {
          userId: token.userId,
          sessionId: token.id,
          expiresAt: token.expiresAt,
          revokedAt,
        }),
        this.setSessionRevoked(token.id, {
          userId: token.userId,
          expiresAt: token.expiresAt,
          revokedAt,
        }),
      ]),
    );
    this.stats.invalidations += tokens.length;
  }
}
