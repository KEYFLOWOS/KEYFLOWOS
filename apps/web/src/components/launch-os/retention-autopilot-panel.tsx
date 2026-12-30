"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, HeartHandshake, Loader2, MessageCircle, ShieldCheck, Users } from "lucide-react";
import { addContactNote, fetchContacts, fetchInvoices } from "@/lib/client/crm-contacts";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import {
  scoreCustomerRfmCohorts,
  type RfmCohortId,
  type RfmCustomerInput,
} from "@/lib/launch-os/business-readiness-and-retention-engine";

interface RetentionAutopilotPanelProps {
  businessId: string | null;
}

const COHORT_TABS: readonly { id: "all" | RfmCohortId; label: string }[] = [
  { id: "all", label: "All Customers" },
  { id: "at_risk_winback", label: "Win-Back" },
  { id: "first_time_buyers", label: "First-Time" },
  { id: "champions", label: "Champions" },
  { id: "loyal_repeat", label: "Loyal" },
  { id: "warm_prospects", label: "Prospects" },
];

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function RetentionAutopilotPanel({ businessId }: RetentionAutopilotPanelProps) {
  const [rawCustomers, setRawCustomers] = useState<RfmCustomerInput[]>([]);
  const [businessName, setBusinessName] = useState("our team");
  const [cohortFilter, setCohortFilter] = useState<"all" | RfmCohortId>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draftOverrides, setDraftOverrides] = useState<Record<string, string>>({});
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [loggedFeedback, setLoggedFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      getBusinessById(businessId).catch(() => ({ data: null })),
      fetchContacts(businessId).catch(() => ({ data: null })),
      fetchInvoices(businessId).catch(() => ({ data: null })),
    ]).then(([bizRes, ctRes, invRes]) => {
      if (cancelled) return;
      const biz = bizRes.data as { name?: string } | null;
      if (biz?.name) setBusinessName(biz.name);

      const contacts = ctRes.data?.contacts ?? [];
      const invoices = Array.isArray(invRes.data) ? invRes.data : [];
      const nowMs = Date.now();

      const inputs: RfmCustomerInput[] = contacts.map((c) => {
        const clientInvoices = invoices.filter((i) => i.contactId === c.id);
        const paidInvoices = clientInvoices.filter((i) => (i.status ?? "").toUpperCase() === "PAID");
        const spendCents = paidInvoices.reduce((s, i) => s + Math.round(Number(i.total ?? 0) * 100), 0);
        const latestIso =
          clientInvoices[0]?.paidAt ??
          clientInvoices[0]?.issueDate ??
          c.updatedAt ??
          c.createdAt ??
          new Date(nowMs).toISOString();
        const latestMs = Date.parse(latestIso);
        const daysSince = Number.isFinite(latestMs)
          ? Math.max(0, Math.floor((nowMs - latestMs) / 86_400_000))
          : 14;
        const fullName =
          `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || c.displayName || c.email || "Customer";
        return {
          id: c.id,
          name: fullName,
          phone: c.phone,
          email: c.email,
          orderCount: paidInvoices.length,
          lifetimeSpendCents: spendCents,
          daysSinceLastActivity: daysSince,
        };
      });

      setRawCustomers(inputs);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const summary = useMemo(
    () => scoreCustomerRfmCohorts(rawCustomers, businessName),
    [rawCustomers, businessName],
  );

  const visibleCustomers = useMemo(
    () =>
      cohortFilter === "all"
        ? summary.customers
        : summary.customers.filter((c) => c.cohort === cohortFilter),
    [summary.customers, cohortFilter],
  );

  const activeCustomer = useMemo(
    () => visibleCustomers.find((c) => c.id === selectedId) ?? visibleCustomers[0] ?? null,
    [visibleCustomers, selectedId],
  );

  const activeMessage = activeCustomer
    ? (draftOverrides[activeCustomer.id] ?? activeCustomer.draftMessage)
    : "";

  const handleApproveLogAndOpenWhatsApp = async () => {
    if (!activeCustomer || !businessId) return;
    setLoggingId(activeCustomer.id);
    setLoggedFeedback(null);
    try {
      await addContactNote(
        activeCustomer.id,
        `[Retention Autopilot · ${activeCustomer.cohortLabel}] Approved outreach: ${activeMessage}`,
        businessId,
        "retention-autopilot",
      ).catch(() => null);

      const waUrl = buildWhatsAppLink({
        to: activeCustomer.phone || undefined,
        text: activeMessage,
        country: ownBusinessCountry(),
      });
      setLoggedFeedback(`Logged outreach to ${activeCustomer.name}'s Postgres CRM timeline & opened WhatsApp.`);
      if (typeof window !== "undefined") {
        window.open(waUrl, "_blank", "noopener,noreferrer");
      }
    } finally {
      setLoggingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top KPI Summary + D-384 Approval Guard */}
      <section className="rounded-2xl border border-teal-400/25 bg-[#090d16]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-teal-300">
            <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
            Deterministic RFM Retention &amp; Win-Back · $0 LLM
          </span>
          <h2 className="mt-1 text-base sm:text-lg font-bold text-white">
            Turn First-Time Buyers Into Repeat VIPs &amp; Referrals
          </h2>
          <p className="mt-0.5 text-xs text-white/60">
            Zero unapproved sends (D-384): every WhatsApp message stays in draft until you approve and tap send.
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="rounded-xl border border-white/[0.08] bg-black/45 px-3 py-2 text-right">
            <div className="text-[10px] text-white/50 uppercase">Contacts</div>
            <div className="text-lg font-bold text-white tabular-nums">{summary.totalCustomers}</div>
          </div>
          <div className="rounded-xl border border-orange-400/30 bg-black/45 px-3 py-2 text-right">
            <div className="text-[10px] text-white/50 uppercase">Tracked LTV</div>
            <div className="text-lg font-bold text-orange-300 tabular-nums">
              {fmtUsd(summary.totalLifetimeCents)}
            </div>
          </div>
        </div>
      </section>

      {/* Cohort Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        {COHORT_TABS.map((t) => {
          const count = t.id === "all" ? summary.totalCustomers : summary.counts[t.id];
          const active = cohortFilter === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setCohortFilter(t.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-orange-500 text-[#14110f]"
                  : "border border-white/[0.1] bg-white/[0.03] text-white/70 hover:text-white"
              }`}
            >
              {t.label} ({count})
            </button>
          );
        })}
      </div>

      {summary.totalCustomers === 0 ? (
        <section className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-6 text-center space-y-3">
          <Users className="h-8 w-8 text-teal-300 mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white">No CRM Contacts Scored Yet</h3>
            <p className="text-xs text-white/60 max-w-md mx-auto">
              Add your first customer or import contacts — KEYFLOWOS automatically scores Recency, Frequency &amp; Spend and drafts personalized WhatsApp follow-ups.
            </p>
          </div>
          <Link
            href="/app/crm/contacts"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2 text-xs font-semibold text-[#14110f]"
          >
            Add First Customer in CRM
          </Link>
        </section>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Customer Queue */}
          <div className="lg:col-span-6 space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {visibleCustomers.map((c) => {
              const selected = activeCustomer?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  className={`w-full text-left rounded-2xl border p-3.5 transition-all ${
                    selected
                      ? "border-orange-400/55 bg-[#121622]"
                      : "border-white/[0.08] bg-[#090d16]/85 hover:border-white/[0.18]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white truncate">{c.name}</span>
                    <span className="rounded-full border border-teal-400/35 bg-teal-500/15 px-2 py-0.5 text-[10px] font-semibold text-teal-200 shrink-0">
                      {c.cohortLabel}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
                    <span>{c.recommendedPlay}</span>
                    <span className="font-mono text-orange-300 tabular-nums">
                      RFM {c.recencyScore}-{c.frequencyScore}-{c.monetaryScore} · {fmtUsd(c.lifetimeSpendCents)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Human-Approved Outreach Composer */}
          <section className="lg:col-span-6 rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-3">
            {activeCustomer ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10.5px] font-mono uppercase tracking-wider text-orange-300">
                      Approval-Gated Outreach Draft (D-384)
                    </div>
                    <h3 className="text-sm font-semibold text-white truncate">
                      {activeCustomer.name} · {activeCustomer.phone || activeCustomer.email || "WhatsApp Picker"}
                    </h3>
                  </div>
                  <ShieldCheck className="h-4 w-4 text-teal-300 shrink-0" aria-hidden="true" />
                </div>

                <textarea
                  rows={5}
                  aria-label="Editable retention message"
                  value={activeMessage}
                  onChange={(e) =>
                    setDraftOverrides((prev) => ({ ...prev, [activeCustomer.id]: e.target.value }))
                  }
                  className="w-full rounded-xl border border-white/[0.12] bg-black/55 px-3 py-2.5 text-xs sm:text-sm text-white focus:border-teal-400/55 focus:outline-none"
                />

                <button
                  type="button"
                  disabled={loggingId === activeCustomer.id || !activeMessage.trim()}
                  onClick={() => void handleApproveLogAndOpenWhatsApp()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-400 to-emerald-400 px-4 py-2.5 text-xs font-bold text-[#061311] hover:brightness-110 disabled:opacity-50"
                >
                  {loggingId === activeCustomer.id ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <MessageCircle className="h-4 w-4" />
                  )}
                  <span>Approve, Log CRM Timeline &amp; Open WhatsApp</span>
                </button>

                {loggedFeedback && (
                  <p className="flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/12 px-3 py-2 text-xs text-teal-100">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{loggedFeedback}</span>
                  </p>
                )}
              </>
            ) : (
              <p className="text-xs text-white/55">Select a customer on the left to review their outreach draft.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
