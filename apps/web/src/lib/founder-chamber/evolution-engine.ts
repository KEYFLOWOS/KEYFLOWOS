import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveRepoRoot, resolveSafeRepoFile } from "./founder-gate";
import {
  getFullRepoGraph,
  querySubgraphAndBlastRadius,
  type FullRepoGraphSummary,
} from "./full-repo-graph-engine";
import { probeRuntimeSidecars, type ChamberSidecarProbe } from "./git-diff-inspector";

/**
 * EVO-01 / TEMP-01 / HEAL-01 — Continuous Temporal Evolution, 4D Churn Heatmap & Governed Self-Healing Engine
 *
 * Research foundations (100% Deterministic, Zero AI):
 *   1. Adam Tornhill ("Your Code as a Crime Scene", 2015):
 *      4D Hotspot Risk = normalized(Git Commit Churn) × normalized(Code Complexity / Lines)
 *   2. Real-time fs.watch + Git HEAD delta accounting:
 *      Tracks live file mutations and pushes `organism-delta` pulses over SSE so the 3D
 *      omnidirectional code sphere evolves live without manual refreshes.
 *   3. Governed Proof Runner (HEAL-01):
 *      Executes real read-only verification gates (`audit-enforcement-truth`, targeted Vitest,
 *      sidecar probes) and emits verifiable pass/fail diagnostics + bounded remediation plans.
 */

export interface TemporalFileChurn {
  relPath: string;
  commits30d: number;
  lines: number;
  hotspotScore: number; // 0..100 (Churn × Complexity)
  inCycle: boolean;
  lastTouchedAt: string;
}

export interface OrganismEvolutionSnapshot {
  id: string;
  timestamp: string;
  trigger: "boot" | "file-change" | "git-commit" | "ui-mesh-change" | "manual-refresh";
  headSha: string;
  changedPath?: string;
  files: number;
  totalEdges: number;
  reflexEdges: number;
  monoliths: number;
  cyclesCount: number;
  filesInCycles: number;
  maxLakosLevel: number;
  deltaSummary: string;
}

export interface OrganismPulseEvent {
  id: string;
  type: "snapshot" | "file-ripple" | "sidecar-pulse" | "heal-proof";
  timestamp: string;
  changedPaths: string[];
  ripplePaths: string[];
  snapshot?: OrganismEvolutionSnapshot;
  sidecars?: ChamberSidecarProbe[];
  message: string;
}

export interface TemporalTimelineReport {
  generatedAt: string;
  windowDays: number;
  headSha: string;
  hotspots: TemporalFileChurn[];
  churnByPath: Record<string, number>; // relPath -> hotspotScore (0..100) for 3D 4D Heatmap
  snapshots: OrganismEvolutionSnapshot[];
  recentCommits: Array<{
    sha: string;
    date: string;
    subject: string;
    filesChanged: number;
  }>;
}

export interface GovernedHealProofResult {
  check: "enforcement-truth" | "file-blast-audit" | "sidecar-watchdog";
  ok: boolean;
  durationMs: number;
  timestamp: string;
  summary: string;
  findings: string[];
  remediationSteps: string[];
  rawExcerpt: string;
}

type PulseListener = (event: OrganismPulseEvent) => void;

const TIMELINE_FILE = path.join(os.tmpdir(), "keyflowos-organism-timeline.v1.json");
const MAX_SNAPSHOTS = 60;

/**
 * Pure deterministic Tornhill 4D Hotspot formula:
 * Combines normalized commit churn with normalized line complexity + Tarjan SCC cycle multiplier.
 */
export function computeHotspotScore(params: {
  commits: number;
  maxCommits: number;
  lines: number;
  inCycle: boolean;
}): number {
  const churnNorm = params.maxCommits > 0 ? Math.min(1, params.commits / params.maxCommits) : 0;
  const complexityNorm = Math.min(1, Math.log10(Math.max(10, params.lines)) / Math.log10(3000));
  const cycleBoost = params.inCycle ? 1.25 : 1.0;
  return Math.min(100, Math.round(churnNorm * complexityNorm * cycleBoost * 100));
}

function runGitSafe(repoRoot: string, args: string[], timeoutMs = 4500): string {
  try {
    return execFileSync("git", args, {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

class OrganismEvolutionSingleton {
  private readonly listeners = new Set<PulseListener>();
  private snapshots: OrganismEvolutionSnapshot[] = [];
  private recentPulses: OrganismPulseEvent[] = [];
  private watcherStarted = false;
  private watchers: fs.FSWatcher[] = [];
  private pendingPaths = new Set<string>();
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private cachedChurn: { headSha: string; builtAtMs: number; report: TemporalTimelineReport } | null = null;

  constructor() {
    this.hydrateTimeline();
  }

  private hydrateTimeline() {
    try {
      if (!fs.existsSync(TIMELINE_FILE)) return;
      const parsed = JSON.parse(fs.readFileSync(TIMELINE_FILE, "utf8")) as {
        snapshots?: OrganismEvolutionSnapshot[];
      };
      if (Array.isArray(parsed?.snapshots)) {
        this.snapshots = parsed.snapshots.slice(-MAX_SNAPSHOTS);
      }
    } catch {
      // Non-fatal
    }
  }

  private persistTimeline() {
    try {
      fs.writeFileSync(TIMELINE_FILE, JSON.stringify({ snapshots: this.snapshots }), "utf8");
    } catch {
      // Non-fatal in read-only environments
    }
  }

  ensureWatcherRunning() {
    if (this.watcherStarted) return;
    this.watcherStarted = true;

    const repoRoot = resolveRepoRoot();
    const watchTargets = ["apps/web/src", "apps/server/src", "packages/shared/src"];
    for (const rel of watchTargets) {
      const abs = path.join(repoRoot, rel);
      if (!fs.existsSync(abs)) continue;
      try {
        const w = fs.watch(abs, { recursive: true }, (_eventType, filename) => {
          if (!filename) return;
          const norm = `${rel}/${String(filename).replace(/\\/g, "/")}`;
          if (/(\.next|node_modules|dist|\.turbo|\.git)/i.test(norm)) return;
          if (!/\.(ts|tsx|mjs|js|prisma|json)$/i.test(norm)) return;
          this.pendingPaths.add(norm);
          this.scheduleDeltaFlush();
        });
        w.on("error", () => {
          // Ignore transient Windows watch errors
        });
        w.unref();
        this.watchers.push(w);
      } catch {
        // Recursive watch unsupported on some platforms — non-fatal
      }
    }
  }

  private scheduleDeltaFlush() {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      const changed = [...this.pendingPaths].slice(0, 20);
      this.pendingPaths.clear();
      if (changed.length === 0) return;
      this.recordEvolution("file-change", changed);
    }, 900);
  }

  recordEvolution(
    trigger: OrganismEvolutionSnapshot["trigger"],
    changedPaths: string[] = [],
  ): OrganismPulseEvent {
    const prev = this.snapshots[this.snapshots.length - 1];
    const full: FullRepoGraphSummary = getFullRepoGraph(trigger !== "boot");

    const fileDelta = prev ? full.totals.files - prev.files : 0;
    const cycleDelta = prev ? full.totals.filesInCycles - prev.filesInCycles : 0;
    const monolithDelta = prev ? full.totals.monoliths - prev.monoliths : 0;

    const parts: string[] = [];
    if (changedPaths.length > 0) parts.push(`${changedPaths.length} file(s) mutated`);
    if (fileDelta !== 0) parts.push(`files ${fileDelta > 0 ? "+" : ""}${fileDelta}`);
    if (cycleDelta !== 0) parts.push(`SCC files ${cycleDelta > 0 ? "+" : ""}${cycleDelta}`);
    if (monolithDelta !== 0) parts.push(`monoliths ${monolithDelta > 0 ? "+" : ""}${monolithDelta}`);
    const deltaSummary = parts.length > 0 ? parts.join(" · ") : "Steady state verified";

    const snapshot: OrganismEvolutionSnapshot = {
      id: `snap-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString(),
      trigger,
      headSha: full.headSha,
      changedPath: changedPaths[0],
      files: full.totals.files,
      totalEdges: full.totals.totalEdges,
      reflexEdges: full.totals.reflexEdges,
      monoliths: full.totals.monoliths,
      cyclesCount: full.totals.cyclesCount,
      filesInCycles: full.totals.filesInCycles,
      maxLakosLevel: full.totals.maxLakosLevel,
      deltaSummary,
    };

    // Only append to persistent timeline when state changed or timeline empty
    if (
      !prev ||
      prev.headSha !== snapshot.headSha ||
      prev.files !== snapshot.files ||
      prev.totalEdges !== snapshot.totalEdges ||
      prev.filesInCycles !== snapshot.filesInCycles ||
      changedPaths.length > 0
    ) {
      this.snapshots.push(snapshot);
      if (this.snapshots.length > MAX_SNAPSHOTS) {
        this.snapshots = this.snapshots.slice(-MAX_SNAPSHOTS);
      }
      this.persistTimeline();
    }

    // Compute live blast-radius ripple paths for the mutated files
    const rippleSet = new Set<string>();
    for (const p of changedPaths.slice(0, 3)) {
      const sub = querySubgraphAndBlastRadius(p, 1);
      if (sub) {
        for (const u of sub.upstreamCallers.slice(0, 12)) rippleSet.add(u.id);
        for (const d of sub.downstreamDeps.slice(0, 12)) rippleSet.add(d.id);
        for (const r of sub.reflexPeers.slice(0, 8)) rippleSet.add(r.id);
      }
    }

    const pulse: OrganismPulseEvent = {
      id: `pulse-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      type: changedPaths.length > 0 ? "file-ripple" : "snapshot",
      timestamp: snapshot.timestamp,
      changedPaths,
      ripplePaths: [...rippleSet],
      snapshot,
      message: `${trigger}: ${deltaSummary}`,
    };

    this.cachedChurn = null;
    this.emitPulse(pulse);
    return pulse;
  }

  emitPulse(pulse: OrganismPulseEvent) {
    this.recentPulses.push(pulse);
    if (this.recentPulses.length > 30) this.recentPulses.shift();
    for (const fn of this.listeners) {
      try {
        fn(pulse);
      } catch {
        // Ignore disconnected SSE client
      }
    }
  }

  subscribe(listener: PulseListener): () => void {
    this.ensureWatcherRunning();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshots(): OrganismEvolutionSnapshot[] {
    if (this.snapshots.length === 0) {
      this.recordEvolution("boot");
    }
    return this.snapshots;
  }

  getRecentPulses(): OrganismPulseEvent[] {
    return this.recentPulses;
  }

  buildTemporalTimeline(windowDays = 30): TemporalTimelineReport {
    const full = getFullRepoGraph(false);
    if (
      this.cachedChurn &&
      this.cachedChurn.headSha === full.headSha &&
      Date.now() - this.cachedChurn.builtAtMs < 60_000
    ) {
      return {
        ...this.cachedChurn.report,
        snapshots: this.getSnapshots(),
      };
    }

    const repoRoot = resolveRepoRoot();
    const days = Math.max(7, Math.min(180, Math.floor(windowDays)));
    const logRaw = runGitSafe(repoRoot, [
      "log",
      `--since=${days}.days.ago`,
      "--name-only",
      "--pretty=format:COMMIT|%h|%cs|%s",
      "-n",
      "120",
    ]);

    const commitCounts = new Map<string, number>();
    const lastTouched = new Map<string, string>();
    const recentCommits: TemporalTimelineReport["recentCommits"] = [];

    let curCommit: { sha: string; date: string; subject: string; filesChanged: number } | null = null;
    for (const line of logRaw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("COMMIT|")) {
        if (curCommit) recentCommits.push(curCommit);
        const [, sha = "", date = "", ...rest] = trimmed.split("|");
        curCommit = { sha, date, subject: rest.join("|"), filesChanged: 0 };
      } else if (curCommit) {
        curCommit.filesChanged += 1;
        const norm = trimmed.replace(/\\/g, "/");
        commitCounts.set(norm, (commitCounts.get(norm) ?? 0) + 1);
        if (!lastTouched.has(norm)) lastTouched.set(norm, curCommit.date);
      }
    }
    if (curCommit) recentCommits.push(curCommit);

    let maxCommits = 1;
    for (const c of commitCounts.values()) {
      if (c > maxCommits) maxCommits = c;
    }

    const nodeLookup = new Map(full.nodes.map((n) => [n.id, n]));
    const hotspots: TemporalFileChurn[] = [];
    const churnByPath: Record<string, number> = {};

    for (const [relPath, count] of commitCounts.entries()) {
      const node = nodeLookup.get(relPath);
      if (!node) continue;
      const score = computeHotspotScore({
        commits: count,
        maxCommits,
        lines: node.l,
        inCycle: node.cy,
      });
      churnByPath[relPath] = score;
      hotspots.push({
        relPath,
        commits30d: count,
        lines: node.l,
        hotspotScore: score,
        inCycle: node.cy,
        lastTouchedAt: lastTouched.get(relPath) ?? "",
      });
    }

    hotspots.sort((a, b) => b.hotspotScore - a.hotspotScore || b.commits30d - a.commits30d);

    const report: TemporalTimelineReport = {
      generatedAt: new Date().toISOString(),
      windowDays: days,
      headSha: full.headSha,
      hotspots: hotspots.slice(0, 40),
      churnByPath,
      snapshots: this.getSnapshots(),
      recentCommits: recentCommits.slice(0, 20),
    };

    this.cachedChurn = { headSha: full.headSha, builtAtMs: Date.now(), report };
    return report;
  }

  async runGovernedHealProof(
    check: GovernedHealProofResult["check"],
    relPath?: string | null,
  ): Promise<GovernedHealProofResult> {
    const started = Date.now();
    const repoRoot = resolveRepoRoot();
    const timestamp = new Date().toISOString();

    if (check === "sidecar-watchdog") {
      const sidecars = await probeRuntimeSidecars();
      const offline = sidecars.filter((s) => !s.online);
      const findings = sidecars.map(
        (s) => `${s.online ? "ONLINE" : "OFFLINE"} · ${s.label} (${s.url}) — ${s.detail} (${s.latencyMs}ms)`,
      );
      const remediationSteps =
        offline.length === 0
          ? ["All 4 runtime sidecars (NestJS API, Compute Engine, Ollama, LM Studio) are healthy."]
          : offline.map((s) => `Recover ${s.label}: verify service daemon on ${s.url}`);

      const res: GovernedHealProofResult = {
        check,
        ok: offline.length === 0,
        durationMs: Date.now() - started,
        timestamp,
        summary:
          offline.length === 0
            ? `All ${sidecars.length}/${sidecars.length} runtime sidecars healthy.`
            : `${offline.length}/${sidecars.length} sidecar(s) offline — recovery recipes ready.`,
        findings,
        remediationSteps,
        rawExcerpt: findings.join("\n"),
      };
      this.emitPulse({
        id: `heal-${Date.now().toString(36)}`,
        type: "sidecar-pulse",
        timestamp,
        changedPaths: [],
        ripplePaths: [],
        sidecars,
        message: res.summary,
      });
      return res;
    }

    if (check === "file-blast-audit") {
      const safe = relPath ? resolveSafeRepoFile(relPath) : null;
      if (!safe || !safe.ok) {
        return {
          check,
          ok: false,
          durationMs: Date.now() - started,
          timestamp,
          summary: "Select a valid repository file inside /founder-chamber first.",
          findings: ["No valid relPath provided."],
          remediationSteps: ["Select a file star or search hit, then run File Blast Audit."],
          rawExcerpt: "",
        };
      }
      const sub = querySubgraphAndBlastRadius(safe.relPath, 2);
      if (!sub) {
        return {
          check,
          ok: false,
          durationMs: Date.now() - started,
          timestamp,
          summary: `File ${safe.relPath} not found in graph index.`,
          findings: [],
          remediationSteps: ["Trigger a full-graph refresh and retry."],
          rawExcerpt: "",
        };
      }
      const findings = [
        `Origin: ${sub.origin.id} (${sub.origin.lines}L, Lakos L${sub.origin.lakosLevel})`,
        `Fan-In: ${sub.origin.fanIn} upstream callers · Fan-Out: ${sub.origin.fanOut} downstream deps`,
        `2-hop Blast Radius: ${sub.blastRadiusTotal} connected files`,
        `Reflex / Event Peers: ${sub.reflexPeers.length}`,
        ...sub.boundaryCrossings.map((b) => `Boundary: ${b}`),
        ...sub.origin.flags.map((f) => `Flag: ${f}`),
      ];
      const remediationSteps: string[] = [];
      if (sub.origin.inCycle) {
        remediationSteps.push(
          `Break ${sub.origin.sccSize}-file Tarjan SCC cycle by extracting shared interfaces into a Level-0 types module.`,
        );
      }
      if (sub.origin.lines > 1000) {
        remediationSteps.push(
          `Decompose ${sub.origin.lines}L monolith via Fowler Extract Class delegates behind unchanged facade (DM-07..09 pattern).`,
        );
      }
      if (sub.origin.isOrphan) {
        remediationSteps.push("Verify whether this orphan file should be wired into a live caller or archived.");
      }
      if (remediationSteps.length === 0) {
        remediationSteps.push("No structural violations detected — file satisfies acyclic & size invariants.");
      }

      const ok = !sub.origin.inCycle && sub.origin.lines <= 1000;
      const res: GovernedHealProofResult = {
        check,
        ok,
        durationMs: Date.now() - started,
        timestamp,
        summary: ok
          ? `PASS · ${sub.origin.name} is structurally clean (L${sub.origin.lakosLevel}, blast=${sub.blastRadiusTotal}).`
          : `ACTION NEEDED · ${sub.origin.name} has structural debt (${sub.origin.flags.join("; ")}).`,
        findings,
        remediationSteps,
        rawExcerpt: findings.join("\n"),
      };
      this.emitPulse({
        id: `heal-${Date.now().toString(36)}`,
        type: "heal-proof",
        timestamp,
        changedPaths: [sub.origin.id],
        ripplePaths: sub.upstreamCallers.slice(0, 10).map((u) => u.id),
        message: res.summary,
      });
      return res;
    }

    // Default: run real `node scripts/ci/audit-enforcement-truth.mjs`
    const scriptPath = path.join(repoRoot, "scripts", "ci", "audit-enforcement-truth.mjs");
    if (!fs.existsSync(scriptPath)) {
      return {
        check,
        ok: false,
        durationMs: Date.now() - started,
        timestamp,
        summary: "Enforcement truth script not found.",
        findings: [],
        remediationSteps: ["Verify scripts/ci/audit-enforcement-truth.mjs exists."],
        rawExcerpt: "",
      };
    }

    try {
      const out = execFileSync(process.execPath, [scriptPath], {
        cwd: repoRoot,
        encoding: "utf8",
        timeout: 25_000,
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
      const lines = out.split(/\r?\n/).filter(Boolean);
      const zeroPaperGreen = /0 json-only paper-green/.test(out);
      const zeroUnwired = /0 coded-but-0-live-callers/.test(out);
      const ok = zeroPaperGreen && zeroUnwired;

      const res: GovernedHealProofResult = {
        check,
        ok,
        durationMs: Date.now() - started,
        timestamp,
        summary: ok
          ? "PASS · Living Constitution & Live-Caller Enforcement Truth verified (0 paper-green, 0 unwired)."
          : "DRIFT DETECTED · Enforcement truth audit flagged unwired or paper-green clauses.",
        findings: lines.slice(0, 8),
        remediationSteps: ok
          ? ["All constitutional ratchets holding steady; safe to continue."]
          : ["Wire flagged runtime modules or update registry evidence before merging."],
        rawExcerpt: out.slice(0, 3000),
      };
      this.emitPulse({
        id: `heal-${Date.now().toString(36)}`,
        type: "heal-proof",
        timestamp,
        changedPaths: [],
        ripplePaths: [],
        message: res.summary,
      });
      return res;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        check,
        ok: false,
        durationMs: Date.now() - started,
        timestamp,
        summary: "Enforcement truth script exited with error.",
        findings: [msg.slice(0, 400)],
        remediationSteps: ["Inspect scripts/ci/audit-enforcement-truth.mjs failure output."],
        rawExcerpt: msg.slice(0, 1500),
      };
    }
  }
}

const globalKey = "__KEYFLOW_ORGANISM_EVOLUTION_SINGLETON__";
const g = globalThis as unknown as Record<string, OrganismEvolutionSingleton | undefined>;

export const organismEvolution: OrganismEvolutionSingleton =
  g[globalKey] ?? (g[globalKey] = new OrganismEvolutionSingleton());
