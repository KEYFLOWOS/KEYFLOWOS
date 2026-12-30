"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CalendarCheck2, MessageCircle, ShieldCheck } from "lucide-react";
import { fetchBookings } from "@/lib/client/crm-contacts";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import { buildWhatsAppLink, ownBusinessCountry } from "@/lib/whatsapp";
import {
  evaluateBookingDepositGuard,
  type BookingRiskInput,
} from "@/lib/launch-os/business-readiness-and-retention-engine";

interface FieldOpsDepositPanelProps {
  businessId: string | null;
}

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function FieldOpsDepositPanel({ businessId }: FieldOpsDepositPanelProps) {
  const [bookings, setBookings] = useState<BookingRiskInput[]>([]);
  const [businessName, setBusinessName] = useState("our team");
  const [depositRatePct, setDepositRatePct] = useState(30);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      getBusinessById(businessId).catch(() => ({ data: null })),
      fetchBookings(businessId).catch(() => ({ data: null })),
    ]).then(([bizRes, bkRes]) => {
      if (cancelled) return;
      const biz = bizRes.data as { name?: string } | null;
      if (biz?.name) setBusinessName(biz.name);

      const list = Array.isArray(bkRes.data) ? bkRes.data : [];
      const nowMs = Date.now();
      const mapped: BookingRiskInput[] = list.map((b) => {
        const startIso = typeof b.startTime === "string" ? b.startTime : new Date(nowMs + 86_400_000 * 3).toISOString();
        const startMs = Date.parse(startIso);
        const leadDays = Number.isFinite(startMs) ? Math.max(0, Math.round((startMs - nowMs) / 86_400_000)) : 3;
        const contactName =
          `${b.contact?.firstName ?? ""} ${b.contact?.lastName ?? ""}`.trim() ||
          b.contact?.email ||
          "Booked Client";
        const price = Number(b.service?.price ?? 0);
        const status = (b.status ?? "PENDING").toUpperCase();
        return {
          id: b.id,
          customerName: contactName,
          customerPhone: b.contact?.phone ?? null,
          serviceName: b.service?.name || "Scheduled Appointment",
          startTimeIso: startIso,
          priceCents: Math.round(price * 100),
          status,
          depositPaid: status === "PAID" || status === "COMPLETED",
          isRepeatCustomer: false,
          leadTimeDays: leadDays,
        };
      });
      setBookings(mapped);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const guard = useMemo(
    () => evaluateBookingDepositGuard(bookings, depositRatePct, businessName),
    [bookings, depositRatePct, businessName],
  );

  return (
    <div className="space-y-4">
      {/* Policy & Revenue Protection Summary */}
      <section className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-orange-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Phone Field Ops &amp; Deposit Guard · Exact-Cent Policy
            </span>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-white">
              Stop No-Shows Before They Drain Your Calendar
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            {[25, 30, 50].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => setDepositRatePct(pct)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  depositRatePct === pct
                    ? "bg-orange-500 text-[#14110f]"
                    : "border border-white/[0.1] bg-white/[0.04] text-white/70 hover:text-white"
                }`}
              >
                {pct}% Deposit
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">High No-Show Risk</div>
            <div className="mt-1 text-2xl font-bold text-rose-300 tabular-nums">{guard.highRiskCount}</div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">Unprotected Revenue</div>
            <div className="mt-1 text-2xl font-bold text-orange-300 tabular-nums">
              {fmtUsd(guard.atRiskRevenueCents)}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">Deposits to Collect ({depositRatePct}%)</div>
            <div className="mt-1 text-2xl font-bold text-teal-300 tabular-nums">
              {fmtUsd(guard.recommendedDepositTotalCents)}
            </div>
          </div>
        </div>
      </section>

      {guard.bookings.length === 0 ? (
        <section className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-6 text-center space-y-3">
          <CalendarCheck2 className="h-8 w-8 text-orange-300 mx-auto" aria-hidden="true" />
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white">No Upcoming Bookings to Guard Yet</h3>
            <p className="text-xs text-white/60 max-w-md mx-auto">
              Create or accept a booking — KEYFLOWOS scores no-show risk in real time and drafts 1-tap WhatsApp confirmation + deposit nudges.
            </p>
          </div>
          <Link
            href="/app/bookings"
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2 text-xs font-semibold text-[#14110f]"
          >
            Open Bookings &amp; Schedule
          </Link>
        </section>
      ) : (
        <div className="space-y-2.5">
          {guard.bookings.map((b) => {
            const waHref = buildWhatsAppLink({
              to: b.customerPhone || undefined,
              text: b.reminderDraft,
              country: ownBusinessCountry(),
            });
            return (
              <div
                key={b.id}
                className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">{b.customerName}</span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        b.riskTier === "high"
                          ? "border border-rose-400/40 bg-rose-500/15 text-rose-200"
                          : b.riskTier === "medium"
                            ? "border border-amber-400/40 bg-amber-500/15 text-amber-200"
                            : "border border-teal-400/40 bg-teal-500/15 text-teal-200"
                      }`}
                    >
                      {b.riskTier === "high" && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                      {b.noShowRiskPct}% no-show risk
                    </span>
                  </div>
                  <div className="text-xs text-white/60">
                    {b.serviceName} · {b.startTimeIso.slice(0, 16).replace("T", " ")} ·{" "}
                    <span className="font-mono text-white/80">{fmtUsd(b.priceCents)}</span>
                    {b.recommendedDepositCents > 0 && (
                      <span className="text-orange-300"> · Deposit: {fmtUsd(b.recommendedDepositCents)}</span>
                    )}
                  </div>
                </div>

                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/15 px-3.5 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/25 shrink-0"
                >
                  <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Send WhatsApp Guard</span>
                </a>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
