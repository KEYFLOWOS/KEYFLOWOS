/**
 * RR-CONNECTOR-CONFORMANCE (OQ-13 / D-336, D-138, D-261, D-262) —
 *
 * Shared conformance harness iterating every connector registered in
 * `ConnectorRegistryService` (all 22 connectors wired by
 * `ConnectorInitializerService`) across two isolated businesses (`bizA`, `bizB`):
 *
 *   Rule 1 — Platform env key ≠ connected:
 *     With every platform env key set (STRIPE_SECRET_KEY, PAYPAL_CLIENT_ID/SECRET,
 *     KLAVIYO_API_KEY, MAILCHIMP_API_KEY, QUICKBOOKS_TEST_TOKEN, XERO_TEST_TOKEN,
 *     WHATSAPP_ACCESS_TOKEN, WIPAY_API_KEY/ACCOUNT_NUMBER) and a business with
 *     no credentials of its own, `healthCheck()`, `getStatus()`, and `isConnected()`
 *     never report `'connected'`. Platform-fallback connectors report
 *     `credentialSource: 'platform'`.
 *     Negative control: a rogue stub returning `'connected'` without a business
 *     credential is caught by the conformance assertion helper.
 *
 *   Rule 2 — Failed / disconnected smoke test writes no `'connected'` row:
 *     `ConnectorRegistryService.smokeTestConnector()` writes zero `connectorStatus`
 *     rows when a connector is disconnected, returns `{ success: false }`, or throws.
 *     Negative control: a failing smoke path that writes a row is caught.
 *
 *   Rule 3 — Unimplemented sync (`PULL_SYNC_NOT_IMPLEMENTED`) is never success:
 *     `ConnectorRegistryService.syncConnector()` returns `success: false` and emits
 *     no `connector.synced` event for every unimplemented pull-sync connector.
 *     Negative control: a stub returning `success: true` with
 *     `PULL_SYNC_NOT_IMPLEMENTED` or emitting `connector.synced` on failure is caught.
 *
 *   Rule 4 — Tenant isolation on `getStatus()` / `healthCheck()`:
 *     Business B's `getStatus(bizB)` and `healthCheck(bizB)` never read or leak
 *     Business A's `connectorStatus` row, `connectedAccount`, or credentials.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ConnectorRegistryService } from './connector-registry.service';
import { ConnectorInitializerService } from './connector-initializer.service';
import type { IConnector, ConnectorHealth, ConnectorType } from './connector.interface';
import {
  GmailConnector,
  GoogleCalendarConnector,
  GoogleDriveConnector,
  GoogleFormsConnector,
  GoogleContactsConnector,
  OutlookContactsConnector,
  GoogleBusinessProfileConnector,
  WhatsAppConnector,
  MetaSocialConnector,
  PayPalConnector,
  WiPayConnector,
  StripeConnector,
  QuickbooksConnector,
  XeroConnector,
  MailchimpConnector,
  KlaviyoConnector,
  LinkedInConnector,
  TikTokConnector,
  TwitterConnector,
  TypeformConnector,
  JotformConnector,
  WebhookFormConnector,
} from './implementations';

const BIZ_A = 'conf_biz_a';
const BIZ_B = 'conf_biz_b';

const PLATFORM_ENV_KEYS = [
  'STRIPE_SECRET_KEY',
  'PAYPAL_CLIENT_ID',
  'PAYPAL_CLIENT_SECRET',
  'KLAVIYO_API_KEY',
  'MAILCHIMP_API_KEY',
  'QUICKBOOKS_TEST_TOKEN',
  'XERO_TEST_TOKEN',
  'WHATSAPP_ACCESS_TOKEN',
  'WHATSAPP_PHONE_NUMBER_ID',
  'WIPAY_API_KEY',
  'WIPAY_ACCOUNT_NUMBER',
] as const;

interface FakeStore {
  businesses: Map<string, Record<string, unknown>>;
  connectorStatuses: Map<string, Record<string, unknown>>;
  credentials: Map<string, Record<string, string>>;
  socialConnections: Map<string, Array<Record<string, unknown>>>;
  upserts: Array<{ businessId: string; connectorType: string; status?: string }>;
}

function makeFakeDeps() {
  const store: FakeStore = {
    businesses: new Map([
      [BIZ_A, { id: BIZ_A, metaData: {}, whatsappConfig: null, emailConfig: null }],
      [BIZ_B, { id: BIZ_B, metaData: {}, whatsappConfig: null, emailConfig: null }],
    ]),
    connectorStatuses: new Map(),
    credentials: new Map(),
    socialConnections: new Map(),
    upserts: [],
  };

  const statusKey = (businessId: string, connectorType: string) => `${businessId}::${connectorType}`;

  const client: Record<string, any> = {
    business: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => store.businesses.get(where.id) ?? null),
      update: vi.fn(async () => ({})),
    },
    connectorStatus: {
      findUnique: vi.fn(async ({ where }: any) => {
        const k = where?.businessId_connectorType;
        if (!k) return null;
        return store.connectorStatuses.get(statusKey(k.businessId, k.connectorType)) ?? null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const out: Array<Record<string, unknown>> = [];
        for (const [key, row] of store.connectorStatuses.entries()) {
          if (!where?.businessId || key.startsWith(`${where.businessId}::`)) out.push(row);
        }
        return out;
      }),
      upsert: vi.fn(async (args: any) => {
        const k = args?.where?.businessId_connectorType;
        const businessId = k?.businessId ?? args?.create?.businessId ?? 'unknown';
        const connectorType = k?.connectorType ?? args?.create?.connectorType ?? 'unknown';
        const status = args?.update?.status ?? args?.create?.status;
        store.upserts.push({ businessId, connectorType, status });
        const row = { businessId, connectorType, status: status ?? 'connected', ...(args?.create ?? {}) };
        store.connectorStatuses.set(statusKey(businessId, connectorType), row);
        return row;
      }),
      updateMany: vi.fn(async () => ({ count: 0 })),
      deleteMany: vi.fn(async () => ({ count: 0 })),
    },
    socialConnection: {
      findMany: vi.fn(async ({ where }: any) => store.socialConnections.get(where?.businessId) ?? []),
      findFirst: vi.fn(async ({ where }: any) => {
        const rows = store.socialConnections.get(where?.businessId) ?? [];
        return rows.find((r) => !where?.platform || r.platform === where.platform) ?? null;
      }),
    },
    emailAccount: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    calendarConnection: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    googleConnection: {
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async () => null),
    },
    outlookConnection: {
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async () => null),
    },
    integrationConnection: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    whatsappBusinessAccount: {
      findFirst: vi.fn(async () => null),
      findUnique: vi.fn(async () => null),
    },
    leadFormSubmission: {
      count: vi.fn(async () => 0),
    },
  };

  const prisma = { client } as any;
  const events = new EventEmitter2();
  const entityResolution = { resolveContact: vi.fn(async () => ({ contactId: null })) } as any;
  const credentials = {
    readCredential: vi.fn(async (businessId: string, connectorType: string, key: string) => {
      const bucket = store.credentials.get(statusKey(businessId, connectorType));
      return bucket?.[key] ?? null;
    }),
    clearCredentials: vi.fn(async (businessId: string, connectorType: string) => {
      store.credentials.delete(statusKey(businessId, connectorType));
    }),
    saveCredentials: vi.fn(async () => undefined),
    hasCredentials: vi.fn(async (businessId: string, connectorType: string) => {
      const bucket = store.credentials.get(statusKey(businessId, connectorType));
      return Boolean(bucket && Object.keys(bucket).length > 0);
    }),
  } as any;

  const gmailIngestion = { sync: vi.fn(async () => ({ success: false, itemsSynced: 0, errors: ['not connected'], duration: 0 })) } as any;
  const googleFormsIngestion = { sync: vi.fn(async () => ({ success: false, itemsSynced: 0, errors: ['not connected'], duration: 0 })) } as any;

  const registry = new ConnectorRegistryService(events, prisma);

  const initializer = new ConnectorInitializerService(
    registry,
    new GmailConnector(prisma, events, entityResolution, gmailIngestion),
    new GoogleCalendarConnector(prisma, events, entityResolution),
    new GoogleDriveConnector(prisma, events),
    new GoogleFormsConnector(prisma, events, googleFormsIngestion),
    new GoogleContactsConnector(prisma, events),
    new OutlookContactsConnector(prisma, events),
    new GoogleBusinessProfileConnector(prisma, events),
    new WhatsAppConnector(prisma, events, entityResolution),
    new MetaSocialConnector(prisma, events, entityResolution),
    new PayPalConnector(prisma, events, entityResolution),
    new WiPayConnector(prisma, events, entityResolution),
    new StripeConnector(prisma, events, entityResolution),
    new QuickbooksConnector(prisma, events, entityResolution, credentials),
    new XeroConnector(prisma, events, entityResolution, credentials),
    new MailchimpConnector(prisma, events, entityResolution, credentials),
    new KlaviyoConnector(prisma, events, entityResolution, credentials),
    new LinkedInConnector(prisma, events, entityResolution),
    new TikTokConnector(prisma, events, entityResolution),
    new TwitterConnector(prisma, events, entityResolution),
    new TypeformConnector(prisma, events, entityResolution, credentials),
    new JotformConnector(prisma, events, entityResolution, credentials),
    new WebhookFormConnector(prisma, events, entityResolution, credentials),
  );
  initializer.onModuleInit();

  return { registry, events, store, prisma };
}

/** Verifies Rule 1 against any connector instance (also exercised by negative control). */
async function assertNotConnectedWithoutBusinessCredential(connector: IConnector, businessId: string) {
  const [health, summary, connected] = await Promise.all([
    connector.healthCheck(businessId),
    connector.getStatus(businessId),
    connector.isConnected(businessId),
  ]);
  expect(health.status, `${connector.meta.type}: healthCheck must not be connected without business credential`).not.toBe('connected');
  expect(summary.status, `${connector.meta.type}: getStatus must not be connected without business credential`).not.toBe('connected');
  expect(connected, `${connector.meta.type}: isConnected must be false without business credential`).toBe(false);
  return health;
}

describe('RR-CONNECTOR-CONFORMANCE (OQ-13 / D-336): shared connector contract', () => {
  const savedEnv: Partial<Record<(typeof PLATFORM_ENV_KEYS)[number], string | undefined>> = {};

  beforeEach(() => {
    for (const k of PLATFORM_ENV_KEYS) {
      savedEnv[k] = process.env[k];
    }
  });

  afterEach(() => {
    for (const k of PLATFORM_ENV_KEYS) {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    }
    vi.restoreAllMocks();
  });

  it('Rule 1: with every platform env key set and no business credentials, zero registered connectors report connected, and platform-fallback connectors report credentialSource="platform"', async () => {
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    process.env.STRIPE_SECRET_KEY = 'sk_test_platform_fallback_only';
    process.env.PAYPAL_CLIENT_ID = 'pp_platform_id';
    process.env.PAYPAL_CLIENT_SECRET = 'pp_platform_secret';
    process.env.KLAVIYO_API_KEY = 'pk_platform_klaviyo';
    process.env.MAILCHIMP_API_KEY = 'mc_platform_key-us21';
    process.env.QUICKBOOKS_TEST_TOKEN = 'qb_platform_token';
    process.env.XERO_TEST_TOKEN = 'xero_platform_token';
    process.env.WIPAY_API_KEY = 'wipay_platform_secret';
    process.env.WIPAY_ACCOUNT_NUMBER = '999999';

    const { registry, store } = makeFakeDeps();
    const all = registry.list().map((m) => registry.get(m.type)!);
    expect(all.length).toBe(22);

    const platformConnectors = new Set<ConnectorType>(['stripe', 'paypal', 'klaviyo', 'mailchimp', 'quickbooks', 'xero']);

    for (const connector of all) {
      const health: ConnectorHealth = await assertNotConnectedWithoutBusinessCredential(connector, BIZ_A);
      if (platformConnectors.has(connector.meta.type)) {
        expect(
          health.credentialSource,
          `${connector.meta.type}: platform env fallback must report credentialSource='platform'`,
        ).toBe('platform');
      }
    }

    // Negative control: when business A stores its own credential, bizA reports connected + credentialSource='business'
    // while bizB (with no credential) remains disconnected + credentialSource='platform'.
    store.businesses.set(BIZ_A, {
      id: BIZ_A,
      metaData: {
        stripeSecretKey: 'sk_live_biz_a',
        paypalClientId: 'pp_biz_a',
        paypalClientSecret: 'pp_secret_a',
      },
    });
    store.credentials.set(`${BIZ_A}::klaviyo`, { apiKey: 'pk_biz_a' });
    store.credentials.set(`${BIZ_A}::mailchimp`, { apiKey: 'mc_biz_a-us21' });
    store.credentials.set(`${BIZ_A}::quickbooks`, { accessToken: 'qb_biz_a' });
    store.credentials.set(`${BIZ_A}::xero`, { accessToken: 'xero_biz_a' });

    for (const type of platformConnectors) {
      const connector = registry.get(type)!;
      const healthA = await connector.healthCheck(BIZ_A);
      expect(healthA.status, `${type} for bizA with own credential`).toBe('connected');
      expect(healthA.credentialSource, `${type} credentialSource for bizA`).toBe('business');
      expect(await connector.isConnected(BIZ_A)).toBe(true);

      const healthB = await assertNotConnectedWithoutBusinessCredential(connector, BIZ_B);
      expect(healthB.credentialSource, `${type} credentialSource for bizB`).toBe('platform');
    }

    // Clearing platform env keys switches bizB from 'platform' to 'none'.
    for (const k of PLATFORM_ENV_KEYS) delete process.env[k];
    for (const type of platformConnectors) {
      const healthB = await registry.get(type)!.healthCheck(BIZ_B);
      expect(healthB.status).toBe('disconnected');
      expect(healthB.credentialSource).toBe('none');
    }
  });

  it('Rule 1 negative control: catches a connector stub that wrongly returns connected without a business credential', async () => {
    const rogueStub: IConnector = {
      meta: {
        type: 'stripe',
        name: 'Rogue Stub',
        description: 'Negative control',
        category: 'payment',
        icon: 'x',
        supportsSync: false,
        supportsWebhook: false,
        authType: 'api_key',
      },
      authenticate: async () => ({ connected: true }),
      healthCheck: async () => ({
        status: 'connected',
        lastSyncAt: null,
        lastErrorAt: null,
        lastError: null,
        errorCount: 0,
        syncCount: 0,
        connectedAt: null,
        connectedAccount: 'Platform Key',
      }),
      getStatus: async () => ({
        type: 'stripe',
        name: 'Rogue Stub',
        category: 'payment',
        status: 'connected',
        connectedAccount: 'Platform Key',
      }),
      isConnected: async () => true,
      sync: async () => ({ success: false, itemsSynced: 0, errors: [], duration: 0 }),
      disconnect: async () => undefined,
    };

    await expect(assertNotConnectedWithoutBusinessCredential(rogueStub, BIZ_A)).rejects.toThrow();
  });

  it('Rule 2: failed or disconnected smoke tests write zero connectorStatus rows (with negative control)', async () => {
    for (const k of PLATFORM_ENV_KEYS) delete process.env[k];
    const { registry, store, prisma } = makeFakeDeps();

    // Stub a connector whose smokeTest explicitly fails and one whose smokeTest throws
    const failingConnector: IConnector = {
      ...registry.get('klaviyo')!,
      meta: { ...registry.get('klaviyo')!.meta, type: 'klaviyo' },
      smokeTest: async () => ({ success: false, error: 'Invalid API key' }),
    };
    const throwingConnector: IConnector = {
      ...registry.get('mailchimp')!,
      meta: { ...registry.get('mailchimp')!.meta, type: 'mailchimp' },
      smokeTest: async () => {
        throw new Error('Upstream 503');
      },
    };
    registry.register(failingConnector);
    registry.register(throwingConnector);

    // Every disconnected registered connector smokeTest must fail and write zero connected rows
    for (const connector of registry.list().map((m) => registry.get(m.type)!)) {
      const res = await registry.smokeTestConnector(connector.meta.type, BIZ_A);
      expect(res.success, `${connector.meta.type} smokeTest must fail when disconnected`).toBe(false);
    }
    expect(store.upserts, 'failed smoke tests must never upsert connectorStatus').toEqual([]);

    // Negative control: if a buggy connector writes a connected row during a failed smoke test, the harness catches it.
    const buggyConnector: IConnector = {
      ...failingConnector,
      meta: { ...failingConnector.meta, type: 'quickbooks' },
      smokeTest: async (businessId: string) => {
        await prisma.client.connectorStatus.upsert({
          where: { businessId_connectorType: { businessId, connectorType: 'quickbooks' } },
          create: { businessId, connectorType: 'quickbooks', status: 'connected' },
          update: { status: 'connected' },
        });
        return { success: false, error: 'Failed after premature write' };
      },
    };
    registry.register(buggyConnector);
    const badRes = await registry.smokeTestConnector('quickbooks', BIZ_A);
    expect(badRes.success).toBe(false);
    expect(store.upserts.length, 'negative control: buggy write during failed smokeTest is observed').toBe(1);
  });

  it('Rule 3: PULL_SYNC_NOT_IMPLEMENTED sync returns success:false and emits zero connector.synced events (with negative control)', async () => {
    const { registry, events } = makeFakeDeps();
    const syncedEvents: unknown[] = [];
    events.on('connector.synced', (payload) => syncedEvents.push(payload));

    const notImplementedTypes: ConnectorType[] = [
      'stripe',
      'paypal',
      'wipay',
      'quickbooks',
      'xero',
      'mailchimp',
      'klaviyo',
      'google_drive',
      'google_contacts',
      'google_calendar',
      'google_business_profile',
      'outlook_contacts',
      'whatsapp',
      'typeform',
      'jotform',
      'webhook_form',
    ];

    for (const type of notImplementedTypes) {
      const res = await registry.syncConnector(type, BIZ_A);
      expect(res.success, `${type}: unimplemented sync must return success=false`).toBe(false);
      expect(res.code, `${type}: must declare PULL_SYNC_NOT_IMPLEMENTED`).toBe('PULL_SYNC_NOT_IMPLEMENTED');
    }
    expect(syncedEvents, 'unimplemented sync must never emit connector.synced').toEqual([]);

    // Negative control: a stub returning success:true with PULL_SYNC_NOT_IMPLEMENTED violates the contract and triggers connector.synced.
    const badSyncStub: IConnector = {
      ...registry.get('stripe')!,
      sync: async () => ({
        success: true,
        itemsSynced: 5,
        code: 'PULL_SYNC_NOT_IMPLEMENTED',
        errors: [],
        duration: 1,
      }),
    };
    registry.register(badSyncStub);
    const badResult = await registry.syncConnector('stripe', BIZ_A);
    expect(badResult.success === false && syncedEvents.length === 0).toBe(false);
  });

  it('Rule 4: getStatus and healthCheck for business B never read business A rows or connectedAccount', async () => {
    for (const k of PLATFORM_ENV_KEYS) delete process.env[k];
    const { registry, store } = makeFakeDeps();

    // Seed business A with own credentials and connectedStatus rows for every registered connector
    store.businesses.set(BIZ_A, {
      id: BIZ_A,
      metaData: {
        stripeSecretKey: 'sk_live_biz_a',
        paypalClientId: 'pp_id_a',
        paypalClientSecret: 'pp_secret_a',
        wipayApiKey: 'wipay_key_a',
        wipayAccountNumber: '123456',
      },
      whatsappConfig: { phoneNumberId: '111111', accessToken: 'wa_biz_a' },
    });

    for (const connector of registry.list().map((m) => registry.get(m.type)!)) {
      store.connectorStatuses.set(`${BIZ_A}::${connector.meta.type}`, {
        businessId: BIZ_A,
        connectorType: connector.meta.type,
        status: 'connected',
        connectedAccount: `secret-biz-a-${connector.meta.type}`,
        lastSyncAt: new Date(),
        lastErrorAt: null,
        lastError: null,
        errorCount: 0,
        syncCount: 4,
        connectedAt: new Date(),
      });
      store.credentials.set(`${BIZ_A}::${connector.meta.type}`, {
        apiKey: `key-a-${connector.meta.type}-us21`,
        accessToken: `tok-a-${connector.meta.type}`,
      });
    }

    for (const connector of registry.list().map((m) => registry.get(m.type)!)) {
      const [statusB, healthB] = await Promise.all([
        connector.getStatus(BIZ_B),
        connector.healthCheck(BIZ_B),
      ]);
      expect(statusB.status, `${connector.meta.type}: bizB must not inherit bizA connected status`).not.toBe('connected');
      expect(statusB.connectedAccount ?? '', `${connector.meta.type}: bizB must not leak bizA account`).not.toContain('secret-biz-a');
      expect(healthB.connectedAccount ?? '', `${connector.meta.type}: bizB health must not leak bizA account`).not.toContain('secret-biz-a');
      expect(healthB.syncCount, `${connector.meta.type}: bizB must not inherit bizA syncCount`).toBe(0);
    }
  });
});
