import { Logger } from '@nestjs/common';
import { randomUUID as uuidv4 } from 'node:crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { WeakSignal } from './intuition.types';

export type GetActiveCustomersFn = (
  businessId: string,
) => Promise<Array<{ id: string; name: string }>>;

export type AnalyzeEngagementTrendFn = (
  businessId: string,
  contactId: string,
  since: Date,
) => Promise<{ declineRate: number; dataPoints: string[] }>;

/**
 * Behavioral & temporal anomaly weak-signal detection delegate.
 */
export class BehavioralTemporalSignalsDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly getActiveCustomers: GetActiveCustomersFn,
    private readonly analyzeEngagementTrend: AnalyzeEngagementTrendFn,
    private readonly logger: Logger,
  ) {}

  async detectBehavioralSignals(businessId: string): Promise<WeakSignal[]> {
    const signals: WeakSignal[] = [];
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    // Customer engagement patterns
    const customers = await this.getActiveCustomers(businessId);

    for (const customer of customers) {
      const contactId = customer.id;

      // Check for declining engagement
      const engagementTrend = await this.analyzeEngagementTrend(businessId, contactId, since);

      if (engagementTrend.declineRate > 0.3) {
        // >30% engagement drop
        signals.push({
          id: uuidv4(),
          description: `Customer ${customer.name} (${contactId}) engagement dropped ${(engagementTrend.declineRate * 100).toFixed(0)}% over 30 days — potential churn precursor`,
          sources: ['engagement_metrics', 'activity_logs'],
          confidence: Math.min(engagementTrend.declineRate * 1.5, 0.9),
          trend: 'weakening',
          potentialImpact: 'high',
          recommendedInvestigation: `Reach out to ${customer.name} — engagement has dropped significantly. Check for dissatisfaction or competing solutions.`,
          detectedAt: new Date(),
          category: 'behavioral',
          score: engagementTrend.declineRate * 3,
          evidence: engagementTrend.dataPoints.map((dp) => ({
            source: 'engagement',
            detail: dp,
            timestamp: new Date(),
            strength: 0.7,
          })),
          businessId,
        });
      }

      // Check for unusual login patterns
      const loginPattern = await this.analyzeLoginPattern(businessId, contactId);
      if (loginPattern.anomalyScore > 0.6) {
        signals.push({
          id: uuidv4(),
          description: `Customer ${customer.name} shows unusual activity pattern: ${loginPattern.description}`,
          sources: ['login_logs', 'activity_metrics'],
          confidence: loginPattern.anomalyScore,
          trend: 'emerging',
          potentialImpact: 'medium',
          recommendedInvestigation: `Review account activity for ${customer.name}: ${loginPattern.recommendation}`,
          detectedAt: new Date(),
          category: 'behavioral',
          score: loginPattern.anomalyScore * 2,
          evidence: [
            {
              source: 'login_pattern',
              detail: loginPattern.description,
              timestamp: new Date(),
              strength: loginPattern.anomalyScore,
            },
          ],
          businessId,
        });
      }
    }

    return signals;
  }

  computeEngagementTrendFromEvents(
    recentEvents: Array<{ createdAt: Date }>,
    since: Date,
  ): { declineRate: number; dataPoints: string[] } {
    if (recentEvents.length < 6) return { declineRate: 0, dataPoints: [] };

    // Bin events by week
    const weeklyCounts: number[] = [];
    let currentWeek = 0;
    let weekStart = new Date(since);

    for (const event of recentEvents as Array<{ createdAt: Date }>) {
      while (event.createdAt > new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000)) {
        weeklyCounts.push(currentWeek);
        currentWeek = 0;
        weekStart = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000);
      }
      currentWeek++;
    }
    weeklyCounts.push(currentWeek);

    if (weeklyCounts.length < 3) return { declineRate: 0, dataPoints: [] };

    // Linear regression on weekly counts
    const n = weeklyCounts.length;
    const firstHalf = weeklyCounts.slice(0, Math.floor(n / 2));
    const secondHalf = weeklyCounts.slice(Math.floor(n / 2));

    const firstAvg = firstHalf.reduce((s, v) => s + v, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((s, v) => s + v, 0) / secondHalf.length;

    const declineRate = firstAvg === 0 ? 0 : (firstAvg - secondAvg) / firstAvg;

    return {
      declineRate: Math.max(0, declineRate),
      dataPoints: weeklyCounts.map((c, i) => `Week ${i + 1}: ${c} events`),
    };
  }

  private async analyzeLoginPattern(
    _businessId: string,
    _customerId: string,
  ): Promise<{ anomalyScore: number; description: string; recommendation: string }> {
    // Simplified — in production, query login/session tables
    return {
      anomalyScore: 0,
      description: 'No anomalies detected',
      recommendation: 'None',
    };
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — TEMPORAL SIGNAL DETECTION
     ═══════════════════════════════════════════════════════════════ */

  async detectTemporalAnomalies(businessId: string): Promise<WeakSignal[]> {
    const signals: WeakSignal[] = [];

    // Get historical revenue cycles
    const cycles = await this.identifyRevenueCycles(businessId);

    // Compare current period to expected cycle
    const currentRevenue = await this.getCurrentPeriodRevenue(businessId);

    for (const cycle of cycles) {
      const expectedForThisPeriod = cycle.expectedValue;
      const actual = currentRevenue;

      if (expectedForThisPeriod === 0) continue;

      const variance = ((actual - expectedForThisPeriod) / expectedForThisPeriod) * 100;

      // If current period deviates significantly from cycle expectation
      if (Math.abs(variance) > 20) {
        signals.push({
          id: uuidv4(),
          description: `Revenue ${variance > 0 ? 'above' : 'below'} ${cycle.name} expectation by ${Math.abs(variance).toFixed(1)}% (${actual.toFixed(0)} vs expected ${expectedForThisPeriod.toFixed(0)}) — historical ${cycle.strength.toFixed(2)} cycle strength`,
          sources: ['revenue_data', 'temporal_analysis'],
          confidence: Math.min(cycle.strength * Math.abs(variance) / 50, 0.9),
          trend: variance > 0 ? 'strengthening' : 'weakening',
          potentialImpact: Math.abs(variance) > 40 ? 'critical' : 'high',
          recommendedInvestigation: `Revenue is ${Math.abs(variance).toFixed(0)}% ${variance > 0 ? 'above' : 'below'} the typical ${cycle.period} pattern. Investigate whether this is a structural shift or temporary anomaly.`,
          detectedAt: new Date(),
          category: 'temporal',
          score: cycle.strength * Math.abs(variance) / 20,
          evidence: [
            {
              source: 'temporal_cycle',
              detail: `${cycle.name}: expected ${expectedForThisPeriod.toFixed(2)}, actual ${actual.toFixed(2)}`,
              timestamp: new Date(),
              strength: cycle.strength,
            },
          ],
          businessId,
        });
      }
    }

    // Check for day-of-week anomalies
    const dowSignal = await this.detectDayOfWeekAnomaly(businessId);
    if (dowSignal) signals.push(dowSignal);

    return signals;
  }

  private async identifyRevenueCycles(businessId: string): Promise<Array<{ name: string; period: string; expectedValue: number; strength: number }>> {
    const cycles: Array<{ name: string; period: string; expectedValue: number; strength: number }> = [];

    try {
      // Monthly cycle detection (PostgreSQL EXTRACT over mapped `invoices` table)
      const monthlyRevenue = await this.prisma.client.$queryRaw`
        SELECT
          EXTRACT(MONTH FROM created_at)::int as month,
          EXTRACT(YEAR FROM created_at)::int as year,
          AVG(total)::float as "avgRevenue"
        FROM invoices
        WHERE business_id = ${businessId}
        AND deleted_at IS NULL
        AND created_at >= ${new Date(Date.now() - 365 * 24 * 60 * 60 * 1000)}
        GROUP BY EXTRACT(YEAR FROM created_at), EXTRACT(MONTH FROM created_at)
        ORDER BY year, month
      `;

      const monthlyData = (monthlyRevenue as Array<{ month: number; year: number; avgRevenue: number }>);
      if (monthlyData.length >= 6) {
        const values = monthlyData.map((m) => Number(m.avgRevenue));
        const avg = values.reduce((s, v) => s + v, 0) / values.length;
        const variance = values.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / values.length;
        const strength = avg === 0 ? 0 : Math.min(variance / (avg * avg), 1);

        // Get expected value for current month
        const currentMonth = new Date().getMonth() + 1;
        const sameMonthData = monthlyData.filter((m) => Number(m.month) === currentMonth);
        const expectedValue = sameMonthData.length > 0
          ? sameMonthData.reduce((s, m) => s + Number(m.avgRevenue), 0) / sameMonthData.length
          : avg;

        cycles.push({
          name: 'monthly_revenue_cycle',
          period: 'monthly',
          expectedValue,
          strength,
        });
      }
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return cycles;
  }

  private async getCurrentPeriodRevenue(businessId: string): Promise<number> {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const result = await this.prisma.client.invoice
      .aggregate({
        where: { businessId, createdAt: { gte: since } },
        _avg: { total: true },
      })
      .catch(() => ({ _avg: { total: 0 } }));

    return Number(result._avg.total ?? 0);
  }

  private async detectDayOfWeekAnomaly(businessId: string): Promise<WeakSignal | null> {
    try {
      const dowRevenue = await this.prisma.client.$queryRaw`
        SELECT
          (EXTRACT(DOW FROM created_at)::int + 1) as dow,
          AVG(total)::float as "avgRevenue",
          COUNT(*)::bigint as count
        FROM invoices
        WHERE business_id = ${businessId}
        AND deleted_at IS NULL
        AND created_at >= ${new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)}
        GROUP BY EXTRACT(DOW FROM created_at)
        ORDER BY dow
      `;

      const data = dowRevenue as Array<{ dow: number; avgRevenue: number; count: bigint }>;
      if (data.length < 3) return null;

      const values = data.map((d) => Number(d.avgRevenue));
      const avg = values.reduce((s, v) => s + v, 0) / values.length;
      const maxVal = Math.max(...values);
      const minVal = Math.min(...values);

      // Check for extreme day-of-week effect
      if (maxVal / Math.max(minVal, 1) > 3) {
        const maxDay = data.find((d) => Number(d.avgRevenue) === maxVal);
        const minDay = data.find((d) => Number(d.avgRevenue) === minVal);
        const dayNames = ['', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

        return {
          id: uuidv4(),
          description: `Strong day-of-week revenue effect: ${dayNames[maxDay?.dow ?? 0]} is ${(maxVal / Math.max(minVal, 1)).toFixed(1)}× higher than ${dayNames[minDay?.dow ?? 0]} (${maxVal.toFixed(0)} vs ${minVal.toFixed(0)})`,
          sources: ['revenue_data', 'temporal_analysis'],
          confidence: 0.75,
          trend: 'confirmed',
          potentialImpact: 'medium',
          recommendedInvestigation: `Consider day-of-week targeting for marketing and sales efforts. ${dayNames[maxDay?.dow ?? 0]} shows significantly higher revenue.`,
          detectedAt: new Date(),
          category: 'temporal',
          score: 2,
          evidence: data.map((d) => ({
            source: 'revenue_by_dow',
            detail: `${dayNames[d.dow]}: avg ${Number(d.avgRevenue).toFixed(2)} (${Number(d.count)} invoices)`,
            timestamp: new Date(),
            strength: 0.7,
          })),
          businessId,
        };
      }
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return null;
  }
}
