import { CanActivate, ExecutionContext, Inject, Injectable, Optional, ServiceUnavailableException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { enforceSlidingWindowRateLimit } from './redis-sliding-window.lua';

export const PUBLIC_RATE_LIMIT_KEY = 'PUBLIC_RATE_LIMIT';

export interface PublicRateLimitOptions {
  limit: number;
  windowMs: number;
}

export const PublicRateLimit = (limit: number, windowMs = 60_000) =>
  SetMetadata(PUBLIC_RATE_LIMIT_KEY, { limit, windowMs } as PublicRateLimitOptions);

/**
 * RATE_LIMIT_KEY_NAMESPACE separates test runs that share one Redis index (a
 * suite's fixture prefix, R0-00-WT-ISOLATION), so one suite resetting or
 * exhausting its windows cannot touch another's. It is read per request so a
 * suite can set it after the app is built.
 *
 * It is honoured ONLY when NODE_ENV is 'test'. This guard covers the
 * unauthenticated surface: a namespace set on a deployed instance (or a
 * different one per instance) would reset every public window and multiply the
 * effective limit by the number of namespaces. Outside tests, and when unset or
 * empty, the key is byte-identical to the pre-namespace one.
 */
export function publicRateLimitNamespace(): string | undefined {
  if (process.env.NODE_ENV !== 'test') return undefined;
  return process.env.RATE_LIMIT_KEY_NAMESPACE?.trim() || undefined;
}

@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(REDIS_CLIENT) private readonly redis?: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.reflector) return true;

    const opts = this.reflector.get<PublicRateLimitOptions>(PUBLIC_RATE_LIMIT_KEY, context.getHandler());
    if (!opts) return true;

    if (!this.redis) {
      if (process.env.NODE_ENV === 'production') {
        throw new ServiceUnavailableException('Rate limiting service unavailable');
      }
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const handler = context.getHandler().name;
    const route = req.route?.path ?? req.url ?? '';

    const namespace = publicRateLimitNamespace();
    const key = namespace
      ? `pub_rate_limit:${namespace}:${ip}:${handler}:${route}`
      : `pub_rate_limit:${ip}:${handler}:${route}`;

    await enforceSlidingWindowRateLimit({
      redis: this.redis,
      key,
      limit: opts.limit,
      windowMs: opts.windowMs,
      rateLimitMessage: 'Too many requests. Please try again shortly.',
      guardLabel: 'PublicRateLimitGuard',
    });

    return true;
  }
}
