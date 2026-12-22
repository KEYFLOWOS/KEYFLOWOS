import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { KEY_INBOX_PORT, KeyInboxPort } from '../../core/ports/platform-ports';
import { EntityResolutionService } from '../../core/connectors/entity-resolution.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KEY_INBOX_CHANNELS, normalizeKeyInboxChannel, type KeyInboxChannel } from '../../core/communications/key-inbox.constants';

export interface MetaSocialInboundResult {
  contactId: string;
  isNew: boolean;
  threadId: string;
  messageId: string;
}

interface LegacyDmBody {
  type?: string;
  platform?: string;
  from?: { id?: string; name?: string };
  message?: string;
  externalId?: string;
}

interface MetaMessagingMessage {
  mid?: string;
  text?: string;
  attachments?: Array<{ type?: string; payload?: { url?: string } }>;
}

interface MetaMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: MetaMessagingMessage;
}

interface MetaCommentChangeValue {
  id?: string;
  comment_id?: string;
  post_id?: string;
  media?: { id?: string };
  from?: { id?: string; username?: string; name?: string };
  text?: string;
  message?: string;
}

interface MetaChangeEvent {
  field?: string;
  value?: MetaCommentChangeValue;
}

interface MetaEntry {
  id?: string;
  time?: number;
  messaging?: MetaMessagingEvent[];
  changes?: MetaChangeEvent[];
}

interface MetaWebhookBody {
  object?: string;
  entry?: MetaEntry[];
}

@Injectable()
export class MetaSocialIngestionService {
  private readonly logger = new Logger(MetaSocialIngestionService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(KEY_INBOX_PORT) private readonly keyInbox: KeyInboxPort,
    @Inject(EntityResolutionService) private readonly entityResolution: EntityResolutionService,
    @Inject(EventEmitter2) private readonly events?: EventEmitter2,
  ) {}

  async receiveInbound(
    businessId: string,
    rawPayload: unknown,
  ): Promise<MetaSocialInboundResult> {
    const parsed = this.parseInbound(rawPayload);
    if (!parsed) {
      throw new Error('Unrecognized Meta social webhook payload');
    }

    const { channel, senderId, senderName, text, externalMessageId, receivedAt, provider, isLegacy, eventType, postId } = parsed;

    if (!senderId) {
      throw new Error('Missing sender id');
    }

    if (externalMessageId) {
      const existing = await this.prisma.client.keyInboxMessage.findFirst({
        where: { businessId, channel, externalMessageId },
      });
      if (existing) {
        this.logger.debug(`Duplicate ${channel} message ${externalMessageId} ignored`);
        const thread = await this.prisma.client.keyInboxThread.findFirst({
          where: { id: existing.threadId, businessId },
        });
        return {
          contactId: thread?.contactId ?? '',
          isNew: false,
          threadId: existing.threadId,
          messageId: existing.id,
        };
      }
    }

    const [firstName, ...rest] = (senderName ?? '').split(' ');
    const resolved = await this.entityResolution.resolveContact(businessId, {
      source: `meta_${channel}`,
      externalId: senderId,
      firstName: firstName || undefined,
      lastName: rest.join(' ') || undefined,
    });

    if (isLegacy) {
      await this.recordLegacyEngagement(businessId, channel, senderId, senderName, text, externalMessageId);
    }

    const subject = this.truncate(text ?? `New ${channel} message`, 100);

    const thread = await this.keyInbox.upsertThread({
      businessId,
      channel,
      externalThreadId: senderId,
      contactId: resolved.contactId || undefined,
      subject,
      status: 'OPEN',
      priority: 'NORMAL',
      metadata: { provider, rawPayload },
    });

    const { message } = await this.keyInbox.addMessage({
      businessId,
      threadId: thread.id,
      channel,
      direction: 'INBOUND',
      senderName: senderName ?? null,
      senderHandle: senderId,
      senderEmail: null,
      senderPhone: null,
      contentText: text ?? null,
      contentHtml: null,
      attachments: this.extractAttachments(parsed.attachments),
      externalMessageId: externalMessageId ?? null,
      receivedAt,
      metadata: { provider, rawPayload },
    });

    // M-Wave 5: Bridge inbound Meta comments & DMs into ViralConversionLoopService via event bus
    if (this.events && text) {
      this.events.emit('social.inbound_engagement', {
        businessId,
        platform: channel === KEY_INBOX_CHANNELS.INSTAGRAM_DM ? 'INSTAGRAM' : 'FACEBOOK',
        eventType,
        externalEventId: externalMessageId ?? message.id,
        postId: postId ?? null,
        senderId,
        senderName: senderName ?? null,
        text,
        contactId: resolved.contactId || null,
      });
    }

    return {
      contactId: resolved.contactId,
      isNew: resolved.isNew,
      threadId: thread.id,
      messageId: message.id,
    };
  }

  private parseInbound(
    rawPayload: unknown,
  ): {
    channel: KeyInboxChannel;
    senderId: string;
    senderName?: string;
    text?: string;
    externalMessageId?: string;
    receivedAt: Date;
    provider: 'meta';
    isLegacy: boolean;
    eventType: 'COMMENT' | 'DM';
    postId?: string;
    attachments?: MetaMessagingMessage['attachments'];
  } | null {
    const payload = rawPayload as MetaWebhookBody & LegacyDmBody;

    // Legacy simplified shape used by earlier integrations/tests.
    if (
      typeof payload.type === 'string' &&
      payload.type.toUpperCase() === 'DM' &&
      typeof payload.from?.id === 'string'
    ) {
      const platform = (payload.platform ?? '').toLowerCase();
      const channel = normalizeKeyInboxChannel(platform);
      return {
        channel,
        senderId: payload.from.id,
        senderName: payload.from.name,
        text: payload.message ?? undefined,
        externalMessageId: payload.externalId,
        receivedAt: new Date(),
        provider: 'meta',
        isLegacy: true,
        eventType: 'DM',
      };
    }

    // Real Meta Graph webhook shape (page / instagram DM or Comment changes).
    if (Array.isArray(payload.entry) && payload.entry.length > 0) {
      const object = (payload.object ?? '').toLowerCase();
      const channel = object === 'instagram' ? KEY_INBOX_CHANNELS.INSTAGRAM_DM : KEY_INBOX_CHANNELS.FACEBOOK_MESSENGER;
      const event = payload.entry[0]?.messaging?.[0];
      const message = event?.message;

      if (event?.sender?.id && message) {
        return {
          channel,
          senderId: event.sender.id,
          senderName: undefined,
          text: message.text,
          externalMessageId: message.mid,
          receivedAt: event.timestamp ? new Date(event.timestamp) : new Date(),
          provider: 'meta',
          isLegacy: false,
          eventType: 'DM',
          attachments: message.attachments,
        };
      }

      // Meta Graph Comment webhook (Instagram comments / Facebook page feed comments)
      const change = payload.entry[0]?.changes?.[0];
      const changeVal = change?.value;
      if (
        change &&
        (change.field === 'comments' || change.field === 'feed') &&
        changeVal?.from?.id &&
        (changeVal.text || changeVal.message)
      ) {
        return {
          channel,
          senderId: changeVal.from.id,
          senderName: changeVal.from.name ?? changeVal.from.username,
          text: changeVal.text ?? changeVal.message,
          externalMessageId: changeVal.comment_id ?? changeVal.id,
          receivedAt: payload.entry[0]?.time ? new Date(payload.entry[0].time * 1000) : new Date(),
          provider: 'meta',
          isLegacy: false,
          eventType: 'COMMENT',
          postId: changeVal.media?.id ?? changeVal.post_id,
        };
      }
    }

    return null;
  }

  private async recordLegacyEngagement(
    businessId: string,
    channel: KeyInboxChannel,
    senderId: string,
    senderName: string | undefined,
    text: string | undefined,
    externalId: string | undefined,
  ): Promise<void> {
    try {
      await this.prisma.client.socialEngagement.create({
        data: {
          businessId,
          platform: channel === KEY_INBOX_CHANNELS.INSTAGRAM_DM ? 'INSTAGRAM' : 'FACEBOOK',
          type: 'DM',
          externalId: externalId ?? null,
          fromUserId: senderId,
          fromUserName: senderName ?? null,
          content: text ?? null,
          aiHandled: false,
        },
      });
    } catch (err: any) {
      this.logger.warn(`Failed to record legacy social engagement: ${(err as Error).message}`);
    }
  }

  private extractAttachments(
    attachments?: MetaMessagingMessage['attachments'],
  ): Record<string, unknown>[] {
    if (!Array.isArray(attachments) || attachments.length === 0) return [];
    return attachments.map((a) => ({
      type: a.type ?? 'unknown',
      url: a.payload?.url ?? null,
    }));
  }

  private truncate(value: string, maxLength: number): string {
    if (!value) return value;
    return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
  }
}
