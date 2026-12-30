import { Logger as __KfNfLogger } from '@nestjs/common';
import { Injectable, BadRequestException, Logger, Inject, Optional } from '@nestjs/common';
import { timingSafeStringEqual } from '../../core/security/timing-safe-equal';
import { PrismaService } from '../../core/prisma/prisma.service';
import { createHash, createHmac, randomBytes } from 'crypto';
import sanitizeHtml from 'sanitize-html';
import { GoogleDriveConnector } from '../../core/connectors/implementations/google-drive.connector';
import { providerFailure, readProviderFailureBody } from '../../core/connectors/provider-failure';
import { GoogleDriveDocumentsDelegate, type GoogleDriveDocumentsHost } from './delegates/google-drive-documents.delegate';
import { GoogleDriveInventorySyncDelegate, type GoogleDriveInventorySyncHost } from './delegates/google-drive-inventory-sync.delegate';

const __kfNfLogger = new __KfNfLogger('NonFatalError');

export const DOCX_MIME =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export const GDOC_MIME = 'application/vnd.google-apps.document';

export const RICH_HTML_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'p', 'br', 'hr',
    'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup',
    'ul', 'ol', 'li',
    'blockquote', 'pre', 'code',
    'a',
    'table', 'thead', 'tbody', 'tr', 'th', 'td',
    'span', 'div',
    'img',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel', 'title'],
    img: ['src', 'alt', 'title'],
    td: ['colspan', 'rowspan'],
    th: ['colspan', 'rowspan'],
    '*': ['style'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  allowProtocolRelative: false,
};

export function sanitizeRichHtml(html: string): string {
  return sanitizeHtml(html, RICH_HTML_SANITIZE_OPTIONS);
}

/**
 * W8-GOOGLE-CONSENT-OWNER review repair (owner ruling D-99; SEC-W8GCO-1): the
 * flow tag a state minted by getAuthUrl carries. GOOGLE_STATE_SECRET also signs
 * the bookings calendar, CRM contact import, Gmail and Google Suite states (and
 * the Microsoft one when MICROSOFT_STATE_SECRET is unset) in the same
 * base64(payload.hmac) format, so only the tag tells a Drive state apart. The
 * web proxy (apps/web/src/app/api/crm/google/callback) routes on it too.
 */
const DRIVE_FLOW = 'drive';

interface OAuthState {
  businessId: string;
  nonce: string;
  exp: number;
  flow: typeof DRIVE_FLOW;
  codeVerifier?: string;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  iconLink?: string;
  thumbnailLink?: string;
  webViewLink?: string;
  modifiedTime?: string;
  createdTime?: string;
  size?: string;
  owners?: Array<{ displayName: string; emailAddress: string }>;
  shared?: boolean;
  starred?: boolean;
}

export interface DriveListResult {
  files: DriveFile[];
  nextPageToken?: string;
}

/**
 * W11-PROVIDER-OUTAGE-503: every non-OK Drive, Docs export, upload, Sheets and
 * token-refresh answer goes through providerFailure('drive', ...)
 * (core/connectors/provider-failure.ts): an outage (5xx, 408, 429, a
 * rate-limited 403, an ABORTED 409) is 503 { code: 'provider_unavailable',
 * service: 'drive' } with the site's existing message; a refusal keeps its
 * existing 400. 'Google Drive not connected', 'Google OAuth not configured'
 * and the connect site (saveDriveCredentials) keep their 400.
 */
@Injectable()
export class GoogleDriveService {
  private readonly logger = new Logger(GoogleDriveService.name);

  private readonly clientId = process.env.GOOGLE_CLIENT_ID;

  private readonly clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  private readonly stateSecret = process.env.GOOGLE_STATE_SECRET;

  /**
   * W8-GOOGLE-CONSENT-OWNER review repair (D-99; SEC-W8GCO-1): nonces of Drive
   * states this process has accepted, with their expiry; an entry leaves once
   * its state would have expired anyway. Per process, as the CRM (SEC-GIS-3),
   * Gmail (R0-07) and Google Suite (SEC-CMF5-R1) stores are.
   */
  private readonly acceptedStateNonces = new Map<string, number>();

  /** Wave 3C (RFC 7636 PKCE): per-nonce S256 code_verifier bound to getAuthUrl(). */
  private readonly pkceVerifiers = new Map<string, { verifier: string; exp: number }>();

  private getRedirectUri(): string {
    const explicit = process.env.DRIVE_REDIRECT_URI || process.env.GOOGLE_REDIRECT_URI;
    if (explicit) return explicit;

    const base = process.env.OAUTH_REDIRECT_BASE || process.env.APP_URL || process.env.PUBLIC_BASE_URL;
    if (base) {
      const clean = base.replace(/\/$/, '');
      return `${clean}/api/drive/callback`;
    }

    if (process.env.NODE_ENV === 'development') {
      return 'http://localhost:5000/api/drive/callback';
    }

    throw new BadRequestException(
      'Drive redirect URI is not configured. Set DRIVE_REDIRECT_URI, GOOGLE_REDIRECT_URI, OAUTH_REDIRECT_BASE, or APP_URL.',
    );
  }

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Optional() @Inject(GoogleDriveConnector) private readonly driveConnector?: GoogleDriveConnector,
  ) {
    if (!this.stateSecret) {
      this.logger.warn('GOOGLE_STATE_SECRET not configured - Drive OAuth will not be secure');
    }
  }

  private _documentsDelegate?: GoogleDriveDocumentsDelegate;
  private get documentsDelegate(): GoogleDriveDocumentsDelegate {
    return (this._documentsDelegate ??= new GoogleDriveDocumentsDelegate(this as unknown as GoogleDriveDocumentsHost));
  }

  private _inventorySyncDelegate?: GoogleDriveInventorySyncDelegate;
  private get inventorySyncDelegate(): GoogleDriveInventorySyncDelegate {
    return (this._inventorySyncDelegate ??= new GoogleDriveInventorySyncDelegate(this as unknown as GoogleDriveInventorySyncHost));
  }

  private ensureStateSecret(): string {
    if (!this.stateSecret) {
      throw new BadRequestException('Drive OAuth state secret not configured');
    }
    return this.stateSecret;
  }

  private signState(state: OAuthState): string {
    const secret = this.ensureStateSecret();
    const payload = JSON.stringify(state);
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    return Buffer.from(`${payload}.${signature}`).toString('base64');
  }

  /**
   * The state the Drive OAuth callback may complete, or null. Besides the
   * signature and expiry, W8-GOOGLE-CONSENT-OWNER review repair (owner ruling
   * D-99; SEC-W8GCO-1): only a state getAuthUrl minted for Drive (its flow tag)
   * that names a business is good here, so a bookings calendar, CRM, Gmail,
   * Google Suite or Microsoft state signed with the same secret (each obtainable
   * at a door the D-99 Drive owner gate does not cover) is refused; and a state
   * is good for one callback (its nonce is recorded when it is accepted), so a
   * captured or logged callback URL cannot connect Drive again within its 10
   * minutes. getAuthUrl is behind the D-99 owner gate, so only the owner (or a
   * SUPER_ADMIN) can obtain a state this accepts.
   */
  verifyState(signedState: string): OAuthState | null {
    try {
      if (!this.stateSecret) {
        this.logger.error('Cannot verify state: GOOGLE_STATE_SECRET not configured');
        return null;
      }
      if (typeof signedState !== 'string' || signedState.length === 0) return null;

      const decoded = Buffer.from(signedState, 'base64').toString('utf-8');
      const lastDotIndex = decoded.lastIndexOf('.');
      if (lastDotIndex === -1) return null;

      const payload = decoded.substring(0, lastDotIndex);
      const signature = decoded.substring(lastDotIndex + 1);

      const expectedSignature = createHmac('sha256', this.stateSecret).update(payload).digest('hex');
      if (!timingSafeStringEqual(signature, expectedSignature)) {
        this.logger.warn('Invalid Drive OAuth state signature');
        return null;
      }

      const state = JSON.parse(payload) as Partial<OAuthState> | null;
      const now = Date.now();
      if (!state || typeof state.exp !== 'number' || state.exp < now) {
        this.logger.warn('Drive OAuth state expired');
        return null;
      }
      if (state.flow !== DRIVE_FLOW) {
        this.logger.warn('OAuth state was not issued for the Google Drive connection');
        return null;
      }
      if (typeof state.businessId !== 'string' || state.businessId.length === 0) {
        this.logger.warn('Drive OAuth state names no business');
        return null;
      }
      if (typeof state.nonce !== 'string' || state.nonce.length === 0) {
        this.logger.warn('Drive OAuth state has no nonce');
        return null;
      }
      for (const [nonce, exp] of this.acceptedStateNonces) {
        if (exp < now) this.acceptedStateNonces.delete(nonce);
      }
      if (this.acceptedStateNonces.has(state.nonce)) {
        this.logger.warn('Drive OAuth state already used');
        return null;
      }
      this.acceptedStateNonces.set(state.nonce, state.exp);

      for (const [k, entry] of this.pkceVerifiers) {
        if (entry.exp < now) this.pkceVerifiers.delete(k);
      }
      const pkce = this.pkceVerifiers.get(state.nonce);
      if (pkce) {
        this.pkceVerifiers.delete(state.nonce);
        (state as OAuthState).codeVerifier = pkce.verifier;
      }

      return state as OAuthState;
    } catch (__nfErr) { __kfNfLogger.warn(`[google-drive.service] non-fatal error: ${__nfErr instanceof Error ? __nfErr.message : String(__nfErr)}`);
      this.logger.warn('Failed to verify Drive OAuth state');
      return null;
    }
  }

  getAuthUrl(businessId: string): string {
    if (!this.clientId) {
      throw new BadRequestException('Google OAuth not configured');
    }

    const exp = Date.now() + 10 * 60 * 1000;
    const state: OAuthState = {
      businessId,
      // SEC-W8GCO-1: the nonce is the single-use key verifyState records, so it
      // comes from a cryptographic source (Math.random() is predictable in V8).
      nonce: randomBytes(16).toString('hex'),
      exp,
      flow: DRIVE_FLOW,
    };

    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
    const now = Date.now();
    for (const [k, entry] of this.pkceVerifiers) {
      if (entry.exp < now) this.pkceVerifiers.delete(k);
    }
    this.pkceVerifiers.set(state.nonce, { verifier: codeVerifier, exp });

    const signedState = this.signState(state);

    const scopes = [
      'https://www.googleapis.com/auth/drive',
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/userinfo.email',
    ];

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.getRedirectUri(),
      response_type: 'code',
      scope: scopes.join(' '),
      access_type: 'offline',
      prompt: 'consent',
      state: signedState,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async saveDriveCredentials(businessId: string, code: string, codeVerifier?: string): Promise<void> {
    const redirectUri = this.getRedirectUri();

    if (!this.clientId || !this.clientSecret) {
      throw new BadRequestException('Google OAuth not configured');
    }

    const tokenParams: Record<string, string> = {
      client_id: this.clientId,
      client_secret: this.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code,
    };
    if (codeVerifier) {
      tokenParams.code_verifier = codeVerifier;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(tokenParams),
      signal: AbortSignal.timeout(15_000),
    });

    if (!tokenRes.ok) {
      const err = await tokenRes.text();
      this.logger.error('Failed to exchange code for Drive tokens', err);
      throw new BadRequestException('Failed to connect Google Drive');
    }

    const tokens = await tokenRes.json();
    const accessToken = tokens.access_token;
    const refreshToken = tokens.refresh_token;
    const expiresIn = tokens.expires_in || 3600;

    const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    });
    const userInfo = userInfoRes.ok ? await userInfoRes.json() : {};

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        driveEmail: userInfo.email || null,
        driveAccessToken: accessToken,
        driveRefreshToken: refreshToken,
        driveTokenExpiry: new Date(Date.now() + expiresIn * 1000),
      },
    });

    this.logger.log(`Google Drive connected for business ${businessId} (${userInfo.email})`);
  }

  async getValidAccessToken(businessId: string): Promise<string> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: {
        driveAccessToken: true,
        driveRefreshToken: true,
        driveTokenExpiry: true,
      },
    });

    if (!business?.driveAccessToken) {
      throw new BadRequestException('Google Drive not connected');
    }

    const tokenExpiry = business.driveTokenExpiry ? new Date(business.driveTokenExpiry) : null;
    const isExpired = !tokenExpiry || tokenExpiry.getTime() - Date.now() < 60000;

    if (isExpired && business.driveRefreshToken) {
      return this.refreshAccessToken(businessId, business.driveRefreshToken);
    }

    return business.driveAccessToken;
  }

  private async refreshAccessToken(businessId: string, refreshToken: string): Promise<string> {
    if (!this.clientId || !this.clientSecret) {
      throw new BadRequestException('Google OAuth not configured');
    }

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!res.ok) {
      this.logger.error('Failed to refresh Drive token');
      // W11-PROVIDER-OUTAGE-503: a 400/401 (invalid_grant: reconnect) stays 400;
      // a 5xx or 429 from the token endpoint is 503 provider_unavailable.
      throw providerFailure('drive', res.status, await readProviderFailureBody(res), 'Failed to refresh Google Drive connection. Please reconnect.');
    }

    const tokens = await res.json();
    const accessToken = tokens.access_token;
    const expiresIn = tokens.expires_in || 3600;

    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        driveAccessToken: accessToken,
        driveTokenExpiry: new Date(Date.now() + expiresIn * 1000),
      },
    });

    return accessToken;
  }

  async getConnectionStatus(businessId: string): Promise<{ connected: boolean; email?: string }> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { driveEmail: true, driveAccessToken: true },
    });

    return {
      connected: !!business?.driveAccessToken,
      email: business?.driveEmail || undefined,
    };
  }

  async disconnect(businessId: string): Promise<void> {
    await this.prisma.client.business.update({
      where: { id: businessId },
      data: {
        driveEmail: null,
        driveAccessToken: null,
        driveRefreshToken: null,
        driveTokenExpiry: null,
      },
    });
    this.logger.log(`Google Drive disconnected for business ${businessId}`);
  }

  /**
   * List files.
   *
   * NOTE ON `query`: it is a FILENAME SUBSTRING, not a Drive query. It is
   * wrapped in `name contains '...'` below. Passing raw Drive syntax here does
   * not error — it silently becomes a search for a filename containing that
   * text, and matches nothing. That is exactly what the statement sweep did
   * for its first day: it asked for `'<folderId>' in parents and trashed =
   * false` and got an empty list every night, with no failure anywhere.
   *
   * Use `folderId` to scope to a folder and `modifiedAfter` for an incremental
   * pass. Both build proper Drive clauses.
   */
  async listFiles(
    businessId: string,
    options?: {
      pageToken?: string;
      /** Filename substring. NOT a Drive query — see the note above. */
      query?: string;
      mimeType?: string;
      pageSize?: number;
      orderBy?: string;
      /** Only files whose parent is this folder. */
      folderId?: string;
      /** RFC 3339 timestamp; only files modified strictly after it. */
      modifiedAfter?: string;
    },
  ): Promise<DriveListResult> {
    const accessToken = await this.getValidAccessToken(businessId);
    const pageSize = options?.pageSize || 25;

    const qParts: string[] = ['trashed = false'];
    if (options?.query) {
      qParts.push(`name contains '${options.query.replace(/'/g, "\\'")}'`);
    }
    if (options?.folderId) {
      qParts.push(`'${options.folderId.replace(/'/g, "\\'")}' in parents`);
    }
    if (options?.modifiedAfter) {
      qParts.push(`modifiedTime > '${options.modifiedAfter.replace(/'/g, "\\'")}'`);
    }
    if (options?.mimeType) {
      if (options.mimeType === 'folder') {
        qParts.push("mimeType = 'application/vnd.google-apps.folder'");
      } else if (options.mimeType === 'document') {
        qParts.push("mimeType = 'application/vnd.google-apps.document'");
      } else if (options.mimeType === 'spreadsheet') {
        qParts.push("mimeType = 'application/vnd.google-apps.spreadsheet'");
      } else if (options.mimeType === 'presentation') {
        qParts.push("mimeType = 'application/vnd.google-apps.presentation'");
      } else {
        qParts.push(`mimeType = '${options.mimeType}'`);
      }
    }

    const params = new URLSearchParams({
      pageSize: String(pageSize),
      fields: 'nextPageToken,files(id,name,mimeType,iconLink,thumbnailLink,webViewLink,modifiedTime,createdTime,size,owners,shared,starred)',
      q: qParts.join(' and '),
      orderBy: options?.orderBy || 'modifiedTime desc',
    });

    if (options?.pageToken) {
      params.set('pageToken', options.pageToken);
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      const err = await res.text();
      this.logger.error('Failed to list Drive files', err);
      throw providerFailure('drive', res.status, err, 'Failed to list Google Drive files');
    }

    const data = await res.json();
    return {
      files: data.files || [],
      nextPageToken: data.nextPageToken,
    };
  }

  private sanitizeDriveFileId(fileId: string): string {
    if (
      typeof fileId !== 'string' ||
      !/^[A-Za-z0-9._-]{1,256}$/.test(fileId) ||
      fileId === '.' ||
      fileId === '..'
    ) {
      throw new BadRequestException('Invalid Google Drive file ID');
    }
    return encodeURIComponent(fileId);
  }

  async getFile(businessId: string, fileId: string): Promise<DriveFile> {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);

    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${safeFileId}?fields=id,name,mimeType,iconLink,thumbnailLink,webViewLink,modifiedTime,createdTime,size,owners,shared,starred`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );

    if (!res.ok) {
      throw providerFailure('drive', res.status, await readProviderFailureBody(res), 'Failed to get file details');
    }

    return res.json();
  }

  async renameFile(
    businessId: string,
    fileId: string,
    newName: string,
  ): Promise<DriveFile> {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${safeFileId}?fields=id,name,mimeType,webViewLink,modifiedTime`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName }),
      },
    );
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive rename failed: ${res.status}`);
    return res.json();
  }

  async moveFile(
    businessId: string,
    fileId: string,
    addParents: string[] = [],
    removeParents: string[] = [],
  ): Promise<DriveFile> {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);
    const params = new URLSearchParams({
      fields: 'id,name,parents,webViewLink',
    });
    if (addParents.length) params.set('addParents', addParents.join(','));
    if (removeParents.length) params.set('removeParents', removeParents.join(','));
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${safeFileId}?${params.toString()}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
    );
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive move failed: ${res.status}`);
    return res.json();
  }

  async trashFile(businessId: string, fileId: string): Promise<void> {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${safeFileId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive trash failed: ${res.status}`);
  }

  async untrashFile(businessId: string, fileId: string): Promise<void> {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${safeFileId}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: false }),
    });
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive untrash failed: ${res.status}`);
  }

  async deleteFile(businessId: string, fileId: string): Promise<void> {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${safeFileId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok && res.status !== 204) {
      throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive delete failed: ${res.status}`);
    }
  }

  async shareFile(
    businessId: string,
    fileId: string,
    opts: {
      type: 'user' | 'group' | 'domain' | 'anyone';
      role: 'reader' | 'commenter' | 'writer' | 'owner';
      emailAddress?: string;
      domain?: string;
      sendNotification?: boolean;
    },
  ) {
    const safeFileId = this.sanitizeDriveFileId(fileId);
    const accessToken = await this.getValidAccessToken(businessId);
    const params = new URLSearchParams();
    if (opts.sendNotification === false) params.set('sendNotificationEmail', 'false');
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${safeFileId}/permissions?${params.toString()}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: opts.type,
          role: opts.role,
          emailAddress: opts.emailAddress,
          domain: opts.domain,
        }),
      },
    );
    if (!res.ok) {
      // FU-PROVIDER-ERROR-HYGIENE (D-221): the status, never Drive's body (it reached the client in the 400 and the 503).
      throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive share failed: ${res.status}`);
    }
    return res.json();
  }

  async createDoc(businessId: string, title: string, parentId?: string) {
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: title,
        mimeType: 'application/vnd.google-apps.document',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive createDoc failed: ${res.status}`);
    return res.json();
  }

  async createSheet(businessId: string, title: string, parentId?: string) {
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: title,
        mimeType: 'application/vnd.google-apps.spreadsheet',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive createSheet failed: ${res.status}`);
    return res.json();
  }

  async createFolder(businessId: string, name: string, parentId?: string) {
    const accessToken = await this.getValidAccessToken(businessId);
    const res = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });
    if (!res.ok) throw providerFailure('drive', res.status, await readProviderFailureBody(res), `Drive createFolder failed: ${res.status}`);
    return res.json();
  }

  /**
   * Find a folder by name under a parent, or create it if it doesn't exist.
   */
  async findOrCreateFolder(
    businessId: string,
    name: string,
    parentId?: string,
  ): Promise<{ id: string; name: string }> {
    const accessToken = await this.getValidAccessToken(businessId);
    const queryParts = [
      `mimeType = 'application/vnd.google-apps.folder'`,
      `name = '${name.replace(/'/g, "\\'")}'`,
      'trashed = false',
    ];
    if (parentId) queryParts.push(`'${parentId}' in parents`);

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(queryParts.join(' and '))}&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!searchRes.ok) throw providerFailure('drive', searchRes.status, await readProviderFailureBody(searchRes), `Drive folder search failed: ${searchRes.status}`);
    const searchData = await searchRes.json();
    if (searchData.files?.length > 0) {
      return { id: searchData.files[0].id, name: searchData.files[0].name };
    }
    return this.createFolder(businessId, name, parentId);
  }

  /**
   * Ensure the full KeyflowOS document folder hierarchy exists for a business.
   * Returns the root folder ID.
   */
  async ensureBusinessDocumentFolders(businessId: string): Promise<{ rootId: string; revenueId: string; expensesId: string; booksId: string }> {
    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { name: true },
    });
    const businessName = business?.name || 'Business';

    const root = await this.findOrCreateFolder(businessId, `KeyflowOS — ${businessName}`);
    const revenue = await this.findOrCreateFolder(businessId, 'Revenue', root.id);
    const expenses = await this.findOrCreateFolder(businessId, 'Expenses', root.id);
    const books = await this.findOrCreateFolder(businessId, 'Books', root.id);

    // Sub-folders
    await this.findOrCreateFolder(businessId, 'Invoices', revenue.id);
    await this.findOrCreateFolder(businessId, 'Quotes', revenue.id);
    await this.findOrCreateFolder(businessId, 'Receipts', revenue.id);
    await this.findOrCreateFolder(businessId, 'Receipts', expenses.id);
    await this.findOrCreateFolder(businessId, 'Journal', books.id);

    return { rootId: root.id, revenueId: revenue.id, expensesId: expenses.id, booksId: books.id };
  }

  /**
   * Upload a binary file (e.g. PDF, image) to Google Drive.
   */
  async uploadFileToDrive(
    businessId: string,
    filename: string,
    mimeType: string,
    buffer: Buffer,
    parentId?: string,
  ): Promise<{ fileId: string; webViewLink: string; webContentLink: string }> {
    return this.documentsDelegate.uploadFileToDrive(businessId, filename, mimeType, buffer, parentId);
  }

  /**
   * Save an arbitrary HTML document as a Google Doc in Drive.
   * Useful for invoices, quotes, and other rendered HTML documents.
   */
  async saveHtmlDocumentToDrive(
    businessId: string,
    filename: string,
    htmlContent: string,
    parentId?: string,
  ): Promise<{ fileId: string; webViewLink: string }> {
    return this.documentsDelegate.saveHtmlDocumentToDrive(businessId, filename, htmlContent, parentId);
  }

  async saveDocumentToDrive(
    businessId: string,
    document: {
      title: string;
      sections: Array<{ sectionName: string; content: string; contentFormat?: string }>;
      documentType: string;
      category: string;
      version: number;
    },
  ): Promise<{ fileId: string; webViewLink: string }> {
    return this.documentsDelegate.saveDocumentToDrive(businessId, document);
  }

  buildDocumentHtml(document: {
    title: string;
    sections: Array<{ sectionName: string; content: string; contentFormat?: string }>;
    documentType: string;
    category: string;
    version: number;
  }): string {
    return this.documentsDelegate.buildDocumentHtml(document);
  }

  private sanitizeRichHtml(html: string): string {
    return sanitizeHtml(html || '', RICH_HTML_SANITIZE_OPTIONS);
  }

  private escapeHtml(str: string): string {
    return this.documentsDelegate.escapeHtml(str);
  }

  /**
   * Fetch a Drive file's content as HTML (or text). For Google Docs, uses
   * the export API to get HTML. For text/html and text/plain files we
   * download via alt=media. For .docx (Word) files we download the binary
   * via alt=media and convert to HTML with `mammoth`.
   */
  /**
   * Download a binary file (PDF, image, etc.) from Drive and return as base64.
   */
  async downloadBinary(
    businessId: string,
    fileId: string,
  ): Promise<{ base64: string; mimeType: string; name: string }> {
    return this.documentsDelegate.downloadBinary(businessId, fileId);
  }

  async getFileContent(
    businessId: string,
    fileId: string,
  ): Promise<{ html: string; mimeType: string; name: string }> {
    return this.documentsDelegate.getFileContent(businessId, fileId);
  }

  /**
   * Write a new HTML body back to an existing Drive file. For Google Docs we
   * upload as text/html and Drive performs the server-side conversion.
   */
  async updateFileContent(
    businessId: string,
    fileId: string,
    html: string,
  ): Promise<{ fileId: string; webViewLink?: string; modifiedTime?: string }> {
    return this.documentsDelegate.updateFileContent(businessId, fileId, html);
  }

  private stripHtmlBlockTag(html: string, tagName: string): string {
    return this.documentsDelegate.stripHtmlBlockTag(html, tagName);
  }

  private stripRemainingHtmlTags(raw: string): string {
    return this.documentsDelegate.stripRemainingHtmlTags(raw);
  }

  private htmlToPlainText(html: string): string {
    return this.documentsDelegate.htmlToPlainText(html);
  }

  getEmbedUrl(fileId: string, mimeType: string): string {
    return this.documentsDelegate.getEmbedUrl(fileId, mimeType);
  }

  async getInventorySheetSyncStatus(businessId: string) {
    return this.inventorySyncDelegate.getInventorySheetSyncStatus(businessId);
  }

  async linkInventorySheet(businessId: string, sheetId: string, sheetName: string) {
    return this.inventorySyncDelegate.linkInventorySheet(businessId, sheetId, sheetName);
  }

  async unlinkInventorySheet(businessId: string) {
    return this.inventorySyncDelegate.unlinkInventorySheet(businessId);
  }

  async createInventorySheet(businessId: string, title: string): Promise<{ fileId: string; webViewLink: string; name: string }> {
    return this.inventorySyncDelegate.createInventorySheet(businessId, title);
  }

  private async writeSheetValues(accessToken: string, spreadsheetId: string, sheetName: string, range: string, values: any[][]) {
    return this.inventorySyncDelegate.writeSheetValues(accessToken, spreadsheetId, sheetName, range, values);
  }

  private async clearSheetValues(accessToken: string, spreadsheetId: string, sheetName: string) {
    return this.inventorySyncDelegate.clearSheetValues(accessToken, spreadsheetId, sheetName);
  }

  private async readSheetValues(accessToken: string, spreadsheetId: string, range: string): Promise<any[][]> {
    return this.inventorySyncDelegate.readSheetValues(accessToken, spreadsheetId, range);
  }

  async pushInventoryToSheet(businessId: string) {
    return this.inventorySyncDelegate.pushInventoryToSheet(businessId);
  }

  async pullInventoryFromSheet(businessId: string): Promise<{ rows: Record<string, string>[]; headers: string[] }> {
    return this.inventorySyncDelegate.pullInventoryFromSheet(businessId);
  }

  async generateInventorySheetDiff(businessId: string): Promise<{
    conflicts: Array<{
      sku: string; productName: string; warehouseName: string;
      systemQty: number | null; sheetQty: number;
      systemReorderAt: number | null; sheetReorderAt: number | null;
      hasConflict: boolean; isNew: boolean;
    }>;
    unchanged: number;
  }> {
    return this.inventorySyncDelegate.generateInventorySheetDiff(businessId);
  }

  async applyPulledInventory(businessId: string, rows: Record<string, string>[], userId?: string): Promise<{ applied: number; skipped: number; errors: string[] }> {
    return this.inventorySyncDelegate.applyPulledInventory(businessId, rows, userId);
  }
}
