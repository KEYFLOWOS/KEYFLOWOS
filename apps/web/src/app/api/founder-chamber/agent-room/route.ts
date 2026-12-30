import { NextResponse } from "next/server";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";

const execFileAsync = promisify(execFile);

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function resolveAgentRoomScript(filename: string): string | null {
  const candidates = [
    path.resolve(process.cwd(), "scripts", "agent-room", filename),
    path.resolve(process.cwd(), "..", "scripts", "agent-room", filename),
    path.resolve(process.cwd(), "..", "..", "scripts", "agent-room", filename),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function runScriptWithStdin(
  scriptPath: string,
  stdinPayload: string,
): Promise<{ stdout: string; stderr: string; code: number }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, [scriptPath], {
      cwd: path.resolve(path.dirname(scriptPath), "..", ".."),
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectPromise(new Error("Agent Room action timed out"));
    }, 15_000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      rejectPromise(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolvePromise({ stdout, stderr, code: code ?? 1 });
    });

    child.stdin.write(stdinPayload, "utf8");
    child.stdin.end();
  });
}

/**
 * Founder-only live Sovereign Agent Room & Decisions Inbox API.
 * Strictly gated via `authorizeFounderRequest` (CHAMBER-01 fail-closed 403).
 */
export async function GET(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Founder Chamber authorization required." }, { status: 403 });
  }

  const scriptPath = resolveAgentRoomScript("compile-agent-room.mjs");
  if (!scriptPath) {
    return NextResponse.json({ ok: false, error: "Agent Room compiler not found." }, { status: 503 });
  }

  try {
    const { stdout } = await execFileAsync(process.execPath, [scriptPath, "--json"], {
      cwd: path.resolve(path.dirname(scriptPath), "..", ".."),
      timeout: 15_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    const room = JSON.parse(stdout) as Record<string, unknown>;
    return NextResponse.json({ ok: true, room }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to compile Agent Room." },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json({ ok: false, error: "Founder Chamber authorization required." }, { status: 403 });
  }

  const scriptPath = resolveAgentRoomScript("record-founder-action.mjs");
  if (!scriptPath) {
    return NextResponse.json({ ok: false, error: "Agent Room action recorder not found." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "Payload must be a JSON object." }, { status: 400 });
  }

  try {
    const res = await runScriptWithStdin(scriptPath, JSON.stringify(body));
    if (res.code !== 0) {
      return NextResponse.json(
        { ok: false, error: res.stderr.trim() || "Agent Room action rejected." },
        { status: 400 },
      );
    }
    const room = JSON.parse(res.stdout) as Record<string, unknown>;
    return NextResponse.json({ ok: true, room }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to record Founder action." },
      { status: 500 },
    );
  }
}
