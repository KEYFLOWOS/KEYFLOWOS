import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  MODULE_SCOPE_KEY,
  ModuleScopeGuard,
} from '../../core/auth/module-scope.guard';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { ConnectorHubService } from './connector-hub.service';
import { ConnectorHubController } from './connector-hub.controller';

function makeMockPrisma(opts: {
  metaData?: unknown;
  integrationConnections?: Array<Record<string, unknown>>;
  socialConnections?: Array<Record<string, unknown>>;
} = {}) {
  const state = {
    metaData: (opts.metaData ?? {}) as unknown,
    integrationConnections: opts.integrationConnections ?? [],
    socialConnections: opts.socialConnections ?? [],
    lockedIds: [] as string[],
    updatedMeta: null as unknown,
  };

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const businessId = args.find((a) => typeof a === 'string') as string | undefined;
      state.lockedIds.push(businessId ?? 'locked');
      return [{ id: businessId ?? 'biz-1', metaData: state.metaData }];
    }),
    business: {
      findFirst: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        state.updatedMeta = args.data.metaData;
        return { id: 'biz-1', metaData: state.metaData };
      }),
    },
  };

  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: 'biz-1', metaData: state.metaData })),
    },
    integrationConnection: {
      findMany: vi.fn(async () => state.integrationConnections),
    },
    socialConnection: {
      findMany: vi.fn(async () => state.socialConnections),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };

  return { prisma: { client } as never, state, tx };
}

describe('S2-E10 ConnectorHubService & ConnectorHubController', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('aggregates 1-click readiness across IntegrationConnection + SocialConnection with zero secret leakage', async () => {
    const SECRET_ACCESS = 'ya29.SUPER_SECRET_ACCESS_TOKEN_DO_NOT_LEAK';
    const SECRET_REFRESH = '1//SUPER_SECRET_REFRESH_TOKEN_DO_NOT_LEAK';
    const SECRET_CLIENT = 'GOCSPX-SUPER_SECRET_ENV_VALUE';

    const { prisma } = makeMockPrisma({
      metaData: {},
      integrationConnections: [
        {
          id: 'ic-google',
          businessId: 'biz-1',
          providerKey: 'google_drive',
          status: 'CONNECTED',
          authData: {
            accessToken: SECRET_ACCESS,
            refreshToken: SECRET_REFRESH,
            expiresAt: new Date(NOW + 20 * 60_000).toISOString(),
          },
          scopes: ['https://www.googleapis.com/auth/drive.readonly'],
          healthScore: 98,
        },
      ],
      socialConnections: [
        {
          id: 'sc-ig',
          businessId: 'biz-1',
          platform: 'INSTAGRAM',
          status: 'CONNECTED',
          token: SECRET_ACCESS,
          refreshToken: SECRET_REFRESH,
          expiresAt: new Date(NOW + 3 * 24 * 60 * 60_000),
          scopes: 'instagram_basic,instagram_content_publish,pages_show_list',
        },
      ],
    });

    const service = new ConnectorHubService(prisma, {
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: SECRET_CLIENT,
      META_APP_ID: 'meta-id',
      META_APP_SECRET: SECRET_CLIENT,
    });

    const readiness = await service.getHubReadiness('biz-1', NOW);
    const serialized = JSON.stringify(readiness);

    expect(serialized).not.toContain(SECRET_ACCESS);
    expect(serialized).not.toContain(SECRET_REFRESH);
    expect(serialized).not.toContain(SECRET_CLIENT);

    const drive = readiness.providers.find((p) => p.providerKey === 'google_drive');
    expect(drive).toBeDefined();
    expect(drive?.envConfigured).toBe(true);
    expect(drive?.connectionStatus).toBe('connected');
    expect(drive?.executionMode).toBe('SANDBOX');
    expect(drive?.pkceEnforced).toBe(true);
    expect(drive?.tokenHealth).toBe('expiring_soon');
    expect(drive?.refreshPriority).toBe('scheduled');
    expect(drive?.canPromoteToLive).toBe(true);

    const ig = readiness.providers.find((p) => p.providerKey === 'meta_instagram');
    expect(ig).toBeDefined();
    expect(ig?.connectionStatus).toBe('connected');
    expect(ig?.tokenHealth).toBe('valid');
    expect(ig?.missingRequiredScopes).toEqual([]);
    expect(ig?.canPromoteToLive).toBe(true);

    const tiktok = readiness.providers.find((p) => p.providerKey === 'tiktok');
    expect(tiktok?.envConfigured).toBe(false);
    expect(tiktok?.missingEnvVars.length).toBeGreaterThan(0);
    expect(tiktok?.canPromoteToLive).toBe(false);

    await expect(service.getHubReadiness('biz-1', Number.NaN)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('enforces fail-closed SANDBOX -> LIVE promotion gates and always allows LIVE -> SANDBOX demotion', async () => {
    const { prisma, state } = makeMockPrisma({
      metaData: {},
      socialConnections: [
        {
          id: 'sc-ig',
          businessId: 'biz-1',
          platform: 'INSTAGRAM',
          status: 'CONNECTED',
          token: 'tok',
          refreshToken: 'ref',
          expiresAt: new Date(NOW + 4 * 60 * 60_000),
          scopes: 'instagram_basic', // missing instagram_content_publish + pages_show_list
        },
        {
          id: 'sc-fb',
          businessId: 'biz-1',
          platform: 'FACEBOOK',
          status: 'CONNECTED',
          token: 'tok',
          refreshToken: 'ref',
          expiresAt: new Date(NOW - 5 * 60_000), // expired!
          scopes: 'pages_manage_posts,pages_read_engagement,pages_show_list',
        },
      ],
    });

    const service = new ConnectorHubService(prisma, {
      META_APP_ID: 'meta-id',
      META_APP_SECRET: 'meta-secret',
    });

    // Missing scopes -> refused
    await expect(
      service.setProviderMode('biz-1', 'user-admin', 'meta_instagram', 'LIVE', NOW),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Expired token -> refused
    await expect(
      service.setProviderMode('biz-1', 'user-admin', 'meta_facebook', 'LIVE', NOW),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Unknown provider -> refused
    await expect(
      service.setProviderMode('biz-1', 'user-admin', 'unknown_xyz', 'LIVE', NOW),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Grant required scopes & valid expiry -> promotion succeeds under lockBusinessMeta!
    state.socialConnections[0].scopes =
      'instagram_basic,instagram_content_publish,pages_show_list';
    const promoted = await service.setProviderMode(
      'biz-1',
      'user-admin',
      'meta_instagram',
      'LIVE',
      NOW,
    );
    expect(promoted.providerModes.meta_instagram).toBe('LIVE');
    expect(state.lockedIds.length).toBeGreaterThan(0);

    // Circuit-breaker demotion LIVE -> SANDBOX succeeds even if token later expires!
    state.socialConnections[0].expiresAt = new Date(NOW - 10_000);
    const demoted = await service.setProviderMode(
      'biz-1',
      'user-admin',
      'meta_instagram',
      'SANDBOX',
      NOW,
    );
    expect(demoted.providerModes.meta_instagram).toBe('SANDBOX');
  });

  it('fails closed with ServiceUnavailableException when Business.metaData or connectorHubPolicy is corrupted', async () => {
    const { prisma } = makeMockPrisma({
      metaData: { connectorHubPolicy: 'corrupted-string' },
    });
    const service = new ConnectorHubService(prisma, {});

    await expect(service.getPolicy('biz-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(
      service.setProviderMode('biz-1', 'user-admin', 'google_drive', 'SANDBOX', NOW),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('builds a deterministic proactive token refresh queue sorted urgent -> scheduled -> reconnect_required without leaking tokens', async () => {
    const { prisma } = makeMockPrisma({
      metaData: {
        connectorHubPolicy: {
          version: 1,
          proactiveRefreshLeadMinutes: 60,
          providerModes: {},
          brandMediaGuardrails: {
            prohibitedClaims: [],
            brandPaletteHexes: [],
            enforceBrandPalette: false,
          },
        },
      },
      integrationConnections: [
        {
          id: 'ic-meet',
          businessId: 'biz-1',
          providerKey: 'google_meet',
          status: 'CONNECTED',
          authData: {
            accessToken: 'secret-a',
            refreshToken: 'secret-r-urgent',
            expiresAt: new Date(NOW + 10 * 60_000).toISOString(), // 10m -> urgent
          },
          scopes: ['https://www.googleapis.com/auth/calendar.events'],
        },
        {
          id: 'ic-drive',
          businessId: 'biz-1',
          providerKey: 'google_drive',
          status: 'CONNECTED',
          authData: {
            accessToken: 'secret-b',
            refreshToken: 'secret-r-sched',
            expiresAt: new Date(NOW + 45 * 60_000).toISOString(), // 45m -> scheduled
          },
          scopes: ['https://www.googleapis.com/auth/drive.readonly'],
        },
      ],
      socialConnections: [
        {
          id: 'sc-li',
          businessId: 'biz-1',
          platform: 'LINKEDIN',
          status: 'CONNECTED',
          token: 'secret-c',
          refreshToken: null, // missing refresh token -> reconnect_required
          expiresAt: new Date(NOW + 20 * 60_000),
          scopes: 'w_member_social,r_liteprofile',
        },
      ],
    });

    const service = new ConnectorHubService(prisma, {});
    const plan = await service.planProactiveTokenRefresh('biz-1', NOW);

    expect(plan.items.map((i) => `${i.providerKey}:${i.priority}`)).toEqual([
      'google_meet:urgent',
      'google_drive:scheduled',
      'linkedin:reconnect_required',
    ]);
    expect(plan.items[0].hasRefreshToken).toBe(true);
    expect(plan.items[2].hasRefreshToken).toBe(false);
    expect(JSON.stringify(plan)).not.toContain('secret-');
  });

  it('validates Drive->CDN media bridge assets for platform specs, SSRF safety, and NFKC brand-locked claim guardrails', async () => {
    const { prisma } = makeMockPrisma({
      metaData: {
        connectorHubPolicy: {
          version: 1,
          proactiveRefreshLeadMinutes: 60,
          providerModes: {},
          brandMediaGuardrails: {
            prohibitedClaims: ['guaranteed cure', '100% free'],
            brandPaletteHexes: ['#0F172A', '#14B8A6'],
            enforceBrandPalette: true,
          },
        },
      },
    });
    const service = new ConnectorHubService(prisma, {});

    // Valid Drive -> IG Reel asset
    const ok = await service.validateMediaBridgeAsset('biz-1', {
      targetFormat: 'meta_instagram_reel',
      sourceType: 'google_drive',
      sourceRef: '1AbCdEfGhIjKlMnOpQrStUvWxYz_12345',
      mimeType: 'video/mp4',
      sizeBytes: 12 * 1024 * 1024,
      widthPx: 1080,
      heightPx: 1920,
      durationSeconds: 30,
      caption: 'Book your hearing screening with Caribbean Hearing Solutions.',
      dominantHexColors: ['#0f172a', '#14b8a6'],
    });
    expect(ok.valid).toBe(true);
    expect(ok.violations).toEqual([]);

    // SSRF metadata IP + NFKC fullwidth obfuscated prohibited claim + wrong aspect ratio + off-palette color
    const bad = await service.validateMediaBridgeAsset('biz-1', {
      targetFormat: 'meta_instagram_reel',
      sourceType: 'https_url',
      sourceRef: 'https://169.254.169.254/latest/meta-data/',
      mimeType: 'image/png',
      sizeBytes: 2 * 1024 * 1024,
      widthPx: 1920,
      heightPx: 1080,
      durationSeconds: 120,
      caption: 'Try our \uFF47\uFF55\uFF41\uFF52\uFF41\uFF4E\uFF54\uFF45\uFF45\uFF44\u200B cure today!',
      dominantHexColors: ['#FF0000'],
    });
    expect(bad.valid).toBe(false);
    const codes = bad.violations.map((v) => v.code);
    expect(codes).toContain('SSRF_BLOCKED_HOST');
    expect(codes).toContain('UNSUPPORTED_MIME_TYPE');
    expect(codes).toContain('INVALID_ASPECT_RATIO');
    expect(codes).toContain('DURATION_EXCEEDED');
    expect(codes).toContain('PROHIBITED_BRAND_CLAIM');
    expect(codes).toContain('OFF_PALETTE_COLOR');
  });

  it('rejects malformed brand media guardrails and persists valid guardrails under lockBusinessMeta', async () => {
    const { prisma, state } = makeMockPrisma({ metaData: {} });
    const service = new ConnectorHubService(prisma, {});

    await expect(
      service.updateBrandMediaGuardrails('biz-1', 'user-1', {
        proactiveRefreshLeadMinutes: 2, // below min 5
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.updateBrandMediaGuardrails('biz-1', 'user-1', {
        brandPaletteHexes: ['not-a-hex'],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const updated = await service.updateBrandMediaGuardrails('biz-1', 'user-1', {
      proactiveRefreshLeadMinutes: 90,
      prohibitedClaims: ['miracle cure'],
      brandPaletteHexes: ['#112233'],
      enforceBrandPalette: true,
    });
    expect(updated.proactiveRefreshLeadMinutes).toBe(90);
    expect(updated.brandMediaGuardrails.brandPaletteHexes).toEqual(['#112233']);
    expect(state.lockedIds.length).toBe(1);
  });

  it('protects all ConnectorHubController routes with Auth/Business/ModuleScope/RateLimit guards and handler scopes', async () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, ConnectorHubController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = ConnectorHubController.prototype as unknown as Record<string, unknown>;
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getReadiness as object)).toEqual({
      module: 'settings',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getRefreshPlan as object)).toEqual({
      module: 'settings',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getPolicy as object)).toEqual({
      module: 'settings',
      minLevel: 'read',
    });
    expect(Reflect.getMetadata(MODULE_SCOPE_KEY, proto.setProviderMode as object)).toEqual({
      module: 'settings',
      minLevel: 'admin',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.updateBrandMediaGuardrails as object),
    ).toEqual({
      module: 'settings',
      minLevel: 'admin',
    });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.validateMediaBridgeAsset as object),
    ).toEqual({
      module: 'settings',
      minLevel: 'write',
    });

    const controller = new ConnectorHubController({} as ConnectorHubService);
    await expect(
      controller.setProviderMode('biz-1', 'google_drive', { mode: 'LIVE' }, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(
      controller.updateBrandMediaGuardrails('biz-1', {}, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('blocks LIVE promotion on blank credentials, non-refreshable empty authData, and DB EXPIRED/ERROR rows; supports FACEBOOK_APP_ID & whatsapp_business parity', async () => {
    const { prisma } = makeMockPrisma({
      metaData: {},
      integrationConnections: [
        {
          id: 'ic-stripe-empty',
          businessId: 'biz-1',
          providerKey: 'stripe',
          status: 'CONNECTED',
          authData: {}, // missing secretKey/apiKey/authDataRef!
          scopes: [],
        },
        {
          id: 'ic-drive-blank',
          businessId: 'biz-1',
          providerKey: 'google_drive',
          status: 'CONNECTED',
          authData: {
            accessToken: '   ', // blank token despite future expiry!
            refreshToken: 'ref',
            expiresAt: new Date(NOW + 5 * 60 * 60_000).toISOString(),
          },
          scopes: ['https://www.googleapis.com/auth/drive.readonly'],
        },
        {
          id: 'ic-wa-alias',
          businessId: 'biz-1',
          providerKey: 'whatsapp_business',
          status: 'CONNECTED',
          authData: { apiToken: 'wa-tok' },
          scopes: ['whatsapp_business_messaging'],
        },
      ],
      socialConnections: [
        {
          id: 'sc-ig-1',
          businessId: 'biz-1',
          platform: 'INSTAGRAM',
          status: 'CONNECTED',
          token: 'tok-1',
          refreshToken: 'ref-1',
          expiresAt: new Date(NOW + 10 * 60_000), // urgent
          scopes: 'instagram_basic,instagram_content_publish,pages_show_list',
        },
        {
          id: 'sc-ig-2',
          businessId: 'biz-1',
          platform: 'INSTAGRAM',
          status: 'EXPIRED', // second account EXPIRED despite future expiresAt!
          token: 'tok-2',
          refreshToken: null,
          expiresAt: new Date(NOW + 3 * 60 * 60_000),
          scopes: 'instagram_basic,instagram_content_publish,pages_show_list',
        },
      ],
    });

    const service = new ConnectorHubService(prisma, {
      STRIPE_SECRET_KEY: 'sk_test',
      GOOGLE_CLIENT_ID: 'gid',
      GOOGLE_CLIENT_SECRET: 'gsec',
      WHATSAPP_ACCESS_TOKEN: 'wat',
      WHATSAPP_PHONE_NUMBER_ID: 'wpid',
      FACEBOOK_APP_ID: 'fb-id',
      FACEBOOK_APP_SECRET: 'fb-sec',
    });

    const readiness = await service.getHubReadiness('biz-1', NOW);
    const stripe = readiness.providers.find((p) => p.providerKey === 'stripe');
    expect(stripe?.tokenHealth).toBe('missing');
    expect(stripe?.canPromoteToLive).toBe(false);

    const drive = readiness.providers.find((p) => p.providerKey === 'google_drive');
    expect(drive?.tokenHealth).toBe('missing');
    expect(drive?.canPromoteToLive).toBe(false);

    const wa = readiness.providers.find((p) => p.providerKey === 'whatsapp');
    expect(wa?.connectionStatus).toBe('connected');
    expect(wa?.canPromoteToLive).toBe(true);

    // Multi-row SocialConnection: FACEBOOK_APP_ID alias satisfies env, but broken 2nd IG row blocks LIVE & BOTH rows appear in refresh plan
    const ig = readiness.providers.find((p) => p.providerKey === 'meta_instagram');
    expect(ig?.envConfigured).toBe(true);
    expect(ig?.canPromoteToLive).toBe(false);

    const plan = await service.planProactiveTokenRefresh('biz-1', NOW);
    const igIds = plan.items
      .filter((i) => i.providerKey === 'meta_instagram')
      .map((i) => `${i.connectionId}:${i.priority}:${i.recommendedAction}`);
    expect(igIds).toEqual([
      'sc-ig-1:urgent:auto_refresh',
      'sc-ig-2:reconnect_required:reconnect_oauth',
    ]);
  });

  it('fails closed on enforceBrandPalette without colors, hardened SSRF bypasses, punctuation/combining claims, mixed-format video duration, and bad policy version', async () => {
    const { prisma: badVerPrisma } = makeMockPrisma({
      metaData: { connectorHubPolicy: { version: 2 } },
    });
    const badVerService = new ConnectorHubService(badVerPrisma, {});
    await expect(badVerService.getPolicy('biz-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );

    const { prisma } = makeMockPrisma({
      metaData: {
        connectorHubPolicy: {
          version: 1,
          proactiveRefreshLeadMinutes: 60,
          providerModes: {},
          brandMediaGuardrails: {
            prohibitedClaims: ['guaranteed cure'],
            brandPaletteHexes: ['#0F172A'],
            enforceBrandPalette: true,
          },
        },
      },
    });
    const service = new ConnectorHubService(prisma, {});

    // Saving enforceBrandPalette: true with empty palette -> rejected
    await expect(
      service.updateBrandMediaGuardrails('biz-1', 'user-1', {
        brandPaletteHexes: [],
        enforceBrandPalette: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Missing dominantHexColors + trailing dot SSRF + video without duration + punctuation/combining claim
    const res1 = await service.validateMediaBridgeAsset('biz-1', {
      targetFormat: 'meta_facebook_post',
      sourceType: 'https_url',
      sourceRef: 'https://metadata.google.internal./latest',
      mimeType: 'video/mp4',
      sizeBytes: 1024,
      widthPx: 1080,
      heightPx: 1080,
      overlayText: 'g\u0301uaranteed-cure!',
    });
    expect(res1.valid).toBe(false);
    const c1 = res1.violations.map((v) => v.code);
    expect(c1).toContain('SSRF_BLOCKED_HOST');
    expect(c1).toContain('DURATION_REQUIRED');
    expect(c1).toContain('PROHIBITED_BRAND_CLAIM');
    expect(c1).toContain('OFF_PALETTE_COLOR');

    // Single-label internal host, IPv6 NAT64, non-443 port -> all blocked
    for (const badUrl of [
      'https://redis/asset.jpg',
      'https://[64:ff9b::a9fe:a9fe]/asset.jpg',
      'https://cdn.example.com:6379/asset.jpg',
      'http://cdn.example.com/asset.jpg',
      ['https://', 'user', ':', 'pass', '@cdn.example.com/asset.jpg'].join(''),
    ]) {
      const r = await service.validateMediaBridgeAsset('biz-1', {
        targetFormat: 'google_gbp_post',
        sourceType: 'https_url',
        sourceRef: badUrl,
        mimeType: 'image/jpeg',
        sizeBytes: 1024,
        widthPx: 1200,
        heightPx: 900,
        dominantHexColors: ['#0F172A'],
      });
      expect(r.valid).toBe(false);
    }
  });
});
