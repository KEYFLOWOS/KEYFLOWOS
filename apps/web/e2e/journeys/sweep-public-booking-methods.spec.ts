import { test, expect, API_URL, RUN, anonymousContext, settle, untilStill, type Tenant } from "./journey-helpers";
import { offeredPaymentMethods } from "./journey-text";
import type { APIRequestContext, Locator, Page } from "@playwright/test";

/**
 * W11-STOREFRONT-PAYPAL-LIST, the browser half (sweep BUG-037; F-21 web half; owner rulings D-106, D-138). The jsdom
 * half is src/app/book/[slug]/components/__tests__/checkout-flow-paypal-currency.test.tsx (CFP-03, CFP-05, CFP-06,
 * CFP-07).
 *
 * The sweep's step: a customer of a TTD business with no PayPal (and no WiPay) of its own checks out on the public
 * page /book/<slug>, and the Payment step lists PayPal. The checkout listed PayPal until the server's gateway list
 * (GET /site/storefront/public/:slug/gateways?currency=) answered, and whenever that read failed.
 *
 * Live only (E2E_LIVE=1; README in e2e/journeys), once in each of the phone (375x812) and desktop (1440x900)
 * projects. Nothing is mocked: the real API answers every call, including the gateway read. The customer's browser only delays that read (page.route holds it, then
 * route.continue() sends it to the API unchanged and the API's own answer comes back), so the step is read both while
 * the answer is pending and after it has arrived. In both, the Payment step offers cash only.
 */

const auth = (t: Tenant) => ({ Authorization: `Bearer ${t.token}` });
const stamp = () => `${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 1e3)}`;

async function api<T = Record<string, unknown>>(
  request: APIRequestContext,
  owner: Tenant,
  method: "GET" | "POST" | "PATCH",
  path: string,
  data?: unknown,
): Promise<T> {
  const res = await request.fetch(`${API_URL}${path}`, { method, headers: auth(owner), data });
  const text = await res.text();
  expect(res.status(), `${method} ${path}: ${text.slice(0, 400)}`).toBe(method === "POST" ? 201 : 200);
  return (text ? JSON.parse(text) : null) as T;
}

/**
 * The store checkout is offered only to a business that already sells (WEDGE-HIDE-STORE, D-304; journey G's
 * seedPastSale): one cash counter sale, as + New > Quick sale makes it.
 */
async function seedPastSale(request: APIRequestContext, owner: Tenant): Promise<void> {
  const product = await api<{ id: string }>(request, owner, "POST", `/commerce/businesses/${owner.businessId}/products`, {
    name: `Earlier sale ${stamp()}`,
    price: 10,
    currency: owner.currency,
    category: "PRODUCT",
  });
  await api(request, owner, "POST", `/marketplace/businesses/${owner.businessId}/quick-sales`, {
    items: [{ productId: product.id, quantity: 1 }],
    paymentMethod: "cash",
  });
}

/** The owner puts a product on the store from Your page's catalog ("Add to store"). */
async function addToStore(page: Page, name: string): Promise<void> {
  await page.goto("/app/store?tab=catalog");
  await settle(page, 1_000);
  const row = page.locator("tr, li, [role=row], [role=listitem], [role=option], article").filter({ hasText: name }).last();
  await expect(row, `Your page lists '${name}'`).toBeVisible();
  const done = page.waitForResponse((r) => ["POST", "PATCH", "PUT"].includes(r.request().method()) && r.status() < 400 && r.url().startsWith(API_URL));
  await row.getByRole("button", { name: /add to store/i }).click();
  await done;
  await expect(row.getByRole("button", { name: /remove from store/i }), `'${name}' is on the store`).toBeVisible();
}

/** The open cart (the "Shopping cart" dialog), opening it when it is closed. */
async function openCart(page: Page): Promise<Locator> {
  const cart = page.getByRole("dialog", { name: /shopping cart|^(your )?cart$/i });
  if (!(await cart.isVisible().catch(() => false))) {
    const door = page.getByRole("button", { name: /open cart|^cart\b|view cart/i }).filter({ visible: true }).first();
    for (const close of [() => page.keyboard.press("Escape"), () => page.mouse.click(5, 5)]) {
      if (await door.click({ trial: true, timeout: 3_000 }).then(() => true).catch(() => false)) break;
      await close();
    }
    await door.click();
  }
  await expect(cart, "the cart opens").toBeVisible();
  // The sheet slides in (cart-drawer.tsx slideUp 300 ms on a phone): nothing in it is pressed until it is still
  // (FU-E2E-SWEEP-OPENCART-STILL, as journey G's openCart).
  await untilStill(cart, "the cart");
  return cart;
}

/** The product's card on the store: its Add (or its detail's Add to Cart). */
async function putInCart(page: Page, name: string): Promise<void> {
  await expect(page.getByText(name, { exact: true }).first(), `the store lists '${name}'`).toBeVisible();
  const card = page.locator("div, article, li").filter({ has: page.getByText(name, { exact: true }) }).filter({ has: page.getByRole("button") }).last();
  const add = card.getByRole("button", { name: /^add( to cart)?$/i });
  if (await add.count()) await add.first().click();
  else {
    await page.getByText(name, { exact: true }).first().click();
    await page.getByRole("button", { name: /^add to cart$/i }).filter({ visible: true }).first().click();
  }
  const detail = page.getByRole("dialog").filter({ visible: true }).filter({ hasNot: page.getByRole("button", { name: /proceed to checkout/i }) });
  await detail.first().waitFor({ state: "visible", timeout: 500 }).catch(() => {});
  if (await detail.count()) {
    const close = detail.first().getByRole("button", { name: /^close$/i }).filter({ visible: true });
    if (await close.count()) await close.first().click().catch(() => {});
    else await page.keyboard.press("Escape");
    // eslint-disable-next-line no-restricted-syntax -- bounded wait: give the detail up to 5 s to close before the sweep moves on to the next item
    await expect(detail, "the item's detail closes").toHaveCount(0, { timeout: 5_000 }).catch(() => {});
  }
}

/** Proceed to Checkout, the customer's details, Continue (and the delivery address when asked), to the Payment step. */
async function toPaymentStep(page: Page): Promise<void> {
  const cart = await openCart(page);
  await cart.getByRole("button", { name: /proceed to checkout|checkout/i }).first().click();
  const input = (placeholder: string) => page.getByPlaceholder(placeholder, { exact: true }).filter({ visible: true }).first();
  await input("John").fill("Keisha");
  await input("Doe").fill(`Buyer${stamp()}`);
  await input("john@example.com").fill(`keisha.${stamp()}@v99h.test.local`);
  const phone = page.getByPlaceholder(/555|868/).filter({ visible: true });
  if (await phone.count()) await phone.first().fill("+18687004321");
  await page.getByRole("button", { name: /^continue$/i }).filter({ visible: true }).first().click();
  const street = page.getByPlaceholder("123 Main Street").filter({ visible: true });
  await street.first().waitFor({ state: "visible", timeout: 3_000 }).catch(() => {});
  if (await street.count()) {
    await street.first().fill("5 Southern Main Road");
    const city = page.getByPlaceholder("Port of Spain").filter({ visible: true });
    if (await city.count()) await city.first().fill("Chaguanas");
    await page.getByRole("button", { name: /^continue$/i }).filter({ visible: true }).first().click();
  }
  await expect(page.getByRole("button", { name: /place order/i }).first(), "the Payment step").toBeVisible();
}

/** The methods the Payment step offers (its choices: buttons, radios, options, labels). */
async function paymentChoices(page: Page): Promise<string[]> {
  const choices = await page.locator("button, [role=radio], [role=option], label").filter({ visible: true }).allInnerTexts();
  return offeredPaymentMethods(choices.join("\n"));
}

test.describe("BUG-037: the public page's Payment step offers only what the business can take", () => {
  // Once per project: the phone (375x812) and desktop (1440x900) projects set the viewport (FU-L-010; the loop over
  // both viewports here, inside a folder both projects run, ran the case four times).
  test.use({ tenantOptions: { sells: "products", currency: "TTD" } });

  test("a TTD business with no PayPal and no WiPay: Cash only, while the gateway answer is pending and after it arrives", async ({ page, request, owner, browser }) => {
    test.setTimeout(4 * 60_000);
    const name = `Doubles box ${stamp()}`;
    const slug = `${RUN.replace(/_/g, "-")}-pay-${test.info().project.name}-${stamp()}`.toLowerCase().replace(/[^a-z0-9-]/g, "-");

    await test.step("the business already sells, has a store, and puts one product on it", async () => {
      await seedPastSale(request, owner);
      await api(request, owner, "PATCH", `/identity/businesses/${owner.businessId}`, { slug, storeEnabled: true });
      await api(request, owner, "POST", `/commerce/businesses/${owner.businessId}/products`, { name, price: 25, currency: "TTD", category: "PRODUCT" });
      await addToStore(page, name);
    });

    await test.step("the server's gateway list for a TTD cart carries neither PayPal nor WiPay", async () => {
      const res = await request.get(`${API_URL}/site/storefront/public/${slug}/gateways?currency=TTD`);
      expect(res.status(), await res.text()).toBe(200);
      const ids = ((await res.json()) as Array<{ id: string }>).map((g) => g.id);
      expect(ids, "the business has no PayPal or WiPay of its own (D-138)").not.toContain("paypal");
      expect(ids).not.toContain("wipay");
    });

    const customer = await anonymousContext(browser, { who: "customer" });
    const shop = await customer.newPage();
    const gatewayRead = (url: string) => url.startsWith(`${API_URL}/site/storefront/public/${slug}/gateways`);
    // The store page's trust bar reads the same list (cartCurrency, which is the business's TTD before the cart has
    // an item), and the web's apiGet shares a read still in flight, so a read held before the checkout opens would be
    // joined by the checkout instead of the checkout sending its own. Reads before the checkout opens therefore go
    // straight to the API, and the trust bar's TTD read is answered before holding starts; only reads sent once the
    // checkout opens (which mounts CheckoutFlow in place of the store page) are held, then sent to the API unchanged.
    // A held read the browser gave up on (its 30 s timeout) gets no answer, so the answered-reads check below fails.
    let holding = false;
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { release = resolve; });
    let asked = 0;
    let sent = 0;
    await shop.route(`${API_URL}/site/storefront/public/${slug}/gateways*`, async (route) => {
      if (!holding) return route.continue();
      asked += 1;
      await held;
      // In Chromium, continuing a read the browser has already aborted (its 30 s timeout) does not throw, so such a
      // read is counted here too; it gets no answer, and the answered-reads check below is what fails on it.
      await route.continue();
      sent += 1;
    });

    await test.step("while the gateway answer is pending, the Payment step offers cash only", async () => {
      // The trust bar's TTD read, sent on page load; registered before the page opens so its answer is not missed
      // (none when the page shows no trust bar, and then nothing on the page reads the list before the checkout).
      const trustBarRead = shop.waitForResponse((r) => gatewayRead(r.url()) && r.url().includes("currency=TTD"), { timeout: 15_000 }).catch(() => null);
      await shop.goto(`/book/${slug}`);
      await settle(shop, 1_000);
      await trustBarRead;
      await putInCart(shop, name);
      // The trust bar's read was answered above, and adding a TTD item leaves its currency (TTD) unchanged, so no read
      // of the list is in flight when holding starts; were one still in flight, the checkout would join it, nothing
      // would be held, and the poll below would fail.
      await settle(shop, 500);
      holding = true;
      await toPaymentStep(shop);
      await expect.poll(() => asked, { message: "the checkout's own gateway read is sent and held" }).toBeGreaterThan(0);
      // At df9b2b47: ["cash", "paypal"], with PayPal the default.
      expect(await paymentChoices(shop)).toEqual(["cash"]);
    });

    await test.step("once the answer arrives, the Payment step still offers cash only", async () => {
      const answers: number[] = [];
      shop.on("response", (r) => { if (gatewayRead(r.url())) answers.push(r.status()); });
      release();
      await expect.poll(() => sent, { message: "every held read is sent to the API" }).toBe(asked);
      await expect.poll(() => answers.length, { message: "the API answers every held read" }).toBeGreaterThanOrEqual(asked);
      expect(answers.every((status) => status === 200), JSON.stringify(answers)).toBe(true);
      await settle(shop, 500);
      expect(await paymentChoices(shop)).toEqual(["cash"]);
    });
  });
});
