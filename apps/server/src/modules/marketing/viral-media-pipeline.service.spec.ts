import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { ViralMediaPipelineService } from './viral-media-pipeline.service';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';
import type { CreativeDna } from '@keyflow/shared';

function createStudioMocks() {
  const kvStore = new Map<string, Record<string, unknown>>();
  const posts = new Map<string, Record<string, unknown>>();
  let seq = 1;

  interface IdemWhereArgs {
    where: { businessId_idempotencyKey: { businessId: string; idempotencyKey: string } };
  }
  interface IdemUpsertArgs extends IdemWhereArgs {
    create: Record<string, unknown>;
    update: Record<string, unknown>;
  }

  const prisma = {
    client: {
      business: {
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) => {
          if (where.id === 'biz_clinic') {
            return {
              id: 'biz_clinic',
              name: 'POS Dermatology Clinic',
              industry: 'medical clinic dermatology',
              archetype: 'CLINIC',
              city: 'Port of Spain',
              country: 'Trinidad & Tobago',
            };
          }
          return {
            id: 'biz_salon',
            name: 'Silk & Glow POS',
            industry: 'hair salon beauty',
            archetype: 'LOCAL_SERVICE',
            city: 'Port of Spain',
            country: 'Trinidad & Tobago',
          };
        }),
      },
      service: {
        findMany: vi.fn(async () => [{ name: 'Keratin Treatment', price: 650 }]),
      },
      socialPost: {
        findFirst: vi.fn(async ({ where }: { where: { id: string } }) => posts.get(where.id) ?? null),
      },
      keyInboxMessage: { findMany: vi.fn(async () => []) },
      seoKeyword: { findMany: vi.fn(async () => []) },
      idempotencyKey: {
        findUnique: vi.fn(async ({ where }: IdemWhereArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          return kvStore.get(key) ?? null;
        }),
        upsert: vi.fn(async ({ where, create, update }: IdemUpsertArgs) => {
          const key = `${where.businessId_idempotencyKey.businessId}::${where.businessId_idempotencyKey.idempotencyKey}`;
          const next = kvStore.has(key) ? { ...kvStore.get(key), ...update } : { ...create };
          kvStore.set(key, next);
          return next;
        }),
      },
    },
  };

  const social = {
    createDraft: vi.fn(async (businessId: string, content: string, mediaUrls: string[], scheduledAt?: string) => {
      const id = `post_${seq++}`;
      const record = {
        id,
        businessId,
        content,
        mediaUrls,
        status: scheduledAt ? 'SCHEDULED' : 'DRAFT',
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
        deletedAt: null,
      };
      posts.set(id, record);
      return record;
    }),
  };

  const bandit = new GrowthBanditService(prisma as never);
  const trendRadar = new TrendRadarService(prisma as never, bandit);
  const service = new ViralMediaPipelineService(
    prisma as never,
    social as never,
    bandit,
    trendRadar,
  );

  return { service, social, bandit };
}

const SAMPLE_DNA: CreativeDna = {
  hookArchetype: 'BEFORE_AFTER',
  format: 'SHORT_VIDEO_9_16',
  durationBucket: '12-25s',
  ctaMechanism: 'COMMENT_KEYWORD',
  pillar: 'EDUCATIONAL_PROOF',
  topicCluster: 'keratin',
  triggerKeyword: 'QUOTE',
};

describe('M-Wave 4 — ViralMediaPipelineService & Governed Phone Studio', () => {
  it('builds safe-zone FFmpeg render specs across 9:16, 4:5, and 1:1 with -14 LUFS and silence trim', () => {
    const { service } = createStudioMocks();
    const res = service.prepareMediaAssemblyPlan({
      platforms: ['TIKTOK', 'FACEBOOK', 'LINKEDIN'],
      inputPath: '/tmp/clip_raw.mp4',
      outputPrefix: '/tmp/clip_out',
      transcriptText: 'Watch this 15 second keratin frizz fix in Port of Spain',
      durationSec: 15,
    });

    expect(res.plans).toHaveLength(3);
    expect(res.plans[0].safeZone.aspectRatio).toBe('9:16');
    expect(res.plans[1].safeZone.aspectRatio).toBe('4:5');
    expect(res.plans[2].safeZone.aspectRatio).toBe('1:1');
    expect(res.plans[0].audioFilterChain).toContain('silenceremove=');
    expect(res.plans[0].audioFilterChain).toContain('loudnorm=I=-14');
  });

  it('hard-blocks unconsented healthcare PHI posts under RULE-D-360 (zero bypass)', async () => {
    const { service } = createStudioMocks();
    await expect(
      service.submitStudioCapture('biz_clinic', {
        content: 'Look at this patient diagnosis ICD-10:L70 treatment result!',
        mediaUrls: ['/media/raw.mp4'],
        platforms: ['INSTAGRAM'],
        scheduledAt: '2026-12-16T15:00:00Z',
        dna: SAMPLE_DNA,
        humanConfirmed: true, // Even human confirmation cannot bypass RULE-D-360 without consent ledger proof!
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('enforces RULE-D-380: BOUNDED_AUTOPILOT auto-schedules only while settingsHash matches, and downgrades to DRAFT on drift', async () => {
    const { service } = createStudioMocks();
    const envelope = {
      mode: 'BOUNDED_AUTOPILOT' as const,
      maxPostsPerWeek: 5,
      approvedTopics: ['keratin'],
      maxAdSpendTtdPerWeek: 300,
      prohibitedTerms: [],
    };
    await service.saveEnvelopeApproval('biz_salon', 'usr_owner', envelope);

    // Matching hash -> AUTO schedules immediately
    const autoRes = await service.submitStudioCapture('biz_salon', {
      content: 'Rainy season frizz? Book our TT$650 keratin treatment. Comment QUOTE!',
      mediaUrls: ['/media/raw1.mp4'],
      platforms: ['INSTAGRAM', 'TIKTOK'],
      scheduledAt: '2026-12-16T15:00:00Z',
      mentionedPricesTtd: [650],
      dna: SAMPLE_DNA,
      humanConfirmed: false,
    });
    expect(autoRes.safetyVerdict.controlOutcome).toBe('AUTO');
    expect(autoRes.post.status).toBe('SCHEDULED');
    expect(autoRes.requiresHumanQuickConfirm).toBe(false);

    // Mutate settings without re-approval -> RULE-D-380 drift -> forced back to DRAFT (no unapproved publish!)
    await service.updateEnvelopeSettingsWithoutReapproval('biz_salon', {
      ...envelope,
      maxPostsPerWeek: 10,
    });
    const driftedRes = await service.submitStudioCapture('biz_salon', {
      content: 'Rainy season frizz? Comment QUOTE!',
      mediaUrls: ['/media/raw2.mp4'],
      platforms: ['INSTAGRAM'],
      scheduledAt: '2026-12-17T15:00:00Z',
      dna: SAMPLE_DNA,
      humanConfirmed: false,
    });
    expect(driftedRes.safetyVerdict.controlOutcome).toBe('QUICK_CONFIRM');
    expect(driftedRes.safetyVerdict.blockedCodes).toContain('APPROVAL_INVALIDATED_SETTINGS_DRIFT');
    expect(driftedRes.post.status).toBe('DRAFT');
    expect(driftedRes.requiresHumanQuickConfirm).toBe(true);
  });

  it('generates a pillar-balanced, circadian-safe weekly cadence plan aligned with T&T payday windows', () => {
    const { service } = createStudioMocks();
    const plan = service.buildWeeklyCadencePlan('2026-12-14T12:00:00Z');
    expect(plan.validation.valid).toBe(true);
    expect(plan.validation.violations).toHaveLength(0);
    expect(plan.validation.ratios.educationalProof).toBeGreaterThanOrEqual(0.5);
    expect(plan.validation.ratios.directPromo).toBeLessThanOrEqual(0.25);
    expect(plan.validation.paydayAlignedPromoCount).toBe(1);
  });
});
