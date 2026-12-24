import { NextResponse } from "next/server";
import { verifyFounderChamberAccess } from "@/lib/founder-chamber/founder-gate";
import { buildChamberGitDiffReport } from "@/lib/founder-chamber/git-diff-inspector";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await verifyFounderChamberAccess(req);
  if (!access.authorized) {
    return NextResponse.json({ error: access.reason }, { status: 403 });
  }

  const url = new URL(req.url);
  const relPath = url.searchParams.get("relPath");
  const report = await buildChamberGitDiffReport(relPath);
  return NextResponse.json({ ok: true, report }, { status: 200 });
}
