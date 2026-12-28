"use client";

import {
  DollarSign,
  TrendingUp,
  Clock,
  AlertTriangle,
  RefreshCw,
} from "lucide-react";
import type { CommerceStats } from "@/lib/client";
import { readStateLabel } from "@/lib/failure-kit";
import { formatCurrencyCompact } from "@/lib/currency";
import { NoAccessState } from "@/components/ui/no-access-state";
import type { CommerceStatsRead } from "../hooks/use-commerce-stats-read";

/**
 * The Sales KPI strip (FU-S3-02, RND-SALES-KPI-STRIP-TRUTH; D-339, D-249 to D-252, FAILURE-KIT). It draws the server's
 * figures (useCommerceStatsRead, one read for the page) and nothing else: no figure computed in the browser from the
 * invoices and quotes, and no zero standing in for a read that is out, failed or was refused. It used to fall back to
 * a browser computation under another revenue rule (PAID totals only), which read "TTD 0" while loading and for good
 * after a failed or refused read: a silent all-clear on receivables.
 *
 * `data-state` says which: `loading` | `refreshing` | `loaded` | `failed` | `no-access` (the marker the journeys and
 * the sweep wait for, FU-S3-03). Figures are in the answer's own currency, the bucket they are in.
 */
interface CommerceKpiStripProps {
  read: CommerceStatsRead;
  stats: CommerceStats | null;
  refreshing?: boolean;
  onRetry?: () => void;
}

type StripState = "loading" | "refreshing" | "loaded" | "failed" | "no-access";

interface KpiMetricProps {
  icon: React.ElementType;
  label: string;
  value: string;
  color: string;
  score?: number;
}

function KpiMetric({ icon: Icon, label, value, color, score }: KpiMetricProps) {
  return (
    <div
      className="rounded-xl p-3 border border-border/70 dark:border-white/[0.08] bg-card/70 dark:bg-white/[0.025] transition-colors"
      style={{
        background: `color-mix(in srgb, ${color} 7%, transparent)`,
        borderColor: `color-mix(in srgb, ${color} 22%, transparent)`,
      }}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <div
          className="flex h-6 w-6 items-center justify-center rounded-lg flex-shrink-0"
          style={{ background: `color-mix(in srgb, ${color} 16%, transparent)` }}
        >
          <Icon className="h-3 w-3" style={{ color }} />
        </div>
        <span className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</span>
      </div>
      <div data-testid="kpi-value" className="text-sm font-display font-bold" style={{ color }}>
        {value}
      </div>
      {score !== undefined && (
        <div className="mt-1.5 h-1 rounded-full bg-muted/50 overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-1000"
            style={{ width: `${Math.min(score, 100)}%`, background: color }}
          />
        </div>
      )}
    </div>
  );
}

const MUTED = "hsl(var(--kf-muted-foreground))";
const TILES = [
  { icon: DollarSign, label: "Revenue", color: "hsl(var(--kf-success, 160 70% 45%))" },
  { icon: Clock, label: "Owed", color: "hsl(var(--kf-warning, 30 90% 55%))" },
  { icon: AlertTriangle, label: "Overdue", color: "hsl(var(--kf-error, 0 80% 60%))" },
  { icon: TrendingUp, label: "Conversion", color: "hsl(var(--kf-accent1))" },
] as const;

export function CommerceKpiStrip({ read, stats, refreshing = false, onRetry }: CommerceKpiStripProps) {
  if (read.kind === "no-access") {
    return (
      <div data-testid="commerce-kpi-strip" data-state="no-access">
        <NoAccessState variant="inline" message={read.message} what="the sales figures" />
      </div>
    );
  }

  let state: StripState;
  let metrics: KpiMetricProps[];
  if (read.kind === "ok" && stats) {
    state = refreshing ? "refreshing" : "loaded";
    const currency = stats.currency;
    // Overdue is the server's overdueAmount alone (due-date based, like the Snapshot hero). The OVERDUE status count
    // is not read: nothing on the server sets that status by itself, and an OVERDUE invoice in another currency is
    // not in this figure.
    const overdue = stats.overdueAmount > 0;
    metrics = [
      { ...TILES[0], value: formatCurrencyCompact(stats.totalRevenue, currency) },
      { ...TILES[1], value: formatCurrencyCompact(stats.outstandingAmount, currency) },
      { ...TILES[2], value: overdue ? formatCurrencyCompact(stats.overdueAmount, currency) : "None", color: overdue ? TILES[2].color : MUTED },
      { ...TILES[3], value: `${stats.quoteConversionRate}%`, score: stats.quoteConversionRate },
    ];
  } else {
    // Loading or failed: the labelled tiles say so, with no figure and no score bar.
    const shown = read.kind === "failed" ? read : ({ kind: "loading" } as const);
    state = shown.kind === "failed" ? "failed" : "loading";
    metrics = TILES.map((t) => ({ ...t, value: readStateLabel(shown), color: MUTED }));
  }
  const busy = state === "loading" || state === "refreshing";

  return (
    <div data-testid="commerce-kpi-strip" data-state={state} aria-busy={busy ? true : undefined}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {metrics.map((metric) => (
          <KpiMetric key={metric.label} {...metric} />
        ))}
      </div>
      {read.kind === "failed" && (
        <div role="alert" className="mt-2 flex items-center gap-2 text-xs" style={{ color: "hsl(var(--kf-error))" }}>
          <span>{read.message}</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded-md border border-border/60 px-2 py-0.5 text-xs font-medium hover:bg-muted/40"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
