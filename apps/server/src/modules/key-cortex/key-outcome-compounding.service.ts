import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { PLANS } from '../subscriptions/plans';
import {
  GroundTruthTelemetryService,
  type GroundedAutonomyConsistencyReport,
} from './ground-truth-telemetry.service';

export type CompoundingTrajectoryVerdict =
  | 'IMPROVING'
  | 'STABLE'
  | 'REGRESSING'
  | 'INSUFFICIENT_DATA';

export type UnitEconomicsMarginHealth =
  | 'HEALTHY'
  | 'WATCH'
  | 'INVERTED'
  | 'FREE_TIER_WATCH'
  | 'NO_USAGE';

export interface LiveOutcomeCompoundingScorecard {
  readonly businessId: string;
  readonly computedAt: string;
  readonly selfImprovement: {
    readonly verdict: CompoundingTrajectoryVerdict;
    /** recent7d.score - baseline30d.score; strictly null when either window is UNINSTRUMENTED. */
    readonly deltaScore: number | null;
    readonly recent7d: GroundedAutonomyConsistencyReport;
    readonly baseline30d: GroundedAutonomyConsistencyReport;
  };
  readonly unitEconomics: {
    readonly windowDays: 30;
    readonly planTier: string;
    readonly planPriceUsd: number;
    readonly totalCostUsd30d: number;
    readonly totalCalls30d: number;
    readonly totalCredits30d: number;
    readonly costByModalityUsd: {
      readonly chat: number;
      readonly voice: number;
      readonly embedding: number;
      readonly other: number;
    };
    readonly aiSpendRatioOfPlan: number | null;
    readonly marginHealth: UnitEconomicsMarginHealth;
  };
  readonly liveThroughput30d: {
    readonly voiceSessionsTotal: number;
    readonly voiceTranscriptsPersisted: number;
    readonly voiceActionsDrafted: number;
    readonly proposalsApprovedOrExecuted: number;
    readonly whatsappOutboundSent: number;
  };
}

/**
 * UK-05 ("And Then Some") — Live Merchant Outcome & Unit-Economics Compounding Scorecard.
 *
 * Bridges KEY's real human-override telemetry (`GroundTruthTelemetryService`),
 * real per-tenant AI spend (`AiUsageLog` vs active `Subscription` plan price),
 * and live Voice / WhatsApp / Proposal execution throughput into one honest,
 * anti-fake-green L8/L9 operational scorecard.
 *
 * Anti-fake-green guarantees:
 *  - Empty or sparse tenants (< MIN_AUTONOMY_SAMPLE_SIZE) report `INSUFFICIENT_DATA`
 *    and `deltaScore: null` (never fabricating improvement).
 *  - Unit economics flags `WATCH` (>25% of plan price), `INVERTED` (>50% of plan
 *    price), and `FREE_TIER_WATCH` (>$2 USD 30d spend on FREE tier).
 *  - Zero direct `CognitionMemory` reads — delegates exclusively through
 *    `GroundTruthTelemetryService` so memory-path tenancy boundaries hold.
 */
@Injectable()
export class KeyOutcomeCompoundingService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(GroundTruthTelemetryService)
    private readonly groundTruth?: GroundTruthTelemetryService,
  ) {}

  async getScorecard(businessId: string, now: Date = new Date()): Promise<LiveOutcomeCompoundingScorecard> {
    if (!businessId || !businessId.trim()) {
      throw new Error('getScorecard requires a non-empty businessId');
    }

    const since30d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const emptyWindow = (windowDays: number): GroundedAutonomyConsistencyReport => ({
      businessId,
      windowDays,
      status: 'UNINSTRUMENTED',
      score: null,
      wilsonLowerBound95: null,
      overrideRate: null,
      sampleSize: 0,
      minSampleSize: GroundTruthTelemetryService.MIN_AUTONOMY_SAMPLE_SIZE,
      breakdown: {
        feedbackAccepted: 0,
        feedbackModified: 0,
        feedbackRejected: 0,
        proposalsApprovedOrExecuted: 0,
        proposalsRejectedOrCancelled: 0,
      },
      computedAt: now.toISOString(),
    });

    const client = this.prisma.client as unknown as {
      aiUsageLog?: {
        findMany(args: Record<string, unknown>): Promise<
          Array<{
            estimatedCost?: unknown;
            creditsUsed?: number | null;
            taskCategory?: string | null;
            feature?: string | null;
          }>
        >;
      };
      subscription?: {
        findFirst(args: Record<string, unknown>): Promise<{ plan?: string | null; status?: string | null } | null>;
      };
      voiceSession?: {
        count(args: Record<string, unknown>): Promise<number>;
      };
      keyActionProposal?: {
        count(args: Record<string, unknown>): Promise<number>;
      };
      whatsAppMessage?: {
        count(args: Record<string, unknown>): Promise<number>;
      };
    };

    const [
      recent7d,
      baseline30d,
      usageRows,
      subscription,
      voiceSessionsTotal,
      voiceTranscriptsPersisted,
      voiceActionsDrafted,
      proposalsApprovedOrExecuted,
      whatsappOutboundSent,
    ] = await Promise.all([
      this.groundTruth
        ? this.groundTruth.measureAutonomyConsistency(businessId, 7)
        : Promise.resolve(emptyWindow(7)),
      this.groundTruth
        ? this.groundTruth.measureAutonomyConsistency(businessId, 30)
        : Promise.resolve(emptyWindow(30)),
      client.aiUsageLog
        ? client.aiUsageLog.findMany({
            where: { businessId, createdAt: { gte: since30d } },
            select: { estimatedCost: true, creditsUsed: true, taskCategory: true, feature: true },
          })
        : Promise.resolve([]),
      client.subscription
        ? client.subscription.findFirst({
            where: { businessId, status: { in: ['ACTIVE', 'TRIALING', 'active', 'trialing'] } },
            orderBy: { createdAt: 'desc' },
            select: { plan: true, status: true },
          })
        : Promise.resolve(null),
      client.voiceSession
        ? client.voiceSession.count({ where: { businessId, startedAt: { gte: since30d } } })
        : Promise.resolve(0),
      client.voiceSession
        ? client.voiceSession.count({
            where: { businessId, startedAt: { gte: since30d }, transcript: { not: null } },
          })
        : Promise.resolve(0),
      client.keyActionProposal
        ? client.keyActionProposal.count({
            where: { businessId, createdAt: { gte: since30d }, sourceType: 'VOICE_CALL' },
          })
        : Promise.resolve(0),
      client.keyActionProposal
        ? client.keyActionProposal.count({
            where: {
              businessId,
              createdAt: { gte: since30d },
              status: { in: ['approved', 'executed', 'APPROVED', 'EXECUTED'] },
            },
          })
        : Promise.resolve(0),
      client.whatsAppMessage
        ? client.whatsAppMessage.count({
            where: { businessId, createdAt: { gte: since30d }, direction: 'OUTBOUND', status: 'SENT' },
          })
        : Promise.resolve(0),
    ]);

    // 1. Compounding trajectory verdict (strictly honest on sparse windows)
    let deltaScore: number | null = null;
    let verdict: CompoundingTrajectoryVerdict = 'INSUFFICIENT_DATA';
    if (
      recent7d.status === 'MEASURED' &&
      baseline30d.status === 'MEASURED' &&
      recent7d.score !== null &&
      baseline30d.score !== null
    ) {
      deltaScore = Math.round((recent7d.score - baseline30d.score) * 10_000) / 10_000;
      if (deltaScore >= 0.02) verdict = 'IMPROVING';
      else if (deltaScore <= -0.02) verdict = 'REGRESSING';
      else verdict = 'STABLE';
    }

    // 2. Unit economics & gross margin guard
    let totalCost = 0;
    let totalCredits = 0;
    let chatCost = 0;
    let voiceCost = 0;
    let embeddingCost = 0;
    let otherCost = 0;

    for (const row of usageRows) {
      const cost = Number(row.estimatedCost ?? 0) || 0;
      totalCost += cost;
      totalCredits += Number(row.creditsUsed ?? 0) || 0;
      const cat = String(row.taskCategory ?? '').toLowerCase();
      const feat = String(row.feature ?? '').toLowerCase();
      if (cat === 'voice' || feat.includes('voice') || feat.includes('audio')) {
        voiceCost += cost;
      } else if (cat === 'embedding' || feat.includes('embedding')) {
        embeddingCost += cost;
      } else if (cat === 'chat' || feat.includes('chat') || feat.includes('briefing')) {
        chatCost += cost;
      } else {
        otherCost += cost;
      }
    }

    const round6 = (n: number) => Math.round(n * 1_000_000) / 1_000_000;
    const totalCostUsd30d = round6(totalCost);
    const planTier = (subscription?.plan || 'FREE').toUpperCase();
    const planDef = PLANS[planTier] ?? PLANS.FREE;
    const planPriceUsd = Number(planDef?.priceUSD ?? 0);

    let aiSpendRatioOfPlan: number | null = null;
    let marginHealth: UnitEconomicsMarginHealth = 'NO_USAGE';
    if (usageRows.length > 0) {
      if (planPriceUsd <= 0) {
        marginHealth = totalCostUsd30d >= 2 ? 'FREE_TIER_WATCH' : 'HEALTHY';
      } else {
        aiSpendRatioOfPlan = Math.round((totalCostUsd30d / planPriceUsd) * 10_000) / 10_000;
        if (aiSpendRatioOfPlan >= 0.5) marginHealth = 'INVERTED';
        else if (aiSpendRatioOfPlan >= 0.25) marginHealth = 'WATCH';
        else marginHealth = 'HEALTHY';
      }
    }

    return {
      businessId,
      computedAt: now.toISOString(),
      selfImprovement: {
        verdict,
        deltaScore,
        recent7d,
        baseline30d,
      },
      unitEconomics: {
        windowDays: 30,
        planTier,
        planPriceUsd,
        totalCostUsd30d,
        totalCalls30d: usageRows.length,
        totalCredits30d: totalCredits,
        costByModalityUsd: {
          chat: round6(chatCost),
          voice: round6(voiceCost),
          embedding: round6(embeddingCost),
          other: round6(otherCost),
        },
        aiSpendRatioOfPlan,
        marginHealth,
      },
      liveThroughput30d: {
        voiceSessionsTotal,
        voiceTranscriptsPersisted,
        voiceActionsDrafted,
        proposalsApprovedOrExecuted,
        whatsappOutboundSent,
      },
    };
  }
}
