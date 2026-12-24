import { format } from 'date-fns';
import { type FullBusinessContext } from '../key-cortex-context-v2.service';

export type KeyCortexContextFormatHost = object;

export class KeyCortexContextFormatDelegate {
  constructor(private readonly _host?: KeyCortexContextFormatHost) {}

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
}
