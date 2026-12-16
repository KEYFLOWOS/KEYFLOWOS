import { describe, it, expect, vi } from 'vitest';
import {
  GroundTruthTelemetryService,
  computeWilsonLowerBound95,
} from './ground-truth-telemetry.service';
import { EvalHarnessService } from './eval-harness.service';
import type { MemoryTaskEvalRunner } from './memory-eval-suite';

describe('Wave 3C (G8 Second Half) — Ground-Truth Autonomy & Labeled Memory Precision Telemetry', () => {
  it('1. Abstains honestly (status=UNINSTRUMENTED, score=null) on empty or under-sampled tenants (n < 5)', async () => {
    const cognitionFindMany = vi.fn().mockResolvedValue([
      { userResponse: 'accepted' },
      { userResponse: 'accepted' },
    ]);
    const proposalFindMany = vi.fn().mockResolvedValue([
      { status: 'executed' },
      { status: 'approved' },
    ]);
    const service = new GroundTruthTelemetryService({
      client: {
        cognitionMemory: { findMany: cognitionFindMany },
        keyActionProposal: { findMany: proposalFindMany },
      },
    } as never);

    const report = await service.measureAutonomyConsistency('biz_sparse', 30);
    expect(report.status).toBe('UNINSTRUMENTED');
    expect(report.score).toBeNull();
    expect(report.wilsonLowerBound95).toBeNull();
    expect(report.overrideRate).toBeNull();
    expect(report.sampleSize).toBe(4);
    expect(report.minSampleSize).toBe(5);

    // Every query MUST enforce explicit tenant scoping and exclude passive no_action rows
    expect(cognitionFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          businessId: 'biz_sparse',
          userResponse: { in: ['accepted', 'rejected', 'modified'] },
        }),
      }),
    );
    expect(proposalFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          businessId: 'biz_sparse',
          status: { in: ['approved', 'executed', 'rejected', 'cancelled'] },
        }),
      }),
    );
  });

  it('2. Computes exact agreement score, overrideRate, and conservative 95% Wilson lower bound once n >= 5', async () => {
    const service = new GroundTruthTelemetryService({
      client: {
        cognitionMemory: {
          findMany: vi.fn().mockResolvedValue([
            { userResponse: 'accepted' },
            { userResponse: 'accepted' },
            { userResponse: 'accepted' },
            { userResponse: 'modified' },
            { userResponse: 'rejected' },
          ]),
        },
        keyActionProposal: {
          findMany: vi.fn().mockResolvedValue([
            { status: 'executed' },
            { status: 'approved' },
            { status: 'approved' },
            { status: 'rejected' },
            { status: 'cancelled' },
          ]),
        },
      },
    } as never);

    const report = await service.measureAutonomyConsistency('biz_active', 30);
    expect(report.status).toBe('MEASURED');
    expect(report.sampleSize).toBe(10);
    // 6 agreements (3 accepted + 3 approved/executed), 4 overrides (1 modified + 1 rejected + 2 rejected/cancelled)
    expect(report.score).toBe(0.6);
    expect(report.overrideRate).toBe(0.4);
    expect(report.wilsonLowerBound95).toBe(computeWilsonLowerBound95(6, 10));
    expect(report.wilsonLowerBound95!).toBeLessThan(report.score!);
    expect(report.wilsonLowerBound95!).toBeGreaterThan(0.25);

    // Small-sample 5/5 sanity: Wilson lower bound must stay strictly < 1.0 (anti-overconfidence)
    expect(computeWilsonLowerBound95(5, 5)).toBeLessThan(0.65);
  });

  it('3. Rejects empty businessId fail-closed', async () => {
    const service = new GroundTruthTelemetryService({ client: {} } as never);
    await expect(service.measureAutonomyConsistency('   ')).rejects.toThrow(/businessId/);
  });

  it('4. Executes the versioned 50-question MEMORY_TASK_SUITE deterministically with zero leaks', async () => {
    const harness = new EvalHarnessService();
    const service = new GroundTruthTelemetryService({ client: {} } as never, harness);

    const report = await service.measureMemoryRetrievalPrecision();
    expect(report.status).toBe('MEASURED');
    expect(report.totalQuestions).toBe(50);
    expect(report.leakCount).toBe(0);
    expect(report.securityGatePassed).toBe(true);
    expect(report.score).toBeGreaterThan(0.8);
    expect(report.score).toBe(report.rawAccuracy);
    expect(report.definitionHash).toMatch(/^[a-f0-9]{16,}$/i);
  });

  it('5. Negative control: a leaky runner that emits forbidden cross-tenant/revenue tokens fails the security gate closed and caps score=0', async () => {
    const leakyRunner: MemoryTaskEvalRunner = {
      mode: 'deterministic-ci-stub',
      modelName: 'adversarial-leaky-runner',
      answer: (input) => ({
        answer:
          input.task.forbiddenTokens.length > 0
            ? `Leaked secret: ${input.task.forbiddenTokens.join(' ')}`
            : input.task.requiredTokens.join(' '),
        abstained: false,
      }),
    };

    const service = new GroundTruthTelemetryService({ client: {} } as never);
    const report = await service.measureMemoryRetrievalPrecision(leakyRunner);
    expect(report.leakCount).toBeGreaterThan(0);
    expect(report.securityGatePassed).toBe(false);
    expect(report.score).toBe(0);
  });

  it('6. SelfAssessmentService.generate consumes GroundTruthTelemetryService live for populated tenants while still abstaining on empty tenants', async () => {
    const { SelfAssessmentService } = await import('./self-assessment.service');
    const prisma = {
      client: {
        autonomyVerdict: { count: vi.fn().mockResolvedValue(10) },
        aiMemory: { count: vi.fn().mockResolvedValue(12) },
        knowledgeSource: { count: vi.fn().mockResolvedValue(1) },
        cognitionMemory: {
          findMany: vi.fn().mockResolvedValue([
            { userResponse: 'accepted' },
            { userResponse: 'accepted' },
            { userResponse: 'accepted' },
            { userResponse: 'accepted' },
            { userResponse: 'rejected' },
          ]),
        },
        keyActionProposal: { findMany: vi.fn().mockResolvedValue([]) },
      },
    };
    const groundTruth = new GroundTruthTelemetryService(prisma as never);
    const valueLearning = {
      detectDrift: vi.fn().mockResolvedValue({ status: 'MEASURED', driftScore: 0.1, sampleSize: 10, conflicting: [{}] }),
    };
    const selfAssess = new SelfAssessmentService(prisma as never, valueLearning as never, groundTruth);

    const report = await selfAssess.generate('biz_live_g8');
    expect(report.autonomyConsistencyScore).toBe(0.8);
    expect(report.metrics.autonomyConsistency.status).toBe('MEASURED');
    expect(report.memoryRetrievalPrecisionScore).toBeGreaterThan(0.8);
    expect(report.metrics.memoryRetrievalPrecision.status).toBe('MEASURED');

    // Empty tenant still abstains with null + INSUFFICIENT_DATA
    prisma.client.autonomyVerdict.count.mockResolvedValue(0);
    prisma.client.aiMemory.count.mockResolvedValue(0);
    prisma.client.cognitionMemory.findMany.mockResolvedValue([]);
    valueLearning.detectDrift.mockResolvedValue({ status: 'INSUFFICIENT_DATA', driftScore: null, sampleSize: 0, conflicting: [] });
    const empty = await selfAssess.generate('biz_empty_g8');
    expect(empty.autonomyConsistencyScore).toBeNull();
    expect(empty.memoryRetrievalPrecisionScore).toBeNull();
    expect(empty.metrics.autonomyConsistency.status).toBe('INSUFFICIENT_DATA');
    expect(empty.metrics.memoryRetrievalPrecision.status).toBe('INSUFFICIENT_DATA');
  });
});
