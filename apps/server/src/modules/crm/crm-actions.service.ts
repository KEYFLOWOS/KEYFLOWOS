import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';
import { contactWhereBase } from './crm.helpers';
import { CrmTimelineService } from './crm-timeline.service';
import { CrmActionsAiCompletionDelegate, type CrmActionsAiCompletionHost, type AiNextAction } from './delegates/crm-actions-ai-completion.delegate';

type NextAction = {
  id: string;
  type: 'follow_up' | 'send_quote' | 'call' | 'email' | 'payment_reminder' | 'task';
  contactId: string;
  contactName: string;
  description: string;
  aiDraft?: string;
  estimatedTime: number;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  dueDate?: string;
  value?: number;
};

type AutopilotAction = {
  id: string;
  type: 'follow_up' | 'birthday' | 'payment_reminder' | 'check_in' | 'offer';
  status: 'completed' | 'pending' | 'needs_approval';
  contactName: string;
  contactId: string;
  contactPhone?: string;
  contactEmail?: string;
  description: string;
  scheduledAt?: string;
  completedAt?: string;
};

@Injectable()
export class CrmActionsService {
  private readonly logger = new Logger(CrmActionsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
    @Inject(CrmTimelineService) private readonly timeline: CrmTimelineService,
  ) {}

  private _aiCompletionDelegate?: CrmActionsAiCompletionDelegate;
  private get aiCompletionDelegate(): CrmActionsAiCompletionDelegate {
    return (this._aiCompletionDelegate ??= new CrmActionsAiCompletionDelegate(this as unknown as CrmActionsAiCompletionHost));
  }

  private get db() {
    return this.prisma.client;
  }

  private contactName(c: { firstName?: string | null; lastName?: string | null }): string {
    return `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() || 'Unknown';
  }

  private daysBetween(from: Date, to: Date): number {
    return Math.floor((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000));
  }

  private toNum(v: any): number {
    return v?.toNumber?.() ?? v ?? 0;
  }

  /**
   * W9-CRM-RESIDUALS review SEC-W9CR-1 (D-37): the contacts the next-action
   * reads (getNextActions, getAutopilotActions, getAiNextActions) may name. With
   * the caller's CRM visibility clause (GET next-actions, autopilot-actions and
   * ai-next-actions pass the session member's, as GET tasks/due does; null for
   * the OWNER and SUPER_ADMIN), only the live contacts of the business the
   * member may open, by the rule GET contacts/:contactId applies; without one,
   * every live contact of the business, as before. `ofScope` is the same bound
   * for the rows that name a contact without being read through it (quotes,
   * invoices, sequence enrollments): added only with a clause, so the OWNER's
   * reads are unchanged.
   */
  private contactScope(businessId: string, visibility?: Prisma.ContactWhereInput | null) {
    const scope: Prisma.ContactWhereInput = visibility
      ? { ...contactWhereBase(businessId), AND: [visibility] }
      : contactWhereBase(businessId);
    return { scope, ofScope: visibility ? { contact: scope } : {} };
  }

  async getNextActions(businessId: string, visibility?: Prisma.ContactWhereInput | null): Promise<NextAction[]> {
    const { scope, ofScope } = this.contactScope(businessId, visibility);
    const now = new Date();
    const actions: NextAction[] = [];
    const seen = new Set<string>();

    const push = (a: NextAction) => {
      const dedup = `${a.type}_${a.contactId}_${a.id}`;
      if (!seen.has(dedup)) {
        seen.add(dedup);
        actions.push(a);
      }
    };

    const DAY = 24 * 60 * 60 * 1000;
    const threeDaysAgo = new Date(now.getTime() - 3 * DAY);
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * DAY);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY);
    const twentyFourHoursFromNow = new Date(now.getTime() + DAY);
    const fortyEightHoursFromNow = new Date(now.getTime() + 2 * DAY);

    const [
      overdueTasks,
      upcomingTasks,
      pendingQuotes,
      expiringQuotes,
      unpaidInvoices,
      allContacts,
      recentEvents,
      upcomingBookings,
      acceptedQuotesNoInvoice,
      recentPayments,
    ] = await Promise.all([
      this.db.contactTask.findMany({
        where: {
          contact: scope,
          status: { not: 'DONE' },
          dueDate: { lt: now },
        },
        include: { contact: true },
        take: 8,
        orderBy: { dueDate: 'asc' },
      }),
      this.db.contactTask.findMany({
        where: {
          contact: scope,
          status: { not: 'DONE' },
          dueDate: { gte: now, lte: fortyEightHoursFromNow },
        },
        include: { contact: true },
        take: 8,
        orderBy: { dueDate: 'asc' },
      }),
      this.db.quote.findMany({
        where: {
          businessId,
          ...ofScope,
          status: 'SENT',
          expiryDate: { gt: now },
        },
        include: { contact: true },
        take: 8,
        orderBy: { createdAt: 'asc' },
      }),
      this.db.quote.findMany({
        where: {
          businessId,
          ...ofScope,
          status: 'SENT',
          expiryDate: { gt: now, lte: new Date(now.getTime() + 3 * DAY) },
        },
        include: { contact: true },
        take: 5,
        orderBy: { expiryDate: 'asc' },
      }),
      this.db.invoice.findMany({
        where: {
          businessId,
          ...ofScope,
          status: { in: ['SENT', 'OVERDUE'] },
        },
        include: { contact: true },
        take: 8,
        orderBy: { dueDate: 'asc' },
      }),
      this.db.contact.findMany({
        where: scope,
        select: {
          id: true, firstName: true, lastName: true, status: true,
          createdAt: true, updatedAt: true, leadScore: true,
          lastInteractionAt: true,
          tags: true, lifecycleStage: true, email: true, phone: true,
        },
        orderBy: { updatedAt: 'asc' },
        take: 200,
      }),
      this.db.contactEvent.findMany({
        where: {
          contact: scope,
          createdAt: { gte: thirtyDaysAgo },
        },
        select: { contactId: true, type: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.db.booking.findMany({
        where: {
          contact: scope,
          startTime: { gte: now, lte: fortyEightHoursFromNow },
          status: { in: ['PENDING', 'CONFIRMED'] },
        },
        include: { contact: true },
        take: 5,
        orderBy: { startTime: 'asc' },
      }),
      this.db.quote.findMany({
        where: {
          businessId,
          ...ofScope,
          status: 'ACCEPTED',
          createdAt: { gte: thirtyDaysAgo },
        },
        include: { contact: true },
        take: 5,
      }),
      this.db.invoice.findMany({
        where: {
          businessId,
          ...ofScope,
          status: 'PAID',
          paidAt: { gte: sevenDaysAgo },
        },
        include: { contact: true },
        take: 5,
        orderBy: { paidAt: 'desc' },
      }),
    ]);

    const eventsByContact = new Map<string, { type: string; createdAt: Date }[]>();
    for (const e of recentEvents) {
      const list = eventsByContact.get(e.contactId) || [];
      list.push(e);
      eventsByContact.set(e.contactId, list);
    }

    const invoiceContactIds = new Set(
      unpaidInvoices.map(i => i.contactId).filter(Boolean) as string[]
    );

    const contactsWithTaskActions = new Set<string>();
    for (const t of overdueTasks) contactsWithTaskActions.add(t.contactId);
    for (const t of upcomingTasks) contactsWithTaskActions.add(t.contactId);

    for (const task of overdueTasks) {
      const daysOverdue = this.daysBetween(new Date(task.dueDate!), now);
      push({
        id: `task_${task.id}`,
        type: 'task',
        contactId: task.contactId,
        contactName: this.contactName(task.contact || {}),
        description: `Overdue: ${task.title}${daysOverdue > 1 ? ` (${daysOverdue}d late)` : ''}`,
        estimatedTime: 30,
        priority: daysOverdue > 3 ? 'urgent' : 'high',
        dueDate: task.dueDate?.toISOString(),
      });
    }

    for (const task of upcomingTasks) {
      push({
        id: `scheduled_${task.id}`,
        type: 'task',
        contactId: task.contactId,
        contactName: this.contactName(task.contact || {}),
        description: `Due soon: ${task.title}`,
        estimatedTime: 30,
        priority: 'high',
        dueDate: task.dueDate?.toISOString(),
      });
    }

    for (const booking of upcomingBookings) {
      if (!booking.contact) continue;
      const hoursUntil = Math.round((new Date(booking.startTime).getTime() - now.getTime()) / (60 * 60 * 1000));
      push({
        id: `booking_${booking.id}`,
        type: 'call',
        contactId: booking.contactId!,
        contactName: this.contactName(booking.contact),
        description: `Upcoming booking in ${hoursUntil < 24 ? `${hoursUntil}h` : `${Math.round(hoursUntil / 24)}d`} — prepare`,
        estimatedTime: 15,
        priority: hoursUntil < 4 ? 'urgent' : 'high',
        dueDate: booking.startTime.toISOString(),
      });
    }

    for (const invoice of unpaidInvoices) {
      const isOverdue = invoice.status === 'OVERDUE';
      const daysPast = invoice.dueDate ? this.daysBetween(new Date(invoice.dueDate), now) : 0;
      push({
        id: `invoice_${invoice.id}`,
        type: 'payment_reminder',
        contactId: invoice.contactId || '',
        contactName: this.contactName(invoice.contact || {}),
        description: isOverdue
          ? `Payment ${daysPast}d overdue — ${invoice.invoiceNumber}`
          : `Payment reminder for ${invoice.invoiceNumber}`,
        estimatedTime: 15,
        priority: isOverdue && daysPast > 7 ? 'urgent' : isOverdue ? 'high' : 'medium',
        value: this.toNum(invoice.total),
        dueDate: invoice.dueDate?.toISOString(),
      });
    }

    for (const quote of expiringQuotes) {
      if (!quote.contact) continue;
      const hoursToExpiry = Math.round((new Date(quote.expiryDate!).getTime() - now.getTime()) / (60 * 60 * 1000));
      push({
        id: `expiring_${quote.id}`,
        type: 'follow_up',
        contactId: quote.contactId || '',
        contactName: this.contactName(quote.contact),
        description: `Quote ${quote.quoteNumber} expires in ${hoursToExpiry < 24 ? `${hoursToExpiry}h` : `${Math.round(hoursToExpiry / 24)}d`}`,
        aiDraft: `Hi ${quote.contact.firstName || 'there'}! Just a heads up — the quote I sent you is expiring soon. Want to chat before it does?`,
        estimatedTime: 15,
        priority: hoursToExpiry < 24 ? 'urgent' : 'high',
        value: this.toNum(quote.total),
        dueDate: quote.expiryDate?.toISOString(),
      });
    }

    for (const quote of pendingQuotes) {
      if (actions.some(a => a.id === `expiring_${quote.id}`)) continue;
      if (!quote.contact) continue;
      const daysSinceSent = this.daysBetween(new Date(quote.createdAt), now);
      if (daysSinceSent < 3) continue;
      push({
        id: `quote_${quote.id}`,
        type: 'follow_up',
        contactId: quote.contactId || '',
        contactName: this.contactName(quote.contact),
        description: `Follow up on quote ${quote.quoteNumber} — sent ${daysSinceSent}d ago`,
        aiDraft: `Hi ${quote.contact.firstName || 'there'}! I wanted to follow up on the quote I sent over. Do you have any questions?`,
        estimatedTime: 20,
        priority: daysSinceSent > 7 ? 'high' : 'medium',
        value: this.toNum(quote.total),
      });
    }

    const acceptedQuoteInvoiceCheck = await Promise.all(
      acceptedQuotesNoInvoice.map(async q => {
        const hasInvoice = await this.db.invoice.findFirst({
          where: { quoteId: q.id },
          select: { id: true },
        });
        return hasInvoice ? null : q;
      })
    );
    for (const quote of acceptedQuoteInvoiceCheck) {
      if (!quote || !quote.contact) continue;
      push({
        id: `convert_${quote.id}`,
        type: 'send_quote',
        contactId: quote.contactId || '',
        contactName: this.contactName(quote.contact),
        description: `Quote ${quote.quoteNumber} accepted — create invoice`,
        estimatedTime: 10,
        priority: 'high',
        value: this.toNum(quote.total),
      });
    }

    for (const payment of recentPayments) {
      if (!payment.contact) continue;
      const daysSince = this.daysBetween(new Date(payment.paidAt!), now);
      if (daysSince > 3) continue;
      push({
        id: `thankyou_${payment.id}`,
        type: 'email',
        contactId: payment.contactId || '',
        contactName: this.contactName(payment.contact),
        description: `Thank ${payment.contact.firstName || 'client'} for payment — ${payment.invoiceNumber}`,
        aiDraft: `Hi ${payment.contact.firstName || 'there'}! Thank you so much for your payment. It's a pleasure working with you!`,
        estimatedTime: 5,
        priority: 'low',
        value: this.toNum(payment.total),
      });
    }

    for (const contact of allContacts) {
      if (contactsWithTaskActions.has(contact.id)) continue;

      const lastTouch = contact.lastInteractionAt || contact.updatedAt;
      const daysSinceTouch = this.daysBetween(new Date(lastTouch), now);
      const daysSinceCreated = this.daysBetween(new Date(contact.createdAt), now);
      const contactEvents = eventsByContact.get(contact.id) || [];
      const hasRecentEvent = contactEvents.some(e => this.daysBetween(new Date(e.createdAt), now) < 7);
      const firstName = contact.firstName || 'there';
      const name = this.contactName(contact);
      const hasInvoice = invoiceContactIds.has(contact.id);

      if (contact.status === 'LEAD') {
        if (daysSinceCreated <= 1 && !hasRecentEvent) {
          push({
            id: `newlead_${contact.id}`,
            type: 'call',
            contactId: contact.id,
            contactName: name,
            description: 'New lead — make first contact',
            aiDraft: `Hi ${firstName}! I saw you recently connected with us. I'd love to learn how I can help you.`,
            estimatedTime: 30,
            priority: 'high',
          });
        } else if (daysSinceCreated > 1 && daysSinceCreated <= 3 && !hasRecentEvent) {
          push({
            id: `warmup_${contact.id}`,
            type: 'email',
            contactId: contact.id,
            contactName: name,
            description: `New lead (${daysSinceCreated}d ago) — send intro email`,
            aiDraft: `Hi ${firstName}! Just wanted to follow up and introduce myself properly. I'd love to chat about how we can work together.`,
            estimatedTime: 15,
            priority: 'high',
          });
        } else if (daysSinceTouch > 7 && daysSinceTouch <= 14 && !hasRecentEvent) {
          push({
            id: `leadnurture_${contact.id}`,
            type: 'follow_up',
            contactId: contact.id,
            contactName: name,
            description: `Lead quiet for ${daysSinceTouch}d — send value content`,
            aiDraft: `Hi ${firstName}! I thought you might find this useful — would love to share some insights relevant to your needs.`,
            estimatedTime: 15,
            priority: 'medium',
          });
        } else if (daysSinceTouch > 14 && !hasInvoice) {
          push({
            id: `cold_${contact.id}`,
            type: 'follow_up',
            contactId: contact.id,
            contactName: name,
            description: `No interaction in ${daysSinceTouch}d — re-engage or archive`,
            aiDraft: `Hi ${firstName}! It's been a while since we last connected. I wanted to check in — are you still looking for help?`,
            estimatedTime: 15,
            priority: daysSinceTouch > 30 ? 'high' : 'medium',
          });
        }

        if ((contact.leadScore ?? 0) >= 70 && contactEvents.length >= 3) {
          push({
            id: `hotlead_${contact.id}`,
            type: 'call',
            contactId: contact.id,
            contactName: name,
            description: `Hot lead (score ${contact.leadScore}) — schedule discovery call`,
            estimatedTime: 30,
            priority: 'high',
          });
        }
      }

      if (contact.status === 'PROSPECT') {
        const hasQuote = pendingQuotes.some(q => q.contactId === contact.id) ||
          acceptedQuotesNoInvoice.some(q => q?.contactId === contact.id);

        if (!hasQuote && daysSinceCreated > 5 && !hasInvoice) {
          push({
            id: `sendquote_${contact.id}`,
            type: 'send_quote',
            contactId: contact.id,
            contactName: name,
            description: `Prospect for ${daysSinceCreated}d with no quote — prepare proposal`,
            estimatedTime: 45,
            priority: daysSinceCreated > 14 ? 'high' : 'medium',
          });
        }

        if (daysSinceCreated > 30 && daysSinceTouch > 14) {
          push({
            id: `stale_${contact.id}`,
            type: 'follow_up',
            contactId: contact.id,
            contactName: name,
            description: `Prospect stalling — ${daysSinceCreated}d in pipeline, ${daysSinceTouch}d silent`,
            aiDraft: `Hi ${firstName}! I wanted to follow up on our previous conversations. Is there anything holding things back that I can help with?`,
            estimatedTime: 30,
            priority: daysSinceCreated > 60 ? 'urgent' : 'high',
          });
        }
      }

      if (contact.status === 'CLIENT') {
        if (daysSinceTouch > 30 && !hasInvoice) {
          push({
            id: `clientcheckin_${contact.id}`,
            type: 'follow_up',
            contactId: contact.id,
            contactName: name,
            description: `Client quiet for ${daysSinceTouch}d — check satisfaction`,
            aiDraft: `Hi ${firstName}! Hope everything's going well. Just wanted to touch base and see if there's anything else I can help with.`,
            estimatedTime: 15,
            priority: daysSinceTouch > 60 ? 'high' : 'medium',
          });
        }

        if (daysSinceTouch > 60 && hasInvoice) {
          push({
            id: `upsell_${contact.id}`,
            type: 'call',
            contactId: contact.id,
            contactName: name,
            description: `Client with invoice history dormant ${daysSinceTouch}d — explore upsell`,
            estimatedTime: 30,
            priority: 'medium',
          });
        }
      }

      if (contact.status === 'LOST' && daysSinceTouch > 30 && daysSinceTouch <= 90) {
        push({
          id: `winback_${contact.id}`,
          type: 'email',
          contactId: contact.id,
          contactName: name,
          description: `Lost ${daysSinceTouch}d ago — consider win-back attempt`,
          aiDraft: `Hi ${firstName}! I know we didn't get to work together before, but I wanted to reach out — things may have changed and I'd love to reconnect.`,
          estimatedTime: 10,
          priority: 'low',
        });
      }
    }

    const dueCallEnrollments = await this.db.crmSequenceEnrollment.findMany({
      where: {
        status: 'active',
        nextStepAt: { lte: now },
        sequence: { businessId },
        ...ofScope,
      },
      include: {
        contact: true,
        sequence: true,
      },
      take: 10,
      orderBy: { nextStepAt: 'asc' },
    });

    for (const enrollment of dueCallEnrollments) {
      if (!enrollment.contact || !enrollment.sequence) continue;
      const steps = Array.isArray(enrollment.sequence.steps) ? enrollment.sequence.steps as any[] : [];
      const currentStep = steps[enrollment.currentStep];
      if (!currentStep || currentStep.type !== 'call') continue;

      const callDesc = currentStep.notes || currentStep.subject || `Step ${enrollment.currentStep + 1}`;
      push({
        id: `seq_call_${enrollment.id}`,
        type: 'call',
        contactId: enrollment.contactId,
        contactName: this.contactName(enrollment.contact),
        description: `[Sequence: ${enrollment.sequence.name}] ${callDesc}`,
        estimatedTime: 30,
        priority: 'high',
        dueDate: enrollment.nextStepAt?.toISOString(),
      });
    }

    return actions.sort((a, b) => {
      const priorityOrder = { urgent: 0, high: 1, medium: 2, low: 3 };
      const pDiff = priorityOrder[a.priority] - priorityOrder[b.priority];
      if (pDiff !== 0) return pDiff;
      if (a.dueDate && b.dueDate) return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return 0;
    }).slice(0, 20);
  }

  async getAutopilotActions(businessId: string, visibility?: Prisma.ContactWhereInput | null): Promise<AutopilotAction[]> {
    const { scope, ofScope } = this.contactScope(businessId, visibility);
    const now = new Date();
    const actions: AutopilotAction[] = [];
    const seen = new Set<string>();

    const push = (a: AutopilotAction) => {
      const dedup = `${a.type}_${a.contactId}`;
      if (!seen.has(dedup)) {
        seen.add(dedup);
        actions.push(a);
      }
    };

    const DAY = 24 * 60 * 60 * 1000;
    const oneDayAgo = new Date(now.getTime() - DAY);
    const sevenDaysAgo = new Date(now.getTime() - 7 * DAY);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * DAY);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY);
    const fortyEightHoursFromNow = new Date(now.getTime() + 2 * DAY);

    const [
      completedTasks,
      scheduledTasks,
      overdueInvoices,
      inactiveClients,
      coldLeads,
      completedBookings,
      newLeadsNoEvent,
      staleProspects,
    ] = await Promise.all([
      this.db.contactTask.findMany({
        where: {
          contact: scope,
          completedAt: { gte: oneDayAgo },
        },
        include: { contact: true },
        take: 6,
        orderBy: { completedAt: 'desc' },
      }),
      this.db.contactTask.findMany({
        where: {
          contact: scope,
          status: { not: 'DONE' },
          dueDate: { gte: now, lt: fortyEightHoursFromNow },
        },
        include: { contact: true },
        take: 6,
        orderBy: { dueDate: 'asc' },
      }),
      this.db.invoice.findMany({
        where: {
          businessId,
          ...ofScope,
          status: 'OVERDUE',
          dueDate: { lt: sevenDaysAgo },
        },
        include: { contact: true },
        take: 6,
        orderBy: { dueDate: 'asc' },
      }),
      this.db.contact.findMany({
        where: {
          ...scope,
          status: 'CLIENT',
          updatedAt: { lt: thirtyDaysAgo },
        },
        take: 6,
        orderBy: { updatedAt: 'asc' },
      }),
      this.db.contact.findMany({
        where: {
          ...scope,
          status: 'LEAD',
          updatedAt: { lt: fourteenDaysAgo },
        },
        take: 5,
        orderBy: { updatedAt: 'asc' },
      }),
      this.db.booking.findMany({
        where: {
          contact: scope,
          status: 'COMPLETED',
          endTime: { gte: oneDayAgo, lte: now },
        },
        include: { contact: true },
        take: 5,
        orderBy: { endTime: 'desc' },
      }),
      this.db.contact.findMany({
        where: {
          ...scope,
          status: 'LEAD',
          createdAt: { gte: new Date(now.getTime() - 2 * DAY) },
        },
        take: 5,
        orderBy: { createdAt: 'desc' },
      }),
      this.db.contact.findMany({
        where: {
          ...scope,
          status: 'PROSPECT',
          updatedAt: { lt: thirtyDaysAgo },
        },
        take: 5,
        orderBy: { updatedAt: 'asc' },
      }),
    ]);

    for (const task of completedTasks) {
      push({
        id: `auto_${task.id}`,
        type: 'follow_up',
        status: 'completed',
        contactId: task.contactId,
        contactName: this.contactName(task.contact || {}),
        description: `Completed: ${task.title}`,
        completedAt: task.completedAt?.toISOString(),
      });
    }

    for (const task of scheduledTasks) {
      push({
        id: `pending_${task.id}`,
        type: 'check_in',
        status: 'pending',
        contactId: task.contactId,
        contactName: this.contactName(task.contact || {}),
        description: task.title,
        scheduledAt: task.dueDate?.toISOString(),
      });
    }

    for (const invoice of overdueInvoices) {
      const daysPastDue = this.daysBetween(new Date(invoice.dueDate!), now);
      push({
        id: `overdue_inv_${invoice.id}`,
        type: 'payment_reminder',
        status: 'needs_approval',
        contactId: invoice.contactId || '',
        contactName: this.contactName(invoice.contact || {}),
        contactPhone: (invoice.contact as any)?.phone || undefined,
        contactEmail: (invoice.contact as any)?.email || undefined,
        description: `Auto-send payment reminder for ${invoice.invoiceNumber} — ${daysPastDue}d overdue`,
        scheduledAt: now.toISOString(),
      });
    }

    for (const contact of inactiveClients) {
      const daysSince = this.daysBetween(new Date(contact.updatedAt), now);
      push({
        id: `checkin_${contact.id}`,
        type: 'check_in',
        status: 'needs_approval',
        contactId: contact.id,
        contactName: this.contactName(contact),
        contactPhone: contact.phone || undefined,
        contactEmail: contact.email || undefined,
        description: `Auto check-in with client — ${daysSince}d since last activity`,
        scheduledAt: now.toISOString(),
      });
    }

    for (const contact of coldLeads) {
      const daysSince = this.daysBetween(new Date(contact.updatedAt), now);
      push({
        id: `nudge_${contact.id}`,
        type: 'follow_up',
        status: 'needs_approval',
        contactId: contact.id,
        contactName: this.contactName(contact),
        contactPhone: contact.phone || undefined,
        contactEmail: contact.email || undefined,
        description: `Auto-send nurture email — lead cold for ${daysSince}d`,
        scheduledAt: now.toISOString(),
      });
    }

    for (const booking of completedBookings) {
      if (!booking.contact || !booking.contactId) continue;
      push({
        id: `postbooking_${booking.id}`,
        type: 'follow_up',
        status: 'needs_approval',
        contactId: booking.contactId,
        contactName: this.contactName(booking.contact),
        contactPhone: (booking.contact as any)?.phone || undefined,
        contactEmail: (booking.contact as any)?.email || undefined,
        description: `Send post-session follow-up after booking`,
        scheduledAt: now.toISOString(),
      });
    }

    for (const lead of newLeadsNoEvent) {
      const events = await this.db.contactEvent.count({ where: { contactId: lead.id } });
      if (events === 0) {
        push({
          id: `autowelcome_${lead.id}`,
          type: 'follow_up',
          status: 'needs_approval',
          contactId: lead.id,
          contactName: this.contactName(lead),
          contactPhone: lead.phone || undefined,
          contactEmail: lead.email || undefined,
          description: `Auto-send welcome message to new lead`,
          scheduledAt: now.toISOString(),
        });
      }
    }

    for (const contact of staleProspects) {
      const daysSince = this.daysBetween(new Date(contact.updatedAt), now);
      push({
        id: `stalenudge_${contact.id}`,
        type: 'offer',
        status: 'needs_approval',
        contactId: contact.id,
        contactName: this.contactName(contact),
        contactPhone: contact.phone || undefined,
        contactEmail: contact.email || undefined,
        description: `Prospect stalled ${daysSince}d — auto-send incentive offer`,
        scheduledAt: now.toISOString(),
      });
    }

    const dueEnrollments = await this.db.crmSequenceEnrollment.findMany({
      where: {
        status: 'active',
        nextStepAt: { lte: now },
        sequence: { businessId },
        ...ofScope,
      },
      include: {
        contact: true,
        sequence: true,
      },
      take: 15,
      orderBy: { nextStepAt: 'asc' },
    });

    for (const enrollment of dueEnrollments) {
      if (!enrollment.contact || !enrollment.sequence) continue;
      const steps = Array.isArray(enrollment.sequence.steps) ? enrollment.sequence.steps as any[] : [];
      const currentStep = steps[enrollment.currentStep];
      if (!currentStep) continue;

      const stepType = currentStep.type as string;
      const actionType: AutopilotAction['type'] =
        stepType === 'call' ? 'check_in' :
        stepType === 'email' || stepType === 'whatsapp' ? 'follow_up' : 'follow_up';

      const stepDesc = currentStep.subject || currentStep.template || currentStep.notes || `Step ${enrollment.currentStep + 1}`;
      const truncatedDesc = typeof stepDesc === 'string' && stepDesc.length > 80
        ? stepDesc.slice(0, 80) + '…'
        : stepDesc;

      push({
        id: `seq_${enrollment.id}_step${enrollment.currentStep}`,
        type: actionType,
        status: 'needs_approval',
        contactId: enrollment.contactId,
        contactName: this.contactName(enrollment.contact),
        contactPhone: enrollment.contact.phone || undefined,
        contactEmail: enrollment.contact.email || undefined,
        description: `[Sequence: ${enrollment.sequence.name}] ${stepType} — ${truncatedDesc}`,
        scheduledAt: enrollment.nextStepAt?.toISOString(),
      });
    }

    return actions.slice(0, 15);
  }
  async completeNextAction(businessId: string, actionId: string): Promise<{ success: boolean; message: string }> {
    return this.aiCompletionDelegate.completeNextAction(businessId, actionId);
  }
  async getAiNextActions(businessId: string, visibility?: Prisma.ContactWhereInput | null): Promise<AiNextAction[]> {
    return this.aiCompletionDelegate.getAiNextActions(businessId, visibility);
  }
  private getFallbackAiActions(stale: any[], highScore: any[], overdue: any[], newNoNotes: any[], completedBookings?: any[], highRevInactive?: any[], recentPaid?: any[]): AiNextAction[] {
    return this.aiCompletionDelegate.getFallbackAiActions(stale, highScore, overdue, newNoNotes, completedBookings, highRevInactive, recentPaid);
  }
  findAiStaleContacts(scope: Prisma.ContactWhereInput, fourteenDaysAgo: Date) {
    return this.db.contact.findMany({
      where: {
        ...scope,
        lastInteractionAt: { lte: fourteenDaysAgo },
      },
      select: {
        id: true, firstName: true, lastName: true, status: true,
        lastInteractionAt: true, leadScore: true, preferredChannel: true,
        tags: true, companyName: true, source: true,
        _count: { select: { bookings: true, invoices: true, events: true } },
      },
      orderBy: { lastInteractionAt: 'asc' },
      take: 10,
    });
  }
  findAiHighScoreNoQuote(scope: Prisma.ContactWhereInput) {
    return this.db.contact.findMany({
      where: {
        ...scope,
        leadScore: { gte: 70 },
        invoices: { none: { deletedAt: null } },
        status: { in: ['LEAD', 'PROSPECT'] },
      },
      select: {
        id: true, firstName: true, lastName: true, status: true,
        leadScore: true, preferredChannel: true, companyName: true,
        createdAt: true,
        _count: { select: { events: true, bookings: true } },
      },
      orderBy: { leadScore: 'desc' },
      take: 10,
    });
  }
  findAiNewLeadsNoNotes(scope: Prisma.ContactWhereInput, sevenDaysAgo: Date) {
    return this.db.contact.findMany({
      where: {
        ...scope,
        createdAt: { gte: sevenDaysAgo },
        notes: { none: {} },
      },
      select: {
        id: true, firstName: true, lastName: true, status: true,
        createdAt: true, source: true, email: true, phone: true,
        companyName: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
  }
}
