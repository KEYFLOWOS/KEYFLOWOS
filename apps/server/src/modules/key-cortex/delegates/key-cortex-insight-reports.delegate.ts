import { Logger } from '@nestjs/common';
import { AiUsageService } from '../../ai/ai-usage.service';
import { KeyCortexContextV2Service } from '../key-cortex-context-v2.service';
import { roundMoney, sumMoney } from '../../commerce/money';
import { startOfWeek, format } from 'date-fns';
import { type ProfitOpportunity, type RevenueAnalysis, type ChurnRisk, type PipelineAnalysis, type CashFlowAnalysis, type BusinessReport, type Recommendation } from '../key-cortex-insight.service';

export interface KeyCortexInsightReportsHost {
  readonly logger: Logger;
  analyzeRevenue(businessId: string, period?: string): Promise<RevenueAnalysis>;
  analyzePipeline(businessId: string): Promise<PipelineAnalysis>;
  analyzeCashFlow(businessId: string): Promise<CashFlowAnalysis>;
  analyzeChurnRisk(businessId: string): Promise<ChurnRisk[]>;
  findProfitOpportunities(businessId: string): Promise<ProfitOpportunity[]>;
  readonly contextService: KeyCortexContextV2Service;
  buildReportPrompt(scope: string, revenue: RevenueAnalysis, pipeline: PipelineAnalysis, cashFlow: CashFlowAnalysis, churnRisks: ChurnRisk[], opportunities: ProfitOpportunity[], context: any): string;
  readonly aiUsage: AiUsageService;
  generateFallbackNarrative(scope: string, revenue: RevenueAnalysis, cashFlow: CashFlowAnalysis, context: any): string;
}

export class KeyCortexInsightReportsDelegate {
  constructor(private readonly host: KeyCortexInsightReportsHost) {}

  /* ─────── 6. Generate Business Report ─────── */

  async generateBusinessReport(
    businessId: string,
    scope: 'daily' | 'weekly' | 'monthly',
  ): Promise<BusinessReport> {
    this.host.logger.log(`[generateBusinessReport] Generating ${scope} report for ${businessId}`);
    const start = Date.now();

    const [revenue, pipeline, cashFlow, churnRisks, opportunities, context] = await Promise.all([
      this.host.analyzeRevenue(
        businessId,
        scope === 'daily' ? 'today' : scope === 'weekly' ? 'week' : 'month',
      ),
      this.host.analyzePipeline(businessId),
      this.host.analyzeCashFlow(businessId),
      this.host.analyzeChurnRisk(businessId),
      this.host.findProfitOpportunities(businessId),
      this.host.contextService.getFullContext(businessId),
    ]);

    // Build report key metrics
    const keyMetrics: Record<string, number | string> = {
      totalRevenue: revenue.totalRevenue,
      growthRate: `${revenue.growthRate}%`,
      outstandingInvoices: context.commerce.outstandingInvoices.total,
      overdueInvoices: context.commerce.outstandingInvoices.overdueTotal,
      activeLeads: pipeline.totalLeads,
      pipelineValue: pipeline.totalPipelineValue,
      completionRate: `${context.bookings.completionRate}%`,
      noShowRate: `${context.bookings.noShows.rate}%`,
      unreadMessages: context.inbox.unreadMessages,
      healthScore: context.summary.healthScore,
      automationRate: `${context.autopilot.automationRate}%`,
    };

    // Score calculation
    let score = context.summary.healthScore;
    if (cashFlow.forecast.riskLevel === 'high') score -= 15;
    if (churnRisks.some((r) => r.riskLevel === 'critical')) score -= 10;
    if (revenue.growthDirection === 'up') score += 5;
    score = Math.max(0, Math.min(100, score));

    // Generate narrative via AI
    let narrative: string;
    try {
      const prompt = this.host.buildReportPrompt(scope, revenue, pipeline, cashFlow, churnRisks, opportunities, context);
      const aiResponse = await this.host.aiUsage.trackAndComplete(businessId, undefined, 'revenue_briefing', {
        taskCategory: 'summarization',
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 800,
        temperature: 0.7,
      });
      narrative = aiResponse.content || this.host.generateFallbackNarrative(scope, revenue, cashFlow, context);
    } catch (aiError: any) {
      this.host.logger.warn(`[generateBusinessReport] AI generation failed, using fallback: ${aiError.message}`);
      narrative = this.host.generateFallbackNarrative(scope, revenue, cashFlow, context);
    }

    // Top priorities
    const topPriorities: string[] = [];
    if (context.commerce.outstandingInvoices.overdue > 0) {
      topPriorities.push(`Collect $${context.commerce.outstandingInvoices.overdueTotal.toLocaleString()} in overdue invoices (${context.commerce.outstandingInvoices.overdue} invoices)`);
    }
    if (churnRisks.length > 0) {
      const criticalList = churnRisks.filter((r) => r.riskLevel === 'critical');
      const criticalValue = sumMoney(criticalList.map((r) => r.estimatedRecoveryValue));
      topPriorities.push(`Address ${criticalList.length} critical churn risk(s) — estimated $${criticalValue.toLocaleString()} at risk`);
    }
    if (pipeline.bottlenecks.length > 0) {
      topPriorities.push(`Fix pipeline bottleneck: ${pipeline.bottlenecks[0]}`);
    }
    if (opportunities.length > 0) {
      const topOpps = opportunities.slice(0, 3);
      const oppValue = sumMoney(topOpps.map((o) => o.estimatedValue));
      topPriorities.push(`Pursue top ${topOpps.length} profit opportunities (est. $${oppValue.toLocaleString()})`);
    }

    const periodLabel = scope === 'daily'
      ? format(new Date(), 'EEEE, MMM d')
      : scope === 'weekly'
        ? `Week of ${format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'MMM d')}`
        : format(new Date(), 'MMMM yyyy');

    const elapsed = Date.now() - start;
    this.host.logger.log(`[generateBusinessReport] Generated ${scope} report in ${elapsed}ms`);

    return {
      scope,
      generatedAt: new Date(),
      period: periodLabel,
      narrative,
      revenue,
      pipeline,
      cashFlow,
      churnRisks: churnRisks.slice(0, 10),
      opportunities: opportunities.slice(0, 10),
      keyMetrics,
      topPriorities,
      score,
    };
  }

  /* ─────── 7. Generate Recommendations ─────── */

  async generateRecommendations(businessId: string): Promise<Recommendation[]> {
    this.host.logger.log(`[generateRecommendations] Cross-referencing insights for ${businessId}`);

    const [revenue, pipeline, cashFlow, churnRisks, opportunities, context] = await Promise.all([
      this.host.analyzeRevenue(businessId, 'month'),
      this.host.analyzePipeline(businessId),
      this.host.analyzeCashFlow(businessId),
      this.host.analyzeChurnRisk(businessId),
      this.host.findProfitOpportunities(businessId),
      this.host.contextService.getFullContext(businessId),
    ]);

    const recommendations: Recommendation[] = [];

    // ── Revenue recommendations ──
    if (revenue.growthDirection === 'down') {
      recommendations.push({
        id: `rec-rev-1`,
        title: 'Reverse revenue decline',
        description: `Revenue is down ${Math.abs(revenue.growthRate)}% vs last period. Focus on converting existing pipeline and re-engaging past customers.`,
        category: 'revenue',
        priority: 'critical',
        estimatedImpact: roundMoney(revenue.previousPeriodRevenue * 0.15),
        effort: 'medium',
        actionItems: [
          'Call top 5 at-risk customers',
          'Launch limited-time promotion to existing customers',
          'Accelerate deals in negotiation stage',
        ],
        sourceInsights: ['revenue_analysis', 'churn_risk'],
        confidence: 0.8,
      });
    }

    if (context.commerce.outstandingInvoices.overdue > 0) {
      recommendations.push({
        id: `rec-rev-2`,
        title: `Collect $${context.commerce.outstandingInvoices.overdueTotal.toLocaleString()} in overdue invoices`,
        description: `${context.commerce.outstandingInvoices.overdue} overdue invoices are tying up cash. Immediate collection effort needed.`,
        category: 'revenue',
        priority: 'critical',
        estimatedImpact: context.commerce.outstandingInvoices.overdueTotal,
        effort: 'quick',
        actionItems: [
          `Send automated payment reminders to ${context.commerce.outstandingInvoices.overdue} overdue accounts`,
          'Call largest overdue accounts personally',
          'Offer payment plans for accounts >60 days overdue',
        ],
        sourceInsights: ['cash_flow', 'profit_opportunities'],
        confidence: 0.9,
      });
    }

    if (pipeline.totalLeads > 0 && pipeline.bottlenecks.length > 0) {
      recommendations.push({
        id: `rec-rev-3`,
        title: 'Unblock sales pipeline',
        description: `${pipeline.totalLeads} leads worth $${pipeline.totalPipelineValue.toLocaleString()} are stuck. Address bottlenecks to accelerate revenue.`,
        category: 'revenue',
        priority: 'high',
        estimatedImpact: roundMoney(pipeline.totalPipelineValue * 0.25),
        effort: 'medium',
        actionItems: [
          `Fix bottleneck: ${pipeline.bottlenecks[0]}`,
          'Set up automated follow-up sequences for stalled leads',
          'Review and optimize proposal templates',
        ],
        sourceInsights: ['pipeline_analysis'],
        confidence: 0.75,
      });
    }

    // ── Retention recommendations ──
    if (churnRisks.length > 0) {
      const criticalRisks = churnRisks.filter((r) => r.riskLevel === 'critical');
      const recoveryValue = sumMoney(churnRisks.map((r) => r.estimatedRecoveryValue));
      recommendations.push({
        id: `rec-ret-1`,
        title: `Save ${criticalRisks.length} critical customer(s) from churning`,
        description: `${churnRisks.length} customers show churn signals. Estimated $${recoveryValue.toLocaleString()} in annual revenue at risk.`,
        category: 'retention',
        priority: criticalRisks.length > 0 ? 'critical' : 'high',
        estimatedImpact: recoveryValue,
        effort: 'medium',
        actionItems: [
          `Call ${criticalRisks[0]?.contactName || 'top at-risk customer'} personally`,
          'Send retention offers to high-risk customers',
          'Review recent negative feedback or complaints',
        ],
        sourceInsights: ['churn_risk'],
        confidence: 0.7,
      });
    }

    // ── Operations recommendations ──
    if (context.autopilot.automationRate < 30) {
      recommendations.push({
        id: `rec-ops-1`,
        title: 'Increase automation rate',
        description: `Automation rate is ${context.autopilot.automationRate}%. Increasing to 60%+ could save 10+ hours per week on manual tasks.`,
        category: 'operations',
        priority: 'medium',
        estimatedImpact: 1000,
        effort: 'medium',
        actionItems: [
          'Audit top 10 recurring manual tasks',
          'Set up autopilot workflow for lead follow-up',
          'Automate invoice reminders',
        ],
        sourceInsights: ['autopilot_context', 'profit_opportunities'],
        confidence: 0.85,
      });
    }

    if (context.bookings.noShows.rate > 10) {
      recommendations.push({
        id: `rec-ops-2`,
        title: 'Reduce no-show rate',
        description: `No-show rate is ${context.bookings.noShows.rate}%. Each no-show wastes time and revenue.`,
        category: 'operations',
        priority: 'high',
        estimatedImpact: roundMoney(context.bookings.todayBookings.totalValue * 0.15),
        effort: 'quick',
        actionItems: [
          'Enable SMS reminders 24h and 1h before appointments',
          'Require deposit for bookings',
          'Implement waitlist to backfill cancellations',
        ],
        sourceInsights: ['bookings_context'],
        confidence: 0.8,
      });
    }

    // ── Communication recommendations ──
    if (context.inbox.unreadMessages > 5) {
      recommendations.push({
        id: `rec-com-1`,
        title: 'Clear message backlog',
        description: `${context.inbox.unreadMessages} unread messages. Slow response times hurt customer satisfaction and conversions.`,
        category: 'communication',
        priority: 'medium',
        estimatedImpact: 500,
        effort: 'quick',
        actionItems: [
          'Set aside 30 minutes to respond to all unread messages',
          'Set up auto-responder for after-hours',
          'Enable KEY inbox intelligence for smart prioritization',
        ],
        sourceInsights: ['inbox_context'],
        confidence: 0.75,
      });
    }

    // Profit opportunities as recommendations
    opportunities.slice(0, 3).forEach((opp, idx) => {
      recommendations.push({
        id: `rec-opp-${idx}`,
        title: opp.title,
        description: opp.description,
        category: opp.type === 'stale_lead' || opp.type === 'upsell' ? 'revenue' : 'operations',
        priority: opp.priority === 'high' ? 'high' : 'medium',
        estimatedImpact: roundMoney(opp.estimatedValue * opp.confidence),
        effort: opp.timeframe === 'immediate' ? 'quick' : 'medium',
        actionItems: [opp.recommendedAction],
        sourceInsights: ['profit_opportunities'],
        confidence: opp.confidence,
      });
    });

    // Sort by priority + impact
    const priorityWeight = { critical: 4, high: 3, medium: 2, low: 1 };
    recommendations.sort((a: any, b: any) =>
        priorityWeight[b.priority as keyof typeof priorityWeight] * b.estimatedImpact -
        priorityWeight[a.priority as keyof typeof priorityWeight] * a.estimatedImpact,
    );

    this.host.logger.log(`[generateRecommendations] Generated ${recommendations.length} recommendations for ${businessId}`);
    return recommendations;
  }

  /* ─────── Helper: Build AI Report Prompt ─────── */

  buildReportPrompt(
    scope: string,
    revenue: RevenueAnalysis,
    pipeline: PipelineAnalysis,
    cashFlow: CashFlowAnalysis,
    churnRisks: ChurnRisk[],
    opportunities: ProfitOpportunity[],
    context: any,
  ): string {
    return `
You are KEY, the AI business intelligence engine for KeyFlowOS.
Generate a concise ${scope} business report narrative for the business owner.

FINANCIAL SNAPSHOT:
- Revenue ${revenue.period}: $${revenue.totalRevenue.toLocaleString()} (${revenue.growthRate > 0 ? '+' : ''}${revenue.growthRate}% vs last period)
- Outstanding: $${context.commerce.outstandingInvoices.total.toLocaleString()} (${context.commerce.outstandingInvoices.overdue} overdue)
- Collection rate: ${context.commerce.collectionRate}%
- Cash flow: $${cashFlow.netFlow.toLocaleString()} net (${cashFlow.forecast.riskLevel} risk)

PIPELINE:
- ${pipeline.totalLeads} active leads, $${pipeline.totalPipelineValue.toLocaleString()} pipeline value
- Avg deal size: $${pipeline.avgDealSize.toLocaleString()}
${pipeline.bottlenecks.length > 0 ? `- Bottlenecks: ${pipeline.bottlenecks.join(', ')}` : ''}

CUSTOMER HEALTH:
- ${churnRisks.length} at-risk customers (${churnRisks.filter((r: any) => r.riskLevel === 'critical').length} critical)
- No-show rate: ${context.bookings.noShows.rate}%

OPPORTUNITIES:
${opportunities.slice(0, 3).map((o: any) => `- ${o.title} ($${o.estimatedValue.toLocaleString()} est. value)`).join('\n')}

Write 3-4 paragraphs: (1) headline summary, (2) what's working, (3) what needs attention, (4) top 2-3 actions. Keep it conversational and action-oriented. No fluff.
`.trim();
  }

  /* ─────── Helper: Fallback Narrative ─────── */

  generateFallbackNarrative(
    scope: string,
    revenue: RevenueAnalysis,
    cashFlow: CashFlowAnalysis,
    context: any,
  ): string {
    const parts: string[] = [];
    const periodLabel = scope === 'daily' ? 'Today' : scope === 'weekly' ? 'This week' : 'This month';

    // Headline
    if (revenue.growthDirection === 'up') {
      parts.push(`${periodLabel} shows positive momentum with revenue at $${revenue.totalRevenue.toLocaleString()} (up ${revenue.growthRate}%).`);
    } else if (revenue.growthDirection === 'down') {
      parts.push(`${periodLabel} needs attention — revenue at $${revenue.totalRevenue.toLocaleString()} (down ${Math.abs(revenue.growthRate)}%).`);
    } else {
      parts.push(`${periodLabel} revenue held steady at $${revenue.totalRevenue.toLocaleString()}.`);
    }

    // Cash flow
    if (cashFlow.forecast.riskLevel === 'high') {
      parts.push(`Cash flow is a concern with net flow at $${cashFlow.netFlow.toLocaleString()}. Outstanding invoices total $${context.commerce.outstandingInvoices.total.toLocaleString()} with $${context.commerce.outstandingInvoices.overdueTotal.toLocaleString()} overdue — prioritize collections.`);
    } else {
      parts.push(`Cash flow looks healthy at $${cashFlow.netFlow.toLocaleString()} net. Collection rate is ${context.commerce.collectionRate}%.`);
    }

    // Operations
    parts.push(`Operations: ${context.bookings.todayBookings.count} appointments today with ${context.bookings.completionRate}% completion rate. ${context.autopilot.activeTasks.length} active tasks in autopilot.`);

    // Action items
    const actions: string[] = [];
    if (context.commerce.outstandingInvoices.overdue > 0) {
      actions.push(`collect $${context.commerce.outstandingInvoices.overdueTotal.toLocaleString()} in overdue invoices`);
    }
    if (context.inbox.unreadMessages > 5) {
      actions.push(`clear ${context.inbox.unreadMessages} unread messages`);
    }
    if (actions.length > 0) {
      parts.push(`Priority actions: ${actions.join(', ')}.`);
    }

    return parts.join(' ');
  }
}
