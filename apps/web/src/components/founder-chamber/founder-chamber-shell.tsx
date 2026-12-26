"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Cpu,
  FileCode2,
  KeyRound,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Unlock,
} from "lucide-react";
import { getStoredToken } from "@/lib/workspace";
import type {
  CodeLayerCategory,
  FileInspectionReport,
  FounderChamberGraph,
} from "@/lib/founder-chamber/codebase-scanner";
import type {
  FullRepoGraphSummary,
  FullWorkspaceSearchHit,
  SubgraphBlastRadiusResult,
} from "@/lib/founder-chamber/full-repo-graph-engine";
import type {
  GovernedHealProofResult,
  OrganismPulseEvent,
  TemporalTimelineReport,
} from "@/lib/founder-chamber/evolution-engine";
import type { ChamberGitDiffReport } from "@/lib/founder-chamber/git-diff-inspector";
import type { KeyMeshStatus } from "@/lib/key-mesh/key-mesh-orchestrator";

const DynamicOrganism3D = dynamic(
  () => import("./founder-code-organism-3d").then((m) => m.FounderCodeOrganism3D),
  { ssr: false },
);

interface GovernedProposalResponse {
  engine: string;
  model: string;
  costUsd: number;
  explanation: string;
  risks: string[];
  governedProposal: {
    title: string;
    readOnlyNotice: string;
    steps: string[];
  };
}

type FilterMode = "all" | "hotspots" | CodeLayerCategory;

export function FounderChamberShell() {
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [passkey, setPasskey] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [graph, setGraph] = useState<FounderChamberGraph | null>(null);
  const [mesh, setMesh] = useState<KeyMeshStatus | null>(null);
  const [filter, setFilter] = useState<FilterMode>("all");
  const [search, setSearch] = useState("");
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<FileInspectionReport | null>(null);
  const [startLine, setStartLine] = useState(1);
  const [endLine, setEndLine] = useState(100);
  const [question, setQuestion] = useState("");
  const [proposal, setProposal] = useState<GovernedProposalResponse | null>(null);
  const [proposing, setProposing] = useState(false);
  const [copiedProposal, setCopiedProposal] = useState(false);
  const [diffReport, setDiffReport] = useState<ChamberGitDiffReport | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  // ORG-03: 100% Full-Codebase Galaxy + Subgraph Blast-Radius & Reflex Focus Mode
  const [fullGraph, setFullGraph] = useState<FullRepoGraphSummary | null>(null);
  const [fullMode, setFullMode] = useState(false);
  const [loadingFullGraph, setLoadingFullGraph] = useState(false);
  const [activeSubgraph, setActiveSubgraph] = useState<SubgraphBlastRadiusResult | null>(null);
  const [globalFilter, setGlobalFilter] = useState<
    "all" | "cycles" | "monoliths" | "keystones" | "orphans" | "reflexes"
  >("all");
  const [globalHits, setGlobalHits] = useState<FullWorkspaceSearchHit[]>([]);

  // EVO-03: Continuous Live Evolution SSE + 4D Temporal Churn Heatmap + Governed Self-Heal Proof
  const [sseConnected, setSseConnected] = useState(false);
  const [livePulses, setLivePulses] = useState<OrganismPulseEvent[]>([]);
  const [liveRipplePaths, setLiveRipplePaths] = useState<string[]>([]);
  const [timeline, setTimeline] = useState<TemporalTimelineReport | null>(null);
  const [showChurnHeatmap, setShowChurnHeatmap] = useState(false);
  const [healProof, setHealProof] = useState<GovernedHealProofResult | null>(null);
  const [runningHeal, setRunningHeal] = useState(false);

  const loadTemporalTimeline = async () => {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch("/api/founder-chamber/timeline?days=30", { headers, cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { report: TemporalTimelineReport };
      setTimeline(data.report);
    }
  };

  const handleRunHealProof = async (
    check: GovernedHealProofResult["check"],
    relPath?: string,
  ) => {
    setRunningHeal(true);
    try {
      const token = getStoredToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/founder-chamber/heal", {
        method: "POST",
        headers,
        body: JSON.stringify({ check, relPath }),
      });
      if (res.ok) {
        const data = (await res.json()) as { result: GovernedHealProofResult };
        setHealProof(data.result);
      }
    } finally {
      setRunningHeal(false);
    }
  };

  // Subscribe to live Evolution SSE stream whenever Chamber is unlocked
  useEffect(() => {
    if (!unlocked) return;
    const es = new EventSource("/api/founder-chamber/stream");
    es.addEventListener("hello", (ev) => {
      setSseConnected(true);
      try {
        const data = JSON.parse((ev as MessageEvent).data) as {
          recentPulses?: OrganismPulseEvent[];
        };
        if (Array.isArray(data.recentPulses)) {
          setLivePulses(data.recentPulses.slice(-6).reverse());
        }
      } catch {
        // Ignore parse error
      }
    });
    es.addEventListener("pulse", (ev) => {
      try {
        const pulse = JSON.parse((ev as MessageEvent).data) as OrganismPulseEvent;
        setLivePulses((prev) => [pulse, ...prev].slice(0, 8));
        const ripples = [...pulse.changedPaths, ...pulse.ripplePaths];
        if (ripples.length > 0) {
          setLiveRipplePaths(ripples);
        }
      } catch {
        // Ignore parse error
      }
    });
    es.onerror = () => {
      setSseConnected(false);
    };
    return () => {
      es.close();
      setSseConnected(false);
    };
  }, [unlocked]);

  const loadFullWorkspaceGraph = async () => {
    setLoadingFullGraph(true);
    try {
      const token = getStoredToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/founder-chamber/full-graph", { headers, cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { fullGraph: FullRepoGraphSummary };
        setFullGraph(data.fullGraph);
        setFullMode(true);
      }
    } finally {
      setLoadingFullGraph(false);
    }
  };

  const loadSubgraphForFile = async (relPath: string) => {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(
      `/api/founder-chamber/subgraph?relPath=${encodeURIComponent(relPath)}&depth=2`,
      { headers, cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { subgraph: SubgraphBlastRadiusResult };
      setActiveSubgraph(data.subgraph);
    }
  };

  const runGlobalSearch = async (
    q: string,
    flt: "all" | "cycles" | "monoliths" | "keystones" | "orphans" | "reflexes",
  ) => {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(
      `/api/founder-chamber/subgraph?q=${encodeURIComponent(q)}&filter=${flt}&limit=60`,
      { headers, cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { hits: FullWorkspaceSearchHit[] };
      setGlobalHits(data.hits);
    }
  };

  const handleLoadDiff = async (relPath?: string) => {
    setLoadingDiff(true);
    try {
      const token = getStoredToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const qs = relPath ? `?relPath=${encodeURIComponent(relPath)}` : "";
      const res = await fetch(`/api/founder-chamber/diff${qs}`, { headers, cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { report: ChamberGitDiffReport };
        setDiffReport(data.report);
      }
    } finally {
      setLoadingDiff(false);
    }
  };

  const loadChamberGraph = async () => {
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch("/api/founder-chamber/graph", { headers, cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { graph: FounderChamberGraph; mesh: KeyMeshStatus };
      setGraph(data.graph);
      setMesh(data.mesh);
      setUnlocked(true);
      if (!selectedModuleId && data.graph.modules.length > 0) {
        setSelectedModuleId(data.graph.modules[0].id);
      }
      return true;
    }
    setUnlocked(false);
    return false;
  };

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    fetch("/api/founder-chamber/graph", { headers, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ graph: FounderChamberGraph; mesh: KeyMeshStatus }>) : null))
      .then((data) => {
        if (!active) return;
        if (data) {
          setGraph(data.graph);
          setMesh(data.mesh);
          setUnlocked(true);
          if (data.graph.modules.length > 0) setSelectedModuleId(data.graph.modules[0].id);
        } else {
          setUnlocked(false);
        }
      })
      .catch(() => {
        if (active) setUnlocked(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleUnlock = async (useJwtOnly = false) => {
    setUnlocking(true);
    setAuthErr(null);
    try {
      const token = getStoredToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/founder-chamber/unlock", {
        method: "POST",
        headers,
        body: JSON.stringify(useJwtOnly ? {} : { passkey }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthErr(err.error || "Access denied.");
        return;
      }
      setPasskey("");
      await loadChamberGraph();
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = async () => {
    await fetch("/api/founder-chamber/lock", { method: "POST" });
    setGraph(null);
    setSelectedFile(null);
    setProposal(null);
    setUnlocked(false);
  };

  const handleInspectFile = async (relPath: string, s = 1, e = 100) => {
    setProposal(null);
    const token = getStoredToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch("/api/founder-chamber/inspect", {
      method: "POST",
      headers,
      body: JSON.stringify({ relPath, startLine: s, endLine: e }),
    });
    if (res.ok) {
      const data = (await res.json()) as { report: FileInspectionReport };
      setSelectedFile(data.report);
      setStartLine(data.report.snippet.startLine);
      setEndLine(data.report.snippet.endLine);
      if (fullMode) {
        void loadSubgraphForFile(data.report.relPath);
      }
    }
  };

  const handlePropose = async (useLocalAi: boolean) => {
    if (!selectedFile) return;
    setProposing(true);
    try {
      const token = getStoredToken();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch("/api/founder-chamber/propose", {
        method: "POST",
        headers,
        body: JSON.stringify({
          relPath: selectedFile.relPath,
          startLine,
          endLine,
          question,
          useLocalAi,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { analysis: GovernedProposalResponse };
        setProposal(data.analysis);
      }
    } finally {
      setProposing(false);
    }
  };

  const visibleModules = useMemo(() => {
    if (!graph) return [];
    const q = search.trim().toLowerCase();
    return graph.modules.filter((m) => {
      if (filter === "hotspots" && m.health === "healthy") return false;
      if (filter !== "all" && filter !== "hotspots" && m.category !== filter) return false;
      if (!q) return true;
      return (
        m.label.toLowerCase().includes(q) ||
        m.rootPath.toLowerCase().includes(q) ||
        m.files.some((f) => f.name.toLowerCase().includes(q) || f.relPath.toLowerCase().includes(q))
      );
    });
  }, [graph, filter, search]);

  const activeModule = useMemo(
    () => visibleModules.find((m) => m.id === selectedModuleId) ?? visibleModules[0] ?? null,
    [visibleModules, selectedModuleId],
  );

  // ── LOCKED SOVEREIGN GATE ──
  if (unlocked === false) {
    return (
      <div className="min-h-dvh w-full bg-[#000000] text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-[hsl(24_95%_55%/0.3)] bg-[hsl(20_14%_5%/0.95)] p-6 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-2xl bg-[hsl(24_95%_53%/0.15)] border border-[hsl(24_95%_55%/0.35)] flex items-center justify-center text-[hsl(24_95%_64%)]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-wide">Private Founder Chamber</h1>
              <p className="text-[11px] font-mono text-[hsl(30_12%_60%)]">
                Dual-Lock Sovereign 3D Code Organism · Founder Only
              </p>
            </div>
          </div>

          <p className="text-xs text-[hsl(30_14%_74%)] leading-relaxed">
            This 360° self-accounting codebase &amp; Living Constitution chamber is strictly locked.
            Authenticate with your Founder Chamber Passkey or signed-in <code className="text-white">SUPER_ADMIN</code> session.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleUnlock(false);
            }}
            className="space-y-3"
          >
            <input
              type="password"
              value={passkey}
              onChange={(e) => setPasskey(e.target.value)}
              placeholder="Enter Founder Chamber Passkey"
              autoFocus
              className="w-full rounded-xl border border-white/[0.14] bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder:text-[hsl(30_10%_48%)] focus:border-[hsl(24_95%_55%)] focus:outline-none"
            />
            {authErr && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {authErr}
              </div>
            )}
            <button
              type="submit"
              disabled={unlocking || !passkey.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[hsl(24_95%_53%)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50"
            >
              <Unlock className="h-4 w-4" />
              <span>{unlocking ? "Verifying…" : "Unlock Sovereign Chamber"}</span>
            </button>
          </form>

          <button
            type="button"
            disabled={unlocking}
            onClick={() => void handleUnlock(true)}
            className="w-full rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs text-[hsl(30_14%_80%)] hover:text-white"
          >
            Use Active SUPER_ADMIN Session
          </button>
        </div>
      </div>
    );
  }

  if (!graph) {
    return (
      <div className="min-h-dvh w-full bg-[#000000] text-white flex items-center justify-center text-xs font-mono text-[hsl(30_12%_60%)]">
        Scanning KEYFLOWOS 5-Layer Self-Accounting Code Organism…
      </div>
    );
  }

  return (
    <div className="relative min-h-dvh w-full bg-[#000000] text-[hsl(30_20%_96%)] flex flex-col lg:flex-row overflow-hidden">
      {/* Top Founder Telemetry Bar */}
      <header className="fixed top-2.5 left-2.5 right-2.5 z-30 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[hsl(24_95%_55%/0.35)] bg-[hsl(20_14%_6%/0.9)] px-3 py-1.5 text-[11px] font-mono backdrop-blur-xl">
          <ShieldCheck className="h-3.5 w-3.5 text-[hsl(24_95%_66%)]" />
          <span className="text-white font-semibold">FOUNDER CHAMBER</span>
          <span className="text-[hsl(30_12%_58%)] hidden sm:inline">
            · {graph.git.branch}@{graph.git.headSha} · {graph.totals.modules} modules · {graph.totals.files} files ·{" "}
            {graph.constitution.runtimeWired}/{graph.constitution.totalClauses} constitution · {graph.capabilityEnginesCount} engines
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <span
            className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-mono backdrop-blur-xl ${
              sseConnected
                ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"
                : "border-white/10 bg-black/60 text-white/50"
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${sseConnected ? "bg-emerald-400 animate-pulse" : "bg-white/30"}`} />
            <span>{sseConnected ? "Live Evolution SSE" : "Connecting…"}</span>
          </span>
          <button
            type="button"
            disabled={loadingFullGraph}
            onClick={() => {
              if (fullMode) {
                setFullMode(false);
                setActiveSubgraph(null);
              } else if (fullGraph) {
                setFullMode(true);
              } else {
                void loadFullWorkspaceGraph().then(() => runGlobalSearch(search, globalFilter));
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold backdrop-blur-xl transition-colors ${
              fullMode
                ? "border-[hsl(24_95%_55%/0.7)] bg-[hsl(24_95%_53%)] text-white"
                : "border-[hsl(173_60%_45%/0.45)] bg-[hsl(20_14%_6%/0.9)] text-[hsl(173_75%_68%)] hover:text-white"
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>
              {loadingFullGraph
                ? "Indexing 100%…"
                : fullMode && fullGraph
                  ? `100% Full Repo (${fullGraph.totals.files.toLocaleString()})`
                  : "100% Full Codebase (3D)"}
            </span>
          </button>
          {mesh && (
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-[hsl(173_60%_45%/0.3)] bg-[hsl(20_14%_6%/0.9)] px-3 py-1.5 text-[10px] font-mono text-[hsl(173_65%_64%)] backdrop-blur-xl">
              <Cpu className="h-3 w-3" />
              <span>
                {mesh.host.hostname} ·{" "}
                {mesh.localRuntimes.filter((r) => r.online && r.models.length > 0).length} Local AI online
              </span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void handleLock()}
            className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-[hsl(20_14%_6%/0.9)] px-3 py-1.5 text-[11px] text-[hsl(30_14%_80%)] hover:text-white backdrop-blur-xl"
          >
            <Lock className="h-3 w-3" />
            <span>Lock</span>
          </button>
        </div>
      </header>

      {/* 360° Living 3D Code Organism Stage */}
      <div className="relative flex-1 min-h-[50dvh] lg:min-h-dvh bg-[#000000]">
        <div className="h-[50dvh] lg:h-dvh w-full">
          <DynamicOrganism3D
            graph={graph}
            visibleModules={visibleModules}
            selectedModuleId={activeModule?.id ?? null}
            fullGraph={fullMode ? fullGraph : null}
            activeSubgraph={fullMode ? activeSubgraph : null}
            churnByPath={fullMode && showChurnHeatmap ? timeline?.churnByPath ?? null : null}
            liveRipplePaths={liveRipplePaths}
            onSelectFile={(relPath) => {
              void handleInspectFile(relPath, 1, 100);
              void loadSubgraphForFile(relPath);
            }}
            onSelectModule={(id) => {
              setSelectedModuleId(id);
              setSelectedFile(null);
              setProposal(null);
              setActiveSubgraph(null);
            }}
          />
        </div>

        {/* Bottom Floating Conflict & Layer Radar Pills */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/[0.1] bg-[hsl(20_14%_6%/0.9)] px-2.5 py-1.5 backdrop-blur-xl max-w-[95vw]">
          {(
            [
              { id: "all", label: `All (${graph.totals.modules})` },
              { id: "hotspots", label: `Conflicts & Monoliths (${graph.totals.conflicts + graph.totals.monoliths})` },
              { id: "server", label: "Server" },
              { id: "web", label: "Web" },
              { id: "mesh-io", label: "Mesh & I/O" },
              { id: "packages", label: "DB" },
              { id: "constitution", label: "Constitution" },
              { id: "memory", label: "Memory" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-xl px-2 py-1 text-[10px] font-medium transition-colors ${
                filter === f.id
                  ? "bg-[hsl(24_95%_53%)] text-white"
                  : "text-[hsl(30_14%_72%)] hover:text-white"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Right-Hand Omnidirectional Code, I/O, Conflict & Governed Proposal Inspector */}
      <aside className="relative z-20 w-full lg:w-[440px] lg:h-dvh lg:overflow-y-auto border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[hsl(20_14%_5%/0.97)] p-4 pt-4 lg:pt-16 flex flex-col gap-3">
        {/* Search across all modules & files (or 100% of workspace in Full Mode) */}
        <div className="space-y-1.5">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-[hsl(30_12%_55%)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                const v = e.target.value;
                setSearch(v);
                if (fullMode) void runGlobalSearch(v, globalFilter);
              }}
              placeholder={
                fullMode
                  ? "Search all 3,573+ files, exports, or reflex events (kf:*, @OnEvent)…"
                  : "Search module, file, or I/O path…"
              }
              className="w-full rounded-xl border border-white/[0.1] bg-black/50 pl-8 pr-3 py-2 text-xs text-white placeholder:text-[hsl(30_10%_48%)]"
            />
          </div>
          {fullMode && fullGraph && (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: "all", label: `All (${fullGraph.totals.files})` },
                    { id: "cycles", label: `SCC Cycles (${fullGraph.totals.filesInCycles})` },
                    { id: "monoliths", label: `Monoliths (${fullGraph.totals.monoliths})` },
                    { id: "keystones", label: "Keystones" },
                    { id: "orphans", label: `Orphans (${fullGraph.totals.orphans})` },
                    { id: "reflexes", label: `Reflexes (${fullGraph.totals.reflexEdges})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setGlobalFilter(tab.id);
                      void runGlobalSearch(search, tab.id);
                    }}
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-mono transition-colors ${
                      globalFilter === tab.id
                        ? "bg-[hsl(24_95%_53%)] text-white"
                        : "border border-white/10 bg-white/[0.03] text-white/70 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1 text-center font-mono text-[9px]">
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-1">
                  <div className="text-white/50">Edges</div>
                  <div className="text-teal-300 font-bold">{fullGraph.totals.totalEdges.toLocaleString()}</div>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-1">
                  <div className="text-white/50">SCCs</div>
                  <div className="text-rose-300 font-bold">{fullGraph.totals.cyclesCount}</div>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-1">
                  <div className="text-white/50">Max Lv</div>
                  <div className="text-amber-300 font-bold">L{fullGraph.totals.maxLakosLevel}</div>
                </div>
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-1">
                  <div className="text-white/50">Scan</div>
                  <div className="text-emerald-300 font-bold">{fullGraph.scanDurationMs}ms</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 5-Layer Constitutional & Memory Health Strip */}
        <div className="grid grid-cols-3 gap-1.5 text-center font-mono">
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2">
            <div className="text-[10px] text-[hsl(30_12%_56%)]">Monoliths</div>
            <div className="text-xs font-bold text-amber-400">{graph.totals.monoliths}</div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2">
            <div className="text-[10px] text-[hsl(30_12%_56%)]">Conflicts</div>
            <div className="text-xs font-bold text-rose-400">{graph.totals.conflicts}</div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2">
            <div className="text-[10px] text-[hsl(30_12%_56%)]">Memory</div>
            <div className="text-xs font-bold text-emerald-300">{graph.memory.graphSizeKB} KB</div>
          </div>
        </div>

        {/* EVO-03: 4D Temporal Churn Heatmap + Governed Self-Heal Proof Controls */}
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 space-y-1.5">
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => {
                const next = !showChurnHeatmap;
                setShowChurnHeatmap(next);
                if (next && !timeline) void loadTemporalTimeline();
                if (next && !fullMode) void loadFullWorkspaceGraph();
              }}
              className={`rounded-lg px-2 py-1 text-[10px] font-mono transition-colors ${
                showChurnHeatmap
                  ? "bg-rose-500/80 text-white"
                  : "border border-white/10 bg-white/[0.04] text-white/80 hover:text-white"
              }`}
            >
              {showChurnHeatmap ? "🔥 4D Churn ON" : "4D Churn Heatmap"}
            </button>
            <button
              type="button"
              disabled={runningHeal}
              onClick={() => void handleRunHealProof("enforcement-truth")}
              className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-mono text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {runningHeal ? "Proving…" : "Heal: Constitution"}
            </button>
            <button
              type="button"
              disabled={runningHeal}
              onClick={() => void handleRunHealProof("sidecar-watchdog")}
              className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-mono text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              Watchdog
            </button>
          </div>

          {livePulses.length > 0 && (
            <div className="text-[9px] font-mono text-amber-200/90 truncate">
              ⚡ Live: {livePulses[0].message}
            </div>
          )}

          {healProof && (
            <div
              className={`rounded-lg border p-2 text-[10px] space-y-1 ${
                healProof.ok
                  ? "border-emerald-400/30 bg-emerald-950/30 text-emerald-100"
                  : "border-rose-400/30 bg-rose-950/30 text-rose-100"
              }`}
            >
              <div className="flex items-center justify-between font-mono text-[9px]">
                <span>{healProof.check} ({healProof.durationMs}ms)</span>
                <button
                  type="button"
                  onClick={() => setHealProof(null)}
                  className="text-white/60 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="font-medium">{healProof.summary}</div>
              {healProof.remediationSteps.slice(0, 3).map((s, i) => (
                <div key={i} className="text-[9px] opacity-85">• {s}</div>
              ))}
            </div>
          )}

          {showChurnHeatmap && timeline && timeline.hotspots.length > 0 && (
            <div className="space-y-0.5 max-h-24 overflow-y-auto font-mono text-[9px]">
              <div className="text-rose-300 uppercase">
                Top 30d 4D Hotspots (Churn × Complexity) · {timeline.snapshots.length} snapshots
              </div>
              {timeline.hotspots.slice(0, 6).map((h) => (
                <button
                  key={h.relPath}
                  type="button"
                  onClick={() => {
                    void handleInspectFile(h.relPath, 1, 100);
                    void loadSubgraphForFile(h.relPath);
                  }}
                  className="flex w-full items-center justify-between gap-2 text-left text-white/80 hover:text-white"
                >
                  <span className="truncate">{h.relPath.split("/").pop()}</span>
                  <span className="shrink-0 text-rose-300">
                    {h.hotspotScore}pts · {h.commits30d}c · {h.lines}L
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Live External Connectors & I/O Strip */}
        <div className="flex flex-wrap gap-1">
          {graph.connectors.map((c) => (
            <span
              key={c.id}
              className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[9px] font-mono border ${
                c.ready
                  ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  : "border-white/[0.08] bg-white/[0.02] text-[hsl(30_12%_52%)]"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${c.ready ? "bg-emerald-400" : "bg-white/25"}`} />
              <span>{c.label}</span>
            </span>
          ))}
        </div>

        {/* Module Selector Pills */}
        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
          {visibleModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => {
                setSelectedModuleId(mod.id);
                setSelectedFile(null);
                setProposal(null);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium ${
                activeModule?.id === mod.id
                  ? "bg-[hsl(24_95%_53%)] text-white"
                  : "border border-white/[0.08] bg-white/[0.03] text-[hsl(30_14%_74%)] hover:text-white"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  mod.health === "conflict"
                    ? "bg-rose-400"
                    : mod.health === "warning"
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                }`}
              />
              <span>{mod.label.replace(/^[^·]+·\s*/, "")}</span>
            </button>
          ))}
        </div>

        {/* Selected File Deep Computational Inspector OR Module File List */}
        {selectedFile ? (
          <div className="space-y-3 flex-1">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setProposal(null);
                }}
                className="text-[11px] text-[hsl(24_95%_66%)] hover:underline"
              >
                ← Back to {activeModule?.label}
              </button>
              <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded-full border border-white/15 bg-white/[0.05]">
                {selectedFile.boundary} · {selectedFile.lines}L
              </span>
            </div>

            <div className="rounded-2xl border border-white/[0.1] bg-white/[0.03] p-3 space-y-2">
              <div className="text-xs font-mono font-semibold text-white break-all">
                {selectedFile.relPath}
              </div>

              {activeSubgraph && activeSubgraph.origin.id === selectedFile.relPath && (
                <div className="rounded-xl border border-cyan-400/25 bg-cyan-950/25 p-2 space-y-1.5 text-[10px]">
                  <div className="flex flex-wrap items-center justify-between gap-1 font-mono">
                    <span className="text-cyan-200 font-semibold">
                      Blast Radius: {activeSubgraph.blastRadiusTotal} · L{activeSubgraph.origin.lakosLevel} · In:{activeSubgraph.origin.fanIn} / Out:{activeSubgraph.origin.fanOut}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveSubgraph(null)}
                      className="text-white/60 hover:text-white"
                    >
                      Clear Focus
                    </button>
                  </div>
                  {activeSubgraph.boundaryCrossings.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {activeSubgraph.boundaryCrossings.map((b) => (
                        <span key={b} className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] text-rose-200">
                          {b}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-1.5 max-h-28 overflow-y-auto font-mono">
                    <div>
                      <div className="text-[9px] text-cyan-300 uppercase">Upstream Callers ({activeSubgraph.upstreamCallers.length})</div>
                      {activeSubgraph.upstreamCallers.slice(0, 6).map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => void handleInspectFile(u.id, 1, 100)}
                          className="block w-full truncate text-left text-[9px] text-cyan-100/85 hover:text-white"
                        >
                          ↑ {u.id.split("/").pop()}
                        </button>
                      ))}
                    </div>
                    <div>
                      <div className="text-[9px] text-amber-300 uppercase">Downstream Deps ({activeSubgraph.downstreamDeps.length})</div>
                      {activeSubgraph.downstreamDeps.slice(0, 6).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => void handleInspectFile(d.id, 1, 100)}
                          className="block w-full truncate text-left text-[9px] text-amber-100/85 hover:text-white"
                        >
                          ↓ {d.id.split("/").pop()}
                        </button>
                      ))}
                    </div>
                  </div>
                  {activeSubgraph.reflexPeers.length > 0 && (
                    <div className="text-[9px] font-mono text-purple-200">
                      ⚡ Reflexes ({activeSubgraph.reflexPeers.length}):{" "}
                      {activeSubgraph.reflexPeers
                        .slice(0, 4)
                        .map((r) => `${r.event} (${r.id.split("/").pop()})`)
                        .join(", ")}
                    </div>
                  )}
                </div>
              )}

              {selectedFile.ioSignals.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {selectedFile.ioSignals.map((sig) => (
                    <span
                      key={sig}
                      className="rounded-md bg-[hsl(173_60%_40%/0.18)] border border-[hsl(173_60%_45%/0.35)] px-1.5 py-0.5 text-[10px] text-[hsl(173_70%_70%)]"
                    >
                      {sig}
                    </span>
                  ))}
                </div>
              )}

              {selectedFile.flags.length > 0 && (
                <div className="space-y-1">
                  {selectedFile.flags.map((flag, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200"
                    >
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      <span>{flag}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="text-[10px] text-[hsl(30_12%_62%)]">
                <strong className="text-white">Exports ({selectedFile.exports.length}):</strong>{" "}
                {selectedFile.exports.slice(0, 8).join(", ") || "none"}
              </div>
              <div className="text-[10px] text-[hsl(30_12%_62%)]">
                <strong className="text-white">Imports ({selectedFile.imports.length}):</strong>{" "}
                {selectedFile.imports.slice(0, 6).join(", ") || "none"}
              </div>
            </div>

            {/* Segment Range Controls + Source Code Preview */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[10px] font-mono">
                <span className="text-[hsl(30_12%_58%)]">Lines:</span>
                <input
                  type="number"
                  min={1}
                  max={selectedFile.lines}
                  value={startLine}
                  onChange={(e) => setStartLine(Number(e.target.value))}
                  className="w-16 rounded-lg border border-white/10 bg-black/50 px-1.5 py-0.5 text-white"
                />
                <span>–</span>
                <input
                  type="number"
                  min={startLine}
                  max={selectedFile.lines}
                  value={endLine}
                  onChange={(e) => setEndLine(Number(e.target.value))}
                  className="w-16 rounded-lg border border-white/10 bg-black/50 px-1.5 py-0.5 text-white"
                />
                <button
                  type="button"
                  onClick={() => void handleInspectFile(selectedFile.relPath, startLine, endLine)}
                  className="rounded-lg border border-white/15 bg-white/[0.06] px-2 py-0.5 text-white hover:bg-white/[0.12]"
                >
                  Load
                </button>
                <button
                  type="button"
                  disabled={loadingDiff}
                  onClick={() => void handleLoadDiff(selectedFile.relPath)}
                  className="rounded-lg border border-teal-400/30 bg-teal-500/10 px-2 py-0.5 text-teal-200 hover:bg-teal-500/20 disabled:opacity-50"
                >
                  {loadingDiff ? "Diff…" : "Git Diff & Sidecars"}
                </button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-xl border border-white/[0.08] bg-black/70 p-2.5 text-[10px] font-mono leading-relaxed text-[hsl(30_16%_84%)]">
                {selectedFile.snippet.content}
              </pre>
              {diffReport && (
                <div className="rounded-xl border border-teal-400/25 bg-teal-950/30 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-teal-200">
                    <span>
                      git:{diffReport.branch}@{diffReport.headSha} · {diffReport.dirtyFiles.length} dirty
                    </span>
                    <button
                      type="button"
                      onClick={() => setDiffReport(null)}
                      className="text-[10px] text-white/60 hover:text-white"
                    >
                      Hide
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {diffReport.sidecars.map((sc) => (
                      <span
                        key={sc.id}
                        className={`rounded-full px-2 py-0.5 text-[9px] font-mono ${
                          sc.online
                            ? "bg-emerald-500/20 text-emerald-200"
                            : "bg-white/10 text-white/60"
                        }`}
                      >
                        {sc.online ? "●" : "○"} {sc.label} ({sc.latencyMs}ms)
                      </span>
                    ))}
                  </div>
                  {diffReport.selectedFile && (
                    <pre className="max-h-36 overflow-auto rounded-lg border border-white/10 bg-black/75 p-2 text-[9px] font-mono text-teal-100/90">
                      {diffReport.selectedFile.hasDiff
                        ? diffReport.selectedFile.diff
                        : "No unstaged or HEAD~1 diff for this file."}
                    </pre>
                  )}
                </div>
              )}
            </div>

            {/* Ask KEY to Explain & Draft Read-Only Governed Proposal */}
            <div className="rounded-2xl border border-[hsl(24_95%_55%/0.28)] bg-[hsl(24_95%_55%/0.05)] p-3 space-y-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask KEY about this file/segment or conflict…"
                className="w-full rounded-xl border border-white/[0.12] bg-black/50 px-2.5 py-1.5 text-xs text-white placeholder:text-[hsl(30_10%_48%)]"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={proposing}
                  onClick={() => void handlePropose(false)}
                  className="rounded-xl border border-white/[0.14] bg-white/[0.06] px-2.5 py-2 text-[11px] font-medium text-white hover:bg-white/[0.12] disabled:opacity-50"
                >
                  Tier 0 Audit (0ms)
                </button>
                <button
                  type="button"
                  disabled={proposing}
                  onClick={() => void handlePropose(true)}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-[hsl(24_95%_53%)] px-2.5 py-2 text-[11px] font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{proposing ? "Analyzing…" : "Local AI ($0)"}</span>
                </button>
              </div>
            </div>

            {proposal && (
              <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/[0.06] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-emerald-300">
                    {proposal.engine} ({proposal.model})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const md = `# ${proposal.governedProposal.title}\n\n${proposal.explanation}\n\n## Risks\n${proposal.risks.map((r) => `- ${r}`).join("\n")}\n\n## Governed Steps\n${proposal.governedProposal.steps.map((s) => `- ${s}`).join("\n")}`;
                      void navigator.clipboard.writeText(md);
                      setCopiedProposal(true);
                      window.setTimeout(() => setCopiedProposal(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] text-white"
                  >
                    {copiedProposal ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedProposal ? "Copied" : "Copy MD"}</span>
                  </button>
                </div>
                <p className="text-[11px] text-white/90 leading-relaxed">{proposal.explanation}</p>
                <div className="space-y-1">
                  <div className="text-[10px] font-mono uppercase text-amber-300">Flagged Risks</div>
                  <ul className="list-disc pl-4 text-[11px] text-amber-100/90 space-y-0.5">
                    {proposal.risks.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                <div className="space-y-1">
                  <div className="text-[10px] font-mono uppercase text-emerald-300">
                    Governed Proposal (Read-Only)
                  </div>
                  <ul className="list-disc pl-4 text-[11px] text-emerald-100/90 space-y-0.5">
                    {proposal.governedProposal.steps.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        ) : fullMode && globalHits.length > 0 ? (
          <div className="space-y-2 flex-1">
            <div className="text-xs font-semibold text-white">
              100% Workspace Graph ({globalHits.length} shown · {globalFilter})
            </div>
            <div className="space-y-1.5 max-h-[50dvh] overflow-y-auto pr-0.5">
              {globalHits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => {
                    void handleInspectFile(hit.id, 1, 100);
                    void loadSubgraphForFile(hit.id);
                  }}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-left hover:border-cyan-400/50 hover:bg-white/[0.05] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-white truncate">
                      <FileCode2 className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                      <span className="truncate">{hit.name}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 text-[9px] font-mono text-white/80">
                      L{hit.lakosLevel} · In:{hit.fanIn} · {hit.lines}L
                    </span>
                  </div>
                  <div className="text-[9px] font-mono text-white/50 truncate mt-0.5">
                    {hit.id} {hit.inCycle ? "· 🔴 SCC Cycle" : ""}{hit.isKeystone ? " · ★ Keystone" : ""}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2 flex-1">
            <div className="text-xs font-semibold text-white">
              {activeModule ? `${activeModule.label} (${activeModule.fileCount} files)` : "Select a module"}
            </div>
            <div className="space-y-1.5 max-h-[54dvh] overflow-y-auto pr-0.5">
              {activeModule?.files.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => void handleInspectFile(f.relPath, 1, 100)}
                  className="w-full rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2 text-left hover:border-[hsl(24_95%_55%/0.5)] hover:bg-white/[0.05] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-white truncate">
                      <FileCode2 className="h-3.5 w-3.5 text-[hsl(30_14%_62%)] shrink-0" />
                      <span className="truncate">{f.name}</span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-mono ${
                        f.health === "conflict"
                          ? "bg-rose-500/20 text-rose-300"
                          : f.health === "warning"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {f.lines}L · {f.ioKind}
                    </span>
                  </div>
                  {f.flags.length > 0 && (
                    <div className="text-[10px] text-amber-300/90 mt-1 truncate">
                      ⚠ {f.flags[0]}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
