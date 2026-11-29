// P400: register jest-dom's matchers on apps/web's own vitest. "@testing-library/jest-dom/vitest" imports `expect`
// from "vitest" as resolved from jest-dom's own folder, which is the root's vitest 2.1.9 (the server's, api's and db's),
// not apps/web's vitest 4: its matchers then land on the wrong expect ("Invalid Chai property: toBeInTheDocument").
import { expect } from "vitest";
import * as jestDomMatchers from "@testing-library/jest-dom/matchers";
expect.extend(jestDomMatchers);
// The types likewise: jest-dom's `declare module "vitest"` (types/vitest.d.ts) resolves from its folder to the root's
// vitest 2.1.9, so apps/web's vitest 4 Assertion had none of the matchers (tsc: 1497 TS2339 errors). The same
// augmentation, here, where "vitest" is apps/web's.
import type { TestingLibraryMatchers } from "@testing-library/jest-dom/matchers";
declare module "vitest" {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-object-type
  interface Assertion<T = any> extends TestingLibraryMatchers<any, T> {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-empty-object-type
  interface AsymmetricMatchersContaining extends TestingLibraryMatchers<any, any> {}
}

// P400: jsdom's own errors ("Error: Not implemented: window.alert", navigation, ...) reach the test's console.error,
// once, as under vitest 2. Under vitest 4 the test's console is not the console jsdom's default virtual console writes
// to, so they went to the worker's stderr, unseen by any console.error spy. The window's virtual console's jsdomError
// listener (jsdom's sendTo: `console.error(e.stack, e.detail)`) is replaced by the same call on the console the test
// sees, read when the error happens (VR-04 in src/lib/__tests__/vitest4-mock-restore.test.ts).
if (typeof window !== "undefined") {
  const jsdomConsole = (window as unknown as { _virtualConsole?: import("node:events").EventEmitter })._virtualConsole;
  if (jsdomConsole) {
    jsdomConsole.removeAllListeners("jsdomError");
    jsdomConsole.on("jsdomError", (e: Error & { detail?: unknown }) => globalThis.console.error(e.stack, e.detail));
  }
}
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
