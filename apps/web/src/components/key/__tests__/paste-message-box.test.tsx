/**
 * KEY-PASTE-BOX (v1 step 5; journeys D, E, F, K; rulings D-153, D-163): KEY where the work is.
 *
 *   New quote, New invoice   'Paste the customer's message' drafts lines from the business's real catalog into the
 *                            form below, through the existing POST .../ai-quote-from-conversation. Nothing is saved:
 *                            the owner checks the lines and saves as before.
 *   New booking              the same parse picks the service; the date and time are read here, from the message,
 *                            and the box says so when it cannot read them.
 *   Today, overdue rows      'Draft reminder' shows the plain ready-to-send text with KEY off, and asks
 *                            POST .../invoices/:id/ai-reminder with KEY on.
 *
 * Under KEY_DISABLED (keyDisabled from GET /identity/me, useKeyEnabled) or with AI off for the business
 * (metaData.features.ai_tools === false, the server's FeatureFlagGuard rule) no box renders and the manual forms are
 * unchanged, including the Release 0 selectors of /app/commerce/invoices/new (apps/web/e2e/release0-live.spec.ts).
 *
 * The model is never reached: the client functions are mocked.
 */
import React, { useState } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within, cleanup, fireEvent, act } from "@testing-library/react";

const BIZ = "biz_kpb_paste";
const BIZ2 = "biz_kpb_other";
const MESSAGE = "Hi, can I get 3 sponge cakes Saturday, 10% off";

const keySwitch = vi.hoisted(() => ({ state: { enabled: true, known: true } }));
const business = vi.hoisted(() => ({
  features: undefined as Record<string, boolean> | undefined,
  hours: undefined as Record<string, unknown> | undefined,
  fail: false,
  reads: 0,
}));
const client = vi.hoisted(() => ({
  quoteFromConversation: vi.fn(),
  commerceAiInvoiceReminder: vi.fn(),
  createInvoice: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn() }),
  Toaster: () => null,
}));

vi.mock("@/hooks/use-key-enabled", () => ({
  useKeyEnabled: () => keySwitch.state,
  useKeySwitchFailed: () => false,
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...real,
    apiGet: vi.fn(async (path: string) => {
      if (path === `/identity/businesses/${BIZ}` || path === `/identity/businesses/${BIZ2}`) {
        business.reads += 1;
        if (business.fail) return { data: null, error: "Service unavailable", status: 503 };
        return {
          data: { id: BIZ, metaData: business.features ? { features: business.features } : {}, businessHours: business.hours ?? null },
          error: null,
          status: 200,
        };
      }
      return { data: null, error: "not stubbed", status: 503 };
    }),
  };
});

const PRODUCTS = [
  { id: "p_sponge", name: "Sponge cake", price: 45, category: "PRODUCT", isActive: true, currency: "TTD" },
  { id: "p_cupcake", name: "Cupcake", price: 8, category: "PRODUCT", isActive: true, currency: "TTD" },
];

vi.mock("@/lib/client", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...real,
    quoteFromConversation: client.quoteFromConversation,
    commerceAiInvoiceReminder: client.commerceAiInvoiceReminder,
    fetchDocumentTemplates: vi.fn(async () => ({ data: null, error: "not stubbed" })),
    setDocumentTemplate: vi.fn(async () => ({ data: null, error: "not stubbed" })),
    fetchContacts: vi.fn(async () => ({ data: { contacts: [{ id: "c_1", firstName: "Ana", lastName: "Baker", email: "ana@example.test" }, { id: "c_2", firstName: "Ben", lastName: "Cole", email: "ben@example.test" }] }, error: null })),
    fetchProducts: vi.fn(async () => ({ data: PRODUCTS, error: null })),
    createInvoice: client.createInvoice,
    createProduct: vi.fn(),
  };
});

vi.mock("@/lib/workspace", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/workspace")>();
  return {
    ...real,
    refreshWorkspace: vi.fn(async () => BIZ),
    getStoredBusinessId: vi.fn(() => BIZ),
    getCachedBusiness: vi.fn(() => ({ id: BIZ, name: "Kay's Cakes", currency: "TTD" })),
  };
});

vi.mock("@/app/app/commerce/hooks/use-business-preview", () => ({ useBusinessPreview: () => ({ businessData: null }) }));

import { BillingFormModal } from "@/app/app/commerce/components/billing-form-modal";
import { useLineItemHandlers } from "@/app/app/commerce/hooks/use-line-item-handlers";
import type { InvoiceLineItem } from "@/app/app/commerce/components/commerce-types";
import type { Product } from "@/lib/client";
import NewInvoicePage from "@/app/app/commerce/invoices/new/page";
import BookingForm from "@/app/app/bookings/components/booking-form";
import { TodayBlocks } from "@/app/app/command-center/today/today-blocks";
import { PasteMessageBox, normalizeQuoteDraft, readBookingWhen, resetKeyDraftingForTests } from "@/components/key/paste-message-box";

/** What the route answers for MESSAGE: one catalog line (priced 0 by the model, the server fills the catalog price) and 10% off. */
function parsedSpongeCakes(unitPrice = 45) {
  return {
    data: {
      analysis: { detectedNeeds: ["sponge cakes"], intent: "ready_to_buy" },
      matchedContact: null,
      draftQuote: {
        items: [{ productId: "p_sponge", description: "Sponge cakes", quantity: 3, unitPrice }],
        currency: "TTD",
        notes: "",
        suggestedDiscount: { type: "PERCENT", value: 10, reason: "asked" },
        expiryDays: 14,
      },
      followUpSuggestions: [],
    },
    error: null,
  };
}

/** A New quote sheet whose parent holds the form, as quotes-panel.tsx does (useLineItemHandlers). */
function NewQuoteHarness({ onSubmit = vi.fn() }: { onSubmit?: () => void }) {
  const [items, setItems] = useState<InvoiceLineItem[]>([{ id: "line-1", productId: "", description: "", quantity: "1", unitPrice: "" }]);
  const [taxRate, setTaxRate] = useState("");
  const [discountType, setDiscountType] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [discountValue, setDiscountValue] = useState("");
  const [contactId, setContactId] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const products = PRODUCTS as unknown as Product[];
  const { addItem, removeItem, updateItem, selectProduct } = useLineItemHandlers((u) => setItems((prev) => u(prev)), products);
  return (
    <>
      <BillingFormModal
        open
        onClose={vi.fn()}
        onSubmit={onSubmit}
        docType="quote"
        isEditing={false}
        contacts={[]}
        products={products}
        currency="TTD"
        contactId={contactId}
        onContactChange={setContactId}
        dateValue={date}
        onDateChange={setDate}
        items={items}
        onAddItem={addItem}
        onRemoveItem={removeItem}
        onUpdateItem={updateItem}
        onSelectProduct={selectProduct}
        taxRate={taxRate}
        onTaxRateChange={setTaxRate}
        discountType={discountType}
        onDiscountTypeChange={setDiscountType}
        discountValue={discountValue}
        onDiscountValueChange={setDiscountValue}
        notes={notes}
        onNotesChange={setNotes}
        businessId={BIZ}
      />
      <pre data-testid="form-state">{JSON.stringify({ items, discountType, discountValue })}</pre>
    </>
  );
}

const formState = () => JSON.parse(screen.getByTestId("form-state").textContent ?? "{}") as {
  items: InvoiceLineItem[];
  discountType: string;
  discountValue: string;
};

const pasteBox = () => screen.queryByRole("textbox", { name: /paste the customer's message/i });

async function pasteAndDraft(text = MESSAGE) {
  const box = await screen.findByRole("textbox", { name: /paste the customer's message/i });
  fireEvent.change(box, { target: { value: text } });
  // The draft answers asynchronously: its updates land inside act.
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /draft from message/i }));
  });
}

beforeEach(() => {
  keySwitch.state = { enabled: true, known: true };
  business.features = { ai_tools: true };
  business.hours = undefined;
  business.fail = false;
  business.reads = 0;
  client.quoteFromConversation.mockReset();
  client.commerceAiInvoiceReminder.mockReset();
  client.createInvoice.mockReset();
  resetKeyDraftingForTests();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("New quote: Paste the customer's message", () => {
  it("drafts the lines from the real catalog into the form below, and saves nothing", async () => {
    client.quoteFromConversation.mockResolvedValue(parsedSpongeCakes(0));
    const onSubmit = vi.fn();
    render(<NewQuoteHarness onSubmit={onSubmit} />);
    await pasteAndDraft();

    await waitFor(() => expect(formState().items.some((i) => i.productId === "p_sponge")).toBe(true));
    expect(client.quoteFromConversation).toHaveBeenCalledWith(BIZ, MESSAGE);
    const line = formState().items.find((i) => i.productId === "p_sponge")!;
    // The catalog's name and price, not the model's: the server priced the line 0 and the catalog says 45.
    expect(line).toMatchObject({ description: "Sponge cake", quantity: "3", unitPrice: "45" });
    // No blank line is left behind the drafted one.
    expect(formState().items).toHaveLength(1);
    expect(formState()).toMatchObject({ discountType: "PERCENT", discountValue: "10" });
    // 3 x 45 = 135, 10% off: 121.50, shown in the sheet's total.
    expect(await screen.findByText(/121\.50/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/check/i);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("adds a line for each extra drafted item, and a line the catalog does not have keeps the drafted text and price", async () => {
    client.quoteFromConversation.mockResolvedValue({
      data: {
        draftQuote: {
          items: [
            { productId: "p_sponge", description: "Sponge cakes", quantity: 3, unitPrice: 45 },
            { productId: "p_cupcake", description: "Cupcakes", quantity: 12, unitPrice: 8 },
            { productId: null, description: "Delivery to Arima", quantity: 1, unitPrice: 50 },
          ],
          suggestedDiscount: null,
        },
      },
      error: null,
    });
    render(<NewQuoteHarness />);
    await pasteAndDraft("3 sponge, a dozen cupcakes, delivered to Arima");
    await waitFor(() => expect(formState().items).toHaveLength(3));
    const items = formState().items;
    expect(items[0]).toMatchObject({ productId: "p_sponge", description: "Sponge cake", quantity: "3", unitPrice: "45" });
    expect(items[1]).toMatchObject({ productId: "p_cupcake", description: "Cupcake", quantity: "12", unitPrice: "8" });
    expect(items[2]).toMatchObject({ productId: "", description: "Delivery to Arima", quantity: "1", unitPrice: "50" });
    expect(formState().discountValue).toBe("");
  });

  it("says why when the route refuses, and the form is unchanged", async () => {
    client.quoteFromConversation.mockResolvedValue({ data: null, error: "Too many requests" });
    render(<NewQuoteHarness />);
    await pasteAndDraft();
    expect((await screen.findByRole("alert")).textContent).toMatch(/too many requests/i);
    expect(formState().items).toEqual([{ id: "line-1", productId: "", description: "", quantity: "1", unitPrice: "" }]);
  });

  it("says so when nothing could be drafted", async () => {
    client.quoteFromConversation.mockResolvedValue({ data: { draftQuote: { items: [], notes: "free text" } }, error: null });
    render(<NewQuoteHarness />);
    await pasteAndDraft("hello");
    expect((await screen.findByRole("status")).textContent).toMatch(/could not find anything to add/i);
    expect(formState().items).toHaveLength(1);
  });

  it("under KEY_DISABLED renders no box, reads nothing and calls nothing; the manual form is unchanged", async () => {
    keySwitch.state = { enabled: false, known: true };
    render(<NewQuoteHarness />);
    expect(await screen.findByPlaceholderText("Item description")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(pasteBox()).toBeNull();
    expect(screen.queryByText(/paste the customer's message/i)).toBeNull();
    expect(business.reads).toBe(0);
    expect(client.quoteFromConversation).not.toHaveBeenCalled();
  });

  it("while the KEY switch is not yet known renders no box (fail closed)", async () => {
    keySwitch.state = { enabled: false, known: false };
    render(<NewQuoteHarness />);
    await new Promise((r) => setTimeout(r, 20));
    expect(pasteBox()).toBeNull();
  });

  it("with AI off for the business (features.ai_tools false) renders no box", async () => {
    business.features = { ai_tools: false };
    render(<NewQuoteHarness />);
    await waitFor(() => expect(business.reads).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(pasteBox()).toBeNull();
  });

  it("when the business cannot be read renders no box (fail closed)", async () => {
    business.fail = true;
    render(<NewQuoteHarness />);
    await waitFor(() => expect(business.reads).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(pasteBox()).toBeNull();
  });
});

describe("New invoice (/app/commerce/invoices/new)", () => {
  it("drafts lines into the page's line items, and saves nothing", async () => {
    client.quoteFromConversation.mockResolvedValue(parsedSpongeCakes());
    render(<NewInvoicePage />);
    await pasteAndDraft();
    await waitFor(() => expect((screen.getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value).toBe("Sponge cake"));
    expect(screen.getAllByPlaceholderText("Item description")).toHaveLength(1);
    expect(client.quoteFromConversation).toHaveBeenCalledWith(BIZ, MESSAGE);
    expect(client.createInvoice).not.toHaveBeenCalled();
  });

  it("under KEY_DISABLED keeps the Release 0 form exactly as it is, with no box", async () => {
    keySwitch.state = { enabled: false, known: true };
    render(<NewInvoicePage />);
    expect(await screen.findByRole("heading", { name: "New Invoice" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Select a client..." })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /add item/i })).toHaveLength(1);
    expect(screen.getAllByPlaceholderText("Item description")).toHaveLength(1);
    expect(screen.getAllByRole("spinbutton")).toHaveLength(4); // the line's quantity and price, the tax rate, the discount
    expect(screen.getAllByRole("button", { name: /save draft/i })).toHaveLength(1);
    expect(pasteBox()).toBeNull();
    expect(business.reads).toBe(0);
  });

  it("with KEY on, the box adds no Release 0 look-alike: one Add item, one Save Draft, one Item description", async () => {
    render(<NewInvoicePage />);
    await screen.findByRole("textbox", { name: /paste the customer's message/i });
    expect(screen.getAllByRole("button", { name: /add item/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /save draft/i })).toHaveLength(1);
    expect(screen.getAllByPlaceholderText("Item description")).toHaveLength(1);
  });
});

describe("New booking", () => {
  const SERVICES = [
    { id: "s_cut", name: "Haircut", durationMins: 30, price: 80, sourceProductId: null },
    { id: "s_braid", name: "Box braids", durationMins: 180, price: 400, sourceProductId: "p_braids" },
  ];
  const STAFF = [{ id: "st_1", name: "Dee" }];

  function renderBooking() {
    return render(
      <BookingForm
        services={SERVICES as never}
        staff={STAFF as never}
        contacts={[]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        formError={null}
      />,
    );
  }

  it("picks the service from the parse and reads the date and time from the message here", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0)); // Wednesday 2 December 2026, local time
    client.quoteFromConversation.mockResolvedValue({
      data: { draftQuote: { items: [{ productId: "p_braids", description: "Box braids", quantity: 1, unitPrice: 400 }] } },
      error: null,
    });
    renderBooking();
    await pasteAndDraft("Hi, can I come in for box braids Saturday at 3pm?");
    await waitFor(() =>
      expect(within(screen.getByRole("radiogroup", { name: "Select service" })).getByRole("radio", { name: /box braids/i }).getAttribute("aria-checked")).toBe("true"),
    );
    expect(client.quoteFromConversation).toHaveBeenCalledWith(BIZ, "Hi, can I come in for box braids Saturday at 3pm?");
    expect(screen.getByRole("radio", { name: "Saturday, December 5" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "3:00 PM" }).getAttribute("aria-checked")).toBe("true");
  });

  it("says so when it cannot read a date or time, and leaves them for the owner", async () => {
    client.quoteFromConversation.mockResolvedValue({
      data: { draftQuote: { items: [{ productId: null, description: "Haircut", quantity: 1, unitPrice: 80 }] } },
      error: null,
    });
    renderBooking();
    await pasteAndDraft("Can I get a haircut sometime?");
    await waitFor(() =>
      expect(within(screen.getByRole("radiogroup", { name: "Select service" })).getByRole("radio", { name: /haircut/i }).getAttribute("aria-checked")).toBe("true"),
    );
    expect(screen.getByRole("status").textContent).toMatch(/could not read a date/i);
    expect(screen.getByRole("radiogroup", { name: "Select time" }).querySelector('[aria-checked="true"]')).toBeNull();
  });

  it("says so when no service matches", async () => {
    client.quoteFromConversation.mockResolvedValue({
      data: { draftQuote: { items: [{ productId: null, description: "Manicure", quantity: 1, unitPrice: 60 }] } },
      error: null,
    });
    renderBooking();
    await pasteAndDraft("manicure tomorrow at 10am");
    expect((await screen.findByRole("status")).textContent).toMatch(/could not match a service/i);
  });

  it("under KEY_DISABLED renders no box", async () => {
    keySwitch.state = { enabled: false, known: true };
    renderBooking();
    await new Promise((r) => setTimeout(r, 20));
    expect(pasteBox()).toBeNull();
    expect(screen.getByRole("radiogroup", { name: "Select service" })).toBeTruthy();
  });
});

describe("Today: Draft reminder on an overdue row", () => {
  const NOW = "2026-12-04T14:00:00.000Z";
  const PLAIN = "Hi Gina Links, friendly reminder that invoice INV-0009 (TTD 200.00) is overdue. Thank you — Kay's Cakes.";
  function today() {
    return {
      businessId: BIZ,
      generatedAt: NOW,
      timezone: "America/Port_of_Spain",
      needsYou: { items: [], totalCount: 0, hasMore: false },
      today: {
        bookings: [],
        invoices: [{ id: "inv_9", invoiceNumber: "INV-0009", status: "OVERDUE", isOverdue: true, dueDate: "2026-11-20T00:00:00.000Z", remaining: 200, currency: "TTD", customerName: "Gina Links", contactId: "c_9" }],
        acceptedQuotes: [],
        tasks: [],
        orders: [],
        reminders: [{ kind: "invoice", id: "inv_9", contactId: "c_9", customerName: "Gina Links", whatsappUrl: null, messageText: PLAIN, dueAt: NOW, reference: "INV-0009", amountDue: 200, currency: "TTD" }],
        counts: { bookings: 0, invoices: 1, acceptedQuotes: 0, tasks: 0, orders: 0, reminders: 1, total: 2 },
      },
      pulseStatus: "RESTRICTED",
      pulse: null,
      getSetUp: { complete: true, steps: [] },
    } as never;
  }

  const renderToday = (keyDisabled: boolean) =>
    render(<TodayBlocks businessId={BIZ} data={today()} loading={false} error={null} keyDisabled={keyDisabled} onRefresh={vi.fn()} />);

  it("with KEY off fills the plain ready-to-send text and calls no model", async () => {
    keySwitch.state = { enabled: false, known: true };
    renderToday(true);
    const buttons = screen.getAllByRole("button", { name: /draft reminder/i });
    expect(buttons.length).toBeGreaterThan(0);
    fireEvent.click(buttons[0]);
    const text = (await screen.findByRole("textbox", { name: /reminder/i })) as HTMLTextAreaElement;
    expect(text.value).toBe(PLAIN);
    expect(client.commerceAiInvoiceReminder).not.toHaveBeenCalled();
    expect(business.reads).toBe(0);
  });

  it("with KEY on asks POST invoices/:id/ai-reminder and shows its draft", async () => {
    client.commerceAiInvoiceReminder.mockResolvedValue({
      data: { subject: "Reminder", message: "Hi Gina, a gentle nudge about INV-0009.", tone: "friendly", alternativeMessages: [] },
      error: null,
    });
    renderToday(false);
    await waitFor(() => expect(business.reads).toBe(1));
    fireEvent.click(screen.getAllByRole("button", { name: /draft reminder/i })[0]);
    await waitFor(() => expect(client.commerceAiInvoiceReminder).toHaveBeenCalledWith("inv_9", BIZ));
    const text = (await screen.findByRole("textbox", { name: /reminder/i })) as HTMLTextAreaElement;
    await waitFor(() => expect(text.value).toBe("Hi Gina, a gentle nudge about INV-0009."));
  });

  it("with KEY on, a refused draft falls back to the plain text and says why", async () => {
    client.commerceAiInvoiceReminder.mockResolvedValue({ data: null, error: "Upgrade to access this feature" });
    renderToday(false);
    await waitFor(() => expect(business.reads).toBe(1));
    fireEvent.click(screen.getAllByRole("button", { name: /draft reminder/i })[0]);
    const text = (await screen.findByRole("textbox", { name: /reminder/i })) as HTMLTextAreaElement;
    await waitFor(() => expect(text.value).toBe(PLAIN));
    expect(screen.getByRole("alert").textContent).toMatch(/upgrade to access this feature/i);
  });

  it("with AI off for the business uses the plain text and calls no model", async () => {
    business.features = { ai_tools: false };
    renderToday(false);
    await waitFor(() => expect(business.reads).toBe(1));
    fireEvent.click(screen.getAllByRole("button", { name: /draft reminder/i })[0]);
    const text = (await screen.findByRole("textbox", { name: /reminder/i })) as HTMLTextAreaElement;
    expect(text.value).toBe(PLAIN);
    expect(client.commerceAiInvoiceReminder).not.toHaveBeenCalled();
  });
});

describe("normalizeQuoteDraft", () => {
  const products = PRODUCTS as unknown as Product[];

  it("drops a product id the catalog does not have, keeping the line as typed text", () => {
    const d = normalizeQuoteDraft({ draftQuote: { items: [{ productId: "p_other_tenant", description: "Wedding cake", quantity: 1, unitPrice: 900 }] } }, products);
    expect(d.lines).toEqual([{ productId: null, description: "Wedding cake", quantity: 1, unitPrice: 900 }]);
  });

  it("reads nothing from an answer that is not a draft", () => {
    expect(normalizeQuoteDraft(null, products).lines).toEqual([]);
    expect(normalizeQuoteDraft("text", products).lines).toEqual([]);
    expect(normalizeQuoteDraft({ draftQuote: { items: "x" } }, products).lines).toEqual([]);
  });

  it("keeps a quantity the model gave only when it is a positive number, and never a negative price", () => {
    const d = normalizeQuoteDraft({ draftQuote: { items: [{ productId: null, description: "Tray", quantity: -2, unitPrice: -5 }, { description: "", quantity: 1, unitPrice: 1 }] } }, products);
    expect(d.lines).toEqual([{ productId: null, description: "Tray", quantity: 1, unitPrice: 0 }]);
  });

  it("takes a discount only as PERCENT 0-100 or a FIXED positive amount", () => {
    expect(normalizeQuoteDraft({ draftQuote: { items: [], suggestedDiscount: { type: "PERCENT", value: 10 } } }, products).discount).toEqual({ type: "PERCENT", value: 10 });
    expect(normalizeQuoteDraft({ draftQuote: { items: [], suggestedDiscount: { type: "PERCENT", value: 150 } } }, products).discount).toBeNull();
    expect(normalizeQuoteDraft({ draftQuote: { items: [], suggestedDiscount: { type: "FIXED", value: 0 } } }, products).discount).toBeNull();
    expect(normalizeQuoteDraft({ draftQuote: { items: [], suggestedDiscount: { type: null, value: 0 } } }, products).discount).toBeNull();
  });
});

describe("readBookingWhen", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  it.each([
    ["Saturday at 3pm", { date: "2026-12-05", time: "15:00" }],
    ["tomorrow 10:30am", { date: "2026-12-03", time: "10:30" }],
    ["today at 14:00", { date: "2026-12-02", time: "14:00" }],
    ["next wednesday 9am", { date: "2026-12-09", time: "09:00" }],
    // 12/10 could be 12 October or 10 December: read as DD/MM since owner ruling D-404 (OQ-KPB-01).
    ["on 12/10 at 4 pm", { date: "2027-10-12", time: "16:00" }],
    ["on 20/12", { date: "2026-12-20", time: null }],
    ["15 Dec, noon", { date: "2026-12-15", time: "12:00" }],
    ["sometime soon", { date: null, time: null }],
  ])("%s", (text, expected) => {
    expect(readBookingWhen(text, wed)).toEqual(expected);
  });
});

/* ------------------------------------------------------------------ */
/* Review round 1 (security and tenancy; correctness and regression)  */
/* ------------------------------------------------------------------ */

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe("review round 1: an answer that arrives late", () => {
  it("SEC-R1-1: a business switch while a draft is out leaves the box usable, and fills nothing", async () => {
    const answer = deferred<unknown>();
    client.quoteFromConversation.mockReturnValue(answer.promise);
    const onDraft = vi.fn(() => "filled");
    const { rerender } = render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={onDraft} />);
    await pasteAndDraft();
    rerender(<PasteMessageBox businessId={BIZ2} products={[]} onDraft={onDraft} />);
    await act(async () => {
      answer.resolve(parsedSpongeCakes());
    });
    // The switch cleared the box (FU-KEY-PASTE-BOX-MINORS); a message pasted for the new business can be drafted.
    fireEvent.change(await screen.findByRole("textbox", { name: /paste the customer's message/i }), { target: { value: MESSAGE } });
    const button = await screen.findByRole("button", { name: /draft from message/i });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("COR-R1-3: a line the owner typed while KEY was drafting is kept; the draft goes on new lines", async () => {
    const answer = deferred<unknown>();
    client.quoteFromConversation.mockReturnValue(answer.promise);
    render(<NewQuoteHarness />);
    await pasteAndDraft();
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Owner's own line" } });
    await act(async () => {
      answer.resolve(parsedSpongeCakes());
    });
    await waitFor(() => expect(formState().items.some((i) => i.productId === "p_sponge")).toBe(true));
    expect(formState().items.map((i) => i.description)).toEqual(["Owner's own line", "Sponge cake"]);
  });

  it("COR-R1-3: a client the owner picked while KEY was drafting is not replaced by the matched one", async () => {
    const answer = deferred<unknown>();
    client.quoteFromConversation.mockReturnValue(answer.promise);
    render(<NewInvoicePage />);
    await pasteAndDraft();
    const client2 = screen.getByRole("option", { name: "Select a client..." }).closest("select") as HTMLSelectElement;
    fireEvent.change(client2, { target: { value: "c_2" } });
    const parsed = parsedSpongeCakes() as { data: Record<string, unknown> };
    parsed.data.matchedContact = { id: "c_1", name: "Ana Baker" };
    await act(async () => {
      answer.resolve(parsed);
    });
    await waitFor(() => expect((screen.getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value).toBe("Sponge cake"));
    expect(client2.value).toBe("c_2");
  });
});

describe("review round 1: New booking reads the date and time even without a draft (COR-R1-2)", () => {
  const SERVICES = [
    { id: "s_cut", name: "Haircut", durationMins: 30, price: 80, sourceProductId: null },
    { id: "s_colour", name: "Hair colour", durationMins: 90, price: 300, sourceProductId: null },
  ];
  const renderBooking = () =>
    render(<BookingForm services={SERVICES as never} staff={[{ id: "st_1", name: "Dee" }] as never} contacts={[]} onSubmit={vi.fn()} onCancel={vi.fn()} formError={null} />);

  it("when the route refuses, the date and time are still read here, and the refusal is said", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
    client.quoteFromConversation.mockResolvedValue({ data: null, error: "Too many requests" });
    renderBooking();
    await pasteAndDraft("Can I come Saturday at 3pm?");
    expect((await screen.findByRole("alert")).textContent).toMatch(/too many requests/i);
    expect(screen.getByRole("radio", { name: "Saturday, December 5" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: "3:00 PM" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("status").textContent).toMatch(/could not match a service/i);
  });

  it("when the parse finds no line, the date and time are still read here", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
    client.quoteFromConversation.mockResolvedValue({ data: { draftQuote: { items: [] } }, error: null });
    renderBooking();
    await pasteAndDraft("Can I come tomorrow at 10am?");
    await waitFor(() => expect(screen.getByRole("radio", { name: "10:00 AM" }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("radio", { name: "Thursday, December 3" }).getAttribute("aria-checked")).toBe("true");
  });

  it("COR-R1-4: a short word that fits more than one service picks none", async () => {
    client.quoteFromConversation.mockResolvedValue({ data: { draftQuote: { items: [{ productId: null, description: "hair", quantity: 1, unitPrice: 0 }] } }, error: null });
    renderBooking();
    await pasteAndDraft("something for my hair");
    expect((await screen.findByRole("status")).textContent).toMatch(/could not match a service/i);
    expect(within(screen.getByRole("radiogroup", { name: "Select service" })).queryByRole("radio", { checked: true })).toBeNull();
  });
});

describe("review round 1: readBookingWhen does not read ordinary words as dates (COR-R1-1)", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  it.each([
    ["Hi, may 2 of us come Friday at 3pm?", { date: "2026-12-04", time: "15:00" }],
    ["march 3 people saturday", { date: "2026-12-05", time: null }],
    ["Saturday 24/7 open", { date: "2026-12-05", time: null }],
    ["Can I get 1/2 dozen cupcakes Saturday at 10am", { date: "2026-12-05", time: "10:00" }],
    ["the sun is out, saturday 9am", { date: "2026-12-05", time: "09:00" }],
    ["I sat down, can I come friday", { date: "2026-12-04", time: null }],
    ["not tomorrow, saturday", { date: "2026-12-05", time: null }],
    ["Saturday at 3.30pm", { date: "2026-12-05", time: "15:30" }],
    ["May 5th at 2pm", { date: "2027-05-05", time: "14:00" }],
    ["see you dec 20", { date: "2026-12-20", time: null }],
  ])("%s", (text, expected) => {
    expect(readBookingWhen(text, wed)).toEqual(expected);
  });
});

describe("review round 1: absurd drafted numbers are not passed on (SEC-R1-3)", () => {
  it("a quantity or price beyond any real line falls back to 1 and 0", () => {
    const d = normalizeQuoteDraft({ draftQuote: { items: [{ productId: null, description: "Cake", quantity: 1e12, unitPrice: 1e12 }] } }, []);
    expect(d.lines).toEqual([{ productId: null, description: "Cake", quantity: 1, unitPrice: 0 }]);
  });
});

describe("review round 1: the manual New invoice still totals by hand under KEY_DISABLED (journey D)", () => {
  it("2 x 100 + 1 x 50 is 250.00 with no box on the page", async () => {
    keySwitch.state = { enabled: false, known: true };
    render(<NewInvoicePage />);
    await screen.findByRole("heading", { name: "New Invoice" });
    const lineNumbers = () => screen.getAllByRole("spinbutton").slice(0, -2); // the last two: tax rate, discount
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Consult" } });
    fireEvent.change(lineNumbers()[0], { target: { value: "2" } });
    fireEvent.change(lineNumbers()[1], { target: { value: "100" } });
    fireEvent.click(screen.getByRole("button", { name: /add item/i }));
    fireEvent.change(screen.getAllByPlaceholderText("Item description")[1], { target: { value: "Travel" } });
    fireEvent.change(lineNumbers()[2], { target: { value: "1" } });
    fireEvent.change(lineNumbers()[3], { target: { value: "50" } });
    await waitFor(() => expect(screen.getAllByText(/250\.00/).length).toBeGreaterThan(0));
    expect(pasteBox()).toBeNull();
  });
});

/* ------------------------------------------------------------------ */
/* FU-KEY-PASTE-BOX-MINORS (owner ruling D-404 (6); round-2 nits)     */
/* ------------------------------------------------------------------ */

describe("OQ-KPB-01 (D-404): an ambiguous numeric date reads as DD/MM", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  it.each([
    ["can I come 03/04?", "2027-04-03"], // 3 April, not 4 March
    ["on 05/12 please", "2026-12-05"], // 5 December
    ["on 11/12", "2026-12-11"],
    ["on 1/12", "2027-12-01"], // 1 December has passed this year: next year's
    // Unambiguous forms are unchanged: the number over 12 is the day.
    ["on 13/04", "2027-04-13"],
    ["on 04/13", "2027-04-13"],
  ])("%s", (text, date) => {
    expect(readBookingWhen(text, wed).date).toBe(date);
  });

  it("still refuses an impossible date", () => {
    expect(readBookingWhen("on 31/04", wed).date).toBeNull(); // April has 30 days
    expect(readBookingWhen("on 30/02", wed).date).toBeNull();
    expect(readBookingWhen("on 00/04", wed).date).toBeNull();
  });
});

describe("minors: fraction-like numbers and typed years", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  it.each([
    // A small fraction is an amount, not a date, now that 1/2 could read as 1 February.
    ["1/2 a tray of pastelles", null],
    ["can I get 3/4 of the cake", null],
    ["about 1/3 chocolate and 2/3 vanilla", null],
    ["2/3 cake saturday", "2026-12-05"],
    // ...unless it is written as a date: after "on", with a leading zero, or with a year.
    ["on 3/4", "2027-04-03"],
    ["03/04", "2027-04-03"],
    // A typed year is the year read, not dropped.
    ["on 03/04/2027", "2027-04-03"],
    ["on 03/04/27", "2027-04-03"],
    ["on 25/12/2026", "2026-12-25"],
    ["on 3/4/2028", "2028-04-03"],
    // A typed date that has passed, a year of three digits, or a day the year does not have is not read.
    ["on 03/04/2026", null],
    ["on 03/04/202", null],
    ["on 29/02/2027", null],
    ["on 29/02/2028", "2028-02-29"],
    // More than three numbers is not a date.
    ["code 1/2/3/4", null],
  ])("%s", (text, date) => {
    expect(readBookingWhen(text, wed).date).toBe(date);
  });
});

describe("minors: a refused date is skipped also when a word stands between the refusal and the date", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  it.each([
    ["not tomorrow, saturday", "2026-12-05"],
    ["can't do tomorrow, saturday works", "2026-12-05"],
    ["can’t do tomorrow, saturday works", "2026-12-05"],
    ["cannot make friday, saturday instead", "2026-12-05"],
    ["I'm not free tomorrow, friday?", "2026-12-04"],
    ["not this saturday, sunday", "2026-12-06"],
    ["won't make it on friday, saturday ok", "2026-12-05"],
    ["not on 03/04, 05/04 instead", "2027-04-05"],
    // A refusal of something else is not a refusal of the date.
    ["not sure yet, maybe saturday", "2026-12-05"],
    ["nothing fancy, saturday at 3pm", "2026-12-05"],
  ])("%s", (text, date) => {
    expect(readBookingWhen(text, wed).date).toBe(date);
  });
});

describe("FU-KPB-NEXT-DAY (D-409 / OQ-KPB-NEXT-DAY): 'next <day>' advances past a refused coming day", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  it.each([
    // D-409: bare "next friday" on a Wednesday is the coming Friday (2 days).
    ["next friday at 3pm", "2026-12-04"],
    // When "this friday" (or that exact coming date) was refused earlier in the message, "next friday" jumps +7 days.
    ["not this friday, next friday", "2026-12-11"],
    ["can't do this friday, next friday works", "2026-12-11"],
    ["cannot make friday, next friday instead", "2026-12-11"],
    ["not tomorrow, next thursday", "2026-12-10"],
    // Refusing a different day does not shift "next friday".
    ["not this saturday, next friday", "2026-12-04"],
  ])("%s", (text, date) => {
    expect(readBookingWhen(text, wed).date).toBe(date);
  });
});

describe("OQ-KPB-02 (D-404): a bare clock time reads as PM when that falls within business hours", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0); // Wednesday 2 December 2026
  const time = (text: string, hours?: unknown) => readBookingWhen(text, wed, hours).time;

  describe("a business with no hours set: the default window, 09:00 to 18:00", () => {
    it.each([
      ["saturday at 3", "15:00"], // a bare hour, PM inside the window
      ["saturday at 3:30", "15:30"],
      ["saturday 1:15", "13:15"],
      ["can I come at 3 o'clock", "15:00"],
      ["3 o'clock friday", "15:00"],
      ["@4 tomorrow", "16:00"],
      ["at 10 tomorrow", "10:00"], // already inside as AM: stays AM
      ["tomorrow 10:30", "10:30"],
      ["at 12", "12:00"],
      ["12:30 friday", "12:30"],
      // Explicit forms are respected.
      ["saturday at 3pm", "15:00"],
      ["saturday at 3am", "03:00"],
      ["saturday at 15:30", "15:30"],
      ["saturday at 03:30", "03:30"],
      ["at 0:30", "00:30"],
      // Neither AM nor PM inside the window: a bare hour is not read; h:mm keeps its 24h reading.
      ["at 7", null],
      ["at 7:30", "07:30"],
      // A number that is not after "at", "@", "around" or before "o'clock" is not a time.
      ["3 cakes saturday", null],
      ["for 3 people at 2", "14:00"],
      ["at 3 people", null],
      ["at 15", null],
    ])("%s", (text, expected) => {
      expect(time(text)).toBe(expected);
    });
  });

  it("reads the hours of the day asked for (sun..sat or sunday..saturday keys)", () => {
    const hours = { sat: { open: "14:00", close: "22:00" }, monday: { open: "07:00", close: "12:00" } };
    expect(time("saturday at 8", hours)).toBe("20:00");
    expect(time("saturday at 10", hours)).toBeNull(); // 10:00 and 22:00 are both outside 14:00 to 22:00
    expect(time("monday at 9", hours)).toBe("09:00");
    expect(time("monday at 3", hours)).toBeNull(); // 03:00 and 15:00 are both outside 07:00 to 12:00
  });

  it("with no day read, or a closed day, any day's hours are the window", () => {
    const hours = { sat: { closed: true }, mon: { open: "12:00", close: "20:00" } };
    expect(time("at 7", hours)).toBe("19:00");
    expect(time("saturday at 7", hours)).toBe("19:00");
  });

  it("a day that runs past midnight is read across it", () => {
    const hours = { fri: { open: "18:00", close: "02:00" } };
    expect(time("friday at 11", hours)).toBe("23:00");
    expect(time("friday at 1", hours)).toBe("01:00"); // 13:00 is outside 18:00 to 02:00, 01:00 is inside: as said
  });

  it("hours that are not a valid shape fall back to the default window", () => {
    expect(time("at 3", { sat: { open: "3pm", close: "late" } })).toBe("15:00");
    expect(time("at 3", "closed")).toBe("15:00");
  });

  it("New booking reads the business's own hours from the business read: 'Saturday at 7' is 7:00 PM", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
    business.hours = { sat: { open: "12:00", close: "21:00" } };
    client.quoteFromConversation.mockResolvedValue({ data: { draftQuote: { items: [] } }, error: null });
    render(
      <BookingForm
        services={[{ id: "s_cut", name: "Haircut", durationMins: 30, price: 80, sourceProductId: null }] as never}
        staff={[{ id: "st_1", name: "Dee" }] as never}
        contacts={[]}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
        formError={null}
      />,
    );
    await pasteAndDraft("Can I come Saturday at 7?");
    await waitFor(() => expect(screen.getByRole("radio", { name: "7:00 PM" }).getAttribute("aria-checked")).toBe("true"));
    expect(screen.getByRole("radio", { name: "Saturday, December 5" }).getAttribute("aria-checked")).toBe("true");
  });
});

describe("OQ-KPB-03 (D-404, no change): Draft reminder stays on overdue rows only", () => {
  const NOW = "2026-12-04T14:00:00.000Z";
  const reminder = (id: string, ref: string) => ({
    kind: "invoice", id, contactId: "c_9", customerName: "Gina Links", whatsappUrl: null, messageText: `Reminder for ${ref}`,
    dueAt: NOW, reference: ref, amountDue: 200, currency: "TTD",
  });
  const data = {
    businessId: BIZ,
    generatedAt: NOW,
    timezone: "America/Port_of_Spain",
    needsYou: { items: [], totalCount: 0, hasMore: false },
    today: {
      bookings: [],
      invoices: [
        { id: "inv_9", invoiceNumber: "INV-0009", status: "OVERDUE", isOverdue: true, dueDate: "2026-11-20T00:00:00.000Z", remaining: 200, currency: "TTD", customerName: "Gina Links", contactId: "c_9" },
        { id: "inv_10", invoiceNumber: "INV-0010", status: "SENT", isOverdue: false, dueDate: "2026-12-04T00:00:00.000Z", remaining: 90, currency: "TTD", customerName: "Gina Links", contactId: "c_9" },
      ],
      acceptedQuotes: [],
      tasks: [],
      orders: [],
      // Both invoices are Ready to send.
      reminders: [reminder("inv_9", "INV-0009"), reminder("inv_10", "INV-0010")],
      counts: { bookings: 0, invoices: 2, acceptedQuotes: 0, tasks: 0, orders: 0, reminders: 2, total: 4 },
    },
    pulseStatus: "RESTRICTED",
    pulse: null,
    getSetUp: { complete: true, steps: [] },
  } as never;

  it.each([
    ["KEY on", false],
    ["KEY off", true],
  ])("%s: one Draft reminder, on the overdue invoice's row; none on the due-today row or in Ready to send", async (_, keyDisabled) => {
    if (keyDisabled) keySwitch.state = { enabled: false, known: true };
    render(<TodayBlocks businessId={BIZ} data={data} loading={false} error={null} keyDisabled={keyDisabled} onRefresh={vi.fn()} />);
    if (!keyDisabled) await waitFor(() => expect(business.reads).toBe(1));
    const buttons = screen.getAllByRole("button", { name: /draft reminder/i });
    expect(buttons).toHaveLength(1);
    expect(buttons[0].closest("li")?.textContent).toMatch(/INV-0009/);
    expect(buttons[0].closest("li")?.textContent).not.toMatch(/INV-0010/);
    const readyList = screen.getByText("Ready to send").parentElement as HTMLElement;
    expect(within(readyList).queryByRole("button", { name: /draft reminder/i })).toBeNull();
  });
});

describe("minors: the AI-tools flag is read again on each new form, not kept for the tab", () => {
  it("AI switched off for the business after a form showed the box: the next form shows none", async () => {
    const { unmount } = render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    expect(await screen.findByRole("textbox", { name: /paste the customer's message/i })).toBeTruthy();
    unmount();
    business.features = { ai_tools: false };
    render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    await waitFor(() => expect(business.reads).toBe(2));
    await waitFor(() => expect(pasteBox()).toBeNull());
  });

  it("AI switched on after a form showed none: the next form shows the box", async () => {
    business.features = { ai_tools: false };
    const { unmount } = render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    await waitFor(() => expect(business.reads).toBe(1));
    unmount();
    business.features = { ai_tools: true };
    render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    expect(await screen.findByRole("textbox", { name: /paste the customer's message/i })).toBeTruthy();
  });

  it("rows mounted together share one read", async () => {
    render(
      <>
        <PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />
        <PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />
        <PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />
      </>,
    );
    await waitFor(() => expect(screen.getAllByRole("textbox", { name: /paste the customer's message/i })).toHaveLength(3));
    expect(business.reads).toBe(1);
  });
});

describe("minors: the box after a business switch", () => {
  it("the pasted text and what the box said go with the business they were for", async () => {
    client.quoteFromConversation.mockResolvedValue({ data: null, error: "Too many requests" });
    const { rerender } = render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    await pasteAndDraft("a message for the first business");
    expect((await screen.findByRole("alert")).textContent).toMatch(/too many requests/i);
    rerender(<PasteMessageBox businessId={BIZ2} products={[]} onDraft={vi.fn(() => "")} />);
    const box = (await screen.findByRole("textbox", { name: /paste the customer's message/i })) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe(""));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("minors: an answer from before a business switch", () => {
  it("does not stop the spinner of a draft asked for since", async () => {
    const first = deferred<unknown>();
    const second = deferred<unknown>();
    client.quoteFromConversation.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { rerender } = render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    await pasteAndDraft();
    rerender(<PasteMessageBox businessId={BIZ2} products={[]} onDraft={vi.fn(() => "")} />);
    await pasteAndDraft("a message for the second business");
    const button = screen.getByRole("button", { name: /draft from message/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    await act(async () => {
      first.resolve(parsedSpongeCakes());
    });
    expect(button.disabled).toBe(true);
    await act(async () => {
      second.resolve({ data: null, error: "Too many requests" });
    });
    await waitFor(() => expect(button.disabled).toBe(false));
  });
});

describe("minors: the box takes what the parse reads", () => {
  it("at most 5,000 characters: the server's parse reads no more (sanitizeAiInput(conversationText, 5000))", async () => {
    render(<PasteMessageBox businessId={BIZ} products={[]} onDraft={vi.fn(() => "")} />);
    const box = (await screen.findByRole("textbox", { name: /paste the customer's message/i })) as HTMLTextAreaElement;
    expect(box.maxLength).toBe(5000);
  });
});

describe("minors: a fixed discount larger than the lines' total is left out (the server refuses it)", () => {
  const withFixed = (value: number) => {
    const parsed = parsedSpongeCakes() as { data: { draftQuote: Record<string, unknown> } };
    parsed.data.draftQuote.suggestedDiscount = { type: "FIXED", value, reason: "asked" };
    return parsed;
  };

  it("New quote: 3 x 45 is 135, so 500 off is left out and the box says why", async () => {
    client.quoteFromConversation.mockResolvedValue(withFixed(500));
    render(<NewQuoteHarness />);
    await pasteAndDraft();
    await waitFor(() => expect(formState().items.some((i) => i.productId === "p_sponge")).toBe(true));
    expect(formState().discountValue).toBe("");
    expect(screen.getByRole("status").textContent).toMatch(/left out the 500 off/i);
    expect(screen.getByRole("status").textContent).not.toMatch(/and 500 off/i);
  });

  it("New quote: 35 off 135 is kept", async () => {
    client.quoteFromConversation.mockResolvedValue(withFixed(35));
    render(<NewQuoteHarness />);
    await pasteAndDraft();
    await waitFor(() => expect(formState()).toMatchObject({ discountType: "FIXED", discountValue: "35" }));
    expect(screen.getByRole("status").textContent).toMatch(/and 35 off/i);
  });

  it("New quote: the lines the owner already has count toward the total", async () => {
    client.quoteFromConversation.mockResolvedValue(withFixed(200));
    render(<NewQuoteHarness />);
    fireEvent.change(screen.getByPlaceholderText("Item description"), { target: { value: "Owner's own line" } });
    const numbers = () => screen.getAllByRole("spinbutton");
    fireEvent.change(numbers()[0], { target: { value: "1" } });
    fireEvent.change(numbers()[1], { target: { value: "100" } });
    await pasteAndDraft();
    // 100 + 135 = 235: 200 off fits.
    await waitFor(() => expect(formState()).toMatchObject({ discountType: "FIXED", discountValue: "200" }));
  });

  it("New invoice: 500 off 135 is left out and the box says why", async () => {
    client.quoteFromConversation.mockResolvedValue(withFixed(500));
    render(<NewInvoicePage />);
    await pasteAndDraft();
    await waitFor(() => expect((screen.getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value).toBe("Sponge cake"));
    const discount = screen.getAllByRole("spinbutton").at(-1) as HTMLInputElement;
    expect(discount.value).not.toBe("500");
    expect(screen.getByRole("status").textContent).toMatch(/left out the 500 off/i);
  });
});

/* ------------------------------------------------------------------ */
/* FU-KEY-PASTE-BOX-MINORS review round 1 (correctness)               */
/* ------------------------------------------------------------------ */

describe("minors review COR-1: a number after at/about/around is a time only where it is said as one", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  it.each([
    ["it takes about 2 hours", null],
    ["around 10 minutes late", null],
    ["about 3 weeks ago i came, can i come saturday", null],
    ["we will be about 5 kids and 2 adults on saturday", null],
    ["at 3 years old", null],
    ["2 kids haircuts at 5 each", null],
    ["at 4 per head", null],
    ["at 2 locations", null],
    ["at 10 to 3", null],
    // Said as a time: still read.
    ["saturday at 3", "15:00"],
    ["at 3, saturday", "15:00"],
    ["at 3 on saturday", "15:00"],
    ["at 3 or 4", "15:00"],
    ["at 3 tomorrow please", "15:00"],
    ["at 4 saturday", "16:00"],
    ["around 3 o'clock", "15:00"],
    ["around 4?", "16:00"],
  ])("%s", (text, time) => {
    expect(readBookingWhen(text, wed).time).toBe(time);
  });
});

describe("minors review COR-2/COR-3: the first time said wins; 12 can be midnight", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  it("the time asked for comes before a time told about", () => {
    expect(readBookingWhen("can i come at 4? last time i came at 2:30 it was full", wed).time).toBe("16:00");
    expect(readBookingWhen("10:30 please, not 2pm", wed).time).toBe("10:30");
  });
  it("12 is midnight when noon is outside the hours and midnight inside", () => {
    expect(readBookingWhen("friday at 12", wed, { fri: { open: "18:00", close: "02:00" } }).time).toBe("00:00");
    expect(readBookingWhen("friday 12:30", wed, { fri: { open: "18:00", close: "02:00" } }).time).toBe("00:30");
  });
});

describe("minors review COR-7: more refusals before a date", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  it.each([
    ["I'm not coming monday, tuesday?", "2026-12-08"],
    ["don't do saturday, friday ok", "2026-12-04"],
    ["saturday doesn't work, friday", "2026-12-05"], // a refusal after the date is not read: unchanged
    ["monday isn't working, not going friday either, saturday", "2026-12-07"],
  ])("%s", (text, date) => {
    expect(readBookingWhen(text, wed).date).toBe(date);
  });
});

describe("minors review COR-5: the lines' total is worked out in cents, as the form and the server do", () => {
  it("3 x 0.70 is 2.10, so 2.10 off fits", async () => {
    const { subtotalWithDraft, discountThatFits } = await import("@/components/key/paste-message-box");
    const total = subtotalWithDraft([], [{ productId: null, description: "Sticker", quantity: 3, unitPrice: 0.7 }], []);
    expect(total).toBe(2.1);
    expect(discountThatFits({ type: "FIXED", value: 2.1 }, total).discount).toEqual({ type: "FIXED", value: 2.1 });
    expect(subtotalWithDraft([{ quantity: "1.5", unitPrice: "3.33" }], [], [])).toBe(5);
  });
});

describe("minors review SEC-1: durations and prices are not times", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  it.each([
    "I'll be there in about 5 minutes",
    "about 2 hours long please",
    "around 3 weeks from now",
    "10 cupcakes at 5 each",
    "at 4 euros each",
  ])("%s", (text) => {
    expect(readBookingWhen(text, wed).time).toBeNull();
  });
});

describe("minors review SEC-2: a typed year far ahead is not a booking date", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  it.each([
    ["on 31/12/99", null], // 2099, more likely a typo or 1999
    ["on 03/04/2032", null],
    ["on 03/04/2031", "2031-04-03"], // up to 5 years ahead
  ])("%s", (text, date) => {
    expect(readBookingWhen(text, wed).date).toBe(date);
  });
});

/* ------------------------------------------------------------------ */
/* FU-KEY-PASTE-BOX-MINORS review round 2                              */
/* ------------------------------------------------------------------ */

describe("minors review round 2: the first time that reads is the one, and a refused or date-day number is not", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  it.each([
    // COR2-1: a number that does not read as a time does not hide a later time.
    ["i can't do at 8, 3pm?", "15:00"],
    ["at 8, no, 4pm", "16:00"],
    ["at 8 tomorrow? or 2:30", "14:30"],
    ["at 13, 3pm", "15:00"],
    ["2 haircuts at 50, saturday at 3", "15:00"],
    ["not at 8, at 3", "15:00"],
    // SEC2 nit: a refused time is skipped, as a refused date is.
    ["can't do 3pm, at 4 works", "16:00"],
    ["not 2:30, 4pm", "16:00"],
    // COR2-2: the day of a "D Month" date is not also an hour.
    ["can we do the party at 5 june?", null],
    ["deliver at 10 dec please", null],
    // COR2-3: "for" after the hour says it is a time.
    ["can you come at 3 for 2 people", "15:00"],
  ])("%s", (text, time) => {
    expect(readBookingWhen(text, wed).time).toBe(time);
  });

  it("the date of 'at 5 june' is still read", () => {
    expect(readBookingWhen("can we do the party at 5 june?", wed).date).toBe("2027-06-05");
  });
});

/* ------------------------------------------------------------------ */
/* FU-KEY-PASTE-BOX-MINORS lane review B-1                             */
/* ------------------------------------------------------------------ */

describe("lane review B-1 (D-404 OQ-KPB-02): when both halves are inside the hours, PM wins", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  const all = (open: string, close: string) =>
    Object.fromEntries(["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((d) => [d, { open, close }]));
  it.each([
    ["at 1", all("12:00", "02:00"), "13:00"],
    ["at 10", all("10:00", "23:00"), "22:00"],
    ["at 9", all("08:00", "21:30"), "21:00"],
    ["at 6", all("06:00", "20:00"), "18:00"],
    ["6:30", all("06:00", "20:00"), "18:30"],
    ["at 1:15", all("12:00", "02:00"), "13:15"],
    // 12: noon when inside, also when midnight is inside too.
    ["at 12", all("10:00", "02:00"), "12:00"],
    ["12:30", all("10:00", "02:00"), "12:30"],
    // Only the written half inside: as written.
    ["at 10", all("09:00", "18:00"), "10:00"],
    ["at 1", all("18:00", "02:00"), "01:00"],
    // Explicit forms are as written.
    ["at 10am", all("10:00", "23:00"), "10:00"],
    ["at 09:00", all("08:00", "21:30"), "09:00"],
  ])("%s", (text, hours, time) => {
    expect(readBookingWhen(text, wed, hours).time).toBe(time);
  });
});

describe("FU-KPB-BARE-ZERO-HOUR: bare leading-zero hours stay 24-hour and PM spans multiple open days", () => {
  const wed = new Date(2026, 11, 2, 10, 0, 0);
  const all = (open: string, close: string) =>
    Object.fromEntries(["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((d) => [d, { open, close }]));

  it("treats a bare leading-zero hour ('at 09') as 24-hour as written, matching '09:00'", () => {
    expect(readBookingWhen("at 09", wed, all("08:00", "21:30")).time).toBe("09:00");
    expect(readBookingWhen("at 03", wed, all("08:00", "21:30")).time).toBeNull();
    expect(readBookingWhen("at 08", wed, all("08:00", "21:30")).time).toBe("08:00");
  });

  it("pins PM across several open days when no day was read in the message", () => {
    const variedHours = {
      mon: { open: "08:00", close: "17:00" },
      wed: { open: "08:00", close: "17:00" },
      fri: { open: "12:00", close: "20:00" },
    };
    // No weekday named: spans include mon/wed (08-17) and fri (12-20); 18:00 is inside fri so PM wins.
    expect(readBookingWhen("can I come at 6", wed, variedHours).time).toBe("18:00");
    // 19:00 is inside fri so "at 7" reads 19:00 even though mon/wed close at 17:00.
    expect(readBookingWhen("around 7 please", wed, variedHours).time).toBe("19:00");
  });
});

describe("FU-KPB-DISCOUNT-COUNT: fixed-discount subtotal counts only lines that save (description + price)", () => {
  it("ignores form lines missing a description or price when checking whether a fixed discount fits", async () => {
    const { subtotalWithDraft, discountThatFits } = await import("@/components/key/paste-message-box");
    const total = subtotalWithDraft(
      [
        { description: "", quantity: "1", unitPrice: "500" },
        { description: "   ", quantity: "2", unitPrice: "250" },
        { description: "Consultation", quantity: "1", unitPrice: "100" },
        { description: "Missing price", quantity: "1", unitPrice: "" },
      ],
      [],
      [],
    );
    expect(total).toBe(100);
    expect(discountThatFits({ type: "FIXED", value: 200 }, total)).toEqual({
      discount: null,
      leftOut: { type: "FIXED", value: 200 },
    });
    expect(discountThatFits({ type: "FIXED", value: 100 }, total).discount).toEqual({
      type: "FIXED",
      value: 100,
    });
  });

  it("counts new-item lines that have newItemName and a price", async () => {
    const { subtotalWithDraft } = await import("@/components/key/paste-message-box");
    expect(
      subtotalWithDraft(
        [{ isNewItem: true, newItemName: "Custom part", description: "", quantity: "2", unitPrice: "75" }],
        [],
        [],
      ),
    ).toBe(150);
  });
});
