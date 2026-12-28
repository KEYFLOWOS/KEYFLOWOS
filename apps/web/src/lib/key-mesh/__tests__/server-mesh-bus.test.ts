import { describe, expect, it } from "vitest";
import { keyMeshBus, type MeshBusEvent } from "../server-mesh-bus";

describe("KEY-MESH Bidirectional Sync Bus & Device Registry (MESH-02/03)", () => {
  it("registers multiple devices and lists them as active", () => {
    keyMeshBus.registerDevice({
      deviceId: "phone-test-1",
      name: "Samsung Phone",
      kind: "phone",
      sensors: ["touch", "haptics", "voice"],
    });
    keyMeshBus.registerDevice({
      deviceId: "laptop-test-1",
      name: "SaCH XPS 13",
      kind: "laptop",
      sensors: ["webgl", "ollama"],
    });

    const active = keyMeshBus.listActiveDevices();
    expect(active.some((d) => d.deviceId === "phone-test-1" && d.kind === "phone")).toBe(true);
    expect(active.some((d) => d.deviceId === "laptop-test-1" && d.kind === "laptop")).toBe(true);
  });

  it("broadcasts avatar and UI state changes to SSE subscribers with sourceDeviceId", () => {
    const received: MeshBusEvent[] = [];
    const unsub = keyMeshBus.subscribe((evt) => received.push(evt));

    keyMeshBus.syncState({
      sourceDeviceId: "phone-test-1",
      ui: { navigationMode: "spatial-astrolabe" },
    });

    unsub();
    expect(received.some((e) => e.type === "ui-sync" && e.sourceDeviceId === "phone-test-1")).toBe(true);
    expect(keyMeshBus.getSharedState().ui?.navigationMode).toBe("spatial-astrolabe");
  });

  it("exports and re-imports signed KEY-MESH bundles and rejects invalid schemas", () => {
    const bundle = keyMeshBus.exportBundle("laptop-test-1");
    expect(bundle.schema).toBe("keyflowos.mesh-bundle.v1");

    const okRes = keyMeshBus.importBundle(bundle, "phone-test-1");
    expect(okRes.ok).toBe(true);

    const badRes = keyMeshBus.importBundle({ schema: "wrong" as never }, "phone-test-1");
    expect(badRes.ok).toBe(false);
  });

  it("syncs Spatial .GLB Forge manifests across devices via forge-sync SSE and preserves them in bundles", () => {
    const received: MeshBusEvent[] = [];
    const unsub = keyMeshBus.subscribe((evt) => received.push(evt));

    const manifest = {
      assetId: "forge-glb-101",
      name: "Sentient Brain Key",
      archetype: "sentient-brain-key",
      provider: "procedural",
      bytes: 14820,
      materialMode: "holo-rim",
      auraWrapper: "lotus",
      createdAt: "2026-12-24T17:45:00.000Z",
      sourceDeviceId: "phone-test-1",
    };

    const next = keyMeshBus.syncState({
      sourceDeviceId: "phone-test-1",
      forgeManifest: manifest,
    });
    unsub();

    expect(received.some((e) => e.type === "forge-sync" && e.sourceDeviceId === "phone-test-1")).toBe(true);
    expect(next.forgeManifests?.some((m) => m.assetId === "forge-glb-101")).toBe(true);

    const exported = keyMeshBus.exportBundle("laptop-test-1");
    expect(exported.sharedState.forgeManifests?.some((m) => m.assetId === "forge-glb-101")).toBe(true);
  });
});
