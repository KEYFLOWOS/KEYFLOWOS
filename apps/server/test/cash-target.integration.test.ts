/**
 * V1-72 (RR-CASH-TARGET) — Owner-set cash runway target (`Business.cashRunwayTargetMonths`):
 * the 'Protect cash runway' money move fires against the business's own configured target
 * instead of a hard-coded 3-month floor, revenue-scoped (D-205, D-100, D-128, D-233, D-234)
 * and suggestion-only.
 *
 * Real Nest HTTP app (`FinanceController`, `FinanceSettingsService`, `MoneyMovesService`,
 * `CashPositionService`, `PrismaService`, `AuthGuard`, `BusinessGuard`, `ModuleScopeGuard`,
 * `GlobalHttpExceptionFilter`) on real PostgreSQL 16.
 *
 * Proves:
 *  1. Business A has ledger cash giving 4.0 months of runway (TTD 4,000 cash, TTD 6,000
 *     expenses over 6 months -> 1,000/month burn). With `cashRunwayTargetMonths === null`
 *     (default 3 months), `GET money-moves` returns no 'Protect cash runway' move.
 *  2. Setting `cashRunwayTargetMonths: 6` via `PATCH settings` persists and returns `6` on
 *     `GET settings`, and `GET money-moves` raises 'Protect cash runway' whose summary names
 *     the configured 6-month target.
 *  3. Bounds validation: values outside 0.5..24 (`0.4`, `24.1`, non-number `{ set: 6 }`) are
 *     rejected with 400 in the field's words; `0.5`, `24`, and `null` (reset to default) succeed.
 *  4. With `cashRunwayTargetMonths: null` and runway < 3 (e.g. Business C with 2.0 months),
 *     'Protect cash runway' fires under the 3-month default exactly as before.
 *  5. Negative controls:
 *     - STAFF without `revenue:write` (`revenue:read` only) gets 403 setting `cashRunwayTargetMonths`,
 *       and nothing is written to the database.
 *     - STAFF without `revenue:read` (`revenue:none`) gets 403 on BOTH `GET settings` and
 *       `GET money-moves` (fail closed; no financial target leaked).
 *     - Tenant isolation: Business B setting a 12-month target never affects Business A.
 *
 * Fixture prefix: `v72n_` (registered in `apps/server/test/helpers/fixture-prefixes.json`).
 */
import 'reflect-metadata';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72n_';

const ID = {
  ownerA: `${P}ownerA`,
  staffReadA: `${P}staffReadA`,
  staffWriteA: `${P}staffWriteA`,
  staffNoneA: `${P}staffNoneA`,
  ownerB: `${P}ownerB`,
  ownerC: `${P}ownerC`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  bizC: `${P}bizC`,
  coaA: `${P}coaA`,
  coaC: `${P}coaC`,
  acctA: `${P}acctA`,
  acctC: `${P}acctC`,
  txnA: `${P}txnA`,
  txnC: `${P}txnC`,
  leA: `${P}leA`,
  leC: `${P}leC`,
  expA: `${P}expA1`,
  expC: `${P}expC1`,
};

const ALL_SCOPES_NONE = {
  crm: 'none',
  bookings: 'none',
  revenue: 'none',
  marketing: 'none',
  automations: 'none',
  storefront: 'none',
  projects: 'none',
  expenses: 'none',
  settings: 'none',
  team: 'none',
};

interface TestRequest extends Request {
  user?: { id: string; email: string; role: string };
}

interface MoneyMoveResponse {
  id: string;
  type: string;
  title: string;
  summary: string;
  currency: string;
}

let app: INestApplication;
let db: typeof import('@keyflow/db').db;

function daysAgo(n: number): Date {
  return new Date(Date.now() - n * 24 * 60 * 60 * 1000);
}

async function cleanup(): Promise<void> {
  for (const sql of [
    `DELETE FROM ledger_entries WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_transactions WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM financial_accounts WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM chart_of_accounts WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM expenses WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)} OR owner_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    await db.$executeRawUnsafe(sql);
  }
}

const getSettings = (businessId: string, actor: string) =>
  request(app.getHttpServer())
    .get(`/finance/businesses/${businessId}/settings`)
    .set('x-test-user', actor);

const patchSettings = (businessId: string, actor: string, body: Record<string, unknown>) =>
  request(app.getHttpServer())
    .patch(`/finance/businesses/${businessId}/settings`)
    .set('x-test-user', actor)
    .send(body);

const getMoneyMoves = (businessId: string, actor: string) =>
  request(app.getHttpServer())
    .get(`/finance/businesses/${businessId}/money-moves`)
    .set('x-test-user', actor);

function runwayMoves(body: unknown): MoneyMoveResponse[] {
  if (!Array.isArray(body)) return [];
  return (body as MoneyMoveResponse[]).filter((m) => m.title === 'Protect cash runway');
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { Test } = await import('@nestjs/testing');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AuthGuard } = await import('../src/core/auth/auth.guard');
  const { BusinessGuard } = await import('../src/core/auth/business.guard');
  const { GlobalHttpExceptionFilter } = await import('../src/core/filters/http-exception.filter');
  const { FinanceController } = await import('../src/modules/finance/finance.controller');
  const { FinanceSettingsService } = await import('../src/modules/finance/finance-settings.service');
  const { MoneyMovesService } = await import('../src/modules/finance/money-moves.service');
  const { CashPositionService } = await import('../src/modules/finance/cash-position.service');

  const unused = await Promise.all([
    import('../src/modules/finance/receivables.service').then((m) => m.ReceivablesService),
    import('../src/modules/finance/ledger-balance.service').then((m) => m.LedgerBalanceService),
    import('../src/modules/finance/finance-overview.service').then((m) => m.FinanceOverviewService),
    import('../src/modules/finance/finance-accounts.service').then((m) => m.FinanceAccountsService),
    import('../src/modules/finance/finance-coa.service').then((m) => m.FinanceCoaService),
    import('../src/modules/finance/finance-tax-rate.service').then((m) => m.FinanceTaxRateService),
    import('../src/modules/finance/bank-import.service').then((m) => m.BankImportService),
    import('../src/modules/finance/statement-source.service').then((m) => m.StatementSourceService),
    import('../src/modules/finance/bank-matching.service').then((m) => m.BankMatchingService),
    import('../src/modules/finance/bank-rule.service').then((m) => m.BankRuleService),
    import('../src/modules/finance/recurring-journal-entry.service').then(
      (m) => m.RecurringJournalEntryService,
    ),
    import('../src/modules/finance/reconciliation.service').then((m) => m.ReconciliationService),
    import('../src/modules/finance/tax-liability.service').then((m) => m.TaxLiabilityService),
    import('../src/modules/finance/finance-intelligence.service').then(
      (m) => m.FinanceIntelligenceService,
    ),
    import('../src/modules/finance/posting.service').then((m) => m.PostingService),
    import('../src/modules/finance/safe-to-spend.service').then((m) => m.SafeToSpendService),
    import('../src/modules/finance/cashflow-forecast.service').then((m) => m.CashflowForecastService),
    import('../src/modules/finance/cash-reserve.service').then((m) => m.CashReserveService),
    import('../src/modules/finance/credit-note.service').then((m) => m.CreditNoteService),
    import('../src/modules/finance/accounting-period.service').then((m) => m.AccountingPeriodService),
    import('../src/modules/finance/bank-connection.service').then((m) => m.BankConnectionService),
    import('../src/modules/finance/exchange-rate.service').then((m) => m.ExchangeRateService),
    import('../src/modules/finance/fixed-asset.service').then((m) => m.FixedAssetService),
    import('../src/modules/finance/accountant-export.service').then(
      (m) => m.AccountantExportService,
    ),
    import('../src/modules/finance/accountant-export-email.service').then(
      (m) => m.AccountantExportEmailService,
    ),
    import('../src/core/object-storage').then((m) => m.ObjectStorageService),
  ]);

  const moduleRef = await Test.createTestingModule({
    controllers: [FinanceController],
    providers: [
      PrismaService,
      AuthGuard,
      BusinessGuard,
      FinanceSettingsService,
      CashPositionService,
      MoneyMovesService,
      ...unused.map((token) => ({ provide: token, useValue: {} })),
    ],
  }).compile();

  app = moduleRef.createNestApplication();
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.use(async (req: TestRequest, _res: Response, next: NextFunction) => {
    const header = req.headers['x-test-user'];
    const id = typeof header === 'string' ? header : undefined;
    if (id && id.startsWith(P)) {
      const user = await db.user.findUnique({
        where: { id },
        select: { id: true, email: true, role: true },
      });
      if (user) req.user = { id: user.id, email: user.email, role: user.role };
    }
    next();
  });
  await app.init();

  await cleanup();

  await db.user.createMany({
    data: [
      { id: ID.ownerA, email: `${P}owner-a@test.local`, name: 'Owner A', role: 'USER' },
      { id: ID.staffReadA, email: `${P}staff-read-a@test.local`, name: 'Staff Read A', role: 'USER' },
      { id: ID.staffWriteA, email: `${P}staff-write-a@test.local`, name: 'Staff Write A', role: 'USER' },
      { id: ID.staffNoneA, email: `${P}staff-none-a@test.local`, name: 'Staff None A', role: 'USER' },
      { id: ID.ownerB, email: `${P}owner-b@test.local`, name: 'Owner B', role: 'USER' },
      { id: ID.ownerC, email: `${P}owner-c@test.local`, name: 'Owner C', role: 'USER' },
    ],
  });

  await db.business.createMany({
    data: [
      { id: ID.bizA, name: 'V72N Biz A', slug: `${P}biz-a`, ownerId: ID.ownerA, currency: 'TTD' },
      { id: ID.bizB, name: 'V72N Biz B', slug: `${P}biz-b`, ownerId: ID.ownerB, currency: 'TTD' },
      { id: ID.bizC, name: 'V72N Biz C', slug: `${P}biz-c`, ownerId: ID.ownerC, currency: 'TTD' },
    ],
  });

  await db.membership.createMany({
    data: [
      { id: `${P}mOwnerA`, userId: ID.ownerA, businessId: ID.bizA, role: 'OWNER' },
      {
        id: `${P}mStaffReadA`,
        userId: ID.staffReadA,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { ...ALL_SCOPES_NONE, revenue: 'read' },
      },
      {
        id: `${P}mStaffWriteA`,
        userId: ID.staffWriteA,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: { ...ALL_SCOPES_NONE, revenue: 'write' },
      },
      {
        id: `${P}mStaffNoneA`,
        userId: ID.staffNoneA,
        businessId: ID.bizA,
        role: 'STAFF',
        permissionScopes: ALL_SCOPES_NONE,
      },
      { id: `${P}mOwnerB`, userId: ID.ownerB, businessId: ID.bizB, role: 'OWNER' },
      { id: `${P}mOwnerC`, userId: ID.ownerC, businessId: ID.bizC, role: 'OWNER' },
    ],
  });

  // Business A: 4.0 months of runway (TTD 4,000 ledger cash / TTD 1,000 monthly burn over 6 months)
  await db.chartOfAccount.create({
    data: {
      id: ID.coaA,
      businessId: ID.bizA,
      code: '1000',
      name: 'Cash',
      type: 'ASSET',
      systemKey: 'CASH',
      isSystem: true,
    },
  });
  await db.financialAccount.create({
    data: {
      id: ID.acctA,
      businessId: ID.bizA,
      chartOfAccountId: ID.coaA,
      name: 'V72N Cash A',
      type: 'CASH',
      currency: 'TTD',
      openingBalance: 4000,
      currentBalance: 4000,
    },
  });
  await db.financialTransaction.create({
    data: {
      id: ID.txnA,
      businessId: ID.bizA,
      type: 'OPENING_BALANCE',
      status: 'POSTED',
      sourceType: 'FinancialAccount',
      sourceId: ID.acctA,
      date: daysAgo(30),
      description: 'V72N Opening Cash A',
      amount: 4000,
      currency: 'TTD',
      postedAt: daysAgo(30),
    },
  });
  await db.ledgerEntry.create({
    data: {
      id: ID.leA,
      businessId: ID.bizA,
      transactionId: ID.txnA,
      accountId: ID.coaA,
      debit: 4000,
      credit: 0,
      currency: 'TTD',
      date: daysAgo(30),
      memo: 'V72N opening cash A',
    },
  });
  await db.expense.create({
    data: {
      id: ID.expA,
      businessId: ID.bizA,
      description: 'V72N 6m burn A',
      amount: 6000,
      currency: 'TTD',
      date: daysAgo(15),
    },
  });

  // Business C: 2.0 months of runway (TTD 2,000 ledger cash / TTD 1,000 monthly burn) for null-target default check
  await db.chartOfAccount.create({
    data: {
      id: ID.coaC,
      businessId: ID.bizC,
      code: '1000',
      name: 'Cash',
      type: 'ASSET',
      systemKey: 'CASH',
      isSystem: true,
    },
  });
  await db.financialAccount.create({
    data: {
      id: ID.acctC,
      businessId: ID.bizC,
      chartOfAccountId: ID.coaC,
      name: 'V72N Cash C',
      type: 'CASH',
      currency: 'TTD',
      openingBalance: 2000,
      currentBalance: 2000,
    },
  });
  await db.financialTransaction.create({
    data: {
      id: ID.txnC,
      businessId: ID.bizC,
      type: 'OPENING_BALANCE',
      status: 'POSTED',
      sourceType: 'FinancialAccount',
      sourceId: ID.acctC,
      date: daysAgo(30),
      description: 'V72N Opening Cash C',
      amount: 2000,
      currency: 'TTD',
      postedAt: daysAgo(30),
    },
  });
  await db.ledgerEntry.create({
    data: {
      id: ID.leC,
      businessId: ID.bizC,
      transactionId: ID.txnC,
      accountId: ID.coaC,
      debit: 2000,
      credit: 0,
      currency: 'TTD',
      date: daysAgo(30),
      memo: 'V72N opening cash C',
    },
  });
  await db.expense.create({
    data: {
      id: ID.expC,
      businessId: ID.bizC,
      description: 'V72N 6m burn C',
      amount: 6000,
      currency: 'TTD',
      date: daysAgo(15),
    },
  });
}, 60_000);

beforeEach(async () => {
  await db.business.updateMany({
    where: { id: { in: [ID.bizA, ID.bizB, ID.bizC] } },
    data: { cashRunwayTargetMonths: null },
  });
});

afterAll(async () => {
  try {
    if (db) await cleanup();
  } finally {
    if (app) await app.close();
  }
}, 60_000);

describe('V1-72 (RR-CASH-TARGET): owner-set cash runway target on FinanceSettings & MoneyMoves', () => {
  it('fires Protect cash runway against a configured 6-month target when 4 months of runway would not fire under default 3', async () => {
    // Baseline (target null -> default 3 months): 4.0 months of runway does NOT fire.
    const baselineSettings = await getSettings(ID.bizA, ID.ownerA);
    expect(baselineSettings.status).toBe(200);
    expect(baselineSettings.body.cashRunwayTargetMonths).toBeNull();

    const baselineMoves = await getMoneyMoves(ID.bizA, ID.ownerA);
    expect(baselineMoves.status).toBe(200);
    expect(runwayMoves(baselineMoves.body)).toEqual([]);

    // Set target to 6 months -> move fires and names the 6-month target.
    const patched = await patchSettings(ID.bizA, ID.ownerA, { cashRunwayTargetMonths: 6 });
    expect(patched.status).toBe(200);
    expect(patched.body.cashRunwayTargetMonths).toBe(6);

    const afterMoves = await getMoneyMoves(ID.bizA, ID.ownerA);
    expect(afterMoves.status).toBe(200);
    const moves = runwayMoves(afterMoves.body);
    expect(moves).toHaveLength(1);
    expect(moves[0].id).toBe(`mm-runway-${ID.bizA}`);
    expect(moves[0].summary).toContain('4.0 months');
    expect(moves[0].summary).toContain('6-month target');

    // Resetting to null restores the 3-month default (4.0 months no longer fires).
    const cleared = await patchSettings(ID.bizA, ID.ownerA, { cashRunwayTargetMonths: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.cashRunwayTargetMonths).toBeNull();

    const clearedMoves = await getMoneyMoves(ID.bizA, ID.ownerA);
    expect(clearedMoves.status).toBe(200);
    expect(runwayMoves(clearedMoves.body)).toEqual([]);
  });

  it('preserves default < 3 behavior when target is null', async () => {
    const res = await getMoneyMoves(ID.bizC, ID.ownerC);
    expect(res.status).toBe(200);
    const moves = runwayMoves(res.body);
    expect(moves).toHaveLength(1);
    expect(moves[0].summary).toBe(
      'Runway is ~2.0 months. Reducing burn or increasing collections is urgent.',
    );
  });

  it('validates cashRunwayTargetMonths bounds (0.5 to 24, finite number, or null)', async () => {
    for (const bad of [0.4, 0, -1, 24.1, '6', { set: 6 }]) {
      const res = await patchSettings(ID.bizA, ID.ownerA, { cashRunwayTargetMonths: bad });
      expect(res.status, `bad value ${JSON.stringify(bad)}`).toBe(400);
      expect(String(res.body?.message ?? '')).toContain('Cash runway target months');
    }

    for (const ok of [0.5, 24]) {
      const res = await patchSettings(ID.bizA, ID.ownerA, { cashRunwayTargetMonths: ok });
      expect(res.status, `valid value ${ok}`).toBe(200);
      expect(res.body.cashRunwayTargetMonths).toBe(ok);
    }
  });

  it('enforces revenue:write for changes, revenue:read for reads, and isolates tenants (negative controls)', async () => {
    // STAFF with revenue:read only -> 403 setting target, nothing written.
    const staffReadPatch = await patchSettings(ID.bizA, ID.staffReadA, {
      cashRunwayTargetMonths: 6,
    });
    expect(staffReadPatch.status).toBe(403);
    const storedAfterRefusal = await db.business.findUnique({
      where: { id: ID.bizA },
      select: { cashRunwayTargetMonths: true },
    });
    expect(storedAfterRefusal?.cashRunwayTargetMonths).toBeNull();

    // STAFF with revenue:write -> allowed under D-205.
    const staffWritePatch = await patchSettings(ID.bizA, ID.staffWriteA, {
      cashRunwayTargetMonths: 5,
    });
    expect(staffWritePatch.status).toBe(200);
    expect(staffWritePatch.body.cashRunwayTargetMonths).toBe(5);

    // STAFF without revenue:read -> 403 on BOTH GET settings and GET money-moves (no leak).
    const noReadSettings = await getSettings(ID.bizA, ID.staffNoneA);
    expect(noReadSettings.status).toBe(403);
    expect(noReadSettings.body).not.toHaveProperty('cashRunwayTargetMonths');

    const noReadMoves = await getMoneyMoves(ID.bizA, ID.staffNoneA);
    expect(noReadMoves.status).toBe(403);

    // Tenant isolation: Business B setting 12 never affects Business A.
    await patchSettings(ID.bizA, ID.ownerA, { cashRunwayTargetMonths: null });
    const bizBPatch = await patchSettings(ID.bizB, ID.ownerB, { cashRunwayTargetMonths: 12 });
    expect(bizBPatch.status).toBe(200);

    const bizASettings = await getSettings(ID.bizA, ID.ownerA);
    expect(bizASettings.status).toBe(200);
    expect(bizASettings.body.cashRunwayTargetMonths).toBeNull();

    const bizAMoves = await getMoneyMoves(ID.bizA, ID.ownerA);
    expect(bizAMoves.status).toBe(200);
    expect(runwayMoves(bizAMoves.body)).toEqual([]);
  });
});
