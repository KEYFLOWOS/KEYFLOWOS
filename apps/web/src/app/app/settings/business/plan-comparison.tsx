"use client";

import { Fragment } from "react";
import { Check, X, Crown, Zap, Star } from "lucide-react";
import {
  PLAN_FEATURES,
  PLAN_FEATURE_CATEGORIES,
  PLAN_TABLE,
  PLAN_TIERS,
  type PlanFeatureCategory,
  type PlanTier,
  type PlanTierValue,
} from "@/lib/plan-table";

interface PlanComparisonProps {
  currentPlan: PlanTier;
  currency: "TTD" | "USD";
  onSelectPlan: (plan: PlanTier) => void;
}

const PLAN_STYLE: Record<PlanTier, { icon: typeof Star; color: string }> = {
  FREE: { icon: Star, color: "text-muted-foreground" },
  FLOW: { icon: Zap, color: "text-amber-400" },
  KEYFLOW: { icon: Crown, color: "text-violet-400" },
};

/**
 * PLAN-TABLE (D-160, D-161): the grid is the plan table's feature registry
 * (lib/plan-table.ts PLAN_FEATURES, the copy of the server FEATURE_REGISTRY),
 * grouped by its categories. It used to be a hand-typed grid of its own with
 * other numbers (FREE 10 invoices, 20 bookings, 10 products) and features no
 * plan has (custom AI prompts, financial copilot, community support), while
 * KEY is off for v1.
 */
const GROUPS: { category: PlanFeatureCategory; label: string; rows: typeof PLAN_FEATURES }[] = (
  Object.keys(PLAN_FEATURE_CATEGORIES) as PlanFeatureCategory[]
)
  .map((category) => ({
    category,
    label: PLAN_FEATURE_CATEGORIES[category].label,
    rows: PLAN_FEATURES.filter((f) => f.category === category),
  }))
  .filter((g) => g.rows.length > 0);

function CellValue({ value }: { value: PlanTierValue }) {
  if (value === true) {
    return (
      <>
        <Check aria-hidden className="w-4 h-4 mx-auto" style={{ color: "hsl(var(--kf-success))" }} />
        <span className="sr-only">Included</span>
      </>
    );
  }
  if (value === false) {
    return (
      <>
        <X aria-hidden className="w-4 h-4 mx-auto text-muted-foreground/30" />
        <span className="sr-only">Not included</span>
      </>
    );
  }
  return <span className="text-xs font-medium">{String(value)}</span>;
}

export function PlanComparison({ currentPlan, currency, onSelectPlan }: PlanComparisonProps) {
  const currSymbol = currency === "TTD" ? "TT$" : "US$";

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto -mx-4 px-4">
        <table className="w-full min-w-[600px] text-sm">
          <thead>
            <tr>
              <th className="text-left py-3 px-2 w-[40%]" />
              {PLAN_TIERS.map((p) => {
                const plan = PLAN_TABLE[p];
                const style = PLAN_STYLE[p];
                const PIcon = style.icon;
                const isCurrent = p === currentPlan;
                return (
                  <th key={p} className="text-center py-3 px-2 w-[20%]">
                    <div className={`rounded-xl p-3 ${isCurrent ? "border-2 border-[hsl(var(--kf-accent1))]" : "border border-border/40"}`}>
                      <PIcon className={`w-5 h-5 mx-auto mb-1 ${style.color}`} />
                      <div className="font-bold">{plan.name}</div>
                      <div className="text-[10px] text-muted-foreground">{plan.tagline}</div>
                      <div className="mt-1">
                        <span className="text-lg font-bold">{currSymbol}{currency === "TTD" ? plan.priceTTD : plan.priceUSD}</span>
                        <span className="text-[10px] text-muted-foreground">/mo</span>
                      </div>
                      {isCurrent ? (
                        <div className="mt-2 text-[10px] px-2 py-1 rounded-full bg-muted/30 font-medium">Current Plan</div>
                      ) : (
                        <button
                          onClick={() => onSelectPlan(p)}
                          className="mt-2 text-[10px] px-3 py-1 rounded-full font-medium transition-all"
                          style={{
                            background: "hsl(var(--kf-accent1))",
                            color: "white",
                          }}
                        >
                          {p === "FREE" ? "Downgrade" : "Upgrade"}
                        </button>
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {GROUPS.map((group) => (
              <Fragment key={group.category}>
                <tr>
                  <td
                    colSpan={4}
                    className="py-2 px-2 text-xs font-semibold uppercase tracking-wider border-b border-border/30"
                    style={{ color: "hsl(var(--kf-accent1))" }}
                  >
                    {group.label}
                  </td>
                </tr>
                {group.rows.map((f) => (
                  <tr key={f.key} className="border-b border-border/10 hover:bg-muted/5">
                    <td className="py-2.5 px-2 text-xs text-muted-foreground">{f.label}</td>
                    {PLAN_TIERS.map((t) => (
                      <td key={t} className="py-2.5 px-2 text-center"><CellValue value={f.tiers[t]} /></td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
