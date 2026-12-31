import { describe, it, expect, vi, afterEach } from "vitest";
import {
  __resetReducedMotionCacheForTests,
  disposeThreeMaterial,
  prefersReducedMotionCached,
} from "../three-gpu-hygiene";
import { getKeyMeshBus, resolveKeyMeshNamespace } from "../../key-mesh/server-mesh-bus";

describe("Wave 4: Three.js GPU hygiene & KEY-MESH tenant namespace isolation", () => {
  afterEach(() => {
    __resetReducedMotionCacheForTests();
    vi.unstubAllGlobals();
  });

  it("caches window.matchMedia once across 120 60Hz calls and updates reactively on change events", () => {
    const listeners: Array<(ev: { matches: boolean }) => void> = [];
    const mql = {
      matches: false,
      addEventListener: vi.fn((_type: string, fn: (ev: { matches: boolean }) => void) => {
        listeners.push(fn);
      }),
      removeEventListener: vi.fn(),
    };
    const matchMedia = vi.fn(() => mql);
    vi.stubGlobal("window", { matchMedia });

    for (let i = 0; i < 120; i++) {
      expect(prefersReducedMotionCached()).toBe(false);
    }
    // Must query CSSOM exactly ONCE, never 120 times across 2 seconds of 60Hz useFrame!
    expect(matchMedia).toHaveBeenCalledTimes(1);

    for (const fn of listeners) fn({ matches: true });
    expect(prefersReducedMotionCached()).toBe(true);
    expect(matchMedia).toHaveBeenCalledTimes(1);
  });

  it("disposes single and array Three.js materials safely without throwing on null", () => {
    const m1 = { dispose: vi.fn() };
    const m2 = { dispose: vi.fn() };
    disposeThreeMaterial(m1);
    disposeThreeMaterial([m1, m2]);
    disposeThreeMaterial(null);
    expect(m1.dispose).toHaveBeenCalledTimes(2);
    expect(m2.dispose).toHaveBeenCalledTimes(1);
  });

  it("isolates KEY-MESH devices, shared state, and SSE subscribers by tenant namespace", () => {
    const busA = getKeyMeshBus("tenant_alpha_test");
    const busB = getKeyMeshBus("tenant_beta_test");
    const betaEvents: unknown[] = [];
    const unsubB = busB.subscribe((evt) => betaEvents.push(evt));

    busA.registerDevice({ deviceId: "dev-alpha-1", name: "Alpha Phone", kind: "phone" });
    busA.syncState({ sourceDeviceId: "dev-alpha-1", ui: { navigationMode: "precision-2d" } });
    unsubB();

    expect(busA.listActiveDevices().some((d) => d.deviceId === "dev-alpha-1")).toBe(true);
    expect(busB.listActiveDevices().some((d) => d.deviceId === "dev-alpha-1")).toBe(false);
    expect(betaEvents).toHaveLength(0);

    const req = new Request("http://localhost/api/key-mesh/sync", {
      headers: { "x-business-id": "biz_123" },
    });
    expect(resolveKeyMeshNamespace(req, "founder-cookie")).toBe("founder-cookie__biz_123");
  });
});
