/**
 * BOOKING-DEPOSIT-ISSUED (JOURNEYS-GREEN, journey step F4; owner ruling D-402 (5),
 * which answers OQ-N-02): a deposit invoice drawn up by a booking made on the
 * public page is issued (SENT), so the customer's link to it opens and the
 * owner can record its payment. REAL PostgreSQL and REAL Redis, through the
 * real public booking route and the real invoice routes, guards, pipe and
 * filter.
 *
 * At aa1a3cd4 the public create draws the deposit invoice up as a DRAFT
 * (createInvoiceForService) and nothing issues it. A DRAFT takes no payment
 * (assertInvoiceAcceptsPayment answers 409), and the invoice page and the
 * pay page read it as absent (not_found, 404), though the customer is handed
 * its link (RND-N section 3.2).
 *
 * Cases (RED = fails at aa1a3cd4; CONTROL = green there, kept):
 *   BDI-01 RED      a 25% deposit service priced 120, booked on the public route: the deposit
 *                   invoice is 30.00 and is SENT (not DRAFT), with sentAt stamped
 *   BDI-02 RED      the customer's link (depositInvoiceUrl) opens: the invoice page answers ok with
 *                   status SENT, and the pay page answers 200 with the 30.00 total
 *   BDI-03 RED      the owner's payment record of 30.00 is accepted (201) and the invoice is PAID
 *   BDI-04 CONTROL  no new notification: issuing emits no invoice.* event (so no invoice_sent
 *                   email, automation or activity listener runs) and sends no transactional email;
 *                   the booking still emits booking.created, as before
 *   BDI-06 CONTROL  review (security nit 4): an issue that fails leaves the booking answered 201 with
 *                   its deposit DRAFT and its link, as before the ruling (best effort)
 *   BDI-07 PINNED   review should-fix 1 (both reviews): the P228 rebook release frees only a hold whose
 *                   invoices are DRAFT or VOID, so the same customer re-booking the same slot with
 *                   replaceBookingId while their issued deposit stands is refused (400, slot taken); the first hold
 *                   and its SENT deposit stay. Pinned as it is now, for owner question
 *                   OQ-BDI-REBOOK-RELEASE; a ruling that releases it changes this case.
 *   BDI-05 CONTROL  a service with no deposit and invoice timing COMPLETION draws no invoice;
 *                   one with timing BOOKING draws its full invoice as a DRAFT, as before (only the
 *                   deposit is issued in this path)
 *
 * Fixture prefix v28d_ (registered in test/helpers/fixture-prefixes.json);
 * rows are hard-deleted by raw SQL with sqlLikePrefix() in beforeAll and
 * afterAll. No provider is called and no email is sent.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

// Load repo-root .env BEFORE importing anything that reads DATABASE_URL (the
// shell / CI env wins because dotenv never overrides an existing variable).
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v28d_';
const HEADER = 'x-test-user-id';

// This suite's public rate-limit keys live under its own namespace, so the
// resets below never touch another suite's windows on the same Redis index.
const RATE_LIMIT_NS = P;
const PREVIOUS_RATE_LIMIT_NS = process.env.RATE_LIMIT_KEY_NAMESPACE;
process.env.RATE_LIMIT_KEY_NAMESPACE = RATE_LIMIT_NS;

const ID = {
  owner: `${P}owner`,
  biz: `${P}biz`,
  svcDeposit: `${P}svc_deposit`,
  svcCompletion: `${P}svc_completion`,
  svcAtBooking: `${P}svc_at_booking`,
};

type Db = typeof import('@keyflow/db').db;
let db: Db;
let app: INestApplication;
let redis: Redis;
let commerce: { issuePublicBookingDeposit: (businessId: string, bookingId: string) => Promise<boolean> };

/** Every event name the services emitted, in order, and every transactional email asked for. */
const emitted: string[] = [];
const emailsSent: unknown[] = [];

/** A start time well in the future, distinct per booking so no slot collides. */
let slot = 0;
const nextStart = (): Date => new Date(Date.UTC(2032, 2, 1, 0, 0, 0, 0) + slot++ * 3 * 3600_000);

interface PublicBookingBody {
  success?: boolean;
  bookingId?: string;
  invoiceId?: string;
  depositInvoiceId?: string;
  depositAmount?: number;
  invoiceUrl?: string;
  depositInvoiceUrl?: string;
  /** Set on an error answer (for example the 400 of a refused re-book). */
  message?: string;
}

async function cleanup(): Promise<void> {
  for (const sql of [
    `DELETE FROM revenue_attributions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contact_events WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM bookings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ledger_entries WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_transactions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payments WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payment_links WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM services WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM chart_of_accounts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try { await db.$executeRawUnsafe(sql); } catch { /* best-effort */ }
  }
}

async function clearRateLimits(): Promise<void> {
  const keys: string[] = await redis.keys(`pub_rate_limit:${RATE_LIMIT_NS}:*`);
  if (keys.length) await redis.del(...keys);
}

const agent = () => request(app.getHttpServer());

/** The public page's create, anonymous, through the real route and guards. */
async function publicBook(serviceId: string, extra: Record<string, unknown> = {}): Promise<{ status: number; body: PublicBookingBody }> {
  const res = await agent()
    .post(`/bookings/public/businesses/${encodeURIComponent(ID.biz)}`)
    .send({
      serviceId,
      startTime: nextStart().toISOString(),
      firstName: 'Dee',
      lastName: 'Posit',
      email: `${P}customer@test.local`,
      phone: '+18685550142',
      ...extra,
    });
  return { status: res.status, body: res.body as PublicBookingBody };
}

/** The token at the end of a customer link (/public/invoice/<token>). */
function tokenOf(url: string | undefined): string {
  expect(url, 'the booking answers a customer link').toEqual(expect.stringMatching(/\/public\/invoice\/[^/]+$/));
  return decodeURIComponent((url as string).split('/').pop() as string);
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { ValidationPipe, Logger } = await import('@nestjs/common');
  const { EventEmitter2 } = await import('@nestjs/event-emitter');
  const IORedis = (await import('ioredis')).default;
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { PublicRateLimitGuard } = await import('../src/core/guards/public-rate-limit.guard');
  const { HoneypotGuard } = await import('../src/core/guards/honeypot.guard');
  const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
  const { TeamAuditInterceptor } = await import('../src/core/interceptors/team-audit.interceptor');
  const { PlanLimitGuard } = await import('../src/modules/subscriptions/plan-limit.guard');
  const { SubscriptionsService } = await import('../src/modules/subscriptions/subscriptions.service');
  const { BookingsController } = await import('../src/modules/bookings/bookings.controller');
  const { BookingsService } = await import('../src/modules/bookings/bookings.service');
  const { BookingWaitlistService } = await import('../src/modules/bookings/booking-waitlist.service');
  const { CalendarService } = await import('../src/modules/bookings/calendar.service');
  const { BookingOptimizerService } = await import('../src/modules/bookings/booking-optimizer.service');
  const { CommerceController } = await import('../src/modules/commerce/commerce.controller');
  const { CommerceService } = await import('../src/modules/commerce/commerce.service');
  const { CommerceStatsService } = await import('../src/modules/commerce/commerce-stats.service');
  const { InvoiceWorkflowService } = await import('../src/modules/commerce/invoice-workflow.service');
  const { InvoiceReceiptBuilderService } = await import('../src/modules/commerce/invoice-receipt-builder.service');
  const { GmailService } = await import('../src/modules/commerce/gmail.service');
  const { CommerceVisionService } = await import('../src/modules/commerce/commerce-vision.service');
  const { StoreReadinessService } = await import('../src/modules/commerce/store-readiness.service');
  const { PaymentEvidenceService } = await import('../src/modules/commerce/payment-evidence.service');
  const { RevenueAttributionService } = await import('../src/modules/commerce/revenue-attribution.service');
  const { DocumentIntelligenceService } = await import('../src/modules/ai/document-intelligence.service');
  const { GoogleDriveService } = await import('../src/modules/google-drive/google-drive.service');
  const { TimeEntryService } = await import('../src/modules/time-tracking/time-entry.service');
  const { CatalogService } = await import('../src/modules/catalog/catalog.service');
  const { PublicEventsService } = await import('../src/modules/public-events/public-events.service');
  const { CrmService } = await import('../src/modules/crm/crm.service');
  const { EvidenceService } = await import('../src/modules/evidence/evidence.service');
  const { TaskAssignmentService } = await import('../src/modules/task-assignments/task-assignment.service');
  const { TransactionalEmailService } = await import('../src/modules/notifications/transactional-email.service');
  const { TimelineService } = await import('../src/modules/timeline/timeline.service');
  const { RevenuePostingService } = await import('../src/modules/finance/revenue-posting.service');
  const { PostingService } = await import('../src/modules/finance/posting.service');
  const { ChartOfAccountsSeederService } = await import('../src/modules/finance/chart-of-accounts-seeder.service');
  const { ExpensePostingService } = await import('../src/modules/finance/expense-posting.service');
  const { PaymentsService } = await import('../src/modules/payments/payments.service');
  const { PublicCreateBookingDto } = await import('../src/modules/bookings/dto/public-create-booking.dto');
  const { UpdateBookingStatusDto } = await import('../src/modules/bookings/dto/update-booking-status.dto');
  const { RecordPaymentDto } = await import('../src/modules/commerce/dto/record-payment.dto');

  // The parameter types as tsc emits them for the production build
  // (emitDecoratorMetadata), which vitest's esbuild transform does not: without
  // them the global ValidationPipe passes the bodies unchecked.
  Reflect.defineMetadata('design:paramtypes', [String, PublicCreateBookingDto], BookingsController.prototype, 'publicCreateBooking');
  Reflect.defineMetadata('design:paramtypes', [String, String, UpdateBookingStatusDto], BookingsController.prototype, 'updateBookingStatus');
  Reflect.defineMetadata('design:paramtypes', [String, String, RecordPaymentDto, Object], CommerceController.prototype, 'recordPayment');

  Logger.overrideLogger(false);
  redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 2, lazyConnect: false });

  const eventStub = {
    emit: (name: string) => { emitted.push(name); return true; },
    emitAsync: async (name: string) => { emitted.push(name); return []; },
    on: () => undefined,
    off: () => undefined,
    once: () => undefined,
    removeListener: () => undefined,
    listenerCount: () => 0,
  };
  // The booking's contact is a real row of this tenant; the CRM timeline is not under test.
  const crmStub = {
    logContactEvent: async () => null,
    findOrCreateContact: async (businessId: string, input: { firstName?: string | null; lastName?: string | null; email?: string | null }) => {
      const id = `${P}contact`;
      return db.contact.upsert({
        where: { id },
        update: {},
        create: { id, businessId, firstName: input.firstName ?? 'Public', lastName: input.lastName ?? null, email: input.email ?? null },
      });
    },
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [BookingsController, CommerceController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      PlanLimitGuard,
      PublicRateLimitGuard,
      HoneypotGuard,
      TeamAuditInterceptor,
      { provide: REDIS_CLIENT, useValue: redis },
      BookingsService,
      RevenueAttributionService,
      CommerceService,
      InvoiceWorkflowService,
      InvoiceReceiptBuilderService,
      // Real ledger chain: issuing and the owner's payment post real rows.
      RevenuePostingService,
      PostingService,
      ChartOfAccountsSeederService,
      CatalogService,
      PaymentsService,
      PaymentEvidenceService,
      { provide: ExpensePostingService, useValue: { onProductSold: async () => null } },
      { provide: EventEmitter2, useValue: eventStub },
      { provide: CrmService, useValue: crmStub },
      { provide: EvidenceService, useValue: {} },
      { provide: TaskAssignmentService, useValue: {} },
      { provide: SubscriptionsService, useValue: { checkLimit: async () => ({ allowed: true }) } },
      { provide: CommerceStatsService, useValue: { invalidateCache: () => undefined } },
      { provide: TransactionalEmailService, useValue: { send: async (m: unknown) => { emailsSent.push(m); } } },
      { provide: GmailService, useValue: { sendEmail: async (m: unknown) => { emailsSent.push(m); return { messageId: `${P}msg` }; } } },
      {
        provide: PublicEventsService,
        useValue: { logStorefrontEvent: async () => undefined, backstitchVisitor: async () => undefined },
      },
      { provide: TimelineService, useValue: { recordEvent: async () => null } },
      { provide: TimeEntryService, useValue: {} },
      { provide: CommerceVisionService, useValue: {} },
      { provide: StoreReadinessService, useValue: {} },
      { provide: DocumentIntelligenceService, useValue: {} },
      { provide: Symbol.for('KEYFLOWOS.PORT.DOCUMENT_INTELLIGENCE'), useExisting: DocumentIntelligenceService },
      { provide: GoogleDriveService, useValue: {} },
      { provide: BookingWaitlistService, useValue: {} },
      { provide: CalendarService, useValue: { syncBookingToCalendar: async () => null } },
      { provide: BookingOptimizerService, useValue: {} },
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  // Identity attachment only (the owner's routes). No guard is overridden.
  app.use(async (req: { headers: Record<string, unknown>; user?: unknown }, _res: unknown, next: () => void) => {
    const header = req.headers[HEADER];
    const id = typeof header === 'string' ? header : undefined;
    if (id && id.startsWith(P)) {
      const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
      if (user) req.user = { id: user.id, email: user.email, role: user.role };
    }
    next();
  });
  // Same filter and pipe as app-bootstrap.ts, so status codes are the production ones.
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.init();
  commerce = moduleRef.get(CommerceService);

  await cleanup(); // in case a prior run aborted
  await clearRateLimits();

  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, role: 'USER' } });
  await db.business.create({
    data: { id: ID.biz, name: 'V28D Studio', slug: `${P}studio`, ownerId: ID.owner, currency: 'TTD', timezone: 'UTC', storeEnabled: true },
  });
  await db.membership.create({ data: { id: `${P}m_owner`, userId: ID.owner, businessId: ID.biz, role: 'OWNER' } });
  await moduleRef.get(ChartOfAccountsSeederService).ensureDefaults(ID.biz);
  // Journey F4's service: 120.00 with a 25% deposit, so the deposit is 30.00.
  await db.service.create({
    data: { id: ID.svcDeposit, businessId: ID.biz, name: 'V28D Colour', duration: 60, price: 120, depositRequired: true, depositType: 'PERCENT', depositValue: 25 },
  });
  await db.service.create({ data: { id: ID.svcCompletion, businessId: ID.biz, name: 'V28D Trim', duration: 60, price: 80 } });
  await db.service.create({ data: { id: ID.svcAtBooking, businessId: ID.biz, name: 'V28D Consult', duration: 60, price: 90, invoiceTiming: 'BOOKING' } });
}, 120_000);

beforeEach(async () => {
  await clearRateLimits(); // the route takes 10 a minute; each case is one customer's few requests
  emitted.length = 0;
  emailsSent.length = 0;
});

afterAll(async () => {
  try { await cleanup(); } catch { /* best-effort */ }
  try { if (redis) { await clearRateLimits(); await redis.quit(); } } catch { /* best-effort */ }
  try { await app?.close(); } catch { /* best-effort */ }
  if (PREVIOUS_RATE_LIMIT_NS === undefined) delete process.env.RATE_LIMIT_KEY_NAMESPACE;
  else process.env.RATE_LIMIT_KEY_NAMESPACE = PREVIOUS_RATE_LIMIT_NS;
});

// ---------------------------------------------------------------------------
describe('BOOKING-DEPOSIT-ISSUED (F4, D-402 (5)): the deposit invoice of a public-page booking is issued', () => {
  it('BDI-01..03 RED-BEFORE: the 30.00 deposit is SENT, its customer link opens, and the owner\'s payment record is accepted', async () => {
    const booked = await publicBook(ID.svcDeposit);
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    expect(booked.body.depositInvoiceId).toEqual(expect.any(String));
    expect(Number(booked.body.depositAmount), '25% of 120').toBe(30);
    const depositId = booked.body.depositInvoiceId as string;

    // Soft, so the RED run shows every one of the three failures.
    // BDI-01: issued, not a DRAFT.
    const deposit = await db.invoice.findUnique({ where: { id: depositId }, select: { status: true, sentAt: true, total: true, businessId: true } });
    expect(deposit?.businessId).toBe(ID.biz);
    expect(Number(deposit?.total)).toBe(30);
    expect.soft(deposit?.status, 'the deposit invoice is issued, so the customer can pay it (RED-BEFORE: DRAFT)').toBe('SENT');
    expect.soft(deposit?.sentAt, 'issued means sentAt is stamped').toBeInstanceOf(Date);

    // BDI-02: the customer's link opens (the invoice page and the pay page).
    const token = tokenOf(booked.body.depositInvoiceUrl);
    const page = await agent().get(`/commerce/public/invoice-link/${encodeURIComponent(token)}`);
    expect.soft(page.status).toBe(200);
    expect.soft(page.body.ok, `the invoice page opens (RED-BEFORE: not_found for a DRAFT): ${JSON.stringify(page.body)}`).toBe(true);
    expect.soft(page.body.invoice?.status).toBe('SENT');
    const pay = await agent().get(`/commerce/public/invoice-link/${encodeURIComponent(token)}/pay`);
    expect.soft(pay.status, `the pay page opens (RED-BEFORE: 404 for a DRAFT): ${JSON.stringify(pay.body)}`).toBe(200);
    expect.soft(Number(pay.body.total)).toBe(30);

    // BDI-03: the owner records the deposit as paid.
    const paid = await agent()
      .post(`/commerce/businesses/${ID.biz}/invoices/${depositId}/payments`)
      .set(HEADER, ID.owner)
      .send({ amount: 30, method: 'cash', idempotencyKey: `${P}deposit-cash` });
    expect.soft(paid.status, `the owner's payment record is accepted (RED-BEFORE: 409): ${JSON.stringify(paid.body)}`).toBe(201);
    const after = await db.invoice.findUnique({ where: { id: depositId }, select: { status: true } });
    expect.soft(after?.status).toBe('PAID');
  });

  it('BDI-04 CONTROL: issuing sends no new notification: no invoice.* event and no email', async () => {
    const booked = await publicBook(ID.svcDeposit);
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    expect(emitted.filter((name) => name.startsWith('invoice.')), 'no invoice.* event, so no invoice_sent email, automation or activity listener runs').toEqual([]);
    expect(emitted, 'the booking still announces itself').toContain('booking.created');
    expect(emailsSent).toEqual([]);
  });

  it('BDI-05 CONTROL: only the deposit is issued: no invoice for COMPLETION timing, a DRAFT full invoice for BOOKING timing', async () => {
    const completion = await publicBook(ID.svcCompletion);
    expect(completion.status, JSON.stringify(completion.body)).toBe(201);
    expect(completion.body.invoiceId).toBeUndefined();
    expect(completion.body.depositInvoiceId).toBeUndefined();

    const atBooking = await publicBook(ID.svcAtBooking);
    expect(atBooking.status, JSON.stringify(atBooking.body)).toBe(201);
    expect(atBooking.body.depositInvoiceId).toBeUndefined();
    const full = await db.invoice.findUnique({ where: { id: atBooking.body.invoiceId as string }, select: { status: true } });
    expect(full?.status).toBe('DRAFT');
  });

  it('BDI-06 CONTROL: an issue that fails leaves the booking answered, its deposit DRAFT and its link returned', async () => {
    const original = commerce.issuePublicBookingDeposit;
    commerce.issuePublicBookingDeposit = async () => { throw new Error(`${P}injected issue failure`); };
    try {
      const booked = await publicBook(ID.svcDeposit);
      expect(booked.status, JSON.stringify(booked.body)).toBe(201);
      expect(JSON.stringify(booked.body)).not.toContain('injected');
      const deposit = await db.invoice.findUnique({ where: { id: booked.body.depositInvoiceId as string }, select: { status: true } });
      expect(deposit?.status).toBe('DRAFT');
      tokenOf(booked.body.depositInvoiceUrl);
    } finally {
      commerce.issuePublicBookingDeposit = original;
    }
  });

  it('BDI-07 PINNED (OQ-BDI-REBOOK-RELEASE): the same customer re-booking the same slot is refused while their issued deposit stands', async () => {
    const startTime = nextStart().toISOString();
    const first = await publicBook(ID.svcDeposit, { startTime });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const again = await publicBook(ID.svcDeposit, { startTime, replaceBookingId: first.body.bookingId });
    expect(again.status, JSON.stringify(again.body)).toBe(400);
    expect(again.body.message).toMatch(/already been booked/i);
    const hold = await db.booking.findUnique({ where: { id: first.body.bookingId as string }, select: { status: true } });
    expect(hold?.status).toBe('PENDING');
    const deposit = await db.invoice.findUnique({ where: { id: first.body.depositInvoiceId as string }, select: { status: true, deletedAt: true } });
    expect(deposit).toEqual({ status: 'SENT', deletedAt: null });
  });

  // -------------------------------------------------------------------------
  // FU-BDI-ISSUED-LIFECYCLE-SUITE: completing and cancelling a booking whose
  // deposit was issued (SENT) by the public booking path.
  // -------------------------------------------------------------------------

  async function setStatus(bookingId: string, status: string, cancelledBy?: 'CUSTOMER' | 'BUSINESS') {
    return agent()
      .post(`/bookings/businesses/${ID.biz}/bookings/${bookingId}/status`)
      .set(HEADER, ID.owner)
      .send(cancelledBy ? { status, cancelledBy } : { status });
  }

  it('BDI-08 (FU-BDI-ISSUED-LIFECYCLE-SUITE): completing a booking after its issued deposit is PAID generates the remaining 90.00 balance invoice', async () => {
    const booked = await publicBook(ID.svcDeposit);
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    const bookingId = booked.body.bookingId as string;
    const depositId = booked.body.depositInvoiceId as string;

    const paid = await agent()
      .post(`/commerce/businesses/${ID.biz}/invoices/${depositId}/payments`)
      .set(HEADER, ID.owner)
      .send({ amount: 30, method: 'cash', idempotencyKey: `${P}bdi08-paid` });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);

    const confirmed = await setStatus(bookingId, 'CONFIRMED');
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201);
    expect(confirmed.body.status).toBe('CONFIRMED');

    const completed = await setStatus(bookingId, 'COMPLETED');
    expect(completed.status, JSON.stringify(completed.body)).toBe(201);
    expect(completed.body.status).toBe('COMPLETED');
    expect(completed.body.invoiceError).toBeNull();
    expect(completed.body.invoicing?.status).toBe('CREATED');
    expect(completed.body.invoicing?.invoiceId).toEqual(expect.any(String));
    expect(completed.body.invoicing?.invoiceId).not.toBe(depositId);

    const finalInvoice = await db.invoice.findUnique({
      where: { id: completed.body.invoicing.invoiceId as string },
      select: { total: true, status: true, businessId: true },
    });
    expect(finalInvoice?.businessId).toBe(ID.biz);
    expect(Number(finalInvoice?.total), '120.00 service minus 30.00 paid deposit').toBe(90);

    const depositAfter = await db.invoice.findUnique({ where: { id: depositId }, select: { status: true, total: true } });
    expect(depositAfter?.status).toBe('PAID');
    expect(Number(depositAfter?.total)).toBe(30);
    expect(emitted).toContain('booking.completed');
  });

  it('BDI-09 (FU-BDI-ISSUED-LIFECYCLE-SUITE): completing a booking whose issued deposit is still unpaid (SENT) nets the standing 30.00 deposit so total billed stays 120.00 (no double-billing)', async () => {
    const booked = await publicBook(ID.svcDeposit);
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    const bookingId = booked.body.bookingId as string;
    const depositId = booked.body.depositInvoiceId as string;

    const confirmed = await setStatus(bookingId, 'CONFIRMED');
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(201);

    const completed = await setStatus(bookingId, 'COMPLETED');
    expect(completed.status, JSON.stringify(completed.body)).toBe(201);
    expect(completed.body.status).toBe('COMPLETED');
    expect(completed.body.invoiceError).toBeNull();
    expect(completed.body.invoicing?.status).toBe('CREATED');
    expect(completed.body.invoicing?.invoiceId).toEqual(expect.any(String));

    const finalInvoice = await db.invoice.findUnique({
      where: { id: completed.body.invoicing.invoiceId as string },
      select: { total: true, status: true },
    });
    const depositAfter = await db.invoice.findUnique({ where: { id: depositId }, select: { status: true, total: true, deletedAt: true } });
    // The standing non-VOID SENT deposit (30.00) is netted by depositPosition so the customer is billed 30.00 + 90.00 = 120.00, never 150.00.
    expect(Number(finalInvoice?.total)).toBe(90);
    expect(depositAfter?.status).toBe('SENT');
    expect(depositAfter?.deletedAt).toBeNull();
    expect(Number(depositAfter?.total) + Number(finalInvoice?.total)).toBe(120);
  });

  it('BDI-10 (FU-BDI-ISSUED-LIFECYCLE-SUITE): cancelling a booking with an unpaid SENT deposit releases the slot without forfeiting and leaves no phantom forfeit', async () => {
    const startTime = nextStart().toISOString();
    const booked = await publicBook(ID.svcDeposit, { startTime });
    expect(booked.status, JSON.stringify(booked.body)).toBe(201);
    const bookingId = booked.body.bookingId as string;
    const depositId = booked.body.depositInvoiceId as string;

    const cancelled = await setStatus(bookingId, 'CANCELLED', 'CUSTOMER');
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(201);
    expect(cancelled.body.status).toBe('CANCELLED');
    expect(cancelled.body.depositForfeit).toBeNull();
    expect(cancelled.body.paymentStatus).not.toBe('DEPOSIT_FORFEITED');
    expect(emitted).toContain('booking.cancelled');

    const depositAfter = await db.invoice.findUnique({ where: { id: depositId }, select: { status: true, deletedAt: true } });
    expect(depositAfter).toEqual({ status: 'SENT', deletedAt: null });

    // Slot was freed by cancellation: a new booking for the same startTime succeeds.
    const rebooked = await publicBook(ID.svcDeposit, { startTime });
    expect(rebooked.status, JSON.stringify(rebooked.body)).toBe(201);
    expect(rebooked.body.bookingId).not.toBe(bookingId);
  });

  it('BDI-11 (FU-BDI-ISSUED-LIFECYCLE-SUITE): customer cancel after paying issued deposit forfeits (D-26), while business cancel keeps deposit without forfeit (D-65), and both release the slot', async () => {
    // Customer cancel -> DEPOSIT_FORFEITED
    const customerStart = nextStart().toISOString();
    const custBooked = await publicBook(ID.svcDeposit, { startTime: customerStart });
    expect(custBooked.status, JSON.stringify(custBooked.body)).toBe(201);
    const custBookingId = custBooked.body.bookingId as string;
    const custDepositId = custBooked.body.depositInvoiceId as string;

    const custPaid = await agent()
      .post(`/commerce/businesses/${ID.biz}/invoices/${custDepositId}/payments`)
      .set(HEADER, ID.owner)
      .send({ amount: 30, method: 'cash', idempotencyKey: `${P}bdi11-cust-paid` });
    expect(custPaid.status, JSON.stringify(custPaid.body)).toBe(201);

    const custCancelled = await setStatus(custBookingId, 'CANCELLED', 'CUSTOMER');
    expect(custCancelled.status, JSON.stringify(custCancelled.body)).toBe(201);
    expect(custCancelled.body.status).toBe('CANCELLED');
    expect(custCancelled.body.paymentStatus).toBe('DEPOSIT_FORFEITED');
    expect(custCancelled.body.depositForfeit).toMatchObject({ amount: 30, currency: 'TTD' });
    const custDepositAfter = await db.invoice.findUnique({ where: { id: custDepositId }, select: { status: true } });
    expect(custDepositAfter?.status).toBe('PAID');

    // Business cancel -> no forfeit (D-65)
    const bizStart = nextStart().toISOString();
    const bizBooked = await publicBook(ID.svcDeposit, { startTime: bizStart });
    expect(bizBooked.status, JSON.stringify(bizBooked.body)).toBe(201);
    const bizBookingId = bizBooked.body.bookingId as string;
    const bizDepositId = bizBooked.body.depositInvoiceId as string;

    const bizPaid = await agent()
      .post(`/commerce/businesses/${ID.biz}/invoices/${bizDepositId}/payments`)
      .set(HEADER, ID.owner)
      .send({ amount: 30, method: 'cash', idempotencyKey: `${P}bdi11-biz-paid` });
    expect(bizPaid.status, JSON.stringify(bizPaid.body)).toBe(201);

    const bizCancelled = await setStatus(bizBookingId, 'CANCELLED', 'BUSINESS');
    expect(bizCancelled.status, JSON.stringify(bizCancelled.body)).toBe(201);
    expect(bizCancelled.body.status).toBe('CANCELLED');
    expect(bizCancelled.body.depositForfeit).toBeNull();
    expect(bizCancelled.body.paymentStatus).not.toBe('DEPOSIT_FORFEITED');

    // Both cancelled slots are available again.
    expect((await publicBook(ID.svcDeposit, { startTime: customerStart })).status).toBe(201);
    expect((await publicBook(ID.svcDeposit, { startTime: bizStart })).status).toBe(201);
  });
});
