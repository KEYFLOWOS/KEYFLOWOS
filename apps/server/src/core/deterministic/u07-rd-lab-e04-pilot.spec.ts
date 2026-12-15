import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

interface SyntheticTech {
  readonly id: string;
  readonly skills: readonly string[];
}

interface SyntheticJob {
  readonly id: string;
  readonly requiredSkill: string;
  readonly windowStartMin: number;
}

interface SyntheticCase {
  readonly technicians: readonly SyntheticTech[];
  readonly jobs: readonly SyntheticJob[];
}

interface EvalResult {
  readonly feasible: boolean;
  readonly score: number;
  readonly violations: readonly string[];
}

interface ArmOutcome {
  readonly feasible: boolean;
  readonly totalScore: number;
  readonly archiveCellsFilled?: number;
}

interface BenchmarkOutcome {
  readonly evaluatorDigest: string;
  readonly llmCalls: number;
  readonly productionAuthority: boolean;
  readonly arms: {
    readonly armA_baseline: ArmOutcome;
    readonly armB_greedy: ArmOutcome;
    readonly armC_random_search: ArmOutcome;
    readonly armD_map_elites: ArmOutcome;
  };
}

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..');

async function loadEvaluator(): Promise<{
  buildSyntheticDispatchCases: (seed: number, count: number) => SyntheticCase[];
  evaluateDispatchAssignment: (
    c: SyntheticCase,
    a: ReadonlyArray<{ jobId: string; technicianId: string; startMin: number }>,
  ) => EvalResult;
}> {
  const url = pathToFileURL(
    path.join(REPO_ROOT, 'scripts', 'rd', 'evaluators', 'e04-dispatch-evaluator.mjs'),
  ).href;
  return (await import(url)) as ReturnType<typeof loadEvaluator>;
}

async function loadLab(): Promise<{
  runE04BenchmarkExperiment: (opts?: { budgetTrials?: number }) => BenchmarkOutcome;
}> {
  const url = pathToFileURL(
    path.join(REPO_ROOT, 'scripts', 'rd', 'archive', 'e04-map-elites-lab.mjs'),
  ).href;
  return (await import(url)) as ReturnType<typeof loadLab>;
}

describe('U07: Isolated Offline Evolutionary R&D Lab & Frozen E04 Dispatch Evaluator', () => {
  it('NEGATIVE CONTROL: frozen evaluator rejects skill mismatch, shift violation, and overlapping assignments', async () => {
    const { buildSyntheticDispatchCases, evaluateDispatchAssignment } = await loadEvaluator();
    const sampleCase = buildSyntheticDispatchCases(42, 1)[0];
    const tech = sampleCase.technicians[0];
    const wrongSkillJob = sampleCase.jobs.find((j) => !tech.skills.includes(j.requiredSkill));
    if (wrongSkillJob) {
      const badSkill = evaluateDispatchAssignment(sampleCase, [
        { jobId: wrongSkillJob.id, technicianId: tech.id, startMin: wrongSkillJob.windowStartMin },
      ]);
      expect(badSkill.feasible).toBe(false);
      expect(badSkill.score).toBe(Number.NEGATIVE_INFINITY);
      expect(badSkill.violations.some((v) => v.includes('skill mismatch'))).toBe(true);
    }

    const matchingJob = sampleCase.jobs.find((j) => tech.skills.includes(j.requiredSkill));
    if (matchingJob) {
      const badShift = evaluateDispatchAssignment(sampleCase, [
        { jobId: matchingJob.id, technicianId: tech.id, startMin: 120 },
      ]);
      expect(badShift.feasible).toBe(false);
      expect(badShift.violations.some((v) => v.includes('shift violation'))).toBe(true);

      const dupJob = evaluateDispatchAssignment(sampleCase, [
        { jobId: matchingJob.id, technicianId: tech.id, startMin: matchingJob.windowStartMin },
        { jobId: matchingJob.id, technicianId: tech.id, startMin: matchingJob.windowStartMin },
      ]);
      expect(dupJob.feasible).toBe(false);
      expect(dupJob.violations.some((v) => v.includes('duplicate assignment'))).toBe(true);
    }
  });

  it('runs deterministic 4-Arm E04 benchmark (Baseline vs Greedy vs Random Search vs MAP-Elites) with 0 LLM calls and reproducible sealed holdout digest', async () => {
    const { runE04BenchmarkExperiment } = await loadLab();
    const run1 = runE04BenchmarkExperiment({ budgetTrials: 16 });
    const run2 = runE04BenchmarkExperiment({ budgetTrials: 16 });

    expect(run1.llmCalls).toBe(0);
    expect(run1.productionAuthority).toBe(false);
    expect(run1.evaluatorDigest).toBe(run2.evaluatorDigest);
    expect(run1.arms.armD_map_elites.totalScore).toBe(run2.arms.armD_map_elites.totalScore);

    expect(run1.arms.armA_baseline.feasible).toBe(true);
    expect(run1.arms.armB_greedy.feasible).toBe(true);
    expect(run1.arms.armC_random_search.feasible).toBe(true);
    expect(run1.arms.armD_map_elites.feasible).toBe(true);
    expect(run1.arms.armD_map_elites.archiveCellsFilled ?? 0).toBeGreaterThanOrEqual(1);
    expect(run1.arms.armD_map_elites.totalScore).toBeGreaterThanOrEqual(run1.arms.armA_baseline.totalScore);
  });
});
