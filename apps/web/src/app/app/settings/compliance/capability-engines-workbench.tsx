"use client";

import { useState } from "react";
import {
  Package,
  CalendarClock,
  ShieldCheck,
  Percent,
  Receipt,
  Award,
  Loader2,
  Play,
  ArrowRightLeft,
} from "lucide-react";
import { toast } from "sonner";
import { apiPostSimple } from "@/lib/api";

type WorkbenchTab =
  | "fefo"
  | "cadence"
  | "dispatch"
  | "commission"
  | "split_payer"
  | "membership";

interface FefoApiResponse {
  allocation: {
    sku: string;
    requestedQty: number;
    allocatedQty: number;
    shortfallQty: number;
    fulfilled: boolean;
    allocations: Array<{
      lotId: string;
      lotNumber: string;
      quantityAllocated: number;
      unit: string;
      expiresAt: string | null;
    }>;
    skippedExpiredLotIds: string[];
  };
  expiryAlerts: Array<{
    lotId: string;
    lotNumber: string;
    daysUntilExpiry: number;
    severity: "EXPIRED" | "CRITICAL" | "WARNING";
  }>;
}

interface UomApiResponse {
  fromUnit: string;
  toUnit: string;
  inputQty: number;
  convertedQty: number;
  factor: number;
  path: string[];
}

interface CadenceApiResponse {
  asOf: string;
  count: number;
  actions: Array<{
    recordId: string;
    kind: string;
    label: string;
    subjectLabel: string;
    dueAt: string;
    daysUntilDue: number;
    urgency: "OVERDUE" | "DUE" | "UPCOMING";
  }>;
}

interface DispatchApiResponse {
  asOf: string;
  excludedWorkers: Array<{ workerId: string; missingOrExpired: string[] }>;
  schedule: {
    assignments: Array<{ jobId: string; workerId: string }>;
    unassignedJobIds: string[];
  };
}

interface CommissionApiResponse {
  grossAmountMinor: number;
  deductionMinor: number;
  commissionableMinor: number;
  providerPayoutMinor: number;
  houseShareMinor: number;
  effectiveRateBps: number;
}

interface SplitPayerApiResponse {
  totalMinor: number;
  deductibleAppliedMinor: number;
  primaryShareMinor: number;
  secondaryShareMinor: number;
  lines: Array<{
    payerId: string;
    payerLabel: string;
    role: string;
    amountMinor: number;
  }>;
}

interface AssociationApiResponse {
  asOf: string;
  standing: {
    memberId: string;
    tierCode: string;
    standing: "ACTIVE" | "GRACE_PERIOD" | "LAPSED" | "SUSPENDED";
    daysRemaining: number | null;
    votingEligible: boolean;
  };
  continuingEducation: {
    requiredCredits: number;
    earnedCredits: number;
    shortfallCredits: number;
    compliant: boolean;
    eventsCounted: number;
  } | null;
}

function formatMoney(minor: number): string {
  return `$${(minor / 100).toFixed(2)}`;
}

const TABS: Array<{ id: WorkbenchTab; label: string; icon: React.ReactNode }> = [
  { id: "fefo", label: "FEFO Lots & UOM", icon: <Package className="w-3.5 h-3.5" /> },
  { id: "cadence", label: "Recall / PM Cadence", icon: <CalendarClock className="w-3.5 h-3.5" /> },
  { id: "dispatch", label: "Credential Dispatch", icon: <ShieldCheck className="w-3.5 h-3.5" /> },
  { id: "commission", label: "Commission Split", icon: <Percent className="w-3.5 h-3.5" /> },
  { id: "split_payer", label: "Split-Payer Billing", icon: <Receipt className="w-3.5 h-3.5" /> },
  { id: "membership", label: "Dues & CE/CME", icon: <Award className="w-3.5 h-3.5" /> },
];

export function CapabilityEnginesWorkbench({ businessId }: { businessId: string | null }) {
  const [activeTab, setActiveTab] = useState<WorkbenchTab>("fefo");
  const [busy, setBusy] = useState(false);

  // Tab 1: FEFO + UOM
  const [fefoSku, setFefoSku] = useState("SKU-CONSUMABLE-01");
  const [fefoQty, setFefoQty] = useState("15");
  const [fefoResult, setFefoResult] = useState<FefoApiResponse | null>(null);
  const [uomQty, setUomQty] = useState("3");
  const [uomFrom, setUomFrom] = useState("CASE");
  const [uomTo, setUomTo] = useState("EACH");
  const [uomResult, setUomResult] = useState<UomApiResponse | null>(null);

  // Tab 2: Cadence
  const [cadenceInterval, setCadenceInterval] = useState("180");
  const [cadenceLead, setCadenceLead] = useState("30");
  const [cadenceKind, setCadenceKind] = useState<
    "RECALL" | "PREVENTIVE_MAINTENANCE" | "CALIBRATION" | "CLIENT_REBOOKING" | "MEMBERSHIP_RENEWAL"
  >("RECALL");
  const [cadenceResult, setCadenceResult] = useState<CadenceApiResponse | null>(null);

  // Tab 3: Credential-gated Dispatch
  const [requiredCredCode, setRequiredCredCode] = useState("EPA-608");
  const [dispatchResult, setDispatchResult] = useState<DispatchApiResponse | null>(null);

  // Tab 4: Commission Split
  const [commGross, setCommGross] = useState("250.00");
  const [commDeduction, setCommDeduction] = useState("25.00");
  const [commRatePct, setCommRatePct] = useState("45");
  const [commResult, setCommResult] = useState<CommissionApiResponse | null>(null);

  // Tab 5: Split-Payer Billing
  const [splitTotal, setSplitTotal] = useState("1200.00");
  const [splitCoveragePct, setSplitCoveragePct] = useState("80");
  const [splitDeductible, setSplitDeductible] = useState("150.00");
  const [splitCap, setSplitCap] = useState("1000.00");
  const [splitResult, setSplitResult] = useState<SplitPayerApiResponse | null>(null);

  // Tab 6: Association Dues & CE/CME
  const [duesPaidThrough, setDuesPaidThrough] = useState("2027-06-30");
  const [requiredCredits, setRequiredCredits] = useState("24");
  const [earnedEventCredits, setEarnedEventCredits] = useState("18");
  const [assocResult, setAssocResult] = useState<AssociationApiResponse | null>(null);

  if (!businessId) return null;

  const runFefo = async () => {
    setBusy(true);
    try {
      const now = new Date();
      const plusDays = (d: number) =>
        new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
      const res = await apiPostSimple<FefoApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/lots/allocate-fefo`,
        {
          sku: fefoSku.trim() || "SKU-CONSUMABLE-01",
          requestedQty: Math.max(1, Number(fefoQty) || 1),
          warningDays: 60,
          criticalDays: 14,
          lots: [
            {
              lotId: "lot-expired",
              sku: fefoSku.trim() || "SKU-CONSUMABLE-01",
              lotNumber: "LOT-EXPIRED-00",
              quantityAvailable: 8,
              unit: "EACH",
              expiresAt: plusDays(-5),
            },
            {
              lotId: "lot-soon",
              sku: fefoSku.trim() || "SKU-CONSUMABLE-01",
              lotNumber: "LOT-SOON-01",
              quantityAvailable: 10,
              unit: "EACH",
              expiresAt: plusDays(12),
            },
            {
              lotId: "lot-fresh",
              sku: fefoSku.trim() || "SKU-CONSUMABLE-01",
              lotNumber: "LOT-FRESH-02",
              quantityAvailable: 25,
              unit: "EACH",
              expiresAt: plusDays(140),
            },
          ],
        }
      );
      if (res.error) throw new Error(res.error);
      setFefoResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "FEFO allocation failed");
    } finally {
      setBusy(false);
    }
  };

  const runUom = async () => {
    setBusy(true);
    try {
      const res = await apiPostSimple<UomApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/uom/convert`,
        {
          quantity: Number(uomQty) || 1,
          fromUnit: uomFrom,
          toUnit: uomTo,
          rules: [
            { fromUnit: "CASE", toUnit: "BOX", factor: 12 },
            { fromUnit: "BOX", toUnit: "EACH", factor: 24 },
          ],
        }
      );
      if (res.error) throw new Error(res.error);
      setUomResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unit conversion failed");
    } finally {
      setBusy(false);
    }
  };

  const runCadence = async () => {
    setBusy(true);
    try {
      const now = new Date();
      const agoDays = (d: number) =>
        new Date(now.getTime() - d * 86_400_000).toISOString().slice(0, 10);
      const interval = Math.max(1, Number(cadenceInterval) || 180);
      const lead = Math.max(1, Number(cadenceLead) || 30);
      const res = await apiPostSimple<CadenceApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/cadence/evaluate`,
        {
          rules: [
            {
              ruleId: "rule-primary",
              kind: cadenceKind,
              label: `${cadenceKind.replace(/_/g, " ")} (${interval}d)`,
              intervalDays: interval,
              leadNoticeDays: lead,
              overdueGraceDays: 3,
            },
          ],
          records: [
            {
              recordId: "rec-overdue",
              ruleId: "rule-primary",
              subjectType: "account",
              subjectId: "acct-1",
              subjectLabel: "Account Alpha (Overdue Check-In)",
              lastCompletedAt: agoDays(interval + 14),
            },
            {
              recordId: "rec-due",
              ruleId: "rule-primary",
              subjectType: "account",
              subjectId: "acct-2",
              subjectLabel: "Account Beta (Due Now)",
              lastCompletedAt: agoDays(interval),
            },
            {
              recordId: "rec-upcoming",
              ruleId: "rule-primary",
              subjectType: "account",
              subjectId: "acct-3",
              subjectLabel: "Account Gamma (Upcoming Window)",
              lastCompletedAt: agoDays(Math.max(1, interval - Math.floor(lead / 2))),
            },
          ],
        }
      );
      if (res.error) throw new Error(res.error);
      setCadenceResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Cadence evaluation failed");
    } finally {
      setBusy(false);
    }
  };

  const runDispatch = async () => {
    setBusy(true);
    try {
      const now = new Date();
      const plusDays = (d: number) =>
        new Date(now.getTime() + d * 86_400_000).toISOString().slice(0, 10);
      const code = requiredCredCode.trim() || "EPA-608";
      const res = await apiPostSimple<DispatchApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/credentials/gate-dispatch`,
        {
          requiredCodes: [code],
          workers: [
            { id: "staff-certified", name: "Certified Specialist", skills: ["field"], availableSlots: 2 },
            { id: "staff-expired", name: "Expired License Tech", skills: ["field"], availableSlots: 2 },
          ],
          credentials: [
            {
              workerId: "staff-certified",
              credentialCode: code,
              label: code,
              expiresAt: plusDays(180),
            },
            {
              workerId: "staff-expired",
              credentialCode: code,
              label: code,
              expiresAt: plusDays(-10),
            },
          ],
          jobs: [
            { id: "job-01", title: "Priority Installation", requiredSkills: ["field"], priority: 10 },
          ],
        }
      );
      if (res.error) throw new Error(res.error);
      setDispatchResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Credential dispatch failed");
    } finally {
      setBusy(false);
    }
  };

  const runCommission = async () => {
    setBusy(true);
    try {
      const grossMinor = Math.max(0, Math.round((Number(commGross) || 0) * 100));
      const deductionMinor = Math.max(0, Math.round((Number(commDeduction) || 0) * 100));
      const flatRateBps = Math.max(0, Math.min(10_000, Math.round((Number(commRatePct) || 0) * 100)));
      const res = await apiPostSimple<CommissionApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/commissions/calculate`,
        { grossAmountMinor: grossMinor, deductionMinor, flatRateBps }
      );
      if (res.error) throw new Error(res.error);
      setCommResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Commission split calculation failed");
    } finally {
      setBusy(false);
    }
  };

  const runSplitPayer = async () => {
    setBusy(true);
    try {
      const totalMinor = Math.max(0, Math.round((Number(splitTotal) || 0) * 100));
      const coverageBps = Math.max(0, Math.min(10_000, Math.round((Number(splitCoveragePct) || 0) * 100)));
      const deductibleMinor = Math.max(0, Math.round((Number(splitDeductible) || 0) * 100));
      const capNum = Number(splitCap);
      const primaryCapMinor =
        splitCap.trim() !== "" && Number.isFinite(capNum) && capNum >= 0
          ? Math.round(capNum * 100)
          : null;
      const res = await apiPostSimple<SplitPayerApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/billing/split-payer`,
        {
          totalMinor,
          rule: {
            primaryPayerId: "payer-primary",
            primaryPayerLabel: "Primary Coverage / Corporate",
            secondaryPayerId: "payer-client",
            secondaryPayerLabel: "Client Co-Pay",
            primaryCoverageBps: coverageBps,
            deductibleRemainingMinor: deductibleMinor,
            primaryCapMinor,
          },
        }
      );
      if (res.error) throw new Error(res.error);
      setSplitResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Split-payer calculation failed");
    } finally {
      setBusy(false);
    }
  };

  const runAssociation = async () => {
    setBusy(true);
    try {
      const year = new Date().getUTCFullYear();
      const res = await apiPostSimple<AssociationApiResponse>(
        `/businesses/${businessId}/reusable-capabilities/association/standing`,
        {
          member: {
            memberId: "mem-active-01",
            tierCode: "FELLOW",
            duesPaidThrough,
          },
          graceDays: 30,
          includeContinuingEd: true,
          cycleStartIso: `${year}-01-01T00:00:00.000Z`,
          cycleEndIso: `${year}-12-31T23:59:59.000Z`,
          requiredCredits: Math.max(0, Number(requiredCredits) || 0),
          continuingEdRecords: [
            {
              memberId: "mem-active-01",
              eventId: "symposium-annual-01",
              credits: Math.max(0, Number(earnedEventCredits) || 0),
              completedAt: `${year}-05-15T12:00:00.000Z`,
              category: "CME",
            },
            {
              memberId: "mem-active-01",
              eventId: "symposium-annual-01",
              credits: Math.max(0, Number(earnedEventCredits) || 0),
              completedAt: `${year}-05-15T12:00:00.000Z`,
              category: "CME",
            },
          ],
        }
      );
      if (res.error) throw new Error(res.error);
      setAssocResult(res.data ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Association standing check failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border/60 bg-card/50 p-5 space-y-4">
      <div>
        <h3 className="text-base font-semibold tracking-tight">
          Reusable Capability Engines Workbench
        </h3>
        <p className="text-xs text-muted-foreground">
          Run deterministic zero-AI operations engines live against your workspace API: FEFO lot expiry, UOM conversion, recall/PM cadences, credential-gated dispatch, commission splits, split-payer billing, and membership CE/CME standing.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-border/50 pb-3" role="tablist">
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "border border-border/60 bg-background/60 text-muted-foreground hover:text-foreground hover:bg-accent/40"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === "fefo" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
            <div className="text-xs font-semibold">FEFO Lot Allocation &amp; Expiry Quarantining</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-muted-foreground">
                SKU
                <input
                  value={fefoSku}
                  onChange={(e) => setFefoSku(e.target.value)}
                  className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
                />
              </label>
              <label className="text-[11px] text-muted-foreground">
                Requested Qty
                <input
                  type="number"
                  min={1}
                  value={fefoQty}
                  onChange={(e) => setFefoQty(e.target.value)}
                  className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runFefo()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Run FEFO Allocation
            </button>
            {fefoResult && (
              <div className="rounded-lg border border-border/50 bg-card/70 p-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Allocated / Requested</span>
                  <span className="font-semibold">
                    {fefoResult.allocation.allocatedQty} / {fefoResult.allocation.requestedQty}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Expired Lots Quarantined</span>
                  <span className="text-rose-400 font-medium">
                    {fefoResult.allocation.skippedExpiredLotIds.length}
                  </span>
                </div>
                <div className="pt-1 border-t border-border/40 space-y-1">
                  {fefoResult.allocation.allocations.map((line) => (
                    <div key={line.lotId} className="flex justify-between text-[11px]">
                      <span className="font-mono">{line.lotNumber}</span>
                      <span>
                        {line.quantityAllocated} {line.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
            <div className="text-xs font-semibold">Multi-Hop UOM Conversion (CASE → BOX → EACH)</div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[11px] text-muted-foreground">
                Quantity
                <input
                  type="number"
                  min={1}
                  value={uomQty}
                  onChange={(e) => setUomQty(e.target.value)}
                  className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
                />
              </label>
              <label className="text-[11px] text-muted-foreground">
                From
                <select
                  value={uomFrom}
                  onChange={(e) => setUomFrom(e.target.value)}
                  className="mt-1 w-full h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground"
                >
                  <option value="CASE">CASE</option>
                  <option value="BOX">BOX</option>
                  <option value="EACH">EACH</option>
                </select>
              </label>
              <label className="text-[11px] text-muted-foreground">
                To
                <select
                  value={uomTo}
                  onChange={(e) => setUomTo(e.target.value)}
                  className="mt-1 w-full h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground"
                >
                  <option value="EACH">EACH</option>
                  <option value="BOX">BOX</option>
                  <option value="CASE">CASE</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runUom()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Convert Units
            </button>
            {uomResult && (
              <div className="rounded-lg border border-border/50 bg-card/70 p-3 text-xs space-y-1">
                <div className="font-semibold text-emerald-400">
                  {uomResult.inputQty} {uomResult.fromUnit} = {uomResult.convertedQty} {uomResult.toUnit}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Path: {uomResult.path.join(" → ")} (factor ×{uomResult.factor})
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "cadence" && (
        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-[11px] text-muted-foreground">
              Cadence Type
              <select
                value={cadenceKind}
                onChange={(e) => setCadenceKind(e.target.value as typeof cadenceKind)}
                className="mt-1 w-full h-8 px-2 rounded-md border border-border bg-background text-xs text-foreground"
              >
                <option value="RECALL">Recall / Check-In</option>
                <option value="PREVENTIVE_MAINTENANCE">Preventive Maintenance (PM)</option>
                <option value="CALIBRATION">Equipment Calibration</option>
                <option value="CLIENT_REBOOKING">Client Rebooking</option>
                <option value="MEMBERSHIP_RENEWAL">Membership Renewal</option>
              </select>
            </label>
            <label className="text-[11px] text-muted-foreground">
              Interval (days)
              <input
                type="number"
                value={cadenceInterval}
                onChange={(e) => setCadenceInterval(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Lead Notice (days)
              <input
                type="number"
                value={cadenceLead}
                onChange={(e) => setCadenceLead(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runCadence()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            Evaluate Cadence Queue
          </button>
          {cadenceResult && (
            <div className="space-y-1.5">
              {cadenceResult.actions.map((a) => (
                <div
                  key={a.recordId}
                  className="flex items-center justify-between rounded-lg border border-border/40 bg-card/60 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium">{a.subjectLabel}</div>
                    <div className="text-[11px] text-muted-foreground">
                      Due: {a.dueAt.slice(0, 10)} ({a.daysUntilDue}d)
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                      a.urgency === "OVERDUE"
                        ? "bg-rose-500/15 text-rose-400"
                        : a.urgency === "DUE"
                        ? "bg-amber-500/15 text-amber-400"
                        : "bg-sky-500/15 text-sky-400"
                    }`}
                  >
                    {a.urgency}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "dispatch" && (
        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-[11px] text-muted-foreground flex-1 min-w-[200px]">
              Required License / Credential Code
              <input
                value={requiredCredCode}
                onChange={(e) => setRequiredCredCode(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDispatch()}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              Run Credential Gate &amp; Dispatch
            </button>
          </div>
          {dispatchResult && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="font-semibold text-emerald-400 mb-1">
                  Assigned Jobs ({dispatchResult.schedule.assignments.length})
                </div>
                {dispatchResult.schedule.assignments.map((a) => (
                  <div key={a.jobId} className="text-[11px]">
                    {a.jobId} → <span className="font-mono">{a.workerId}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3">
                <div className="font-semibold text-rose-400 mb-1">
                  Blocked Staff ({dispatchResult.excludedWorkers.length})
                </div>
                {dispatchResult.excludedWorkers.map((w) => (
                  <div key={w.workerId} className="text-[11px]">
                    <span className="font-mono">{w.workerId}</span> blocked ({w.missingOrExpired.join(", ")})
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "commission" && (
        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-[11px] text-muted-foreground">
              Gross Service ($)
              <input
                type="number"
                step="0.01"
                value={commGross}
                onChange={(e) => setCommGross(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Product / Chair Deduction ($)
              <input
                type="number"
                step="0.01"
                value={commDeduction}
                onChange={(e) => setCommDeduction(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Provider Rate (%)
              <input
                type="number"
                step="0.5"
                value={commRatePct}
                onChange={(e) => setCommRatePct(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runCommission()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            Calculate Exact Split
          </button>
          {commResult && (
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg border border-border/50 bg-card/70 p-3">
                <div className="text-[10px] text-muted-foreground uppercase">Commissionable</div>
                <div className="text-sm font-semibold">{formatMoney(commResult.commissionableMinor)}</div>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="text-[10px] text-emerald-400 uppercase">Provider Payout</div>
                <div className="text-sm font-semibold">{formatMoney(commResult.providerPayoutMinor)}</div>
              </div>
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/5 p-3">
                <div className="text-[10px] text-sky-400 uppercase">House Share</div>
                <div className="text-sm font-semibold">{formatMoney(commResult.houseShareMinor)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "split_payer" && (
        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <label className="text-[11px] text-muted-foreground">
              Invoice Total ($)
              <input
                type="number"
                step="0.01"
                value={splitTotal}
                onChange={(e) => setSplitTotal(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Primary Coverage (%)
              <input
                type="number"
                value={splitCoveragePct}
                onChange={(e) => setSplitCoveragePct(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Deductible Remaining ($)
              <input
                type="number"
                step="0.01"
                value={splitDeductible}
                onChange={(e) => setSplitDeductible(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Coverage Cap ($)
              <input
                type="number"
                step="0.01"
                value={splitCap}
                onChange={(e) => setSplitCap(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runSplitPayer()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            Calculate Split-Payer Invoice
          </button>
          {splitResult && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="rounded-lg border border-border/50 bg-card/70 p-3">
                <div className="text-[10px] text-muted-foreground uppercase">Deductible Applied</div>
                <div className="text-sm font-semibold">
                  {formatMoney(splitResult.deductibleAppliedMinor)}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
                <div className="text-[10px] text-emerald-400 uppercase">Primary Payer Share</div>
                <div className="text-sm font-semibold">
                  {formatMoney(splitResult.primaryShareMinor)}
                </div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="text-[10px] text-amber-400 uppercase">Client Co-Pay</div>
                <div className="text-sm font-semibold">
                  {formatMoney(splitResult.secondaryShareMinor)}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === "membership" && (
        <div className="rounded-xl border border-border/50 bg-background/50 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-[11px] text-muted-foreground">
              Dues Paid Through
              <input
                type="date"
                value={duesPaidThrough}
                onChange={(e) => setDuesPaidThrough(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Annual CE/CME Target Credits
              <input
                type="number"
                value={requiredCredits}
                onChange={(e) => setRequiredCredits(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
            <label className="text-[11px] text-muted-foreground">
              Symposium Credits Earned (Deduplicated)
              <input
                type="number"
                value={earnedEventCredits}
                onChange={(e) => setEarnedEventCredits(e.target.value)}
                className="mt-1 w-full h-8 px-2.5 rounded-md border border-border bg-background text-xs text-foreground"
              />
            </label>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void runAssociation()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs font-medium disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            Evaluate Standing &amp; CE/CME
          </button>
          {assocResult && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border/50 bg-card/70 p-3 space-y-1">
                <div className="font-semibold">
                  Standing:{" "}
                  <span className="text-emerald-400">{assocResult.standing.standing}</span>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Tier: {assocResult.standing.tierCode} · Voting Eligible:{" "}
                  {assocResult.standing.votingEligible ? "Yes" : "No"}
                </div>
              </div>
              {assocResult.continuingEducation && (
                <div className="rounded-lg border border-border/50 bg-card/70 p-3 space-y-1">
                  <div className="font-semibold">
                    CE/CME: {assocResult.continuingEducation.earnedCredits} /{" "}
                    {assocResult.continuingEducation.requiredCredits} credits
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Deduplicated Events Counted: {assocResult.continuingEducation.eventsCounted} ·{" "}
                    {assocResult.continuingEducation.compliant
                      ? "Compliant"
                      : `Shortfall: ${assocResult.continuingEducation.shortfallCredits}`}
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
