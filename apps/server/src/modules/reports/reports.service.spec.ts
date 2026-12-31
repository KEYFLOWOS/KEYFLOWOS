import { describe, it, expect, vi } from 'vitest';
import { ReportsService } from './reports.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../core/ports/ai-usage.port';
import type { LedgerReportingService } from './ledger-reporting.service';

describe('ReportsService (Audit Finding 5 — zero silent 1,000-row truncation)', () => {
  it('uses DB groupBy/aggregate for invoices & expenses and cursor-paginates >1,000 bookings accurately', async () => {
    // Generate 1,250 bookings across 3 cursor pages (500 + 500 + 250)
    const allBookings = Array.from({ length: 1250 }, (_, i) => ({
      id: `bk_${String(i).padStart(4, '0')}`,
      status: i < 1000 ? 'COMPLETED' : i < 1150 ? 'CONFIRMED' : 'CANCELLED',
      startTime: new Date('2026-12-10T10:00:00.000Z'),
    }));

    const bookingFindMany = vi.fn(async (args: { cursor?: { id: string }; skip?: number; take?: number }) => {
      const startIdx = args.cursor
        ? allBookings.findIndex((b) => b.id === args.cursor!.id) + (args.skip ?? 0)
        : 0;
      return allBookings.slice(startIdx, startIdx + (args.take ?? 500));
    });

    const invoiceGroupBy = vi.fn(async (args: { by: string[] }) => {
      if (args.by[0] === 'status') {
        return [
          { status: 'PAID', _count: 1450, _sum: { total: 145000.5 } },
          { status: 'SENT', _count: 200, _sum: { total: 20000 } },
        ];
      }
      if (args.by[0] === 'contactId') {
        return [{ contactId: 'c_1', _sum: { total: 90000.25 } }];
      }
      return [];
    });

    const invoiceFindMany = vi.fn(async () => []);
    const expenseFindMany = vi.fn(async () => []);

    const prismaClient = {
      business: {
        findUnique: vi.fn(async () => ({
          name: 'Scale Co',
          industry: 'Services',
          archetype: null,
          revenueModel: null,
          currency: 'TTD',
          tagline: null,
          accountingBasis: 'ACCRUAL',
        })),
      },
      invoice: {
        findMany: invoiceFindMany,
        groupBy: invoiceGroupBy,
        aggregate: vi.fn(async () => ({ _sum: { total: 145000.5 }, _count: 1450 })),
      },
      expense: {
        findMany: expenseFindMany,
        aggregate: vi.fn(async () => ({ _sum: { amount: 42000.75 }, _count: 1320 })),
        groupBy: vi.fn(async (args: { by: string[] }) => {
          if (args.by[0] === 'vendor') {
            return [{ vendor: 'Big Supplier', _sum: { amount: 25000.5 } }];
          }
          return [{ categoryId: 'cat_1', _sum: { amount: 42000.75 }, _count: 1320 }];
        }),
      },
      expenseCategory: {
        findMany: vi.fn(async () => [{ id: 'cat_1', name: 'Operations' }]),
      },
      contact: {
        count: vi.fn(async () => 500),
        groupBy: vi.fn(async () => [{ status: 'ACTIVE', _count: 500 }]),
        findMany: vi.fn(async () => [
          { id: 'c_1', firstName: 'Jane', lastName: 'Doe', displayName: 'Jane Doe' },
        ]),
      },
      booking: {
        findMany: bookingFindMany,
      },
      product: {
        count: vi.fn(async () => 25),
      },
      payment: {
        findMany: vi.fn(async () => []),
      },
      creditNote: {
        findMany: vi.fn(async () => []),
      },
    };

    const ledger = {
      getPnl: vi.fn(async () => {
        throw new Error('Ledger empty — test fallback path');
      }),
    } as unknown as LedgerReportingService;

    const aiUsage = {
      callAi: vi.fn(async () => ({ content: 'Executive summary' })),
    } as unknown as AiUsagePort;

    const svc = new ReportsService({ client: prismaClient } as unknown as PrismaService, aiUsage, ledger);
    const report = await svc.generateReport('biz_scale', 'executive', '2026-12-01', '2026-12-31', false);

    // 1. All 1,250 bookings counted via 3 cursor pages (never truncated at 1,000)
    expect(bookingFindMany).toHaveBeenCalledTimes(3);
    expect(report.metrics.bookings.total).toBe(1250);
    expect(report.metrics.bookings.completed).toBe(1000);
    expect(report.metrics.bookings.confirmed).toBe(150);
    expect(report.metrics.bookings.cancelled).toBe(100);
    expect(report.metrics.bookings.completionRate).toBe(80);

    // 2. Invoice breakdowns & top clients use DB groupBy (never capped findMany)
    expect(report.metrics.revenue.byStatus.PAID).toEqual({ count: 1450, total: 145000.5 });
    expect(report.metrics.revenue.topClients).toEqual([{ name: 'Jane Doe', total: 90000.25 }]);

    // 3. Expense fallback totals, counts, and top vendors use DB aggregate/groupBy (>1,000 expenses exact)
    expect(expenseFindMany).not.toHaveBeenCalled();
    expect(report.metrics.expenses.count).toBe(1320);
    expect(report.metrics.expenses.total).toBe(42000.75);
    expect(report.metrics.expenses.topVendors).toEqual([{ vendor: 'Big Supplier', total: 25000.5 }]);

    // 4. Wave 3B (D-13 single-currency conservation): every DB aggregate/groupBy scopes strictly to business currency
    expect(invoiceGroupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ currency: 'TTD' }) }),
    );
    expect(prismaClient.invoice.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ currency: 'TTD' }) }),
    );
    expect(prismaClient.expense.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ currency: 'TTD' }) }),
    );
    expect(prismaClient.expense.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ currency: 'TTD' }) }),
    );
  });
});
