/**
 * FU-L-024: service-worker cache names are stamped from the build commit at image
 * build time instead of being bumped by hand in apps/web/public/sw.js.
 */
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const REPO_ROOT = resolve(__dirname, "../../../../..");
const SW_PATH = resolve(REPO_ROOT, "apps/web/public/sw.js");
const DOCKERFILE_PATH = resolve(REPO_ROOT, "Dockerfile");
const STAMP_SCRIPT_PATH = resolve(REPO_ROOT, "scripts/stamp-sw-cache.mjs");

type LifecycleEvent = { waitUntil: (p: Promise<unknown>) => void };
type Listener = (event: LifecycleEvent) => void;

function bootSwLifecycle(source: string, existingCaches: string[] = []) {
  const listeners = new Map<string, Listener>();
  const opened: string[] = [];
  const deleted: string[] = [];

  const self = {
    location: { hostname: "app.keyflow.example", origin: "https://app.keyflow.example" },
    addEventListener: (name: string, fn: Listener) => listeners.set(name, fn),
    registration: { unregister: vi.fn(), sync: { register: vi.fn() } },
    clients: { claim: vi.fn(), matchAll: vi.fn() },
    skipWaiting: vi.fn(),
  };

  const caches = {
    open: vi.fn(async (name: string) => {
      opened.push(name);
      return { addAll: vi.fn().mockResolvedValue(undefined), match: vi.fn(), put: vi.fn() };
    }),
    keys: vi.fn().mockResolvedValue(existingCaches),
    delete: vi.fn(async (name: string) => {
      deleted.push(name);
      return true;
    }),
    match: vi.fn(),
  };

  new Function("self", "caches", "fetch", "indexedDB", "console", source)(
    self,
    caches,
    vi.fn(),
    { open: vi.fn() },
    { error: vi.fn(), log: vi.fn() },
  );

  const trigger = async (type: "install" | "activate") => {
    const fn = listeners.get(type);
    if (!fn) throw new Error(`missing ${type} listener`);
    let pending: Promise<unknown> | undefined;
    fn({ waitUntil: (p) => { pending = p; } });
    if (pending) await pending;
  };

  return { opened, deleted, trigger };
}

describe("FU-L-024: service-worker cache names stamped from build commit", () => {
  it("public/sw.js derives cache names from SW_BUILD_ID rather than static hardcoded strings", () => {
    const swSource = readFileSync(SW_PATH, "utf8");
    expect(swSource).toContain("const SW_BUILD_ID = '__KF_SW_BUILD_ID__';");
    expect(swSource).not.toContain("'kf-shell-v3'");
    expect(swSource).not.toContain("'kf-static-v3'");
    expect(swSource).not.toContain("'kf-api-v4'");
  });

  it("stamp-sw-cache.mjs stamps a 40-char git SHA to 12 chars and purges older caches on activate", async () => {
    const mod = (await import(STAMP_SCRIPT_PATH)) as {
      stampSwSource: (src: string, commit: string) => string;
      normalizeSwBuildId: (commit: string | undefined) => string;
    };
    const swSource = readFileSync(SW_PATH, "utf8");
    const stamped = mod.stampSwSource(swSource, "a1b2c3d4e5f60123456789abcdef0123456789ab");
    expect(stamped).toContain("const SW_BUILD_ID = 'a1b2c3d4e5f6';");
    expect(mod.normalizeSwBuildId("unknown")).toBe("dev");
    expect(mod.normalizeSwBuildId("")).toBe("dev");

    const sw = bootSwLifecycle(stamped, [
      "kf-shell-v3",
      "kf-api-v4",
      "kf-shell-v4-000000000000",
      "kf-shell-v4-a1b2c3d4e5f6",
      "kf-static-v4-a1b2c3d4e5f6",
      "kf-api-v4-a1b2c3d4e5f6",
    ]);
    await sw.trigger("install");
    expect(sw.opened).toContain("kf-shell-v4-a1b2c3d4e5f6");

    await sw.trigger("activate");
    expect(sw.deleted.sort()).toEqual([
      "kf-api-v4",
      "kf-shell-v3",
      "kf-shell-v4-000000000000",
    ]);
  });

  it("stamp-sw-cache.mjs fails closed if SW_BUILD_ID marker is missing", async () => {
    const mod = (await import(STAMP_SCRIPT_PATH)) as {
      stampSwSource: (src: string, commit: string) => string;
    };
    expect(() => mod.stampSwSource("const x = 1;", "deadbeef1234")).toThrow(/SW_BUILD_ID/);
  });

  it("Dockerfile web stage stamps apps/web/public/sw.js with GIT_COMMIT", () => {
    const dockerfile = readFileSync(DOCKERFILE_PATH, "utf8");
    expect(dockerfile).toMatch(/scripts\/stamp-sw-cache\.mjs.*apps\/web\/public\/sw\.js.*GIT_COMMIT/);
  });
});
