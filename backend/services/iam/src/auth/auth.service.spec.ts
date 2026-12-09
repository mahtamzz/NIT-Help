import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { EVENT_PATTERNS, EventBusService } from '@nit-help/microservice-common';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { UserRole } from '../../node_modules/.prisma/iam-client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthCacheService } from '../redis/auth-cache.service';
import { RedisService } from '../redis/redis.service';
import { AuthService } from './auth.service';

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

describe('AuthService (IAM Microservice)', () => {
  let service: AuthService;
  let authCache: AuthCacheService;
  let redisStore: Map<string, { value: string; ttlSeconds: number }>;
  let redisAvailable: boolean;

  const mockPrisma = {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    departmentReplica: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
    },
  };

  const mockJwtService = {
    sign: jest.fn(),
    verify: jest.fn(),
    decode: jest.fn(),
  };

  const mockEventBus = {
    publish: jest.fn(),
  };

  const mockRedisService = {
    isAvailable: jest.fn(() => redisAvailable),
    get: jest.fn(async (key: string) => {
      if (!redisAvailable) return null;
      return redisStore.get(key)?.value ?? null;
    }),
    set: jest.fn(async (key: string, value: string, ttlSeconds: number) => {
      if (!redisAvailable) return false;
      redisStore.set(key, { value, ttlSeconds });
      return true;
    }),
    del: jest.fn(async (...keys: string[]) => {
      if (!redisAvailable) return 0;
      let deleted = 0;
      for (const key of keys) {
        if (redisStore.delete(key)) deleted += 1;
      }
      return deleted;
    }),
  };

  beforeEach(async () => {
    redisStore = new Map();
    redisAvailable = true;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        AuthCacheService,
        { provide: RedisService, useValue: mockRedisService },
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
        { provide: EventBusService, useValue: mockEventBus },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    authCache = module.get<AuthCacheService>(AuthCacheService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('rejects inactive accounts during validateUser', async () => {
    const hash = await bcrypt.hash('Secret@123', 4);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      passwordHash: hash,
      isActive: false,
      role: UserRole.STUDENT,
    });

    await expect(service.validateUser('0010000008', 'Secret@123')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('normalizes Persian digits and authenticates student with null email via nationalId', async () => {
    const hash = await bcrypt.hash('Student@123456', 4);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری',
      passwordHash: hash,
      isActive: true,
      role: UserRole.STUDENT,
      emailPromptDismissed: false,
    });

    const user = await service.validateUser('۰۰۱۰۰۰۰۰۰۸', 'Student@123456');
    expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({
      where: { nationalId: '0010000008' },
    });
    expect(user.id).toBe('u-1');
    expect(user.email).toBeNull();
  });

  it('issues tokens, stores rotated refresh token hash, and publishes auth.logged_in event', async () => {
    mockPrisma.departmentReplica.findUnique.mockResolvedValue({
      id: 'dept-1',
      name: 'IT',
    });
    mockJwtService.sign
      .mockReturnValueOnce('access-token-123')
      .mockReturnValueOnce('refresh-token-456');

    const mockRes: any = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };

    const user = {
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری',
      role: UserRole.STUDENT,
      departmentId: 'dept-1',
      emailPromptDismissed: false,
    };

    const result = await service.login(user, mockRes);

    expect(result.accessToken).toBe('access-token-123');
    expect(result.user.nationalId).toBe('0010000008');
    expect(result.user.email).toBeNull();
    expect(result.user.departmentName).toBe('IT');
    expect(mockPrisma.refreshToken.create).toHaveBeenCalledTimes(1);
    expect(mockRes.cookie).toHaveBeenCalledWith(
      'refreshToken',
      'refresh-token-456',
      expect.objectContaining({ httpOnly: true, path: '/api/auth' }),
    );
    expect(mockEventBus.publish).toHaveBeenCalledWith(
      EVENT_PATTERNS.AUTH_LOGGED_IN,
      expect.objectContaining({ userId: 'u-1', nationalId: '0010000008' }),
    );
  });

  it('rejects reused revoked refresh tokens', async () => {
    mockJwtService.verify.mockReturnValue({ sub: 'u-1' });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const mockRes: any = { cookie: jest.fn() };
    await expect(service.refresh('old-refresh-token', mockRes)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifies access token for Nginx auth_request and rejects deactivated users', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: 'sid-active' });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'sid-active',
      userId: 'u-1',
      expiresAt,
      revokedAt: null,
    });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری',
      role: UserRole.STUDENT,
      departmentId: null,
      emailPromptDismissed: false,
      isActive: true,
    });

    const verified = await service.verifyAccessToken('Bearer access-token-123');
    expect(verified.id).toBe('u-1');
    expect(verified.role).toBe(UserRole.STUDENT);

    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u-1',
      isActive: false,
    });
    await authCache.invalidateUserSessionState('u-1');
    await expect(service.verifyAccessToken('Bearer access-token-123')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('rejects access tokens that lack a session ID (sid)', async () => {
    mockJwtService.verify.mockReturnValue({ sub: 'u-1' });
    await expect(service.verifyAccessToken('Bearer legacy-no-sid')).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('populates Redis cache on login and serves verifyAccessToken from Redis cache hit without hitting PostgreSQL', async () => {
    mockPrisma.departmentReplica.findUnique.mockResolvedValue({
      id: 'dept-1',
      name: 'IT',
    });
    mockJwtService.sign
      .mockReturnValueOnce('access-token-1')
      .mockReturnValueOnce('refresh-token-1');

    const mockRes: any = { cookie: jest.fn(), clearCookie: jest.fn() };
    const user = {
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری',
      role: UserRole.STUDENT,
      departmentId: 'dept-1',
      emailPromptDismissed: false,
      isActive: true,
    };

    await service.login(user, mockRes);

    const createCall = mockPrisma.refreshToken.create.mock.calls[0][0];
    const sessionId = createCall.data.id;
    expect(sessionId).toBeDefined();

    // Verify Redis has cached refresh token, session status, and user session state with TTLs
    const rtEntry = redisStore.get(
      AuthCacheService.refreshTokenKey(hashToken('refresh-token-1')),
    );
    expect(rtEntry).toBeDefined();
    expect(JSON.parse(rtEntry!.value).status).toBe('ACTIVE');
    expect(rtEntry!.ttlSeconds).toBeGreaterThan(0);

    const sidEntry = redisStore.get(AuthCacheService.sessionStatusKey(sessionId));
    expect(sidEntry).toBeDefined();
    expect(JSON.parse(sidEntry!.value).status).toBe('ACTIVE');

    const userEntry = redisStore.get(AuthCacheService.userSessionKey('u-1'));
    expect(userEntry).toBeDefined();
    expect(userEntry!.ttlSeconds).toBeGreaterThan(0);

    // Clear Prisma call counts and verify access token -> must be served purely from Redis Cache Hit
    mockPrisma.user.findUnique.mockClear();
    mockPrisma.refreshToken.findUnique.mockClear();
    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: sessionId });

    const verified = await service.verifyAccessToken('Bearer access-token-1');
    expect(verified.id).toBe('u-1');
    expect(verified.departmentName).toBe('IT');
    expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.refreshToken.findUnique).not.toHaveBeenCalled();
  });

  it('rejects revoked refresh token immediately via Redis Cache Hit without hitting PostgreSQL', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const rtHash = hashToken('revoked-rt');

    await authCache.setRefreshTokenRevoked(rtHash, {
      userId: 'u-1',
      sessionId: 'sid-revoked',
      expiresAt,
    });
    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: 'sid-revoked' });

    const mockRes: any = { cookie: jest.fn() };
    await expect(service.refresh('revoked-rt', mockRes)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockPrisma.refreshToken.findUnique).not.toHaveBeenCalled();
    expect(mockPrisma.refreshToken.updateMany).not.toHaveBeenCalled();
  });

  it('prevents revoked tokens from becoming valid again after Redis restart or cache eviction (PostgreSQL source of truth)', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const rtHash = hashToken('logged-out-rt');

    // 1. User logs out -> stored in PG and cached as REVOKED in Redis
    mockJwtService.decode.mockReturnValue({
      sub: 'u-1',
      sid: 'sid-1',
      exp: Math.floor(expiresAt.getTime() / 1000),
    });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'sid-1',
      userId: 'u-1',
      tokenHash: rtHash,
      expiresAt,
      revokedAt: null,
    });
    mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const mockRes: any = { cookie: jest.fn(), clearCookie: jest.fn() };
    await service.logout('logged-out-rt', mockRes);

    expect(
      JSON.parse(redisStore.get(AuthCacheService.refreshTokenKey(rtHash))!.value).status,
    ).toBe('REVOKED');
    expect(
      JSON.parse(redisStore.get(AuthCacheService.sessionStatusKey('sid-1'))!.value).status,
    ).toBe('REVOKED');

    // 2. Simulate Redis restart / full cache eviction
    redisStore.clear();

    // 3. Replay revoked refresh token -> Cache Miss -> must fall back to PostgreSQL & reject + repopulate cache
    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: 'sid-1' });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'sid-1',
      userId: 'u-1',
      tokenHash: rtHash,
      expiresAt,
      revokedAt: new Date(),
    });

    await expect(service.refresh('logged-out-rt', mockRes)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(mockPrisma.refreshToken.findUnique).toHaveBeenCalledWith({
      where: { tokenHash: rtHash },
    });
    // Cache repopulated as REVOKED so subsequent replay is a Cache Hit
    expect(
      JSON.parse(redisStore.get(AuthCacheService.refreshTokenKey(rtHash))!.value).status,
    ).toBe('REVOKED');

    // 4. Replay revoked access token with sid after eviction -> Cache Miss -> PG rejects & repopulates
    redisStore.clear();
    await expect(service.verifyAccessToken('Bearer old-access-token')).rejects.toThrow(
      UnauthorizedException,
    );
    expect(
      JSON.parse(redisStore.get(AuthCacheService.sessionStatusKey('sid-1'))!.value).status,
    ).toBe('REVOKED');
  });

  it('repairs stale ACTIVE cache if PostgreSQL already revoked the refresh token', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const rtHash = hashToken('stale-active-rt');

    await authCache.setRefreshTokenActive(rtHash, {
      userId: 'u-1',
      sessionId: 'sid-stale',
      expiresAt,
    });

    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: 'sid-stale' });
    // Atomic rotation fails because PG already marked it revoked
    mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'sid-stale',
      userId: 'u-1',
      tokenHash: rtHash,
      expiresAt,
      revokedAt: new Date(),
    });

    const mockRes: any = { cookie: jest.fn() };
    await expect(service.refresh('stale-active-rt', mockRes)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(
      JSON.parse(redisStore.get(AuthCacheService.refreshTokenKey(rtHash))!.value).status,
    ).toBe('REVOKED');
  });

  it('rotates active refresh token, marks old token revoked in Redis, and continues working when Redis is down', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const rtHash = hashToken('valid-rt');

    await authCache.setRefreshTokenActive(rtHash, {
      userId: 'u-1',
      sessionId: 'sid-old',
      expiresAt,
    });

    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: 'sid-old' });
    mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u-1',
      nationalId: '0010000008',
      email: null,
      fullName: 'علی اکبری',
      role: UserRole.STUDENT,
      departmentId: null,
      emailPromptDismissed: false,
      isActive: true,
    });
    mockJwtService.sign
      .mockReturnValueOnce('new-access-token')
      .mockReturnValueOnce('new-refresh-token');

    const mockRes: any = { cookie: jest.fn() };
    const refreshed = await service.refresh('valid-rt', mockRes);

    expect(refreshed.accessToken).toBe('new-access-token');
    expect(
      JSON.parse(redisStore.get(AuthCacheService.refreshTokenKey(rtHash))!.value).status,
    ).toBe('REVOKED');

    // Simulate Redis outage -> verifyAccessToken must fall back cleanly to PostgreSQL
    redisAvailable = false;
    mockJwtService.verify.mockReturnValue({ sub: 'u-1', sid: 'sid-new' });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'sid-new',
      userId: 'u-1',
      expiresAt,
      revokedAt: null,
    });
    const verified = await service.verifyAccessToken('Bearer new-access-token');
    expect(verified.id).toBe('u-1');
  });

  it('revokes session and underlying refresh token on logout using only Authorization Bearer header when cookie is absent', async () => {
    const expiresAt = new Date(Date.now() + 300_000);
    const rtHash = hashToken('hidden-rt');

    mockJwtService.verify.mockReturnValue({
      sub: 'u-1',
      sid: 'sid-bearer-only',
      exp: Math.floor(expiresAt.getTime() / 1000),
    });
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'sid-bearer-only',
      userId: 'u-1',
      tokenHash: rtHash,
      expiresAt,
      revokedAt: null,
    });
    mockPrisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });

    const mockRes: any = { clearCookie: jest.fn() };
    await service.logout(undefined, mockRes, 'Bearer access-token-only');

    expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'sid-bearer-only', revokedAt: null },
      }),
    );
    expect(
      JSON.parse(redisStore.get(AuthCacheService.sessionStatusKey('sid-bearer-only'))!.value)
        .status,
    ).toBe('REVOKED');
    expect(
      JSON.parse(redisStore.get(AuthCacheService.refreshTokenKey(rtHash))!.value).status,
    ).toBe('REVOKED');

    // Immediate rejection on verifyAccessToken and getProfile
    await expect(
      service.verifyAccessToken('Bearer access-token-only'),
    ).rejects.toThrow(UnauthorizedException);
    await expect(
      service.getProfile('u-1', 'Bearer access-token-only'),
    ).rejects.toThrow(UnauthorizedException);
  });
});
