/**
 * V1-FU-E2E-H1-F1-REGRESSION (journey H1; the BUG-029 class on the money
 * reports). REAL database, through the real report routes.
 *
 * GET /businesses/:businessId/reports/{pnl,cashflow,tax-summary,revenue-by,expense-by}
 * read a date-only `from` / `to` (YYYY-MM-DD) as midnight UTC (`new Date(day)`)
 * and filtered `date >= from AND date <= to`. So `to=D` stopped at D 00:00Z, the
 * evening of D-1 in Port of Spain: every line later in day D was dropped, and
 * `from=D` took in the last four hours of D-1. Journey H1 ("this month's profit,
 * as the P&L") went red when the live run reached it after 00:00Z (20:00 in
 * Port of Spain): the cash sale of 500 recorded at 00:12Z was missing from
 * from=<first of month>&to=<tomorrow>, so the P&L said -400 while Money >
 * Overview said 100 (live run 47450606132, both variants, both projects).
 *
 * Rule (the general ledger's, V1-66 BUG-029 and FU-LEDGER-ZONED-FROM): a
 * date-only `from` starts at 00:00 of that day in the business's timezone
 * (Business.timezone), a date-only `to` covers the whole of that day there, a
 * day that is not on the calendar is refused 400, and a timestamp keeps its
 * exact instant.
 *
 * Business P keeps America/Port_of_Spain (UTC-4). Its cash sales (Dr CASH / Cr
 * REVENUE) and cash expenses (Dr EXPENSE_GENERAL / Cr CASH) are dated:
 *   Nov 30 22:00 local (2026-12-01T02:00Z)  sale     70
 *   Dec  4 11:00 local (2026-12-04T15:00Z)  expense 150
 *   Dec  4 20:12 local (2026-12-05T00:12Z)  sale    500   (the H1 sale)
 *   Dec  5 00:00 local (2026-12-05T04:00Z)  sale     30   (the first instant of Dec 5)
 * Business K keeps Asia/Kolkata (UTC+5:30):
 *   Dec  4 00:30 local (2026-12-03T19:00Z)  sale     40
 *   Dec  5 00:30 local (2026-12-04T19:00Z)  sale     60
 *
 *   RZR-01 RED-BEFORE  P&L from=2026-12-01&to=2026-12-04 is local Dec 1..4: revenue 500, expenses 150, net
 *                      350 (it read revenue 70 and no expense: net 70)
 *   RZR-02 RED-BEFORE  adjacent ranges partition the books: November is 70, Dec 1..4 is 350, Dec 5 is 30, and
 *                      they add up to the whole (the 70 sat in both November and December)
 *   RZR-03 RED-BEFORE  the cash-basis P&L and the cash flow read the same local days (cash in 500, out 150)
 *   RZR-04 RED-BEFORE  the legacy startDate/endDate names read the same days as from/to
 *   RZR-05 RED-BEFORE  the day is the BUSINESS's day: in Kolkata, Dec 4 is the 40 and not the 60
 *   RZR-06 KEEP        a timestamp keeps its exact instant: to=2026-12-05T00:00:00.000Z leaves out the 00:12Z sale
 *   RZR-07 RED-BEFORE  a day that is not on the calendar (2026-02-31) is refused 400 (it was read as 3 March);
 *                      words that are no date keep their 400
 *   RZR-08 KEEP        to=9999-12-31 answers 200 (the end of that day is past the last instant a timestamp holds)
 *   RZR-09 KEEP        tenancy: the owner of K is refused P's P&L (403)
 *
 * Nothing on the boundary is mocked: PrismaService, AuthGuard, BusinessGuard,
 * ModuleScopeGuard, the global TenantInterceptor, ChartOfAccountsSeederService,
 * LedgerBalanceService and LedgerReportingService read and write real rows.
 * Identity attachment is the one stand-in: a test middleware reads
 * `x-v66r-user`, loads that seeded user row and attaches `{ id, email, role }`
 * as the Supabase-verifying AuthMiddleware would. ReportsService (the AI
 * report) is off these routes and stubbed. The postings are inserted directly
 * at the instants the cases need (the posting door dates a sale when it is
 * recorded, so it cannot write a sale at 00:12Z on demand).
 *
 * Fixtures: prefix `v66r_` (registered in test/helpers/fixture-prefixes.json);
 * hard-deleted by raw SQL (patterns built by sqlLikePrefix) in dependency order
 * in beforeAll and afterAll; no $transaction wrapping.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v66r_';
const HEADER = 'x-v66r-user';

import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { db as DbClient } from '@keyflow/db';
import type { ChartOfAccountsSeederService as CoaSeeder } from '../src/modules/finance/chart-of-accounts-seeder.service';

const ID = {
  ownerP: `${P}ownerP`,
  bizP: `${P}bizP`, // America/Port_of_Spain (UTC-4)
  ownerK: `${P}ownerK`,
  bizK: `${P}bizK`, // Asia/Kolkata (UTC+5:30)
};

let db: typeof DbClient;
let app: INestApplication;
let coa: CoaSeeder;

async function cleanup() {
  for (const sql of [
    `DELETE FROM ledger_entries WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_transactions WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_accounts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM chart_of_accounts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try { await db.$executeRawUnsafe(sql); } catch { /* best-effort */ }
  }
}

/** Identity attachment only. No guard is overridden. */
function attachIdentity(nestApp: INestApplication) {
  nestApp.use(async (req: Request & { user?: { id: string; email: string | null; role: string } }, _res: Response, next: NextFunction) => {
    const header = req.headers[HEADER];
    const id = typeof header === 'string' ? header : undefined;
    if (id && id.startsWith(P)) {
      const user = await db.user.findUnique({ where: { id }, select: { id: true, email: true, role: true } });
      if (user) req.user = { id: user.id, email: user.email, role: user.role };
    }
    next();
  });
}

/** A balanced, POSTED cash posting dated exactly `at`, inserted as the door writes one (Dr `debitKey` / Cr `creditKey`). */
async function cashPosting(businessId: string, key: string, at: string, amount: number, type: 'INCOME' | 'EXPENSE', debitKey: string, creditKey: string) {
  const dr = await coa.getBySystemKey(businessId, debitKey);
  const cr = await coa.getBySystemKey(businessId, creditKey);
  if (!dr || !cr) throw new Error(`Missing COA account for ${debitKey}/${creditKey}`);
  const date = new Date(at);
  const id = `${P}${key}`;
  await db.financialTransaction.create({
    data: {
      id, businessId, type, status: 'POSTED', date, amount, currency: 'TTD',
      description: `v66r ${key}`, sourceType: 'V66rFixture', sourceId: id, externalRef: `V66rFixture:${id}:posted`,
    },
  });
  await db.ledgerEntry.createMany({
    data: [
      { businessId, transactionId: id, accountId: dr.id, currency: 'TTD', date, debit: amount, credit: 0 },
      { businessId, transactionId: id, accountId: cr.id, currency: 'TTD', date, debit: 0, credit: amount },
    ],
  });
}

const sale = (biz: string, key: string, at: string, amount: number) => cashPosting(biz, key, at, amount, 'INCOME', 'CASH', 'REVENUE');
const expense = (biz: string, key: string, at: string, amount: number) => cashPosting(biz, key, at, amount, 'EXPENSE', 'EXPENSE_GENERAL', 'CASH');

function get(route: string, biz: string, query: Record<string, string>, as: string) {
  return request(app.getHttpServer()).get(`/businesses/${biz}/reports/${route}`).query(query).set(HEADER, as);
}

async function pnl(biz: string, as: string, query: Record<string, string>) {
  const res = await get('pnl', biz, query, as);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body as { revenue: { total: number }; operatingExpenses: { total: number }; netProfit: number; period: { from: string; to: string } };
}

const figures = (r: { revenue: { total: number }; operatingExpenses: { total: number }; netProfit: number }) => ({
  revenue: r.revenue.total,
  expenses: r.operatingExpenses.total,
  net: r.netProfit,
});

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
  const { PlanLimitGuard } = await import('../src/modules/subscriptions/plan-limit.guard');
  const { SubscriptionsService } = await import('../src/modules/subscriptions/subscriptions.service');
  const { TenantInterceptor } = await import('../src/core/tenant/tenant.interceptor');
  const { ChartOfAccountsSeederService } = await import('../src/modules/finance/chart-of-accounts-seeder.service');
  const { LedgerBalanceService } = await import('../src/modules/finance/ledger-balance.service');
  const { ReceivablesService } = await import('../src/modules/finance/receivables.service');
  const { ReportsController } = await import('../src/modules/reports/reports.controller');
  const { ReportsService } = await import('../src/modules/reports/reports.service');
  const { LedgerReportingService } = await import('../src/modules/reports/ledger-reporting.service');

  const ref = await Test.createTestingModule({
    controllers: [ReportsController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      PlanLimitGuard,
      { provide: SubscriptionsService, useValue: { checkLimit: async () => ({ allowed: true, current: 0, limit: -1 }) } },
      ChartOfAccountsSeederService,
      LedgerBalanceService,
      ReceivablesService,
      LedgerReportingService,
      { provide: ReportsService, useValue: {} },
    ],
  }).compile();
  coa = ref.get(ChartOfAccountsSeederService);
  app = ref.createNestApplication();
  attachIdentity(app);
  app.useGlobalInterceptors(new TenantInterceptor(ref.get(PrismaService)));
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  await app.init();

  await cleanup(); // in case a prior run aborted

  for (const [user, biz, timezone, tag] of [
    [ID.ownerP, ID.bizP, 'America/Port_of_Spain', 'p'],
    [ID.ownerK, ID.bizK, 'Asia/Kolkata', 'k'],
  ] as const) {
    await db.user.create({ data: { id: user, email: `${P}owner_${tag}@test.local`, role: 'USER' } });
    await db.business.create({ data: { id: biz, name: `V66R ${tag}`, ownerId: user, currency: 'TTD', timezone, accountingBasis: 'ACCRUAL' } });
    await db.membership.create({ data: { id: `${user}_m`, userId: user, businessId: biz, role: 'OWNER' } });
    await coa.ensureDefaults(biz);
  }

  await sale(ID.bizP, 'p_nov30', '2026-12-01T02:00:00.000Z', 70);
  await expense(ID.bizP, 'p_dec4_exp', '2026-12-04T15:00:00.000Z', 150);
  await sale(ID.bizP, 'p_dec4_eve', '2026-12-05T00:12:00.000Z', 500);
  await sale(ID.bizP, 'p_dec5', '2026-12-05T04:00:00.000Z', 30);

  await sale(ID.bizK, 'k_dec4', '2026-12-03T19:00:00.000Z', 40);
  await sale(ID.bizK, 'k_dec5', '2026-12-04T19:00:00.000Z', 60);
}, 180_000);

afterAll(async () => {
  await cleanup();
  await app?.close();
});

describe('V1-FU-E2E-H1-F1-REGRESSION: a date-only report range is the business-zone days it names', () => {
  it('RZR-01 RED-BEFORE: P&L from=2026-12-01&to=2026-12-04 is local Dec 1..4 (the 00:12Z sale is Dec 4 in Port of Spain)', async () => {
    const r = await pnl(ID.bizP, ID.ownerP, { from: '2026-12-01', to: '2026-12-04' });
    expect(figures(r)).toEqual({ revenue: 500, expenses: 150, net: 350 });
    expect(r.period).toEqual({ from: '2026-12-01T04:00:00.000Z', to: '2026-12-05T03:59:59.999Z' });
  });

  it('RZR-02 RED-BEFORE: adjacent date-only ranges partition the books and add up to the whole', async () => {
    const nov = figures(await pnl(ID.bizP, ID.ownerP, { from: '2026-11-01', to: '2026-11-30' }));
    const dec1to4 = figures(await pnl(ID.bizP, ID.ownerP, { from: '2026-12-01', to: '2026-12-04' }));
    const dec5 = figures(await pnl(ID.bizP, ID.ownerP, { from: '2026-12-05', to: '2026-12-05' }));
    const whole = figures(await pnl(ID.bizP, ID.ownerP, { from: '2026-11-01', to: '2026-12-05' }));
    expect(nov).toEqual({ revenue: 70, expenses: 0, net: 70 });
    expect(dec1to4).toEqual({ revenue: 500, expenses: 150, net: 350 });
    expect(dec5).toEqual({ revenue: 30, expenses: 0, net: 30 });
    expect(whole).toEqual({ revenue: 600, expenses: 150, net: 450 });
    expect(nov.net + dec1to4.net + dec5.net).toBe(whole.net);
  });

  it('RZR-03 RED-BEFORE: the cash-basis P&L and the cash flow read the same local days', async () => {
    const cash = await pnl(ID.bizP, ID.ownerP, { from: '2026-12-01', to: '2026-12-04', basis: 'cash' });
    expect(figures(cash)).toEqual({ revenue: 500, expenses: 150, net: 350 });
    const res = await get('cashflow', ID.bizP, { from: '2026-12-01', to: '2026-12-04', basis: 'cash' }, ID.ownerP);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect({ cashIn: res.body.cashIn, cashOut: res.body.cashOut, netMovement: res.body.netMovement }).toEqual({ cashIn: 500, cashOut: 150, netMovement: 350 });
  });

  it('RZR-04 RED-BEFORE: startDate/endDate read the same days as from/to', async () => {
    const r = await pnl(ID.bizP, ID.ownerP, { startDate: '2026-12-01', endDate: '2026-12-04' });
    expect(figures(r)).toEqual({ revenue: 500, expenses: 150, net: 350 });
  });

  it("RZR-05 RED-BEFORE: the day is the business's day (Kolkata, UTC+5:30)", async () => {
    expect(figures(await pnl(ID.bizK, ID.ownerK, { from: '2026-12-04', to: '2026-12-04' }))).toEqual({ revenue: 40, expenses: 0, net: 40 });
    expect(figures(await pnl(ID.bizK, ID.ownerK, { from: '2026-12-05', to: '2026-12-05' }))).toEqual({ revenue: 60, expenses: 0, net: 60 });
  });

  it('RZR-06 KEEP: a timestamp keeps its exact instant', async () => {
    const r = await pnl(ID.bizP, ID.ownerP, { from: '2026-12-01T00:00:00.000Z', to: '2026-12-05T00:00:00.000Z' });
    expect(figures(r)).toEqual({ revenue: 70, expenses: 150, net: -80 });
    expect(r.period).toEqual({ from: '2026-12-01T00:00:00.000Z', to: '2026-12-05T00:00:00.000Z' });
  });

  it('RZR-07 RED-BEFORE: a day that is not on the calendar is refused 400; words that are no date keep their 400', async () => {
    const invalidQueries: Array<Record<string, string>> = [
      { from: '2026-12-01', to: '2026-02-31' },
      { from: '2026-02-31', to: '2026-12-04' },
      { startDate: '2026-02-30' },
    ];
    for (const query of invalidQueries) {
      const res = await get('pnl', ID.bizP, query, ID.ownerP);
      expect(res.status, `${JSON.stringify(query)}: ${JSON.stringify(res.body)}`).toBe(400);
    }
    for (const route of ['cashflow', 'tax-summary']) {
      expect((await get(route, ID.bizP, { from: '2026-12-01', to: '2026-02-31' }, ID.ownerP)).status, route).toBe(400);
    }
    expect((await get('pnl', ID.bizP, { from: 'yesterday' }, ID.ownerP)).status).toBe(400);
  });

  it('RZR-08 KEEP: to=9999-12-31 answers 200', async () => {
    const r = await pnl(ID.bizP, ID.ownerP, { from: '2026-11-01', to: '9999-12-31' });
    expect(figures(r)).toEqual({ revenue: 600, expenses: 150, net: 450 });
  });

  it("RZR-09 KEEP: tenancy holds on a date-only range: the owner of K is refused P's P&L", async () => {
    const res = await get('pnl', ID.bizP, { from: '2026-12-01', to: '2026-12-04' }, ID.ownerK);
    expect(res.status).toBe(403);
    expect(res.body).not.toHaveProperty('netProfit');
    expect(res.body).not.toHaveProperty('revenue');
  });

  it('RZR-10 FU-REPORTS-ASOF-ZONED: balance-sheet asOf=2026-12-04 uses the business timezone (includes Port of Spain evening sale, excludes Kolkata Dec 5 sale)', async () => {
    const bsP = await get('balance-sheet', ID.bizP, { asOf: '2026-12-04' }, ID.ownerP);
    expect(bsP.status, JSON.stringify(bsP.body)).toBe(200);
    // Nov 30 (+70) - Dec 4 expense (-150) + Dec 4 20:12 AST sale (+500) = 420; Dec 5 (+30) excluded.
    expect(bsP.body.asOf).toBe('2026-12-05T03:59:59.999Z');
    expect(bsP.body.assets?.total).toBe(420);

    const bsK = await get('balance-sheet', ID.bizK, { asOf: '2026-12-04' }, ID.ownerK);
    expect(bsK.status, JSON.stringify(bsK.body)).toBe(200);
    // Dec 4 IST (+40) included; Dec 5 00:30 IST (2026-12-04T19:00:00Z, +60) excluded.
    expect(bsK.body.asOf).toBe('2026-12-04T18:29:59.999Z');
    expect(bsK.body.assets?.total).toBe(40);
  });

  it('RZR-11 FU-REPORTS-ASOF-ZONED: balance-sheet, ar-aging, and ap-aging refuse impossible asOf dates with 400 and accept asOf=9999-12-31', async () => {
    for (const route of ['balance-sheet', 'ar-aging', 'ap-aging']) {
      const bad = await get(route, ID.bizP, { asOf: '2026-02-31' }, ID.ownerP);
      expect(bad.status, `${route} 2026-02-31`).toBe(400);
      const maxOk = await get(route, ID.bizP, { asOf: '9999-12-31' }, ID.ownerP);
      expect(maxOk.status, `${route} 9999-12-31`).toBe(200);
    }
  });
});
