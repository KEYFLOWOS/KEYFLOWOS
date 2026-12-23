"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ShieldCheck, TrendingUp } from "lucide-react";
import { forecastHoltWinters } from "@keyflow/shared";
import { formatCurrency } from "./report-types";

export interface SeasonalForecastPanelProps {
  currency?: string;
}

function computeSeasonalForecast(
  seriesInput: string,
  seasonLengthInput: string,
  horizonInput: string,
) {
  const tokens = seriesInput
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const values: number[] = [];
  for (const token of tokens) {
    const n = Number(token);
    if (!Number.isFinite(n)) {
      return { error: `"${token}" is not a valid numeric revenue value.`, result: null };
    }
    values.push(n);
  }

  const seasonLength = Number.parseInt(seasonLengthInput, 10);
  const horizon = Number.parseInt(horizonInput, 10);

  if (!Number.isInteger(seasonLength) || seasonLength < 2 || seasonLength > 12) {
    return { error: "Season length must be an integer between 2 and 12.", result: null };
  }
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 12) {
    return { error: "Forecast horizon must be an integer between 1 and 12.", result: null };
  }

  try {
    const result = forecastHoltWinters(values, seasonLength, horizon);
    return { error: null, result };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Unable to run seasonal forecast.",
      result: null,
    };
  }
}

export function SeasonalForecastPanel({ currency = "TTD" }: SeasonalForecastPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [seriesInput, setSeriesInput] = useState(
    "42000, 38000, 45000, 61000, 46000, 41000, 49000, 66000",
  );
  const [seasonLengthInput, setSeasonLengthInput] = useState("4");
  const [horizonInput, setHorizonInput] = useState("4");

  const evaluation = useMemo(
    () => computeSeasonalForecast(seriesInput, seasonLengthInput, horizonInput),
    [seriesInput, seasonLengthInput, horizonInput],
  );

  const safeCurrency = (currency || "TTD").trim().toUpperCase();

  return (
    <section
      aria-label="Seasonal Holt-Winters revenue forecaster"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="seasonal-forecast-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors min-h-[44px]"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <TrendingUp className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Seasonal Revenue Forecaster (Holt-Winters)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Engine E05 · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Triple exponential smoothing for quarterly or monthly seasonal cycles (peaks &amp; troughs).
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
        <div className="border-t border-border p-4 space-y-4" data-testid="seasonal-forecast-body">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-xs sm:col-span-2">
              <span className="font-medium text-muted-foreground">
                Historical periods ({safeCurrency}, ≥ 2 full seasons)
              </span>
              <input
                type="text"
                aria-label="Historical seasonal revenue series"
                value={seriesInput}
                onChange={(e) => setSeriesInput(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-foreground">Season length (periods)</span>
              <select
                aria-label="Season length"
                value={seasonLengthInput}
                onChange={(e) => setSeasonLengthInput(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              >
                <option value="4">Quarterly (4)</option>
                <option value="6">Semi-annual (6)</option>
                <option value="12">Monthly (12)</option>
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-foreground">Forecast horizon</span>
              <input
                type="number"
                min={1}
                max={12}
                aria-label="Forecast horizon periods"
                value={horizonInput}
                onChange={(e) => setHorizonInput(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
              />
            </label>
          </div>

          {evaluation.error ? (
            <div
              role="alert"
              data-testid="seasonal-forecast-error"
              className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200"
            >
              {evaluation.error}
            </div>
          ) : (
            evaluation.result && (
              <div className="space-y-3" data-testid="seasonal-forecast-output">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
                  <div className="rounded-lg border border-border bg-background/60 p-2.5">
                    <div className="text-[11px] text-muted-foreground">Smoothed Level</div>
                    <div className="mt-0.5 font-semibold tabular-nums">
                      {formatCurrency(evaluation.result.level, safeCurrency)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-background/60 p-2.5">
                    <div className="text-[11px] text-muted-foreground">Trend / Period</div>
                    <div className="mt-0.5 font-semibold tabular-nums">
                      {evaluation.result.trend >= 0 ? "+" : ""}
                      {formatCurrency(evaluation.result.trend, safeCurrency)}
                    </div>
                  </div>
                  {evaluation.result.forecast.slice(0, 2).map((val, idx) => (
                    <div key={idx} className="rounded-lg border border-primary/20 bg-primary/5 p-2.5">
                      <div className="text-[11px] text-muted-foreground">Forecast +{idx + 1}</div>
                      <div className="mt-0.5 font-semibold tabular-nums">
                        {formatCurrency(val, safeCurrency)}
                      </div>
                    </div>
                  ))}
                </div>

                {evaluation.result.forecast.length > 2 && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    {evaluation.result.forecast.map((val, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 tabular-nums"
                      >
                        <span className="text-muted-foreground">P+{idx + 1}:</span>
                        <span className="font-medium">{formatCurrency(val, safeCurrency)}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
