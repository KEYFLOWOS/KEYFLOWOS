import { NextResponse } from "next/server";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";

const execFileAsync = promisify(execFile);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function resolveCompilerScript(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "scripts", "architecture", "compile-awareness-triad.mjs"),
    path.resolve(process.cwd(), "..", "scripts", "architecture", "compile-awareness-triad.mjs"),
    path.resolve(process.cwd(), "..", "..", "scripts", "architecture", "compile-awareness-triad.mjs"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

/**
 * Founder-only live Self-Awareness, Spatial Blast-Radius & Temporal Coupling API.
 * Strictly gated via `authorizeFounderRequest` (CHAMBER-01 fail-closed 403).
 */
export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Founder Chamber authorization required." }, { status: 403 });
  }

  const scriptPath = resolveCompilerScript();
  if (!scriptPath) {
    return NextResponse.json({ ok: false, error: "Awareness triad compiler not found." }, { status: 503 });
  }

  const url = new URL(req.url);
  const rawTarget = (url.searchParams.get("target") ?? "").trim();
  const safeTarget = /^[A-Za-z0-9._/\-]{1,180}$/.test(rawTarget) && !rawTarget.includes("..") ? rawTarget : "";

  const args = [scriptPath, "--json"];
  if (safeTarget) {
    args.push("--target", safeTarget);
  }

  try {
    const { stdout } = await execFileAsync(process.execPath, args, {
      cwd: path.resolve(path.dirname(scriptPath), "..", ".."),
      timeout: 15_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    const report = JSON.parse(stdout) as Record<string, unknown>;
    return NextResponse.json({ ok: true, report }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to compile awareness triad." },
      { status: 500 },
    );
  }
}
