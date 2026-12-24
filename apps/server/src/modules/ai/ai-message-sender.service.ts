import { Injectable, Logger, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { GmailService } from '../commerce/gmail.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { TimelineService } from '../timeline/timeline.service';
import {
  evaluateOutboundContactEligibility,
  type DncGuardDbClient,
} from '../../core/communications/outbound-dnc-guard';

/**
 * D-82 (2026-11-09): business email to a contact leaves only from the
 * business's own Gmail. Without it the send fails with this message; it is
 * never relayed through the platform sender (the platform's own sign-in
 * address).
 */
export const EMAIL_ACCOUNT_NOT_CONNECTED_ERROR =
  "Gmail is not connected for this business, so this email was not sent. Business email goes out only from the business's own Gmail: connect it in Settings > Connections, then retry.";

export interface SendMessageParams {
  businessId: string;
  contactId: string;
  channel: 'email' | 'whatsapp' | 'sms';
  subject?: string;
  body: string;
  fromName?: string;
}

export interface SendMessageResult {
  success: boolean;
  messageId?: string;
  channel: string;
  error?: string;
  /** EMAIL_ACCOUNT_NOT_CONNECTED or CONTACT_DO_NOT_CONTACT / CONSENT_REVOKED when blocked. */
  errorCode?: string;
}

@Injectable()
export class AiMessageSenderService {
  private readonly logger = new Logger(AiMessageSenderService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(GmailService) private readonly gmail: GmailService,
    @Inject(forwardRef(() => WhatsAppService)) private readonly whatsapp: WhatsAppService,
    @Inject(TimelineService) private readonly timeline: TimelineService,
  ) {}

  async sendMessage(params: SendMessageParams): Promise<SendMessageResult> {
    const contact = await this.prisma.client.contact.findFirst({
      where: { id: params.contactId, businessId: params.businessId, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        whatsappNumber: true,
        preferredChannel: true,
        doNotContact: true,
      },
    });

    if (!contact) {
      return { success: false, channel: params.channel, error: 'Contact not found' };
    }

    const dncDecision = await evaluateOutboundContactEligibility(
      this.prisma.client as unknown as DncGuardDbClient,
      {
        businessId: params.businessId,
        contactId: contact.id,
        channel: params.channel,
        contactSnapshot: contact,
      },
    );
    if (!dncDecision.allowed) {
      this.logger.warn(
        `Blocked outbound ${params.channel} send to contact=${contact.id} business=${params.businessId}: ${dncDecision.code}`,
      );
      return {
        success: false,
        channel: params.channel,
        error: dncDecision.reason,
        errorCode: dncDecision.code,
      };
    }

    switch (params.channel) {
      case 'email':
        return this.sendEmail(params, contact);
      case 'whatsapp':
        return this.sendWhatsApp(params, contact);
      case 'sms':
        return this.sendSms(params, contact);
      default:
        return { success: false, channel: params.channel, error: 'Unsupported channel' };
    }
  }

  private async sendEmail(
    params: SendMessageParams,
    contact: { email: string | null; firstName: string | null; lastName: string | null },
  ): Promise<SendMessageResult> {
    const rawTo = contact.email;
    if (!rawTo) {
      return { success: false, channel: 'email', error: 'Contact has no email address' };
    }
    // Reject CR/LF/control characters (and whitespace-only values) before passing
    // into raw RFC 5322 MIME headers (To:) in GmailService.
    // eslint-disable-next-line no-control-regex
    if (/[\r\n\x00-\x1f\x7f]/.test(rawTo)) {
      return { success: false, channel: 'email', error: 'Contact has an invalid email address' };
    }
    const to = rawTo.trim();
    if (!to) {
      return { success: false, channel: 'email', error: 'Contact has an invalid email address' };
    }

    const subject = this.sanitizeSubject(params.subject);

    // D-82: the business's own Gmail is the only sender. There is no fallback
    // to the platform sender (it used to relay through the notifications
    // module's system email sender, from "Keyflow <EMAIL_FROM_ADDRESS>").
    if (!this.gmail) {
      return { success: false, channel: 'email', error: EMAIL_ACCOUNT_NOT_CONNECTED_ERROR, errorCode: 'EMAIL_ACCOUNT_NOT_CONNECTED' };
    }

    try {
      const result = await this.gmail.sendEmail({
        businessId: params.businessId,
        to,
        subject,
        htmlBody: this.wrapHtmlBody(params.body, params.fromName),
      });

      await this.logCommunication(params.businessId, params.contactId, 'email', 'out', {
        to,
        subject,
        messageId: result.messageId,
        body: params.body,
      });

      return { success: true, channel: 'email', messageId: result.messageId };
    } catch (gmailErr) {
      const raw = gmailErr instanceof Error ? gmailErr.message : String(gmailErr);
      this.logger.warn(`Gmail send failed for business ${params.businessId}: ${raw}`);
      if (this.isGmailNotConnected(gmailErr)) {
        return { success: false, channel: 'email', error: EMAIL_ACCOUNT_NOT_CONNECTED_ERROR, errorCode: 'EMAIL_ACCOUNT_NOT_CONNECTED' };
      }
      return { success: false, channel: 'email', error: raw };
    }
  }

  /** GmailService's 503 for a business with no usable mailbox (gmail.service.ts gmailNotConfigured). */
  private isGmailNotConnected(err: unknown): boolean {
    const response = (err as { getResponse?: () => unknown })?.getResponse?.();
    if (!response || typeof response !== 'object') return false;
    const r = response as { code?: unknown; service?: unknown; message?: unknown };
    return r.code === 'provider_not_configured' && r.service === 'gmail' && r.message === 'Gmail not connected';
  }

  private async sendWhatsApp(
    params: SendMessageParams,
    contact: { phone: string | null; whatsappNumber: string | null },
  ): Promise<SendMessageResult> {
    const phone = contact.whatsappNumber || contact.phone;
    if (!phone) {
      return { success: false, channel: 'whatsapp', error: 'Contact has no phone number' };
    }

    try {
      if (!this.whatsapp) {
        return { success: false, channel: 'whatsapp', error: 'WhatsApp service not available' };
      }
      const result = await this.whatsapp.sendMessage(params.businessId, {
        to: phone,
        body: params.body,
      });

      if (result.success) {
        await this.logCommunication(params.businessId, params.contactId, 'whatsapp', 'out', {
          to: phone,
          body: params.body,
          messageId: result.messageId,
        });
        return { success: true, channel: 'whatsapp', messageId: result.messageId };
      }

      return { success: false, channel: 'whatsapp', error: result.error };
    } catch (err: unknown) {
      return { success: false, channel: 'whatsapp', error: err instanceof Error ? err.message : String(err) };
    }
  }

  private async sendSms(
    params: SendMessageParams,
    contact: { phone: string | null },
  ): Promise<SendMessageResult> {
    const phone = contact.phone;
    if (!phone) {
      return { success: false, channel: 'sms', error: 'Contact has no phone number' };
    }

    // For now, SMS falls back to WhatsApp (Twilio) since Twilio supports both
    // In the future, add dedicated Twilio SMS path
    if (!this.whatsapp) {
      return { success: false, channel: 'sms', error: 'WhatsApp service not available' };
    }
    try {
      const result = await this.whatsapp.sendMessage(params.businessId, {
        to: phone,
        body: params.body,
      });

      if (result.success) {
        await this.logCommunication(params.businessId, params.contactId, 'sms', 'out', {
          to: phone,
          body: params.body,
          messageId: result.messageId,
        });
        return { success: true, channel: 'sms', messageId: result.messageId };
      }

      return { success: false, channel: 'sms', error: result.error };
    } catch (err: unknown) {
      return { success: false, channel: 'sms', error: err instanceof Error ? err.message : String(err) };
    }
  }

  private sanitizeSubject(raw?: string): string {
    const cleaned = (raw ?? '').replace(/[\r\n]+/g, ' ').trim();
    return cleaned || 'Message from your business';
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private wrapHtmlBody(body: string, fromName?: string): string {
    const sanitizedBody = this.escapeHtml(body).replace(/\r\n|\r|\n/g, '<br>');
    const cleanFromName = fromName ? fromName.replace(/[\r\n]+/g, ' ').trim() : '';
    const sanitizedFrom = cleanFromName ? this.escapeHtml(cleanFromName) : '';

    return `<!DOCTYPE html>
<html><body style="font-family:sans-serif;line-height:1.6;color:#333;">
${sanitizedBody}
${sanitizedFrom ? `<br><br>— ${sanitizedFrom}` : ''}
</body></html>`;
  }

  private async logCommunication(
    businessId: string,
    contactId: string,
    channel: string,
    direction: string,
    meta: Record<string, unknown>,
  ): Promise<void> {
    await this.timeline.recordContactEvent(businessId, contactId, `message.${direction}`, {
      channel,
      ...meta,
    }).catch(() => {});

    this.events.emit('message.sent', {
      businessId,
      contactId,
      channel,
      direction,
      meta,
    });
  }
}
