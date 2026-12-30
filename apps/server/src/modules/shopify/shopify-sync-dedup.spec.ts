import { describe, it, expect, vi, afterEach } from 'vitest';
import { ShopifyService } from './shopify.service';
import { AccountLockoutService } from '../../core/auth/account-lockout.service';
import { enforceSlidingWindowRateLimit } from '../../core/guards/redis-sliding-window.lua';
import { HttpException, ServiceUnavailableException } from '@nestjs/common';

describe('Wave 5A: Atomic Redis Lua rate limiter, distributed lockout, and Shopify SKU dedup', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('enforceSlidingWindowRateLimit executes atomic Lua eval: allows on 1, throws 429 on 0, fails closed 503 on error/invalid', async () => {
    const evalOk = vi.fn().mockResolvedValue(1);
    await expect(
      enforceSlidingWindowRateLimit({
        redis: { eval: evalOk } as never,
        key: 'k:1',
        limit: 5,
        windowMs: 60_000,
        rateLimitMessage: 'Too many',
        guardLabel: 'TestGuard',
      }),
    ).resolves.toBeUndefined();
    expect(evalOk).toHaveBeenCalledTimes(1);

    const evalDenied = vi.fn().mockResolvedValue(0);
    await expect(
      enforceSlidingWindowRateLimit({
        redis: { eval: evalDenied } as never,
        key: 'k:1',
        limit: 5,
        windowMs: 60_000,
        rateLimitMessage: 'Too many',
        guardLabel: 'TestGuard',
      }),
    ).rejects.toBeInstanceOf(HttpException);

    const evalErr = vi.fn().mockRejectedValue(new Error('redis down'));
    await expect(
      enforceSlidingWindowRateLimit({
        redis: { eval: evalErr } as never,
        key: 'k:1',
        limit: 5,
        windowMs: 60_000,
        rateLimitMessage: 'Too many',
        guardLabel: 'TestGuard',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    const evalMalformed = vi.fn().mockResolvedValue(null);
    await expect(
      enforceSlidingWindowRateLimit({
        redis: { eval: evalMalformed } as never,
        key: 'k:1',
        limit: 5,
        windowMs: 60_000,
        rateLimitMessage: 'Too many',
        guardLabel: 'TestGuard',
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('AccountLockoutService synchronizes progressive lockouts across pods via Redis', async () => {
    const store = new Map<string, string>();
    const fakeRedis = {
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      set: vi.fn(async (k: string, v: string) => { store.set(k, v); return 'OK'; }),
      del: vi.fn(async (k: string) => { store.delete(k); return 1; }),
    };
    const policy = { tier1Threshold: 2, tier1DurationMs: 60_000 };
    const podA = new AccountLockoutService(policy, fakeRedis as never);
    const podB = new AccountLockoutService(policy, fakeRedis as never);

    await podA.recordFailureAsync('victim@example.com', 10_000);
    // Second failure hits Pod B — must hydrate Pod A's count and lock the account!
    const statusOnPodB = await podB.recordFailureAsync('victim@example.com', 11_000);
    expect(statusOnPodB.locked).toBe(true);
    expect(statusOnPodB.failures).toBe(2);

    // Pod A observes the lockout written by Pod B
    const checkOnPodA = await podA.checkStatusAsync('victim@example.com', 12_000);
    expect(checkOnPodA.locked).toBe(true);

    // Successful login clears across both pods
    await podA.recordSuccessAsync('victim@example.com');
    const afterReset = await podB.checkStatusAsync('victim@example.com', 13_000);
    expect(afterReset.locked).toBe(false);
  });

  it('ShopifyService.syncProducts deduplicates variants with real SKUs instead of duplicating on repeat sync', async () => {
    const products: Array<Record<string, unknown>> = [];
    const prisma = {
      client: {
        connectorStatus: { findUnique: vi.fn(async () => null) },
        product: {
          findFirst: vi.fn(async ({ where }: any) => {
            const orList: any[] = where.OR ?? [];
            return products.find((p) =>
              orList.some((clause) => {
                if (clause.sku && p.sku === clause.sku) return true;
                if (clause.executionMeta?.path?.[0] === 'shopifyVariantId') {
                  return (p.executionMeta as any)?.shopifyVariantId === clause.executionMeta.equals;
                }
                return false;
              }),
            ) ?? null;
          }),
        },
      },
    };
    const catalog = {
      createProduct: vi.fn(async (data: Record<string, unknown>) => {
        const created = { id: `prod_${products.length + 1}`, ...data };
        products.push(created);
        return created;
      }),
      updateProduct: vi.fn(async ({ productId, ...data }: Record<string, unknown>) => {
        const idx = products.findIndex((p) => p.id === productId);
        if (idx >= 0) products[idx] = { ...products[idx], ...data };
        return products[idx];
      }),
    };
    const credentials = {
      getCredentials: vi.fn(async () => ({ shopDomain: 'demo.myshopify.com', accessToken: 'shpat_test' })),
    };
    const events = { emit: vi.fn() };
    const svc = new ShopifyService(prisma as never, events as never, catalog as never, credentials as never);

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        products: [
          {
            id: 9001,
            title: 'Classic Tee',
            body_html: '<p>Cotton</p>',
            vendor: 'Acme',
            product_type: 'APPAREL',
            status: 'active',
            images: [],
            variants: [{ id: 77701, title: 'Medium', price: '29.00', sku: 'TEE-BLK-M', inventory_quantity: 12 }],
            created_at: '2026-01-01T00:00:00Z',
            updated_at: '2026-01-01T00:00:00Z',
          },
        ],
      }),
    })));

    const first = await svc.syncProducts('biz_1');
    expect(first).toEqual({ imported: 1, updated: 0 });
    expect(products).toHaveLength(1);

    // Repeat sync must update the existing product instead of inserting a duplicate
    const second = await svc.syncProducts('biz_1');
    expect(second).toEqual({ imported: 0, updated: 1 });
    expect(products).toHaveLength(1);
    expect(catalog.updateProduct).toHaveBeenCalledTimes(1);
  });
});
