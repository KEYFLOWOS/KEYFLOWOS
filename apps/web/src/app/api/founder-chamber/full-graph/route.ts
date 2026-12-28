import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { getFullRepoGraph } from "@/lib/founder-chamber/full-repo-graph-engine";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const url = new URL(req.url);
  const refresh = url.searchParams.get("refresh") === "1";
  const fullGraph = getFullRepoGraph(refresh);

  return NextResponse.json({ ok: true, via: access.via, fullGraph }, { status: 200 });
}
