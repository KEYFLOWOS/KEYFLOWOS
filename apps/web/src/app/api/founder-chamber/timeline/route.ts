import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import { organismEvolution } from "@/lib/founder-chamber/evolution-engine";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const url = new URL(req.url);
  const days = Number(url.searchParams.get("days") ?? "30");
  const report = organismEvolution.buildTemporalTimeline(Number.isFinite(days) ? days : 30);
  return NextResponse.json({ ok: true, report }, { status: 200 });
}

export async function POST(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    trigger?: "manual-refresh" | "ui-mesh-change";
    changedPaths?: string[];
  };
  const trigger = body.trigger === "ui-mesh-change" ? "ui-mesh-change" : "manual-refresh";
  const changedPaths = Array.isArray(body.changedPaths)
    ? body.changedPaths.filter((p): p is string => typeof p === "string").slice(0, 20)
    : [];

  const pulse = organismEvolution.recordEvolution(trigger, changedPaths);
  return NextResponse.json({ ok: true, pulse }, { status: 200 });
}
