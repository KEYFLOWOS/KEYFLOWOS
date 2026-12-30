import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';
import { LedgerReportingService, ReportBasis } from './ledger-reporting.service';
import { readInvoiceMoney } from '../commerce/commerce-stats.service';
import { normalizeCurrency } from '../finance/posting.service';
import { sumMoney } from '../commerce/money';

const REPORT_PAGE_SIZE = 500;

async function readAllReportPages<T extends { id: string }>(
  fetchPage: (cursor: string | undefined) => Promise<T[]>,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | undefined;
  for (;;) {
    const batch = await fetchPage(cursor);
    out.push(...batch);
    if (batch.length < REPORT_PAGE_SIZE) return out;
    cursor = batch[batch.length - 1]!.id;
  }
}

@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
    @Inject(LedgerReportingService) private readonly ledger: LedgerReportingService,
  ) {}

  /**
   * FIN4 — Resolve the configured accounting basis for the business so
   * AI reports always report ledger figures consistent with whatever
   * basis Finance settings are running on. Defaults to accrual.
   */
  private async resolveBasis(businessId: string): Promise<ReportBasis> {
    const biz = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { accountingBasis: true },
    });
    const v = (biz as unknown as { accountingBasis?: string } | null)?.accountingBasis;
    return v === 'CASH' ? 'cash' : 'accrual';
  }

  async generateReport(businessId: string, type: string, startDate?: string, endDate?: string, compare = false) {
    // Round 3 review S3-4: no business named is refused before any read (Prisma
    // drops an `undefined` filter and takes an object as one, so the reads
    // below would not be bound to one tenant).
    if (typeof businessId !== 'string' || businessId.length === 0) {
      throw new BadRequestException('A business is required');
    }
    const now = new Date();
    const start = startDate ? new Date(startDate) : new Date(now.getFullYear(), now.getMonth(), 1);
    const end = endDate ? new Date(endDate) : now;

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { name: true, industry: true, archetype: true, revenueModel: true, currency: true, tagline: true },
    });

    const currency = business?.currency || 'TTD';
    const reportCurrency = normalizeCurrency(currency) || 'TTD';

    // Audit Finding 5 + D-13 single-currency conservation:
    // Use DB-level groupBy/aggregate scoped strictly to reportCurrency so
    // businesses with >1,000 rows never truncate AND multi-currency totals never mix.
    const [
      invoiceStatusGroups,
      paidInvoicesInPeriod,
      expensePeriodTotals,
      expensesByCategory,
      expensesByVendor,
      contacts,
      contactsByStatus,
      bookings,
      products,
    ] = await Promise.all([
      this.prisma.client.invoice.groupBy({
        by: ['status'],
        where: { businessId, deletedAt: null, currency: reportCurrency, createdAt: { gte: start, lte: end } },
        _count: true,
        _sum: { total: true },
      }),
      this.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, currency: reportCurrency, status: 'PAID', paidAt: { gte: start, lte: end } },
        _sum: { total: true },
        _count: true,
      }),
      this.prisma.client.expense.aggregate({
        where: { businessId, deletedAt: null, currency: reportCurrency, date: { gte: start, lte: end } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.client.expense.groupBy({
        by: ['categoryId'],
        where: { businessId, deletedAt: null, currency: reportCurrency, date: { gte: start, lte: end } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.client.expense.groupBy({
        by: ['vendor'],
        where: { businessId, deletedAt: null, currency: reportCurrency, date: { gte: start, lte: end } },
        _sum: { amount: true },
        orderBy: { _sum: { amount: 'desc' } },
        take: 10,
      }),
      this.prisma.client.contact.count({ where: { businessId, deletedAt: null } }),
      this.prisma.client.contact.groupBy({
        by: ['status'],
        where: { businessId, deletedAt: null },
        _count: true,
      }),
      readAllReportPages((cursor) =>
        this.prisma.client.booking.findMany({
          where: { businessId, deletedAt: null, startTime: { gte: start, lte: end } },
          select: { id: true, status: true, startTime: true },
          orderBy: { id: 'asc' },
          take: REPORT_PAGE_SIZE,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        }),
      ),
      this.prisma.client.product.count({ where: { businessId, deletedAt: null } }),
    ]);

    const categoryIds = expensesByCategory.map(e => e.categoryId).filter(Boolean);
    const categories = categoryIds.length > 0 ? await this.prisma.client.expenseCategory.findMany({
      where: { id: { in: categoryIds as string[] } },
      select: { id: true, name: true },
      take: Math.min(categoryIds.length, 1000),
    }) : [];
    const categoryMap = new Map(categories.map(c => [c.id, c.name]));

    const owedInvoices = (await readInvoiceMoney(this.prisma.client, businessId, now, { openOnly: true })).filter(
      (inv) => inv.remaining > 0 && inv.currency !== '',
    );
    const outstandingByCurrency: Record<string, { outstanding: number; count: number; overdueCount: number }> = {};
    for (const code of [...new Set(owedInvoices.map((inv) => inv.currency))].sort()) {
      const owed = owedInvoices.filter((inv) => inv.currency === code);
      outstandingByCurrency[code] = {
        outstanding: sumMoney(owed.map((inv) => inv.remaining)),
        count: owed.length,
        overdueCount: owed.filter((inv) => inv.overdue).length,
      };
    }
    const home = outstandingByCurrency[reportCurrency] ?? { outstanding: 0, count: 0, overdueCount: 0 };
    const outstandingInvoices = { total: home.outstanding, count: home.count };
    const overdueInvoices = home.overdueCount;

    const basis = await this.resolveBasis(businessId);
    let totalRevenue: number;
    let totalExpenses: number;
    let netProfit: number;
    try {
      const pnl = await this.ledger.getPnl(businessId, start, end, basis);
      totalRevenue = sumMoney([pnl.revenue.total, -pnl.discounts.total]);
      totalExpenses = sumMoney([pnl.cogs.total, pnl.operatingExpenses.total]);
      netProfit = pnl.netProfit;
    } catch (err: any) {
      this.logger.warn(`PnL ledger fallback: ${(err as Error).message}`);
      totalRevenue = sumMoney([Number(paidInvoicesInPeriod._sum.total ?? 0)]);
      totalExpenses = sumMoney([Number(expensePeriodTotals._sum.amount ?? 0)]);
      netProfit = sumMoney([totalRevenue, -totalExpenses]);
    }
    const profitMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

    const invoicesByStatus: Record<string, { count: number; total: number }> = {};
    for (const grp of invoiceStatusGroups) {
      invoicesByStatus[grp.status] = {
        count: typeof grp._count === 'number' ? grp._count : 0,
        total: sumMoney([Number(grp._sum?.total ?? 0)]),
      };
    }

    const expenseCategoryBreakdown = expensesByCategory.map(e => ({
      category: categoryMap.get(e.categoryId ?? '') || 'Uncategorized',
      total: sumMoney([Number(e._sum.amount ?? 0)]),
      count: e._count,
    })).sort((a, b) => b.total - a.total);

    const sortedVendors = expensesByVendor
      .map((v) => ({
        vendor: v.vendor || 'Unknown',
        total: sumMoney([Number(v._sum?.amount ?? 0)]),
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    const expenseCount = typeof expensePeriodTotals._count === 'number' ? expensePeriodTotals._count : 0;

    const confirmedBookings = bookings.filter(b => b.status === 'CONFIRMED').length;
    const completedBookings = bookings.filter(b => b.status === 'COMPLETED').length;
    const cancelledBookings = bookings.filter(b => b.status === 'CANCELLED').length;
    const pendingBookings = bookings.filter(b => b.status === 'PENDING').length;

    const contactStatusBreakdown = contactsByStatus.map(c => ({
      status: c.status || 'Unknown',
      count: c._count,
    }));

    const topClientGroups = await this.prisma.client.invoice.groupBy({
      by: ['contactId'],
      where: {
        businessId,
        deletedAt: null,
        currency: reportCurrency,
        status: 'PAID',
        paidAt: { gte: start, lte: end },
      },
      _sum: { total: true },
      orderBy: { _sum: { total: 'desc' } },
      take: 10,
    });
    const topContactIds = topClientGroups.map((g) => g.contactId).filter((id): id is string => Boolean(id));
    const topContactRows = topContactIds.length > 0
      ? await this.prisma.client.contact.findMany({
          where: { businessId, id: { in: topContactIds } },
          select: { id: true, firstName: true, lastName: true, displayName: true },
          take: topContactIds.length,
        })
      : [];
    const topContactMap = new Map(topContactRows.map((c) => [c.id, c]));
    const topClients = topClientGroups
      .filter((g) => g.contactId && topContactMap.has(g.contactId))
      .map((g) => {
        const contact = topContactMap.get(g.contactId!)!;
        const name =
          contact.displayName ||
          `${contact.firstName || ''} ${contact.lastName || ''}`.trim() ||
          'Unknown';
        return { name, total: sumMoney([Number(g._sum?.total ?? 0)]) };
      })
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    const metrics = {
      period: { start: start.toISOString(), end: end.toISOString() },
      currency,
      revenue: {
        total: totalRevenue,
        invoiceCount: paidInvoicesInPeriod._count ?? 0,
        averageInvoice: (paidInvoicesInPeriod._count ?? 0) > 0 ? totalRevenue / (paidInvoicesInPeriod._count ?? 1) : 0,
        byStatus: invoicesByStatus,
        outstanding: outstandingInvoices.total,
        outstandingCount: outstandingInvoices.count,
        outstandingByCurrency,
        overdueCount: overdueInvoices,
        topClients,
      },
      expenses: {
        total: totalExpenses,
        count: expenseCount,
        averageExpense: expenseCount > 0 ? totalExpenses / expenseCount : 0,
        byCategory: expenseCategoryBreakdown,
        topVendors: sortedVendors,
      },
      profitability: {
        netProfit,
        profitMargin: Math.round(profitMargin * 100) / 100,
        revenueToExpenseRatio: totalExpenses > 0 ? Math.round((totalRevenue / totalExpenses) * 100) / 100 : null,
      },
      clients: {
        totalContacts: contacts,
        byStatus: contactStatusBreakdown,
      },
      bookings: {
        total: bookings.length,
        confirmed: confirmedBookings,
        completed: completedBookings,
        cancelled: cancelledBookings,
        pending: pendingBookings,
        completionRate: bookings.length > 0 ? Math.round((completedBookings / bookings.length) * 100) : 0,
      },
      products: {
        total: products,
      },
      business: {
        name: business?.name || 'Business',
        industry: business?.industry || null,
        archetype: business?.archetype || null,
        revenueModel: business?.revenueModel || null,
      },
    };

    let aiNarrative: string;
    try {
      const reportTypeTitles: Record<string, string> = {
        executive: 'Executive Summary',
        pnl: 'Profit & Loss Statement',
        revenue: 'Revenue Analysis',
        expenses: 'Expense Analysis',
        clients: 'Client Portfolio Analysis',
      };
      const reportTitle = reportTypeTitles[type] || 'Executive Summary';

      // Round 2 review C2-9 (D-13): what is owed in another currency is told
      // to the narrative on its own line, never added to the business currency's.
      const otherCurrencyReceivables = Object.entries(outstandingByCurrency)
        // Round 3 review S3-1: a 3-letter code only. An invoice currency can be
        // free text (three writers copy a product's unchecked currency), and
        // text must not reach the prompt as a currency.
        .filter(([code]) => code !== reportCurrency && /^[A-Z]{3}$/.test(code))
        .map(([code, owed]) => `${code} ${owed.outstanding.toLocaleString()} (${owed.count} invoices, ${owed.overdueCount} overdue)`)
        .join('; ');
      const otherCurrencyLine = otherCurrencyReceivables
        ? `\n- Outstanding Receivables in other currencies: ${otherCurrencyReceivables} (not added to the ${currency} figure)`
        : '';

      const prompt = `You are a professional business analyst preparing a ${reportTitle} report for "${metrics.business.name}". Generate a concise, professional narrative suitable for high-level stakeholder meetings.

BUSINESS DATA (${start.toLocaleDateString()} to ${end.toLocaleDateString()}):
- Industry: ${metrics.business.industry || 'Not specified'}
- Revenue Model: ${metrics.business.revenueModel || 'Not specified'}
- Total Revenue: $${totalRevenue.toLocaleString()} ${currency} from ${metrics.revenue.invoiceCount} paid invoices
- Average Invoice Value: $${metrics.revenue.averageInvoice.toLocaleString()} ${currency}
- Outstanding Receivables: $${metrics.revenue.outstanding.toLocaleString()} ${currency} (${metrics.revenue.outstandingCount} invoices, ${metrics.revenue.overdueCount} overdue)${otherCurrencyLine}
- Total Expenses: $${totalExpenses.toLocaleString()} ${currency} across ${metrics.expenses.count} entries
- Top Expense Categories: ${expenseCategoryBreakdown.slice(0, 5).map(c => `${c.category}: $${c.total.toLocaleString()}`).join(', ') || 'None recorded'}
- Net Profit: $${netProfit.toLocaleString()} ${currency}
- Profit Margin: ${profitMargin.toFixed(1)}%
- Total Contacts: ${contacts} (${contactStatusBreakdown.map(c => `${c.count} ${c.status}`).join(', ')})
- Bookings: ${bookings.length} total (${completedBookings} completed, ${confirmedBookings} confirmed, ${pendingBookings} pending, ${cancelledBookings} cancelled)
- Products/Services: ${products}
- Top Clients by Revenue: ${topClients.slice(0, 5).map(c => `${c.name}: $${c.total.toLocaleString()}`).join(', ') || 'No client data'}

${type === 'executive' ? `Write an executive summary with: 1) Business Overview paragraph, 2) Financial Performance paragraph, 3) Key Metrics highlights, 4) Recommendations (3-5 actionable items), 5) Outlook paragraph. Keep it professional, data-driven, and suitable for board presentations.` : ''}
${type === 'pnl' ? `Write a Profit & Loss analysis with: 1) Revenue Analysis paragraph, 2) Expense Analysis paragraph, 3) Net Profit Assessment, 4) Key Financial Ratios, 5) Cost Optimization Recommendations. Focus on financial accuracy and actionable insights.` : ''}
${type === 'revenue' ? `Write a Revenue Analysis with: 1) Revenue Performance Summary, 2) Invoice Collection Efficiency, 3) Client Revenue Concentration Analysis, 4) Outstanding Receivables Risk Assessment, 5) Revenue Growth Recommendations.` : ''}
${type === 'expenses' ? `Write an Expense Analysis with: 1) Expense Overview, 2) Category Breakdown Analysis, 3) Vendor Concentration, 4) Cost-to-Revenue Ratio Assessment, 5) Cost Reduction Opportunities.` : ''}
${type === 'clients' ? `Write a Client Portfolio Analysis with: 1) Portfolio Overview, 2) Client Segmentation Analysis, 3) Client Engagement Metrics, 4) Client Retention Assessment, 5) Growth Opportunities.` : ''}

Use ${currency} for all monetary values${otherCurrencyLine ? `, except the receivables listed in other currencies: state those in their own currency, never converted and never added to a ${currency} figure` : ''}. Be specific with numbers. Keep each section concise but insightful. Format with clear section headers using **bold**.`;

      const result = await this.aiUsage.callAi({
        businessId,
        feature: 'report_narrative',
        messages: [
          { role: 'system', content: `You are a senior business analyst preparing professional reports for ${metrics.business.name}. Write clear, data-driven narratives suitable for board-level presentations. Use ${currency} currency. Be precise and actionable.` },
          { role: 'user', content: prompt },
        ],
        maxTokens: 1500,
        temperature: 0.4,
        outputCategory: 'reports',
      });

      aiNarrative = result.content;
    } catch (error: any) {
      this.logger.error(`Report AI narrative error: ${(error as Error).message}`);
      aiNarrative = 'AI analysis is temporarily unavailable. Please review the data metrics below.';
    }

    let comparison: {
      period: { start: string; end: string };
      revenue: { total: number; invoiceCount: number; changePct: number };
      expenses: { total: number; count: number; changePct: number };
      profitability: { netProfit: number; profitMargin: number; changePct: number };
      bookings: { total: number; changePct: number };
      clients: { totalContacts: number; newContacts: number; changePct: number };
    } | null = null;
    if (compare) {
      const periodMs = end.getTime() - start.getTime();
      const prevEnd = new Date(start.getTime() - 1);
      const prevStart = new Date(prevEnd.getTime() - periodMs);

      const [prevPaid, prevExpenses, prevBookings, prevContacts, currentPeriodContacts] = await Promise.all([
        this.prisma.client.invoice.aggregate({
          where: { businessId, deletedAt: null, status: 'PAID', paidAt: { gte: prevStart, lte: prevEnd } },
          _sum: { total: true },
          _count: true,
        }),
        this.prisma.client.expense.aggregate({
          where: { businessId, deletedAt: null, date: { gte: prevStart, lte: prevEnd } },
          _sum: { amount: true },
          _count: true,
        }),
        this.prisma.client.booking.count({
          where: { businessId, deletedAt: null, startTime: { gte: prevStart, lte: prevEnd } },
        }),
        this.prisma.client.contact.count({
          where: { businessId, deletedAt: null, createdAt: { gte: prevStart, lte: prevEnd } },
        }),
        this.prisma.client.contact.count({
          where: { businessId, deletedAt: null, createdAt: { gte: start, lte: end } },
        }),
      ]);

      const prevRevenue = Number(prevPaid._sum.total ?? 0);
      const prevExpenseTotal = Number(prevExpenses._sum.amount ?? 0);
      const prevNetProfit = prevRevenue - prevExpenseTotal;
      const prevProfitMargin = prevRevenue > 0 ? (prevNetProfit / prevRevenue) * 100 : 0;

      const pctChange = (curr: number, prev: number) =>
        prev === 0 ? (curr > 0 ? 100 : 0) : Math.round(((curr - prev) / prev) * 1000) / 10;

      comparison = {
        period: { start: prevStart.toISOString(), end: prevEnd.toISOString() },
        revenue: {
          total: prevRevenue,
          invoiceCount: prevPaid._count ?? 0,
          changePct: pctChange(totalRevenue, prevRevenue),
        },
        expenses: {
          total: prevExpenseTotal,
          count: prevExpenses._count ?? 0,
          changePct: pctChange(totalExpenses, prevExpenseTotal),
        },
        profitability: {
          netProfit: prevNetProfit,
          profitMargin: Math.round(prevProfitMargin * 100) / 100,
          changePct: pctChange(netProfit, prevNetProfit),
        },
        bookings: {
          total: prevBookings,
          changePct: pctChange(bookings.length, prevBookings),
        },
        clients: {
          totalContacts: prevContacts,
          newContacts: currentPeriodContacts,
          changePct: pctChange(currentPeriodContacts, prevContacts),
        },
      };
    }

    const bookingTimeSeries = this.buildBookingTimeSeries(bookings as Array<{ id: string; status: string; startTime: Date }>, start, end);
    const prevBookingTimeSeries = compare
      ? await this.fetchPrevBookingTimeSeries(businessId, start, end)
      : undefined;

    return {
      type,
      generatedAt: new Date().toISOString(),
      metrics,
      aiNarrative,
      comparison,
      data: {
        totalBookings: bookings.length,
        completedBookings,
        cancelledBookings,
        noShowRate: bookings.length > 0 ? Math.round((cancelledBookings / bookings.length) * 100) : 0,
        bookingTimeSeries,
        prevBookingTimeSeries,
      },
    };
  }

  private buildBookingTimeSeries(
    bookings: Array<{ id: string; status: string; startTime: Date }>,
    start: Date,
    end: Date,
  ): Array<{ date: string; completed: number; missed: number; total: number }> {
    const dayMap = new Map<string, { completed: number; missed: number; total: number }>();

    const current = new Date(start);
    while (current <= end) {
      const key = current.toISOString().split('T')[0];
      dayMap.set(key, { completed: 0, missed: 0, total: 0 });
      current.setDate(current.getDate() + 1);
    }

    for (const b of bookings) {
      const key = new Date(b.startTime).toISOString().split('T')[0];
      const entry = dayMap.get(key);
      if (entry) {
        entry.total++;
        if (b.status === 'COMPLETED' || b.status === 'CONFIRMED' || b.status === 'PENDING') entry.completed++;
        else if (b.status === 'CANCELLED' || b.status === 'NO_SHOW') entry.missed++;
      }
    }

    return Array.from(dayMap.entries()).map(([date, counts]) => ({ date, ...counts }));
  }

  private async fetchPrevBookingTimeSeries(
    businessId: string,
    start: Date,
    end: Date,
  ): Promise<Array<{ date: string; completed: number; missed: number; total: number }>> {
    const periodMs = end.getTime() - start.getTime();
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - periodMs);

    const prevBookings = await readAllReportPages((cursor) =>
      this.prisma.client.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: prevStart, lte: prevEnd } },
        select: { id: true, status: true, startTime: true },
        orderBy: { id: 'asc' },
        take: REPORT_PAGE_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
    );

    return this.buildBookingTimeSeries(prevBookings, prevStart, prevEnd);
  }
}
