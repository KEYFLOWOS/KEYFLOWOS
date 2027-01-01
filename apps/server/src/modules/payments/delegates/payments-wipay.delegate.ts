import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { securitySignals } from '../../../core/observability/security-signals';
import { LEVEL_RANK, rankOf } from '../../../core/authority/module-vocabulary';
import { appliedCreditsOf, balanceOfStoredRows, creditAwareBalance, isCreditAwareShareableInvoiceStatus, ownTenantPayments } from '../../commerce/invoice-workflow.service';
import { normalizeCurrency } from '../../finance/posting.service';
import { readGettingPaid } from '@keyflow/shared';
import { fromCents, toCents } from '../../commerce/money';
import { platformWipayKeyForTransition, resolveWipayMerchant, wipayMerchantComplete } from '../../../core/connectors/implementations/wipay-merchant';
import { paypalTakesCurrency } from '../paypal-currency';
import { paypalConfigured, storePaypalCredentials, storeStripeCredentials, stripeConfigured } from '../storefront-checkout-methods';
import { isClosedStorefrontOrder } from '../../../core/ports/store-order.port';
import type { PaymentsService } from '../payments.service';
import { type WipayCallbackParams, type GatewayInfo, type BareIdViewer, WIPAY_REQUESTED_PROVIDER, WIPAY_PLATFORM_ACCOUNT_REFUSAL } from './payments-service.helpers';

export class PaymentsWipayDelegate {
  constructor(private readonly host: PaymentsService) {}

  async listGateways(
    businessId: string,
    payableCurrency: string | null | undefined,
    surface: 'invoice' | 'storefront',
  ): Promise<GatewayInfo[]> {
    const business = await this.host.prisma.client.business.findUnique({
      where: { id: businessId },
      select: { metaData: true, currency: true },
    });

    const gateways: GatewayInfo[] = [];
    const meta = (business?.metaData as Record<string, any>) || {};

    // Trial-N review (NEW-1, CR-V05-6): WiPay is offered only where its checkout
    // starts and its callbacks can be verified (wipayCheckoutTarget): a key
    // that verifies this business's payments and an account number to pay
    // into, both from one source (resolveWipayMerchant; repair round 2,
    // G6RC-1). W10-WIPAY-KEY (D-105): that source is the business's own pair;
    // a business with no WiPay key of its own is not offered WiPay (it was
    // offered the platform's account). This list serves the pay link, the
    // bare-id pay page and the storefront checkout (SiteController).
    // D-69 (G6ML-2): and only for a TTD amount, until WiPay's currency
    // parameter is verified from its documentation.
    const currency = payableCurrency ?? business?.currency ?? null;
    if (wipayMerchantComplete(resolveWipayMerchant(meta)) && (this.host.constructor as typeof PaymentsService).wipayTakesCurrency(currency)) {
      gateways.push({
        id: 'wipay',
        name: 'WiPay',
        currencies: [(this.host.constructor as typeof PaymentsService).WIPAY_CURRENCY],
      });
    }

    // W10-PAYPAL-CURRENCY (D-106, PC-08b): PayPal is offered only for an amount in a currency PayPal supports
    // (paypal-currency.ts; never TTD, JMD, BBD, GYD or XCD), and in that currency: the order is made in the
    // payable's own currency (V1-05), not USD.
    // W11-STORE-CHECKOUT-METHOD-GATE (F-21): "configured" is one reading per surface (storefront-checkout-methods.ts).
    // W11-STORE-OWN-PAYMENT-KEYS (D-138): the storefront's is the business's own complete set only, shared with the
    // storefront checkout, which refuses PayPal and Stripe before the order is written where this list leaves them
    // out; the invoice pay link's still admits the platform env (unchanged here).
    const storefront = surface === 'storefront';
    const paypalOffered = storefront ? storePaypalCredentials(meta) !== null : paypalConfigured(meta);
    const stripeOffered = storefront ? storeStripeCredentials(meta) !== null : stripeConfigured(meta);
    if (paypalOffered && paypalTakesCurrency(currency)) {
      gateways.push({
        id: 'paypal',
        name: 'PayPal',
        currencies: [normalizeCurrency(currency)],
      });
    }

    if (stripeOffered) {
      gateways.push({
        id: 'stripe',
        name: 'Stripe',
        currencies: ['USD', 'EUR', 'GBP', 'CAD', 'AUD'],
      });
    }

    // CHECKOUT-GETTING-PAID (FU-L-061, RND-D section 3.1; D-18): the storefront's list also says which offline
    // methods Settings > Getting paid offers (readGettingPaid, the reading the checkout and booking gates refuse by):
    // Cash unless the owner turned it off (owner question OQ-JRN-03, recommended default) and Bank transfer when it is
    // on with its bank details. Ids and names only: the bank details are on the public business read. The invoice pay
    // link's list is unchanged (it shows its own offline methods).
    if (storefront) {
      const gettingPaid = readGettingPaid(meta);
      const payable = normalizeCurrency(currency);
      if (gettingPaid.cash) gateways.push({ id: 'cash', name: 'Cash', currencies: [payable] });
      if (gettingPaid.bankTransfer) gateways.push({ id: 'bankTransfer', name: 'Bank transfer', currencies: [payable] });
    }

    return gateways;
  }

  /**
   * W5-CREDIT-AWARE-PAY (V1-44 review CR-V44-1 rest; D-13, D-75, D-78): the
   * credit-aware shareable statuses (PARTIALLY_CREDITED as well), and
   * `remaining` net of the invoice's own APPLIED credit notes, as the token
   * view and pay page state it (creditAwareBalance over appliedCreditsOf). A
   * credited invoice also carries `credited`, the notes netted, so the pay
   * page can show total, paid, credited and due adding up; an invoice with
   * nothing credited keeps the five keys. FULLY_CREDITED reads as absent.
   */
   async invoicePaymentStatus(invoiceId: string): Promise<{
    status: string;
    paid: number;
    remaining: number;
    currency: string;
    lastPaymentAt: Date | null;
    credited?: number;
  }> {
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: {
        businessId: true,
        status: true,
        total: true,
        currency: true,
        payments: { select: { amount: true, status: true, createdAt: true, businessId: true } },
      },
    });
    if (!invoice || !isCreditAwareShareableInvoiceStatus(invoice.status)) throw new NotFoundException('Invoice not found');
    // DEP-R3-OWN-ROW-READS (D-75): the invoice's own-tenant rows (M31), as the
    // pay page's intent decides from them: a row of another business told the
    // customer nothing was due (RC2-DEP-1) and dated a payment the business
    // never received.
    const own = ownTenantPayments(invoice);
    // FOLLOW3-A4-PUBLIC-PAID-NET (CR-29b-1): the stored rows as every balance
    // reader reads them (balanceOfStoredRows: a pre-V1-29 flipped REFUNDED row
    // is its payment plus its refund, not a refund subtracted twice), and
    // `paid` is the net received, max(0, net), the figure the public receipt
    // and the token view state. It was computeBalance's gross: 60 + 40 paid
    // with the 40 refunded polled "paid 100" beside a receipt of 60.
    const credited = await appliedCreditsOf(this.host.prisma.client as unknown as Prisma.TransactionClient, {
      id: invoiceId,
      businessId: invoice.businessId,
      status: invoice.status,
    });
    const balance = creditAwareBalance(balanceOfStoredRows(Number(invoice.total), own, invoice.currency), credited);
    let lastPaymentAt: Date | null = null;
    for (const p of own) {
      if (p.status !== 'SUCCESSFUL') continue;
      if (!lastPaymentAt || p.createdAt > lastPaymentAt) lastPaymentAt = p.createdAt;
    }
    return {
      status: invoice.status,
      paid: Math.max(0, balance.net),
      remaining: balance.remaining,
      currency: invoice.currency,
      lastPaymentAt,
      ...(balance.credited > 0 ? { credited: balance.credited } : {}),
    };
  }

  async createInvoiceCheckout(
    invoiceId: string,
    gateway: 'stripe' | 'paypal' | 'wipay',
    returnUrl?: string,
    successUrl?: string,
    cancelUrl?: string,
  ): Promise<{ type: 'redirect'; redirectUrl: string } | { type: 'paypal_order'; orderId: string }> {
    if (gateway === 'stripe') {
      if (!successUrl || !cancelUrl) {
        throw new BadRequestException('Stripe checkout requires successUrl and cancelUrl');
      }
      const { redirectUrl } = await this.host.createStripeCheckout(invoiceId, successUrl, cancelUrl);
      return { type: 'redirect', redirectUrl };
    }
    if (gateway === 'wipay') {
      if (!returnUrl) {
        throw new BadRequestException('WiPay checkout requires returnUrl');
      }
      const { redirectUrl } = await this.host.createWipayCheckout(invoiceId, returnUrl);
      return { type: 'redirect', redirectUrl };
    }
    if (gateway === 'paypal') {
      const { orderId } = await this.host.createPaypalOrder(invoiceId);
      return { type: 'paypal_order', orderId };
    }
    throw new BadRequestException(`Unsupported gateway: ${gateway}`);
  }

  async resolveMassCommInvoiceId(invoiceId: string): Promise<string> {
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { status: true, campaignId: true },
    });
    if (!invoice) throw new BadRequestException('Mass-communication invoice not found');
    if (!invoice.campaignId) {
      throw new BadRequestException('Invoice is not linked to a mass-communication campaign');
    }
    this.host.assertInvoicePayable(invoice.status, invoiceId);
    return invoiceId;
  }

  /**
   * Unified checkout entry-point for any supported payable.
   * Supports invoices, storefront orders, event tickets (via their linked
   * invoice), and mass-communication campaign invoices.
   *
   * D-379 (V1-AR-ACCESS-2a; clarifies D-374): the three payables that reach an
   * invoice (invoice, mass_comm, event_ticket) are checked out here only by a
   * viewer who could pass the tenant routes for that business. An anonymous
   * or non-member caller gets that payable's unknown-id answer before
   * anything about the row is read back, and no provider is called; the
   * customer checks out through the invoice's payment-link token
   * (createCheckoutByToken). The storefront order is not an invoice and keeps
   * its own gate.
   */
  async createGenericCheckout(
    input: {
      payableType: 'invoice' | 'storefront_order' | 'event_ticket' | 'mass_comm';
      payableId: string;
      gateway: 'stripe' | 'paypal' | 'wipay';
      returnUrl?: string;
      successUrl?: string;
      cancelUrl?: string;
    },
    viewer?: BareIdViewer,
  ): Promise<{ type: 'redirect'; redirectUrl: string } | { type: 'paypal_order'; orderId: string }> {
    if (input.payableType === 'invoice') {
      await this.host.assertBareIdInvoiceWriteOpen(input.payableId, viewer, new NotFoundException('Invoice not found'));
    }
    if (input.payableType === 'mass_comm') {
      // D-379 unknown-id answer for anon/non-member/revenue:none; D-382 403 for revenue:read.
      await this.host.assertBareIdInvoiceWriteOpen(
        input.payableId,
        viewer,
        new BadRequestException('Mass-communication invoice not found'),
      );
    }
    if (input.payableType === 'invoice' || input.payableType === 'mass_comm') {
      const invoiceId =
        input.payableType === 'mass_comm'
          ? await this.host.resolveMassCommInvoiceId(input.payableId)
          : input.payableId;
      return this.host.createInvoiceCheckout(
        invoiceId,
        input.gateway,
        input.returnUrl,
        input.successUrl,
        input.cancelUrl,
      );
    }

    if (input.payableType === 'storefront_order') {
      const order = await this.host.prisma.client.marketplaceOrder.findUnique({
        where: { id: input.payableId },
        select: { id: true, businessId: true, total: true, currency: true, paymentStatus: true, status: true },
      });
      if (!order) throw new BadRequestException('Storefront order not found');
      // P253 (FU-STORE-GATE-SIDE-DOORS, D-297/D-315): enforce the store legacy
      // gate directly instead of assuming an existing order implies access.
      await this.host.assertStoreCheckoutOffered(order.businessId);
      // Trial-N review (G6PUB-SEC-2): closed in either status vocabulary (the marketplace route writes 'cancelled').
      if (order.paymentStatus === 'PAID' || isClosedStorefrontOrder(order)) {
        throw new BadRequestException('Storefront order is already paid or cancelled');
      }
      const result = await this.host.createStorePayment({
        orderId: order.id,
        amount: Number(order.total),
        currency: order.currency,
        method: input.gateway.toUpperCase(),
        businessId: order.businessId,
        returnUrl: input.returnUrl || input.successUrl,
      });
      // W10-STORE-PAYMENT-INTENT (D-18): a cash or manual gateway starts nothing online (createStorePayment writes
      // no intent for it); the order is paid offline and recorded by the business. A clean 400, never 500.
      if (result.status === 'PENDING_PAYMENT') {
        throw new BadRequestException(
          'A cash or manual payment starts no online checkout: this order is paid offline and the business records it',
        );
      }
      if (result.redirectUrl) {
        return { type: 'redirect', redirectUrl: result.redirectUrl };
      }
      if (input.gateway === 'paypal' && result.paymentId) {
        return { type: 'paypal_order', orderId: result.paymentId };
      }
      throw new BadRequestException('Unable to create storefront checkout');
    }

    if (input.payableType === 'event_ticket') {
      const attendee = await this.host.prisma.client.eventAttendee.findUnique({
        where: { id: input.payableId },
        include: { ticketType: true },
      });
      const attendeeLevel = attendee
        ? await this.host.commerceService.viewerRevenueLevelOf(attendee.businessId, viewer)
        : 'none';
      // D-379: anonymous, non-member, or revenue:none gets the unknown attendee's answer.
      if (!attendee || rankOf(attendeeLevel) < LEVEL_RANK.read) {
        throw new BadRequestException('Event attendee not found');
      }
      // D-382: starting a checkout by id requires revenue:write (403 for revenue:read).
      if (rankOf(attendeeLevel) < LEVEL_RANK.write) {
        throw new ForbiddenException(`Insufficient permissions: revenue requires write access (you have ${attendeeLevel})`);
      }
      if (!attendee.paymentId) {
        throw new BadRequestException('Attendee does not have a payable invoice');
      }
      // The ticket invoice's own tenant must allow revenue:write for the viewer too (no FK ties the two rows).
      await this.host.assertBareIdInvoiceWriteOpen(attendee.paymentId, viewer, new NotFoundException('Invoice not found'));
      return this.host.createInvoiceCheckout(
        attendee.paymentId,
        input.gateway,
        input.returnUrl,
        input.successUrl,
        input.cancelUrl,
      );
    }

    throw new BadRequestException(`Unsupported payable type: ${input.payableType}`);
  }

  async createWipayCheckout(invoiceId: string, returnUrl: string): Promise<{ redirectUrl: string }> {
    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        contact: { select: { firstName: true, lastName: true, email: true, phone: true } },
        business: { select: { id: true, metaData: true } },
      },
    });

    if (!invoice) throw new Error('Invoice not found');
    this.host.assertInvoicePayable(invoice.status, invoiceId);
    (this.host.constructor as typeof PaymentsService).assertWipayCurrency(invoice.currency, 'invoice');
    (this.host.constructor as typeof PaymentsService).assertWipayReturnUrl(returnUrl);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): the remainder net of payments and APPLIED credit notes,
    // the amount handleWipayCallback verifies WiPay's proof against.
    const due = await this.host.checkoutAmountOf(invoice);

    const { apiUrl, environment, developerId, accountNumber } = (this.host.constructor as typeof PaymentsService).wipayCheckoutTarget(invoice.business.metaData);

    const contactName = invoice.contact
      ? `${invoice.contact.firstName || ''} ${invoice.contact.lastName || ''}`.trim()
      : 'Customer';
    const contactEmail = invoice.contact?.email || 'customer@example.com';
    const contactPhone = invoice.contact?.phone || '0000000000';

    const params = new URLSearchParams();
    params.append('total', due.toFixed(2));
    params.append('phone', contactPhone);
    params.append('email', contactEmail);
    params.append('name', contactName);
    params.append('order_id', invoiceId);
    params.append('return_url', returnUrl);
    params.append('developer_id', developerId);
    params.append('environment', environment);
    if (accountNumber) {
      params.append('account_number', accountNumber);
    }

    // W5-CREDIT-AWARE-PAY review (SEC-CAP-1, CR-CAP-1; D-19): the amount asked is kept before WiPay is
    // called (a failed write starts no checkout), so the callback verifies against what was asked.
    await this.host.keepWipayRequestedAmount(invoice, due);

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      redirect: 'manual',
    });

    const locationHeader = response.headers.get('location');
    if (locationHeader) {
      return { redirectUrl: locationHeader };
    }

    const body = await response.text();

    const urlMatch = body.match(/https?:\/\/[^\s"'<>]+/);
    if (urlMatch) {
      return { redirectUrl: urlMatch[0] };
    }

    if (response.ok) {
      // The request's own parameters (TG-16b). Review V05-SEC-1: they carry no secret any more (wipayCheckoutTarget).
      return { redirectUrl: `${apiUrl}?${params.toString()}` };
    }

    this.host.logger.error(`WiPay checkout creation failed: ${response.status} - ${body}`);
    throw new Error('Failed to create WiPay checkout');
  }

  /**
   * W5-CREDIT-AWARE-PAY review (SEC-CAP-1, SEC-CAP-2, CR-CAP-1; D-13, D-19):
   * keeps `amount`, the total createWipayCheckout is about to ask WiPay for on
   * the invoice, under WIPAY_REQUESTED_PROVIDER: one row per invoice and amount
   * in integer cents (a second checkout for the same amount adds none), with
   * the invoice's business. Written before WiPay is called and never removed,
   * so the callback of every checkout, and each redelivery of it, verifies
   * against the amount that checkout asked for whatever has happened to the
   * invoice since (wipayRequestedInvoiceTotals).
   */
   async keepWipayRequestedAmount(invoice: { id: string; businessId: string }, amount: number): Promise<void> {
    await this.host.prisma.client.webhookEvent.createMany({
      data: [
        {
          provider: WIPAY_REQUESTED_PROVIDER,
          providerEventId: `${invoice.id}:${toCents(amount)}`,
          eventType: 'requested',
          businessId: invoice.businessId,
        },
      ],
      skipDuplicates: true,
    });
  }

  /**
   * W5-CREDIT-AWARE-PAY (V1-44 review CR-V44-1 rest; D-13, D-78): the totals
   * this server asked WiPay for on an invoice, which a success callback's
   * keyed proof is verified against (the callback's own `total` is never
   * trusted, V1-05). First each amount a createWipayCheckout of this invoice
   * asked for (the remainder net of the payments received and the APPLIED
   * credit notes when it asked), as keepWipayRequestedAmount kept it under the
   * invoice's business. Then the whole total, which a checkout made before
   * W5-CREDIT-AWARE-PAY asked for: WiPay took that money, and the proof binds
   * it. A proof over any other amount is refused as before.
   *
   * Review SEC-CAP-1 / CR-CAP-1 / SEC-CAP-2: the remainder used to be worked
   * out again when the callback arrived, so a payment, a second paid checkout
   * or a credit note between the checkout and its callback (or the
   * redelivery of a recorded transaction) refused WiPay's genuine proof and
   * recorded nothing of the money WiPay took. Review SEC-CAP-3: WiPay's proof
   * does not cover order_id, and the invoice's current remainder bound a
   * proof to any invoice that happened to owe its amount; a kept amount binds
   * it to an invoice a checkout asked that amount for (as the total did on
   * the base).
   */
   async wipayRequestedInvoiceTotals(invoice: { id: string; businessId: string; total: unknown }): Promise<number[]> {
    const total = Number(invoice.total);
    const prefix = `${invoice.id}:`;
    const kept = await this.host.prisma.client.webhookEvent.findMany({
      where: { provider: WIPAY_REQUESTED_PROVIDER, businessId: invoice.businessId, providerEventId: { startsWith: prefix } },
      select: { providerEventId: true },
    });
    const asked = new Set<number>();
    for (const { providerEventId } of kept) {
      // Exactly this invoice's rows (startsWith reads `_` and `%` in an id as LIKE wildcards).
      const cents = providerEventId.startsWith(prefix) ? providerEventId.slice(prefix.length) : '';
      if (/^[1-9]\d*$/.test(cents) && Number(cents) !== toCents(total)) asked.add(Number(cents));
    }
    return [...[...asked].sort((a, b) => a - b).map(fromCents), total];
  }

  /**
   * The WiPay callback (the payer's browser brings WiPay's response back to
   * the pay page, which forwards its query here).
   *
   * V1-05-PUB-PROVIDER-CALLBACKS (M35; D-19: any callback that does not
   * verify is refused): a success callback must carry WiPay's keyed response
   * hash (wipayResponseHash) over its transaction_id, the total this server
   * requested for the invoice or storefront order and the key of the WiPay
   * account the business checks out into (wipayApiKey). One that does not
   * verify, or that arrives with no key to verify it, is refused with 400
   * before anything is written: no Payment row, no WebhookEvent claim, no
   * storefront status. The hash used to be md5(transaction_id + order_id +
   * total + status), every input public, so anyone holding an invoice id
   * settled it for the total they chose. A verified success records the
   * requested total (the amount the hash binds), never the callback's `total`,
   * through createPaymentWithPosting, deduplicated on the transaction id.
   *
   * Review V05-SEC-2, CR-V05-2, CR-V05-3: the hash does not cover `status`,
   * and WiPay documents it for successful transactions only (its decline
   * carries none), so it is proof of a success and of nothing else. A
   * callback whose status is not a success, hashed or not, is answered
   * { success: false, 'Payment was not successful' } and acted on in no way:
   * no FAILED row, no claim on its transaction id (which would turn the
   * genuine success of that transaction into 'Duplicate callback ignored'),
   * no storefront FAILED status and no payment-failed event or email. It
   * used to write a FAILED row and claim the transaction id of the caller's
   * choosing; since the packet it was a 400 the pay page showed the payer
   * as 'Invalid WiPay callback signature'.
   *
   * W10-WIPAY-KEY (D-105; SEC-V33-2, PC-11b): the key is the PAYABLE'S
   * business's own (wipayApiKey), for an invoice and a storefront order alike,
   * never the platform's. A storefront order of a business with no WiPay key
   * of its own is settled by no callback, and a success proved with one
   * business's key is refused for another business's payable. Review
   * SEC-W10WK-1: WiPay's public sandbox key ('123') saved as a business's key
   * is no key (resolveWipayMerchant). Review SEC-W10WK-2 / WK-CR-1: a success
   * the platform key proves for a business with no key of its own (a checkout
   * into the platform's account started before D-105) settles nothing and is
   * kept refused and told (refuseWipayPlatformAccount), not a bare 400.
   */
  async handleWipayCallback(queryParams: WipayCallbackParams): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined);
    const transaction_id = str(queryParams.transaction_id);
    const order_id = str(queryParams.order_id);
    const status = str(queryParams.status);
    const { hash } = queryParams;

    if (!order_id || !status) {
      return { success: false, message: 'Missing required callback parameters' };
    }

    const invoice = await this.host.prisma.client.invoice.findUnique({
      where: { id: order_id },
      include: { business: { select: { metaData: true } } },
    });

    let order: { id: string; businessId: string; currency: string; total: number | { toNumber(): number }; paymentStatus: string; business: { metaData: Prisma.JsonValue } } | null = null;
    if (!invoice) {
      order = await this.host.prisma.client.marketplaceOrder.findUnique({
        where: { id: order_id },
        select: { id: true, businessId: true, currency: true, total: true, paymentStatus: true, business: { select: { metaData: true } } },
      });
      if (!order) {
        return { success: false, message: 'Invoice not found' };
      }
    }

    // Review V05-SEC-2 / CR-V05-2 / CR-V05-3: a failure is answered, never acted on (see above).
    const isSuccessful = status === 'success' || status === '1';
    if (!isSuccessful) {
      return { success: false, invoiceId: order_id, message: 'Payment was not successful' };
    }

    const businessId = invoice?.businessId ?? order!.businessId;
    const apiKey = (this.host.constructor as typeof PaymentsService).wipayApiKey(invoice ? invoice.business.metaData : order!.business.metaData);
    // The total this server sent WiPay for this payable (createWipayCheckout, createStorePayment).
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): for an invoice that is an amount a checkout of it asked for,
    // as kept when it asked (review SEC-CAP-1..3, CR-CAP-1: wipayRequestedInvoiceTotals), or the whole
    // total a checkout made before it asked for.
    const requestedTotals = invoice ? await this.host.wipayRequestedInvoiceTotals(invoice) : [Number(order!.total)];
    const requestedTotal = requestedTotals.find((t) => (this.host.constructor as typeof PaymentsService).wipayProofVerifies(apiKey, transaction_id, t, hash));
    if (requestedTotal === undefined) {
      // W10-WIPAY-KEY review SEC-W10WK-2 / WK-CR-1 (the D-105 deploy transition): a business with no WiPay key of
      // its own checked out into the platform's WiPay account until D-105. A success the platform key proves for
      // such a business's payable is WiPay's word that money reached the platform's account: it settles nothing,
      // and is kept refused and told (refuseWipayPlatformAccount) instead of a 400 that records nothing.
      const platformKey = apiKey ? null : platformWipayKeyForTransition();
      const platformTotal = platformKey
        ? requestedTotals.find((t) => (this.host.constructor as typeof PaymentsService).wipayProofVerifies(platformKey, transaction_id, t, hash))
        : undefined;
      if (platformTotal !== undefined) {
        return this.host.refuseWipayPlatformAccount({
          transactionId: transaction_id!,
          payableType: invoice ? 'invoice' : 'order',
          payableId: order_id,
          businessId,
          currency: invoice ? invoice.currency : order!.currency,
          total: platformTotal,
        });
      }
      securitySignals.record('webhook_signature_failed', 'wipay');
      this.host.logger.error(
        `WiPay callback for ${order_id} refused: ${apiKey ? 'its hash is not WiPay\'s keyed response hash' : 'no WiPay API key is configured to verify it'}`,
      );
      throw new BadRequestException('Invalid WiPay callback signature');
    }

    // D-76 (recheck G6PUB-RC1-4): WiPay takes TTD only (D-69). A verified
    // success for a payable in another currency (a checkout started before
    // D-69) was settled by WiPay in its default currency, so it is not recorded
    // as money in the payable's.
    const payableCurrency = invoice ? invoice.currency : order!.currency;
    if (!(this.host.constructor as typeof PaymentsService).wipayTakesCurrency(payableCurrency)) {
      return this.host.refuseWipayCurrency({
        transactionId: transaction_id!,
        payableType: invoice ? 'invoice' : 'order',
        payableId: order_id,
        businessId,
        currency: payableCurrency,
        total: requestedTotal,
      });
    }

    // W3-VOID-PROVIDER-RACE (VN-08, the D-76 pattern): a verified success for a
    // VOID invoice is not recorded as money on it. Refused before the claim (as
    // D-76's currency refusal), so a repeat callback is refused the same way
    // rather than answered 'Duplicate callback ignored'; a transaction already
    // recorded before the void is left to the duplicate answer below.
    // Review SEC-VN08-1: nothing is claimed yet, so the refusal only inserts its row (D-76).
    if (invoice?.status === 'VOID' && !(await this.host.paymentRecorded(transaction_id))) {
      return this.host.refuseWipayForVoidInvoice(invoice, transaction_id!, requestedTotal, false);
    }

    // Provider-event-id idempotency. WiPay's transaction_id (verified above)
    // identifies a callback delivery; re-deliveries become no-ops.
    const wipayEventId = transaction_id!;
    const fresh = await this.host.invoiceWorkflow.assertNewProviderEvent(
      'wipay',
      wipayEventId,
      status,
      businessId,
    );
    if (!fresh) {
      return { success: true, invoiceId: order_id, message: 'Duplicate callback ignored' };
    }

    try {
      if (order) {
        // Storefront checkout path
        const storeOrders = await this.host.resolveStoreOrderService();
        if (order.paymentStatus !== 'PAID' && storeOrders) {
          // Trial-N review (G6ML-3): settled by WiPay (its deposit leg is PAYMENT_PROCESSOR, not CASH).
          await storeOrders.updatePaymentStatus(order.id, 'PAID', transaction_id, 'wipay');
        }
        return { success: true, invoiceId: order_id, message: 'Payment successful' };
      }

      const existingPayment = await this.host.prisma.client.payment.findUnique({
        where: { providerPaymentId: wipayEventId },
        select: { status: true, invoiceId: true },
      });

      // Review V05-SEC-2: only this invoice's own SUCCESSFUL row of this
      // transaction means it is already recorded. Another row on the id (a
      // FAILED row a pre-V1-05 failure callback wrote, or another payable's
      // payment) is not this payment: nothing is recorded (the id is unique)
      // and the payer is not told it succeeded.
      if (existingPayment && (existingPayment.status !== 'SUCCESSFUL' || existingPayment.invoiceId !== order_id)) {
        this.host.logger.error(
          `WiPay transaction ${wipayEventId} for invoice ${order_id} not recorded: a ${existingPayment.status} payment of ` +
            `${existingPayment.invoiceId ?? 'no invoice'} already holds that provider id`,
        );
        await this.host.releaseProviderEvent('wipay', wipayEventId);
        return { success: false, invoiceId: order_id, message: 'Payment processing error' };
      }

      if (!existingPayment) {
        // V1-05: the requested total the verified hash binds, never the callback's `total`.
        const created = await this.host.createPaymentWithPosting({
          provider: 'wipay',
          providerPaymentId: wipayEventId,
          amount: requestedTotal,
          currency: invoice!.currency,
          status: 'SUCCESSFUL',
          invoiceId: order_id,
          businessId: invoice!.businessId,
        });
        // VN-08: voided while this callback waited on the invoice lock; its claim is kept, marked refused.
        if (!created) return this.host.refuseWipayForVoidInvoice(invoice!, wipayEventId, requestedTotal, true);

        await this.host.invoiceWorkflow.reconcileFromPayments(order_id).catch((e) => {
          this.host.logger.warn(`WiPay reconcile failed for invoice ${order_id}: ${e instanceof Error ? e.message : e}`);
        });

        this.host.wipayConnector?.emitPaymentReceived(invoice!.businessId, {
          amount: requestedTotal,
          currency: invoice!.currency,
          invoiceId: order_id,
          externalId: transaction_id,
        }).catch((e) => this.host.logger.warn(`WiPay connector event emission failed: ${e.message}`));
      }

      return { success: true, invoiceId: order_id, message: 'Payment successful' };
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      this.host.logger.error(`Failed to process WiPay payment for order ${order_id}: ${errMsg}`);
      // V1-15c: nothing was recorded, so the callback is not handled: a redelivery runs it again.
      await this.host.releaseProviderEvent('wipay', wipayEventId);
      return { success: false, invoiceId: order_id, message: 'Payment processing error' };
    }
  }

  /**
   * D-76 (G6PUB-R3-STORE-ORDER-DOORS, recheck G6PUB-RC1-4): a verified WiPay
   * success for a payable not in TTD records no money: no Payment row, no
   * posting, the invoice and the storefront order as they were. Its
   * transaction's webhook_events row is kept, marked refused
   * (`refused:currency:<CUR>`), so every redelivery is a no-op, and the
   * business is told once (a 'payment.refused' notification) that WiPay
   * reported money this server did not record, to settle by hand. The payer
   * is answered { success: false }.
   */
   async refuseWipayCurrency(input: {
    transactionId: string;
    payableType: 'invoice' | 'order';
    payableId: string;
    businessId: string;
    currency: string | null | undefined;
    total: number;
  }): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    const currency = normalizeCurrency(input.currency) || 'no currency';
    const fresh = await this.host.invoiceWorkflow.assertNewProviderEvent(
      'wipay',
      input.transactionId,
      `refused:currency:${currency}`,
      input.businessId,
    );
    if (fresh) {
      this.host.logger.error(
        `WiPay transaction ${input.transactionId} for ${input.payableType} ${input.payableId} not recorded: ` +
          `WiPay takes ${(this.host.constructor as typeof PaymentsService).WIPAY_CURRENCY} only (D-69) and the ${input.payableType} is in ${currency} (D-76)`,
      );
      await this.host.prisma.client.notification
        .create({
          data: {
            businessId: input.businessId,
            type: 'payment.refused',
            title: 'WiPay payment not recorded',
            body:
              `WiPay reported a successful payment (transaction ${input.transactionId}) for ${input.payableType} ` +
              `${input.payableId}, which is in ${currency}. WiPay takes ${(this.host.constructor as typeof PaymentsService).WIPAY_CURRENCY} only, so it ` +
              'was not recorded. Check the payment in your WiPay account and record or refund it by hand.',
            data: {
              provider: 'wipay',
              transactionId: input.transactionId,
              payableType: input.payableType,
              payableId: input.payableId,
              currency,
              total: input.total,
              reason: 'currency',
            },
          },
        })
        .catch((e: unknown) =>
          this.host.logger.error(`Could not notify business ${input.businessId} of refused WiPay transaction ${input.transactionId}: ${e instanceof Error ? e.message : e}`),
        );
    }
    return {
      success: false,
      invoiceId: input.payableId,
      message: `WiPay takes ${(this.host.constructor as typeof PaymentsService).WIPAY_CURRENCY} only: this ${input.payableType} is in ${currency}, so the payment was not recorded`,
    };
  }

  /**
   * W10-WIPAY-KEY review SEC-W10WK-2 / WK-CR-1 (owner ruling D-105; the D-76
   * pattern of refuseWipayCurrency): the deploy transition. Until D-105 a
   * business with no WiPay setting of its own checked out into the platform's
   * WiPay account, and its success callbacks were keyed with the platform's
   * key. A checkout started before D-105 and paid after it is therefore proved
   * with the platform key (WIPAY_API_KEY, platformWipayKeyForTransition) for a
   * payable of a business that now has no key verifying it: the money sits in
   * the platform's account, not the business's. Nothing is recorded as money:
   * no Payment row, no posting, the invoice and the storefront order as they
   * were. The transaction's webhook_events row is kept, marked
   * `refused:platform-account` with the payable's business, so every
   * redelivery is a no-op, and the business is told once (a 'payment.refused'
   * notification, reason 'platform-account'). The payer is answered
   * { success: false }. It used to be a 400 'Invalid WiPay callback
   * signature' with only a log line, so nothing in the system recorded the
   * money (the review's repro: PC-11 at 332eed5c).
   *
   * Reconciliation (operator): the platform's WiPay account holds each such
   * payment; webhook_events rows with provider 'wipay' and event_type
   * 'refused:platform-account' name the transaction and the business, and the
   * business's notification carries the payable and the amount. They are
   * passed on or refunded by hand from the platform's WiPay account.
   *
   * Only a proof the platform key verifies over an amount this server asked
   * for on that payable reaches here (the platform key is the secret behind
   * it), and only for a business with no WiPay key of its own: a business
   * with its own key is checked against its own key alone. WiPay's proof
   * names no order_id, so which keyless payable such a success is kept
   * against is the caller's choice; it is kept once, settles nothing and only
   * names where the money went.
   */
   async refuseWipayPlatformAccount(input: {
    transactionId: string;
    payableType: 'invoice' | 'order';
    payableId: string;
    businessId: string;
    currency: string | null | undefined;
    total: number;
  }): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    const currency = normalizeCurrency(input.currency) || (this.host.constructor as typeof PaymentsService).WIPAY_CURRENCY;
    const fresh = await this.host.invoiceWorkflow.assertNewProviderEvent(
      'wipay',
      input.transactionId,
      WIPAY_PLATFORM_ACCOUNT_REFUSAL,
      input.businessId,
    );
    if (fresh) {
      this.host.logger.error(
        `WiPay transaction ${input.transactionId} for ${input.payableType} ${input.payableId} (business ${input.businessId}) ` +
          `not recorded: it was paid into the platform's WiPay account by a checkout started before D-105 (proved with ` +
          `WIPAY_API_KEY); reconcile it from the platform's WiPay account (webhook_events '${WIPAY_PLATFORM_ACCOUNT_REFUSAL}')`,
      );
      await this.host.prisma.client.notification
        .create({
          data: {
            businessId: input.businessId,
            type: 'payment.refused',
            title: 'WiPay payment not recorded',
            body:
              `WiPay reported a successful payment (transaction ${input.transactionId}) of ${currency} ` +
              `${Number(input.total).toFixed(2)} for ${input.payableType} ${input.payableId}. It was paid into the ` +
              "platform's WiPay account, not yours, by a checkout started before WiPay needed your own key, so it was " +
              'not recorded. Contact support to have it passed on to you or refunded, then record it by hand.',
            data: {
              provider: 'wipay',
              transactionId: input.transactionId,
              payableType: input.payableType,
              payableId: input.payableId,
              currency,
              total: input.total,
              reason: 'platform-account',
            },
          },
        })
        .catch((e: unknown) =>
          this.host.logger.error(
            `Could not notify business ${input.businessId} of WiPay platform-account transaction ${input.transactionId}: ${e instanceof Error ? e.message : e}`,
          ),
        );
    }
    return {
      success: false,
      invoiceId: input.payableId,
      message:
        `This payment was made into the platform's WiPay account, not the business's, so it was not recorded on this ` +
        `${input.payableType}; the business has been told`,
    };
  }

  /**
   * W3-VOID-PROVIDER-RACE (VN-08, the D-76 pattern): a verified WiPay success
   * for a VOID invoice records no money; its transaction is kept refused, the
   * owner is told once (refuseVoidInvoicePayment) and the payer is answered
   * { success: false }. `claimed`: this callback's own claim on the
   * transaction id is written (assertNewProviderEvent); before it, the
   * refusal only inserts its row (review SEC-VN08-1, D-76).
   */
   async refuseWipayForVoidInvoice(
    invoice: { id: string; businessId: string; currency: string },
    transactionId: string,
    total: number,
    claimed: boolean,
  ): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    await this.host.refuseVoidInvoicePayment({
      provider: 'wipay',
      providerPaymentId: transactionId,
      claimedEventId: claimed ? transactionId : undefined,
      invoiceId: invoice.id,
      businessId: invoice.businessId,
      amount: total,
      currency: invoice.currency,
    });
    return { success: false, invoiceId: invoice.id, message: 'This invoice is void, so the payment was not recorded' };
  }
}
