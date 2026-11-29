/**
 * FU-WEB-SENTRY-NEVER-INIT (board P323): with no DSN (every test run, every environment that sets none), the real
 * @sentry/nextjs is initialised by instrumentation-client and is disabled: nothing it captures leaves the page.
 *
 *   SN-01  RED-BEFORE  instrumentation-client gives the real SDK a client, disabled, with no DSN
 *   SN-02  RED-BEFORE  with that client, captureException, captureMessage and the logger's logError (both its
 *                      paths) send nothing: no fetch, no XMLHttpRequest, no sendBeacon
 *   SN-03  RED-BEFORE  with a DSN, the real client is enabled and has the BrowserTracing integration installed, which
 *                      records the web vitals on page loads (the network is stubbed: nothing leaves the test)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as Sentry from "@sentry/nextjs";

// The browser build, as Next resolves @sentry/nextjs for instrumentation-client (the package's "browser" export); vitest
// would otherwise resolve its Node build, which is not what the page runs.
vi.mock("@sentry/nextjs", async () => {
  const { createRequire } = await import("node:module");
  const path = await import("node:path");
  const { readFileSync } = await import("node:fs");
  const require = createRequire(import.meta.url);
  const manifest = require.resolve("@sentry/nextjs/package.json");
  const { exports } = JSON.parse(readFileSync(manifest, "utf8")) as { exports: { ".": { browser: { require: string } } } };
  return require(path.join(path.dirname(manifest), exports["."].browser.require));
});

/**
 * A module of the app, imported at run time: a literal import of a file that does not exist yet would fail this whole
 * file at transform time, so each case fails on its own instead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (specifier: string): Promise<any> => import(/* @vite-ignore */ specifier);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("FU-WEB-SENTRY-NEVER-INIT: with no DSN, the real SDK is initialised and sends nothing", () => {
  it("SN-01 RED-BEFORE: instrumentation-client gives the real SDK a disabled client with no DSN", async () => {
    await load("@/instrumentation-client");
    const client = Sentry.getClient();
    expect(client, "Sentry.init ran").toBeDefined();
    expect(client!.getOptions().enabled).toBe(false);
    expect(client!.getOptions().dsn).toBeFalsy();
  });

  it("SN-02 RED-BEFORE: with no DSN, captures send nothing", async () => {
    const fetchSpy = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchSpy);
    const xhrSend = vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", { value: beacon, configurable: true });
    await load("@/instrumentation-client");
    const { logError } = await import("@/lib/logger");
    Sentry.captureException(new Error("SN-02 boom"));
    Sentry.captureMessage("SN-02 message", "error");
    logError("SN-02 logged", new Error("SN-02 logged error"));
    logError("SN-02 logged detail", { code: 1 });
    await Sentry.flush(200);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhrSend).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
  });

  it("SN-03 RED-BEFORE: with a DSN, the real client is enabled with BrowserTracing installed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    vi.spyOn(XMLHttpRequest.prototype, "send").mockImplementation(() => {});
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://public@o0.ingest.invalid/1");
    vi.resetModules();
    const fresh = await import("@sentry/nextjs");
    await load("@/instrumentation-client");
    const client = fresh.getClient();
    expect(client, "Sentry.init ran").toBeDefined();
    expect(client!.getOptions().enabled).toBe(true);
    expect(client!.getIntegrationByName("BrowserTracing"), "BrowserTracing is installed").toBeDefined();
    await fresh.close(0);
  });
});

