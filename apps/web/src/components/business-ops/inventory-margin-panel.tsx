"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Boxes, Loader2, PackagePlus, TrendingUp } from "lucide-react";
import { fetchProducts } from "@/lib/client/crm-contacts";
import { getBusinessById } from "@/lib/client/quotes-identity-services";
import { formatCurrencyShort } from "@/lib/currency";
import {
  analyzeCatalogMarginAndReorder,
  type InventorySkuInput,
} from "@/lib/business-ops/legal-inventory-inbox-engine";

interface InventoryMarginPanelProps {
  businessId: string | null;
}

export function InventoryMarginPanel({ businessId }: InventoryMarginPanelProps) {
  const [skus, setSkus] = useState<InventorySkuInput[]>([]);
  const [currency, setCurrency] = useState<string>("USD");
  const [loadedBusinessId, setLoadedBusinessId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loading = Boolean(businessId && loadedBusinessId !== businessId);

  useEffect(() => {
    if (!businessId) return;
    let cancelled = false;
    void Promise.all([
      fetchProducts(businessId).catch((err) => ({ data: null, error: err instanceof Error ? err.message : "Failed to load catalog" })),
      getBusinessById(businessId).catch(() => ({ data: null })),
    ]).then(([res, bizRes]) => {
      if (cancelled) return;
      if (bizRes?.data?.currency) {
        setCurrency(bizRes.data.currency);
      }
      if ("error" in res && res.error && !Array.isArray(res.data)) {
        setLoadError(res.error);
        setSkus([]);
        setLoadedBusinessId(businessId);
        return;
      }
      setLoadError(null);
      const products = Array.isArray(res.data) ? res.data : [];
      const mapped: InventorySkuInput[] = products.slice(0, 24).map((p) => {
        const rawPrice = Number(p.price ?? 0);
        const priceCents = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice * 100) : 0;
        const meta = p as unknown as {
          costPrice?: number | null;
          unitCost?: number | null;
          stockQuantity?: number | null;
          stock?: number | null;
          leadTimeDays?: number | null;
        };
        const rawCost = Number(meta.costPrice ?? meta.unitCost ?? 0);
        const costCents = Number.isFinite(rawCost) && rawCost >= 0 ? Math.round(rawCost * 100) : 0;
        const rawStock = Number(meta.stockQuantity ?? meta.stock ?? 0);
        const stockOnHand = Number.isFinite(rawStock) && rawStock >= 0 ? Math.floor(rawStock) : 0;
        const leadDays = Number.isFinite(Number(meta.leadTimeDays)) && Number(meta.leadTimeDays) > 0
          ? Math.floor(Number(meta.leadTimeDays))
          : 7;
        return {
          id: p.id,
          name: p.name,
          category: p.category || "PRODUCT",
          unitPriceCents: priceCents,
          unitCostCents: costCents,
          stockOnHand,
          monthlyUnitDemand: 1,
          leadTimeDays: leadDays,
        };
      });
      setSkus(mapped);
      setLoadedBusinessId(businessId);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId]);

  const effectiveSkus = useMemo(() => (businessId ? skus : []), [businessId, skus]);
  const analysis = useMemo(() => analyzeCatalogMarginAndReorder(effectiveSkus), [effectiveSkus]);
  const fmtMoney = (cents: number) => formatCurrencyShort(cents / 100, currency);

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
              Wilson EOQ, Reorder Point &amp; Margin Optimizer · Live Catalog ({skus.length})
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
              {skus.length > 0 ? `${(analysis.averageMarginBps / 100).toFixed(1)}%` : "—"}
            </div>
          </div>
          <div className="rounded-xl border border-white/[0.07] bg-black/45 p-3">
            <div className="text-[10.5px] uppercase text-white/50">EOQ Reorder Capital</div>
            <div className="mt-1 text-2xl font-bold text-orange-300 tabular-nums">
              {fmtMoney(analysis.totalReorderCapitalCents)}
            </div>
          </div>
        </div>
      </section>

      {loading ? (
        <div className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-6 flex items-center justify-center gap-2 text-xs text-white/65">
          <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-hidden="true" />
          <span>Loading live catalog products…</span>
        </div>
      ) : loadError ? (
        <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          {loadError}
        </div>
      ) : analysis.skus.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.09] bg-[#090d16]/90 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-white">No catalog products recorded yet</p>
          <p className="text-xs text-white/55">
            Add real products in your store catalog to compute Wilson EOQ, reorder points, and exact-cent gross margins.
          </p>
        </div>
      ) : (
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
                    Sell {fmtMoney(sku.unitPriceCents)} · Margin{" "}
                    <span className="text-teal-300 font-mono">{(sku.grossMarginBps / 100).toFixed(1)}%</span> · ROP{" "}
                    <span className="font-mono text-white">{sku.reorderPointUnits}</span> · Optimal EOQ{" "}
                    <span className="font-mono text-orange-300">{sku.eoqUnits} units</span>
                  </div>
                </div>

                {sku.recommendedOrderUnits > 0 && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl border border-orange-400/35 bg-orange-500/12 px-3 py-1.5 text-xs font-semibold text-orange-200">
                    <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Reorder {sku.recommendedOrderUnits} ({fmtMoney(sku.recommendedOrderCostCents)})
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
                  <span className="text-[10.5px] text-white/55">Unit Cost ({currency})</span>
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
      )}
    </div>
  );
}
