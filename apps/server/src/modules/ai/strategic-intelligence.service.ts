import { Logger as __KfNfLogger } from '@nestjs/common';
import { Injectable, Logger, Inject } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiUsageService } from './ai-usage.service';
import { BusinessGraphService } from './business-graph.service';
import { StrategicIntelligenceScansDelegate, type StrategicIntelligenceScansHost } from './delegates/strategic-intelligence-scans.delegate';
import { StrategicIntelligencePromptsDelegate, type StrategicIntelligencePromptsHost } from './delegates/strategic-intelligence-prompts.delegate';

const __kfNfLogger = new __KfNfLogger('NonFatalError');

export interface RevenueDataPoint {
  month: string;
  revenue: number;
  invoiceCount: number;
  paidCount: number;
}

export interface ClientProfitability {
  contactId: string;
  name: string;
  totalRevenue: number;
  directExpenses: number;
  invoiceCount: number;
  avgInvoiceValue: number;
  lastActivityDate: Date | null;
}

export interface ServicePerformance {
  name: string;
  totalRevenue: number;
  unitsSold: number;
  transactionCount: number;
  effectiveHourlyRate: number;
}

export interface SeasonalBucket {
  month: number;
  monthName: string;
  avgRevenue: number;
  avgBookings: number;
  dataPoints: number;
}

export interface InvoiceRow {
  id?: string;
  total?: number | string | { toNumber(): number };
  status?: string;
  createdAt?: Date;
  paidAt?: Date | null;
  contact?: { id: string; firstName?: string | null; lastName?: string | null } | null;
  items?: Array<{ productId?: string | null; total: number | string | { toNumber(): number }; quantity: number; description?: string }>;
  lineItems?: unknown;
  frequency?: string;
  name?: string;
  nextRunDate?: Date;
}

export interface ExpenseRow {
  amount: number | string | { toNumber(): number };
  date?: Date;
  contactId?: string | null;
  category?: { name: string } | null;
}

export interface BookingRow {
  startTime: Date;
  endTime?: Date;
  status?: string;
}

export interface ServiceRow {
  id: string;
  name: string;
  price: number | string | { toNumber(): number };
  duration: number;
  description?: string | null;
}

@Injectable()
export class StrategicIntelligenceService {
  private readonly logger = new Logger(StrategicIntelligenceService.name);

  private parseAiJson<T extends Record<string, unknown>>(content: string, fallback: T, label: string): T {
    try {
      let cleaned = content.trim();
      const fenceMatch = cleaned.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?\s*```$/);
      if (fenceMatch) {
        cleaned = fenceMatch[1].trim();
      }
      const parsed = JSON.parse(cleaned);
      if (typeof parsed !== 'object' || parsed === null) {
        this.logger.warn(`[${label}] AI returned non-object JSON: ${typeof parsed}`);
        return { ...fallback, dataQuality: 'degraded' };
      }
      return parsed as T;
    } catch (__nfErr) { __kfNfLogger.warn(`[strategic-intelligence.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      this.logger.warn(`[${label}] Failed to parse AI JSON response (${content.length} chars). Raw start: ${content.slice(0, 200)}`);
      return { ...fallback, dataQuality: 'degraded' };
    }
  }

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AiUsageService) private readonly aiUsage: AiUsageService,
    @Inject(BusinessGraphService) private readonly businessGraph: BusinessGraphService,
  ) {}

  private _scansDelegate?: StrategicIntelligenceScansDelegate;
  private get scansDelegate(): StrategicIntelligenceScansDelegate {
    return (this._scansDelegate ??= new StrategicIntelligenceScansDelegate(this as unknown as StrategicIntelligenceScansHost));
  }

  private _promptsDelegate?: StrategicIntelligencePromptsDelegate;
  private get promptsDelegate(): StrategicIntelligencePromptsDelegate {
    return (this._promptsDelegate ??= new StrategicIntelligencePromptsDelegate(this as unknown as StrategicIntelligencePromptsHost));
  }

  private get db() {
    return this.prisma.client;
  }

  async forecastRevenue(businessId: string, options?: { horizonDays?: number }) {
    return this.scansDelegate.forecastRevenue(businessId, options);
  }

  async analyzeProfitability(businessId: string) {
    return this.scansDelegate.analyzeProfitability(businessId);
  }

  async advisePricing(businessId: string) {
    return this.scansDelegate.advisePricing(businessId);
  }

  async detectSeasonalPatterns(businessId: string) {
    return this.scansDelegate.detectSeasonalPatterns(businessId);
  }

  async scanOpportunities(businessId: string) {
    return this.scansDelegate.scanOpportunities(businessId);
  }

  async scanRisks(businessId: string) {
    return this.scansDelegate.scanRisks(businessId);
  }

  async generateWeeklyPlan(businessId: string) {
    return this.scansDelegate.generateWeeklyPlan(businessId);
  }

  async getStrategicActions(businessId: string): Promise<Array<{
    type: string;
    title: string;
    description: string;
    priority: 'high' | 'medium' | 'low';
    category: 'revenue' | 'risk' | 'opportunity' | 'operational';
    estimatedValue?: number;
  }>> {
    return this.scansDelegate.getStrategicActions(businessId);
  }

  async getStrategicDashboard(businessId: string) {
    const [snapshot, overdueCount, staleLeadCount, pendingQuoteAgg] = await Promise.all([
      this.businessGraph.getSnapshot(businessId),
      this.db.invoice.count({
        where: { businessId, deletedAt: null, status: { in: ['SENT', 'DRAFT'] }, dueDate: { lt: new Date() } },
      }),
      this.db.contact.count({
        where: { businessId, deletedAt: null, status: 'LEAD', createdAt: { lt: new Date(Date.now() - 30 * 86400000) } },
      }),
      this.db.quote.aggregate({
        where: { businessId, deletedAt: null, status: { in: ['DRAFT', 'SENT'] } },
        _sum: { total: true },
        _count: true,
      }),
    ]);

    return {
      momentumScore: snapshot.momentumScore,
      monthlyRevenue: snapshot.revenue.monthlyRevenue,
      outstandingRevenue: snapshot.revenue.outstandingAmount,
      overdueInvoices: overdueCount,
      overdueAmount: snapshot.revenue.overdueAmount,
      activeProjects: snapshot.projects.activeCount,
      overdueTaskCount: snapshot.projects.overdueTaskCount,
      upcomingBookings: snapshot.bookings.upcomingCount,
      staleLeads: staleLeadCount,
      pendingQuotes: pendingQuoteAgg._count,
      pendingQuoteValue: Number(pendingQuoteAgg._sum.total) || 0,
      expensesThisMonth: snapshot.expenses.totalThisMonth,
      utilizationRate: snapshot.bookings.utilizationRate,
    };
  }

  private buildMonthlyRevenue(invoices: InvoiceRow[], months: number): RevenueDataPoint[] {
    return this.promptsDelegate.buildMonthlyRevenue(invoices, months);
  }

  private estimateRecurringRevenue(recurring: InvoiceRow[]): number {
    return this.promptsDelegate.estimateRecurringRevenue(recurring);
  }

  private buildForecastContext(
    monthlyData: RevenueDataPoint[],
    recurringMonthly: number,
    avgMonthlyExpenses: number,
    snapshot: { revenue: { outstandingAmount: number; outstandingCount: number; overdueAmount: number; overdueCount: number; monthlyRevenue: number }; bookings: { upcomingCount: number } },
    horizonDays: number,
  ): string {
    return this.promptsDelegate.buildForecastContext(monthlyData, recurringMonthly, avgMonthlyExpenses, snapshot, horizonDays);
  }

  private computeClientProfitability(invoices: InvoiceRow[], expenses: ExpenseRow[]): ClientProfitability[] {
    return this.promptsDelegate.computeClientProfitability(invoices, expenses);
  }

  private computeServicePerformance(invoices: InvoiceRow[], services: ServiceRow[]): ServicePerformance[] {
    return this.promptsDelegate.computeServicePerformance(invoices, services);
  }

  private summarizeExpenseCategories(expenses: ExpenseRow[]): string {
    return this.promptsDelegate.summarizeExpenseCategories(expenses);
  }

  private buildSeasonalBuckets(invoices: InvoiceRow[], bookings: BookingRow[]): SeasonalBucket[] {
    return this.promptsDelegate.buildSeasonalBuckets(invoices, bookings);
  }

  private revenueForecastPrompt(context: string, horizonDays: number): string {
    return this.promptsDelegate.revenueForecastPrompt(context, horizonDays);
  }

  private profitabilityPrompt(context: string): string {
    return this.promptsDelegate.profitabilityPrompt(context);
  }

  private pricingAdvisorPrompt(context: string): string {
    return this.promptsDelegate.pricingAdvisorPrompt(context);
  }

  private seasonalPatternPrompt(context: string): string {
    return this.promptsDelegate.seasonalPatternPrompt(context);
  }

  private opportunityScanPrompt(context: string): string {
    return this.promptsDelegate.opportunityScanPrompt(context);
  }

  private riskScanPrompt(context: string): string {
    return this.promptsDelegate.riskScanPrompt(context);
  }

  private weeklyPlanPrompt(context: string): string {
    return this.promptsDelegate.weeklyPlanPrompt(context);
  }
}
