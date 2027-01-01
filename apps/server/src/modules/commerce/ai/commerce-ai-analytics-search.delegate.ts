import { Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../../core/ports/ai-usage.port';
import { CommerceStatsService } from '../commerce-stats.service';
import { CommerceService } from '../commerce.service';
import { CatalogService } from '../../catalog/catalog.service';
import { simulateCashflowRunway } from '@keyflow/shared';
import { buildInvoiceReminderPrompt } from '../prompts/commerce-command.prompt';
import { MONEY_ROW_WHERE } from '../commerce-ai.service';

export interface CommerceAiAnalyticsSearchHost {
  readonly logger: Logger;
  readonly prisma: PrismaService;
  readonly aiUsage: AiUsagePort;
  readonly stats: CommerceStatsService;
  readonly catalog: CatalogService;
  readonly commerce: CommerceService;
  readonly db: PrismaService['client'];
  sanitizeAiInput(input: string, maxLen?: number): string;
  buildCommerceContext(businessId: string): Promise<string>;
  findInvoice(businessId: string, params: Record<string, any>): Promise<any>;
  findProduct(businessId: string, params: Record<string, any>): Promise<any>;
  toMonthlyRunRate(amount: number, frequency: string): number;
  deterministicTenantSeed(businessId: string, label: string): number;
}

export class CommerceAiAnalyticsSearchDelegate {
  constructor(private readonly host: CommerceAiAnalyticsSearchHost) {}

  async analyzeRevenue(businessId: string) {
    interface CommerceStatsSnapshot {
      currency?: string;
      totalRevenue?: number;
      outstandingAmount?: number;
      overdueAmount?: number;
      monthlyPaid?: number;
      quoteConversionRate?: number;
      topProducts?: Array<{ name: string; revenue: number; count: number }>;
      revenueByMonth?: Array<{ month?: string; revenue?: number }>;
    }
    const [rawStats, paidInvoices] = await Promise.all([
      this.host.stats.getCommerceStats(businessId),
      typeof (this.host.db as any).invoice?.findMany === 'function'
        ? this.host.db.invoice.findMany({
            where: { businessId, deletedAt: null, status: 'PAID' },
            select: {
              total: true,
              contactId: true,
              contact: { select: { firstName: true, lastName: true, email: true } },
            },
            take: 500,
          })
        : Promise.resolve([] as Array<{ total: unknown; contactId: string | null; contact?: { firstName?: string | null; lastName?: string | null; email?: string | null } | null }>),
    ]);

    const statsData = rawStats as CommerceStatsSnapshot;
    const currency = statsData.currency ?? 'TTD';
    const totalRevenue = Number.isFinite(Number(statsData.totalRevenue)) ? Math.max(0, Number(statsData.totalRevenue)) : 0;
    const outstandingAmount = Number.isFinite(Number(statsData.outstandingAmount)) ? Math.max(0, Number(statsData.outstandingAmount)) : 0;
    const overdueAmount = Number.isFinite(Number(statsData.overdueAmount)) ? Math.max(0, Number(statsData.overdueAmount)) : 0;
    const monthlyPaid = Number.isFinite(Number(statsData.monthlyPaid)) ? Math.max(0, Number(statsData.monthlyPaid)) : 0;
    const quoteConversionRate = Number.isFinite(Number(statsData.quoteConversionRate)) ? Math.max(0, Number(statsData.quoteConversionRate)) : 0;
    const months = Array.isArray(statsData.revenueByMonth) ? statsData.revenueByMonth : [];

    const hasRevenueActivity = totalRevenue > 0 || outstandingAmount > 0 || overdueAmount > 0 || paidInvoices.length > 0;
    const overdueRatio = totalRevenue + outstandingAmount > 0 ? overdueAmount / (totalRevenue + outstandingAmount) : 0;
    const healthScore = hasRevenueActivity
      ? Math.min(100, Math.max(15, Math.round(70 + Math.min(20, quoteConversionRate * 0.25) - overdueRatio * 45)))
      : 0;
    const healthLabel = !hasRevenueActivity
      ? 'insufficient_data'
      : healthScore >= 80
        ? 'excellent'
        : healthScore >= 60
          ? 'good'
          : healthScore >= 40
            ? 'fair'
            : 'needs_attention';

    const clientMap = new Map<string, { name: string; revenue: number; invoices: number }>();
    for (const inv of paidInvoices) {
      if (!inv.contactId) continue;
      const existing = clientMap.get(inv.contactId) ?? {
        name: `${inv.contact?.firstName ?? ''} ${inv.contact?.lastName ?? ''}`.trim() || inv.contact?.email || 'Client',
        revenue: 0,
        invoices: 0,
      };
      existing.revenue += Number(inv.total ?? 0);
      existing.invoices += 1;
      clientMap.set(inv.contactId, existing);
    }
    const topClients = [...clientMap.values()]
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5)
      .map((c) => ({ name: c.name, revenue: Math.round(c.revenue * 100) / 100, invoices: c.invoices }));

    const trends = months.slice(-3).map((m) => ({
      period: m.month ?? 'recent',
      revenue: Number(m.revenue ?? 0),
    }));

    const recommendations: Array<{ title: string; description: string; priority: string }> = [];
    if (overdueAmount > 0) {
      recommendations.push({
        title: 'Prioritize overdue invoice collections',
        description: `${currency} ${overdueAmount.toFixed(2)} is currently overdue out of ${currency} ${outstandingAmount.toFixed(2)} outstanding.`,
        priority: 'high',
      });
    }
    if (hasRevenueActivity && quoteConversionRate < 40) {
      recommendations.push({
        title: 'Improve quote-to-invoice conversion',
        description: `Current conversion rate is ${quoteConversionRate.toFixed(1)}%. Follow up on sent quotes within 48 hours.`,
        priority: 'medium',
      });
    }

    return {
      summary: !hasRevenueActivity
        ? `Deterministic revenue analysis (Engine E05): no recorded revenue or receivables activity yet (${currency}).`
        : `Deterministic revenue analysis (Engine E05): ${currency} ${totalRevenue.toFixed(2)} total collected (${currency} ${monthlyPaid.toFixed(2)} this month), ${currency} ${overdueAmount.toFixed(2)} overdue.`,
      currency,
      totalRevenue,
      monthlyPaid,
      outstandingAmount,
      overdueAmount,
      trends,
      topClients,
      topProducts: statsData.topProducts ?? [],
      recommendations,
      healthScore,
      healthLabel,
      engine: 'E05',
    };
  }

  async generateInvoiceReminder(businessId: string, invoiceId: string) {
    const invoice = await this.host.db.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      include: {
        contact: { select: { firstName: true, lastName: true, email: true, phone: true } },
        business: { select: { name: true, email: true, phone: true } },
        items: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');

    const contactName = invoice.contact
      ? `${invoice.contact.firstName ?? ''} ${invoice.contact.lastName ?? ''}`.trim() || invoice.contact.email || 'Customer'
      : 'Customer';
    const now = new Date();
    const daysOverdue = invoice.dueDate
      ? Math.max(0, Math.floor((now.getTime() - new Date(invoice.dueDate).getTime()) / 86400000))
      : 0;

    const contextBlock = `Invoice #${invoice.invoiceNumber}
Amount: $${Number(invoice.total)} ${invoice.currency}
Status: ${invoice.status}
Due Date: ${invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString('en-TT') : 'Not set'}
Days Overdue: ${daysOverdue}
Contact: ${contactName}
Contact Email: ${invoice.contact?.email ?? 'N/A'}
Business Name: ${invoice.business?.name ?? 'My Business'}
Items: ${invoice.items.map((i: any) => `${i.description} ($${Number(i.total)})`).join(', ')}`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'commerce_invoice_reminder',
      messages: [
        { role: 'system', content: buildInvoiceReminderPrompt(contextBlock) },
        { role: 'user', content: `Draft a payment reminder for this ${daysOverdue > 14 ? 'significantly overdue' : daysOverdue > 0 ? 'overdue' : 'upcoming'} invoice.` },
      ],
      maxTokens: 1500,
      temperature: 0.5,
      outputCategory: 'messages',
    });

    try {
      return JSON.parse(result.content);
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { subject: `Payment Reminder - Invoice #${invoice.invoiceNumber}`, message: result.content, tone: 'firm', alternativeMessages: [] };
    }
  }

  async suggestPricing(businessId: string, productId: string) {
    const product = await this.host.db.product.findFirst({
      where: { id: productId, businessId, deletedAt: null },
    });
    if (!product) throw new NotFoundException('Product not found');

    const [relatedInvoices, allProducts] = await Promise.all([
      this.host.db.invoiceItem.findMany({
        where: {
          invoice: { businessId, deletedAt: null, status: { notIn: ['VOID', 'DRAFT', 'FAILED', 'FULLY_CREDITED'] } },
          productId,
        },
        select: { unitPrice: true, quantity: true, total: true },
        take: 200,
      }),
      this.host.db.product.findMany({
        where: { businessId, deletedAt: null, category: product.category },
        select: { name: true, price: true },
      }),
    ]);

    const currentPrice = Number.isFinite(Number(product.price)) ? Math.max(0, Number(product.price)) : 0;
    const peerPrices = allProducts
      .map((p) => Number(p.price))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => a - b);
    // Exact statistical median (average of middle pair when even)
    const medianPeer =
      peerPrices.length === 0
        ? currentPrice
        : peerPrices.length % 2 === 1
          ? peerPrices[Math.floor(peerPrices.length / 2)]!
          : (peerPrices[peerPrices.length / 2 - 1]! + peerPrices[peerPrices.length / 2]!) / 2;

    const validLines = relatedInvoices.filter(
      (i) => Number.isFinite(Number(i.quantity)) && Number(i.quantity) > 0 && Number.isFinite(Number(i.total)) && Number(i.total) >= 0,
    );
    const totalQty = validLines.reduce((sum, i) => sum + Number(i.quantity), 0);
    const totalSales = validLines.reduce((sum, i) => sum + Number(i.total), 0);
    const realizedAvg = totalQty > 0 ? totalSales / totalQty : currentPrice;

    let suggestedPrice: number;
    if (currentPrice <= 0) {
      const anchor = realizedAvg > 0 ? realizedAvg : medianPeer;
      suggestedPrice = Math.round(anchor * 100) / 100;
    } else {
      const blended = currentPrice * 0.5 + realizedAvg * 0.25 + medianPeer * 0.25;
      const bounded = Math.min(currentPrice * 1.15, Math.max(currentPrice * 0.9, blended));
      suggestedPrice = Math.round(bounded * 100) / 100;
    }

    return {
      currentPrice,
      suggestedPrice,
      currency: product.currency,
      sampleLineItems: validLines.length,
      peerCount: peerPrices.length,
      reasoning: `Deterministic pricing benchmark (Engine E05): compared current price (${currentPrice.toFixed(2)}), realized average across ${validLines.length} non-void invoice line items (${realizedAvg.toFixed(2)}), and ${peerPrices.length} category peers (exact median ${medianPeer.toFixed(2)}).`,
      factors: [
        `Realized weighted average unit price: ${realizedAvg.toFixed(2)} (${totalQty} units sold across ${validLines.length} lines)`,
        `Category exact median across ${peerPrices.length} products: ${medianPeer.toFixed(2)}`,
      ],
      strategies: [
        suggestedPrice > currentPrice
          ? `Test a gradual +${(((suggestedPrice - currentPrice) / Math.max(0.01, currentPrice)) * 100).toFixed(1)}% price step on new quotes`
          : 'Maintain current list price and protect margins via value bundling rather than discounting',
      ],
      engine: 'E05',
    };
  }

  async cashFlowForecast(businessId: string) {
    interface CashflowStatsSnapshot {
      currency?: string;
      totalRevenue?: number;
      monthlyPaid?: number;
      outstandingAmount?: number;
      overdueAmount?: number;
      revenueByMonth?: Array<{ month?: string; revenue?: number }>;
    }
    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const periodKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    const [rawStats, recurringInvoices, overdueInvoices, recentExpenses, recurringExpenses] = await Promise.all([
      this.host.stats.getCommerceStats(businessId),
      this.host.db.recurringInvoice.findMany({
        where: { businessId, status: 'ACTIVE', deletedAt: null },
        select: { name: true, frequency: true, amount: true, nextRunDate: true },
        take: 50,
      }),
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null, status: 'OVERDUE' },
        select: { id: true, invoiceNumber: true, total: true, dueDate: true },
        orderBy: { total: 'desc' },
        take: 10,
      }),
      typeof (this.host.db as any).expense?.findMany === 'function'
        ? this.host.db.expense.findMany({
            where: { businessId, deletedAt: null, status: { not: 'VOID' }, date: { gte: ninetyDaysAgo } },
            select: { amount: true, date: true, status: true },
            take: 1000,
          })
        : Promise.resolve([] as Array<{ amount: unknown; date: Date; status: string }>),
      typeof (this.host.db as any).recurringExpense?.findMany === 'function'
        ? this.host.db.recurringExpense.findMany({
            where: { businessId, isActive: true, cancelledAt: null },
            select: { amount: true, frequency: true },
            take: 100,
          })
        : Promise.resolve([] as Array<{ amount: unknown; frequency: string }>),
    ]);

    const statsData = rawStats as CashflowStatsSnapshot;
    const currency = statsData.currency ?? 'TTD';
    const months = Array.isArray(statsData.revenueByMonth)
      ? statsData.revenueByMonth.map((m) => Number(m.revenue ?? 0)).filter((v) => Number.isFinite(v) && v >= 0)
      : [];

    const recurringMonthlyInflow = recurringInvoices.reduce(
      (sum, r) => sum + this.host.toMonthlyRunRate(Number((r as any).amount ?? 0), r.frequency),
      0,
    );
    const historicalRevenueMean =
      months.length > 0
        ? months.reduce((a, b) => a + b, 0) / months.length
        : Math.max(0, Number(statsData.monthlyPaid ?? 0));
    const monthlyRevenueMean = Math.max(historicalRevenueMean, recurringMonthlyInflow);

    // Unbiased sample variance (n - 1) instead of population variance (n)
    const sampleVariance =
      months.length > 1
        ? months.reduce((acc, v) => acc + (v - historicalRevenueMean) ** 2, 0) / (months.length - 1)
        : 0;
    const revenueVolatility =
      months.length > 1 && historicalRevenueMean > 0
        ? Math.min(0.8, Math.max(0.05, Math.sqrt(sampleVariance) / historicalRevenueMean))
        : 0.25;

    // Real recorded expense monthly aggregation + active recurring expenses (NEVER fabricated 72% ratio)
    const expensesByMonth = new Map<string, number>();
    let totalRecordedExpenses90d = 0;
    for (const exp of recentExpenses) {
      const amt = Number(exp.amount ?? 0);
      if (!Number.isFinite(amt) || amt <= 0) continue;
      totalRecordedExpenses90d += amt;
      const d = new Date(exp.date);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      expensesByMonth.set(key, (expensesByMonth.get(key) ?? 0) + amt);
    }
    const expenseMonthValues = [...expensesByMonth.values()];
    const observedMonthlyExpenseMean =
      expenseMonthValues.length > 0 ? totalRecordedExpenses90d / Math.max(1, Math.min(3, expenseMonthValues.length)) : 0;
    const recurringMonthlyExpense = recurringExpenses.reduce(
      (sum, r) => sum + this.host.toMonthlyRunRate(Number(r.amount ?? 0), r.frequency),
      0,
    );
    const monthlyExpenseMean = Math.round(Math.max(observedMonthlyExpenseMean, recurringMonthlyExpense) * 100) / 100;
    const expenseBasis =
      expenseMonthValues.length > 0 && recurringMonthlyExpense > 0
        ? 'recorded_and_recurring_expenses'
        : expenseMonthValues.length > 0
          ? 'recorded_expenses_90d'
          : recurringMonthlyExpense > 0
            ? 'recurring_expenses'
            : 'no_recorded_expenses';

    const expenseVariance =
      expenseMonthValues.length > 1
        ? expenseMonthValues.reduce((acc, v) => acc + (v - observedMonthlyExpenseMean) ** 2, 0) /
          (expenseMonthValues.length - 1)
        : 0;
    const expenseVolatility =
      expenseMonthValues.length > 1 && observedMonthlyExpenseMean > 0
        ? Math.min(0.6, Math.max(0.05, Math.sqrt(expenseVariance) / observedMonthlyExpenseMean))
        : 0.1;

    // Honest net recorded cash basis (inflows minus recorded expenses over observed window, floored at 0 for runway input)
    const grossRecordedInflows = Number.isFinite(Number(statsData.totalRevenue))
      ? Math.max(0, Number(statsData.totalRevenue))
      : Math.max(0, Number(statsData.monthlyPaid ?? 0));
    const netRecordedCashPosition = Math.round((grossRecordedInflows - totalRecordedExpenses90d) * 100) / 100;
    const startingCash = Math.max(0, netRecordedCashPosition);
    const startingCashBasis =
      grossRecordedInflows > 0 || totalRecordedExpenses90d > 0
        ? 'net_recorded_inflows_minus_90d_expenses'
        : 'no_recorded_cash_history';

    const tenantSeed = this.host.deterministicTenantSeed(businessId, periodKey);

    // Seeded Engine E06 Monte Carlo simulation across 3-month (30/60/90 day) horizon
    const sim = simulateCashflowRunway({
      startingCash,
      monthlyRevenueMean: Math.round(monthlyRevenueMean * 100) / 100,
      monthlyRevenueVolatility: Number(revenueVolatility.toFixed(3)),
      monthlyExpenseMean,
      monthlyExpenseVolatility: Number(expenseVolatility.toFixed(3)),
      horizonMonths: 3,
      iterations: 2000,
      seed: tenantSeed,
    });

    const outstandingAmount = Number(statsData.outstandingAmount ?? 0);
    const overdueAmount = Number(statsData.overdueAmount ?? 0);
    const risks: string[] = [];
    if (overdueAmount > 0) {
      risks.push(`${currency} ${overdueAmount.toFixed(2)} in overdue receivables (${overdueInvoices.length} top overdue invoices)`);
    }
    if (expenseBasis === 'no_recorded_expenses') {
      risks.push('No expense records found in the last 90 days; forecast assumes zero recorded outflows until expenses are logged.');
    }
    if (months.length < 3) {
      risks.push(`Limited revenue history (${months.length} month(s)); volatility estimate has wider uncertainty.`);
    }

    return {
      summary: `Seeded Engine E06 Monte Carlo cashflow forecast (2,000 trials, expense basis: ${expenseBasis}): 90-day median ending cash ${currency} ${sim.endingCash.p50.toFixed(2)} (P10 ${sim.endingCash.p10.toFixed(2)}, P90 ${sim.endingCash.p90.toFixed(2)}), crunch probability ${(sim.cashCrunchProbability * 100).toFixed(1)}%.`,
      currency,
      inputBasis: {
        startingCashBasis,
        netRecordedCashPosition,
        expenseBasis,
        sampleRevenueMonths: months.length,
        monthlyRevenueMean: Math.round(monthlyRevenueMean * 100) / 100,
        monthlyExpenseMean,
        recurringMonthlyInflow: Math.round(recurringMonthlyInflow * 100) / 100,
        recurringMonthlyExpense: Math.round(recurringMonthlyExpense * 100) / 100,
        varianceMethod: 'sample_n_minus_1',
        simulationSeed: tenantSeed,
      },
      forecast: {
        day30: sim.monthlyMedianPath[0] ?? startingCash,
        day60: sim.monthlyMedianPath[1] ?? startingCash,
        day90: sim.monthlyMedianPath[2] ?? sim.endingCash.p50,
        p10: sim.endingCash.p10,
        p50: sim.endingCash.p50,
        p90: sim.endingCash.p90,
        cashCrunchProbability: sim.cashCrunchProbability,
        recommendedSafetyBuffer: sim.recommendedSafetyBuffer,
      },
      risks,
      opportunities: [
        `${recurringInvoices.length} active recurring billing schedules (${currency} ${recurringMonthlyInflow.toFixed(2)}/mo run rate)`,
        outstandingAmount > 0
          ? `Accelerating collection on ${currency} ${outstandingAmount.toFixed(2)} outstanding receivables improves 30-day runway`
          : 'Receivables are current; maintain reserve discipline',
      ],
      collectionPriority: overdueInvoices.map((inv) => ({
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        amount: Number(inv.total),
        dueDate: inv.dueDate ? new Date(inv.dueDate).toISOString() : null,
      })),
      engine: 'E06',
    };
  }

  async naturalLanguageSearch(businessId: string, query: string) {
    const start = Date.now();
    const sanitized = this.host.sanitizeAiInput(query, 500);

    const [products, invoices, quotes] = await Promise.all([
      this.host.db.product.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, category: true, isActive: true, currency: true, sku: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, invoiceNumber: true, status: true, total: true, currency: true,
          dueDate: true, paidAt: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.host.db.quote.findMany({
        where: { businessId, deletedAt: null },
        select: {
          id: true, quoteNumber: true, status: true, total: true, currency: true,
          expiryDate: true, createdAt: true,
          contact: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    const knownStatuses = {
      invoices: [...new Set(invoices.map(i => i.status))],
      quotes: [...new Set(quotes.map(q => q.status))],
    };
    const knownCategories = [...new Set(products.map(p => p.category).filter(Boolean))];

    const prompt = `You are a Commerce search translator for a Caribbean service business (TTD currency, Trinidad & Tobago).
Convert a natural language query into structured Commerce filter parameters.

Available data types: products, invoices, quotes

Product filter fields:
- type: "products"
- search: text search across name, SKU
- category: product category (known: ${knownCategories.join(', ') || 'SERVICE, PRODUCT, PACKAGE'})
- isActive: boolean
- priceMin: minimum price
- priceMax: maximum price
- sortBy: name|price|newest|oldest

Invoice filter fields:
- type: "invoices"
- search: text search across invoice number, contact name
- status: invoice status (known: ${knownStatuses.invoices.join(', ') || 'DRAFT, SENT, PAID, OVERDUE, VOID'})
- totalMin: minimum total
- totalMax: maximum total
- overdue: boolean (only overdue invoices)
- dateFrom: ISO date string
- dateTo: ISO date string
- sortBy: newest|oldest|amount|dueDate

Quote filter fields:
- type: "quotes"
- search: text search across quote number, contact name
- status: quote status (known: ${knownStatuses.quotes.join(', ') || 'DRAFT, SENT, ACCEPTED, REJECTED'})
- totalMin: minimum total
- totalMax: maximum total
- expired: boolean
- sortBy: newest|oldest|amount|expiryDate

Respond in valid JSON:
{
  "type": "products|invoices|quotes",
  "filters": { ... relevant filters only ... },
  "interpretation": "What you understood the user wants",
  "confidence": 0.9
}

Only include filters relevant to the query. Set irrelevant filters to null.`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'commerce_nl_search',
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: sanitized },
      ],
      maxTokens: 600,
      temperature: 0.2,
      outputCategory: 'general',
      responseMode: 'structured_json',
    });

    const duration = Date.now() - start;
    if (duration > 1000) this.host.logger.warn(`Commerce NL search took ${duration}ms`);

    try {
      const parsed = JSON.parse(result.content);
      const resultData = await this.executeNlSearch(businessId, parsed);
      return { ...parsed, results: resultData };
    } catch (err) { this.host.logger.warn(`[commerce-ai.service] non-fatal error: ${err instanceof Error ? err.message : String(err)}`);
      return { type: 'invoices', filters: {}, interpretation: result.content, confidence: 0, results: [] };
    }
  }

  async executeNlSearch(businessId: string, parsed: any) {
    const { type, filters } = parsed;
    if (!filters) return [];

    if (type === 'products') {
      const where: any = { businessId, deletedAt: null };
      if (filters.search) where.name = { contains: filters.search, mode: 'insensitive' };
      if (filters.category) where.category = filters.category;
      if (filters.isActive !== undefined && filters.isActive !== null) where.isActive = filters.isActive;
      if (filters.priceMin || filters.priceMax) {
        where.price = {};
        if (filters.priceMin) where.price.gte = Number(filters.priceMin);
        if (filters.priceMax) where.price.lte = Number(filters.priceMax);
      }
      const orderBy: any = {};
      if (filters.sortBy === 'price') orderBy.price = 'asc';
      else if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else orderBy.createdAt = 'desc';
      return this.host.db.product.findMany({ where, orderBy, take: 50 });
    }

    if (type === 'invoices') {
      const where: any = { businessId, deletedAt: null };
      if (filters.status) where.status = filters.status;
      if (filters.overdue) where.status = 'OVERDUE';
      if (filters.totalMin || filters.totalMax) {
        where.total = {};
        if (filters.totalMin) where.total.gte = Number(filters.totalMin);
        if (filters.totalMax) where.total.lte = Number(filters.totalMax);
      }
      if (filters.dateFrom || filters.dateTo) {
        where.createdAt = {};
        if (filters.dateFrom) where.createdAt.gte = new Date(filters.dateFrom);
        if (filters.dateTo) where.createdAt.lte = new Date(filters.dateTo);
      }
      const orderBy: any = {};
      if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else if (filters.sortBy === 'amount') orderBy.total = 'desc';
      else if (filters.sortBy === 'dueDate') orderBy.dueDate = 'asc';
      else orderBy.createdAt = 'desc';
      const rows = await this.host.db.invoice.findMany({
        where, orderBy, take: 50,
        include: { contact: { select: { id: true, firstName: true, lastName: true, email: true } } },
      });
      return rows.map((inv) => ({
        ...inv,
        subtotal: Number(inv.subtotal),
        taxAmount: inv.taxAmount != null ? Number(inv.taxAmount) : null,
        discountValue: inv.discountValue != null ? Number(inv.discountValue) : null,
        discountAmount: inv.discountAmount != null ? Number(inv.discountAmount) : null,
        total: Number(inv.total),
      }));
    }

    if (type === 'quotes') {
      const where: any = { businessId, deletedAt: null };
      if (filters.status) where.status = filters.status;
      if (filters.expired) {
        where.expiryDate = { lt: new Date() };
        where.status = { not: 'ACCEPTED' };
      }
      if (filters.totalMin || filters.totalMax) {
        where.total = {};
        if (filters.totalMin) where.total.gte = Number(filters.totalMin);
        if (filters.totalMax) where.total.lte = Number(filters.totalMax);
      }
      const orderBy: any = {};
      if (filters.sortBy === 'oldest') orderBy.createdAt = 'asc';
      else if (filters.sortBy === 'amount') orderBy.total = 'desc';
      else if (filters.sortBy === 'expiryDate') orderBy.expiryDate = 'asc';
      else orderBy.createdAt = 'desc';
      const rows = await this.host.db.quote.findMany({
        where, orderBy, take: 50,
        include: { contact: { select: { id: true, firstName: true, lastName: true, email: true } } },
      });
      return rows.map((q) => ({
        ...q,
        subtotal: Number(q.subtotal),
        taxAmount: q.taxAmount != null ? Number(q.taxAmount) : null,
        discountValue: q.discountValue != null ? Number(q.discountValue) : null,
        discountAmount: q.discountAmount != null ? Number(q.discountAmount) : null,
        total: Number(q.total),
      }));
    }

    return [];
  }

  async productHealthScan(businessId: string) {
    const start = Date.now();
    const products = await this.host.db.product.findMany({
      where: { businessId, deletedAt: null },
      select: {
        id: true, name: true, price: true, category: true, isActive: true,
        currency: true, description: true, sku: true, imageUrl: true, createdAt: true, updatedAt: true,
      },
    });

    const invoiceItems = await this.host.db.invoiceItem.findMany({
      where: { invoice: { businessId, deletedAt: null }, productId: { not: null } },
      select: { productId: true, quantity: true, total: true },
    });

    const salesByProduct = new Map<string, { count: number; totalRevenue: number }>();
    invoiceItems.forEach((item) => {
      if (!item.productId) return;
      const existing = salesByProduct.get(item.productId) ?? { count: 0, totalRevenue: 0 };
      existing.count += item.quantity;
      existing.totalRevenue += Number(item.total);
      salesByProduct.set(item.productId, existing);
    });

    const issues: Array<{ productId: string; productName: string; issue: string; severity: 'high' | 'medium' | 'low'; suggestion: string }> = [];
    const now = new Date();

    for (const p of products) {
      const sales = salesByProduct.get(p.id);
      if (!p.description || p.description.trim().length < 10) {
        issues.push({ productId: p.id, productName: p.name, issue: 'Missing or short description', severity: 'medium', suggestion: 'Add a detailed description to improve client understanding and AI recommendations.' });
      }
      if (!p.imageUrl) {
        issues.push({ productId: p.id, productName: p.name, issue: 'No product image', severity: 'low', suggestion: 'Add an image to make the product more appealing in quotes and invoices.' });
      }
      if (!p.sku) {
        issues.push({ productId: p.id, productName: p.name, issue: 'No SKU assigned', severity: 'low', suggestion: 'Assign a SKU for better inventory tracking and searchability.' });
      }
      if (Number(p.price) <= 0) {
        issues.push({ productId: p.id, productName: p.name, issue: 'Zero or negative price', severity: 'high', suggestion: 'Set a valid price to enable invoicing.' });
      }
      if (!sales || sales.count === 0) {
        const daysSinceCreated = Math.floor((now.getTime() - new Date(p.createdAt).getTime()) / 86400000);
        if (daysSinceCreated > 30) {
          issues.push({ productId: p.id, productName: p.name, issue: `No sales in ${daysSinceCreated} days`, severity: 'high', suggestion: 'Consider promoting this product, adjusting pricing, or bundling it with popular items.' });
        }
      }
      if (!p.isActive) {
        issues.push({ productId: p.id, productName: p.name, issue: 'Product is inactive', severity: 'medium', suggestion: 'Reactivate if still offered, or archive if discontinued.' });
      }
      const daysSinceUpdate = Math.floor((now.getTime() - new Date(p.updatedAt).getTime()) / 86400000);
      if (daysSinceUpdate > 180) {
        issues.push({ productId: p.id, productName: p.name, issue: `Pricing not reviewed in ${daysSinceUpdate} days`, severity: 'medium', suggestion: 'Review pricing to account for inflation and market changes.' });
      }
    }

    const totalProducts = products.length;
    const activeProducts = products.filter(p => p.isActive).length;
    const productsWithSales = salesByProduct.size;
    const healthScore = totalProducts === 0 ? 100 : Math.max(0, Math.min(100,
      100 - (issues.filter(i => i.severity === 'high').length * 15)
          - (issues.filter(i => i.severity === 'medium').length * 5)
          - (issues.filter(i => i.severity === 'low').length * 2)
    ));

    const duration = Date.now() - start;
    if (duration > 1000) this.host.logger.warn(`Product health scan took ${duration}ms`);

    return {
      healthScore,
      healthLabel: healthScore >= 80 ? 'excellent' : healthScore >= 60 ? 'good' : healthScore >= 40 ? 'fair' : 'needs_attention',
      summary: {
        totalProducts,
        activeProducts,
        inactiveProducts: totalProducts - activeProducts,
        productsWithSales,
        productsWithoutSales: totalProducts - productsWithSales,
      },
      issues: issues.sort((a, b) => {
        const sev = { high: 0, medium: 1, low: 2 };
        return sev[a.severity] - sev[b.severity];
      }),
      issueCount: { high: issues.filter(i => i.severity === 'high').length, medium: issues.filter(i => i.severity === 'medium').length, low: issues.filter(i => i.severity === 'low').length },
    };
  }
}
