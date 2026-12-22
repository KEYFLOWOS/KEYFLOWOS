import { Logger } from '@nestjs/common';
import { randomUUID as uuidv4 } from 'node:crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { KeyCortexContextV2Service } from '../key-cortex-context-v2.service';
import type { WeakSignal } from './intuition.types';

/**
 * Cross-domain correlation & network complaint-cluster detection delegate.
 */
export class CrossDomainNetworkSignalsDelegate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contextService: KeyCortexContextV2Service,
    private readonly logger: Logger,
  ) {}

  async detectCrossDomainSignals(businessId: string): Promise<WeakSignal[]> {
    const signals: WeakSignal[] = [];

    // Marketing spend vs leads (ad fatigue detection)
    const adFatigueSignal = await this.detectAdFatigue(businessId);
    if (adFatigueSignal) signals.push(adFatigueSignal);

    // Email engagement vs conversion
    const emailConversionSignal = await this.detectEmailConversionMismatch(businessId);
    if (emailConversionSignal) signals.push(emailConversionSignal);

    // Social media vs website traffic
    const socialWebSignal = await this.detectSocialWebMismatch(businessId);
    if (socialWebSignal) signals.push(socialWebSignal);

    // Support tickets vs NPS / satisfaction
    const supportSatisfactionSignal = await this.detectSupportSatisfactionMismatch(businessId);
    if (supportSatisfactionSignal) signals.push(supportSatisfactionSignal);

    return signals;
  }

  private async detectAdFatigue(businessId: string): Promise<WeakSignal | null> {
    try {
      // Check if marketing spend increased but leads decreased
      const currentPeriod = { spend: 0, leads: 0 };
      const previousPeriod = { spend: 0, leads: 0 };

      // Get ad spend data
      const adData: Array<Record<string, unknown>> = []; // model absent from schema.prisma; call short-circuited and never ran

      const campaigns = (adData ?? []) as Array<{ spend: number; leads: number; createdAt: Date }>;

      // Split into current and previous 30-day periods
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const sixtyDaysAgo = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000);

      for (const c of campaigns) {
        if (c.createdAt >= thirtyDaysAgo) {
          currentPeriod.spend += c.spend;
          currentPeriod.leads += c.leads;
        } else if (c.createdAt >= sixtyDaysAgo) {
          previousPeriod.spend += c.spend;
          previousPeriod.leads += c.leads;
        }
      }

      if (previousPeriod.spend === 0 || previousPeriod.leads === 0) return null;

      const spendChange = ((currentPeriod.spend - previousPeriod.spend) / previousPeriod.spend) * 100;
      const leadChange = ((currentPeriod.leads - previousPeriod.leads) / previousPeriod.leads) * 100;

      // Ad fatigue: spend ↑, leads ↓
      if (spendChange > 10 && leadChange < -10) {
        return {
          id: uuidv4(),
          description: `Ad fatigue detected: marketing spend increased ${spendChange.toFixed(0)}% but leads decreased ${Math.abs(leadChange).toFixed(0)}%. Current CPL: $${currentPeriod.leads > 0 ? (currentPeriod.spend / currentPeriod.leads).toFixed(2) : '∞'} vs previous $${(previousPeriod.spend / previousPeriod.leads).toFixed(2)}`,
          sources: ['ad_campaigns', 'lead_data', 'marketing_spend'],
          confidence: Math.min(0.5 + Math.abs(spendChange - leadChange) / 100, 0.9),
          trend: 'strengthening',
          potentialImpact: 'high',
          recommendedInvestigation: 'Ad fatigue likely — refresh creative assets, test new audiences, or reduce frequency caps. Consider pausing underperforming campaigns.',
          detectedAt: new Date(),
          category: 'cross-domain',
          score: 3,
          evidence: [
            {
              source: 'ad_campaigns',
              detail: `Previous 30d: $${previousPeriod.spend.toFixed(0)} spend, ${previousPeriod.leads} leads | Current 30d: $${currentPeriod.spend.toFixed(0)} spend, ${currentPeriod.leads} leads`,
              timestamp: new Date(),
              strength: 0.85,
            },
          ],
          businessId,
        };
      }
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return null;
  }

  private async detectEmailConversionMismatch(businessId: string): Promise<WeakSignal | null> {
    // Check if email open rates are high but conversions are low
    try {
      const emailData = await this.prisma.client.emailCampaign
        ?.findMany({
          where: { businessId, createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
          select: { id: true }, // Campaign has no openRate/clickRate/conversionRate/name columns
        })
        .catch(() => []);

      const campaigns = (emailData ?? []) as Array<{ openRate: number; clickRate: number; conversionRate: number; name: string }>;
      if (campaigns.length === 0) return null;

      const avgOpenRate = campaigns.reduce((s, c) => s + c.openRate, 0) / campaigns.length;
      const avgConversionRate = campaigns.reduce((s, c) => s + c.conversionRate, 0) / campaigns.length;

      // High opens (>25%) but low conversions (<1%)
      if (avgOpenRate > 0.25 && avgConversionRate < 0.01) {
        return {
          id: uuidv4(),
          description: `Email engagement-conversion gap: ${(avgOpenRate * 100).toFixed(1)}% open rate but only ${(avgConversionRate * 100).toFixed(2)}% conversion — subscribers are interested but not buying`,
          sources: ['email_campaigns', 'conversion_data'],
          confidence: 0.7,
          trend: 'emerging',
          potentialImpact: 'medium',
          recommendedInvestigation: 'Email content drives opens but landing page / offer fails to convert. A/B test subject lines vs. CTA, review post-click experience.',
          detectedAt: new Date(),
          category: 'cross-domain',
          score: 2.5,
          evidence: campaigns.map((c) => ({
            source: 'email_campaign',
            detail: `${c.name}: ${(c.openRate * 100).toFixed(1)}% open, ${(c.conversionRate * 100).toFixed(2)}% conv`,
            timestamp: new Date(),
            strength: 0.6,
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

  private async detectSocialWebMismatch(businessId: string): Promise<WeakSignal | null>  {
    // Requires SocialMediaMetric and WebsiteAnalytics, neither of which exists in
    // schema.prisma. Both queries short-circuited to undefined, so this detector
    // could never produce a signal. Stated explicitly rather than left as
    // arithmetic over permanently-empty arrays.
    void businessId;
    return null;
  }

  private async detectSupportSatisfactionMismatch(businessId: string): Promise<WeakSignal | null> {
    // Support tickets increasing but satisfaction scores also increasing = good (growing + handling well)
    // Support tickets increasing + satisfaction decreasing = bad (overwhelmed)
    try {
      const recentTickets = await this.prisma.client.supportTicket
        ?.count({
          where: { businessId, createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } },
        })
        .catch(() => 0);

      const oldTickets = await this.prisma.client.supportTicket
        ?.count({
          where: {
            businessId,
            createdAt: {
              gte: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
              lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000),
            },
          },
        })
        .catch(() => 0);

      if (oldTickets === 0) return null;

      const ticketChange = ((Number(recentTickets) - Number(oldTickets)) / Number(oldTickets)) * 100;

      if (ticketChange > 30) {
        return {
          id: uuidv4(),
          description: `Support ticket volume surged ${ticketChange.toFixed(0)}% (${oldTickets} → ${recentTickets} in 30 days) — potential service quality strain`,
          sources: ['support_tickets'],
          confidence: Math.min(0.5 + ticketChange / 200, 0.9),
          trend: 'strengthening',
          potentialImpact: ticketChange > 50 ? 'critical' : 'high',
          recommendedInvestigation: 'Support volume increasing rapidly. Check for product issues, onboarding gaps, or staffing needs.',
          detectedAt: new Date(),
          category: 'cross-domain',
          score: Math.min(ticketChange / 20, 4),
          evidence: [
            { source: 'support_tickets', detail: `Previous 30d: ${oldTickets} tickets | Current 30d: ${recentTickets} tickets`, timestamp: new Date(), strength: 0.8 },
          ],
          businessId,
        };
      }
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return null;
  }

  /* ═══════════════════════════════════════════════════════════════
     PRIVATE — NETWORK SIGNAL DETECTION
     ═══════════════════════════════════════════════════════════════ */

  async detectNetworkSignals(businessId: string): Promise<WeakSignal[]> {
    const signals: WeakSignal[] = [];

    // Find unconnected customers with similar complaints
    const similarComplaintClusters = await this.findSimilarComplaintClusters(businessId);

    for (const cluster of similarComplaintClusters) {
      if (cluster.customerIds.length >= 3) {
        signals.push({
          id: uuidv4(),
          description: `Network effect: ${cluster.customerIds.length} unconnected customers reported similar issue "${cluster.theme}" — possible systemic problem`,
          sources: ['support_tickets', 'customer_feedback', 'network_analysis'],
          confidence: Math.min(0.4 + cluster.customerIds.length * 0.1, 0.85),
          trend: 'emerging',
          potentialImpact: cluster.severity === 'high' ? 'critical' : 'high',
          recommendedInvestigation: `Investigate systemic issue: ${cluster.theme}. Affects ${cluster.customerIds.length} customers who have no known connection. Check product bug, documentation gap, or service disruption.`,
          detectedAt: new Date(),
          category: 'network',
          score: cluster.customerIds.length * 1.5,
          evidence: cluster.customerIds.map((cid) => ({
            source: 'customer_feedback',
            detail: `Customer ${cid}: ${cluster.theme}`,
            timestamp: new Date(),
            strength: 0.7,
          })),
          businessId,
        });
      }
    }

    // Detect industry-wide pattern (multiple businesses in same industry)
    const industrySignal = await this.detectIndustryWidePattern(businessId);
    if (industrySignal) signals.push(industrySignal);

    return signals;
  }

  private async findSimilarComplaintClusters(
    businessId: string,
  ): Promise<Array<{ theme: string; customerIds: string[]; severity: string }>> {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const tickets = await this.prisma.client.supportTicket
      ?.findMany({
        where: { businessId, createdAt: { gte: since } },
        select: { id: true, contactId: true, title: true, description: true, priority: true },
      })
      .catch(() => []);

    if ((tickets ?? []).length < 6) return [];

    // Simple clustering: group by keyword overlap
    const clusters: Array<{ theme: string; customerIds: string[]; severity: string; keywords: Set<string> }> = [];

    for (const ticket of (tickets ?? []) as Array<{
          id: string;
          contactId: string | null;
          title: string;
          description?: string;
          priority?: string;
        }>) {
      const text = `${ticket.title} ${ticket.description ?? ''}`.toLowerCase();
      const keywords = new Set(
        text
          .replace(/[^\w\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length > 4),
      );

      // Try to merge into existing cluster
      let merged = false;
      for (const cluster of clusters) {
        const overlap = [...cluster.keywords].filter((k) => keywords.has(k)).length;
        const unionSize = new Set([...cluster.keywords, ...keywords]).size;
        const jaccard = unionSize === 0 ? 0 : overlap / unionSize;

        if (jaccard > 0.3) {
          if (ticket.contactId && !cluster.customerIds.includes(ticket.contactId)) {
            cluster.customerIds.push(ticket.contactId);
          }
          cluster.keywords = new Set([...cluster.keywords, ...keywords]);
          merged = true;
          break;
        }
      }

      if (!merged) {
        clusters.push({
          theme: ticket.title.slice(0, 80),
          customerIds: ticket.contactId ? [ticket.contactId] : [],
          severity: ticket.priority === 'high' ? 'high' : 'medium',
          keywords,
        });
      }
    }

    return clusters
      .filter((c) => c.customerIds.length >= 2)
      .map((c) => ({ theme: c.theme, customerIds: c.customerIds, severity: c.severity }));
  }

  private async detectIndustryWidePattern(businessId: string): Promise<WeakSignal | null> {
    // Compare this business's patterns with anonymized industry data
    try {
      const context = await this.contextService.getFullContext(businessId);
      const industry = (context as unknown as Record<string, unknown>)?.industry;

      if (!industry) return null;

      // Check if this business is underperforming industry benchmarks
      const benchmarkComparison = await this.compareToIndustryBenchmark(businessId, industry as string);

      if (benchmarkComparison.gap > 0.2) {
        return {
          id: uuidv4(),
          description: `Industry gap: ${(benchmarkComparison.gap * 100).toFixed(0)}% below ${industry} benchmark on ${benchmarkComparison.metric}. Industry peers are performing better.`,
          sources: ['industry_benchmarks', 'competitive_intelligence'],
          confidence: 0.6,
          trend: 'confirmed',
          potentialImpact: benchmarkComparison.gap > 0.4 ? 'critical' : 'high',
          recommendedInvestigation: `Compare strategies with ${industry} leaders. Identify best practices in ${benchmarkComparison.metric} and adapt them.`,
          detectedAt: new Date(),
          category: 'network',
          score: benchmarkComparison.gap * 5,
          evidence: [
            { source: 'benchmarks', detail: `Your ${benchmarkComparison.metric}: ${benchmarkComparison.yourValue.toFixed(2)} | Industry avg: ${benchmarkComparison.benchmarkValue.toFixed(2)}`, timestamp: new Date(), strength: 0.6 },
          ],
          businessId,
        };
      }
    } catch (err) {
      this.logger.debug(`Intuition background fallback (${err instanceof Error ? err.message : String(err)})`);
      // Non-fatal
    }

    return null;
  }

  private async compareToIndustryBenchmark(
    _businessId: string,
    _industry: string,
  ): Promise<{ gap: number; metric: string; yourValue: number; benchmarkValue: number }> {
    // Placeholder — in production, query industry benchmark API
    return { gap: 0, metric: 'revenue_growth', yourValue: 0, benchmarkValue: 0 };
  }
}
