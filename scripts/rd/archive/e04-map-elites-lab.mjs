/**
 * U07 — 4-Arm Controlled Evolutionary R&D Lab for Engine E04 Dispatch Heuristics.
 *
 * Strictly offline, zero-LLM (`llmCalls: 0`), frozen-evaluator benchmark comparing:
 *   - Arm A: Naive first-fit baseline
 *   - Arm B: Priority + earliest-deadline greedy
 *   - Arm C: Seeded random parameter search (equal trial budget)
 *   - Arm D: MAP-Elites Quality-Diversity Archive (behavioral grid + targeted mutation)
 *
 * All finalists are scored on a sealed holdout set separated from discovery cases.
 * No candidate can modify the evaluator, permissions, or production code.
 */
import {
  buildSyntheticDispatchCases,
  computeEvaluatorDigest,
  evaluateDispatchAssignment,
  travelMinutes,
} from '../evaluators/e04-dispatch-evaluator.mjs';

function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parameterized pure constructive dispatch policy evaluated by the frozen verifier.
 */
export function runDispatchPolicy(dispatchCase, weights) {
  const jobs = [...dispatchCase.jobs].sort((a, b) => {
    const scoreA =
      weights.priorityW * a.priority -
      weights.deadlineW * (a.windowEndMin / 60) -
      weights.durationW * (a.durationMin / 60);
    const scoreB =
      weights.priorityW * b.priority -
      weights.deadlineW * (b.windowEndMin / 60) -
      weights.durationW * (b.durationMin / 60);
    return scoreB - scoreA;
  });

  const schedules = new Map(
    dispatchCase.technicians.map((t) => [
      t.id,
      { tech: t, jobs: [], lastEnd: t.shiftStartMin, lastZone: t.homeZone },
    ]),
  );

  const assignments = [];
  for (const job of jobs) {
    let bestChoice = null;
    for (const st of schedules.values()) {
      if (!st.tech.skills.includes(job.requiredSkill)) continue;
      if (st.jobs.length >= st.tech.maxJobs) continue;
      const travel = st.jobs.length === 0 ? 0 : travelMinutes(st.lastZone, job.zone);
      const earliestStart = Math.max(job.windowStartMin, st.lastEnd + travel);
      const endMin = earliestStart + job.durationMin;
      if (endMin > job.windowEndMin || endMin > st.tech.shiftEndMin) continue;

      const idleWait = earliestStart - st.lastEnd;
      const cost =
        weights.travelW * travel +
        weights.idleW * idleWait +
        weights.loadW * st.jobs.length * 15;
      if (!bestChoice || cost < bestChoice.cost) {
        bestChoice = { techId: st.tech.id, startMin: earliestStart, endMin, cost, zone: job.zone };
      }
    }

    if (bestChoice) {
      const st = schedules.get(bestChoice.techId);
      st.jobs.push(job.id);
      st.lastEnd = bestChoice.endMin;
      st.lastZone = bestChoice.zone;
      assignments.push({
        jobId: job.id,
        technicianId: bestChoice.techId,
        startMin: bestChoice.startMin,
      });
    }
  }
  return assignments;
}

function evaluatePolicyOnCases(cases, weights) {
  let totalScore = 0;
  let totalAssigned = 0;
  let totalJobs = 0;
  let totalTravel = 0;
  let totalUtil = 0;
  let feasibleCases = 0;

  for (const c of cases) {
    const assignments = runDispatchPolicy(c, weights);
    const res = evaluateDispatchAssignment(c, assignments);
    if (!res.feasible) {
      return { feasible: false, totalScore: Number.NEGATIVE_INFINITY, feasibleRate: 0 };
    }
    feasibleCases++;
    totalScore += res.score;
    totalAssigned += res.assignedCount;
    totalJobs += res.totalJobs;
    totalTravel += res.totalTravelMin;
    totalUtil += res.utilization;
  }

  return {
    feasible: true,
    feasibleRate: feasibleCases / Math.max(1, cases.length),
    totalScore: Number(totalScore.toFixed(2)),
    coverageRate: Number((totalAssigned / Math.max(1, totalJobs)).toFixed(4)),
    meanUtilization: Number((totalUtil / Math.max(1, cases.length)).toFixed(4)),
    totalTravelMin: totalTravel,
  };
}

/**
 * Executes the 4-Arm controlled experiment with equal trial budgets and sealed holdout evaluation.
 */
export function runE04BenchmarkExperiment(options = {}) {
  const discoverySeed = options.discoverySeed ?? 20261215;
  const holdoutSeed = options.holdoutSeed ?? 99887766;
  const budgetTrials = Math.min(60, Math.max(8, options.budgetTrials ?? 24));

  const discoveryCases = buildSyntheticDispatchCases(discoverySeed, 8);
  const holdoutCases = buildSyntheticDispatchCases(holdoutSeed, 8);
  const evaluatorDigest = computeEvaluatorDigest(holdoutCases);

  // Arm A: Naive first-fit baseline
  const armAWeights = { priorityW: 0, deadlineW: 0, durationW: 0, travelW: 0, idleW: 1, loadW: 0 };
  const armAHoldout = evaluatePolicyOnCases(holdoutCases, armAWeights);

  // Arm B: Priority + earliest-deadline greedy
  const armBWeights = { priorityW: 2.0, deadlineW: 1.5, durationW: 0.5, travelW: 1.0, idleW: 0.5, loadW: 0.5 };
  const armBHoldout = evaluatePolicyOnCases(holdoutCases, armBWeights);

  // Arm C: Seeded random parameter search (equal trial budget)
  const randC = mulberry32(discoverySeed + 101);
  let bestC = { weights: armBWeights, discovery: evaluatePolicyOnCases(discoveryCases, armBWeights) };
  for (let i = 0; i < budgetTrials; i++) {
    const cand = {
      priorityW: Number((randC() * 5).toFixed(3)),
      deadlineW: Number((randC() * 5).toFixed(3)),
      durationW: Number((randC() * 3).toFixed(3)),
      travelW: Number((randC() * 3).toFixed(3)),
      idleW: Number((randC() * 2).toFixed(3)),
      loadW: Number((randC() * 3).toFixed(3)),
    };
    const ev = evaluatePolicyOnCases(discoveryCases, cand);
    if (ev.feasible && ev.totalScore > bestC.discovery.totalScore) {
      bestC = { weights: cand, discovery: ev };
    }
  }
  const armCHoldout = evaluatePolicyOnCases(holdoutCases, bestC.weights);

  // Arm D: MAP-Elites Quality-Diversity Archive (behavioral bins: utilization x travel)
  const randD = mulberry32(discoverySeed + 202);
  const archive = new Map();
  const insertElite = (weights, ev) => {
    if (!ev.feasible) return;
    const utilBin = Math.min(3, Math.floor(ev.meanUtilization * 4));
    const travelBin = Math.min(3, Math.floor(ev.totalTravelMin / 500));
    const cell = `${utilBin}:${travelBin}`;
    const prev = archive.get(cell);
    if (!prev || ev.totalScore > prev.discovery.totalScore) {
      archive.set(cell, { cell, weights, discovery: ev });
    }
  };
  insertElite(armAWeights, evaluatePolicyOnCases(discoveryCases, armAWeights));
  insertElite(armBWeights, evaluatePolicyOnCases(discoveryCases, armBWeights));

  for (let i = 0; i < budgetTrials; i++) {
    const elites = Array.from(archive.values());
    const parent = elites[Math.floor(randD() * elites.length)].weights;
    const mutate = (v, max) => Math.max(0, Math.min(max, Number((v + (randD() - 0.5) * 1.4).toFixed(3))));
    const child = {
      priorityW: mutate(parent.priorityW, 5),
      deadlineW: mutate(parent.deadlineW, 5),
      durationW: mutate(parent.durationW, 3),
      travelW: mutate(parent.travelW, 3),
      idleW: mutate(parent.idleW, 2),
      loadW: mutate(parent.loadW, 3),
    };
    insertElite(child, evaluatePolicyOnCases(discoveryCases, child));
  }

  const bestElite = Array.from(archive.values()).sort(
    (a, b) => b.discovery.totalScore - a.discovery.totalScore,
  )[0];
  const armDHoldout = evaluatePolicyOnCases(holdoutCases, bestElite.weights);

  return {
    evaluatorDigest,
    budgetTrials,
    llmCalls: 0,
    productionAuthority: false,
    arms: {
      armA_baseline: armAHoldout,
      armB_greedy: armBHoldout,
      armC_random_search: armCHoldout,
      armD_map_elites: {
        ...armDHoldout,
        archiveCellsFilled: archive.size,
      },
    },
  };
}
