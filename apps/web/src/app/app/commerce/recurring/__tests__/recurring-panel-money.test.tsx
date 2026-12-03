/**
 * RECURRING-PANEL-MONEY (FU-L-079, web half; RND-E-MONEY-MATHS packet 2): the recurring schedule form sends the
 * server's schedule contract (RecurringInvoiceController: CreateRecurringInvoiceDto / UpdateRecurringInvoiceDto) and
 * reads it back.
 *
 * At the base the panel posted `lineItems` (each quantity through `parseInt(q) || 1`, so 2.5 hours went as 2), with
 * no `amount`, no `startDate` and no `metadata`; the server answered 500. Edit opened with no lines and tax 0
 * (`openEdit` hard-coded `items: []` and `taxRate: "0"`), the card's line list sat in a `{false && ...}` block, and
 * the form seeded tax 12.5 whatever the business's own rate.
 *
 *   RPM-01  RED-BEFORE  create: a product line typed 2.5 x 100 posts metadata.items[0] {quantity 2.5, productId},
 *                       metadata.taxRate, amount = documentAmountsFromForm(...).total and startDate; no lineItems
 *   RPM-02  RED-BEFORE  edit: a saved schedule opens with its saved lines, tax rate and discount, and Update sends them
 *   RPM-03  RED-BEFORE  the card lists the schedule's metadata.items
 *   RPM-04  RED-BEFORE  quantities go through readLineQuantity: a stock line with 1.5 and a blank quantity are field
 *                       errors and nothing is sent (never a silent 1)
 *   RPM-05  RED-BEFORE  tax seeds from the business's own rate (15), and is off (blank, sent as 0) when none is set
 *   RPM-06  review A2   Edit on a schedule saved with tax 0, the business rate (15) arriving after Edit opened: the tax
 *                       stays blank and Update sends taxRate 0
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
}));

const CLIENT = { id: "ct_rpm", firstName: "Ada", lastName: "Customer", email: "ada@example.test" };
// The customer field is a search box of its own (covered by RSC-01); here one button chooses the client.
vi.mock("@/components/contacts", () => ({
  ContactSelect: (props: { onChange: (id: string) => void; value: string }) => (
    <button type="button" data-value={props.value} onClick={() => props.onChange(CLIENT.id)}>
      Test: choose client
    </button>
  ),
}));

import RecurringPanel from "../recurring-panel";
import { documentAmountsFromForm } from "@/lib/finance/document-amounts";
import type { Product } from "@/lib/client";
import { settle } from "@/test/settle";

const BIZ = "biz_rpm";
const DESIGN = { id: "prod_design", name: "Design hour", price: 100, currency: "TTD", category: "SERVICE", isActive: true, inventoryMode: null };
const FLOUR = { id: "prod_flour", name: "Flour bag", price: 30, currency: "TTD", category: "PRODUCT", isActive: true, inventoryMode: "tracked" };
const PRODUCTS = [DESIGN, FLOUR] as unknown as Product[];

const SAVED = {
  id: "rec_rpm",
  name: "Design retainer",
  description: "Monthly design work",
  frequency: "MONTHLY",
  amount: 256.25,
  currency: "TTD",
  startDate: "2026-11-01T00:00:00.000Z",
  nextRunDate: "2026-12-15T00:00:00.000Z",
  endDate: null,
  status: "ACTIVE",
  generatedCount: 1,
  contactId: CLIENT.id,
  contact: CLIENT,
  metadata: {
    items: [{ description: "Design hours", quantity: 2.5, unitPrice: 100, productId: DESIGN.id }],
    taxRate: 12.5,
    discountType: "PERCENT",
    discountValue: 10,
  },
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Call = { method: string; path: string; body: Record<string, unknown> | null };
type SentItem = { description: string; quantity: number; unitPrice: number; productId?: string };
type SentMetadata = { items: SentItem[]; taxRate?: number; discountType?: string; discountValue?: number };

function installServer(opts: { schedules?: unknown[]; defaultTaxRate?: number | null; businessReply?: Promise<void> } = {}) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ method, path: url.pathname, body: typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null });
      if (url.pathname === `/identity/businesses/${BIZ}`) {
        if (opts.businessReply) await opts.businessReply;
        return json(200, { id: BIZ, name: "Acme", currency: "TTD", defaultTaxRate: opts.defaultTaxRate ?? null });
      }
      if (url.pathname === `/commerce/businesses/${BIZ}/recurring-invoices`) {
        if (method === "POST") return json(201, { ...SAVED, id: "rec_new" });
        return json(200, opts.schedules ?? []);
      }
      if (method === "PATCH" && url.pathname === `/commerce/businesses/${BIZ}/recurring-invoices/${SAVED.id}`) {
        return json(200, SAVED);
      }
      return json(200, []);
    }),
  );
  const writes = (method: "POST" | "PATCH") =>
    calls.filter((c) => c.method === method && c.path.startsWith(`/commerce/businesses/${BIZ}/recurring-invoices`));
  return { calls, writes };
}

/** The input under a field's label in the builder, one per line for line fields, in order. */
const fieldInputs = (label: string | RegExp) =>
  screen.getAllByText(label, { selector: "label" }).map((l) => l.parentElement!.querySelector("input") as HTMLInputElement);
const qtyInput = (i = 0) => fieldInputs("Qty")[i]!;
const priceInput = (i = 0) => fieldInputs(/^Price/)[i]!;
const taxInput = () => fieldInputs("Tax Rate (%)")[0]!;
const discountInput = () => fieldInputs(/^Discount \(/)[0]!;
const productSelect = (i = 0) =>
  Array.from(document.querySelectorAll(`select`)).filter((s) => s.querySelector(`option[value="${DESIGN.id}"]`))[i] as HTMLSelectElement;

async function openNewBuilder() {
  render(<RecurringPanel businessId={BIZ} contacts={[]} products={PRODUCTS} triggerNew={1} currency="TTD" />);
  await screen.findByText("New Recurring Schedule", {}, { timeout: 5_000 });
  await settle(20);
}

function fillHeader() {
  fireEvent.change(screen.getByPlaceholderText(/Monthly Retainer/), { target: { value: "Design retainer" } });
  fireEvent.click(screen.getByText("Test: choose client"));
  const date = document.querySelector('input[type="date"]') as HTMLInputElement;
  fireEvent.change(date, { target: { value: "2026-12-15" } });
}

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-rpm");
  window.localStorage.setItem("kf_business_id", BIZ);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("RECURRING-PANEL-MONEY (FU-L-079): the schedule form sends and reads the server contract", () => {
  it("RPM-01 a product line of 2.5 x 100 posts metadata.items, the tax rate, amount and startDate", async () => {
    const server = installServer({ defaultTaxRate: 12.5 });
    await openNewBuilder();
    fillHeader();
    fireEvent.change(productSelect(), { target: { value: DESIGN.id } });
    fireEvent.change(qtyInput(), { target: { value: "2.5" } });
    expect(priceInput().value).toBe("100");
    expect(taxInput().value).toBe("12.5");
    fireEvent.click(screen.getByRole("button", { name: /create schedule/i }));
    await settle(30);

    const posts = server.writes("POST");
    expect(posts, JSON.stringify(server.calls)).toHaveLength(1);
    const body = posts[0]!.body!;
    const metadata = body.metadata as SentMetadata;
    expect(metadata.items).toHaveLength(1);
    expect(metadata.items[0]!.quantity).toBe(2.5);
    expect(metadata.items[0]!.unitPrice).toBe(100);
    expect(metadata.items[0]!.productId).toBe(DESIGN.id);
    expect(metadata.items[0]!.description).toBe(DESIGN.name);
    expect(metadata.taxRate).toBe(12.5);
    const expected = documentAmountsFromForm({
      items: [{ quantity: "2.5", unitPrice: "100" }],
      taxRate: "12.5",
      discountType: "PERCENT",
      discountValue: "",
    });
    expect(body.amount).toBe(expected.total);
    expect(body.amount).toBe(281.25);
    expect(typeof body.startDate).toBe("string");
    expect(body.startDate).toBeTruthy();
    expect(body.nextRunDate).toBe("2026-12-15");
    expect(body.contactId).toBe(CLIENT.id);
    expect(body).not.toHaveProperty("lineItems");
    expect(body).not.toHaveProperty("taxRate");
    expect(body).not.toHaveProperty("notes");
    expect(screen.getByText(/TTD 281\.25/)).toBeInTheDocument();
  }, 20_000);

  it("RPM-02 Edit opens a saved schedule with its lines, tax and discount, and Update sends them back", async () => {
    const server = installServer({ schedules: [SAVED], defaultTaxRate: null });
    render(<RecurringPanel businessId={BIZ} contacts={[]} products={PRODUCTS} currency="TTD" />);
    fireEvent.click(await screen.findByTitle("Edit", {}, { timeout: 5_000 }));
    await settle(20);
    expect(qtyInput().value).toBe("2.5");
    expect(priceInput().value).toBe("100");
    expect(productSelect().value).toBe(DESIGN.id);
    expect(taxInput().value).toBe("12.5");
    expect(discountInput().value).toBe("10");
    fireEvent.click(screen.getByRole("button", { name: /update schedule/i }));
    await settle(30);

    const patches = server.writes("PATCH");
    expect(patches, JSON.stringify(server.calls)).toHaveLength(1);
    const body = patches[0]!.body!;
    expect(body.metadata).toEqual({
      items: [{ description: "Design hours", quantity: 2.5, unitPrice: 100, productId: DESIGN.id }],
      taxRate: 12.5,
      discountType: "PERCENT",
      discountValue: 10,
    });
    expect(body.amount).toBe(256.25);
    expect(body.description).toBe("Monthly design work");
  }, 20_000);

  it("RPM-03 the schedule card lists its saved lines", async () => {
    installServer({ schedules: [SAVED] });
    render(<RecurringPanel businessId={BIZ} contacts={[]} products={PRODUCTS} currency="TTD" />);
    expect(await screen.findByText(/Design hours x2\.5 @ 100/, {}, { timeout: 5_000 })).toBeInTheDocument();
  }, 20_000);

  it("RPM-04 a stock line of 1.5 and a blank quantity are field errors and nothing is sent", async () => {
    const server = installServer({ defaultTaxRate: null });
    await openNewBuilder();
    fillHeader();
    fireEvent.change(productSelect(), { target: { value: FLOUR.id } });
    fireEvent.change(qtyInput(), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: /create schedule/i }));
    await settle(30);
    expect(screen.getAllByText(/counted in stock, so it takes whole units/i).length).toBeGreaterThan(0);
    fireEvent.change(qtyInput(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /create schedule/i }));
    await settle(30);
    expect(screen.getAllByText(/Enter a quantity, like 1 or 2\.5\./).length).toBeGreaterThan(0);
    expect(server.writes("POST")).toHaveLength(0);
  }, 20_000);

  it("RPM-06 Edit on a schedule saved with tax 0 keeps tax 0 when the business rate arrives after it opened", async () => {
    let answerBusiness!: () => void;
    const businessReply = new Promise<void>((resolve) => { answerBusiness = resolve; });
    const untaxed = { ...SAVED, amount: 250, metadata: { items: SAVED.metadata.items, taxRate: 0 } };
    const server = installServer({ schedules: [untaxed], defaultTaxRate: 15, businessReply });
    render(<RecurringPanel businessId={BIZ} contacts={[]} products={PRODUCTS} currency="TTD" />);
    fireEvent.click(await screen.findByTitle("Edit", {}, { timeout: 5_000 }));
    await settle(20);
    expect(taxInput().value).toBe("");
    answerBusiness();
    await settle(30);
    expect(server.calls.some((c) => c.path === `/identity/businesses/${BIZ}`)).toBe(true);
    expect(taxInput().value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: /update schedule/i }));
    await settle(30);
    const patches = server.writes("PATCH");
    expect(patches, JSON.stringify(server.calls)).toHaveLength(1);
    expect((patches[0]!.body!.metadata as SentMetadata).taxRate).toBe(0);
    expect(patches[0]!.body!.amount).toBe(250);
  }, 20_000);

  it("RPM-05 tax seeds from the business's own rate, and is off when none is set", async () => {
    installServer({ defaultTaxRate: 15 });
    await openNewBuilder();
    expect(taxInput().value).toBe("15");
    cleanup();
    vi.unstubAllGlobals();

    const server = installServer({ defaultTaxRate: null });
    await openNewBuilder();
    expect(taxInput().value).toBe("");
    fillHeader();
    fireEvent.change(productSelect(), { target: { value: DESIGN.id } });
    fireEvent.click(screen.getByRole("button", { name: /create schedule/i }));
    await settle(30);
    const posts = server.writes("POST");
    expect(posts, JSON.stringify(server.calls)).toHaveLength(1);
    expect((posts[0]!.body!.metadata as SentMetadata).taxRate).toBe(0);
    expect(posts[0]!.body!.amount).toBe(100);
  }, 20_000);
});
