import type { OutboxMessageEnvelope, OutboxStatus, OutboxStorePort } from '@keyflow/shared';

export const OUTBOX_KEY_PREFIX = 'outbox:';

export interface PrismaOutboxClient {
  readonly idempotencyKey: {
    create(args: {
      data: {
        businessId: string;
        idempotencyKey: string;
        status: string;
        requestHash?: string | null;
        response?: unknown;
        error?: string | null;
      };
    }): Promise<unknown>;
    findMany(args: {
      where: {
        idempotencyKey?: { startsWith: string };
        businessId?: string;
        status?: string;
      };
      orderBy?: { createdAt: 'asc' | 'desc' };
      take?: number;
    }): Promise<
      Array<{
        id: string;
        businessId: string;
        idempotencyKey: string;
        status: string;
        requestHash: string | null;
        response: unknown;
        error: string | null;
      }>
    >;
    findFirst(args: {
      where: { idempotencyKey: string };
    }): Promise<{
      id: string;
      businessId: string;
      idempotencyKey: string;
      status: string;
      response: unknown;
      error: string | null;
    } | null>;
    updateMany(args: {
      where: { id?: string; idempotencyKey?: string; status?: string };
      data: { status?: string; response?: unknown; error?: string | null };
    }): Promise<{ count: number }>;
    count?(args: { where: { businessId: string; idempotencyKey: { startsWith: string }; status: string } }): Promise<number>;
  };
}

function isOutboxEnvelope(val: unknown): val is OutboxMessageEnvelope {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.businessId === 'string' &&
    typeof obj.aggregateType === 'string' &&
    typeof obj.eventType === 'string' &&
    typeof obj.attempts === 'number' &&
    typeof obj.maxAttempts === 'number' &&
    typeof obj.nextAttemptAtMs === 'number'
  );
}

/**
 * D06 Crash-Consistent PostgreSQL OutboxStorePort backed by `idempotency_keys` (`outbox:<id>`).
 *
 * Guarantees:
 *   - Durable persistence across process crashes/restarts.
 *   - Atomic compare-and-swap claim (`updateMany` where `status = 'pending' -> 'processing'`)
 *     so concurrent workers never double-deliver the same outbox envelope.
 *   - Strict tenant binding (`businessId` preserved on every row and envelope).
 */
export class PrismaOutboxStore implements OutboxStorePort {
  constructor(private readonly client: PrismaOutboxClient) {}

  private keyFor(id: string): string {
    return `${OUTBOX_KEY_PREFIX}${id}`;
  }

  async enqueue(msg: OutboxMessageEnvelope): Promise<void> {
    if (!msg.businessId || !msg.businessId.trim()) {
      throw new Error('PrismaOutboxStore.enqueue requires a non-empty businessId');
    }
    await this.client.idempotencyKey.create({
      data: {
        businessId: msg.businessId,
        idempotencyKey: this.keyFor(msg.id),
        status: 'pending',
        requestHash: `${msg.aggregateType}:${msg.eventType}`,
        response: msg,
        error: null,
      },
    });
  }

  async claimDue(nowMs: number, limit: number): Promise<OutboxMessageEnvelope[]> {
    const candidates = await this.client.idempotencyKey.findMany({
      where: {
        idempotencyKey: { startsWith: OUTBOX_KEY_PREFIX },
        status: 'pending',
      },
      orderBy: { createdAt: 'asc' },
      take: Math.max(1, limit * 2),
    });

    const claimed: OutboxMessageEnvelope[] = [];
    for (const row of candidates) {
      if (claimed.length >= limit) break;
      if (!isOutboxEnvelope(row.response)) continue;
      if (row.response.nextAttemptAtMs > nowMs) continue;

      // Atomic claim: only one concurrent worker can transition pending -> processing
      const lock = await this.client.idempotencyKey.updateMany({
        where: { id: row.id, status: 'pending' },
        data: { status: 'processing' },
      });
      if (lock.count === 1) {
        claimed.push(row.response);
      }
    }
    return claimed;
  }

  async markDelivered(id: string): Promise<void> {
    const key = this.keyFor(id);
    const existing = await this.client.idempotencyKey.findFirst({ where: { idempotencyKey: key } });
    const nextEnvelope = isOutboxEnvelope(existing?.response)
      ? { ...existing.response, status: 'delivered' as OutboxStatus, lastError: undefined }
      : existing?.response;
    await this.client.idempotencyKey.updateMany({
      where: { idempotencyKey: key },
      data: {
        status: 'completed',
        response: nextEnvelope,
        error: null,
      },
    });
  }

  async markRetry(id: string, attempts: number, nextAttemptAtMs: number, error: string): Promise<void> {
    const key = this.keyFor(id);
    const existing = await this.client.idempotencyKey.findFirst({ where: { idempotencyKey: key } });
    const nextEnvelope = isOutboxEnvelope(existing?.response)
      ? {
          ...existing.response,
          status: 'pending' as OutboxStatus,
          attempts,
          nextAttemptAtMs,
          lastError: error,
        }
      : existing?.response;
    await this.client.idempotencyKey.updateMany({
      where: { idempotencyKey: key },
      data: {
        status: 'pending',
        response: nextEnvelope,
        error,
      },
    });
  }

  async markDeadLetter(id: string, attempts: number, error: string): Promise<void> {
    const key = this.keyFor(id);
    const existing = await this.client.idempotencyKey.findFirst({ where: { idempotencyKey: key } });
    const nextEnvelope = isOutboxEnvelope(existing?.response)
      ? {
          ...existing.response,
          status: 'dead_letter' as OutboxStatus,
          attempts,
          lastError: error,
        }
      : existing?.response;
    await this.client.idempotencyKey.updateMany({
      where: { idempotencyKey: key },
      data: {
        status: 'failed',
        response: nextEnvelope,
        error,
      },
    });
  }
}
