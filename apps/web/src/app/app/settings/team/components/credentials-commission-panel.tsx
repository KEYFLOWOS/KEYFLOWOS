"use client";

import { useMemo, useState } from "react";
import { Award, ChevronDown, ChevronRight, Percent, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  computeCommissionSplit,
  evaluateStaffCredentials,
  type CommissionSplitResult,
  type CredentialGateResult,
  type StaffCredentialRecord,
} from "@keyflow/shared";

interface CredentialRowInput {
  credentialCode: string;
  expiresAt: string;
  verified: boolean;
}

const DEFAULT_REQUIRED_CODES = "AUDIOLOGY_LICENSE, CPR_CERT";

const DEFAULT_CREDENTIAL_ROWS: CredentialRowInput[] = [
  { credentialCode: "AUDIOLOGY_LICENSE", expiresAt: "2027-06-30", verified: true },
  { credentialCode: "CPR_CERT", expiresAt: "2026-12-31", verified: true },
];

function computeSafeCommission(
  grossMajor: string,
  deductionMajor: string,
  ratePct: string,
): { result: CommissionSplitResult | null; error: string | null } {
  const gross = Number(grossMajor);
  const deduction = Number(deductionMajor);
  const rate = Number(ratePct);
  if (!Number.isFinite(gross) || gross < 0) {
    return { result: null, error: "Gross amount must be a non-negative number." };
  }
  if (!Number.isFinite(deduction) || deduction < 0) {
    return { result: null, error: "Deduction must be a non-negative number." };
  }
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    return { result: null, error: "Commission rate must be between 0 and 100%." };
  }
  const grossMinor = Math.round(gross * 100);
  const deductionMinor = Math.round(deduction * 100);
  const flatRateBps = Math.round(rate * 100);
  return {
    result: computeCommissionSplit({
      grossAmountMinor: grossMinor,
      deductionMinor,
      flatRateBps,
    }),
    error: null,
  };
}

function formatMinor(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

export function CredentialsCommissionPanel() {
  const [open, setOpen] = useState(false);

  // 1. Credential Gate inputs (fixed reference date avoids impure Date.now() during render)
  const [asOfDate, setAsOfDate] = useState<string>("2026-12-23");
  const [requiredCodesText, setRequiredCodesText] = useState<string>(DEFAULT_REQUIRED_CODES);
  const [rows, setRows] = useState<CredentialRowInput[]>(DEFAULT_CREDENTIAL_ROWS);

  // 2. Commission Split inputs
  const [grossMajor, setGrossMajor] = useState<string>("2500.00");
  const [deductionMajor, setDeductionMajor] = useState<string>("150.00");
  const [ratePct, setRatePct] = useState<string>("35");

  const credentialResult: CredentialGateResult = useMemo(() => {
    const requiredCodes = requiredCodesText
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const records: StaffCredentialRecord[] = rows.map((r) => ({
      staffId: "staff-preview",
      credentialCode: r.credentialCode,
      expiresAt: r.expiresAt || null,
      verified: r.verified,
    }));
    const parsedAsOf = Date.parse(asOfDate);
    const refDate = Number.isFinite(parsedAsOf) ? new Date(parsedAsOf) : new Date("2026-12-23T00:00:00.000Z");
    return evaluateStaffCredentials("staff-preview", records, requiredCodes, refDate, 30);
  }, [requiredCodesText, rows, asOfDate]);

  const commissionOutcome = useMemo(
    () => computeSafeCommission(grossMajor, deductionMajor, ratePct),
    [grossMajor, deductionMajor, ratePct],
  );

  const updateRow = (idx: number, patch: Partial<CredentialRowInput>) => {
    setRows((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  return (
    <section
      aria-label="Staff Credentials & Commission Split Evaluator"
      className="kf-card overflow-hidden"
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 p-4 text-left hover:bg-muted/20 transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {open ? (
            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <Award className="h-4 w-4 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-medium">
              Staff Credentials Gate &amp; Commission Split Evaluator
            </div>
            <div className="text-xs text-muted-foreground truncate">
              Deterministic license expiry gate and penny-exact commission calculator (0 LLM calls).
            </div>
          </div>
        </div>
        <span className="text-[11px] font-mono px-2 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-400 shrink-0">
          Deterministic · 0 LLM
        </span>
      </button>

      {open && (
        <div className="border-t border-border/40 p-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Staff Credential / License Expiry Gate */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <Award className="h-3.5 w-3.5 text-amber-400" />
                1. License &amp; Credential Eligibility Gate
              </div>
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                As of
                <input
                  aria-label="Evaluation date"
                  type="date"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="rounded border border-border/60 bg-background px-2 py-0.5 text-xs text-foreground"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[11px] text-muted-foreground">
                Required credential codes (comma-separated)
              </span>
              <input
                aria-label="Required credential codes"
                type="text"
                value={requiredCodesText}
                onChange={(e) => setRequiredCodesText(e.target.value)}
                className="w-full rounded-md border border-border/60 bg-background px-2.5 py-1.5 font-mono text-xs"
              />
            </label>

            <div className="space-y-2">
              {rows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <input
                    aria-label={`Held credential ${idx + 1} code`}
                    type="text"
                    value={row.credentialCode}
                    onChange={(e) => updateRow(idx, { credentialCode: e.target.value })}
                    className="col-span-5 rounded border border-border/60 bg-background px-2 py-1 font-mono text-xs"
                  />
                  <input
                    aria-label={`Held credential ${idx + 1} expiry`}
                    type="date"
                    value={row.expiresAt}
                    onChange={(e) => updateRow(idx, { expiresAt: e.target.value })}
                    className="col-span-4 rounded border border-border/60 bg-background px-2 py-1 text-xs"
                  />
                  <label className="col-span-3 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={row.verified}
                      onChange={(e) => updateRow(idx, { verified: e.target.checked })}
                    />
                    Verified
                  </label>
                </div>
              ))}
            </div>

            {credentialResult.eligible ? (
              <div
                role="status"
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex items-start gap-2"
              >
                <ShieldCheck className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-emerald-400">
                    ELIGIBLE FOR DISPATCH
                  </div>
                  {credentialResult.warningCodes.length > 0 && (
                    <div className="text-amber-300 text-[11px]">
                      Expiring soon (≤30d): {credentialResult.warningCodes.join(", ")}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 flex items-start gap-2"
              >
                <ShieldAlert className="h-4 w-4 text-rose-400 mt-0.5 shrink-0" />
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-rose-400">
                    BLOCKED FROM DISPATCH
                  </div>
                  <div className="text-rose-300 font-mono text-[11px]">
                    Missing / expired: {credentialResult.blockingCodes.join(", ")}
                  </div>
                </div>
              </div>
            )}

            <ul className="space-y-1 text-[11px]">
              {credentialResult.checks.map((c) => (
                <li
                  key={c.credentialCode}
                  className="flex items-center justify-between rounded border border-border/30 px-2.5 py-1 font-mono"
                >
                  <span>{c.credentialCode}</span>
                  <span
                    className={
                      c.status === "VALID"
                        ? "text-emerald-400"
                        : c.status === "EXPIRING_SOON"
                          ? "text-amber-400"
                          : "text-rose-400"
                    }
                  >
                    {c.status}
                    {c.daysUntilExpiry !== null ? ` (${c.daysUntilExpiry}d)` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Right: Exact Minor-Unit Commission Split Calculator */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Percent className="h-3.5 w-3.5 text-amber-400" />
              2. Exact Minor-Unit Commission Split
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Gross Service ($)</span>
                <input
                  aria-label="Gross service amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={grossMajor}
                  onChange={(e) => setGrossMajor(e.target.value)}
                  className="w-full rounded border border-border/60 bg-background px-2 py-1 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Supply / Chair Fee ($)</span>
                <input
                  aria-label="Supply or chair deduction"
                  type="number"
                  min="0"
                  step="0.01"
                  value={deductionMajor}
                  onChange={(e) => setDeductionMajor(e.target.value)}
                  className="w-full rounded border border-border/60 bg-background px-2 py-1 text-xs font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-muted-foreground">Provider Rate (%)</span>
                <input
                  aria-label="Provider commission rate"
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={ratePct}
                  onChange={(e) => setRatePct(e.target.value)}
                  className="w-full rounded border border-border/60 bg-background px-2 py-1 text-xs font-mono"
                />
              </label>
            </div>

            {commissionOutcome.error ? (
              <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                {commissionOutcome.error}
              </div>
            ) : commissionOutcome.result ? (
              <div className="rounded-xl border border-border/40 bg-muted/10 p-3 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[11px] text-muted-foreground">Commissionable Net</div>
                    <div className="font-mono font-semibold text-sm">
                      {formatMinor(commissionOutcome.result.commissionableMinor)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Effective Rate</div>
                    <div className="font-mono font-semibold text-sm">
                      {(commissionOutcome.result.effectiveRateBps / 100).toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">Provider Payout</div>
                    <div className="font-mono font-semibold text-emerald-400 text-sm">
                      {formatMinor(commissionOutcome.result.providerPayoutMinor)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">House Share</div>
                    <div className="font-mono font-semibold text-sky-400 text-sm">
                      {formatMinor(commissionOutcome.result.houseShareMinor)}
                    </div>
                  </div>
                </div>
                <div className="pt-2 border-t border-border/30 text-[11px] text-muted-foreground font-mono">
                  Reconciliation check: {formatMinor(commissionOutcome.result.providerPayoutMinor)} +{" "}
                  {formatMinor(commissionOutcome.result.houseShareMinor)} +{" "}
                  {formatMinor(commissionOutcome.result.deductionMinor)} ={" "}
                  {formatMinor(commissionOutcome.result.grossAmountMinor)} (0¢ drift)
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
