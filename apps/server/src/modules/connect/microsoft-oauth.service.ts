import { Logger as __KfNfLogger } from '@nestjs/common';
const __kfNfLogger = new __KfNfLogger('NonFatalError');
import { BadRequestException, Inject, Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { timingSafeStringEqual } from '../../core/security/timing-safe-equal';
import { createHmac, randomBytes } from 'crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { RedisService } from '../../core/redis/redis.service';
import { generatePkcePair, sealPkceVerifier, unsealPkceVerifier } from '../../core/crypto/oauth-pkce';
import { ConnectorActivityService } from '../../core/connectors/connector-activity.service';
import { connectorExportReads } from '../../core/connectors/connector-exports';
import { receiverReadRefusal } from '../../core/auth/receiver-reads';
import { assertMemberModuleLevel } from '../../core/auth/member-module-level';

const MICROSOFT_NONCE_PREFIX = 'oauth:nonce:microsoft:';

function isProductionEnv(): boolean {
  return (process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production';
}

interface OAuthState {
  businessId: string;
  /** SWEEP-P0-SCOPES round 3 (WPH2-1): the member who started the consent, recorded as the account's binder. */
  boundBy: string;
  nonce: string;
  exp: number;
  /** R26: AES-256-GCM sealed RFC 7636 PKCE code_verifier. */
  pkce?: string;
}

const SCOPES = ['Contacts.ReadWrite', 'User.Read', 'offline_access'];

/**
 * Microsoft (Outlook) OAuth flow for the Outlook Contacts connector. Mirrors the
 * shape of GoogleSuiteService but is single-service: Outlook Contacts only.
 */
@Injectable()
export class MicrosoftOAuthService {
  private readonly logger = new Logger(MicrosoftOAuthService.name);
  private readonly clientId = process.env.MICROSOFT_CLIENT_ID;
  private readonly clientSecret = process.env.MICROSOFT_CLIENT_SECRET;
  private readonly tenant = process.env.MICROSOFT_TENANT || 'common';
  private readonly stateSecret = process.env.MICROSOFT_STATE_SECRET || process.env.GOOGLE_STATE_SECRET || '';
  private readonly redirectUri = process.env.MICROSOFT_REDIRECT_URI || '';
  private readonly acceptedStateNonces = new Map<string, number>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ConnectorActivityService) private readonly activity: ConnectorActivityService,
    @Optional() @Inject(RedisService) private readonly redis?: RedisService,
  ) {}

  buildAuthUrl(businessId: string, boundBy: string): string {
    if (!this.clientId) {
      throw new BadRequestException('Microsoft OAuth not configured (MICROSOFT_CLIENT_ID missing)');
    }
    if (!this.redirectUri) {
      throw new BadRequestException('MICROSOFT_REDIRECT_URI not configured');
    }
    if (!this.stateSecret) {
      throw new BadRequestException('MICROSOFT_STATE_SECRET (or GOOGLE_STATE_SECRET) not configured');
    }
    if (!boundBy) throw new BadRequestException('Authentication required');
    const pkce = generatePkcePair();
    const state: OAuthState = {
      businessId,
      boundBy,
      // Math.random() is not a cryptographic source and its output is
      // predictable from prior draws in V8. The state is HMAC-signed, so the
      // nonce is defence in depth rather than the only control — but a
      // guessable nonce makes distinct states guessable too.
      nonce: randomBytes(16).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000,
      pkce: sealPkceVerifier(pkce.codeVerifier, this.stateSecret),
    };
    const signed = this.signState(state);
    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      response_mode: 'query',
      prompt: 'consent',
      code_challenge: pkce.codeChallenge,
      code_challenge_method: pkce.codeChallengeMethod,
      state: signed,
    });
    return `https://login.microsoftonline.com/${this.tenant}/oauth2/v2.0/authorize?${params.toString()}`;
  }

  private async claimStateNonce(nonce: string, exp: number): Promise<boolean> {
    const ttlMs = Math.max(1000, exp - Date.now());
    if (this.redis) {
      try {
        return await this.redis.setNx(`${MICROSOFT_NONCE_PREFIX}${nonce}`, '1', ttlMs);
      } catch (err: unknown) {
        this.logger.error(
          `Failed to claim Microsoft OAuth nonce in Redis: ${err instanceof Error ? err.message : String(err)}`,
        );
        if (isProductionEnv()) {
          throw new ServiceUnavailableException('OAuth state store unavailable');
        }
      }
    } else if (isProductionEnv()) {
      throw new ServiceUnavailableException('OAuth state store unavailable');
    }
    const now = Date.now();
    for (const [key, expiresAt] of this.acceptedStateNonces) {
      if (expiresAt < now) this.acceptedStateNonces.delete(key);
    }
    if (this.acceptedStateNonces.has(nonce)) return false;
    this.acceptedStateNonces.set(nonce, exp);
    return true;
  }

  /**
   * SWEEP-P0-SCOPES round 3 class repair (CLASS A; finding WPH2-1): the account this callback binds is
   * recorded with its binder, the member the signed state names (ConnectorStatus metadata.boundBy, as
   * ConnectorCredentialsService.setCredentials records it for the integration pushes): every push to it
   * sends only contacts that member may open (OutlookContactsSyncService.pushContact). A state that names
   * no binder (one signed before this repair) binds nothing, and the binder's reads are checked again here
   * (a binder narrowed between the start and the callback binds nothing).
   */
  async handleCallback(code: string, signedState: string) {
    const state = this.verifyState(signedState);
    if (!state || typeof state.boundBy !== 'string' || !state.boundBy || typeof state.nonce !== 'string' || !state.nonce) {
      throw new BadRequestException('Invalid or expired OAuth state');
    }
    const codeVerifier = state.pkce ? unsealPkceVerifier(state.pkce, this.stateSecret) : null;
    if (!codeVerifier) {
      throw new BadRequestException('Invalid or expired OAuth state');
    }
    const claimed = await this.claimStateNonce(state.nonce, state.exp);
    if (!claimed) {
      this.logger.warn('Microsoft OAuth state already used');
      throw new BadRequestException('Invalid or expired OAuth state');
    }
    if (!this.clientId || !this.clientSecret || !this.redirectUri) {
      throw new BadRequestException('Microsoft OAuth not configured');
    }
    const binder = await this.prisma.client.user.findUnique({ where: { id: state.boundBy }, select: { role: true } });
    // PR #209 review (Codex P2): the consent start needs settings admin (MicrosoftOAuthController), and a
    // binder whose settings admin is withdrawn before the callback binds nothing, so the start's rule is
    // checked again here, as ModuleScopeGuard reads it, before the code is exchanged.
    await assertMemberModuleLevel(this.prisma, state.businessId, { id: state.boundBy, role: binder?.role ?? undefined }, 'settings', 'admin').catch(
      (e: unknown) => {
        throw new BadRequestException(e instanceof Error ? e.message : 'settings requires admin access');
      },
    );
    const refusal = await receiverReadRefusal(
      this.prisma,
      state.businessId,
      { id: state.boundBy, role: binder?.role ?? undefined },
      connectorExportReads('outlook_contacts') ?? [],
      'connecting outlook_contacts, which receives the business\'s crm records,',
    );
    if (refusal) throw new BadRequestException(refusal);

    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${this.tenant}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: this.clientId,
          client_secret: this.clientSecret,
          redirect_uri: this.redirectUri,
          grant_type: 'authorization_code',
          code,
          code_verifier: codeVerifier,
          scope: SCOPES.join(' '),
        }),
      },
    );
    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      this.logger.error(`MS token exchange failed: ${err}`);
      throw new BadRequestException('Failed to exchange code for tokens');
    }
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    let email = '';
    try {
      const ur = await fetch('https://graph.microsoft.com/v1.0/me', {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (ur.ok) {
        const ui = (await ur.json()) as { mail?: string; userPrincipalName?: string };
        email = ui.mail || ui.userPrincipalName || '';
      }
    } catch (e) {
      this.logger.warn(`Failed to fetch MS userinfo: ${e instanceof Error ? e.message : e}`);
    }

    const expiry = new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000);
    await this.prisma.client.business.update({
      where: { id: state.businessId },
      data: {
        msContactsEmail: email || null,
        msContactsAccessToken: tokens.access_token,
        ...(tokens.refresh_token ? { msContactsRefreshToken: tokens.refresh_token } : {}),
        msContactsTokenExpiry: expiry,
      },
    });

    // Verify scope works with a cheap probe
    let ok = true;
    let error: string | null = null;
    try {
      const probe = await fetch('https://graph.microsoft.com/v1.0/me/contacts?$top=1', {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (!probe.ok) {
        ok = false;
        error = `Graph API ${probe.status}`;
      }
    } catch (e) {
      ok = false;
      error = e instanceof Error ? e.message : 'network error';
    }

    const stored = await this.prisma.client.connectorStatus.findUnique({
      where: { businessId_connectorType: { businessId: state.businessId, connectorType: 'outlook_contacts' } },
      select: { metadata: true },
    });
    const kept = stored?.metadata && typeof stored.metadata === 'object' && !Array.isArray(stored.metadata) ? (stored.metadata as Record<string, unknown>) : {};
    const metadata = { ...kept, boundBy: state.boundBy };
    await this.prisma.client.connectorStatus.upsert({
      where: {
        businessId_connectorType: {
          businessId: state.businessId,
          connectorType: 'outlook_contacts',
        },
      },
      create: {
        businessId: state.businessId,
        connectorType: 'outlook_contacts',
        status: ok ? 'connected' : 'error',
        connectedAt: new Date(),
        connectedAccount: email || null,
        lastError: ok ? null : error,
        lastErrorAt: ok ? null : new Date(),
        errorCount: ok ? 0 : 1,
        metadata,
      },
      update: {
        status: ok ? 'connected' : 'error',
        connectedAt: new Date(),
        connectedAccount: email || null,
        lastError: ok ? null : error,
        lastErrorAt: ok ? null : new Date(),
        ...(ok ? { errorCount: 0 } : {}),
        metadata,
      },
    });
    await this.activity.record({
      businessId: state.businessId,
      connectorType: 'outlook_contacts',
      action: 'connect',
      status: ok ? 'success' : 'failure',
      message: ok
        ? `Connected Outlook Contacts (${email})`
        : `OAuth granted but live verification failed: ${error ?? 'unknown'}`,
    });
    return { businessId: state.businessId, email, ok, error };
  }

  private signState(state: OAuthState): string {
    const payload = JSON.stringify(state);
    const sig = createHmac('sha256', this.stateSecret).update(payload).digest('hex');
    return Buffer.from(`${payload}.${sig}`).toString('base64');
  }

  private verifyState(signed: string): OAuthState | null {
    if (!this.stateSecret) return null;
    try {
      const decoded = Buffer.from(signed, 'base64').toString('utf-8');
      const i = decoded.lastIndexOf('.');
      if (i === -1) return null;
      const payload = decoded.slice(0, i);
      const sig = decoded.slice(i + 1);
      const expected = createHmac('sha256', this.stateSecret).update(payload).digest('hex');
      if (!timingSafeStringEqual(sig, expected)) return null;
      const state: OAuthState = JSON.parse(payload);
      if (state.exp < Date.now()) return null;
      return state;
    } catch (__nfErr) { __kfNfLogger.warn(`[microsoft-oauth.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      return null;
    }
  }
}
