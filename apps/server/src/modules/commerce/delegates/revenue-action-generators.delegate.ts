import { Logger } from '@nestjs/common';
import { OPEN_RECEIVABLE_STATUS_LIST } from '../commerce-stats.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../../core/ports/ai-usage.port';
import { CASH_NET_PAYMENT_WHERE } from '../invoice-workflow.service';
import { roundMoney, sumMoney } from '../money';
import type { RevenueActionCreatedPayload } from '../../../core/event-bus/events.types';
import { formatContactName, safeJsonParse, templateRecommendation, buildRecommendationPrompt, type RevenueActionType, type RevenueActionRecommendation, type UpsertInput } from '../revenue-action.service';

export interface RevenueActionGeneratorsHost {
  readonly prisma: PrismaService;
  generateForOverdueInvoice(businessId: string, invoiceId: string): Promise<boolean>;
  generateForStaleQuote(businessId: string, quoteId: string): Promise<boolean>;
  generateForAcceptedQuote(businessId: string, quoteId: string): Promise<boolean>;
  generateForPaidInvoiceMissingReceipt(businessId: string, invoiceId: string): Promise<boolean>;
  removeOpenReceiptActions(businessId: string, invoiceIds: string[]): Promise<number>;
  generateForRecurringFailure(businessId: string, relatedId: string, relatedType?: 'invoice' | 'recurring'): Promise<boolean>;
  generateForDormantHighValue(businessId: string): Promise<number>;
  draftRecommendation(businessId: string, ctx: {
      kind: RevenueActionType;
      contactName: string;
      currency: string;
      amount: number;
      reference?: string;
      daysOverdue?: number;
      daysSinceSent?: number;
      daysSinceContact?: number | null;
      lastError?: string | null;
      failureCount?: number;
    }): Promise<RevenueActionRecommendation>;
  upsertAction(input: UpsertInput): Promise<boolean>;
  invoiceStatus(businessId: string, invoiceId: string): Promise<string | null>;
  readonly events: EventEmitter2;
  readonly logger: Logger;
  readonly aiUsage: AiUsagePort;
}

export class RevenueActionGeneratorsDelegate {
  constructor(private readonly host: RevenueActionGeneratorsHost) {}

  async reconcileBusiness(businessId: string): Promise<number> {
    let created = 0;
    // 1. OVERDUE invoices
    const overdue = await this.host.prisma.client.invoice.findMany({
      where: { businessId, deletedAt: null, status: 'OVERDUE' },
      select: { id: true },
      take: 200,
    });
    for (const inv of overdue) created += (await this.host.generateForOverdueInvoice(businessId, inv.id)) ? 1 : 0;

    // 2. STALE quotes (rely on commerce.getStaleQuotes via scheduler — but
    //    also catch here: SENT quote, sentAt > 7d, no view/accept/reject and
    //    no recent follow-up.)
    const sevenDaysAgo = new Date(Date.now() - 7 * 86_400_000);
    const stale = await this.host.prisma.client.quote.findMany({
      where: {
        businessId, deletedAt: null, status: 'SENT',
        sentAt: { lte: sevenDaysAgo },
        viewedAt: null, acceptedAt: null, rejectedAt: null,
        OR: [{ lastFollowUpAt: null }, { lastFollowUpAt: { lte: sevenDaysAgo } }],
      },
      select: { id: true },
      take: 100,
    });
    for (const q of stale) created += (await this.host.generateForStaleQuote(businessId, q.id)) ? 1 : 0;

    // 3. Accepted quotes that never got an invoice
    const acceptedNoInvoice = await this.host.prisma.client.quote.findMany({
      where: { businessId, deletedAt: null, status: 'ACCEPTED', invoiceId: null },
      select: { id: true },
      take: 100,
    });
    for (const q of acceptedNoInvoice) created += (await this.host.generateForAcceptedQuote(businessId, q.id)) ? 1 : 0;

    // 4. Paid invoices missing a receipt notification log entry
    const paid = await this.host.prisma.client.invoice.findMany({
      where: { businessId, deletedAt: null, status: 'PAID', receiptSentAt: null },
      select: { id: true },
      take: 100,
    });
    for (const inv of paid) created += (await this.host.generateForPaidInvoiceMissingReceipt(businessId, inv.id)) ? 1 : 0;

    // 4b. FOLLOW3-A9 review (SEC-A9-1): an open "Send receipt" action of an
    //     invoice a refund reopened (SENT, or OVERDUE since) is removed. The
    //     reopen's handler removes it, but one raised by a paid handler that
    //     the reopen raced past would otherwise stay. Only this business's
    //     invoices are read; PARTIALLY_PAID is left, as the event path leaves
    //     a partial refund's action.
    const openReceipts = await this.host.prisma.client.revenueAction.findMany({
      where: {
        businessId,
        type: 'PAID_INVOICE_NO_RECEIPT',
        relatedType: 'invoice',
        relatedId: { not: null },
        status: { in: ['PENDING', 'SNOOZED'] },
      },
      select: { relatedId: true },
      take: 200,
    });
    if (openReceipts.length > 0) {
      const reopened = await this.host.prisma.client.invoice.findMany({
        where: {
          businessId,
          id: { in: openReceipts.map((r) => r.relatedId as string) },
          status: { in: ['SENT', 'OVERDUE'] },
        },
        select: { id: true },
      });
      await this.host.removeOpenReceiptActions(businessId, reopened.map((i) => i.id));
    }

    // 5. Recurring failures (recent)
    const failed = await this.host.prisma.client.recurringInvoice.findMany({
      where: { businessId, status: 'ACTIVE', failureCount: { gt: 0 } },
      select: { id: true },
      take: 100,
    });
    for (const r of failed) created += (await this.host.generateForRecurringFailure(businessId, r.id, 'recurring')) ? 1 : 0;

    // 6. High-value dormant customers
    created += await this.host.generateForDormantHighValue(businessId);
    return created;
  }

  // ---------- Generators ----------

  async generateForOverdueInvoice(businessId: string, invoiceId: string): Promise<boolean> {
    const inv = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      include: { contact: true },
    });
    if (!inv || inv.status !== 'OVERDUE') return false;
    const days = inv.dueDate
      ? Math.max(0, Math.floor((Date.now() - new Date(inv.dueDate).getTime()) / 86_400_000))
      : 0;
    const contactName = formatContactName(inv.contact);
    const recommendation = await this.host.draftRecommendation(businessId, {
      kind: 'OVERDUE_INVOICE',
      contactName,
      currency: inv.currency,
      amount: Number(inv.total ?? 0),
      reference: inv.invoiceNumber ?? inv.id.slice(0, 8),
      daysOverdue: days,
    });
    return this.host.upsertAction({
      businessId,
      type: 'OVERDUE_INVOICE',
      title: `Chase overdue invoice #${inv.invoiceNumber ?? inv.id.slice(0, 8)}`,
      detail: `${contactName} is ${days} day${days === 1 ? '' : 's'} late on ${inv.currency} ${Number(inv.total).toFixed(2)}.`,
      priority: days >= 14 ? 1 : 2,
      contactId: inv.contactId,
      relatedType: 'invoice',
      relatedId: inv.id,
      amountAtRisk: Number(inv.total ?? 0),
      dueAt: inv.dueDate,
      recommendation,
    });
  }

  async generateForStaleQuote(businessId: string, quoteId: string): Promise<boolean> {
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: quoteId, businessId, deletedAt: null },
      include: { contact: true },
    });
    if (!quote || quote.status !== 'SENT' || quote.acceptedAt || quote.rejectedAt) return false;
    const sentAt = quote.sentAt ?? quote.createdAt;
    const days = Math.max(0, Math.floor((Date.now() - new Date(sentAt).getTime()) / 86_400_000));
    const contactName = formatContactName(quote.contact);
    const recommendation = await this.host.draftRecommendation(businessId, {
      kind: 'STALE_QUOTE',
      contactName,
      currency: quote.currency,
      amount: Number(quote.total ?? 0),
      reference: quote.quoteNumber ?? quote.id.slice(0, 8),
      daysSinceSent: days,
    });
    return this.host.upsertAction({
      businessId,
      type: 'STALE_QUOTE',
      title: `Follow up on stale quote #${quote.quoteNumber ?? quote.id.slice(0, 8)}`,
      detail: `${contactName} hasn't engaged with this quote in ${days} day${days === 1 ? '' : 's'}.`,
      priority: 2,
      contactId: quote.contactId,
      relatedType: 'quote',
      relatedId: quote.id,
      amountAtRisk: Number(quote.total ?? 0),
      recommendation,
    });
  }

  /**
   * Quote-sent follow-up: schedule a STALE_QUOTE-style action with a 3-day
   * dueAt so the owner sees a reminder unless the quote progresses. Idempotent
   * via the (businessId, type, relatedType, relatedId) unique key.
   */
  async generateQuoteSentFollowUp(businessId: string, quoteId: string): Promise<boolean> {
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: quoteId, businessId, deletedAt: null },
      include: { contact: true },
    });
    if (!quote || quote.status !== 'SENT' || quote.acceptedAt || quote.rejectedAt) return false;
    const contactName = formatContactName(quote.contact);
    const ref = quote.quoteNumber ?? quote.id.slice(0, 8);
    return this.host.upsertAction({
      businessId,
      type: 'STALE_QUOTE',
      title: `Follow up on quote #${ref}`,
      detail: `${contactName} was sent quote #${ref}. Reach out in 3 days if there is no movement.`,
      priority: 2,
      contactId: quote.contactId,
      relatedType: 'quote',
      relatedId: quote.id,
      amountAtRisk: Number(quote.total ?? 0),
      dueAt: new Date(Date.now() + 3 * 86_400_000),
      recommendation: null,
    });
  }

  async generateForRoutingFailure(
    businessId: string,
    orderId: string,
    contactId: string | null,
    error: string,
  ): Promise<boolean> {
    return this.host.upsertAction({
      businessId,
      type: 'OVERDUE_INVOICE',
      title: `Fulfillment routing failed for order ${orderId.slice(0, 8)}`,
      detail: `The system could not route this order automatically. Reason: ${error.slice(0, 200)}`,
      priority: 1,
      contactId,
      relatedType: 'store_order',
      relatedId: orderId,
      amountAtRisk: null,
      recommendation: null,
    });
  }

  async generateForAcceptedQuote(businessId: string, quoteId: string): Promise<boolean> {
    const quote = await this.host.prisma.client.quote.findFirst({
      where: { id: quoteId, businessId, deletedAt: null },
      include: { contact: true },
    });
    if (!quote || quote.status !== 'ACCEPTED' || quote.invoiceId) return false;
    const contactName = formatContactName(quote.contact);
    const recommendation = await this.host.draftRecommendation(businessId, {
      kind: 'ACCEPTED_QUOTE_NO_INVOICE',
      contactName,
      currency: quote.currency,
      amount: Number(quote.total ?? 0),
      reference: quote.quoteNumber ?? quote.id.slice(0, 8),
    });
    return this.host.upsertAction({
      businessId,
      type: 'ACCEPTED_QUOTE_NO_INVOICE',
      title: `Convert accepted quote #${quote.quoteNumber ?? quote.id.slice(0, 8)} to an invoice`,
      detail: `${contactName} accepted this quote but no invoice has been issued yet.`,
      priority: 1,
      contactId: quote.contactId,
      relatedType: 'quote',
      relatedId: quote.id,
      amountAtRisk: Number(quote.total ?? 0),
      recommendation,
    });
  }

  async generateForPaidInvoiceMissingReceipt(businessId: string, invoiceId: string): Promise<boolean> {
    const inv = await this.host.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId, deletedAt: null },
      include: { contact: true },
    });
    if (!inv || inv.status !== 'PAID') return false;
    if (inv.receiptSentAt) return false;
    const recentLogWhere: Prisma.CustomerNotificationLogWhereInput = {
      businessId,
      type: 'invoice.receipt_sent',
      templateData: { path: ['invoiceId'], equals: inv.id },
      status: { in: ['SENT', 'QUEUED'] },
    };
    const recentLog = await this.host.prisma.client.customerNotificationLog.findFirst({
      where: recentLogWhere,
      select: { id: true },
    });
    if (recentLog) return false;
    const contactName = formatContactName(inv.contact);
    const recommendation = await this.host.draftRecommendation(businessId, {
      kind: 'PAID_INVOICE_NO_RECEIPT',
      contactName,
      currency: inv.currency,
      amount: Number(inv.total ?? 0),
      reference: inv.invoiceNumber ?? inv.id.slice(0, 8),
    });
    // FOLLOW3-A9 review (SEC-A9-1): the draft can take seconds (an AI call).
    // A refund that reopened the invoice meanwhile ran its handler against no
    // row, so the PAID read above is checked again before the action is
    // raised, and once more after it: a reopen whose handler ran between that
    // check and the write left the row for nobody to remove.
    if ((await this.host.invoiceStatus(businessId, inv.id)) !== 'PAID') return false;
    const raised = await this.host.upsertAction({
      businessId,
      type: 'PAID_INVOICE_NO_RECEIPT',
      title: `Send receipt for invoice #${inv.invoiceNumber ?? inv.id.slice(0, 8)}`,
      detail: `${contactName} paid but hasn't received a receipt.`,
      priority: 3,
      contactId: inv.contactId,
      relatedType: 'invoice',
      relatedId: inv.id,
      amountAtRisk: 0,
      recommendation,
    });
    if ((await this.host.invoiceStatus(businessId, inv.id)) !== 'PAID') {
      await this.host.removeOpenReceiptActions(businessId, [inv.id]);
      return false;
    }
    return raised;
  }

  async generateForRecurringFailure(
    businessId: string,
    relatedId: string,
    relatedType: 'invoice' | 'recurring' = 'invoice',
  ): Promise<boolean> {
    let recurring: { id: string; name: string; failureCount: number; lastError: string | null; contactId: string; total: number; currency: string } | null;
    let scheduleName: string;
    let amount: number;
    let currency: string;
    let contactId: string | null;
    if (relatedType === 'invoice') {
      const inv = await this.host.prisma.client.invoice.findFirst({
        where: { id: relatedId, businessId, deletedAt: null },
        include: { recurringInvoice: { include: { contact: true } } },
      });
      // Only emit a RECURRING_FAILURE when the invoice is actually tied to
      // a recurring schedule — one-off invoice failures are handled by the
      // overdue-invoice action surface.
      if (!inv?.recurringInvoice) return false;
      recurring = {
        id: inv.recurringInvoice.id,
        name: inv.recurringInvoice.name,
        failureCount: inv.recurringInvoice.failureCount,
        lastError: inv.recurringInvoice.lastError,
        contactId: inv.recurringInvoice.contactId,
        total: Number(inv.recurringInvoice.amount),
        currency: inv.recurringInvoice.currency,
      };
      scheduleName = inv.recurringInvoice.name;
      amount = Number(inv.total ?? inv.recurringInvoice.amount ?? 0);
      currency = inv.currency;
      contactId = inv.contactId;
    } else {
      const r = await this.host.prisma.client.recurringInvoice.findFirst({
        where: { id: relatedId, businessId },
        include: { contact: true },
      });
      if (!r || r.failureCount === 0) return false;
      recurring = {
        id: r.id, name: r.name, failureCount: r.failureCount, lastError: r.lastError,
        contactId: r.contactId, total: Number(r.amount), currency: r.currency,
      };
      scheduleName = r.name;
      amount = Number(r.amount);
      currency = r.currency;
      contactId = r.contactId;
    }
    if (!recurring) return false;
    const recommendation = await this.host.draftRecommendation(businessId, {
      kind: 'RECURRING_FAILURE',
      contactName: '',
      currency,
      amount,
      reference: scheduleName,
      lastError: recurring.lastError ?? null,
      failureCount: recurring.failureCount,
    });
    return this.host.upsertAction({
      businessId,
      type: 'RECURRING_FAILURE',
      title: `Recurring "${scheduleName}" needs attention`,
      detail: `Failed ${recurring.failureCount} time${recurring.failureCount === 1 ? '' : 's'}. Last error: ${recurring.lastError ?? 'unknown'}`,
      priority: 1,
      contactId,
      relatedType: 'recurring',
      relatedId: recurring.id,
      amountAtRisk: amount,
      recommendation,
    });
  }

  async generateForDormantHighValue(businessId: string): Promise<number> {
    // Use the canonical CRM relationshipHealth flag (set by RHM jobs in #431)
    // and the lifetime revenue threshold to surface high-value dormant clients.
    const candidates = await this.host.prisma.client.contact.findMany({
      where: {
        businessId,
        deletedAt: null,
        relationshipHealth: 'DORMANT',
      },
      select: {
        id: true, firstName: true, lastName: true, email: true, displayName: true,
        invoices: { where: { status: 'PAID' }, select: { total: true, paidAt: true } },
      },
      take: 200,
    });
    const HIGH_VALUE = 1000;
    let created = 0;
    for (const c of candidates) {
      const lifetime = c.invoices.reduce((s, i) => s + Number(i.total ?? 0), 0);
      if (lifetime < HIGH_VALUE) continue;
      const lastPaid = c.invoices
        .map((i) => (i.paidAt ? new Date(i.paidAt).getTime() : 0))
        .reduce((m, t) => Math.max(m, t), 0);
      const daysSince = lastPaid
        ? Math.max(0, Math.floor((Date.now() - lastPaid) / 86_400_000))
        : null;
      const contactName = formatContactName(c);
      const recommendation = await this.host.draftRecommendation(businessId, {
        kind: 'DORMANT_HIGH_VALUE',
        contactName,
        currency: 'TTD',
        amount: lifetime,
        daysSinceContact: daysSince,
      });
      const ok = await this.host.upsertAction({
        businessId,
        type: 'DORMANT_HIGH_VALUE',
        title: `Reconnect with ${contactName}`,
        detail: `Lifetime revenue ${Math.round(lifetime).toLocaleString()} but no activity in ${daysSince ?? '90+'} days.`,
        priority: 2,
        contactId: c.id,
        relatedType: 'contact',
        relatedId: c.id,
        amountAtRisk: lifetime,
        recommendation,
      });
      if (ok) created++;
    }
    return created;
  }

  // ---------- Persistence ----------

  /**
   * Public surface so other modules (e.g. FIN8 finance intelligence)
   * can mirror their detections into the same RevenueAction queue —
   * preserving idempotency and the "never resurrect a COMPLETED /
   * DISMISSED row" guarantee that the private `upsertAction` enforces.
   *
   * Returns `{ created, actionId }` so the caller can persist a foreign
   * key back to the mirrored row.
   */
  async upsertExternal(
    input: UpsertInput,
  ): Promise<{ created: boolean; actionId: string | null }> {
    const created = await this.host.upsertAction(input);
    const row = await this.host.prisma.client.revenueAction
      .findUnique({
        where: {
          businessId_type_relatedType_relatedId: {
            businessId: input.businessId,
            type: input.type,
            relatedType: input.relatedType ?? '',
            relatedId: input.relatedId ?? '',
          },
        },
        select: { id: true },
      })
      .catch(() => null);
    return { created, actionId: row?.id ?? null };
  }

  async upsertAction(input: UpsertInput): Promise<boolean> {
    try {
      const existing = await this.host.prisma.client.revenueAction.findUnique({
        where: {
          businessId_type_relatedType_relatedId: {
            businessId: input.businessId,
            type: input.type,
            relatedType: input.relatedType ?? '',
            relatedId: input.relatedId ?? '',
          },
        },
      });
      const recommendationJson: Prisma.InputJsonValue | typeof Prisma.JsonNull = input.recommendation
        ? (input.recommendation as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;
      if (existing) {
        // Refresh PENDING/SNOOZED rows; never resurrect a COMPLETED/DISMISSED row.
        if (existing.status === 'COMPLETED' || existing.status === 'DISMISSED') return false;
        await this.host.prisma.client.revenueAction.update({
          where: { id: existing.id },
          data: {
            title: input.title,
            detail: input.detail ?? null,
            priority: input.priority,
            amountAtRisk: input.amountAtRisk ?? null,
            dueAt: input.dueAt ?? null,
            recommendation: recommendationJson,
            contactId: input.contactId ?? null,
          },
        });
        return false;
      }
      const created = await this.host.prisma.client.revenueAction.create({
        data: {
          businessId: input.businessId,
          type: input.type,
          title: input.title,
          detail: input.detail ?? null,
          priority: input.priority,
          contactId: input.contactId ?? null,
          relatedType: input.relatedType ?? null,
          relatedId: input.relatedId ?? null,
          amountAtRisk: input.amountAtRisk ?? null,
          dueAt: input.dueAt ?? null,
          recommendation: recommendationJson,
        },
      });
      const payload: RevenueActionCreatedPayload = {
        businessId: input.businessId,
        actionId: created.id,
        type: input.type,
        priority: input.priority,
        relatedType: input.relatedType ?? null,
        relatedId: input.relatedId ?? null,
        amountAtRisk: input.amountAtRisk ?? null,
      };
      this.host.events.emit('revenue_action.created', payload);
      return true;
    } catch (e) {
      this.host.logger.warn(`upsertAction failed (${input.type}): ${(e as Error).message}`);
      return false;
    }
  }

  // ---------- Public CRUD for the controller ----------

  /**
   * Create a RevenueAction directly from an AI revenue-briefing chase suggestion.
   * Uses a deterministic key derived from the chase target so repeated delegations
   * of the same chase don't pile up duplicates.
   */
  async createFromBriefing(
    businessId: string,
    chase: {
      title: string;
      detail: string;
      amountAtRisk?: number | null;
      contactId?: string | null;
      relatedType?: string | null;
      relatedId?: string | null;
    },
  ): Promise<{ created: boolean; actionId?: string }> {
    const relatedType = chase.relatedType ?? 'briefing';
    const relatedId =
      chase.relatedId ??
      `briefing:${chase.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80)}`;
    try {
      const existing = await this.host.prisma.client.revenueAction.findUnique({
        where: {
          businessId_type_relatedType_relatedId: {
            businessId,
            type: 'CHASE_FROM_BRIEFING',
            relatedType,
            relatedId,
          },
        },
        select: { id: true, status: true },
      });
      if (existing) {
        if (existing.status === 'COMPLETED' || existing.status === 'DISMISSED') {
          return { created: false, actionId: existing.id };
        }
        await this.host.prisma.client.revenueAction.update({
          where: { id: existing.id },
          data: {
            title: chase.title,
            detail: chase.detail,
            amountAtRisk: chase.amountAtRisk ?? null,
            contactId: chase.contactId ?? null,
          },
        });
        return { created: false, actionId: existing.id };
      }
      const created = await this.host.prisma.client.revenueAction.create({
        data: {
          businessId,
          type: 'CHASE_FROM_BRIEFING',
          title: chase.title,
          detail: chase.detail,
          priority: 2,
          contactId: chase.contactId ?? null,
          relatedType,
          relatedId,
          amountAtRisk: chase.amountAtRisk ?? null,
          recommendation: {
            explanation: 'Delegated from your AI revenue briefing.',
            suggestedAction: chase.detail || 'Reach out to this customer.',
            source: 'ai',
          } as Prisma.InputJsonValue,
        },
      });
      const payload: RevenueActionCreatedPayload = {
        businessId,
        actionId: created.id,
        type: 'CHASE_FROM_BRIEFING' as RevenueActionType,
        priority: 2,
        relatedType,
        relatedId,
        amountAtRisk: chase.amountAtRisk ?? null,
      };
      this.host.events.emit('revenue_action.created', payload);
      return { created: true, actionId: created.id };
    } catch (e) {
      this.host.logger.warn(`createFromBriefing failed: ${(e as Error).message}`);
      return { created: false };
    }
  }

  // ---------- Overview KPIs + revenue pulse ----------

  async overviewKpis(businessId: string) {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      collectedRows, outstandingRows, overdueRows, quotePipelineRows,
      recurringRows, paidThisMonthRows, billedThisMonthRows,
    ] = await Promise.all([
      // V1-36 (CF-17): collected net of refunds (CASH_NET_PAYMENT_WHERE, the
      // database form of computeBalance), not the SUCCESSFUL rows alone.
      this.host.prisma.client.payment.aggregate({
        where: { businessId, createdAt: { gte: monthStart }, ...CASH_NET_PAYMENT_WHERE },
        _sum: { amount: true },
      }),
      this.host.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, status: { in: OPEN_RECEIVABLE_STATUS_LIST } },
        _sum: { total: true },
        _count: true,
      }),
      this.host.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, status: 'OVERDUE' },
        _sum: { total: true }, _count: true,
      }),
      this.host.prisma.client.quote.aggregate({
        where: { businessId, deletedAt: null, status: { in: ['SENT', 'DRAFT'] } },
        _sum: { total: true }, _count: true,
      }),
      this.host.prisma.client.recurringInvoice.findMany({
        where: { businessId, status: 'ACTIVE' },
        select: { amount: true, frequency: true },
      }),
      this.host.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, status: 'PAID', paidAt: { gte: monthStart } },
        _sum: { total: true },
      }),
      this.host.prisma.client.invoice.aggregate({
        where: { businessId, deletedAt: null, issueDate: { gte: monthStart } },
        _sum: { total: true },
      }),
    ]);

    const collectedThisMonth = roundMoney(Number(collectedRows._sum.amount ?? 0));
    const outstanding = Number(outstandingRows._sum.total ?? 0);
    const overdue = Number(overdueRows._sum.total ?? 0);
    const quotePipeline = Number(quotePipelineRows._sum.total ?? 0);

    const recurringExpected = recurringRows.reduce((sum, r) => {
      // Normalize to monthly cadence for the "expected this month" KPI.
      const t = Number(r.amount ?? 0);
      switch (r.frequency) {
        case 'WEEKLY': return sum + t * 4;
        case 'BIWEEKLY': return sum + t * 2;
        case 'MONTHLY': return sum + t;
        case 'QUARTERLY': return sum + t / 3;
        case 'YEARLY': return sum + t / 12;
        default: return sum + t;
      }
    }, 0);

    const billed = Number(billedThisMonthRows._sum.total ?? 0);
    const collected = Number(paidThisMonthRows._sum.total ?? 0);
    const cashCollectionRate = billed > 0 ? Math.min(1, collected / billed) : 0;

    return {
      collectedThisMonth,
      outstanding,
      outstandingCount: outstandingRows._count,
      overdue,
      overdueCount: overdueRows._count,
      quotePipeline,
      quoteCount: quotePipelineRows._count,
      recurringExpected,
      recurringActive: recurringRows.length,
      cashCollectionRate,
    };
  }

  /** 12-week mini-chart: weekly collected, billed, and pending. */
  async revenuePulse(businessId: string) {
    const now = new Date();
    const weeks: { weekStart: string; collected: number; billed: number; outstanding: number }[] = [];
    const start = new Date(now);
    start.setDate(start.getDate() - 7 * 11);
    start.setHours(0, 0, 0, 0);

    const [payments, invoices] = await Promise.all([
      // V1-36 (CF-17): a refund is collected money going back out in its week.
      this.host.prisma.client.payment.findMany({
        where: { businessId, createdAt: { gte: start }, ...CASH_NET_PAYMENT_WHERE },
        select: { amount: true, createdAt: true },
      }),
      this.host.prisma.client.invoice.findMany({
        where: { businessId, deletedAt: null, issueDate: { gte: start } },
        select: { total: true, status: true, issueDate: true, dueDate: true },
      }),
    ]);

    for (let w = 0; w < 12; w++) {
      const weekStart = new Date(start);
      weekStart.setDate(weekStart.getDate() + w * 7);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);
      const collected = sumMoney(
        payments.filter((p) => p.createdAt >= weekStart && p.createdAt < weekEnd).map((p) => Number(p.amount ?? 0)),
      );
      const billed = invoices
        .filter((i) => i.issueDate && i.issueDate >= weekStart && i.issueDate < weekEnd)
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const outstanding = invoices
        .filter((i) => i.issueDate && i.issueDate >= weekStart && i.issueDate < weekEnd && i.status !== 'PAID')
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      weeks.push({ weekStart: weekStart.toISOString().slice(0, 10), collected, billed, outstanding });
    }
    return weeks;
  }

  // ---------- Recommendation drafting ----------

  async draftRecommendation(
    businessId: string,
    ctx: {
      kind: RevenueActionType;
      contactName: string;
      currency: string;
      amount: number;
      reference?: string;
      daysOverdue?: number;
      daysSinceSent?: number;
      daysSinceContact?: number | null;
      lastError?: string | null;
      failureCount?: number;
    },
  ): Promise<RevenueActionRecommendation> {
    const fallback = templateRecommendation(ctx);
    try {
      const prompt = buildRecommendationPrompt(ctx);
      const res = await this.host.aiUsage.trackAndComplete(
        businessId,
        undefined,
        'revenue_action',
        {
          maxTokens: 320,
          temperature: 0.4,
          messages: [
            { role: 'system', content: 'You are a concise revenue operations assistant. Reply ONLY with valid JSON matching {"explanation":string,"suggestedAction":string,"draft":{"subject":string,"body":string}}. Keep explanation under 200 chars and body under 600 chars. Never invent specific dates or invoice numbers beyond what is provided.' },
            { role: 'user', content: prompt },
          ],
        },
      );
      const content = res.content?.trim();
      if (!content) return fallback;
      const parsed = safeJsonParse(content);
      if (!parsed || typeof parsed.explanation !== 'string' || typeof parsed.suggestedAction !== 'string') {
        return fallback;
      }
      return {
        explanation: String(parsed.explanation).slice(0, 400),
        suggestedAction: String(parsed.suggestedAction).slice(0, 200),
        draft: parsed.draft && typeof parsed.draft === 'object'
          ? {
              subject: typeof parsed.draft.subject === 'string' ? parsed.draft.subject.slice(0, 140) : undefined,
              body: typeof parsed.draft.body === 'string' ? parsed.draft.body.slice(0, 1200) : undefined,
            }
          : undefined,
        source: 'ai',
      };
    } catch (e) {
      this.host.logger.debug?.(`AI recommendation fallback (${ctx.kind}): ${(e as Error).message}`);
      return fallback;
    }
  }
}
