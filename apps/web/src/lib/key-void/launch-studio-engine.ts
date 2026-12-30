/**
 * Zero-to-Live-Business Launch Studio Engine (D-388 compliant — zero hardcoded tenants).
 *
 * Powers KEY's frictionless end-to-end brand, website/storefront (build OR plug-in
 * existing site), SEO, social channels, and first campaign generator for ANY business mode.
 */

export type BusinessModeId =
  | "services"
  | "ecommerce"
  | "agency"
  | "hospitality"
  | "b2b"
  | "trades";

export interface BusinessModeProfile {
  id: BusinessModeId;
  label: string;
  tagline: string;
  archetype: string;
  primaryCta: string;
  defaultOfferings: readonly string[];
  seoKeywords: readonly string[];
  recommendedChannels: readonly string[];
}

export const BUSINESS_MODE_PROFILES: readonly BusinessModeProfile[] = [
  {
    id: "services",
    label: "Services & Bookings",
    tagline: "Appointments, recurring clients & instant booking links",
    archetype: "SERVICE_BOOKING",
    primaryCta: "Book an Appointment",
    defaultOfferings: ["Signature Consultation", "Full Service Package", "VIP Retainer"],
    seoKeywords: ["book online", "local appointments", "trusted service studio"],
    recommendedChannels: ["WhatsApp Business", "Instagram", "Google Business Profile", "Email"],
  },
  {
    id: "ecommerce",
    label: "Online Store & Retail",
    tagline: "Products, checkout, orders, promos & repeat buyers",
    archetype: "COMMERCE_STORE",
    primaryCta: "Shop the Collection",
    defaultOfferings: ["Flagship Best-Seller", "Starter Bundle", "Limited Edition Drop"],
    seoKeywords: ["shop online", "fast delivery", "direct storefront"],
    recommendedChannels: ["Instagram Shop", "WhatsApp Catalog", "TikTok", "Email"],
  },
  {
    id: "agency",
    label: "Agency & Creative Studio",
    tagline: "Proposals, retainers, milestones & portfolio proof",
    archetype: "CREATIVE_AGENCY",
    primaryCta: "Start a Project",
    defaultOfferings: ["Brand & Web Sprint", "Monthly Growth Retainer", "Strategy Audit"],
    seoKeywords: ["creative studio", "brand strategy", "digital agency"],
    recommendedChannels: ["LinkedIn", "Instagram", "Email", "WhatsApp"],
  },
  {
    id: "hospitality",
    label: "Food, Events & Hospitality",
    tagline: "Menus, reservations, catering orders & repeat guests",
    archetype: "HOSPITALITY_EVENTS",
    primaryCta: "Reserve or Order Now",
    defaultOfferings: ["Signature Tasting Box", "Event Catering Package", "Weekend Reservation"],
    seoKeywords: ["order online", "reservations", "event catering"],
    recommendedChannels: ["Instagram", "WhatsApp", "Google Business Profile", "TikTok"],
  },
  {
    id: "b2b",
    label: "B2B & Consulting",
    tagline: "High-ticket quotes, accounts, contracts & pipeline",
    archetype: "B2B_CONSULTING",
    primaryCta: "Request a Proposal",
    defaultOfferings: ["Executive Diagnostic", "Quarterly Advisory", "Enterprise Implementation"],
    seoKeywords: ["business advisory", "enterprise consulting", "request proposal"],
    recommendedChannels: ["LinkedIn", "Email", "WhatsApp", "Google Search"],
  },
  {
    id: "trades",
    label: "Trades & Field Operations",
    tagline: "Site quotes, job scheduling, deposits & fast invoicing",
    archetype: "FIELD_OPERATIONS",
    primaryCta: "Get a Fast Quote",
    defaultOfferings: ["On-Site Inspection", "Standard Installation", "Annual Maintenance Plan"],
    seoKeywords: ["certified local pros", "free estimate", "same-week service"],
    recommendedChannels: ["Google Business Profile", "WhatsApp", "Facebook", "SMS/Email"],
  },
];

export interface BrandPalettePreset {
  id: string;
  name: string;
  primaryHex: string;
  secondaryHex: string;
  surfaceHex: string;
}

export const BRAND_PALETTE_PRESETS: readonly BrandPalettePreset[] = [
  { id: "aurora-solar", name: "Solar Amber × Teal", primaryHex: "#F97316", secondaryHex: "#14B8A6", surfaceHex: "#06080D" },
  { id: "obsidian-gold", name: "Sovereign Gold", primaryHex: "#EAB308", secondaryHex: "#38BDF8", surfaceHex: "#07070A" },
  { id: "emerald-pulse", name: "Emerald Pulse", primaryHex: "#10B981", secondaryHex: "#6366F1", surfaceHex: "#050A09" },
  { id: "crimson-nova", name: "Crimson Nova", primaryHex: "#F43F5E", secondaryHex: "#FB923C", surfaceHex: "#0B0608" },
  { id: "cobalt-ice", name: "Cobalt Precision", primaryHex: "#3B82F6", secondaryHex: "#2DD4BF", surfaceHex: "#050810" },
];

export type WebsiteStrategy = "build" | "plugin";

export interface LaunchStudioBlueprint {
  businessName: string;
  mode: BusinessModeId;
  tagline: string;
  palette: BrandPalettePreset;
  websiteStrategy: WebsiteStrategy;
  existingWebsiteUrl: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  seoKeywords: string[];
  embedSnippet: string;
  firstCampaign: {
    headline: string;
    whatsappMessage: string;
    socialCaption: string;
    emailSubject: string;
  };
}

export function slugifyBusinessName(name: string): string {
  const clean = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return clean || "my-business";
}

export function normalizeWebsiteUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getBusinessModeProfile(id: BusinessModeId): BusinessModeProfile {
  return BUSINESS_MODE_PROFILES.find((m) => m.id === id) ?? BUSINESS_MODE_PROFILES[0];
}

/**
 * Generates a crisp, bespoke geometric SVG monogram brand mark for instant preview & export.
 */
export function generateBrandMonogramSvg(
  businessName: string,
  primaryHex: string,
  secondaryHex: string,
): string {
  const words = businessName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : (words[0]?.slice(0, 2) || "KF").toUpperCase();
  const safeInitials = initials.replace(/[^A-Z0-9]/g, "") || "KF";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" fill="none">`,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="96" y2="96" gradientUnits="userSpaceOnUse">`,
    `<stop offset="0%" stop-color="${primaryHex}"/><stop offset="100%" stop-color="${secondaryHex}"/>`,
    `</linearGradient></defs>`,
    `<rect x="4" y="4" width="88" height="88" rx="24" fill="#07090F" stroke="url(#g)" stroke-width="3"/>`,
    `<circle cx="48" cy="48" r="30" stroke="url(#g)" stroke-opacity="0.35" stroke-width="1.5"/>`,
    `<text x="48" y="57" text-anchor="middle" fill="#FAF7F2" font-family="system-ui,sans-serif" font-size="30" font-weight="800" letter-spacing="1">${safeInitials}</text>`,
    `</svg>`,
  ].join("");
}

/**
 * Deterministically compiles the complete Brand, Website/Plug-In, SEO, Social &
 * Campaign blueprint for ANY business in <1ms ($0.00 AI spend).
 */
export function buildLaunchStudioBlueprint(input: {
  businessName: string;
  mode: BusinessModeId;
  tagline?: string;
  palette?: BrandPalettePreset;
  websiteStrategy: WebsiteStrategy;
  existingWebsiteUrl?: string;
  businessId?: string | null;
  origin?: string;
}): LaunchStudioBlueprint {
  const profile = getBusinessModeProfile(input.mode);
  const name = input.businessName.trim() || "Your Business";
  const slug = slugifyBusinessName(name);
  const palette = input.palette ?? BRAND_PALETTE_PRESETS[0];
  const tagline = input.tagline?.trim() || profile.tagline;
  const existingUrl = normalizeWebsiteUrl(input.existingWebsiteUrl ?? "");
  const origin = (input.origin || "https://keyflowos.com").replace(/\/+$/, "");
  const publicUrl =
    input.websiteStrategy === "plugin" && existingUrl ? existingUrl : `${origin}/book/${slug}`;
  const bizAttr = input.businessId || slug;

  const embedSnippet = `<script src="${origin}/api/presence/embed.js" data-keyflow-business="${bizAttr}" data-mode="${input.mode}" data-accent="${palette.primaryHex}" async></script>`;

  const seoTitle = `${name} — ${profile.primaryCta}`;
  const seoDescription = `${name}: ${tagline}. ${profile.primaryCta} online with instant confirmation and direct support.`;
  const seoKeywords = [
    name.toLowerCase(),
    ...profile.seoKeywords,
    ...profile.defaultOfferings.map((o) => o.toLowerCase()),
  ];

  const firstCampaign = {
    headline: `${name} is officially live online`,
    whatsappMessage: `Hi! ${name} is now live online — ${tagline}. ${profile.primaryCta} anytime here: ${publicUrl}`,
    socialCaption: `We just leveled up ${name}.\n\n${tagline}.\n\n${profile.primaryCta} in seconds via the link in bio: ${publicUrl}\n\n#${slug.replace(/-/g, "")} #launch #openforbusiness`,
    emailSubject: `${name} is live — ${profile.primaryCta}`,
  };

  return {
    businessName: name,
    mode: input.mode,
    tagline,
    palette,
    websiteStrategy: input.websiteStrategy,
    existingWebsiteUrl: existingUrl,
    slug,
    seoTitle,
    seoDescription,
    seoKeywords,
    embedSnippet,
    firstCampaign,
  };
}
