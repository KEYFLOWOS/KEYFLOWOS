/**
 * SWP-STORE-PUBLIC-POLISH (BUG-103, BUG-109; JOURNEYS-RED-ROOT-CAUSE-2026-12-02 row C3, journeys G1, G3, G8).
 *
 * WHY this test exists: a customer on /book/<slug> must be told the truth about the store.
 *   - An offline store (storeEnabled false) is "temporarily unavailable", never "Page Not Found" (BUG-109, G8):
 *     the page already knew the store was offline and still drew the not-found card.
 *   - The cart cannot hold more of a product than is in stock (BUG-103, G3): the stepper stops at the available
 *     quantity, in the cart drawer and on the card's own stepper alike. The server's refusal of an oversell is
 *     SWP-STORE-OVERSELL's; this is the screen's half.
 *   - The cart drawer's text uses the storefront's text colour, not the app theme's foreground (near-white on the
 *     store's white panel).
 *   - A product card states its stock when it is in stock, not only when it is out (G1).
 *
 * Mounted on the real page; only lib/api's apiGet/apiPost (the HTTP edge) and the router are stubbed.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost };
});

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: SLUG }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => `/book/${SLUG}`,
}));

import PublicBookingPage from "../page";

const SLUG = "sspp-shop";
const BUSINESS = { id: "biz_sspp_1", name: "SSPP Shop", slug: SLUG, currency: "TTD", timezone: "America/Port_of_Spain", storeEnabled: true };
const STOCKED = {
  id: "prod_sspp_curry", name: "Curry powder", description: null, price: 15, currency: "TTD", category: "PRODUCT", imageUrl: null,
  isActive: true, availableQuantity: 3, stockStatus: "available", purchasable: true,
};
const CART_KEY = `kf_cart_${SLUG}`;

let business: Record<string, unknown> = BUSINESS;
let products: unknown[] = [];

const storedCart = (): Array<{ id: string; quantity: number }> => JSON.parse(window.localStorage.getItem(CART_KEY) ?? "[]");

beforeAll(() => {
  class NoopObserver {
    observe() {}
    disconnect() {}
    unobserve() {}
    takeRecords() { return []; }
  }
  vi.stubGlobal("IntersectionObserver", NoopObserver);
});

beforeEach(() => {
  window.localStorage.clear();
  business = BUSINESS;
  products = [];
  api.apiPost.mockReset();
  api.apiPost.mockImplementation(async () => ({ data: null, error: null }));
  api.apiGet.mockReset();
  api.apiGet.mockImplementation(async (path: string) => {
    if (path === `/identity/businesses/slug/${SLUG}`) return { data: business, error: null };
    if (path === `/site/storefront/public/${SLUG}`) return { data: { storefront: {}, storeCheckout: true }, error: null };
    if (path === `/bookings/public/businesses/${BUSINESS.id}/services`) return { data: [], error: null };
    if (path === `/bookings/public/businesses/${BUSINESS.id}/staff`) return { data: [], error: null };
    if (path === `/commerce/public/businesses/${BUSINESS.id}/products`) return { data: products, error: null };
    return { data: null, error: null };
  });
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Puts the stocked product in the cart from its card and opens the cart drawer. */
async function openCartWithStocked(): Promise<HTMLElement> {
  products = [STOCKED];
  render(<PublicBookingPage />);
  await screen.findAllByText(STOCKED.name, { exact: true });
  fireEvent.click(screen.getAllByRole("button", { name: /^(add|add to cart)$/i })[0]);
  await waitFor(() => expect(storedCart().map((c) => c.id)).toEqual([STOCKED.id]));
  fireEvent.click(await screen.findByRole("button", { name: /open cart/i }));
  return screen.findByRole("dialog", { name: /shopping cart/i });
}

/**
 * The text of each catalog card naming `name`, found the way live journey G1 finds it (g-sell-online.spec.ts
 * `cardTexts`): from the element whose own text is the name, up to the nearest ancestor that also holds a button or
 * a picture. A stock state drawn outside that block (an overlay on the card's outer frame) is not on the card for G1.
 */
const cardTexts = (name: string): string[] => {
  const root = document.querySelector("main") ?? document.body;
  const named = Array.from(root.querySelectorAll("*")).filter(
    (el) => el.children.length === 0 && (el.textContent ?? "").replace(/\s+/g, " ").trim() === name && !el.closest("[role=dialog]"),
  );
  return named.map((el) => {
    let card: Element = el;
    for (let up = 0; up < 10 && card.parentElement; up++) {
      card = card.parentElement;
      if (card.querySelector("button, img, [role=img]")) break;
    }
    return (card.textContent ?? "").replace(/\s+/g, " ").trim();
  });
};

/** A cart line as the page stores it, with the stock fields it had when it was put in the cart. */
const storedLine = (over: Record<string, unknown>) => ({ ...STOCKED, itemType: "product", requiresBooking: false, duration: null, ...over });

/** The card's own + (on the catalog, not in the cart drawer) for the only product on the page. */
const cardPlus = (): HTMLButtonElement => {
  const plus = Array.from(document.querySelectorAll("main button svg.lucide-plus"))
    .map((i) => i.closest("button") as HTMLButtonElement)
    .find((b) => b && !b.closest("[role=dialog]") && /^\s*$/.test(b.textContent ?? ""));
  if (!plus) throw new Error("no + on the product card");
  return plus;
};

const plusIn = (root: HTMLElement): HTMLButtonElement => {
  const icon = root.querySelector("button svg.lucide-plus");
  const button = icon?.closest("button");
  if (!button) throw new Error("no + button in the cart");
  return button as HTMLButtonElement;
};

describe("SWP-STORE-PUBLIC-POLISH: the public store tells the truth", () => {
  it("SPP-01 an offline store says 'temporarily unavailable', not 'Page Not Found' (BUG-109, G8)", async () => {
    business = { ...BUSINESS, storeEnabled: false };
    render(<PublicBookingPage />);
    expect(await screen.findByText(/temporarily unavailable/i)).toBeTruthy();
    expect(screen.queryByText(/page not found|could not be found/i)).toBeNull();
  });

  it("SPP-02 a business that does not exist still reads 'Page Not Found'", async () => {
    api.apiGet.mockImplementation(async () => ({ data: null, error: "Not found" }));
    render(<PublicBookingPage />);
    expect(await screen.findByText(/page not found/i)).toBeTruthy();
    expect(screen.queryByText(/temporarily unavailable/i)).toBeNull();
  });

  it("SPP-03 the cart drawer's + stops at the stock: 3 in stock (available), + pressed 6 times from 1 holds 3 and says 'No more in stock' (BUG-103, G3, D-409)", async () => {
    const dialog = await openCartWithStocked();
    for (let i = 0; i < 6; i++) {
      const plus = plusIn(dialog);
      if (plus.disabled) break;
      fireEvent.click(plus);
    }
    await waitFor(() => expect(storedCart()[0]?.quantity).toBe(3));
    expect(plusIn(dialog).disabled, "+ is disabled at the stock").toBe(true);
    expect(within(dialog).getByText("No more in stock")).toBeTruthy();
    expect(within(dialog).queryByText(/only 3 in stock/i)).toBeNull();
  });

  it("SPP-03b FU-STORE-STOCK-COUNT-LOW-ONLY (D-409): a low-stock line at its cap shows the exact count ('Only 2 in stock')", async () => {
    const low = { ...STOCKED, id: "prod_sspp_low_cap", name: "Pepper sauce", availableQuantity: 2, stockStatus: "low" };
    products = [low];
    window.localStorage.setItem(CART_KEY, JSON.stringify([{ ...low, itemType: "product", requiresBooking: false, duration: null, quantity: 2 }]));
    render(<PublicBookingPage />);
    await screen.findAllByText(low.name, { exact: true });
    fireEvent.click(screen.getAllByRole("button").find((b) => /view cart|cart/i.test(b.getAttribute("aria-label") || b.textContent || ""))!);
    const dialog = await screen.findByRole("dialog");
    expect(plusIn(dialog).disabled, "+ is disabled at low-stock cap").toBe(true);
    expect(within(dialog).getByText("Only 2 in stock")).toBeTruthy();
  });

  it("SPP-04 adding the same product again from its card also stops at the stock", async () => {
    products = [STOCKED];
    window.localStorage.setItem(CART_KEY, JSON.stringify([{ ...STOCKED, itemType: "product", requiresBooking: false, duration: null, quantity: 3 }]));
    render(<PublicBookingPage />);
    await screen.findAllByText(STOCKED.name, { exact: true });
    for (const plus of Array.from(document.querySelectorAll("main button svg.lucide-plus")).map((i) => i.closest("button"))) {
      if (plus && !(plus as HTMLButtonElement).disabled) fireEvent.click(plus);
    }
    await act(() => new Promise<void>((r) => setTimeout(r, 50)));
    expect(storedCart()[0]?.quantity).toBe(3);
  });

  it("SPP-05 a product with untracked stock is not capped", async () => {
    const untracked = { ...STOCKED, id: "prod_sspp_untracked", availableQuantity: null, stockStatus: "untracked" };
    products = [untracked];
    render(<PublicBookingPage />);
    await screen.findAllByText(untracked.name, { exact: true });
    fireEvent.click(screen.getAllByRole("button", { name: /^(add|add to cart)$/i })[0]);
    fireEvent.click(await screen.findByRole("button", { name: /open cart/i }));
    const dialog = await screen.findByRole("dialog", { name: /shopping cart/i });
    for (let i = 0; i < 5; i++) fireEvent.click(plusIn(dialog));
    await waitFor(() => expect(storedCart()[0]?.quantity).toBe(6));
  });

  it("SPP-06 the cart drawer's text uses the storefront text colour, not the theme foreground", async () => {
    const dialog = await openCartWithStocked();
    const texts = [
      within(dialog).getByText("Your Cart"),
      within(dialog).getAllByText(STOCKED.name, { exact: true })[0],
      within(dialog).getByText("Total"),
    ];
    for (const el of texts) {
      expect(el.className, `'${el.textContent}' is readable on the white panel`).not.toMatch(/\btext-foreground\b/);
    }
  });

  it("SPP-07 an in-stock product's card says it is in stock, inside the card as G1 reads it (G1)", async () => {
    products = [STOCKED];
    render(<PublicBookingPage />);
    await screen.findAllByText(STOCKED.name, { exact: true });
    const cards = cardTexts(STOCKED.name);
    expect(cards.length, `cards naming '${STOCKED.name}': ${JSON.stringify(cards)}`).toBeGreaterThan(0);
    expect(cards.some((c) => /in stock|\bavailable\b|\b\d+\s+(?:left|in stock)\b/i.test(c)), `stock state on the card: ${JSON.stringify(cards)}`).toBe(true);
  });

  it("SPP-08 a low-stock product's card says how many are left, inside the card as G1 reads it", async () => {
    const low = { ...STOCKED, id: "prod_sspp_low", name: "Pepper sauce", availableQuantity: 2, stockStatus: "low" };
    products = [low];
    render(<PublicBookingPage />);
    await screen.findAllByText(low.name, { exact: true });
    const cards = cardTexts(low.name);
    expect(cards.some((c) => /only 2 left/i.test(c)), `'Only 2 left' on the card: ${JSON.stringify(cards)}`).toBe(true);
  });

  it("SPP-09 a cart line put in before a restock follows the fresh stock: + reaches the new stock (F2)", async () => {
    products = [{ ...STOCKED, availableQuantity: 6 }];
    window.localStorage.setItem(CART_KEY, JSON.stringify([storedLine({ availableQuantity: 3, quantity: 3 })]));
    render(<PublicBookingPage />);
    await screen.findAllByText(STOCKED.name, { exact: true });
    fireEvent.click(await screen.findByRole("button", { name: /open cart/i }));
    const dialog = await screen.findByRole("dialog", { name: /shopping cart/i });
    await waitFor(() => expect(plusIn(dialog).disabled, "+ is open after the restock").toBe(false));
    for (let i = 0; i < 6; i++) {
      const plus = plusIn(dialog);
      if (plus.disabled) break;
      fireEvent.click(plus);
    }
    await waitFor(() => expect(storedCart()[0]?.quantity).toBe(6));
    expect(plusIn(dialog).disabled, "+ stops at the new stock").toBe(true);
  });

  it("SPP-10 a cart line put in before the stock fell follows the fresh stock: + is closed at the new stock (F2)", async () => {
    products = [{ ...STOCKED, availableQuantity: 2, stockStatus: "low" }];
    window.localStorage.setItem(CART_KEY, JSON.stringify([storedLine({ availableQuantity: 10, quantity: 2 })]));
    render(<PublicBookingPage />);
    await screen.findAllByText(STOCKED.name, { exact: true });
    fireEvent.click(await screen.findByRole("button", { name: /open cart/i }));
    const dialog = await screen.findByRole("dialog", { name: /shopping cart/i });
    await waitFor(() => expect(plusIn(dialog).disabled, "+ is closed at the fresh stock").toBe(true));
    fireEvent.click(plusIn(dialog));
    await act(() => new Promise<void>((r) => setTimeout(r, 50)));
    expect(storedCart()[0]?.quantity).toBe(2);
  });

  it("SPP-11 the card's own + is disabled when the cart holds the whole stock (F4)", async () => {
    products = [STOCKED];
    window.localStorage.setItem(CART_KEY, JSON.stringify([storedLine({ quantity: 3 })]));
    render(<PublicBookingPage />);
    await screen.findAllByText(STOCKED.name, { exact: true });
    await waitFor(() => expect(cardPlus().disabled, "the card's + is disabled at the stock").toBe(true));
  });
});
