/**
 * P323 R4 (review A of R2, item 1 BLOCKER and item 4), through the real SDK's Node build (sentry.server.config.ts),
 * a DSN and the transport replaced in memory (nothing leaves the test).
 *
 *   SR-01  pin  a real sampled transaction's beforeSendTransaction takes well under 50 ms (review A measured 4.8 s:
 *               the walk read the live Scope objects in sdkProcessingMetadata), and so does beforeSend on an error
 *   SR-02  RED  the quoted, escaped, util.inspect and no-"=" secret pairs of item 4, in a captured message, are in no
 *               envelope
 *
 * Secrets are made at run time (the SDK sends this file's source lines as context lines).
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import * as Sentry from "@sentry/nextjs";

const fresh = (label: string) => `${label}${Math.random().toString(36).slice(2, 12)}`;
type Envelope = [unknown, Array<[{ type: string }, Record<string, unknown>]>];
const sent: Envelope[] = [];
const took: Record<string, number[]> = { beforeSend: [], beforeSendTransaction: [] };

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@o0.ingest.invalid/1");
  vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "1");
  await import("../../sentry.server.config");
  const client = Sentry.getClient() as unknown as { _transport: unknown; getOptions(): Record<string, unknown> };
  client._transport = { send: async (envelope: Envelope) => { sent.push(envelope); return {}; }, flush: async () => true };
  const options = client.getOptions();
  for (const hook of ["beforeSend", "beforeSendTransaction"] as const) {
    const original = options[hook] as (event: unknown, hint: unknown) => unknown;
    options[hook] = (event: unknown, hint: unknown) => {
      const started = performance.now();
      try {
        return original(event, hint);
      } finally {
        took[hook].push(performance.now() - started);
      }
    };
  }
});

describe("P323 R4: the server hooks are fast on real SDK events, and the item-4 forms do not leak", () => {
  it("SR-01 pin: beforeSendTransaction on a real transaction, and beforeSend on an error, each well under 50 ms", async () => {
    for (let i = 0; i < 5; i += 1) {
      Sentry.withIsolationScope((scope) => {
        scope.setSDKProcessingMetadata({ normalizedRequest: { url: `https://keyflowos.example/pay/link/${fresh("t")}`, method: "GET", headers: { "user-agent": "SR/1.0" } } });
        Sentry.startSpan({ name: "GET /pay/link/[token]", op: "http.server", forceTransaction: true }, () => {
          Sentry.startSpan({ name: "db.query", op: "db" }, () => {});
          Sentry.captureException(new Error("SR-01 error"));
        });
      });
    }
    await Sentry.flush(2000);
    expect(took.beforeSendTransaction.length, "transactions went through the hook").toBeGreaterThanOrEqual(5);
    expect(took.beforeSend.length, "errors went through the hook").toBeGreaterThanOrEqual(5);
    expect(Math.max(...took.beforeSendTransaction), `beforeSendTransaction ${took.beforeSendTransaction.map(Math.round)} ms`).toBeLessThan(50);
    expect(Math.max(...took.beforeSend), `beforeSend ${took.beforeSend.map(Math.round)} ms`).toBeLessThan(50);
    expect(sent.flatMap((e) => e[1]).some(([head]) => head.type === "transaction")).toBe(true);
  });

  it("SR-02 RED-BEFORE: the item-4 forms are in no envelope", async () => {
    sent.length = 0;
    const secrets = Array.from({ length: 8 }, (_, i) => fresh(`S${i}x`));
    const message = [
      `password="${secrets[0]}"`, `token='${secrets[1]}'`, `{ accessToken: '${secrets[2]}' }`, `{\\"token\\":\\"${secrets[3]}\\"}`,
      `{"password":"a\\"${secrets[4]}"}`, `authorization=Token ${secrets[5]}`, `access_token ${secrets[6]}`, `X-Amz-Credential=${secrets[7]}`,
    ].join(" ; ");
    Sentry.captureMessage(message);
    await Sentry.flush(2000);
    const text = JSON.stringify(sent);
    expect(sent.length).toBeGreaterThan(0);
    for (const secret of secrets) expect(text, `no ${secret}`).not.toContain(secret);
  });
});
