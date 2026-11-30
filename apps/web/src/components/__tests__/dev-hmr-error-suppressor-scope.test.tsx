/**
 * P297 R3 (found by the watched console): the Turbopack HMR suppressor (dev-hmr-error-suppressor.ts) says it is
 * development-only, but it returned only when NODE_ENV was "production", so under tests (NODE_ENV "test") every screen
 * mounted with the app's Providers replaced console.error with a wrapper that swallowed "module factory is not
 * available". It runs only in development: under tests console.error is left as it is, and such a message reaches the
 * console.error check like any other.
 */
import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useSuppressTurbopackHmrFactoryError } from "../dev-hmr-error-suppressor";
import { allowConsoleError, consoleErrors } from "@/test/console-errors";

describe("P297 R3: the HMR error suppressor runs only in development", () => {
  it("under tests (NODE_ENV test) it leaves console.error as it is, and its message reaches the check", () => {
    expect(process.env.NODE_ENV).toBe("test");
    const before = console.error;
    const { unmount } = renderHook(() => useSuppressTurbopackHmrFactoryError());
    expect(console.error, "the suppressor replaced console.error under tests").toBe(before);
    allowConsoleError(/^Module react\/jsx-dev-runtime .* module factory is not available/);
    console.error("Module react/jsx-dev-runtime was instantiated, but the module factory is not available.");
    expect(consoleErrors()).toEqual(["Module react/jsx-dev-runtime was instantiated, but the module factory is not available."]);
    unmount();
  });
  it("its guard names development, not production", () => {
    const source = readFileSync(join(__dirname, "..", "dev-hmr-error-suppressor.ts"), "utf8");
    expect(source).toMatch(/if \(process\.env\.NODE_ENV !== "development"\) return;/);
  });
});
