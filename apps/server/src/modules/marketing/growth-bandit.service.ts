import { Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  buildCreativeArmKey,
  classifyRemixDecisions,
  computeViralVelocityScore,
  createBanditArm,
  selectBanditVariant,
  updateBanditPosterior,
  type BanditArmState,
  type BanditSelectionDecision,
  type CreativeDna,
  type PostCohortMetrics,
  type RemixActionProposal,
  type ScoredPostObservation,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SocialAnalyticsService } from '../social/social-analytics.service';
import { AttributionService } from '../growth-intelligence/attribution.service';

export interface PostDnaRecord {
  readonly postId: string;
  readonly businessId: string;
  readonly dna: CreativeDna;
  readonly attachedAt: string;
  readonly lastObservedMetrics?: PostCohortMetrics;
  readonly lastCompositeObjective?: number;
  readonly attributedRevenueTtd?: number;
}

export interface BanditLedgerState {
  readonly businessId: string;
  readonly arms: Record<string, BanditArmState>;
  readonly postDnaByPostId: Record<string, PostDnaRecord>;
  readonly remixQueue: RemixActionProposal[];
  readonly lastSyncedAt: string;
}

export interface TimeDecayTouchpoint {
  readonly postId: string;
  readonly occurredAt: Date;
}

export interface TimeDecayAttributionResult {
  readonly postId: string;
  readonly timeDecayRevenueTtd: number;
  readonly positionBasedRevenueTtd: number;
  readonly blendedRevenueTtd: number;
}

const BANDIT_STATE_KEY = 'viral_growth_bandit_state_v1';

const DEFAULT_STARTER_DNA_ARMS: ReadonlyArray<
  Pick<CreativeDna, 'hookArchetype' | 'format' | 'ctaMechanism'>
> = [
  { hookArchetype: 'BEFORE_AFTER', format: 'SHORT_VIDEO_9_16', ctaMechanism: 'COMMENT_KEYWORD' },
  { hookArchetype: 'LOCAL_PAIN', format: 'SHORT_VIDEO_9_16', ctaMechanism: 'WA_CLICK_TO_CHAT' },
  { hookArchetype: 'MYTH_BUST', format: 'CAROUSEL_SWIPE', ctaMechanism: 'SAVE_CHECKLIST' },
  { hookArchetype: 'PRICE_REVEAL', format: 'SHORT_VIDEO_9_16', ctaMechanism: 'BOOKING_LINK' },
  { hookArchetype: 'CUSTOMER_PROOF', format: 'STATIC_PROOF', ctaMechanism: 'WA_CLICK_TO_CHAT' },
  { hookArchetype: 'CONTRARIAN', format: 'SHORT_VIDEO_9_16', ctaMechanism: 'SHARE_TAG' },
];

/**
 * Pure deterministic Time-Decay (7-day half-life) + Position-Based (40/20/40)
 * multi-touch revenue attribution helper layered on top of AttributionService.
 */
export function computeTimeDecayAndPositionAttribution(
  touchpoints: readonly TimeDecayTouchpoint[],
  totalRevenueTtd: number,
  convertedAt: Date,
  halfLifeDays = 7,
): TimeDecayAttributionResult[] {
  if (touchpoints.length === 0 || totalRevenueTtd <= 0) return [];

  const sorted = [...touchpoints].sort(
    (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime(),
  );
  const halfLifeMs = Math.max(1, halfLifeDays) * 24 * 60 * 60 * 1000;

  // 1. Time-decay raw weights
  const rawDecay = sorted.map((tp) => {
    const ageMs = Math.max(0, convertedAt.getTime() - tp.occurredAt.getTime());
    return Math.pow(0.5, ageMs / halfLifeMs);
  });
  const decaySum = rawDecay.reduce((s, w) => s + w, 0) || 1;

  // 2. Position-based weights (40% first, 40% last, 20% split across middle)
  const posWeights: number[] = sorted.map((_, idx) => {
    if (sorted.length === 1) return 1;
    if (sorted.length === 2) return 0.5;
    if (idx === 0 || idx === sorted.length - 1) return 0.4;
    return 0.2 / (sorted.length - 2);
  });

  const agg = new Map<string, { decay: number; pos: number }>();
  for (let i = 0; i < sorted.length; i++) {
    const pid = sorted[i].postId;
    const prev = agg.get(pid) ?? { decay: 0, pos: 0 };
    prev.decay += totalRevenueTtd * (rawDecay[i] / decaySum);
    prev.pos += totalRevenueTtd * posWeights[i];
    agg.set(pid, prev);
  }

  return Array.from(agg.entries()).map(([postId, vals]) => {
    const td = Number(vals.decay.toFixed(2));
    const pb = Number(vals.pos.toFixed(2));
    return {
      postId,
      timeDecayRevenueTtd: td,
      positionBasedRevenueTtd: pb,
      blendedRevenueTtd: Number(((td + pb) / 2).toFixed(2)),
    };
  });
}

@Injectable()
export class GrowthBanditService {
  private readonly logger = new Logger(GrowthBanditService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(SocialAnalyticsService) private readonly socialAnalytics?: SocialAnalyticsService,
    @Optional() @Inject(AttributionService) private readonly attribution?: AttributionService,
  ) {}

  async loadState(businessId: string): Promise<BanditLedgerState> {
    const row = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: BANDIT_STATE_KEY,
        },
      },
    });

    if (row?.response && typeof row.response === 'object') {
      const parsed = row.response as unknown as BanditLedgerState;
      if (parsed.businessId === businessId && parsed.arms) {
        return parsed;
      }
    }

    const now = new Date().toISOString();
    const arms: Record<string, BanditArmState> = {};
    for (const starter of DEFAULT_STARTER_DNA_ARMS) {
      const arm = createBanditArm(starter, 1.5, 1.5, now);
      arms[arm.armKey] = arm;
    }

    return {
      businessId,
      arms,
      postDnaByPostId: {},
      remixQueue: [],
      lastSyncedAt: now,
    };
  }

  private async saveState(state: BanditLedgerState): Promise<void> {
    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId: state.businessId,
          idempotencyKey: BANDIT_STATE_KEY,
        },
      },
      create: {
        businessId: state.businessId,
        idempotencyKey: BANDIT_STATE_KEY,
        status: 'completed',
        response: state as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: state as unknown as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * Attaches structured Creative DNA to a tenant's SocialPost and ensures its
   * bandit arm exists in the tenant's durable Thompson Sampling ledger.
   */
  async attachCreativeDna(
    businessId: string,
    postId: string,
    dna: CreativeDna,
  ): Promise<PostDnaRecord> {
    const post = await this.prisma.client.socialPost.findFirst({
      where: { id: postId, businessId, deletedAt: null },
      select: { id: true },
    });
    if (!post) {
      throw new NotFoundException(`SocialPost ${postId} not found for business`);
    }

    const state = await this.loadState(businessId);
    const now = new Date().toISOString();
    const armKey = buildCreativeArmKey(dna);
    if (!state.arms[armKey]) {
      state.arms[armKey] = createBanditArm(dna, 1.5, 1.5, now);
    }

    const record: PostDnaRecord = {
      postId,
      businessId,
      dna,
      attachedAt: now,
    };
    state.postDnaByPostId[postId] = record;
    await this.saveState(state);
    return record;
  }

  /**
   * Selects the optimal next Creative DNA arm for a business using Beta-Binomial
   * Thompson Sampling (80% exploit / 20% explore).
   */
  async selectNextCreativeArm(
    businessId: string,
    seed?: string,
    explorationRate = 0.2,
  ): Promise<BanditSelectionDecision> {
    const state = await this.loadState(businessId);
    const armList = Object.values(state.arms);
    const decisionSeed = seed ?? `${businessId}::${Date.now()}`;
    return selectBanditVariant(armList, decisionSeed, explorationRate);
  }

  /**
   * Records an explicit post cohort + revenue observation directly into the
   * tenant's Thompson Sampling posterior and recomputes Remix / Hook Re-Cut queues.
   */
  async recordPostOutcome(
    businessId: string,
    input: {
      readonly postId: string;
      readonly dna: CreativeDna;
      readonly metrics: PostCohortMetrics;
      readonly nowIso?: string;
    },
  ): Promise<{
    readonly arm: BanditArmState;
    readonly velocity: ReturnType<typeof computeViralVelocityScore>;
    readonly remixQueue: RemixActionProposal[];
  }> {
    const state = await this.loadState(businessId);
    const now = input.nowIso ?? new Date().toISOString();
    const velocity = computeViralVelocityScore(input.metrics);
    const armKey = buildCreativeArmKey(input.dna);
    const existingArm =
      state.arms[armKey] ?? createBanditArm(input.dna, 1.5, 1.5, now);

    const updatedArm = updateBanditPosterior(existingArm, {
      compositeObjective: velocity.compositeObjective,
      attributedRevenueTtd: input.metrics.attributedRevenueTtd ?? 0,
      nowIso: now,
    });
    state.arms[armKey] = updatedArm;

    state.postDnaByPostId[input.postId] = {
      postId: input.postId,
      businessId,
      dna: input.dna,
      attachedAt: state.postDnaByPostId[input.postId]?.attachedAt ?? now,
      lastObservedMetrics: input.metrics,
      lastCompositeObjective: velocity.compositeObjective,
      attributedRevenueTtd: input.metrics.attributedRevenueTtd ?? 0,
    };

    const observations: ScoredPostObservation[] = Object.values(state.postDnaByPostId)
      .filter((r) => Boolean(r.lastObservedMetrics))
      .map((r) => ({
        postId: r.postId,
        dna: r.dna,
        velocity: computeViralVelocityScore(r.lastObservedMetrics!),
        attributedRevenueTtd: r.attributedRevenueTtd ?? 0,
      }));

    const remixQueue = classifyRemixDecisions(observations);
    const nextState: BanditLedgerState = {
      ...state,
      remixQueue,
      lastSyncedAt: now,
    };
    await this.saveState(nextState);

    return {
      arm: updatedArm,
      velocity,
      remixQueue,
    };
  }

  /**
   * Closed-loop sync: pulls live social engagement metrics from SocialAnalyticsService
   * and attributed revenue from AttributionService, updates every tagged post's
   * Thompson Sampling posterior, and refreshes Top 15% Winner Remix / Bottom 25% Re-Cut queues.
   */
  async syncClosedLoopFeedback(businessId: string): Promise<{
    readonly syncedPosts: number;
    readonly updatedArms: number;
    readonly topWinnersForRemix: RemixActionProposal[];
    readonly hookRecutCandidates: RemixActionProposal[];
  }> {
    const state = await this.loadState(businessId);
    const now = new Date().toISOString();

    const overview = this.socialAnalytics
      ? await this.socialAnalytics.getAnalyticsOverview(businessId).catch((err) => {
          this.logger.warn(`Analytics overview skipped during bandit sync: ${(err as Error).message}`);
          return null;
        })
      : null;

    const attributionResults = this.attribution
      ? await this.attribution
          .getResults({ businessId, dimension: 'campaign', model: 'linear' })
          .catch(() => [])
      : [];

    const revenueByCampaignKey = new Map<string, number>();
    for (const r of attributionResults) {
      revenueByCampaignKey.set(
        r.dimensionKey,
        (revenueByCampaignKey.get(r.dimensionKey) ?? 0) + r.attributedRevenue,
      );
    }

    let syncedPosts = 0;
    const touchedArms = new Set<string>();

    if (overview?.postEngagements) {
      for (const eng of overview.postEngagements) {
        const record = state.postDnaByPostId[eng.postId];
        if (!record) continue;

        const attributedRev =
          revenueByCampaignKey.get(`post_${eng.postId}`) ??
          revenueByCampaignKey.get(eng.postId) ??
          record.attributedRevenueTtd ??
          0;

        const metrics: PostCohortMetrics = {
          reach: Math.max(1, eng.reach || eng.impressions || 1),
          shares: eng.shares,
          saves: eng.saves ?? 0,
          comments: eng.comments,
          rewatches: Math.max(0, (eng.views ?? 0) - (eng.reach || 0)),
          likes: eng.likes,
          attributedRevenueTtd: attributedRev,
        };

        const velocity = computeViralVelocityScore(metrics);
        const armKey = buildCreativeArmKey(record.dna);
        const existingArm =
          state.arms[armKey] ?? createBanditArm(record.dna, 1.5, 1.5, now);

        state.arms[armKey] = updateBanditPosterior(existingArm, {
          compositeObjective: velocity.compositeObjective,
          attributedRevenueTtd: attributedRev,
          nowIso: now,
        });
        state.postDnaByPostId[eng.postId] = {
          ...record,
          lastObservedMetrics: metrics,
          lastCompositeObjective: velocity.compositeObjective,
          attributedRevenueTtd: attributedRev,
        };

        touchedArms.add(armKey);
        syncedPosts++;
      }
    }

    const observations: ScoredPostObservation[] = Object.values(state.postDnaByPostId)
      .filter((r) => Boolean(r.lastObservedMetrics))
      .map((r) => ({
        postId: r.postId,
        dna: r.dna,
        velocity: computeViralVelocityScore(r.lastObservedMetrics!),
        attributedRevenueTtd: r.attributedRevenueTtd ?? 0,
      }));

    const remixQueue = classifyRemixDecisions(observations);
    const nextState: BanditLedgerState = {
      ...state,
      remixQueue,
      lastSyncedAt: now,
    };
    await this.saveState(nextState);

    return {
      syncedPosts,
      updatedArms: touchedArms.size,
      topWinnersForRemix: remixQueue.filter(
        (r) => r.classification === 'TOP_15_WINNER_REMIX',
      ),
      hookRecutCandidates: remixQueue.filter(
        (r) => r.classification === 'BOTTOM_25_HOOK_RECUT',
      ),
    };
  }

  async listBanditArms(businessId: string): Promise<
    Array<BanditArmState & { readonly posteriorMean: number }>
  > {
    const state = await this.loadState(businessId);
    return Object.values(state.arms)
      .map((arm) => ({
        ...arm,
        posteriorMean: Number((arm.alpha / (arm.alpha + arm.beta)).toFixed(4)),
      }))
      .sort((a, b) => b.posteriorMean - a.posteriorMean);
  }

  async getRemixQueue(businessId: string): Promise<RemixActionProposal[]> {
    const state = await this.loadState(businessId);
    return state.remixQueue;
  }
}
