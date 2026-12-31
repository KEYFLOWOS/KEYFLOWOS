import { NextResponse } from "next/server";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import {
  organismEvolution,
  type GovernedHealProofResult,
} from "@/lib/founder-chamber/evolution-engine";

export const dynamic = "force-dynamic";

const VALID_CHECKS = new Set<GovernedHealProofResult["check"]>([
  "enforcement-truth",
  "file-blast-audit",
  "sidecar-watchdog",
]);

export async function POST(req: Request) {
  const access = await authorizeFounderRequest(req);
  if (!access.authorized) {
    return NextResponse.json({ error: "Founder Chamber access denied." }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    check?: string;
    relPath?: string;
  };
  const check = (
    body.check && VALID_CHECKS.has(body.check as GovernedHealProofResult["check"])
      ? body.check
      : "enforcement-truth"
  ) as GovernedHealProofResult["check"];

  const result = await organismEvolution.runGovernedHealProof(check, body.relPath);
  return NextResponse.json({ ok: true, result }, { status: 200 });
}
