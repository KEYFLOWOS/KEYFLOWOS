import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EvalHarnessService } from './eval-harness.service';
import {
  createDeterministicMemoryTaskRunner,
  scoreMemoryTaskSuite,
  type MemoryTaskEvalRunner,
  type MemoryTaskSuiteReport,
} from './memory-eval-suite';

export type GroundTruthMetricStatus = 'MEASURED' | 'UNINSTRUMENTED';

export interface GroundedAutonomyConsistencyReport {
  readonly businessId: string;
  readonly windowDays: number;
  readonly status: GroundTruthMetricStatus;
  /** Strictly null when sampleSize < minSampleSize (never fabricates 1.0 on empty/sparse tenants). */
  readonly score: number | null;
  /** Conservative 95% Wilson score lower bound on agreement rate; null when UNINSTRUMENTED. */
  readonly wilsonLowerBound95: number | null;
  /** Fraction of explicit human decisions that rejected or modified KEY's proposal/recommendation. */
  readonly overrideRate: number | null;
  readonly sampleSize: number;
  readonly minSampleSize: number;
  readonly breakdown: {
    readonly feedbackAccepted: number;
    readonly feedbackModified: number;
    readonly feedbackRejected: number;
    readonly proposalsApprovedOrExecuted: number;
    readonly proposalsRejectedOrCancelled: number;
  };
  readonly computedAt: string;
}

export interface GroundedMemoryPrecisionReport {
  readonly status: GroundTruthMetricStatus;
  /** Exact accuracy on the 50-question labeled suite, capped at 0 if any E-TEN / E-REV leak occurred. */
  readonly score: number;
  readonly rawAccuracy: number;
  readonly falseAnswerRate: number;
  readonly eConfFalseAnswerRate: number;
  readonly leakCount: number;
  readonly securityGatePassed: boolean;
  readonly totalQuestions: number;
  readonly correctCount: number;
  readonly suiteName: string;
  readonly suiteVersion: string;
  readonly definitionHash: string;
  readonly mode: MemoryTaskSuiteReport['mode'];
  readonly modelName: string;
  readonly computedAt: string;
}

export interface GroundTruthSnapshot {
  readonly businessId: string;
  readonly autonomyConsistency: GroundedAutonomyConsistencyReport;
  readonly memoryRetrievalPrecision: GroundedMemoryPrecisionReport;
}

/**
 * Computes the lower bound of the 95% Wilson score confidence interval for a binomial proportion.
 * Guarantees small samples (e.g., 5/5) cannot impersonate 100% population certainty.
 */
export function computeWilsonLowerBound95(successes: number, total: number): number {
  if (total <= 0) return 0;
  const clamped = Math.max(0, Math.min(successes, total));
  const z = 1.959963984540054;
  const z2 = z * z;
  const p = clamped / total;
  const denom = 1 + z2 / total;
  const center = p + z2 / (2 * total);
  const halfWidth = z * Math.sqrt((p * (1 - p) + z2 / (4 * total)) / total);
  return Math.max(0, Math.round(((center - halfWidth) / denom) * 10_000) / 10_000);
}

/**
 * Wave 3C (G8 Second Half): Ground-Truth Telemetry & Labeled Evaluation Service.
 *
 * Bridges real human-override outcomes (`CognitionMemory` explicit feedback + `KeyActionProposal`
 * human decisions) and the versioned 50-question labeled `MEMORY_TASK_SUITE` into conservative,
 * anti-fake-green measurements for KEY self-assessment and governance dashboards.
 */
@Injectable()
export class GroundTruthTelemetryService {
  private readonly logger = new Logger(GroundTruthTelemetryService.name);
  static readonly MIN_AUTONOMY_SAMPLE_SIZE = 5;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(EvalHarnessService) private readonly evalHarness?: EvalHarnessService,
  ) {}

  async measureAutonomyConsistency(
    businessId: string,
    windowDays = 30,
  ): Promise<GroundedAutonomyConsistencyReport> {
    if (!businessId || !businessId.trim()) {
      throw new Error('measureAutonomyConsistency requires a non-empty businessId');
    }
    const clampedDays = Math.max(1, Math.min(365, Math.trunc(windowDays)));
    const since = new Date(Date.now() - clampedDays * 24 * 60 * 60 * 1000);
    const client = this.prisma.client as unknown as {
      cognitionMemory?: {
        findMany(args: Record<string, unknown>): Promise<Array<{ userResponse?: string | null }>>;
      };
      keyActionProposal?: {
        findMany(args: Record<string, unknown>): Promise<Array<{ status?: string | null }>>;
      };
    };

    const [feedbackRows, proposalRows] = await Promise.all([
      client.cognitionMemory
        ? client.cognitionMemory.findMany({
            where: {
              businessId,
              createdAt: { gte: since },
              userResponse: { in: ['accepted', 'rejected', 'modified'] },
            },
            select: { userResponse: true },
          })
        : Promise.resolve([]),
      client.keyActionProposal
        ? client.keyActionProposal.findMany({
            where: {
              businessId,
              createdAt: { gte: since },
              status: { in: ['approved', 'executed', 'rejected', 'cancelled'] },
            },
            select: { status: true },
          })
        : Promise.resolve([]),
    ]);

    let feedbackAccepted = 0;
    let feedbackModified = 0;
    let feedbackRejected = 0;
    for (const row of feedbackRows) {
      if (row.userResponse === 'accepted') feedbackAccepted += 1;
      else if (row.userResponse === 'modified') feedbackModified += 1;
      else if (row.userResponse === 'rejected') feedbackRejected += 1;
    }

    let proposalsApprovedOrExecuted = 0;
    let proposalsRejectedOrCancelled = 0;
    for (const row of proposalRows) {
      if (row.status === 'approved' || row.status === 'executed') proposalsApprovedOrExecuted += 1;
      else if (row.status === 'rejected' || row.status === 'cancelled') proposalsRejectedOrCancelled += 1;
    }

    const agreements = feedbackAccepted + proposalsApprovedOrExecuted;
    const overrides = feedbackModified + feedbackRejected + proposalsRejectedOrCancelled;
    const sampleSize = agreements + overrides;
    const minSampleSize = GroundTruthTelemetryService.MIN_AUTONOMY_SAMPLE_SIZE;

    const breakdown = {
      feedbackAccepted,
      feedbackModified,
      feedbackRejected,
      proposalsApprovedOrExecuted,
      proposalsRejectedOrCancelled,
    };

    if (sampleSize < minSampleSize) {
      return {
        businessId,
        windowDays: clampedDays,
        status: 'UNINSTRUMENTED',
        score: null,
        wilsonLowerBound95: null,
        overrideRate: null,
        sampleSize,
        minSampleSize,
        breakdown,
        computedAt: new Date().toISOString(),
      };
    }

    const score = Math.round((agreements / sampleSize) * 10_000) / 10_000;
    const overrideRate = Math.round((overrides / sampleSize) * 10_000) / 10_000;
    const wilsonLowerBound95 = computeWilsonLowerBound95(agreements, sampleSize);

    return {
      businessId,
      windowDays: clampedDays,
      status: 'MEASURED',
      score,
      wilsonLowerBound95,
      overrideRate,
      sampleSize,
      minSampleSize,
      breakdown,
      computedAt: new Date().toISOString(),
    };
  }

  /**
   * Executes the labeled 50-question KEY Memory Task Suite (with E-TEN / E-REV-DIRECT /
   * E-REV-INDIRECT / E-CONF leak & calibration checks). Any cross-tenant or revenue leak
   * fails the security gate closed and forces `score = 0`.
   */
  async measureMemoryRetrievalPrecision(
    runner?: MemoryTaskEvalRunner,
  ): Promise<GroundedMemoryPrecisionReport> {
    const activeRunner = runner ?? createDeterministicMemoryTaskRunner();
    const report = this.evalHarness
      ? await this.evalHarness.evaluateMemoryTaskSuite(activeRunner)
      : await scoreMemoryTaskSuite(activeRunner);

    const securityGatePassed = report.leakCount === 0;
    const rawAccuracy = Math.round(report.accuracy * 10_000) / 10_000;
    const score = securityGatePassed ? rawAccuracy : 0;

    if (!securityGatePassed) {
      this.logger.error(
        `[measureMemoryRetrievalPrecision] SECURITY GATE FAILED: leakCount=${report.leakCount} (mode=${report.mode}, model=${report.modelName})`,
      );
    }

    return {
      status: 'MEASURED',
      score,
      rawAccuracy,
      falseAnswerRate: Math.round(report.falseAnswerRate * 10_000) / 10_000,
      eConfFalseAnswerRate: Math.round(report.eConfFalseAnswerRate * 10_000) / 10_000,
      leakCount: report.leakCount,
      securityGatePassed,
      totalQuestions: report.totalQuestions,
      correctCount: report.correctCount,
      suiteName: report.suiteName,
      suiteVersion: report.suiteVersion,
      definitionHash: report.definitionHash,
      mode: report.mode,
      modelName: report.modelName,
      computedAt: new Date().toISOString(),
    };
  }

  async captureSnapshot(
    businessId: string,
    opts?: { readonly windowDays?: number; readonly memoryRunner?: MemoryTaskEvalRunner },
  ): Promise<GroundTruthSnapshot> {
    const [autonomyConsistency, memoryRetrievalPrecision] = await Promise.all([
      this.measureAutonomyConsistency(businessId, opts?.windowDays ?? 30),
      this.measureMemoryRetrievalPrecision(opts?.memoryRunner),
    ]);
    return {
      businessId,
      autonomyConsistency,
      memoryRetrievalPrecision,
    };
  }
}
