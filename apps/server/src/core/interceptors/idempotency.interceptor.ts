import {
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
  type NestInterceptor,
  type ExecutionContext,
  type CallHandler,
  Inject,
  Logger,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { Request, Response } from 'express';
import { REDIS_CLIENT } from '../redis/redis.constants';
import type { Redis } from 'ioredis';

const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
const IDEMPOTENCY_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const LOCK_TTL_SECONDS = 30; // 30 seconds max processing time
const MAX_LOCK_WAIT_MS = 5000; // wait up to 5s for another in-flight request
const LOCK_POLL_MS = 100;

interface CachedResponse {
  statusCode: number;
  body: unknown;
  requestHash: string;
  createdAt: string;
}

function canonicalPayloadHash(body: unknown): string {
  const stable = (v: unknown): unknown => {
    if (v === null || v === undefined || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(stable);
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      out[k] = stable((v as Record<string, unknown>)[k]);
    }
    return out;
  };
  return createHash('sha256').update(JSON.stringify(stable(body ?? null)) ?? 'null').digest('hex');
}

function extractScopeParts(req: Request): { tenantScope: string; actorScope: string } {
  const r = req as Request & {
    user?: { id?: string; sub?: string };
    businessId?: string;
  };
  const paramBiz = typeof req.params?.businessId === 'string' ? req.params.businessId.trim() : '';
  const queryBiz = typeof req.query?.businessId === 'string' ? req.query.businessId.trim() : '';
  const bodyBiz =
    req.body && typeof req.body === 'object' && typeof (req.body as Record<string, unknown>).businessId === 'string'
      ? String((req.body as Record<string, unknown>).businessId).trim()
      : '';
  const tenantScope = r.businessId?.trim() || paramBiz || queryBiz || bodyBiz || 'global';
  const actorScope = r.user?.id?.trim() || r.user?.sub?.trim() || 'anon';
  return { tenantScope, actorScope };
}

/**
 * Idempotency interceptor that deduplicates mutation requests (KF-DIS-IDEM-001 hardened).
 *
 * When a client sends an `Idempotency-Key` header, the interceptor:
 *   1. Scopes the Redis key by tenant + actor + method + route + Idempotency-Key.
 *   2. Verifies SHA-256 request payload hash before replaying cached responses (409 on conflict).
 *   3. Acquires an atomic Redis NX lock (`SET key 1 EX ttl NX`) to prevent concurrent dupes.
 *   4. Fails closed (409 Conflict) if lock wait times out instead of double-executing.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const rawKey = req.headers[IDEMPOTENCY_KEY_HEADER];

    // Only apply to mutating methods when header is present
    if (!rawKey || typeof rawKey !== 'string' || !rawKey.trim()) {
      return next.handle();
    }
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      return next.handle();
    }
    if (!this.redis) {
      throw new ServiceUnavailableException({
        code: 'IDEMPOTENCY_STORE_UNAVAILABLE',
        message: 'Idempotency store is unavailable; retry shortly without duplicating mutations.',
      });
    }
    const redis = this.redis;

    const { tenantScope, actorScope } = extractScopeParts(req);
    const requestHash = canonicalPayloadHash(req.body);
    const key = `idempotency:${tenantScope}:${actorScope}:${req.method}:${req.route?.path ?? req.path}:${rawKey.trim()}`;
    const lockKey = `${key}:lock`;

    // 1. Check cache
    const cached = await redis.get(key);
    if (cached) {
      try {
        const parsed: CachedResponse = JSON.parse(cached);
        if (parsed.requestHash && parsed.requestHash !== requestHash) {
          throw new ConflictException({
            code: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
            message: 'Idempotency-Key was already used with a different request payload.',
          });
        }
        res.status(parsed.statusCode);
        res.json(parsed.body);
        return new Observable((subscriber) => {
          subscriber.complete();
        });
      } catch (err) {
        if (err instanceof ConflictException) throw err;
        this.logger.debug(`Idempotency cache corrupted for key ${key}`);
      }
    }

    // 2. Acquire atomic lock (NX = only if not exists)
    const lockAcquired = await redis.set(lockKey, '1', 'EX', LOCK_TTL_SECONDS, 'NX');
    if (lockAcquired !== 'OK') {
      const waited = await this.waitForLockRelease(redis, key, lockKey);
      if (waited) {
        const cachedAfterWait = await redis.get(key);
        if (cachedAfterWait) {
          try {
            const parsed: CachedResponse = JSON.parse(cachedAfterWait);
            if (parsed.requestHash && parsed.requestHash !== requestHash) {
              throw new ConflictException({
                code: 'IDEMPOTENCY_PAYLOAD_CONFLICT',
                message: 'Idempotency-Key was already used with a different request payload.',
              });
            }
            res.status(parsed.statusCode);
            res.json(parsed.body);
            return new Observable((subscriber) => {
              subscriber.complete();
            });
          } catch (err) {
            if (err instanceof ConflictException) throw err;
            this.logger.warn(`Idempotency replay parse failed: ${err instanceof Error ? err.message : err}`);
          }
        }
      }
      // Fail closed: never double-execute when another request still holds or lost the lock
      throw new ConflictException({
        code: 'IDEMPOTENCY_IN_FLIGHT',
        message: 'A request with this Idempotency-Key is already in flight; retry shortly.',
      });
    }

    // 3. Execute and cache result
    return next.handle().pipe(
      tap({
        next: async (body) => {
          try {
            const payload: CachedResponse = {
              statusCode: res.statusCode || 200,
              body,
              requestHash,
              createdAt: new Date().toISOString(),
            };
            await redis.set(key, JSON.stringify(payload), 'EX', IDEMPOTENCY_TTL_SECONDS);
          } catch (err: unknown) {
            this.logger.warn(`Non-fatal: idempotency cache write failure should not fail the request: ${err instanceof Error ? err.message : String(err)}`);
          } finally {
            await redis.del(lockKey);
          }
        },
        error: async () => {
          await redis.del(lockKey);
        },
      }),
    );
  }

  private async waitForLockRelease(redis: Redis, _key: string, lockKey: string): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < MAX_LOCK_WAIT_MS) {
      const lock = await redis.get(lockKey);
      if (!lock) {
        return true;
      }
      await sleep(LOCK_POLL_MS);
    }
    return false;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
