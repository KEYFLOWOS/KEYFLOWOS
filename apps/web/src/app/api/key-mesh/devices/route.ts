import { NextResponse } from "next/server";
import { keyMeshBus, type MeshDeviceKind } from "@/lib/key-mesh/server-mesh-bus";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      devices: keyMeshBus.listActiveDevices(),
      sharedState: keyMeshBus.getSharedState(),
    },
    { status: 200 },
  );
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    deviceId?: string;
    name?: string;
    kind?: MeshDeviceKind;
    sensors?: string[];
    viewport?: string;
  };
  if (!body.deviceId || typeof body.deviceId !== "string") {
    return NextResponse.json({ error: "deviceId is required" }, { status: 400 });
  }
  const device = keyMeshBus.registerDevice({
    deviceId: body.deviceId.slice(0, 64),
    name: body.name,
    kind: body.kind,
    sensors: body.sensors,
    viewport: body.viewport,
  });
  return NextResponse.json(
    {
      device,
      devices: keyMeshBus.listActiveDevices(),
    },
    { status: 200 },
  );
}
