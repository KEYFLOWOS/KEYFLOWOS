/**
 * DECIMALS-WEB (BUG-008, decimals ruling D-166): part quantities such as 2.5 hours are billed as typed on lines with
 * no stock (no product, or a service / untracked product); a stock-tracked product takes whole units and the form says
 * so in plain words; a quantity that is not a number is a field error, never a silent 1.
 *
 * At the base every invoice and quote form previewed lineAmount(parseFloat(quantity), price) but sent
 * `parseInt(quantity) || 1`: 2.5 hours at 100 previewed 250 and saved 200; an empty or 0 quantity was sent as 1.
 * The server (DocumentLineItemDto) already takes 2 decimals and refuses fractional stock-tracked lines.
 *
 *   IFQ-01  RED-BEFORE  new invoice, a line with no product: 2.5 x 100 previews TTD 250.00 and sends quantity 2.5;
 *                       the quantity field takes steps of 0.01
 *   IFQ-02  RED-BEFORE  new invoice, a service (untracked) product line: 2.5 is sent as 2.5
 *   IFQ-03  RED-BEFORE  edit invoice: 2.5 previews TTD 250.00 and the PATCH carries quantity 2.5
 *   IFQ-04  RED-BEFORE  new invoice, a stock-tracked product line with 1.5: a plain "whole units" message at the field
 *                       and nothing is sent; the field takes steps of 1
 *   IFQ-05  control     new invoice, a stock-tracked product line with 2: sent as 2
 *   IFQ-06  RED-BEFORE  new invoice: an empty, 0 or 3-decimal quantity is a field error and nothing is sent
 *   IFQ-07  RED-BEFORE  the quote and invoice builder (billing-form-modal): a stock line with 1.5 says "whole units";
 *                       a line with no product takes steps of 0.01
 *   IFQ-08  RED-BEFORE  the revenue composer's quote: 2.5 is sent as 2.5; a stock line with 1.5 sends nothing
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: toastError, info: vi.fn(), warning: vi.fn() }) }));
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce/invoices/new",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: "inv_qty_1" }),
}));
const BIZ = "biz_v1qty";
vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: async () => "biz_v1qty",
  getStoredBusinessId: () => "biz_v1qty",
  getCachedBusiness: () => ({ id: "biz_v1qty", currency: "TTD" }),
}));

const FLOUR = { id: "prod_flour", name: "Flour bag", price: 30, currency: "TTD", category: "PRODUCT", isActive: true, inventoryMode: "tracked" };
const DESIGN = { id: "prod_design", name: "Design hour", price: 100, currency: "TTD", category: "SERVICE", isActive: true, inventoryMode: null };
const CLIENT = { id: "ct_qty", firstName: "Ada", lastName: "Customer", email: "ada@example.test" };

vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchContacts: async () => ({ data: { contacts: [CLIENT] }, error: null }),
    fetchProducts: async () => ({ data: [FLOUR, DESIGN], error: null }),
    fetchDocumentTemplates: async () => ({ data: { templates: [], branding: {} }, error: null }),
  };
});
vi.mock("@/app/app/commerce/hooks/use-business-preview", () => ({
  useBusinessPreview: () => ({ businessData: { name: "Acme Studio", primaryColor: "#F97316", secondaryColor: "#111" }, saveBranding: vi.fn(), savingBranding: false }),
}));
// The real builder, with one test-only button that chooses the client (ContactSelect is a search box of its own).
vi.mock("@/app/app/commerce/components/billing-form-modal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/app/commerce/components/billing-form-modal")>();
  const Real = actual.BillingFormModal;
  return {
    ...actual,
    BillingFormModal: (props: React.ComponentProps<typeof Real>) => (
      <>
        {props.open && <button type="button" onClick={() => props.onContactChange(CLIENT.id)}>Test: choose client</button>}
        <Real {...props} />
      </>
    ),
  };
});

import NewInvoicePage from "../new/page";
import EditInvoicePage from "../[id]/edit/page";
import { BillingFormModal } from "@/app/app/commerce/components/billing-form-modal";
import { RevenueComposer } from "@/app/app/finance/components/revenue-composer";
import type { Product } from "@/lib/client";
import { settle } from "@/test/settle";

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: status < 400, status, statusText: status < 400 ? "OK" : "Error", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}

const STORED = {
  id: "inv_qty_1", invoiceNumber: "INV-0001", status: "DRAFT", currency: "TTD", contactId: CLIENT.id, dueDate: null,
  items: [{ id: "it1", description: "Design hours", quantity: 2, unitPrice: 100, total: 200 }],
  taxRate: 0, discountType: null, discountValue: null, notes: null,
};

type Call = { method: string; path: string; body: Record<string, unknown> | null };
function installServer() {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ method, path: url.pathname, body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null });
    if (url.pathname === `/commerce/businesses/${BIZ}/invoices/inv_qty_1`) return jsonResponse(200, STORED);
    if (method === "POST" && url.pathname === `/commerce/businesses/${BIZ}/invoices`) {
      return jsonResponse(201, { id: "inv_qty_new", invoiceNumber: "INV-0002", status: "DRAFT", total: 250, currency: "TTD", items: [] });
    }
    if (method === "POST" && url.pathname === `/commerce/businesses/${BIZ}/quotes`) {
      return jsonResponse(201, { id: "qt_qty_new", quoteNumber: "QT-0001", status: "DRAFT", total: 250, currency: "TTD", items: [] });
    }
    if (/template/i.test(url.pathname)) return jsonResponse(200, { templates: [], branding: {} });
    return jsonResponse(200, {});
  }));
  const sent = (kind: "invoices" | "quotes", method = "POST") =>
    calls.filter((c) => c.method === method && c.path === `/commerce/businesses/${BIZ}/${kind}`);
  return { calls, sent };
}

/** The input under a line's field label ("Qty", "Unit Price"), one per line, in order. */
const fieldInputs = (label: string) => screen.getAllByText(label, { selector: "label" }).map((l) => l.parentElement!.querySelector("input") as HTMLInputElement);
const qtyInput = (i = 0) => fieldInputs("Qty")[i]!;
const priceInput = (i = 0) => fieldInputs("Unit Price")[i]!;
const totalDue = () => screen.getByText(/^Total due$/).parentElement!.textContent ?? "";
const productSelect = () => document.querySelector(`select option[value="${FLOUR.id}"]`)!.parentElement as HTMLSelectElement;

async function newInvoiceLine(opts: { description: string; quantity: string; price: string; productId?: string }) {
  const description = await screen.findByPlaceholderText("Item description");
  await waitFor(() => expect(document.querySelector(`select option[value="${FLOUR.id}"]`)).not.toBeNull());
  const client = screen.getByRole("option", { name: "Select a client..." }).closest("select") as HTMLSelectElement;
  fireEvent.change(client, { target: { value: CLIENT.id } });
  if (opts.productId) fireEvent.change(productSelect(), { target: { value: opts.productId } });
  fireEvent.change(description, { target: { value: opts.description } });
  fireEvent.change(qtyInput(), { target: { value: opts.quantity } });
  fireEvent.change(priceInput(), { target: { value: opts.price } });
}

const saveDraft = () => fireEvent.click(screen.getAllByRole("button", { name: /save draft/i })[0]!);
const sentItems = (call: Call | undefined) => (call?.body?.items ?? []) as Array<Record<string, unknown>>;

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-v1qty");
  nav.push.mockReset();
  toastError.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("DECIMALS-WEB: the full-page invoice forms bill the quantity that was typed", () => {
  it("IFQ-01 RED-BEFORE: new invoice, no product: 2.5 x 100 previews TTD 250.00 and sends 2.5", async () => {
    const server = installServer();
    render(<NewInvoicePage />);
    await newInvoiceLine({ description: "Design hours", quantity: "2.5", price: "100" });
    await waitFor(() => expect(totalDue()).toContain("TTD 250.00"));
    saveDraft();
    await waitFor(() => expect(server.sent("invoices")).toHaveLength(1));
    expect(sentItems(server.sent("invoices")[0])[0]).toMatchObject({ description: "Design hours", quantity: 2.5, unitPrice: 100 });
    expect(qtyInput().getAttribute("step"), "a line with no product takes part quantities").toBe("0.01");
  });

  it("IFQ-02 RED-BEFORE: new invoice, a service product (not stock-tracked): 2.5 is sent as 2.5", async () => {
    const server = installServer();
    render(<NewInvoicePage />);
    await newInvoiceLine({ description: "Design hour", quantity: "2.5", price: "100", productId: DESIGN.id });
    await waitFor(() => expect(totalDue()).toContain("TTD 250.00"));
    saveDraft();
    await waitFor(() => expect(server.sent("invoices")).toHaveLength(1));
    expect(sentItems(server.sent("invoices")[0])[0]).toMatchObject({ quantity: 2.5, unitPrice: 100 });
    expect(qtyInput().getAttribute("step")).toBe("0.01");
  });

  it("IFQ-03 RED-BEFORE: edit invoice: 2.5 previews TTD 250.00 and the PATCH carries 2.5", async () => {
    const server = installServer();
    render(<EditInvoicePage />);
    await waitFor(() => expect(qtyInput().value).toBe("2"));
    fireEvent.change(qtyInput(), { target: { value: "2.5" } });
    await waitFor(() => expect(totalDue()).toContain("TTD 250.00"));
    fireEvent.click(screen.getAllByRole("button", { name: /save changes/i })[0]!);
    const patches = () => server.calls.filter((c) => c.method === "PATCH");
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(sentItems(patches()[0])[0]).toMatchObject({ description: "Design hours", quantity: 2.5, unitPrice: 100 });
  });

  it("IFQ-04 RED-BEFORE: new invoice, a stock-tracked product with 1.5: a plain whole-units message and nothing sent", async () => {
    const server = installServer();
    render(<NewInvoicePage />);
    await newInvoiceLine({ description: "Flour bag", quantity: "1.5", price: "30", productId: FLOUR.id });
    saveDraft();
    await settle(50);
    expect(server.sent("invoices"), "nothing is sent for 1.5 of a stock product").toEqual([]);
    expect(screen.getAllByText(/whole units/i).length, "a plain whole-units message").toBeGreaterThan(0);
    expect(qtyInput()).toHaveAttribute("aria-invalid", "true");
    expect(qtyInput().getAttribute("step"), "a stock line takes whole units").toBe("1");
  });

  it("IFQ-05 control: new invoice, a stock-tracked product with 2: sent as 2", async () => {
    const server = installServer();
    render(<NewInvoicePage />);
    await newInvoiceLine({ description: "Flour bag", quantity: "2", price: "30", productId: FLOUR.id });
    saveDraft();
    await waitFor(() => expect(server.sent("invoices")).toHaveLength(1));
    expect(sentItems(server.sent("invoices")[0])[0]).toMatchObject({ quantity: 2, unitPrice: 30 });
    expect(screen.queryAllByText(/whole units/i)).toEqual([]);
  });

  for (const [what, typed, message] of [
    ["an empty quantity", "", /enter a quantity/i],
    ["a quantity of 0", "0", /enter a quantity/i],
    ["a quantity with 3 decimals", "2.555", /2 decimal places/i],
  ] as const) {
    it(`IFQ-06 RED-BEFORE: new invoice, ${what} is a field error and nothing is sent`, async () => {
      const server = installServer();
      render(<NewInvoicePage />);
      await newInvoiceLine({ description: "Design hours", quantity: typed, price: "100" });
      saveDraft();
      await settle(50);
      expect(server.sent("invoices"), "no silent fallback to 1").toEqual([]);
      expect(screen.getAllByText(message).length, "the field says what is wrong").toBeGreaterThan(0);
      expect(qtyInput()).toHaveAttribute("aria-invalid", "true");
    });
  }
});

describe("DECIMALS-WEB: the quote and invoice builder", () => {
  const sheet = (items: Array<{ id: string; productId: string; quantity: string }>) => (
    <BillingFormModal
      open onClose={vi.fn()} onSubmit={vi.fn()} docType="quote" isEditing={false} contacts={[]}
      products={[FLOUR, DESIGN] as unknown as Product[]} currency="TTD" contactId="" onContactChange={vi.fn()}
      dateValue="" onDateChange={vi.fn()}
      items={items.map((it) => ({ ...it, description: "Line", unitPrice: "30" }))}
      onAddItem={vi.fn()} onRemoveItem={vi.fn()} onUpdateItem={vi.fn()} onSelectProduct={vi.fn()}
      taxRate="" onTaxRateChange={vi.fn()} discountType="PERCENT" onDiscountTypeChange={vi.fn()}
      discountValue="" onDiscountValueChange={vi.fn()} notes="" onNotesChange={vi.fn()}
    />
  );

  it("IFQ-07 RED-BEFORE: a stock line with 1.5 says whole units; a line with no product takes steps of 0.01", async () => {
    installServer();
    render(sheet([{ id: "l1", productId: FLOUR.id, quantity: "1.5" }, { id: "l2", productId: "", quantity: "2.5" }]));
    await waitFor(() => expect(screen.getAllByText(/whole units/i).length).toBeGreaterThan(0));
    expect(qtyInput(0)).toHaveAttribute("aria-invalid", "true");
    expect(qtyInput(0).getAttribute("step")).toBe("1");
    expect(qtyInput(1).getAttribute("step")).toBe("0.01");
    expect(qtyInput(1)).not.toHaveAttribute("aria-invalid", "true");
  });
});

describe("DECIMALS-WEB: the revenue composer sends the quantity that was typed", () => {
  function Composer({ tick }: { tick: number }) {
    return (
      <RevenueComposer
        businessId={BIZ} contacts={[CLIENT] as never} products={[FLOUR, DESIGN] as unknown as Product[]}
        setQuotes={vi.fn()} setInvoices={vi.fn()} setProducts={vi.fn()} triggerNewQuote={tick} triggerNewInvoice={0}
      />
    );
  }

  async function openQuote(line: { quantity: string; productId?: string }) {
    const view = render(<Composer tick={0} />);
    view.rerender(<Composer tick={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Test: choose client" }));
    if (line.productId) {
      const select = document.querySelector(`select option[value="${line.productId}"]`)!.parentElement as HTMLSelectElement;
      fireEvent.change(select, { target: { value: line.productId } });
    }
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Design hours" } });
    fireEvent.change(qtyInput(), { target: { value: line.quantity } });
    fireEvent.change(priceInput(), { target: { value: line.productId === FLOUR.id ? "30" : "100" } });
    fireEvent.click(screen.getByRole("button", { name: /create quote/i }));
  }

  it("IFQ-08a RED-BEFORE: a quote line of 2.5 hours is sent as 2.5", async () => {
    const server = installServer();
    await openQuote({ quantity: "2.5" });
    await waitFor(() => expect(server.sent("quotes")).toHaveLength(1));
    expect(sentItems(server.sent("quotes")[0])[0]).toMatchObject({ quantity: 2.5, unitPrice: 100 });
  });

  it("IFQ-08b RED-BEFORE: a stock line with 1.5 sends nothing and says whole units", async () => {
    const server = installServer();
    await openQuote({ quantity: "1.5", productId: FLOUR.id });
    await settle(50);
    expect(server.sent("quotes"), "nothing is sent for 1.5 of a stock product").toEqual([]);
    expect(screen.getAllByText(/whole units/i).length, "a plain whole-units message").toBeGreaterThan(0);
  });
});
