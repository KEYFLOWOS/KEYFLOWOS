import { logNonFatalError } from '../../core/observability/non-fatal-error';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { createHash, timingSafeEqual } from 'crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { securitySignals } from '../../core/observability/security-signals';
import { redactSensitiveText } from '../../core/security/redaction';
import { isLostTransactionConflict } from '../../core/prisma/transaction-conflict';
import { LEVEL_RANK, rankOf } from '../../core/authority/module-vocabulary';
import { CommerceService } from '../commerce/commerce.service';
import { InvoiceWorkflowService, appliedCreditsOf, balanceOfStoredRows, creditAwareBalance, isCreditAwareShareableInvoiceStatus, type CreditAwareBalance } from '../commerce/invoice-workflow.service';
import { RevenuePostingService } from '../finance/revenue-posting.service';
import { normalizeCurrency } from '../finance/posting.service';
import { fromCents, subtractMoney, toCents } from '../commerce/money';
import { WiPayConnector } from '../../core/connectors/implementations/wipay.connector';
import { WIPAY_CURRENCY, WIPAY_KEY_REQUIRED, platformWipayKeyForTransition, resolveWipayMerchant, wipayTakesCurrency } from '../../core/connectors/implementations/wipay-merchant';
import { PayPalConnector } from '../../core/connectors/implementations/paypal.connector';
import { paypalCurrencyRefusal, paypalTakesCurrency } from './paypal-currency';
import { storePaypalCredentials, storeStripeCredentials, storefrontMethodNotOffered } from './storefront-checkout-methods';
import { StripeConnector } from '../../core/connectors/implementations/stripe.connector';
import { LegacyModulesService } from '../../core/identity/legacy-modules.service';
import { STORE_ORDER_PORT, type StoreOrderPort } from '../../core/ports/store-order.port';
import { CheckoutPaymentIntent, Client, OrdersController } from '@paypal/paypal-server-sdk';
import { PaymentsStripeDelegate } from './delegates/payments-stripe.delegate';

import { PaymentsPaypalDelegate } from './delegates/payments-paypal.delegate';
import { PaymentsCheckoutRoutingDelegate } from './delegates/payments-checkout-routing.delegate';


export interface WipayCallbackParams {
  transaction_id?: string;
  order_id?: string;
  status?: string;
  total?: string;
  hash?: string;
}

export interface GatewayInfo {
  id: string;
  name: string;
  currencies: string[];
}

/** What a provider webhook answers. */
/** The optionally authenticated caller of a bare-id route (req.user, when AuthMiddleware attached one). */
export type BareIdViewer = { id?: string; role?: string } | null | undefined;

export type WebhookAck = { ok: true; received?: boolean; processed?: string };

/**
 * The credentials a PayPal webhook is verified with (resolvePaypalBusinessCreds). W11-STORE-OWN-PAYMENT-KEYS (D-138):
 * `storefrontBusinessId` is set when the resource names a storefront order: the values are then that store's own (or
 * null), and verifyPaypalSignature takes none of them from the platform env.
 */
export type PaypalWebhookCredentials = {
  clientId: string | null;
  clientSecret: string | null;
  webhookId: string | null;
  /** W11-STORE-OWN-PAYMENT-KEYS review (SEC-W11OPK-1): the business whose own settings these values are. */
  businessId: string;
  storefrontBusinessId?: string;
};

/**
 * W11-STORE-OWN-PAYMENT-KEYS review (SEC-W11OPK-1): the PayPal app a webhook was verified with. `businessId` is the
 * business whose own PayPal settings verified it (resolvePaypalBusinessCreds), or null for the platform's app (the
 * env). `store` is set when that business is a storefront order's store, verified with its own complete set only
 * (D-138). Every capture the event carries is settled only for what that app may settle: a storefront order of that
 * store (maybeCompleteStorefrontOrder), an invoice whose business takes PayPal with that app (paypalAppOfInvoice).
 */
export type PaypalVerifier = { businessId: string | null; store: boolean };

/** The platform's PayPal app (the env): what a direct call of the capture processors stands for, as before. */
export const PLATFORM_PAYPAL_VERIFIER: PaypalVerifier = Object.freeze({ businessId: null, store: false });

/**
 * The business's own PayPal settings, as a PayPal webhook naming one of its invoices is verified with them
 * (resolvePaypalBusinessCreds): each of the three values it saved, or null when it saved none of them (the platform's
 * app then verifies, and is the app its invoice pay link takes PayPal with: paypalConfigured, as built).
 */
export function ownPaypalSettings(meta: unknown): { clientId: string | null; clientSecret: string | null; webhookId: string | null } | null {
  const m = (meta as Record<string, any> | null) ?? {};
  const clientId = (m.paypalClientId as string | undefined) || null;
  const clientSecret = (m.paypalClientSecret as string | undefined) || null;
  const webhookId = (m.paypalWebhookId as string | undefined) || null;
  return clientId || clientSecret || webhookId ? { clientId, clientSecret, webhookId } : null;
}

/**
 * PR210-PAYPAL-STORE-REFUND: the PayPal events whose resource is a refund (a capture refunded, or reversed by a
 * dispute). It names the capture it returns only through supplementary_data.related_ids.capture_id or its 'up' link
 * (paypalRefundedCaptureId), not through custom_id / invoice_id as a capture does.
 */
export const PAYPAL_REFUND_EVENTS = new Set(['PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED']);

/** The capture a PayPal refund resource returns: supplementary_data.related_ids.capture_id, else its 'up' link's last segment. */
export function paypalRefundedCaptureId(resource: unknown): string | undefined {
  const refund = resource as
    | { supplementary_data?: { related_ids?: { capture_id?: unknown } }; links?: Array<{ rel?: unknown; href?: unknown } | null> }
    | null
    | undefined;
  const up = Array.isArray(refund?.links) ? refund.links.find((l) => l?.rel === 'up') : undefined;
  const captureId = refund?.supplementary_data?.related_ids?.capture_id || (typeof up?.href === 'string' ? up.href.split('/').pop() : undefined);
  return typeof captureId === 'string' && captureId ? captureId : undefined;
}

/**
 * W11-STORE-OWN-PAYMENT-KEYS (D-138): the credentials a PayPal webhook of a store's storefront order is verified with:
 * the store's own complete pair and its own webhook id, each null when the store has not saved it (verifyPaypalSignature
 * then refuses before any request), never one of the platform's (storefrontBusinessId makes the check store-only).
 */
export function storefrontPaypalCredentials(businessId: string, meta: unknown): PaypalWebhookCredentials {
  const own = storePaypalCredentials(meta);
  return {
    clientId: own?.clientId ?? null,
    clientSecret: own?.clientSecret ?? null,
    webhookId: own?.webhookId ?? null,
    businessId,
    storefrontBusinessId: businessId,
  };
}

/**
 * V1-15c review (SEC-V15C-2, CR-V15C-1): the aborts of a payment transaction
 * that a second attempt can get past (P2028: the transaction expired or was
 * closed, typically behind a lock; P2034: a write conflict or deadlock), and
 * how many attempts recording a completed PayPal capture makes.
 */
export const TRANSIENT_TX_ABORTS = new Set(['P2028', 'P2034']);

export const PAYPAL_CAPTURE_RECORD_ATTEMPTS = 3;

/**
 * W11-TRANSIENT-CONFLICT (F-37): whether a PayPal capture recording abort is
 * transient and worth retrying — either a Prisma transaction abort code
 * (`P2028`, `P2034`) or a deadlock / serialization failure recognized by
 * `isLostTransactionConflict` (including no-code `@prisma/adapter-pg` 40P01
 * deadlocks and `P2010` raw-query wrappers).
 */
export function isTransientPaymentAbort(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return (typeof code === 'string' && TRANSIENT_TX_ABORTS.has(code)) || isLostTransactionConflict(err);
}

/**
 * V1-29c-REFUND-WRITE-DOOR — the payment a provider refund refunds, and the
 * refund row the door writes for it.
 */
export type RefundOriginal = {
  id: string;
  providerPaymentId: string;
  invoiceId: string;
  businessId: string;
  currency: string;
  amount: number | { toNumber(): number };
};

export type ProviderRefund = { providerPaymentId: string; provider: string; currency: string; notes: string | null };

/**
 * V1-29c (BR-08): the id of a Stripe refund row recorded from a
 * charge.refunded event without refunds.data, which carries only the
 * charge's cumulative amount_refunded:
 * re_synth_<original Payment.id>_<charge>_<amount_refunded> (re_synth_<charge>
 * before V1-29c). Review SEC-V29C-3: the id names the payment it refunds
 * (a server-built id no tenant can guess), so a row another tenant writes for
 * the same charge id never takes the id of this tenant's refund; a refund id
 * a provider event supplies with this prefix is refused.
 */
export const SYNTHETIC_REFUND_ID_PREFIX = 're_synth_';

/** The providerPaymentId prefix of a manual refund row (CommerceService.markPaymentRefunded). */
export const MANUAL_REFUND_ID_PREFIX = 'manual_refund_';

/**
 * FOLLOW3-A3-REFUND-DOOR-TENANCY: the providerPaymentId prefix of every
 * hand-recorded payment (CommerceService.recordPayment: the manual payment
 * route, KEY processPayment, the evidence confirm, mark-paid).
 */
export const MANUAL_PAYMENT_ID_PREFIX = 'manual_';

/**
 * R0-20c: the Stripe event types the door records as a payment of an invoice or a storefront order.
 * R0-20c review (SEC-R020C-2): checkout.session.async_payment_succeeded is the one that settles a
 * session completed with a delayed payment method (payment_status 'unpaid'), so it is bound too.
 */
export const STRIPE_PAYMENT_EVENTS = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'charge.succeeded',
  'payment_intent.succeeded',
]);

/**
 * W1F-STORE-STRIPE-R0 (D-196, D-138): the Stripe refund event types handled by
 * the door. Platform-signed refund events never refund or mutate a storefront
 * order; store-signed refund events verify against the store's own webhook
 * secret and map directly to their storefront order.
 */
export const STRIPE_REFUND_EVENTS = new Set([
  'charge.refunded',
  'refund.created',
  'charge.refund.updated',
]);

/**
 * R0-20c-STRIPE-DOOR-BINDING (review SEC-R020B-2, as the legacy route's
 * SEC-R020B-3): the webhook_events provider under which the door keeps a
 * payment event it refused, one row per Stripe event id (a retry adds none),
 * with the business of the invoice or order it named and `<type>:<reason>` as
 * its event type. It is not the door's dedupe claim (provider 'stripe').
 */
export const STRIPE_REFUSED_PROVIDER = 'stripe-refused';

/**
 * R0-20d (W3-STRIPE-LEGACY-BINDING; R0-20b review SEC-R020B-3): the label the
 * deprecated POST /webhooks/stripe keeps its refused payment events under.
 * That route has no binding of its own any more: it hands its verified event
 * to handleStripeWebhook with this label, so the door's binding is the only
 * one and each endpoint still keeps its own refusal row for an event.
 */
export const STRIPE_LEGACY_REFUSED_PROVIDER = 'stripe-legacy-refused';

/** R0-20d: the webhook_events provider a refused Stripe payment event is kept under, by endpoint. */
export type StripeRefusedProvider = typeof STRIPE_REFUSED_PROVIDER | typeof STRIPE_LEGACY_REFUSED_PROVIDER;

/**
 * W5-CREDIT-AWARE-PAY review (SEC-CAP-1, SEC-CAP-2, SEC-CAP-3, CR-CAP-1; D-13,
 * D-19): the webhook_events provider under which createWipayCheckout keeps,
 * before WiPay is called, each amount it asked WiPay for on an invoice: one
 * row per invoice and amount (`<invoiceId>:<integer cents>`, event type
 * 'requested'), with the invoice's business. WiPay's proof binds the amount
 * this server requested, and the remainder an invoice checkout asks for moves
 * with the invoice; so handleWipayCallback verifies against these kept
 * amounts, never against a remainder worked out again when the callback
 * arrives. It is not a dedupe claim (provider 'wipay').
 */
export const WIPAY_REQUESTED_PROVIDER = 'wipay-requested';

/** R0-20c: the fields of a Stripe session, charge or payment intent the door's binding reads. */
export type StripePaymentObject = {
  metadata?: Record<string, unknown> | null;
  client_reference_id?: unknown;
  amount_total?: unknown;
  amount_received?: unknown;
  amount?: unknown;
  currency?: unknown;
  payment_link?: unknown;
};

/**
 * R0-20c review (SEC-R020C-2): whether a Checkout Session has taken its money.
 * A session completed with a delayed payment method arrives with payment_status
 * 'unpaid' (the money is due, not taken) and is settled later by
 * checkout.session.async_payment_succeeded ('paid') or failed by
 * checkout.session.async_payment_failed. Stripe always sends payment_status on
 * a session; a charge or payment intent event carries none and is taken by its
 * type (succeeded).
 */
export function stripeSessionTookMoney(obj: { payment_status?: unknown } | null | undefined): boolean {
  return obj?.payment_status === undefined || obj.payment_status === 'paid';
}

/**
 * W3-VOID-PROVIDER-RACE (VN-08; the D-76 `refused:<reason>` mark): the event
 * type a provider delivery's webhook_events row is kept under when its
 * payment was not recorded because the invoice is VOID.
 */
export const INVOICE_VOID_REFUSAL = 'refused:invoice_void';

/**
 * W10-WIPAY-KEY review SEC-W10WK-2 / WK-CR-1 (owner ruling D-105; the D-76
 * `refused:<reason>` mark): the event type a WiPay transaction's
 * webhook_events row is kept under when its success was paid into the
 * platform's WiPay account (a checkout started before D-105) and so was not
 * recorded on the business's payable (refuseWipayPlatformAccount).
 */
export const WIPAY_PLATFORM_ACCOUNT_REFUSAL = 'refused:platform-account';

/**
 * W3-VOID-PROVIDER-RACE review CR-VPR-1: createRefundWithPostingByInvoice's
 * answer when it recorded nothing because the invoice is VOID and holds no
 * payment the refund returns (its capture was refused, VN-08).
 */
export const VOID_INVOICE_NOTHING_TO_REFUND = 'void_invoice_nothing_to_refund' as const;

/**
 * PR210-PAYPAL-STORE-REFUND review (COR-PR210-2; owner ruling D-121): the
 * webhook_events provider under which a PayPal refund of a store order's door
 * payment is kept when it is the refund the owner already recorded by hand
 * (the D-121 fulfil refund door, which calls no provider: the owner then makes
 * the refund in PayPal, and PayPal's notice of it arrives). One row per PayPal
 * refund id (the unique (provider, providerEventId) key), its business the
 * store's, and its event type `paired:<the hand-recorded refund row's id>`
 * (paypalPairedWith), so each hand-recorded refund stands for one PayPal refund
 * and the notice's redelivery or resend is the same refund. It is not a
 * delivery's dedupe claim (provider 'paypal').
 */
export const PAYPAL_REFUND_PAIRED_PROVIDER = 'paypal-refund-paired';

export const paypalPairedWith = (handRefundId: string) => `paired:${handRefundId}`;

/**
 * W11-LOAD-SENSITIVE-TESTS (MR-02 / MR-03): provider payment and refund posting
 * transactions lock the invoice row, record the Payment row, and post or
 * reverse ledger entries (a completing refund reverses both the original
 * payment posting and prior partial refund postings inside one commit). Under
 * load or against a remote database that can exceed Prisma's 5 s interactive
 * transaction default and abort a genuine payment or refund ("Transaction
 * already closed"). Matches CommerceService's RECORD_PAYMENT_TX_OPTIONS.
 */
export const PAYMENT_POSTING_TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;

@Injectable()
export class PaymentsService {
  public readonly logger = new Logger(PaymentsService.name);

  constructor(
    @Inject(PrismaService) public readonly prisma: PrismaService,
    @Inject(CommerceService) public readonly commerceService: CommerceService,
    @Inject(InvoiceWorkflowService) public readonly invoiceWorkflow: InvoiceWorkflowService,
    @Inject(RevenuePostingService) private readonly revenuePosting: RevenuePostingService,
    @Optional() @Inject(WiPayConnector) private readonly wipayConnector?: WiPayConnector,
    @Optional() @Inject(PayPalConnector) public readonly paypalConnector?: PayPalConnector,
    @Optional() @Inject(STORE_ORDER_PORT) private readonly injectedStoreOrderService?: StoreOrderPort,
    // FOLLOW3-A3 (D-56): the provider read that binds a platform-signed refund to its business.
    @Optional() @Inject(StripeConnector) public readonly stripeConnector?: StripeConnector,
    // P253 (FU-STORE-GATE-SIDE-DOORS, D-297/D-315): direct store-module legacy gate for storefront_order checkouts.
    @Optional() @Inject(LegacyModulesService) private readonly legacyModules?: LegacyModulesService,
    @Inject(ModuleRef) private readonly moduleRef?: ModuleRef,
  ) {}

  private _paypalDelegate?: PaymentsPaypalDelegate;
  private _checkoutRoutingDelegate?: PaymentsCheckoutRoutingDelegate;

  private _stripeDelegate?: PaymentsStripeDelegate;

  private cachedStoreOrderService?: StoreOrderPort;

  public async resolveStoreOrderService(): Promise<StoreOrderPort | undefined> {
    if (this.injectedStoreOrderService) return this.injectedStoreOrderService;
    if (this.cachedStoreOrderService) return this.cachedStoreOrderService;
    if (!this.moduleRef) return undefined;
    try {
      const viaPort = this.moduleRef.get<StoreOrderPort>(STORE_ORDER_PORT, { strict: false });
      if (viaPort) {
        this.cachedStoreOrderService = viaPort;
        return viaPort;
      }
    } catch (err) {
      void err; // Fall through to concrete class lookup for isolated TestingModules.
    }
    try {
      const { StoreOrderService } = await import('../site/store-order.service');
      const viaClass = this.moduleRef.get<StoreOrderPort>(StoreOrderService, { strict: false });
      if (viaClass) {
        this.cachedStoreOrderService = viaClass;
        return viaClass;
      }
    } catch (err) {
      void err;
    }
    return undefined;
  }

  private resolveLegacyModules(): LegacyModulesService {
    return this.legacyModules ?? new LegacyModulesService(this.prisma);
  }

  /**
   * P253 (FU-STORE-GATE-SIDE-DOORS, D-297/D-315): fail-closed check verifying
   * that `businessId` is on the unfiltered `store` legacy list before allowing
   * a `storefront_order` checkout session, without relying on the invariant
   * that an existing order places the business on the list.
   */
  public async assertStoreCheckoutOffered(businessId: string): Promise<void> {
    const legacyModules = await Promise.resolve()
      .then(() => this.resolveLegacyModules().getLegacyModules(businessId))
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
          this.logger.warn(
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

  /**
   * FIN2 — single tx wrapper for SUCCESSFUL provider payments. Persists
   * the Payment row and posts the deposit-side ledger entries together;
   * returns the created row so callers can keep their existing logging.
   * Idempotency on (Payment, id, payment_recorded) means replay is safe.
   *
   * W3-VOID-PROVIDER-RACE (VN-08; review SEC-V82-1 / CR-B1-1): every provider
   * settlement door (the Stripe charge / session webhook, the PayPal capture
   * webhook, the WiPay callback, capturePaypalOrder) records here, so here the
   * payment takes the invoice row lock (lockInvoice, the lock
   * InvoiceWorkflowService.transition holds while a void decides) and reads the
   * status under it. A void that holds the lock is waited for; a payment the
   * lock finds the invoice VOID for is not written and null is returned (the
   * caller keeps the event refused and tells the owner: refuseVoidInvoicePayment,
   * the D-76 pattern). A void that comes after waits for this commit and then
   * finds the money received (D-14: refund first). The insert's own foreign-key
   * check (FOR KEY SHARE) was never blocked by the void's FOR NO KEY UPDATE.
   */
  public async createPaymentWithPosting(data: Prisma.PaymentUncheckedCreateInput) {
    return this.prisma.client.$transaction(async (tx) => {
      await PaymentsService.lockInvoice(tx as unknown as Prisma.TransactionClient, data.invoiceId);
      const invoice = await tx.invoice.findUnique({ where: { id: data.invoiceId }, select: { status: true } });
      if (invoice?.status === 'VOID') return null;
      const created = await tx.payment.create({ data });
      if (created.status === 'SUCCESSFUL') {
        await this.revenuePosting.onPaymentRecorded(created.id, {
          tx: tx as unknown as Prisma.TransactionClient,
        });
      }
      return created;
    }, PAYMENT_POSTING_TX_OPTIONS);
  }

  /**
   * W3-VOID-PROVIDER-RACE (VN-08), the pattern owner ruling D-76 set for a
   * WiPay success the invoice cannot take: a provider reported a successful
   * payment for an invoice that is VOID (voided before the payment arrived, or
   * while the door waited on its lock). Nothing is recorded as money on it: no
   * Payment row, no posting, no reconcile, no payment-received event. The
   * delivery's webhook_events row (the claim its door made: Stripe's or
   * PayPal's event id, WiPay's transaction id; capturePaypalOrder, which has
   * none, keeps one under its capture id) is kept, marked
   * `refused:invoice_void` with the invoice's business, so every redelivery
   * is a no-op (keepInvoiceVoidRefusal: never another business's row, review
   * SEC-VN08-1); and the business is told once per payment (a
   * 'payment.refused' notification) to refund it or record it by hand. Best
   * effort: a failure here is logged and the refusal stands.
   */
  public async refuseVoidInvoicePayment(input: {
    provider: 'stripe' | 'paypal' | 'wipay';
    providerPaymentId: string;
    /**
     * The webhook_events id this delivery's own dedupe claim wrote
     * (assertNewProviderEvent returned true for it); absent when the delivery
     * claimed none, and the refusal is then kept under the payment's id.
     */
    claimedEventId?: string;
    invoiceId: string;
    businessId: string;
    amount: number;
    currency: string;
  }): Promise<void> {
    const label = { stripe: 'Stripe', paypal: 'PayPal', wipay: 'WiPay' }[input.provider];
    const currency = normalizeCurrency(input.currency) || input.currency;
    this.logger.error(
      `${label} payment ${input.providerPaymentId} for invoice ${input.invoiceId} not recorded: the invoice is VOID (VN-08, D-76 pattern)`,
    );
    await this.keepInvoiceVoidRefusal({
      provider: input.provider,
      claimedEventId: input.claimedEventId,
      key: input.providerPaymentId,
      businessId: input.businessId,
      label,
    });
    try {
      // Told once per payment: capturePaypalOrder and PayPal's own capture webhook refuse the same capture.
      const told = await this.prisma.client.notification.findFirst({
        where: {
          businessId: input.businessId,
          type: 'payment.refused',
          AND: [
            { data: { path: ['provider'], equals: input.provider } },
            { data: { path: ['transactionId'], equals: input.providerPaymentId } },
          ],
        },
        select: { id: true },
      });
      if (told) return;
      await this.prisma.client.notification.create({
        data: {
          businessId: input.businessId,
          type: 'payment.refused',
          title: `${label} payment not recorded`,
          body:
            `${label} reported a successful payment (${input.providerPaymentId}) of ${currency} ${Number(input.amount).toFixed(2)} ` +
            `for invoice ${input.invoiceId}, which is void, so it was not recorded. Check the payment in your ${label} ` +
            'account and refund it or record it by hand.',
          data: {
            provider: input.provider,
            transactionId: input.providerPaymentId,
            payableType: 'invoice',
            payableId: input.invoiceId,
            currency,
            amount: Number(input.amount),
            reason: 'invoice_void',
          },
        },
      });
    } catch (e: unknown) {
      this.logger.error(
        `Could not notify business ${input.businessId} of refused ${label} payment ${input.providerPaymentId}: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  /**
   * W3-VOID-PROVIDER-RACE review SEC-VN08-1 (owner ruling D-76: a refusal is
   * kept insert-only, as refuseWipayCurrency and refuseStripePaymentEvent
   * keep theirs): the webhook_events row a VOID-invoice refusal is kept as,
   * never another business's. `claimedEventId` is the row this delivery's own
   * dedupe claim wrote: it is re-marked `refused:invoice_void` with the
   * invoice's business, and only while it names no business or that one. A
   * delivery that claimed nothing (the WiPay refusal before the claim, a
   * Stripe or PayPal event with no event id, capturePaypalOrder) only inserts
   * its row under `key`. A row already there under that key (this payment's
   * earlier refusal, or another business's delivery: the key is the caller's
   * choice, a WiPay transaction id hashed with the business's own key or a
   * Stripe object id signed with its own secret) is left exactly as it was.
   * Best effort: a failure is logged and the refusal stands.
   */
  public async keepInvoiceVoidRefusal(input: {
    provider: 'stripe' | 'paypal' | 'wipay';
    claimedEventId?: string;
    key: string;
    businessId: string;
    label: string;
  }): Promise<void> {
    const mark = { eventType: INVOICE_VOID_REFUSAL, businessId: input.businessId };
    const providerEventId = input.claimedEventId ?? input.key;
    try {
      if (input.claimedEventId) {
        const kept = await this.prisma.client.webhookEvent.updateMany({
          where: {
            provider: input.provider,
            providerEventId: input.claimedEventId,
            OR: [{ businessId: null }, { businessId: input.businessId }],
          },
          data: mark,
        });
        if (kept.count > 0) return;
      }
      await this.prisma.client.webhookEvent.create({ data: { provider: input.provider, providerEventId, ...mark } });
    } catch (e: unknown) {
      // P2002: a row is already kept under this key; whichever business holds it, it is not rewritten.
      if ((e as { code?: string } | null)?.code !== 'P2002') {
        this.logger.error(`Refusal of ${input.label} ${providerEventId} could not be kept: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  /**
   * V1-29c — the row lock every money write on an invoice takes
   * (CommerceService.lockInvoiceForPayment: payments, manual refunds), so a
   * provider refund's dedupe and amount are read with every refund of the
   * invoice committed before it, and two deliveries of one refund (or a
   * charge.refunded and the refund.created of the same refund) are one after
   * the other, never side by side.
   */
  private static async lockInvoice(tx: Prisma.TransactionClient, invoiceId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${invoiceId} FOR NO KEY UPDATE`;
  }

  /**
   * FIN2 — single tx wrapper for provider refunds. Records the negative
   * Payment row tagged REFUNDED and posts the refund in one commit.
   *
   * V1-29c-REFUND-WRITE-DOOR: under the invoice lock, the refund is deduped
   * on its id inside the transaction, `amountToRecord` says how much of it is
   * not recorded yet (0: nothing is written), the row carries reference = the
   * original's providerPaymentId (the link V1-29's readers match exactly,
   * SEC-V29-1), and RevenuePostingService.onPaymentRefunded posts the amount
   * refunded, not the whole payment (BR-07).
   *
   * Review SEC-V29C-2: never more than what is left of the payment
   * (leftToRefundCents: its amount less every refund row linked to it, the
   * manual refund's included), so a refund another door already recorded
   * (a manual refund, then the provider's event for the same money) is not
   * recorded twice, whichever arrives first: the manual refund answers 409
   * in the other order (CommerceService.refundableOf).
   *
   * W10-REFUND-CHARGE-DOOR review SEC-RCD-1 (R0-PL-07, R0-CMF2 ST-R011-2,
   * D-90): `refunder` is the person (or KEY, its SYSTEM actor) who made the
   * refund through PaymentsOpsService.refundCharge, named as the manual
   * refund door names it: on the refund row's recordedBy, on the reversal or
   * refund posting's createdById, and on one FINANCE payment_refunded feed
   * row written through `tx` (auditInTransaction), so it commits with the
   * refund, and a failed insert rolls the recording back (refundCharge logs
   * it and the provider's refund event records the refund). A provider
   * event names no refunder and passes none: unchanged.
   *
   * W11-KEY-REFUND-INITIATED-BY (D-90, SEC-W7KMP-1): `refunder.initiatedBy`
   * is the member KEY's refund ran for, handed to onPaymentRefunded, which
   * keeps it as data.initiatedBy on that feed row beside a SYSTEM refunder
   * only. It names nobody on the row or the posting: KEY stays the refunder.
   */
  public async createRefundWithPosting(
    original: RefundOriginal,
    refund: ProviderRefund,
    amountToRecord: (tx: Prisma.TransactionClient) => Promise<number>,
    alsoLinkedBy: string[] = [],
    refunder?: { actorId: string | null; initiatedBy?: string | null },
    /**
     * PR210-PAYPAL-STORE-REFUND review (COR-PR210-1): what else the recorded refund changes, in this transaction (the
     * refunded store order: StoreOrderService.recordProviderRefundOnOrder), so it commits with the refund or not at all.
     */
    onRecorded?: (tx: Prisma.TransactionClient, amount: number) => Promise<void>,
  ) {
    return this.prisma.client.$transaction(async (tx) => {
      const txClient = tx as unknown as Prisma.TransactionClient;
      await PaymentsService.lockInvoice(txClient, original.invoiceId);
      const recorded = await tx.payment.findUnique({
        where: { providerPaymentId: refund.providerPaymentId },
        select: { id: true },
      });
      if (recorded) return null;
      const amount = this.cappedAtWhatIsLeft(
        await amountToRecord(txClient),
        await PaymentsService.leftToRefundCents(txClient, original, alsoLinkedBy),
        original,
        refund,
      );
      if (!(toCents(amount) > 0)) return null;
      const created = await tx.payment.create({
        data: {
          provider: refund.provider,
          providerPaymentId: refund.providerPaymentId,
          amount: subtractMoney(0, amount),
          currency: refund.currency,
          status: 'REFUNDED',
          invoiceId: original.invoiceId,
          businessId: original.businessId,
          reference: original.providerPaymentId,
          notes: refund.notes,
          // SEC-RCD-1 (R0-PL-07): the refunder refundCharge names.
          ...(refunder ? { recordedBy: refunder.actorId } : {}),
        },
      });
      await this.revenuePosting.onPaymentRefunded(original.id, {
        tx: txClient,
        refund: { paymentId: created.id, amount },
        // SEC-RCD-1 (R0-PL-07, R0-CMF2): the posting and its feed row name the refunder, in this transaction.
        ...(refunder ? { createdById: refunder.actorId, auditInTransaction: true } : {}),
        // W11-KEY-REFUND-INITIATED-BY (D-90, SEC-W7KMP-1): the member KEY's refund ran for, audit data only.
        ...(refunder?.initiatedBy ? { initiatedBy: refunder.initiatedBy } : {}),
      });
      if (onRecorded) await onRecorded(txClient, amount);
      return created;
    }, PAYMENT_POSTING_TX_OPTIONS);
  }

  /**
   * V1-29c review (SEC-V29C-2): what is left of `original` to refund, in
   * cents (0 or less: nothing), read under the invoice lock: its amount less
   * every negative REFUNDED row of its invoice and tenant linked to it, by
   * reference = its providerPaymentId (the manual refund, payments-ops
   * refundCharge and the provider refund door all link so) or by
   * `alsoLinkedBy` (the Stripe charge id, the reference Stripe refund rows
   * carried before V1-29c).
   */
  private static async leftToRefundCents(
    tx: Prisma.TransactionClient,
    original: RefundOriginal,
    alsoLinkedBy: string[],
  ): Promise<number> {
    const rows = await tx.payment.findMany({
      where: {
        businessId: original.businessId,
        invoiceId: original.invoiceId,
        status: 'REFUNDED',
        amount: { lt: 0 },
        reference: { in: [original.providerPaymentId, ...alsoLinkedBy] },
      },
      select: { amount: true },
    });
    const refunded = rows.reduce((s, r) => s + Math.abs(toCents(Number(r.amount))), 0);
    return toCents(Number(original.amount)) - refunded;
  }

  /** V1-29c review (SEC-V29C-2): `amount`, never more than `leftCents`; a cut is logged. */
  private cappedAtWhatIsLeft(amount: number, leftCents: number, original: RefundOriginal, refund: ProviderRefund): number {
    const wanted = toCents(amount);
    if (!(wanted > 0)) return 0;
    const cents = Math.min(wanted, Math.max(leftCents, 0));
    if (cents < wanted) {
      this.logger.warn(
        `${refund.provider} refund ${refund.providerPaymentId} of ${fromCents(wanted)} exceeds what is left of payment ${original.id} ` +
          `(${fromCents(Math.max(leftCents, 0))}, its other refunds already recorded); ` +
          `${cents > 0 ? `recording ${fromCents(cents)}` : 'nothing recorded'}`,
      );
    }
    return cents > 0 ? fromCents(cents) : 0;
  }

  /**
   * Refund variant used when the original capture id is unavailable (e.g.
   * a PayPal refund webhook with no `supplementary_data.related_ids`). The
   * original is resolved on the invoice, under its lock: the most recent
   * SUCCESSFUL payment of the refund's provider (any provider when the
   * invoice has none), and the refund row links to it (V1-29c: reference =
   * its providerPaymentId) and posts the amount refunded in the same commit,
   * never more than what is left of it (review SEC-V29C-2).
   *
   * W3-VOID-PROVIDER-RACE review CR-VPR-1 (the D-76 pattern VN-08 follows,
   * D-14): a VOID invoice holding no SUCCESSFUL payment took none this refund
   * can return (its capture was refused, VN-08, and the owner refunded it as
   * the refusal notice asks). Read under the lock, nothing is written and
   * VOID_INVOICE_NOTHING_TO_REFUND is answered, so the caller keeps the event
   * refused; recording the full amount with no original would leave the VOID
   * invoice at net -amount with a ledger that reads 0.
   */
  public async createRefundWithPostingByInvoice(
    invoice: { invoiceId: string; businessId: string },
    refund: ProviderRefund,
    requested: number,
  ) {
    return this.prisma.client.$transaction(async (tx) => {
      const txClient = tx as unknown as Prisma.TransactionClient;
      await PaymentsService.lockInvoice(txClient, invoice.invoiceId);
      const recorded = await tx.payment.findUnique({
        where: { providerPaymentId: refund.providerPaymentId },
        select: { id: true },
      });
      if (recorded || !(toCents(requested) > 0)) return null;
      const candidates = { invoiceId: invoice.invoiceId, businessId: invoice.businessId, status: 'SUCCESSFUL' };
      const select = { id: true, providerPaymentId: true, invoiceId: true, businessId: true, currency: true, amount: true };
      const original: RefundOriginal | null =
        (await tx.payment.findFirst({
          where: { ...candidates, provider: refund.provider },
          orderBy: { createdAt: 'desc' },
          select,
        })) ??
        (await tx.payment.findFirst({
          where: candidates,
          orderBy: { createdAt: 'desc' },
          select,
        }));
      if (!original) {
        // CR-VPR-1: nothing received to return on a VOID invoice; no row, no posting.
        const current = await tx.invoice.findUnique({ where: { id: invoice.invoiceId }, select: { status: true } });
        if (current?.status === 'VOID') return VOID_INVOICE_NOTHING_TO_REFUND;
      }
      const amount = original
        ? this.cappedAtWhatIsLeft(requested, await PaymentsService.leftToRefundCents(txClient, original, []), original, refund)
        : requested;
      if (!(toCents(amount) > 0)) return null;
      const created = await tx.payment.create({
        data: {
          provider: refund.provider,
          providerPaymentId: refund.providerPaymentId,
          amount: subtractMoney(0, amount),
          currency: refund.currency,
          status: 'REFUNDED',
          invoiceId: invoice.invoiceId,
          businessId: invoice.businessId,
          reference: original?.providerPaymentId ?? null,
          notes: refund.notes,
        },
      });
      if (original) {
        await this.revenuePosting.onPaymentRefunded(original.id, {
          tx: txClient,
          refund: { paymentId: created.id, amount },
        });
      }
      return created;
    }, PAYMENT_POSTING_TX_OPTIONS);
  }

  /**
   * W10-REFUND-CHARGE-DOOR (SOT-10b; the V1-29 refund convention, owner
   * rulings D-14 and D-102): the refund an operator or KEY made through
   * PaymentsOpsService.refundCharge, recorded through the provider refund
   * door. refundCharge wrote the negative REFUNDED row itself, with no
   * reversal of the original's posting, and the provider's refund event then
   * found the row by its refund id and posted nothing either: the refund never
   * reached the ledger and the invoice was never reopened.
   *
   * The original is the business's SUCCESSFUL payment of `provider` recorded
   * under the charge id itself, as refundCharge read it: a refund of a payment
   * recorded under its Checkout Session or PaymentIntent id is recorded, linked
   * and posted by the provider's refund event, as before. createRefundWithPosting
   * writes the row (reference = the original's providerPaymentId) and
   * RevenuePostingService.onPaymentRefunded's posting in one transaction under
   * the invoice lock, deduped on the refund id and never more than what is
   * left of the payment; a Stripe refund is counted against a cumulative
   * charge.refunded row as the webhook counts it (stripeRefundToRecord). So
   * whichever of this call and the provider's refund.created or charge.refunded
   * comes first records and posts the refund, and the other adds nothing: it
   * is posted once in total. The invoice is then reconciled as the provider
   * refund door reconciles it (under 'keep'): a refund that unsettles it
   * reopens it (D-14: SENT with paidAt cleared, or PARTIALLY_PAID), and that
   * reopen undoes its money effects (D-102). A failed reconcile is logged, as
   * the provider refund door logs it.
   *
   * Returns whether a row was recorded. A recording that fails throws, with
   * nothing written: the provider refunded, and its refund event records it.
   *
   * Review SEC-RCD-1 (R0-PL-07, R0-CMF2 ST-R011-2, D-90): `actorId` is who
   * made the refund (the authenticated user of the payments-ops route, a D-46
   * SUPER_ADMIN member included, or KEY_SYSTEM_ACTOR_ID for KEY's
   * payments_refund_charge), named on the refund row's recordedBy, the
   * reversal or refund posting's createdById and one FINANCE payment_refunded
   * feed row in the same transaction (KEY as SYSTEM, a person as USER), as
   * the manual refund door names its refunder. A refund the provider's event
   * records first names nobody, as before: no person is known to it.
   *
   * W11-KEY-REFUND-INITIATED-BY (D-90, SEC-W7KMP-1): `initiatedBy` is the
   * member KEY's payments_refund_charge ran for (FlowOrchestratorService
   * .contactBindMember), kept beside KEY as data.initiatedBy on that feed row
   * (RevenuePostingService.onPaymentRefunded drops it beside a person or when
   * it is a system actor). The owner's refund passes none.
   */
  async recordGatewayRefund(input: {
    businessId: string;
    provider: string;
    chargeId: string;
    refund: { id: string; amount: number; currency: string };
    reason?: string | null;
    actorId: string | null;
    initiatedBy?: string | null;
  }): Promise<boolean> {
    const { businessId, provider, chargeId, refund } = input;
    if (!refund.id) return false;
    const original: RefundOriginal | null = await this.prisma.client.payment.findFirst({
      where: { businessId, provider, status: 'SUCCESSFUL', providerPaymentId: chargeId },
      select: { id: true, providerPaymentId: true, invoiceId: true, businessId: true, currency: true, amount: true },
    });
    if (!original) return false;
    const amount = Math.abs(Number(refund.amount));
    const persisted = await this.createRefundWithPosting(
      original,
      {
        provider,
        providerPaymentId: refund.id,
        currency: (refund.currency || original.currency).toUpperCase(),
        notes: input.reason ?? null,
      },
      provider === 'stripe'
        ? (tx) => this.stripeRefundToRecord(tx, original, { amountMinor: toCents(amount), charge: chargeId, cumulative: false })
        : async () => amount,
      [],
      { actorId: input.actorId ?? null, initiatedBy: input.initiatedBy ?? null },
    ).catch(this.refundAlreadyRecorded(provider, refund.id));
    if (!persisted) return false;
    await this.invoiceWorkflow.reconcileFromPayments(original.invoiceId, { onIllegalTransition: 'keep' }).catch((e) => {
      this.logger.warn(`${provider} refund ${refund.id} reconcile failed for invoice ${original.invoiceId}: ${e instanceof Error ? e.message : e}`);
    });
    return true;
  }

  async stripeRefundToRecord(tx: Prisma.TransactionClient, original: RefundOriginal, refund: { amountMinor: number; charge: string; cumulative: boolean }): Promise<number> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.stripeRefundToRecord(tx, original, refund);
  }

  /**
   * V1-15c — a provider delivery's dedupe claim (the webhook_events row that
   * InvoiceWorkflowService.assertNewProviderEvent writes before any side
   * effect) means "this event was handled". It commits before the payment
   * transaction runs, so when that transaction aborts (P2028 behind a lock, a
   * deadlock, a failed posting) the payment is rolled back while the claim
   * stays, and every redelivery is acked as a duplicate: the payment is lost
   * (the V1-15 verification; LWD-07 and LWD-21's history). A delivery that
   * fails gives its claim back, so the provider's redelivery runs it again;
   * every money write it repeats is idempotent on Payment.providerPaymentId.
   * Best effort: a release that fails is logged and the delivery's own error
   * stands.
   */
  private async releaseProviderEvent(provider: string, providerEventId: string | undefined): Promise<void> {
    if (!providerEventId) return;
    try {
      await this.prisma.client.webhookEvent.deleteMany({ where: { provider, providerEventId } });
    } catch (e) {
      this.logger.error(
        `Could not release ${provider} webhook ${providerEventId} after its delivery failed: ${e instanceof Error ? e.message : e}`,
      );
    }
  }

  /** V1-15c — run a claimed delivery's side effects; when they throw, release the claim, then rethrow. */
  public async underProviderEventClaim<T>(provider: string, providerEventId: string | undefined, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (e) {
      await this.releaseProviderEvent(provider, providerEventId);
      throw e;
    }
  }

  /**
   * V1-15c review (SEC-V15C-1, CR-V15C-2) — whether a Payment row with this
   * provider id is committed. A unique violation alone does not say so: the
   * payment transaction also writes financial_transactions, whose
   * (business_id, external_ref) and reversal_of_id are unique too, and a
   * violation of either rolls the Payment row back with it.
   */
  public async paymentRecorded(providerPaymentId: string | undefined): Promise<boolean> {
    if (!providerPaymentId) return false;
    const row = await this.prisma.client.payment.findUnique({
      where: { providerPaymentId },
      select: { id: true },
    });
    return !!row;
  }

  /**
   * V1-15c — a provider refund whose row another delivery already recorded
   * (unique providerPaymentId) is done; any other failure aborted the refund
   * transaction, so it fails the delivery (and releases its claim) instead of
   * being acked as processed with nothing recorded. Review (SEC-V15C-1,
   * CR-V15C-2): the P2002 is tolerated only when the refund's own row is
   * committed. Two partial refunds of one capture processed together both
   * reverse the same original posting; the loser fails on
   * financial_transactions.reversal_of_id and its refund row is rolled back,
   * so its delivery fails and the provider's redelivery records it.
   */
  public refundAlreadyRecorded(provider: string, refundId: string | undefined) {
    return async (e: unknown): Promise<null> => {
      if ((e as { code?: string } | null)?.code !== 'P2002' || !(await this.paymentRecorded(refundId))) throw e;
      this.logger.warn(`${provider} refund ${refundId} was already recorded by another delivery`);
      return null;
    };
  }

  /**
   * When a payment webhook references an ID that is not an Invoice, it may
   * be a MarketplaceOrder (storefront checkout). If so, call
   * StoreOrderService to complete the checkout lifecycle atomically.
   */
  public async maybeCompleteStorefrontOrder(
    orderId: string,
    providerPaymentId: string,
    provider: 'stripe' | 'paypal',
    /**
     * Trial-N review (G6PUB-SEC-4): what the provider says it took, when the
     * order is not bound to the payment by this server. A PayPal order can be
     * made client-side with the public client id, so its capture names any
     * storefront order in custom_id for any amount and currency; the order is
     * settled (for its whole total) only by a capture of exactly its total in
     * its currency. Any other capture is logged and nothing is recorded.
     */
    paid?: { amount: unknown; currency: unknown },
    /**
     * W11-STORE-OWN-PAYMENT-KEYS (D-138): for a PayPal capture, the business whose own PayPal app verified the
     * webhook (resolvePaypalBusinessCreds), or null when it was verified with any other credentials (the platform's
     * app, an invoice's business). A storefront order is settled by PayPal only for its own business: a capture
     * verified by the platform's app, or by another store's, records nothing for it.
     */
    paypalVerifiedFor?: string | null,
    /**
     * W1F-STORE-STRIPE-R0 (owner ruling D-196 `storestripe`, D-138): for a Stripe
     * payment event, the business whose own Stripe webhook secret verified the
     * webhook, or null for the platform secret. Defense-in-depth: a storefront
     * order is settled by Stripe ONLY for its own business.
     */
    stripeVerifiedFor?: string | null,
    /** Related Stripe payment_intent / charge id stashed on Payment.reference for refund correlation. */
    providerReference?: string | null,
  ): Promise<boolean> {
    const storeOrders = await this.resolveStoreOrderService();
    if (!storeOrders) return false;
    const order = await this.prisma.client.marketplaceOrder.findUnique({
      where: { id: orderId },
      select: { id: true, businessId: true, paymentStatus: true, total: true, currency: true },
    });
    if (!order) return false;
    if (order.paymentStatus === 'PAID') {
      this.logger.debug(`Storefront order ${orderId} already PAID; idempotent no-op`);
      return true;
    }
    if (provider === 'paypal' && (!paypalVerifiedFor || paypalVerifiedFor !== order.businessId)) {
      this.logger.error(
        `PayPal payment ${providerPaymentId} for storefront order ${orderId} not recorded: the webhook was not verified ` +
          `with that store's own PayPal app (verified for ${paypalVerifiedFor ?? 'no store'}; D-138)`,
      );
      return true;
    }
    if (provider === 'stripe' && (!stripeVerifiedFor || stripeVerifiedFor !== order.businessId)) {
      this.logger.error(
        `Stripe payment ${providerPaymentId} for storefront order ${orderId} not recorded: the webhook was not verified ` +
          `with that store's own Stripe account (verified for ${stripeVerifiedFor ?? 'platform'}; D-196, D-138)`,
      );
      return true;
    }
    if (paid) {
      const value = Number(paid.amount);
      const matches =
        Number.isFinite(value) &&
        value.toFixed(2) === Number(order.total).toFixed(2) &&
        normalizeCurrency(typeof paid.currency === 'string' ? paid.currency : null) === normalizeCurrency(order.currency);
      if (!matches) {
        this.logger.error(
          `${provider} payment ${providerPaymentId} for storefront order ${orderId} not recorded: it took ` +
            `${String(paid.amount)} ${String(paid.currency)}, the order is ${Number(order.total).toFixed(2)} ${order.currency}`,
        );
        return true;
      }
    }
    // Trial-N review (G6ML-3): the provider is the payment's (its deposit leg is PAYMENT_PROCESSOR, not CASH).
    if (providerReference) {
      await storeOrders.updatePaymentStatus(order.id, 'PAID', providerPaymentId, provider, providerReference);
    } else {
      await storeOrders.updatePaymentStatus(order.id, 'PAID', providerPaymentId, provider);
    }
    return true;
  }

  getPaypalClient(clientId?: string, clientSecret?: string): { client: Client; ordersController: OrdersController } | null {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.getPaypalClient(clientId, clientSecret);
  }

  /**
   * V1-46b-TOKEN-PAY-COMPLETE (M34, review ST-1; D-07: token links only) —
   * the invoice a customer pay-link token opens, resolved ONLY through an
   * active, unexpired PaymentLink of the invoice's own tenant: the resolver
   * the token pay read and intent use (CommerceService.getPaymentLinkByToken,
   * V1-48/V1-46). Behind it, the same shareable gate as that read: a DRAFT,
   * VOID, FAILED, PENDING or soft-deleted invoice reads as absent. Every
   * refusal is one 404 body, the one an unknown token gets, and nothing
   * downstream (no provider, no row) is reached.
   *
   * W5-CREDIT-AWARE-PAY (V1-44 review CR-V44-1, the rest W4-CREDIT-AWARE-
   * READERS left closed; D-13, D-75, D-78): the gate is the credit-aware list
   * the commerce share surfaces read (isCreditAwareShareableInvoiceStatus),
   * now that every route behind it nets the invoice's own APPLIED credit
   * notes: the status poll states the credited figure and the remainder
   * (invoicePaymentStatus), and every provider checkout asks for that
   * remainder, never invoice.total (checkoutAmountOf). So a PARTIALLY_CREDITED
   * invoice is payable here for exactly what its credits leave owing, and
   * paying it leaves the invoice PARTIALLY_CREDITED (D-78). FULLY_CREDITED
   * owes nothing and still reads as absent (credit-note-reversal CN-35,
   * CAP-05).
   */
  private async payLinkInvoice(token: string): Promise<{ invoiceId: string; businessId: string }> {
    const link = await this.commerceService.getPaymentLinkByToken(token);
    if (!link) throw new NotFoundException('Invoice not found');
    const invoice = await this.prisma.client.invoice.findFirst({
      where: { id: link.invoiceId, businessId: link.businessId, deletedAt: null },
      select: { status: true },
    });
    if (!invoice || !isCreditAwareShareableInvoiceStatus(invoice.status)) throw new NotFoundException('Invoice not found');
    return { invoiceId: link.invoiceId, businessId: link.businessId };
  }

  /**
   * D-379 (V1-AR-ACCESS-2a; clarifies D-374): the bare-id routes (status,
   * gateway list, the generic checkout's invoice payables) answer an
   * anonymous or non-member caller like an unknown id, whether or not the
   * invoice has a live payment link; only a viewer who could pass the tenant
   * routes for the invoice's business gets through
   * (CommerceService.isBareIdAccessOpen). The customer uses the token routes.
   * Unknown and closed share one 404 body.
   */
  private async assertBareIdInvoiceOpen(invoiceId: string, viewer: BareIdViewer): Promise<void> {
    if (!(await this.commerceService.isBareIdAccessOpen(invoiceId, viewer))) {
      throw new NotFoundException('Invoice not found');
    }
  }

  /**
   * D-382 (CHECKOUT-BY-ID-HARDENING / FU-L-017): starting a checkout by bare
   * invoice id requires `revenue:write`, whereas reading status/gateways stays
   * at `revenue:read`. Anonymous, non-member, and `revenue:none` callers keep
   * the payable's unknown-id answer (D-379); a member holding `revenue:read`
   * receives 403 (`revenue requires write access`).
   */
  public async assertBareIdInvoiceWriteOpen(
    invoiceId: string,
    viewer: BareIdViewer,
    unknownError: Error = new NotFoundException('Invoice not found'),
  ): Promise<void> {
    const level =
      typeof this.commerceService.bareIdInvoiceRevenueLevel === 'function'
        ? await this.commerceService.bareIdInvoiceRevenueLevel(invoiceId, viewer)
        : (await this.commerceService.isBareIdAccessOpen(invoiceId, viewer))
          ? 'read'
          : null;
    if (!level) {
      throw unknownError;
    }
    if (rankOf(level) < LEVEL_RANK.write) {
      throw new ForbiddenException(`Insufficient permissions: revenue requires write access (you have ${level})`);
    }
  }

  /** V1-46b: the pay page's status poll, by the token (the five keys of getInvoicePaymentStatus). */
  async getInvoicePaymentStatusByToken(token: string) {
    const { invoiceId } = await this.payLinkInvoice(token);
    return this.invoicePaymentStatus(invoiceId);
  }

  /** V1-46b: the gateways the token's business accepts. */
  async getGatewaysByToken(token: string): Promise<GatewayInfo[]> {
    const { invoiceId, businessId } = await this.payLinkInvoice(token);
    // D-69: the invoice's own currency decides whether WiPay is offered for it.
    const invoice = await this.prisma.client.invoice.findUnique({ where: { id: invoiceId }, select: { currency: true } });
    return this.getAvailableGateways(businessId, invoice?.currency ?? null);
  }

  /**
   * V1-46b: the bare-id gateway list (GET invoice/:invoiceId/gateways). It
   * answered a plain Error (500) for an unknown id; unknown and a closed id
   * now answer one 404 (assertBareIdInvoiceOpen). D-379: closed to every
   * anonymous or non-member caller; the pay page lists by the token.
   */
  async getGatewaysForInvoice(invoiceId: string, viewer?: BareIdViewer): Promise<GatewayInfo[]> {
    await this.assertBareIdInvoiceOpen(invoiceId, viewer);
    const invoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      select: { businessId: true, currency: true },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return this.getAvailableGateways(invoice.businessId, invoice.currency);
  }

  /**
   * V1-46b: a Stripe, WiPay or PayPal checkout for the token's invoice. The
   * per-provider work is createInvoiceCheckout, unchanged (payable gate,
   * return-URL allow-list, provider request); only the invoice comes from the
   * token instead of a bare id in the path.
   */
  async createCheckoutByToken(
    token: string,
    input: { gateway: 'stripe' | 'paypal' | 'wipay'; returnUrl?: string; successUrl?: string; cancelUrl?: string },
  ) {
    const { invoiceId } = await this.payLinkInvoice(token);
    return this.createInvoiceCheckout(invoiceId, input.gateway, input.returnUrl, input.successUrl, input.cancelUrl);
  }

  /**
   * V1-46b: the PayPal capture for the token's invoice. The invoice is the
   * token's, never one named by the caller (the bare route took
   * `body.invoiceId`, so any order could be captured against any invoice).
   * The token alone does not bind the ORDER to that invoice: capturePaypalOrder
   * reads the order first and refuses one created for another invoice, order
   * or tenant, or for another amount (V1-46b review SEC-V46B-3,
   * assertPaypalOrderForInvoice).
   */
  async capturePaypalOrderByToken(token: string, orderId: string) {
    const { invoiceId } = await this.payLinkInvoice(token);
    return this.capturePaypalOrder(orderId, invoiceId);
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
    return this.listGateways(businessId, payableCurrency, 'invoice');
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
    return this.listGateways(businessId, payableCurrency, 'storefront');
  }

  async listGateways(businessId: string, payableCurrency: string | null | undefined, surface: 'invoice' | 'storefront'): Promise<GatewayInfo[]> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.listGateways(businessId, payableCurrency, surface);
  }

  /**
   * Centralised payment-eligibility gate. Checkout/order/redirect endpoints
   * must call this before creating an external session — DRAFT invoices
   * MUST NOT be paid (they have no commitment), and PAID/VOID/FAILED are
   * terminal. Allowed states: SENT, OVERDUE, PARTIALLY_PAID, PENDING.
   *
   * W5-CREDIT-AWARE-PAY (CR-V44-1; D-78): and PARTIALLY_CREDITED, which owes
   * what its APPLIED credit notes leave and is collected for exactly that
   * (checkoutAmountOf answers 409 once nothing is owed). FULLY_CREDITED owes
   * nothing: 409, before any provider is called.
   */
  public assertInvoicePayable(status: string, invoiceId: string): void {
    const allowed = new Set(['SENT', 'OVERDUE', 'PARTIALLY_PAID', 'PENDING', 'PARTIALLY_CREDITED']);
    if (allowed.has(status)) return;
    if (status === 'PAID') throw new BadRequestException('Invoice is already paid');
    if (status === 'FULLY_CREDITED') throw new ConflictException('Invoice is fully credited; nothing is owed');
    if (status === 'VOID') throw new BadRequestException('Invoice is void');
    if (status === 'DRAFT') {
      throw new BadRequestException(
        `Invoice ${invoiceId} is still a draft — send it before collecting payment`,
      );
    }
    throw new BadRequestException(`Invoice ${invoiceId} is not in a payable state (${status})`);
  }

  /**
   * W5-CREDIT-AWARE-PAY (V1-44 review CR-V44-1 rest; D-13, D-75, D-78): the
   * invoice's balance as the share views state it: its own-tenant payment
   * rows (Payment has no FK to Business, M31; D-75) read by
   * balanceOfStoredRows, net of its own APPLIED credit notes (appliedCreditsOf:
   * only for a credited status, only the invoice's business), in integer
   * cents (creditAwareBalance). `remaining` is what is still owed and
   * `credited` the notes netted; with nothing credited it is the balance
   * unchanged.
   */
  private async creditAwareBalanceOf(
    invoice: { id: string; businessId: string; status: string; total: unknown; currency: string | null },
  ): Promise<CreditAwareBalance> {
    const own = await this.prisma.client.payment.findMany({
      where: { invoiceId: invoice.id, businessId: invoice.businessId },
      select: { amount: true, status: true },
    });
    const credited = await appliedCreditsOf(this.prisma.client as unknown as Prisma.TransactionClient, invoice);
    return creditAwareBalance(balanceOfStoredRows(Number(invoice.total), own, invoice.currency), credited);
  }

  /**
   * W5-CREDIT-AWARE-PAY (CR-V44-1 rest; D-13, D-78): the amount every invoice
   * checkout asks its provider for (Stripe, WiPay, PayPal) and the PayPal
   * capture binds: the remainder net of payments received and APPLIED credit
   * notes (creditAwareBalanceOf), never invoice.total, which charged a
   * part-paid or part-credited invoice again for what it no longer owes. With
   * nothing owed (a part-credited invoice whose remainder is paid stays
   * PARTIALLY_CREDITED, D-78) the checkout is refused 409 before any provider
   * is called.
   */
  public async checkoutAmountOf(invoice: {
    id: string;
    businessId: string;
    status: string;
    total: unknown;
    currency: string | null;
  }): Promise<number> {
    const { remaining } = await this.creditAwareBalanceOf(invoice);
    if (toCents(remaining) <= 0) throw new ConflictException('Invoice is already paid');
    return remaining;
  }

  async createStripeCheckout(
    invoiceId: string,
    successUrl: string,
    cancelUrl: string,
  ): Promise<{ redirectUrl: string }> {
    const invoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        contact: { select: { email: true } },
        business: { select: { id: true, name: true, metaData: true } },
      },
    });
    if (!invoice) throw new BadRequestException('Invoice not found');
    this.assertInvoicePayable(invoice.status, invoiceId);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): the remainder net of payments and APPLIED credit notes.
    const due = await this.checkoutAmountOf(invoice);

    const meta = (invoice.business.metaData as Record<string, any>) || {};
    const secretKey = meta.stripeSecretKey || process.env.STRIPE_SECRET_KEY;
    if (!secretKey) throw new BadRequestException('Stripe is not configured for this business');

    const allowed = (process.env.PUBLIC_URL_ALLOWLIST || process.env.NEXT_PUBLIC_BASE_URL || '')
      .split(',').map((s) => s.trim()).filter(Boolean)
      .map((s) => s.startsWith('http') ? s : `https://${s}`);
    if (allowed.length === 0) {
      this.logger.error('No PUBLIC_URL_ALLOWLIST configured; rejecting Stripe checkout for safety');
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
      this.logger.error(`Stripe checkout creation failed: ${text}`);
      throw new BadRequestException('Failed to create Stripe checkout session');
    }

    const session = (await res.json()) as { id: string; url: string };
    return { redirectUrl: session.url };
  }

  verifyStripeSignature(rawPayload: string, signatureHeader: string, secret: string): boolean {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.verifyStripeSignature(rawPayload, signatureHeader, secret);
  }

  async handleStripeWebhook(rawPayload: string, signatureHeader: string | undefined, opts: { refusedProvider?: StripeRefusedProvider } = {}): Promise<{ ok: true; received?: boolean; processed?: string }> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.handleStripeWebhook(rawPayload, signatureHeader, opts);
  }

  /**
   * Collects the charge / payment_intent identifiers carried by a Stripe
   * refund webhook payload (charge.refunded, refund.created, charge.refund.updated).
   */
  public static stripeRefundLookupIds(obj: unknown): string[] {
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

  async verifyStoreStripeRefundSignature(rawPayload: string, signatureHeader: string, obj: unknown): Promise<string | null> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.verifyStoreStripeRefundSignature(rawPayload, signatureHeader, obj);
  }

  async bindStripeRefundEvent(event: { id?: string; type?: string; data?: { object?: unknown } }, signedForBusinessId: string | null, refusedProvider: StripeRefusedProvider): Promise<void> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.bindStripeRefundEvent(event, signedForBusinessId, refusedProvider);
  }

  async bindStripePaymentEvent(event: { id?: string; type?: string; data?: { object?: unknown } }, signedForBusinessId: string | null, refusedProvider: StripeRefusedProvider): Promise<void> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.bindStripePaymentEvent(event, signedForBusinessId, refusedProvider);
  }

  async refuseStripePaymentEvent(event: { id?: string; type?: string }, target: { kind: 'invoice' | 'order'; id: string; businessId: string }, reason: string, refusedProvider: StripeRefusedProvider): Promise<never> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.refuseStripePaymentEvent(event, target, reason, refusedProvider);
  }

  async processStripeChargeOrSession(eventType: string, obj: any, eventId: string | undefined, signedForBusinessId: string | null = null): Promise<void> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.processStripeChargeOrSession(eventType, obj, eventId, signedForBusinessId);
  }

  async processStripeRefund(eventType: string, obj: any, signedForBusinessId: string | null): Promise<void> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.processStripeRefund(eventType, obj, signedForBusinessId);
  }

  async stripeStorefrontSettlementOf(payment: { providerPaymentId: string; invoiceId: string; businessId: string }): Promise<{ orderId: string; businessId: string } | null> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.stripeStorefrontSettlementOf(payment);
  }

  async stripeStoreOrderPaymentByOrderId(orderId: string, businessId: string, lookupIds: string[]): Promise<{ payment: RefundOriginal | null; unsettledOrder: boolean }> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.stripeStoreOrderPaymentByOrderId(orderId, businessId, lookupIds);
  }

  async platformRefundOriginal(eventType: string, charge: string, paymentIntent: string | null, originalWhere: Prisma.PaymentWhereInput, owns: Map<string, boolean>): Promise<RefundOriginal | null> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.platformRefundOriginal(eventType, charge, paymentIntent, originalWhere, owns);
  }

  async onPlatformAccount(businessIds: string[]): Promise<Set<string>> {
    if (!this._stripeDelegate) this._stripeDelegate = new PaymentsStripeDelegate(this);
    return this._stripeDelegate.onPlatformAccount(businessIds);
  }

  async verifyPaypalSignature(headers: Record<string, string | undefined>, rawPayload: string, sandbox: boolean, creds?: PaypalWebhookCredentials): Promise<boolean> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.verifyPaypalSignature(headers, rawPayload, sandbox, creds);
  }

  async handlePaypalWebhook(rawPayload: string, headers: Record<string, string | undefined>): Promise<{ ok: true; received?: boolean; processed?: string }> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.handlePaypalWebhook(rawPayload, headers);
  }

  async resolvePaypalBusinessCreds(resource: any, eventType?: string): Promise<PaypalWebhookCredentials | null> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.resolvePaypalBusinessCreds(resource, eventType);
  }

  async paypalAppOfInvoice(businessId: string): Promise<string | null> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.paypalAppOfInvoice(businessId);
  }

  async resolvePaypalStorefrontCreds(resource: any): Promise<PaypalWebhookCredentials | null> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.resolvePaypalStorefrontCreds(resource);
  }

  async paypalStorefrontSettlementOf(captureId: string | undefined): Promise<{ orderId: string; businessId: string; metaData: unknown } | null> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.paypalStorefrontSettlementOf(captureId);
  }

  async processPaypalOrderCompleted(resource: any, eventId?: string, verifier: PaypalVerifier = PLATFORM_PAYPAL_VERIFIER): Promise<void> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.processPaypalOrderCompleted(resource, eventId, verifier);
  }

  async resolvePaypalInvoiceId(resource: any): Promise<{ invoiceId: string; businessId: string } | null> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.resolvePaypalInvoiceId(resource);
  }

  async processPaypalCaptureCompleted(resource: any, eventId?: string, verifier: PaypalVerifier = PLATFORM_PAYPAL_VERIFIER): Promise<void> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.processPaypalCaptureCompleted(resource, eventId, verifier);
  }

  async processPaypalRefund(resource: any, eventId?: string, verifier: PaypalVerifier = PLATFORM_PAYPAL_VERIFIER): Promise<void> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.processPaypalRefund(resource, eventId, verifier);
  }

  async paypalStoreRefundToRecord(tx: Prisma.TransactionClient, original: RefundOriginal, refundId: string, amount: number): Promise<number> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.paypalStoreRefundToRecord(tx, original, refundId, amount);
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
    await this.assertBareIdInvoiceOpen(invoiceId, viewer);
    return this.invoicePaymentStatus(invoiceId);
  }

  async invoicePaymentStatus(invoiceId: string): Promise<{
    status: string;
    paid: number;
    remaining: number;
    currency: string;
    lastPaymentAt: Date | null;
    credited?: number;
  }> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.invoicePaymentStatus(invoiceId);
  }

  async createWipayCheckout(invoiceId: string, returnUrl: string): Promise<{ redirectUrl: string }> {
    const invoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        contact: { select: { firstName: true, lastName: true, email: true, phone: true } },
        business: { select: { id: true, metaData: true } },
      },
    });

    if (!invoice) throw new Error('Invoice not found');
    this.assertInvoicePayable(invoice.status, invoiceId);
    PaymentsService.assertWipayCurrency(invoice.currency, 'invoice');
    PaymentsService.assertWipayReturnUrl(returnUrl);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): the remainder net of payments and APPLIED credit notes,
    // the amount handleWipayCallback verifies WiPay's proof against.
    const due = await this.checkoutAmountOf(invoice);

    const { apiUrl, environment, developerId, accountNumber } = PaymentsService.wipayCheckoutTarget(invoice.business.metaData);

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
    await this.keepWipayRequestedAmount(invoice, due);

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

    this.logger.error(`WiPay checkout creation failed: ${response.status} - ${body}`);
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
  private async keepWipayRequestedAmount(invoice: { id: string; businessId: string }, amount: number): Promise<void> {
    await this.prisma.client.webhookEvent.createMany({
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
  private static wipayResponseHash(transactionId: string, originalTotal: number, apiKey: string): string {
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
  private static wipayApiKey(metaData: unknown): string | null {
    // Trial-N repair round 2 (G6RC-1) and D-105: the key of the business's own merchant (resolveWipayMerchant);
    // the gateway list, the checkouts and the connector read the same pair.
    return resolveWipayMerchant(metaData).apiKey;
  }

  /** D-69: the one currency a WiPay checkout is made in (wipay-merchant.ts holds the rule the storefront order door reads too). */
  public static readonly WIPAY_CURRENCY = WIPAY_CURRENCY;

  public static wipayTakesCurrency(currency: string | null | undefined): boolean {
    return wipayTakesCurrency(currency);
  }

  /**
   * D-69 (trial-N recheck G6ML-2): a WiPay checkout, invoice or storefront,
   * for an amount not in TTD is refused (400) before WiPay is called. The
   * checkouts send WiPay no currency, so a USD invoice or order was settled in
   * WiPay's default currency and booked as USD. Lifted only once WiPay's
   * currency parameter is verified from its documentation (D-19).
   */
  private static assertWipayCurrency(currency: string | null | undefined, payable: 'invoice' | 'order'): void {
    if (PaymentsService.wipayTakesCurrency(currency)) return;
    throw new BadRequestException(
      `WiPay takes ${PaymentsService.WIPAY_CURRENCY} only: this ${payable} is in ${normalizeCurrency(currency) || 'no currency'}`,
    );
  }

  /**
   * W10-PAYPAL-CURRENCY (owner ruling D-106, PC-08b): a PayPal order or capture
   * for an invoice or storefront order in a currency PayPal does not support
   * (paypal-currency.ts) is refused 400 PAYPAL_CURRENCY_UNSUPPORTED before
   * PayPal is called. The refusal names the currency, never the payable.
   */
  public static assertPaypalCurrency(currency: string | null | undefined, payable: 'invoice' | 'order'): void {
    if (paypalTakesCurrency(currency)) return;
    throw new BadRequestException(paypalCurrencyRefusal(currency, payable));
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
  private static wipayCheckoutTarget(metaData: unknown): {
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
  private static assertWipayReturnUrl(returnUrl: string): void {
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
  private async wipayRequestedInvoiceTotals(invoice: { id: string; businessId: string; total: unknown }): Promise<number[]> {
    const total = Number(invoice.total);
    const prefix = `${invoice.id}:`;
    const kept = await this.prisma.client.webhookEvent.findMany({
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
  private static wipayProofVerifies(
    apiKey: string | null,
    transactionId: string | undefined,
    originalTotal: number,
    hash: unknown,
  ): boolean {
    if (!apiKey || !transactionId || typeof hash !== 'string' || !Number.isFinite(originalTotal)) return false;
    const expected = Buffer.from(PaymentsService.wipayResponseHash(transactionId, originalTotal, apiKey), 'utf8');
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

    const invoice = await this.prisma.client.invoice.findUnique({
      where: { id: order_id },
      include: { business: { select: { metaData: true } } },
    });

    let order: { id: string; businessId: string; currency: string; total: number | { toNumber(): number }; paymentStatus: string; business: { metaData: Prisma.JsonValue } } | null = null;
    if (!invoice) {
      order = await this.prisma.client.marketplaceOrder.findUnique({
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
    const apiKey = PaymentsService.wipayApiKey(invoice ? invoice.business.metaData : order!.business.metaData);
    // The total this server sent WiPay for this payable (createWipayCheckout, createStorePayment).
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13): for an invoice that is an amount a checkout of it asked for,
    // as kept when it asked (review SEC-CAP-1..3, CR-CAP-1: wipayRequestedInvoiceTotals), or the whole
    // total a checkout made before it asked for.
    const requestedTotals = invoice ? await this.wipayRequestedInvoiceTotals(invoice) : [Number(order!.total)];
    const requestedTotal = requestedTotals.find((t) => PaymentsService.wipayProofVerifies(apiKey, transaction_id, t, hash));
    if (requestedTotal === undefined) {
      // W10-WIPAY-KEY review SEC-W10WK-2 / WK-CR-1 (the D-105 deploy transition): a business with no WiPay key of
      // its own checked out into the platform's WiPay account until D-105. A success the platform key proves for
      // such a business's payable is WiPay's word that money reached the platform's account: it settles nothing,
      // and is kept refused and told (refuseWipayPlatformAccount) instead of a 400 that records nothing.
      const platformKey = apiKey ? null : platformWipayKeyForTransition();
      const platformTotal = platformKey
        ? requestedTotals.find((t) => PaymentsService.wipayProofVerifies(platformKey, transaction_id, t, hash))
        : undefined;
      if (platformTotal !== undefined) {
        return this.refuseWipayPlatformAccount({
          transactionId: transaction_id!,
          payableType: invoice ? 'invoice' : 'order',
          payableId: order_id,
          businessId,
          currency: invoice ? invoice.currency : order!.currency,
          total: platformTotal,
        });
      }
      securitySignals.record('webhook_signature_failed', 'wipay');
      this.logger.error(
        `WiPay callback for ${order_id} refused: ${apiKey ? 'its hash is not WiPay\'s keyed response hash' : 'no WiPay API key is configured to verify it'}`,
      );
      throw new BadRequestException('Invalid WiPay callback signature');
    }

    // D-76 (recheck G6PUB-RC1-4): WiPay takes TTD only (D-69). A verified
    // success for a payable in another currency (a checkout started before
    // D-69) was settled by WiPay in its default currency, so it is not recorded
    // as money in the payable's.
    const payableCurrency = invoice ? invoice.currency : order!.currency;
    if (!PaymentsService.wipayTakesCurrency(payableCurrency)) {
      return this.refuseWipayCurrency({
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
    if (invoice?.status === 'VOID' && !(await this.paymentRecorded(transaction_id))) {
      return this.refuseWipayForVoidInvoice(invoice, transaction_id!, requestedTotal, false);
    }

    // Provider-event-id idempotency. WiPay's transaction_id (verified above)
    // identifies a callback delivery; re-deliveries become no-ops.
    const wipayEventId = transaction_id!;
    const fresh = await this.invoiceWorkflow.assertNewProviderEvent(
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
        const storeOrders = await this.resolveStoreOrderService();
        if (order.paymentStatus !== 'PAID' && storeOrders) {
          // Trial-N review (G6ML-3): settled by WiPay (its deposit leg is PAYMENT_PROCESSOR, not CASH).
          await storeOrders.updatePaymentStatus(order.id, 'PAID', transaction_id, 'wipay');
        }
        return { success: true, invoiceId: order_id, message: 'Payment successful' };
      }

      const existingPayment = await this.prisma.client.payment.findUnique({
        where: { providerPaymentId: wipayEventId },
        select: { status: true, invoiceId: true },
      });

      // Review V05-SEC-2: only this invoice's own SUCCESSFUL row of this
      // transaction means it is already recorded. Another row on the id (a
      // FAILED row a pre-V1-05 failure callback wrote, or another payable's
      // payment) is not this payment: nothing is recorded (the id is unique)
      // and the payer is not told it succeeded.
      if (existingPayment && (existingPayment.status !== 'SUCCESSFUL' || existingPayment.invoiceId !== order_id)) {
        this.logger.error(
          `WiPay transaction ${wipayEventId} for invoice ${order_id} not recorded: a ${existingPayment.status} payment of ` +
            `${existingPayment.invoiceId ?? 'no invoice'} already holds that provider id`,
        );
        await this.releaseProviderEvent('wipay', wipayEventId);
        return { success: false, invoiceId: order_id, message: 'Payment processing error' };
      }

      if (!existingPayment) {
        // V1-05: the requested total the verified hash binds, never the callback's `total`.
        const created = await this.createPaymentWithPosting({
          provider: 'wipay',
          providerPaymentId: wipayEventId,
          amount: requestedTotal,
          currency: invoice!.currency,
          status: 'SUCCESSFUL',
          invoiceId: order_id,
          businessId: invoice!.businessId,
        });
        // VN-08: voided while this callback waited on the invoice lock; its claim is kept, marked refused.
        if (!created) return this.refuseWipayForVoidInvoice(invoice!, wipayEventId, requestedTotal, true);

        await this.invoiceWorkflow.reconcileFromPayments(order_id).catch((e) => {
          this.logger.warn(`WiPay reconcile failed for invoice ${order_id}: ${e instanceof Error ? e.message : e}`);
        });

        this.wipayConnector?.emitPaymentReceived(invoice!.businessId, {
          amount: requestedTotal,
          currency: invoice!.currency,
          invoiceId: order_id,
          externalId: transaction_id,
        }).catch((e) => this.logger.warn(`WiPay connector event emission failed: ${e.message}`));
      }

      return { success: true, invoiceId: order_id, message: 'Payment successful' };
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`Failed to process WiPay payment for order ${order_id}: ${errMsg}`);
      // V1-15c: nothing was recorded, so the callback is not handled: a redelivery runs it again.
      await this.releaseProviderEvent('wipay', wipayEventId);
      return { success: false, invoiceId: order_id, message: 'Payment processing error' };
    }
  }

  async refuseWipayCurrency(input: {
    transactionId: string;
    payableType: 'invoice' | 'order';
    payableId: string;
    businessId: string;
    currency: string | null | undefined;
    total: number;
  }): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.refuseWipayCurrency(input);
  }

  async refuseWipayPlatformAccount(input: {
    transactionId: string;
    payableType: 'invoice' | 'order';
    payableId: string;
    businessId: string;
    currency: string | null | undefined;
    total: number;
  }): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.refuseWipayPlatformAccount(input);
  }

  async refuseWipayForVoidInvoice(invoice: { id: string; businessId: string; currency: string }, transactionId: string, total: number, claimed: boolean): Promise<{ success: boolean; invoiceId?: string; message: string }> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.refuseWipayForVoidInvoice(invoice, transactionId, total, claimed);
  }

  async getPaypalClientToken(): Promise<{ clientToken: string }> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.getPaypalClientToken();
  }

  async createPaypalOrder(invoiceId: string): Promise<{ orderId: string }> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.createPaypalOrder(invoiceId);
  }

  async createStorePayment(input: {
    orderId: string;
    amount: number;
    currency: string;
    method: string;
    businessId: string;
    returnUrl?: string;
  }): Promise<{ paymentId?: string; redirectUrl?: string; status: string }> {
    if (input.method === 'CASH' || input.method === 'MANUAL') {
      // W10-STORE-PAYMENT-INTENT (D-18): no provider session and no Payment row. The PENDING intent written here
      // put the MarketplaceOrder id in payments.invoice_id, a foreign key to invoices, so the write failed (the
      // generic checkout answered 500), and nothing would have settled or retired it. The order row carries its
      // payment state (paymentStatus PENDING, paymentMethod CASH / MANUAL), and the operator's offline completion
      // (StoreOrderService.completeOfflineOrder -> completeCheckout) writes the settled row through the door.
      return { status: 'PENDING_PAYMENT' };
    }

    if (input.method === 'WIPAY') {
      // D-69 (G6ML-2): a TTD order only; the request names no currency, so another one was settled in WiPay's default.
      PaymentsService.assertWipayCurrency(input.currency, 'order');
      // Trial-N review (G6PUB-SEC-5, V05-SEC-3): WiPay hands its keyed proof to
      // the return URL, so the storefront checkout's must be on a platform
      // origin too, as the invoice checkout's is (a missing one is refused).
      const returnUrl = input.returnUrl ?? '';
      PaymentsService.assertWipayReturnUrl(returnUrl);
      const business = await this.prisma.client.business.findUnique({
        where: { id: input.businessId },
        select: { metaData: true },
      });
      // Review V05-SEC-1: developer_id is the account number, never the API key (wipayCheckoutTarget).
      const { apiUrl, environment, developerId, accountNumber } = PaymentsService.wipayCheckoutTarget(business?.metaData);

      const params = new URLSearchParams();
      params.append('total', input.amount.toFixed(2));
      params.append('phone', '0000000000');
      params.append('email', 'customer@store.com');
      params.append('name', 'Store Customer');
      params.append('order_id', input.orderId);
      params.append('return_url', returnUrl);
      params.append('developer_id', developerId);
      params.append('environment', environment);
      if (accountNumber) params.append('account_number', accountNumber);

      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        redirect: 'manual',
      });

      const locationHeader = response.headers.get('location');
      if (locationHeader) {
        return { status: 'REDIRECT', redirectUrl: locationHeader };
      }

      const body = await response.text();
      const urlMatch = body.match(/https?:\/\/[^\s"'<>]+/);
      if (urlMatch) {
        return { status: 'REDIRECT', redirectUrl: urlMatch[0] };
      }

      if (response.ok) {
        return { status: 'REDIRECT', redirectUrl: `${apiUrl}?${params.toString()}` };
      }

      this.logger.error(`WiPay store checkout failed: ${response.status} - ${body}`);
      throw new Error('Failed to create WiPay checkout');
    }

    if (input.method === 'STRIPE') {
      const business = await this.prisma.client.business.findUnique({
        where: { id: input.businessId },
        select: { id: true, name: true, metaData: true },
      });
      if (!business) throw new BadRequestException('Business not found');

      // W11-STORE-OWN-PAYMENT-KEYS (D-138): the session is made only with the store's own complete Stripe set (its
      // publishable key, secret key and webhook secret); the platform's STRIPE_SECRET_KEY never stands in, and a
      // store's key is never used beside a platform key. Same 400 as the checkout gate (StoreOrderService.createOrder)
      // and the storefront gateway list, which leave Stripe out for such a store.
      const own = storeStripeCredentials(business.metaData);
      if (!own) throw new BadRequestException(storefrontMethodNotOffered('STRIPE'));
      const secretKey = own.secretKey;

      const allowed = (process.env.PUBLIC_URL_ALLOWLIST || process.env.NEXT_PUBLIC_BASE_URL || '')
        .split(',').map((s) => s.trim()).filter(Boolean)
        .map((s) => s.startsWith('http') ? s : `https://${s}`);
      if (allowed.length === 0) {
        this.logger.error('No PUBLIC_URL_ALLOWLIST configured; rejecting Stripe store checkout for safety');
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
      if (input.returnUrl && !isAllowedUrl(input.returnUrl)) {
        throw new BadRequestException('Invalid return URL');
      }

      const currency = (input.currency || 'USD').toLowerCase();
      const amountCents = Math.round(input.amount * 100);

      const body = new URLSearchParams();
      body.append('mode', 'payment');
      body.append('client_reference_id', input.orderId);
      body.append('metadata[orderId]', input.orderId);
      body.append('metadata[businessId]', business.id);
      // W1F-STORE-STRIPE-R0 (D-138, D-196): Stripe does not copy Checkout Session
      // metadata onto the PaymentIntent or Charge it creates. Setting
      // payment_intent_data.metadata carries the store order identity onto the
      // PaymentIntent and Charge so subsequent charge.refunded webhooks from the
      // store's own Stripe account verify with the store's secret and map to the order.
      body.append('payment_intent_data[metadata][orderId]', input.orderId);
      body.append('payment_intent_data[metadata][businessId]', business.id);
      body.append('payment_intent_data[metadata][type]', 'store_order');
      body.append('line_items[0][quantity]', '1');
      body.append('line_items[0][price_data][currency]', currency);
      body.append('line_items[0][price_data][unit_amount]', String(amountCents));
      body.append('line_items[0][price_data][product_data][name]', `Store Order — ${business.name || ''}`.trim());
      if (input.returnUrl) {
        body.append('success_url', input.returnUrl);
        body.append('cancel_url', input.returnUrl);
      }

      const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });

      const json = await res.json().catch(() => ({ error: { message: 'Invalid Stripe response' } }));
      if (!res.ok) {
        this.logger.error(`Stripe store checkout failed: ${json.error?.message || res.statusText}`);
        throw new BadRequestException(json.error?.message || 'Stripe checkout creation failed');
      }
      if (!json.url) {
        this.logger.error('Stripe store checkout returned no redirect URL');
        throw new BadRequestException('Stripe checkout creation failed: no redirect URL');
      }

      // Trial-N review (G6ML-4): no PENDING payment row. It named the order as
      // the payment's invoice (payments.invoice_id references invoices), so it
      // failed with P2003 after the session was created and every storefront
      // Stripe checkout answered 500 (and, under V1-33, each retry made another
      // session). The session's own webhook settles the order through
      // completeCheckout, which writes the payment; nothing read this row.
      return { paymentId: json.id, status: 'REDIRECT', redirectUrl: json.url };
    }

    if (input.method === 'PAYPAL') {
      // W10-PAYPAL-CURRENCY (D-106, PC-08b): an order in a currency PayPal does not support is refused 400 before
      // PayPal is called (the storefront checkout and the generic storefront checkout both come here).
      PaymentsService.assertPaypalCurrency(input.currency, 'order');
      const business = await this.prisma.client.business.findUnique({
        where: { id: input.businessId },
        select: { metaData: true, name: true },
      });
      // W11-STORE-OWN-PAYMENT-KEYS (D-138): the client is built only from the store's own complete PayPal pair; the
      // platform's PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET never stand in for it, and never fill in half of it.
      // W11-STORE-CHECKOUT-METHOD-GATE (F-21): a store with no PayPal is a 400 the payer can act on, as the storefront
      // checkout's refusal before the order is written (StoreOrderService.createOrder). It was a plain Error, so the
      // generic storefront checkout (createGenericCheckout) answered 500.
      const own = storePaypalCredentials(business?.metaData);
      const paypal = own ? this.getPaypalClient(own.clientId, own.clientSecret) : null;
      if (!paypal) throw new BadRequestException(storefrontMethodNotOffered('PAYPAL'));

      const { result } = await paypal.ordersController.createOrder({
        body: {
          intent: CheckoutPaymentIntent.Capture,
          purchaseUnits: [
            {
              referenceId: input.orderId,
              customId: input.orderId,
              description: `Store Order - ${business?.name ?? 'Store'}`,
              amount: {
                // Trial-N review (G6PUB-SEC-4): the order's own currency (it was USD whatever the order's), as
                // createPaypalOrder does for an invoice; the capture webhook settles the order only for its total
                // in that currency (maybeCompleteStorefrontOrder). W10-PAYPAL-CURRENCY (D-106): one PayPal supports
                // (assertPaypalCurrency above).
                currencyCode: normalizeCurrency(input.currency),
                value: input.amount.toFixed(2),
              },
            },
          ],
        },
        prefer: 'return=representation',
      });

      if (!result.id) throw new Error('PayPal order creation returned no ID');

      const links = result.links as Array<{ href: string; rel: string; method?: string }> | undefined;
      const approveLink = links?.find(
        (l) => l.rel === 'approve' || l.rel === 'payer-action',
      );
      if (approveLink?.href) {
        return { paymentId: result.id, status: 'REDIRECT', redirectUrl: approveLink.href };
      }

      return { paymentId: result.id, status: 'PAYPAL_AWAITING_APPROVAL' };
    }

    throw new BadRequestException(`Unsupported payment method: ${input.method}`);
  }

  async capturePaypalOrder(orderId: string, invoiceId: string): Promise<any> {
    const invoice = await this.prisma.client.invoice.findUnique({
      where: { id: invoiceId },
      include: { business: { select: { id: true, metaData: true } } },
    });

    if (!invoice) throw new Error('Invoice not found');
    this.assertInvoicePayable(invoice.status, invoiceId);
    // W5-CREDIT-AWARE-PAY (CR-V44-1; D-13, D-78): the amount createPaypalOrder asked for (the remainder
    // net of payments and APPLIED credit notes, never invoice.total): the order must be for it, and it is
    // what is recorded.
    const due = await this.checkoutAmountOf(invoice);
    // W10-PAYPAL-CURRENCY (D-106, PC-08b): no PayPal order exists for an invoice in a currency PayPal does not
    // support (createPaypalOrder refuses it), so its capture is refused 400 before PayPal is called (no order read).
    PaymentsService.assertPaypalCurrency(invoice.currency, 'invoice');

    const meta = (invoice.business.metaData as Record<string, any>) || {};
    const paypalClientId = meta.paypalClientId || process.env.PAYPAL_CLIENT_ID;
    const paypalClientSecret = meta.paypalClientSecret || process.env.PAYPAL_CLIENT_SECRET;

    const paypal = this.getPaypalClient(paypalClientId, paypalClientSecret);
    if (!paypal) throw new Error('PayPal is not configured');

    // V1-46b review (SEC-V46B-3): before anything is captured or written.
    await this.assertPaypalOrderForInvoice(paypal.ordersController, orderId, { id: invoice.id, total: due, currency: invoice.currency });

    // Review (SEC-V15C-2, CR-V15C-1): this try covers PayPal's capture call
    // alone. Only a capture that did not happen is recorded FAILED and
    // announced as failed; recording a capture PayPal completed is below.
    let result: Awaited<ReturnType<OrdersController['captureOrder']>>['result'];
    try {
      ({ result } = await paypal.ordersController.captureOrder({
        id: orderId,
        prefer: 'return=representation',
      }));
    } catch (error: unknown) {
      const errMsg = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(`PayPal capture failed for order ${orderId}: ${errMsg}`);

      try {
        await this.prisma.client.payment.create({
          data: {
            provider: 'paypal',
            providerPaymentId: `paypal_fail_${orderId}_${Date.now()}`,
            amount: due,
            currency: invoice.currency,
            status: 'FAILED',
            invoiceId,
            businessId: invoice.businessId,
          },
        });

        this.paypalConnector?.emitPaymentFailed(invoice.businessId, {
          amount: due,
          currency: invoice.currency,
          error: errMsg,
          invoiceId,
          externalId: orderId,
        }).catch((e) => this.logger.warn(`PayPal connector event emission failed: ${e.message}`));
      } catch (recordError: unknown) {
        const recErrMsg = recordError instanceof Error ? recordError.message : 'Unknown error';
        this.logger.error(`Failed to record failed PayPal payment: ${recErrMsg}`);
      }

      throw new Error('Failed to capture PayPal order', { cause: error });
    }

    if (result.status === 'COMPLETED') {
      const captureId = result.purchaseUnits?.[0]?.payments?.captures?.[0]?.id || orderId;

      // PayPal has taken the money: from here nothing is recorded FAILED,
      // nothing is announced as failed and the payer is not told to pay again.
      // V1-15c: the captured payment and its posting commit together (the
      // door every provider settlement uses); payment.create left it unposted.
      // Review (SEC-V15C-2, CR-V15C-1): that transaction can abort. An abort
      // that PayPal's own PAYMENT.CAPTURE.COMPLETED delivery caused by
      // recording this capture first (P2002) leaves it recorded; a transient
      // abort (P2028 behind a lock, P2034 a deadlock) is retried; when the
      // retries are spent the capture is left to that delivery, whose claim a
      // failure releases, so PayPal's redelivery records it (V1-15c).
      // W3-VOID-PROVIDER-RACE (VN-08): 'refused' when the invoice was voided while PayPal captured.
      let recorded: 'here' | 'elsewhere' | 'refused' | 'not' = 'not';
      for (let attempt = 1; recorded === 'not'; attempt += 1) {
        try {
          const created = await this.createPaymentWithPosting({
            provider: 'paypal',
            providerPaymentId: captureId,
            amount: due,
            currency: invoice.currency,
            status: 'SUCCESSFUL',
            invoiceId,
            businessId: invoice.businessId,
          });
          recorded = created ? 'here' : 'refused';
        } catch (e: unknown) {
          if (await this.paymentRecorded(captureId).catch(() => false)) {
            recorded = 'elsewhere';
            break;
          }
          if (attempt < PAYPAL_CAPTURE_RECORD_ATTEMPTS && isTransientPaymentAbort(e)) continue;
          this.logger.error(
            `PayPal captured order ${orderId} (capture ${captureId}, invoice ${invoiceId}) but it could not be recorded after ` +
              `${attempt} attempt(s): ${e instanceof Error ? e.message : e}. PayPal's PAYMENT.CAPTURE.COMPLETED delivery records it.`,
          );
          break;
        }
      }

      if (recorded === 'refused') {
        // VN-08 (D-76 pattern): PayPal took the money but the invoice is VOID; nothing is recorded on it.
        await this.refuseVoidInvoicePayment({
          provider: 'paypal',
          providerPaymentId: captureId,
          invoiceId,
          businessId: invoice.businessId,
          amount: due,
          currency: invoice.currency,
        });
        throw new ConflictException(
          'This invoice was voided while PayPal took the payment, so it was not recorded; the business has been told to refund it or record it by hand',
        );
      }

      if (recorded !== 'not') {
        await this.invoiceWorkflow.reconcileFromPayments(invoiceId).catch((e) => {
          this.logger.warn(`PayPal capture reconcile failed for invoice ${invoiceId}: ${e instanceof Error ? e.message : e}`);
        });
      }

      // Announced once, by whichever writer recorded it (the webhook announces its own).
      if (recorded === 'here') {
        const payer = result.payer as { emailAddress?: string; name?: { givenName?: string; surname?: string } } | undefined;
        this.paypalConnector?.emitPaymentReceived(invoice.businessId, {
          amount: due,
          currency: invoice.currency,
          invoiceId,
          payerEmail: payer?.emailAddress,
          payerName: payer?.name ? `${payer.name.givenName ?? ''} ${payer.name.surname ?? ''}`.trim() : undefined,
          externalId: captureId,
        }).catch((e) => this.logger.warn(`PayPal connector event emission failed: ${e.message}`));
      }
    }

    return {
      id: result.id,
      status: result.status,
      payer: result.payer,
    };
  }

  async assertPaypalOrderForInvoice(ordersController: OrdersController, orderId: string, invoice: { id: string; total: number; currency: string }): Promise<void> {
    if (!this._paypalDelegate) this._paypalDelegate = new PaymentsPaypalDelegate(this);
    return this._paypalDelegate.assertPaypalOrderForInvoice(ordersController, orderId, invoice);
  }

  async createInvoiceCheckout(invoiceId: string, gateway: 'stripe' | 'paypal' | 'wipay', returnUrl?: string, successUrl?: string, cancelUrl?: string): Promise<{ type: 'redirect'; redirectUrl: string } | { type: 'paypal_order'; orderId: string }> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.createInvoiceCheckout(invoiceId, gateway, returnUrl, successUrl, cancelUrl);
  }

  async resolveMassCommInvoiceId(invoiceId: string): Promise<string> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.resolveMassCommInvoiceId(invoiceId);
  }

  async createGenericCheckout(input: {
      payableType: 'invoice' | 'storefront_order' | 'event_ticket' | 'mass_comm';
      payableId: string;
      gateway: 'stripe' | 'paypal' | 'wipay';
      returnUrl?: string;
      successUrl?: string;
      cancelUrl?: string;
    }, viewer?: BareIdViewer): Promise<{ type: 'redirect'; redirectUrl: string } | { type: 'paypal_order'; orderId: string }> {
    if (!this._checkoutRoutingDelegate) this._checkoutRoutingDelegate = new PaymentsCheckoutRoutingDelegate(this);
    return this._checkoutRoutingDelegate.createGenericCheckout(input, viewer);
  }
}
