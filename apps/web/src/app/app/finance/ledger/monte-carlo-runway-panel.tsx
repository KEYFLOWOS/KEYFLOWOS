"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from "lucide-react";
import { simulateCashflowRunway } from "@keyflow/shared";

function formatMoney(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function clampNumber(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function MonteCarloRunwayPanel() {
  const [expanded, setExpanded] = useState(false);
  const [startingCash, setStartingCash] = useState("25000");
  const [monthlyRev, setMonthlyRev] = useState("18000");
  const [revVolPct, setRevVolPct] = useState("25");
  const [monthlyExp, setMonthlyExp] = useState("15500");
  const [expVolPct, setExpVolPct] = useState("10");
  const [horizonMonths, setHorizonMonths] = useState("6");
  const [oneOffMonth, setOneOffMonth] = useState("3");
  const [oneOffAmount, setOneOffAmount] = useState("0");

  const simulation = useMemo(() => {
    const start = clampNumber(startingCash, -1_000_000_000, 1_000_000_000, 25000);
    const rev = clampNumber(monthlyRev, 0, 1_000_000_000, 18000);
    const revVol = clampNumber(revVolPct, 0, 200, 25) / 100;
    const exp = clampNumber(monthlyExp, 0, 1_000_000_000, 15500);
    const expVol = clampNumber(expVolPct, 0, 200, 10) / 100;
    const horizon = Math.trunc(clampNumber(horizonMonths, 1, 36, 6));
    const oMonth = Math.trunc(clampNumber(oneOffMonth, 1, horizon, 1));
    const oAmt = clampNumber(oneOffAmount, 0, 1_000_000_000, 0);

    return simulateCashflowRunway({
      startingCash: start,
      monthlyRevenueMean: rev,
      monthlyRevenueVolatility: revVol,
      monthlyExpenseMean: exp,
      monthlyExpenseVolatility: expVol,
      scheduledOutflows: oAmt > 0 ? { [oMonth]: oAmt } : undefined,
      horizonMonths: horizon,
      iterations: 2000,
      seed: 20261213,
    });
  }, [
    startingCash,
    monthlyRev,
    revVolPct,
    monthlyExp,
    expVolPct,
    horizonMonths,
    oneOffMonth,
    oneOffAmount,
  ]);

  const crunchPct = (simulation.cashCrunchProbability * 100).toFixed(1);
  const highRisk = simulation.cashCrunchProbability >= 0.2;

  return (
    <section
      aria-label="Deterministic E06 Monte Carlo Cashflow Runway Simulator"
      className="rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="w-4 h-4 text-emerald-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              E06 Monte Carlo Cashflow Runway Simulator
            </div>
            <div className="text-[11px] text-muted-foreground">
              2,000 seeded Mulberry32 scenarios · P10–P90 runway &amp; safety buffer · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-border/40 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="space-y-1">
              <label htmlFor="mc-starting-cash" className="block text-[11px] text-muted-foreground">
                Starting Cash
              </label>
              <input
                id="mc-starting-cash"
                type="number"
                value={startingCash}
                onChange={(e) => setStartingCash(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-monthly-rev" className="block text-[11px] text-muted-foreground">
                Monthly Revenue
              </label>
              <input
                id="mc-monthly-rev"
                type="number"
                min={0}
                value={monthlyRev}
                onChange={(e) => setMonthlyRev(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-monthly-exp" className="block text-[11px] text-muted-foreground">
                Monthly Expenses
              </label>
              <input
                id="mc-monthly-exp"
                type="number"
                min={0}
                value={monthlyExp}
                onChange={(e) => setMonthlyExp(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-horizon" className="block text-[11px] text-muted-foreground">
                Horizon (months)
              </label>
              <input
                id="mc-horizon"
                type="number"
                min={1}
                max={36}
                value={horizonMonths}
                onChange={(e) => setHorizonMonths(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-rev-vol" className="block text-[11px] text-muted-foreground">
                Revenue Volatility (%)
              </label>
              <input
                id="mc-rev-vol"
                type="number"
                min={0}
                max={200}
                value={revVolPct}
                onChange={(e) => setRevVolPct(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-exp-vol" className="block text-[11px] text-muted-foreground">
                Expense Volatility (%)
              </label>
              <input
                id="mc-exp-vol"
                type="number"
                min={0}
                max={200}
                value={expVolPct}
                onChange={(e) => setExpVolPct(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-oneoff-month" className="block text-[11px] text-muted-foreground">
                One-Off Month
              </label>
              <input
                id="mc-oneoff-month"
                type="number"
                min={1}
                max={36}
                value={oneOffMonth}
                onChange={(e) => setOneOffMonth(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="mc-oneoff-amount" className="block text-[11px] text-muted-foreground">
                One-Off Outflow
              </label>
              <input
                id="mc-oneoff-amount"
                type="number"
                min={0}
                value={oneOffAmount}
                onChange={(e) => setOneOffAmount(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span
              role={highRisk ? "alert" : undefined}
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-semibold ${
                highRisk
                  ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
                  : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              }`}
            >
              {highRisk ? (
                <AlertTriangle className="w-3 h-3" />
              ) : (
                <CheckCircle2 className="w-3 h-3" />
              )}
              Cash-Crunch Risk: {crunchPct}%
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-border/60 bg-muted/30 text-foreground/85">
              <ShieldCheck className="w-3 h-3 text-indigo-500" />
              Recommended Safety Buffer:{" "}
              <strong>{formatMoney(simulation.recommendedSafetyBuffer)}</strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-muted-foreground">
              Seed: {simulation.seed} · {simulation.iterations.toLocaleString()} runs · 0 LLM calls
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
            {(
              [
                ["P10 (Downside)", simulation.endingCash.p10],
                ["P25", simulation.endingCash.p25],
                ["P50 (Median)", simulation.endingCash.p50],
                ["P75", simulation.endingCash.p75],
                ["P90 (Upside)", simulation.endingCash.p90],
              ] as const
            ).map(([label, val]) => (
              <div
                key={label}
                className="rounded-lg border border-border/50 bg-background/70 p-2.5"
              >
                <div className="text-[10px] text-muted-foreground">{label}</div>
                <div
                  className={`text-sm font-semibold mt-0.5 ${
                    val < 0 ? "text-red-500" : "text-foreground"
                  }`}
                >
                  {formatMoney(val)}
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-foreground/85">
              Monthly Median Trajectory ({simulation.horizonMonths} months)
            </div>
            <ol
              aria-label="Monthly Median Cash Trajectory"
              className="flex flex-wrap gap-1.5 text-[11px]"
            >
              {simulation.monthlyMedianPath.map((val, idx) => (
                <li
                  key={`month-${idx + 1}`}
                  className="px-2 py-1 rounded-md border border-border/50 bg-background/60"
                >
                  <span className="text-muted-foreground mr-1">M{idx + 1}:</span>
                  <span className={val < 0 ? "font-semibold text-red-500" : "font-medium"}>
                    {formatMoney(val)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
