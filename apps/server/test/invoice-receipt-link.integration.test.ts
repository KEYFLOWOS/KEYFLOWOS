/**
 * V1-INVOICE-SHARE-DOORS (FU-L-062; JOURNEYS-RED-ROOT-CAUSE-2026-12-02 cluster C7; RND-D-V1-JOURNEYS 3.8), journey E7:
 * the receipt link of a paid invoice (REAL database, REAL CommerceController + CommerceService, REAL guards).
 *
 * A PAID invoice that was never shared has no PaymentLink row, and POST .../payment-link refuses PAID by design
 * (D-256: no pay link for a paid invoice), so the owner had no link to give the customer for their receipt. RND-D 3.8
 * rules this case: the packet becomes lane both, with a small server read, "the receipt link of a paid invoice".
 *
 * POST /commerce/businesses/:businessId/invoices/:invoiceId/receipt-link (the payment-link route's guards and scope:
 * AuthGuard, BusinessGuard, ModuleScopeGuard, revenue:write, and the D-46 helper first) answers { token, expiresAt }:
 * the invoice's newest live link where it has one, else one link made for it. The customer opens
 * /public/invoice/<token>, whose receipt is GET public/invoice-link/:token/receipt.
 *
 * Contract pinned here:
 *   RL-01  PAID with no link: 201 { token, expiresAt: null } and nothing else (no row ids); one active link row is
 *          written; a second call answers the same token and writes nothing.
 *   RL-02  PAID with live links: the newest live one's token, and no row written. An inactive or expired link is not
 *          handed out (a new one is made).
 *   RL-03  every status other than PAID: 409 naming the status, and no link row (a pay link stays on payment-link).
 *   RL-04  cross-tenant: B's invoice ids under A's business answer the 404 of an unknown id, whatever their status;
 *          under B's business the guard refuses A; a soft-deleted PAID invoice answers the same 404; nothing is written.
 *   RL-05  the link made for a PAID invoice opens its receipt, and is not a pay link: the payment intent is refused
 *          (409 already paid) with no Payment row, the token checkout is refused (400 already paid) before any
 *          provider, the pay page shows nothing owed, and POST payment-link still refuses the PAID invoice (D-256).
 *
 * Nothing on the boundary is mocked but the Gmail service, the event bus and the timeline write (recording stubs).
 * Identity attachment is the one stand-in: a test middleware reads `x-v92e-user` and attaches the seeded user row as
 * the Supabase-verifying AuthMiddleware would.
 *
 * Fixtures: prefix `v92e_` (registered in test/helpers/fixture-prefixes.json); hard-deleted by raw SQL
 * (sqlLikePrefix) in dependency order in beforeAll and afterAll; no $transaction wrapping.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type IORedis from 'ioredis';
import type { InvoiceStatus } from '@prisma/client';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v92e_';
const HEADER = 'x-v92e-user';
const RATE_LIMIT_NS = P;
const PREVIOUS_RATE_LIMIT_NS = process.env.RATE_LIMIT_KEY_NAMESPACE;
process.env.RATE_LIMIT_KEY_NAMESPACE = RATE_LIMIT_NS;

const ID = {
  ownerA: `${P}ownerA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  contactA: `${P}contactA`,
  contactB: `${P}contactB`,
};

const NOT_PAID = ['DRAFT', 'PENDING', 'SENT', 'OVERDUE', 'PARTIALLY_PAID', 'PARTIALLY_CREDITED', 'VOID', 'FAILED', 'FULLY_CREDITED'] as const;
const TOKEN = /^[A-Za-z0-9_-]{32,}$/;

let db: typeof import('@keyflow/db').db;
let app: INestApplication;
let redis: IORedis;

const eventStub = {
  emit: () => true,
  emitAsync: async () => [],
  on: () => undefined,
  off: () => undefined,
  once: () => undefined,
  removeListener: () => undefined,
};

async function cleanup() {
  for (const sql of [
    `DELETE FROM contact_events WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payments WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payment_links WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try { await db.$executeRawUnsafe(sql); } catch { /* best-effort */ }
  }
}

async function clearRateLimits() {
  const keys: string[] = await redis.keys(`pub_rate_limit:${RATE_LIMIT_NS}:*`);
  if (keys.length) await redis.del(...keys);
}

function agent() {
  return request(app.getHttpServer());
}

function receiptLink(biz: string, inv: string, as: string = ID.ownerA) {
  return agent().post(`/commerce/businesses/${biz}/invoices/${inv}/receipt-link`).set(HEADER, as).send({});
}

function payLink(biz: string, inv: string, as: string = ID.ownerA) {
  return agent().post(`/commerce/businesses/${biz}/invoices/${inv}/payment-link`).set(HEADER, as).send({});
}

let seq = 0;
/** Seeds one invoice of `biz` in `status` directly; a PAID one carries the cash payment that paid it. */
async function seedInvoice(biz: string, contact: string, status: InvoiceStatus) {
  seq += 1;
  const id = `${P}inv_${biz === ID.bizA ? 'a' : 'b'}_${status.toLowerCase()}_${seq}`;
  await db.invoice.create({
    data: {
      id,
      invoiceNumber: `V92E-${seq}`,
      status,
      subtotal: 300,
      total: 300,
      currency: 'TTD',
      businessId: biz,
      contactId: contact,
      dueDate: new Date(Date.now() + 5 * 86_400_000),
      ...(status === 'PAID' ? { paidAt: new Date() } : {}),
      ...(status === 'DRAFT' ? {} : { sentAt: new Date() }),
      items: { create: [{ description: 'V92E catering', quantity: 1, unitPrice: 300, total: 300 }] },
    },
  });
  if (status === 'PAID') {
    await db.payment.create({
      data: {
        id: `${P}pay_${seq}`, businessId: biz, invoiceId: id, amount: 300, currency: 'TTD', status: 'SUCCESSFUL',
        provider: 'cash', method: 'cash', providerPaymentId: `${P}pp_${seq}`,
      },
    });
  }
  return id;
}

async function linksOf(inv: string) {
  return db.paymentLink.findMany({ where: { invoiceId: inv }, orderBy: { createdAt: 'asc' } });
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { ValidationPipe } = await import('@nestjs/common');
  const { EventEmitter2 } = await import('@nestjs/event-emitter');
  const IORedis = (await import('ioredis')).default;
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { PublicRateLimitGuard } = await import('../src/core/guards/public-rate-limit.guard');
  const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
  const { TeamAuditInterceptor } = await import('../src/core/interceptors/team-audit.interceptor');
  const { TenantInterceptor } = await import('../src/core/tenant/tenant.interceptor');
  const { PlanLimitGuard } = await import('../src/modules/subscriptions/plan-limit.guard');
  const { SubscriptionsService } = await import('../src/modules/subscriptions/subscriptions.service');
  const { CommerceController } = await import('../src/modules/commerce/commerce.controller');
  const { CommerceService } = await import('../src/modules/commerce/commerce.service');
  const { CommerceStatsService } = await import('../src/modules/commerce/commerce-stats.service');
  const { InvoiceWorkflowService } = await import('../src/modules/commerce/invoice-workflow.service');
  const { InvoiceReceiptBuilderService } = await import('../src/modules/commerce/invoice-receipt-builder.service');
  const { GmailService } = await import('../src/modules/commerce/gmail.service');
  const { CommerceVisionService } = await import('../src/modules/commerce/commerce-vision.service');
  const { StoreReadinessService } = await import('../src/modules/commerce/store-readiness.service');
  const { PaymentEvidenceService } = await import('../src/modules/commerce/payment-evidence.service');
  const { TimeEntryService } = await import('../src/modules/time-tracking/time-entry.service');
  const { CatalogService } = await import('../src/modules/catalog/catalog.service');
  const { PublicEventsService } = await import('../src/modules/public-events/public-events.service');
  const { CrmService } = await import('../src/modules/crm/crm.service');
  const { RevenuePostingService } = await import('../src/modules/finance/revenue-posting.service');
  const { PostingService } = await import('../src/modules/finance/posting.service');
  const { ChartOfAccountsSeederService } = await import('../src/modules/finance/chart-of-accounts-seeder.service');
  const { ExpensePostingService } = await import('../src/modules/finance/expense-posting.service');
  const { TimelineService } = await import('../src/modules/timeline/timeline.service');
  const { PaymentsController } = await import('../src/modules/payments/payments.controller');
  const { PaymentsService } = await import('../src/modules/payments/payments.service');

  redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 2, lazyConnect: false });

  const moduleRef = await Test.createTestingModule({
    controllers: [CommerceController, PaymentsController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      PublicRateLimitGuard,
      PlanLimitGuard,
      TeamAuditInterceptor,
      { provide: REDIS_CLIENT, useValue: redis },
      CommerceService,
      // The token checkout (POST /payments/public/invoice-link/:token/checkout); no connector is provided, so no
      // provider can be called.
      PaymentsService,
      InvoiceWorkflowService,
      InvoiceReceiptBuilderService,
      RevenuePostingService,
      PostingService,
      ChartOfAccountsSeederService,
      { provide: ExpensePostingService, useValue: { onProductSold: async () => null } },
      { provide: EventEmitter2, useValue: eventStub },
      { provide: CrmService, useValue: { logContactEvent: async () => null } },
      { provide: SubscriptionsService, useValue: { checkLimit: async () => ({ allowed: true }) } },
      { provide: CommerceStatsService, useValue: { invalidateCache: () => undefined } },
      { provide: CatalogService, useValue: {} },
      { provide: PublicEventsService, useValue: { attachVisitorToContact: async () => undefined } },
      { provide: TimelineService, useValue: { recordEvent: async () => null } },
      { provide: TimeEntryService, useValue: {} },
      { provide: GmailService, useValue: { sendEmail: async () => ({ messageId: `${P}msg` }) } },
      { provide: CommerceVisionService, useValue: {} },
      { provide: StoreReadinessService, useValue: {} },
      { provide: PaymentEvidenceService, useValue: {} },
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  // Identity attachment only. No guard is overridden.
  app.use(async (req: Request & { user?: { id: string; email: string; role: unknown } }, _res: Response, next: NextFunction) => {
    const header = req.headers[HEADER];
    const id = typeof header === 'string' ? header : undefined;
    if (id && id.startsWith(P)) {
      const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
      if (user) req.user = { id: user.id, email: user.email, role: user.role };
    }
    next();
  });
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalInterceptors(new TenantInterceptor(moduleRef.get(PrismaService)));
  await app.init();

  await cleanup(); // in case a prior run aborted

  for (const [owner, biz, contact, tag] of [
    [ID.ownerA, ID.bizA, ID.contactA, 'A'],
    [ID.ownerB, ID.bizB, ID.contactB, 'B'],
  ] as const) {
    await db.user.create({ data: { id: owner, email: `${P}owner_${tag.toLowerCase()}@test.local`, role: 'USER' } });
    await db.business.create({ data: { id: biz, name: `V92E ${tag}`, slug: `${P}${tag.toLowerCase()}`, ownerId: owner, currency: 'TTD' } });
    await db.membership.create({ data: { id: `${P}m_${tag}`, userId: owner, businessId: biz, role: 'OWNER' } });
    await db.contact.create({ data: { id: contact, businessId: biz, firstName: 'V92E', lastName: `Customer ${tag}`, email: `${P}customer_${tag.toLowerCase()}@test.local` } });
  }
}, 180_000);

afterAll(async () => {
  if (app) await app.close();
  if (db) await cleanup();
  if (redis) {
    await clearRateLimits().catch(() => undefined);
    await redis.quit();
  }
  if (PREVIOUS_RATE_LIMIT_NS === undefined) delete process.env.RATE_LIMIT_KEY_NAMESPACE;
  else process.env.RATE_LIMIT_KEY_NAMESPACE = PREVIOUS_RATE_LIMIT_NS;
});

beforeEach(async () => {
  await clearRateLimits();
});

describe('POST receipt-link: the receipt link of a paid invoice (V1-INVOICE-SHARE-DOORS, RND-D 3.8)', () => {
  it('RL-01 PAID with no link: one link is made and its token answered (no row ids); a second call answers the same token', async () => {
    const inv = await seedInvoice(ID.bizA, ID.contactA, 'PAID');
    expect(await linksOf(inv)).toEqual([]);

    const res = await receiptLink(ID.bizA, inv);

    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(['expiresAt', 'token']);
    expect(res.body.token).toMatch(TOKEN);
    expect(res.body.expiresAt).toBeNull();
    const links = await linksOf(inv);
    expect(links.map((l) => [l.token, l.active, l.expiresAt, l.businessId])).toEqual([[res.body.token, true, null, ID.bizA]]);

    const again = await receiptLink(ID.bizA, inv);
    expect(again.status).toBe(201);
    expect(again.body.token).toBe(res.body.token);
    expect(await linksOf(inv)).toHaveLength(1);
  });

  it('RL-02 PAID with live links: the newest live token, and nothing written; an inactive or expired link is never handed out', async () => {
    const inv = await seedInvoice(ID.bizA, ID.contactA, 'PAID');
    await db.paymentLink.create({ data: { invoiceId: inv, businessId: ID.bizA, token: `${P}tok_older_live_00000000000000001`, createdAt: new Date(Date.now() - 60_000) } });
    await db.paymentLink.create({ data: { invoiceId: inv, businessId: ID.bizA, token: `${P}tok_newest_live_0000000000000001` } });

    const res = await receiptLink(ID.bizA, inv);

    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.token).toBe(`${P}tok_newest_live_0000000000000001`);
    expect(await linksOf(inv)).toHaveLength(2);

    const dead = await seedInvoice(ID.bizA, ID.contactA, 'PAID');
    await db.paymentLink.create({ data: { invoiceId: dead, businessId: ID.bizA, token: `${P}tok_revoked_00000000000000000001`, active: false } });
    await db.paymentLink.create({ data: { invoiceId: dead, businessId: ID.bizA, token: `${P}tok_expired_00000000000000000001`, expiresAt: new Date(Date.now() - 86_400_000) } });

    const fresh = await receiptLink(ID.bizA, dead);

    expect(fresh.status, JSON.stringify(fresh.body)).toBe(201);
    expect(fresh.body.token).not.toBe(`${P}tok_revoked_00000000000000000001`);
    expect(fresh.body.token).not.toBe(`${P}tok_expired_00000000000000000001`);
    expect(fresh.body.token).toMatch(TOKEN);
    expect(await linksOf(dead)).toHaveLength(3);
  });

  it.each(NOT_PAID)('RL-03 %s: 409 naming the status, and no link row (a pay link stays on payment-link)', async (status) => {
    const inv = await seedInvoice(ID.bizA, ID.contactA, status);

    const res = await receiptLink(ID.bizA, inv);

    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(JSON.stringify(res.body)).toContain(`this invoice is ${status}`);
    expect(JSON.stringify(res.body)).not.toContain(`V92E-`);
    expect(await linksOf(inv)).toEqual([]);
  });

  it("RL-04 B's invoice ids under A's business answer the unknown id's 404; B's business refuses A; nothing is written", async () => {
    const unknown = await receiptLink(ID.bizA, `${P}inv_no_such_invoice`);
    expect(unknown.status).toBe(404);

    for (const status of ['PAID', 'SENT'] as const) {
      const inv = await seedInvoice(ID.bizB, ID.contactB, status);
      const cross = await receiptLink(ID.bizA, inv);
      expect(cross.status, `${status}: ${JSON.stringify(cross.body)}`).toBe(404);
      expect(cross.body.message).toBe(unknown.body.message);
      expect((await receiptLink(ID.bizB, inv, ID.ownerA)).status).toBe(403);
      expect(await linksOf(inv)).toEqual([]);
    }

    const deleted = await seedInvoice(ID.bizA, ID.contactA, 'PAID');
    await db.invoice.update({ where: { id: deleted }, data: { deletedAt: new Date() } });
    const gone = await receiptLink(ID.bizA, deleted);
    expect(gone.status, JSON.stringify(gone.body)).toBe(404);
    expect(gone.body.message).toBe(unknown.body.message);
    expect(await linksOf(deleted)).toEqual([]);
  });

  it('RL-05 the link made for a PAID invoice opens its receipt and takes no money; payment-link still refuses PAID (D-256)', async () => {
    const inv = await seedInvoice(ID.bizA, ID.contactA, 'PAID');
    const { body } = await receiptLink(ID.bizA, inv);
    const token = body.token as string;

    const receipt = await agent().get(`/commerce/public/invoice-link/${token}/receipt`);
    expect(receipt.status, JSON.stringify(receipt.body)).toBe(200);
    expect(receipt.body.invoiceNumber).toMatch(/^V92E-/);
    expect(receipt.body.status).toBe('PAID');
    expect(Number(receipt.body.amountPaid)).toBe(300);

    const viewRes = await agent().get(`/commerce/public/invoice-link/${token}`);
    expect(viewRes.body.ok).toBe(true);
    expect(viewRes.body.invoice.status).toBe('PAID');
    expect(Number(viewRes.body.balance.amountDue)).toBe(0);

    const paymentsBefore = await db.payment.count({ where: { invoiceId: inv } });
    const intent = await agent().post(`/commerce/public/invoice-link/${token}/payment-intent`).send({ method: 'bank_transfer', amount: 50 });
    expect(intent.status, JSON.stringify(intent.body)).toBe(409);
    expect(JSON.stringify(intent.body)).toMatch(/already paid/i);
    expect(await db.payment.count({ where: { invoiceId: inv } })).toBe(paymentsBefore);

    const checkout = await agent()
      .post(`/payments/public/invoice-link/${token}/checkout`)
      .send({ gateway: 'wipay', returnUrl: 'https://return.v92e.test/done' });
    expect(checkout.status, JSON.stringify(checkout.body)).toBe(400);
    expect(JSON.stringify(checkout.body)).toMatch(/already paid/i);
    expect(await db.payment.count({ where: { invoiceId: inv } })).toBe(paymentsBefore);

    const pay = await payLink(ID.bizA, inv);
    expect(pay.status, JSON.stringify(pay.body)).toBe(409);
    expect(JSON.stringify(pay.body)).toContain('Cannot create payment link for a paid or voided invoice');
    expect(await linksOf(inv)).toHaveLength(1);
  });
});
