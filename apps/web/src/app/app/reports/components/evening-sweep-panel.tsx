"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@keyflow/ui";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Moon,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { getStoredBusinessId } from "@/lib/workspace";
import { formatCurrency } from "./report-types";

export interface OperationalBottleneckDto {
  id: string;
  entityType: "invoice" | "enquiry" | "approval" | "booking";
  entityId: string;
  rootCause:
    | "DNC_SUPPRESSED_CONTACT"
    | "UNPAID_OVERDUE_INVOICE"
    | "STALE_UNANSWERED_ENQUIRY"
    | "PENDING_APPROVAL_GATE"
    | "UNCONFIRMED_NEXT_DAY_BOOKING";
  title: string;
  commercialImpactCents: number;
  ageHours: number;
  dncEligible: boolean;
  recommendedAction: string;
  requiresApproval: boolean;
}

export interface WeeklyAccountabilityRollupDto {
  periodDays: number;
  completedBookings: number;
  cancelledOrNoShowBookings: number;
  paidInvoicesCount: number;
  paidRevenueCents: number;
  outstandingInvoicesCount: number;
  outstandingCents: number;
  bookingCompletionRatePct: number;
}

export interface EveningSweepReportDto {
  businessId: string;
  sweptAtIso: string;
  llmCalls: number;
  engine: string;
  summary: {
    overdueInvoicesCount: number;
    overdueTotalCents: number;
    dncSuppressedOverdueCount: number;
    unansweredEnquiriesCount: number;
    pendingApprovalsCount: number;
    unconfirmedTomorrowBookingsCount: number;
    totalActionableBottlenecks: number;
  };
  bottlenecks: OperationalBottleneckDto[];
  carryOverForMorningBrief: string[];
  weeklyRollup: WeeklyAccountabilityRollupDto | null;
}

const ROOT_CAUSE_LABEL: Record<OperationalBottleneckDto["rootCause"], string> = {
  DNC_SUPPRESSED_CONTACT: "DNC Suppressed",
  UNPAID_OVERDUE_INVOICE: "Overdue Invoice",
  STALE_UNANSWERED_ENQUIRY: "Unanswered Enquiry",
  PENDING_APPROVAL_GATE: "Pending Approval",
  UNCONFIRMED_NEXT_DAY_BOOKING: "Unconfirmed Booking",
};

export function EveningSweepPanel({
  currency,
  businessId: propBusinessId,
}: {
  currency: string;
  businessId?: string | null;
}) {
  const [businessId] = useState<string>(() =>
    propBusinessId ?? (typeof window !== "undefined" ? (getStoredBusinessId() ?? "") : ""),
  );
  const [expanded, setExpanded] = useState(true);
  const [includeWeekly, setIncludeWeekly] = useState(true);
  const [loading, setLoading] = useState<boolean>(() => Boolean(businessId));
  const [error, setError] = useState<string | null>(null);
  const [sweep, setSweep] = useState<EveningSweepReportDto | null>(null);

  const loadSweep = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<EveningSweepReportDto>(
        `/ai/businesses/${encodeURIComponent(businessId)}/ai/evening-sweep?includeWeeklyRollup=${includeWeekly ? "true" : "false"}`,
      );
      if (res.data) {
        setSweep(res.data);
      } else {
        setSweep(null);
        setError(res.error || "Evening sweep could not be loaded.");
      }
    } finally {
      setLoading(false);
    }
  }, [businessId, includeWeekly]);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiGet<EveningSweepReportDto>(
          `/ai/businesses/${encodeURIComponent(businessId)}/ai/evening-sweep?includeWeeklyRollup=${includeWeekly ? "true" : "false"}`,
        );
        if (cancelled) return;
        if (res.data) {
          setSweep(res.data);
          setError(null);
        } else {
          setSweep(null);
          setError(res.error || "Evening sweep could not be loaded.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [businessId, includeWeekly]);

  if (!businessId) return null;

  return (
    <Card className="overflow-hidden border-border/60" data-testid="evening-sweep-panel">
      <div className="flex items-center justify-between gap-2 p-4 border-b border-border/40">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2.5 text-left min-h-[44px] flex-1 min-w-0"
        >
          <div className="p-1.5 rounded-lg bg-indigo-500/15 text-indigo-300 shrink-0">
            <Moon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold">Evening Sweep &amp; Bottleneck Diagnostics</h3>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                Deterministic · 0 LLM calls
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              End-of-day operational reconciliation, DNC-safe overdue follow-ups &amp; 7-day accountability rollup
            </p>
          </div>
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 ml-auto" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 ml-auto" />
          )}
        </button>

        <div className="flex items-center gap-2 shrink-0">
          <label className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={includeWeekly}
              onChange={(e) => setIncludeWeekly(e.target.checked)}
              className="rounded border-border/60"
            />
            7d Rollup
          </label>
          <button
            type="button"
            onClick={() => void loadSweep()}
            disabled={loading}
            aria-label="Refresh evening sweep"
            className="inline-flex items-center gap-1 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Sweep</span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 space-y-4">
          {loading && !sweep && (
            <p className="text-xs text-muted-foreground">Running deterministic evening sweep…</p>
          )}

          {error && (
            <div
              role="alert"
              data-testid="evening-sweep-error"
              className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center justify-between gap-2"
            >
              <span>Could not load evening sweep: {error}</span>
              <button
                type="button"
                onClick={() => void loadSweep()}
                className="rounded-lg border border-amber-400/40 px-2 py-1 text-[11px] hover:bg-amber-500/20 shrink-0"
              >
                Retry
              </button>
            </div>
          )}

          {sweep && !error && (
            <>
              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-border/50 bg-white/[0.02] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Actionable</div>
                  <div className="text-base font-bold mt-0.5" data-testid="evening-sweep-actionable-count">
                    {sweep.summary.totalActionableBottlenecks}
                  </div>
                </div>
                <div className="rounded-xl border border-border/50 bg-white/[0.02] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Overdue Value</div>
                  <div className="text-base font-bold mt-0.5" data-testid="evening-sweep-overdue-value">
                    {formatCurrency(sweep.summary.overdueTotalCents / 100, currency)}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {sweep.summary.overdueInvoicesCount} invoice(s) · {sweep.summary.dncSuppressedOverdueCount} DNC
                  </div>
                </div>
                <div className="rounded-xl border border-border/50 bg-white/[0.02] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Pending Approvals</div>
                  <div className="text-base font-bold mt-0.5">{sweep.summary.pendingApprovalsCount}</div>
                </div>
                <div className="rounded-xl border border-border/50 bg-white/[0.02] p-2.5">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Unconfirmed (24h)</div>
                  <div className="text-base font-bold mt-0.5">{sweep.summary.unconfirmedTomorrowBookingsCount}</div>
                </div>
              </div>

              {/* Bottlenecks List */}
              {sweep.bottlenecks.length === 0 ? (
                <div
                  data-testid="evening-sweep-clear"
                  className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs text-emerald-200 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  No operational bottlenecks detected in today&apos;s evening sweep.
                </div>
              ) : (
                <ul className="space-y-2" data-testid="evening-sweep-bottlenecks">
                  {sweep.bottlenecks.slice(0, 10).map((b) => (
                    <li
                      key={b.id}
                      className="rounded-xl border border-border/50 bg-white/[0.02] p-3 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {b.rootCause === "DNC_SUPPRESSED_CONTACT" ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold truncate">{b.title}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="rounded-full border border-border/60 px-2 py-0.5 text-[10px]">
                            {ROOT_CAUSE_LABEL[b.rootCause]}
                          </span>
                          {b.commercialImpactCents > 0 && (
                            <span className="text-[11px] font-semibold">
                              {formatCurrency(b.commercialImpactCents / 100, currency)}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{b.recommendedAction}</p>
                      <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          Age: {Math.round(b.ageHours)}h
                        </span>
                        {!b.dncEligible && (
                          <span className="text-amber-300 font-medium">DNC Suppressed — No Automated Outreach</span>
                        )}
                        {b.requiresApproval && (
                          <span className="inline-flex items-center gap-1 text-indigo-300">
                            <ShieldCheck className="w-3 h-3" />
                            Human Approval Required
                          </span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {/* Carry-over & Weekly Rollup */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {sweep.carryOverForMorningBrief.length > 0 && (
                  <div className="rounded-xl border border-border/50 bg-white/[0.02] p-3 space-y-1.5">
                    <div className="text-xs font-semibold">Carry-Over for Tomorrow&apos;s Morning Brief</div>
                    <ul className="list-disc pl-4 space-y-1 text-[11px] text-muted-foreground">
                      {sweep.carryOverForMorningBrief.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {sweep.weeklyRollup && (
                  <div
                    data-testid="evening-sweep-weekly-rollup"
                    className="rounded-xl border border-border/50 bg-white/[0.02] p-3 space-y-1.5"
                  >
                    <div className="text-xs font-semibold">
                      7-Day Accountability Rollup ({sweep.weeklyRollup.bookingCompletionRatePct}% booking completion)
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                      <div>
                        Paid ({sweep.weeklyRollup.paidInvoicesCount}):{" "}
                        <span className="font-semibold text-foreground">
                          {formatCurrency(sweep.weeklyRollup.paidRevenueCents / 100, currency)}
                        </span>
                      </div>
                      <div>
                        Outstanding ({sweep.weeklyRollup.outstandingInvoicesCount}):{" "}
                        <span className="font-semibold text-foreground">
                          {formatCurrency(sweep.weeklyRollup.outstandingCents / 100, currency)}
                        </span>
                      </div>
                      <div>Completed bookings: {sweep.weeklyRollup.completedBookings}</div>
                      <div>Cancelled / no-show: {sweep.weeklyRollup.cancelledOrNoShowBookings}</div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
