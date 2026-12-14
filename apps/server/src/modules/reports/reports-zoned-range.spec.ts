import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { LedgerReportingService } from './ledger-reporting.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import { ModuleScopeGuard } from '../../core/auth/module-scope.guard';
import { PlanLimitGuard } from '../subscriptions/plan-limit.guard';

const BIZ_POS = 'biz_pos_tt';
const BIZ_KOL = 'biz_kol_in';
const BIZ_NYC = 'biz_nyc_us';
const BIZ_NULL_TZ = 'biz_null_tz';

const TIMEZONES: Record<string, string | null> = {
  [BIZ_POS]: 'America/Port_of_Spain',
  [BIZ_KOL]: 'Asia/Kolkata',
  [BIZ_NYC]: 'America/New_York',
  [BIZ_NULL_TZ]: null,
};

async function createHarness() {
  const getPnl = vi.fn(async (_biz: string, from: Date, to: Date, basis: string) => ({
    basis,
    currency: 'TTD',
    period: { from: from.toISOString(), to: to.toISOString() },
    revenue: { total: 500, accounts: [] },
    discounts: { total: 0, accounts: [] },
    cogs: { total: 0, accounts: [] },
    grossProfit: 500,
    operatingExpenses: { total: 150, accounts: [] },
    netProfit: 350,
  }));
  const getCashflow = vi.fn(async (_biz: string, from: Date, to: Date, basis: string) => ({
    basis,
    currency: 'TTD',
    period: { from: from.toISOString(), to: to.toISOString() },
    cashIn: 500,
    cashOut: 150,
    netMovement: 350,
    byAccount: [],
    accrualAdjustments: {
      netIncome: 0,
      arChange: 0,
      apChange: 0,
      taxPayableChange: 0,
      cashFromOperations: 350,
    },
    upcomingReceivables: { total: 0, count: 0 },
    upcomingPayables: { total: 0, count: 0 },
  }));
  const getTaxSummary = vi.fn(async (_biz: string, from: Date, to: Date) => ({
    currency: 'TTD',
    period: { from: from.toISOString(), to: to.toISOString() },
    taxableSales: 0,
    taxCollected: 0,
    taxPaidOnPurchases: 0,
    estimatedDue: 0,
    invoiceTaxes: { taxAmount: 0, subtotal: 0, ledgerToInvoiceDelta: 0 },
    liabilities: [],
  }));
  const getRevenueBy = vi.fn(async () => []);
  const getExpenseBy = vi.fn(async () => []);
  const findBusiness = vi.fn(async ({ where }: { where: { id: string } }) =>
    where.id in TIMEZONES ? { timezone: TIMEZONES[where.id] } : null,
  );

  const moduleRef = await Test.createTestingModule({
    controllers: [ReportsController],
    providers: [
      { provide: ReportsService, useValue: {} },
      {
        provide: LedgerReportingService,
        useValue: { getPnl, getCashflow, getTaxSummary, getRevenueBy, getExpenseBy },
      },
      {
        provide: PrismaService,
        useValue: { client: { business: { findUnique: findBusiness } } },
      },
    ],
  })
    .overrideGuard(AuthGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(BusinessGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(ModuleScopeGuard)
    .useValue({ canActivate: () => true })
    .overrideGuard(PlanLimitGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const controller = moduleRef.get(ReportsController);
  return {
    controller,
    getPnl,
    getCashflow,
    getTaxSummary,
    getRevenueBy,
    getExpenseBy,
    findBusiness,
    close: () => moduleRef.close(),
  };
}

function makeMockRes() {
  const headers: Record<string, string> = {};
  let body: unknown;
  const res = {
    setHeader: vi.fn((name: string, value: string) => {
      headers[name.toLowerCase()] = value;
    }),
    send: vi.fn((payload: unknown) => {
      body = payload;
      return res;
    }),
    end: vi.fn((payload: unknown) => {
      body = payload;
      return res;
    }),
  } as unknown as Response;
  return { res, headers, getBody: () => body };
}

describe('ReportsController — V1-FU-REPORTS-ZONED-RANGE-SERVER (H1 zoned date-only ranges)', () => {
  it('[RZR-U01] date-only from/to uses business timezone (America/Port_of_Spain, UTC-4) with endOfZonedDay - 1ms', async () => {
    const h = await createHarness();
    try {
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04');
      expect(h.getPnl).toHaveBeenCalledTimes(1);
      const [, from, to] = h.getPnl.mock.calls[0];
      expect(from.toISOString()).toBe('2026-12-01T04:00:00.000Z');
      expect(to.toISOString()).toBe('2026-12-05T03:59:59.999Z');
    } finally {
      await h.close();
    }
  });

  it('[RZR-U02] adjacent date-only ranges partition cleanly with 1ms gap and zero overlap', async () => {
    const h = await createHarness();
    try {
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-11-01', '2026-11-30');
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04');
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-12-05', '2026-12-05');

      const novTo = h.getPnl.mock.calls[0][2] as Date;
      const dec1From = h.getPnl.mock.calls[1][1] as Date;
      const dec4To = h.getPnl.mock.calls[1][2] as Date;
      const dec5From = h.getPnl.mock.calls[2][1] as Date;

      expect(dec1From.getTime() - novTo.getTime()).toBe(1);
      expect(dec5From.getTime() - dec4To.getTime()).toBe(1);
    } finally {
      await h.close();
    }
  });

  it('[RZR-U03] positive-offset timezone (Asia/Kolkata, UTC+5:30) and DST spring-forward day (America/New_York) compute exact zoned bounds', async () => {
    const h = await createHarness();
    try {
      await h.controller.pnl(BIZ_KOL, undefined, undefined, '2026-12-04', '2026-12-04');
      expect((h.getPnl.mock.calls[0][1] as Date).toISOString()).toBe('2026-12-03T18:30:00.000Z');
      expect((h.getPnl.mock.calls[0][2] as Date).toISOString()).toBe('2026-12-04T18:29:59.999Z');

      // 2026-03-08 in America/New_York is a 23-hour DST spring-forward day (EST -05:00 -> EDT -04:00)
      await h.controller.pnl(BIZ_NYC, undefined, undefined, '2026-03-08', '2026-03-08');
      expect((h.getPnl.mock.calls[1][1] as Date).toISOString()).toBe('2026-03-08T05:00:00.000Z');
      expect((h.getPnl.mock.calls[1][2] as Date).toISOString()).toBe('2026-03-09T03:59:59.999Z');

      // Null timezone falls back to DEFAULT_BUSINESS_TIMEZONE (America/Port_of_Spain, UTC-4)
      await h.controller.pnl(BIZ_NULL_TZ, undefined, undefined, '2026-12-01', '2026-12-01');
      expect((h.getPnl.mock.calls[2][1] as Date).toISOString()).toBe('2026-12-01T04:00:00.000Z');
      expect((h.getPnl.mock.calls[2][2] as Date).toISOString()).toBe('2026-12-02T03:59:59.999Z');
    } finally {
      await h.close();
    }
  });

  it('[RZR-U04] all five range handlers (pnl, cashflow, tax-summary, revenue-by, expense-by) and startDate/endDate aliases use zoned bounds', async () => {
    const h = await createHarness();
    try {
      await h.controller.pnl(BIZ_POS, '2026-12-01', '2026-12-04');
      await h.controller.cashflow(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', 'cash');
      await h.controller.taxSummary(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04');
      await h.controller.revenueBy(BIZ_POS, 'customer', undefined, undefined, '2026-12-01', '2026-12-04');
      await h.controller.expenseBy(BIZ_POS, 'category', '2026-12-01', '2026-12-04');

      const pairs: Array<[Date, Date]> = [
        [h.getPnl.mock.calls[0][1], h.getPnl.mock.calls[0][2]],
        [h.getCashflow.mock.calls[0][1], h.getCashflow.mock.calls[0][2]],
        [h.getTaxSummary.mock.calls[0][1], h.getTaxSummary.mock.calls[0][2]],
        [h.getRevenueBy.mock.calls[0][2], h.getRevenueBy.mock.calls[0][3]],
        [h.getExpenseBy.mock.calls[0][2], h.getExpenseBy.mock.calls[0][3]],
      ];

      for (const [from, to] of pairs) {
        expect(from.toISOString()).toBe('2026-12-01T04:00:00.000Z');
        expect(to.toISOString()).toBe('2026-12-05T03:59:59.999Z');
      }
    } finally {
      await h.close();
    }
  });

  it('[RZR-U05] full ISO timestamps keep their exact instant and do not query business timezone', async () => {
    const h = await createHarness();
    try {
      await h.controller.pnl(
        BIZ_POS,
        undefined,
        undefined,
        '2026-12-01T00:00:00.000Z',
        '2026-12-05T00:00:00.000Z',
      );
      const [, from, to] = h.getPnl.mock.calls[0];
      expect(from.toISOString()).toBe('2026-12-01T00:00:00.000Z');
      expect(to.toISOString()).toBe('2026-12-05T00:00:00.000Z');
      expect(h.findBusiness).not.toHaveBeenCalled();
    } finally {
      await h.close();
    }
  });

  it('[RZR-U06] impossible calendar dates and non-date strings throw 400 BadRequestException without querying ledger', async () => {
    const h = await createHarness();
    try {
      await expect(
        h.controller.pnl(BIZ_POS, undefined, undefined, '2026-12-01', '2026-02-31'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.pnl(BIZ_POS, undefined, undefined, '2026-02-31', '2026-12-04'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.pnl(BIZ_POS, '2026-02-30', undefined),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.cashflow(BIZ_POS, undefined, undefined, '2026-12-01', '2026-02-31'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.taxSummary(BIZ_POS, undefined, undefined, '2026-12-01', '2026-02-31'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.revenueBy(BIZ_POS, 'customer', undefined, undefined, '2026-12-01', '2026-02-31'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.expenseBy(BIZ_POS, 'category', undefined, undefined, '2026-12-01', '2026-02-31'),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.pnl(BIZ_POS, undefined, undefined, 'yesterday', undefined),
      ).rejects.toThrow(BadRequestException);
      await expect(
        h.controller.pnl(BIZ_POS, undefined, undefined, ['2026-12-01'] as unknown as string, undefined),
      ).rejects.toThrow(BadRequestException);

      expect(h.getPnl).not.toHaveBeenCalled();
      expect(h.getCashflow).not.toHaveBeenCalled();
      expect(h.getTaxSummary).not.toHaveBeenCalled();
      expect(h.findBusiness).not.toHaveBeenCalled();
    } finally {
      await h.close();
    }
  });

  it('[RZR-U07] to=9999-12-31 clamps cleanly to MAX_INSTANT_MS (9999-12-31T23:59:59.999Z)', async () => {
    const h = await createHarness();
    try {
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-11-01', '9999-12-31');
      const [, from, to] = h.getPnl.mock.calls[0];
      expect(from.toISOString()).toBe('2026-11-01T04:00:00.000Z');
      expect(to.toISOString()).toBe('9999-12-31T23:59:59.999Z');
    } finally {
      await h.close();
    }
  });

  it('[RZR-U08] CSV and PDF filenames use the requested calendar days rather than UTC-shifted end dates', async () => {
    const h = await createHarness();
    try {
      const pnlCsv = makeMockRes();
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', undefined, 'csv', pnlCsv.res);
      expect(pnlCsv.headers['content-disposition']).toBe('attachment; filename="pnl-2026-12-01_2026-12-04.csv"');

      const pnlPdf = makeMockRes();
      await h.controller.pnl(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', undefined, 'pdf', pnlPdf.res);
      expect(pnlPdf.headers['content-disposition']).toBe('inline; filename="pnl-2026-12-01_2026-12-04.pdf"');

      const cfCsv = makeMockRes();
      await h.controller.cashflow(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', 'cash', 'csv', cfCsv.res);
      expect(cfCsv.headers['content-disposition']).toBe('attachment; filename="cashflow-2026-12-01_2026-12-04.csv"');

      const cfPdf = makeMockRes();
      await h.controller.cashflow(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', 'cash', 'pdf', cfPdf.res);
      expect(cfPdf.headers['content-disposition']).toBe('inline; filename="cashflow-2026-12-01_2026-12-04.pdf"');

      const taxCsv = makeMockRes();
      await h.controller.taxSummary(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', 'csv', taxCsv.res);
      expect(taxCsv.headers['content-disposition']).toBe('attachment; filename="tax-2026-12-01_2026-12-04.csv"');

      const taxPdf = makeMockRes();
      await h.controller.taxSummary(BIZ_POS, undefined, undefined, '2026-12-01', '2026-12-04', 'pdf', taxPdf.res);
      expect(taxPdf.headers['content-disposition']).toBe('inline; filename="tax-2026-12-01_2026-12-04.pdf"');
    } finally {
      await h.close();
    }
  });
});
