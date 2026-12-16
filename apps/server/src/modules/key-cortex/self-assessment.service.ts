import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ValueLearningService } from './value-learning.service';
import { GroundTruthTelemetryService } from './ground-truth-telemetry.service';

export type SelfAssessmentMetricStatus = 'MEASURED' | 'INSUFFICIENT_DATA' | 'UNINSTRUMENTED';

export interface GroundedMetric<T = number> {
  value: T | null;
  status: SelfAssessmentMetricStatus;
  sampleSize: number;
  note: string;
}

export interface SelfAssessmentReport {
  businessId: string;
  generatedAt: string;
  /** Ground-truth decision accuracy requires human-verified outcomes; null when uninstrumented. */
  autonomyConsistencyScore: number | null;
  /** True retrieval precision (TP / (TP + FP)) requires labeled retrieval evals; null when uninstrumented. */
  memoryRetrievalPrecisionScore: number | null;
  /** 1 - driftScore when ValueConstraints exist; null when n = 0 (INSUFFICIENT_DATA). */
  valueDriftScore: number | null;
  /** Informational policy block ratio (blockedVerdicts / verdictCount); null when n = 0. Not penalized as inaccuracy. */
  policyBlockRate: number | null;
  /** Raw count of persisted AiMemory records (distinct from retrieval precision). */
  memoryInventoryCount: number;
  knowledgeGapCount: number;
  metrics: {
    autonomyConsistency: GroundedMetric;
    policyBlockRate: GroundedMetric;
    memoryRetrievalPrecision: GroundedMetric;
    valueAlignment: GroundedMetric;
  };
  summary: string;
}

/**
 * Generates periodic "state of KEY" self-assessment reports.
 *
 * KF-DIS-SELF-001 (no-vacuous-green discipline):
 * - Empty tenants (n = 0) abstain with null + INSUFFICIENT_DATA rather than claiming 100%.
 * - Safety blocks (allowed = false) are reported transparently as informational policyBlockRate
 *   and NEVER penalized as 0% accuracy.
 * - AiMemory row counts are reported as memoryInventoryCount and NEVER misrepresented as
 *   memory retrieval precision (TP / (TP + FP)).
 * - Summary prose matches JSON metric names and statuses verbatim.
 */
@Injectable()
export class SelfAssessmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly valueLearning: ValueLearningService,
    @Optional() @Inject(GroundTruthTelemetryService) private readonly groundTruth?: GroundTruthTelemetryService,
  ) {}

  async generate(businessId: string): Promise<SelfAssessmentReport> {
    const [verdictCount, memoryCount, drift, pendingKnowledge] = await Promise.all([
      this.prisma.client.autonomyVerdict.count({ where: { businessId } }),
      this.prisma.client.aiMemory.count({ where: { businessId } }),
      this.valueLearning.detectDrift(businessId),
      this.prisma.client.knowledgeSource.count({ where: { businessId, status: 'pending' } }),
    ]);

    const blockedVerdicts = await this.prisma.client.autonomyVerdict.count({
      where: { businessId, allowed: false },
    });

    // Policy block rate is purely descriptive; blocking an unauthorized action is safety enforcement, not inaccuracy.
    const policyBlockRate = verdictCount > 0 ? blockedVerdicts / verdictCount : null;
    const policyBlockMetric: GroundedMetric =
      verdictCount > 0
        ? {
            value: policyBlockRate,
            status: 'MEASURED',
            sampleSize: verdictCount,
            note: `${blockedVerdicts}/${verdictCount} verdicts enforced policy blocks (informational, not an inaccuracy penalty).`,
          }
        : {
            value: null,
            status: 'INSUFFICIENT_DATA',
            sampleSize: 0,
            note: 'No autonomy verdicts recorded for this tenant.',
          };

    // Wave 3C (G8): Consume live human-override ground-truth telemetry when wired and sufficiently sampled;
    // otherwise abstain honestly (never fabricate 100% or equate safety blocks with inaccuracy).
    let autonomyConsistencyScore: number | null = null;
    let autonomyConsistencyMetric: GroundedMetric = {
      value: null,
      status: verdictCount === 0 ? 'INSUFFICIENT_DATA' : 'UNINSTRUMENTED',
      sampleSize: verdictCount,
      note:
        verdictCount === 0
          ? 'No autonomy verdicts recorded; abstaining instead of claiming 100%.'
          : 'Ground-truth human outcome labels are not yet linked to AutonomyVerdict rows; abstaining rather than equating approvals with accuracy.',
    };

    if (this.groundTruth) {
      const grounded = await this.groundTruth.measureAutonomyConsistency(businessId);
      if (grounded.status === 'MEASURED' && grounded.score !== null) {
        autonomyConsistencyScore = grounded.score;
        autonomyConsistencyMetric = {
          value: grounded.score,
          status: 'MEASURED',
          sampleSize: grounded.sampleSize,
          note: `Grounded human agreement=${Math.round(grounded.score * 100)}% (overrideRate=${Math.round((grounded.overrideRate ?? 0) * 100)}%, wilson95LB=${Math.round((grounded.wilsonLowerBound95 ?? 0) * 100)}%, n=${grounded.sampleSize}).`,
        };
      } else {
        autonomyConsistencyMetric = {
          value: null,
          status: grounded.sampleSize === 0 && verdictCount === 0 ? 'INSUFFICIENT_DATA' : 'UNINSTRUMENTED',
          sampleSize: grounded.sampleSize,
          note: `Only ${grounded.sampleSize}/${grounded.minSampleSize} explicit human decisions recorded; abstaining instead of fabricating accuracy.`,
        };
      }
    }

    // Row counts do not measure retrieval precision (TP / (TP + FP)); use labeled MEMORY_TASK_SUITE when wired & tenant has memory.
    let memoryRetrievalPrecisionScore: number | null = null;
    let memoryRetrievalMetric: GroundedMetric = {
      value: null,
      status: memoryCount === 0 ? 'INSUFFICIENT_DATA' : 'UNINSTRUMENTED',
      sampleSize: memoryCount,
      note:
        memoryCount === 0
          ? 'No AiMemory records exist for this tenant.'
          : `${memoryCount} AiMemory records present; labeled retrieval precision evaluation is not yet attached.`,
    };

    if (this.groundTruth && memoryCount > 0) {
      const memEval = await this.groundTruth.measureMemoryRetrievalPrecision();
      memoryRetrievalPrecisionScore = memEval.score;
      memoryRetrievalMetric = {
        value: memEval.score,
        status: 'MEASURED',
        sampleSize: memEval.totalQuestions,
        note: `Labeled ${memEval.suiteName}@${memEval.suiteVersion}: ${memEval.correctCount}/${memEval.totalQuestions} correct, leakCount=${memEval.leakCount}, securityGate=${memEval.securityGatePassed ? 'PASS' : 'FAIL'} (inventory=${memoryCount}).`,
      };
    }

    const valueDriftScore =
      drift.status === 'MEASURED' && drift.driftScore !== null
        ? Math.max(0, Math.min(1, 1 - drift.driftScore))
        : null;
    const valueAlignmentMetric: GroundedMetric =
      valueDriftScore !== null
        ? {
            value: valueDriftScore,
            status: 'MEASURED',
            sampleSize: drift.sampleSize,
            note: `${drift.conflicting.length}/${drift.sampleSize} value constraints show conflict drift.`,
          }
        : {
            value: null,
            status: 'INSUFFICIENT_DATA',
            sampleSize: 0,
            note: 'No ValueConstraint records exist; abstaining instead of claiming 100% alignment.',
          };

    const summaryParts = [
      `Autonomy consistency: ${autonomyConsistencyScore !== null ? `${Math.round(autonomyConsistencyScore * 100)}% (n=${autonomyConsistencyMetric.sampleSize})` : `${autonomyConsistencyMetric.status} (n=${verdictCount})`}`,
      `policy block rate: ${policyBlockRate !== null ? `${Math.round(policyBlockRate * 100)}%` : 'INSUFFICIENT_DATA'}`,
      `memory retrieval precision: ${memoryRetrievalPrecisionScore !== null ? `${Math.round(memoryRetrievalPrecisionScore * 100)}% (suite=${memoryRetrievalMetric.sampleSize}, inventory=${memoryCount})` : `${memoryRetrievalMetric.status} (inventory=${memoryCount})`}`,
      `value alignment: ${valueDriftScore !== null ? `${Math.round(valueDriftScore * 100)}% (n=${drift.sampleSize})` : 'INSUFFICIENT_DATA (n=0)'}`,
    ];

    return {
      businessId,
      generatedAt: new Date().toISOString(),
      autonomyConsistencyScore,
      memoryRetrievalPrecisionScore,
      valueDriftScore,
      policyBlockRate,
      memoryInventoryCount: memoryCount,
      knowledgeGapCount: pendingKnowledge,
      metrics: {
        autonomyConsistency: autonomyConsistencyMetric,
        policyBlockRate: policyBlockMetric,
        memoryRetrievalPrecision: memoryRetrievalMetric,
        valueAlignment: valueAlignmentMetric,
      },
      summary: `${summaryParts.join('; ')}.`,
    };
  }
}
