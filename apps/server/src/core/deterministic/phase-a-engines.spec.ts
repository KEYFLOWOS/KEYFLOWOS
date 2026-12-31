import { describe, expect, it } from 'vitest';
import {
  APPROVAL_STATE_MACHINE,
  BOOKING_STATE_MACHINE,
  calculateEoqReorder,
  checkProperty,
  computeInvoiceBalance,
  createStateMachine,
  DeterministicImpactGraph,
  DISCOUNT_AND_REFUND_POLICY,
  evaluatePolicy,
  forecastHoltWinters,
  INVOICE_STATE_MACHINE,
  LLM_ESCALATION_POLICY,
  segmentCustomersRfm,
  simulateCashflowRunway,
  solveDispatchSchedule,
  type DispatchJob,
  type DispatchWorker,
  type InvoiceLifecycleEvent,
  type InvoiceLifecycleState,
} from '@keyflow/shared';

describe('Computational Capability Atlas — Phase A Deterministic Engines & Property Proofs', () => {
  describe('CCA-001 / E01: Declarative State Machine Kernel', () => {
    it('blocks illegal DRAFT -> PAID and PAID without verified payment (negative control)', () => {
      const directPaid = INVOICE_STATE_MACHINE.transition('DRAFT', 'RECORD_FULL_PAYMENT', {
        invoiceTotalCents: 10000,
        verifiedNetPaidCents: 10000,
      });
      expect(directPaid.allowed).toBe(false);
      expect(directPaid.code).toBe('ILLEGAL_TRANSITION');

      const unpaidGuard = INVOICE_STATE_MACHINE.transition('SENT', 'RECORD_FULL_PAYMENT', {
        invoiceTotalCents: 10000,
        verifiedNetPaidCents: 5000,
      });
      expect(unpaidGuard.allowed).toBe(false);
      expect(unpaidGuard.code).toBe('GUARD_FAILED');

      const verifiedPaid = INVOICE_STATE_MACHINE.transition('SENT', 'RECORD_FULL_PAYMENT', {
        invoiceTotalCents: 10000,
        verifiedNetPaidCents: 10000,
      });
      expect(verifiedPaid.allowed).toBe(true);
      expect(verifiedPaid.to).toBe('PAID');
      expect(verifiedPaid.sideEffects).toContain('ledger:post_payment');
    });

    it('enforces terminal-state immutability and valid booking/approval lifecycles', () => {
      const voidToSent = INVOICE_STATE_MACHINE.transition('VOID', 'SEND', {
        invoiceTotalCents: 5000,
        verifiedNetPaidCents: 0,
      });
      expect(voidToSent.allowed).toBe(false);
      expect(voidToSent.code).toBe('TERMINAL_STATE');

      const bookingConflict = BOOKING_STATE_MACHINE.transition('PENDING', 'CONFIRM', {
        slotConflictFree: false,
      });
      expect(bookingConflict.allowed).toBe(false);
      expect(bookingConflict.code).toBe('GUARD_FAILED');

      const approvalExpired = APPROVAL_STATE_MACHINE.transition('APPROVED', 'EXECUTE', {
        requesterId: 'u1',
        actorId: 'u2',
        actorAuthorized: true,
        expired: true,
      });
      expect(approvalExpired.allowed).toBe(false);
      expect(approvalExpired.code).toBe('GUARD_FAILED');

      // INV-SM-03 (AUDIT-P0-WAVE-1): separation of duties — requester may NEVER self-approve.
      const selfApproval = APPROVAL_STATE_MACHINE.transition('PENDING', 'APPROVE', {
        requesterId: 'u1',
        actorId: 'u1',
        actorAuthorized: true,
        expired: false,
      });
      expect(selfApproval.allowed).toBe(false);
      expect(selfApproval.code).toBe('GUARD_FAILED');

      const paddedSelfApproval = APPROVAL_STATE_MACHINE.transition('PENDING', 'APPROVE', {
        requesterId: 'u1',
        actorId: '  u1  ',
        actorAuthorized: true,
        expired: false,
      });
      expect(paddedSelfApproval.allowed).toBe(false);
      expect(paddedSelfApproval.code).toBe('GUARD_FAILED');

      const independentApproval = APPROVAL_STATE_MACHINE.transition('PENDING', 'APPROVE', {
        requesterId: 'u1',
        actorId: 'u2',
        actorAuthorized: true,
        expired: false,
      });
      expect(independentApproval.allowed).toBe(true);
      expect(independentApproval.to).toBe('APPROVED');
    });

    it('rejects malformed machine definitions with outgoing terminal transitions', () => {
      expect(() =>
        createStateMachine({
          name: 'BrokenMachine',
          initial: 'A',
          states: ['A', 'B'],
          terminalStates: ['B'],
          transitions: [{ from: 'B', event: 'REOPEN', to: 'A' }],
        }),
      ).toThrow(/terminal state/);
    });

    it('[PROPERTY 1000 trials] INV-SM-01 & INV-SM-02 hold over random invoice transition sequences', () => {
      const states: InvoiceLifecycleState[] = [
        'DRAFT',
        'SENT',
        'OVERDUE',
        'PARTIALLY_PAID',
        'PAID',
        'VOID',
        'REFUNDED',
      ];
      const events: InvoiceLifecycleEvent[] = [
        'SEND',
        'MARK_OVERDUE',
        'RECORD_PARTIAL_PAYMENT',
        'RECORD_FULL_PAYMENT',
        'ISSUE_FULL_REFUND',
        'VOID',
      ];

      const summary = checkProperty(
        (rng) => ({
          state: rng.pick(states),
          event: rng.pick(events),
          invoiceTotalCents: rng.int(0, 500000),
          verifiedNetPaidCents: rng.int(0, 500000),
        }),
        (s) => {
          const res = INVOICE_STATE_MACHINE.transition(s.state, s.event, {
            invoiceTotalCents: s.invoiceTotalCents,
            verifiedNetPaidCents: s.verifiedNetPaidCents,
          });
          if (INVOICE_STATE_MACHINE.isTerminal(s.state)) {
            expect(res.allowed).toBe(false);
            expect(res.code).toBe('TERMINAL_STATE');
          }
          if (res.allowed && res.to === 'PAID') {
            expect(s.invoiceTotalCents).toBeGreaterThan(0);
            expect(s.verifiedNetPaidCents).toBeGreaterThanOrEqual(s.invoiceTotalCents);
          }
        },
        { trials: 1000, seed: 1001, name: 'invoice-sm-invariants' },
      );
      expect(summary.passed).toBe(true);
    });
  });

  describe('CCA-003 / E03: Declarative Policy-as-Code Kernel', () => {
    it('enforces fail-closed default deny, escalation ceilings, and LC-D40a LLM escalation guard', () => {
      expect(
        evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, { action: 'unknown_op' }).decision,
      ).toBe('deny');

      const staffBigRefund = evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, {
        action: 'refund',
        amount: 750,
        actorRole: 'STAFF',
      });
      expect(staffBigRefund.decision).toBe('escalate');
      expect(staffBigRefund.escalationTier).toBe(3);

      const staffSmallRefund = evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, {
        action: 'refund',
        amount: 250,
        actorRole: 'STAFF',
      });
      expect(staffSmallRefund.decision).toBe('allow');

      expect(
        evaluatePolicy(LLM_ESCALATION_POLICY, { mechanism: 'MECH:M03' }).decision,
      ).toBe('allow');
      expect(
        evaluatePolicy(LLM_ESCALATION_POLICY, { mechanism: 'MECH:M11', llmJustification: 'too short' }).decision,
      ).toBe('deny');
      expect(
        evaluatePolicy(LLM_ESCALATION_POLICY, {
          mechanism: 'MECH:M11',
          llmJustification: 'Free-form ambiguous customer email requires natural language intent extraction',
        }).decision,
      ).toBe('allow');
    });

    it('[PROPERTY 500 trials] INV-POL-01 & INV-POL-02: deterministic replay & invalid discounts denied', () => {
      checkProperty(
        (rng) => ({
          action: rng.pick(['discount', 'refund', 'wire_transfer']),
          discountPct: rng.int(-50, 150),
          amount: rng.int(-100, 5000),
          actorRole: rng.pick(['OWNER', 'ADMIN', 'STAFF', 'GUEST']),
        }),
        (fact) => {
          const r1 = evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, fact);
          const r2 = evaluatePolicy(DISCOUNT_AND_REFUND_POLICY, fact);
          expect(r1).toEqual(r2);
          if (fact.discountPct < 0 || fact.discountPct > 100) {
            expect(r1.decision).toBe('deny');
          }
          if (fact.action === 'wire_transfer' && fact.discountPct >= 0 && fact.discountPct <= 100) {
            expect(r1.decision).toBe('deny');
          }
        },
        { trials: 500, seed: 2002, name: 'policy-determinism-and-bounds' },
      );
    });
  });

  describe('CCA-005: Exact Integer-Cent Financial Conservation (invoice-balance.ts)', () => {
    it('[PROPERTY 1000 trials] INV-FIN-01 & INV-FIN-02: exact cent conservation across random payment/refund streams', () => {
      checkProperty(
        (rng) => {
          const totalCents = rng.int(100, 250000);
          const paymentCount = rng.int(0, 8);
          const payments = Array.from({ length: paymentCount }, () => ({
            amount: Number((rng.int(1, 80000) / 100).toFixed(2)),
            status: rng.pick(['SUCCESSFUL', 'REFUNDED', 'PENDING', 'FAILED']),
          }));
          return { total: Number((totalCents / 100).toFixed(2)), payments };
        },
        ({ total, payments }) => {
          const bal = computeInvoiceBalance(total, payments);
          const netCents = Math.round(bal.net * 100);
          const paidCents = Math.round(bal.paid * 100);
          const refundedCents = Math.round(bal.refunded * 100);
          const remainingCents = Math.round(bal.remaining * 100);
          const totalCents = Math.round(bal.total * 100);

          expect(netCents).toBe(paidCents - refundedCents);
          if (!bal.isOverpaid) {
            expect(netCents + remainingCents).toBe(totalCents);
          } else {
            expect(remainingCents).toBe(0);
          }
        },
        { trials: 1000, seed: 3003, name: 'invoice-financial-conservation' },
      );
    });
  });

  describe('CCA-004 / E04: Multi-Constraint Scheduler Property Proofs', () => {
    it('[PROPERTY 500 trials] INV-SCHED-01..03: zero overlapping slots, 100% skill/territory/window/cap invariants', () => {
      const skillPool = ['hvac', 'electrical', 'plumbing', 'dental', 'styling'];
      const zones = ['north', 'south', 'east', 'west'];

      checkProperty(
        (rng) => {
          const workerCount = rng.int(1, 5);
          const workers: DispatchWorker[] = Array.from({ length: workerCount }, (_, idx) => {
            const availStart = rng.int(420, 540);
            const availEnd = rng.int(840, 1080);
            return {
              id: `w-${idx}`,
              skills: rng.subset(skillPool, 1, 3),
              territories: rng.subset(zones, 1, 3),
              availability: [{ startMinute: availStart, endMinute: availEnd }],
              maxJobs: rng.int(1, 4),
              maxMinutes: rng.int(60, 360),
            };
          });
          const jobCount = rng.int(1, 10);
          const jobs: DispatchJob[] = Array.from({ length: jobCount }, (_, idx) => {
            const start = rng.int(420, 960);
            const dur = rng.int(30, 120);
            return {
              id: `j-${idx}`,
              requiredSkills: rng.subset(skillPool, 1, 2),
              territory: rng.pick(zones),
              window: { startMinute: start, endMinute: start + dur },
              priority: rng.int(0, 10),
            };
          });
          return { workers, jobs };
        },
        ({ workers, jobs }) => {
          const res = solveDispatchSchedule(workers, jobs);
          const workerMap = new Map(workers.map((w) => [w.id, w]));
          const jobMap = new Map(jobs.map((j) => [j.id, j]));

          expect(res.assignments.length + res.unassigned.length).toBe(jobs.length);

          const byWorker = new Map<string, Array<{ startMinute: number; endMinute: number }>>();
          for (const a of res.assignments) {
            const w = workerMap.get(a.workerId)!;
            const j = jobMap.get(a.jobId)!;
            // Skill & territory invariants
            for (const req of j.requiredSkills) expect(w.skills).toContain(req);
            if (j.territory) expect(w.territories).toContain(j.territory);
            // Availability invariant
            const fitsAvail = w.availability.some(
              (av) => av.startMinute <= a.window.startMinute && av.endMinute >= a.window.endMinute,
            );
            expect(fitsAvail).toBe(true);
            // Non-overlap invariant
            const slots = byWorker.get(w.id) ?? [];
            for (const prev of slots) {
              const overlaps = prev.startMinute < a.window.endMinute && a.window.startMinute < prev.endMinute;
              expect(overlaps).toBe(false);
            }
            slots.push(a.window);
            byWorker.set(w.id, slots);
          }
          // Capacity invariants
          for (const w of workers) {
            const util = res.workerUtilization[w.id];
            expect(util.jobs).toBeLessThanOrEqual(w.maxJobs);
            if (w.maxMinutes !== undefined) expect(util.minutes).toBeLessThanOrEqual(w.maxMinutes);
          }
        },
        { trials: 500, seed: 4004, name: 'dispatch-scheduler-invariants' },
      );
    });
  });

  describe('CCA-006 / E05: Seasonal Holt-Winters, EOQ Safety Stock & RFM', () => {
    it('captures seasonal peaks with Holt-Winters, computes finite EOQ, and partitions RFM customers', () => {
      // 2 seasonal cycles of length 4: Q1 low, Q2 mid, Q3 mid, Q4 peak
      const seasonalSeries = [100, 120, 130, 200, 110, 130, 140, 215];
      const hw = forecastHoltWinters(seasonalSeries, 4, 4);
      expect(hw.forecast).toHaveLength(4);
      expect(hw.forecast[3]).toBeGreaterThan(hw.forecast[0]);

      const eoq = calculateEoqReorder({
        annualDemand: 3650,
        orderingCost: 150,
        holdingCostPerUnit: 12,
        leadTimeDays: 7,
        dailyDemandStdDev: 3,
      });
      expect(eoq.economicOrderQuantity).toBeGreaterThan(0);
      expect(eoq.safetyStock).toBeGreaterThan(0);
      expect(eoq.reorderPoint).toBeGreaterThan(70);

      const rfm = segmentCustomersRfm([
        { id: 'c-vip', recencyDays: 2, frequency: 20, monetary: 15000 },
        { id: 'c-loyal', recencyDays: 10, frequency: 12, monetary: 6000 },
        { id: 'c-new', recencyDays: 3, frequency: 1, monetary: 200 },
        { id: 'c-risk', recencyDays: 120, frequency: 10, monetary: 8000 },
        { id: 'c-cold', recencyDays: 240, frequency: 1, monetary: 100 },
      ]);
      expect(rfm).toHaveLength(5);
      expect(rfm.find((c) => c.id === 'c-vip')?.segment).toBe('CHAMPION');
      expect(rfm.find((c) => c.id === 'c-cold')?.segment).toBe('DORMANT');
    });
  });

  describe('CCA-007 / E06a: Monte Carlo Cashflow Runway Simulator', () => {
    it('[PROPERTY 200 trials] INV-SIM-01..03: quantile ordering, [0,1] bounds, reproducibility, cash monotonicity', () => {
      checkProperty(
        (rng) => ({
          startingCash: rng.int(1000, 100000),
          monthlyRevenueMean: rng.int(5000, 80000),
          monthlyRevenueVolatility: Number(rng.float(0.05, 0.5).toFixed(2)),
          monthlyExpenseMean: rng.int(5000, 80000),
          horizonMonths: rng.int(1, 12),
          seed: rng.int(1, 999999),
        }),
        (cfg) => {
          const r1 = simulateCashflowRunway({ ...cfg, iterations: 200 });
          const r2 = simulateCashflowRunway({ ...cfg, iterations: 200 });
          expect(r1).toEqual(r2);
          expect(r1.endingCash.p10).toBeLessThanOrEqual(r1.endingCash.p25);
          expect(r1.endingCash.p25).toBeLessThanOrEqual(r1.endingCash.p50);
          expect(r1.endingCash.p50).toBeLessThanOrEqual(r1.endingCash.p75);
          expect(r1.endingCash.p75).toBeLessThanOrEqual(r1.endingCash.p90);
          expect(r1.cashCrunchProbability).toBeGreaterThanOrEqual(0);
          expect(r1.cashCrunchProbability).toBeLessThanOrEqual(1);

          const richer = simulateCashflowRunway({
            ...cfg,
            startingCash: cfg.startingCash + 50000,
            iterations: 200,
          });
          expect(richer.cashCrunchProbability).toBeLessThanOrEqual(r1.cashCrunchProbability);
        },
        { trials: 200, seed: 5005, name: 'monte-carlo-cashflow-invariants' },
      );
    });

    it('rejects invalid volatility or iteration count (negative control)', () => {
      expect(() =>
        simulateCashflowRunway({
          startingCash: 1000,
          monthlyRevenueMean: 5000,
          monthlyRevenueVolatility: -0.1,
          monthlyExpenseMean: 4000,
          horizonMonths: 3,
        }),
      ).toThrow();
    });
  });

  describe('CCA-008 / E07 & CCA-014 / E10a: Impact Graph Property Proof & Runner Negative Control', () => {
    it('[PROPERTY 300 trials] INV-GRAPH-01: topological sort respects every directed edge on random DAGs', () => {
      checkProperty(
        (rng) => {
          const n = rng.int(2, 10);
          const nodes = Array.from({ length: n }, (_, i) => `n${i}`);
          const edges: Array<{ from: string; to: string }> = [];
          for (let i = 0; i < n; i++) {
            for (let j = i + 1; j < n; j++) {
              if (rng.bool(0.35)) edges.push({ from: nodes[i], to: nodes[j] });
            }
          }
          return { nodes, edges };
        },
        ({ nodes, edges }) => {
          const g = new DeterministicImpactGraph(edges, nodes);
          const topo = g.topologicalSort();
          expect(topo.hasCycle).toBe(false);
          const pos = new Map(topo.order.map((id, i) => [id, i]));
          for (const e of edges) {
            const fromPos = pos.get(e.from);
            const toPos = pos.get(e.to);
            expect(fromPos).toBeDefined();
            expect(toPos).toBeDefined();
            expect(fromPos ?? -1).toBeLessThan(toPos ?? -1);
          }
        },
        { trials: 300, seed: 6006, name: 'dag-topological-order' },
      );
    });

    it('checkProperty throws structured counterexample with seed on falsified invariant (negative control)', () => {
      expect(() =>
        checkProperty(
          (rng) => rng.int(1, 100),
          (n) => n < 50,
          { trials: 100, seed: 777, name: 'deliberate-fail' },
        ),
      ).toThrow(/PROPERTY_FALSIFIED\[deliberate-fail\] seed=777/);
    });
  });
});
