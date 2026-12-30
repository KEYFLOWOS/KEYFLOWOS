import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ error: "KEY-MESH authorization required." }, { status: 403 });
  }
  const status = await probeKeyMeshStatus();
  return NextResponse.json(status, { status: 200 });
}
