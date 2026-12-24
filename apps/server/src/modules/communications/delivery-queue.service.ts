import { resolveSystemEmailFrom } from '../notifications/system-email.service';
import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { decryptNestedRecord } from '@keyflow/db';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { ModuleLevelActor } from '../../core/auth/member-module-level';
import { channelSendRefusal, RECEIVER_MAY_NOT_OPEN } from '../../core/communications/channel-audience';
import { AdapterRegistryService } from './adapters/adapter-registry.service';
import { safeInterval } from '../../core/scheduling/safe-interval';
import { ChannelAdapter, PublishPayload, PublishResponse } from './adapters/channel-adapter.interface';
import { ResendEffectSnapshot } from './adapters/resend-effect';
import { schedulersDisabled } from '../../core/config/env';
import { DeliveryQueueResendDelegate, type DeliveryQueueResendHost } from './delegates/delivery-queue-resend.delegate';
import { DeliveryQueueSchedulingDelegate, type DeliveryQueueSchedulingHost } from './delegates/delivery-queue-scheduling.delegate';

const POLL_INTERVAL_MS = 30_000;

export const MAX_BATCH_SIZE = 20;

export const BACKOFF_BASE_MS = 60_000;

export const DEFAULT_TIMEZONE = 'America/Port_of_Spain';

export const RESEND_IDEMPOTENCY_WINDOW_MS = 24 * 60 * 60 * 1000;

export const RESEND_ATTEMPT_LEASE_MS = 10 * 60 * 1000;

const EMAIL_ACCOUNT_NOT_CONNECTED_MESSAGE =
  "Not sent: business email goes out only from the business's own Gmail account, and none is connected (or its access has expired). Connect Gmail in Settings > Connections, then retry.";

export const PLATFORM_SEND_UNRESOLVED_MESSAGE =
  'An earlier send of this email through the platform sender has an unknown outcome. Business email is no longer sent that way (D-82), and sending it again through Gmail could deliver it twice: reconcile it first.';

type DeliveryVariantRuntime = {
  id?: string;
  platform: string;
  textBody?: string | null;
  htmlBody?: string | null;
  mediaUrls?: string[];
  variantMeta?: unknown;
};

type DeliveryContentRuntime = {
  id?: string;
  subject?: string | null;
  body?: string | null;
  contentType?: string;
  contentMeta?: unknown;
  variants?: DeliveryVariantRuntime[];
};

export type ResendDeliveryRuntime = {
  id: string;
  businessId: string;
  contentId: string;
  destinationId: string;
  contactId?: string | null;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  status?: string;
  retryCount?: number;
  maxRetries: number;
  resultSnapshot?: unknown;
  effectSnapshot?: unknown;
  effectFingerprint?: string | null;
  providerIdempotencyKey?: string | null;
  attemptSequence?: number;
  currentAttemptId?: string | null;
  attemptStartedAt?: Date | string | null;
  attemptLeaseExpiresAt?: Date | string | null;
  providerOutcome?: string | null;
  providerFirstAttemptAt?: Date | string | null;
  consequenceState?: string | null;
  destination: {
    id?: string;
    platform: string;
    platformId?: string | null;
    destinationMeta?: unknown;
    connection?: {
      id: string;
      provider?: string;
      token?: string | null;
      healthState?: string | null;
      accountEmail?: string | null;
      /** SWEEP-P0-FOLLOWUP repair (SEC-FU-2): its recorded binder (providerMeta.boundBy), held again at send. */
      providerMeta?: unknown;
    } | null;
  };
  content?: DeliveryContentRuntime | null;
  variant?: DeliveryVariantRuntime | null;
};

/**
 * FU-DELIVERY-TOKEN-DECRYPT (V1-71): a delivery with its sending account's stored secrets decrypted.
 *
 * The account (ChannelConnection) is read as a NESTED include of the delivery (destination -> connection), and the
 * Prisma token-encryption extension decrypts only the top-level rows of a query on an encrypted model, so the
 * nested token is the stored 'enc:v1:...' value. The Gmail and WhatsApp adapters put connection.token in the
 * Authorization header: every queued send went out with the ciphertext as its bearer and the provider refused it.
 * decryptNestedRecord is the extension's own decrypt step (same columns, same key as a top-level read). The plaintext
 * stays on the in-memory delivery handed to the adapter or to the retry decision: it is never returned, logged or
 * written (the delivery rows and events record the provider's answer, not the connection).
 *
 * A stored value that does not decrypt (saved under another key, or damaged) is no usable credential: the account
 * reads as having none, so its delivery fails visibly (EMAIL_ACCOUNT_NOT_CONNECTED for Gmail, MISSING_CREDENTIALS for
 * WhatsApp) and the rest of the batch is still sent. Throwing here would leave the claimed delivery in Sending and
 * abort the tick (DTD-07); sending the ciphertext is what this fixes.
 */
const decryptLogger = new Logger('DeliveryQueueService');

export function withDecryptedConnection<T extends { destination?: { connection?: unknown } | null }>(delivery: T): T {
  const destination = delivery.destination;
  if (!destination?.connection) return delivery;
  let connection: unknown;
  try {
    connection = decryptNestedRecord('ChannelConnection', destination.connection);
  } catch {
    const id = (destination.connection as { id?: unknown }).id;
    decryptLogger.warn(`Sending account ${String(id)}: its stored token cannot be decrypted; the account is treated as not connected`);
    connection = { ...(destination.connection as Record<string, unknown>), token: null, refreshToken: null };
  }
  return { ...delivery, destination: { ...destination, connection } };
}

export function resolveScheduledAtUtc(scheduledAt: string, timezone?: string): Date {
  const tz = timezone || DEFAULT_TIMEZONE;
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
    }).format(new Date());
    void formatted;

    const localDate = new Date(scheduledAt);
    if (isNaN(localDate.getTime())) throw new Error('Invalid date');

    const inputStr = scheduledAt.includes('T') ? scheduledAt : `${scheduledAt}T00:00:00`;
    const hasOffset = /[+-]\d{2}:\d{2}$|Z$/.test(inputStr);
    if (hasOffset) {
      return new Date(inputStr);
    }

    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
    }).formatToParts(new Date());
    const nowInTz: Record<string, string> = {};
    for (const p of parts) nowInTz[p.type] = p.value;

    const nowUtc = new Date();
    const nowTzDate = new Date(`${nowInTz.year}-${nowInTz.month}-${nowInTz.day}T${nowInTz.hour}:${nowInTz.minute}:${nowInTz.second}Z`);
    const offsetMs = nowUtc.getTime() - nowTzDate.getTime();

    const naiveMs = new Date(inputStr + 'Z').getTime();
    return new Date(naiveMs + offsetMs);
  } catch {
    return new Date(scheduledAt);
  }
}

@Injectable()
export class DeliveryQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeliveryQueueService.name);

  private pollInterval: ReturnType<typeof setInterval> | null = null;

  private processing = false;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AdapterRegistryService) private readonly adapters: AdapterRegistryService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  private _resendDelegate?: DeliveryQueueResendDelegate;
  private get resendDelegate(): DeliveryQueueResendDelegate {
    return (this._resendDelegate ??= new DeliveryQueueResendDelegate(this as unknown as DeliveryQueueResendHost));
  }

  private _schedulingDelegate?: DeliveryQueueSchedulingDelegate;
  private get schedulingDelegate(): DeliveryQueueSchedulingDelegate {
    return (this._schedulingDelegate ??= new DeliveryQueueSchedulingDelegate(this as unknown as DeliveryQueueSchedulingHost));
  }

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('Scheduler disabled (DISABLE_SCHEDULERS, KF_DISABLE_SCHEDULERS or NODE_ENV=test)');
      return;
    }
    this.pollInterval = safeInterval('DeliveryQueueService', POLL_INTERVAL_MS, () => this.tick(), this.logger);
    this.logger.log('Delivery queue scheduler started (30s interval)');
  }

  onModuleDestroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  private async tick() {
    if (this.processing) return;
    this.processing = true;
    try {
      await this.processStaleResendAttempts();
      await this.processConsequenceRepairs();
      await this.processScheduledDeliveries();
      await this.processRetryDeliveries();
    } catch (err: any) {
      this.logger.error(`Delivery queue tick failed: ${(err as Error).message}`);
    } finally {
      this.processing = false;
    }
  }

  private async claimDeliveries(where: any): Promise<any[]> {
    const candidates = await this.prisma.client.outboundDelivery.findMany({
      where,
      select: { id: true, status: true },
      take: MAX_BATCH_SIZE,
      orderBy: { scheduledAt: 'asc' },
    });

    const claimed: any[] = [];
    for (const c of candidates) {
      const result = await this.prisma.client.outboundDelivery.updateMany({
        where: { id: c.id, status: c.status },
        data: { status: 'Sending' },
      });
      if (result.count > 0) {
        const full = await this.prisma.client.outboundDelivery.findUnique({
          where: { id: c.id },
          include: {
            destination: { include: { connection: true } },
            content: { include: { variants: true } },
            variant: true,
          },
        });
        // V1-71: the sending account is a nested read: decrypt its token before an adapter sends with it.
        if (full) claimed.push(withDecryptedConnection(full));
      }
    }
    return claimed;
  }

  private async processScheduledDeliveries() {
    const claimed = await this.claimDeliveries({
      status: { in: ['Queued', 'Scheduled'] },
      scheduledAt: { lte: new Date() },
    });

    for (const delivery of claimed) {
      await this.executeDelivery(delivery);
    }
  }

  private async processRetryDeliveries() {
    const claimed = await this.claimDeliveries({
      status: 'RetryPending',
      nextRetryAt: { lte: new Date() },
    });

    for (const delivery of claimed) {
      await this.executeDelivery(delivery);
    }
  }

  private async executeDelivery(delivery: ResendDeliveryRuntime) {
    const { destination, content, variant } = delivery;
    if (!destination?.connection) {
      await this.failDelivery(delivery.id, delivery.contentId, delivery.businessId, 'NO_CONNECTION', 'Destination has no active connection', 'Sending');
      return;
    }

    // Email picks its adapter from the CONNECTION, not just the platform: Gmail
    // when there is a usable token. D-82: business email never relays through
    // the platform sender, so with no usable Gmail there is no adapter and the
    // delivery fails visibly (EMAIL_ACCOUNT_NOT_CONNECTED).
    const isEmailPlatform = destination.platform === 'EMAIL' || destination.platform === 'GOOGLE';
    const adapter = isEmailPlatform
      ? this.adapters.resolveEmailFor(destination.connection)
      : this.adapters.resolveByPlatform(destination.platform);

    // A delivery bound to a platform send before D-82 is not sent through
    // anything else while that send's outcome is unproven: it may have landed.
    if (isEmailPlatform && adapter?.provider !== 'RESEND' && this.isBoundToPlatformSend(delivery)) {
      if (delivery.providerOutcome === 'SUCCEEDED_CONFIRMED') {
        await this.tryRepairResendConsequences(delivery);
        return;
      }
      if (delivery.providerOutcome === 'OUTCOME_UNKNOWN' || delivery.providerOutcome === 'ATTEMPT_IN_FLIGHT') {
        await this.blockUnresolvedPlatformSend(delivery);
        return;
      }
    }

    if (!adapter) {
      if (isEmailPlatform) {
        await this.failDelivery(delivery.id, delivery.contentId, delivery.businessId, 'EMAIL_ACCOUNT_NOT_CONNECTED', EMAIL_ACCOUNT_NOT_CONNECTED_MESSAGE, 'Sending');
        return;
      }
      await this.failDelivery(delivery.id, delivery.contentId, delivery.businessId, 'NO_ADAPTER', `No adapter for platform: ${destination.platform}`, 'Sending');
      return;
    }

    // SWEEP-P0-FOLLOWUP repair (review SEC-FU-2): the receiver rule holds when the delivery is sent, not only when it
    // was queued: the account sends as it is bound now (a PATCH rebind after a send was scheduled, or before a failed
    // delivery is retried, used to send the contact to the new binder's account although that binder may not open it).
    const receiverRefusal = await channelSendRefusal(this.prisma, delivery.businessId, destination.connection, delivery.contactId);
    if (receiverRefusal) {
      await this.failDelivery(delivery.id, delivery.contentId, delivery.businessId, RECEIVER_MAY_NOT_OPEN, receiverRefusal, 'Sending');
      return;
    }

    const effectiveVariant = variant || content?.variants?.find(v => v.platform === destination.platform) || content?.variants?.find(v => v.platform === 'DEFAULT');

    const destMeta = destination.destinationMeta as Record<string, unknown> | null;
    const contentMeta = content?.contentMeta as Record<string, unknown> | null;
    const variantMeta = effectiveVariant?.variantMeta as Record<string, unknown> | null;

    const recipientEmail =
      delivery.recipientEmail ??
      (variantMeta?.recipientEmail as string) ??
      (contentMeta?.recipientEmail as string) ??
      (destMeta?.recipientEmail as string) ??
      undefined;

    const recipientPhone =
      delivery.recipientPhone ??
      (variantMeta?.recipientPhone as string) ??
      undefined;

    const mergedMeta: Record<string, unknown> = { ...(variantMeta ?? {}) };
    if (recipientPhone) mergedMeta.recipientPhone = recipientPhone;
    if (delivery.contactId) mergedMeta.contactId = delivery.contactId;

    const variantSubject = variantMeta?.subject as string | undefined;
    const previewText = variantMeta?.previewText as string | undefined;
    const senderName = variantMeta?.senderName as string | undefined;

    const effectiveSubject = variantSubject || content?.subject;

    if (previewText) mergedMeta.previewText = previewText;
    if (senderName) mergedMeta.senderName = senderName;

    const trackingSecret = process.env.TRACKING_HMAC_SECRET;
    if (trackingSecret && content?.contentType === 'campaign_email') {
      const { createHmac } = await import('crypto');
      const token = createHmac('sha256', trackingSecret).update(delivery.id).digest('hex').slice(0, 16);
      mergedMeta.deliveryId = delivery.id;
      mergedMeta.trackingToken = token;
    }

    const payload = {
      textBody: effectiveVariant?.textBody ?? content?.body ?? '',
      htmlBody: effectiveVariant?.htmlBody ?? undefined,
      mediaUrls: effectiveVariant?.mediaUrls ?? [],
      subject: effectiveSubject ?? undefined,
      recipientEmail,
      meta: Object.keys(mergedMeta).length > 0 ? mergedMeta : undefined,
    };

    if (adapter.provider === 'RESEND') {
      await this.executeResendDelivery(delivery, adapter, payload);
      return;
    }

    const retryCount = delivery.retryCount ?? 0;

    try {
      const result = await adapter.publish(destination.connection, destination, payload);
      const attemptNumber = retryCount + 1;
      const resultSnapshot = result.raw ?? undefined;

      if (result.success) {
        await this.prisma.client.outboundDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'Published',
            sentAt: new Date(),
            externalPostId: result.externalPostId,
            externalUrl: result.externalUrl,
            resultSnapshot,
            errorCode: null,
            errorMessage: null,
          },
        });

        await this.recordEvent(delivery.id, 'success', 'Sending', 'Published', attemptNumber, undefined, undefined, resultSnapshot);

        this.events.emit('content.published', { deliveryId: delivery.id, contentId: delivery.contentId, businessId: delivery.businessId, destinationId: delivery.destinationId });
        this.events.emit('delivery.completed', { deliveryId: delivery.id, contentId: delivery.contentId, businessId: delivery.businessId });

        if (delivery.contactId && delivery.recipientEmail) {
          await this.updateCampaignContactStatus(delivery.contentId, delivery.contactId, 'SENT');
        }

        await this.updateContentStatus(delivery.contentId);
      } else {
        const isTransient = result.isTransient ?? false;
        const newRetryCount = retryCount + 1;
        const errorSnapshot = { errorCode: result.errorCode, errorMessage: result.errorMessage, raw: resultSnapshot };

        if (isTransient && newRetryCount < delivery.maxRetries) {
          const backoffMs = BACKOFF_BASE_MS * Math.pow(2, retryCount);
          const nextRetryAt = new Date(Date.now() + backoffMs);

          await this.prisma.client.outboundDelivery.update({
            where: { id: delivery.id },
            data: {
              status: 'RetryPending',
              retryCount: newRetryCount,
              nextRetryAt,
              errorCode: result.errorCode,
              errorMessage: result.errorMessage,
            },
          });

          await this.recordEvent(delivery.id, 'retry_scheduled', 'Sending', 'RetryPending', attemptNumber, result.errorCode, result.errorMessage, errorSnapshot);
        } else {
          await this.prisma.client.outboundDelivery.update({
            where: { id: delivery.id },
            data: {
              status: 'Failed',
              retryCount: newRetryCount,
              errorCode: result.errorCode,
              errorMessage: result.errorMessage,
              resultSnapshot,
            },
          });

          await this.recordEvent(delivery.id, 'failure', 'Sending', 'Failed', attemptNumber, result.errorCode, result.errorMessage, errorSnapshot);

          if (delivery.contactId) {
            await this.updateCampaignContactStatus(delivery.contentId, delivery.contactId, 'BOUNCED');
          }

          this.events.emit('content.failed', { deliveryId: delivery.id, contentId: delivery.contentId, businessId: delivery.businessId, errorCode: result.errorCode });
          this.events.emit('delivery.failed', { deliveryId: delivery.id, contentId: delivery.contentId, businessId: delivery.businessId });

          await this.updateContentStatus(delivery.contentId);
        }
      }
    } catch (err: any) {
      const normalized = adapter.normalizeError(err);
      const newRetryCount = retryCount + 1;
      const errorSnapshot = { errorCode: normalized.code, errorMessage: normalized.message };

      if (normalized.isTransient && newRetryCount < delivery.maxRetries) {
        const backoffMs = BACKOFF_BASE_MS * Math.pow(2, retryCount);
        await this.prisma.client.outboundDelivery.update({
          where: { id: delivery.id },
          data: { status: 'RetryPending', retryCount: newRetryCount, nextRetryAt: new Date(Date.now() + backoffMs), errorCode: normalized.code, errorMessage: normalized.message },
        });
        await this.recordEvent(delivery.id, 'retry_scheduled', 'Sending', 'RetryPending', newRetryCount, normalized.code, normalized.message, errorSnapshot);
      } else {
        await this.prisma.client.outboundDelivery.update({
          where: { id: delivery.id },
          data: { status: 'Failed', retryCount: newRetryCount, errorCode: normalized.code, errorMessage: normalized.message },
        });
        await this.recordEvent(delivery.id, 'failure', 'Sending', 'Failed', newRetryCount, normalized.code, normalized.message, errorSnapshot);

        this.events.emit('content.failed', { deliveryId: delivery.id, contentId: delivery.contentId, businessId: delivery.businessId, errorCode: normalized.code });
        this.events.emit('delivery.failed', { deliveryId: delivery.id, contentId: delivery.contentId, businessId: delivery.businessId });

        await this.updateContentStatus(delivery.contentId);
      }
    }
  }

  private isResendReplayWindowOpen(firstAttemptAt: Date | string | null | undefined, now = new Date()): boolean {
    return this.resendDelegate.isResendReplayWindowOpen(firstAttemptAt, now);
  }

  private async bindResendEffect(delivery: ResendDeliveryRuntime, payload: PublishPayload): Promise<{
    snapshot: ResendEffectSnapshot;
    fingerprint: string;
    idempotencyKey: string;
    delivery: ResendDeliveryRuntime;
  }> {
    return this.resendDelegate.bindResendEffect(delivery, payload);
  }

  private async allocateResendAttempt(delivery: ResendDeliveryRuntime): Promise<{
    attemptId: string;
    attemptNumber: number;
    providerFirstAttemptAt: Date;
  }> {
    return this.resendDelegate.allocateResendAttempt(delivery);
  }

  private async executeResendDelivery(
    delivery: ResendDeliveryRuntime,
    adapter: ChannelAdapter,
    payload: PublishPayload,
  ): Promise<void> {
    if (delivery.providerOutcome === 'SUCCEEDED_CONFIRMED') {
      await this.tryRepairResendConsequences(delivery);
      return;
    }

    if (
      delivery.providerOutcome === 'OUTCOME_UNKNOWN' &&
      !this.isResendReplayWindowOpen(delivery.providerFirstAttemptAt)
    ) {
      await this.blockUnsafeUnknownReplay(delivery);
      return;
    }

    let binding: {
      snapshot: ResendEffectSnapshot;
      fingerprint: string;
      idempotencyKey: string;
      delivery: ResendDeliveryRuntime;
    };
    try {
      binding = await this.bindResendEffect(delivery, payload);
      delivery = binding.delivery;
    } catch (err) {
      const code = err instanceof Error ? err.message : 'EFFECT_BINDING_FAILED';
      if (
        code === 'LEGACY_RESEND_OUTCOME_AMBIGUOUS' ||
        code === 'PARTIAL_EFFECT_BINDING' ||
        code === 'EFFECT_SNAPSHOT_MISMATCH'
      ) {
        await this.markResendBindingAmbiguous(delivery, code);
      } else {
        await this.markResendConfirmedFailure(
          delivery,
          undefined,
          undefined,
          code,
          code === 'ESP_NOT_CONFIGURED'
            ? 'System email sender is not configured.'
            : 'Resend effect could not be safely bound.',
          false,
        );
      }
      return;
    }

    if (
      delivery.providerOutcome === 'OUTCOME_UNKNOWN' &&
      !this.isResendReplayWindowOpen(delivery.providerFirstAttemptAt)
    ) {
      await this.blockUnsafeUnknownReplay(delivery);
      return;
    }

    const attempt = await this.allocateResendAttempt(delivery);
    this.logger.debug(
      `delivery.provider.dispatching deliveryId=${delivery.id} attemptId=${attempt.attemptId} provider=RESEND`,
    );

    let result: PublishResponse;
    try {
      result = await adapter.publish(
        delivery.destination.connection,
        delivery.destination,
        payload,
        {
          effectId: delivery.id,
          attemptId: attempt.attemptId,
          effectFingerprint: binding.fingerprint,
          providerIdempotencyKey: binding.idempotencyKey,
          providerPayloadSnapshot: { ...binding.snapshot },
        },
      );
    } catch (err) {
      const normalized = adapter.normalizeError(err);
      await this.markResendUnknownOutcome(delivery, attempt, normalized.code, normalized.message);
      return;
    }

    if (result.success) {
      const resultSnapshot = result.raw ?? undefined;
      try {
        await this.prisma.client.outboundDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'Published',
            sentAt: new Date(),
            externalPostId: result.externalPostId,
            externalUrl: result.externalUrl,
            resultSnapshot,
            errorCode: null,
            errorMessage: null,
            nextRetryAt: null,
            providerOutcome: 'SUCCEEDED_CONFIRMED',
            consequenceState: 'INCOMPLETE',
            attemptLeaseExpiresAt: null,
          },
        });
      } catch {
        try {
          await this.prisma.client.outboundDelivery.update({
            where: { id: delivery.id },
            data: {
              status: 'Published',
              externalPostId: result.externalPostId,
              providerOutcome: 'SUCCEEDED_CONFIRMED',
              consequenceState: 'INCOMPLETE',
              attemptLeaseExpiresAt: null,
            },
          });
        } catch {
          this.logger.error(
            `Provider success could not be persisted for delivery ${delivery.id}; leaving ATTEMPT_IN_FLIGHT for reconciliation`,
          );
          return;
        }
      }

      this.logger.debug(
        `delivery.provider.confirmed deliveryId=${delivery.id} attemptId=${attempt.attemptId} externalPostId=${result.externalPostId ?? ''}`,
      );
      await this.tryRepairResendConsequences({ id: delivery.id });
      return;
    }

    if (result.outcomeCertainty === 'OUTCOME_UNKNOWN') {
      await this.markResendUnknownOutcome(
        delivery,
        attempt,
        result.errorCode ?? 'PROVIDER_OUTCOME_UNKNOWN',
        result.errorMessage ?? 'Provider outcome could not be confirmed.',
      );
      return;
    }

    await this.markResendConfirmedFailure(
      delivery,
      attempt.attemptId,
      attempt.attemptNumber,
      result.errorCode ?? 'EMAIL_ERROR',
      result.errorMessage ?? 'Resend rejected the send.',
      result.isTransient ?? false,
      result.raw,
    );
  }

  private async markResendBindingAmbiguous(delivery: ResendDeliveryRuntime, reason: string): Promise<void> {
    return this.resendDelegate.markResendBindingAmbiguous(delivery, reason);
  }

  private async markResendConfirmedFailure(
    delivery: ResendDeliveryRuntime,
    attemptId: string | undefined,
    attemptNumber: number | undefined,
    errorCode: string,
    errorMessage: string,
    isTransient: boolean,
    resultSnapshot?: Record<string, unknown>,
  ): Promise<void> {
    return this.resendDelegate.markResendConfirmedFailure(delivery, attemptId, attemptNumber, errorCode, errorMessage, isTransient, resultSnapshot);
  }

  private async markResendUnknownOutcome(
    delivery: ResendDeliveryRuntime,
    attempt: { attemptId: string; attemptNumber: number; providerFirstAttemptAt: Date },
    errorCode: string,
    errorMessage: string,
  ): Promise<void> {
    return this.resendDelegate.markResendUnknownOutcome(delivery, attempt, errorCode, errorMessage);
  }

  private async blockUnsafeUnknownReplay(delivery: ResendDeliveryRuntime): Promise<void> {
    return this.resendDelegate.blockUnsafeUnknownReplay(delivery);
  }

  /**
   * True when this delivery has platform (Resend) send history: EXTFX-001 bound
   * it (snapshot, fingerprint or idempotency key), or the Resend path recorded
   * a provider outcome on it. Only the Resend path writes providerOutcome, and
   * markResendBindingAmbiguous (LEGACY_RESEND_OUTCOME_AMBIGUOUS,
   * PARTIAL_EFFECT_BINDING) leaves OUTCOME_UNKNOWN on rows it never bound: an
   * earlier platform send of those may have landed too.
   */
  private isBoundToPlatformSend(delivery: {
    effectSnapshot?: unknown;
    effectFingerprint?: string | null;
    providerIdempotencyKey?: string | null;
    providerOutcome?: string | null;
  }): boolean {
    return this.resendDelegate.isBoundToPlatformSend(delivery);
  }

  private async blockUnresolvedPlatformSend(delivery: ResendDeliveryRuntime): Promise<void> {
    return this.resendDelegate.blockUnresolvedPlatformSend(delivery);
  }

  private async tryRepairResendConsequences(delivery: { id: string }): Promise<void> {
    return this.resendDelegate.tryRepairResendConsequences(delivery);
  }

  private async repairResendConsequences(delivery: { id: string }): Promise<void> {
    return this.resendDelegate.repairResendConsequences(delivery);
  }

  private emitDerivativeSafely(event: string, payload: Record<string, unknown>): void {
    return this.resendDelegate.emitDerivativeSafely(event, payload);
  }

  private async updateCampaignContactStatusStrict(
    contentId: string,
    contactId: string,
    status: string,
  ): Promise<void> {
    return this.resendDelegate.updateCampaignContactStatusStrict(contentId, contactId, status);
  }

  private async processConsequenceRepairs(): Promise<void> {
    return this.resendDelegate.processConsequenceRepairs();
  }

  private async processStaleResendAttempts(): Promise<void> {
    return this.resendDelegate.processStaleResendAttempts();
  }

  private async isResendManualRetrySafe(delivery: ResendDeliveryRuntime): Promise<boolean> {
    return this.resendDelegate.isResendManualRetrySafe(delivery);
  }

  private async failDelivery(deliveryId: string, contentId: string, businessId: string, errorCode: string, errorMessage: string, statusBefore: string) {
    await this.prisma.client.outboundDelivery.update({
      where: { id: deliveryId },
      data: { status: 'Failed', errorCode, errorMessage },
    });
    await this.recordEvent(deliveryId, 'failure', statusBefore, 'Failed', 1, errorCode, errorMessage, { errorCode, errorMessage });

    this.events.emit('content.failed', { deliveryId, contentId, businessId, errorCode });
    this.events.emit('delivery.failed', { deliveryId, contentId, businessId });

    await this.updateContentStatus(contentId);
  }

  private async recordEvent(
    deliveryId: string,
    eventType: string,
    statusBefore: string,
    statusAfter: string,
    attemptNumber?: number,
    errorCode?: string,
    errorMessage?: string,
    resultData?: Record<string, unknown>,
    attemptId?: string,
  ) {
    await this.prisma.client.deliveryEvent.create({
      data: {
        deliveryId,
        eventType,
        statusBefore,
        statusAfter,
        attemptNumber,
        attemptId,
        errorCode,
        errorMessage,
        resultData: resultData ?? undefined,
      },
    });
  }

  private async updateContentStatus(contentId: string) {
    const deliveries = await this.prisma.client.outboundDelivery.findMany({
      where: { contentId },
      select: { status: true },
    });

    if (deliveries.length === 0) return;

    const statuses = deliveries.map(d => d.status);
    const allPublished = statuses.every(s => s === 'Published');
    const allFailed = statuses.every(s => s === 'Failed');
    const allCancelled = statuses.every(s => s === 'Cancelled');
    const anyPending = statuses.some(s => ['Queued', 'Scheduled', 'Sending', 'RetryPending'].includes(s));

    let contentStatus: string;
    if (allCancelled) contentStatus = 'Cancelled';
    else if (allPublished) contentStatus = 'Sent';
    else if (allFailed) contentStatus = 'Failed';
    else if (anyPending) contentStatus = 'Sending';
    else contentStatus = 'PartiallyFailed';

    await this.prisma.client.outboundContent.update({
      where: { id: contentId },
      data: {
        status: contentStatus,
        ...(contentStatus === 'Sent' ? { publishedAt: new Date() } : {}),
      },
    });
  }

  /**
   * SWEEP-P0-FOLLOWUP (WH3-1): `sender` is the member who sends (the route's caller, KEY's member), or null for a send
   * no member started (the cron digest). An audience send queues only the contacts every receiver may open: the
   * sender and each messaging connection's binder (channelRecipients, modules/communications/channel-audience.ts).
   */
  createOutboundDeliveries(data: any[]) {
    return this.prisma.client.outboundDelivery.createManyAndReturn({ data });
  }

  async publishNow(businessId: string, contentId: string, destinationIds: string[], sender: ModuleLevelActor | null = null) {
    return this.schedulingDelegate.publishNow(businessId, contentId, destinationIds, sender);
  }

  private async expandRecipientsForDelivery(businessId: string, segmentTags: string[]): Promise<Array<{ id: string; email: string | null; phone: string | null }>> {
    return this.schedulingDelegate.expandRecipientsForDelivery(businessId, segmentTags);
  }

  private async validateEmailCampaignPreSend(
    content: { subject?: string | null; body?: string | null; contentMeta?: unknown },
    destinations: Array<{ id: string; connection: { provider: string; healthState?: string; accountEmail?: string | null } }>,
  ) {
    return this.schedulingDelegate.validateEmailCampaignPreSend(content, destinations);
  }

  private async ensureCampaignAndContacts(
    businessId: string,
    contentId: string,
    content: { subject?: string | null; body?: string | null; contentMeta?: unknown },
    deliveryData: Array<{ contactId: string | null; recipientEmail: string | null }>,
  ) {
    return this.schedulingDelegate.ensureCampaignAndContacts(businessId, contentId, content, deliveryData);
  }

  async trackOpen(deliveryId: string) {
    return this.schedulingDelegate.trackOpen(deliveryId);
  }

  async trackClick(deliveryId: string) {
    return this.schedulingDelegate.trackClick(deliveryId);
  }

  private async updateCampaignContactStatus(contentId: string, contactId: string, status: string) {
    return this.schedulingDelegate.updateCampaignContactStatus(contentId, contactId, status);
  }

  // SWEEP-P0-FOLLOWUP (WH3-1): as publishNow, for a send at a later time.
  async schedule(businessId: string, contentId: string, destinationIds: string[], scheduledAt: string, timezone?: string, sender: ModuleLevelActor | null = null) {
    return this.schedulingDelegate.schedule(businessId, contentId, destinationIds, scheduledAt, timezone, sender);
  }

  async reschedule(businessId: string, deliveryId: string, newScheduledAt: string, timezone?: string) {
    return this.schedulingDelegate.reschedule(businessId, deliveryId, newScheduledAt, timezone);
  }

  async cancel(businessId: string, deliveryId: string) {
    return this.schedulingDelegate.cancel(businessId, deliveryId);
  }

  async retry(businessId: string, deliveryId: string) {
    const found = await this.prisma.client.outboundDelivery.findFirst({
      where: { id: deliveryId, businessId, status: 'Failed' },
      include: { destination: { include: { connection: true } } },
    });
    if (!found) throw new NotFoundException('Failed delivery not found');
    // V1-71: the retry decision reads the account's token (resolveEmailFor): the decrypted one, as the send does.
    const delivery = withDecryptedConnection(found);

    if (!(await this.isResendManualRetrySafe(delivery))) {
      throw new BadRequestException(
        'This Resend delivery is not proven safe to resend. Reconcile the provider outcome or create a new effect.',
      );
    }

    const updated = await this.prisma.client.outboundDelivery.update({
      where: { id: deliveryId },
      data: { status: 'Queued', scheduledAt: new Date(), errorCode: null, errorMessage: null, nextRetryAt: null },
    });

    await this.recordEvent(deliveryId, 'manual_retry', 'Failed', 'Queued');
    setTimeout(() => this.tick(), 500);
    return updated;
  }

  async getDeliverySummary(businessId: string, contentId: string) {
    return this.schedulingDelegate.getDeliverySummary(businessId, contentId);
  }

  async listDeliveries(businessId: string, opts?: { status?: string; channel?: string; contentId?: string; contentType?: string; dateFrom?: string; dateTo?: string; limit?: number; offset?: number }) {
    return this.schedulingDelegate.listDeliveries(businessId, opts);
  }

  async getDeliveryEvents(businessId: string, deliveryId: string) {
    return this.schedulingDelegate.getDeliveryEvents(businessId, deliveryId);
  }

  async retryAllFailed(businessId: string, contentId: string) {
    // V1-71: the retry decision reads each account's token (resolveEmailFor): the decrypted one, as the send does.
    const failed = (
      await this.prisma.client.outboundDelivery.findMany({
        where: { businessId, contentId, status: 'Failed' },
        include: { destination: { include: { connection: true } } },
      })
    ).map((delivery) => withDecryptedConnection(delivery));

    if (failed.length === 0) return { retried: 0, blocked: 0 };

    const safe: typeof failed = [];
    for (const delivery of failed) {
      if (await this.isResendManualRetrySafe(delivery)) safe.push(delivery);
    }

    if (safe.length > 0) {
      await this.prisma.client.outboundDelivery.updateMany({
        where: { id: { in: safe.map(f => f.id) }, status: 'Failed' },
        data: { status: 'Queued', scheduledAt: new Date(), errorCode: null, errorMessage: null, nextRetryAt: null },
      });
      for (const f of safe) {
        await this.recordEvent(f.id, 'manual_retry', 'Failed', 'Queued');
      }
      setTimeout(() => this.tick(), 500);
    }

    return { retried: safe.length, blocked: failed.length - safe.length };
  }
}
