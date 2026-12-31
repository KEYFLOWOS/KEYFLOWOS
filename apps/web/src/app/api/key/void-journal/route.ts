import { NextResponse } from "next/server";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { verifyTenantAccessForApiRequest } from "@/lib/auth/verify-api-request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function resolveJournalFilePath(): string {
  const baseDir = process.env.KEYFLOW_JOURNAL_DIR || path.join(process.cwd(), ".keyflow-logs");
  return path.join(baseDir, "key-interactions.ndjson");
}

interface JournalEntry {
  id: string;
  threadId: string;
  businessId?: string | null;
  at: string;
  role: "user" | "key";
  inputMode?: string;
  text: string;
  tier?: string;
  engineLabel?: string;
  latencyMs?: number;
  costUsd?: number;
  actionExecuted?: {
    id: string;
    at: number;
    kind: string;
    title: string;
    summary: string;
    recordId?: string;
    href?: string;
  } | null;
}

export async function POST(req: Request) {
  let body: Partial<JournalEntry>;
  try {
    body = (await req.json()) as Partial<JournalEntry>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }

  const tenant = await verifyTenantAccessForApiRequest(
    req,
    typeof body.businessId === "string" ? body.businessId : null,
  );
  if (!tenant.authorized) {
    return NextResponse.json({ ok: false, error: tenant.error }, { status: tenant.status });
  }

  const text = typeof body.text === "string" ? body.text.trim().slice(0, 4000) : "";
  const id = typeof body.id === "string" ? body.id.trim().slice(0, 120) : "";
  const threadId = typeof body.threadId === "string" ? body.threadId.trim().slice(0, 120) : "";
  if (!id || !threadId || !text || (body.role !== "user" && body.role !== "key")) {
    return NextResponse.json({ ok: false, error: "Missing required journal fields" }, { status: 400 });
  }

  const record: JournalEntry = {
    id,
    threadId,
    businessId: tenant.businessId,
    at: typeof body.at === "string" ? body.at : new Date().toISOString(),
    role: body.role,
    inputMode: typeof body.inputMode === "string" ? body.inputMode.slice(0, 32) : undefined,
    text,
    tier: typeof body.tier === "string" ? body.tier.slice(0, 32) : undefined,
    engineLabel: typeof body.engineLabel === "string" ? body.engineLabel.slice(0, 80) : undefined,
    latencyMs: typeof body.latencyMs === "number" ? body.latencyMs : undefined,
    costUsd: typeof body.costUsd === "number" ? body.costUsd : 0,
    actionExecuted: body.actionExecuted ?? null,
  };

  try {
    const filePath = resolveJournalFilePath();
    await mkdir(path.dirname(filePath), { recursive: true });
    await appendFile(filePath, `${JSON.stringify(record)}\n`, "utf8");
    return NextResponse.json({ ok: true, id: record.id });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Journal write failed";
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const requestedBusinessId = searchParams.get("businessId");
  const tenant = await verifyTenantAccessForApiRequest(req, requestedBusinessId);
  if (!tenant.authorized) {
    return NextResponse.json({ ok: false, error: tenant.error }, { status: tenant.status });
  }

  const limitRaw = Number(searchParams.get("limit") || "120");
  const limit = Number.isFinite(limitRaw) ? Math.min(300, Math.max(10, limitRaw)) : 120;

  try {
    const filePath = resolveJournalFilePath();
    const raw = await readFile(filePath, "utf8");
    const lines = raw.split("\n").filter((l) => l.trim().length > 0);
    const entries: JournalEntry[] = [];
    for (let i = lines.length - 1; i >= 0 && entries.length < limit; i -= 1) {
      try {
        const parsed = JSON.parse(lines[i]) as JournalEntry;
        // Strict fail-closed tenant match: never return another tenant's rows or unscoped null rows.
        if (parsed.businessId !== tenant.businessId) continue;
        entries.push(parsed);
      } catch {
        // Skip malformed line
      }
    }
    return NextResponse.json({ ok: true, count: entries.length, entries: entries.reverse() });
  } catch {
    return NextResponse.json({ ok: true, count: 0, entries: [] });
  }
}
