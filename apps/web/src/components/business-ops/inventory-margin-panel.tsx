"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Boxes, PackagePlus, TrendingUp } from "lucide-react";
import { fetchProducts } from "@/lib/client/crm-contacts";
import {
  analyzeCatalogMarginAndReorder,
  type InventorySkuInput,
} from "@/lib/business-ops/legal-inventory-inbox-engine";

interface InventoryMarginPanelProps {
  businessId: string | null;
}

const SAMPLE_SKUS: InventorySkuInput[] = [
  {
    id: "sample-1",
    name: "Flagship Starter Bundle",
    category: "PRODUCT",
    unitPriceCents: 12_000,
    unitCostCents: 3_600,
    stockOnHand: 6,
    monthlyUnitDemand: 45,
    leadTimeDays: 10,
  },
  {
    id: "sample-2",
    name: "Standard Refill Pack",
    category: "PRODUCT",
    unitPriceCents: 4_500,
    unitCostCents: 1_800,
    stockOnHand: 42,
    monthlyUnitDemand: 60,
    leadTimeDays: 7,
  },
];

function fmtUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function InventoryMarginPanel({ businessId }: InventoryMarginPanelProps) {
  const [skus, setSkus] = useState<InventorySkuInput[]>(SAMPLE_SKUS);
  const [usingLiveCatalog, setUsingLiveCatalog] = useState(false);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void fetchProducts(businessId)
      .catch(() => ({ data: null }))
      .then((res) => {
        if (cancelled) return;
        const products = Array.isArray(res.data) ? res.data : [];
        if (products.length === 0) return;
        const mapped: InventorySkuInput[] = products.slice(0, 16).map((p, idx) => {
          const priceCents = Math.max(100, Math.round(Number(p.price ?? 50) * 100));
          const costCents = Math.round(priceCents * 0.38);
          return {
            id: p.id,
            name: p.name,
            category: p.category || "PRODUCT",
            unitPriceCents: priceCents,
            unitCostCents: costCents,
            stockOnHand: idx === 0 ? 5 : 24,
            monthlyUnitDemand: 30,
            leadTimeDays: 7,
          };
        });
        setSkus(mapped);
        setUsingLiveCatalog(true);
      });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const analysis = useMemo(() => analyzeCatalogMarginAndReorder(skus), [skus]);

  const updateSkuField = (id: string, field: "stockOnHand" | "unitCostCents" | "monthlyUnitDemand", val: number) => {
    setSkus((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: Math.max(0, val) } : s)));
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-orange-300">
              <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
              Wilson EOQ, Reorder Point &amp; Margin Optimizer · {usingLiveCatalog ? "Live Catalog" : "Interactive Model"}
            </span>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-white">
              Prevent Stockouts &amp; Protect Exact-Cent Gross Margins
            </h2>
          </div>
          <Link
            href="/app/store?tab=catalog"
            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-400/35 bg-teal-500/15 px-3 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-500/25 shrink-0"
          >
            <PackagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Manage Catalog</span>
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">Critical Stockouts (&le;7d)</div>
            <div className="mt-1 text-2xl font-bold text-rose-300 tabular-nums">{analysis.criticalCount}</div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">Avg Gross Margin</div>
            <div className="mt-1 text-2xl font-bold text-teal-300 tabular-nums">
              {(analysis.averageMarginBps / 100).toFixed(1)}%
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">EOQ Reorder Capital</div>
            <div className="mt-1 text-2xl font-bold text-orange-300 tabular-nums">
              {fmtUsd(analysis.totalReorderCapitalCents)}
            </div>
          </div>
        </div>
      </section>

      <div className="space-y-3">
        {analysis.skus.map((sku) => (
          <div
            key={sku.id}
            className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-white">{sku.name}</h3>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      sku.status === "stockout_critical"
                        ? "border border-rose-400/40 bg-rose-500/15 text-rose-200"
                        : sku.status === "reorder_soon"
                          ? "border border-amber-400/40 bg-amber-500/15 text-amber-200"
                          : sku.status === "margin_warning"
                            ? "border border-orange-400/40 bg-orange-500/15 text-orange-200"
                            : "border border-teal-400/35 bg-teal-500/15 text-teal-200"
                    }`}
                  >
                    {sku.status === "stockout_critical" && <AlertTriangle className="h-3 w-3" aria-hidden="true" />}
                    {sku.status === "stockout_critical"
                      ? `Stockout in ${sku.daysOfCover}d`
                      : sku.status === "reorder_soon"
                        ? "Hit Reorder Point"
                        : sku.status === "margin_warning"
                          ? "Margin < 30%"
                          : `${sku.daysOfCover}d cover`}
                  </span>
                </div>
                <div className="mt-0.5 text-xs text-white/55">
                  Sell {fmtUsd(sku.unitPriceCents)} · Margin{" "}
                  <span className="text-teal-300 font-mono">{(sku.grossMarginBps / 100).toFixed(1)}%</span> · ROP{" "}
                  <span className="font-mono text-white">{sku.reorderPointUnits}</span> · Optimal EOQ{" "}
                  <span className="font-mono text-orange-300">{sku.eoqUnits} units</span>
                </div>
              </div>

              {sku.recommendedOrderUnits > 0 && (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/35 bg-orange-500/12 px-3 py-1.5 text-xs font-semibold text-orange-200">
                  <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Reorder {sku.recommendedOrderUnits} ({fmtUsd(sku.recommendedOrderCostCents)})
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10.5px] text-white/55">Stock On Hand</span>
                <input
                  type="number"
                  min={0}
                  value={sku.stockOnHand}
                  onChange={(e) => updateSkuField(sku.id, "stockOnHand", Number(e.target.value) || 0)}
                  className="w-full rounded-lg border border-white/[0.12] bg-black/55 px-2.5 py-1.5 text-white tabular-nums focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-white/55">Monthly Units</span>
                <input
                  type="number"
                  min={1}
                  value={sku.monthlyUnitDemand}
                  onChange={(e) => updateSkuField(sku.id, "monthlyUnitDemand", Number(e.target.value) || 1)}
                  className="w-full rounded-lg border border-white/[0.12] bg-black/55 px-2.5 py-1.5 text-white tabular-nums focus:outline-none"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10.5px] text-white/55">Unit Cost ($)</span>
                <input
                  type="number"
                  min={0}
                  step="0.50"
                  value={(sku.unitCostCents / 100).toFixed(2)}
                  onChange={(e) => updateSkuField(sku.id, "unitCostCents", Math.round((Number(e.target.value) || 0) * 100))}
                  className="w-full rounded-lg border border-white/[0.12] bg-black/55 px-2.5 py-1.5 text-white tabular-nums focus:outline-none"
                />
              </label>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
