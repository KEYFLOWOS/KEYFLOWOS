import { describe, expect, it } from 'vitest';
import {
  buildMarketingIdempotencyKey,
  buildSafeZoneFfmpegSpec,
  classifyRemixDecisions,
  computeLoopSettingsHash,
  computeViralVelocityScore,
  createBanditArm,
  evaluateBreakoutTrend,
  evaluateMarketingEnvelopeGate,
  isTrinidadPaydayWindow,
  PLATFORM_SAFE_ZONES,
  rankBreakoutOpportunities,
  selectBanditVariant,
  updateBanditPosterior,
  validateCadenceSchedule,
  type BusinessGenomeProfile,
  type CreativeDna,
  type ScoredPostObservation,
} from '@keyflow/shared';

const SALON_GENOME: BusinessGenomeProfile = {
  businessId: 'biz_salon_pos',
  industry: 'hair salon keratin silk press beauty Port of Spain',
  location: 'Port of Spain Trinidad',
  services: ['keratin treatment', 'silk press', 'braids', 'scalp detox'],
  targetAudienceTerms: ['humidity frizz', 'natural hair', 'trinidad women', 'salon booking'],
  verifiedCatalogPrices: {
    keratin: 650,
    silkPress: 300,
    scalpDetox: 220,
  },
  prohibitedTerms: ['cheap knockoff', 'competitor scam'],
  isRegulatedHealthcare: false,
};

const CLINIC_GENOME: BusinessGenomeProfile = {
  businessId: 'biz_clinic_tt',
  industry: 'medical clinic dermatology health Port of Spain',
  location: 'Port of Spain Trinidad',
  services: ['dermatology consult', 'acne care', 'skin check'],
  targetAudienceTerms: ['skin health', 'dermatologist trinidad'],
  isRegulatedHealthcare: true,
};

describe('M-Wave 1 — Deterministic Viral Growth Math Kernels', () => {
  describe('Viral Cohort Velocity Scorer', () => {
    it('weights shares (5x) and saves (4x) strictly higher than passive likes (1x) at equal reach', () => {
      const highShareSave = computeViralVelocityScore({
        reach: 1000,
        shares: 35,
        saves: 25,
        comments: 10,
        rewatches: 60,
        likes: 20,
        threeSecHoldRate: 0.74,
        completionRatio: 0.95,
        dmClickToLeadRate: 0.12,
        attributedRevenueTtd: 1950,
      });

      const passiveLikesOnly = computeViralVelocityScore({
        reach: 1000,
        shares: 0,
        saves: 0,
        comments: 0,
        rewatches: 0,
        likes: 150,
        threeSecHoldRate: 0.4,
        completionRatio: 0.5,
        dmClickToLeadRate: 0.0,
        attributedRevenueTtd: 0,
      });

      expect(highShareSave.rawVelocity).toBeGreaterThan(passiveLikesOnly.rawVelocity);
      expect(highShareSave.shareSavePerThousandReach).toBe(60);
      expect(highShareSave.expansionTier).toBe('VIRAL_ESCAPE');
      expect(highShareSave.retentionGatePassed).toBe(true);
      expect(passiveLikesOnly.retentionGatePassed).toBe(false);
      expect(highShareSave.compositeObjective).toBeGreaterThan(
        passiveLikesOnly.compositeObjective,
      );
    });

    it('property check: increasing shares monotonically increases rawVelocity and compositeObjective across 50 random reach/metric tuples', () => {
      for (let i = 1; i <= 50; i++) {
        const reach = i * 137;
        const base = computeViralVelocityScore({
          reach,
          shares: i % 10,
          saves: i % 7,
          comments: i % 5,
          rewatches: i % 12,
          likes: i * 2,
        });
        const boosted = computeViralVelocityScore({
          reach,
          shares: (i % 10) + 5,
          saves: i % 7,
          comments: i % 5,
          rewatches: i % 12,
          likes: i * 2,
        });
        expect(boosted.rawVelocity).toBeGreaterThan(base.rawVelocity);
        expect(boosted.compositeObjective).toBeGreaterThanOrEqual(base.compositeObjective);
      }
    });
  });

  describe('Breakout Trend Z-Score & Business Genome Relevance Gate', () => {
    it('accepts on-brand breakout trend (z >= 2.5 and sim >= 0.72) and rejects off-brand viral noise', () => {
      const onBrand = evaluateBreakoutTrend(
        {
          topicId: 'tr_humidity_keratin',
          topicLabel: 'humidity frizz keratin treatment Port of Spain',
          source: 'WHATSAPP_FAQ',
          baselineSeries: [4, 5, 4, 6, 5, 4, 5, 6, 4, 5, 5, 4, 5, 6],
          currentVolume: 24,
          trendTerms: ['keratin treatment', 'silk press', 'humidity frizz', 'natural hair', 'salon booking'],
          embeddingSimilarity: 0.89,
        },
        SALON_GENOME,
      );

      const offBrandCrypto = evaluateBreakoutTrend(
        {
          topicId: 'tr_memecoin_pump',
          topicLabel: 'Solana memecoin pump 100x',
          source: 'SOCIAL_VELOCITY',
          baselineSeries: [10, 12, 11, 10, 12, 11, 10, 12],
          currentVolume: 95,
          trendTerms: ['crypto', 'blockchain', 'memecoin', 'leverage'],
          embeddingSimilarity: 0.14,
        },
        SALON_GENOME,
      );

      const flatOnBrand = evaluateBreakoutTrend(
        {
          topicId: 'tr_flat_braids',
          topicLabel: 'braids Port of Spain',
          source: 'SEO_GSC',
          baselineSeries: [10, 11, 10, 9, 10, 11, 10],
          currentVolume: 11,
          trendTerms: ['braids', 'hair salon', 'Port of Spain'],
          embeddingSimilarity: 0.88,
        },
        SALON_GENOME,
      );

      expect(onBrand.isBreakoutOpportunity).toBe(true);
      expect(onBrand.zScore).toBeGreaterThanOrEqual(2.5);
      expect(offBrandCrypto.isBreakoutOpportunity).toBe(false);
      expect(offBrandCrypto.rejectionReason).toBe('OFF_BRAND_LOW_GENOME_SIMILARITY');
      expect(flatOnBrand.isBreakoutOpportunity).toBe(false);
      expect(flatOnBrand.rejectionReason).toBe('BELOW_Z_THRESHOLD');

      const ranked = rankBreakoutOpportunities([
        {
          topicId: 'tr_humidity_keratin',
          topicLabel: 'humidity frizz keratin treatment',
          source: 'WHATSAPP_FAQ',
          baselineSeries: [4, 5, 4, 6, 5, 4, 5],
          currentVolume: 24,
          trendTerms: ['keratin treatment', 'humidity frizz'],
          embeddingSimilarity: 0.89,
        },
        {
          topicId: 'tr_memecoin_pump',
          topicLabel: 'memecoin',
          source: 'SOCIAL_VELOCITY',
          baselineSeries: [10, 11, 10, 12],
          currentVolume: 100,
          trendTerms: ['crypto'],
          embeddingSimilarity: 0.11,
        },
      ], SALON_GENOME);
      expect(ranked).toHaveLength(1);
      expect(ranked[0].topicId).toBe('tr_humidity_keratin');
    });
  });

  describe('Beta-Binomial Thompson Sampling Bandit & Remix Classifier', () => {
    it('converges onto the true high-converting arm over 60 simulated posts while preserving exploration', () => {
      let arms = [
        createBanditArm({
          hookArchetype: 'BEFORE_AFTER',
          format: 'SHORT_VIDEO_9_16',
          ctaMechanism: 'COMMENT_KEYWORD',
        }),
        createBanditArm({
          hookArchetype: 'PRICE_REVEAL',
          format: 'STATIC_PROOF',
          ctaMechanism: 'BOOKING_LINK',
        }),
        createBanditArm({
          hookArchetype: 'LOCAL_PAIN',
          format: 'CAROUSEL_SWIPE',
          ctaMechanism: 'WA_CLICK_TO_CHAT',
        }),
      ];

      const trueRewards: Record<string, number> = {
        [arms[0].armKey]: 0.84,
        [arms[1].armKey]: 0.22,
        [arms[2].armKey]: 0.45,
      };

      let winnerSelectionsLast20 = 0;
      for (let step = 0; step < 60; step++) {
        const decision = selectBanditVariant(arms, `sim_trial_${step}`, 0.15);
        const key = decision.selectedArm.armKey;
        if (step >= 40 && key === arms[0].armKey) {
          winnerSelectionsLast20++;
        }
        arms = arms.map((arm) =>
          arm.armKey === key
            ? updateBanditPosterior(arm, {
                compositeObjective: trueRewards[key],
                attributedRevenueTtd: key === arms[0].armKey ? 1800 : 250,
              })
            : arm,
        );
      }

      const winnerPosterior = arms[0].alpha / (arms[0].alpha + arms[0].beta);
      const loserPosterior = arms[1].alpha / (arms[1].alpha + arms[1].beta);
      expect(winnerPosterior).toBeGreaterThan(loserPosterior + 0.35);
      expect(winnerSelectionsLast20).toBeGreaterThanOrEqual(12);
    });

    it('classifies Top 15% winners for Remix Queue and Bottom 25% losers for Hook Re-Cut', () => {
      const mkDna = (hookArchetype: CreativeDna['hookArchetype']): CreativeDna => ({
        hookArchetype,
        format: 'SHORT_VIDEO_9_16',
        durationBucket: '12-25s',
        ctaMechanism: 'COMMENT_KEYWORD',
        pillar: 'EDUCATIONAL_PROOF',
        topicCluster: 'keratin',
      });

      const scores = [0.08, 0.15, 0.28, 0.36, 0.44, 0.52, 0.61, 0.89];
      const obs: ScoredPostObservation[] = scores.map((score, idx) => ({
        postId: `post_${idx + 1}`,
        dna: mkDna(idx === 7 ? 'BEFORE_AFTER' : 'LOCAL_PAIN'),
        velocity: {
          rawVelocity: score * 0.5,
          normalizedSocialVelocity: score,
          shareSavePerThousandReach: score * 50,
          compositeObjective: score,
          retentionGatePassed: score > 0.5,
          expansionTier: score > 0.8 ? 'VIRAL_ESCAPE' : 'SEED_COHORT',
        },
        attributedRevenueTtd: idx === 7 ? 3200 : 0,
      }));

      const proposals = classifyRemixDecisions(obs);
      expect(proposals.find((p) => p.postId === 'post_8')?.classification).toBe(
        'TOP_15_WINNER_REMIX',
      );
      expect(proposals.find((p) => p.postId === 'post_8')?.recommendPaidBoost).toBe(true);
      expect(proposals.find((p) => p.postId === 'post_1')?.classification).toBe(
        'BOTTOM_25_HOOK_RECUT',
      );
    });
  });

  describe('Cadence Validator, Payday Windows & Safe-Zone FFmpeg Planner', () => {
    it('enforces >=50% educational, >=25% trend, <=25% promo, circadian quiet hours, and cross-post spacing', () => {
      const balanced = validateCadenceSchedule([
        {
          slotId: 's1',
          platform: 'INSTAGRAM',
          pillar: 'EDUCATIONAL_PROOF',
          scheduledAtIso: '2026-12-15T14:00:00Z',
          localHour: 10,
          dayOfMonth: 15,
          topicCluster: 'keratin',
        },
        {
          slotId: 's2',
          platform: 'TIKTOK',
          pillar: 'EDUCATIONAL_PROOF',
          scheduledAtIso: '2026-12-15T18:00:00Z',
          localHour: 14,
          dayOfMonth: 15,
          topicCluster: 'keratin',
        },
        {
          slotId: 's3',
          platform: 'INSTAGRAM',
          pillar: 'RELATABLE_TREND',
          scheduledAtIso: '2026-12-16T15:00:00Z',
          localHour: 11,
          dayOfMonth: 16,
          topicCluster: 'rainy_frizz',
        },
        {
          slotId: 's4',
          platform: 'WHATSAPP_STATUS',
          pillar: 'DIRECT_PROMO',
          scheduledAtIso: '2026-12-16T20:00:00Z',
          localHour: 16,
          dayOfMonth: 16,
          topicCluster: 'payday_offer',
        },
      ]);
      expect(balanced.valid).toBe(true);
      expect(balanced.paydayAlignedPromoCount).toBe(1);
      expect(isTrinidadPaydayWindow(15)).toBe(true);
      expect(isTrinidadPaydayWindow(9)).toBe(false);

      const spammy = validateCadenceSchedule([
        {
          slotId: 'b1',
          platform: 'INSTAGRAM',
          pillar: 'DIRECT_PROMO',
          scheduledAtIso: '2026-12-15T03:00:00Z',
          localHour: 23,
          dayOfMonth: 15,
          topicCluster: 'sale',
        },
        {
          slotId: 'b2',
          platform: 'TIKTOK',
          pillar: 'DIRECT_PROMO',
          scheduledAtIso: '2026-12-15T03:20:00Z',
          localHour: 23,
          dayOfMonth: 15,
          topicCluster: 'sale',
        },
        {
          slotId: 'b3',
          platform: 'FACEBOOK',
          pillar: 'DIRECT_PROMO',
          scheduledAtIso: '2026-12-15T14:00:00Z',
          localHour: 10,
          dayOfMonth: 15,
          topicCluster: 'sale2',
        },
        {
          slotId: 'b4',
          platform: 'LINKEDIN',
          pillar: 'EDUCATIONAL_PROOF',
          scheduledAtIso: '2026-12-16T14:00:00Z',
          localHour: 10,
          dayOfMonth: 16,
          topicCluster: 'tips',
        },
      ]);
      expect(spammy.valid).toBe(false);
      expect(spammy.violations.some((v) => v.includes('CIRCADIAN_QUIET_HOUR'))).toBe(true);
      expect(spammy.violations.some((v) => v.includes('PILLAR_RATIO_PROMO_HIGH'))).toBe(true);
      expect(spammy.violations.some((v) => v.includes('CROSS_POST_SPACING'))).toBe(true);
    });

    it('builds safe-zone FFmpeg render plan with -14 LUFS loudness normalization and silence trim', () => {
      const plan = buildSafeZoneFfmpegSpec({
        platform: 'TIKTOK',
        inputPath: '/tmp/raw.mp4',
        outputPath: '/tmp/out.mp4',
        transcriptWords: ['Stop', 'turning', 'your', 'AC', 'colder', 'when', 'it', 'leaks'],
        durationSec: 12,
      });

      expect(plan.safeZone).toEqual(PLATFORM_SAFE_ZONES.TIKTOK);
      expect(plan.audioFilterChain).toContain('silenceremove=');
      expect(plan.audioFilterChain).toContain('loudnorm=I=-14');
      expect(plan.captions.length).toBe(3);
      expect(plan.captions[0].yPx).toBeLessThan(1920 * (1 - 0.28));
      expect(plan.ffmpegArgs).toContain('/tmp/raw.mp4');
    });
  });

  describe('Constitutional Brand, PHI (D-360), Loop-Drift (D-380) & Zero-Fake-Growth Gate', () => {
    const baseEnvelope = {
      mode: 'BOUNDED_AUTOPILOT' as const,
      maxPostsPerWeek: 5,
      approvedTopics: ['keratin', 'silk press', 'humidity'],
      maxAdSpendTtdPerWeek: 500,
      prohibitedTerms: ['miracle cure'],
    };

    it('allows AUTO only when BOUNDED_AUTOPILOT settingsHash matches and all safety gates pass', () => {
      const hash = computeLoopSettingsHash(SALON_GENOME.businessId, 'mkt_ig_autopilot', {
        mode: baseEnvelope.mode,
        maxPostsPerWeek: baseEnvelope.maxPostsPerWeek,
        approvedTopics: [...baseEnvelope.approvedTopics].sort(),
        maxAdSpendTtdPerWeek: baseEnvelope.maxAdSpendTtdPerWeek,
        prohibitedTerms: [...baseEnvelope.prohibitedTerms].sort(),
      });

      const ok = evaluateMarketingEnvelopeGate({
        businessId: SALON_GENOME.businessId,
        loopId: 'mkt_ig_autopilot',
        contentText: 'Rainy season in Port of Spain? Book our TT$650 keratin treatment. Comment QUOTE!',
        mentionedPricesTtd: [650],
        requestedSpendTtd: 200,
        genome: SALON_GENOME,
        envelopeSettings: baseEnvelope,
        recordedApproval: {
          businessId: SALON_GENOME.businessId,
          loopId: 'mkt_ig_autopilot',
          approvedByUserId: 'usr_owner',
          settingsHash: hash,
          approvedAt: '2026-12-10T10:00:00Z',
        },
      });
      expect(ok.allowedToAutoPublish).toBe(true);
      expect(ok.controlOutcome).toBe('AUTO');

      // RULE-D-380: mutating maxPostsPerWeek invalidates settingsHash -> drops to QUICK_CONFIRM
      const drifted = evaluateMarketingEnvelopeGate({
        businessId: SALON_GENOME.businessId,
        loopId: 'mkt_ig_autopilot',
        contentText: 'Rainy season in Port of Spain? Comment QUOTE!',
        genome: SALON_GENOME,
        envelopeSettings: { ...baseEnvelope, maxPostsPerWeek: 12 },
        recordedApproval: {
          businessId: SALON_GENOME.businessId,
          loopId: 'mkt_ig_autopilot',
          approvedByUserId: 'usr_owner',
          settingsHash: hash,
          approvedAt: '2026-12-10T10:00:00Z',
        },
      });
      expect(drifted.allowedToAutoPublish).toBe(false);
      expect(drifted.controlOutcome).toBe('QUICK_CONFIRM');
      expect(drifted.blockedCodes).toContain('APPROVAL_INVALIDATED_SETTINGS_DRIFT');
    });

    it('hard-blocks unconsented healthcare PHI marketing under RULE-D-360 and fake engagement bots', () => {
      const phiBlocked = evaluateMarketingEnvelopeGate({
        businessId: CLINIC_GENOME.businessId,
        loopId: 'mkt_clinic',
        contentText: 'Look at our patient diagnosis ICD-10:L70 acne before and after result!',
        genome: CLINIC_GENOME,
        envelopeSettings: { ...baseEnvelope, mode: 'DRAFT_ONLY' },
        healthcareMarketingConsent: null,
      });
      expect(phiBlocked.controlOutcome).toBe('BLOCK');
      expect(phiBlocked.blockedCodes).toContain('RULE_D_360_HEALTHCARE_CONSENT_REQUIRED');

      const botBlocked = evaluateMarketingEnvelopeGate({
        businessId: SALON_GENOME.businessId,
        loopId: 'mkt_ig',
        contentText: 'Join our engagement pod and buy followers fast!',
        genome: SALON_GENOME,
        envelopeSettings: { ...baseEnvelope, mode: 'DRAFT_ONLY' },
      });
      expect(botBlocked.controlOutcome).toBe('BLOCK');
      expect(botBlocked.blockedCodes).toContain('ZERO_FAKE_GROWTH_BOT');

      // Deterministic idempotency key stability
      const k1 = buildMarketingIdempotencyKey({
        businessId: 'biz_1',
        scope: 'comment_trigger',
        externalId: 'ig_cmt_999',
      });
      const k2 = buildMarketingIdempotencyKey({
        businessId: 'biz_1',
        scope: 'comment_trigger',
        externalId: 'ig_cmt_999',
      });
      expect(k1).toBe(k2);
    });
  });
});
