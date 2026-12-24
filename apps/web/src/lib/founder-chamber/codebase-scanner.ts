import fs from "node:fs";
import path from "node:path";
import { resolveRepoRoot, resolveSafeRepoFile } from "./founder-gate";

/**
 * 5-Layer Self-Accounting Codebase Intelligence Scanner (`CHAMBER-01`)
 *
 * Hydrates the Private 3D Founder Chamber from REAL repository files,
 * architecture ledgers, monolith baselines, Living Memory, and live I/O boundaries.
 */

export type CodeNodeHealth = "healthy" | "warning" | "conflict";

export type CodeLayerCategory =
  | "server"
  | "web"
  | "packages"
  | "voice-agent"
  | "constitution"
  | "memory"
  | "mesh-io";

export interface ChamberFileNode {
  id: string;
  relPath: string;
  name: string;
  moduleId: string;
  category: CodeLayerCategory;
  lines: number;
  health: CodeNodeHealth;
  flags: string[];
  ioKind: "api-route" | "service" | "controller" | "ui-3d" | "ui" | "schema" | "lib" | "test";
}

export interface ChamberModuleCluster {
  id: string;
  label: string;
  category: CodeLayerCategory;
  rootPath: string;
  fileCount: number;
  totalLines: number;
  health: CodeNodeHealth;
  monolithCount: number;
  conflictCount: number;
  files: ChamberFileNode[];
}

export interface ChamberConstitutionSummary {
  totalClauses: number;
  runtimeWired: number;
  ciEnforced: number;
  paperGreen: number;
  circularMaxScc: number;
  bidirectionalPairs: number;
}

export interface ChamberMemorySummary {
  baselinePresent: boolean;
  graphSizeKB: number;
  statusLabel: string;
}

export interface ChamberGitSummary {
  branch: string;
  headSha: string;
}

export interface ChamberConnectorSummary {
  id: string;
  label: string;
  ready: boolean;
}

export interface FounderChamberGraph {
  generatedAt: string;
  repoRootName: string;
  git: ChamberGitSummary;
  connectors: ChamberConnectorSummary[];
  capabilityEnginesCount: number;
  totals: {
    modules: number;
    files: number;
    totalLines: number;
    monoliths: number;
    conflicts: number;
  };
  constitution: ChamberConstitutionSummary;
  memory: ChamberMemorySummary;
  modules: ChamberModuleCluster[];
  edges: Array<{ fromModuleId: string; toModuleId: string; label: string }>;
}

export interface FileInspectionReport {
  relPath: string;
  name: string;
  lines: number;
  bytes: number;
  health: CodeNodeHealth;
  flags: string[];
  boundary: "client" | "server" | "shared";
  exports: string[];
  imports: string[];
  ioSignals: string[];
  snippet: {
    startLine: number;
    endLine: number;
    content: string;
  };
}

const CODE_EXT_RE = /\.(ts|tsx|mjs|cjs|prisma|json|yaml|yml)$/i;

function classifyIoKind(relPath: string): ChamberFileNode["ioKind"] {
  if (/(\.spec\.|\.test\.)/i.test(relPath)) return "test";
  if (/route\.ts$/i.test(relPath)) return "api-route";
  if (/\.controller\.ts$/i.test(relPath)) return "controller";
  if (/\.service\.ts$/i.test(relPath)) return "service";
  if (/schema\.prisma$/i.test(relPath)) return "schema";
  if (/(hologram|wardrobe|constellation|organism|gltf|3d)/i.test(relPath)) return "ui-3d";
  if (/\.tsx$/i.test(relPath)) return "ui";
  return "lib";
}

function quickLineCountAndFlags(absPath: string, relPath: string): {
  lines: number;
  health: CodeNodeHealth;
  flags: string[];
} {
  try {
    const stat = fs.statSync(absPath);
    if (stat.size > 1_500_000) {
      return { lines: Math.round(stat.size / 42), health: "warning", flags: ["Large artifact (>1.5MB)"] };
    }
    const text = fs.readFileSync(absPath, "utf8");
    const lines = text.split(/\r?\n/).length;
    const flags: string[] = [];

    if (lines > 1000 && !/(\.spec\.|\.test\.)/i.test(relPath)) {
      flags.push(`Monolith hotspot (${lines} lines > 1,000L)`);
    }
    if (/\bforwardRef\s*\(/.test(text)) {
      flags.push("Circular DI boundary (forwardRef)");
    }
    if (/\bTODO\b|\bFIXME\b/.test(text)) {
      flags.push("Open TODO/FIXME marker");
    }

    const health: CodeNodeHealth =
      flags.some((f) => f.includes("Circular")) || lines > 2000
        ? "conflict"
        : flags.length > 0
          ? "warning"
          : "healthy";

    return { lines, health, flags };
  } catch {
    return { lines: 0, health: "healthy", flags: [] };
  }
}

function collectFilesInDir(
  dirAbs: string,
  repoRoot: string,
  moduleId: string,
  category: CodeLayerCategory,
  maxFiles = 28,
): ChamberFileNode[] {
  if (!fs.existsSync(dirAbs)) return [];
  const results: ChamberFileNode[] = [];
  const queue: string[] = [dirAbs];

  while (queue.length > 0 && results.length < maxFiles) {
    const current = queue.shift()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (results.length >= maxFiles) break;
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "dist") continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        queue.push(full);
      } else if (entry.isFile() && CODE_EXT_RE.test(entry.name)) {
        const relPath = path.relative(repoRoot, full).replace(/\\/g, "/");
        const { lines, health, flags } = quickLineCountAndFlags(full, relPath);
        results.push({
          id: relPath,
          relPath,
          name: entry.name,
          moduleId,
          category,
          lines,
          health,
          flags,
          ioKind: classifyIoKind(relPath),
        });
      }
    }
  }
  return results;
}

function readConstitutionSummary(repoRoot: string): ChamberConstitutionSummary {
  const defaults: ChamberConstitutionSummary = {
    totalClauses: 529,
    runtimeWired: 318,
    ciEnforced: 26,
    paperGreen: 0,
    circularMaxScc: 58,
    bidirectionalPairs: 48,
  };
  try {
    const ledgerPath = path.join(repoRoot, "architecture", "ENFORCEMENT-AND-RD-LEDGER.json");
    if (fs.existsSync(ledgerPath)) {
      const raw = JSON.parse(fs.readFileSync(ledgerPath, "utf8")) as Record<string, unknown>;
      const c = (raw.constitution529 ?? raw.constitution) as Record<string, unknown> | undefined;
      if (c) {
        if (typeof c.total === "number") defaults.totalClauses = c.total;
        if (typeof c.runtimeWired === "number") defaults.runtimeWired = c.runtimeWired;
        if (typeof c.ciEnforced === "number") defaults.ciEnforced = c.ciEnforced;
        if (typeof c.paperGreen === "number") defaults.paperGreen = c.paperGreen;
      }
    }
  } catch {
    // Use verified canonical baseline
  }
  return defaults;
}

function readMemorySummary(repoRoot: string): ChamberMemorySummary {
  const baselinePath = path.join(repoRoot, "architecture", "LIVING-MEMORY-BASELINE.json");
  const graphPath = path.join(repoRoot, "architecture", "LIVING-MEMORY-GRAPH.json");
  const baselinePresent = fs.existsSync(baselinePath);
  const graphSizeKB = fs.existsSync(graphPath)
    ? Math.round(fs.statSync(graphPath).size / 1024)
    : 0;
  return {
    baselinePresent,
    graphSizeKB,
    statusLabel: baselinePresent ? `Living Memory Active (${graphSizeKB} KB graph)` : "Baseline Pending",
  };
}

function readGitSummary(repoRoot: string): ChamberGitSummary {
  try {
    const headPath = path.join(repoRoot, ".git", "HEAD");
    if (!fs.existsSync(headPath)) return { branch: "detached", headSha: "unknown" };
    const headRaw = fs.readFileSync(headPath, "utf8").trim();
    if (headRaw.startsWith("ref:")) {
      const refRel = headRaw.replace(/^ref:\s*/, "").trim();
      const branch = refRel.replace(/^refs\/heads\//, "");
      const refFile = path.join(repoRoot, ".git", refRel);
      const sha = fs.existsSync(refFile) ? fs.readFileSync(refFile, "utf8").trim().slice(0, 9) : "packed";
      return { branch, headSha: sha };
    }
    return { branch: "detached", headSha: headRaw.slice(0, 9) };
  } catch {
    return { branch: "unknown", headSha: "unknown" };
  }
}

function readConnectorSummary(): ChamberConnectorSummary[] {
  const e = process.env;
  return [
    { id: "supabase", label: "Supabase Auth", ready: Boolean(e.NEXT_PUBLIC_SUPABASE_URL) },
    { id: "livekit", label: "LiveKit Voice", ready: Boolean(e.LIVEKIT_URL || e.NEXT_PUBLIC_LIVEKIT_URL) },
    { id: "openai", label: "OpenAI Cloud", ready: Boolean(e.AI_INTEGRATIONS_OPENAI_API_KEY || e.OPENAI_API_KEY) },
    { id: "stripe", label: "Stripe Payments", ready: Boolean(e.STRIPE_SECRET_KEY) },
    { id: "tripo3d", label: "3D Cloud Forge", ready: Boolean(e.TRIPO3D_API_KEY || e.MESHY_API_KEY || e.RODIN_API_KEY) },
  ];
}

function readCapabilityEnginesCount(repoRoot: string): number {
  try {
    const ccaPath = path.join(repoRoot, "architecture", "cca", "CCA-REGISTRY.json");
    if (!fs.existsSync(ccaPath)) return 10;
    const raw = JSON.parse(fs.readFileSync(ccaPath, "utf8")) as { engines?: unknown[] };
    return Array.isArray(raw.engines) ? raw.engines.length : 10;
  } catch {
    return 10;
  }
}

/**
 * Builds the live, deterministic 5-layer self-accounting 3D graph of KEYFLOWOS.
 */
export function buildFounderChamberGraph(repoRoot = resolveRepoRoot()): FounderChamberGraph {
  const scanTargets: Array<{
    id: string;
    label: string;
    category: CodeLayerCategory;
    relDir: string;
    maxFiles: number;
  }> = [
    { id: "srv-ai", label: "Server · AI & Flow Brain", category: "server", relDir: "apps/server/src/modules/ai", maxFiles: 26 },
    { id: "srv-identity", label: "Server · Identity & Auth", category: "server", relDir: "apps/server/src/modules/identity", maxFiles: 20 },
    { id: "srv-forge", label: "Server · Forge & Autonomy", category: "server", relDir: "apps/server/src/modules/forge", maxFiles: 14 },
    { id: "srv-device", label: "Server · Device & LiveKit", category: "server", relDir: "apps/server/src/modules/device", maxFiles: 14 },
    { id: "srv-commerce", label: "Server · Commerce & Finance", category: "server", relDir: "apps/server/src/modules/commerce", maxFiles: 20 },
    { id: "srv-genome", label: "Server · Business Genome", category: "server", relDir: "apps/server/src/modules/business-genome", maxFiles: 18 },
    { id: "web-key-3d", label: "Web · KEY 3D Wardrobe & Forge", category: "web", relDir: "apps/web/src/lib/key-avatar", maxFiles: 20 },
    { id: "web-key-mesh", label: "Web · KEY-MESH Orchestrator", category: "mesh-io", relDir: "apps/web/src/lib/key-mesh", maxFiles: 16 },
    { id: "web-studio", label: "Web · KEY Studio & Chamber", category: "web", relDir: "apps/web/src/components/key-studio", maxFiles: 16 },
    { id: "web-constellation", label: "Web · 360° Constellation & Chat", category: "web", relDir: "apps/web/src/components/key", maxFiles: 22 },
    { id: "web-api-io", label: "Web · Mesh & Forge API I/O", category: "mesh-io", relDir: "apps/web/src/app/api", maxFiles: 22 },
    { id: "pkg-db", label: "Packages · Prisma DB Schema", category: "packages", relDir: "packages/db/prisma", maxFiles: 12 },
    { id: "pkg-shared", label: "Packages · Shared & Constitution", category: "constitution", relDir: "packages/shared", maxFiles: 20 },
    { id: "voice-agent", label: "Voice · LiveKit Realtime Agent", category: "voice-agent", relDir: "apps/voice-agent/src", maxFiles: 14 },
    { id: "arch-memory", label: "Memory · Architecture & Ledgers", category: "memory", relDir: "architecture", maxFiles: 18 },
  ];

  const modules: ChamberModuleCluster[] = [];
  let totalFiles = 0;
  let totalLines = 0;
  let totalMonoliths = 0;
  let totalConflicts = 0;

  for (const target of scanTargets) {
    const absDir = path.join(repoRoot, target.relDir);
    const files = collectFilesInDir(absDir, repoRoot, target.id, target.category, target.maxFiles);
    const modLines = files.reduce((s, f) => s + f.lines, 0);
    const monolithCount = files.filter((f) => f.lines > 1000 && f.ioKind !== "test").length;
    const conflictCount = files.filter((f) => f.health === "conflict").length;
    const health: CodeNodeHealth =
      conflictCount > 0 ? "conflict" : monolithCount > 0 ? "warning" : "healthy";

    totalFiles += files.length;
    totalLines += modLines;
    totalMonoliths += monolithCount;
    totalConflicts += conflictCount;

    modules.push({
      id: target.id,
      label: target.label,
      category: target.category,
      rootPath: target.relDir,
      fileCount: files.length,
      totalLines: modLines,
      health,
      monolithCount,
      conflictCount,
      files,
    });
  }

  const edges: FounderChamberGraph["edges"] = [
    { fromModuleId: "web-studio", toModuleId: "web-key-3d", label: "Wardrobe + .GLB Forge" },
    { fromModuleId: "web-studio", toModuleId: "web-key-mesh", label: "4-Tier Local/Cloud Router" },
    { fromModuleId: "web-key-mesh", toModuleId: "web-api-io", label: "SSE Sync + Ollama/Qwen3" },
    { fromModuleId: "web-constellation", toModuleId: "srv-ai", label: "KEY Chat & Tools" },
    { fromModuleId: "web-constellation", toModuleId: "srv-commerce", label: "Finance & Invoices" },
    { fromModuleId: "srv-ai", toModuleId: "srv-genome", label: "Business Genome Context" },
    { fromModuleId: "srv-ai", toModuleId: "srv-forge", label: "Constitutional Forge" },
    { fromModuleId: "srv-ai", toModuleId: "pkg-db", label: "Prisma Persistence" },
    { fromModuleId: "srv-identity", toModuleId: "pkg-db", label: "Auth & Memberships" },
    { fromModuleId: "srv-forge", toModuleId: "pkg-shared", label: "Living Constitution Gates" },
    { fromModuleId: "voice-agent", toModuleId: "srv-device", label: "LiveKit Full-Duplex Voice" },
    { fromModuleId: "arch-memory", toModuleId: "pkg-shared", label: "529-Clause Evidence Ledger" },
  ];

  return {
    generatedAt: new Date().toISOString(),
    repoRootName: path.basename(repoRoot),
    git: readGitSummary(repoRoot),
    connectors: readConnectorSummary(),
    capabilityEnginesCount: readCapabilityEnginesCount(repoRoot),
    totals: {
      modules: modules.length,
      files: totalFiles,
      totalLines,
      monoliths: totalMonoliths,
      conflicts: totalConflicts,
    },
    constitution: readConstitutionSummary(repoRoot),
    memory: readMemorySummary(repoRoot),
    modules,
    edges,
  };
}

/**
 * Tier 0 Deterministic Computational File & Code Segment Inspector (<20ms, $0).
 */
export function inspectRepoFile(
  relPath: string,
  startLine = 1,
  endLine = 120,
  repoRoot = resolveRepoRoot(),
): { ok: true; report: FileInspectionReport } | { ok: false; error: string } {
  const safe = resolveSafeRepoFile(relPath, repoRoot);
  if (!safe.ok) return safe;

  const stat = fs.statSync(safe.absPath);
  if (stat.size > 1_200_000) {
    return { ok: false, error: "File exceeds 1.2 MB inspection limit." };
  }

  const raw = fs.readFileSync(safe.absPath, "utf8");
  const allLines = raw.split(/\r?\n/);
  const totalLines = allLines.length;

  const s = Math.max(1, Math.min(totalLines, Math.floor(startLine)));
  const e = Math.max(s, Math.min(totalLines, Math.floor(endLine), s + 180));

  const exportsFound: string[] = [];
  for (const m of raw.matchAll(/export\s+(?:async\s+)?(?:function|class|const|type|interface|enum)\s+([A-Za-z0-9_]+)/g)) {
    if (m[1] && !exportsFound.includes(m[1])) exportsFound.push(m[1]);
  }

  const importsFound: string[] = [];
  for (const m of raw.matchAll(/from\s+["']([^"']+)["']/g)) {
    if (m[1] && !importsFound.includes(m[1])) importsFound.push(m[1]);
  }

  const ioSignals: string[] = [];
  if (/@Controller\(|export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\b/.test(raw)) {
    ioSignals.push("HTTP API Endpoint");
  }
  if (/prisma\.|@prisma\/client/.test(raw)) ioSignals.push("PostgreSQL / Prisma I/O");
  if (/EventSource|text\/event-stream|dispatchEvent/.test(raw)) ioSignals.push("Realtime Event / SSE Bus");
  if (/fetch\s*\(/.test(raw)) ioSignals.push("Outbound Network Fetch");
  if (/localStorage|indexedDB/.test(raw)) ioSignals.push("Client Browser Persistence");
  if (/ShaderMaterial|Canvas|useFrame/.test(raw)) ioSignals.push("WebGL2 / 3D GPU Render Loop");

  const flags: string[] = [];
  if (totalLines > 1000 && !/(\.spec\.|\.test\.)/i.test(safe.relPath)) {
    flags.push(`Monolith hotspot (${totalLines} lines > 1,000L threshold)`);
  }
  if (/\bforwardRef\s*\(/.test(raw)) {
    flags.push("Circular NestJS DI dependency (`forwardRef`)");
  }
  if (/:\s*any\b/.test(raw)) {
    const anyCount = (raw.match(/:\s*any\b/g) ?? []).length;
    flags.push(`Weak typing: ${anyCount} explicit \`any\` annotation(s)`);
  }
  if (/\bTODO\b|\bFIXME\b/.test(raw)) {
    flags.push("Contains open TODO/FIXME marker");
  }

  const health: CodeNodeHealth =
    flags.some((f) => f.includes("Circular")) || totalLines > 2000
      ? "conflict"
      : flags.length > 0
        ? "warning"
        : "healthy";

  const boundary: FileInspectionReport["boundary"] = /^\s*["']use client["']/.test(raw)
    ? "client"
    : safe.relPath.startsWith("apps/server/") || safe.relPath.includes("/api/")
      ? "server"
      : "shared";

  return {
    ok: true,
    report: {
      relPath: safe.relPath,
      name: path.basename(safe.relPath),
      lines: totalLines,
      bytes: stat.size,
      health,
      flags,
      boundary,
      exports: exportsFound.slice(0, 40),
      imports: importsFound.slice(0, 40),
      ioSignals,
      snippet: {
        startLine: s,
        endLine: e,
        content: allLines.slice(s - 1, e).join("\n"),
      },
    },
  };
}
