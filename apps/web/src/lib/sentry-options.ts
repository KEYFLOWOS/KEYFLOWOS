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
 * P323 R1 and R2 (WEDGE B, security): nothing secret reaches Sentry. A path segment that is a capability (whoever
 * holds the link can pay, accept a quote, see a preview, unsubscribe) is masked to `<token>`. This is the census of
 * every such path: the web app's public pages (apps/web/src/app, outside /app) and the API routes they and the emails
 * call (apps/server/src controllers). A route added with a token in its path is added here, with its pin in
 * src/__tests__/sentry-scrub.test.ts. Each pattern's first group is kept; the segment after it is masked. Matching is
 * case-blind, takes doubled or encoded (%2F) slashes, and a path written with no leading slash ("GET pay/link/…").
 */
/** A path separator: one or more slashes, or an encoded one. */
const SEP = String.raw`(?:\/+|%2[fF])`;
/** One path segment: up to a separator, a query, a fragment, whitespace or a quote. */
const SEGMENT = String.raw`(?:(?!%2[fF])[^/?#\s"'<>])+`;
/** Any one segment, where a path has a segment that is not the token (a campaign id, a contact id). */
const ANY = Symbol("any segment");
/**
 * The pattern for a path whose segments are `parts`, then the token: the parts are kept (group 1) and the token masked.
 * Built from the segments' names, so no path-shaped string is written here (lib's path-template census reads those).
 * The first part follows a separator, or starts a word (a path with no leading slash).
 */
function mask(...parts: Array<string | typeof ANY>): RegExp {
  const name = (part: string | typeof ANY) => (part === ANY ? SEGMENT : part.replace(/[-.]/g, (c) => `\\${c}`));
  const [first, ...rest] = parts;
  const prefix = String.raw`(?:${SEP}|(?<![\w.%-]))` + name(first) + rest.map((part) => SEP + name(part)).join("");
  return new RegExp(String.raw`(${prefix}${SEP})${SEGMENT}`, "gi");
}
export const TOKEN_PATHS: ReadonlyArray<readonly [string, RegExp]> = [
  ["web: /pay/link/[token]", mask("pay", "link")],
  // Any /pay/<id> but /pay/link itself (the pay-link page's own segment).
  ["web: /pay/[invoiceId]", new RegExp(String.raw`((?:${SEP}|(?<![\w.%-]))pay${SEP})(?!link(?:[/?#\s"'<>%]|$))${SEGMENT}`, "gi")],
  ["web: /widgets/pay/[invoiceId]", mask("widgets", "pay")],
  ["web: /order/[token]", mask("order")],
  ["web: /public/invoice/[token]", mask("public", "invoice")],
  ["web: /quote/[token]", mask("quote")],
  ["web: /site/preview/[token]", mask("site", "preview")],
  ["api: marketplace/order-status/:token", mask("marketplace", "order-status")],
  ["api: commerce/public/invoice-link/:token", mask("commerce", "public", "invoice-link")],
  ["api: payments/public/invoice-link/:token", mask("payments", "public", "invoice-link")],
  // P323 R2 (review A, item 4): the PayPal order id a capture names is a payment capability too.
  ["api: payments/public/invoice-link/:token/paypal/capture/:orderId", mask("paypal", "capture")],
  ["api: commerce/public/quotes/:token", mask("commerce", "public", "quotes")],
  ["api: site/presence/preview/:token", mask("site", "presence", "preview")],
  ["api: marketing/unsubscribe/:token", mask("marketing", "unsubscribe")],
  ["api: marketing/track/open/:campaignId/:contactId/:token.gif", mask("marketing", "track", "open", ANY, ANY)],
  ["api: marketing/track/click/:campaignId/:contactId/:token", mask("marketing", "track", "click", ANY, ANY)],
  ["api: crm/privacy contact-exports/:token/download", mask("contact-exports")],
];

/**
 * P323 R2 (F2, availability): every text is cut to this many characters before anything else runs on it, so the
 * scrub's work is bounded whatever a page or a request puts in a message, a breadcrumb or a URL.
 */
export const SCRUB_MAX_CHARS = 4096;
const CUT = "…[cut]";

/**
 * A URL or a path in any text: any scheme (http, https, ws, wss, app, …), a path starting with "/" after a non-word
 * character, or a scheme-less host/path ("keyflowos.example/pay/…"). Its user:pass@, query and fragment go. Every
 * alternative starts only where a word does not continue, so the pattern is tried once per word, not per character.
 */
const URL_OR_PATH = /(?:(?<![\w+.-])[a-z][a-z0-9+.-]{0,15}:\/\/|(?<![\w:/.@%-])\/|(?<![\w@.%/-])(?:[a-z0-9-]{1,63}\.){1,8}[a-z]{2,24}(?::\d{1,5})?\/)[^\s"'<>]*/gi;
/** The names a secret is carried under, in a pair or as an object key. */
const SECRET_NAME = String.raw`[\w-]{0,40}?(?:token|secret|password|passwd|pwd|api[-_]?key|apikey|key|otp|invite|signature|session(?:[-_]?id)?|code|email|auth|state|payerid)`;
/** `"name": "value"` (JSON). */
const SECRET_JSON = new RegExp(String.raw`"(${SECRET_NAME})"\s*:\s*"[^"]*"`, "gi");
/** `name=value` and `name: value`, the value up to a separator. A name starts a word, so it is tried once per word. */
const SECRET_PAIR = new RegExp(String.raw`(?<![\w-])(${SECRET_NAME})(\s*[=:]\s*)(?:(?:Bearer|Basic)\s+)?[^&\s#"'<>,;}]*`, "gi");
/** A bearer or basic credential, wherever it is left. */
const CREDENTIAL = /\b(Bearer|Basic)\s+[\w.~+/=-]+/gi;
/** An email address (or %40-encoded). Bounded and anchored to a word's start: linear (F2). */
const EMAIL = /(?<![\w.+-])[\w.+-]{1,64}(?:@|%40)[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/gi;
/** A key whose value is a secret, whatever the value looks like (F3). */
const SECRET_KEY = /token|secret|password|passwd|pwd|authorization|cookie|api[-_]?key|session|otp|signature/i;
/**
 * Keys dropped wherever they are (F1; review A R2 item 2): a query, a fragment or a request header in span, trace and
 * breadcrumb data, and Next's router state (next-router-state-tree: URL-encoded JSON of the route's params, such as
 * a quote's token; next-url; x-nextjs-*), as a header or an attribute.
 */
const DROP_KEY = /^(?:http\.query|url\.query|http\.fragment|http\.(?:request|response)\.header\..*|next[-_]router[-_]state[-_]tree|next[-_]url|x[-_]nextjs[-_].*)$/i;
/** The headers kept, in any `headers` object (review A R2 item 1): exactly these four, any case; every other goes. */
const HEADER_ALLOW = new Set(["user-agent", "accept", "accept-language", "content-type"]);
/** Stack-frame file keys: they keep their route segment (source maps are matched on it); only a query goes. */
const FRAME_FILE_KEYS = new Set(["filename", "abs_path"]);
/** How deep the walk goes; anything deeper is filtered, never passed (F4). */
const MAX_DEPTH = 20;

const cut = (text: string) => (text.length > SCRUB_MAX_CHARS ? text.slice(0, SCRUB_MAX_CHARS) + CUT : text);
/**
 * Percent-encoded text decoded (review A R2 item 3: an OAuth callback URL, with its code, encoded inside the login
 * redirect's `from`), up to three times for double encoding. Each run of escapes is decoded on its own: linear, and a
 * malformed one is left as it is.
 */
function decoded(text: string): string {
  let out = text;
  for (let pass = 0; pass < 3 && /%[0-9a-f]{2}/i.test(out); pass += 1) {
    const next = out.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
    if (next === out) break;
    out = cut(next);
  }
  return out;
}
/** A URL's user:pass@, query and fragment removed. */
const bareUrl = (url: string) => url.replace(/^([a-z][a-z0-9+.-]{0,15}:\/\/)[^/@\s]*@/i, "$1").replace(/[?#].*$/, "");

/**
 * One text, scrubbed: cut first, then decoded; every URL bare; every capability segment masked; no secret pair,
 * credential or email. A pass can lengthen the text ("<token>", "[Filtered]"): it is cut after each one, so no pass
 * reads past the cap and what is sent stays bounded.
 */
export function scrubUrl(text: string): string {
  let out = cut(decoded(cut(text)));
  out = cut(out.replace(URL_OR_PATH, bareUrl));
  for (const [, pattern] of TOKEN_PATHS) out = cut(out.replace(pattern, "$1<token>"));
  out = cut(out.replace(SECRET_JSON, '"$1":"[Filtered]"'));
  out = cut(out.replace(CREDENTIAL, "$1 [Filtered]"));
  out = cut(out.replace(SECRET_PAIR, "$1$2[Filtered]"));
  if (out.includes("@") || /%40/i.test(out)) out = cut(out.replace(EMAIL, "[email]"));
  return out;
}

/** A stack frame's file: its route segment kept, its user:pass@, query and fragment gone. */
const scrubFrameFile = (text: string) => cut(text).replace(URL_OR_PATH, bareUrl).replace(/[?#].*$/, "");

/** The request's headers, reduced to HEADER_ALLOW (any case), each value scrubbed. */
function allowedHeaders(headers: unknown): Record<string, unknown> | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(headers as Record<string, unknown>)) {
    if (HEADER_ALLOW.has(name.toLowerCase())) out[name] = typeof value === "string" ? scrubUrl(value) : value;
  }
  return out;
}

/** Every value in a Sentry payload (an event, a transaction, a breadcrumb), scrubbed: keys and values alike. */
function scrubDeep(value: unknown, depth = 0, key = ""): unknown {
  if (typeof value === "string") return FRAME_FILE_KEYS.has(key) ? scrubFrameFile(value) : scrubUrl(value);
  if (value === null || typeof value !== "object") return value;
  if (depth > MAX_DEPTH) return "[Filtered]";
  if (Array.isArray(value)) return value.map((item) => scrubDeep(item, depth + 1));
  if (value instanceof URL) return scrubUrl(value.href);
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return scrubDeep({ name: value.name, message: value.message, stack: value.stack }, depth + 1);
  const entries = value instanceof Map ? [...value.entries()].map(([k, v]) => [String(k), v] as const) : Object.entries(value);
  const out: Record<string, unknown> = {};
  for (const [name, item] of entries) {
    if (DROP_KEY.test(name)) continue;
    if (/^headers$/i.test(name)) {
      out[name] = allowedHeaders(item);
      continue;
    }
    out[scrubUrl(name)] = SECRET_KEY.test(name) ? "[Filtered]" : scrubDeep(item, depth + 1, name);
  }
  return out;
}

/**
 * An error or a transaction event, scrubbed. The request (F1) loses its cookies, body, query string and server
 * environment outright (no value-shaped scrub can tell a session cookie or a JSON body from data), and keeps only
 * HEADER_ALLOW's headers; then every remaining value is scrubbed.
 */
export function scrubEvent<T>(event: T): T {
  if (!event || typeof event !== "object") return event;
  const copy = { ...(event as Record<string, unknown>) };
  const request = copy.request;
  if (request && typeof request === "object") {
    const { cookies: _cookies, data: _data, query_string: _query, env: _env, headers, ...rest } = request as Record<string, unknown>;
    copy.request = { ...rest, ...(headers === undefined ? {} : { headers: allowedHeaders(headers) }) };
  }
  return scrubDeep(copy) as T;
}

/** A breadcrumb, scrubbed: its data.url, data.from, data.to and message, as every other value in it. */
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
