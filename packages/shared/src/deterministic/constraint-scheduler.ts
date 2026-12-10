/**
 * LC-D41 Phase 4 (M03 — Constraint Solver & Scheduling Engine, Zero-AI).
 *
 * Deterministic multi-constraint assignment engine for service dispatch, clinic
 * practitioner scheduling, and field technician routing (e.g. Med Domain clinics
 * and Continental HVAC dispatch).
 *
 * Constraints enforced deterministically:
 *   1. Required skills / certifications (`worker.skills` must cover `job.requiredSkills`)
 *   2. Territory / zone eligibility (`worker.territories` must include `job.territory` when specified)
 *   3. Time-window availability (`[job.startMinute, job.endMinute)` inside an available worker window)
 *   4. Non-overlapping assignment slots per worker
 *   5. Daily job count & total-minute capacity caps per worker
 *
 * Zero third-party dependencies. Zero LLM calls. Reproducible across runs.
 */

export interface TimeWindow {
  /** Inclusive start minute from start of day (0..1440). */
  startMinute: number;
  /** Exclusive end minute from start of day (0..1440). */
  endMinute: number;
}

export interface DispatchWorker {
  id: string;
  name?: string;
  skills: readonly string[];
  territories: readonly string[];
  availability: readonly TimeWindow[];
  /** Maximum number of jobs assignable to this worker in this schedule horizon. */
  maxJobs: number;
  /** Optional maximum total scheduled minutes. */
  maxMinutes?: number;
}

export interface DispatchJob {
  id: string;
  requiredSkills: readonly string[];
  territory?: string;
  window: TimeWindow;
  /** Higher number = scheduled first (default 0). */
  priority?: number;
}

export type UnassignedReason =
  | 'INVALID_WINDOW'
  | 'NO_SKILL_MATCH'
  | 'NO_TERRITORY_MATCH'
  | 'NO_AVAILABLE_WINDOW'
  | 'CAPACITY_EXCEEDED';

export interface JobAssignment {
  jobId: string;
  workerId: string;
  window: TimeWindow;
}

export interface UnassignedJob {
  jobId: string;
  reason: UnassignedReason;
}

export interface DispatchScheduleResult {
  assignments: JobAssignment[];
  unassigned: UnassignedJob[];
  workerUtilization: Record<string, { jobs: number; minutes: number }>;
}

function windowDuration(w: TimeWindow): number {
  return w.endMinute - w.startMinute;
}

function isValidWindow(w: TimeWindow): boolean {
  return (
    Number.isFinite(w.startMinute) &&
    Number.isFinite(w.endMinute) &&
    w.startMinute >= 0 &&
    w.endMinute > w.startMinute
  );
}

function windowsOverlap(a: TimeWindow, b: TimeWindow): boolean {
  return a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

function windowContains(outer: TimeWindow, inner: TimeWindow): boolean {
  return outer.startMinute <= inner.startMinute && outer.endMinute >= inner.endMinute;
}

function hasAllSkills(workerSkills: ReadonlySet<string>, required: readonly string[]): boolean {
  for (const s of required) {
    if (!workerSkills.has(s)) return false;
  }
  return true;
}

/**
 * Deterministically assigns jobs to workers while respecting skills, territories,
 * availability windows, non-overlap, and worker capacity caps.
 *
 * Uses priority-first ordering with MRV (most-constrained-job first) tie-breaking
 * and load-balanced worker selection (least-loaded eligible worker wins, tie-broken
 * lexicographically by worker.id for 100% deterministic output).
 */
export function solveDispatchSchedule(
  workers: readonly DispatchWorker[],
  jobs: readonly DispatchJob[],
): DispatchScheduleResult {
  const sortedWorkers = [...workers].sort((a, b) => a.id.localeCompare(b.id));
  const skillSets = new Map<string, Set<string>>();
  const territorySets = new Map<string, Set<string>>();
  const assignedWindows = new Map<string, TimeWindow[]>();
  const utilization: Record<string, { jobs: number; minutes: number }> = {};

  for (const w of sortedWorkers) {
    skillSets.set(w.id, new Set(w.skills));
    territorySets.set(w.id, new Set(w.territories));
    assignedWindows.set(w.id, []);
    utilization[w.id] = { jobs: 0, minutes: 0 };
  }

  const staticEligibleCount = (job: DispatchJob): number => {
    let count = 0;
    for (const w of sortedWorkers) {
      if (!hasAllSkills(skillSets.get(w.id)!, job.requiredSkills)) continue;
      if (job.territory && !territorySets.get(w.id)!.has(job.territory)) continue;
      if (!w.availability.some((avail) => windowContains(avail, job.window))) continue;
      count++;
    }
    return count;
  };

  // Sort by priority DESC, then fewest eligible workers ASC (MRV), then earliest start, then id.
  const orderedJobs = [...jobs].sort((a, b) => {
    const pDiff = (b.priority ?? 0) - (a.priority ?? 0);
    if (pDiff !== 0) return pDiff;
    const eligDiff = staticEligibleCount(a) - staticEligibleCount(b);
    if (eligDiff !== 0) return eligDiff;
    const startDiff = a.window.startMinute - b.window.startMinute;
    if (startDiff !== 0) return startDiff;
    return a.id.localeCompare(b.id);
  });

  const assignments: JobAssignment[] = [];
  const unassigned: UnassignedJob[] = [];

  for (const job of orderedJobs) {
    if (!isValidWindow(job.window)) {
      unassigned.push({ jobId: job.id, reason: 'INVALID_WINDOW' });
      continue;
    }

    const duration = windowDuration(job.window);
    const skillMatched = sortedWorkers.filter((w) =>
      hasAllSkills(skillSets.get(w.id)!, job.requiredSkills),
    );
    if (skillMatched.length === 0) {
      unassigned.push({ jobId: job.id, reason: 'NO_SKILL_MATCH' });
      continue;
    }

    const territoryMatched = job.territory
      ? skillMatched.filter((w) => territorySets.get(w.id)!.has(job.territory!))
      : skillMatched;
    if (territoryMatched.length === 0) {
      unassigned.push({ jobId: job.id, reason: 'NO_TERRITORY_MATCH' });
      continue;
    }

    const windowMatched = territoryMatched.filter((w) => {
      const fitsAvailability = w.availability.some((avail) => windowContains(avail, job.window));
      if (!fitsAvailability) return false;
      const existing = assignedWindows.get(w.id)!;
      return !existing.some((slot) => windowsOverlap(slot, job.window));
    });
    if (windowMatched.length === 0) {
      unassigned.push({ jobId: job.id, reason: 'NO_AVAILABLE_WINDOW' });
      continue;
    }

    const capacityMatched = windowMatched.filter((w) => {
      const u = utilization[w.id];
      if (u.jobs + 1 > w.maxJobs) return false;
      if (w.maxMinutes !== undefined && u.minutes + duration > w.maxMinutes) return false;
      return true;
    });
    if (capacityMatched.length === 0) {
      unassigned.push({ jobId: job.id, reason: 'CAPACITY_EXCEEDED' });
      continue;
    }

    // Load-balance: pick worker with fewest assigned minutes, then fewest jobs, then id.
    capacityMatched.sort((a, b) => {
      const ua = utilization[a.id];
      const ub = utilization[b.id];
      if (ua.minutes !== ub.minutes) return ua.minutes - ub.minutes;
      if (ua.jobs !== ub.jobs) return ua.jobs - ub.jobs;
      return a.id.localeCompare(b.id);
    });

    const chosen = capacityMatched[0];
    assignedWindows.get(chosen.id)!.push(job.window);
    utilization[chosen.id].jobs += 1;
    utilization[chosen.id].minutes += duration;
    assignments.push({
      jobId: job.id,
      workerId: chosen.id,
      window: { ...job.window },
    });
  }

  return { assignments, unassigned, workerUtilization: utilization };
}
