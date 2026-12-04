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
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useEffect, useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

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
vi.mock("@/lib/resume-task-registry", () => ({ registerInterruptedTask: () => "task", markTaskCompleted: () => undefined }));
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

type Call = { method: string; path: string; body: Record<string, unknown> | null };
type Answer = { status: number; body: unknown };

/** The API at the network edge. `answers` are served to the quote PATCHes in order; once spent, a PATCH saves. */
function installServer(quotes: Quote[], answers: Answer[] = []) {
  const calls: Call[] = [];
  const queue = [...answers];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : (input as Request).url ?? String(input), "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ method, path: url.pathname, body });
    const m = url.pathname.match(/^\/commerce\/businesses\/biz_qes\/quotes\/([^/]+)$/);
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
  return { calls, patches: () => calls.filter((c) => c.method === "PATCH" && /\/quotes\/[^/]+$/.test(c.path)) };
}

const holder: { quotes: Quote[] } = { quotes: [] };
function Holder({ initial, products }: { initial: Quote[]; products: unknown[] }) {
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
      expect(toastMock.error).toHaveBeenCalledWith(expect.stringMatching(reason));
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
