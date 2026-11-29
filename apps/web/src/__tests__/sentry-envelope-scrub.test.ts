/**
 * P323 R1 (WEDGE B, MAJOR, security), with the real SDK: its browser build (as Next resolves @sentry/nextjs for
 * instrumentation-client), a DSN, and its transport intercepted (fetch is stubbed before init: nothing leaves the
 * test). The page is WEDGE's pay link, with the email in its query and an access token in its fragment; it fetches a
 * token-in-path API route, navigates, and throws.
 *
 *   SE-01  RED-BEFORE  the error's envelope, as sent, holds no token, email or fragment anywhere, and still names the
 *                      page (masked) and the error
 *   SE-03  RED-BEFORE  a transaction (traces sampled at 1 here), named and described with the page's URL, is sent
 *                      with none of it either
 *   SE-02  RED-BEFORE  the client's integrations are exactly these (no Replay: adding one fails), sendDefaultPii is
 *                      not set, and the scrubber hooks are the client's
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import * as Sentry from "@sentry/nextjs";

// The browser build, as Next resolves @sentry/nextjs for instrumentation-client (the package's "browser" export); vitest
// would otherwise resolve its Node build, which is not what the page runs.
vi.mock("@sentry/nextjs", async () => {
  const { createRequire } = await import("node:module");
  const path = await import("node:path");
  const { readFileSync } = await import("node:fs");
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@sentry/nextjs/package.json");
  const { exports } = JSON.parse(readFileSync(manifest, "utf8")) as { exports: { ".": { browser: { require: string } } } };
  return require(path.join(path.dirname(manifest), exports["."].browser.require));
});

/**
 * A module of the app, imported at run time: a literal import of a file that does not exist yet would fail this whole
 * file at transform time, so each case fails on its own instead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (specifier: string): Promise<any> => import(/* @vite-ignore */ specifier);


const TOKEN = "tok_5e4d3c2b1a009988";
const EMAIL = "ada.byron@example.test";
const ACCESS = "eyJhbGciOiJIUzI1NiJ9.access.sig";
const SECRETS = [TOKEN, EMAIL, "ada.byron%40example.test", ACCESS, "access_token"];
const DSN = "https://public@o0.ingest.invalid/1";

/** What the SDK's transport sent, decoded. */
const envelopes: string[] = [];
const decode = (body: unknown) =>
  typeof body === "string" ? body : body instanceof Uint8Array ? new TextDecoder().decode(body) : body instanceof ArrayBuffer ? new TextDecoder().decode(new Uint8Array(body)) : String(body);

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
  vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "1");
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("ingest.invalid")) envelopes.push(decode(init?.body));
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }));
  window.history.replaceState(null, "", `/pay/link/${TOKEN}?email=${encodeURIComponent(EMAIL)}#access_token=${ACCESS}`);
  await load("@/instrumentation-client");
});

describe("P323 R1: with a DSN, what the real SDK sends holds no secret from the URL", () => {
  it("SE-01 RED-BEFORE: the error's envelope holds no token, email or fragment", async () => {
    await fetch(`http://api.invalid/marketplace/order-status/${TOKEN}?email=${encodeURIComponent(EMAIL)}`);
    Sentry.addBreadcrumb({ category: "navigation", data: { from: window.location.href, to: `/quote/${TOKEN}?email=${EMAIL}` } });
    Sentry.captureException(new Error(`P323 SE-01 at ${window.location.href} for ${EMAIL}`));
    await Sentry.flush(2000);
    const events = envelopes.filter((e) => e.includes('"type":"event"'));
    expect(events.length, "the error was sent (to the intercepted transport)").toBeGreaterThan(0);
    for (const envelope of envelopes) {
      for (const secret of SECRETS) expect(envelope, `no ${secret} in what was sent`).not.toContain(secret);
    }
    const sent = events.join("\n");
    expect(sent).toContain("/pay/link/<token>");
    expect(sent).toContain("P323 SE-01");
  });

  it("SE-03 RED-BEFORE: a transaction named with the page's URL is sent with no token, email or fragment", async () => {
    const before = envelopes.length;
    // Its own transaction (not a child of the open page-load span), so it is sent on its end.
    Sentry.startSpan({ forceTransaction: true, name: `SE-03 ${window.location.href}`, op: "test", attributes: { "url.full": window.location.href, "http.query": window.location.search, "http.fragment": window.location.hash } }, () => {
      Sentry.startSpan({ name: `GET http://api.invalid/commerce/public/invoice-link/${TOKEN}?email=${EMAIL}`, op: "http.client" }, () => {});
    });
    await Sentry.flush(2000);
    const sent = envelopes.slice(before).filter((e) => e.includes('"type":"transaction"'));
    expect(sent.length, "the transaction was sent").toBeGreaterThan(0);
    for (const envelope of sent) {
      for (const secret of SECRETS) expect(envelope, `no ${secret} in the transaction`).not.toContain(secret);
    }
    expect(sent.join("\n")).toContain("/commerce/public/invoice-link/<token>");
  });

  it("SE-02 RED-BEFORE: exactly these integrations (no Replay), no sendDefaultPii, and the scrubber hooks", () => {
    const options = Sentry.getClient()!.getOptions();
    expect(options.integrations.map((i) => i.name).sort()).toEqual([
      "Breadcrumbs", "BrowserApiErrors", "BrowserSession", "BrowserTracing", "ConversationId", "CultureContext", "Dedupe",
      "FunctionToString", "GlobalHandlers", "HttpContext", "InboundFilters", "LinkedErrors", "NextjsClientStackFrameNormalization",
    ]);
    expect(options.sendDefaultPii ?? false).toBe(false);
    expect(typeof options.beforeSend).toBe("function");
    expect(typeof options.beforeSendTransaction).toBe("function");
    expect(typeof options.beforeBreadcrumb).toBe("function");
  });
});
