#!/usr/bin/env node
/**
 * BOTTLENECK-OS-01: Closed-Loop Deterministic Operational & Orchestration Bottleneck Engine.
 *
 * Synthesizes all 7 peer-reviewed components (RD-DOSSIER-008):
 *  - Component 1: Little (1961) / Kingman (1961) G/G/c runner-utilization queueing model
 *                 + Hellerstein et al. (2004) discrete PI admission controller (target rho <= 0.75)
 *                 + BulkPR-Bench (arXiv:2608.02685) priority-lane preemption.
 *  - Component 2: Fail-closed Safe-RTS integration hook (scripts/ci/safe-rts.mjs).
 *  - Component 3: Graham (1969, Theorem 2) LPT optimal makespan sharding with
 *                 fail-closed exhaustive disjoint partition verifier.
 *  - Component 4: Constructive-trace incremental build & cache discipline diagnostics.
 *  - Component 5: BMW Research PRioritize (ICSME 2025, arXiv:2508.08342) risk-aware
 *                 merge-queue ranking with starvation-free linear aging.
 *  - Component 6: Hunter / Apache Otava (arXiv:2301.03034) deterministic Student-t
 *                 change-point detection + Wald SPRT flake waste ranking.
 *  - Component 7: Goldratt TOC (1984) constraint identification + Kephart & Chess (2003)
 *                 MAPE-K 3-tier autonomy boundary + 3-strike circuit breaker (arXiv:2611.06863)
 *                 + Monotonic Velocity Bounds Enforcer (D-331 anti-loosening).
 *
 * Pure Node 22 ESM, zero external dependencies (D-403), zero LLM calls (LC-D40a).
 *
 * CLI:
 *   node scripts/ci/bottleneck-os-engine.mjs --verify-ledger
 *   node scripts/ci/bottleneck-os-engine.mjs --verify-ledger --json
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { detectChangePoints, rankFlakeWaste } from './otava-change-point.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_LEDGER_REL = 'architecture/os/state/BOTTLENECK_LEDGER.json';

export const AUTONOMY_TIERS = Object.freeze({
  TIER_0_AUTO_SAFE: 'TIER_0_AUTO_SAFE',
  TIER_1_VERIFY_GATED_PR: 'TIER_1_VERIFY_GATED_PR',
  TIER_2_HUMAN_FENCE: 'TIER_2_HUMAN_FENCE',
});

export const TIER_2_FORBIDDEN_ACTION_TYPES = new Set([
  'MODIFY_REQUIRED_CHECK',
  'WEAKEN_SECURITY_SCAN',
  'SKIP_MERGE_GROUP_TEST',
  'PRODUCTION_DEPLOY',
  'CHANGE_RUNNER_BILLING',
]);

export const MAX_STRIKES_24H = 3;

/**
 * Component 1: Little (1961) & Kingman (1961) G/G/c runner-pool queueing model.
 */
export function computeQueueingMetrics({
  runnerCap = 20,
  arrivalRatePrPerHr,
  jobsPerPr,
  meanServiceSec,
  caSq = 1.5,
  csSq = 1.5,
}) {
  if (!Number.isFinite(runnerCap) || runnerCap <= 0) {
    throw new RangeError('computeQueueingMetrics: runnerCap must be > 0');
  }
  if (!Number.isFinite(arrivalRatePrPerHr) || arrivalRatePrPerHr < 0) {
    throw new RangeError('computeQueueingMetrics: arrivalRatePrPerHr must be >= 0');
  }
  if (!Number.isFinite(jobsPerPr) || jobsPerPr <= 0) {
    throw new RangeError('computeQueueingMetrics: jobsPerPr must be > 0');
  }
  if (!Number.isFinite(meanServiceSec) || meanServiceSec <= 0) {
    throw new RangeError('computeQueueingMetrics: meanServiceSec must be > 0');
  }

  const jobArrivalRatePerSec = (arrivalRatePrPerHr * jobsPerPr) / 3600;
  const serviceRatePerRunnerPerSec = 1 / meanServiceSec;
  const rho = jobArrivalRatePerSec / (runnerCap * serviceRatePerRunnerPerSec);
  const saturated = rho >= 1;

  // Kingman heavy-traffic G/G/c expected queue wait approximation
  let expectedQueueWaitSec;
  if (saturated) {
    expectedQueueWaitSec = Number.POSITIVE_INFINITY;
  } else if (rho === 0) {
    expectedQueueWaitSec = 0;
  } else {
    const expPower = Math.sqrt(2 * (runnerCap + 1)) - 1;
    const variabilityFactor = (caSq + csSq) / 2;
    expectedQueueWaitSec =
      (Math.pow(rho, expPower) / (runnerCap * (1 - rho))) * variabilityFactor * meanServiceSec;
  }

  const queueWaitRatio = Number.isFinite(expectedQueueWaitSec)
    ? expectedQueueWaitSec / (expectedQueueWaitSec + meanServiceSec)
    : 1;

  // Little's Law: L_q = lambda_jobs * W_q
  const expectedQueuedJobs = Number.isFinite(expectedQueueWaitSec)
    ? jobArrivalRatePerSec * expectedQueueWaitSec
    : Number.POSITIVE_INFINITY;

  return {
    runnerCap,
    jobsPerPr,
    meanServiceSec: Number(meanServiceSec.toFixed(2)),
    utilizationRho: Number(rho.toFixed(4)),
    saturated,
    stable: rho < 0.85,
    expectedQueueWaitSec: Number.isFinite(expectedQueueWaitSec)
      ? Number(expectedQueueWaitSec.toFixed(2))
      : expectedQueueWaitSec,
    queueWaitRatio: Number(queueWaitRatio.toFixed(4)),
    expectedQueuedJobs: Number.isFinite(expectedQueuedJobs)
      ? Number(expectedQueuedJobs.toFixed(2))
      : expectedQueuedJobs,
  };
}

/**
 * Component 1: Hellerstein et al. (2004) discrete Proportional-Integral (PI)
 * WIP admission controller holding target runner utilization rho* = 0.75,
 * with priority-lane preemption (NC-BOS-ADMIT-PRIORITY).
 */
export function stepPiAdmissionController({
  currentWipCap,
  rho,
  prevError = 0,
  targetRho = 0.75,
  kp = 4.0,
  ki = 2.0,
  minCap = 2,
  maxCap = 12,
  prPriority = 'NORMAL',
}) {
  if (!Number.isFinite(currentWipCap) || !Number.isFinite(rho)) {
    throw new TypeError('stepPiAdmissionController: currentWipCap and rho must be finite numbers');
  }
  const error = targetRho - rho;
  const deltaU = kp * (error - prevError) + ki * error;
  const nextWipCap = Math.round(Math.min(maxCap, Math.max(minCap, currentWipCap + deltaU)));

  // NC-BOS-ADMIT-PRIORITY: main-red and security-critical PRs always preempt normal WIP caps
  const priorityPreempt =
    prPriority === 'MAIN_RED_FIX' || prPriority === 'SECURITY_CRITICAL';

  return {
    error: Number(error.toFixed(4)),
    deltaU: Number(deltaU.toFixed(4)),
    nextWipCap,
    throttleNormalAdmissions: rho > targetRho,
    admitImmediately: priorityPreempt || rho <= targetRho,
    reason: priorityPreempt
      ? `PRIORITY_PREEMPT (${prPriority})`
      : rho > targetRho
        ? `PI_THROTTLE_UTILIZATION (rho=${rho.toFixed(3)} > target=${targetRho})`
        : 'ADMIT_WITHIN_TARGET_UTILIZATION',
  };
}

/**
 * Component 3: Graham (1969, Theorem 2) Longest Processing Time (LPT)
 * optimal parallel test sharding with pessimistic p90 prior for unknown files
 * and deterministic tie-breaking.
 *
 * Guarantees worst-case makespan C_max(LPT) <= (4/3 - 1/(3m)) * OPT.
 *
 * @param {string[]} trackedFiles
 * @param {Record<string, number>} timingsMs
 * @param {number} shardCount
 */
export function planGrahamLptShards(trackedFiles, timingsMs = {}, shardCount = 4) {
  if (!Array.isArray(trackedFiles)) {
    throw new TypeError('planGrahamLptShards: trackedFiles must be an array');
  }
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new RangeError('planGrahamLptShards: shardCount must be an integer >= 1');
  }

  // Deduplicate & normalize paths deterministically
  const normalizedSet = new Set();
  for (const f of trackedFiles) {
    const clean = String(f || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
    if (clean) normalizedSet.add(clean);
  }
  const uniqueFiles = [...normalizedSet].sort();

  // Compute pessimistic p90 prior for newly added / unmeasured files
  const knownDurations = Object.values(timingsMs)
    .map(Number)
    .filter((v) => Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  const p90PriorMs =
    knownDurations.length > 0
      ? knownDurations[Math.min(knownDurations.length - 1, Math.floor(knownDurations.length * 0.9))]
      : 5_000;

  const weighted = uniqueFiles.map((file) => {
    const raw = Number(timingsMs[file]);
    const estimatedMs = Number.isFinite(raw) && raw > 0 ? raw : p90PriorMs;
    return { file, estimatedMs, isPrior: !(Number.isFinite(raw) && raw > 0) };
  });

  // LPT order: descending duration, deterministic lexicographic tie-breaker
  weighted.sort((a, b) => {
    if (b.estimatedMs !== a.estimatedMs) return b.estimatedMs - a.estimatedMs;
    return a.file.localeCompare(b.file);
  });

  const shards = Array.from({ length: shardCount }, (_, idx) => ({
    shardIndex: idx + 1,
    totalMs: 0,
    files: [],
  }));

  for (const item of weighted) {
    // Pick least-loaded shard (tie-break by lowest shardIndex)
    let target = shards[0];
    for (let i = 1; i < shards.length; i += 1) {
      if (shards[i].totalMs < target.totalMs) target = shards[i];
    }
    target.files.push(item.file);
    target.totalMs += item.estimatedMs;
  }

  // Sort files within each shard deterministically for clean Vitest invocations
  for (const s of shards) {
    s.files.sort();
    s.totalMs = Number(s.totalMs.toFixed(2));
  }

  const loads = shards.map((s) => s.totalMs);
  const makespanMs = loads.length > 0 ? Math.max(...loads) : 0;
  const totalComputeMs = loads.reduce((acc, v) => acc + v, 0);
  const meanMs = shardCount > 0 ? totalComputeMs / shardCount : 0;
  const skewRatio = meanMs > 0 ? makespanMs / meanMs : 1;
  const grahamBoundRatio = 4 / 3 - 1 / (3 * shardCount);

  return {
    shardCount,
    fileCount: uniqueFiles.length,
    p90PriorMs: Number(p90PriorMs.toFixed(2)),
    makespanMs: Number(makespanMs.toFixed(2)),
    meanMs: Number(meanMs.toFixed(2)),
    skewRatio: Number(skewRatio.toFixed(4)),
    grahamBoundRatio: Number(grahamBoundRatio.toFixed(4)),
    shards,
  };
}

/**
 * Negative control NC-LPT-EXHAUSTIVE-PARTITION:
 * Fails closed unless shards form an exact disjoint partition of trackedFiles
 * (0 missing files, 0 duplicate assignments, 0 phantom files).
 */
export function assertExhaustiveDisjointPartition(trackedFiles, shards) {
  const expected = new Set(
    trackedFiles.map((f) => String(f || '').replace(/\\/g, '/').replace(/^\.\//, '').trim()).filter(Boolean),
  );
  const seen = new Set();
  const duplicates = [];
  const unexpected = [];

  for (const shard of shards) {
    for (const raw of shard.files || []) {
      const f = String(raw || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
      if (seen.has(f)) duplicates.push(f);
      seen.add(f);
      if (!expected.has(f)) unexpected.push(f);
    }
  }
  const missing = [...expected].filter((f) => !seen.has(f));

  if (missing.length > 0 || duplicates.length > 0 || unexpected.length > 0) {
    const err = new Error(
      `NC-LPT-EXHAUSTIVE-PARTITION violation: missing=${missing.length}, duplicates=${duplicates.length}, unexpected=${unexpected.length}`,
    );
    err.details = { missing, duplicates, unexpected };
    throw err;
  }
  return { ok: true, count: expected.size };
}

/**
 * Component 5: BMW Research PRioritize (ICSME 2025, arXiv:2508.08342)
 * Deterministic failure-risk + starvation-free aging queue prioritizer.
 * Lower score R(PR) = higher merge priority.
 *
 * R(PR) = w_files * log2(1 + filesTouched)
 *       + w_fail  * priorFailRate
 *       + w_found * (touchesSharedFoundation ? 1 : 0)
 *       + w_ovlp  * fileOverlapDegree
 *       - agingGamma * waitHours     <-- guarantees starvation freedom (NC-MQ-STARVATION-FREE)
 */
export function rankPullRequestsByRisk(
  prs,
  {
    wFiles = 1.0,
    wFail = 8.0,
    wFoundation = 4.0,
    wOverlap = 2.0,
    agingGamma = 0.5,
  } = {},
) {
  if (!Array.isArray(prs)) {
    throw new TypeError('rankPullRequestsByRisk: prs must be an array');
  }

  const scored = prs.map((pr) => {
    const filesTouched = Math.max(0, Number(pr.filesTouched) || 0);
    const priorFailRate = Math.min(1, Math.max(0, Number(pr.priorFailRate) || 0));
    const touchesSharedFoundation = Boolean(pr.touchesSharedFoundation);
    const fileOverlapDegree = Math.max(0, Number(pr.fileOverlapDegree) || 0);
    const waitHours = Math.max(0, Number(pr.waitHours) || 0);
    const priorityBoost =
      pr.priority === 'MAIN_RED_FIX' || pr.priority === 'SECURITY_CRITICAL' ? -1000 : 0;

    const riskScore =
      priorityBoost +
      wFiles * Math.log2(1 + filesTouched) +
      wFail * priorFailRate +
      wFoundation * (touchesSharedFoundation ? 1 : 0) +
      wOverlap * fileOverlapDegree -
      agingGamma * waitHours;

    return {
      number: pr.number,
      riskScore: Number(riskScore.toFixed(4)),
      filesTouched,
      priorFailRate,
      touchesSharedFoundation,
      fileOverlapDegree,
      waitHours,
      priority: pr.priority || 'NORMAL',
    };
  });

  scored.sort((a, b) => {
    if (a.riskScore !== b.riskScore) return a.riskScore - b.riskScore;
    return a.number - b.number;
  });

  return scored;
}

/**
 * Component 7: Monotonic Velocity Bounds Evaluator (D-331 anti-loosening).
 * Rejects any ceiling increase (proposedCeiling > currentCeiling) and flags
 * any measured metric exceeding its locked ceiling.
 */
export function evaluateVelocityBounds(ledger, measured = {}, proposedCeilings = null) {
  if (!ledger || typeof ledger !== 'object' || !ledger.ceilings) {
    throw new TypeError('evaluateVelocityBounds: valid ledger with ceilings is required');
  }
  const violations = [];
  const tightenings = [];

  for (const [metric, spec] of Object.entries(ledger.ceilings)) {
    const currentCeiling = Number(spec?.ceiling);
    const targetCeiling = Number(spec?.target);
    if (!Number.isFinite(currentCeiling) || currentCeiling <= 0) {
      violations.push({ metric, code: 'INVALID_CEILING', currentCeiling });
      continue;
    }
    if (Number.isFinite(targetCeiling) && targetCeiling > currentCeiling) {
      violations.push({
        metric,
        code: 'TARGET_LOOSER_THAN_CEILING',
        currentCeiling,
        targetCeiling,
      });
    }

    if (proposedCeilings && Object.prototype.hasOwnProperty.call(proposedCeilings, metric)) {
      const nextCeiling = Number(proposedCeilings[metric]);
      if (!Number.isFinite(nextCeiling) || nextCeiling > currentCeiling) {
        violations.push({
          metric,
          code: 'VELOCITY_BOUND_LOOSENING_FORBIDDEN',
          currentCeiling,
          proposedCeiling: nextCeiling,
        });
      }
    }

    if (Object.prototype.hasOwnProperty.call(measured, metric)) {
      const val = Number(measured[metric]);
      if (!Number.isFinite(val)) {
        violations.push({ metric, code: 'NON_FINITE_MEASUREMENT', value: val });
      } else if (val > currentCeiling) {
        violations.push({
          metric,
          code: 'CEILING_BREACHED',
          measured: val,
          ceiling: currentCeiling,
        });
      } else {
        // Compute safe auto-tightening candidate (1.10 * measured), bounded below by target
        const candidate = Number((val * 1.1).toFixed(3));
        if (candidate < currentCeiling && (!Number.isFinite(targetCeiling) || candidate >= targetCeiling)) {
          tightenings.push({
            metric,
            currentCeiling,
            suggestedCeiling: candidate,
            measured: val,
          });
        }
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
    tightenings,
  };
}

/**
 * Component 7: Goldratt TOC + MAPE-K 3-Tier Remediation Planner
 * with 3-Strike Circuit Breaker (arXiv:2611.06863) and Hard Tier-2 Fence.
 */
export function planBottleneckRemediation(
  telemetry,
  { strikeCounts24h = {}, requestedActions = [] } = {},
) {
  const actions = [];

  // Enforce hard Tier-2 human-only fence on any requested action
  for (const req of requestedActions) {
    if (TIER_2_FORBIDDEN_ACTION_TYPES.has(req.type)) {
      actions.push({
        id: `FENCE-${req.type}`,
        type: req.type,
        tier: AUTONOMY_TIERS.TIER_2_HUMAN_FENCE,
        executable: false,
        status: 'BLOCKED_HUMAN_ONLY_FENCE',
        reason: `Constitutional Tier-2 hard fence forbids autonomous execution of ${req.type}`,
      });
    }
  }

  const pushAction = ({ id, type, tier, impactScore, detail }) => {
    const strikes = Number(strikeCounts24h[type] || 0);
    const halted = strikes >= MAX_STRIKES_24H;
    actions.push({
      id,
      type,
      tier,
      impactScore,
      strikes24h: strikes,
      executable: !halted && tier !== AUTONOMY_TIERS.TIER_2_HUMAN_FENCE,
      status: halted ? 'HALTED_FOR_OWNER' : tier === AUTONOMY_TIERS.TIER_0_AUTO_SAFE ? 'AUTO_READY' : 'PR_REQUIRED',
      detail,
    });
  };

  // Constraint 1: Head-of-Line UNMERGEABLE Queue Freezes (Immediate Tier-0)
  if ((telemetry.unmergeableHolCount || 0) > 0) {
    pushAction({
      id: 'TOC-HOL-UNBLOCK',
      type: 'DEQUEUE_CONFIRMED_UNMERGEABLE_HOL',
      tier: AUTONOMY_TIERS.TIER_0_AUTO_SAFE,
      impactScore: 100,
      detail: `${telemetry.unmergeableHolCount} confirmed 2-poll UNMERGEABLE PR(s) blocking queue head`,
    });
  }

  // Constraint 2: Superseded Zombie merge_group Runs (Immediate Tier-0)
  if ((telemetry.supersededZombieRuns || 0) > 0) {
    pushAction({
      id: 'TOC-ZOMBIE-REAP',
      type: 'CANCEL_SUPERSEDED_MERGE_GROUP_RUNS',
      tier: AUTONOMY_TIERS.TIER_0_AUTO_SAFE,
      impactScore: 95,
      detail: `${telemetry.supersededZombieRuns} superseded zombie merge_group run(s) consuming runner slots`,
    });
  }

  // Constraint 3: Runner Starvation / Queue Saturation (rho > 0.85)
  if ((telemetry.utilizationRho || 0) > 0.85) {
    pushAction({
      id: 'TOC-RUNNER-SATURATION',
      type: 'ENABLE_SAFE_RTS_AND_PI_THROTTLE',
      tier: AUTONOMY_TIERS.TIER_1_VERIFY_GATED_PR,
      impactScore: 90,
      detail: `Runner utilization rho=${telemetry.utilizationRho} exceeds 0.85 stability ceiling`,
    });
  }

  // Constraint 4: Unsharded Slow Job (> 360s)
  if ((telemetry.webApiComputeSec || 0) > 360) {
    pushAction({
      id: 'TOC-WEB-API-SHARD',
      type: 'SHARD_WEB_API_TESTS_LPT',
      tier: AUTONOMY_TIERS.TIER_1_VERIFY_GATED_PR,
      impactScore: 85,
      detail: `test-web-api compute ${telemetry.webApiComputeSec}s exceeds 360s target; apply 4-way Graham LPT`,
    });
  }

  // Constraint 5: Server Shard Skew (> 1.15)
  if ((telemetry.serverShardSkew || 1) > 1.15) {
    pushAction({
      id: 'TOC-SERVER-SKEW',
      type: 'REFRESH_GRAHAM_LPT_TIMINGS',
      tier: AUTONOMY_TIERS.TIER_1_VERIFY_GATED_PR,
      impactScore: 80,
      detail: `Server shard skew ${telemetry.serverShardSkew}x exceeds 1.15x target; rebalance via Graham LPT`,
    });
  }

  // Constraint 6: Otava Detected Step Regression
  if (Array.isArray(telemetry.durationSeries) && telemetry.durationSeries.length >= 6) {
    const cpd = detectChangePoints(telemetry.durationSeries);
    const regressions = cpd.changePoints.filter((cp) => cp.direction === 'REGRESSION');
    if (regressions.length > 0) {
      const latest = regressions[regressions.length - 1];
      pushAction({
        id: 'TOC-OTAVA-REGRESSION',
        type: 'PINPOINT_OTAVA_REGRESSION_COMMIT',
        tier: AUTONOMY_TIERS.TIER_1_VERIFY_GATED_PR,
        impactScore: 78,
        detail: `Otava detected +${latest.relativeChangePct}% duration shift at index ${latest.index} (p=${latest.pValue})`,
      });
    }
  }

  // Constraint 7: Top SPRT Flake Waste
  if (Array.isArray(telemetry.flakeSuites) && telemetry.flakeSuites.length > 0) {
    const { ranked } = rankFlakeWaste(telemetry.flakeSuites);
    const topFlaky = ranked.find((r) => r.sprtDecision === 'FLAKY_CONFIRMED' && r.wastedRunnerMinutesPerWeek >= 15);
    if (topFlaky) {
      pushAction({
        id: 'TOC-FLAKE-WASTE',
        type: 'OPEN_FLAKE_REMEDIATION_PACKET',
        tier: AUTONOMY_TIERS.TIER_1_VERIFY_GATED_PR,
        impactScore: 75,
        detail: `Suite ${topFlaky.suite} confirmed flaky (p=${topFlaky.flakeRate}, ${topFlaky.wastedRunnerMinutesPerWeek} runner-min/wk wasted)`,
      });
    }
  }

  actions.sort((a, b) => (b.impactScore || 0) - (a.impactScore || 0));

  return {
    primaryConstraint: actions.find((a) => a.tier !== AUTONOMY_TIERS.TIER_2_HUMAN_FENCE) || null,
    actions,
  };
}

/**
 * Verify architecture/os/state/BOTTLENECK_LEDGER.json integrity & monotonic velocity bounds.
 */
export function verifyBottleneckLedgerFile(rootDir = ROOT, ledgerRel = DEFAULT_LEDGER_REL) {
  const abs = path.join(rootDir, ledgerRel);
  if (!fs.existsSync(abs)) {
    return { ok: false, errors: [`Missing bottleneck ledger file: ${ledgerRel}`] };
  }
  const ledger = JSON.parse(fs.readFileSync(abs, 'utf8'));
  const errors = [];

  if (ledger.schema !== 'keyflowos.os.bottleneck-ledger.v1') {
    errors.push(`Unexpected schema "${ledger.schema}" (expected keyflowos.os.bottleneck-ledger.v1)`);
  }
  const requiredMetrics = [
    'pr_job_fanout_max',
    'server_shard_skew_max',
    'web_api_compute_p95_sec',
    'typecheck_compute_p95_sec',
    'mq_queue_wait_ratio_p95',
  ];
  for (const m of requiredMetrics) {
    if (!ledger.ceilings?.[m]) {
      errors.push(`Missing required velocity metric ceiling: ${m}`);
    }
  }

  const measured = ledger.latestMeasured || {};
  const evalResult = evaluateVelocityBounds(ledger, measured);
  if (!evalResult.ok) {
    for (const v of evalResult.violations) {
      errors.push(`Velocity bound violation [${v.metric}]: ${v.code}`);
    }
  }

  return {
    ok: errors.length === 0,
    ledger,
    evalResult,
    errors,
  };
}

function runCli() {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');

  if (args.includes('--verify-ledger')) {
    const res = verifyBottleneckLedgerFile(ROOT);
    if (asJson) {
      process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    } else if (res.ok) {
      process.stdout.write(
        `BOTTLENECK-OS-01 ledger PASS: ${Object.keys(res.ledger.ceilings).length} monotonic velocity metrics verified.\n`,
      );
    } else {
      process.stderr.write(`BOTTLENECK-OS-01 ledger FAIL:\n- ${res.errors.join('\n- ')}\n`);
    }
    if (!res.ok) process.exitCode = 1;
    return;
  }

  // Default: evaluate latest ledger snapshot through Goldratt TOC planner
  const verified = verifyBottleneckLedgerFile(ROOT);
  if (!verified.ok) {
    process.stderr.write(`BOTTLENECK-OS-01 FAIL:\n- ${verified.errors.join('\n- ')}\n`);
    process.exitCode = 1;
    return;
  }
  const m = verified.ledger.latestMeasured || {};
  const queueMetrics = computeQueueingMetrics({
    runnerCap: verified.ledger.runnerCap || 20,
    arrivalRatePrPerHr: m.arrival_rate_pr_per_hr || 6,
    jobsPerPr: m.pr_job_fanout_max || 41,
    meanServiceSec: m.mean_job_service_sec || 240,
  });
  const plan = planBottleneckRemediation({
    utilizationRho: queueMetrics.utilizationRho,
    webApiComputeSec: m.web_api_compute_p95_sec || 0,
    serverShardSkew: m.server_shard_skew_max || 1,
  });

  const payload = { ok: true, queueMetrics, primaryConstraint: plan.primaryConstraint, actions: plan.actions };
  process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
