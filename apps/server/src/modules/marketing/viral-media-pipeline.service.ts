import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  buildSafeZoneFfmpegSpec,
  computeLoopSettingsHash,
  evaluateMarketingEnvelopeGate,
  isTrinidadPaydayWindow,
  validateCadenceSchedule,
  type CadenceValidationReport,
  type CreativeDna,
  type DeterministicFfmpegRenderPlan,
  type HealthcareConsentProof,
  type MarketingAutonomyEnvelopeSettings,
  type MarketingPlatform,
  type MarketingSafetyVerdict,
  type ScheduledLoopApprovalEnvelope,
  type ScheduledSlotCandidate,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { SocialService } from '../social/social.service';
import { GrowthBanditService } from './growth-bandit.service';
import { TrendRadarService } from './trend-radar.service';

const ENVELOPE_STATE_KEY = 'viral_marketing_envelope_v1';
const MARKETING_LOOP_ID = 'autonomous_viral_marketing_loop';

export interface StoredMarketingEnvelope {
  readonly businessId: string;
  readonly settings: MarketingAutonomyEnvelopeSettings;
  readonly approval: ScheduledLoopApprovalEnvelope | null;
  readonly updatedAt: string;
}

export interface StudioMediaAssemblyRequest {
  readonly platforms: readonly MarketingPlatform[];
  readonly inputPath: string;
  readonly outputPrefix: string;
  readonly transcriptText: string;
  readonly durationSec: number;
  readonly trimLeadingSilence?: boolean;
  readonly brandWatermark?: string;
}

export interface StudioCaptureSubmission {
  readonly content: string;
  readonly mediaUrls: readonly string[];
  readonly platforms: readonly MarketingPlatform[];
  readonly channelIds?: readonly string[];
  readonly scheduledAt?: string;
  readonly dna: CreativeDna;
  readonly mentionedPricesTtd?: readonly number[];
  readonly requestedSpendTtd?: number;
  readonly humanConfirmed?: boolean;
  readonly healthcareMarketingConsent?: HealthcareConsentProof | null;
}

export interface StudioCaptureResult {
  readonly post: {
    readonly id: string;
    readonly status: string;
    readonly scheduledAt: Date | null;
  };
  readonly safetyVerdict: MarketingSafetyVerdict;
  readonly requiresHumanQuickConfirm: boolean;
  readonly mediaPlans: DeterministicFfmpegRenderPlan[];
}

const DEFAULT_ENVELOPE_SETTINGS: MarketingAutonomyEnvelopeSettings = {
  mode: 'DRAFT_ONLY',
  maxPostsPerWeek: 5,
  approvedTopics: [],
  maxAdSpendTtdPerWeek: 0,
  prohibitedTerms: [],
};

@Injectable()
export class ViralMediaPipelineService {
  private readonly logger = new Logger(ViralMediaPipelineService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SocialService) private readonly social: SocialService,
    @Inject(GrowthBanditService) private readonly bandit: GrowthBanditService,
    @Inject(TrendRadarService) private readonly trendRadar: TrendRadarService,
  ) {}

  /**
   * Builds deterministic multi-platform FFmpeg render plans (9:16 TikTok/Reels/Shorts/WA,
   * 4:5 FB Feed, 1:1 LinkedIn) with 0.0s silence trim, -14 LUFS loudness normalization,
   * safe-zone kinetic caption cues, and shell-safe execFile argument arrays.
   */
  prepareMediaAssemblyPlan(
    req: StudioMediaAssemblyRequest,
  ): {
    readonly generatedAt: string;
    readonly plans: DeterministicFfmpegRenderPlan[];
  } {
    if (!req.platforms || req.platforms.length === 0) {
      throw new BadRequestException('At least one target platform is required');
    }
    const words = req.transcriptText
      .trim()
      .split(/\s+/)
      .filter((w) => w.length > 0);

    const plans = req.platforms.map((platform) =>
      buildSafeZoneFfmpegSpec({
        platform,
        inputPath: req.inputPath,
        outputPath: `${req.outputPrefix}_${platform.toLowerCase()}.mp4`,
        transcriptWords: words,
        durationSec: Math.max(1, req.durationSec),
        trimLeadingSilence: req.trimLeadingSilence ?? true,
        brandWatermark: req.brandWatermark,
      }),
    );

    return {
      generatedAt: new Date().toISOString(),
      plans,
    };
  }

  async loadEnvelope(businessId: string): Promise<StoredMarketingEnvelope> {
    const row = await this.prisma.client.idempotencyKey.findUnique({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: ENVELOPE_STATE_KEY,
        },
      },
    });

    if (row?.response && typeof row.response === 'object') {
      const parsed = row.response as unknown as StoredMarketingEnvelope;
      if (parsed.businessId === businessId && parsed.settings) {
        return parsed;
      }
    }

    return {
      businessId,
      settings: DEFAULT_ENVELOPE_SETTINGS,
      approval: null,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Owner signs an Autonomous Marketing Envelope (DRAFT_ONLY or BOUNDED_AUTOPILOT).
   * Persists the canonical RULE-D-380 settingsHash so any subsequent drift invalidates auto-publish.
   */
  async saveEnvelopeApproval(
    businessId: string,
    approvedByUserId: string,
    settings: MarketingAutonomyEnvelopeSettings,
  ): Promise<StoredMarketingEnvelope> {
    const now = new Date().toISOString();
    const canonicalSettings = {
      mode: settings.mode,
      maxPostsPerWeek: settings.maxPostsPerWeek,
      approvedTopics: [...settings.approvedTopics].sort(),
      maxAdSpendTtdPerWeek: settings.maxAdSpendTtdPerWeek,
      prohibitedTerms: [...settings.prohibitedTerms].sort(),
    };
    const settingsHash = computeLoopSettingsHash(
      businessId,
      MARKETING_LOOP_ID,
      canonicalSettings,
    );

    const stored: StoredMarketingEnvelope = {
      businessId,
      settings,
      approval: {
        businessId,
        loopId: MARKETING_LOOP_ID,
        approvedByUserId,
        settingsHash,
        approvedAt: now,
        approverStillMember: true,
      },
      updatedAt: now,
    };

    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: ENVELOPE_STATE_KEY,
        },
      },
      create: {
        businessId,
        idempotencyKey: ENVELOPE_STATE_KEY,
        status: 'completed',
        response: stored as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: stored as unknown as Prisma.InputJsonValue,
      },
    });

    return stored;
  }

  /**
   * Mutates envelope settings WITHOUT re-signing the approval hash — used when settings
   * change later so RULE-D-380 automatically detects drift and drops back to QUICK_CONFIRM.
   */
  async updateEnvelopeSettingsWithoutReapproval(
    businessId: string,
    settings: MarketingAutonomyEnvelopeSettings,
  ): Promise<StoredMarketingEnvelope> {
    const existing = await this.loadEnvelope(businessId);
    const updated: StoredMarketingEnvelope = {
      businessId,
      settings,
      approval: existing.approval,
      updatedAt: new Date().toISOString(),
    };
    await this.prisma.client.idempotencyKey.upsert({
      where: {
        businessId_idempotencyKey: {
          businessId,
          idempotencyKey: ENVELOPE_STATE_KEY,
        },
      },
      create: {
        businessId,
        idempotencyKey: ENVELOPE_STATE_KEY,
        status: 'completed',
        response: updated as unknown as Prisma.InputJsonValue,
      },
      update: {
        status: 'completed',
        response: updated as unknown as Prisma.InputJsonValue,
      },
    });
    return updated;
  }

  async verifyDraftEnvelope(
    businessId: string,
    input: {
      readonly content: string;
      readonly mentionedPricesTtd?: readonly number[];
      readonly requestedSpendTtd?: number;
      readonly healthcareMarketingConsent?: HealthcareConsentProof | null;
      readonly nowIso?: string;
    },
  ): Promise<MarketingSafetyVerdict> {
    const [genome, envelope] = await Promise.all([
      this.trendRadar.loadBusinessGenomeProfile(businessId),
      this.loadEnvelope(businessId),
    ]);

    return evaluateMarketingEnvelopeGate({
      businessId,
      loopId: MARKETING_LOOP_ID,
      contentText: input.content,
      mentionedPricesTtd: input.mentionedPricesTtd,
      requestedSpendTtd: input.requestedSpendTtd,
      genome,
      envelopeSettings: envelope.settings,
      recordedApproval: envelope.approval,
      healthcareMarketingConsent: input.healthcareMarketingConsent ?? null,
      nowIso: input.nowIso,
    });
  }

  /**
   * Governed Phone-First Viral Studio submission:
   *  1. Evaluates constitutional Brand, Claims, PHI (D-360) & Envelope Drift (D-380) gates.
   *  2. Hard-blocks (`ForbiddenException`) any `BLOCK` verdict (unconsented PHI, fake bots, prohibited terms).
   *  3. Never auto-schedules unless `allowedToAutoPublish === true` OR explicit `humanConfirmed === true`.
   *  4. Persists `SocialPost` + attaches `CreativeDna` + returns multi-platform FFmpeg render plans.
   */
  async submitStudioCapture(
    businessId: string,
    input: StudioCaptureSubmission,
  ): Promise<StudioCaptureResult> {
    const safetyVerdict = await this.verifyDraftEnvelope(businessId, {
      content: input.content,
      mentionedPricesTtd: input.mentionedPricesTtd,
      requestedSpendTtd: input.requestedSpendTtd,
      healthcareMarketingConsent: input.healthcareMarketingConsent,
    });

    if (safetyVerdict.controlOutcome === 'BLOCK') {
      throw new ForbiddenException({
        message: safetyVerdict.reasons.join('; '),
        blockedCodes: safetyVerdict.blockedCodes,
        controlOutcome: safetyVerdict.controlOutcome,
      });
    }

    const canSchedule =
      safetyVerdict.allowedToAutoPublish ||
      (input.humanConfirmed === true &&
        safetyVerdict.controlOutcome !== 'FORMAL_APPROVAL' &&
        safetyVerdict.controlOutcome !== 'ADMIN_APPROVAL' &&
        safetyVerdict.controlOutcome !== 'STEP_UP_AUTH');

    const effectiveScheduledAt = canSchedule ? input.scheduledAt : undefined;
    const post = await this.social.createDraft(
      businessId,
      input.content,
      [...input.mediaUrls],
      effectiveScheduledAt,
      input.channelIds ? [...input.channelIds] : undefined,
    );

    await this.bandit.attachCreativeDna(businessId, post.id, input.dna);

    const targetPlatforms: MarketingPlatform[] =
      input.platforms.length > 0 ? [...input.platforms] : ['INSTAGRAM', 'TIKTOK', 'WHATSAPP_STATUS'];

    const mediaAssembly = this.prepareMediaAssemblyPlan({
      platforms: targetPlatforms,
      inputPath: input.mediaUrls[0] ?? `/media/${post.id}/raw.mp4`,
      outputPrefix: `/media/${post.id}/render`,
      transcriptText: input.content,
      durationSec: input.dna.durationBucket === '<12s' ? 10 : 18,
    });

    return {
      post: {
        id: post.id,
        status: post.status,
        scheduledAt: post.scheduledAt ?? null,
      },
      safetyVerdict,
      requiresHumanQuickConfirm: !canSchedule,
      mediaPlans: mediaAssembly.plans,
    };
  }

  /**
   * Builds a deterministic, pillar-balanced, circadian-safe 4-slot weekly schedule
   * (50% Educational/Proof, 25% Relatable/Trend, 25% Direct Promo aligned to T&T payday windows).
   */
  buildWeeklyCadencePlan(
    startDateIso = new Date().toISOString(),
  ): {
    readonly slots: ScheduledSlotCandidate[];
    readonly validation: CadenceValidationReport;
  } {
    const base = new Date(startDateIso);
    const makeSlot = (
      offsetDays: number,
      localHour: number,
      platform: MarketingPlatform,
      pillar: ScheduledSlotCandidate['pillar'],
      topicCluster: string,
    ): ScheduledSlotCandidate => {
      const dt = new Date(base.getTime() + offsetDays * 24 * 60 * 60 * 1000);
      // America/Port_of_Spain is UTC-4 year-round (no DST)
      dt.setUTCHours((localHour + 4) % 24, 0, 0, 0);
      return {
        slotId: `cadence_d${offsetDays}_${platform.toLowerCase()}`,
        platform,
        pillar,
        scheduledAtIso: dt.toISOString(),
        localHour,
        dayOfMonth: dt.getUTCDate(),
        topicCluster,
      };
    };

    // Place Direct Promo slot on a T&T payday day if one falls within the 7-day window
    let promoDayOffset = 4;
    for (let d = 0; d < 7; d++) {
      const candidateDay = new Date(base.getTime() + d * 24 * 60 * 60 * 1000).getUTCDate();
      if (isTrinidadPaydayWindow(candidateDay)) {
        promoDayOffset = d;
        break;
      }
    }

    const slots: ScheduledSlotCandidate[] = [
      makeSlot(0, 11, 'INSTAGRAM', 'EDUCATIONAL_PROOF', 'core_how_to'),
      makeSlot(2, 17, 'TIKTOK', 'EDUCATIONAL_PROOF', 'before_after_proof'),
      makeSlot(3, 12, 'INSTAGRAM', 'RELATABLE_TREND', 'local_trend_hook'),
      makeSlot(promoDayOffset, 18, 'WHATSAPP_STATUS', 'DIRECT_PROMO', 'verified_catalog_offer'),
    ];

    const validation = validateCadenceSchedule(slots);
    return { slots, validation };
  }
}
