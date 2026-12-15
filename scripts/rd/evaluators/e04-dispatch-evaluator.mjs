/**
 * U07 — Frozen Independent Evaluator for E04 Technician/Clinic Dispatch Pilot.
 *
 * Strictly offline R&D benchmark evaluator (zero production authority, zero network,
 * zero LLM calls). Hard feasibility constraints ALWAYS precede objective scoring:
 *   1. Every assigned technician holds all required skills.
 *   2. Every assigned job fits inside the technician's shift window and job window.
 *   3. Zero time-interval overlaps per technician (including travel buffer).
 *   4. Technician daily job capacity is never exceeded.
 *
 * Any candidate producing even a single hard-constraint violation is immediately
 * rejected (`feasible: false`, `score: -Infinity`).
 */
import crypto from 'node:crypto';

export const EVALUATOR_VERSION = 'e04-dispatch-eval-v1.0.0';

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
 * Generates deterministic synthetic multi-skill dispatch scenarios (discovery vs sealed holdout).
 */
export function buildSyntheticDispatchCases(seed, count) {
  const rand = mulberry32(seed);
  const skillsPool = ['hvac_diag', 'hvac_install', 'electrical', 'audiology', 'triage'];
  const cases = [];

  for (let c = 0; c < count; c++) {
    const techCount = 3 + Math.floor(rand() * 4); // 3..6 techs
    const jobCount = 8 + Math.floor(rand() * 10); // 8..17 jobs

    const technicians = [];
    for (let t = 0; t < techCount; t++) {
      const s1 = skillsPool[t % skillsPool.length];
      const s2 = skillsPool[(t + 1 + Math.floor(rand() * 2)) % skillsPool.length];
      const zone = Math.floor(rand() * 4); // 4 regional zones
      technicians.push({
        id: `tech_${c}_${t}`,
        skills: Array.from(new Set([s1, s2])),
        shiftStartMin: 480, // 08:00
        shiftEndMin: 1020, // 17:00
        maxJobs: 4 + Math.floor(rand() * 3),
        homeZone: zone,
      });
    }

    const jobs = [];
    for (let j = 0; j < jobCount; j++) {
      const skill = skillsPool[Math.floor(rand() * skillsPool.length)];
      const durationMin = [30, 45, 60, 90][Math.floor(rand() * 4)];
      const windowStartMin = 480 + Math.floor(rand() * 7) * 60;
      const windowEndMin = Math.min(1020, windowStartMin + durationMin + 60 + Math.floor(rand() * 3) * 30);
      jobs.push({
        id: `job_${c}_${j}`,
        requiredSkill: skill,
        durationMin,
        windowStartMin,
        windowEndMin,
        priority: 1 + Math.floor(rand() * 5),
        zone: Math.floor(rand() * 4),
      });
    }

    cases.push({ caseId: `case_${seed}_${c}`, technicians, jobs });
  }
  return cases;
}

export function travelMinutes(zoneA, zoneB) {
  if (zoneA === zoneB) return 10;
  return 15 + Math.abs(zoneA - zoneB) * 10;
}

/**
 * Frozen hard-constraint verifier & lexicographic scorer for a single case assignment.
 */
export function evaluateDispatchAssignment(dispatchCase, assignments) {
  const techById = new Map(dispatchCase.technicians.map((t) => [t.id, t]));
  const jobById = new Map(dispatchCase.jobs.map((j) => [j.id, j]));
  const violations = [];
  const seenJobs = new Set();
  const byTech = new Map();

  if (!Array.isArray(assignments)) {
    return {
      feasible: false,
      violations: ['assignments must be an array'],
      assignedCount: 0,
      priorityScore: 0,
      totalTravelMin: 0,
      score: Number.NEGATIVE_INFINITY,
    };
  }

  for (const a of assignments) {
    const tech = techById.get(a.technicianId);
    const job = jobById.get(a.jobId);
    if (!tech) {
      violations.push(`unknown technician ${a.technicianId}`);
      continue;
    }
    if (!job) {
      violations.push(`unknown job ${a.jobId}`);
      continue;
    }
    if (seenJobs.has(job.id)) {
      violations.push(`duplicate assignment for job ${job.id}`);
      continue;
    }
    seenJobs.add(job.id);

    if (!tech.skills.includes(job.requiredSkill)) {
      violations.push(`skill mismatch: ${tech.id} lacks ${job.requiredSkill} for ${job.id}`);
    }
    const endMin = a.startMin + job.durationMin;
    if (a.startMin < tech.shiftStartMin || endMin > tech.shiftEndMin) {
      violations.push(`shift violation: ${job.id} [${a.startMin},${endMin}] outside ${tech.id} shift`);
    }
    if (a.startMin < job.windowStartMin || endMin > job.windowEndMin) {
      violations.push(`window violation: ${job.id} [${a.startMin},${endMin}] outside [${job.windowStartMin},${job.windowEndMin}]`);
    }

    const list = byTech.get(tech.id) ?? [];
    list.push({ ...a, endMin, zone: job.zone, priority: job.priority });
    byTech.set(tech.id, list);
  }

  let totalTravelMin = 0;
  let priorityScore = 0;
  let totalAssignedMinutes = 0;
  let totalAvailableMinutes = 0;

  for (const tech of dispatchCase.technicians) {
    totalAvailableMinutes += tech.shiftEndMin - tech.shiftStartMin;
    const list = (byTech.get(tech.id) ?? []).sort((x, y) => x.startMin - y.startMin);
    if (list.length > tech.maxJobs) {
      violations.push(`capacity violation: ${tech.id} assigned ${list.length} > max ${tech.maxJobs}`);
    }
    let prevZone = tech.homeZone;
    let prevEnd = tech.shiftStartMin;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const travel = travelMinutes(prevZone, item.zone);
      if (i > 0 && item.startMin < prevEnd + travel) {
        violations.push(
          `overlap/travel violation on ${tech.id}: ${item.jobId} starts ${item.startMin} < prevEnd ${prevEnd} + travel ${travel}`,
        );
      }
      totalTravelMin += travel;
      priorityScore += item.priority;
      totalAssignedMinutes += item.endMin - item.startMin;
      prevZone = item.zone;
      prevEnd = item.endMin;
    }
  }

  if (violations.length > 0) {
    return {
      feasible: false,
      violations,
      assignedCount: 0,
      priorityScore: 0,
      totalTravelMin,
      utilization: 0,
      score: Number.NEGATIVE_INFINITY,
    };
  }

  const assignedCount = seenJobs.size;
  const utilization = totalAvailableMinutes > 0 ? totalAssignedMinutes / totalAvailableMinutes : 0;
  // Lexicographic composite: jobs assigned >> priority >> negative travel
  const score = assignedCount * 1000 + priorityScore * 50 - totalTravelMin * 0.5;
  return {
    feasible: true,
    violations: [],
    assignedCount,
    totalJobs: dispatchCase.jobs.length,
    priorityScore,
    totalTravelMin,
    utilization: Number(utilization.toFixed(4)),
    score: Number(score.toFixed(2)),
  };
}

export function computeEvaluatorDigest(cases) {
  return crypto
    .createHash('sha256')
    .update(EVALUATOR_VERSION + ':' + JSON.stringify(cases))
    .digest('hex');
}
