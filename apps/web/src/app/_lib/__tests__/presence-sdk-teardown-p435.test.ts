/**
 * P435 (the merge-queue flake that dropped M153 #382 a second time, 2026-11-30): the presence SDK's queued flush
 * does nothing, and throws nothing, once there is no window.
 *
 * presence-sdk.ts flushes its event queue 800 ms after trackPresence, from a module-level timer nothing clears. When it
 * fired after jsdom teardown (the pay-link page tracks a page view), isDoNotTrack read `window?.doNotTrack`: optional
 * chaining does not guard an undeclared identifier, so it threw ReferenceError as an unhandled rejection.
 *
 *   PST-01  RED-BEFORE  a flush that fires with no window raises no unhandled rejection and sends nothing
 *   PST-02  pin         with a window, the queued page view is sent once after 800 ms
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

let sent: string[] = [];

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    sent.push(String(url));
    return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("P435: the presence flush after teardown", () => {
  it("PST-01 RED-BEFORE: a flush that fires with no window throws nothing and sends nothing", async () => {
    const sdk = await import("../presence-sdk");
    sdk.initPresence({ apiBase: "http://api.test.local" });
    sdk.trackPresence("biz_pst", "page_view");
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => { rejections.push(reason); };
    process.on("unhandledRejection", onRejection);
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
    try {
      // As after jsdom teardown: window is no longer a global at all.
      Reflect.deleteProperty(globalThis, "window");
      expect(typeof (globalThis as { window?: unknown }).window).toBe("undefined");
      vi.advanceTimersByTime(800);
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
      process.off("unhandledRejection", onRejection);
    }
    expect(rejections.map(String), "a flush that threw after teardown").toEqual([]);
    expect(sent).toEqual([]);
  });

  it("PST-02 pin: with a window, the queued page view is sent once after 800 ms", async () => {
    const sdk = await import("../presence-sdk");
    sdk.initPresence({ apiBase: "http://api.test.local" });
    sdk.trackPresence("biz_pst", "page_view");
    expect(sent).toEqual([]);
    vi.advanceTimersByTime(800);
    await new Promise((r) => setImmediate(r));
    expect(sent).toEqual(["http://api.test.local/public/events"]);
  });
});
