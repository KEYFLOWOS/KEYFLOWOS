import { BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { DurableOutboxService } from '../../../core/deterministic/durable-outbox.service';
import { runForTenant } from '../../../core/tenant/tenant-context';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityResolutionService } from '../../../core/connectors/entity-resolution.service';
import { KeyInboxService } from '../../key-inbox/key-inbox.service';
import { KEY_INBOX_CHANNELS } from '../../key-inbox/key-inbox.constants';
import type { ResolvedEntity } from '../../../core/connectors/entity-resolution.service';
import { StaffChatBridgePort } from '../../../core/ports/commerce-structure-ports';
import { evaluateOutboundContactEligibility, type DncGuardDbClient } from '../../../core/communications/outbound-dnc-guard';
import { toTemplateData, type WhatsAppGroundedDraftResult, type WhatsAppMessage, type WhatsAppInboundPayload, type WhatsAppConfig } from '../whatsapp.service';

export const WHATSAPP_OUTBOX_AGGREGATE_TYPE = 'whatsapp_outbound';

export interface WhatsAppMessagingHost {
  readonly staffChat?: StaffChatBridgePort;
  sendMessage(businessId: string, message: WhatsAppMessage): Promise<{ success: boolean; error?: string; messageId?: string }>;
  readonly entityResolution: EntityResolutionService;
  readonly events: EventEmitter2;
  readonly prisma: PrismaService;
  ingestToKeyInbox(businessId: string, payload: WhatsAppInboundPayload, resolved: ResolvedEntity): Promise<void>;
  recordMessage(businessId: string, phoneNumber: string, data: {
      direction: 'INBOUND' | 'OUTBOUND';
      body?: string | null;
      status: string;
      displayName?: string | null;
      contactId?: string | null;
      templateName?: string | null;
      wamid?: string | null;
      errorMessage?: string | null;
      at?: Date;
    }): Promise<void>;
  readonly logger: Logger;
  normalizePhone(phone: string): string | null;
  readonly keyInbox: KeyInboxService;
  truncate(text: string, maxLength: number): string;
  getConversation(businessId: string, conversationId: string): Promise<any>;
  upsertConversation(businessId: string, phoneNumber: string, opts: { displayName?: string | null; contactId?: string | null; snippet?: string | null; at?: Date }): Promise<string | null>;
  deliverRow(businessId: string, messageId: string, to: string, message: WhatsAppMessage): Promise<{ status: string; error?: string }>;
  getConfig(businessId: string): Promise<WhatsAppConfig | null>;
  dispatchToProvider(config: WhatsAppConfig, to: string, message: WhatsAppMessage): Promise<{ success: boolean; error?: string; messageId?: string }>;
  readonly outbox?: DurableOutboxService;
  enqueueDurableMessage(businessId: string, message: WhatsAppMessage, opts?: { readonly eventType?: string; readonly aggregateId?: string; readonly maxAttempts?: number }): Promise<{ success: boolean; queuedViaOutbox: boolean; error?: string; messageId?: string }>;
}

export class WhatsAppMessagingDelegate {
  constructor(private readonly host: WhatsAppMessagingHost) {}

  async receiveInbound(businessId: string, payload: WhatsAppInboundPayload) {
    // Staff members (full account or contact-only) can talk to KEY directly
    // over WhatsApp — check that before treating this as a customer inquiry.
    if (payload.body?.trim() && this.host.staffChat) {
      const staffResult = await this.host.staffChat.routeInboundMessage(businessId, payload.from, payload.body, 'whatsapp', payload.externalId);
      if (staffResult.handled) {
        if (staffResult.reply) {
          await this.host.sendMessage(businessId, { to: payload.from, body: staffResult.reply });
        }
        return { contactId: null, matchedOn: 'staff_position' as const, isNew: false, merged: false };
      }
    }

    const resolved = await this.host.entityResolution.resolveContact(businessId, {
      source: 'whatsapp',
      phone: payload.from,
      firstName: payload.senderName?.split(' ')[0],
      lastName: payload.senderName?.split(' ').slice(1).join(' ') || undefined,
    });

    this.host.events.emit('entity.resolved', {
      businessId,
      contactId: resolved.contactId,
      source: 'whatsapp',
      matchedOn: resolved.matchedOn,
      isNew: resolved.isNew,
      merged: resolved.merged,
    });

    const business = await this.host.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { messageIntakeEnabled: true },
    });
    const intakeEnabled = business?.messageIntakeEnabled ?? false;

    if (intakeEnabled) {
      this.host.events.emit('message.intake.received', {
        businessId,
        connectorType: 'whatsapp',
        sourceChannel: 'whatsapp',
        externalId: payload.externalId ?? null,
        from: payload.from,
        fromName: payload.senderName,
        body: payload.body,
      });
    } else {
      this.host.events.emit('message.received', {
        connectorType: 'whatsapp',
        externalId: payload.externalId ?? null,
        businessId,
        timestamp: new Date(),
        channel: KEY_INBOX_CHANNELS.WHATSAPP,
        from: payload.from,
        body: payload.body,
        contactId: resolved.contactId,
      });
    }

    await this.host.ingestToKeyInbox(businessId, payload, resolved);

    // Conversation history for the manage drawer. Runs after intake so a
    // persistence failure cannot cost us the inbound message itself.
    await this.host.recordMessage(businessId, payload.from, {
      direction: 'INBOUND',
      body: payload.body ?? null,
      status: 'RECEIVED',
      displayName: payload.senderName ?? null,
      contactId: resolved.contactId,
      wamid: payload.externalId ?? null,
      at: payload.receivedAt,
    });

    return resolved;
  }

  async ingestToKeyInbox(
    businessId: string,
    payload: WhatsAppInboundPayload,
    resolved: ResolvedEntity,
  ): Promise<void> {
    const externalMessageId = payload.externalId;
    if (!externalMessageId) {
      this.host.logger.warn(`Skipping KEYInbox ingest for WhatsApp message without externalId (business ${businessId})`);
      return;
    }

    try {
      const existing = await this.host.prisma.client.keyInboxMessage.findFirst({
        where: {
          businessId,
          channel: KEY_INBOX_CHANNELS.WHATSAPP,
          externalMessageId,
        },
      });
      if (existing) {
        this.host.logger.debug(`WhatsApp message ${externalMessageId} already in KEYInbox`);
        return;
      }

      const normalizedFrom = this.host.normalizePhone(payload.from) ?? payload.from;
      const body = payload.body ?? '';
      const receivedAt = payload.receivedAt ?? new Date();

      const thread = await this.host.keyInbox.upsertThread({
        businessId,
        channel: KEY_INBOX_CHANNELS.WHATSAPP,
        externalThreadId: normalizedFrom,
        contactId: resolved.contactId || null,
        subject: this.host.truncate(body, 100),
        status: 'OPEN',
        priority: 'NORMAL',
        metadata: {
          provider: payload.provider ?? 'unknown',
          rawPayload: payload.rawPayload ?? {},
        },
      });

      await this.host.keyInbox.addMessage({
        businessId,
        threadId: thread.id,
        channel: KEY_INBOX_CHANNELS.WHATSAPP,
        direction: 'INBOUND',
        senderName: payload.senderName ?? null,
        senderPhone: normalizedFrom,
        senderHandle: normalizedFrom,
        contentText: body,
        externalMessageId,
        receivedAt,
        metadata: {
          provider: payload.provider ?? 'unknown',
          rawPayload: payload.rawPayload ?? {},
        },
      });
    } catch (err: any) {
      this.host.logger.warn(
        `Failed to ingest WhatsApp message to KEYInbox for ${businessId}: ${(err as Error).message}`,
      );
    }
  }

  /**
   * UK-02 — KEY Grounded WhatsApp Reply Drafter (Deterministic-First).
   *
   * Inspects the tenant's WhatsApp thread, enforces the B02 universal DNC &
   * consent guard fail-closed, checks the Meta 24h window, and synthesizes a
   * concise, grounded reply backed by live CRM invoices and upcoming bookings
   * with zero mandatory LLM call latency or spend.
   */
  async draftGroundedReply(
    businessId: string,
    conversationId: string,
    intentHint?: string,
  ): Promise<WhatsAppGroundedDraftResult | null> {
    const conversation = await this.host.getConversation(businessId, conversationId);
    if (!conversation) return null;

    const dnc = await evaluateOutboundContactEligibility(
      this.host.prisma.client as unknown as DncGuardDbClient,
      { businessId, contactId: conversation.contactId, channel: 'whatsapp' },
    );

    const [business, openInvoices, nextBooking] = await Promise.all([
      this.host.prisma.client.business.findUnique({
        where: { id: businessId },
        select: { name: true },
      }),
      conversation.contactId
        ? this.host.prisma.client.invoice.findMany({
            where: {
              businessId,
              contactId: conversation.contactId,
              deletedAt: null,
              status: { in: ['SENT', 'OVERDUE', 'PARTIALLY_PAID', 'PENDING'] },
            },
            orderBy: { dueDate: 'asc' },
            take: 10,
            select: { invoiceNumber: true, total: true, currency: true, status: true, dueDate: true },
          })
        : Promise.resolve([]),
      conversation.contactId
        ? this.host.prisma.client.booking.findFirst({
            where: {
              businessId,
              contactId: conversation.contactId,
              deletedAt: null,
              startTime: { gte: new Date() },
              status: { notIn: ['CANCELLED', 'NO_SHOW'] },
            },
            orderBy: { startTime: 'asc' },
            select: { startTime: true, status: true, service: { select: { name: true } } },
          })
        : Promise.resolve(null),
    ]);

    const businessName = business?.name?.trim() || 'our team';
    const contactName = conversation.displayName || 'there';
    const firstName = contactName.split(/\s+/)[0] || 'there';
    const openInvoicesTotal = Math.round(
      openInvoices.reduce((acc, inv) => acc + (Number(inv.total ?? 0) || 0), 0) * 100,
    ) / 100;
    const currency = openInvoices[0]?.currency || 'TTD';
    const nextBookingAt = nextBooking?.startTime ? new Date(nextBooking.startTime).toISOString() : null;
    const nextBookingService = nextBooking?.service?.name ?? null;

    const lastInboundText = [...conversation.messages]
      .reverse()
      .find((m) => m.direction === 'INBOUND' && m.body)?.body ?? '';
    const signalText = `${intentHint ?? ''} ${lastInboundText}`.toLowerCase();

    let detectedIntent: 'payment' | 'booking' | 'pricing' | 'general' = 'general';
    if (/(pay|invoice|balance|receipt|deposit|overdue|bill|transfer|wipay|linx)/.test(signalText)) {
      detectedIntent = 'payment';
    } else if (/(book|appointment|slot|reschedule|cancel|time|tomorrow|today|calendar|schedule)/.test(signalText)) {
      detectedIntent = 'booking';
    } else if (/(price|quote|cost|how much|rate|package|estimate)/.test(signalText)) {
      detectedIntent = 'pricing';
    }

    const suggestedMode: 'free_text' | 'template_required' = conversation.withinWindow
      ? 'free_text'
      : 'template_required';

    const groundedSignals = {
      contactName,
      businessName,
      detectedIntent,
      openInvoicesCount: openInvoices.length,
      openInvoicesTotal,
      currency,
      nextBookingAt,
      nextBookingService,
    };

    if (!dnc.allowed) {
      return {
        conversationId: conversation.id,
        allowed: false,
        blockedCode: dnc.code,
        blockedReason: dnc.reason,
        withinWindow: conversation.withinWindow,
        suggestedMode,
        draftText: '',
        groundedSignals,
      };
    }

    let draftText: string;
    if (detectedIntent === 'payment' && openInvoices.length > 0) {
      const ref = openInvoices[0].invoiceNumber ? ` (${openInvoices[0].invoiceNumber})` : '';
      draftText = `Hi ${firstName}, thanks for reaching out to ${businessName}! You currently have ${openInvoices.length} open invoice${openInvoices.length === 1 ? '' : 's'}${ref} totaling ${currency} ${openInvoicesTotal.toFixed(2)}. Let me know if you'd like me to resend the payment link or confirm a transfer.`;
    } else if (detectedIntent === 'booking' && nextBookingAt) {
      const when = new Date(nextBookingAt).toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
      draftText = `Hi ${firstName}, thanks for messaging ${businessName}! I see your ${nextBookingService ?? 'appointment'} scheduled for ${when}. Let us know if you'd like to confirm or adjust the time.`;
    } else if (detectedIntent === 'pricing') {
      draftText = `Hi ${firstName}, thanks for contacting ${businessName}! Tell me the specific service or quantity you need and your preferred date, and I'll put together a clear quote for you right away.`;
    } else if (openInvoices.length > 0) {
      draftText = `Hi ${firstName}, thanks for your message to ${businessName}! How can we help today? (Quick note: we also have ${openInvoices.length} open invoice${openInvoices.length === 1 ? '' : 's'} totaling ${currency} ${openInvoicesTotal.toFixed(2)} whenever you're ready.)`;
    } else if (nextBookingAt) {
      const when = new Date(nextBookingAt).toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      });
      draftText = `Hi ${firstName}, thanks for reaching out to ${businessName}! Looking forward to your ${nextBookingService ?? 'appointment'} on ${when} — let us know if you need anything beforehand.`;
    } else {
      draftText = `Hi ${firstName}, thanks for messaging ${businessName}! We received your note and are here to help — how would you like to proceed?`;
    }

    return {
      conversationId: conversation.id,
      allowed: true,
      withinWindow: conversation.withinWindow,
      suggestedMode,
      draftText,
      groundedSignals,
    };
  }

  /**
   * Send or schedule from the manage drawer.
   *
   * Returns the history row's id and status so the drawer can render the
   * message immediately, including when the send failed.
   */
  async sendFromDrawer(
    businessId: string,
    input: {
      toPhone: string;
      contactId?: string;
      body?: string;
      templateName?: string;
      templateLanguage?: string;
      templateParams?: string[];
      scheduledAt?: string;
    },
  ): Promise<{ id: string; status: string; error?: string }> {
    const to = this.host.normalizePhone(input.toPhone);
    if (!to) throw new BadRequestException('A valid phone number is required');
    if (!input.body?.trim() && !input.templateName) {
      throw new BadRequestException('Either body or templateName is required');
    }
    // @Body() is inline-typed and never stripped by a validation pipe, so
    // templateParams can arrive as any JSON. A non-array crashes toTemplateData,
    // and for a scheduled row that crash lands inside the dispatch cron — reject
    // it at the door.
    if (input.templateParams !== undefined && !Array.isArray(input.templateParams)) {
      throw new BadRequestException('templateParams must be an array of strings');
    }

    const scheduledAt = input.scheduledAt ? new Date(input.scheduledAt) : null;
    if (input.scheduledAt && Number.isNaN(scheduledAt?.getTime())) {
      throw new BadRequestException('scheduledAt is not a valid date');
    }
    const isScheduled = !!scheduledAt && scheduledAt.getTime() > Date.now();

    // contactId is body-supplied and must be proven to belong to THIS business
    // before it is written onto the conversation. Otherwise a caller can link
    // their conversation to another tenant's Contact (a cross-tenant write), and
    // the 400-vs-200 difference on a foreign id leaks its existence. Drop an
    // unowned or unknown id rather than reject it, so no oracle remains.
    let contactId = input.contactId ?? null;
    let ownedContactSnapshot: { doNotContact?: boolean | null } | undefined;
    if (contactId) {
      const owned = await this.host.prisma.client.contact.findFirst({
        where: { id: contactId, businessId, deletedAt: null },
        select: { id: true, doNotContact: true },
      });
      if (owned) {
        ownedContactSnapshot = { doNotContact: owned.doNotContact };
      } else {
        contactId = null;
      }
    }

    // B02 / UK-02: Enforce universal fail-closed Do-Not-Contact & revoked consent guard.
    if (contactId) {
      const dnc = await evaluateOutboundContactEligibility(
        this.host.prisma.client as unknown as DncGuardDbClient,
        {
          businessId,
          contactId,
          channel: 'whatsapp',
          contactSnapshot: ownedContactSnapshot,
        },
      );
      if (!dnc.allowed) {
        throw new ForbiddenException({ code: dnc.code, message: dnc.reason });
      }
    }

    const conversationId = await this.host.upsertConversation(businessId, to, {
      contactId,
      snippet: input.body ?? input.templateName ?? null,
      at: new Date(),
    });
    if (!conversationId) throw new BadRequestException('Could not open a conversation for that number');

    const row = await this.host.prisma.client.whatsAppMessage.create({
      data: {
        businessId,
        whatsappContactId: conversationId,
        direction: 'OUTBOUND',
        body: input.body ?? null,
        templateName: input.templateName ?? null,
        templateLanguage: input.templateLanguage ?? null,
        templateParams: input.templateParams ?? undefined,
        status: isScheduled ? 'SCHEDULED' : 'SENDING',
        scheduledAt: isScheduled ? scheduledAt : null,
      },
      select: { id: true, status: true },
    });

    // Scheduled messages are picked up by dispatchScheduled() below; returning
    // here without sending is the whole point of the SCHEDULED state.
    if (isScheduled) return { id: row.id, status: row.status };

    const result = await this.host.deliverRow(businessId, row.id, to, {
      to,
      body: input.body ?? '',
      templateName: input.templateName,
      templateData: toTemplateData(input.templateParams),
    });
    return { id: row.id, status: result.status, error: result.error };
  }

  /** Deliver an existing history row and fold the outcome back into it. */
  async deliverRow(
    businessId: string,
    messageId: string,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ status: string; error?: string }> {
    const config = await this.host.getConfig(businessId);
    if (!config) {
      await this.host.prisma.client.whatsAppMessage.update({
        where: { id: messageId },
        data: { status: 'FAILED', errorMessage: 'WhatsApp not configured' },
      });
      return { status: 'FAILED', error: 'WhatsApp not configured' };
    }
    const result = await this.host.dispatchToProvider(config, to, message);
    const status = result.success ? 'SENT' : 'FAILED';
    await this.host.prisma.client.whatsAppMessage.update({
      where: { id: messageId },
      data: {
        status,
        sentAt: result.success ? new Date() : null,
        wamid: result.messageId ?? null,
        errorMessage: result.success ? null : (result.error ?? 'Send failed'),
      },
    });
    return { status, error: result.error };
  }

  async dispatchScheduled(): Promise<void> {
    const due = await this.host.prisma.client.whatsAppMessage.findMany({
      where: { status: 'SCHEDULED', scheduledAt: { lte: new Date() } },
      include: { whatsappContact: { select: { phoneNumber: true } } },
      take: 50,
      orderBy: { scheduledAt: 'asc' },
    });
    for (const msg of due) {
      // Claim the row first so a second instance of this cron cannot send the
      // same message twice; the count tells us whether we won the claim.
      const claimed = await this.host.prisma.client.whatsAppMessage.updateMany({
        where: { id: msg.id, status: 'SCHEDULED' },
        data: { status: 'SENDING' },
      });
      if (claimed.count === 0) continue;
      // One row must never abort the batch or strand itself in SENDING: a throw
      // here (bad stored data, provider error, config lookup) is caught, the row
      // is marked FAILED, and the loop moves on to the other tenants' messages.
      try {
        await runForTenant(msg.businessId, () =>
          this.host.deliverRow(msg.businessId, msg.id, msg.whatsappContact.phoneNumber, {
            to: msg.whatsappContact.phoneNumber,
            body: msg.body ?? '',
            templateName: msg.templateName ?? undefined,
            templateData: toTemplateData(msg.templateParams as string[] | null),
          }),
        );
      } catch (e) {
        this.host.logger.error(`Scheduled WhatsApp ${msg.id} failed to dispatch: ${(e as Error).message}`);
        await this.host.prisma.client.whatsAppMessage
          .update({
            where: { id: msg.id },
            data: { status: 'FAILED', errorMessage: ((e as Error).message ?? 'dispatch failed').slice(0, 500) },
          })
          .catch(() => undefined);
      }
    }
  }

  async sendViaTwilio(
    config: WhatsAppConfig,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ success: boolean; error?: string; messageId?: string }> {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${config.accountSid}/Messages.json`;
    const auth = Buffer.from(`${config.accountSid}:${config.authToken}`).toString('base64');

    const params = new URLSearchParams();
    params.append('From', `whatsapp:${config.fromNumber}`);
    params.append('To', `whatsapp:${to}`);
    params.append('Body', message.body);

    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => 'Unknown error');
      return { success: false, error: text };
    }

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { success: true, messageId: typeof data.sid === 'string' ? data.sid : undefined };
  }

  async sendViaMeta(
    config: WhatsAppConfig,
    to: string,
    message: WhatsAppMessage,
  ): Promise<{ success: boolean; error?: string; messageId?: string }> {
    const url = `https://graph.facebook.com/v18.0/${config.phoneNumberId}/messages`;

    const body: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
    };

    if (message.templateName && config.accessToken) {
      body.type = 'template';
      body.template = {
        name: message.templateName,
        language: { code: 'en' },
        components: message.templateData
          ? [{ type: 'body', parameters: Object.entries(message.templateData).map(([_, value]) => ({ type: 'text', text: value })) }]
          : undefined,
      };
    } else {
      body.type = 'text';
      body.text = { body: message.body };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => 'Unknown error');
      return { success: false, error: text };
    }

    const data = (await res.json().catch(() => ({}))) as { messages?: Array<{ id?: string }> };
    return { success: true, messageId: data.messages?.[0]?.id };
  }

  /**
   * Wave 4C (D06): Persists an outbound WhatsApp message into the PostgreSQL transactional outbox
   * BEFORE provider dispatch so process crashes or transient Meta/Twilio 5xx errors automatically
   * replay with exponential backoff instead of losing customer notifications.
   */
  async enqueueDurableMessage(
    businessId: string,
    message: WhatsAppMessage,
    opts?: { readonly eventType?: string; readonly aggregateId?: string; readonly maxAttempts?: number },
  ): Promise<{ success: boolean; queuedViaOutbox: boolean; error?: string; messageId?: string }> {
    const outboxClient = this.host.prisma.client as unknown as { idempotencyKey?: unknown };
    if (this.host.outbox && outboxClient?.idempotencyKey) {
      await this.host.outbox.enqueueSideEffect({
        id: `wa-${randomUUID()}`,
        businessId,
        aggregateType: WHATSAPP_OUTBOX_AGGREGATE_TYPE,
        aggregateId: opts?.aggregateId ?? message.to,
        eventType: opts?.eventType ?? 'whatsapp.message',
        maxAttempts: opts?.maxAttempts ?? 3,
        payload: { message },
      });
      const relay = await this.host.outbox.relayDue(1);
      if (relay.delivered >= 1) {
        return { success: true, queuedViaOutbox: true };
      }
      return {
        success: relay.deadLettered === 0,
        queuedViaOutbox: true,
        error: relay.deadLettered > 0 ? 'WhatsApp delivery dead-lettered' : undefined,
      };
    }
    const direct = await this.host.sendMessage(businessId, message);
    return { ...direct, queuedViaOutbox: false };
  }

  async sendBookingConfirmation(
    businessId: string,
    contactPhone: string,
    contactName: string,
    serviceName: string,
    date: string,
    time: string,
    bookingUrl?: string,
  ): Promise<{ success: boolean; error?: string }> {
    const body = bookingUrl
      ? `Hi ${contactName}, your booking for *${serviceName}* on ${date} at ${time} is confirmed. View details: ${bookingUrl}`
      : `Hi ${contactName}, your booking for *${serviceName}* on ${date} at ${time} is confirmed. We look forward to seeing you!`;

    return this.host.enqueueDurableMessage(businessId, { to: contactPhone, body }, { eventType: 'booking.confirmed' });
  }

  async sendBookingReminder(
    businessId: string,
    contactPhone: string,
    contactName: string,
    serviceName: string,
    date: string,
    time: string,
  ): Promise<{ success: boolean; error?: string }> {
    const body = `Hi ${contactName}, reminder: you have an appointment for *${serviceName}* tomorrow at ${time}. See you then!`;
    return this.host.enqueueDurableMessage(businessId, { to: contactPhone, body }, { eventType: 'booking.reminder' });
  }

  async sendInvoiceReminder(
    businessId: string,
    contactPhone: string,
    contactName: string,
    invoiceNumber: string,
    amount: number,
    currency: string,
    payUrl?: string,
  ): Promise<{ success: boolean; error?: string }> {
    const body = payUrl
      ? `Hi ${contactName}, this is a friendly reminder that invoice *${invoiceNumber}* for ${currency} ${amount} is due. Pay here: ${payUrl}`
      : `Hi ${contactName}, this is a friendly reminder that invoice *${invoiceNumber}* for ${currency} ${amount} is due. Please settle at your earliest convenience.`;

    return this.host.enqueueDurableMessage(
      businessId,
      { to: contactPhone, body },
      { eventType: 'invoice.reminder', aggregateId: invoiceNumber },
    );
  }
}
