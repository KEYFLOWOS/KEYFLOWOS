import { useCallback, useEffect, useRef, useState } from "react";
import { apiGet, apiPut } from "../api";
import { getStoredBusinessId } from "../workspace";
import { noBusinessSelected } from "./_defaults";
import { PRICING_TIERS, type PricingTier } from "../crm-constants";

/**
 * TOF-TIER-PRICING-WEB: the web half of tiered pricing, on the routes TOF-TIER-PRICING-ROUTES serves
 * (apps/server/src/modules/commerce/commerce.controller.ts):
 *   GET  /commerce/businesses/:b/products/:p/tier-prices   the product's tier prices (revenue:read)
 *   PUT  /commerce/businesses/:b/products/:p/tier-prices   replaces the product's whole tier set (revenue:write)
 *   GET  /commerce/businesses/:b/products/:p/price         the price for a client (?contactId=, revenue:read)
 *   PUT  /commerce/businesses/:b/contacts/:c/pricing-tier  sets or clears a contact's tier (revenue:write)
 * Each helper works in the business its caller names, else the selected one, else sends nothing (R0-15d).
 */

export interface ProductTierPrice {
  id: string;
  productId: string;
  tier: string;
  price: number;
}

export interface ResolvedProductPrice {
  productId: string;
  basePrice: number;
  effectivePrice: number;
  price: number;
  currency: string;
  contactId: string | null;
  contactTier: string | null;
  appliedTier: string | null;
  source: "TIER" | "BASE";
}

function businessOf(businessId?: string | null): string | null {
  return businessId ?? getStoredBusinessId();
}

function productPath(bid: string, productId: string, tail: string): string {
  return `/commerce/businesses/${encodeURIComponent(bid)}/products/${encodeURIComponent(productId)}/${tail}`;
}

export async function fetchProductTierPrices(productId: string, businessId?: string | null) {
  const bid = businessOf(businessId);
  if (!bid) return noBusinessSelected();
  return apiGet<ProductTierPrice[]>(productPath(bid, productId, "tier-prices"));
}

/** Replaces the product's whole tier set: a tier left out of `tierPrices` loses its price. */
export async function setProductTierPrices(
  productId: string,
  tierPrices: Array<{ tier: PricingTier; price: number }>,
  businessId?: string | null,
) {
  const bid = businessOf(businessId);
  if (!bid) return noBusinessSelected();
  return apiPut<ProductTierPrice[]>(productPath(bid, productId, "tier-prices"), { tierPrices });
}

export async function resolveProductPrice(productId: string, contactId: string | null, businessId?: string | null) {
  const bid = businessOf(businessId);
  if (!bid) return noBusinessSelected();
  const query = contactId ? `?contactId=${encodeURIComponent(contactId)}` : "";
  return apiGet<ResolvedProductPrice>(`${productPath(bid, productId, "price")}${query}`);
}

export async function setContactPricingTier(contactId: string, pricingTier: PricingTier | null, businessId?: string | null) {
  const bid = businessOf(businessId);
  if (!bid) return noBusinessSelected();
  return apiPut<{ id: string; pricingTier: PricingTier | null }>(
    `/commerce/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}/pricing-tier`,
    { pricingTier },
  );
}

/** A stored tier the web knows, else null (no tier: the catalog price). */
export function knownPricingTier(value: unknown): PricingTier | null {
  return typeof value === "string" && (PRICING_TIERS as readonly string[]).includes(value) ? (value as PricingTier) : null;
}

/**
 * A contact's stored pricing tier, read from the contact detail route. The contact screens' parsed detail
 * (lib/client.ts contactSchema) does not carry the field, so it is read here as the server sends it.
 */
export async function fetchContactPricingTier(contactId: string, businessId?: string | null) {
  const bid = businessOf(businessId);
  if (!bid) return noBusinessSelected();
  const res = await apiGet<{ contact?: { pricingTier?: unknown } | null }>(
    `/crm/businesses/${encodeURIComponent(bid)}/contacts/${encodeURIComponent(contactId)}`,
  );
  if (res.error || !res.data) return { data: null, error: res.error ?? "Contact not found" };
  return { data: { pricingTier: knownPricingTier(res.data.contact?.pricingTier) }, error: null };
}

/** A document line as the tier prefill reads and writes it. */
interface PrefillLine {
  id: string;
  productId?: string;
  unitPrice: string;
}

/** A line's product id when it names a catalog product (not none, not "+ New"). */
function catalogProductId(line: PrefillLine): string | null {
  return line.productId && line.productId !== "__NEW__" ? line.productId : null;
}

/**
 * TOF-TIER-PRICING-WEB / FU-TIER-LOOKUP-FAIL-STALE-PRICE (D-412, OQ-TIER-LOOKUP-FAIL-FALLBACK):
 * a document form's catalog lines take the price the server resolves for the chosen client
 * (a WHOLESALE client's line its product's WHOLESALE price), and the catalog price again when no client is chosen.
 * A price the owner typed is never overwritten: `priceTyped` marks a line typed, `productPicked` frees it again
 * (picking a product sets the line's price afresh). `keep` names lines whose price is kept from the start (a copied
 * invoice's lines). With `enabled` false (an existing document being edited) nothing is prefilled. When a client
 * price lookup fails, untyped lines fall back to the catalog price and `lookupWarning` explains that the client's
 * tier price could not be read.
 */
export const TIER_LOOKUP_FALLBACK_WARNING = "Client price could not be read; using catalog price.";

export function useTierPricePrefill<T extends PrefillLine>({
  businessId,
  contactId,
  items,
  updateItems,
  products,
  enabled = true,
  keep,
}: {
  businessId: string | null;
  contactId: string;
  items: T[];
  updateItems: (updater: (prev: T[]) => T[]) => void;
  products: ReadonlyArray<{ id: string; price: number }>;
  enabled?: boolean;
  keep?: readonly string[];
}) {
  const typed = useRef<Set<string>>(new Set(keep ?? []));
  const cache = useRef<Map<string, Promise<number | null>>>(new Map());
  const failedForContext = useRef<{ ctx: string; products: Set<string> }>({ ctx: "", products: new Set() });
  const [warningState, setWarningState] = useState<{ ctx: string; message: string } | null>(null);

  const priceTyped = useCallback((itemId: string) => { typed.current.add(itemId); }, []);
  const productPicked = useCallback((itemId: string) => { typed.current.delete(itemId); }, []);

  const ctx = `${businessId ?? ""}\u0000${contactId}`;
  // The lines the prefill may price: their id, product and price (a change of any re-runs it; lookups are cached).
  const linesKey = items
    .filter((line) => catalogProductId(line))
    .map((line) => `${line.id}:${line.productId}:${line.unitPrice}`)
    .join("|");
  // FU-TIER-CATALOG-PRICE-STALE-PRODUCTS: track catalog prices of referenced products so a products update
  // (e.g. creating a product or refreshing catalog prices) re-applies without waiting for a line change.
  const productsKey = items
    .filter((line) => catalogProductId(line))
    .map((line) => {
      const product = products.find((p) => p.id === line.productId);
      return `${line.productId}:${product ? product.price : ""}`;
    })
    .join("|");

  useEffect(() => {
    if (failedForContext.current.ctx !== ctx) {
      failedForContext.current = { ctx, products: new Set() };
    }
    if (!enabled) return;
    const productIds = new Set(
      items.filter((line) => catalogProductId(line) && !typed.current.has(line.id)).map((line) => line.productId as string),
    );
    if (productIds.size === 0) return;
    let cancelled = false;

    const apply = (productId: string, price: number) => {
      // A run for an earlier client or business is cancelled when the next one starts: its answer is not applied.
      if (cancelled) return;
      const value = String(price);
      updateItems((prev) => {
        let changed = false;
        const next = prev.map((line) => {
          if (line.productId !== productId || typed.current.has(line.id) || line.unitPrice === value) return line;
          changed = true;
          return { ...line, unitPrice: value };
        });
        return changed ? next : prev;
      });
    };

    for (const productId of productIds) {
      if (!contactId || !businessId) {
        const product = products.find((p) => p.id === productId);
        if (product) apply(productId, product.price);
        continue;
      }
      if (failedForContext.current.products.has(productId)) {
        const product = products.find((p) => p.id === productId);
        if (product) apply(productId, product.price);
        continue;
      }
      const key = `${businessId}\u0000${contactId}\u0000${productId}`;
      let lookup = cache.current.get(key);
      if (!lookup) {
        lookup = resolveProductPrice(productId, contactId, businessId)
          .then((res) => (res.data && Number.isFinite(res.data.effectivePrice) ? res.data.effectivePrice : null))
          .catch(() => null);
        cache.current.set(key, lookup);
        // A failed lookup is not remembered in the cross-client cache: switching away and back retries.
        void lookup.then((price) => { if (price === null) cache.current.delete(key); });
      }
      void lookup.then((price) => {
        if (cancelled) return;
        if (price !== null) {
          failedForContext.current.products.delete(productId);
          if (failedForContext.current.products.size === 0) {
            setWarningState((prev) => (prev?.ctx === ctx ? null : prev));
          }
          apply(productId, price);
          return;
        }
        // D-412 (OQ-TIER-LOOKUP-FAIL-FALLBACK): fall back to catalog price and show a note instead of keeping a stale tier price.
        failedForContext.current.products.add(productId);
        const product = products.find((p) => p.id === productId);
        if (product) apply(productId, product.price);
        setWarningState({ ctx, message: TIER_LOOKUP_FALLBACK_WARNING });
      });
    }
    return () => { cancelled = true; };
    // items and products are read through linesKey and productsKey; updateItems is stable or read when either key changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, businessId, contactId, ctx, linesKey, productsKey]);

  const lookupWarning = enabled && businessId && contactId && linesKey && warningState?.ctx === ctx ? warningState.message : null;

  return { priceTyped, productPicked, lookupWarning };
}
