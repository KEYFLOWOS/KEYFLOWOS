"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Sparkles,
} from "lucide-react";
import type { FileInspectionReport } from "@/lib/founder-chamber/codebase-scanner";
import type { SubgraphBlastRadiusResult } from "@/lib/founder-chamber/full-repo-graph-engine";
import type { ChamberGitDiffReport } from "@/lib/founder-chamber/git-diff-inspector";

export interface GovernedProposalResponse {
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

interface FounderChamberFileXrayProps {
  selectedFile: FileInspectionReport;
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

export function FounderChamberFileXray({
  selectedFile,
  onClearFile,
  activeSubgraph,
  onClearSubgraph,
  startLine,
  endLine,
  onStartLineChange,
  onEndLineChange,
  onInspectFile,
  question,
  onQuestionChange,
  proposal,
  proposing,
  onPropose,
  diffReport,
  loadingDiff,
  onLoadDiff,
}: FounderChamberFileXrayProps) {
  const [showRawCode, setShowRawCode] = useState(false);
  const [copiedProposal, setCopiedProposal] = useState(false);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onClearFile}
        className="inline-flex items-center gap-1 text-xs font-medium text-[hsl(24_95%_68%)] hover:underline"
      >
        ← Back to list
      </button>

      <div className="rounded-3xl border border-white/[0.12] bg-white/[0.035] p-4 space-y-3">
        <div>
          <div className="text-base font-semibold text-white break-words">{selectedFile.name}</div>
          <div className="text-[11px] font-mono text-white/50 break-all mt-0.5">
            {selectedFile.relPath}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-black/45 border border-white/[0.08] p-2.5">
            <div className="text-[11px] text-white/55">Size</div>
            <div className="text-sm font-semibold text-white">
              {selectedFile.lines.toLocaleString()} lines
            </div>
          </div>
          <div className="rounded-2xl bg-black/45 border border-white/[0.08] p-2.5">
            <div className="text-[11px] text-white/55">Layer</div>
            <div className="text-sm font-semibold text-white capitalize">
              {selectedFile.boundary}
            </div>
          </div>
        </div>

        {activeSubgraph && activeSubgraph.origin.id === selectedFile.relPath && (
          <div className="rounded-2xl border border-cyan-400/30 bg-cyan-950/30 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-cyan-200">
                Impact if changed: {activeSubgraph.blastRadiusTotal} connected files
              </span>
              <button
                type="button"
                onClick={onClearSubgraph}
                className="text-[11px] text-white/60 hover:text-white"
              >
                Reset 3D
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <div className="text-[11px] text-cyan-200/75 mb-1">
                  Uses this file ({activeSubgraph.upstreamCallers.length})
                </div>
                {activeSubgraph.upstreamCallers.slice(0, 4).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => onInspectFile(u.id, 1, 100, true)}
                    className="block w-full truncate text-left text-xs text-white/85 hover:text-white py-0.5"
                  >
                    ↑ {u.id.split("/").pop()}
                  </button>
                ))}
              </div>
              <div>
                <div className="text-[11px] text-amber-200/75 mb-1">
                  This file uses ({activeSubgraph.downstreamDeps.length})
                </div>
                {activeSubgraph.downstreamDeps.slice(0, 4).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onInspectFile(d.id, 1, 100, true)}
                    className="block w-full truncate text-left text-xs text-white/85 hover:text-white py-0.5"
                  >
                    ↓ {d.id.split("/").pop()}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {selectedFile.flags.length > 0 && (
          <div className="space-y-1.5">
            {selectedFile.flags.map((flag, idx) => (
              <div
                key={idx}
                className="flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
              >
                <AlertTriangle className="h-4 w-4 text-amber-300 shrink-0 mt-0.5" />
                <span>{flag}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-[hsl(24_95%_55%/0.3)] bg-[hsl(24_95%_55%/0.06)] p-4 space-y-3">
        <div className="text-sm font-semibold text-white">Ask KEY to explain this file</div>
        <input
          type="text"
          value={question}
          onChange={(e) => onQuestionChange(e.target.value)}
          placeholder="e.g. What does this do? Is it safe to change?"
          className="w-full min-h-[44px] rounded-2xl border border-white/[0.14] bg-black/60 px-3.5 py-2.5 text-sm text-white placeholder:text-white/45 focus:border-[hsl(24_95%_55%)] focus:outline-none"
        />
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={proposing}
            onClick={() => onPropose(false)}
            className="min-h-[44px] rounded-2xl border border-white/[0.14] bg-white/[0.06] px-3 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.12] disabled:opacity-50"
          >
            Instant Summary
          </button>
          <button
            type="button"
            disabled={proposing}
            onClick={() => onPropose(true)}
            className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[hsl(24_95%_53%)] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[hsl(24_95%_48%)] disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{proposing ? "Thinking…" : "Ask Local AI ($0)"}</span>
          </button>
        </div>
      </div>

      {proposal && (
        <div className="rounded-3xl border border-emerald-400/35 bg-emerald-500/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-emerald-300">
              KEY&apos;s Answer (Read-Only)
            </span>
            <button
              type="button"
              onClick={() => {
                const md = `# ${proposal.governedProposal.title}\n\n${proposal.explanation}\n\n## Risks\n${proposal.risks.map((r) => `- ${r}`).join("\n")}\n\n## Recommended Steps\n${proposal.governedProposal.steps.map((s) => `- ${s}`).join("\n")}`;
                void navigator.clipboard.writeText(md);
                setCopiedProposal(true);
                window.setTimeout(() => setCopiedProposal(false), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1 text-xs text-white"
            >
              {copiedProposal ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedProposal ? "Copied" : "Copy Plan"}</span>
            </button>
          </div>
          <p className="text-sm text-white/95 leading-relaxed">{proposal.explanation}</p>
          <div className="space-y-1">
            <div className="text-xs font-semibold text-amber-300">Watch Out For</div>
            <ul className="list-disc pl-4 text-xs text-amber-100/90 space-y-1">
              {proposal.risks.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-semibold text-emerald-300">Safe Next Steps</div>
            <ul className="list-disc pl-4 text-xs text-emerald-100/90 space-y-1">
              {proposal.governedProposal.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-white/[0.08] bg-black/40 p-3">
        <button
          type="button"
          onClick={() => setShowRawCode((v) => !v)}
          className="w-full flex items-center justify-between text-xs font-medium text-white/75 hover:text-white"
        >
          <span className="inline-flex items-center gap-2">
            <Code2 className="h-4 w-4 text-white/50" />
            <span>View Raw Code &amp; Recent Changes (Optional)</span>
          </span>
          {showRawCode ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>
        {showRawCode && (
          <div className="mt-3 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-white/55">Lines:</span>
              <input
                type="number"
                min={1}
                max={selectedFile.lines}
                value={startLine}
                onChange={(e) => onStartLineChange(Number(e.target.value))}
                className="w-16 rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white"
              />
              <span>–</span>
              <input
                type="number"
                min={startLine}
                max={selectedFile.lines}
                value={endLine}
                onChange={(e) => onEndLineChange(Number(e.target.value))}
                className="w-16 rounded-lg border border-white/15 bg-black/70 px-2 py-1 text-white"
              />
              <button
                type="button"
                onClick={() => onInspectFile(selectedFile.relPath, startLine, endLine)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-white hover:bg-white/20"
              >
                Load
              </button>
              <button
                type="button"
                disabled={loadingDiff}
                onClick={() => onLoadDiff(selectedFile.relPath)}
                className="rounded-lg border border-teal-400/35 bg-teal-500/15 px-2.5 py-1 text-teal-200 hover:bg-teal-500/25 disabled:opacity-50"
              >
                {loadingDiff ? "Loading…" : "Recent Changes"}
              </button>
            </div>
            <pre className="max-h-56 overflow-auto rounded-xl border border-white/[0.08] bg-black/80 p-3 text-[11px] font-mono leading-relaxed text-white/85">
              {selectedFile.snippet.content}
            </pre>
            {diffReport?.selectedFile && (
              <pre className="max-h-40 overflow-auto rounded-xl border border-teal-400/25 bg-teal-950/30 p-3 text-[11px] font-mono text-teal-100">
                {diffReport.selectedFile.hasDiff
                  ? diffReport.selectedFile.diff
                  : "No recent edits to this file."}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
