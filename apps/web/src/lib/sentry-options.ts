/**
 * FU-WEB-SENTRY-NEVER-INIT (P323): the options every runtime gives Sentry.init (src/instrumentation-client.ts, and
 * sentry.server.config.ts / sentry.edge.config.ts through src/instrumentation.ts).
 *
 * - With no DSN set (every test run, every environment that sets none) Sentry is disabled: `enabled: false`, so
 *   nothing it captures is sent anywhere.
 * - Each variable is read by its literal name, so Next inlines the NEXT_PUBLIC_ ones into the browser bundle.
 * - Every event, transaction and breadcrumb passes the scrubber below (P323 R1).
 * - Session Replay is not configured anywhere: it would send customers' screens to a third party (off until the owner
 *   rules; P323 ruling 2).
 */
const DEFAULT_TRACES_SAMPLE_RATE = 0.1;

/** A sample rate in [0, 1]; anything else (unset, empty, not a number, out of range) is the default. */
function sampleRate(value: string | undefined): number {
  const rate = value === undefined || value.trim() === "" ? Number.NaN : Number(value);
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : DEFAULT_TRACES_SAMPLE_RATE;
}

/**
 * P323 R1 (WEDGE B, security): nothing secret in a URL reaches Sentry. A path segment that is a capability (whoever
 * holds the link can pay, accept a quote, see a preview, unsubscribe) is masked to `<token>`. This is the census of
 * every such path: the web app's public pages (apps/web/src/app, outside /app) and the API routes they and the emails
 * call (apps/server/src controllers). A route added with a token in its path is added here, with its pin in
 * src/__tests__/sentry-scrub.test.ts. Each pattern's first group is kept; the segment after it is masked.
 */
const SEGMENT = String.raw`[^/?#\s"'<>]+`;
const mask = (prefix: string) => new RegExp(String.raw`(${prefix})${SEGMENT}`, "g");
export const TOKEN_PATHS: ReadonlyArray<readonly [string, RegExp]> = [
  ["web: /pay/link/[token]", mask(String.raw`\/pay\/link\/`)],
  ["web: /pay/[invoiceId]", new RegExp(String.raw`(\/pay\/)(?!link(?:[/?#\s"'<>]|$))${SEGMENT}`, "g")],
  ["web: /widgets/pay/[invoiceId]", mask(String.raw`\/widgets\/pay\/`)],
  ["web: /order/[token]", mask(String.raw`\/order\/`)],
  ["web: /public/invoice/[token]", mask(String.raw`\/public\/invoice\/`)],
  ["web: /quote/[token]", mask(String.raw`\/quote\/`)],
  ["web: /site/preview/[token]", mask(String.raw`\/site\/preview\/`)],
  ["api: marketplace/order-status/:token", mask(String.raw`\/marketplace\/order-status\/`)],
  ["api: commerce/public/invoice-link/:token", mask(String.raw`\/commerce\/public\/invoice-link\/`)],
  ["api: payments/public/invoice-link/:token", mask(String.raw`\/payments\/public\/invoice-link\/`)],
  ["api: commerce/public/quotes/:token", mask(String.raw`\/commerce\/public\/quotes\/`)],
  ["api: site/presence/preview/:token", mask(String.raw`\/site\/presence\/preview\/`)],
  ["api: marketing/unsubscribe/:token", mask(String.raw`\/marketing\/unsubscribe\/`)],
  ["api: marketing/track/open/:campaignId/:contactId/:token.gif", mask(String.raw`\/marketing\/track\/open\/${SEGMENT}\/${SEGMENT}\/`)],
  ["api: marketing/track/click/:campaignId/:contactId/:token", mask(String.raw`\/marketing\/track\/click\/${SEGMENT}\/${SEGMENT}\/`)],
  ["api: crm/privacy contact-exports/:token/download", mask(String.raw`\/contact-exports\/`)],
];

/** A URL or a path in any text (absolute, or starting with "/" after a non-word character): its query and fragment go. */
const URL_OR_PATH = /(?:https?:\/\/|(?<![\w:/.@-])\/)[^\s"'<>]*/g;
/** A `name=value` pair a secret is carried in, wherever it is left (a fragment on its own, a message). */
const SECRET_PAIR = /\b(?:access_token|refresh_token|id_token|provider_token|provider_refresh_token|token|code|email|password|secret|key)=[^&\s#"'<>]*/gi;
const EMAIL = /[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)+/gi;

/** One text, scrubbed: every URL without its query and fragment, every capability segment masked, no secret pair, no email. */
export function scrubUrl(text: string): string {
  let out = text.replace(URL_OR_PATH, (url) => url.replace(/[?#].*$/, ""));
  for (const [, pattern] of TOKEN_PATHS) out = out.replace(pattern, "$1<token>");
  return out.replace(SECRET_PAIR, "[Filtered]").replace(EMAIL, "[email]");
}

/** Every string in a Sentry payload (an event, a transaction, a breadcrumb), scrubbed; keys and other values kept. */
function scrubDeep(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubUrl(value);
  if (depth > 20 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => scrubDeep(item, depth + 1));
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) out[key] = scrubDeep(item, depth + 1);
  return out;
}

/** An error or a transaction event, scrubbed: request.url and headers, the transaction, spans, breadcrumbs, messages. */
export function scrubEvent<T>(event: T): T {
  return scrubDeep(event) as T;
}

/** A breadcrumb, scrubbed: its data.url, data.from, data.to and message, as every other string in it. */
export function scrubBreadcrumb<T>(breadcrumb: T): T {
  return scrubDeep(breadcrumb) as T;
}

export function sentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
  return {
    dsn,
    enabled: Boolean(dsn),
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || "development",
    release: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
    tracesSampleRate: sampleRate(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE),
    // P323 R1: nothing sent leaves without the scrubber (sendDefaultPii stays unset: no cookies, no IP, no user).
    beforeSend: <E>(event: E) => scrubEvent(event),
    beforeSendTransaction: <E>(event: E) => scrubEvent(event),
    beforeBreadcrumb: <B>(breadcrumb: B) => scrubBreadcrumb(breadcrumb),
  };
}
