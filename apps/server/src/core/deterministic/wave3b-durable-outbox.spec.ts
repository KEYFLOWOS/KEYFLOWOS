import { describe, it, expect, vi } from 'vitest';
import { DurableOutboxService } from './durable-outbox.service';
import { PrismaOutboxStore, type PrismaOutboxClient } from './prisma-outbox-store';
import { getCurrentBusinessId } from '../tenant/tenant-context';
import { WebhookDispatcherService } from '../../modules/webhooks/webhook-dispatcher.service';

interface FakeIdempotencyRow {
  id: string;
  businessId: string;
  idempotencyKey: string;
  status: string;
  requestHash: string | null;
  response: unknown;
  error: string | null;
  createdAt: Date;
}

function createFakePostgresOutboxClient() {
  const rows: FakeIdempotencyRow[] = [];
  let seq = 0;

  const idempotencyKey: PrismaOutboxClient['idempotencyKey'] = {
    create: vi.fn(async ({ data }) => {
      const row: FakeIdempotencyRow = {
        id: `row_${++seq}`,
        businessId: data.businessId,
        idempotencyKey: data.idempotencyKey,
        status: data.status,
        requestHash: data.requestHash ?? null,
        response: data.response ?? null,
        error: data.error ?? null,
        createdAt: new Date(1_700_000_000_000 + seq),
      };
      rows.push(row);
      return row;
    }),
    findMany: vi.fn(async ({ where, take }) => {
      const filtered = rows
        .filter((r) => {
          if (where.idempotencyKey?.startsWith && !r.idempotencyKey.startsWith(where.idempotencyKey.startsWith)) {
            return false;
          }
          if (where.businessId && r.businessId !== where.businessId) return false;
          if (where.status && r.status !== where.status) return false;
          return true;
        })
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      return take ? filtered.slice(0, take) : filtered;
    }),
    findFirst: vi.fn(async ({ where }) => rows.find((r) => r.idempotencyKey === where.idempotencyKey) ?? null),
    updateMany: vi.fn(async ({ where, data }) => {
      let count = 0;
      for (const r of rows) {
        if (where.id && r.id !== where.id) continue;
        if (where.idempotencyKey && r.idempotencyKey !== where.idempotencyKey) continue;
        if (where.status && r.status !== where.status) continue;
        if (data.status !== undefined) r.status = data.status;
        if (data.response !== undefined) r.response = data.response;
        if (data.error !== undefined) r.error = data.error;
        count += 1;
      }
      return { count };
    }),
    count: vi.fn(async ({ where }) =>
      rows.filter(
        (r) =>
          r.businessId === where.businessId &&
          r.idempotencyKey.startsWith(where.idempotencyKey.startsWith) &&
          r.status === where.status,
      ).length,
    ),
  };

  return { rows, client: { idempotencyKey } satisfies PrismaOutboxClient };
}

describe('Wave 3B (D06) — Durable Transactional Outbox & Crash-Consistent Side Effects', () => {
  it('1. Survives process crash/restart: enqueued side effect is claimed and delivered by a brand-new worker instance inside runForTenant', async () => {
    const db = createFakePostgresOutboxClient();
    const now = 1_700_000_000_000;

    // Worker 1 enqueues and crashes before relay
    const worker1 = new DurableOutboxService({ client: db.client } as never, { clock: () => now });
    await worker1.enqueueSideEffect({
      id: 'evt_crash_1',
      businessId: 'biz_alpha',
      aggregateType: 'webhook_delivery',
      aggregateId: 'wh_1',
      eventType: 'invoice.paid',
      payload: { invoiceId: 'inv_1' },
    });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0].status).toBe('pending');

    // Worker 2 boots after restart sharing the same durable Postgres table
    const observedTenants: Array<string | undefined> = [];
    const worker2 = new DurableOutboxService({ client: db.client } as never, { clock: () => now });
    worker2.registerHandler('webhook_delivery', async () => {
      observedTenants.push(getCurrentBusinessId());
    });

    const summary = await worker2.relayDue(10);
    expect(summary).toEqual({ claimed: 1, delivered: 1, retried: 0, deadLettered: 0 });
    expect(observedTenants).toEqual(['biz_alpha']);
    expect(db.rows[0].status).toBe('completed');
  });

  it('2. Atomic worker claim prevents duplicate delivery when two workers poll concurrently', async () => {
    const db = createFakePostgresOutboxClient();
    const store = new PrismaOutboxStore(db.client);
    const now = 1_700_000_000_000;

    await store.enqueue({
      id: 'evt_race_1',
      businessId: 'biz_race',
      aggregateType: 'webhook_delivery',
      aggregateId: 'wh_1',
      eventType: 'booking.confirmed',
      payload: {},
      status: 'pending',
      attempts: 0,
      maxAttempts: 3,
      nextAttemptAtMs: now,
      createdAtMs: now,
    });

    const [claimA, claimB] = await Promise.all([store.claimDue(now, 10), store.claimDue(now, 10)]);
    expect(claimA.length + claimB.length).toBe(1);
  });

  it('3. Transient failures schedule exponential backoff retries and dead-letter after maxAttempts', async () => {
    const db = createFakePostgresOutboxClient();
    let now = 1_700_000_000_000;
    const worker = new DurableOutboxService({ client: db.client } as never, {
      clock: () => now,
      baseRetryDelayMs: 1_000,
      maxRetryDelayMs: 10_000,
    });

    let calls = 0;
    worker.registerHandler('webhook_delivery', async () => {
      calls += 1;
      throw new Error(`HTTP 503 attempt ${calls}`);
    });

    await worker.enqueueSideEffect({
      id: 'evt_dlq_1',
      businessId: 'biz_dlq',
      aggregateType: 'webhook_delivery',
      aggregateId: 'wh_2',
      eventType: 'invoice.paid',
      payload: {},
      maxAttempts: 2,
    });

    // Attempt 1 -> retried with future nextAttemptAtMs
    const first = await worker.relayDue(10);
    expect(first).toEqual({ claimed: 1, delivered: 0, retried: 1, deadLettered: 0 });
    expect(db.rows[0].status).toBe('pending');

    // Immediate poll before backoff elapses claims 0
    const tooEarly = await worker.relayDue(10);
    expect(tooEarly.claimed).toBe(0);

    // Advance clock past backoff -> Attempt 2 reaches maxAttempts -> dead_letter (status='failed')
    now += 30_000;
    const second = await worker.relayDue(10);
    expect(second).toEqual({ claimed: 1, delivered: 0, retried: 0, deadLettered: 1 });
    expect(db.rows[0].status).toBe('failed');
    expect(db.rows[0].error).toContain('HTTP 503 attempt 2');

    const stats = await worker.getOutboxStats('biz_dlq');
    expect(stats).toEqual({ pending: 0, processing: 0, delivered: 0, deadLettered: 1 });
  });

  it('4. WebhookDispatcherService routes live invoice.paid events through DurableOutboxService and refuses private SSRF URLs without retrying', async () => {
    const db = createFakePostgresOutboxClient();
    const webhookRow = {
      id: 'wh_ssrf_1',
      businessId: 'biz_tt',
      name: 'Private Hook',
      url: 'http://127.0.0.1:9999/internal-secret',
      secret: 'sec_123',
      events: ['invoice.paid'],
      isActive: true,
    };
    const prisma = {
      client: {
        idempotencyKey: db.client.idempotencyKey,
        webhook: {
          findMany: vi.fn().mockResolvedValue([webhookRow]),
          findFirst: vi.fn().mockResolvedValue(webhookRow),
        },
      },
    };

    const outbox = new DurableOutboxService(prisma as never);
    const enqueueSpy = vi.spyOn(outbox, 'enqueueSideEffect');
    const dispatcher = new WebhookDispatcherService(prisma as never, outbox);
    dispatcher.onModuleInit();

    await dispatcher.onInvoicePaid({
      businessId: 'biz_tt',
      invoice: { id: 'inv_99', total: 100 } as never,
    });

    expect(enqueueSpy).toHaveBeenCalledTimes(1);
    // SSRF-refused URLs must be logged failed and marked completed (not retried endlessly)
    const logs = dispatcher.getDeliveryLogs('biz_tt', 'wh_ssrf_1', 10);
    expect(logs).toHaveLength(1);
    expect(logs[0].status).toBe('failed');
    expect(db.rows[0].status).toBe('completed');
  });
});
