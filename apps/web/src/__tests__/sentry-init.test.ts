/**
 * FU-WEB-SENTRY-NEVER-INIT (board P323, D-331): apps/web had sentry.{client,server,edge}.config.ts but nothing loaded
 * them. Next 16 loads src/instrumentation.ts (register() per runtime) and src/instrumentation-client.ts (the browser),
 * and no file of apps/web imported a config, so Sentry.init never ran and every capture (the logger, web vitals) was a
 * no-op: monitoring that looks wired and reports nothing.
 *
 *   SI-01  RED-BEFORE  register() initialises Sentry once in the nodejs runtime and once in the edge runtime, and not at
 *                      all with no runtime; onRequestError is Sentry's captureRequestError
 *   SI-02  RED-BEFORE  instrumentation-client initialises Sentry once in the browser, and exports
 *                      onRouterTransitionStart as Sentry's captureRouterTransitionStart
 *   SI-03  RED-BEFORE  with no DSN set, each runtime's init is disabled (enabled: false, dsn undefined)
 *   SI-04  RED-BEFORE  with a DSN set, each runtime's init is enabled with that DSN
 *   SI-05  RED-BEFORE  Session Replay is off: the client registers no Replay integration (it would send customers'
 *                      screens to a third party; ruled off until the owner decides, P323 ruling 2)
 *   SI-06  RED-BEFORE  next.config is wrapped in withSentryConfig with no network at build: telemetry off, silent, and
 *                      source maps not uploaded without SENTRY_AUTH_TOKEN
 *   SI-07  RED-BEFORE  apps/web declares @sentry/nextjs, at the root's version, and the lockfile's apps/web importer
 *                      has the same specifier (CI installs with --frozen-lockfile)
 *   SI-08  RED-BEFORE  the browser is initialised in one place only: sentry.client.config.ts is gone (with
 *                      withSentryConfig's webpack plugin it would be injected too, a second init)
 *   SI-09  RED-BEFORE  web vitals are not issue events: the client's browserTracingIntegration records them on its
 *                      page-load spans, and nothing in apps/web sends a web vital with captureMessage (five issue
 *                      events a page load once a DSN is set; P323 ruling 3)
 *   SI-11  RED-BEFORE  P323 R1 (WEDGE B): every runtime's init carries the scrubber (beforeSend,
 *                      beforeSendTransaction, beforeBreadcrumb) and no sendDefaultPii; the client's own integrations are
 *                      exactly BrowserTracing (Replay, or any other added, fails)
 *   SI-12  pin         review A: the server's and the edge's own beforeSend scrub what onRequestError reports
 *                      (captureRequestError: the request path with its query, the route, the headers' Referer)
 *   SI-03b pin         review A: a DSN of whitespace only is no DSN: disabled
 *   SI-10  RED-BEFORE  with a DSN, web vitals still reach Sentry: page loads are traced (tracesSampleRate above 0, the
 *                      default 0.1 when unset or invalid) and browserTracingIntegration keeps its page-load and web
 *                      vitals instrumentation on (no option turns off the page load, INP or the long animation
 *                      frames LCP and INP are attributed to)
 *
 * @sentry/nextjs is mocked here, to read what each file asks of it; sentry-no-dsn-noop.test.ts runs the real SDK.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const sentry = vi.hoisted(() => ({
  init: vi.fn(),
  captureRequestError: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
  replayIntegration: vi.fn((options?: Record<string, unknown>) => ({ name: "Replay", options })),
  browserTracingIntegration: vi.fn((options?: Record<string, unknown>) => ({ name: "BrowserTracing", options })),
  withSentryConfig: vi.fn((config: object, options: object) => ({ ...config, wrappedBySentry: options })),
}));
vi.mock("@sentry/nextjs", () => sentry);

const WEB = path.resolve(__dirname, "../..");
const DSN = "https://public@o0.ingest.invalid/1";

/**
 * A module of the app, imported at run time: a literal import of a file that does not exist yet would fail this whole
 * file at transform time, so each case fails on its own instead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (specifier: string): Promise<any> => import(/* @vite-ignore */ specifier);

beforeEach(() => {
  vi.resetModules();
  for (const fn of Object.values(sentry)) fn.mockClear();
  vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
  vi.stubEnv("SENTRY_AUTH_TOKEN", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** register() under a runtime, from a fresh module graph; what Sentry.init was given. */
async function registerIn(runtime: string | undefined) {
  vi.resetModules();
  sentry.init.mockClear();
  if (runtime) vi.stubEnv("NEXT_RUNTIME", runtime);
  else vi.stubEnv("NEXT_RUNTIME", "");
  const mod = await load("@/instrumentation");
  await mod.register();
  return sentry.init.mock.calls.map(([options]) => options as Record<string, unknown>);
}
async function clientInit() {
  vi.resetModules();
  sentry.init.mockClear();
  const mod = await load("@/instrumentation-client");
  return { mod, calls: sentry.init.mock.calls.map(([options]) => options as Record<string, unknown>) };
}

describe("FU-WEB-SENTRY-NEVER-INIT: Sentry is initialised in every runtime Next runs", () => {
  it("SI-01 RED-BEFORE: register() initialises once per server runtime, never without one; onRequestError captures", async () => {
    expect(await registerIn("nodejs")).toHaveLength(1);
    expect(await registerIn("edge")).toHaveLength(1);
    expect(await registerIn(undefined)).toHaveLength(0);
    const mod = await load("@/instrumentation");
    expect(mod.onRequestError).toBe(sentry.captureRequestError);
  });

  it("SI-02 RED-BEFORE: instrumentation-client initialises once and exports onRouterTransitionStart", async () => {
    const { mod, calls } = await clientInit();
    expect(calls).toHaveLength(1);
    expect(mod.onRouterTransitionStart).toBe(sentry.captureRouterTransitionStart);
  });

  it("SI-03 RED-BEFORE: with no DSN, every runtime's init is disabled", async () => {
    for (const options of [...(await registerIn("nodejs")), ...(await registerIn("edge")), ...(await clientInit()).calls]) {
      expect(options.enabled).toBe(false);
      expect(options.dsn).toBeFalsy();
    }
  });

  it("SI-04 RED-BEFORE: with a DSN, every runtime's init is enabled with it", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    const all = [...(await registerIn("nodejs")), ...(await registerIn("edge")), ...(await clientInit()).calls];
    expect(all).toHaveLength(3);
    for (const options of all) {
      expect(options.enabled).toBe(true);
      expect(options.dsn).toBe(DSN);
    }
  });

  it("SI-05 RED-BEFORE: Session Replay is off, in every runtime", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    const all = [...(await registerIn("nodejs")), ...(await registerIn("edge")), ...(await clientInit()).calls];
    expect(all).toHaveLength(3);
    expect(sentry.replayIntegration).not.toHaveBeenCalled();
    for (const options of all) {
      const names = ((options.integrations as Array<{ name?: string }> | undefined) ?? []).map((i) => i.name);
      expect(names).not.toContain("Replay");
      expect(options.replaysSessionSampleRate ?? 0).toBe(0);
      expect(options.replaysOnErrorSampleRate ?? 0).toBe(0);
    }
  });

  it("SI-06 RED-BEFORE: next.config is wrapped in withSentryConfig, with no network at build", async () => {
    // next.config validates the web env first; the validator's own skip flag keeps this case about the wrapping.
    vi.stubEnv("KEYFLOW_SKIP_ENV_VALIDATION", "1");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const config = (await load("../../next.config")).default as Record<string, unknown>;
    expect(sentry.withSentryConfig).toHaveBeenCalledTimes(1);
    const [, options] = sentry.withSentryConfig.mock.calls[0] as [object, Record<string, unknown>];
    expect(options.telemetry).toBe(false);
    expect(options.silent).toBe(true);
    expect((options.sourcemaps as { disable?: boolean } | undefined)?.disable).toBe(true);
    expect(config.wrappedBySentry).toBe(options);
    expect(config.output, "the app's own config is what is wrapped").toBe("standalone");
  });

  it("SI-07 RED-BEFORE: apps/web declares @sentry/nextjs at the root's version", () => {
    const web = JSON.parse(readFileSync(path.join(WEB, "package.json"), "utf8"));
    const root = JSON.parse(readFileSync(path.join(WEB, "../../package.json"), "utf8"));
    const rootVersion = root.dependencies?.["@sentry/nextjs"] ?? root.devDependencies?.["@sentry/nextjs"];
    expect(rootVersion, "the root declares @sentry/nextjs").toBeTruthy();
    expect(web.dependencies?.["@sentry/nextjs"]).toBe(rootVersion);
    // pnpm-lock.yaml: the apps/web importer's block, up to the next importer.
    const lock = readFileSync(path.join(WEB, "../../pnpm-lock.yaml"), "utf8");
    const block = /\n {2}apps\/web:\n([\s\S]*?)\n {2}\S/.exec(lock)?.[1] ?? "";
    expect(block, "the lockfile has an apps/web importer").not.toBe("");
    const entry = /\n {6}'@sentry\/nextjs':\n {8}specifier: (\S+)\n/.exec(block);
    expect(entry?.[1], "the lockfile's apps/web importer locks @sentry/nextjs at the same specifier").toBe(rootVersion);
  });

  it("SI-08 RED-BEFORE: the browser is initialised in one place only", () => {
    expect(existsSync(path.join(WEB, "src/instrumentation-client.ts"))).toBe(true);
    expect(existsSync(path.join(WEB, "sentry.client.config.ts"))).toBe(false);
  });

  it("SI-09 RED-BEFORE: web vitals ride the client's page-load spans, never issue events", async () => {
    const { calls } = await clientInit();
    expect(sentry.browserTracingIntegration).toHaveBeenCalledTimes(1);
    const names = ((calls[0].integrations as Array<{ name?: string }> | undefined) ?? []).map((i) => i.name);
    expect(names).toContain("BrowserTracing");
    // No file of apps/web sends a web vital as a message (an issue event).
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "__tests__" && entry.name !== "node_modules") walk(full);
        } else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = readFileSync(full, "utf8");
          if (/from ["']web-vitals["']/.test(text) || /captureMessage\([^)]*Web Vital/.test(text)) offenders.push(path.relative(WEB, full));
        }
      }
    };
    walk(path.join(WEB, "src"));
    expect(offenders).toEqual([]);
  });

  it("SI-10 RED-BEFORE: with a DSN, web vitals still reach Sentry through the client's page-load spans", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    for (const [rate, expected] of [["", 0.1], ["0.25", 0.25], ["abc", 0.1], ["2", 0.1]] as const) {
      vi.stubEnv("NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE", rate);
      sentry.browserTracingIntegration.mockClear();
      const { calls } = await clientInit();
      expect(calls[0].enabled).toBe(true);
      expect(calls[0].tracesSampleRate, `traces sampled at ${expected} for ${JSON.stringify(rate)}`).toBe(expected);
      expect(sentry.browserTracingIntegration).toHaveBeenCalledTimes(1);
      const [options] = sentry.browserTracingIntegration.mock.calls[0] as [Record<string, unknown> | undefined];
      for (const key of ["instrumentPageLoad", "instrumentNavigation", "enableInp", "enableLongAnimationFrame", "enableLongTask"]) {
        expect(options?.[key], `browserTracingIntegration's ${key} is not turned off`).not.toBe(false);
      }
    }
  });

  it("SI-11 RED-BEFORE: every runtime has the scrubber and no sendDefaultPii; the client's integrations are exactly BrowserTracing", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    const client = await clientInit();
    const all = [...(await registerIn("nodejs")), ...(await registerIn("edge")), ...client.calls];
    expect(all).toHaveLength(3);
    for (const options of all) {
      for (const hook of ["beforeSend", "beforeSendTransaction", "beforeBreadcrumb"]) expect(typeof options[hook], hook).toBe("function");
      expect("sendDefaultPii" in options).toBe(false);
    }
    expect(((client.calls[0].integrations as Array<{ name?: string }>) ?? []).map((i) => i.name)).toEqual(["BrowserTracing"]);
  });

  it("SI-12 pin: the server's and the edge's beforeSend scrub a request error's path, query and Referer", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", DSN);
    const token = "tok_server_1a2b3c4d";
    const email = "ada.byron@example.test";
    for (const runtime of ["nodejs", "edge"]) {
      const [options] = await registerIn(runtime);
      const event = {
        request: { url: `https://keyflowos.example/pay/link/${token}?email=${email}`, method: "GET", headers: { referer: `https://keyflowos.example/quote/${token}?email=${email}` } },
        transaction: `GET /pay/link/${token}`,
        contexts: { nextjs: { request_path: `/pay/link/${token}?email=${email}`, router_kind: "App Router", route_type: "render" } },
        exception: { values: [{ type: "Error", value: `render failed for ${email}` }] },
      };
      const sent = JSON.stringify((options.beforeSend as (e: unknown, h: unknown) => unknown)(event, {}));
      expect(sent, runtime).not.toContain(token);
      expect(sent, runtime).not.toContain(email);
      expect(sent, runtime).toContain("/pay/link/<token>");
      expect(sent, runtime).toContain("App Router");
    }
  });

  it.each([" ", "  \t\n"])("SI-03b pin: a DSN of whitespace only (%j) is no DSN: disabled in every runtime", async (blank) => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", blank);
    for (const options of [...(await registerIn("nodejs")), ...(await registerIn("edge")), ...(await clientInit()).calls]) {
      expect(options.enabled).toBe(false);
      expect(options.dsn).toBeUndefined();
    }
  });
});

