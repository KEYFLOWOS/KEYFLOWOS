/**
 * FU-QUOTE-EDIT-SAVE (docs/reconstruction/rnd/RND-QUOTE-EDIT-SAVE.md): editing a draft quote from Sales > Quotes.
 *
 * The owner reported "Cannot edit a draft quote". On the real stack the row menu's Edit saved, but:
 *   A  the draft's detail (what a click on the row opens) offered no Edit;
 *   B  any refused save closed the editor, dropped what was typed and said only "Failed to update quote";
 *      a draft whose customer was in the trash was refused for ever because the form re-sent its contactId (B2);
 *   C  Update did nothing, silently, when no line had a price above 0;
 *   D  a 0.00 line ("Free delivery") was silently deleted by any edit;
 *   E  cleared notes and a cleared expiry were left out of the request, so they came back.
 *
 * THE RULE:
 *   - the detail of a DRAFT offers "Edit quote", which opens the same editor the row menu opens;
 *   - a refused save (any answer that is not the saved quote) keeps the editor open with what was typed and says
 *     the reason in the sheet, in plain words; a revenue scope refusal is "you don't have permission to change quotes";
 *   - a line is sent when it has a description, a price of 0 or more and a quantity above 0; a line with no
 *     description is dropped; when none is left nothing is sent and the sheet says why;
 *   - an edit sends notes as typed ("" clears) and the expiry as the date or null;
 *   - an edit sends contactId only when the member changed the customer;
 *   - a line's stored productId is sent back unchanged (an edit replaces the quote's lines, so leaving it out would
 *     unlink the line from its catalog item; the server accepts a product the quote already holds, RND section 3.1);
 *   - Extend on an expired draft sends the new expiry only.
 *
 * The panel, the real BillingFormModal and the real BillingDetailModal are mounted; fetch is stubbed at the network
 * edge. The client picker is reduced to its value and one choice (the real one reads the CRM).
 *
 *   QES-01  RED-BEFORE  the detail of a DRAFT offers Edit quote and it opens the editor with the quote's values
 *   QES-02  control     the detail of a SENT or an ACCEPTED quote offers no Edit quote
 *   QES-03  RED-BEFORE  404 / 409 / 400 / 403 / 500: the editor stays open with the typed notes and says the reason
 *   QES-04  RED-BEFORE  a refused save can be retried from the same sheet and then saves
 *   QES-05  RED-BEFORE  a 0.00 line is sent back with the others (D)
 *   QES-06  RED-BEFORE  a draft whose only line is 0.00 sends a PATCH (C)
 *   QES-07  RED-BEFORE  cleared notes are sent as "" and a cleared expiry as null (E)
 *   QES-08  RED-BEFORE  an unchanged customer is not sent; a changed one is (B2)
 *   QES-09  pin         a line's stored productId is sent back unchanged, a plain line sends none (B1)
 *   QES-10  RED-BEFORE  a line with no description is dropped; with none left nothing is sent and the sheet says why
 *   QES-11  RED-BEFORE  Extend sends the expiry only: no contactId, no lines
 *
 * Hardening round (correctness review NB-1, NB-2, NB-4, NB-5, NB-6):
 *   - one save at a time: Update / Create is disabled while a save is in flight and a second press sends nothing;
 *     a sheet closed during a save gets no banner later, and the answer never closes or resets another sheet;
 *   - a refusal is said once, in the sheet (role=alert), with no toast beside it;
 *   - a line whose stored product is no longer in the catalog shows its stored name with "(no longer in the
 *     catalog)", stays linked on save, can be replaced, and "Select product..." clears a line's product;
 *   - a product refusal names the line; an item added to the catalog by a save that was then refused is not added
 *     again by the retry; closing the editor returns focus to the quote's row when its opener is gone.
 *
 *   QES-12  RED-BEFORE  two rapid Updates send one PATCH; Update is disabled while it is in flight; one success message
 *   QES-13  RED-BEFORE  two rapid Creates send one POST
 *   QES-14  RED-BEFORE  Cancel during a save that is then refused: no banner on the next New Quote sheet (a toast says it)
 *   QES-15  RED-BEFORE  Cancel during a save that then succeeds: the list is updated and the sheet opened meanwhile stays
 *   QES-16  pin         a refused save, Cancel, then New Quote, and Duplicate: no banner on the fresh sheet
 *   QES-17  pin         a described line with a blank or negative price blocks the edit and the create, naming the line
 *   QES-18  pin         a refused create keeps the New Quote sheet and says the reason
 *   QES-19  RED-BEFORE  a refusal is said in the sheet only: no toast repeats it
 *   QES-20  RED-BEFORE  a held product no longer in the catalog shows its stored name and the marker, and stays linked
 *   QES-21  RED-BEFORE  that line's item can be replaced, and "Select product..." clears it (edit and create)
 *   QES-22  RED-BEFORE  "Product not found" names the line whose item was picked
 *   QES-23  RED-BEFORE  "+ New Item, add to catalog" then a refused save: the retry does not add the item again
 *   QES-24  RED-BEFORE  the editor opened from the detail returns focus to the quote's row when it closes
 *
 * Final round:
 *   QES-25  RED-BEFORE  a New Quote sheet refilled (a prefill, a New Quote trigger) while its create is in flight is
 *                       a new open: the late answer neither closes it nor puts its reason on it
 *   QES-26  RED-BEFORE  a refusal that arrives after Cancel does not say "Your changes are still here"
 *   QES-22  (changed)   the product refusal names the line by its description, with no line number
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useEffect, useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";

const toastMock = vi.hoisted(() => {
  const fn = vi.fn() as unknown as ((...args: unknown[]) => unknown) & Record<string, ReturnType<typeof vi.fn>>;
  fn.success = vi.fn();
  fn.error = vi.fn();
  fn.info = vi.fn();
  fn.warning = vi.fn();
  return fn;
});
vi.mock("sonner", () => ({ toast: toastMock }));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: vi.fn() }) }));
vi.mock("@/lib/navigation-context", () => ({ useNavigationContext: () => ({ getOriginContext: () => null }) }));
vi.mock("@/lib/use-return-navigation", () => ({ useReturnNavigation: () => ({ getReturnLabel: () => "Back", navigateBack: vi.fn() }) }));
vi.mock("@/hooks/use-module-events", () => ({ useModuleEmit: () => vi.fn(), useModuleEvent: () => undefined }));
vi.mock("@/hooks/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: () => {} }));
vi.mock("@/hooks/use-plan", () => ({ usePlan: () => ({ checkLimit: () => ({ allowed: true }) }) }));
// The resume task of a sheet is named by its session id, so a test can tell whose task a save marked completed.
const taskMock = vi.hoisted(() => ({ completed: vi.fn() }));
vi.mock("@/lib/resume-task-registry", () => ({ registerInterruptedTask: (task: { id: string }) => task.id, markTaskCompleted: taskMock.completed }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("../../hooks/use-business-preview", () => ({
  useBusinessPreview: () => ({
    businessData: { name: "Acme Bakery", primaryColor: "#F97316", secondaryColor: "#111111" },
    saveBranding: vi.fn(),
    savingBranding: false,
  }),
}));
vi.mock("../../components/invoice-drive-uploader", () => ({ InvoiceDriveUploader: () => null, buildTemplateData: () => ({}) }));
/** The client picker, reduced to the value it holds and one other customer to choose. */
vi.mock("@/components/contacts", () => ({
  ContactSelect: ({ value, onChange }: { value: string; onChange: (id: string) => void }) => (
    <div>
      <output aria-label="Client">{value}</output>
      <button type="button" onClick={() => onChange("ct_qes_other")}>Choose another client</button>
    </div>
  ),
}));

import QuotesPanel from "../quotes-panel";
import type { Quote, Invoice } from "@/lib/client";
import { settle } from "@/test/settle";

const BIZ = "biz_qes";
const NOTES = "50% deposit to confirm the date";
const SCOPE_REFUSAL = "Insufficient permissions: revenue requires write access (you have read)";

function quote(id: string, fields: Partial<Quote>): Quote {
  return {
    id,
    quoteNumber: `QT-${id}`,
    status: "DRAFT",
    subtotal: 1040,
    taxRate: 0,
    taxAmount: 0,
    discountType: "PERCENT",
    discountValue: 0,
    discountAmount: 0,
    total: 1040,
    currency: "TTD",
    issueDate: "2026-11-01T10:00:00.000Z",
    expiryDate: "2099-06-30T00:00:00.000Z",
    businessId: BIZ,
    contactId: "ct_qes",
    contact: { id: "ct_qes", firstName: "Ana", lastName: "Lee", email: "ana@example.test" } as Quote["contact"],
    items: [
      { id: `${id}_i1`, description: "Wedding cake, 3 tier", quantity: 1, unitPrice: 800, total: 800 },
      { id: `${id}_i2`, description: "Cupcakes", quantity: 24, unitPrice: 10, total: 240 },
    ] as Quote["items"],
    notes: NOTES,
    createdAt: "2026-11-01T10:00:00.000Z",
    ...fields,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: status < 400, status, statusText: status >= 400 ? "Error" : "OK", json: async () => JSON.parse(text) as unknown, text: async () => text } as unknown as Response;
}

type Call = { method: string; path: string; body: Record<string, unknown> | null; key: string | null };
type Answer = { status: number; body: unknown };

/** The API at the network edge. `answers` are served to the quote PATCHes in order; once spent, a PATCH saves. */
function installServer(quotes: Quote[], answers: Answer[] = []) {
  const calls: Call[] = [];
  const queue = [...answers];
  // hold(): the next quote writes wait, as a slow network does, until release().
  let gate: Promise<void> | null = null;
  let open: () => void = () => {};
  let created = 0;
  // holdProducts(): the catalog add of a "+ New Item, add to catalog" line waits until releaseProducts().
  let productGate: Promise<void> | null = null;
  let openProducts: () => void = () => {};
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ method, path: url.pathname, body, key: new Headers(init?.headers).get("Idempotency-Key") });
    const m = url.pathname.match(/^\/commerce\/businesses\/biz_qes\/quotes\/([^/]+)$/);
    const isCreate = method === "POST" && url.pathname === "/commerce/businesses/biz_qes/quotes";
    if ((m && method === "PATCH") || isCreate) {
      if (gate) await gate;
    }
    if (isCreate) {
      const next = queue.shift();
      if (next) return jsonResponse(next.status, next.body);
      return jsonResponse(201, quote(`q_new${++created}`, { notes: (body?.notes as string) ?? null, items: [] as Quote["items"] }));
    }
    if (method === "POST" && url.pathname === "/commerce/businesses/biz_qes/products") {
      if (productGate) await productGate;
      return jsonResponse(201, { id: `prod_qes_new${++created}`, name: body?.name, price: body?.price, isActive: true, businessId: BIZ });
    }
    if (m && method === "PATCH") {
      const next = queue.shift();
      if (next) return jsonResponse(next.status, next.body);
      const q = quotes.find((x) => x.id === m[1])!;
      return jsonResponse(200, {
        ...q,
        ...(body && "notes" in body ? { notes: body.notes } : {}),
        ...(body && "expiryDate" in body ? { expiryDate: body.expiryDate } : {}),
      });
    }
    if (method === "GET" && url.pathname.endsWith("/document-templates")) return jsonResponse(200, { templates: [], branding: {} });
    if (method === "GET" && /^\/crm\/businesses\/[^/]+\/contacts\/[^/]+$/.test(url.pathname)) return jsonResponse(200, { contact: null, events: [], notes: [], tasks: [] });
    return jsonResponse(200, {});
  }));
  return {
    calls,
    patches: () => calls.filter((c) => c.method === "PATCH" && /\/quotes\/[^/]+$/.test(c.path)),
    creates: () => calls.filter((c) => c.method === "POST" && c.path === "/commerce/businesses/biz_qes/quotes"),
    productCreates: () => calls.filter((c) => c.method === "POST" && c.path === "/commerce/businesses/biz_qes/products"),
    holdProducts: () => { productGate = new Promise<void>((resolve) => { openProducts = resolve; }); },
    releaseProducts: async () => { productGate = null; await act(async () => { openProducts(); await new Promise((r) => setTimeout(r, 30)); }); },
    hold: () => { gate = new Promise<void>((resolve) => { open = resolve; }); },
    release: async () => { gate = null; await act(async () => { open(); await new Promise((r) => setTimeout(r, 30)); }); },
  };
}

const holder: { quotes: Quote[] } = { quotes: [] };
type PanelExtra = { triggerNew?: number; prefillContactId?: string; prefillItems?: Array<{ id: string; productId: string; description: string; quantity: string; unitPrice: string }>; prefillToken?: number };
function Holder({ initial, products, extra }: { initial: Quote[]; products: unknown[]; extra?: PanelExtra }) {
  const [quotes, setQuotes] = useState<Quote[]>(initial);
  const [, setInvoices] = useState<Invoice[]>([]);
  useEffect(() => { holder.quotes = quotes; }, [quotes]);
  return (
    <QuotesPanel
      quotes={quotes}
      contacts={[]}
      products={products as never[]}
      businessId={BIZ}
      loading={false}
      gmailStatus={{ connected: false, email: null }}
      setProducts={vi.fn()}
      setQuotes={setQuotes}
      setInvoices={setInvoices}
      {...extra}
    />
  );
}
const renderPanel = (quotes: Quote[], products: unknown[] = []) => render(<Holder initial={quotes} products={products} />);

const editor = () => screen.getByRole("dialog", { name: /edit quote/i });
const queryEditor = () => screen.queryByRole("dialog", { name: /edit quote/i });
const notesField = () => within(editor()).getByPlaceholderText(/add notes to this quote/i) as HTMLTextAreaElement;
const expiryField = () => editor().querySelector('input[type="date"]') as HTMLInputElement;
const descriptions = () => within(editor()).getAllByPlaceholderText("Item description") as HTMLInputElement[];
const prices = () => within(editor()).getAllByPlaceholderText("0.00") as HTMLInputElement[];
const update = () => fireEvent.click(within(editor()).getByRole("button", { name: /update quote/i }));
const creator = () => screen.getByRole("dialog", { name: /new quote/i });
const queryCreator = () => screen.queryByRole("dialog", { name: /new quote/i });
/** The line pickers of a sheet (the client picker is stubbed and Tax & Discount is collapsed, so these are its selects). */
const pickers = (sheet: HTMLElement) => within(sheet).getAllByRole("combobox") as HTMLSelectElement[];
const LOAF = { id: "prod_qes_live", name: "Loaf", price: 12, isActive: true };

async function openNewQuote() {
  fireEvent.click(screen.getAllByRole("button", { name: "New Quote" })[0]!);
  await settle();
  return creator();
}
/** A New Quote sheet with a client and one typed line. */
async function fillNewQuote(description: string, price: string) {
  const sheet = await openNewQuote();
  fireEvent.click(within(sheet).getByRole("button", { name: "Choose another client" }));
  fireEvent.change(within(sheet).getAllByPlaceholderText("Item description")[0]!, { target: { value: description } });
  fireEvent.change(within(sheet).getAllByPlaceholderText("0.00")[0]!, { target: { value: price } });
  return sheet;
}
const create = () => fireEvent.click(within(creator()).getByRole("button", { name: /create quote/i }));

/** Row menu > Edit: the path that worked before, so a test of the save is not also a test of the detail's Edit. */
async function openEditorFromRow() {
  fireEvent.click(screen.getAllByLabelText("More actions")[0]!);
  fireEvent.click(screen.getByText("Edit"));
  await settle(); // the sheet's templates read lands inside act
  return editor();
}

/** The card of the quote (the row also names its number in a hidden span ahead of the card). */
const cardOf = (q: Quote) => screen.getAllByText(q.quoteNumber).find((el) => !el.classList.contains("sr-only"))!;

beforeEach(() => {
  window.localStorage.setItem("kf_token", "token-qes");
  window.history.replaceState({}, "", "/app/commerce");
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("FU-QUOTE-EDIT-SAVE A: the draft's detail offers Edit", () => {
  it("QES-01 RED-BEFORE: the detail of a DRAFT offers Edit quote, which closes the detail and opens the editor with the quote's values", async () => {
    const DRAFT = quote("q_draft", {});
    installServer([DRAFT]);
    renderPanel([DRAFT]);
    fireEvent.click(cardOf(DRAFT));
    await settle();
    const edit = screen.getAllByRole("button", { name: "Edit quote" });
    expect(edit.length).toBeGreaterThan(0);
    fireEvent.click(edit[0]!);
    await settle();
    expect(editor()).toBeInTheDocument();
    expect(notesField().value).toBe(NOTES);
    expect(descriptions().map((d) => d.value)).toEqual(["Wedding cake, 3 tier", "Cupcakes"]);
    expect(expiryField().value).toBe("2099-06-30");
    // The detail leaves (its exit animation runs first): the editor is the one dialog left.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Edit quote" })).toBeNull());
  });

  it("QES-02 control: the detail of a SENT or an ACCEPTED quote offers no Edit quote", async () => {
    for (const status of ["SENT", "ACCEPTED"] as const) {
      const q = quote(`q_${status.toLowerCase()}`, { status });
      installServer([q]);
      renderPanel([q]);
      fireEvent.click(cardOf(q));
      await settle();
      expect(screen.getAllByRole("dialog").length).toBeGreaterThan(0);
      expect(screen.queryByRole("button", { name: "Edit quote" })).toBeNull();
      cleanup();
    }
  });
});

describe("FU-QUOTE-EDIT-SAVE B: a refused save keeps the editor and says why", () => {
  const refusals: Array<[string, Answer, RegExp]> = [
    ["404 Product not found", { status: 404, body: { statusCode: 404, code: "NOT_FOUND", message: "Product not found" } }, /Quote not saved.*no longer in your catalog/i],
    ["401", { status: 401, body: { statusCode: 401, message: "Unauthorized" } }, /Quote not saved\. Your session has expired - sign in again\./],
    ["404 Contact not found", { status: 404, body: { statusCode: 404, code: "NOT_FOUND", message: "Contact not found" } }, /Quote not saved.*customer.*can't be found/i],
    ["409 quote_changed", { status: 409, body: { statusCode: 409, code: "quote_changed", message: "The quote changed while it was being edited. Reload it and edit it again." } }, /Quote not saved.*The quote changed while it was being edited/],
    ["400 field messages", { status: 400, body: { statusCode: 400, code: "BAD_REQUEST", message: ["items.0.quantity must be a positive number"] } }, /Quote not saved.*Line 1.*quantity must be a positive number/],
    ["403 revenue read (B3)", { status: 403, body: { statusCode: 403, message: SCOPE_REFUSAL } }, /Quote not saved.*you don't have permission to change quotes/],
    ["500", { status: 500, body: { statusCode: 500, message: "Internal server error" } }, /Quote not saved/],
  ];
  for (const [label, answer, reason] of refusals) {
    it(`QES-03 RED-BEFORE: ${label} keeps the editor open with the typed notes and says the reason in the sheet; nothing claims success`, async () => {
      const DRAFT = quote("q_draft", {});
      const server = installServer([DRAFT], [answer]);
      renderPanel([DRAFT]);
      await openEditorFromRow();
      fireEvent.change(notesField(), { target: { value: "Deposit 40% to confirm" } });
      update();
      await waitFor(() => expect(server.patches()).toHaveLength(1));
      await waitFor(() => expect(within(editor()).getByRole("alert")).toHaveTextContent(reason));
      expect(notesField().value).toBe("Deposit 40% to confirm");
      expect(descriptions().map((d) => d.value)).toEqual(["Wedding cake, 3 tier", "Cupcakes"]);
      expect(toastMock.success).not.toHaveBeenCalled();
      // QES-19 RED-BEFORE (review NB-6): said once, in the sheet; a toast beside it was a second announcement.
      expect(toastMock.error).not.toHaveBeenCalled();
      expect(holder.quotes[0]!.notes).toBe(NOTES);
    });
  }

  it("QES-04 RED-BEFORE: after a refusal the same sheet saves on the next Update; the reason is gone and the editor closes", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT], [{ status: 409, body: { statusCode: 409, code: "quote_changed", message: "The quote changed while it was being edited. Reload it and edit it again." } }]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "Deposit 40% to confirm" } });
    update();
    await waitFor(() => expect(within(editor()).getByRole("alert")).toBeInTheDocument());
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(2));
    await waitFor(() => expect(queryEditor()).toBeNull());
    expect(server.patches()[1]!.body).toMatchObject({ notes: "Deposit 40% to confirm" });
    expect(toastMock.success).toHaveBeenCalledWith("Quote updated");
    expect(holder.quotes[0]!.notes).toBe("Deposit 40% to confirm");
  });
});

describe("FU-QUOTE-EDIT-SAVE C, D: a 0.00 line is a line", () => {
  const FREE = [
    { id: "f1", description: "Cake", quantity: 1, unitPrice: 500, total: 500 },
    { id: "f2", description: "Free delivery", quantity: 1, unitPrice: 0, total: 0 },
  ] as Quote["items"];

  it("QES-05 RED-BEFORE: an edit of the notes sends the 0.00 line back with the priced one", async () => {
    const DRAFT = quote("q_free", { items: FREE, subtotal: 500, total: 500 });
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "touch" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body!.items).toEqual([
      { description: "Cake", quantity: 1, unitPrice: 500 },
      { description: "Free delivery", quantity: 1, unitPrice: 0 },
    ]);
  });

  it("QES-06 RED-BEFORE: a draft whose only line is 0.00 sends a PATCH and saves", async () => {
    const DRAFT = quote("q_zero", { items: [FREE![1]!] as Quote["items"], subtotal: 0, total: 0 });
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "touch" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body!.items).toEqual([{ description: "Free delivery", quantity: 1, unitPrice: 0 }]);
    await waitFor(() => expect(queryEditor()).toBeNull());
    expect(toastMock.success).toHaveBeenCalledWith("Quote updated");
  });

  it("QES-10 RED-BEFORE: a line with no description is dropped; with none left nothing is sent, the sheet stays and says why", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(descriptions()[1]!, { target: { value: "" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body!.items).toEqual([{ description: "Wedding cake, 3 tier", quantity: 1, unitPrice: 800 }]);
    cleanup();

    const server2 = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    for (const d of descriptions()) fireEvent.change(d, { target: { value: "" } });
    update();
    await waitFor(() => expect(within(editor()).getByRole("alert")).toHaveTextContent(/Add at least one line with a description/));
    await settle(50);
    expect(server2.patches()).toEqual([]);
    expect(prices().map((p) => p.value)).toEqual(["800", "10"]);
  });
});

describe("FU-QUOTE-EDIT-SAVE E: a cleared field is sent", () => {
  it('QES-07 RED-BEFORE: cleared notes are sent as "" and a cleared expiry as null, and the list holds the cleared quote', async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "" } });
    fireEvent.change(expiryField(), { target: { value: "" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    const body = server.patches()[0]!.body!;
    expect(body).toHaveProperty("notes", "");
    expect(body).toHaveProperty("expiryDate", null);
    await waitFor(() => expect(holder.quotes[0]!.notes).toBe(""));
    expect(holder.quotes[0]!.expiryDate).toBeNull();
  });
});

describe("FU-QUOTE-EDIT-SAVE B1, B2: what an edit does not re-send", () => {
  it("QES-08 RED-BEFORE: an unchanged customer is not sent (a trashed one would be refused for ever); a changed one is", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "touch" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body).not.toHaveProperty("contactId");
    await waitFor(() => expect(queryEditor()).toBeNull());

    await openEditorFromRow();
    fireEvent.click(within(editor()).getByRole("button", { name: "Choose another client" }));
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(2));
    expect(server.patches()[1]!.body).toHaveProperty("contactId", "ct_qes_other");
  });

  it("QES-09 pin: a line's stored productId is sent back unchanged, also when the product is no longer in the catalog; a plain line sends none", async () => {
    const DRAFT = quote("q_prod", {
      items: [
        { id: "p1", description: "Sponge", quantity: 3, unitPrice: 45, total: 135, productId: "prod_qes_gone" },
        { id: "p2", description: "Delivery", quantity: 1, unitPrice: 20, total: 20, productId: null },
      ] as Quote["items"],
    });
    const server = installServer([DRAFT]);
    // The catalog the web loaded no longer lists prod_qes_gone (it was deleted after it was quoted).
    renderPanel([DRAFT], [{ id: "prod_qes_live", name: "Loaf", price: 12, isActive: true }]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "touch" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body!.items).toEqual([
      { description: "Sponge", quantity: 3, unitPrice: 45, productId: "prod_qes_gone" },
      { description: "Delivery", quantity: 1, unitPrice: 20 },
    ]);
  });

  it("QES-11 RED-BEFORE: Extend on an expired draft sends the new expiry only: no contactId, no lines", async () => {
    const EXPIRED = quote("q_expired", { expiryDate: "2026-01-01T00:00:00.000Z" });
    const server = installServer([EXPIRED]);
    renderPanel([EXPIRED]);
    fireEvent.click(cardOf(EXPIRED));
    await settle();
    const date = screen.getAllByRole("dialog").map((d) => d.querySelector('input[type="date"]')).find(Boolean) as HTMLInputElement;
    fireEvent.change(date, { target: { value: "2099-12-31" } });
    fireEvent.click(screen.getAllByRole("button", { name: /extend/i })[0]!);
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect(server.patches()[0]!.body).toEqual({ expiryDate: "2099-12-31" });
    await waitFor(() => expect(toastMock.success).toHaveBeenCalledWith("Quote expiry extended"));
  });
});

describe("FU-QUOTE-EDIT-SAVE hardening 1: one save at a time, and nothing surfaces later", () => {
  it("QES-12 RED-BEFORE: two rapid Updates send one PATCH; Update is disabled while it is in flight; one success message", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "Deposit 40% to confirm" } });
    server.hold();
    // The same button pressed twice: its name is "Saving..." once the first press is in flight.
    const button = within(editor()).getByRole("button", { name: /update quote/i }) as HTMLButtonElement;
    fireEvent.click(button);
    fireEvent.click(button);
    await settle(30);
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    await server.release();
    await waitFor(() => expect(queryEditor()).toBeNull());
    expect(server.patches()).toHaveLength(1);
    expect(toastMock.success).toHaveBeenCalledTimes(1);
    expect(toastMock.success).toHaveBeenCalledWith("Quote updated");
    expect(toastMock.error).not.toHaveBeenCalled();
    // The next sheet opens clean and can save again.
    await openNewQuote();
    expect(within(creator()).queryByRole("alert")).toBeNull();
    expect((within(creator()).getByRole("button", { name: /create quote/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("QES-13 RED-BEFORE: two rapid Creates send one POST", async () => {
    const server = installServer([]);
    renderPanel([]);
    await fillNewQuote("Cake", "500");
    server.hold();
    const button = within(creator()).getByRole("button", { name: /create quote/i });
    fireEvent.click(button);
    fireEvent.click(button);
    await settle(30);
    await server.release();
    await waitFor(() => expect(queryCreator()).toBeNull());
    expect(server.creates()).toHaveLength(1);
    expect(toastMock.success).toHaveBeenCalledTimes(1);
  });

  it("QES-14 RED-BEFORE: Cancel during a save that is then refused: the next New Quote sheet has no banner; the refusal is a toast, the sheet being gone", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT], [{ status: 409, body: { statusCode: 409, code: "quote_changed", message: "The quote changed while it was being edited. Reload it and edit it again." } }]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "touch" } });
    server.hold();
    update();
    await settle(30);
    fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(queryEditor()).toBeNull());
    await server.release();
    expect(toastMock.error).toHaveBeenCalledTimes(1);
    expect(toastMock.error).toHaveBeenCalledWith(expect.stringMatching(/Quote not saved: The quote changed/));
    await openNewQuote();
    expect(within(creator()).queryByRole("alert")).toBeNull();
  });

  it("QES-15 RED-BEFORE: Cancel during a save that then succeeds: the list holds the saved quote, and a New Quote sheet opened meanwhile stays open with what was typed", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "Saved though cancelled" } });
    server.hold();
    update();
    await settle(30);
    fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(queryEditor()).toBeNull());
    const sheet = await fillNewQuote("Typed meanwhile", "75");
    await server.release();
    expect(holder.quotes[0]!.notes).toBe("Saved though cancelled");
    expect(queryCreator()).not.toBeNull();
    expect((within(sheet).getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value).toBe("Typed meanwhile");
    expect(within(sheet).queryByRole("alert")).toBeNull();
  });

  it("QES-16 pin: a refused save, Cancel, then New Quote, and then Duplicate: the fresh sheet has no banner", async () => {
    const DRAFT = quote("q_draft", {});
    installServer([DRAFT], [{ status: 500, body: { statusCode: 500, message: "Internal server error" } }]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    update();
    await waitFor(() => expect(within(editor()).getByRole("alert")).toBeInTheDocument());
    fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(queryEditor()).toBeNull());
    await openNewQuote();
    expect(within(creator()).queryByRole("alert")).toBeNull();
    cleanup();

    installServer([DRAFT], [{ status: 500, body: { statusCode: 500, message: "Internal server error" } }]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    update();
    await waitFor(() => expect(within(editor()).getByRole("alert")).toBeInTheDocument());
    fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(queryEditor()).toBeNull());
    fireEvent.click(screen.getAllByLabelText("More actions")[0]!);
    fireEvent.click(screen.getByText("Duplicate"));
    await settle();
    expect(within(creator()).queryByRole("alert")).toBeNull();
  });
});

describe("FU-QUOTE-EDIT-SAVE hardening 2: behaviours that had no test", () => {
  for (const [label, price] of [["blank", ""], ["negative", "-5"]] as const) {
    it(`QES-17 pin: a described line with a ${label} price blocks the edit and the create, naming the line; nothing is sent`, async () => {
      const DRAFT = quote("q_draft", {});
      const server = installServer([DRAFT]);
      renderPanel([DRAFT]);
      await openEditorFromRow();
      fireEvent.change(prices()[1]!, { target: { value: price } });
      update();
      await waitFor(() => expect(within(editor()).getByRole("alert")).toHaveTextContent('Nothing was saved. Enter a price of 0.00 or more for "Cupcakes".'));
      await settle(50);
      expect(server.patches()).toEqual([]);
      expect(descriptions().map((d) => d.value)).toEqual(["Wedding cake, 3 tier", "Cupcakes"]);
      fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(queryEditor()).toBeNull());

      await fillNewQuote("Free delivery", price);
      create();
      await waitFor(() => expect(within(creator()).getByRole("alert")).toHaveTextContent('Nothing was saved. Enter a price of 0.00 or more for "Free delivery".'));
      await settle(50);
      expect(server.creates()).toEqual([]);
    });
  }

  it("QES-18 pin: a refused create keeps the New Quote sheet with what was typed and says the reason; the retry saves", async () => {
    const server = installServer([], [{ status: 404, body: { statusCode: 404, code: "NOT_FOUND", message: "Contact not found" } }]);
    renderPanel([]);
    const sheet = await fillNewQuote("Cake", "500");
    create();
    await waitFor(() => expect(within(creator()).getByRole("alert")).toHaveTextContent(/Quote not saved: that customer can't be found/));
    expect((within(sheet).getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value).toBe("Cake");
    expect(toastMock.success).not.toHaveBeenCalled();
    create();
    await waitFor(() => expect(queryCreator()).toBeNull());
    expect(server.creates()).toHaveLength(2);
    // The retry is the same create: one Idempotency-Key for the fill of the form (V1-45b).
    expect(server.creates()[0]!.key).toBeTruthy();
    expect(server.creates()[1]!.key).toBe(server.creates()[0]!.key);
    expect(toastMock.success).toHaveBeenCalledWith("Quote created");
  });
});

describe("FU-QUOTE-EDIT-SAVE hardening 3: a held product that left the catalog", () => {
  const HELD = () => quote("q_prod", {
    items: [
      { id: "p1", description: "Sponge", quantity: 3, unitPrice: 45, total: 135, productId: "prod_qes_gone" },
      { id: "p2", description: "Delivery", quantity: 1, unitPrice: 20, total: 20, productId: null },
    ] as Quote["items"],
  });

  it("QES-20 RED-BEFORE: the line shows 'Sponge (no longer in the catalog)' selected, not 'Select product...'; a plain line still shows 'Select product...'; saved untouched it stays linked", async () => {
    const DRAFT = HELD();
    const server = installServer([DRAFT]);
    renderPanel([DRAFT], [LOAF]);
    await openEditorFromRow();
    const [held, plain] = pickers(editor());
    expect(held!.value).toBe("prod_qes_gone");
    expect(held!.selectedOptions[0]!.textContent).toBe("Sponge (no longer in the catalog)");
    expect(plain!.value).toBe("");
    expect(plain!.selectedOptions[0]!.textContent).toBe("Select product...");
    // The stored name stays when the description is retyped.
    fireEvent.change(descriptions()[0]!, { target: { value: "Sponge, large" } });
    expect(pickers(editor())[0]!.selectedOptions[0]!.textContent).toBe("Sponge (no longer in the catalog)");
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect((server.patches()[0]!.body!.items as unknown[])[0]).toEqual({ description: "Sponge, large", quantity: 3, unitPrice: 45, productId: "prod_qes_gone" });
  });

  it("QES-21 RED-BEFORE: the held item can be replaced by a catalog item; 'Select product...' clears a line's product and keeps its description and price (edit and create)", async () => {
    const DRAFT = HELD();
    const server = installServer([DRAFT]);
    renderPanel([DRAFT], [LOAF]);
    await openEditorFromRow();
    fireEvent.change(pickers(editor())[0]!, { target: { value: LOAF.id } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    expect((server.patches()[0]!.body!.items as unknown[])[0]).toEqual({ description: "Loaf", quantity: 3, unitPrice: 12, productId: LOAF.id });
    await waitFor(() => expect(queryEditor()).toBeNull());

    await openEditorFromRow();
    fireEvent.change(pickers(editor())[0]!, { target: { value: "" } });
    expect(pickers(editor())[0]!.value).toBe("");
    expect(pickers(editor())[0]!.selectedOptions[0]!.textContent).toBe("Select product...");
    expect(descriptions()[0]!.value).toBe("Sponge");
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(2));
    expect((server.patches()[1]!.body!.items as unknown[])[0]).toEqual({ description: "Sponge", quantity: 3, unitPrice: 45 });
    await waitFor(() => expect(queryEditor()).toBeNull());

    // Create: pick an item, think again, clear it.
    const sheet = await openNewQuote();
    fireEvent.click(within(sheet).getByRole("button", { name: "Choose another client" }));
    fireEvent.change(pickers(sheet)[0]!, { target: { value: LOAF.id } });
    expect((within(sheet).getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value).toBe("Loaf");
    fireEvent.change(pickers(sheet)[0]!, { target: { value: "" } });
    expect(pickers(sheet)[0]!.value).toBe("");
    create();
    await waitFor(() => expect(server.creates()).toHaveLength(1));
    expect(server.creates()[0]!.body!.items).toEqual([{ description: "Loaf", quantity: 1, unitPrice: 12 }]);
  });

  it("QES-22 RED-BEFORE: 'Product not found' names the line whose item was picked (the held line is not the one refused)", async () => {
    const DRAFT = HELD();
    const server = installServer([DRAFT], [{ status: 404, body: { statusCode: 404, code: "NOT_FOUND", message: "Product not found" } }]);
    renderPanel([DRAFT], [LOAF]);
    await openEditorFromRow();
    // Line 2 gets a catalog item, which the server then refuses (deleted by someone else meanwhile).
    fireEvent.change(pickers(editor())[1]!, { target: { value: LOAF.id } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    await waitFor(() => expect(within(editor()).getByRole("alert")).toHaveTextContent(
      'Quote not saved: the item picked for "Loaf" is no longer in your catalog. Choose another item for that line, or choose "Select product..." to keep the line without one, then save again.',
    ));
    expect(within(editor()).getByRole("alert").textContent).not.toMatch(/line \d/);
    // The way out the sentence names works: clear the item, save.
    fireEvent.change(pickers(editor())[1]!, { target: { value: "" } });
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(2));
    expect(server.patches()[1]!.body!.items).toEqual([
      { description: "Sponge", quantity: 3, unitPrice: 45, productId: "prod_qes_gone" },
      { description: "Loaf", quantity: 1, unitPrice: 12 },
    ]);
  });
});

describe("FU-QUOTE-EDIT-SAVE hardening 4, 5: the retry and the focus", () => {
  it("QES-23 RED-BEFORE: '+ New Item, add to catalog', a refused save, then the retry: the item is added to the catalog once", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT], [{ status: 409, body: { statusCode: 409, code: "quote_changed", message: "The quote changed while it was being edited. Reload it and edit it again." } }]);
    renderPanel([DRAFT], [LOAF]);
    await openEditorFromRow();
    fireEvent.change(pickers(editor())[1]!, { target: { value: "__NEW__" } });
    fireEvent.change(within(editor()).getByPlaceholderText("New item name"), { target: { value: "Macarons" } });
    fireEvent.change(descriptions()[1]!, { target: { value: "Box of 12" } });
    fireEvent.change(prices()[1]!, { target: { value: "90" } });
    fireEvent.click(within(editor()).getByLabelText("Add to catalog"));
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(1));
    await waitFor(() => expect(within(editor()).getByRole("alert")).toBeInTheDocument());
    expect(server.productCreates()).toHaveLength(1);
    update();
    await waitFor(() => expect(server.patches()).toHaveLength(2));
    await waitFor(() => expect(queryEditor()).toBeNull());
    expect(server.productCreates()).toHaveLength(1);
    expect(server.productCreates()[0]!.body).toMatchObject({ name: "Macarons", price: 90 });
  });

  it("QES-24 RED-BEFORE: the editor opened from the detail returns focus to the quote's row (its More actions) when it is cancelled, and when it saves", async () => {
    const DRAFT = quote("q_draft", {});
    installServer([DRAFT]);
    renderPanel([DRAFT]);
    for (const leave of ["cancel", "save"] as const) {
      fireEvent.click(cardOf(DRAFT));
      await settle();
      const edit = screen.getAllByRole("button", { name: "Edit quote" })[0]!;
      edit.focus();
      fireEvent.click(edit);
      await settle(50);
      if (leave === "cancel") fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
      else update();
      await waitFor(() => expect(queryEditor()).toBeNull());
      await settle(100);
      const row = screen.getByRole("listitem", { name: `Quote ${DRAFT.quoteNumber}` });
      expect(document.activeElement, leave).toBe(within(row).getByLabelText("More actions"));
    }
  });
});

describe("FU-QUOTE-EDIT-SAVE final round: a refilled sheet is a new open; a late refusal says only what is true", () => {
  const PREFILL: PanelExtra = { prefillContactId: "ct_qes_other", prefillToken: 1, prefillItems: [{ id: "pf1", productId: "", description: "Prefilled line", quantity: "2", unitPrice: "30" }] };
  const firstDescription = () => (within(creator()).getAllByPlaceholderText("Item description")[0] as HTMLInputElement).value;

  for (const [label, extra, refilled] of [["a prefill", PREFILL, "Prefilled line"], ["a New Quote trigger", { triggerNew: 1 } as PanelExtra, ""]] as const) {
    it(`QES-25 RED-BEFORE: ${label} refills the open New Quote sheet while its create is in flight; the create then succeeds: the refilled sheet stays open as it is`, async () => {
      const server = installServer([]);
      const view = render(<Holder initial={[]} products={[]} extra={{ triggerNew: 0 }} />);
      await fillNewQuote("Cake", "500");
      server.hold();
      create();
      await settle(30);
      view.rerender(<Holder initial={[]} products={[]} extra={{ triggerNew: 0, ...extra }} />);
      await settle(30);
      expect(firstDescription()).toBe(refilled);
      await server.release();
      expect(server.creates()).toHaveLength(1);
      expect(holder.quotes).toHaveLength(1);
      expect(queryCreator()).not.toBeNull();
      expect(firstDescription()).toBe(refilled);
      expect(within(creator()).queryByRole("alert")).toBeNull();
      // The refilled sheet is another quote: its Create goes out under its own Idempotency-Key. Under the key of the
      // create answered above the server would refuse it as a reused key.
      const sheet = creator();
      fireEvent.click(within(sheet).getByRole("button", { name: "Choose another client" }));
      fireEvent.change(within(sheet).getAllByPlaceholderText("Item description")[0]!, { target: { value: "Second quote" } });
      fireEvent.change(within(sheet).getAllByPlaceholderText("0.00")[0]!, { target: { value: "60" } });
      create();
      await waitFor(() => expect(server.creates()).toHaveLength(2));
      const [first, second] = server.creates();
      expect(first!.key).toBeTruthy();
      expect(second!.key).toBeTruthy();
      expect(second!.key).not.toBe(first!.key);
    });
  }

  it("QES-25 RED-BEFORE: a prefill refills the sheet while its create is in flight; the create is then refused: the reason is a toast, not a banner on the refilled sheet", async () => {
    const server = installServer([], [{ status: 404, body: { statusCode: 404, code: "NOT_FOUND", message: "Contact not found" } }]);
    const view = render(<Holder initial={[]} products={[]} />);
    await fillNewQuote("Cake", "500");
    server.hold();
    create();
    await settle(30);
    view.rerender(<Holder initial={[]} products={[]} extra={PREFILL} />);
    await settle(30);
    await server.release();
    expect(queryCreator()).not.toBeNull();
    expect(firstDescription()).toBe("Prefilled line");
    expect(within(creator()).queryByRole("alert")).toBeNull();
    expect(toastMock.error).toHaveBeenCalledTimes(1);
    // Also after a refused create: the refilled sheet does not retry the earlier fill's create.
    create();
    await waitFor(() => expect(server.creates()).toHaveLength(2));
    expect(server.creates()[1]!.key).toBeTruthy();
    expect(server.creates()[1]!.key).not.toBe(server.creates()[0]!.key);
  });

  it("QES-26 RED-BEFORE: a refusal that arrives after Cancel is 'Quote not saved.' and the reason; it does not say 'Your changes are still here'", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT], [{ status: 500, body: { statusCode: 500, message: "Internal server error" } }]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "touch" } });
    server.hold();
    update();
    await settle(30);
    fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(queryEditor()).toBeNull());
    await server.release();
    expect(toastMock.error).toHaveBeenCalledTimes(1);
    expect(toastMock.error).toHaveBeenCalledWith("Quote not saved. Something went wrong on our side.");
  });
});

describe("FU-QUOTE-EDIT-SAVE: a save that no longer belongs to the open sheet leaves nothing on it", () => {
  const PREFILL: PanelExtra = { prefillContactId: "ct_qes_other", prefillToken: 1, prefillItems: [{ id: "pf1", productId: "", description: "Prefilled line", quantity: "2", unitPrice: "30" }] };
  /** A New Quote sheet whose one line is "+ New Item, add to catalog": its save adds the item before it sends the quote. */
  async function fillNewQuoteWithCatalogItem() {
    const sheet = await openNewQuote();
    fireEvent.click(within(sheet).getByRole("button", { name: "Choose another client" }));
    fireEvent.change(pickers(sheet)[0]!, { target: { value: "__NEW__" } });
    fireEvent.change(within(sheet).getByPlaceholderText("New item name"), { target: { value: "Macarons" } });
    fireEvent.change(within(sheet).getAllByPlaceholderText("Item description")[0]!, { target: { value: "Box of 12" } });
    fireEvent.change(within(sheet).getAllByPlaceholderText("0.00")[0]!, { target: { value: "90" } });
    fireEvent.click(within(sheet).getByLabelText("Add to catalog"));
    return sheet;
  }
  const expectTwoCreatesUnderTwoKeys = async (server: ReturnType<typeof installServer>) => {
    await waitFor(() => expect(server.creates()).toHaveLength(2));
    const [first, second] = server.creates();
    expect((first!.body!.items as Array<{ description: string }>)[0]!.description).toBe("Macarons");
    expect(first!.key).toBeTruthy();
    expect(second!.key).toBeTruthy();
    expect(second!.key).not.toBe(first!.key);
  };

  it("QES-27 RED-BEFORE: a prefill refills the sheet while the save is still adding its item to the catalog: the refilled sheet's Create has its own Idempotency-Key", async () => {
    const server = installServer([]);
    const view = render(<Holder initial={[]} products={[]} />);
    await fillNewQuoteWithCatalogItem();
    server.holdProducts();
    create();
    await settle(30);
    expect(server.productCreates()).toHaveLength(1);
    expect(server.creates()).toHaveLength(0);
    view.rerender(<Holder initial={[]} products={[]} extra={PREFILL} />);
    await settle(30);
    await server.releaseProducts();
    await waitFor(() => expect(server.creates()).toHaveLength(1));
    await settle(50);
    expect(queryCreator()).not.toBeNull();
    create();
    await expectTwoCreatesUnderTwoKeys(server);
    expect((server.creates()[1]!.body!.items as Array<{ description: string }>)[0]!.description).toBe("Prefilled line");
  });

  it("QES-27 RED-BEFORE: Cancel, Discard and New Quote again while the save is still adding its item to the catalog: the new sheet's Create has its own Idempotency-Key", async () => {
    const server = installServer([]);
    renderPanel([]);
    const sheet = await fillNewQuoteWithCatalogItem();
    server.holdProducts();
    create();
    await settle(30);
    fireEvent.click(within(sheet).getByRole("button", { name: "Cancel" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(queryCreator()).toBeNull());
    await fillNewQuote("Second quote", "60");
    await server.releaseProducts();
    await waitFor(() => expect(server.creates()).toHaveLength(1));
    await settle(50);
    expect(queryCreator()).not.toBeNull();
    create();
    await expectTwoCreatesUnderTwoKeys(server);
  });

  it("QES-28 RED-BEFORE: a cancelled edit that saves late completes its own resume task, not the task of the New Quote sheet opened meanwhile", async () => {
    const DRAFT = quote("q_draft", {});
    const server = installServer([DRAFT]);
    renderPanel([DRAFT]);
    await openEditorFromRow();
    fireEvent.change(notesField(), { target: { value: "Saved though cancelled" } });
    server.hold();
    update();
    await settle(30);
    fireEvent.click(within(editor()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(queryEditor()).toBeNull());
    await fillNewQuote("Typed meanwhile", "75");
    taskMock.completed.mockClear();
    await server.release();
    expect(holder.quotes[0]!.notes).toBe("Saved though cancelled");
    expect(taskMock.completed.mock.calls.map((call) => call[0])).toEqual(["commerce-quote-q_draft"]);
  });
});
