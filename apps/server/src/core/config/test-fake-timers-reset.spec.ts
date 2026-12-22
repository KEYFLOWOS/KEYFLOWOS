/**
 * TEST-FAKE-TIMERS-RESET (FU-L-007, RND-B packet 9):
 *
 * `apps/server/test/unit.setup.js` resets fake timers in `afterEach` before
 * yielding so a test that calls `vi.useFakeTimers()` and exits (or fails an
 * assertion before reaching `vi.useRealTimers()`) can never leak fake timers
 * into subsequent tests or files sharing the `isolate: false` worker.
 */
import { describe, it, expect, vi } from 'vitest';

describe('TEST-FAKE-TIMERS-RESET (FU-L-007): unit.setup.js restores real timers after every test', { shuffle: false }, () => {
  it('enables fake timers without calling vi.useRealTimers()', () => {
    vi.useFakeTimers();
    expect(vi.isFakeTimers()).toBe(true);
  });

  it('sees real timers restored automatically in the next test', () => {
    expect(vi.isFakeTimers()).toBe(false);
  });
});
