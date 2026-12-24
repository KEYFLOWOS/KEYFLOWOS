import { NextResponse } from "next/server";
import {
  resolveArchetypeFromPrompt,
  synthesizeKeyGlb,
} from "@/lib/key-avatar/key-glb-synthesizer";

export const dynamic = "force-dynamic";

/**
 * SPF-02 Server-Side 3D .GLB Forge Endpoint (`POST /api/key-forge/generate`).
 *
 * Generates a spec-compliant, mobile-optimized (< 2 MB, zero external URIs)
 * binary glTF 2.0 `.glb` mesh for KEY Spatial Forge.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    prompt?: string;
    archetype?: string;
  };
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 240) : "";
  const archetype = resolveArchetypeFromPrompt(prompt, body.archetype);
  const result = synthesizeKeyGlb(archetype, prompt);

  return new NextResponse(Buffer.from(result.buffer), {
    status: 200,
    headers: {
      "Content-Type": "model/gltf-binary",
      "Content-Disposition": `attachment; filename="${result.filename}"`,
      "X-Key-Forge-Provider": result.provider,
      "X-Key-Forge-Archetype": result.archetype,
      "X-Key-Forge-Filename": result.filename,
      "X-Key-Forge-Vertices": String(result.vertexCount),
      "X-Key-Forge-Triangles": String(result.triangleCount),
    },
  });
}
