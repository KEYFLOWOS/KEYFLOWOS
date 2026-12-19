import { AiUsageService } from '../ai-usage.service';
import { BusinessGraphService } from '../business-graph.service';
import type { PrismaService } from '../../../core/prisma/prisma.service';
import { type RevenueDataPoint, type ClientProfitability, type ServicePerformance, type SeasonalBucket, type InvoiceRow, type ExpenseRow, type BookingRow, type ServiceRow } from '../strategic-intelligence.service';

export interface StrategicIntelligenceScansHost {
  readonly db: PrismaService['client'];
  readonly businessGraph: BusinessGraphService;
  buildMonthlyRevenue(invoices: InvoiceRow[], months: number): RevenueDataPoint[];
  estimateRecurringRevenue(recurring: InvoiceRow[]): number;
  buildForecastContext(monthlyData: RevenueDataPoint[], recurringMonthly: number, avgMonthlyExpenses: number, snapshot: { revenue: { outstandingAmount: number; outstandingCount: number; overdueAmount: number; overdueCount: number; monthlyRevenue: number }; bookings: { upcomingCount: number } }, horizonDays: number): string;
  readonly aiUsage: AiUsageService;
  revenueForecastPrompt(context: string, horizonDays: number): string;
  parseAiJson<T extends Record<string, unknown>>(content: string, fallback: T, label: string): T;
  computeClientProfitability(invoices: InvoiceRow[], expenses: ExpenseRow[]): ClientProfitability[];
  computeServicePerformance(invoices: InvoiceRow[], services: ServiceRow[]): ServicePerformance[];
  summarizeExpenseCategories(expenses: ExpenseRow[]): string;
  profitabilityPrompt(context: string): string;
  pricingAdvisorPrompt(context: string): string;
  buildSeasonalBuckets(invoices: InvoiceRow[], bookings: BookingRow[]): SeasonalBucket[];
  seasonalPatternPrompt(context: string): string;
  opportunityScanPrompt(context: string): string;
  riskScanPrompt(context: string): string;
  weeklyPlanPrompt(context: string): string;
  getStrategicDashboard(businessId: string): Promise<any>;
}

export class StrategicIntelligenceScansDelegate {
  constructor(private readonly host: StrategicIntelligenceScansHost) {}

  async forecastRevenue(businessId: string, options?: { horizonDays?: number }) {
    const horizonDays = options?.horizonDays ?? 90;
    const now = new Date();
    const lookbackMonths = 12;
    const lookbackDate = new Date(now);
    lookbackDate.setMonth(lookbackDate.getMonth() - lookbackMonths);

    const [invoices, recurringInvoices, expenses, snapshot] = await Promise.all([
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null, createdAt: { gte: lookbackDate } },
        select: {
          id: true, total: true, status: true, currency: true,
          createdAt: true, paidAt: true, dueDate: true,
          contact: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.host.db.recurringInvoice.findMany({
        where: { businessId, status: 'ACTIVE', deletedAt: null },
        select: { name: true, frequency: true, nextRunDate: true },
        take: 30,
      }),
      this.host.db.expense.aggregate({
        where: { businessId, deletedAt: null, date: { gte: lookbackDate } },
        _sum: { amount: true },
        _count: true,
      }),
      this.host.businessGraph.getSnapshot(businessId),
    ]);

    const monthlyData = this.host.buildMonthlyRevenue(invoices, lookbackMonths);
    const recurringMonthly = this.host.estimateRecurringRevenue(recurringInvoices);
    const avgMonthlyExpenses = (Number(expenses._sum.amount) || 0) / Math.max(1, lookbackMonths);

    const contextBlock = this.host.buildForecastContext(monthlyData, recurringMonthly, avgMonthlyExpenses, snapshot, horizonDays);

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_revenue_forecast',
      messages: [
        { role: 'system', content: this.host.revenueForecastPrompt(contextBlock, horizonDays) },
        { role: 'user', content: `Forecast revenue for the next ${horizonDays} days with confidence intervals.` },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      currentMonthlyRun: 0,
      projectedMonthlyAvg: 0,
      periods: [],
      confidenceLevel: 'low',
      trend: 'stable',
      assumptions: [],
      risks: [],
      recurringRevenue: recurringMonthly,
      recommendations: [],
    }, 'forecastRevenue');
  }

  async analyzeProfitability(businessId: string) {
    const now = new Date();
    const sixMonthsAgo = new Date(now);
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const [invoices, expenses, projects, services] = await Promise.all([
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null, status: 'PAID', paidAt: { gte: sixMonthsAgo } },
        select: {
          id: true, total: true, paidAt: true,
          contact: { select: { id: true, firstName: true, lastName: true } },
          items: { select: { productId: true, description: true, total: true, quantity: true } },
        },
      }),
      this.host.db.expense.findMany({
        where: { businessId, deletedAt: null, date: { gte: sixMonthsAgo } },
        select: {
          amount: true, date: true, vendor: true,
          category: { select: { name: true } },
          projectId: true, contactId: true,
        },
      }),
      this.host.db.project.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, status: true, priority: true, contactId: true, dueDate: true },
        take: 50,
      }),
      this.host.db.service.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, duration: true },
        take: 30,
      }),
    ]);

    const clientProfitability = this.host.computeClientProfitability(invoices, expenses);
    const totalRevenue = invoices.reduce((s, i) => s + Number(i.total), 0);
    const totalExpenses = expenses.reduce((s, e) => s + Number(e.amount), 0);
    const grossProfit = totalRevenue - totalExpenses;
    const grossMarginPct = totalRevenue > 0 ? (grossProfit / totalRevenue) * 100 : 0;

    const servicePerformance = this.host.computeServicePerformance(invoices, services);

    const contextBlock = `PROFITABILITY ANALYSIS — Last 6 Months
Total Revenue: $${totalRevenue.toFixed(2)} TTD
Total Expenses: $${totalExpenses.toFixed(2)} TTD
Gross Profit: $${grossProfit.toFixed(2)} TTD
Gross Margin: ${grossMarginPct.toFixed(1)}%
Invoice Count: ${invoices.length}

TOP CLIENTS BY REVENUE (with direct expense allocation):
${clientProfitability.slice(0, 10).map(c => `  ${c.name}: Revenue $${c.totalRevenue.toFixed(0)} | Direct Expenses $${c.directExpenses.toFixed(0)} | Net $${(c.totalRevenue - c.directExpenses).toFixed(0)} (${c.invoiceCount} invoices, avg $${c.avgInvoiceValue.toFixed(0)})`).join('\n')}

SERVICE PERFORMANCE (from invoice items):
${servicePerformance.map(s => `  ${s.name}: $${s.totalRevenue.toFixed(0)} revenue | ${s.unitsSold} units | Effective hourly: $${s.effectiveHourlyRate.toFixed(0)} | Utilization: ${s.transactionCount} transactions`).join('\n') || '  No service-level data'}

EXPENSE CATEGORIES:
${this.host.summarizeExpenseCategories(expenses)}

PROJECTS (${projects.length}):
${projects.slice(0, 10).map(p => `  ${p.name} — status: ${p.status}, priority: ${p.priority ?? 'NORMAL'}, due: ${p.dueDate ? new Date(p.dueDate).toISOString().split('T')[0] : 'no date'}`).join('\n')}

SERVICES CATALOG (${services.length}):
${services.slice(0, 10).map(s => `  ${s.name} — listed at $${s.price}, ${s.duration}min`).join('\n')}`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_profitability',
      messages: [
        { role: 'system', content: this.host.profitabilityPrompt(contextBlock) },
        { role: 'user', content: 'Analyze profitability by client, service, and overall business.' },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      grossMarginPct,
      grossProfit,
      totalRevenue,
      totalExpenses,
      netMarginEstimate: grossMarginPct,
      clientBreakdown: [],
      serviceBreakdown: [],
      expenseInsights: [],
      recommendations: [],
      concentrationRisk: 'unknown',
      concentrationDetail: '',
    }, 'analyzeProfitability');
  }

  async advisePricing(businessId: string) {
    const now = new Date();
    const threeMonthsAgo = new Date(now);
    threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);

    const [services, products, invoiceItems, bookings] = await Promise.all([
      this.host.db.service.findMany({
        where: { businessId, deletedAt: null },
        select: { id: true, name: true, price: true, duration: true, description: true },
      }),
      this.host.db.product.findMany({
        where: { businessId, deletedAt: null, isActive: true },
        select: { id: true, name: true, price: true, category: true, currency: true },
        take: 50,
      }),
      this.host.db.invoiceItem.findMany({
        where: {
          invoice: { businessId, deletedAt: null, createdAt: { gte: threeMonthsAgo } },
        },
        select: { productId: true, description: true, unitPrice: true, quantity: true, total: true },
      }),
      this.host.db.booking.count({
        where: { businessId, deletedAt: null, startTime: { gte: threeMonthsAgo } },
      }),
    ]);

    const salesByProduct = new Map<string, { count: number; revenue: number; units: number }>();
    for (const item of invoiceItems) {
      const key = item.productId || item.description || 'unknown';
      const existing = salesByProduct.get(key) ?? { count: 0, revenue: 0, units: 0 };
      existing.count++;
      existing.revenue += Number(item.total);
      existing.units += item.quantity;
      salesByProduct.set(key, existing);
    }

    const contextBlock = `PRICING ANALYSIS — Caribbean Service Business (TTD)

SERVICES (${services.length}):
${services.map(s => {
  const hourlyRate = s.duration > 0 ? (Number(s.price) / (s.duration / 60)).toFixed(0) : 'N/A';
  return `  ${s.name} | $${s.price} | ${s.duration}min | Effective hourly: $${hourlyRate}${s.description ? ` | ${s.description.slice(0, 50)}` : ''}`;
}).join('\n')}

PRODUCTS (${products.length}):
${products.map(p => {
  const sales = salesByProduct.get(p.id);
  return `  ${p.name} | $${p.price} ${p.currency} | Sales: ${sales ? `${sales.units} units, $${sales.revenue.toFixed(0)}` : 'no recent sales'}`;
}).join('\n')}

DEMAND SIGNALS:
Total invoice line items (3mo): ${invoiceItems.length}
Bookings (3mo): ${bookings}
Total item revenue (3mo): $${invoiceItems.reduce((s, i) => s + Number(i.total), 0).toFixed(0)}`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_pricing_advisor',
      messages: [
        { role: 'system', content: this.host.pricingAdvisorPrompt(contextBlock) },
        { role: 'user', content: 'Advise on optimal pricing strategy across all my services and products.' },
      ],
      maxTokens: 2000,
      temperature: 0.4,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      serviceRecommendations: [],
      productRecommendations: [],
      overallStrategy: '',
      quickWins: [],
      bundleOpportunities: [],
      pricingPrinciples: [],
    }, 'advisePricing');
  }

  async detectSeasonalPatterns(businessId: string) {
    const now = new Date();
    const twoYearsAgo = new Date(now);
    twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);

    const [invoices, bookings, expenses] = await Promise.all([
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null, createdAt: { gte: twoYearsAgo } },
        select: { total: true, status: true, createdAt: true },
        orderBy: { createdAt: 'asc' },
      }),
      this.host.db.booking.findMany({
        where: { businessId, deletedAt: null, startTime: { gte: twoYearsAgo } },
        select: { startTime: true, status: true },
        orderBy: { startTime: 'asc' },
      }),
      this.host.db.expense.findMany({
        where: { businessId, deletedAt: null, date: { gte: twoYearsAgo } },
        select: { amount: true, date: true },
        orderBy: { date: 'asc' },
      }),
    ]);

    const seasonalBuckets = this.host.buildSeasonalBuckets(invoices, bookings);

    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];

    const contextBlock = `SEASONAL PATTERN DATA — Caribbean Business (Trinidad & Tobago)

MONTHLY REVENUE AVERAGES (up to 2 years):
${seasonalBuckets.map(b => `  ${b.monthName}: Avg Revenue $${b.avgRevenue.toFixed(0)}, Avg Bookings ${b.avgBookings.toFixed(0)} (${b.dataPoints} data points)`).join('\n')}

TOTAL DATA:
Invoices analyzed: ${invoices.length}
Bookings analyzed: ${bookings.length}
Expenses analyzed: ${expenses.length}

LOCAL CONTEXT:
Trinidad & Tobago seasonal factors: Carnival season (Feb-Mar), back-to-school (Aug-Sep), Christmas/holiday season (Nov-Dec), hurricane season (Jun-Nov), Divali season (Oct-Nov).`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_seasonal_patterns',
      messages: [
        { role: 'system', content: this.host.seasonalPatternPrompt(contextBlock) },
        { role: 'user', content: 'Identify seasonal patterns, peak periods, and slow periods in my business data.' },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      peakMonths: [],
      slowMonths: [],
      patterns: [],
      recommendations: [],
      monthlyData: seasonalBuckets,
      localFactors: [],
    }, 'detectSeasonalPatterns');
  }

  async scanOpportunities(businessId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const sixtyDaysAgo = new Date(now);
    sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

    const [
      staleLeads,
      recentPaidInvoices,
      acceptedQuotes,
      pendingQuotes,
      topClients,
      products,
      snapshot,
    ] = await Promise.all([
      this.host.db.contact.findMany({
        where: {
          businessId, deletedAt: null,
          status: 'LEAD',
          createdAt: { lt: thirtyDaysAgo },
        },
        select: { id: true, firstName: true, lastName: true, email: true, createdAt: true },
        take: 20,
      }),
      this.host.db.invoice.findMany({
        where: { businessId, deletedAt: null, status: 'PAID', paidAt: { gte: thirtyDaysAgo } },
        select: {
          total: true,
          contact: { select: { id: true, firstName: true, lastName: true } },
        },
        take: 30,
      }),
      this.host.db.quote.count({
        where: { businessId, deletedAt: null, status: 'ACCEPTED', createdAt: { gte: sixtyDaysAgo } },
      }),
      this.host.db.quote.findMany({
        where: { businessId, deletedAt: null, status: { in: ['DRAFT', 'SENT'] } },
        select: {
          id: true, total: true, quoteNumber: true, createdAt: true,
          contact: { select: { firstName: true, lastName: true } },
        },
        take: 15,
      }),
      this.host.db.invoice.groupBy({
        by: ['contactId'],
        where: { businessId, deletedAt: null, status: 'PAID' },
        _sum: { total: true },
        _count: true,
        orderBy: { _sum: { total: 'desc' } },
        take: 10,
      }),
      this.host.db.product.findMany({
        where: { businessId, deletedAt: null, isActive: true },
        select: { id: true, name: true, price: true },
        take: 30,
      }),
      this.host.businessGraph.getSnapshot(businessId),
    ]);

    const contextBlock = `OPPORTUNITY SCAN — Business Data

STALE LEADS (${staleLeads.length} leads untouched 30+ days):
${staleLeads.slice(0, 10).map(l => `  ${l.firstName ?? ''} ${l.lastName ?? ''} (${l.email ?? 'no email'}) — created ${l.createdAt.toISOString().split('T')[0]}`).join('\n') || '  None'}

RECENT PAID INVOICES (${recentPaidInvoices.length}):
${recentPaidInvoices.slice(0, 10).map(i => `  $${Number(i.total).toFixed(0)} — ${i.contact ? `${i.contact.firstName ?? ''} ${i.contact.lastName ?? ''}`.trim() : 'unknown'}`).join('\n') || '  None'}

PENDING QUOTES (${pendingQuotes.length}, total value: $${pendingQuotes.reduce((s, q) => s + Number(q.total), 0).toFixed(0)}):
${pendingQuotes.slice(0, 10).map(q => `  #${q.quoteNumber} $${Number(q.total).toFixed(0)} — ${q.contact ? `${q.contact.firstName ?? ''} ${q.contact.lastName ?? ''}`.trim() : 'unknown'}`).join('\n') || '  None'}

ACCEPTED QUOTES (last 60 days): ${acceptedQuotes}

TOP CLIENTS BY LIFETIME VALUE:
${topClients.slice(0, 5).map(c => `  Contact ${c.contactId}: $${Number(c._sum.total).toFixed(0)} (${c._count} invoices)`).join('\n')}

ACTIVE PRODUCTS: ${products.length}
STOREFRONT: ${snapshot.storefront.activeProductCount} active products

BUSINESS HEALTH:
Revenue collected: $${snapshot.revenue.totalCollected.toFixed(0)}
Outstanding: $${snapshot.revenue.outstandingAmount.toFixed(0)}
Overdue: ${snapshot.revenue.overdueCount} invoices ($${snapshot.revenue.overdueAmount.toFixed(0)})
Momentum Score: ${snapshot.momentumScore}/100`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_opportunity_scan',
      messages: [
        { role: 'system', content: this.host.opportunityScanPrompt(contextBlock) },
        { role: 'user', content: 'Scan for growth opportunities, upsells, neglected leads, and revenue potential.' },
      ],
      maxTokens: 2000,
      temperature: 0.4,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      opportunities: [],
      quickWins: [],
      neglectedLeads: staleLeads.length,
      pendingQuoteValue: pendingQuotes.reduce((s, q) => s + Number(q.total), 0),
      priority: 'medium',
      totalPotentialValue: 0,
      reactivationTargets: [],
      recommendations: [],
    }, 'scanOpportunities');
  }

  async scanRisks(businessId: string) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [
      overdueInvoices,
      overdueCount,
      recentCancellations,
      inactiveContacts,
      expenseSpike,
      snapshot,
    ] = await Promise.all([
      this.host.db.invoice.findMany({
        where: {
          businessId, deletedAt: null,
          status: { in: ['SENT', 'DRAFT'] },
          dueDate: { lt: now },
        },
        select: {
          id: true, invoiceNumber: true, total: true, dueDate: true,
          contact: { select: { firstName: true, lastName: true } },
        },
        orderBy: { dueDate: 'asc' },
        take: 20,
      }),
      this.host.db.invoice.count({
        where: { businessId, deletedAt: null, status: { in: ['SENT', 'DRAFT'] }, dueDate: { lt: now } },
      }),
      this.host.db.booking.count({
        where: { businessId, deletedAt: null, status: 'CANCELLED', startTime: { gte: thirtyDaysAgo } },
      }),
      this.host.db.contact.count({
        where: {
          businessId, deletedAt: null,
          status: { in: ['ACTIVE', 'LEAD'] },
          updatedAt: { lt: thirtyDaysAgo },
        },
      }),
      this.host.db.expense.aggregate({
        where: { businessId, deletedAt: null, date: { gte: thirtyDaysAgo } },
        _sum: { amount: true },
        _count: true,
      }),
      this.host.businessGraph.getSnapshot(businessId),
    ]);

    const overdueTotal = overdueInvoices.reduce((s, i) => s + Number(i.total), 0);

    const contextBlock = `RISK SCAN — Business Health Assessment

OVERDUE INVOICES (${overdueCount} total, $${overdueTotal.toFixed(0)} at risk):
${overdueInvoices.slice(0, 10).map(i => {
  const daysPast = Math.floor((now.getTime() - new Date(i.dueDate!).getTime()) / 86400000);
  const name = i.contact ? `${i.contact.firstName ?? ''} ${i.contact.lastName ?? ''}`.trim() : 'unknown';
  return `  #${i.invoiceNumber} $${Number(i.total).toFixed(0)} — ${daysPast} days overdue — ${name}`;
}).join('\n') || '  None'}

CANCELLATIONS (last 30 days): ${recentCancellations}
INACTIVE CONTACTS (30+ days no activity): ${inactiveContacts}

EXPENSE PRESSURE:
Last 30 days: $${(Number(expenseSpike._sum.amount) || 0).toFixed(0)} across ${expenseSpike._count} entries

BUSINESS SNAPSHOT:
Outstanding revenue: $${snapshot.revenue.outstandingAmount.toFixed(0)}
Monthly revenue: $${snapshot.revenue.monthlyRevenue.toFixed(0)}
Active projects: ${snapshot.projects.activeCount}
Overdue tasks: ${snapshot.projects.overdueTaskCount}
Momentum: ${snapshot.momentumScore}/100`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_risk_scan',
      messages: [
        { role: 'system', content: this.host.riskScanPrompt(contextBlock) },
        { role: 'user', content: 'Scan for business risks: cash flow threats, churn signals, overdue cascades, operational gaps.' },
      ],
      maxTokens: 2000,
      temperature: 0.3,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      riskLevel: 'medium',
      riskScore: 0,
      risks: [],
      mitigations: [],
      overdueTotal,
      overdueCount,
      urgentActions: [],
      cashFlowHealth: 'watch',
    }, 'scanRisks');
  }

  async generateWeeklyPlan(businessId: string) {
    const now = new Date();
    const endOfWeek = new Date(now);
    endOfWeek.setDate(endOfWeek.getDate() + 7);
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      upcomingBookings,
      overdueInvoices,
      pendingQuotes,
      activeTasks,
      staleLeads,
      draftPosts,
      scheduledPosts,
      activeProjects,
      recentExpenses,
      monthRevenue,
      snapshot,
    ] = await Promise.all([
      this.host.db.booking.findMany({
        where: {
          businessId, deletedAt: null,
          startTime: { gte: now, lte: endOfWeek },
          status: { not: 'CANCELLED' },
        },
        select: { startTime: true, endTime: true, status: true, notes: true },
        orderBy: { startTime: 'asc' },
        take: 30,
      }),
      this.host.db.invoice.findMany({
        where: {
          businessId, deletedAt: null,
          status: { in: ['SENT', 'DRAFT'] },
          dueDate: { lt: now },
        },
        select: { invoiceNumber: true, total: true, dueDate: true },
        take: 10,
      }),
      this.host.db.quote.findMany({
        where: { businessId, deletedAt: null, status: { in: ['DRAFT', 'SENT'] } },
        select: { quoteNumber: true, total: true, expiryDate: true },
        take: 10,
      }),
      this.host.db.contactTask.findMany({
        where: {
          contact: { businessId },
          status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
        select: { title: true, dueDate: true, priority: true, status: true },
        orderBy: { dueDate: 'asc' },
        take: 20,
      }),
      this.host.db.contact.count({
        where: {
          businessId, deletedAt: null,
          status: 'LEAD',
          createdAt: { lt: thirtyDaysAgo },
        },
      }),
      this.host.db.socialPost.count({
        where: { businessId, deletedAt: null, status: 'DRAFT' },
      }),
      this.host.db.socialPost.count({
        where: { businessId, deletedAt: null, status: 'SCHEDULED' },
      }),
      this.host.db.project.findMany({
        where: { businessId, deletedAt: null, status: { in: ['IN_PROGRESS', 'ACTIVE'] } },
        select: { id: true, name: true, status: true, dueDate: true, contactId: true },
        take: 10,
      }),
      this.host.db.expense.aggregate({
        where: { businessId, deletedAt: null, date: { gte: startOfMonth } },
        _sum: { amount: true },
        _count: true,
      }),
      this.host.db.invoice.aggregate({
        where: { businessId, deletedAt: null, status: 'PAID', paidAt: { gte: startOfMonth } },
        _sum: { total: true },
      }),
      this.host.businessGraph.getSnapshot(businessId),
    ]);

    const monthlyRevSoFar = Number(monthRevenue._sum.total) || 0;
    const monthlyExpSoFar = Number(recentExpenses._sum.amount) || 0;

    const contextBlock = `WEEKLY PLANNING — Week of ${now.toISOString().split('T')[0]}

REVENUE TARGETS:
Month-to-date revenue: $${monthlyRevSoFar.toFixed(0)} TTD
Month-to-date expenses: $${monthlyExpSoFar.toFixed(0)} TTD
Net margin so far: $${(monthlyRevSoFar - monthlyExpSoFar).toFixed(0)} TTD

UPCOMING BOOKINGS THIS WEEK (${upcomingBookings.length}):
${upcomingBookings.slice(0, 15).map(b => {
  const day = new Date(b.startTime).toLocaleDateString('en-TT', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = new Date(b.startTime).toLocaleTimeString('en-TT', { hour: '2-digit', minute: '2-digit' });
  return `  ${day} ${time} — ${b.notes || 'No description'}`;
}).join('\n') || '  No bookings this week'}

OVERDUE INVOICES TO CHASE (${overdueInvoices.length}):
${overdueInvoices.map(i => `  #${i.invoiceNumber} $${Number(i.total).toFixed(0)} — due ${i.dueDate ? new Date(i.dueDate).toISOString().split('T')[0] : 'unknown'}`).join('\n') || '  None'}

PENDING QUOTES TO FOLLOW UP (${pendingQuotes.length}):
${pendingQuotes.map(q => `  #${q.quoteNumber} $${Number(q.total).toFixed(0)} — expires ${q.expiryDate ? new Date(q.expiryDate).toISOString().split('T')[0] : 'no expiry'}`).join('\n') || '  None'}

OPEN TASKS (${activeTasks.length}):
${activeTasks.slice(0, 10).map(t => `  ${t.title} — ${t.priority ?? 'normal'} priority — due ${t.dueDate ? new Date(t.dueDate).toISOString().split('T')[0] : 'no date'}`).join('\n') || '  None'}

CONTENT SCHEDULE:
Draft posts ready to publish: ${draftPosts}
Scheduled posts this week: ${scheduledPosts}

ACTIVE PROJECTS & MILESTONES (${activeProjects.length}):
${activeProjects.map(p => `  ${p.name} — ${p.status} — due ${p.dueDate ? new Date(p.dueDate).toISOString().split('T')[0] : 'no date'}`).join('\n') || '  No active projects'}

EXPENSE REVIEW:
Expenses this month: $${monthlyExpSoFar.toFixed(0)} across ${recentExpenses._count} entries

OUTREACH OPPORTUNITIES:
Stale leads to re-engage: ${staleLeads}

BUSINESS MOMENTUM: ${snapshot.momentumScore}/100`;

    const result = await this.host.aiUsage.callAi({
      businessId,
      feature: 'strategic_weekly_plan',
      messages: [
        { role: 'system', content: this.host.weeklyPlanPrompt(contextBlock) },
        { role: 'user', content: 'Generate a structured weekly plan prioritizing revenue, client engagement, and operational tasks.' },
      ],
      maxTokens: 2000,
      temperature: 0.4,
      outputCategory: 'reports',
      responseMode: 'structured_json',
    });

    return this.host.parseAiJson(result.content, {
      summary: result.content,
      weekOf: now.toISOString().split('T')[0],
      topPriorities: [],
      dailyFocus: [],
      revenueActions: [],
      clientActions: [],
      contentPlan: [],
      projectMilestones: [],
      expenseReview: { monthToDate: monthlyExpSoFar, action: '' },
      operationalTasks: [],
      weeklyGoal: '',
    }, 'generateWeeklyPlan');
  }

  async getStrategicActions(businessId: string): Promise<Array<{
    type: string;
    title: string;
    description: string;
    priority: 'high' | 'medium' | 'low';
    category: 'revenue' | 'risk' | 'opportunity' | 'operational';
    estimatedValue?: number;
  }>> {
    const dashboard = await this.host.getStrategicDashboard(businessId);
    const actions: Array<{
      type: string;
      title: string;
      description: string;
      priority: 'high' | 'medium' | 'low';
      category: 'revenue' | 'risk' | 'opportunity' | 'operational';
      estimatedValue?: number;
    }> = [];

    if (dashboard.overdueInvoices > 0) {
      actions.push({
        type: 'collect_overdue',
        title: `Collect ${dashboard.overdueInvoices} overdue invoices`,
        description: `$${dashboard.overdueAmount.toFixed(0)} TTD at risk across ${dashboard.overdueInvoices} overdue invoices. Follow up today.`,
        priority: 'high',
        category: 'revenue',
        estimatedValue: dashboard.overdueAmount,
      });
    }

    if (dashboard.pendingQuotes > 0) {
      actions.push({
        type: 'convert_quotes',
        title: `Follow up on ${dashboard.pendingQuotes} pending quotes`,
        description: `$${dashboard.pendingQuoteValue.toFixed(0)} TTD in pending quotes. Convert to revenue.`,
        priority: dashboard.pendingQuoteValue > dashboard.monthlyRevenue * 0.2 ? 'high' : 'medium',
        category: 'opportunity',
        estimatedValue: dashboard.pendingQuoteValue,
      });
    }

    if (dashboard.staleLeads > 0) {
      actions.push({
        type: 're_engage_leads',
        title: `Re-engage ${dashboard.staleLeads} stale leads`,
        description: `${dashboard.staleLeads} leads have gone cold (30+ days). Send a check-in message.`,
        priority: dashboard.staleLeads > 10 ? 'high' : 'medium',
        category: 'opportunity',
      });
    }

    if (dashboard.overdueTaskCount > 0) {
      actions.push({
        type: 'clear_overdue_tasks',
        title: `Clear ${dashboard.overdueTaskCount} overdue project tasks`,
        description: `${dashboard.overdueTaskCount} tasks across ${dashboard.activeProjects} projects are overdue. Review and update.`,
        priority: dashboard.overdueTaskCount > 5 ? 'high' : 'medium',
        category: 'operational',
      });
    }

    if (dashboard.momentumScore < 40) {
      actions.push({
        type: 'boost_momentum',
        title: 'Business momentum is low',
        description: `Momentum score: ${dashboard.momentumScore}/100. Focus on revenue-generating activities and client engagement.`,
        priority: 'high',
        category: 'risk',
      });
    }

    if (dashboard.utilizationRate < 30 && dashboard.upcomingBookings < 3) {
      actions.push({
        type: 'fill_schedule',
        title: 'Schedule is underutilized',
        description: `Utilization at ${dashboard.utilizationRate.toFixed(0)}% with only ${dashboard.upcomingBookings} upcoming bookings. Promote availability.`,
        priority: 'medium',
        category: 'opportunity',
      });
    }

    actions.sort((a, b) => {
      const prio = { high: 0, medium: 1, low: 2 };
      return prio[a.priority] - prio[b.priority];
    });

    return actions;
  }
}
