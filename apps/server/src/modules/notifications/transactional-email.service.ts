import { Inject, Injectable, Logger, OnModuleInit, OnModuleDestroy, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { DurableOutboxService } from '../../core/deterministic/durable-outbox.service';
import { GMAIL_PORT, GmailPort } from '../../core/ports/commerce-structure-ports';
import { TemplateContext } from './email-templates';
import { schedulersDisabled } from '../../core/config/env';
import { redactAddresses } from '../../core/security/redaction';
import { TransactionalEmailDeliveryDelegate, type TransactionalEmailDeliveryHost } from './delegates/transactional-email-delivery.delegate';

export type NotificationType =
  | 'booking_confirmed'
  | 'booking_reminder'
  | 'booking_rescheduled'
  | 'booking_cancelled'
  | 'booking_created'
  | 'booking_completed'
  | 'booking_no_show'
  | 'invoice_sent'
  | 'invoice_overdue'
  | 'invoice_due_soon'
  | 'payment_receipt'
  | 'payment_failed'
  | 'order_confirmed'
  | 'order_shipped'
  | 'order_delivered'
  | 'order_refunded'
  | 'order_cancelled'
  | 'seller_new_order'
  | 'seller_low_stock'
  | 'document_generated'
  | 'review_request'
  | 'preorder_delay_notice'
  | 'reorder_prompt'
  | 'quote_viewed_owner'
  | 'quote_accepted_owner'
  | 'quote_rejected_owner'
  | 'quote_accepted_customer'
  | 'quote_rejected_customer'
  | 'quote_sent';

export interface NotificationPreferences {
  booking_confirmed?: boolean;
  booking_reminder?: boolean;
  booking_rescheduled?: boolean;
  booking_cancelled?: boolean;
  booking_created?: boolean;
  booking_completed?: boolean;
  booking_no_show?: boolean;
  invoice_sent?: boolean;
  invoice_overdue?: boolean;
  invoice_due_soon?: boolean;
  payment_receipt?: boolean;
  payment_failed?: boolean;
  order_confirmed?: boolean;
  order_shipped?: boolean;
  order_delivered?: boolean;
  order_refunded?: boolean;
  order_cancelled?: boolean;
  seller_new_order?: boolean;
  seller_low_stock?: boolean;
  document_generated?: boolean;
  review_request?: boolean;
  preorder_delay_notice?: boolean;
  reorder_prompt?: boolean;
  quote_viewed_owner?: boolean;
  quote_accepted_owner?: boolean;
  quote_rejected_owner?: boolean;
  quote_accepted_customer?: boolean;
  quote_rejected_customer?: boolean;
  quote_sent?: boolean;
  /**
   * OWNER-ALERTS-WEB: the owner's own alerts (D-154), read by OwnerAlertsListener (resolveOwnerAlertPreferences) and
   * saved from Settings > Notifications > Your alerts. Not customer emails: no email type has these names.
   */
  owner_alert_bookings?: boolean;
  owner_alert_payments?: boolean;
  owner_alert_claims?: boolean;
}

export const DEFAULT_PREFERENCES: NotificationPreferences = {
  booking_confirmed: true,
  booking_reminder: true,
  booking_rescheduled: true,
  booking_cancelled: true,
  booking_created: true,
  booking_completed: true,
  booking_no_show: true,
  invoice_sent: true,
  invoice_overdue: true,
  invoice_due_soon: true,
  payment_receipt: true,
  payment_failed: true,
  order_confirmed: true,
  order_shipped: true,
  order_delivered: true,
  order_refunded: true,
  order_cancelled: true,
  seller_new_order: true,
  seller_low_stock: true,
  document_generated: true,
  review_request: true,
  preorder_delay_notice: true,
  reorder_prompt: true,
  quote_viewed_owner: true,
  quote_accepted_owner: true,
  quote_rejected_owner: true,
  quote_accepted_customer: true,
  quote_rejected_customer: true,
  quote_sent: true,
  owner_alert_bookings: true,
  owner_alert_payments: true,
  owner_alert_claims: true,
};

/** Internal business-owner/seller notifications that are never customer-contact sends. */
const OWNER_NOTIFICATION_TYPES = new Set<NotificationType>([
  'seller_new_order',
  'seller_low_stock',
  'quote_viewed_owner',
  'quote_accepted_owner',
  'quote_rejected_owner',
]);

/**
 * Log lines name no recipient address and no message content (SEC-C2-1,
 * W3-C2b-EMAIL-LOG-LEAK; IA-044, CF-029). main.ts creates the app with no
 * `logger` option, so every level reaches the default ConsoleLogger.
 *
 * The recipient is named by contact id, as the playbook executor's lines do
 * since FOLLOW3-C2; a send with no contact (an owner or seller notice, or a
 * queued row without one) names no recipient at all.
 */
export function recipientForLog(contactId?: string | null): string {
  return contactId ? `contact ${contactId}` : 'a recipient with no contact';
}

/**
 * Error text from Gmail, a template or a lookup, for a log line: the message's
 * subject (when given) and every address-shaped token are replaced, so an
 * error that quotes the message cannot put its recipient or content in the
 * logs. The rest of the text stays: it is what an operator needs. The address
 * part is redactAddresses, the one copy SystemEmailService uses too (9B-D2,
 * W4-HOUSEKEEPING).
 *
 * Any value is read as text first (CR-1, W3-C2b review): a thrown value's
 * message need not be a string, and a log line must never turn a failed send
 * into a TypeError that skips its FAILED result and notification row.
 */
export function redactForLog(text: unknown, subject?: string): string {
  const asText = typeof text === 'string' ? text : String(text);
  const withoutSubject = subject ? asText.split(subject).join('<subject>') : asText;
  return redactAddresses(withoutSubject);
}

/**
 * A failed notification-log write, for a log line: the error class and the
 * Prisma code only. A Prisma validation error quotes its whole argument (the
 * recipient, the subject, the template data).
 */
function errorClassForLog(err: unknown): string {
  const name = err instanceof Error ? err.name : typeof err;
  const code = (err as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? `${name} ${code}` : name;
}

const QUEUE_DRAIN_INTERVAL_MS = 5 * 60 * 1000;

const QUEUE_DRAIN_BATCH_SIZE = 20;

const QUEUE_MAX_AGE_HOURS = 48;

/**
 * W3-D17b-REVIEW-SOLICIT-DEDUPE (V1-89): a keyed send claims its dedupe key
 * before any effect, on the existing idempotency_keys table (unique on business
 * and key; no migration) under this namespaced slot, as V1-45 and V1-31b claim
 * theirs. The claim is a mutex, not the record: it is given back once the
 * send's outcome row is written, and customer_notification_logs stays what a
 * later send is deduped against (SENT, QUEUED or DRAINED blocks; FAILED does
 * not).
 */
const DEDUPE_CLAIM_PREFIX = 'transactional-email.dedupe:';

/**
 * A claim older than this belongs to a send that died between its claim and its
 * release (a crash or a lost connection): it is taken over by a compare-and-set
 * delete on the version read. A live send (three attempts, 1 s and 2 s apart)
 * finishes well inside it.
 */
const DEDUPE_CLAIM_STALE_MS = 15 * 60 * 1000;

/**
 * W3-D17b-REVIEW-SOLICIT-DEDUPE repair (SEC-D17b-1, CR-D17b-2): how long a keyed
 * send that meets a live claim waits for the holder's outcome, re-reading every
 * DEDUPE_CLAIM_POLL_MS. A live holder (three attempts, 1 s and 2 s apart)
 * normally finishes well inside it.
 */
const DEDUPE_CLAIM_WAIT_MS = 30 * 1000;

const DEDUPE_CLAIM_POLL_MS = 200;

export interface TransactionalSendParams {
  businessId: string;
  type: NotificationType;
  recipientEmail: string;
  recipientName: string;
  contactId?: string;
  templateData: Record<string, unknown>;
  dedupeKey?: string;
}

export type TransactionalSendResult = { status: 'SENT' | 'FAILED' | 'QUEUED'; messageId?: string };

export type BusinessContext = TemplateContext & { id: string; preferences: NotificationPreferences };

@Injectable()
export class TransactionalEmailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TransactionalEmailService.name);

  private drainInterval: ReturnType<typeof setInterval> | null = null;

  /**
   * The bound a keyed send waits on a live dedupe claim (SEC-D17b-1). An
   * instance field so the real-DB suite can shorten it to exercise the bound.
   */
  private dedupeClaimWaitMs = DEDUPE_CLAIM_WAIT_MS;

  private static readonly OUTBOX_AGGREGATE_TYPE = 'transactional_email';

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GMAIL_PORT) private readonly gmail: GmailPort,
    @Optional() @Inject(DurableOutboxService) private readonly outbox?: DurableOutboxService,
  ) {
    this.outbox?.registerHandler(TransactionalEmailService.OUTBOX_AGGREGATE_TYPE, async (envelope) => {
      const params = envelope.payload as TransactionalSendParams | null;
      if (!params?.businessId || !params?.type) return;
      const result = await this.send(params);
      if (result.status === 'FAILED') {
        throw new Error(`Transactional email outbox delivery failed (${params.type})`);
      }
    });
  }

  private _deliveryDelegate?: TransactionalEmailDeliveryDelegate;
  private get deliveryDelegate(): TransactionalEmailDeliveryDelegate {
    return (this._deliveryDelegate ??= new TransactionalEmailDeliveryDelegate(this as unknown as TransactionalEmailDeliveryHost));
  }

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('Scheduler disabled (DISABLE_SCHEDULERS, KF_DISABLE_SCHEDULERS or NODE_ENV=test)');
      return;
    }
    this.drainInterval = setInterval(() => {
      this.drainQueue().catch((e) =>
        this.logger.error(`Queue drain failed: ${redactForLog(String((e as Error)?.message ?? e))}`),
      );
    }, QUEUE_DRAIN_INTERVAL_MS);
    this.logger.log('Notification queue drain scheduler started (5min interval)');
  }

  /**
   * Wave 4C (D06): Persists a transactional email intent into PostgreSQL DurableOutboxService
   * BEFORE provider execution so process crashes or transient Gmail outages replay cleanly.
   */
  async sendDurable(params: TransactionalSendParams): Promise<TransactionalSendResult> {
    const outboxClient = this.prisma.client as unknown as { idempotencyKey?: unknown };
    if (this.outbox && outboxClient?.idempotencyKey) {
      await this.outbox.enqueueSideEffect({
        id: `email-${params.type}-${randomUUID()}`,
        businessId: params.businessId,
        aggregateType: TransactionalEmailService.OUTBOX_AGGREGATE_TYPE,
        aggregateId: params.contactId ?? params.type,
        eventType: `email.${params.type}`,
        maxAttempts: 3,
        payload: params,
      });
      const summary = await this.outbox.relayDue(1);
      if (summary.delivered >= 1) {
        return { status: 'SENT' };
      }
      if (summary.retried >= 1) {
        return { status: 'QUEUED' };
      }
      return { status: 'FAILED' };
    }
    return this.send(params);
  }

  onModuleDestroy() {
    if (this.drainInterval) {
      clearInterval(this.drainInterval);
      this.drainInterval = null;
    }
  }

  private async getBusinessContext(businessId: string): Promise<TemplateContext & { id: string; preferences: NotificationPreferences } | null> {
    return this.deliveryDelegate.getBusinessContext(businessId);
  }

  private isEnabled(preferences: NotificationPreferences, type: NotificationType): boolean {
    return preferences[type] !== false;
  }

  /**
   * Inject a `referUrl` deep-link into the template data for the first
   * booking-confirmed / order-confirmed email a customer receives from a
   * given business. Returns true when the CTA was attached so the caller
   * can persist an idempotency marker after the send succeeds.
   *
   * Idempotency is enforced by looking for a previous `referral_invite`
   * row in `customer_notification_logs` keyed by businessId + recipient
   * email (lowercased) — any subsequent purchases will skip the CTA.
   */
  private async maybeAttachReferralInvite(
    businessId: string,
    recipientEmail: string,
    templateData: Record<string, unknown>,
    contactId?: string,
  ): Promise<boolean> {
    return this.deliveryDelegate.maybeAttachReferralInvite(businessId, recipientEmail, templateData, contactId);
  }

  private async logNotification(params: {
    businessId: string;
    contactId?: string;
    type: NotificationType;
    recipientEmail: string;
    recipientName?: string;
    subject: string;
    status: 'SENT' | 'FAILED' | 'QUEUED';
    messageId?: string;
    error?: string;
    templateData?: Record<string, unknown>;
  }) {
    try {
      await this.prisma.client.customerNotificationLog.create({
        data: {
          businessId: params.businessId,
          contactId: params.contactId ?? null,
          type: params.type,
          recipientEmail: params.recipientEmail,
          recipientName: params.recipientName ?? null,
          subject: params.subject,
          status: params.status,
          messageId: params.messageId ?? null,
          error: params.error ?? null,
          templateData: params.templateData ?? undefined,
          sentAt: params.status === 'SENT' ? new Date() : null,
        },
      });
    } catch (err: unknown) {
      // SEC-C2-1: the error class only; a Prisma validation error quotes the row.
      this.logger.error(
        `Failed to log notification (${params.status} ${params.type} to ${recipientForLog(params.contactId)}): ${errorClassForLog(err)}`,
      );
    }
  }

  async send(params: TransactionalSendParams): Promise<TransactionalSendResult> {
    const ctx = await this.getBusinessContext(params.businessId);
    if (!ctx) {
      this.logger.warn(`Business not found: ${params.businessId}`);
      return { status: 'FAILED' };
    }

    if (!this.isEnabled(ctx.preferences, params.type)) {
      this.logger.debug(`Notification type ${params.type} disabled for business ${params.businessId}`);
      return { status: 'FAILED' };
    }

    // "Do not contact" and deleted-contact suppression (R53, D-25) are enforced
    // HERE, once, rather than by each caller.
    //
    // Scoped to the tenant on purpose: a contactId or email from another
    // business must not silently resolve. If the id does not belong here,
    // is soft-deleted/forget-pending, or is marked do-not-contact, refuse
    // rather than send blind.
    if (params.contactId) {
      const contact = await this.prisma.client.contact.findFirst({
        where: { id: params.contactId, businessId: params.businessId, deletedAt: null },
        select: { doNotContact: true, deletedAt: true },
      });

      if (!contact) {
        if (typeof this.prisma.client.$queryRaw === 'function') {
          const deletedRows = await this.prisma.client.$queryRaw<Array<{ id: string }>>`
            SELECT id
              FROM contacts
             WHERE id = ${params.contactId}
               AND business_id = ${params.businessId}
               AND deleted_at IS NOT NULL
             LIMIT 1`;
          if (deletedRows.length > 0) {
            this.logger.warn(`[notify] refusing ${params.type}: contact ${params.contactId} is deleted`);
            return { status: 'FAILED' };
          }
        }
        this.logger.warn(
          `[notify] refusing ${params.type}: contact ${params.contactId} is not in business ${params.businessId}`,
        );
        return { status: 'FAILED' };
      }

      if (contact.deletedAt) {
        this.logger.warn(`[notify] refusing ${params.type}: contact ${params.contactId} is deleted`);
        return { status: 'FAILED' };
      }

      if (contact.doNotContact) {
        this.logger.warn(`[notify] refusing ${params.type}: contact ${params.contactId} is marked do-not-contact`);
        return { status: 'FAILED' };
      }
    } else if (
      params.recipientEmail &&
      !OWNER_NOTIFICATION_TYPES.has(params.type) &&
      typeof this.prisma.client.$queryRaw === 'function'
    ) {
      const normalizedEmail = params.recipientEmail.trim().toLowerCase();
      if (normalizedEmail) {
        const matches = await this.prisma.client.$queryRaw<
          Array<{ id: string; doNotContact: boolean | null; deletedAt: Date | null }>
        >`
          SELECT id, do_not_contact AS "doNotContact", deleted_at AS "deletedAt"
            FROM contacts
           WHERE business_id = ${params.businessId}
             AND (email_normalized = ${normalizedEmail} OR lower(email) = ${normalizedEmail})`;
        if (matches.length > 0) {
          const liveMatches = matches.filter((m) => m.deletedAt === null);
          if (liveMatches.length === 0) {
            this.logger.warn(`[notify] refusing ${params.type}: contact ${matches[0].id} is deleted`);
            return { status: 'FAILED' };
          }
          const dncMatch = liveMatches.find((m) => m.doNotContact);
          if (dncMatch) {
            this.logger.warn(`[notify] refusing ${params.type}: contact ${dncMatch.id} is marked do-not-contact`);
            return { status: 'FAILED' };
          }
        }
      }
    }

    if (!params.dedupeKey) return this.deliver(params, ctx);
    const dedupeKey = params.dedupeKey;

    const sent = await this.dedupedSend(params.businessId, dedupeKey);
    if (sent) {
      this.logger.debug(
        `Skipping duplicate ${params.type} for ${recipientForLog(params.contactId)} (dedupeKey=${redactForLog(dedupeKey)})`,
      );
      return sent;
    }

    // W3-D17b-REVIEW-SOLICIT-DEDUPE: the read above is check-then-act; two
    // concurrent sends with one key both passed it and both reached the
    // provider. The claim makes the dedupe atomic: only one send holds the key
    // until its outcome row is written.
    let claimId = await this.claimDedupeKey(params.businessId, dedupeKey);
    if (!claimId) {
      // W3-D17b repair (SEC-D17b-1, CR-D17b-2): a concurrent send holds the
      // key. Nothing is queued for this call, so it must not answer QUEUED
      // (callers such as KEY's invoice_sent tool read QUEUED as "will be
      // delivered"): it waits, bounded, for the holder's outcome.
      const waited = await this.awaitDedupeHolder(params, dedupeKey);
      if ('result' in waited) return waited.result;
      claimId = waited.claimId;
    }
    try {
      // Read again under the claim: a holder that wrote its row and gave the
      // key back between the read above and this claim is seen here.
      const settled = await this.dedupedSend(params.businessId, dedupeKey);
      if (settled) {
        this.logger.debug(
          `Skipping duplicate ${params.type} for ${recipientForLog(params.contactId)} (dedupeKey=${redactForLog(dedupeKey)})`,
        );
        return settled;
      }
      return await this.deliver(params, ctx);
    } finally {
      await this.releaseDedupeClaim(params.businessId, claimId);
    }
  }

  /** The send already made under a dedupe key (SENT, QUEUED or DRAINED), as a result; null when there is none. */
  private async dedupedSend(businessId: string, dedupeKey: string): Promise<TransactionalSendResult | null> {
    const existing = await this.prisma.client.customerNotificationLog.findFirst({
      where: {
        businessId,
        messageId: dedupeKey,
        status: { in: ['SENT', 'QUEUED', 'DRAINED'] },
      },
      select: { id: true, status: true, messageId: true },
    });
    return existing ? { status: existing.status as 'SENT' | 'QUEUED', messageId: existing.messageId ?? undefined } : null;
  }

  /**
   * W3-D17b-REVIEW-SOLICIT-DEDUPE: insert-first claim of a dedupe key. Returns
   * the claim row's id, or null when another send holds the key (the unique
   * index refused the insert). A holder older than DEDUPE_CLAIM_STALE_MS is
   * taken over once, by deleting exactly the version read, so of two senders
   * that find the same dead claim one at most proceeds.
   */
  private async claimDedupeKey(businessId: string, dedupeKey: string): Promise<string | null> {
    const idempotencyKey = `${DEDUPE_CLAIM_PREFIX}${dedupeKey}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const claim = await this.prisma.client.idempotencyKey.create({
          data: { businessId, idempotencyKey, status: 'claimed', response: { kind: 'transactional_email_dedupe' } },
          select: { id: true },
        });
        return claim.id;
      } catch (err: unknown) {
        if ((err as { code?: string })?.code !== 'P2002') throw err;
      }
      if (attempt > 0) return null;
      const holder = await this.prisma.client.idempotencyKey.findUnique({
        where: { businessId_idempotencyKey: { businessId, idempotencyKey } },
        select: { id: true, updatedAt: true },
      });
      if (holder) {
        if (Date.now() - holder.updatedAt.getTime() < DEDUPE_CLAIM_STALE_MS) return null;
        const { count } = await this.prisma.client.idempotencyKey.deleteMany({
          where: { id: holder.id, businessId, idempotencyKey, updatedAt: holder.updatedAt },
        });
        if (count !== 1) return null;
        this.logger.warn(`Took over a stale dedupe claim in business ${businessId} (dedupeKey=${redactForLog(dedupeKey)})`);
      }
      // The holder is gone (given back, or taken over just now): claim again once.
    }
    return null;
  }

  /**
   * W3-D17b-REVIEW-SOLICIT-DEDUPE repair (SEC-D17b-1, CR-D17b-2): a keyed send
   * that met a live claim waits for the holder's outcome, re-reading every
   * DEDUPE_CLAIM_POLL_MS up to dedupeClaimWaitMs. The holder's SENT, QUEUED or
   * DRAINED row is the answer (the send was made, or is queued for the drain).
   * When the holder gave the key back with no such row (its send FAILED), this
   * send claims the key and goes itself, as it would have on its own. A claim
   * still held at the bound answers FAILED: this call sent nothing and cannot
   * vouch for the holder, so callers keep treating it as not sent.
   */
  private async awaitDedupeHolder(
    params: TransactionalSendParams,
    dedupeKey: string,
  ): Promise<{ result: TransactionalSendResult } | { claimId: string }> {
    const { businessId } = params;
    const idempotencyKey = `${DEDUPE_CLAIM_PREFIX}${dedupeKey}`;
    const deadline = Date.now() + this.dedupeClaimWaitMs;
    for (;;) {
      const settled = await this.dedupedSend(businessId, dedupeKey);
      if (settled) {
        this.logger.debug(
          `Skipping duplicate ${params.type} for ${recipientForLog(params.contactId)} (dedupeKey=${redactForLog(dedupeKey)}): answered from the concurrent send's row`,
        );
        return { result: settled };
      }
      const held = await this.prisma.client.idempotencyKey.findUnique({
        where: { businessId_idempotencyKey: { businessId, idempotencyKey } },
        select: { id: true },
      });
      if (!held) {
        const claimId = await this.claimDedupeKey(businessId, dedupeKey);
        if (claimId) return { claimId };
      }
      if (Date.now() >= deadline) break;
      await new Promise((r) => setTimeout(r, DEDUPE_CLAIM_POLL_MS));
    }
    this.logger.warn(
      `${params.type} for ${recipientForLog(params.contactId)} not sent: a concurrent send still holds its dedupe key after ${this.dedupeClaimWaitMs} ms (dedupeKey=${redactForLog(dedupeKey)})`,
    );
    return { result: { status: 'FAILED' } };
  }

  /** Gives a dedupe claim back, fenced to this claim's own row. A failed release leaves a claim that goes stale. */
  private async releaseDedupeClaim(businessId: string, claimId: string): Promise<void> {
    try {
      await this.prisma.client.idempotencyKey.deleteMany({ where: { id: claimId, businessId } });
    } catch (err: unknown) {
      this.logger.warn(`Dedupe claim ${claimId} in business ${businessId} not given back: ${errorClassForLog(err)}`);
    }
  }

  /** The send itself, once it may go (business found, type enabled, contact may be contacted, not a duplicate). */
  private async deliver(params: TransactionalSendParams, ctx: BusinessContext): Promise<TransactionalSendResult> {
    return this.deliveryDelegate.deliver(params, ctx);
  }

  async getPreferences(businessId: string): Promise<NotificationPreferences> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { notificationPreferences: true },
    });
    const prefs = (business?.notificationPreferences as NotificationPreferences) ?? {};
    return { ...DEFAULT_PREFERENCES, ...prefs };
  }

  async updatePreferences(businessId: string, prefs: Partial<NotificationPreferences>): Promise<NotificationPreferences> {
    const current = await this.getPreferences(businessId);
    const sanitized: Partial<NotificationPreferences> = {};
    if (prefs && typeof prefs === 'object') {
      for (const key of Object.keys(DEFAULT_PREFERENCES) as Array<keyof NotificationPreferences>) {
        if (Object.prototype.hasOwnProperty.call(prefs, key) && typeof prefs[key] === 'boolean') {
          sanitized[key] = prefs[key];
        }
      }
    }
    const updated = { ...current, ...sanitized };
    await this.prisma.client.business.update({
      where: { id: businessId },
      data: { notificationPreferences: updated },
    });
    return updated;
  }

  async getNotificationLog(businessId: string, opts?: { limit?: number; type?: string }) {
    const rawLimit = opts?.limit;
    const take =
      typeof rawLimit === 'number' && Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.floor(rawLimit), 200)
        : 50;
    return this.prisma.client.customerNotificationLog.findMany({
      where: {
        businessId,
        ...(opts?.type ? { type: opts.type } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  async drainQueue(): Promise<number> {
    const cutoff = new Date(Date.now() - QUEUE_MAX_AGE_HOURS * 60 * 60 * 1000);

    const queued = await this.prisma.client.customerNotificationLog.findMany({
      where: {
        status: 'QUEUED',
        createdAt: { gte: cutoff },
        templateData: { not: Prisma.DbNull },
      },
      orderBy: { createdAt: 'asc' },
      take: QUEUE_DRAIN_BATCH_SIZE,
    });

    if (queued.length === 0) return 0;

    let sent = 0;
    for (const entry of queued) {
      const gmailStatus = await this.gmail.getGmailStatus(entry.businessId);
      if (!gmailStatus.connected) continue;

      const notifType = entry.type as NotificationType;
      const data = entry.templateData as Record<string, unknown>;
      if (!data) continue;

      try {
        const result = await this.send({
          businessId: entry.businessId,
          type: notifType,
          recipientEmail: entry.recipientEmail,
          recipientName: entry.recipientName ?? 'Customer',
          contactId: entry.contactId ?? undefined,
          templateData: data,
        });

        if (result.status === 'SENT') {
          await this.prisma.client.customerNotificationLog.update({
            where: { id: entry.id },
            data: { status: 'DRAINED', sentAt: new Date() },
          });
          sent++;
        }
      } catch (err: unknown) {
        this.logger.error(`Queue drain failed for entry ${entry.id}: ${redactForLog(String((err as Error)?.message ?? err))}`);
      }
    }

    await this.prisma.client.customerNotificationLog.updateMany({
      where: {
        status: 'QUEUED',
        createdAt: { lt: cutoff },
      },
      data: { status: 'EXPIRED', error: 'Queued notification expired after 48 hours' },
    });

    if (sent > 0) {
      this.logger.log(`Queue drain: sent ${sent}/${queued.length} queued notifications`);
    }
    return sent;
  }
}
