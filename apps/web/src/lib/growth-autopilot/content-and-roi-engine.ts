/**
 * Wave C Computational Growth Engine (PKT-02 Content Autopilot + PKT-03 Paid Ads & Pixel ROI).
 *
 * Pure deterministic TypeScript (LC-D40a $0 core, D-388 zero hardcoded tenants,
 * D-384 explicit human approval gate, exact integer-cent financial arithmetic).
 */

import {
  getBusinessModeProfile,
  normalizeWebsiteUrl,
  slugifyBusinessName,
  type BusinessModeId,
  type WebsiteStrategy,
} from "@/lib/key-void/launch-studio-engine";
import type { CampaignCadenceId, TrackingPixelsState } from "@/lib/brand-setup/brand-setup-engine";

export type AutopilotChannel =
  | "Instagram & Facebook"
  | "TikTok & Reels"
  | "WhatsApp Broadcast"
  | "LinkedIn & Email";

export type AutopilotPostStatus = "draft" | "approved" | "queued" | "skipped";

export interface AutopilotScheduledPost {
  id: string;
  week: 1 | 2 | 3 | 4;
  dayIndex: number;
  dayLabel: string;
  scheduledForIso: string;
  channel: AutopilotChannel;
  pillar: string;
  hook: string;
  caption: string;
  mediaUrl: string | null;
  status: AutopilotPostStatus;
  charLimit: number;
  withinLimit: boolean;
}

const CHANNEL_CHAR_LIMITS: Record<AutopilotChannel, number> = {
  "Instagram & Facebook": 2200,
  "TikTok & Reels": 2200,
  "WhatsApp Broadcast": 1024,
  "LinkedIn & Email": 3000,
};

const CADENCE_DAY_OFFSETS: Record<CampaignCadenceId, readonly number[]> = {
  "3x_week": [0, 2, 4], // Mon, Wed, Fri -> 12 posts in 4 weeks
  "5x_week": [0, 1, 2, 3, 4], // Mon..Fri -> 20 posts in 4 weeks
  daily: [0, 1, 2, 3, 4, 5, 6], // Mon..Sun -> 28-30 posts in 4 weeks (add 2 bonus in wk4 = 30)
};

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

const CONTENT_PILLARS = [
  "Launch & Positioning",
  "Behind-the-Scenes Proof",
  "Direct Booking / Offer",
  "Client Trust & FAQ",
  "Retention & VIP Referral",
] as const;

const CHANNELS_ROTATION: readonly AutopilotChannel[] = [
  "Instagram & Facebook",
  "TikTok & Reels",
  "WhatsApp Broadcast",
  "LinkedIn & Email",
];

/**
 * Deterministically generates a 30-day multi-channel content calendar.
 * Every post starts as `draft` (D-384 fail-closed: nothing queues until owner approves).
 */
export function generate30DayContentSchedule(input: {
  businessName: string;
  mode: BusinessModeId;
  tagline?: string;
  slug?: string;
  websiteStrategy?: WebsiteStrategy;
  existingWebsiteUrl?: string;
  targetAudience?: string;
  cadence: CampaignCadenceId;
  origin?: string;
  startDateIso?: string;
}): AutopilotScheduledPost[] {
  const name = input.businessName.trim() || "Your Business";
  const profile = getBusinessModeProfile(input.mode);
  const tagline = input.tagline?.trim() || profile.tagline;
  const audience = input.targetAudience?.trim() || "busy clients who want fast, reliable service";
  const slug = slugifyBusinessName(input.slug || name);
  const origin = (input.origin || "https://keyflowos.com").replace(/\/$/, "");
  const liveUrl =
    input.websiteStrategy === "plugin" && input.existingWebsiteUrl?.trim()
      ? normalizeWebsiteUrl(input.existingWebsiteUrl)
      : `${origin}/book/${slug}`;

  const baseMs = input.startDateIso ? Date.parse(input.startDateIso) : Date.now();
  const safeBaseMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  const dayOffsets = CADENCE_DAY_OFFSETS[input.cadence];
  const offerings = profile.defaultOfferings;

  const schedule: AutopilotScheduledPost[] = [];
  let seq = 0;

  for (let weekIdx = 0; weekIdx < 4; weekIdx++) {
    const weekNum = (weekIdx + 1) as 1 | 2 | 3 | 4;
    for (const offset of dayOffsets) {
      const totalDayOffset = weekIdx * 7 + offset;
      schedule.push(
        buildSinglePost({
          seq: seq++,
          weekNum,
          totalDayOffset,
          dayLabel: DAY_NAMES[offset % 7],
          baseMs: safeBaseMs,
          name,
          tagline,
          audience,
          liveUrl,
          primaryCta: profile.primaryCta,
          modeLabel: profile.label,
          offering: offerings[seq % offerings.length] ?? offerings[0],
        }),
      );
    }
  }

  // Daily cadence spans full 30 calendar days (28 + days 29 & 30)
  if (input.cadence === "daily") {
    for (const extraOffset of [28, 29]) {
      schedule.push(
        buildSinglePost({
          seq: seq++,
          weekNum: 4,
          totalDayOffset: extraOffset,
          dayLabel: DAY_NAMES[extraOffset % 7],
          baseMs: safeBaseMs,
          name,
          tagline,
          audience,
          liveUrl,
          primaryCta: profile.primaryCta,
          modeLabel: profile.label,
          offering: offerings[seq % offerings.length] ?? offerings[0],
        }),
      );
    }
  }

  return schedule;
}

function buildSinglePost(args: {
  seq: number;
  weekNum: 1 | 2 | 3 | 4;
  totalDayOffset: number;
  dayLabel: string;
  baseMs: number;
  name: string;
  tagline: string;
  audience: string;
  liveUrl: string;
  primaryCta: string;
  modeLabel: string;
  offering: string;
}): AutopilotScheduledPost {
  const pillar = CONTENT_PILLARS[args.seq % CONTENT_PILLARS.length];
  const channel = CHANNELS_ROTATION[args.seq % CHANNELS_ROTATION.length];
  const charLimit = CHANNEL_CHAR_LIMITS[channel];
  const scheduledMs = args.baseMs + (args.totalDayOffset + 1) * 24 * 60 * 60 * 1000;

  let hook = "";
  let caption = "";

  switch (pillar) {
    case "Launch & Positioning":
      hook = `Meet ${args.name} — built for ${args.audience}.`;
      caption = `${args.tagline}\n\nExplore ${args.offering} and ${args.primaryCta.toLowerCase()} online in under 60 seconds: ${args.liveUrl}`;
      break;
    case "Behind-the-Scenes Proof":
      hook = `Inside ${args.name}: how we deliver ${args.offering} without the usual friction.`;
      caption = `Step 1: Pick your option online. Step 2: Instant confirmation. Step 3: Done right the first time.\n\nSee live availability at ${args.liveUrl}`;
      break;
    case "Direct Booking / Offer":
      hook = `Priority slots open this week for ${args.offering} at ${args.name}.`;
      caption = `Need ${args.modeLabel.toLowerCase()} sorted fast? Reserve ${args.offering} directly from your phone right now → ${args.liveUrl}`;
      break;
    case "Client Trust & FAQ":
      hook = `Top question we hear about ${args.offering} — answered clearly.`;
      caption = `Transparent pricing, instant confirmation, and direct WhatsApp updates from ${args.name}. Check options & ${args.primaryCta.toLowerCase()}: ${args.liveUrl}`;
      break;
    default:
      hook = `Already worked with ${args.name}? Share this with a friend who needs ${args.offering}.`;
      caption = `Returning clients get priority booking windows all month. Tap to lock your next slot: ${args.liveUrl}`;
      break;
  }

  const fullLength = `${hook}\n\n${caption}`.length;
  return {
    id: `ap-w${args.weekNum}-d${args.totalDayOffset + 1}-${args.seq + 1}`,
    week: args.weekNum,
    dayIndex: args.totalDayOffset + 1,
    dayLabel: args.dayLabel,
    scheduledForIso: new Date(scheduledMs).toISOString(),
    channel,
    pillar,
    hook,
    caption,
    mediaUrl: null,
    status: "draft",
    charLimit,
    withinLimit: fullLength <= charLimit,
  };
}

/**
 * D-384 Fail-Closed Gate: returns ONLY explicitly owner-approved posts ready to queue.
 */
export function selectApprovedPostsForQueue(
  posts: readonly AutopilotScheduledPost[],
): AutopilotScheduledPost[] {
  return posts.filter((p) => p.status === "approved" && p.withinLimit);
}

export interface ChannelSpendInput {
  metaUsd: number;
  googleUsd: number;
  tiktokUsd: number;
}

export interface AdRoiFunnelInput {
  spend: ChannelSpendInput;
  impressions: number;
  clicks: number;
  leads: number;
  paidOrders: number;
  paidRevenueUsd: number;
}

export interface ChannelAttributionShare {
  channel: "Meta (FB + IG)" | "Google Search & PMax" | "TikTok" | "Organic & WhatsApp";
  spendCents: number;
  attributedRevenueCents: number;
  attributionSharePct: number;
  roas: number;
}

export interface AdRoiFunnelResult {
  totalSpendCents: number;
  paidRevenueCents: number;
  netProfitCents: number;
  ctrPercent: number;
  cpcCents: number;
  cplCents: number;
  cacCents: number;
  leadToSalePercent: number;
  roas: number;
  channelAttribution: ChannelAttributionShare[];
}

function toCents(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 100);
}

/**
 * Exact integer-cent Paid Ads & Shapley-weighted multi-channel ROI calculator.
 * Zero float drift on money totals; zero NaN/Infinity on empty inputs.
 */
export function computeAdRoiFunnel(input: AdRoiFunnelInput): AdRoiFunnelResult {
  const metaCents = toCents(input.spend.metaUsd);
  const googleCents = toCents(input.spend.googleUsd);
  const tiktokCents = toCents(input.spend.tiktokUsd);
  const totalSpendCents = metaCents + googleCents + tiktokCents;
  const paidRevenueCents = toCents(input.paidRevenueUsd);
  const netProfitCents = paidRevenueCents - totalSpendCents;

  const impressions = Math.max(0, Math.floor(Number(input.impressions) || 0));
  const clicks = Math.max(0, Math.floor(Number(input.clicks) || 0));
  const leads = Math.max(0, Math.floor(Number(input.leads) || 0));
  const paidOrders = Math.max(0, Math.floor(Number(input.paidOrders) || 0));

  const ctrPercent = impressions > 0 ? Math.round((clicks / impressions) * 10000) / 100 : 0;
  const cpcCents = clicks > 0 ? Math.round(totalSpendCents / clicks) : 0;
  const cplCents = leads > 0 ? Math.round(totalSpendCents / leads) : 0;
  const cacCents = paidOrders > 0 ? Math.round(totalSpendCents / paidOrders) : 0;
  const leadToSalePercent = leads > 0 ? Math.round((paidOrders / leads) * 1000) / 10 : 0;
  const roas = totalSpendCents > 0 ? Math.round((paidRevenueCents / totalSpendCents) * 100) / 100 : 0;

  // Cooperative Shapley-style marginal credit allocation (organic baseline 20% when paid active, 100% when $0 paid)
  const organicShare = totalSpendCents > 0 ? 0.2 : 1.0;
  const paidPoolShare = 1 - organicShare;

  const rawWeights: Array<{ channel: ChannelAttributionShare["channel"]; spendCents: number; weight: number }> = [
    {
      channel: "Meta (FB + IG)",
      spendCents: metaCents,
      weight: totalSpendCents > 0 ? paidPoolShare * (metaCents / totalSpendCents) : 0,
    },
    {
      channel: "Google Search & PMax",
      spendCents: googleCents,
      weight: totalSpendCents > 0 ? paidPoolShare * (googleCents / totalSpendCents) : 0,
    },
    {
      channel: "TikTok",
      spendCents: tiktokCents,
      weight: totalSpendCents > 0 ? paidPoolShare * (tiktokCents / totalSpendCents) : 0,
    },
    {
      channel: "Organic & WhatsApp",
      spendCents: 0,
      weight: organicShare,
    },
  ];

  // Exact cent conservation across attributed shares (remainder goes to largest weight channel)
  let allocatedCents = 0;
  const channelAttribution: ChannelAttributionShare[] = rawWeights.map((row) => {
    const revCents = Math.floor(paidRevenueCents * row.weight);
    allocatedCents += revCents;
    return {
      channel: row.channel,
      spendCents: row.spendCents,
      attributedRevenueCents: revCents,
      attributionSharePct: Math.round(row.weight * 1000) / 10,
      roas: row.spendCents > 0 ? Math.round((revCents / row.spendCents) * 100) / 100 : 0,
    };
  });

  const remainder = paidRevenueCents - allocatedCents;
  if (remainder > 0 && channelAttribution.length > 0) {
    const topIdx = channelAttribution.reduce(
      (best, cur, i, arr) => (cur.attributionSharePct > arr[best].attributionSharePct ? i : best),
      0,
    );
    channelAttribution[topIdx].attributedRevenueCents += remainder;
  }

  return {
    totalSpendCents,
    paidRevenueCents,
    netProfitCents,
    ctrPercent,
    cpcCents,
    cplCents,
    cacCents,
    leadToSalePercent,
    roas,
    channelAttribution,
  };
}

export interface ServerConversionEnvelope {
  eventId: string;
  eventName: "Lead" | "Schedule" | "Purchase";
  eventTimeUnix: number;
  valueUsd: number;
  currency: string;
  destinations: {
    metaCapi: { configured: boolean; pixelId: string | null; payload: Record<string, unknown> };
    ga4Mp: { configured: boolean; measurementId: string | null; payload: Record<string, unknown> };
    tiktokEvents: { configured: boolean; pixelId: string | null; payload: Record<string, unknown> };
  };
}

/**
 * Builds deduplicated (`event_id`) server-side conversion payloads for Meta CAPI,
 * Google GA4 Measurement Protocol, and TikTok Events API.
 */
export function buildServerConversionEnvelope(input: {
  eventName: "Lead" | "Schedule" | "Purchase";
  recordId: string;
  valueUsd: number;
  currency?: string;
  sourceUrl: string;
  pixels: TrackingPixelsState;
  nowUnix?: number;
}): ServerConversionEnvelope {
  const eventTimeUnix = input.nowUnix ?? Math.floor(Date.now() / 1000);
  const currency = (input.currency || "USD").toUpperCase();
  const value = Math.max(0, Math.round((Number(input.valueUsd) || 0) * 100) / 100);
  const eventId = `kf_${input.eventName.toLowerCase()}_${input.recordId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32)}`;

  const metaId = input.pixels.metaPixelId.trim() || null;
  const ga4Id = input.pixels.ga4MeasurementId.trim() || null;
  const tiktokId = input.pixels.tiktokPixelId.trim() || null;

  return {
    eventId,
    eventName: input.eventName,
    eventTimeUnix,
    valueUsd: value,
    currency,
    destinations: {
      metaCapi: {
        configured: Boolean(metaId),
        pixelId: metaId,
        payload: {
          data: [
            {
              event_name: input.eventName,
              event_time: eventTimeUnix,
              event_id: eventId,
              action_source: "website",
              event_source_url: input.sourceUrl,
              custom_data: { currency, value },
            },
          ],
        },
      },
      ga4Mp: {
        configured: Boolean(ga4Id),
        measurementId: ga4Id,
        payload: {
          events: [
            {
              name: input.eventName === "Purchase" ? "purchase" : input.eventName === "Schedule" ? "generate_lead" : "generate_lead",
              params: { transaction_id: eventId, currency, value },
            },
          ],
        },
      },
      tiktokEvents: {
        configured: Boolean(tiktokId),
        pixelId: tiktokId,
        payload: {
          event_source: "web",
          event_source_id: tiktokId ?? "<TIKTOK_PIXEL_ID>",
          data: [
            {
              event: input.eventName === "Purchase" ? "CompletePayment" : "SubmitForm",
              event_id: eventId,
              event_time: eventTimeUnix,
              properties: { currency, value },
            },
          ],
        },
      },
    },
  };
}

export function formatCentsUsd(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${neg ? "-" : ""}$${dollars.toLocaleString("en-US")}.${rem}`;
}
