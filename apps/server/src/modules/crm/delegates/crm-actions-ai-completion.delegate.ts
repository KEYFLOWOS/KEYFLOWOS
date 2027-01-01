import { Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../../core/ports/ai-usage.port';
import { contactWhereBase } from '../crm.helpers';
import { CrmTimelineService } from '../crm-timeline.service';
import { CONTACT_EVENT } from '@keyflow/shared';

export type AiNextAction = {
  type: 'follow_up' | 'send_quote' | 'payment_reminder' | 'add_note' | 'review_request' | 'referral_request' | 'thank_you' | 're_engage';
  contactId: string;
  contactName: string;
  reason: string;
  priority: 'high' | 'medium' | 'low';
};

export interface CrmActionsAiCompletionHost {
  logger: Logger;
  prisma: PrismaService;
  aiUsage: AiUsagePort;
  timeline: CrmTimelineService;
  db: PrismaService['client'];
  contactName(c: { firstName?: string | null; lastName?: string | null }): string;
  daysBetween(from: Date, to: Date): number;
  toNum(v: unknown): number;
  contactScope(businessId: string, visibility?: Prisma.ContactWhereInput | null): { scope: Prisma.ContactWhereInput; ofScope: { contact: Prisma.ContactWhereInput } };
  getFallbackAiActions(stale: any[], highScore: any[], overdue: any[], newLeads: any[], completedBookings: any[], highRevInactive: any[], paidClients: any[]): AiNextAction[];
  findAiStaleContacts(scope: Prisma.ContactWhereInput, fourteenDaysAgo: Date): Promise<any[]>;
  findAiHighScoreNoQuote(scope: Prisma.ContactWhereInput): Promise<any[]>;
  findAiNewLeadsNoNotes(scope: Prisma.ContactWhereInput, sevenDaysAgo: Date): Promise<any[]>;
}

export class CrmActionsAiCompletionDelegate {
  constructor(private readonly host: CrmActionsAiCompletionHost) {}


  async completeNextAction(businessId: string, actionId: string): Promise<{ success: boolean; message: string }> {
    const parts = actionId.split('_');
    if (parts.length < 2) {
      return { success: false, message: 'Invalid action ID format' };
    }

    const [type, ...rest] = parts;
    const id = rest.join('_');

    try {
      const taskTypes = ['task', 'scheduled', 'pending'];
      if (taskTypes.includes(type)) {
        const task = await this.host.db.contactTask.findFirst({
          where: { id, contact: contactWhereBase(businessId) },
        });
        if (!task) return { success: false, message: 'Task not found' };
        await this.host.db.contactTask.update({
          where: { id },
          data: { status: 'DONE', completedAt: new Date() },
        });
        await this.host.timeline.logEvent(
          businessId,
          task.contactId,
          CONTACT_EVENT.TASK_COMPLETED,
          { source: 'engage', taskId: id, actionType: type },
          { source: 'engage' },
        );
        return { success: true, message: 'Task completed' };
      }

      const contactActionTypes = [
        'cold', 'stale', 'leadnurture', 'warmup', 'newlead',
        'hotlead', 'sendquote', 'clientcheckin', 'upsell', 'winback',
        'nextsched',
      ];
      if (contactActionTypes.includes(type)) {
        const contact = await this.host.db.contact.findFirst({
          where: { ...contactWhereBase(businessId), id },
        });
        if (!contact) return { success: false, message: 'Contact not found' };
        await this.host.timeline.logEvent(
          businessId,
          id,
          CONTACT_EVENT.ACTION_COMPLETED,
          { source: 'engage', actionType: type },
          { source: 'engage' },
        );
        await this.host.db.contact.update({
          where: { id },
          data: { lastInteractionAt: new Date(), updatedAt: new Date() },
        });
        return { success: true, message: 'Action marked complete' };
      }

      if (type === 'quote' || type === 'expiring') {
        const quote = await this.host.db.quote.findFirst({
          where: { id, businessId },
        });
        if (!quote) return { success: false, message: 'Quote not found' };
        if (quote.contactId) {
          await this.host.timeline.logEvent(
            businessId,
            quote.contactId,
            CONTACT_EVENT.ACTION_COMPLETED,
            { source: 'engage', actionType: `${type}_follow_up`, quoteId: id },
            { source: 'engage' },
          );
          await this.host.db.contact.update({
            where: { id: quote.contactId },
            data: { lastInteractionAt: new Date(), updatedAt: new Date() },
          });
        }
        return { success: true, message: 'Quote follow-up marked complete' };
      }

      if (type === 'invoice') {
        const invoice = await this.host.db.invoice.findFirst({
          where: { id, businessId },
        });
        if (!invoice) return { success: false, message: 'Invoice not found' };
        if (invoice.contactId) {
          await this.host.timeline.logEvent(
            businessId,
            invoice.contactId,
            CONTACT_EVENT.ACTION_COMPLETED,
            { source: 'engage', actionType: 'payment_reminder', invoiceId: id },
            { source: 'engage' },
          );
        }
        return { success: true, message: 'Payment reminder marked complete' };
      }

      if (type === 'convert') {
        const quote = await this.host.db.quote.findFirst({
          where: { id, businessId },
        });
        if (!quote) return { success: false, message: 'Quote not found' };
        return { success: true, message: 'Quote conversion action marked complete' };
      }

      if (type === 'booking') {
        const booking = await this.host.db.booking.findFirst({
          where: { id, contact: contactWhereBase(businessId) },
          select: { contactId: true },
        });
        if (!booking) return { success: false, message: 'Booking not found' };
        if (booking.contactId) {
          await this.host.timeline.logEvent(
            businessId,
            booking.contactId,
            CONTACT_EVENT.ACTION_COMPLETED,
            { source: 'engage', actionType: 'booking_prep' },
            { source: 'engage' },
          );
        }
        return { success: true, message: 'Booking prep marked complete' };
      }

      if (type === 'thankyou') {
        const invoice = await this.host.db.invoice.findFirst({
          where: { id, businessId },
        });
        if (!invoice) return { success: false, message: 'Invoice not found' };
        if (invoice.contactId) {
          await this.host.timeline.logEvent(
            businessId,
            invoice.contactId,
            CONTACT_EVENT.ACTION_COMPLETED,
            { source: 'engage', actionType: 'thank_you_sent' },
            { source: 'engage' },
          );
        }
        return { success: true, message: 'Thank you marked complete' };
      }

      return { success: true, message: 'Action marked complete' };
    } catch (error: any) {
      console.error('Error completing action:', error);
      return { success: false, message: 'Failed to complete action' };
    }
  }



  async getAiNextActions(businessId: string, visibility?: Prisma.ContactWhereInput | null): Promise<AiNextAction[]> {
    const { scope, ofScope } = this.host.contactScope(businessId, visibility);
    const now = new Date();
    const DAY = 24 * 60 * 60 * 1000;
    const threeDaysAgo = new Date(now.getTime() - 3 * DAY);
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * DAY);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY);
    const [
      staleContacts,
      highScoreNoQuote,
      overdueInvoiceContacts,
      newLeadsNoNotes,
      recentlyCompletedBookings,
      highRevenueInactive,
      recentlyPaidClients,
      business,
    ] = await Promise.all([
      this.host.findAiStaleContacts(scope, fourteenDaysAgo),
      this.host.findAiHighScoreNoQuote(scope),
      this.host.db.contact.findMany({
        where: {
          ...scope,
          invoices: { some: { status: 'OVERDUE', deletedAt: null } },
        },
        select: {
          id: true, firstName: true, lastName: true, status: true,
          preferredChannel: true, phone: true, email: true,
          invoices: {
            where: { status: 'OVERDUE', deletedAt: null },
            select: { total: true, dueDate: true, invoiceNumber: true },
            orderBy: { dueDate: 'asc' },
          },
        },
        take: 10,
      }),
      this.host.findAiNewLeadsNoNotes(scope, sevenDaysAgo),
      this.host.db.booking.findMany({
        where: {
          contact: scope,
          status: 'COMPLETED',
          endTime: { gte: threeDaysAgo, lte: now },
        },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, preferredChannel: true } },
          service: { select: { name: true, price: true } },
        },
        take: 5,
        orderBy: { endTime: 'desc' },
      }),
      this.host.db.contact.findMany({
        where: {
          ...scope,
          status: 'CLIENT',
          lastInteractionAt: { lte: thirtyDaysAgo },
          invoices: { some: { status: 'PAID', deletedAt: null } },
        },
        select: {
          id: true, firstName: true, lastName: true,
          lastInteractionAt: true, preferredChannel: true,
          invoices: {
            where: { status: 'PAID', deletedAt: null },
            select: { total: true },
          },
        },
        orderBy: { lastInteractionAt: 'asc' },
        take: 5,
      }),
      this.host.db.invoice.findMany({
        where: {
          businessId,
          ...ofScope,
          status: 'PAID',
          paidAt: { gte: sevenDaysAgo },
        },
        include: {
          contact: { select: { id: true, firstName: true, lastName: true, preferredChannel: true } },
        },
        take: 5,
        orderBy: { paidAt: 'desc' },
      }),
      this.host.db.business.findUnique({
        where: { id: businessId },
        select: { name: true, industry: true, archetype: true },
      }),
    ]);

    const contactProfiles: string[] = [];

    for (const c of staleContacts.slice(0, 5)) {
      const name = this.host.contactName(c);
      const daysSince = this.host.daysBetween(new Date(c.lastInteractionAt || now), now);
      const engagement = c._count;
      contactProfiles.push(
        `STALE: "${name}" (id:${c.id}) | status:${c.status} | silent:${daysSince}d | score:${c.leadScore ?? 'N/A'} | ` +
        `bookings:${engagement.bookings} invoices:${engagement.invoices} events:${engagement.events} | ` +
        `channel:${c.preferredChannel || 'unknown'} | company:${c.companyName || 'N/A'} | tags:${c.tags?.join(',') || 'none'}`
      );
    }
    for (const c of highScoreNoQuote.slice(0, 5)) {
      const name = this.host.contactName(c);
      const daysInPipeline = this.host.daysBetween(new Date(c.createdAt), now);
      contactProfiles.push(
        `HOT_LEAD: "${name}" (id:${c.id}) | status:${c.status} | score:${c.leadScore} | ` +
        `pipeline:${daysInPipeline}d | events:${c._count.events} bookings:${c._count.bookings} | ` +
        `company:${c.companyName || 'N/A'} | NO QUOTE/INVOICE SENT`
      );
    }
    for (const c of overdueInvoiceContacts.slice(0, 5)) {
      const name = this.host.contactName(c);
      const totalOverdue = c.invoices.reduce((sum: number, inv: any) => sum + (Number(inv.total) || 0), 0);
      const oldestDue = c.invoices[0]?.dueDate;
      const daysPast = oldestDue ? this.host.daysBetween(new Date(oldestDue), now) : 0;
      contactProfiles.push(
        `OVERDUE: "${name}" (id:${c.id}) | ${c.invoices.length} invoice(s) | TTD ${totalOverdue.toLocaleString()} total | ` +
        `oldest:${daysPast}d past due | refs:${c.invoices.map((i: any) => i.invoiceNumber).join(',')} | ` +
        `channel:${c.preferredChannel || 'unknown'} | has_email:${!!c.email} has_phone:${!!c.phone}`
      );
    }
    for (const c of newLeadsNoNotes.slice(0, 5)) {
      const name = this.host.contactName(c);
      const daysAgo = this.host.daysBetween(new Date(c.createdAt), now);
      contactProfiles.push(
        `NEW_LEAD: "${name}" (id:${c.id}) | added:${daysAgo}d ago | source:${c.source || 'unknown'} | ` +
        `company:${c.companyName || 'N/A'} | has_email:${!!c.email} has_phone:${!!c.phone} | NO NOTES YET`
      );
    }
    for (const b of recentlyCompletedBookings.slice(0, 3)) {
      if (!b.contact) continue;
      const name = this.host.contactName(b.contact);
      const hoursAgo = Math.round((now.getTime() - new Date(b.endTime).getTime()) / (60 * 60 * 1000));
      contactProfiles.push(
        `POST_SESSION: "${name}" (id:${b.contact.id}) | completed:${hoursAgo}h ago | ` +
        `service:${b.service?.name || 'N/A'} | revenue:TTD ${b.service?.price || 0} | ` +
        `channel:${b.contact.preferredChannel || 'unknown'} | NEEDS FOLLOW-UP & REVIEW REQUEST`
      );
    }
    for (const c of highRevenueInactive.slice(0, 3)) {
      const name = this.host.contactName(c);
      const daysSince = this.host.daysBetween(new Date(c.lastInteractionAt || now), now);
      const totalPaid = c.invoices.reduce((sum: number, inv: any) => sum + (Number(inv.total) || 0), 0);
      contactProfiles.push(
        `HIGH_VALUE_DORMANT: "${name}" (id:${c.id}) | lifetime:TTD ${totalPaid.toLocaleString()} | ` +
        `inactive:${daysSince}d | channel:${c.preferredChannel || 'unknown'} | AT RISK OF CHURN`
      );
    }
    for (const inv of recentlyPaidClients.slice(0, 3)) {
      if (!inv.contact) continue;
      const name = this.host.contactName(inv.contact);
      contactProfiles.push(
        `RECENT_PAYMENT: "${name}" (id:${inv.contact.id}) | paid:TTD ${this.host.toNum(inv.total).toLocaleString()} | ` +
        `channel:${inv.contact.preferredChannel || 'unknown'} | OPPORTUNITY FOR THANK YOU / REVIEW / REFERRAL`
      );
    }

    if (contactProfiles.length === 0) {
      return [];
    }

    const knownContactIds = new Set<string>();
    for (const c of staleContacts) knownContactIds.add(c.id);
    for (const c of highScoreNoQuote) knownContactIds.add(c.id);
    for (const c of overdueInvoiceContacts) knownContactIds.add(c.id);
    for (const c of newLeadsNoNotes) knownContactIds.add(c.id);
    for (const b of recentlyCompletedBookings) if (b.contact?.id) knownContactIds.add(b.contact.id);
    for (const c of highRevenueInactive) knownContactIds.add(c.id);
    for (const inv of recentlyPaidClients) if (inv.contact?.id) knownContactIds.add(inv.contact.id);

    const businessContext = business
      ? `Business: "${business.name}" | Industry: ${business.industry || 'service'} | Type: ${business.archetype || 'general'}`
      : 'Business: Caribbean service business';

    try {
      const result = await this.host.aiUsage.callAi({
        businessId,
        feature: 'crm_next_actions',
        model: 'gpt-4o-mini',
        maxTokens: 1200,
        temperature: 0.3,
        messages: [
          {
            role: 'system',
            content: `You are an elite CRM strategist for a Caribbean service business (Trinidad & Tobago, TTD currency). You think like a revenue-focused business advisor — every action you suggest should either protect existing revenue, unlock new revenue, or strengthen a relationship that leads to revenue.

${businessContext}

ANALYZE the contact profiles below and return a prioritized JSON array of next-best-actions. Each action MUST have:
- "type": one of "follow_up" | "send_quote" | "payment_reminder" | "add_note" | "review_request" | "referral_request" | "thank_you" | "re_engage"
- "contactId": the contact's ID (exact match from data)
- "contactName": the contact's name
- "reason": specific, actionable reason referencing actual data (max 100 chars). Never generic — cite numbers, days, amounts.
- "priority": "high" | "medium" | "low"
- "estimatedImpact": "revenue" | "retention" | "growth" — what business outcome does this action serve?
- "confidence": 0.0-1.0 — how confident are you this is the right action?

PRIORITIZATION RULES (in order):
1. REVENUE AT RISK: Overdue invoices > TTD 500 are always high priority. Cite the amount.
2. HOT LEADS GOING COLD: High-score leads without quotes — every day in pipeline without a proposal loses momentum.
3. POST-SESSION GOLD: Within 48h of a completed booking is the best time for reviews, referrals, and upsells.
4. HIGH-VALUE DORMANCY: Clients with strong revenue history going silent is a churn signal. Re-engage before they leave.
5. RELATIONSHIP BUILDING: Thank-you messages after payments build loyalty. Review/referral requests from happy clients fuel growth.
6. NEW LEAD CAPTURE: New leads without notes means no qualification — add notes to progress them.
7. STALE RE-ENGAGEMENT: Contacts silent 14+ days need a touch, but prioritize by their revenue potential.

TONE RULES:
- Be specific: "Follow up on TTD 2,400 overdue invoice INV-042 — 12 days past due" NOT "Follow up on payment"
- Be actionable: Start reasons with a verb — "Send", "Call", "Schedule", "Request", "Thank"
- Be data-driven: Reference scores, amounts, days, counts from the profile data
- Caribbean warmth: These are relationship-first businesses — suggestions should feel human, not transactional

Return max 10 actions. Sort by priority (high first), then by estimated impact (revenue > retention > growth), then by confidence. Return ONLY the JSON array, no markdown.`,
          },
          {
            role: 'user',
            content: `Contacts requiring attention:\n\n${contactProfiles.join('\n')}`,
          },
        ],
        outputCategory: 'general',
      });

      const parsed = JSON.parse(result.content.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim());
      if (!Array.isArray(parsed)) return [];

      const validTypes = ['follow_up', 'send_quote', 'payment_reminder', 'add_note', 'review_request', 'referral_request', 'thank_you', 're_engage'];
      const validPriorities = ['high', 'medium', 'low'];

      return parsed
        .filter((a: any) =>
          a && typeof a === 'object' &&
          validTypes.includes(a.type) &&
          typeof a.contactId === 'string' &&
          knownContactIds.has(a.contactId) &&
          typeof a.contactName === 'string' &&
          typeof a.reason === 'string' &&
          validPriorities.includes(a.priority)
        )
        .slice(0, 10)
        .map((a: any) => ({
          type: a.type as AiNextAction['type'],
          contactId: a.contactId,
          contactName: a.contactName,
          reason: a.reason.slice(0, 140),
          priority: a.priority,
        }));
    } catch (err: any) {
      this.host.logger.warn('AI next actions generation failed', (err as Error).message);
      return this.host.getFallbackAiActions(
        staleContacts, highScoreNoQuote, overdueInvoiceContacts, newLeadsNoNotes,
        recentlyCompletedBookings, highRevenueInactive, recentlyPaidClients,
      );
    }
  }



  getFallbackAiActions(
    stale: any[],
    highScore: any[],
    overdue: any[],
    newNoNotes: any[],
    completedBookings?: any[],
    highRevInactive?: any[],
    recentPaid?: any[],
  ): AiNextAction[] {
    const actions: AiNextAction[] = [];

    for (const c of overdue.slice(0, 2)) {
      const totalOverdue = c.invoices?.reduce((sum: number, inv: any) => sum + (Number(inv.total) || 0), 0) ?? 0;
      actions.push({
        type: 'payment_reminder',
        contactId: c.id,
        contactName: this.host.contactName(c),
        reason: `Collect TTD ${totalOverdue.toLocaleString()} overdue from ${this.host.contactName(c)}`,
        priority: 'high',
      });
    }
    for (const c of highScore.slice(0, 2)) {
      actions.push({
        type: 'send_quote',
        contactId: c.id,
        contactName: this.host.contactName(c),
        reason: `Send proposal to ${this.host.contactName(c)} — lead score ${c.leadScore}, no quote sent yet`,
        priority: 'high',
      });
    }
    if (completedBookings) {
      for (const b of completedBookings.slice(0, 2)) {
        if (!b.contact) continue;
        actions.push({
          type: 'follow_up',
          contactId: b.contact.id,
          contactName: this.host.contactName(b.contact),
          reason: `Send post-session follow-up to ${this.host.contactName(b.contact)} — ${b.service?.name || 'booking'} just completed`,
          priority: 'high',
        });
      }
    }
    if (highRevInactive) {
      for (const c of highRevInactive.slice(0, 2)) {
        actions.push({
          type: 'follow_up',
          contactId: c.id,
          contactName: this.host.contactName(c),
          reason: `Re-engage high-value client ${this.host.contactName(c)} — going dormant`,
          priority: 'high',
        });
      }
    }
    for (const c of stale.slice(0, 2)) {
      actions.push({
        type: 'follow_up',
        contactId: c.id,
        contactName: this.host.contactName(c),
        reason: `Re-engage ${this.host.contactName(c)} — no interaction in 14+ days`,
        priority: 'medium',
      });
    }
    if (recentPaid) {
      for (const inv of recentPaid.slice(0, 1)) {
        if (!inv.contact) continue;
        actions.push({
          type: 'follow_up',
          contactId: inv.contact.id,
          contactName: this.host.contactName(inv.contact),
          reason: `Thank ${this.host.contactName(inv.contact)} for recent payment — build loyalty`,
          priority: 'medium',
        });
      }
    }
    for (const c of newNoNotes.slice(0, 2)) {
      actions.push({
        type: 'add_note',
        contactId: c.id,
        contactName: this.host.contactName(c),
        reason: `Qualify new lead ${this.host.contactName(c)} — no notes captured yet`,
        priority: 'low',
      });
    }

    return actions.slice(0, 10);
  }
}
