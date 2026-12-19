import { Logger as __KfNfLogger } from '@nestjs/common';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { timingSafeStringEqual } from '../../core/security/timing-safe-equal';
import { createHmac, randomBytes } from 'crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { isBusinessOwnerMember } from '../../core/auth/business-owner';
import { GmailConnector } from '../../core/connectors/implementations/gmail.connector';
import { decryptToken, encryptToken } from '../../core/crypto/token-crypto';
import { getCurrentBusinessId } from '../../core/tenant/tenant-context';
import type { Prisma } from '@prisma/client';
import { GmailMailboxOpsDelegate, type GmailMailboxOpsHost } from './delegates/gmail-mailbox-ops.delegate';
import { GmailOAuthConnectorDelegate, type GmailOAuthConnectorHost } from './delegates/gmail-oauth-connector.delegate';

const __kfNfLogger = new __KfNfLogger('NonFatalError');

/**
 * R0-CMF5-GMAIL-CONNECT-BINDING (COST-LEDGER-001 section 7 items 4 and 5;
 * R0-07 review ST-2, ST-3). The mailbox invoices, reminders, receipts and
 * quotes are sent from is business configuration, so connecting, replacing and
 * disconnecting it is OWNER only (owner ruling D-11).
 */
export const GMAIL_OWNER_ONLY = 'GMAIL_OWNER_ONLY';

const GMAIL_OWNER_ONLY_MESSAGE = 'Only the business owner can connect, replace or disconnect the business mailbox';

export const GMAIL_PENDING_NOT_FOUND = 'GMAIL_PENDING_NOT_FOUND';

/**
 * R0-CMF5 review ST-CMF5-2: the confirmation names the mailbox the owner was
 * shown (GET .../gmail/pending/:id), and it must be the staged one.
 */
export const GMAIL_PENDING_EMAIL_MISMATCH = 'GMAIL_PENDING_EMAIL_MISMATCH';

/**
 * R0-CMF5 review ST-CMF5-3: the request's tenant (TenantInterceptor) is not the
 * business the verified OAuth state names, so nothing is staged.
 */
export const GMAIL_STATE_TENANT_MISMATCH = 'GMAIL_STATE_TENANT_MISMATCH';

/**
 * R0-CMF5 review 2 SEC-CMF5-R3: the consent returned no refresh token, so the
 * staged mailbox could never send once its hour-long access token expires, and
 * the business's stored refresh token belongs to another mailbox (or there is
 * none). Nothing is linked; the stored mailbox stays whole.
 */
export const GMAIL_PENDING_NO_REFRESH_TOKEN = 'GMAIL_PENDING_NO_REFRESH_TOKEN';

type PrismaTx = Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0];

/** Why the actor passed the owner rule; recorded on the audit row. */
type ConnectStanding = 'OWNER' | 'SUPER_ADMIN';

/**
 * How long a Gmail connection the callback staged waits for its confirmation.
 * The OAuth state itself lives 10 minutes; this covers the consent screen and
 * the confirmation that follows it.
 */
const PENDING_WINDOW_MS = 15 * 60 * 1000;

/**
 * Where a staged connection lives: an existing connector_accounts row (no
 * schema change). Its token columns are ciphertext by contract
 * (token-encryption-coverage.integration.test.ts, HANDLED_ELSEWHERE), so the
 * tokens are written through encryptToken here. No other code reads
 * ConnectorAccount, so a PENDING row is never taken for a live connection:
 * sendEmail and every inbox read use Business.gmail* only.
 */
export const PENDING_ROW = { provider: 'GOOGLE', service: 'GMAIL', status: 'PENDING' } as const;

/** The live Gmail check the Google Suite callback made with the fresh access token (no token in it). */
export interface GmailLiveCheck {
  ok: boolean;
  account: string | null;
  error: string | null;
}

/**
 * R0-CMF5 review 2 CMF5R-1: where a staged connection came from. The Google
 * Suite sign-in recorded the mailbox as the gmail connector (connector_statuses,
 * which the nightly sync reads, and a connector activity row) when it linked it
 * directly; now that it only stages, the confirmation records it, with the live
 * check the callback made. The commerce callback never recorded it, and still
 * does not.
 */
export interface PendingGmailOrigin {
  source: 'google-suite';
  verification: GmailLiveCheck;
}

/** What a staged connection is bound to (connector_accounts.settings). */
export interface PendingBinding {
  purpose: 'gmail-connect';
  userId: string;
  nonce: string;
  pendingExpiresAt: string;
  origin?: 'google-suite';
  verification?: GmailLiveCheck;
}

export interface GmailConnectActor {
  id: string;
  role?: string;
}

/** Who and what a staged connection is for: the verified OAuth state's business, user and nonce. */
export interface PendingGmailBinding {
  businessId: string;
  userId: string;
  nonce: string;
}

/** The tokens a Google consent returned, as the token endpoint answers them. */
export interface StagedGmailTokens {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
}

/** A pending row is expired once its window has passed, by either clock it carries. */
export function isPendingExpired(row: { createdAt: Date | null; settings: unknown }, now: number): boolean {
  const created = row.createdAt instanceof Date ? row.createdAt.getTime() : NaN;
  if (!(created > now - PENDING_WINDOW_MS)) return true;
  const binding = (row.settings ?? {}) as Partial<PendingBinding>;
  const expiresAt = typeof binding.pendingExpiresAt === 'string' ? Date.parse(binding.pendingExpiresAt) : NaN;
  return !(expiresAt > now);
}

export function gmailPendingNotFound(): NotFoundException {
  return new NotFoundException({
    code: GMAIL_PENDING_NOT_FOUND,
    message: 'No pending Gmail connection of yours with this id for this business; start the connection again',
  });
}

/**
 * R0-07: Gmail is an optional service, and it fails visibly. When it is not set
 * up for this request - the business never connected a mailbox, or this
 * deployment has no Google OAuth client (or state secret) to connect or refresh
 * one - every Gmail path refuses with this 503 before any outbound call. The
 * global filter renders it as { statusCode: 503, code: 'provider_not_configured',
 * message, details: { service: 'gmail' } }, so a client can tell "connect Gmail"
 * apart from a bad request, and the controllers that send invoice, reminder and
 * receipt emails need no mapping of their own. The message keeps its old text
 * ("Gmail not connected", "Google OAuth not configured") for log readers and
 * message matchers.
 *
 * A send that reaches Google and fails is not "not configured". W11-PROVIDER-
 * OUTAGE-503: a Gmail API or token-endpoint failure goes through
 * providerFailure('gmail', ...) (core/connectors/provider-failure.ts): an
 * outage (5xx, 408, 429, a rate-limited 403, an ABORTED 409) is 503
 * { code: 'provider_unavailable', service: 'gmail' } with the site's existing
 * message, a refusal keeps its existing 400. The OAuth consent and connect
 * sites (exchangeCodeForTokens, getUserInfo, the pending-connection steps)
 * keep their 400.
 */
export function gmailNotConfigured(message: string): ServiceUnavailableException {
  return new ServiceUnavailableException({
    code: 'provider_not_configured',
    service: 'gmail',
    message,
    error: 'Service Unavailable',
  });
}

export interface GoogleToken {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
}

export interface OAuthState {
  businessId: string;
  /**
   * R0-CMF5: the user who asked for the auth URL. Only this user can confirm
   * the connection the callback stages; a state without one (the pre-CMF5
   * shape) stages nothing.
   */
  userId?: string;
  nonce: string;
  exp: number;
  purpose: 'gmail';
}

export interface UserInfo {
  email: string;
  name?: string;
}

/** Minimal shape of a Gmail MIME part — only the fields the walk above reads. */
export interface GmailPart {
  filename?: string;
  mimeType?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { attachmentId?: string; size?: number };
  parts?: GmailPart[];
}

@Injectable()
export class GmailService {
  private readonly logger = new Logger(GmailService.name);

  private readonly clientId = process.env.GOOGLE_CLIENT_ID;

  private readonly clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  private readonly redirectUri = process.env.GMAIL_REDIRECT_URI || process.env.GOOGLE_REDIRECT_URI?.replace('/api/crm/google/callback', '/api/commerce/gmail/callback');

  private readonly stateSecret = process.env.GOOGLE_STATE_SECRET;

  /**
   * Nonces of OAuth states this process has accepted, with their expiry (R0-07
   * review ST-2): a signed state is good for one callback, so a captured or
   * forwarded auth URL cannot be completed again within its 10 minutes. Entries
   * leave when their state would have expired anyway. This is per process. The
   * binding to the user who asked for it (R0-CMF5) is the state's userId plus
   * the confirmation step: the callback only stages a PENDING connection, which
   * confirmPendingConnection activates for that user alone.
   */
  private readonly acceptedStateNonces = new Map<string, number>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(GmailConnector) private readonly gmailConnector?: GmailConnector,
  ) {
    if (!this.stateSecret) {
      this.logger.warn('GOOGLE_STATE_SECRET not configured - Gmail OAuth will not be secure');
    }
  }

  private _mailboxOpsDelegate?: GmailMailboxOpsDelegate;
  private get mailboxOpsDelegate(): GmailMailboxOpsDelegate {
    return (this._mailboxOpsDelegate ??= new GmailMailboxOpsDelegate(this as unknown as GmailMailboxOpsHost));
  }

  private _oauthConnectorDelegate?: GmailOAuthConnectorDelegate;
  private get oauthConnectorDelegate(): GmailOAuthConnectorDelegate {
    return (this._oauthConnectorDelegate ??= new GmailOAuthConnectorDelegate(this as unknown as GmailOAuthConnectorHost));
  }

  private ensureStateSecret(): string {
    if (!this.stateSecret) {
      throw gmailNotConfigured('Gmail OAuth state secret not configured');
    }
    return this.stateSecret;
  }

  private signState(state: OAuthState): string {
    const secret = this.ensureStateSecret();
    const payload = JSON.stringify(state);
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    return Buffer.from(`${payload}.${signature}`).toString('base64');
  }

  verifyState(signedState: string): OAuthState | null {
    try {
      if (!this.stateSecret) {
        this.logger.error('Cannot verify state: GOOGLE_STATE_SECRET not configured');
        return null;
      }
      
      const decoded = Buffer.from(signedState, 'base64').toString('utf-8');
      const lastDotIndex = decoded.lastIndexOf('.');
      if (lastDotIndex === -1) return null;
      
      const payload = decoded.substring(0, lastDotIndex);
      const signature = decoded.substring(lastDotIndex + 1);
      
      const expectedSignature = createHmac('sha256', this.stateSecret).update(payload).digest('hex');
      if (!timingSafeStringEqual(signature, expectedSignature)) {
        this.logger.warn('Invalid OAuth state signature');
        return null;
      }
      
      const state: OAuthState = JSON.parse(payload);
      const now = Date.now();
      if (state.exp < now) {
        this.logger.warn('OAuth state expired');
        return null;
      }
      // R0-CMF5 review 2 SEC-CMF5-R2: the Google Suite (and other Google) flows
      // sign their states with the same secret and format, and the suite's now
      // names a user too. Only a state minted by getAuthUrl is good here, so a
      // member's calendar-only suite state cannot stage a Gmail connection.
      if (state.purpose !== 'gmail') {
        this.logger.warn('OAuth state was not issued for the Gmail callback');
        return null;
      }

      for (const [nonce, exp] of this.acceptedStateNonces) {
        if (exp < now) this.acceptedStateNonces.delete(nonce);
      }
      if (typeof state.nonce !== 'string' || state.nonce.length === 0) {
        this.logger.warn('OAuth state has no nonce');
        return null;
      }
      if (this.acceptedStateNonces.has(state.nonce)) {
        this.logger.warn('OAuth state already used');
        return null;
      }
      this.acceptedStateNonces.set(state.nonce, state.exp);

      return state;
    } catch (__nfErr) { __kfNfLogger.warn(`[gmail.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      this.logger.warn('Failed to verify OAuth state');
      return null;
    }
  }

  /**
   * R0-CMF5 / D-11: who may connect, replace or disconnect the business mailbox.
   * The owner is the OWNER membership or the distinguished owner
   * (Business.ownerId), the two arms IdentityService.assertBusinessOwner and
   * BusinessGuard admit an owner by; since owner rulings D-116 and D-125 the
   * distinguished owner counts only while it holds an OWNER membership (holding
   * ADMIN or STAFF it is that role). SUPER_ADMIN keeps the platform bypass
   * BusinessGuard already grants. Restated rather than imported, as
   * SubscriptionsService.assertPlanChangeAuthority does: CommerceModule does not
   * import IdentityModule. The same rule guards the Google Suite connect and
   * the connector disconnect/reconnect routes for gmail (R0-CMF5 review
   * ST-CMF5-1), which resolve this service rather than restate it again.
   */
  async assertConnectAuthority(businessId: string, actor: GmailConnectActor | undefined): Promise<void> {
    await this.connectStanding(businessId, actor);
  }

  /** The owner rule, answering why the actor passed it (for the audit row). */
  private async connectStanding(businessId: string, actor: GmailConnectActor | undefined): Promise<ConnectStanding> {
    if (!actor?.id) throw new UnauthorizedException('Authentication required');
    if (actor.role === 'SUPER_ADMIN') return 'SUPER_ADMIN';
    if (await isBusinessOwnerMember(this.prisma.client, businessId, actor.id)) return 'OWNER';
    throw new ForbiddenException({ code: GMAIL_OWNER_ONLY, message: GMAIL_OWNER_ONLY_MESSAGE });
  }

  /**
   * R0-CMF5 review ST-CMF5-3. The callbacks are public, but the global
   * TenantInterceptor still installs a tenant when a request carries a session
   * and names a business it may access (`?businessId=`), and the Prisma tenant
   * extension then rewrites every scoped write's businessId to that tenant: a
   * state minted for business A would stage into B. The verified state is the
   * only authority on which business a connection is for, so a request whose
   * ambient tenant is any other business stages nothing.
   */
  private assertStateTenant(businessId: string): void {
    const ambient = getCurrentBusinessId();
    if (ambient !== undefined && ambient !== businessId) {
      throw new BadRequestException({
        code: GMAIL_STATE_TENANT_MISMATCH,
        message: 'This request is scoped to another business than the one the Gmail connection was started for',
      });
    }
  }

  /**
   * R0-CMF5 review ST-CMF5-4: one team_activity_logs row per mailbox change,
   * naming the acting user, written in the change's own transaction (the
   * mechanism SubscriptionsService.auditPlanChange uses).
   */
  private async auditMailboxChange(
    tx: PrismaTx,
    businessId: string,
    actorId: string,
    standing: ConnectStanding,
    change: { action: string; title: string; meta: Record<string, unknown> },
  ): Promise<void> {
    await tx.teamActivityLog.create({
      data: {
        businessId,
        userId: actorId,
        module: 'commerce',
        action: change.action,
        entityType: 'gmail_mailbox',
        entityId: businessId,
        title: change.title,
        meta: { ...change.meta, actorStanding: standing } as Prisma.InputJsonValue,
      },
    });
  }

  /**
   * R0-CMF5 review 2 SEC-CMF5-R4: the first statement of every transaction that
   * changes the business mailbox. Confirm used to claim the pending row and then
   * update the business, while disconnect updated the business and then deleted
   * the pending rows; sent together they deadlocked (40P01) and the loser
   * answered 500, a lost disconnect leaving the mailbox linked. Both now take
   * this row lock first, so they queue instead. FOR NO KEY UPDATE is the lock
   * the mailbox UPDATE takes anyway; it does not block inserts that reference
   * the business.
   */
  private async lockBusinessRow(tx: PrismaTx, businessId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM businesses WHERE id = ${businessId} FOR NO KEY UPDATE`;
  }

  /**
   * R0-CMF5 review 2 CMF5R-1: a mailbox staged by the Google Suite sign-in is
   * recorded as the gmail connector when the owner confirms it, as that sign-in
   * did when it linked the mailbox itself: connector_statuses connected (intake
   * on, GmailConnector being a Key Inbox 'communication' connector) or error
   * with the live check's message, and one connector activity row. In the
   * confirmation's transaction; no token is written to either.
   */
  private async recordSuiteGmailConnector(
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
  private async markGmailConnectorDisconnected(tx: PrismaTx, businessId: string): Promise<void> {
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
  private async markGmailConnectorConnected(tx: PrismaTx, businessId: string, email: string): Promise<void> {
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
  private async sweepExpiredPending(businessId: string, now = Date.now()): Promise<void> {
    const db = this.prisma.client;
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
    return this.oauthConnectorDelegate.getAuthUrl(businessId, userId);
  }

  async exchangeCodeForTokens(code: string): Promise<GoogleToken> {
    return this.oauthConnectorDelegate.exchangeCodeForTokens(code);
  }

  async refreshAccessToken(refreshToken: string): Promise<GoogleToken> {
    return this.oauthConnectorDelegate.refreshAccessToken(refreshToken);
  }

  async getUserInfo(accessToken: string): Promise<UserInfo> {
    return this.oauthConnectorDelegate.getUserInfo(accessToken);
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
    return this.oauthConnectorDelegate.stagePendingConnection(state, code);
  }

  /**
   * Store tokens a verified consent returned as a PENDING Gmail connection.
   * Shared by the commerce callback and the Google Suite callback (R0-CMF5
   * review ST-CMF5-1), so both link nothing until the user the state names
   * confirms.
   *
   * One pending connection per (business, user): a newer consent replaces an
   * unconfirmed older one, and this business's pending rows past their window
   * are removed on the way.
   *
   * `origin` (review 2 CMF5R-1) is the Google Suite callback's: it is kept on
   * the row (no token in it) so the confirmation records the gmail connector.
   */
  async stagePendingTokens(
    binding: PendingGmailBinding,
    accountEmail: string,
    tokens: StagedGmailTokens,
    origin?: PendingGmailOrigin,
  ): Promise<{ pendingId: string }> {
    if (typeof binding?.userId !== 'string' || binding.userId.length === 0) {
      throw new BadRequestException('OAuth state names no user');
    }
    if (typeof accountEmail !== 'string' || accountEmail.length === 0) {
      throw new BadRequestException('Google returned no mailbox address for this consent');
    }
    if (typeof tokens?.access_token !== 'string' || tokens.access_token.length === 0) {
      throw new BadRequestException('Google returned no access token for this consent');
    }
    this.assertStateTenant(binding.businessId);

    const now = Date.now();
    const db = this.prisma.client;
    await this.sweepExpiredPending(binding.businessId, now);
    await db.connectorAccount.deleteMany({
      where: {
        businessId: binding.businessId,
        ...PENDING_ROW,
        OR: [
          { settings: { path: ['userId'], equals: binding.userId } },
          { createdAt: { lt: new Date(now - PENDING_WINDOW_MS) } },
        ],
      },
    });

    const pendingId = `gmc_${randomBytes(24).toString('base64url')}`;
    const settings: PendingBinding = {
      purpose: 'gmail-connect',
      userId: binding.userId,
      nonce: binding.nonce,
      pendingExpiresAt: new Date(now + PENDING_WINDOW_MS).toISOString(),
      ...(origin?.source === 'google-suite'
        ? {
            origin: 'google-suite' as const,
            verification: {
              ok: origin.verification?.ok === true,
              account: typeof origin.verification?.account === 'string' ? origin.verification.account : null,
              error: typeof origin.verification?.error === 'string' ? origin.verification.error : null,
            },
          }
        : {}),
    };
    await db.connectorAccount.create({
      data: {
        id: pendingId,
        businessId: binding.businessId,
        ...PENDING_ROW,
        accountEmail,
        accessTokenEncrypted: encryptToken(tokens.access_token),
        refreshTokenEncrypted: encryptToken(tokens.refresh_token ?? null),
        tokenExpiresAt: tokens.expires_in ? new Date(now + tokens.expires_in * 1000) : null,
        settings: { ...settings },
      },
    });

    this.logger.log(`Gmail connection staged for business ${binding.businessId} by user ${binding.userId}; awaiting confirmation`);
    return { pendingId };
  }

  /**
   * The pending row `pendingId` of this business, staged for `actorId` and
   * inside its window; anything else is GMAIL_PENDING_NOT_FOUND. Expired rows
   * of the business are swept first.
   */
  private async findOwnPending(businessId: string, actorId: string, pendingId: string) {
    return this.oauthConnectorDelegate.findOwnPending(businessId, actorId, pendingId);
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
    return this.oauthConnectorDelegate.previewPendingConnection(businessId, actor, pendingId);
  }

  /**
   * R0-CMF5: the confirmation, from an authenticated request. The owner rule is
   * checked first (a refused member reads no pending row), then the pending
   * connection must be this business's, staged for this user and inside its
   * window; anything else is GMAIL_PENDING_NOT_FOUND. The confirmation names
   * the mailbox the owner was shown (ST-CMF5-2); another one is 409
   * GMAIL_PENDING_EMAIL_MISMATCH and the row stays. The row is claimed (deleted
   * while still PENDING) before Business.gmail* is written, in one transaction
   * with the audit row naming the actor (ST-CMF5-4), so a pending id activates
   * at most once even when two confirmations race.
   *
   * Review 2: the transaction locks the business row first, as disconnect does
   * (SEC-CMF5-R4); a consent with no refresh token links only as a re-consent
   * of the stored mailbox, else 409 GMAIL_PENDING_NO_REFRESH_TOKEN and nothing
   * changes (SEC-CMF5-R3); a Google Suite staging also records the gmail
   * connector (CMF5R-1), and a commerce staging updates an existing gmail
   * connector row to the confirmed mailbox (R0-CMF6 review CR-CMF6-1).
   */
  async confirmPendingConnection(
    businessId: string,
    actor: GmailConnectActor | undefined,
    pendingId: string,
    expectedEmail: unknown,
  ): Promise<{ connected: true; email: string }> {
    const standing = await this.connectStanding(businessId, actor);
    const actorId = (actor as GmailConnectActor).id;
    const { row, email } = await this.findOwnPending(businessId, actorId, pendingId);
    if (typeof expectedEmail !== 'string' || expectedEmail.trim().toLowerCase() !== email.toLowerCase()) {
      throw new ConflictException({
        code: GMAIL_PENDING_EMAIL_MISMATCH,
        message: 'This pending connection is for another mailbox than the one you confirmed; review it and confirm again',
      });
    }

    const accessToken = decryptToken(row.accessTokenEncrypted);
    const refreshToken = decryptToken(row.refreshTokenEncrypted);
    const staged = (row.settings ?? {}) as Partial<PendingBinding>;
    await this.prisma.client.$transaction(async (tx) => {
      await this.lockBusinessRow(tx, businessId);
      const previous = await tx.business.findUnique({ where: { id: businessId }, select: { gmailEmail: true, gmailRefreshToken: true } });
      const previousEmail = previous?.gmailEmail ?? null;
      // Review 2 SEC-CMF5-R3: a stored refresh token stays only with its own
      // mailbox. A consent with none, for another mailbox (or with no mailbox
      // stored), would pair the new address and access token with the replaced
      // mailbox's refresh token, or with none at all, so it links nothing.
      const sameMailbox = typeof previousEmail === 'string' && previousEmail.toLowerCase() === email.toLowerCase();
      if (!refreshToken && !(sameMailbox && previous?.gmailRefreshToken)) {
        throw new ConflictException({
          code: GMAIL_PENDING_NO_REFRESH_TOKEN,
          message: `Google did not grant lasting access to ${email}, so it cannot send for the business and was not connected; nothing was changed. Connect Gmail again and allow offline access.`,
        });
      }
      const claimed = await tx.connectorAccount.deleteMany({ where: { id: row.id, businessId, status: PENDING_ROW.status } });
      if (claimed.count !== 1) throw gmailPendingNotFound();
      await tx.business.update({
        where: { id: businessId },
        data: {
          gmailEmail: email,
          gmailAccessToken: accessToken,
          // No refresh token in this consent: only a re-consent of the stored mailbox gets here, and it keeps its own.
          ...(refreshToken ? { gmailRefreshToken: refreshToken } : {}),
          gmailTokenExpiry: row.tokenExpiresAt,
        },
      });
      await this.auditMailboxChange(tx, businessId, actorId, standing, {
        action: previousEmail ? 'gmail_replaced' : 'gmail_connected',
        title: previousEmail ? `Replaced the business mailbox ${previousEmail} with ${email}` : `Connected the business mailbox ${email}`,
        meta: { email, previousEmail, pendingId: row.id },
      });
      if (staged.origin === 'google-suite') {
        await this.recordSuiteGmailConnector(tx, businessId, email, staged.verification);
      } else {
        await this.markGmailConnectorConnected(tx, businessId, email);
      }
    });

    this.logger.log(`Gmail connected for business ${businessId} by user ${actorId}: ${email}`);
    return { connected: true, email };
  }

  /**
   * R0-CMF5 / D-11: OWNER only (the rule is applied here, so every route that
   * disconnects goes through it). Clears Business.gmail*, removes every PENDING
   * Gmail connection of the business (ST-CMF5-5: a consent staged before the
   * disconnect cannot be confirmed after it), marks the gmail connector row
   * disconnected when there is one (R0-CMF6), and writes the audit row naming
   * the actor (ST-CMF5-4), in one transaction.
   */
  async disconnectGmail(businessId: string, actor: GmailConnectActor | undefined): Promise<void> {
    const standing = await this.connectStanding(businessId, actor);
    const actorId = (actor as GmailConnectActor).id;
    await this.prisma.client.$transaction(async (tx) => {
      // Review 2 SEC-CMF5-R4: the same first lock as confirmPendingConnection.
      await this.lockBusinessRow(tx, businessId);
      const previous = await tx.business.findUnique({ where: { id: businessId }, select: { gmailEmail: true } });
      await tx.business.update({
        where: { id: businessId },
        data: {
          gmailEmail: null,
          gmailAccessToken: null,
          gmailRefreshToken: null,
          gmailTokenExpiry: null,
        },
      });
      const removed = await tx.connectorAccount.deleteMany({ where: { businessId, ...PENDING_ROW } });
      await this.markGmailConnectorDisconnected(tx, businessId);
      const previousEmail = previous?.gmailEmail ?? null;
      await this.auditMailboxChange(tx, businessId, actorId, standing, {
        action: 'gmail_disconnected',
        title: previousEmail ? `Disconnected the business mailbox ${previousEmail}` : 'Disconnected the business mailbox',
        meta: { previousEmail, pendingRemoved: removed.count },
      });
    });
    this.logger.log(`Gmail disconnected for business ${businessId} by user ${actorId}`);
  }

  async getGmailStatus(businessId: string): Promise<{ connected: boolean; email: string | null }> {
    // ST-CMF5-5: the lazy sweep. A failure here never blocks the status read.
    try {
      await this.sweepExpiredPending(businessId);
    } catch (err) {
      this.logger.warn(`Pending Gmail sweep failed for business ${businessId}: ${err instanceof Error ? err.message : err}`);
    }
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { gmailEmail: true, gmailRefreshToken: true },
    });

    return {
      connected: !!(business?.gmailEmail && business?.gmailRefreshToken),
      email: business?.gmailEmail ?? null,
    };
  }

  /**
   * R0-CMF6c: a refreshed access token is written back only onto the
   * connection it was refreshed for. The refresh is a network round trip with
   * no lock held, and a disconnect, a connection of another mailbox or a
   * re-consent can commit during it; the old unconditional write then gave a
   * disconnected business a live access token again, or put the old mailbox's
   * token on the new mailbox. A lost race writes nothing and the state is read
   * again, once: no mailbox is "Gmail not connected"; another connection's
   * still-valid token is used (an expired one is refreshed for that
   * connection). A second lost race is "Gmail not connected" too.
   */
  private async getValidAccessToken(businessId: string): Promise<string> {
    for (let attempt = 1; ; attempt += 1) {
      const business = await this.prisma.client.business.findUnique({
        where: { id: businessId },
        select: {
          gmailEmail: true,
          gmailAccessToken: true,
          gmailRefreshToken: true,
          gmailTokenExpiry: true,
        },
      });

      if (!business?.gmailRefreshToken) {
        throw gmailNotConfigured('Gmail not connected');
      }

      const now = new Date();
      const expiry = business.gmailTokenExpiry ? new Date(business.gmailTokenExpiry) : null;
      const isExpired = !expiry || now >= new Date(expiry.getTime() - 5 * 60 * 1000);

      if (!isExpired && business.gmailAccessToken) {
        return business.gmailAccessToken;
      }

      const tokens = await this.refreshAccessToken(business.gmailRefreshToken);

      const newExpiry = tokens.expires_in
        ? new Date(Date.now() + tokens.expires_in * 1000)
        : null;

      const written = await this.writeRefreshedTokenIfUnchanged(
        businessId,
        { email: business.gmailEmail ?? null, refreshToken: business.gmailRefreshToken },
        tokens.access_token,
        newExpiry,
      );
      if (written) return tokens.access_token;

      this.logger.warn(`Gmail token refresh for business ${businessId}: the mailbox changed while it ran; the refreshed token was not stored`);
      if (attempt >= 2) throw gmailNotConfigured('Gmail not connected');
    }
  }

  /**
   * R0-CMF6c: the compare-and-set behind getValidAccessToken. In one short
   * transaction that first takes the business row lock disconnectGmail and
   * confirmPendingConnection take (lockBusinessRow), the mailbox is read again
   * and the token written only while the stored refresh token and address are
   * still the ones the refresh used: the refresh token is the connection (a
   * disconnect clears it, a new mailbox or a re-consent replaces it), the
   * address guards a write onto another mailbox. The comparison is made on the
   * values the Prisma token-encryption extension decrypts, and the write goes
   * through business.update so the extension encrypts it: the columns hold
   * AES-GCM ciphertext with a random IV, so an SQL equality on them is no
   * test of the token, and updateMany would bypass the extension and store the
   * token in plaintext. Returns whether it wrote.
   */
  private async writeRefreshedTokenIfUnchanged(
    businessId: string,
    refreshedFor: { email: string | null; refreshToken: string },
    accessToken: string,
    tokenExpiry: Date | null,
  ): Promise<boolean> {
    return this.prisma.client.$transaction(async (tx) => {
      await this.lockBusinessRow(tx, businessId);
      const current = await tx.business.findUnique({
        where: { id: businessId },
        select: { gmailEmail: true, gmailRefreshToken: true },
      });
      if (
        !current?.gmailRefreshToken ||
        current.gmailRefreshToken !== refreshedFor.refreshToken ||
        (current.gmailEmail ?? null) !== refreshedFor.email
      ) {
        return false;
      }
      await tx.business.update({
        where: { id: businessId },
        data: { gmailAccessToken: accessToken, gmailTokenExpiry: tokenExpiry },
      });
      return true;
    });
  }

  private createMimeMessage(params: {
    from: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): string {
    return this.mailboxOpsDelegate.createMimeMessage(params);
  }

  async sendEmail(params: {
    businessId: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): Promise<{ messageId: string }> {
    return this.mailboxOpsDelegate.sendEmail(params);
  }

  // ----- Full inbox CRUD -----

  async listThreads(
    businessId: string,
    opts: { q?: string; labelIds?: string[]; maxResults?: number; pageToken?: string } = {},
  ) {
    return this.mailboxOpsDelegate.listThreads(businessId, opts);
  }

  async getThread(businessId: string, threadId: string) {
    return this.mailboxOpsDelegate.getThread(businessId, threadId);
  }

  async modifyMessageLabels(
    businessId: string,
    messageId: string,
    add: string[] = [],
    remove: string[] = [],
  ) {
    return this.mailboxOpsDelegate.modifyMessageLabels(businessId, messageId, add, remove);
  }

  markRead(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.markRead(businessId, messageId);
  }

  markUnread(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.markUnread(businessId, messageId);
  }

  star(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.star(businessId, messageId);
  }

  unstar(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.unstar(businessId, messageId);
  }

  archive(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.archive(businessId, messageId);
  }

  async trash(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.trash(businessId, messageId);
  }

  async untrash(businessId: string, messageId: string) {
    return this.mailboxOpsDelegate.untrash(businessId, messageId);
  }

  async sendReply(params: {
    businessId: string;
    threadId: string;
    inReplyTo: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): Promise<{ messageId: string; threadId: string }> {
    return this.mailboxOpsDelegate.sendReply(params);
  }

  async listLabels(businessId: string) {
    return this.mailboxOpsDelegate.listLabels(businessId);
  }

  /* ══ READ ═══════════════════════════════════════════════════════════════
   *
   * This service was send-only. Reading needed no new OAuth flow and no new
   * consent screen: `gmail.modify` is already among the scopes requested at
   * :104-109, and it includes read. Existing connections work unchanged.
   *
   * Deliberately kept on GmailService rather than a second Gmail client —
   * token refresh, expiry skew and the "Gmail not connected" contract all live
   * in getValidAccessToken, and a parallel client would drift from it.
   */

  /**
   * Search the mailbox. `query` is Gmail search syntax, the same string a user
   * would type into the box — `has:attachment from:republicbank.com newer_than:30d`.
   */
  async searchMessages(
    businessId: string,
    query: string,
    maxResults = 25,
  ): Promise<Array<{ id: string; threadId: string }>> {
    return this.mailboxOpsDelegate.searchMessages(businessId, query, maxResults);
  }

  /**
   * Message metadata plus a flat list of its attachments.
   *
   * Gmail nests parts arbitrarily deep — an attachment on a forwarded message
   * with an inline signature image can sit three levels down — so the walk is
   * recursive rather than a scan of `payload.parts`.
   */
  async getMessageWithAttachments(
    businessId: string,
    messageId: string,
  ): Promise<{
    id: string;
    subject: string;
    from: string;
    date: Date | null;
    attachments: Array<{ attachmentId: string; filename: string; mimeType: string; size: number }>;
  }> {
    return this.mailboxOpsDelegate.getMessageWithAttachments(businessId, messageId);
  }

  /** Fetch one attachment's bytes. Gmail returns base64url, not base64. */
  async getAttachment(
    businessId: string,
    messageId: string,
    attachmentId: string,
  ): Promise<Buffer> {
    return this.mailboxOpsDelegate.getAttachment(businessId, messageId, attachmentId);
  }
}
