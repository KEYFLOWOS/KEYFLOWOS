/**
 * P231 TRUST-BADGES-TRUE-ONLY (owner ruling D-303): customer pages make no trust claim the product does not verify.
 *
 * Removed: "Trusted Platform"; every owner-picked trust rail ("Verified Business", "Instant Booking", "Secure
 * Checkout", "Fast Delivery", "Custom Support", "Digital Delivery": the product checks none); the default rail's
 * "Secure Checkout", "Instant Confirmation" (a booking can wait for the owner) and "Secure Payments" (an owner toggle,
 * whatever is connected); the item details' "Secure Booking" and "Instant Confirmation"; the product page's "Secure
 * Checkout", "Instant Confirmation" and "Trusted Platform"; the order confirmation's "Secured by KeyFlowOS"; the
 * public booking form's "Secure & Encrypted" and "Instant confirmation". The owner's Trust Rails picker is hidden.
 *
 * Kept, each only when true: "Payments by <gateway>" when the server's public gateway list for this storefront and
 * currency lists it (the checkout's own read); "N Orders Completed" (the server's count); "Today: <hours>" (the
 * owner's hours); "SSL Encrypted" only on a page served over https.
 *
 * Mounted on the real components; only the HTTP edge (lib/api's apiGet) and next/navigation are stubbed.
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, waitFor, within, act } from "@testing-library/react";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, apiGet: api.apiGet, apiPost: api.apiPost };
});
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, trackStoreEvent: vi.fn() };
});
vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
  permanentRedirect: vi.fn(),
  notFound: vi.fn(),
  useParams: () => ({ slug: "pepper-co", productId: "prod_true_1" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(""),
  usePathname: () => "/book/pepper-co",
}));

import { TrustBar, SecurityFooter } from "../components/trust-bar";
import { ItemDetailModal } from "../components/item-detail-modal";
import { OrderConfirmation } from "../components/order-confirmation";
import ProductPage from "../product/[productId]/page";
import PublicBookPage from "../../../public/book/page";
import { MerchandisingPanel } from "../../../app/store/components/merchandising-panel";
import type { TrustRailItem } from "@/lib/client";

beforeAll(() => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} unobserve() {} takeRecords() { return []; } });
});
afterEach(() => {
  cleanup();
  api.apiGet.mockReset();
});

const text = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const ALL_RAILS: TrustRailItem[] = ["secure_checkout", "fast_delivery", "verified_business", "instant_booking", "custom_support", "digital_delivery"];
/** Every RegExp metacharacter escaped, so a claim is matched literally (CodeQL js/incomplete-sanitization). */
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const UNVERIFIED = [
  "Trusted Platform", "Verified Business", "Instant Booking", "Instant Confirmation", "Secure Booking", "Secured by KeyFlowOS",
  "Secure Checkout", "Secure Payments", "Fast Delivery", "Custom Support", "Digital Delivery", "Secure & Encrypted",
];
const expectNoneOf = (claims: string[], where: string) => {
  for (const claim of claims) expect(text(), `${where} says '${claim}'`).not.toMatch(new RegExp(escapeRegExp(claim), "i"));
};

/**
 * P320 R2: the gateway list for "pepper-co" (the bar under test) answers only when released, so the bar is read while
 * its own read is pending, then once that answer is applied. "control-co" (a positive control, rendered after it) has
 * WiPay and answers at once.
 */
function gateways(list: string[] | null) {
  let release = () => {};
  const answered = new Promise<void>((r) => { release = r; });
  api.apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith("/site/storefront/public/control-co/gateways")) return { data: [{ id: "wipay" }], error: null };
    if (path.startsWith("/site/storefront/public/pepper-co/gateways")) {
      await answered;
      return { data: list, error: list ? null : "failed" };
    }
    return { data: null, error: null };
  });
  return { release };
}
const BAR_READ = "/site/storefront/public/pepper-co/gateways";
/** The document's text without the positive control's subtree (so portals and anything outside the bar are kept). */
function textWithoutControl(): string {
  const body = document.body.cloneNode(true) as HTMLElement;
  body.querySelectorAll('[data-testid="control"]').forEach((el) => el.remove());
  return (body.textContent ?? "").replace(/\s+/g, " ");
}
/**
 * P320 R2 (WEDGE M1): anchored on the bar under test's own read: every apiGet answer so far, the bar's among them, has
 * resolved, and what it set has been applied inside act. (R1's control is kept as a second check.) P320 R3: this anchor
 * catches a read that answers late; an answer applied late (a timer after it lands, 30 ms or more) is caught by the
 * 10 s re-read after it (laterStill), not by the anchor alone.
 */
async function barAnswered() {
  expect(api.apiGet.mock.calls.some((c) => String(c[0]).startsWith(BAR_READ)), "the bar read its gateway list").toBe(true);
  await act(async () => { await Promise.all(api.apiGet.mock.results.map((r) => r.value)); });
}
/**
 * P320 R2 (A, M4a): useStorefrontGateways reads once per slug and currency and has no retry or refresh, so there is no
 * interval to pass; per the ruling, 10 s of fake time is advanced (vi.useFakeTimers with shouldAdvanceTime, so the
 * reads still answer and waitFor still runs), and the absence is read again: a wrong line set later by a timer on the
 * empty or failed path is caught. The limit: an update driven by something other than a timer (a later event, a
 * refetch on focus) is not reached by this; the hook has none today.
 */
async function laterStill() {
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
}
const bar = (props: { showPaymentBadge?: boolean } = {}) => (
  <>
    <div data-testid="bar"><TrustBar primaryColor="#f97316" secondaryColor="#0ea5e9" showPaymentBadge={props.showPaymentBadge ?? true} slug="pepper-co" currency="TTD" /></div>
    <div data-testid="control"><TrustBar primaryColor="#f97316" secondaryColor="#0ea5e9" showPaymentBadge slug="control-co" currency="TTD" /></div>
  </>
);
/** P320 R2 (A): while the bar's own read is pending, it says no "Payments by" and none of the unverified claims. */
async function pendingSaysNothing() {
  await act(async () => { await Promise.resolve(); });
  await waitFor(() => expect(within(screen.getByTestId("control")).getByText(/Payments by WiPay/)).toBeTruthy());
  expect(textWithoutControl(), "the bar said a payments line while its read was pending").not.toMatch(/Payments by/);
  for (const claim of UNVERIFIED) expect(textWithoutControl(), `the bar said '${claim}' while its read was pending`).not.toMatch(new RegExp(escapeRegExp(claim), "i"));
}

describe("the trust bar", () => {
  // P297: the bar renders nothing when it has no line (trust-bar.tsx returns null), so each absence below is checked
  // on a bar shown with a true line (today's hours): a bar that rendered nothing would pass any absence.
  // P320 R3 (NIT, M17): with no slug there is no read, but the bar is read again 10 s later too (fake time), so a claim a
  // timer brings in later is caught
  it("renders none of the owner-picked rails, at once and 10 s later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<TrustBar primaryColor="#f97316" secondaryColor="#0ea5e9" configuredRails={ALL_RAILS} businessHoursToday="09:00 – 17:00" />);
      expect(text(), "the trust bar did not render").toMatch(/Today: 09:00 – 17:00/);
      expectNoneOf(UNVERIFIED, "the trust bar (owner rails)");
      await laterStill();
      expect(text(), "the trust bar did not stay rendered").toMatch(/Today: 09:00 – 17:00/);
      expectNoneOf(UNVERIFIED, "the trust bar (owner rails), 10 s later");
    } finally {
      vi.useRealTimers();
    }
  });

  it("its defaults claim no secure checkout, no instant confirmation and no secure payments, at once and 10 s later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(<TrustBar primaryColor="#f97316" secondaryColor="#0ea5e9" showPaymentBadge businessHoursToday="09:00 – 17:00" />);
      expect(text(), "the trust bar did not render").toMatch(/Today: 09:00 – 17:00/);
      expectNoneOf(UNVERIFIED, "the trust bar (defaults)");
      await laterStill();
      expect(text(), "the trust bar did not stay rendered").toMatch(/Today: 09:00 – 17:00/);
      expectNoneOf(UNVERIFIED, "the trust bar (defaults), 10 s later");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the true statements: the completed-order count and today's hours", () => {
    render(<TrustBar primaryColor="#f97316" secondaryColor="#0ea5e9" completedOrdersCount={42} businessHoursToday="09:00 – 17:00" />);
    expect(text()).toMatch(/42\+ Orders Completed/);
    expect(text()).toMatch(/Today: 09:00 – 17:00/);
  });

  it("says 'Payments by WiPay' only when the storefront's gateway list has WiPay", async () => {
    const { release } = gateways([{ id: "wipay" } as never]);
    render(bar());
    await pendingSaysNothing();
    release();
    await waitFor(() => expect(within(screen.getByTestId("bar")).getByText(/Payments by WiPay/)).toBeTruthy());
    expect(textWithoutControl()).not.toMatch(/PayPal/);
    expect(api.apiGet.mock.calls.some((c) => String(c[0]).startsWith("/site/storefront/public/pepper-co/gateways?currency=TTD"))).toBe(true);
  });

  it("names both gateways when both are connected", async () => {
    const { release } = gateways([{ id: "wipay" }, { id: "paypal" }] as never);
    render(bar());
    await pendingSaysNothing();
    release();
    await waitFor(() => expect(textWithoutControl()).toMatch(/Payments by WiPay and PayPal/));
  });

  describe("absence (fake time, so a later update can be reached)", () => {
    beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true }); });
    afterEach(() => { vi.useRealTimers(); });

    it.each([
      ["no gateway connected", []],
      ["the gateway read failed", null],
    ])("says no 'Payments by' when %s: while pending, once its own answer is applied, and 10 s later", async (_what, list) => {
      const { release } = gateways(list as string[] | null);
      render(bar());
      await pendingSaysNothing();
      release();
      await barAnswered();
      expect(within(screen.getByTestId("control")).getByText(/Payments by WiPay/), "control").toBeTruthy();
      expect(textWithoutControl()).not.toMatch(/Payments by/);
      expectNoneOf(UNVERIFIED, "the trust bar"); // the control bar says none of them either
      await laterStill();
      expect(textWithoutControl(), "a payments line appeared after the answer").not.toMatch(/Payments by/);
      // P320 R3 (M16): and none of the unverified claims either, 10 s later
      for (const claim of UNVERIFIED) expect(textWithoutControl(), `the bar said '${claim}' after the answer`).not.toMatch(new RegExp(escapeRegExp(claim), "i"));
    });

    it("the owner can still hide the payments line: while pending, once its own answer is applied, and 10 s later", async () => {
      const { release } = gateways([{ id: "wipay" } as never]);
      render(bar({ showPaymentBadge: false }));
      await pendingSaysNothing();
      release();
      await barAnswered();
      expect(textWithoutControl()).not.toMatch(/Payments by/);
      await laterStill();
      expect(textWithoutControl(), "the hidden line appeared after the answer").not.toMatch(/Payments by/);
      for (const claim of UNVERIFIED) expect(textWithoutControl(), `the bar said '${claim}' after the answer`).not.toMatch(new RegExp(escapeRegExp(claim), "i"));
    });
  });
});

describe("the store footer", () => {
  it("says no 'Trusted Platform', and 'SSL Encrypted' only on a page served over https", () => {
    render(<SecurityFooter primaryColor="#f97316" businessName="Pepper Co" />);
    expectNoneOf(["Trusted Platform"], "the footer");
    expect(window.location.protocol).toBe("http:");
    expect(text()).not.toMatch(/SSL Encrypted/);
    cleanup();
    render(<SecurityFooter primaryColor="#f97316" businessName="Pepper Co" servedOverHttps />);
    expect(text()).toMatch(/SSL Encrypted/);
    expect(text()).toMatch(/Powered by KeyFlowOS/);
  });
});

describe("item details, order confirmation, product page, public booking form", () => {
  it("the item details claim no secure booking and no instant confirmation", () => {
    render(
      <ItemDetailModal
        item={{ id: "prod_true_1", name: "Scorpion pepper sauce", description: "Made in Trinidad", price: 45, currency: "TTD", duration: null, imageUrl: null, itemType: "product", requiresBooking: false }}
        primaryColor="#f97316"
        secondaryColor="#0ea5e9"
        accentColor="#22c55e"
        isInCart={false}
        addToCart={vi.fn()}
        removeFromCart={vi.fn()}
        relatedItems={[]}
        onClose={vi.fn()}
        onSelectItem={vi.fn()}
      />,
    );
    expect(text()).toContain("Scorpion pepper sauce");
    expectNoneOf(UNVERIFIED, "the item details");
  });

  it("the order confirmation does not say 'Secured by KeyFlowOS'", () => {
    render(
      <OrderConfirmation
        isOrder
        businessName="Pepper Co"
        primaryColor="#f97316"
        secondaryColor="#0ea5e9"
        accentColor="#22c55e"
        confirmedDetails={null}
        bookingResults={[]}
        calendarUrl={null}
        apiBase="http://api.test.local"
        orderItems={[{ id: "p1", name: "Pepper sauce", price: 35, currency: "TTD", quantity: 1, itemType: "product", requiresBooking: false } as never]}
        orderTotal={35}
        orderCurrency="TTD"
        onContinueShopping={() => {}}
        formatDate={(d) => d}
        formatTime={(t) => t}
      />,
    );
    expect(text()).toContain("Pepper Co");
    expectNoneOf(UNVERIFIED, "the order confirmation");
  });

  it("the product page claims none of them", async () => {
    const BUSINESS = { id: "biz_true_1", name: "Pepper Co", slug: "pepper-co", currency: "TTD", timezone: "America/Port_of_Spain", storeEnabled: true };
    const PRODUCT = {
      id: "prod_true_1", name: "Scorpion pepper sauce", description: "Made in Trinidad", price: 45, currency: "TTD",
      category: "PRODUCT", imageUrl: null, isActive: true, availableQuantity: 8, stockStatus: "in_stock", purchasable: true,
    };
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === "/identity/businesses/slug/pepper-co") return { data: BUSINESS, error: null };
      if (path === "/site/storefront/public/pepper-co") return { data: { business: BUSINESS, storefront: {}, services: [], products: [PRODUCT] }, error: null };
      if (path === `/bookings/public/businesses/${BUSINESS.id}/services`) return { data: [], error: null };
      if (path === `/commerce/public/businesses/${BUSINESS.id}/products`) return { data: [PRODUCT], error: null };
      return { data: null, error: null };
    });
    window.localStorage.clear();
    render(<ProductPage />);
    await screen.findAllByRole("heading", { name: PRODUCT.name });
    expect(text()).toContain("Made in Trinidad");
    expectNoneOf(UNVERIFIED, "the product page");
    expect(text()).not.toMatch(/SSL Encrypted/); // jsdom serves over http
  });

  it("the public booking form claims no 'Secure & Encrypted' and no 'Instant confirmation'", () => {
    render(<PublicBookPage />);
    // P297: the form itself is shown (its heading and its time field), not an empty or loading page
    expect(screen.getByRole("heading", { level: 1, name: "Book a session with KeyFlowOS" })).toBeTruthy();
    expect(screen.getByPlaceholderText("2025-12-01T15:00:00Z")).toBeTruthy();
    expectNoneOf(UNVERIFIED, "the public booking form");
  });
});

describe("the owner's store editor", () => {
  it("offers no Trust Rails picker", () => {
    render(<MerchandisingPanel config={{ merchandising: { trustRails: ["verified_business"] } } as never} products={[]} services={[]} onConfigChange={vi.fn()} onSave={vi.fn()} saving={false} />);
    // P297: the panel itself is shown (its other sections), so the picker's absence is not an empty render
    expect(screen.getByText("Item Badges")).toBeTruthy();
    expect(screen.getByText("Promotions Banner")).toBeTruthy();
    expect(screen.queryByText("Trust Rails")).toBeNull();
    expect(screen.queryByText("Verified Business")).toBeNull();
  });
});
