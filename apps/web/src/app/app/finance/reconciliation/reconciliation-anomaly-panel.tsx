"use client";

import { useMemo, useState } from "react";
import { Activity, ChevronDown, ChevronUp, Copy, ShieldCheck } from "lucide-react";
import { detectZScoreAnomalies } from "@keyflow/shared";
import { formatCurrency } from "@/lib/currency";

export interface ReconciliationAnomalyBankRow {
  id: string;
  date: string;
  description: string;
  amount: number;
  reference: string | null;
  status: "UNMATCHED" | "MATCHED" | "IGNORED";
}

export interface ReconciliationAnomalyLedgerRow {
  transactionId: string;
  date: string;
  amount: number;
  description: string | null;
}

export interface ReconciliationAnomalySessionRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  difference: string | number;
  status: "OPEN" | "NEEDS_REVIEW" | "RECONCILED";
}

export interface ReconciliationAnomalyPanelProps {
  bankTransactions: readonly ReconciliationAnomalyBankRow[];
  ledgerOpen: readonly ReconciliationAnomalyLedgerRow[];
  reconciliations: readonly ReconciliationAnomalySessionRow[];
  currency: string;
  onSelectBankRow?: (bankTransactionId: string) => void;
}

const THRESHOLD_OPTIONS = [1.5, 2.0, 2.5, 3.0] as const;

interface DuplicateCluster {
  key: string;
  date: string;
  description: string;
  amount: number;
  count: number;
  ids: string[];
}

function toCents(amount: number): number {
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

export function ReconciliationAnomalyScreenerPanel({
  bankTransactions,
  ledgerOpen,
  reconciliations,
  currency,
  onSelectBankRow,
}: ReconciliationAnomalyPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const [threshold, setThreshold] = useState<number>(2.0);

  const activeRows = useMemo(
    () => bankTransactions.filter((b) => b.status !== "IGNORED" && Number.isFinite(b.amount)),
    [bankTransactions],
  );

  const analysis = useMemo(() => {
    const magnitudes = activeRows.map((row) => Math.abs(row.amount));
    const zResult =
      magnitudes.length >= 3
        ? detectZScoreAnomalies(magnitudes, threshold)
        : { mean: 0, stdDev: 0, anomalies: [] };

    const flaggedRows = zResult.anomalies
      .map((point) => {
        const row = activeRows[point.index];
        if (!row) return null;
        return { row, zScore: point.zScore, direction: point.direction };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    // Deterministic duplicate-entry detection: same calendar day + exact integer cents + normalized description.
    const clusters = new Map<string, DuplicateCluster>();
    for (const row of activeRows) {
      const day = row.date.slice(0, 10);
      const cents = toCents(row.amount);
      const normDesc = row.description.trim().toLowerCase().replace(/\s+/g, " ");
      const key = `${day}|${cents}|${normDesc}`;
      const existing = clusters.get(key);
      if (existing) {
        existing.count += 1;
        existing.ids.push(row.id);
      } else {
        clusters.set(key, {
          key,
          date: day,
          description: row.description,
          amount: row.amount,
          count: 1,
          ids: [row.id],
        });
      }
    }
    const duplicates = Array.from(clusters.values()).filter((c) => c.count > 1);

    const unmatchedBankCents = activeRows
      .filter((b) => b.status === "UNMATCHED")
      .reduce((acc, b) => acc + toCents(b.amount), 0);
    const openLedgerCents = ledgerOpen.reduce((acc, l) => acc + toCents(l.amount), 0);
    const netVarianceCents = unmatchedBankCents - openLedgerCents;

    const sessionsWithDiff = reconciliations.filter(
      (r) => r.status !== "RECONCILED" && Math.abs(Number(r.difference)) > 0.01,
    );

    return {
      mean: zResult.mean,
      stdDev: zResult.stdDev,
      flaggedRows,
      duplicates,
      unmatchedBankCents,
      openLedgerCents,
      netVarianceCents,
      sessionsWithDiff,
    };
  }, [activeRows, ledgerOpen, reconciliations, threshold]);

  const findingsTotal =
    analysis.flaggedRows.length +
    analysis.duplicates.length +
    analysis.sessionsWithDiff.length;

  return (
    <section
      aria-label="Deterministic Bank Statement Anomaly and Variance Screener"
      className="rounded-xl border border-border/40 bg-card/40 overflow-hidden"
    >
      <div className="px-3 py-2 border-b border-border/30 flex items-center gap-2 flex-wrap">
        <Activity className="w-4 h-4 text-primary shrink-0" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground">
          E05 Bank Anomaly &amp; Variance Screener
        </h3>
        <span className="text-[11px] rounded-full border border-border/40 bg-background/60 px-2 py-0.5 text-muted-foreground">
          Zero-LLM · Deterministic Z-Score
        </span>
        <span
          className={`text-[11px] font-medium rounded-full px-2 py-0.5 ${
            findingsTotal > 0
              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          }`}
        >
          {findingsTotal > 0 ? `${findingsTotal} item(s) to review` : "No anomalies flagged"}
        </span>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {expanded ? (
            <>
              Hide <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              Inspect <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>

      {expanded && (
        <div className="p-3 space-y-3">
          <div className="grid sm:grid-cols-4 gap-2">
            <div className="rounded-lg border border-border/30 bg-background/50 p-2.5">
              <div className="text-[11px] text-muted-foreground">Active statement lines</div>
              <div className="text-sm font-mono font-semibold mt-0.5">{activeRows.length}</div>
              {activeRows.length >= 3 && (
                <div className="text-[11px] text-muted-foreground mt-0.5">
                  μ {formatCurrency(analysis.mean, currency)} · σ {formatCurrency(analysis.stdDev, currency)}
                </div>
              )}
            </div>
            <div className="rounded-lg border border-border/30 bg-background/50 p-2.5">
              <div className="text-[11px] text-muted-foreground">Unmatched bank net</div>
              <div className="text-sm font-mono font-semibold mt-0.5">
                {formatCurrency(analysis.unmatchedBankCents / 100, currency)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Open ledger: {formatCurrency(analysis.openLedgerCents / 100, currency)}
              </div>
            </div>
            <div className="rounded-lg border border-border/30 bg-background/50 p-2.5">
              <div className="text-[11px] text-muted-foreground">Unmatched gap (bank − ledger)</div>
              <div
                className={`text-sm font-mono font-semibold mt-0.5 ${
                  Math.abs(analysis.netVarianceCents) > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                }`}
              >
                {formatCurrency(analysis.netVarianceCents / 100, currency)}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">
                Open diff sessions: {analysis.sessionsWithDiff.length}
              </div>
            </div>
            <div className="rounded-lg border border-border/30 bg-background/50 p-2.5">
              <label htmlFor="recon-z-threshold" className="text-[11px] text-muted-foreground block">
                Outlier sensitivity (|z|)
              </label>
              <select
                id="recon-z-threshold"
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="mt-1 w-full rounded-md border border-border/40 bg-background px-2 py-1 text-xs font-mono"
              >
                {THRESHOLD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    ≥ {opt.toFixed(1)}σ
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeRows.length < 3 ? (
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              Import at least 3 non-ignored bank statement rows to run Z-score magnitude outlier detection.
            </p>
          ) : analysis.flaggedRows.length === 0 ? (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              All {activeRows.length} active statement lines fall within {threshold.toFixed(1)}σ of the account magnitude distribution.
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-foreground">
                Statistical magnitude outliers ({analysis.flaggedRows.length})
              </div>
              <ul className="divide-y divide-border/30 rounded-lg border border-border/30 bg-background/40">
                {analysis.flaggedRows.map(({ row, zScore, direction }) => (
                  <li key={row.id} className="px-3 py-2 text-xs flex items-center gap-2 flex-wrap">
                    <span className="font-mono rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5">
                      z={zScore.toFixed(2)} ({direction})
                    </span>
                    <span className="font-medium truncate max-w-[240px]">{row.description}</span>
                    <span className="text-muted-foreground">{row.date.slice(0, 10)}</span>
                    <span className="font-mono ml-auto">{formatCurrency(row.amount, currency)}</span>
                    <span className="text-[11px] text-muted-foreground">{row.status}</span>
                    {row.status === "UNMATCHED" && onSelectBankRow && (
                      <button
                        type="button"
                        onClick={() => onSelectBankRow(row.id)}
                        className="rounded border border-border/40 px-2 py-0.5 text-[11px] hover:bg-card"
                      >
                        Select row
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {analysis.duplicates.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-foreground flex items-center gap-1.5">
                <Copy className="w-3.5 h-3.5 text-amber-500" />
                Potential duplicate bank entries ({analysis.duplicates.length})
              </div>
              <ul className="divide-y divide-border/30 rounded-lg border border-border/30 bg-background/40">
                {analysis.duplicates.map((dup) => (
                  <li key={dup.key} className="px-3 py-2 text-xs flex items-center gap-2 flex-wrap">
                    <span className="font-mono rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 px-1.5 py-0.5">
                      ×{dup.count}
                    </span>
                    <span className="font-medium truncate max-w-[260px]">{dup.description}</span>
                    <span className="text-muted-foreground">{dup.date}</span>
                    <span className="font-mono ml-auto">{formatCurrency(dup.amount, currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
