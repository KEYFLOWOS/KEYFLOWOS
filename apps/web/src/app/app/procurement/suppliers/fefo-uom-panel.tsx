"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  ShieldAlert,
} from "lucide-react";
import {
  allocateLotsFefo,
  convertUom,
  scanLotExpiryAlerts,
  type InventoryLotRecord,
  type UomConversionRule,
} from "@keyflow/shared";

const FIXED_AS_OF = new Date("2026-12-23T00:00:00Z");

const SAMPLE_LOTS: readonly InventoryLotRecord[] = [
  {
    lotId: "lot-exp-01",
    sku: "BAT-312-PACK",
    lotNumber: "L-2025-EXPIRED",
    quantityAvailable: 40,
    unit: "pack",
    expiresAt: "2026-12-01T00:00:00Z",
    receivedAt: "2025-06-01T00:00:00Z",
  },
  {
    lotId: "lot-crit-02",
    sku: "BAT-312-PACK",
    lotNumber: "L-2026-SOON",
    quantityAvailable: 15,
    unit: "pack",
    expiresAt: "2027-01-02T00:00:00Z",
    receivedAt: "2026-07-01T00:00:00Z",
  },
  {
    lotId: "lot-warn-03",
    sku: "BAT-312-PACK",
    lotNumber: "L-2027-FEB",
    quantityAvailable: 25,
    unit: "pack",
    expiresAt: "2027-02-05T00:00:00Z",
    receivedAt: "2026-09-01T00:00:00Z",
  },
  {
    lotId: "lot-long-04",
    sku: "BAT-312-PACK",
    lotNumber: "L-2028-FRESH",
    quantityAvailable: 60,
    unit: "pack",
    expiresAt: "2028-06-01T00:00:00Z",
    receivedAt: "2026-11-15T00:00:00Z",
  },
];

const DEFAULT_UOM_RULES: readonly UomConversionRule[] = [
  { fromUnit: "pallet", toUnit: "case", factor: 20 },
  { fromUnit: "case", toUnit: "box", factor: 10 },
  { fromUnit: "box", toUnit: "pack", factor: 4 },
  { fromUnit: "pack", toUnit: "unit", factor: 6 },
];

const UOM_UNITS = ["pallet", "case", "box", "pack", "unit"] as const;

export function FefoUomPanel() {
  const [expanded, setExpanded] = useState(false);
  const [requestedQty, setRequestedQty] = useState("30");
  const [uomQty, setUomQty] = useState("2");
  const [fromUnit, setFromUnit] = useState<string>("case");
  const [toUnit, setToUnit] = useState<string>("unit");

  const fefoResult = useMemo(() => {
    const qty = Math.max(0, Number.isFinite(Number(requestedQty)) ? Number(requestedQty) : 0);
    return allocateLotsFefo(SAMPLE_LOTS, "BAT-312-PACK", qty, FIXED_AS_OF);
  }, [requestedQty]);

  const expiryAlerts = useMemo(
    () =>
      scanLotExpiryAlerts(SAMPLE_LOTS, FIXED_AS_OF, {
        warningDays: 60,
        criticalDays: 14,
      }),
    [],
  );

  const uomResult = useMemo(() => {
    const qty = Number.isFinite(Number(uomQty)) ? Number(uomQty) : 0;
    try {
      return {
        ok: true as const,
        data: convertUom(qty, fromUnit, toUnit, DEFAULT_UOM_RULES),
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : "Conversion failed",
      };
    }
  }, [uomQty, fromUnit, toUnit]);

  return (
    <section
      aria-label="Deterministic FEFO Lot Expiry and UOM Panel"
      className="mt-5 rounded-xl border border-border/50 bg-card/50"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left hover:bg-muted/20 transition-colors rounded-xl"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-orange-500 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground truncate">
              FEFO Lot Allocation, Expiry Scanner &amp; Pack-Unit Converter
            </div>
            <div className="text-[11px] text-muted-foreground">
              First-Expired-First-Out guard (never allocates expired lots) · BFS UoM math · 0 LLM calls
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 pt-2 border-t border-border/40 space-y-5">
          {/* FEFO Lot Allocator */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-foreground">
                  FEFO Lot Allocation (SKU: BAT-312-PACK)
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Allocates earliest non-expired lot first and skips expired stock automatically.
                </div>
              </div>
              <div className="w-40 space-y-1">
                <label htmlFor="fefo-request-qty" className="block text-[11px] text-muted-foreground">
                  Requested Qty (packs)
                </label>
                <input
                  id="fefo-request-qty"
                  type="number"
                  min={0}
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              {fefoResult.fulfilled ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  Fulfilled: {fefoResult.allocatedQty}/{fefoResult.requestedQty} packs
                </span>
              ) : (
                <span
                  role="alert"
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-semibold"
                >
                  <AlertTriangle className="w-3 h-3" />
                  Shortfall: {fefoResult.shortfallQty} packs (allocated {fefoResult.allocatedQty})
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-red-500/25 bg-red-500/10 text-red-600 dark:text-red-400">
                <ShieldAlert className="w-3 h-3" />
                Skipped Expired Lots: {fefoResult.skippedExpiredLotIds.length}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-border/60 bg-muted/30 text-muted-foreground">
                0 LLM calls
              </span>
            </div>

            {fefoResult.allocations.length > 0 && (
              <ol aria-label="FEFO Allocations" className="space-y-1.5 text-xs">
                {fefoResult.allocations.map((line) => (
                  <li
                    key={line.lotId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-background/70 px-3 py-2"
                  >
                    <span className="font-medium text-foreground">
                      {line.lotNumber} · {line.quantityAllocated} {line.unit}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      Expires: {line.expiresAt ? line.expiresAt.slice(0, 10) : "Non-expiring"}
                    </span>
                  </li>
                ))}
              </ol>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-foreground/90">
                Expiry Risk Alerts ({expiryAlerts.length})
              </div>
              <ul aria-label="Lot Expiry Alerts" className="space-y-1 text-xs">
                {expiryAlerts.map((alert) => (
                  <li
                    key={alert.lotId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/40 bg-background/50 px-2.5 py-1.5"
                  >
                    <span>
                      <strong>{alert.lotNumber}</strong> ({alert.quantityAvailable} {alert.unit})
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        alert.severity === "EXPIRED"
                          ? "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400"
                          : alert.severity === "CRITICAL"
                            ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                            : "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400"
                      }`}
                    >
                      {alert.severity} ({alert.daysUntilExpiry}d)
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Multi-hop UoM Converter */}
          <div className="rounded-lg border border-border/50 bg-background/50 p-3 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <ArrowRightLeft className="w-3.5 h-3.5 text-indigo-500" />
              Supplier Pack Unit-of-Measure Converter
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label htmlFor="uom-qty" className="block text-[11px] text-muted-foreground">
                  Quantity
                </label>
                <input
                  id="uom-qty"
                  type="number"
                  value={uomQty}
                  onChange={(e) => setUomQty(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="uom-from" className="block text-[11px] text-muted-foreground">
                  From Unit
                </label>
                <select
                  id="uom-from"
                  value={fromUnit}
                  onChange={(e) => setFromUnit(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                >
                  {UOM_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="uom-to" className="block text-[11px] text-muted-foreground">
                  To Unit
                </label>
                <select
                  id="uom-to"
                  value={toUnit}
                  onChange={(e) => setToUnit(e.target.value)}
                  className="w-full rounded-md border border-border/60 bg-background px-2 py-1 text-xs"
                >
                  {UOM_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {uomResult.ok ? (
              <div className="text-xs text-foreground/90">
                Result:{" "}
                <strong>
                  {uomResult.data.inputQty} {uomResult.data.fromUnit} ={" "}
                  {uomResult.data.convertedQty} {uomResult.data.toUnit}
                </strong>{" "}
                <span className="text-[11px] text-muted-foreground">
                  (path: {uomResult.data.path.join(" → ")})
                </span>
              </div>
            ) : (
              <div className="text-xs text-red-500">{uomResult.error}</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
