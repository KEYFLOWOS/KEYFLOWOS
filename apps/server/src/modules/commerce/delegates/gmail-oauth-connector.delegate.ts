import { BadRequestException, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { providerFailure, readProviderFailureBody } from '../../../core/connectors/provider-failure';
import { PENDING_ROW, isPendingExpired, gmailPendingNotFound, gmailNotConfigured, type PendingGmailOrigin, type PendingBinding, type GmailConnectActor, type PendingGmailBinding, type StagedGmailTokens, type GoogleToken, type OAuthState, type UserInfo } from '../gmail.service';

export interface GmailOAuthConnectorHost {
  readonly clientId: any;
  signState(state: OAuthState): string;
  readonly redirectUri: any;
  readonly clientSecret: any;
  readonly logger: Logger;
  assertStateTenant(businessId: string): void;
  exchangeCodeForTokens(code: string): Promise<GoogleToken>;
  getUserInfo(accessToken: string): Promise<UserInfo>;
  stagePendingTokens(binding: PendingGmailBinding, accountEmail: string, tokens: StagedGmailTokens, origin?: PendingGmailOrigin): Promise<{ pendingId: string }>;
  sweepExpiredPending(businessId: string, now?: any): Promise<void>;
  readonly prisma: PrismaService;
  assertConnectAuthority(businessId: string, actor: GmailConnectActor | undefined): Promise<void>;
  findOwnPending(businessId: string, actorId: string, pendingId: string): Promise<any>;
}

export class GmailOAuthConnectorDelegate {
  constructor(private readonly host: GmailOAuthConnectorHost) {}

  /**
   * The Google consent URL. Its state names the business and the user who
   * asked (R0-CMF5), with a nonce and a 10-minute expiry, HMAC-signed with
   * GOOGLE_STATE_SECRET. The caller has already passed assertConnectAuthority.
   */
  getAuthUrl(businessId: string, userId: string): string {
    if (!this.host.clientId) {
      throw gmailNotConfigured('Google OAuth not configured');
    }

    const state: OAuthState = {
      businessId,
      userId,
      nonce: randomBytes(16).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000,
      purpose: 'gmail',
    };
    
    const signedState = this.host.signState(state);
    
    const scopes = [
      'https://www.googleapis.com/auth/gmail.modify',
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/userinfo.email',
      'https://www.googleapis.com/auth/userinfo.profile',
    ];
    
    const params = new URLSearchParams({
      client_id: this.host.clientId,
      redirect_uri: this.host.redirectUri ?? '',
      response_type: 'code',
      scope: scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state: signedState,
    });
    
    return `https://accounts.google.com/o/oauth2/auth?${params.toString()}`;
  }

  async exchangeCodeForTokens(code: string): Promise<GoogleToken> {
    if (!this.host.clientId || !this.host.clientSecret || !this.host.redirectUri) {
      throw gmailNotConfigured('Google OAuth not configured');
    }

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.host.clientId,
        client_secret: this.host.clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.host.redirectUri,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      this.host.logger.error(`Token exchange failed: ${error}`);
      throw new BadRequestException('Failed to exchange authorization code');
    }

    return response.json();
  }

  async refreshAccessToken(refreshToken: string): Promise<GoogleToken> {
    if (!this.host.clientId || !this.host.clientSecret) {
      throw gmailNotConfigured('Google OAuth not configured');
    }

    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.host.clientId,
        client_secret: this.host.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      }),
    });

    if (!response.ok) {
      // W11-PROVIDER-OUTAGE-503: a 400/401 (invalid_grant: a revoked or expired
      // grant, which needs a reconnect) stays 400; a 5xx or 429 is 503.
      throw providerFailure('gmail', response.status, await readProviderFailureBody(response), 'Failed to refresh access token');
    }

    return response.json();
  }

  async getUserInfo(accessToken: string): Promise<UserInfo> {
    const response = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      throw new BadRequestException('Failed to get user info');
    }

    return response.json();
  }

  /**
   * R0-CMF5: the OAuth callback's half. GET /commerce/gmail/callback needs no
   * login (Google redirects the browser, and the web proxy forwards no
   * session), so it cannot tell who completed consent and must not link
   * anything. It exchanges the code and stores the tokens as a PENDING
   * connection bound to the user and business the verified state names, then
   * hands back the pending id; Business.gmail* is not touched. A state with no
   * user, or a request whose tenant is another business (ST-CMF5-3), stages
   * nothing and calls no Google endpoint.
   */
  async stagePendingConnection(state: OAuthState, code: string): Promise<{ pendingId: string }> {
    if (typeof state?.userId !== 'string' || state.userId.length === 0) {
      throw new BadRequestException('OAuth state names no user');
    }
    if (typeof code !== 'string' || code.length === 0) {
      throw new BadRequestException('Authorization code is required');
    }
    this.host.assertStateTenant(state.businessId);
    const tokens = await this.host.exchangeCodeForTokens(code);
    const userInfo = await this.host.getUserInfo(tokens.access_token);
    return this.host.stagePendingTokens(
      { businessId: state.businessId, userId: state.userId, nonce: state.nonce },
      userInfo.email,
      tokens,
    );
  }

  /**
   * The pending row `pendingId` of this business, staged for `actorId` and
   * inside its window; anything else is GMAIL_PENDING_NOT_FOUND. Expired rows
   * of the business are swept first.
   */
  async findOwnPending(businessId: string, actorId: string, pendingId: string) {
    const now = Date.now();
    await this.host.sweepExpiredPending(businessId, now);
    const row = await this.host.prisma.client.connectorAccount.findFirst({
      where: { id: pendingId, businessId, ...PENDING_ROW },
    });
    if (!row) throw gmailPendingNotFound();
    const binding = (row.settings ?? {}) as Partial<PendingBinding>;
    if (binding.purpose !== 'gmail-connect' || binding.userId !== actorId) throw gmailPendingNotFound();
    if (isPendingExpired(row, now) || typeof row.accountEmail !== 'string' || row.accountEmail.length === 0) {
      throw gmailPendingNotFound();
    }
    return { row, email: row.accountEmail, expiresAt: binding.pendingExpiresAt as string };
  }

  /**
   * R0-CMF5 review ST-CMF5-2: what the owner is about to confirm. Same rule and
   * binding as the confirmation (owner first; this business's row, staged for
   * this user, inside its window); it reads, and consumes nothing.
   */
  async previewPendingConnection(
    businessId: string,
    actor: GmailConnectActor | undefined,
    pendingId: string,
  ): Promise<{ pendingId: string; email: string; expiresAt: string }> {
    await this.host.assertConnectAuthority(businessId, actor);
    const { row, email, expiresAt } = await this.host.findOwnPending(businessId, (actor as GmailConnectActor).id, pendingId);
    return { pendingId: row.id, email, expiresAt };
  }
}
