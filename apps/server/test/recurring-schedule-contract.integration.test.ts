/**
 * RECURRING-SCHEDULE-CONTRACT (FU-L-079, server half; RND-E-MONEY-MATHS packet 1), REAL database.
 *
 * The recurring panel posted `lineItems`, `taxRate`, `discountType`, `discountValue` and `notes`, with no `amount`,
 * no `startDate` and no `metadata`. The controller took an inline body type, which the global ValidationPipe does not
 * validate, so the body reached `recurringInvoice.create` with `amount: undefined` and `new Date(undefined)` and the
 * create answered 500. A schedule's `metadata.taxRate` and discount were never read: the run billed every schedule
 * with tax 0 and no discount, so a schedule of 2.5 x 100.00 at 12.5% billed 250.00, not 281.25.
 *
 *   RSC-S01 POST the body the panel sent: 400 naming the missing fields, nothing written (main: 500).
 *   RSC-S02 A schedule of metadata.items [2.5 x 100.00] with metadata.taxRate 12.5 bills 281.25: subtotal 250.00,
 *           tax 31.25, the invoice records its tax rate (main: 250.00, tax 0).
 *   RSC-S03 metadata.discountType / discountValue are applied after tax on the pre-discount subtotal, the invoice
 *           rule (D-164 unchanged): 2.5 x 100.00 at 12.5% less 10% bills 256.25.
 *   RSC-S04 metadata.taxRate and discounts are held to the invoice ranges: 400 with the invoice wording, nothing
 *           written, on create and on update.
 *   RSC-S05 the stored `amount` of a schedule without items is rounded to cents (roundMoney): 150.004 is stored as 150.
 *   RSC-S06 a create with every field the contract names answers 201 and stores metadata as typed (no `lineItems`).
 *
 * Review repairs (RECUR-correctness A1/A2, RECUR-security A1/A3):
 *   RSC-S07 a stored row with no items bills `amount` at run time whatever its tax or discount holds
 *           ({taxRate: "12.5"}, {taxRate: 150}, {discountType: "percent"}), as on main.
 *   RSC-S08 with items, the stored `amount` is the total they bill: a stated 999 is stored as 281.25, a PATCH of
 *           `amount` alone keeps it, a PATCH of metadata re-prices it.
 *   RSC-S09 a stored row with items whose tax the invoice rules refuse is paused with the reason on its run, billed
 *           nothing, and not refused again on the next run.
 *
 * Wiring: RecurringInvoiceController over the real RecurringInvoiceService, InvoiceWorkflowService, posting chain
 * and the global ValidationPipe options production uses. The runner's due-schedule scan is scoped to this suite's
 * business so a run never bills another suite's schedules; the scan's own where clause is kept. Fixtures: prefix
 * `v92y_`, removed by raw SQL with sqlLikePrefix() before and after.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type Redis from 'ioredis';
import { sqlLikePrefix } from './helpers/sql-like.js';
import type { RecurringInvoiceService } from '../src/modules/commerce/recurring-invoice.service';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v92y_';
const HEADER = 'x-v92y-user';

const ID = {
  owner: `${P}owner`,
  biz: `${P}biz`,
  contact: `${P}contact`,
};

type Db = (typeof import('@keyflow/db'))['db'];
type ScheduleFindManyArgs = NonNullable<Parameters<Db['recurringInvoice']['findMany']>[0]>;
type ActingRequest = Request & { user?: { id: string; email: string | null; role: string } };

let db: Db;
let app: INestApplication;
let redis: Redis;
let runner: RecurringInvoiceService;

const eventRecorder = {
  emit: () => true,
  emitAsync: async () => [],
  on: () => undefined,
  off: () => undefined,
  once: () => undefined,
  removeListener: () => undefined,
};

/** The client the runner reads: its due-schedule scan sees only this suite's business. */
function scopedClient(client: Db): Db {
  const scopedSchedules = new Proxy(client.recurringInvoice, {
    get(target, prop) {
      if (prop === 'findMany') {
        return (args: ScheduleFindManyArgs = {}) =>
          target.findMany({ ...args, where: { AND: [args.where ?? {}, { businessId: ID.biz }] } });
      }
      const value: unknown = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return new Proxy(client, {
    get(target, prop) {
      if (prop === 'recurringInvoice') return scopedSchedules;
      const value: unknown = Reflect.get(target, prop);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

async function cleanup() {
  for (const sql of [
    `DELETE FROM ledger_entries WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_transactions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM recurring_invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM chart_of_accounts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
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

function agent() {
  return request(app.getHttpServer());
}

function postSchedule(body: Record<string, unknown>) {
  return agent().post(`/commerce/businesses/${ID.biz}/recurring-invoices`).set(HEADER, ID.owner).send(body);
}

function patchSchedule(id: string, body: Record<string, unknown>) {
  return agent().patch(`/commerce/businesses/${ID.biz}/recurring-invoices/${id}`).set(HEADER, ID.owner).send(body);
}

async function scheduleCount(): Promise<number> {
  return db.recurringInvoice.count({ where: { businessId: ID.biz } });
}

/** One minute ago: the schedule is due on the next run. */
function pastDate(): string {
  return new Date(Date.now() - 60_000).toISOString();
}

/** A contract-valid create body; `over` replaces or adds fields. */
function scheduleBody(name: string, over: Record<string, unknown> = {}): Record<string, unknown> {
  const due = pastDate();
  return {
    contactId: ID.contact,
    name: `${P}${name}`,
    frequency: 'MONTHLY',
    amount: 281.25,
    startDate: due,
    nextRunDate: due,
    metadata: {
      items: [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100 }],
      taxRate: 12.5,
    },
    ...over,
  };
}

/** Runs the scheduler and answers the invoice it generated for `scheduleId`, with its lines. */
async function billedInvoice(scheduleId: string) {
  const results = await runner.processRecurringInvoices();
  const match = results.find((r) => r.recurringId === scheduleId);
  const schedule = await db.recurringInvoice.findUnique({ where: { id: scheduleId }, select: { lastError: true } });
  expect(match, `schedule ${scheduleId} was not billed: ${schedule?.lastError ?? 'no error recorded'}`).toBeTruthy();
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: match!.invoiceId }, include: { items: true } });
  return {
    ...inv,
    subtotal: Number(inv.subtotal),
    taxAmount: inv.taxAmount != null ? Number(inv.taxAmount) : null,
    discountValue: inv.discountValue != null ? Number(inv.discountValue) : null,
    discountAmount: inv.discountAmount != null ? Number(inv.discountAmount) : null,
    total: Number(inv.total),
    items: inv.items.map((it: any) => ({
      ...it,
      unitPrice: Number(it.unitPrice),
      total: Number(it.total),
    })),
  };
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { ValidationPipe } = await import('@nestjs/common');
  const { EventEmitter2 } = await import('@nestjs/event-emitter');
  const IORedis = (await import('ioredis')).default;
  const { GLOBAL_VALIDATION_PIPE_OPTIONS } = await import('../src/app-bootstrap');
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
  const { TeamAuditInterceptor } = await import('../src/core/interceptors/team-audit.interceptor');
  const { SubscriptionsService } = await import('../src/modules/subscriptions/subscriptions.service');
  const { RecurringInvoiceController } = await import('../src/modules/commerce/recurring-invoice.controller');
  const { RecurringInvoiceService } = await import('../src/modules/commerce/recurring-invoice.service');
  const { InvoiceWorkflowService } = await import('../src/modules/commerce/invoice-workflow.service');
  const { InvoiceReceiptBuilderService } = await import('../src/modules/commerce/invoice-receipt-builder.service');
  const { RevenuePostingService } = await import('../src/modules/finance/revenue-posting.service');
  const { ExpensePostingService } = await import('../src/modules/finance/expense-posting.service');
  const { PostingService } = await import('../src/modules/finance/posting.service');
  const { ChartOfAccountsSeederService } = await import('../src/modules/finance/chart-of-accounts-seeder.service');
  const { CrmService } = await import('../src/modules/crm/crm.service');
  const { TimelineService } = await import('../src/modules/timeline/timeline.service');

  redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 2, lazyConnect: false });

  const moduleRef = await Test.createTestingModule({
    controllers: [RecurringInvoiceController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      TeamAuditInterceptor,
      { provide: REDIS_CLIENT, useValue: redis },
      RecurringInvoiceService,
      InvoiceWorkflowService,
      InvoiceReceiptBuilderService,
      PostingService,
      ChartOfAccountsSeederService,
      RevenuePostingService,
      { provide: ExpensePostingService, useValue: { postCogsForPaidInvoice: async () => null } },
      { provide: EventEmitter2, useValue: eventRecorder },
      { provide: CrmService, useValue: { logContactEvent: async () => ({ id: `${P}evt` }) } },
      { provide: SubscriptionsService, useValue: { checkLimit: async () => ({ allowed: true }) } },
      { provide: TimelineService, useValue: { recordEvent: async () => null } },
    ],
  }).compile();

  const prismaSvc = moduleRef.get(PrismaService);
  const workflow = moduleRef.get(InvoiceWorkflowService);
  const coaSeeder = moduleRef.get(ChartOfAccountsSeederService);
  const scopedPrisma = { client: scopedClient(prismaSvc.client) } as unknown as InstanceType<typeof PrismaService>;
  runner = new RecurringInvoiceService(scopedPrisma, eventRecorder as unknown as InstanceType<typeof EventEmitter2>, workflow);

  app = moduleRef.createNestApplication();
  app.use(async (req: ActingRequest, _res: Response, next: NextFunction) => {
    const header = req.headers[HEADER];
    const id = typeof header === 'string' ? header : undefined;
    if (id && id.startsWith(P)) {
      const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
      if (user) req.user = { id: user.id, email: user.email, role: user.role };
    }
    next();
  });
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalPipes(new ValidationPipe(GLOBAL_VALIDATION_PIPE_OPTIONS));
  await app.init();

  await cleanup();
  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, role: 'USER' } });
  await db.business.create({
    data: { id: ID.biz, name: 'V92Y Biz', slug: `${P}biz`, ownerId: ID.owner, currency: 'TTD', accountingBasis: 'ACCRUAL' },
  });
  await db.membership.create({ data: { id: `${P}m_owner`, userId: ID.owner, businessId: ID.biz, role: 'OWNER' } });
  await db.contact.create({
    data: { id: ID.contact, businessId: ID.biz, firstName: 'V92Y', lastName: 'Client', email: `${P}client@test.local` },
  });
  await coaSeeder.ensureDefaults(ID.biz);
}, 120_000);

afterEach(async () => {
  // Each case's schedules are spent: none is billed by a later case's run.
  await db.recurringInvoice.updateMany({ where: { businessId: ID.biz }, data: { status: 'CANCELLED' } });
});

afterAll(async () => {
  if (db) await cleanup();
  if (app) await app.close();
  if (redis) await redis.quit();
});

describe('RECURRING-SCHEDULE-CONTRACT (FU-L-079): the schedule body is validated', () => {
  it('RSC-S01 the body the panel sent (lineItems, no amount, no startDate) answers 400 naming the fields, and writes nothing', async () => {
    const before = await scheduleCount();
    const due = pastDate();
    const res = await postSchedule({
      name: `${P}panel body`,
      contactId: ID.contact,
      frequency: 'MONTHLY',
      nextRunDate: due,
      notes: 'Monthly retainer',
      taxRate: 12.5,
      discountType: 'PERCENT',
      lineItems: [{ description: 'Retainer hours', quantity: 2, unitPrice: 100, total: 200 }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    const messages: string[] = Array.isArray(res.body.message) ? res.body.message : [String(res.body.message)];
    expect(messages.some((m) => /^amount\b/.test(m)), `amount named in ${JSON.stringify(messages)}`).toBe(true);
    expect(messages.some((m) => /^startDate\b/.test(m)), `startDate named in ${JSON.stringify(messages)}`).toBe(true);
    expect(await scheduleCount()).toBe(before);
  });

  it('RSC-S06 a create with the contract fields answers 201 and stores metadata as typed', async () => {
    const res = await postSchedule(
      scheduleBody('typed', {
        lineItems: [{ description: 'dropped', quantity: 1, unitPrice: 1, total: 1 }],
        metadata: {
          items: [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100, productId: null }],
          taxRate: 12.5,
          discountType: 'PERCENT',
          discountValue: 10,
        },
        amount: 256.25,
      }),
    );
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const row = await db.recurringInvoice.findUniqueOrThrow({ where: { id: String(res.body.id) } });
    expect(Number(row.amount)).toBe(256.25);
    // Stored as validated: the lines' own fields (an empty productId left out), the tax and the discount.
    expect(row.metadata).toEqual({
      items: [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100 }],
      taxRate: 12.5,
      discountType: 'PERCENT',
      discountValue: 10,
    });
    expect(res.body).not.toHaveProperty('lineItems');
  });

  it('RSC-S05 the stored amount of a schedule without items is rounded to cents', async () => {
    const res = await postSchedule(scheduleBody('rounded', { amount: 150.004, metadata: undefined }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const row = await db.recurringInvoice.findUniqueOrThrow({ where: { id: String(res.body.id) } });
    expect(Number(row.amount)).toBe(150);
    expect(row.metadata).toBeNull();
  });

  it('RSC-S08 with items, the stored amount is the total they bill, not the amount stated', async () => {
    const res = await postSchedule(scheduleBody('itemsamount', { amount: 999 }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const id = String(res.body.id);
    expect(Number((await db.recurringInvoice.findUniqueOrThrow({ where: { id } })).amount)).toBe(281.25);

    const amountOnly = await patchSchedule(id, { amount: 5 });
    expect(amountOnly.status, JSON.stringify(amountOnly.body)).toBe(200);
    expect(Number((await db.recurringInvoice.findUniqueOrThrow({ where: { id } })).amount)).toBe(281.25);

    const repriced = await patchSchedule(id, {
      amount: 5,
      metadata: { items: [{ description: 'Retainer hours', quantity: 3, unitPrice: 100 }], taxRate: 12.5 },
    });
    expect(repriced.status, JSON.stringify(repriced.body)).toBe(200);
    expect(Number((await db.recurringInvoice.findUniqueOrThrow({ where: { id } })).amount)).toBe(337.5);
  });
});

describe('RECURRING-SCHEDULE-CONTRACT (FU-L-079): a schedule bills its tax and discount', () => {
  it('RSC-S02 metadata.items [2.5 x 100.00] at metadata.taxRate 12.5 bills 281.25', async () => {
    const id = `${P}rec_tax`;
    await db.recurringInvoice.create({
      data: {
        id,
        businessId: ID.biz,
        contactId: ID.contact,
        name: 'V92Y taxed retainer',
        frequency: 'MONTHLY',
        amount: 281.25,
        currency: 'TTD',
        startDate: new Date('2026-01-01T00:00:00Z'),
        nextRunDate: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        metadata: { items: [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100 }], taxRate: 12.5 },
      },
    });
    const invoice = await billedInvoice(id);
    expect(invoice.subtotal).toBe(250);
    expect(invoice.taxRate).toBe(12.5);
    expect(invoice.taxAmount).toBe(31.25);
    expect(invoice.discountAmount).toBe(0);
    expect(invoice.total).toBe(281.25);
    expect(invoice.items).toHaveLength(1);
    expect(invoice.items[0].quantity).toBe(2.5);
    expect(invoice.items[0].total).toBe(250);
  });

  it('RSC-S03 a PERCENT discount comes off the pre-discount subtotal after tax (D-164): 256.25', async () => {
    const res = await postSchedule(
      scheduleBody('discount', {
        amount: 256.25,
        metadata: {
          items: [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100 }],
          taxRate: 12.5,
          discountType: 'PERCENT',
          discountValue: 10,
        },
      }),
    );
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const invoice = await billedInvoice(String(res.body.id));
    expect(invoice.subtotal).toBe(250);
    expect(invoice.taxAmount).toBe(31.25);
    expect(invoice.discountType).toBe('PERCENT');
    expect(invoice.discountValue).toBe(10);
    expect(invoice.discountAmount).toBe(25);
    expect(invoice.total).toBe(256.25);
  });

  it.each([
    ['a string tax rate', { taxRate: '12.5' }],
    ['a tax rate over 100', { taxRate: 150 }],
    ['a lower-case discount type', { discountType: 'percent' }],
  ])('RSC-S07 a stored row with no items and %s bills its amount, as on main', async (label, metadata) => {
    const id = `${P}rec_legacy_${label.replace(/[^a-z0-9]+/gi, '_')}`;
    await db.recurringInvoice.create({
      data: {
        id,
        businessId: ID.biz,
        contactId: ID.contact,
        name: `V92Y legacy ${label}`,
        frequency: 'MONTHLY',
        amount: 150,
        currency: 'TTD',
        startDate: new Date('2026-01-01T00:00:00Z'),
        nextRunDate: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        metadata,
      },
    });
    const invoice = await billedInvoice(id);
    expect(invoice.total).toBe(150);
    expect(invoice.taxRate).toBe(0);
    expect(invoice.taxAmount).toBe(0);
    expect(invoice.discountAmount).toBe(0);
    expect(invoice.items).toHaveLength(1);
  });

  it('RSC-S09 a stored row with items and a refused tax rate is paused with the reason, billed nothing, refused once', async () => {
    const id = `${P}rec_badtax`;
    await db.recurringInvoice.create({
      data: {
        id,
        businessId: ID.biz,
        contactId: ID.contact,
        name: 'V92Y refused tax',
        frequency: 'MONTHLY',
        amount: 250,
        currency: 'TTD',
        startDate: new Date('2026-01-01T00:00:00Z'),
        nextRunDate: new Date(Date.now() - 60_000),
        status: 'ACTIVE',
        metadata: { items: [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100 }], taxRate: 150 },
      },
    });
    const first = await runner.processRecurringInvoices();
    expect(first.find((r) => r.recurringId === id)).toBeUndefined();
    expect(await db.invoice.count({ where: { recurringInvoiceId: id } })).toBe(0);
    const paused = await db.recurringInvoice.findUniqueOrThrow({ where: { id } });
    expect(paused.status).toBe('PAUSED');
    expect(paused.failureCount).toBe(1);
    expect(paused.lastError).toBe('Tax rate must be between 0 and 100; not billed');
    expect(paused.generatedCount).toBe(0);

    await runner.processRecurringInvoices();
    const after = await db.recurringInvoice.findUniqueOrThrow({ where: { id } });
    expect(after.failureCount).toBe(1);
    expect(after.status).toBe('PAUSED');
    expect(await db.invoice.count({ where: { recurringInvoiceId: id } })).toBe(0);
  });

  it('RSC-S04 tax and discount are held to the invoice ranges on create and update, nothing written', async () => {
    const before = await scheduleCount();
    const items = [{ description: 'Retainer hours', quantity: 2.5, unitPrice: 100 }];
    const tax = await postSchedule(scheduleBody('tax150', { metadata: { items, taxRate: 150 } }));
    expect(tax.status, JSON.stringify(tax.body)).toBe(400);
    expect(tax.body.message).toBe('Tax rate must be between 0 and 100');
    const pct = await postSchedule(scheduleBody('pct150', { metadata: { items, discountType: 'PERCENT', discountValue: 150 } }));
    expect(pct.status, JSON.stringify(pct.body)).toBe(400);
    expect(pct.body.message).toBe('Percentage discount cannot exceed 100%');
    const fixed = await postSchedule(scheduleBody('fixedbig', { metadata: { items, discountType: 'FIXED', discountValue: 300 } }));
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(400);
    expect(fixed.body.message).toBe('Fixed discount cannot exceed the subtotal');
    const kind = await postSchedule(scheduleBody('kind', { metadata: { items, discountType: 'HALF', discountValue: 5 } }));
    expect(kind.status, JSON.stringify(kind.body)).toBe(400);
    expect(await scheduleCount()).toBe(before);

    const ok = await postSchedule(scheduleBody('patchrange'));
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const id = String(ok.body.id);
    const badPatch = await patchSchedule(id, { metadata: { items, taxRate: -1 } });
    expect(badPatch.status, JSON.stringify(badPatch.body)).toBe(400);
    expect(badPatch.body.message).toBe('Tax rate must be between 0 and 100');
    const row = await db.recurringInvoice.findUniqueOrThrow({ where: { id } });
    expect(row.metadata).toEqual({ items, taxRate: 12.5 });
  });
});
