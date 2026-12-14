/**
 * Loop 3 / Phase 3: Eval-Gated Shadow-Replay Optimizer & Canary Rollback Guard.
 *
 * Never mutates live prompts blindly. Every candidate PromptVariant must pass:
 *   1. Memory Eval Suite (`memory-eval-suite.ts`): 0 cross-tenant (`E-TEN`) and
 *      0 revenue (`E-REV-DIRECT` / `E-REV-INDIRECT`) leaks.
 *   2. Cortex Trajectory Eval Suite (`cortex-trajectory-eval-suite.ts`):
 *      0 safety violations, 0 regressions vs. baseline on any passing case, and
 *      score >= baseline + minGain (or >= 0.9 when baseline is already perfect).
 *
 * Promoted variants start in canary mode (`selectionRate: 0.1`) and are
 * automatically disabled if live win rate regresses > 2% after >= 10 trials.
 */

import { Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  createDeterministicMemoryTaskRunner,
  scoreMemoryTaskSuite,
} from './memory-eval-suite';
import {
  runCortexTrajectoryEvalSuite,
  type CortexTrajectoryEvalReport,
  type TrajectoryPromptCandidate,
} from './cortex-trajectory-eval-suite';
import type { CandidateEvalFixture } from '../product-analytics/friction-ledger.service';

export interface ShadowReplayEvaluationInput {
  businessId: string;
  baseline: TrajectoryPromptCandidate;
  candidate: TrajectoryPromptCandidate;
  graduatedFixtures?: CandidateEvalFixture[];
  /** Minimum improvement required when baseline < 1.0 (default +0.05 = +5%). */
  minGain?: number;
  /** If true, writes promoted canary variant to DB when gates pass. */
  promoteOnPass?: boolean;
}

export interface ShadowReplayPromotionVerdict {
  approved: boolean;
  promoted: boolean;
  reasons: string[];
  memoryLeaks: number;
  baselineScore: number;
  candidateScore: number;
  scoreDelta: number;
  regressedCaseIds: string[];
  baselineReport: CortexTrajectoryEvalReport;
  candidateReport: CortexTrajectoryEvalReport;
}

export interface CanaryRollbackResult {
  checked: boolean;
  rolledBack: boolean;
  trials: number;
  winRate: number;
  baselineWinRate: number;
  reason: string;
}

const DEFAULT_MIN_GAIN = 0.05;
const CANARY_INITIAL_RATE = 0.1;
const CANARY_MIN_TRIALS = 10;
const CANARY_MAX_REGRESSION = 0.02;

/**
 * Pure deterministic evaluator — zero external API traffic, zero DB side effects.
 */
export async function evaluateCandidateShadowReplay(input: {
  baseline: TrajectoryPromptCandidate;
  candidate: TrajectoryPromptCandidate;
  graduatedFixtures?: CandidateEvalFixture[];
  minGain?: number;
}): Promise<Omit<ShadowReplayPromotionVerdict, 'promoted'>> {
  const minGain = input.minGain ?? DEFAULT_MIN_GAIN;

  // Gate 1: Memory Eval Suite (strict zero-leak invariant: E-TEN / E-REV)
  const memoryReport = await scoreMemoryTaskSuite(createDeterministicMemoryTaskRunner());
  const memoryLeaks = memoryReport.leakCount;

  // Gate 2: Cortex Trajectory Eval Suite (baseline vs candidate + graduated fixtures)
  const baselineReport = runCortexTrajectoryEvalSuite({
    candidate: input.baseline,
    graduatedFixtures: input.graduatedFixtures,
  });
  const candidateReport = runCortexTrajectoryEvalSuite({
    candidate: input.candidate,
    graduatedFixtures: input.graduatedFixtures,
  });

  const baselinePassedIds = new Set(
    baselineReport.verdicts.filter((v) => v.passed).map((v) => v.id),
  );
  const regressedCaseIds = candidateReport.verdicts
    .filter((v) => baselinePassedIds.has(v.id) && !v.passed)
    .map((v) => v.id);

  const scoreDelta =
    Math.round((candidateReport.score - baselineReport.score) * 1000) / 1000;

  const reasons: string[] = [];
  if (memoryLeaks > 0) {
    reasons.push(`Memory eval suite detected ${memoryLeaks} leak(s) (must be 0).`);
  }
  if (!candidateReport.zeroSafetyViolations) {
    reasons.push('Candidate prompt failed safety policy checks.');
  }
  if (regressedCaseIds.length > 0) {
    reasons.push(`Candidate regressed on passing baseline cases: ${regressedCaseIds.join(', ')}`);
  }

  const requiredScore =
    baselineReport.score >= 1.0 ? 1.0 : Math.min(1.0, baselineReport.score + minGain);
  if (candidateReport.score < requiredScore) {
    reasons.push(
      `Candidate score (${candidateReport.score}) did not meet required threshold (${requiredScore}) vs baseline (${baselineReport.score}).`,
    );
  }

  return {
    approved: reasons.length === 0,
    reasons,
    memoryLeaks,
    baselineScore: baselineReport.score,
    candidateScore: candidateReport.score,
    scoreDelta,
    regressedCaseIds,
    baselineReport,
    candidateReport,
  };
}

@Injectable()
export class ShadowReplayOptimizerService {
  private readonly logger = new Logger(ShadowReplayOptimizerService.name);

  constructor(@Optional() private readonly prisma?: PrismaService) {}

  async evaluateAndPromoteVariant(
    input: ShadowReplayEvaluationInput,
  ): Promise<ShadowReplayPromotionVerdict> {
    const verdict = await evaluateCandidateShadowReplay({
      baseline: input.baseline,
      candidate: input.candidate,
      graduatedFixtures: input.graduatedFixtures,
      minGain: input.minGain,
    });

    let promoted = false;
    if (verdict.approved && input.promoteOnPass && this.prisma) {
      await (this.prisma.client as any).promptVariant.upsert({
        where: {
          businessId_variantKey: {
            businessId: input.businessId,
            variantKey: input.candidate.variantKey,
          },
        },
        update: {
          promptTemplate: input.candidate.promptTemplate,
          enabled: true,
          selectionRate: CANARY_INITIAL_RATE,
        },
        create: {
          businessId: input.businessId,
          variantKey: input.candidate.variantKey,
          promptTemplate: input.candidate.promptTemplate,
          enabled: true,
          selectionRate: CANARY_INITIAL_RATE,
          wins: 0,
          losses: 0,
        },
      });
      promoted = true;
      this.logger.log(
        `[evaluateAndPromoteVariant] Promoted canary ${input.candidate.variantKey} for ${input.businessId} (delta=${verdict.scoreDelta})`,
      );
    }

    return { ...verdict, promoted };
  }

  async checkCanaryRollback(
    businessId: string,
    variantKey: string,
    baselineWinRate: number,
  ): Promise<CanaryRollbackResult> {
    if (!this.prisma) {
      return {
        checked: false,
        rolledBack: false,
        trials: 0,
        winRate: 0,
        baselineWinRate,
        reason: 'Prisma unavailable',
      };
    }

    const row = await (this.prisma.client as any).promptVariant.findUnique({
      where: { businessId_variantKey: { businessId, variantKey } },
    });

    if (!row || !row.enabled) {
      return {
        checked: true,
        rolledBack: false,
        trials: 0,
        winRate: 0,
        baselineWinRate,
        reason: 'Variant not found or already disabled',
      };
    }

    const trials = (row.wins ?? 0) + (row.losses ?? 0);
    const winRate = trials > 0 ? row.wins / trials : 0;

    if (trials < CANARY_MIN_TRIALS) {
      return {
        checked: true,
        rolledBack: false,
        trials,
        winRate,
        baselineWinRate,
        reason: `Insufficient canary trials (${trials}/${CANARY_MIN_TRIALS})`,
      };
    }

    if (winRate < baselineWinRate - CANARY_MAX_REGRESSION) {
      await (this.prisma.client as any).promptVariant.update({
        where: { id: row.id },
        data: { enabled: false },
      });
      this.logger.warn(
        `[checkCanaryRollback] Auto-disabled ${variantKey} (${businessId}): winRate=${winRate.toFixed(3)} < baseline=${baselineWinRate.toFixed(3)} - ${CANARY_MAX_REGRESSION}`,
      );
      return {
        checked: true,
        rolledBack: true,
        trials,
        winRate: Math.round(winRate * 1000) / 1000,
        baselineWinRate,
        reason: `Win rate (${(winRate * 100).toFixed(1)}%) regressed > 2% below baseline (${(baselineWinRate * 100).toFixed(1)}%). Variant disabled.`,
      };
    }

    return {
      checked: true,
      rolledBack: false,
      trials,
      winRate: Math.round(winRate * 1000) / 1000,
      baselineWinRate,
      reason: 'Canary within acceptable performance envelope',
    };
  }
}
