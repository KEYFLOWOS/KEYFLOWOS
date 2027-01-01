import { Logger as __KfNfLogger } from '@nestjs/common';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OPEN_RECEIVABLE_STATUS_LIST } from './commerce-stats.service';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AI_USAGE_PORT, type AiUsagePort } from '../../core/ports/ai-usage.port';
import type { InvoicePaidPayload, InvoiceStatusPayload, PaymentFailedPayload, QuoteAcceptedPayload, QuoteSentPayload, QuoteStalePayload, RevenueActionCompletedPayload, StoreOrderRoutingFailedPayload } from '../../core/event-bus/events.types';
import { schedulersDisabled } from '../../core/config/env';
import { runForTenant } from '../../core/tenant/tenant-context';
import { RevenueActionGeneratorsDelegate, type RevenueActionGeneratorsHost } from './delegates/revenue-action-generators.delegate';

const __kfNfLogger = new __KfNfLogger('NonFatalError');

const TICK_MS = 5 * 60 * 1000;

export type RevenueActionType =
  | 'OVERDUE_INVOICE'
  | 'STALE_QUOTE'
  | 'ACCEPTED_QUOTE_NO_INVOICE'
  | 'PAID_INVOICE_NO_RECEIPT'
  | 'RECURRING_FAILURE'
  | 'DORMANT_HIGH_VALUE'
  // FIN8 — finance intelligence detectors mirrored into the same queue.
  | 'FIN_CASHFLOW_RISK'
  | 'FIN_SLOW_PAYER'
  | 'FIN_MARGIN_DECLINE'
  | 'FIN_OVERSPENDING'
  | 'FIN_MISSING_RECEIPT'
  | 'FIN_UNCATEGORISED'
  | 'FIN_TAX_RESERVE_GAP'
  | 'FIN_DUPLICATE_EXPENSE';

export interface RevenueActionRecommendation {
  explanation: string;
  suggestedAction: string;
  draft?: { subject?: string; body?: string };
  source: 'ai' | 'template';
}

export interface UpsertInput {
  businessId: string;
  type: RevenueActionType;
  title: string;
  detail?: string | null;
  priority: number;
  contactId?: string | null;
  relatedType?: string | null;
  relatedId?: string | null;
  amountAtRisk?: number | null;
  dueAt?: Date | null;
  recommendation?: RevenueActionRecommendation | null;
}

// ---------- Helpers ----------

export function formatContactName(c: { firstName?: string | null; lastName?: string | null; displayName?: string | null; email?: string | null } | null | undefined): string {
  if (!c) return 'Customer';
  const composed = `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim();
  return composed || c.displayName || c.email || 'Customer';
}

export function safeJsonParse(s: string): any {
  try {
    // strip code fences if the model wrapped its JSON
    const cleaned = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned);
  } catch (__nfErr) { __kfNfLogger.warn(`[revenue-action.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return null;
  }
}

export function templateRecommendation(ctx: {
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
}): RevenueActionRecommendation {
  const amt = `${ctx.currency} ${Math.round(ctx.amount).toLocaleString()}`;
  const ref = ctx.reference ?? '';
  switch (ctx.kind) {
    case 'OVERDUE_INVOICE':
      return {
        explanation: `Invoice ${ref} for ${ctx.contactName} is ${ctx.daysOverdue ?? 0} days past due (${amt}). A polite, specific reminder usually recovers this.`,
        suggestedAction: 'Send a payment reminder email',
        draft: {
          subject: `Friendly reminder: invoice ${ref}`,
          body: `Hi ${ctx.contactName},\n\nThis is a quick reminder that invoice ${ref} for ${amt} is now ${ctx.daysOverdue ?? 'a few'} days overdue. If you've already paid, please ignore this note. Otherwise, here's the payment link to settle it in a few seconds.\n\nThanks,\n`,
        },
        source: 'template',
      };
    case 'STALE_QUOTE':
      return {
        explanation: `${ctx.contactName} hasn't engaged with quote ${ref} (${amt}) in ${ctx.daysSinceSent ?? 0} days. A nudge often unblocks the deal.`,
        suggestedAction: 'Send a follow-up message',
        draft: {
          subject: `Following up on quote ${ref}`,
          body: `Hi ${ctx.contactName},\n\nJust circling back on quote ${ref} I sent across — happy to walk you through it or tweak the scope. Let me know if there's anything I can clarify.\n\nThanks,\n`,
        },
        source: 'template',
      };
    case 'ACCEPTED_QUOTE_NO_INVOICE':
      return {
        explanation: `${ctx.contactName} accepted quote ${ref} (${amt}) but no invoice has been issued. Convert it now to start the clock.`,
        suggestedAction: 'Convert quote to invoice',
        source: 'template',
      };
    case 'PAID_INVOICE_NO_RECEIPT':
      return {
        explanation: `${ctx.contactName} paid invoice ${ref} (${amt}) but no receipt has been sent. A receipt boosts trust and lowers refund disputes.`,
        suggestedAction: 'Send a receipt email',
        source: 'template',
      };
    case 'RECURRING_FAILURE':
      return {
        explanation: `Recurring schedule "${ref}" failed ${ctx.failureCount ?? 1} time(s). Last error: ${ctx.lastError ?? 'unknown'}. Review and re-run before the next cycle.`,
        suggestedAction: 'Review recurring schedule',
        source: 'template',
      };
    case 'DORMANT_HIGH_VALUE':
      return {
        explanation: `${ctx.contactName} is a high-value client (${amt} lifetime) but has been quiet for ${ctx.daysSinceContact ?? '90+'} days. A short check-in often reignites the relationship.`,
        suggestedAction: 'Send a check-in message',
        draft: {
          subject: `Checking in`,
          body: `Hi ${ctx.contactName},\n\nIt's been a while — wanted to drop a quick line to see how things are going on your side and whether there's anything we can help with this quarter.\n\nTalk soon,\n`,
        },
        source: 'template',
      };
    default:
      return {
        explanation: `Revenue action needed for ${ctx.contactName} (${amt}).`,
        suggestedAction: 'Review the account',
        source: 'template',
      };
  }
}

export function buildRecommendationPrompt(ctx: {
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
}): string {
  const lines: string[] = [
    `Action type: ${ctx.kind}`,
    `Customer: ${ctx.contactName}`,
    `Amount: ${ctx.currency} ${ctx.amount}`,
  ];
  if (ctx.reference) lines.push(`Reference: ${ctx.reference}`);
  if (ctx.daysOverdue != null) lines.push(`Days overdue: ${ctx.daysOverdue}`);
  if (ctx.daysSinceSent != null) lines.push(`Days since sent: ${ctx.daysSinceSent}`);
  if (ctx.daysSinceContact != null) lines.push(`Days since last activity: ${ctx.daysSinceContact}`);
  if (ctx.lastError) lines.push(`Last error: ${ctx.lastError}`);
  if (ctx.failureCount != null) lines.push(`Failure count: ${ctx.failureCount}`);
  lines.push('Draft a brief, friendly explanation of why this matters, a one-line suggested action, and (when applicable) a short customer-ready email subject + body. Return JSON only.');
  return lines.join('\n');
}

@Injectable()
export class RevenueActionService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RevenueActionService.name);

  private intervalRef: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(AI_USAGE_PORT) private readonly aiUsage: AiUsagePort,
  ) {}

  private _generatorsDelegate?: RevenueActionGeneratorsDelegate;
  private get generatorsDelegate(): RevenueActionGeneratorsDelegate {
    return (this._generatorsDelegate ??= new RevenueActionGeneratorsDelegate(this as unknown as RevenueActionGeneratorsHost));
  }

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('[RevenueActionService] Scheduler disabled via env');
      return;
    }
    this.logger.log(`[RevenueActionService] Starting reconciler — every ${TICK_MS / 60000}m`);
    this.intervalRef = setInterval(() => {
      void this.reconcileAll().catch((e) =>
        this.logger.error(`reconcile tick failed: ${(e as Error).message}`),
      );
    }, TICK_MS);
  }

  onModuleDestroy() {
    if (this.intervalRef) clearInterval(this.intervalRef);
    this.intervalRef = null;
  }

  // ---------- Event triggers ----------

  @OnEvent('invoice.overdue', { async: true })
  async onInvoiceOverdue(payload: InvoiceStatusPayload) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.generateForOverdueInvoice(payload.businessId, payload.invoice.id),
    );
  }

  @OnEvent('quote.stale', { async: true })
  async onQuoteStale(payload: QuoteStalePayload) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.generateForStaleQuote(payload.businessId, payload.quote.id),
    );
  }

  @OnEvent('quote.sent', { async: true })
  async onQuoteSent(payload: QuoteSentPayload) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.generateQuoteSentFollowUp(payload.businessId, payload.quote.id),
    );
  }

  @OnEvent('store_order.routing_failed', { async: true })
  async onStoreOrderRoutingFailed(payload: StoreOrderRoutingFailedPayload) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.generateForRoutingFailure(
        payload.businessId,
        payload.orderId,
        payload.contactId ?? null,
        payload.error,
      ),
    );
  }

  @OnEvent('quote.accepted', { async: true })
  async onQuoteAccepted(payload: QuoteAcceptedPayload) {
    if (!payload?.businessId) return;
    // Slight delay isn't necessary; we already check invoiceId at gen time.
    await runForTenant(payload.businessId, () =>
      this.generateForAcceptedQuote(payload.businessId, payload.quote.id),
    );
  }

  @OnEvent('invoice.paid', { async: true })
  async onInvoicePaid(payload: InvoicePaidPayload) {
    if (!payload?.businessId) return;
    await runForTenant(payload.businessId, () =>
      this.generateForPaidInvoiceMissingReceipt(payload.businessId, payload.invoice.id),
    );
  }

  /**
   * FOLLOW3-A9: a refund's D-14 reopen (PAID / PARTIALLY_PAID -> SENT) takes
   * back the "Send receipt" action invoice.paid raised: the invoice is not
   * paid any more. Only an open row (PENDING or SNOOZED) of this business is
   * removed; a COMPLETED or DISMISSED row is the operator's record and stays.
   * Paying the invoice again raises the action again (onInvoicePaid). If the
   * invoice is PAID again by the time this runs, its action is right: kept.
   *
   * FOLLOW3-A9 review (SEC-A9-1, reverse window): a re-pay that commits
   * between the status read and the delete refreshes the row the delete then
   * removes, and its paid handler has already run; so the status is read
   * once more after the delete and a PAID invoice gets its action back.
   */
  @OnEvent('invoice.reopened', { async: true })
  async onInvoiceReopened(payload: InvoiceStatusPayload) {
    const businessId = payload?.businessId;
    const invoiceId = payload?.invoice?.id;
    if (!businessId || !invoiceId) return;
    await runForTenant(businessId, async () => {
      try {
        const status = await this.invoiceStatus(businessId, invoiceId);
        if (status == null || status === 'PAID') return;
        await this.removeOpenReceiptActions(businessId, [invoiceId]);
        if ((await this.invoiceStatus(businessId, invoiceId)) === 'PAID') {
          await this.generateForPaidInvoiceMissingReceipt(businessId, invoiceId);
        }
      } catch (e) {
        this.logger.warn(`invoice.reopened action cleanup failed for ${invoiceId}: ${(e as Error).message}`);
      }
    });
  }

  /** The invoice's status in this business, or null when it is not this business's invoice. */
  private async invoiceStatus(businessId: string, invoiceId: string): Promise<string | null> {
    const inv = await this.prisma.client.invoice.findFirst({
      where: { id: invoiceId, businessId },
      select: { status: true },
    });
    return inv?.status ?? null;
  }

  /**
   * Removes this business's open (PENDING or SNOOZED) "Send receipt" actions
   * of these invoices. A COMPLETED or DISMISSED row is the operator's record
   * and stays.
   */
  private async removeOpenReceiptActions(businessId: string, invoiceIds: string[]): Promise<number> {
    if (invoiceIds.length === 0) return 0;
    const res = await this.prisma.client.revenueAction.deleteMany({
      where: {
        businessId,
        type: 'PAID_INVOICE_NO_RECEIPT',
        relatedType: 'invoice',
        relatedId: { in: invoiceIds },
        status: { in: ['PENDING', 'SNOOZED'] },
      },
    });
    return res.count;
  }

  @OnEvent('payment.failed', { async: true })
  async onPaymentFailed(payload: PaymentFailedPayload) {
    if (!payload?.invoiceId || !payload?.businessId) return;
    await runForTenant(payload.businessId, async () => {
      // Only fire RECURRING_FAILURE when the invoice is actually tied to a
      // recurring schedule — one-off failed payments are handled by other
      // surfaces (overdue invoice action, payment retries).
      const inv = await this.prisma.client.invoice.findFirst({
        where: { id: payload.invoiceId!, businessId: payload.businessId, deletedAt: null },
        select: { recurringInvoiceId: true },
      });
      if (!inv?.recurringInvoiceId) return;
      await this.generateForRecurringFailure(payload.businessId, inv.recurringInvoiceId, 'recurring');
    });
  }

  // ---------- Reconciler (5-min sweep) ----------

  /**
   * Sweeps every business with recent commerce activity and runs all six
   * generators. Idempotent: each generator either inserts a new row or
   * skips via the `(businessId, type, relatedType, relatedId)` unique key.
   */
  async reconcileAll(): Promise<{ businessesScanned: number; actionsCreated: number }> {
    // Pull every business that has at least one open commerce object so we
    // don't fan out across the entire businesses table.
    const businesses = await this.prisma.client.business.findMany({
      where: {
        deletedAt: null,
        OR: [
          { invoices: { some: { deletedAt: null, status: { in: ['PAID', ...OPEN_RECEIVABLE_STATUS_LIST] } } } },
          { quotes: { some: { deletedAt: null, status: { in: ['SENT', 'ACCEPTED'] } } } },
          { recurringInvoices: { some: { status: 'ACTIVE' } } },
        ],
      },
      select: { id: true },
      take: 500,
    });
    let created = 0;
    for (const { id: businessId } of businesses) {
      try {
        created += await runForTenant(businessId, () => this.reconcileBusiness(businessId));
      } catch (e) {
        this.logger.warn(`reconcile failed for ${businessId}: ${(e as Error).message}`);
      }
    }
    if (created > 0) {
      this.logger.log(
        `[RevenueActionService] Reconciler scanned ${businesses.length} businesses, created ${created} actions`,
      );
    }
    // Auto-unsnooze: bring SNOOZED rows back to PENDING when their snooze
    // window has elapsed so they re-appear in the inbox.
    await this.prisma.client.revenueAction.updateMany({
      where: { status: 'SNOOZED', snoozedUntil: { not: null, lte: new Date() } },
      data: { status: 'PENDING', snoozedUntil: null },
    });
    return { businessesScanned: businesses.length, actionsCreated: created };
  }

  async reconcileBusiness(businessId: string): Promise<number> {
    return this.generatorsDelegate.reconcileBusiness(businessId);
  }

  // ---------- Generators ----------

  async generateForOverdueInvoice(businessId: string, invoiceId: string): Promise<boolean> {
    return this.generatorsDelegate.generateForOverdueInvoice(businessId, invoiceId);
  }

  async generateForStaleQuote(businessId: string, quoteId: string): Promise<boolean> {
    return this.generatorsDelegate.generateForStaleQuote(businessId, quoteId);
  }

  /**
   * Quote-sent follow-up: schedule a STALE_QUOTE-style action with a 3-day
   * dueAt so the owner sees a reminder unless the quote progresses. Idempotent
   * via the (businessId, type, relatedType, relatedId) unique key.
   */
  async generateQuoteSentFollowUp(businessId: string, quoteId: string): Promise<boolean> {
    return this.generatorsDelegate.generateQuoteSentFollowUp(businessId, quoteId);
  }

  async generateForRoutingFailure(
    businessId: string,
    orderId: string,
    contactId: string | null,
    error: string,
  ): Promise<boolean> {
    return this.generatorsDelegate.generateForRoutingFailure(businessId, orderId, contactId, error);
  }

  async generateForAcceptedQuote(businessId: string, quoteId: string): Promise<boolean> {
    return this.generatorsDelegate.generateForAcceptedQuote(businessId, quoteId);
  }

  async generateForPaidInvoiceMissingReceipt(businessId: string, invoiceId: string): Promise<boolean> {
    return this.generatorsDelegate.generateForPaidInvoiceMissingReceipt(businessId, invoiceId);
  }

  async generateForRecurringFailure(
    businessId: string,
    relatedId: string,
    relatedType: 'invoice' | 'recurring' = 'invoice',
  ): Promise<boolean> {
    return this.generatorsDelegate.generateForRecurringFailure(businessId, relatedId, relatedType);
  }

  async generateForDormantHighValue(businessId: string): Promise<number> {
    return this.generatorsDelegate.generateForDormantHighValue(businessId);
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
    return this.generatorsDelegate.upsertExternal(input);
  }

  private async upsertAction(input: UpsertInput): Promise<boolean> {
    return this.generatorsDelegate.upsertAction(input);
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
    return this.generatorsDelegate.createFromBriefing(businessId, chase);
  }

  async list(businessId: string, opts?: { status?: string; limit?: number }) {
    const status = opts?.status ?? 'PENDING';
    const where: Prisma.RevenueActionWhereInput = { businessId };
    if (status !== 'ALL') where.status = status;
    if (status === 'PENDING') {
      // Hide snoozed rows whose window hasn't elapsed.
      where.OR = [{ snoozedUntil: null }, { snoozedUntil: { lte: new Date() } }];
    }
    const rows = await this.prisma.client.revenueAction.findMany({
      where,
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
      take: opts?.limit ?? 100,
    });
    return rows.map((row) => ({
      ...row,
      amountAtRisk: row.amountAtRisk != null ? Number(row.amountAtRisk) : null,
    }));
  }

  async topPriority(businessId: string, limit = 5) {
    return this.list(businessId, { status: 'PENDING', limit });
  }

  async complete(businessId: string, id: string, userId?: string | null, resolution?: string | null) {
    return this.transition(businessId, id, 'COMPLETED', userId, resolution);
  }

  async dismiss(businessId: string, id: string, userId?: string | null, resolution?: string | null) {
    return this.transition(businessId, id, 'DISMISSED', userId, resolution);
  }

  async snooze(businessId: string, id: string, until: Date, userId?: string | null) {
    const row = await this.prisma.client.revenueAction.findFirst({ where: { id, businessId } });
    if (!row) throw new Error('action not found');
    const updated = await this.prisma.client.revenueAction.update({
      where: { id },
      data: { status: 'SNOOZED', snoozedUntil: until, resolvedBy: userId ?? null },
    });
    const payload: RevenueActionCompletedPayload = {
      businessId, actionId: id, type: row.type,
      resolution: 'snoozed', relatedType: row.relatedType, relatedId: row.relatedId,
      resolvedBy: userId ?? null,
    };
    this.events.emit('revenue_action.completed', payload);
    return {
      ...updated,
      amountAtRisk: updated.amountAtRisk != null ? Number(updated.amountAtRisk) : null,
    };
  }

  private async transition(
    businessId: string, id: string,
    status: 'COMPLETED' | 'DISMISSED',
    userId?: string | null, resolution?: string | null,
  ) {
    const row = await this.prisma.client.revenueAction.findFirst({ where: { id, businessId } });
    if (!row) throw new Error('action not found');
    const updated = await this.prisma.client.revenueAction.update({
      where: { id },
      data: {
        status,
        completedAt: new Date(),
        resolvedBy: userId ?? null,
        resolution: resolution ?? null,
      },
    });
    const payload: RevenueActionCompletedPayload = {
      businessId, actionId: id, type: row.type,
      resolution: status === 'COMPLETED' ? 'completed' : 'dismissed',
      relatedType: row.relatedType, relatedId: row.relatedId,
      resolvedBy: userId ?? null,
    };
    this.events.emit('revenue_action.completed', payload);
    return {
      ...updated,
      amountAtRisk: updated.amountAtRisk != null ? Number(updated.amountAtRisk) : null,
    };
  }

  // ---------- Overview KPIs + revenue pulse ----------

  async overviewKpis(businessId: string) {
    return this.generatorsDelegate.overviewKpis(businessId);
  }

  /** 12-week mini-chart: weekly collected, billed, and pending. */
  async revenuePulse(businessId: string) {
    return this.generatorsDelegate.revenuePulse(businessId);
  }

  // ---------- Recommendation drafting ----------

  private async draftRecommendation(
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
    return this.generatorsDelegate.draftRecommendation(businessId, ctx);
  }
}
