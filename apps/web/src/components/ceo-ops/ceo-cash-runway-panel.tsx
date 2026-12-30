"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, ArrowRight, ShieldCheck, TrendingUp } from "lucide-react";
import { fetchInvoices } from "@/lib/client/crm-contacts";
import { fetchExpenseSummary } from "@/lib/client/expenses-ai-chat";
import { runSeeded90DayRunwaySimulation } from "@/lib/ceo-ops/phone-books-and-savings-engine";

interface CeoCashRunwayPanelProps {
  businessId: string | null;
}

function fmtUsd(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(cents) / 100;
  return `${neg ? "-" : ""}$${Math.round(abs).toLocaleString("en-US")}`;
}

export function CeoCashRunwayPanel({ businessId }: CeoCashRunwayPanelProps) {
  const [openingCashUsd, setOpeningCashUsd] = useState(12500);
  const [monthlyRevenueUsd, setMonthlyRevenueUsd] = useState(6400);
  const [monthlyExpensesUsd, setMonthlyExpensesUsd] = useState(4100);
  const [unpaidReceivablesUsd, setUnpaidReceivablesUsd] = useState(2200);
  const [volatilityPct, setVolatilityPct] = useState(22);
  const [hydratedLive, setHydratedLive] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      fetchInvoices(businessId).catch(() => ({ data: null })),
      fetchExpenseSummary(businessId, "30d").catch(() => ({ data: null })),
    ]).then(([invRes, expRes]) => {
      if (cancelled) return;
      const invoices = Array.isArray(invRes.data) ? invRes.data : [];
      const paidTotal = invoices
        .filter((i) => (i.status ?? "").toUpperCase() === "PAID")
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const unpaidTotal = invoices
        .filter((i) => !["PAID", "VOID", "CANCELLED"].includes((i.status ?? "").toUpperCase()))
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const exp30 = Number(expRes.data?.total ?? 0);

      if (paidTotal > 0) setMonthlyRevenueUsd(Math.round(paidTotal));
      if (exp30 > 0) setMonthlyExpensesUsd(Math.round(exp30));
      if (unpaidTotal > 0) setUnpaidReceivablesUsd(Math.round(unpaidTotal));
      setHydratedLive(true);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const sim = useMemo(
    () =>
      runSeeded90DayRunwaySimulation({
        openingCashUsd,
        monthlyRevenueUsd,
        monthlyExpensesUsd,
        unpaidReceivablesUsd,
        revenueVolatility: volatilityPct / 100,
        seed: 20261228,
        trials: 250,
      }),
    [openingCashUsd, monthlyRevenueUsd, monthlyExpensesUsd, unpaidReceivablesUsd, volatilityPct],
  );

  const quantiles = [
    { label: "P10 Stress", value: sim.p10Cents, color: "from-rose-500/80 to-orange-500/80" },
    { label: "P25 Guard", value: sim.p25Cents, color: "from-amber-500/80 to-orange-400/80" },
    { label: "P50 Median", value: sim.p50Cents, color: "from-teal-400 to-cyan-300" },
    { label: "P75 Strong", value: sim.p75Cents, color: "from-teal-500/90 to-emerald-400/90" },
    { label: "P90 Upside", value: sim.p90Cents, color: "from-emerald-400 to-teal-300" },
  ];

  const maxAbs = Math.max(100_000, ...quantiles.map((q) => Math.abs(q.value)));
  const crunchPct = Math.round(sim.cashCrunchProbability * 100);

  return (
    <div className="space-y-4">
      {/* Top Bottleneck Alert */}
      <section
        className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
          crunchPct >= 25
            ? "border-rose-400/35 bg-rose-500/10"
            : "border-teal-400/30 bg-teal-500/10"
        }`}
      >
        <div className="flex items-start gap-3">
          {crunchPct >= 25 ? (
            <AlertTriangle className="h-5 w-5 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-5 w-5 text-teal-300 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-white/70">
              CEO Bottleneck Detector · {hydratedLive ? "Hydrated from Live Postgres" : "Interactive Model"}
            </div>
            <p className="mt-0.5 text-sm font-semibold text-white">{sim.bottleneckHeadline}</p>
          </div>
        </div>
        <Link
          href={unpaidReceivablesUsd > 0 ? "/app/commerce/invoices" : "/app/ceo-ops?tab=savings"}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.1] border border-white/[0.14] px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/[0.18] shrink-0"
        >
          <span>{unpaidReceivablesUsd > 0 ? "Collect Unpaid Invoices" : "Trim SaaS Bills"}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </section>

      {/* 3 KPI Tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4">
          <div className="text-[11px] uppercase tracking-wider text-white/55">Runway Horizon</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-white tabular-nums">
            {sim.runwayDays >= 365 ? "365+ days" : `${sim.runwayDays} days`}
          </div>
          <div className="mt-1 text-[11px] text-teal-300">
            {sim.runwayDays >= 365 ? "Net-positive cash velocity" : "At current net daily burn"}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4">
          <div className="text-[11px] uppercase tracking-wider text-white/55">90-Day Median Cash (P50)</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-teal-300 tabular-nums">
            {fmtUsd(sim.p50Cents)}
          </div>
          <div className="mt-1 text-[11px] text-white/55">250 deterministic Mulberry32 trials</div>
        </div>
        <div className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4">
          <div className="text-[11px] uppercase tracking-wider text-white/55">90-Day Cash Crunch Risk</div>
          <div
            className={`mt-1 text-2xl sm:text-3xl font-bold tabular-nums ${
              crunchPct >= 25 ? "text-rose-300" : crunchPct > 0 ? "text-amber-300" : "text-emerald-300"
            }`}
          >
            {crunchPct}%
          </div>
          <div className="mt-1 text-[11px] text-white/55">Probability cash dips below $0</div>
        </div>
      </div>

      {/* Controls + Quantile Distribution */}
      <div className="grid gap-4 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-orange-300">
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Digital Twin Inputs (Live Stress-Test)</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-white/65">Cash on Hand ($)</span>
              <input
                type="number"
                min={0}
                value={openingCashUsd}
                onChange={(e) => setOpeningCashUsd(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-white/[0.12] bg-black/60 px-3 py-2 text-white tabular-nums focus:border-teal-400/55 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Unpaid Invoices ($)</span>
              <input
                type="number"
                min={0}
                value={unpaidReceivablesUsd}
                onChange={(e) => setUnpaidReceivablesUsd(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-white/[0.12] bg-black/60 px-3 py-2 text-white tabular-nums focus:border-teal-400/55 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Monthly Revenue ($)</span>
              <input
                type="number"
                min={0}
                value={monthlyRevenueUsd}
                onChange={(e) => setMonthlyRevenueUsd(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-white/[0.12] bg-black/60 px-3 py-2 text-white tabular-nums focus:border-teal-400/55 focus:outline-none"
              />
            </label>
            <label className="space-y-1">
              <span className="text-white/65">Monthly Expenses ($)</span>
              <input
                type="number"
                min={0}
                value={monthlyExpensesUsd}
                onChange={(e) => setMonthlyExpensesUsd(Number(e.target.value) || 0)}
                className="w-full rounded-xl border border-white/[0.12] bg-black/60 px-3 py-2 text-white tabular-nums focus:border-teal-400/55 focus:outline-none"
              />
            </label>
          </div>
          <label className="block space-y-1 pt-1 text-xs">
            <div className="flex justify-between text-white/65">
              <span>Revenue Volatility Stress</span>
              <span className="font-mono text-teal-300">±{volatilityPct}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={60}
              value={volatilityPct}
              onChange={(e) => setVolatilityPct(Number(e.target.value))}
              className="w-full accent-teal-400"
            />
          </label>
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-teal-300">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              90-Day Ending Cash Quantiles (Monotonic P10 → P90)
            </span>
            <span className="font-mono text-[10.5px] text-white/45">$0 LLM · Seeded</span>
          </div>
          <div className="space-y-2.5 pt-1">
            {quantiles.map((q) => {
              const widthPct = Math.max(8, Math.min(100, Math.round((Math.abs(q.value) / maxAbs) * 100)));
              return (
                <div key={q.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/75 font-medium">{q.label}</span>
                    <span className={`font-mono font-semibold tabular-nums ${q.value < 0 ? "text-rose-300" : "text-white"}`}>
                      {fmtUsd(q.value)}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${q.color} transition-all duration-300`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
