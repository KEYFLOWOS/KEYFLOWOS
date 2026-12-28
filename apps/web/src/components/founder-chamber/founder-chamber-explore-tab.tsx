"use client";

import { FileCode2, Search } from "lucide-react";
import type {
  CodeLayerCategory,
  ChamberModuleCluster,
  FileInspectionReport,
} from "@/lib/founder-chamber/codebase-scanner";
import type {
  FullRepoGraphSummary,
  FullWorkspaceSearchHit,
  SubgraphBlastRadiusResult,
} from "@/lib/founder-chamber/full-repo-graph-engine";
import type { ChamberGitDiffReport } from "@/lib/founder-chamber/git-diff-inspector";
import {
  FounderChamberFileXray,
  type GovernedProposalResponse,
} from "./founder-chamber-file-xray";

export type { GovernedProposalResponse };
export type FilterMode = "all" | "hotspots" | CodeLayerCategory;
export type GlobalFilterMode = "all" | "cycles" | "monoliths" | "keystones" | "orphans" | "reflexes";

const SIMPLE_LAYER_LABELS: Record<string, string> = {
  all: "Everything",
  hotspots: "Needs Attention",
  server: "Backend Brain",
  web: "Screens & UI",
  "mesh-io": "Devices & AI Mesh",
  packages: "Database",
  constitution: "Rules & Safety",
};

interface FounderChamberExploreTabProps {
  search: string;
  onSearchChange: (val: string) => void;
  fullMode: boolean;
  fullGraph: FullRepoGraphSummary | null;
  filter: FilterMode;
  onFilterChange: (f: FilterMode) => void;
  globalFilter: GlobalFilterMode;
  onGlobalFilterChange: (f: GlobalFilterMode) => void;
  globalHits: FullWorkspaceSearchHit[];
  visibleModules: ChamberModuleCluster[];
  activeModule: ChamberModuleCluster | null;
  onSelectModule: (id: string) => void;
  selectedFile: FileInspectionReport | null;
  onClearFile: () => void;
  activeSubgraph: SubgraphBlastRadiusResult | null;
  onClearSubgraph: () => void;
  startLine: number;
  endLine: number;
  onStartLineChange: (n: number) => void;
  onEndLineChange: (n: number) => void;
  onInspectFile: (relPath: string, start?: number, end?: number, loadSub?: boolean) => void;
  question: string;
  onQuestionChange: (q: string) => void;
  proposal: GovernedProposalResponse | null;
  proposing: boolean;
  onPropose: (useLocalAi: boolean) => void;
  diffReport: ChamberGitDiffReport | null;
  loadingDiff: boolean;
  onLoadDiff: (relPath: string) => void;
}

export function FounderChamberExploreTab(props: FounderChamberExploreTabProps) {
  const {
    search,
    onSearchChange,
    fullMode,
    fullGraph,
    filter,
    onFilterChange,
    globalFilter,
    onGlobalFilterChange,
    globalHits,
    visibleModules,
    activeModule,
    onSelectModule,
    selectedFile,
    onInspectFile,
  } = props;

  return (
    <>
      <div className="relative">
        <Search className="h-4 w-4 text-white/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search any feature, screen, or file…"
          className="w-full min-h-[46px] rounded-2xl border border-white/[0.12] bg-black/60 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/45 focus:border-[hsl(24_95%_55%)] focus:outline-none"
        />
      </div>

      {fullMode && fullGraph ? (
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: `All (${fullGraph.totals.files.toLocaleString()})` },
              { id: "cycles", label: `Tangled Loops (${fullGraph.totals.filesInCycles})` },
              { id: "monoliths", label: `Oversized (${fullGraph.totals.monoliths})` },
              { id: "keystones", label: "Core Hubs" },
              { id: "reflexes", label: "Live Signals" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onGlobalFilterChange(tab.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                globalFilter === tab.id
                  ? "bg-[hsl(24_95%_53%)] text-white"
                  : "border border-white/10 bg-white/[0.04] text-white/75 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {(["all", "hotspots", "server", "web", "mesh-io", "packages", "constitution"] as const).map(
            (f) => (
              <button
                key={f}
                type="button"
                onClick={() => onFilterChange(f)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
                  filter === f
                    ? "bg-[hsl(24_95%_53%)] text-white"
                    : "border border-white/10 bg-white/[0.04] text-white/75 hover:text-white"
                }`}
              >
                {SIMPLE_LAYER_LABELS[f]}
              </button>
            ),
          )}
        </div>
      )}

      {selectedFile ? (
        <FounderChamberFileXray
          selectedFile={selectedFile}
          onClearFile={props.onClearFile}
          activeSubgraph={props.activeSubgraph}
          onClearSubgraph={props.onClearSubgraph}
          startLine={props.startLine}
          endLine={props.endLine}
          onStartLineChange={props.onStartLineChange}
          onEndLineChange={props.onEndLineChange}
          onInspectFile={onInspectFile}
          question={props.question}
          onQuestionChange={props.onQuestionChange}
          proposal={props.proposal}
          proposing={props.proposing}
          onPropose={props.onPropose}
          diffReport={props.diffReport}
          loadingDiff={props.loadingDiff}
          onLoadDiff={props.onLoadDiff}
        />
      ) : fullMode && globalHits.length > 0 ? (
        <div className="space-y-2">
          <div className="text-xs font-medium text-white/60">
            Showing {globalHits.length} matching files — tap any to inspect
          </div>
          {globalHits.map((hit) => (
            <button
              key={hit.id}
              type="button"
              onClick={() => onInspectFile(hit.id, 1, 100, true)}
              className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left hover:border-cyan-400/45 hover:bg-white/[0.06] transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-white truncate">
                  <FileCode2 className="h-4 w-4 text-cyan-300 shrink-0" />
                  <span className="truncate">{hit.name}</span>
                </span>
                <span className="shrink-0 text-xs text-white/60">{hit.lines.toLocaleString()}L</span>
              </div>
              <div className="text-[11px] text-white/45 truncate mt-1">
                {hit.id}
                {hit.inCycle ? " · Tangled Loop" : ""}
                {hit.isKeystone ? " · Core Hub" : ""}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {visibleModules.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => onSelectModule(mod.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                  activeModule?.id === mod.id
                    ? "bg-white text-black font-semibold"
                    : "border border-white/[0.1] bg-white/[0.03] text-white/75 hover:text-white"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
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

          <div className="space-y-2">
            <div className="text-xs font-medium text-white/60">
              {activeModule
                ? `${activeModule.label} — ${activeModule.fileCount} files`
                : "Pick a system pillar above"}
            </div>
            {activeModule?.files.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onInspectFile(f.relPath, 1, 100)}
                className="w-full rounded-2xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-left hover:border-[hsl(24_95%_55%/0.5)] hover:bg-white/[0.06] transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-white truncate">
                    <FileCode2 className="h-4 w-4 text-white/50 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      f.health === "conflict"
                        ? "bg-rose-500/20 text-rose-200"
                        : f.health === "warning"
                          ? "bg-amber-500/20 text-amber-200"
                          : "bg-emerald-500/15 text-emerald-200"
                    }`}
                  >
                    {f.lines}L
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
