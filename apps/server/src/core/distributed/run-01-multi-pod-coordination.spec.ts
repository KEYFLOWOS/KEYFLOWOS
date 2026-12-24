import { describe, expect, it, vi } from 'vitest';
import {
  DurableSagaCoordinator,
  SemanticConnectorDedup,
  buildSemanticDedupKey,
  type IdempotencyStoreLike,
} from './semantic-dedup-and-saga';
import { AgentBusService } from '../../modules/ai/agent-bus.service';

/**
 * In-memory faithful stand-in for Postgres `idempotency_keys` enforcing
 * `@@unique([businessId, idempotencyKey])` with real Prisma P2002 error code.
 */
function makeIdempotencyDb(): IdempotencyStoreLike {
  const rows = new Map<string, any>();
  const composite = (b: string, k: string) => `${b}::${k}`;
  return {
    idempotencyKey: {
      async create({ data }) {
        const key = composite(data.businessId, data.idempotencyKey);
        if (rows.has(key)) {
          const err: any = new Error('Unique constraint failed on (business_id, idempotency_key)');
          err.code = 'P2002';
          throw err;
        }
        const row = { id: `ik_${rows.size + 1}`, ...data };
        rows.set(key, row);
        return row;
      },
      async findUnique({ where }) {
        const { businessId, idempotencyKey } = where.businessId_idempotencyKey;
        return rows.get(composite(businessId, idempotencyKey)) ?? null;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [k, row] of rows.entries()) {
          if (row.businessId === where.businessId && row.idempotencyKey === where.idempotencyKey) {
            rows.set(k, { ...row, ...data });
            count++;
          }
        }
        return { count };
      },
      async deleteMany({ where }) {
        let count = 0;
        for (const [k, row] of rows.entries()) {
          if (
            row.businessId === where.businessId &&
            row.idempotencyKey === where.idempotencyKey &&
            (!where.status || row.status === where.status)
          ) {
            rows.delete(k);
            count++;
          }
        }
        return { count };
      },
    },
  };
}

/**
 * Faithful in-memory transactional simulator for Postgres `agent_messages`
 * `FOR UPDATE SKIP LOCKED` + atomic fencing-epoch `UPDATE`.
 */
function makeSkipLockedAgentBusDb(initialMessages: Array<{ id: string; businessId: string; topic: string; priority: number }>) {
  const table = initialMessages.map((m, idx) => ({
    id: m.id,
    business_id: m.businessId,
    topic: m.topic,
    payload: {} as Record<string, any>,
    sender_agent_id: 'agent-0',
    priority: m.priority,
    processed: false,
    created_at: new Date(1_700_000_000_000 + idx * 1000),
    expires_at: null as Date | null,
  }));
  const lockedIds = new Set<string>();

  const client: any = {
    async $transaction(fn: (tx: any) => Promise<any>) {
      const txLocks: string[] = [];
      const tx = {
        async $queryRaw(_strings: TemplateStringsArray, ...values: any[]) {
          const businessId = values[0];
          const hasTopic = values.length === 5;
          const topic = hasTopic ? values[1] : null;
          const nowIso = hasTopic ? values[3] : values[2];
          const limit = hasTopic ? values[4] : values[3];

          const eligible = table
            .filter(
              (r) =>
                r.business_id === businessId &&
                !r.processed &&
                (!topic || r.topic === topic) &&
                !lockedIds.has(r.id) &&
                (!r.payload.__claim?.leaseExpiresAt || r.payload.__claim.leaseExpiresAt <= nowIso),
            )
            .sort((a, b) => b.priority - a.priority || a.created_at.getTime() - b.created_at.getTime())
            .slice(0, limit);

          for (const r of eligible) {
            lockedIds.add(r.id);
            txLocks.push(r.id);
          }
          return eligible.map((r) => ({ ...r, payload: { ...r.payload } }));
        },
        agentMessage: {
          async update({ where, data }: any) {
            const row = table.find((r) => r.id === where.id);
            if (row) row.payload = data.payload;
            return row;
          },
        },
      };
      try {
        return await fn(tx);
      } finally {
        for (const id of txLocks) lockedIds.delete(id);
      }
    },
    async $executeRaw(_strings: TemplateStringsArray, ...values: any[]) {
      const [messageId, businessId, workerId, fencingEpoch] = values;
      const row = table.find(
        (r) =>
          r.id === messageId &&
          r.business_id === businessId &&
          !r.processed &&
          r.payload.__claim?.workerId === workerId &&
          Number(r.payload.__claim?.fencingEpoch) === Number(fencingEpoch),
      );
      if (!row) return 0;
      row.processed = true;
      return 1;
    },
  };
  return { client, table };
}

describe('RUN-01: Multi-Pod AgentBus, Semantic Connector Dedup & Durable Compensating Sagas', () => {
  it('MULTI-POD RACE (Postgres SKIP LOCKED): Pod A and Pod B partition 20 messages with 0 duplicates and 0 drops', async () => {
    const msgs = Array.from({ length: 20 }, (_, i) => ({
      id: `msg_${i + 1}`,
      businessId: 'biz_1',
      topic: 'lead.followup',
      priority: i % 3,
    }));
    const { client } = makeSkipLockedAgentBusDb(msgs);
    const events = { emit: vi.fn() } as any;
    const podA = new AgentBusService({ client } as any, events);
    const podB = new AgentBusService({ client } as any, events);

    const [batchA, batchB] = await Promise.all([
      podA.claimPendingBatch('biz_1', 'pod-a', { topic: 'lead.followup', limit: 10, nowMs: 1_000_000 }),
      podB.claimPendingBatch('biz_1', 'pod-b', { topic: 'lead.followup', limit: 10, nowMs: 1_000_000 }),
    ]);

    const idsA = new Set(batchA.map((m) => m.id));
    const idsB = new Set(batchB.map((m) => m.id));
    expect(idsA.size).toBe(10);
    expect(idsB.size).toBe(10);
    for (const id of idsA) expect(idsB.has(id)).toBe(false); // strictly disjoint!
    expect(new Set([...idsA, ...idsB]).size).toBe(20); // zero drops!
  });

  it('NEGATIVE CONTROL (Kleppmann 2017 Zombie Fencing Token): stalled Pod A cannot complete after Pod B reclaims expired lease', async () => {
    const { client, table } = makeSkipLockedAgentBusDb([
      { id: 'msg_zombie', businessId: 'biz_1', topic: 'invoice.remind', priority: 5 },
    ]);
    const bus = new AgentBusService({ client } as any, { emit: vi.fn() } as any);

    const t0 = 1_700_000_000_000;
    const [claimA] = await bus.claimPendingBatch('biz_1', 'pod-a', { leaseMs: 30_000, nowMs: t0 });
    expect(claimA.fencingEpoch).toBe(1);

    // Pod A stalls past lease expiry -> Pod B reclaims at epoch 2
    const [claimB] = await bus.claimPendingBatch('biz_1', 'pod-b', { leaseMs: 30_000, nowMs: t0 + 35_000 });
    expect(claimB.fencingEpoch).toBe(2);

    // Zombie Pod A wakes up and attempts to mark processed with stale epoch 1 -> REJECTED!
    const zombieAccepted = await bus.completeClaimed('biz_1', 'msg_zombie', 'pod-a', 1);
    expect(zombieAccepted).toBe(false);
    expect(table[0].processed).toBe(false);

    // Healthy Pod B completes with current epoch 2 -> ACCEPTED!
    const healthyAccepted = await bus.completeClaimed('biz_1', 'msg_zombie', 'pod-b', 2);
    expect(healthyAccepted).toBe(true);
    expect(table[0].processed).toBe(true);
  });

  it('NEGATIVE CONTROL (Independent Agents Semantic Dedup): two agents with different actionIds cannot double-message same contact in one cooldown bucket', async () => {
    const db = makeIdempotencyDb();
    const dedup = new SemanticConnectorDedup(db);
    const now = 1_700_000_123_000;

    const first = await dedup.acquire({
      businessId: 'biz_1',
      channel: 'whatsapp',
      recipientKey: '+18685550101',
      intent: 'invoice_overdue_reminder:inv_42',
      windowMs: 15 * 60_000,
      nowMs: now,
      agentId: 'followup-agent',
    });
    expect(first.acquired).toBe(true);
    expect(first.deduplicated).toBe(false);

    // Second independent agent fires 30s later with normalized whitespace difference
    const second = await dedup.acquire({
      businessId: 'biz_1',
      channel: 'WHATSAPP',
      recipientKey: ' +18685550101 ',
      intent: 'invoice_overdue_reminder:inv_42',
      windowMs: 15 * 60_000,
      nowMs: now + 30_000,
      agentId: 'chaser-agent',
    });
    expect(second.acquired).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.existingAgentId).toBe('followup-agent');
    expect(second.dedupKey).toBe(first.dedupKey);

    // After cooldown window expires, a fresh reminder is allowed
    const nextWindow = await dedup.acquire({
      businessId: 'biz_1',
      channel: 'whatsapp',
      recipientKey: '+18685550101',
      intent: 'invoice_overdue_reminder:inv_42',
      windowMs: 15 * 60_000,
      nowMs: now + 16 * 60_000,
      agentId: 'chaser-agent',
    });
    expect(nextWindow.acquired).toBe(true);
    expect(buildSemanticDedupKey({ businessId: 'biz_1', channel: 'sms', recipientKey: 'a', intent: 'b' }).intentHash).toHaveLength(24);
  });

  it('FLP LIVENESS: pre-dispatch failure releases pending claim; completed dispatch cannot be released', async () => {
    const db = makeIdempotencyDb();
    const dedup = new SemanticConnectorDedup(db);

    const claim = await dedup.acquire({
      businessId: 'biz_1',
      channel: 'email',
      recipientKey: 'alice@example.com',
      intent: 'booking_confirm:bk_9',
      nowMs: 1_700_000_000_000,
    });
    expect(await dedup.releaseOnPreDispatchFailure('biz_1', claim.dedupKey)).toBe(true);

    const retry = await dedup.acquire({
      businessId: 'biz_1',
      channel: 'email',
      recipientKey: 'alice@example.com',
      intent: 'booking_confirm:bk_9',
      nowMs: 1_700_000_000_000,
    });
    expect(retry.acquired).toBe(true);
    await dedup.markDispatched('biz_1', retry.dedupKey, 'ext_msg_77');
    // Completed claim MUST NOT be releasable
    expect(await dedup.releaseOnPreDispatchFailure('biz_1', retry.dedupKey)).toBe(false);
  });

  it('GARCIA-MOLINA (1987) SAGA COMPENSATION: downstream failure runs compensators in strict reverse order (C2 -> C1)', async () => {
    const db = makeIdempotencyDb();
    const saga = new DurableSagaCoordinator(db);
    const trace: string[] = [];

    const report = await saga.execute(
      'biz_1',
      'saga_checkout_101',
      [
        {
          name: 'reserve_slot',
          execute: async () => {
            trace.push('exec:reserve_slot');
            return { holdId: 'hold_1' };
          },
          compensate: async (out) => {
            trace.push(`comp:reserve_slot:${(out as { holdId: string }).holdId}`);
          },
        },
        {
          name: 'charge_stripe',
          execute: async () => {
            trace.push('exec:charge_stripe');
            return { chargeId: 'ch_99' };
          },
          compensate: async (out) => {
            trace.push(`comp:charge_stripe:${(out as { chargeId: string }).chargeId}`);
          },
        },
        {
          name: 'send_whatsapp',
          execute: async () => {
            trace.push('exec:send_whatsapp');
            throw new Error('WhatsApp 503 outage');
          },
          compensate: async () => {
            trace.push('comp:send_whatsapp');
          },
        },
      ],
      {},
    );

    expect(report.status).toBe('COMPENSATED');
    expect(report.failedStep).toBe('send_whatsapp');
    expect(report.compensatedSteps).toEqual(['charge_stripe', 'reserve_slot']);
    expect(trace).toEqual([
      'exec:reserve_slot',
      'exec:charge_stripe',
      'exec:send_whatsapp',
      'comp:charge_stripe:ch_99',
      'comp:reserve_slot:hold_1',
    ]);
  });

  it('DURABLE CRASH-RESUME: re-executing a partially completed saga replays Step 1 without double-executing its side effect', async () => {
    const db = makeIdempotencyDb();
    const saga = new DurableSagaCoordinator(db);
    let step1Calls = 0;
    let step2Calls = 0;

    // Pre-commit step 0 (simulating crash right after Step 1 committed before Step 2 ran)
    await db.idempotencyKey.create({
      data: {
        businessId: 'biz_1',
        idempotencyKey: 'saga:saga_resume_42:s0:create_invoice',
        status: 'completed',
        response: { output: { invoiceId: 'inv_555' }, fencingEpoch: 1 },
      },
    });

    const report = await saga.execute(
      'biz_1',
      'saga_resume_42',
      [
        {
          name: 'create_invoice',
          execute: async () => {
            step1Calls++;
            return { invoiceId: 'inv_duplicate' };
          },
          compensate: async () => {},
        },
        {
          name: 'dispatch_receipt',
          execute: async (_ctx, prior) => {
            step2Calls++;
            return { sentFor: (prior.create_invoice as { invoiceId: string }).invoiceId };
          },
          compensate: async () => {},
        },
      ],
      {},
      2,
    );

    expect(report.status).toBe('COMPLETED');
    expect(step1Calls).toBe(0); // NEVER double-executed!
    expect(step2Calls).toBe(1);
    expect(report.replayedSteps).toEqual(['create_invoice']);
    expect(report.outputs.dispatch_receipt).toEqual({ sentFor: 'inv_555' });
  });
});
