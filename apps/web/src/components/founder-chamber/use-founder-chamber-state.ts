"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getStoredToken } from "@/lib/workspace";
import type {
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
import type {
  CompiledOrganismDnaReport,
  DnaEvolutionSimulationResult,
} from "@/lib/founder-chamber/organism-dna-compiler";
import type { ChamberGitDiffReport } from "@/lib/founder-chamber/git-diff-inspector";
import type { KeyMeshStatus } from "@/lib/key-mesh/key-mesh-orchestrator";
import type {
  FilterMode,
  GlobalFilterMode,
  GovernedProposalResponse,
} from "./founder-chamber-explore-tab";

export type CockpitTab = "overview" | "dna" | "triad" | "explore" | "activity";

function authHeaders(json = false, sessionToken?: string | null): Record<string, string> {
  const adminToken =
    typeof window !== "undefined" ? window.localStorage.getItem("kf_admin_token") : null;
  const token = adminToken || getStoredToken();
  const headers: Record<string, string> = {};
  if (json) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  if (sessionToken) headers["x-founder-session"] = sessionToken;
  return headers;
}

export function useFounderChamberState() {
  const sessionTokenRef = useRef<string | null>(null);
  const [unlocked, setUnlocked] = useState<boolean | null>(null);
  const [passkey, setPasskey] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [activeTab, setActiveTab] = useState<CockpitTab>("overview");
  const [showGuide, setShowGuide] = useState(true);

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
  const [diffReport, setDiffReport] = useState<ChamberGitDiffReport | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [fullGraph, setFullGraph] = useState<FullRepoGraphSummary | null>(null);
  const [fullMode, setFullMode] = useState(false);
  const [loadingFullGraph, setLoadingFullGraph] = useState(false);
  const [activeSubgraph, setActiveSubgraph] = useState<SubgraphBlastRadiusResult | null>(null);
  const [globalFilter, setGlobalFilter] = useState<GlobalFilterMode>("all");
  const [globalHits, setGlobalHits] = useState<FullWorkspaceSearchHit[]>([]);

  const [sseConnected, setSseConnected] = useState(false);
  const [livePulses, setLivePulses] = useState<OrganismPulseEvent[]>([]);
  const [liveRipplePaths, setLiveRipplePaths] = useState<string[]>([]);
  const [timeline, setTimeline] = useState<TemporalTimelineReport | null>(null);
  const [showChurnHeatmap, setShowChurnHeatmap] = useState(false);
  const [healProof, setHealProof] = useState<GovernedHealProofResult | null>(null);
  const [runningHeal, setRunningHeal] = useState(false);

  const [dnaReport, setDnaReport] = useState<CompiledOrganismDnaReport | null>(null);
  const [showDnaView, setShowDnaView] = useState(false);
  const [dnaSimulation, setDnaSimulation] = useState<DnaEvolutionSimulationResult | null>(null);
  const [simulatingGeneId, setSimulatingGeneId] = useState<string | null>(null);

  const loadOrganismDna = async () => {
    const res = await fetch("/api/founder-chamber/dna", { headers: authHeaders(false, sessionTokenRef.current), cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { report: CompiledOrganismDnaReport };
      setDnaReport(data.report);
    }
  };

  const handleSimulateDnaTighten = async (geneId: string, currentMaxLines: number) => {
    setSimulatingGeneId(geneId);
    try {
      const targetLines = Math.max(400, Math.round(currentMaxLines * 0.75));
      const res = await fetch("/api/founder-chamber/dna", {
        method: "POST",
        headers: authHeaders(true, sessionTokenRef.current),
        body: JSON.stringify({ geneId, patch: { maxFileLines: targetLines, allowCycles: false } }),
      });
      if (res.ok) {
        const data = (await res.json()) as { simulation: DnaEvolutionSimulationResult };
        setDnaSimulation(data.simulation);
      }
    } finally {
      setSimulatingGeneId(null);
    }
  };

  const loadTemporalTimeline = async () => {
    const res = await fetch("/api/founder-chamber/timeline?days=30", {
      headers: authHeaders(false, sessionTokenRef.current),
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { report: TemporalTimelineReport };
      setTimeline(data.report);
    }
  };

  const handleRunHealProof = async (check: GovernedHealProofResult["check"], relPath?: string) => {
    setRunningHeal(true);
    try {
      const res = await fetch("/api/founder-chamber/heal", {
        method: "POST",
        headers: authHeaders(true, sessionTokenRef.current),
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

  useEffect(() => {
    if (!unlocked) return;
    let active = true;
    const headers = authHeaders(false, sessionTokenRef.current);
    fetch("/api/founder-chamber/dna", { headers, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ report: CompiledOrganismDnaReport }>) : null))
      .then((data) => {
        if (active && data) setDnaReport(data.report);
      })
      .catch(() => {});
    fetch("/api/founder-chamber/timeline?days=30", { headers, cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<{ report: TemporalTimelineReport }>) : null))
      .then((data) => {
        if (active && data) setTimeline(data.report);
      })
      .catch(() => {});

    const streamUrl = sessionTokenRef.current
      ? `/api/founder-chamber/stream?founderToken=${encodeURIComponent(sessionTokenRef.current)}`
      : "/api/founder-chamber/stream";
    const es = new EventSource(streamUrl);
    es.addEventListener("hello", (ev) => {
      setSseConnected(true);
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { recentPulses?: OrganismPulseEvent[] };
        if (Array.isArray(data.recentPulses)) setLivePulses(data.recentPulses.slice(-6).reverse());
      } catch {
        // Ignore parse error
      }
    });
    es.addEventListener("pulse", (ev) => {
      try {
        const pulse = JSON.parse((ev as MessageEvent).data) as OrganismPulseEvent;
        setLivePulses((prev) => [pulse, ...prev].slice(0, 8));
        const ripples = [...pulse.changedPaths, ...pulse.ripplePaths];
        if (ripples.length > 0) setLiveRipplePaths(ripples);
      } catch {
        // Ignore parse error
      }
    });
    es.onerror = () => setSseConnected(false);
    return () => {
      active = false;
      es.close();
      setSseConnected(false);
    };
  }, [unlocked]);

  const loadFullWorkspaceGraph = async () => {
    setLoadingFullGraph(true);
    try {
      const res = await fetch("/api/founder-chamber/full-graph", {
        headers: authHeaders(false, sessionTokenRef.current),
        cache: "no-store",
      });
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
    const res = await fetch(
      `/api/founder-chamber/subgraph?relPath=${encodeURIComponent(relPath)}&depth=2`,
      { headers: authHeaders(false, sessionTokenRef.current), cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { subgraph: SubgraphBlastRadiusResult };
      setActiveSubgraph(data.subgraph);
    }
  };

  const runGlobalSearch = async (q: string, flt: GlobalFilterMode) => {
    const res = await fetch(
      `/api/founder-chamber/subgraph?q=${encodeURIComponent(q)}&filter=${flt}&limit=60`,
      { headers: authHeaders(false, sessionTokenRef.current), cache: "no-store" },
    );
    if (res.ok) {
      const data = (await res.json()) as { hits: FullWorkspaceSearchHit[] };
      setGlobalHits(data.hits);
    }
  };

  const handleLoadDiff = async (relPath?: string) => {
    setLoadingDiff(true);
    try {
      const qs = relPath ? `?relPath=${encodeURIComponent(relPath)}` : "";
      const res = await fetch(`/api/founder-chamber/diff${qs}`, {
        headers: authHeaders(false, sessionTokenRef.current),
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { report: ChamberGitDiffReport };
        setDiffReport(data.report);
      }
    } finally {
      setLoadingDiff(false);
    }
  };

  const loadChamberGraph = async () => {
    const res = await fetch("/api/founder-chamber/graph", { headers: authHeaders(false, sessionTokenRef.current), cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { graph: FounderChamberGraph; mesh: KeyMeshStatus };
      setGraph(data.graph);
      setMesh(data.mesh);
      setUnlocked(true);
      if (!selectedModuleId && data.graph.modules.length > 0) setSelectedModuleId(data.graph.modules[0].id);
      return true;
    }
    setUnlocked(false);
    return false;
  };

  useEffect(() => {
    let active = true;
    fetch("/api/founder-chamber/graph", { headers: authHeaders(false, sessionTokenRef.current), cache: "no-store" })
      .then((res) =>
        res.ok ? (res.json() as Promise<{ graph: FounderChamberGraph; mesh: KeyMeshStatus }>) : null,
      )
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
      const res = await fetch("/api/founder-chamber/unlock", {
        method: "POST",
        headers: authHeaders(true),
        body: JSON.stringify(useJwtOnly ? {} : { passkey }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthErr(err.error || "Passkey not recognized. Please try again.");
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { sessionToken?: string };
      if (data.sessionToken) sessionTokenRef.current = data.sessionToken;
      setPasskey("");
      await loadChamberGraph();
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = async () => {
    sessionTokenRef.current = null;
    await fetch("/api/founder-chamber/lock", { method: "POST" });
    setGraph(null);
    setSelectedFile(null);
    setProposal(null);
    setUnlocked(false);
  };

  const handleInspectFile = async (relPath: string, s = 1, e = 100, loadSub = false) => {
    setProposal(null);
    setActiveTab("explore");
    const res = await fetch("/api/founder-chamber/inspect", {
      method: "POST",
      headers: authHeaders(true, sessionTokenRef.current),
      body: JSON.stringify({ relPath, startLine: s, endLine: e }),
    });
    if (res.ok) {
      const data = (await res.json()) as { report: FileInspectionReport };
      setSelectedFile(data.report);
      setStartLine(data.report.snippet.startLine);
      setEndLine(data.report.snippet.endLine);
      if (fullMode || loadSub) void loadSubgraphForFile(data.report.relPath);
    }
  };

  const handlePropose = async (useLocalAi: boolean) => {
    if (!selectedFile) return;
    setProposing(true);
    try {
      const res = await fetch("/api/founder-chamber/propose", {
        method: "POST",
        headers: authHeaders(true, sessionTokenRef.current),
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

  const handleSwitchTab = (tab: CockpitTab) => {
    setActiveTab(tab);
    if (tab === "dna") {
      setShowDnaView(true);
      setShowChurnHeatmap(false);
      if (!dnaReport) void loadOrganismDna();
      if (!fullMode) void loadFullWorkspaceGraph();
    } else if (tab === "activity") {
      setShowChurnHeatmap(true);
      setShowDnaView(false);
      if (!timeline) void loadTemporalTimeline();
      if (!fullMode) void loadFullWorkspaceGraph();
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

  const getChamberAuthHeaders = useCallback(() => authHeaders(false, sessionTokenRef.current), []);

  return {
    unlocked,
    passkey,
    setPasskey,
    authErr,
    unlocking,
    activeTab,
    setActiveTab,
    showGuide,
    setShowGuide,
    graph,
    mesh,
    filter,
    setFilter,
    search,
    setSearch,
    setSelectedModuleId,
    selectedFile,
    setSelectedFile,
    startLine,
    setStartLine,
    endLine,
    setEndLine,
    question,
    setQuestion,
    proposal,
    setProposal,
    proposing,
    diffReport,
    loadingDiff,
    fullGraph,
    fullMode,
    setFullMode,
    loadingFullGraph,
    activeSubgraph,
    setActiveSubgraph,
    globalFilter,
    setGlobalFilter,
    globalHits,
    sseConnected,
    livePulses,
    liveRipplePaths,
    timeline,
    showChurnHeatmap,
    setShowChurnHeatmap,
    healProof,
    setHealProof,
    runningHeal,
    dnaReport,
    showDnaView,
    setShowDnaView,
    dnaSimulation,
    setDnaSimulation,
    simulatingGeneId,
    visibleModules,
    activeModule,
    handleSimulateDnaTighten,
    handleRunHealProof,
    loadFullWorkspaceGraph,
    runGlobalSearch,
    handleLoadDiff,
    handleUnlock,
    handleLock,
    handleInspectFile,
    handlePropose,
    handleSwitchTab,
    getChamberAuthHeaders,
  };
}
