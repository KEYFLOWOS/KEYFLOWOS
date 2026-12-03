/**
 * FU-L-088 BOOKING-FORFEIT-EVENT (SEC-GJ-2, RND-D-V1-JOURNEYS section 3.3a),
 * with the server half of FU-L-087 SWP-CALENDAR-TRUTH (section 3.3): a cancel
 * of a booking that holds a paid deposit, against a REAL database and the REAL
 * contact timeline.
 *
 * Defect at main 272b228c: a customer cancel of a paid-deposit booking with a
 * contact forfeits the deposit (D-26), and forfeitPaidDeposit logs the contact
 * event `booking.deposit_forfeited`. That type is not in CONTACT_EVENT_TYPES
 * (packages/shared/src/contact-events.ts) and has no legacy alias, so
 * CrmTimelineService.logContactEvent throws 400 "Unknown ContactEvent type".
 * The booking has already committed CANCELLED and DEPOSIT_FORFEITED, so the
 * request answers 400 after the commit, and the `booking.cancelled` emit and
 * timeline row that follow never run: the customer is not told, the calendar
 * event stays and the freed slot is not offered to the waitlist. The settlement
 * suite (booking-settlement.integration.test.ts) did not see it because it
 * replaces CrmService with a recording stub.
 *
 * Cases (RED = fails at main 272b228c; CONTROL = green there, kept):
 *   FE-01 RED      a customer cancel (cancelledBy CUSTOMER) of a paid-deposit booking with a
 *                  contact answers 201, forfeits the deposit (DEPOSIT_FORFEITED), emits
 *                  booking.cancelled once and writes both timeline rows
 *                  (booking.deposit_forfeited and booking.cancelled)
 *   FE-02 RED      the route with no initiator (D-65: a customer cancel, the body the web sent
 *                  before FU-L-087) answers the same way
 *   FE-03 CONTROL  a business cancel (cancelledBy BUSINESS, what the booking drawer sends after
 *                  FU-L-087) answers 201, keeps DEPOSIT_PAID, writes no forfeit row, and writes
 *                  the booking.cancelled row naming BUSINESS
 *
 * Real: PrismaService, AuthGuard, BusinessGuard, PlanLimitGuard,
 * PublicRateLimitGuard (real Redis at REDIS_URL, this suite's own key
 * namespace), HoneypotGuard, BookingsController, BookingsService,
 * CommerceService, InvoiceWorkflowService, the ledger chain, CatalogService,
 * the production GlobalHttpExceptionFilter, ValidationPipe and
 * TenantInterceptor, and on the cancel path CrmService.logContactEvent over
 * CrmTimelineService (its canonical-type check and the contact_events write).
 * CrmService is the real class; its collaborators off the timeline write are
 * empty, and one method is replaced: the public create's contact resolution
 * (findOrCreateContact), which the settlement suite also stands in for, is a
 * find-or-create by email on real rows. Identity attachment is a test
 * middleware that reads `x-v92z-user` and attaches the seeded user row.
 * EventEmitter2 is a recording bus: the deposit's invoice.paid is handed to the
 * real BookingPaymentStatusListener (DEPOSIT_PAID). The Activity copy (TimelineService) records
 * nothing. Off the boundary: COGS, stats cache, revenue attribution, storefront
 * events, email and the calendar.
 *
 * Fixtures: prefix `v92z_` (registered in test/helpers/fixture-prefixes.json);
 * hard-deleted by raw SQL with sqlLikePrefix() in beforeAll and afterAll; no
 * $transaction wrapping. Literals in globally unique columns embed the prefix.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type Redis from 'ioredis';
import type { CommerceService as CommerceServiceT } from '../src/modules/commerce/commerce.service';
import type { InvoiceWorkflowService as InvoiceWorkflowServiceT } from '../src/modules/commerce/invoice-workflow.service';
import type { BookingPaymentStatusListener as BookingPaymentStatusListenerT } from '../src/modules/bookings/booking-payment-status.listener';

// Load repo-root .env BEFORE importing anything that reads DATABASE_URL (the
// shell / CI env wins because dotenv never overrides an existing variable).
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v92z_';
const HEADER = 'x-v92z-user';

const RATE_LIMIT_NS = P;
const PREVIOUS_RATE_LIMIT_NS = process.env.RATE_LIMIT_KEY_NAMESPACE;
process.env.RATE_LIMIT_KEY_NAMESPACE = RATE_LIMIT_NS;

const ID = {
  owner: `${P}owner`,
  biz: `${P}biz`,
  svcDep: `${P}svcDep`, // 100, FIXED deposit 25
};

let db: (typeof import('@keyflow/db'))['db'];
let app: INestApplication;
let redis: Redis;
let commerce: CommerceServiceT;
let workflow: InvoiceWorkflowServiceT;
let paymentStatusListener: BookingPaymentStatusListenerT;

type EmittedPayload = { invoice?: { id?: string }; booking?: { id?: string } } & Record<string, unknown>;
const emitted: Array<{ name: string; payload: EmittedPayload }> = [];
const eventBus = {
  emit: (name: string, payload: unknown) => {
    emitted.push({ name, payload: payload as EmittedPayload });
    return true;
  },
  emitAsync: async () => [],
  on: () => undefined,
  off: () => undefined,
  once: () => undefined,
  removeListener: () => undefined,
  listenerCount: () => 0,
};

let contactSeq = 0;
/** The public create's contact resolution, on real rows: one contact per email. */
async function findOrCreateContactOnRows(
  businessId: string,
  input: { email?: string | null; firstName?: string | null; lastName?: string | null },
) {
  const found = await db.contact.findFirst({ where: { businessId, email: input.email ?? undefined } });
  if (found) return found;
  contactSeq += 1;
  return db.contact.create({
    data: { id: `${P}c${contactSeq}`, businessId, email: input.email, firstName: input.firstName, lastName: input.lastName },
  });
}

async function cleanup() {
  const inv = `SELECT id FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`;
  for (const sql of [
    `DELETE FROM contact_events WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM notifications WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ledger_entries WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_transactions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payments WHERE business_id LIKE ${sqlLikePrefix(P)} OR invoice_id IN (${inv})`,
    `DELETE FROM payment_links WHERE business_id LIKE ${sqlLikePrefix(P)} OR invoice_id IN (${inv})`,
    `DELETE FROM credit_notes WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM bookings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id IN (${inv})`,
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

async function clearRateLimits() {
  const keys: string[] = await redis.keys(`pub_rate_limit:${RATE_LIMIT_NS}:*`);
  if (keys.length) await redis.del(...keys);
}

function agent() {
  return request(app.getHttpServer());
}

const money = (n: unknown) => Math.round(Number(n) * 100) / 100;

// Every booking gets its own hour, so no case meets another's slot.
let slotSeq = 0;
const nextSlot = () => new Date(Date.UTC(2030, 4, 6, 0, 0, 0) + (slotSeq++) * 60 * 60_000);

/** The public widget's create, anonymous, then the deposit paid in full (25). */
async function bookWithPaidDeposit(who: string) {
  const res = await agent()
    .post(`/bookings/public/businesses/${ID.biz}`)
    .send({
      serviceId: ID.svcDep,
      startTime: nextSlot().toISOString(),
      firstName: 'Vee',
      lastName: who,
      email: `${P}${who}@test.local`,
      phone: '+18685550188',
    });
  expect(res.status, `public create: ${JSON.stringify(res.body)}`).toBe(201);
  const { bookingId, depositInvoiceId } = res.body as { bookingId: string; depositInvoiceId?: string };
  expect(depositInvoiceId, 'the service takes a deposit').toBeTruthy();
  const depositRow = await db.invoice.findUnique({ where: { id: depositInvoiceId } });
  if (!depositRow) throw new Error('the deposit invoice was not created');
  const deposit = depositRow;
  expect(money(deposit.total)).toBe(25);
  if (deposit.status === 'DRAFT') await workflow.transition(deposit.id, 'SENT');
  await commerce.recordPayment(deposit.id, ID.biz, { amount: 25, method: 'cash' }, { actorId: ID.owner });
  expect((await db.invoice.findUnique({ where: { id: deposit.id } }))?.status).toBe('PAID');
  // The invoice.paid the real workflow emitted, handed to the real
  // BookingPaymentStatusListener as the bus would: the booking is DEPOSIT_PAID.
  const paid = emitted.filter((e) => e.name === 'invoice.paid' && e.payload?.invoice?.id === deposit.id);
  expect(paid, 'invoice.paid emitted for the deposit').toHaveLength(1);
  await paymentStatusListener.onInvoicePaid(paid[0].payload as unknown as Parameters<BookingPaymentStatusListenerT['onInvoicePaid']>[0]);
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw new Error('the booking was not created');
  expect(booking.paymentStatus).toBe('DEPOSIT_PAID');
  expect(booking.contactId, 'the booking has a contact').toBeTruthy();
  emitted.length = 0;
  return { bookingId, depositInvoiceId: deposit.id as string, contactId: booking.contactId as string };
}

/** The operator's status route, as the owner. */
function setStatus(bookingId: string, status: string, extra: Record<string, unknown> = {}) {
  return agent()
    .post(`/bookings/businesses/${ID.biz}/bookings/${bookingId}/status`)
    .set(HEADER, ID.owner)
    .send({ status, ...extra });
}

/** The contact's timeline rows for this booking, by type, as the real CrmTimelineService wrote them. */
async function timelineRows(contactId: string, bookingId: string) {
  const rows = await db.contactEvent.findMany({ where: { businessId: ID.biz, contactId } });
  return rows
    .filter((r) => (r.data as { bookingId?: string } | null)?.bookingId === bookingId)
    .sort((a, b) => String(a.type).localeCompare(String(b.type)));
}

const cancelledEmits = (bookingId: string) =>
  emitted.filter((e) => e.name === 'booking.cancelled' && e.payload?.booking?.id === bookingId);

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { ValidationPipe, Logger } = await import('@nestjs/common');
  const { EventEmitter2 } = await import('@nestjs/event-emitter');
  const { APP_INTERCEPTOR } = await import('@nestjs/core');
  const { TenantInterceptor } = await import('../src/core/tenant/tenant.interceptor');
  const IORedis = (await import('ioredis')).default;
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { PublicRateLimitGuard } = await import('../src/core/guards/public-rate-limit.guard');
  const { HoneypotGuard } = await import('../src/core/guards/honeypot.guard');
  const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');
  const { PlanLimitGuard } = await import('../src/modules/subscriptions/plan-limit.guard');
  const { SubscriptionsService } = await import('../src/modules/subscriptions/subscriptions.service');
  const { BookingsController } = await import('../src/modules/bookings/bookings.controller');
  const { BookingsService } = await import('../src/modules/bookings/bookings.service');
  const { BookingWaitlistService } = await import('../src/modules/bookings/booking-waitlist.service');
  const { CalendarService } = await import('../src/modules/bookings/calendar.service');
  const { BookingOptimizerService } = await import('../src/modules/bookings/booking-optimizer.service');
  const { CatalogService } = await import('../src/modules/catalog/catalog.service');
  const { CrmService } = await import('../src/modules/crm/crm.service');
  const { CrmTimelineService } = await import('../src/modules/crm/crm-timeline.service');
  const { CommerceService } = await import('../src/modules/commerce/commerce.service');
  const { CommerceStatsService } = await import('../src/modules/commerce/commerce-stats.service');
  const { InvoiceWorkflowService } = await import('../src/modules/commerce/invoice-workflow.service');
  const { RevenueAttributionService } = await import('../src/modules/commerce/revenue-attribution.service');
  const { RevenuePostingService } = await import('../src/modules/finance/revenue-posting.service');
  const { PostingService } = await import('../src/modules/finance/posting.service');
  const { ChartOfAccountsSeederService } = await import('../src/modules/finance/chart-of-accounts-seeder.service');
  const { ExpensePostingService } = await import('../src/modules/finance/expense-posting.service');
  const { TransactionalEmailService } = await import('../src/modules/notifications/transactional-email.service');
  const { PublicEventsService } = await import('../src/modules/public-events/public-events.service');
  const { TimelineService } = await import('../src/modules/timeline/timeline.service');
  const { EvidenceService } = await import('../src/modules/evidence/evidence.service');
  const { TaskAssignmentService } = await import('../src/modules/task-assignments/task-assignment.service');
  const { CreateBookingDto } = await import('../src/modules/bookings/dto/create-booking.dto');
  const { PublicCreateBookingDto } = await import('../src/modules/bookings/dto/public-create-booking.dto');
  const { UpdateBookingStatusDto } = await import('../src/modules/bookings/dto/update-booking-status.dto');
  const { BookingPaymentStatusListener } = await import('../src/modules/bookings/booking-payment-status.listener');

  // The handlers' parameter types as tsc emits them for the production build
  // (emitDecoratorMetadata), which vitest's esbuild transform does not.
  Reflect.defineMetadata('design:paramtypes', [String, CreateBookingDto, Object], BookingsController.prototype, 'createBooking');
  Reflect.defineMetadata('design:paramtypes', [String, PublicCreateBookingDto], BookingsController.prototype, 'publicCreateBooking');
  Reflect.defineMetadata('design:paramtypes', [String, String, UpdateBookingStatusDto], BookingsController.prototype, 'updateBookingStatus');

  Logger.overrideLogger(false);
  redis = new IORedis(process.env.REDIS_URL ?? 'redis://localhost:6379', { maxRetriesPerRequest: 2, lazyConnect: false });

  const moduleRef = await Test.createTestingModule({
    controllers: [BookingsController],
    providers: [
      PrismaService,
      { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
      AuthGuard,
      BusinessGuard,
      PlanLimitGuard,
      PublicRateLimitGuard,
      HoneypotGuard,
      { provide: REDIS_CLIENT, useValue: redis },
      BookingsService,
      CommerceService,
      InvoiceWorkflowService,
      RevenuePostingService,
      PostingService,
      ChartOfAccountsSeederService,
      CatalogService,
      { provide: ExpensePostingService, useValue: { onProductSold: async () => null } },
      { provide: EventEmitter2, useValue: eventBus },
      // The contact timeline, real: the canonical-type check and the
      // contact_events write. Its Activity copy (TimelineService) records nothing.
      CrmTimelineService,
      { provide: EvidenceService, useValue: {} },
      { provide: TaskAssignmentService, useValue: {} },
      // The real CrmService class over the real CrmTimelineService. Its
      // collaborators off logContactEvent are empty; only the public create's
      // contact resolution is replaced (find-or-create by email on real rows).
      {
        provide: CrmService,
        useFactory: (prisma: unknown, timeline: unknown) => {
          const crm = new CrmService(
            prisma as never,
            eventBus as never,
            { checkLimit: async () => ({ allowed: true }) } as never,
            timeline as never,
            { invalidateCache: () => undefined } as never,
            {} as never,
            { invalidateCache: () => undefined } as never,
            {} as never,
            { write: async () => undefined } as never,
            {} as never,
          );
          (crm as unknown as { findOrCreateContact: typeof findOrCreateContactOnRows }).findOrCreateContact = findOrCreateContactOnRows;
          return crm;
        },
        inject: [PrismaService, CrmTimelineService],
      },
      { provide: SubscriptionsService, useValue: { checkLimit: async () => ({ allowed: true }) } },
      { provide: CommerceStatsService, useValue: { invalidateCache: () => undefined } },
      { provide: RevenueAttributionService, useValue: { record: async () => undefined } },
      { provide: TransactionalEmailService, useValue: { send: async () => undefined } },
      { provide: PublicEventsService, useValue: { logStorefrontEvent: async () => undefined, backstitchVisitor: async () => undefined } },
      { provide: TimelineService, useValue: { recordEvent: async () => null } },
      { provide: BookingWaitlistService, useValue: {} },
      { provide: CalendarService, useValue: { syncBookingToCalendar: async () => null } },
      { provide: BookingOptimizerService, useValue: {} },
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  // Identity attachment only. No guard is overridden.
  app.use(async (req: Request & { user?: { id: string; email: string; role: string } }, _res: Response, next: NextFunction) => {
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
  await app.init();

  // The real timeline is the point of this suite: never the settlement stub.
  expect(typeof moduleRef.get(CrmService).logContactEvent).toBe('function');
  expect(moduleRef.get(CrmService)).toBeInstanceOf(CrmService);

  commerce = moduleRef.get(CommerceService);
  workflow = moduleRef.get(InvoiceWorkflowService);
  paymentStatusListener = new BookingPaymentStatusListener(moduleRef.get(PrismaService));

  await cleanup(); // in case a prior run aborted
  await clearRateLimits();

  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, role: 'USER' } });
  await db.business.create({ data: { id: ID.biz, name: 'V92Y Biz', ownerId: ID.owner, currency: 'TTD', timezone: 'UTC', accountingBasis: 'ACCRUAL' } });
  await db.membership.create({ data: { id: `${P}m_owner`, userId: ID.owner, businessId: ID.biz, role: 'OWNER' } });
  await moduleRef.get(ChartOfAccountsSeederService).ensureDefaults(ID.biz);
  await db.service.create({
    data: { id: ID.svcDep, businessId: ID.biz, name: 'V92Y Svc', duration: 60, price: 100, depositRequired: true, depositType: 'FIXED', depositValue: 25 },
  });
}, 180_000);

afterAll(async () => {
  if (app) await app.close();
  if (db) await cleanup();
  if (redis) {
    try { await clearRateLimits(); } catch { /* best-effort */ }
    await redis.quit();
  }
  if (PREVIOUS_RATE_LIMIT_NS === undefined) delete process.env.RATE_LIMIT_KEY_NAMESPACE;
  else process.env.RATE_LIMIT_KEY_NAMESPACE = PREVIOUS_RATE_LIMIT_NS;
});

beforeEach(async () => {
  await clearRateLimits();
  emitted.length = 0;
});

describe('FU-L-088 a deposit forfeit no longer fails the cancel after it commits (SEC-GJ-2)', () => {
  it('FE-01 RED-BEFORE: a customer cancel of a paid-deposit booking answers 201, emits booking.cancelled and writes both timeline rows', async () => {
    const b = await bookWithPaidDeposit('fe01');

    const res = await setStatus(b.bookingId, 'CANCELLED', { cancelledBy: 'CUSTOMER' });
    expect(res.status, `customer cancel: ${JSON.stringify(res.body)}`).toBe(201);
    expect(res.body.status).toBe('CANCELLED');
    expect(res.body.paymentStatus).toBe('DEPOSIT_FORFEITED');

    const row = await db.booking.findUnique({ where: { id: b.bookingId } });
    expect(row).toMatchObject({ status: 'CANCELLED', paymentStatus: 'DEPOSIT_FORFEITED' });
    // D-26: nothing moves; the deposit stays PAID.
    expect((await db.invoice.findUnique({ where: { id: b.depositInvoiceId } }))?.status).toBe('PAID');

    expect(cancelledEmits(b.bookingId), 'booking.cancelled emitted once').toHaveLength(1);

    const rows = await timelineRows(b.contactId, b.bookingId);
    expect(rows.map((r) => r.type), 'both timeline rows').toEqual(['booking.cancelled', 'booking.deposit_forfeited']);
    const [cancelled, forfeit] = rows;
    expect(forfeit.data).toMatchObject({ bookingId: b.bookingId, depositInvoiceId: b.depositInvoiceId, amount: 25, currency: 'TTD' });
    expect(forfeit).toMatchObject({ actorType: 'USER', actorId: ID.owner, source: 'bookings' });
    expect(cancelled.data).toMatchObject({ bookingId: b.bookingId, status: 'CANCELLED', cancelledBy: 'CUSTOMER' });
    expect(cancelled).toMatchObject({ actorType: 'USER', actorId: ID.owner, source: 'bookings' });
  });

  it('FE-02 RED-BEFORE: the route with no initiator (D-65, a customer cancel) answers 201 and records the same', async () => {
    const b = await bookWithPaidDeposit('fe02');

    const res = await setStatus(b.bookingId, 'CANCELLED');
    expect(res.status, `cancel with no initiator: ${JSON.stringify(res.body)}`).toBe(201);
    expect(res.body.paymentStatus).toBe('DEPOSIT_FORFEITED');
    expect(cancelledEmits(b.bookingId)).toHaveLength(1);
    const rows = await timelineRows(b.contactId, b.bookingId);
    expect(rows.map((r) => r.type)).toEqual(['booking.cancelled', 'booking.deposit_forfeited']);
    expect(rows[0].data).toMatchObject({ cancelledBy: 'CUSTOMER' });
  });
});

describe('FU-L-087 a business cancel keeps the deposit (the booking drawer sends cancelledBy BUSINESS)', () => {
  it('FE-03 CONTROL: cancelledBy BUSINESS answers 201, keeps DEPOSIT_PAID, writes no forfeit row and records a business cancel', async () => {
    const b = await bookWithPaidDeposit('fe03');

    const res = await setStatus(b.bookingId, 'CANCELLED', { cancelledBy: 'BUSINESS' });
    expect(res.status, `business cancel: ${JSON.stringify(res.body)}`).toBe(201);
    expect(res.body.status).toBe('CANCELLED');
    expect(res.body.paymentStatus).toBe('DEPOSIT_PAID');

    const row = await db.booking.findUnique({ where: { id: b.bookingId } });
    expect(row).toMatchObject({ status: 'CANCELLED', paymentStatus: 'DEPOSIT_PAID' });
    expect((await db.invoice.findUnique({ where: { id: b.depositInvoiceId } }))?.status).toBe('PAID');

    expect(cancelledEmits(b.bookingId)).toHaveLength(1);
    const rows = await timelineRows(b.contactId, b.bookingId);
    expect(rows.map((r) => r.type), 'no forfeit row').toEqual(['booking.cancelled']);
    expect(rows[0].data).toMatchObject({ bookingId: b.bookingId, status: 'CANCELLED', cancelledBy: 'BUSINESS' });
    expect(rows[0]).toMatchObject({ actorType: 'USER', actorId: ID.owner, source: 'bookings' });
  });
});
