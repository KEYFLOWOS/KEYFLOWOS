import os from "node:os";
import {
  WARDROBE_SLOT_ORDER,
  WARDROBE_SLOTS_REGISTRY,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import { KEY_CAPACITY_DOMAINS } from "@/lib/navigation/key-capacity-graph";
import type {
  KeyMeshStatus,
  MeshLocalRuntimeStatus,
} from "./key-mesh-orchestrator";

async function probeOllama(): Promise<MeshLocalRuntimeStatus> {
  const endpoint = process.env.KEYFLOW_OLLAMA_URL || "http://127.0.0.1:11434";
  const t0 = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 700);
    const res = await fetch(`${endpoint}/api/tags`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { id: "ollama", label: "Ollama Local", endpoint, online: false, models: [], latencyMs: null };
    }
    const body = (await res.json()) as { models?: Array<{ name?: string }> };
    const models = Array.isArray(body.models)
      ? body.models.map((m) => m.name).filter((n): n is string => typeof n === "string" && n.length > 0)
      : [];
    return {
      id: "ollama",
      label: "Ollama Local",
      endpoint,
      online: true,
      models,
      latencyMs: Date.now() - t0,
    };
  } catch {
    return { id: "ollama", label: "Ollama Local", endpoint, online: false, models: [], latencyMs: null };
  }
}

async function probeLmStudio(): Promise<MeshLocalRuntimeStatus> {
  const endpoint = process.env.KEYFLOW_LMSTUDIO_URL || "http://127.0.0.1:1234";
  const t0 = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 600);
    const res = await fetch(`${endpoint}/v1/models`, {
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { id: "lmstudio", label: "LM Studio Local", endpoint, online: false, models: [], latencyMs: null };
    }
    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = Array.isArray(body.data)
      ? body.data.map((m) => m.id).filter((n): n is string => typeof n === "string" && n.length > 0)
      : [];
    return {
      id: "lmstudio",
      label: "LM Studio Local",
      endpoint,
      online: true,
      models,
      latencyMs: Date.now() - t0,
    };
  } catch {
    return { id: "lmstudio", label: "LM Studio Local", endpoint, online: false, models: [], latencyMs: null };
  }
}

/**
 * Live server-side hardware + local AI runtime + KEYFLOWOS self-capacity probe.
 * Never leaks secrets — only returns boolean readiness for cloud providers.
 */
export async function probeKeyMeshStatus(): Promise<KeyMeshStatus> {
  const totalRamGB = Number((os.totalmem() / 1024 ** 3).toFixed(1));
  const freeRamGB = Number((os.freemem() / 1024 ** 3).toFixed(1));
  const ramUsedPct = totalRamGB > 0 ? Math.round(((totalRamGB - freeRamGB) / totalRamGB) * 100) : 0;

  const [ollama, lmstudio] = await Promise.all([probeOllama(), probeLmStudio()]);
  const localRuntimes = [ollama, lmstudio];

  const wardrobeVariants = WARDROBE_SLOT_ORDER.reduce(
    (sum, slotId) => sum + WARDROBE_SLOTS_REGISTRY[slotId].variants.length,
    0,
  );
  const constellationRoutes = KEY_CAPACITY_DOMAINS.reduce(
    (sum, dom) => sum + dom.capacities.length,
    KEY_CAPACITY_DOMAINS.length,
  );

  const localOnline = localRuntimes.some((r) => r.online && r.models.length > 0);
  const thermalHealthy = ramUsedPct < 96 && freeRamGB >= 1.2;

  return {
    timestamp: new Date().toISOString(),
    host: {
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      cpuCores: os.cpus().length,
      totalRamGB,
      freeRamGB,
      ramUsedPct,
      thermalHealthy,
    },
    localRuntimes,
    cloudProvidersReady: {
      openai: Boolean(process.env.AI_INTEGRATIONS_OPENAI_API_KEY || process.env.OPENAI_API_KEY),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY),
    },
    selfCapacity: {
      wardrobeSlots: WARDROBE_SLOT_ORDER.length,
      wardrobeVariants,
      uiNavigationModes: 4,
      constellationRoutes,
    },
    recommendedDefaultTier: localOnline && thermalHealthy ? "tier-1-local-ai" : "tier-0-deterministic",
  };
}
