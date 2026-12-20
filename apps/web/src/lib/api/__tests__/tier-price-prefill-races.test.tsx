/**
 * FU-TIER-PREFILL-TESTS (TOF-TIER-PRICING-WEB correctness MINOR-6):
 * Pins the three defensive invariants of `useTierPricePrefill` in `lib/api/pricing.ts`
 * so mutating any of them fails loudly:
 *   1. Stale-answer race: switching contactId, clearing contactId, or switching businessId
 *      while a slower tier lookup is still in flight cancels the earlier answer.
 *   2. Copied-line protection (`keep`): copied lines preserve their original price across
 *      client switches until the user picks a new product (`productPicked`), and manual
 *      edits (`priceTyped`) are never overwritten.
 *   3. Edit guard (`enabled: false`): editing an existing document sends zero lookups,
 *      never overwrites line prices, and emits no lookup warning until `enabled` turns true.
 */
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useTierPricePrefill, TIER_LOOKUP_FALLBACK_WARNING } from "../pricing";

interface LineState {
  id: string;
  productId?: string;
  unitPrice: string;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function priceJsonResponse(productId: string, contactId: string, effectivePrice: number): Response {
  return new Response(
    JSON.stringify({
      productId,
      basePrice: 120,
      effectivePrice,
      price: effectivePrice,
      currency: "TTD",
      contactId,
      contactTier: "WHOLESALE",
      appliedTier: "WHOLESALE",
      source: "TIER",
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

const CATALOG_PRODUCTS = [{ id: "prod-hearing-kit", price: 120 }];

function PrefillHarness({
  businessId,
  contactId,
  initialItems,
  enabled = true,
  keep,
}: {
  businessId: string | null;
  contactId: string;
  initialItems: LineState[];
  enabled?: boolean;
  keep?: readonly string[];
}) {
  const [items, setItems] = useState<LineState[]>(initialItems);
  const { priceTyped, productPicked, lookupWarning } = useTierPricePrefill({
    businessId,
    contactId,
    items,
    updateItems: setItems,
    products: CATALOG_PRODUCTS,
    enabled,
    keep,
  });

  return (
    <div>
      {items.map((item) => (
        <div key={item.id} data-testid={`line-${item.id}`}>
          <span data-testid={`price-${item.id}`}>{item.unitPrice}</span>
          <button
            type="button"
            onClick={() => {
              priceTyped(item.id);
              setItems((prev) => prev.map((l) => (l.id === item.id ? { ...l, unitPrice: "99" } : l)));
            }}
          >
            {`type-${item.id}`}
          </button>
          <button
            type="button"
            onClick={() => {
              productPicked(item.id);
              setItems((prev) => prev.map((l) => (l.id === item.id ? { ...l, unitPrice: "120" } : l)));
            }}
          >
            {`repick-${item.id}`}
          </button>
        </div>
      ))}
      {lookupWarning ? <div data-testid="lookup-warning">{lookupWarning}</div> : null}
    </div>
  );
}

describe("FU-TIER-PREFILL-TESTS: useTierPricePrefill race, keep, and edit guards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("TPF-01 stale-answer race: a slower response for an earlier contact never overwrites the newly selected contact", async () => {
    const slowWholesale = createDeferred<Response>();
    const fastRetail = createDeferred<Response>();
    const fetchSpy = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("contactId=contact-wholesale")) return slowWholesale.promise;
      if (url.includes("contactId=contact-retail")) return fastRetail.promise;
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchSpy);

    const { rerender } = render(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-wholesale"
        initialItems={[{ id: "line-1", productId: "prod-hearing-kit", unitPrice: "120" }]}
      />,
    );

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // Switch to retail client before wholesale answers.
    rerender(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-retail"
        initialItems={[{ id: "line-1", productId: "prod-hearing-kit", unitPrice: "120" }]}
      />,
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    // Retail resolves first -> 105.
    await act(async () => {
      fastRetail.resolve(priceJsonResponse("prod-hearing-kit", "contact-retail", 105));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId("price-line-1").textContent).toBe("105"));

    // Earlier wholesale answer arrives late -> must be discarded.
    await act(async () => {
      slowWholesale.resolve(priceJsonResponse("prod-hearing-kit", "contact-wholesale", 75));
      await Promise.resolve();
    });
    expect(screen.getByTestId("price-line-1").textContent).toBe("105");
  });

  it("TPF-02 stale-answer race: clearing the client or switching business discards an earlier in-flight lookup", async () => {
    const slowBizA = createDeferred<Response>();
    const fastBizB = createDeferred<Response>();
    const fetchSpy = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/businesses/biz-a/")) return slowBizA.promise;
      if (url.includes("/businesses/biz-b/")) return fastBizB.promise;
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchSpy);

    const { rerender } = render(
      <PrefillHarness
        businessId="biz-a"
        contactId="contact-wholesale"
        initialItems={[{ id: "line-1", productId: "prod-hearing-kit", unitPrice: "120" }]}
      />,
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // Switch business before biz-a answers.
    rerender(
      <PrefillHarness
        businessId="biz-b"
        contactId="contact-wholesale"
        initialItems={[{ id: "line-1", productId: "prod-hearing-kit", unitPrice: "120" }]}
      />,
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));

    await act(async () => {
      fastBizB.resolve(priceJsonResponse("prod-hearing-kit", "contact-wholesale", 92));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId("price-line-1").textContent).toBe("92"));

    // Late biz-a answer (and even a failure) must not overwrite biz-b's resolved price or show a warning.
    await act(async () => {
      slowBizA.resolve(new Response(JSON.stringify({ message: "server error" }), { status: 500 }));
      await Promise.resolve();
    });
    expect(screen.getByTestId("price-line-1").textContent).toBe("92");
    expect(screen.queryByTestId("lookup-warning")).toBeNull();
  });

  it("TPF-03 copied-line protection: keep preserves copied line prices until productPicked frees them, and priceTyped locks manual edits", async () => {
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("contactId=contact-wholesale")) {
        return priceJsonResponse("prod-hearing-kit", "contact-wholesale", 75);
      }
      if (url.includes("contactId=contact-vip")) {
        return priceJsonResponse("prod-hearing-kit", "contact-vip", 60);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchSpy);

    const { rerender } = render(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-wholesale"
        keep={["line-copied"]}
        initialItems={[
          { id: "line-copied", productId: "prod-hearing-kit", unitPrice: "88" },
          { id: "line-fresh", productId: "prod-hearing-kit", unitPrice: "120" },
        ]}
      />,
    );

    // Fresh line gets wholesale 75; copied line keeps 88.
    await waitFor(() => expect(screen.getByTestId("price-line-fresh").textContent).toBe("75"));
    expect(screen.getByTestId("price-line-copied").textContent).toBe("88");

    // User manually types 99 on line-fresh, then switches to VIP client (60).
    fireEvent.click(screen.getByRole("button", { name: "type-line-fresh" }));
    expect(screen.getByTestId("price-line-fresh").textContent).toBe("99");

    rerender(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-vip"
        keep={["line-copied"]}
        initialItems={[
          { id: "line-copied", productId: "prod-hearing-kit", unitPrice: "88" },
          { id: "line-fresh", productId: "prod-hearing-kit", unitPrice: "120" },
        ]}
      />,
    );

    // Both copied line and typed line stay protected (zero lookups needed because every line is locked).
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("price-line-copied").textContent).toBe("88");
    expect(screen.getByTestId("price-line-fresh").textContent).toBe("99");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Picking a product again on the copied line clears its lock and prefills the VIP tier price (60).
    fireEvent.click(screen.getByRole("button", { name: "repick-line-copied" }));
    await waitFor(() => expect(screen.getByTestId("price-line-copied").textContent).toBe("60"));
    expect(screen.getByTestId("price-line-fresh").textContent).toBe("99");
  });

  it("TPF-04 edit guard: enabled=false sends no lookups, leaves stored line prices intact, and surfaces no warning", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ message: "forbidden" }), { status: 403, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchSpy);

    const { rerender } = render(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-wholesale"
        enabled={false}
        initialItems={[{ id: "line-existing", productId: "prod-hearing-kit", unitPrice: "95" }]}
      />,
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("price-line-existing").textContent).toBe("95");
    expect(screen.queryByTestId("lookup-warning")).toBeNull();

    // Switching contact while still in edit mode (enabled=false) must still send zero lookups.
    rerender(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-vip"
        enabled={false}
        initialItems={[{ id: "line-existing", productId: "prod-hearing-kit", unitPrice: "95" }]}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("price-line-existing").textContent).toBe("95");

    // Turning enabled=true performs the lookup and falls back to catalog 120 with the warning on 503.
    rerender(
      <PrefillHarness
        businessId="biz-tt"
        contactId="contact-vip"
        enabled={true}
        initialItems={[{ id: "line-existing", productId: "prod-hearing-kit", unitPrice: "95" }]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("lookup-warning").textContent).toBe(TIER_LOOKUP_FALLBACK_WARNING));
    expect(screen.getByTestId("price-line-existing").textContent).toBe("120");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
