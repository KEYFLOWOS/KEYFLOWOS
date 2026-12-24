"use client";

import { useMemo, useState } from "react";
import { Activity, ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { computeSloBurnRate } from "@keyflow/shared";

export interface SloBurnRatePanelProps {
  /** Optional observed HTTP error count from Runtime Posture snapshot. */
  observedHttpErrors?: number;
}

const ALERT_BADGE: Record<"OK" | "WARN" | "PAGE", string> = {
  OK: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  WARN: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  PAGE: "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300",
};

/**
 * Strictly read-only deterministic Google SRE multi-window SLO error-budget
 * burn-rate evaluator (Engine E09, 0 LLM calls, 0 network writes).
 */
export function SloBurnRatePanel({ observedHttpErrors }: SloBurnRatePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [sloTarget, setSloTarget] = useState("0.999");
  const [shortErrors, setShortErrors] = useState(
    observedHttpErrors !== undefined ? String(Math.max(0, observedHttpErrors)) : "2",
  );
  const [shortTotal, setShortTotal] = useState("1000");
  const [longErrors, setLongErrors] = useState(
    observedHttpErrors !== undefined ? String(Math.max(0, observedHttpErrors)) : "8",
  );
  const [longTotal, setLongTotal] = useState("10000");

  const evaluation = useMemo(() => {
    const target = Number(sloTarget);
    const se = Number(shortErrors);
    const st = Number(shortTotal);
    const le = Number(longErrors);
    const lt = Number(longTotal);

    if (
      !Number.isFinite(target) ||
      !Number.isFinite(se) ||
      !Number.isFinite(st) ||
      !Number.isFinite(le) ||
      !Number.isFinite(lt)
    ) {
      return { error: "All SLO inputs must be valid numbers.", result: null };
    }
    try {
      const result = computeSloBurnRate({
        sloTarget: target,
        shortWindowErrors: se,
        shortWindowTotal: st,
        longWindowErrors: le,
        longWindowTotal: lt,
      });
      return { error: null, result };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Unable to evaluate SLO burn rate.",
        result: null,
      };
    }
  }, [sloTarget, shortErrors, shortTotal, longErrors, longTotal]);

  return (
    <section
      aria-label="Read-only SLO burn-rate evaluator"
      className="rounded-2xl border border-border/70 bg-background/60"
    >
      <button
        type="button"
        data-testid="slo-burn-rate-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left hover:bg-muted/30 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Activity className="h-4 w-4 text-primary shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                SRE Multi-Window SLO Error-Budget Evaluator
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Engine E09 · Read-only · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Deterministic Google SRE 14.4x PAGE / 6x WARN burn-rate check over short &amp; long windows.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border/60 p-5 space-y-4" data-testid="slo-burn-rate-body">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">SLO Target</span>
              <select
                aria-label="SLO target"
                value={sloTarget}
                onChange={(e) => setSloTarget(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
              >
                <option value="0.99">99.0% (0.99)</option>
                <option value="0.995">99.5% (0.995)</option>
                <option value="0.999">99.9% (0.999)</option>
                <option value="0.9995">99.95% (0.9995)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Short window errors</span>
              <input
                type="number"
                min={0}
                aria-label="Short window errors"
                value={shortErrors}
                onChange={(e) => setShortErrors(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Short window total</span>
              <input
                type="number"
                min={0}
                aria-label="Short window total requests"
                value={shortTotal}
                onChange={(e) => setShortTotal(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Long window errors</span>
              <input
                type="number"
                min={0}
                aria-label="Long window errors"
                value={longErrors}
                onChange={(e) => setLongErrors(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-muted-foreground">Long window total</span>
              <input
                type="number"
                min={0}
                aria-label="Long window total requests"
                value={longTotal}
                onChange={(e) => setLongTotal(e.target.value)}
                className="w-full rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          {evaluation.error ? (
            <div
              role="alert"
              data-testid="slo-burn-rate-error"
              className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200"
            >
              {evaluation.error}
            </div>
          ) : (
            evaluation.result && (
              <div
                className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs"
                data-testid="slo-burn-rate-result"
              >
                <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                  <div className="text-[11px] text-muted-foreground">Alert Posture</div>
                  <div className="mt-1">
                    <span
                      className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${ALERT_BADGE[evaluation.result.alertLevel]}`}
                    >
                      {evaluation.result.alertLevel}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                  <div className="text-[11px] text-muted-foreground">Short Burn Rate</div>
                  <div className="mt-1 font-semibold tabular-nums">
                    {evaluation.result.shortBurnRate}x
                  </div>
                </div>
                <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                  <div className="text-[11px] text-muted-foreground">Long Burn Rate</div>
                  <div className="mt-1 font-semibold tabular-nums">
                    {evaluation.result.longBurnRate}x
                  </div>
                </div>
                <div className="rounded-xl border border-border/60 bg-card/50 p-3">
                  <div className="text-[11px] text-muted-foreground">Assessment</div>
                  <div className="mt-1 font-medium">{evaluation.result.reason}</div>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
