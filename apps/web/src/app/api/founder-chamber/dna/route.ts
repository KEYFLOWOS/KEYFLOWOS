import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import {
  compileOrganismDna,
  simulateDnaMutation,
  type DnaEvolutionSimulationInput,
} from "@/lib/founder-chamber/organism-dna-compiler";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const report = compileOrganismDna();
  return NextResponse.json({ ok: true, report }, { status: 200 });
}

export async function POST(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Partial<DnaEvolutionSimulationInput>;
  if (!body.geneId || !body.patch) {
    return NextResponse.json({ error: "geneId and patch are required." }, { status: 400 });
  }

  const simulation = simulateDnaMutation({
    geneId: body.geneId,
    patch: body.patch,
  });
  if (!simulation) {
    return NextResponse.json({ error: "Unknown DNA geneId." }, { status: 404 });
  }
  return NextResponse.json({ ok: true, simulation }, { status: 200 });
}
