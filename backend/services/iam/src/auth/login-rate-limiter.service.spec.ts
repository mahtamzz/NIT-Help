import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RedisService } from '../redis/redis.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import {
  LoginRateLimiterService,
  LoginRateLimitException,
} from './login-rate-limiter.service';

describe('LoginRateLimiterService & AuthController login rate limiting', () => {
  let limiter: LoginRateLimiterService;
  let redisStore: Map<string, { count: number; ttlSeconds: number }>;
  let redisAvailable: boolean;

  const mockRedisService = {
    isAvailable: jest.fn(() => redisAvailable),
    getWithTtl: jest.fn(async (key: string) => {
      if (!redisAvailable) return null;
      const entry = redisStore.get(key);
      if (!entry || entry.ttlSeconds <= 0) return null;
      return { value: String(entry.count), ttlSeconds: entry.ttlSeconds };
    }),
    incrementWithTtl: jest.fn(async (key: string, ttlSeconds: number) => {
      if (!redisAvailable) return null;
      const existing = redisStore.get(key);
      if (existing && existing.ttlSeconds > 0) {
        existing.count += 1;
        return { count: existing.count, ttlSeconds: existing.ttlSeconds };
      }
      redisStore.set(key, { count: 1, ttlSeconds });
      return { count: 1, ttlSeconds };
    }),
    del: jest.fn(async (...keys: string[]) => {
      if (!redisAvailable) return 0;
      let count = 0;
      for (const key of keys) {
        if (redisStore.delete(key)) count += 1;
      }
      return count;
    }),
  };

  beforeEach(async () => {
    redisStore = new Map();
    redisAvailable = true;

    process.env.LOGIN_RATE_LIMIT_ENABLED = 'true';
    process.env.LOGIN_RATE_LIMIT_WINDOW_SECONDS = '600';
    process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS = '3';
    process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX = '5';
    process.env.LOGIN_RATE_LIMIT_IP_MAX = '7';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LoginRateLimiterService,
        { provide: RedisService, useValue: mockRedisService },
      ],
    }).compile();

    limiter = module.get<LoginRateLimiterService>(LoginRateLimiterService);
  });

  afterEach(() => {
    delete process.env.LOGIN_RATE_LIMIT_ENABLED;
    delete process.env.LOGIN_RATE_LIMIT_WINDOW_SECONDS;
    delete process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS;
    delete process.env.LOGIN_RATE_LIMIT_ACCOUNT_MAX;
    delete process.env.LOGIN_RATE_LIMIT_IP_MAX;
    jest.clearAllMocks();
  });

  it('blocks repeated failed attempts for the same IP + nationalId (including Persian digits) and sets TTL', async () => {
    for (let i = 0; i < 3; i += 1) {
      await limiter.assertAllowed('::ffff:10.0.0.5', '0010000008');
      await limiter.recordAttempt('::ffff:10.0.0.5');
      await limiter.recordFailure('10.0.0.5', i === 1 ? '۰۰۱۰۰۰۰۰۰۸' : '0010000008');
    }

    await expect(
      limiter.assertAllowed('10.0.0.5', '۰۰۱۰۰۰۰۰۰۸'),
    ).rejects.toThrow(LoginRateLimitException);

    const pairEntry = redisStore.get(
      LoginRateLimiterService.pairKey('10.0.0.5', '0010000008'),
    );
    expect(pairEntry).toEqual({ count: 3, ttlSeconds: 600 });
  });

  it('blocks distributed brute-force attempts against one account across multiple IPs', async () => {
    for (let i = 1; i <= 5; i += 1) {
      const ip = `192.168.1.${i}`;
      await limiter.assertAllowed(ip, '0010000001');
      await limiter.recordAttempt(ip);
      await limiter.recordFailure(ip, '0010000001');
    }

    await expect(
      limiter.assertAllowed('192.168.1.99', '0010000001'),
    ).rejects.toThrow(LoginRateLimitException);
  });

  it('blocks credential spraying from one IP across different nationalIds', async () => {
    for (let i = 1; i <= 7; i += 1) {
      await limiter.assertAllowed('10.10.10.10', `001000000${i}`);
      await limiter.recordAttempt('10.10.10.10');
    }

    await expect(
      limiter.assertAllowed('10.10.10.10', '0010000099'),
    ).rejects.toThrow(LoginRateLimitException);
  });

  it('resets pair and account failure counters on successful login without resetting IP quota', async () => {
    await limiter.recordAttempt('10.0.0.8');
    await limiter.recordFailure('10.0.0.8', '0010000008');
    await limiter.recordFailure('10.0.0.8', '0010000008');

    await limiter.resetOnSuccess('10.0.0.8', '0010000008');

    expect(
      redisStore.has(LoginRateLimiterService.pairKey('10.0.0.8', '0010000008')),
    ).toBe(false);
    expect(
      redisStore.has(LoginRateLimiterService.accountKey('0010000008')),
    ).toBe(false);
    expect(redisStore.get(LoginRateLimiterService.ipKey('10.0.0.8'))?.count).toBe(1);
  });

  it('allows attempts again after TTL expires', async () => {
    for (let i = 0; i < 3; i += 1) {
      await limiter.recordFailure('10.0.0.9', '0010000008');
    }
    await expect(
      limiter.assertAllowed('10.0.0.9', '0010000008'),
    ).rejects.toThrow(LoginRateLimitException);

    // Simulate Redis TTL expiration
    redisStore.clear();

    await expect(
      limiter.assertAllowed('10.0.0.9', '0010000008'),
    ).resolves.toBeUndefined();
  });

  it('falls back to bounded in-memory rate limiting when Redis is unavailable', async () => {
    redisAvailable = false;

    for (let i = 0; i < 3; i += 1) {
      await limiter.assertAllowed('172.16.0.5', '0010000008');
      await limiter.recordAttempt('172.16.0.5');
      await limiter.recordFailure('172.16.0.5', '0010000008');
    }

    await expect(
      limiter.assertAllowed('172.16.0.5', '0010000008'),
    ).rejects.toThrow(LoginRateLimitException);
  });

  it('integrates with AuthController.login: sets Retry-After header and skips validateUser when blocked', async () => {
    const mockAuthService = {
      validateUser: jest.fn(),
      login: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        LoginRateLimiterService,
        { provide: RedisService, useValue: mockRedisService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    }).compile();

    const controller = module.get<AuthController>(AuthController);

    const makeReq = (ip: string): any => ({
      headers: { 'x-real-ip': ip },
      ip,
      socket: { remoteAddress: ip },
    });
    const makeRes = (): any => ({
      setHeader: jest.fn(),
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    });

    mockAuthService.validateUser.mockRejectedValue(
      new UnauthorizedException('bad credentials'),
    );

    // 3 failed logins hit pairMaxAttempts=3
    for (let i = 0; i < 3; i += 1) {
      await expect(
        controller.login(
          { nationalId: '0010000008', password: 'wrong' },
          makeReq('203.0.113.10'),
          makeRes(),
        ),
      ).rejects.toThrow(UnauthorizedException);
    }

    // 4th attempt must be blocked before validateUser is called, with Retry-After header set
    mockAuthService.validateUser.mockClear();
    const blockedRes = makeRes();
    await expect(
      controller.login(
        { nationalId: '0010000008', password: 'correct-password' },
        makeReq('203.0.113.10'),
        blockedRes,
      ),
    ).rejects.toThrow(LoginRateLimitException);

    expect(mockAuthService.validateUser).not.toHaveBeenCalled();
    expect(blockedRes.setHeader).toHaveBeenCalledWith('Retry-After', '600');
  });
});
