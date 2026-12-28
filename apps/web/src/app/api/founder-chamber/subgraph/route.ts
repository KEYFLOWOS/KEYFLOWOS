import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import {
  querySubgraphAndBlastRadius,
  searchFullWorkspace,
} from "@/lib/founder-chamber/full-repo-graph-engine";

export const dynamic = "force-dynamic";

const VALID_FILTERS = new Set(["all", "cycles", "monoliths", "keystones", "orphans", "reflexes"]);

export async function GET(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const url = new URL(req.url);
  const relPath = url.searchParams.get("relPath");
  const q = url.searchParams.get("q");
  const filterRaw = url.searchParams.get("filter") ?? "all";
  const filter = (VALID_FILTERS.has(filterRaw) ? filterRaw : "all") as
    | "all"
    | "cycles"
    | "monoliths"
    | "keystones"
    | "orphans"
    | "reflexes";

  if (relPath && relPath.trim()) {
    const depth = Number(url.searchParams.get("depth") ?? "2");
    const subgraph = querySubgraphAndBlastRadius(relPath.trim(), Number.isFinite(depth) ? depth : 2);
    if (!subgraph) {
      return NextResponse.json({ error: "File node not found in full workspace graph." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, subgraph }, { status: 200 });
  }

  const limit = Number(url.searchParams.get("limit") ?? "60");
  const hits = searchFullWorkspace(q ?? "", filter, Number.isFinite(limit) ? limit : 60);
  return NextResponse.json({ ok: true, hits }, { status: 200 });
}
