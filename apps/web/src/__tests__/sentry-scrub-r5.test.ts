/**
 * P323 R5 (review A of R4, local real build and local sink), unit pins. Timing-free: each bound counts work.
 *
 *   S5-01  RED-BEFORE  item 1 (BLOCKER, availability): a census mask enters a run of separators only at its first
 *                      character. On every run shape (/, \, /./, \.\, /../, //./, \/, mixtures) at the cap,
 *                      censusEntries counts 1 entry per run; R4 entered at every "/" after a ".", so the atomic
 *                      separator scanned the rest of the run once per entry (quadratic). /./order/./X and /a/./order/T
 *                      are still masked
 *   S5-02  RED-BEFORE  item 3 (MAJOR): a walk has a character budget. A breadcrumb of 2,000 strings of 4 KB scrubs
 *                      only what fits (a bounded number of scrub passes) and truncates the rest; an event of 100
 *                      breadcrumbs of 4 KB the same (a transaction has its own, larger budget)
 *   S5-03  RED-BEFORE  item 4 (MAJOR): a wide plain object is walked lazily: of 200,000 keys with getters, only the
 *                      ones inside the budget are read
 *   S5-04  RED-BEFORE  item 5 (MINOR): the dynamic sampling context's transaction (the envelope header's trace and the
 *                      baggage) is scrubbed; the rest of sdkProcessingMetadata is still handed back unread
 *   S5-05  RED-BEFORE  item 6 (MINOR): every runtime's options carry beforeSendSpan, which scrubs a span's description
 *                      and its data (a standalone span is not part of a transaction, so no other hook sees it)
 */
import { describe, it, expect, vi } from "vitest";
import * as options from "@/lib/sentry-options";
import { scrubUrl, scrubEvent, scrubBreadcrumb, sentryOptions, SCRUB_MAX_CHARS } from "@/lib/sentry-options";

const TOKEN = "tok_R5abcdef012345";
type Entries = (text: string) => number;
const censusEntries = (options as unknown as { censusEntries?: Entries }).censusEntries;

/** How many times String.prototype.replace ran while `run` did (each scrubUrl call is a fixed number of them). */
function replaces<T>(run: () => T): { out: T; calls: number } {
  let calls = 0;
  const replace = String.prototype.replace;
  const spy = vi.spyOn(String.prototype, "replace").mockImplementation(function (this: string, ...args: unknown[]) {
    calls += 1;
    return (replace as (...a: unknown[]) => string).apply(this, args);
  });
  try {
    return { out: run(), calls };
  } finally {
    spy.mockRestore();
  }
}
/** The replace passes one scrubUrl of a short text takes (the unit the budgets below are counted in). */
const perScrub = () => replaces(() => scrubUrl("x")).calls;

describe("P323 R5: review A of R4", () => {
  it.each([
    ["/", "/"], ["\\", "\\"], ["/./", "/./"], ["\\.\\", "\\.\\"], ["/../", "/../"], ["//./", "//./"], ["\\/", "\\/"], ["/.\\", "/.\\"], ["/./\\.\\", "/./\\.\\"],
  ])("S5-01 RED-BEFORE (item 1): a run of %s at the cap is entered once", (_label, unit) => {
    expect(typeof censusEntries, "censusEntries is exported").toBe("function");
    const run = unit.repeat(Math.ceil(SCRUB_MAX_CHARS / unit.length)).slice(0, SCRUB_MAX_CHARS);
    // "/../" is no run past its first "/" (".." is not a "./" segment): each "/" after ".." starts a run of its own.
    const runs = unit === "/../" ? run.split("..").length : 1;
    expect(censusEntries!(run), `entries into ${JSON.stringify(unit)}×`).toBeLessThanOrEqual(runs);
    expect(censusEntries!(`x${run}x${run}x`)).toBeLessThanOrEqual(2 * runs);
  });

  it("S5-01: the dot segments are still separators: /./order/./X and /a/./order/T are masked", () => {
    expect(scrubUrl(`/./order/./${TOKEN}`)).not.toContain(TOKEN);
    expect(scrubUrl(`/a/./order/${TOKEN}`)).not.toContain(TOKEN);
    expect(scrubUrl(`\\.\\order\\.\\${TOKEN}`)).not.toContain(TOKEN);
  });

  it("S5-02 RED-BEFORE (item 3): a breadcrumb has a character budget: 2,000 strings of 4 KB scrub in bounded passes", () => {
    const big = "x".repeat(SCRUB_MAX_CHARS);
    const unit = perScrub();
    const { out, calls } = replaces(() => scrubBreadcrumb({ category: "console", message: big, data: { arguments: Array(2000).fill(big) } }) as { data: { arguments: string[] } });
    // The budget is 16 KB of text: a handful of full strings, not 2,000.
    expect(calls, `${calls} passes (${unit} per string)`).toBeLessThan(unit * 12);
    // The array is cut where the budget ends: what fits, then one "[Truncated]".
    expect(out.data.arguments.length, "cut, not 2,000 long").toBeLessThan(8);
    expect(out.data.arguments.at(-1)).toBe("[Truncated]");
    expect(out.data.arguments[0], "what fits is kept").toBe(big);
  });

  it("S5-02 RED-BEFORE (item 3): an event has one too: 1,000 breadcrumbs of 4 KB re-scrubbed in bounded passes", () => {
    const big = `GET /pay/link/${TOKEN} ${"y".repeat(SCRUB_MAX_CHARS - 40)}`;
    const unit = perScrub();
    const event = {
      exception: { values: [{ type: "Error", value: `at /quote/${TOKEN}` }] },
      breadcrumbs: Array.from({ length: 1_000 }, () => ({ category: "console", message: big })),
    };
    const { out, calls } = replaces(() => scrubEvent(event));
    // 64 KB of text: about 16 full strings and their breadcrumbs' keys (R4: every one of the 4,000 values and keys).
    expect(calls, `${calls} passes`).toBeLessThan(unit * 100);
    const text = JSON.stringify(out);
    expect(text).not.toContain(TOKEN);
    expect(text).toContain("[Truncated]");
    expect((out as typeof event).exception.values[0].value, "the error itself is scrubbed and kept").toBe("at /quote/<token>");
  });

  it("S5-03 RED-BEFORE (item 4): a wide object's keys past the budget are not read", () => {
    const wide: Record<string, unknown> = {};
    let reads = 0;
    for (let i = 0; i < 200_000; i += 1) Object.defineProperty(wide, `k${i}`, { enumerable: true, get: () => { reads += 1; return i; } });
    const out = scrubBreadcrumb({ category: "console", data: { arguments: [wide] } }) as { data: { arguments: Array<Record<string, unknown>> } };
    expect(reads, "getters run").toBeLessThan(2_100);
    expect(out.data.arguments[0]["[Truncated]"]).toBe("[Truncated]");
  });

  it("S5-04 RED-BEFORE (item 5): the DSC's transaction is scrubbed; the rest of the metadata is handed back unread", () => {
    class Scope { client = { options: {} }; }
    const scope = new Scope();
    const event = {
      type: "transaction",
      transaction: `GET /app/order/${TOKEN}`,
      sdkProcessingMetadata: {
        capturedSpanScope: scope,
        dynamicSamplingContext: { trace_id: "t1", public_key: "pk", transaction: `GET /app/order/${TOKEN}`, sampled: "true" },
      },
    };
    const out = scrubEvent(event) as typeof event;
    expect(out.sdkProcessingMetadata.dynamicSamplingContext).toEqual({ trace_id: "t1", public_key: "pk", transaction: "GET /app/order/<token>", sampled: "true" });
    expect(out.sdkProcessingMetadata.capturedSpanScope, "not walked, not copied").toBe(scope);
    expect(event.sdkProcessingMetadata.dynamicSamplingContext.transaction, "the SDK's own object is not changed").toContain(TOKEN);
  });

  it("S5-05 RED-BEFORE (item 6): beforeSendSpan scrubs a span's description and data", () => {
    const opts = sentryOptions() as unknown as { beforeSendSpan?: (span: Record<string, unknown>) => Record<string, unknown> };
    expect(typeof opts.beforeSendSpan).toBe("function");
    const span = {
      span_id: "s1", trace_id: "t1", op: "ui.interaction.click", description: `click on /quote/${TOKEN}?email=ada@example.test`,
      start_timestamp: 1, timestamp: 2, data: { transaction: `/pay/link/${TOKEN}`, "url.full": `https://k.example/order/${TOKEN}?q=1`, "sentry.op": "ui.interaction.click" },
    };
    const out = opts.beforeSendSpan!(span);
    expect(JSON.stringify(out)).not.toMatch(new RegExp(`${TOKEN}|ada@example`));
    expect(out.span_id).toBe("s1");
    expect(out.op).toBe("ui.interaction.click");
    expect((out.data as Record<string, unknown>)["sentry.op"]).toBe("ui.interaction.click");
  });
});
