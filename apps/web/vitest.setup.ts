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
 * and on an allowance that matched nothing.
 */
import { beforeEach, afterEach, expect as expectState } from "vitest";
import { relative as relativePath } from "node:path";
import { installConsoleErrorRecorder, consoleErrorProblems, resetConsoleErrors, CONSOLE_CHECK_PENDING } from "./src/test/console-errors";
installConsoleErrorRecorder();
beforeEach(() => resetConsoleErrors());
afterEach(() => {
  const { undeclared, unused } = consoleErrorProblems();
  resetConsoleErrors();
  // a file on the named PENDING list (src/test/console-errors.ts) is not checked yet; every other file is
  const testPath = expectState.getState().testPath;
  if (testPath && relativePath(`${__dirname}/src`, testPath).split("\\").join("/") in CONSOLE_CHECK_PENDING) return;
  const lines = [
    ...undeclared.map((s) => `  console.error not declared: ${s.split("\n")[0].slice(0, 300)}`),
    ...unused.map((p) => `  allowConsoleError(${p}) matched nothing`),
  ];
  if (lines.length) throw new Error(`P297 console.error check:\n${lines.join("\n")}`);
});
