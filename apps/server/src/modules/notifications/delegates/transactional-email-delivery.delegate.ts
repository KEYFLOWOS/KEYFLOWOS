import { Logger } from '@nestjs/common';
import { PrismaService } from '../../../core/prisma/prisma.service';
import { GmailPort } from '../../../core/ports/commerce-structure-ports';
import { appUrl } from '../../../core/config/runtime-urls';
import { TemplateContext, bookingConfirmedTemplate, bookingReminderTemplate, bookingRescheduledTemplate, bookingCancelledTemplate, bookingCreatedTemplate, bookingCompletedTemplate, bookingNoShowTemplate, invoiceSentTemplate, invoiceOverdueTemplate, invoiceDueSoonTemplate, paymentReceiptTemplate, paymentFailedTemplate, orderConfirmedTemplate, orderShippedTemplate, orderDeliveredTemplate, orderRefundedTemplate, orderCancelledTemplate, sellerNewOrderTemplate, sellerLowStockTemplate, documentGeneratedTemplate, reviewRequestTemplate, preorderDelayNoticeTemplate, reorderPromptTemplate, quoteViewedOwnerTemplate, quoteAcceptedOwnerTemplate, quoteRejectedOwnerTemplate, quoteAcceptedCustomerTemplate, quoteRejectedCustomerTemplate, quoteSentTemplate } from '../email-templates';
import { DEFAULT_PREFERENCES, recipientForLog, redactForLog, type NotificationType, type NotificationPreferences, type TransactionalSendParams, type TransactionalSendResult, type BusinessContext } from '../transactional-email.service';

export interface TransactionalEmailDeliveryHost {
  readonly prisma: PrismaService;
  readonly logger: Logger;
  readonly gmail: GmailPort;
  logNotification(params: {
    businessId: string;
    contactId?: string;
    type: NotificationType;
    recipientEmail: string;
    recipientName?: string;
    subject: string;
    status: 'SENT' | 'FAILED' | 'QUEUED';
    messageId?: string;
    error?: string;
    templateData?: Record<string, unknown>;
  }): Promise<unknown>;
  maybeAttachReferralInvite(businessId: string, recipientEmail: string, templateData: Record<string, unknown>, contactId?: string): Promise<boolean>;
}

export class TransactionalEmailDeliveryDelegate {
  constructor(private readonly host: TransactionalEmailDeliveryHost) {}

  async getBusinessContext(businessId: string): Promise<TemplateContext & { id: string; preferences: NotificationPreferences } | null> {
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        address: true,
        city: true,
        country: true,
        primaryColor: true,
        secondaryColor: true,
        notificationPreferences: true,
        gmailRefreshToken: true,
      },
    });
    if (!business) return null;

    const prefs = (business.notificationPreferences as NotificationPreferences) ?? {};
    const mergedPrefs = { ...DEFAULT_PREFERENCES, ...prefs };

    const addressParts = [business.address, business.city, business.country].filter(Boolean);

    return {
      id: business.id,
      businessName: business.name,
      businessEmail: business.email ?? undefined,
      businessPhone: business.phone ?? undefined,
      businessAddress: addressParts.length > 0 ? addressParts.join(', ') : undefined,
      primaryColor: business.primaryColor ?? undefined,
      secondaryColor: business.secondaryColor ?? undefined,
      customerName: '',
      preferences: mergedPrefs,
    };
  }

  /**
   * Inject a `referUrl` deep-link into the template data for the first
   * booking-confirmed / order-confirmed email a customer receives from a
   * given business. Returns true when the CTA was attached so the caller
   * can persist an idempotency marker after the send succeeds.
   *
   * Idempotency is enforced by looking for a previous `referral_invite`
   * row in `customer_notification_logs` keyed by businessId + recipient
   * email (lowercased) — any subsequent purchases will skip the CTA.
   */
  async maybeAttachReferralInvite(
    businessId: string,
    recipientEmail: string,
    templateData: Record<string, unknown>,
    contactId?: string,
  ): Promise<boolean> {
    if (!recipientEmail) return false;
    if (templateData.referUrl) return false;

    const normalizedEmail = recipientEmail.toLowerCase();
    const markerKey = `referral-invite-${businessId}-${normalizedEmail}`;

    try {
      const existingMarker = await this.host.prisma.client.customerNotificationLog.findFirst({
        where: { businessId, messageId: markerKey },
        select: { id: true },
      });
      if (existingMarker) return false;

      const existingByType = await this.host.prisma.client.customerNotificationLog.findFirst({
        where: {
          businessId,
          type: 'referral_invite',
          recipientEmail: { equals: recipientEmail, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (existingByType) return false;

      const business = await this.host.prisma.client.business.findUnique({
        where: { id: businessId },
        select: { slug: true },
      });
      const slug = business?.slug?.trim();
      if (!slug) return false;

      const base = appUrl();
      if (!base) return false;

      const url = `${base}/me/refer?slug=${encodeURIComponent(slug)}&email=${encodeURIComponent(normalizedEmail)}`;
      templateData.referUrl = url;
      return true;
    } catch (err: unknown) {
      // SEC-C2-1: the contact by id; a lookup error that quotes the marker key is redacted.
      this.host.logger.warn(
        `Referral CTA injection skipped for ${recipientForLog(contactId)} in business ${businessId}: ${redactForLog(String((err as Error)?.message ?? err))}`,
      );
      return false;
    }
  }

  /** The send itself, once it may go (business found, type enabled, contact may be contacted, not a duplicate). */
  async deliver(params: TransactionalSendParams, ctx: BusinessContext): Promise<TransactionalSendResult> {
    const gmailStatus = await this.host.gmail.getGmailStatus(params.businessId);
    if (!gmailStatus.connected) {
      this.host.logger.debug(`Gmail not connected for business ${params.businessId}, queuing notification`);
      await this.host.logNotification({
        businessId: params.businessId,
        contactId: params.contactId,
        type: params.type,
        recipientEmail: params.recipientEmail,
        recipientName: params.recipientName,
        subject: `Queued: ${params.type}`,
        status: 'QUEUED',
        messageId: params.dedupeKey,
        templateData: params.templateData as Record<string, unknown>,
      });
      return { status: 'QUEUED' };
    }

    const baseCtx: TemplateContext = {
      ...ctx,
      customerName: params.recipientName,
    };
    const data = params.templateData;

    let referralAttached = false;
    if (params.type === 'booking_confirmed' || params.type === 'order_confirmed') {
      referralAttached = await this.host.maybeAttachReferralInvite(
        params.businessId,
        params.recipientEmail,
        data,
        params.contactId,
      );
    }

    const renderTemplate = <P>(fn: (arg: P) => { subject: string; html: string }, payload: Record<string, unknown>) =>
      fn(payload as unknown as P);
    let rendered: { subject: string; html: string };
    try {
      switch (params.type) {
        case 'booking_confirmed':
          rendered = renderTemplate(bookingConfirmedTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            startTime: data.startTime,
            endTime: data.endTime,
            staffName: data.staffName,
            bookingId: data.bookingId,
            location: data.location,
            locationPlaceId: data.locationPlaceId,
            locationLatLng: data.locationLatLng,
            referUrl: data.referUrl,
          });
          break;
        case 'booking_reminder':
          rendered = renderTemplate(bookingReminderTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            startTime: data.startTime,
            endTime: data.endTime,
            staffName: data.staffName,
            bookingId: data.bookingId,
            location: data.location,
            locationPlaceId: data.locationPlaceId,
            locationLatLng: data.locationLatLng,
          });
          break;
        case 'booking_rescheduled':
          rendered = renderTemplate(bookingRescheduledTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            newStartTime: data.newStartTime,
            newEndTime: data.newEndTime,
            previousStartTime: data.previousStartTime,
            staffName: data.staffName,
            location: data.location,
            locationPlaceId: data.locationPlaceId,
            locationLatLng: data.locationLatLng,
          });
          break;
        case 'booking_cancelled':
          rendered = renderTemplate(bookingCancelledTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            startTime: data.startTime,
          });
          break;
        case 'booking_created':
          rendered = renderTemplate(bookingCreatedTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            startTime: data.startTime,
            endTime: data.endTime,
            staffName: data.staffName,
            bookingId: data.bookingId,
            location: data.location,
            businessUrl: data.businessUrl,
          });
          break;
        case 'invoice_sent':
          rendered = renderTemplate(invoiceSentTemplate, {
            ...baseCtx,
            invoiceNumber: data.invoiceNumber,
            total: data.total,
            currency: data.currency,
            dueDate: data.dueDate,
            invoiceUrl: data.invoiceUrl,
            items: data.items,
          });
          break;
        case 'invoice_overdue':
          rendered = renderTemplate(invoiceOverdueTemplate, {
            ...baseCtx,
            invoiceNumber: data.invoiceNumber,
            total: data.total,
            currency: data.currency,
            dueDate: data.dueDate,
            invoiceUrl: data.invoiceUrl,
            daysOverdue: data.daysOverdue,
          });
          break;
        case 'payment_receipt':
          rendered = renderTemplate(paymentReceiptTemplate, {
            ...baseCtx,
            invoiceNumber: data.invoiceNumber,
            total: data.total,
            currency: data.currency,
            paidAt: data.paidAt,
            invoiceUrl: data.invoiceUrl,
          });
          break;
        case 'order_confirmed':
          rendered = renderTemplate(orderConfirmedTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            items: data.items,
            subtotal: data.subtotal,
            shippingFee: data.shippingFee,
            total: data.total,
            currency: data.currency,
            estimatedDelivery: data.estimatedDelivery,
            orderStatusUrl: data.orderStatusUrl,
            referUrl: data.referUrl,
          });
          break;
        case 'order_shipped':
          rendered = renderTemplate(orderShippedTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            carrier: data.carrier,
            trackingNumber: data.trackingNumber,
            trackingUrl: data.trackingUrl,
            estimatedDelivery: data.estimatedDelivery,
            orderStatusUrl: data.orderStatusUrl,
          });
          break;
        case 'order_delivered':
          rendered = renderTemplate(orderDeliveredTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            deliveredAt: data.deliveredAt,
            orderStatusUrl: data.orderStatusUrl,
          });
          break;
        case 'order_refunded':
          rendered = renderTemplate(orderRefundedTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            refundAmount: data.refundAmount,
            currency: data.currency,
            reason: data.reason,
            orderStatusUrl: data.orderStatusUrl,
          });
          break;
        case 'order_cancelled':
          rendered = renderTemplate(orderCancelledTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            reason: data.reason,
            orderStatusUrl: data.orderStatusUrl,
          });
          break;
        case 'seller_new_order':
          rendered = renderTemplate(sellerNewOrderTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            customerName: data.customerName,
            itemCount: data.itemCount,
            total: data.total,
            currency: data.currency,
          });
          break;
        case 'seller_low_stock':
          rendered = renderTemplate(sellerLowStockTemplate, {
            ...baseCtx,
            productName: data.productName,
            currentStock: data.currentStock,
            reorderLevel: data.reorderLevel,
          });
          break;
        case 'document_generated':
          rendered = renderTemplate(documentGeneratedTemplate, {
            ...baseCtx,
            documentTitle: data.documentTitle,
            documentTypeName: data.documentTypeName,
            categoryName: data.categoryName,
            riskTier: data.riskTier,
            documentId: data.documentId,
            version: data.version,
            sections: data.sections,
            documentUrl: data.documentUrl,
          });
          break;
        case 'review_request':
          rendered = renderTemplate(reviewRequestTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            productNames: data.productNames,
          });
          break;
        case 'preorder_delay_notice':
          rendered = renderTemplate(preorderDelayNoticeTemplate, {
            ...baseCtx,
            productName: data.productName,
            originalExpectedDate: data.originalExpectedDate,
            newExpectedDate: data.newExpectedDate,
            reason: data.reason,
          });
          break;
        case 'reorder_prompt':
          rendered = renderTemplate(reorderPromptTemplate, {
            ...baseCtx,
            orderNumber: data.orderNumber,
            productNames: data.productNames,
            daysSincePurchase: data.daysSincePurchase,
          });
          break;
        case 'quote_viewed_owner':
          rendered = renderTemplate(quoteViewedOwnerTemplate, {
            ...baseCtx,
            quoteNumber: data.quoteNumber,
            contactDisplayName: data.contactDisplayName,
            total: data.total,
            currency: data.currency,
            viewedAt: data.viewedAt,
            quoteUrl: data.quoteUrl,
          });
          break;
        case 'quote_accepted_owner':
          rendered = renderTemplate(quoteAcceptedOwnerTemplate, {
            ...baseCtx,
            quoteNumber: data.quoteNumber,
            contactDisplayName: data.contactDisplayName,
            total: data.total,
            currency: data.currency,
            acceptedAt: data.acceptedAt,
            quoteUrl: data.quoteUrl,
          });
          break;
        case 'quote_rejected_owner':
          rendered = renderTemplate(quoteRejectedOwnerTemplate, {
            ...baseCtx,
            quoteNumber: data.quoteNumber,
            contactDisplayName: data.contactDisplayName,
            total: data.total,
            currency: data.currency,
            rejectedAt: data.rejectedAt,
            reason: data.reason,
            quoteUrl: data.quoteUrl,
          });
          break;
        case 'quote_accepted_customer':
          rendered = renderTemplate(quoteAcceptedCustomerTemplate, {
            ...baseCtx,
            quoteNumber: data.quoteNumber,
            total: data.total,
            currency: data.currency,
            acceptedAt: data.acceptedAt,
            quoteUrl: data.quoteUrl,
          });
          break;
        case 'quote_rejected_customer':
          rendered = renderTemplate(quoteRejectedCustomerTemplate, {
            ...baseCtx,
            quoteNumber: data.quoteNumber,
            total: data.total,
            currency: data.currency,
            rejectedAt: data.rejectedAt,
            reason: data.reason,
            quoteUrl: data.quoteUrl,
          });
          break;
        case 'quote_sent':
          rendered = renderTemplate(quoteSentTemplate, {
            ...baseCtx,
            quoteNumber: data.quoteNumber,
            total: data.total,
            currency: data.currency,
            items: data.items,
            quoteUrl: data.quoteUrl,
            expiryDate: data.expiryDate,
          });
          break;
        case 'booking_completed':
          rendered = renderTemplate(bookingCompletedTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            startTime: data.startTime,
            staffName: data.staffName,
            bookingId: data.bookingId,
          });
          break;
        case 'booking_no_show':
          rendered = renderTemplate(bookingNoShowTemplate, {
            ...baseCtx,
            serviceName: data.serviceName,
            startTime: data.startTime,
            staffName: data.staffName,
            bookingId: data.bookingId,
            rescheduleUrl: data.rescheduleUrl,
          });
          break;
        case 'payment_failed':
          rendered = renderTemplate(paymentFailedTemplate, {
            ...baseCtx,
            invoiceNumber: data.invoiceNumber,
            total: data.total,
            currency: data.currency,
            retryUrl: data.retryUrl,
            errorMessage: data.errorMessage,
          });
          break;
        case 'invoice_due_soon':
          rendered = renderTemplate(invoiceDueSoonTemplate, {
            ...baseCtx,
            invoiceNumber: data.invoiceNumber,
            total: data.total,
            currency: data.currency,
            dueDate: data.dueDate,
            invoiceUrl: data.invoiceUrl,
          });
          break;
        default:
          this.host.logger.warn(`Unknown notification type: ${params.type}`);
          return { status: 'FAILED' };
      }
    } catch (err: unknown) {
      this.host.logger.error(
        `Template rendering failed for ${params.type} to ${recipientForLog(params.contactId)}: ${redactForLog(String((err as Error)?.message ?? err))}`,
      );
      await this.host.logNotification({
        businessId: params.businessId,
        contactId: params.contactId,
        type: params.type,
        recipientEmail: params.recipientEmail,
        recipientName: params.recipientName,
        subject: `Failed: ${params.type}`,
        status: 'FAILED',
        error: (err as Error).message,
      });
      return { status: 'FAILED' };
    }

    const MAX_RETRIES = 3;
    let lastError: Error | null = null;
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        const result = await this.host.gmail.sendEmail({
          businessId: params.businessId,
          to: params.recipientEmail,
          subject: rendered.subject,
          htmlBody: rendered.html,
        });

        await this.host.logNotification({
          businessId: params.businessId,
          contactId: params.contactId,
          type: params.type,
          recipientEmail: params.recipientEmail,
          recipientName: params.recipientName,
          subject: rendered.subject,
          status: 'SENT',
          messageId: params.dedupeKey ?? result.messageId,
        });

        if (referralAttached) {
          await this.host.logNotification({
            businessId: params.businessId,
            contactId: params.contactId,
            type: 'referral_invite' as NotificationType,
            recipientEmail: params.recipientEmail,
            recipientName: params.recipientName,
            subject: `Referral CTA included in ${params.type}`,
            status: 'SENT',
            messageId: `referral-invite-${params.businessId}-${params.recipientEmail.toLowerCase()}`,
            templateData: { sourceType: params.type, referUrl: data.referUrl },
          });
        }

        // SEC-C2-1: the contact by id, never the address (IA-044, CF-029).
        this.host.logger.log(`Sent ${params.type} to ${recipientForLog(params.contactId)} for business ${params.businessId}`);
        return { status: 'SENT', messageId: result.messageId };
      } catch (err: unknown) {
        lastError = err as Error;
        this.host.logger.warn(
          `Attempt ${attempt}/${MAX_RETRIES} failed for ${params.type} to ${recipientForLog(params.contactId)}: ${redactForLog(String(lastError?.message ?? err), rendered.subject)}`,
        );
        if (attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, attempt * 1000));
        }
      }
    }

    this.host.logger.error(
      `All ${MAX_RETRIES} attempts failed for ${params.type} to ${recipientForLog(params.contactId)}: ${redactForLog(String(lastError?.message ?? 'unknown error'), rendered.subject)}`,
    );
    await this.host.logNotification({
      businessId: params.businessId,
      contactId: params.contactId,
      type: params.type,
      recipientEmail: params.recipientEmail,
      recipientName: params.recipientName,
      subject: rendered.subject,
      status: 'FAILED',
      error: lastError?.message ?? 'Unknown error after retries',
    });
    return { status: 'FAILED' };
  }
}
