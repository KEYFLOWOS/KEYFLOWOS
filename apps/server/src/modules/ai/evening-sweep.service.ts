/**
 * B03 — Native Deterministic Evening Sweep & Actionable Bottleneck Diagnostics Engine
 * (Benchmark-001 Workflows #1 & #2).
 *
 * Delivers an end-of-day operational reconciliation and weekly accountability rollup
 * completely deterministically (`llmCalls: 0`, integer-cent money arithmetic, DNC-aware):
 *  - Overdue / unpaid invoices (separating actionable follow-ups from DNC-suppressed contacts)
 *  - Unanswered customer enquiries waiting > 4 hours
 *  - Pending human approvals (commercial/document/review gates)
 *  - Next-24h bookings still in PENDING / UNCONFIRMED state
 *  - Friday (or explicit) 7-day accountability rollup & carry-over priorities for Morning Brief
 */
import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

export type BottleneckRootCause =
  | 'DNC_SUPPRESSED_CONTACT'
  | 'UNPAID_OVERDUE_INVOICE'
  | 'STALE_UNANSWERED_ENQUIRY'
  | 'PENDING_APPROVAL_GATE'
  | 'UNCONFIRMED_NEXT_DAY_BOOKING';

export interface OperationalBottleneck {
  readonly id: string;
  readonly entityType: 'invoice' | 'enquiry' | 'approval' | 'booking';
  readonly entityId: string;
  readonly rootCause: BottleneckRootCause;
  readonly title: string;
  readonly commercialImpactCents: number;
  readonly ageHours: number;
  readonly dncEligible: boolean;
  readonly recommendedAction: string;
  readonly requiresApproval: boolean;
}

export interface WeeklyAccountabilityRollup {
  readonly periodDays: 7;
  readonly completedBookings: number;
  readonly cancelledOrNoShowBookings: number;
  readonly paidInvoicesCount: number;
  readonly paidRevenueCents: number;
  readonly outstandingInvoicesCount: number;
  readonly outstandingCents: number;
  readonly bookingCompletionRatePct: number;
}

export interface EveningSweepReport {
  readonly businessId: string;
  readonly sweptAtIso: string;
  readonly llmCalls: 0;
  readonly engine: 'deterministic-evening-sweep-v1';
  readonly summary: {
    readonly overdueInvoicesCount: number;
    readonly overdueTotalCents: number;
    readonly dncSuppressedOverdueCount: number;
    readonly unansweredEnquiriesCount: number;
    readonly pendingApprovalsCount: number;
    readonly unconfirmedTomorrowBookingsCount: number;
    readonly totalActionableBottlenecks: number;
  };
  readonly bottlenecks: OperationalBottleneck[];
  readonly carryOverForMorningBrief: string[];
  readonly weeklyRollup: WeeklyAccountabilityRollup | null;
}

const toCents = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

export function diagnoseOperationalBottleneck(input: {
  id: string;
  entityType: OperationalBottleneck['entityType'];
  entityId: string;
  title: string;
  commercialImpactCents: number;
  ageHours: number;
  doNotContact?: boolean | null;
  defaultCause: Exclude<BottleneckRootCause, 'DNC_SUPPRESSED_CONTACT'>;
}): OperationalBottleneck {
  const isDnc = input.doNotContact === true;
  if (isDnc && (input.entityType === 'invoice' || input.entityType === 'enquiry')) {
    return {
      id: input.id,
      entityType: input.entityType,
      entityId: input.entityId,
      rootCause: 'DNC_SUPPRESSED_CONTACT',
      title: input.title,
      commercialImpactCents: input.commercialImpactCents,
      ageHours: Math.max(0, Math.round(input.ageHours)),
      dncEligible: false,
      recommendedAction: 'Do NOT send automated outreach (contact is Do Not Contact); review internally.',
      requiresApproval: true,
    };
  }

  let recommendedAction: string;
  let requiresApproval = false;
  switch (input.defaultCause) {
    case 'UNPAID_OVERDUE_INVOICE':
      recommendedAction =
        input.commercialImpactCents >= 50_000
          ? 'Escalate high-value overdue invoice for owner review before sending formal reminder.'
          : 'Queue policy-compliant payment reminder with direct pay link.';
      requiresApproval = input.commercialImpactCents >= 50_000;
      break;
    case 'STALE_UNANSWERED_ENQUIRY':
      recommendedAction = 'Draft contextual reply referencing prior thread and route to inbox review.';
      requiresApproval = true;
      break;
    case 'PENDING_APPROVAL_GATE':
      recommendedAction = 'Surface pending approval to authorized OWNER/approver in Morning Brief.';
      requiresApproval = true;
      break;
    case 'UNCONFIRMED_NEXT_DAY_BOOKING':
      recommendedAction = 'Send booking confirmation check or prepare waitlist backfill if unconfirmed.';
      requiresApproval = false;
      break;
  }

  return {
    id: input.id,
    entityType: input.entityType,
    entityId: input.entityId,
    rootCause: input.defaultCause,
    title: input.title,
    commercialImpactCents: Math.max(0, Math.round(input.commercialImpactCents)),
    ageHours: Math.max(0, Math.round(input.ageHours)),
    dncEligible: !isDnc,
    recommendedAction,
    requiresApproval,
  };
}

@Injectable()
export class EveningSweepService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async runEveningSweep(
    businessId: string,
    options: { asOf?: Date; includeWeeklyRollup?: boolean } = {},
  ): Promise<EveningSweepReport> {
    const asOf = options.asOf ?? new Date();
    const fourHoursAgo = new Date(asOf.getTime() - 4 * 60 * 60 * 1000);
    const next24h = new Date(asOf.getTime() + 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(asOf.getTime() - 7 * 24 * 60 * 60 * 1000);
    const wantWeekly = options.includeWeeklyRollup ?? asOf.getUTCDay() === 5;

    const db = this.prisma.client as unknown as {
      invoice?: { findMany?: (args: unknown) => Promise<Array<{
        id: string;
        invoiceNumber?: string | null;
        total?: unknown;
        dueDate?: Date | null;
        status?: string;
        contact?: { id: string; doNotContact?: boolean | null } | null;
      }>> };
      keyInboxThread?: { findMany?: (args: unknown) => Promise<Array<{
        id: string;
        subject?: string | null;
        lastMessageAt?: Date | null;
        contact?: { id: string; doNotContact?: boolean | null } | null;
      }>> };
      reviewTask?: { findMany?: (args: unknown) => Promise<Array<{
        id: string;
        title?: string | null;
        createdAt?: Date | null;
      }>> };
      booking?: { findMany?: (args: unknown) => Promise<Array<{
        id: string;
        status: string;
        startTime: Date;
        service?: { name?: string | null; price?: unknown } | null;
        contact?: { id: string; doNotContact?: boolean | null } | null;
      }>> };
    };

    const [overdueInvoices, staleThreads, pendingReviews, nextDayBookings] = await Promise.all([
      typeof db.invoice?.findMany === 'function'
        ? db.invoice.findMany({
            where: {
              businessId,
              deletedAt: null,
              status: { in: ['SENT', 'OVERDUE', 'PARTIALLY_PAID'] },
              dueDate: { lte: asOf },
            },
            select: {
              id: true,
              invoiceNumber: true,
              total: true,
              dueDate: true,
              status: true,
              contact: { select: { id: true, doNotContact: true } },
            },
            take: 100,
          })
        : Promise.resolve([]),
      typeof db.keyInboxThread?.findMany === 'function'
        ? db.keyInboxThread.findMany({
            where: {
              businessId,
              status: 'OPEN',
              unreadCount: { gt: 0 },
              lastMessageAt: { lte: fourHoursAgo },
            },
            select: {
              id: true,
              subject: true,
              lastMessageAt: true,
              contact: { select: { id: true, doNotContact: true } },
            },
            take: 50,
          })
        : Promise.resolve([]),
      typeof db.reviewTask?.findMany === 'function'
        ? db.reviewTask.findMany({
            where: { businessId, status: 'PENDING' },
            select: { id: true, title: true, createdAt: true },
            take: 50,
          })
        : Promise.resolve([]),
      typeof db.booking?.findMany === 'function'
        ? db.booking.findMany({
            where: {
              businessId,
              deletedAt: null,
              status: { in: ['PENDING', 'UNCONFIRMED'] },
              startTime: { gte: asOf, lte: next24h },
            },
            select: {
              id: true,
              status: true,
              startTime: true,
              service: { select: { name: true, price: true } },
              contact: { select: { id: true, doNotContact: true } },
            },
            take: 50,
          })
        : Promise.resolve([]),
    ]);

    const bottlenecks: OperationalBottleneck[] = [];
    let overdueTotalCents = 0;
    let dncSuppressedOverdueCount = 0;

    for (const inv of overdueInvoices) {
      const cents = toCents(inv.total);
      overdueTotalCents += cents;
      if (inv.contact?.doNotContact === true) dncSuppressedOverdueCount++;
      const ageHours = inv.dueDate ? (asOf.getTime() - new Date(inv.dueDate).getTime()) / 3_600_000 : 0;
      bottlenecks.push(
        diagnoseOperationalBottleneck({
          id: `bn_inv_${inv.id}`,
          entityType: 'invoice',
          entityId: inv.id,
          title: `Overdue invoice ${inv.invoiceNumber ?? inv.id}`,
          commercialImpactCents: cents,
          ageHours,
          doNotContact: inv.contact?.doNotContact,
          defaultCause: 'UNPAID_OVERDUE_INVOICE',
        }),
      );
    }

    for (const thr of staleThreads) {
      const ageHours = thr.lastMessageAt
        ? (asOf.getTime() - new Date(thr.lastMessageAt).getTime()) / 3_600_000
        : 4;
      bottlenecks.push(
        diagnoseOperationalBottleneck({
          id: `bn_enq_${thr.id}`,
          entityType: 'enquiry',
          entityId: thr.id,
          title: `Unanswered enquiry: ${thr.subject ?? thr.id}`,
          commercialImpactCents: 0,
          ageHours,
          doNotContact: thr.contact?.doNotContact,
          defaultCause: 'STALE_UNANSWERED_ENQUIRY',
        }),
      );
    }

    for (const rev of pendingReviews) {
      const ageHours = rev.createdAt
        ? (asOf.getTime() - new Date(rev.createdAt).getTime()) / 3_600_000
        : 0;
      bottlenecks.push(
        diagnoseOperationalBottleneck({
          id: `bn_rev_${rev.id}`,
          entityType: 'approval',
          entityId: rev.id,
          title: `Pending approval: ${rev.title ?? rev.id}`,
          commercialImpactCents: 0,
          ageHours,
          doNotContact: false,
          defaultCause: 'PENDING_APPROVAL_GATE',
        }),
      );
    }

    for (const bk of nextDayBookings) {
      const cents = toCents(bk.service?.price);
      bottlenecks.push(
        diagnoseOperationalBottleneck({
          id: `bn_bk_${bk.id}`,
          entityType: 'booking',
          entityId: bk.id,
          title: `Unconfirmed tomorrow booking (${bk.service?.name ?? bk.status})`,
          commercialImpactCents: cents,
          ageHours: 0,
          doNotContact: bk.contact?.doNotContact,
          defaultCause: 'UNCONFIRMED_NEXT_DAY_BOOKING',
        }),
      );
    }

    // Prioritize highest commercial impact, then oldest items first.
    bottlenecks.sort((a, b) => b.commercialImpactCents - a.commercialImpactCents || b.ageHours - a.ageHours);

    let weeklyRollup: WeeklyAccountabilityRollup | null = null;
    if (wantWeekly) {
      const [recentBookings, recentInvoices] = await Promise.all([
        typeof db.booking?.findMany === 'function'
          ? db.booking.findMany({
              where: { businessId, deletedAt: null, startTime: { gte: sevenDaysAgo, lte: asOf } },
              select: { id: true, status: true, startTime: true },
              take: 500,
            })
          : Promise.resolve([]),
        typeof db.invoice?.findMany === 'function'
          ? db.invoice.findMany({
              where: { businessId, deletedAt: null, createdAt: { gte: sevenDaysAgo, lte: asOf } },
              select: { id: true, status: true, total: true },
              take: 500,
            })
          : Promise.resolve([]),
      ]);

      const completedBookings = recentBookings.filter((b) => b.status === 'COMPLETED').length;
      const cancelledOrNoShowBookings = recentBookings.filter(
        (b) => b.status === 'CANCELLED' || b.status === 'NO_SHOW',
      ).length;
      const resolvedTotal = completedBookings + cancelledOrNoShowBookings;
      const bookingCompletionRatePct =
        resolvedTotal > 0 ? Math.round((completedBookings / resolvedTotal) * 100) : 100;

      const paidInvs = recentInvoices.filter((i) => i.status === 'PAID');
      const unpaidInvs = recentInvoices.filter((i) => i.status !== 'PAID' && i.status !== 'VOID');

      weeklyRollup = {
        periodDays: 7,
        completedBookings,
        cancelledOrNoShowBookings,
        paidInvoicesCount: paidInvs.length,
        paidRevenueCents: paidInvs.reduce((acc, i) => acc + toCents(i.total), 0),
        outstandingInvoicesCount: unpaidInvs.length,
        outstandingCents: unpaidInvs.reduce((acc, i) => acc + toCents(i.total), 0),
        bookingCompletionRatePct,
      };
    }

    const carryOverForMorningBrief = bottlenecks.slice(0, 5).map(
      (b) => `[${b.rootCause}] ${b.title} — ${b.recommendedAction}`,
    );

    return {
      businessId,
      sweptAtIso: asOf.toISOString(),
      llmCalls: 0,
      engine: 'deterministic-evening-sweep-v1',
      summary: {
        overdueInvoicesCount: overdueInvoices.length,
        overdueTotalCents,
        dncSuppressedOverdueCount,
        unansweredEnquiriesCount: staleThreads.length,
        pendingApprovalsCount: pendingReviews.length,
        unconfirmedTomorrowBookingsCount: nextDayBookings.length,
        totalActionableBottlenecks: bottlenecks.filter((b) => b.dncEligible).length,
      },
      bottlenecks,
      carryOverForMorningBrief,
      weeklyRollup,
    };
  }
}
