/**
 * P323 R2 (WEDGE B F1, MAJOR, security), the server runtime through the real SDK (its Node build: what
 * sentry.server.config.ts runs in the nodejs runtime), with a DSN and the client's transport replaced in memory
 * (nothing leaves the test). A request is reported the way captureRequestError reports one (the isolation scope's
 * normalizedRequest), with the session cookie, an Authorization header, a forwarded IP, a query and a POST body.
 *
 *   SV-01  RED-BEFORE  the error's envelope holds no cookie (kf_token, kf_admin_token), no Authorization, no forwarded
 *                      IP, no body, no query: request.cookies, request.data and request.query_string are gone and the
 *                      headers are an allowlist; it still holds the method, the masked URL and the user-agent
 *   SV-02  RED-BEFORE  a sampled request's transaction holds none of them either: span and trace data keys
 *                      http.query, url.query, http.fragment and http.request.header.* are gone
 * Review A R2:
 *   SV-03  RED-BEFORE  an RSC request for /quote/<token> (its next-router-state-tree header, URL-encoded JSON holding
 *                      qt_<token>, next-url, an x-nextjs header, an x-api-key) sends none of it, as a header or a span
 *                      attribute, in the error or the transaction
 *   SV-04  pin         the redirect to login with an OAuth code URL-encoded in `from` sends no code or state
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import * as Sentry from "@sentry/nextjs";

/**
 * Each secret is made at run time: the Node SDK sends source lines around a stack frame (context lines), and this
 * file's own source is not request data, so no secret may be written in it.
 */
const fresh = (label: string) => `${label}_${Math.random().toString(36).slice(2, 12)}`;
const S = {
  jwt: fresh("JWT"), admin: fresh("ADM"), bearer: fresh("BEARER"), password: fresh("PW"), payer: fresh("PAYER"),
  state: fresh("STATE"), apiKey: fresh("APIKEY"), quote: fresh("qt"), code: fresh("OAUTHCODE"), ip: `203.0.113.${Math.floor(Math.random() * 200) + 20}`, email: `${fresh("ada")}@example.test`, token: fresh("TOKEN"),
};
const SECRETS = Object.values(S);
type Envelope = [unknown, Array<[{ type: string }, Record<string, unknown>]>];
const sent: Envelope[] = [];
const items = (type: string) => sent.flatMap((e) => e[1].filter(([head]) => head.type === type).map(([, body]) => body));

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@o0.ingest.invalid/1");
  vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "1");
  await import("../../sentry.server.config");
  const client = Sentry.getClient() as unknown as { _transport: unknown };
  // The SDK's own transport would post to the DSN; this one keeps what it was given (after beforeSend).
  client._transport = { send: async (envelope: Envelope) => { sent.push(envelope); return {}; }, flush: async () => true };
});

function report() {
  const headers: Record<string, string> = {};
  headers.cookie = `kf_token=${S.jwt}; kf_admin_token=${S.admin}`;
  headers.authorization = `Bearer ${S.bearer}`;
  headers["proxy-authorization"] = `Basic ${S.bearer}`;
  headers["X-Forwarded-For"] = S.ip;
  headers["x-api-key"] = S.apiKey;
  headers["user-agent"] = "SV-UA/1.0";
  headers.accept = "application/json";
  Sentry.withIsolationScope((scope) => {
    scope.setSDKProcessingMetadata({
      normalizedRequest: {
        url: `https://keyflowos.example/pay/link/${S.token}?email=${S.email}&PayerID=${S.payer}`,
        method: "POST",
        query_string: `PayerID=${S.payer}&state=${S.state}`,
        headers,
        cookies: { kf_token: S.jwt, kf_admin_token: S.admin },
        data: JSON.stringify({ email: S.email, password: S.password }),
      },
    });
    Sentry.captureException(new Error("SV request error"));
    Sentry.startSpan(
      {
        name: "POST /pay/link/[token]", op: "http.server", forceTransaction: true,
        attributes: { "http.query": `?PayerID=${S.payer}`, "url.query": `state=${S.state}`, "http.fragment": "#x", "http.request.header.cookie": `kf_token=${S.jwt}`, "http.request.method": "POST" },
      },
      () => {},
    );
  });
}

describe("P323 R2 F1: the server runtime sends no cookie, credential, body or query", () => {
  it("SV-01 RED-BEFORE: the error's envelope holds none of them, and keeps the method, the masked URL and the user-agent", async () => {
    sent.length = 0;
    report();
    await Sentry.flush(2000);
    const text = JSON.stringify(sent);
    for (const secret of SECRETS) expect(text, `no ${secret} anywhere in what was sent`).not.toContain(secret);
    const [event] = items("event");
    expect(event, "the error was sent").toBeDefined();
    const request = event.request as Record<string, unknown>;
    for (const gone of ["cookies", "data", "query_string", "env"]) expect(request, `request.${gone}`).not.toHaveProperty(gone);
    expect(Object.keys(request.headers as object).map((h) => h.toLowerCase()).sort()).toEqual(["accept", "user-agent"]);
    expect(request.method).toBe("POST");
    expect(request.url).toBe("https://keyflowos.example/pay/link/<token>");
  });

  it("SV-02 RED-BEFORE: the sampled request's transaction holds none of them, and no query, fragment or header attribute", async () => {
    const transactions = items("transaction");
    expect(transactions.length, "the transaction was sent").toBeGreaterThan(0);
    const text = JSON.stringify(transactions);
    for (const secret of SECRETS) expect(text, `no ${secret}`).not.toContain(secret);
    const data = ((transactions[0].contexts as Record<string, { data: Record<string, unknown> }>).trace.data);
    for (const gone of ["http.query", "url.query", "http.fragment", "http.request.header.cookie"]) expect(data, gone).not.toHaveProperty(gone);
    expect(data["http.request.method"]).toBe("POST");
  });

  it("SV-03 RED-BEFORE: an RSC request for /quote/<token> sends no router-state, next-url or x-nextjs header, in any form", async () => {
    sent.length = 0;
    const tree = encodeURIComponent(JSON.stringify(["", { children: ["quote", { token: S.quote }, "__PAGE__"] }]));
    Sentry.withIsolationScope((scope) => {
      scope.setSDKProcessingMetadata({
        normalizedRequest: {
          url: `https://keyflowos.example/quote/${S.quote}?_rsc=abc`,
          method: "GET",
          headers: { rsc: "1", "next-router-state-tree": tree, "next-url": `/quote/${S.quote}`, "x-nextjs-data": S.quote, "user-agent": "SV-UA/1.0" },
        },
      });
      Sentry.captureException(new Error("SV-03 rsc error"));
      Sentry.startSpan(
        {
          name: "GET /quote/[token]", op: "http.server", forceTransaction: true,
          attributes: { "http.request.header.next_router_state_tree": tree, "http.request.header.next_url": `/quote/${S.quote}`, "next-url": `/quote/${S.quote}` },
        },
        () => {},
      );
    });
    await Sentry.flush(2000);
    const text = JSON.stringify(sent);
    expect(items("event").length).toBeGreaterThan(0);
    expect(items("transaction").length).toBeGreaterThan(0);
    expect(text).not.toContain(S.quote);
    // Structurally (header names appear in this file's own source lines, which the SDK sends as context lines):
    const headers = (items("event")[0].request as { headers: Record<string, unknown> }).headers;
    expect(Object.keys(headers).map((h) => h.toLowerCase()).sort()).toEqual(["user-agent"]);
    const data = (items("transaction")[0].contexts as Record<string, { data: Record<string, unknown> }>).trace.data;
    for (const gone of ["http.request.header.next_router_state_tree", "http.request.header.next_url", "next-url"]) expect(data, gone).not.toHaveProperty(gone);
  });

  it("SV-04 pin: the redirect to login with an OAuth code URL-encoded in from sends no code or state", async () => {
    sent.length = 0;
    const from = encodeURIComponent(`/app/social/oauth/facebook/callback?code=${S.code}&state=${S.state}`);
    Sentry.withIsolationScope((scope) => {
      scope.setSDKProcessingMetadata({ normalizedRequest: { url: `https://keyflowos.example/auth/login?from=${from}`, method: "GET", query_string: `from=${from}`, headers: { "user-agent": "SV-UA/1.0" } } });
      Sentry.captureMessage(`redirected to /auth/login?from=${from}`);
    });
    await Sentry.flush(2000);
    const text = JSON.stringify(sent);
    expect(items("event").length).toBeGreaterThan(0);
    for (const secret of [S.code, S.state]) expect(text, `no ${secret}`).not.toContain(secret);
  });
});

