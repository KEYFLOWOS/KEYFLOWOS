/**
 * FU-STORE-DETAIL-STEPPER-CAP + FU-STORE-STOCK-COUNT-LOW-ONLY (D-409):
 * The public store product detail page's quantity stepper and Add to Cart
 * button must stop at available stock, matching the store catalog card and
 * cart drawer, and show the exact stock count at cap only for low-stock items
 * ("No more in stock" for well-stocked items).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const SLUG = "island-roasters";
const PRODUCT_ID = "prod_cap_1";
const CART_KEY = `kf_cart_${SLUG}`;

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: SLUG, productId: PRODUCT_ID }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, trackStoreEvent: vi.fn() };
});

import ProductDetailPage from "../page";

interface MockProduct {
  id: string;
  name: string;
  price: number;
  currency: string;
  category: string;
  isActive: boolean;
  availableQuantity: number | null;
  stockStatus: string;
  purchasable: boolean;
}

function stubProductApis(product: MockProduct) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes(`/identity/businesses/slug/${SLUG}`)) {
        return new Response(
          JSON.stringify({ id: "biz_cap_1", name: "Island Roasters", slug: SLUG, currency: "TTD", primaryColor: "#F97316" }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes(`/site/storefront/public/${SLUG}`)) {
        return new Response(
          JSON.stringify({ storeCheckout: true, storefront: { appearance: {} } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes(`/bookings/public/businesses/biz_cap_1/services`)) {
        return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
      }
      if (url.includes(`/commerce/public/businesses/biz_cap_1/products`)) {
        return new Response(JSON.stringify([product]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("FU-STORE-DETAIL-STEPPER-CAP: product detail page stepper and add are capped at stock", () => {
  it("caps well-stocked product stepper at 3, disables +, shows 'No more in stock', and adds 3 to cart", async () => {
    stubProductApis({
      id: PRODUCT_ID,
      name: "Blue Mountain Roast",
      price: 120,
      currency: "TTD",
      category: "PRODUCT",
      isActive: true,
      availableQuantity: 3,
      stockStatus: "available",
      purchasable: true,
    });

    render(<ProductDetailPage />);
    await screen.findByRole("heading", { name: "Blue Mountain Roast" });

    const plus = screen.getByRole("button", { name: "Increase quantity" }) as HTMLButtonElement;
    for (let i = 0; i < 6; i++) {
      if (!plus.disabled) fireEvent.click(plus);
    }

    expect(plus.disabled).toBe(true);
    expect(screen.getByText("No more in stock")).toBeTruthy();
    expect(screen.queryByText(/Only 3 in stock/i)).toBeNull();

    const addButtons = screen.getAllByRole("button", { name: /Add to Cart/i });
    fireEvent.click(addButtons[0]!);

    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem(CART_KEY) || "[]") as Array<{ quantity: number }>;
      expect(saved).toHaveLength(1);
      expect(saved[0]?.quantity).toBe(3);
    });
  });

  it("caps low-stock product stepper at 2 and shows exact low-stock count ('Only 2 in stock')", async () => {
    stubProductApis({
      id: PRODUCT_ID,
      name: "Small Batch Cocoa",
      price: 85,
      currency: "TTD",
      category: "PRODUCT",
      isActive: true,
      availableQuantity: 2,
      stockStatus: "low",
      purchasable: true,
    });

    render(<ProductDetailPage />);
    await screen.findByRole("heading", { name: "Small Batch Cocoa" });

    const plus = screen.getByRole("button", { name: "Increase quantity" }) as HTMLButtonElement;
    for (let i = 0; i < 5; i++) {
      if (!plus.disabled) fireEvent.click(plus);
    }

    expect(plus.disabled).toBe(true);
    expect(screen.getByText("Only 2 in stock")).toBeTruthy();
  });

  it("does not cap untracked products", async () => {
    stubProductApis({
      id: PRODUCT_ID,
      name: "Gift Voucher",
      price: 100,
      currency: "TTD",
      category: "PRODUCT",
      isActive: true,
      availableQuantity: null,
      stockStatus: "untracked",
      purchasable: true,
    });

    render(<ProductDetailPage />);
    await screen.findByRole("heading", { name: "Gift Voucher" });

    const plus = screen.getByRole("button", { name: "Increase quantity" }) as HTMLButtonElement;
    for (let i = 0; i < 5; i++) {
      fireEvent.click(plus);
    }

    expect(plus.disabled).toBe(false);
    expect(screen.queryByText("No more in stock")).toBeNull();
  });
});
