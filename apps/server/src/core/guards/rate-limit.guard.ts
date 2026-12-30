import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Redis } from 'ioredis';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../decorators/rate-limit.decorator';
import { REDIS_CLIENT } from '../redis/redis.constants';
import { enforceSlidingWindowRateLimit } from './redis-sliding-window.lua';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.reflector) return true;

    const opts = this.reflector.get<RateLimitOptions>(RATE_LIMIT_KEY, context.getHandler());
    if (!opts) return true;

    const req = context.switchToHttp().getRequest();
    const businessId = req.params?.businessId ?? 'global';
    const ip = req.ip ?? req.connection?.remoteAddress ?? 'unknown';
    const handler = context.getHandler().name;

    const key = `rate_limit:${ip}:${businessId}:${handler}`;

    await enforceSlidingWindowRateLimit({
      redis: this.redis,
      key,
      limit: opts.limit,
      windowMs: opts.windowMs,
      rateLimitMessage: 'Rate limit exceeded. Please slow down and try again shortly.',
      guardLabel: 'RateLimitGuard',
    });

    return true;
  }
}
