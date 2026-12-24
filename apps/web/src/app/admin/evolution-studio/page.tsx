"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Flame,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import {
  fetchCrossTenantPriors,
  fetchFrictionLedger,
  type CrossTenantPriorsReport,
  type FrictionCluster,
  type FrictionLedgerData,
} from "@/lib/api/product-analytics";
import { openFrictionCaptureHud } from "@/lib/telemetry/flight-recorder";
import { getStoredBusinessId } from "@/lib/workspace";
import {
  FOUNDER_STUDIO_READONLY_TOOLS,
  compileEvolutionProposalDossier,
  compileEvolutionProposalMarkdown,
  validateEvolutionProposalDossier,
  validateEvolutionProposalInput,
  type EvolutionProposalInput,
  type ProposalSeverity,
} from "@/lib/founder-evolution-proposal";
import { ForgeBlueprintCompilerPanel } from "./forge-blueprint-compiler-panel";

const DEFAULT_INPUT: EvolutionProposalInput = {
  dossierNumber: 8,
  slug: "",
  title: "",
  route: "/app/command-center",
  moduleName: "command-center",
  severity: "high",
  observedFriction: "",
  desiredOutcome: "",
  deterministicMechanism: "",
  negativeControlAttack: "",
  negativeControlExpectedFailure: "",
  frictionFingerprint: null,
};

export default function FounderEvolutionStudioPage() {
  const [businessId] = useState<string>(() =>
    typeof window !== "undefined" ? (getStoredBusinessId() ?? "") : "",
  );
  const [windowDays, setWindowDays] = useState<number>(14);
  const [ledger, setLedger] = useState<FrictionLedgerData | null>(null);
  const [priors, setPriors] = useState<CrossTenantPriorsReport | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(businessId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<EvolutionProposalInput>(DEFAULT_INPUT);
  const [copiedMode, setCopiedMode] = useState<"json" | "md" | null>(null);

  const loadSignals = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [ledgerRes, priorsRes] = await Promise.all([
        businessId ? fetchFrictionLedger(businessId, { windowDays }) : Promise.resolve({ data: null, error: null }),
        businessId ? fetchCrossTenantPriors(businessId, windowDays) : Promise.resolve({ data: null, error: null }),
      ]);
      if (ledgerRes.data) setLedger(ledgerRes.data);
      if (priorsRes.data) setPriors(priorsRes.data);
      if (ledgerRes.error || priorsRes.error) {
        setLoadError(ledgerRes.error || priorsRes.error || "Some telemetry signals could not be loaded.");
      }
    } finally {
      setLoading(false);
    }
  }, [businessId, windowDays]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [ledgerRes, priorsRes] = await Promise.all([
          businessId ? fetchFrictionLedger(businessId, { windowDays }) : Promise.resolve({ data: null, error: null }),
          businessId ? fetchCrossTenantPriors(businessId, windowDays) : Promise.resolve({ data: null, error: null }),
        ]);
        if (cancelled) return;
        if (ledgerRes.data) setLedger(ledgerRes.data);
        if (priorsRes.data) setPriors(priorsRes.data);
        setLoadError(ledgerRes.error || priorsRes.error || null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId, windowDays]);

  const inputCheck = useMemo(() => validateEvolutionProposalInput(form), [form]);

  const compiled = useMemo(() => {
    if (!inputCheck.ok) return null;
    try {
      const dossier = compileEvolutionProposalDossier(form);
      const dossierCheck = validateEvolutionProposalDossier(dossier);
      if (!dossierCheck.ok) return { error: dossierCheck.errors.join("; "), dossier: null, markdown: null };
      const markdown = compileEvolutionProposalMarkdown(form, dossier);
      return { error: null, dossier, markdown };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Could not compile candidate proposal",
        dossier: null,
        markdown: null,
      };
    }
  }, [form, inputCheck.ok]);

  const loadClusterIntoComposer = (cluster: FrictionCluster) => {
    const sev: ProposalSeverity =
      cluster.severity === "critical" ||
      cluster.severity === "high" ||
      cluster.severity === "medium" ||
      cluster.severity === "low"
        ? cluster.severity
        : "medium";
    setForm((prev) => ({
      ...prev,
      title: `Resolve ${cluster.module} friction: ${cluster.summary}`.slice(0, 120),
      slug: cluster.module,
      route: cluster.route || "/app",
      moduleName: cluster.module || "core",
      severity: sev,
      observedFriction: `Observed ${cluster.frequency}x on ${cluster.route} (${cluster.category}, priority ${cluster.priorityScore}): ${cluster.summary}`,
      desiredOutcome: `Eliminate recurring ${cluster.category} failure on ${cluster.route} so users complete the workflow end-to-end without silent failure or friction.`,
      deterministicMechanism: `Enforce a deterministic server/UI validation and state-transition guard in ${cluster.module} covering fingerprint ${cluster.fingerprint} with zero LLM calls.`,
      negativeControlAttack: `Replay the ${cluster.category} fault condition (${cluster.fingerprint}) against ${cluster.route} with missing/invalid state.`,
      negativeControlExpectedFailure: `Guard fails closed deterministically with an explicit error and zero silent fallback or corrupt state.`,
      frictionFingerprint: cluster.fingerprint,
    }));
  };

  const handleCopy = async (mode: "json" | "md") => {
    if (!compiled?.dossier || !compiled.markdown) return;
    const text = mode === "json" ? `${JSON.stringify(compiled.dossier, null, 2)}\n` : compiled.markdown;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      // Clipboard unavailable in restricted browser context
    }
  };

  const handleDownloadJson = () => {
    if (!compiled?.dossier) return;
    const blob = new Blob([`${JSON.stringify(compiled.dossier, null, 2)}\n`], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${compiled.dossier.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-primary mb-1">
            <Sparkles className="w-3.5 h-3.5" />
            RD-DOSSIER-007 · Candidate-Only Evolution Loop
          </div>
          <h1 className="text-2xl font-bold tracking-tight">Founder Self-Evolution Studio</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Inspect live friction signals, document limitations you discover on phone or desktop, and compile
            deterministic, RD-GATE-01-compliant candidate proposals for human-reviewed PRs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openFrictionCaptureHud()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
          >
            <Flame className="w-3.5 h-3.5" />
            Capture Live Friction
          </button>
          <button
            type="button"
            onClick={() => void loadSignals()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border/70 bg-slate-900/70 px-3 py-2 text-xs font-medium hover:border-primary/50 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Signals
          </button>
        </div>
      </div>

      {/* Constitutional Boundary Banner (BAN-004 / RR-SELFTUNE-CANDIDATE-ONLY) */}
      <div
        data-testid="founder-studio-governance-banner"
        className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3"
      >
        <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
        <div className="text-xs text-emerald-100/90 space-y-1">
          <div className="font-semibold text-emerald-300">
            Governed Candidate-Only Mode (BAN-004 · RR-SELFTUNE-CANDIDATE-ONLY · LC-D40a)
          </div>
          <p>
            Read-only diagnostics and deterministic RD-DOSSIER compilation (<code className="text-emerald-200">llmCalls = 0</code>).
            KEY cannot self-tune, alter model preferences, weaken evaluators, auto-merge, or deploy to production from this studio.
          </p>
        </div>
      </div>

      {/* Read-Only Tool Surface */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {FOUNDER_STUDIO_READONLY_TOOLS.map((tool) => (
          <div
            key={tool.id}
            className="rounded-xl border border-border/60 bg-slate-950/70 p-3 space-y-1"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">{tool.label}</span>
              <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-medium text-primary">
                {tool.mode === "read_only" ? "READ-ONLY" : "CANDIDATE"}
              </span>
            </div>
            <div className="text-[11px] font-mono text-muted-foreground truncate">{tool.sourceEndpoint}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Live Friction Clusters & Priors */}
        <section className="lg:col-span-5 rounded-2xl border border-border/70 bg-slate-950/70 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Flame className="w-4 h-4 text-amber-400" />
              Live Friction & Gap Signals
            </h2>
            <select
              aria-label="Signal window days"
              value={windowDays}
              onChange={(e) => setWindowDays(Number(e.target.value))}
              className="rounded-lg border border-border/70 bg-slate-900 px-2 py-1 text-xs"
            >
              <option value={7}>Last 7d</option>
              <option value={14}>Last 14d</option>
              <option value={30}>Last 30d</option>
            </select>
          </div>

          {loadError && (
            <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {loadError}
            </div>
          )}

          {!businessId && (
            <p className="text-xs text-muted-foreground">
              Select a workspace in the main app to inspect business-specific friction clusters, or compose a platform-wide evolution proposal directly on the right.
            </p>
          )}

          {ledger && ledger.clusters.length > 0 ? (
            <ul className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {ledger.clusters.slice(0, 12).map((cluster) => (
                <li
                  key={cluster.fingerprint}
                  className="rounded-xl border border-border/60 bg-slate-900/60 p-3 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-foreground truncate">{cluster.summary}</div>
                      <div className="text-[11px] text-muted-foreground font-mono truncate">
                        {cluster.route} · {cluster.module} · {cluster.frequency}x
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full border border-border/60 px-2 py-0.5 text-[10px] uppercase">
                      {cluster.severity}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => loadClusterIntoComposer(cluster)}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-primary/20"
                  >
                    <Wrench className="w-3 h-3" />
                    Load into Studio
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl border border-border/50 bg-slate-900/40 p-4 text-xs text-muted-foreground">
              {loading ? "Loading live friction clusters..." : "No open friction clusters in this window. Use the composer to file any UX or capability limitation you uncover."}
            </div>
          )}

          {priors && (
            <div className="rounded-xl border border-border/50 bg-slate-900/40 p-3 text-xs space-y-1">
              <div className="font-medium text-foreground">Anonymized Cross-Tenant Priors ({windowDays}d)</div>
              <div className="text-muted-foreground">
                {priors.priors.length} anonymized prior(s) (k≥{priors.kThreshold}, {priors.suppressedBuckets} suppressed) · zero tenant PII exposed.
              </div>
            </div>
          )}
        </section>

        {/* Right: Deterministic Candidate Proposal Composer */}
        <section className="lg:col-span-7 rounded-2xl border border-border/70 bg-slate-950/70 p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary" />
              Candidate Evolution Proposal Composer (RD-DOSSIER)
            </h2>
            <span className="text-[11px] text-muted-foreground font-mono">llmCalls = 0</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Dossier #</span>
              <input
                type="number"
                min={1}
                max={999}
                value={form.dossierNumber}
                onChange={(e) => setForm((f) => ({ ...f, dossierNumber: Number(e.target.value) || 8 }))}
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Observed Route</span>
              <input
                type="text"
                value={form.route}
                onChange={(e) => setForm((f) => ({ ...f, route: e.target.value }))}
                placeholder="/app/commerce"
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs font-mono"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Severity</span>
              <select
                value={form.severity}
                onChange={(e) => setForm((f) => ({ ...f, severity: e.target.value as ProposalSeverity }))}
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Proposal Title</span>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="e.g. One-tap invoice template switcher on mobile"
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Module</span>
              <input
                type="text"
                value={form.moduleName}
                onChange={(e) => setForm((f) => ({ ...f, moduleName: e.target.value }))}
                placeholder="commerce / bookings / crm"
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs font-mono"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground">Observed Limitation / User Friction (L0)</span>
            <textarea
              rows={2}
              value={form.observedFriction}
              onChange={(e) => setForm((f) => ({ ...f, observedFriction: e.target.value }))}
              placeholder="Describe exactly what failed, felt cluttered, or blocked end-to-end work..."
              className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground">Desired End-to-End Behaviour</span>
            <textarea
              rows={2}
              value={form.desiredOutcome}
              onChange={(e) => setForm((f) => ({ ...f, desiredOutcome: e.target.value }))}
              placeholder="Describe the clean end-to-end user experience and dormant-capacity rule..."
              className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
            />
          </label>

          <label className="block space-y-1 text-xs">
            <span className="text-muted-foreground">Deterministic-First Mechanism (Zero-LLM Path)</span>
            <textarea
              rows={2}
              value={form.deterministicMechanism}
              onChange={(e) => setForm((f) => ({ ...f, deterministicMechanism: e.target.value }))}
              placeholder="Specify the state machine, schema check, or deterministic server/UI rule..."
              className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Negative Control: Attack / Regression</span>
              <textarea
                rows={2}
                value={form.negativeControlAttack}
                onChange={(e) => setForm((f) => ({ ...f, negativeControlAttack: e.target.value }))}
                placeholder="What regression or bypass should fail closed?"
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Negative Control: Expected Failure</span>
              <textarea
                rows={2}
                value={form.negativeControlExpectedFailure}
                onChange={(e) => setForm((f) => ({ ...f, negativeControlExpectedFailure: e.target.value }))}
                placeholder="What exact test error or HTTP status proves the guard works?"
                className="w-full rounded-xl border border-border/70 bg-slate-900 px-3 py-2 text-xs"
              />
            </label>
          </div>

          {/* Fail-closed validation feedback */}
          {!inputCheck.ok && (
            <div
              role="alert"
              data-testid="founder-studio-validation-alert"
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                inputCheck.code === "FOUNDER_STUDIO_MUTATION_FORBIDDEN"
                  ? "border-red-500/50 bg-red-500/10 text-red-200"
                  : "border-border/70 bg-slate-900/60 text-muted-foreground"
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {inputCheck.code === "FOUNDER_STUDIO_MUTATION_FORBIDDEN"
                  ? "Blocked by BAN-004 / RR-SELFTUNE-CANDIDATE-ONLY"
                  : "Complete all required RD-GATE-01 fields to compile candidate proposal"}
              </div>
              <ul className="list-disc pl-4 space-y-0.5">
                {inputCheck.errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {compiled?.dossier && (
            <div
              data-testid="founder-studio-compiled-ready"
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{compiled.dossier.id}</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px]">
                    T2 · selfModificationForbidden=true
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopy("md")}
                    className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-slate-900 px-2.5 py-1.5 text-xs hover:border-primary/50"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    {copiedMode === "md" ? "Copied PR Brief" : "Copy PR Brief"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopy("json")}
                    className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-slate-900 px-2.5 py-1.5 text-xs hover:border-primary/50"
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    {copiedMode === "json" ? "Copied JSON" : "Copy RD-DOSSIER JSON"}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJson}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/50 bg-primary/15 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/25"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download JSON
                  </button>
                </div>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg bg-black/50 p-2.5 text-[11px] font-mono text-slate-200">
                {JSON.stringify(compiled.dossier, null, 2)}
              </pre>
            </div>
          )}
        </section>

        <ForgeBlueprintCompilerPanel />
      </div>
    </div>
  );
}
