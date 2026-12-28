import { BadRequestException, Inject, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { schedulersDisabled } from '../../core/config/env';
import { safeInterval } from '../../core/scheduling/safe-interval';
import { runForTenant } from '../../core/tenant/tenant-context';
import { SocialConnectionsService } from './social-connections.service';

const SWEEP_INTERVAL_MS = 30 * 60 * 1000; // 30 minutes
const EXPIRY_LEAD_WINDOW_MS = 24 * 60 * 60 * 1000; // Refresh tokens expiring within 24h
const SUPPORTED_OAUTH_PLATFORMS = ['FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'TWITTER', 'TIKTOK'] as const;

export interface SocialPlatformReadiness {
  platform: string;
  oauthCredentialsConfigured: boolean;
  connected: boolean;
  status: string;
  accountName: string | null;
  connectionId: string | null;
  expiresAt: string | null;
  expiresSoon: boolean;
  canAutoRefresh: boolean;
  connectEndpoint: string;
  setupPath: string;
}

export interface TokenRefreshResult {
  connectionId: string;
  platform: string;
  refreshed: boolean;
  expiresAt: string | null;
  status: string;
  error?: string;
}

@Injectable()
export class SocialTokenRefreshService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SocialTokenRefreshService.name);
  private interval: ReturnType<typeof setInterval> | null = null;
  private sweeping = false;
  private readonly fetchImpl: typeof fetch;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SocialConnectionsService) private readonly connections: SocialConnectionsService,
    @Optional() fetchImpl?: typeof fetch,
  ) {
    this.fetchImpl = fetchImpl ?? fetch;
  }

  onModuleInit() {
    if (schedulersDisabled()) {
      this.logger.log('Social token refresh scheduler disabled in test/scheduler-off mode');
      return;
    }
    this.interval = safeInterval(
      'SocialTokenRefreshService',
      SWEEP_INTERVAL_MS,
      () => this.sweepExpiringTokens(),
      this.logger,
    );
  }

  onModuleDestroy() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
    }
  }

  async getConnectionReadiness(businessId: string): Promise<{
    businessId: string;
    connectedCount: number;
    expiringSoonCount: number;
    platforms: SocialPlatformReadiness[];
  }> {
    const existing = await this.connections.listConnections(businessId);
    const now = Date.now();
    const platforms: SocialPlatformReadiness[] = [];

    for (const platform of SUPPORTED_OAUTH_PLATFORMS) {
      const creds = await this.connections.getPlatformCredentials(businessId, platform);
      const conn = existing.find((c) => c.platform.toUpperCase() === platform);
      const expiresAtMs = conn?.expiresAt ? new Date(conn.expiresAt).getTime() : null;
      const expiresSoon = expiresAtMs !== null && expiresAtMs - now < EXPIRY_LEAD_WINDOW_MS;
      const isConnected = !!conn && conn.status === 'CONNECTED';
      const canAutoRefresh =
        isConnected &&
        (platform === 'FACEBOOK' || platform === 'INSTAGRAM' || Boolean(conn?.refreshToken));

      platforms.push({
        platform,
        oauthCredentialsConfigured: Boolean(creds),
        connected: isConnected,
        status: conn?.status ?? 'DISCONNECTED',
        accountName: conn?.accountName ?? null,
        connectionId: conn?.id ?? null,
        expiresAt: conn?.expiresAt ? new Date(conn.expiresAt).toISOString() : null,
        expiresSoon,
        canAutoRefresh,
        connectEndpoint: `/social/businesses/${encodeURIComponent(businessId)}/connections/${platform.toLowerCase()}/oauth/start`,
        setupPath: '/app/store',
      });
    }

    return {
      businessId,
      connectedCount: platforms.filter((p) => p.connected).length,
      expiringSoonCount: platforms.filter((p) => p.connected && p.expiresSoon).length,
      platforms,
    };
  }

  async refreshConnectionToken(businessId: string, connectionId: string): Promise<TokenRefreshResult> {
    const conn = await this.prisma.client.socialConnection.findFirst({
      where: { id: connectionId, businessId },
    });
    if (!conn) {
      throw new NotFoundException('Social connection not found');
    }

    const platform = conn.platform.toUpperCase();
    const creds = await this.connections.getPlatformCredentials(businessId, platform);
    if (!creds) {
      throw new BadRequestException(`OAuth credentials are not configured for ${platform}`);
    }

    try {
      let nextToken: string | null = null;
      let nextRefreshToken: string | undefined = conn.refreshToken ?? undefined;
      let expiresInSeconds: number | null = null;

      if (platform === 'TWITTER') {
        if (!conn.refreshToken) {
          throw new BadRequestException('X/Twitter connection has no refresh token. Reconnect with offline.access scope.');
        }
        const basicAuth = Buffer.from(`${creds.clientId}:${creds.clientSecret}`).toString('base64');
        const res = await this.fetchImpl('https://api.twitter.com/2/oauth2/token', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Authorization: `Basic ${basicAuth}`,
          },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: conn.refreshToken,
            client_id: creds.clientId,
          }).toString(),
        });
        const data = (await res.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
          error?: string;
        };
        if (!res.ok || !data.access_token) {
          return await this.markExpired(conn.id, platform, data.error_description || data.error || `HTTP ${res.status}`);
        }
        nextToken = data.access_token;
        if (data.refresh_token) nextRefreshToken = data.refresh_token;
        expiresInSeconds = data.expires_in ?? 7200;
      } else if (platform === 'LINKEDIN') {
        if (!conn.refreshToken) {
          throw new BadRequestException('LinkedIn connection has no refresh token. Reconnect LinkedIn to renew.');
        }
        const res = await this.fetchImpl('https://www.linkedin.com/oauth/v2/accessToken', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: conn.refreshToken,
            client_id: creds.clientId,
            client_secret: creds.clientSecret,
          }).toString(),
        });
        const data = (await res.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
          error?: string;
        };
        if (!res.ok || !data.access_token) {
          return await this.markExpired(conn.id, platform, data.error_description || data.error || `HTTP ${res.status}`);
        }
        nextToken = data.access_token;
        if (data.refresh_token) nextRefreshToken = data.refresh_token;
        expiresInSeconds = data.expires_in ?? 60 * 24 * 60 * 60;
      } else if (platform === 'TIKTOK') {
        if (!conn.refreshToken) {
          throw new BadRequestException('TikTok connection has no refresh token. Reconnect TikTok to renew.');
        }
        const res = await this.fetchImpl('https://open.tiktokapis.com/v2/oauth/token/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_key: creds.clientId,
            client_secret: creds.clientSecret,
            grant_type: 'refresh_token',
            refresh_token: conn.refreshToken,
          }).toString(),
        });
        const data = (await res.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
          error?: string;
        };
        if (!res.ok || !data.access_token) {
          return await this.markExpired(conn.id, platform, data.error_description || data.error || `HTTP ${res.status}`);
        }
        nextToken = data.access_token;
        if (data.refresh_token) nextRefreshToken = data.refresh_token;
        expiresInSeconds = data.expires_in ?? 86400;
      } else if (platform === 'FACEBOOK' || platform === 'INSTAGRAM') {
        const url =
          `https://graph.facebook.com/v19.0/oauth/access_token?grant_type=fb_exchange_token` +
          `&client_id=${encodeURIComponent(creds.clientId)}` +
          `&client_secret=${encodeURIComponent(creds.clientSecret)}` +
          `&fb_exchange_token=${encodeURIComponent(conn.token)}`;
        const res = await this.fetchImpl(url);
        const data = (await res.json()) as {
          access_token?: string;
          expires_in?: number;
          error?: { message?: string };
        };
        if (!res.ok || !data.access_token) {
          return await this.markExpired(conn.id, platform, data.error?.message || `HTTP ${res.status}`);
        }
        nextToken = data.access_token;
        expiresInSeconds = data.expires_in ?? 60 * 24 * 60 * 60;
      } else {
        throw new BadRequestException(`Token refresh is not supported for platform "${platform}"`);
      }

      const nextExpiresAt = expiresInSeconds ? new Date(Date.now() + expiresInSeconds * 1000) : null;
      await this.prisma.client.socialConnection.update({
        where: { id: conn.id },
        data: {
          token: nextToken,
          refreshToken: nextRefreshToken,
          expiresAt: nextExpiresAt,
          status: 'CONNECTED',
        },
      });

      return {
        connectionId: conn.id,
        platform,
        refreshed: true,
        expiresAt: nextExpiresAt ? nextExpiresAt.toISOString() : null,
        status: 'CONNECTED',
      };
    } catch (err: unknown) {
      if (err instanceof BadRequestException || err instanceof NotFoundException) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed refreshing ${platform} connection ${conn.id}: ${msg}`);
      return {
        connectionId: conn.id,
        platform,
        refreshed: false,
        expiresAt: conn.expiresAt ? new Date(conn.expiresAt).toISOString() : null,
        status: conn.status,
        error: msg,
      };
    }
  }

  private async markExpired(connectionId: string, platform: string, error: string): Promise<TokenRefreshResult> {
    await this.prisma.client.socialConnection.update({
      where: { id: connectionId },
      data: { status: 'EXPIRED' },
    });
    return {
      connectionId,
      platform,
      refreshed: false,
      expiresAt: null,
      status: 'EXPIRED',
      error,
    };
  }

  async sweepExpiringTokens(): Promise<{ checked: number; refreshed: number; expired: number }> {
    if (this.sweeping) return { checked: 0, refreshed: 0, expired: 0 };
    this.sweeping = true;
    let checked = 0;
    let refreshed = 0;
    let expired = 0;
    try {
      const cutoff = new Date(Date.now() + EXPIRY_LEAD_WINDOW_MS);
      const expiring = await this.prisma.client.socialConnection.findMany({
        where: {
          status: 'CONNECTED',
          expiresAt: { not: null, lte: cutoff },
        },
        take: 50,
      });

      for (const conn of expiring) {
        checked += 1;
        try {
          const result = await runForTenant(conn.businessId, () =>
            this.refreshConnectionToken(conn.businessId, conn.id),
          );
          if (result.refreshed) refreshed += 1;
          else if (result.status === 'EXPIRED') expired += 1;
        } catch (err: unknown) {
          this.logger.warn(
            `Skipping token refresh for ${conn.platform} (${conn.id}): ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    } finally {
      this.sweeping = false;
    }
    return { checked, refreshed, expired };
  }
}
