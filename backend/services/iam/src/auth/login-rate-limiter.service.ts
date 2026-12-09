import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { normalizeNationalId } from './national-id.util';

export class LoginRateLimitException extends HttpException {
  constructor(public readonly retryAfterSeconds: number) {
    super(
      {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        message: `تعداد تلاش‌های ورود بیش از حد مجاز است. لطفاً پس از ${retryAfterSeconds} ثانیه دوباره تلاش کنید`,
        retryAfterSeconds,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

export interface LoginRateLimitConfig {
  enabled: boolean;
  windowSeconds: number;
  pairMaxAttempts: number;
  accountMaxAttempts: number;
  ipMaxAttempts: number;
}

interface FallbackBucket {
  count: number;
  expiresAt: number;
}

const DEFAULT_WINDOW_SECONDS = 900; // 15 minutes
const DEFAULT_PAIR_MAX = 5;
const DEFAULT_ACCOUNT_MAX = 10;
const DEFAULT_IP_MAX = 20;
const MAX_FALLBACK_ENTRIES = 10_000;

@Injectable()
export class LoginRateLimiterService {
  private readonly logger = new Logger(LoginRateLimiterService.name);
  private readonly fallbackBuckets = new Map<string, FallbackBucket>();

  constructor(private readonly redis: RedisService) {}

  static ipKey(ip: string): string {
    return `auth:rl:login:ip:${ip}`;
  }

  static pairKey(ip: string, nationalId: string): string {
    return `auth:rl:login:pair:${ip}:${nationalId}`;
  }

  static accountKey(nationalId: string): string {
    return `auth:rl:login:acct:${nationalId}`;
  }

  getConfig(): LoginRateLimitConfig {
    return {
      enabled: process.env.LOGIN_RATE_LIMIT_ENABLED !== 'false',
      windowSeconds: this.parsePositiveInt(
        process.env.LOGIN_RATE_LIMIT_WINDOW_SECONDS,
        DEFAULT_WINDOW_SECONDS,
      ),
      pairMaxAttempts: this.parsePositiveInt(
        process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS,
        DEFAULT_PAIR_MAX,
      ),
      accountMaxAttempts: this.parsePositiveInt(
        process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX,
        DEFAULT_ACCOUNT_MAX,
      ),
      ipMaxAttempts: this.parsePositiveInt(
        process.env.LOGIN_RATE_LIMIT_IP_MAX,
        DEFAULT_IP_MAX,
      ),
    };
  }

  normalizeIp(rawIp?: string): string {
    const trimmed = (rawIp || '').trim().toLowerCase();
    if (!trimmed) {
      return 'unknown';
    }
    return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  }

  /**
   * Checks IP, (IP + nationalId), and per-account rate-limit counters before running bcrypt.
   */
  async assertAllowed(rawIp: string, rawNationalId: string): Promise<void> {
    const cfg = this.getConfig();
    if (!cfg.enabled) {
      return;
    }

    const ip = this.normalizeIp(rawIp);
    const nationalId = normalizeNationalId(rawNationalId);

    const checks: Array<Promise<{ count: number; ttlSeconds: number } | null>> = [
      this.getCountAndTtl(LoginRateLimiterService.ipKey(ip)),
    ];
    const limits: number[] = [cfg.ipMaxAttempts];

    if (nationalId) {
      checks.push(
        this.getCountAndTtl(LoginRateLimiterService.pairKey(ip, nationalId)),
        this.getCountAndTtl(LoginRateLimiterService.accountKey(nationalId)),
      );
      limits.push(cfg.pairMaxAttempts, cfg.accountMaxAttempts);
    }

    const results = await Promise.all(checks);
    let maxRetryAfter = 0;

    for (let i = 0; i < results.length; i += 1) {
      const entry = results[i];
      if (entry && entry.count >= limits[i]) {
        maxRetryAfter = Math.max(maxRetryAfter, entry.ttlSeconds);
      }
    }

    if (maxRetryAfter > 0) {
      this.logger.warn(
        `Login rate limit blocked (ip=${ip}, hasNationalId=${Boolean(nationalId)}, retryAfter=${maxRetryAfter}s)`,
      );
      throw new LoginRateLimitException(maxRetryAfter);
    }
  }

  /**
   * Records a login endpoint attempt for the source IP and enforces ipMaxAttempts atomically.
   */
  async recordAttempt(rawIp: string): Promise<void> {
    const cfg = this.getConfig();
    if (!cfg.enabled) {
      return;
    }

    const ip = this.normalizeIp(rawIp);
    const result = await this.incrementWithTtl(
      LoginRateLimiterService.ipKey(ip),
      cfg.windowSeconds,
    );

    if (result.count > cfg.ipMaxAttempts) {
      this.logger.warn(
        `Login IP rate limit exceeded (ip=${ip}, count=${result.count}, retryAfter=${result.ttlSeconds}s)`,
      );
      throw new LoginRateLimitException(result.ttlSeconds);
    }
  }

  /**
   * Records a failed credential attempt for both (IP + nationalId) and per-account keys.
   */
  async recordFailure(rawIp: string, rawNationalId: string): Promise<void> {
    const cfg = this.getConfig();
    if (!cfg.enabled) {
      return;
    }

    const ip = this.normalizeIp(rawIp);
    const nationalId = normalizeNationalId(rawNationalId);
    if (!nationalId) {
      return;
    }

    await Promise.all([
      this.incrementWithTtl(
        LoginRateLimiterService.pairKey(ip, nationalId),
        cfg.windowSeconds,
      ),
      this.incrementWithTtl(
        LoginRateLimiterService.accountKey(nationalId),
        cfg.windowSeconds,
      ),
    ]);
  }

  /**
   * Invalidates failure counters for the user after a successful login.
   * Deliberately preserves the per-IP counter so an attacker cannot reset IP quotas via their own account.
   */
  async resetOnSuccess(rawIp: string, rawNationalId: string): Promise<void> {
    const cfg = this.getConfig();
    if (!cfg.enabled) {
      return;
    }

    const ip = this.normalizeIp(rawIp);
    const nationalId = normalizeNationalId(rawNationalId);
    if (!nationalId) {
      return;
    }

    await this.deleteKeys(
      LoginRateLimiterService.pairKey(ip, nationalId),
      LoginRateLimiterService.accountKey(nationalId),
    );
  }

  private parsePositiveInt(raw: string | undefined, fallback: number): number {
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
  }

  private async getCountAndTtl(
    key: string,
  ): Promise<{ count: number; ttlSeconds: number } | null> {
    if (this.redis.isAvailable()) {
      const entry = await this.redis.getWithTtl(key);
      if (entry) {
        const count = Number(entry.value);
        if (Number.isFinite(count) && count > 0) {
          return { count, ttlSeconds: entry.ttlSeconds };
        }
      }
      return null;
    }

    return this.getFallbackCountAndTtl(key);
  }

  private async incrementWithTtl(
    key: string,
    ttlSeconds: number,
  ): Promise<{ count: number; ttlSeconds: number }> {
    if (this.redis.isAvailable()) {
      const res = await this.redis.incrementWithTtl(key, ttlSeconds);
      if (res) {
        return res;
      }
    }

    return this.incrementFallback(key, ttlSeconds);
  }

  private async deleteKeys(...keys: string[]): Promise<void> {
    if (this.redis.isAvailable()) {
      await this.redis.del(...keys);
    }
    for (const key of keys) {
      this.fallbackBuckets.delete(key);
    }
  }

  private pruneFallbackBuckets(now: number): void {
    for (const [k, bucket] of this.fallbackBuckets.entries()) {
      if (bucket.expiresAt <= now) {
        this.fallbackBuckets.delete(k);
      }
    }
    if (this.fallbackBuckets.size >= MAX_FALLBACK_ENTRIES) {
      const oldestKey = this.fallbackBuckets.keys().next().value;
      if (oldestKey) {
        this.fallbackBuckets.delete(oldestKey);
      }
    }
  }

  private getFallbackCountAndTtl(
    key: string,
  ): { count: number; ttlSeconds: number } | null {
    const now = Date.now();
    const bucket = this.fallbackBuckets.get(key);
    if (!bucket) {
      return null;
    }
    if (bucket.expiresAt <= now) {
      this.fallbackBuckets.delete(key);
      return null;
    }
    return {
      count: bucket.count,
      ttlSeconds: Math.max(1, Math.ceil((bucket.expiresAt - now) / 1000)),
    };
  }

  private incrementFallback(
    key: string,
    ttlSeconds: number,
  ): { count: number; ttlSeconds: number } {
    const now = Date.now();
    const existing = this.fallbackBuckets.get(key);
    if (existing && existing.expiresAt > now) {
      existing.count += 1;
      return {
        count: existing.count,
        ttlSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
      };
    }

    this.pruneFallbackBuckets(now);
    const expiresAt = now + ttlSeconds * 1000;
    this.fallbackBuckets.set(key, { count: 1, expiresAt });
    return { count: 1, ttlSeconds };
  }
}
