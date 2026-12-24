/**
 * KEY Sovereign Multi-Device & Multi-Model Orchestration Kernel (`KEY-MESH`)
 *
 * Pure, deterministic self-reading capacity types & 4-tier compute/AI router.
 * Decides dynamically whether any directive runs on:
 *   - Tier 0: Deterministic Native Engine (0ms, $0, LC-D40a)
 *   - Tier 1: Local Device AI (Laptop Ollama / LM Studio, ~1–3s, $0, private)
 *   - Tier 2: Fast Cloud LLM (metered, automatic failover when laptop sleeps/hot)
 *   - Tier 3: Frontier Reasoning & Specialist 3D/Voice Engines
 */

export type MeshTier =
  | "tier-0-deterministic"
  | "tier-1-local-ai"
  | "tier-2-cloud-fast"
  | "tier-3-frontier";

export type MeshRoutingMode =
  | "auto"
  | "tier-0-deterministic"
  | "tier-1-local-ai"
  | "tier-2-cloud-fast";

export interface MeshLocalRuntimeStatus {
  id: "ollama" | "lmstudio";
  label: string;
  endpoint: string;
  online: boolean;
  models: string[];
  latencyMs: number | null;
}

export interface MeshHostTelemetry {
  hostname: string;
  platform: string;
  arch: string;
  cpuCores: number;
  totalRamGB: number;
  freeRamGB: number;
  ramUsedPct: number;
  thermalHealthy: boolean;
}

export interface MeshSelfCapacitySummary {
  wardrobeSlots: number;
  wardrobeVariants: number;
  uiNavigationModes: number;
  constellationRoutes: number;
}

export interface KeyMeshStatus {
  timestamp: string;
  host: MeshHostTelemetry;
  localRuntimes: MeshLocalRuntimeStatus[];
  cloudProvidersReady: {
    openai: boolean;
    anthropic: boolean;
    gemini: boolean;
  };
  selfCapacity: MeshSelfCapacitySummary;
  recommendedDefaultTier: MeshTier;
}

export interface MeshRoutingDecision {
  tier: MeshTier;
  engine: string;
  model: string;
  reason: string;
  estimatedCostUsd: number;
}

const CREATIVE_OR_OPEN_ENDED_RE =
  /\b(invent|create|imagine|suggest|recommend|brainstorm|propose|vibe|mood|feel|style|luxury|caribbean|futuristic|night|day|calm|energetic|explain|why|compare|multiple|variations?|surprise)\b/i;

const SIMPLE_DIRECT_COMMAND_RE =
  /\b(sentient|brain|eye|crystal|fullerene|lotus|penteract|yantra|metatron|astrolabe|sigil|companion|orbitals?|dome|360|precision\s*2d|voice[- ]?first|darker\s*keyhole|negative\s*space|transparent|obsidian|aurora|deep\s*void)\b/i;

/**
 * Dynamically picks the highest-efficiency compute tier given:
 *   - the directive's complexity,
 *   - user's routing mode override,
 *   - live local runtime availability (Ollama / LM Studio),
 *   - and host RAM/thermal headroom (sheds local AI if RAM > 88% used).
 */
export function selectOptimalMeshTier(
  directive: string,
  mode: MeshRoutingMode,
  status: KeyMeshStatus,
  preferredLocalModel?: string | null,
): MeshRoutingDecision {
  const ollama = status.localRuntimes.find((r) => r.id === "ollama" && r.online && r.models.length > 0);
  const lmstudio = status.localRuntimes.find((r) => r.id === "lmstudio" && r.online && r.models.length > 0);
  const localRuntime = ollama ?? lmstudio ?? null;
  const localModel =
    (preferredLocalModel && localRuntime?.models.includes(preferredLocalModel)
      ? preferredLocalModel
      : localRuntime?.models[0]) ?? "none";

  const localHealthy = Boolean(localRuntime) && status.host.thermalHealthy && status.host.ramUsedPct < 88;
  const hasCloud =
    status.cloudProvidersReady.gemini ||
    status.cloudProvidersReady.openai ||
    status.cloudProvidersReady.anthropic;

  // Explicit Tier 0 pin
  if (mode === "tier-0-deterministic") {
    return {
      tier: "tier-0-deterministic",
      engine: "KEY Deterministic Embodiment Compiler (LC-D40a)",
      model: "deterministic-v2",
      reason: "Pinned to Tier 0 Deterministic (0ms, $0).",
      estimatedCostUsd: 0,
    };
  }

  // Explicit Local AI pin
  if (mode === "tier-1-local-ai") {
    if (localHealthy && localRuntime) {
      return {
        tier: "tier-1-local-ai",
        engine: localRuntime.label,
        model: localModel,
        reason: `Pinned to local ${localRuntime.label} (${localModel}) on ${status.host.hostname}.`,
        estimatedCostUsd: 0,
      };
    }
    return {
      tier: "tier-0-deterministic",
      engine: "KEY Deterministic Embodiment Compiler (Failover)",
      model: "deterministic-v2",
      reason: !localRuntime
        ? "Local AI runtime (Ollama/LM Studio) offline — failed over cleanly to Tier 0 Deterministic."
        : `Host RAM high (${status.host.ramUsedPct}%) — thermal/memory shedding to Tier 0 Deterministic.`,
      estimatedCostUsd: 0,
    };
  }

  // Explicit Cloud Fast pin
  if (mode === "tier-2-cloud-fast") {
    if (hasCloud) {
      return {
        tier: "tier-2-cloud-fast",
        engine: "KEYFLOWOS Cloud ModelGateway",
        model: status.cloudProvidersReady.gemini ? "gemini-flash" : "cloud-fast",
        reason: "Pinned to Tier 2 Cloud Fast.",
        estimatedCostUsd: 0.001,
      };
    }
    return {
      tier: "tier-0-deterministic",
      engine: "KEY Deterministic Embodiment Compiler (Failover)",
      model: "deterministic-v2",
      reason: "No cloud provider key configured in this environment — using Tier 0 Deterministic.",
      estimatedCostUsd: 0,
    };
  }

  // AUTO MODE: Deterministic-First (LC-D40a), escalate creative/open-ended prompts to Local AI ($0)
  const text = directive.trim();
  const isCreative = CREATIVE_OR_OPEN_ENDED_RE.test(text);
  const isSimpleDirect = SIMPLE_DIRECT_COMMAND_RE.test(text) && !isCreative && text.length < 180;

  if (isSimpleDirect || !text) {
    return {
      tier: "tier-0-deterministic",
      engine: "KEY Deterministic Embodiment Compiler (LC-D40a)",
      model: "deterministic-v2",
      reason: "Direct known Wardrobe/UI command — resolved deterministically in <5ms ($0).",
      estimatedCostUsd: 0,
    };
  }

  if (localHealthy && localRuntime) {
    return {
      tier: "tier-1-local-ai",
      engine: localRuntime.label,
      model: localModel,
      reason: `Open-ended creative directive routed to free local ${localRuntime.label} (${localModel}) on ${status.host.hostname}.`,
      estimatedCostUsd: 0,
    };
  }

  return {
    tier: "tier-0-deterministic",
    engine: "KEY Deterministic Embodiment Compiler",
    model: "deterministic-v2",
    reason: localRuntime
      ? `Host RAM high (${status.host.ramUsedPct}%) — shed local AI to Tier 0 Deterministic.`
      : "No local Ollama/LM Studio model running — resolved cleanly via Tier 0 Deterministic ($0).",
    estimatedCostUsd: 0,
  };
}
