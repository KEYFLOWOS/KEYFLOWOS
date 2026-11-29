/**
 * P323 R1 (WEDGE B, MAJOR, security): with a DSN set, live tokens and emails in the page's URLs reached Sentry: the
 * pay-link token in the path and the email in the query (/pay/link/tok_…?email=…), the recovery token in
 * /auth/reset-password's fragment, both OAuth tokens in /auth/callback's fragment, and query strings, in request.url,
 * the Referer header, navigation and fetch breadcrumbs, span descriptions and span URL attributes.
 *
 * One scrubber (src/lib/sentry-options.ts), given to every runtime's init (beforeSend, beforeSendTransaction,
 * beforeBreadcrumb): every URL loses its query and fragment, every path segment that is a capability token is masked
 * (the census below, pinned), and any `token=`/`email=`-style pair or email address left in any text is filtered.
 *
 *   SC-01  RED-BEFORE  WEDGE's four URLs, absolute and relative: no query, no fragment, no token, no email
 *   SC-02  RED-BEFORE  the census of paths with a token in them, pinned: every public web route and API route whose
 *                      path carries a capability token is listed, and each is masked (on the web origin, the API
 *                      origin and the /__api proxy alike); a path with none is left alone
 *   SC-03  RED-BEFORE  an event: request.url, query_string, the Referer header (either case), the transaction name,
 *                      span descriptions and URL attributes, breadcrumbs and an exception message carry none of the
 *                      secrets afterwards; what is not secret stays
 *   SC-04  RED-BEFORE  a breadcrumb: data.url, data.from, data.to and its message are scrubbed
 *   SC-05  RED-BEFORE  every runtime's options carry the scrubber, and no sendDefaultPii
 * Round 2 (WEDGE B):
 *   SC-07  RED-BEFORE  F1: request.cookies, request.data, request.query_string and request.env are deleted; the request headers are
 *                      an allowlist (user-agent, accept, accept-language, content-type, content-length, host, origin,
 *                      referer), any case; span, trace and breadcrumb data lose http.query, url.query, http.fragment and
 *                      http.request.header.*
 *   SC-08  RED-BEFORE  F2: a long string is scrubbed in bounded work: it is cut to SCRUB_MAX_CHARS first, and the email
 *                      pattern is linear (bounded, anchored, only tried where an @ or %40 is); 1 MB strings of each
 *                      adversarial shape return cut, well under a generous limit
 *   SC-09  RED-BEFORE  F3: a value under a secret-named key is [Filtered] (access_token, password, token, api_key,
 *                      client_secret, cookie, authorization, session, otp, signature, at any depth, in arrays); a
 *                      secret pair in any form (name=, name:, "name":"…", Bearer …), with any prefix (api_key,
 *                      client_secret) and the extra names (apikey, otp, invite, signature, session_id, pwd) is [Filtered]
 *   SC-10  RED-BEFORE  F4: class instances, a Map and a URL are scrubbed too; object keys are scrubbed; a value deeper
 *                      than the walk is [Filtered], never passed; a stack frame's filename keeps its route segment
 *                      (source maps match it) and loses only its query
 *   SC-11  RED-BEFORE  F5: no token or query survives a path with no leading slash, encoded or doubled slashes, upper
 *                      case, a user:pass@ URL, a ws:// or wss:// URL, or a scheme-less host/path URL
 * Round 2, review A and WEDGE's mutants (R2b):
 *   SC-12  RED-BEFORE  any `headers` object (request, contexts.*, breadcrumb data) keeps exactly user-agent, accept,
 *                      accept-language and content-type; Next's router-state (next-router-state-tree, next-url,
 *                      x-nextjs-*) goes as a header, a key and a span attribute
 *   SC-13  RED-BEFORE  percent-encoded text is decoded before it is matched: the login redirect's
 *                      from=%2Fapp%2Fsocial%2Foauth%2F…%3Fcode%3D… holds no OAuth code or state afterwards, in a URL,
 *                      a bare value and a breadcrumb; double-encoded too
 *   SC-14  RED-BEFORE  an encoded email (%40) in a message, and bare refresh_token=, code=, state= and PayerID= pairs
 *                      outside any URL, are filtered
 * Review A (same MAJOR):
 *   SC-06  pin         PayPal's return (?token=, PayerID) and every OAuth callback's ?code= and ?state= (the web's
 *                      auth/callback, api/…/callback and social oauth callback pages, and the API's callback routes)
 *                      leave nothing of either
 */
import { describe, it, expect, vi } from "vitest";
import { scrubUrl, scrubEvent, scrubBreadcrumb, TOKEN_PATHS, sentryOptions, SCRUB_MAX_CHARS } from "@/lib/sentry-options";

const TOKEN = "tok_9f8e7d6c5b4a3210";
const EMAIL = "ada.byron@example.test";
const ACCESS = "eyJhbGciOiJIUzI1NiJ9.access.sig";
const REFRESH = "rft_0123456789abcdef";
const SECRETS = [TOKEN, EMAIL, "ada.byron%40example.test", ACCESS, REFRESH, "access_token=", "refresh_token="];

/** Every secret absent from what the scrubber returned. */
function clean(value: unknown) {
  const text = JSON.stringify(value);
  for (const secret of SECRETS) expect(text, `no ${secret} in ${text}`).not.toContain(secret);
}

const WEDGE = [
  `/pay/link/${TOKEN}?email=${encodeURIComponent(EMAIL)}`,
  `/auth/reset-password#access_token=${ACCESS}&type=recovery`,
  `/auth/callback#access_token=${ACCESS}&refresh_token=${REFRESH}&token_type=bearer`,
  `/auth/login?next=%2Fapp&email=${encodeURIComponent(EMAIL)}`,
];

describe("P323 R1: nothing secret in a URL reaches Sentry", () => {
  it.each(WEDGE)("SC-01 RED-BEFORE: %s, relative and absolute", (url) => {
    for (const form of [url, `https://keyflowos.example${url}`]) {
      const out = scrubUrl(form);
      clean(out);
      expect(out).not.toMatch(/[?#]/);
    }
    expect(scrubUrl(`https://keyflowos.example${WEDGE[0]}`)).toBe("https://keyflowos.example/pay/link/<token>");
    expect(scrubUrl(WEDGE[1])).toBe("/auth/reset-password");
    expect(scrubUrl(WEDGE[2])).toBe("/auth/callback");
    expect(scrubUrl(WEDGE[3])).toBe("/auth/login");
  });

  // The web app's public pages with a capability in their path (apps/web/src/app, outside /app), and the API routes
  // they and the emails call with one (apps/server/src controllers: :token, and the public invoice id the pay pages
  // take). A route added with a token in its path is added here, or this fails on review: the list is the census.
  const CENSUS: Array<[string, string, string]> = [
    ["web: /pay/link/[token]", "/pay/link/T", "/pay/link/<token>"],
    ["web: /pay/[invoiceId]", "/pay/T", "/pay/<token>"],
    ["web: /widgets/pay/[invoiceId]", "/widgets/pay/T", "/widgets/pay/<token>"],
    ["web: /order/[token]", "/order/T", "/order/<token>"],
    ["web: /public/invoice/[token]", "/public/invoice/T", "/public/invoice/<token>"],
    ["web: /quote/[token]", "/quote/T", "/quote/<token>"],
    ["web: /site/preview/[token]", "/site/preview/T", "/site/preview/<token>"],
    ["api: marketplace/order-status/:token", "/marketplace/order-status/T", "/marketplace/order-status/<token>"],
    ["api: commerce/public/invoice-link/:token", "/commerce/public/invoice-link/T/pay", "/commerce/public/invoice-link/<token>/pay"],
    ["api: payments/public/invoice-link/:token", "/payments/public/invoice-link/T/gateways", "/payments/public/invoice-link/<token>/gateways"],
    // Review A R2 (item 4): the PayPal order id in the capture path is a payment capability too.
    ["api: payments/public/invoice-link/:token/paypal/capture/:orderId", "/payments/public/invoice-link/T/paypal/capture/T", "/payments/public/invoice-link/<token>/paypal/capture/<token>"],
    ["api: commerce/public/quotes/:token", "/commerce/public/quotes/T/accept", "/commerce/public/quotes/<token>/accept"],
    ["api: site/presence/preview/:token", "/site/presence/preview/T", "/site/presence/preview/<token>"],
    ["api: marketing/unsubscribe/:token", "/marketing/unsubscribe/T", "/marketing/unsubscribe/<token>"],
    ["api: marketing/track/open/:campaignId/:contactId/:token.gif", "/marketing/track/open/c1/k1/T.gif", "/marketing/track/open/c1/k1/<token>"],
    ["api: marketing/track/click/:campaignId/:contactId/:token", "/marketing/track/click/c1/k1/T", "/marketing/track/click/c1/k1/<token>"],
    ["api: crm/privacy contact-exports/:token/download", "/crm/businesses/b1/contact-exports/T/download", "/crm/businesses/b1/contact-exports/<token>/download"],
  ];

  it("SC-02 RED-BEFORE: the census is the masked list, exactly", () => {
    expect(TOKEN_PATHS.map(([name]) => name)).toEqual(CENSUS.map(([name]) => name));
  });

  it.each(CENSUS)("SC-02 RED-BEFORE: %s is masked on every origin", (_name, path, masked) => {
    const p = path.replaceAll("/T", `/${TOKEN}`).replace(/\/T\.gif$/, `/${TOKEN}.gif`);
    expect(scrubUrl(p)).toBe(masked);
    expect(scrubUrl(`https://keyflowos.example${p}?email=${EMAIL}`)).toBe(`https://keyflowos.example${masked}`);
    expect(scrubUrl(`http://localhost:3001${p}#x`)).toBe(`http://localhost:3001${masked}`);
    expect(scrubUrl(`/__api${p}`)).toBe(`/__api${masked}`);
    expect(scrubUrl(`GET https://api.keyflowos.example${p}`)).toBe(`GET https://api.keyflowos.example${masked}`);
  });

  it.each(["/app/crm/contacts/c_123", "/book/acme-bakery", "/book/acme-bakery/product/p_1", "/site/acme", "/pricing", "/"])(
    "SC-02 control: %s carries no token and is left alone",
    (path) => expect(scrubUrl(`https://keyflowos.example${path}`)).toBe(`https://keyflowos.example${path}`),
  );

  it("SC-03 RED-BEFORE: an event carries none of the secrets afterwards, and keeps what is not secret", () => {
    const page = `https://keyflowos.example${WEDGE[0]}#access_token=${ACCESS}`;
    const event = {
      event_id: "e1",
      message: `Failed for ${EMAIL} at ${page}`,
      transaction: `/pay/link/${TOKEN}`,
      request: { url: page, query_string: `email=${EMAIL}`, headers: { Referer: page, referer: page, "User-Agent": "Chromium" } },
      exception: { values: [{ type: "TypeError", value: `fetch https://api.keyflowos.example/commerce/public/invoice-link/${TOKEN}/pay?email=${EMAIL} failed` }] },
      breadcrumbs: [
        { category: "navigation", data: { from: WEDGE[2], to: WEDGE[1] } },
        { category: "fetch", data: { url: `https://api.keyflowos.example/marketplace/order-status/${TOKEN}`, method: "GET", status_code: 200 } },
      ],
      contexts: { trace: { op: "pageload", data: { "url.full": page, "http.query": `?email=${EMAIL}`, "http.fragment": `#access_token=${ACCESS}` } } },
      spans: [
        { op: "http.client", description: `GET https://api.keyflowos.example/commerce/public/invoice-link/${TOKEN}?refresh_token=${REFRESH}`, data: { "http.url": page, "url.full": page, "http.target": WEDGE[3] } },
      ],
      tags: { url: page },
      extra: { detail: { email: EMAIL } },
    };
    const out = scrubEvent(event) as typeof event;
    clean(out);
    expect(out.request.headers["User-Agent"]).toBe("Chromium");
    expect(out.request.url).toBe("https://keyflowos.example/pay/link/<token>");
    expect(out.breadcrumbs[1].data.status_code).toBe(200);
    expect(out.spans[0].op).toBe("http.client");
    expect(out.spans[0].description).toBe("GET https://api.keyflowos.example/commerce/public/invoice-link/<token>");
    expect(out.exception.values[0].type).toBe("TypeError");
  });

  it("SC-04 RED-BEFORE: a breadcrumb's url, from, to and message are scrubbed", () => {
    const crumb = {
      category: "navigation",
      message: `to ${WEDGE[0]}`,
      data: { from: WEDGE[2], to: `/quote/${TOKEN}?email=${EMAIL}`, url: `https://api.keyflowos.example/site/presence/preview/${TOKEN}` },
    };
    const out = scrubBreadcrumb(crumb) as typeof crumb;
    clean(out);
    expect(out.data.to).toBe("/quote/<token>");
    expect(out.data.from).toBe("/auth/callback");
    expect(out.category).toBe("navigation");
  });

  it("SC-05 RED-BEFORE: the options carry the scrubber, and no sendDefaultPii", () => {
    const options = sentryOptions() as Record<string, unknown>;
    expect(typeof options.beforeSend).toBe("function");
    expect(typeof options.beforeSendTransaction).toBe("function");
    expect(typeof options.beforeBreadcrumb).toBe("function");
    expect("sendDefaultPii" in options).toBe(false);
    const sent = (options.beforeSend as (e: unknown, h: unknown) => unknown)({ request: { url: `https://k.example${WEDGE[0]}` } }, {});
    clean(sent);
    const crumb = (options.beforeBreadcrumb as (b: unknown, h: unknown) => unknown)({ data: { url: `https://k.example${WEDGE[1]}` } }, {});
    clean(crumb);
    const transaction = (options.beforeSendTransaction as (e: unknown, h: unknown) => unknown)(
      { type: "transaction", transaction: `/pay/link/${TOKEN}`, request: { url: `https://k.example${WEDGE[2]}` }, spans: [{ description: `GET https://k.example${WEDGE[0]}` }] },
      {},
    );
    clean(transaction);
  });

  const CODE = "4/0AfJohXn-oauthcode-123";
  const STATE = "st_9a8b7c6d5e4f";
  const PAYPAL = "EC-7PAYPALTOKEN12345";
  const CALLBACKS = [
    `/pay/link/${TOKEN}?token=${PAYPAL}&PayerID=PAYER123`,
    `/auth/callback?code=${CODE}&state=${STATE}`,
    `/api/drive/callback?code=${CODE}&state=${STATE}`,
    `/api/crm/google/callback?code=${CODE}&state=${STATE}`,
    `/api/commerce/gmail/callback?code=${CODE}&state=${STATE}`,
    `/api/bookings/calendar/callback?code=${CODE}&state=${STATE}`,
    `/app/social/oauth/instagram/callback?code=${CODE}&state=${STATE}`,
    `/crm/google/callback?code=${CODE}&state=${STATE}`,
    `/google-drive/callback?code=${CODE}&state=${STATE}`,
    `/connect/microsoft/callback?code=${CODE}&state=${STATE}`,
    `/calendar/sync/google/callback?code=${CODE}&state=${STATE}`,
    `/payments/wipay/callback?order_id=o1&transaction_id=${STATE}&hash=${CODE}`,
  ];
  it.each(CALLBACKS)("SC-06 pin: %s leaves no token, code or state", (url) => {
    for (const form of [url, `https://keyflowos.example${url}`, `GET https://api.keyflowos.example${url}`, `navigated to ${url} ok`]) {
      const out = scrubUrl(form);
      for (const secret of [TOKEN, PAYPAL, CODE, STATE, "PAYER123"]) expect(out, `no ${secret} in ${out}`).not.toContain(secret);
    }
  });

  it("SC-07 RED-BEFORE (F1): cookies, body and query_string are deleted, headers are an allowlist, query data keys go", () => {
    const event = {
      request: {
        url: "https://k.example/app", method: "POST", query_string: "PayerID=P1&state=S1",
        cookies: { kf_token: "JWT1", kf_admin_token: "ADM1" }, data: { password: "PW1", card: "4111" }, env: { REMOTE_ADDR: "203.0.113.9" },
        headers: {
          Cookie: "kf_token=JWT1", Authorization: "Bearer B1", "proxy-authorization": "Basic B1", "Set-Cookie": "s=1", "X-Forwarded-For": "203.0.113.9",
          "x-real-ip": "203.0.113.9", "X-Custom-Secret": "C1", "x-api-key": "C1", "User-Agent": "UA", Accept: "text/html", "content-type": "application/json", Host: "k.example",
          "next-router-state-tree": "%5B%22%22%2C%7B%22token%22%3A%22qt_C1%22%7D%5D", "Next-Url": "/quote/C1", "x-nextjs-data": "C1", Referer: "https://k.example/x",
        },
      },
      contexts: { trace: { data: { "http.query": "?PayerID=P1", "url.query": "state=S1", "http.fragment": "#f", "http.request.header.cookie": "JWT1", "http.request.method": "POST" } } },
      spans: [{ data: { "http.query": "?x=P1", "http.request.header.authorization": "Bearer B1", "url.full": "https://k.example/app?x=1" } }],
      breadcrumbs: [{ category: "http", data: { "http.query": "?PayerID=P1", url: "https://k.example/app", method: "GET" } }],
    };
    const out = scrubEvent(event) as unknown as Record<string, Record<string, unknown>> & typeof event;
    const text = JSON.stringify(out);
    for (const secret of ["JWT1", "ADM1", "PW1", "4111", "B1", "P1", "S1", "203.0.113.9", "C1"]) expect(text, `no ${secret}`).not.toContain(secret);
    expect("cookies" in out.request).toBe(false);
    expect("data" in out.request).toBe(false);
    expect("query_string" in out.request).toBe(false);
    expect("env" in out.request).toBe(false);
    // Review A R2 (item 1): exactly these four, any case; host, referer, x-api-key, x-forwarded-for and the rest go.
    expect(Object.keys(out.request.headers as object).sort()).toEqual(["Accept", "User-Agent", "content-type"]);
    expect(out.request.method).toBe("POST");
    expect(out.contexts.trace.data).toEqual({ "http.request.method": "POST" });
    expect(Object.keys(out.spans[0].data)).toEqual(["url.full"]);
    expect(out.breadcrumbs[0].data).toEqual({ url: "https://k.example/app", method: "GET" });
    const crumb = scrubBreadcrumb({ data: { "http.query": "?state=S1", "http.fragment": "#a", url: "/x" } }) as { data: Record<string, unknown> };
    expect(crumb.data).toEqual({ url: "/x" });
  });

  it.each([
    ["A run of letters", "A".repeat(1_000_000)],
    ["A run of word characters around @", `${"a.".repeat(250_000)}@`],
    ["many @s", "a@".repeat(500_000)],
    ["a long path", `/${"pay/".repeat(200_000)}`],
    ["a long query", `https://k.example/x?${"a=b&".repeat(250_000)}`],
    // Filtering lengthens a text ("token=x" becomes "token=[Filtered]"): the result is cut again.
    ["many short secret pairs", "token=x ".repeat(125_000)],
  ])("SC-08 RED-BEFORE (F2): %s (1 MB) is scrubbed in bounded work", (_label, text) => {
    // Timing-free: every pattern pass (each replace and test) is given at most SCRUB_MAX_CHARS characters, and more,
    // what masking adds back is cut again; so the work is bounded by the cap, not by the input.
    const seen: number[] = [];
    const replace = String.prototype.replace;
    const test = RegExp.prototype.test;
    const spies = [
      vi.spyOn(String.prototype, "replace").mockImplementation(function (this: string, ...args: unknown[]) { seen.push(this.length); return (replace as (...a: unknown[]) => string).apply(this, args); }),
      vi.spyOn(RegExp.prototype, "test").mockImplementation(function (this: RegExp, input: string) { seen.push(String(input).length); return test.call(this, input); }),
    ];
    const started = performance.now();
    let out: string;
    try {
      out = scrubUrl(text);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
    const took = performance.now() - started;
    expect(seen.length, "the scrub ran its patterns").toBeGreaterThan(0);
    expect(Math.max(...seen), "no pattern pass reads past the cap").toBeLessThanOrEqual(SCRUB_MAX_CHARS + 64);
    expect(out.length, "cut first").toBeLessThanOrEqual(SCRUB_MAX_CHARS + 32);
    // A generous ceiling: a linear scrub of SCRUB_MAX_CHARS takes milliseconds; the quadratic one took seconds to minutes.
    expect(took, `took ${Math.round(took)} ms`).toBeLessThan(1500);
  });

  it("SC-08 RED-BEFORE (F2): the email pattern is still applied where it should be", () => {
    expect(scrubUrl("contact ada.byron+x@example.test now")).toBe("contact [email] now");
    expect(scrubUrl("ada%40example.test")).toBe("[email]");
    expect(scrubUrl("no at sign here")).toBe("no at sign here");
  });

  it("SC-09 RED-BEFORE (F3): values under secret-named keys, and every form of a secret pair, are filtered", () => {
    const crumb = {
      category: "console", message: "session",
      data: { arguments: ["session", { access_token: "AT1", password: "PW2", token: "TK3", nested: { api_key: "AK4", client_secret: "CS5", sessionId: "SID6", otp: "OTP7", signature: "SIG8", cookie: "CK9", Authorization: "AUTH10", ok: "kept" } }] },
    };
    const out = JSON.stringify(scrubBreadcrumb(crumb));
    for (const secret of ["AT1", "PW2", "TK3", "AK4", "CS5", "SID6", "OTP7", "SIG8", "CK9", "AUTH10"]) expect(out, `no ${secret}`).not.toContain(secret);
    expect(out).toContain("kept");
    expect(out).toContain("[Filtered]");
    const forms = [
      '{"token":"JT1","x":1}', "token: JT2", "Authorization: Bearer JT3", "Bearer JT4", "api_key=JT5", "client_secret=JT6",
      "apikey=JT7", "otp=JT8", "invite=JT9", "signature=JT10", "session_id=JT11", "pwd=JT12", "x-api-key: JT13", '"access_token": "JT14"',
      "refreshToken=JT15", "PASSWORD=JT16", "refresh_token=JT17", "code=JT18", "state=JT19", "PayerID=JT20",
    ];
    for (const form of forms) {
      const scrubbed = scrubUrl(`message ${form} end`);
      expect(scrubbed, form).not.toMatch(/JT\d+/);
      expect(scrubbed, form).toMatch(/^message .*end$/);
    }
  });

  it("SC-10 RED-BEFORE (F4): instances, a Map and a URL are scrubbed; keys too; deep values filtered; frame filenames keep their route", () => {
    class Holder { url = `https://k.example/pay/link/${TOKEN}?email=${EMAIL}`; }
    const deep: Record<string, unknown> = {};
    let cursor = deep;
    for (let i = 0; i < 40; i += 1) { const next: Record<string, unknown> = {}; cursor.n = next; cursor = next; }
    cursor.secret = `/quote/${TOKEN}`;
    const event = {
      extra: {
        holder: new Holder(),
        map: new Map([["link", `/order/${TOKEN}?email=${EMAIL}`]]),
        url: new URL(`https://k.example/site/preview/${TOKEN}#access_token=${ACCESS}`),
        [`/pay/link/${TOKEN}`]: "a key with a token",
        [EMAIL]: "a key with an email",
        deep,
      },
      exception: { values: [{ stacktrace: { frames: [{ filename: "app:///_next/static/chunks/app/pay/link/[token]/page-abc.js?v=1", abs_path: "https://k.example/_next/static/chunks/app/quote/[token]/page.js?dpl=x", function: "Pay" }] } }] },
    };
    const out = scrubEvent(event);
    clean(out);
    expect((out as unknown as { extra: { map: unknown } }).extra.map, "a Map's entries are kept, scrubbed").toEqual({ link: "/order/<token>" });
    const frame = (out as typeof event).exception.values[0].stacktrace.frames[0];
    expect(frame.filename).toBe("app:///_next/static/chunks/app/pay/link/[token]/page-abc.js");
    expect(frame.abs_path).toBe("https://k.example/_next/static/chunks/app/quote/[token]/page.js");
    expect(JSON.stringify(out)).toContain("[Filtered]");
  });

  it.each([
    ["no leading slash", `GET pay/link/${TOKEN}`, `GET pay/link/<token>`],
    // Review A R2 (item 3): percent-encoded text is decoded before it is matched, so it comes back decoded.
    ["encoded slashes", `%2Fpay%2Flink%2F${TOKEN}`, `/pay/link/<token>`],
    ["doubled slashes", `//pay//link//${TOKEN}`, `//pay//link//<token>`],
    ["upper case", `/PAY/LINK/${TOKEN.toUpperCase()}`, `/PAY/LINK/<token>`],
    ["a user:pass@ URL", `https://user:hunter2@k.example/pay/link/${TOKEN}`, `https://k.example/pay/link/<token>`],
    ["a ws:// URL", `ws://k.example/socket?token=${TOKEN}`, `ws://k.example/socket`],
    ["a wss:// URL", `wss://k.example/order/${TOKEN}#x`, `wss://k.example/order/<token>`],
    ["a scheme-less URL", `k.example/pay/link/${TOKEN}?PayerID=PAYER1`, `k.example/pay/link/<token>`],
  ])("SC-11 RED-BEFORE (F5): %s", (_label, input, expected) => {
    const out = scrubUrl(input);
    expect(out).toBe(expected);
    for (const secret of [TOKEN, TOKEN.toUpperCase(), "hunter2", "PAYER1"]) expect(out).not.toContain(secret);
  });

  it("SC-12 RED-BEFORE: every headers object keeps exactly four headers; router-state goes everywhere", () => {
    const tree = `%5B%22%22%2C%7B%22children%22%3A%5B%22quote%22%2C%7B%22token%22%3A%22qt_${TOKEN}%22%7D%5D%7D%5D`;
    const event = {
      contexts: { response: { headers: { "set-cookie": `kf_token=${TOKEN}`, "content-type": "text/html" } }, nextjs: { headers: { "next-url": `/quote/${TOKEN}`, "user-agent": "UA" } } },
      breadcrumbs: [{ category: "http", data: { headers: { authorization: `Bearer ${TOKEN}`, accept: "*/*" }, "next-router-state-tree": tree } }],
      spans: [{ data: { "http.request.header.next_router_state_tree": tree, "http.request.header.next_url": `/quote/${TOKEN}`, "next-url": `/quote/${TOKEN}`, "x-nextjs-data": TOKEN, "http.method": "GET" } }],
    };
    const out = scrubEvent(event) as typeof event;
    clean(out);
    expect(JSON.stringify(out)).not.toContain(`qt_`);
    expect(out.contexts.response.headers).toEqual({ "content-type": "text/html" });
    expect(out.contexts.nextjs.headers).toEqual({ "user-agent": "UA" });
    expect(out.breadcrumbs[0].data).toEqual({ headers: { accept: "*/*" } });
    expect(out.spans[0].data).toEqual({ "http.method": "GET" });
  });

  it("SC-13 RED-BEFORE: an encoded URL inside a value is decoded first: no OAuth code or state in the login redirect", () => {
    const CODE = "AQDoauthCODE123";
    const STATE = "stOAUTH456";
    const inner = `/app/social/oauth/facebook/callback?code=${CODE}&state=${STATE}`;
    const once = encodeURIComponent(inner);
    const twice = encodeURIComponent(once);
    for (const text of [
      `https://k.example/auth/login?from=${once}`,
      `from=${once}`,
      `redirect to /auth/login?from=${twice} now`,
      once,
      twice,
    ]) {
      const out = scrubUrl(text);
      for (const secret of [CODE, STATE]) expect(out, `no ${secret} in ${out}`).not.toContain(secret);
    }
    const crumb = scrubBreadcrumb({ category: "navigation", data: { from: `/x`, to: `/auth/login?from=${once}`, note: `from=${once}` } });
    expect(JSON.stringify(crumb)).not.toMatch(new RegExp(`${CODE}|${STATE}`));
  });

  it("SC-14 RED-BEFORE: an encoded email and bare secret pairs outside any URL are filtered", () => {
    expect(scrubUrl(`signed up as user%40example.test today`)).toBe("signed up as [email] today");
    // A malformed run of escapes is left encoded (it cannot be decoded): the %40 form is still an email.
    expect(scrubUrl(`signed up as ada%E0%40example.test today`)).not.toContain("example.test");
    for (const pair of ["refresh_token=RT77", "code=CD77", "state=ST77", "PayerID=PY77"]) {
      const out = scrubUrl(`callback said ${pair} and stopped`);
      expect(out, pair).not.toMatch(/(RT|CD|ST|PY)77/);
      expect(out, pair).toMatch(/^callback said .* and stopped$/);
    }
  });
});

