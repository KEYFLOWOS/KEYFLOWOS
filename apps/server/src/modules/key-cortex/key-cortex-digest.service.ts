/**
 * KEY Cortex Digest Service — Phase D.2
 *
 * Generates daily and weekly business briefings by composing the business
 * mental model, insight reports, and recent memory context into a structured
 * digest. Digests can be delivered through the CommunicationsService facade.
 */

import { Inject, Injectable, Logger, Optional, ServiceUnavailableException, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyBiEngineService } from './key-bi-engine.service';
import { KeyCortexInsightService } from './key-cortex-insight.service';
import { KeyCortexMemoryRetrievalService } from './key-cortex-memory-retrieval.service';
import { CommunicationsService } from '../communications/communications.service';
import { ActionNotClearedError, KeyActionBoundaryService } from '../key-autonomy/action-boundary/key-action-boundary.service';
import { SystemEmailService } from '../notifications/system-email.service';

export interface KeyCortexDigest {
  businessId: string;
  generatedAt: Date;
  period: 'daily' | 'weekly';
  summary: string;
  highlights: string[];
  alerts: string[];
  opportunities: string[];
  actions: string[];
}

type DigestEmailSender = {
  sendTransactional?: (args: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }) => Promise<unknown>;
  send?: (args: {
    to: string;
    subject: string;
    html: string;
    text?: string;
  }) => Promise<unknown>;
};

@Injectable()
export class KeyCortexDigestService {
  private readonly logger = new Logger(KeyCortexDigestService.name);

  constructor(
    private readonly biEngine: KeyBiEngineService,
    private readonly insightService: KeyCortexInsightService,
    private readonly memoryRetrieval: KeyCortexMemoryRetrievalService,
    private readonly communications: CommunicationsService,
    @Inject(forwardRef(() => KeyActionBoundaryService))
    private readonly actionBoundary: KeyActionBoundaryService,
    @Optional() @Inject(PrismaService) private readonly prisma?: PrismaService,
    @Optional()
    @Inject(forwardRef(() => SystemEmailService))
    private readonly systemEmail?: SystemEmailService & DigestEmailSender,
  ) {}

  /**
   * Generate a daily digest for a business.
   */
  async generateDailyDigest(businessId: string): Promise<KeyCortexDigest> {
    return this.generateDigest(businessId, 'daily');
  }

  /**
   * Generate a weekly digest for a business.
   */
  async generateWeeklyDigest(businessId: string): Promise<KeyCortexDigest> {
    return this.generateDigest(businessId, 'weekly');
  }

  /**
   * Generate and deliver a daily digest via the communications facade.
   * Falls back to a broadcast when no primary contact is configured.
   */
  async deliverDailyDigest(
    businessId: string,
    channel: 'email' | 'whatsapp' | 'sms' = 'email',
  ): Promise<{ digest: KeyCortexDigest; result: { success: boolean; contentId?: string; error?: string } }> {
    const digest = await this.generateDailyDigest(businessId);
    const result = await this.sendDigest(businessId, digest, channel);
    return { digest, result };
  }

  /**
   * Generate and deliver a weekly digest via the communications facade.
   */
  async deliverWeeklyDigest(
    businessId: string,
    channel: 'email' | 'whatsapp' | 'sms' = 'email',
  ): Promise<{ digest: KeyCortexDigest; result: { success: boolean; contentId?: string; error?: string } }> {
    const digest = await this.generateWeeklyDigest(businessId);
    const result = await this.sendDigest(businessId, digest, channel);
    return { digest, result };
  }

  private async generateDigest(
    businessId: string,
    period: 'daily' | 'weekly',
  ): Promise<KeyCortexDigest> {
    const [mentalModel, report, memories] = await Promise.all([
      this.biEngine.getMentalModel(businessId),
      this.insightService.generateBusinessReport(businessId, period).catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : String(err);
        this.logger.warn(`[generateDigest] insight report failed for ${businessId}: ${msg}`);
        return null;
      }),
      this.memoryRetrieval
        // MEM-DOC-EXTRACTION-SIGHT: the digest goes to the business owners, who read revenue: document extractions count.
        .retrieveContext(businessId, { limit: 10, boostRecency: true, documentExtractions: true })
        .catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(`[generateDigest] memory retrieval failed for ${businessId}: ${msg}`);
          return [];
        }),
    ]);

    const highlights: string[] = [];
    const alerts: string[] = [];
    const opportunities: string[] = [];
    const actions: string[] = [];

    if (mentalModel) {
      highlights.push(
        `Health score: ${mentalModel.healthScore}/100 (${mentalModel.healthStatus})`,
      );

      for (const risk of mentalModel.topRisks.slice(0, 3)) {
        alerts.push(`${risk.title} — ${risk.reason} (${risk.severity})`);
      }

      for (const opp of mentalModel.topOpportunities.slice(0, 3)) {
        opportunities.push(`${opp.title} — ${opp.reason}`);
      }

      for (const item of mentalModel.attentionItems.slice(0, 3)) {
        actions.push(`${item.title} (${item.count} item${item.count === 1 ? '' : 's'}, ${item.priority} priority)`);
      }
    }

    if (report) {
      highlights.push(
        `Revenue ${report.revenue.growthDirection} (${report.revenue.growthRate}% vs last period)`,
      );

      for (const priority of report.topPriorities.slice(0, 3)) {
        if (!actions.includes(priority)) {
          actions.push(priority);
        }
      }

      for (const opp of report.opportunities.slice(0, 3)) {
        const line = `${opp.title} — ${opp.description}`;
        if (!opportunities.includes(line)) {
          opportunities.push(line);
        }
      }

      if (report.churnRisks.length > 0) {
        alerts.push(`${report.churnRisks.length} churn risk(s) detected`);
      }
    }

    if (memories.length > 0) {
      highlights.push(`${memories.length} relevant memory fragment(s) from the last 90 days`);
    }

    const summary = this.buildSummary(businessId, period, mentalModel, report);

    return {
      businessId,
      generatedAt: new Date(),
      period,
      summary,
      highlights: highlights.slice(0, 5),
      alerts: alerts.slice(0, 5),
      opportunities: opportunities.slice(0, 5),
      actions: actions.slice(0, 5),
    };
  }

  private buildSummary(
    businessId: string,
    period: 'daily' | 'weekly',
    mentalModel: Awaited<ReturnType<KeyBiEngineService['getMentalModel']>>,
    report: Awaited<ReturnType<KeyCortexInsightService['generateBusinessReport']>> | null,
  ): string {
    const parts: string[] = [];
    const periodLabel = period === 'daily' ? 'Today' : 'This week';

    parts.push(`${periodLabel}'s digest for ${businessId}:`);

    if (mentalModel) {
      parts.push(`health is ${mentalModel.healthStatus} (${mentalModel.healthScore}/100).`);
    }

    if (report) {
      parts.push(
        `Revenue ${report.revenue.growthDirection} ${Math.abs(report.revenue.growthRate)}% with ${report.revenue.invoiceCount} invoice(s).`,
      );
    }

    const alertCount = (mentalModel?.topRisks.length ?? 0) + (report?.churnRisks.length ?? 0);
    if (alertCount > 0) {
      parts.push(`${alertCount} alert(s) need attention.`);
    }

    return parts.join(' ');
  }

  private async resolveOwnerEmails(businessId: string): Promise<string[]> {
    const findMany = this.prisma?.client?.membership?.findMany;
    if (typeof findMany !== 'function') {
      return [];
    }
    const rows = (await findMany({
      where: { businessId, role: 'OWNER' },
      select: {
        userId: true,
        role: true,
        user: { select: { id: true, email: true, deletedAt: true, bannedAt: true } },
      },
    })) as Array<{
      role?: string;
      user?: { email?: string | null; deletedAt?: Date | null; bannedAt?: Date | null } | null;
    }>;

    const seen = new Set<string>();
    const emails: string[] = [];
    for (const row of rows) {
      if (row.role && row.role !== 'OWNER') continue;
      const user = row.user;
      if (!user || user.deletedAt || user.bannedAt) continue;
      const email = typeof user.email === 'string' ? user.email.trim() : '';
      if (!email) continue;
      const lower = email.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      emails.push(email);
    }
    return emails;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  async sendDigest(
    businessId: string,
    digest: KeyCortexDigest,
    channel: 'email' | 'whatsapp' | 'sms',
    actionId?: string | null,
  ): Promise<{ success: boolean; contentId?: string; error?: string }> {
    // D-384 Ruling 2 + D-385 Ruling 4 (IA-012 R6 / R5B-S6):
    // Non-email KEY outbound digests are pinned off for v1. Email digests go strictly to
    // the business's own active owners resolved from Membership.role === 'OWNER' (never via
    // CRM contact tag broadcast).
    if (channel !== 'email') {
      return {
        success: false,
        error: 'KEY outbound digests are restricted to business owner email in v1',
      };
    }

    const ownerEmails = await this.resolveOwnerEmails(businessId);
    if (ownerEmails.length === 0) {
      return {
        success: false,
        error: 'No active business owner email found for digest delivery',
      };
    }

    const body = this.formatDigestBody(digest);
    const subject = `KEY ${digest.period === 'daily' ? 'Daily' : 'Weekly'} Business Digest`;
    const html = `<pre style="font-family:sans-serif;white-space:pre-wrap">${this.escapeHtml(body)}</pre>`;

    try {
      const outcome = await this.actionBoundary.admitGovernedEffect(
        businessId,
        'proactive_digest_delivery',
        {
          digestType: digest.period,
          periodLabel: digest.period,
          recipientCount: ownerEmails.length,
        },
        {
          surface: 'PRO_AUTO_MONITOR',
          principalUserId: null,
          actionId: actionId ?? null,
        },
        async () => {
          const sender = this.systemEmail;
          const sendFn =
            typeof sender?.sendTransactional === 'function'
              ? (args: { to: string; subject: string; html: string; text: string }) =>
                  sender.sendTransactional!(args)
              : typeof sender?.send === 'function'
                ? (args: { to: string; subject: string; html: string; text: string }) =>
                    sender.send!(args)
                : null;
          if (!sendFn) {
            return {
              success: false,
              error: 'System email service unavailable for owner digest delivery',
            };
          }

          let lastId: string | undefined;
          let sentCount = 0;
          let lastError: string | undefined;
          for (const to of ownerEmails) {
            try {
              const res = (await sendFn({ to, subject, html, text: body })) as
                | { id?: string }
                | undefined;
              sentCount++;
              if (res && typeof res.id === 'string') lastId = res.id;
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : String(err);
              this.logger.warn(`[sendDigest] failed for ${businessId}: ${msg}`);
              lastError = msg;
            }
          }

          if (sentCount === 0) {
            return { success: false, error: lastError ?? 'Owner digest email delivery failed' };
          }
          return {
            success: true,
            ...(lastId ? { contentId: lastId } : {}),
            ...(lastError ? { error: lastError } : {}),
          };
        },
      );
      return outcome.result;
    } catch (err: unknown) {
      if (err instanceof ActionNotClearedError || err instanceof ServiceUnavailableException) {
        this.logger.debug(`[sendDigest] refused by boundary for ${businessId}: ${err.message}`);
        return { success: false, error: err.message };
      }
      throw err;
    }
  }

  private formatDigestBody(digest: KeyCortexDigest): string {
    const lines: string[] = [digest.summary, ''];

    if (digest.highlights.length > 0) {
      lines.push('Highlights:');
      digest.highlights.forEach((h) => lines.push(`• ${h}`));
      lines.push('');
    }

    if (digest.alerts.length > 0) {
      lines.push('Alerts:');
      digest.alerts.forEach((a) => lines.push(`• ${a}`));
      lines.push('');
    }

    if (digest.opportunities.length > 0) {
      lines.push('Opportunities:');
      digest.opportunities.forEach((o) => lines.push(`• ${o}`));
      lines.push('');
    }

    if (digest.actions.length > 0) {
      lines.push('Suggested actions:');
      digest.actions.forEach((a) => lines.push(`• ${a}`));
      lines.push('');
    }

    return lines.join('\n');
  }
}
