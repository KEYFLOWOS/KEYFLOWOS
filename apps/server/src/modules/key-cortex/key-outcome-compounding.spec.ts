/**
 * UK-05 — Live Merchant Outcome & Unit-Economics Compounding Scorecard Spec.
 *
 * Proves:
 *  1. Empty/sparse tenants report honest `INSUFFICIENT_DATA` / `NO_USAGE` with
 *     `deltaScore: null` (never fabricating self-improvement).
 *  2. Tenants whose 7-day human agreement exceeds their 30-day baseline report
 *     `IMPROVING` with exact delta, healthy margin ratio, and real voice/WhatsApp
 *     throughput counts.
 *  3. Regressing tenants report `REGRESSING`, paid plans exceeding 50% AI spend
 *     flag `INVERTED` margin, and FREE tenants burning >= $2 flag `FREE_TIER_WATCH`.
 *  4. Negative control: empty/blank `businessId` fails closed.
 */
import { describe, it, expect, vi } from 'vitest';
import { KeyOutcomeCompoundingService } from './key-outcome-compounding.service';
import type { GroundedAutonomyConsistencyReport, GroundTruthTelemetryService } from './ground-truth-telemetry.service';

function makeWindow(
  windowDays: number,
  status: 'MEASURED' | 'UNINSTRUMENTED',
  score: number | null,
  sampleSize: number,
): GroundedAutonomyConsistencyReport {
  return {
    businessId: 'biz_1',
    windowDays,
    status,
    score,
    wilsonLowerBound95: score !== null ? Math.max(0, score - 0.1) : null,
    overrideRate: score !== null ? Math.round((1 - score) * 10_000) / 10_000 : null,
    sampleSize,
    minSampleSize: 5,
    breakdown: {
      feedbackAccepted: 0,
      feedbackModified: 0,
      feedbackRejected: 0,
      proposalsApprovedOrExecuted: 0,
      proposalsRejectedOrCancelled: 0,
    },
    computedAt: '2026-12-16T16:00:00.000Z',
  };
}

describe('UK-05: Live Merchant Outcome & Unit-Economics Compounding Scorecard', () => {
  it('abstains honestly (INSUFFICIENT_DATA / NO_USAGE / deltaScore: null) on empty tenants', async () => {
    const prisma = {
      client: {
        aiUsageLog: { findMany: vi.fn().mockResolvedValue([]) },
        subscription: { findFirst: vi.fn().mockResolvedValue(null) },
        voiceSession: { count: vi.fn().mockResolvedValue(0) },
        keyActionProposal: { count: vi.fn().mockResolvedValue(0) },
        whatsAppMessage: { count: vi.fn().mockResolvedValue(0) },
      },
    };
    const gt = {
      measureAutonomyConsistency: vi.fn().mockImplementation(async (_b: string, days: number) =>
        makeWindow(days, 'UNINSTRUMENTED', null, 0),
      ),
    } as unknown as GroundTruthTelemetryService;

    const svc = new KeyOutcomeCompoundingService(prisma as never, gt);
    const card = await svc.getScorecard('biz_empty');

    expect(card.selfImprovement.verdict).toBe('INSUFFICIENT_DATA');
    expect(card.selfImprovement.deltaScore).toBeNull();
    expect(card.unitEconomics.marginHealth).toBe('NO_USAGE');
    expect(card.unitEconomics.totalCostUsd30d).toBe(0);
    expect(card.liveThroughput30d.voiceTranscriptsPersisted).toBe(0);
  });

  it('reports IMPROVING trajectory, modality cost split, healthy margin, and live throughput', async () => {
    const prisma = {
      client: {
        aiUsageLog: {
          findMany: vi.fn().mockResolvedValue([
            { estimatedCost: 0.45, creditsUsed: 10, taskCategory: 'chat', feature: 'flow_chat' },
            { estimatedCost: 0.30, creditsUsed: 6, taskCategory: 'voice', feature: 'voice_realtime_session' },
            { estimatedCost: 0.05, creditsUsed: 2, taskCategory: 'embedding', feature: 'semantic_embedding' },
          ]),
        },
        subscription: { findFirst: vi.fn().mockResolvedValue({ plan: 'FLOW', status: 'ACTIVE' }) },
        voiceSession: { count: vi.fn().mockResolvedValueOnce(5).mockResolvedValueOnce(5) },
        keyActionProposal: { count: vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(18) },
        whatsAppMessage: { count: vi.fn().mockResolvedValue(27) },
      },
    };
    const gt = {
      measureAutonomyConsistency: vi.fn().mockImplementation(async (_b: string, days: number) =>
        days === 7 ? makeWindow(7, 'MEASURED', 0.88, 12) : makeWindow(30, 'MEASURED', 0.74, 40),
      ),
    } as unknown as GroundTruthTelemetryService;

    const svc = new KeyOutcomeCompoundingService(prisma as never, gt);
    const card = await svc.getScorecard('biz_growing');

    expect(card.selfImprovement.verdict).toBe('IMPROVING');
    expect(card.selfImprovement.deltaScore).toBe(0.14);
    expect(card.unitEconomics.totalCostUsd30d).toBe(0.8);
    expect(card.unitEconomics.costByModalityUsd).toEqual({
      chat: 0.45,
      voice: 0.3,
      embedding: 0.05,
      other: 0,
    });
    expect(card.unitEconomics.marginHealth).toBe('HEALTHY');
    expect(card.liveThroughput30d).toEqual({
      voiceSessionsTotal: 5,
      voiceTranscriptsPersisted: 5,
      voiceActionsDrafted: 4,
      proposalsApprovedOrExecuted: 18,
      whatsappOutboundSent: 27,
    });
  });

  it('flags REGRESSING accuracy and INVERTED / FREE_TIER_WATCH unit economics', async () => {
    const prismaPaid = {
      client: {
        aiUsageLog: {
          findMany: vi.fn().mockResolvedValue([
            { estimatedCost: 30, creditsUsed: 500, taskCategory: 'voice', feature: 'voice_realtime_session' },
          ]),
        },
        subscription: { findFirst: vi.fn().mockResolvedValue({ plan: 'FLOW', status: 'ACTIVE' }) },
        voiceSession: { count: vi.fn().mockResolvedValue(2) },
        keyActionProposal: { count: vi.fn().mockResolvedValue(1) },
        whatsAppMessage: { count: vi.fn().mockResolvedValue(0) },
      },
    };
    const gt = {
      measureAutonomyConsistency: vi.fn().mockImplementation(async (_b: string, days: number) =>
        days === 7 ? makeWindow(7, 'MEASURED', 0.60, 10) : makeWindow(30, 'MEASURED', 0.78, 35),
      ),
    } as unknown as GroundTruthTelemetryService;

    const svcPaid = new KeyOutcomeCompoundingService(prismaPaid as never, gt);
    const paidCard = await svcPaid.getScorecard('biz_heavy');
    expect(paidCard.selfImprovement.verdict).toBe('REGRESSING');
    expect(paidCard.selfImprovement.deltaScore).toBe(-0.18);
    expect(paidCard.unitEconomics.marginHealth).toBe('INVERTED');

    const prismaFree = {
      client: {
        aiUsageLog: {
          findMany: vi.fn().mockResolvedValue([
            { estimatedCost: 2.5, creditsUsed: 40, taskCategory: 'chat', feature: 'chat' },
          ]),
        },
        subscription: { findFirst: vi.fn().mockResolvedValue({ plan: 'FREE', status: 'ACTIVE' }) },
        voiceSession: { count: vi.fn().mockResolvedValue(0) },
        keyActionProposal: { count: vi.fn().mockResolvedValue(0) },
        whatsAppMessage: { count: vi.fn().mockResolvedValue(0) },
      },
    };
    const svcFree = new KeyOutcomeCompoundingService(prismaFree as never, gt);
    const freeCard = await svcFree.getScorecard('biz_free_heavy');
    expect(freeCard.unitEconomics.marginHealth).toBe('FREE_TIER_WATCH');
  });

  it('NEGATIVE CONTROL: rejects blank businessId fail-closed', async () => {
    const svc = new KeyOutcomeCompoundingService({ client: {} } as never);
    await expect(svc.getScorecard('')).rejects.toThrow(/non-empty businessId/);
  });
});
