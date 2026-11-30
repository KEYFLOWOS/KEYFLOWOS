import 'reflect-metadata';
import { createHash } from 'crypto';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RedisService } from '../redis/redis.service';
import { SocialConnectionsService } from '../../modules/social/social-connections.service';
import { GoogleSuiteService } from '../connectors/google-suite.service';
import { MicrosoftOAuthService } from '../../modules/connect/microsoft-oauth.service';

describe('SEC-OAUTH-PKCE-AND-REDIS-STATE (R26 + REC-SOCIAL-OAUTH-STATE)', () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) delete process.env[k];
    }
    Object.assign(process.env, savedEnv);
  });

  it('RedisService.getDel atomically reads and deletes a key (using native getdel or MULTI fallback)', async () => {
    const nativeGetDel = vi.fn(async () => '{"ok":true}');
    const svcNative = new RedisService({ getdel: nativeGetDel } as never);
    const getDelNative = (svcNative as unknown as { getDel?: (k: string) => Promise<string | null> }).getDel;
    expect(typeof getDelNative).toBe('function');
    await expect(getDelNative!.call(svcNative, 'oauth:social:state:abc')).resolves.toBe('{"ok":true}');
    expect(nativeGetDel).toHaveBeenCalledWith('oauth:social:state:abc');

    const exec = vi.fn(async () => [
      [null, '{"fallback":true}'],
      [null, 1],
    ]);
    const multiObj = { get: vi.fn().mockReturnThis(), del: vi.fn().mockReturnThis(), exec };
    const svcMulti = new RedisService({ multi: vi.fn(() => multiObj) } as never);
    const getDelMulti = (svcMulti as unknown as { getDel?: (k: string) => Promise<string | null> }).getDel;
    await expect(getDelMulti!.call(svcMulti, 'oauth:social:state:def')).resolves.toBe('{"fallback":true}');
    expect(multiObj.get).toHaveBeenCalledWith('oauth:social:state:def');
    expect(multiObj.del).toHaveBeenCalledWith('oauth:social:state:def');
  });

  it('SocialConnectionsService stores and atomically consumes OAuth sessions in Redis (single-use, 600s TTL) and fails closed in production when Redis is unavailable', async () => {
    const store = new Map<string, string>();
    const redis = {
      setex: vi.fn(async (key: string, _ttl: number, value: string) => {
        store.set(key, value);
      }),
      getDel: vi.fn(async (key: string) => {
        const val = store.get(key) ?? null;
        store.delete(key);
        return val;
      }),
    };
    const svc = new (SocialConnectionsService as unknown as new (...args: unknown[]) => SocialConnectionsService)(
      {} as never,
      redis,
    );
    try {
      await svc.storeOAuthSession('state_tok_1', {
        codeVerifier: 'ver_123',
        platform: 'TWITTER',
        businessId: 'biz_1',
      });
      expect(redis.setex).toHaveBeenCalledWith(
        'oauth:social:state:state_tok_1',
        600,
        expect.stringContaining('"businessId":"biz_1"'),
      );

      const first = await svc.consumeOAuthSession('state_tok_1');
      expect(first).toMatchObject({
        state: 'state_tok_1',
        codeVerifier: 'ver_123',
        platform: 'TWITTER',
        businessId: 'biz_1',
      });
      // Replay returns null
      const replay = await svc.consumeOAuthSession('state_tok_1');
      expect(replay).toBeNull();
    } finally {
      svc.onModuleDestroy();
    }

    // Production fail-closed when Redis is absent or errors
    process.env.NODE_ENV = 'production';
    const noRedisSvc = new (SocialConnectionsService as unknown as new (...args: unknown[]) => SocialConnectionsService)(
      {} as never,
    );
    try {
      await expect(
        noRedisSvc.storeOAuthSession('state_prod', { platform: 'FACEBOOK', businessId: 'biz_1' }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(noRedisSvc.consumeOAuthSession('state_prod')).rejects.toBeInstanceOf(ServiceUnavailableException);
    } finally {
      noRedisSvc.onModuleDestroy();
    }
  });

  it('GoogleSuiteService enforces PKCE S256 (challenge in authorize URL, sealed verifier in state, code_verifier on token exchange) and Redis single-use nonces', async () => {
    process.env.GOOGLE_CLIENT_ID = 'goog-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'goog-client-secret';
    process.env.GOOGLE_STATE_SECRET = 'goog-state-secret-0123456789abcdef';
    process.env.GOOGLE_SUITE_REDIRECT_URI = 'http://localhost:3001/api/connect/google-suite/callback';

    const claimedNonces = new Set<string>();
    const redis = {
      setNx: vi.fn(async (key: string) => {
        if (claimedNonces.has(key)) return false;
        claimedNonces.add(key);
        return true;
      }),
    };
    const prisma = {
      client: {
        business: { update: vi.fn(async () => ({})) },
        connectorStatus: { upsert: vi.fn(async () => ({})) },
      },
    };
    const registry = { get: vi.fn(() => null) };
    const activity = { record: vi.fn(async () => ({})) };
    const moduleRef = { get: vi.fn() };

    const svc = new (GoogleSuiteService as unknown as new (...args: unknown[]) => GoogleSuiteService)(
      prisma,
      registry,
      activity,
      moduleRef,
      redis,
    );

    const authUrl = svc.buildAuthUrl('biz_1', ['calendar'], 'user_1');
    const parsed = new URL(authUrl);
    const challenge = parsed.searchParams.get('code_challenge');
    const method = parsed.searchParams.get('code_challenge_method');
    const signedState = parsed.searchParams.get('state')!;

    expect(method).toBe('S256');
    expect(challenge).toBeTruthy();

    let capturedVerifier: string | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === 'https://oauth2.googleapis.com/token') {
          const body = new URLSearchParams(String(init?.body ?? ''));
          capturedVerifier = body.get('code_verifier');
          return {
            ok: true,
            json: async () => ({
              access_token: 'ya29.test',
              refresh_token: '1//refresh',
              expires_in: 3600,
              scope: 'https://www.googleapis.com/auth/calendar',
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({ email: 'owner@continental.tt' }),
        };
      }),
    );

    await svc.handleCallback('auth-code-1', signedState);

    expect(capturedVerifier).toBeTruthy();
    expect(signedState).not.toContain(capturedVerifier!);
    expect(createHash('sha256').update(capturedVerifier!).digest('base64url')).toBe(challenge);
    expect(redis.setNx).toHaveBeenCalledTimes(1);

    // Replaying the exact same signedState must be refused by Redis setNx!
    await expect(svc.handleCallback('auth-code-2', signedState)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('MicrosoftOAuthService enforces PKCE S256 (challenge in authorize URL, code_verifier on token exchange) and Redis single-use nonces', async () => {
    process.env.MICROSOFT_CLIENT_ID = 'ms-client-id';
    process.env.MICROSOFT_CLIENT_SECRET = 'ms-client-secret';
    process.env.MICROSOFT_STATE_SECRET = 'ms-state-secret-0123456789abcdef';
    process.env.MICROSOFT_REDIRECT_URI = 'http://localhost:3001/api/connect/microsoft/callback';

    const claimedNonces = new Set<string>();
    const redis = {
      setNx: vi.fn(async (key: string) => {
        if (claimedNonces.has(key)) return false;
        claimedNonces.add(key);
        return true;
      }),
    };
    const prisma = {
      client: {
        user: { findUnique: vi.fn(async () => ({ role: 'OWNER' })) },
        membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })) },
        business: { update: vi.fn(async () => ({})) },
        connectorStatus: {
          findUnique: vi.fn(async () => null),
          upsert: vi.fn(async () => ({})),
        },
      },
    };
    const activity = { record: vi.fn(async () => ({})) };

    const svc = new (MicrosoftOAuthService as unknown as new (...args: unknown[]) => MicrosoftOAuthService)(
      prisma,
      activity,
      redis,
    );

    const authUrl = svc.buildAuthUrl('biz_1', 'user_owner');
    const parsed = new URL(authUrl);
    const challenge = parsed.searchParams.get('code_challenge');
    const method = parsed.searchParams.get('code_challenge_method');
    const signedState = parsed.searchParams.get('state')!;

    expect(method).toBe('S256');
    expect(challenge).toBeTruthy();

    let capturedVerifier: string | null = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.includes('/oauth2/v2.0/token')) {
          const body = new URLSearchParams(String(init?.body ?? ''));
          capturedVerifier = body.get('code_verifier');
          return {
            ok: true,
            json: async () => ({
              access_token: 'ms-access-tok',
              refresh_token: 'ms-refresh-tok',
              expires_in: 3600,
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({ mail: 'owner@meddomain.tt' }),
        };
      }),
    );

    await svc.handleCallback('ms-code-1', signedState);

    expect(capturedVerifier).toBeTruthy();
    expect(signedState).not.toContain(capturedVerifier!);
    expect(createHash('sha256').update(capturedVerifier!).digest('base64url')).toBe(challenge);
    expect(redis.setNx).toHaveBeenCalledTimes(1);

    // Replaying the exact same signedState must be refused!
    await expect(svc.handleCallback('ms-code-2', signedState)).rejects.toBeInstanceOf(BadRequestException);
  });
});
