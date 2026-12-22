/**
 * TOF-TIER-PRICING-WEB (v1 step 6; server half TOF-TIER-PRICING-ROUTES, D-167).
 *
 * The web half of tiered pricing, pinned at the network edge:
 *  1. the product editor (product-detail-panel.tsx, mounted by CATALOG-1) carries the wholesale price as an advanced
 *     field; saving it PUTs /commerce/businesses/:b/products/:p/tier-prices with the product's whole tier set (the
 *     route replaces the set, so a tier already priced is sent back unchanged);
 *  2. a contact's pricing tier is set on the contact detail (contact-detail-info.tsx): PUT
 *     /commerce/businesses/:b/contacts/:c/pricing-tier;
 *  3. New invoice (/app/commerce/invoices/new) and the Sales composer (RevenueComposer) prefill a catalog line with
 *     the price the server resolves for the chosen client (GET .../products/:p/price?contactId=): a WHOLESALE client's
 *     line reads 80 where the catalog says 100;
 *  4. a price the owner typed is kept: the prefill never overwrites it.
 *
 * The screens run on the real client and api layer; only fetch, the router, the workspace and toast are stubbed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce/invoices/new",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/lib/workspace", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/workspace")>();
  return {
    ...real,
    refreshWorkspace: async () => "biz_tier",
    getStoredBusinessId: () => "biz_tier",
    getCachedBusiness: () => ({ id: "biz_tier", currency: "TTD" }),
  };
});
vi.mock("@/components/email/compose-context", () => ({
  useCompose: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }),
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchContacts: async () => ({
      data: {
        contacts: [
          { id: "ct_wholesale", firstName: "Bulk", lastName: "Buyer", email: "bulk@example.test" },
          { id: "ct_retail", firstName: "Walk", lastName: "In", email: "walkin@example.test" },
        ],
        nextCursor: null,
        hasMore: false,
      },
      error: null,
    }),
    fetchProducts: async () => ({ data: [WIDGET], error: null }),
  };
});
// The Sales composer's form modal reduced to the controls the prefill is about: the client, a line's product and price.
vi.mock("../../components/billing-form-modal", () => ({
  BillingFormModal: (props: {
    docType: string;
    contactId: string;
    onContactChange: (id: string) => void;
    items: Array<{ id: string; productId?: string; unitPrice: string }>;
    onAddItem: () => void;
    onSelectProduct: (itemId: string, productId: string) => void;
    onUpdateItem: (itemId: string, field: string, value: string) => void;
  }) => (
    <div data-testid={`form-${props.docType}`}>
      <select aria-label={`${props.docType} client`} value={props.contactId} onChange={(e) => props.onContactChange(e.target.value)}>
        <option value="">Select a client...</option>
        <option value="ct_wholesale">Bulk Buyer</option>
        <option value="ct_retail">Walk In</option>
      </select>
      <button type="button" onClick={props.onAddItem}>{`${props.docType} add line`}</button>
      {props.items.map((item, i) => (
        <div key={item.id}>
          <select aria-label={`${props.docType} line ${i + 1} product`} value={item.productId ?? ""} onChange={(e) => props.onSelectProduct(item.id, e.target.value)}>
            <option value="">Product...</option>
            <option value="prod_widget">Widget</option>
          </select>
          <input aria-label={`${props.docType} line ${i + 1} price`} type="number" value={item.unitPrice} onChange={(e) => props.onUpdateItem(item.id, "unitPrice", e.target.value)} />
        </div>
      ))}
    </div>
  ),
}));

import NewInvoicePage from "../../invoices/new/page";
import { ProductDetailPanel } from "../product-detail-panel";
import { ContactDetailInfo } from "@/components/contacts/contact-detail-info";
import { RevenueComposer } from "@/app/app/finance/components/revenue-composer";
import type { Product } from "@/lib/client";

const BIZ = "biz_tier";
const WIDGET = { id: "prod_widget", name: "Widget", price: 100, currency: "TTD", category: "PRODUCT", isActive: true } as Product;
const TIER_PRICES_PATH = `/commerce/businesses/${BIZ}/products/prod_widget/tier-prices`;
const PRICE_PATH = `/commerce/businesses/${BIZ}/products/prod_widget/price`;
const CONTACT_TIER_PATH = `/commerce/businesses/${BIZ}/contacts/ct_wholesale/pricing-tier`;
const CONTACT_DETAIL_PATH = `/crm/businesses/${BIZ}/contacts/ct_wholesale`;

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 400 ? "Error" : "OK",
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

type Call = { method: string; path: string; search: string; body: unknown };

/** The server: Widget lists 100; a WHOLESALE client (ct_wholesale) resolves it at 80, any other client at 100. */
function installServer() {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://kf.test");
      const method = (init?.method ?? "GET").toUpperCase();
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
      calls.push({ method, path: url.pathname, search: url.search, body });
      if (method === "GET" && url.pathname === TIER_PRICES_PATH) {
        return jsonResponse(200, [{ id: "tp_vip", businessId: BIZ, productId: "prod_widget", tier: "VIP", price: 70 }]);
      }
      if (method === "PUT" && url.pathname === TIER_PRICES_PATH) {
        const entries = (body as { tierPrices: Array<{ tier: string; price: number }> }).tierPrices;
        return jsonResponse(200, entries.map((e) => ({ id: `tp_${e.tier}`, businessId: BIZ, productId: "prod_widget", ...e })));
      }
      if (method === "GET" && url.pathname === PRICE_PATH) {
        const contactId = url.searchParams.get("contactId");
        const wholesale = contactId === "ct_wholesale";
        return jsonResponse(200, {
          productId: "prod_widget",
          basePrice: 100,
          effectivePrice: wholesale ? 80 : 100,
          price: wholesale ? 80 : 100,
          currency: "TTD",
          contactId,
          contactTier: wholesale ? "WHOLESALE" : null,
          appliedTier: wholesale ? "WHOLESALE" : null,
          source: wholesale ? "TIER" : "BASE",
        });
      }
      if (method === "GET" && url.pathname === CONTACT_DETAIL_PATH) {
        return jsonResponse(200, { contact: { id: "ct_wholesale", firstName: "Bulk", pricingTier: null }, events: [], notes: [], tasks: [] });
      }
      if (method === "PUT" && url.pathname === CONTACT_TIER_PATH) {
        return jsonResponse(200, { id: "ct_wholesale", pricingTier: (body as { pricingTier: string | null }).pricingTier });
      }
      if (method === "GET") return jsonResponse(200, []);
      return jsonResponse(200, {});
    }),
  );
  return calls;
}

/** The first line's controls on New invoice. */
function invoiceLine(index = 0) {
  const product = screen.getAllByRole("option", { name: "Product..." })[index]!.closest("select") as HTMLSelectElement;
  const price = screen.getAllByText("Unit Price", { selector: "label" })[index]!.parentElement!.querySelector("input") as HTMLInputElement;
  return { product, price };
}

function chooseClient(id: string) {
  const client = screen.getByRole("option", { name: "Select a client..." }).closest("select") as HTMLSelectElement;
  fireEvent.change(client, { target: { value: id } });
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "token-tier");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("TOF-TIER-PRICING-WEB: the product's wholesale price", () => {
  it("setting a wholesale price on the product editor PUTs the tier-prices route with the product's whole tier set", async () => {
    const calls = installServer();
    render(<ProductDetailPanel product={WIDGET} onClose={vi.fn()} onSave={vi.fn()} onDelete={vi.fn()} currency="TTD" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));

    const field = await screen.findByLabelText(/Wholesale price/);
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === TIER_PRICES_PATH)).toBe(true));
    fireEvent.change(field, { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: /Save wholesale price/ }));

    await waitFor(() => expect(calls.filter((c) => c.method === "PUT" && c.path === TIER_PRICES_PATH)).toHaveLength(1));
    const put = calls.find((c) => c.method === "PUT" && c.path === TIER_PRICES_PATH)!;
    expect(put.body).toEqual({
      tierPrices: expect.arrayContaining([
        { tier: "VIP", price: 70 },
        { tier: "WHOLESALE", price: 80 },
      ]),
    });
    expect((put.body as { tierPrices: unknown[] }).tierPrices).toHaveLength(2);
  });

  it("FU-TIER-WHOLESALE-SEPARATE-SAVE: typing a wholesale price and clicking main Save Changes saves it instead of losing it", async () => {
    const calls = installServer();
    const onSave = vi.fn();
    render(<ProductDetailPanel product={WIDGET} onClose={vi.fn()} onSave={onSave} onDelete={vi.fn()} currency="TTD" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));

    const field = await screen.findByLabelText(/Wholesale price/);
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === TIER_PRICES_PATH)).toBe(true));
    fireEvent.change(field, { target: { value: "82.50" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/ }));

    await waitFor(() => expect(calls.filter((c) => c.method === "PUT" && c.path === TIER_PRICES_PATH)).toHaveLength(1));
    const put = calls.find((c) => c.method === "PUT" && c.path === TIER_PRICES_PATH)!;
    expect(put.body).toEqual({
      tierPrices: expect.arrayContaining([
        { tier: "VIP", price: 70 },
        { tier: "WHOLESALE", price: 82.5 },
      ]),
    });
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
  });

  it("FU-TIER-WHOLESALE-SEPARATE-SAVE: invalid wholesale price blocks main Save Changes and keeps the editor open", async () => {
    const calls = installServer();
    const onSave = vi.fn();
    render(<ProductDetailPanel product={WIDGET} onClose={vi.fn()} onSave={onSave} onDelete={vi.fn()} currency="TTD" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));

    const field = await screen.findByLabelText(/Wholesale price/);
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === TIER_PRICES_PATH)).toBe(true));
    fireEvent.change(field, { target: { value: "12.345" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/ }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/at most 2 decimal places/i));
    expect(calls.filter((c) => c.method === "PUT" && c.path === TIER_PRICES_PATH)).toHaveLength(0);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Save Changes/ })).toBeInTheDocument();
  });

  it("FU-TIER-WHOLESALE-SEPARATE-SAVE: failed tier-price PUT on main Save Changes keeps editor open with typed value, and unchanged wholesale price sends no PUT", async () => {
    const calls = installServer();
    const onSave = vi.fn();
    render(<ProductDetailPanel product={WIDGET} onClose={vi.fn()} onSave={onSave} onDelete={vi.fn()} currency="TTD" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));
    await screen.findByLabelText(/Wholesale price/);
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === TIER_PRICES_PATH)).toBe(true));

    // Untouched wholesale price: main Save Changes saves product without extra PUT.
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/ }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(calls.filter((c) => c.method === "PUT" && c.path === TIER_PRICES_PATH)).toHaveLength(0);

    // Re-open, fail PUT -> editor stays open and preserves the typed value.
    const baseFetch = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://kf.test");
        if ((init?.method ?? "GET").toUpperCase() === "PUT" && url.pathname === TIER_PRICES_PATH) {
          return jsonResponse(500, { message: "Tier price store unavailable" });
        }
        return baseFetch(input, init);
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));
    const field2 = (await screen.findByLabelText(/Wholesale price/)) as HTMLInputElement;
    await waitFor(() => expect(calls.filter((c) => c.method === "GET" && c.path === TIER_PRICES_PATH).length).toBeGreaterThanOrEqual(2));
    fireEvent.change(field2, { target: { value: "75" } });
    fireEvent.click(screen.getByRole("button", { name: /Save Changes/ }));

    await waitFor(() => expect(screen.getByRole("button", { name: /Save Changes/ })).toBeEnabled());
    expect(field2.value).toBe("75");
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("FU-TIER-WHOLESALE-SEPARATE-SAVE: input is disabled during delayed tier-prices load and during in-flight save, and main Save awaits the pending standalone PUT without firing a concurrent PUT", async () => {
    installServer();
    const baseFetch = globalThis.fetch;
    let resolveGet!: (res: Response) => void;
    let resolvePut!: (res: Response) => void;
    let putCount = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://kf.test");
        const method = (init?.method ?? "GET").toUpperCase();
        if (method === "GET" && url.pathname === TIER_PRICES_PATH) {
          return new Promise<Response>((resolve) => {
            resolveGet = resolve;
          });
        }
        if (method === "PUT" && url.pathname === TIER_PRICES_PATH) {
          putCount += 1;
          return new Promise<Response>((resolve) => {
            resolvePut = resolve;
          });
        }
        return baseFetch(input, init);
      }),
    );

    const onSave = vi.fn();
    render(<ProductDetailPanel product={WIDGET} onClose={vi.fn()} onSave={onSave} onDelete={vi.fn()} currency="TTD" />);
    fireEvent.click(screen.getByRole("button", { name: "Edit product" }));

    const field = (await screen.findByLabelText(/Wholesale price/)) as HTMLInputElement;
    // 1) Input is disabled while the initial tier-prices GET is in flight.
    expect(field).toBeDisabled();
    resolveGet(jsonResponse(200, [{ id: "tp_vip", tier: "VIP", price: 70 }]));
    await waitFor(() => expect(field).toBeEnabled());

    // 2) Start standalone wholesale PUT; input disables and main Save Changes shares the pending PUT without sending a second PUT.
    fireEvent.change(field, { target: { value: "80" } });
    fireEvent.click(screen.getByRole("button", { name: /Save wholesale price/ }));
    await waitFor(() => expect(field).toBeDisabled());
    expect(putCount).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: /Save Changes/ }));
    // Product onSave must wait for the pending wholesale PUT and never issue a second concurrent PUT.
    expect(putCount).toBe(1);
    expect(onSave).not.toHaveBeenCalled();

    resolvePut(jsonResponse(200, [{ id: "tp_vip", tier: "VIP", price: 70 }, { id: "tp_w", tier: "WHOLESALE", price: 80 }]));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(putCount).toBe(1);
  });
});

describe("TOF-TIER-PRICING-WEB: a contact's pricing tier", () => {
  it("choosing Wholesale on the contact detail PUTs the contact's pricing-tier route", async () => {
    const calls = installServer();
    render(<ContactDetailInfo contact={{ id: "ct_wholesale", firstName: "Bulk", lastName: "Buyer" }} businessId={BIZ} />);

    const tier = (await screen.findByLabelText(/Pricing tier/)) as HTMLSelectElement;
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === CONTACT_DETAIL_PATH)).toBe(true));
    fireEvent.change(tier, { target: { value: "WHOLESALE" } });

    await waitFor(() => expect(calls.filter((c) => c.method === "PUT" && c.path === CONTACT_TIER_PATH)).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT" && c.path === CONTACT_TIER_PATH)!.body).toEqual({ pricingTier: "WHOLESALE" });
    await waitFor(() => expect(tier.value).toBe("WHOLESALE"));
  });
});

describe("TOF-TIER-PRICING-WEB: New invoice prefills the client's tier price", () => {
  it("a WHOLESALE contact's invoice line prefills 80", async () => {
    const calls = installServer();
    render(<NewInvoicePage />);
    await screen.findByPlaceholderText("Item description");

    chooseClient("ct_wholesale");
    fireEvent.change(invoiceLine().product, { target: { value: "prod_widget" } });

    await waitFor(() => expect(invoiceLine().price.value).toBe("80"));
    expect(calls.some((c) => c.method === "GET" && c.path === PRICE_PATH && new URLSearchParams(c.search).get("contactId") === "ct_wholesale")).toBe(true);
    // A retail client's line goes back to the catalog price.
    chooseClient("ct_retail");
    await waitFor(() => expect(invoiceLine().price.value).toBe("100"));
  });

  it("a typed price is kept: the tier prefill never overwrites it", async () => {
    installServer();
    render(<NewInvoicePage />);
    await screen.findByPlaceholderText("Item description");

    // Line 1: Widget, price typed by the owner. Line 2: Widget, price left as the catalog gave it.
    fireEvent.change(invoiceLine(0).product, { target: { value: "prod_widget" } });
    fireEvent.change(invoiceLine(0).price, { target: { value: "95" } });
    fireEvent.click(screen.getByRole("button", { name: /add item/i }));
    fireEvent.change(invoiceLine(1).product, { target: { value: "prod_widget" } });
    expect(invoiceLine(1).price.value).toBe("100");

    chooseClient("ct_wholesale");
    await waitFor(() => expect(invoiceLine(1).price.value).toBe("80"));
    expect(invoiceLine(0).price.value).toBe("95");

    // Typing over a prefilled price keeps the typed one too, through a change of client.
    fireEvent.change(invoiceLine(1).price, { target: { value: "82.50" } });
    chooseClient("ct_retail");
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(invoiceLine(0).price.value).toBe("95");
    expect(invoiceLine(1).price.value).toBe("82.50");
  });

  it("D-412 (FU-TIER-LOOKUP-FAIL-STALE-PRICE): falls back to catalog price and shows a warning when the client price lookup fails", async () => {
    installServer();
    const baseFetch = globalThis.fetch;
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);
      if (url.pathname === PRICE_PATH && url.searchParams.get("contactId") === "ct_retail") {
        return new Response(JSON.stringify({ message: "Transient pricing lookup outage" }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      return baseFetch(input, init);
    });

    render(<NewInvoicePage />);
    await screen.findByPlaceholderText("Item description");

    chooseClient("ct_wholesale");
    fireEvent.change(invoiceLine(0).product, { target: { value: "prod_widget" } });
    await waitFor(() => expect(invoiceLine(0).price.value).toBe("80"));

    // Switching to another client whose price lookup fails must fall back to the catalog price (100), not keep 80.
    chooseClient("ct_retail");
    await waitFor(() => expect(invoiceLine(0).price.value).toBe("100"));
    expect(await screen.findByRole("status")).toHaveTextContent(/client price could not be read; using catalog price/i);
  });
});

describe("TOF-TIER-PRICING-WEB: the Sales composer prefills the client's tier price", () => {
  function renderComposer() {
    const props = {
      businessId: BIZ,
      contacts: [],
      products: [WIDGET],
      setQuotes: vi.fn(),
      setInvoices: vi.fn(),
      setProducts: vi.fn(),
    };
    return render(<RevenueComposer {...props} />);
  }

  it("a WHOLESALE contact's invoice and quote lines prefill 80; a typed price is kept", async () => {
    installServer();
    renderComposer();

    for (const doc of ["invoice", "quote"] as const) {
      fireEvent.change(screen.getByLabelText(`${doc} client`), { target: { value: "ct_wholesale" } });
      fireEvent.change(screen.getByLabelText(`${doc} line 1 product`), { target: { value: "prod_widget" } });
      await waitFor(() => expect((screen.getByLabelText(`${doc} line 1 price`) as HTMLInputElement).value).toBe("80"));

      fireEvent.click(screen.getByRole("button", { name: `${doc} add line` }));
      fireEvent.change(screen.getByLabelText(`${doc} line 2 product`), { target: { value: "prod_widget" } });
      fireEvent.change(screen.getByLabelText(`${doc} line 2 price`), { target: { value: "99" } });
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      expect((screen.getByLabelText(`${doc} line 2 price`) as HTMLInputElement).value).toBe("99");
    }
  });
});
