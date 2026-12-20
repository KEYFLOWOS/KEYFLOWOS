/**
 * FU-TIER-CATALOG-PRICE-STALE-PRODUCTS (TOF-TIER-PRICING-WEB correctness MINOR-4):
 * When no client is chosen, updating the `products` list alone (e.g. a freshly created
 * product or refreshed catalog price) immediately re-applies the catalog price to
 * untyped lines without waiting for the lines themselves to change, while preserving
 * manually typed prices (`priceTyped`).
 */
import React, { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useTierPricePrefill } from "../pricing";

interface CatalogLine {
  id: string;
  productId?: string;
  unitPrice: string;
}

function CatalogRefreshHarness({
  products,
  initialItems,
}: {
  products: ReadonlyArray<{ id: string; price: number }>;
  initialItems: CatalogLine[];
}) {
  const [items, setItems] = useState<CatalogLine[]>(initialItems);
  const { priceTyped } = useTierPricePrefill({
    businessId: "biz-tt",
    contactId: "",
    items,
    updateItems: setItems,
    products,
    enabled: true,
  });

  return (
    <div>
      {items.map((item) => (
        <div key={item.id}>
          <span data-testid={`price-${item.id}`}>{item.unitPrice}</span>
          <button
            type="button"
            onClick={() => {
              priceTyped(item.id);
              setItems((prev) => prev.map((l) => (l.id === item.id ? { ...l, unitPrice: "77" } : l)));
            }}
          >
            {`manual-${item.id}`}
          </button>
        </div>
      ))}
    </div>
  );
}

describe("FU-TIER-CATALOG-PRICE-STALE-PRODUCTS", () => {
  afterEach(() => {
    cleanup();
  });

  it("re-applies updated catalog price when products change alone with no client chosen", async () => {
    const { rerender } = render(
      <CatalogRefreshHarness
        products={[]}
        initialItems={[{ id: "line-1", productId: "prod-new", unitPrice: "0" }]}
      />,
    );
    expect(screen.getByTestId("price-line-1").textContent).toBe("0");

    // Product arrives in the catalog list without any line change.
    rerender(
      <CatalogRefreshHarness
        products={[{ id: "prod-new", price: 145 }]}
        initialItems={[{ id: "line-1", productId: "prod-new", unitPrice: "0" }]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("price-line-1").textContent).toBe("145"));

    // Catalog price refreshes again without any line change.
    rerender(
      <CatalogRefreshHarness
        products={[{ id: "prod-new", price: 160 }]}
        initialItems={[{ id: "line-1", productId: "prod-new", unitPrice: "0" }]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("price-line-1").textContent).toBe("160"));
  });

  it("never overwrites a manually typed price when products update", async () => {
    const { rerender } = render(
      <CatalogRefreshHarness
        products={[{ id: "prod-new", price: 100 }]}
        initialItems={[{ id: "line-1", productId: "prod-new", unitPrice: "100" }]}
      />,
    );
    expect(screen.getByTestId("price-line-1").textContent).toBe("100");

    fireEvent.click(screen.getByRole("button", { name: "manual-line-1" }));
    expect(screen.getByTestId("price-line-1").textContent).toBe("77");

    rerender(
      <CatalogRefreshHarness
        products={[{ id: "prod-new", price: 220 }]}
        initialItems={[{ id: "line-1", productId: "prod-new", unitPrice: "100" }]}
      />,
    );
    expect(screen.getByTestId("price-line-1").textContent).toBe("77");
  });
});
