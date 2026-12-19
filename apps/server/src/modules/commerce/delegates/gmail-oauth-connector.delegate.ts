import { BadRequestException, Logger } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { providerFailure, readProviderFailureBody } from '../../../core/connectors/provider-failure';
import { PENDING_ROW, isPendingExpired, gmailPendingNotFound, gmailNotConfigured, type PrismaTx, type GmailLiveCheck, type PendingGmailOrigin, type PendingBinding, type GmailConnectActor, type PendingGmailBinding, type StagedGmailTokens, type GoogleToken, type OAuthState, type UserInfo } from '../gmail.service';

export interface GmailOAuthConnectorHost {
  readonly prisma: PrismaService;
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
  assertConnectAuthority(businessId: string, actor: GmailConnectActor | undefined): Promise<void>;
  findOwnPending(businessId: string, actorId: string, pendingId: string): Promise<any>;
}

export class GmailOAuthConnectorDelegate {
  constructor(private readonly host: GmailOAuthConnectorHost) {}

  /**
   * R0-CMF5 review 2 CMF5R-1: a mailbox staged by the Google Suite sign-in is
   * recorded as the gmail connector when the owner confirms it, as that sign-in
   * did when it linked the mailbox itself: connector_statuses connected (intake
   * on, GmailConnector being a Key Inbox 'communication' connector) or error
   * with the live check's message, and one connector activity row. In the
   * confirmation's transaction; no token is written to either.
   */
  async recordSuiteGmailConnector(
    tx: PrismaTx,
    businessId: string,
    email: string,
    verification: Partial<GmailLiveCheck> | undefined,
  ): Promise<void> {
    const ok = verification?.ok === true;
    const error = ok
      ? null
      : (typeof verification?.error === 'string' && verification.error.length > 0 ? verification.error : 'The live Gmail check did not complete');
    const account = typeof verification?.account === 'string' && verification.account.length > 0 ? verification.account : email;
    const now = new Date();
    await tx.connectorStatus.upsert({
      where: { businessId_connectorType: { businessId, connectorType: 'gmail' } },
      create: {
        businessId,
        connectorType: 'gmail',
        status: ok ? 'connected' : 'error',
        connectedAt: now,
        connectedAccount: account,
        intakeEnabled: true,
        lastError: error,
        lastErrorAt: ok ? null : now,
        errorCount: ok ? 0 : 1,
      },
      update: {
        status: ok ? 'connected' : 'error',
        connectedAt: now,
        connectedAccount: account,
        lastError: error,
        lastErrorAt: ok ? null : now,
        ...(ok ? { errorCount: 0 } : {}),
      },
    });
    await tx.connectorActivityLog.create({
      data: {
        businessId,
        connectorType: 'gmail',
        action: 'connect',
        status: ok ? 'success' : 'failure',
        message: ok
          ? `Connected via unified Google sign-in (${email}) — live verification OK`
          : `OAuth granted but live verification failed: ${error}`,
      },
    });
  }

  /**
   * R0-CMF6: the gmail connector row (written connected by a Google Suite
   * confirmation, CMF5R-1, or by the connector routes) follows the mailbox: a
   * disconnect marks it disconnected in the disconnect's transaction, so the
   * nightly sync stops trying a mailbox that is gone ("Gmail not connected").
   * One UPDATE: no row is written when there is none, and only this business's
   * gmail row is touched.
   */
  async markGmailConnectorDisconnected(tx: PrismaTx, businessId: string): Promise<void> {
    await tx.$queryRaw`
      UPDATE connector_statuses SET status = 'disconnected', updated_at = NOW()
       WHERE business_id = ${businessId} AND connector_type = 'gmail'
       RETURNING id`;
  }

  /**
   * R0-CMF6 review CR-CMF6-1: the other half of following the mailbox. A
   * mailbox confirmed through the commerce Gmail flow is recorded on the gmail
   * connector row when there is one (connected, the confirmed address, a fresh
   * connection time and no error, as a Google Suite confirmation with a passing
   * live check records it), so a mailbox disconnected (row marked
   * disconnected) and connected again is selected by the nightly sync again.
   * One UPDATE in the confirmation's transaction: no row is written when there
   * is none (the commerce flow creates none, as on the base), intake and
   * processing settings are left as they are, and only this business's gmail
   * row is touched.
   */
  async markGmailConnectorConnected(tx: PrismaTx, businessId: string, email: string): Promise<void> {
    await tx.$queryRaw`
      UPDATE connector_statuses
         SET status = 'connected', connected_account = ${email}, connected_at = NOW(),
             last_error = NULL, last_error_at = NULL, error_count = 0, updated_at = NOW()
       WHERE business_id = ${businessId} AND connector_type = 'gmail'
       RETURNING id`;
  }

  /**
   * R0-CMF5 review ST-CMF5-5: pending rows past their window are removed
   * whenever this business's connection is staged, previewed, confirmed,
   * read or disconnected, so an unconfirmed consent's refresh token does not
   * outlive its window by more than the business's next Gmail call.
   */
  async sweepExpiredPending(businessId: string, now = Date.now()): Promise<void> {
    const db = this.host.prisma.client;
    const rows = await db.connectorAccount.findMany({
      where: { businessId, ...PENDING_ROW },
      select: { id: true, createdAt: true, settings: true },
    });
    const expired = rows.filter((row) => isPendingExpired(row, now)).map((row) => row.id);
    if (expired.length === 0) return;
    await db.connectorAccount.deleteMany({ where: { businessId, ...PENDING_ROW, id: { in: expired } } });
  }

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
