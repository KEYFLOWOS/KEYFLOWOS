/**
 * FU-L-083 / RND-E Packet 8 (DOCUMENT-SAVE-PATH-PINS): pins the QuotesPanel
 * save paths from RND-E §11.2 (P5, P6, P7, P8).
 *
 *   DSP-04 (P5a) QuotesPanel create: a 2.5 line is sent as 2.5.
 *   DSP-05 (P5b) QuotesPanel create: a stock-tracked product with 1.5 shows
 *                "whole units" and sends nothing.
 *   DSP-06 (P6)  QuotesPanel edit: loading a stored 2.5 line with a productId
 *                and saving unchanged sends quantity 2.5 and keeps productId.
 *   DSP-07 (P7)  QuotesPanel duplicate: duplicating a quote with a 2.5 line
 *                creates the duplicate with quantity 2.5.
 *   DSP-08 (P8)  QuotesPanel extend expiry: extending an expired quote with a
 *                stored 2.5 line and productId sends expiryDate only (leaving
 *                stored lines and productId intact on the server).
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const toastApi = vi.hoisted(() =>
  Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
);
vi.mock("sonner", () => ({ toast: toastApi }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/use-return-navigation", () => ({
  useReturnNavigation: () => ({ getReturnLabel: () => "Back", navigateBack: vi.fn() }),
}));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => undefined }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
vi.mock("@/lib/resume-task-registry", () => ({
  registerInterruptedTask: (task: { id: string }) => task.id,
  markTaskCompleted: vi.fn(),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../hooks/use-business-preview", () => ({
  useBusinessPreview: () => ({
    businessData: { name: "Acme Studio", primaryColor: "#F97316", secondaryColor: "#111111" },
    saveBranding: vi.fn(),
    savingBranding: false,
  }),
}));
vi.mock("../../components/invoice-drive-uploader", () => ({
  InvoiceDriveUploader: () => null,
  buildTemplateData: () => ({}),
}));
vi.mock("@/components/contacts", () => ({
  ContactSelect: ({ value, onChange }: { value: string; onChange: (id: string) => void }) => (
    <div>
      <output aria-label="Client">{value}</output>
      <button type="button" onClick={() => onChange("ct_qpin")}>
        Test: choose client
      </button>
    </div>
  ),
}));

import QuotesPanel from "../quotes-panel";
import type { Quote, Invoice, Product } from "@/lib/client";
import { settle } from "@/test/settle";

const BIZ = "biz_qpin";
const FLOUR = {
  id: "prod_qpin_flour",
  name: "Flour bag",
  price: 30,
  currency: "TTD",
  category: "PRODUCT",
  isActive: true,
  inventoryMode: "tracked",
} as unknown as Product;
const DESIGN = {
  id: "prod_qpin_design",
  name: "Design hour",
  price: 100,
  currency: "TTD",
  category: "SERVICE",
  isActive: true,
  inventoryMode: null,
} as unknown as Product;
const CLIENT = { id: "ct_qpin", firstName: "Ana", lastName: "Lee", email: "ana@example.test" };

function buildQuote(id: string, fields: Partial<Quote> = {}): Quote {
  return {
    id,
    quoteNumber: `QT-${id}`,
    status: "DRAFT",
    subtotal: 250,
    taxRate: 0,
    taxAmount: 0,
    discountType: "PERCENT",
    discountValue: 0,
    discountAmount: 0,
    total: 250,
    currency: "TTD",
    issueDate: "2026-11-01T10:00:00.000Z",
    expiryDate: "2099-06-30T00:00:00.000Z",
    businessId: BIZ,
    contactId: CLIENT.id,
    contact: CLIENT as Quote["contact"],
    items: [
      {
        id: "qi_1",
        description: "Design hour",
        quantity: 2.5,
        unitPrice: 100,
        total: 250,
        productId: DESIGN.id,
      },
    ],
    notes: "Standard quote",
    ...fields,
  } as Quote;
}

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

type Call = { method: string; path: string; body: Record<string, unknown> | null };
function installServer(quotes: Quote[]) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(
        typeof input === "string" ? input : ((input as Request).url ?? String(input)),
        "http://localhost",
      );
      const method = (init?.method ?? "GET").toUpperCase();
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      calls.push({ method, path: url.pathname, body });

      if (method === "POST" && url.pathname === `/commerce/businesses/${BIZ}/quotes`) {
        return jsonResponse(201, buildQuote("qt_created", { items: (body?.items as Quote["items"]) ?? [] }));
      }
      if (method === "PATCH" && url.pathname.startsWith(`/commerce/businesses/${BIZ}/quotes/`)) {
        const id = url.pathname.split("/").pop()!;
        const existing = quotes.find((q) => q.id === id) ?? buildQuote(id);
        return jsonResponse(200, { ...existing, ...(body ?? {}) });
      }
      if (/template/i.test(url.pathname)) return jsonResponse(200, { templates: [], branding: {} });
      if (method === "GET" && /^\/crm\/businesses\/[^/]+\/contacts\/[^/]+$/.test(url.pathname)) {
        return jsonResponse(200, { contact: null, events: [], notes: [], tasks: [] });
      }
      return jsonResponse(200, {});
    }),
  );
  return {
    calls,
    posts: () => calls.filter((c) => c.method === "POST" && c.path === `/commerce/businesses/${BIZ}/quotes`),
    patches: () => calls.filter((c) => c.method === "PATCH" && c.path.startsWith(`/commerce/businesses/${BIZ}/quotes/`)),
  };
}

function PanelHost({ initialQuotes, triggerNew = 0 }: { initialQuotes: Quote[]; triggerNew?: number }) {
  const [quotes, setQuotes] = useState<Quote[]>(initialQuotes);
  const [, setInvoices] = useState<Invoice[]>([]);
  return (
    <QuotesPanel
      quotes={quotes}
      contacts={[CLIENT] as never}
      products={[FLOUR, DESIGN]}
      businessId={BIZ}
      loading={false}
      currency="TTD"
      gmailStatus={{ connected: false, email: null }}
      setProducts={vi.fn()}
      setQuotes={setQuotes}
      setInvoices={setInvoices}
      triggerNew={triggerNew}
    />
  );
}

const fieldInputs = (label: string) =>
  screen
    .getAllByText(label, { selector: "label" })
    .map((l) => l.parentElement!.querySelector("input") as HTMLInputElement);
const qtyInput = (i = 0) => fieldInputs("Qty")[i]!;
const priceInput = (i = 0) => fieldInputs("Unit Price")[i]!;
const sentItems = (call: Call | undefined) => (call?.body?.items ?? []) as Array<Record<string, unknown>>;

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-v1qpin");
  toastApi.mockReset();
  toastApi.success.mockReset();
  toastApi.error.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("FU-L-083 (P5–P8): QuotesPanel create, edit, duplicate, and extend preserve decimals and productId", () => {
  it("DSP-04 (P5a): QuotesPanel create sends 2.5 as 2.5", async () => {
    const server = installServer([]);
    const view = render(<PanelHost initialQuotes={[]} triggerNew={0} />);
    view.rerender(<PanelHost initialQuotes={[]} triggerNew={1} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test: choose client" }));
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Design hour" } });
    fireEvent.change(qtyInput(), { target: { value: "2.5" } });
    fireEvent.change(priceInput(), { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /create quote/i }));

    await waitFor(() => expect(server.posts()).toHaveLength(1));
    expect(sentItems(server.posts()[0])[0]).toMatchObject({
      description: "Design hour",
      quantity: 2.5,
      unitPrice: 100,
    });
  });

  it("DSP-05 (P5b): QuotesPanel create blocks 1.5 of a stock-tracked product and sends nothing", async () => {
    const server = installServer([]);
    const view = render(<PanelHost initialQuotes={[]} triggerNew={0} />);
    view.rerender(<PanelHost initialQuotes={[]} triggerNew={1} />);

    fireEvent.click(await screen.findByRole("button", { name: "Test: choose client" }));
    const select = document.querySelector(`select option[value="${FLOUR.id}"]`)!
      .parentElement as HTMLSelectElement;
    fireEvent.change(select, { target: { value: FLOUR.id } });
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Flour bag" } });
    fireEvent.change(qtyInput(), { target: { value: "1.5" } });
    fireEvent.change(priceInput(), { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: /create quote/i }));

    await settle(50);
    expect(server.posts()).toEqual([]);
    expect(screen.getAllByText(/whole units/i).length).toBeGreaterThan(0);
  });

  const cardOf = (q: Quote) =>
    screen.getAllByText(q.quoteNumber).find((el) => !el.classList.contains("sr-only"))!;

  it("DSP-06 (P6): QuotesPanel edit loads stored 2.5 and productId, and save sends both unchanged", async () => {
    const existing = buildQuote("q_pin_edit");
    const server = installServer([existing]);
    render(<PanelHost initialQuotes={[existing]} />);

    fireEvent.click(cardOf(existing));
    await settle();
    fireEvent.click(screen.getAllByRole("button", { name: /edit quote/i })[0]!);
    await settle();

    await waitFor(() => expect(qtyInput().value).toBe("2.5"));
    fireEvent.click(screen.getByRole("button", { name: /update quote/i }));

    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(sentItems(server.patches()[0])[0]).toEqual({
      description: "Design hour",
      quantity: 2.5,
      unitPrice: 100,
      productId: DESIGN.id,
    });
  });

  it("DSP-07 (P7): QuotesPanel duplicate creates a duplicated 2.5 line with quantity 2.5", async () => {
    const existing = buildQuote("q_pin_dup");
    const server = installServer([existing]);
    render(<PanelHost initialQuotes={[existing]} />);

    fireEvent.click(cardOf(existing));
    await settle();
    fireEvent.click(screen.getAllByTitle("Duplicate quote")[0]!);
    await settle();

    await waitFor(() => expect(qtyInput().value).toBe("2.5"));
    fireEvent.click(screen.getByRole("button", { name: /create quote/i }));

    await waitFor(() => expect(server.posts()).toHaveLength(1));
    expect(sentItems(server.posts()[0])[0]).toMatchObject({
      description: "Design hour",
      quantity: 2.5,
      unitPrice: 100,
      productId: DESIGN.id,
    });
  });

  it("DSP-08 (P8): QuotesPanel extend expiry sends expiryDate only, leaving stored 2.5 and productId intact", async () => {
    const expired = buildQuote("q_pin_exp", { expiryDate: "2026-01-01T00:00:00.000Z" });
    const server = installServer([expired]);
    render(<PanelHost initialQuotes={[expired]} />);

    fireEvent.click(cardOf(expired));
    await settle();
    const dateInput = screen
      .getAllByRole("dialog")
      .map((d) => d.querySelector('input[type="date"]'))
      .find(Boolean) as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "2099-12-31" } });
    fireEvent.click(screen.getAllByRole("button", { name: /extend/i })[0]!);

    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body).toEqual({ expiryDate: "2099-12-31" });
    expect(server.patches()[0]!.body).not.toHaveProperty("items");
  });
});
