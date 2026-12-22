import { BadRequestException } from '@nestjs/common';
import type { Response } from 'express';
import { describe, it, expect, vi } from 'vitest';
import { ReportsController, parseInclusiveEndDate, parseZonedRange } from './reports.controller';
import type { ReportsService } from './reports.service';
import type { LedgerReportingService } from './ledger-reporting.service';
import type { PrismaService } from '../../core/prisma/prisma.service';

function mockPrismaWithTimezone(timezone: string | null): PrismaService {
  return {
    client: {
      business: {
        findUnique: vi.fn().mockResolvedValue(timezone === null ? null : { timezone }),
      },
    },
  } as unknown as PrismaService;
}

describe('ReportsController zoned date-only range parsing (V1-FU-REPORTS-ZONED-RANGE-SERVER, BUG-029)', () => {
  it('resolves date-only bounds in America/Port_of_Spain (UTC-4) with zero overlap across adjacent days', () => {
    const r = parseZonedRange('2026-12-01', '2026-12-04', 'America/Port_of_Spain');
    expect(r.from.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-12-05T03:59:59.999Z');
    expect(r.fromLabel).toBe('2026-12-01');
    expect(r.toLabel).toBe('2026-12-04');

    // A payment posted at 20:12 AST (00:12 UTC on Dec 5) falls inside local Dec 4.
    const dec4EveningPayment = new Date('2026-12-05T00:12:00.000Z');
    expect(dec4EveningPayment.getTime()).toBeGreaterThanOrEqual(r.from.getTime());
    expect(dec4EveningPayment.getTime()).toBeLessThanOrEqual(r.to.getTime());

    // Adjacent Dec 5 starts at exact next millisecond (zero overlap).
    const dec5 = parseZonedRange('2026-12-05', '2026-12-05', 'America/Port_of_Spain');
    expect(dec5.from.getTime()).toBe(r.to.getTime() + 1);
  });

  it('resolves date-only bounds in positive-offset zones (Asia/Kolkata, UTC+5:30)', () => {
    const dec4 = parseZonedRange('2026-12-04', '2026-12-04', 'Asia/Kolkata');
    expect(dec4.from.toISOString()).toBe('2026-12-03T18:30:00.000Z');
    expect(dec4.to.toISOString()).toBe('2026-12-04T18:29:59.999Z');
    expect(dec4.fromLabel).toBe('2026-12-04');
    expect(dec4.toLabel).toBe('2026-12-04');
  });

  it('preserves explicit ISO timestamps unchanged', () => {
    const r = parseZonedRange('2026-12-01T00:00:00.000Z', '2026-12-05T00:00:00.000Z', 'America/Port_of_Spain');
    expect(r.from.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(r.to.toISOString()).toBe('2026-12-05T00:00:00.000Z');

    const end = parseInclusiveEndDate('2026-12-18T12:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-18T12:30:00.000Z');
  });

  it('clamps to=9999-12-31 to PostgreSQL MAX_INSTANT_MS without overflow', () => {
    const r = parseZonedRange('2026-11-01', '9999-12-31', 'America/Port_of_Spain');
    expect(r.to.toISOString()).toBe('9999-12-31T23:59:59.999Z');
    expect(r.toLabel).toBe('9999-12-31');
  });

  it('passes business-zone bounds to LedgerReportingService.getPnl and uses requested days for CSV filenames', async () => {
    const getPnl = vi.fn().mockResolvedValue({
      basis: 'accrual',
      currency: 'TTD',
      period: { from: '2026-12-01T04:00:00.000Z', to: '2026-12-05T03:59:59.999Z' },
      revenue: { total: 500, accounts: [] },
      discounts: { total: 0, accounts: [] },
      cogs: { total: 0, accounts: [] },
      grossProfit: 500,
      operatingExpenses: { total: 150, accounts: [] },
      netProfit: 350,
    });
    const controller = new ReportsController(
      {} as unknown as ReportsService,
      { getPnl } as unknown as LedgerReportingService,
      mockPrismaWithTimezone('America/Port_of_Spain'),
    );

    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: vi.fn((k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      }),
      send: vi.fn((body: unknown) => body),
    } as unknown as Response;

    await controller.pnl('biz_1', undefined, undefined, '2026-12-01', '2026-12-04', 'accrual', 'csv', mockRes);

    expect(getPnl).toHaveBeenCalledTimes(1);
    const [, from, to] = getPnl.mock.calls[0] as [string, Date, Date];
    expect(from.toISOString()).toBe('2026-12-01T04:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-05T03:59:59.999Z');
    // Filename must use the requested calendar days, not the UTC-shifted 2026-12-05 date.
    expect(headers['content-disposition']).toContain('pnl-2026-12-01_2026-12-04.csv');
  });

  it('uses each business timezone on cashflow, taxSummary, revenueBy and expenseBy', async () => {
    const getCashflow = vi.fn().mockResolvedValue({});
    const getTaxSummary = vi.fn().mockResolvedValue({});
    const getRevenueBy = vi.fn().mockResolvedValue([]);
    const getExpenseBy = vi.fn().mockResolvedValue([]);
    const controller = new ReportsController(
      {} as unknown as ReportsService,
      { getCashflow, getTaxSummary, getRevenueBy, getExpenseBy } as unknown as LedgerReportingService,
      mockPrismaWithTimezone('Asia/Kolkata'),
    );

    await controller.cashflow('biz_k', undefined, undefined, '2026-12-04', '2026-12-04');
    await controller.taxSummary('biz_k', undefined, undefined, '2026-12-04', '2026-12-04');
    await controller.revenueBy('biz_k', 'customer', undefined, undefined, '2026-12-04', '2026-12-04');
    await controller.expenseBy('biz_k', 'category', undefined, undefined, '2026-12-04', '2026-12-04');

    for (const call of [
      getCashflow.mock.calls[0] as [string, Date, Date],
      getTaxSummary.mock.calls[0] as [string, Date, Date],
    ]) {
      expect(call[1].toISOString()).toBe('2026-12-03T18:30:00.000Z');
      expect(call[2].toISOString()).toBe('2026-12-04T18:29:59.999Z');
    }
    for (const call of [
      getRevenueBy.mock.calls[0] as [string, string, Date, Date],
      getExpenseBy.mock.calls[0] as [string, string, Date, Date],
    ]) {
      expect(call[2].toISOString()).toBe('2026-12-03T18:30:00.000Z');
      expect(call[3].toISOString()).toBe('2026-12-04T18:29:59.999Z');
    }
  });

  it('passes business-zone end-of-day to balanceSheet, arAging, and apAging for date-only asOf (FU-REPORTS-ASOF-ZONED)', async () => {
    const getBalanceSheet = vi.fn().mockResolvedValue({
      asOf: '2026-12-19T03:59:59.999Z',
      currency: 'TTD',
      assets: { total: 0, lines: [] },
      liabilities: { total: 0, lines: [] },
      equity: { total: 0, lines: [] },
      totalLiabilitiesAndEquity: 0,
      balanced: true,
    });
    const getArAging = vi.fn().mockResolvedValue({ asOf: '2026-12-19T03:59:59.999Z', currency: 'TTD', buckets: {}, items: [] });
    const getApAging = vi.fn().mockResolvedValue({ asOf: '2026-12-19T03:59:59.999Z', currency: 'TTD', buckets: {}, items: [] });
    const ttController = new ReportsController(
      {} as unknown as ReportsService,
      { getBalanceSheet, getArAging, getApAging } as unknown as LedgerReportingService,
      mockPrismaWithTimezone('America/Port_of_Spain'),
    );

    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: vi.fn((k: string, v: string) => {
        headers[k.toLowerCase()] = v;
      }),
      send: vi.fn((body: unknown) => body),
    } as unknown as Response;

    await ttController.balanceSheet('biz_1', '2026-12-18', undefined, 'csv', mockRes);
    await ttController.arAging('biz_1', '2026-12-18');
    await ttController.apAging('biz_1', undefined, '2026-12-18');

    expect((getBalanceSheet.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-19T03:59:59.999Z');
    expect((getArAging.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-19T03:59:59.999Z');
    expect((getApAging.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-19T03:59:59.999Z');
    // CSV filename must preserve the requested local day, not shift to UTC next day (2026-12-19).
    expect(headers['content-disposition']).toContain('balance-sheet-2026-12-18.csv');

    // Positive-offset timezone (Asia/Kolkata, UTC+5:30) ends at 18:29:59.999Z.
    getBalanceSheet.mockClear();
    getArAging.mockClear();
    getApAging.mockClear();
    const inController = new ReportsController(
      {} as unknown as ReportsService,
      { getBalanceSheet, getArAging, getApAging } as unknown as LedgerReportingService,
      mockPrismaWithTimezone('Asia/Kolkata'),
    );
    await inController.balanceSheet('biz_in', '2026-12-18');
    await inController.arAging('biz_in', '2026-12-18');
    await inController.apAging('biz_in', '2026-12-18');

    expect((getBalanceSheet.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T18:29:59.999Z');
    expect((getArAging.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T18:29:59.999Z');
    expect((getApAging.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T18:29:59.999Z');

    // Explicit ISO timestamp stays unchanged, and 9999-12-31 clamps cleanly.
    getBalanceSheet.mockClear();
    await ttController.balanceSheet('biz_1', '2026-12-18T12:30:00.000Z');
    expect((getBalanceSheet.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T12:30:00.000Z');
    getBalanceSheet.mockClear();
    await ttController.balanceSheet('biz_1', '9999-12-31');
    expect((getBalanceSheet.mock.calls[0] as [string, Date])[1].toISOString()).toBe('9999-12-31T23:59:59.999Z');
  });

  it('rejects impossible calendar dates (2026-02-31, 2026-02-30) and non-dates with BadRequestException', async () => {
    const controller = new ReportsController(
      {} as unknown as ReportsService,
      {} as unknown as LedgerReportingService,
      mockPrismaWithTimezone('America/Port_of_Spain'),
    );

    await expect(controller.pnl('biz_1', undefined, undefined, '2026-12-01', '2026-02-31')).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.pnl('biz_1', undefined, undefined, '2026-02-31', '2026-12-04')).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.pnl('biz_1', '2026-02-30')).rejects.toThrow(BadRequestException);
    await expect(controller.cashflow('biz_1', undefined, undefined, '2026-12-01', '2026-02-31')).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.taxSummary('biz_1', undefined, undefined, '2026-12-01', '2026-02-31')).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.pnl('biz_1', undefined, undefined, 'yesterday')).rejects.toThrow(BadRequestException);
    await expect(controller.balanceSheet('biz_1', '2026-02-31')).rejects.toThrow(BadRequestException);
    await expect(controller.arAging('biz_1', '2026-02-30')).rejects.toThrow(BadRequestException);
    await expect(controller.apAging('biz_1', '2026-02-31')).rejects.toThrow(BadRequestException);
    await expect(controller.balanceSheet('biz_1', 'not-a-date')).rejects.toThrow(BadRequestException);
    await expect(controller.arAging('biz_1', 'not-a-date')).rejects.toThrow(BadRequestException);
    await expect(controller.apAging('biz_1', 'not-a-date')).rejects.toThrow(BadRequestException);
  });
});
