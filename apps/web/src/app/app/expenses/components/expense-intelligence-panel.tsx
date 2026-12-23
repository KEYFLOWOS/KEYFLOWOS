"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  FileSearch,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import {
  detectZScoreAnomalies,
  parseOcrBankTransferSlip,
  parseReceiptDocument,
  simulateCashflowRunway,
} from "@keyflow/shared";

export interface ExpenseIntelligenceItem {
  id: string;
  amount: number;
  currency?: string | null;
  vendor?: string | null;
  description?: string | null;
  category?: { name?: string | null } | null;
}

export interface ExpenseIntelligencePanelProps {
  expenses: readonly ExpenseIntelligenceItem[];
  defaultCurrency?: string;
}

function formatMoney(amount: number, currency: string): string {
  const code = (currency || "TTD").trim().toUpperCase();
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${code} ${safe.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function ExpenseIntelligencePanel({
  expenses,
  defaultCurrency = "TTD",
}: ExpenseIntelligencePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<"anomalies" | "runway" | "parser">("anomalies");

  // 1. Spend Anomaly Radar (E05 Z-score)
  const [zThresholdInput, setZThresholdInput] = useState("2.0");

  const anomalyAnalysis = useMemo(() => {
    const valid = expenses.filter((e) => typeof e.amount === "number" && Number.isFinite(e.amount) && e.amount > 0);
    if (valid.length < 3) {
      return { error: null, insufficient: true, mean: 0, stdDev: 0, flagged: [] as Array<{ item: ExpenseIntelligenceItem; zScore: number; direction: "HIGH" | "LOW" }> };
    }
    const threshold = Number(zThresholdInput);
    if (!Number.isFinite(threshold) || threshold <= 0) {
      return { error: "Z-score threshold must be a positive number.", insufficient: false, mean: 0, stdDev: 0, flagged: [] };
    }
    const result = detectZScoreAnomalies(
      valid.map((e) => e.amount),
      threshold,
    );
    return {
      error: null,
      insufficient: false,
      mean: result.mean,
      stdDev: result.stdDev,
      flagged: result.anomalies.map((a) => ({
        item: valid[a.index],
        zScore: a.zScore,
        direction: a.direction,
      })),
    };
  }, [expenses, zThresholdInput]);

  // 2. Seeded Monte Carlo Cashflow Runway Simulator (E06a)
  const derivedMonthlyBurn = useMemo(() => {
    const sum = expenses.reduce((acc, e) => (Number.isFinite(e.amount) && e.amount > 0 ? acc + e.amount : acc), 0);
    return sum > 0 ? Math.round(sum) : 12000;
  }, [expenses]);

  const [startingCashInput, setStartingCashInput] = useState("45000");
  const [monthlyRevInput, setMonthlyRevInput] = useState("18000");
  const [monthlyExpInput, setMonthlyExpInput] = useState<string>("");
  const [horizonMonthsInput, setHorizonMonthsInput] = useState("6");

  const effectiveMonthlyExp = monthlyExpInput.trim() === "" ? String(derivedMonthlyBurn) : monthlyExpInput;

  const runwaySim = useMemo(() => {
    const startingCash = Number(startingCashInput);
    const monthlyRevenueMean = Number(monthlyRevInput);
    const monthlyExpenseMean = Number(effectiveMonthlyExp);
    const horizonMonths = Number(horizonMonthsInput);

    if (!Number.isFinite(startingCash)) return { error: "Starting cash must be a finite number.", result: null };
    if (!Number.isFinite(monthlyRevenueMean) || monthlyRevenueMean < 0) {
      return { error: "Monthly revenue must be 0 or greater.", result: null };
    }
    if (!Number.isFinite(monthlyExpenseMean) || monthlyExpenseMean < 0) {
      return { error: "Monthly expenses must be 0 or greater.", result: null };
    }
    if (!Number.isInteger(horizonMonths) || horizonMonths < 1 || horizonMonths > 36) {
      return { error: "Forecast horizon must be an integer between 1 and 36 months.", result: null };
    }

    try {
      const result = simulateCashflowRunway({
        startingCash,
        monthlyRevenueMean,
        monthlyRevenueVolatility: 0.2,
        monthlyExpenseMean,
        monthlyExpenseVolatility: 0.1,
        horizonMonths,
        iterations: 1000,
        seed: 20261213,
      });
      return { error: null, result };
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Simulation failed.", result: null };
    }
  }, [startingCashInput, monthlyRevInput, effectiveMonthlyExp, horizonMonthsInput]);

  // 3. Deterministic Receipt & Bank Transfer Slip Parser
  const [parserMode, setParserMode] = useState<"receipt" | "bank_slip">("receipt");
  const [rawDocText, setRawDocText] = useState("");

  const parsedReceipt = useMemo(
    () => (parserMode === "receipt" && rawDocText.trim() ? parseReceiptDocument(rawDocText) : null),
    [parserMode, rawDocText],
  );
  const parsedBankSlip = useMemo(
    () => (parserMode === "bank_slip" && rawDocText.trim() ? parseOcrBankTransferSlip(rawDocText) : null),
    [parserMode, rawDocText],
  );

  const currency = expenses[0]?.currency || defaultCurrency;

  return (
    <section
      aria-label="Deterministic finance intelligence tools"
      className="rounded-xl border border-border bg-card shadow-sm"
    >
      <button
        type="button"
        data-testid="expense-intelligence-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 p-4 text-left hover:bg-muted/40 transition-colors min-h-[44px]"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-foreground">Finance Intelligence Lab</span>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3 w-3" />
              0 LLM calls
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Z-score anomaly radar, Monte Carlo runway, &amp; instant receipt/slip parser.
          </p>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-3">
          <div role="tablist" aria-label="Finance intelligence tabs" className="grid grid-cols-3 gap-1 rounded-lg bg-muted/40 p-1 border border-border">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "anomalies"}
              onClick={() => setTab("anomalies")}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium min-h-[32px] ${
                tab === "anomalies" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              <Activity className="h-3 w-3" />
              Anomalies
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "runway"}
              onClick={() => setTab("runway")}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium min-h-[32px] ${
                tab === "runway" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              <TrendingUp className="h-3 w-3" />
              Runway
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "parser"}
              onClick={() => setTab("parser")}
              className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium min-h-[32px] ${
                tab === "parser" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
              }`}
            >
              <FileSearch className="h-3 w-3" />
              OCR Parse
            </button>
          </div>

          {tab === "anomalies" && (
            <div className="space-y-2.5" data-testid="expense-anomaly-panel">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                  <span>Z-threshold</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    aria-label="Z-score anomaly threshold"
                    value={zThresholdInput}
                    onChange={(e) => setZThresholdInput(e.target.value)}
                    className="w-16 rounded border border-border bg-background px-1.5 py-0.5 text-xs text-foreground"
                  />
                </label>
                {!anomalyAnalysis.insufficient && !anomalyAnalysis.error && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    Avg {formatMoney(anomalyAnalysis.mean, currency)}
                  </span>
                )}
              </div>

              {anomalyAnalysis.error ? (
                <p role="alert" data-testid="anomaly-error" className="text-xs text-amber-700 dark:text-amber-300">
                  {anomalyAnalysis.error}
                </p>
              ) : anomalyAnalysis.insufficient ? (
                <p className="text-xs text-muted-foreground">
                  Record at least 3 positive expenses to activate Z-score outlier detection.
                </p>
              ) : anomalyAnalysis.flagged.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  No statistical spend outliers detected at |z| ≥ {zThresholdInput}.
                </p>
              ) : (
                <ul className="space-y-1.5" data-testid="anomaly-list">
                  {anomalyAnalysis.flagged.map(({ item, zScore, direction }) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-xs space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-medium">
                        <span className="truncate">{item.vendor || item.description || "Expense"}</span>
                        <span className="tabular-nums">{formatMoney(item.amount, item.currency || currency)}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {direction} outlier · z = {zScore} {item.category?.name ? `· ${item.category.name}` : ""}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {tab === "runway" && (
            <div className="space-y-2.5" data-testid="expense-runway-panel">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-0.5 text-[11px]">
                  <span className="text-muted-foreground">Starting cash ({currency})</span>
                  <input
                    type="number"
                    aria-label="Starting cash balance"
                    value={startingCashInput}
                    onChange={(e) => setStartingCashInput(e.target.value)}
                    className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                  />
                </label>
                <label className="space-y-0.5 text-[11px]">
                  <span className="text-muted-foreground">Est. monthly inflow</span>
                  <input
                    type="number"
                    min={0}
                    aria-label="Expected monthly revenue"
                    value={monthlyRevInput}
                    onChange={(e) => setMonthlyRevInput(e.target.value)}
                    className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                  />
                </label>
                <label className="space-y-0.5 text-[11px]">
                  <span className="text-muted-foreground">Monthly burn</span>
                  <input
                    type="number"
                    min={0}
                    aria-label="Monthly operating expenses"
                    value={effectiveMonthlyExp}
                    onChange={(e) => setMonthlyExpInput(e.target.value)}
                    className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                  />
                </label>
                <label className="space-y-0.5 text-[11px]">
                  <span className="text-muted-foreground">Horizon (months)</span>
                  <input
                    type="number"
                    min={1}
                    max={36}
                    aria-label="Runway horizon months"
                    value={horizonMonthsInput}
                    onChange={(e) => setHorizonMonthsInput(e.target.value)}
                    className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                  />
                </label>
              </div>

              {runwaySim.error ? (
                <p role="alert" data-testid="runway-error" className="text-xs text-amber-700 dark:text-amber-300">
                  {runwaySim.error}
                </p>
              ) : (
                runwaySim.result && (
                  <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-2.5 text-xs" data-testid="runway-output">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Median ending cash (P50)</span>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(runwaySim.result.endingCash.p50, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Downside (P10) / Upside (P90)</span>
                      <span className="tabular-nums">
                        {formatMoney(runwaySim.result.endingCash.p10, currency)} / {formatMoney(runwaySim.result.endingCash.p90, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Cash crunch risk</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          runwaySim.result.cashCrunchProbability > 0.2
                            ? "text-rose-600"
                            : "text-emerald-600"
                        }`}
                      >
                        {Math.round(runwaySim.result.cashCrunchProbability * 100)}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Recommended safety buffer</span>
                      <span className="tabular-nums">
                        {formatMoney(runwaySim.result.recommendedSafetyBuffer, currency)}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Seeded Monte Carlo ({runwaySim.result.iterations.toLocaleString()} runs, seed {runwaySim.result.seed}) · advisory only.
                    </p>
                  </div>
                )
              )}
            </div>
          )}

          {tab === "parser" && (
            <div className="space-y-2.5" data-testid="expense-ocr-parser-panel">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setParserMode("receipt")}
                  className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    parserMode === "receipt"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  Receipt Text
                </button>
                <button
                  type="button"
                  onClick={() => setParserMode("bank_slip")}
                  className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    parserMode === "bank_slip"
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  Bank Transfer Slip
                </button>
              </div>

              <textarea
                rows={4}
                aria-label="Paste receipt or bank transfer text"
                value={rawDocText}
                onChange={(e) => setRawDocText(e.target.value)}
                placeholder={
                  parserMode === "receipt"
                    ? "RECEIPT #RCP-2026-11\nDate: 2026-12-22\nVAT: TTD 12.50\nGRAND TOTAL: TTD 112.50"
                    : "Transfer Confirmed\nRef: FCB-994821\nDate: 2026-12-22\nAmount Paid: TTD 450.00"
                }
                className="w-full rounded-md border border-border bg-background p-2 text-xs font-mono"
              />

              {parsedReceipt && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-xs space-y-1" data-testid="parsed-doc-output">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total</span>
                    <span className="font-semibold tabular-nums">
                      {parsedReceipt.totalCents !== null
                        ? formatMoney(parsedReceipt.totalCents / 100, parsedReceipt.currency || currency)
                        : "Not detected"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Tax / VAT</span>
                    <span className="tabular-nums">
                      {parsedReceipt.taxCents !== null
                        ? formatMoney(parsedReceipt.taxCents / 100, parsedReceipt.currency || currency)
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Receipt # / Date</span>
                    <span>
                      {parsedReceipt.receiptNumber ?? "—"} · {parsedReceipt.dateIso ?? "—"}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Confidence: {Math.round(parsedReceipt.confidence * 100)}%
                    {parsedReceipt.needsEscalation ? " · Manual review required" : " · Deterministic match"}
                  </div>
                </div>
              )}

              {parsedBankSlip && (
                <div className="rounded-lg border border-border bg-muted/20 p-2.5 text-xs space-y-1" data-testid="parsed-doc-output">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Amount</span>
                    <span className="font-semibold tabular-nums">
                      {parsedBankSlip.amountCents !== null
                        ? formatMoney(parsedBankSlip.amountCents / 100, parsedBankSlip.currency || currency)
                        : "Not detected"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Reference / Date</span>
                    <span>
                      {parsedBankSlip.referenceNumber ?? "—"} · {parsedBankSlip.dateIso ?? "—"}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Confidence: {Math.round(parsedBankSlip.confidence * 100)}%
                    {parsedBankSlip.needsEscalation ? " · Manual review required" : " · Deterministic match"}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
