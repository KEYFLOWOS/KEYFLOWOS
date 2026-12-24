import { NextResponse } from "next/server";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";

export const dynamic = "force-dynamic";

export async function GET() {
  const status = await probeKeyMeshStatus();
  return NextResponse.json(status, { status: 200 });
}
