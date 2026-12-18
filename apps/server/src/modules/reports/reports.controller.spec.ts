import { BadRequestException } from '@nestjs/common';
import { describe, it, expect, vi } from 'vitest';
import { ReportsController, parseInclusiveEndDate } from './reports.controller';
import type { ReportsService } from './reports.service';
import type { LedgerReportingService } from './ledger-reporting.service';

describe('ReportsController inclusive end-date parsing (journey H1 evening AST / post-midnight UTC fix)', () => {
  it('expands date-only YYYY-MM-DD end bounds to 23:59:59.999Z so same-day post-midnight UTC entries are included', () => {
    const end = parseInclusiveEndDate('2026-12-18');
    expect(end.toISOString()).toBe('2026-12-18T23:59:59.999Z');

    // A payment posted at 20:53 AST (00:53 UTC on 2026-12-18) must fall within the bound.
    const paymentAt = new Date('2026-12-18T00:53:00.000Z');
    expect(paymentAt.getTime()).toBeLessThanOrEqual(end.getTime());
  });

  it('preserves explicit ISO timestamps unchanged', () => {
    const end = parseInclusiveEndDate('2026-12-18T12:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-18T12:30:00.000Z');
  });

  it('passes inclusive end-of-day to LedgerReportingService.getPnl for date-only ?to=YYYY-MM-DD', async () => {
    const getPnl = vi.fn().mockResolvedValue({ netProfit: 100 });
    const controller = new ReportsController(
      {} as unknown as ReportsService,
      { getPnl } as unknown as LedgerReportingService,
    );

    await controller.pnl('biz_1', undefined, undefined, '2026-12-01', '2026-12-18');

    expect(getPnl).toHaveBeenCalledTimes(1);
    const [, from, to] = getPnl.mock.calls[0] as [string, Date, Date];
    expect(from.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-18T23:59:59.999Z');
  });

  it('passes inclusive end-of-day to balanceSheet, arAging, and apAging for date-only asOf', async () => {
    const getBalanceSheet = vi.fn().mockResolvedValue({});
    const getArAging = vi.fn().mockResolvedValue({});
    const getApAging = vi.fn().mockResolvedValue({});
    const controller = new ReportsController(
      {} as unknown as ReportsService,
      { getBalanceSheet, getArAging, getApAging } as unknown as LedgerReportingService,
    );

    await controller.balanceSheet('biz_1', '2026-12-18');
    await controller.arAging('biz_1', '2026-12-18');
    await controller.apAging('biz_1', '2026-12-18');

    expect((getBalanceSheet.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T23:59:59.999Z');
    expect((getArAging.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T23:59:59.999Z');
    expect((getApAging.mock.calls[0] as [string, Date])[1].toISOString()).toBe('2026-12-18T23:59:59.999Z');
  });

  it('rejects invalid end/asOf dates with BadRequestException', async () => {
    const controller = new ReportsController(
      {} as unknown as ReportsService,
      {} as unknown as LedgerReportingService,
    );

    await expect(controller.pnl('biz_1', undefined, undefined, '2026-12-01', 'not-a-date')).rejects.toThrow(
      BadRequestException,
    );
    await expect(controller.balanceSheet('biz_1', 'not-a-date')).rejects.toThrow(BadRequestException);
    await expect(controller.arAging('biz_1', 'not-a-date')).rejects.toThrow(BadRequestException);
    await expect(controller.apAging('biz_1', 'not-a-date')).rejects.toThrow(BadRequestException);
  });
});
