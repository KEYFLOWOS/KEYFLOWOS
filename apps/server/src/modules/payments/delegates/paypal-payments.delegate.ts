import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { securitySignals } from '../../../core/observability/security-signals';
import { normalizeCurrency } from '../../finance/posting.service';
import { fromCents, toCents } from '../../commerce/money';
import { paypalCurrencyRefusal, paypalTakesCurrency } from '../paypal-currency';
import { CheckoutPaymentIntent, Client, Environment, LogLevel, OrdersController } from '@paypal/paypal-server-sdk';
import { PLATFORM_PAYPAL_VERIFIER, ownPaypalSettings, PAYPAL_REFUND_EVENTS, paypalRefundedCaptureId, storefrontPaypalCredentials, MANUAL_REFUND_ID_PREFIX, VOID_INVOICE_NOTHING_TO_REFUND, PAYPAL_REFUND_PAIRED_PROVIDER, paypalPairedWith, type WebhookAck, type PaypalWebhookCredentials, type PaypalVerifier, type RefundOriginal, type ProviderRefund, type PaymentsHost } from './payments-helpers';

export type PaypalPaymentsHost = PaymentsHost;

export class PaypalPaymentsDelegate {
  constructor(private readonly host: PaypalPaymentsHost) {}

  getPaypalClient(clientId?: string, clientSecret?: string): { client: Client; ordersController: OrdersController } | null {
    const id = clientId || process.env.PAYPAL_CLIENT_ID;
    const secret = clientSecret || process.env.PAYPAL_CLIENT_SECRET;
    if (!id || !secret) return null;

    const isProduction = process.env.PAYPAL_ENVIRONMENT === 'production';
    const client = new Client({
      clientCredentialsAuthCredentials: {
        oAuthClientId: id,
        oAuthClientSecret: secret,
      },
      environment: isProduction ? Environment.Production : Environment.Sandbox,
      logging: {
        logLevel: LogLevel.Error,
        logRequest: { logBody: false },
        logResponse: { logBody: false },
      },
    });

    const ordersController = new OrdersController(client);
    return { client, ordersController };
  }

  // ---------------------------------------------------------------------------
  // PayPal webhook
  // ---------------------------------------------------------------------------

  async verifyPaypalSignature(
    headers: Record<string, string | undefined>,
    rawPayload: string,
    sandbox: boolean,
    creds?: PaypalWebhookCredentials,
  ): Promise<boolean> {
    // W11-STORE-OWN-PAYMENT-KEYS (D-138): a storefront order's webhook is verified with the store's own pair and
    // webhook id only; none of the three falls back to the platform env (an invoice's still does, unchanged).
    const storeOnly = Boolean(creds?.storefrontBusinessId);
    const webhookId = storeOnly ? creds?.webhookId : creds?.webhookId || process.env.PAYPAL_WEBHOOK_ID;
    if (!webhookId) {
      this.host.logger.error(
        storeOnly
          ? `Store ${creds?.storefrontBusinessId} has no PayPal webhook id of its own; cannot verify its PayPal webhook (D-138)`
          : 'PAYPAL_WEBHOOK_ID is not configured; cannot verify PayPal webhooks',
      );
      return false;
    }
    const clientId = storeOnly ? creds?.clientId : creds?.clientId || process.env.PAYPAL_CLIENT_ID;
    const clientSecret = storeOnly ? creds?.clientSecret : creds?.clientSecret || process.env.PAYPAL_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      this.host.logger.error(
        storeOnly
          ? `Store ${creds?.storefrontBusinessId} has no complete PayPal pair of its own; cannot verify its PayPal webhook (D-138)`
          : 'PayPal client credentials not configured; cannot verify PayPal webhooks',
      );
      return false;
    }
    const required = [
      'paypal-transmission-id',
      'paypal-transmission-time',
      'paypal-transmission-sig',
      'paypal-cert-url',
      'paypal-auth-algo',
    ] as const;
    for (const h of required) {
      if (!headers[h]) {
        this.host.logger.warn(`PayPal webhook missing required header: ${h}`);
        return false;
      }
    }
    const base = sandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';
    let token: string;
    try {
      const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=client_credentials',
      });
      if (!tokenRes.ok) {
        this.host.logger.warn(`PayPal token fetch for webhook verify failed: ${tokenRes.status}`);
        return false;
      }
      const data = (await tokenRes.json()) as { access_token?: string };
      if (!data.access_token) return false;
      token = data.access_token;
    } catch (e) {
      this.host.logger.warn(`PayPal token fetch error: ${e instanceof Error ? e.message : e}`);
      return false;
    }

    let webhookEvent: unknown;
    try {
      webhookEvent = JSON.parse(rawPayload);
    } catch (__nfErr) { logNonFatalError('payments.service', __nfErr);
      return false;
    }

    try {
      const verifyRes = await fetch(`${base}/v1/notifications/verify-webhook-signature`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          auth_algo: headers['paypal-auth-algo'],
          cert_url: headers['paypal-cert-url'],
          transmission_id: headers['paypal-transmission-id'],
          transmission_sig: headers['paypal-transmission-sig'],
          transmission_time: headers['paypal-transmission-time'],
          webhook_id: webhookId,
          webhook_event: webhookEvent,
        }),
      });
      if (!verifyRes.ok) {
        const body = await verifyRes.text().catch(() => '');
        this.host.logger.warn(`PayPal verify-webhook-signature returned ${verifyRes.status}${body ? `: ${body.slice(0, 160)}` : ''}`);
        return false;
      }
      const result = (await verifyRes.json()) as { verification_status?: string };
      return result.verification_status === 'SUCCESS';
    } catch (e) {
      this.host.logger.warn(`PayPal verify-webhook-signature error: ${e instanceof Error ? e.message : e}`);
      return false;
    }
  }

  async handlePaypalWebhook(
    rawPayload: string,
    headers: Record<string, string | undefined>,
  ): Promise<{ ok: true; received?: boolean; processed?: string }> {
    if (!rawPayload) throw new BadRequestException('Missing PayPal webhook payload');

    let event: { id?: string; event_type?: string; resource?: any };
    try {
      event = JSON.parse(rawPayload);
    } catch (__nfErr) { logNonFatalError('payments.service', __nfErr);
      throw new BadRequestException('Invalid PayPal webhook payload');
    }

    const sandbox = process.env.PAYPAL_ENVIRONMENT !== 'production';

    // Resolve per-business PayPal credentials before verifying signature, so
    // multi-tenant deployments where each business has its own PayPal app
    // (with its own webhook id) work correctly. We try to identify the
    // business via custom_id/invoice_id/related order; if none match, fall
    // back to env-level credentials.
    // W11-STORE-OWN-PAYMENT-KEYS (D-138): a storefront order resolves to its
    // store's own PayPal app only (never the env), and only a store's own app
    // settles that store's orders (maybeCompleteStorefrontOrder).
    // Review repair (SEC-W11OPK-1): the app is chosen from the first purchase
    // unit, but every captured unit is settled, so each one is settled only for
    // what that app may settle (an invoice: paypalAppOfInvoice).
    // PR210-PAYPAL-STORE-REFUND: a refund or reversal names only the capture it returns; a store's capture resolves
    // to that store's own app (resolvePaypalBusinessCreds), so its refund is never checked with the platform's.
    const businessCreds = await this.host.resolvePaypalBusinessCreds(event.resource || {}, event.event_type);
    const verified = await this.host.verifyPaypalSignature(headers, rawPayload, sandbox, businessCreds ?? undefined);
    if (!verified) {
      securitySignals.record('webhook_signature_failed', 'paypal');
      throw new BadRequestException('Invalid PayPal webhook signature');
    }
    const verifier: PaypalVerifier = {
      businessId: businessCreds?.businessId ?? null,
      store: Boolean(businessCreds?.storefrontBusinessId),
    };

    const fresh = await this.host.invoiceWorkflow.assertNewProviderEvent(
      'paypal',
      event.id,
      event.event_type,
      undefined,
    );
    if (!fresh) {
      return { ok: true, received: true };
    }

    const eventType = event.event_type || '';
    const resource = event.resource || {};

    // A dispatch that throws gives the claim back (V1-15c): PayPal's redelivery is processed, not acked.
    return this.host.underProviderEventClaim<WebhookAck>('paypal', event.id, async () => {
      switch (eventType) {
        case 'PAYMENT.CAPTURE.COMPLETED':
          await this.host.processPaypalCaptureCompleted(resource, event.id, verifier);
          return { ok: true, received: true, processed: eventType };
        case 'CHECKOUT.ORDER.COMPLETED':
          // For ORDER.COMPLETED, resource.id is the *order* id, not the
          // capture id. Captures live under purchase_units[].payments.captures.
          // Persist a Payment row per capture so refund linkage (which keys on
          // capture id) keeps working, and idempotency stays intact even if
          // PAYMENT.CAPTURE.COMPLETED also arrives for the same capture.
          await this.host.processPaypalOrderCompleted(resource, event.id, verifier);
          return { ok: true, received: true, processed: eventType };
        case 'PAYMENT.CAPTURE.REFUNDED':
        case 'PAYMENT.CAPTURE.REVERSED':
          await this.host.processPaypalRefund(resource, event.id, verifier);
          return { ok: true, received: true, processed: eventType };
        default:
          return { ok: true, received: true };
      }
    });
  }

  /**
   * Look up the business behind a PayPal webhook resource (via the linked
   * invoice) and return its PayPal app credentials, falling back to env.
   * Returns null when no business can be resolved — the caller will then use
   * env-level credentials only.
   *
   * PR210-PAYPAL-STORE-REFUND (Codex review P1 on PR #210; D-138): a refund or
   * reversal (PAYMENT.CAPTURE.REFUNDED / .REVERSED) names the capture it
   * returns only through related_ids.capture_id or its 'up' link, which none
   * of the readings below follow, so a store's own refund was checked with the
   * platform's app and webhook id: refused 400 (PayPal kept redelivering it)
   * and never recorded. The capture is followed first, to what the storefront
   * settlement recorded for it (paypalStorefrontSettlementOf): a store's
   * capture is verified with that store's own complete set only, whatever
   * else the resource names, never the platform's and never mixed (a store
   * missing a value refuses, as for a capture). Review SEC-PR210-2 /
   * COR-PR210-3: a store holding no PayPal setting of its own at all took no
   * capture into a PayPal account of its own (before D-138 the platform's app
   * settled its orders; since, it is offered no PayPal), so its capture's
   * refund is verified with the platform's app, as at the base. Any other
   * capture (an invoice's) keeps the path below, unchanged. A failed read throws: the
   * delivery is answered 500 and PayPal redelivers it, rather than it being
   * checked with an app the read did not choose.
   */
  async resolvePaypalBusinessCreds(resource: any, eventType?: string): Promise<PaypalWebhookCredentials | null> {
    if (eventType && PAYPAL_REFUND_EVENTS.has(eventType)) {
      const store = await this.host.paypalStorefrontSettlementOf(paypalRefundedCaptureId(resource));
      // PR210 review (SEC-PR210-2, COR-PR210-3): a store that holds no PayPal setting of its own has no PayPal account
      // KeyFlow could have taken its order's capture into but the platform's (the platform's app settled storefront
      // orders before D-138; since D-138 such a store is offered no PayPal), so its capture's refund is the platform's
      // event, verified with the platform's app as at the base. A store holding any PayPal setting is checked with its
      // own complete set only.
      if (store) return ownPaypalSettings(store.metaData) ? storefrontPaypalCredentials(store.businessId, store.metaData) : null;
    }
    const link = await this.host.resolvePaypalInvoiceId(resource).catch(() => null);
    if (!link) return this.host.resolvePaypalStorefrontCreds(resource);
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: link.businessId },
      select: { metaData: true },
    }).catch(() => null);
    const own = ownPaypalSettings(business?.metaData);
    return own ? { ...own, businessId: link.businessId } : null;
  }

  /**
   * W11-STORE-OWN-PAYMENT-KEYS review (SEC-W11OPK-1): the PayPal app an invoice of this business is settled by: the
   * business's own when it saved any PayPal setting of its own (a webhook naming its invoice is verified with them,
   * resolvePaypalBusinessCreds), else the platform's (null; the invoice pay link's PayPal, as built). A failed read
   * throws, so the delivery's claim is given back and PayPal redelivers it (V1-15c) rather than the capture being
   * refused for a read that did not happen.
   */
  async paypalAppOfInvoice(businessId: string): Promise<string | null> {
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true },
    });
    return ownPaypalSettings(business?.metaData) ? businessId : null;
  }

  /**
   * W11-STORE-OWN-PAYMENT-KEYS (owner ruling D-138): the storefront PayPal
   * capture. A webhook resource that names no invoice but a storefront order
   * (custom_id or reference_id, as createStorePayment sets both to the order
   * id) is verified only with that store's own complete PayPal pair and its
   * own webhook id (storePaypalCredentials, storePaypalWebhookId): never the
   * platform's PayPal app, never one of the platform's values beside the
   * store's. A store missing any of the three gets nulls, and
   * verifyPaypalSignature refuses before any request. Before D-138 a
   * storefront order resolved to nothing and was verified with the platform's
   * app, so a capture into the platform's account settled a store's order.
   * Null when the resource names no storefront order (the env-level check, as
   * before).
   */
  async resolvePaypalStorefrontCreds(resource: any): Promise<PaypalWebhookCredentials | null> {
    const candidate: unknown =
      resource?.custom_id ||
      resource?.invoice_id ||
      resource?.purchase_units?.[0]?.reference_id ||
      resource?.purchase_units?.[0]?.custom_id;
    if (!candidate || typeof candidate !== 'string') return null;
    const order: { businessId: string; business: { metaData: unknown } | null } | null = await Promise.resolve()
      .then(() =>
        this.host.prisma.client.marketplaceOrder.findUnique({
          where: { id: candidate },
          select: { businessId: true, business: { select: { metaData: true } } },
        }),
      )
      .catch(() => null);
    if (!order) return null;
    return storefrontPaypalCredentials(order.businessId, order.business?.metaData);
  }

  /**
   * PR210-PAYPAL-STORE-REFUND: the storefront order a PayPal capture settled, as the storefront settlement recorded it
   * (maybeCompleteStorefrontOrder -> StoreOrderService.updatePaymentStatus -> completeCheckout): the capture id is the
   * providerPaymentId of a PayPal payment on the order's checkout invoice (INV-<orderNumber>, written only by that paid
   * door) and the order's paymentRef, all under one business. Null for any other capture (an invoice's, one KeyFlow
   * never recorded). Its store's settings come with it, for the store-only check (storefrontPaypalCredentials).
   */
  async paypalStorefrontSettlementOf(
    captureId: string | undefined,
  ): Promise<{ orderId: string; businessId: string; metaData: unknown } | null> {
    if (!captureId) return null;
    const payment = await this.host.prisma.client.payment.findUnique({
      where: { providerPaymentId: captureId },
      select: { provider: true, businessId: true, invoice: { select: { businessId: true, invoiceNumber: true } } },
    });
    const invoiceNumber = payment?.invoice?.invoiceNumber;
    if (payment?.provider !== 'paypal' || payment.invoice?.businessId !== payment.businessId || !invoiceNumber?.startsWith('INV-')) {
      return null;
    }
    const order = await this.host.prisma.client.marketplaceOrder.findUnique({
      where: { orderNumber: invoiceNumber.slice('INV-'.length) },
      select: { id: true, businessId: true, paymentRef: true, business: { select: { metaData: true } } },
    });
    if (!order || order.businessId !== payment.businessId || order.paymentRef !== captureId) return null;
    return { orderId: order.id, businessId: order.businessId, metaData: order.business?.metaData };
  }

  /**
   * Walk an ORDER.COMPLETED resource and persist a payment row for each
   * embedded capture. This is the only safe way to handle this event:
   * resource.id is the order id (not a capture id), so persisting it
   * directly would create a row that refund events cannot link to.
   */
  async processPaypalOrderCompleted(resource: any, eventId?: string, verifier: PaypalVerifier = PLATFORM_PAYPAL_VERIFIER): Promise<void> {
    const orderId: string | undefined = resource?.id;
    const purchaseUnits: any[] = Array.isArray(resource?.purchase_units) ? resource.purchase_units : [];
    const captures: any[] = [];
    for (const pu of purchaseUnits) {
      const capList: any[] = pu?.payments?.captures ?? [];
      for (const cap of capList) {
        captures.push({
          ...cap,
          custom_id: cap?.custom_id ?? pu?.custom_id ?? resource?.custom_id,
          invoice_id: cap?.invoice_id ?? pu?.invoice_id ?? resource?.invoice_id,
          supplementary_data: {
            related_ids: { order_id: orderId, ...(cap?.supplementary_data?.related_ids ?? {}) },
          },
        });
      }
    }
    if (captures.length === 0) {
      this.host.logger.log(
        `PayPal order ${orderId ?? '<unknown>'} completed but no captures present; awaiting PAYMENT.CAPTURE.COMPLETED`,
      );
      return;
    }
    for (const cap of captures) {
      await this.host.processPaypalCaptureCompleted(cap, eventId, verifier);
    }
  }

  /**
   * Resolve the local invoiceId for a PayPal resource. PayPal does not echo
   * purchase_units back on capture events, so we rely on `custom_id` /
   * `invoice_id` (set when the order was created) and fall back to looking up
   * an existing payment row by the related order id.
   */
  async resolvePaypalInvoiceId(resource: any): Promise<{ invoiceId: string; businessId: string } | null> {
    const candidate: string | undefined =
      resource?.custom_id ||
      resource?.invoice_id ||
      resource?.purchase_units?.[0]?.reference_id ||
      resource?.purchase_units?.[0]?.custom_id;
    if (candidate) {
      const inv = await this.host.prisma.client.invoice.findUnique({
        where: { id: candidate },
        select: { id: true, businessId: true },
      }).catch(() => null);
      if (inv) return { invoiceId: inv.id, businessId: inv.businessId };
    }
    const orderId: string | undefined = resource?.supplementary_data?.related_ids?.order_id;
    if (orderId) {
      const existing = await this.host.prisma.client.payment.findFirst({
        where: { provider: 'paypal', OR: [{ providerPaymentId: orderId }, { reference: orderId }] },
        select: { invoiceId: true, businessId: true },
      });
      if (existing) return { invoiceId: existing.invoiceId, businessId: existing.businessId };
    }
    return null;
  }

  async processPaypalCaptureCompleted(resource: any, eventId?: string, verifier: PaypalVerifier = PLATFORM_PAYPAL_VERIFIER): Promise<void> {
    // D-138: a storefront order is settled by PayPal only for its own store, verified with that store's own app.
    const verifiedStore = verifier.store ? verifier.businessId : null;
    const captureId: string | undefined = resource?.id;
    if (!captureId) {
      this.host.logger.warn('PayPal capture completed event missing capture id');
      return;
    }
    const existing = await this.host.prisma.client.payment.findUnique({
      where: { providerPaymentId: captureId },
    }).catch(() => null);
    if (existing) return;

    const link = await this.host.resolvePaypalInvoiceId(resource);
    if (!link) {
      const orderId: string | undefined =
        resource?.custom_id ||
        resource?.invoice_id ||
        resource?.purchase_units?.[0]?.custom_id ||
        resource?.purchase_units?.[0]?.reference_id;
      if (orderId) {
        const completed = await this.host.maybeCompleteStorefrontOrder(orderId, captureId, 'paypal', {
          amount: resource?.amount?.value,
          currency: resource?.amount?.currency_code,
        }, verifiedStore);
        if (completed) return;
      }
      this.host.logger.warn(`PayPal capture ${captureId} could not be linked to a local invoice or storefront order; skipping persist`);
      return;
    }

    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: link.invoiceId },
    });
    if (!invoice) {
      const completed = await this.host.maybeCompleteStorefrontOrder(link.invoiceId, captureId, 'paypal', {
        amount: resource?.amount?.value,
        currency: resource?.amount?.currency_code,
      }, verifiedStore);
      if (completed) return;
      return;
    }

    // W11-STORE-OWN-PAYMENT-KEYS review (SEC-W11OPK-1): the app that verified the webhook was chosen from the event's
    // first purchase unit, and this capture may be a later unit's. It is recorded for the invoice only when that app
    // is the one the invoice's business takes PayPal with (its own settings, else the platform's): one business's own
    // app (a storefront order's store, or an invoice's business) never settles another business's invoice with money
    // paid into its own account, and the platform's app never settles the invoice of a business with its own PayPal.
    const invoiceApp = await this.host.paypalAppOfInvoice(invoice.businessId);
    if (invoiceApp !== verifier.businessId) {
      this.host.logger.error(
        `PayPal capture ${captureId} for invoice ${invoice.id} not recorded: the webhook was verified with ` +
          `${verifier.businessId ? `business ${verifier.businessId}'s own` : "the platform's"} PayPal app, not the one ` +
          `business ${invoice.businessId} takes PayPal with (SEC-W11OPK-1)`,
      );
      return;
    }

    const amount = Number(resource?.amount?.value ?? invoice.total);
    const currency = (resource?.amount?.currency_code || invoice.currency || 'USD').toUpperCase();

    const created = await this.host.createPaymentWithPosting({
      provider: 'paypal',
      providerPaymentId: captureId,
      amount,
      currency,
      status: 'SUCCESSFUL',
      invoiceId: invoice.id,
      businessId: invoice.businessId,
      reference: resource?.supplementary_data?.related_ids?.order_id ?? null,
    });
    if (!created) {
      // VN-08 (D-76 pattern): the invoice is VOID under its lock; the delivery is acked, its event kept refused.
      await this.host.refuseVoidInvoicePayment({
        provider: 'paypal',
        providerPaymentId: captureId,
        // SEC-VN08-1: event.id is this delivery's claim when PayPal sent one; with none, nothing was claimed.
        claimedEventId: eventId,
        invoiceId: invoice.id,
        businessId: invoice.businessId,
        amount,
        currency,
      });
      return;
    }

    await this.host.invoiceWorkflow.reconcileFromPayments(invoice.id).catch((e) => {
      this.host.logger.warn(`PayPal reconcile failed for invoice ${invoice.id}: ${e instanceof Error ? e.message : e}`);
    });

    const payer = resource?.payer as { email_address?: string; name?: { given_name?: string; surname?: string } } | undefined;
    this.host.paypalConnector?.emitPaymentReceived(invoice.businessId, {
      amount,
      currency,
      invoiceId: invoice.id,
      payerEmail: payer?.email_address,
      payerName: payer?.name ? `${payer.name.given_name ?? ''} ${payer.name.surname ?? ''}`.trim() : undefined,
      externalId: captureId,
    }).catch((e) => this.host.logger.warn(`PayPal connector event emission failed: ${e.message}`));
  }

  /**
   * `eventId`: the webhook_events id this delivery claimed (absent when PayPal sent none). `verifier`: the PayPal app
   * the delivery was verified with (handlePaypalWebhook); a direct call stands for the platform's, as before.
   *
   * PR210-PAYPAL-STORE-REFUND (D-138): a refund or reversal of a capture that settled a storefront order is recorded
   * through the provider refund door (createRefundWithPosting: the refund row on the order's checkout invoice, linked
   * to the capture's payment, deduped on the refund id, the settlement's payment posting reversed, never more than
   * what is left of it; then the invoice reconciled), and only when the delivery was verified with that order's own
   * store's app, as its capture was (maybeCompleteStorefrontOrder). An event verified with a store's own app (chosen
   * because it names that store's order) records refunds of that store's captures only, never an invoice's or another
   * store's. Anything else keeps its path, unchanged. A refusal is logged and acked with nothing recorded, as a
   * capture verified with the wrong app is.
   *
   * PR210 review repairs (D-121, D-138):
   *   - COR-PR210-1 / SEC-PR210-4: the refund also refunds the store order, in the same transaction
   *     (StoreOrderService.recordProviderRefundOnOrder: refundedTotal and a 'partially_refunded' step, or, once
   *     nothing received is left, the order REFUNDED and one store_order.refunded after commit). The order stayed
   *     CONFIRMED/PAID while its invoice was reopened.
   *   - COR-PR210-2: PayPal's notice of a refund the owner already recorded by hand (the D-121 door, which calls no
   *     provider) is paired with it and recorded once (paypalStoreRefundToRecord); it was recorded beside it.
   *   - SEC-PR210-1: the reads here throw (the delivery is answered 500 and PayPal redelivers it): a failed read of
   *     the capture's payment was taken as no capture and the genuine refund acked with nothing recorded.
   *   - SEC-PR210-3 / COR-PR210-4: a refund verified with a store's own app whose capture KeyFlow has not recorded yet
   *     is answered 409 with its claim given back, so PayPal redelivers it until the capture is recorded; it was
   *     acked with nothing recorded and its redeliveries acked as duplicates.
   *   - SEC-PR210-2 / COR-PR210-3: a store holding no PayPal setting of its own (its capture the platform's, settled
   *     before D-138) has its capture's refund verified with the platform's app (resolvePaypalBusinessCreds), and it
   *     is recorded for that verifier, as at the base.
   */
  async processPaypalRefund(resource: any, eventId?: string, verifier: PaypalVerifier = PLATFORM_PAYPAL_VERIFIER): Promise<void> {
    const refundId: string | undefined = resource?.id;
    if (!refundId) {
      this.host.logger.warn('PayPal refund event missing refund id');
      return;
    }
    // SEC-PR210-1 (V1-15c): a failed read throws, so the claim is given back and PayPal redelivers the refund.
    const existing = await this.host.prisma.client.payment.findUnique({
      where: { providerPaymentId: refundId },
      select: { id: true },
    });
    if (existing) return;

    // The original capture id is in supplementary_data.related_ids.capture_id, else the refund's 'up' link.
    const captureId = paypalRefundedCaptureId(resource);

    // The capture's payment, when the refund names one we recorded.
    const captured: RefundOriginal | null = captureId
      ? await this.host.prisma.client.payment.findUnique({
        where: { providerPaymentId: captureId },
        select: { id: true, providerPaymentId: true, invoiceId: true, businessId: true, currency: true, amount: true },
      })
      : null;
    // PR210 (D-138): a store's capture is refunded only by the app it was taken with (its store's own; the platform's
    // for a store holding no PayPal setting of its own, SEC-PR210-2), and a store's app refunds nothing else.
    const store = captured ? await this.host.paypalStorefrontSettlementOf(captureId) : null;
    const storeApp: PaypalVerifier | null = store
      ? ownPaypalSettings(store.metaData)
        ? { businessId: store.businessId, store: true }
        : PLATFORM_PAYPAL_VERIFIER
      : null;
    if (!store && verifier.store && captureId && !captured) {
      // SEC-PR210-3 / COR-PR210-4: the store's own app verified it (it names the store's order), and its capture is not
      // recorded yet (its PAYMENT.CAPTURE.COMPLETED is still to come): 409, the claim given back, PayPal redelivers.
      throw new ConflictException(
        `PayPal refund ${refundId} returns capture ${captureId}, which is not recorded yet; it is recorded when PayPal redelivers it after the capture`,
      );
    }
    if ((store || verifier.store) && !(storeApp && storeApp.store === verifier.store && storeApp.businessId === verifier.businessId)) {
      this.host.logger.error(
        `PayPal refund ${refundId} of capture ${captureId ?? '<none>'} not recorded: ` +
          (store
            ? `it returns storefront order ${store.orderId}'s capture and the webhook was not verified with the PayPal app it was taken with`
            : `the webhook was verified with store ${verifier.businessId}'s own PayPal app and the capture is not that store's`) +
          ` (verified for ${verifier.businessId ?? 'the platform'}; D-138)`,
      );
      return;
    }
    if (store && !this.host.storeOrderService) {
      // COR-PR210-1: the refund of a store order is recorded with its order, or not at all (PayPal redelivers it).
      throw new Error(`PayPal refund ${refundId} of storefront order ${store.orderId} not recorded: the store orders are unavailable`);
    }
    let invoice: { invoiceId: string; businessId: string; currency: string } | null = captured;
    if (!invoice) {
      const link = await this.host.resolvePaypalInvoiceId(resource);
      if (link) {
        const inv = await this.host.prisma.client.invoice.findUnique({
          where: { id: link.invoiceId },
          select: { id: true, businessId: true, currency: true },
        });
        if (inv) invoice = { invoiceId: inv.id, businessId: inv.businessId, currency: inv.currency };
      }
    }
    if (!invoice) {
      this.host.logger.warn(`PayPal refund ${refundId} could not be linked to a local payment; skipping`);
      return;
    }
    const target = invoice;

    // PayPal sends one event per refund with its own id (no cumulative event):
    // the whole amount is recorded once, deduped on the id in the door.
    const amount = Math.abs(Number(resource?.amount?.value ?? 0));
    const refund: ProviderRefund = {
      provider: 'paypal',
      providerPaymentId: refundId,
      currency: (resource?.amount?.currency_code || target.currency || 'USD').toUpperCase(),
      notes: resource?.note_to_payer ?? null,
    };
    // COR-PR210-1 / COR-PR210-2: a store capture's refund is paired with a refund recorded by hand, and refunds its
    // order with it, in the door's transaction.
    let flipped = false;
    const persisted = await (captured
      ? this.host.createRefundWithPosting(
          captured,
          refund,
          store ? (tx) => this.host.paypalStoreRefundToRecord(tx, captured, refundId, amount) : async () => amount,
          [],
          undefined,
          store && this.host.storeOrderService
            ? async (tx, recorded) => {
                ({ flipped } = await this.host.storeOrderService!.recordProviderRefundOnOrder(tx, {
                  orderId: store.orderId,
                  businessId: store.businessId,
                  invoiceId: captured.invoiceId,
                  provider: 'paypal',
                  providerRefundId: refundId,
                  amount: recorded,
                }));
              }
            : undefined,
        )
      : this.host.createRefundWithPostingByInvoice(target, refund, amount)
    ).catch(this.host.refundAlreadyRecorded('PayPal', refundId));
    if (persisted === VOID_INVOICE_NOTHING_TO_REFUND) {
      // W3-VOID-PROVIDER-RACE review CR-VPR-1 (D-76 pattern): the refund of a capture VN-08 refused; kept refused as that capture was.
      this.host.logger.warn(
        `PayPal refund ${refundId} for invoice ${target.invoiceId} not recorded: the invoice is VOID and holds no payment it returns (its capture was refused, VN-08)`,
      );
      await this.host.keepInvoiceVoidRefusal({
        provider: 'paypal',
        claimedEventId: eventId,
        key: refundId,
        businessId: target.businessId,
        label: 'PayPal',
      });
      return;
    }
    if (persisted) {
      // W5-REFUND-DOORS-KEEP (review SEC-CRP-1 / CR-REG-2; D-14, D-78): under
      // 'keep', as the manual refund door and processStripeRefund reconcile, so a
      // credited invoice the refund unsettles keeps its credited status and has
      // its paidAt re-derived by reconcileCreditedFromPayments, not refused 409.
      await this.host.invoiceWorkflow.reconcileFromPayments(target.invoiceId, { onIllegalTransition: 'keep' }).catch((e) => {
        this.host.logger.warn(`PayPal refund reconcile failed for invoice ${target.invoiceId}: ${e instanceof Error ? e.message : e}`);
      });
    }
    if (flipped && store) {
      // COR-PR210-1: the order this refund flipped REFUNDED is announced once, after commit (as refundOrder announces).
      await this.host.storeOrderService?.announceProviderRefund(store.orderId, store.businessId, target.invoiceId).catch((e) => {
        this.host.logger.warn(`store_order.refunded for order ${store.orderId} not sent: ${e instanceof Error ? e.message : e}`);
      });
    }
  }

  /**
   * PR210-PAYPAL-STORE-REFUND review (COR-PR210-2; owner ruling D-121): how much of a PayPal refund of a store
   * order's door payment (`original`) is not recorded yet, read under the invoice lock (createRefundWithPosting).
   *
   * The D-121 refund door (the owner's fulfil refund, CommerceService.markPaymentRefunded) calls no provider: it
   * records a refund the owner then makes in PayPal, and PayPal's notice of that refund arrives here. The V1-29c cap
   * (never more than is left of the payment) catches a duplicate full refund, not a partial one, so a refund of 30
   * recorded by hand and PayPal's notice of it were two refunds of 30. A notice whose amount is that of a refund
   * recorded by hand against this payment that no PayPal refund is paired with yet (the oldest first) is that refund:
   * the pairing is kept (one PAYPAL_REFUND_PAIRED_PROVIDER row under PayPal's refund id, committed with this
   * transaction) and nothing more is recorded. A notice already paired (its redelivery or resend) records nothing.
   * Any other notice is recorded in full (the door still caps it at what is left). A hand refund of the amount of a
   * PayPal refund already recorded is refused by the D-121 door in the other order (MarketplaceService
   * .partialRefundOf, and under this lock CommerceService.markPaymentRefunded).
   */
  async paypalStoreRefundToRecord(
    tx: Prisma.TransactionClient,
    original: RefundOriginal,
    refundId: string,
    amount: number,
  ): Promise<number> {
    const paired = await tx.webhookEvent.findUnique({
      where: { provider_providerEventId: { provider: PAYPAL_REFUND_PAIRED_PROVIDER, providerEventId: refundId } },
      select: { id: true },
    });
    if (paired) return 0;
    const cents = toCents(amount);
    const byHand = (
      await tx.payment.findMany({
        where: {
          businessId: original.businessId,
          invoiceId: original.invoiceId,
          status: 'REFUNDED',
          amount: { lt: 0 },
          reference: original.providerPaymentId,
          providerPaymentId: { startsWith: `${MANUAL_REFUND_ID_PREFIX}${original.id}_` },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, amount: true },
      })
    ).filter((r) => Math.abs(toCents(Number(r.amount))) === cents);
    if (byHand.length === 0) return amount;
    const taken = new Set(
      (
        await tx.webhookEvent.findMany({
          where: {
            provider: PAYPAL_REFUND_PAIRED_PROVIDER,
            businessId: original.businessId,
            eventType: { in: byHand.map((r) => paypalPairedWith(r.id)) },
          },
          select: { eventType: true },
        })
      ).map((w) => w.eventType),
    );
    const hand = byHand.find((r) => !taken.has(paypalPairedWith(r.id)));
    if (!hand) return amount;
    await tx.webhookEvent.create({
      data: {
        provider: PAYPAL_REFUND_PAIRED_PROVIDER,
        providerEventId: refundId,
        eventType: paypalPairedWith(hand.id),
        businessId: original.businessId,
      },
    });
    this.host.logger.log(
      `PayPal refund ${refundId} of ${fromCents(cents).toFixed(2)} ${original.currency} is the refund recorded by hand as ${hand.id}; ` +
        'not recorded again (D-121)',
    );
    return 0;
  }

  /**
   * W10-PAYPAL-CURRENCY (owner ruling D-106, PC-08b): a PayPal order or capture
   * for an invoice or storefront order in a currency PayPal does not support
   * (paypal-currency.ts) is refused 400 PAYPAL_CURRENCY_UNSUPPORTED before
   * PayPal is called. The refusal names the currency, never the payable.
   */
  static assertPaypalCurrency(currency: string | null | undefined, payable: 'invoice' | 'order'): void {
    if (paypalTakesCurrency(currency)) return;
    throw new BadRequestException(paypalCurrencyRefusal(currency, payable));
  }

  async getPaypalClientToken(): Promise<{ clientToken: string }> {
    const clientId = process.env.PAYPAL_CLIENT_ID;
    if (!clientId) {
      throw new Error('PayPal is not configured');
    }
    return { clientToken: clientId };
  }

  async createPaypalOrder(invoiceId: string): Promise<{ orderId: string }> {
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        business: { select: { id: true, metaData: true, name: true } },
        items: true,
      },
    });

    if (!invoice) throw new Error('Invoice not found');
    this.host.assertInvoicePayable(invoice.status, invoiceId);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): the remainder net of payments and APPLIED credit notes,
    // the amount capturePaypalOrder binds the order to.
    const due = await this.host.checkoutAmountOf(invoice);
    // W10-PAYPAL-CURRENCY (D-106, PC-08b): an invoice in a currency PayPal does not support is refused 400 before
    // PayPal is called (PayPal refused the order, and the payer got 500). After the payable gate and the amount, so
    // a settled invoice still answers 409 whatever the method.
    PaypalPaymentsDelegate.assertPaypalCurrency(invoice.currency, 'invoice');

    const meta = (invoice.business.metaData as Record<string, any>) || {};
    const paypalClientId = meta.paypalClientId || process.env.PAYPAL_CLIENT_ID;
    const paypalClientSecret = meta.paypalClientSecret || process.env.PAYPAL_CLIENT_SECRET;

    const paypal = this.host.getPaypalClient(paypalClientId, paypalClientSecret);
    if (!paypal) throw new Error('PayPal is not configured');

    try {
      const { result } = await paypal.ordersController.createOrder({
        body: {
          intent: CheckoutPaymentIntent.Capture,
          purchaseUnits: [
            {
              referenceId: invoiceId,
              customId: invoiceId,
              description: `Invoice ${invoice.invoiceNumber} - ${invoice.business.name}`,
              amount: {
                // V1-05: the invoice's own currency (it was USD whatever the invoice's), which the capture checks.
                // W10-PAYPAL-CURRENCY (D-106): one PayPal supports (assertPaypalCurrency above).
                currencyCode: normalizeCurrency(invoice.currency),
                value: due.toFixed(2),
              },
            },
          ],
        },
        prefer: 'return=representation',
      });

      if (!result.id) throw new Error('PayPal order creation returned no ID');

      return { orderId: result.id };
    } catch (error: any) {
      this.host.logger.error(`PayPal order creation failed: ${error.message}`, error.stack);
      throw new Error('Failed to create PayPal order', { cause: error });
    }
  }

  /**
   * V1-46b review (SEC-V46B-3): the order a capture names must be the one
   * createPaypalOrder made for this invoice: exactly one purchase unit, its
   * custom_id this invoice's id and its amount this invoice's total. The
   * PayPal credentials may be shared by every tenant (the env pair), so an
   * order id alone could name another invoice's, a storefront order's or
   * another tenant's order, and the capture recorded it as a SUCCESSFUL
   * payment of this invoice's whole total. An order that does not match, or
   * cannot be read, is refused (400) before it is captured; nothing is written
   * and no FAILED row is left behind.
   *
   * V1-05-PUB-PROVIDER-CALLBACKS (M35): and its currency this invoice's
   * currency. The capture records the invoice's amount in the invoice's
   * currency, so an order in another currency (every order was USD, a TTD
   * invoice's included) recorded X TTD for X USD taken; an order whose
   * currency cannot be read is refused too.
   *
   * W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): `total` is the amount the order was
   * made for, the remainder createPaypalOrder asks for (checkoutAmountOf),
   * not invoice.total; an order for any other amount is refused here.
   */
  async assertPaypalOrderForInvoice(
    ordersController: OrdersController,
    orderId: string,
    invoice: { id: string; total: number; currency: string },
  ): Promise<void> {
    const refusal = 'This PayPal order does not belong to this invoice';
    let units: Array<{ customId?: string; amount?: { value?: string; currencyCode?: string } }> | undefined;
    try {
      const { result } = await ordersController.getOrder({ id: orderId });
      units = result.purchaseUnits;
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      this.host.logger.warn(`PayPal order ${orderId} could not be read for invoice ${invoice.id}: ${errMsg}`);
      throw new BadRequestException(refusal);
    }
    const unit = units?.length === 1 ? units[0] : undefined;
    const value = Number(unit?.amount?.value);
    const currency = normalizeCurrency(unit?.amount?.currencyCode);
    if (
      !unit ||
      unit.customId !== invoice.id ||
      !Number.isFinite(value) ||
      value.toFixed(2) !== Number(invoice.total).toFixed(2) ||
      !currency ||
      currency !== normalizeCurrency(invoice.currency)
    ) {
      this.host.logger.warn(`PayPal order ${orderId} is not an order for invoice ${invoice.id}; capture refused`);
      throw new BadRequestException(refusal);
    }
  }
}
