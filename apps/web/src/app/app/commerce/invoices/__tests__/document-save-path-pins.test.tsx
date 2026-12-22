/**
 * FU-L-083 / RND-E Packet 8 (DOCUMENT-SAVE-PATH-PINS): pins the remaining live
 * invoice and composer save paths from RND-E §11.2 (P2 and P4).
 *
 *   DSP-01 (P2)  EditInvoicePage loads a stored 2.5 line, changes ONLY notes,
 *                and saves: the PATCH still carries quantity 2.5 (never truncated to 2).
 *   DSP-02 (P4a) RevenueComposer invoice create: a 2.5 line is sent as 2.5.
 *   DSP-03 (P4b) RevenueComposer invoice create: a stock-tracked product with 1.5
 *                shows a plain "whole units" message and sends nothing.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: toastError,
    info: vi.fn(),
    warning: vi.fn(),
  }),
}));

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: nav.push,
    replace: vi.fn(),
    back: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/app/commerce/invoices/inv_pin_1/edit",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: "inv_pin_1" }),
}));

const BIZ = "biz_v1dsp";
vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: async () => "biz_v1dsp",
  getStoredBusinessId: () => "biz_v1dsp",
  getCachedBusiness: () => ({ id: "biz_v1dsp", currency: "TTD" }),
}));

const FLOUR = {
  id: "prod_dsp_flour",
  name: "Flour bag",
  price: 30,
  currency: "TTD",
  category: "PRODUCT",
  isActive: true,
  inventoryMode: "tracked",
};
const DESIGN = {
  id: "prod_dsp_design",
  name: "Design hour",
  price: 100,
  currency: "TTD",
  category: "SERVICE",
  isActive: true,
  inventoryMode: null,
};
const CLIENT = {
  id: "ct_dsp",
  firstName: "Ada",
  lastName: "Customer",
  email: "ada@example.test",
};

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
  useBusinessPreview: () => ({
    businessData: { name: "Acme Studio", primaryColor: "#F97316", secondaryColor: "#111" },
    saveBranding: vi.fn(),
    savingBranding: false,
  }),
}));

vi.mock("@/app/app/commerce/components/billing-form-modal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/app/commerce/components/billing-form-modal")>();
  const Real = actual.BillingFormModal;
  return {
    ...actual,
    BillingFormModal: (props: React.ComponentProps<typeof Real>) => (
      <>
        {props.open && (
          <button type="button" onClick={() => props.onContactChange(CLIENT.id)}>
            Test: choose client
          </button>
        )}
        <Real {...props} />
      </>
    ),
  };
});

import EditInvoicePage from "../[id]/edit/page";
import { RevenueComposer } from "@/app/app/finance/components/revenue-composer";
import type { Product } from "@/lib/client";
import { settle } from "@/test/settle";

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return {
    ok: status < 400,
    status,
    statusText: status < 400 ? "OK" : "Error",
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
  } as unknown as Response;
}

const STORED_FRACTIONAL_INVOICE = {
  id: "inv_pin_1",
  invoiceNumber: "INV-0250",
  status: "DRAFT",
  currency: "TTD",
  contactId: CLIENT.id,
  dueDate: null,
  items: [
    {
      id: "it_dsp_1",
      description: "Design hours",
      quantity: 2.5,
      unitPrice: 100,
      total: 250,
    },
  ],
  taxRate: 0,
  discountType: null,
  discountValue: null,
  notes: "Initial note",
};

type Call = { method: string; path: string; body: Record<string, unknown> | null };
function installServer() {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(
        typeof input === "string" ? input : ((input as Request).url ?? String(input)),
        "http://localhost",
      );
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({
        method,
        path: url.pathname,
        body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null,
      });
      if (method === "GET" && url.pathname === `/commerce/businesses/${BIZ}/invoices/inv_pin_1`) {
        return jsonResponse(200, STORED_FRACTIONAL_INVOICE);
      }
      if (method === "PATCH" && url.pathname === `/commerce/businesses/${BIZ}/invoices/inv_pin_1`) {
        return jsonResponse(200, { ...STORED_FRACTIONAL_INVOICE, notes: "Updated note only" });
      }
      if (method === "POST" && url.pathname === `/commerce/businesses/${BIZ}/invoices`) {
        return jsonResponse(201, {
          id: "inv_dsp_new",
          invoiceNumber: "INV-0251",
          status: "DRAFT",
          total: 250,
          currency: "TTD",
          items: [],
        });
      }
      if (/template/i.test(url.pathname)) return jsonResponse(200, { templates: [], branding: {} });
      return jsonResponse(200, {});
    }),
  );
  const sent = (kind: "invoices" | "quotes", method = "POST") =>
    calls.filter((c) => c.method === method && c.path === `/commerce/businesses/${BIZ}/${kind}`);
  return { calls, sent };
}

const fieldInputs = (label: string) =>
  screen
    .getAllByText(label, { selector: "label" })
    .map((l) => l.parentElement!.querySelector("input") as HTMLInputElement);
const qtyInput = (i = 0) => fieldInputs("Qty")[i]!;
const priceInput = (i = 0) => fieldInputs("Unit Price")[i]!;
const sentItems = (call: Call | undefined) => (call?.body?.items ?? []) as Array<Record<string, unknown>>;

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-v1dsp");
  nav.push.mockReset();
  toastError.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("FU-L-083 (P2): EditInvoicePage preserves a stored 2.5 quantity on notes-only edit", () => {
  it("DSP-01: loads stored 2.5, changes only notes, and PATCH carries quantity 2.5", async () => {
    const server = installServer();
    render(<EditInvoicePage />);

    await waitFor(() => expect(qtyInput().value).toBe("2.5"));
    const notes = screen.getByDisplayValue("Initial note");
    fireEvent.change(notes, { target: { value: "Updated note only" } });
    fireEvent.click(screen.getAllByRole("button", { name: /save changes/i })[0]!);

    const patches = () => server.calls.filter((c) => c.method === "PATCH");
    await waitFor(() => expect(patches()).toHaveLength(1));
    expect(patches()[0]!.body).toMatchObject({ notes: "Updated note only" });
    expect(sentItems(patches()[0])[0]).toMatchObject({
      description: "Design hours",
      quantity: 2.5,
      unitPrice: 100,
    });
  });
});

describe("FU-L-083 (P4): RevenueComposer invoice create preserves decimals and blocks fractional stock", () => {
  function Composer({ invoiceTick }: { invoiceTick: number }) {
    return (
      <RevenueComposer
        businessId={BIZ}
        contacts={[CLIENT] as never}
        products={[FLOUR, DESIGN] as unknown as Product[]}
        setQuotes={vi.fn()}
        setInvoices={vi.fn()}
        setProducts={vi.fn()}
        triggerNewQuote={0}
        triggerNewInvoice={invoiceTick}
      />
    );
  }

  async function openInvoice(line: { quantity: string; productId?: string }) {
    const view = render(<Composer invoiceTick={0} />);
    view.rerender(<Composer invoiceTick={1} />);
    fireEvent.click(await screen.findByRole("button", { name: "Test: choose client" }));
    if (line.productId) {
      const select = document.querySelector(`select option[value="${line.productId}"]`)!
        .parentElement as HTMLSelectElement;
      fireEvent.change(select, { target: { value: line.productId } });
    }
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Design hours" } });
    fireEvent.change(qtyInput(), { target: { value: line.quantity } });
    fireEvent.change(priceInput(), { target: { value: line.productId === FLOUR.id ? "30" : "100" } });
    fireEvent.click(screen.getByRole("button", { name: /create invoice/i }));
  }

  it("DSP-02 (P4a): composer invoice create sends 2.5 as 2.5", async () => {
    const server = installServer();
    await openInvoice({ quantity: "2.5" });
    await waitFor(() => expect(server.sent("invoices")).toHaveLength(1));
    expect(sentItems(server.sent("invoices")[0])[0]).toMatchObject({
      description: "Design hours",
      quantity: 2.5,
      unitPrice: 100,
    });
  });

  it("DSP-03 (P4b): composer invoice create blocks 1.5 of a stock-tracked product and sends nothing", async () => {
    const server = installServer();
    await openInvoice({ quantity: "1.5", productId: FLOUR.id });
    await settle(50);
    expect(server.sent("invoices")).toEqual([]);
    expect(screen.getAllByText(/whole units/i).length).toBeGreaterThan(0);
  });
});
