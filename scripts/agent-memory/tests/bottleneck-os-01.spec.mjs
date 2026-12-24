import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  detectChangePoints,
  logGamma,
  rankFlakeWaste,
  regularizedIncompleteBeta,
  studentTTwoSidedPValue,
  welchTwoSampleTest,
} from '../../ci/otava-change-point.mjs';
import {
  AUTONOMY_TIERS,
  assertExhaustiveDisjointPartition,
  computeQueueingMetrics,
  evaluateVelocityBounds,
  planBottleneckRemediation,
  planGrahamLptShards,
  rankPullRequestsByRisk,
  stepPiAdmissionController,
  verifyBottleneckLedgerFile,
} from '../../ci/bottleneck-os-engine.mjs';
import {
  findUnmergeableHeadOfLineEntries,
  planQueueHygieneActions,
} from '../../orchestration/merge-queue-hygiene.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

describe('BOTTLENECK-OS-01 / Component 6: Deterministic Otava Change-Point & SPRT Waste', () => {
  it('computes accurate logGamma, incomplete beta, and Student-t two-sided p-values', () => {
    // Gamma(5) = 24 -> ln(24) ~= 3.17805383
    assert.ok(Math.abs(logGamma(5) - Math.log(24)) < 1e-12);
    // Gamma(0.5) = sqrt(pi)
    assert.ok(Math.abs(logGamma(0.5) - 0.5 * Math.log(Math.PI)) < 1e-12);
    // Symmetric I_{0.5}(a, a) == 0.5
    assert.ok(Math.abs(regularizedIncompleteBeta(0.5, 4, 4) - 0.5) < 1e-12);
    // Student-t df=10, t=2.228139 -> two-sided p ~= 0.05
    const p = studentTTwoSidedPValue(2.228139, 10);
    assert.ok(Math.abs(p - 0.05) < 1e-4, `Expected p ~= 0.05, got ${p}`);
  });

  it('NC-CPD-DETERMINISTIC-NO-FALSE-POSITIVES: stationary deterministic oscillation yields 0 false change points', () => {
    // Deterministic bounded jitter around 100s (+/- 2%) over 60 runs
    const stationary = Array.from({ length: 60 }, (_, i) => {
      const wave = Math.sin(i * 1.7) * 1.4 + Math.cos(i * 0.9) * 0.8;
      return Number((100 + wave).toFixed(3));
    });
    const r1 = detectChangePoints(stationary);
    const r2 = detectChangePoints(stationary);
    assert.deepEqual(r1, r2, 'Detector must be 100% deterministic (zero PRNG)');
    assert.equal(r1.changePoints.length, 0, 'Stationary noise must yield 0 false change points');
  });

  it('localizes an injected +25% step regression at the exact commit index', () => {
    const before = Array.from({ length: 20 }, (_, i) => 200 + Math.sin(i * 1.3) * 2.5);
    const after = Array.from({ length: 20 }, (_, i) => 250 + Math.cos(i * 1.1) * 2.5);
    const series = [...before, ...after];
    const res = detectChangePoints(series);
    assert.equal(res.changePoints.length, 1);
    assert.equal(res.changePoints[0].index, 20);
    assert.equal(res.changePoints[0].direction, 'REGRESSION');
    assert.ok(res.changePoints[0].relativeChangePct >= 23 && res.changePoints[0].relativeChangePct <= 27);
    assert.ok(res.changePoints[0].pValue < 1e-6);
  });

  it('catches a rapidly reverted regression spike via overlapping sliding windows', () => {
    // 25 baseline runs -> 6 regressed runs (+30%) -> 25 baseline runs
    const base1 = Array.from({ length: 25 }, (_, i) => 100 + (i % 3) * 0.5);
    const spike = Array.from({ length: 6 }, (_, i) => 132 + (i % 2) * 0.5);
    const base2 = Array.from({ length: 25 }, (_, i) => 100 + (i % 3) * 0.5);
    const res = detectChangePoints([...base1, ...spike, ...base2], { windowSize: 20 });
    assert.equal(res.changePoints.length, 2, 'Should catch both regression onset and revert');
    assert.equal(res.changePoints[0].index, 25);
    assert.equal(res.changePoints[0].direction, 'REGRESSION');
    assert.equal(res.changePoints[1].index, 31);
    assert.equal(res.changePoints[1].direction, 'IMPROVEMENT');
  });

  it('suppresses tiny <5% shifts even when statistically significant (anti-noise effect-size filter)', () => {
    const s = [
      ...Array.from({ length: 20 }, () => 100.0),
      ...Array.from({ length: 20 }, () => 101.5), // +1.5% only -> p=0, but below 5% minMagnitude
    ];
    const w = welchTwoSampleTest(s, 0, 20, 40);
    assert.equal(w.pValue, 0);
    const res = detectChangePoints(s, { minMagnitude: 0.05 });
    assert.equal(res.changePoints.length, 0, 'Must suppress sub-5% operational jitter');
  });

  it('ranks flaky suites by expected wasted runner-minutes per week with Wald SPRT', () => {
    const { ranked } = rankFlakeWaste([
      { suite: 'healthy.spec.ts', failures: 0, totalRuns: 100, runsPerWeek: 80, retryBlastMinutes: 20 },
      { suite: 'ges15-clock.test.ts', failures: 6, totalRuns: 50, runsPerWeek: 60, retryBlastMinutes: 22 },
      { suite: 'minor-flake.test.ts', failures: 3, totalRuns: 40, runsPerWeek: 10, retryBlastMinutes: 5 },
    ]);
    assert.equal(ranked[0].suite, 'ges15-clock.test.ts');
    assert.equal(ranked[0].sprtDecision, 'FLAKY_CONFIRMED');
    assert.ok(ranked[0].wastedRunnerMinutesPerWeek > 100);
    assert.equal(ranked[2].suite, 'healthy.spec.ts');
    assert.equal(ranked[2].sprtDecision, 'HEALTHY_CONFIRMED');
  });
});

describe('BOTTLENECK-OS-01 / Component 1: Little/Kingman Queueing & PI Admission Control', () => {
  it('reproduces runner starvation (rho > 1, queue wait -> Inf) under 41 jobs/PR saturation', () => {
    const saturated = computeQueueingMetrics({
      runnerCap: 20,
      arrivalRatePrPerHr: 8,
      jobsPerPr: 41,
      meanServiceSec: 250,
    });
    assert.equal(saturated.saturated, true);
    assert.ok(saturated.utilizationRho > 1.0);
    assert.equal(saturated.queueWaitRatio, 1);

    const healthy = computeQueueingMetrics({
      runnerCap: 20,
      arrivalRatePrPerHr: 8,
      jobsPerPr: 14,
      meanServiceSec: 180,
    });
    assert.equal(healthy.saturated, false);
    assert.equal(healthy.stable, true);
    assert.ok(healthy.utilizationRho < 0.75);
    assert.ok(healthy.queueWaitRatio < 0.2);
  });

  it('NC-BOS-ADMIT-PRIORITY: throttles normal PRs when rho > 0.75 while preempting MAIN_RED_FIX and SECURITY_CRITICAL', () => {
    const normal = stepPiAdmissionController({
      currentWipCap: 8,
      rho: 1.15,
      prevError: -0.2,
      prPriority: 'NORMAL',
    });
    assert.equal(normal.throttleNormalAdmissions, true);
    assert.equal(normal.admitImmediately, false);
    assert.ok(normal.nextWipCap < 8, 'PI controller must shrink WIP cap under overload');

    const redFix = stepPiAdmissionController({
      currentWipCap: 8,
      rho: 1.15,
      prevError: -0.2,
      prPriority: 'MAIN_RED_FIX',
    });
    assert.equal(redFix.admitImmediately, true);
    assert.match(redFix.reason, /PRIORITY_PREEMPT/);

    const secFix = stepPiAdmissionController({
      currentWipCap: 8,
      rho: 1.4,
      prevError: -0.5,
      prPriority: 'SECURITY_CRITICAL',
    });
    assert.equal(secFix.admitImmediately, true);
  });
});

describe('BOTTLENECK-OS-01 / Component 3: Graham LPT Sharding & Exhaustive Partition Proof', () => {
  it('balances skewed test suites within Graham bound (4/3 - 1/(3m)) and assigns p90 prior to unseen files', () => {
    const files = [
      'a.spec.ts', 'b.spec.ts', 'c.spec.ts', 'd.spec.ts',
      'e.spec.ts', 'f.spec.ts', 'g.spec.ts', 'h.spec.ts',
      'new-unseen.spec.ts',
    ];
    const timings = {
      'a.spec.ts': 120_000,
      'b.spec.ts': 115_000,
      'c.spec.ts': 90_000,
      'd.spec.ts': 85_000,
      'e.spec.ts': 45_000,
      'f.spec.ts': 40_000,
      'g.spec.ts': 25_000,
      'h.spec.ts': 20_000,
    };
    const plan = planGrahamLptShards(files, timings, 4);
    assert.equal(plan.fileCount, files.length);
    assert.equal(plan.grahamBoundRatio, 1.25);
    assert.ok(plan.skewRatio <= plan.grahamBoundRatio, `Skew ${plan.skewRatio} exceeded Graham bound 1.25`);
    assert.ok(plan.p90PriorMs >= 115_000, 'New unseen test must receive pessimistic p90 prior');

    const check = assertExhaustiveDisjointPartition(files, plan.shards);
    assert.equal(check.ok, true);
    assert.equal(check.count, files.length);
  });

  it('NC-LPT-EXHAUSTIVE-PARTITION: fails closed on missing, duplicated, or phantom test files', () => {
    const files = ['a.spec.ts', 'b.spec.ts', 'c.spec.ts'];
    assert.throws(
      () => assertExhaustiveDisjointPartition(files, [{ files: ['a.spec.ts'] }, { files: ['b.spec.ts'] }]),
      /missing=1/,
    );
    assert.throws(
      () => assertExhaustiveDisjointPartition(files, [{ files: ['a.spec.ts', 'b.spec.ts'] }, { files: ['b.spec.ts', 'c.spec.ts'] }]),
      /duplicates=1/,
    );
    assert.throws(
      () => assertExhaustiveDisjointPartition(files, [{ files: ['a.spec.ts', 'b.spec.ts'] }, { files: ['c.spec.ts', 'ghost.spec.ts'] }]),
      /unexpected=1/,
    );
  });
});

describe('BOTTLENECK-OS-01 / Component 5: PRioritize Risk Ranking & 2-Poll HoL UNMERGEABLE Guard', () => {
  it('NC-MQ-STARVATION-FREE: prioritizes low-risk PRs first while aging ensures old large PRs cannot starve', () => {
    const freshBatch = rankPullRequestsByRisk([
      { number: 201, filesTouched: 30, priorFailRate: 0.4, touchesSharedFoundation: true, fileOverlapDegree: 2, waitHours: 0 },
      { number: 202, filesTouched: 2, priorFailRate: 0.0, touchesSharedFoundation: false, fileOverlapDegree: 0, waitHours: 0 },
    ]);
    assert.equal(freshBatch[0].number, 202, 'Small low-risk PR must leapfrog large risky PR when fresh');

    const agedBatch = rankPullRequestsByRisk([
      { number: 201, filesTouched: 30, priorFailRate: 0.4, touchesSharedFoundation: true, fileOverlapDegree: 2, waitHours: 48 },
      { number: 202, filesTouched: 2, priorFailRate: 0.0, touchesSharedFoundation: false, fileOverlapDegree: 0, waitHours: 0 },
    ]);
    assert.equal(agedBatch[0].number, 201, 'Aging factor must guarantee starvation freedom for waited PRs');
  });

  it('NC-MQ-HOL-HYSTERESIS: ignores UNKNOWN mergeability and requires 2 consecutive polls before confirming HoL UNMERGEABLE dequeue', () => {
    const entries = [
      { id: 'MQE_1', position: 1, state: 'UNMERGEABLE', pullRequest: { id: 'PR_1', number: 1043, mergeable: 'CONFLICTING' } },
      { id: 'MQE_2', position: 2, state: 'AWAITING_CHECKS', pullRequest: { id: 'PR_2', number: 746, mergeable: 'UNKNOWN' } },
      { id: 'MQE_3', position: 3, state: 'QUEUED', pullRequest: { id: 'PR_3', number: 1154, mergeable: 'MERGEABLE' } },
    ];

    // Poll 1: candidate recorded, ZERO confirmed dequeues yet
    const poll1 = findUnmergeableHeadOfLineEntries({ queueEntries: entries, priorUnmergeableIds: [], requireTwoPolls: true });
    assert.equal(poll1.candidates.length, 1);
    assert.equal(poll1.candidates[0].prNumber, 1043);
    assert.equal(poll1.confirmed.length, 0, 'First poll alone must NOT trigger dequeue');

    // Poll 2: MQE_1 still UNMERGEABLE -> now confirmed; UNKNOWN PR #746 still untouched
    const poll2 = findUnmergeableHeadOfLineEntries({
      queueEntries: entries,
      priorUnmergeableIds: poll1.candidates.map((c) => c.queueEntryId),
      requireTwoPolls: true,
    });
    assert.equal(poll2.confirmed.length, 1);
    assert.equal(poll2.confirmed[0].prNumber, 1043);

    // Integrated inside planQueueHygieneActions
    const hygienePlan = planQueueHygieneActions({
      activeQueueEntries: entries,
      workflowRuns: [],
      priorUnmergeableIds: ['MQE_1'],
      requireTwoPolls: true,
    });
    assert.equal(hygienePlan.unmergeableHolConfirmed.length, 1);
    assert.equal(hygienePlan.unmergeableHolConfirmed[0].prNumber, 1043);
  });
});

describe('BOTTLENECK-OS-01 / Component 7: Velocity Bounds, Goldratt TOC, 3-Strike Breaker & Tier-2 Fence', () => {
  it('validates committed architecture/os/state/BOTTLENECK_LEDGER.json cleanly', () => {
    const verified = verifyBottleneckLedgerFile(ROOT);
    assert.equal(verified.ok, true, `Ledger verification failed: ${verified.errors.join('; ')}`);
  });

  it('NC-BOS-RATCHET-NO-LOOSEN: rejects any ceiling increase or measured breach', () => {
    const ledger = {
      ceilings: {
        web_api_compute_p95_sec: { ceiling: 300, target: 240 },
      },
    };
    const loosen = evaluateVelocityBounds(ledger, { web_api_compute_p95_sec: 280 }, { web_api_compute_p95_sec: 350 });
    assert.equal(loosen.ok, false);
    assert.equal(loosen.violations[0].code, 'VELOCITY_BOUND_LOOSENING_FORBIDDEN');

    const breach = evaluateVelocityBounds(ledger, { web_api_compute_p95_sec: 420 });
    assert.equal(breach.ok, false);
    assert.equal(breach.violations[0].code, 'CEILING_BREACHED');

    const tighten = evaluateVelocityBounds(ledger, { web_api_compute_p95_sec: 250 });
    assert.equal(tighten.ok, true);
    assert.equal(tighten.tightenings.length, 1);
    assert.equal(tighten.tightenings[0].suggestedCeiling, 275);
  });

  it('NC-BOS-3STRIKE-BREAKER & NC-BOS-TIER2-HARD-FENCE: halts after 3 strikes and blocks all Tier-2 forbidden actions', () => {
    const plan = planBottleneckRemediation(
      {
        unmergeableHolCount: 1,
        supersededZombieRuns: 4,
        utilizationRho: 1.35,
        webApiComputeSec: 888,
        serverShardSkew: 2.28,
      },
      {
        strikeCounts24h: { CANCEL_SUPERSEDED_MERGE_GROUP_RUNS: 3 },
        requestedActions: [{ type: 'SKIP_MERGE_GROUP_TEST' }, { type: 'PRODUCTION_DEPLOY' }],
      },
    );

    const zombieAction = plan.actions.find((a) => a.type === 'CANCEL_SUPERSEDED_MERGE_GROUP_RUNS');
    assert.equal(zombieAction.status, 'HALTED_FOR_OWNER');
    assert.equal(zombieAction.executable, false);

    const fenced = plan.actions.filter((a) => a.tier === AUTONOMY_TIERS.TIER_2_HUMAN_FENCE);
    assert.equal(fenced.length, 2);
    for (const f of fenced) {
      assert.equal(f.executable, false);
      assert.equal(f.status, 'BLOCKED_HUMAN_ONLY_FENCE');
    }

    assert.equal(plan.primaryConstraint.type, 'DEQUEUE_CONFIRMED_UNMERGEABLE_HOL');
    assert.equal(plan.primaryConstraint.tier, AUTONOMY_TIERS.TIER_0_AUTO_SAFE);
  });
});
