/**
 * P263 R7 (the local Chromium review of R6 at 18e5a13, D-331).
 *   R7-1  one Escape closes one layer, also when a nested layer opened in the same commit as its sheet. With a listener
 *         per layer, the nested layer's (registered first: child effects run first) closed it, the browser's microtask
 *         checkpoint between listeners let React remove it, and the sheet's listener then found itself topmost and
 *         closed too. jsdom's dispatch has no checkpoint between listeners; dispatchWithCheckpoints() below calls the
 *         document's keydown listeners one by one with a microtask flush between them, as Chromium does.
 *   R7-2  ContactSelect: Escape anywhere in its open list (the Quick Add fields and buttons too) closes the list only.
 *   R7-3  a ConfirmDialog whose action is in flight (ui: inFlight; finance: loading) ignores Escape, and its Cancel and
 *         backdrop do nothing. The ui dialog's busy keeps its meaning, "Confirm unavailable" (the refund dialog is busy
 *         while it reads the amount): Escape, Cancel and the backdrop stay live then (the ruling on R7-3's
 *         CONTRADICTION; the refund page's pins are in invoices/__tests__/invoice-refund.test.tsx).
 *   R7-5  finance's ConfirmDialog is a dialog: role, aria-modal, labelled and described; focus moves in when it opens
 *         and back to what had it when it closes (ui's ConfirmDialog returns focus too).
 * R7-4 (the app's Escape shortcut) is pinned on the expense page: expenses/__tests__/expense-page-escape-layers.test.tsx.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, act, fireEvent, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/workspace")>()),
  refreshWorkspace: async () => "biz_r7",
  getStoredBusinessId: () => "biz_r7",
  getCachedBusiness: () => ({ id: "biz_r7", currency: "TTD" }),
}));

import { SideSheet, QuickSheet } from "../side-sheet";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ConfirmDialog as FinanceConfirmDialog } from "@/app/app/finance/components/confirm-dialog";
import { ContactSelect } from "@/components/contacts/contact-select";

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

/** The document's keydown listeners, in the order they were added, while still attached. */
const docKeydown: Array<EventListenerOrEventListenerObject> = [];
beforeEach(() => {
  docKeydown.length = 0;
  const add = document.addEventListener.bind(document);
  const remove = document.removeEventListener.bind(document);
  vi.spyOn(document, "addEventListener").mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
    if (t === "keydown") docKeydown.push(l);
    add(t, l, o);
  });
  vi.spyOn(document, "removeEventListener").mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
    if (t === "keydown") { const i = docKeydown.indexOf(l); if (i >= 0) docKeydown.splice(i, 1); }
    remove(t, l, o);
  });
});
afterEach(() => { vi.restoreAllMocks(); vi.resetAllMocks(); });
/**
 * A trusted Escape as Chromium delivers it to the document's listeners: one at a time, with a microtask checkpoint
 * (React flushes the updates a listener scheduled) before the next. A listener removed meanwhile is not called.
 */
async function dispatchWithCheckpoints(): Promise<KeyboardEvent> {
  const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  for (const l of [...docKeydown]) {
    if (!docKeydown.includes(l)) continue;
    await act(async () => {
      if (typeof l === "function") l.call(document, e); else l.handleEvent(e);
      await Promise.resolve();
    });
  }
  return e;
}

describe("R7-1: one Escape closes one layer, when a nested layer opened in the same commit as its sheet", () => {
  const log: string[] = [];
  beforeEach(() => { log.length = 0; });
  function Stack({ nested }: { nested: "ui" | "finance" | "quick" | "sheet" }) {
    const [s, setS] = useState({ A: false, inner: false });
    return (
      <>
        <button onClick={() => setS({ A: true, inner: true })}>Open both</button>
        <SideSheet open={s.A} onClose={() => { log.push("A:close"); setS((x) => ({ ...x, A: false })); }} title="Sheet A">
          {nested === "ui" && <ConfirmDialog open={s.inner} title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => { log.push("inner:cancel"); setS((x) => ({ ...x, inner: false })); }} />}
          {nested === "finance" && <FinanceConfirmDialog open={s.inner} title="Void?" description="Sure?" onConfirm={() => {}} onCancel={() => { log.push("inner:cancel"); setS((x) => ({ ...x, inner: false })); }} />}
          {nested === "quick" && <QuickSheet open={s.inner} onClose={() => { log.push("inner:cancel"); setS((x) => ({ ...x, inner: false })); }} title="Quick"><p>q</p></QuickSheet>}
          {nested === "sheet" && <SideSheet open={s.inner} onClose={() => { log.push("inner:cancel"); setS((x) => ({ ...x, inner: false })); }} title="Sheet B"><p>b</p></SideSheet>}
        </SideSheet>
      </>
    );
  }
  for (const nested of ["ui", "finance", "quick", "sheet"] as const) {
    it(`${nested} opened inside sheet A in the same commit: one Escape closes ${nested} only; the next closes A`, async () => {
      render(<Stack nested={nested} />);
      fireEvent.click(screen.getByRole("button", { name: "Open both" }));
      await settle();
      const first = await dispatchWithCheckpoints();
      expect(log, "one Escape closed two layers").toEqual(["inner:cancel"]);
      expect(first.defaultPrevented, "the layer that took Escape did not mark it handled").toBe(true);
      await settle();
      await dispatchWithCheckpoints();
      expect(log).toEqual(["inner:cancel", "A:close"]);
    });
  }
  it("control: no layer open: Escape is not marked handled", async () => {
    render(<Stack nested="ui" />);
    await settle();
    const e = await dispatchWithCheckpoints();
    expect(e.defaultPrevented).toBe(false);
    expect(log).toEqual([]);
  });
});

describe("R7-2: Escape anywhere in ContactSelect's open list closes the list only", () => {
  it("from a Quick Add field: the list closes and the sheet (with its draft) stays", async () => {
    const onClose = vi.fn();
    render(
      <SideSheet open onClose={onClose} title="New Schedule">
        <input aria-label="Schedule name" defaultValue="Weekly clean" />
        <ContactSelect value="" onChange={() => {}} contacts={[{ id: "c1", firstName: "Ana", lastName: "Lee", email: "ana@example.test" }]} />
      </SideSheet>,
    );
    await settle();
    const box = screen.getByRole("combobox");
    act(() => { box.focus(); });
    fireEvent.keyDown(box, { key: "ArrowDown" });
    await settle();
    fireEvent.click(screen.getByRole("button", { name: /quick add contact/i }));
    await settle();
    const first = screen.getByPlaceholderText("First name *");
    act(() => { first.focus(); });
    fireEvent.keyDown(first, { key: "Escape" });
    await settle();
    expect(onClose, "Escape in the Quick Add form closed the whole sheet").not.toHaveBeenCalled();
    expect(screen.queryByPlaceholderText("First name *"), "the list (with Quick Add) is still open").toBeNull();
    expect((screen.getByLabelText("Schedule name") as HTMLInputElement).value).toBe("Weekly clean");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onClose, "control: with the list closed, Escape closes the sheet").toHaveBeenCalledTimes(1);
  });
});

describe("R7-3: a ConfirmDialog whose action is in flight is not cancelled", () => {
  it("ui ConfirmDialog inFlight: Escape, Cancel and the backdrop do nothing; Confirm is disabled; Escape does not reach the sheet", async () => {
    const cancel = vi.fn(), sheet = vi.fn();
    render(
      <SideSheet open onClose={sheet} title="Edit Recurring">
        <ConfirmDialog open inFlight title="Stop schedule?" message="It will not run again." onConfirm={() => {}} onCancel={cancel} />
      </SideSheet>,
    );
    expect(screen.getByRole("button", { name: "Confirm" }).hasAttribute("disabled"), "Confirm is live while the action is in flight").toBe(true);
    await settle();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(cancel, "Escape cancelled a dialog whose action is in flight").not.toHaveBeenCalled();
    expect(sheet).not.toHaveBeenCalled();
    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    expect(cancelButton.hasAttribute("disabled"), "Cancel is live while the action is in flight").toBe(true);
    fireEvent.click(cancelButton);
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(cancel).not.toHaveBeenCalled();
  });
  it("ui ConfirmDialog busy only (Confirm unavailable, nothing in flight): Escape, Cancel and the backdrop each cancel", async () => {
    const cancel = vi.fn();
    const view = render(<ConfirmDialog open busy title="Refund?" message="Reading the amount." onConfirm={() => {}} onCancel={cancel} />);
    await settle();
    expect(screen.getByRole("button", { name: "Confirm" }).hasAttribute("disabled")).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(cancel, "Escape did not cancel while only busy").toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(cancel, "Cancel did not cancel while only busy").toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Close dialog" }));
    expect(cancel, "the backdrop did not cancel while only busy").toHaveBeenCalledTimes(3);
    view.unmount();
  });
  it("finance ConfirmDialog loading: Escape, Cancel and the backdrop do nothing", async () => {
    const cancel = vi.fn(), sheet = vi.fn();
    render(
      <SideSheet open onClose={sheet} title="Payment">
        <FinanceConfirmDialog open loading title="Void payment?" description="This cannot be undone." onConfirm={() => {}} onCancel={cancel} />
      </SideSheet>,
    );
    await settle();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(cancel, "Escape cancelled a dialog whose action is in flight").not.toHaveBeenCalled();
    expect(sheet).not.toHaveBeenCalled();
    const cancelButton = screen.getByRole("button", { name: "Cancel" });
    expect(cancelButton.hasAttribute("disabled"), "Cancel is live while the action is in flight").toBe(true);
    fireEvent.click(cancelButton);
    fireEvent.click(screen.getByRole("dialog", { name: "Void payment?" }).parentElement!); // the backdrop (the sheet is a dialog too)
    expect(cancel).not.toHaveBeenCalled();
  });
  it("control: not busy, Escape cancels each", async () => {
    const ui = vi.fn(), fin = vi.fn();
    const view = render(<ConfirmDialog open title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={ui} />);
    await settle();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(ui).toHaveBeenCalledTimes(1);
    view.unmount();
    render(<FinanceConfirmDialog open title="Void?" description="Sure?" onConfirm={() => {}} onCancel={fin} />);
    await settle();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(fin).toHaveBeenCalledTimes(1);
  });
});

describe("R7-5: finance's ConfirmDialog is a dialog, and both dialogs return focus", () => {
  function Host({ which }: { which: "ui" | "finance" }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Ask</button>
        {which === "finance"
          ? <FinanceConfirmDialog open={open} title="Void payment?" description="This cannot be undone." onConfirm={() => {}} onCancel={() => setOpen(false)} />
          : <ConfirmDialog open={open} title="Stop schedule?" message="It will not run again." onConfirm={() => {}} onCancel={() => setOpen(false)} />}
      </>
    );
  }
  it("finance: role dialog, aria-modal, labelled by its title and described by its description", async () => {
    render(<Host which="finance" />);
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await settle();
    const d = screen.getByRole("dialog");
    expect(d.getAttribute("aria-modal")).toBe("true");
    expect(document.getElementById(d.getAttribute("aria-labelledby") ?? "")?.textContent).toBe("Void payment?");
    expect(document.getElementById(d.getAttribute("aria-describedby") ?? "")?.textContent).toBe("This cannot be undone.");
  });
  for (const which of ["finance", "ui"] as const) {
    it(`${which}: focus moves into the dialog when it opens, and back to the opener when it closes`, async () => {
      render(<Host which={which} />);
      const ask = screen.getByRole("button", { name: "Ask" });
      act(() => { ask.focus(); });
      fireEvent.click(ask);
      await settle();
      expect(screen.getByRole("dialog").contains(document.activeElement), "focus did not move into the dialog").toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(document.activeElement, "focus did not return to what opened the dialog").toBe(ask);
    });
  }
});
