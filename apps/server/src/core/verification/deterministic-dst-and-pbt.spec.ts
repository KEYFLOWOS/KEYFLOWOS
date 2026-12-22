import { describe, expect, it } from 'vitest';
import {
  APPROVAL_STATE_MACHINE,
  BOOKING_STATE_MACHINE,
  DurableSagaRunner,
  INVOICE_STATE_MACHINE,
  IdempotencyConflictError,
  TransactionalOutboxCoordinator,
  createStateMachine,
  executeIdempotent,
  type ApprovalLifecycleEvent,
  type ApprovalTransitionContext,
  type BookingLifecycleEvent,
  type BookingTransitionContext,
  type InvoiceLifecycleEvent,
  type InvoiceTransitionContext,
} from '@keyflow/shared';
import {
  computeDocumentAmounts,
  fromCents,
  lineAmount,
  moneyEquals,
  overpaidMoney,
  percentOf,
  remainingMoney,
  roundMoney,
  sumMoney,
  toCents,
} from '../../modules/commerce/money';
import {
  SeededPrng,
  SimulatedIdempotencyStore,
  SimulatedOutboxStore,
  SimulatedSagaStore,
  VirtualClock,
  verifyStateMachineFormalProperties,
} from './deterministic-sim';

describe('Wave 7 Computational Prowess — Seeded DST (VOPR), 10,000-Trial Financial PBT & Formal FSM Proofs', () => {
  // ==========================================================================
  // 1. Seeded Deterministic Simulation Testing (FoundationDB / TigerBeetle VOPR)
  // ==========================================================================
  describe('Seeded VOPR DST: TransactionalOutboxCoordinator + DurableSagaRunner + Idempotency', () => {
    async function runOutboxSimulation(seed: number) {
      const prng = new SeededPrng(seed);
      const clock = new VirtualClock(1_700_000_000_000);
      const store = new SimulatedOutboxStore(prng, { reorderProbability: 0.5 });
      const coordinator = new TransactionalOutboxCoordinator(store, {
        clock: clock.now,
        baseRetryDelayMs: 500,
        maxRetryDelayMs: 8_000,
      });

      const deliveredOnce = new Map<string, number>();
      const totalMessages = 40;
      const permanentFailIds = new Set<string>(['msg-7', 'msg-19', 'msg-31']);

      for (let i = 0; i < totalMessages; i++) {
        const id = `msg-${i}`;
        await coordinator.enqueueEvent({
          id,
          businessId: `biz-${i % 4}`,
          aggregateType: 'invoice',
          aggregateId: `inv-${i}`,
          eventType: 'invoice.paid',
          payload: { amountCents: (i + 1) * 125 },
          maxAttempts: 4,
        });
        // Deterministic duplicate enqueue injection must be absorbed cleanly
        if (prng.chance(0.25)) {
          await coordinator.enqueueEvent({
            id,
            businessId: `biz-${i % 4}`,
            aggregateType: 'invoice',
            aggregateId: `inv-${i}`,
            eventType: 'invoice.paid',
            payload: { amountCents: (i + 1) * 125 },
            maxAttempts: 4,
          });
        }
      }

      // Advance virtual clock across 35 relay ticks under 45% transient publish failures
      for (let tick = 0; tick < 35; tick++) {
        await coordinator.relayBatch(async (env) => {
          if (permanentFailIds.has(env.id)) {
            throw new Error('PERMANENT_PROVIDER_500');
          }
          if (prng.chance(0.45)) {
            throw new Error('TRANSIENT_NETWORK_DROP');
          }
          deliveredOnce.set(env.id, (deliveredOnce.get(env.id) ?? 0) + 1);
        }, 12);
        clock.advance(4_000);
      }

      return {
        snapshot: store.snapshot(),
        deliveredOnce,
        transcript: store.transcript.join('|'),
        permanentFailIds,
      };
    }

    it('replays bit-for-bit deterministically from one 32-bit seed and achieves zero lost/duplicate deliveries', async () => {
      const seeds = [1337, 20261218, 999983];
      for (const seed of seeds) {
        const run1 = await runOutboxSimulation(seed);
        const run2 = await runOutboxSimulation(seed);

        // Bit-for-bit VOPR determinism
        expect(run1.transcript).toBe(run2.transcript);
        expect(run1.snapshot).toEqual(run2.snapshot);

        // Zero stuck messages: every message is either delivered or dead_letter
        const stuck = run1.snapshot.filter((m) => m.status === 'pending');
        expect(stuck).toEqual([]);

        // Every permanently failing message is dead-lettered at exactly maxAttempts
        for (const badId of run1.permanentFailIds) {
          const row = run1.snapshot.find((m) => m.id === badId);
          expect(row?.status).toBe('dead_letter');
          expect(row?.attempts).toBe(4);
          expect(run1.deliveredOnce.get(badId)).toBeUndefined();
        }

        // Every delivered message executed side effects AT MOST ONCE (exactly 1)
        for (const row of run1.snapshot) {
          if (row.status === 'delivered') {
            expect(run1.deliveredOnce.get(row.id)).toBe(1);
          }
        }
      }
    });

    it('DurableSagaRunner resumes mid-crash without re-executing completed steps and compensates in strict LIFO order', async () => {
      const prng = new SeededPrng(424242);
      for (let trial = 0; trial < 25; trial++) {
        const store = new SimulatedSagaStore();
        const runner = new DurableSagaRunner(store);
        const stepCount = 5;
        const crashStep = prng.nextInt(1, stepCount - 1);
        const executedLog: string[] = [];
        const compensatedLog: string[] = [];

        // Phase 1: simulate an abrupt crash mid-saga by failing at crashStep with compensation enabled
        let failOnce = true;
        const steps = Array.from({ length: stepCount }, (_, idx) => ({
          name: `step_${idx}`,
          execute: async () => {
            executedLog.push(`exec:${idx}`);
            if (idx === crashStep && failOnce) {
              failOnce = false;
              throw new Error(`CRASH_AT_${idx}`);
            }
            return { step: idx, ok: true };
          },
          compensate: async () => {
            compensatedLog.push(`comp:${idx}`);
          },
        }));

        const res1 = await runner.run({
          sagaId: `saga-lifo-${trial}`,
          businessId: 'biz-dst',
          sagaType: 'checkout',
          context: {},
          steps,
        });

        expect(res1.status).toBe('compensated');
        const expectedLifo = Array.from({ length: crashStep }, (_, k) => `comp:${crashStep - 1 - k}`);
        expect(compensatedLog).toEqual(expectedLifo);

        // Phase 2: crash-resume (pre-checkpointed steps 0..crashStep-1 skipped on resume!)
        const resumeStore = new SimulatedSagaStore();
        const resumeRunner = new DurableSagaRunner(resumeStore);
        await resumeStore.getOrCreateSaga({
          sagaId: `saga-resume-${trial}`,
          businessId: 'biz-dst',
          sagaType: 'invoice-settlement',
        });
        for (let k = 0; k < crashStep; k++) {
          await resumeStore.recordStepCompleted(`saga-resume-${trial}`, k, `step_${k}`, {
            cached: k,
          });
        }
        const resumeExec: number[] = [];
        const res2 = await resumeRunner.run({
          sagaId: `saga-resume-${trial}`,
          businessId: 'biz-dst',
          sagaType: 'invoice-settlement',
          context: {},
          steps: Array.from({ length: stepCount }, (_, idx) => ({
            name: `step_${idx}`,
            execute: async () => {
              resumeExec.push(idx);
              return { ran: idx };
            },
          })),
        });

        expect(res2.status).toBe('completed');
        expect(res2.skippedSteps.length).toBe(crashStep);
        expect(resumeExec).toEqual(
          Array.from({ length: stepCount - crashStep }, (_, j) => crashStep + j),
        );
      }
    });

    it('executeIdempotent guarantees at-most-once execution and fails closed on payload mutation conflicts', async () => {
      const store = new SimulatedIdempotencyStore();
      let sideEffectCalls = 0;

      const first = await executeIdempotent({
        store,
        businessId: 'biz-1',
        idempotencyKey: 'pay-key-001',
        payload: { invoiceId: 'inv-1', amountCents: 15000, currency: 'TTD' },
        handler: async () => {
          sideEffectCalls++;
          return { receiptId: 'rcpt-1', chargedCents: 15000 };
        },
      });
      expect(first.replayed).toBe(false);
      expect(sideEffectCalls).toBe(1);

      // Re-keyed JSON key order must produce identical canonical fingerprint & replay cleanly
      const replay = await executeIdempotent({
        store,
        businessId: 'biz-1',
        idempotencyKey: 'pay-key-001',
        payload: { currency: 'TTD', amountCents: 15000, invoiceId: 'inv-1' },
        handler: async () => {
          sideEffectCalls++;
          return { receiptId: 'rcpt-DUPLICATE', chargedCents: 15000 };
        },
      });
      expect(replay.replayed).toBe(true);
      expect(replay.response).toEqual(first.response);
      expect(sideEffectCalls).toBe(1);

      // Mutated payload with same idempotency key MUST fail closed with IDEMPOTENCY_PAYLOAD_CONFLICT
      await expect(
        executeIdempotent({
          store,
          businessId: 'biz-1',
          idempotencyKey: 'pay-key-001',
          payload: { invoiceId: 'inv-1', amountCents: 99999, currency: 'TTD' },
          handler: async () => {
            sideEffectCalls++;
            return { receiptId: 'rcpt-TAMPERED' };
          },
        }),
      ).rejects.toBeInstanceOf(IdempotencyConflictError);
      expect(sideEffectCalls).toBe(1);
    });
  });

  // ==========================================================================
  // 2. 10,000-Trial Property-Based Financial Conservation Proofs
  // ==========================================================================
  describe('10,000-Trial Property-Based Financial Conservation Proofs (commerce/money.ts)', () => {
    it('proves cent conservation, permutation invariance, rounding symmetry, and zero IEEE-754 drift across 10,000 seeded trials', () => {
      const prng = new SeededPrng(20261218);

      // Canonical IEEE-754 hazard spot checks
      expect(sumMoney([0.1, 0.2])).toBe(0.3);
      expect(lineAmount(3, 19.99)).toBe(59.97);
      expect(roundMoney(1.005)).toBe(1.01);
      expect(roundMoney(-1.005)).toBe(-1.01);

      for (let t = 0; t < 10_000; t++) {
        const itemCount = prng.nextInt(1, 6);
        const lineTotals: number[] = [];

        for (let k = 0; k < itemCount; k++) {
          const quantity = prng.nextInt(1, 20);
          const unitPrice = fromCents(prng.nextInt(1, 50_000));
          lineTotals.push(lineAmount(quantity, unitPrice));
        }

        // Commutativity / permutation invariance of sumMoney
        const forwardSum = sumMoney(lineTotals);
        const shuffledSum = sumMoney(prng.shuffle(lineTotals));
        expect(moneyEquals(forwardSum, shuffledSum)).toBe(true);

        // Rounding idempotency & odd symmetry
        expect(roundMoney(roundMoney(forwardSum))).toBe(roundMoney(forwardSum));
        expect(roundMoney(-forwardSum)).toBe(-roundMoney(forwardSum));

        // Document amounts conservation: total = subtotal + tax - discount (exact in cents)
        const taxRate = prng.pick([0, 7.5, 12.5, 15]);
        const discountType = prng.pick(['PERCENT', 'FIXED'] as const);
        const discountValue =
          discountType === 'PERCENT'
            ? prng.nextInt(0, 30)
            : fromCents(prng.nextInt(0, Math.max(1, toCents(forwardSum))));

        const doc = computeDocumentAmounts({
          lines: lineTotals,
          taxRate,
          discountType,
          discountValue,
        });

        expect(toCents(doc.subtotal)).toBe(toCents(forwardSum));
        const expectedTax = percentOf(doc.subtotal, taxRate);
        expect(toCents(doc.taxAmount)).toBe(toCents(expectedTax));
        expect(toCents(doc.total)).toBe(
          toCents(doc.subtotal) + toCents(doc.taxAmount) - toCents(doc.discountAmount),
        );

        // Payment conservation law (for non-negative totals): paid + remaining - overpaid === total
        if (doc.total >= 0) {
          const paid = fromCents(prng.nextInt(0, toCents(doc.total) + 5_000));
          const rem = remainingMoney(doc.total, paid);
          const over = overpaidMoney(doc.total, paid);
          expect(rem).toBeGreaterThanOrEqual(0);
          expect(over).toBeGreaterThanOrEqual(0);
          expect(toCents(rem) > 0 && toCents(over) > 0).toBe(false);
          expect(toCents(paid) + toCents(rem) - toCents(over)).toBe(toCents(doc.total));
        }
      }
    });
  });

  // ==========================================================================
  // 3. Exhaustive Formal Finite-State Machine Safety & Liveness Proofs (TLA+ style)
  // ==========================================================================
  describe('Exhaustive Formal FSM Verification: Safety, Reachability & Liveness', () => {
    it('formally verifies INVOICE_STATE_MACHINE safety, reachability, and liveness', () => {
      const events: InvoiceLifecycleEvent[] = [
        'SEND',
        'MARK_OVERDUE',
        'RECORD_PARTIAL_PAYMENT',
        'RECORD_FULL_PAYMENT',
        'ISSUE_FULL_REFUND',
        'VOID',
      ];
      const contexts: InvoiceTransitionContext[] = [
        { invoiceTotalCents: 0, verifiedNetPaidCents: 0, hasLineItems: false, authorizedActor: false },
        { invoiceTotalCents: 10000, verifiedNetPaidCents: 0, hasLineItems: true, authorizedActor: true },
        { invoiceTotalCents: 10000, verifiedNetPaidCents: 4000, hasLineItems: true, authorizedActor: true },
        { invoiceTotalCents: 10000, verifiedNetPaidCents: 10000, hasLineItems: true, authorizedActor: true },
      ];
      const report = verifyStateMachineFormalProperties(INVOICE_STATE_MACHINE, events, contexts);
      expect(report.ok).toBe(true);
      expect(report.terminalEscapes).toEqual([]);
      expect(report.unreachableStates).toEqual([]);
      expect(report.deadlockedNonTerminalStates).toEqual([]);
      expect(report.checkedTransitions).toBe(7 * events.length * contexts.length);
    });

    it('formally verifies BOOKING_STATE_MACHINE safety, reachability, and liveness', () => {
      const events: BookingLifecycleEvent[] = [
        'CONFIRM',
        'CHECK_IN',
        'COMPLETE',
        'CANCEL',
        'MARK_NO_SHOW',
      ];
      const contexts: BookingTransitionContext[] = [
        { slotConflictFree: false, depositSatisfied: false },
        { slotConflictFree: true, depositSatisfied: true },
      ];
      const report = verifyStateMachineFormalProperties(BOOKING_STATE_MACHINE, events, contexts);
      expect(report.ok).toBe(true);
      expect(report.terminalEscapes).toEqual([]);
      expect(report.unreachableStates).toEqual([]);
      expect(report.deadlockedNonTerminalStates).toEqual([]);
    });

    it('formally verifies APPROVAL_STATE_MACHINE safety, reachability, and liveness', () => {
      const events: ApprovalLifecycleEvent[] = ['APPROVE', 'REJECT', 'EXPIRE', 'EXECUTE'];
      const contexts: ApprovalTransitionContext[] = [
        { requesterId: 'u1', actorId: '', actorAuthorized: false, expired: false },
        { requesterId: 'u1', actorId: 'u2', actorAuthorized: true, expired: false },
        { requesterId: 'u1', actorId: 'u2', actorAuthorized: true, expired: true },
      ];
      const report = verifyStateMachineFormalProperties(APPROVAL_STATE_MACHINE, events, contexts);
      expect(report.ok).toBe(true);
      expect(report.terminalEscapes).toEqual([]);
      expect(report.unreachableStates).toEqual([]);
      expect(report.deadlockedNonTerminalStates).toEqual([]);
    });

    it('negative control: verifier fails closed on unreachable and deadlocked non-terminal states', () => {
      const broken = createStateMachine<'START' | 'TRAP' | 'ORPHAN' | 'DONE', 'GO' | 'STUCK', Record<string, never>>({
        name: 'BrokenMachine',
        initial: 'START',
        states: ['START', 'TRAP', 'ORPHAN', 'DONE'],
        terminalStates: ['DONE'],
        transitions: [
          { from: 'START', event: 'GO', to: 'DONE' },
          { from: 'START', event: 'STUCK', to: 'TRAP' },
        ],
      });
      const report = verifyStateMachineFormalProperties(broken, ['GO', 'STUCK'], [{}]);
      expect(report.ok).toBe(false);
      expect(report.unreachableStates).toEqual(['ORPHAN']);
      expect(report.deadlockedNonTerminalStates).toContain('TRAP');
      expect(report.deadlockedNonTerminalStates).toContain('ORPHAN');
    });
  });
});
