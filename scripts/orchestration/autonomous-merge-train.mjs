#!/usr/bin/env node
/**
 * ORCH-03: Autonomous Merge-Train Orchestrator (RD-DOSSIER-003 Wave 4).
 *
 * Composes:
 *  - Little's Law & Kingman VUT Queue Pressure Guard (multi-agent WIP brake)
 *  - BLRD (arXiv:2501.03440) Small-Diff Fast-Lane + Zero-Overlap Wave Enqueue Planner
 *  - Shewhart SPC / Wald SPRT Hard-Veto Flake Triage (from ./flake-classifier.mjs, D-331)
 *  - Google FACF (ICST '24) Bayesian Culprit Localization (unrounded thresholds + largest-remainder display)
 *  - Rigby / Bavand / Beheshtian BatchStop4 (arXiv:2308.13129) Adaptive Bisection / Singleton Split
 *
 * Safety & Constitutional Invariants:
 *  - D-331 (Anti-Fake-Green): Hard-veto defect signatures override every infra pattern; max 1 retry/SHA.
 *  - D-403 (Zero External Dependencies): Pure Node 22 ESM, stdlib + gh CLI only.
 *  - Zero-Overlap Invariant: Never enqueues a PR whose changed files intersect active queue entries or
 *    another PR in the same enqueue wave; fails closed when file lists, review threads, or check contexts
 *    are truncated.
 *  - Fail-Closed GraphQL: Throws MERGE_QUEUE_UNAVAILABLE on null/malformed mergeQueue responses; exits
 *    non-zero on unexpected mutation failures under --apply.
 */

import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { classifyFailureLog, evaluateRetryDecision } from './flake-classifier.mjs';

export const DEFAULT_HOLD_LABELS = Object.freeze([
  'hold-for-audit',
  'do-not-merge',
  'wip',
]);

export const DEFAULT_MAX_ENQUEUE_HARD_CAP = 8;

const TERMINAL_PASS_CONCLUSIONS = new Set(['SUCCESS', 'SKIPPED', 'NEUTRAL']);

/**
 * Normalize a repository-relative POSIX path for deterministic overlap matching.
 * @param {string} filePath
 */
export function normalizeRepoPath(filePath) {
  return String(filePath ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/\/+/g, '/');
}

/**
 * Largest-remainder rounding to 4 decimal places so posteriors sum cleanly to 1.0000.
 * @param {number[]} rawProbabilities
 */
export function roundProbabilitiesLargestRemainder(rawProbabilities) {
  if (!Array.isArray(rawProbabilities) || rawProbabilities.length === 0) return [];
  const scale = 10000;
  const scaled = rawProbabilities.map((p, idx) => {
    const exact = p * scale;
    const floor = Math.floor(exact);
    return { idx, floor, remainder: exact - floor };
  });
  let remaining = scale - scaled.reduce((sum, item) => sum + item.floor, 0);
  const byRemainder = [...scaled].sort((a, b) => b.remainder - a.remainder || a.idx - b.idx);
  for (let i = 0; i < byRemainder.length && remaining > 0; i += 1) {
    byRemainder[i].floor += 1;
    remaining -= 1;
  }
  const out = new Array(rawProbabilities.length);
  for (const item of scaled) {
    out[item.idx] = Number((item.floor / scale).toFixed(4));
  }
  return out;
}

/**
 * Evaluate Merge Queue pressure using Little's Law & Kingman utilization rho.
 *
 * @param {{
 *   queueLength: number,
 *   arrivalRatePerHr: number,
 *   batchSize?: number,
 *   batchCycleMinutes?: number,
 *   parallelGroups?: number,
 *   maxQueueDepth?: number,
 *   maxWipHardCap?: number,
 * }} params
 */
export function evaluateQueuePressure({
  queueLength,
  arrivalRatePerHr,
  batchSize = 6,
  batchCycleMinutes = 18,
  parallelGroups = 2,
  maxQueueDepth = 100,
  maxWipHardCap = DEFAULT_MAX_ENQUEUE_HARD_CAP,
}) {
  if (!Number.isInteger(queueLength) || queueLength < 0) {
    throw new RangeError('evaluateQueuePressure: queueLength must be a non-negative integer');
  }
  if (!Number.isFinite(arrivalRatePerHr) || arrivalRatePerHr < 0) {
    throw new RangeError('evaluateQueuePressure: arrivalRatePerHr must be a finite number >= 0');
  }
  if (!Number.isFinite(batchSize) || batchSize <= 0) {
    throw new RangeError('evaluateQueuePressure: batchSize must be > 0');
  }
  if (!Number.isFinite(batchCycleMinutes) || batchCycleMinutes <= 0) {
    throw new RangeError('evaluateQueuePressure: batchCycleMinutes must be > 0');
  }
  if (!Number.isFinite(parallelGroups) || parallelGroups <= 0) {
    throw new RangeError('evaluateQueuePressure: parallelGroups must be > 0');
  }
  if (!Number.isInteger(maxQueueDepth) || maxQueueDepth <= 0) {
    throw new RangeError('evaluateQueuePressure: maxQueueDepth must be a positive integer');
  }
  if (!Number.isInteger(maxWipHardCap) || maxWipHardCap < 1) {
    throw new RangeError('evaluateQueuePressure: maxWipHardCap must be an integer >= 1');
  }

  const effectiveCapacityPerHr = (batchSize * parallelGroups) / (batchCycleMinutes / 60);
  const rawRho = arrivalRatePerHr / effectiveCapacityPerHr;
  const headroom = Math.max(0, maxQueueDepth - queueLength);
  const estimatedDrainHours =
    effectiveCapacityPerHr > 0 ? queueLength / effectiveCapacityPerHr : Number.POSITIVE_INFINITY;

  let pressureLevel = 'GREEN';
  let allowNewAgentPrCreation = true;
  let wipBrakeActive = false;
  let recommendedMaxEnqueue = Math.min(maxWipHardCap, headroom);

  if (rawRho >= 0.85 || queueLength >= 80) {
    pressureLevel = 'RED';
    allowNewAgentPrCreation = false;
    wipBrakeActive = true;
    recommendedMaxEnqueue = Math.min(2, maxWipHardCap, headroom);
  } else if (rawRho >= 0.65 || queueLength >= 30) {
    pressureLevel = 'YELLOW';
    allowNewAgentPrCreation = true;
    wipBrakeActive = false;
    recommendedMaxEnqueue = Math.min(4, maxWipHardCap, headroom);
  }

  return {
    pressureLevel,
    queueLength,
    effectiveCapacityPerHr: Number(effectiveCapacityPerHr.toFixed(2)),
    utilizationRho: Number(rawRho.toFixed(4)),
    rawUtilizationRho: rawRho,
    queueStable: rawRho < 0.85,
    estimatedDrainHours: Number(estimatedDrainHours.toFixed(2)),
    allowNewAgentPrCreation,
    wipBrakeActive,
    recommendedMaxEnqueue,
    queueHeadroom: headroom,
  };
}

/**
 * Evaluate whether a single PR's check suite is strictly complete and green.
 * Fails closed on empty checks, truncated check contexts, pending checks, or any failure.
 */
function inspectCheckRollup(pr) {
  if (pr.checksTruncated === true) {
    return { ok: false, reason: 'CHECKS_TRUNCATED', passedCount: 0 };
  }
  const checks = Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : [];
  if (checks.length === 0) {
    return { ok: false, reason: 'NO_STATUS_CHECKS', passedCount: 0 };
  }
  for (const c of checks) {
    if (!c || typeof c !== 'object') {
      return { ok: false, reason: 'MALFORMED_CHECK_ENTRY', passedCount: 0 };
    }
    // CheckRun style
    if ('status' in c && c.status !== undefined) {
      if (c.status !== 'COMPLETED') {
        return { ok: false, reason: `CHECK_PENDING:${c.name || 'unknown'}`, passedCount: 0 };
      }
      if (!TERMINAL_PASS_CONCLUSIONS.has(String(c.conclusion || '').toUpperCase())) {
        return {
          ok: false,
          reason: `CHECK_FAILED:${c.name || 'unknown'}:${c.conclusion || 'NULL'}`,
          passedCount: 0,
        };
      }
      continue;
    }
    // StatusContext style
    if ('state' in c && c.state !== undefined) {
      if (String(c.state).toUpperCase() !== 'SUCCESS') {
        return {
          ok: false,
          reason: `STATUS_CONTEXT_NOT_SUCCESS:${c.context || 'unknown'}:${c.state}`,
          passedCount: 0,
        };
      }
      continue;
    }
    return { ok: false, reason: 'UNRECOGNIZED_CHECK_SHAPE', passedCount: 0 };
  }
  return { ok: true, reason: 'ALL_CHECKS_GREEN', passedCount: checks.length };
}

/**
 * Select a strictly conflict-free, BLRD-ordered wave of CLEAN open PRs eligible for merge queue enqueue.
 *
 * @param {{
 *   openPrs: Array<{
 *     id?: string,
 *     number: number,
 *     title?: string,
 *     state?: string,
 *     isDraft?: boolean,
 *     isInMergeQueue?: boolean,
 *     mergeStateStatus?: string,
 *     additions?: number,
 *     deletions?: number,
 *     createdAt?: string,
 *     labels?: Array<string | { name: string }>,
 *     files?: string[],
 *     filesTruncated?: boolean,
 *     unresolvedThreadCount?: number,
 *     reviewThreadsTruncated?: boolean,
 *     statusCheckRollup?: Array<object>,
 *     checksTruncated?: boolean,
 *   }>,
 *   activeQueueFiles?: string[],
 *   maxWaveSize?: number,
 *   smallDiffThresholdLoc?: number,
 *   holdLabels?: string[],
 *   requireZeroUnresolvedThreads?: boolean,
 * }} params
 */
export function selectConflictFreeEnqueueWave({
  openPrs,
  activeQueueFiles = [],
  activeQueueFilesTruncated = false,
  maxWaveSize = DEFAULT_MAX_ENQUEUE_HARD_CAP,
  smallDiffThresholdLoc = 150,
  holdLabels = DEFAULT_HOLD_LABELS,
  requireZeroUnresolvedThreads = true,
}) {
  if (!Array.isArray(openPrs)) {
    throw new TypeError('selectConflictFreeEnqueueWave: openPrs must be an array');
  }
  if (!Number.isInteger(maxWaveSize) || maxWaveSize < 0) {
    throw new RangeError('selectConflictFreeEnqueueWave: maxWaveSize must be a non-negative integer');
  }
  if (!Number.isFinite(smallDiffThresholdLoc) || smallDiffThresholdLoc < 0) {
    throw new RangeError('selectConflictFreeEnqueueWave: smallDiffThresholdLoc must be >= 0');
  }

  if (activeQueueFilesTruncated === true) {
    return {
      selectedWave: [],
      skipped: openPrs
        .filter((pr) => pr && Number.isInteger(pr.number))
        .map((pr) => ({ number: pr.number, reason: 'ACTIVE_QUEUE_FILES_TRUNCATED' })),
      deferredOverlap: [],
      deferredCapacity: [],
      waveFiles: [],
      summary: {
        scanned: openPrs.length,
        eligibleBeforeOverlap: 0,
        selected: 0,
        deferredByOverlap: 0,
        deferredByCapacity: 0,
        skipped: openPrs.filter((pr) => pr && Number.isInteger(pr.number)).length,
        failClosedReason: 'ACTIVE_QUEUE_FILES_TRUNCATED',
      },
    };
  }

  const holdSet = new Set((holdLabels || []).map((l) => String(l).toLowerCase()));
  const claimedByOwner = new Map();
  for (const rawFile of activeQueueFiles || []) {
    const f = normalizeRepoPath(rawFile);
    if (f) claimedByOwner.set(f, 'ACTIVE_QUEUE');
  }

  const eligible = [];
  const skipped = [];

  for (const pr of openPrs) {
    if (!pr || !Number.isInteger(pr.number)) continue;
    const state = String(pr.state ?? 'OPEN').toUpperCase();
    if (state !== 'OPEN') {
      skipped.push({ number: pr.number, reason: `STATE_${state}` });
      continue;
    }
    if (pr.isDraft) {
      skipped.push({ number: pr.number, reason: 'DRAFT_PR' });
      continue;
    }
    if (pr.isInMergeQueue) {
      skipped.push({ number: pr.number, reason: 'ALREADY_IN_MERGE_QUEUE' });
      continue;
    }

    const labels = (pr.labels || []).map((l) =>
      String(typeof l === 'string' ? l : l?.name || '').toLowerCase(),
    );
    const matchedHold = labels.find((l) => holdSet.has(l));
    if (matchedHold) {
      skipped.push({ number: pr.number, reason: `HOLD_LABEL:${matchedHold}` });
      continue;
    }

    if (pr.mergeStateStatus !== 'CLEAN') {
      skipped.push({ number: pr.number, reason: `MERGE_STATE_${pr.mergeStateStatus || 'UNKNOWN'}` });
      continue;
    }

    if (requireZeroUnresolvedThreads) {
      if (pr.reviewThreadsTruncated === true) {
        skipped.push({ number: pr.number, reason: 'REVIEW_THREADS_TRUNCATED' });
        continue;
      }
      if (!Number.isInteger(pr.unresolvedThreadCount) || pr.unresolvedThreadCount < 0) {
        skipped.push({ number: pr.number, reason: 'UNRESOLVED_THREAD_COUNT_UNKNOWN' });
        continue;
      }
      if (pr.unresolvedThreadCount > 0) {
        skipped.push({
          number: pr.number,
          reason: `UNRESOLVED_REVIEW_THREADS:${pr.unresolvedThreadCount}`,
        });
        continue;
      }
    }

    const checkAudit = inspectCheckRollup(pr);
    if (!checkAudit.ok) {
      skipped.push({ number: pr.number, reason: checkAudit.reason });
      continue;
    }

    if (pr.filesTruncated === true || !Array.isArray(pr.files) || pr.files.length === 0) {
      skipped.push({ number: pr.number, reason: 'FILES_UNKNOWN_OR_TRUNCATED' });
      continue;
    }

    const normalizedFiles = [...new Set(pr.files.map(normalizeRepoPath).filter(Boolean))];
    if (normalizedFiles.length === 0) {
      skipped.push({ number: pr.number, reason: 'FILES_EMPTY_AFTER_NORMALIZE' });
      continue;
    }

    const additions = Number.isFinite(pr.additions) && pr.additions >= 0 ? pr.additions : 0;
    const deletions = Number.isFinite(pr.deletions) && pr.deletions >= 0 ? pr.deletions : 0;
    const diffLoc = additions + deletions;
    const blrdFastLane = diffLoc <= smallDiffThresholdLoc;
    const createdMs = pr.createdAt ? Date.parse(pr.createdAt) : Number.MAX_SAFE_INTEGER;

    eligible.push({
      id: pr.id || null,
      number: pr.number,
      title: pr.title || '',
      diffLoc,
      blrdFastLane,
      priorityTier: blrdFastLane ? 0 : 1,
      files: normalizedFiles,
      passedChecks: checkAudit.passedCount,
      createdMs: Number.isFinite(createdMs) ? createdMs : Number.MAX_SAFE_INTEGER,
    });
  }

  // BLRD (small diffs first) -> SJF (diffLoc, fileCount) -> FIFO (createdAt) -> deterministic PR#
  eligible.sort(
    (a, b) =>
      a.priorityTier - b.priorityTier ||
      a.diffLoc - b.diffLoc ||
      a.files.length - b.files.length ||
      a.createdMs - b.createdMs ||
      a.number - b.number,
  );

  const selectedWave = [];
  const deferredOverlap = [];
  const deferredCapacity = [];
  const waveFiles = new Set();

  for (const candidate of eligible) {
    const conflicts = [];
    for (const f of candidate.files) {
      if (claimedByOwner.has(f)) {
        conflicts.push({ file: f, owner: claimedByOwner.get(f) });
      }
    }
    if (conflicts.length > 0) {
      deferredOverlap.push({
        number: candidate.number,
        title: candidate.title,
        conflicts,
      });
      continue;
    }
    if (selectedWave.length >= maxWaveSize) {
      deferredCapacity.push({
        number: candidate.number,
        title: candidate.title,
        reason: `WAVE_CAPACITY_CAP:${maxWaveSize}`,
      });
      continue;
    }
    for (const f of candidate.files) {
      claimedByOwner.set(f, `PR#${candidate.number}`);
      waveFiles.add(f);
    }
    selectedWave.push(candidate);
  }

  return {
    selectedWave,
    skipped,
    deferredOverlap,
    deferredCapacity,
    waveFiles: [...waveFiles].sort(),
    summary: {
      scanned: openPrs.length,
      eligibleBeforeOverlap: eligible.length,
      selected: selectedWave.length,
      deferredByOverlap: deferredOverlap.length,
      deferredByCapacity: deferredCapacity.length,
      skipped: skipped.length,
    },
  };
}

/**
 * Triage a failed HEADGREEN merge-queue batch using D-331 Hard-Veto + FACF Bayesian Localization + BatchStop4.
 *
 * @param {{
 *   batchPrs: Array<{
 *     number: number,
 *     files?: string[],
 *     diffLoc?: number,
 *     recentFailureRate?: number,
 *   }>,
 *   failureLogText?: string,
 *   failedFilesOrPaths?: string[],
 *   attemptsOnSha?: number,
 *   priorFlakeHypothesis?: number,
 *   highConfidenceThreshold?: number,
 *   batchStop4Threshold?: number,
 * }} params
 */
export function triageFailedBatch({
  batchPrs,
  failureLogText = '',
  failedFilesOrPaths = [],
  attemptsOnSha = 0,
  priorFlakeHypothesis = 0.08,
  highConfidenceThreshold = 0.7,
  batchStop4Threshold = 4,
}) {
  if (!Array.isArray(batchPrs) || batchPrs.length === 0) {
    throw new RangeError('triageFailedBatch: batchPrs must be a non-empty array');
  }
  const seenPrNumbers = new Set();
  for (const pr of batchPrs) {
    if (!pr || !Number.isInteger(pr.number) || pr.number <= 0) {
      throw new RangeError('triageFailedBatch: every batchPr must have a positive integer number');
    }
    if (seenPrNumbers.has(pr.number)) {
      throw new RangeError(`triageFailedBatch: duplicate PR #${pr.number} in batchPrs`);
    }
    seenPrNumbers.add(pr.number);
  }
  if (!Number.isInteger(attemptsOnSha) || attemptsOnSha < 0) {
    throw new RangeError('triageFailedBatch: attemptsOnSha must be a non-negative integer');
  }
  if (!Number.isFinite(priorFlakeHypothesis) || priorFlakeHypothesis <= 0 || priorFlakeHypothesis >= 1) {
    throw new RangeError('triageFailedBatch: priorFlakeHypothesis must be in (0, 1)');
  }
  if (
    !Number.isFinite(highConfidenceThreshold) ||
    highConfidenceThreshold <= 0 ||
    highConfidenceThreshold >= 1
  ) {
    throw new RangeError('triageFailedBatch: highConfidenceThreshold must be in (0, 1)');
  }
  if (!Number.isInteger(batchStop4Threshold) || batchStop4Threshold < 2) {
    throw new RangeError('triageFailedBatch: batchStop4Threshold must be an integer >= 2');
  }

  // Step 1: Constitutional D-331 Anti-Fake-Green hard-veto check FIRST.
  const logTriage = classifyFailureLog(failureLogText);
  const retryDecision = evaluateRetryDecision({
    logText: failureLogText,
    attemptsOnSha,
    maxRetriesPerSha: 1,
  });

  // Step 2: FACF Bayesian Culprit Ranking (unrounded probability thresholds + largest-remainder display).
  const normalizedFailedPaths = (failedFilesOrPaths || []).map(normalizeRepoPath).filter(Boolean);
  const failedDirs = new Set(
    normalizedFailedPaths.map((p) => {
      const parts = p.split('/');
      return parts.slice(0, Math.min(2, parts.length)).join('/');
    }),
  );

  const weights = batchPrs.map((pr) => {
    const files = (pr.files || []).map(normalizeRepoPath).filter(Boolean);
    let exactMatches = 0;
    let dirMatches = 0;
    for (const f of files) {
      if (normalizedFailedPaths.includes(f)) {
        exactMatches += 1;
      } else {
        const parts = f.split('/');
        const dir = parts.slice(0, Math.min(2, parts.length)).join('/');
        if (failedDirs.has(dir)) dirMatches += 1;
      }
    }
    const loc = Number.isFinite(pr.diffLoc) && pr.diffLoc > 0 ? pr.diffLoc : 50;
    const histRate =
      Number.isFinite(pr.recentFailureRate) && pr.recentFailureRate >= 0
        ? Math.min(pr.recentFailureRate, 1)
        : 0.05;

    const evidenceLikelihood =
      1 + exactMatches * 10 + dirMatches * 3 + Math.log10(loc + 10) * 0.4 + histRate * 4;
    return {
      number: pr.number,
      exactMatches,
      dirMatches,
      weight: evidenceLikelihood,
    };
  });

  const prWeightSum = weights.reduce((acc, w) => acc + w.weight, 0);
  // Under REAL_FAILURE (hard veto matched), flake hypothesis is zeroed so deterministic defects never hide.
  const flakeWeight =
    logTriage.classification === 'REAL_FAILURE'
      ? 0
      : (prWeightSum * priorFlakeHypothesis) / (1 - priorFlakeHypothesis);
  const totalWeight = prWeightSum + flakeWeight;

  const rawProbs = weights.map((w) => w.weight / totalWeight);
  const rawFlakeProb = flakeWeight / totalWeight;
  const roundedAll = roundProbabilitiesLargestRemainder([...rawProbs, rawFlakeProb]);
  const flakePosterior = roundedAll[roundedAll.length - 1];

  const rankedCulprits = weights
    .map((w, idx) => ({
      number: w.number,
      exactMatches: w.exactMatches,
      dirMatches: w.dirMatches,
      rawProbability: rawProbs[idx],
      posterior: roundedAll[idx],
    }))
    .sort((a, b) => b.rawProbability - a.rawProbability || a.number - b.number);

  const top = rankedCulprits[0];
  // Strictly evaluate confidence threshold on unrounded rawProbability
  const confidentCulprit = top.rawProbability >= highConfidenceThreshold;

  // Step 3: Decide next batch action (Bounded single retry ONLY on pure INFRA_FLAKE + !confidentCulprit)
  const prNumbers = batchPrs.map((p) => p.number);

  if (retryDecision.allow && !confidentCulprit) {
    return {
      action: 'BOUNDED_SINGLE_RETRY',
      retryAllowed: true,
      culpritPr: null,
      requeuePrs: prNumbers,
      nextBatches: [prNumbers],
      logTriage,
      retryDecision,
      rankedCulprits,
      rawFlakePosterior: rawFlakeProb,
      flakePosterior,
      reason: `Pure runner-infra flake (${logTriage.infraMatches.join(', ')}) with attemptsOnSha=${attemptsOnSha} < 1`,
    };
  }

  if (confidentCulprit) {
    const rest = prNumbers.filter((n) => n !== top.number);
    return {
      action: 'EVICT_CULPRIT_AND_REQUEUE_REST',
      retryAllowed: false,
      culpritPr: top.number,
      requeuePrs: rest,
      nextBatches: rest.length > 0 ? [rest] : [],
      logTriage,
      retryDecision,
      rankedCulprits,
      rawFlakePosterior: rawFlakeProb,
      flakePosterior,
      reason: `FACF high-confidence culprit PR #${top.number} (rawP=${top.rawProbability.toFixed(4)} >= ${highConfidenceThreshold})`,
    };
  }

  if (prNumbers.length === 1) {
    return {
      action: 'ISOLATED_CULPRIT_EJECT',
      retryAllowed: false,
      culpritPr: prNumbers[0],
      requeuePrs: [],
      nextBatches: [],
      logTriage,
      retryDecision,
      rankedCulprits,
      rawFlakePosterior: rawFlakeProb,
      flakePosterior,
      reason: `Singleton batch failed (${logTriage.classification}); ejecting PR #${prNumbers[0]}`,
    };
  }

  if (prNumbers.length <= batchStop4Threshold) {
    return {
      action: 'BATCHSTOP4_SINGLETON_SPLIT',
      retryAllowed: false,
      culpritPr: null,
      requeuePrs: prNumbers,
      nextBatches: prNumbers.map((n) => [n]),
      logTriage,
      retryDecision,
      rankedCulprits,
      rawFlakePosterior: rawFlakeProb,
      flakePosterior,
      reason: `Batch size ${prNumbers.length} <= BatchStop4 threshold (${batchStop4Threshold}); splitting to singletons`,
    };
  }

  const mid = Math.ceil(prNumbers.length / 2);
  return {
    action: 'BISECT_HALVE',
    retryAllowed: false,
    culpritPr: null,
    requeuePrs: prNumbers,
    nextBatches: [prNumbers.slice(0, mid), prNumbers.slice(mid)],
    logTriage,
    retryDecision,
    rankedCulprits,
    rawFlakePosterior: rawFlakeProb,
    flakePosterior,
    reason: `Batch size ${prNumbers.length} > ${batchStop4Threshold} without confident culprit; bisecting into 2 halves`,
  };
}

// ---------------------------------------------------------------------------
// Live GitHub GraphQL Client (Paginated, Fail-Closed)
// ---------------------------------------------------------------------------

function ghGraphql(query, variables = {}) {
  const args = ['api', 'graphql', '-f', `query=${query}`];
  for (const [key, val] of Object.entries(variables)) {
    if (val === null || val === undefined) continue;
    args.push('-F', `${key}=${val}`);
  }
  const raw = execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed.errors) && parsed.errors.length > 0) {
    throw new Error(`GITHUB_GRAPHQL_ERROR: ${parsed.errors.map((e) => e.message).join('; ')}`);
  }
  return parsed.data;
}

const MERGE_QUEUE_PAGE_QUERY = `
query($owner: String!, $repo: String!, $branch: String!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    mergeQueue(branch: $branch) {
      entries(first: 25, after: $cursor) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes {
          position
          state
          pullRequest {
            number
            files(first: 100) {
              pageInfo { hasNextPage }
              nodes { path }
            }
          }
        }
      }
    }
  }
}`;

const OPEN_PRS_PAGE_QUERY = `
query($owner: String!, $repo: String!, $cursor: String) {
  repository(owner: $owner, name: $repo) {
    pullRequests(states: OPEN, first: 20, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id
        number
        title
        state
        isDraft
        isInMergeQueue
        mergeStateStatus
        additions
        deletions
        createdAt
        labels(first: 25) { nodes { name } }
        files(first: 100) {
          pageInfo { hasNextPage }
          nodes { path }
        }
        reviewThreads(first: 100) {
          pageInfo { hasNextPage }
          nodes { isResolved }
        }
        commits(last: 1) {
          nodes {
            commit {
              statusCheckRollup {
                contexts(first: 100) {
                  pageInfo { hasNextPage }
                  nodes {
                    __typename
                    ... on CheckRun { name status conclusion }
                    ... on StatusContext { context state }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}`;

const ENQUEUE_PR_MUTATION = `
mutation($pullRequestId: ID!) {
  enqueuePullRequest(input: { pullRequestId: $pullRequestId }) {
    mergeQueueEntry { id position state }
  }
}`;

export function fetchLiveQueueAndPrSnapshot({ owner, repo, branch = 'main', graphql = ghGraphql }) {
  const queueEntries = [];
  const activeQueueFiles = new Set();
  let activeQueueFilesTruncated = false;
  let queueCursor = null;
  let totalQueueCount = 0;

  while (true) {
    const data = graphql(MERGE_QUEUE_PAGE_QUERY, { owner, repo, branch, cursor: queueCursor });
    const mq = data?.repository?.mergeQueue;
    if (!mq || !mq.entries || !Array.isArray(mq.entries.nodes)) {
      throw new Error(`MERGE_QUEUE_UNAVAILABLE: mergeQueue(${branch}) returned null or malformed payload`);
    }
    totalQueueCount = mq.entries.totalCount ?? totalQueueCount;
    for (const node of mq.entries.nodes) {
      queueEntries.push(node);
      if (node?.pullRequest?.files?.pageInfo?.hasNextPage) {
        activeQueueFilesTruncated = true;
      }
      for (const f of node?.pullRequest?.files?.nodes || []) {
        if (f?.path) activeQueueFiles.add(normalizeRepoPath(f.path));
      }
    }
    if (!mq.entries.pageInfo?.hasNextPage) break;
    queueCursor = mq.entries.pageInfo.endCursor;
    if (!queueCursor) break;
  }

  const openPrs = [];
  let prCursor = null;
  while (true) {
    const data = graphql(OPEN_PRS_PAGE_QUERY, { owner, repo, cursor: prCursor });
    const conn = data?.repository?.pullRequests;
    if (!conn || !Array.isArray(conn.nodes)) {
      throw new Error('OPEN_PRS_UNAVAILABLE: pullRequests returned null or malformed payload');
    }
    for (const node of conn.nodes) {
      const threads = node?.reviewThreads?.nodes || [];
      const unresolvedThreadCount = threads.filter((t) => t && t.isResolved === false).length;
      const rollupContexts = node?.commits?.nodes?.[0]?.commit?.statusCheckRollup?.contexts;
      openPrs.push({
        id: node.id,
        number: node.number,
        title: node.title,
        state: node.state,
        isDraft: Boolean(node.isDraft),
        isInMergeQueue: Boolean(node.isInMergeQueue),
        mergeStateStatus: node.mergeStateStatus,
        additions: node.additions ?? 0,
        deletions: node.deletions ?? 0,
        createdAt: node.createdAt,
        labels: (node.labels?.nodes || []).map((l) => l.name),
        files: (node.files?.nodes || []).map((f) => f.path),
        filesTruncated: Boolean(node.files?.pageInfo?.hasNextPage),
        unresolvedThreadCount,
        reviewThreadsTruncated: Boolean(node.reviewThreads?.pageInfo?.hasNextPage),
        statusCheckRollup: rollupContexts?.nodes || [],
        checksTruncated: Boolean(rollupContexts?.pageInfo?.hasNextPage),
      });
    }
    if (!conn.pageInfo?.hasNextPage) break;
    prCursor = conn.pageInfo.endCursor;
    if (!prCursor) break;
  }

  return {
    totalQueueCount,
    queueEntries,
    activeQueueFiles: [...activeQueueFiles].sort(),
    activeQueueFilesTruncated,
    openPrs,
  };
}

function parseCliArgs(argv) {
  const opts = {
    owner: 'KEYFLOWOS',
    repo: 'KEYFLOWOS',
    branch: 'main',
    apply: false,
    json: false,
    maxEnqueue: 4,
    arrivalRatePerHr: 10,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') opts.apply = true;
    else if (arg === '--dry-run') opts.apply = false;
    else if (arg === '--json') opts.json = true;
    else if (arg === '--owner' && argv[i + 1]) opts.owner = argv[++i];
    else if (arg === '--repo' && argv[i + 1]) opts.repo = argv[++i];
    else if (arg === '--branch' && argv[i + 1]) opts.branch = argv[++i];
    else if (arg === '--max-enqueue' && argv[i + 1]) {
      const rawVal = String(argv[++i]).trim();
      if (!/^\d+$/.test(rawVal)) {
        throw new RangeError(`--max-enqueue must be an integer in [0, ${DEFAULT_MAX_ENQUEUE_HARD_CAP}]`);
      }
      const parsed = Number.parseInt(rawVal, 10);
      if (parsed < 0 || parsed > DEFAULT_MAX_ENQUEUE_HARD_CAP) {
        throw new RangeError(`--max-enqueue must be an integer in [0, ${DEFAULT_MAX_ENQUEUE_HARD_CAP}]`);
      }
      opts.maxEnqueue = parsed;
    } else if (arg === '--arrival-rate' && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new RangeError('--arrival-rate must be a finite number >= 0');
      }
      opts.arrivalRatePerHr = parsed;
    }
  }
  return opts;
}

function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  const snapshot = fetchLiveQueueAndPrSnapshot({
    owner: opts.owner,
    repo: opts.repo,
    branch: opts.branch,
  });

  const pressure = evaluateQueuePressure({
    queueLength: snapshot.totalQueueCount,
    arrivalRatePerHr: opts.arrivalRatePerHr,
  });

  const effectiveMaxWave = Math.min(opts.maxEnqueue, pressure.recommendedMaxEnqueue);
  const wave = selectConflictFreeEnqueueWave({
    openPrs: snapshot.openPrs,
    activeQueueFiles: snapshot.activeQueueFiles,
    activeQueueFilesTruncated: snapshot.activeQueueFilesTruncated,
    maxWaveSize: effectiveMaxWave,
  });

  const enqueued = [];
  const unexpectedErrors = [];

  if (opts.apply) {
    for (const pr of wave.selectedWave) {
      if (!pr.id) {
        unexpectedErrors.push({ number: pr.number, error: 'MISSING_PR_NODE_ID' });
        continue;
      }
      try {
        const res = ghGraphql(ENQUEUE_PR_MUTATION, { pullRequestId: pr.id });
        enqueued.push({
          number: pr.number,
          position: res?.enqueuePullRequest?.mergeQueueEntry?.position ?? null,
          state: res?.enqueuePullRequest?.mergeQueueEntry?.state ?? 'QUEUED',
        });
      } catch (err) {
        unexpectedErrors.push({ number: pr.number, error: String(err?.message || err) });
      }
    }
  }

  const report = {
    mode: opts.apply ? 'APPLY' : 'DRY_RUN',
    repository: `${opts.owner}/${opts.repo}`,
    branch: opts.branch,
    pressure,
    waveSummary: wave.summary,
    selectedWave: wave.selectedWave.map((p) => ({
      number: p.number,
      diffLoc: p.diffLoc,
      blrdFastLane: p.blrdFastLane,
      fileCount: p.files.length,
      title: p.title,
    })),
    deferredOverlapCount: wave.deferredOverlap.length,
    enqueued,
    unexpectedErrors,
  };

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    const lines = [
      `## ORCH-03 Autonomous Merge-Train Report (${report.mode})`,
      '',
      `- **Repository:** \`${report.repository}\` (branch \`${report.branch}\`)`,
      `- **Queue depth:** ${pressure.queueLength} | **Pressure:** \`${pressure.pressureLevel}\` (\`rho=${pressure.utilizationRho}\`, capacity \`${pressure.effectiveCapacityPerHr} PRs/hr\`, est. drain \`${pressure.estimatedDrainHours}h\`)`,
      `- **Multi-agent WIP brake (new PR creation):** ${pressure.wipBrakeActive ? 'ACTIVE (paused)' : 'OPEN'}`,
      `- **Open PRs scanned:** ${wave.summary.scanned} | **Eligible CLEAN:** ${wave.summary.eligibleBeforeOverlap} | **Selected (0-overlap):** ${wave.summary.selected} | **Deferred by overlap:** ${wave.summary.deferredByOverlap}`,
    ];
    for (const item of report.selectedWave) {
      lines.push(
        `  - PR #${item.number} (${item.blrdFastLane ? 'BLRD-FAST' : 'STD'}, ${item.diffLoc} LOC, ${item.fileCount} files): ${item.title.slice(0, 72)}`,
      );
    }
    if (opts.apply) {
      lines.push(`- **Enqueued:** ${enqueued.length} | **Unexpected mutation errors:** ${unexpectedErrors.length}`);
    }
    process.stdout.write(`${lines.join('\n')}\n`);
  }

  if (unexpectedErrors.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
