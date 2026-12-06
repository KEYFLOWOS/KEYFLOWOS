"use client";

import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { fetchProductTierPrices, setProductTierPrices, knownPricingTier } from "@/lib/api/pricing";
import type { PricingTier } from "@/lib/crm-constants";

/**
 * TOF-TIER-PRICING-WEB: the product's wholesale price, an advanced field of the product editor
 * (product-detail-panel.tsx). A WHOLESALE client's document lines take this price in place of the catalog price.
 *
 * The route replaces the product's whole tier set, so the save sends back every other tier price the product has,
 * unchanged, with the wholesale one set (or left out when the field is cleared). Nothing is saved until the tier
 * prices are read: a save before then could drop a tier price the screen had not seen.
 */
export function ProductWholesalePrice({
  productId,
  currency,
  inputClass,
}: {
  productId: string;
  currency: string;
  inputClass?: string;
}) {
  const [others, setOthers] = useState<Array<{ tier: PricingTier; price: number }> | null>(null);
  const [value, setValue] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // The editor mounts this keyed by the product, so a new product starts from empty state.
    let cancelled = false;
    void fetchProductTierPrices(productId).then((res) => {
      if (cancelled) return;
      if (!res.data) {
        setLoadError(res.error ?? "Could not read the tier prices");
        return;
      }
      const rest: Array<{ tier: PricingTier; price: number }> = [];
      for (const row of res.data) {
        const tier = knownPricingTier(row.tier);
        if (tier === "WHOLESALE") setValue(String(row.price));
        else if (tier) rest.push({ tier, price: Number(row.price) });
      }
      setOthers(rest);
    });
    return () => { cancelled = true; };
  }, [productId]);

  const trimmed = value.trim();
  const price = trimmed === "" ? null : Number(trimmed);
  const invalid = price !== null && (!Number.isFinite(price) || price < 0);

  async function save() {
    if (!others || invalid) return;
    setSaving(true);
    try {
      const tierPrices = price === null ? others : [...others, { tier: "WHOLESALE" as const, price }];
      const res = await setProductTierPrices(productId, tierPrices);
      if (res.data) {
        toast.success(price === null ? "Wholesale price removed" : "Wholesale price saved");
      } else {
        toast.error(res.error ?? "Failed to save the wholesale price");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-lg border border-border/40 bg-white/[0.02] p-2.5">
      <summary className="cursor-pointer text-[11px] font-medium text-muted-foreground/70">Advanced pricing</summary>
      <div className="mt-2 space-y-1.5">
        <label htmlFor={`wholesale-price-${productId}`} className="text-[11px] font-medium text-muted-foreground/70 block">
          Wholesale price ({currency})
        </label>
        <div className="flex gap-2">
          <input
            id={`wholesale-price-${productId}`}
            type="number"
            step="0.01"
            min="0"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Catalog price"
            aria-invalid={invalid || undefined}
            className={inputClass}
          />
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || others === null || invalid}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 rounded-lg text-[11px] font-medium border border-border/40 hover:bg-white/[0.06] disabled:opacity-50"
          >
            <Save className="w-3 h-3" />
            {saving ? "Saving..." : "Save wholesale price"}
          </button>
        </div>
        <p className="text-[10px] text-muted-foreground/50">
          {loadError ?? "Clients on the Wholesale tier are offered this price on quotes and invoices."}
        </p>
      </div>
    </details>
  );
}
