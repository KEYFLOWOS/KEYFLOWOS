import { Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaService } from '../../../core/prisma/prisma.service';
import type { ModuleLevelActor } from '../../../core/auth/member-module-level';
import { channelRecipients } from '../../../core/communications/channel-audience';
import { DEFAULT_TIMEZONE, withDecryptedConnection, resolveScheduledAtUtc, type ResendDeliveryRuntime } from '../delivery-queue.service';

export interface DeliveryQueueSchedulingHost {
  readonly prisma: PrismaService;
  recordEvent(deliveryId: string, eventType: string, statusBefore: string, statusAfter: string, attemptNumber?: number, errorCode?: string, errorMessage?: string, resultData?: Record<string, unknown>, attemptId?: string): Promise<any>;
  tick(): Promise<any>;
  readonly logger: Logger;
  readonly events: EventEmitter2;
  updateContentStatus(contentId: string): Promise<any>;
  isResendManualRetrySafe(delivery: ResendDeliveryRuntime): Promise<boolean>;
}

export class DeliveryQueueSchedulingDelegate {
  constructor(private readonly host: DeliveryQueueSchedulingHost) {}

  /**
   * SWEEP-P0-FOLLOWUP (WH3-1): `sender` is the member who sends (the route's caller, KEY's member), or null for a send
   * no member started (the cron digest). An audience send queues only the contacts every receiver may open: the
   * sender and each messaging connection's binder (channelRecipients, modules/communications/channel-audience.ts).
   */
  async publishNow(businessId: string, contentId: string, destinationIds: string[], sender: ModuleLevelActor | null = null) {
    const content = await this.host.prisma.client.outboundContent.findFirst({
      where: { id: contentId, businessId, deletedAt: null },
      include: { variants: true },
    });
    if (!content) throw new NotFoundException('Content not found');

    if (destinationIds.length === 0) throw new BadRequestException('At least one destination is required');

    const destinations = await this.host.prisma.client.channelDestination.findMany({
      where: { id: { in: destinationIds }, businessId, isActive: true },
      include: { connection: { select: { provider: true, healthState: true, accountEmail: true, providerMeta: true } } },
    });

    if (destinations.length === 0) throw new BadRequestException('No valid active destinations found');

    const contentMeta = content.contentMeta as Record<string, unknown> | null;
    const segmentTags = (contentMeta?.segmentTags as string[] | undefined) ?? [];
    const hasMessagingDest = destinations.some(
      d => d.connection.provider === 'EMAIL' || d.connection.provider === 'GOOGLE' || d.connection.provider === 'WHATSAPP',
    );
    const isAudienceSend = hasMessagingDest && (content.contentType === 'campaign_email' || content.contentType === 'whatsapp_message' || segmentTags.length > 0);

    if (content.contentType === 'campaign_email') {
      await this.validateEmailCampaignPreSend(content, destinations);
    }

    const deliveryData: Array<{
      contentId: string; variantId: string | null; destinationId: string;
      businessId: string; status: string; scheduledAt: Date;
      contactId: string | null; recipientEmail: string | null; recipientPhone: string | null;
    }> = [];

    const recipients = isAudienceSend ? await this.expandRecipientsForDelivery(businessId, segmentTags) : [];
    if (isAudienceSend && recipients.length === 0) {
      throw new BadRequestException('No eligible recipients found. Check your audience segments and ensure contacts are not suppressed.');
    }
    // SWEEP-P0-FOLLOWUP (WH3-1): only the contacts every receiver may open (the sender and each sending account's binder).
    const reachable = await channelRecipients(this.host.prisma, businessId, destinations.map((d) => d.connection), sender, recipients.map((r) => r.id));

    if (isAudienceSend) {
      for (const dest of destinations) {
        const variant = content.variants.find(v => v.platform === dest.platform) || content.variants.find(v => v.platform === 'DEFAULT');
        const isWhatsApp = dest.connection.provider === 'WHATSAPP';
        const isEmail = dest.connection.provider === 'EMAIL' || dest.connection.provider === 'GOOGLE';

        if (isEmail || isWhatsApp) {
          for (const r of recipients) {
            if (!reachable.has(r.id)) continue;
            if (isEmail && !r.email) continue;
            if (isWhatsApp && !r.phone) continue;
            deliveryData.push({
              contentId, variantId: variant?.id ?? null, destinationId: dest.id,
              businessId, status: 'Queued', scheduledAt: new Date(),
              contactId: r.id, recipientEmail: isEmail ? r.email : null, recipientPhone: isWhatsApp ? r.phone : null,
            });
          }
        } else {
          deliveryData.push({
            contentId, variantId: variant?.id ?? null, destinationId: dest.id,
            businessId, status: 'Queued', scheduledAt: new Date(),
            contactId: null, recipientEmail: null, recipientPhone: null,
          });
        }
      }
    } else {
      for (const dest of destinations) {
        const variant = content.variants.find(v => v.platform === dest.platform) || content.variants.find(v => v.platform === 'DEFAULT');
        deliveryData.push({
          contentId, variantId: variant?.id ?? null, destinationId: dest.id,
          businessId, status: 'Queued', scheduledAt: new Date(),
          contactId: null, recipientEmail: null, recipientPhone: null,
        });
      }
    }

    if (deliveryData.length === 0) throw new BadRequestException('No eligible recipients found for this audience');

    const deliveries = await this.host.prisma.client.outboundDelivery.createManyAndReturn({ data: deliveryData });

    await this.host.prisma.client.outboundContent.update({
      where: { id: contentId },
      data: { status: 'Queued' },
    });

    for (const delivery of deliveries) {
      await this.host.recordEvent(delivery.id, 'attempt', 'Queued', 'Queued', 0);
    }

    if (content.contentType === 'campaign_email') {
      await this.ensureCampaignAndContacts(businessId, contentId, content, deliveryData);
    }

    setTimeout(() => this.host.tick(), 500);

    return { queued: deliveries.length, deliveryIds: deliveries.map(d => d.id) };
  }

  async expandRecipientsForDelivery(businessId: string, segmentTags: string[]): Promise<Array<{ id: string; email: string | null; phone: string | null }>> {
    const where: Record<string, unknown> = {
      businessId, deletedAt: null,
      doNotContact: { not: true },
      marketingOptIn: { not: false },
    };
    if (segmentTags.length > 0) {
      where.tags = { hasSome: segmentTags };
    }

    const contacts = await this.host.prisma.client.contact.findMany({
      where,
      select: { id: true, email: true, phone: true },
      take: 10000,
    });

    return contacts.map(c => ({ id: c.id, email: c.email, phone: c.phone }));
  }

  async validateEmailCampaignPreSend(
    content: { subject?: string | null; body?: string | null; contentMeta?: unknown },
    destinations: Array<{ id: string; connection: { provider: string; healthState?: string; accountEmail?: string | null } }>,
  ) {
    const errors: string[] = [];

    if (!content.subject || content.subject.trim().length === 0) {
      errors.push('Email subject is required');
    }

    if (!content.body || content.body.trim().length === 0) {
      errors.push('Email body is required');
    }

    const emailDestinations = destinations.filter(
      d => d.connection.provider === 'EMAIL' || d.connection.provider === 'GOOGLE',
    );
    if (emailDestinations.length === 0) {
      errors.push('At least one email-capable destination is required for email campaigns');
    }

    const unhealthySenders = emailDestinations.filter(d => d.connection.healthState && d.connection.healthState !== 'Connected');
    if (unhealthySenders.length > 0) {
      errors.push(`Sender connection is unhealthy (${unhealthySenders[0].connection.healthState}). Please reconnect in Studio.`);
    }

    const sendersWithoutEmail = emailDestinations.filter(d => !d.connection.accountEmail);
    if (sendersWithoutEmail.length > 0 && emailDestinations.length === sendersWithoutEmail.length) {
      errors.push('No sender email configured. Set up your sender identity in Content Studio.');
    }

    if (errors.length > 0) {
      throw new BadRequestException(`Email campaign validation failed: ${errors.join('; ')}`);
    }
  }

  async ensureCampaignAndContacts(
    businessId: string,
    contentId: string,
    content: { subject?: string | null; body?: string | null; contentMeta?: unknown },
    deliveryData: Array<{ contactId: string | null; recipientEmail: string | null }>,
  ) {
    try {
      const existingMeta = content.contentMeta as Record<string, unknown> | null;
      let campaignId = existingMeta?.campaignId as string | undefined;

      if (!campaignId) {
        const segmentTags = (existingMeta?.segmentTags as string[] | undefined) ?? [];
        const campaign = await this.host.prisma.client.emailCampaign.create({
          data: {
            businessId,
            name: content.subject || 'Email Campaign',
            subject: content.subject || '',
            body: content.body || '',
            status: 'SENDING',
            totalRecipients: deliveryData.filter(d => d.recipientEmail).length,
            segmentFilter: segmentTags.length > 0 ? { tags: segmentTags } : undefined,
          },
        });
        campaignId = campaign.id;

        await this.host.prisma.client.outboundContent.update({
          where: { id: contentId },
          data: { contentMeta: { ...(existingMeta ?? {}), campaignId } },
        });
      }

      const campaignContactData = deliveryData
        .filter(d => d.contactId && d.recipientEmail)
        .map(d => ({
          campaignId: campaignId as string,
          contactId: d.contactId as string,
          email: d.recipientEmail as string,
          businessId,
          status: 'PENDING',
        }));

      if (campaignContactData.length > 0) {
        await this.host.prisma.client.emailCampaignContact.createMany({
          data: campaignContactData,
          skipDuplicates: true,
        });
      }
    } catch (err: any) {
      this.host.logger.warn(`Failed to create campaign tracking: ${(err as Error).message}`);
    }
  }

  async trackOpen(deliveryId: string) {
    const delivery = await this.host.prisma.client.outboundDelivery.findUnique({
      where: { id: deliveryId },
      select: { contentId: true, contactId: true, businessId: true },
    });
    if (!delivery || !delivery.contactId) return;
    await this.updateCampaignContactStatus(delivery.contentId, delivery.contactId, 'OPENED');
    this.host.events.emit('delivery.opened', { deliveryId, contentId: delivery.contentId, businessId: delivery.businessId });
  }

  async trackClick(deliveryId: string) {
    const delivery = await this.host.prisma.client.outboundDelivery.findUnique({
      where: { id: deliveryId },
      select: { contentId: true, contactId: true, businessId: true },
    });
    if (!delivery || !delivery.contactId) return;
    await this.updateCampaignContactStatus(delivery.contentId, delivery.contactId, 'CLICKED');
    this.host.events.emit('delivery.clicked', { deliveryId, contentId: delivery.contentId, businessId: delivery.businessId });
  }

  async updateCampaignContactStatus(contentId: string, contactId: string, status: string) {
    try {
      const contentMeta = (await this.host.prisma.client.outboundContent.findUnique({
        where: { id: contentId },
        select: { contentMeta: true },
      }))?.contentMeta as Record<string, unknown> | null;

      const campaignId = contentMeta?.campaignId as string | undefined;
      if (!campaignId) return;

      const updateData: Record<string, unknown> = { status };
      if (status === 'SENT') updateData.sentAt = new Date();
      if (status === 'OPENED') updateData.openedAt = new Date();
      if (status === 'CLICKED') updateData.clickedAt = new Date();
      if (status === 'BOUNCED') updateData.bouncedAt = new Date();

      await this.host.prisma.client.emailCampaignContact.updateMany({
        where: { campaignId, contactId },
        data: updateData,
      });
    } catch (err: any) {
      this.host.logger.warn(`Failed to update campaign contact status: ${(err as Error).message}`);
    }
  }

  // SWEEP-P0-FOLLOWUP (WH3-1): as publishNow, for a send at a later time.
  async schedule(businessId: string, contentId: string, destinationIds: string[], scheduledAt: string, timezone?: string, sender: ModuleLevelActor | null = null) {
    const content = await this.host.prisma.client.outboundContent.findFirst({
      where: { id: contentId, businessId, deletedAt: null },
      include: { variants: true },
    });
    if (!content) throw new NotFoundException('Content not found');

    const tz = timezone || content.timezone || DEFAULT_TIMEZONE;
    const scheduleDate = resolveScheduledAtUtc(scheduledAt, tz);
    if (scheduleDate <= new Date()) throw new BadRequestException('Scheduled date must be in the future');

    const destinations = await this.host.prisma.client.channelDestination.findMany({
      where: { id: { in: destinationIds }, businessId, isActive: true },
      include: { connection: { select: { provider: true, healthState: true, accountEmail: true, providerMeta: true } } },
    });
    if (destinations.length === 0) throw new BadRequestException('No valid active destinations found');

    const contentMeta = content.contentMeta as Record<string, unknown> | null;
    const segmentTags = (contentMeta?.segmentTags as string[] | undefined) ?? [];
    const hasMessagingDest = destinations.some(
      d => d.connection.provider === 'EMAIL' || d.connection.provider === 'GOOGLE' || d.connection.provider === 'WHATSAPP',
    );
    const isAudienceSend = hasMessagingDest && (content.contentType === 'campaign_email' || content.contentType === 'whatsapp_message' || segmentTags.length > 0);

    if (content.contentType === 'campaign_email') {
      await this.validateEmailCampaignPreSend(content, destinations);
    }

    const deliveryData: Array<{
      contentId: string; variantId: string | null; destinationId: string;
      businessId: string; status: string; scheduledAt: Date;
      contactId: string | null; recipientEmail: string | null; recipientPhone: string | null;
    }> = [];

    const recipients = isAudienceSend ? await this.expandRecipientsForDelivery(businessId, segmentTags) : [];
    if (isAudienceSend && recipients.length === 0) {
      throw new BadRequestException('No eligible recipients found. Check your audience segments and ensure contacts are not suppressed.');
    }
    // SWEEP-P0-FOLLOWUP (WH3-1): only the contacts every receiver may open (the sender and each sending account's binder).
    const reachable = await channelRecipients(this.host.prisma, businessId, destinations.map((d) => d.connection), sender, recipients.map((r) => r.id));

    if (isAudienceSend) {
      for (const dest of destinations) {
        const variant = content.variants.find(v => v.platform === dest.platform) || content.variants.find(v => v.platform === 'DEFAULT');
        const isWhatsApp = dest.connection.provider === 'WHATSAPP';
        const isEmail = dest.connection.provider === 'EMAIL' || dest.connection.provider === 'GOOGLE';

        if (isEmail || isWhatsApp) {
          for (const r of recipients) {
            if (!reachable.has(r.id)) continue;
            if (isEmail && !r.email) continue;
            if (isWhatsApp && !r.phone) continue;
            deliveryData.push({
              contentId, variantId: variant?.id ?? null, destinationId: dest.id,
              businessId, status: 'Scheduled', scheduledAt: scheduleDate,
              contactId: r.id, recipientEmail: isEmail ? r.email : null, recipientPhone: isWhatsApp ? r.phone : null,
            });
          }
        } else {
          deliveryData.push({
            contentId, variantId: variant?.id ?? null, destinationId: dest.id,
            businessId, status: 'Scheduled', scheduledAt: scheduleDate,
            contactId: null, recipientEmail: null, recipientPhone: null,
          });
        }
      }
    } else {
      for (const dest of destinations) {
        const variant = content.variants.find(v => v.platform === dest.platform) || content.variants.find(v => v.platform === 'DEFAULT');
        deliveryData.push({
          contentId, variantId: variant?.id ?? null, destinationId: dest.id,
          businessId, status: 'Scheduled', scheduledAt: scheduleDate,
          contactId: null, recipientEmail: null, recipientPhone: null,
        });
      }
    }

    if (deliveryData.length === 0) throw new BadRequestException('No eligible recipients found for this audience');

    const deliveries = await this.host.prisma.client.outboundDelivery.createManyAndReturn({ data: deliveryData });

    await this.host.prisma.client.outboundContent.update({
      where: { id: contentId },
      data: { status: 'Scheduled', scheduledAt: scheduleDate, timezone: tz },
    });

    if (content.contentType === 'campaign_email') {
      await this.ensureCampaignAndContacts(businessId, contentId, content, deliveryData);
    }

    return { scheduled: deliveries.length, scheduledAt: scheduleDate.toISOString(), timezone: tz, deliveryIds: deliveries.map(d => d.id) };
  }

  async reschedule(businessId: string, deliveryId: string, newScheduledAt: string, timezone?: string) {
    const delivery = await this.host.prisma.client.outboundDelivery.findFirst({
      where: { id: deliveryId, businessId, status: { in: ['Scheduled', 'Queued'] } },
      include: { content: { select: { timezone: true } } },
    });
    if (!delivery) throw new NotFoundException('Pending delivery not found');

    const contentRecord = delivery.content as { timezone?: string } | null;
    const tz = timezone || contentRecord?.timezone || DEFAULT_TIMEZONE;
    const newDate = resolveScheduledAtUtc(newScheduledAt, tz);
    if (newDate <= new Date()) throw new BadRequestException('New scheduled date must be in the future');

    const updated = await this.host.prisma.client.outboundDelivery.update({
      where: { id: deliveryId },
      data: { scheduledAt: newDate, status: 'Scheduled' },
    });

    await this.host.recordEvent(deliveryId, 'rescheduled', delivery.status, 'Scheduled', undefined, undefined, `Rescheduled to ${newDate.toISOString()} (${tz})`);

    return updated;
  }

  async cancel(businessId: string, deliveryId: string) {
    const delivery = await this.host.prisma.client.outboundDelivery.findFirst({
      where: { id: deliveryId, businessId, status: { in: ['Scheduled', 'Queued', 'RetryPending'] } },
    });
    if (!delivery) throw new NotFoundException('Cancellable delivery not found');

    const updated = await this.host.prisma.client.outboundDelivery.update({
      where: { id: deliveryId },
      data: { status: 'Cancelled' },
    });

    await this.host.recordEvent(deliveryId, 'cancelled', delivery.status, 'Cancelled');

    await this.host.updateContentStatus(delivery.contentId);

    return updated;
  }

  async retry(businessId: string, deliveryId: string) {
    const found = await this.host.prisma.client.outboundDelivery.findFirst({
      where: { id: deliveryId, businessId, status: 'Failed' },
      include: { destination: { include: { connection: true } } },
    });
    if (!found) throw new NotFoundException('Failed delivery not found');
    // V1-71: the retry decision reads the account's token (resolveEmailFor): the decrypted one, as the send does.
    const delivery = withDecryptedConnection(found);

    if (!(await this.host.isResendManualRetrySafe(delivery))) {
      throw new BadRequestException(
        'This Resend delivery is not proven safe to resend. Reconcile the provider outcome or create a new effect.',
      );
    }

    const updated = await this.host.prisma.client.outboundDelivery.update({
      where: { id: deliveryId },
      data: { status: 'Queued', scheduledAt: new Date(), errorCode: null, errorMessage: null, nextRetryAt: null },
    });

    await this.host.recordEvent(deliveryId, 'manual_retry', 'Failed', 'Queued');
    setTimeout(() => this.host.tick(), 500);
    return updated;
  }

  async getDeliverySummary(businessId: string, contentId: string) {
    const content = await this.host.prisma.client.outboundContent.findFirst({
      where: { id: contentId, businessId, deletedAt: null },
      select: { id: true, status: true, contentType: true, subject: true, scheduledAt: true, publishedAt: true, timezone: true },
    });
    if (!content) throw new NotFoundException('Content not found');

    const deliveries = await this.host.prisma.client.outboundDelivery.findMany({
      where: { contentId },
      include: { destination: true },
    });

    const totalDestinations = deliveries.length;
    const published = deliveries.filter(d => d.status === 'Published').length;
    const failed = deliveries.filter(d => d.status === 'Failed').length;
    const pending = deliveries.filter(d => ['Queued', 'Scheduled', 'Sending', 'RetryPending'].includes(d.status)).length;
    const cancelled = deliveries.filter(d => d.status === 'Cancelled').length;

    const lastAttempt = deliveries.reduce<Date | null>((max, d) => {
      const t = d.sentAt || d.updatedAt;
      return !max || t > max ? t : max;
    }, null);

    return {
      contentId: content.id,
      contentStatus: content.status,
      timezone: content.timezone,
      totalDestinations,
      published,
      failed,
      pending,
      cancelled,
      lastAttemptAt: lastAttempt?.toISOString() ?? null,
      deliveries: deliveries.map(d => ({
        id: d.id,
        destinationId: d.destinationId,
        platform: d.destination?.platform,
        displayName: d.destination?.displayName,
        status: d.status,
        sentAt: d.sentAt?.toISOString() ?? null,
        externalPostId: d.externalPostId,
        errorCode: d.errorCode,
        errorMessage: d.errorMessage,
        retryCount: d.retryCount,
      })),
    };
  }

  async listDeliveries(businessId: string, opts?: { status?: string; channel?: string; contentId?: string; contentType?: string; dateFrom?: string; dateTo?: string; limit?: number; offset?: number }) {
    const where: Record<string, unknown> = { businessId };
    if (opts?.status) where.status = opts.status;
    if (opts?.contentId) where.contentId = opts.contentId;
    if (opts?.contentType) where.content = { ...(where.content as Record<string, unknown> || {}), contentType: opts.contentType };
    if (opts?.dateFrom || opts?.dateTo) {
      const createdAtFilter: Record<string, Date> = {};
      if (opts?.dateFrom) createdAtFilter.gte = new Date(opts.dateFrom);
      if (opts?.dateTo) createdAtFilter.lte = new Date(opts.dateTo);
      where.createdAt = createdAtFilter;
    }

    const take = Math.min(opts?.limit || 50, 200);
    const skip = opts?.offset || 0;

    const includeRelations = {
      destination: { select: { platform: true, displayName: true, label: true } },
      content: { select: { id: true, subject: true, contentType: true, status: true } },
    };

    const fullWhere = opts?.channel
      ? { ...where, destination: { ...(where.destination as Record<string, unknown> || {}), platform: opts.channel.toUpperCase() } }
      : where;

    const deliveries = await this.host.prisma.client.outboundDelivery.findMany({
      where: fullWhere,
      include: includeRelations,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
      skip,
    });

    const total = await this.host.prisma.client.outboundDelivery.count({ where: fullWhere });

    return { deliveries, total, limit: take, offset: skip };
  }

  async getDeliveryEvents(businessId: string, deliveryId: string) {
    const delivery = await this.host.prisma.client.outboundDelivery.findFirst({
      where: { id: deliveryId, businessId },
      select: { id: true },
    });
    if (!delivery) throw new NotFoundException('Delivery not found');

    return this.host.prisma.client.deliveryEvent.findMany({
      where: { deliveryId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async retryAllFailed(businessId: string, contentId: string) {
    // V1-71: the retry decision reads each account's token (resolveEmailFor): the decrypted one, as the send does.
    const failed = (
      await this.host.prisma.client.outboundDelivery.findMany({
        where: { businessId, contentId, status: 'Failed' },
        include: { destination: { include: { connection: true } } },
      })
    ).map((delivery) => withDecryptedConnection(delivery));

    if (failed.length === 0) return { retried: 0, blocked: 0 };

    const safe: typeof failed = [];
    for (const delivery of failed) {
      if (await this.host.isResendManualRetrySafe(delivery)) safe.push(delivery);
    }

    if (safe.length > 0) {
      await this.host.prisma.client.outboundDelivery.updateMany({
        where: { id: { in: safe.map(f => f.id) }, status: 'Failed' },
        data: { status: 'Queued', scheduledAt: new Date(), errorCode: null, errorMessage: null, nextRetryAt: null },
      });
      for (const f of safe) {
        await this.host.recordEvent(f.id, 'manual_retry', 'Failed', 'Queued');
      }
      setTimeout(() => this.host.tick(), 500);
    }

    return { retried: safe.length, blocked: failed.length - safe.length };
  }
}
