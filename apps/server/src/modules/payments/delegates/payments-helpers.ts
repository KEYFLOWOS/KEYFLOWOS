import type { Prisma } from '@prisma/client';
import type { Client, OrdersController } from '@paypal/paypal-server-sdk';
import { isLostTransactionConflict } from '../../../core/prisma/transaction-conflict';
import { storePaypalCredentials } from '../storefront-checkout-methods';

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

export interface PaymentsHost {
  readonly logger: import('@nestjs/common').Logger;
  readonly prisma: import('../../../core/prisma/prisma.service').PrismaService;
  readonly commerceService: import('../../commerce/commerce.service').CommerceService;
  readonly invoiceWorkflow: import('../../commerce/invoice-workflow.service').InvoiceWorkflowService;
  readonly revenuePosting: import('../../finance/revenue-posting.service').RevenuePostingService;
  readonly wipayConnector?: import('../../../core/connectors/implementations/wipay.connector').WiPayConnector;
  readonly paypalConnector?: import('../../../core/connectors/implementations/paypal.connector').PayPalConnector;
  readonly stripeConnector?: import('../../../core/connectors/implementations/stripe.connector').StripeConnector;
  readonly storeOrderService?: import('../../site/store-order.service').StoreOrderService;
  resolveLegacyModules(): import('../../identity/legacy-modules.service').LegacyModulesService;
  createPaymentWithPosting(data: import('@prisma/client').Prisma.PaymentUncheckedCreateInput): Promise<any>;
  refuseVoidInvoicePayment(input: {
    provider: 'stripe' | 'paypal' | 'wipay';
    providerPaymentId: string;
    claimedEventId?: string;
    invoiceId: string;
    businessId: string;
    amount: number;
    currency: string;
  }): Promise<void>;
  keepInvoiceVoidRefusal(input: {
    provider: 'stripe' | 'paypal' | 'wipay';
    claimedEventId?: string;
    key: string;
    businessId: string;
    label: string;
  }): Promise<void>;
  createRefundWithPosting(
    original: RefundOriginal,
    refund: ProviderRefund,
    amountToRecord: (tx: import('@prisma/client').Prisma.TransactionClient) => Promise<number>,
    alsoLinkedBy?: string[],
    refunder?: { actorId: string | null; initiatedBy?: string | null },
    onRecorded?: (tx: import('@prisma/client').Prisma.TransactionClient, amount: number) => Promise<void>,
  ): Promise<any>;
  cappedAtWhatIsLeft(amount: number, leftCents: number, original: RefundOriginal, refund: ProviderRefund): number;
  createRefundWithPostingByInvoice(
    invoice: { invoiceId: string; businessId: string },
    refund: ProviderRefund,
    requested: number,
  ): Promise<any>;
  releaseProviderEvent(provider: string, providerEventId: string | undefined): Promise<void>;
  underProviderEventClaim<T>(provider: string, providerEventId: string | undefined, run: () => Promise<T>): Promise<T>;
  paymentRecorded(providerPaymentId: string | undefined): Promise<boolean>;
  refundAlreadyRecorded(provider: string, refundId: string | undefined): (e: unknown) => Promise<null>;
  maybeCompleteStorefrontOrder(
    orderId: string,
    providerPaymentId: string,
    provider: 'stripe' | 'paypal',
    paid?: { amount: unknown; currency: unknown },
    paypalVerifiedFor?: string | null,
    stripeVerifiedFor?: string | null,
    providerReference?: string | null,
  ): Promise<boolean>;
  assertBareIdInvoiceOpen(invoiceId: string, viewer: BareIdViewer): Promise<void>;
  assertBareIdInvoiceWriteOpen(invoiceId: string, viewer: BareIdViewer, unknownError: Error): Promise<void>;
  assertInvoicePayable(status: string, invoiceId: string): void;
  creditAwareBalanceOf(invoice: {
    id: string;
    businessId: string;
    status: string;
    total: unknown;
    currency: string | null;
  }): Promise<import('../../commerce/invoice-workflow.service').CreditAwareBalance>;
  checkoutAmountOf(invoice: {
    id: string;
    businessId: string;
    status: string;
    total: unknown;
    currency: string | null;
  }): Promise<number>;
  createStripeCheckout(invoiceId: string, successUrl: string, cancelUrl: string): Promise<{ redirectUrl: string }>;
  createWipayCheckout(invoiceId: string, returnUrl: string): Promise<{ redirectUrl: string }>;
  createPaypalOrder(invoiceId: string): Promise<{ orderId: string }>;
  createStorePayment(input: {
    orderId: string;
    amount: number;
    currency: string;
    method: string;
    businessId: string;
    returnUrl?: string;
  }): Promise<{ paymentId?: string; redirectUrl?: string; status: string }>;
  assertStoreCheckoutOffered(businessId: string): Promise<void>;
  stripeRefundToRecord(tx: Prisma.TransactionClient, original: RefundOriginal, refund: { amountMinor: number; charge: string; cumulative: boolean }): Promise<number>;
  getPaypalClient(clientId?: string, clientSecret?: string): { client: Client; ordersController: OrdersController } | null;
  listGateways(businessId: string, payableCurrency: string | null | undefined, surface: 'invoice' | 'storefront'): Promise<GatewayInfo[]>;
  verifyStripeSignature(rawPayload: string, signatureHeader: string, secret: string): boolean;
  verifyStoreStripeRefundSignature(rawPayload: string, signatureHeader: string, obj: unknown): Promise<string | null>;
  bindStripeRefundEvent(event: { id?: string; type?: string; data?: { object?: unknown } }, signedForBusinessId: string | null, refusedProvider: StripeRefusedProvider): Promise<void>;
  bindStripePaymentEvent(event: { id?: string; type?: string; data?: { object?: unknown } }, signedForBusinessId: string | null, refusedProvider: StripeRefusedProvider): Promise<void>;
  refuseStripePaymentEvent(event: { id?: string; type?: string }, target: { kind: 'invoice' | 'order'; id: string; businessId: string }, reason: string, refusedProvider: StripeRefusedProvider): Promise<never>;
  processStripeChargeOrSession(eventType: string, obj: any, eventId: string | undefined, signedForBusinessId?: string | null): Promise<void>;
  processStripeRefund(eventType: string, obj: any, signedForBusinessId: string | null): Promise<void>;
  stripeStorefrontSettlementOf(payment: { providerPaymentId: string; invoiceId: string; businessId: string }): Promise<{ orderId: string; businessId: string } | null>;
  stripeStoreOrderPaymentByOrderId(orderId: string, businessId: string, lookupIds: string[]): Promise<{ payment: RefundOriginal | null; unsettledOrder: boolean }>;
  platformRefundOriginal(eventType: string, charge: string, paymentIntent: string | null, originalWhere: Prisma.PaymentWhereInput, owns: Map<string, boolean>): Promise<RefundOriginal | null>;
  onPlatformAccount(businessIds: string[]): Promise<Set<string>>;
  verifyPaypalSignature(headers: Record<string, string | undefined>, rawPayload: string, sandbox: boolean, creds?: PaypalWebhookCredentials): Promise<boolean>;
  resolvePaypalBusinessCreds(resource: any, eventType?: string): Promise<PaypalWebhookCredentials | null>;
  paypalAppOfInvoice(businessId: string): Promise<string | null>;
  resolvePaypalStorefrontCreds(resource: any): Promise<PaypalWebhookCredentials | null>;
  paypalStorefrontSettlementOf(captureId: string | undefined): Promise<{ orderId: string; businessId: string; metaData: unknown } | null>;
  processPaypalOrderCompleted(resource: any, eventId?: string, verifier?: PaypalVerifier): Promise<void>;
  resolvePaypalInvoiceId(resource: any): Promise<{ invoiceId: string; businessId: string } | null>;
  processPaypalCaptureCompleted(resource: any, eventId?: string, verifier?: PaypalVerifier): Promise<void>;
  processPaypalRefund(resource: any, eventId?: string, verifier?: PaypalVerifier): Promise<void>;
  paypalStoreRefundToRecord(tx: Prisma.TransactionClient, original: RefundOriginal, refundId: string, amount: number): Promise<number>;
  invoicePaymentStatus(invoiceId: string): Promise<{
    status: string;
    paid: number;
    remaining: number;
    currency: string;
    lastPaymentAt: Date | null;
    credited?: number;
  }>;
  keepWipayRequestedAmount(invoice: { id: string; businessId: string }, amount: number): Promise<void>;
  wipayRequestedInvoiceTotals(invoice: { id: string; businessId: string; total: unknown }): Promise<number[]>;
  refuseWipayCurrency(input: {
    transactionId: string;
    payableType: 'invoice' | 'order';
    payableId: string;
    businessId: string;
    currency: string | null | undefined;
    total: number;
  }): Promise<{ success: boolean; invoiceId?: string; message: string }>;
  refuseWipayPlatformAccount(input: {
    transactionId: string;
    payableType: 'invoice' | 'order';
    payableId: string;
    businessId: string;
    currency: string | null | undefined;
    total: number;
  }): Promise<{ success: boolean; invoiceId?: string; message: string }>;
  refuseWipayForVoidInvoice(invoice: { id: string; businessId: string; currency: string }, transactionId: string, total: number, claimed: boolean): Promise<{ success: boolean; invoiceId?: string; message: string }>;
  createInvoiceCheckout(invoiceId: string, gateway: 'stripe' | 'paypal' | 'wipay', returnUrl?: string, successUrl?: string, cancelUrl?: string): Promise<{ type: 'redirect'; redirectUrl: string } | { type: 'paypal_order'; orderId: string }>;
  resolveMassCommInvoiceId(invoiceId: string): Promise<string>;
}
