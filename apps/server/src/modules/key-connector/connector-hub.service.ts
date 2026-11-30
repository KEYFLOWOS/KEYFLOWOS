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
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const DRIVE_FILE_ID_RE = /^[A-Za-z0-9_-]{10,128}$/;
const ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const CONNECTOR_PROVIDER_BLUEPRINTS: readonly ConnectorProviderBlueprint[] = [
  {
    providerKey: 'google_suite',
    name: 'Google Workspace (Gmail & Calendar)',
    category: 'google',
    storageSource: 'integration',
    requiredEnvVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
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
    requiredEnvVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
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
    requiredEnvVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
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
    requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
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
    requiredEnvVars: ['META_APP_ID', 'META_APP_SECRET'],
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
    requiredEnvVars: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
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
    requiredEnvVars: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
    requiredScopes: ['w_member_social', 'r_liteprofile'],
    pkceEnforced: true,
    oauthLaunchPath: '/api/social/oauth/linkedin/start',
    supportsRefresh: true,
    sandboxSupported: true,
  },
  {
    providerKey: 'whatsapp',
    name: 'WhatsApp Business Cloud',
    category: 'communication',
    storageSource: 'integration',
    requiredEnvVars: ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID'],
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
    requiredEnvVars: ['SHOPIFY_API_KEY', 'SHOPIFY_API_SECRET'],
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
    requiredEnvVars: ['STRIPE_SECRET_KEY'],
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
    requiredEnvVars: ['WIPAY_ACCOUNT_NUMBER', 'WIPAY_API_KEY'],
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
    minAspectRatio: 0.5, // ~9:16 (0.5625)
    maxAspectRatio: 0.65,
    requiresDuration: true,
    maxDurationSeconds: 90,
  },
  meta_instagram_carousel: {
    allowedMimeTypes: ['image/jpeg', 'image/png', 'video/mp4'],
    maxSizeBytes: 30 * 1024 * 1024,
    minAspectRatio: 0.78, // 4:5 (0.8) to 1.91:1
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
          `Stored connectorHubPolicy.providerModes contains unknown provider "${k}"`,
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
        !g.prohibitedClaims.every((c) => typeof c === 'string')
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
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : undefined,
  };
}

function normalizeClaimText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseScopes(raw: unknown): Set<string> {
  const scopes = new Set<string>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.trim().length > 0) {
        scopes.add(item.trim());
      }
    }
    return scopes;
  }
  if (typeof raw === 'string') {
    for (const part of raw.split(/[\s,]+/)) {
      const trimmed = part.trim();
      if (trimmed.length > 0) {
        scopes.add(trimmed);
      }
    }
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

function isBlockedSsrfHost(rawHost: string): boolean {
  const host = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain')
  ) {
    return true;
  }

  // IPv6 loopback, unspecified, ULA (fc00::/7), link-local (fe80::/10), IPv4-mapped (::ffff:)
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe8') ||
      host.startsWith('fe9') ||
      host.startsWith('fea') ||
      host.startsWith('feb') ||
      host.startsWith('::ffff:') ||
      host.startsWith('0:0:0:0:0:ffff:')
    ) {
      return true;
    }
    return false;
  }

  // Numeric-only integer IPv4 (e.g. 2130706433) or hex/octal IP forms
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((n) => Number.parseInt(n, 10));
    if (octets.some((o) => Number.isNaN(o) || o > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  }

  return false;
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

  private evaluateProviderEntry(
    blueprint: ConnectorProviderBlueprint,
    policy: ConnectorHubPolicy,
    nowMs: number,
    integrationConn: Record<string, unknown> | undefined,
    socialConn: Record<string, unknown> | undefined,
  ): {
    entry: ConnectorReadinessEntry;
    connectionId: string | null;
    minutesRemaining: number | null;
  } {
    const missingEnvVars = blueprint.requiredEnvVars.filter((envKey) => {
      const val = this.env[envKey];
      return typeof val !== 'string' || val.trim().length === 0;
    });
    const envConfigured = missingEnvVars.length === 0;
    const executionMode: ConnectorExecutionMode =
      policy.providerModes[blueprint.providerKey] ?? 'SANDBOX';

    let connectionId: string | null = null;
    let connectionStatus: ConnectorHubConnectionState = 'disconnected';
    let grantedScopes = new Set<string>();
    let expiry = { present: false, valid: true, ms: null as number | null };
    let hasRefreshToken = false;
    let hasAccessToken = false;

    if (blueprint.storageSource === 'social' && socialConn) {
      connectionId = typeof socialConn.id === 'string' ? socialConn.id : null;
      connectionStatus = normalizeConnectionStatus(socialConn.status);
      grantedScopes = parseScopes(socialConn.scopes);
      expiry = parseExpiryMs(socialConn.expiresAt);
      hasRefreshToken =
        typeof socialConn.refreshToken === 'string' &&
        socialConn.refreshToken.trim().length > 0;
      hasAccessToken =
        typeof socialConn.token === 'string' && socialConn.token.trim().length > 0;
    } else if (blueprint.storageSource === 'integration' && integrationConn) {
      connectionId =
        typeof integrationConn.id === 'string' ? integrationConn.id : null;
      connectionStatus = normalizeConnectionStatus(integrationConn.status);
      grantedScopes = parseScopes(integrationConn.scopes);
      const authData = isPlainRecord(integrationConn.authData)
        ? integrationConn.authData
        : {};
      expiry = parseExpiryMs(authData.expiresAt);
      hasRefreshToken =
        typeof authData.refreshToken === 'string' &&
        authData.refreshToken.trim().length > 0;
      hasAccessToken =
        (typeof authData.accessToken === 'string' &&
          authData.accessToken.trim().length > 0) ||
        (typeof authData.apiKey === 'string' && authData.apiKey.trim().length > 0);
    }

    const missingRequiredScopes = blueprint.requiredScopes.filter(
      (s) => !grantedScopes.has(s),
    );

    let tokenHealth: ConnectorTokenHealth = 'missing';
    let minutesRemaining: number | null = null;
    let refreshPriority: ConnectorRefreshPriority = 'none';

    if (connectionStatus === 'disconnected') {
      tokenHealth = blueprint.supportsRefresh ? 'missing' : 'not_applicable';
    } else if (!expiry.valid) {
      tokenHealth = 'expired';
      refreshPriority = 'reconnect_required';
    } else if (!blueprint.supportsRefresh && !expiry.present) {
      tokenHealth = hasAccessToken ? 'valid' : 'not_applicable';
    } else if (expiry.ms !== null) {
      minutesRemaining = Math.floor((expiry.ms - nowMs) / 60_000);
      if (expiry.ms <= nowMs) {
        tokenHealth = 'expired';
        refreshPriority = 'reconnect_required';
      } else if (minutesRemaining <= policy.proactiveRefreshLeadMinutes) {
        tokenHealth = 'expiring_soon';
        if (!hasRefreshToken) {
          refreshPriority = 'reconnect_required';
        } else if (minutesRemaining <= URGENT_REFRESH_WINDOW_MINUTES) {
          refreshPriority = 'urgent';
        } else {
          refreshPriority = 'scheduled';
        }
      } else {
        tokenHealth = 'valid';
      }
    } else {
      tokenHealth = hasAccessToken ? 'valid' : 'missing';
      if (tokenHealth === 'missing' && blueprint.supportsRefresh) {
        refreshPriority = 'reconnect_required';
      }
    }

    const liveBlockReasons: string[] = [];
    if (!envConfigured) {
      liveBlockReasons.push(
        `Missing required server environment configuration: ${missingEnvVars.join(', ')}`,
      );
    }
    if (connectionStatus !== 'connected') {
      liveBlockReasons.push(
        `Provider connection is "${connectionStatus}" (must be "connected")`,
      );
    }
    if (tokenHealth === 'expired' || tokenHealth === 'missing') {
      liveBlockReasons.push(
        `Provider token health is "${tokenHealth}" (valid non-expired token required)`,
      );
    }
    if (missingRequiredScopes.length > 0) {
      liveBlockReasons.push(
        `Missing required OAuth scopes: ${missingRequiredScopes.join(', ')}`,
      );
    }

    return {
      connectionId,
      minutesRemaining,
      entry: {
        providerKey: blueprint.providerKey,
        name: blueprint.name,
        category: blueprint.category,
        envConfigured,
        missingEnvVars,
        connectionStatus,
        executionMode,
        pkceEnforced: blueprint.pkceEnforced,
        oauthLaunchPath: blueprint.oauthLaunchPath,
        tokenHealth,
        tokenExpiresAt:
          expiry.valid && expiry.ms !== null
            ? new Date(expiry.ms).toISOString()
            : null,
        hasRefreshToken,
        missingRequiredScopes,
        refreshPriority,
        canPromoteToLive: liveBlockReasons.length === 0,
        liveBlockReasons,
      },
    };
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
      }),
      this.prisma.client.socialConnection.findMany({
        where: { businessId },
      }),
    ]);

    const integrationByKey = new Map<string, Record<string, unknown>>();
    for (const row of integrationRows as unknown as Array<Record<string, unknown>>) {
      if (typeof row.providerKey === 'string') {
        integrationByKey.set(row.providerKey, row);
      }
    }

    const socialByPlatform = new Map<string, Record<string, unknown>>();
    for (const row of socialRows as unknown as Array<Record<string, unknown>>) {
      if (typeof row.platform === 'string') {
        socialByPlatform.set(row.platform.toUpperCase(), row);
      }
    }

    const providers: ConnectorReadinessEntry[] = CONNECTOR_PROVIDER_BLUEPRINTS.map(
      (bp) =>
        this.evaluateProviderEntry(
          bp,
          policy,
          resolvedNow,
          integrationByKey.get(bp.providerKey),
          bp.socialPlatform ? socialByPlatform.get(bp.socialPlatform) : undefined,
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
    const resolvedNow = this.resolveNowMs(nowMs);
    if (
      typeof providerKey !== 'string' ||
      FORBIDDEN_KEYS.has(providerKey) ||
      !BLUEPRINT_MAP.has(providerKey)
    ) {
      throw new BadRequestException(`Unknown connector provider "${String(providerKey)}"`);
    }
    if (mode !== 'SANDBOX' && mode !== 'LIVE') {
      throw new BadRequestException('mode must be "SANDBOX" or "LIVE"');
    }

    const blueprint = BLUEPRINT_MAP.get(providerKey)!;

    if (mode === 'LIVE') {
      const readiness = await this.getHubReadiness(businessId, resolvedNow);
      const entry = readiness.providers.find((p) => p.providerKey === providerKey);
      if (!entry || !entry.canPromoteToLive) {
        const reasons = entry?.liveBlockReasons.join('; ') ?? 'Provider readiness failed';
        throw new BadRequestException(
          `Cannot promote "${blueprint.providerKey}" to LIVE mode: ${reasons}`,
        );
      }
    }

    return this.prisma.client.$transaction(async (tx) => {
      const business = await lockBusinessMeta(tx, businessId);
      if (!business) {
        throw new NotFoundException(`Business "${businessId}" not found`);
      }
      const existingPolicy = parseStoredPolicy(business.metaData);
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextPolicy: ConnectorHubPolicy = {
        ...existingPolicy,
        providerModes: {
          ...existingPolicy.providerModes,
          [providerKey]: mode,
        },
        updatedAt: new Date(resolvedNow).toISOString(),
        updatedBy: actorId,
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
  ): Promise<ConnectorHubPolicy> {
    if (!isPlainRecord(input)) {
      throw new BadRequestException('Brand media guardrails payload must be an object');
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
          (c) => typeof c === 'string' && c.trim().length > 0 && c.length <= 200,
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
        input.brandPaletteHexes.length > 32 ||
        !input.brandPaletteHexes.every(
          (c) => typeof c === 'string' && HEX_COLOR_RE.test(c.trim()),
        )
      ) {
        throw new BadRequestException(
          'brandPaletteHexes must be an array of up to 32 valid #RRGGBB hex colors',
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
      const existingMeta =
        (business.metaData as Record<string, unknown> | null) ?? {};

      const nextPolicy: ConnectorHubPolicy = {
        ...existingPolicy,
        proactiveRefreshLeadMinutes:
          cleanedLeadMinutes ?? existingPolicy.proactiveRefreshLeadMinutes,
        brandMediaGuardrails: {
          prohibitedClaims:
            cleanedClaims ?? existingPolicy.brandMediaGuardrails.prohibitedClaims,
          brandPaletteHexes:
            cleanedPalette ?? existingPolicy.brandMediaGuardrails.brandPaletteHexes,
          enforceBrandPalette:
            cleanedEnforcePalette ??
            existingPolicy.brandMediaGuardrails.enforceBrandPalette,
        },
        updatedAt: new Date().toISOString(),
        updatedBy: actorId,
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
      }),
      this.prisma.client.socialConnection.findMany({
        where: { businessId },
      }),
    ]);

    const integrationByKey = new Map<string, Record<string, unknown>>();
    for (const row of integrationRows as unknown as Array<Record<string, unknown>>) {
      if (typeof row.providerKey === 'string') {
        integrationByKey.set(row.providerKey, row);
      }
    }

    const socialByPlatform = new Map<string, Record<string, unknown>>();
    for (const row of socialRows as unknown as Array<Record<string, unknown>>) {
      if (typeof row.platform === 'string') {
        socialByPlatform.set(row.platform.toUpperCase(), row);
      }
    }

    const items: ConnectorRefreshPlanItem[] = [];
    for (const bp of CONNECTOR_PROVIDER_BLUEPRINTS) {
      const evaluated = this.evaluateProviderEntry(
        bp,
        policy,
        resolvedNow,
        integrationByKey.get(bp.providerKey),
        bp.socialPlatform ? socialByPlatform.get(bp.socialPlatform) : undefined,
      );
      if (
        evaluated.connectionId &&
        evaluated.entry.refreshPriority !== 'none'
      ) {
        items.push({
          providerKey: bp.providerKey,
          connectionId: evaluated.connectionId,
          storageSource: bp.storageSource,
          priority: evaluated.entry.refreshPriority,
          tokenHealth: evaluated.entry.tokenHealth,
          tokenExpiresAt: evaluated.entry.tokenExpiresAt,
          minutesRemaining: evaluated.minutesRemaining,
          hasRefreshToken: evaluated.entry.hasRefreshToken,
          recommendedAction:
            evaluated.entry.refreshPriority === 'reconnect_required'
              ? 'reconnect_oauth'
              : 'auto_refresh',
        });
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
      return a.providerKey.localeCompare(b.providerKey);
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
        message: `Unsupported targetFormat "${typeof input.targetFormat === 'string' ? input.targetFormat : 'invalid'}"`,
      });
    }

    // Source validation (Drive ID or SSRF-safe HTTPS URL)
    if (input.sourceType === 'google_drive') {
      if (
        typeof input.sourceRef !== 'string' ||
        !DRIVE_FILE_ID_RE.test(input.sourceRef.trim())
      ) {
        violations.push({
          code: 'INVALID_DRIVE_FILE_ID',
          field: 'sourceRef',
          message: 'Google Drive sourceRef must be a valid Drive file ID',
        });
      }
    } else if (input.sourceType === 'https_url') {
      if (typeof input.sourceRef !== 'string' || input.sourceRef.trim().length === 0) {
        violations.push({
          code: 'INVALID_SOURCE_URL',
          field: 'sourceRef',
          message: 'sourceRef must be a non-empty HTTPS URL',
        });
      } else {
        let parsed: URL | null = null;
        try {
          parsed = new URL(input.sourceRef.trim());
        } catch {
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
          if (isBlockedSsrfHost(parsed.hostname)) {
            violations.push({
              code: 'SSRF_BLOCKED_HOST',
              field: 'sourceRef',
              message: 'Private, loopback, link-local, or internal hosts are forbidden',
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

    if (spec) {
      const normalizedMime =
        typeof input.mimeType === 'string'
          ? input.mimeType.trim().toLowerCase()
          : '';
      if (!spec.allowedMimeTypes.includes(normalizedMime)) {
        violations.push({
          code: 'UNSUPPORTED_MIME_TYPE',
          field: 'mimeType',
          message: `mimeType "${normalizedMime}" is not supported for ${input.targetFormat} (allowed: ${spec.allowedMimeTypes.join(', ')})`,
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

      if (spec.requiresDuration) {
        if (
          typeof input.durationSeconds !== 'number' ||
          !Number.isFinite(input.durationSeconds) ||
          input.durationSeconds <= 0
        ) {
          violations.push({
            code: 'DURATION_REQUIRED',
            field: 'durationSeconds',
            message: `${input.targetFormat} requires a positive durationSeconds`,
          });
        }
      }

      if (
        spec.maxDurationSeconds !== undefined &&
        typeof input.durationSeconds === 'number' &&
        Number.isFinite(input.durationSeconds) &&
        input.durationSeconds > spec.maxDurationSeconds
      ) {
        violations.push({
          code: 'DURATION_EXCEEDED',
          field: 'durationSeconds',
          message: `durationSeconds ${input.durationSeconds}s exceeds maximum ${spec.maxDurationSeconds}s for ${input.targetFormat}`,
        });
      }
    }

    // Brand-locked prohibited claims check (NFKC + zero-width normalized)
    const textSources: Array<{ field: string; text: string }> = [];
    if (typeof input.caption === 'string' && input.caption.trim().length > 0) {
      textSources.push({ field: 'caption', text: normalizeClaimText(input.caption) });
    }
    if (
      typeof input.overlayText === 'string' &&
      input.overlayText.trim().length > 0
    ) {
      textSources.push({
        field: 'overlayText',
        text: normalizeClaimText(input.overlayText),
      });
    }

    for (const rawClaim of policy.brandMediaGuardrails.prohibitedClaims) {
      const normalizedClaim = normalizeClaimText(rawClaim);
      if (!normalizedClaim) continue;
      for (const src of textSources) {
        if (src.text.includes(normalizedClaim)) {
          violations.push({
            code: 'PROHIBITED_BRAND_CLAIM',
            field: src.field,
            message: `Creative ${src.field} contains prohibited brand claim "${rawClaim}"`,
          });
        }
      }
    }

    // Brand palette enforcement
    if (
      policy.brandMediaGuardrails.enforceBrandPalette &&
      Array.isArray(input.dominantHexColors)
    ) {
      const allowedPalette = new Set(
        policy.brandMediaGuardrails.brandPaletteHexes.map((h) => h.toUpperCase()),
      );
      for (const color of input.dominantHexColors) {
        if (typeof color !== 'string' || !HEX_COLOR_RE.test(color.trim())) {
          violations.push({
            code: 'INVALID_HEX_COLOR',
            field: 'dominantHexColors',
            message: 'dominantHexColors entries must be valid #RRGGBB hex codes',
          });
        } else if (
          allowedPalette.size > 0 &&
          !allowedPalette.has(color.trim().toUpperCase())
        ) {
          violations.push({
            code: 'OFF_PALETTE_COLOR',
            field: 'dominantHexColors',
            message: `Color ${color.trim().toUpperCase()} is outside the business brand palette`,
          });
        }
      }
    }

    return {
      valid: violations.length === 0,
      targetFormat:
        typeof input.targetFormat === 'string' ? input.targetFormat : 'unknown',
      computedAspectRatio,
      violations,
    };
  }
}
