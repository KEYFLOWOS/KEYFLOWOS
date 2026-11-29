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
 * Review A (same MAJOR):
 *   SC-06  pin         PayPal's return (?token=, PayerID) and every OAuth callback's ?code= and ?state= (the web's
 *                      auth/callback, api/…/callback and social oauth callback pages, and the API's callback routes)
 *                      leave nothing of either
 */
import { describe, it, expect } from "vitest";
import { scrubUrl, scrubEvent, scrubBreadcrumb, TOKEN_PATHS, sentryOptions } from "@/lib/sentry-options";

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
    ["api: payments/public/invoice-link/:token", "/payments/public/invoice-link/T/paypal/capture/ORDER1", "/payments/public/invoice-link/<token>/paypal/capture/ORDER1"],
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
    const p = path.replace("T", TOKEN);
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
});

