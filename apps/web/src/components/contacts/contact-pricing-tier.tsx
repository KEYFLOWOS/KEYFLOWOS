"use client";

import { useEffect, useState } from "react";
import { BadgePercent } from "lucide-react";
import { toast } from "sonner";
import { fetchContactPricingTier, setContactPricingTier, knownPricingTier } from "@/lib/api/pricing";
import { PRICING_TIERS, PRICING_TIER_LABELS, type PricingTier } from "@/lib/crm-constants";

/**
 * TOF-TIER-PRICING-WEB: the contact's pricing tier, on the contact detail (contact-detail-info.tsx). A contact on
 * the Wholesale tier is offered each product's wholesale price on new quotes and invoices; "Catalog price" clears the
 * tier. The choice is saved at once; the field stays disabled until the stored tier is read.
 */
export function ContactPricingTier({ contactId, businessId }: { contactId: string; businessId?: string | null }) {
  const [tier, setTier] = useState<PricingTier | "">("");
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // The contact detail mounts this keyed by business and contact, so another contact starts from empty state.
    let cancelled = false;
    void fetchContactPricingTier(contactId, businessId).then((res) => {
      if (cancelled) return;
      if (res.data) {
        setTier(res.data.pricingTier ?? "");
        setLoaded(true);
      }
    });
    return () => { cancelled = true; };
  }, [contactId, businessId]);

  async function change(next: string) {
    const previous = tier;
    const value = knownPricingTier(next);
    setTier(value ?? "");
    setSaving(true);
    try {
      const res = await setContactPricingTier(contactId, value, businessId);
      if (res.data) {
        setTier(knownPricingTier(res.data.pricingTier) ?? "");
        toast.success(value ? `Pricing tier set to ${PRICING_TIER_LABELS[value]}` : "Pricing tier cleared");
      } else {
        setTier(previous);
        toast.error(res.error ?? "Failed to update the pricing tier");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <BadgePercent className="h-4 w-4 shrink-0 text-muted-foreground" />
      <label htmlFor={`pricing-tier-${contactId}`} className="text-muted-foreground">Pricing tier</label>
      <select
        id={`pricing-tier-${contactId}`}
        value={tier}
        onChange={(e) => void change(e.target.value)}
        disabled={!loaded || saving}
        className="ml-auto h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none"
      >
        <option value="">Catalog price</option>
        {PRICING_TIERS.map((t) => (
          <option key={t} value={t}>{PRICING_TIER_LABELS[t]}</option>
        ))}
      </select>
    </div>
  );
}
