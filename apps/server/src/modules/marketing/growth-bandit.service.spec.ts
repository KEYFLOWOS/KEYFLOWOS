import { describe, expect, it, vi } from 'vitest';
import {
  computeTimeDecayAndPositionAttribution,
  GrowthBanditService,
} from './growth-bandit.service';
import type { CreativeDna } from '@keyflow/shared';

function createMockPrisma() {
  const kvStore = new Map<string, Record<string, unknown>>();
  const posts = new Map<string, { id: string; businessId: string; deletedAt: null }>();

  interface PostFindFirstArgs {
    where: { id: string; businessId: string };
  }
  interface IdemWhereArgs {
    where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
  }
  interface IdemUpsertArgs extends IdemWhereArgs {
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }

  return {
    posts,
    kvStore,
    client: {
      socialPost: {
        findFirst: vi.fn(async ({ where }: PostFindFirstArgs) => {
          const p = posts.get(where.id);
          if (p && p.businessId === where.businessId && p.deletedAt === null) return p;
          return null;
        }),
      },
      idempotencyKey: {
        findUnique: vi.fn(async ({ where }: IdemWhereArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          return kvStore.get(key) ?? null;
        }),
        upsert: vi.fn(async ({ where, create, update }: IdemUpsertArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          const existing = kvStore.get(key);
          const next = existing ? { ...existing, ...update } : { ...create };
          kvStore.set(key, next);
          return next;
        }),
      },
    },
  };
}

describe('M-Wave 2 — GrowthBanditService & Creative DNA Closed-Loop Feedback', () => {
  it('simulates a 30-post closed-loop cycle shifting slot allocation toward high-TTD-converting hook archetypes', async () => {
    const prisma = createMockPrisma();
    const service = new GrowthBanditService(prisma as never);
    const bizId = 'biz_trinidad_hvac';

    const armRewards: Record<string, { shares: number; saves: number; dmRate: number; revTtd: number }> = {
      'BEFORE_AFTER::SHORT_VIDEO_9_16::COMMENT_KEYWORD': {
        shares: 48,
        saves: 40,
        dmRate: 0.24,
        revTtd: 3200,
      },
      'LOCAL_PAIN::SHORT_VIDEO_9_16::WA_CLICK_TO_CHAT': {
        shares: 25,
        saves: 18,
        dmRate: 0.14,
        revTtd: 1400,
      },
      'PRICE_REVEAL::SHORT_VIDEO_9_16::BOOKING_LINK': {
        shares: 4,
        saves: 3,
        dmRate: 0.02,
        revTtd: 150,
      },
      'MYTH_BUST::CAROUSEL_SWIPE::SAVE_CHECKLIST': {
        shares: 6,
        saves: 5,
        dmRate: 0.03,
        revTtd: 200,
      },
      'CUSTOMER_PROOF::STATIC_PROOF::WA_CLICK_TO_CHAT': {
        shares: 5,
        saves: 4,
        dmRate: 0.02,
        revTtd: 100,
      },
      'CONTRARIAN::SHORT_VIDEO_9_16::SHARE_TAG': {
        shares: 3,
        saves: 2,
        dmRate: 0.01,
        revTtd: 0,
      },
    };

    let winnerHitsLast10 = 0;
    for (let i = 1; i <= 30; i++) {
      const selection = await service.selectNextCreativeArm(bizId, `cycle_30_${i}`, 0.15);
      const arm = selection.selectedArm;
      const profile = armRewards[arm.armKey] ?? { shares: 4, saves: 2, dmRate: 0.02, revTtd: 0 };
      if (i > 20 && arm.hookArchetype === 'BEFORE_AFTER') {
        winnerHitsLast10++;
      }

      const dna: CreativeDna = {
        hookArchetype: arm.hookArchetype,
        format: arm.format,
        durationBucket: '12-25s',
        ctaMechanism: arm.ctaMechanism,
        pillar: 'EDUCATIONAL_PROOF',
        topicCluster: 'ac_leak_fix',
      };

      await service.recordPostOutcome(bizId, {
        postId: `post_${i}`,
        dna,
        metrics: {
          reach: 1000,
          shares: profile.shares,
          saves: profile.saves,
          comments: Math.round(profile.shares * 0.6),
          rewatches: profile.shares * 3,
          likes: 45,
          dmClickToLeadRate: profile.dmRate,
          attributedRevenueTtd: profile.revTtd,
        },
      });
    }

    const arms = await service.listBanditArms(bizId);
    expect(arms[0].hookArchetype).toBe('BEFORE_AFTER');
    expect(arms[0].posteriorMean).toBeGreaterThan(0.6);
    expect(arms[0].posteriorMean).toBeGreaterThan(arms[arms.length - 1].posteriorMean + 0.2);
    expect(arms[0].cumulativeRevenueTtd).toBeGreaterThan(10_000);
    expect(winnerHitsLast10).toBeGreaterThanOrEqual(5);

    const remixQueue = await service.getRemixQueue(bizId);
    expect(remixQueue.some((r) => r.classification === 'TOP_15_WINNER_REMIX')).toBe(true);
    expect(remixQueue.some((r) => r.classification === 'BOTTOM_25_HOOK_RECUT')).toBe(true);
  });

  it('syncs live analytics + attribution revenue into posteriors and isolates tenants strictly', async () => {
    const prisma = createMockPrisma();
    prisma.posts.set('post_live_1', { id: 'post_live_1', businessId: 'biz_a', deletedAt: null });

    const mockAnalytics = {
      getAnalyticsOverview: vi.fn(async () => ({
        postEngagements: [
          {
            postId: 'post_live_1',
            platformPostId: 'ig_999',
            platform: 'INSTAGRAM',
            likes: 120,
            comments: 35,
            shares: 64,
            saves: 48,
            reach: 1500,
            impressions: 1900,
            views: 2400,
            fetchedAt: new Date().toISOString(),
          },
        ],
      })),
    };
    const mockAttribution = {
      getResults: vi.fn(async () => [
        { dimensionKey: 'post_post_live_1', attributedRevenue: 4500 },
      ]),
    };

    const service = new GrowthBanditService(
      prisma as never,
      mockAnalytics as never,
      mockAttribution as never,
    );

    // Cross-tenant attach must throw NotFoundException
    await expect(
      service.attachCreativeDna('biz_b', 'post_live_1', {
        hookArchetype: 'LOCAL_PAIN',
        format: 'SHORT_VIDEO_9_16',
        durationBucket: '12-25s',
        ctaMechanism: 'COMMENT_KEYWORD',
        pillar: 'EDUCATIONAL_PROOF',
        topicCluster: 'roof_leak',
      }),
    ).rejects.toThrow(/not found/i);

    // Same-tenant attach + sync succeeds
    await service.attachCreativeDna('biz_a', 'post_live_1', {
      hookArchetype: 'LOCAL_PAIN',
      format: 'SHORT_VIDEO_9_16',
      durationBucket: '12-25s',
      ctaMechanism: 'COMMENT_KEYWORD',
      pillar: 'EDUCATIONAL_PROOF',
      topicCluster: 'roof_leak',
    });

    const sync = await service.syncClosedLoopFeedback('biz_a');
    expect(sync.syncedPosts).toBe(1);
    expect(sync.updatedArms).toBe(1);

    const armsA = await service.listBanditArms('biz_a');
    const armsB = await service.listBanditArms('biz_b');
    const updatedA = armsA.find((a) => a.armKey === 'LOCAL_PAIN::SHORT_VIDEO_9_16::COMMENT_KEYWORD');
    expect(updatedA?.cumulativeRevenueTtd).toBe(4500);
    expect(armsB.every((a) => a.trials === 0)).toBe(true);
  });

  it('computes Time-Decay + Position-Based revenue attribution conserving total TTD revenue', () => {
    const convertedAt = new Date('2026-12-14T12:00:00Z');
    const res = computeTimeDecayAndPositionAttribution(
      [
        { postId: 'p_first', occurredAt: new Date('2026-12-01T12:00:00Z') },
        { postId: 'p_mid', occurredAt: new Date('2026-12-10T12:00:00Z') },
        { postId: 'p_last', occurredAt: new Date('2026-12-14T06:00:00Z') },
      ],
      1000,
      convertedAt,
    );
    const totalBlended = res.reduce((s, r) => s + r.blendedRevenueTtd, 0);
    expect(Math.abs(totalBlended - 1000)).toBeLessThan(0.05);
    const last = res.find((r) => r.postId === 'p_last')!;
    const mid = res.find((r) => r.postId === 'p_mid')!;
    expect(last.blendedRevenueTtd).toBeGreaterThan(mid.blendedRevenueTtd);
  });
});
