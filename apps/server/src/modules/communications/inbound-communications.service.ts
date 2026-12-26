import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import {
  buildEmailDropExternalId,
  classifyEmailAuthentication,
  EMAIL_DROP_DEFAULT_DOMAIN,
  parseBankAlertEmail,
  validateEmailDropAttachments,
  verifyTenantEmailDropAddress,
  type EmailAttachmentRawInput,
  type EmailAuthProvenance,
  type EmailDropPurpose,
  type ParsedBankAlertEmail,
  type RejectedEmailAttachment,
} from '@keyflow/shared';
import { PrismaService } from '../../core/prisma/prisma.service';
import { EntityResolutionService } from '../../core/connectors/entity-resolution.service';
import { StaffChatBridgeService } from '../structure/staff-chat-bridge.service';
import { WhatsAppService } from '../whatsapp/whatsapp.service';
import { runForTenant } from '../../core/tenant/tenant-context';
import { securitySignals } from '../../core/observability/security-signals';

export interface InboundEmailPayload {
  businessId?: string;
  from: string;
  to?: string;
  subject?: string;
  body?: string;
  externalId?: string;
  messageId?: string;
  senderName?: string;
  receivedAt?: Date;
  authenticationResults?: string;
  dkim?: string;
  spf?: string;
  dmarc?: string;
  attachments?: EmailAttachmentRawInput[];
}

export interface InboundSmsPayload {
  businessId?: string;
  from: string;
  to?: string;
  body?: string;
  externalId?: string;
  senderName?: string;
  receivedAt?: Date;
}

export interface InboundResult {
  ok: boolean;
  businessId: string | null;
  contactId: string | null;
  matchedOn: string | null;
  reason?: string;
  dropPurpose?: EmailDropPurpose;
  provenance?: EmailAuthProvenance;
  bankAlert?: ParsedBankAlertEmail;
  filesAccepted?: number;
  externalId?: string;
  rejectedAttachments?: readonly RejectedEmailAttachment[];
}

/**
 * Routes inbound email/SMS webhooks (Gmail, Resend, Twilio, etc.) into the
 * Keyflow event bus. Every accepted payload emits `message.received` with a
 * resolved `contactId`, which the CRM sequence scheduler listens for and uses
 * to call `markReplyForContact()`. That, in turn, attributes the reply to the
 * variant the contact saw and feeds A/B test results in real time.
 *
 * UH-05 adds cryptographic Tenant Email Drop routing (`<purpose>+<businessId>.<hmac24>@<domain>`),
 * DKIM/SPF/DMARC provenance classification (fail-closed quarantine on spoofed/unverified mail),
 * bounded attachment magic-byte verification, and deterministic Caribbean/global bank-alert
 * parsing feeding `IngestionListener` (`ingestion.item.received`) inside `runForTenant`.
 */
@Injectable()
export class InboundCommunicationsService {
  private readonly logger = new Logger(InboundCommunicationsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(EntityResolutionService) private readonly entityResolution: EntityResolutionService,
    @Inject(StaffChatBridgeService) private readonly staffChat: StaffChatBridgeService,
    @Inject(WhatsAppService) private readonly whatsapp: WhatsAppService,
  ) {}

  async receiveEmail(payload: InboundEmailPayload): Promise<InboundResult> {
    const from = (payload.from || '').trim().toLowerCase();
    if (!from) {
      return { ok: false, businessId: null, contactId: null, matchedOn: null, reason: 'missing_from' };
    }

    const provenance = classifyEmailAuthentication({
      authenticationResults: payload.authenticationResults,
      dkim: payload.dkim,
      spf: payload.spf,
      dmarc: payload.dmarc,
    });

    const dropSecret = process.env.EMAIL_DROP_HMAC_SECRET || process.env.INBOUND_WEBHOOK_SECRET || '';
    const dropDomain = process.env.EMAIL_DROP_DOMAIN || EMAIL_DROP_DEFAULT_DOMAIN;
    const dropRoute = payload.to
      ? verifyTenantEmailDropAddress({
          rawTo: payload.to,
          secret: dropSecret,
          allowedDomain: dropDomain,
        })
      : null;

    // Fail closed if recipient matched drop-address shape but failed HMAC / domain / purpose checks.
    if (dropRoute && !dropRoute.ok && dropRoute.reasonCode !== 'UNRECOGNIZED_ADDRESS') {
      securitySignals.record('webhook_signature_failed', 'email_drop_hmac');
      this.logger.warn(`Rejected inbound email drop: ${dropRoute.reasonCode}`);
      return {
        ok: false,
        businessId: null,
        contactId: null,
        matchedOn: null,
        reason: dropRoute.reasonCode,
        provenance,
      };
    }

    // Validate attachments fail-closed BEFORE any DB write or event dispatch.
    const attachmentBatch = validateEmailDropAttachments(payload.attachments ?? []);
    if (!attachmentBatch.ok) {
      this.logger.warn(
        `Rejected inbound email from ${from}: attachment policy violation (${attachmentBatch.reasonCode})`,
      );
      return {
        ok: false,
        businessId: dropRoute?.ok ? dropRoute.businessId : payload.businessId ?? null,
        contactId: null,
        matchedOn: null,
        reason: attachmentBatch.reasonCode,
        provenance,
        rejectedAttachments: attachmentBatch.rejected,
      };
    }

    // Path 1: Cryptographically verified Tenant Email Drop address (<purpose>+<businessId>.<hmac24>@<domain>)
    if (dropRoute?.ok) {
      const verifiedBusinessId = dropRoute.businessId;
      const bankAlert = parseBankAlertEmail({
        from,
        subject: payload.subject,
        body: payload.body,
      });
      const externalId = buildEmailDropExternalId({
        businessId: verifiedBusinessId,
        purpose: dropRoute.purpose,
        messageId: payload.messageId,
        externalId: payload.externalId,
        from,
        subject: payload.subject,
        body: payload.body,
        attachmentHashes: attachmentBatch.accepted.map((a) => a.sha256Hex),
      });

      const statementAttachmentsCount = attachmentBatch.accepted.filter((a) => a.isBankStatement).length;

      return runForTenant(verifiedBusinessId, async () => {
        const receivedAt = payload.receivedAt ?? new Date();
        const ingestionInput = {
          sourceType: 'email' as const,
          sourceConnectorType: 'email_drop',
          externalId,
          receivedAt,
          from: {
            email: from,
            name: payload.senderName,
          },
          to: dropRoute.matchedAddress,
          subject: payload.subject || `Email drop (${dropRoute.purpose})`,
          body: payload.body,
          attachments: attachmentBatch.accepted.map((a) => ({
            externalId: a.sha256Hex,
            name: a.sanitizedFilename,
            mimeType: a.detectedMime,
            sizeBytes: a.sizeBytes,
          })),
          rawPayload: {
            dropPurpose: dropRoute.purpose,
            matchedAddress: dropRoute.matchedAddress,
            provenance,
            spoofWarning: provenance.spoofWarning,
            allowAutoImport: provenance.allowAutoImport,
            bankAlert,
            statementAttachmentsCount,
            attachments: attachmentBatch.accepted.map((a) => ({
              name: a.sanitizedFilename,
              claimedMime: a.claimedMime,
              detectedMime: a.detectedMime,
              category: a.category,
              sizeBytes: a.sizeBytes,
              sha256Hex: a.sha256Hex,
              isBankStatement: a.isBankStatement,
            })),
          },
        };

        this.events.emit('ingestion.item.received', {
          businessId: verifiedBusinessId,
          inputs: [ingestionInput],
        });

        this.events.emit('email.drop.received', {
          businessId: verifiedBusinessId,
          purpose: dropRoute.purpose,
          externalId,
          from,
          to: dropRoute.matchedAddress,
          subject: payload.subject ?? null,
          provenance,
          bankAlert,
          attachments: attachmentBatch.accepted,
          receivedAt,
        });

        return {
          ok: true,
          businessId: verifiedBusinessId,
          contactId: null,
          matchedOn: 'email_drop_hmac',
          reason: provenance.spoofWarning ? 'email_drop_quarantined_unverified' : 'email_drop_queued',
          dropPurpose: dropRoute.purpose,
          provenance,
          bankAlert,
          filesAccepted: attachmentBatch.accepted.length,
          externalId,
        };
      });
    }

    // Path 2: Legacy ChannelDestination / CRM reply routing (preserved intact)
    const businessId =
      payload.businessId ?? (await this.resolveBusinessByDestination('EMAIL', payload.to));
    if (!businessId) {
      this.logger.warn(`Inbound email from ${from} could not be routed to a business`);
      return { ok: false, businessId: null, contactId: null, matchedOn: null, reason: 'unrouted', provenance };
    }

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { messageIntakeEnabled: true },
    });
    const intakeEnabled = business?.messageIntakeEnabled ?? false;

    if (intakeEnabled) {
      this.events.emit('message.intake.received', {
        businessId,
        connectorType: 'email',
        sourceChannel: 'email',
        externalId: payload.externalId ?? null,
        from,
        fromName: payload.senderName,
        to: payload.to,
        subject: payload.subject,
        body: payload.body,
        receivedAt: payload.receivedAt,
        provenance,
      });
      return { ok: true, businessId, contactId: null, matchedOn: null, reason: 'intake_queued', provenance };
    }

    const match = await this.entityResolution.findContactIdByMatch(businessId, {
      email: from,
      externalId: payload.externalId ?? null,
      source: 'gmail',
    });
    if (!match) {
      this.logger.log(`Inbound email from ${from} (business ${businessId}) had no contact match`);
      return { ok: true, businessId, contactId: null, matchedOn: null, reason: 'no_contact_match', provenance };
    }

    this.events.emit('message.received', {
      connectorType: 'email',
      businessId,
      channel: 'email',
      from,
      to: payload.to,
      subject: payload.subject,
      body: payload.body,
      externalId: payload.externalId ?? null,
      contactId: match.contactId,
      timestamp: payload.receivedAt ?? new Date(),
      provenance,
    });

    return { ok: true, businessId, contactId: match.contactId, matchedOn: match.matchedOn, provenance };
  }

  async receiveSms(payload: InboundSmsPayload): Promise<InboundResult> {
    const from = (payload.from || '').trim();
    if (!from) {
      return { ok: false, businessId: null, contactId: null, matchedOn: null, reason: 'missing_from' };
    }

    const businessId =
      payload.businessId ?? (await this.resolveBusinessByDestination('SMS', payload.to));
    if (!businessId) {
      this.logger.warn(`Inbound SMS from ${from} could not be routed to a business`);
      return { ok: false, businessId: null, contactId: null, matchedOn: null, reason: 'unrouted' };
    }

    // Staff members (full account or contact-only) can talk to KEY directly
    // over SMS — check that before treating this as a customer inquiry.
    if (payload.body?.trim()) {
      const staffResult = await this.staffChat.routeInboundMessage(businessId, from, payload.body, 'sms', payload.externalId);
      if (staffResult.handled) {
        if (staffResult.reply) {
          // SMS falls back to Twilio-via-WhatsApp for outbound, same as the rest
          // of the app (see ai-message-sender.service.ts sendSms()).
          await this.whatsapp.sendMessage(businessId, { to: from, body: staffResult.reply });
        }
        return { ok: true, businessId, contactId: null, matchedOn: 'staff_position', reason: 'staff_chat' };
      }
    }

    const business = await this.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { messageIntakeEnabled: true },
    });
    const intakeEnabled = business?.messageIntakeEnabled ?? false;

    if (intakeEnabled) {
      this.events.emit('message.intake.received', {
        businessId,
        connectorType: 'sms',
        sourceChannel: 'sms',
        externalId: payload.externalId ?? null,
        from,
        fromName: payload.senderName,
        to: payload.to,
        body: payload.body,
        receivedAt: payload.receivedAt,
      });
      return { ok: true, businessId, contactId: null, matchedOn: null, reason: 'intake_queued' };
    }

    const match = await this.entityResolution.findContactIdByMatch(businessId, {
      phone: from,
      externalId: payload.externalId ?? null,
      source: 'sms',
    });
    if (!match) {
      this.logger.log(`Inbound SMS from ${from} (business ${businessId}) had no contact match`);
      return { ok: true, businessId, contactId: null, matchedOn: null, reason: 'no_contact_match' };
    }

    this.events.emit('message.received', {
      connectorType: 'sms',
      businessId,
      channel: 'sms',
      from,
      to: payload.to,
      body: payload.body,
      externalId: payload.externalId ?? null,
      contactId: match.contactId,
      timestamp: payload.receivedAt ?? new Date(),
    });

    return { ok: true, businessId, contactId: match.contactId, matchedOn: match.matchedOn };
  }

  /**
   * Look up a business by the inbound recipient address. Senders typically
   * arrive with the destination address that received the message (e.g. the
   * mailbox or SMS sender ID we registered as a ChannelDestination), so we
   * can pin the inbound to a single tenant without an explicit body hint.
   */
  private async resolveBusinessByDestination(
    platform: 'EMAIL' | 'SMS',
    rawTo: string | undefined | null,
  ): Promise<string | null> {
    if (!rawTo) return null;
    const normalized =
      platform === 'EMAIL' ? rawTo.trim().toLowerCase() : rawTo.replace(/[^0-9+]/g, '');
    if (!normalized) return null;
    const dest = await (this.prisma.client as any).channelDestination.findFirst({
      where: { platform, platformId: normalized },
      select: { businessId: true },
    });
    return dest?.businessId ?? null;
  }

  /**
   * Consumer for UH-05 signed tenant email drops (RR-DEAD-EVENT-CENSUS).
   * Logs structured drop provenance and spoof-quarantine state for observability.
   */
  @OnEvent('email.drop.received')
  handleEmailDropReceived(payload: {
    businessId: string;
    purpose?: string;
    spoofWarning?: boolean;
    filesAccepted?: number;
  }): void {
    this.logger.log(
      `[UH-05] Email drop recorded business=${payload.businessId} purpose=${payload.purpose ?? 'inbox'} spoofWarning=${Boolean(payload.spoofWarning)} files=${payload.filesAccepted ?? 0}`,
    );
  }
}
