import { Injectable, Logger, OnModuleInit, Inject } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  DurableSagaCoordinator,
  SemanticConnectorDedup,
  type SemanticDedupRequest,
  type SemanticDedupResult,
  type SagaStepDefinition,
  type SagaExecutionReport,
} from '../../core/distributed/semantic-dedup-and-saga';

type ClaimMeta = {
  workerId: string;
  fencingEpoch: number;
  claimedAt: string;
  leaseExpiresAt: string;
};

export interface AgentMessagePayload {
  topic: string;
  payload: Record<string, unknown>;
  senderAgentId: string;
  priority: number;
  correlationId?: string;
}

export interface AgentSubscription {
  id: string;
  topic: string;
  handler: (message: AgentMessagePayload & { messageId: string; createdAt: Date }) => void | Promise<void>;
}

@Injectable()
export class AgentBusService implements OnModuleInit {
  private readonly logger = new Logger(AgentBusService.name);
  private subscriptions = new Map<string, Set<AgentSubscription>>();
  private readonly TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  onModuleInit() {
    this.logger.log('Agent bus service initialized');
  }

  async publish(
    businessId: string,
    message: Omit<AgentMessagePayload, 'senderAgentId'> & { senderAgentId: string },
  ): Promise<string> {
    const record = await this.prisma.client.agentMessage.create({
      data: {
        businessId,
        topic: message.topic,
        payload: message.payload as unknown as Prisma.InputJsonValue,
        senderAgentId: message.senderAgentId,
        priority: message.priority ?? 0,
        expiresAt: new Date(Date.now() + this.TTL_MS),
      },
    });

    // Emit for in-memory subscribers
    const subs = this.subscriptions.get(message.topic);
    if (subs) {
      for (const sub of subs) {
        try {
          await sub.handler({
            ...message,
            messageId: record.id,
            createdAt: record.createdAt,
          });
        } catch (err: unknown) {
          this.logger.error(`Agent bus handler error for ${message.topic}: ${(err as Error).message}`);
        }
      }
    }

    // Emit on event bus for cross-service listeners
    this.events.emit(`agent.message.${message.topic}`, {
      businessId,
      messageId: record.id,
      ...message,
    });

    this.events.emit('agent.message', {
      businessId,
      messageId: record.id,
      topic: message.topic,
      senderAgentId: message.senderAgentId,
    });

    return record.id;
  }

  subscribe(topic: string, handler: AgentSubscription['handler'], subscriberId?: string): string {
    const subId = subscriberId ?? `sub_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const sub: AgentSubscription = { id: subId, topic, handler };

    if (!this.subscriptions.has(topic)) {
      this.subscriptions.set(topic, new Set());
    }
    this.subscriptions.get(topic)!.add(sub);

    this.logger.debug(`Agent subscribed to "${topic}" (${subId})`);
    return subId;
  }

  unsubscribe(topic: string, subId: string): boolean {
    const subs = this.subscriptions.get(topic);
    if (!subs) return false;
    for (const sub of subs) {
      if (sub.id === subId) {
        subs.delete(sub);
        this.logger.debug(`Agent unsubscribed from "${topic}" (${subId})`);
        return true;
      }
    }
    return false;
  }

  async getPendingMessages(businessId: string, topic?: string, limit = 50): Promise<Array<{
    id: string;
    topic: string;
    payload: Record<string, unknown>;
    senderAgentId: string;
    priority: number;
    createdAt: Date;
  }>> {
    const messages = await this.prisma.client.agentMessage.findMany({
      where: {
        businessId,
        processed: false,
        ...(topic ? { topic } : {}),
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      take: limit,
    });

    return messages.map((m) => ({
      id: m.id,
      topic: m.topic,
      payload: m.payload as Record<string, unknown>,
      senderAgentId: m.senderAgentId,
      priority: m.priority,
      createdAt: m.createdAt,
    }));
  }

  async markProcessed(messageIds: string[]): Promise<number> {
    const result = await this.prisma.client.agentMessage.updateMany({
      where: { id: { in: messageIds } },
      data: { processed: true },
    });
    return result.count;
  }

  /**
   * RUN-01 (Multi-Pod Safe Consumer-Group Claim):
   * Atomically claims unprocessed `agent_messages` across concurrent server pods
   * using PostgreSQL `FOR UPDATE SKIP LOCKED` + TTL leases (Gray & Cheriton 1989)
   * + monotonic fencing epochs (Kleppmann 2017) stored inside `payload.__claim`.
   *
   * Zero schema migrations required; two pods calling `claimPendingBatch`
   * simultaneously receive strictly disjoint message sets (0 duplicates, 0 drops).
   */
  async claimPendingBatch(
    businessId: string,
    workerId: string,
    options?: { topic?: string; limit?: number; leaseMs?: number; nowMs?: number },
  ): Promise<
    Array<{
      id: string;
      topic: string;
      payload: Record<string, unknown>;
      senderAgentId: string;
      priority: number;
      createdAt: Date;
      fencingEpoch: number;
      leaseExpiresAt: string;
    }>
  > {
    const limit = Math.min(Math.max(1, options?.limit ?? 20), 100);
    const leaseMs = Math.max(5_000, options?.leaseMs ?? 60_000);
    const nowMs = options?.nowMs ?? Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const leaseExpiresAt = new Date(nowMs + leaseMs).toISOString();
    const topic = options?.topic ?? null;

    return this.prisma.client.$transaction(async (tx) => {
      // Lock only unclaimed or lease-expired unprocessed rows, skipping rows currently locked by another pod
      const rows: Array<{
        id: string;
        topic: string;
        payload: Record<string, unknown> | null;
        sender_agent_id: string;
        priority: number;
        created_at: Date;
      }> = topic
        ? await tx.$queryRaw`
            SELECT id, topic, payload, sender_agent_id, priority, created_at
            FROM agent_messages
            WHERE business_id = ${businessId}
              AND processed = false
              AND topic = ${topic}
              AND (expires_at IS NULL OR expires_at > ${new Date(nowMs)})
              AND (
                payload->'__claim'->>'leaseExpiresAt' IS NULL
                OR payload->'__claim'->>'leaseExpiresAt' <= ${nowIso}
              )
            ORDER BY priority DESC, created_at ASC
            LIMIT ${limit}
            FOR UPDATE SKIP LOCKED
          `
        : await tx.$queryRaw`
            SELECT id, topic, payload, sender_agent_id, priority, created_at
            FROM agent_messages
            WHERE business_id = ${businessId}
              AND processed = false
              AND (expires_at IS NULL OR expires_at > ${new Date(nowMs)})
              AND (
                payload->'__claim'->>'leaseExpiresAt' IS NULL
                OR payload->'__claim'->>'leaseExpiresAt' <= ${nowIso}
              )
            ORDER BY priority DESC, created_at ASC
            LIMIT ${limit}
            FOR UPDATE SKIP LOCKED
          `;

      const claimed = [];
      for (const row of rows) {
        const rawPayload: Record<string, unknown> =
          row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
            ? { ...row.payload }
            : {};
        const prevClaim = rawPayload.__claim as Partial<ClaimMeta> | undefined;
        const prevEpoch = Number(prevClaim?.fencingEpoch ?? 0);
        const fencingEpoch = prevEpoch + 1;
        rawPayload.__claim = {
          workerId,
          fencingEpoch,
          claimedAt: nowIso,
          leaseExpiresAt,
        } satisfies ClaimMeta;

        await tx.agentMessage.update({
          where: { id: row.id },
          data: { payload: rawPayload as unknown as Prisma.InputJsonValue },
        });

        claimed.push({
          id: row.id,
          topic: row.topic,
          payload: rawPayload,
          senderAgentId: row.sender_agent_id,
          priority: row.priority,
          createdAt: row.created_at,
          fencingEpoch,
          leaseExpiresAt,
        });
      }
      return claimed;
    });
  }

  /**
   * RUN-01 (Fencing-Token Completion Guard):
   * Marks a claimed message processed ONLY if the caller still holds the exact
   * `(workerId, fencingEpoch)` claim. A stalled zombie pod waking up after its
   * lease expired and was reclaimed by another pod is deterministically rejected.
   */
  async completeClaimed(
    businessId: string,
    messageId: string,
    workerId: string,
    fencingEpoch: number,
  ): Promise<boolean> {
    const updated: number = await this.prisma.client.$executeRaw`
      UPDATE agent_messages
      SET processed = true
      WHERE id = ${messageId}
        AND business_id = ${businessId}
        AND processed = false
        AND payload->'__claim'->>'workerId' = ${workerId}
        AND (payload->'__claim'->>'fencingEpoch')::int = ${fencingEpoch}
    `;
    return Number(updated) === 1;
  }

  async cleanupExpiredMessages(): Promise<number> {
    const result = await this.prisma.client.agentMessage.deleteMany({
      where: {
        OR: [
          { expiresAt: { lt: new Date() } },
          { processed: true, createdAt: { lt: new Date(Date.now() - this.TTL_MS) } },
        ],
      },
    });
    if (result.count > 0) {
      this.logger.log(`Cleaned up ${result.count} expired agent messages`);
    }
    return result.count;
  }

  /**
   * RUN-01: Semantic deduplication window for independent agents targeting the
   * same outbound channel/recipient/intent within a cooldown bucket.
   */
  async acquireOutboundDedup(req: SemanticDedupRequest): Promise<SemanticDedupResult> {
    const dedup = new SemanticConnectorDedup(
      this.prisma.client as unknown as ConstructorParameters<typeof SemanticConnectorDedup>[0],
    );
    return dedup.acquire(req);
  }

  /**
   * RUN-01: Execute a durable crash-resumable multi-step connector saga with
   * strict reverse-order compensating actions on downstream failure.
   */
  async executeCompensatingSaga<TCtx = Record<string, unknown>>(
    businessId: string,
    sagaId: string,
    steps: Array<SagaStepDefinition<TCtx, unknown>>,
    ctx: TCtx,
    fencingEpoch = 1,
  ): Promise<SagaExecutionReport> {
    const coordinator = new DurableSagaCoordinator(
      this.prisma.client as unknown as ConstructorParameters<typeof DurableSagaCoordinator>[0],
    );
    return coordinator.execute(businessId, sagaId, steps, ctx, fencingEpoch);
  }

  getSubscriptionStats(): Record<string, number> {
    const stats: Record<string, number> = {};
    for (const [topic, subs] of this.subscriptions.entries()) {
      stats[topic] = subs.size;
    }
    return stats;
  }
}
