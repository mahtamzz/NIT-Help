import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private readonly disabled = process.env.DISABLE_REDIS === 'true';

  async onModuleInit(): Promise<void> {
    if (this.disabled) {
      this.logger.log('Redis cache disabled via DISABLE_REDIS=true');
      return;
    }

    const client = this.createClient();
    this.client = client;

    try {
      await client.connect();
    } catch (error: any) {
      this.logger.warn(
        `Initial Redis connection failed (${error?.message || error}); continuing with PostgreSQL fallback`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) {
      return;
    }
    const client = this.client;
    this.client = null;
    try {
      await client.quit();
    } catch {
      client.disconnect();
    }
  }

  private createClient(): Redis {
    const redisUrl = process.env.REDIS_URL;
    const commonOptions = {
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      connectTimeout: 1500,
      retryStrategy: (times: number) => Math.min(times * 500, 5000),
    };

    const client = redisUrl
      ? new Redis(redisUrl, commonOptions)
      : new Redis({
          host: process.env.REDIS_HOST || '127.0.0.1',
          port: Number(process.env.REDIS_PORT || 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          db: Number(process.env.REDIS_DB || 0),
          ...commonOptions,
        });

    client.on('connect', () => {
      this.logger.log('Connected to Redis cache');
    });

    client.on('ready', () => {
      this.logger.log('Redis client ready');
    });

    client.on('error', (err) => {
      this.logger.warn(`Redis error: ${err?.message || err}`);
    });

    client.on('end', () => {
      this.logger.warn('Redis connection closed');
    });

    return client;
  }

  isAvailable(): boolean {
    return !this.disabled && Boolean(this.client && this.client.status === 'ready');
  }

  async get(key: string): Promise<string | null> {
    if (!this.isAvailable()) {
      return null;
    }
    try {
      return await this.client!.get(key);
    } catch (error: any) {
      this.logger.warn(`Redis GET failed for key "${key}": ${error?.message || error}`);
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds: number): Promise<boolean> {
    if (!this.isAvailable() || !Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
      return false;
    }
    const normalizedTtl = Math.max(1, Math.floor(ttlSeconds));
    try {
      const result = await this.client!.set(key, value, 'EX', normalizedTtl);
      return result === 'OK';
    } catch (error: any) {
      this.logger.warn(`Redis SET failed for key "${key}": ${error?.message || error}`);
      return false;
    }
  }

  async del(...keys: string[]): Promise<number> {
    const filtered = keys.filter(Boolean);
    if (!this.isAvailable() || filtered.length === 0) {
      return 0;
    }
    try {
      return await this.client!.del(...filtered);
    } catch (error: any) {
      this.logger.warn(`Redis DEL failed for keys "${filtered.join(', ')}": ${error?.message || error}`);
      return 0;
    }
  }

  async ping(): Promise<boolean> {
    if (!this.isAvailable()) {
      return false;
    }
    try {
      return (await this.client!.ping()) === 'PONG';
    } catch {
      return false;
    }
  }
}
