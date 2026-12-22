/**
 * QUICK-SALE-WEB (journey L; owner rulings D-155 'quicksale', D-160, D-164, D-153 'whatsapp', D-263 'wedge',
 * D-300 'store-gate'): + New > Quick sale, one phone-first screen over POST .../quick-sales (QUICK-SALE-SERVER).
 *
 * The screen (/app/commerce/quick-sale) lists the catalog's products; each is picked by its quantity field (labelled
 * with the item's name) or its + / -; the payment method is a choice of Cash or Bank transfer; naming a customer is
 * optional; one press of "Complete sale" sends ONE write (an idempotency key held across a retry, so a second press
 * or a retry after a failure never records a second sale) and shows the receipt: a WhatsApp share of the receipt link
 * (lib/whatsapp.ts, WA-HELPER) and its QR code (the qrcode dependency). The money, stock, ledger and COGS are the
 * server's (QuickSaleService through StoreOrderService.completeCheckout); the screen sends product ids, quantities,
 * the method and the customer, never a price or a total.
 *
 * The store gate (D-263, D-300; WEDGE-HIDE-STORE): Quick sale is offered only to a business whose legacy answer names
 * `store` (lib/api/legacy-modules.ts), and fails closed while that answer is unknown or its read failed: no menu
 * entry, and the screen reached by its address shows no form and reads nothing behind it.
 *
 *   QSW-01  RED-BEFORE  + New offers Quick sale (to /app/commerce/quick-sale) to a business whose answer names `store`
 *   QSW-02  control     a business whose answer does not name `store`, a refused read, a malformed answer, and an answer
 *                       not in yet: no entry (a network failure is the helper's own case, legacy-modules.test.tsx
 *                       WHS-W*: here its client's retries would outlive the test)
 *   QSW-03  RED-BEFORE  the screen, for a business off the store list: no form, no products or customers read
 *   QSW-04  RED-BEFORE  the screen while the answer is not in: no form and nothing read; the form once it names `store`
 *   QSW-05  RED-BEFORE  a cash sale with no customer: 3 and 2 picked, one press sends one POST with ids, quantities and
 *                       "cash" (no price, no total, no contact), and the receipt shows
 *   QSW-06  RED-BEFORE  a bank-transfer sale naming a customer sends "bank_transfer" and the contact's id
 *   QSW-07  RED-BEFORE  the receipt: WhatsApp opens wa.me with the /pay/link/<token> receipt link; the QR code shows
 *   QSW-08  RED-BEFORE  one press, one write: a double press sends one POST; a refused sale says why, and the retry
 *                       carries the same idempotency key
 *   QSW-09  RED-BEFORE  form checks (RND-D 3.7): each quantity field is labelled with its item, the confirm is disabled
 *                       with nothing picked, and the result is announced (role=status)
 *   QSW-10  control     + / - pick and drop an item; a service is not listed (a counter sale is of goods)
 *
 * Correctness review round 1 (REJECTED at 62322bd62, B1 and N1 to N4):
 *
 *   QSW-11  RED-BEFORE  B1: a business with a default tax rate (12.5%) is shown the subtotal, the tax and the total the
 *                       server will record (QuickSaleService: computeDocumentAmounts over the business's
 *                       defaultTaxRate, D-13 cents), before the press; the receipt shows the server's three figures
 *   QSW-12  RED-BEFORE  B1: a rate of none is no tax (the server reads it as 0): the total is the subtotal
 *   QSW-13  RED-BEFORE  B1: a rate that is absent or unreadable (missing from the response, or the read failed): the
 *                       figure is "Subtotal before tax", with a line saying the business's tax is added when the sale is recorded
 *   QSW-14  RED-BEFORE  N1: a business switch while the screen is open: the items and the write follow the business
 *                       selected now, never the one the screen opened with
 *   QSW-15  RED-BEFORE  N3: a write lost in transit says to check the connection (not the transport's own words)
 *   QSW-16  RED-BEFORE  N4: a fractional quantity is not truncated: the field keeps it, says whole units only, and the
 *                       sale cannot be completed (the server takes whole quantities, CreateQuickSaleDto @IsInt)
 *   QSW-17  RED-BEFORE  N2: items in two currencies cannot be sold together: the screen says so before any write
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { settle } from "@/test/settle";

const BIZ = "biz_qsw";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce/quick-sale",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("@/components/key/key-agent", () => ({ openKey: vi.fn() }));
vi.mock("@/lib/business-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/business-settings")>()),
  useBusinessSettings: () => ({ businessId: BIZ, status: "ready", error: null, sells: "products" }),
}));
vi.mock("qrcode", () => ({
  default: { toDataURL: vi.fn(async (text: string) => `data:image/png;base64,${btoa(text).slice(0, 16)}`) },
}));
// The customer picker is the app's ContactSelect (its own tests cover its search); here a stand-in that names one.
vi.mock("@/components/contacts/contact-select", () => ({
  ContactSelect: ({ value, onChange, placeholder }: { value: string; onChange: (id: string, c?: unknown) => void; placeholder?: string }) => (
    <div>
      <input role="combobox" aria-controls="customer-options" aria-expanded={false} aria-label="Customer" placeholder={placeholder} value={value} readOnly />
      <button type="button" onClick={() => onChange("contact_ravi", { id: "contact_ravi", firstName: "Ravi", lastName: "Walkin" })}>
        pick Ravi
      </button>
    </div>
  ),
}));

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status < 300 ? "OK" : "Error",
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
    clone() { return jsonResponse(status, body); },
  } as unknown as Response;
}

const PRODUCTS = [
  { id: "p_doubles", name: "Doubles", price: 6, currency: "TTD", category: "PRODUCT", isActive: true },
  { id: "p_juice", name: "Sorrel juice", price: 12, currency: "TTD", category: "PRODUCT", isActive: true },
  { id: "p_haircut", name: "Haircut", price: 80, currency: "TTD", category: "SERVICE", isActive: true },
  { id: "p_soda", name: "Imported soda", price: 3, currency: "USD", category: "PRODUCT", isActive: true },
];
const BIZ_Y = "biz_qsw_y";
const PRODUCTS_Y = [{ id: "p_chow", name: "Mango chow", price: 15, currency: "TTD", category: "PRODUCT", isActive: true }];

const SALE = {
  order: { id: "ord_1", orderNumber: "QS-ABC-123", subtotal: 42, taxAmount: 0, total: 42, currency: "TTD", paymentStatus: "PAID" },
  invoice: { id: "inv_1", invoiceNumber: "INV-1", status: "PAID", subtotal: 42, taxAmount: 0, total: 42, currency: "TTD", contactId: "c_walkin" },
  payment: { id: "pay_1", amount: 42, currency: "TTD", method: "cash", status: "SUCCESSFUL", providerPaymentId: null },
  receiptToken: "tok_receipt_abcdefghijklmnop",
  receiptPath: "/commerce/public/invoice-link/tok_receipt_abcdefghijklmnop/receipt",
  replayed: false,
};
/** The same sale for a business whose default tax rate is 12.5%: the server's subtotal, tax and total. */
const SALE_TAXED = {
  ...SALE,
  order: { ...SALE.order, subtotal: 42, taxAmount: 5.25, total: 47.25 },
  invoice: { ...SALE.invoice, subtotal: 42, taxAmount: 5.25, total: 47.25 },
  payment: { ...SALE.payment, amount: 47.25 },
};

type Legacy = { status: number; body: unknown } | "hold";
interface Call { method: string; path: string; body: unknown }
interface ServeOptions {
  /** GET /identity/businesses/:b (the business read): its answer; none answers 404. */
  business?: { status: number; body: unknown };
  /** Optional products list for BIZ (defaults to PRODUCTS). */
  products?: typeof PRODUCTS;
  /** The quick-sale POST fails in transit (fetch rejects). */
  postFails?: boolean;
  /** Hold the quick-sale POST until releasePost() is called. */
  holdPost?: boolean;
}

/**
 * Stubs fetch for BIZ and BIZ_Y alike: the legacy answer, the business read, the products list and the quick-sale
 * write (answers in order, last repeats).
 */
function serve(legacy: Legacy, saleAnswers: Array<{ status: number; body: unknown }> = [{ status: 201, body: SALE }], options: ServeOptions = {}) {
  const calls: Call[] = [];
  let release: () => void = () => {};
  let releasePost: () => void = () => {};
  let sales = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ method, path: pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (/\/identity\/businesses\/[^/]+\/legacy-modules$/.test(pathname)) {
      if (legacy === "hold") {
        await new Promise<void>((resolve) => { release = resolve; });
        return jsonResponse(200, ["store"]);
      }
      return jsonResponse(legacy.status, legacy.body);
    }
    if (/\/identity\/businesses\/[^/]+$/.test(pathname)) {
      const answer = options.business ?? { status: 404, body: { message: "not in this test" } };
      return jsonResponse(answer.status, answer.body);
    }
    const products = pathname.match(/\/commerce\/businesses\/([^/]+)\/products$/);
    if (products) {
      const list = products[1] === BIZ_Y ? PRODUCTS_Y : (options.products ?? PRODUCTS);
      return jsonResponse(200, { data: list, total: list.length, page: 1, pageSize: 100, totalPages: 1 });
    }
    if (method === "POST" && /\/marketplace\/businesses\/[^/]+\/quick-sales$/.test(pathname)) {
      if (options.holdPost) {
        await new Promise<void>((resolve) => { releasePost = resolve; });
      }
      if (options.postFails) throw new TypeError("Failed to fetch");
      const answer = saleAnswers[Math.min(sales, saleAnswers.length - 1)];
      sales += 1;
      return jsonResponse(answer.status, answer.body);
    }
    return jsonResponse(404, { message: "not in this test" });
  }));
  return { calls, release: () => release(), releasePost: () => releasePost() };
}

const STORE = { status: 200, body: ["store"] };
const NOT_STORE = { status: 200, body: ["payroll"] };

const saleWrites = (calls: Call[]) => calls.filter((c) => c.method === "POST" && c.path.endsWith("/quick-sales"));
const readsBehind = (calls: Call[]) => calls.filter((c) => !c.path.endsWith("/legacy-modules"));
const taxed = (rate: number | null) => ({ status: 200, body: { id: BIZ, name: "Counter Co", defaultTaxRate: rate } });

async function mountMenu() {
  const { NewEntityMenu } = await import("@/components/layout/new-entity-menu");
  render(<NewEntityMenu onClose={vi.fn()} levels={{ revenue: "write", crm: "write" }} />);
}

async function mountPage() {
  const { default: QuickSalePage } = await import("../page");
  render(<QuickSalePage />);
}

const quickSaleEntry = () => screen.queryByRole("menuitem", { name: /quick sale/i });
const qty = (name: string) => screen.getByRole("spinbutton", { name: new RegExp(`quantity.*${name}`, "i") }) as HTMLInputElement;
const confirm = () => screen.getByRole("button", { name: /^complete sale/i }) as HTMLButtonElement;

beforeEach(async () => {
  window.localStorage.setItem("kf_business_id", BIZ);
  window.localStorage.setItem("activeBusinessId", BIZ);
  nav.push.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  (await import("@/lib/api/legacy-modules")).resetLegacyModulesForTests();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("QUICK-SALE-WEB: + New > Quick sale (store gate)", () => {
  it("QSW-01 RED-BEFORE: + New offers Quick sale to a business whose legacy answer names the store", async () => {
    const api = serve(STORE);
    await mountMenu();
    await settle(20);
    const entry = quickSaleEntry();
    expect(entry, "+ New lists Quick sale").not.toBeNull();
    expect(entry!.getAttribute("href")).toBe("/app/commerce/quick-sale");
    expect(api.calls.map((c) => c.path)).toEqual([`/identity/businesses/${BIZ}/legacy-modules`]);
  });

  for (const [what, legacy] of [
    ["an answer without the store", NOT_STORE],
    ["a refused read", { status: 403, body: { message: "Forbidden" } }],
    ["a malformed answer", { status: 200, body: { modules: ["store"] } }],
  ] as const) {
    it(`QSW-02 control: ${what} offers no Quick sale (the other doors stay)`, async () => {
      serve(legacy as Legacy);
      await mountMenu();
      await settle(20);
      expect(quickSaleEntry()).toBeNull();
      expect(screen.getByRole("menuitem", { name: /^invoice/i })).toBeInTheDocument();
    });
  }

  it("QSW-02b control: while the answer is not in, there is no Quick sale; it appears once the answer names the store", async () => {
    const api = serve("hold");
    await mountMenu();
    await settle(20);
    expect(quickSaleEntry()).toBeNull();
    api.release();
    await settle(20);
    expect(quickSaleEntry()).not.toBeNull();
  });

  it("QSW-03 RED-BEFORE: the screen for a business off the store list shows no form and reads nothing behind it", async () => {
    const api = serve(NOT_STORE);
    await mountPage();
    await settle(30);
    expect(screen.queryByRole("button", { name: /^complete sale/i })).toBeNull();
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(screen.getByText(/quick sale is not available/i)).toBeInTheDocument();
    expect(readsBehind(api.calls)).toEqual([]);
  });

  it("QSW-04 RED-BEFORE: while the answer is not in, no form and no read; the form once it names the store", async () => {
    const api = serve("hold");
    await mountPage();
    await settle(30);
    expect(screen.queryByRole("button", { name: /^complete sale/i })).toBeNull();
    expect(readsBehind(api.calls)).toEqual([]);
    api.release();
    await settle(30);
    expect(confirm()).toBeInTheDocument();
    expect(qty("Doubles")).toBeInTheDocument();
  });
});

describe("QUICK-SALE-WEB: the quick-sale screen", () => {
  it("QSW-05 RED-BEFORE: a cash sale with no customer is one POST of ids, quantities and cash, and the receipt shows", async () => {
    const api = serve(STORE);
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "3" } });
    fireEvent.change(qty("Sorrel juice"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("radio", { name: /^cash$/i }));
    expect(screen.getByRole("radio", { name: /^cash$/i }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(confirm());
    await settle(30);
    const writes = saleWrites(api.calls);
    expect(writes).toHaveLength(1);
    const body = writes[0].body as Record<string, unknown>;
    expect(body.items).toEqual([
      { productId: "p_doubles", quantity: 3 },
      { productId: "p_juice", quantity: 2 },
    ]);
    expect(body.paymentMethod).toBe("cash");
    expect(body).not.toHaveProperty("contactId");
    expect(body).not.toHaveProperty("total");
    expect(body).not.toHaveProperty("price");
    expect(typeof body.idempotencyKey).toBe("string");
    const status = screen.getByRole("status");
    expect(status.textContent).toMatch(/sale complete/i);
    expect(status.textContent).toContain("QS-ABC-123");
    expect(status.textContent).toContain("TTD 42.00");
  });

  it("QSW-06 RED-BEFORE: a bank-transfer sale naming a customer sends bank_transfer and the contact's id", async () => {
    const api = serve(STORE);
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Sorrel juice"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("radio", { name: /^bank transfer$/i }));
    fireEvent.click(screen.getByRole("button", { name: /pick ravi/i }));
    fireEvent.click(confirm());
    await settle(30);
    const body = saleWrites(api.calls)[0].body as Record<string, unknown>;
    expect(body.paymentMethod).toBe("bank_transfer");
    expect(body.contactId).toBe("contact_ravi");
    expect(body.items).toEqual([{ productId: "p_juice", quantity: 1 }]);
  });

  it("QSW-07 RED-BEFORE: the receipt shares the /pay/link/<token> link by WhatsApp and shows it as a QR code", async () => {
    serve(STORE);
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "2" } });
    fireEvent.click(confirm());
    await settle(30);
    const wa = screen.getByRole("link", { name: /whatsapp/i }) as HTMLAnchorElement;
    const target = new URL(wa.href);
    expect(target.hostname).toBe("wa.me");
    const text = target.searchParams.get("text") ?? "";
    expect(text).toContain(`${window.location.origin}/pay/link/${SALE.receiptToken}`);
    expect(screen.queryByRole("img", { name: /qr/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /qr code/i }));
    await settle(30);
    const img = screen.getByRole("img", { name: /qr/i }) as HTMLImageElement;
    expect(img.getAttribute("src")).toMatch(/^data:image\/png/);
  });

  it("QSW-08 RED-BEFORE: one press is one write; a refused sale says why and the retry carries the same key", async () => {
    const api = serve(STORE, [
      { status: 400, body: { message: "Not enough stock for Doubles" } },
      { status: 201, body: SALE },
    ]);
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "3" } });
    fireEvent.click(confirm());
    fireEvent.click(confirm());
    await settle(30);
    expect(saleWrites(api.calls)).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toMatch(/not enough stock/i);
    expect(screen.queryByRole("link", { name: /whatsapp/i })).toBeNull();
    fireEvent.click(confirm());
    await settle(30);
    const writes = saleWrites(api.calls);
    expect(writes).toHaveLength(2);
    const [first, second] = writes.map((w) => (w.body as { idempotencyKey: string }).idempotencyKey);
    expect(second).toBe(first);
    expect(screen.getByRole("status").textContent).toMatch(/sale complete/i);
  });

  it("QSW-09 RED-BEFORE: labelled quantities, no confirm with nothing picked, the result announced", async () => {
    serve(STORE);
    await mountPage();
    await settle(30);
    expect(qty("Doubles").getAttribute("aria-label")).toMatch(/quantity of doubles/i);
    expect(confirm().disabled).toBe(true);
    fireEvent.change(qty("Doubles"), { target: { value: "1" } });
    expect(confirm().disabled).toBe(false);
    fireEvent.click(confirm());
    await settle(30);
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
    // A new sale starts empty, with a new key.
    fireEvent.click(screen.getByRole("button", { name: /new sale/i }));
    expect(qty("Doubles").value).toBe("");
  });

  it("QSW-10 control: + and - pick and drop an item; a service is not listed", async () => {
    serve(STORE);
    await mountPage();
    await settle(30);
    expect(screen.queryByText("Haircut")).toBeNull();
    const row = qty("Doubles").closest("li")!;
    fireEvent.click(within(row).getByRole("button", { name: /add one/i }));
    fireEvent.click(within(row).getByRole("button", { name: /add one/i }));
    expect(qty("Doubles").value).toBe("2");
    fireEvent.click(within(row).getByRole("button", { name: /remove one/i }));
    expect(qty("Doubles").value).toBe("1");
    fireEvent.click(within(row).getByRole("button", { name: /remove one/i }));
    expect(qty("Doubles").value).toBe("");
    expect(confirm().disabled).toBe(true);
  });
});

describe("QUICK-SALE-WEB review round 1: the figures shown are the sale's", () => {
  const pick = () => {
    fireEvent.change(qty("Doubles"), { target: { value: "3" } });
    fireEvent.change(qty("Sorrel juice"), { target: { value: "2" } });
  };
  const summary = () => screen.getByTestId("quick-sale-summary").textContent ?? "";

  it("QSW-11 RED-BEFORE: a 12.5% business is shown subtotal, tax and total as the server records them; the receipt shows the server's", async () => {
    serve(STORE, [{ status: 201, body: SALE_TAXED }], { business: taxed(12.5) });
    await mountPage();
    await settle(30);
    pick();
    expect(summary()).toMatch(/subtotal\s*TTD 42\.00/i);
    expect(summary()).toMatch(/tax \(12\.5%\)\s*TTD 5\.25/i);
    expect(summary()).toMatch(/total\s*TTD 47\.25/i);
    fireEvent.click(confirm());
    await settle(30);
    const receipt = screen.getByRole("status").textContent ?? "";
    expect(receipt).toMatch(/subtotal\s*TTD 42\.00/i);
    expect(receipt).toMatch(/tax\s*TTD 5\.25/i);
    expect(receipt).toMatch(/total\s*TTD 47\.25/i);
  });

  it("QSW-11b control (FU-QSW-11B-COMMENT): tax is rounded to cents as the server rounds it (half away from zero)", async () => {
    serve(STORE, [{ status: 201, body: SALE }], {
      business: taxed(15),
      products: [
        { id: "p_half", name: "Pepper sauce", price: 4.1, currency: "TTD", category: "PRODUCT", isActive: true },
      ],
    });
    await mountPage();
    await settle(30);
    // 4.10 x 15% = 0.615 -> rounds half away from zero to 0.62 (not 0.61); total 4.72.
    fireEvent.change(qty("Pepper sauce"), { target: { value: "1" } });
    expect(summary()).toMatch(/tax\s*\(15%\)\s*TTD 0\.62/i);
    expect(summary()).toMatch(/total\s*TTD 4\.72/i);
  });

  it("QSW-12 RED-BEFORE: a business with no rate (none set) pays no tax: the total is the subtotal", async () => {
    serve(STORE, [{ status: 201, body: SALE }], { business: taxed(null) });
    await mountPage();
    await settle(30);
    pick();
    expect(summary()).toMatch(/total\s*TTD 42\.00/i);
    expect(summary()).not.toMatch(/before tax/i);
  });

  for (const [what, business] of [
    ["the rate is absent from the business response", { status: 200, body: { id: BIZ, name: "Counter Co" } }],
    ["the business read is unreadable (failed)", { status: 403, body: { message: "Forbidden" } }],
  ] as const) {
    it(`QSW-13 RED-BEFORE (FU-QSW-TAX-COMMENT): ${what}: the figure is the subtotal before tax, and the tax is said to be added`, async () => {
      serve(STORE, [{ status: 201, body: SALE }], { business });
      await mountPage();
      await settle(30);
      pick();
      expect(summary()).toMatch(/subtotal before tax\s*TTD 42\.00/i);
      expect(summary()).toMatch(/tax at your business rate is added when the sale is recorded/i);
      expect(summary()).not.toMatch(/^total/im);
    });
  }

  it("QSW-14 RED-BEFORE: after a business switch the screen lists and sells for the business selected now", async () => {
    // Both businesses' store answers are already in this tab (the case the gate alone does not cover): the screen
    // opens on BIZ_Y, switches to BIZ (its answer is read), then back to BIZ_Y, whose answer is kept.
    const api = serve(STORE, [{ status: 201, body: SALE }], { business: taxed(null) });
    window.localStorage.setItem("kf_business_id", BIZ_Y);
    const { selectBusiness } = await import("@/lib/workspace");
    await mountPage();
    await settle(30);
    expect(qty("Mango chow")).toBeInTheDocument();
    await act(async () => {
      selectBusiness(BIZ);
    });
    await settle(50);
    expect(qty("Doubles")).toBeInTheDocument();
    await act(async () => {
      selectBusiness(BIZ_Y);
    });
    await settle(50);
    expect(screen.queryByRole("spinbutton", { name: /quantity of doubles/i })).toBeNull();
    fireEvent.change(qty("Mango chow"), { target: { value: "1" } });
    fireEvent.click(confirm());
    await settle(30);
    const writes = saleWrites(api.calls);
    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe(`/marketplace/businesses/${BIZ_Y}/quick-sales`);
    expect(writes[0].body).toMatchObject({ items: [{ productId: "p_chow", quantity: 1 }] });
  });

  it("QSW-15 RED-BEFORE: a write lost in transit says to check the connection", async () => {
    serve(STORE, [{ status: 201, body: SALE }], { postFails: true });
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "1" } });
    fireEvent.click(confirm());
    await settle(30);
    const alert = screen.getByRole("alert").textContent ?? "";
    expect(alert).toMatch(/check your connection/i);
    expect(alert).not.toMatch(/failed to fetch/i);
  });

  it("QSW-16 RED-BEFORE: a fractional quantity is kept, refused with a reason, and blocks the sale", async () => {
    const api = serve(STORE);
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "2.7" } });
    expect(qty("Doubles").value).toBe("2.7");
    expect(screen.getByText(/whole units only/i)).toBeInTheDocument();
    expect(qty("Doubles").getAttribute("aria-invalid")).toBe("true");
    expect(confirm().disabled).toBe(true);
    fireEvent.click(confirm());
    await settle(30);
    expect(saleWrites(api.calls)).toHaveLength(0);
    fireEvent.change(qty("Doubles"), { target: { value: "3" } });
    expect(screen.queryByText(/whole units only/i)).toBeNull();
    expect(confirm().disabled).toBe(false);
  });

  it("QSW-17 RED-BEFORE: items in two currencies cannot be sold together, and nothing is sent", async () => {
    const api = serve(STORE);
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "1" } });
    fireEvent.change(qty("Imported soda"), { target: { value: "1" } });
    expect(screen.getByText(/one currency per sale/i)).toBeInTheDocument();
    expect(confirm().disabled).toBe(true);
    fireEvent.click(confirm());
    await settle(30);
    expect(saleWrites(api.calls)).toHaveLength(0);
  });

  it("QSW-18 RED-BEFORE (FU-QSW-HIDDEN-QTY-REASON): a refused quantity hidden by search explains why Complete sale is disabled and lets the cashier clear search", async () => {
    serve(STORE, [{ status: 201, body: SALE }], { business: taxed(null) });
    await mountPage();
    await settle(30);
    fireEvent.change(qty("Doubles"), { target: { value: "1.5" } });
    fireEvent.change(qty("Sorrel juice"), { target: { value: "1" } });
    // Filter out Doubles so its inline row error is no longer visible
    fireEvent.change(screen.getByRole("searchbox", { name: /find an item/i }), { target: { value: "Sorrel" } });
    expect(screen.queryByRole("spinbutton", { name: /quantity of doubles/i })).toBeNull();
    expect(confirm().disabled).toBe(true);

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/Doubles/i);
    expect(alert.textContent).toMatch(/invalid quantity|hidden by your search/i);

    fireEvent.click(screen.getByRole("button", { name: /clear search/i }));
    expect(qty("Doubles")).toBeInTheDocument();
  });

  it("QSW-19 RED-BEFORE (FU-QSW-RATE-STALE): receipt notes when the recorded total differs from the pre-sale estimate (e.g. tax rate changed)", async () => {
    // Screen mounted seeing 0% tax (estimate TTD 42.00), server recorded 12.5% tax (TTD 47.25)
    serve(STORE, [{ status: 201, body: SALE_TAXED }], { business: taxed(0) });
    await mountPage();
    await settle(30);
    pick();
    expect(summary()).toMatch(/total\s*TTD 42\.00/i);
    fireEvent.click(confirm());
    await settle(30);
    const status = screen.getByRole("status").textContent ?? "";
    expect(status).toMatch(/TTD 47\.25/i);
    expect(status).toMatch(/changed|estimated.*TTD 42\.00/i);
  });

  it("QSW-20 RED-BEFORE (FU-QSW-SWITCH-MIDSEND + N3): business switch mid-send keeps the receipt visible and uses the sale business name, never a stale cached business", async () => {
    window.localStorage.setItem("kf_business_cache", JSON.stringify({ id: "biz_stale_other", name: "Stale Other Co" }));
    const api = serve(STORE, [{ status: 201, body: SALE }], { business: taxed(null), holdPost: true });
    const { selectBusiness } = await import("@/lib/workspace");
    await mountPage();
    await settle(30);
    pick();
    fireEvent.click(confirm());
    await settle(10);

    // Switch business while the POST /quick-sales is still in flight
    await act(async () => {
      selectBusiness(BIZ_Y);
    });
    await settle(10);

    // Now the in-flight sale resolves
    await act(async () => {
      api.releasePost();
    });
    await settle(30);

    // Receipt MUST still be shown instead of silently unmounting the form mid-send
    expect(screen.getByText(/sale complete/i)).toBeInTheDocument();
    expect(screen.getByText(/QS-ABC-123/)).toBeInTheDocument();
    // WhatsApp receipt link must name Counter Co (from GET /identity/businesses/:b), never Stale Other Co
    const waHref = screen.getByRole("link", { name: /share receipt on whatsapp/i }).getAttribute("href") ?? "";
    expect(decodeURIComponent(waHref)).toContain("Counter Co");
    expect(decodeURIComponent(waHref)).not.toContain("Stale Other Co");
  });
});
