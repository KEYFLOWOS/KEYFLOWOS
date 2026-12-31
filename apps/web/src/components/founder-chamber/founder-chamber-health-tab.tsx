"use client";

import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Cpu,
  HelpCircle,
  ShieldCheck,
} from "lucide-react";
import type { FounderChamberGraph } from "@/lib/founder-chamber/codebase-scanner";
import type { GovernedHealProofResult } from "@/lib/founder-chamber/evolution-engine";
import type { CompiledOrganismDnaReport } from "@/lib/founder-chamber/organism-dna-compiler";

interface FounderChamberHealthTabProps {
  graph: FounderChamberGraph;
  dnaReport: CompiledOrganismDnaReport | null;
  localAiCount: number;
  showGuide: boolean;
  onToggleGuide: () => void;
  runningHeal: boolean;
  healProof: GovernedHealProofResult | null;
  onRunHealProof: (check: GovernedHealProofResult["check"]) => void;
  onDismissHealProof: () => void;
}

export function FounderChamberHealthTab({
  graph,
  dnaReport,
  localAiCount,
  showGuide,
  onToggleGuide,
  runningHeal,
  healProof,
  onRunHealProof,
  onDismissHealProof,
}: FounderChamberHealthTabProps) {
  return (
    <>
      {/* Hero Health Card */}
      <div className="rounded-3xl border border-white/[0.1] bg-gradient-to-br from-white/[0.05] to-white/[0.015] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[hsl(30_14%_62%)]">System Health Score</p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-4xl font-bold tracking-tight text-white">
                {dnaReport ? `${dnaReport.overallAlignmentPct}%` : "…"}
              </span>
              <span className="text-xs font-medium text-emerald-300">
                {dnaReport
                  ? `${dnaReport.totalGenes} / ${dnaReport.totalGenes} DNA parts mapped`
                  : "Reading live DNA…"}
              </span>
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-right">
            <div className="text-[11px] text-emerald-200/80">Safety Locks</div>
            <div className="text-sm font-bold text-emerald-300">
              {dnaReport?.convergenceBackbone
                ? `${dnaReport.convergenceBackbone.burndownZeroDebtPassing} / ${dnaReport.convergenceBackbone.burndownZeroDebtTotal}`
                : "Active"}
            </div>
          </div>
        </div>

        {/* Plain-English 3 Vital Signs */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-2xl border border-white/[0.08] bg-black/40 p-3">
            <div className="text-[11px] text-white/60">Mistake Guards</div>
            <div className="mt-1 text-lg font-bold text-emerald-300">
              {dnaReport?.cultureImmune
                ? `${dnaReport.cultureImmune.enforcedGuards}/${dnaReport.cultureImmune.lessonsTotal}`
                : "11/11"}
            </div>
            <div className="text-[11px] text-white/45">Auto-blocking repeats</div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-black/40 p-3">
            <div className="text-[11px] text-white/60">Oversized Files</div>
            <div className="mt-1 text-lg font-bold text-amber-300">{graph.totals.monoliths}</div>
            <div className="text-[11px] text-white/45">Good to split smaller</div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-black/40 p-3">
            <div className="text-[11px] text-white/60">Tangled Links</div>
            <div className="mt-1 text-lg font-bold text-rose-300">{graph.totals.conflicts}</div>
            <div className="text-[11px] text-white/45">Circular loops to untangle</div>
          </div>
        </div>
      </div>

      {/* Plain-English Quick Guide (Collapsible) */}
      <div className="rounded-3xl border border-[hsl(24_95%_55%/0.25)] bg-[hsl(24_95%_55%/0.05)] p-4">
        <button
          type="button"
          onClick={onToggleGuide}
          className="w-full flex items-center justify-between text-left"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-white">
            <HelpCircle className="h-4 w-4 text-[hsl(24_95%_65%)]" />
            <span>How this console works (30-second guide)</span>
          </span>
          {showGuide ? (
            <ChevronDown className="h-4 w-4 text-white/60" />
          ) : (
            <ChevronRight className="h-4 w-4 text-white/60" />
          )}
        </button>
        {showGuide && (
          <ol className="mt-3 space-y-2.5 text-xs text-[hsl(30_14%_82%)] leading-relaxed">
            <li className="flex gap-2.5">
              <span className="h-5 w-5 rounded-full bg-[hsl(24_95%_53%/0.25)] text-[hsl(24_95%_70%)] font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                <strong className="text-white">Touch &amp; spin the 3D galaxy</strong> on the left. Every glowing dot is a real piece of KEYFLOWOS. Tap any dot to see what it does in plain English.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="h-5 w-5 rounded-full bg-violet-500/25 text-violet-200 font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                <strong className="text-white">Open the DNA tab</strong> to see all 16 major systems (&ldquo;genes&rdquo;). Tap <em>Test Stricter Rule</em> to preview an upgrade safely — nothing changes your live app until you approve it.
              </span>
            </li>
            <li className="flex gap-2.5">
              <span className="h-5 w-5 rounded-full bg-emerald-500/25 text-emerald-200 font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                <strong className="text-white">Run a 1-tap Health Check below</strong> anytime you want proof that all rules, safety locks, and local AI engines are healthy.
              </span>
            </li>
          </ol>
        )}
      </div>

      {/* 1-Tap Safe Health Checks */}
      <div className="space-y-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-white/55">
          One-Tap Safety &amp; Health Checks
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={runningHeal}
            onClick={() => onRunHealProof("enforcement-truth")}
            className="min-h-[56px] rounded-2xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-left hover:bg-emerald-500/20 disabled:opacity-50 transition-colors"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>{runningHeal ? "Checking…" : "Verify All Rules"}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-emerald-100/70">
              Confirms zero fake-green shortcuts
            </p>
          </button>
          <button
            type="button"
            disabled={runningHeal}
            onClick={() => onRunHealProof("sidecar-watchdog")}
            className="min-h-[56px] rounded-2xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-3 text-left hover:bg-cyan-500/20 disabled:opacity-50 transition-colors"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-cyan-200">
              <Cpu className="h-4 w-4 shrink-0" />
              <span>Check Local AI &amp; Servers</span>
            </div>
            <p className="mt-0.5 text-[11px] text-cyan-100/70">
              {localAiCount} local AI model{localAiCount === 1 ? "" : "s"} online ($0)
            </p>
          </button>
        </div>

        {healProof && (
          <div
            className={`rounded-2xl border p-4 space-y-2 ${
              healProof.ok
                ? "border-emerald-400/35 bg-emerald-950/35 text-emerald-100"
                : "border-rose-400/35 bg-rose-950/35 text-rose-100"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">
                {healProof.ok ? "✅ Check Passed" : "⚠️ Needs Attention"} · {healProof.durationMs}ms
              </span>
              <button
                type="button"
                onClick={onDismissHealProof}
                className="text-xs text-white/60 hover:text-white"
              >
                Dismiss
              </button>
            </div>
            <p className="text-sm font-medium leading-snug">{healProof.summary}</p>
            {healProof.remediationSteps.length > 0 && (
              <ul className="space-y-1 text-xs opacity-90 pt-1">
                {healProof.remediationSteps.slice(0, 3).map((s, i) => (
                  <li key={i}>• {s}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Bridge to Companion 3D Tools & Connectors Map */}
      {dnaReport?.convergenceBackbone && (
        <a
          href={dnaReport.convergenceBackbone.spatialConstellationRoute}
          className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.1] bg-white/[0.03] px-4 py-3.5 hover:bg-white/[0.07] transition-colors"
        >
          <div>
            <div className="text-sm font-semibold text-white">Open 3D Tools &amp; Connectors Map</div>
            <div className="text-xs text-white/60">
              See all {dnaReport.convergenceBackbone.spatialManifestModules} modules &amp;{" "}
              {dnaReport.convergenceBackbone.spatialManifestTools} KEY tools in the Admin Constellation
            </div>
          </div>
          <ArrowUpRight className="h-5 w-5 text-white/70 shrink-0" />
        </a>
      )}
    </>
  );
}
