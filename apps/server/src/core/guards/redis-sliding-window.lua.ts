import { randomBytes } from 'node:crypto';
import { HttpException, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import type { Redis } from 'ioredis';

/**
 * Atomic 1-round-trip Redis Lua sliding-window rate limiter.
 *
 * Eliminates the multi-pod TOCTOU race between `ZCARD` and `ZADD`, guarantees
 * `PEXPIRE` always runs atomically with `ZADD` (no orphaned TTL-less keys on
 * crash), and returns `1` when permitted or `0` when rejected.
 */
export const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local windowStart = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local windowMs = tonumber(ARGV[4])
local member = ARGV[5]
redis.call('ZREMRANGEBYSCORE', key, 0, windowStart)
local count = redis.call('ZCARD', key)
if count >= limit then
  return 0
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, windowMs)
return 1
`.trim();

export interface SlidingWindowCheckParams {
  redis: Redis;
  key: string;
  limit: number;
  windowMs: number;
  rateLimitMessage: string;
  guardLabel: string;
}

/**
 * Fail-closed sliding-window check. Uses atomic Lua `EVAL` on real `ioredis`
 * instances and falls back to the fail-closed pipeline only for minimal unit
 * test doubles that omit `.eval()`.
 */
export async function enforceSlidingWindowRateLimit(params: SlidingWindowCheckParams): Promise<void> {
  const { redis, key, limit, windowMs, rateLimitMessage, guardLabel } = params;
  const now = Date.now();
  const windowStart = now - windowMs;
  const member = `${now}-${randomBytes(6).toString('hex')}`;

  try {
    const candidate = redis as unknown as {
      eval?: (script: string, numKeys: number, ...args: (string | number)[]) => Promise<unknown>;
    };

    if (typeof candidate.eval === 'function') {
      const allowed = await candidate.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        now,
        windowStart,
        limit,
        windowMs,
        member,
      );
      if (allowed === 0 || allowed === '0') {
        throw new HttpException(rateLimitMessage, HttpStatus.TOO_MANY_REQUESTS);
      }
      if (allowed !== 1 && allowed !== '1') {
        throw new Error(`Atomic rate-limit script returned unexpected result (${String(allowed)})`);
      }
      return;
    }

    // Legacy fail-closed fallback for unit test doubles without `.eval()`.
    const pipeline = redis.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart);
    pipeline.zcard(key);

    const results = await pipeline.exec();
    if (!results) {
      throw new Error('Redis pipeline returned no result');
    }
    const commandError = results.find(([err]) => err)?.[0];
    if (commandError) {
      throw commandError;
    }
    const count = results[1]?.[1];
    if (typeof count !== 'number') {
      throw new Error(`Rate-limit count unavailable (received ${typeof count})`);
    }
    if (count >= limit) {
      throw new HttpException(rateLimitMessage, HttpStatus.TOO_MANY_REQUESTS);
    }

    await redis.zadd(key, now, member);
    await redis.pexpire(key, windowMs);
  } catch (err: unknown) {
    if (err instanceof HttpException) throw err;
    console.error(`[${guardLabel}] Redis error — failing closed:`, (err as Error)?.message ?? String(err));
    throw new ServiceUnavailableException('Rate limiting temporarily unavailable');
  }
}
