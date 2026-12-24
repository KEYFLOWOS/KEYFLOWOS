"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Receipt, Users } from "lucide-react";
import {
  computeSplitPayerAllocation,
  evaluateMembershipStanding,
  type MembershipStanding,
  type SplitPayerAllocation,
} from "@keyflow/shared";

function computeSafeSplit(
  totalMajor: string,
  coveragePct: string,
  deductibleMajor: string,
  capMajor: string,
  primaryLabel: string,
  secondaryLabel: string,
): { result: SplitPayerAllocation | null; error: string | null } {
  const total = Number(totalMajor);
  const coverage = Number(coveragePct);
  const deductible = Number(deductibleMajor);
  const cap = capMajor.trim() === "" ? null : Number(capMajor);

  if (!Number.isFinite(total) || total < 0) {
    return { result: null, error: "Invoice total must be a non-negative number." };
  }
  if (!Number.isFinite(coverage) || coverage < 0 || coverage > 100) {
    return { result: null, error: "Primary coverage must be between 0 and 100%." };
  }
  if (!Number.isFinite(deductible) || deductible < 0) {
    return { result: null, error: "Deductible must be a non-negative number." };
  }
  if (cap !== null && (!Number.isFinite(cap) || cap < 0)) {
    return { result: null, error: "Primary cap must be empty or a non-negative number." };
  }

  return {
    result: computeSplitPayerAllocation(Math.round(total * 100), {
      primaryPayerId: "primary",
      primaryPayerLabel: primaryLabel.trim() || "Primary Payer",
      secondaryPayerId: "secondary",
      secondaryPayerLabel: secondaryLabel.trim() || "Client Co-Pay",
      primaryCoverageBps: Math.round(coverage * 100),
      deductibleRemainingMinor: Math.round(deductible * 100),
      primaryCapMinor: cap === null ? null : Math.round(cap * 100),
    }),
    error: null,
  };
}

function formatMinor(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

const STANDING_BADGE: Record<MembershipStanding, string> = {
  ACTIVE: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
  GRACE_PERIOD: "border-amber-500/40 bg-amber-500/10 text-amber-400",
  LAPSED: "border-rose-500/40 bg-rose-500/10 text-rose-400",
  SUSPENDED: "border-rose-500/60 bg-rose-500/20 text-rose-300",
};

export function SplitPayerDuesPanel() {
  const [open, setOpen] = useState(false);

  // 1. Split-Payer Invoice Allocator state
  const [primaryLabel, setPrimaryLabel] = useState("Sponsor / Insurer");
  const [secondaryLabel, setSecondaryLabel] = useState("Client Co-Pay");
  const [totalMajor, setTotalMajor] = useState("1200.00");
  const [coveragePct, setCoveragePct] = useState("80");
  const [deductibleMajor, setDeductibleMajor] = useState("100.00");
  const [capMajor, setCapMajor] = useState("1000.00");

  // 2. Membership Standing Evaluator state
  const [tierCode, setTierCode] = useState("PROFESSIONAL");
  const [duesPaidThrough, setDuesPaidThrough] = useState("2027-03-31");
  const [asOfDate, setAsOfDate] = useState("2026-12-23");
  const [graceDays, setGraceDays] = useState("30");
  const [suspended, setSuspended] = useState(false);

  const splitOutcome = useMemo(
    () =>
      computeSafeSplit(
        totalMajor,
        coveragePct,
        deductibleMajor,
        capMajor,
        primaryLabel,
        secondaryLabel,
      ),
    [totalMajor, coveragePct, deductibleMajor, capMajor, primaryLabel, secondaryLabel],
  );

  const standingResult = useMemo(() => {
    const parsedAsOf = Date.parse(asOfDate);
    const refDate = Number.isFinite(parsedAsOf)
      ? new Date(parsedAsOf)
      : new Date("2026-12-23T00:00:00.000Z");
    const parsedGrace = Number(graceDays);
    return evaluateMembershipStanding(
      {
        memberId: "member-preview",
        tierCode: tierCode.trim() || "STANDARD",
        duesPaidThrough: duesPaidThrough || null,
        suspended,
      },
      refDate,
      Number.isFinite(parsedGrace) ? Math.max(0, Math.trunc(parsedGrace)) : 30,
    );
  }, [tierCode, duesPaidThrough, asOfDate, graceDays, suspended]);

  return (
    <section
      aria-label="Split-Payer Invoice & Membership Standing Calculator"
      className="rounded-xl border border-border bg-card overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
          )}
          <Receipt className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-semibold">
              Split-Payer Invoice &amp; Membership Standing Calculator
            </div>
            <div className="text-xs text-muted-foreground truncate">
              Penny-exact sponsor/co-pay split &amp; dues standing evaluator (CAP-SPLIT-PAYER-AND-DUES, 0 LLM calls).
            </div>
          </div>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shrink-0">
          Deterministic · 0 LLM
        </span>
      </button>

      {open && (
        <div className="border-t border-border p-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Split-Payer Invoice Allocator */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Receipt className="w-3.5 h-3.5 text-emerald-400" />
              1. Exact Minor-Unit Split-Payer Allocator
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Primary Payer</span>
                <input
                  aria-label="Primary payer label"
                  type="text"
                  value={primaryLabel}
                  onChange={(e) => setPrimaryLabel(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Secondary Co-Payer</span>
                <input
                  aria-label="Secondary payer label"
                  type="text"
                  value={secondaryLabel}
                  onChange={(e) => setSecondaryLabel(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Total ($)</span>
                <input
                  aria-label="Invoice total"
                  type="number"
                  min="0"
                  step="0.01"
                  value={totalMajor}
                  onChange={(e) => setTotalMajor(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Coverage (%)</span>
                <input
                  aria-label="Primary coverage percent"
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={coveragePct}
                  onChange={(e) => setCoveragePct(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Deductible ($)</span>
                <input
                  aria-label="Remaining deductible"
                  type="number"
                  min="0"
                  step="0.01"
                  value={deductibleMajor}
                  onChange={(e) => setDeductibleMajor(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Cap ($, opt.)</span>
                <input
                  aria-label="Primary coverage cap"
                  type="number"
                  min="0"
                  step="0.01"
                  value={capMajor}
                  onChange={(e) => setCapMajor(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
            </div>

            {splitOutcome.error ? (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                {splitOutcome.error}
              </div>
            ) : splitOutcome.result ? (
              <div className="rounded-xl border border-border bg-muted/10 p-3 space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <div className="text-[11px] text-muted-foreground">Deductible Applied</div>
                    <div className="font-mono font-semibold">
                      {formatMinor(splitOutcome.result.deductibleAppliedMinor)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {splitOutcome.result.lines[0].payerLabel}
                    </div>
                    <div className="font-mono font-semibold text-emerald-400 text-sm">
                      {formatMinor(splitOutcome.result.primaryShareMinor)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {splitOutcome.result.lines[1].payerLabel}
                    </div>
                    <div className="font-mono font-semibold text-amber-400 text-sm">
                      {formatMinor(splitOutcome.result.secondaryShareMinor)}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-border/50 text-[11px] font-mono text-muted-foreground">
                  Invariant: {formatMinor(splitOutcome.result.primaryShareMinor)} +{" "}
                  {formatMinor(splitOutcome.result.secondaryShareMinor)} ={" "}
                  {formatMinor(splitOutcome.result.totalMinor)} (0¢ drift)
                </div>
              </div>
            ) : null}
          </div>

          {/* Right: Membership Standing Evaluator */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              2. Membership / Retainer Standing Evaluator
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Tier Code</span>
                <input
                  aria-label="Membership tier code"
                  type="text"
                  value={tierCode}
                  onChange={(e) => setTierCode(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Grace Days</span>
                <input
                  aria-label="Grace period days"
                  type="number"
                  min="0"
                  value={graceDays}
                  onChange={(e) => setGraceDays(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Dues Paid Through</span>
                <input
                  aria-label="Dues paid through date"
                  type="date"
                  value={duesPaidThrough}
                  onChange={(e) => setDuesPaidThrough(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Evaluate As Of</span>
                <input
                  aria-label="Standing evaluation date"
                  type="date"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="w-full rounded border border-border bg-background px-2 py-1 text-xs"
                />
              </label>
            </div>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={suspended}
                onChange={(e) => setSuspended(e.target.checked)}
              />
              Account Suspended (overrides paid-through date)
            </label>

            <div className="rounded-xl border border-border bg-muted/10 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="font-mono text-[11px] text-muted-foreground">
                  Tier: {standingResult.tierCode} · Voting Eligible:{" "}
                  <span className="font-semibold text-foreground">
                    {standingResult.votingEligible ? "YES" : "NO"}
                  </span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {standingResult.daysRemaining === null
                    ? "No active paid-through window"
                    : standingResult.daysRemaining >= 0
                      ? `${standingResult.daysRemaining} day(s) remaining`
                      : `${Math.abs(standingResult.daysRemaining)} day(s) past due`}
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full border text-[11px] font-mono font-semibold ${STANDING_BADGE[standingResult.standing]}`}
              >
                {standingResult.standing}
              </span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
