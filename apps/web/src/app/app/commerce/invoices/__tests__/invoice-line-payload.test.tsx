/**
 * INVOICE-LINE-PAYLOAD (FU-L-080, RND-E packet 4):
 *
 * New and edit invoice pages must build every line item through one
 * `documentLinePayload(item, products)` helper in `lib/finance/document-amounts.ts`
 * so stock-tracked and catalog lines carry `productId` to the server (where
 * whole-unit stock enforcement and COGS/stock linkage run), edits preserve any
 * stored `productId` (even when the product is no longer in the active catalog),
 * and form sentinels ("", "__NEW__", "service:...") are never sent as productId.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const push = vi.hoisted(() => vi.fn());
const mockInvoiceId = vi.hoisted(() => ({ current: "inv_l080_edit" }));
const mockFetchedInvoice = vi.hoisted(() => ({
  current: null as Record<string, unknown> | null,
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ id: mockInvoiceId.current }),
  usePathname: () => "/app/commerce/invoices/new",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: async () => "biz_l080",
  getStoredBusinessId: () => "biz_l080",
  getCachedBusiness: () => ({ id: "biz_l080", currency: "TTD" }),
}));
vi.mock("@/lib/api/pricing", () => ({
  useTierPricePrefill: () => ({
    priceTyped: () => {},
    productPicked: () => {},
    lookupWarning: null,
  }),
}));
vi.mock("../../hooks/use-line-services", () => ({
  useLineServices: () => [
    { id: "svc_l080_consult", name: "Hearing Assessment", price: 350, duration: 60 },
  ],
}));
vi.mock("@/components/key/paste-message-box", () => ({
  PasteMessageBox: () => null,
  discountThatFits: () => ({ discount: null, leftOut: null }),
  draftedLinesSentence: () => "",
  subtotalWithDraft: () => 0,
}));

const TRACKED_PRODUCT = {
  id: "prod_l080_aid",
  name: "BTE Hearing Aid",
  price: 2500,
  currency: "TTD",
  inventoryMode: "tracked",
  isActive: true,
};
const UNTRACKED_PRODUCT = {
  id: "prod_l080_fit",
  name: "Fitting Session",
  price: 150,
  currency: "TTD",
  inventoryMode: "untracked",
  isActive: true,
};

vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchContacts: async () => ({
      data: { contacts: [{ id: "ct_l080", firstName: "Maya", lastName: "Singh", email: "maya@example.test" }] },
      error: null,
    }),
    fetchProducts: async () => ({
      data: [TRACKED_PRODUCT, UNTRACKED_PRODUCT],
      error: null,
    }),
    getInvoice: async () => ({
      data: mockFetchedInvoice.current,
      error: null,
    }),
  };
});

import * as docAmounts from "@/lib/finance/document-amounts";
import NewInvoicePage from "../new/page";
import EditInvoicePage from "../[id]/edit/page";

const BIZ = "biz_l080";
const CREATE_PATH = `/commerce/businesses/${BIZ}/invoices`;
const UPDATE_PATH = `/commerce/businesses/${BIZ}/invoices/inv_l080_edit`;

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 400 ? "Error" : "OK",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

type CapturedCall = { method: string; path: string; body: Record<string, unknown> | null };

function installFetchCapture() {
  const calls: CapturedCall[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input));
      const method = (init?.method ?? "GET").toUpperCase();
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      calls.push({ method, path: url.pathname, body });
      if (method === "POST" && url.pathname === CREATE_PATH) {
        return jsonResponse(201, { id: "inv_l080_created", invoiceNumber: "INV-080", status: "DRAFT", total: 2500, currency: "TTD" });
      }
      if (method === "PATCH" && url.pathname === UPDATE_PATH) {
        return jsonResponse(200, { id: "inv_l080_edit", invoiceNumber: "INV-080", status: "DRAFT", total: 2500, currency: "TTD" });
      }
      return jsonResponse(200, {});
    }),
  );
  return calls;
}

describe("FU-L-080 (INVOICE-LINE-PAYLOAD): documentLinePayload and invoice pages send productId", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem("kf_token", "token-l080");
    push.mockReset();
    mockFetchedInvoice.current = null;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it("exports documentLinePayload that emits productId, validates tracked whole units, and strips sentinels", () => {
    const helper = (docAmounts as Record<string, unknown>).documentLinePayload as
      | ((item: Record<string, unknown>, products: ReadonlyArray<{ id: string; inventoryMode?: unknown }>) => Record<string, unknown>)
      | undefined;
    expect(typeof helper, "documentLinePayload must be exported from document-amounts.ts").toBe("function");

    // Tracked product with whole quantity succeeds with productId
    expect(
      helper!(
        { description: "BTE Hearing Aid", quantity: "2", unitPrice: "2500", productId: TRACKED_PRODUCT.id },
        [TRACKED_PRODUCT],
      ),
    ).toEqual({
      ok: true,
      line: { description: "BTE Hearing Aid", quantity: 2, unitPrice: 2500, productId: TRACKED_PRODUCT.id },
    });

    // Tracked product with fractional quantity fails with whole-units error
    const frac = helper!(
      { description: "BTE Hearing Aid", quantity: "1.5", unitPrice: "2500", productId: TRACKED_PRODUCT.id },
      [TRACKED_PRODUCT],
    );
    expect(frac).toEqual({
      ok: false,
      field: "quantity",
      error: docAmounts.STOCK_WHOLE_UNITS_MESSAGE,
    });

    // Stored archived productId not in active catalog is preserved
    expect(
      helper!(
        { description: "Archived Aid", quantity: "1", unitPrice: "1800", productId: "prod_archived_1" },
        [TRACKED_PRODUCT],
      ),
    ).toEqual({
      ok: true,
      line: { description: "Archived Aid", quantity: 1, unitPrice: 1800, productId: "prod_archived_1" },
    });

    // Synthetic sentinels ("", "__NEW__", "service:...") never leak into productId
    for (const badId of ["", "__NEW__", "service:svc_l080_consult"]) {
      const res = helper!(
        { description: "Custom Service", quantity: "1.5", unitPrice: "200", productId: badId },
        [TRACKED_PRODUCT],
      ) as { ok: true; line: Record<string, unknown> };
      expect(res.ok).toBe(true);
      expect(res.line).not.toHaveProperty("productId");
    }

    // Negative price is refused cleanly
    expect(
      helper!({ description: "Bad line", quantity: "1", unitPrice: "-10", productId: "" }, []),
    ).toMatchObject({ ok: false, field: "unitPrice" });
  });

  it("New Invoice page sends items[0].productId when a tracked product is selected", async () => {
    const calls = installFetchCapture();
    render(<NewInvoicePage />);

    const clientSelect = (await screen.findByRole("option", { name: "Select a client..." })).closest("select") as HTMLSelectElement;
    fireEvent.change(clientSelect, { target: { value: "ct_l080" } });

    const productSelect = screen.getByRole("option", { name: "Product..." }).closest("select") as HTMLSelectElement;
    fireEvent.change(productSelect, { target: { value: TRACKED_PRODUCT.id } });

    fireEvent.click(screen.getByRole("button", { name: /Save Draft/ }));

    await waitFor(() => {
      expect(calls.some((c) => c.method === "POST" && c.path === CREATE_PATH)).toBe(true);
    });
    const post = calls.find((c) => c.method === "POST" && c.path === CREATE_PATH)!;
    const sentItems = post.body?.items as Array<Record<string, unknown>>;
    expect(sentItems).toHaveLength(1);
    expect(sentItems[0]).toMatchObject({
      description: "BTE Hearing Aid",
      quantity: 1,
      unitPrice: 2500,
      productId: TRACKED_PRODUCT.id,
    });
  });

  it("Edit Invoice page preserves stored productId (including archived products) and sends newly picked productId", async () => {
    mockFetchedInvoice.current = {
      id: "inv_l080_edit",
      invoiceNumber: "INV-080",
      status: "DRAFT",
      currency: "TTD",
      contactId: "ct_l080",
      dueDate: "2026-12-31T00:00:00.000Z",
      taxRate: 0,
      discountType: "PERCENT",
      discountValue: 0,
      notes: "",
      items: [
        { id: "line_1", productId: "prod_archived_legacy", description: "Legacy Device", quantity: 1, unitPrice: 1200 },
        { id: "line_2", productId: "", description: "Plain Line", quantity: 1, unitPrice: 100 },
      ],
    };
    const calls = installFetchCapture();
    render(<EditInvoicePage />);

    // Wait for invoice lines to render
    await screen.findByDisplayValue("Legacy Device");

    // Pick tracked product on the second line
    const pickers = screen.getAllByRole("option", { name: "Product..." }).map((o) => o.closest("select") as HTMLSelectElement);
    expect(pickers).toHaveLength(2);
    fireEvent.change(pickers[1]!, { target: { value: TRACKED_PRODUCT.id } });

    // Save changes (click first Save Changes button)
    fireEvent.click(screen.getAllByRole("button", { name: /Save Changes/ })[0]!);

    await waitFor(() => {
      expect(calls.some((c) => c.method === "PATCH" && c.path === UPDATE_PATH)).toBe(true);
    });
    const patch = calls.find((c) => c.method === "PATCH" && c.path === UPDATE_PATH)!;
    const sentItems = patch.body?.items as Array<Record<string, unknown>>;
    expect(sentItems).toHaveLength(2);
    expect(sentItems[0]).toMatchObject({
      description: "Legacy Device",
      quantity: 1,
      unitPrice: 1200,
      productId: "prod_archived_legacy",
    });
    expect(sentItems[1]).toMatchObject({
      description: "BTE Hearing Aid",
      quantity: 1,
      unitPrice: 2500,
      productId: TRACKED_PRODUCT.id,
    });
  });
});
