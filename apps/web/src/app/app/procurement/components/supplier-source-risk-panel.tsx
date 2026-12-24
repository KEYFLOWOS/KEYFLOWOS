"use client";

import { useCallback, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Coins,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { apiGet } from "@/lib/api";

export type SourceRiskLevel = "critical" | "high" | "medium" | "low" | "none";

export interface SourceRiskSignalDto {
  type: string;
  severity: SourceRiskLevel;
  message: string;
  detail?: string;
}

export interface ProductSourceRiskDto {
  productId: string;
  productName: string;
  riskLevel: SourceRiskLevel;
  riskScore: number;
  signals: SourceRiskSignalDto[];
  supplierCount: number;
  hasBackupSource: boolean;
  avgLeadTimeDays: number | null;
}

export interface SourceRiskReportDto {
  businessId: string;
  totalProducts: number;
  productsAtRisk: number;
  riskDistribution: Record<SourceRiskLevel, number>;
  products: ProductSourceRiskDto[];
}

export interface LandedCostBreakdownDto {
  productId: string;
  productName: string;
  sourceCost: number;
  shippingEstimate: number;
  dutiesEstimate: number;
  packagingCost: number;
  transactionCost: number;
  landedCostEstimate: number;
  currency: string;
  hasSourceLinks: boolean;
  sourceCount: number;
  breakdown: {
    sourceCostPct: number;
    shippingPct: number;
    dutiesPct: number;
    packagingPct: number;
    transactionPct: number;
  };
}

export interface SupplierSourceRiskPanelProps {
  businessId: string;
}

const RISK_STYLE: Record<SourceRiskLevel, string> = {
  critical: "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300",
  high: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300",
  medium: "border-yellow-500/30 bg-yellow-500/15 text-yellow-700 dark:text-yellow-300",
  low: "border-blue-500/30 bg-blue-500/15 text-blue-700 dark:text-blue-300",
  none: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};

function formatAmount(amount: number, currency: string): string {
  const safeCurrency = (currency || "TTD").trim().toUpperCase();
  const safeNum = Number.isFinite(amount) ? amount : 0;
  return `${safeCurrency} ${safeNum.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SupplierSourceRiskPanel({ businessId }: SupplierSourceRiskPanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"source-risk" | "landed-costs">("source-risk");
  const [loading, setLoading] = useState(false);

  const [riskReport, setRiskReport] = useState<SourceRiskReportDto | null>(null);
  const [riskError, setRiskError] = useState<string | null>(null);

  const [landedCosts, setLandedCosts] = useState<LandedCostBreakdownDto[] | null>(null);
  const [landedError, setLandedError] = useState<string | null>(null);

  const loadIntelligence = useCallback(async () => {
    setLoading(true);
    setRiskError(null);
    setLandedError(null);

    const encodedBiz = encodeURIComponent(businessId);
    const [riskRes, landedRes] = await Promise.all([
      apiGet<SourceRiskReportDto>(`/commerce/businesses/${encodedBiz}/insights/source-risk`),
      apiGet<LandedCostBreakdownDto[]>(`/commerce/businesses/${encodedBiz}/insights/landed-costs`),
    ]);

    if (riskRes.error || !riskRes.data) {
      setRiskReport(null);
      setRiskError(riskRes.error ?? "Unable to load supplier source-risk insights.");
    } else {
      setRiskReport(riskRes.data);
    }

    if (landedRes.error || !Array.isArray(landedRes.data)) {
      setLandedCosts(null);
      setLandedError(landedRes.error ?? "Unable to load landed-cost intelligence.");
    } else {
      setLandedCosts(landedRes.data);
    }

    setLoading(false);
  }, [businessId]);

  const handleToggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && !riskReport && !landedCosts && !loading) {
      void loadIntelligence();
    }
  };

  return (
    <section
      aria-label="Supplier source risk and landed cost intelligence"
      className="rounded-xl border border-border bg-card shadow-xs"
    >
      <button
        type="button"
        data-testid="supplier-risk-toggle"
        aria-expanded={expanded}
        onClick={handleToggle}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 min-h-[44px]"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <ShieldAlert className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">
                Supplier Risk Radar &amp; Landed-Cost Engine
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" />
                Deterministic · 0 LLM calls
              </span>
            </div>
            <p className="text-xs text-muted-foreground truncate">
              Inspect single-supplier dependency, lead-time risk, and full customs/shipping landed costs.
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
        <div className="border-t border-border p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="Procurement intelligence views" className="inline-flex rounded-lg border border-border bg-muted/40 p-1 gap-1">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "source-risk"}
                onClick={() => setActiveTab("source-risk")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors min-h-[34px] ${
                  activeTab === "source-risk"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Source Risk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "landed-costs"}
                onClick={() => setActiveTab("landed-costs")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors min-h-[34px] ${
                  activeTab === "landed-costs"
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Coins className="h-3.5 w-3.5" />
                Landed Costs
              </button>
            </div>

            <button
              type="button"
              onClick={() => void loadIntelligence()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50 min-h-[36px]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {loading ? "Refreshing…" : "Refresh Analysis"}
            </button>
          </div>

          {activeTab === "source-risk" && (
            <div className="space-y-3" data-testid="source-risk-tab-panel">
              {riskError && (
                <div
                  role="alert"
                  data-testid="source-risk-error"
                  className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{riskError}</span>
                </div>
              )}

              {riskReport && (
                <div className="space-y-3" data-testid="source-risk-summary">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg border border-border bg-background/60 p-2.5">
                      <div className="text-[11px] text-muted-foreground">Products Evaluated</div>
                      <div className="text-lg font-semibold tabular-nums">{riskReport.totalProducts}</div>
                    </div>
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
                      <div className="text-[11px] text-muted-foreground">Products at Risk</div>
                      <div className="text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                        {riskReport.productsAtRisk}
                      </div>
                    </div>
                    <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-2.5">
                      <div className="text-[11px] text-muted-foreground">Critical Risk</div>
                      <div className="text-lg font-semibold tabular-nums text-red-700 dark:text-red-300">
                        {riskReport.riskDistribution?.critical ?? 0}
                      </div>
                    </div>
                    <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-2.5">
                      <div className="text-[11px] text-muted-foreground">High Risk</div>
                      <div className="text-lg font-semibold tabular-nums text-yellow-700 dark:text-yellow-300">
                        {riskReport.riskDistribution?.high ?? 0}
                      </div>
                    </div>
                  </div>

                  {riskReport.products.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No supplier concentration or lead-time risks detected across your catalog.
                    </p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {riskReport.products.slice(0, 8).map((prod) => (
                        <li key={prod.productId} className="p-3 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-medium">{prod.productName}</span>
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${RISK_STYLE[prod.riskLevel]}`}
                              >
                                {prod.riskLevel} · {prod.riskScore}/100
                              </span>
                            </div>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {prod.supplierCount} supplier{prod.supplierCount === 1 ? "" : "s"}
                              {prod.avgLeadTimeDays !== null ? ` · ${prod.avgLeadTimeDays}d avg lead` : ""}
                              {prod.hasBackupSource ? " · backup ready" : " · no backup"}
                            </span>
                          </div>
                          {prod.signals[0] && (
                            <p className="text-xs text-muted-foreground">{prod.signals[0].message}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === "landed-costs" && (
            <div className="space-y-3" data-testid="landed-costs-tab-panel">
              {landedError && (
                <div
                  role="alert"
                  data-testid="landed-costs-error"
                  className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
                >
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{landedError}</span>
                </div>
              )}

              {landedCosts && (
                landedCosts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No catalog products found for landed-cost modeling yet.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-border" data-testid="landed-costs-table">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 font-medium">Product</th>
                          <th className="px-3 py-2 font-medium text-right">Source</th>
                          <th className="px-3 py-2 font-medium text-right">Shipping</th>
                          <th className="px-3 py-2 font-medium text-right">Duties</th>
                          <th className="px-3 py-2 font-medium text-right">Total Landed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {landedCosts.slice(0, 10).map((item) => (
                          <tr key={item.productId}>
                            <td className="px-3 py-2 font-medium">
                              <div>{item.productName}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {item.hasSourceLinks ? `${item.sourceCount} active source(s)` : "No supplier link"}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatAmount(item.sourceCost, item.currency)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatAmount(item.shippingEstimate, item.currency)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums">
                              {formatAmount(item.dutiesEstimate, item.currency)}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums">
                              {formatAmount(item.landedCostEstimate, item.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
