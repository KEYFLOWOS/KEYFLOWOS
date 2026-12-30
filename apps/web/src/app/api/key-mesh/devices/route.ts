import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { getKeyMeshBus, resolveKeyMeshNamespace, type MeshDeviceKind } from "@/lib/key-mesh/server-mesh-bus";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "KEY-MESH authorization required." }, { status: 403 });
  }
  const meshBus = getKeyMeshBus(resolveKeyMeshNamespace(req, auth.via));
  return NextResponse.json(
    {
      devices: meshBus.listActiveDevices(),
      sharedState: meshBus.getSharedState(),
    },
    { status: 200 },
  );
}

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "KEY-MESH authorization required." }, { status: 403 });
  }
  const meshBus = getKeyMeshBus(resolveKeyMeshNamespace(req, auth.via));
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
  const device = meshBus.registerDevice({
    deviceId: body.deviceId.slice(0, 64),
    name: body.name,
    kind: body.kind,
    sensors: body.sensors,
    viewport: body.viewport,
  });
  return NextResponse.json(
    {
      device,
      devices: meshBus.listActiveDevices(),
    },
    { status: 200 },
  );
}
