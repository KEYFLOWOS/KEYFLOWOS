import { NextResponse } from "next/server";
import { keyMeshBus, type KeyMeshExportBundle } from "@/lib/key-mesh/server-mesh-bus";

export const dynamic = "force-dynamic";

export async function GET() {
  const bundle = keyMeshBus.exportBundle("host");
  return NextResponse.json(bundle, {
    status: 200,
    headers: {
      "Content-Disposition": 'attachment; filename="keyflowos-mesh-bundle.json"',
    },
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as
    | (Partial<KeyMeshExportBundle> & { sourceDeviceId?: string })
    | null;
  if (!body) {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }
  const res = keyMeshBus.importBundle(body, body.sourceDeviceId ?? "import");
  if (!res.ok) {
    return NextResponse.json(res, { status: 422 });
  }
  return NextResponse.json(res, { status: 200 });
}
