import { logNonFatalError } from '../../../core/observability/non-fatal-error';
import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { normalizeCurrency } from '../../finance/posting.service';
import { toCents } from '../../commerce/money';
import { WIPAY_CURRENCY, WIPAY_KEY_REQUIRED, resolveWipayMerchant, wipayTakesCurrency } from '../../../core/connectors/implementations/wipay-merchant';
import { WIPAY_PLATFORM_ACCOUNT_REFUSAL, type PaymentsHost } from './payments-helpers';

export type WipayPaymentsHost = PaymentsHost;

export class WipayPaymentsDelegate {
  constructor(private readonly host: WipayPaymentsHost) {}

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
