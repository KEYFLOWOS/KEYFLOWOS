"use client";

import { useState } from "react";
import { Check, Copy, Wrench } from "lucide-react";
import type {
  CompiledOrganismDnaReport,
  DnaEvolutionSimulationResult,
} from "@/lib/founder-chamber/organism-dna-compiler";

interface FounderChamberDnaTabProps {
  dnaReport: CompiledOrganismDnaReport | null;
  dnaSimulation: DnaEvolutionSimulationResult | null;
  simulatingGeneId: string | null;
  onSimulateTighten: (geneId: string, currentMaxLines: number) => void;
  onDismissSimulation: () => void;
}

function friendlyHealthBadge(pct: number): { label: string; tone: string } {
  if (pct >= 90) return { label: "Strong", tone: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30" };
  if (pct >= 75) return { label: "Good", tone: "bg-amber-500/15 text-amber-200 border-amber-400/30" };
  return { label: "Needs Care", tone: "bg-rose-500/15 text-rose-200 border-rose-400/30" };
}

export function FounderChamberDnaTab({
  dnaReport,
  dnaSimulation,
  simulatingGeneId,
  onSimulateTighten,
  onDismissSimulation,
}: FounderChamberDnaTabProps) {
  const [copiedSim, setCopiedSim] = useState(false);

  return (
    <>
      <div className="rounded-3xl border border-violet-400/30 bg-violet-500/[0.07] p-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">KEYFLOWOS DNA (16 Genes)</h2>
          <span className="rounded-full bg-violet-500/20 px-2.5 py-1 text-xs font-semibold text-violet-200">
            {dnaReport ? `${dnaReport.overallAlignmentPct}% Aligned` : "Loading…"}
          </span>
        </div>
        <p className="text-xs text-violet-100/80 leading-relaxed">
          Think of each gene as one organ of KEYFLOWOS. Every file belongs to one of these 16 genes.
          Tap <strong>Test Stricter Rule</strong> on any gene to preview what would need cleaning up
          — completely read-only and safe.
        </p>
      </div>

      {dnaSimulation && (
        <div className="rounded-3xl border border-violet-400/45 bg-violet-950/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-violet-200">
              Safe Upgrade Preview (Zero Files Changed)
            </span>
            <button
              type="button"
              onClick={onDismissSimulation}
              className="text-xs text-white/60 hover:text-white"
            >
              Close
            </button>
          </div>
          <p className="text-sm text-white leading-relaxed">{dnaSimulation.summary}</p>
          <button
            type="button"
            onClick={() => {
              const brief = `# DNA Evolution Brief — ${dnaSimulation.geneId}\n\n${dnaSimulation.summary}\n\n## Newly Flagged Files\n${dnaSimulation.newlyFlagged.map((d) => `- ${d.relPath}: ${d.detail}`).join("\n") || "- None"}\n\nGuardrails: Follow AGENTS.md, run organism-dna-gate.spec.mjs, human-only merge (D-239/D-240).`;
              void navigator.clipboard.writeText(brief);
              setCopiedSim(true);
              window.setTimeout(() => setCopiedSim(false), 1800);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-violet-400 transition-colors"
          >
            {copiedSim ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedSim ? "Copied Brief!" : "Copy Evolution Brief for AI"}</span>
          </button>
        </div>
      )}

      <div className="space-y-2.5">
        {dnaReport?.genes.map((g) => {
          const badge = friendlyHealthBadge(g.alignmentPct);
          return (
            <div
              key={g.gene.id}
              className="rounded-2xl border border-white/[0.09] bg-white/[0.03] p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-3 w-3 rounded-full shrink-0 ring-2 ring-white/15"
                    style={{ backgroundColor: g.gene.color }}
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-white truncate">{g.gene.name}</h3>
                    <p className="text-[11px] text-white/55">
                      {g.fileCount.toLocaleString()} files · Max file size {g.gene.maxFileLines} lines
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.tone}`}
                >
                  {g.alignmentPct}% · {badge.label}
                </span>
              </div>

              <p className="text-xs text-[hsl(30_14%_74%)] leading-relaxed">{g.gene.purpose}</p>

              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${Math.max(4, g.alignmentPct)}%`,
                    backgroundColor: g.gene.color,
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] text-white/55">
                  {g.driftItems.length === 0
                    ? "All files within DNA rules"
                    : `${g.driftItems.length} item${g.driftItems.length === 1 ? "" : "s"} to clean up`}
                </span>
                <button
                  type="button"
                  disabled={simulatingGeneId === g.gene.id}
                  onClick={() => onSimulateTighten(g.gene.id, g.gene.maxFileLines)}
                  className="inline-flex items-center gap-1 rounded-xl border border-violet-400/35 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-100 hover:bg-violet-500/30 disabled:opacity-50 transition-colors"
                >
                  <Wrench className="h-3 w-3" />
                  <span>{simulatingGeneId === g.gene.id ? "Testing…" : "Test Stricter Rule"}</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
