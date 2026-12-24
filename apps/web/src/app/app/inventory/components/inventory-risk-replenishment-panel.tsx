"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Calculator,
  ChevronDown,
  ChevronUp,
  PackageSearch,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { calculateEoqReorder, forecastHoltLinear } from "@keyflow/shared";
import { apiGet } from "@/lib/api";

export interface InventoryRiskSignalDto {
  type: "out_of_stock" | "low_stock" | "unverified_supplier_inventory" | "no_inventory_tracked";
  severity: "critical" | "high" | "medium" | "low";
  message: string;
  detail?: string;
  warehouseId?: string;
  warehouseName?: string;
  currentQty?: number;
  reorderAt?: number;
}

export interface ProductInventoryRiskDto {
  productId: string;
  productName: string;
  inventoryMode: string | null;
  fulfillmentModel: string | null;
  totalQty: number;
  reservedQty: number;
  availableQty: number;
  hasReorderThreshold: boolean;
  signals: InventoryRiskSignalDto[];
  riskLevel: "critical" | "high" | "medium" | "low" | "none";
}

export interface InventoryRiskReportDto {
  businessId: string;
  totalProducts: number;
  outOfStockCount: number;
  lowStockCount: number;
  unverifiedCount: number;
  products: ProductInventoryRiskDto[];
}

export interface InventoryRiskReplenishmentPanelProps {
  businessId: string;
  procurementVisible?: boolean;
}

const RISK_BADGE_CLASS: Record<ProductInventoryRiskDto["riskLevel"], string> = {
  critical: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  high: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  medium: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-300 border-yellow-500/30",
  low: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  none: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
};

function parseDemandSeries(raw: string): { values: number[]; error: string | null } {
  const parts = raw
    .split(/[,\s]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    return { values: [], error: "Enter at least 2 monthly unit figures (comma-separated)." };
  }
  const values: number[] = [];
  for (const part of parts) {
    const n = Number(part);
    if (!Number.isFinite(n) || n < 0) {
      return { values: [], error: `"${part}" is not a valid non-negative unit count.` };
    }
    values.push(n);
  }
  return { values, error: null };
}

export function InventoryRiskReplenishmentPanel({
  businessId,
  procurementVisible = false,
}: InventoryRiskReplenishmentPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [loadingRisk, setLoadingRisk] = useState(false);
  const [riskError, setRiskError] = useState<string | null>(null);
  const [report, setReport] = useState<InventoryRiskReportDto | null>(null);

  // Engine E05 deterministic replenishment calculator inputs
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [availableQtyInput, setAvailableQtyInput] = useState<string>("4");
  const [demandSeriesInput, setDemandSeriesInput] = useState<string>("12, 14, 15, 18, 20, 22");
  const [orderingCostInput, setOrderingCostInput] = useState<string>("50");
  const [holdingCostInput, setHoldingCostInput] = useState<string>("5");
  const [leadTimeDaysInput, setLeadTimeDaysInput] = useState<string>("7");
  const [serviceLevelZ, setServiceLevelZ] = useState<string>("1.65");

  const loadRiskReport = useCallback(async () => {
    setLoadingRisk(true);
    setRiskError(null);
    const res = await apiGet<InventoryRiskReportDto>(
      `/commerce/businesses/${encodeURIComponent(businessId)}/insights/inventory-risk`,
    );
    if (res.error || !res.data) {
      setReport(null);
      setRiskError(res.error ?? "Unable to load live stock risk insights right now.");
      setLoadingRisk(false);
      return;
    }
    setReport(res.data);
    setLoadingRisk(false);
  }, [businessId]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !report && !loadingRisk) {
      void loadRiskReport();
    }
  };

  const handleSelectRiskProduct = (product: ProductInventoryRiskDto) => {
    setSelectedProductId(product.productId);
    setAvailableQtyInput(String(Math.max(0, product.availableQty)));
  };

  const eoqPlan = useMemo(() => {
    const parsed = parseDemandSeries(demandSeriesInput);
    if (parsed.error) return { error: parsed.error, data: null };

    const orderingCost = Number(orderingCostInput);
    const holdingCostPerUnit = Number(holdingCostInput);
    const leadTimeDays = Number(leadTimeDaysInput);
    const z = Number(serviceLevelZ);
    const availableQty = Number(availableQtyInput);

    if (!Number.isFinite(orderingCost) || orderingCost <= 0) {
      return { error: "Ordering cost must be greater than 0.", data: null };
    }
    if (!Number.isFinite(holdingCostPerUnit) || holdingCostPerUnit <= 0) {
      return { error: "Annual holding cost per unit must be greater than 0.", data: null };
    }
    if (!Number.isFinite(leadTimeDays) || leadTimeDays < 0) {
      return { error: "Supplier lead time must be 0 or more days.", data: null };
    }
    if (!Number.isFinite(availableQty) || availableQty < 0) {
      return { error: "Available stock must be 0 or more units.", data: null };
    }

    try {
      const holt = forecastHoltLinear(parsed.values, 1);
      const nextMonthForecast = Math.max(0, Number((holt.forecast[0] ?? 0).toFixed(2)));
      const avgMonthly = parsed.values.reduce((sum, v) => sum + v, 0) / parsed.values.length;
      const annualDemand = Math.max(0, Math.round(Math.max(nextMonthForecast, avgMonthly) * 12));
      const variance =
        parsed.values.reduce((acc, v) => acc + (v - avgMonthly) ** 2, 0) / parsed.values.length;
      const dailyDemandStdDev = Math.sqrt(variance) / Math.sqrt(30);

      const eoq = calculateEoqReorder({
        annualDemand,
        orderingCost,
        holdingCostPerUnit,
        leadTimeDays,
        dailyDemandStdDev,
        serviceLevelZ: Number.isFinite(z) && z >= 0 ? z : 1.65,
      });

      const shouldReorder = annualDemand > 0 && availableQty <= eoq.reorderPoint;
      const suggestedOrderQty = shouldReorder
        ? Math.max(eoq.economicOrderQuantity, eoq.reorderPoint - availableQty)
        : 0;

      return {
        error: null,
        data: {
          nextMonthForecast,
          annualDemand,
          eoq,
          shouldReorder,
          suggestedOrderQty,
        },
      };
    } catch (err) {
      return {
        error: err instanceof Error ? err.message : "Unable to calculate replenishment plan.",
        data: null,
      };
    }
  }, [
    demandSeriesInput,
    orderingCostInput,
    holdingCostInput,
    leadTimeDaysInput,
    serviceLevelZ,
    availableQtyInput,
  ]);

  const selectedProduct = report?.products.find((p) => p.productId === selectedProductId) ?? null;

  return (
    <section
      aria-label="Stock risk radar and E05 replenishment planner"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="inventory-risk-eoq-toggle"
        aria-expanded={expanded}
        onClick={handleToggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 min-h-[44px]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <PackageSearch className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Stock Risk Radar &amp; E05 Replenishment Planner
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Engine E05 · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Inspect live stockout/supplier risks and compute deterministic Holt + Wilson EOQ reorder points.
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>

      {expanded && (
        <div className="border-t border-border p-4 space-y-5">
          {/* 1. Live Server Inventory Risk Radar */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Live Stock Risk Radar</h2>
                <p className="text-xs text-muted-foreground">
                  Server-evaluated out-of-stock, low-stock, and stale supplier signals.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadRiskReport()}
                disabled={loadingRisk}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50 min-h-[36px]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingRisk ? "animate-spin" : ""}`} />
                {loadingRisk ? "Scanning…" : "Refresh Risk Scan"}
              </button>
            </div>

            {riskError && (
              <div
                role="alert"
                data-testid="inventory-risk-error"
                className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{riskError}</span>
              </div>
            )}

            {report && (
              <div className="space-y-3" data-testid="inventory-risk-summary">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <div className="rounded-lg border border-border bg-background/60 p-2.5">
                    <div className="text-[11px] text-muted-foreground">Catalog Checked</div>
                    <div className="text-lg font-semibold tabular-nums">{report.totalProducts}</div>
                  </div>
                  <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">Out of Stock</div>
                    <div className="text-lg font-semibold tabular-nums text-red-700 dark:text-red-300">
                      {report.outOfStockCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">Low Stock</div>
                    <div className="text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                      {report.lowStockCount}
                    </div>
                  </div>
                  <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-2.5">
                    <div className="text-[11px] text-muted-foreground">Unverified Supplier</div>
                    <div className="text-lg font-semibold tabular-nums text-yellow-700 dark:text-yellow-300">
                      {report.unverifiedCount}
                    </div>
                  </div>
                </div>

                {report.products.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No active inventory risk signals detected across your catalog.
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {report.products.slice(0, 8).map((prod) => (
                      <li
                        key={prod.productId}
                        className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium">{prod.productName}</span>
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${RISK_BADGE_CLASS[prod.riskLevel]}`}
                            >
                              {prod.riskLevel}
                            </span>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              Available: {prod.availableQty} (Reserved: {prod.reservedQty})
                            </span>
                          </div>
                          {prod.signals[0] && (
                            <p className="text-xs text-muted-foreground">{prod.signals[0].message}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectRiskProduct(prod)}
                          className="shrink-0 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted min-h-[36px]"
                        >
                          Load in EOQ Planner
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* 2. Deterministic E05 Holt + Wilson EOQ Replenishment Calculator */}
          <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-primary" />
                <h3 className="text-sm font-semibold">
                  Deterministic Reorder Calculator
                  {selectedProduct ? ` — ${selectedProduct.productName}` : ""}
                </h3>
              </div>
              <span className="text-[11px] font-medium text-muted-foreground">
                Advisory only · Owner approves every supplier order
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="space-y-1 text-xs">
                <span className="font-medium">Monthly demand series (units)</span>
                <input
                  type="text"
                  aria-label="Monthly demand series"
                  value={demandSeriesInput}
                  onChange={(e) => setDemandSeriesInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  placeholder="12, 14, 15, 18, 20, 22"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium">Available stock (units)</span>
                <input
                  type="number"
                  min={0}
                  aria-label="Available stock units"
                  value={availableQtyInput}
                  onChange={(e) => setAvailableQtyInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium">Supplier lead time (days)</span>
                <input
                  type="number"
                  min={0}
                  aria-label="Supplier lead time days"
                  value={leadTimeDaysInput}
                  onChange={(e) => setLeadTimeDaysInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium">Fixed cost per order</span>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  aria-label="Fixed cost per order"
                  value={orderingCostInput}
                  onChange={(e) => setOrderingCostInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium">Annual holding cost / unit</span>
                <input
                  type="number"
                  min={0.01}
                  step="any"
                  aria-label="Annual holding cost per unit"
                  value={holdingCostInput}
                  onChange={(e) => setHoldingCostInput(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-medium">Service level target</span>
                <select
                  aria-label="Service level target"
                  value={serviceLevelZ}
                  onChange={(e) => setServiceLevelZ(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                >
                  <option value="1.28">90% (Z = 1.28)</option>
                  <option value="1.65">95% (Z = 1.65)</option>
                  <option value="2.33">99% (Z = 2.33)</option>
                </select>
              </label>
            </div>

            {eoqPlan.error ? (
              <div
                role="alert"
                data-testid="eoq-validation-error"
                className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-200"
              >
                {eoqPlan.error}
              </div>
            ) : (
              eoqPlan.data && (
                <div className="space-y-3" data-testid="eoq-plan-output">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <div className="rounded-md border border-border bg-background p-2.5">
                      <div className="text-[11px] text-muted-foreground">Next-Month Holt</div>
                      <div className="text-base font-semibold tabular-nums">
                        {eoqPlan.data.nextMonthForecast} units
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2.5">
                      <div className="text-[11px] text-muted-foreground">Wilson EOQ</div>
                      <div className="text-base font-semibold tabular-nums">
                        {eoqPlan.data.eoq.economicOrderQuantity} units
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2.5">
                      <div className="text-[11px] text-muted-foreground">Safety Stock</div>
                      <div className="text-base font-semibold tabular-nums">
                        {eoqPlan.data.eoq.safetyStock} units
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2.5">
                      <div className="text-[11px] text-muted-foreground">Reorder Point</div>
                      <div className="text-base font-semibold tabular-nums">
                        {eoqPlan.data.eoq.reorderPoint} units
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background p-2.5">
                      <div className="text-[11px] text-muted-foreground">Status</div>
                      <div
                        className={`text-sm font-semibold ${
                          eoqPlan.data.shouldReorder
                            ? "text-amber-700 dark:text-amber-300"
                            : "text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {eoqPlan.data.shouldReorder
                          ? `Reorder ${eoqPlan.data.suggestedOrderQty} units`
                          : "Stock Sufficient"}
                      </div>
                    </div>
                  </div>

                  {procurementVisible && eoqPlan.data.shouldReorder && (
                    <div className="flex justify-end">
                      <Link
                        href="/app/procurement/new"
                        data-testid="eoq-procurement-link"
                        className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 min-h-[36px]"
                      >
                        Draft Supplier Requisition
                      </Link>
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </section>
  );
}
