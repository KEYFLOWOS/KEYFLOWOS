"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Scissors, ShieldCheck } from "lucide-react";
import { fetchBookings, fetchContacts, fetchInvoices } from "@/lib/client/crm-contacts";
import {
  computeSaasSavings,
  REPLACEABLE_SAAS_CATALOG,
  type WorkspaceReadinessSignals,
} from "@/lib/ceo-ops/phone-books-and-savings-engine";

interface SaasBillEliminatorPanelProps {
  businessId: string | null;
}

const DEFAULT_SELECTED = ["shopify", "qbo", "hubspot", "calendly", "mailchimp", "canva", "dext"];

function formatUsd(cents: number): string {
  return `$${Math.round(cents / 100).toLocaleString("en-US")}`;
}

export function SaasBillEliminatorPanel({ businessId }: SaasBillEliminatorPanelProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(DEFAULT_SELECTED);
  const [signals, setSignals] = useState<WorkspaceReadinessSignals>({
    hasContacts: false,
    hasInvoicesOrExpenses: false,
    hasStoreOrBrand: true,
    hasBookings: false,
  });

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      fetchContacts(businessId).catch(() => ({ data: null })),
      fetchInvoices(businessId).catch(() => ({ data: null })),
      fetchBookings(businessId).catch(() => ({ data: null })),
    ]).then(([ct, inv, bk]) => {
      if (cancelled) return;
      const contactCount = ct.data?.contacts?.length ?? 0;
      const invoiceCount = Array.isArray(inv.data) ? inv.data.length : 0;
      const bookingCount = Array.isArray(bk.data) ? bk.data.length : 0;
      setSignals({
        hasContacts: contactCount > 0,
        hasInvoicesOrExpenses: invoiceCount > 0,
        hasStoreOrBrand: true,
        hasBookings: bookingCount > 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const summary = useMemo(() => computeSaasSavings(selectedSet, signals), [selectedSet, signals]);

  const toggleTool = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      {/* Hero Savings Meter */}
      <section className="rounded-2xl border border-teal-400/25 bg-gradient-to-br from-[#0b1520] via-[#090d16] to-[#130d09] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-teal-300">
              <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
              Progressive SaaS Eliminator · 14 SMB Apps
            </span>
            <h2 className="text-lg sm:text-xl font-bold text-white">
              Replace Old Monthly Subscriptions With Native KEYFLOWOS
            </h2>
            <p className="text-xs sm:text-sm text-white/65">
              Tap every app you currently pay for. KEYFLOWOS checks your live workspace readiness before you cancel a single tool.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2.5 shrink-0">
            <div className="rounded-xl border border-orange-400/35 bg-black/50 px-3.5 py-2.5 text-right">
              <div className="text-[10px] uppercase tracking-wider text-white/55">Monthly Saved</div>
              <div className="text-xl sm:text-2xl font-bold text-orange-300 tabular-nums">
                {formatUsd(summary.monthlySavingsCents)}
              </div>
            </div>
            <div className="rounded-xl border border-teal-400/35 bg-black/50 px-3.5 py-2.5 text-right">
              <div className="text-[10px] uppercase tracking-wider text-white/55">Yearly Saved</div>
              <div className="text-xl sm:text-2xl font-bold text-teal-300 tabular-nums">
                {formatUsd(summary.annualSavingsCents)}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-white/80">
            <ShieldCheck className="h-4 w-4 text-teal-300" aria-hidden="true" />
            <strong>{summary.readyToCancelCount}</strong> of <strong>{summary.selectedCount}</strong> selected tools have live native parity ready today.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds(REPLACEABLE_SAAS_CATALOG.map((t) => t.id))}
              className="text-[11px] text-teal-300 hover:text-teal-200"
            >
              Select all 14
            </button>
            <span className="text-white/25">·</span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-[11px] text-white/55 hover:text-white"
            >
              Clear
            </button>
          </div>
        </div>
      </section>

      {/* 14-App Interactive Checklist Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {REPLACEABLE_SAAS_CATALOG.map((tool) => {
          const isChecked = selectedSet.has(tool.id);
          const item = summary.items.find((i) => i.id === tool.id);
          const ready = item?.readyToCancel ?? false;
          return (
            <div
              key={tool.id}
              className={`rounded-2xl border p-3.5 transition-all flex flex-col justify-between gap-3 ${
                isChecked
                  ? "border-orange-400/40 bg-[#0d111b]/95 shadow-[0_12px_32px_-16px_rgba(249,115,22,0.4)]"
                  : "border-white/[0.08] bg-[#080b12]/80 opacity-80 hover:opacity-100"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toggleTool(tool.id)}
                  aria-pressed={isChecked}
                  className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      isChecked
                        ? "border-orange-400 bg-orange-500 text-[#14110f]"
                        : "border-white/25 bg-black/50 text-transparent"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">{tool.name}</div>
                    <div className="text-[11px] text-white/50">{tool.category}</div>
                  </div>
                </button>
                <span className="shrink-0 font-mono text-xs font-semibold text-orange-300 tabular-nums">
                  ${tool.monthlyUsd}/mo
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    isChecked && ready
                      ? "bg-teal-500/18 text-teal-200 border border-teal-400/35"
                      : "bg-white/[0.06] text-white/65 border border-white/[0.08]"
                  }`}
                >
                  {isChecked ? (ready ? "Ready to Cancel ✓" : "Activate Native First") : tool.nativeModule}
                </span>
                <Link
                  href={tool.nativeHref}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-300 hover:text-white shrink-0"
                >
                  <span>Open</span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
