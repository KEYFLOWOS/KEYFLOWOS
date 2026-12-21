"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { fetchProductTierPrices, setProductTierPrices, knownPricingTier } from "@/lib/api/pricing";
import type { PricingTier } from "@/lib/crm-constants";

/**
 * Mirrors server MAX_DOCUMENT_AMOUNT (apps/server/src/modules/commerce/dto/document-line-item.dto.ts).
 * Pinned in step by src/lib/__tests__/pricing-tiers-in-step.test.ts.
 */
export const MAX_WHOLESALE_PRICE = 99_999_999_999_999;

/** Exact decimal-place count of a finite number from its shortest decimal form (mirrors server pricing.service.ts). */
function decimalPlacesOf(value: number): number {
  const [coeff, exp] = String(value).toLowerCase().split("e");
  const dot = coeff.indexOf(".");
  const frac = dot < 0 ? 0 : coeff.length - dot - 1;
  const shift = exp ? Number(exp) : 0;
  return Math.max(0, frac - shift);
}

/** Validate a wholesale price input string before saving (FU-TIER-WHOLESALE-CLIENT-CHECKS). */
export function validateWholesalePrice(raw: string): { price: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (trimmed === "") return { price: null, error: null };
  const price = Number(trimmed);
  if (!Number.isFinite(price) || price < 0) {
    return { price: null, error: "Wholesale price must be 0 or greater." };
  }
  if (price > MAX_WHOLESALE_PRICE) {
    return { price: null, error: `Wholesale price cannot exceed ${MAX_WHOLESALE_PRICE.toLocaleString("en-US")}.` };
  }
  if (decimalPlacesOf(price) > 2) {
    return { price: null, error: "Wholesale price can have at most 2 decimal places." };
  }
  return { price: Object.is(price, -0) ? 0 : price, error: null };
}

/**
 * TOF-TIER-PRICING-WEB: the product's wholesale price, an advanced field of the product editor
 * (product-detail-panel.tsx). A WHOLESALE client's document lines take this price in place of the catalog price.
 *
 * The route replaces the product's whole tier set, so the save sends back every other tier price the product has,
 * unchanged, with the wholesale one set (or left out when the field is cleared). Nothing is saved until the tier
 * prices are read: a save before then could drop a tier price the screen had not seen.
 *
 * FU-TIER-WHOLESALE-SEPARATE-SAVE: registers `saveIfDirty` on `saveRef` so the product editor's main Save button
 * persists any unsaved wholesale price change (and keeps the editor open on validation or server failure) instead
 * of silently discarding what was typed.
 */
export function ProductWholesalePrice({
  productId,
  currency,
  inputClass,
  saveRef,
}: {
  productId: string;
  currency: string;
  inputClass?: string;
  saveRef?: MutableRefObject<(() => Promise<boolean>) | null>;
}) {
  const [others, setOthers] = useState<Array<{ tier: PricingTier; price: number }> | null>(null);
  const [value, setValue] = useState("");
  const [savedValue, setSavedValue] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inFlightSaveRef = useRef<Promise<boolean> | null>(null);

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
      let loadedWholesale = "";
      for (const row of res.data) {
        const tier = knownPricingTier(row.tier);
        if (tier === "WHOLESALE") loadedWholesale = String(row.price);
        else if (tier) rest.push({ tier, price: Number(row.price) });
      }
      setValue(loadedWholesale);
      setSavedValue(loadedWholesale);
      setOthers(rest);
    });
    return () => { cancelled = true; };
  }, [productId]);

  const { price, error: validationError } = validateWholesalePrice(value);
  const invalid = validationError !== null;
  const dirty = value.trim() !== savedValue.trim();

  const save = useCallback(async (): Promise<boolean> => {
    if (inFlightSaveRef.current) return inFlightSaveRef.current;
    if (!others || invalid) return false;
    setSaving(true);
    const run = (async (): Promise<boolean> => {
      try {
        const tierPrices = price === null ? others : [...others, { tier: "WHOLESALE" as const, price }];
        const res = await setProductTierPrices(productId, tierPrices);
        if (res.data) {
          const normalized = price === null ? "" : String(price);
          setValue(normalized);
          setSavedValue(normalized);
          toast.success(price === null ? "Wholesale price removed" : "Wholesale price saved");
          return true;
        }
        toast.error(res.error ?? "Failed to save the wholesale price");
        return false;
      } finally {
        inFlightSaveRef.current = null;
        setSaving(false);
      }
    })();
    inFlightSaveRef.current = run;
    return run;
  }, [invalid, others, price, productId]);

  useEffect(() => {
    if (!saveRef) return;
    saveRef.current = async () => {
      if (inFlightSaveRef.current) return inFlightSaveRef.current;
      if (!dirty) return true;
      if (invalid) {
        toast.error(validationError);
        return false;
      }
      if (others === null) {
        toast.error(loadError ?? "Tier prices are still loading — try saving again in a moment.");
        return false;
      }
      return save();
    };
    return () => {
      saveRef.current = null;
    };
  }, [dirty, invalid, loadError, others, save, saveRef, validationError]);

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
            max={MAX_WHOLESALE_PRICE}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={others === null || saving}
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
        {validationError ? (
          <p role="alert" className="text-[10px] text-destructive">
            {validationError}
          </p>
        ) : (
          <p className="text-[10px] text-muted-foreground/50">
            {loadError ?? "Clients on the Wholesale tier are offered this price on quotes and invoices."}
          </p>
        )}
      </div>
    </details>
  );
}
