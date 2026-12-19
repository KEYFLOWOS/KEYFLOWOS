import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { Prisma } from '@prisma/client';
import { securitySignals } from '../../../core/observability/security-signals';
import { normalizeCurrency } from '../../finance/posting.service';
import { fromCents, toCents } from '../../commerce/money';
import { storeStripeCredentials } from '../storefront-checkout-methods';
import { SYNTHETIC_REFUND_ID_PREFIX, MANUAL_REFUND_ID_PREFIX, MANUAL_PAYMENT_ID_PREFIX, STRIPE_PAYMENT_EVENTS, STRIPE_REFUND_EVENTS, STRIPE_REFUSED_PROVIDER, stripeSessionTookMoney, type WebhookAck, type RefundOriginal, type StripeRefusedProvider, type StripePaymentObject, type PaymentsHost } from './payments-helpers';

export type StripePaymentsHost = PaymentsHost;

export class StripePaymentsDelegate {
  constructor(private readonly host: StripePaymentsHost) {}

  /**
   * V1-29c (BR-08) — how much of a Stripe refund is not recorded yet, in
   * currency units, read under the invoice lock. `held`: the Stripe refund
   * rows of the original's charge (linked to the original, or, written before
   * V1-29c, referencing the charge id); a manual refund is not Stripe's and is
   * not counted.
   *
   * - charge.refunded without refunds.data carries only the charge's
   *   cumulative amount_refunded: what it adds to `held` is recorded (the
   *   dedupe on charge + cumulative amount delta), so a redelivery, a repeat
   *   with the same cumulative, or a cumulative the refunds already recorded
   *   under their own ids reach, write nothing.
   * - A refund with its own id (not recorded under it) is recorded in full,
   *   unless a cumulative row written before it already holds it: the refunds
   *   recorded under their own ids plus this one do not exceed `held`. A
   *   cumulative row and the refunds it holds are never both counted; a
   *   refund that arrives ahead of the charge.refunded naming it is caught up
   *   by that cumulative.
   *
   * Never more than the payment: the door (createRefundWithPosting) caps the
   * result at what is left after every refund linked to the payment, the
   * manual refund's included (review SEC-V29C-2).
   */
  async stripeRefundToRecord(
    tx: Prisma.TransactionClient,
    original: RefundOriginal,
    refund: { amountMinor: number; charge: string; cumulative: boolean },
  ): Promise<number> {
    const stripeRows = {
      businessId: original.businessId,
      invoiceId: original.invoiceId,
      provider: 'stripe',
      status: 'REFUNDED',
      amount: { lt: 0 },
      reference: { in: [original.providerPaymentId, refund.charge] },
      NOT: { providerPaymentId: { startsWith: MANUAL_REFUND_ID_PREFIX } },
    };
    const amountCents = Math.round(Math.abs(refund.amountMinor));
    const grossCents = toCents(Number(original.amount));
    if (!refund.cumulative) {
      const cumulativeRow = await tx.payment.findFirst({
        where: { ...stripeRows, providerPaymentId: { startsWith: SYNTHETIC_REFUND_ID_PREFIX } },
        select: { id: true },
      });
      if (!cumulativeRow) return fromCents(amountCents);
    }
    const rows = await tx.payment.findMany({ where: stripeRows, select: { providerPaymentId: true, amount: true } });
    const held = rows.reduce((s, r) => s + Math.abs(toCents(Number(r.amount))), 0);
    const heldUnderOwnIds = rows
      .filter((r) => !r.providerPaymentId.startsWith(SYNTHETIC_REFUND_ID_PREFIX))
      .reduce((s, r) => s + Math.abs(toCents(Number(r.amount))), 0);
    const adds = refund.cumulative
      ? Math.min(amountCents, grossCents) - held
      : heldUnderOwnIds + amountCents <= held
        ? 0
        : amountCents;
    const cents = Math.min(adds, grossCents - held);
    return cents > 0 ? fromCents(cents) : 0;
  }

  async createStripeCheckout(
    invoiceId: string,
    successUrl: string,
    cancelUrl: string,
  ): Promise<{ redirectUrl: string }> {
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        contact: { select: { email: true } },
        business: { select: { id: true, name: true, metaData: true } },
      },
    });
    if (!invoice) throw new BadRequestException('Invoice not found');
    this.host.assertInvoicePayable(invoice.status, invoiceId);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): the remainder net of payments and APPLIED credit notes.
    const due = await this.host.checkoutAmountOf(invoice);

    const meta = (invoice.business.metaData as Record<string, any>) || {};
    const secretKey = meta.stripeSecretKey || process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new BadRequestException('Stripe is not configured for this business');

    const allowed = (process.env.PUBLIC_URL_ALLOWLIST || process.env.NEXT_PUBLIC_BASE_URL || '')
      .split(',').map((s) => s.trim()).filter(Boolean)
      .map((s) => s.startsWith('http') ? s : `https://${s}`);
    if (allowed.length === 0) {
      this.host.logger.error('No PUBLIC_URL_ALLOWLIST configured; rejecting Stripe checkout for safety');
      throw new BadRequestException('Server misconfigured: no allowed return-URL origins set');
    }
    const isAllowedUrl = (u: string): boolean => {
      try {
        const parsed = new URL(u);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
        return allowed.some((a) => {
          try { return new URL(a).origin === parsed.origin; } catch (__nfErr) { logNonFatalError('payments.service', __nfErr); return false; }
        });
      } catch (__nfErr) { logNonFatalError('payments.service', __nfErr); return false; }
    };
    if (!isAllowedUrl(successUrl) || !isAllowedUrl(cancelUrl)) {
      throw new BadRequestException('Invalid success/cancel URL');
    }

    const currency = (invoice.currency || 'USD').toLowerCase();
    const amount = toCents(due);
    const description = `Invoice ${invoice.invoiceNumber || invoice.id} — ${invoice.business.name || ''}`.trim();

    const body = new URLSearchParams();
    body.append('mode', 'payment');
    body.append('success_url', successUrl);
    body.append('cancel_url', cancelUrl);
    body.append('client_reference_id', invoiceId);
    body.append('metadata[invoiceId]', invoiceId);
    body.append('metadata[businessId]', invoice.business.id);
    if (invoice.contact?.email) body.append('customer_email', invoice.contact.email);
    body.append('line_items[0][quantity]', '1');
    body.append('line_items[0][price_data][currency]', currency);
    body.append('line_items[0][price_data][unit_amount]', String(amount));
    body.append('line_items[0][price_data][product_data][name]', description);

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });

    if (!res.ok) {
      const text = await res.text();
      this.host.logger.error(`Stripe checkout creation failed: ${text}`);
      throw new BadRequestException('Failed to create Stripe checkout session');
    }

    const session = (await res.json()) as { id: string; url: string };
    return { redirectUrl: session.url };
  }

  verifyStripeSignature(rawPayload: string, signatureHeader: string, secret: string): boolean {
    if (!signatureHeader || !secret) return false;
    const parts = signatureHeader.split(',').reduce<Record<string, string>>((acc, part) => {
      const [k, v] = part.split('=');
      if (k && v) acc[k.trim()] = (acc[k.trim()] ? acc[k.trim()] + ',' : '') + v.trim();
      return acc;
    }, {});
    const timestamp = parts.t;
    const provided = parts.v1;
    if (!timestamp || !provided) return false;
    const expected = createHmac('sha256', secret)
      .update(`${timestamp}.${rawPayload}`)
      .digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const candidates = provided.split(',').map((s) => Buffer.from(s, 'utf8'));
    return candidates.some((b) => b.length === a.length && timingSafeEqual(a, b));
  }

  async handleStripeWebhook(
    rawPayload: string,
    signatureHeader: string | undefined,
    /** R0-20d: the legacy POST /webhooks/stripe names its own refusal label; the door's endpoint keeps the default. */
    opts: { refusedProvider?: StripeRefusedProvider } = {},
  ): Promise<{ ok: true; received?: boolean; processed?: string }> {
    if (!rawPayload) throw new BadRequestException('Missing Stripe webhook payload');

    let event: { id?: string; type?: string; data?: { object?: any } };
    try {
      event = JSON.parse(rawPayload);
    } catch (__nfErr) { logNonFatalError('payments.service', __nfErr);
      throw new BadRequestException('Invalid Stripe webhook payload');
    }

    const obj = event.data?.object || {};
    const eventType = event.type || '';

    // Verify signature using a webhook endpoint secret. Prefer the global env
    // secret (one shared Stripe webhook endpoint per deployment); fall back to
    // a per-business secret stored in business.metaData.stripeWebhookSecret
    // when an invoice can be resolved from the event, or to a store's own
    // complete Stripe set's webhook secret when it names a storefront order
    // (W11-STORE-OWN-PAYMENT-KEYS review, D-138).
    const candidateInvoiceId: string | undefined =
      obj?.metadata?.invoiceId ||
      obj?.client_reference_id ||
      obj?.metadata?.invoice_id;
    const candidateOrderId: string | undefined =
      (typeof obj?.metadata?.orderId === 'string' && obj.metadata.orderId) || candidateInvoiceId;

    const envSecret = process.env.STRIPE_WEBHOOK_SECRET;
    let signatureOk = false;
    // V1-15c review (SEC-V15C-3): the business whose own secret verified the
    // delivery. A tenant sets that secret itself (Settings > Payments), so such
    // a delivery speaks for that tenant only; null when the deployment's
    // secret (Stripe's alone) verified it.
    let signedForBusinessId: string | null = null;
    if (envSecret && signatureHeader && this.host.verifyStripeSignature(rawPayload, signatureHeader, envSecret)) {
      signatureOk = true;
    } else if (signatureHeader) {
      const inv = candidateInvoiceId
        ? await this.host.prisma.client.invoice.findUnique({
            where: { id: candidateInvoiceId },
            include: { business: { select: { metaData: true } } },
          }).catch(() => null)
        : null;
      const businessSecret = (inv?.business.metaData as Record<string, any> | null)?.stripeWebhookSecret as string | undefined;
      if (inv && businessSecret && this.host.verifyStripeSignature(rawPayload, signatureHeader, businessSecret)) {
        signatureOk = true;
        signedForBusinessId = inv.businessId;
      } else if (!inv && candidateOrderId && typeof candidateOrderId === 'string') {
        // W11-STORE-OWN-PAYMENT-KEYS (D-138) + W1F-STORE-STRIPE-R0 (D-196): a
        // storefront Stripe session, PaymentIntent, or Charge (including
        // charge.refunded carrying payment_intent_data.metadata.orderId) is on
        // the store's own account and verified ONLY with that store's own
        // webhook secret from its complete Stripe set (storeStripeCredentials).
        const order: { businessId: string; business: { metaData: unknown } | null } | null = await Promise.resolve()
          .then(() =>
            this.host.prisma.client.marketplaceOrder.findUnique({
              where: { id: candidateOrderId },
              select: { businessId: true, business: { select: { metaData: true } } },
            }),
          )
          .catch(() => null);
        const own = order ? storeStripeCredentials(order.business?.metaData) : null;
        if (order && own && this.host.verifyStripeSignature(rawPayload, signatureHeader, own.webhookSecret)) {
          signatureOk = true;
          signedForBusinessId = order.businessId;
        }
      }
      // W1F-STORE-STRIPE-R0: store-signed refund events that do not carry
      // metadata.orderId (e.g. refund.created / charge.refund.updated) can
      // still resolve the store's own webhook secret from the settled Stripe
      // payment row matching their charge / payment_intent id.
      if (!signatureOk && STRIPE_REFUND_EVENTS.has(eventType)) {
        const matchedBusinessId = await this.host.verifyStoreStripeRefundSignature(rawPayload, signatureHeader, obj);
        if (matchedBusinessId) {
          signatureOk = true;
          signedForBusinessId = matchedBusinessId;
        }
      }
    }

    if (!signatureOk) {
      securitySignals.record('webhook_signature_failed', 'stripe');
      if (!envSecret) {
        this.host.logger.error('Stripe webhook secret not configured; rejecting webhook');
      } else {
        this.host.logger.warn(`Stripe webhook signature verification failed (event=${eventType})`);
      }
      throw new BadRequestException('Invalid Stripe webhook signature');
    }

    // R0-20c-STRIPE-DOOR-BINDING (review SEC-R020B-2): a payment event is bound
    // to the invoice or storefront order it names before the dedupe claim, so a
    // refused one writes nothing (no payment, no posting, no claim). The legacy
    // POST /webhooks/stripe hands its verified events here too, and since
    // R0-20d this is its only binding (its refusals keep its own label).
    const refusedProvider = opts.refusedProvider ?? STRIPE_REFUSED_PROVIDER;
    if (STRIPE_PAYMENT_EVENTS.has(eventType)) {
      await this.host.bindStripePaymentEvent(event, signedForBusinessId, refusedProvider);
    }
    // W1F-STORE-STRIPE-R0 (D-196, D-138): platform-signed refund events MUST
    // NEVER refund or mutate a storefront order on either webhook endpoint.
    if (STRIPE_REFUND_EVENTS.has(eventType)) {
      await this.host.bindStripeRefundEvent(event, signedForBusinessId, refusedProvider);
    }

    // Provider-event-id idempotency: if Stripe re-delivers this `evt_...`,
    // ack it as received but skip all side-effects. Belt-and-suspenders with
    // the per-Payment.providerPaymentId unique constraint downstream.
    const fresh = await this.host.invoiceWorkflow.assertNewProviderEvent(
      'stripe',
      event.id,
      eventType,
      undefined,
    );
    if (!fresh) {
      return { ok: true, received: true };
    }

    // Dispatch by event type. Unknown event types are acked but ignored so
    // Stripe doesn't keep retrying them. A dispatch that throws gives the
    // claim back (V1-15c), so Stripe's redelivery is processed, not acked.
    return this.host.underProviderEventClaim<WebhookAck>('stripe', event.id, async () => {
      switch (eventType) {
        case 'checkout.session.completed':
        case 'checkout.session.async_payment_succeeded':
          // Note: Stripe Payment Links surface as `checkout.session.completed`
          // events with `payment_link` set on the session — there is no
          // separate `payment_link.completed` event in the Stripe API.
          // R0-20c review (SEC-R020C-2): a session that has not taken its
          // money (payment_status 'unpaid': a delayed payment method) records
          // nothing; its async_payment_succeeded records it, and an
          // async_payment_failed (acknowledged below) has nothing to undo.
          if (!stripeSessionTookMoney(obj)) {
            this.host.logger.log(`Stripe ${eventType} ${event.id ?? ''} is ${String(obj?.payment_status)}; nothing recorded until it is paid`);
            return { ok: true, received: true };
          }
          await this.host.processStripeChargeOrSession(eventType, obj, event.id, signedForBusinessId);
          return { ok: true, received: true, processed: eventType };
        case 'charge.succeeded':
        case 'payment_intent.succeeded':
          await this.host.processStripeChargeOrSession(eventType, obj, event.id, signedForBusinessId);
          return { ok: true, received: true, processed: eventType };
        case 'charge.refunded':
        case 'refund.created':
        case 'charge.refund.updated':
          await this.host.processStripeRefund(eventType, obj, signedForBusinessId);
          return { ok: true, received: true, processed: eventType };
        default:
          return { ok: true, received: true };
      }
    });
  }

  /**
   * Collects the charge / payment_intent identifiers carried by a Stripe
   * refund webhook payload (charge.refunded, refund.created, charge.refund.updated).
   */
  static stripeRefundLookupIds(obj: unknown): string[] {
    const rec = (obj && typeof obj === 'object' ? obj : {}) as Record<string, unknown>;
    const ids = new Set<string>();
    const add = (v: unknown) => {
      if (typeof v === 'string' && v) ids.add(v);
    };
    add(rec.charge);
    add(rec.payment_intent);
    const refundsObj = rec.refunds && typeof rec.refunds === 'object' ? (rec.refunds as Record<string, unknown>) : null;
    const list: unknown[] = Array.isArray(refundsObj?.data) ? refundsObj.data : [];
    if (rec.object === 'charge' || typeof rec.amount_refunded === 'number' || Array.isArray(refundsObj?.data)) {
      add(rec.id);
    }
    for (const item of list) {
      const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      add(r.charge);
      add(r.payment_intent);
    }
    return [...ids];
  }

  /**
   * W1F-STORE-STRIPE-R0: verifies a store-signed Stripe refund event that does
   * not carry metadata.orderId by looking up candidate store businesses whose
   * settled Stripe payments match the charge/payment_intent ids and checking
   * each store's own complete Stripe webhook secret.
   */
  async verifyStoreStripeRefundSignature(
    rawPayload: string,
    signatureHeader: string,
    obj: unknown,
  ): Promise<string | null> {
    const lookupIds = StripePaymentsDelegate.stripeRefundLookupIds(obj);
    if (lookupIds.length === 0) return null;
    const rows = await this.host.prisma.client.payment.findMany({
      where: {
        provider: 'stripe',
        status: 'SUCCESSFUL',
        recordedBy: null,
        NOT: { providerPaymentId: { startsWith: MANUAL_PAYMENT_ID_PREFIX } },
        OR: [{ providerPaymentId: { in: lookupIds } }, { reference: { in: lookupIds } }],
      },
      select: { businessId: true },
    }).catch(() => []);
    const businessIds = [...new Set(rows.map((r) => r.businessId))];
    if (businessIds.length === 0) return null;
    const businesses = await this.host.prisma.client.business.findMany({
      where: { id: { in: businessIds } },
      select: { id: true, metaData: true },
    }).catch(() => []);
    for (const biz of businesses) {
      const own = storeStripeCredentials(biz.metaData);
      if (own && this.host.verifyStripeSignature(rawPayload, signatureHeader, own.webhookSecret)) {
        return biz.id;
      }
    }
    return null;
  }

  /**
   * W1F-STORE-STRIPE-R0 (owner ruling D-196 `storestripe`, D-138): a
   * platform-signed Stripe refund event (signedForBusinessId === null) MUST
   * NEVER refund or mutate a storefront order — whether it names the order via
   * metadata.orderId or references the charge / payment_intent of a storefront
   * order's Stripe settlement payment. Refused 400 before the dedupe claim,
   * keeping one refusal row under `refusedProvider`.
   */
  async bindStripeRefundEvent(
    event: { id?: string; type?: string; data?: { object?: unknown } },
    signedForBusinessId: string | null,
    refusedProvider: StripeRefusedProvider,
  ): Promise<void> {
    if (signedForBusinessId !== null) return;
    const obj = (event.data?.object ?? {}) as Record<string, unknown>;
    const meta = obj.metadata && typeof obj.metadata === 'object' ? (obj.metadata as Record<string, unknown>) : null;
    const namedOrderId: unknown = meta?.orderId;
    if (typeof namedOrderId === 'string' && namedOrderId && this.host.prisma.client.marketplaceOrder?.findUnique) {
      const order = await this.host.prisma.client.marketplaceOrder.findUnique({
        where: { id: namedOrderId },
        select: { id: true, businessId: true },
      });
      if (order) {
        await this.host.refuseStripePaymentEvent(
          event,
          { kind: 'order', id: order.id, businessId: order.businessId },
          'business',
          refusedProvider,
        );
      }
    }
    const lookupIds = StripePaymentsDelegate.stripeRefundLookupIds(obj);
    if (lookupIds.length === 0 || !this.host.prisma.client.payment?.findMany) return;
    const matches = await this.host.prisma.client.payment.findMany({
      where: {
        provider: 'stripe',
        status: 'SUCCESSFUL',
        recordedBy: null,
        NOT: { providerPaymentId: { startsWith: MANUAL_PAYMENT_ID_PREFIX } },
        OR: [{ providerPaymentId: { in: lookupIds } }, { reference: { in: lookupIds } }],
      },
      select: { providerPaymentId: true, invoiceId: true, businessId: true },
    });
    if (matches.length === 0) return;
    let firstStore: { orderId: string; businessId: string } | null = null;
    for (const match of matches) {
      const store = await this.host.stripeStorefrontSettlementOf(match);
      if (!store) return; // Matches a non-storefront invoice payment; let invoice refund path decide.
      firstStore ??= store;
    }
    if (firstStore) {
      await this.host.refuseStripePaymentEvent(
        event,
        { kind: 'order', id: firstStore.orderId, businessId: firstStore.businessId },
        'business',
        refusedProvider,
      );
    }
  }

  /**
   * R0-20c-STRIPE-DOOR-BINDING (review SEC-R020B-2; the binding R0-20b gave the
   * legacy route alone). A verified event the door would record as a payment
   * must be one made for the invoice or storefront order it names; the id is
   * read exactly as processStripeChargeOrSession reads it.
   *
   * Invoice X (createStripeCheckout): the business is X's. metadata.businessId,
   * when the event carries one, is X's business; a platform-signed event (a
   * session, Payment Link or not, a charge or a payment intent) must carry it
   * (R0-20c review SEC-R020C-1, as the legacy route); a delivery a tenant
   * signed with its own secret speaks for that tenant only.
   * The currency is X's and the amount a positive number of minor units. The
   * amount recorded is the one the event carries (D-05, R0-20b review
   * CR-R020B-1), never a fallback to X's total.
   *
   * Storefront order O (createStorePayment): the door settles O for its whole
   * total, so the event must name O in metadata.orderId and O's business in
   * metadata.businessId and carry exactly O's total in O's currency. Under
   * W11-STORE-OWN-PAYMENT-KEYS (D-138) and W1F-STORE-STRIPE-R0 (owner ruling
   * D-196 `storestripe`), O settles ONLY with an event verified by O's own
   * store's Stripe webhook secret (`signedForBusinessId === order.businessId`);
   * the platform's STRIPE_WEBHOOK_SECRET (`signedForBusinessId === null`)
   * NEVER settles a store order on either endpoint.
   *
   * Anything else is refused (400) before the dedupe claim, so nothing is
   * written, and the refusal is kept as one webhook_events row under
   * `refusedProvider` (R0-20d: stripe-legacy-refused when the legacy POST
   * /webhooks/stripe handed the event over; this is that route's only
   * binding). An id that is neither is left to the dispatch, which records
   * nothing for it.
   */
  async bindStripePaymentEvent(
    event: { id?: string; type?: string; data?: { object?: unknown } },
    signedForBusinessId: string | null,
    refusedProvider: StripeRefusedProvider,
  ): Promise<void> {
    const obj = (event.data?.object ?? {}) as StripePaymentObject;
    const id: unknown = obj.metadata?.invoiceId || obj.client_reference_id || obj.metadata?.invoice_id || obj.metadata?.orderId;
    if (!id || typeof id !== 'string') return;
    const amountMinor: unknown = obj.amount_total ?? obj.amount_received ?? obj.amount;
    const positiveAmount = typeof amountMinor === 'number' && Number.isFinite(amountMinor) && amountMinor > 0;
    const currency = normalizeCurrency(typeof obj.currency === 'string' ? obj.currency : null);
    const namedBusiness: unknown = obj.metadata?.businessId;

    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id },
      select: { businessId: true, currency: true },
    });
    if (invoice) {
      // R0-20c review (SEC-R020C-1): a platform-signed event must name the
      // invoice's business (the legacy route's copy of this binding demanded
      // it too; R0-20d removed that copy, both endpoints bind here). Every session
      // KeyFlow makes names it (createStripeCheckout, createStorePayment, a
      // Payment Link's metadata), and Stripe does not copy a session's
      // metadata onto its PaymentIntent or Charge, so one naming no business
      // is not KeyFlow's: its client_reference_id or metadata.invoiceId is
      // the payer's or another account's choice.
      const foreign =
        (signedForBusinessId !== null && signedForBusinessId !== invoice.businessId) ||
        (namedBusiness != null ? namedBusiness !== invoice.businessId : signedForBusinessId === null);
      const reason = foreign
        ? 'business'
        : currency === '' || currency !== normalizeCurrency(invoice.currency)
          ? 'currency'
          : !positiveAmount
            ? 'amount'
            : null;
      if (reason) await this.host.refuseStripePaymentEvent(event, { kind: 'invoice', id, businessId: invoice.businessId }, reason, refusedProvider);
      return;
    }

    const order = await this.host.prisma.client.marketplaceOrder.findUnique({
      where: { id },
      select: { id: true, businessId: true, total: true, currency: true },
    });
    if (!order) return;
    // W1F-STORE-STRIPE-R0 (owner ruling D-196 `storestripe`, D-138, SEC-W11OPK-3):
    // a storefront order settles ONLY with an event signed by that store's own
    // Stripe account (signedForBusinessId === order.businessId). The platform's
    // STRIPE_WEBHOOK_SECRET (signedForBusinessId === null) NEVER settles a store
    // order, whether the store holds Stripe credentials of its own or none.
    const foreignSigner = signedForBusinessId !== order.businessId;
    const reason =
      obj.metadata?.orderId !== order.id
        ? 'order'
        : foreignSigner || namedBusiness !== order.businessId
          ? 'business'
          : currency === '' || currency !== normalizeCurrency(order.currency)
            ? 'currency'
            : !positiveAmount || amountMinor !== Math.round(Number(order.total) * 100)
              ? 'amount'
              : null;
    if (reason) await this.host.refuseStripePaymentEvent(event, { kind: 'order', id, businessId: order.businessId }, reason, refusedProvider);
  }

  /** R0-20c: keeps the refusal (one webhook_events row per event id and label), then refuses the delivery: 400, nothing recorded. */
  async refuseStripePaymentEvent(
    event: { id?: string; type?: string },
    target: { kind: 'invoice' | 'order'; id: string; businessId: string },
    reason: string,
    refusedProvider: StripeRefusedProvider,
  ): Promise<never> {
    this.host.logger.warn(`Stripe ${event.type} ${event.id ?? '(no event id)'} refused: its ${reason} does not match ${target.kind} ${target.id}`);
    if (event.id) {
      try {
        await this.host.prisma.client.webhookEvent.create({
          data: {
            provider: refusedProvider,
            providerEventId: event.id,
            eventType: `${event.type}:${reason}`,
            businessId: target.businessId,
          },
        });
      } catch (e: unknown) {
        // A retry of an event already kept (unique provider + event id) adds nothing.
        if ((e as { code?: string } | null)?.code !== 'P2002') {
          this.host.logger.error(`Stripe refusal of ${event.id} could not be kept: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }
    throw new BadRequestException(`Stripe event does not match the ${target.kind}`);
  }

  async processStripeChargeOrSession(
    eventType: string,
    obj: any,
    eventId: string | undefined,
    signedForBusinessId: string | null = null,
  ): Promise<void> {
    // checkout.session.completed: invoiceId comes from session metadata or
    // client_reference_id. payment_intent.succeeded / charge.succeeded:
    // invoiceId or orderId is on the payment_intent / charge metadata when set
    // during checkout.session creation (createStripeCheckout / createStorePayment).
    const invoiceId: string | undefined =
      obj?.metadata?.invoiceId ||
      obj?.client_reference_id ||
      obj?.metadata?.invoice_id ||
      obj?.metadata?.orderId;
    if (!invoiceId) {
      this.host.logger.warn(`Stripe ${eventType} has no invoiceId in metadata; ignoring`);
      return;
    }

    const providerPaymentId: string = obj.id || eventId || `stripe_${invoiceId}_${Date.now()}`;

    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
    });
    if (!invoice) {
      const storeReference: string | null =
        obj.payment_intent ||
        obj.charge ||
        (typeof obj.latest_charge === 'string' ? obj.latest_charge : null) ||
        null;
      const completed = await this.host.maybeCompleteStorefrontOrder(
        invoiceId,
        providerPaymentId,
        'stripe',
        undefined,
        null,
        signedForBusinessId,
        storeReference,
      );
      if (completed) return;
      this.host.logger.warn(`Stripe ${eventType} references unknown invoice ${invoiceId}`);
      return;
    }
    const existing = await this.host.prisma.client.payment.findUnique({
      where: { providerPaymentId },
    }).catch(() => null);
    if (existing) return;

    // NOTE: We deliberately do NOT block subsequent successful payments for
    // the same invoice — partial payments must accumulate. The dedup above
    // (providerPaymentId @unique + the WebhookEvent table) already guards
    // against double-counting the same Stripe event/charge.

    const amountMinor: number =
      obj.amount_total ?? obj.amount_received ?? obj.amount ?? 0;
    const amount = amountMinor / 100;
    const currency = (obj.currency || invoice.currency || 'USD').toUpperCase();

    if (currency !== invoice.currency.toUpperCase()) {
      this.host.logger.warn(
        `Stripe ${eventType} currency mismatch for invoice ${invoiceId}: got ${currency}, expected ${invoice.currency}`,
      );
      throw new BadRequestException('Stripe webhook currency mismatch');
    }
    // Allow over- and under-payments (partials). Workflow reconciliation
    // decides whether the invoice flips PARTIALLY_PAID or PAID.
    const expectedAmount = Number(invoice.total);
    if (amount > expectedAmount + 0.01) {
      this.host.logger.warn(
        `Stripe ${eventType} overpayment for invoice ${invoiceId}: got ${amount}, expected ${expectedAmount}`,
      );
    }

    // Stash the related payment_intent / charge id in `reference` so that
    // later refund events (which arrive keyed by charge id and contain the
    // payment_intent) can correlate back to this row. Without this, a
    // `checkout.session.completed` row stored as `cs_...` would be
    // un-linkable from a `charge.refunded` event for the same payment.
    const reference: string | null =
      obj.payment_intent ||
      obj.charge ||
      (typeof obj.latest_charge === 'string' ? obj.latest_charge : null) ||
      null;

    const recordedAmount = amount > 0 ? amount : expectedAmount;
    const created = await this.host.createPaymentWithPosting({
      provider: 'stripe',
      providerPaymentId,
      amount: recordedAmount,
      currency,
      status: 'SUCCESSFUL',
      invoiceId,
      businessId: invoice.businessId,
      reference,
    });
    if (!created) {
      // VN-08 (D-76 pattern): the invoice is VOID under its lock; the delivery is acked, its event kept refused.
      await this.host.refuseVoidInvoicePayment({
        provider: 'stripe',
        providerPaymentId,
        // SEC-VN08-1: event.id is this delivery's claim when Stripe sent one; with none, nothing was claimed.
        claimedEventId: eventId,
        invoiceId,
        businessId: invoice.businessId,
        amount: recordedAmount,
        currency,
      });
      return;
    }
    // Workflow recomputes the invoice balance from ALL payment rows and
    // decides PARTIALLY_PAID vs PAID. Single source of truth for state.
    await this.host.invoiceWorkflow.reconcileFromPayments(invoiceId).catch((e) => {
      this.host.logger.warn(`Stripe reconcile failed for invoice ${invoiceId}: ${e instanceof Error ? e.message : e}`);
    });
  }

  async processStripeRefund(eventType: string, obj: any, signedForBusinessId: string | null): Promise<void> {
    // For charge.refunded the object is a Charge with refunds.data[]. For
    // refund.created / charge.refund.updated the object is a Refund itself.
    const refunds: Array<{
      id?: string;
      amount?: number;
      currency?: string;
      charge?: string;
      paymentIntent?: string | null;
      status?: string;
      reason?: string | null;
      /** V1-29c: the charge's cumulative amount_refunded, not one refund. */
      cumulative: boolean;
    }> = [];

    if (eventType === 'charge.refunded') {
      const list: any[] = obj?.refunds?.data ?? [];
      for (const r of list) {
        refunds.push({
          id: r.id,
          amount: r.amount,
          currency: r.currency,
          charge: r.charge ?? obj.id,
          paymentIntent: r.payment_intent ?? obj.payment_intent ?? null,
          status: r.status,
          reason: r.reason,
          cumulative: false,
        });
      }
      // Without refunds.data (Stripe API 2022-11-15 and later omit
      // Charge.refunds) the charge's cumulative amount_refunded is all there
      // is. V1-29c (BR-08): the row is keyed by the payment, charge and
      // cumulative (its id is built once the payment is found, review
      // SEC-V29C-3), and the door records only what that cumulative adds to
      // the refunds already recorded for the charge (stripeRefundToRecord).
      if (refunds.length === 0 && typeof obj.amount_refunded === 'number') {
        refunds.push({
          id: undefined,
          amount: obj.amount_refunded,
          currency: obj.currency,
          charge: obj.id,
          paymentIntent: obj.payment_intent ?? null,
          status: 'succeeded',
          cumulative: true,
        });
      }
    } else {
      refunds.push({
        id: obj.id,
        amount: obj.amount,
        currency: obj.currency,
        charge: obj.charge,
        paymentIntent: obj.payment_intent ?? null,
        status: obj.status,
        reason: obj.reason,
        cumulative: false,
      });
    }

    // FOLLOW3-A3 (D-56): the provider's answer per business and charge, read once per event.
    const ownsCharge = new Map<string, boolean>();
    for (const refund of refunds) {
      if (!refund.charge || (!refund.cumulative && !refund.id)) continue;
      const charge = refund.charge;
      // Review SEC-V29C-3: the synthetic ids are the door's own; a refund id
      // an event supplies under that prefix is refused.
      if (!refund.cumulative && refund.id?.startsWith(SYNTHETIC_REFUND_ID_PREFIX)) {
        this.host.logger.warn(`Stripe ${eventType} names refund id ${refund.id}, a synthetic refund id the door builds itself; skipping`);
        continue;
      }
      // Idempotent: skip if we already recorded this refund (checked again
      // inside the refund transaction, under the invoice lock).
      if (refund.id && (await this.host.paymentRecorded(refund.id).catch(() => false))) continue;

      // Locate the original payment row to get invoiceId/businessId. The
      // original may have been stored as: the charge id (charge.succeeded
      // path), the session id with payment_intent stashed in reference
      // (checkout.session.completed path), or the payment_intent id
      // (payment_intent.succeeded path). Try every linkable identifier.
      // Review (SEC-V15C-3): Payment is outside the tenant extension (M31), so
      // this lookup spans every tenant. A delivery verified by a tenant's own
      // secret refunds that tenant's payments only: a charge id of another
      // tenant is not found, and nothing is written or reversed.
      // V1-29c: only a SUCCESSFUL payment is an original; a refund row
      // carries its original's id in reference and must never match.
      // FOLLOW3-A3-REFUND-DOOR-TENANCY: a hand-recorded row (recordedBy set,
      // or a manual_ id: the manual payment route, KEY processPayment, the
      // evidence confirm, which keep the method typed and any reference; since
      // owner ruling D-55 a 'stripe' method is stored with provider 'manual',
      // and rows stored before it carry provider 'stripe', so this rule still
      // decides for them) is no provider evidence (the V1-15d rule of payments-ops):
      // it is never an original and never an ambiguity witness below, so a
      // member who typed another tenant's charge or payment_intent can neither
      // take that tenant's refund nor block it. Rows the provider's own
      // deliveries wrote (recordedBy null, the provider's id) stay originals.
      const lookupIds = [charge, refund.paymentIntent].filter((v): v is string => !!v);
      const originalWhere: Prisma.PaymentWhereInput = {
        provider: 'stripe',
        status: 'SUCCESSFUL',
        recordedBy: null,
        NOT: { providerPaymentId: { startsWith: MANUAL_PAYMENT_ID_PREFIX } },
        ...(signedForBusinessId ? { businessId: signedForBusinessId } : {}),
        OR: [
          { providerPaymentId: { in: lookupIds } },
          { reference: { in: lookupIds } },
        ],
      };
      let found: RefundOriginal | null = await this.host.prisma.client.payment.findFirst({
        where: originalWhere,
        orderBy: { createdAt: 'asc' },
        select: { id: true, providerPaymentId: true, invoiceId: true, businessId: true, currency: true, amount: true },
      }).catch(() => null);

      // W1F-STORE-STRIPE-R0 (D-138, D-196): when a store-signed charge.refunded
      // carries metadata.orderId (from payment_intent_data.metadata) and the
      // settlement payment row predates Payment.reference stashing (reference is
      // null), map directly to that store order's checkout invoice payment.
      if (!found && signedForBusinessId && typeof obj?.metadata?.orderId === 'string' && obj.metadata.orderId) {
        const fallback = await this.host.stripeStoreOrderPaymentByOrderId(obj.metadata.orderId, signedForBusinessId, lookupIds);
        if (fallback.unsettledOrder) {
          // COR-W1FS-NB1: store's own webhook verified this refund for an unsettled order
          // (checkout.session.completed not yet recorded); throw 409 so the claim is released for retry.
          throw new ConflictException(
            `Stripe refund ${refund.id ?? charge} targets unsettled store order ${obj.metadata.orderId}; retry after settlement`,
          );
        }
        found = fallback.payment;
      }

      if (!found) {
        this.host.logger.warn(
          `Stripe ${eventType} could not locate original payment for charge ${charge} (pi=${refund.paymentIntent ?? 'none'})` +
            `${signedForBusinessId ? ` of business ${signedForBusinessId}, whose secret signed it` : ''}; skipping`,
        );
        continue;
      }

      // Review SEC-V29C-1: a delivery the deployment's own secret verified is
      // looked up across every tenant. When its ids match payments of more
      // than one business, the event does not say which one it refunds: a
      // tenant can store any payment_intent id in the reference of a payment
      // it signs for itself with its own secret. Nothing is written and the
      // refusal is logged; taking one of them (the oldest) could write one
      // tenant's refund into another tenant's books. Not caught: a failed
      // read fails the delivery (its claim is released) rather than letting
      // an ambiguous refund through.
      // FOLLOW3-A3 (owner ruling D-56): with the Stripe connector (always, as
      // the container builds this service) the provider's record binds the
      // refund to its business instead (platformRefundOriginal), whether one
      // business matches or several; the rule above holds for a service built
      // without it.
      const original = !signedForBusinessId && this.host.stripeConnector
        ? await this.host.platformRefundOriginal(eventType, charge, refund.paymentIntent ?? null, originalWhere, ownsCharge)
        : found;
      if (!original) continue;
      if (!signedForBusinessId && !this.host.stripeConnector) {
        const other = await this.host.prisma.client.payment.findFirst({
          where: { ...originalWhere, businessId: { not: original.businessId } },
          select: { id: true, businessId: true },
        });
        if (other && other.businessId !== original.businessId) {
          this.host.logger.warn(
            `Stripe ${eventType} for charge ${charge} (pi=${refund.paymentIntent ?? 'none'}) matches payments of more than one business ` +
              `(${original.businessId}, ${other.businessId}); refusing to record it against either`,
          );
          continue;
        }
      }

      // W1F-STORE-STRIPE-R0 (D-196, D-138): defense-in-depth — a storefront
      // order's Stripe settlement is refunded ONLY by an event verified with
      // that store's own Stripe account, never by the platform signature.
      const store = await this.host.stripeStorefrontSettlementOf(original);
      if (store && signedForBusinessId !== store.businessId) {
        this.host.logger.error(
          `Stripe ${eventType} for charge ${charge} not recorded: it returns storefront order ${store.orderId}'s payment ` +
            `and was not verified with that store's own Stripe account (verified for ${signedForBusinessId ?? 'platform'}; D-196, D-138)`,
        );
        continue;
      }
      if (store && !this.host.storeOrderService) {
        // COR-W1FS-2: the refund of a store order is recorded with its order, or not at all (Stripe redelivers it).
        throw new Error(
          `Stripe refund ${refund.id ?? charge} of storefront order ${store.orderId} not recorded: the store orders are unavailable`,
        );
      }

      // The synthetic id names the payment it refunds (review SEC-V29C-3).
      const refundId = refund.cumulative
        ? `${SYNTHETIC_REFUND_ID_PREFIX}${original.id}_${charge}_${refund.amount}`
        : (refund.id as string);
      if (refund.cumulative && (await this.host.paymentRecorded(refundId).catch(() => false))) continue;

      let flipped = false;
      const persisted = await this.host.createRefundWithPosting(
        original,
        {
          provider: 'stripe',
          providerPaymentId: refundId,
          currency: (refund.currency || original.currency || 'USD').toUpperCase(),
          notes: refund.reason ?? null,
        },
        (tx) => this.host.stripeRefundToRecord(tx, original, { amountMinor: refund.amount ?? 0, charge, cumulative: refund.cumulative }),
        // Stripe refund rows written before V1-29c reference the charge id.
        [charge],
        undefined,
        store
          ? async (tx, recorded) => {
              ({ flipped } = await this.host.storeOrderService!.recordProviderRefundOnOrder(tx, {
                orderId: store.orderId,
                businessId: store.businessId,
                invoiceId: original.invoiceId,
                provider: 'stripe',
                providerRefundId: refundId,
                amount: recorded,
              }));
            }
          : undefined,
      ).catch(this.host.refundAlreadyRecorded('Stripe', refundId));
      // Reopen the invoice if the refund moves the balance below total.
      // W5-REFUND-DOORS-KEEP (review SEC-CRP-1 / CR-REG-2; D-14, D-78): under
      // 'keep', as the manual refund door reconciles. A refund is money already
      // gone back: a credited invoice it leaves holding more than its credit
      // notes leave owing keeps its credited status (D-78) and
      // reconcileCreditedFromPayments re-derives its paidAt (cleared once the
      // payment rows no longer settle the total, D-14) instead of refusing 409,
      // which the catch below swallowed with the stale paidAt left in place.
      // An illegal move out of any other status is kept and logged, nothing
      // written, as that refusal already left it.
      if (persisted) {
        await this.host.invoiceWorkflow.reconcileFromPayments(original.invoiceId, { onIllegalTransition: 'keep' }).catch((e) => {
          this.host.logger.warn(`Stripe refund reconcile failed for invoice ${original.invoiceId}: ${e instanceof Error ? e.message : e}`);
        });
      }
      if (persisted && flipped && store) {
        await this.host.storeOrderService?.announceProviderRefund(store.orderId, store.businessId, original.invoiceId).catch((e) => {
          this.host.logger.warn(`store_order.refunded for order ${store.orderId} not sent: ${e instanceof Error ? e.message : e}`);
        });
      }
    }
  }

  /**
   * W1F-STORE-STRIPE-R0 (D-196, D-138): the storefront order a Stripe payment
   * settled through StoreOrderService.completeCheckout (checkout invoice
   * INV-<orderNumber>, order.paymentRef === payment.providerPaymentId, same
   * business), or null for any non-storefront invoice payment.
   */
  async stripeStorefrontSettlementOf(
    payment: { providerPaymentId: string; invoiceId: string; businessId: string },
  ): Promise<{ orderId: string; businessId: string } | null> {
    if (!this.host.prisma.client.invoice?.findUnique || !this.host.prisma.client.marketplaceOrder?.findUnique) {
      return null;
    }
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: payment.invoiceId },
      select: { businessId: true, invoiceNumber: true },
    });
    const invoiceNumber = invoice?.invoiceNumber;
    if (!invoice || invoice.businessId !== payment.businessId || !invoiceNumber?.startsWith('INV-')) {
      return null;
    }
    const order = await this.host.prisma.client.marketplaceOrder.findUnique({
      where: { orderNumber: invoiceNumber.slice('INV-'.length) },
      select: { id: true, businessId: true, paymentRef: true },
    });
    if (!order || order.businessId !== payment.businessId || order.paymentRef !== payment.providerPaymentId) {
      return null;
    }
    return { orderId: order.id, businessId: order.businessId };
  }

  /**
   * W1F-STORE-STRIPE-R0: locate a store order's settled Stripe payment by
   * metadata.orderId within the signing store's own business when the settlement
   * payment row carries no conflicting reference (e.g. a row settled without
   * payment_intent stashed in reference).
   */
  async stripeStoreOrderPaymentByOrderId(
    orderId: string,
    businessId: string,
    lookupIds: string[],
  ): Promise<{ payment: RefundOriginal | null; unsettledOrder: boolean }> {
    if (
      !this.host.prisma.client.marketplaceOrder?.findFirst ||
      !this.host.prisma.client.invoice?.findFirst ||
      !this.host.prisma.client.payment?.findFirst
    ) {
      return { payment: null, unsettledOrder: false };
    }
    const order = await this.host.prisma.client.marketplaceOrder.findFirst({
      where: { id: orderId, businessId },
      select: { orderNumber: true, paymentRef: true },
    });
    if (!order) return { payment: null, unsettledOrder: false };
    if (!order.paymentRef) return { payment: null, unsettledOrder: true };
    const invoice = await this.host.prisma.client.invoice.findFirst({
      where: { businessId, invoiceNumber: `INV-${order.orderNumber}` },
      select: { id: true },
    });
    if (!invoice) return { payment: null, unsettledOrder: false };
    const row = await this.host.prisma.client.payment.findFirst({
      where: {
        businessId,
        invoiceId: invoice.id,
        provider: 'stripe',
        providerPaymentId: order.paymentRef,
        status: 'SUCCESSFUL',
        recordedBy: null,
        NOT: { providerPaymentId: { startsWith: MANUAL_PAYMENT_ID_PREFIX } },
      },
      select: { id: true, providerPaymentId: true, invoiceId: true, businessId: true, currency: true, amount: true, reference: true },
    });
    if (!row) return { payment: null, unsettledOrder: false };
    if (row.reference && lookupIds.length > 0 && !lookupIds.includes(row.reference)) {
      return { payment: null, unsettledOrder: false };
    }
    return {
      payment: {
        id: row.id,
        providerPaymentId: row.providerPaymentId,
        invoiceId: row.invoiceId,
        businessId: row.businessId,
        currency: row.currency,
        amount: Number(row.amount),
      },
      unsettledOrder: false,
    };
  }

  /**
   * FOLLOW3-A3-REFUND-DOOR-TENANCY (owner ruling D-56): the payment a Stripe
   * refund event verified by the deployment's own secret refunds. Such an
   * event carries no owner tag (a Refund object has no charge metadata;
   * createStripeCheckout tags the Checkout Session, not the charge), and a
   * row of another business can name its ids: a tenant records any
   * payment_intent in the reference of a payment it signs for itself with its
   * own secret, and Payment does not store which secret verified it. So the
   * provider's record decides: StripeConnector.isOwnCharge reads the charge
   * (then the Checkout Session of its payment_intent) and says whether the
   * platform tagged it with a business. Of the businesses whose payments
   * match (`originalWhere`), the one it names is the refund's, its oldest
   * matching payment the original. When it names none of them, or more than
   * one, nothing is written and the refusal is logged: a refund is never
   * booked into, or blocked by, another tenant's self-signed row. A failed
   * read is not caught: the delivery fails (its claim is released) and Stripe
   * delivers it again. `owns` keeps the answer per business and charge, so a
   * charge.refunded listing several refunds reads the provider once.
   *
   * Review SEC-A3-1/2, CR-A3-2: such an event is about a charge on the
   * platform account, so only a business that takes Stripe payments there (no
   * Stripe key of its own, onPlatformAccount) is asked through isOwnCharge.
   * For a business with its own key, isOwnCharge reads that business's own
   * account with that key and counts that business's own rows (which a
   * delivery it signs itself writes) as proof: its answer, or its failure, is
   * never the platform's record, and asking it would let a tenant fail every
   * delivery of another tenant's refund (an invalid key) or claim or block it
   * (a self-signed row naming the charge). A business that saves a key of its
   * own while it is being asked is treated the same: its answer does not count
   * and its failed read does not fail the delivery.
   *
   * W3-PLATFORM-CHARGE-BIND (review CR-A3-1, owner ruling D-56; review
   * repairs SEC-PCB-1, PCB-CR-1): a business that holds a key of its own may
   * still own a charge on the platform account: one taken there for it before
   * it saved that key, whenever its payment row was recorded (a Checkout
   * Session opened before the save can be paid, and its completion delivered
   * or redelivered, after it). So every such business with a matching payment
   * is answered by the platform account's own record
   * (StripeConnector.platformChargeOwners: read once per charge with the
   * deployment's key, the platform's tag only, no payment row as evidence, no
   * business's own key), and that answer counts as the answer of a business on
   * the platform account does. Whether the record is read for such a business
   * depends on nothing it can move (when its business row was last written,
   * when its payment row was recorded). A failed read fails the delivery
   * (review PCB-CR-2): its claim is released and Stripe delivers it again.
   */
  async platformRefundOriginal(
    eventType: string,
    charge: string,
    paymentIntent: string | null,
    originalWhere: Prisma.PaymentWhereInput,
    owns: Map<string, boolean>,
  ): Promise<RefundOriginal | null> {
    const connector = this.host.stripeConnector;
    if (!connector) return null;
    const matches = await this.host.prisma.client.payment.findMany({
      where: originalWhere,
      orderBy: { createdAt: 'asc' },
      select: { id: true, providerPaymentId: true, invoiceId: true, businessId: true, currency: true, amount: true },
    });
    const businesses = [...new Set(matches.map((m) => m.businessId))];
    const onPlatform = await this.host.onPlatformAccount(businesses);
    const owners: string[] = [];
    for (const businessId of businesses) {
      if (!onPlatform.has(businessId)) continue;
      const key = `${businessId} ${charge}`;
      let own = owns.get(key);
      if (own === undefined) {
        own = await connector.isOwnCharge(businessId, charge).catch(async (err: unknown) => {
          // A read on the platform account failed: the delivery fails. A read
          // on a key the business saved meanwhile is no answer at all.
          if ((await this.host.onPlatformAccount([businessId])).has(businessId)) throw err;
          return false;
        });
        owns.set(key, own);
      }
      if (own) owners.push(businessId);
    }
    // W3-PLATFORM-CHARGE-BIND (CR-A3-1, D-56; review SEC-PCB-1, PCB-CR-1): every
    // business holding a key of its own is answered by the platform account's
    // own record, read once per charge for all of them, whenever its payment was
    // recorded. A failed read is not caught: the delivery fails (PCB-CR-2).
    const ownKey = businesses.filter((b) => !onPlatform.has(b));
    const unread = ownKey.filter((b) => !owns.has(`${b} ${charge} platform`));
    if (unread.length > 0) {
      const named = await connector.platformChargeOwners(charge, unread);
      for (const b of unread) owns.set(`${b} ${charge} platform`, named.has(b));
    }
    const platformOwners = ownKey.filter((b) => owns.get(`${b} ${charge} platform`) === true);
    // An owner that saved a key of its own while it was asked answered from its own account.
    const stillOnPlatform = owners.length > 0 ? await this.host.onPlatformAccount(owners) : new Set<string>();
    const confirmed = [...owners.filter((b) => stillOnPlatform.has(b)), ...platformOwners];
    if (confirmed.length !== 1) {
      const moved = owners.filter((b) => !stillOnPlatform.has(b));
      this.host.logger.warn(
        `Stripe ${eventType} for charge ${charge} (pi=${paymentIntent ?? 'none'}) matches payments of ${businesses.join(', ')}, ` +
          `but the platform account's record of the charge names ${confirmed.length ? `more than one of them (${confirmed.join(', ')})` : 'none of them'}` +
          `${moved.length ? ` (not counted, as they saved a Stripe key of their own while they were asked: ${moved.join(', ')})` : ''}; ` +
          'refusing to record it',
      );
      return null;
    }
    return matches.find((m) => m.businessId === confirmed[0]) ?? null;
  }

  /**
   * Review SEC-A3-1: of `businessIds`, the ones that take Stripe payments on
   * the platform account, i.e. hold no Stripe key of their own (the rule by
   * which StripeConnector.resolveKey, createStripeCheckout and the gateway
   * list choose the deployment's STRIPE_SECRET_KEY).
   */
  async onPlatformAccount(businessIds: string[]): Promise<Set<string>> {
    if (businessIds.length === 0) return new Set();
    const rows = await this.host.prisma.client.business.findMany({
      where: { id: { in: businessIds } },
      select: { id: true, metaData: true },
    });
    return new Set(
      rows.filter((b) => !(b.metaData as Record<string, unknown> | null)?.stripeSecretKey).map((b) => b.id),
    );
  }
}
