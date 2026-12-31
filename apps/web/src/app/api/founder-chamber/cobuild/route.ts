import { NextResponse } from "next/server";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { inspectRepoFile } from "@/lib/founder-chamber/codebase-scanner";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";
import {
  buildRefinementHandoffPrompt,
  parseLiveCssTweak,
  type CoBuildObservation,
  type FlowRefinementPacket,
  type FlowStepStatus,
  type RefinementBrain,
} from "@/lib/founder-cobuild/user-flow-registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveCoBuildDir(): string {
  return process.env.KEYFLOW_JOURNAL_DIR || path.join(process.cwd(), ".keyflow-logs");
}

function queueFilePath(): string {
  return path.join(resolveCoBuildDir(), "founder-cobuild-queue.ndjson");
}

function stateFilePath(): string {
  return path.join(resolveCoBuildDir(), "founder-cobuild-state.json");
}

interface PersistedCoBuildState {
  tasteRules: string[];
  flowStatuses: Record<string, FlowStepStatus>;
}

const DEFAULT_TASTE_RULES = [
  "Obsidian Void (#000000) × Sovereign Aurora (Solar Amber + Teal) aesthetic",
  "Brand wordmark strictly ALL CAPS: KEYFLOWOS",
  "Zero dev-mode banners, zero quick-prompt clutter above KEY dock",
  "Mobile-first 0px horizontal overflow across phone, landscape, tablet & desktop",
];

async function loadCoBuildState(): Promise<PersistedCoBuildState> {
  try {
    const raw = await readFile(stateFilePath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedCoBuildState>;
    return {
      tasteRules:
        Array.isArray(parsed.tasteRules) && parsed.tasteRules.length > 0
          ? parsed.tasteRules.slice(0, 40)
          : [...DEFAULT_TASTE_RULES],
      flowStatuses:
        parsed.flowStatuses && typeof parsed.flowStatuses === "object"
          ? (parsed.flowStatuses as Record<string, FlowStepStatus>)
          : {},
    };
  } catch {
    return { tasteRules: [...DEFAULT_TASTE_RULES], flowStatuses: {} };
  }
}

async function saveCoBuildState(state: PersistedCoBuildState): Promise<void> {
  const dir = resolveCoBuildDir();
  await mkdir(dir, { recursive: true });
  await writeFile(stateFilePath(), JSON.stringify(state, null, 2), "utf8");
}

async function readRecentPackets(limit = 30): Promise<FlowRefinementPacket[]> {
  try {
    const raw = await readFile(queueFilePath(), "utf8");
    const lines = raw.split("\n").filter((l) => l.trim().length > 0);
    const out: FlowRefinementPacket[] = [];
    for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
      try {
        out.push(JSON.parse(lines[i]) as FlowRefinementPacket);
      } catch {
        // Ignore malformed NDJSON row
      }
    }
    return out;
  } catch {
    return [];
  }
}

function pickOllamaModel(models: string[], brain: RefinementBrain): string {
  if (brain === "llama-local") {
    const llama = models.find((m) => /llama/i.test(m));
    if (llama) return llama;
  }
  const coder = models.find((m) => /qwen.*coder/i.test(m));
  if (coder) return coder;
  const qwen3b = models.find((m) => /qwen2\.5:3b/i.test(m));
  if (qwen3b) return qwen3b;
  return models[0] || process.env.OLLAMA_VOID_MODEL || process.env.OLLAMA_MODEL || "qwen2.5:3b";
}

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Founder Co-Builder access denied." }, { status: 403 });
  }

  const [mesh, state, packets] = await Promise.all([
    probeKeyMeshStatus().catch(() => null),
    loadCoBuildState(),
    readRecentPackets(25),
  ]);

  const ollama = mesh?.localRuntimes.find((r) => r.id === "ollama");
  const availableModels = ollama?.models ?? [];

  return NextResponse.json({
    ok: true,
    via: auth.via,
    brains: {
      ollamaOnline: Boolean(ollama?.online),
      ollamaModels: availableModels,
      hasQwen: availableModels.some((m) => /qwen/i.test(m)),
      hasLlama: availableModels.some((m) => /llama/i.test(m)),
      cloudGatewaysConfigured: {
        openai: Boolean(process.env.OPENAI_API_KEY || process.env.AI_INTEGRATIONS_OPENAI_API_KEY),
        anthropic: Boolean(process.env.ANTHROPIC_API_KEY),
      },
    },
    tasteRules: state.tasteRules,
    flowStatuses: state.flowStatuses,
    packets,
  });
}

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Founder Co-Builder access denied." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "observe_and_refine" | "add_taste" | "remove_taste" | "set_flow_status";
    prompt?: string;
    brain?: RefinementBrain;
    observation?: CoBuildObservation;
    flowId?: string | null;
    stepId?: string | null;
    flowLabel?: string;
    stepLabel?: string;
    tasteRule?: string;
    status?: FlowStepStatus;
  };

  const state = await loadCoBuildState();

  if (body.action === "add_taste" && typeof body.tasteRule === "string" && body.tasteRule.trim()) {
    const rule = body.tasteRule.trim().slice(0, 200);
    if (!state.tasteRules.includes(rule)) {
      state.tasteRules = [rule, ...state.tasteRules].slice(0, 40);
      await saveCoBuildState(state);
    }
    return NextResponse.json({ ok: true, tasteRules: state.tasteRules });
  }

  if (body.action === "remove_taste" && typeof body.tasteRule === "string") {
    state.tasteRules = state.tasteRules.filter((r) => r !== body.tasteRule);
    await saveCoBuildState(state);
    return NextResponse.json({ ok: true, tasteRules: state.tasteRules });
  }

  if (body.action === "set_flow_status" && typeof body.stepId === "string" && body.status) {
    state.flowStatuses[body.stepId] = body.status;
    await saveCoBuildState(state);
    return NextResponse.json({ ok: true, flowStatuses: state.flowStatuses });
  }

  // Default: observe_and_refine
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  const brain: RefinementBrain = body.brain ?? "qwen-local";
  const observation: CoBuildObservation = body.observation ?? {
    pathname: "/",
    sourceFile: "apps/web/src/app/page.tsx",
    viewportWidth: 1440,
    viewportHeight: 900,
    horizontalOverflowPx: 0,
    consoleErrors: [],
  };
  if (!prompt) {
    return NextResponse.json({ ok: false, error: "prompt is required." }, { status: 400 });
  }

  const handoffMarkdown = buildRefinementHandoffPrompt({
    prompt,
    brain,
    observation,
    flowLabel: body.flowLabel,
    stepLabel: body.stepLabel,
    tasteRules: state.tasteRules,
  });

  // 1. Instant <50ms Live CSS Tweak path
  const liveCss = parseLiveCssTweak(prompt);
  let aiResponse = liveCss?.summary ?? "";
  let modelUsed = liveCss ? "live-css-engine ($0)" : "orchestration-packet ($0)";
  const cssPatch = liveCss?.cssVars;

  // 2. Local Qwen / Llama ($0.00) live architectural & UI refinement advisor
  if ((brain === "qwen-local" || brain === "llama-local") && !liveCss) {
    const inspected = inspectRepoFile(observation.sourceFile, 1, 140);
    const snippet = inspected.ok ? inspected.report.snippet.content.slice(0, 2800) : "(file not yet mapped on disk)";
    const mesh = await probeKeyMeshStatus().catch(() => null);
    const ollama = mesh?.localRuntimes.find((r) => r.id === "ollama" && r.online && r.models.length > 0);
    if (ollama) {
      const model = pickOllamaModel(ollama.models, brain);
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 20_000);
        const res = await fetch(`${ollama.endpoint}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              {
                role: "system",
                content:
                  "You are KEY, the Founder's Omnipresent UI & Code Co-Builder for KEYFLOWOS. Give a crisp, surgical 3-5 bullet refinement plan citing exact JSX/Tailwind/CSS changes for the observed page. Keep under 120 words.",
              },
              {
                role: "user",
                content: `${handoffMarkdown}\n\nSource Preview (${observation.sourceFile}):\n${snippet}`,
              },
            ],
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as { message?: { content?: string } };
          if (data?.message?.content) {
            aiResponse = data.message.content.trim();
            modelUsed = `${model} (local · $0)`;
          }
        }
      } catch {
        // Fall through to deterministic handoff response
      }
    }
  }

  if (!aiResponse) {
    aiResponse =
      brain === "antigravity" || brain === "claude-gpt"
        ? `Compiled file-pinned ${brain.toUpperCase()} refinement packet for ${observation.sourceFile} (${observation.viewportWidth}×${observation.viewportHeight}) and queued it cleanly. Copy the packet or ask Antigravity to execute all queued refinements!`
        : `Captured refinement for ${observation.sourceFile} (${observation.viewportWidth}×${observation.viewportHeight}). Queued in your Founder Co-Build ledger for instant execution.`;
  }

  const packet: FlowRefinementPacket = {
    id: `cobuild-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    brain,
    prompt,
    flowId: body.flowId ?? null,
    stepId: body.stepId ?? null,
    observation,
    aiResponse,
    modelUsed,
    costUsd: 0,
    cssPatch,
    handoffMarkdown,
  };

  try {
    await mkdir(resolveCoBuildDir(), { recursive: true });
    await appendFile(queueFilePath(), `${JSON.stringify(packet)}\n`, "utf8");
  } catch {
    // Non-fatal if disk is read-only
  }

  return NextResponse.json({ ok: true, packet, resetCss: Boolean(liveCss?.reset) });
}
