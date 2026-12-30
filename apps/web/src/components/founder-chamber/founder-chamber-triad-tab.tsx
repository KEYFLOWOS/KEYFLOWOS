"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Clock,
  Flame,
  GitBranch,
  Loader2,
  Package,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";

export interface AwarenessTriadApiReport {
  schema: string;
  generatedAt: string;
  hlc: string;
  traceparent: string;
  scorecard: {
    selfAwarenessPct: number;
    spatialAwarenessPct: number;
    temporalAwarenessPct: number;
  };
  sbom: {
    bomFormat: string;
    specVersion: string;
    componentCount: number;
  };
  spatial: {
    indexedFiles: number;
    structuralEdges: number;
    layerFitnessPassed: boolean;
    layerViolations: Array<{ ruleId: string; from: string; to: string }>;
    blastRadius: {
      target: string;
      directDependents: string[];
      transitiveDependents: string[];
      hiddenTemporalPeers: string[];
      impactedConstitutionClauses: string[];
      totalImpactedFiles: number;
    } | null;
  };
  temporal: {
    commitsAnalyzed: number;
    temporalCouplingsFound: number;
    hiddenTemporalCouplings: Array<{
      fileA: string;
      fileB: string;
      coChanges: number;
      couplingRatio: number;
      hiddenCoupling: boolean;
    }>;
    topHotspots: Array<{
      path: string;
      lines: number;
      churnCommits: number;
      distinctAuthors: number;
      topAuthorShare: number;
      busFactorRisk: boolean;
      hotspotScore: number;
    }>;
  };
}

interface FounderChamberTriadTabProps {
  getAuthHeaders: () => Record<string, string>;
  onInspectFile: (relPath: string) => void;
}

export function FounderChamberTriadTab({
  getAuthHeaders,
  onInspectFile,
}: FounderChamberTriadTabProps) {
  const [report, setReport] = useState<AwarenessTriadApiReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [targetInput, setTargetInput] = useState("packages/shared/src/self-model/bitemporal.ts");

  const fetchTriad = useCallback(
    async (targetPath?: string) => {
      const qs = targetPath?.trim() ? `?target=${encodeURIComponent(targetPath.trim())}` : "";
      const res = await fetch(`/api/founder-chamber/awareness-triad${qs}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data = (await res.json()) as { ok: boolean; report?: AwarenessTriadApiReport };
      if (!data.ok || !data.report) throw new Error("Empty triad report");
      return data.report;
    },
    [getAuthHeaders],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchTriad("packages/shared/src/self-model/bitemporal.ts")
      .then((rep) => {
        if (!cancelled) {
          setReport(rep);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load Awareness Triad");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetchTriad]);

  const runProbe = async (pathOverride?: string) => {
    const query = (pathOverride ?? targetInput).trim();
    if (pathOverride !== undefined) setTargetInput(pathOverride);
    setLoading(true);
    setError(null);
    try {
      const rep = await fetchTriad(query);
      setReport(rep);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to compute blast radius");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runProbe();
  };

  if (!report && !error) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-black/40 p-6 flex flex-col items-center justify-center gap-2 text-center">
        <Loader2 className="h-5 w-5 text-teal-300 animate-spin" />
        <p className="text-xs font-medium text-white">Computing Self · Spatial · Temporal Triad…</p>
        <p className="text-[11px] text-white/50">Mining 200 commits, 11K import edges &amp; CycloneDX 1.6 SBOM</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Causal HLC / W3C Trace Stamp */}
      <section className="rounded-2xl border border-teal-400/25 bg-gradient-to-br from-[#08161a] via-[#090d16] to-[#140e09] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radar className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-xs font-bold uppercase tracking-wider text-teal-200 truncate">
                Self · Spatial · Temporal Awareness Triad
              </h2>
              <p className="text-[10.5px] text-white/55 truncate">
                Models@run.time · Tornhill Git Coupling · HLC + W3C Trace
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runProbe()}
            aria-label="Refresh Awareness Triad"
            className="rounded-lg border border-white/[0.12] bg-white/[0.05] p-1.5 text-white/75 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {error && (
          <p className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}

        {report && (
          <>
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "Self-Aware", value: report.scorecard.selfAwarenessPct, tone: "text-orange-300" },
                { label: "Spatial", value: report.scorecard.spatialAwarenessPct, tone: "text-teal-300" },
                { label: "Temporal", value: report.scorecard.temporalAwarenessPct, tone: "text-emerald-300" },
              ].map((g) => (
                <div key={g.label} className="rounded-xl border border-white/[0.08] bg-black/50 p-2.5 text-center">
                  <div className="text-[10px] text-white/55">{g.label}</div>
                  <div className={`mt-0.5 text-lg font-bold tabular-nums ${g.tone}`}>{g.value}%</div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-black/45 p-2.5 space-y-1 font-mono text-[10px] text-white/65">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-teal-300 shrink-0">
                  <Clock className="h-3 w-3" aria-hidden="true" /> HLC
                </span>
                <span className="truncate text-white/85">{report.hlc}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-orange-300 shrink-0">W3C</span>
                <span className="truncate text-white/75">{report.traceparent}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-emerald-300 shrink-0">
                  <Package className="h-3 w-3" aria-hidden="true" /> SBOM
                </span>
                <span className="truncate">
                  {report.sbom.bomFormat} {report.sbom.specVersion} · {report.sbom.componentCount} pkgs ·{" "}
                  {report.spatial.indexedFiles.toLocaleString()} files
                </span>
              </div>
            </div>
          </>
        )}
      </section>

      {report && (
        <>
          {/* Interactive K-Hop Structural + Temporal Blast-Radius Probe */}
          <section className="rounded-2xl border border-white/[0.09] bg-black/40 p-3.5 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-orange-300">
              K-Hop Structural + Temporal Blast Radius
            </div>
            <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
              <input
                type="text"
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                placeholder="Repo file path to simulate impact…"
                className="flex-1 min-w-0 rounded-xl border border-white/[0.12] bg-black/60 px-2.5 py-2 font-mono text-[11px] text-white placeholder:text-white/35 focus:border-teal-400/55 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                aria-label="Compute Blast Radius"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-[#14110f] hover:brightness-110 disabled:opacity-50"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              </button>
            </form>

            {report.spatial.blastRadius && (
              <div className="rounded-xl border border-teal-400/25 bg-teal-500/10 p-2.5 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-teal-200 truncate">{report.spatial.blastRadius.target}</span>
                  <span className="shrink-0 rounded-full bg-black/50 px-2 py-0.5 font-mono text-[10px] text-orange-300">
                    {report.spatial.blastRadius.totalImpactedFiles} impacted
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                  <div className="rounded-lg bg-black/45 p-1.5">
                    <div className="text-white/50">Direct</div>
                    <div className="text-white font-semibold">{report.spatial.blastRadius.directDependents.length}</div>
                  </div>
                  <div className="rounded-lg bg-black/45 p-1.5">
                    <div className="text-white/50">Transitive</div>
                    <div className="text-white font-semibold">{report.spatial.blastRadius.transitiveDependents.length}</div>
                  </div>
                  <div className="rounded-lg bg-black/45 p-1.5">
                    <div className="text-white/50">Hidden Git</div>
                    <div className="text-amber-300 font-semibold">{report.spatial.blastRadius.hiddenTemporalPeers.length}</div>
                  </div>
                </div>
                {report.spatial.blastRadius.impactedConstitutionClauses.length > 0 && (
                  <div className="text-[10px] text-teal-100">
                    Constitution Clauses:{" "}
                    <span className="font-mono">
                      {report.spatial.blastRadius.impactedConstitutionClauses.slice(0, 6).join(", ")}
                    </span>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Tornhill Churn x Complexity Hotspots */}
          <section className="rounded-2xl border border-white/[0.09] bg-black/40 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-rose-300">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                Top Churn × Complexity Hotspots ({report.temporal.commitsAnalyzed} commits)
              </span>
            </div>
            <ul className="space-y-1.5">
              {report.temporal.topHotspots.slice(0, 6).map((h) => (
                <li
                  key={h.path}
                  className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-2.5 py-2 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => void runProbe(h.path)}
                    className="min-w-0 flex-1 text-left hover:text-teal-200 transition-colors"
                  >
                    <div className="font-mono text-[10.5px] text-white truncate">{h.path}</div>
                    <div className="text-[10px] text-white/50">
                      {h.churnCommits} commits · {h.lines}L · Score{" "}
                      <span className="text-orange-300 font-mono">{h.hotspotScore}</span>
                      {h.busFactorRisk && <span className="ml-1.5 text-rose-300">· Bus-Factor Risk</span>}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onInspectFile(h.path)}
                    className="shrink-0 rounded-lg border border-white/[0.1] px-2 py-1 text-[10px] text-teal-200 hover:bg-white/[0.06]"
                  >
                    X-Ray
                  </button>
                </li>
              ))}
            </ul>
          </section>

          {/* Hidden Temporal Couplings */}
          <section className="rounded-2xl border border-white/[0.09] bg-black/40 p-3.5 space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
              Hidden Temporal Couplings ({report.temporal.hiddenTemporalCouplings.length})
            </div>
            {report.temporal.hiddenTemporalCouplings.length === 0 ? (
              <p className="text-[11px] text-white/55">Zero hidden co-change pairs detected in recent commits.</p>
            ) : (
              <ul className="space-y-1.5">
                {report.temporal.hiddenTemporalCouplings.slice(0, 5).map((p) => (
                  <li
                    key={`${p.fileA}-${p.fileB}`}
                    className="rounded-xl border border-amber-400/20 bg-amber-500/[0.06] px-2.5 py-2 space-y-0.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono text-amber-200">
                      <span>{p.coChanges} co-changes · {Math.round(p.couplingRatio * 100)}% coupled</span>
                      <span>NO IMPORT EDGE</span>
                    </div>
                    <div className="font-mono text-[10px] text-white/85 truncate">{p.fileA}</div>
                    <div className="font-mono text-[10px] text-white/65 truncate">↔ {p.fileB}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Honest Architectural Layer-Fitness Report */}
          <section className="rounded-2xl border border-white/[0.09] bg-black/40 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-teal-300">
                {report.spatial.layerFitnessPassed ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                )}
                Layer Fitness ({report.spatial.structuralEdges.toLocaleString()} edges)
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                  report.spatial.layerFitnessPassed
                    ? "bg-emerald-500/15 text-emerald-200"
                    : "bg-amber-500/15 text-amber-200"
                }`}
              >
                {report.spatial.layerViolations.length} findings
              </span>
            </div>
            {report.spatial.layerViolations.length > 0 && (
              <ul className="space-y-1 max-h-40 overflow-y-auto pr-1">
                {report.spatial.layerViolations.slice(0, 6).map((v) => (
                  <li key={`${v.ruleId}-${v.from}-${v.to}`} className="rounded-lg bg-black/50 px-2 py-1.5 font-mono text-[9.5px] text-white/75">
                    <span className="text-amber-300">{v.ruleId}</span>: {v.from} → {v.to}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
