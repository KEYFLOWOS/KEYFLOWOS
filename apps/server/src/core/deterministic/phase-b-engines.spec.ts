import { describe, expect, it } from 'vitest';
import {
  CircuitBreaker,
  CircuitOpenError,
  DurableSagaRunner,
  IdempotencyConflictError,
  InMemorySagaOutboxStore,
  TokenBucketFairnessLimiter,
  TransactionalOutboxCoordinator,
  canonicalJsonFingerprint,
  checkProperty,
  computeExponentialBackoffMs,
  computeSloBurnRate,
  executeIdempotent,
} from '@keyflow/shared';
import { DeterministicRuntimeService } from './phase-b-runtime.service';

describe('Computational Capability Atlas — Phase B Engines (CCA-002 E02 & CCA-013 E09)', () => {
  describe('CCA-002 / E02: Universal Idempotency Guard', () => {
    it('replays cached result without re-running handler and blocks payload-hash mutation (negative control)', async () => {
      const store = new InMemorySagaOutboxStore();
      let runs = 0;

      const first = await executeIdempotent({
        store,
        businessId: 'biz_1',
        idempotencyKey: 'pay_inv_100',
        payload: { invoiceId: 'inv_100', amountCents: 25000 },
        handler: async () => {
          runs += 1;
          return { receiptId: 'rcpt_001', chargedCents: 25000 };
        },
      });
      expect(first.replayed).toBe(false);
      expect(first.response.receiptId).toBe('rcpt_001');
      expect(runs).toBe(1);

      // Reordered object keys produce identical canonical fingerprint and replay cleanly
      const replay = await executeIdempotent({
        store,
        businessId: 'biz_1',
        idempotencyKey: 'pay_inv_100',
        payload: { amountCents: 25000, invoiceId: 'inv_100' },
        handler: async () => {
          runs += 1;
          return { receiptId: 'SHOULD_NOT_RUN', chargedCents: 0 };
        },
      });
      expect(replay.replayed).toBe(true);
      expect(replay.response.receiptId).toBe('rcpt_001');
      expect(runs).toBe(1);

      // Negative control: same key with mutated amount MUST throw IDEMPOTENCY_PAYLOAD_CONFLICT
      await expect(
        executeIdempotent({
          store,
          businessId: 'biz_1',
          idempotencyKey: 'pay_inv_100',
          payload: { invoiceId: 'inv_100', amountCents: 99999 },
          handler: async () => ({ receiptId: 'BAD', chargedCents: 99999 }),
        }),
      ).rejects.toThrow(IdempotencyConflictError);
      expect(runs).toBe(1);
    });

    it('[PROPERTY 500 trials] canonicalJsonFingerprint is key-order invariant across random payloads', () => {
      checkProperty(
        (rng) => ({
          a: rng.int(-10000, 10000),
          b: `val_${rng.int(0, 999)}`,
          c: rng.bool(),
        }),
        (obj) => {
          const h1 = canonicalJsonFingerprint({ a: obj.a, b: obj.b, c: obj.c });
          const h2 = canonicalJsonFingerprint({ c: obj.c, a: obj.a, b: obj.b });
          expect(h1).toBe(h2);
          expect(h1).toMatch(/^[0-9a-f]{64}$/);
        },
        { trials: 500, seed: 202612, name: 'canonical-fingerprint-order-invariance' },
      );
    });
  });

  describe('CCA-002 / E02: Durable Saga Crash-Resume & LIFO Compensation', () => {
    it('resumes after simulated crash at step 2 without re-executing steps 1..2 (INV-SAGA-01)', async () => {
      const store = new InMemorySagaOutboxStore();
      const runner = new DurableSagaRunner(store);

      const callCounts = { reserveStock: 0, capturePayment: 0, emitReceipt: 0, scheduleDelivery: 0 };
      let crashOnStep3 = true;

      const steps = [
        {
          name: 'reserveStock',
          execute: async () => {
            callCounts.reserveStock += 1;
            return { reservationId: 'res_1' };
          },
        },
        {
          name: 'capturePayment',
          execute: async () => {
            callCounts.capturePayment += 1;
            return { chargeId: 'chg_1' };
          },
        },
        {
          name: 'emitReceipt',
          execute: async () => {
            callCounts.emitReceipt += 1;
            if (crashOnStep3) throw new Error('SIMULATED_PROCESS_CRASH');
            return { receiptId: 'rcpt_1' };
          },
        },
        {
          name: 'scheduleDelivery',
          execute: async () => {
            callCounts.scheduleDelivery += 1;
            return { dispatchId: 'dsp_1' };
          },
        },
      ];

      // Run 1 crashes at step 3 (no compensators attached so checkpoints persist for resume)
      const firstRun = await runner.run({
        sagaId: 'saga_crash_1',
        businessId: 'biz_1',
        sagaType: 'ORDER_FULFILLMENT',
        context: {},
        steps,
      });
      expect(firstRun.status).toBe('failed');
      expect(firstRun.executedSteps).toEqual(['reserveStock', 'capturePayment']);

      // Process restarts and resumes same sagaId
      crashOnStep3 = false;
      const resumed = await runner.run({
        sagaId: 'saga_crash_1',
        businessId: 'biz_1',
        sagaType: 'ORDER_FULFILLMENT',
        context: {},
        steps,
      });
      expect(resumed.status).toBe('completed');
      expect(resumed.skippedSteps).toEqual(['reserveStock', 'capturePayment']);
      expect(resumed.executedSteps).toEqual(['emitReceipt', 'scheduleDelivery']);
      // INV-SAGA-01: steps 1..2 executed EXACTLY ONCE across crash + resume
      expect(callCounts.reserveStock).toBe(1);
      expect(callCounts.capturePayment).toBe(1);
      expect(callCounts.emitReceipt).toBe(2);
      expect(callCounts.scheduleDelivery).toBe(1);
    });

    it('runs LIFO reverse compensations when step 3 fails irreparably', async () => {
      const store = new InMemorySagaOutboxStore();
      const runner = new DurableSagaRunner(store);
      const compLog: string[] = [];

      const res = await runner.run({
        sagaId: 'saga_comp_1',
        businessId: 'biz_1',
        sagaType: 'BOOKING_CHECKOUT',
        context: {},
        steps: [
          {
            name: 'holdSlot',
            execute: async () => ({ holdId: 'h_1' }),
            compensate: async () => {
              compLog.push('releaseSlot');
            },
          },
          {
            name: 'chargeCard',
            execute: async () => ({ txId: 'tx_1' }),
            compensate: async () => {
              compLog.push('refundCard');
            },
          },
          {
            name: 'notifyExternalCalendar',
            execute: async () => {
              throw new Error('PROVIDER_503');
            },
          },
        ],
      });

      expect(res.status).toBe('compensated');
      expect(res.compensatedSteps).toEqual(['chargeCard', 'holdSlot']);
      expect(compLog).toEqual(['refundCard', 'releaseSlot']);
    });
  });

  describe('CCA-002 / E02: Transactional Outbox Relay & Dead-Letter Queue', () => {
    it('retries with exponential backoff and moves permanently failing events to dead_letter', async () => {
      let nowMs = 1_000_000;
      const store = new InMemorySagaOutboxStore();
      const outbox = new TransactionalOutboxCoordinator(store, {
        clock: () => nowMs,
        baseRetryDelayMs: 1_000,
        maxRetryDelayMs: 10_000,
      });

      await outbox.enqueueEvent({
        id: 'evt_ok',
        businessId: 'biz_1',
        aggregateType: 'Invoice',
        aggregateId: 'inv_1',
        eventType: 'INVOICE_PAID',
        payload: { invoiceId: 'inv_1' },
        maxAttempts: 2,
      });
      await outbox.enqueueEvent({
        id: 'evt_bad',
        businessId: 'biz_1',
        aggregateType: 'Invoice',
        aggregateId: 'inv_2',
        eventType: 'WEBHOOK_DISPATCH',
        payload: { invoiceId: 'inv_2' },
        maxAttempts: 2,
      });

      const r1 = await outbox.relayBatch(async (env) => {
        if (env.id === 'evt_bad') throw new Error('DOWNSTREAM_502');
      });
      expect(r1).toEqual({ claimed: 2, delivered: 1, retried: 1, deadLettered: 0 });
      expect(store.outbox.get('evt_ok')?.status).toBe('delivered');
      expect(store.outbox.get('evt_bad')?.status).toBe('pending');

      // Advance clock past backoff window for attempt 2 -> dead_letter
      nowMs += 20_000;
      const r2 = await outbox.relayBatch(async () => {
        throw new Error('DOWNSTREAM_502');
      });
      expect(r2).toEqual({ claimed: 1, delivered: 0, retried: 0, deadLettered: 1 });
      expect(store.outbox.get('evt_bad')?.status).toBe('dead_letter');
    });
  });

  describe('CCA-013 / E09: Circuit Breaker, Backoff, Per-Tenant Fairness & SRE Burn Rate', () => {
    it('trips OPEN on consecutive failures, fails fast, transitions HALF_OPEN after cooldown, and recovers', async () => {
      let nowMs = 50_000;
      const breaker = new CircuitBreaker({
        name: 'wipay',
        failureThreshold: 3,
        cooldownMs: 10_000,
        halfOpenSuccessThreshold: 2,
        clock: () => nowMs,
      });

      for (let i = 0; i < 3; i++) {
        await expect(
          breaker.execute(async () => {
            throw new Error('503_UPSTREAM');
          }),
        ).rejects.toThrow('503_UPSTREAM');
      }

      // Negative control: breaker is OPEN and must fail fast without invoking upstream
      expect(breaker.getState()).toBe('OPEN');
      let upstreamCalled = false;
      await expect(
        breaker.execute(async () => {
          upstreamCalled = true;
          return 'ok';
        }),
      ).rejects.toThrow(CircuitOpenError);
      expect(upstreamCalled).toBe(false);

      // Advance clock past cooldown -> HALF_OPEN -> 2 successes close breaker
      nowMs += 10_001;
      expect(breaker.getState()).toBe('HALF_OPEN');
      await expect(breaker.execute(async () => 'probe_1')).resolves.toBe('probe_1');
      expect(breaker.getState()).toBe('HALF_OPEN');
      await expect(breaker.execute(async () => 'probe_2')).resolves.toBe('probe_2');
      expect(breaker.getState()).toBe('CLOSED');
    });

    it('isolates noisy tenant bursts without starving quiet tenants (INV-SRE-02)', () => {
      let nowMs = 100_000;
      const limiter = new TokenBucketFairnessLimiter({
        capacity: 5,
        refillPerSecond: 1,
        clock: () => nowMs,
      });

      for (let i = 0; i < 5; i++) {
        expect(limiter.consume('noisy_biz').allowed).toBe(true);
      }
      const blocked = limiter.consume('noisy_biz');
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterMs).toBeGreaterThan(0);

      // Quiet tenant retains 100% of its capacity
      expect(limiter.consume('quiet_biz').allowed).toBe(true);

      // After 2 seconds, noisy tenant refills 2 tokens
      nowMs += 2_000;
      expect(limiter.consume('noisy_biz').allowed).toBe(true);
    });

    it('[PROPERTY 500 trials] computeExponentialBackoffMs stays strictly bounded in [0, maxDelayMs]', () => {
      checkProperty(
        (rng) => ({
          attempt: rng.int(0, 20),
          baseDelayMs: rng.int(50, 2000),
          extra: rng.int(0, 60000),
          jitterSeed: rng.int(0, 10000),
        }),
        ({ attempt, baseDelayMs, extra, jitterSeed }) => {
          const maxDelayMs = baseDelayMs + extra;
          const d = computeExponentialBackoffMs({ attempt, baseDelayMs, maxDelayMs, jitterSeed });
          expect(d).toBeGreaterThanOrEqual(0);
          expect(d).toBeLessThanOrEqual(maxDelayMs);
        },
        { trials: 500, seed: 9009, name: 'backoff-bounds' },
      );
    });

    it('computes Google SRE multi-window burn-rate alerts & integrates with DeterministicRuntimeService', async () => {
      const page = computeSloBurnRate({
        sloTarget: 0.999,
        shortWindowErrors: 20,
        shortWindowTotal: 1000, // 2% = 20x burn
        longWindowErrors: 150,
        longWindowTotal: 10000, // 1.5% = 15x burn
      });
      expect(page.alertLevel).toBe('PAGE');

      const ok = computeSloBurnRate({
        sloTarget: 0.999,
        shortWindowErrors: 1,
        shortWindowTotal: 2000,
        longWindowErrors: 5,
        longWindowTotal: 20000,
      });
      expect(ok.alertLevel).toBe('OK');

      const runtime = new DeterministicRuntimeService({
        failureThreshold: 2,
        cooldownMs: 5000,
        tenantCapacity: 3,
      });
      expect(runtime.getHomeostasisSnapshot().healthy).toBe(true);
      expect(
        runtime.evaluateInvoiceTransition('DRAFT', 'RECORD_FULL_PAYMENT', {
          invoiceTotalCents: 1000,
          verifiedNetPaidCents: 0,
        }).allowed,
      ).toBe(false);
      expect(
        runtime.evaluateCommercePolicy({ action: 'refund', amount: 1200, actorRole: 'STAFF' })
          .decision,
      ).toBe('escalate');
    });
  });
});
