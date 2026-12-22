import { Logger as __KfNfLogger } from '@nestjs/common';
import { isIP } from 'node:net';
import { ServiceUnavailableException } from '@nestjs/common';
import { isNonPublicAddress } from '../../core/security/outbound-address';
import type { BrandMediaGuardrails, ConnectorExecutionMode, ConnectorHubConnectionState, ConnectorHubPolicy, ConnectorProviderBlueprint, ConnectorRefreshPriority, ConnectorTokenHealth, MediaBridgeTargetFormat } from './connector-hub.types';

export const __kfNfLogger = new __KfNfLogger('NonFatalError');

export const CONNECTOR_HUB_ENV_TOKEN = 'CONNECTOR_HUB_ENV_SOURCE';

export const DEFAULT_PROACTIVE_REFRESH_LEAD_MINUTES = 60;

export const URGENT_REFRESH_WINDOW_MINUTES = 15;

export const MIN_REFRESH_LEAD_MINUTES = 5;

export const MAX_REFRESH_LEAD_MINUTES = 1440;

export const MAX_TEXT_FIELD_LENGTH = 5000;

export const MAX_PALETTE_COLORS = 32;

export const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;

export function hasControlOrSpace(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 32 || code === 127 || /\s/.test(value[i])) {
      return true;
    }
  }
  return false;
}

export function stripControlOrSpace(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    out += code <= 32 || code === 127 ? ' ' : value[i];
  }
  return out;
}

export const INVISIBLE_UNICODE_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;

export const COMBINING_MARKS_RE = /\p{Mn}/gu;

export const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const CONNECTOR_PROVIDER_BLUEPRINTS: readonly ConnectorProviderBlueprint[] = [
  {
    providerKey: 'google_suite',
    name: 'Google Workspace (Gmail & Calendar)',
    category: 'google',
    storageSource: 'integration',
    requiredEnvVarGroups: [['GOOGLE_CLIENT_ID'], ['GOOGLE_CLIENT_SECRET']],
    requiredScopes: [
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/calendar.events',
    ],
    pkceEnforced: true,
    oauthLaunchPath: '/api/calendar/google/auth-url',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'google_drive',
    name: 'Google Drive (Media Bridge)',
    category: 'google',
    storageSource: 'integration',
    requiredEnvVarGroups: [['GOOGLE_CLIENT_ID'], ['GOOGLE_CLIENT_SECRET']],
    requiredScopes: ['https://www.googleapis.com/auth/drive.readonly'],
    pkceEnforced: true,
    oauthLaunchPath: '/api/google-drive/auth-url',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'google_meet',
    name: 'Google Meet (Meeting Secretary Ingestion)',
    category: 'google',
    storageSource: 'integration',
    requiredEnvVarGroups: [['GOOGLE_CLIENT_ID'], ['GOOGLE_CLIENT_SECRET']],
    requiredScopes: ['https://www.googleapis.com/auth/calendar.events'],
    pkceEnforced: true,
    oauthLaunchPath: '/api/calendar/google/auth-url',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'meta_instagram',
    name: 'Meta Instagram Business',
    category: 'social',
    storageSource: 'social',
    socialPlatform: 'INSTAGRAM',
    requiredEnvVarGroups: [
      ['META_APP_ID', 'FACEBOOK_APP_ID'],
      ['META_APP_SECRET', 'FACEBOOK_APP_SECRET'],
    ],
    requiredScopes: [
      'instagram_basic',
      'instagram_content_publish',
      'pages_show_list',
    ],
    pkceEnforced: true,
    oauthLaunchPath: '/api/social/oauth/meta/start',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'meta_facebook',
    name: 'Meta Facebook Pages',
    category: 'social',
    storageSource: 'social',
    socialPlatform: 'FACEBOOK',
    requiredEnvVarGroups: [
      ['META_APP_ID', 'FACEBOOK_APP_ID'],
      ['META_APP_SECRET', 'FACEBOOK_APP_SECRET'],
    ],
    requiredScopes: [
      'pages_manage_posts',
      'pages_read_engagement',
      'pages_show_list',
    ],
    pkceEnforced: true,
    oauthLaunchPath: '/api/social/oauth/meta/start',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'tiktok',
    name: 'TikTok for Business',
    category: 'social',
    storageSource: 'social',
    socialPlatform: 'TIKTOK',
    requiredEnvVarGroups: [['TIKTOK_CLIENT_KEY'], ['TIKTOK_CLIENT_SECRET']],
    requiredScopes: ['user.info.basic', 'video.publish'],
    pkceEnforced: true,
    oauthLaunchPath: '/api/social/oauth/tiktok/start',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'linkedin',
    name: 'LinkedIn Company Pages',
    category: 'social',
    storageSource: 'social',
    socialPlatform: 'LINKEDIN',
    requiredEnvVarGroups: [['LINKEDIN_CLIENT_ID'], ['LINKEDIN_CLIENT_SECRET']],
    requiredScopes: ['w_member_social', 'r_liteprofile'],
    pkceEnforced: true,
    oauthLaunchPath: '/api/social/oauth/linkedin/start',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'whatsapp',
    integrationKeyAliases: ['whatsapp_business'],
    name: 'WhatsApp Business Cloud',
    category: 'communication',
    storageSource: 'integration',
    requiredEnvVarGroups: [['WHATSAPP_ACCESS_TOKEN'], ['WHATSAPP_PHONE_NUMBER_ID']],
    requiredScopes: ['whatsapp_business_messaging'],
    pkceEnforced: false,
    oauthLaunchPath: '/api/whatsapp/connect',
    supportsRefresh: false,
    sandboxSupported: true,
  },
  {
    providerKey: 'shopify',
    name: 'Shopify Storefront Sync',
    category: 'commerce',
    storageSource: 'integration',
    requiredEnvVarGroups: [['SHOPIFY_API_KEY'], ['SHOPIFY_API_SECRET']],
    requiredScopes: ['read_products', 'read_orders'],
    pkceEnforced: false,
    oauthLaunchPath: '/api/shopify/oauth/start',
    supportsRefresh: false,
    sandboxSupported: true,
  },
  {
    providerKey: 'stripe',
    name: 'Stripe Payments',
    category: 'payment',
    storageSource: 'integration',
    requiredEnvVarGroups: [['STRIPE_SECRET_KEY']],
    requiredScopes: [],
    pkceEnforced: false,
    oauthLaunchPath: '/api/payments/stripe/connect',
    supportsRefresh: false,
    sandboxSupported: true,
  },
  {
    providerKey: 'wipay',
    name: 'WiPay Caribbean Gateway',
    category: 'payment',
    storageSource: 'integration',
    requiredEnvVarGroups: [['WIPAY_ACCOUNT_NUMBER'], ['WIPAY_API_KEY']],
    requiredScopes: [],
    pkceEnforced: false,
    oauthLaunchPath: '/api/payments/wipay/connect',
    supportsRefresh: false,
    sandboxSupported: true,
  },
];

export const BLUEPRINT_MAP = new Map<string, ConnectorProviderBlueprint>(
  CONNECTOR_PROVIDER_BLUEPRINTS.map((b) => [b.providerKey, b]),
);

export interface MediaFormatSpec {
  allowedMimeTypes: readonly string[];
  maxSizeBytes: number;
  minAspectRatio: number;
  maxAspectRatio: number;
  requiresDuration: boolean;
  maxDurationSeconds?: number;
}

export const MEDIA_FORMAT_SPECS: Readonly<Record<MediaBridgeTargetFormat, MediaFormatSpec>> = {
  meta_instagram_reel: {
    allowedMimeTypes: ['video/mp4', 'video/quicktime'],
    maxSizeBytes: 100 * 1024 * 1024,
    minAspectRatio: 0.5,
    maxAspectRatio: 0.65,
    requiresDuration: true,
    maxDurationSeconds: 90,
  },
  meta_instagram_carousel: {
    allowedMimeTypes: ['image/jpeg', 'image/png', 'video/mp4'],
    maxSizeBytes: 30 * 1024 * 1024,
    minAspectRatio: 0.78,
    maxAspectRatio: 1.95,
    requiresDuration: false,
    maxDurationSeconds: 60,
  },
  meta_facebook_post: {
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
    maxSizeBytes: 100 * 1024 * 1024,
    minAspectRatio: 0.5,
    maxAspectRatio: 2.0,
    requiresDuration: false,
    maxDurationSeconds: 240,
  },
  tiktok_video: {
    allowedMimeTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
    maxSizeBytes: 287 * 1024 * 1024,
    minAspectRatio: 0.5,
    maxAspectRatio: 0.65,
    requiresDuration: true,
    maxDurationSeconds: 180,
  },
  linkedin_post: {
    allowedMimeTypes: ['image/jpeg', 'image/png', 'video/mp4', 'application/pdf'],
    maxSizeBytes: 200 * 1024 * 1024,
    minAspectRatio: 0.5,
    maxAspectRatio: 2.4,
    requiresDuration: false,
    maxDurationSeconds: 600,
  },
  google_gbp_post: {
    allowedMimeTypes: ['image/jpeg', 'image/png'],
    maxSizeBytes: 5 * 1024 * 1024,
    minAspectRatio: 0.75,
    maxAspectRatio: 1.8,
    requiresDuration: false,
  },
};

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function truncateReflected(value: unknown, max = 64): string {
  if (typeof value !== 'string') return 'invalid';
  const cleaned = stripControlOrSpace(value).replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max)}...` : cleaned;
}

export function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function defaultPolicy(): ConnectorHubPolicy {
  return {
    version: 1,
    proactiveRefreshLeadMinutes: DEFAULT_PROACTIVE_REFRESH_LEAD_MINUTES,
    providerModes: {},
    brandMediaGuardrails: {
      prohibitedClaims: [],
      brandPaletteHexes: [],
      enforceBrandPalette: false,
    },
  };
}

export function normalizeClaimText(text: string): { spaced: string; compact: string } {
  const stripped = text
    .replace(INVISIBLE_UNICODE_RE, '')
    .normalize('NFKD')
    .replace(COMBINING_MARKS_RE, '')
    .normalize('NFKC')
    .replace(INVISIBLE_UNICODE_RE, '')
    .toLowerCase();
  const spaced = stripped
    .replace(/[^a-z0-9%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const compact = stripped.replace(/[^a-z0-9%]+/g, '');
  return { spaced, compact };
}

export function parseStoredPolicy(rawMeta: unknown): ConnectorHubPolicy {
  if (rawMeta === null || rawMeta === undefined) {
    return defaultPolicy();
  }
  if (!isPlainRecord(rawMeta)) {
    throw new ServiceUnavailableException(
      'Business metadata is corrupted; refusing fail-open connector hub fallback',
    );
  }
  const raw = rawMeta.connectorHubPolicy;
  if (raw === undefined || raw === null) {
    return defaultPolicy();
  }
  if (!isPlainRecord(raw)) {
    throw new ServiceUnavailableException(
      'Stored connectorHubPolicy is corrupted; refusing fail-open fallback',
    );
  }
  if (raw.version !== 1) {
    throw new ServiceUnavailableException(
      'Stored connectorHubPolicy.version is invalid; refusing fail-open fallback',
    );
  }
  if (raw.updatedAt !== undefined && typeof raw.updatedAt !== 'string') {
    throw new ServiceUnavailableException(
      'Stored connectorHubPolicy.updatedAt is corrupted',
    );
  }
  if (raw.updatedBy !== undefined && typeof raw.updatedBy !== 'string') {
    throw new ServiceUnavailableException(
      'Stored connectorHubPolicy.updatedBy is corrupted',
    );
  }

  const lead = raw.proactiveRefreshLeadMinutes;
  if (
    lead !== undefined &&
    (typeof lead !== 'number' ||
      !Number.isInteger(lead) ||
      lead < MIN_REFRESH_LEAD_MINUTES ||
      lead > MAX_REFRESH_LEAD_MINUTES)
  ) {
    throw new ServiceUnavailableException(
      'Stored connectorHubPolicy.proactiveRefreshLeadMinutes is invalid',
    );
  }

  const providerModes: Record<string, ConnectorExecutionMode> = {};
  if (raw.providerModes !== undefined) {
    if (!isPlainRecord(raw.providerModes)) {
      throw new ServiceUnavailableException(
        'Stored connectorHubPolicy.providerModes is corrupted',
      );
    }
    for (const [k, v] of Object.entries(raw.providerModes)) {
      if (FORBIDDEN_KEYS.has(k) || !BLUEPRINT_MAP.has(k)) {
        throw new ServiceUnavailableException(
          `Stored connectorHubPolicy.providerModes contains unknown provider "${truncateReflected(k)}"`,
        );
      }
      if (v !== 'SANDBOX' && v !== 'LIVE') {
        throw new ServiceUnavailableException(
          `Stored connectorHubPolicy.providerModes["${k}"] has invalid mode`,
        );
      }
      providerModes[k] = v;
    }
  }

  const brandMediaGuardrails: BrandMediaGuardrails = {
    prohibitedClaims: [],
    brandPaletteHexes: [],
    enforceBrandPalette: false,
  };
  if (raw.brandMediaGuardrails !== undefined) {
    if (!isPlainRecord(raw.brandMediaGuardrails)) {
      throw new ServiceUnavailableException(
        'Stored connectorHubPolicy.brandMediaGuardrails is corrupted',
      );
    }
    const g = raw.brandMediaGuardrails;
    if (g.prohibitedClaims !== undefined) {
      if (
        !Array.isArray(g.prohibitedClaims) ||
        g.prohibitedClaims.length > 100 ||
        !g.prohibitedClaims.every(
          (c) =>
            typeof c === 'string' &&
            normalizeClaimText(c).spaced.length > 0 &&
            c.length <= 200,
        )
      ) {
        throw new ServiceUnavailableException(
          'Stored brandMediaGuardrails.prohibitedClaims is corrupted',
        );
      }
      brandMediaGuardrails.prohibitedClaims = [...g.prohibitedClaims];
    }
    if (g.brandPaletteHexes !== undefined) {
      if (
        !Array.isArray(g.brandPaletteHexes) ||
        g.brandPaletteHexes.length > MAX_PALETTE_COLORS ||
        !g.brandPaletteHexes.every(
          (c) => typeof c === 'string' && HEX_COLOR_RE.test(c),
        )
      ) {
        throw new ServiceUnavailableException(
          'Stored brandMediaGuardrails.brandPaletteHexes is corrupted',
        );
      }
      brandMediaGuardrails.brandPaletteHexes = g.brandPaletteHexes.map((c) =>
        c.toUpperCase(),
      );
    }
    if (g.enforceBrandPalette !== undefined) {
      if (typeof g.enforceBrandPalette !== 'boolean') {
        throw new ServiceUnavailableException(
          'Stored brandMediaGuardrails.enforceBrandPalette is corrupted',
        );
      }
      brandMediaGuardrails.enforceBrandPalette = g.enforceBrandPalette;
    }
  }

  return {
    version: 1,
    proactiveRefreshLeadMinutes:
      typeof lead === 'number' ? lead : DEFAULT_PROACTIVE_REFRESH_LEAD_MINUTES,
    providerModes,
    brandMediaGuardrails,
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

export function parseScopes(raw: unknown): Set<string> {
  const scopes = new Set<string>();
  const addTokens = (val: string) => {
    for (const part of val.split(/[\s,]+/)) {
      const trimmed = part.trim();
      if (trimmed.length > 0) scopes.add(trimmed);
    }
  };
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string') addTokens(item);
    }
    return scopes;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (typeof item === 'string') addTokens(item);
          }
          return scopes;
        }
      } catch (__nfErr) { __kfNfLogger.warn(`[connector-hub.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
        // Fall through to delimiter parsing
      }
    }
    addTokens(trimmed);
  }
  return scopes;
}

export function parseExpiryMs(raw: unknown): {
  present: boolean;
  valid: boolean;
  ms: number | null;
} {
  if (raw === null || raw === undefined) {
    return { present: false, valid: true, ms: null };
  }
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms)
      ? { present: true, valid: true, ms }
      : { present: true, valid: false, ms: null };
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0
      ? { present: true, valid: true, ms: raw }
      : { present: true, valid: false, ms: null };
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms)
      ? { present: true, valid: true, ms }
      : { present: true, valid: false, ms: null };
  }
  return { present: true, valid: false, ms: null };
}

export function normalizeConnectionStatus(raw: unknown): ConnectorHubConnectionState {
  if (typeof raw !== 'string') return 'disconnected';
  const upper = raw.trim().toUpperCase();
  if (upper === 'CONNECTED') return 'connected';
  if (upper === 'EXPIRED') return 'expired';
  if (upper === 'ERROR' || upper === 'NEEDS_ATTENTION') return 'error';
  return 'disconnected';
}

export function hasNonEmptyStringField(
  obj: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) return true;
  }
  return false;
}

export function isBlockedSsrfHost(rawHost: string): boolean {
  const unbracketed = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!unbracketed) return true;

  // Strip trailing DNS root dots (e.g. "localhost.", "metadata.google.internal.")
  const normalized = unbracketed.replace(/\.+$/, '');
  if (!normalized) return true;

  if (
    normalized === 'localhost' ||
    normalized.endsWith('.localhost') ||
    normalized.endsWith('.local') ||
    normalized.endsWith('.internal') ||
    normalized.endsWith('.localdomain')
  ) {
    return true;
  }

  // Canonical Node net.BlockList check (IPv4 + IPv6 private/loopback/metadata/NAT64/6to4/Teredo/SIIT/multicast)
  if (isIP(normalized) !== 0) {
    return isNonPublicAddress(normalized);
  }

  // Block integer/hex/octal obfuscated IP strings and single-label internal hostnames (e.g. "redis", "db", "metadata")
  if (/^(0x[0-9a-f]+|\d+)$/i.test(normalized) || !normalized.includes('.')) {
    return true;
  }

  return false;
}

export interface EvaluatedSingleConnection {
  connectionId: string | null;
  connectionStatus: ConnectorHubConnectionState;
  tokenHealth: ConnectorTokenHealth;
  tokenExpiresAt: string | null;
  minutesRemaining: number | null;
  hasRefreshToken: boolean;
  missingRequiredScopes: string[];
  refreshPriority: ConnectorRefreshPriority;
}
