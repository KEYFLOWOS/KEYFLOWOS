/**
 * P267 FU-EXPENSE-FORM-FIELD-NAMES (launch-track, D-315). The expense sheet's Description, Amount, Date, Vendor and
 * Category fields had no accessible name: their <label>s were not linked to them (no htmlFor), so a screen reader
 * announced an unnamed field. Each label is now linked to its field.
 *
 * R1 (first review, 3 NITs): R1-1 the edit sheet's five fields are pinned, not Description alone; R1-2 a required
 * field's name carries no "*" (read aloud as "star") and the field is aria-required; R1-3 the rest of the sheet's
 * fields are named too: Payment Method, Tags, Project, Client, Service, Notes and the recurring frequency.
 *
 * R2 (review B, 3 NITs): R2-1 Date is marked required, so it is validated like Description and Amount: with no date
 * the submit button is disabled and nothing is sent (an empty date was saved as "today" by the server); R2-2 the
 * sweep checks a non-empty computed accessible name, file inputs included, in the add, bill and edit sheets; R2-3
 * Date's name is pinned by getByLabelText (its input has no ARIA role, so getByRole cannot query it).
 *
 * R3 (both reviews of R2, NITs): R3-1 a receipt's date is taken only when it is a plain YYYY-MM-DD (after any time
 * part), otherwise the date already in the form is kept, and the form's validity check is that same pattern; R3-2 a
 * hint beside the submit button names the empty required fields (the button's accessible description), and the
 * form says once what the star means.
 *
 * R4 (real-Chromium review of R3, 2 MINORs): R4-1 a Save blocked by an empty required field stays focusable
 * (aria-disabled, not disabled), so its description ("Still needed: ...") is read on focus, and the hint is a polite
 * status, so its changes are said; activating it sends nothing (submit() is the guard). R4-2 a receipt's impossible
 * calendar date ("2026-02-30", "2026-13-01") is not taken, and does not count as a date.
 * The R2 and R3 checks that said toBeDisabled / toBeEnabled for a missing field now say blocked / not blocked
 * (aria-disabled): the button is no longer natively disabled for a missing field (R4-1).
 *
 * R5 (WEDGE review of R4, 2 MINORs): R5-1 a press on the blocked Save takes no flight: nothing goes busy, Close and
 * Cancel are never disabled for a render, and focus stays on Save; R5-2 an Add sheet prefilled with an impossible
 * date ("2026-02-30") starts on a real day (today in the business's zone), so no impossible date is held.
 *
 * R6 (Chromium review of R5, MAJOR): a date-shaped prefill that is no calendar day went through new Date, which rolls
 * it over ("2026-02-30" -> 2026-03-02, then the business's zone -> 2026-03-01): a plausible wrong date the owner never
 * saw. Such a value now starts on today in the business's zone, exactly; pinned with a fixed clock, for the prefill
 * and for the receipt (OCR) path.
 *
 * R7 (both reviews of R6): one strict reading of a date value. Its date part must be a calendar day, a time must lie in
 * 00:00-23:59:59.999, a zone is Z or +-hh:mm.
 *   - A prefill with a zone is an instant (the business's day of it); with no zone, its written date part (the device's
 *     zone never moves it); anything else starts on today (R7-1, R7-2, R7-3).
 *   - A receipt's issueDate is a document date: its written date part when the whole value reads strictly, otherwise
 *     the form's date is kept (R7-4); pinned from a real prefill date so "kept" and "today" differ (R7-5).
 *
 * R8 (both reviews of R7): the reading takes the forms real capture data carries, still strictly: an offset with or
 * without its colon (+0400, +04:00), 1 to 9 fraction digits, lowercase t and z, a space for the T (R8-2); the bounds
 * hold (seconds 60, zone minutes 60, +24:00 / +2400, 10 fraction digits; R8-1); no surrounding whitespace is trimmed
 * away; a UTC+14 business zone; and the edit sheet reads a saved date the same strict way, keeping the stored value
 * if it does not read (never today).
 * R9 (review B of R8): a zone's minutes move the instant (+05:30, -03:30, +05:45); a year below 100 is that year; a
 * spaced value with a zone is an instant.
 * R10 (both reviews of R9): the leap-day base (a zoned 29 February stays 29 February); the seconds move the instant
 * (a business zone's local mean time is whole seconds: 1890 in Port of Spain); the accepted range is 0001-01-01 to
 * 9999-12-31, for the written date and for a zoned instant's day in the business's zone (year 0000, a day in year 0,
 * a day in 10000: refused); an unreadable saved date is kept as stored and named on the sheet, with Save waiting for a
 * date; the offset's upper bound (+23:59, -23:59) is accepted.
 * R11 (both reviews of R10): the date input's min and max; the saved-date note follows the stored value (edit path
 * only); a typed date outside the range is told the range; the input is aria-invalid while a note shows; the echo is
 * short and bidi-free.
 * R12 (the owner's D-338: expense dates from 1900): the range is 1900-01-01 to 9999-12-31 (a year below 100, and the
 * 1890 local-mean-time case, are now refused; the seconds are pinned in Monrovia in 1960); a typed date before 1900
 * says "Choose a date from 1900 onward."; a date the browser cannot finish (validity.badInput) says so; the live
 * region is always rendered; the echo is cut by code point and drops every control and format character.
 * R13 (the owner's D-340, and review B of R12): the latest expense date is today plus one year in the business's
 * zone, inclusive (29 February plus a year is 28 February): the input's max is that day; a later date, typed (a typed
 * 275760, which Chromium keeps as 5760), prefilled, from a receipt or saved, is refused like any other refused value,
 * and a typed one says "Choose a date within the next year." (M1) A typed date's notes wait for the field to be left,
 * so a year being typed (0002, 0020, 0202, 2026) is not judged while it is typed; Save's block follows the value
 * throughout, and the saved-date note on Edit is there at once. (N1) On Edit, the live region is mounted empty and the
 * saved-date note put into it after, so it is announced at open. (N2) dayInZoneWithin checks the era: Intl writes the
 * year 2000 BC as "2000".
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, within, getRoles, act } from "@testing-library/react";
import type { Expense } from "@/lib/client";

const blocked = vi.hoisted(() => ({ on: false }));
const ws = vi.hoisted(() => ({ bid: "biz_A" as string | null, tz: "America/Port_of_Spain" }));
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const routeParams = vi.hoisted(() => ({ id: "exp_A1" }));
const client = vi.hoisted(() => ({
  getExpense: vi.fn(),
  fetchExpenseCategories: vi.fn(),
  fetchExpenseBudgets: vi.fn(),
  deleteExpense: vi.fn(),
  updateExpense: vi.fn(),
  createExpense: vi.fn(),
  createRecurringExpense: vi.fn(),
  extractReceipt: vi.fn(),
  fetchFinanceAccounts: vi.fn(),
}));
const finance = vi.hoisted(() => ({ payBill: vi.fn(), voidBill: vi.fn(), createBill: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/expenses/exp_A1",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: routeParams.id }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), message: vi.fn() }),
}));
vi.mock("@/lib/workspace", () => ({
  BUSINESS_CHANGED_EVENT: "kf:business-changed",
  getStoredBusinessId: () => { if (blocked.on) throw new DOMException("The operation is insecure.", "SecurityError"); return ws.bid; },
  getCachedBusiness: () => (ws.bid ? { id: ws.bid, name: `${ws.bid} Co`, currency: "TTD", timezone: ws.tz } : null),
}));
vi.mock("@/hooks/use-upload", () => ({ useUpload: () => ({ uploadFile: vi.fn(), isUploading: false, progress: 0 }) }));
vi.mock("@/hooks/use-drive-upload", () => ({ useDriveUpload: () => ({ uploadToDrive: vi.fn(async () => true) }) }));
vi.mock("@/lib/api", () => ({ API_BASE: "http://api.test", getAuthHeaders: () => ({}) }));
vi.mock("@/lib/client", () => ({ ...client, PAYMENT_METHODS: [{ value: "cash", label: "Cash" }] }));
vi.mock("@/lib/api/finance", () => finance);


import { ExpenseFormSideSheet } from "../components/expense-form-sidesheet";
import { dayInZone, dayInZoneWithin } from "../components/expense-utils";

const ok = <T,>(data: T) => ({ data, error: null });
const CATS = [{ id: "cat_1", name: "Supplies", color: "#f97316" }];
beforeEach(() => {
  ws.bid = "biz_A";
  for (const fn of [...Object.values(client), ...Object.values(finance)]) fn.mockReset();
  client.fetchFinanceAccounts.mockResolvedValue(ok({ items: [] }));
});
afterEach(() => { cleanup(); blocked.on = false; });
const LINKS = {
  projects: [{ id: "prj_1", name: "Fit-out" }],
  contacts: [{ id: "ct_1", name: "Ada Customer" }],
  services: [{ id: "svc_1", name: "Install" }],
};
const sheet = (editing: Expense | null = null, links: Partial<typeof LINKS> = {}) =>
  render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={editing} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} {...(links as object)} />);
const EDITING = { id: "exp_A1", description: "Printer toner", amount: 100, currency: "TTD", date: "2026-10-15T00:00:00.000Z", vendor: "Office Depot", paymentMethod: "cash", tags: [], isRecurring: false, status: "PAID", categoryId: "cat_1", createdAt: "2026-10-15T00:00:00.000Z", updatedAt: "2026-10-15T00:00:00.000Z" } as unknown as Expense;
/** A field's accessible name, exactly (no "*"), found by its role. */
const named = (role: string, name: string) => screen.getByRole(role, { name });
/** R4-1: a Save blocked by a missing required field is aria-disabled, and still focusable (not natively disabled). */
const isBlocked = (el: HTMLElement) => el.getAttribute("aria-disabled") === "true" && !(el as HTMLButtonElement).disabled;

describe("P267: the expense sheet's fields are named by their labels", () => {
  const FIELDS: Array<[string, RegExp, string, string]> = [
    // [field, its label, its role, its placeholder or kind]
    ["Description", /^Description/, "textbox", "What was this expense for?"],
    ["Amount", /^Amount/, "spinbutton", "0.00"],
    ["Vendor", /^Vendor/, "textbox", "Vendor name"],
    ["Category", /^Category/, "combobox", ""],
  ];
  for (const [field, label, role, placeholder] of FIELDS) {
    it(`${field}: getByLabelText finds the field, and its role carries the name`, () => {
      sheet();
      const byLabel = screen.getByLabelText(label);
      const byRole = screen.getByRole(role, { name: label });
      expect(byRole, `${field}'s accessible name is not its label`).toBe(byLabel);
      if (placeholder) expect(byLabel.getAttribute("placeholder")).toBe(placeholder);
    });
  }
  it("Date: getByLabelText finds the date field", () => {
    sheet();
    const date = screen.getByLabelText(/^Date/) as HTMLInputElement;
    expect(date.type).toBe("date");
  });
  it("each label names one field, and each field's id is its own", () => {
    sheet();
    const ids = [/^Description/, /^Amount/, /^Date/, /^Vendor/, /^Category/].map((l) => screen.getByLabelText(l).id);
    expect(ids.every(Boolean), "a field has no id").toBe(true);
    expect(new Set(ids).size, "two fields share an id").toBe(ids.length);
  });
  it("control: the edit sheet's fields are named too", () => {
    sheet({ id: "exp_A1", description: "Printer toner", amount: 100, currency: "TTD", date: "2026-10-15T00:00:00.000Z", vendor: "Office Depot", paymentMethod: "cash", tags: [], isRecurring: false, status: "PAID", categoryId: null, createdAt: "2026-10-15T00:00:00.000Z", updatedAt: "2026-10-15T00:00:00.000Z" } as Expense);
    expect((screen.getByRole("textbox", { name: /^Description/ }) as HTMLInputElement).value).toBe("Printer toner");
  });
});

describe("P267 R1-1: the edit sheet's five fields are named, each holding the expense's value", () => {
  for (const [field, find, value] of [
    ["Description", () => named("textbox", "Description"), "Printer toner"],
    ["Amount", () => named("spinbutton", "Amount (TTD)"), "100"],
    ["Date", () => screen.getByLabelText(/^Date/), "2026-10-15"],
    ["Vendor", () => named("textbox", "Vendor"), "Office Depot"],
    ["Category", () => named("combobox", "Category"), "cat_1"],
  ] as const) {
    it(`${field}: named in the edit sheet, with the saved value`, () => {
      sheet(EDITING);
      expect((find() as HTMLInputElement).value).toBe(value);
    });
  }
});

describe("P267 R1-2: a required field's name has no star, and the field is marked required", () => {
  for (const [field, role, name] of [
    ["Description", "textbox", "Description"],
    ["Amount", "spinbutton", "Amount (TTD)"],
  ] as const) {
    it(`${field}: named "${name}" exactly, and aria-required`, () => {
      sheet();
      const el = named(role, name);
      expect(el.getAttribute("aria-required"), `${field} is not marked required`).toBe("true");
    });
  }
  it("Date: aria-required (its name is pinned by getByLabelText, as a date input has no ARIA role; its star is pinned below)", () => {
    sheet();
    const date = screen.getByLabelText(/^Date/) as HTMLInputElement;
    expect(date.type).toBe("date");
    expect(date.getAttribute("aria-required")).toBe("true");
  });
  it("each visible star is hidden from assistive technology", () => {
    sheet();
    const labels = Array.from(document.querySelectorAll("label")).filter((l) => (l.textContent ?? "").includes("*"));
    expect(labels.length, "the stars are no longer shown").toBeGreaterThanOrEqual(3);
    for (const label of labels) {
      const stars = Array.from(label.querySelectorAll("*")).filter((el) => el.textContent?.trim() === "*");
      expect(stars.length, `"${label.textContent}": the star is not its own element`).toBe(1);
      expect(stars[0].getAttribute("aria-hidden"), `"${label.textContent}": the star is read aloud`).toBe("true");
    }
  });
  it("control: an optional field is not marked required", () => {
    sheet();
    expect(named("textbox", "Vendor").getAttribute("aria-required")).not.toBe("true");
    expect(named("combobox", "Category").getAttribute("aria-required")).not.toBe("true");
  });
});

describe("P267 R1-3: the rest of the sheet's fields are named", () => {
  it("Payment Method, Tags and Notes", () => {
    sheet();
    expect((named("combobox", "Payment Method") as HTMLSelectElement).tagName).toBe("SELECT");
    expect(named("textbox", "Tags").getAttribute("placeholder")).toBe("tag1, tag2, ...");
    expect(named("textbox", "Notes").tagName).toBe("TEXTAREA");
  });
  it("Project, Client and Service (the Link to Business Entity selects)", () => {
    sheet(null, LINKS);
    for (const [name, option] of [["Project", "Fit-out"], ["Client", "Ada Customer"], ["Service", "Install"]] as const) {
      const select = named("combobox", name);
      expect(within(select).getByRole("option", { name: option }), `${name} names another select`).toBeTruthy();
    }
  });
  it("the recurring frequency select is named once Recurring expense is ticked", () => {
    sheet();
    fireEvent.click(screen.getByRole("checkbox", { name: /Recurring expense/ }));
    const frequency = named("combobox", "Recurring frequency");
    expect(within(frequency).getByRole("option", { name: "Monthly" })).toBeTruthy();
  });
  /**
   * R2-2: every form control has a non-empty accessible name, as testing-library computes it: a control with an ARIA
   * role is found by getAllByRole(role, { name: /\S/ }); one with none (a date or file input) by getAllByLabelText,
   * whose label must hold text. An empty label or aria-label names nothing and fails.
   */
  function unnamedControls(): string[] {
    const named = new Set<Element>();
    for (const role of Object.keys(getRoles(document.body))) {
      for (const el of screen.queryAllByRole(role, { name: /\S/ })) named.add(el);
    }
    for (const el of screen.queryAllByLabelText(/\S/)) named.add(el);
    return Array.from(document.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea"))
      .filter((el) => !named.has(el))
      .map((el) => el.outerHTML.slice(0, 90));
  }
  for (const [state, open] of [
    ["the add sheet", () => sheet(null, LINKS)],
    ["the bill sheet (Due date)", () => render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} initialKind="bill" onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} {...LINKS} />)],
    ["the edit sheet", () => sheet(EDITING, LINKS)],
  ] as const) {
    it(`${state}: every form control has a non-empty accessible name (file inputs included)`, () => {
      open();
      const recurring = screen.queryByRole("checkbox", { name: /Recurring expense/ });
      if (recurring && !(recurring as HTMLInputElement).checked) fireEvent.click(recurring);
      expect(document.querySelectorAll("input[type=file]").length, "the receipt inputs are not in this sheet").toBeGreaterThan(0);
      expect(unnamedControls(), "fields with no name").toEqual([]);
    });
  }
  it("the sweep's own control: an empty label or an empty aria-label is reported as unnamed", () => {
    render(<form><label htmlFor="e1">{" "}</label><input id="e1" /><input aria-label="" /><label>Named <input /></label></form>);
    expect(unnamedControls()).toHaveLength(2);
  });
  it("Due date (the bill sheet) is named", () => {
    render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} initialKind="bill" onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
    expect((screen.getByLabelText(/^Due date/) as HTMLInputElement).type).toBe("date");
  });
});

describe("P267 R2-1: Date is validated like Description and Amount (it is marked required)", () => {
  const fill = () => {
    fireEvent.change(named("textbox", "Description"), { target: { value: "Printer toner" } });
    fireEvent.change(named("spinbutton", "Amount (TTD)"), { target: { value: "100" } });
  };
  const date = () => screen.getByLabelText(/^Date/) as HTMLInputElement;
  for (const [kind, button, saves] of [
    ["expense", "Add Expense", () => client.createExpense],
    ["bill", "Record bill", () => finance.createBill],
  ] as const) {
    it(`${kind}: with no date the "${button}" button is disabled and a click sends nothing`, async () => {
      render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} initialKind={kind} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
      fill();
      fireEvent.change(date(), { target: { value: "" } });
      const submit = screen.getByRole("button", { name: button });
      expect(isBlocked(submit), "an empty date can still be submitted").toBe(true);
      fireEvent.click(submit);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(saves(), "an empty date was sent (the server saves it as today)").not.toHaveBeenCalled();
    });
  }
  it("edit: clearing the date disables Update Expense", () => {
    sheet(EDITING);
    fireEvent.change(date(), { target: { value: "" } });
    expect(isBlocked(screen.getByRole("button", { name: "Update Expense" }))).toBe(true);
  });
  it("control: with a date (the sheet's default, today) and no Vendor or Category, the button is enabled", () => {
    sheet();
    fill();
    expect(date().value, "the sheet no longer defaults the date").not.toBe("");
    expect(named("textbox", "Vendor")).toHaveValue("");
    expect(isBlocked(screen.getByRole("button", { name: "Add Expense" }))).toBe(false);
  });
  it("control: Description and Amount still block on their own", () => {
    sheet();
    expect(isBlocked(screen.getByRole("button", { name: "Add Expense" })), "the button is enabled with nothing filled in").toBe(true);
    fireEvent.change(named("textbox", "Description"), { target: { value: "Printer toner" } });
    expect(isBlocked(screen.getByRole("button", { name: "Add Expense" }))).toBe(true);
  });
});

describe("P267 R3-1: a receipt's date is taken only when it is a plain date", () => {
  const DRIVE = "https://drive.google.com/file/d/abc/view";
  const date = () => screen.getByLabelText(/^Date/) as HTMLInputElement;
  const extractWith = async (issueDate: string) => {
    client.extractReceipt.mockResolvedValue(ok({ invoiceData: { total: 99, issueDate, lineItems: [{ description: "Toner" }] }, confidence: 0.9 }));
    fireEvent.click(screen.getAllByRole("button").find((b) => /Extract with AI/.test(b.textContent ?? ""))!);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  };
  const open = () => render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} prefill={{ receiptUrl: DRIVE }} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
  it('an ISO date with a time ("2026-03-12T00:00:00Z") fills Date with 2026-03-12', async () => {
    open();
    await extractWith("2026-03-12T00:00:00Z");
    expect(date().value).toBe("2026-03-12");
  });
  it('a non-ISO date ("12/03/2026") keeps the date the form had, and the sheet can still be saved', async () => {
    open();
    const before = date().value;
    expect(before, "the sheet no longer defaults the date").toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await extractWith("12/03/2026");
    expect(date().value, "the receipt's unreadable date replaced the form's").toBe(before);
    expect(isBlocked(screen.getByRole("button", { name: "Add Expense" }))).toBe(false);
  });
  for (const impossible of ["2026-02-30", "2026-13-01"]) {
    it(`R4-2: an impossible calendar date ("${impossible}") keeps the form's date`, async () => {
      open();
      const before = date().value;
      await extractWith(impossible);
      expect(date().value, "an impossible date replaced the form's").toBe(before);
      expect(isBlocked(screen.getByRole("button", { name: "Add Expense" }))).toBe(false);
    });
    it(`R4-2: "${impossible}" with Date cleared: Date stays empty, Save stays blocked, and nothing is sent`, async () => {
      open();
      fireEvent.change(named("textbox", "Description"), { target: { value: "Toner" } });
      fireEvent.change(date(), { target: { value: "" } });
      await extractWith(impossible);
      expect(isBlocked(screen.getByRole("button", { name: "Add Expense" })), "an impossible date counted as a date").toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Add Expense" }));
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      expect(client.createExpense, "an impossible date was sent").not.toHaveBeenCalled();
    });
  }
  it("a non-ISO date when Date was cleared: Date stays empty and the button stays disabled (no hidden value passes the check)", async () => {
    open();
    fireEvent.change(date(), { target: { value: "" } });
    await extractWith("12/03/2026");
    expect(date().value).toBe("");
    expect(isBlocked(screen.getByRole("button", { name: "Add Expense" })), "an unreadable date counted as filled in").toBe(true);
  });
});

describe("P267 R3-2: why the button is disabled is said beside it", () => {
  const button = () => screen.getByRole("button", { name: "Add Expense" });
  const description = () => {
    const ids = (button().getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    return ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ").trim();
  };
  it("with Date empty (Description and Amount filled), the button's description names Date only", () => {
    sheet();
    fireEvent.change(named("textbox", "Description"), { target: { value: "Printer toner" } });
    fireEvent.change(named("spinbutton", "Amount (TTD)"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: "" } });
    fireEvent.blur(screen.getByLabelText(/^Date/)); // R14-2: the status speaks of the date as left
    expect(isBlocked(button())).toBe(true);
    expect(description(), "the button does not say what is missing").toMatch(/Date/);
    expect(description()).not.toMatch(/Description|Amount/);
  });
  it("with nothing filled in, it names Description and Amount (Date has its default)", () => {
    sheet();
    expect(description()).toMatch(/Description/);
    expect(description()).toMatch(/Amount/);
    expect(description()).not.toMatch(/Date/);
  });
  it("control: with every required field filled, nothing is said as missing", () => {
    sheet();
    fireEvent.change(named("textbox", "Description"), { target: { value: "Printer toner" } });
    fireEvent.change(named("spinbutton", "Amount (TTD)"), { target: { value: "100" } });
    expect(isBlocked(button())).toBe(false);
    expect(description()).not.toMatch(/Description|Amount|Date/);
  });
  it('the form says once what the star means ("* = required")', () => {
    sheet();
    expect(screen.getAllByText(/\* = required/)).toHaveLength(1);
  });
});

describe("P267 R4-1: a blocked Save stays focusable, says why, and sends nothing", () => {
  const save = () => screen.getByRole("button", { name: "Add Expense" });
  const fill = () => {
    fireEvent.change(named("textbox", "Description"), { target: { value: "Printer toner" } });
    fireEvent.change(named("spinbutton", "Amount (TTD)"), { target: { value: "100" } });
  };
  it("with Date empty, Save takes focus and its description (read on focus) names Date", () => {
    sheet();
    fill();
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: "" } });
    fireEvent.blur(screen.getByLabelText(/^Date/)); // R14-2: the status speaks of the date as left
    expect(save().hasAttribute("disabled"), "a natively disabled Save is skipped by Tab and its description never heard").toBe(false);
    expect(save().getAttribute("aria-disabled")).toBe("true");
    save().focus();
    expect(document.activeElement, "Save cannot take focus").toBe(save());
    const ids = (save().getAttribute("aria-describedby") ?? "").split(/\s+/).filter(Boolean);
    expect(ids.map((id) => document.getElementById(id)?.textContent ?? "").join(" ")).toMatch(/Date/);
  });
  it("activating the blocked Save sends nothing (submit() refuses; a native button turns Enter and Space into this click)", async () => {
    sheet();
    fill();
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: "" } });
    save().focus();
    fireEvent.click(save());
    fireEvent.click(save());
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(client.createExpense, "a blocked Save sent the expense").not.toHaveBeenCalled();
  });
  it("the hint is a polite status (its changes are announced), and it keeps its visible text", () => {
    sheet();
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live") ?? "polite").toBe("polite");
    expect(status.textContent).toMatch(/Still needed: Description, Amount/);
    fill();
    expect(screen.getByRole("status").textContent, "the hint still names filled fields").not.toMatch(/Description|Amount|Date/);
  });
  it("filling the last field removes the hint, unblocks Save, and Save sends", async () => {
    client.createExpense.mockResolvedValue(ok({ id: "exp_new" }));
    sheet();
    fill();
    expect(isBlocked(save())).toBe(false);
    expect(save().getAttribute("aria-describedby"), "the button still points at a hint").toBeNull();
    fireEvent.click(save());
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(client.createExpense).toHaveBeenCalledTimes(1);
  });
});

describe("P267 R5-1: a press on the blocked Save takes no flight", () => {
  it("Close and Cancel are never disabled, aria-busy is never set, and focus stays on Save", async () => {
    sheet();
    // the sheet focuses its panel in a frame after it opens; let that happen before Save is focused
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    fireEvent.change(named("textbox", "Description"), { target: { value: "Printer toner" } });
    fireEvent.change(named("spinbutton", "Amount (TTD)"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText(/^Date/), { target: { value: "" } });
    const save = screen.getByRole("button", { name: "Add Expense" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const close = screen.getByRole("button", { name: "Close" });
    const seen: string[] = [];
    const watch = new MutationObserver((records) => {
      for (const r of records) {
        const el = r.target as HTMLElement;
        if (r.attributeName === "disabled" && el.hasAttribute("disabled")) seen.push(`${el.textContent?.trim() || el.getAttribute("aria-label")} disabled`);
        if (r.attributeName === "aria-busy" && el.getAttribute("aria-busy") === "true") seen.push("Save aria-busy");
      }
    });
    for (const el of [save, cancel, close]) watch.observe(el, { attributes: true, attributeFilter: ["disabled", "aria-busy"] });
    save.focus();
    fireEvent.click(save);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    watch.disconnect();
    expect(seen, "the blocked press took a flight for a render").toEqual([]);
    expect(document.activeElement, "focus left the blocked Save").toBe(save);
    expect(client.createExpense).not.toHaveBeenCalled();
  });
});

describe("P267 R5-2: a prefilled impossible date is not held", () => {
  const open = (date: string) =>
    render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} prefill={{ date, description: "Toner", amount: 99 }} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
  const date = () => screen.getByLabelText(/^Date/) as HTMLInputElement;
  it('a prefill of "2026-02-30" starts on a real day, so Save is not blocked by an empty-looking Date', () => {
    open("2026-02-30");
    expect(date().value, "the impossible date is held (the input shows it as empty)").toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(isBlocked(screen.getByRole("button", { name: "Add Expense" })), "Save is blocked by a date the form invented").toBe(false);
  });
  it('control: a real prefill date ("2026-03-12") is kept', () => {
    open("2026-03-12");
    expect(date().value).toBe("2026-03-12");
  });
});

describe("P267 R6-1: an impossible prefill date starts on today, never a rolled-over day", () => {
  // 02:00 UTC on 15 June is still 14 June in the test business's zone (America/Port_of_Spain, UTC-4).
  const NOW = new Date("2026-06-15T02:00:00Z");
  const TODAY_IN_ZONE = "2026-06-14";
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
  afterEach(() => { vi.useRealTimers(); });
  const open = (date: string, receiptUrl?: string) =>
    render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} prefill={{ date, description: "Toner", amount: 99, receiptUrl }} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
  const date = () => screen.getByLabelText(/^Date/) as HTMLInputElement;
  // R6 (second review): "12/03/2026" (no ISO date at all) was read by new Date as 3 December: the same fallback.
  for (const impossible of ["2026-02-30", "2026-02-31", "2026-04-31", "2026-02-29", "12/03/2026", "March 12",
    // R7-1: an impossible day inside a full timestamp; R7-3: a time outside the day
    "2026-02-30T10:00:00Z", "2026-04-31T23:00:00-04:00", "2026-03-12T24:00:00Z", "2026-03-12T10:60:00Z", "2026-03-12Tjunk"]) {
    it(`a prefill of "${impossible}" starts on today in the business's zone (${TODAY_IN_ZONE}), not a rolled-over day`, () => {
      open(impossible);
      expect(date().value, "an impossible date became a different, plausible one").toBe(TODAY_IN_ZONE);
    });
  }
  it('control: a real prefill date ("2026-03-12") is kept as it is', () => {
    open("2026-03-12");
    expect(date().value).toBe("2026-03-12");
  });
  it("control: a full date-time prefill is read as an instant, in the business's zone", () => {
    open("2026-03-12T02:30:00Z"); // 22:30 on 11 March in Port of Spain
    expect(date().value).toBe("2026-03-11");
  });
  // R7-5: the form starts on a real day that is not today, so "the form's date kept" cannot pass as "today".
  const DRIVE = "https://drive.google.com/file/d/abc/view";
  const extract = async (issueDate: string) => {
    client.extractReceipt.mockResolvedValue(ok({ invoiceData: { total: 99, issueDate, lineItems: [{ description: "Toner" }] }, confidence: 0.9 }));
    fireEvent.click(screen.getAllByRole("button").find((b) => /Extract with AI/.test(b.textContent ?? ""))!);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  };
  for (const bad of ["2026-02-30", "2026-02-30T10:00:00Z", "2026-03-12Tjunk", "2026-03-12T24:00:00Z", "12/03/2026", "2026-03-12T10:00:00+25:00"]) {
    it(`R7-4: a receipt's issueDate "${bad}" leaves the form's date (2026-03-10) as it was`, async () => {
      open("2026-03-10", DRIVE);
      await extract(bad);
      expect(date().value, "an unreadable receipt date replaced the form's").toBe("2026-03-10");
    });
  }
  for (const [good, day] of [["2026-03-12", "2026-03-12"], ["2026-03-12T23:30:00-04:00", "2026-03-12"], ["2026-03-12T02:30:00Z", "2026-03-12"], ["2026-03-12T08:15", "2026-03-12"]] as const) {
    it(`R7-4: a receipt's issueDate "${good}" is a document date: its written date part (${day})`, async () => {
      open("2026-03-10", DRIVE);
      await extract(good);
      expect(date().value).toBe(day);
    });
  }
});

describe("P267 R7-2: a prefill timestamp with no zone keeps its written date, wherever the device is", () => {
  const original = process.env.TZ;
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-06-15T02:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); process.env.TZ = original; });
  const open = (date: string) =>
    render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} prefill={{ date, description: "Toner", amount: 99 }} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
  for (const tz of ["UTC", "Asia/Tokyo", "America/Los_Angeles"]) {
    it(`"2026-11-05T22:00:00" with the device in ${tz}: 2026-11-05`, () => {
      process.env.TZ = tz;
      open("2026-11-05T22:00:00");
      expect((screen.getByLabelText(/^Date/) as HTMLInputElement).value, `the device's zone (${tz}) moved the written day`).toBe("2026-11-05");
    });
  }
  it("control: a timestamp with a zone is an instant, read in the business's zone, whatever the device's zone", () => {
    process.env.TZ = "Asia/Tokyo";
    open("2026-03-12T02:30:00Z"); // 22:30 on 11 March in Port of Spain
    expect((screen.getByLabelText(/^Date/) as HTMLInputElement).value).toBe("2026-03-11");
  });
});

describe("P267 R8: the forms real data carries, read strictly, at every bound", () => {
  // 02:00 UTC on 15 June: 14 June in Port of Spain (UTC-4), 15 June in Kiritimati (UTC+14).
  const NOW = new Date("2026-06-15T02:00:00Z");
  const originalTz = process.env.TZ;
  beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); ws.tz = "America/Port_of_Spain"; });
  afterEach(() => { vi.useRealTimers(); ws.tz = "America/Port_of_Spain"; process.env.TZ = originalTz; });
  const date = () => screen.getByLabelText(/^Date/) as HTMLInputElement;
  const prefilled = (value: string) => {
    render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} prefill={{ date: value, description: "Toner", amount: 99, receiptUrl: "https://drive.google.com/file/d/abc/view" }} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
    return date().value;
  };
  const fromReceipt = async (issueDate: string) => {
    render(<ExpenseFormSideSheet businessId="biz_A" categories={CATS as never} editingExpense={null} prefill={{ date: "2026-03-10", description: "Toner", amount: 99, receiptUrl: "https://drive.google.com/file/d/abc/view" }} onClose={vi.fn()} onSaved={vi.fn()} isCurrentBusiness={() => true} />);
    client.extractReceipt.mockResolvedValue(ok({ invoiceData: { total: 99, issueDate, lineItems: [{ description: "Toner" }] }, confidence: 0.9 }));
    fireEvent.click(screen.getAllByRole("button").find((b) => /Extract with AI/.test(b.textContent ?? ""))!);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    return date().value;
  };
  const TODAY = "2026-06-14";

  // R8-2: accepted, and read correctly (prefill: a zoned value is the business's day of the instant)
  for (const [value, day] of [
    ["2026-11-05T02:30:00+0400", "2026-11-04"], // 22:30Z on the 4th: 18:30 on the 4th in Port of Spain
    ["2026-11-05T02:30:00+04:00", "2026-11-04"],
    ["2026-11-05T02:30:00.123456Z", "2026-11-04"],
    ["2026-11-05T10:00:00.1Z", "2026-11-05"],
    ["2026-11-05T10:00:00.123Z", "2026-11-05"],
    ["2026-11-05T10:00:00.123456789Z", "2026-11-05"],
    ["2026-11-05t10:00:00z", "2026-11-05"],
    ["2026-11-05T10:00:00Z", "2026-11-05"],
    ["2026-11-05 10:00:00", "2026-11-05"], // zone-less: the written date
    ["2028-02-29", "2028-02-29"],
    ["2028-02-29T10:00", "2028-02-29"],
  ] as const) {
    it(`prefill "${value}" is accepted: ${day}`, () => {
      // R13 (D-340): a 2028 day is within a year of 1 December 2027 (no 29 February lies within a year of NOW)
      if (value.startsWith("2028")) vi.setSystemTime(new Date("2027-12-01T12:00:00Z"));
      expect(prefilled(value)).toBe(day);
    });
  }
  // R8-1, R8-2 bounds, item 5's exact values and whitespace: refused, so today
  for (const value of [
    "2026-03-12T10:00:60Z", "2026-11-05T23:59:60Z", "2026-11-05T24:00:00Z", "2026-11-05T23:60:00Z", "2026-02-29T00:00Z",
    "2026-11-05T10:00:00+24:00", "2026-11-05T10:00:00+2400", "2026-11-05T10:00:00+04:60", "2026-11-05T10:00:00.1234567890Z",
    " 2026-11-05", "2026-11-05 ", "\t2026-11-05", "2026-11-05\n", "2026-11-05T10:00:00Z ",
  ]) {
    it(`prefill ${JSON.stringify(value)} is refused: today (${TODAY})`, () => {
      expect(prefilled(value)).toBe(TODAY);
    });
  }
  // the receipt: a document date (its written date part) when it reads; otherwise the form's 2026-03-10 is kept
  for (const [issueDate, expected] of [
    ["2026-03-12T10:00:00+0400", "2026-03-12"],
    ["2026-03-12 08:15", "2026-03-12"],
    ["2026-03-12t08:15z", "2026-03-12"],
    ["2026-03-12T10:00:00+04:60", "2026-03-10"],
    ["2026-03-12T25:00Z", "2026-03-10"],
    ["2026-03-12T10:00:60Z", "2026-03-10"],
    [" 2026-03-12", "2026-03-10"],
    ["2026-03-12\n", "2026-03-10"],
  ] as const) {
    it(`receipt issueDate ${JSON.stringify(issueDate)}: ${expected}`, async () => {
      expect(await fromReceipt(issueDate)).toBe(expected);
    });
  }
  it("item 4: a zone-less 2026-11-05T02:00 with the device in Asia/Tokyo keeps 2026-11-05", () => {
    process.env.TZ = "Asia/Tokyo";
    expect(prefilled("2026-11-05T02:00")).toBe("2026-11-05");
  });
  describe("item 6: a UTC+14 business zone (Pacific/Kiritimati)", () => {
    beforeEach(() => { ws.tz = "Pacific/Kiritimati"; });
    it("today is the business's day: 2026-06-15 (UTC is still the 15th at 02:00; Port of Spain is the 14th)", () => {
      expect(prefilled("not a date")).toBe("2026-06-15");
    });
    it('"2026-11-05T10:00Z" is 00:00 on the 6th in Kiritimati: 2026-11-06', () => {
      expect(prefilled("2026-11-05T10:00Z")).toBe("2026-11-06");
    });
    it('"2026-12-31T23:59:59.999-12:00" is 01:59 on 2 January in Kiritimati: 2027-01-02', () => {
      expect(prefilled("2026-12-31T23:59:59.999-12:00")).toBe("2027-01-02");
    });
  });
  // R9 (review B of R8): the zone's minutes, the two-digit year mapping, and a space-separated value with a zone.
  describe("R9-1: a zone's minutes move the instant (expected days checked with Intl)", () => {
    for (const [value, zone, day, why] of [
      ["2026-11-05T09:15:00+05:30", "America/Port_of_Spain", "2026-11-04", "03:45Z: 23:45 on the 4th (with +05:00, 04:15Z, the 5th)"],
      ["2026-11-05T00:45:00-03:30", "America/Port_of_Spain", "2026-11-05", "04:15Z: 00:15 on the 5th (with -03:00, 03:45Z, the 4th)"],
      ["2026-11-05T00:45:00-03:30", "Pacific/Kiritimati", "2026-11-05", "04:15Z: 18:15 on the 5th"],
      ["2026-11-05T23:00:00-03:30", "America/Port_of_Spain", "2026-11-05", "02:30Z on the 6th: 22:30 on the 5th"],
      ["2026-11-05T23:00:00-03:30", "Pacific/Kiritimati", "2026-11-06", "02:30Z on the 6th: 16:30 on the 6th"],
      ["2026-11-05T09:30:00+05:45", "America/Port_of_Spain", "2026-11-04", "03:45Z: 23:45 on the 4th (with +05:00, 04:30Z, the 5th)"],
      ["2026-11-05T09:30:00+0545", "America/Port_of_Spain", "2026-11-04", "the same, without the colon"],
    ] as const) {
      it(`"${value}" in ${zone}: ${day} (${why})`, () => {
        ws.tz = zone;
        expect(prefilled(value)).toBe(day);
      });
    }
  });
  // R12 (D-338, the owner: expense dates from 1900): a year below 100 was R9-3's case for the two-digit mapping
  // (Date.UTC maps 0-99 to 1900-1999); such a year is now refused, so the mapping would show as an accepted 19xx day.
  describe("R9-3 / R12: a year below 100 is refused, never mapped to 19xx", () => {
    it('"0099-01-01T12:00Z" in Port of Spain is refused: today (mapped to 1999 it would be accepted)', () => {
      expect(prefilled("0099-01-01T12:00Z")).toBe(TODAY);
    });
    it('"0001-03-01T12:00:00+01:00" in Port of Spain is refused: today', () => {
      expect(prefilled("0001-03-01T12:00:00+01:00")).toBe(TODAY);
    });
    it('a zone-less "0099-01-01" is refused: today', () => {
      expect(prefilled("0099-01-01")).toBe(TODAY);
    });
  });
  describe("R9-4: a space-separated value with a zone is an instant (only the zone-less space form is read as written)", () => {
    it('"2026-11-05 02:30:00+04:00" in Port of Spain (22:30Z on the 4th: 18:30) is 2026-11-04', () => {
      expect(prefilled("2026-11-05 02:30:00+04:00")).toBe("2026-11-04");
    });
    it('"2026-11-05 02:30:00+04:00" in Kiritimati (12:30 on the 5th) is 2026-11-05', () => {
      ws.tz = "Pacific/Kiritimati";
      expect(prefilled("2026-11-05 02:30:00+04:00")).toBe("2026-11-05");
    });
  });

  // R10 (both reviews of R9)
  describe("R10-1: the leap-day base", () => {
    // R13 (D-340): within a year of 1 December 2027, so 29 February 2028 is an allowed day
    beforeEach(() => { vi.setSystemTime(new Date("2027-12-01T12:00:00Z")); });
    it('"2028-02-29T10:00:00Z" in Port of Spain (06:00 that day) is 2028-02-29, not 1 March', () => {
      expect(prefilled("2028-02-29T10:00:00Z")).toBe("2028-02-29");
    });
    it('"2028-02-29T23:30:00-04:00" in Kiritimati (17:30 on 1 March) is 2028-03-01', () => {
      ws.tz = "Pacific/Kiritimati";
      expect(prefilled("2028-02-29T23:30:00-04:00")).toBe("2028-03-01");
    });
  });
  describe("R10-2 / R12: the seconds move the instant (a business zone's offset can be whole seconds, also from 1900)", () => {
    // R12 (D-338): Port of Spain's local mean time (-4:24:25) ended before 1900, so the 1890 case is out of range; Monrovia
    // kept -0:44:30 until 1972
    it('"1960-01-01T00:44:40Z" in Africa/Monrovia (-0:44:30: 00:00:10 on 1 January) is 1960-01-01', () => {
      ws.tz = "Africa/Monrovia";
      expect(prefilled("1960-01-01T00:44:40Z"), "the seconds were dropped (00:44:00Z is 23:59:30 on 31 December)").toBe("1960-01-01");
    });
  });
  describe("R10-3 / R12 (D-338) / R13 (D-340): the accepted range is from 1900-01-01, for the written date and for a zoned instant's day", () => {
    for (const [value, zone] of [
      ["0000-06-15", "America/Port_of_Spain"],
      ["0000-06-15T12:00", "America/Port_of_Spain"],
      ["0000-06-15T12:00Z", "America/Port_of_Spain"],
      ["0001-01-01T00:30:00+01:00", "America/Port_of_Spain"], // 0000-12-31T23:30Z: a day in year 0
      ["1899-12-31", "America/Port_of_Spain"],
      ["1899-12-31T12:00", "America/Port_of_Spain"],
      ["1899-12-31T12:00Z", "America/Port_of_Spain"],
      ["1900-01-01T02:00:00Z", "America/Port_of_Spain"], // 22:00 on 31 December 1899 in Port of Spain
      ["9999-12-31T23:00Z", "Pacific/Kiritimati"], // 13:00 on 10000-01-01
    ] as const) {
      it(`prefill "${value}" in ${zone} is refused: today`, () => {
        ws.tz = zone;
        expect(prefilled(value)).toBe(zone === "Pacific/Kiritimati" ? "2026-06-15" : TODAY);
      });
    }
    it('control: "1900-01-01T12:00Z" in Port of Spain stays as its day; R13 (D-340): "9999-12-31T12:00Z" is now refused: today', () => {
      expect(prefilled("1900-01-01T12:00Z")).toBe("1900-01-01");
      cleanup();
      expect(prefilled("9999-12-31T12:00Z")).toBe(TODAY);
    });
    it('the receipt "0000-06-15" keeps the form\'s date', async () => {
      expect(await fromReceipt("0000-06-15")).toBe("2026-03-10");
    });
    it('R12: the receipt "1899-12-31" keeps the form\'s date', async () => {
      expect(await fromReceipt("1899-12-31")).toBe("2026-03-10");
    });
  });
  describe("R10-4: the edit sheet keeps an unreadable saved date as it is, and says so; Save waits for a date", () => {
    const edit = (dateValue: string) => {
      sheet({ ...EDITING, date: dateValue } as Expense);
      return date().value;
    };
    for (const stored of ["0000-06-15T00:00:00.000Z", "1899-12-31T00:00:00.000Z", "2026-02-30", "2026-10-15Tjunk"]) {
      it(`saved "${stored}": kept (the sheet names it), the input is empty, Save is blocked with "Still needed: Date"`, () => {
        expect(edit(stored)).toBe("");
        expect(screen.getByText(new RegExp(`The saved date "${stored.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}" could not be read`)), "the saved date was not kept as stored").toBeTruthy();
        expect(isBlocked(screen.getByRole("button", { name: "Update Expense" }))).toBe(true);
        expect(screen.getByRole("status").textContent).toMatch(/Still needed: Date/);
        expect(date().getAttribute("aria-describedby") ?? "", "the note is not tied to the date input").not.toBe("");
      });
    }
    it("control: a readable saved date says nothing of the kind", () => {
      edit("2026-10-15T00:00:00.000Z");
      expect(screen.queryByText(/could not be read/)).toBeNull();
    });
  });
  // R11 (both reviews of R10)
  describe("R11: what the sheet says about a date it cannot use", () => {
    const edit = (dateValue: string) => { sheet({ ...EDITING, date: dateValue } as Expense); return date(); };
    const add = () => { sheet(); return date(); };
    const SAVED = /The saved date ".*" could not be read/;
    const RANGE = /The date could not be read/;
    const FLOOR = "Choose a date from 1900 onward.";
    const LATEST_DAY_NOTE = "Choose a date within the next year.";
    /** R13 (M1): a typed date is judged once the field is left. */
    const type = (input: HTMLInputElement, value: string) => { fireEvent.change(input, { target: { value } }); fireEvent.blur(input); };
    const save = () => screen.getByRole("button", { name: /^(Add|Update) Expense$/ });
    it("A1 / R12 (D-338) / R13 (D-340): the date input holds only 1900-01-01 to today plus one year (min and max)", () => {
      const input = add();
      expect([input.getAttribute("min"), input.getAttribute("max")]).toEqual(["1900-01-01", "2027-06-14"]);
    });
    it('R12 (D-338): a typed date before 1900 says "Choose a date from 1900 onward.", the input is invalid, Save is blocked', () => {
      const input = add();
      type(input, "1899-12-31");
      expect(screen.getByText(FLOOR)).toBeTruthy();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(isBlocked(save())).toBe(true);
    });
    it("R12-2c: a date at the floor (where a browser clamps a typed year below it) shows no error and is shown", () => {
      const input = add();
      fireEvent.change(input, { target: { value: "1900-01-05" } });
      expect(input.value).toBe("1900-01-05");
      expect(screen.queryByText(FLOOR)).toBeNull();
      expect(screen.queryByText(RANGE)).toBeNull();
      expect(input.getAttribute("aria-invalid")).toBeNull();
    });
    it('R12-2b: while the browser holds a date it cannot finish (validity.badInput), the sheet says "Finish the date (day, month and 4-digit year)."', () => {
      const input = add();
      // Chromium, with max set, restarts the year field on a fifth digit: the value is "" and badInput is true
      Object.defineProperty(input, "validity", { configurable: true, get: () => ({ badInput: true, valid: false }) });
      fireEvent.change(input, { target: { value: "" } });
      fireEvent.input(input);
      // R13 (M1): said once the field is left
      expect(screen.queryByText(/Finish the date/), "the note showed while the date was being typed").toBeNull();
      fireEvent.blur(input);
      expect(screen.getByText("Finish the date (day, month and 4-digit year).")).toBeTruthy();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(isBlocked(save())).toBe(true);
      // and once it can be finished, on blur too, it goes
      Object.defineProperty(input, "validity", { configurable: true, get: () => ({ badInput: false, valid: true }) });
      fireEvent.change(input, { target: { value: "2026-10-16" } });
      fireEvent.blur(input);
      expect(screen.queryByText(/Finish the date/)).toBeNull();
    });
    it("R12-2b: leaving the field (blur) with a date the browser cannot finish names it, with no input event first", () => {
      const input = add();
      Object.defineProperty(input, "validity", { configurable: true, get: () => ({ badInput: true, valid: false }) });
      fireEvent.blur(input);
      expect(screen.getByText("Finish the date (day, month and 4-digit year).")).toBeTruthy();
    });
    it("R12-3: the live region is always there (empty with no note), so a note that appears in it is announced", () => {
      const input = add();
      const region = input.parentElement!.querySelector('[aria-live="polite"]');
      expect(region, "no live region while there is no note").not.toBeNull();
      expect(region!.textContent).toBe("");
      expect(input.getAttribute("aria-describedby")).toBeNull();
      type(input, "1899-12-31");
      expect(input.parentElement!.querySelector('[aria-live="polite"]'), "the live region was replaced").toBe(region);
      expect(region!.textContent).toBe(FLOOR);
    });
    it("A1 / N2 / R13 (D-340): a typed 10000-01-01 in Add: the ceiling is said, the input is invalid, Save is blocked", () => {
      const input = add();
      type(input, "10000-01-01");
      // R12-2a: jsdom keeps the five-digit year; Chromium does not (with max set, its year field restarts on a fifth digit:
      // that case is R12-2b's badInput), so this pins the sheet's own handling of a value it is given
      expect(input.value, "jsdom kept the five-digit year").toBe("10000-01-01");
      expect(screen.getByText(LATEST_DAY_NOTE)).toBeTruthy();
      expect(screen.queryByText(SAVED), "a typed date was called a saved one").toBeNull();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(isBlocked(save())).toBe(true);
    });
    it("A1 / R13 (D-340): a typed 10000-01-01 in Edit (over a readable saved date): the ceiling is said, not the saved-date note", () => {
      const input = edit("2026-10-15T00:00:00.000Z");
      type(input, "10000-01-01");
      expect(screen.getByText(LATEST_DAY_NOTE)).toBeTruthy();
      expect(screen.queryByText(RANGE)).toBeNull();
      expect(screen.queryByText(SAVED)).toBeNull();
      expect(isBlocked(save())).toBe(true);
    });
    it("A1 / N2: a stored 10000-01-01 in Edit: the saved-date note, though the input shows it", () => {
      const input = edit("10000-01-01");
      expect(input.value, "the input shows the five-digit year").toBe("10000-01-01");
      expect(screen.getByText(/The saved date "10000-01-01" could not be read as a day from 1900-01-01 to 2027-06-14/)).toBeTruthy();
      expect(isBlocked(save())).toBe(true);
    });
    it("A1: once the stored date is changed for a readable one, the saved-date note goes, and Save can be pressed", () => {
      const input = edit("2026-10-15Tjunk");
      expect(screen.getByText(SAVED)).toBeTruthy();
      fireEvent.change(input, { target: { value: "2026-10-16" } });
      expect(screen.queryByText(SAVED)).toBeNull();
      expect(input.getAttribute("aria-invalid")).toBeNull();
      expect(isBlocked(save())).toBe(false);
    });
    it('A2: a stored "+010000-01" is not a date (the PLAIN_DATE check holds): kept, named, Save blocked', () => {
      edit("+010000-01");
      expect(screen.getByText(/The saved date "\+010000-01" could not be read/)).toBeTruthy();
      expect(isBlocked(save())).toBe(true);
    });
    it("N1: while the note shows, the date input is aria-invalid and the note is a polite live region tied to it", () => {
      const input = edit("2026-10-15Tjunk");
      const note = screen.getByText(SAVED);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(note.getAttribute("aria-live")).toBe("polite");
      expect(input.getAttribute("aria-describedby")).toBe(note.id);
    });
    it("M1: an empty date shows no note (Add, cleared; Edit, nothing stored)", () => {
      const input = add();
      fireEvent.change(input, { target: { value: "" } });
      expect(screen.queryByText(/could not be read/)).toBeNull();
      expect(input.getAttribute("aria-invalid")).toBeNull();
      cleanup();
      edit("");
      expect(screen.queryByText(/could not be read/)).toBeNull();
    });
    it("A5: a readable date (Add, and a readable saved one) has no aria-describedby and no aria-invalid", () => {
      const a = add();
      expect(a.getAttribute("aria-describedby")).toBeNull();
      expect(a.getAttribute("aria-invalid")).toBeNull();
      cleanup();
      const e = edit("2026-10-15T00:00:00.000Z");
      expect(e.getAttribute("aria-describedby")).toBeNull();
      expect(e.getAttribute("aria-invalid")).toBeNull();
    });
    it("N3: a 5,000-character saved value is echoed as its first 40 characters and an ellipsis", () => {
      const long = `2026-10-15T${"x".repeat(5000)}`;
      edit(long);
      const note = screen.getByText(SAVED);
      expect(note.textContent).toContain(`"${long.slice(0, 40)}…"`);
      expect(note.textContent!.length, "the whole value was echoed").toBeLessThan(200);
    });
    it("R12-4: the 40-character cut is by code point: an emoji at position 40 is kept whole", () => {
      edit(`${"x".repeat(39)}😀tail`);
      const note = screen.getByText(SAVED);
      expect(note.textContent).toContain(`"${"x".repeat(39)}😀…"`);
      expect(note.textContent, "a surrogate was cut in half").not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
    });
    it("R12-5: control and format characters and line separators are stripped from the echo (NUL, newline, LRM, RLM, ALM, ZWSP, U+2028, U+2029)", () => {
      edit("2026-10-15\u0000\n\u200E\u200F\u061C\u200Bjunk\u2028\u2029x");
      const note = screen.getByText(SAVED);
      expect(note.textContent).toContain('"2026-10-15junkx"');
    });
    it("A7: bidi control characters are stripped from the echoed value", () => {
      edit("\u202E2026-10-15\u2066junk\u2069\u202A\u202C");
      const note = screen.getByText(SAVED);
      expect(note.textContent).toContain('"2026-10-15junk"');
      expect(note.textContent, "a bidi control was echoed").not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
    });
  });
  describe("R11: the reading's remaining bounds, and the business zone", () => {
    it('A3: a fraction after hh:mm ("2026-11-05T10:00.5Z") is refused: today', () => {
      expect(prefilled("2026-11-05T10:00.5Z")).toBe(TODAY);
    });
    it('A4: an empty fraction ("2026-11-05T10:00:00.Z") is refused: today', () => {
      expect(prefilled("2026-11-05T10:00:00.Z")).toBe(TODAY);
    });
    it("M2: a sheet for A, with the stored business pointing elsewhere (B, Kiritimati), reads a zoned prefill in A's zone, not B's", () => {
      // the workspace caches B (UTC+14); the sheet is A's, whose zone the cache does not hold, so Trinidad's
      ws.bid = "biz_B";
      ws.tz = "Pacific/Kiritimati";
      // 10:00Z on the 5th: 06:00 on the 5th in Port of Spain, 00:00 on the 6th in Kiritimati
      expect(prefilled("2026-11-05T10:00Z")).toBe("2026-11-05");
    });
    it("A6: dayInZone writes a year below 1000 with four digits (the detail page reads stored instants with it)", () => {
      expect(dayInZone(new Date(Date.UTC(2000, 5, 15, 12)), "UTC")).toBe("2000-06-15");
      const y99 = new Date(Date.UTC(2000, 5, 15, 12));
      y99.setUTCFullYear(99);
      expect(dayInZone(y99, "UTC")).toBe("0099-06-15");
    });
  });

  describe("R10-5: the zone offset's upper bound is accepted", () => {
    for (const [value, day] of [
      ["2026-11-05T23:59:00+23:59", "2026-11-04"], // 00:00Z on the 5th: 20:00 on the 4th in Port of Spain
      ["2026-11-05T00:00:00-23:59", "2026-11-05"], // 23:59Z on the 5th: 19:59 on the 5th
    ] as const) {
      it(`"${value}" is accepted: ${day}`, () => {
        expect(prefilled(value)).toBe(day);
      });
    }
  });

  // R13 (the owner's D-340): today in Port of Spain is 2026-06-14, so the latest expense date is 2027-06-14
  describe("R13 (D-340): the latest expense date is today plus one year in the business's zone, inclusive", () => {
    const LATEST_DAY = "2027-06-14";
    const LATER = "2027-06-15";
    const LATEST_DAY_NOTE = "Choose a date within the next year.";
    const save = () => screen.getByRole("button", { name: /^(Add|Update) Expense$/ });
    const hint = () => screen.getByRole("status").textContent ?? "";
    const typed = (value: string) => {
      sheet();
      const input = date();
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
      return input;
    };
    it("the date input's max is that day, in the business's zone (Kiritimati's today is 2026-06-15)", () => {
      sheet();
      expect(date().getAttribute("max")).toBe(LATEST_DAY);
      cleanup();
      ws.tz = "Pacific/Kiritimati";
      sheet();
      expect(date().getAttribute("max")).toBe("2027-06-15");
    });
    it("typed: the day at the ceiling is accepted (no note, not invalid, Save not held for Date)", () => {
      const input = typed(LATEST_DAY);
      expect(input.value).toBe(LATEST_DAY);
      expect(screen.queryByText(LATEST_DAY_NOTE)).toBeNull();
      expect(input.getAttribute("aria-invalid")).toBeNull();
      expect(hint()).not.toMatch(/Still needed:.*Date/);
    });
    it('typed: the day after is refused: "Choose a date within the next year.", invalid, Save held for Date', () => {
      const input = typed(LATER);
      expect(screen.getByText(LATEST_DAY_NOTE)).toBeTruthy();
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(input.getAttribute("aria-describedby")).toBe(screen.getByText(LATEST_DAY_NOTE).id);
      expect(isBlocked(save())).toBe(true);
      expect(hint()).toMatch(/Still needed:.*Date/);
    });
    it("R14-1 (tenancy): a sheet for A, with the stored business B in a zone a day ahead (Kiritimati): the ceiling is A's day plus a year", () => {
      // the workspace caches B (UTC+14, where it is already 2026-06-15); the sheet is A's (Trinidad: 2026-06-14)
      ws.bid = "biz_B";
      ws.tz = "Pacific/Kiritimati";
      const input = typed("2027-06-15");
      expect(input.getAttribute("max"), "the ceiling was read in the stored business's zone").toBe("2027-06-14");
      expect(screen.getByText(LATEST_DAY_NOTE), "B's ceiling let A's day after the ceiling through").toBeTruthy();
      expect(isBlocked(save())).toBe(true);
    });
    it("the ceiling follows the business zone: in Kiritimati 2027-06-15 is accepted, 2027-06-16 is not", () => {
      ws.tz = "Pacific/Kiritimati";
      typed("2027-06-15");
      expect(screen.queryByText(LATEST_DAY_NOTE)).toBeNull();
      cleanup();
      typed("2027-06-16");
      expect(screen.getByText(LATEST_DAY_NOTE)).toBeTruthy();
    });
    for (const value of ["5760-06-14", "275760-06-14"]) {
      it(`a typed 275760 (Chromium keeps its last four digits, 5760; jsdom keeps all six): "${value}" is refused`, () => {
        const input = typed(value);
        expect(input.value).toBe(value);
        expect(screen.getByText(LATEST_DAY_NOTE)).toBeTruthy();
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(isBlocked(save())).toBe(true);
      });
    }
    for (const [value, expected] of [
      [LATEST_DAY, LATEST_DAY],
      [`${LATEST_DAY}T12:00Z`, LATEST_DAY],
      [LATER, TODAY],
      [`${LATER}T12:00Z`, TODAY],
    ] as const) {
      it(`prefill "${value}": ${expected}`, () => {
        expect(prefilled(value)).toBe(expected);
      });
    }
    it(`prefill "${LATER}T03:30:00Z" (23:30 on ${LATEST_DAY} in Port of Spain) is accepted as ${LATEST_DAY}; "${LATER}T04:30:00Z" (00:30 on ${LATER}) is refused: today`, () => {
      expect(prefilled(`${LATER}T03:30:00Z`)).toBe(LATEST_DAY);
      cleanup();
      expect(prefilled(`${LATER}T04:30:00Z`)).toBe(TODAY);
    });
    it(`receipt "${LATEST_DAY}" is taken; "${LATER}" keeps the form's date`, async () => {
      expect(await fromReceipt(LATEST_DAY)).toBe(LATEST_DAY);
      cleanup();
      expect(await fromReceipt(LATER)).toBe("2026-03-10");
    });
    it("edit: a saved date at the ceiling reads as its day, with no note", () => {
      sheet({ ...EDITING, date: `${LATEST_DAY}T00:00:00.000Z` } as Expense);
      expect(date().value).toBe(LATEST_DAY);
      expect(screen.queryByText(/The saved date/)).toBeNull();
      expect(isBlocked(save())).toBe(false);
    });
    for (const stored of [`${LATER}T00:00:00.000Z`, LATER]) {
      it(`edit: a saved "${stored}" is kept as stored and named as more than a year ahead; Save waits for a date`, () => {
        sheet({ ...EDITING, date: stored } as Expense);
        expect(date().value).toBe(stored.length === 10 ? stored : "");
        expect(screen.getByText(`The saved date "${stored}" is more than a year ahead. Choose a date within the next year.`)).toBeTruthy();
        expect(date().getAttribute("aria-invalid")).toBe("true");
        expect(isBlocked(save())).toBe(true);
        expect(hint()).toMatch(/Still needed: Date/);
      });
    }
    it("29 February plus a year is 28 February (on 29 February 2028 the ceiling is 2029-02-28)", () => {
      vi.setSystemTime(new Date("2028-02-29T16:00:00Z")); // 12:00 on 29 February in Port of Spain
      sheet();
      expect(date().getAttribute("max")).toBe("2029-02-28");
      fireEvent.change(date(), { target: { value: "2029-03-01" } });
      fireEvent.blur(date());
      expect(screen.getByText(LATEST_DAY_NOTE)).toBeTruthy();
      fireEvent.change(date(), { target: { value: "2029-02-28" } });
      fireEvent.blur(date());
      expect(screen.queryByText(LATEST_DAY_NOTE)).toBeNull();
    });
  });

  // R13 (review B of R12, M1): a date being typed is not judged until the field is left
  describe("R13 M1: a typed date's notes wait for the field to be left; Save's block follows the value", () => {
    const region = (input: HTMLInputElement) => input.parentElement!.querySelector('[aria-live="polite"]')!;
    const hint = () => screen.getByRole("status").textContent ?? "";
    it("typing the year 2026 (0002, 0020, 0202, 2026): no note, no aria-invalid and an empty live region until blur; Save is held by the value, its status text by the field (R14-2)", () => {
      sheet();
      fireEvent.change(named("textbox", "Description"), { target: { value: "Toner" } });
      fireEvent.change(named("spinbutton", "Amount (TTD)"), { target: { value: "99" } });
      expect(hint(), "the filled sheet still names something").toBe("");
      const input = date();
      for (const value of ["0002-11-28", "0020-11-28", "0202-11-28"]) {
        fireEvent.change(input, { target: { value } });
        expect(region(input).textContent, `a note showed while ${value} was being typed`).toBe("");
        expect(input.getAttribute("aria-invalid"), `aria-invalid while ${value} was being typed`).toBeNull();
        expect(input.getAttribute("aria-describedby")).toBeNull();
        expect(isBlocked(screen.getByRole("button", { name: /^Add Expense$/ })), `Save was not held for ${value}`).toBe(true);
        // R14-2: the polite status says what it said when the field was last left, until it is left again
        expect(hint(), `the status announced "Still needed: Date" while ${value} was being typed`).toBe("");
      }
      fireEvent.change(input, { target: { value: "2026-11-28" } });
      fireEvent.blur(input);
      expect(region(input).textContent).toBe("");
      expect(input.getAttribute("aria-invalid")).toBeNull();
      expect(hint()).not.toMatch(/Still needed:.*Date/);
      expect(isBlocked(screen.getByRole("button", { name: /^Add Expense$/ }))).toBe(false);
    });
    it("R14-2: a date left unusable says so in the status on blur, and keeps saying it while a new date is typed, until the field is left again", () => {
      sheet();
      const input = date();
      fireEvent.change(input, { target: { value: "0202-11-28" } });
      fireEvent.blur(input);
      expect(hint()).toMatch(/Still needed:.*Date/);
      fireEvent.change(input, { target: { value: "2026-11-28" } });
      expect(hint(), "the status changed while the date was being typed").toMatch(/Still needed:.*Date/);
      fireEvent.blur(input);
      expect(hint()).not.toMatch(/Date/);
    });
    it("a date left at 0202 is told the floor on blur, and the note waits again while the date is typed anew", () => {
      sheet();
      const input = date();
      fireEvent.change(input, { target: { value: "0202-11-28" } });
      fireEvent.blur(input);
      expect(region(input).textContent).toBe("Choose a date from 1900 onward.");
      expect(input.getAttribute("aria-invalid")).toBe("true");
      fireEvent.change(input, { target: { value: "0020-11-28" } });
      expect(region(input).textContent, "the note stayed while the date was being typed anew").toBe("");
      expect(input.getAttribute("aria-invalid")).toBeNull();
    });
    it("a date after the ceiling is not judged while typed; it is on blur", () => {
      sheet();
      const input = date();
      fireEvent.change(input, { target: { value: "2027-06-15" } });
      expect(region(input).textContent).toBe("");
      fireEvent.blur(input);
      expect(region(input).textContent).toBe("Choose a date within the next year.");
    });
    it("the saved-date note on Edit is there at once, with no blur", () => {
      sheet({ ...EDITING, date: "2026-10-15Tjunk" } as Expense);
      expect(region(date()).textContent).toMatch(/The saved date "2026-10-15Tjunk" could not be read/);
      expect(date().getAttribute("aria-invalid")).toBe("true");
    });
  });

  // R13 (review B of R12, N1): announced at open
  it("R13 N1: on Edit with an unreadable saved date, the live region is mounted empty and the note put into it after", () => {
    const records: MutationRecord[] = [];
    const observer = new MutationObserver((r) => records.push(...r));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    sheet({ ...EDITING, date: "2026-10-15Tjunk" } as Expense);
    records.push(...observer.takeRecords());
    observer.disconnect();
    const region = date().parentElement!.querySelector('[aria-live="polite"]')!;
    expect(region.textContent).toMatch(/could not be read/);
    const putInto = records.some((r) =>
      (r.type === "childList" && r.target === region && Array.from(r.addedNodes).some((n) => /could not be read/.test(n.textContent ?? ""))) ||
      (r.type === "characterData" && r.target.parentNode === region));
    expect(putInto, "the region was mounted with its note (a region mounted with its text is not announced)").toBe(true);
  });

  // R13 (review B of R12, N2)
  it("R13 N2: dayInZoneWithin refuses a day before year 1 (Intl writes 2000 BC as year \"2000\")", () => {
    const bc = new Date(Date.UTC(2000, 5, 15, 12));
    bc.setUTCFullYear(-1999); // 2000 BC
    const year = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", year: "numeric" }).formatToParts(bc).find((p) => p.type === "year")?.value;
    expect(year, "the fixture: Intl writes 2000 BC's year as 2000").toBe("2000");
    expect(dayInZoneWithin(bc, "UTC")).toBeNull();
    expect(dayInZoneWithin(new Date(Date.UTC(2000, 5, 15, 12)), "UTC"), "control: 2000 AD").toBe("2000-06-15");
  });

  describe("item 9: the edit sheet reads a saved date the same strict way", () => {
    const edit = (dateValue: string) => {
      sheet({ ...EDITING, date: dateValue } as Expense);
      return date().value;
    };
    it("a saved ISO instant keeps its written date (as before)", () => {
      expect(edit("2026-10-15T00:00:00.000Z")).toBe("2026-10-15");
    });
    it('a malformed saved date ("2026-10-15Tjunk") is kept as stored, not cut to a plausible day and never today', () => {
      expect(edit("2026-10-15Tjunk"), "a malformed saved date was cut to 2026-10-15").toBe("");
      expect(isBlocked(screen.getByRole("button", { name: "Update Expense" })), "a malformed saved date counted as a date").toBe(true);
    });
  });
});
