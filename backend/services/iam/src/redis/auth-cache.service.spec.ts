import { UserRole } from '@nit-help/shared';
import { AuthCacheService } from './auth-cache.service';
import { parseDurationToMs } from './duration.util';
import { RedisService } from './redis.service';

describe('AuthCacheService & DurationUtil', () => {
  let cache: AuthCacheService;
  let store: Map<string, { value: string; ttl: number }>;
  let mockRedis: jest.Mocked<Pick<RedisService, 'get' | 'set' | 'del' | 'isAvailable'>>;

  beforeEach(() => {
    store = new Map();
    mockRedis = {
      isAvailable: jest.fn(() => true),
      get: jest.fn(async (key: string) => store.get(key)?.value ?? null),
      set: jest.fn(async (key: string, value: string, ttl: number) => {
        store.set(key, { value, ttl });
        return true;
      }),
      del: jest.fn(async (...keys: string[]) => {
        let count = 0;
        for (const key of keys) {
          if (store.delete(key)) count += 1;
        }
        return count;
      }),
    };

    cache = new AuthCacheService(mockRedis as unknown as RedisService);
  });

  it('parses JWT duration strings into milliseconds', () => {
    expect(parseDurationToMs('15m', 1000)).toBe(15 * 60 * 1000);
    expect(parseDurationToMs('7d', 1000)).toBe(7 * 24 * 60 * 60 * 1000);
    expect(parseDurationToMs('2h', 1000)).toBe(2 * 60 * 60 * 1000);
    expect(parseDurationToMs('30s', 1000)).toBe(30 * 1000);
    expect(parseDurationToMs('900', 1000)).toBe(900 * 1000);
    expect(parseDurationToMs('invalid', 1234)).toBe(1234);
  });

  it('tracks cache hits, misses, writes, and invalidations', async () => {
    const expiresAt = new Date(Date.now() + 120_000);

    const miss = await cache.getRefreshTokenState('hash-1');
    expect(miss).toEqual({ hit: false, data: null });

    await cache.setRefreshTokenActive('hash-1', {
      userId: 'u-1',
      sessionId: 'sid-1',
      expiresAt,
    });

    const hit = await cache.getRefreshTokenState('hash-1');
    expect(hit.hit).toBe(true);
    expect(hit.data?.status).toBe('ACTIVE');
    expect(hit.data?.sessionId).toBe('sid-1');

    const stored = store.get(AuthCacheService.refreshTokenKey('hash-1'));
    expect(stored?.ttl).toBeGreaterThan(110);
    expect(stored?.ttl).toBeLessThanOrEqual(120);

    await cache.setRefreshTokenRevoked('hash-1', {
      userId: 'u-1',
      sessionId: 'sid-1',
      expiresAt,
    });
    const revokedHit = await cache.getRefreshTokenState('hash-1');
    expect(revokedHit.hit).toBe(true);
    expect(revokedHit.data?.status).toBe('REVOKED');

    expect(cache.getStats()).toEqual({
      hits: 2,
      misses: 1,
      writes: 2,
      invalidations: 0,
    });
  });

  it('skips writing refresh token or session entries that are already expired', async () => {
    const expired = new Date(Date.now() - 5_000);
    await cache.setRefreshTokenActive('expired-hash', {
      userId: 'u-1',
      sessionId: 'sid-expired',
      expiresAt: expired,
    });
    await cache.setSessionActive('sid-expired', {
      userId: 'u-1',
      expiresAt: expired,
    });

    expect(mockRedis.set).not.toHaveBeenCalled();
  });

  it('caches and invalidates user session state with TTL', async () => {
    await cache.setUserSessionState('u-1', {
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری',
      role: UserRole.STUDENT,
      isActive: true,
      departmentId: null,
      departmentName: null,
      emailPromptDismissed: false,
    });

    const hit = await cache.getUserSessionState('u-1');
    expect(hit.hit).toBe(true);
    expect(hit.data?.fullName).toBe('علی اکبری');

    await cache.invalidateUserSessionState('u-1');
    const afterInvalidate = await cache.getUserSessionState('u-1');
    expect(afterInvalidate.hit).toBe(false);
    expect(cache.getStats().invalidations).toBe(1);
  });

  it('revokes batch refresh tokens and sessions in Redis', async () => {
    const expiresAt = new Date(Date.now() + 60_000);
    await cache.revokeRefreshTokensBatch([
      { id: 'sid-1', userId: 'u-1', tokenHash: 'h-1', expiresAt },
      { id: 'sid-2', userId: 'u-1', tokenHash: 'h-2', expiresAt },
    ]);

    expect((await cache.getRefreshTokenState('h-1')).data?.status).toBe('REVOKED');
    expect((await cache.getRefreshTokenState('h-2')).data?.status).toBe('REVOKED');
    expect((await cache.getSessionStatus('sid-1')).data?.status).toBe('REVOKED');
    expect((await cache.getSessionStatus('sid-2')).data?.status).toBe('REVOKED');
  });
});
