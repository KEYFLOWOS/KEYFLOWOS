import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { GmailConnector } from '../../../core/connectors/implementations/gmail.connector';
import { providerFailure, readProviderFailureBody } from '../../../core/connectors/provider-failure';
import { gmailNotConfigured, type GmailPart } from '../gmail.service';

export interface GmailMailboxOpsHost {
  getValidAccessToken(businessId: string): Promise<string>;
  readonly prisma: PrismaService;
  createMimeMessage(params: {
    from: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): string;
  readonly logger: Logger;
  readonly gmailConnector?: GmailConnector;
  modifyMessageLabels(businessId: string, messageId: string, add?: string[], remove?: string[]): Promise<any>;
}

export class GmailMailboxOpsDelegate {
  constructor(private readonly host: GmailMailboxOpsHost) {}

  createMimeMessage(params: {
    from: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): string {
    const boundary = 'boundary_' + Date.now();
    
    const message = [
      `From: ${params.from}`,
      `To: ${params.to}`,
      `Subject: ${params.subject}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(params.htmlBody).toString('base64'),
      '',
      `--${boundary}--`,
    ].join('\r\n');

    return Buffer.from(message).toString('base64url');
  }

  async sendEmail(params: {
    businessId: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): Promise<{ messageId: string }> {
    const accessToken = await this.host.getValidAccessToken(params.businessId);
    
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: params.businessId },
      select: { gmailEmail: true, name: true },
    });

    if (!business?.gmailEmail) {
      throw gmailNotConfigured('Gmail not connected');
    }

    const from = business.name
      ? `${business.name} <${business.gmailEmail}>`
      : business.gmailEmail;

    const raw = this.host.createMimeMessage({
      from,
      to: params.to,
      subject: params.subject,
      htmlBody: params.htmlBody,
    });

    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    });

    if (!response.ok) {
      const error = await response.text();
      this.host.logger.error(`Failed to send email: ${error}`);
      throw providerFailure('gmail', response.status, error, 'Failed to send email');
    }

    const result = await response.json();
    this.host.logger.log(`Email sent: ${result.id}`);

    this.host.gmailConnector?.emitMessageSent(params.businessId, {
      to: params.to,
      subject: params.subject,
      externalId: result.id,
    }).catch((e) => this.host.logger.warn(`Gmail connector event emission failed: ${e.message}`));

    return { messageId: result.id };
  }

  // ----- Full inbox CRUD -----

  async listThreads(
    businessId: string,
    opts: { q?: string; labelIds?: string[]; maxResults?: number; pageToken?: string } = {},
  ) {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const params = new URLSearchParams();
    if (opts.q) params.set('q', opts.q);
    if (opts.labelIds) for (const l of opts.labelIds) params.append('labelIds', l);
    params.set('maxResults', String(opts.maxResults ?? 25));
    if (opts.pageToken) params.set('pageToken', opts.pageToken);

    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/threads?${params.toString()}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail API error ${res.status}`);
    return res.json();
  }

  async getThread(businessId: string, threadId: string) {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail API error ${res.status}`);
    return res.json();
  }

  async modifyMessageLabels(
    businessId: string,
    messageId: string,
    add: string[] = [],
    remove: string[] = [],
  ) {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ addLabelIds: add, removeLabelIds: remove }),
      },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail API error ${res.status}`);
    return res.json();
  }

  markRead(businessId: string, messageId: string) {
    return this.host.modifyMessageLabels(businessId, messageId, [], ['UNREAD']);
  }

  markUnread(businessId: string, messageId: string) {
    return this.host.modifyMessageLabels(businessId, messageId, ['UNREAD'], []);
  }

  star(businessId: string, messageId: string) {
    return this.host.modifyMessageLabels(businessId, messageId, ['STARRED'], []);
  }

  unstar(businessId: string, messageId: string) {
    return this.host.modifyMessageLabels(businessId, messageId, [], ['STARRED']);
  }

  archive(businessId: string, messageId: string) {
    return this.host.modifyMessageLabels(businessId, messageId, [], ['INBOX']);
  }

  async trash(businessId: string, messageId: string) {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
      { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail API error ${res.status}`);
    return res.json();
  }

  async untrash(businessId: string, messageId: string) {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/untrash`,
      { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail API error ${res.status}`);
    return res.json();
  }

  async sendReply(params: {
    businessId: string;
    threadId: string;
    inReplyTo: string;
    to: string;
    subject: string;
    htmlBody: string;
  }): Promise<{ messageId: string; threadId: string }> {
    const accessToken = await this.host.getValidAccessToken(params.businessId);
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: params.businessId },
      select: { gmailEmail: true, name: true },
    });
    if (!business?.gmailEmail) throw gmailNotConfigured('Gmail not connected');

    const from = business.name ? `${business.name} <${business.gmailEmail}>` : business.gmailEmail;
    const boundary = 'boundary_' + Date.now();
    const headers = [
      `From: ${from}`,
      `To: ${params.to}`,
      `Subject: ${params.subject.startsWith('Re:') ? params.subject : 'Re: ' + params.subject}`,
      `In-Reply-To: ${params.inReplyTo}`,
      `References: ${params.inReplyTo}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
    ];
    const body = [
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(params.htmlBody).toString('base64'),
      '',
      `--${boundary}--`,
    ];
    const raw = Buffer.from([...headers, ...body].join('\r\n')).toString('base64url');

    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw, threadId: params.threadId }),
    });
    if (!res.ok) {
      const error = await res.text();
      this.host.logger.error(`Reply failed: ${error}`);
      throw providerFailure('gmail', res.status, error, 'Failed to send reply');
    }
    const result = (await res.json()) as { id: string; threadId: string };
    return { messageId: result.id, threadId: result.threadId };
  }

  async listLabels(businessId: string) {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/labels', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail API error ${res.status}`);
    return res.json();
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
    const accessToken = await this.host.getValidAccessToken(businessId);
    const url = new URL('https://gmail.googleapis.com/gmail/v1/users/me/messages');
    url.searchParams.set('q', query);
    url.searchParams.set('maxResults', String(Math.min(maxResults, 100)));

    const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail search failed (${res.status})`);
    const body = (await res.json()) as { messages?: Array<{ id: string; threadId: string }> };
    return body.messages ?? [];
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
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail message fetch failed (${res.status})`);

    const msg = (await res.json()) as {
      id: string;
      internalDate?: string;
      payload?: GmailPart;
    };

    const headers = msg.payload?.headers ?? [];
    const header = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

    const attachments: Array<{ attachmentId: string; filename: string; mimeType: string; size: number }> = [];
    const walk = (part?: GmailPart) => {
      if (!part) return;
      if (part.body?.attachmentId && part.filename) {
        attachments.push({
          attachmentId: part.body.attachmentId,
          filename: part.filename,
          mimeType: part.mimeType ?? 'application/octet-stream',
          size: part.body.size ?? 0,
        });
      }
      (part.parts ?? []).forEach(walk);
    };
    walk(msg.payload);

    return {
      id: msg.id,
      subject: header('Subject'),
      from: header('From'),
      date: msg.internalDate ? new Date(Number(msg.internalDate)) : null,
      attachments,
    };
  }

  /** Fetch one attachment's bytes. Gmail returns base64url, not base64. */
  async getAttachment(
    businessId: string,
    messageId: string,
    attachmentId: string,
  ): Promise<Buffer> {
    const accessToken = await this.host.getValidAccessToken(businessId);
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) throw providerFailure('gmail', res.status, await readProviderFailureBody(res), `Gmail attachment fetch failed (${res.status})`);
    const body = (await res.json()) as { data?: string };
    // base64url: '-' and '_' replace '+' and '/'. Decoding as plain base64
    // silently corrupts any attachment whose bytes happen to produce them.
    return Buffer.from((body.data ?? '').replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  }
}
