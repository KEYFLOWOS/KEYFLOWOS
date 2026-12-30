/**
 * Deterministic Brand, Logo, Social Media, Google Workspace, Website/SEO,
 * and Ongoing Campaigns & Ads Setup Engine (D-388 compliant, LC-D40a $0 core).
 *
 * Pure browser-safe TypeScript — zero hardcoded tenant names, zero unapproved deps,
 * strict XML escaping for all synthesized SVG logos and favicons.
 */

import {
  BRAND_PALETTE_PRESETS,
  BUSINESS_MODE_PROFILES,
  getBusinessModeProfile,
  normalizeWebsiteUrl,
  slugifyBusinessName,
  type BrandPalettePreset,
  type BusinessModeId,
  type WebsiteStrategy,
} from "@/lib/key-void/launch-studio-engine";

export type LogoStyleId = "monogram" | "geometric" | "emblem" | "wordmark";
export type LogoShapeId = "squircle" | "circle" | "hexagon" | "shield";
export type LogoFontId = "modern" | "editorial" | "mono" | "bold";
export type BrandVoiceId = "bold-modern" | "warm-human" | "sovereign-luxury" | "crisp-technical";
export type CampaignCadenceId = "3x_week" | "5x_week" | "daily";

export interface LogoConfig {
  mode: "create" | "upload";
  style: LogoStyleId;
  shape: LogoShapeId;
  font: LogoFontId;
  monogramOverride: string;
  uploadedUrl: string;
}

export interface SocialHandlesState {
  instagram: string;
  facebook: string;
  tiktok: string;
  whatsapp: string;
  linkedin: string;
  twitter: string;
  youtube: string;
}

export interface TrackingPixelsState {
  metaPixelId: string;
  ga4MeasurementId: string;
  googleAdsId: string;
  tiktokPixelId: string;
}

export interface BrandSetupDraft {
  businessName: string;
  mode: BusinessModeId;
  industry: string;
  tagline: string;
  headline: string;
  description: string;
  voice: BrandVoiceId;
  primaryColor: string;
  secondaryColor: string;
  fontPairingId: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  slug: string;
  websiteStrategy: WebsiteStrategy;
  existingWebsiteUrl: string;
  storeEnabled: boolean;
  logo: LogoConfig;
  socials: SocialHandlesState;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  pixels: TrackingPixelsState;
  campaignCadence: CampaignCadenceId;
  monthlyAdBudget: number;
  targetAudience: string;
}

export interface FontPairingPreset {
  id: string;
  label: string;
  headingFont: string;
  bodyFont: string;
  vibe: string;
}

export const FONT_PAIRING_PRESETS: readonly FontPairingPreset[] = [
  { id: "obsidian-sans", label: "Sovereign Sans", headingFont: "Plus Jakarta Sans", bodyFont: "Inter", vibe: "Clean, high-trust & modern" },
  { id: "editorial-serif", label: "Editorial Luxury", headingFont: "Playfair Display", bodyFont: "DM Sans", vibe: "Boutique, refined & timeless" },
  { id: "tech-mono", label: "Precision Studio", headingFont: "Space Grotesk", bodyFont: "JetBrains Mono", vibe: "Technical, sharp & architectural" },
  { id: "warm-craft", label: "Warm Craft", headingFont: "Outfit", bodyFont: "Nunito Sans", vibe: "Approachable, local & vibrant" },
];

export const BRAND_VOICE_OPTIONS: readonly { id: BrandVoiceId; label: string; sample: string }[] = [
  { id: "bold-modern", label: "Bold & Modern", sample: "Direct, confident, outcome-focused copy that converts fast." },
  { id: "warm-human", label: "Warm & Friendly", sample: "Welcoming, personal tone built for repeat community trust." },
  { id: "sovereign-luxury", label: "Luxury & Minimal", sample: "Elevated, calm authority with crisp editorial restraint." },
  { id: "crisp-technical", label: "Crisp & Expert", sample: "Clear proof, transparent specs, zero fluff." },
];

export interface WorkspaceChannelSpec {
  id: string;
  connectorType: string;
  suite: "google" | "meta" | "social";
  name: string;
  shortDesc: string;
  capabilities: readonly string[];
  connectMode: "oauth" | "drive" | "gmail" | "contacts" | "dialog";
}

export const GOOGLE_WORKSPACE_CHANNELS: readonly WorkspaceChannelSpec[] = [
  {
    id: "gmail",
    connectorType: "gmail",
    suite: "google",
    name: "Gmail Workspace",
    shortDesc: "Send branded quotes, invoices, campaigns & sync client threads",
    capabilities: ["Branded emails", "Inbox sync", "Auto follow-ups"],
    connectMode: "gmail",
  },
  {
    id: "google_calendar",
    connectorType: "google_calendar",
    suite: "google",
    name: "Google Calendar",
    shortDesc: "Two-way booking availability, reminders & Meet links",
    capabilities: ["2-way sync", "Zero double-books", "Booking links"],
    connectMode: "oauth",
  },
  {
    id: "google_drive",
    connectorType: "google_drive",
    suite: "google",
    name: "Google Drive",
    shortDesc: "Store brand logos, media kits, contracts & auto-ingest receipts",
    capabilities: ["Brand asset vault", "Receipt intake", "Doc sync"],
    connectMode: "drive",
  },
  {
    id: "google_contacts",
    connectorType: "google_contacts",
    suite: "google",
    name: "Google Contacts",
    shortDesc: "Import and continuously sync every client into your CRM",
    capabilities: ["CRM auto-sync", "Zero manual entry", "Lead tagging"],
    connectMode: "contacts",
  },
  {
    id: "google_business_profile",
    connectorType: "google_business_profile",
    suite: "google",
    name: "Google Business Profile",
    shortDesc: "Rank on Google Search & Maps, sync hours and capture reviews",
    capabilities: ["Local SEO", "Review replies", "Maps presence"],
    connectMode: "oauth",
  },
  {
    id: "google_forms",
    connectorType: "google_forms",
    suite: "google",
    name: "Google Forms & Sheets",
    shortDesc: "Route Google Form leads & Sheets straight into CRM pipelines",
    capabilities: ["Lead intake", "Sheets sync", "Instant CRM rows"],
    connectMode: "oauth",
  },
];

export const META_AND_SOCIAL_CHANNELS: readonly WorkspaceChannelSpec[] = [
  {
    id: "meta_social",
    connectorType: "meta_social",
    suite: "meta",
    name: "Meta Business Suite",
    shortDesc: "Unified OAuth for Facebook Pages, Instagram Business & Ads",
    capabilities: ["Auto-publishing", "Unified inbox", "Meta Ads sync"],
    connectMode: "oauth",
  },
  {
    id: "instagram",
    connectorType: "instagram",
    suite: "meta",
    name: "Instagram Business",
    shortDesc: "Schedule posts & Reels, capture DMs & comments into CRM",
    capabilities: ["Reels & Posts", "DM lead capture", "Shop link"],
    connectMode: "oauth",
  },
  {
    id: "facebook_page",
    connectorType: "facebook_page",
    suite: "meta",
    name: "Facebook Page & Messenger",
    shortDesc: "Publish posts, answer Messenger leads & sync Page reviews",
    capabilities: ["Page posts", "Messenger inbox", "Lead forms"],
    connectMode: "oauth",
  },
  {
    id: "whatsapp",
    connectorType: "whatsapp",
    suite: "meta",
    name: "WhatsApp Business",
    shortDesc: "Instant booking confirmations, broadcast offers & client chat",
    capabilities: ["Order updates", "Quick replies", "Catalog link"],
    connectMode: "dialog",
  },
  {
    id: "tiktok",
    connectorType: "tiktok",
    suite: "social",
    name: "TikTok Business",
    shortDesc: "Publish short-form hooks, track TikTok Pixel & convert bio clicks",
    capabilities: ["Short-form calendar", "TikTok Pixel", "Bio funnel"],
    connectMode: "oauth",
  },
  {
    id: "linkedin",
    connectorType: "linkedin",
    suite: "social",
    name: "LinkedIn Company",
    shortDesc: "Publish authority posts, case studies & B2B lead outreach",
    capabilities: ["B2B authority", "Lead gen", "Company updates"],
    connectMode: "oauth",
  },
  {
    id: "twitter",
    connectorType: "twitter",
    suite: "social",
    name: "X (Twitter)",
    shortDesc: "Real-time announcements, launch threads & community updates",
    capabilities: ["Launch threads", "Instant updates", "Brand voice"],
    connectMode: "oauth",
  },
];

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function sanitizeHexColor(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const clean = sanitizeHexColor(hex, "#000000").slice(1);
    const rgb = [0, 2, 4].map((i) => {
      const c = parseInt(clean.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 10) / 10;
}

export function extractMonogram(businessName: string, override?: string): string {
  const cleanOverride = (override ?? "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 3).toUpperCase();
  if (cleanOverride) return cleanOverride;
  const words = businessName.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }
  return (businessName.replace(/[^a-zA-Z0-9]/g, "").slice(0, 2) || "KF").toUpperCase();
}

function fontFamilyForLogo(font: LogoFontId): string {
  switch (font) {
    case "editorial":
      return "Georgia, 'Times New Roman', serif";
    case "mono":
      return "ui-monospace, SFMono-Regular, Menlo, monospace";
    case "bold":
      return "system-ui, -apple-system, 'Segoe UI', sans-serif";
    default:
      return "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  }
}

function buildContainerShapeSvg(shape: LogoShapeId, primary: string, secondary: string): string {
  switch (shape) {
    case "circle":
      return `<circle cx="120" cy="120" r="108" fill="#070A12" stroke="url(#kfGrad)" stroke-width="5"/>
              <circle cx="120" cy="120" r="92" fill="url(#kfGlow)" fill-opacity="0.14" stroke="${secondary}" stroke-opacity="0.32" stroke-width="1.5"/>`;
    case "hexagon":
      return `<polygon points="120,12 214,66 214,174 120,228 26,174 26,66" fill="#070A12" stroke="url(#kfGrad)" stroke-width="5" stroke-linejoin="round"/>
              <polygon points="120,28 198,74 198,166 120,212 42,166 42,74" fill="url(#kfGlow)" fill-opacity="0.14" stroke="${secondary}" stroke-opacity="0.32" stroke-width="1.5"/>`;
    case "shield":
      return `<path d="M120 14 L208 46 V118 C208 174 168 210 120 228 C72 210 32 174 32 118 V46 Z" fill="#070A12" stroke="url(#kfGrad)" stroke-width="5" stroke-linejoin="round"/>
              <path d="M120 30 L192 56 V116 C192 162 158 194 120 210 C82 194 48 162 48 116 V56 Z" fill="url(#kfGlow)" fill-opacity="0.14" stroke="${secondary}" stroke-opacity="0.3" stroke-width="1.5"/>`;
    default:
      return `<rect x="12" y="12" width="216" height="216" rx="52" fill="#070A12" stroke="url(#kfGrad)" stroke-width="5"/>
              <rect x="26" y="26" width="188" height="188" rx="40" fill="url(#kfGlow)" fill-opacity="0.14" stroke="${secondary}" stroke-opacity="0.3" stroke-width="1.5"/>`;
  }
}

/**
 * Synthesizes an XSS-safe, high-craft computational SVG logo across 4 styles & 4 container shapes.
 */
export function synthesizeStudioLogoSvg(input: {
  businessName: string;
  primaryColor: string;
  secondaryColor: string;
  style: LogoStyleId;
  shape: LogoShapeId;
  font: LogoFontId;
  monogramOverride?: string;
}): string {
  const name = (input.businessName || "Your Brand").trim().slice(0, 36);
  const primary = sanitizeHexColor(input.primaryColor, "#F97316");
  const secondary = sanitizeHexColor(input.secondaryColor, "#14B8A6");
  const monogram = escapeXml(extractMonogram(name, input.monogramOverride));
  const safeName = escapeXml(name.toUpperCase());
  const ff = fontFamilyForLogo(input.font);

  if (input.style === "wordmark") {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 140" width="420" height="140" role="img" aria-label="${safeName} wordmark">
  <defs>
    <linearGradient id="kfGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${primary}"/>
      <stop offset="100%" stop-color="${secondary}"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="412" height="132" rx="28" fill="#070A12" stroke="url(#kfGrad)" stroke-width="3"/>
  <rect x="28" y="34" width="72" height="72" rx="20" fill="url(#kfGrad)" fill-opacity="0.18" stroke="url(#kfGrad)" stroke-width="2.5"/>
  <text x="64" y="80" text-anchor="middle" fill="#FAF8F5" font-family="${ff}" font-size="30" font-weight="800" letter-spacing="2">${monogram}</text>
  <text x="122" y="72" fill="#FAF8F5" font-family="${ff}" font-size="26" font-weight="800" letter-spacing="2.2">${safeName.slice(0, 16)}</text>
  <rect x="122" y="86" width="128" height="4" rx="2" fill="url(#kfGrad)"/>
</svg>`;
  }

  const shapeMarkup = buildContainerShapeSvg(input.shape, primary, secondary);
  let centerMarkup = "";

  if (input.style === "geometric") {
    centerMarkup = `
      <polygon points="120,48 176,120 120,192 64,120" fill="url(#kfGrad)" fill-opacity="0.22" stroke="url(#kfGrad)" stroke-width="3"/>
      <polygon points="120,70 156,120 120,170 84,120" fill="none" stroke="${secondary}" stroke-width="2" stroke-opacity="0.85"/>
      <text x="120" y="132" text-anchor="middle" fill="#FAF8F5" font-family="${ff}" font-size="44" font-weight="800" letter-spacing="2">${monogram}</text>
    `;
  } else if (input.style === "emblem") {
    const shortBrand = safeName.slice(0, 14);
    centerMarkup = `
      <circle cx="120" cy="108" r="52" fill="none" stroke="url(#kfGrad)" stroke-width="3" stroke-dasharray="6 5"/>
      <circle cx="120" cy="56" r="5" fill="${primary}"/>
      <circle cx="172" cy="108" r="4" fill="${secondary}"/>
      <circle cx="68" cy="108" r="4" fill="${secondary}"/>
      <text x="120" y="122" text-anchor="middle" fill="url(#kfGrad)" font-family="${ff}" font-size="48" font-weight="800" letter-spacing="2">${monogram}</text>
      <text x="120" y="186" text-anchor="middle" fill="#FAF8F5" fill-opacity="0.88" font-family="${ff}" font-size="13" font-weight="700" letter-spacing="3.5">${shortBrand}</text>
    `;
  } else {
    centerMarkup = `
      <path d="M56 120 H184" stroke="url(#kfGrad)" stroke-opacity="0.28" stroke-width="1.5"/>
      <text x="120" y="142" text-anchor="middle" fill="url(#kfGrad)" font-family="${ff}" font-size="78" font-weight="800" letter-spacing="3">${monogram}</text>
      <circle cx="120" cy="54" r="5" fill="${primary}"/>
      <circle cx="120" cy="186" r="4" fill="${secondary}"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240" role="img" aria-label="${safeName} logo">
  <defs>
    <linearGradient id="kfGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primary}"/>
      <stop offset="100%" stop-color="${secondary}"/>
    </linearGradient>
    <radialGradient id="kfGlow" cx="38%" cy="32%" r="70%">
      <stop offset="0%" stop-color="${primary}"/>
      <stop offset="100%" stop-color="${secondary}"/>
    </radialGradient>
  </defs>
  ${shapeMarkup}
  ${centerMarkup}
</svg>`;
}

export function svgToDataUri(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Normalizes a social handle (`@mybrand` or `mybrand`) or full URL into a strict HTTPS URL
 * compatible with UpdateBusinessDto `@IsUrl()` validation.
 */
export function normalizeSocialUrl(
  platform: "instagram" | "facebook" | "tiktok" | "linkedin" | "twitter" | "youtube",
  raw: string,
): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const handle = trimmed.replace(/^@+/, "").replace(/^\/+/, "");
  if (!handle) return undefined;
  switch (platform) {
    case "instagram":
      return `https://instagram.com/${handle}`;
    case "facebook":
      return `https://facebook.com/${handle}`;
    case "tiktok":
      return `https://tiktok.com/@${handle}`;
    case "linkedin":
      return handle.includes("/") ? `https://linkedin.com/${handle}` : `https://linkedin.com/company/${handle}`;
    case "twitter":
      return `https://x.com/${handle}`;
    case "youtube":
      return `https://youtube.com/@${handle}`;
  }
}

export function validatePixelIds(pixels: TrackingPixelsState): Record<keyof TrackingPixelsState, { valid: boolean; hint?: string }> {
  const check = (value: string, re: RegExp, hint: string) => {
    const v = value.trim();
    if (!v) return { valid: true };
    return re.test(v) ? { valid: true } : { valid: false, hint };
  };
  return {
    metaPixelId: check(pixels.metaPixelId, /^\d{10,20}$/, "10–20 digit Meta Pixel ID"),
    ga4MeasurementId: check(pixels.ga4MeasurementId, /^G-[A-Z0-9]{6,14}$/i, "Starts with G- (e.g. G-ABC1234567)"),
    googleAdsId: check(pixels.googleAdsId, /^AW-\d{7,14}$/i, "Starts with AW- (e.g. AW-123456789)"),
    tiktokPixelId: check(pixels.tiktokPixelId, /^[A-Z0-9]{10,28}$/i, "10–28 alphanumeric TikTok Pixel ID"),
  };
}

export interface GeneratedSocialBios {
  instagram: string;
  tiktok: string;
  linkedin: string;
  facebook: string;
  whatsappGreeting: string;
}

export interface GeneratedContentPost {
  week: number;
  day: string;
  channel: "Instagram & Facebook" | "TikTok & Reels" | "WhatsApp Broadcast" | "LinkedIn & Email";
  pillar: string;
  hook: string;
  caption: string;
}

export interface GeneratedAdBlueprint {
  platform: "Meta (FB + IG Ads)" | "Google Search & PMax" | "TikTok Ads";
  objective: string;
  headline: string;
  primaryText: string;
  cta: string;
  targeting: string;
  suggestedDailyBudget: number;
}

export interface GeneratedFullBrandPacket {
  tagline: string;
  headline: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  jsonLdSchema: string;
  embedSnippet: string;
  socialBios: GeneratedSocialBios;
  contentCalendar: GeneratedContentPost[];
  adBlueprints: GeneratedAdBlueprint[];
}

export function generateCompleteBrandPacket(draft: BrandSetupDraft, origin = "https://keyflowos.com"): GeneratedFullBrandPacket {
  const name = draft.businessName.trim() || "Your Business";
  const profile = getBusinessModeProfile(draft.mode);
  const locationText = [draft.city.trim(), draft.country.trim()].filter(Boolean).join(", ");
  const slug = slugifyBusinessName(draft.slug || name);
  const liveUrl =
    draft.websiteStrategy === "plugin" && draft.existingWebsiteUrl.trim()
      ? normalizeWebsiteUrl(draft.existingWebsiteUrl)
      : `${origin.replace(/\/$/, "")}/book/${slug}`;

  const tagline = draft.tagline.trim() || profile.tagline;
  const headline = draft.headline.trim() || `${name} — ${profile.primaryCta}`;
  const description =
    draft.description.trim() ||
    `${name} delivers ${profile.label.toLowerCase()}${locationText ? ` in ${locationText}` : ""}. ${profile.tagline} — backed by instant online booking, transparent pricing, and fast client follow-up.`;

  const seoTitle = draft.seoTitle.trim() || `${name} | ${profile.label}${locationText ? ` in ${locationText}` : ""}`;
  const seoDescription =
    draft.seoDescription.trim() ||
    `${name}: ${tagline}. ${profile.primaryCta} online in seconds with instant confirmation.`;
  const seoKeywords =
    draft.seoKeywords.length > 0
      ? draft.seoKeywords
      : [
          name.toLowerCase(),
          ...profile.seoKeywords,
          ...(locationText ? [locationText.toLowerCase()] : []),
        ];

  const jsonLdSchema = JSON.stringify(
    {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name,
      description: seoDescription,
      url: liveUrl,
      ...(draft.email.trim() ? { email: draft.email.trim() } : {}),
      ...(draft.phone.trim() ? { telephone: draft.phone.trim() } : {}),
      ...(locationText ? { areaServed: locationText } : {}),
    },
    null,
    2,
  );

  const pixelComments = [
    draft.pixels.ga4MeasurementId.trim() ? `data-ga4="${escapeXml(draft.pixels.ga4MeasurementId.trim())}"` : "",
    draft.pixels.metaPixelId.trim() ? `data-meta-pixel="${escapeXml(draft.pixels.metaPixelId.trim())}"` : "",
    draft.pixels.tiktokPixelId.trim() ? `data-tiktok-pixel="${escapeXml(draft.pixels.tiktokPixelId.trim())}"` : "",
  ]
    .filter(Boolean)
    .join(" ");

  const embedSnippet = `<script src="${origin.replace(/\/$/, "")}/embed/keyflow-widget.js" data-slug="${slug}"${pixelComments ? ` ${pixelComments}` : ""} async></script>`;

  const socialBios: GeneratedSocialBios = {
    instagram: `${name} · ${tagline.slice(0, 72)}\n✨ ${profile.primaryCta}\n👇 ${liveUrl}`.slice(0, 150),
    tiktok: `${name} | ${profile.primaryCta} 👇 ${liveUrl}`.slice(0, 80),
    linkedin: `${name} — ${tagline}${locationText ? ` | ${locationText}` : ""} | ${profile.defaultOfferings.slice(0, 2).join(" · ")}`,
    facebook: `${description}\n\n${profile.primaryCta}: ${liveUrl}`,
    whatsappGreeting: `Welcome to ${name}! 👋 We make ${profile.label.toLowerCase()} effortless. Tap here to ${profile.primaryCta.toLowerCase()} anytime: ${liveUrl}`,
  };

  const offerings = profile.defaultOfferings;
  const contentCalendar: GeneratedContentPost[] = [
    {
      week: 1,
      day: "Mon",
      channel: "Instagram & Facebook",
      pillar: "Launch & Positioning",
      hook: `Meet ${name} — built for ${draft.targetAudience.trim() || "clients who value speed and quality"}.`,
      caption: `${name} is live! ${tagline}\n\nExplore ${offerings[0]} and ${profile.primaryCta.toLowerCase()} directly at ${liveUrl}.`,
    },
    {
      week: 1,
      day: "Wed",
      channel: "TikTok & Reels",
      pillar: "Behind-the-Scenes Proof",
      hook: `How we deliver ${offerings[0]} in half the time with zero back-and-forth.`,
      caption: `3-step walkthrough of ${name}: pick your option, confirm online, get instant updates. Link in bio → ${liveUrl}`,
    },
    {
      week: 1,
      day: "Fri",
      channel: "WhatsApp Broadcast",
      pillar: "Direct Conversion Offer",
      hook: `Opening 5 priority slots this week at ${name}.`,
      caption: `Hi from ${name}! We opened priority spots for ${offerings[1] ?? offerings[0]} this week. Reserve yours in 30 seconds: ${liveUrl}`,
    },
    {
      week: 2,
      day: "Tue",
      channel: "LinkedIn & Email",
      pillar: "Authority & Trust",
      hook: `Why ${profile.label.toLowerCase()} clients switch to ${name}.`,
      caption: `${description}\n\nSee packages & ${profile.primaryCta.toLowerCase()}: ${liveUrl}`,
    },
  ];

  const monthlyBudget = Math.max(150, Number(draft.monthlyAdBudget) || 600);
  const dailyTotal = Math.max(5, Math.round(monthlyBudget / 30));
  const audience = draft.targetAudience.trim() || `${locationText || "Local & regional"} buyers actively searching for ${profile.label.toLowerCase()}`;

  const adBlueprints: GeneratedAdBlueprint[] = [
    {
      platform: "Meta (FB + IG Ads)",
      objective: "Leads & Direct Bookings",
      headline: `${name} — ${profile.primaryCta}`,
      primaryText: `${tagline}. Book ${offerings[0]} online in under 60 seconds with instant confirmation.`,
      cta: profile.primaryCta,
      targeting: `${audience} + Website/IG Engagers Retargeting`,
      suggestedDailyBudget: Math.max(3, Math.round(dailyTotal * 0.45)),
    },
    {
      platform: "Google Search & PMax",
      objective: "High-Intent Search Capture",
      headline: `${name} | ${offerings[0]}`,
      primaryText: `${seoDescription} Transparent pricing & instant online confirmation.`,
      cta: "Book / Get Quote",
      targeting: `Exact & Phrase match: ${seoKeywords.slice(0, 4).join(", ")}`,
      suggestedDailyBudget: Math.max(3, Math.round(dailyTotal * 0.35)),
    },
    {
      platform: "TikTok Ads",
      objective: "Short-Form Discovery & Traffic",
      headline: `See why everyone is switching to ${name}`,
      primaryText: `Fast ${profile.label.toLowerCase()} with zero friction. Tap to view ${offerings[0]} now.`,
      cta: "Learn More",
      targeting: `Interest & Lookalike: ${profile.label}, ${locationText || "Broad regional"}`,
      suggestedDailyBudget: Math.max(2, Math.round(dailyTotal * 0.2)),
    },
  ];

  return {
    tagline,
    headline,
    description,
    seoTitle,
    seoDescription,
    seoKeywords,
    jsonLdSchema,
    embedSnippet,
    socialBios,
    contentCalendar,
    adBlueprints,
  };
}

export interface SetupReadinessBreakdown {
  score: number;
  pillars: Array<{
    id: string;
    label: string;
    done: boolean;
    detail: string;
  }>;
}

export function computeSetupReadiness(
  draft: BrandSetupDraft,
  connectedTypes: ReadonlySet<string>,
): SetupReadinessBreakdown {
  const hasLogo =
    (draft.logo.mode === "upload" && Boolean(draft.logo.uploadedUrl.trim())) ||
    (draft.logo.mode === "create" && Boolean(draft.businessName.trim()));
  const hasBrand = Boolean(draft.businessName.trim() && (draft.tagline.trim() || draft.description.trim()));
  const googleConnectedCount = GOOGLE_WORKSPACE_CHANNELS.filter((c) => connectedTypes.has(c.connectorType)).length;
  const socialConnectedCount =
    META_AND_SOCIAL_CHANNELS.filter((c) => connectedTypes.has(c.connectorType)).length +
    Object.values(draft.socials).filter((v) => v.trim().length > 0).length;
  const hasWebSeo = Boolean(draft.slug.trim() || draft.existingWebsiteUrl.trim()) && Boolean(draft.seoTitle.trim() || draft.businessName.trim());
  const hasCampaignsAds = Boolean(draft.campaignCadence) && (draft.monthlyAdBudget > 0 || Boolean(draft.pixels.metaPixelId || draft.pixels.ga4MeasurementId));

  const pillars = [
    { id: "logo", label: "Logo", done: hasLogo, detail: draft.logo.mode === "upload" ? "Uploaded" : "Studio SVG ready" },
    { id: "brand", label: "Brand Kit", done: hasBrand, detail: `${draft.primaryColor} · ${draft.voice}` },
    { id: "google", label: "Google Workspace", done: googleConnectedCount > 0, detail: `${googleConnectedCount}/${GOOGLE_WORKSPACE_CHANNELS.length} connected` },
    { id: "socials", label: "Meta & Socials", done: socialConnectedCount > 0, detail: `${socialConnectedCount} active handles/links` },
    { id: "web", label: "Website & SEO", done: hasWebSeo, detail: draft.websiteStrategy === "build" ? "KEYFLOWOS Site" : "Plug-In Site" },
    { id: "campaigns", label: "Campaigns & Ads", done: hasCampaignsAds, detail: `${draft.campaignCadence.replace("_", "/")} · $${draft.monthlyAdBudget}/mo` },
  ];

  const doneCount = pillars.filter((p) => p.done).length;
  return {
    score: Math.round((doneCount / pillars.length) * 100),
    pillars,
  };
}

export function createDefaultBrandSetupDraft(initial?: Partial<BrandSetupDraft>): BrandSetupDraft {
  const defaultPalette: BrandPalettePreset = BRAND_PALETTE_PRESETS[0];
  return {
    businessName: "",
    mode: "services",
    industry: "",
    tagline: "",
    headline: "",
    description: "",
    voice: "bold-modern",
    primaryColor: defaultPalette.primaryHex,
    secondaryColor: defaultPalette.secondaryHex,
    fontPairingId: FONT_PAIRING_PRESETS[0].id,
    email: "",
    phone: "",
    city: "",
    country: "",
    slug: "",
    websiteStrategy: "build",
    existingWebsiteUrl: "",
    storeEnabled: true,
    logo: {
      mode: "create",
      style: "monogram",
      shape: "squircle",
      font: "modern",
      monogramOverride: "",
      uploadedUrl: "",
    },
    socials: {
      instagram: "",
      facebook: "",
      tiktok: "",
      whatsapp: "",
      linkedin: "",
      twitter: "",
      youtube: "",
    },
    seoTitle: "",
    seoDescription: "",
    seoKeywords: [],
    pixels: {
      metaPixelId: "",
      ga4MeasurementId: "",
      googleAdsId: "",
      tiktokPixelId: "",
    },
    campaignCadence: "5x_week",
    monthlyAdBudget: 600,
    targetAudience: "",
    ...initial,
  };
}

export { BRAND_PALETTE_PRESETS, BUSINESS_MODE_PROFILES, getBusinessModeProfile, slugifyBusinessName };
