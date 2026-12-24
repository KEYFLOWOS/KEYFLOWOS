import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { inspectRepoFile } from "@/lib/founder-chamber/codebase-scanner";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: "Founder Chamber access denied." },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    relPath?: string;
    startLine?: number;
    endLine?: number;
  };
  if (!body.relPath || typeof body.relPath !== "string") {
    return NextResponse.json({ error: "relPath is required." }, { status: 400 });
  }

  const res = inspectRepoFile(body.relPath, body.startLine ?? 1, body.endLine ?? 120);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 403 });
  }

  return NextResponse.json({ report: res.report }, { status: 200 });
}
