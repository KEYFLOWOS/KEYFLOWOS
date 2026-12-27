/**
 * Deterministic Computational Brand Kit & SVG Logo Synthesizer (LC-D40a, D-388, D-403).
 *
 * Generates crisp, XSS-safe geometric SVG logos, 32x32 SVG favicons, industry-aligned
 * color palettes, font pairings, and validated analytics pixel IDs for ANY business
 * with zero external npm dependencies and zero LLM token cost.
 */

export type LogoStyle = 'geometric' | 'monogram' | 'emblem' | 'wordmark';
export type BrandFontPairing = 'modern' | 'editorial' | 'bold' | 'minimal' | 'luxe';

export interface SynthesizeBrandKitInput {
  businessName: string;
  industry?: string | null;
  tagline?: string | null;
  style?: LogoStyle;
  primaryColor?: string | null;
  secondaryColor?: string | null;
  accentColor?: string | null;
  fontPairing?: BrandFontPairing | null;
}

export interface SynthesizedBrandKit {
  initials: string;
  style: LogoStyle;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontPairing: BrandFontPairing;
  logoSvg: string;
  logoDataUri: string;
  faviconSvg: string;
  faviconDataUri: string;
}

export interface TrackingPixelsInput {
  metaPixelId?: string | null;
  ga4MeasurementId?: string | null;
  tiktokPixelId?: string | null;
}

export interface ValidatedTrackingPixels {
  metaPixelId?: string;
  ga4MeasurementId?: string;
  tiktokPixelId?: string;
}

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const META_PIXEL_RE = /^\d{8,20}$/;
const GA4_ID_RE = /^G-[A-Z0-9]{6,16}$/i;
const TIKTOK_PIXEL_RE = /^[A-Z0-9]{8,32}$/i;

const INDUSTRY_PALETTES: Array<{
  pattern: RegExp;
  primary: string;
  secondary: string;
  accent: string;
  fontPairing: BrandFontPairing;
}> = [
  { pattern: /beauty|salon|spa|wellness|skin|hair|barber|aesthetic/i, primary: '#C084FC', secondary: '#14B8A6', accent: '#F472B6', fontPairing: 'luxe' },
  { pattern: /health|clinic|medical|dental|therapy|fitness|gym|yoga/i, primary: '#0EA5E9', secondary: '#10B981', accent: '#38BDF8', fontPairing: 'modern' },
  { pattern: /food|cafe|bakery|restaurant|cater|kitchen|coffee|bar/i, primary: '#EA580C', secondary: '#D97706', accent: '#F59E0B', fontPairing: 'editorial' },
  { pattern: /legal|law|finance|accounting|consult|advisory|real estate|property/i, primary: '#1E3A8A', secondary: '#D97706', accent: '#0F766E', fontPairing: 'editorial' },
  { pattern: /tech|software|digital|agency|studio|design|creative|media|photo/i, primary: '#6366F1', secondary: '#06B6D4', accent: '#F97316', fontPairing: 'bold' },
  { pattern: /retail|shop|fashion|boutique|clothing|jewelry|luxury/i, primary: '#18181B', secondary: '#D97706', accent: '#E11D48', fontPairing: 'luxe' },
  { pattern: /auto|mechanic|repair|construction|plumb|electric|trade|home/i, primary: '#F97316', secondary: '#0F172A', accent: '#0284C7', fontPairing: 'bold' },
];

const DEFAULT_PALETTE = {
  primary: '#F97316',
  secondary: '#14B8A6',
  accent: '#38BDF8',
  fontPairing: 'modern' as BrandFontPairing,
};

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeHexColor(value: string | null | undefined, fallback: string): string {
  const trimmed = (value ?? '').trim();
  if (HEX_COLOR_RE.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9a-f]{6}$/i.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return fallback.toUpperCase();
}

export function extractBrandInitials(businessName: string): string {
  const words = businessName
    .trim()
    .replace(/[^A-Za-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);
  if (words.length === 0) return 'KF';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

function deterministicHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function resolveIndustryPalette(industry?: string | null) {
  const clean = (industry ?? '').trim();
  if (clean) {
    const matched = INDUSTRY_PALETTES.find((entry) => entry.pattern.test(clean));
    if (matched) return matched;
  }
  return DEFAULT_PALETTE;
}

export function validateTrackingPixels(input: TrackingPixelsInput): ValidatedTrackingPixels {
  const out: ValidatedTrackingPixels = {};
  if (input.metaPixelId !== undefined && input.metaPixelId !== null) {
    const clean = input.metaPixelId.trim();
    if (clean) {
      if (!META_PIXEL_RE.test(clean)) {
        throw new Error('Invalid Meta Pixel ID (expected 8 to 20 digits)');
      }
      out.metaPixelId = clean;
    }
  }
  if (input.ga4MeasurementId !== undefined && input.ga4MeasurementId !== null) {
    const clean = input.ga4MeasurementId.trim().toUpperCase();
    if (clean) {
      if (!GA4_ID_RE.test(clean)) {
        throw new Error('Invalid GA4 Measurement ID (expected format G-XXXXXXXXXX)');
      }
      out.ga4MeasurementId = clean;
    }
  }
  if (input.tiktokPixelId !== undefined && input.tiktokPixelId !== null) {
    const clean = input.tiktokPixelId.trim().toUpperCase();
    if (clean) {
      if (!TIKTOK_PIXEL_RE.test(clean)) {
        throw new Error('Invalid TikTok Pixel ID (expected 8 to 32 alphanumeric characters)');
      }
      out.tiktokPixelId = clean;
    }
  }
  return out;
}

export function toSvgDataUri(svg: string): string {
  const base64 =
    typeof Buffer !== 'undefined'
      ? Buffer.from(svg, 'utf8').toString('base64')
      : btoa(unescape(encodeURIComponent(svg)));
  return `data:image/svg+xml;base64,${base64}`;
}

export function synthesizeBrandKit(input: SynthesizeBrandKitInput): SynthesizedBrandKit {
  const cleanName = input.businessName.trim() || 'My Business';
  const palette = resolveIndustryPalette(input.industry);
  const primaryColor = normalizeHexColor(input.primaryColor, palette.primary);
  const secondaryColor = normalizeHexColor(input.secondaryColor, palette.secondary);
  const accentColor = normalizeHexColor(input.accentColor, palette.accent);
  const fontPairing: BrandFontPairing = input.fontPairing ?? palette.fontPairing;
  const style: LogoStyle = input.style ?? 'geometric';
  const initials = extractBrandInitials(cleanName);
  const hash = deterministicHash(`${cleanName}|${input.industry ?? ''}|${style}`);
  const angle = 25 + (hash % 130);
  const safeName = escapeXml(cleanName.slice(0, 28));
  const safeInitials = escapeXml(initials);
  const safeTagline = escapeXml((input.tagline ?? '').trim().slice(0, 40));

  const faviconSvg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">`,
    `<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform="rotate(${angle} .5 .5)">`,
    `<stop offset="0%" stop-color="${primaryColor}"/><stop offset="100%" stop-color="${secondaryColor}"/>`,
    `</linearGradient></defs>`,
    `<rect width="64" height="64" rx="16" fill="#0F1115"/>`,
    `<rect x="3" y="3" width="58" height="58" rx="13" fill="none" stroke="url(#g)" stroke-width="2.5"/>`,
    `<polygon points="32,10 51,21 51,43 32,54 13,43 13,21" fill="url(#g)" fill-opacity="0.18" stroke="url(#g)" stroke-width="1.5"/>`,
    `<text x="32" y="39" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF" letter-spacing="1">${safeInitials}</text>`,
    `</svg>`,
  ].join('');

  let logoSvg: string;
  if (style === 'wordmark') {
    const subLine = safeTagline
      ? `<text x="96" y="76" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="500" fill="#9CA3AF" letter-spacing="1.2">${safeTagline}</text>`
      : '';
    logoSvg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 100" width="360" height="100">`,
      `<defs><linearGradient id="wg" x1="0%" y1="0%" x2="100%" y2="100%">`,
      `<stop offset="0%" stop-color="${primaryColor}"/><stop offset="100%" stop-color="${secondaryColor}"/>`,
      `</linearGradient></defs>`,
      `<rect width="360" height="100" rx="20" fill="#0D0F14"/>`,
      `<rect x="16" y="18" width="64" height="64" rx="16" fill="url(#wg)"/>`,
      `<text x="48" y="59" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="26" font-weight="800" fill="#FFFFFF">${safeInitials}</text>`,
      `<text x="96" y="54" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="800" fill="#F9FAFB" letter-spacing="-0.4">${safeName}</text>`,
      subLine,
      `</svg>`,
    ].join('');
  } else if (style === 'emblem') {
    logoSvg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">`,
      `<defs><linearGradient id="eg" x1="0%" y1="0%" x2="100%" y2="100%">`,
      `<stop offset="0%" stop-color="${primaryColor}"/><stop offset="100%" stop-color="${secondaryColor}"/>`,
      `</linearGradient></defs>`,
      `<rect width="160" height="160" rx="36" fill="#0D0F14"/>`,
      `<circle cx="80" cy="80" r="62" fill="none" stroke="url(#eg)" stroke-width="3" stroke-dasharray="8 5"/>`,
      `<circle cx="80" cy="80" r="48" fill="url(#eg)" fill-opacity="0.14" stroke="${accentColor}" stroke-width="1.5"/>`,
      `<polygon points="80,26 126,53 126,107 80,134 34,107 34,53" fill="none" stroke="url(#eg)" stroke-width="2"/>`,
      `<text x="80" y="92" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="38" font-weight="800" fill="#FFFFFF" letter-spacing="2">${safeInitials}</text>`,
      `</svg>`,
    ].join('');
  } else if (style === 'monogram') {
    logoSvg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">`,
      `<defs><linearGradient id="mg" x1="0%" y1="0%" x2="100%" y2="100%">`,
      `<stop offset="0%" stop-color="${primaryColor}"/><stop offset="100%" stop-color="${secondaryColor}"/>`,
      `</linearGradient></defs>`,
      `<rect width="160" height="160" rx="36" fill="url(#mg)"/>`,
      `<rect x="12" y="12" width="136" height="136" rx="28" fill="#0D0F14" fill-opacity="0.86"/>`,
      `<text x="80" y="96" text-anchor="middle" font-family="Georgia, serif" font-size="54" font-weight="700" fill="#FFFFFF" letter-spacing="2">${safeInitials}</text>`,
      `</svg>`,
    ].join('');
  } else {
    // Default: crisp sacred-geometry hexagonal crest
    logoSvg = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">`,
      `<defs><linearGradient id="gg" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform="rotate(${angle} .5 .5)">`,
      `<stop offset="0%" stop-color="${primaryColor}"/><stop offset="100%" stop-color="${secondaryColor}"/>`,
      `</linearGradient></defs>`,
      `<rect width="160" height="160" rx="36" fill="#0D0F14"/>`,
      `<polygon points="80,18 134,49 134,111 80,142 26,111 26,49" fill="url(#gg)" fill-opacity="0.16" stroke="url(#gg)" stroke-width="3"/>`,
      `<polygon points="80,32 122,104 38,104" fill="none" stroke="${primaryColor}" stroke-opacity="0.55" stroke-width="1.5"/>`,
      `<polygon points="80,128 122,56 38,56" fill="none" stroke="${secondaryColor}" stroke-opacity="0.55" stroke-width="1.5"/>`,
      `<circle cx="80" cy="80" r="30" fill="#0D0F14" stroke="url(#gg)" stroke-width="2"/>`,
      `<text x="80" y="91" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="30" font-weight="800" fill="#FFFFFF" letter-spacing="1.5">${safeInitials}</text>`,
      `</svg>`,
    ].join('');
  }

  return {
    initials,
    style,
    primaryColor,
    secondaryColor,
    accentColor,
    fontPairing,
    logoSvg,
    logoDataUri: toSvgDataUri(logoSvg),
    faviconSvg,
    faviconDataUri: toSvgDataUri(faviconSvg),
  };
}

// ---------------------------------------------------------------------------
// WCAG 2.2 Color Science & Accessible Brand Token Compiler (0 AI tokens)
// ---------------------------------------------------------------------------

export function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  const cleaned = (hex || '').trim().replace(/^#/, '');
  const expanded =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) return null;
  return {
    r: parseInt(expanded.slice(0, 2), 16),
    g: parseInt(expanded.slice(2, 4), 16),
    b: parseInt(expanded.slice(4, 6), 16),
  };
}

function srgbChannelToLinear(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** W3C WCAG 2.2 relative luminance L in [0, 1]. */
export function computeRelativeLuminance(hex: string): number | null {
  const rgb = parseHexColor(hex);
  if (!rgb) return null;
  const r = srgbChannelToLinear(rgb.r);
  const g = srgbChannelToLinear(rgb.g);
  const b = srgbChannelToLinear(rgb.b);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** W3C WCAG 2.2 contrast ratio in [1, 21]. */
export function computeContrastRatio(hexA: string, hexB: string): number | null {
  const lA = computeRelativeLuminance(hexA);
  const lB = computeRelativeLuminance(hexB);
  if (lA === null || lB === null) return null;
  const lighter = Math.max(lA, lB);
  const darker = Math.min(lA, lB);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface AccessibleBrandTokens {
  primaryColor: string;
  onPrimaryText: '#FFFFFF' | '#0C0A09';
  contrastOnPrimary: number;
  contrastOnLightSurface: number;
  contrastOnDarkSurface: number;
  wcagRatingOnPrimary: 'AAA' | 'AA' | 'AA_LARGE' | 'FAIL';
  recommendedSurfaceMode: 'dark' | 'light';
}

export function deriveAccessibleBrandTokens(primaryHex: string): AccessibleBrandTokens {
  const normalized = parseHexColor(primaryHex) ? primaryHex.trim().toUpperCase() : '#F97316';
  const onWhite = computeContrastRatio(normalized, '#FFFFFF') ?? 1;
  const onDark = computeContrastRatio(normalized, '#0C0A09') ?? 1;
  const useWhiteText = onWhite >= onDark;
  const bestContrast = Number(Math.max(onWhite, onDark).toFixed(2));
  const wcagRatingOnPrimary: AccessibleBrandTokens['wcagRatingOnPrimary'] =
    bestContrast >= 7 ? 'AAA' : bestContrast >= 4.5 ? 'AA' : bestContrast >= 3 ? 'AA_LARGE' : 'FAIL';

  return {
    primaryColor: normalized,
    onPrimaryText: useWhiteText ? '#FFFFFF' : '#0C0A09',
    contrastOnPrimary: bestContrast,
    contrastOnLightSurface: Number(onWhite.toFixed(2)),
    contrastOnDarkSurface: Number(onDark.toFixed(2)),
    wcagRatingOnPrimary,
    recommendedSurfaceMode: onDark >= onWhite ? 'dark' : 'light',
  };
}

