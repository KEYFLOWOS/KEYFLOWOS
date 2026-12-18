export type ThemeKey =
  | "default"
  | "minimal"
  | "bold"
  | "elegant"
  | "luxe"
  | "fresh"
  | "conversion_first"
  | "premium_services"
  | "luxury_editorial"
  | "booking_optimized"
  | "catalog_heavy"
  | "authority_brand"
  | "creator_expert"
  | "hybrid_storefront";

export interface StorefrontModel {
  key: ThemeKey;
  label: string;
  tagline: string;
  businessFit: string;
  visualTone: string;
  conversionEmphasis: string;
  bestFor: string[];
}

export const STOREFRONT_MODELS: StorefrontModel[] = [
  {
    key: "conversion_first",
    label: "Conversion First",
    tagline: "Built to turn browsers into buyers",
    businessFit: "E-commerce, retail, product-led businesses",
    visualTone: "Bold, high-contrast, action-driven",
    conversionEmphasis: "Prominent CTAs, urgency signals, price placement",
    bestFor: ["Online shops", "Product sellers", "High-volume retail"],
  },
  {
    key: "premium_services",
    label: "Premium Services",
    tagline: "Elevate perceived value, command higher prices",
    businessFit: "Consulting, coaching, high-end services",
    visualTone: "Confident, refined, spacious",
    conversionEmphasis: "Trust signals, outcome-focused language, expertise framing",
    bestFor: ["Consultants", "Coaches", "Professional services"],
  },
  {
    key: "luxury_editorial",
    label: "Luxury Editorial",
    tagline: "When brand prestige is the product",
    businessFit: "Luxury brands, exclusive services, high-ticket offers",
    visualTone: "Editorial, cinematic, intentionally minimal",
    conversionEmphasis: "Aspiration over urgency, exclusivity signals",
    bestFor: ["Luxury brands", "Premium spas", "Exclusive agencies"],
  },
  {
    key: "booking_optimized",
    label: "Booking Optimized",
    tagline: "Get appointments booked, reduce no-shows",
    businessFit: "Service businesses that live by the calendar",
    visualTone: "Clean, task-focused, frictionless",
    conversionEmphasis: "Booking flow prominence, availability cues, reassurance",
    bestFor: ["Salons", "Clinics", "Fitness studios", "Consultants"],
  },
  {
    key: "catalog_heavy",
    label: "Catalog Heavy",
    tagline: "Showcase a wide inventory with clarity",
    businessFit: "Businesses with large product or service catalogs",
    visualTone: "Organized, scannable, category-driven",
    conversionEmphasis: "Filter/search prominence, comparison-friendly layout",
    bestFor: ["Multi-category stores", "Wholesalers", "Large service menus"],
  },
  {
    key: "authority_brand",
    label: "Authority Brand",
    tagline: "Position as the definitive expert in your niche",
    businessFit: "Thought leaders, educators, established brands",
    visualTone: "Authoritative, structured, credential-forward",
    conversionEmphasis: "Social proof, credentials, media mentions, testimonials",
    bestFor: ["Industry experts", "Training providers", "Established agencies"],
  },
  {
    key: "creator_expert",
    label: "Creator / Expert Brand",
    tagline: "Personal brand meets professional store",
    businessFit: "Content creators, solo practitioners, personal brands",
    visualTone: "Warm, personal, community-driven",
    conversionEmphasis: "Story-driven, community signals, personal connection",
    bestFor: ["Solo entrepreneurs", "Content creators", "Personal trainers"],
  },
  {
    key: "hybrid_storefront",
    label: "Hybrid Storefront",
    tagline: "Products and services under one roof",
    businessFit: "Businesses that sell both products and book services",
    visualTone: "Balanced, versatile, dual-channel clarity",
    conversionEmphasis: "Clear product/service separation, dual CTAs",
    bestFor: ["Salons with retail", "Clinics with products", "Studios with merch"],
  },
];

export const LEGACY_MODELS: StorefrontModel[] = [
  {
    key: "default",
    label: "Classic",
    tagline: "Clean and professional",
    businessFit: "General purpose",
    visualTone: "Neutral, versatile",
    conversionEmphasis: "Balanced",
    bestFor: ["General business"],
  },
  {
    key: "minimal",
    label: "Minimal",
    tagline: "Content-first simplicity",
    businessFit: "Content-focused businesses",
    visualTone: "Zen, airy",
    conversionEmphasis: "Content over decoration",
    bestFor: ["Portfolios", "Studios"],
  },
  {
    key: "bold",
    label: "Bold",
    tagline: "High energy, high impact",
    businessFit: "Energetic brands",
    visualTone: "Dynamic, high-contrast",
    conversionEmphasis: "Visual impact",
    bestFor: ["Gyms", "Sports", "Events"],
  },
  {
    key: "elegant",
    label: "Elegant",
    tagline: "Refined editorial luxury",
    businessFit: "Upscale brands",
    visualTone: "Soft, editorial",
    conversionEmphasis: "Quality signals",
    bestFor: ["Fashion", "Beauty", "Wellness"],
  },
  {
    key: "luxe",
    label: "Luxe",
    tagline: "Cinematic prestige",
    businessFit: "Luxury brands",
    visualTone: "Dark, cinematic",
    conversionEmphasis: "Exclusivity",
    bestFor: ["Luxury", "Premium"],
  },
  {
    key: "fresh",
    label: "Fresh",
    tagline: "Friendly and modern",
    businessFit: "Consumer brands",
    visualTone: "Bright, playful",
    conversionEmphasis: "Approachability",
    bestFor: ["Beauty", "Food", "Lifestyle"],
  },
];

export const ALL_MODELS: StorefrontModel[] = [...STOREFRONT_MODELS, ...LEGACY_MODELS];

export function getModelByKey(key: ThemeKey): StorefrontModel | undefined {
  return ALL_MODELS.find((m) => m.key === key);
}

export interface HeroComposerConfig {
  headline?: string;
  subheadline?: string;
  primaryCtaLabel?: string;
  primaryCtaAction?: "scroll_catalog" | "open_booking" | "contact" | "custom";
  primaryCtaUrl?: string;
  secondaryCtaLabel?: string;
  secondaryCtaAction?: "scroll_catalog" | "open_booking" | "contact" | "custom";
  secondaryCtaUrl?: string;
  coverImageUrl?: string;
  coverVideoUrl?: string;
  promotionalRibbon?: string;
  promotionalRibbonColor?: string;
  proofChips?: Array<{ label: string; icon?: string }>;
  layout?: "centered" | "left_aligned" | "split";
  showOpenStatus?: boolean;
  showSocialLinks?: boolean;
}

export interface SectionStyleConfig {
  heroBg?: string;
  heroTextAlign?: "center" | "left";
  heroImageStyle?: "cover" | "contained" | "none";
  productRailColumns?: 2 | 3 | 4;
  productRailShowBadges?: boolean;
  faqStyle?: "accordion" | "cards";
  trustLayout?: "row" | "grid";
  trustShowCertifications?: boolean;
}

export interface BrandPalettePreset {
  id: string;
  name: string;
  personality: string;
  primary: string;
  secondary: string;
  accent: string;
}

export const BRAND_PALETTE_PRESETS: BrandPalettePreset[] = [
  { id: "slate-blue", name: "Executive", personality: "Professional, trustworthy", primary: "#1e40af", secondary: "#0f766e", accent: "#7c3aed" },
  { id: "rose-gold", name: "Luxe Rose", personality: "Elegant, feminine, premium", primary: "#be185d", secondary: "#92400e", accent: "#7c3aed" },
  { id: "emerald", name: "Fresh Green", personality: "Natural, healthy, organic", primary: "#065f46", secondary: "#0369a1", accent: "#d97706" },
  { id: "amber-orange", name: "Energy", personality: "Bold, energetic, action-driven", primary: "#c2410c", secondary: "#92400e", accent: "#4338ca" },
  { id: "violet", name: "Creative", personality: "Creative, innovative, modern", primary: "#6d28d9", secondary: "#0e7490", accent: "#d97706" },
  { id: "midnight", name: "Premium Dark", personality: "Sophisticated, exclusive, premium", primary: "#1e293b", secondary: "#334155", accent: "#f59e0b" },
  { id: "coral", name: "Warm & Welcoming", personality: "Friendly, approachable, warm", primary: "#e11d48", secondary: "#d97706", accent: "#0891b2" },
  { id: "teal-gold", name: "Coastal Luxury", personality: "Fresh, luxurious, coastal", primary: "#0f766e", secondary: "#b45309", accent: "#7c3aed" },
];

export function getAIPaletteForPersonality(personality: string): BrandPalettePreset[] {
  const lower = personality.toLowerCase();
  if (lower.includes("luxury") || lower.includes("premium") || lower.includes("exclusiv")) {
    return BRAND_PALETTE_PRESETS.filter((p) => ["rose-gold", "midnight", "teal-gold"].includes(p.id));
  }
  if (lower.includes("health") || lower.includes("wellness") || lower.includes("natural") || lower.includes("organic")) {
    return BRAND_PALETTE_PRESETS.filter((p) => ["emerald", "teal-gold"].includes(p.id));
  }
  if (lower.includes("creative") || lower.includes("art") || lower.includes("design")) {
    return BRAND_PALETTE_PRESETS.filter((p) => ["violet", "coral"].includes(p.id));
  }
  if (lower.includes("tech") || lower.includes("professional") || lower.includes("consulting")) {
    return BRAND_PALETTE_PRESETS.filter((p) => ["slate-blue", "midnight", "violet"].includes(p.id));
  }
  if (lower.includes("energy") || lower.includes("sport") || lower.includes("fitness")) {
    return BRAND_PALETTE_PRESETS.filter((p) => ["amber-orange", "coral"].includes(p.id));
  }
  return BRAND_PALETTE_PRESETS.slice(0, 3);
}

export function getContrastRatio(hex1: string, hex2: string): number {
  const luminance = (hex: string) => {
    const clean = hex.startsWith("#") ? hex.slice(1) : hex;
    if (clean.length !== 6) return 0.5;
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;
    const toLinear = (c: number) => c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  };
  const l1 = luminance(hex1);
  const l2 = luminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastGrade(ratio: number): { grade: "AAA" | "AA" | "AA Large" | "Fail"; pass: boolean; label: string } {
  if (ratio >= 7) return { grade: "AAA", pass: true, label: "Excellent contrast" };
  if (ratio >= 4.5) return { grade: "AA", pass: true, label: "Good contrast" };
  if (ratio >= 3) return { grade: "AA Large", pass: true, label: "Acceptable for large text" };
  return { grade: "Fail", pass: false, label: "Poor contrast — may be hard to read" };
}

export function hexAlpha(hex: string, opacityHex: string): string {
  const clean = hex.startsWith("#") ? hex : `#${hex}`;
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) {
    return "transparent";
  }
  return `${clean}${opacityHex}`;
}
