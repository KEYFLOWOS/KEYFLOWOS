import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  detectHealthcareOrBiometricSignals,
  evaluateBreakoutTrend,
  isTrinidadPaydayWindow,
  rankBreakoutOpportunities,
  type BreakoutTrendVerdict,
  type BusinessGenomeProfile,
  type ContentFormat,
  type ContentPillar,
  type CtaMechanism,
  type HookArchetype,
  type TrendSignalInput,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { GrowthBanditService } from './growth-bandit.service';

export interface DailyPhonePromptCard {
  readonly rank: 1 | 2 | 3;
  readonly promptId: string;
  readonly topicLabel: string;
  readonly source: TrendSignalInput['source'];
  readonly zScore: number;
  readonly genomeSimilarity: number;
  readonly priorityScore: number;
  readonly recommendedArm: {
    readonly armKey: string;
    readonly hookArchetype: HookArchetype;
    readonly format: ContentFormat;
    readonly ctaMechanism: CtaMechanism;
    readonly mode: 'EXPLOIT' | 'EXPLORE';
  };
  readonly pillar: ContentPillar;
  readonly spokenHook3Sec: string;
  readonly phoneShotDirection: string;
  readonly triggerKeyword: string;
  readonly durationTargetSec: number;
  readonly verifiedOfferNote: string | null;
}

const PII_EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PII_PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}/g;
const PII_HANDLE_RE = /@[a-zA-Z0-9_.]{2,30}/g;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'your', 'what',
  'how', 'much', 'when', 'where', 'does', 'can', 'you', 'are', 'our', 'about',
  'please', 'hello', 'good', 'morning', 'afternoon', 'thanks', 'thank', 'want',
  'need', 'just', 'like', 'know', 'into', 'they', 'their', 'will', 'would',
]);

/**
 * Strips direct PII (emails, phone numbers, social handles) and rejects any text
 * carrying healthcare/biometric signals under RULE-D-360 before aggregation.
 */
export function sanitizeCustomerVoiceSnippet(raw: string): string | null {
  if (!raw || !raw.trim()) return null;
  if (detectHealthcareOrBiometricSignals(raw).length > 0) {
    return null;
  }
  const scrubbed = raw
    .replace(PII_EMAIL_RE, '')
    .replace(PII_PHONE_RE, '')
    .replace(PII_HANDLE_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
  return scrubbed.length >= 6 ? scrubbed : null;
}

/**
 * Deterministic Trinidad & Tobago / Caribbean seasonal & payday demand triggers.
 */
export function getLocalCalendarSignals(
  genome: BusinessGenomeProfile,
  now: Date = new Date(),
): TrendSignalInput[] {
  const month = now.getUTCMonth() + 1; // 1..12
  const day = now.getUTCDate();
  const signals: TrendSignalInput[] = [];
  const baseTerms = [
    genome.industry,
    ...(genome.location ? [genome.location] : ['Trinidad']),
    ...genome.services.slice(0, 3),
  ];

  if (isTrinidadPaydayWindow(day)) {
    signals.push({
      topicId: `cal_payday_${month}_${day <= 17 ? 'mid' : 'end'}`,
      topicLabel: `Payday Week ${genome.services[0] ?? genome.industry} Booking Window`,
      source: 'LOCAL_CALENDAR',
      baselineSeries: [5, 5, 6, 5, 6, 5, 5, 6, 5, 5, 6, 5, 6, 5],
      currentVolume: 18,
      previousVolume: 7,
      trendTerms: [...baseTerms, 'payday', 'booking', 'trinidad'],
      embeddingSimilarity: 0.86,
    });
  }

  if (month === 2 || month === 3) {
    signals.push({
      topicId: `cal_carnival_${month}`,
      topicLabel: `Carnival Prep & Recovery — ${genome.services[0] ?? genome.industry}`,
      source: 'LOCAL_CALENDAR',
      baselineSeries: [4, 4, 5, 4, 5, 4, 5, 4, 5, 4],
      currentVolume: 22,
      previousVolume: 12,
      trendTerms: [...baseTerms, 'carnival', 'trinidad'],
      embeddingSimilarity: 0.84,
    });
  } else if (month >= 6 && month <= 11) {
    signals.push({
      topicId: `cal_rainy_season_${month}`,
      topicLabel: `Rainy Season & Humidity Care — ${genome.services[0] ?? genome.industry}`,
      source: 'LOCAL_CALENDAR',
      baselineSeries: [4, 5, 4, 5, 4, 5, 4, 5, 4, 5],
      currentVolume: 16,
      previousVolume: 9,
      trendTerms: [...baseTerms, 'rainy season', 'humidity', 'trinidad'],
      embeddingSimilarity: 0.82,
    });
  } else if (month === 12) {
    signals.push({
      topicId: `cal_christmas_rush_${month}`,
      topicLabel: `Holiday Rush & Last-Minute Slots — ${genome.services[0] ?? genome.industry}`,
      source: 'LOCAL_CALENDAR',
      baselineSeries: [5, 6, 5, 6, 5, 6, 5, 6, 5, 6],
      currentVolume: 21,
      previousVolume: 13,
      trendTerms: [...baseTerms, 'christmas', 'holiday', 'trinidad'],
      embeddingSimilarity: 0.85,
    });
  }

  return signals;
}

function buildHookTemplate(
  archetype: HookArchetype,
  topicLabel: string,
  location: string,
  primaryService: string,
): { spokenHook3Sec: string; shotDirection: string; triggerKeyword: string; pillar: ContentPillar } {
  switch (archetype) {
    case 'BEFORE_AFTER':
      return {
        spokenHook3Sec: `Watch what happens to ${topicLabel.toLowerCase()} in 15 seconds — no filter.`,
        shotDirection: `Hold phone steady 12 inches away: 3s problem close-up → 9s live ${primaryService} transformation → 3s smile/result.`,
        triggerKeyword: 'RESULT',
        pillar: 'EDUCATIONAL_PROOF',
      };
    case 'LOCAL_PAIN':
      return {
        spokenHook3Sec: `If you're in ${location} dealing with ${topicLabel.toLowerCase()}, stop doing this one mistake.`,
        shotDirection: `Walk-and-talk selfie in natural light showing the exact problem area, then point to your fix.`,
        triggerKeyword: 'FIX',
        pillar: 'RELATABLE_TREND',
      };
    case 'MYTH_BUST':
      return {
        spokenHook3Sec: `Everyone in ${location} thinks this about ${primaryService} — here's the truth.`,
        shotDirection: `Direct eye contact at camera for 3s, then flip camera to show real tools/proof on the counter.`,
        triggerKeyword: 'GUIDE',
        pillar: 'EDUCATIONAL_PROOF',
      };
    case 'PRICE_REVEAL':
      return {
        spokenHook3Sec: `Here is what ${primaryService} actually costs in ${location} — full breakdown.`,
        shotDirection: `Show the real work in progress while verbally naming your verified catalog rate and what's included.`,
        triggerKeyword: 'QUOTE',
        pillar: 'DIRECT_PROMO',
      };
    case 'CUSTOMER_PROOF':
      return {
        spokenHook3Sec: `A client came in this week asking about ${topicLabel.toLowerCase()} — look at the outcome.`,
        shotDirection: `Show anonymized before/after or finished deliverable (no private info visible) with quick voiceover.`,
        triggerKeyword: 'BOOK',
        pillar: 'EDUCATIONAL_PROOF',
      };
    case 'CONTRARIAN':
      return {
        spokenHook3Sec: `Unpopular opinion about ${topicLabel.toLowerCase()}: cheaper actually costs you double.`,
        shotDirection: `Start mid-action at work so viewers stop scrolling in the first 0.5 seconds.`,
        triggerKeyword: 'INFO',
        pillar: 'RELATABLE_TREND',
      };
    case 'BEHIND_SCENES':
      return {
        spokenHook3Sec: `Come behind the scenes while we handle ${topicLabel.toLowerCase()} today.`,
        shotDirection: `Three fast 4-second clips stitched with zero dead silence at start.`,
        triggerKeyword: 'SLOT',
        pillar: 'EDUCATIONAL_PROOF',
      };
    case 'NUMBERED_LIST':
    default:
      return {
        spokenHook3Sec: `3 fast things to check before booking ${primaryService} in ${location}.`,
        shotDirection: `Hold up 1-2-3 fingers on camera while naming each actionable check in under 18 seconds.`,
        triggerKeyword: 'CHECKLIST',
        pillar: 'EDUCATIONAL_PROOF',
      };
  }
}

@Injectable()
export class TrendRadarService {
  private readonly logger = new Logger(TrendRadarService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(GrowthBanditService) private readonly bandit: GrowthBanditService,
  ) {}

  /**
   * Loads the tenant's verified BusinessGenomeProfile from live Prisma Business + Service catalog.
   */
  async loadBusinessGenomeProfile(businessId: string): Promise<BusinessGenomeProfile> {
    const [business, services] = await Promise.all([
      this.prisma.client.business.findFirst({
        where: { id: businessId, deletedAt: null },
        select: {
          id: true,
          name: true,
          industry: true,
          archetype: true,
          city: true,
          country: true,
          tagline: true,
          description: true,
        },
      }),
      this.prisma.client.service.findMany({
        where: { businessId },
        select: { name: true, price: true },
        take: 25,
      }),
    ]);

    const verifiedCatalogPrices: Record<string, number> = {};
    const serviceNames: string[] = [];
    for (const s of services) {
      serviceNames.push(s.name);
      const numericPrice = Number(s.price ?? 0);
      if (Number.isFinite(numericPrice) && numericPrice > 0) {
        verifiedCatalogPrices[s.name] = numericPrice;
      }
    }

    const industry = business?.industry ?? business?.tagline ?? 'local business';
    const location =
      [business?.city, business?.country].filter(Boolean).join(' ') || 'Trinidad & Tobago';
    const isRegulatedHealthcare =
      (business?.archetype ?? '').toUpperCase() === 'CLINIC' ||
      /\b(clinic|medical|dental|doctor|health|therapy|pharmacy|dermatology)\b/i.test(industry);

    return {
      businessId,
      industry,
      location,
      services: serviceNames.length > 0 ? serviceNames : [industry],
      targetAudienceTerms: [
        location,
        ...(business?.tagline ? [business.tagline] : []),
        ...(business?.description ? [business.description.slice(0, 120)] : []),
      ],
      verifiedCatalogPrices,
      isRegulatedHealthcare,
    };
  }

  /**
   * Mines anonymized customer FAQs from THIS tenant's inbound WhatsApp/IG/FB inbox messages.
   * Strict tenant isolation (`where: { businessId }`) + RULE-D-360 PHI drop + PII scrubbing.
   */
  async extractAnonymizedInboxFaqs(
    businessId: string,
    days = 14,
  ): Promise<TrendSignalInput[]> {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const messages = await this.prisma.client.keyInboxMessage.findMany({
      where: {
        businessId,
        direction: 'INBOUND',
        receivedAt: { gte: since },
      },
      select: { contentText: true, receivedAt: true },
      orderBy: { receivedAt: 'desc' },
      take: 250,
    });

    const recentCutoff = Date.now() - 48 * 60 * 60 * 1000;
    const tokenized: Array<{ tokens: string[]; isRecent: boolean }> = [];
    const docFreq = new Map<string, number>();

    for (const msg of messages) {
      const clean = sanitizeCustomerVoiceSnippet(msg.contentText ?? '');
      if (!clean) continue; // Dropped under RULE-D-360 PHI guard or empty

      const words = Array.from(
        new Set(
          clean
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 4 && !STOPWORDS.has(w)),
        ),
      );
      if (words.length === 0) continue;

      for (const w of words) {
        docFreq.set(w, (docFreq.get(w) ?? 0) + 1);
      }
      const ts = msg.receivedAt ? msg.receivedAt.getTime() : Date.now();
      tokenized.push({ tokens: words, isRecent: ts >= recentCutoff });
    }

    const clusterCounts = new Map<string, { recent: number; earlier: number; terms: Set<string> }>();
    for (const item of tokenized) {
      // Pick the top 2 highest document-frequency salient tokens in this message
      const topTokens = [...item.tokens]
        .sort((a, b) => (docFreq.get(b) ?? 0) - (docFreq.get(a) ?? 0) || a.localeCompare(b))
        .slice(0, 2)
        .sort();
      const clusterKey = topTokens.join(' ');
      const entry = clusterCounts.get(clusterKey) ?? {
        recent: 0,
        earlier: 0,
        terms: new Set<string>(),
      };
      if (item.isRecent) entry.recent++;
      else entry.earlier++;
      for (const w of item.tokens.slice(0, 6)) entry.terms.add(w);
      clusterCounts.set(clusterKey, entry);
    }

    const signals: TrendSignalInput[] = [];
    for (const [cluster, counts] of clusterCounts.entries()) {
      if (counts.recent < 2) continue;
      const dailyBaseline = Math.max(0.25, counts.earlier / Math.max(1, days - 2));
      const baselineSeries = Array.from({ length: 12 }, (_, idx) =>
        Number((dailyBaseline * (idx % 2 === 0 ? 0.85 : 1.15)).toFixed(2)),
      );
      signals.push({
        topicId: `faq_${cluster.replace(/\s+/g, '_')}`,
        topicLabel: `Customer FAQ: ${cluster}`,
        source: 'WHATSAPP_FAQ',
        baselineSeries,
        currentVolume: counts.recent,
        previousVolume: dailyBaseline,
        trendTerms: Array.from(counts.terms),
        // Customer's own inbox questions are inherently high-relevance to their business
        embeddingSimilarity: 0.88,
      });
    }

    return signals;
  }

  /**
   * Mines rising search demand from Google Search Console keywords tracked for THIS business.
   */
  async extractSeoDemandSignals(businessId: string): Promise<TrendSignalInput[]> {
    const keywords = await this.prisma.client.seoKeyword.findMany({
      where: {
        businessId,
        impressions: { gte: 50 },
      },
      orderBy: { impressions: 'desc' },
      take: 25,
      select: {
        id: true,
        keyword: true,
        impressions: true,
        clicks: true,
        ctr: true,
      },
    });

    return keywords
      .filter((k) => k.ctr < 0.08) // High impressions, low CTR -> underserved topic!
      .map((k) => {
        const baseDaily = Math.max(2, Math.round(k.impressions / 40));
        return {
          topicId: `seo_${k.id}`,
          topicLabel: `Rising Search: ${k.keyword}`,
          source: 'SEO_GSC' as const,
          baselineSeries: Array.from({ length: 12 }, (_, i) =>
            baseDaily + (i % 3 === 0 ? 1 : 0),
          ),
          currentVolume: Math.max(baseDaily * 3, Math.round(k.impressions / 10)),
          previousVolume: baseDaily,
          trendTerms: k.keyword.split(/\s+/),
          embeddingSimilarity: 0.84,
        };
      });
  }

  /**
   * Evaluates combined multi-source signals (WhatsApp FAQs + SEO GSC + Local T&T Calendar + external niche feeds)
   * through the deterministic breakout gate (z >= 2.5 AND genomeSimilarity >= 0.72).
   */
  async scanTrendRadar(
    businessId: string,
    options?: {
      readonly externalSignals?: readonly TrendSignalInput[];
      readonly now?: Date;
      readonly topK?: number;
    },
  ): Promise<{
    readonly genome: BusinessGenomeProfile;
    readonly acceptedOpportunities: BreakoutTrendVerdict[];
    readonly rejectedSignals: BreakoutTrendVerdict[];
  }> {
    const genome = await this.loadBusinessGenomeProfile(businessId);
    const [faqSignals, seoSignals] = await Promise.all([
      this.extractAnonymizedInboxFaqs(businessId),
      this.extractSeoDemandSignals(businessId),
    ]);
    const calendarSignals = getLocalCalendarSignals(genome, options?.now ?? new Date());
    const allSignals: TrendSignalInput[] = [
      ...faqSignals,
      ...seoSignals,
      ...calendarSignals,
      ...(options?.externalSignals ?? []),
    ];

    const allVerdicts = allSignals.map((s) => evaluateBreakoutTrend(s, genome));
    const acceptedOpportunities = rankBreakoutOpportunities(
      allSignals,
      genome,
      options?.topK ?? 10,
    );
    const rejectedSignals = allVerdicts.filter((v) => !v.isBreakoutOpportunity);

    return {
      genome,
      acceptedOpportunities,
      rejectedSignals,
    };
  }

  /**
   * Produces the owner's Daily Top-3 15-Second Phone Capture Prompts by pairing
   * breakout radar signals with Thompson-selected Creative DNA arms and verified catalog prices.
   */
  async generateDailyPhonePrompts(
    businessId: string,
    options?: {
      readonly externalSignals?: readonly TrendSignalInput[];
      readonly now?: Date;
      readonly seed?: string;
    },
  ): Promise<{
    readonly generatedAt: string;
    readonly businessId: string;
    readonly prompts: DailyPhonePromptCard[];
  }> {
    const now = options?.now ?? new Date();
    const radar = await this.scanTrendRadar(businessId, {
      externalSignals: options?.externalSignals,
      now,
      topK: 5,
    });

    const primaryService = radar.genome.services[0] ?? radar.genome.industry;
    const location = radar.genome.location ?? 'Trinidad & Tobago';
    const verifiedPrice =
      radar.genome.verifiedCatalogPrices &&
      radar.genome.verifiedCatalogPrices[primaryService]
        ? `Verified rate: TT$${radar.genome.verifiedCatalogPrices[primaryService]}`
        : null;

    // Guarantee 3 actionable cards even for a brand-new tenant using evergreen genome angles as fallback
    const candidates: Array<Pick<BreakoutTrendVerdict, 'topicId' | 'topicLabel' | 'source' | 'zScore' | 'genomeSimilarity' | 'priorityScore'>> = [
      ...radar.acceptedOpportunities,
    ];
    const fallbackAngles = [
      {
        topicId: 'evergreen_top_service',
        topicLabel: `${primaryService} quick transformation`,
        source: 'LOCAL_CALENDAR' as const,
        zScore: 2.6,
        genomeSimilarity: 0.9,
        priorityScore: 2.34,
      },
      {
        topicId: 'evergreen_local_mistake',
        topicLabel: `Common ${radar.genome.industry} mistake in ${location}`,
        source: 'LOCAL_CALENDAR' as const,
        zScore: 2.55,
        genomeSimilarity: 0.85,
        priorityScore: 2.16,
      },
      {
        topicId: 'evergreen_price_transparency',
        topicLabel: `${primaryService} pricing & booking guide`,
        source: 'LOCAL_CALENDAR' as const,
        zScore: 2.5,
        genomeSimilarity: 0.88,
        priorityScore: 2.2,
      },
    ];
    for (const fb of fallbackAngles) {
      if (candidates.length >= 3) break;
      if (!candidates.some((c) => c.topicId === fb.topicId)) {
        candidates.push(fb);
      }
    }

    const prompts: DailyPhonePromptCard[] = [];
    const dateSeed = options?.seed ?? now.toISOString().slice(0, 10);

    for (let i = 0; i < 3; i++) {
      const opp = candidates[i];
      const selection = await this.bandit.selectNextCreativeArm(
        businessId,
        `${businessId}::${dateSeed}::slot_${i + 1}`,
        i === 2 ? 0.35 : 0.15, // Slot 3 leans more exploratory to keep discovery fresh
      );
      const arm = selection.selectedArm;
      const tpl = buildHookTemplate(
        arm.hookArchetype,
        opp.topicLabel,
        location,
        primaryService,
      );

      prompts.push({
        rank: (i + 1) as 1 | 2 | 3,
        promptId: `prompt_${dateSeed}_${i + 1}_${opp.topicId}`,
        topicLabel: opp.topicLabel,
        source: opp.source,
        zScore: opp.zScore,
        genomeSimilarity: opp.genomeSimilarity,
        priorityScore: opp.priorityScore,
        recommendedArm: {
          armKey: arm.armKey,
          hookArchetype: arm.hookArchetype,
          format: arm.format,
          ctaMechanism: arm.ctaMechanism,
          mode: selection.mode,
        },
        pillar: tpl.pillar,
        spokenHook3Sec: tpl.spokenHook3Sec,
        phoneShotDirection: tpl.shotDirection,
        triggerKeyword: tpl.triggerKeyword,
        durationTargetSec: arm.format === 'SHORT_VIDEO_9_16' ? 15 : 20,
        verifiedOfferNote: verifiedPrice,
      });
    }

    return {
      generatedAt: now.toISOString(),
      businessId,
      prompts,
    };
  }
}
