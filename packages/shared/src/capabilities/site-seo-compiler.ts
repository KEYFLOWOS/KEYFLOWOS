/**
 * Deterministic Website, SEO, Schema.org JSON-LD & Growth Presence Readiness Compiler
 *
 * LC-D40a & D-388: Pure deterministic search-intent classification, meta pixel-width linting,
 * global SEO brief synthesis, Schema.org JSON-LD generation, and 100-point Growth & Presence
 * Readiness scoring — zero LLM tokens, zero hardcoded country/currency assumptions.
 */

import { computeContrastRatio } from './brand-logo-synthesizer';

export type SearchIntent = 'informational' | 'navigational' | 'commercial' | 'transactional';

const TRANSACTIONAL_RE = /\b(buy|book|booking|appointment|order|price|pricing|cost|quote|hire|shop|store|near me|reserve|schedule|subscribe|get started|demo)\b/i;
const COMMERCIAL_RE = /\b(best|top|compare|comparison|vs|versus|review|reviews|alternative|alternatives|agency|provider|software|service|services)\b/i;
const NAVIGATIONAL_RE = /\b(login|sign in|portal|dashboard|contact|support|hours|location|address|official|website)\b/i;

export function classifySearchIntent(keyword: string): SearchIntent {
  const kw = (keyword || '').trim();
  if (TRANSACTIONAL_RE.test(kw)) return 'transactional';
  if (COMMERCIAL_RE.test(kw)) return 'commercial';
  if (NAVIGATIONAL_RE.test(kw)) return 'navigational';
  return 'informational';
}

export interface SeoMetaLintResult {
  titleLength: number;
  estimatedTitlePx: number;
  descriptionLength: number;
  estimatedDescriptionPx: number;
  score: number;
  issues: string[];
}

/**
 * Estimates Google SERP pixel width (~9.5px/char avg for title, ~6.1px/char for description)
 * and lints title (<= 60 chars / 580px) & description (120–160 chars / 920px).
 */
export function lintSeoMeta(metaTitle: string, metaDescription: string): SeoMetaLintResult {
  const t = (metaTitle || '').trim();
  const d = (metaDescription || '').trim();
  const issues: string[] = [];
  let score = 100;

  const estimatedTitlePx = Math.round(t.length * 9.5);
  const estimatedDescriptionPx = Math.round(d.length * 6.1);

  if (t.length === 0) {
    score -= 35;
    issues.push('Missing meta title.');
  } else if (t.length < 25) {
    score -= 15;
    issues.push(`Meta title is short (${t.length} chars; aim for 35–60).`);
  } else if (t.length > 60 || estimatedTitlePx > 580) {
    score -= 15;
    issues.push(`Meta title may truncate in SERPs (${t.length} chars / ~${estimatedTitlePx}px; keep <= 60 chars).`);
  }

  if (d.length === 0) {
    score -= 35;
    issues.push('Missing meta description.');
  } else if (d.length < 90) {
    score -= 15;
    issues.push(`Meta description is thin (${d.length} chars; aim for 120–160).`);
  } else if (d.length > 160 || estimatedDescriptionPx > 980) {
    score -= 12;
    issues.push(`Meta description may truncate (${d.length} chars; keep <= 160 chars).`);
  }

  return {
    titleLength: t.length,
    estimatedTitlePx,
    descriptionLength: d.length,
    estimatedDescriptionPx,
    score: Math.max(0, score),
    issues,
  };
}

export interface DeterministicSeoBriefInput {
  targetKeyword: string;
  businessName?: string | null;
  industry?: string | null;
  country?: string | null;
  targetPath?: string;
  contentType?: string;
  relatedKeywords?: string[];
  notes?: string;
}

export interface DeterministicSeoBrief {
  computedDeterministically: true;
  title: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: SearchIntent;
  recommendedWordCount: number;
  outline: Array<{ heading: string; level: 'h2' | 'h3'; talkingPoints: string[] }>;
  metaTitle: string;
  metaDescription: string;
  metaLint: SeoMetaLintResult;
  callToAction: string;
  competitorAngle: string;
  internalLinkSuggestions: string[];
}

export function compileSeoBriefDeterministic(input: DeterministicSeoBriefInput): DeterministicSeoBrief {
  const kw = input.targetKeyword.trim();
  const biz = (input.businessName || 'Your Business').trim();
  const industry = (input.industry || 'business services').trim();
  const intent = classifySearchIntent(kw);
  const kwTokens = new Set(kw.toLowerCase().split(/\s+/).filter((t) => t.length > 2));

  // Deterministic secondary keyword selection ranked by lexical overlap + novelty
  const secondaryKeywords = Array.from(
    new Set(
      (input.relatedKeywords || [])
        .map((k) => k.trim())
        .filter((k) => k && k.toLowerCase() !== kw.toLowerCase())
        .sort((a, b) => {
          const aOverlap = a.toLowerCase().split(/\s+/).filter((w) => kwTokens.has(w)).length;
          const bOverlap = b.toLowerCase().split(/\s+/).filter((w) => kwTokens.has(w)).length;
          return bOverlap - aOverlap;
        }),
    ),
  ).slice(0, 6);

  const recommendedWordCount =
    intent === 'informational' ? 1400 : intent === 'commercial' ? 1100 : intent === 'transactional' ? 750 : 500;

  const titleBase =
    intent === 'transactional'
      ? `${kw} — Book or Order Online | ${biz}`
      : intent === 'commercial'
        ? `${kw}: Transparent Guide & Options | ${biz}`
        : `${kw}: Complete Practical Guide | ${biz}`;
  const metaTitle = titleBase.length <= 60 ? titleBase : `${kw} | ${biz}`.slice(0, 60);

  const locSuffix = input.country ? ` serving ${input.country}` : '';
  const rawDesc =
    intent === 'transactional'
      ? `Explore ${kw} with ${biz}${locSuffix}. View transparent pricing, real-time availability, and book or order online in minutes.`
      : `Learn everything about ${kw} from ${biz} (${industry}). Actionable steps, clear pricing guidance, and direct online booking.`;
  const metaDescription = rawDesc.slice(0, 158);

  const outline: Array<{ heading: string; level: 'h2' | 'h3'; talkingPoints: string[] }> = [
    {
      heading: `What to Know About ${kw}`,
      level: 'h2',
      talkingPoints: [
        `Direct answer matching ${intent} search intent in the opening 60 words`,
        `Key outcomes ${biz} delivers in ${industry}`,
      ],
    },
    {
      heading: intent === 'transactional' ? `Options, Pricing & How It Works` : `Step-by-Step Breakdown`,
      level: 'h2',
      talkingPoints: [
        'Clear deliverables, timeline, and transparent expectations',
        ...(secondaryKeywords.slice(0, 2).map((s) => `Address related topic: ${s}`)),
      ],
    },
    {
      heading: `Why Clients Choose ${biz}`,
      level: 'h2',
      talkingPoints: [
        'Verified customer outcomes, testimonials, and service guarantees',
        input.notes ? `Include founder note: ${input.notes.slice(0, 120)}` : 'Link directly to featured services or catalog items',
      ],
    },
    {
      heading: `Frequently Asked Questions`,
      level: 'h2',
      talkingPoints: [
        `How fast can I get started with ${kw}?`,
        'What is included and how does online booking / payment work?',
      ],
    },
  ];

  const internalLinkSuggestions = [
    input.targetPath || '/',
    '/book',
    '/contact',
  ].filter((v, i, arr) => Boolean(v) && arr.indexOf(v) === i);

  return {
    computedDeterministically: true,
    title: titleBase,
    primaryKeyword: kw,
    secondaryKeywords,
    searchIntent: intent,
    recommendedWordCount,
    outline,
    metaTitle,
    metaDescription,
    metaLint: lintSeoMeta(metaTitle, metaDescription),
    callToAction: intent === 'transactional' ? `Book ${kw} online with ${biz}` : `Get started with ${biz} today`,
    competitorAngle: `Combine direct online booking/checkout with concise, transparent answers for "${kw}".`,
    internalLinkSuggestions,
  };
}

export interface OrganizationJsonLdInput {
  name: string;
  url: string;
  logoUrl?: string | null;
  description?: string | null;
  email?: string | null;
  phone?: string | null;
  sameAs?: string[];
}

/**
 * Generates valid Schema.org Organization JSON-LD deterministically (0 AI tokens).
 */
export function buildOrganizationJsonLd(input: OrganizationJsonLdInput): Record<string, unknown> {
  const sameAs = (input.sameAs || []).filter((u) => /^https?:\/\//i.test(u));
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: input.name,
    url: input.url,
    ...(input.logoUrl && /^https?:\/\//i.test(input.logoUrl) ? { logo: input.logoUrl } : {}),
    ...(input.description ? { description: input.description } : {}),
    ...(input.email ? { email: input.email } : {}),
    ...(input.phone ? { telephone: input.phone } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

// ---------------------------------------------------------------------------
// 100-Point Deterministic Growth & Presence Readiness Audit
// ---------------------------------------------------------------------------

export interface GrowthPresenceAuditInput {
  businessName: string;
  slug?: string | null;
  storeEnabled: boolean;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor?: string | null;
  tagline?: string | null;
  description?: string | null;
  customDomain?: string | null;
  customDomainVerified?: boolean;
  metaTitle?: string | null;
  metaDescription?: string | null;
  hasTrackingPixel?: boolean;
  serviceOrProductCount: number;
  connectedSocialOAuthCount: number;
  profileSocialLinksCount: number;
  activeLeadFormCount: number;
  gmailConnected: boolean;
  emailDns?: {
    domain: string;
    hasSpf: boolean;
    hasDmarc: boolean;
    hasMx: boolean;
  } | null;
}

export interface GrowthPresenceCheckItem {
  id: string;
  pillar: 'brand' | 'website' | 'social' | 'marketing';
  label: string;
  passed: boolean;
  points: number;
  maxPoints: number;
  fixAction?: string;
}

export interface GrowthPresenceAuditResult {
  computedDeterministically: true;
  score: number;
  maxScore: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  pillars: Record<'brand' | 'website' | 'social' | 'marketing', { score: number; maxScore: number }>;
  contrastRatioOnWhite: number | null;
  checks: GrowthPresenceCheckItem[];
  nextBestActions: string[];
}

export function computeGrowthPresenceAudit(input: GrowthPresenceAuditInput): GrowthPresenceAuditResult {
  const contrastOnWhite = input.primaryColor ? computeContrastRatio(input.primaryColor, '#FFFFFF') : null;
  const contrastOnDark = input.primaryColor ? computeContrastRatio(input.primaryColor, '#0C0A09') : null;
  const wcagAccessible =
    (contrastOnWhite !== null && contrastOnWhite >= 4.5) || (contrastOnDark !== null && contrastOnDark >= 4.5);

  const checks: GrowthPresenceCheckItem[] = [
    // Brand pillar (25 pts)
    {
      id: 'brand_logo',
      pillar: 'brand',
      label: 'Brand logo configured',
      passed: Boolean(input.logoUrl),
      points: input.logoUrl ? 10 : 0,
      maxPoints: 10,
      fixAction: 'Run brand_generate_logo or upload your logo in Brand Kit.',
    },
    {
      id: 'brand_favicon',
      pillar: 'brand',
      label: 'Website favicon configured',
      passed: Boolean(input.faviconUrl || input.logoUrl),
      points: input.faviconUrl || input.logoUrl ? 5 : 0,
      maxPoints: 5,
      fixAction: 'Generate a deterministic favicon via brand_generate_logo.',
    },
    {
      id: 'brand_wcag_contrast',
      pillar: 'brand',
      label: 'Brand color passes WCAG AA (>= 4.5:1) on light or dark surface',
      passed: wcagAccessible,
      points: wcagAccessible ? 5 : 0,
      maxPoints: 5,
      fixAction: 'Adjust primaryColor via brand_setup_kit to meet WCAG AA contrast.',
    },
    {
      id: 'brand_copy',
      pillar: 'brand',
      label: 'Tagline & business description present',
      passed: Boolean(input.tagline || input.description),
      points: input.tagline || input.description ? 5 : 0,
      maxPoints: 5,
      fixAction: 'Set tagline and description via brand_setup_kit.',
    },
    // Website pillar (35 pts)
    {
      id: 'site_published',
      pillar: 'website',
      label: 'Public website published with clean slug',
      passed: Boolean(input.slug && input.storeEnabled),
      points: input.slug && input.storeEnabled ? 12 : 0,
      maxPoints: 12,
      fixAction: 'Publish your website via site_configure_and_publish.',
    },
    {
      id: 'site_offerings',
      pillar: 'website',
      label: 'At least one bookable service or product listed',
      passed: input.serviceOrProductCount > 0,
      points: input.serviceOrProductCount > 0 ? 8 : 0,
      maxPoints: 8,
      fixAction: 'Add a service via site_create_bookable_service or add a product in Store.',
    },
    {
      id: 'site_custom_domain',
      pillar: 'website',
      label: 'Custom domain verified with Auto-SSL',
      passed: Boolean(input.customDomain && input.customDomainVerified),
      points: input.customDomain && input.customDomainVerified ? 8 : input.customDomain ? 3 : 0,
      maxPoints: 8,
      fixAction: 'Connect and verify your custom domain via domain_connect_and_verify.',
    },
    {
      id: 'site_seo_meta',
      pillar: 'website',
      label: 'SEO meta title & description configured',
      passed: Boolean(input.metaTitle && input.metaDescription),
      points: input.metaTitle && input.metaDescription ? 7 : input.metaTitle || input.metaDescription ? 3 : 0,
      maxPoints: 7,
      fixAction: 'Set metaTitle and metaDescription via site_configure_and_publish.',
    },
    // Social pillar (20 pts)
    {
      id: 'social_profile_links',
      pillar: 'social',
      label: 'Public social profile links saved on website',
      passed: input.profileSocialLinksCount > 0,
      points: input.profileSocialLinksCount > 0 ? 8 : 0,
      maxPoints: 8,
      fixAction: 'Sync your social handles via social_sync_handles.',
    },
    {
      id: 'social_oauth_connected',
      pillar: 'social',
      label: 'At least one social OAuth channel connected for publishing',
      passed: input.connectedSocialOAuthCount > 0,
      points: input.connectedSocialOAuthCount > 0 ? 12 : 0,
      maxPoints: 12,
      fixAction: 'Use social_get_connect_links and connect Facebook, Instagram, LinkedIn, X, or TikTok.',
    },
    // Marketing pillar (20 pts)
    {
      id: 'marketing_lead_form',
      pillar: 'marketing',
      label: 'Active embeddable lead capture form configured',
      passed: input.activeLeadFormCount > 0,
      points: input.activeLeadFormCount > 0 ? 7 : 0,
      maxPoints: 7,
      fixAction: 'Create an embeddable form via lead_form_create_and_embed.',
    },
    {
      id: 'marketing_email_sender',
      pillar: 'marketing',
      label: 'Email sender (Gmail) connected for real campaign delivery',
      passed: input.gmailConnected,
      points: input.gmailConnected ? 7 : 0,
      maxPoints: 7,
      fixAction: 'Connect Gmail in Settings to send real email campaigns.',
    },
    {
      id: 'marketing_pixels_or_dns',
      pillar: 'marketing',
      label: 'Tracking pixel (Meta/GA4/TikTok) or domain SPF/DMARC verified',
      passed: Boolean(input.hasTrackingPixel || (input.emailDns?.hasSpf && input.emailDns?.hasDmarc)),
      points: input.hasTrackingPixel || (input.emailDns?.hasSpf && input.emailDns?.hasDmarc) ? 6 : 0,
      maxPoints: 6,
      fixAction: 'Add Meta Pixel / GA4 via brand_setup_kit and verify SPF/DMARC on your custom domain.',
    },
  ];

  const pillars: Record<'brand' | 'website' | 'social' | 'marketing', { score: number; maxScore: number }> = {
    brand: { score: 0, maxScore: 0 },
    website: { score: 0, maxScore: 0 },
    social: { score: 0, maxScore: 0 },
    marketing: { score: 0, maxScore: 0 },
  };

  let score = 0;
  let maxScore = 0;
  for (const c of checks) {
    score += c.points;
    maxScore += c.maxPoints;
    pillars[c.pillar].score += c.points;
    pillars[c.pillar].maxScore += c.maxPoints;
  }

  const pct = maxScore > 0 ? (score / maxScore) * 100 : 0;
  const grade: 'A' | 'B' | 'C' | 'D' | 'F' =
    pct >= 90 ? 'A' : pct >= 80 ? 'B' : pct >= 70 ? 'C' : pct >= 55 ? 'D' : 'F';

  const nextBestActions = checks
    .filter((c) => !c.passed && c.fixAction)
    .sort((a, b) => (b.maxPoints - b.points) - (a.maxPoints - a.points))
    .slice(0, 5)
    .map((c) => `[+${c.maxPoints - c.points} pts] ${c.fixAction}`);

  return {
    computedDeterministically: true,
    score,
    maxScore,
    grade,
    pillars,
    contrastRatioOnWhite: contrastOnWhite ? Number(contrastOnWhite.toFixed(2)) : null,
    checks,
    nextBestActions,
  };
}
