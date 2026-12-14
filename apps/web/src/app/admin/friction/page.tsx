"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Flame,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  fetchCrossTenantPriors,
  fetchFrictionLedger,
  triggerShadowReplaySweep,
  updateFrictionStatus,
  type CrossTenantPriorsReport,
  type FrictionCluster,
  type FrictionLedgerData,
  type FrictionStatus,
} from "@/lib/api/product-analytics";
import { openFrictionCaptureHud } from "@/lib/telemetry/flight-recorder";
import { getStoredBusinessId } from "@/lib/workspace";
import { LearnedProposalsCard } from "@/components/intelligence/learned-proposals-card";

const SEVERITY_BADGE: Record<string, string> = {
  critical: "bg-red-500/15 text-red-300 border-red-500/30",
  high: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  medium: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  low: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

function buildPacketMarkdown(cluster: FrictionCluster): string {
  return [
    `## Execution Packet: ${cluster.fingerprint}`,
    `- State: CHARACTERIZING`,
    `- Category: ${cluster.category} | Severity: ${cluster.severity} | Priority: ${cluster.priorityScore} (${cluster.frequency}x)`,
    `- Route: ${cluster.route} (module: ${cluster.module})`,
    `- Summary: ${cluster.summary}`,
    cluster.sampleCorrelationId ? `- Correlation ID: ${cluster.sampleCorrelationId}` : null,
    cluster.serverTrace
      ? `- Server Trace: ${cluster.serverTrace.method} ${cluster.serverTrace.route} -> ${cluster.serverTrace.statusCode} (${cluster.serverTrace.durationMs}ms)`
      : null,
    `- Ratchet Requirement: Write failing test/eval reproducing ${cluster.fingerprint} before implementing fix; PR-only human merge.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export default function AdminFrictionPage() {
  const [businessId] = useState<string>(() =>
    typeof window !== "undefined" ? (getStoredBusinessId() ?? "") : "",
  );
  const [windowDays, setWindowDays] = useState<number>(14);
  const [ledger, setLedger] = useState<FrictionLedgerData | null>(null);
  const [priors, setPriors] = useState<CrossTenantPriorsReport | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(businessId));
  const [copiedFp, setCopiedFp] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [runningReplay, setRunningReplay] = useState<boolean>(false);
  const [replayNotice, setReplayNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!businessId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [ledgerRes, priorsRes] = await Promise.all([
      fetchFrictionLedger(businessId, { windowDays, limit: 50 }),
      fetchCrossTenantPriors(businessId, 30),
    ]);
    if (ledgerRes.data) setLedger(ledgerRes.data);
    if (priorsRes.data) setPriors(priorsRes.data);
    setLoading(false);
  }, [businessId, windowDays]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      fetchFrictionLedger(businessId, { windowDays, limit: 50 }),
      fetchCrossTenantPriors(businessId, 30),
    ]).then(([ledgerRes, priorsRes]) => {
      if (cancelled) return;
      if (ledgerRes.data) setLedger(ledgerRes.data);
      if (priorsRes.data) setPriors(priorsRes.data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, windowDays]);

  const handleStatusChange = async (cluster: FrictionCluster, status: FrictionStatus) => {
    if (!businessId || !cluster.latestFeedbackId) return;
    setUpdatingId(cluster.fingerprint);
    const res = await updateFrictionStatus(businessId, cluster.latestFeedbackId, { status });
    setUpdatingId(null);
    if (!res.error) {
      void loadData();
    }
  };

  const handleCopyPacket = (cluster: FrictionCluster) => {
    void navigator.clipboard.writeText(buildPacketMarkdown(cluster));
    setCopiedFp(cluster.fingerprint);
    window.setTimeout(() => setCopiedFp(null), 1500);
  };

  const handleRunShadowReplay = async () => {
    if (!businessId || runningReplay) return;
    setRunningReplay(true);
    setReplayNotice(null);
    const res = await triggerShadowReplaySweep(businessId);
    setRunningReplay(false);
    setReplayNotice(
      res.error
        ? `Shadow replay failed: ${res.error}`
        : "Shadow-replay eval & canary rollback sweep triggered.",
    );
  };

  const metrics = ledger?.metrics;

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] uppercase tracking-[0.25em] text-primary">
            Compounding Self-Improvement Engine
          </div>
          <h1 className="text-2xl font-bold text-foreground mt-0.5">
            Friction Ledger & Learning Loops
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Live dogfooding Flight Recorder packets, implicit AI signals, workflow discovery, and
            k-anonymized structural priors.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={windowDays}
            onChange={(e) => setWindowDays(Number(e.target.value))}
            className="rounded-xl border border-border/70 bg-slate-950/70 px-3 py-2 text-xs text-foreground"
            aria-label="Window days"
          >
            <option value={7}>Last 7 days</option>
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
          </select>

          <button
            type="button"
            disabled={!businessId || runningReplay}
            onClick={() => void handleRunShadowReplay()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-medium text-violet-300 hover:bg-violet-500/25 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {runningReplay ? "Running Sweep..." : "Run Shadow Replay"}
          </button>

          <button
            type="button"
            onClick={() => openFrictionCaptureHud({ category: "ux_friction" })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/15 px-3 py-2 text-xs font-medium text-primary hover:bg-primary/25"
          >
            <Flame className="w-3.5 h-3.5" />
            Capture Friction (Shift+Alt+.)
          </button>

          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-slate-950/70 px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {replayNotice && (
        <div className="rounded-2xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-xs text-violet-200">
          {replayNotice}
        </div>
      )}

      {!businessId && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          Select an active business workspace first to inspect its Friction Ledger and learned
          proposals.
        </div>
      )}

      {/* 4 North-Star Compounding Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-border/70 bg-slate-950/70 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Friction / Active Hour</span>
            <Activity className="w-4 h-4 text-orange-400" />
          </div>
          <div className="text-2xl font-bold text-foreground">
            {metrics ? metrics.frictionEventsPerActiveHour.toFixed(2) : "—"}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Target: trend down ({metrics?.totals.frictionEvents ?? 0} total events)
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-slate-950/70 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Zero-Edit Acceptance</span>
            <Sparkles className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-foreground">
            {metrics ? `${Math.round(metrics.zeroEditAcceptanceRate * 100)}%` : "—"}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Target: trend up ({metrics?.totals.aiPositiveNoEdit ?? 0} clean approvals)
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-slate-950/70 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Corrections / 10 Turns</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-foreground">
            {metrics ? metrics.correctionRatePer10Turns.toFixed(2) : "—"}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Target: trend down ({metrics?.totals.aiCorrections ?? 0} corrections)
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-slate-950/70 p-4 space-y-1">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Repeat Failure Rate</span>
            <ShieldCheck className="w-4 h-4 text-sky-400" />
          </div>
          <div className="text-2xl font-bold text-foreground">
            {metrics ? `${Math.round(metrics.repeatFailureRate * 100)}%` : "—"}
          </div>
          <div className="text-[11px] text-muted-foreground">
            Ratchet target: 0% ({metrics?.totals.recurredAfterFix ?? 0} reopened)
          </div>
        </div>
      </div>

      {/* Ranked Friction Ledger */}
      <div className="rounded-2xl border border-border/70 bg-slate-950/70 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Ranked Friction Ledger (Frequency × Severity × Recency)
            </h2>
            <p className="text-xs text-muted-foreground">
              Deduplicated by fingerprint. Copy any cluster as a bounded Execution Packet for coding
              agents.
            </p>
          </div>
          <span className="text-xs text-muted-foreground">
            {ledger?.clusters.length ?? 0} active clusters
          </span>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-muted-foreground">
            Loading Friction Ledger...
          </div>
        ) : !ledger || ledger.clusters.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
            No friction clusters recorded in the last {windowDays} days. Press{" "}
            <kbd className="px-1.5 py-0.5 rounded bg-muted">Shift+Alt+.</kbd> anywhere in the app to
            log your first packet.
          </div>
        ) : (
          <div className="space-y-3">
            {ledger.clusters.map((cluster) => (
              <div
                key={cluster.fingerprint}
                className="rounded-xl border border-border/70 bg-slate-900/60 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${SEVERITY_BADGE[cluster.severity] ?? SEVERITY_BADGE.medium}`}
                      >
                        {cluster.severity}
                      </span>
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-mono text-primary">
                        score {cluster.priorityScore} · {cluster.frequency}×
                      </span>
                      <span className="text-xs font-mono text-muted-foreground">
                        {cluster.fingerprint}
                      </span>
                      <span className="rounded-md bg-muted/50 px-2 py-0.5 text-[10px] text-foreground">
                        {cluster.category}
                      </span>
                      {cluster.recurredAfterFix && (
                        <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                          RECURRED AFTER FIX
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-foreground">{cluster.summary}</p>
                    <div className="text-[11px] text-muted-foreground flex flex-wrap gap-3">
                      <span>Route: {cluster.route}</span>
                      <span>Module: {cluster.module}</span>
                      <span>Status: {cluster.status}</span>
                      {cluster.serverTrace && (
                        <span>
                          Trace: {cluster.serverTrace.method} {cluster.serverTrace.route} (
                          {cluster.serverTrace.statusCode}, {cluster.serverTrace.durationMs}ms)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopyPacket(cluster)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
                    >
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      {copiedFp === cluster.fingerprint ? "Copied" : "Copy Packet"}
                    </button>
                    {cluster.latestFeedbackId && (
                      <>
                        <button
                          type="button"
                          disabled={updatingId === cluster.fingerprint}
                          onClick={() => void handleStatusChange(cluster, "SHIPPED")}
                          className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-500/20"
                        >
                          Mark Shipped
                        </button>
                        <button
                          type="button"
                          disabled={updatingId === cluster.fingerprint}
                          onClick={() => void handleStatusChange(cluster, "VERIFIED_RESOLVED")}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300 hover:bg-emerald-500/20"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verify
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Loop 3 & Loop 4 panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <LearnedProposalsCard businessId={businessId} windowDays={30} />

        <div className="rounded-2xl border border-border/70 bg-slate-950/70 p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Cross-Tenant Structural Priors (k ≥ {priors?.kThreshold ?? 10})
            </h3>
            <p className="text-xs text-muted-foreground">
              Privacy-safe structural enums only — zero PII, zero free-text, cohorts below k are
              strictly suppressed ({priors?.suppressedBuckets ?? 0} suppressed).
            </p>
          </div>
          {!priors || priors.priors.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/70 p-4 text-xs text-muted-foreground text-center">
              No structural cohorts have reached k ≥ {priors?.kThreshold ?? 10} distinct businesses
              yet. Privacy gate is holding tight.
            </div>
          ) : (
            <div className="space-y-2">
              {priors.priors.slice(0, 12).map((prior) => (
                <div
                  key={`${prior.module}:${prior.eventName}`}
                  className="flex items-center justify-between rounded-xl border border-border/60 bg-slate-900/50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-mono text-foreground">{prior.eventName}</span>
                    <span className="ml-2 text-muted-foreground">({prior.module})</span>
                  </div>
                  <div className="text-right text-muted-foreground">
                    {prior.distinctBusinessCount} businesses · {prior.totalEventCount} events
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
