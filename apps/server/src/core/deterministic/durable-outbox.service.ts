import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import {
  TransactionalOutboxCoordinator,
  type OutboxMessageEnvelope,
  type OutboxRelaySummary,
  type OutboxStorePort,
} from '@keyflow/shared';
import { PrismaService } from '../prisma/prisma.service';
import { runForTenant, runPlatformSystemJob } from '../tenant/tenant-context';
import { safeInterval } from '../scheduling/safe-interval';
import { schedulersDisabled } from '../config/env';
import { OUTBOX_KEY_PREFIX, PrismaOutboxStore, type PrismaOutboxClient } from './prisma-outbox-store';

export type OutboxSideEffectHandler = (envelope: OutboxMessageEnvelope) => Promise<void>;

export interface DurableOutboxStats {
  readonly pending: number;
  readonly processing: number;
  readonly delivered: number;
  readonly deadLettered: number;
}

/**
 * D06 Live Transactional Outbox Service.
 *
 * Persists external side effects (webhooks, notifications, provider dispatches) durably before
 * execution and relays them with atomic claim, tenant-scoped `runForTenant(businessId, ...)`,
 * exponential backoff retries, and dead-letter accounting across process crashes/restarts.
 */
@Injectable()
export class DurableOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DurableOutboxService.name);
  private readonly handlers = new Map<string, OutboxSideEffectHandler>();
  private readonly coordinator: TransactionalOutboxCoordinator;
  private pollInterval: NodeJS.Timeout | null = null;
  private relaying = false;
  private static readonly RELAY_INTERVAL_MS = 15_000;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject('DURABLE_OUTBOX_OPTIONS')
    options?: {
      readonly store?: OutboxStorePort;
      readonly clock?: () => number;
      readonly baseRetryDelayMs?: number;
      readonly maxRetryDelayMs?: number;
    },
  ) {
    const store =
      options?.store ??
      new PrismaOutboxStore(this.prisma.client as unknown as PrismaOutboxClient);
    this.coordinator = new TransactionalOutboxCoordinator(store, {
      clock: options?.clock,
      baseRetryDelayMs: options?.baseRetryDelayMs ?? 1_000,
      maxRetryDelayMs: options?.maxRetryDelayMs ?? 60_000,
    });
  }

  onModuleInit(): void {
    if (schedulersDisabled()) {
      this.logger.log('DurableOutboxService scheduler disabled (DISABLE_SCHEDULERS / test)');
      return;
    }
    this.pollInterval = safeInterval(
      'DurableOutboxService',
      DurableOutboxService.RELAY_INTERVAL_MS,
      () => {
        void this.relayDue();
      },
      this.logger,
    );
    this.logger.log(`DurableOutboxService relay loop started (${DurableOutboxService.RELAY_INTERVAL_MS}ms)`);
  }

  onModuleDestroy(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = null;
    }
  }

  registerHandler(aggregateType: string, handler: OutboxSideEffectHandler): void {
    this.handlers.set(aggregateType, handler);
  }

  async enqueueSideEffect(params: {
    readonly id: string;
    readonly businessId: string;
    readonly aggregateType: string;
    readonly aggregateId: string;
    readonly eventType: string;
    readonly payload: unknown;
    readonly maxAttempts?: number;
  }): Promise<OutboxMessageEnvelope> {
    return this.coordinator.enqueueEvent(params);
  }

  async relayDue(limit = 50): Promise<OutboxRelaySummary> {
    if (this.relaying) {
      return { claimed: 0, delivered: 0, retried: 0, deadLettered: 0 };
    }
    this.relaying = true;
    try {
      return await runPlatformSystemJob('DurableOutboxService.relayDue', async () =>
        this.coordinator.relayBatch(async (envelope) => {
          const handler = this.handlers.get(envelope.aggregateType);
          if (!handler) {
            throw new Error(`No outbox handler registered for aggregateType="${envelope.aggregateType}"`);
          }
          await runForTenant(envelope.businessId, async () => {
            await handler(envelope);
          });
        }, limit),
      );
    } finally {
      this.relaying = false;
    }
  }

  async getOutboxStats(businessId: string): Promise<DurableOutboxStats> {
    const client = this.prisma.client as unknown as PrismaOutboxClient;
    if (!client?.idempotencyKey?.count) {
      return { pending: 0, processing: 0, delivered: 0, deadLettered: 0 };
    }
    const countStatus = (status: string) =>
      client.idempotencyKey.count!({
        where: { businessId, idempotencyKey: { startsWith: OUTBOX_KEY_PREFIX }, status },
      });
    const [pending, processing, delivered, deadLettered] = await Promise.all([
      countStatus('pending'),
      countStatus('processing'),
      countStatus('completed'),
      countStatus('failed'),
    ]);
    return { pending, processing, delivered, deadLettered };
  }
}
