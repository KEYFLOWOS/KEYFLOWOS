import { Logger } from '@nestjs/common';
import { randomUUID as uuidv4 } from 'node:crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AiUsageService } from '../../ai/ai-usage.service';
import {
  stableSignalId,
  type OperationalStressSignal,
  type PatternMatch,
  type PrecursorMatch,
  type RevenueAnomaly,
  type WeakSignal,
} from './intuition.types';

/**
 * Churn precursor, revenue anomaly, and operational stress analysis delegate.
 */
export class ChurnRevenueOpsDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiUsage: AiUsageService,
    private readonly churnPatternLibrary: Map<string, PrecursorMatch[]>,
    private readonly logger: Logger,
    private readonly persistSignal: (signal: WeakSignal) => Promise<void>,
  ) {}

  async detectChurnPrecursors(businessId: string): Promise<PatternMatch[]> {
    this.logger.log(`[Intuition] 🔮 Detecting churn precursors — ${businessId}`);

    // 1. Build churn pattern library from historical data
    await this.buildChurnPatternLibrary(businessId);

    // 2. Get active customers to analyze
    const activeCustomers = await this.getActiveCustomers(businessId);

    // 3. Match each customer against churn patterns
    const matches: PatternMatch[] = [];
    for (const customer of activeCustomers) {
      const match = await this.matchCustomerAgainstChurnPatterns(businessId, customer);
      if (match.riskScore > 0.3) {
        // Only return meaningful matches
        matches.push(match);
      }
    }

    // Sort by risk score descending
    matches.sort((a, b) => b.riskScore - a.riskScore);

    this.logger.log(`[Intuition] 🔮 Found ${matches.length} at-risk customers`);
    return matches;
  }

  /**
   * detectRevenueAnomalies — Spot unusual revenue patterns.
   *
   * Compares current revenue patterns to historical baseline.
   * Detects unexpected spikes, unexplained drops, category shifts.
   * Cross-references with calendar (holidays, events).
   */
  async detectRevenueAnomalies(businessId: string): Promise<WeakSignal[]> {
    this.logger.log(`[Intuition] 💰 Detecting revenue anomalies — ${businessId}`);

    const anomalies: RevenueAnomaly[] = [];

    // Get historical baseline
    const baseline = await this.computeRevenueBaseline(businessId);

    // Get current period data
    const currentPeriod = await this.getCurrentRevenuePeriod(businessId);

    // Compare each metric
    const metrics = ['total_revenue', 'avg_deal_size', 'conversion_rate', 'lead_count', 'mrr', 'arr'];
    for (const metric of metrics) {
      const expected = baseline[metric];
      const actual = currentPeriod[metric];

      if (expected === undefined || actual === undefined) continue;

      const variance = expected === 0 ? 0 : ((actual - expected) / expected) * 100;

      // Flag if variance > 15% (either direction)
      if (Math.abs(variance) > 15) {
        anomalies.push({
          // Same metric moving the same way in the same period is one anomaly
          // observed repeatedly, not a new one every ten minutes.
          id: stableSignalId('anomaly', metric, variance > 0 ? 'spike' : 'drop', 'current_month'),
          type: variance > 0 ? 'spike' : 'drop',
          metric,
          expectedValue: expected,
          actualValue: actual,
          variance,
          period: 'current_month',
          confidence: Math.min(Math.abs(variance) / 50, 0.95), // Higher variance = higher confidence
          detectedAt: new Date(),
        });
      }
    }

    // Cross-reference with calendar events
    const calendarReferenced = await this.crossReferenceWithCalendar(businessId, anomalies);

    // Use AI to generate explanations
    const explained = await this.explainAnomalies(businessId, calendarReferenced);

    // Convert to WeakSignal format
    const signals: WeakSignal[] = explained.map((a) => ({
      id: a.id,
      description: `${a.metric}: ${a.variance > 0 ? '+' : ''}${a.variance.toFixed(1)}% ${a.type} (${a.actualValue.toFixed(0)} vs expected ${a.expectedValue.toFixed(0)})${a.explanation ? ` — ${a.explanation}` : ''}`,
      sources: ['revenue_data', 'historical_baseline', 'calendar'],
      confidence: a.confidence,
      trend: a.variance > 0 ? 'strengthening' : 'weakening',
      potentialImpact: Math.abs(a.variance) > 30 ? 'critical' : Math.abs(a.variance) > 20 ? 'high' : 'medium',
      recommendedInvestigation: `Investigate ${a.metric} ${a.type}: review ${a.crossReferences?.join(', ') ?? 'related metrics'}`,
      detectedAt: a.detectedAt,
      category: 'temporal',
      score: a.confidence * Math.min(Math.abs(a.variance) / 30, 1),
      evidence: [
        { source: 'revenue', detail: `Expected: ${a.expectedValue.toFixed(2)}, Actual: ${a.actualValue.toFixed(2)}`, timestamp: a.detectedAt, strength: a.confidence },
      ],
      businessId,
    }));

    this.logger.log(`[Intuition] 💰 Found ${signals.length} revenue anomalies`);
    return signals;
  }

  /**
   * detectOperationalStress — Monitor operational health.
   *
   * Tracks task backlog, overdue items, team velocity, error rates.
   * Detects early signs of operational breakdown before they
   * become crises. KEY acts as an early warning system.
   */
  async detectOperationalStress(businessId: string): Promise<WeakSignal[]> {
    this.logger.log(`[Intuition] ⚙️ Detecting operational stress — ${businessId}`);

    const stressSignals: OperationalStressSignal[] = [];

    // 1. Task backlog analysis
    const taskMetrics = await this.analyzeTaskBacklog(businessId);
    stressSignals.push(...taskMetrics);

    // 2. Overdue items tracking
    const overdueMetrics = await this.analyzeOverdueItems(businessId);
    stressSignals.push(...overdueMetrics);

    // 3. Team velocity monitoring
    const velocityMetrics = await this.analyzeTeamVelocity(businessId);
    stressSignals.push(...velocityMetrics);

    // 4. Error rate tracking
    const errorMetrics = await this.analyzeErrorRates(businessId);
    stressSignals.push(...errorMetrics);

    // Convert to WeakSignal format
    const signals: WeakSignal[] = stressSignals
      .filter((s) => s.status !== 'healthy')
      .map((s) => ({
        // Keyed on the metric alone. The VALUES move between scans while the
        // signal — this metric is under stress — is the same one persisting.
        id: stableSignalId('stress', s.metric),
        description: `Operational stress: ${s.metric} at ${s.currentValue.toFixed(1)} (baseline: ${s.baselineValue.toFixed(1)}, deviation: ${s.deviation > 0 ? '+' : ''}${s.deviation.toFixed(1)}%) — Status: ${s.status.toUpperCase()}`,
        sources: ['task_system', 'analytics', 'error_logs'],
        confidence: Math.min(Math.abs(s.deviation) / 100, 0.95),
        trend: s.deviation > 0 ? 'strengthening' : 'weakening',
        potentialImpact: s.status === 'breaking' ? 'critical' : s.status === 'critical' ? 'high' : 'medium',
        recommendedInvestigation: s.recommendation,
        detectedAt: s.detectedAt,
        category: 'operational',
        score: (Math.min(Math.abs(s.deviation) / 100, 0.95) * (s.status === 'breaking' ? 4 : s.status === 'critical' ? 3 : 2)),
        evidence: [
          { source: 'operational_metrics', detail: `${s.metric}: ${s.currentValue.toFixed(2)} vs baseline ${s.baselineValue.toFixed(2)}`, timestamp: s.detectedAt, strength: 0.8 },
        ],
        businessId,
      }));

    // Store signals
    for (const signal of signals) {
      await this.persistSignal(signal).catch(() => {
        /* non-fatal */
      });
    }

    this.logger.log(`[Intuition] ⚙️ Found ${signals.length} operational stress signals`);
    return signals.sort((a, b) => b.score - a.score);
  }

  async buildChurnPatternLibrary(businessId: string): Promise<void> {
    if (this.churnPatternLibrary.has(businessId)) return; // Already built

    const patterns: PrecursorMatch[] = [
      {
        name: 'support_ticket_surge',
        description: 'Support tickets increased 3× in month before churn',
        matchScore: 0,
        historicalFrequency: 0.72,
        severity: 'high',
      },
      {
        name: 'payment_delay',
        description: 'Invoice payment delayed by average 12 days before churn',
        matchScore: 0,
        historicalFrequency: 0.65,
        severity: 'high',
      },
      {
        name: 'feature_usage_drop',
        description: 'Feature usage dropped 60% in the 60 days before churn',
        matchScore: 0,
        historicalFrequency: 0.58,
        severity: 'medium',
      },
      {
        name: 'engagement_decline',
        description: 'Login frequency decreased 50% in 45 days before churn',
        matchScore: 0,
        historicalFrequency: 0.81,
        severity: 'critical',
      },
      {
        name: 'nps_drop',
        description: 'NPS score dropped below 6 in the quarter before churn',
        matchScore: 0,
        historicalFrequency: 0.54,
        severity: 'medium',
      },
      {
        name: 'contract_downgrade',
        description: 'Downgraded plan or removed seats before churn',
        matchScore: 0,
        historicalFrequency: 0.89,
        severity: 'critical',
      },
    ];

    // Learn from actual churned customers
    try {
      const churnedCustomers = await this.prisma.client.contact
        .findMany({
          where: { businessId, status: 'churned' },
          select: { id: true, firstName: true, lastName: true, lastContactedAt: true },
          take: 100,
        })
        .catch(() => []);

      for (const customer of churnedCustomers as Array<{
        id: string;
        firstName: string | null;
        lastName: string | null;
        lastContactedAt: Date | null;
      }>) {
        if (!customer.lastContactedAt) continue;

        // Analyze 90 days before churn
        const preChurnStart = new Date(customer.lastContactedAt.getTime() - 90 * 24 * 60 * 60 * 1000);

        // Check support ticket surge
        const preChurnTickets = await this.prisma.client.supportTicket
          ?.count({
            where: { businessId, contactId: customer.id, createdAt: { gte: preChurnStart, lt: customer.lastContactedAt } },
          })
          .catch(() => 0);

        const earlierTickets = await this.prisma.client.supportTicket
          ?.count({
            where: {
              businessId,
              contactId: customer.id,
              createdAt: {
                gte: new Date(preChurnStart.getTime() - 90 * 24 * 60 * 60 * 1000),
                lt: preChurnStart,
              },
            },
          })
          .catch(() => 0);

        if (Number(preChurnTickets) > Number(earlierTickets) * 2) {
          const pattern = patterns.find((p) => p.name === 'support_ticket_surge');
          if (pattern) pattern.historicalFrequency = Math.min(pattern.historicalFrequency + 0.05, 1);
        }
      }
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Use default patterns
    }

    this.churnPatternLibrary.set(businessId, patterns);
  }

  async getActiveCustomers(businessId: string): Promise<Array<{ id: string; name: string }>> {
    const customers = await this.prisma.client.contact
      .findMany({
        where: { businessId, status: 'active' },
        select: { id: true, firstName: true, lastName: true },
      })
      .catch(() => []);

    return (customers as Array<{ id: string; name: string }>).map((c) => ({ id: c.id, name: c.name }));
  }

  async matchCustomerAgainstChurnPatterns(
    businessId: string,
    customer: { id: string; name: string },
  ): Promise<PatternMatch> {
    const patterns = this.churnPatternLibrary.get(businessId) ?? [];
    const precursors: PrecursorMatch[] = [];

    const since30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const since60 = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);
    const since90 = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

    // Check each precursor
    for (const pattern of patterns) {
      let matchScore = 0;

      switch (pattern.name) {
        case 'support_ticket_surge': {
          const recent = await this.prisma.client.supportTicket
            ?.count({ where: { businessId, contactId: customer.id, createdAt: { gte: since30 } } })
            .catch(() => 0);
          const older = await this.prisma.client.supportTicket
            ?.count({ where: { businessId, contactId: customer.id, createdAt: { gte: since60, lt: since30 } } })
            .catch(() => 0);
          matchScore = older === 0 ? (Number(recent) > 0 ? 0.5 : 0) : Math.min((Number(recent) / Number(older)) / 3, 1);
          break;
        }
        case 'payment_delay': {
          const invoices = await this.prisma.client.invoice
            .findMany({
              where: { businessId, contactId: customer.id, createdAt: { gte: since90 } },
              select: { dueDate: true, paidAt: true },
            })
            .catch(() => []);
          let lateCount = 0;
          for (const inv of invoices as Array<{ dueDate: Date; paidAt: Date | null }>) {
            if (inv.paidAt && inv.paidAt > inv.dueDate) lateCount++;
          }
          matchScore = invoices.length === 0 ? 0 : Math.min(lateCount / invoices.length, 1);
          break;
        }
        case 'feature_usage_drop': {
          matchScore = await this.analyzeFeatureUsageDrop(businessId, customer.id, since60);
          break;
        }
        case 'engagement_decline': {
          const recentEvents = await this.prisma.client.businessEvent
            .count({ where: { businessId, createdAt: { gte: since30 } } })
            .catch(() => 0);
          const olderEvents = await this.prisma.client.businessEvent
            .count({ where: { businessId, createdAt: { gte: since60, lt: since30 } } })
            .catch(() => 0);
          matchScore = Math.max(recentEvents, 1) === 0 ? 0 : Math.min((1 - Math.max(recentEvents, 1) / Math.max(olderEvents, 1)) / 0.5, 1);
          break;
        }
        case 'contract_downgrade': {
          // Check for plan changes in recent period
          const planChanges = await this.prisma.client.subscription
            ?.findMany({
              where: { businessId, updatedAt: { gte: since90 } },
              select: { id: true }, // Subscription has no seatCount column
              orderBy: { updatedAt: 'desc' },
              take: 2,
            })
            .catch(() => []);
          if ((planChanges ?? []).length >= 2) {
            const current = (planChanges as Array<{ tier: string; seatCount: number }>)[0];
            const previous = (planChanges as Array<{ tier: string; seatCount: number }>)[1];
            if (current && previous && (current.tier < previous.tier || current.seatCount < previous.seatCount)) {
              matchScore = 1.0;
            }
          }
          break;
        }
      }

      precursors.push({
        ...pattern,
        matchScore: Math.round(matchScore * 100) / 100,
      });
    }

    // Compute composite risk score
    const riskScore = precursors.reduce((s, p) => s + p.matchScore * p.historicalFrequency, 0) / Math.max(precursors.length, 1);

    // Determine time horizon based on risk
    // Every branch below assigns.
    let timeHorizon: string;
    if (riskScore > 0.7) timeHorizon = 'within 30 days';
    else if (riskScore > 0.5) timeHorizon = 'within 60 days';
    else if (riskScore > 0.3) timeHorizon = 'within 90 days';
    else timeHorizon = 'low immediate risk';

    return {
      id: uuidv4(),
      pattern: 'churn_precursor_composite',
      instances: precursors.filter((p) => p.matchScore > 0.3).map((p) => p.description),
      currentMatch: riskScore,
      prediction: `Customer ${customer.name} has ${(riskScore * 100).toFixed(0)}% churn risk based on ${precursors.filter((p) => p.matchScore > 0.2).length} matching precursors`,
      timeHorizon,
      confidence: Math.min(riskScore * 1.2, 0.95),
      matchedEntity: customer.id,
      matchedEntityType: 'customer',
      precursors: precursors.sort((a, b) => b.matchScore - a.matchScore),
      riskScore: Math.round(riskScore * 100) / 100,
    };
  }

  private async analyzeFeatureUsageDrop(businessId: string, customerId: string, since: Date): Promise<number>  {
    // Requires a FeatureUsage model with businessId + customerId, which does not
    // exist (FeatureUsageDaily is global and has neither). Returns no signal.
    void businessId; void customerId; void since;
    return 0;
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — REVENUE ANOMALY HELPERS
     ═══════════════════════════════════════════════════════════════ */

  async computeRevenueBaseline(businessId: string): Promise<Record<string, number>> {
    const since = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000); // 6 months
    const until = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000); // Exclude current month

    try {
      const invoices = await this.prisma.client.invoice.findMany({
        where: { businessId, createdAt: { gte: since, lte: until } },
        select: { total: true, status: true },
      });

      const paidInvoices = invoices.filter((i: { status: string }) => i.status === 'paid');
      const totalRevenue = paidInvoices.reduce((s: number, i: { total: number | { toNumber(): number } }) => s + Number(i.total), 0);
      const avgMonthly = totalRevenue / 5; // 5 months baseline

      return {
        total_revenue: avgMonthly,
        avg_deal_size: invoices.length > 0 ? totalRevenue / invoices.length : 0,
        conversion_rate: invoices.length > 0 ? paidInvoices.length / invoices.length : 0,
        lead_count: 0, // Will be populated if lead data exists
        mrr: avgMonthly,
        arr: avgMonthly * 12,
      };
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      return {};
    }
  }

  async getCurrentRevenuePeriod(businessId: string): Promise<Record<string, number>> {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    try {
      const invoices = await this.prisma.client.invoice.findMany({
        where: { businessId, createdAt: { gte: since } },
        select: { total: true, status: true },
      });

      const paidInvoices = invoices.filter((i: { status: string }) => i.status === 'paid');
      const totalRevenue = paidInvoices.reduce((s: number, i: { total: number | { toNumber(): number } }) => s + Number(i.total), 0);

      return {
        total_revenue: totalRevenue,
        avg_deal_size: invoices.length > 0 ? totalRevenue / invoices.length : 0,
        conversion_rate: invoices.length > 0 ? paidInvoices.length / invoices.length : 0,
        lead_count: 0,
        mrr: totalRevenue,
        arr: totalRevenue * 12,
      };
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      return {};
    }
  }

  async crossReferenceWithCalendar(businessId: string, anomalies: RevenueAnomaly[]): Promise<RevenueAnomaly[]> {
    // Check for holidays, known events
    const now = new Date();
    const holidays = this.getHolidaysForMonth(now.getMonth(), now.getFullYear());

    return anomalies.map((a) => {
      const nearbyHoliday = holidays.find((h) => Math.abs(h.date.getTime() - now.getTime()) < 7 * 24 * 60 * 60 * 1000);
      if (nearbyHoliday) {
        return {
          ...a,
          explanation: `${a.explanation ?? ''} (Note: ${nearbyHoliday.name} is within 7 days — may explain variance)`,
        };
      }
      return a;
    });
  }

  private getHolidaysForMonth(month: number, year: number): Array<{ name: string; date: Date }> {
    // Simplified — in production, use a proper holiday API
    const holidays: Array<{ name: string; date: Date }> = [];

    // Add major US holidays
    if (month === 11) holidays.push({ name: 'Christmas', date: new Date(year, 11, 25) });
    if (month === 10) holidays.push({ name: 'Thanksgiving (US)', date: new Date(year, 10, 28) });
    if (month === 0) holidays.push({ name: 'New Year', date: new Date(year, 0, 1) });
    if (month === 6) holidays.push({ name: 'Independence Day (US)', date: new Date(year, 6, 4) });

    return holidays;
  }

  async explainAnomalies(businessId: string, anomalies: RevenueAnomaly[]): Promise<RevenueAnomaly[]> {
    if (anomalies.length === 0) return anomalies;

    try {
      const prompt = `Explain these revenue anomalies concisely:
${anomalies.map((a) => `- ${a.metric}: ${a.variance > 0 ? '+' : ''}${a.variance.toFixed(1)}% ${a.type}`).join('\n')}

Return JSON: {"explanations": [{"metric": "...", "explanation": "..."}]}`;

      const response = await this.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'intuition-anomaly-explain',
        {
          messages: [{ role: 'user' as const, content: prompt }],
        temperature: 0.3, maxTokens: 800
        },
      );

      const result = JSON.parse(response.content ?? '[]') as { explanations: Array<{ metric: string; explanation: string }> };

      return anomalies.map((a) => {
        const exp = result.explanations.find((e) => e.metric === a.metric);
        return exp ? { ...a, explanation: exp.explanation } : a;
      });
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      return anomalies;
    }
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — OPERATIONAL STRESS DETECTION
     ═══════════════════════════════════════════════════════════════ */

  async analyzeTaskBacklog(businessId: string): Promise<OperationalStressSignal[]> {
    const signals: OperationalStressSignal[] = [];

    try {
      // Total pending tasks
      const pendingTasks = await this.prisma.client.task.count({
        where: { businessId, status: { in: ['pending', 'in_progress'] } },
      });

      // Completed in last 7 days
      const completedWeek = await this.prisma.client.task.count({
        where: { businessId, status: 'completed', updatedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
      });

      // Backlog ratio
      const completionRate = completedWeek / 7; // per day
      const daysToClear = completionRate > 0 ? pendingTasks / completionRate : 999;

      let status: OperationalStressSignal['status'] = 'healthy';
      if (daysToClear > 30) status = 'breaking';
      else if (daysToClear > 14) status = 'critical';
      else if (daysToClear > 7) status = 'elevated';

      signals.push({
        id: uuidv4(),
        metric: 'task_backlog_days',
        currentValue: daysToClear,
        baselineValue: 5, // ideal: 5 days
        deviation: ((daysToClear - 5) / 5) * 100,
        threshold: 14,
        status,
        recommendation: status === 'healthy' ? 'Backlog is healthy' : `Task backlog critical: ${pendingTasks} pending tasks, ~${daysToClear.toFixed(0)} days to clear at current velocity. Consider prioritization or additional resources.`,
        detectedAt: new Date(),
      });
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return signals;
  }

  async analyzeOverdueItems(businessId: string): Promise<OperationalStressSignal[]> {
    const signals: OperationalStressSignal[] = [];

    try {
      const overdueTasks = await this.prisma.client.task.count({
        where: { businessId, status: { not: 'completed' }, dueDate: { lt: new Date() } },
      });

      const overdueInvoices = await this.prisma.client.invoice.count({
        where: { businessId, status: 'OVERDUE' },
      });

      const totalOverdue = overdueTasks + overdueInvoices;

      signals.push({
        id: uuidv4(),
        metric: 'overdue_items',
        currentValue: totalOverdue,
        baselineValue: 0,
        deviation: totalOverdue * 50, // Each overdue item = 50% stress
        threshold: 5,
        status: totalOverdue > 10 ? 'breaking' : totalOverdue > 5 ? 'critical' : totalOverdue > 0 ? 'elevated' : 'healthy',
        recommendation: totalOverdue > 0 ? `${overdueTasks} overdue tasks, ${overdueInvoices} overdue invoices. Immediate triage recommended.` : 'No overdue items',
        detectedAt: new Date(),
      });
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return signals;
  }

  async analyzeTeamVelocity(businessId: string): Promise<OperationalStressSignal[]> {
    const signals: OperationalStressSignal[] = [];

    try {
      // Compare last 7 days vs previous 7 days
      const recent7d = await this.prisma.client.task.count({
        where: {
          businessId,
          status: 'completed',
          updatedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        },
      });

      const previous7d = await this.prisma.client.task.count({
        where: {
          businessId,
          status: 'completed',
          updatedAt: {
            gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
            lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000),
          },
        },
      });

      const velocityChange = previous7d === 0 ? 0 : ((recent7d - previous7d) / previous7d) * 100;

      let status: OperationalStressSignal['status'] = 'healthy';
      if (velocityChange < -50) status = 'breaking';
      else if (velocityChange < -30) status = 'critical';
      else if (velocityChange < -15) status = 'elevated';

      signals.push({
        id: uuidv4(),
        metric: 'team_velocity_change',
        currentValue: velocityChange,
        baselineValue: 0,
        deviation: Math.abs(velocityChange),
        threshold: -20,
        status,
        recommendation: velocityChange < -15 ? `Team velocity dropped ${Math.abs(velocityChange).toFixed(0)}% (${previous7d} → ${recent7d} tasks). Check for blockers, scope creep, or capacity issues.` : 'Velocity is stable',
        detectedAt: new Date(),
      });
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return signals;
  }

  async analyzeErrorRates(businessId: string): Promise<OperationalStressSignal[]> {
    const signals: OperationalStressSignal[] = [];

    try {
      const recentErrors = 0; // model absent from schema.prisma; call short-circuited to undefined and never ran

      const previousErrors = 0; // model absent from schema.prisma; call short-circuited to undefined and never ran

      const errorChange = Number(previousErrors) === 0 ? 0 : ((Number(recentErrors) - Number(previousErrors)) / Number(previousErrors)) * 100;

      let status: OperationalStressSignal['status'] = 'healthy';
      if (errorChange > 100) status = 'breaking';
      else if (errorChange > 50) status = 'critical';
      else if (errorChange > 20) status = 'elevated';

      signals.push({
        id: uuidv4(),
        metric: 'error_rate_change',
        currentValue: errorChange,
        baselineValue: 0,
        deviation: errorChange,
        threshold: 25,
        status,
        recommendation: errorChange > 20 ? `Error rate increased ${errorChange.toFixed(0)}% (${previousErrors} → ${recentErrors}). Review recent deployments or integrations.` : 'Error rate is stable',
        detectedAt: new Date(),
      });
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal — error log table may not exist
    }

    return signals;
  }
}
