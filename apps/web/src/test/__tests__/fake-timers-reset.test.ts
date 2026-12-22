/**
 * TEST-FAKE-TIMERS-RESET (FU-L-007, RND-B packet 9):
 *
 * `apps/web/vitest.setup.ts` restores real timers in `afterEach` so a test
 * that calls `vi.useFakeTimers()` and fails before cleanup cannot leak fake
 * timers into subsequent tests.
 */
import { describe, it, expect, vi } from "vitest";

describe("TEST-FAKE-TIMERS-RESET (FU-L-007): vitest.setup.ts restores real timers after every test", { shuffle: false }, () => {
  it("enables fake timers without calling vi.useRealTimers()", () => {
    vi.useFakeTimers();
    expect(vi.isFakeTimers()).toBe(true);
  });

  it("sees real timers restored automatically in the next test", () => {
    expect(vi.isFakeTimers()).toBe(false);
  });
});
