import { NextResponse } from "next/server";
import { keyMeshBus, type MeshForgeManifest } from "@/lib/key-mesh/server-mesh-bus";
import { organismEvolution } from "@/lib/founder-chamber/evolution-engine";
import type { KeyAvatarConfig } from "@/lib/key-avatar/key-avatar-config";
import type { UiPresentationPreferences } from "@/lib/ui-preferences/ui-presentation-store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      sharedState: keyMeshBus.getSharedState(),
      recentEvents: keyMeshBus.getRecentEvents(),
    },
    { status: 200 },
  );
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    sourceDeviceId?: string;
    avatar?: Partial<KeyAvatarConfig> | null;
    ui?: Partial<UiPresentationPreferences> | null;
    forgeManifest?: MeshForgeManifest | null;
    stimulus?: { kind: string; data: Record<string, unknown> };
  };

  const sourceDeviceId =
    typeof body.sourceDeviceId === "string" && body.sourceDeviceId.trim()
      ? body.sourceDeviceId.slice(0, 64)
      : "unknown-device";

  if (body.stimulus) {
    const evt = keyMeshBus.publish({
      type: "stimulus",
      sourceDeviceId,
      payload: body.stimulus,
    });
    return NextResponse.json({ ok: true, event: evt }, { status: 200 });
  }

  const state = keyMeshBus.syncState({
    sourceDeviceId,
    avatar: body.avatar,
    ui: body.ui,
    forgeManifest: body.forgeManifest,
  });

  // Notify the Living 3D Code Organism whenever interface/avatar/forge state evolves
  const touchedPaths: string[] = [];
  if (body.avatar) touchedPaths.push("apps/web/src/lib/key-avatar/key-avatar-wardrobe.ts");
  if (body.ui) touchedPaths.push("apps/web/src/lib/ui-preferences/ui-presentation-store.ts");
  if (body.forgeManifest) touchedPaths.push("apps/web/src/lib/key-avatar/key-spatial-forge.ts");
  if (touchedPaths.length > 0) {
    organismEvolution.emitPulse({
      id: `ui-${Date.now().toString(36)}`,
      type: "file-ripple",
      timestamp: new Date().toISOString(),
      changedPaths: touchedPaths,
      ripplePaths: [],
      message: `Interface evolution from ${sourceDeviceId} (${touchedPaths.length} UI layer(s) synced)`,
    });
  }

  return NextResponse.json({ ok: true, sharedState: state }, { status: 200 });
}
