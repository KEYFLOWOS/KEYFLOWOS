#!/usr/bin/env node
/**
 * CI-SAFE-RTS-01 / H3 Core: Autonomous Merge Train Planner.
 *
 * Implements three peer-reviewed continuous-integration algorithms (RD-DOSSIER-003):
 *  1. Conflict-Free Speculation Graph & BLRD (Bypassing Large Diffs):
 *     Ananthanarayanan et al. (Uber SubmitQueue, EuroSys '19) + arXiv:2501.03440 (2025).
 *     Packs mutually file-disjoint green PRs into parallel waves while letting small,
 *     low-risk PRs bypass large multi-subsystem diffs.
 *  2. BatchStop4 Culprit Isolation:
 *     Beheshtian, Bavand & Rigby (2021) + Fallahzadeh, Bavand & Rigby (ICSE-SEIP '23).
 *     Halves failing batches > 4 and splits batches <= 4 into singletons to minimize
 *     expected culprit-finding runs.
 *  3. Flake-Aware Culprit Finding (FACF) Bayesian Posterior:
 *     Henderson, Dorward, Nickell, Johnston & Kondareddy (Google, 2023) & SafeRevert (ICST '24).
 *     Computes exact normalized posterior probabilities over transition commit index c
 *     plus an explicit NO_CULPRIT_FLAKE hypothesis under known historical test flake rate.
 *
 * Deterministic-first (LC-D40a), zero external dependencies (D-403), pure Node 22 ESM.
 */

/**
 * Pack conflict-free waves of green PRs using file-overlap interference avoidance
 * (Uber SubmitQueue Speculation Graph) + BLRD (Bypassing Large Diffs).
 *
 * @param {Array<{
 *   number: number,
 *   files: string[],
 *   createdAtMs?: number,
 *   riskScore?: number
 * }>} prs
 * @param {{ maxBatchSize?: number, largeDiffThresholdFiles?: number }} [options]
 */
export function packConflictFreeWaves(
  prs,
  { maxBatchSize = 8, largeDiffThresholdFiles = 15 } = {},
) {
  if (!Array.isArray(prs)) {
    throw new TypeError('packConflictFreeWaves: prs must be an array');
  }
  const cap = Number.isInteger(maxBatchSize) && maxBatchSize > 0 ? maxBatchSize : 8;

  // BLRD + SJF deterministic ordering:
  // 1) small diffs (<= largeDiffThresholdFiles) before large diffs
  // 2) lower riskScore first
  // 3) fewer touched files first
  // 4) older PRs first (FIFO fairness)
  // 5) PR number tie-breaker
  const sorted = [...prs].sort((a, b) => {
    const aLarge = (a.files?.length || 0) > largeDiffThresholdFiles ? 1 : 0;
    const bLarge = (b.files?.length || 0) > largeDiffThresholdFiles ? 1 : 0;
    if (aLarge !== bLarge) return aLarge - bLarge;
    const riskDiff = (a.riskScore ?? 0) - (b.riskScore ?? 0);
    if (riskDiff !== 0) return riskDiff;
    const sizeDiff = (a.files?.length || 0) - (b.files?.length || 0);
    if (sizeDiff !== 0) return sizeDiff;
    const ageDiff = (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0);
    if (ageDiff !== 0) return ageDiff;
    return a.number - b.number;
  });

  const waves = [];
  for (const pr of sorted) {
    const prFiles = new Set((pr.files || []).map((f) => String(f).replace(/\\/g, '/')));
    let placed = false;

    for (const wave of waves) {
      if (wave.prs.length >= cap) continue;
      let conflict = false;
      for (const f of prFiles) {
        if (wave.claimedFiles.has(f)) {
          conflict = true;
          break;
        }
      }
      if (!conflict) {
        wave.prs.push(pr.number);
        for (const f of prFiles) wave.claimedFiles.add(f);
        placed = true;
        break;
      }
    }

    if (!placed) {
      waves.push({
        prs: [pr.number],
        claimedFiles: new Set(prFiles),
      });
    }
  }

  return waves.map((w, idx) => ({
    waveIndex: idx + 1,
    prs: w.prs,
    fileCount: w.claimedFiles.size,
  }));
}

/**
 * Beheshtian, Bavand & Rigby (2021) BatchStop4 culprit isolation step.
 * - For batch size <= stopThreshold (default 4): split into individual PR singletons.
 * - For batch size > stopThreshold: bisect into two balanced halves.
 *
 * @param {number[]} batchPrNumbers
 * @param {{ stopThreshold?: number }} [options]
 */
export function planBatchStop4Bisection(batchPrNumbers, { stopThreshold = 4 } = {}) {
  if (!Array.isArray(batchPrNumbers) || batchPrNumbers.length === 0) {
    throw new RangeError('planBatchStop4Bisection: batchPrNumbers must be a non-empty array');
  }
  if (batchPrNumbers.length === 1) {
    return { action: 'ISOLATED_CULPRIT', culprit: batchPrNumbers[0], nextBatches: [] };
  }
  if (batchPrNumbers.length <= stopThreshold) {
    return {
      action: 'BATCHSTOP4_SINGLETON_SPLIT',
      culprit: null,
      nextBatches: batchPrNumbers.map((n) => [n]),
    };
  }
  const mid = Math.ceil(batchPrNumbers.length / 2);
  return {
    action: 'BISECT_HALVES',
    culprit: null,
    nextBatches: [batchPrNumbers.slice(0, mid), batchPrNumbers.slice(mid)],
  };
}

/**
 * Google Flake-Aware Culprit Finding (FACF, Henderson et al. 2023) Bayesian posterior.
 *
 * Hypotheses:
 *  - H_c (for c in 0..n-1): PR at index c introduced a deterministic breakage.
 *    For any test run at index i < c: P(fail | H_c) = baseFlakeRate.
 *    For any test run at index i >= c: P(fail | H_c) = trueFailRate.
 *  - H_flake: NO commit in the batch introduced a breakage (all failures are flakes).
 *    For every index i: P(fail | H_flake) = baseFlakeRate.
 *
 * @param {{
 *   batchPrNumbers: number[],
 *   observations: Array<{ index: number, passed: boolean }>,
 *   baseFlakeRate?: number,
 *   trueFailRate?: number,
 *   priorFlakeHypothesis?: number
 * }} input
 */
export function computeFacfCulpritPosterior({
  batchPrNumbers,
  observations,
  baseFlakeRate = 0.02,
  trueFailRate = 0.95,
  priorFlakeHypothesis = 0.15,
}) {
  if (!Array.isArray(batchPrNumbers) || batchPrNumbers.length === 0) {
    throw new RangeError('computeFacfCulpritPosterior: batchPrNumbers must be non-empty');
  }
  if (!Array.isArray(observations)) {
    throw new TypeError('computeFacfCulpritPosterior: observations must be an array');
  }
  if (
    typeof baseFlakeRate !== 'number' ||
    typeof trueFailRate !== 'number' ||
    !Number.isFinite(baseFlakeRate) ||
    !Number.isFinite(trueFailRate) ||
    !(baseFlakeRate > 0 && baseFlakeRate < trueFailRate && trueFailRate < 1)
  ) {
    throw new RangeError('computeFacfCulpritPosterior: require 0 < baseFlakeRate < trueFailRate < 1');
  }
  if (
    typeof priorFlakeHypothesis !== 'number' ||
    !Number.isFinite(priorFlakeHypothesis) ||
    !(priorFlakeHypothesis > 0 && priorFlakeHypothesis < 1)
  ) {
    throw new RangeError('computeFacfCulpritPosterior: require 0 < priorFlakeHypothesis < 1');
  }

  const n = batchPrNumbers.length;
  const perCommitPrior = (1 - priorFlakeHypothesis) / n;

  // Log-likelihood computation for numerical stability
  const logScores = [];
  for (let c = 0; c < n; c++) {
    let ll = Math.log(perCommitPrior);
    for (const obs of observations) {
      if (obs.index < 0 || obs.index >= n) {
        throw new RangeError(`Observation index ${obs.index} out of bounds [0, ${n - 1}]`);
      }
      const pFail = obs.index >= c ? trueFailRate : baseFlakeRate;
      ll += Math.log(obs.passed ? 1 - pFail : pFail);
    }
    logScores.push({ key: `PR#${batchPrNumbers[c]}`, index: c, prNumber: batchPrNumbers[c], ll });
  }

  let flakeLl = Math.log(priorFlakeHypothesis);
  for (const obs of observations) {
    flakeLl += Math.log(obs.passed ? 1 - baseFlakeRate : baseFlakeRate);
  }
  logScores.push({ key: 'NO_CULPRIT_FLAKE', index: -1, prNumber: null, ll: flakeLl });

  const maxLl = Math.max(...logScores.map((s) => s.ll));
  const weights = logScores.map((s) => ({ ...s, w: Math.exp(s.ll - maxLl) }));
  const totalW = weights.reduce((acc, s) => acc + s.w, 0);

  // Compute exact unrounded probabilities + largest-remainder 4-decimal rounding so display sums to 1.0000
  const SCALE = 10_000;
  const rawItems = weights.map((s) => {
    const rawProbability = s.w / totalW;
    const scaled = rawProbability * SCALE;
    const floored = Math.floor(scaled);
    return { ...s, rawProbability, floored, rem: scaled - floored };
  });
  let remainderUnits = SCALE - rawItems.reduce((acc, r) => acc + r.floored, 0);
  const byRemainder = [...rawItems].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < remainderUnits; i++) {
    byRemainder[i % byRemainder.length].floored += 1;
  }

  const posteriors = rawItems.map((s) => ({
    key: s.key,
    index: s.index,
    prNumber: s.prNumber,
    rawProbability: s.rawProbability,
    probability: Number((s.floored / SCALE).toFixed(4)),
  }));

  const sorted = [...posteriors].sort((a, b) => b.rawProbability - a.rawProbability);
  const top = sorted[0];
  const flakeEntry = posteriors.find((p) => p.key === 'NO_CULPRIT_FLAKE');

  return {
    mostLikely: top,
    flakeProbability: flakeEntry.probability,
    posteriors,
    confidentCulprit: top.key !== 'NO_CULPRIT_FLAKE' && top.rawProbability >= 0.85,
    confidentFlake: top.key === 'NO_CULPRIT_FLAKE' && top.rawProbability >= 0.7,
  };
}
