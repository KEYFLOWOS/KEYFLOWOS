import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { isIP } from 'node:net';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { lockBusinessMeta } from '../../core/prisma/business-meta';
import { isNonPublicAddress } from '../../core/security/outbound-address';
import type {
  BrandMediaGuardrails,
  ConnectorExecutionMode,
  ConnectorHubConnectionState,
  ConnectorHubPolicy,
  ConnectorHubReadinessReport,
  ConnectorProviderBlueprint,
  ConnectorReadinessEntry,
  ConnectorRefreshPlan,
  ConnectorRefreshPlanItem,
  ConnectorRefreshPriority,
  ConnectorTokenHealth,
  MediaBridgeTargetFormat,
  MediaBridgeValidationInput,
  MediaBridgeValidationResult,
  MediaBridgeViolation,
  UpdateBrandMediaGuardrailsInput,
} from './connector-hub.types';

export const CONNECTOR_HUB_ENV_TOKEN = 'CONNECTOR_HUB_ENV_SOURCE';

const DEFAULT_PROACTIVE_REFRESH_LEAD_MINUTES = 60;
const URGENT_REFRESH_WINDOW_MINUTES = 15;
const MIN_REFRESH_LEAD_MINUTES = 5;
const MAX_REFRESH_LEAD_MINUTES = 1440;
const MAX_TEXT_FIELD_LENGTH = 5000;
const MAX_PALETTE_COLORS = 32;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;
function hasControlOrSpace(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 32 || code === 127 || /\s/.test(value[i])) {
      return true;
    }
  }
  return false;
}
function stripControlOrSpace(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    out += code <= 32 || code === 127 ? ' ' : value[i];
  }
  return out;
}
const INVISIBLE_UNICODE_RE = /[\p{Cf}\u034F\uFE00-\uFE0F]/gu;
const COMBINING_MARKS_RE = /\p{Mn}/gu;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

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

const BLUEPRINT_MAP = new Map<string, ConnectorProviderBlueprint>(
  CONNECTOR_PROVIDER_BLUEPRINTS.map((b) => [b.providerKey, b]),
);

interface MediaFormatSpec {
  allowedMimeTypes: readonly string[];
  maxSizeBytes: number;
  minAspectRatio: number;
  maxAspectRatio: number;
  requiresDuration: boolean;
  maxDurationSeconds?: number;
}

const MEDIA_FORMAT_SPECS: Readonly<Record<MediaBridgeTargetFormat, MediaFormatSpec>> = {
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

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function truncateReflected(value: unknown, max = 64): string {
  if (typeof value !== 'string') return 'invalid';
  const cleaned = stripControlOrSpace(value).replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max)}...` : cleaned;
}

function compareAscii(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function defaultPolicy(): ConnectorHubPolicy {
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

function normalizeClaimText(text: string): { spaced: string; compact: string } {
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

function parseStoredPolicy(rawMeta: unknown): ConnectorHubPolicy {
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

function parseScopes(raw: unknown): Set<string> {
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

function parseExpiryMs(raw: unknown): {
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

function normalizeConnectionStatus(raw: unknown): ConnectorHubConnectionState {
  if (typeof raw !== 'string') return 'disconnected';
  const upper = raw.trim().toUpperCase();
  if (upper === 'CONNECTED') return 'connected';
  if (upper === 'EXPIRED') return 'expired';
  if (upper === 'ERROR' || upper === 'NEEDS_ATTENTION') return 'error';
  return 'disconnected';
}

function hasNonEmptyStringField(
  obj: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) return true;
  }
  return false;
}

function isBlockedSsrfHost(rawHost: string): boolean {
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

interface EvaluatedSingleConnection {
  connectionId: string | null;
  connectionStatus: ConnectorHubConnectionState;
  tokenHealth: ConnectorTokenHealth;
  tokenExpiresAt: string | null;
  minutesRemaining: number | null;
  hasRefreshToken: boolean;
  missingRequiredScopes: string[];
  refreshPriority: ConnectorRefreshPriority;
}

@Injectable()
export class ConnectorHubService {
  private readonly env: Record<string, string | undefined>;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional()
    @Inject(CONNECTOR_HUB_ENV_TOKEN)
    envSource?: Record<string, string | undefined>,
  ) {
    this.env = envSource ?? process.env;
  }

  private resolveNowMs(nowMs?: number): number {
    if (nowMs === undefined) return Date.now();
    if (typeof nowMs !== 'number' || !Number.isFinite(nowMs) || nowMs <= 0) {
      throw new BadRequestException('nowMs must be a positive finite timestamp');
    }
    return nowMs;
  }

  private assertActorId(actorId: string): string {
    if (typeof actorId !== 'string' || actorId.trim().length === 0) {
      throw new BadRequestException('actorId must be a non-empty string');
    }
    return actorId.trim();
  }

  async getPolicy(businessId: string): Promise<ConnectorHubPolicy> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { id: true, metaData: true },
    });
    if (!business) {
      throw new NotFoundException(`Business "${businessId}" not found`);
    }
    return parseStoredPolicy(business.metaData);
  }

  private evaluateSingleConnection(
    blueprint: ConnectorProviderBlueprint,
    policy: ConnectorHubPolicy,
    nowMs: number,
    row: Record<string, unknown>,
  ): EvaluatedSingleConnection {
    let connectionId: string | null;
    let connectionStatus: ConnectorHubConnectionState;
    let grantedScopes: Set<string>;
    let expiry: { present: boolean; valid: boolean; ms: number | null };
    let hasRefreshToken: boolean;
    let hasCredential: boolean;

    if (blueprint.storageSource === 'social') {
      connectionId = typeof row.id === 'string' ? row.id : null;
      connectionStatus = normalizeConnectionStatus(row.status);
      grantedScopes = parseScopes(row.scopes);
      expiry = parseExpiryMs(row.expiresAt);
      hasRefreshToken =
        blueprint.supportsRefresh &&
        typeof row.refreshToken === 'string' &&
        row.refreshToken.trim().length > 0;
      hasCredential = typeof row.token === 'string' && row.token.trim().length > 0;
    } else {
      connectionId = typeof row.id === 'string' ? row.id : null;
      connectionStatus = normalizeConnectionStatus(row.status);
      grantedScopes = parseScopes(row.scopes);
      const authData = isPlainRecord(row.authData) ? row.authData : {};
      expiry = parseExpiryMs(authData.expiresAt);
      hasRefreshToken =
        blueprint.supportsRefresh &&
        typeof authData.refreshToken === 'string' &&
        authData.refreshToken.trim().length > 0;
      const hasAuthDataRef =
        typeof row.authDataRef === 'string' && row.authDataRef.trim().length > 0;
      hasCredential =
        hasAuthDataRef ||
        hasNonEmptyStringField(authData, [
          'accessToken',
          'apiKey',
          'secretKey',
          'apiToken',
          'token',
        ]);
    }

    const missingRequiredScopes = blueprint.requiredScopes.filter(
      (s) => !grantedScopes.has(s),
    );

    let tokenHealth: ConnectorTokenHealth;
    let minutesRemaining: number | null = null;
    let refreshPriority: ConnectorRefreshPriority = 'none';

    if (connectionStatus === 'disconnected') {
      tokenHealth = blueprint.supportsRefresh ? 'missing' : 'not_applicable';
    } else if (!hasCredential) {
      // Fail-closed: missing or blank credential ALWAYS blocks LIVE promotion
      tokenHealth = 'missing';
      refreshPriority = 'reconnect_required';
    } else if (connectionStatus === 'expired') {
      tokenHealth = 'expired';
      refreshPriority =
        blueprint.supportsRefresh && hasRefreshToken ? 'urgent' : 'reconnect_required';
    } else if (connectionStatus === 'error') {
      tokenHealth = 'expired';
      refreshPriority = 'reconnect_required';
    } else if (!expiry.valid) {
      tokenHealth = 'expired';
      refreshPriority = 'reconnect_required';
    } else if (!blueprint.supportsRefresh && !expiry.present) {
      tokenHealth = 'valid';
    } else if (expiry.ms !== null) {
      const remainingMs = expiry.ms - nowMs;
      minutesRemaining = Math.floor(remainingMs / 60_000);
      const leadWindowMs = policy.proactiveRefreshLeadMinutes * 60_000;
      const urgentWindowMs = URGENT_REFRESH_WINDOW_MINUTES * 60_000;

      if (remainingMs <= 0) {
        tokenHealth = 'expired';
        refreshPriority =
          blueprint.supportsRefresh && hasRefreshToken
            ? 'urgent'
            : 'reconnect_required';
      } else if (remainingMs <= leadWindowMs) {
        tokenHealth = 'expiring_soon';
        if (!blueprint.supportsRefresh || !hasRefreshToken) {
          refreshPriority = 'reconnect_required';
        } else if (remainingMs <= urgentWindowMs) {
          refreshPriority = 'urgent';
        } else {
          refreshPriority = 'scheduled';
        }
      } else {
        tokenHealth = 'valid';
      }
    } else {
      tokenHealth = 'valid';
    }

    return {
      connectionId,
      connectionStatus,
      tokenHealth,
      tokenExpiresAt:
        expiry.valid && expiry.ms !== null
          ? new Date(expiry.ms).toISOString()
          : null,
      minutesRemaining,
      hasRefreshToken,
      missingRequiredScopes,
      refreshPriority,
    };
  }

  private evaluateProviderEntries(
    blueprint: ConnectorProviderBlueprint,
    policy: ConnectorHubPolicy,
    nowMs: number,
    rows: Array<Record<string, unknown>>,
  ): {
    entry: ConnectorReadinessEntry;
    evaluatedRows: EvaluatedSingleConnection[];
  } {
    const missingEnvVars: string[] = [];
    for (const group of blueprint.requiredEnvVarGroups) {
      const satisfied = group.some((envKey) => {
        const val = this.env[envKey];
        return typeof val === 'string' && val.trim().length > 0;
      });
      if (!satisfied) {
        missingEnvVars.push(group[0]);
      }
    }
    const envConfigured = missingEnvVars.length === 0;
    const executionMode: ConnectorExecutionMode =
      policy.providerModes[blueprint.providerKey] ?? 'SANDBOX';

    const evaluatedRows = rows.map((row) =>
      this.evaluateSingleConnection(blueprint, policy, nowMs, row),
    );

    const priorityRank: Record<ConnectorRefreshPriority, number> = {
      none: 0,
      scheduled: 1,
      urgent: 2,
      reconnect_required: 3,
    };
    const healthRank: Record<ConnectorTokenHealth, number> = {
      not_applicable: 0,
      valid: 1,
      expiring_soon: 2,
      missing: 3,
      expired: 4,
    };

    const connectedRows = evaluatedRows.filter(
      (r) => r.connectionStatus === 'connected',
    );
    const activeOrBrokenRows = evaluatedRows.filter(
      (r) => r.connectionStatus !== 'disconnected',
    );

    let connectionStatus: ConnectorHubConnectionState = 'disconnected';
    let tokenHealth: ConnectorTokenHealth = blueprint.supportsRefresh
      ? 'missing'
      : 'not_applicable';
    let tokenExpiresAt: string | null = null;
    let hasRefreshToken = false;
    let missingRequiredScopes: string[] = [...blueprint.requiredScopes];
    let refreshPriority: ConnectorRefreshPriority = 'none';

    if (activeOrBrokenRows.length > 0) {
      // Fail-closed aggregation across all non-disconnected accounts on this provider
      const hasError = activeOrBrokenRows.some((r) => r.connectionStatus === 'error');
      const hasExpired = activeOrBrokenRows.some(
        (r) => r.connectionStatus === 'expired',
      );
      if (hasError) connectionStatus = 'error';
      else if (hasExpired) connectionStatus = 'expired';
      else connectionStatus = 'connected';

      // Worst token health & refresh priority across all active/broken accounts
      tokenHealth = activeOrBrokenRows.reduce<ConnectorTokenHealth>(
        (worst, cur) =>
          healthRank[cur.tokenHealth] > healthRank[worst] ? cur.tokenHealth : worst,
        activeOrBrokenRows[0].tokenHealth,
      );
      refreshPriority = activeOrBrokenRows.reduce<ConnectorRefreshPriority>(
        (worst, cur) =>
          priorityRank[cur.refreshPriority] > priorityRank[worst]
            ? cur.refreshPriority
            : worst,
        'none',
      );

      // Earliest expiry across active accounts
      const sortedExpiries = activeOrBrokenRows
        .map((r) => r.tokenExpiresAt)
        .filter((x): x is string => x !== null)
        .sort(compareAscii);
      tokenExpiresAt = sortedExpiries[0] ?? null;

      // Refresh token present only if all active accounts hold one
      hasRefreshToken = activeOrBrokenRows.every((r) => r.hasRefreshToken);

      // Union of missing required scopes across active accounts (fail closed)
      const missingSet = new Set<string>();
      for (const r of activeOrBrokenRows) {
        for (const s of r.missingRequiredScopes) missingSet.add(s);
      }
      missingRequiredScopes = blueprint.requiredScopes.filter((s) =>
        missingSet.has(s),
      );
    }

    const liveBlockReasons: string[] = [];
    if (!envConfigured) {
      liveBlockReasons.push(
        `Missing required server environment configuration: ${missingEnvVars.join(', ')}`,
      );
    }
    if (connectionStatus !== 'connected' || connectedRows.length === 0) {
      liveBlockReasons.push(
        `Provider connection is "${connectionStatus}" (must be "connected")`,
      );
    }
    if (tokenHealth === 'expired' || tokenHealth === 'missing') {
      liveBlockReasons.push(
        `Provider token health is "${tokenHealth}" (valid non-expired credential required)`,
      );
    }
    if (refreshPriority === 'reconnect_required') {
      liveBlockReasons.push(
        'Provider requires OAuth reconnection before LIVE promotion (missing refresh capability or unhealthy token)',
      );
    }
    if (missingRequiredScopes.length > 0) {
      liveBlockReasons.push(
        `Missing required OAuth scopes: ${missingRequiredScopes.join(', ')}`,
      );
    }

    return {
      evaluatedRows,
      entry: {
        providerKey: blueprint.providerKey,
        name: blueprint.name,
        category: blueprint.category,
        envConfigured,
        missingEnvVars,
        connectionStatus,
        connectedAccountCount: connectedRows.length,
        executionMode,
        pkceEnforced: blueprint.pkceEnforced,
        oauthLaunchPath: blueprint.oauthLaunchPath,
        tokenHealth,
        tokenExpiresAt,
        hasRefreshToken,
        missingRequiredScopes,
        refreshPriority,
        canPromoteToLive: liveBlockReasons.length === 0,
        liveBlockReasons,
      },
    };
  }

  private collectRowsForBlueprint(
    blueprint: ConnectorProviderBlueprint,
    integrationRows: Array<Record<string, unknown>>,
    socialRows: Array<Record<string, unknown>>,
  ): Array<Record<string, unknown>> {
    if (blueprint.storageSource === 'social') {
      const target = blueprint.socialPlatform;
      if (!target) return [];
      return socialRows.filter(
        (r) => typeof r.platform === 'string' && r.platform.toUpperCase() === target,
      );
    }
    const keys = new Set<string>([
      blueprint.providerKey,
      ...(blueprint.integrationKeyAliases ?? []),
    ]);
    return integrationRows.filter(
      (r) => typeof r.providerKey === 'string' && keys.has(r.providerKey),
    );
  }

  async getHubReadiness(
    businessId: string,
    nowMs?: number,
  ): Promise<ConnectorHubReadinessReport> {
    const resolvedNow = this.resolveNowMs(nowMs);
    const [policy, integrationRows, socialRows] = await Promise.all([
      this.getPolicy(businessId),
      this.prisma.client.integrationConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.client.socialConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);

    const integrationList = integrationRows as unknown as Array<Record<string, unknown>>;
    const socialList = socialRows as unknown as Array<Record<string, unknown>>;

    const providers: ConnectorReadinessEntry[] = CONNECTOR_PROVIDER_BLUEPRINTS.map(
      (bp) =>
        this.evaluateProviderEntries(
          bp,
          policy,
          resolvedNow,
          this.collectRowsForBlueprint(bp, integrationList, socialList),
        ).entry,
    );

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      proactiveRefreshLeadMinutes: policy.proactiveRefreshLeadMinutes,
      summary: {
        totalProviders: providers.length,
        envConfiguredCount: providers.filter((p) => p.envConfigured).length,
        connectedCount: providers.filter((p) => p.connectionStatus === 'connected')
          .length,
        liveModeCount: providers.filter((p) => p.executionMode === 'LIVE').length,
        urgentRefreshCount: providers.filter((p) => p.refreshPriority === 'urgent')
          .length,
        reconnectRequiredCount: providers.filter(
          (p) => p.refreshPriority === 'reconnect_required',
        ).length,
      },
      providers,
    };
  }

  async setProviderMode(
    businessId: string,
    actorId: string,
    providerKey: string,
    mode: ConnectorExecutionMode,
    nowMs?: number,
  ): Promise<ConnectorHubPolicy> {
    const cleanActor = this.assertActorId(actorId);
    const resolvedNow = this.resolveNowMs(nowMs);
    if (
      typeof providerKey !== 'string' ||
      FORBIDDEN_KEYS.has(providerKey) ||
      !BLUEPRINT_MAP.has(providerKey)
    ) {
      throw new BadRequestException(
        `Unknown connector provider "${truncateReflected(providerKey)}"`,
      );
    }
    if (mode !== 'SANDBOX' && mode !== 'LIVE') {
      throw new BadRequestException('mode must be "SANDBOX" or "LIVE"');
    }

    const blueprint = BLUEPRINT_MAP.get(providerKey)!;
    if (mode === 'SANDBOX' && !blueprint.sandboxSupported) {
      throw new BadRequestException(
        `Provider "${blueprint.providerKey}" does not support SANDBOX mode`,
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const existingPolicy = parseStoredPolicy(business.metaData);

      // Evaluate LIVE promotion strictly INSIDE the locked transaction (closes TOCTOU)
      if (mode === 'LIVE') {
        let rows: Array<Record<string, unknown>>;
        if (blueprint.storageSource === 'social') {
          const socialClient =
            (tx as unknown as {
              socialConnection?: PrismaService['client']['socialConnection'];
            }).socialConnection ?? this.prisma.client.socialConnection;
          const allSocial = (await socialClient.findMany({
            where: { businessId },
            orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          })) as unknown as Array<Record<string, unknown>>;
          rows = this.collectRowsForBlueprint(blueprint, [], allSocial);
        } else {
          const integrationClient =
            (tx as unknown as {
              integrationConnection?: PrismaService['client']['integrationConnection'];
            }).integrationConnection ?? this.prisma.client.integrationConnection;
          const allIntegration = (await integrationClient.findMany({
            where: { businessId },
            orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          })) as unknown as Array<Record<string, unknown>>;
          rows = this.collectRowsForBlueprint(blueprint, allIntegration, []);
        }

        const evaluated = this.evaluateProviderEntries(
          blueprint,
          existingPolicy,
          resolvedNow,
          rows,
        ).entry;

        if (!evaluated.canPromoteToLive) {
          throw new BadRequestException(
            `Cannot promote "${blueprint.providerKey}" to LIVE mode: ${evaluated.liveBlockReasons.join('; ')}`,
          );
        }
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextPolicy: ConnectorHubPolicy = {
        ...existingPolicy,
        providerModes: {
          ...existingPolicy.providerModes,
          [providerKey]: mode,
        },
        updatedAt: new Date(resolvedNow).toISOString(),
        updatedBy: cleanActor,
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            connectorHubPolicy: nextPolicy,
          } as never,
        },
      });

      return nextPolicy;
    });
  }

  async updateBrandMediaGuardrails(
    businessId: string,
    actorId: string,
    input: UpdateBrandMediaGuardrailsInput,
    nowMs?: number,
  ): Promise<ConnectorHubPolicy> {
    const cleanActor = this.assertActorId(actorId);
    const resolvedNow = this.resolveNowMs(nowMs);
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Brand media guardrails payload must be an object');
    }
    if (
      input.proactiveRefreshLeadMinutes === undefined &&
      input.prohibitedClaims === undefined &&
      input.brandPaletteHexes === undefined &&
      input.enforceBrandPalette === undefined
    ) {
      throw new BadRequestException(
        'At least one brand media guardrail field must be provided',
      );
    }

    let cleanedLeadMinutes: number | undefined;
    if (input.proactiveRefreshLeadMinutes !== undefined) {
      const v = input.proactiveRefreshLeadMinutes;
      if (
        typeof v !== 'number' ||
        !Number.isInteger(v) ||
        v < MIN_REFRESH_LEAD_MINUTES ||
        v > MAX_REFRESH_LEAD_MINUTES
      ) {
        throw new BadRequestException(
          `proactiveRefreshLeadMinutes must be an integer between ${MIN_REFRESH_LEAD_MINUTES} and ${MAX_REFRESH_LEAD_MINUTES}`,
        );
      }
      cleanedLeadMinutes = v;
    }

    let cleanedClaims: string[] | undefined;
    if (input.prohibitedClaims !== undefined) {
      if (
        !Array.isArray(input.prohibitedClaims) ||
        input.prohibitedClaims.length > 100 ||
        !input.prohibitedClaims.every(
          (c) =>
            typeof c === 'string' &&
            normalizeClaimText(c).spaced.length > 0 &&
            c.length <= 200,
        )
      ) {
        throw new BadRequestException(
          'prohibitedClaims must be an array of up to 100 non-empty strings (<= 200 chars)',
        );
      }
      cleanedClaims = input.prohibitedClaims.map((c) => c.trim());
    }

    let cleanedPalette: string[] | undefined;
    if (input.brandPaletteHexes !== undefined) {
      if (
        !Array.isArray(input.brandPaletteHexes) ||
        input.brandPaletteHexes.length > MAX_PALETTE_COLORS ||
        !input.brandPaletteHexes.every(
          (c) => typeof c === 'string' && HEX_COLOR_RE.test(c.trim()),
        )
      ) {
        throw new BadRequestException(
          `brandPaletteHexes must be an array of up to ${MAX_PALETTE_COLORS} valid #RRGGBB hex colors`,
        );
      }
      cleanedPalette = input.brandPaletteHexes.map((c) => c.trim().toUpperCase());
    }

    let cleanedEnforcePalette: boolean | undefined;
    if (input.enforceBrandPalette !== undefined) {
      if (typeof input.enforceBrandPalette !== 'boolean') {
        throw new BadRequestException('enforceBrandPalette must be a boolean');
      }
      cleanedEnforcePalette = input.enforceBrandPalette;
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const existingPolicy = parseStoredPolicy(business.metaData);
      const nextPalette =
        cleanedPalette ?? existingPolicy.brandMediaGuardrails.brandPaletteHexes;
      const nextEnforcePalette =
        cleanedEnforcePalette ??
        existingPolicy.brandMediaGuardrails.enforceBrandPalette;

      if (nextEnforcePalette && nextPalette.length === 0) {
        throw new BadRequestException(
          'enforceBrandPalette=true requires at least one valid brandPaletteHexes color',
        );
      }

      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextPolicy: ConnectorHubPolicy = {
        ...existingPolicy,
        proactiveRefreshLeadMinutes:
          cleanedLeadMinutes ?? existingPolicy.proactiveRefreshLeadMinutes,
        brandMediaGuardrails: {
          prohibitedClaims:
            cleanedClaims ?? existingPolicy.brandMediaGuardrails.prohibitedClaims,
          brandPaletteHexes: nextPalette,
          enforceBrandPalette: nextEnforcePalette,
        },
        updatedAt: new Date(resolvedNow).toISOString(),
        updatedBy: cleanActor,
      };

      await tx.business.update({
        where: { id: businessId },
        data: {
          metaData: {
            ...existingMeta,
            connectorHubPolicy: nextPolicy,
          } as never,
        },
      });

      return nextPolicy;
    });
  }

  async planProactiveTokenRefresh(
    businessId: string,
    nowMs?: number,
  ): Promise<ConnectorRefreshPlan> {
    const resolvedNow = this.resolveNowMs(nowMs);
    const [policy, integrationRows, socialRows] = await Promise.all([
      this.getPolicy(businessId),
      this.prisma.client.integrationConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
      this.prisma.client.socialConnection.findMany({
        where: { businessId },
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      }),
    ]);

    const integrationList = integrationRows as unknown as Array<Record<string, unknown>>;
    const socialList = socialRows as unknown as Array<Record<string, unknown>>;

    const items: ConnectorRefreshPlanItem[] = [];
    for (const bp of CONNECTOR_PROVIDER_BLUEPRINTS) {
      const rows = this.collectRowsForBlueprint(bp, integrationList, socialList);
      const evaluated = this.evaluateProviderEntries(bp, policy, resolvedNow, rows);
      for (const single of evaluated.evaluatedRows) {
        if (single.connectionId && single.refreshPriority !== 'none') {
          items.push({
            providerKey: bp.providerKey,
            connectionId: single.connectionId,
            storageSource: bp.storageSource,
            priority: single.refreshPriority,
            tokenHealth: single.tokenHealth,
            tokenExpiresAt: single.tokenExpiresAt,
            minutesRemaining: single.minutesRemaining,
            hasRefreshToken: single.hasRefreshToken,
            recommendedAction:
              single.refreshPriority === 'reconnect_required'
                ? 'reconnect_oauth'
                : 'auto_refresh',
          });
        }
      }
    }

    const rank: Record<ConnectorRefreshPlanItem['priority'], number> = {
      urgent: 0,
      scheduled: 1,
      reconnect_required: 2,
    };

    items.sort((a, b) => {
      if (rank[a.priority] !== rank[b.priority]) {
        return rank[a.priority] - rank[b.priority];
      }
      const aMin = a.minutesRemaining ?? Number.POSITIVE_INFINITY;
      const bMin = b.minutesRemaining ?? Number.POSITIVE_INFINITY;
      if (aMin !== bMin) return aMin - bMin;
      const keyCmp = compareAscii(a.providerKey, b.providerKey);
      if (keyCmp !== 0) return keyCmp;
      return compareAscii(a.connectionId, b.connectionId);
    });

    return {
      businessId,
      evaluatedAt: new Date(resolvedNow).toISOString(),
      leadMinutes: policy.proactiveRefreshLeadMinutes,
      items,
    };
  }

  async validateMediaBridgeAsset(
    businessId: string,
    input: MediaBridgeValidationInput,
  ): Promise<MediaBridgeValidationResult> {
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Media bridge validation payload must be an object');
    }

    const policy = await this.getPolicy(businessId);
    const violations: MediaBridgeViolation[] = [];

    const spec =
      typeof input.targetFormat === 'string' &&
      Object.prototype.hasOwnProperty.call(MEDIA_FORMAT_SPECS, input.targetFormat)
        ? MEDIA_FORMAT_SPECS[input.targetFormat]
        : undefined;

    if (!spec) {
      violations.push({
        code: 'UNSUPPORTED_FORMAT',
        field: 'targetFormat',
        message: `Unsupported targetFormat "${truncateReflected(input.targetFormat)}"`,
      });
    }

    // Source validation (Drive ID or SSRF-safe HTTPS URL)
    if (input.sourceType === 'google_drive') {
      if (
        typeof input.sourceRef !== 'string' ||
        hasControlOrSpace(input.sourceRef) ||
        !DRIVE_FILE_ID_RE.test(input.sourceRef)
      ) {
        violations.push({
          code: 'INVALID_DRIVE_FILE_ID',
          field: 'sourceRef',
          message: 'Google Drive sourceRef must be a valid Drive file ID',
        });
      }
    } else if (input.sourceType === 'https_url') {
      if (
        typeof input.sourceRef !== 'string' ||
        input.sourceRef.length === 0 ||
        hasControlOrSpace(input.sourceRef)
      ) {
        violations.push({
          code: 'INVALID_SOURCE_URL',
          field: 'sourceRef',
          message: 'sourceRef must be a non-empty HTTPS URL without whitespace or control characters',
        });
      } else {
        let parsed: URL | null = null;
        try {
          parsed = new URL(input.sourceRef);
        } catch (__nfErr) { __kfNfLogger.warn(`[connector-hub.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
          violations.push({
            code: 'INVALID_SOURCE_URL',
            field: 'sourceRef',
            message: 'sourceRef is not a valid URL',
          });
        }
        if (parsed) {
          if (parsed.protocol !== 'https:') {
            violations.push({
              code: 'INSECURE_URL_SCHEME',
              field: 'sourceRef',
              message: 'Only https:// source URLs are permitted for the media bridge',
            });
          }
          if (parsed.username || parsed.password) {
            violations.push({
              code: 'URL_EMBEDDED_CREDENTIALS',
              field: 'sourceRef',
              message: 'Embedded credentials in sourceRef URLs are forbidden',
            });
          }
          if (parsed.port !== '' && parsed.port !== '443') {
            violations.push({
              code: 'SSRF_BLOCKED_HOST',
              field: 'sourceRef',
              message: 'Non-standard ports are forbidden for media bridge URLs (only default HTTPS port 443 allowed)',
            });
          }
          if (isBlockedSsrfHost(parsed.hostname)) {
            violations.push({
              code: 'SSRF_BLOCKED_HOST',
              field: 'sourceRef',
              message: 'Private, loopback, link-local, single-label, or internal hosts are forbidden',
            });
          }
        }
      }
    } else {
      violations.push({
        code: 'INVALID_SOURCE_TYPE',
        field: 'sourceType',
        message: 'sourceType must be "google_drive" or "https_url"',
      });
    }

    let computedAspectRatio: number | null = null;
    if (
      typeof input.widthPx !== 'number' ||
      typeof input.heightPx !== 'number' ||
      !Number.isFinite(input.widthPx) ||
      !Number.isFinite(input.heightPx) ||
      input.widthPx <= 0 ||
      input.heightPx <= 0
    ) {
      violations.push({
        code: 'INVALID_DIMENSIONS',
        field: 'widthPx/heightPx',
        message: 'widthPx and heightPx must be positive finite numbers',
      });
    } else {
      computedAspectRatio = Number((input.widthPx / input.heightPx).toFixed(4));
    }

    const normalizedMime =
      typeof input.mimeType === 'string'
        ? input.mimeType.trim().toLowerCase()
        : '';

    if (spec) {
      if (!spec.allowedMimeTypes.includes(normalizedMime)) {
        violations.push({
          code: 'UNSUPPORTED_MIME_TYPE',
          field: 'mimeType',
          message: `mimeType "${truncateReflected(normalizedMime)}" is not supported for ${input.targetFormat}`,
        });
      }

      if (
        typeof input.sizeBytes !== 'number' ||
        !Number.isFinite(input.sizeBytes) ||
        input.sizeBytes <= 0 ||
        input.sizeBytes > spec.maxSizeBytes
      ) {
        violations.push({
          code: 'FILE_SIZE_EXCEEDED',
          field: 'sizeBytes',
          message: `sizeBytes must be between 1 and ${spec.maxSizeBytes} bytes`,
        });
      }

      if (
        computedAspectRatio !== null &&
        (computedAspectRatio < spec.minAspectRatio ||
          computedAspectRatio > spec.maxAspectRatio)
      ) {
        violations.push({
          code: 'INVALID_ASPECT_RATIO',
          field: 'widthPx/heightPx',
          message: `Aspect ratio ${computedAspectRatio} outside allowed range [${spec.minAspectRatio}, ${spec.maxAspectRatio}] for ${input.targetFormat}`,
        });
      }

      const requiresDuration =
        spec.requiresDuration || normalizedMime.startsWith('video/');
      if (requiresDuration || input.durationSeconds !== undefined) {
        if (
          typeof input.durationSeconds !== 'number' ||
          !Number.isFinite(input.durationSeconds) ||
          input.durationSeconds <= 0
        ) {
          violations.push({
            code: 'DURATION_REQUIRED',
            field: 'durationSeconds',
            message: 'durationSeconds must be a positive finite number for video assets or when supplied',
          });
        } else if (
          spec.maxDurationSeconds !== undefined &&
          input.durationSeconds > spec.maxDurationSeconds
        ) {
          violations.push({
            code: 'DURATION_EXCEEDED',
            field: 'durationSeconds',
            message: `durationSeconds ${input.durationSeconds}s exceeds maximum ${spec.maxDurationSeconds}s for ${input.targetFormat}`,
          });
        }
      }
    }

    // Brand-locked prohibited claims check (NFKD/NFKC + invisible/combining/punctuation-safe)
    const textSources: Array<{ field: string; norm: { spaced: string; compact: string } }> = [];
    for (const [field, rawText] of [
      ['caption', input.caption],
      ['overlayText', input.overlayText],
    ] as const) {
      if (rawText === undefined) continue;
      if (typeof rawText !== 'string') {
        violations.push({
          code: 'TEXT_LENGTH_EXCEEDED',
          field,
          message: `${field} must be a string`,
        });
        continue;
      }
      if (rawText.length > MAX_TEXT_FIELD_LENGTH) {
        violations.push({
          code: 'TEXT_LENGTH_EXCEEDED',
          field,
          message: `${field} exceeds maximum length of ${MAX_TEXT_FIELD_LENGTH} characters`,
        });
        continue;
      }
      if (rawText.trim().length > 0) {
        textSources.push({ field, norm: normalizeClaimText(rawText) });
      }
    }

    for (const rawClaim of policy.brandMediaGuardrails.prohibitedClaims) {
      const claimNorm = normalizeClaimText(rawClaim);
      if (!claimNorm.spaced) continue;
      for (const src of textSources) {
        const matched =
          src.norm.spaced.includes(claimNorm.spaced) ||
          (claimNorm.compact.length >= 4 &&
            src.norm.compact.includes(claimNorm.compact));
        if (matched) {
          violations.push({
            code: 'PROHIBITED_BRAND_CLAIM',
            field: src.field,
            message: `Creative ${src.field} contains prohibited brand claim "${truncateReflected(rawClaim)}"`,
          });
        }
      }
    }

    // Brand palette enforcement — fail-closed when enforceBrandPalette === true
    if (policy.brandMediaGuardrails.enforceBrandPalette) {
      const allowedPalette = new Set(
        policy.brandMediaGuardrails.brandPaletteHexes.map((h) => h.toUpperCase()),
      );
      if (allowedPalette.size === 0) {
        violations.push({
          code: 'OFF_PALETTE_COLOR',
          field: 'dominantHexColors',
          message:
            'Brand palette enforcement is enabled, but no brandPaletteHexes are configured',
        });
      } else if (
        !Array.isArray(input.dominantHexColors) ||
        input.dominantHexColors.length === 0
      ) {
        violations.push({
          code: 'OFF_PALETTE_COLOR',
          field: 'dominantHexColors',
          message:
            'dominantHexColors must be a non-empty array when enforceBrandPalette is enabled',
        });
      } else if (input.dominantHexColors.length > MAX_PALETTE_COLORS) {
        violations.push({
          code: 'INVALID_HEX_COLOR',
          field: 'dominantHexColors',
          message: `dominantHexColors exceeds maximum of ${MAX_PALETTE_COLORS} entries`,
        });
      } else {
        for (const color of input.dominantHexColors) {
          if (typeof color !== 'string' || !HEX_COLOR_RE.test(color.trim())) {
            violations.push({
              code: 'INVALID_HEX_COLOR',
              field: 'dominantHexColors',
              message: 'dominantHexColors entries must be valid #RRGGBB hex codes',
            });
          } else if (!allowedPalette.has(color.trim().toUpperCase())) {
            violations.push({
              code: 'OFF_PALETTE_COLOR',
              field: 'dominantHexColors',
              message: `Color ${color.trim().toUpperCase()} is outside the business brand palette`,
            });
          }
        }
      }
    }

    return {
      valid: violations.length === 0,
      targetFormat:
        typeof input.targetFormat === 'string'
          ? truncateReflected(input.targetFormat)
          : 'unknown',
      computedAspectRatio,
      violations,
    };
  }
}
