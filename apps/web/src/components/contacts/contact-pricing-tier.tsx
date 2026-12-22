"use client";

import { useEffect, useState } from "react";
import { BadgePercent } from "lucide-react";
import { toast } from "sonner";
import { apiGet } from "@/lib/api";
import { memberModuleLevelsOf, type ModuleLevels } from "@/lib/nav-config";
import { getStoredBusinessId } from "@/lib/workspace";
import { fetchContactPricingTier, setContactPricingTier, knownPricingTier } from "@/lib/api/pricing";
import { PRICING_TIERS, PRICING_TIER_LABELS, type PricingTier } from "@/lib/crm-constants";

/**
 * TOF-TIER-PRICING-WEB: the contact's pricing tier, on the contact detail (contact-detail-info.tsx). A contact on
 * the Wholesale tier is offered each product's wholesale price on new quotes and invoices; "Catalog price" clears the
 * tier. The choice is saved at once; the field stays disabled until the stored tier is read, or when the member lacks
 * revenue write permission (FU-TIER-SELECT-WRITE-PERMISSION).
 */
export function ContactPricingTier({ contactId, businessId }: { contactId: string; businessId?: string | null }) {
  const effectiveBusinessId = businessId?.trim() || getStoredBusinessId() || "";
  const [accessState, setAccessState] = useState<{ bid: string; levels: ModuleLevels } | null>(null);

  useEffect(() => {
    if (!effectiveBusinessId) return;
    const bid = effectiveBusinessId;
    let cancelled = false;
    void apiGet(`/identity/businesses/${encodeURIComponent(bid)}/my-access`)
      .then((res) => (res && !res.error ? memberModuleLevelsOf(res.data) : null))
      .catch(() => null)
      .then((nextLevels) => {
        if (cancelled) return;
        setAccessState({ bid, levels: nextLevels });
      });
    return () => {
      cancelled = true;
    };
  }, [effectiveBusinessId]);

  const levels = accessState?.bid === effectiveBusinessId ? accessState.levels : null;
  const revenueLevel = levels?.revenue;
  const belowRevenueWrite = revenueLevel === "none" || revenueLevel === "read";
  const [retryCount, setRetryCount] = useState(0);
  const requestKey = `${businessId ?? ""}:${contactId}:${retryCount}`;
  const [state, setState] = useState<{
    key: string;
    status: "loading" | "ready" | "error";
    tier: PricingTier | "";
    error: string | null;
  }>({ key: requestKey, status: "loading", tier: "", error: null });
  const [saving, setSaving] = useState(false);

  const status = state.key === requestKey ? state.status : "loading";
  const tier = state.key === requestKey ? state.tier : "";
  const loadError = state.key === requestKey ? state.error : null;

  useEffect(() => {
    let cancelled = false;
    void fetchContactPricingTier(contactId, businessId)
      .then((res) => {
        if (cancelled) return;
        if (res.data) {
          setState({
            key: requestKey,
            status: "ready",
            tier: knownPricingTier(res.data.pricingTier) ?? "",
            error: null,
          });
        } else {
          setState({
            key: requestKey,
            status: "error",
            tier: "",
            error: res.error ?? "Could not load pricing tier",
          });
        }
      })
      .catch(() => {
        if (cancelled) return;
        setState({
          key: requestKey,
          status: "error",
          tier: "",
          error: "Could not load pricing tier",
        });
      });
    return () => { cancelled = true; };
  }, [contactId, businessId, requestKey]);

  function handleRetry() {
    setRetryCount((n) => n + 1);
  }

  async function change(next: string) {
    if (belowRevenueWrite) return;
    const previous = tier;
    const value = knownPricingTier(next);
    setState({ key: requestKey, status: "ready", tier: value ?? "", error: null });
    setSaving(true);
    try {
      const res = await setContactPricingTier(contactId, value, businessId);
      if (res.data) {
        setState({
          key: requestKey,
          status: "ready",
          tier: knownPricingTier(res.data.pricingTier) ?? "",
          error: null,
        });
        toast.success(value ? `Pricing tier set to ${PRICING_TIER_LABELS[value]}` : "Pricing tier cleared");
      } else {
        setState({ key: requestKey, status: "ready", tier: previous, error: null });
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
      {status === "error" ? (
        <div role="alert" className="ml-auto flex items-center gap-2 text-xs text-destructive">
          <span>{loadError ?? "Could not load pricing tier"}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-foreground hover:bg-muted"
          >
            Retry
          </button>
        </div>
      ) : (
        <select
          id={`pricing-tier-${contactId}`}
          value={status === "loading" ? "" : tier}
          onChange={(e) => void change(e.target.value)}
          disabled={status !== "ready" || saving || belowRevenueWrite}
          title={belowRevenueWrite ? "Requires revenue write permission to change pricing tier" : undefined}
          className="ml-auto h-8 rounded-md border border-border bg-background px-2 text-xs focus:outline-none"
        >
          {status === "loading" ? (
            <option value="">Loading…</option>
          ) : (
            <>
              <option value="">Catalog price</option>
              {PRICING_TIERS.map((t) => (
                <option key={t} value={t}>{PRICING_TIER_LABELS[t]}</option>
              ))}
            </>
          )}
        </select>
      )}
    </div>
  );
}
