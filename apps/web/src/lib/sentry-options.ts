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
let separators = 0;
/**
 * A path separator: a run of slashes or backslashes (JSON-escaped slashes, and the backslash a browser reads as a
 * slash: P323 R3, R4), with any "./" segments in it (R4: /quote/./X), or an encoded slash. P323 R4 (review A item 2,
 * availability): the run is matched atomically (a lookahead capture, then its backreference), so it is never
 * re-tried shorter; with the lookbehind in `mask` (a run is entered only at its first character) every census pattern
 * is linear on a run of slashes, where it was quadratic. Each use gets its own group name.
 */
function sep(): string {
  const group = `sep${(separators += 1)}`;
  return String.raw`(?:(?=(?<${group}>(?:[\\/](?:\.[\\/])*)+))\k<${group}>|%2[fF])`;
}
/** Where a path's first part may start: after a separator entered at its first character, or at a word's start. */
/**
 * Where a separator run may be entered: at its first character only. P323 R5 (review A of R4, BLOCKER 1): not after
 * a separator, and not after a separator and a dot (the middle of a "/./" run), so a run of dot segments is entered
 * once, as a run of slashes is. R4 entered "/./" at every "/" after the ".", and each entry scanned the rest of the run.
 */
const ENTRY = String.raw`(?<![\\/])(?<![\\/]\.)`;
const START = () => String.raw`(?:${ENTRY}${sep()}|(?<![\w.%\\/-]))`;
const ENTRIES = new RegExp(String.raw`${ENTRY}(?=[\\/]|%2[fF])`, "g");
/**
 * How many places in `text` the census masks may enter a separator run (where their work on it starts). Each entry
 * scans its run once (the separator is atomic), so the masks' work is linear when this is one per run. Pinned by S5-01.
 */
export function censusEntries(text: string): number {
  let n = 0;
  for (const _ of text.matchAll(ENTRIES)) n += 1;
  return n;
}
/** One path segment: up to a separator, a query, a fragment, whitespace, a quote or a backslash. */
const SEGMENT = String.raw`(?:(?!%2[fF])[^/\\?#\s"'<>])+`;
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
  const prefix = START() + name(first) + rest.map((part) => sep() + name(part)).join("");
  // P323 R3: the token is masked past whitespace too ("/pay/link/ tok_…", a line break).
  return new RegExp(String.raw`(${prefix}${sep()})\s*${SEGMENT}`, "gi");
}
export const TOKEN_PATHS: ReadonlyArray<readonly [string, RegExp]> = [
  ["web: /pay/link/[token]", mask("pay", "link")],
  // Any /pay/<id> but /pay/link itself (the pay-link page's own segment).
  ["web: /pay/[invoiceId]", new RegExp(String.raw`(${START()}pay${sep()})\s*(?!link(?:[/\\?#\s"'<>%]|$))${SEGMENT}`, "gi")],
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
/** The names a secret is carried under, in a pair (P323 R3: cookie, jwt, sig, hash, pin, cvv, card, pass…). */
const SECRET_NAME = String.raw`[\w-]{0,40}?(?:token|secret|pass(?:word|wd|phrase)?|pwd|api[-_]?key|apikey|key|otp|invite|sig(?:nature)?|session(?:[-_]?id)?|code|email|auth|state|payerid|cookie|jwt|hash|pin|cvc|cvv|card|credentials?|bearer)`;
/** `"name": "value"` (JSON). */
const SECRET_JSON = new RegExp(String.raw`"(${SECRET_NAME})"\s*:\s*"(?:[^"\\]|\\.)*"`, "gi"); // R4: escaped quotes too
/**
 * `name=value`, `name: value`, `name => value` and `name is value` (P323 R3), the value quoted (single, double,
 * JSON-escaped double) or up to a separator. A name starts a word, so it is tried once per word.
 */
const SECRET_PAIR = new RegExp(
  String.raw`(?<![\w-])(${SECRET_NAME})((?:\\?["'])?\s*(?:=>|[=:])\s*|\s+is\s+)` +
    String.raw`(?:\\?"(?:[^"\\]|\\(?!"))*\\?"|'[^'\n]*'|(?:(?:Bearer|Basic)\s+)?[^&\s#"'<>,;}\\]*)`,
  "gi",
);
/**
 * P323 R3: an Authorization header written as text, whatever its scheme: the credential and every `name=value`
 * parameter after it (Digest's username=…, response=…). The text after it stays.
 */
const AUTH_LINE = /(?<![\w-])((?:proxy-)?authorization)(\s*[:=]\s*)(?:[a-z][\w-]*\s+)?[^\s,;"'<>]+(?:\s*,\s*[\w-]+=(?:"[^"\n]*"|[^\s,;"'<>]*))*/gi;
/** P323 R3: a Cookie or Set-Cookie header written as text: every cookie and attribute in it, to the end of the line. */
/**
 * P323 R4 (review A item 4): a compound secret name and its value with no "=" or ":" between them ("access_token X",
 * "client_secret X"). Only compound names (a prefix, then _ or -), so "the token expired" is left alone.
 */
const COMPOUND_PAIR = /(?<![\w-])([\w-]{0,40}[_-](?:token|secret|key|password))([ \t]+)(?!(?:is|=>?|:)(?:\s|$))[^\s&#"'<>,;}\\[]+/gi;
const COOKIE_LINE = /(?<![\w-])((?:set-)?cookie)(\s*:\s*)[^\r\n]*/gi;
/** A JSON Web Token anywhere: three base64url parts, the first a JSON header ("eyJ"); signed or not (P323 R3). */
const JWT = /(?<![\w-])eyJ[\w-]{4,}\.[\w-]{4,}\.[\w-]*/g;
/** A bearer or basic credential, wherever it is left. */
const CREDENTIAL = /\b(Bearer|Basic)\s+[\w.~+/=-]+/gi;
/**
 * An email address (or %40-encoded). Anchored to a word's start, so it is linear (F2): a start needs a character
 * outside the local part's class before it, so no two starts scan the same run (P323 R3: no length bounds, so a long
 * local part is masked too).
 */
const EMAIL = /(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+(?:@|%40)[\p{L}\p{N}_-]+(?:\.[\p{L}\p{N}_-]+)+/giu; // R4: any script
/** A key whose value is a secret, whatever the value looks like (F3), by any part of its name. */
const SECRET_KEY = /token|secret|password|passwd|passphrase|pwd|authorization|cookie|api[-_]?key|session|otp|signature|credential|jwt|cvv/i;
/** P323 R3: a key whose value is a secret by one of its words (camelCase, -, _ or . apart): "pin", not "shipping". */
const SECRET_KEY_WORDS = new Set(["key", "pass", "pin", "sig", "hash", "card", "bearer", "auth", "cvc"]);
/** P323 R4 (review A item 5): keys that are a secret only as the whole name (an OAuth code and state): not status_code. */
const SECRET_KEY_EXACT = /^(?:code|state|oauth[-_]?(?:code|state)|auth[-_]?code)$/i;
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
/**
 * P323 R3 (F6, availability): how far a walk goes. Each object is walked once (a repeat is "[Circular]"); past its
 * depth a value is "[Filtered]", never passed (F4); past its budget of values, "[Truncated]". A breadcrumb (the
 * console breadcrumb hands over a logged object raw) is walked 5 deep, like the SDK's own normalizeDepth; an event
 * keeps 20 for its stack frames, and a budget a 1,000-span transaction fits in many times over.
 */
/*
 * P323 R5 (review A of R4, MAJOR 3): and a budget of characters scrubbed (values and keys, each counted up to the
 * cap): a value past it is "[Truncated]" unread. 2,000 values of 4 KB were 8 MB of scrubbing; now a breadcrumb scrubs
 * at most 16 KB of text, an error event 64 KB (the error and its stack first, then the breadcrumbs it carries) and a
 * transaction 256 KB.
 */
const EVENT_LIMITS = { depth: 20, values: 20_000, chars: 65_536 } as const;
/** A transaction carries up to the SDK's 1,000 spans, each a few short values: 256 KB of text, mostly short strings. */
const TRANSACTION_LIMITS = { depth: 20, values: 20_000, chars: 262_144 } as const;
const BREADCRUMB_LIMITS = { depth: 5, values: 2_000, chars: 16_384 } as const;
const TRUNCATED = "[Truncated]";
type Limits = { depth: number; values: number; chars: number };
type Walk = { seen: WeakSet<object>; left: number; chars: number; depth: number };
const walkOf = (limits: Limits): Walk => ({ seen: new WeakSet(), left: limits.values, chars: limits.chars, depth: limits.depth });
/** Charges a text to the walk's character budget; false when the budget is spent (the text is then not scrubbed). */
function charge(walk: Walk, text: string): boolean {
  if (walk.chars <= 0) return false;
  walk.chars -= Math.min(text.length, SCRUB_MAX_CHARS);
  return true;
}
const spent = (walk: Walk) => walk.left <= 0 || walk.chars <= 0;

const cut = (text: string) => (text.length > SCRUB_MAX_CHARS ? text.slice(0, SCRUB_MAX_CHARS) + CUT : text);
/**
 * Percent-encoded text decoded (review A R2 item 3: an OAuth callback URL, with its code, encoded inside the login
 * redirect's `from`), up to three times for double encoding. Each run of escapes is decoded on its own: linear, and a
 * malformed one is left as it is.
 */
function decoded(text: string): string {
  let out = text;
  // P323 R4 (review A item 5): until it is stable, up to 8 times (5 levels were seen: %2525252540).
  for (let pass = 0; pass < 8 && /%[0-9a-f]{2}/i.test(out); pass += 1) {
    const next = out.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
      try {
        return decodeURIComponent(run);
      } catch {
        return run;
      }
    });
    if (next === out) break;
    // Decoding only shortens (an escape of 3 characters is at most 1), so no cut is needed after it.
    out = next;
  }
  return out;
}
/** A URL's user:pass@ (P323 R3: a protocol-relative one's too), query and fragment removed. */
const bareUrl = (url: string) => url.replace(/^((?:[a-z][a-z0-9+.-]{0,15}:)?\/\/)[^/@\s]*@/i, "$1").replace(/[?#].*$/, "");

/**
 * One text, scrubbed: cut first, then decoded; every URL bare; every capability segment masked; no secret pair,
 * credential or email. A pass can lengthen the text ("<token>", "[Filtered]"): it is cut after each one, so no pass
 * reads past the cap and what is sent stays bounded.
 */
export function scrubUrl(text: string): string {
  let out = cut(decoded(cut(text)));
  // bareUrl only removes (userinfo, query, fragment), so this pass cannot lengthen the text: no cut is needed after it.
  out = out.replace(URL_OR_PATH, bareUrl);
  for (const [, pattern] of TOKEN_PATHS) out = cut(out.replace(pattern, "$1<token>"));
  out = cut(out.replace(SECRET_JSON, '"$1":"[Filtered]"'));
  out = cut(out.replace(AUTH_LINE, "$1$2[Filtered]"));
  out = cut(out.replace(COOKIE_LINE, "$1$2[Filtered]"));
  out = cut(out.replace(CREDENTIAL, "$1 [Filtered]"));
  out = cut(out.replace(JWT, "[Filtered]"));
  out = cut(out.replace(SECRET_PAIR, "$1$2[Filtered]"));
  out = cut(out.replace(COMPOUND_PAIR, "$1$2[Filtered]"));
  return cut(scrubEmails(out));
}

/** Every email in a text masked; the pattern runs only on a text with an @ or a %40 in it (F2). */
export function scrubEmails(text: string): string {
  return text.includes("@") || /%40/i.test(text) ? text.replace(EMAIL, "[email]") : text;
}

/** A key whose value is filtered whole: by any part of its name, or by one of its words. */
function secretKey(name: string): boolean {
  if (SECRET_KEY.test(name) || SECRET_KEY_EXACT.test(name)) return true;
  const words = cut(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  return words.some((word) => SECRET_KEY_WORDS.has(word));
}

/** A stack frame's file: its route segment kept, its user:pass@, query and fragment gone. */
const scrubFrameFile = (text: string) => cut(text).replace(URL_OR_PATH, bareUrl).replace(/[?#].*$/, "");

/**
 * A `headers` object, reduced to HEADER_ALLOW (any case), each value scrubbed. A Headers instance or any other
 * non-plain object is sent as its tag, like every value the walk does not read.
 */
function allowedHeaders(headers: unknown, walk: Walk, depth: number): unknown {
  if (!headers || typeof headers !== "object") return undefined;
  if (!walked(headers) || headers instanceof Map || Array.isArray(headers)) return scrubDeep(headers, walk, depth);
  const out: Record<string, unknown> = {};
  for (const [name, read] of ownEntries(headers as Record<string, unknown>)) {
    if (spent(walk)) break;
    if (!HEADER_ALLOW.has(String(name).toLowerCase())) continue;
    out[String(name)] = scrubDeep(read(), walk, depth + 1, String(name));
  }
  return out;
}

/** P323 R3 (F6): the walk reads only these; anything else (a DOM node, window, Headers, a Set, a class instance) is its tag. */
function walked(value: object): boolean {
  if (Array.isArray(value) || value instanceof Map || value instanceof Error || value instanceof URL || value instanceof Date) return true;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

/** A plain object's own enumerable entries, each value read only when the walk asks for it. */
function* ownEntries(value: Record<string, unknown>): Generator<readonly [unknown, () => unknown]> {
  for (const name in value) if (Object.prototype.hasOwnProperty.call(value, name)) yield [name, () => value[name]] as const;
}
/** A Map's entries, one at a time. */
function* mapEntries(value: Map<unknown, unknown>): Generator<readonly [unknown, () => unknown]> {
  for (const [name, item] of value) yield [name, () => item] as const;
}

/** Every value in a Sentry payload (an event, a transaction, a breadcrumb), scrubbed: keys and values alike. */
function scrubDeep(value: unknown, walk: Walk, depth = 0, key = ""): unknown {
  if (walk.left <= 0) return TRUNCATED;
  walk.left -= 1;
  if (typeof value === "string") {
    if (!charge(walk, value)) return TRUNCATED;
    return FRAME_FILE_KEYS.has(key) ? scrubFrameFile(value) : scrubUrl(value);
  }
  if (value === null || typeof value !== "object") return value;
  if (!walked(value)) return Object.prototype.toString.call(value);
  if (walk.seen.has(value)) return "[Circular]";
  if (depth > walk.depth) return "[Filtered]";
  walk.seen.add(value);
  if (value instanceof URL) return scrubUrl(value.href);
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
  if (value instanceof Error) return scrubDeep({ name: value.name, message: value.message, stack: value.stack }, walk, depth + 1);
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (let index = 0; index < value.length; index += 1) {
      if (spent(walk)) {
        out.push(TRUNCATED);
        break;
      }
      out.push(scrubDeep(value[index], walk, depth + 1));
    }
    return out;
  }
  // P323 R5 (review A of R4, MAJOR 4): read lazily, one entry at a time, so the keys past the budget are never read
  // (their getters never run). R4 built every entry first.
  const entries = value instanceof Map ? mapEntries(value) : ownEntries(value as Record<string, unknown>);
  const out: Record<string, unknown> = {};
  for (const [rawName, read] of entries) {
    const name = String(rawName);
    if (spent(walk) || !charge(walk, name)) {
      out[TRUNCATED] = TRUNCATED;
      break;
    }
    if (DROP_KEY.test(name)) continue;
    if (/^headers$/i.test(name)) {
      out[name] = allowedHeaders(read(), walk, depth + 1);
      continue;
    }
    out[scrubUrl(name)] = secretKey(name) ? "[Filtered]" : scrubDeep(read(), walk, depth + 1, name);
  }
  return out;
}

/**
 * An error or a transaction event, scrubbed. The request (F1) loses its cookies, body, query string and server
 * environment outright (no value-shaped scrub can tell a session cookie or a JSON body from data); its headers, as
 * every `headers` object, keep only HEADER_ALLOW's; the user (if one is ever set) loses its IP address (P323 R3); then
 * every remaining value is scrubbed (all but sdkProcessingMetadata, the SDK's own state, which is never sent).
 */
export function scrubEvent<T>(event: T, limits?: Limits): T {
  if (!event || typeof event !== "object") return event;
  const copy = { ...(event as Record<string, unknown>) };
  const request = copy.request;
  if (request && typeof request === "object") {
    const { cookies: _cookies, data: _data, query_string: _query, env: _env, ...rest } = request as Record<string, unknown>;
    copy.request = rest;
  }
  const user = copy.user;
  if (user && typeof user === "object") {
    const { ip_address: _ip, ...rest } = user as Record<string, unknown>;
    copy.user = rest;
  }
  // P323 R4 (review A item 1, BLOCKER): the SDK's own processing state (live Scope objects: client, options,
  // integrations, OTel) is never walked. It is handed back as it is; the SDK strips it before anything is sent.
  const { sdkProcessingMetadata, ...sent } = copy;
  const budget = limits ?? (copy.type === "transaction" ? TRANSACTION_LIMITS : EVENT_LIMITS);
  const out = scrubDeep(sent, walkOf(budget)) as Record<string, unknown>;
  return ("sdkProcessingMetadata" in copy ? { ...out, sdkProcessingMetadata: withScrubbedDsc(sdkProcessingMetadata) } : out) as T;
}

/**
 * P323 R5 (review A of R4, MINOR 5): the one field of the SDK's state that is sent: the dynamic sampling context's
 * transaction (the envelope header's trace, and the baggage), the route name a token path's transaction carries. Only
 * it is read and scrubbed; the rest is handed back as it is (shallow copies, so the SDK's own objects are not changed).
 */
function withScrubbedDsc(metadata: unknown): unknown {
  if (!metadata || typeof metadata !== "object") return metadata;
  const dsc = (metadata as { dynamicSamplingContext?: unknown }).dynamicSamplingContext;
  if (!dsc || typeof dsc !== "object" || typeof (dsc as { transaction?: unknown }).transaction !== "string") return metadata;
  const transaction = scrubUrl((dsc as { transaction: string }).transaction);
  return { ...(metadata as object), dynamicSamplingContext: { ...(dsc as object), transaction } };
}

/**
 * P323 R5 (review A of R4, MINOR 6): a span sent on its own (a standalone span: INP, CLS), which no other hook sees,
 * and each span of a transaction: its description and data scrubbed as a breadcrumb's are; ids, timing and op kept.
 */
export function scrubSpan<S>(span: S): S {
  if (!span || typeof span !== "object") return span;
  const copy = { ...(span as Record<string, unknown>) };
  if (typeof copy.description === "string") copy.description = scrubUrl(copy.description);
  if (copy.data && typeof copy.data === "object") copy.data = scrubDeep(copy.data, walkOf(BREADCRUMB_LIMITS));
  return copy as S;
}

/** A breadcrumb, scrubbed: its data.url, data.from, data.to and message, as every other value in it. */
export function scrubBreadcrumb<T>(breadcrumb: T): T {
  return scrubDeep(breadcrumb, walkOf(BREADCRUMB_LIMITS)) as T;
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
    beforeSendTransaction: <E>(event: E) => scrubEvent(event, TRANSACTION_LIMITS),
    beforeBreadcrumb: <B>(breadcrumb: B) => scrubBreadcrumb(breadcrumb),
    beforeSendSpan: <S>(span: S) => scrubSpan(span),
  };
}
