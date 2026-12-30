import { Inject, Injectable, Optional } from '@nestjs/common';
import { OPEN_RECEIVABLE_STATUS_LIST } from '../commerce/commerce-stats.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { CashPositionService, otherCurrencyCash, type OtherCurrencyCash } from './cash-position.service';
import { normalizeCurrency } from './posting.service';

export interface CashflowSeriesPoint {
  date: string;
  cash: number;
  inflow: number;
  outflow: number;
}

export interface ForecastEvent {
  date: string;
  type: 'INFLOW' | 'OUTFLOW';
  source: string;
  amount: number;
  probability: number;
  description: string;
}

export interface CashflowForecastDto {
  generatedAt: string;
  /** W11-CASH-READERS-LEDGER (D-135): the cash position's currency, the normalized business currency. */
  currency: string;
  horizonDays: number;
  /** W11-CASH-READERS-LEDGER (D-135): the ledger cash in `currency` (CashPositionService.cashBalance). */
  openingCash: number;
  /**
   * W11-CASH-READERS-LEDGER (D-135, D-13) + FU-CASH-LABEL-SANITISER: cash held
   * in other currencies, sanitised to 3-letter ISO codes plus at most one
   * aggregated generic `UNCODED` bucket for non-code labels; never converted
   * nor added to openingCash or any projection.
   */
  otherCurrencyCash: OtherCurrencyCash[];
  projectedClosingCash: number;
  lowestProjectedCash: number;
  dangerDates: Array<{ date: string; projectedCash: number; reason: string }>;
  scenarios: {
    expected: CashflowSeriesPoint[];
    conservative: CashflowSeriesPoint[];
    optimistic: CashflowSeriesPoint[];
  };
  inflows: ForecastEvent[];
  outflows: ForecastEvent[];
  recommendations: Array<{ title: string; description: string; impact: number }>;
}

@Injectable()
export class CashflowForecastService {
  private readonly cashPosition: CashPositionService;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    // W11-CASH-READERS-LEDGER: optional as on FinanceOverviewService, so hand-built instances keep
    // working; it needs only Prisma.
    @Optional() @Inject(CashPositionService) cashPosition?: CashPositionService | null,
  ) {
    this.cashPosition = cashPosition ?? new CashPositionService(prisma);
  }

  /**
   * W11-CASH-READERS-LEDGER (owner ruling D-135; CF-41, BUG-022) +
   * FU-SERVER-CASHFLOW-FORECAST-CURRENCY (D-13, D-408): the forecast opens on
   * the ledger cash position in the business currency (CashPositionService),
   * never sums foreign-currency invoices or recurring bills into the business
   * currency, and includes past-due open invoices (dueDate < now) as overdue
   * inflows projected on day 0 rather than dropping them.
   */
  async forecast(businessId: string, horizonDays = 90): Promise<CashflowForecastDto> {
    const now = new Date();
    const horizonEnd = new Date(now.getTime() + horizonDays * 24 * 60 * 60 * 1000);

    const [position, openInvoices, recurringExpenses, taxLiabilities] = await Promise.all([
      this.cashPosition.getCashPosition(businessId),
      this.prisma.client.invoice.findMany({
        where: {
          businessId,
          deletedAt: null,
          status: { in: OPEN_RECEIVABLE_STATUS_LIST },
          OR: [
            { dueDate: { lte: horizonEnd } },
            { status: 'OVERDUE' },
          ],
        },
        select: {
          id: true,
          total: true,
          currency: true,
          dueDate: true,
          status: true,
          payments: {
            where: { status: { in: ['SUCCESSFUL', 'REFUNDED'] } },
            select: { amount: true },
          },
        },
      }),
      this.prisma.client.recurringExpense.findMany({
        where: {
          businessId,
          isActive: true,
          nextRunDate: { gte: now, lte: horizonEnd },
        },
        select: { amount: true, currency: true, nextRunDate: true, frequency: true, endDate: true, vendor: true, description: true },
      }),
      this.prisma.client.taxLiability.findMany({
        where: {
          businessId,
          status: { in: ['OPEN', 'FILED'] },
          periodEnd: { gte: now, lte: horizonEnd },
        },
        select: { amountDue: true, periodEnd: true, type: true },
      }),
    ]);

    const openingCash = position.cashBalance;
    const currency = position.currency;
    const matchesHomeCurrency = (code: string | null | undefined): boolean =>
      (normalizeCurrency(code) || currency) === currency;

    // Build events in the business currency only (D-13 / D-135).
    // Past-due open invoices (dueDate < now) are treated as overdue and projected
    // on day 0 (today) so they enter both the daily series and overdue recommendations.
    // Subtract already-collected payments on PARTIALLY_PAID invoices so openingCash
    // is never double-counted.
    const inflowEvents: ForecastEvent[] = openInvoices
      .filter((inv) => matchesHomeCurrency(inv.currency))
      .map((inv) => {
        const grossTotal = Number(inv.total ?? 0);
        const payments = Array.isArray((inv as { payments?: Array<{ amount?: unknown }> }).payments)
          ? (inv as { payments: Array<{ amount?: unknown }> }).payments
          : [];
        const netPaid = payments.reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
        const remainingAmount = Math.max(0, Math.round((grossTotal - netPaid) * 100) / 100);
        const isPastDue = inv.dueDate != null && inv.dueDate.getTime() < now.getTime();
        const isOverdue = inv.status === 'OVERDUE' || isPastDue;
        const eventDate = inv.dueDate != null && inv.dueDate.getTime() >= now.getTime() ? inv.dueDate : now;
        return {
          date: eventDate.toISOString().slice(0, 10),
          type: 'INFLOW' as const,
          source: 'invoice',
          amount: remainingAmount,
          probability: isOverdue ? 0.6 : 0.85,
          description: isOverdue ? 'Invoice overdue' : `Invoice ${inv.status?.toLowerCase()}`,
        };
      })
      .filter((e) => e.amount > 0);

    const advanceRecurringDate = (current: Date, frequency?: string | null): Date | null => {
      const next = new Date(current.getTime());
      switch ((frequency ?? '').trim().toUpperCase()) {
        case 'WEEKLY':
          next.setUTCDate(next.getUTCDate() + 7);
          return next;
        case 'BIWEEKLY':
          next.setUTCDate(next.getUTCDate() + 14);
          return next;
        case 'MONTHLY':
          next.setUTCMonth(next.getUTCMonth() + 1);
          return next;
        case 'QUARTERLY':
          next.setUTCMonth(next.getUTCMonth() + 3);
          return next;
        case 'YEARLY':
          next.setUTCFullYear(next.getUTCFullYear() + 1);
          return next;
        default:
          return null;
      }
    };

    const expandedRecurringOutflows: ForecastEvent[] = [];
    for (const e of recurringExpenses) {
      if (!matchesHomeCurrency(e.currency)) continue;
      const firstDate = e.nextRunDate ?? now;
      const freq = (e as { frequency?: string | null }).frequency;
      const endDate = (e as { endDate?: Date | null }).endDate;
      const capMs = endDate ? Math.min(horizonEnd.getTime(), endDate.getTime()) : horizonEnd.getTime();
      let cursor: Date | null = firstDate;
      let count = 0;
      while (cursor && cursor.getTime() <= capMs && count < 60) {
        expandedRecurringOutflows.push({
          date: cursor.toISOString().slice(0, 10),
          type: 'OUTFLOW',
          source: 'recurring_bill',
          amount: Number(e.amount ?? 0),
          probability: 1.0,
          description: `Recurring bill: ${e.description || e.vendor || 'Vendor'}`,
        });
        count += 1;
        cursor = advanceRecurringDate(cursor, freq);
      }
    }

    const outflowEvents: ForecastEvent[] = [
      ...expandedRecurringOutflows,
      ...taxLiabilities.map((t) => ({
        date: (t.periodEnd ?? now).toISOString().slice(0, 10),
        type: 'OUTFLOW' as const,
        source: 'tax',
        amount: Number(t.amountDue ?? 0),
        probability: 1.0,
        description: `Tax liability: ${t.type}`,
      })),
    ];

    // Generate daily series
    const expected: CashflowSeriesPoint[] = [];
    const conservative: CashflowSeriesPoint[] = [];
    const optimistic: CashflowSeriesPoint[] = [];

    let cashExp = openingCash;
    let cashCon = openingCash;
    let cashOpt = openingCash;
    let lowest = openingCash;
    const dangerDates: Array<{ date: string; projectedCash: number; reason: string }> = [];

    for (let d = 0; d <= horizonDays; d++) {
      const date = new Date(now.getTime() + d * 24 * 60 * 60 * 1000);
      const dateStr = date.toISOString().slice(0, 10);

      const dayInflow = inflowEvents
        .filter((e) => e.date === dateStr)
        .reduce((sum, e) => sum + e.amount * e.probability, 0);
      const dayOutflow = outflowEvents
        .filter((e) => e.date === dateStr)
        .reduce((sum, e) => sum + e.amount * e.probability, 0);

      cashExp += dayInflow - dayOutflow;
      cashCon += dayInflow * 0.7 - dayOutflow;
      cashOpt += dayInflow * 1.2 - dayOutflow;

      expected.push({ date: dateStr, cash: Math.round(cashExp), inflow: Math.round(dayInflow), outflow: Math.round(dayOutflow) });
      conservative.push({ date: dateStr, cash: Math.round(cashCon), inflow: Math.round(dayInflow * 0.7), outflow: Math.round(dayOutflow) });
      optimistic.push({ date: dateStr, cash: Math.round(cashOpt), inflow: Math.round(dayInflow * 1.2), outflow: Math.round(dayOutflow) });

      if (cashExp < lowest) lowest = cashExp;
      if (cashExp < 0) {
        dangerDates.push({ date: dateStr, projectedCash: Math.round(cashExp), reason: 'Projected cash below zero' });
      }
    }

    const recommendations: Array<{ title: string; description: string; impact: number }> = [];
    if (lowest < 0) {
      recommendations.push({
        title: 'Cash danger detected',
        description: `Your cash may go negative within ${horizonDays} days. Consider collecting overdue invoices or delaying non-critical expenses.`,
        impact: Math.abs(Math.round(lowest)),
      });
    }
    if (inflowEvents.some((e) => e.source === 'invoice' && e.probability < 0.8)) {
      recommendations.push({
        title: 'Collect overdue invoices',
        description: 'Some invoices are overdue and may not pay on time. Proactive collection improves forecast accuracy.',
        impact: Math.round(inflowEvents.filter((e) => e.probability < 0.8).reduce((s, e) => s + e.amount, 0)),
      });
    }

    return {
      generatedAt: now.toISOString(),
      currency,
      horizonDays,
      openingCash,
      otherCurrencyCash: otherCurrencyCash(position),
      projectedClosingCash: Math.round(cashExp),
      lowestProjectedCash: Math.round(lowest),
      dangerDates: dangerDates.slice(0, 5),
      scenarios: { expected, conservative, optimistic },
      inflows: inflowEvents,
      outflows: outflowEvents,
      recommendations,
    };
  }
}
