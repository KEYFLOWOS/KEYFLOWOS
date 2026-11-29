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
 * timer after a test's check) fails the next test at its start or the file at its end; and console.error must still
 * be the recorder after each test (any spy, assignment or defineProperty fails it; the recorder is put back).
 * console.warn is not recorded (see console-errors.ts).
 */
import { beforeEach, afterEach, afterAll, expect as expectState } from "vitest";
import { relative as relativePath } from "node:path";
import { CONSOLE_CHECK_PENDING } from "./src/test/console-errors";
import { installConsoleErrorRecorder, beginTest, endTest, endFile, recorderInPlace, restoreRecorder } from "./src/test/console-errors-harness";
installConsoleErrorRecorder();
// a file on the named PENDING list (src/test/console-errors.ts) is not checked yet; every other file is
const fileOf = () => expectState.getState().testPath;
let thisFile = fileOf();
const pending = (testPath: string | undefined) =>
  !!testPath && relativePath(`${__dirname}/src`, testPath).split("\\").join("/") in CONSOLE_CHECK_PENDING;
const firstLine = (s: string) => s.split("\n")[0].slice(0, 300);
beforeEach(() => {
  thisFile = fileOf() ?? thisFile;
  const outside = beginTest();
  if (!outside.length || pending(thisFile)) return;
  throw new Error(
    "P297 console.error check: called outside a test (at module scope, in beforeAll, or after the previous test's check, by a late timer):\n" +
      outside.map((s) => `  ${firstLine(s)}`).join("\n"),
  );
});
afterEach(() => {
  const inPlace = recorderInPlace();
  if (!inPlace) restoreRecorder();
  const { undeclared, unused } = endTest();
  if (pending(thisFile)) return;
  const lines = [
    ...(inPlace ? [] : ["  console.error was replaced (a spy, an assignment or defineProperty) and not put back: use allowConsoleError"]),
    ...undeclared.map((s) => `  console.error not declared: ${firstLine(s)}`),
    ...unused.map((p) => `  allowConsoleError(${p}) matched nothing`),
  ];
  if (lines.length) throw new Error(`P297 console.error check:\n${lines.join("\n")}`);
});
afterAll(() => {
  const inPlace = recorderInPlace();
  if (!inPlace) restoreRecorder();
  const outside = endFile();
  if (pending(thisFile)) return;
  const lines = [
    ...(inPlace ? [] : ["  console.error was replaced (in beforeAll or afterAll) and not put back"]),
    ...outside.map((s) => `  called after the file's last test check (afterAll, or a late timer): ${firstLine(s)}`),
  ];
  if (lines.length) throw new Error(`P297 console.error check:\n${lines.join("\n")}`);
});
