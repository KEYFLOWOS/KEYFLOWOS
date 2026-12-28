import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { LEVEL_RANK, rankOf } from '../../../core/authority/module-vocabulary';
import { redactSensitiveText } from '../../../core/security/redaction';
import { appliedCreditsOf, balanceOfStoredRows, creditAwareBalance, isCreditAwareShareableInvoiceStatus, ownTenantPayments } from '../../commerce/invoice-workflow.service';
import { normalizeCurrency } from '../../finance/posting.service';
import { readGettingPaid } from '@keyflow/shared';
import { WIPAY_CURRENCY, resolveWipayMerchant, wipayMerchantComplete, wipayTakesCurrency } from '../../../core/connectors/implementations/wipay-merchant';
import { paypalTakesCurrency } from '../paypal-currency';
import { paypalConfigured, storePaypalCredentials, storeStripeCredentials, stripeConfigured } from '../storefront-checkout-methods';
import { isClosedStorefrontOrder } from '../../site/store-order.service';
import { type GatewayInfo, type BareIdViewer, type PaymentsHost } from './payments-helpers';

export type PaymentsGatewaysCheckoutHost = PaymentsHost;

export class PaymentsGatewaysCheckoutDelegate {
  constructor(private readonly host: PaymentsGatewaysCheckoutHost) {}

  /**
   * P253 (FU-STORE-GATE-SIDE-DOORS, D-297/D-315): fail-closed check verifying
   * that `businessId` is on the unfiltered `store` legacy list before allowing
   * a `storefront_order` checkout session, without relying on the invariant
   * that an existing order places the business on the list.
   */
  async assertStoreCheckoutOffered(businessId: string): Promise<void> {
    const legacyModules = await Promise.resolve()
      .then(() => this.host.resolveLegacyModules().getLegacyModules(businessId))
      .catch((err: unknown) => {
        try {
          const errObj =
            err && typeof err === 'object' ? (err as { name?: unknown; code?: unknown; message?: unknown }) : null;
          const errName = err instanceof Error && typeof err.name === 'string' && err.name ? err.name : 'Error';
          const errCode =
            errObj && typeof errObj.code === 'string' && /^[A-Za-z0-9_.-]{1,32}$/.test(errObj.code)
              ? ` code=${errObj.code}`
              : '';
          const rawMsg =
            err instanceof Error && typeof err.message === 'string'
              ? err.message
              : typeof err === 'string'
                ? err
                : '';
          const lines = rawMsg.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          const summaryLine = lines.length > 0 ? lines[lines.length - 1] : '';
          const sanitized = redactSensitiveText(
            summaryLine.replace(/([a-z][a-z0-9+.-]*:\/\/)([^/\s@]+)@/gi, '$1***@'),
          )
            .replace(/[\r\n\t]+/g, ' ')
            .slice(0, 200);
          const suffix = sanitized ? `: ${sanitized}` : '';
          this.host.logger.warn(
            `Legacy modules read failed for storefront_order checkout business=${businessId} (${errName}${errCode}); failing closed to 403 STORE_CHECKOUT_NOT_OFFERED${suffix}`,
          );
        } catch (__nfErr) { logNonFatalError('payments.service', __nfErr);
          // Never turn a logging failure into a 500.
        }
        return [] as string[];
      });

    if (!Array.isArray(legacyModules) || !legacyModules.includes('store')) {
      throw new ForbiddenException({
        code: 'STORE_CHECKOUT_NOT_OFFERED',
        message: 'Online store checkout is not available for this business',
      });
    }
  }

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
    if (wipayMerchantComplete(resolveWipayMerchant(meta)) && wipayTakesCurrency(currency)) {
      gateways.push({
        id: 'wipay',
        name: 'WiPay',
        currencies: [WIPAY_CURRENCY],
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
   * The gateways an invoice of this business can be checked out through: the
   * pay link, the bare-id pay page and the generic invoice checkout.
   * `payableCurrency` is the payable's own currency (an invoice's); without
   * one, the business currency (D-13).
   *
   * W11-STORE-OWN-PAYMENT-KEYS: not the storefront's list (getStorefrontGateways,
   * D-138). This one still offers PayPal and Stripe on the platform env, alone
   * or mixed with a business's own keys (paypalConfigured, stripeConfigured):
   * unchanged by D-138, recorded as a deviation for an owner ruling.
   */
  async getAvailableGateways(businessId: string, payableCurrency?: string | null): Promise<GatewayInfo[]> {
    return this.host.listGateways(businessId, payableCurrency, 'invoice');
  }

  /**
   * W11-STORE-OWN-PAYMENT-KEYS (owner ruling D-138): the gateways a storefront
   * checkout of this business can name (GET /site/storefront/public/:slug/
   * gateways; the checkout gate StoreOrderService.createOrder reads the same
   * credentials). WiPay and the currency rules as getAvailableGateways; PayPal
   * and Stripe only with the business's own complete set in its settings
   * (storePaypalCredentials, storeStripeCredentials): the platform env never
   * stands in and is never mixed in.
   */
  async getStorefrontGateways(businessId: string, payableCurrency?: string | null): Promise<GatewayInfo[]> {
    return this.host.listGateways(businessId, payableCurrency, 'storefront');
  }

  /**
   * KF-REVENUE-AUTH-PROJECTION-001 (G5): the public pay page's post-payment
   * poll. This returned every Payment row (reference, notes, evidence URL,
   * who recorded it) to anyone holding an invoice id. It now returns exactly
   * `{ status, paid, remaining, currency, lastPaymentAt }`, computed from the
   * canonical balance — PENDING and FAILED rows contribute nothing and no
   * row-shaped data leaves the server.
   *
   * Review (ST-3): the same shareable gate as the public invoice view. A
   * DRAFT or VOID id answered 200 with its status and full total while an
   * unknown id answered 404 — the distinction and the amount were both new
   * disclosures (main answered `[]` for either). Non-shareable now answers
   * exactly like unknown.
   *
   * D-379 (clarifies D-374; V1-46b ST-1 before it): and so does any invoice
   * for an anonymous or non-member caller, live link or not
   * (assertBareIdInvoiceOpen). The pay page polls the token route
   * (getInvoicePaymentStatusByToken), which serves the same five keys.
   */
  async getInvoicePaymentStatus(invoiceId: string, viewer?: BareIdViewer): Promise<{
    status: string;
    paid: number;
    remaining: number;
    currency: string;
    lastPaymentAt: Date | null;
    credited?: number;
  }> {
    await this.host.assertBareIdInvoiceOpen(invoiceId, viewer);
    return this.host.invoicePaymentStatus(invoiceId);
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
}
