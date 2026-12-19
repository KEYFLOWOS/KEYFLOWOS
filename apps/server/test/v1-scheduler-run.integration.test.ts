/**
 * GATE-SCHEDULER-RUN (V1-68, P0 launch gate):
 * Real-Postgres proof of the production scheduler configuration:
 *   - DISABLE_SCHEDULERS unset + ENABLE_SCHEDULERS_IN_TEST=1 (core operational
 *     schedulers ACTIVE: schedulersDisabled() === false),
 *   - KEY_CRONS_DISABLED=1 + the four narrow producer flags ON
 *     (GROWTH_INTELLIGENCE_SCHEDULER_DISABLED, MOMENTUM_SCHEDULER_DISABLED,
 *      ANALYTICS_SCHEDULER_DISABLED, INTELLIGENCE_SCANS_DISABLED).
 *
 * Proves end-to-end against real Postgres (no provider network calls):
 *   1. InvoiceOverdueScheduler flips a past-due SENT invoice to OVERDUE, and
 *      ReadyToSendService.listDue surfaces BOTH the overdue invoice and
 *      tomorrow's confirmed booking in Today's ready-to-send list.
 *   2. BookingsService.processBookingReminders sends email ONLY for the
 *      Gmail-connected business fixture (stubbed transport) and NEVER for the
 *      unconnected business fixture, and does not duplicate on a second tick.
 *   3. RecurringInvoiceService.processRecurringInvoices and
 *      RecurringExpenseService.processDueRecurringExpenses each generate
 *      exactly one document per due period, advance nextRunDate so a second
 *      tick produces zero duplicates, and post balanced LedgerEntry rows.
 *   4. Under KEY_CRONS_DISABLED=1 + the four producer flags, no key-cortex
 *      cron, growth-intelligence, momentum, analytics, or intelligence scan
 *      runs or touches Prisma.
 *
 * Fixtures carry the pre-allocated v68a_ prefix and are hard-deleted via raw
 * SQL using sqlLikePrefix before and after.
 */
import 'reflect-metadata';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { sqlLikePrefix } from './helpers/sql-like.js';
import {
  analyticsSchedulerDisabled,
  growthIntelligenceSchedulerDisabled,
  intelligenceScansDisabled,
  keyCronsDisabled,
  momentumSchedulerDisabled,
  schedulersDisabled,
} from '../src/core/config/env';
import { InvoiceOverdueScheduler } from '../src/modules/commerce/invoice-overdue.scheduler';
import { InvoiceWorkflowService } from '../src/modules/commerce/invoice-workflow.service';
import { RecurringInvoiceService } from '../src/modules/commerce/recurring-invoice.service';
import { ReadyToSendService } from '../src/modules/commerce/ready-to-send.service';
import { ExpensesService } from '../src/modules/expenses/expenses.service';
import { RecurringExpenseService } from '../src/modules/expenses/recurring-expense.service';
import { ChartOfAccountsSeederService } from '../src/modules/finance/chart-of-accounts-seeder.service';
import { PostingService } from '../src/modules/finance/posting.service';
import { RevenuePostingService } from '../src/modules/finance/revenue-posting.service';
import { ExpensePostingService } from '../src/modules/finance/expense-posting.service';
import { BookingsService } from '../src/modules/bookings/bookings.service';
import { GrowthIntelligenceSchedulerService } from '../src/modules/growth-intelligence/growth-intelligence-scheduler.service';
import { MomentumSchedulerService } from '../src/modules/momentum/momentum-scheduler.service';
import { AnalyticsSchedulerService } from '../src/modules/analytics/analytics-scheduler.service';
import { ScheduledScansService } from '../src/modules/intelligence/scheduled-scans.service';
import { KeyCortexRealtimeService } from '../src/modules/key-cortex/key-cortex-realtime.service';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { db, setTenantContextProvider } = require('@keyflow/db') as typeof import('@keyflow/db');
setTenantContextProvider({ getCurrentBusinessId: () => undefined });

const P = 'v68a_';
const ID = {
  owner: `${P}owner`,
  bizGmail: `${P}biz_gmail`,
  bizNoGmail: `${P}biz_nogmail`,
  contactGmail: `${P}contact_gmail`,
  contactNoGmail: `${P}contact_nogmail`,
  serviceGmail: `${P}svc_gmail`,
  serviceNoGmail: `${P}svc_nogmail`,
  overdueInvoice: `${P}inv_overdue`,
  tomorrowBooking: `${P}bk_tomorrow`,
  reminderBookingGmail: `${P}bk_rem_gmail`,
  reminderBookingNoGmail: `${P}bk_rem_nogmail`,
  recurringInvoice: `${P}rec_inv`,
  recurringExpense: `${P}rec_exp`,
};

const SCHEDULER_ENV_KEYS = [
  'DISABLE_SCHEDULERS',
  'KF_DISABLE_SCHEDULERS',
  'ENABLE_SCHEDULERS_IN_TEST',
  'KEY_CRONS_DISABLED',
  'GROWTH_INTELLIGENCE_SCHEDULER_DISABLED',
  'MOMENTUM_SCHEDULER_DISABLED',
  'ANALYTICS_SCHEDULER_DISABLED',
  'INTELLIGENCE_SCANS_DISABLED',
] as const;

const savedEnv: Record<string, string | undefined> = {};

async function cleanup() {
  for (const sql of [
    `DELETE FROM ledger_entries WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_transactions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM expenses WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM recurring_expenses WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM recurring_invoices WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM bookings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM services WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM chart_of_accounts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch (_err) {
      /* best-effort cleanup */
    }
  }
}

async function seedFixtures() {
  await db.user.create({
    data: { id: ID.owner, email: `${P}owner@test.local`, name: 'V68a Owner', role: 'USER' },
  });

  await db.business.create({
    data: {
      id: ID.bizGmail,
      name: 'V68a Gmail Clinic',
      slug: `${P}gmail-clinic`,
      ownerId: ID.owner,
      currency: 'TTD',
      timezone: 'America/Port_of_Spain',
      accountingBasis: 'ACCRUAL',
      bookingReminderMins: 60,
      gmailEmail: `${P}clinic@test.local`,
      gmailRefreshToken: `${P}stub_refresh_token`,
    },
  });

  await db.business.create({
    data: {
      id: ID.bizNoGmail,
      name: 'V68a Offline Salon',
      slug: `${P}offline-salon`,
      ownerId: ID.owner,
      currency: 'TTD',
      timezone: 'America/Port_of_Spain',
      accountingBasis: 'ACCRUAL',
      bookingReminderMins: 60,
      gmailEmail: null,
      gmailRefreshToken: null,
    },
  });

  await db.membership.createMany({
    data: [
      { id: `${P}mem_gmail`, userId: ID.owner, businessId: ID.bizGmail, role: 'OWNER' },
      { id: `${P}mem_nogmail`, userId: ID.owner, businessId: ID.bizNoGmail, role: 'OWNER' },
    ],
  });

  await db.contact.create({
    data: {
      id: ID.contactGmail,
      businessId: ID.bizGmail,
      firstName: 'Ada',
      lastName: 'Patient',
      email: `${P}ada@test.local`,
      emailNormalized: `${P}ada@test.local`,
      status: 'CLIENT',
    },
  });

  await db.contact.create({
    data: {
      id: ID.contactNoGmail,
      businessId: ID.bizNoGmail,
      firstName: 'Ben',
      lastName: 'Client',
      email: `${P}ben@test.local`,
      emailNormalized: `${P}ben@test.local`,
      status: 'CLIENT',
    },
  });

  await db.service.create({
    data: {
      id: ID.serviceGmail,
      businessId: ID.bizGmail,
      name: 'Hearing Check',
      duration: 60,
      price: 250,
    },
  });

  await db.service.create({
    data: {
      id: ID.serviceNoGmail,
      businessId: ID.bizNoGmail,
      name: 'Haircut',
      duration: 45,
      price: 150,
    },
  });

  const coaSeeder = new ChartOfAccountsSeederService({ client: db } as any);
  await coaSeeder.ensureDefaults(ID.bizGmail);
}

beforeAll(async () => {
  for (const key of SCHEDULER_ENV_KEYS) savedEnv[key] = process.env[key];
  delete process.env.DISABLE_SCHEDULERS;
  delete process.env.KF_DISABLE_SCHEDULERS;
  process.env.ENABLE_SCHEDULERS_IN_TEST = '1';
  process.env.KEY_CRONS_DISABLED = '1';
  process.env.GROWTH_INTELLIGENCE_SCHEDULER_DISABLED = '1';
  process.env.MOMENTUM_SCHEDULER_DISABLED = '1';
  process.env.ANALYTICS_SCHEDULER_DISABLED = '1';
  process.env.INTELLIGENCE_SCANS_DISABLED = '1';

  await cleanup();
});

beforeEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
  await seedFixtures();
});

afterAll(async () => {
  await cleanup();
  for (const key of SCHEDULER_ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe('GATE-SCHEDULER-RUN (V1-68, P0 launch gate)', () => {
  it('activates operational schedulers while isolating KEY crons and the 4 background producers', async () => {
    expect(schedulersDisabled()).toBe(false);
    expect(keyCronsDisabled()).toBe(true);
    expect(growthIntelligenceSchedulerDisabled()).toBe(true);
    expect(momentumSchedulerDisabled()).toBe(true);
    expect(analyticsSchedulerDisabled()).toBe(true);
    expect(intelligenceScansDisabled()).toBe(true);

    const touched: string[] = [];
    const strictProxy = new Proxy(
      {},
      {
        get(_t, prop) {
          touched.push(String(prop));
          throw new Error(`Unexpected dependency access under disabled producer flag: ${String(prop)}`);
        },
      },
    ) as any;

    const growth = new GrowthIntelligenceSchedulerService(strictProxy, strictProxy, strictProxy);
    const momentum = new MomentumSchedulerService(strictProxy, strictProxy);
    const analytics = new AnalyticsSchedulerService(
      strictProxy,
      strictProxy,
      strictProxy,
      strictProxy,
      strictProxy,
    );
    const scans = new ScheduledScansService(
      strictProxy,
      strictProxy,
      strictProxy,
      strictProxy,
      strictProxy,
    );
    const cortexRealtime = new KeyCortexRealtimeService(strictProxy, strictProxy);

    growth.onModuleInit();
    momentum.onModuleInit();
    await analytics.generateDailySnapshots();
    scans.runAllScansTick();
    cortexRealtime.handlePeriodicHealthPushTick();

    growth.onModuleDestroy();
    momentum.onModuleDestroy();
    expect(touched).toEqual([]);
  });

  it('flips past-due SENT invoice to OVERDUE and surfaces both overdue invoice and tomorrow booking in Today ready-to-send', async () => {
    const prismaSvc = { client: db } as any;
    const events = new EventEmitter2();
    const posting = new PostingService(prismaSvc);
    const coaSeeder = new ChartOfAccountsSeederService(prismaSvc);
    const timelineStub = {
      logContactEvent: vi.fn().mockResolvedValue(null),
      logEvent: vi.fn().mockResolvedValue(null),
      recordEvent: vi.fn().mockResolvedValue(null),
    } as any;
    const revenuePosting = new RevenuePostingService(prismaSvc, posting, coaSeeder, timelineStub);
    const expensePosting = new ExpensePostingService(prismaSvc, posting, coaSeeder);
    const workflow = new InvoiceWorkflowService(prismaSvc, events, revenuePosting, expensePosting);
    const overdueScheduler = new InvoiceOverdueScheduler(prismaSvc, workflow);
    const readyToSend = new ReadyToSendService(prismaSvc);

    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    await db.invoice.create({
      data: {
        id: ID.overdueInvoice,
        businessId: ID.bizGmail,
        contactId: ID.contactGmail,
        invoiceNumber: `${P}INV-OVERDUE-1`,
        status: 'SENT',
        subtotal: 500,
        taxAmount: 0,
        total: 500,
        currency: 'TTD',
        issueDate: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        dueDate: twoDaysAgo,
        sentAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
      },
    });

    // Tomorrow's booking (within next 24h / tomorrow window for Today's ready-to-send list).
    const tomorrowStart = new Date(Date.now() + 20 * 60 * 60 * 1000);
    const tomorrowEnd = new Date(tomorrowStart.getTime() + 60 * 60 * 1000);
    await db.booking.create({
      data: {
        id: ID.tomorrowBooking,
        businessId: ID.bizGmail,
        contactId: ID.contactGmail,
        serviceId: ID.serviceGmail,
        status: 'CONFIRMED',
        startTime: tomorrowStart,
        endTime: tomorrowEnd,
      },
    });

    const tick = await overdueScheduler.runOnce();
    expect(tick.flipped).toBeGreaterThanOrEqual(1);

    const updatedInv = await db.invoice.findUnique({ where: { id: ID.overdueInvoice } });
    expect(updatedInv?.status).toBe('OVERDUE');

    const dueList = await readyToSend.listDue(ID.bizGmail, { id: ID.owner, role: 'OWNER' });
    expect(dueList.gmailConnected).toBe(true);
    expect(dueList.items.some((i) => i.kind === 'invoice' && i.id === ID.overdueInvoice)).toBe(true);
    expect(dueList.items.some((i) => i.kind === 'booking' && i.id === ID.tomorrowBooking)).toBe(true);
  });

  it('sends booking reminder email only for Gmail-connected business (stubbed transport) and never duplicates', async () => {
    const inSixtyMins = new Date(Date.now() + 60 * 60 * 1000);
    const inTwoHours = new Date(inSixtyMins.getTime() + 60 * 60 * 1000);

    await db.booking.create({
      data: {
        id: ID.reminderBookingGmail,
        businessId: ID.bizGmail,
        contactId: ID.contactGmail,
        serviceId: ID.serviceGmail,
        status: 'CONFIRMED',
        startTime: inSixtyMins,
        endTime: inTwoHours,
      },
    });
    await db.booking.create({
      data: {
        id: ID.reminderBookingNoGmail,
        businessId: ID.bizNoGmail,
        contactId: ID.contactNoGmail,
        serviceId: ID.serviceNoGmail,
        status: 'CONFIRMED',
        startTime: inSixtyMins,
        endTime: inTwoHours,
      },
    });

    const sentEmails: Array<{ businessId: string; recipientEmail: string; type: string }> = [];
    const emailServiceStub = {
      send: vi.fn(async (payload: { businessId: string; recipientEmail: string; type: string }) => {
        sentEmails.push(payload);
        return { messageId: `${P}msg_${sentEmails.length}` };
      }),
    } as any;

    const inert = {} as any;
    const bookingsService = new BookingsService(
      { client: db } as any,
      new EventEmitter2(),
      inert,
      inert,
      inert,
      inert,
      emailServiceStub,
      inert,
      inert,
    );

    await (bookingsService as any).processBookingReminders();
    await (bookingsService as any).processBookingReminders();

    const ourEmails = sentEmails.filter(
      (e) => e.businessId === ID.bizGmail || e.businessId === ID.bizNoGmail,
    );
    expect(ourEmails).toHaveLength(1);
    expect(ourEmails[0].businessId).toBe(ID.bizGmail);
    expect(ourEmails[0].recipientEmail).toBe(`${P}ada@test.local`);
    expect(ourEmails[0].type).toBe('booking_reminder');

    const gmailBooking = await db.booking.findUnique({ where: { id: ID.reminderBookingGmail } });
    const offlineBooking = await db.booking.findUnique({ where: { id: ID.reminderBookingNoGmail } });
    expect(gmailBooking?.reminderSentAt).not.toBeNull();
    expect(offlineBooking?.reminderSentAt).toBeNull();
  });

  it('generates recurring invoice and recurring expense exactly once per due period and posts balanced ledger entries', async () => {
    const prismaSvc = { client: db } as any;
    const events = new EventEmitter2();
    const posting = new PostingService(prismaSvc);
    const coaSeeder = new ChartOfAccountsSeederService(prismaSvc);
    const timelineStub = {
      logContactEvent: vi.fn().mockResolvedValue(null),
      logEvent: vi.fn().mockResolvedValue(null),
      recordEvent: vi.fn().mockResolvedValue(null),
    } as any;
    const revenuePosting = new RevenuePostingService(prismaSvc, posting, coaSeeder, timelineStub);
    const expensePosting = new ExpensePostingService(prismaSvc, posting, coaSeeder);

    const workflow = new InvoiceWorkflowService(prismaSvc, events, revenuePosting, expensePosting);
    const recurringInvoices = new RecurringInvoiceService(prismaSvc, events, workflow);
    const expensesSvc = new ExpensesService(prismaSvc, events, expensePosting, timelineStub, posting);
    const recurringExpenses = new RecurringExpenseService(prismaSvc, events, expensesSvc);

    const dueNow = new Date(Date.now() - 5 * 60 * 1000);
    await db.recurringInvoice.create({
      data: {
        id: ID.recurringInvoice,
        businessId: ID.bizGmail,
        contactId: ID.contactGmail,
        name: `${P}Monthly Maintenance Plan`,
        frequency: 'MONTHLY',
        amount: 600,
        currency: 'TTD',
        startDate: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000),
        nextRunDate: dueNow,
        status: 'ACTIVE',
      },
    });

    await db.recurringExpense.create({
      data: {
        id: ID.recurringExpense,
        businessId: ID.bizGmail,
        name: `${P}Clinic Rent`,
        description: `${P}Monthly Clinic Rent`,
        frequency: 'MONTHLY',
        amount: 1200,
        currency: 'TTD',
        nextRunDate: dueNow,
        isActive: true,
        createsBill: false,
        paymentMethod: 'BANK_TRANSFER',
      },
    });

    // Run each recurring processor TWICE to prove exactly-once generation per period.
    await recurringInvoices.processRecurringInvoices();
    await recurringInvoices.processRecurringInvoices();

    await recurringExpenses.processDueRecurringExpenses();
    await recurringExpenses.processDueRecurringExpenses();

    const genInvoices = await db.invoice.findMany({
      where: { businessId: ID.bizGmail, recurringInvoiceId: ID.recurringInvoice },
    });
    expect(genInvoices).toHaveLength(1);
    expect(genInvoices[0].status).toBe('SENT');

    const updatedRecInv = await db.recurringInvoice.findUnique({ where: { id: ID.recurringInvoice } });
    expect(updatedRecInv?.generatedCount).toBe(1);
    expect(updatedRecInv!.nextRunDate.getTime()).toBeGreaterThan(Date.now());

    const genExpenses = await db.expense.findMany({
      where: { businessId: ID.bizGmail, description: { contains: `${P}Monthly Clinic Rent` } },
    });
    expect(genExpenses).toHaveLength(1);

    const updatedRecExp = await db.recurringExpense.findUnique({ where: { id: ID.recurringExpense } });
    expect(updatedRecExp?.runCount).toBe(1);
    expect(updatedRecExp!.nextRunDate.getTime()).toBeGreaterThan(Date.now());

    // Both recurring documents MUST have posted balanced LedgerEntry rows to Postgres.
    const ledgerEntries = await db.ledgerEntry.findMany({
      where: { businessId: ID.bizGmail },
    });
    expect(ledgerEntries.length).toBeGreaterThanOrEqual(4);
    const totalDebit = ledgerEntries.reduce((sum: number, e: any) => sum + Number(e.debit), 0);
    const totalCredit = ledgerEntries.reduce((sum: number, e: any) => sum + Number(e.credit), 0);
    expect(totalDebit).toBeGreaterThan(0);
    expect(Math.abs(totalDebit - totalCredit)).toBeLessThan(0.001);
  });
});
