/**
 * CATALOG-GAPS (FU-L-064, RND-N-JOURNEYS-RED-18 section 6 packet 1): journey B3, "each product and service appears
 * exactly once in the invoice and the quote line picker".
 *
 * WHY this test exists: the line pickers of New invoice (/app/commerce/invoices/new) and of the New Quote sheet
 * (billing-form-modal's line items section) were built from products only. Services are another table (Service), so
 * a service the owner sells could not be picked onto a document at all: B3 counted it 0 times in both pickers
 * (b-catalog.spec.ts:425, :436). A service that only lists a product on the store ('Add to store', sourceProductId)
 * is the product again and is not listed a second time.
 *
 * A picked service fills the line's description and unit price and sends no productId: the productId of a document
 * line names a Product (stock, COGS); a service line is a plain line, as a typed one is.
 *
 *   LPS-01  RED-BEFORE  New invoice: the picker lists the product once and the bookable service once, and not the
 *                       store listing of the product
 *   LPS-02  RED-BEFORE  New invoice: picking the service fills description and price; the save sends the line with
 *                       no productId
 *   LPS-03  RED-BEFORE  the quote builder's picker (billing-form-modal) lists each once when given the services
 *   LPS-04  RED-BEFORE  the line handlers: a service choice fills the line and keeps productId empty; a product chosen
 *                       after it replaces it
 *   LPS-05  RED-BEFORE  Sales > Quotes reads the business's services and hands the bookable ones to the New Quote
 *                       sheet; a quote with a service line sends no productId
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, renderHook, act } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce/invoices/new",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
const BIZ = "biz_lps";
vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: async () => "biz_lps",
  getStoredBusinessId: () => "biz_lps",
  getCachedBusiness: () => ({ id: "biz_lps", currency: "TTD" }),
}));

const CURRY = { id: "prod_curry", name: "Curry powder", price: 18, currency: "TTD", category: "PRODUCT", isActive: true, inventoryMode: "untracked" };
const CONSULT = { id: "svc_consult", name: "Consultation", duration: 60, price: 300, sourceProductId: null };
// 'Add to store' of the curry powder: a Service row that lists the product (sourceProductId), not a second item.
const CURRY_LISTING = { id: "svc_curry_listing", name: "Curry powder", duration: 30, price: 18, sourceProductId: CURRY.id };
const CLIENT = { id: "ct_lps", firstName: "Ada", lastName: "Customer", email: "ada@example.test" };

const servicesRead = vi.hoisted(() => vi.fn());
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchContacts: async () => ({ data: { contacts: [CLIENT] }, error: null }),
    fetchProducts: async () => ({ data: [CURRY], error: null }),
    fetchLineServices: servicesRead,
    fetchDocumentTemplates: async () => ({ data: { templates: [], branding: {} }, error: null }),
  };
});
vi.mock("@/app/app/commerce/hooks/use-business-preview", () => ({
  useBusinessPreview: () => ({ businessData: { name: "Acme Studio", primaryColor: "#F97316", secondaryColor: "#111" }, saveBranding: vi.fn(), savingBranding: false }),
}));

import NewInvoicePage from "../new/page";
import { BillingFormModal } from "@/app/app/commerce/components/billing-form-modal";
import { useLineItemHandlers } from "@/app/app/commerce/hooks/use-line-item-handlers";
import type { InvoiceLineItem } from "@/app/app/commerce/components/commerce-types";
import type { Product, Service } from "@/lib/client";
import { settle } from "@/test/settle";

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: status < 400, status, statusText: status < 400 ? "OK" : "Error", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}

type Call = { method: string; path: string; body: Record<string, unknown> | null };
function installServer() {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ method, path: url.pathname, body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null });
    if (method === "POST" && url.pathname === `/commerce/businesses/${BIZ}/invoices`) {
      return jsonResponse(201, { id: "inv_lps", invoiceNumber: "INV-0001", status: "DRAFT", total: 300, currency: "TTD", items: [] });
    }
    if (method === "POST" && url.pathname === `/commerce/businesses/${BIZ}/quotes`) {
      return jsonResponse(201, { id: "qt_lps", quoteNumber: "QT-0001", status: "DRAFT", total: 300, currency: "TTD", items: [] });
    }
    return jsonResponse(200, {});
  }));
  const sent = (kind: "invoices" | "quotes") => calls.filter((c) => c.method === "POST" && c.path === `/commerce/businesses/${BIZ}/${kind}`);
  return { calls, sent };
}

/** The choices of the line picker: the select that offers the product. */
function pickerChoices(): string[] {
  const select = document.querySelector(`select option[value="${CURRY.id}"]`)!.parentElement as HTMLSelectElement;
  return Array.from(select.options).map((o) => o.text.trim());
}
const countNamed = (choices: string[], name: string) =>
  choices.filter((c) => c === name || c.startsWith(`${name} `) || c.startsWith(`${name} (`)).length;

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-lps");
  servicesRead.mockReset();
  servicesRead.mockResolvedValue({ data: [CONSULT, CURRY_LISTING], error: null });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("New invoice: services in the line picker (journey B3)", () => {
  it("LPS-01 RED-BEFORE: the picker lists the product once and the bookable service once", async () => {
    installServer();
    render(<NewInvoicePage />);
    await waitFor(() => expect(document.querySelector(`select option[value="${CURRY.id}"]`)).not.toBeNull());
    await waitFor(() => expect(countNamed(pickerChoices(), CONSULT.name)).toBe(1));
    expect(countNamed(pickerChoices(), CURRY.name), JSON.stringify(pickerChoices())).toBe(1);
  });

  it("LPS-02 RED-BEFORE: picking the service fills description and price, and the save sends no productId", async () => {
    const server = installServer();
    render(<NewInvoicePage />);
    await waitFor(() => expect(countNamed(document.querySelector(`select option[value="${CURRY.id}"]`) ? pickerChoices() : [], CONSULT.name)).toBe(1));
    const select = document.querySelector(`select option[value="${CURRY.id}"]`)!.parentElement as HTMLSelectElement;
    const option = Array.from(select.options).find((o) => o.text.trim().startsWith(CONSULT.name))!;
    fireEvent.change(select, { target: { value: option.value } });
    expect(select.value, "the picker shows the chosen service").toBe(option.value);
    expect((screen.getByPlaceholderText("Item description") as HTMLInputElement).value).toBe(CONSULT.name);

    const client = screen.getByRole("option", { name: "Select a client..." }).closest("select") as HTMLSelectElement;
    fireEvent.change(client, { target: { value: CLIENT.id } });
    fireEvent.click(screen.getAllByRole("button", { name: /save draft/i })[0]!);
    await waitFor(() => expect(server.sent("invoices")).toHaveLength(1));
    const line = (server.sent("invoices")[0]!.body!.items as Array<Record<string, unknown>>)[0]!;
    expect(line).toMatchObject({ description: CONSULT.name, quantity: 1, unitPrice: 300 });
    expect(line).not.toHaveProperty("productId");
    expect(line).not.toHaveProperty("serviceId");
  });
});

describe("the quote builder's line picker (journey B3)", () => {
  it("LPS-03 RED-BEFORE: lists the product and the bookable service once each", async () => {
    installServer();
    const props = {
      open: true, onClose: vi.fn(), onSubmit: vi.fn(), docType: "quote" as const, isEditing: false, contacts: [],
      products: [CURRY] as unknown as Product[], services: [CONSULT, CURRY_LISTING] as unknown as Service[],
      currency: "TTD", contactId: "", onContactChange: vi.fn(), dateValue: "", onDateChange: vi.fn(),
      items: [{ id: "l1", productId: "", description: "", quantity: "1", unitPrice: "" }],
      onAddItem: vi.fn(), onRemoveItem: vi.fn(), onUpdateItem: vi.fn(), onSelectProduct: vi.fn(),
      taxRate: "", onTaxRateChange: vi.fn(), discountType: "PERCENT" as const, onDiscountTypeChange: vi.fn(),
      discountValue: "", onDiscountValueChange: vi.fn(), notes: "", onNotesChange: vi.fn(),
    };
    // services is new in this packet; the cast keeps the RED commit compiling against the old props type.
    const Sheet = BillingFormModal as unknown as React.ComponentType<typeof props>;
    render(<Sheet {...props} />);
    await waitFor(() => expect(document.querySelector(`select option[value="${CURRY.id}"]`)).not.toBeNull());
    // The sheet reads its document templates on open; the read settles before the test ends.
    await settle(50);
    const choices = pickerChoices();
    expect(countNamed(choices, CONSULT.name), JSON.stringify(choices)).toBe(1);
    expect(countNamed(choices, CURRY.name), JSON.stringify(choices)).toBe(1);
  });

  it("LPS-04 RED-BEFORE: a service choice fills the line with no productId; a product chosen after it replaces it", () => {
    let items: InvoiceLineItem[] = [{ id: "l1", productId: "", description: "", quantity: "1", unitPrice: "" }];
    const update = (updater: (prev: InvoiceLineItem[]) => InvoiceLineItem[]) => { items = updater(items); };
    // The third argument is new in this packet.
    const useHandlers = useLineItemHandlers as unknown as (
      u: typeof update, p: Product[], s: Service[],
    ) => ReturnType<typeof useLineItemHandlers>;
    const { result } = renderHook(() => useHandlers(update, [CURRY] as unknown as Product[], [CONSULT] as unknown as Service[]));
    act(() => result.current.selectProduct("l1", `service:${CONSULT.id}`));
    expect(items[0]).toMatchObject({ productId: "", serviceId: CONSULT.id, description: CONSULT.name, unitPrice: "300" });
    act(() => result.current.selectProduct("l1", CURRY.id));
    expect(items[0]).toMatchObject({ productId: CURRY.id, description: CURRY.name, unitPrice: "18" });
    expect(items[0]!.serviceId ?? "").toBe("");
  });
});
