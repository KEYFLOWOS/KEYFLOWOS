import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { authorizeFounderRequest } from "@/lib/founder-chamber/founder-gate";
import {
  DUMMY_ARCHETYPE_OPTIONS,
  DUMMY_PLAN_OPTIONS,
  normalizeArchetype,
  normalizePlanTier,
  normalizeStartMode,
} from "@/lib/founder-chamber/dummy-account-contract";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function resolveHelperScript(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "scripts", "dev", "founder-dummy-accounts.mjs"),
    path.resolve(process.cwd(), "..", "scripts", "dev", "founder-dummy-accounts.mjs"),
    path.resolve(process.cwd(), "..", "..", "scripts", "dev", "founder-dummy-accounts.mjs"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function runDummyHelper(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const scriptPath = resolveHelperScript();
    if (!scriptPath) {
      reject(new Error("Dummy account helper script not found."));
      return;
    }
    const repoRoot = path.resolve(path.dirname(scriptPath), "..", "..");
    const child = spawn(process.execPath, [scriptPath], {
      cwd: repoRoot,
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("Dummy account helper timed out."));
    }, 15_000);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Helper exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as Record<string, unknown>);
      } catch {
        reject(new Error("Invalid JSON returned by dummy account helper."));
      }
    });

    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { ok: false, error: "Dummy User Sandbox is strictly disabled in production." },
      { status: 403 },
    );
  }
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Founder Chamber authorization required." },
      { status: 403 },
    );
  }
  try {
    const data = await runDummyHelper({ action: "list" });
    return NextResponse.json(
      {
        ok: true,
        accounts: data.accounts ?? [],
        plans: DUMMY_PLAN_OPTIONS,
        archetypes: DUMMY_ARCHETYPE_OPTIONS,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to list dummy accounts." },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { ok: false, error: "Dummy User Sandbox is strictly disabled in production." },
      { status: 403 },
    );
  }
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Founder Chamber authorization required." },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "create" | "impersonate";
    userId?: string;
    displayName?: string;
    businessName?: string;
    plan?: string;
    archetype?: string;
    startMode?: string;
  };

  try {
    if (body.action === "impersonate") {
      if (!body.userId || typeof body.userId !== "string") {
        return NextResponse.json({ ok: false, error: "userId is required." }, { status: 400 });
      }
      const data = await runDummyHelper({ action: "impersonate", userId: body.userId });
      return NextResponse.json(data, { status: 200 });
    }

    const data = await runDummyHelper({
      action: "create",
      input: {
        displayName: typeof body.displayName === "string" ? body.displayName.slice(0, 80) : "",
        businessName: typeof body.businessName === "string" ? body.businessName.slice(0, 80) : "",
        plan: normalizePlanTier(body.plan),
        archetype: normalizeArchetype(body.archetype),
        startMode: normalizeStartMode(body.startMode),
      },
    });
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Dummy account operation failed." },
      { status: 500 },
    );
  }
}

export async function DELETE(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { ok: false, error: "Dummy User Sandbox is strictly disabled in production." },
      { status: 403 },
    );
  }
  const auth = await authorizeFounderRequest(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { ok: false, error: "Founder Chamber authorization required." },
      { status: 403 },
    );
  }

  const url = new URL(req.url);
  const deleteAll = url.searchParams.get("all") === "true";
  const userId = url.searchParams.get("userId") || "";

  try {
    if (deleteAll) {
      const data = await runDummyHelper({ action: "delete-all" });
      return NextResponse.json(data, { status: 200 });
    }
    if (!userId) {
      return NextResponse.json({ ok: false, error: "userId or all=true is required." }, { status: 400 });
    }
    const data = await runDummyHelper({ action: "delete", userId });
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to delete dummy account." },
      { status: 500 },
    );
  }
}
