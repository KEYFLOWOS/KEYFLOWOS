/**
 * Deterministic Social Platform Spec, Pre-Publish Validator & UTM Attribution Compiler
 *
 * LC-D40a: Pure computational rule/spec enforcement across Facebook, Instagram, LinkedIn,
 * X/Twitter, and TikTok — zero AI tokens, zero external dependencies.
 */

export type SupportedSocialPlatform = 'FACEBOOK' | 'INSTAGRAM' | 'LINKEDIN' | 'TWITTER' | 'TIKTOK';

export interface SocialPlatformSpec {
  platform: SupportedSocialPlatform;
  maxChars: number;
  urlWeightedLength?: number; // X/Twitter counts every https?:// URL as 23 chars via t.co
  maxHashtags: number;
  recommendedHashtags: [number, number];
  requiresMedia: boolean;
  allowsVideo: boolean;
  allowsImage: boolean;
  maxMediaCount: number;
}

export const SOCIAL_PLATFORM_SPECS: Readonly<Record<SupportedSocialPlatform, SocialPlatformSpec>> = Object.freeze({
  FACEBOOK: {
    platform: 'FACEBOOK',
    maxChars: 63_206,
    maxHashtags: 30,
    recommendedHashtags: [1, 3],
    requiresMedia: false,
    allowsVideo: true,
    allowsImage: true,
    maxMediaCount: 10,
  },
  INSTAGRAM: {
    platform: 'INSTAGRAM',
    maxChars: 2_200,
    maxHashtags: 30,
    recommendedHashtags: [3, 8],
    requiresMedia: true,
    allowsVideo: true,
    allowsImage: true,
    maxMediaCount: 10,
  },
  LINKEDIN: {
    platform: 'LINKEDIN',
    maxChars: 3_000,
    maxHashtags: 15,
    recommendedHashtags: [3, 5],
    requiresMedia: false,
    allowsVideo: true,
    allowsImage: true,
    maxMediaCount: 9,
  },
  TWITTER: {
    platform: 'TWITTER',
    maxChars: 280,
    urlWeightedLength: 23,
    maxHashtags: 6,
    recommendedHashtags: [1, 2],
    requiresMedia: false,
    allowsVideo: true,
    allowsImage: true,
    maxMediaCount: 4,
  },
  TIKTOK: {
    platform: 'TIKTOK',
    maxChars: 2_200,
    maxHashtags: 15,
    recommendedHashtags: [3, 5],
    requiresMedia: true,
    allowsVideo: true,
    allowsImage: true,
    maxMediaCount: 35,
  },
});

const URL_RE = /https?:\/\/[^\s<>()]+/gi;
const HASHTAG_RE = /(?:^|[\s\n])#([a-zA-Z0-9_\p{L}]+)/gu;
const VIDEO_EXT_RE = /\.(mp4|mov|avi|webm)(?:$|[?#])/i;
const IMAGE_EXT_RE = /\.(jpg|jpeg|png|gif|webp)(?:$|[?#])/i;

export function countWeightedSocialChars(content: string, platform: SupportedSocialPlatform): number {
  const spec = SOCIAL_PLATFORM_SPECS[platform];
  if (!spec.urlWeightedLength) {
    return Array.from(content).length;
  }
  const normalized = content.replace(URL_RE, 'x'.repeat(spec.urlWeightedLength));
  return Array.from(normalized).length;
}

export function extractHashtags(content: string): string[] {
  const out: string[] = [];
  for (const m of content.matchAll(HASHTAG_RE)) {
    if (m[1]) out.push(m[1]);
  }
  return out;
}

export interface SocialValidationIssue {
  code: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface SocialPostValidationResult {
  platform: string;
  valid: boolean;
  weightedCharCount: number;
  maxChars: number;
  hashtagCount: number;
  mediaCount: number;
  issues: SocialValidationIssue[];
}

export function validateSocialPostForPlatform(
  rawPlatform: string,
  content: string,
  mediaUrls: string[] = [],
): SocialPostValidationResult {
  const platformKey = rawPlatform.trim().toUpperCase() as SupportedSocialPlatform;
  const spec = SOCIAL_PLATFORM_SPECS[platformKey];
  const cleanContent = (content ?? '').trim();
  const cleanMedia = (mediaUrls ?? []).map((u) => u.trim()).filter(Boolean);

  if (!spec) {
    return {
      platform: platformKey,
      valid: false,
      weightedCharCount: Array.from(cleanContent).length,
      maxChars: 0,
      hashtagCount: extractHashtags(cleanContent).length,
      mediaCount: cleanMedia.length,
      issues: [{ code: 'UNSUPPORTED_PLATFORM', severity: 'error', message: `Unsupported social platform "${rawPlatform}"` }],
    };
  }

  const issues: SocialValidationIssue[] = [];
  const weightedCharCount = countWeightedSocialChars(cleanContent, platformKey);
  const hashtags = extractHashtags(cleanContent);

  if (!cleanContent && cleanMedia.length === 0) {
    issues.push({ code: 'EMPTY_POST', severity: 'error', message: 'Post must contain text or media.' });
  }

  if (weightedCharCount > spec.maxChars) {
    issues.push({
      code: 'CHAR_LIMIT_EXCEEDED',
      severity: 'error',
      message: `${platformKey} limit is ${spec.maxChars} characters (post is ${weightedCharCount}, over by ${weightedCharCount - spec.maxChars}).`,
    });
  }

  if (spec.requiresMedia && cleanMedia.length === 0) {
    issues.push({
      code: 'MEDIA_REQUIRED',
      severity: 'error',
      message: `${platformKey} requires at least one public image or video URL; text-only posts are rejected by ${platformKey}.`,
    });
  }

  if (cleanMedia.length > spec.maxMediaCount) {
    issues.push({
      code: 'MEDIA_COUNT_EXCEEDED',
      severity: 'error',
      message: `${platformKey} allows at most ${spec.maxMediaCount} media attachment(s) (got ${cleanMedia.length}).`,
    });
  }

  if (platformKey === 'TIKTOK' && cleanMedia.length > 0) {
    const hasSupported = cleanMedia.some((u) => VIDEO_EXT_RE.test(u) || IMAGE_EXT_RE.test(u));
    if (!hasSupported) {
      issues.push({
        code: 'TIKTOK_UNSUPPORTED_MEDIA',
        severity: 'error',
        message: 'TikTok requires a supported video (.mp4/.mov/.webm) or photo (.jpg/.jpeg/.png/.webp) URL.',
      });
    }
  }

  for (const url of cleanMedia) {
    if (!/^https?:\/\//i.test(url)) {
      issues.push({
        code: 'INVALID_MEDIA_URL',
        severity: 'error',
        message: `Media URL must be a public http(s) URL: "${url.slice(0, 60)}"`,
      });
    }
  }

  if (hashtags.length > spec.maxHashtags) {
    issues.push({
      code: 'HASHTAG_LIMIT_EXCEEDED',
      severity: 'error',
      message: `${platformKey} allows at most ${spec.maxHashtags} hashtags (found ${hashtags.length}).`,
    });
  } else if (hashtags.length > spec.recommendedHashtags[1]) {
    issues.push({
      code: 'HASHTAG_DENSITY_HIGH',
      severity: 'warning',
      message: `${platformKey} performs best with ${spec.recommendedHashtags[0]}–${spec.recommendedHashtags[1]} hashtags (found ${hashtags.length}).`,
    });
  }

  return {
    platform: platformKey,
    valid: !issues.some((i) => i.severity === 'error'),
    weightedCharCount,
    maxChars: spec.maxChars,
    hashtagCount: hashtags.length,
    mediaCount: cleanMedia.length,
    issues,
  };
}

export function validateSocialPostBatch(
  platforms: string[],
  content: string,
  mediaUrls: string[] = [],
): {
  allValid: boolean;
  results: SocialPostValidationResult[];
} {
  const unique = Array.from(new Set(platforms.map((p) => p.trim().toUpperCase()).filter(Boolean)));
  const results = unique.map((p) => validateSocialPostForPlatform(p, content, mediaUrls));
  return {
    allValid: results.every((r) => r.valid),
    results,
  };
}

export interface UtmParamsInput {
  baseUrl: string;
  source: string;
  medium?: string;
  campaign: string;
  content?: string;
  term?: string;
}

function slugUtmValue(v: string): string {
  let s = v.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '_');
  while (s.startsWith('_')) s = s.slice(1);
  while (s.endsWith('_')) s = s.slice(0, -1);
  return s.slice(0, 80);
}

/**
 * Deterministically appends canonical, lowercase UTM attribution parameters to any http(s) URL.
 */
export function buildUtmUrl(input: UtmParamsInput): string {
  const raw = input.baseUrl.trim();
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const parsed = new URL(withScheme);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('UTM builder only accepts http:// or https:// URLs');
  }
  const source = slugUtmValue(input.source);
  const medium = slugUtmValue(input.medium || 'social');
  const campaign = slugUtmValue(input.campaign);
  if (!source || !campaign) {
    throw new Error('utm_source and utm_campaign are required');
  }
  parsed.searchParams.set('utm_source', source);
  parsed.searchParams.set('utm_medium', medium);
  parsed.searchParams.set('utm_campaign', campaign);
  if (input.content && slugUtmValue(input.content)) {
    parsed.searchParams.set('utm_content', slugUtmValue(input.content));
  }
  if (input.term && slugUtmValue(input.term)) {
    parsed.searchParams.set('utm_term', slugUtmValue(input.term));
  }
  return parsed.toString();
}

export interface CadenceSlot {
  platform: SupportedSocialPlatform;
  isoUtc: string;
  dayOfWeek: string;
  hourUtc: number;
}

const DEFAULT_PEAK_HOURS_UTC: Record<SupportedSocialPlatform, number[]> = {
  LINKEDIN: [13, 15, 17],
  TWITTER: [14, 17, 20],
  INSTAGRAM: [15, 18, 21],
  FACEBOOK: [14, 18, 20],
  TIKTOK: [16, 19, 22],
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * Deterministically spaces scheduled social posts across peak engagement windows without collisions.
 */
export function computeOptimalPostingSlots(
  platforms: SupportedSocialPlatform[],
  postsPerPlatform = 3,
  startFromUtc: Date = new Date(),
): CadenceSlot[] {
  const count = Math.max(1, Math.min(21, Math.round(postsPerPlatform)));
  const slots: CadenceSlot[] = [];
  const baseDay = new Date(Date.UTC(startFromUtc.getUTCFullYear(), startFromUtc.getUTCMonth(), startFromUtc.getUTCDate() + 1, 0, 0, 0));

  platforms.forEach((platform, pIdx) => {
    const hours = DEFAULT_PEAK_HOURS_UTC[platform] ?? [15, 18, 20];
    for (let i = 0; i < count; i += 1) {
      const dayOffset = Math.floor(i * 2) + (pIdx % 2);
      const hour = hours[i % hours.length];
      const dt = new Date(baseDay.getTime() + dayOffset * 86_400_000 + hour * 3_600_000);
      slots.push({
        platform,
        isoUtc: dt.toISOString(),
        dayOfWeek: DAY_NAMES[dt.getUTCDay()],
        hourUtc: hour,
      });
    }
  });

  return slots.sort((a, b) => a.isoUtc.localeCompare(b.isoUtc));
}
