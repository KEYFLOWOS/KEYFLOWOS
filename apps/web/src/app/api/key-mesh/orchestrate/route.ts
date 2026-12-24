import { NextResponse } from "next/server";
import {
  DEFAULT_KEY_AVATAR_CONFIG,
  mergeKeyAvatarConfig,
  type KeyAvatarConfig,
} from "@/lib/key-avatar/key-avatar-config";
import {
  WARDROBE_SLOTS_REGISTRY,
  normalizeKeyAvatarWardrobe,
  type KeyAvatarWardrobeConfig,
} from "@/lib/key-avatar/key-avatar-wardrobe";
import {
  compileKeySelfEmbodimentDirective,
  validateMetaphysicalEmbodiment,
  type MetaphysicalEmbodimentPlan,
} from "@/lib/key-avatar/key-self-embodiment";
import {
  DEFAULT_UI_PREFERENCES,
  normalizeUiPreferences,
  type UiPresentationPreferences,
} from "@/lib/ui-preferences/ui-presentation-store";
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
  currentAvatar?: Partial<KeyAvatarConfig>;
  currentUi?: Partial<UiPresentationPreferences>;
}

async function runLocalOllamaDesign(
  endpoint: string,
  model: string,
  directive: string,
  currentAvatar: KeyAvatarConfig,
  currentUi: UiPresentationPreferences,
): Promise<MetaphysicalEmbodimentPlan | null> {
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

  const systemPrompt = [
    "You are KEY, the Sovereign AI of KEYFLOWOS. You design your own 3D metaphysical avatar (6-slot Wardrobe) and OS UI.",
    "Return ONLY valid JSON with keys: rationale (string[]), wardrobe (partial 6-slot object with core/lattice/field/dome/orbitals/atmosphere where each slot has {enabled, variant, scale, opacity}), palette ({primary, secondary, core} hex colors), ui ({navigationMode, surfaceAtmosphere, cornerRadius, accentPrimary, accentSecondary}).",
    `Allowed values: ${JSON.stringify(schemaSummary)}`,
  ].join("\n");

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);
    const res = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        stream: false,
        format: "json",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: directive },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = (await res.json()) as { message?: { content?: string } };
    const rawJson = data?.message?.content;
    if (!rawJson) return null;

    const parsed = JSON.parse(rawJson) as {
      rationale?: string[];
      wardrobe?: Partial<KeyAvatarWardrobeConfig>;
      palette?: Partial<KeyAvatarConfig["palette"]>;
      ui?: Partial<UiPresentationPreferences>;
    };

    const nextWardrobe = normalizeKeyAvatarWardrobe(
      {
        ...normalizeKeyAvatarWardrobe(currentAvatar.wardrobe, currentAvatar.renderStyle),
        ...(parsed.wardrobe ?? {}),
      },
      currentAvatar.renderStyle,
    );

    const nextAvatar = mergeKeyAvatarConfig({
      ...currentAvatar,
      presetId: "key-local-ai-design",
      palette: { ...currentAvatar.palette, ...(parsed.palette ?? {}) },
      wardrobe: nextWardrobe,
    });
    const nextUi = normalizeUiPreferences({ ...currentUi, ...(parsed.ui ?? {}) });
    const constitutional = validateMetaphysicalEmbodiment(nextAvatar, nextUi);
    if (!constitutional.valid) return null;

    const rationale =
      Array.isArray(parsed.rationale) && parsed.rationale.length > 0
        ? parsed.rationale.slice(0, 6).map(String)
        : [`Local ${model} composed a constitutionally validated 6-slot Wardrobe & UI design.`];

    return {
      id: `mesh-plan-${Date.now().toString(36)}`,
      directive,
      actor: "key",
      createdAt: new Date().toISOString(),
      summary: rationale[0],
      rationale,
      avatarPatch: { wardrobe: nextWardrobe, palette: nextAvatar.palette },
      uiPatch: parsed.ui ?? {},
      nextAvatar,
      nextUi,
      constitutional,
    };
  } catch {
    return null;
  }
}

async function runLocalOpenAiCompatDesign(
  endpoint: string,
  model: string,
  directive: string,
  currentAvatar: KeyAvatarConfig,
  currentUi: UiPresentationPreferences,
): Promise<MetaphysicalEmbodimentPlan | null> {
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

  const systemPrompt = [
    "You are KEY, the Sovereign AI of KEYFLOWOS. Return ONLY a single valid JSON object (no markdown fences) with keys: rationale (string[]), wardrobe (partial 6-slot object), palette ({primary, secondary, core} hex colors), ui ({navigationMode, surfaceAtmosphere, cornerRadius, accentPrimary, accentSecondary}).",
    `Allowed values: ${JSON.stringify(schemaSummary)}`,
  ].join("\n");

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    const res = await fetch(`${endpoint}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 450,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: directive },
        ],
      }),
    });
    clearTimeout(timer);
    if (!res.ok) return null;

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = data?.choices?.[0]?.message?.content?.trim();
    if (!raw) return null;

    // Extract JSON block cleanly even if a reasoning model emits <think>...</think> or fences
    const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as {
      rationale?: string[];
      wardrobe?: Partial<KeyAvatarWardrobeConfig>;
      palette?: Partial<KeyAvatarConfig["palette"]>;
      ui?: Partial<UiPresentationPreferences>;
    };

    const nextWardrobe = normalizeKeyAvatarWardrobe(
      {
        ...normalizeKeyAvatarWardrobe(currentAvatar.wardrobe, currentAvatar.renderStyle),
        ...(parsed.wardrobe ?? {}),
      },
      currentAvatar.renderStyle,
    );
    const nextAvatar = mergeKeyAvatarConfig({
      ...currentAvatar,
      presetId: "key-local-ai-design",
      palette: { ...currentAvatar.palette, ...(parsed.palette ?? {}) },
      wardrobe: nextWardrobe,
    });
    const nextUi = normalizeUiPreferences({ ...currentUi, ...(parsed.ui ?? {}) });
    const constitutional = validateMetaphysicalEmbodiment(nextAvatar, nextUi);
    if (!constitutional.valid) return null;

    const rationale =
      Array.isArray(parsed.rationale) && parsed.rationale.length > 0
        ? parsed.rationale.slice(0, 6).map(String)
        : [`Local ${model.split(/[\\/]/).pop()} composed a constitutionally validated 6-slot Wardrobe & UI design.`];

    return {
      id: `mesh-plan-${Date.now().toString(36)}`,
      directive,
      actor: "key",
      createdAt: new Date().toISOString(),
      summary: rationale[0],
      rationale,
      avatarPatch: { wardrobe: nextWardrobe, palette: nextAvatar.palette },
      uiPatch: parsed.ui ?? {},
      nextAvatar,
      nextUi,
      constitutional,
    };
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  const t0 = Date.now();
  const body = (await req.json().catch(() => ({}))) as OrchestrateBody;
  const directive = typeof body.directive === "string" ? body.directive.trim() : "";
  const routingMode: MeshRoutingMode =
    body.routingMode === "tier-0-deterministic" ||
    body.routingMode === "tier-1-local-ai" ||
    body.routingMode === "tier-2-cloud-fast"
      ? body.routingMode
      : "auto";

  const currentAvatar = mergeKeyAvatarConfig(body.currentAvatar ?? DEFAULT_KEY_AVATAR_CONFIG);
  const currentUi = normalizeUiPreferences(body.currentUi ?? DEFAULT_UI_PREFERENCES);
  const status = await probeKeyMeshStatus();
  const decision = selectOptimalMeshTier(
    directive,
    routingMode,
    status,
    body.preferredLocalModel,
  );

  let plan: MetaphysicalEmbodimentPlan | null = null;
  let fallbackUsed = false;

  if (decision.tier === "tier-1-local-ai") {
    const ollama = status.localRuntimes.find((r) => r.id === "ollama" && r.online && r.models.length > 0);
    const lmstudio = status.localRuntimes.find((r) => r.id === "lmstudio" && r.online && r.models.length > 0);
    if (ollama) {
      plan = await runLocalOllamaDesign(
        ollama.endpoint,
        decision.model,
        directive,
        currentAvatar,
        currentUi,
      );
    } else if (lmstudio) {
      plan = await runLocalOpenAiCompatDesign(
        lmstudio.endpoint,
        decision.model,
        directive,
        currentAvatar,
        currentUi,
      );
    }
    if (!plan) {
      fallbackUsed = true;
    }
  }

  if (!plan) {
    plan = compileKeySelfEmbodimentDirective(directive, currentAvatar, currentUi, "key");
  }

  return NextResponse.json(
    {
      plan,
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
