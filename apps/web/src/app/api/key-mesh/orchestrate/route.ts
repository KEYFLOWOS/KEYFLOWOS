import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { isKeyEgressDisabled } from "@/lib/auth/verify-api-request";
import {
  WARDROBE_SLOTS_REGISTRY,
  normalizeKeyAvatarWardrobe,
  type KeyAvatarWardrobeConfig,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import {
  selectOptimalMeshTier,
  type MeshRoutingMode,
} from "@/lib/key-mesh/key-mesh-orchestrator";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";

export const dynamic = "force-dynamic";

interface OrchestrateBody {
  directive?: string;
  routingMode?: MeshRoutingMode;
  preferredLocalModel?: string | null;
  currentRenderStyle?: string;
  currentWardrobe?: Partial<KeyAvatarWardrobeConfig>;
}

interface LocalAiDesignPatch {
  rationale: string[];
  wardrobe: KeyAvatarWardrobeConfig;
  palette?: { primary?: string; secondary?: string; core?: string };
  ui?: {
    navigationMode?: string;
    surfaceAtmosphere?: string;
    cornerRadius?: string;
    accentPrimary?: string;
    accentSecondary?: string;
  };
}

function buildSchemaPrompt(): string {
  const schemaSummary = {
    coreVariants: WARDROBE_SLOTS_REGISTRY.core.variants.map((v) => v.id),
    latticeVariants: WARDROBE_SLOTS_REGISTRY.lattice.variants.map((v) => v.id),
    fieldVariants: WARDROBE_SLOTS_REGISTRY.field.variants.map((v) => v.id),
    domeVariants: WARDROBE_SLOTS_REGISTRY.dome.variants.map((v) => v.id),
    orbitalsVariants: WARDROBE_SLOTS_REGISTRY.orbitals.variants.map((v) => v.id),
    atmosphereVariants: WARDROBE_SLOTS_REGISTRY.atmosphere.variants.map((v) => v.id),
    uiNavigationModes: ["spatial-360", "spatial-astrolabe", "precision-2d", "voice-first"],
    uiAtmospheres: ["deep-void", "obsidian-glass", "celestial-aurora", "warm-sovereign"],
    uiCornerRadius: ["sharp", "sculpted", "organic"],
  };
  return [
    "You are KEY, the Sovereign AI of KEYFLOWOS. You design your own 3D metaphysical avatar (6-slot Wardrobe) and OS UI.",
    "Return ONLY one valid JSON object (no markdown fences) with keys: rationale (string[]), wardrobe (partial 6-slot object with core/lattice/field/dome/orbitals/atmosphere where each slot has {enabled, variant, scale, opacity}), palette ({primary, secondary, core} hex colors), ui ({navigationMode, surfaceAtmosphere, cornerRadius, accentPrimary, accentSecondary}).",
    `Allowed values: ${JSON.stringify(schemaSummary)}`,
  ].join("\n");
}

function extractPatchFromRawJson(
  raw: string,
  modelLabel: string,
  baseWardrobe: KeyAvatarWardrobeConfig,
  renderStyle: string,
): LocalAiDesignPatch | null {
  try {
    const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as {
      rationale?: unknown;
      wardrobe?: Partial<KeyAvatarWardrobeConfig>;
      palette?: { primary?: string; secondary?: string; core?: string };
      ui?: LocalAiDesignPatch["ui"];
    };
    const nextWardrobe = normalizeKeyAvatarWardrobe(
      { ...baseWardrobe, ...(parsed.wardrobe ?? {}) },
      renderStyle,
    );
    const rationale =
      Array.isArray(parsed.rationale) && parsed.rationale.length > 0
        ? parsed.rationale.slice(0, 6).map(String)
        : [`Local ${modelLabel} composed a 6-slot Wardrobe & OS UI design.`];
    return {
      rationale,
      wardrobe: nextWardrobe,
      palette: parsed.palette,
      ui: parsed.ui,
    };
  } catch {
    return null;
  }
}

async function runOllama(
  endpoint: string,
  model: string,
  directive: string,
  baseWardrobe: KeyAvatarWardrobeConfig,
  renderStyle: string,
): Promise<LocalAiDesignPatch | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          { role: "system", content: buildSchemaPrompt() },
          { role: "user", content: directive },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { message?: { content?: string } };
    if (!data?.message?.content) return null;
    return extractPatchFromRawJson(data.message.content, model, baseWardrobe, renderStyle);
  } catch {
    return null;
  }
}

async function runOpenAiCompat(
  endpoint: string,
  model: string,
  directive: string,
  baseWardrobe: KeyAvatarWardrobeConfig,
  renderStyle: string,
): Promise<LocalAiDesignPatch | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const res = await fetch(`${endpoint}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 450,
        messages: [
          { role: "system", content: buildSchemaPrompt() },
          { role: "user", content: directive },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data?.choices?.[0]?.message?.content;
    if (!content) return null;
    return extractPatchFromRawJson(
      content,
      model.split(/[\\/]/).pop() ?? model,
      baseWardrobe,
      renderStyle,
    );
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "KEY-MESH authorization required." }, { status: 403 });
  }
  const disabledSwitch = isKeyEgressDisabled("llm");
  if (disabledSwitch) {
    return NextResponse.json(
      { error: `KEY-MESH orchestration disabled by kill-switch (${disabledSwitch}).` },
      { status: 503 },
    );
  }
  const t0 = Date.now();
  const body = (await req.json().catch(() => ({}))) as OrchestrateBody;
  const directive = typeof body.directive === "string" ? body.directive.trim() : "";
  const routingMode: MeshRoutingMode =
    body.routingMode === "tier-0-deterministic" ||
    body.routingMode === "tier-1-local-ai" ||
    body.routingMode === "tier-2-cloud-fast"
      ? body.routingMode
      : "auto";

  const renderStyle = body.currentRenderStyle || "sentient-brain-key-lotus";
  const baseWardrobe = normalizeKeyAvatarWardrobe(body.currentWardrobe, renderStyle);
  const status = await probeKeyMeshStatus();
  const decision = selectOptimalMeshTier(
    directive,
    routingMode,
    status,
    body.preferredLocalModel,
  );

  let aiPatch: LocalAiDesignPatch | null = null;
  let fallbackUsed = false;

  if (decision.tier === "tier-1-local-ai") {
    const ollama = status.localRuntimes.find((r) => r.id === "ollama" && r.online && r.models.length > 0);
    const lmstudio = status.localRuntimes.find((r) => r.id === "lmstudio" && r.online && r.models.length > 0);
    const useLmStudio =
      lmstudio && (!ollama || (body.preferredLocalModel && lmstudio.models.includes(body.preferredLocalModel)));

    if (useLmStudio && lmstudio) {
      aiPatch = await runOpenAiCompat(
        lmstudio.endpoint,
        decision.model,
        directive,
        baseWardrobe,
        renderStyle,
      );
    } else if (ollama) {
      aiPatch = await runOllama(
        ollama.endpoint,
        decision.model,
        directive,
        baseWardrobe,
        renderStyle,
      );
    }
    if (!aiPatch) {
      fallbackUsed = true;
    }
  }

  return NextResponse.json(
    {
      aiPatch,
      routing: {
        ...decision,
        tier: fallbackUsed ? "tier-0-deterministic" : decision.tier,
        fallbackUsed,
        latencyMs: Date.now() - t0,
      },
      hostStatus: status,
    },
    { status: 200 },
  );
}
