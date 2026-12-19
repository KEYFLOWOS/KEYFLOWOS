import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { Logger } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { RedisService } from '../../../core/redis/redis.service';
import { InvoiceStatus } from '@prisma/client';
import { format } from 'date-fns';
import { type FullBusinessContext, type ContextDiff } from '../key-cortex-context-v2.service';

export interface KeyCortexContextFormatHost {
  readonly redis: RedisService;
  readonly prisma: PrismaService;
  readonly logger: Logger;
}

export class KeyCortexContextFormatDelegate {
  constructor(private readonly host: KeyCortexContextFormatHost) {}

  /* ─────── Format Context for AI Prompt ─────── */

  formatContextForPrompt(context: FullBusinessContext): string {
    const sections: string[] = [];

    sections.push(`=== KEYFLOWOS BUSINESS CONTEXT ===`);
    sections.push(`Business: ${context.businessId} | Assembled: ${context.timestamp.toISOString()}`);
    sections.push(`Health Score: ${context.summary.healthScore}/100 | Alerts: ${context.summary.alerts.length}`);
    sections.push('');

    // ── CRM ──
    sections.push(`--- CRM ---`);
    sections.push(`Contacts: ${context.crm.totalContacts} | New leads this week: ${context.crm.newLeadsThisWeek}`);
    sections.push(`Conversion rate: ${context.crm.conversionRateThisMonth}%`);
    if (context.crm.hotLeads.length) {
      sections.push(`Hot leads (${context.crm.hotLeads.length}):`);
      context.crm.hotLeads.slice(0, 5).forEach((l) => {
        sections.push(`  - ${l.name} (score: ${l.score}, stage: ${l.stage})`);
      });
    }
    if (context.crm.overdueTasks.length) {
      sections.push(`Overdue tasks (${context.crm.overdueTasks.length}):`);
      context.crm.overdueTasks.slice(0, 3).forEach((t) => {
        sections.push(`  - ${t.title} (${t.contactName}, ${t.priority})`);
      });
    }
    sections.push('');

    // ── Commerce ──
    sections.push(`--- COMMERCE ---`);
    sections.push(`Revenue: $${context.commerce.revenueThisMonth.toLocaleString()} this month | $${context.commerce.revenueThisWeek.toLocaleString()} this week`);
    sections.push(`Outstanding: $${context.commerce.outstandingInvoices.total.toLocaleString()} (${context.commerce.outstandingInvoices.count} invoices)`);
    sections.push(`Overdue: $${context.commerce.outstandingInvoices.overdueTotal.toLocaleString()} (${context.commerce.outstandingInvoices.overdue} invoices) | Collection rate: ${context.commerce.collectionRate}%`);
    sections.push(`Avg invoice: $${context.commerce.averageInvoiceValue.toLocaleString()} | Invoices this month: ${context.commerce.totalInvoicesThisMonth}`);
    if (context.commerce.topProducts.length) {
      sections.push(`Top products:`);
      context.commerce.topProducts.slice(0, 3).forEach((p) => {
        sections.push(`  - ${p.name}: $${p.revenue.toLocaleString()} (${p.totalSold} sold)`);
      });
    }
    sections.push('');

    // ── Bookings ──
    sections.push(`--- BOOKINGS ---`);
    sections.push(`Today: ${context.bookings.todayBookings.count} appts (${context.bookings.todayBookings.completed} done, ${context.bookings.todayBookings.remaining} remaining)`);
    sections.push(`Completion rate: ${context.bookings.completionRate}% | No-shows: ${context.bookings.noShows.thisWeek} this week`);
    sections.push(`Busiest day: ${context.bookings.busiestDayThisWeek}`);
    if (context.bookings.upcomingAppointments.length) {
      sections.push(`Upcoming:`);
      context.bookings.upcomingAppointments.slice(0, 3).forEach((a) => {
        sections.push(`  - ${a.contactName}: ${a.service} at ${format(new Date(a.date), 'MMM d h:mm a')}`);
      });
    }
    sections.push('');

    // ── Communications ──
    sections.push(`--- COMMUNICATIONS ---`);
    sections.push(`Messages: ${context.communications.messagesSentThisWeek} sent / ${context.communications.messagesReceivedThisWeek} received this week`);
    sections.push(`Response rate: ${context.communications.responseRates.overall}%`);
    if (context.communications.activeCampaigns.length) {
      sections.push(`Active campaigns:`);
      context.communications.activeCampaigns.forEach((c) => {
        sections.push(`  - ${c.name}: ${c.openRate}% open, ${c.clickRate}% click`);
      });
    }
    sections.push('');

    // ── Autopilot ──
    sections.push(`--- AUTOPILOT ---`);
    sections.push(`Active tasks: ${context.autopilot.activeTasks.length} | Pending approvals: ${context.autopilot.pendingApprovals}`);
    sections.push(`Workflows running: ${context.autopilot.workflowsRunning} | Automation rate: ${context.autopilot.automationRate}%`);
    sections.push(`Delegation loop: ${context.autopilot.delegationLoopStatus.efficiency}% efficiency (${context.autopilot.delegationLoopStatus.tasksCompletedToday}/${context.autopilot.delegationLoopStatus.tasksDelegatedToday} today)`);
    sections.push('');

    // ── Inbox ──
    sections.push(`--- INBOX ---`);
    sections.push(`Unread: ${context.inbox.unreadMessages} messages in ${context.inbox.unreadThreads} threads`);
    sections.push(`Action required: ${context.inbox.threadsRequiringAction} | Avg response: ${context.inbox.avgResponseTime}h`);
    if (context.inbox.urgentMessages.length) {
      sections.push(`Urgent:`);
      context.inbox.urgentMessages.slice(0, 3).forEach((m) => {
        sections.push(`  - ${m.sender}: ${m.preview.substring(0, 60)}...`);
      });
    }
    sections.push('');

    // ── Genome ──
    sections.push(`--- GENOME ---`);
    sections.push(`Stage: ${context.genome.currentStage} (${context.genome.stageProgress}% progress) | Readiness: ${context.genome.readinessScore}/100`);
    sections.push(`Trajectory: ${context.genome.growthTrajectory}`);
    if (context.genome.recommendations.length) {
      sections.push(`Recommendations:`);
      context.genome.recommendations.slice(0, 3).forEach((r) => {
        sections.push(`  - ${r}`);
      });
    }
    sections.push('');

    // ── Device captures ──
    sections.push(`--- DEVICE CAPTURES ---`);
    sections.push(`Recent captures: ${context.device.recentCaptures.length} | Pending review: ${context.device.pendingCaptures}`);
    if (context.device.highConfidenceContacts.length) {
      sections.push(`High-confidence extracted contacts: ${context.device.highConfidenceContacts.length}`);
    }
    if (context.device.linkedCommandItems.length) {
      sections.push(`Linked command items: ${context.device.linkedCommandItems.map((c) => c.title).slice(0, 3).join(', ')}`);
    }
    sections.push('');

    // ── Alerts ──
    if (context.summary.alerts.length) {
      sections.push(`=== ALERTS (${context.summary.alerts.length}) ===`);
      context.summary.alerts.forEach((a) => sections.push(`! ${a}`));
    }

    sections.push('=== END CONTEXT ===');

    const prompt = sections.join('\n');

    // Rough token estimation (1 token ~ 4 chars for English)
    if (prompt.length > 16000) {
      return prompt.substring(0, 16000) + '\n[Context truncated for token limit]';
    }
    return prompt;
  }

  /* ─────── Context Diff ─────── */

  async getContextDiff(businessId: string, since: Date): Promise<ContextDiff> {
    const cacheKey = `key_cortex:diff:${businessId}:${since.getTime()}`;
    try {
      const cached = await this.host.redis.get(cacheKey);
      if (cached) return JSON.parse(cached) as ContextDiff;
    } catch (__nfErr) { logNonFatalError('key-cortex-context-v2.service', __nfErr);
      // ignore
    }

    const changes: ContextDiff['changes'] = [];
    let newLeads = 0;
    let newPayments = 0;
    let newTasks = 0;
    let newMessages = 0;

    // Use += so the initial 0 is read before any reassignment (avoids no-useless-assignment lint rule)

    try {
      // New leads since
      newLeads += await this.host.prisma.client.contact.count({
        where: { businessId, createdAt: { gte: since }, status: 'lead' },
      });
      if (newLeads > 0) {
        changes.push({
          module: 'crm',
          type: 'added',
          description: `${newLeads} new lead${newLeads > 1 ? 's' : ''} created`,
          severity: newLeads >= 5 ? 'warning' : 'info',
          timestamp: new Date(),
        });
      }

      // New payments since
      const payments = await this.host.prisma.client.payment.findMany({
        where: { businessId, createdAt: { gte: since }, status: 'completed' },
        select: { amount: true },
      });
      newPayments += payments.length;
      const paymentTotal = payments.reduce((s: any, p: any) => s + Number(p.amount || 0), 0);
      if (newPayments > 0) {
        changes.push({
          module: 'commerce',
          type: 'added',
          description: `$${paymentTotal.toLocaleString()} received in ${newPayments} payment${newPayments > 1 ? 's' : ''}`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // New tasks since
      newTasks += await this.host.prisma.client.autopilotTask.count({
        where: { businessId, createdAt: { gte: since } },
      });
      if (newTasks > 0) {
        changes.push({
          module: 'autopilot',
          type: 'added',
          description: `${newTasks} new task${newTasks > 1 ? 's' : ''} created`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // New messages since
      newMessages += await this.host.prisma.client.message.count({
        where: { businessId, createdAt: { gte: since } },
      });
      if (newMessages > 0) {
        changes.push({
          module: 'inbox',
          type: 'added',
          description: `${newMessages} new message${newMessages > 1 ? 's' : ''}`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // Overdue invoices check
      const newlyOverdue = await this.host.prisma.client.invoice.count({
        where: {
          businessId,
          dueDate: { gte: since, lt: new Date() },
          status: { in: [InvoiceStatus.SENT, InvoiceStatus.PENDING] },
        },
      });
      if (newlyOverdue > 0) {
        changes.push({
          module: 'commerce',
          type: 'updated',
          description: `${newlyOverdue} invoice${newlyOverdue > 1 ? 's' : ''} became overdue`,
          severity: 'critical',
          timestamp: new Date(),
        });
      }

      // New bookings since
      const newBookings = await this.host.prisma.client.booking.count({
        where: { businessId, createdAt: { gte: since } },
      });
      if (newBookings > 0) {
        changes.push({
          module: 'bookings',
          type: 'added',
          description: `${newBookings} new booking${newBookings > 1 ? 's' : ''}`,
          severity: 'info',
          timestamp: new Date(),
        });
      }

      // Cancelled bookings since
      const cancelledBookings = await this.host.prisma.client.booking.count({
        where: {
          businessId,
          updatedAt: { gte: since },
          status: BookingStatus.CANCELLED,
        },
      });
      if (cancelledBookings > 0) {
        changes.push({
          module: 'bookings',
          type: 'updated',
          description: `${cancelledBookings} booking${cancelledBookings > 1 ? 's' : ''} cancelled`,
          severity: 'warning',
          timestamp: new Date(),
        });
      }

      const diff: ContextDiff = {
        businessId,
        since,
        changes,
        summary: `Since ${since.toISOString()}: ${newLeads} new leads, ${newPayments} payments, ${newTasks} tasks, ${newMessages} messages`,
        newLeads,
        newPayments,
        newTasks,
        newMessages,
        alertsTriggered: changes.filter((c: any) => c.severity === 'critical' || c.severity === 'warning').length,
      };

      await this.host.redis.set(cacheKey, JSON.stringify(diff), 300);
      return diff;
    } catch (error: any) {
      this.host.logger.error(`[getContextDiff] Error for ${businessId}: ${error.message}`);
      return {
        businessId,
        since,
        changes: [],
        summary: 'Error computing diff',
        newLeads: 0,
        newPayments: 0,
        newTasks: 0,
        newMessages: 0,
        alertsTriggered: 0,
      };
    }
  }
}
