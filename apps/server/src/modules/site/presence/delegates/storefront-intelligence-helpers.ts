import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { AiUsagePort } from '../../../../core/ports/ai-usage.port';

export const PRESENCE_INSIGHTS_SCHEMA_VERSION = 1;


/**
 * Minimum number of qualifying records required before we surface an
 * insight. Every generator MUST consult `minSamples` and discard any
 * candidate that is below the bar so we never narrate fake/empty data.
 */
export const MIN_SAMPLES = {
  views: 10,
  conversions: 3,
  bookings: 3,
  orders: 3,
  inventoryUnits: 3,
  inquiries: 3,
  shareSources: 5,
};


export type InsightCategory = 'money' | 'time' | 'people' | 'services' | 'goods';

export type InsightSeverity = 'info' | 'warning' | 'success';


export interface PresenceInsight {
  /** Stable key, e.g. "money.top_revenue_product". Unique within a snapshot. */
  id: string;
  category: InsightCategory;
  title: string;
  detail: string;
  severity: InsightSeverity;
  actionable: boolean;
  /** Headline metric to render in the card, e.g. "TTD 4,320" or "23 mins". */
  metric?: { label: string; value: string };
  /** When `actionable`, what kind of revenue-action to enqueue. */
  actionType?: string;
  /** CTA shown on the insight card and copied onto the RevenueAction. */
  cta?: { label: string; href: string };
  /** Polymorphic source object so the operator can deep-link. */
  relatedType?: string;
  relatedId?: string;
  /** How many real records back this insight (audit + min-sample gate). */
  sampleSize: number;
}


export interface PresenceInsightCategoryBlock {
  summary: string;
  insights: PresenceInsight[];
}


export interface PresenceInsightSnapshotPayload {
  version: number;
  windowDays: number;
  generatedAt: string;
  /** Whole-snapshot AI-narrated headline + body. Falls back to a template. */
  narrative: {
    headline: string;
    body: string;
    source: 'ai' | 'template';
    modelUsed: string | null;
  };
  categories: Record<InsightCategory, PresenceInsightCategoryBlock>;
}


export interface RawAggregate {
  business: {
    id: string;
    currency: string;
    storeEnabled: boolean | null;
    whatsapp: string | null;
    slug: string | null;
  };
  windowDays: number;
  // Money
  totalRevenue: number;
  ordersCount: number;
  abandonedCheckouts: number;
  checkoutStarts: number;
  checkoutCompletes: number;
  // Per-product/service rollups
  productById: Map<string, ProductRow>;
  serviceById: Map<string, ServiceRow>;
  productOrderCounts: Map<string, number>;
  productRevenue: Map<string, number>;
  productViews: Map<string, number>;
  serviceBookingCounts: Map<string, number>;
  serviceViews: Map<string, number>;
  /** Per-service avg dwell on the service page in seconds and sample size. */
  serviceDwell: Map<string, { avgSeconds: number; samples: number }>;
  /** Per UTM source / medium / campaign click totals from PublicEvent. */
  partnerCampaigns: Map<string, { clicks: number; sourceLabel: string; mediumLabel: string }>;
  // People
  shareClicks: number;
  whatsappClicks: number;
  sourceCounts: Map<string, number>; // visit by source
  referrerCounts: Map<string, number>; // bookings/orders by referrer
  // Inquiries
  inquiriesText: string[];
  inquiriesWithoutBudget: number;
  totalInquiries: number;
  // Time
  selfServeBookings: number;
  selfServeOrders: number;
  adminMinutesSavedEstimate: number;
  // Goods
  inventoryRows: InventoryRow[];
}


export interface ProductRow {
  id: string;
  name: string;
  price: number;
  isActive: boolean | null;
}

export interface ServiceRow {
  id: string;
  name: string;
  price: number;
  duration: number;
  depositRequired: boolean | null;
  depositValue: number | null;
}

export interface InventoryRow {
  productId: string;
  productName: string;
  quantity: number;
  reserved: number;
  reorderAt: number | null;
  costPerUnit: number | null;
  currency: string;
}


// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function severityToPriority(s: InsightSeverity): number {
  switch (s) {
    case 'warning': return 2;
    case 'success': return 3;
    default: return 3;
  }
}


export function formatMoney(amount: number, currency: string): string {
  return `${currency} ${Math.round(amount).toLocaleString()}`;
}


export function topByValue(m: Map<string, number>): string | null {
  let best: { key: string; value: number } | null = null;
  for (const [k, v] of m.entries()) {
    if (v <= 0) continue;
    if (!best || v > best.value) best = { key: k, value: v };
  }
  return best?.key ?? null;
}


export function sumMap(m: Map<string, number>): number {
  let sum = 0;
  for (const v of m.values()) sum += v;
  return sum;
}


export function prettySource(s: string): string {
  const lower = s.toLowerCase();
  const map: Record<string, string> = {
    whatsapp: 'WhatsApp', wa: 'WhatsApp', instagram: 'Instagram', ig: 'Instagram',
    facebook: 'Facebook', fb: 'Facebook', google: 'Google', tiktok: 'TikTok',
    email: 'Email', direct: 'Direct', sms: 'SMS',
  };
  return map[lower] ?? s.charAt(0).toUpperCase() + s.slice(1);
}


export const STOP_WORDS = new Set([
  'the','and','for','with','your','from','that','this','have','want','need','just','please','about','some','will',
  'are','was','you','our','can','any','what','when','where','how','who','why','which','they','them','their',
  'has','had','but','not','all','his','her','its','out','one','two','get','got','also','more','than','then',
]);


export function topInquiryKeyword(texts: string[]): { term: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const t of texts) {
    const seen = new Set<string>();
    for (const word of t.toLowerCase().split(/[^a-z0-9]+/g)) {
      if (word.length < 4 || word.length > 24) continue;
      if (STOP_WORDS.has(word)) continue;
      if (seen.has(word)) continue;
      seen.add(word);
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  let best: { term: string; count: number } | null = null;
  for (const [term, count] of counts.entries()) {
    if (count < 3) continue;
    if (!best || count > best.count) best = { term, count };
  }
  return best;
}


export function safeJsonParse(s: string): unknown {
  try {
    const cleaned = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned);
  } catch (__nfErr) { __kfNfLogger.warn(`[storefront-intelligence.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
    return null;
  }
}


export function findInsight(
  snapshot: PresenceInsightSnapshotPayload,
  insightId: string,
): PresenceInsight | null {
  for (const block of Object.values(snapshot.categories)) {
    const m = block.insights.find((i) => i.id === insightId);
    if (m) return m;
  }
  return null;
}

export interface StorefrontIntelligenceHost {
  logger: Logger;
  prisma: PrismaService;
  aiUsage: AiUsagePort;
  db: PrismaService['client'];
  aggregate(businessId: string, windowDays: number): Promise<RawAggregate>;
  buildCategories(agg: RawAggregate): Record<InsightCategory, PresenceInsightCategoryBlock>;
  buildMoneyBlock(agg: RawAggregate): PresenceInsightCategoryBlock;
  buildTimeBlock(agg: RawAggregate): PresenceInsightCategoryBlock;
  buildPeopleBlock(agg: RawAggregate): PresenceInsightCategoryBlock;
  buildServicesBlock(agg: RawAggregate): PresenceInsightCategoryBlock;
  buildGoodsBlock(agg: RawAggregate): PresenceInsightCategoryBlock;
  generateNarrative(businessId: string, agg: RawAggregate, categories: Record<InsightCategory, PresenceInsightCategoryBlock>): Promise<PresenceInsightSnapshotPayload['narrative']>;
  buildTemplateNarrative(agg: RawAggregate, categories: Record<InsightCategory, PresenceInsightCategoryBlock>): PresenceInsightSnapshotPayload['narrative'];
  enqueueInsight(businessId: string, insight: PresenceInsight): Promise<string | null>;
}
