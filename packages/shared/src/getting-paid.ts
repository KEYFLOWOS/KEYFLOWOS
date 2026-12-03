/**
 * CHECKOUT-GETTING-PAID (FU-L-061, RND-D-V1-JOURNEYS section 3.1; rulings D-18, D-69, D-105, D-106, D-138, D-333,
 * D-388): the one reading of Settings > Getting paid.
 *
 * Settings > Getting paid (apps/web payments-tab.tsx) saves flat keys in the business's `metaData`: `cashEnabled`,
 * `bankTransferEnabled` with the bank details (`bankName`, `bankAccountNumber`, `bankRoutingNumber`, `bankBranch`,
 * `bankInstructions`), and each gateway's own credentials (WiPay, PayPal, Stripe). Before this reader, the readers of
 * that setting were written separately: the web checkout offered Cash always and Bank transfer never, the server's
 * method gate took CASH and MANUAL from anyone, store readiness read `metaData.paymentConfig` (a key nothing writes,
 * so its "No Payment Method" blocker failed for every business) and the Today tick read its own mix.
 *
 * Every reader now goes through readGettingPaid: the storefront gateway list and the booking and order method gates
 * (server), store readiness and the Today tick (server), and the public checkout (web, through publicGettingPaid on
 * the public business read). It is general and per business (D-388): no business is special-cased.
 *
 * Gateways count only with the business's OWN complete credentials (the server's resolveWipayMerchant,
 * storePaypalCredentials and storeStripeCredentials, which a server test keeps in step with this reader): WiPay an API
 * key that is not WiPay's public sandbox key plus an account number (D-105); PayPal a client id, a secret and a
 * webhook id (D-138); Stripe a publishable key, a secret key and a webhook secret (D-138). The platform's env never
 * stands in. Currency rules (WiPay TTD only, D-69; PayPal's currencies, D-106) are per amount and stay with the
 * gateway list.
 *
 * Owner question OQ-JRN-03 (recommended default, applied here until the owner rules): a business that never saved
 * Getting paid (no `cashEnabled` key) is offered Cash, as before, and not Bank transfer; only an explicit
 * `cashEnabled: false` hides Cash. Bank transfer is offered only when it is turned on AND its bank name and account
 * number are saved, so the customer always has somewhere to pay.
 */

/** The bank details a customer is shown for Bank transfer (as Getting paid saved them). */
export interface GettingPaidBankDetails {
  bankName: string;
  bankAccountNumber: string;
  bankRoutingNumber: string | null;
  bankBranch: string | null;
  bankInstructions: string | null;
}

/** What Settings > Getting paid lets a customer pay with, for one business. */
export interface GettingPaid {
  /** The business's own WiPay key (not the public sandbox key) and account number (D-105). */
  wipay: boolean;
  /** The business's own PayPal client id, secret and webhook id (D-138). */
  paypal: boolean;
  /** The business's own Stripe publishable key, secret key and webhook secret (D-138). */
  stripe: boolean;
  /** Cash (and MANUAL, "Cash / Manual Payment") is offered: not explicitly turned off (OQ-JRN-03 default). */
  cash: boolean;
  /** Bank transfer is offered: turned on, with a bank name and an account number saved. */
  bankTransfer: boolean;
  /** The bank details shown for Bank transfer; null when Bank transfer is not offered. */
  bank: GettingPaidBankDetails | null;
  /**
   * The owner has set up at least one way to get paid: a gateway's complete credentials, Cash explicitly turned on,
   * or Bank transfer offered. The OQ-JRN-03 default (Cash for a business that never saved) is not a set-up, so the
   * Today tick and store readiness still ask the owner to choose.
   */
  configured: boolean;
}

/** The checkout methods (normalised, as the server's gates read them) that are paid outside a provider (D-18). */
export const OFFLINE_CHECKOUT_METHODS: readonly string[] = Object.freeze(['CASH', 'MANUAL', 'BANK_TRANSFER']);

/** WiPay's public sandbox key: never a business's key (SEC-W10WK-1). */
const WIPAY_PUBLIC_SANDBOX_KEY = '123';

function settingsOf(metaData: unknown): Record<string, unknown> {
  return metaData !== null && typeof metaData === 'object' && !Array.isArray(metaData) ? (metaData as Record<string, unknown>) : {};
}

/** A saved text value: a non-blank string, as stored; else null. */
function saved(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** A saved WiPay value, as resolveWipayMerchant reads it: a non-blank string or a finite number. */
function savedWipay(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key];
  if (typeof value === 'string') return value.trim() === '' ? null : value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

/** Reads Settings > Getting paid from a business's `metaData` (anything else reads as nothing saved). */
export function readGettingPaid(metaData: unknown): GettingPaid {
  const meta = settingsOf(metaData);
  const wipayKey = savedWipay(meta, 'wipayApiKey');
  const wipay = wipayKey !== null && wipayKey.trim() !== WIPAY_PUBLIC_SANDBOX_KEY && savedWipay(meta, 'wipayAccountNumber') !== null;
  const paypal = saved(meta, 'paypalClientId') !== null && saved(meta, 'paypalClientSecret') !== null && saved(meta, 'paypalWebhookId') !== null;
  const stripe =
    saved(meta, 'stripePublishableKey') !== null && saved(meta, 'stripeSecretKey') !== null && saved(meta, 'stripeWebhookSecret') !== null;
  const cash = meta.cashEnabled !== false;
  const bankName = saved(meta, 'bankName');
  const bankAccountNumber = saved(meta, 'bankAccountNumber');
  const bank: GettingPaidBankDetails | null =
    meta.bankTransferEnabled === true && bankName !== null && bankAccountNumber !== null
      ? {
          bankName,
          bankAccountNumber,
          bankRoutingNumber: saved(meta, 'bankRoutingNumber'),
          bankBranch: saved(meta, 'bankBranch'),
          bankInstructions: saved(meta, 'bankInstructions'),
        }
      : null;
  const bankTransfer = bank !== null;
  return {
    wipay,
    paypal,
    stripe,
    cash,
    bankTransfer,
    bank,
    configured: wipay || paypal || stripe || meta.cashEnabled === true || bankTransfer,
  };
}

/**
 * Whether an offline checkout method (CASH, MANUAL or BANK_TRANSFER, normalised) is offered by these settings:
 * CASH and MANUAL with Cash, BANK_TRANSFER with Bank transfer. Any other method is not an offline method: false.
 */
export function offlineMethodOffered(gettingPaid: GettingPaid, method: string): boolean {
  if (method === 'CASH' || method === 'MANUAL') return gettingPaid.cash;
  if (method === 'BANK_TRANSFER') return gettingPaid.bankTransfer;
  return false;
}

/**
 * What a public page may show of Getting paid: the offline methods and, when Bank transfer is offered, the bank
 * details the customer pays into. No gateway credential or gateway flag: which gateways a store takes is answered by
 * its storefront gateway list, per amount.
 */
export interface PublicGettingPaid {
  cash: boolean;
  bankTransfer: GettingPaidBankDetails | null;
}

export function publicGettingPaid(metaData: unknown): PublicGettingPaid {
  const read = readGettingPaid(metaData);
  return { cash: read.cash, bankTransfer: read.bank };
}
