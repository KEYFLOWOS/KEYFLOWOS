/**
 * FU-L-016 (CHECKOUT-BY-ID-HARDENING, RND-F-PIPELINE / RND-D 3.9, D-379):
 * Real-HTTP + real-PostgreSQL + real-AuthMiddleware proof across all four
 * bare-id routes:
 *
 *   1. GET  /commerce/invoices/:invoiceId
 *   2. GET  /payments/invoice/:invoiceId/status
 *   3. GET  /payments/invoice/:invoiceId/gateways
 *   4. POST /payments/create-checkout  (invoice, mass_comm, event_ticket)
 *
 * Unlike harness-header tests (`x-test-user`), every caller here authenticates
 * solely with an `Authorization: Bearer <HS256 JWT>` verified by the real
 * `AuthMiddleware` + `SupabaseAuthService` + `PrismaService` + Redis stack.
 *
 * Positive control: the invoice's business owner (`ownerA`) signed in through
 * `AuthMiddleware` succeeds on all four bare-id routes (200 / 201).
 * Negative controls: an anonymous request, a forged wrong-secret JWT, a
 * signed-in non-member (`ownerB`), and a signed-in member with `revenue:none`
 * (`revNoneA`) all receive the exact unknown-id answer and never invoke the
 * provider checkout edge.
 *
 * Fixtures: prefix `v98q_` (registered in test/helpers/fixture-prefixes.json);
 * hard-deleted by raw SQL in beforeAll and afterAll via sqlLikePrefix(P).
 */
import 'reflect-metadata';
import path from 'path';
import { createHmac, randomUUID } from 'crypto';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { InvoiceWorkflowService } from '../src/modules/commerce/invoice-workflow.service';
import type { RevenuePostingService } from '../src/modules/finance/revenue-posting.service';
import type { WiPayConnector } from '../src/core/connectors/implementations/wipay.connector';
import type { PayPalConnector } from '../src/core/connectors/implementations/paypal.connector';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v98q_';
const JWT_SECRET = `${P}local-jwt-signing-secret-0123456789`;
const WRONG_SECRET = `${P}wrong-jwt-signing-secret-9876543210`;

const PINNED_KEYS = [
  'SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_JWT_SECRET',
  'ADMIN_JWT_SECRET',
  'AUTH_REQUIRE_EMAIL_VERIFICATION',
  'RATE_LIMIT_KEY_NAMESPACE',
] as const;

const savedEnv: Partial<Record<(typeof PINNED_KEYS)[number], string | undefined>> = {};

const ID = {
  ownerA: `${P}ownerA`,
  revNoneA: `${P}revNoneA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  contactA: `${P}contactA`,
  campaignA: `${P}campaignA`,
  invPlain: `${P}invPlain`,
  invCampaign: `${P}invCampaign`,
  invTicket: `${P}invTicket`,
  payLinkPlain: `${P}payLinkPlain`,
  eventA: `${P}eventA`,
  attendeeA: `${P}attendeeA`,
};

function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signToken(secret: string, sub: string, email: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({
    sub,
    email,
    aud: 'authenticated',
    role: 'authenticated',
    iat: now,
    exp: now + 600,
    jti: randomUUID(),
  });
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

interface MinimalDb {
  $connect(): Promise<void>;
  $disconnect(): Promise<void>;
  $executeRawUnsafe(sql: string): Promise<unknown>;
  user: { create(args: unknown): Promise<unknown> };
  business: { create(args: unknown): Promise<unknown> };
  membership: { create(args: unknown): Promise<unknown> };
  contact: { create(args: unknown): Promise<unknown> };
  emailCampaign: { create(args: unknown): Promise<unknown> };
  invoice: { create(args: unknown): Promise<unknown> };
  paymentLink: { create(args: unknown): Promise<unknown> };
  event: { create(args: unknown): Promise<unknown> };
  eventAttendee: { create(args: unknown): Promise<unknown> };
}

let db: MinimalDb;
let app: INestApplication;
let redis: { quit: () => Promise<unknown> } | undefined;
let providerCheckoutSpy: ReturnType<typeof vi.fn>;
const realFetch = globalThis.fetch;
const outboundFetches: string[] = [];

async function cleanup() {
  for (const sql of [
    `DELETE FROM payment_links WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM event_attendees WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM events WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoices WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM email_campaigns WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort */
    }
  }
}

let rateLimitSeq = 0;

function bearer(req: request.Test, token?: string): request.Test {
  process.env.RATE_LIMIT_KEY_NAMESPACE = `${P}${++rateLimitSeq}`;
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
}

const ownerAToken = () => signToken(JWT_SECRET, ID.ownerA, `${ID.ownerA}@test.local`);
const ownerBToken = () => signToken(JWT_SECRET, ID.ownerB, `${ID.ownerB}@test.local`);
const revNoneToken = () => signToken(JWT_SECRET, ID.revNoneA, `${ID.revNoneA}@test.local`);
const forgedOwnerAToken = () => signToken(WRONG_SECRET, ID.ownerA, `${ID.ownerA}@test.local`);

beforeAll(async () => {
  for (const k of PINNED_KEYS) savedEnv[k] = process.env[k];
  for (const k of PINNED_KEYS) delete process.env[k];
  // Local test-only JWT verification path (NODE_ENV=test + unset SUPABASE_URL + SUPABASE_JWT_SECRET).
  process.env.SUPABASE_JWT_SECRET = JWT_SECRET;

  globalThis.fetch = (async (input: unknown) => {
    outboundFetches.push(String(input instanceof Request ? input.url : input));
    throw new Error('v98q: unexpected outbound fetch in bare-id real-auth integration test');
  }) as typeof fetch;

  const { Test } = await import('@nestjs/testing');
  const IORedis = (await import('ioredis')).default;
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { SupabaseAuthService } = await import('../src/core/auth/supabase-auth.service');
  const { AuthMiddleware } = await import('../src/core/auth/auth.middleware');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { PublicRateLimitGuard } = await import('../src/core/guards/public-rate-limit.guard');
  const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
  const { configureNestApp } = await import('../src/app-bootstrap');
  const { CommerceController } = await import('../src/modules/commerce/commerce.controller');
  const { CommerceService } = await import('../src/modules/commerce/commerce.service');
  const { TimeEntryService } = await import('../src/modules/time-tracking/time-entry.service');
  const { InvoiceReceiptBuilderService } = await import('../src/modules/commerce/invoice-receipt-builder.service');
  const { GmailService } = await import('../src/modules/commerce/gmail.service');
  const { CommerceVisionService } = await import('../src/modules/commerce/commerce-vision.service');
  const { SubscriptionsService } = await import('../src/modules/subscriptions/subscriptions.service');
  const { StoreReadinessService } = await import('../src/modules/commerce/store-readiness.service');
  const { PaymentEvidenceService } = await import('../src/modules/commerce/payment-evidence.service');
  const { PaymentsController } = await import('../src/modules/payments/payments.controller');
  const { PaymentsService } = await import('../src/modules/payments/payments.service');

  const prisma = new PrismaService();
  db = prisma.client as unknown as MinimalDb;
  await db.$connect();

  const client = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    maxRetriesPerRequest: 2,
    lazyConnect: false,
  });
  redis = client;

  const commerce = Object.create(CommerceService.prototype) as InstanceType<typeof CommerceService>;
  Object.defineProperty(commerce, 'prisma', { value: prisma, configurable: true });

  const payments = new PaymentsService(
    prisma,
    commerce,
    {} as InvoiceWorkflowService,
    {} as RevenuePostingService,
    {} as WiPayConnector,
    {} as PayPalConnector,
  );
  providerCheckoutSpy = vi.fn(async () => ({
    type: 'redirect' as const,
    redirectUrl: 'https://provider.test/v98q-session',
  }));
  (payments as unknown as { createInvoiceCheckout: typeof providerCheckoutSpy }).createInvoiceCheckout =
    providerCheckoutSpy;

  const unusedCollaborator = {};

  const moduleRef = await Test.createTestingModule({
    controllers: [CommerceController, PaymentsController],
    providers: [
      { provide: PrismaService, useValue: prisma },
      SupabaseAuthService,
      AuthMiddleware,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      PublicRateLimitGuard,
      { provide: REDIS_CLIENT, useValue: client },
      { provide: CommerceService, useValue: commerce },
      { provide: PaymentsService, useValue: payments },
      { provide: TimeEntryService, useValue: unusedCollaborator },
      { provide: InvoiceReceiptBuilderService, useValue: unusedCollaborator },
      { provide: GmailService, useValue: unusedCollaborator },
      { provide: CommerceVisionService, useValue: unusedCollaborator },
      { provide: SubscriptionsService, useValue: unusedCollaborator },
      { provide: StoreReadinessService, useValue: unusedCollaborator },
      { provide: PaymentEvidenceService, useValue: unusedCollaborator },
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  configureNestApp(app);
  const middleware = moduleRef.get(AuthMiddleware);
  app.use((req: never, res: never, next: () => void) => middleware.use(req, res, next));
  await app.init();

  await cleanup();

  await db.user.create({
    data: { id: ID.ownerA, email: `${P}ownerA@test.local`, name: 'Owner A', role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.revNoneA, email: `${P}revNoneA@test.local`, name: 'Rev None A', role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.ownerB, email: `${P}ownerB@test.local`, name: 'Owner B', role: 'USER' },
  });

  await db.business.create({
    data: { id: ID.bizA, name: 'Biz A', slug: `${P}biz-a`, ownerId: ID.ownerA, currency: 'TTD' },
  });
  await db.business.create({
    data: { id: ID.bizB, name: 'Biz B', slug: `${P}biz-b`, ownerId: ID.ownerB, currency: 'TTD' },
  });

  await db.membership.create({
    data: { id: `${P}mem_ownerA`, userId: ID.ownerA, businessId: ID.bizA, role: 'OWNER' },
  });
  await db.membership.create({
    data: {
      id: `${P}mem_revNoneA`,
      userId: ID.revNoneA,
      businessId: ID.bizA,
      role: 'STAFF',
      permissionScopes: { revenue: 'none' },
    },
  });
  await db.membership.create({
    data: { id: `${P}mem_ownerB`, userId: ID.ownerB, businessId: ID.bizB, role: 'OWNER' },
  });

  await db.contact.create({
    data: { id: ID.contactA, businessId: ID.bizA, firstName: 'Jane', lastName: 'Client', email: `${P}jane@test.local` },
  });

  await db.emailCampaign.create({
    data: {
      id: ID.campaignA,
      businessId: ID.bizA,
      name: 'V98Q Campaign',
      subject: 'Hello',
      body: 'Body',
      status: 'DRAFT',
    },
  });

  await db.invoice.create({
    data: {
      id: ID.invPlain,
      businessId: ID.bizA,
      contactId: ID.contactA,
      invoiceNumber: `${P}INV-001`,
      status: 'SENT',
      currency: 'TTD',
      subtotal: 250,
      taxRate: 0,
      taxAmount: 0,
      total: 250,
    },
  });

  // Live payment link on invPlain proves that a live link still never opens bare-id routes to non-operators.
  await db.paymentLink.create({
    data: {
      id: ID.payLinkPlain,
      businessId: ID.bizA,
      invoiceId: ID.invPlain,
      token: `${P}live-token-${randomUUID()}`,
      active: true,
    },
  });

  await db.invoice.create({
    data: {
      id: ID.invCampaign,
      businessId: ID.bizA,
      contactId: ID.contactA,
      campaignId: ID.campaignA,
      invoiceNumber: `${P}INV-002`,
      status: 'SENT',
      currency: 'TTD',
      subtotal: 120,
      taxRate: 0,
      taxAmount: 0,
      total: 120,
    },
  });

  await db.invoice.create({
    data: {
      id: ID.invTicket,
      businessId: ID.bizA,
      contactId: ID.contactA,
      invoiceNumber: `${P}INV-003`,
      status: 'SENT',
      currency: 'TTD',
      subtotal: 80,
      taxRate: 0,
      taxAmount: 0,
      total: 80,
    },
  });

  await db.event.create({
    data: {
      id: ID.eventA,
      businessId: ID.bizA,
      name: 'V98Q Summit',
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 90_000_000),
      status: 'PUBLISHED',
    },
  });

  await db.eventAttendee.create({
    data: {
      id: ID.attendeeA,
      businessId: ID.bizA,
      eventId: ID.eventA,
      name: 'Ticket Buyer',
      email: `${P}buyer@test.local`,
      paymentId: ID.invTicket,
    },
  });
}, 60_000);

afterAll(async () => {
  globalThis.fetch = realFetch;
  if (db) {
    await cleanup();
    await db.$disconnect();
  }
  if (app) await app.close();
  if (redis) await redis.quit();
  for (const k of PINNED_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

beforeEach(() => {
  providerCheckoutSpy.mockClear();
  outboundFetches.length = 0;
});

describe('FU-L-016: real-HTTP operator success on all four bare-id routes via real AuthMiddleware', () => {
  it('FU-L-016-01: GET /commerce/invoices/:invoiceId succeeds for an operator signed in via real Bearer JWT and fails closed for anon/forged/non-member/revenue:none', async () => {
    const ok = await bearer(
      request(app.getHttpServer()).get(`/commerce/invoices/${ID.invPlain}`),
      ownerAToken(),
    );
    expect(ok.status).toBe(200);
    expect(ok.body.id).toBe(ID.invPlain);
    expect(ok.body.invoiceNumber).toBe(`${P}INV-001`);
    expect(ok.body.status).toBe('SENT');
    expect(Number(ok.body.total)).toBe(250);

    for (const [label, tok] of [
      ['anonymous', undefined],
      ['forged-secret JWT', forgedOwnerAToken()],
      ['non-member ownerB', ownerBToken()],
      ['revenue:none member', revNoneToken()],
    ] as const) {
      const res = await bearer(request(app.getHttpServer()).get(`/commerce/invoices/${ID.invPlain}`), tok);
      expect(res.status, label).toBe(404);
    }
    expect(outboundFetches).toEqual([]);
  });

  it('FU-L-016-02: GET /payments/invoice/:invoiceId/status succeeds for an operator signed in via real Bearer JWT and fails closed for non-operators', async () => {
    const ok = await bearer(
      request(app.getHttpServer()).get(`/payments/invoice/${ID.invPlain}/status`),
      ownerAToken(),
    );
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({
      status: 'SENT',
      paid: 0,
      remaining: 250,
      currency: 'TTD',
      lastPaymentAt: null,
    });

    for (const [label, tok] of [
      ['anonymous', undefined],
      ['forged-secret JWT', forgedOwnerAToken()],
      ['non-member ownerB', ownerBToken()],
      ['revenue:none member', revNoneToken()],
    ] as const) {
      const res = await bearer(request(app.getHttpServer()).get(`/payments/invoice/${ID.invPlain}/status`), tok);
      expect(res.status, label).toBe(404);
    }
    expect(outboundFetches).toEqual([]);
  });

  it('FU-L-016-03: GET /payments/invoice/:invoiceId/gateways succeeds for an operator signed in via real Bearer JWT and fails closed for non-operators', async () => {
    const ok = await bearer(
      request(app.getHttpServer()).get(`/payments/invoice/${ID.invPlain}/gateways`),
      ownerAToken(),
    );
    expect(ok.status).toBe(200);
    expect(Array.isArray(ok.body)).toBe(true);

    for (const [label, tok] of [
      ['anonymous', undefined],
      ['forged-secret JWT', forgedOwnerAToken()],
      ['non-member ownerB', ownerBToken()],
      ['revenue:none member', revNoneToken()],
    ] as const) {
      const res = await bearer(request(app.getHttpServer()).get(`/payments/invoice/${ID.invPlain}/gateways`), tok);
      expect(res.status, label).toBe(404);
    }
    expect(outboundFetches).toEqual([]);
  });

  it('FU-L-016-04: POST /payments/create-checkout succeeds for an operator signed in via real Bearer JWT across invoice, mass_comm and event_ticket, and refuses non-operators before any provider call', async () => {
    const payloads = [
      { payableType: 'invoice' as const, payableId: ID.invPlain, expectedRefusalStatus: 404 },
      { payableType: 'mass_comm' as const, payableId: ID.invCampaign, expectedRefusalStatus: 400 },
      { payableType: 'event_ticket' as const, payableId: ID.attendeeA, expectedRefusalStatus: 400 },
    ];

    for (const { payableType, payableId } of payloads) {
      providerCheckoutSpy.mockClear();
      const ok = await bearer(
        request(app.getHttpServer())
          .post('/payments/create-checkout')
          .send({
            payableType,
            payableId,
            gateway: 'stripe',
            successUrl: 'https://app.keyflowos.com/ok',
            cancelUrl: 'https://app.keyflowos.com/cancel',
          }),
        ownerAToken(),
      );
      expect(ok.status, payableType).toBe(201);
      expect(ok.body).toEqual({
        type: 'redirect',
        redirectUrl: 'https://provider.test/v98q-session',
      });
      expect(providerCheckoutSpy, payableType).toHaveBeenCalledTimes(1);
    }

    // Negative controls: real AuthMiddleware fails closed and never invokes createInvoiceCheckout.
    for (const { payableType, payableId, expectedRefusalStatus } of payloads) {
      for (const [label, tok] of [
        ['anonymous', undefined],
        ['forged-secret JWT', forgedOwnerAToken()],
        ['non-member ownerB', ownerBToken()],
        ['revenue:none member', revNoneToken()],
      ] as const) {
        providerCheckoutSpy.mockClear();
        const res = await bearer(
          request(app.getHttpServer())
            .post('/payments/create-checkout')
            .send({
              payableType,
              payableId,
              gateway: 'stripe',
              successUrl: 'https://app.keyflowos.com/ok',
              cancelUrl: 'https://app.keyflowos.com/cancel',
            }),
          tok,
        );
        expect(res.status, `${payableType} / ${label}`).toBe(expectedRefusalStatus);
        expect(providerCheckoutSpy, `${payableType} / ${label}`).not.toHaveBeenCalled();
      }
    }
    expect(outboundFetches).toEqual([]);
  });
});
