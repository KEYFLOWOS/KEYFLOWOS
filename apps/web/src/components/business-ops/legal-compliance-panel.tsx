"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, Landmark, Scale, ShieldCheck } from "lucide-react";
import { fetchInvoices } from "@/lib/client/crm-contacts";
import { fetchExpenseSummary } from "@/lib/client/expenses-ai-chat";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import { formatCurrency } from "@/lib/currency";
import {
  buildJurisdictionComplianceBlueprint,
  JURISDICTION_PROFILES,
  type EntityStructure,
  type JurisdictionCode,
} from "@/lib/business-ops/legal-inventory-inbox-engine";

interface LegalCompliancePanelProps {
  businessId: string | null;
}

const JURISDICTIONS: readonly JurisdictionCode[] = ["GLOBAL", "US", "GB", "CA", "TT", "JM", "BB"];
const CURRENCY_TO_JURISDICTION: Readonly<Record<string, JurisdictionCode>> = {
  TTD: "TT",
  JMD: "JM",
  BBD: "BB",
  USD: "US",
  GBP: "GB",
  CAD: "CA",
};
const STRUCTURES: readonly { id: EntityStructure; label: string }[] = [
  { id: "sole_proprietor", label: "Sole Proprietor" },
  { id: "llc_limited", label: "LLC / Limited Co." },
  { id: "partnership", label: "Partnership" },
  { id: "nonprofit", label: "Non-Profit" },
];

function fmtMoney(cents: number, currency: string): string {
  return formatCurrency(Math.round(cents / 100), currency);
}

export function LegalCompliancePanel({ businessId }: LegalCompliancePanelProps) {
  const [jurisdiction, setJurisdiction] = useState<JurisdictionCode>("GLOBAL");
  const manualJurisdictionRef = useRef(false);
  const [structure, setStructure] = useState<EntityStructure>("llc_limited");
  const [monthlyRevenue, setMonthlyRevenue] = useState(18000);
  const [monthlyExpenses, setMonthlyExpenses] = useState(7500);
  const [completedIds, setCompletedIds] = useState<string[]>(["name_search"]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      getBusinessById(businessId).catch(() => ({ data: null })),
      fetchInvoices(businessId).catch(() => ({ data: null })),
      fetchExpenseSummary(businessId, "30d").catch(() => ({ data: null })),
    ]).then(([bizRes, invRes, expRes]) => {
      if (cancelled) return;
      const bizCurrency = typeof bizRes.data?.currency === "string"
        ? bizRes.data.currency.trim().toUpperCase()
        : "";
      const inferred = CURRENCY_TO_JURISDICTION[bizCurrency];
      if (inferred && !manualJurisdictionRef.current) {
        setJurisdiction(inferred);
      }
      const invoices = Array.isArray(invRes.data) ? invRes.data : [];
      const paid = invoices
        .filter((i) => (i.status ?? "").toUpperCase() === "PAID")
        .reduce((s, i) => s + Number(i.total ?? 0), 0);
      const exp = Number(expRes.data?.total ?? 0);
      if (paid > 0) setMonthlyRevenue(Math.round(paid));
      if (exp > 0) setMonthlyExpenses(Math.round(exp));
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);
  const blueprint = useMemo(
    () =>
      buildJurisdictionComplianceBlueprint({
        jurisdiction,
        structure,
        monthlyRevenueCents: monthlyRevenue * 100,
        monthlyExpensesCents: monthlyExpenses * 100,
        completedItemIds: completedSet,
      }),
    [jurisdiction, structure, monthlyRevenue, monthlyExpenses, completedSet],
  );

  const toggleItem = (id: string) => {
    setCompletedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      {/* Jurisdiction & Tax Reserve Hero */}
      <section className="rounded-2xl border border-teal-400/25 bg-gradient-to-br from-[#0b151e] via-[#090d16] to-[#130e09] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-teal-300">
              <Scale className="h-3.5 w-3.5" aria-hidden="true" />
              Legal, Registration &amp; Tax Reserve Engine · Exact Basis Points
            </span>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-white">
              {blueprint.profile.label} — {blueprint.readinessPct}% Compliance Ready
            </h2>
            <p className="mt-0.5 text-xs text-white/60">
              Registry: {blueprint.profile.registryAuthority} · Tax: {blueprint.profile.taxAuthority}
            </p>
          </div>
          <Link
            href="/app/legal"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs font-semibold text-white hover:bg-white/[0.1] shrink-0"
          >
            <Landmark className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
            <span>Open Legal Vault</span>
          </Link>
        </div>

        {/* Jurisdiction & Structure Pickers */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="space-y-1">
            <span className="text-white/60">Jurisdiction</span>
            <select
              value={jurisdiction}
              onChange={(e) => {
                manualJurisdictionRef.current = true;
                setJurisdiction(e.target.value as JurisdictionCode);
              }}
              className="w-full rounded-xl border border-white/[0.12] bg-black/70 px-3 py-2 text-white focus:outline-none"
            >
              {JURISDICTIONS.map((code) => (
                <option key={code} value={code}>
                  {JURISDICTION_PROFILES[code].label} ({JURISDICTION_PROFILES[code].currency})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-white/60">Entity Structure</span>
            <select
              value={structure}
              onChange={(e) => setStructure(e.target.value as EntityStructure)}
              className="w-full rounded-xl border border-white/[0.12] bg-black/70 px-3 py-2 text-white focus:outline-none"
            >
              {STRUCTURES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-white/60">Monthly Revenue ({blueprint.profile.currency})</span>
            <input
              type="number"
              min={0}
              value={monthlyRevenue}
              onChange={(e) => setMonthlyRevenue(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-white/[0.12] bg-black/60 px-3 py-2 text-white tabular-nums focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-white/60">Monthly Expenses ({blueprint.profile.currency})</span>
            <input
              type="number"
              min={0}
              value={monthlyExpenses}
              onChange={(e) => setMonthlyExpenses(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-white/[0.12] bg-black/60 px-3 py-2 text-white tabular-nums focus:outline-none"
            />
          </label>
        </div>

        {/* 3 Exact Tax Reserve KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">Monthly Income Tax Reserve</div>
            <div className="mt-1 text-xl font-bold text-orange-300 tabular-nums">
              {fmtMoney(blueprint.monthlyTaxReserveCents, blueprint.profile.currency)}
            </div>
            <div className="text-[10.5px] text-white/50">
              {(blueprint.profile.estimatedIncomeTaxReserveBps / 100).toFixed(1)}% of net profit
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">{blueprint.profile.indirectTaxLabel} Threshold</div>
            <div className="mt-1 text-xl font-bold text-teal-300 tabular-nums">
              {blueprint.indirectTaxThresholdProgressPct}%
            </div>
            <div className="text-[10.5px] text-white/50">
              {blueprint.indirectTaxRequired ? "Registration required now" : "Below statutory threshold"}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">Est. Monthly {blueprint.profile.indirectTaxLabel}</div>
            <div className="mt-1 text-xl font-bold text-white tabular-nums">
              {fmtMoney(blueprint.monthlyIndirectTaxCents, blueprint.profile.currency)}
            </div>
            <div className="text-[10.5px] text-white/50">Set aside automatically in tax bucket</div>
          </div>
        </div>
      </section>

      {/* 6-Step Registration & Compliance Checklist */}
      <div className="grid gap-3 sm:grid-cols-2">
        {blueprint.items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => toggleItem(item.id)}
            aria-pressed={item.completed}
            className={`text-left rounded-2xl border p-4 transition-all space-y-2 ${
              item.completed
                ? "border-teal-400/35 bg-[#081317]/90"
                : "border-white/[0.09] bg-[#090d16]/90 hover:border-white/[0.18]"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    item.completed
                      ? "border-teal-400 bg-teal-400 text-[#061311]"
                      : "border-white/25 bg-black/50 text-transparent"
                  }`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <div className="text-[10px] font-mono text-orange-300">
                    STEP {item.step} · {item.requiredFor}
                  </div>
                  <div className="text-sm font-semibold text-white">{item.title}</div>
                </div>
              </div>
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${item.completed ? "text-teal-300" : "text-white/25"}`}
                aria-hidden="true"
              />
            </div>
            <p className="text-xs text-white/60">{item.detail}</p>
            <div className="text-[10.5px] font-mono text-white/45 truncate">{item.authority}</div>
          </button>
        ))}
      </div>
    </div>
  );
}
