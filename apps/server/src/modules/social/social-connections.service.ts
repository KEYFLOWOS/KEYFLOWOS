import { BadRequestException, Inject, Injectable, Logger, OnModuleDestroy, Optional, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { isTokenEncrypted } from '../../core/crypto/token-crypto';
import { safeInterval } from '../../core/scheduling/safe-interval';
import { schedulersDisabled } from '../../core/config/env';

const SOCIAL_OAUTH_STATE_PREFIX = 'oauth:social:state:';
const SOCIAL_OAUTH_TTL_SECONDS = 10 * 60;

export interface SocialOAuthSession {
  state: string;
  codeVerifier?: string;
  platform: string;
  businessId: string;
  createdAt: number;
}

function isProductionEnv(): boolean {
  return (process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
}

const ENV_CREDENTIAL_MAP: Record<string, { idKey: string; secretKey: string }> = {
  FACEBOOK: { idKey: 'FACEBOOK_APP_ID', secretKey: 'FACEBOOK_APP_SECRET' },
  INSTAGRAM: { idKey: 'FACEBOOK_APP_ID', secretKey: 'FACEBOOK_APP_SECRET' },
  LINKEDIN: { idKey: 'LINKEDIN_CLIENT_ID', secretKey: 'LINKEDIN_CLIENT_SECRET' },
  TWITTER: { idKey: 'TWITTER_CLIENT_ID', secretKey: 'TWITTER_CLIENT_SECRET' },
  TIKTOK: { idKey: 'TIKTOK_CLIENT_KEY', secretKey: 'TIKTOK_CLIENT_SECRET' },
};

/**
 * FU-DELIVERY-TOKEN-DECRYPT review repair (SEC-DTD-1): the refusal code of a social credential that is already an
 * at-rest ciphertext.
 *
 * SocialConnection.token and refreshToken are encrypted at rest by the token-encryption extension, which stores a value
 * that already has the ciphertext shape ('enc:v1:...') as it is and decrypts it on every read with the one platform
 * key. A settings admin who posted another business's stored token to the manual connect route got it back decrypted
 * in the answer, and social publishing (and a channel sync from social) then used it as this business's credential.
 * A provider credential never has that shape (blanks around it do not change that), so upsertConnection, the writer
 * behind the manual route, the OAuth callbacks and KEY's connect_account, refuses it with nothing written.
 */
export const SOCIAL_CREDENTIAL_CIPHERTEXT = 'SOCIAL_CREDENTIAL_CIPHERTEXT';

@Injectable()
export class SocialConnectionsService implements OnModuleDestroy {
  private readonly logger = new Logger(SocialConnectionsService.name);
  private oauthSessions = new Map<string, SocialOAuthSession>();

  private sessionCleanupInterval: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {
    if (!schedulersDisabled()) {
      this.sessionCleanupInterval = safeInterval('SocialConnectionsService', 5 * 60 * 1000, () => this.cleanExpiredSessions(), this.logger);
    }
  }

  onModuleDestroy() {
    if (this.sessionCleanupInterval) {
      clearInterval(this.sessionCleanupInterval);
      this.sessionCleanupInterval = null;
    }
  }

  private cleanExpiredSessions() {
    const now = Date.now();
    for (const [key, session] of this.oauthSessions) {
      if (now - session.createdAt > SOCIAL_OAUTH_TTL_SECONDS * 1000) {
        this.oauthSessions.delete(key);
      }
    }
  }

  async storeOAuthSession(state: string, data: { codeVerifier?: string; platform: string; businessId: string }): Promise<void> {
    const session: SocialOAuthSession = { state, ...data, createdAt: Date.now() };
    if (this.redis) {
      try {
        await this.redis.setex(`${SOCIAL_OAUTH_STATE_PREFIX}${state}`, SOCIAL_OAUTH_TTL_SECONDS, JSON.stringify(session));
        return;
      } catch (err: unknown) {
        this.logger.error(
          `Failed to persist social OAuth session in Redis: ${err instanceof Error ? err.message : String(err)}`,
        );
        if (isProductionEnv()) {
          throw new ServiceUnavailableException('OAuth session store unavailable');
        }
      }
    } else if (isProductionEnv()) {
      throw new ServiceUnavailableException('OAuth session store unavailable');
    }
    this.oauthSessions.set(state, session);
  }

  async consumeOAuthSession(state: string): Promise<SocialOAuthSession | null> {
    if (this.redis) {
      try {
        const raw = await this.redis.getDel(`${SOCIAL_OAUTH_STATE_PREFIX}${state}`);
        if (!raw) return null;
        return JSON.parse(raw) as SocialOAuthSession;
      } catch (err: unknown) {
        this.logger.error(
          `Failed to consume social OAuth session from Redis: ${err instanceof Error ? err.message : String(err)}`,
        );
        if (isProductionEnv()) {
          throw new ServiceUnavailableException('OAuth session store unavailable');
        }
      }
    } else if (isProductionEnv()) {
      throw new ServiceUnavailableException('OAuth session store unavailable');
    }
    const session = this.oauthSessions.get(state);
    if (session) this.oauthSessions.delete(state);
    if (!session || Date.now() - session.createdAt > SOCIAL_OAUTH_TTL_SECONDS * 1000) {
      return null;
    }
    return session;
  }

  async listConnections(businessId: string) {
    return this.prisma.client.socialConnection.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getConnection(businessId: string, platform: string) {
    return this.prisma.client.socialConnection.findFirst({
      where: { businessId, platform: platform.toUpperCase() },
    });
  }

  async upsertConnection(
    businessId: string,
    data: {
      platform: string;
      platformId?: string;
      accountName?: string;
      profilePicture?: string;
      token: string;
      refreshToken?: string;
      expiresAt?: Date;
      scopes?: string;
    },
  ) {
    for (const [field, value] of [['token', data.token], ['refreshToken', data.refreshToken]] as const) {
      if (typeof value === 'string' && isTokenEncrypted(value.trim())) {
        throw new BadRequestException({
          code: SOCIAL_CREDENTIAL_CIPHERTEXT,
          message: `${field} must be the provider's credential itself; an encrypted value is not accepted.`,
        });
      }
    }
    const platform = data.platform.toUpperCase();
    const existing = await this.prisma.client.socialConnection.findFirst({
      where: {
        businessId,
        platform,
        ...(data.platformId ? { platformId: data.platformId } : {}),
      },
    });

    if (existing) {
      return this.prisma.client.socialConnection.update({
        where: { id: existing.id },
        data: {
          platformId: data.platformId ?? existing.platformId,
          accountName: data.accountName ?? existing.accountName,
          profilePicture: data.profilePicture ?? existing.profilePicture,
          token: data.token,
          refreshToken: data.refreshToken ?? existing.refreshToken,
          expiresAt: data.expiresAt ?? existing.expiresAt,
          scopes: data.scopes ?? existing.scopes,
          status: 'CONNECTED',
        },
      });
    }

    return this.prisma.client.socialConnection.create({
      data: {
        businessId,
        platform,
        platformId: data.platformId,
        accountName: data.accountName,
        profilePicture: data.profilePicture,
        token: data.token,
        refreshToken: data.refreshToken,
        expiresAt: data.expiresAt,
        scopes: data.scopes,
        status: 'CONNECTED',
      },
    });
  }

  async deleteConnection(businessId: string, platform: string, platformId?: string) {
    const result = await this.prisma.client.socialConnection.deleteMany({
      where: {
        businessId,
        platform: platform.toUpperCase(),
        ...(platformId ? { platformId } : {}),
      },
    });
    return { deleted: result.count > 0, count: result.count };
  }

  async getPlatformCredentials(
    businessId: string,
    platform: string,
  ): Promise<{ clientId: string; clientSecret: string } | null> {
    const platformUpper = platform.toUpperCase();

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });

    if (business?.metaData) {
      const meta = business.metaData as Record<string, any>;
      const creds = meta?.socialCredentials?.[platformUpper];
      if (creds?.clientId && creds?.clientSecret) {
        return { clientId: creds.clientId, clientSecret: creds.clientSecret };
      }
    }

    const envMap = ENV_CREDENTIAL_MAP[platformUpper];
    if (envMap) {
      const clientId = process.env[envMap.idKey];
      const clientSecret = process.env[envMap.secretKey];
      if (clientId && clientSecret) {
        return { clientId, clientSecret };
      }
    }

    return null;
  }

  hasPlatformEnvCredentials(platform: string): boolean {
    const envMap = ENV_CREDENTIAL_MAP[platform.toUpperCase()];
    if (!envMap) return false;
    return !!(process.env[envMap.idKey] && process.env[envMap.secretKey]);
  }

}
