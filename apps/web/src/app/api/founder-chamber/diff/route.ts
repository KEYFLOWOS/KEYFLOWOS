import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { buildChamberGitDiffReport } from "@/lib/founder-chamber/git-diff-inspector";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const url = new URL(req.url);
  const relPath = url.searchParams.get("relPath");
  const report = await buildChamberGitDiffReport(relPath);
  return NextResponse.json({ ok: true, via: access.via, report }, { status: 200 });
}
