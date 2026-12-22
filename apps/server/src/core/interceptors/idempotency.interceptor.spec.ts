import { describe, it, expect, vi } from 'vitest';
import { of, lastValueFrom } from 'rxjs';
import { ServiceUnavailableException, ConflictException, type ExecutionContext, type CallHandler } from '@nestjs/common';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import type { Redis } from 'ioredis';

function makeContext(method: string, headers: Record<string, string>, body: Record<string, unknown> = {}) {
  const res = {
    statusCode: 201,
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  const req = {
    method,
    headers,
    body,
    params: { businessId: 'biz-idem-1' },
    query: {},
    route: { path: '/finance/businesses/:businessId/journal-entries' },
    path: '/finance/businesses/biz-idem-1/journal-entries',
    user: { id: 'user-1' },
  };
  const ctx = {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => res,
    }),
  } as unknown as ExecutionContext;
  return { ctx, req, res };
}

describe('IdempotencyInterceptor — Fail-Closed & Replay Verification', () => {
  it('passes through requests without Idempotency-Key even when Redis is absent', async () => {
    const interceptor = new IdempotencyInterceptor(undefined);
    const { ctx } = makeContext('POST', {}, { amount: 100 });
    const next: CallHandler = { handle: () => of({ ok: true }) };
    const obs = await interceptor.intercept(ctx, next);
    const val = await lastValueFrom(obs);
    expect(val).toEqual({ ok: true });
  });

  it('negative control: fails closed with 503 when Idempotency-Key is supplied while Redis is unavailable', async () => {
    const interceptor = new IdempotencyInterceptor(undefined);
    const { ctx } = makeContext('POST', { 'idempotency-key': 'req-001' }, { amount: 100 });
    const next: CallHandler = { handle: () => of({ ok: true }) };
    await expect(interceptor.intercept(ctx, next)).rejects.toThrow(ServiceUnavailableException);
  });

  it('negative control: rejects payload mismatch on reused Idempotency-Key with 409 Conflict', async () => {
    const store = new Map<string, string>();
    const redis = {
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      set: vi.fn(async (k: string, v: string, ...args: unknown[]) => {
        if (args.includes('NX') && store.has(k)) return null;
        store.set(k, v);
        return 'OK';
      }),
      del: vi.fn(async (k: string) => {
        store.delete(k);
        return 1;
      }),
    } as unknown as Redis;

    const interceptor = new IdempotencyInterceptor(redis);
    const first = makeContext('POST', { 'idempotency-key': 'req-dup-1' }, { amount: 100 });
    const obs = await interceptor.intercept(first.ctx, { handle: () => of({ id: 'je-1' }) });
    await lastValueFrom(obs);
    // Allow async tap next handler to flush cache write
    await new Promise((r) => setTimeout(r, 15));

    const conflict = makeContext('POST', { 'idempotency-key': 'req-dup-1' }, { amount: 999 });
    await expect(
      interceptor.intercept(conflict.ctx, { handle: () => of({ id: 'je-2' }) }),
    ).rejects.toThrow(ConflictException);
  });
});
