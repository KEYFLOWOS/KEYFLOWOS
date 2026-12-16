import { describe, it, expect, vi } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { executeIdempotent, IdempotencyConflictError } from '@keyflow/shared';
import { UnifiedMemoryRetrievalService } from './unified-memory-retrieval.service';
import { IdempotencyInterceptor } from '../../core/interceptors/idempotency.interceptor';

/**
 * D05 (KF-DIS-IDEM-001), D06 (KF-DIS-SAGA-001) & D07 (KF-DIS-MEM-001)
 * Adversarial Security & Fail-Closed Hardening Tests.
 */
describe('D07 (KF-DIS-MEM-001) — Non-Tautological INV-SEARCH-01 Tenant Barrier', () => {
  it('D07-ADV-01: UnifiedMemoryRetrievalService throws when a backing store leaks a cross-tenant row during E07 hybrid ranking', async () => {
    const leakedRow = {
      id: 'mem_leaked_B',
      businessId: 'tenant_B',
      category: 'preferences',
      key: 'currency',
      value: 'TTD secret from Tenant B',
      source: 'user',
      confidence: 0.9,
      dataClass: 'OPERATIONAL',
      moduleScope: [],
      createdAt: new Date(),
    };

    const prisma = {
      client: {
        aiMemory: { findMany: vi.fn().mockResolvedValue([leakedRow]) },
        genomeMemoryEvent: { findMany: vi.fn().mockResolvedValue([]) },
        temporalFlowMemory: { findMany: vi.fn().mockResolvedValue([]) },
        cognitionMemory: { findMany: vi.fn().mockResolvedValue([]) },
        cognitiveEvent: { findMany: vi.fn().mockResolvedValue([]) },
        businessEvent: { findMany: vi.fn().mockResolvedValue([]) },
        aiExecutionLog: { findMany: vi.fn().mockResolvedValue([]) },
        cortexActionLog: { findMany: vi.fn().mockResolvedValue([]) },
        keyAgentConfig: { findUnique: vi.fn().mockResolvedValue(null) },
        aiMemoryEmbedding: { findMany: vi.fn().mockResolvedValue([]) },
      },
    };

    const svc = new UnifiedMemoryRetrievalService(prisma as never, undefined as never);

    await expect(
      svc.retrieveContextWithDiagnostics('tenant_A', {
        query: 'currency secret',
        sourceTypes: ['ai_memory'],
      }),
    ).rejects.toThrow(/cross-tenant|tenant|INV-SEARCH-01/i);
  });
});

describe('D05 (KF-DIS-IDEM-001) — IdempotencyInterceptor NX Lock, Tenant Scoping & Payload Conflict', () => {
  function makeMockContext(opts: {
    method?: string;
    routePath?: string;
    businessId?: string;
    userId?: string;
    idempotencyKey?: string;
    body?: Record<string, unknown>;
  }) {
    const status = vi.fn();
    const json = vi.fn();
    const req = {
      method: opts.method ?? 'POST',
      path: opts.routePath ?? '/finance/businesses/biz/invoices',
      route: { path: opts.routePath ?? '/finance/businesses/:businessId/invoices' },
      params: opts.businessId ? { businessId: opts.businessId } : {},
      query: {},
      headers: opts.idempotencyKey ? { 'idempotency-key': opts.idempotencyKey } : {},
      body: opts.body ?? { amount: 100 },
      user: opts.userId ? { id: opts.userId } : undefined,
    };
    const res = { statusCode: 201, status, json };
    return {
      ctx: {
        switchToHttp: () => ({
          getRequest: () => req,
          getResponse: () => res,
        }),
      } as never,
      res,
    };
  }

  it('D05-ADV-01: Acquires Redis lock with atomic NX flag and scopes keys by tenant + actor', async () => {
    const store = new Map<string, string>();
    const setSpy = vi.fn().mockImplementation(async (k: string, v: string, _ex?: string, _ttl?: number, nx?: string) => {
      if (nx === 'NX' && store.has(k)) return null;
      store.set(k, v);
      return 'OK';
    });
    const redis = {
      get: vi.fn().mockImplementation(async (k: string) => store.get(k) ?? null),
      set: setSpy,
      del: vi.fn().mockImplementation(async (k: string) => { store.delete(k); return 1; }),
    };

    const interceptor = new IdempotencyInterceptor(redis as never);
    const { ctx: ctxA } = makeMockContext({ businessId: 'tenant_A', userId: 'usr_A', idempotencyKey: 'same-key', body: { amount: 100 } });
    const { ctx: ctxB } = makeMockContext({ businessId: 'tenant_B', userId: 'usr_B', idempotencyKey: 'same-key', body: { amount: 100 } });

    const obsA = await interceptor.intercept(ctxA, { handle: () => of({ invoiceId: 'inv_A' }) });
    await lastValueFrom(obsA);

    // Lock call MUST include 'NX'
    const lockCall = setSpy.mock.calls.find((c) => String(c[0]).endsWith(':lock'));
    expect(lockCall).toBeDefined();
    expect(lockCall?.[4]).toBe('NX');

    // Tenant B sending the SAME Idempotency-Key MUST NOT receive Tenant A's cached response
    const handlerB = vi.fn(() => of({ invoiceId: 'inv_B' }));
    const obsB = await interceptor.intercept(ctxB, { handle: handlerB });
    const resultB = await lastValueFrom(obsB);
    expect(handlerB).toHaveBeenCalledTimes(1);
    expect(resultB).toEqual({ invoiceId: 'inv_B' });
  });

  it('D05-ADV-02: Rejects same-tenant Idempotency-Key reuse with a different payload (409 ConflictException)', async () => {
    const store = new Map<string, string>();
    const redis = {
      get: vi.fn().mockImplementation(async (k: string) => store.get(k) ?? null),
      set: vi.fn().mockImplementation(async (k: string, v: string, _ex?: string, _ttl?: number, nx?: string) => {
        if (nx === 'NX' && store.has(k)) return null;
        store.set(k, v);
        return 'OK';
      }),
      del: vi.fn().mockImplementation(async (k: string) => { store.delete(k); return 1; }),
    };

    const interceptor = new IdempotencyInterceptor(redis as never);
    const { ctx: first } = makeMockContext({ businessId: 'tenant_A', userId: 'usr_A', idempotencyKey: 'pay-1', body: { amount: 100 } });
    const obs1 = await interceptor.intercept(first, { handle: () => of({ ok: true }) });
    await lastValueFrom(obs1);

    const { ctx: tampered } = makeMockContext({ businessId: 'tenant_A', userId: 'usr_A', idempotencyKey: 'pay-1', body: { amount: 999 } });
    await expect(
      interceptor.intercept(tampered, { handle: () => of({ ok: true }) }),
    ).rejects.toThrow(ConflictException);
  });

  it('D05-ADV-03: Fails closed (409 ConflictException) when NX lock is held and no cached response appears', async () => {
    const redis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue(null), // NX contention
      del: vi.fn().mockResolvedValue(1),
    };

    const interceptor = new IdempotencyInterceptor(redis as never);
    vi.spyOn(interceptor as any, 'waitForLockRelease').mockResolvedValue(false);
    const { ctx } = makeMockContext({ businessId: 'tenant_A', userId: 'usr_A', idempotencyKey: 'busy-key' });
    const handler = vi.fn(() => of({ ok: true }));

    await expect(interceptor.intercept(ctx, { handle: handler })).rejects.toThrow(ConflictException);
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('D06 (KF-DIS-SAGA-001) — executeIdempotent Fail-Closed on Race Delete', () => {
  it('D06-ADV-01: Refuses to run handler without holding a claim when !claimed.acquired and store.find() returns null', async () => {
    const store = {
      claim: vi.fn().mockResolvedValue({ acquired: false, existing: undefined }),
      find: vi.fn().mockResolvedValue(null),
      complete: vi.fn(),
      fail: vi.fn(),
    };
    const handler = vi.fn().mockResolvedValue({ charged: true });

    await expect(
      executeIdempotent({
        store: store as never,
        businessId: 'tenant_A',
        idempotencyKey: 'charge-1',
        payload: { amount: 50 },
        handler,
      }),
    ).rejects.toThrow(IdempotencyConflictError);
    expect(handler).not.toHaveBeenCalled();
  });
});
