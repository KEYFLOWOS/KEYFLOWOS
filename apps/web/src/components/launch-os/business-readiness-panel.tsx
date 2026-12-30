"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Rocket, Sparkles } from "lucide-react";
import { fetchBookings, fetchContacts, fetchInvoices, fetchProducts } from "@/lib/client/crm-contacts";
import { fetchExpenses } from "@/lib/client/expenses-ai-chat";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import {
  computeBusinessReadinessScoreboard,
  type ReadinessWorkspaceSignals,
} from "@/lib/launch-os/business-readiness-and-retention-engine";

interface BusinessReadinessPanelProps {
  businessId: string | null;
}

const INITIAL_SIGNALS: ReadinessWorkspaceSignals = {
  businessName: "",
  hasLogoOrBrandColors: false,
  connectedSocialOrGoogleCount: 0,
  hasWebsiteOrStorefront: false,
  productOrServiceCount: 0,
  contactCount: 0,
  invoiceCount: 0,
  paidInvoiceCount: 0,
  expenseCount: 0,
  bookingCount: 0,
};

export function BusinessReadinessPanel({ businessId }: BusinessReadinessPanelProps) {
  const [signals, setSignals] = useState<ReadinessWorkspaceSignals>(INITIAL_SIGNALS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      getBusinessById(businessId).catch(() => ({ data: null })),
      fetchProducts(businessId).catch(() => ({ data: null })),
      fetchContacts(businessId).catch(() => ({ data: null })),
      fetchInvoices(businessId).catch(() => ({ data: null })),
      fetchExpenses(businessId, { limit: 20 }).catch(() => ({ data: null })),
      fetchBookings(businessId).catch(() => ({ data: null })),
    ]).then(([bizRes, prodRes, ctRes, invRes, expRes, bkRes]) => {
      if (cancelled) return;
      const biz = bizRes.data as Record<string, unknown> | null;
      const meta = (biz?.metaData as Record<string, unknown> | null) ?? {};
      const brandSetup = (meta.brandSetup as Record<string, unknown> | null) ?? {};
      const channels = (brandSetup.channels as Record<string, unknown> | null) ?? {};
      const connectedCount = Object.values(channels).filter((v) => {
        if (typeof v === "string") return v.trim().length > 0;
        if (v && typeof v === "object") return Boolean((v as { connected?: boolean; handle?: string }).connected || (v as { handle?: string }).handle);
        return false;
      }).length;

      const invoices = Array.isArray(invRes.data) ? invRes.data : [];
      const paidCount = invoices.filter((i) => (i.status ?? "").toUpperCase() === "PAID").length;
      const contacts = ctRes.data?.contacts ?? [];
      const contactTotal =
        ctRes.data && "total" in ctRes.data && typeof (ctRes.data as { total?: unknown }).total === "number"
          ? (ctRes.data as { total: number }).total
          : contacts.length;

      setSignals({
        businessName: typeof biz?.name === "string" ? biz.name : "",
        hasLogoOrBrandColors: Boolean(biz?.logoUrl || biz?.primaryColor || brandSetup.logoSvg || brandSetup.palette),
        connectedSocialOrGoogleCount: connectedCount,
        hasWebsiteOrStorefront: Boolean(biz?.slug || biz?.website || brandSetup.websiteUrl),
        productOrServiceCount: Array.isArray(prodRes.data) ? prodRes.data.length : 0,
        contactCount: contactTotal,
        invoiceCount: invoices.length,
        paidInvoiceCount: paidCount,
        expenseCount: expRes.data?.data?.length ?? 0,
        bookingCount: Array.isArray(bkRes.data) ? bkRes.data.length : 0,
      });
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const board = useMemo(() => computeBusinessReadinessScoreboard(signals), [signals]);
  const ringCircumference = 2 * Math.PI * 36;
  const ringOffset = ringCircumference - (board.scorePct / 100) * ringCircumference;

  return (
    <div className="space-y-4">
      {/* Hero Readiness Ring + Next Best Phone Tap */}
      <section className="rounded-2xl border border-orange-400/25 bg-gradient-to-br from-[#130e09] via-[#090d16] to-[#081519] p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0">
              <svg viewBox="0 0 88 88" className="h-20 w-20 -rotate-90" aria-hidden="true">
                <circle cx="44" cy="44" r="36" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="7" />
                <circle
                  cx="44"
                  cy="44"
                  r="36"
                  fill="none"
                  stroke="#14b8a6"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-bold text-white tabular-nums">{board.scorePct}%</span>
                <span className="text-[9px] font-mono text-teal-300 uppercase">Ready</span>
              </div>
            </div>
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[10.5px] font-mono uppercase tracking-wider text-orange-300">
                <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {board.stageLabel} · {hydrated ? "Live Postgres Score" : "Checking Workspace"}
                </span>
              </div>
              <h2 className="mt-0.5 text-base sm:text-lg font-bold text-white">
                {board.completedCount} of {board.totalCount} Sovereign Business Pillars Live
              </h2>
              <p className="mt-0.5 text-xs text-white/60">
                Every check reads your real workspace data — zero fake progress bars.
              </p>
            </div>
          </div>

          {board.nextBestAction ? (
            <div className="sm:ml-auto rounded-xl border border-teal-400/35 bg-teal-500/12 p-3 sm:max-w-xs w-full space-y-2">
              <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-teal-200">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Your Next Single Tap (Step {board.nextBestAction.stepNumber})</span>
              </div>
              <div className="text-xs font-semibold text-white">{board.nextBestAction.title}</div>
              <Link
                href={board.nextBestAction.href}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-orange-500 to-amber-500 px-3 py-2 text-xs font-semibold text-[#14110f] hover:brightness-110"
              >
                <span>{board.nextBestAction.ctaLabel}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <div className="sm:ml-auto rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-3 text-xs font-semibold text-emerald-200">
              100% Full Business Stack Live — Ready to Scale!
            </div>
          )}
        </div>
      </section>

      {/* 7-Stage End-to-End Business Checklist */}
      <div className="grid gap-3 sm:grid-cols-2">
        {board.milestones.map((m) => (
          <div
            key={m.id}
            className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
              m.completed
                ? "border-teal-400/30 bg-[#081317]/90"
                : "border-white/[0.09] bg-[#090d16]/90"
            }`}
          >
            <div className="flex items-start gap-3">
              {m.completed ? (
                <CheckCircle2 className="h-5 w-5 text-teal-300 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <Circle className="h-5 w-5 text-white/30 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-orange-300">STEP {m.stepNumber}</span>
                  <span className="font-mono text-[10px] text-white/40">+{m.weight}%</span>
                </div>
                <h3 className="text-sm font-semibold text-white">{m.title}</h3>
                <p className="text-xs text-white/60">{m.description}</p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-[11px]">
              <span className={m.completed ? "text-teal-200 truncate" : "text-white/50 truncate"}>
                {m.evidence}
              </span>
              <Link
                href={m.href}
                className="inline-flex items-center gap-1 font-semibold text-orange-300 hover:text-orange-200 shrink-0"
              >
                <span>{m.ctaLabel}</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
