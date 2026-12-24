import { NextResponse } from "next/server";
import { keyMeshBus, type MeshForgeManifest } from "@/lib/key-mesh/server-mesh-bus";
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
  return NextResponse.json({ ok: true, sharedState: state }, { status: 200 });
}
