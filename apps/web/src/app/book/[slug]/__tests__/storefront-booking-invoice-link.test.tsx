/**
 * CR-V28-3 (V1-28 review; W9-WEB-COMMERCE-NAV, was it.todo in
 * apps/server/test/booking-settlement.integration.test.ts): the storefront
 * /book/[slug] hands the customer the token link the public booking create
 * answers.
 *
 * POST /bookings/public/businesses/:businessId answers the booking with the
 * customer's own /public/invoice/<token> link (D-07: token links only):
 * `invoiceUrl` for a service invoiced at booking, `depositInvoiceUrl` for a
 * deposit (BookingsService.createPublicBooking; the real-server proof is
 * booking-settlement.integration.test.ts S-08). The confirmation
 * (OrderConfirmation) opens that link from bookingResults[].invoiceUrl, but
 * this page pushed only {bookingId, invoiceId} into bookingResults, so the
 * link was dropped and the customer saw no invoice button. public/book reads
 * the same answer as `data?.invoiceUrl ?? data?.depositInvoiceUrl`.
 *
 * The page is mounted for real with its network edge (lib/api) answered and
 * its storefront sections stubbed: what is under test is what the checkout
 * hands the confirmation, which is the real OrderConfirmation. The checkout
 * form is reduced to the submit it makes (one service booked for a slot).
 */
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from "vitest";
import type { ReactNode } from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const { SLUG, BUSINESS, nothing, passthrough } = vi.hoisted(() => ({
  SLUG: "v95q-shop",
  BUSINESS: { id: "v95q_biz_1", name: "v95q Studio", slug: "v95q-shop", currency: "TTD", storeEnabled: true },
  /** The storefront's sections, none of which the checkout result passes through. */
  nothing: () => null,
  passthrough: ({ children }: { children?: ReactNode }) => children ?? null,
}));
const { SERVICE, PRODUCT } = vi.hoisted(() => ({
  SERVICE: {
    id: "v95q_svc_1",
    name: "v95q Consultation",
    price: 100,
    currency: "TTD",
    itemType: "service" as const,
    requiresBooking: true,
    quantity: 1,
  },
  /** A product: a cart holding it and the service is a mixed cart (the bookings, then a store order). */
  PRODUCT: {
    id: "v95q_prd_1",
    name: "v95q Widget",
    price: 50,
    currency: "TTD",
    itemType: "product" as const,
    requiresBooking: false,
    quantity: 1,
  },
}));

const net = vi.hoisted(() => ({
  bookingAnswer: {} as Record<string, unknown>,
  /** FU-BOOKING-PAY-METHOD-MINORS: answers for the booking POSTs in order; once empty, bookingAnswer answers. */
  bookingAnswers: [] as Array<Record<string, unknown>>,
  /** FU-BOOKING-PAY-METHOD-MINORS: the route refuses a booking that names no method, with this message. */
  refuseUnnamedWith: null as string | null,
  /** What POST /site/storefront/public/:slug/checkout (the store order) answers. */
  orderAnswer: null as Record<string, unknown> | null,
  posts: [] as Array<{ path: string; body: unknown }>,
  /** FU-BOOKING-PAGE-PAYMENT-METHOD: the booking methods the server refuses (400 PAYMENT_METHOD_NOT_OFFERED), as sent. */
  refusedMethods: [] as string[],
  /** WEDGE-HIDE-STORE part 2: what the storefront read answers for storeCheckout (false: a business that does not sell). */
  storeCheckout: false as boolean | "fails",
}));
/** Who fills in the checkout form, and how they pay (reset to the default customer before each case). */
const form = vi.hoisted(() => ({ firstName: "", lastName: "", email: "", phone: "", paymentMethod: "" }));
const DEFAULT_FORM = { firstName: "Vee", lastName: "Customer", email: "v95q_customer@example.test", phone: "", paymentMethod: "cash" };

vi.mock("next/navigation", () => ({
  useParams: () => ({ slug: "v95q-shop" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/book/v95q-shop",
}));
vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));

vi.mock("@/lib/api", () => ({
  API_BASE: "http://api.v95q.test",
  apiGet: async (path: string) => {
    if (path === `/identity/businesses/slug/${SLUG}`) return { data: BUSINESS, error: null };
    if (path.endsWith("/services") || path.endsWith("/staff") || path.endsWith("/products")) return { data: [], error: null };
    // WEDGE-HIDE-STORE part 2 (D-263): only the mixed-cart cases (SEC-W9WCN-1) are a business whose store checkout
    // is offered. The service-only cases (CR-V28-3) run with it NOT offered: bookings do not depend on it.
    if (path === `/site/storefront/public/${SLUG}`) {
      return net.storeCheckout === "fails" ? { data: null, error: "Request failed" } : { data: { storeCheckout: net.storeCheckout }, error: null };
    }
    return { data: null, error: null };
  },
  apiPost: async ({ path, body }: { path: string; body: unknown }) => {
    net.posts.push({ path, body });
    if (path === `/bookings/public/businesses/${BUSINESS.id}`) {
      // SWP-BOOKING-PAYMENT-GATE: the route refuses a method the business cannot take, with this body (no reason).
      const sent = (body as { paymentMethod?: unknown }).paymentMethod;
      if (typeof sent === "string" && net.refusedMethods.includes(sent)) {
        const rawError = { code: "PAYMENT_METHOD_NOT_OFFERED", message: `${sent} is not offered by this business: choose another payment method` };
        return { data: null, error: rawError.message, status: 400, rawError };
      }
      if (sent === undefined && net.refuseUnnamedWith) {
        const rawError = { code: "PAYMENT_METHOD_NOT_OFFERED", message: net.refuseUnnamedWith };
        return { data: null, error: rawError.message, status: 400, rawError };
      }
      return { data: net.bookingAnswers.shift() ?? net.bookingAnswer, error: null };
    }
    if (path === `/site/storefront/public/${SLUG}/checkout` && net.orderAnswer) return { data: net.orderAnswer, error: null };
    return { data: null, error: `not stubbed: ${path}` };
  },
}));
vi.mock("@/lib/client", () => ({ trackStoreEvent: vi.fn() }));

vi.mock("../components/item-detail-modal", () => ({ ItemDetailModal: nothing }));
vi.mock("../components/business-hero", () => ({ BusinessHero: nothing }));
/** The catalog, reduced to one door: add the service to the cart. */
vi.mock("../components/catalog-grid", () => ({
  CatalogGrid: ({ addToCart }: { addToCart: (item: Record<string, unknown>) => void }) => {
    const { quantity: _quantity, ...item } = SERVICE;
    return <button type="button" onClick={() => addToCart({ ...item, purchasable: true })}>Add {SERVICE.name}</button>;
  },
}));
vi.mock("../components/trust-bar", () => ({ TrustBar: nothing, SecurityFooter: nothing }));
vi.mock("../components/store-section-wrapper", () => ({ StoreSectionWrapper: passthrough }));
vi.mock("../components/faq-section", () => ({ FaqSection: nothing }));
vi.mock("../components/policies-section", () => ({ PoliciesFooterLinks: nothing }));
vi.mock("../components/contact-section", () => ({ ContactSection: nothing }));
vi.mock("../components/testimonials-section", () => ({ TestimonialsSection: nothing }));
vi.mock("../components/featured-section", () => ({ FeaturedSection: nothing }));
vi.mock("../components/category-nav", () => ({ CategoryNav: nothing }));
vi.mock("../components/structured-data", () => ({ OrganizationSchema: nothing, BreadcrumbListSchema: nothing }));
vi.mock("../components/wishlist-drawer", () => ({ WishlistDrawer: nothing }));
vi.mock("../components/share-buttons", () => ({ ShareStoreButton: nothing, ShareButtons: nothing }));
vi.mock("../components/guided-selector", () => ({ GuidedSelector: nothing }));
vi.mock("../components/asset-intake", () => ({ AssetIntake: nothing }));
/** The cart drawer, reduced to its checkout door and a remove door per line. */
vi.mock("../components/cart-drawer", () => ({
  CartDrawer: ({ cart, onCheckout, onRemoveFromCart }: {
    cart: Array<{ id: string; itemType: string; name: string }>;
    onCheckout: () => void;
    onRemoveFromCart: (id: string, itemType: string) => void;
  }) => (
    <div>
      <button type="button" onClick={onCheckout}>Checkout</button>
      {cart.map((c) => (
        <button key={`${c.itemType}:${c.id}`} type="button" onClick={() => onRemoveFromCart(c.id, c.itemType)}>
          Remove {c.name}
        </button>
      ))}
    </div>
  ),
}));
/**
 * The checkout form, reduced to the submit it makes: the cart's one service, booked for a slot by `form`'s customer.
 * A submit that throws shows its message, as the real form's error line does.
 */
vi.mock("../components/checkout-flow", async () => {
  const { useState } = await vi.importActual<typeof import("react")>("react");
  return { CheckoutFlow: ({ cart, onSubmit }: { cart: Array<{ id: string; itemType: string }>; onSubmit: (d: unknown) => Promise<void> }) => {
    const [error, setError] = useState<string | null>(null);
    return (
    <>
    {error && <p role="alert">{error}</p>}
    <button
      type="button"
      onClick={() => {
        setError(null);
        void onSubmit({
          serviceBookings: Object.fromEntries(
            cart.map((c) => [`${c.id}_${c.itemType}`, { serviceId: c.id, serviceName: "v95q Consultation", staffId: "", date: "2026-12-01", time: "10:00", startIso: "2026-12-01T14:00:00.000Z" }]),
          ),
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          phone: form.phone,
          paymentMethod: form.paymentMethod,
          deliveryAddress: null,
          shippingZoneId: null,
          termsAccepted: true,
        }).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
      }}
    >
      Place booking
    </button>
    </>
    );
  } };
});

import PublicBookingPage from "../page";
import { allowConsoleError } from "@/test/console-errors";
import { clickAndSettle } from "@/test/settle";

let openSpy: MockInstance<typeof window.open>;

beforeEach(() => {
  net.posts = [];
  net.bookingAnswer = {};
  net.bookingAnswers = [];
  net.refuseUnnamedWith = null;
  net.orderAnswer = null;
  net.storeCheckout = false;
  net.refusedMethods = [];
  Object.assign(form, DEFAULT_FORM);
  window.localStorage.clear();
  window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE]));
  openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
});

afterEach(() => {
  cleanup();
  openSpy.mockRestore();
  window.localStorage.clear();
});

/** Opens the storefront, checks out the cart's service and waits for the confirmation. */
async function bookTheService() {
  render(<PublicBookingPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Checkout" }, { timeout: 3000 }));
  await clickAndSettle(await screen.findByRole("button", { name: "Place booking" })); // P297: the booking's writes land inside act
  await waitFor(() => expect(net.posts.filter((p) => p.path === `/bookings/public/businesses/${BUSINESS.id}`)).toHaveLength(1));
  // The confirmation is on screen (the success heading OrderConfirmation shows).
  await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
}

const TOKEN_LINK = "https://app.v95q.test/public/invoice/v95qTokenInvoiceLinkAbcdefgh";
const DEPOSIT_LINK = "https://app.v95q.test/public/invoice/v95qTokenDepositLinkAbcdefgh";

describe("CR-V28-3: the storefront confirmation opens the token link the booking create answers", () => {
  it("CR-V28-3: the storefront /book/[slug] passes the create answer's invoiceUrl / depositInvoiceUrl into bookingResults, so its confirmation shows the token invoice button (W9-WEB-COMMERCE-NAV, was it.todo)", async () => {
    // A service invoiced at booking: the create answers the invoice's token link.
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_1", invoiceId: "v95q_inv_1", invoiceUrl: TOKEN_LINK };
    await bookTheService();
    fireEvent.click(await screen.findByRole("button", { name: "View invoice and receipt" }, { timeout: 3000 }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(TOKEN_LINK, "_blank", "noopener,noreferrer");
    cleanup();
    openSpy.mockClear();
    net.posts = [];
    window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE]));

    // A deposit service: the create answers no invoiceUrl, only the deposit's token link.
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_2", depositInvoiceId: "v95q_dep_1", depositInvoiceUrl: DEPOSIT_LINK };
    await bookTheService();
    fireEvent.click(await screen.findByRole("button", { name: "View invoice and receipt" }, { timeout: 3000 }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(DEPOSIT_LINK, "_blank", "noopener,noreferrer");
  });

  it("CR-V28-3 control: a booking the create answers with no token link shows no invoice button and opens nothing (W9-WEB-COMMERCE-NAV)", async () => {
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_3" };
    await bookTheService();
    expect(screen.queryByRole("button", { name: "View invoice and receipt" })).not.toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });
});

/**
 * SEC-W9WCN-1 (W9-WEB-COMMERCE-NAV review; D-07: the token link is the
 * customer's own). A mixed cart books its services first and then places the
 * store order. When that order's payment fails, or the provider redirect is
 * abandoned, the bookings already made are kept (completedBookingResults, and
 * the kf_pending_checkout record for a redirect) so the same customer who
 * comes back (Try Again, or Back to Shop and another payment method) is not
 * booked twice. The next checkout reused them whoever it was for: it booked
 * nothing for the next customer in that tab or browser and showed them the
 * first customer's /public/invoice/<token> page. The kept bookings now go only
 * to the same customer booking the same services; the pending-checkout record
 * holds no token link; a completed checkout keeps nothing.
 */
const BOOK_PATH = `/bookings/public/businesses/${BUSINESS.id}`;
const ORDER_PATH = `/site/storefront/public/${SLUG}/checkout`;
const PENDING_KEY = `kf_pending_checkout_${SLUG}`;
const bookingPosts = () => net.posts.filter((p) => p.path === BOOK_PATH);
const orderPosts = () => net.posts.filter((p) => p.path === ORDER_PATH);
const ALPHA_LINK = "https://app.v95q.test/public/invoice/v95qCustomerAlphaLinkAbcdefgh";
const BRAVO_LINK = "https://app.v95q.test/public/invoice/v95qCustomerBravoLinkAbcdefgh";
/** The next customer: another person at the same browser. */
const CUSTOMER_B = { firstName: "Bee", lastName: "Other", email: "v95q_other@example.test", phone: "", paymentMethod: "cash" };
const ALPHA_BOOKING = { success: true, bookingId: "v95q_bk_alpha", invoiceId: "v95q_inv_alpha", invoiceUrl: ALPHA_LINK };
const BRAVO_BOOKING = { success: true, bookingId: "v95q_bk_bravo", invoiceId: "v95q_inv_bravo", invoiceUrl: BRAVO_LINK };
function storeOrder(payment: Record<string, unknown> | null) {
  return {
    order: {
      id: "v95q_ord_1", orderNumber: "ORD-V95Q-1", status: "PENDING", paymentStatus: "UNPAID",
      subtotal: 50, shippingFee: 0, taxAmount: 0, discountAmount: 0, total: 50, currency: "TTD", items: [],
    },
    payment,
  };
}

/** Opens the checkout from the storefront and submits it as `form`'s customer. */
async function checkOut() {
  fireEvent.click(await screen.findByRole("button", { name: "Checkout" }, { timeout: 3000 }));
  await clickAndSettle(await screen.findByRole("button", { name: "Place booking" })); // P297: the booking's writes land inside act
}

/** Customer A (the default form) checks out the mixed cart with WiPay; the booking answers A's token link. */
async function alphaChecksOutTheMixedCart(payment: Record<string, unknown>) {
  window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE, PRODUCT]));
  Object.assign(form, { paymentMethod: "wipay" });
  net.bookingAnswer = ALPHA_BOOKING;
  net.orderAnswer = storeOrder(payment);
  render(<PublicBookingPage />);
  await checkOut();
  await waitFor(() => expect(orderPosts()).toHaveLength(1));
  expect(bookingPosts()).toHaveLength(1);
}

describe("SEC-W9WCN-1: a checkout's booking token link never reaches the next customer's checkout (W9-WEB-COMMERCE-NAV review, D-07)", () => {
  // A mixed cart sells a product: this business's store checkout is offered.
  beforeEach(() => { net.storeCheckout = true; });

  it("SEC-W9WCN-1: after a mixed cart's product payment fails, Back to Shop and another customer's service checkout books that customer's own service and opens only their own token link (W9-WEB-COMMERCE-NAV)", async () => {
    await alphaChecksOutTheMixedCart({ status: "FAILED" });
    await screen.findByRole("heading", { name: "Payment Failed" }, { timeout: 3000 });

    // A leaves; B, in the same tab, drops the product and books the service for themselves.
    fireEvent.click(screen.getByRole("button", { name: "Back to Shop" }));
    fireEvent.click(await screen.findByRole("button", { name: `Remove ${PRODUCT.name}` }));
    Object.assign(form, CUSTOMER_B);
    net.bookingAnswer = BRAVO_BOOKING;
    await checkOut();
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });

    // B's service is booked for B (it was skipped, and B was shown A's booking).
    expect(bookingPosts()).toHaveLength(2);
    expect((bookingPosts()[1].body as { email?: string }).email).toBe(CUSTOMER_B.email);
    fireEvent.click(screen.getByRole("button", { name: "View invoice and receipt" }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(BRAVO_LINK, "_blank", "noopener,noreferrer");
    expect(openSpy.mock.calls.flat()).not.toContain(ALPHA_LINK);
  });

  it("SEC-W9WCN-1: a provider redirect leaves no token link in the kf_pending_checkout record, and the next visitor's service checkout books their own service and opens only their own link (W9-WEB-COMMERCE-NAV)", async () => {
    // P297: the provider redirect sets window.location.href, which jsdom does not navigate (it logs "Not implemented")
    allowConsoleError(/^Error: Not implemented: navigation \(except hash changes\)/);
    await alphaChecksOutTheMixedCart({ status: "PENDING", redirectUrl: "https://pay.v95q.test/checkout/v95q_session" });
    await waitFor(() => expect(window.localStorage.getItem(PENDING_KEY)).not.toBeNull());
    const record = window.localStorage.getItem(PENDING_KEY) ?? "";
    expect(record).not.toContain(ALPHA_LINK);
    // The record still names the booking made, so the same customer who returns is not booked twice.
    expect(JSON.parse(record).bookingResults).toEqual([{ bookingId: "v95q_bk_alpha", invoiceId: "v95q_inv_alpha" }]);
    cleanup();

    // The next visitor of this browser: the page restores the pending checkout; they go back to the shop.
    render(<PublicBookingPage />);
    await screen.findByRole("heading", { name: "Payment Processing" }, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Back to Shop" }));
    fireEvent.click(await screen.findByRole("button", { name: `Remove ${PRODUCT.name}` }));
    Object.assign(form, CUSTOMER_B);
    net.bookingAnswer = BRAVO_BOOKING;
    await checkOut();
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });

    expect(bookingPosts()).toHaveLength(2);
    expect((bookingPosts()[1].body as { email?: string }).email).toBe(CUSTOMER_B.email);
    fireEvent.click(screen.getByRole("button", { name: "View invoice and receipt" }));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledWith(BRAVO_LINK, "_blank", "noopener,noreferrer");
    expect(openSpy.mock.calls.flat()).not.toContain(ALPHA_LINK);
  });

  it("SEC-W9WCN-1 control: the same customer back from a failed payment (Back to Shop, another payment method) reuses the booking already made, so the service is not booked twice (W9-WEB-COMMERCE-NAV)", async () => {
    await alphaChecksOutTheMixedCart({ status: "FAILED" });
    await screen.findByRole("heading", { name: "Payment Failed" }, { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Back to Shop" }));
    Object.assign(form, { paymentMethod: "cash" });
    net.bookingAnswer = BRAVO_BOOKING;
    net.orderAnswer = storeOrder(null);
    await checkOut();
    await screen.findByRole("heading", { name: "Order Placed!" }, { timeout: 3000 });

    expect(orderPosts()).toHaveLength(2);
    expect(bookingPosts()).toHaveLength(1);
  });

  it("SEC-W9WCN-1 control: the same customer back from an abandoned provider redirect reuses the booking the pending-checkout record names (W9-WEB-COMMERCE-NAV)", async () => {
    // P297: the provider redirect sets window.location.href, which jsdom does not navigate (it logs "Not implemented")
    allowConsoleError(/^Error: Not implemented: navigation \(except hash changes\)/);
    await alphaChecksOutTheMixedCart({ status: "PENDING", redirectUrl: "https://pay.v95q.test/checkout/v95q_session" });
    await waitFor(() => expect(window.localStorage.getItem(PENDING_KEY)).not.toBeNull());
    cleanup();

    render(<PublicBookingPage />);
    await screen.findByRole("heading", { name: "Payment Processing" }, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Back to Shop" }));
    Object.assign(form, { paymentMethod: "cash" });
    net.bookingAnswer = BRAVO_BOOKING;
    net.orderAnswer = storeOrder(null);
    await checkOut();
    await screen.findByRole("heading", { name: "Order Placed!" }, { timeout: 3000 });

    expect(orderPosts()).toHaveLength(2);
    expect(bookingPosts()).toHaveLength(1);
  });

  it("SEC-W9WCN-1: the same customer who drops the product completes with the booking already made (their own link), and a later checkout in that tab books afresh (W9-WEB-COMMERCE-NAV)", async () => {
    await alphaChecksOutTheMixedCart({ status: "FAILED" });
    await screen.findByRole("heading", { name: "Payment Failed" }, { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Back to Shop" }));
    fireEvent.click(await screen.findByRole("button", { name: `Remove ${PRODUCT.name}` }));
    Object.assign(form, { paymentMethod: "cash" });
    net.bookingAnswer = BRAVO_BOOKING;
    await checkOut();
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
    expect(bookingPosts()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "View invoice and receipt" }));
    expect(openSpy).toHaveBeenLastCalledWith(ALPHA_LINK, "_blank", "noopener,noreferrer");

    // That checkout completed: the next one (here, B's) keeps nothing from it.
    fireEvent.click(screen.getByRole("button", { name: "Continue Shopping" }));
    fireEvent.click(await screen.findByRole("button", { name: `Add ${SERVICE.name}` }));
    Object.assign(form, CUSTOMER_B);
    await checkOut();
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
    expect(bookingPosts()).toHaveLength(2);
    openSpy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "View invoice and receipt" }));
    expect(openSpy).toHaveBeenCalledWith(BRAVO_LINK, "_blank", "noopener,noreferrer");
  });
});

/**
 * WEDGE-HIDE-STORE part 2 (P225), repair round 4: a service-only checkout clears the lines it checked out, not the
 * product lines the gate was hiding. Those are dropped only by a definite answer that the store is not offered.
 */
describe("WEDGE-HIDE-STORE part 2: a booking checkout keeps the store lines it did not check out", () => {
  const storedIds = () => (JSON.parse(window.localStorage.getItem(`kf_cart_${SLUG}`) ?? "[]") as Array<{ id: string }>).map((c) => c.id);
  /** A bounded window of real time (50 ms, inside act) for the page's commit, effects and timers, before a "nothing was deleted" check. */
  const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 50)));
  /** The stored cart as written: "[]" when the page wrote an empty cart (null would mean it never wrote one). */
  const storedRaw = () => window.localStorage.getItem(`kf_cart_${SLUG}`);

  it("WHS2-32 the storefront read failed: the service is booked, the hidden product line is kept, and a retry that answers true still has it", async () => {
    net.storeCheckout = "fails";
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_w32" };
    window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE, PRODUCT]));
    await bookTheService();
    expect(orderPosts()).toHaveLength(0);
    await waitFor(() => expect(storedIds()).toEqual([PRODUCT.id]));
    // The booked service's line is gone; after the window the hidden product line is still stored, not deleted late.
    await settle();
    expect(storedIds()).toEqual([PRODUCT.id]);

    fireEvent.click(screen.getByRole("button", { name: "Continue Shopping" }));
    net.storeCheckout = true;
    await clickAndSettle(await screen.findByRole("button", { name: "Try again" })); // P297: the retry lands inside act
    await waitFor(() => expect(screen.queryByRole("button", { name: "Try again" })).toBeNull());
    // Give the page its window before looking: a "nothing was deleted" check is worth nothing before it.
    await settle();
    expect(storedIds()).toEqual([PRODUCT.id]);
    expect(orderPosts()).toHaveLength(0);
  });

  it("WHS2-33 a definite 'not offered': the service is booked and the stored product line is dropped", async () => {
    net.storeCheckout = false;
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_w33" };
    window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE, PRODUCT]));
    await bookTheService();
    await waitFor(() => expect(storedRaw()).toBe("[]"));
    expect(orderPosts()).toHaveLength(0);
  });

  for (const [label, payment] of [
    ["cash (no payment step)", null],
    ["paid at once", { status: "PAID" }],
  ] as Array<[string, Record<string, unknown> | null]>) {
    it(`WHS2-42 offered: a placed store order, ${label}, empties the stored cart and removes the promo`, async () => {
      net.storeCheckout = true;
      net.bookingAnswer = { success: true, bookingId: "v95q_bk_w42" };
      net.orderAnswer = storeOrder(payment);
      window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE, PRODUCT]));
      window.localStorage.setItem(`kf_promo_${SLUG}`, JSON.stringify({ code: "TEN", discountType: "percentage", discountValue: 10 }));
      render(<PublicBookingPage />);
      await checkOut();
      await waitFor(() => expect(orderPosts()).toHaveLength(1));
      await waitFor(() => {
        expect(storedRaw()).toBe("[]");
        expect(window.localStorage.getItem(`kf_promo_${SLUG}`)).toBeNull();
      });
    });
  }

  it("WHS2-44 a booking-only checkout removes the stored promo", async () => {
    net.storeCheckout = false;
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_w44" };
    window.localStorage.setItem(`kf_promo_${SLUG}`, JSON.stringify({ code: "TEN", discountType: "percentage", discountValue: 10 }));
    await bookTheService();
    await waitFor(() => {
      expect(window.localStorage.getItem(`kf_promo_${SLUG}`)).toBeNull();
      expect(storedRaw()).toBe("[]");
    });
  });
});

/**
 * FU-BOOKING-PAGE-PAYMENT-METHOD (D-244, D-245; carries SWP-BOOKING-PAYMENT-GATE's browser clauses). The public
 * booking route refuses a method the business cannot take (400 PAYMENT_METHOD_NOT_OFFERED) and takes a provider
 * method only with the store's own slug, but at e0f3ef218 this page sent no provider method and no slug: the gate was
 * never asked, and a services-only checkout with PayPal was confirmed "Payment: PayPal" with nothing paid (BUG-037).
 * Now the POST names the chosen method (the page's paymentMethodMap) and the route's own slug; a refusal is shown with
 * "choose another payment method" and no confirmation; and a provider method on a services-only booking takes the
 * customer to the booking's invoice pay link, never to a confirmation of a payment that has not happened.
 */
describe("FU-BOOKING-PAGE-PAYMENT-METHOD: the booking POST names the chosen method and the store's slug, and nothing unpaid is confirmed as paid", () => {
  /** Opens the storefront and places the cart's service booking as `form`'s customer, without waiting for an outcome. */
  async function placeTheBooking() {
    render(<PublicBookingPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Checkout" }, { timeout: 3000 }));
    await clickAndSettle(await screen.findByRole("button", { name: "Place booking" }));
    await waitFor(() => expect(bookingPosts()).toHaveLength(1));
  }
  const PAY_LINK = "https://app.v95q.test/public/invoice/v95qPayLinkTokenAbcdefgh";

  for (const [ui, wire] of [["paypal", "PAYPAL"], ["wipay", "WIPAY"], ["cash", "CASH"], ["bank_transfer", "BANK_TRANSFER"]] as const) {
    it(`BPM-01 ${ui}: the booking POST sends paymentMethod ${wire} and the route's exact storefrontSlug`, async () => {
      Object.assign(form, { paymentMethod: ui });
      net.bookingAnswer = { success: true, bookingId: `v95q_bk_bpm01_${ui}` };
      await placeTheBooking();
      const body = bookingPosts()[0].body as { paymentMethod?: unknown; storefrontSlug?: unknown };
      expect(body.paymentMethod).toBe(wire);
      expect(body.storefrontSlug).toBe(SLUG);
    });
  }

  it("BPM-02 a store that does not take PayPal: the 400 PAYMENT_METHOD_NOT_OFFERED is shown as 'choose another payment method', with no confirmation and no 'Payment: PayPal'", async () => {
    Object.assign(form, { paymentMethod: "paypal" });
    net.refusedMethods = ["PAYPAL"];
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_bpm02" };
    await placeTheBooking();
    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(/choose another payment method/i);
    expect(screen.queryByRole("heading", { name: "Booking Confirmed!" })).not.toBeInTheDocument();
    expect(screen.queryByText("PayPal")).not.toBeInTheDocument();
    // Nothing was booked, so the cart still holds the service for another try.
    expect(JSON.parse(window.localStorage.getItem(`kf_cart_${SLUG}`) ?? "[]")).toHaveLength(1);
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("BPM-03 control (sent since FU-L-061): a refused offline method (Cash turned off) is shown the same way and confirms nothing", async () => {
    Object.assign(form, { paymentMethod: "cash" });
    net.refusedMethods = ["CASH"];
    await placeTheBooking();
    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(/choose another payment method/i);
    expect(screen.queryByRole("heading", { name: "Booking Confirmed!" })).not.toBeInTheDocument();
  });

  for (const ui of ["paypal", "wipay"] as const) {
    it(`BPM-04 D-244 ${ui} on a services-only booking with an invoice: the customer is taken to the booking's invoice pay link, not shown a '${ui}' payment`, async () => {
      Object.assign(form, { paymentMethod: ui });
      net.bookingAnswer = { success: true, bookingId: `v95q_bk_bpm04_${ui}`, invoiceId: "v95q_inv_bpm04", invoiceUrl: PAY_LINK };
      await placeTheBooking();
      await waitFor(() => expect(openSpy).toHaveBeenCalledWith(PAY_LINK, "_self"));
      expect(openSpy).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(ui === "paypal" ? "PayPal" : "WiPay (Card)")).not.toBeInTheDocument();
      // The checkout is complete: the booked service is not kept in the cart.
      await waitFor(() => expect(window.localStorage.getItem(`kf_cart_${SLUG}`)).toBe("[]"));
    });
  }

  it("BPM-04b D-244 a deposit booking with PayPal: the customer is taken to the deposit invoice's pay link", async () => {
    Object.assign(form, { paymentMethod: "paypal" });
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_bpm04b", depositInvoiceId: "v95q_dep_bpm04b", depositInvoiceUrl: DEPOSIT_LINK };
    await placeTheBooking();
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(DEPOSIT_LINK, "_self"));
  });

  it("BPM-05 D-244 PayPal on a services-only booking with no invoice yet: the confirmation says no payment was taken, never 'Payment: PayPal'", async () => {
    Object.assign(form, { paymentMethod: "paypal" });
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_bpm05" };
    await placeTheBooking();
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
    expect(screen.queryByText("PayPal")).not.toBeInTheDocument();
    expect(screen.getByText(/No payment was taken/)).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("BPM-06 control: Cash on a services-only booking is still confirmed with 'Payment: Cash / Manual' and opens nothing", async () => {
    Object.assign(form, { paymentMethod: "cash" });
    net.bookingAnswer = { success: true, bookingId: "v95q_bk_bpm06", invoiceId: "v95q_inv_bpm06", invoiceUrl: PAY_LINK };
    await placeTheBooking();
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
    expect(screen.getByText("Cash / Manual")).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });
});

/**
 * FU-BOOKING-PAY-METHOD-MINORS (owner ruling D-404 (7); the FU-BOOKING-PAGE-PAYMENT-METHOD reviews' minors).
 * - OQ-BPM-01 (ruled yes, a behaviour change): a services-only booking with several pay links shows every one of
 *   them on the confirmation, each with its own label; the merged page showed only the first.
 * - OQ-BPM-02 (ruled yes, no change): exactly one pay link opens in the same tab (BPM-04 above and BPM-09 below).
 * - OQ-BPM-03 (ruled yes, no change): a mixed service-and-product cart stays outside D-244.
 * - The pay-link check (D-07: token links only): a link that is not an http(s) or same-site /public/invoice/<token>
 *   page is never shown and never followed, whatever the method.
 * - The custom refusal text names a method only when the customer chose one.
 * The token-like links are built at run time (no credential-shaped literal in the source).
 */
describe("FU-BOOKING-PAY-METHOD-MINORS: every pay link a booking has, only token pay links, and an honest refusal", () => {
  const ORIGIN = ["https://app", "v95q", "test"].join(".");
  const tokenLink = (n: number) => `${ORIGIN}/public/invoice/${["v95q", "Minors", "Link", String(n), "Abcdefgh"].join("")}`;
  const answer = (n: number, invoiceUrl?: string) => ({ success: true, bookingId: `v95q_bk_min_${n}`, invoiceId: `v95q_inv_min_${n}`, invoiceUrl });
  /** The cart's one service, booked `quantity` times (one booking POST each). */
  const serviceTimes = (quantity: number) => window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([{ ...SERVICE, quantity }]));
  async function placeTheBookings(count: number) {
    render(<PublicBookingPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Checkout" }, { timeout: 3000 }));
    await clickAndSettle(await screen.findByRole("button", { name: "Place booking" }));
    await waitFor(() => expect(bookingPosts()).toHaveLength(count));
  }
  const invoiceButtons = () => screen.queryAllByRole("button", { name: /^View invoice and receipt/ });

  for (const ui of ["paypal", "wipay", "cash"] as const) {
    it(`BPM-07 OQ-BPM-01 ${ui}: a services-only booking with two pay links stays on the confirmation and shows both, each labelled and opening its own link`, async () => {
      Object.assign(form, { paymentMethod: ui });
      serviceTimes(2);
      net.bookingAnswers = [answer(1, tokenLink(1)), answer(2, tokenLink(2))];
      await placeTheBookings(2);
      await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
      // Several links: the customer is not taken to one of them.
      expect(openSpy).not.toHaveBeenCalled();
      expect(invoiceButtons()).toHaveLength(2);
      fireEvent.click(screen.getByRole("button", { name: "View invoice and receipt (1 of 2)" }));
      expect(openSpy).toHaveBeenLastCalledWith(tokenLink(1), "_blank", "noopener,noreferrer");
      fireEvent.click(screen.getByRole("button", { name: "View invoice and receipt (2 of 2)" }));
      expect(openSpy).toHaveBeenLastCalledWith(tokenLink(2), "_blank", "noopener,noreferrer");
      expect(openSpy).toHaveBeenCalledTimes(2);
      if (ui !== "cash") expect(screen.queryByText(ui === "paypal" ? "PayPal" : "WiPay (Card)")).not.toBeInTheDocument();
    });
  }

  it("BPM-08 OQ-BPM-01: three bookings, two with pay links and one with none: the two links are shown as 1 of 2 and 2 of 2", async () => {
    Object.assign(form, { paymentMethod: "paypal" });
    serviceTimes(3);
    net.bookingAnswers = [answer(1, tokenLink(1)), answer(2), answer(3, tokenLink(3))];
    await placeTheBookings(3);
    await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
    expect(openSpy).not.toHaveBeenCalled();
    // The numbering counts the pay links shown, not the bookings (booking 2 has none), and the spoken name matches
    // the visible text, so a voice-control user can say what they see.
    expect(invoiceButtons().map((b) => b.getAttribute("aria-label"))).toEqual([
      "View invoice and receipt (1 of 2)",
      "View invoice and receipt (2 of 2)",
    ]);
    expect(invoiceButtons().map((b) => b.textContent)).toEqual(["View Invoice & Receipt (1 of 2)", "View Invoice & Receipt (2 of 2)"]);
    expect(invoiceButtons().map((b) => b.getAttribute("aria-label"))).not.toContainEqual(expect.stringMatching(/booking/i));
    fireEvent.click(invoiceButtons()[1]);
    expect(openSpy).toHaveBeenCalledWith(tokenLink(3), "_blank", "noopener,noreferrer");
  });

  it("BPM-09 OQ-BPM-02: two bookings answering the same pay link are one link: the customer is taken there in the same tab, as with one booking", async () => {
    Object.assign(form, { paymentMethod: "paypal" });
    serviceTimes(2);
    net.bookingAnswers = [answer(1, tokenLink(1)), answer(2, tokenLink(1))];
    await placeTheBookings(2);
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(tokenLink(1), "_self"));
    expect(openSpy).toHaveBeenCalledTimes(1);
    // The confirmation underneath offers the one link, labelled as before.
    expect(invoiceButtons()).toHaveLength(1);
    expect(screen.getByRole("button", { name: "View invoice and receipt" })).toBeInTheDocument();
  });

  /** Links the pay-link check refuses: off the invoice token page, off http(s), or a malformed token. */
  const refused = (): Array<[string, string]> => [
    ["a provider page, not the invoice token page", `${["https://pay", "v95q", "test"].join(".")}/checkout/${"v95qSession" + "Abcdefgh"}`],
    ["a protocol-relative link", `//${["elsewhere", "v95q", "test"].join(".")}/public/invoice/${"v95qToken" + "Abcdefgh"}`],
    ["a javascript: link", ["javascript", ":void(0)//public/invoice/x"].join("")],
    ["a non-http scheme", `${["ftp", "//app.v95q.test"].join(":")}/public/invoice/${"v95qToken" + "Abcdefgh"}`],
    ["a token with a query", `${tokenLink(1)}?next=${encodeURIComponent(["https://elsewhere", "v95q", "test"].join("."))}`],
    ["a path past the token", `${tokenLink(1)}/../../elsewhere`],
    ["a token with a disallowed character", `${ORIGIN}/public/invoice/${"v95q.Token" + "%2F"}`],
    ["an empty token", `${ORIGIN}/public/invoice/`],
  ];

  for (const ui of ["paypal", "cash"] as const) {
    it(`BPM-10 ${ui}: a refused link (off-site or malformed) is never shown or followed`, async () => {
      for (const [, link] of refused()) {
        cleanup();
        net.posts = [];
        window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE]));
        Object.assign(form, { paymentMethod: ui });
        net.bookingAnswer = answer(1, link);
        await placeTheBookings(1);
        await screen.findByRole("heading", { name: "Booking Confirmed!" }, { timeout: 3000 });
        expect(invoiceButtons()).toHaveLength(0);
      }
      expect(openSpy).not.toHaveBeenCalled();
    });
  }

  it("BPM-11 OQ-BPM-01 with refused links: of three links, the off-site and malformed ones are dropped, so the one valid link is followed alone", async () => {
    const [[, offSite], , , , [, withQuery]] = refused();
    Object.assign(form, { paymentMethod: "paypal" });
    serviceTimes(3);
    net.bookingAnswers = [answer(1, offSite), answer(2, tokenLink(2)), answer(3, withQuery)];
    await placeTheBookings(3);
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith(tokenLink(2), "_self"));
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(invoiceButtons()).toHaveLength(1);
  });

  it("BPM-12 a refusal of a booking that named no method shows the server's own message, not the custom one naming a method", async () => {
    Object.assign(form, { paymentMethod: "" });
    const serverText = "This business needs a payment method for bookings: choose one to continue";
    net.refuseUnnamedWith = serverText;
    await placeTheBookings(1);
    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert).toHaveTextContent(serverText);
    expect(alert).not.toHaveTextContent(/This payment method is not offered/);
    expect(screen.queryByRole("heading", { name: "Booking Confirmed!" })).not.toBeInTheDocument();
  });

  it("BPM-13 control: a refusal of a chosen method still names it (PayPal) and the business", async () => {
    Object.assign(form, { paymentMethod: "paypal" });
    net.refusedMethods = ["PAYPAL"];
    await placeTheBookings(1);
    expect(await screen.findByRole("alert", {}, { timeout: 3000 })).toHaveTextContent(
      `PayPal is not offered by ${BUSINESS.name}: please choose another payment method.`,
    );
  });

  it("BPM-14 OQ-BPM-03 a mixed service-and-product cart with PayPal stays outside D-244: the booking and the order both name PAYPAL, the order is confirmed, and the booking's pay link is not followed", async () => {
    net.storeCheckout = true;
    window.localStorage.setItem(`kf_cart_${SLUG}`, JSON.stringify([SERVICE, PRODUCT]));
    Object.assign(form, { paymentMethod: "paypal" });
    net.bookingAnswer = answer(1, tokenLink(1));
    net.orderAnswer = storeOrder({ status: "PAID" });
    render(<PublicBookingPage />);
    await checkOut();
    await waitFor(() => expect(orderPosts()).toHaveLength(1));
    await screen.findByRole("heading", { name: "Order Placed!" }, { timeout: 3000 });
    expect(bookingPosts()).toHaveLength(1);
    expect(bookingPosts()[0].body).toMatchObject({ paymentMethod: "PAYPAL", storefrontSlug: SLUG });
    expect(orderPosts()[0].body).toMatchObject({ paymentMethod: "PAYPAL" });
    // The order took the payment: the page names it, and no booking pay link is opened.
    expect(screen.getByText("PayPal")).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
  });
});
