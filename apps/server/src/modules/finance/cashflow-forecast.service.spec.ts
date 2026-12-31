import { describe, expect, it, vi } from 'vitest';
import { CashflowForecastService } from './cashflow-forecast.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { CashPositionService } from './cash-position.service';

interface MockInvoice {
  id: string;
  total: number;
  currency?: string | null;
  dueDate: Date | null;
  status: string;
}

interface MockRecurringExpense {
  amount: number;
  currency?: string | null;
  nextRunDate: Date;
  vendor: string | null;
  description: string | null;
}

interface MockTaxLiability {
  amountDue: number;
  periodEnd: Date;
  type: string;
}

function makeHarness(opts: {
  currency?: string;
  openingCash?: number;
  invoices?: MockInvoice[];
  recurringExpenses?: MockRecurringExpense[];
  taxLiabilities?: MockTaxLiability[];
}) {
  const currency = opts.currency ?? 'TTD';
  const openingCash = opts.openingCash ?? 1_000;
  const invoices = opts.invoices ?? [];
  const recurringExpenses = opts.recurringExpenses ?? [];
  const taxLiabilities = opts.taxLiabilities ?? [];

  const invoiceFindMany = vi.fn(
    async (args: { where?: { dueDate?: { gte?: Date; lte?: Date }; OR?: Array<{ dueDate?: { lte?: Date }; status?: string }> } }) => {
      const w = args?.where ?? {};
      return invoices.filter((inv) => {
        if (w.dueDate) {
          if (!inv.dueDate) return false;
          if (w.dueDate.gte && inv.dueDate.getTime() < w.dueDate.gte.getTime()) return false;
          if (w.dueDate.lte && inv.dueDate.getTime() > w.dueDate.lte.getTime()) return false;
          return true;
        }
        if (w.OR) {
          return w.OR.some((branch) => {
            if (branch.status && inv.status === branch.status) return true;
            if (branch.dueDate?.lte && inv.dueDate && inv.dueDate.getTime() <= branch.dueDate.lte.getTime()) {
              return true;
            }
            return false;
          });
        }
        return true;
      });
    },
  );

  const recurringFindMany = vi.fn(async () => recurringExpenses);
  const taxFindMany = vi.fn(async () => taxLiabilities);

  const prisma = {
    client: {
      invoice: { findMany: invoiceFindMany },
      recurringExpense: { findMany: recurringFindMany },
      taxLiability: { findMany: taxFindMany },
    },
  } as unknown as PrismaService;

  const cashPosition = {
    getCashPosition: vi.fn(async () => ({
      currency,
      cashBalance: openingCash,
      byCurrency: { [currency]: openingCash },
    })),
  } as unknown as CashPositionService;

  const service = new CashflowForecastService(prisma, cashPosition);
  return { service, invoiceFindMany, recurringFindMany };
}

describe('CashflowForecastService — FU-SERVER-CASHFLOW-FORECAST-CURRENCY', () => {
  it('excludes foreign-currency invoices and recurring expenses from business-currency projections', async () => {
    const in10Days = new Date(Date.now() + 10 * 24 * 3600 * 1000);
    const in15Days = new Date(Date.now() + 15 * 24 * 3600 * 1000);

    const { service } = makeHarness({
      currency: 'TTD',
      openingCash: 1_000,
      invoices: [
        { id: 'inv_ttd', total: 400, currency: 'TTD', dueDate: in10Days, status: 'SENT' },
        { id: 'inv_ttd_lower', total: 100, currency: ' ttd ', dueDate: in10Days, status: 'SENT' },
        { id: 'inv_usd', total: 5_000, currency: 'USD', dueDate: in10Days, status: 'SENT' },
      ],
      recurringExpenses: [
        { amount: 200, currency: 'TTD', nextRunDate: in15Days, vendor: 'Local ISP', description: 'Internet' },
        { amount: 900, currency: 'USD', nextRunDate: in15Days, vendor: 'Cloud USD', description: 'Hosting' },
      ],
    });

    const result = await service.forecast('biz_1', 30);

    expect(result.currency).toBe('TTD');
    expect(result.inflows).toHaveLength(2);
    expect(result.inflows.reduce((s, e) => s + e.amount, 0)).toBe(500);
    expect(result.outflows).toHaveLength(1);
    expect(result.outflows[0].amount).toBe(200);
    // Opening 1000 + 500 * 0.85 (425) - 200 = 1225 (never polluted by USD 5000 or USD 900)
    expect(result.projectedClosingCash).toBe(1_225);
  });

  it('includes past-due open invoices (dueDate < now) as overdue inflows and in the overdue recommendation', async () => {
    const fiveDaysAgo = new Date(Date.now() - 5 * 24 * 3600 * 1000);
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 3600 * 1000);
    const tenDaysOut = new Date(Date.now() + 10 * 24 * 3600 * 1000);

    const { service } = makeHarness({
      currency: 'TTD',
      openingCash: 500,
      invoices: [
        { id: 'inv_overdue_status', total: 1_000, currency: 'TTD', dueDate: fiveDaysAgo, status: 'OVERDUE' },
        { id: 'inv_past_due_sent', total: 500, currency: 'TTD', dueDate: twoDaysAgo, status: 'SENT' },
        { id: 'inv_future', total: 200, currency: 'TTD', dueDate: tenDaysOut, status: 'SENT' },
      ],
    });

    const result = await service.forecast('biz_1', 30);

    expect(result.inflows).toHaveLength(3);
    const overdueInflows = result.inflows.filter((e) => e.probability === 0.6);
    expect(overdueInflows).toHaveLength(2);
    expect(overdueInflows.reduce((s, e) => s + e.amount, 0)).toBe(1_500);

    const overdueRec = result.recommendations.find((r) => r.title === 'Collect overdue invoices');
    expect(overdueRec).toBeDefined();
    expect(overdueRec?.impact).toBe(1_500);

    // Past-due invoices land on day 0 so the daily series actually counts them:
    // 500 opening + 1500 * 0.6 (900) + 200 * 0.85 (170) = 1570
    expect(result.projectedClosingCash).toBe(1_570);
  });

  it('does not include foreign-currency overdue invoices in the business-currency overdue recommendation', async () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000);

    const { service } = makeHarness({
      currency: 'TTD',
      openingCash: 1_000,
      invoices: [
        { id: 'inv_usd_overdue', total: 4_000, currency: 'USD', dueDate: threeDaysAgo, status: 'OVERDUE' },
      ],
    });

    const result = await service.forecast('biz_1', 30);

    expect(result.inflows).toEqual([]);
    expect(result.recommendations.find((r) => r.title === 'Collect overdue invoices')).toBeUndefined();
    expect(result.projectedClosingCash).toBe(1_000);
  });

  it('Wave 3B: subtracts collected payments on PARTIALLY_PAID invoices (never double-counts openingCash) and expands MONTHLY recurring expenses across the horizon', async () => {
    const in5Days = new Date(Date.now() + 5 * 24 * 3600 * 1000);
    const { service } = makeHarness({
      currency: 'USD',
      openingCash: 2_000,
      invoices: [
        {
          id: 'inv_partial',
          total: 1_000,
          currency: 'USD',
          dueDate: in5Days,
          status: 'PARTIALLY_PAID',
          payments: [{ amount: 750, status: 'SUCCESSFUL' }],
        } as any,
      ],
      recurringExpenses: [
        {
          amount: 100,
          currency: 'USD',
          nextRunDate: in5Days,
          frequency: 'MONTHLY',
          vendor: 'Rent Co',
          description: 'Office Rent',
        } as any,
      ],
    });

    const result = await service.forecast('biz_1', 70);

    // Only remaining $250 is projected as inflow, NOT the gross $1,000
    expect(result.inflows).toHaveLength(1);
    expect(result.inflows[0].amount).toBe(250);

    // Monthly bill starting at day +5 repeats ~3 times within a 70-day horizon (+5, +35, +65)
    expect(result.outflows.length).toBeGreaterThanOrEqual(2);
    expect(result.outflows.every((o) => o.amount === 100)).toBe(true);
  });
});
