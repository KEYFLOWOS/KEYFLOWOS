/**
 * P323 R5 (review A of R4, item 5 MINOR), through the real SDK's edge build (what sentry.edge.config.ts runs in the
 * edge runtime: @sentry/nextjs's "edge" export), a DSN and the transport replaced in memory (nothing leaves the test).
 *
 *   SE5-01  RED-BEFORE  a transaction named for a token path sends no token in the envelope's header (its trace, the
 *                       dynamic sampling context) or its body
 *   SE5-02  RED-BEFORE  the edge client's options carry beforeSendSpan
 *
 * Secrets are made at run time (the SDK sends source lines as context lines).
 */
import { describe, it, expect, vi, beforeAll } from "vitest";

vi.mock("@sentry/nextjs", async () => {
  const { createRequire } = await import("node:module");
  const { readFileSync } = await import("node:fs");
  const path = await import("node:path");
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@sentry/nextjs/package.json");
  const { exports } = JSON.parse(readFileSync(manifest, "utf8")) as { exports: { ".": { edge: { require: string } } } };
  return require(path.join(path.dirname(manifest), exports["."].edge.require));
});
import * as Sentry from "@sentry/nextjs";

const secret = `SEKRET${Math.random().toString(36).slice(2, 10)}`;
const sent: string[] = [];

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@o0.ingest.invalid/1");
  vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", "1");
  await import("../../sentry.edge.config");
  const client = Sentry.getClient() as unknown as { _transport: unknown };
  client._transport = { send: async (envelope: unknown) => { sent.push(JSON.stringify(envelope)); return {}; }, flush: async () => true };
});

describe("P323 R5: the edge runtime's envelope header carries no token", () => {
  it("SE5-01 RED-BEFORE: a token path's transaction name is in neither the header nor the body", async () => {
    Sentry.startSpan({ name: `GET /app/order/${secret}`, op: "http.server", forceTransaction: true }, () => {});
    await Sentry.flush(2000);
    expect(sent.length, "a transaction was sent").toBeGreaterThan(0);
    const all = sent.join("\n");
    expect(all, "the transaction went out").toContain("/app/order/<token>");
    expect(all).not.toContain(secret);
  });

  it("SE5-02 RED-BEFORE: the edge client has beforeSendSpan", () => {
    const options = (Sentry.getClient() as unknown as { getOptions(): Record<string, unknown> }).getOptions();
    expect(typeof options.beforeSendSpan).toBe("function");
  });
});
