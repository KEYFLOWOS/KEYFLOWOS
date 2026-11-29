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
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import * as Sentry from "@sentry/nextjs";

const SECRETS = ["JWT_kf_token_123", "ADM_kf_admin_456", "BEARER_789", "PW_secret_000", "PAYER_ID_9", "STATE_7", "203.0.113.9", "ada@example.test"];
const sent: unknown[] = [];

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@o0.ingest.invalid/1");
  vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "1");
  await import("../../sentry.server.config");
  const client = Sentry.getClient() as unknown as { _transport: unknown };
  // The SDK's own transport would post to the DSN; this one keeps what it was given (after beforeSend).
  client._transport = { send: async (envelope: unknown) => { sent.push(envelope); return {}; }, flush: async () => true };
});

function report() {
  Sentry.withIsolationScope((scope) => {
    scope.setSDKProcessingMetadata({
      normalizedRequest: {
        url: "https://keyflowos.example/pay/link/TOKEN_1?email=ada@example.test&PayerID=PAYER_ID_9",
        method: "POST",
        query_string: "PayerID=PAYER_ID_9&state=STATE_7",
        headers: {
          cookie: "kf_token=JWT_kf_token_123; kf_admin_token=ADM_kf_admin_456",
          authorization: "Bearer BEARER_789",
          "proxy-authorization": "Basic BEARER_789",
          "X-Forwarded-For": "203.0.113.9",
          "user-agent": "SV-UA/1.0",
          accept: "application/json",
        },
        cookies: { kf_token: "JWT_kf_token_123", kf_admin_token: "ADM_kf_admin_456" },
        data: JSON.stringify({ email: "ada@example.test", password: "PW_secret_000" }),
      },
    });
    Sentry.captureException(new Error("SV request error"));
    Sentry.startSpan(
      {
        name: "POST /pay/link/[token]", op: "http.server", forceTransaction: true,
        attributes: { "http.query": "?PayerID=PAYER_ID_9", "url.query": "state=STATE_7", "http.fragment": "#x", "http.request.header.cookie": "kf_token=JWT_kf_token_123", "http.request.method": "POST" },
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
    expect(text, "the error was sent").toContain("SV request error");
    for (const secret of SECRETS) expect(text, `no ${secret}`).not.toContain(secret);
    expect(text).not.toMatch(/"cookies"|"query_string"|"authorization"|"cookie"|x-forwarded-for/i);
    expect(text).toContain("SV-UA/1.0");
    expect(text).toContain("/pay/link/<token>");
  });

  it("SV-02 RED-BEFORE: the sampled request's transaction holds none of them, and no query, fragment or header attribute", async () => {
    const transactions = sent.filter((e) => JSON.stringify(e).includes('"type":"transaction"'));
    expect(transactions.length, "the transaction was sent").toBeGreaterThan(0);
    const text = JSON.stringify(transactions);
    for (const secret of SECRETS) expect(text, `no ${secret}`).not.toContain(secret);
    expect(text).not.toMatch(/"http\.query"|"url\.query"|"http\.fragment"|"http\.request\.header\./);
    expect(text).toContain("http.request.method");
  });
});
