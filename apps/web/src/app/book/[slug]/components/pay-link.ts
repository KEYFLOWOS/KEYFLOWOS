/**
 * D-244 (D-07: token links only), FU-BOOKING-PAY-METHOD-MINORS, and
 * FU-BPM-PAYLINK-HOSTS (owner ruling D-409): the one pay-link check the booking
 * page and OrderConfirmation share.
 *
 * A token invoice link must be a same-site `/public/invoice/<token>` path or an
 * absolute URL on one of the app's own origins (canonical KeyFlowOS origins,
 * configured NEXT_PUBLIC_APP_URL / NEXT_PUBLIC_SITE_URL, current window origin,
 * or localhost/127.0.0.1 over http in local dev) — never an arbitrary third-party
 * host, never userinfo, never query/fragment/path-traversal, and never downgraded
 * HTTP on a non-local origin.
 *
 * External checkout links (when permitted) are restricted to named payment
 * providers over HTTPS only (Stripe, PayPal, WiPay).
 */

const TOKEN_INVOICE_PATH = /^\/public\/invoice\/[A-Za-z0-9_-]+$/;

const DEFAULT_APP_ORIGINS: ReadonlyArray<string> = [
  "https://keyflowos.com",
  "https://www.keyflowos.com",
  "https://app.keyflowos.com",
];

const NAMED_PROVIDER_EXACT_HOSTS = new Set([
  "checkout.stripe.com",
  "pay.stripe.com",
  "invoice.stripe.com",
  "billing.stripe.com",
  "paypal.com",
  "www.paypal.com",
  "sandbox.paypal.com",
  "www.sandbox.paypal.com",
  "wipayfinancial.com",
]);

const NAMED_PROVIDER_HOST_SUFFIXES: ReadonlyArray<string> = [".wipayfinancial.com"];

function parseSafeOrigin(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function isLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "localhost" || lower === "127.0.0.1";
}

function resolveAllowedAppOrigins(extraOrigins?: ReadonlyArray<string>): Set<string> {
  const origins = new Set<string>(DEFAULT_APP_ORIGINS);
  if (typeof window !== "undefined" && window.location?.origin) {
    const current = parseSafeOrigin(window.location.origin);
    if (current) origins.add(current);
  }
  if (typeof process !== "undefined" && process.env) {
    for (const envUrl of [process.env.NEXT_PUBLIC_APP_URL, process.env.NEXT_PUBLIC_SITE_URL]) {
      const configured = parseSafeOrigin(envUrl);
      if (configured) origins.add(configured);
    }
  }
  if (extraOrigins) {
    for (const raw of extraOrigins) {
      const origin = parseSafeOrigin(raw);
      if (origin) origins.add(origin);
    }
  }
  return origins;
}

function isNamedPaymentProviderHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (NAMED_PROVIDER_EXACT_HOSTS.has(lower)) return true;
  return NAMED_PROVIDER_HOST_SUFFIXES.some(
    (suffix) => lower.endsWith(suffix) && lower.length > suffix.length,
  );
}

export interface PayLinkCheckOptions {
  allowedOrigins?: ReadonlyArray<string>;
}

export function isTokenInvoiceUrl(
  url: string | undefined,
  options?: PayLinkCheckOptions,
): url is string {
  if (typeof url !== "string" || !url) return false;
  if (url !== url.trim() || /[\u0000-\u001F\u007F\s\\?#]/.test(url)) return false;

  if (url.startsWith("/")) {
    if (url.startsWith("//")) return false;
    return TOKEN_INVOICE_PATH.test(url);
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.username || parsed.password) return false;
  if (parsed.search || parsed.hash) return false;

  const isLocal = isLocalHostname(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    return false;
  }

  if (!TOKEN_INVOICE_PATH.test(parsed.pathname)) return false;

  // Reject path traversal or percent-encoded path tricks that URL normalization altered.
  const rawAfterOrigin = url.slice(parsed.origin.length);
  if (rawAfterOrigin !== parsed.pathname) return false;

  if (isLocal) return true;
  return resolveAllowedAppOrigins(options?.allowedOrigins).has(parsed.origin.toLowerCase());
}

/** Named payment provider checkout URLs (Stripe, PayPal, WiPay) over HTTPS with no userinfo (D-409). */
export function isNamedPaymentProviderUrl(url: string | undefined): url is string {
  if (typeof url !== "string" || !url) return false;
  if (url !== url.trim() || /[\u0000-\u001F\u007F\s\\]/.test(url)) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  return isNamedPaymentProviderHost(parsed.hostname);
}

/** D-409 combined pay-link check: own-origin token invoice URL or named payment provider URL. */
export function isAllowedPayLinkUrl(
  url: string | undefined,
  options?: PayLinkCheckOptions,
): url is string {
  return isTokenInvoiceUrl(url, options) || isNamedPaymentProviderUrl(url);
}

/** The valid pay links of a checkout's booking results, in booking order, each once. */
export function tokenPayLinks(
  refs: ReadonlyArray<{ invoiceUrl?: string }>,
  options?: PayLinkCheckOptions,
): string[] {
  return [...new Set(refs.map((r) => r.invoiceUrl).filter((u): u is string => isTokenInvoiceUrl(u, options)))];
}
