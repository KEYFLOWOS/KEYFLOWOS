import 'reflect-metadata';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShopifyService } from './shopify.service';
import { ShopifyController } from './shopify.controller';
import { ModuleScopeGuard } from '../../core/auth/module-scope.guard';

import { ConnectorCredentialsService } from '../../core/connectors/connector-credentials.service';

describe('SEC-CONNECTOR-TOKEN-ENCRYPTION: Shopify encrypted credentials & guard parity', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reads Shopify credentials from ConnectorCredentialsService when metadata holds only encryptedCredentials (no plaintext accessToken)', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ shop: { name: 'Continental Shop', domain: 'continental.myshopify.com' } }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const prisma = {
      client: {
        connectorStatus: {
          findUnique: vi.fn(async () => ({
            metadata: { encryptedCredentials: 'enc:v1:opaque-ciphertext' },
          })),
        },
      },
    };
    const credentials = {
      getCredentials: vi.fn(async () => ({
        shopDomain: 'continental.myshopify.com',
        accessToken: 'shpat_encrypted_secret_123',
      })),
    };
    const events = { emit: vi.fn() };
    const catalog = {};

    // Constructor must accept ConnectorCredentialsService so ShopifyService reads encrypted storage.
    const service = new (ShopifyService as unknown as new (...args: unknown[]) => ShopifyService)(
      prisma,
      events,
      catalog,
      credentials,
    );

    const result = await service.testConnection('biz_1');
    expect(result).toEqual({ success: true, shopName: 'Continental Shop' });
    expect(credentials.getCredentials).toHaveBeenCalledWith('biz_1', 'shopify');
    expect(fetchMock).toHaveBeenCalledWith(
      'https://continental.myshopify.com/admin/api/2024-04/shop.json',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Shopify-Access-Token': 'shpat_encrypted_secret_123' }),
      }),
    );
  });

  it('falls back cleanly to legacy ConnectorStatus.metadata when encryptedCredentials are not yet migrated', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ shop: { name: 'Legacy Shop', domain: 'legacy.myshopify.com' } }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const prisma = {
      client: {
        connectorStatus: {
          findUnique: vi.fn(async () => ({
            metadata: { shopDomain: 'legacy.myshopify.com', accessToken: 'shpat_legacy_456' },
          })),
        },
      },
    };
    const credentials = {
      getCredentials: vi.fn(async () => null),
    };

    const service = new (ShopifyService as unknown as new (...args: unknown[]) => ShopifyService)(
      prisma,
      { emit: vi.fn() },
      {},
      credentials,
    );

    const result = await service.testConnection('biz_legacy');
    expect(result).toEqual({ success: true, shopName: 'Legacy Shop' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://legacy.myshopify.com/admin/api/2024-04/shop.json',
      expect.objectContaining({
        headers: expect.objectContaining({ 'X-Shopify-Access-Token': 'shpat_legacy_456' }),
      }),
    );
  });

  it('scrubs legacy plaintext accessToken and shopDomain from ConnectorStatus.metadata when saving encryptedCredentials', async () => {
    let savedMetadata: Record<string, unknown> | undefined;
    const prisma = {
      client: {
        connectorStatus: {
          findUnique: vi.fn(async () => ({
            metadata: {
              shopDomain: 'old.myshopify.com',
              accessToken: 'shpat_plaintext_leak',
              boundBy: 'user_owner',
              customNote: 'keep-me',
            },
          })),
          upsert: vi.fn(async (args: { update: { metadata: Record<string, unknown> } }) => {
            savedMetadata = args.update.metadata;
            return { metadata: savedMetadata };
          }),
        },
      },
    };
    const credsSvc = new ConnectorCredentialsService(prisma as never);
    await credsSvc.setCredentials('biz_1', 'shopify', {
      shopDomain: 'new.myshopify.com',
      accessToken: 'shpat_fresh_secret',
    });

    expect(savedMetadata).toBeDefined();
    expect(savedMetadata!.accessToken).toBeUndefined();
    expect(savedMetadata!.shopDomain).toBeUndefined();
    expect(savedMetadata!.boundBy).toBe('user_owner');
    expect(savedMetadata!.customNote).toBe('keep-me');
    expect(String(savedMetadata!.encryptedCredentials)).toMatch(/^enc:v1:/);
    expect(String(savedMetadata!.encryptedCredentials)).not.toContain('shpat_fresh_secret');
  });

  it('refuses legacy plaintext Shopify credentials when ConnectorStatus is disconnected (OBS-S1A-1)', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const prisma = {
      client: {
        connectorStatus: {
          findUnique: vi.fn(async () => ({
            status: 'disconnected',
            metadata: { shopDomain: 'old.myshopify.com', accessToken: 'shpat_old_leak' },
          })),
        },
      },
    };
    const service = new (ShopifyService as unknown as new (...args: unknown[]) => ShopifyService)(
      prisma,
      { emit: vi.fn() },
      {},
      { getCredentials: vi.fn(async () => null) },
    );
    const result = await service.testConnection('biz_disc');
    expect(result).toEqual({ success: false, error: 'Shopify not configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('attaches ModuleScopeGuard to every ShopifyController handler that declares @RequireModuleScope', () => {
    const handlers = ['connect', 'syncProducts', 'syncOrders', 'syncCustomers', 'syncAll'] as const;
    for (const method of handlers) {
      const target = ShopifyController.prototype[method];
      const guards = (Reflect.getMetadata('__guards__', target) ?? []) as unknown[];
      expect(guards, `ShopifyController.${method} must include ModuleScopeGuard`).toContain(ModuleScopeGuard);
    }
  });
});
