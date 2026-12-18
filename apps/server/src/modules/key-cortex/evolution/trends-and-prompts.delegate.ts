import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { PrismaService } from '../../../core/prisma/prisma.service';

/**
 * Prompt builders and time-series trend queries for KEY Evolution learning & pattern detection.
 */
export class EvolutionTrendsAndPromptsDelegate {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Build the AI prompt for preference analysis.
   */
  buildPreferenceAnalysisPrompt(
    interactions: Array<{
      query: string;
      recommendation: string;
      recommendationType: string;
      userAction: string;
      createdAt: Date;
    }>,
  ): string {
    const summary = interactions
      .slice(0, 50)
      .map((i: any) =>
          `- [${i.userAction}] ${i.recommendationType}: "${i.query.substring(0, 100)}" -> "${i.recommendation.substring(0, 100)}"`,
      )
      .join('\n');

    return `Analyse the following interaction history and extract the user's preference profile.

Interactions (most recent first):
${summary}

Based on these interactions, what is the user's preferred:
1. Response length (short / medium / long)
2. Communication tone (professional, casual, enthusiastic, direct, etc.)
3. Communication style (concise, detailed, bullet points, narrative, etc.)

Respond with ONLY a JSON object containing these fields.`;
  }

  /**
   * Build time-series data payload for pattern detection.
   */
  buildTimeSeriesPayload(
    interactions: Array<{ userAction: string; recommendationType: string; createdAt: Date; outcomeValue: number | null }>,
    invoiceTrends: Array<{ date: string; count: number; total: number }>,
    contactTrends: Array<{ date: string; count: number }>,
    supportTrends: Array<{ date: string; count: number }>,
  ): string {
    // Aggregate interactions by day
    const dailyInteractions: Record<string, { accepted: number; rejected: number; ignored: number }> = {};
    for (const i of interactions) {
      const date = i.createdAt.toISOString().split('T')[0];
      if (!dailyInteractions[date]) {
        dailyInteractions[date] = { accepted: 0, rejected: 0, ignored: 0 };
      }
      dailyInteractions[date][i.userAction as 'accepted' | 'rejected' | 'ignored']++;
    }

    return `Business Activity Data (last 90 days):

## Daily Interaction Summary
${Object.entries(dailyInteractions)
      .map(([date, stats]) => `- ${date}: ${stats.accepted} accepted, ${stats.rejected} rejected, ${stats.ignored} ignored`)
      .join('\n')}

## Invoice Trends (by day)
${invoiceTrends.map((t: any) => `- ${t.date}: ${t.count} invoices, $${t.total} total`).join('\n')}

## Contact/Lead Trends (by day)
${contactTrends.map((t: any) => `- ${t.date}: ${t.count} new contacts`).join('\n')}

## Support Ticket Trends (by day)
${supportTrends.map((t: any) => `- ${t.date}: ${t.count} tickets`).join('\n')}

Analyse this data and detect all meaningful business patterns.`;
  }

  /**
   * Get invoice creation trends by day.
   */
  async getInvoiceTrends(
    businessId: string,
    since: Date,
  ): Promise<Array<{ date: string; count: number; total: number }>> {
    const invoices = await (this.prisma.client as any).invoice.findMany({
      where: {
        businessId,
        createdAt: { gte: since },
      },
      select: {
        createdAt: true,
        total: true,
      },
    });

    const byDay: Record<string, { count: number; total: number }> = {};
    for (const inv of invoices) {
      const date = inv.createdAt.toISOString().split('T')[0];
      if (!byDay[date]) {
        byDay[date] = { count: 0, total: 0 };
      }
      byDay[date].count++;
      byDay[date].total += Number(inv.total) || 0;
    }

    return Object.entries(byDay)
      .map(([date, stats]) => ({ date, ...stats }))
      .sort((a: any, b: any) => a.date.localeCompare(b.date));
  }

  /**
   * Get contact/lead creation trends by day.
   */
  async getContactTrends(
    businessId: string,
    since: Date,
  ): Promise<Array<{ date: string; count: number }>> {
    const contacts = await (this.prisma.client as any).contact.findMany({
      where: {
        businessId,
        createdAt: { gte: since },
      },
      select: { createdAt: true },
    });

    const byDay: Record<string, number> = {};
    for (const c of contacts) {
      const date = c.createdAt.toISOString().split('T')[0];
      byDay[date] = (byDay[date] ?? 0) + 1;
    }

    return Object.entries(byDay)
      .map(([date, count]) => ({ date, count }))
      .sort((a: any, b: any) => a.date.localeCompare(b.date));
  }

  /**
   * Get support ticket creation trends by day.
   */
  async getSupportTrends(
    businessId: string,
    since: Date,
  ): Promise<Array<{ date: string; count: number }>> {
    try {
      const tickets = await (this.prisma.client as any).helpdeskTicket.findMany({
        where: {
          businessId,
          createdAt: { gte: since },
        },
        select: { createdAt: true },
      });

      const byDay: Record<string, number> = {};
      for (const t of tickets) {
        const date = t.createdAt.toISOString().split('T')[0];
        byDay[date] = (byDay[date] ?? 0) + 1;
      }

      return Object.entries(byDay)
        .map(([date, count]) => ({ date, count }))
        .sort((a: any, b: any) => a.date.localeCompare(b.date));
    } catch (__nfErr) { logNonFatalError('key-cortex-evolution.service', __nfErr);
      // helpdeskTicket table may not exist in all deployments
      return [];
    }
  }

}
