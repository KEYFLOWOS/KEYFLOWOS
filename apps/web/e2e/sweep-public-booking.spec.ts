import { test, expect, type Page, type Route } from "@playwright/test";
import { untilStill } from "./journeys/journey-helpers";

/**
 * FU-BOOKING-PAGE-PAYMENT-METHOD, the browser half (owner rulings D-244, D-245; carries SWP-BOOKING-PAYMENT-GATE's
 * browser clauses; sweep BUG-037 in the real flow). The jsdom half is
 * src/app/book/[slug]/__tests__/storefront-booking-invoice-link.test.tsx (BPM-01 to BPM-06).
 *
 * The public booking route refuses a payment method the business cannot take (400 PAYMENT_METHOD_NOT_OFFERED) and
 * takes a provider method only with the store's own slug. At e0f3ef218 the booking page sent no provider method and
 * no slug, so the gate was never asked: a services-only checkout with PayPal was confirmed "Payment: PayPal" by the
 * page alone, with nothing paid.
 *
 * Mocked (the "chromium" project's API at http://api.test.local, as sweep-public-quote.spec.ts): one bookable
 * service with one staff member and one free time, and a booking route that answers as SWP-BOOKING-PAYMENT-GATE does
 * (it refuses PAYPAL unless the business takes it and the body names its slug). In a real browser the customer goes
 * Add to Cart, Proceed to Checkout, the Information step, the Schedule step, the Payment step and Place Order:
 *   1. a TTD store without PayPal offers no PayPal; its Cash booking names CASH and the store's slug, and the
 *      confirmation never says PayPal;
 *   2. a TTD store without PayPal whose checkout was offered PayPal anyway (a gateway answer read before the owner
 *      removed their PayPal keys): the booking route refuses it, the customer is asked to choose another payment
 *      method, and no confirmation (no "Payment: PayPal") is shown;
 *   3. a USD store that takes PayPal: the booking names PAYPAL and the slug, and the customer is taken to the
 *      booking's invoice pay link (D-244), never shown a confirmation of a payment that has not happened.
 */

const API = "http://api.test.local";
const SLUG = "fu-bpm-studio";
const BIZ_ID = "biz_fu_bpm";
const SERVICE = { id: "svc_fu_bpm", name: "Silk press", duration: 60, price: 180, description: "Wash, press and style" };
const STAFF = { id: "stf_fu_bpm", name: "Renee Mohammed" };
const ZONE = "America/Port_of_Spain";
const PAY_TOKEN = "fuBpmPayLinkTokenAbcdefgh";
const BOOK_PATH = `/bookings/public/businesses/${BIZ_ID}`;

test.skip(process.env.E2E_LIVE === "1", "mocked sweep: runs against http://api.test.local without a live API");
test.use({ timezoneId: ZONE });

/** A day a few days ahead (YYYY-MM-DD on the business's clock) and its 10:00 there (Port of Spain is UTC-4, no DST). */
function slotDay(): { day: string; startIso: string } {
  const d = new Date(Date.now() + 4 * 24 * 3600_000);
  const day = d.toISOString().slice(0, 10);
  return { day, startIso: `${day}T14:00:00.000Z` };
}

type Store = {
  currency: "TTD" | "USD";
  /** What GET /site/storefront/public/:slug/gateways lists. */
  gatewayIds: string[];
  /** The provider methods the booking route takes (with the store's own slug). */
  takes: string[];
  /** What the booking create answers on success. */
  booked: Record<string, unknown>;
};

/** Answers every API read the store page makes; records each booking POST's body. */
async function mockStore(page: Page, store: Store): Promise<Array<Record<string, unknown>>> {
  const bookings: Array<Record<string, unknown>> = [];
  const { startIso } = slotDay();
  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
  await page.route(`${API}/**`, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" } });
    }
    const url = new URL(req.url());
    const path = url.pathname;
    if (req.method() === "GET") {
      if (path === `/identity/businesses/slug/${SLUG}`) {
        return json(route, 200, {
          id: BIZ_ID, name: "Renee's Hair Studio", slug: SLUG, timezone: ZONE, currency: store.currency, storeEnabled: true,
          country: "TT", gettingPaid: { cash: true, bankTransfer: null },
        });
      }
      if (path === `/site/storefront/public/${SLUG}`) {
        return json(route, 200, {
          storeCheckout: false,
          serviceBookingInfo: [{ serviceId: SERVICE.id, staff: [STAFF], depositDue: 0, currency: store.currency }],
        });
      }
      if (path === `/site/storefront/public/${SLUG}/gateways`) return json(route, 200, store.gatewayIds.map((id) => ({ id })));
      if (path === `${BOOK_PATH}/services`) return json(route, 200, [{ ...SERVICE, currency: store.currency }]);
      if (path === `${BOOK_PATH}/staff`) return json(route, 200, [STAFF]);
      if (path === `${BOOK_PATH}/slots`) return json(route, 200, { date: url.searchParams.get("date"), slots: [startIso] });
      if (path === `/commerce/public/businesses/${BIZ_ID}/products`) return json(route, 200, []);
      return json(route, 404, { message: "Not Found" });
    }
    if (req.method() === "POST" && path === BOOK_PATH) {
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>;
      bookings.push(body);
      const method = body.paymentMethod;
      if (method === "PAYPAL" || method === "WIPAY") {
        // SWP-BOOKING-PAYMENT-GATE: a provider method only for a business that takes it, through its own slug.
        if (!store.takes.includes(method) || body.storefrontSlug !== SLUG) {
          const name = method === "PAYPAL" ? "PayPal" : "WiPay";
          return json(route, 400, { statusCode: 400, code: "PAYMENT_METHOD_NOT_OFFERED", message: `${name} is not offered by this business: choose another payment method` });
        }
      }
      return json(route, 201, store.booked);
    }
    // Store events and anything else the page sends: accepted, nothing to read.
    return json(route, 200, {});
  });
  return bookings;
}

/** From /book/<slug> to the Payment step: the service in the cart, the customer's details, staff, day and time. */
async function toPaymentStep(page: Page): Promise<void> {
  const { day } = slotDay();
  await page.goto(`/book/${SLUG}`);
  await page.getByText(SERVICE.name, { exact: true }).first().click();
  await page.getByRole("button", { name: /^add to cart$/i }).filter({ visible: true }).first().click();
  // The item's detail, once the service is in the cart (its close control is an unnamed X; the backdrop closes it).
  const inCart = page.getByRole("button", { name: /in cart/i }).filter({ visible: true });
  await expect(inCart.first()).toBeVisible();
  const close = page.getByRole("button", { name: /^close$/i }).filter({ visible: true });
  if (await close.count()) await close.first().click();
  else await page.mouse.click(5, 5);
  await expect(inCart).toHaveCount(0);
  await page.getByRole("button", { name: /open cart/i }).filter({ visible: true }).first().click();
  // The cart slides in (cart-drawer.tsx slideUp 300 ms): nothing in it is pressed until it is still (FU-E2E-SWEEP-OPENCART-STILL).
  await untilStill(page.getByRole("dialog", { name: /shopping cart/i }), "the cart");
  await page.getByRole("button", { name: /proceed to checkout/i }).filter({ visible: true }).first().click();
  await page.getByPlaceholder("John", { exact: true }).fill("Nadia");
  await page.getByPlaceholder("Doe", { exact: true }).fill("Customer");
  await page.getByPlaceholder("john@example.com").fill("nadia@fu-bpm.test.local");
  await page.getByRole("button", { name: /^continue$/i }).filter({ visible: true }).first().click();
  const staffChoice = page.getByRole("button", { name: new RegExp(STAFF.name) }).filter({ visible: true });
  if (await staffChoice.count()) await staffChoice.first().click();
  await page.locator('input[type="date"]').first().fill(day);
  await page.getByRole("button", { name: /^10:00(\s?AM)?$/i }).filter({ visible: true }).first().click();
  await page.getByRole("button", { name: /^continue$/i }).filter({ visible: true }).first().click();
  await expect(page.getByRole("button", { name: /place order/i }).first(), "the Payment step").toBeVisible();
}

/** Chooses a payment method by its option's name, accepts the terms and presses Place Order. */
async function placeWith(page: Page, method: RegExp): Promise<void> {
  await page.getByRole("button", { name: method }).filter({ visible: true }).first().click();
  // The terms checkbox is visually hidden behind its label: the customer presses the label's text.
  await page.getByText(/I agree to the terms of service/i).first().click();
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  const placeOrder = page.getByRole("button", { name: /place order/i }).first();
  await expect(placeOrder).toBeEnabled();
  await placeOrder.click();
}

/**
 * FU-BOOKING-PAY-METHOD-MINORS: the confirmation card's visible text, whitespace folded. The check is scoped to the
 * card (the innermost block holding its heading and its Continue Shopping button), not the whole page, so store
 * chrome elsewhere on the page neither passes nor fails it.
 */
async function confirmationText(page: Page): Promise<string> {
  const card = page
    .locator("div")
    .filter({ has: page.getByRole("heading", { name: "Booking Confirmed!" }) })
    .filter({ has: page.getByRole("button", { name: /continue shopping/i }) })
    .last();
  await expect(card).toBeVisible();
  return (await card.innerText()).replace(/\s+/g, " ");
}

test.describe("FU-BOOKING-PAGE-PAYMENT-METHOD: the booking page sends its method and slug, and never confirms a payment that has not happened", () => {
  test("a TTD store without PayPal: no PayPal is offered, the Cash booking names CASH and the store's slug, and nothing says PayPal", async ({ page }) => {
    const bookings = await mockStore(page, { currency: "TTD", gatewayIds: [], takes: [], booked: { success: true, bookingId: "bk_fu_bpm_1" } });
    await toPaymentStep(page);
    await expect(page.getByRole("button", { name: /paypal/i })).toHaveCount(0);
    await placeWith(page, /cash/i);
    await expect(page.getByRole("heading", { name: "Booking Confirmed!" })).toBeVisible();
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ paymentMethod: "CASH", storefrontSlug: SLUG, serviceId: SERVICE.id });
    const confirmation = await confirmationText(page);
    // The scope holds the confirmation's Payment row (Cash), so the check below reads the right block.
    expect(confirmation).toMatch(/Payment Cash \/ Manual/);
    expect(confirmation).not.toMatch(/paypal/i);
  });

  test("a TTD store without PayPal offered PayPal anyway: the route refuses it, the customer is asked to choose another method, and no 'Payment: PayPal' is shown", async ({ page }) => {
    // The gateway answer still lists PayPal (read before the owner removed their keys); the booking route does not take it.
    const bookings = await mockStore(page, { currency: "TTD", gatewayIds: ["paypal"], takes: [], booked: { success: true, bookingId: "bk_fu_bpm_2" } });
    await toPaymentStep(page);
    await placeWith(page, /paypal/i);
    await expect(page.getByText(/choose another payment method/i).first()).toBeVisible();
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ paymentMethod: "PAYPAL", storefrontSlug: SLUG });
    await expect(page.getByRole("heading", { name: "Booking Confirmed!" })).toHaveCount(0);
    // Still on the Payment step: another method can be chosen.
    await expect(page.getByRole("button", { name: /place order/i }).first()).toBeVisible();
  });

  test("D-244 a USD store that takes PayPal: the booking names PAYPAL and the slug, and the customer lands on the booking's invoice pay link", async ({ page, baseURL }) => {
    const payLink = new URL(`/public/invoice/${PAY_TOKEN}`, baseURL ?? "http://localhost:5000").toString();
    const bookings = await mockStore(page, {
      currency: "USD",
      gatewayIds: ["paypal"],
      takes: ["PAYPAL"],
      booked: { success: true, bookingId: "bk_fu_bpm_3", invoiceId: "inv_fu_bpm_3", invoiceUrl: payLink },
    });
    await toPaymentStep(page);
    await placeWith(page, /paypal/i);
    await page.waitForURL(`**/public/invoice/${PAY_TOKEN}`);
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ paymentMethod: "PAYPAL", storefrontSlug: SLUG });
  });
});
