import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { resolveRepoRoot } from "./founder-gate";

/**
 * ORG-01 — Full-Codebase Deterministic Computational Graph Engine (Zero-AI)
 *
 * Maps 100% of the KEYFLOWOS workspace (`apps/`, `packages/`, `scripts/`, `architecture/`)
 * into a self-accounting computational graph using exact CS algorithms:
 *   - Real TS/ESM/CJS + `@/*` & `@keyflow/*` import resolution
 *   - Static Reflex / EventBus (`@OnEvent`, `.emit`, `kf:*` CustomEvents) & Prisma bindings
 *   - Tarjan's Strongly Connected Components (O(V + E)) for exact circular cycle detection
 *   - Lakos Levelization (condensation DAG longest path) for architectural layer depth
 *   - Bidirectional Blast-Radius BFS (upstream callers + downstream dependencies)
 *   - Keystone Centrality (fan-in × fan-out) & Orphan detection
 */

export type GalaxyId =
  | "server-modules"
  | "ai-cortex"
  | "web-app"
  | "packages-db"
  | "voice-compute"
  | "ci-gates"
  | "constitution-arch";

export type RepoEdgeKind = "import" | "reflex-event" | "prisma-model" | "cycle";

export type RepoFileHealth = "healthy" | "warning" | "conflict";

export interface FullRepoFileNode {
  id: string; // normalized forward-slash relPath
  name: string;
  galaxy: GalaxyId;
  moduleGroup: string;
  lines: number;
  health: RepoFileHealth;
  fanIn: number;
  fanOut: number;
  lakosLevel: number;
  inCycle: boolean;
  sccId: number;
  sccSize: number;
  isOrphan: boolean;
  isKeystone: boolean;
  isTest: boolean;
  exports: string[];
  reflexSignals: string[];
  flags: string[];
}

export interface FullRepoEdge {
  from: string;
  to: string;
  kind: RepoEdgeKind;
  label?: string;
}

export interface GalaxySummary {
  id: GalaxyId;
  label: string;
  color: string;
  fileCount: number;
  totalLines: number;
  monolithCount: number;
  cycleCount: number;
  orphanCount: number;
  maxLakosLevel: number;
}

export interface FullRepoGraphSummary {
  generatedAt: string;
  headSha: string;
  scanDurationMs: number;
  totals: {
    files: number;
    runtimeFiles: number;
    testFiles: number;
    totalLines: number;
    importEdges: number;
    reflexEdges: number;
    totalEdges: number;
    monoliths: number;
    cyclesCount: number;
    filesInCycles: number;
    largestCycleSize: number;
    orphans: number;
    maxLakosLevel: number;
    ccd: number;
  };
  galaxies: GalaxySummary[];
  /** Compact node list for 1-draw-call GPU InstancedMesh rendering of 100% of files. */
  nodes: Array<{
    id: string;
    name: string;
    g: GalaxyId;
    l: number; // lines
    h: RepoFileHealth;
    fi: number; // fanIn
    fo: number; // fanOut
    lv: number; // lakosLevel
    cy: boolean; // inCycle
    ks: boolean; // isKeystone
    or: boolean; // isOrphan
    t: boolean; // isTest
    rf: number; // reflex signal count
  }>;
  /** Aggregated galaxy-to-galaxy + top cycle edges for Galaxy View. */
  galaxyEdges: Array<{ from: GalaxyId; to: GalaxyId; weight: number; kind: RepoEdgeKind }>;
  topKeystones: Array<{ id: string; fanIn: number; fanOut: number; lines: number; galaxy: GalaxyId }>;
  topCycles: Array<{ sccId: number; size: number; sampleFiles: string[] }>;
}

export interface SubgraphBlastRadiusResult {
  origin: FullRepoFileNode;
  depth: number;
  upstreamCallers: Array<{ id: string; depth: number; kind: RepoEdgeKind; label?: string; galaxy: GalaxyId }>;
  downstreamDeps: Array<{ id: string; depth: number; kind: RepoEdgeKind; label?: string; galaxy: GalaxyId }>;
  reflexPeers: Array<{ id: string; event: string; direction: "emits-to" | "listens-from"; galaxy: GalaxyId }>;
  cyclePeers: string[];
  edges: FullRepoEdge[];
  boundaryCrossings: string[];
  blastRadiusTotal: number;
}

export interface FullWorkspaceSearchHit {
  id: string;
  name: string;
  galaxy: GalaxyId;
  lines: number;
  health: RepoFileHealth;
  fanIn: number;
  fanOut: number;
  lakosLevel: number;
  inCycle: boolean;
  isKeystone: boolean;
  isOrphan: boolean;
  matchedOn: string;
}

interface InternalFullGraph {
  headSha: string;
  builtAtMs: number;
  scanDurationMs: number;
  nodesById: Map<string, FullRepoFileNode>;
  outgoing: Map<string, FullRepoEdge[]>;
  incoming: Map<string, FullRepoEdge[]>;
  sccMembers: Map<number, string[]>;
  summary: FullRepoGraphSummary;
}

const SCAN_ROOTS = ["apps", "packages", "scripts", "architecture"] as const;
const IGNORE_DIRS = new Set([
  "node_modules",
  ".next",
  "dist",
  "build",
  ".turbo",
  ".git",
  "coverage",
  ".venv",
  "__pycache__",
  "playwright-report",
  "test-results",
]);
const ALLOWED_EXT_RE = /\.(ts|tsx|mjs|cjs|js|py|prisma|json)$/i;
const SECRET_FILE_RE = /(^|\/)\.env($|\.)|\.(pem|key|p12|pfx)$/i;

const GALAXY_META: Record<GalaxyId, { label: string; color: string }> = {
  "server-modules": { label: "NestJS Server Modules", color: "#f97316" },
  "ai-cortex": { label: "AI, Cortex & Autonomy", color: "#a855f7" },
  "web-app": { label: "Next.js Web & 3D UI", color: "#14b8a6" },
  "packages-db": { label: "Shared Packages & Prisma DB", color: "#38bdf8" },
  "voice-compute": { label: "Voice Agent & Compute Sidecar", color: "#eab308" },
  "ci-gates": { label: "CI, Scripts & Ratchet Gates", color: "#34d399" },
  "constitution-arch": { label: "Living Constitution & Architecture", color: "#f43f5e" },
};

function classifyGalaxy(relPath: string): { galaxy: GalaxyId; moduleGroup: string } {
  const parts = relPath.split("/");
  if (relPath.startsWith("apps/voice-agent/") || relPath.startsWith("apps/compute-engine/")) {
    return { galaxy: "voice-compute", moduleGroup: parts.slice(0, 2).join("/") };
  }
  if (
    relPath.startsWith("apps/server/src/modules/ai/") ||
    relPath.startsWith("apps/server/src/modules/key-cortex/") ||
    relPath.startsWith("apps/server/src/modules/key-autonomy/") ||
    relPath.startsWith("apps/server/src/modules/business-genome/") ||
    relPath.startsWith("apps/server/src/modules/business-genesis/")
  ) {
    return { galaxy: "ai-cortex", moduleGroup: parts.slice(0, 5).join("/") };
  }
  if (relPath.startsWith("apps/server/")) {
    return { galaxy: "server-modules", moduleGroup: parts.slice(0, Math.min(5, parts.length - 1)).join("/") };
  }
  if (relPath.startsWith("apps/web/")) {
    return { galaxy: "web-app", moduleGroup: parts.slice(0, Math.min(4, parts.length - 1)).join("/") };
  }
  if (relPath.startsWith("packages/shared/constitution/") || relPath.startsWith("architecture/")) {
    return { galaxy: "constitution-arch", moduleGroup: parts.slice(0, 2).join("/") };
  }
  if (relPath.startsWith("packages/")) {
    return { galaxy: "packages-db", moduleGroup: parts.slice(0, 2).join("/") };
  }
  return { galaxy: "ci-gates", moduleGroup: parts.slice(0, 2).join("/") };
}

function isEntrypointOrFrameworkFile(relPath: string): boolean {
  return (
    /(^|\/)(page|layout|loading|error|not-found|route|middleware|proxy|global-error|main|index|next\.config|vitest\.config|tailwind\.config)\.(ts|tsx|mjs|js)$/i.test(
      relPath,
    ) ||
    /(\.spec\.|\.test\.|\.module\.ts|\.controller\.ts|schema\.prisma|\.json)$/i.test(relPath) ||
    relPath.startsWith("scripts/") ||
    relPath.startsWith("architecture/")
  );
}

/**
 * Pure Tarjan's Strongly Connected Components (1972) — O(V + E) exact cycle detection.
 */
export function computeTarjanSCC(
  nodeIds: readonly string[],
  outgoing: ReadonlyMap<string, ReadonlyArray<{ to: string }>>,
): { sccOf: Map<string, number>; sccMembers: Map<number, string[]> } {
  let index = 0;
  let nextSccId = 1;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const sccOf = new Map<string, number>();
  const sccMembers = new Map<number, string[]>();

  // Iterative Tarjan to prevent JS call-stack overflow on deep 3,500+ node chains
  for (const startNode of nodeIds) {
    if (indices.has(startNode)) continue;

    const callStack: Array<{ node: string; edgeIdx: number }> = [{ node: startNode, edgeIdx: 0 }];
    indices.set(startNode, index);
    lowlink.set(startNode, index);
    index += 1;
    stack.push(startNode);
    onStack.add(startNode);

    while (callStack.length > 0) {
      const frame = callStack[callStack.length - 1];
      const edges = outgoing.get(frame.node) ?? [];
      if (frame.edgeIdx < edges.length) {
        const target = edges[frame.edgeIdx].to;
        frame.edgeIdx += 1;
        if (!indices.has(target)) {
          indices.set(target, index);
          lowlink.set(target, index);
          index += 1;
          stack.push(target);
          onStack.add(target);
          callStack.push({ node: target, edgeIdx: 0 });
        } else if (onStack.has(target)) {
          lowlink.set(frame.node, Math.min(lowlink.get(frame.node)!, indices.get(target)!));
        }
      } else {
        callStack.pop();
        if (callStack.length > 0) {
          const parent = callStack[callStack.length - 1].node;
          lowlink.set(parent, Math.min(lowlink.get(parent)!, lowlink.get(frame.node)!));
        }
        if (lowlink.get(frame.node) === indices.get(frame.node)) {
          const sccId = nextSccId++;
          const members: string[] = [];
          while (stack.length > 0) {
            const w = stack.pop()!;
            onStack.delete(w);
            sccOf.set(w, sccId);
            members.push(w);
            if (w === frame.node) break;
          }
          sccMembers.set(sccId, members);
        }
      }
    }
  }

  return { sccOf, sccMembers };
}

/**
 * Pure Lakos Levelization (1996, 2019) over the SCC condensation DAG.
 * Leaf files (no outgoing deps) = Level 0; each dependent = 1 + max(dep levels).
 */
export function computeLakosLevels(
  sccMembers: ReadonlyMap<number, string[]>,
  sccOf: ReadonlyMap<string, number>,
  outgoing: ReadonlyMap<string, ReadonlyArray<{ to: string }>>,
): { levelByScc: Map<number, number>; maxLevel: number; ccd: number } {
  const dagOut = new Map<number, Set<number>>();
  for (const sccId of sccMembers.keys()) {
    dagOut.set(sccId, new Set());
  }
  for (const [sccId, members] of sccMembers.entries()) {
    const outSet = dagOut.get(sccId)!;
    for (const m of members) {
      for (const e of outgoing.get(m) ?? []) {
        const targetScc = sccOf.get(e.to);
        if (targetScc !== undefined && targetScc !== sccId) {
          outSet.add(targetScc);
        }
      }
    }
  }

  const levelByScc = new Map<number, number>();
  const computeLevel = (sccId: number): number => {
    const cached = levelByScc.get(sccId);
    if (cached !== undefined) return cached;
    const deps = dagOut.get(sccId);
    if (!deps || deps.size === 0) {
      levelByScc.set(sccId, 0);
      return 0;
    }
    let best = 0;
    for (const d of deps) {
      best = Math.max(best, computeLevel(d) + 1);
    }
    levelByScc.set(sccId, best);
    return best;
  };

  let maxLevel = 0;
  let ccd = 0;
  for (const [sccId, members] of sccMembers.entries()) {
    const lv = computeLevel(sccId);
    if (lv > maxLevel) maxLevel = lv;
    // Approximate CCD contribution weighted by component size & level + 1
    ccd += members.length * (lv + 1);
  }
  return { levelByScc, maxLevel, ccd };
}

function getHeadSha(repoRoot: string): string {
  try {
    return (
      execFileSync("git", ["rev-parse", "--short", "HEAD"], {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: 2000,
        stdio: ["ignore", "pipe", "ignore"],
      }).trim() || "unknown"
    );
  } catch {
    return "unknown";
  }
}

function resolveImportSpecifier(
  fromRel: string,
  spec: string,
  allFileSet: ReadonlySet<string>,
): string | null {
  let baseCandidate: string | null = null;
  if (spec.startsWith("./") || spec.startsWith("../")) {
    const fromDir = path.posix.dirname(fromRel);
    baseCandidate = path.posix.normalize(path.posix.join(fromDir, spec));
  } else if (spec.startsWith("@/")) {
    baseCandidate = `apps/web/src/${spec.slice(2)}`;
  } else if (spec === "@keyflow/shared" || spec.startsWith("@keyflow/shared/")) {
    const sub = spec === "@keyflow/shared" ? "index" : spec.slice("@keyflow/shared/".length);
    baseCandidate = `packages/shared/src/${sub}`;
  } else if (spec === "@keyflow/ui" || spec.startsWith("@keyflow/ui/")) {
    const sub = spec === "@keyflow/ui" ? "index" : spec.slice("@keyflow/ui/".length);
    baseCandidate = `packages/ui/src/${sub}`;
  } else if (spec === "@keyflow/db") {
    baseCandidate = "packages/db/src/index";
  } else {
    return null;
  }

  const clean = baseCandidate.replace(/\.(js|mjs|cjs)$/i, "");
  const candidates = [
    baseCandidate,
    `${clean}.ts`,
    `${clean}.tsx`,
    `${clean}.mjs`,
    `${clean}.js`,
    `${clean}/index.ts`,
    `${clean}/index.tsx`,
    `${clean}/index.mjs`,
    `${clean}/index.js`,
  ];
  for (const c of candidates) {
    if (allFileSet.has(c)) return c;
  }
  return null;
}

function walkWorkspaceFiles(repoRoot: string): string[] {
  const results: string[] = [];
  const walk = (absDir: string, relPrefix: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (IGNORE_DIRS.has(ent.name)) continue;
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        walk(path.join(absDir, ent.name), rel);
      } else if (ent.isFile() && ALLOWED_EXT_RE.test(ent.name) && !SECRET_FILE_RE.test(rel)) {
        results.push(rel);
      }
    }
  };

  for (const root of SCAN_ROOTS) {
    const abs = path.join(repoRoot, root);
    if (fs.existsSync(abs)) {
      walk(abs, root);
    }
  }
  results.sort();
  return results;
}

function buildFullGraphInternal(): InternalFullGraph {
  const started = Date.now();
  const repoRoot = resolveRepoRoot();
  const headSha = getHeadSha(repoRoot);
  const allFiles = walkWorkspaceFiles(repoRoot);
  const allFileSet = new Set(allFiles);

  const nodesById = new Map<string, FullRepoFileNode>();
  const outgoing = new Map<string, FullRepoEdge[]>();
  const incoming = new Map<string, FullRepoEdge[]>();

  // Reflex event registries: eventName -> Set<fileId>
  const eventEmitters = new Map<string, Set<string>>();
  const eventListeners = new Map<string, Set<string>>();

  const edgeDedup = new Set<string>();
  const addEdge = (from: string, to: string, kind: RepoEdgeKind, label?: string) => {
    if (from === to) return;
    const key = `${from}|${to}|${kind}|${label ?? ""}`;
    if (edgeDedup.has(key)) return;
    edgeDedup.add(key);
    const edge: FullRepoEdge = { from, to, kind, label };
    outgoing.get(from)!.push(edge);
    incoming.get(to)!.push(edge);
  };

  const countLinesFast = (text: string): number => {
    if (!text) return 0;
    let count = 1;
    for (let i = 0; i < text.length; i += 1) {
      if (text.charCodeAt(i) === 10) count += 1;
    }
    return count;
  };

  // Pass 1: Read each file once, extract metadata, imports, exports, and reflex signals
  const rawImportsByFile = new Map<string, string[]>();

  for (const rel of allFiles) {
    outgoing.set(rel, []);
    incoming.set(rel, []);
    const { galaxy, moduleGroup } = classifyGalaxy(rel);
    const isTest = /(\.spec\.|\.test\.|__tests__\/|\/e2e\/)/i.test(rel);

    let raw = "";
    const isCodeFile = /\.(ts|tsx|mjs|cjs|js|py|prisma)$/i.test(rel);
    try {
      const stat = fs.statSync(path.join(repoRoot, rel));
      if (stat.size <= (isCodeFile ? 1_500_000 : 256_000)) {
        raw = fs.readFileSync(path.join(repoRoot, rel), "utf8");
      }
    } catch {
      raw = "";
    }

    const lines = countLinesFast(raw);
    const imports: string[] = [];
    const exportsList: string[] = [];
    const reflexSignals: string[] = [];
    const flags: string[] = [];

    if (raw && /\.(ts|tsx|mjs|cjs|js)$/i.test(rel)) {
      // Strictly linear-time O(N) import/re-export extraction (no catastrophic [\s\S]*? backtracking)
      for (const m of raw.matchAll(/\bfrom\s+["']([^"'\r\n]+)["']/g)) {
        if (m[1]) imports.push(m[1]);
      }
      for (const m of raw.matchAll(/import\(\s*["']([^"'\r\n]+)["']\s*\)/g)) {
        if (m[1]) imports.push(m[1]);
      }
      for (const m of raw.matchAll(/export\s+(?:async\s+)?(?:function|class|const|type|interface|enum)\s+([A-Za-z0-9_]+)/g)) {
        if (m[1] && exportsList.length < 24 && !exportsList.includes(m[1])) {
          exportsList.push(m[1]);
        }
      }
      // Reflex: NestJS @OnEvent('...') / eventEmitter.emit('...') / CustomEvent('kf:...')
      for (const m of raw.matchAll(/@OnEvent\(\s*["'`]([^"'`]+)["'`]/g)) {
        const ev = m[1].trim();
        if (ev) {
          reflexSignals.push(`on:${ev}`);
          if (!eventListeners.has(ev)) eventListeners.set(ev, new Set());
          eventListeners.get(ev)!.add(rel);
        }
      }
      for (const m of raw.matchAll(/\.emit\(\s*["'`]([a-zA-Z0-9_.:-]+)["'`]/g)) {
        const ev = m[1].trim();
        if (ev && ev.includes(".")) {
          reflexSignals.push(`emit:${ev}`);
          if (!eventEmitters.has(ev)) eventEmitters.set(ev, new Set());
          eventEmitters.get(ev)!.add(rel);
        }
      }
      for (const m of raw.matchAll(/["'](kf:[a-zA-Z0-9_-]+)["']/g)) {
        const ev = m[1];
        if (!reflexSignals.includes(ev)) reflexSignals.push(ev);
        const isDispatch = raw.includes(`CustomEvent("${ev}"`) || raw.includes(`CustomEvent('${ev}'`);
        if (isDispatch) {
          if (!eventEmitters.has(ev)) eventEmitters.set(ev, new Set());
          eventEmitters.get(ev)!.add(rel);
        } else {
          if (!eventListeners.has(ev)) eventListeners.set(ev, new Set());
          eventListeners.get(ev)!.add(rel);
        }
      }

      if (!isTest && lines > 1000) flags.push(`Monolith (${lines}L > 1,000L)`);
      if (!isTest && /\bforwardRef\s*\(/.test(raw)) flags.push("Circular DI (`forwardRef`)");
    }

    rawImportsByFile.set(rel, imports);
    nodesById.set(rel, {
      id: rel,
      name: path.posix.basename(rel),
      galaxy,
      moduleGroup,
      lines,
      health: "healthy",
      fanIn: 0,
      fanOut: 0,
      lakosLevel: 0,
      inCycle: false,
      sccId: 0,
      sccSize: 1,
      isOrphan: false,
      isKeystone: false,
      isTest,
      exports: exportsList,
      reflexSignals: reflexSignals.slice(0, 12),
      flags,
    });
  }

  // Pass 2: Resolve file-to-file import edges + reflex event edges
  let importEdges = 0;
  for (const [fromRel, specs] of rawImportsByFile.entries()) {
    for (const spec of specs) {
      const target = resolveImportSpecifier(fromRel, spec, allFileSet);
      if (target) {
        addEdge(fromRel, target, "import");
        importEdges += 1;
      }
    }
  }

  let reflexEdges = 0;
  for (const [ev, emitters] of eventEmitters.entries()) {
    const listeners = eventListeners.get(ev);
    if (!listeners) continue;
    const emList = [...emitters].slice(0, 40);
    const liList = [...listeners].slice(0, 40);
    for (const em of emList) {
      for (const li of liList) {
        if (em !== li) {
          addEdge(em, li, "reflex-event", ev);
          reflexEdges += 1;
        }
      }
    }
  }

  // Pass 3: Exact Tarjan SCC + Lakos Levelization (on import edges so cycles are true static cycles)
  const importOutgoing = new Map<string, Array<{ to: string }>>();
  for (const rel of allFiles) {
    importOutgoing.set(
      rel,
      (outgoing.get(rel) ?? []).filter((e) => e.kind === "import"),
    );
  }
  const { sccOf, sccMembers } = computeTarjanSCC(allFiles, importOutgoing);
  const { levelByScc, maxLevel, ccd } = computeLakosLevels(sccMembers, sccOf, importOutgoing);

  // Pass 4: Populate centrality, cycles, orphans, health, and galaxy rollups
  const galaxyAcc = new Map<GalaxyId, GalaxySummary>();
  for (const gid of Object.keys(GALAXY_META) as GalaxyId[]) {
    galaxyAcc.set(gid, {
      id: gid,
      label: GALAXY_META[gid].label,
      color: GALAXY_META[gid].color,
      fileCount: 0,
      totalLines: 0,
      monolithCount: 0,
      cycleCount: 0,
      orphanCount: 0,
      maxLakosLevel: 0,
    });
  }

  let runtimeFiles = 0;
  let testFiles = 0;
  let totalLines = 0;
  let monoliths = 0;
  let filesInCycles = 0;
  let orphans = 0;

  for (const node of nodesById.values()) {
    const sccId = sccOf.get(node.id) ?? 0;
    const members = sccMembers.get(sccId) ?? [node.id];
    const inCycle = members.length > 1;
    const lakosLevel = levelByScc.get(sccId) ?? 0;
    const fanIn = (incoming.get(node.id) ?? []).length;
    const fanOut = (outgoing.get(node.id) ?? []).length;
    const isOrphan = !node.isTest && fanIn === 0 && !isEntrypointOrFrameworkFile(node.id);
    const isKeystone = !node.isTest && fanIn >= 12;

    node.sccId = sccId;
    node.sccSize = members.length;
    node.inCycle = inCycle;
    node.lakosLevel = lakosLevel;
    node.fanIn = fanIn;
    node.fanOut = fanOut;
    node.isOrphan = isOrphan;
    node.isKeystone = isKeystone;

    if (inCycle) {
      node.flags.push(`Tarjan SCC cycle (${members.length} files)`);
      filesInCycles += 1;
    }

    node.health =
      inCycle || node.flags.some((f) => f.includes("Circular")) || (!node.isTest && node.lines > 2000)
        ? "conflict"
        : node.flags.length > 0 || isOrphan
          ? "warning"
          : "healthy";

    if (node.isTest) testFiles += 1;
    else runtimeFiles += 1;
    totalLines += node.lines;
    if (!node.isTest && node.lines > 1000) monoliths += 1;
    if (isOrphan) orphans += 1;

    const g = galaxyAcc.get(node.galaxy)!;
    g.fileCount += 1;
    g.totalLines += node.lines;
    if (!node.isTest && node.lines > 1000) g.monolithCount += 1;
    if (inCycle) g.cycleCount += 1;
    if (isOrphan) g.orphanCount += 1;
    if (lakosLevel > g.maxLakosLevel) g.maxLakosLevel = lakosLevel;
  }

  // Galaxy-to-galaxy aggregated dependency edges
  const galEdgeCounts = new Map<string, { from: GalaxyId; to: GalaxyId; weight: number; kind: RepoEdgeKind }>();
  for (const [fromId, edges] of outgoing.entries()) {
    const fromGal = nodesById.get(fromId)?.galaxy;
    if (!fromGal) continue;
    for (const e of edges) {
      const toGal = nodesById.get(e.to)?.galaxy;
      if (!toGal || fromGal === toGal) continue;
      const key = `${fromGal}->${toGal}:${e.kind}`;
      const cur = galEdgeCounts.get(key);
      if (cur) cur.weight += 1;
      else galEdgeCounts.set(key, { from: fromGal, to: toGal, weight: 1, kind: e.kind });
    }
  }

  const nonTrivialCycles = [...sccMembers.entries()]
    .filter(([, members]) => members.length > 1)
    .sort((a, b) => b[1].length - a[1].length);

  const topKeystones = [...nodesById.values()]
    .filter((n) => !n.isTest)
    .sort((a, b) => b.fanIn - a.fanIn || b.fanOut - a.fanOut)
    .slice(0, 15)
    .map((n) => ({
      id: n.id,
      fanIn: n.fanIn,
      fanOut: n.fanOut,
      lines: n.lines,
      galaxy: n.galaxy,
    }));

  const scanDurationMs = Date.now() - started;

  const summary: FullRepoGraphSummary = {
    generatedAt: new Date().toISOString(),
    headSha,
    scanDurationMs,
    totals: {
      files: allFiles.length,
      runtimeFiles,
      testFiles,
      totalLines,
      importEdges,
      reflexEdges,
      totalEdges: importEdges + reflexEdges,
      monoliths,
      cyclesCount: nonTrivialCycles.length,
      filesInCycles,
      largestCycleSize: nonTrivialCycles[0]?.[1].length ?? 0,
      orphans,
      maxLakosLevel: maxLevel,
      ccd,
    },
    galaxies: [...galaxyAcc.values()],
    nodes: [...nodesById.values()].map((n) => ({
      id: n.id,
      name: n.name,
      g: n.galaxy,
      l: n.lines,
      h: n.health,
      fi: n.fanIn,
      fo: n.fanOut,
      lv: n.lakosLevel,
      cy: n.inCycle,
      ks: n.isKeystone,
      or: n.isOrphan,
      t: n.isTest,
      rf: n.reflexSignals.length,
    })),
    galaxyEdges: [...galEdgeCounts.values()].sort((a, b) => b.weight - a.weight),
    topKeystones,
    topCycles: nonTrivialCycles.slice(0, 12).map(([sccId, members]) => ({
      sccId,
      size: members.length,
      sampleFiles: members.slice(0, 8),
    })),
  };

  return {
    headSha,
    builtAtMs: Date.now(),
    scanDurationMs,
    nodesById,
    outgoing,
    incoming,
    sccMembers,
    summary,
  };
}

const CACHE_TTL_MS = 60_000;
let cachedGraph: InternalFullGraph | null = null;

function ensureFullGraph(forceRefresh = false): InternalFullGraph {
  const repoRoot = resolveRepoRoot();
  const sha = getHeadSha(repoRoot);
  if (
    !forceRefresh &&
    cachedGraph &&
    cachedGraph.headSha === sha &&
    Date.now() - cachedGraph.builtAtMs < CACHE_TTL_MS
  ) {
    return cachedGraph;
  }
  cachedGraph = buildFullGraphInternal();
  return cachedGraph;
}

export function getFullRepoGraph(forceRefresh = false): FullRepoGraphSummary {
  return ensureFullGraph(forceRefresh).summary;
}

export function querySubgraphAndBlastRadius(
  relPath: string,
  maxDepth = 2,
): SubgraphBlastRadiusResult | null {
  const g = ensureFullGraph();
  const clean = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const origin = g.nodesById.get(clean);
  if (!origin) return null;

  const clampedDepth = Math.max(1, Math.min(4, Math.floor(maxDepth)));
  const edges: FullRepoEdge[] = [];
  const edgeSeen = new Set<string>();
  const pushEdge = (e: FullRepoEdge) => {
    const k = `${e.from}|${e.to}|${e.kind}|${e.label ?? ""}`;
    if (!edgeSeen.has(k)) {
      edgeSeen.add(k);
      edges.push(e);
    }
  };

  // Upstream callers BFS (incoming edges: who depends on origin?)
  const upstreamCallers: SubgraphBlastRadiusResult["upstreamCallers"] = [];
  const upVisited = new Set<string>([origin.id]);
  const upQueue: Array<{ id: string; depth: number }> = [{ id: origin.id, depth: 0 }];
  while (upQueue.length > 0 && upstreamCallers.length < 120) {
    const cur = upQueue.shift()!;
    if (cur.depth >= clampedDepth) continue;
    for (const e of g.incoming.get(cur.id) ?? []) {
      pushEdge(e);
      if (upVisited.has(e.from)) continue;
      upVisited.add(e.from);
      const node = g.nodesById.get(e.from);
      if (node) {
        upstreamCallers.push({
          id: node.id,
          depth: cur.depth + 1,
          kind: e.kind,
          label: e.label,
          galaxy: node.galaxy,
        });
        upQueue.push({ id: node.id, depth: cur.depth + 1 });
      }
    }
  }

  // Downstream dependencies BFS (outgoing edges: what does origin depend on?)
  const downstreamDeps: SubgraphBlastRadiusResult["downstreamDeps"] = [];
  const downVisited = new Set<string>([origin.id]);
  const downQueue: Array<{ id: string; depth: number }> = [{ id: origin.id, depth: 0 }];
  while (downQueue.length > 0 && downstreamDeps.length < 120) {
    const cur = downQueue.shift()!;
    if (cur.depth >= clampedDepth) continue;
    for (const e of g.outgoing.get(cur.id) ?? []) {
      pushEdge(e);
      if (downVisited.has(e.to)) continue;
      downVisited.add(e.to);
      const node = g.nodesById.get(e.to);
      if (node) {
        downstreamDeps.push({
          id: node.id,
          depth: cur.depth + 1,
          kind: e.kind,
          label: e.label,
          galaxy: node.galaxy,
        });
        downQueue.push({ id: node.id, depth: cur.depth + 1 });
      }
    }
  }

  // Reflex event peers directly attached to origin
  const reflexPeers: SubgraphBlastRadiusResult["reflexPeers"] = [];
  for (const e of g.outgoing.get(origin.id) ?? []) {
    if (e.kind === "reflex-event") {
      const target = g.nodesById.get(e.to);
      if (target) {
        reflexPeers.push({
          id: target.id,
          event: e.label ?? "event",
          direction: "emits-to",
          galaxy: target.galaxy,
        });
      }
    }
  }
  for (const e of g.incoming.get(origin.id) ?? []) {
    if (e.kind === "reflex-event") {
      const src = g.nodesById.get(e.from);
      if (src) {
        reflexPeers.push({
          id: src.id,
          event: e.label ?? "event",
          direction: "listens-from",
          galaxy: src.galaxy,
        });
      }
    }
  }

  const cyclePeers = origin.inCycle
    ? (g.sccMembers.get(origin.sccId) ?? []).filter((id) => id !== origin.id)
    : [];

  const touchedGalaxies = new Set<GalaxyId>([
    origin.galaxy,
    ...upstreamCallers.map((u) => u.galaxy),
    ...downstreamDeps.map((d) => d.galaxy),
  ]);
  const boundaryCrossings: string[] = [];
  if (touchedGalaxies.size > 1) {
    boundaryCrossings.push(`Crosses ${touchedGalaxies.size} domain galaxies`);
  }
  if (upstreamCallers.some((u) => /auth|guard|founder-gate|security/i.test(u.id))) {
    boundaryCrossings.push("Touches Auth / Security Gate boundary");
  }
  if (downstreamDeps.some((d) => /prisma|schema\.prisma/i.test(d.id))) {
    boundaryCrossings.push("Touches PostgreSQL / Prisma Data Layer");
  }
  if (origin.inCycle) {
    boundaryCrossings.push(`Inside ${origin.sccSize}-file Tarjan SCC cycle`);
  }

  return {
    origin,
    depth: clampedDepth,
    upstreamCallers,
    downstreamDeps,
    reflexPeers,
    cyclePeers,
    edges: edges.slice(0, 260),
    boundaryCrossings,
    blastRadiusTotal: upstreamCallers.length + downstreamDeps.length,
  };
}

export function searchFullWorkspace(
  query: string,
  filter: "all" | "cycles" | "monoliths" | "keystones" | "orphans" | "reflexes" = "all",
  limit = 60,
): FullWorkspaceSearchHit[] {
  const g = ensureFullGraph();
  const q = query.trim().toLowerCase();
  const hits: FullWorkspaceSearchHit[] = [];

  for (const node of g.nodesById.values()) {
    if (filter === "cycles" && !node.inCycle) continue;
    if (filter === "monoliths" && (node.isTest || node.lines <= 1000)) continue;
    if (filter === "keystones" && !node.isKeystone) continue;
    if (filter === "orphans" && !node.isOrphan) continue;
    if (filter === "reflexes" && node.reflexSignals.length === 0) continue;

    let matchedOn: string = node.galaxy;
    if (q) {
      if (node.id.toLowerCase().includes(q)) {
        matchedOn = "path";
      } else {
        const exp = node.exports.find((e) => e.toLowerCase().includes(q));
        if (exp) {
          matchedOn = `export:${exp}`;
        } else {
          const rf = node.reflexSignals.find((r) => r.toLowerCase().includes(q));
          if (rf) {
            matchedOn = `reflex:${rf}`;
          } else {
            continue;
          }
        }
      }
    }

    hits.push({
      id: node.id,
      name: node.name,
      galaxy: node.galaxy,
      lines: node.lines,
      health: node.health,
      fanIn: node.fanIn,
      fanOut: node.fanOut,
      lakosLevel: node.lakosLevel,
      inCycle: node.inCycle,
      isKeystone: node.isKeystone,
      isOrphan: node.isOrphan,
      matchedOn,
    });
  }

  hits.sort((a, b) => b.fanIn - a.fanIn || b.lines - a.lines);
  return hits.slice(0, Math.max(1, Math.min(200, limit)));
}
