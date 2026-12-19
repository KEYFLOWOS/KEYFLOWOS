import { Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { AdapterRegistryService } from '../adapters/adapter-registry.service';
import { ChannelAdapter, PublishPayload, PublishResponse } from '../adapters/channel-adapter.interface';
import { buildResendEffectSnapshot, fingerprintResendEffect, parseResendEffectSnapshot, resendProviderIdempotencyKey, ResendEffectSnapshot } from '../adapters/resend-effect';
import { resolveSystemEmailFrom } from '../../notifications/system-email.service';
import { MAX_BATCH_SIZE, BACKOFF_BASE_MS, RESEND_IDEMPOTENCY_WINDOW_MS, RESEND_ATTEMPT_LEASE_MS, PLATFORM_SEND_UNRESOLVED_MESSAGE, type ResendDeliveryRuntime } from '../delivery-queue.service';

export interface DeliveryQueueResendHost {
  readonly prisma: PrismaService;
  readonly logger: Logger;
  recordEvent(deliveryId: string, eventType: string, statusBefore: string, statusAfter: string, attemptNumber?: number, errorCode?: string, errorMessage?: string, resultData?: Record<string, unknown>, attemptId?: string): Promise<any>;
  updateCampaignContactStatus(contentId: string, contactId: string, status: string): Promise<any>;
  updateContentStatus(contentId: string): Promise<any>;
  readonly events: EventEmitter2;
  readonly adapters: AdapterRegistryService;
}

export class DeliveryQueueResendDelegate {
  constructor(private readonly host: DeliveryQueueResendHost) {}

  isResendReplayWindowOpen(firstAttemptAt: Date | string | null | undefined, now = new Date()): boolean {
    if (!firstAttemptAt) return false;
    const started = new Date(firstAttemptAt).getTime();
    const age = now.getTime() - started;
    return Number.isFinite(started) && age >= -60_000 && age <= RESEND_IDEMPOTENCY_WINDOW_MS;
  }

  async bindResendEffect(delivery: ResendDeliveryRuntime, payload: PublishPayload): Promise<{
    snapshot: ResendEffectSnapshot;
    fingerprint: string;
    idempotencyKey: string;
    delivery: ResendDeliveryRuntime;
  }> {
    const existingSnapshot = delivery.effectSnapshot;
    const existingFingerprint = delivery.effectFingerprint as string | null | undefined;
    const existingKey = delivery.providerIdempotencyKey as string | null | undefined;

    if (existingSnapshot || existingFingerprint || existingKey) {
      if (!existingSnapshot || !existingFingerprint || !existingKey) {
        throw new Error('PARTIAL_EFFECT_BINDING');
      }
      const snapshot = parseResendEffectSnapshot(existingSnapshot);
      const fingerprint = fingerprintResendEffect(snapshot);
      if (
        fingerprint !== existingFingerprint ||
        snapshot.businessId !== delivery.businessId ||
        snapshot.destinationId !== delivery.destinationId ||
        snapshot.connectionId !== delivery.destination?.connection?.id
      ) {
        throw new Error('EFFECT_SNAPSHOT_MISMATCH');
      }
      return { snapshot, fingerprint, idempotencyKey: existingKey, delivery };
    }

    if ((delivery.retryCount ?? 0) > 0) {
      throw new Error('LEGACY_RESEND_OUTCOME_AMBIGUOUS');
    }

    const from = resolveSystemEmailFrom();
    if (!from) throw new Error('ESP_NOT_CONFIGURED');
    const connectionId = delivery.destination.connection?.id;
    if (!connectionId) throw new Error('NO_CONNECTION');

    const snapshot = buildResendEffectSnapshot({
      businessId: delivery.businessId,
      destinationId: delivery.destinationId,
      connectionId,
      from,
      payload,
      fallbackRecipient: delivery.destination.platformId,
    });
    const fingerprint = fingerprintResendEffect(snapshot);
    const idempotencyKey = resendProviderIdempotencyKey(delivery.id, fingerprint);

    const updated = await this.host.prisma.client.outboundDelivery.update({
      where: { id: delivery.id },
      data: {
        effectSnapshot: snapshot,
        effectFingerprint: fingerprint,
        providerIdempotencyKey: idempotencyKey,
        providerOutcome: 'NOT_ATTEMPTED',
        consequenceState: 'NOT_STARTED',
      },
    });

    this.host.logger.debug(
      `delivery.effect.bound deliveryId=${delivery.id} effectId=${delivery.id} fingerprint=${fingerprint.slice(0, 12)}`,
    );
    return { snapshot, fingerprint, idempotencyKey, delivery: { ...delivery, ...updated } as ResendDeliveryRuntime };
  }

  async allocateResendAttempt(delivery: ResendDeliveryRuntime): Promise<{
    attemptId: string;
    attemptNumber: number;
    providerFirstAttemptAt: Date;
  }> {
    const now = new Date();
    const attemptId = randomUUID();
    const attemptNumber = (delivery.attemptSequence ?? 0) + 1;
    const providerFirstAttemptAt = delivery.providerFirstAttemptAt
      ? new Date(delivery.providerFirstAttemptAt)
      : now;

    await this.host.prisma.client.$transaction([
      this.host.prisma.client.outboundDelivery.update({
        where: { id: delivery.id },
        data: {
          attemptSequence: { increment: 1 },
          currentAttemptId: attemptId,
          attemptStartedAt: now,
          attemptLeaseExpiresAt: new Date(now.getTime() + RESEND_ATTEMPT_LEASE_MS),
          providerFirstAttemptAt,
          providerOutcome: 'ATTEMPT_IN_FLIGHT',
        },
      }),
      this.host.prisma.client.deliveryEvent.create({
        data: {
          deliveryId: delivery.id,
          eventType: 'attempt_started',
          statusBefore: 'Sending',
          statusAfter: 'Sending',
          attemptNumber,
          attemptId,
          resultData: { effectId: delivery.id },
        },
      }),
    ]);

    this.host.logger.debug(
      `delivery.attempt.allocated deliveryId=${delivery.id} attemptId=${attemptId} attemptNumber=${attemptNumber}`,
    );
    return { attemptId, attemptNumber, providerFirstAttemptAt };
  }

  async executeResendDelivery(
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
    this.host.logger.debug(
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
        await this.host.prisma.client.outboundDelivery.update({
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
          await this.host.prisma.client.outboundDelivery.update({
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
          this.host.logger.error(
            `Provider success could not be persisted for delivery ${delivery.id}; leaving ATTEMPT_IN_FLIGHT for reconciliation`,
          );
          return;
        }
      }

      this.host.logger.debug(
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

  async markResendBindingAmbiguous(delivery: ResendDeliveryRuntime, reason: string): Promise<void> {
    await this.host.prisma.client.outboundDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'Failed',
        nextRetryAt: null,
        errorCode: 'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
        errorMessage: `Resend effect binding is ambiguous: ${reason}`,
        providerOutcome: 'OUTCOME_UNKNOWN',
        attemptLeaseExpiresAt: null,
      },
    });
    await this.host.recordEvent(
      delivery.id,
      'outcome_unknown',
      delivery.status ?? 'Sending',
      'Failed',
      delivery.attemptSequence,
      'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
      reason,
      { providerOutcome: 'OUTCOME_UNKNOWN', bindingReason: reason },
      delivery.currentAttemptId ?? undefined,
    );
  }

  async markResendConfirmedFailure(
    delivery: ResendDeliveryRuntime,
    attemptId: string | undefined,
    attemptNumber: number | undefined,
    errorCode: string,
    errorMessage: string,
    isTransient: boolean,
    resultSnapshot?: Record<string, unknown>,
  ): Promise<void> {
    const newRetryCount = (delivery.retryCount ?? 0) + (attemptId ? 1 : 0);
    const mayRetry = isTransient && newRetryCount < delivery.maxRetries;
    const nextRetryAt = mayRetry
      ? new Date(Date.now() + BACKOFF_BASE_MS * Math.pow(2, delivery.retryCount ?? 0))
      : null;
    const statusAfter = mayRetry ? 'RetryPending' : 'Failed';

    await this.host.prisma.client.outboundDelivery.update({
      where: { id: delivery.id },
      data: {
        status: statusAfter,
        retryCount: newRetryCount,
        nextRetryAt,
        errorCode,
        errorMessage,
        ...(resultSnapshot ? { resultSnapshot } : {}),
        providerOutcome: 'FAILED_CONFIRMED',
        consequenceState: 'NOT_STARTED',
        attemptLeaseExpiresAt: null,
      },
    });

    await this.host.recordEvent(
      delivery.id,
      mayRetry ? 'retry_scheduled' : 'failure',
      'Sending',
      statusAfter,
      attemptNumber,
      errorCode,
      errorMessage,
      { errorCode, errorMessage, ...(resultSnapshot ? { raw: resultSnapshot } : {}) },
      attemptId,
    );

    if (!mayRetry) {
      if (delivery.contactId) {
        await this.host.updateCampaignContactStatus(delivery.contentId, delivery.contactId, 'BOUNCED');
      }
      this.emitDerivativeSafely('content.failed', {
        deliveryId: delivery.id,
        contentId: delivery.contentId,
        businessId: delivery.businessId,
        errorCode,
      });
      this.emitDerivativeSafely('delivery.failed', {
        deliveryId: delivery.id,
        contentId: delivery.contentId,
        businessId: delivery.businessId,
      });
      await this.host.updateContentStatus(delivery.contentId);
    }
  }

  async markResendUnknownOutcome(
    delivery: ResendDeliveryRuntime,
    attempt: { attemptId: string; attemptNumber: number; providerFirstAttemptAt: Date },
    errorCode: string,
    errorMessage: string,
  ): Promise<void> {
    const newRetryCount = (delivery.retryCount ?? 0) + 1;
    const insideWindow = this.isResendReplayWindowOpen(attempt.providerFirstAttemptAt);
    const mayReplay = insideWindow && newRetryCount < delivery.maxRetries;
    const statusAfter = mayReplay ? 'RetryPending' : 'Failed';
    const nextRetryAt = mayReplay
      ? new Date(Date.now() + BACKOFF_BASE_MS * Math.pow(2, delivery.retryCount ?? 0))
      : null;
    const publicCode = mayReplay
      ? errorCode
      : 'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED';

    await this.host.prisma.client.outboundDelivery.update({
      where: { id: delivery.id },
      data: {
        status: statusAfter,
        retryCount: newRetryCount,
        nextRetryAt,
        errorCode: publicCode,
        errorMessage,
        providerOutcome: 'OUTCOME_UNKNOWN',
        consequenceState: 'NOT_STARTED',
        attemptLeaseExpiresAt: null,
      },
    });

    await this.host.recordEvent(
      delivery.id,
      mayReplay ? 'retry_scheduled_unknown' : 'outcome_unknown',
      'Sending',
      statusAfter,
      attempt.attemptNumber,
      publicCode,
      errorMessage,
      { providerOutcome: 'OUTCOME_UNKNOWN', safeReplayWindowOpen: insideWindow },
      attempt.attemptId,
    );

    this.host.logger.warn(
      `delivery.provider.outcome_unknown deliveryId=${delivery.id} attemptId=${attempt.attemptId} safeReplay=${mayReplay}`,
    );
  }

  async blockUnsafeUnknownReplay(delivery: ResendDeliveryRuntime): Promise<void> {
    await this.host.prisma.client.outboundDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'Failed',
        nextRetryAt: null,
        errorCode: 'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
        errorMessage: 'Resend outcome is unknown and the 24-hour idempotency replay window is closed.',
        providerOutcome: 'OUTCOME_UNKNOWN',
        attemptLeaseExpiresAt: null,
      },
    });
    await this.host.recordEvent(
      delivery.id,
      'retry_blocked_unknown',
      delivery.status ?? 'Sending',
      'Failed',
      delivery.attemptSequence,
      'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
      'Provider outcome is unknown outside the safe replay window.',
      { providerOutcome: 'OUTCOME_UNKNOWN', safeReplayWindowOpen: false },
      delivery.currentAttemptId ?? undefined,
    );
  }

  /**
   * True when this delivery has platform (Resend) send history: EXTFX-001 bound
   * it (snapshot, fingerprint or idempotency key), or the Resend path recorded
   * a provider outcome on it. Only the Resend path writes providerOutcome, and
   * markResendBindingAmbiguous (LEGACY_RESEND_OUTCOME_AMBIGUOUS,
   * PARTIAL_EFFECT_BINDING) leaves OUTCOME_UNKNOWN on rows it never bound: an
   * earlier platform send of those may have landed too.
   */
  isBoundToPlatformSend(delivery: {
    effectSnapshot?: unknown;
    effectFingerprint?: string | null;
    providerIdempotencyKey?: string | null;
    providerOutcome?: string | null;
  }): boolean {
    return Boolean(
      delivery.effectSnapshot ||
        delivery.effectFingerprint ||
        delivery.providerIdempotencyKey ||
        delivery.providerOutcome,
    );
  }

  async blockUnresolvedPlatformSend(delivery: ResendDeliveryRuntime): Promise<void> {
    await this.host.prisma.client.outboundDelivery.update({
      where: { id: delivery.id },
      data: {
        status: 'Failed',
        nextRetryAt: null,
        errorCode: 'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
        errorMessage: PLATFORM_SEND_UNRESOLVED_MESSAGE,
        providerOutcome: 'OUTCOME_UNKNOWN',
        attemptLeaseExpiresAt: null,
      },
    });
    await this.host.recordEvent(
      delivery.id,
      'retry_blocked_unknown',
      delivery.status ?? 'Sending',
      'Failed',
      delivery.attemptSequence,
      'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
      PLATFORM_SEND_UNRESOLVED_MESSAGE,
      { providerOutcome: 'OUTCOME_UNKNOWN', platformSenderClosed: true },
      delivery.currentAttemptId ?? undefined,
    );
  }

  async tryRepairResendConsequences(delivery: { id: string }): Promise<void> {
    try {
      await this.repairResendConsequences(delivery);
    } catch (err) {
      this.host.logger.error(
        `delivery.consequence.repair_failed deliveryId=${delivery.id}: ${(err as Error).message}`,
      );
      try {
        await this.host.prisma.client.outboundDelivery.update({
          where: { id: delivery.id },
          data: { consequenceState: 'INCOMPLETE' },
        });
      } catch {
        // Storage failure leaves the last durable provider truth untouched.
      }
    }
  }

  async repairResendConsequences(delivery: { id: string }): Promise<void> {
    const current = await this.host.prisma.client.outboundDelivery.findUnique({
      where: { id: delivery.id },
    });
    if (!current || current.providerOutcome !== 'SUCCEEDED_CONFIRMED') return;
    if (current.consequenceState === 'COMPLETE') return;

    const attemptId = current.currentAttemptId ?? undefined;
    const attemptNumber = current.attemptSequence ?? undefined;
    const existingSuccessEvent = await this.host.prisma.client.deliveryEvent.findFirst({
      where: {
        deliveryId: current.id,
        eventType: 'success',
        ...(attemptId ? { attemptId } : {}),
      },
      select: { id: true },
    });
    if (!existingSuccessEvent) {
      await this.host.recordEvent(
        current.id,
        'success',
        'Sending',
        'Published',
        attemptNumber,
        undefined,
        undefined,
        (current.resultSnapshot as Record<string, unknown> | null) ?? undefined,
        attemptId,
      );
    }

    if (current.contactId && current.recipientEmail) {
      await this.updateCampaignContactStatusStrict(current.contentId, current.contactId, 'SENT');
    }
    await this.host.updateContentStatus(current.contentId);
    await this.host.prisma.client.outboundDelivery.update({
      where: { id: current.id },
      data: { consequenceState: 'COMPLETE' },
    });

    this.emitDerivativeSafely('content.published', {
      deliveryId: current.id,
      contentId: current.contentId,
      businessId: current.businessId,
      destinationId: current.destinationId,
    });
    this.emitDerivativeSafely('delivery.completed', {
      deliveryId: current.id,
      contentId: current.contentId,
      businessId: current.businessId,
    });
    this.host.logger.debug(
      `delivery.consequence.repair_completed deliveryId=${current.id} attemptId=${attemptId ?? ''}`,
    );
  }

  emitDerivativeSafely(event: string, payload: Record<string, unknown>): void {
    try {
      this.host.events.emit(event, payload);
    } catch (err) {
      this.host.logger.warn(
        `Derivative event ${event} failed after canonical state was persisted: ${(err as Error).message}`,
      );
    }
  }

  async updateCampaignContactStatusStrict(
    contentId: string,
    contactId: string,
    status: string,
  ): Promise<void> {
    const contentMeta = (await this.host.prisma.client.outboundContent.findUnique({
      where: { id: contentId },
      select: { contentMeta: true },
    }))?.contentMeta as Record<string, unknown> | null;
    const campaignId = contentMeta?.campaignId as string | undefined;
    if (!campaignId) return;

    const updateData: Record<string, unknown> = { status };
    if (status === 'SENT') updateData.sentAt = new Date();

    const result = await this.host.prisma.client.emailCampaignContact.updateMany({
      where: { campaignId, contactId },
      data: updateData,
    });
    if (result.count === 0) {
      throw new Error(`Campaign contact consequence missing for campaign=${campaignId} contact=${contactId}`);
    }
  }

  async processConsequenceRepairs(): Promise<void> {
    const deliveries = await this.host.prisma.client.outboundDelivery.findMany({
      where: {
        providerOutcome: 'SUCCEEDED_CONFIRMED',
        consequenceState: 'INCOMPLETE',
      },
      take: MAX_BATCH_SIZE,
      orderBy: { updatedAt: 'asc' },
    });
    for (const delivery of deliveries) {
      await this.tryRepairResendConsequences(delivery);
    }
  }

  async processStaleResendAttempts(): Promise<void> {
    const now = new Date();
    const stale = await this.host.prisma.client.outboundDelivery.findMany({
      where: {
        status: 'Sending',
        providerOutcome: 'ATTEMPT_IN_FLIGHT',
        attemptLeaseExpiresAt: { lte: now },
      },
      take: MAX_BATCH_SIZE,
      orderBy: { attemptStartedAt: 'asc' },
    });

    for (const delivery of stale) {
      const newRetryCount = (delivery.retryCount ?? 0) + 1;
      const insideWindow = this.isResendReplayWindowOpen(delivery.providerFirstAttemptAt, now);
      const mayReplay = insideWindow && newRetryCount < delivery.maxRetries;
      const statusAfter = mayReplay ? 'RetryPending' : 'Failed';

      const claimed = await this.host.prisma.client.outboundDelivery.updateMany({
        where: {
          id: delivery.id,
          status: 'Sending',
          providerOutcome: 'ATTEMPT_IN_FLIGHT',
          currentAttemptId: delivery.currentAttemptId,
        },
        data: {
          status: statusAfter,
          retryCount: newRetryCount,
          nextRetryAt: mayReplay ? now : null,
          providerOutcome: 'OUTCOME_UNKNOWN',
          errorCode: mayReplay
            ? 'STALE_ATTEMPT_OUTCOME_UNKNOWN'
            : 'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
          errorMessage: 'Worker ownership expired before provider outcome was durably known.',
          attemptLeaseExpiresAt: null,
        },
      });
      if (claimed.count > 0) {
        await this.host.recordEvent(
          delivery.id,
          mayReplay ? 'retry_scheduled_unknown' : 'outcome_unknown',
          'Sending',
          statusAfter,
          delivery.attemptSequence,
          mayReplay ? 'STALE_ATTEMPT_OUTCOME_UNKNOWN' : 'PROVIDER_OUTCOME_UNKNOWN_RECONCILIATION_REQUIRED',
          'Worker ownership expired before provider outcome was durably known.',
          { providerOutcome: 'OUTCOME_UNKNOWN', safeReplayWindowOpen: insideWindow },
          delivery.currentAttemptId ?? undefined,
        );
      }
    }
  }

  async isResendManualRetrySafe(delivery: ResendDeliveryRuntime): Promise<boolean> {
    const destination = delivery.destination;
    if (!destination?.connection) return true;
    const isEmailPlatform = destination.platform === 'EMAIL' || destination.platform === 'GOOGLE';
    if (!isEmailPlatform) return true;
    const adapter = this.host.adapters.resolveEmailFor(destination.connection);
    // A delivery bound to a pre-D-82 platform send is judged by that send's
    // outcome even though the platform sender is no longer resolved.
    if (adapter?.provider !== 'RESEND' && !this.isBoundToPlatformSend(delivery)) return true;
    return delivery.providerOutcome === 'FAILED_CONFIRMED';
  }
}
