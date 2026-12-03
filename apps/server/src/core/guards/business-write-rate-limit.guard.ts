import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';

export const BUSINESS_WRITE_RATE_LIMIT_KEY = 'BUSINESS_WRITE_RATE_LIMIT';

export interface BusinessWriteRateLimitOptions {
  limit: number;
  windowMs: number;
  routeKey?: string;
}

/**
 * Per-route, per-business write rate limit (V1-FU-BLUEPRINT-POOL-CONTENTION).
 * Keyed by `(businessId, routeKey)` rather than client IP so distributed
 * callers targeting one tenant cannot saturate the shared DB connection pool,
 * while unrelated businesses are never throttled.
 */
export const BusinessWriteRateLimit = (
  limit: number,
  windowMs = 60_000,
  routeKey?: string,
) => SetMetadata(BUSINESS_WRITE_RATE_LIMIT_KEY, { limit, windowMs, routeKey } as BusinessWriteRateLimitOptions);

const memoryBuckets = new Map<string, number[]>();
const MEMORY_CLEANUP_INTERVAL_MS = 5 * 60_000;
let lastMemoryCleanup = Date.now();

/**
 * Resets in-memory test-harness buckets between independent test cases in
 * multi-test integration suites that share one fixture business ID and no real
 * Redis client. Strict no-op in production.
 */
export function clearBusinessWriteRateLimitBuckets(businessId?: string): void {
  if (process.env.NODE_ENV === 'production') return;
  if (!businessId) {
    memoryBuckets.clear();
    return;
  }
  const token = `:${businessId}:`;
  for (const key of memoryBuckets.keys()) {
    if (key.includes(token)) {
      memoryBuckets.delete(key);
    }
  }
}

function businessWriteRateLimitNamespace(): string | undefined {
  if (process.env.NODE_ENV !== 'test') return undefined;
  return process.env.RATE_LIMIT_KEY_NAMESPACE?.trim() || undefined;
}

function pruneMemoryBuckets(now: number) {
  if (now - lastMemoryCleanup < MEMORY_CLEANUP_INTERVAL_MS) return;
  lastMemoryCleanup = now;
  for (const [key, timestamps] of memoryBuckets) {
    const kept = timestamps.filter((t) => now - t < 120_000);
    if (kept.length === 0) {
      memoryBuckets.delete(key);
    } else {
      memoryBuckets.set(key, kept);
    }
  }
}

@Injectable()
export class BusinessWriteRateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis | null,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.reflector) return true;

    const opts = this.reflector.get<BusinessWriteRateLimitOptions>(
      BUSINESS_WRITE_RATE_LIMIT_KEY,
      context.getHandler(),
    );
    if (!opts) return true;

    const req = context.switchToHttp().getRequest<{ params?: Record<string, string> }>();
    const businessId = req.params?.businessId ?? 'global';
    const routeKey = opts.routeKey ?? `${context.getClass().name}.${context.getHandler().name}`;
    const namespace = businessWriteRateLimitNamespace();
    const key = namespace
      ? `rate_limit:biz_write:${namespace}:${businessId}:${routeKey}`
      : `rate_limit:biz_write:${businessId}:${routeKey}`;
    const now = Date.now();
    const windowStart = now - opts.windowMs;

    const hasRedisPipeline = Boolean(this.redis && typeof this.redis.pipeline === 'function');

    if (hasRedisPipeline && this.redis) {
      try {
        const pipeline = this.redis.pipeline();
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
        if (count >= opts.limit) {
          throw new HttpException(
            'Rate limit exceeded for this business write route. Please slow down and try again shortly.',
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
        await this.redis.zadd(key, now, `${now}-${Math.random().toString(36).slice(2)}`);
        await this.redis.pexpire(key, opts.windowMs);
        return true;
      } catch (err: unknown) {
        if (err instanceof HttpException) throw err;
        console.error(
          '[BusinessWriteRateLimitGuard] Redis error — failing closed:',
          err instanceof Error ? err.message : String(err),
        );
        throw new ServiceUnavailableException('Rate limiting temporarily unavailable');
      }
    }

    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('Rate limiting temporarily unavailable');
    }

    pruneMemoryBuckets(now);
    const active = (memoryBuckets.get(key) ?? []).filter((t) => now - t < opts.windowMs);
    if (active.length >= opts.limit) {
      throw new HttpException(
        'Rate limit exceeded for this business write route. Please slow down and try again shortly.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    active.push(now);
    memoryBuckets.set(key, active);
    return true;
  }
}
