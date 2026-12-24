"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, HeartPulse, ShieldCheck } from "lucide-react";
import {
  computeDeterministicHealthScore,
  type HealthFactorInput,
  type HealthScoreResult,
} from "@keyflow/shared";

export interface PnlHealthMetrics {
  revenueTotal: number;
  revenueOutstanding: number;
  overdueCount: number;
  expensesTotal: number;
  profitMarginPct: number;
}

const BAND_STYLE: Record<HealthScoreResult["band"], string> = {
  STRONG: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  HEALTHY: "border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-300",
  AT_RISK: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  CRITICAL: "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300",
};

const FACTOR_LABELS: Record<string, string> = {
  profit_margin: "Profit Margin",
  expense_discipline: "Expense Discipline",
  collections_efficiency: "Collections Efficiency",
  overdue_exposure: "Overdue Control",
};

function computePnlHealth(metrics: PnlHealthMetrics): HealthScoreResult | null {
  const rev = Number.isFinite(metrics.revenueTotal) ? Math.max(0, metrics.revenueTotal) : 0;
  const exp = Number.isFinite(metrics.expensesTotal) ? Math.max(0, metrics.expensesTotal) : 0;
  const outstanding = Number.isFinite(metrics.revenueOutstanding)
    ? Math.max(0, metrics.revenueOutstanding)
    : 0;
  const overdue = Number.isFinite(metrics.overdueCount) ? Math.max(0, metrics.overdueCount) : 0;
  const margin = Number.isFinite(metrics.profitMarginPct) ? metrics.profitMarginPct : 0;

  if (rev === 0 && exp === 0 && outstanding === 0) {
    return null;
  }

  // Scale profit margin: <=0% -> 0, 30%+ -> 100
  const marginScore = Math.max(0, Math.min(100, (margin / 30) * 100));

  // Expense discipline: 1 - (expenses / revenue), bounded [0, 100]
  const expenseScore =
    rev > 0 ? Math.max(0, Math.min(100, (1 - exp / rev) * 100)) : exp > 0 ? 0 : 100;

  // Collections efficiency: collected / (collected + outstanding)
  const billed = rev + outstanding;
  const collectionsScore = billed > 0 ? Math.max(0, Math.min(100, (rev / billed) * 100)) : 100;

  // Overdue exposure: 100 minus 15 points per overdue invoice
  const overdueScore = Math.max(0, Math.min(100, 100 - overdue * 15));

  const factors: HealthFactorInput[] = [
    { key: "profit_margin", score: marginScore, weight: 0.35 },
    { key: "expense_discipline", score: expenseScore, weight: 0.25 },
    { key: "collections_efficiency", score: collectionsScore, weight: 0.25 },
    { key: "overdue_exposure", score: overdueScore, weight: 0.15 },
  ];

  return computeDeterministicHealthScore(factors);
}

export function PnlHealthScorecard({ metrics }: { metrics: PnlHealthMetrics }) {
  const [expanded, setExpanded] = useState(false);

  const health = useMemo(() => computePnlHealth(metrics), [metrics]);

  return (
    <section
      aria-label="Deterministic financial health scorecard"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="pnl-health-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <HeartPulse className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Financial Health Scorecard</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Engine E05 · Auditable · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Bounded 0–100 financial health rating with exact weighted factor attribution.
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
        <div className="border-t border-border p-4 space-y-4" data-testid="pnl-health-body">
          {!health ? (
            <p className="text-xs text-muted-foreground" data-testid="pnl-health-empty">
              No revenue, expense, or receivables recorded in this period yet — health score is withheld rather than fabricated.
            </p>
          ) : (
            <div className="space-y-4" data-testid="pnl-health-score">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold tabular-nums">{health.score}</span>
                  <span className="text-xs text-muted-foreground">/ 100</span>
                </div>
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BAND_STYLE[health.band]}`}
                >
                  {health.band}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                {health.factors.map((f) => (
                  <div
                    key={f.key}
                    className="rounded-lg border border-border bg-background/60 p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{FACTOR_LABELS[f.key] ?? f.key}</span>
                      <span className="tabular-nums text-muted-foreground">
                        {Math.round(f.weight * 100)}% weight
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span>Score: {f.score}/100</span>
                      <span className="font-semibold tabular-nums">+{f.contribution} pts</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
