import { describe, expect, it } from "vitest";
import { selectOptimalMeshTier, type KeyMeshStatus } from "../key-mesh-orchestrator";

const BASE_STATUS: KeyMeshStatus = {
  timestamp: "2026-12-24T11:00:00.000Z",
  host: {
    hostname: "XPS-13",
    platform: "win32",
    arch: "x64",
    cpuCores: 8,
    totalRamGB: 31.6,
    freeRamGB: 14.2,
    ramUsedPct: 55,
    thermalHealthy: true,
  },
  localRuntimes: [
    {
      id: "ollama",
      label: "Ollama Local",
      endpoint: "http://127.0.0.1:11434",
      online: true,
      models: ["qwen2.5-coder:7b", "gemma3:12b"],
      latencyMs: 14,
    },
  ],
  cloudProvidersReady: {
    openai: true,
    anthropic: false,
    gemini: true,
  },
  selfCapacity: {
    wardrobeSlots: 6,
    wardrobeVariants: 42,
    uiNavigationModes: 4,
    constellationRoutes: 28,
  },
  recommendedDefaultTier: "tier-1-local-ai",
};

describe("KEY-MESH 4-Tier Self-Reading Model Router", () => {
  it("routes simple direct Wardrobe commands to Tier 0 Deterministic (0ms, $0) in auto mode", () => {
    const decision = selectOptimalMeshTier(
      "Switch to sentient brain-key with fullerene crystal dome",
      "auto",
      BASE_STATUS,
    );
    expect(decision.tier).toBe("tier-0-deterministic");
    expect(decision.estimatedCostUsd).toBe(0);
  });

  it("routes open-ended creative directives to free local Ollama on XPS 13 when healthy", () => {
    const decision = selectOptimalMeshTier(
      "Invent a calm Caribbean luxury nighttime vibe for KEY and reshape the UI to match",
      "auto",
      BASE_STATUS,
      "gemma3:12b",
    );
    expect(decision.tier).toBe("tier-1-local-ai");
    expect(decision.model).toBe("gemma3:12b");
    expect(decision.estimatedCostUsd).toBe(0);
  });

  it("automatically sheds local AI to Tier 0 when host RAM exceeds 88% (memory protection)", () => {
    const hotStatus: KeyMeshStatus = {
      ...BASE_STATUS,
      host: { ...BASE_STATUS.host, ramUsedPct: 92, thermalHealthy: false },
    };
    const decision = selectOptimalMeshTier(
      "Invent a brand new futuristic luxury mood for KEY",
      "auto",
      hotStatus,
    );
    expect(decision.tier).toBe("tier-0-deterministic");
    expect(decision.reason).toMatch(/RAM high|shed/i);
  });

  it("fails over cleanly from pinned Local AI to Tier 0 when Ollama is offline", () => {
    const offlineStatus: KeyMeshStatus = {
      ...BASE_STATUS,
      localRuntimes: [{ ...BASE_STATUS.localRuntimes[0], online: false, models: [] }],
    };
    const decision = selectOptimalMeshTier(
      "Invent a sovereign golden aesthetic",
      "tier-1-local-ai",
      offlineStatus,
    );
    expect(decision.tier).toBe("tier-0-deterministic");
    expect(decision.reason).toMatch(/offline/i);
  });
});
