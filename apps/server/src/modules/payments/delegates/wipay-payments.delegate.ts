import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { BadRequestException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'crypto';
import { Prisma } from '@prisma/client';
import { securitySignals } from '../../../core/observability/security-signals';
import { normalizeCurrency } from '../../finance/posting.service';
import { fromCents, toCents } from '../../commerce/money';
import { WIPAY_CURRENCY, WIPAY_KEY_REQUIRED, platformWipayKeyForTransition, resolveWipayMerchant, wipayTakesCurrency } from '../../../core/connectors/implementations/wipay-merchant';
import { WIPAY_REQUESTED_PROVIDER, WIPAY_PLATFORM_ACCOUNT_REFUSAL, type WipayCallbackParams, type PaymentsHost } from './payments-helpers';

export type WipayPaymentsHost = PaymentsHost;

export class WipayPaymentsDelegate {
  constructor(private readonly host: WipayPaymentsHost) {}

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
    WipayPaymentsDelegate.assertWipayCurrency(invoice.currency, 'invoice');
    WipayPaymentsDelegate.assertWipayReturnUrl(returnUrl);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): the remainder net of payments and APPLIED credit notes,
    // the amount handleWipayCallback verifies WiPay's proof against.
    const due = await this.host.checkoutAmountOf(invoice);

    const { apiUrl, environment, developerId, accountNumber } = WipayPaymentsDelegate.wipayCheckoutTarget(invoice.business.metaData);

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
   * V1-05-PUB-PROVIDER-CALLBACKS (M35; owner ruling D-19) — WiPay's response
   * hash as WiPay's Transaction Response documentation defines it
   * (docs.wipayfinancial.com/payments-api/transaction-response; WiPay API
   * Documentation, wipaycaribbean.com/WiPay-API-Documentation.pdf): the MD5 of
   * transaction_id, the ORIGINAL total this server sent in the payment request
   * (two decimals; not the customer-facing total of the response) and the
   * merchant's API key, concatenated in that order with no separator.
   */
  static wipayResponseHash(transactionId: string, originalTotal: number, apiKey: string): string {
    return createHash('md5').update(`${transactionId}${originalTotal.toFixed(2)}${apiKey}`).digest('hex');
  }

  /**
   * The WiPay API key a callback is verified with: the key of the WiPay
   * account the business's checkout pays into, the business's own
   * (metaData.wipayApiKey). W10-WIPAY-KEY (D-105; SEC-V33-2, PC-11b): never
   * the platform's (WIPAY_API_KEY). A business with no WiPay setting of its
   * own used to check out into the platform's account and be verified by the
   * platform key, so a success proved by that shared key could be booked
   * against any such tenant's invoice or storefront order of the same total
   * (WiPay's proof names no order_id). Now the key that proves a success
   * names the business whose payable it may settle, invoice and storefront
   * order alike. Review V05-SEC-3: a business with its own WiPay account but
   * no key of its own gets null. Nothing configured is null: the callback is
   * refused, never checked against a default (WiPay's sandbox key is public).
   */
  static wipayApiKey(metaData: unknown): string | null {
    // Trial-N repair round 2 (G6RC-1) and D-105: the key of the business's own merchant (resolveWipayMerchant);
    // the gateway list, the checkouts and the connector read the same pair.
    return resolveWipayMerchant(metaData).apiKey;
  }

  /** D-69: the one currency a WiPay checkout is made in (wipay-merchant.ts holds the rule the storefront order door reads too). */
  static readonly WIPAY_CURRENCY = WIPAY_CURRENCY;

  static wipayTakesCurrency(currency: string | null | undefined): boolean {
    return wipayTakesCurrency(currency);
  }

  /**
   * D-69 (trial-N recheck G6ML-2): a WiPay checkout, invoice or storefront,
   * for an amount not in TTD is refused (400) before WiPay is called. The
   * checkouts send WiPay no currency, so a USD invoice or order was settled in
   * WiPay's default currency and booked as USD. Lifted only once WiPay's
   * currency parameter is verified from its documentation (D-19).
   */
  static assertWipayCurrency(currency: string | null | undefined, payable: 'invoice' | 'order'): void {
    if (WipayPaymentsDelegate.wipayTakesCurrency(currency)) return;
    throw new BadRequestException(
      `WiPay takes ${WipayPaymentsDelegate.WIPAY_CURRENCY} only: this ${payable} is in ${normalizeCurrency(currency) || 'no currency'}`,
    );
  }

  /**
   * Review V05-SEC-1: where a WiPay checkout goes and which merchant it names.
   * The API key is the secret behind the callback proof (wipayResponseHash),
   * so it never leaves this server: it used to be sent as developer_id, and so
   * reached the anonymous payer in the request echo (createWipayCheckout,
   * createStorePayment). developer_id is the merchant's WiPay account number;
   * a checkout with no account number configured is refused (400) before
   * WiPay is called.
   *
   * Trial-N review (NEW-1, D-19 fails closed): a checkout whose callback no key
   * can verify (wipayApiKey is null) is refused (400) before WiPay is called.
   * A business with its own WiPay account and only the platform's key started
   * a live checkout into its own account whose callback was always refused, so
   * the payer was charged and nothing was recorded. The keyless sandbox
   * checkout is gone with it: no key verifies a sandbox callback either (the
   * public sandbox key is never a default), so it could settle nothing.
   *
   * W10-WIPAY-KEY (D-105): a business with no WiPay key of its own is refused
   * with code WIPAY_KEY_REQUIRED, every checkout alike (pay link, generic
   * invoice, event ticket and storefront checkouts, createStorePayment). It
   * used to check out into the platform's account (WIPAY_API_KEY,
   * WIPAY_ACCOUNT_NUMBER), which tenants no longer share.
   */
  static wipayCheckoutTarget(metaData: unknown): {
    apiUrl: string;
    environment: 'live';
    developerId: string;
    accountNumber?: string;
  } {
    // Trial-N repair round 2 (G6RC-1): the key and the account are one merchant's, the business's own pair
    // (resolveWipayMerchant; D-105: never the platform's). A business with its own key and no account of its own is
    // refused here; it was sent to the platform's account, whose callback its own key then refused.
    const { apiKey, accountNumber } = resolveWipayMerchant(metaData);
    if (!apiKey) {
      throw new BadRequestException({
        code: WIPAY_KEY_REQUIRED,
        message: 'WiPay is not configured for this business: no WiPay API key to verify its payments',
      });
    }
    if (!accountNumber) {
      throw new BadRequestException('WiPay is not configured for this business: no WiPay account number');
    }
    return { apiUrl: 'https://tt.wipayfinancial.com/v1/gateway_live', environment: 'live', developerId: accountNumber, accountNumber };
  }

  /**
   * Review V05-SEC-3: WiPay hands its response, proof included, to the
   * checkout's return_url, so the invoice checkout's return URL must be on
   * one of the platform's public origins (PUBLIC_URL_ALLOWLIST, else
   * NEXT_PUBLIC_BASE_URL), as the Stripe checkout's success and cancel URLs
   * are; none configured refuses the checkout.
   */
  static assertWipayReturnUrl(returnUrl: string): void {
    const allowed = (process.env.PUBLIC_URL_ALLOWLIST || process.env.NEXT_PUBLIC_BASE_URL || '')
      .split(',').map((s) => s.trim()).filter(Boolean)
      .map((s) => (s.startsWith('http') ? s : `https://${s}`));
    if (allowed.length === 0) {
      throw new BadRequestException('Server misconfigured: no allowed return-URL origins set');
    }
    let parsed: URL;
    try {
      parsed = new URL(returnUrl);
    } catch (__nfErr) { logNonFatalError('payments.service', __nfErr);
      throw new BadRequestException('Invalid return URL');
    }
    const onAllowedOrigin =
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      allowed.some((a) => {
        try { return new URL(a).origin === parsed.origin; } catch (__nfErr) { logNonFatalError('payments.service', __nfErr); return false; }
      });
    if (!onAllowedOrigin) throw new BadRequestException('Invalid return URL');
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

  /** Whether `hash` is WiPay's keyed response hash for this transaction (constant-time compare). */
  static wipayProofVerifies(
    apiKey: string | null,
    transactionId: string | undefined,
    originalTotal: number,
    hash: unknown,
  ): boolean {
    if (!apiKey || !transactionId || typeof hash !== 'string' || !Number.isFinite(originalTotal)) return false;
    const expected = Buffer.from(WipayPaymentsDelegate.wipayResponseHash(transactionId, originalTotal, apiKey), 'utf8');
    const given = Buffer.from(hash.trim().toLowerCase(), 'utf8');
    return given.length === expected.length && timingSafeEqual(given, expected);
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
    const apiKey = WipayPaymentsDelegate.wipayApiKey(invoice ? invoice.business.metaData : order!.business.metaData);
    // The total this server sent WiPay for this payable (createWipayCheckout, createStorePayment).
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): for an invoice that is an amount a checkout of it asked for,
    // as kept when it asked (review SEC-CAP-1..3, CR-CAP-1: wipayRequestedInvoiceTotals), or the whole
    // total a checkout made before it asked for.
    const requestedTotals = invoice ? await this.host.wipayRequestedInvoiceTotals(invoice) : [Number(order!.total)];
    const requestedTotal = requestedTotals.find((t) => WipayPaymentsDelegate.wipayProofVerifies(apiKey, transaction_id, t, hash));
    if (requestedTotal === undefined) {
      // W10-WIPAY-KEY review SEC-W10WK-2 / WK-CR-1 (the D-105 deploy transition): a business with no WiPay key of
      // its own checked out into the platform's WiPay account until D-105. A success the platform key proves for
      // such a business's payable is WiPay's word that money reached the platform's account: it settles nothing,
      // and is kept refused and told (refuseWipayPlatformAccount) instead of a 400 that records nothing.
      const platformKey = apiKey ? null : platformWipayKeyForTransition();
      const platformTotal = platformKey
        ? requestedTotals.find((t) => WipayPaymentsDelegate.wipayProofVerifies(platformKey, transaction_id, t, hash))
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
    if (!WipayPaymentsDelegate.wipayTakesCurrency(payableCurrency)) {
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
        if (order.paymentStatus !== 'PAID' && this.host.storeOrderService) {
          // Trial-N review (G6ML-3): settled by WiPay (its deposit leg is PAYMENT_PROCESSOR, not CASH).
          await this.host.storeOrderService.updatePaymentStatus(order.id, 'PAID', transaction_id, 'wipay');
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
          `WiPay takes ${WipayPaymentsDelegate.WIPAY_CURRENCY} only (D-69) and the ${input.payableType} is in ${currency} (D-76)`,
      );
      await this.host.prisma.client.notification
        .create({
          data: {
            businessId: input.businessId,
            type: 'payment.refused',
            title: 'WiPay payment not recorded',
            body:
              `WiPay reported a successful payment (transaction ${input.transactionId}) for ${input.payableType} ` +
              `${input.payableId}, which is in ${currency}. WiPay takes ${WipayPaymentsDelegate.WIPAY_CURRENCY} only, so it ` +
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
      message: `WiPay takes ${WipayPaymentsDelegate.WIPAY_CURRENCY} only: this ${input.payableType} is in ${currency}, so the payment was not recorded`,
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
    const currency = normalizeCurrency(input.currency) || WipayPaymentsDelegate.WIPAY_CURRENCY;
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
