"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  GitCommit,
  History,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  fetchConstitutionalMatrix,
  fetchCurrentSelfModel,
  fetchEpistemicLedger,
  fetchSelfModelHistory,
  triggerSelfModelDiscovery,
  type CognitionConstitutionResponse,
  type CognitionCurrentResponse,
  type CognitionEpistemicResponse,
  type CognitionHistoryResponse,
} from "@/lib/api/cognition";

const DIMENSIONS = [
  "STRUCTURAL",
  "SPATIAL",
  "TEMPORAL",
  "FUNCTIONAL",
  "OPERATIONAL",
  "CONSTITUTIONAL",
  "CAUSAL",
  "METACOGNITIVE",
] as const;

const TIERS = ["STATIC_CODE", "CI_PROOF", "DEPLOYED_SHA", "RUNTIME_PROBE"] as const;

interface CognitionBundleState {
  current: CognitionCurrentResponse | null;
  history: CognitionHistoryResponse | null;
  epistemic: CognitionEpistemicResponse | null;
  constitution: CognitionConstitutionResponse | null;
  errors: string[];
  loading: boolean;
}

export default function AdminCognitionCentrePage() {
  const [state, setState] = useState<CognitionBundleState>({
    current: null,
    history: null,
    epistemic: null,
    constitution: null,
    errors: [],
    loading: true,
  });
  const [discovering, setDiscovering] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [curRes, histRes, epiRes, constRes] = await Promise.all([
      fetchCurrentSelfModel(),
      fetchSelfModelHistory(15),
      fetchEpistemicLedger(),
      fetchConstitutionalMatrix(),
    ]);
    const errors = [curRes.error, histRes.error, epiRes.error, constRes.error].filter(
      (e): e is string => Boolean(e),
    );
    setState({
      current: curRes.data,
      history: histRes.data,
      epistemic: epiRes.data,
      constitution: constRes.data,
      errors,
      loading: false,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetchCurrentSelfModel(),
      fetchSelfModelHistory(15),
      fetchEpistemicLedger(),
      fetchConstitutionalMatrix(),
    ]).then(([curRes, histRes, epiRes, constRes]) => {
      if (cancelled) return;
      const errors = [curRes.error, histRes.error, epiRes.error, constRes.error].filter(
        (e): e is string => Boolean(e),
      );
      setState({
        current: curRes.data,
        history: histRes.data,
        epistemic: epiRes.data,
        constitution: constRes.data,
        errors,
        loading: false,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleDiscover = async () => {
    setDiscovering(true);
    setActionNotice(null);
    const res = await triggerSelfModelDiscovery();
    if (res.error) {
      setActionNotice(`Discovery failed: ${res.error}`);
    } else if (res.data?.snapshot) {
      setActionNotice(
        `Persisted snapshot v${res.data.snapshot.version} (${res.data.snapshot.contentHash.slice(0, 12)})`,
      );
      await loadAll();
    }
    setDiscovering(false);
  };

  const snapshot = state.current?.snapshot ?? null;

  return (
    <div className="space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-border/60 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-primary">
            <Sparkles className="h-4 w-4" />
            <span>KEY-GENESIS-001</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Live Cognition Centre</h1>
          <p className="text-sm text-muted-foreground">
            Evidence-backed self-model, bitemporal history, 563-clause constitutional-to-runtime
            matrix, 6-mechanism enforcement dashboard, and epistemic uncertainty ledger.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={state.loading}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card/70 px-3 py-2 text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={state.loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleDiscover()}
            disabled={discovering}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            <Brain className="h-3.5 w-3.5" />
            {discovering ? "Discovering..." : "Run Live Discovery"}
          </button>
        </div>
      </header>

      {state.current?.sustainedHeartbeat && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/80 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={
                state.current.sustainedHeartbeat.healthy
                  ? "h-2 w-2 rounded-full bg-emerald-400"
                  : "h-2 w-2 rounded-full bg-red-400"
              }
            />
            <span className="font-semibold">Sustained Heartbeat:</span>
            <span className="text-muted-foreground">
              {state.current.sustainedHeartbeat.schedule} · {state.current.sustainedHeartbeat.totalTicks} ticks
            </span>
          </div>
          <div className="text-muted-foreground">
            {state.current.sustainedHeartbeat.lastDriftDetected
              ? "DRIFT DETECTED"
              : state.current.sustainedHeartbeat.healthy
                ? "Continuous Sync Healthy"
                : `Degraded: ${state.current.sustainedHeartbeat.lastError ?? "error"}`}
          </div>
        </div>
      )}

      {actionNotice && (
        <div
          role="status"
          className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-xs text-primary"
        >
          {actionNotice}
        </div>
      )}

      {state.errors.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-200 space-y-1"
        >
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 text-red-400" />
            <span>Backend Cognition Telemetry Partially Unavailable (D-141 Honest Mode)</span>
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {state.errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 1. Eight-Dimension Self-Model Awareness */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            8-Dimension Computational Self-Awareness
          </h2>
          {snapshot ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-300">
              <GitCommit className="h-3.5 w-3.5" />v{snapshot.version} ·{" "}
              {snapshot.commitSha.slice(0, 9)} · {snapshot.contentHash.slice(0, 10)}
            </span>
          ) : (
            <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-xs text-amber-200">
              {state.loading ? "Loading..." : "UNINITIALIZED — Run Live Discovery"}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DIMENSIONS.map((dim) => {
            const facet = snapshot?.facets?.[dim];
            const isAvailable = facet?.status === "available";
            return (
              <div
                key={dim}
                className="rounded-2xl border border-border/70 bg-background/70 p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold tracking-wide">{dim}</span>
                  {isAvailable ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" />
                      AVAILABLE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                      <AlertTriangle className="h-3 w-3" />
                      UNAVAILABLE
                    </span>
                  )}
                </div>
                {facet && facet.status === "available" ? (
                  <div className="text-xs text-muted-foreground">
                    {facet.entityCount} entities · {facet.edgeCount} edges
                  </div>
                ) : (
                  <div className="text-xs text-amber-200/80">
                    {facet && facet.status === "unavailable"
                      ? facet.error
                      : "No verified snapshot sampled yet"}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Constitutional-to-Runtime 4-Tier Matrix */}
      <section className="rounded-2xl border border-border/70 bg-background/70 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-semibold">
              Constitutional-to-Runtime Evidence Matrix
              {state.constitution ? ` (${state.constitution.totalClauses} clauses)` : ""}
            </h2>
          </div>
          {state.constitution && (
            <span className="text-xs text-muted-foreground">
              Active SHA: {state.constitution.activeCommitSha.slice(0, 9)} · Deployed SHA:{" "}
              {state.constitution.deployedCommitSha?.slice(0, 9) ?? "UNVERIFIED"}
            </span>
          )}
        </div>

        {state.constitution ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              {TIERS.map((tier) => {
                const counts = state.constitution!.countsByTier[tier];
                return (
                  <div
                    key={tier}
                    className="rounded-xl border border-border/60 bg-card/60 p-3 space-y-1.5 text-xs"
                  >
                    <div className="font-semibold text-foreground">{tier}</div>
                    <div className="flex justify-between text-emerald-300">
                      <span>VERIFIED</span>
                      <span>{counts.VERIFIED}</span>
                    </div>
                    <div className="flex justify-between text-amber-300">
                      <span>STALE / DRIFTED</span>
                      <span>{counts.STALE + counts.DRIFTED}</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>UNVERIFIED</span>
                      <span>{counts.UNVERIFIED}</span>
                    </div>
                    <div className="flex justify-between text-muted-foreground">
                      <span>N/A</span>
                      <span>{counts.NOT_APPLICABLE}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {state.constitution.mechanismCoverage && (
              <div className="rounded-xl border border-border/60 bg-card/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                    Constitutional Enforcement Dashboard (6 Mechanisms)
                  </h3>
                  <span className="text-[11px] text-muted-foreground">
                    Enforceable: {state.constitution.mechanismCoverage.enforceableTotal} · Human
                    Judgment / Directives:{" "}
                    {state.constitution.mechanismCoverage.humanJudgmentOrDirectiveCount} · Deferred
                    / Superseded:{" "}
                    {state.constitution.mechanismCoverage.deferredOrSupersededCount}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      label: "Formal specification",
                      pct: state.constitution.mechanismCoverage.mechanisms.formalSpecificationPct,
                    },
                    {
                      label: "Code implementation",
                      pct: state.constitution.mechanismCoverage.mechanisms.codeImplementationPct,
                    },
                    {
                      label: "CI verification",
                      pct: state.constitution.mechanismCoverage.mechanisms.ciVerificationPct,
                    },
                    {
                      label: "Runtime enforcement",
                      pct: state.constitution.mechanismCoverage.mechanisms.runtimeEnforcementPct,
                    },
                    {
                      label: "Agent compliance",
                      pct: state.constitution.mechanismCoverage.mechanisms.agentCompliancePct,
                    },
                    {
                      label: "Independent evidence",
                      pct: state.constitution.mechanismCoverage.mechanisms.independentEvidencePct,
                    },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-border/50 bg-background/60 p-2.5 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">{item.label}</span>
                        <span
                          className={
                            item.pct >= 90
                              ? "font-semibold text-emerald-300"
                              : item.pct >= 60
                                ? "font-semibold text-amber-300"
                                : "font-semibold text-red-300"
                          }
                        >
                          {item.pct.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={
                            item.pct >= 90
                              ? "h-full bg-emerald-400"
                              : item.pct >= 60
                                ? "h-full bg-amber-400"
                                : "h-full bg-red-400"
                          }
                          style={{ width: `${Math.min(100, Math.max(0, item.pct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      P5 Live Probe: {state.constitution.mechanismCoverage.proofDepthBreakdown.P5_LIVE_PROBE}
                    </span>
                    <span>·</span>
                    <span>
                      P4 Integration: {state.constitution.mechanismCoverage.proofDepthBreakdown.P4_INTEGRATION_DB}
                    </span>
                    <span>·</span>
                    <span>
                      P3 Behavioral: {state.constitution.mechanismCoverage.proofDepthBreakdown.P3_BEHAVIORAL_UNIT}
                    </span>
                    <span>·</span>
                    <span>
                      P2 AST: {state.constitution.mechanismCoverage.proofDepthBreakdown.P2_STRUCTURAL_AST}
                    </span>
                    <span>·</span>
                    <span>
                      P1 Presence: {state.constitution.mechanismCoverage.proofDepthBreakdown.P1_PRESENCE}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] text-muted-foreground/90">
                  {state.constitution.mechanismCoverage.antiFalseGreenNote}
                </p>
              </div>
            )}

            {state.constitution.runtimeProbeReceipts &&
              state.constitution.runtimeProbeReceipts.length > 0 && (
                <div className="rounded-xl border border-border/60 bg-card/40 p-3 space-y-2">
                  <div className="text-xs font-semibold text-foreground">
                    Live Cryptographic Runtime Probes (HMAC-SHA256)
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {state.constitution.runtimeProbeReceipts.map((probe) => (
                      <div
                        key={probe.probeId}
                        className="flex items-start justify-between gap-2 rounded-lg border border-border/50 bg-background/60 px-3 py-2 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="font-medium text-foreground">{probe.probeId}</div>
                          <div className="text-[11px] text-muted-foreground">{probe.detail}</div>
                        </div>
                        <span
                          className={
                            probe.status === "PASS" && probe.signatureVerified
                              ? "shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                              : "shrink-0 rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-semibold text-red-300"
                          }
                        >
                          {probe.status}
                          {probe.signatureVerified ? " · HMAC" : " · UNVERIFIED"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Constitutional binding telemetry unavailable.
          </p>
        )}
      </section>

      {/* 3. Epistemic Uncertainty & Conflict Ledger + Calibration */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-border/70 bg-background/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Epistemic Uncertainty & Conflict Ledger</h2>
            <span className="text-xs text-muted-foreground">
              Conflicts: {state.epistemic?.conflictCount ?? "—"} · Unknowns:{" "}
              {state.epistemic?.unknownCount ?? "—"}
            </span>
          </div>

          {state.epistemic && state.epistemic.conflicts.length > 0 && (
            <div className="space-y-2">
              {state.epistemic.conflicts.map((c) => (
                <div
                  key={`${c.subjectKey}::${c.predicate}`}
                  className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs space-y-1"
                >
                  <div className="font-semibold text-red-200">
                    CONFLICT (Blocks Promotion): {c.subjectKey} · {c.predicate}
                  </div>
                  <div className="text-red-200/80">
                    Sources: {(c.conflictSources ?? [c.provenanceUri]).join(", ")}
                  </div>
                </div>
              ))}
            </div>
          )}

          {state.epistemic && state.epistemic.unknowns.length > 0 && (
            <div className="space-y-1.5">
              {state.epistemic.unknowns.slice(0, 6).map((u) => (
                <div
                  key={`${u.subjectKey}::${u.predicate}`}
                  className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
                >
                  UNKNOWN: {u.subjectKey} · {u.predicate} ({u.provenanceUri})
                </div>
              ))}
            </div>
          )}

          {state.epistemic &&
            state.epistemic.conflicts.length === 0 &&
            state.epistemic.unknowns.length === 0 && (
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
                <span>Zero unresolved epistemic conflicts in active snapshot.</span>
              </div>
            )}
        </section>

        {/* 4. Bitemporal Timeline & Calibration */}
        <section className="rounded-2xl border border-border/70 bg-background/70 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-semibold">Bitemporal Self-Model History & Calibration</h2>
            </div>
            {snapshot?.calibration && (
              <span className="text-xs text-muted-foreground">
                ECE:{" "}
                {snapshot.calibration.expectedCalibrationError !== null
                  ? snapshot.calibration.expectedCalibrationError.toFixed(3)
                  : "N/A"}{" "}
                · Damping: {snapshot.calibration.autonomyDampingFactor}x
              </span>
            )}
          </div>

          {state.history && state.history.snapshots.length > 0 ? (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {state.history.snapshots.map((snap) => (
                <div
                  key={snap.id ?? `${snap.version}-${snap.contentHash}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-card/60 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">v{snap.version}</span>{" "}
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px]">
                      {snap.stateKind}
                    </span>{" "}
                    <span className="text-muted-foreground">{snap.commitSha.slice(0, 9)}</span>
                  </div>
                  <div className="text-muted-foreground">
                    {snap.verifiedReceipt
                      ? `Reviewed by ${snap.verifiedReceipt.reviewerId}`
                      : `hash ${snap.contentHash.slice(0, 10)}`}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No historical snapshots persisted yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
