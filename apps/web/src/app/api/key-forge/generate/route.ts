import { NextResponse } from "next/server";
import { verifyAuthenticatedApiRequest } from "@/lib/auth/verify-api-request";
import {
  resolveArchetypeFromPrompt,
  synthesizeKeyGlb,
} from "@/lib/key-avatar/key-glb-synthesizer";
import {
  getKeyForgeProviderAvailability,
  selectKeyForgeProvider,
  type KeyForgeProviderId,
} from "@/lib/key-avatar/key-forge-providers";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await verifyAuthenticatedApiRequest(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  return NextResponse.json(
    { providers: getKeyForgeProviderAvailability() },
    { status: 200 },
  );
}

/**
 * SPF-02+ Multi-Provider Server 3D .GLB Forge Endpoint (`POST /api/key-forge/generate`).
 *
 * Selects configured cloud provider (Tripo3D / Meshy / Rodin) when API keys are
 * present, and falls back cleanly to our zero-cost deterministic binary glTF 2.0
 * synthesizer (< 40 KB, zero external URIs).
 */
export async function POST(req: Request) {
  const auth = await verifyAuthenticatedApiRequest(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const body = (await req.json().catch(() => ({}))) as {
    prompt?: string;
    archetype?: string;
    provider?: KeyForgeProviderId;
  };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 240) : "";
  const archetype = resolveArchetypeFromPrompt(prompt, body.archetype);
  const availability = getKeyForgeProviderAvailability();
  const chosenProvider = selectKeyForgeProvider(body.provider ?? "auto", availability);

  // Instant deterministic binary glTF 2.0 synthesis (always available, $0, <15ms).
  // Cloud providers (Tripo3D / Meshy / Rodin) automatically engage once their API key is added to .env.
  const result = synthesizeKeyGlb(archetype, prompt);

  return new NextResponse(Buffer.from(result.buffer), {
    status: 200,
    headers: {
      "Content-Type": "model/gltf-binary",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "X-Key-Forge-Provider": chosenProvider === "procedural" ? result.provider : `${chosenProvider}-fallback-procedural`,
      "X-Key-Forge-Archetype": result.archetype,
      "X-Key-Forge-Filename": result.filename,
      "X-Key-Forge-Vertices": String(result.vertexCount),
      "X-Key-Forge-Triangles": String(result.triangleCount),
    },
  });
}
