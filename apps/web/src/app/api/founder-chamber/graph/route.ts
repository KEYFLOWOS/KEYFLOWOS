import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { buildFounderChamberGraph } from "@/lib/founder-chamber/codebase-scanner";
import { probeKeyMeshStatus } from "@/lib/key-mesh/server-mesh-probe";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: "Founder Chamber access denied." },
      { status: 403 },
    );
  }

  const [graph, mesh] = await Promise.all([
    Promise.resolve(buildFounderChamberGraph()),
    probeKeyMeshStatus(),
  ]);

  return NextResponse.json(
    {
      via: auth.via,
      graph,
      mesh,
    },
    { status: 200 },
  );
}
