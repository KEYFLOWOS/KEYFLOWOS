import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { REDIS_CLIENT } from './redis.constants';
import type IORedis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: IORedis) {}

  async get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void>;
  async set(key: string, value: string, mode: 'EX' | 'PX', ttl: number): Promise<void>;
  async set(key: string, value: string, modeOrTtl?: number | 'EX' | 'PX', ttl?: number): Promise<void> {
    if (modeOrTtl === 'EX') {
      await this.redis.set(key, value, 'EX', ttl ?? 0);
    } else if (modeOrTtl === 'PX') {
      await this.redis.set(key, value, 'PX', ttl ?? 0);
    } else if (modeOrTtl != null) {
      await this.redis.set(key, value, 'EX', modeOrTtl);
    } else {
      await this.redis.set(key, value);
    }
  }

  async setex(key: string, seconds: number, value: string): Promise<void> {
    await this.redis.set(key, value, 'EX', seconds);
  }

  /**
   * Atomically set `key` only if absent (`SET key value PX ttlMs NX`).
   * Returns `true` when this caller claimed the key, `false` when it already exists.
   */
  async setNx(key: string, value: string, ttlMs: number): Promise<boolean> {
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) {
      throw new RangeError(`RedisService.setNx requires a finite positive ttlMs (received ${String(ttlMs)})`);
    }
    const safeTtlMs = Math.max(1, Math.floor(ttlMs));
    const res = await this.redis.set(key, value, 'PX', safeTtlMs, 'NX');
    return res === 'OK';
  }

  async keys(pattern: string): Promise<string[]> {
    return this.redis.keys(pattern);
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  /**
   * Atomically read and delete a key (single-use consumption for OAuth states/nonces).
   * Uses native Redis `GETDEL` (Redis 6.2+) when supported, falling back to an atomic
   * `MULTI / GET / DEL / EXEC` transaction when `getdel` is unavailable.
   */
  async getDel(key: string): Promise<string | null> {
    const client = this.redis as unknown as {
      getdel?: (k: string) => Promise<string | null>;
      multi?: () => {
        get: (k: string) => unknown;
        del: (k: string) => unknown;
        exec: () => Promise<Array<[Error | null, unknown]> | null>;
      };
      get?: (k: string) => Promise<string | null>;
      del?: (k: string) => Promise<unknown>;
    };
    if (typeof client.getdel === 'function') {
      return client.getdel(key);
    }
    if (typeof client.multi === 'function') {
      const tx = client.multi();
      tx.get(key);
      tx.del(key);
      const results = await tx.exec();
      if (!results || !results[0]) return null;
      const [err, value] = results[0];
      if (err) throw err;
      return typeof value === 'string' ? value : null;
    }
    const value = typeof client.get === 'function' ? await client.get(key) : null;
    if (value !== null && typeof client.del === 'function') {
      await client.del(key);
    }
    return value;
  }

  async getJson<T>(key: string): Promise<T | null> {
    const raw = await this.get(key);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch (__nfErr) { __kfNfLogger.warn(`[redis.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return null;
    }
  }

  async setJson<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.set(key, JSON.stringify(value), ttlSeconds);
  }

  /**
   * Publish a message to a Redis Pub/Sub channel for multi-pod fanout.
   * Returns 0 cleanly when running against a stub/in-memory Redis fallback.
   */
  async publish(channel: string, message: string): Promise<number> {
    const client = this.redis as unknown as {
      publish?: (ch: string, msg: string) => Promise<number>;
    };
    if (typeof client.publish !== 'function') {
      return 0;
    }
    return client.publish(channel, message);
  }

  /**
   * Create a dedicated duplicated Redis subscriber client for Pub/Sub channels
   * (ioredis requires a separate connection once `subscribe()` enters subscriber mode).
   * Returns `null` when running against an in-memory fallback without `duplicate()`.
   */
  createSubscriber(): IORedis | null {
    const client = this.redis as unknown as {
      duplicate?: () => IORedis;
    };
    if (typeof client.duplicate !== 'function') {
      return null;
    }
    return client.duplicate();
  }

  async onModuleDestroy() {
    this.logger.log('Disconnecting Redis client...');
    await this.redis.quit().catch((err: unknown) => {
      this.logger.warn(`Redis quit error: ${err instanceof Error ? err.message : String(err)}`);
    });
  }
}
