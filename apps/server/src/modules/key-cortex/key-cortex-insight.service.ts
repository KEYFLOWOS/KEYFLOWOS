import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiUsageService } from '../ai/ai-usage.service';
import { KeyCortexContextV2Service } from './key-cortex-context-v2.service';
import { InvoiceMoney } from '../commerce/commerce-stats.service';
import { fromCents, remainingMoney, sumMoney, toCents } from '../commerce/money';
import { normalizeCurrency } from '../finance/posting.service';
import { InvoiceStatus, Prisma } from '@prisma/client';
import { CLIENT_STATUS, LEGACY_CLIENT_STATUS, LEGACY_DORMANT_STATUS } from '../crm/crm.constants';
import { KeyCortexInsightAnalyticsDelegate, type KeyCortexInsightAnalyticsHost } from './delegates/key-cortex-insight-analytics.delegate';
import { KeyCortexInsightReportsDelegate, type KeyCortexInsightReportsHost } from './delegates/key-cortex-insight-reports.delegate';

/* ─────────────────────────── Query vocabulary ───────────────────────────
 * W11-CORTEX-INSIGHT-QUERIES (review SEC-W11CRR-2). Every query below ran
 * through `(this.prisma.client as any)`, which hid from tsc that it selected
 * columns Contact does not have (name, score, stage, lastActivityAt,
 * estimatedValue), a Product `status` and an AutopilotTask `source` that do
 * not exist, and lower-case enum values Prisma refuses ('draft', 'paid',
 * 'cancelled'). Each method caught the throw and answered its empty payload,
 * so on a real business revenue read 0 and there were no opportunities,
 * risks or pipeline. The casts are gone: tsc now checks every query against
 * the schema, and the vocabulary is spelled once here.
 */

/** Contact has no `name` column: these are the columns a display name is made from. */
export const CONTACT_NAME_SELECT = { displayName: true, firstName: true, lastName: true, companyName: true } as const;

/**
 * A contact's display name, in the order RevenueReportingService.contactDisplayName
 * uses: the explicit displayName, else first + last name, else the company name.
 */
export function contactDisplayName(
  c: { displayName?: string | null; firstName?: string | null; lastName?: string | null; companyName?: string | null } | null | undefined,
): string {
  if (!c) return 'Unknown';
  const explicit = c.displayName?.trim();
  if (explicit) return explicit;
  const composed = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
  if (composed) return composed;
  return c.companyName?.trim() || 'Unknown';
}

/**
 * An invoice that counts as revenue: issued (not a draft), not voided, not
 * soft-deleted. The db client's soft-delete extension filters findMany and
 * count, but not groupBy, aggregate or a relation include, so it is spelled
 * here for all of them.
 */
export const NON_REVENUE_STATUSES: ReadonlySet<string> = new Set([
  InvoiceStatus.DRAFT,
  InvoiceStatus.VOID,
  InvoiceStatus.FAILED,
  InvoiceStatus.FULLY_CREDITED,
]);

export const REVENUE_INVOICE: Prisma.InvoiceWhereInput = {
  status: { notIn: [InvoiceStatus.DRAFT, InvoiceStatus.VOID, InvoiceStatus.FAILED, InvoiceStatus.FULLY_CREDITED] },
  deletedAt: null,
};

/**
 * P119 (FU-CORTEX-INSIGHT-CASH-TRUTH, D-14, D-250): canonical remaining balance
 * and overdue state from `readInvoiceMoney`, also covering legacy `PARTIAL` rows
 * (e.g. Shopify sync) with the same cents-safe net-payment and owedCap arithmetic.
 */
export function invoiceOwed(inv: InvoiceMoney, now: Date): { remaining: number; overdue: boolean } {
  if (inv.status !== InvoiceStatus.PARTIAL) {
    return { remaining: inv.remaining, overdue: inv.overdue };
  }
  const net = sumMoney(inv.cash.map((c) => c.amount));
  const owedCap = Math.max(0, toCents(inv.total));
  const remaining = fromCents(Math.min(toCents(remainingMoney(inv.total, Math.max(0, net))), owedCap));
  const overdue = remaining > 0 && !!inv.dueDate && new Date(inv.dueDate) < now;
  return { remaining, overdue };
}

/**
 * Contact.status vocabulary (crm.constants): a lead is LEAD; a customer is
 * CLIENT or a legacy spelling isClientStatus reads as CLIENT.
 */
export const LEAD_STATUS = 'LEAD';

export const CLIENT_STATUSES = [CLIENT_STATUS, LEGACY_CLIENT_STATUS, LEGACY_DORMANT_STATUS];

/**
 * AutopilotTask has no `source`. A task an automation created carries one of
 * these categories (the split KeyCortexContextV2Service's automation rate
 * reads); every other task was made by hand.
 */
export const AUTOMATED_TASK_CATEGORIES = ['workflow', 'automation', 'delegation_loop'];

export const openDealValue = (
  deals: Array<{ value: number | { toNumber(): number } | null; currency?: string | null }>,
  homeCurrency: string,
): number =>
  sumMoney(
    deals
      .filter((d) => (normalizeCurrency(d.currency) || homeCurrency) === homeCurrency)
      .map((d) => Number(d.value ?? 0)),
  );

/* ─────────────────────────── Types ─────────────────────────── */

export interface ProfitOpportunity {
  id: string;
  type: 'overdue_invoice' | 'stale_lead' | 'underutilized_product' | 'automation_gap' | 'churn_prevention' | 'upsell';
  title: string;
  description: string;
  estimatedValue: number;
  confidence: number;
  recommendedAction: string;
  sourceData: Record<string, unknown>;
  priority: 'high' | 'medium' | 'low';
  timeframe: 'immediate' | 'this_week' | 'this_month';
}

export interface RevenueAnalysis {
  period: string;
  totalRevenue: number;
  previousPeriodRevenue: number;
  growthRate: number;
  growthDirection: 'up' | 'down' | 'flat';
  averageInvoiceValue: number;
  invoiceCount: number;
  topCustomers: Array<{
    id: string;
    name: string;
    revenue: number;
    invoices: number;
    avgInvoice: number;
  }>;
  revenueByDay: Array<{ date: string; amount: number }>;
  trends: string[];
}

export interface ChurnRisk {
  contactId: string;
  contactName: string;
  email: string;
  riskScore: number;
  riskLevel: 'critical' | 'high' | 'medium' | 'low';
  factors: string[];
  daysSinceLastInteraction: number;
  outstandingBalance: number;
  cancelledBookings: number;
  recommendedAction: string;
  estimatedRecoveryValue: number;
}

export interface PipelineAnalysis {
  stages: Array<{
    name: string;
    count: number;
    value: number;
    avgDaysInStage: number;
    conversionRate: number;
  }>;
  totalLeads: number;
  totalPipelineValue: number;
  avgDealSize: number;
  avgDaysToClose: number;
  bottlenecks: string[];
  recommendations: string[];
  funnel: Array<{ stage: string; count: number; percentage: number }>;
}

export interface CashFlowAnalysis {
  period: string;
  moneyIn: number;
  moneyOut: number;
  netFlow: number;
  runway: number;
  collectionRate: number;
  daysSalesOutstanding: number;
  upcomingPaymentsDue: Array<{
    id: string;
    contactName: string;
    amount: number;
    dueDate: Date;
    daysUntilDue: number;
  }>;
  collectionIssues: string[];
  forecast: {
    projectedInflow: number;
    projectedOutflow: number;
    projectedNet: number;
    riskLevel: 'low' | 'medium' | 'high';
  };
}

export interface BusinessReport {
  scope: 'daily' | 'weekly' | 'monthly';
  generatedAt: Date;
  period: string;
  narrative: string;
  revenue: RevenueAnalysis;
  pipeline: PipelineAnalysis;
  cashFlow: CashFlowAnalysis;
  churnRisks: ChurnRisk[];
  opportunities: ProfitOpportunity[];
  keyMetrics: Record<string, number | string>;
  topPriorities: string[];
  score: number;
}

export interface Recommendation {
  id: string;
  title: string;
  description: string;
  category: 'revenue' | 'operations' | 'retention' | 'automation' | 'communication';
  priority: 'critical' | 'high' | 'medium' | 'low';
  estimatedImpact: number;
  effort: 'quick' | 'medium' | 'large';
  actionItems: string[];
  sourceInsights: string[];
  confidence: number;
}

/* ─────────────────────────── Service ─────────────────────────── */

@Injectable()
export class KeyCortexInsightService {
  private readonly logger = new Logger(KeyCortexInsightService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiUsage: AiUsageService,
    private readonly contextService: KeyCortexContextV2Service,
  ) {}

  private _analyticsDelegate?: KeyCortexInsightAnalyticsDelegate;
  private get analyticsDelegate(): KeyCortexInsightAnalyticsDelegate {
    return (this._analyticsDelegate ??= new KeyCortexInsightAnalyticsDelegate(this as unknown as KeyCortexInsightAnalyticsHost));
  }

  private _reportsDelegate?: KeyCortexInsightReportsDelegate;
  private get reportsDelegate(): KeyCortexInsightReportsDelegate {
    return (this._reportsDelegate ??= new KeyCortexInsightReportsDelegate(this as unknown as KeyCortexInsightReportsHost));
  }

  /** Resolve the business's normalized home currency (D-13 / D-251; defaults to TTD). */
  private async getHomeCurrency(businessId: string): Promise<string> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { currency: true },
    });
    return normalizeCurrency(business?.currency) || 'TTD';
  }

  /** Own-tenant APPLIED credit-note sums for PARTIALLY_CREDITED invoices (D-75 / SEC-V44-6). */
  private async appliedCreditsByInvoice(businessId: string, creditedIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (creditedIds.length === 0) return map;
    const rows = await this.prisma.client.creditNote.groupBy({
      by: ['invoiceId'],
      where: { businessId, status: 'APPLIED', invoiceId: { in: creditedIds } },
      _sum: { amount: true },
    });
    for (const r of rows) {
      map.set(r.invoiceId, Number(r._sum.amount ?? 0) || 0);
    }
    return map;
  }

  /* ─────── 1. Find Profit Opportunities ─────── */

  async findProfitOpportunities(businessId: string): Promise<ProfitOpportunity[]> {
    return this.analyticsDelegate.findProfitOpportunities(businessId);
  }

  /* ─────── 2. Revenue Analysis ─────── */

  async analyzeRevenue(businessId: string, period?: string): Promise<RevenueAnalysis> {
    return this.analyticsDelegate.analyzeRevenue(businessId, period);
  }

  /* ─────── 3. Churn Risk Analysis ─────── */

  async analyzeChurnRisk(businessId: string): Promise<ChurnRisk[]> {
    return this.analyticsDelegate.analyzeChurnRisk(businessId);
  }

  /* ─────── 4. Pipeline Analysis ─────── */

  async analyzePipeline(businessId: string): Promise<PipelineAnalysis> {
    return this.analyticsDelegate.analyzePipeline(businessId);
  }

  /* ─────── 5. Cash Flow Analysis ─────── */

  async analyzeCashFlow(businessId: string): Promise<CashFlowAnalysis> {
    return this.analyticsDelegate.analyzeCashFlow(businessId);
  }

  /* ─────── 6. Generate Business Report ─────── */

  async generateBusinessReport(
    businessId: string,
    scope: 'daily' | 'weekly' | 'monthly',
  ): Promise<BusinessReport> {
    return this.reportsDelegate.generateBusinessReport(businessId, scope);
  }

  /* ─────── 7. Generate Recommendations ─────── */

  async generateRecommendations(businessId: string): Promise<Recommendation[]> {
    return this.reportsDelegate.generateRecommendations(businessId);
  }

  /* ─────── Helper: Build AI Report Prompt ─────── */

  private buildReportPrompt(
    scope: string,
    revenue: RevenueAnalysis,
    pipeline: PipelineAnalysis,
    cashFlow: CashFlowAnalysis,
    churnRisks: ChurnRisk[],
    opportunities: ProfitOpportunity[],
    context: any,
  ): string {
    return this.reportsDelegate.buildReportPrompt(scope, revenue, pipeline, cashFlow, churnRisks, opportunities, context);
  }

  /* ─────── Helper: Fallback Narrative ─────── */

  private generateFallbackNarrative(
    scope: string,
    revenue: RevenueAnalysis,
    cashFlow: CashFlowAnalysis,
    context: any,
  ): string {
    return this.reportsDelegate.generateFallbackNarrative(scope, revenue, cashFlow, context);
  }

  /* ─────── Empty Result Helpers ─────── */

  private emptyRevenueAnalysis(period: string): RevenueAnalysis {
    return {
      period,
      totalRevenue: 0,
      previousPeriodRevenue: 0,
      growthRate: 0,
      growthDirection: 'flat',
      averageInvoiceValue: 0,
      invoiceCount: 0,
      topCustomers: [],
      revenueByDay: [],
      trends: ['No revenue data available'],
    };
  }

  private emptyPipelineAnalysis(): PipelineAnalysis {
    return {
      stages: [],
      totalLeads: 0,
      totalPipelineValue: 0,
      avgDealSize: 0,
      avgDaysToClose: 0,
      bottlenecks: [],
      recommendations: ['No pipeline data available'],
      funnel: [],
    };
  }

  private emptyCashFlowAnalysis(): CashFlowAnalysis {
    return {
      period: 'N/A',
      moneyIn: 0,
      moneyOut: 0,
      netFlow: 0,
      runway: 0,
      collectionRate: 0,
      daysSalesOutstanding: 0,
      upcomingPaymentsDue: [],
      collectionIssues: [],
      forecast: {
        projectedInflow: 0,
        projectedOutflow: 0,
        projectedNet: 0,
        riskLevel: 'low',
      },
    };
  }

  /**
   * Return businessIds that currently have real-time listeners.
   * Stub: returns an empty array.
   */
  async getActiveBusinessIds(): Promise<string[]> {
    return [];
  }

  /**
   * Compute a lightweight health snapshot for a business.
   * Stub: returns a neutral health object.
   */
  async getBusinessHealth(businessId: string): Promise<{
    score: number;
    trends: Array<{ label: string; value: number; direction: 'up' | 'down' | 'flat' }>;
    alerts: Array<{ severity: 'low' | 'medium' | 'high'; message: string }>;
  } | null> {
    this.logger.debug(`[getBusinessHealth] ${businessId}`);
    return {
      score: 75,
      trends: [],
      alerts: [],
    };
  }
}
