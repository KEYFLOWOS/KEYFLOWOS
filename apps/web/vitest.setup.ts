import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

/**
 * Browser APIs jsdom does not implement.
 *
 * Both of these exist in every browser the app runs in, so a screen using them
 * is not doing anything wrong — jsdom simply stops short. Without these,
 * mounting a real screen throws for a reason that has nothing to do with the
 * screen, and a gate that reports environment gaps as defects gets switched off
 * by the third person who wastes an afternoon on one.
 *
 * Added when the mount smoke test for the 29 newly-reachable screens reported
 * five failures, all of them jsdom rather than product:
 *
 *   window.matchMedia      responsive hooks — 3 finance screens
 *   Element.scrollIntoView  tab strips scrolling the active tab into view — 2
 *
 * Kept narrow on purpose. Anything stubbed here is a thing the tests can no
 * longer see, so the bar is "the real browser definitely provides this".
 */

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

// Chart and layout code measures elements; jsdom reports every box as zero and
// some libraries divide by it.
if (!window.ResizeObserver) {
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

// jsdom does not implement window.scrollTo (every browser does); without this each call logs "Not implemented" to
// console.error, which P297's check below would count against the test.
window.scrollTo = (() => {}) as typeof window.scrollTo;

/**
 * P297: a test fails on any console.error it did not declare with allowConsoleError (src/test/console-errors.ts),
 * and on an allowance that matched nothing. Round 2: a call outside a test (module scope, beforeAll or afterAll, a late
 * timer after a test's check) fails the next test at its start or the file at its end; and console.error, and the
 * console itself, must still be the recorder's after each test (any spy, assignment, defineProperty or stubbed console
 * fails it; the recorder is put back). Review B: the three checks are console-errors.ts's checkTestStart, checkTestEnd
 * and checkFileEnd, run here through the harness (console-errors.test.ts tests them and pins these lines).
 * console.warn is not recorded (see console-errors.ts).
 */
import { beforeEach, afterEach, afterAll, expect as expectState } from "vitest";
import { installConsoleErrorRecorder, startTest, endTestCheck, endFileCheck } from "./src/test/console-errors-harness";
installConsoleErrorRecorder();
// the file under test (kept from the last test, for afterAll)
let lastFile: string | undefined;
const testFile = () => (lastFile = expectState.getState().testPath ?? lastFile);
beforeEach(() => startTest(testFile()));
// TEST-FAKE-TIMERS-RESET (FU-L-007): restore real timers after every test so a failing assertion never leaks fake timers.
afterEach(() => {
  if (vi.isFakeTimers()) vi.useRealTimers();
});
afterEach(() => endTestCheck(testFile()));
afterAll(() => endFileCheck(testFile()));
