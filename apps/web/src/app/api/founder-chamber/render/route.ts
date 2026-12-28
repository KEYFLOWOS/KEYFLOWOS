import { NextResponse } from "next/server";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";
import {
  RENDER_MODES,
  synthesizeRenderArtifact,
  type RenderAspect,
  type RenderModeId,
  type SovereignRenderArtifact,
  type ThreeDRenderState,
} from "@/lib/founder-studio/render-studio-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function rendersLogPath(): string {
  const dir = process.env.KEYFLOW_JOURNAL_DIR || path.join(process.cwd(), ".keyflow-logs");
  return path.join(dir, "founder-studio-renders.ndjson");
}

async function readRecentRenders(limit = 20): Promise<SovereignRenderArtifact[]> {
  try {
    const raw = await readFile(rendersLogPath(), "utf8");
    const lines = raw.split("\n").filter((l) => l.trim().length > 0);
    const out: SovereignRenderArtifact[] = [];
    for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
      try {
        out.push(JSON.parse(lines[i]) as SovereignRenderArtifact);
      } catch {
        // Ignore malformed row
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Founder Sovereign Studio access denied." }, { status: 403 });
  }

  const [mesh, renders] = await Promise.all([
    probeKeyMeshStatus().catch(() => null),
    readRecentRenders(20),
  ]);
  const ollama = mesh?.localRuntimes.find((r) => r.id === "ollama");

  return NextResponse.json({
    ok: true,
    via: auth.via,
    accessPolicy: RENDER_MODES.map((m) => ({ id: m.id, label: m.label, access: m.defaultAccess })),
    ollamaOnline: Boolean(ollama?.online),
    ollamaModels: ollama?.models ?? [],
    renders,
  });
}

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "Founder Sovereign Studio access denied." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    mode?: RenderModeId;
    prompt?: string;
    aspect?: RenderAspect;
    useLocalAi?: boolean;
    prevThreeD?: ThreeDRenderState;
  };

  const mode: RenderModeId = RENDER_MODES.some((m) => m.id === body.mode) ? (body.mode as RenderModeId) : "website";
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  if (!prompt) {
    return NextResponse.json({ ok: false, error: "Prompt is required." }, { status: 400 });
  }

  let artifact = synthesizeRenderArtifact({
    mode,
    prompt,
    aspect: body.aspect,
    prevThreeD: body.prevThreeD,
  });

  // Optional Tier-1 $0 Local AI enhancement (Qwen-Coder / Qwen / Llama) for Content, UI, Website, Software
  if (body.useLocalAi && (mode === "content" || mode === "ui" || mode === "website" || mode === "software")) {
    const mesh = await probeKeyMeshStatus().catch(() => null);
    const ollama = mesh?.localRuntimes.find((r) => r.id === "ollama" && r.online && r.models.length > 0);
    if (ollama) {
      const model =
        ollama.models.find((m) => /qwen.*coder/i.test(m)) ||
        ollama.models.find((m) => /qwen2\.5:3b/i.test(m)) ||
        ollama.models[0];
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 22_000);
        const sysPrompt =
          mode === "ui" || mode === "website"
            ? "Return ONLY a single complete, self-contained HTML document (<!doctype html>...</html>) with dark Obsidian (#030407) + Solar Amber (#F97316) + Teal (#14B8A6) inline CSS. No markdown fences."
            : mode === "content"
              ? 'Return valid JSON only: {"blocks":[{"channel":"string","headline":"string","body":"string"}]}.'
              : 'Return valid JSON only: {"architecture":"string","modules":["string"],"apiEndpoints":["string"],"nextCommand":"string"}.';

        const res = await fetch(`${ollama.endpoint}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            stream: false,
            ...(mode === "content" || mode === "software" ? { format: "json" } : {}),
            messages: [
              { role: "system", content: sysPrompt },
              { role: "user", content: prompt },
            ],
          }),
        });
        clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as { message?: { content?: string } };
          const raw = data?.message?.content?.trim() ?? "";
          if ((mode === "ui" || mode === "website") && /<html|<body|<!doctype/i.test(raw)) {
            const cleanHtml = raw.replace(/^```html?\s*/i, "").replace(/```\s*$/, "").trim();
            artifact = {
              ...artifact,
              engineLabel: `${model} (Local · $0)`,
              htmlPreview: cleanHtml,
              codeSnippet: cleanHtml,
            };
          } else if (mode === "content" && raw.startsWith("{")) {
            const parsed = JSON.parse(raw) as { blocks?: Array<{ channel: string; headline: string; body: string }> };
            if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0) {
              artifact = { ...artifact, engineLabel: `${model} (Local · $0)`, contentBlocks: parsed.blocks };
            }
          } else if (mode === "software" && raw.startsWith("{")) {
            const parsed = JSON.parse(raw) as SovereignRenderArtifact["softwarePlan"];
            if (parsed?.architecture) {
              artifact = { ...artifact, engineLabel: `${model} (Local · $0)`, softwarePlan: parsed };
            }
          }
        }
      } catch {
        // Keep instant deterministic render safely
      }
    }
  }

  try {
    const file = rendersLogPath();
    await mkdir(path.dirname(file), { recursive: true });
    await appendFile(file, `${JSON.stringify(artifact)}\n`, "utf8");
  } catch {
    // Non-fatal
  }

  return NextResponse.json({ ok: true, artifact });
}
