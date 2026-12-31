"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Activity, Compass, Dna, HeartPulse, Lock, MessagesSquare, Radar, Shield, Sparkles } from "lucide-react";
import { FounderChamberLockGate } from "./founder-chamber-lock-gate";
import { FounderChamberHealthTab } from "./founder-chamber-health-tab";
import { FounderChamberDnaTab } from "./founder-chamber-dna-tab";
import { FounderChamberTriadTab } from "./founder-chamber-triad-tab";
import { FounderChamberAgentRoomTab } from "./founder-chamber-agent-room-tab";
import { FounderChamberExploreTab } from "./founder-chamber-explore-tab";
import { FounderChamberLiveTab } from "./founder-chamber-live-tab";
import { useFounderChamberState } from "./use-founder-chamber-state";

const DynamicOrganism3D = dynamic(
  () => import("./founder-code-organism-3d").then((m) => m.FounderCodeOrganism3D),
  { ssr: false },
);

export function FounderChamberShell() {
  const s = useFounderChamberState();
  const [roomActive, setRoomActive] = useState(false);

  if (s.unlocked === false) {
    return (
      <FounderChamberLockGate
        passkey={s.passkey}
        onPasskeyChange={s.setPasskey}
        authErr={s.authErr}
        unlocking={s.unlocking}
        onUnlockWithPasskey={() => void s.handleUnlock(false)}
        onUnlockWithAdmin={() => void s.handleUnlock(true)}
      />
    );
  }

  if (!s.graph) {
    return (
      <div className="min-h-dvh w-full bg-[#000000] text-white flex flex-col items-center justify-center gap-3 p-6 text-center">
        <div className="h-10 w-10 rounded-full border-2 border-[hsl(24_95%_53%)] border-t-transparent animate-spin" />
        <p className="text-sm font-medium text-white">Waking up your KEYFLOWOS map…</p>
        <p className="text-xs text-[hsl(30_12%_58%)]">
          Reading live files, DNA genes, and safety locks
        </p>
      </div>
    );
  }

  const localAiCount =
    s.mesh?.localRuntimes.filter((r) => r.online && r.models.length > 0).length ?? 0;

  return (
    <div className="relative min-h-dvh w-full bg-[#000000] text-[hsl(30_20%_96%)] flex flex-col lg:flex-row overflow-hidden">
      <header className="fixed top-3 left-3 right-3 z-[var(--kf-z-drawer)] flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-2.5 rounded-full border border-white/[0.12] bg-[#0a0807]/90 px-3.5 py-2 backdrop-blur-xl shadow-lg">
          <span
            className={`h-2 w-2 rounded-full ${
              s.sseConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
            }`}
          />
          <span className="text-xs font-semibold tracking-tight text-white">KEYFLOWOS Console</span>
          <span className="hidden sm:inline text-xs text-[hsl(30_12%_60%)]">
            ·{" "}
            {s.dnaReport
              ? `${s.dnaReport.overallAlignmentPct}% Healthy`
              : `${s.graph.totals.modules} Pillars`}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0a0807]/90 px-3 py-2 text-xs font-medium text-white/85 backdrop-blur-xl hover:border-primary/50 hover:text-white transition-colors"
          >
            <Shield className="h-3.5 w-3.5 text-[hsl(24_95%_66%)]" />
            <span className="hidden sm:inline">Owner Console</span>
          </Link>
          <button
            type="button"
            disabled={s.loadingFullGraph}
            onClick={() => {
              if (s.fullMode) {
                s.setFullMode(false);
                s.setActiveSubgraph(null);
              } else if (s.fullGraph) {
                s.setFullMode(true);
              } else {
                void s
                  .loadFullWorkspaceGraph()
                  .then(() => s.runGlobalSearch(s.search, s.globalFilter));
              }
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium backdrop-blur-xl transition-colors ${
              s.fullMode
                ? "border-[hsl(24_95%_55%/0.75)] bg-[hsl(24_95%_53%)] text-white shadow-lg"
                : "border-white/[0.14] bg-[#0a0807]/90 text-white/90 hover:bg-white/[0.1]"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {s.loadingFullGraph
                ? "Loading All Files…"
                : s.fullMode && s.fullGraph
                  ? `Full Galaxy (${s.fullGraph.totals.files.toLocaleString()} files)`
                  : "Show All Files (3D)"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void s.handleLock()}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#0a0807]/90 px-3.5 py-2 text-xs font-medium text-white/80 hover:text-white hover:bg-white/[0.1] backdrop-blur-xl transition-colors"
          >
            <Lock className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Lock</span>
          </button>
        </div>
      </header>

      <div className="relative flex-1 min-h-[44dvh] lg:min-h-dvh bg-[#000000]">
        <div className="h-[44dvh] lg:h-dvh w-full">
          <DynamicOrganism3D
            graph={s.graph}
            visibleModules={s.visibleModules}
            selectedModuleId={s.activeModule?.id ?? null}
            fullGraph={s.fullMode ? s.fullGraph : null}
            activeSubgraph={s.fullMode ? s.activeSubgraph : null}
            churnByPath={s.fullMode && s.showChurnHeatmap ? s.timeline?.churnByPath ?? null : null}
            dnaColorByPath={s.fullMode && s.showDnaView ? s.dnaReport?.geneColorByPath ?? null : null}
            liveRipplePaths={s.liveRipplePaths}
            onSelectFile={(relPath) => void s.handleInspectFile(relPath, 1, 100, true)}
            onSelectModule={(id) => {
              s.setSelectedModuleId(id);
              s.setSelectedFile(null);
              s.setProposal(null);
              s.setActiveSubgraph(null);
              s.setActiveTab("explore");
            }}
          />
        </div>

        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#0a0807]/90 p-1.5 backdrop-blur-xl shadow-2xl max-w-[94vw] overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              s.setShowDnaView(false);
              s.setShowChurnHeatmap(false);
              s.setFilter("all");
            }}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              !s.showDnaView && !s.showChurnHeatmap && s.filter === "all"
                ? "bg-[hsl(24_95%_53%)] text-white"
                : "text-white/75 hover:text-white"
            }`}
          >
            All Parts
          </button>
          <button
            type="button"
            onClick={() => s.handleSwitchTab("dna")}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              s.showDnaView ? "bg-violet-500 text-white" : "text-violet-200/85 hover:text-white"
            }`}
          >
            Color by DNA
          </button>
          <button
            type="button"
            onClick={() => s.handleSwitchTab("activity")}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              s.showChurnHeatmap ? "bg-rose-500 text-white" : "text-rose-200/85 hover:text-white"
            }`}
          >
            Hotspots
          </button>
          <button
            type="button"
            onClick={() => {
              s.setShowDnaView(false);
              s.setShowChurnHeatmap(false);
              s.setFilter(s.filter === "hotspots" ? "all" : "hotspots");
              s.setActiveTab("explore");
            }}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              s.filter === "hotspots" && !s.showDnaView && !s.showChurnHeatmap
                ? "bg-amber-500 text-black font-semibold"
                : "text-amber-200/85 hover:text-white"
            }`}
          >
            Needs Care ({s.graph.totals.conflicts + s.graph.totals.monoliths})
          </button>
        </div>
      </div>

      <aside className="relative z-20 w-full lg:w-[460px] lg:h-dvh flex flex-col border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#0a0807]/96 backdrop-blur-2xl">
        <nav className="grid grid-cols-6 gap-1 p-2.5 lg:pt-16 border-b border-white/[0.08] bg-black/30 shrink-0">
          {(
            [
              { id: "overview", label: "Health", icon: HeartPulse },
              { id: "dna", label: "DNA", icon: Dna },
              { id: "triad", label: "Triad", icon: Radar },
              { id: "room", label: "Room", icon: MessagesSquare },
              { id: "explore", label: "Explore", icon: Compass },
              { id: "activity", label: "Live", icon: Activity },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = t.id === "room" ? roomActive : !roomActive && s.activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  if (t.id === "room") {
                    setRoomActive(true);
                  } else {
                    setRoomActive(false);
                    s.handleSwitchTab(t.id);
                  }
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-2xl px-1.5 py-2 text-[11px] font-medium transition-all ${
                  active
                    ? "bg-[hsl(24_95%_53%/0.18)] text-[hsl(24_95%_68%)] border border-[hsl(24_95%_55%/0.45)]"
                    : "text-white/65 hover:text-white hover:bg-white/[0.05] border border-transparent"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {roomActive && (
            <FounderChamberAgentRoomTab getAuthHeaders={s.getChamberAuthHeaders} />
          )}

          {!roomActive && s.activeTab === "overview" && (
            <FounderChamberHealthTab
              graph={s.graph}
              dnaReport={s.dnaReport}
              localAiCount={localAiCount}
              showGuide={s.showGuide}
              onToggleGuide={() => s.setShowGuide((v) => !v)}
              runningHeal={s.runningHeal}
              healProof={s.healProof}
              onRunHealProof={(check) => void s.handleRunHealProof(check)}
              onDismissHealProof={() => s.setHealProof(null)}
            />
          )}

          {!roomActive && s.activeTab === "dna" && (
            <FounderChamberDnaTab
              dnaReport={s.dnaReport}
              dnaSimulation={s.dnaSimulation}
              simulatingGeneId={s.simulatingGeneId}
              onSimulateTighten={(id, maxL) => void s.handleSimulateDnaTighten(id, maxL)}
              onDismissSimulation={() => s.setDnaSimulation(null)}
            />
          )}

          {!roomActive && s.activeTab === "triad" && (
            <FounderChamberTriadTab
              getAuthHeaders={s.getChamberAuthHeaders}
              onInspectFile={(rel) => void s.handleInspectFile(rel, 1, 100, true)}
            />
          )}

          {!roomActive && s.activeTab === "explore" && (
            <FounderChamberExploreTab
              search={s.search}
              onSearchChange={(v) => {
                s.setSearch(v);
                if (s.fullMode) void s.runGlobalSearch(v, s.globalFilter);
              }}
              fullMode={s.fullMode}
              fullGraph={s.fullGraph}
              filter={s.filter}
              onFilterChange={s.setFilter}
              globalFilter={s.globalFilter}
              onGlobalFilterChange={(flt) => {
                s.setGlobalFilter(flt);
                void s.runGlobalSearch(s.search, flt);
              }}
              globalHits={s.globalHits}
              visibleModules={s.visibleModules}
              activeModule={s.activeModule}
              onSelectModule={(id) => {
                s.setSelectedModuleId(id);
                s.setSelectedFile(null);
                s.setProposal(null);
              }}
              selectedFile={s.selectedFile}
              onClearFile={() => {
                s.setSelectedFile(null);
                s.setProposal(null);
              }}
              activeSubgraph={s.activeSubgraph}
              onClearSubgraph={() => s.setActiveSubgraph(null)}
              startLine={s.startLine}
              endLine={s.endLine}
              onStartLineChange={s.setStartLine}
              onEndLineChange={s.setEndLine}
              onInspectFile={(rel, st, en, sub) => void s.handleInspectFile(rel, st, en, sub)}
              question={s.question}
              onQuestionChange={s.setQuestion}
              proposal={s.proposal}
              proposing={s.proposing}
              onPropose={(useLocal) => void s.handlePropose(useLocal)}
              diffReport={s.diffReport}
              loadingDiff={s.loadingDiff}
              onLoadDiff={(rel) => void s.handleLoadDiff(rel)}
            />
          )}

          {!roomActive && s.activeTab === "activity" && (
            <FounderChamberLiveTab
              sseConnected={s.sseConnected}
              livePulses={s.livePulses}
              timeline={s.timeline}
              graph={s.graph}
              dnaReport={s.dnaReport}
              onInspectHotspot={(rel) => void s.handleInspectFile(rel, 1, 100, true)}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
