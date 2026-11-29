/**
 * P263 R8 (reviewer A's and WEDGE's reviews of R7, D-331).
 *   IME     (A2, F1) an Escape that ends an IME composition (isComposing, or keyCode 229 where the browser reports it
 *           so) belongs to the composition: no layer closes on it, and ContactSelect's list stays open. The app's
 *           shortcut is pinned on the expense page (expenses/__tests__/expense-page-escape-layers.test.tsx).
 *   OS5     (A3) a nested layer opened in the same commit as its parent is above it: the parent is not the topmost.
 *   OS7     (A4) the stack's one document listener is removed once the last layer closes.
 *   BP1     (A4) BillPayDialog keeps an Escape from the window only while it is the topmost layer.
 *   A6      a sheet's open frame does not take focus from a layer opened above it in the same commit.
 *   A8      two ui ConfirmDialogs open at once are each labelled and described by their own title and message.
 *   F4      m9: opened idle, then put in flight, the ui dialog ignores Escape; with a new onCancel, the new one is the
 *           one called. m15/m31: Cancel disabled at open, focus goes to the dialog itself (ui and finance). m33:
 *           Confirm's aria-busy follows inFlight.
 *   F5      when the action goes in flight while one of the dialog's buttons has focus (the button is then disabled,
 *           and Chromium drops its focus to <body>), focus moves to the dialog itself.
 *   F6      a layer whose element is replaced while it is open is still the open layer (the new element).
 *   F7      finance's dialog, closing (its exit animation), does nothing on a click: not its backdrop, nor its buttons.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { useRef, useState } from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }), Toaster: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/commerce",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), getStoredBusinessId: () => "biz_r8" }));

import { SideSheet } from "../side-sheet";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ConfirmDialog as FinanceConfirmDialog } from "@/app/app/finance/components/confirm-dialog";
import { ContactSelect } from "@/components/contacts/contact-select";
import { BillPayDialog } from "@/app/app/expenses/components/bill-pay-dialog";
import { isTopmostLayer, hasOpenLayers, useOverlayLayer } from "@/components/ui/overlay-stack";
import { useRouteKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";
import type { Expense } from "@/lib/client";

beforeEach(() => {
  window.matchMedia = ((query: string) => ({ matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() })) as unknown as typeof window.matchMedia;
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, statusText: "OK", headers: new Headers({ "content-type": "application/json" }), json: async () => [], text: async () => "[]", clone() { return this; } })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.resetAllMocks(); });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

const BILL = {
  id: "exp_r8", description: "Phone bill", amount: 320, currency: "TTD", date: "2026-11-01T00:00:00.000Z", dueDate: "2026-11-30T00:00:00.000Z",
  vendor: "Digicel", paymentMethod: null, tags: [], isRecurring: false, status: "BILL", categoryId: null,
  createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
} as unknown as Expense;

/** The two ways a browser reports an Escape that ends an IME composition. */
const COMPOSING = [
  ["isComposing", { key: "Escape", isComposing: true }],
  ["keyCode 229", { key: "Escape", keyCode: 229 }],
] as const;

describe("IME (A2, F1): an Escape that ends a composition closes no layer", () => {
  for (const [how, init] of COMPOSING) {
    it(`the stack (${how}): the sheet stays open and the Escape is not marked handled`, async () => {
      const onClose = vi.fn();
      render(<SideSheet open onClose={onClose} title="Note"><input aria-label="Body" /></SideSheet>);
      await settle();
      const field = screen.getByLabelText("Body");
      act(() => { field.focus(); });
      const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, isComposing: "isComposing" in init });
      if ("keyCode" in init) Object.defineProperty(e, "keyCode", { value: 229 });
      act(() => { field.dispatchEvent(e); });
      expect(onClose, "an Escape that ended an IME composition closed the sheet").not.toHaveBeenCalled();
      expect(e.defaultPrevented, "the stack marked a composition's Escape handled").toBe(false);
      fireEvent.keyDown(field, { key: "Escape" });
      expect(onClose, "control: a plain Escape closes the sheet").toHaveBeenCalledTimes(1);
    });
    it(`ContactSelect (${how}): the open list stays open`, async () => {
      render(<ContactSelect value="" onChange={() => {}} contacts={[{ id: "c1", firstName: "Ana", lastName: "Lee", email: "ana@example.test" }]} />);
      const box = screen.getByRole("combobox");
      act(() => { box.focus(); });
      fireEvent.keyDown(box, { key: "ArrowDown" });
      await settle();
      expect(screen.getByRole("button", { name: /quick add contact/i })).toBeTruthy();
      fireEvent.keyDown(box, init);
      await settle();
      expect(screen.queryByRole("button", { name: /quick add contact/i }), "a composition's Escape closed the list").not.toBeNull();
      fireEvent.keyDown(box, { key: "Escape" });
      await settle();
      expect(screen.queryByRole("button", { name: /quick add contact/i }), "control: a plain Escape closes the list").toBeNull();
    });
    it(`BillPayDialog (${how}): Pay stays open`, async () => {
      const closePay = vi.fn();
      render(<BillPayDialog businessId="biz_r8" bill={BILL} onClose={closePay} onPaid={() => {}} isCurrentBusiness={() => true} />);
      await settle();
      fireEvent.keyDown(document.activeElement ?? document.body, init);
      expect(closePay, "a composition's Escape closed Pay").not.toHaveBeenCalled();
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      expect(closePay, "control: a plain Escape closes Pay").toHaveBeenCalledTimes(1);
    });
    it(`BillPayDialog (${how}): a composition's Escape is not kept from the window (Pay does not swallow it)`, async () => {
      const atWindow = vi.fn();
      window.addEventListener("keydown", atWindow);
      try {
        render(<BillPayDialog businessId="biz_r8" bill={BILL} onClose={() => {}} onPaid={() => {}} isCurrentBusiness={() => true} />);
        await settle();
        fireEvent.keyDown(document.activeElement ?? document.body, init);
        expect(atWindow, "Pay kept a composition's Escape from the window").toHaveBeenCalledTimes(1);
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        expect(atWindow, "control: Pay keeps its own Escape from the window").toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener("keydown", atWindow);
      }
    });
  }
});

function Layer({ open = true, close, testId = "layer", k, children }: { open?: boolean; close?: () => void; testId?: string; k?: string; children?: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlayLayer(open, ref, close);
  return <div key={k} ref={ref} data-testid={testId}>{children}</div>;
}

describe("OS5, OS7, F6: the stack", () => {
  it("OS5: a nested layer opened in the same commit as its parent is above it", () => {
    render(<Layer testId="parent"><Layer testId="child" /></Layer>);
    expect(isTopmostLayer(screen.getByTestId("child"))).toBe(true);
    expect(isTopmostLayer(screen.getByTestId("parent")), "the parent counted as topmost over its own nested layer").toBe(false);
  });
  it("OS7: the stack's document listener is removed once the last layer closes", () => {
    const added: EventListenerOrEventListenerObject[] = [];
    const removed: EventListenerOrEventListenerObject[] = [];
    const add = document.addEventListener.bind(document), remove = document.removeEventListener.bind(document);
    vi.spyOn(document, "addEventListener").mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => { if (t === "keydown") added.push(l); add(t, l, o); });
    vi.spyOn(document, "removeEventListener").mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => { if (t === "keydown") removed.push(l); remove(t, l, o); });
    const view = render(<><Layer testId="a" /><Layer testId="b" /></>);
    expect(added, "one listener for both layers").toHaveLength(1);
    view.rerender(<><Layer testId="a" /><Layer testId="b" open={false} /></>);
    expect(removed, "the listener was removed while a layer is still open").toHaveLength(0);
    view.rerender(<><Layer testId="a" open={false} /><Layer testId="b" open={false} /></>);
    expect(hasOpenLayers()).toBe(false);
    expect(removed, "the listener stayed on the document with no layer open").toEqual(added);
  });
  it("F6: a layer whose element is replaced while open is the open layer, and Escape closes it", () => {
    const close = vi.fn();
    const view = render(<Layer k="one" close={close} />);
    const first = screen.getByTestId("layer");
    view.rerender(<Layer k="two" close={close} />);
    const second = screen.getByTestId("layer");
    expect(second).not.toBe(first);
    expect(isTopmostLayer(second), "the new element is not registered as the open layer").toBe(true);
    expect(isTopmostLayer(first), "the replaced element is still registered").toBe(false);
    fireEvent.keyDown(second, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
    view.rerender(<Layer k="two" open={false} close={close} />);
    expect(hasOpenLayers(), "the replaced element's entry outlived the layer").toBe(false);
  });
});

describe("BP1: BillPayDialog keeps an Escape from the window only while it is the topmost layer", () => {
  it("with a dialog opened over Pay, the Escape (the dialog's) reaches the window, marked handled", async () => {
    const atWindow = vi.fn((e: KeyboardEvent) => e.defaultPrevented);
    window.addEventListener("keydown", atWindow);
    try {
      function PayThenConfirm() {
        const [confirm, setConfirm] = useState(false);
        return (
          <>
            <BillPayDialog businessId="biz_r8" bill={BILL} onClose={() => {}} onPaid={() => {}} isCurrentBusiness={() => true} />
            <button onClick={() => setConfirm(true)}>Ask over Pay</button>
            <ConfirmDialog open={confirm} title="Leave?" message="Unsaved." onConfirm={() => {}} onCancel={() => setConfirm(false)} />
          </>
        );
      }
      render(<PayThenConfirm />);
      await settle();
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      expect(atWindow, "control: Pay topmost keeps its Escape from the window").not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Ask over Pay" }));
      await settle();
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      expect(atWindow, "Pay, under another layer, kept that layer's Escape from the window").toHaveBeenCalledTimes(1);
      expect(atWindow.mock.results[0]?.value, "the Escape reached the window unmarked").toBe(true);
    } finally {
      window.removeEventListener("keydown", atWindow);
    }
  });
});

describe("A6: a sheet's open frame leaves focus in a layer opened above it in the same commit", () => {
  for (const which of ["ui", "finance"] as const) {
    it(`${which} ConfirmDialog opened with the sheet: focus stays on the dialog's Cancel`, async () => {
      function Both() {
        const [o, setO] = useState(false);
        return (
          <>
            <button onClick={() => setO(true)}>Open both</button>
            <SideSheet open={o} onClose={() => {}} title="Sheet"><p>body</p></SideSheet>
            {which === "ui"
              ? <ConfirmDialog open={o} title="Leave?" message="Unsaved." onConfirm={() => {}} onCancel={() => {}} />
              : <FinanceConfirmDialog open={o} title="Leave?" description="Unsaved." onConfirm={() => {}} onCancel={() => {}} />}
          </>
        );
      }
      render(<Both />);
      fireEvent.click(screen.getByRole("button", { name: "Open both" }));
      await settle();
      expect(document.activeElement, "the sheet's open frame took focus from the dialog above it").toBe(screen.getByRole("button", { name: "Cancel" }));
    });
  }
  it("control: a sheet opened alone focuses its panel in its open frame", async () => {
    function One() {
      const [o, setO] = useState(false);
      return <><button onClick={() => setO(true)}>Open</button><SideSheet open={o} onClose={() => {}} title="Sheet"><p>body</p></SideSheet></>;
    }
    render(<One />);
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await settle();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
  });
});

describe("A8: two ui ConfirmDialogs open at once are each labelled by their own title", () => {
  it("distinct ids; each dialog's label and description are its own", () => {
    render(
      <>
        <ConfirmDialog open title="Stop schedule?" message="It will not run again." onConfirm={() => {}} onCancel={() => {}} />
        <ConfirmDialog open title="Delete draft?" message="The draft is removed." onConfirm={() => {}} onCancel={() => {}} />
      </>,
    );
    const [a, b] = screen.getAllByRole("dialog");
    const label = (d: HTMLElement) => document.getElementById(d.getAttribute("aria-labelledby") ?? "")?.textContent;
    const desc = (d: HTMLElement) => document.getElementById(d.getAttribute("aria-describedby") ?? "")?.textContent;
    expect(a.getAttribute("aria-labelledby")).not.toBe(b.getAttribute("aria-labelledby"));
    expect([label(a), desc(a)]).toEqual(["Stop schedule?", "It will not run again."]);
    expect([label(b), desc(b)], "the second dialog is labelled by the first one's title").toEqual(["Delete draft?", "The draft is removed."]);
    expect(screen.getByRole("dialog", { name: "Delete draft?" })).toBe(b);
  });
});

describe("F4: the ui ConfirmDialog's in-flight state (m9, m33) and focus with Cancel disabled at open (m15, m31)", () => {
  it("m9: opened idle, then put in flight: Escape does nothing; idle again with a new onCancel, Escape calls the new one", async () => {
    const first = vi.fn(), second = vi.fn();
    const view = render(<ConfirmDialog open title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={first} />);
    await settle();
    view.rerender(<ConfirmDialog open inFlight title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={first} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(first, "Escape cancelled a dialog put in flight after it opened").not.toHaveBeenCalled();
    view.rerender(<ConfirmDialog open title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={second} />);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(first, "Escape called a replaced onCancel").not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
  it("m33: Confirm's aria-busy follows inFlight", () => {
    const view = render(<ConfirmDialog open title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
    const confirm = () => screen.getByRole("button", { name: "Confirm" });
    expect(confirm().hasAttribute("aria-busy")).toBe(false);
    view.rerender(<ConfirmDialog open inFlight title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
    expect(confirm().getAttribute("aria-busy"), "Confirm is not marked busy while in flight").toBe("true");
    view.rerender(<ConfirmDialog open title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
    expect(confirm().hasAttribute("aria-busy"), "Confirm stayed busy after the action answered").toBe(false);
  });
  it("m15: ui, opened in flight (Cancel disabled): focus goes to the dialog itself", async () => {
    render(<ConfirmDialog open inFlight title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
    await settle();
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });
  it("m31: finance, opened loading (Cancel disabled): focus goes to the dialog itself", async () => {
    render(<FinanceConfirmDialog open loading title="Void?" description="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
    await settle();
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });
});

describe("F5: focus on a button the action's start disables moves to the dialog", () => {
  for (const button of ["Cancel", "Confirm"] as const) {
    it(`ui: ${button} has focus when inFlight turns on`, async () => {
      const view = render(<ConfirmDialog open title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
      await settle();
      act(() => { screen.getByRole("button", { name: button }).focus(); });
      view.rerender(<ConfirmDialog open inFlight title="Stop?" message="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
      expect(document.activeElement, `focus stayed on the disabled ${button}`).toBe(screen.getByRole("dialog"));
    });
    it(`finance: ${button} has focus when loading turns on`, async () => {
      const view = render(<FinanceConfirmDialog open title="Void?" description="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
      await settle();
      act(() => { screen.getByRole("button", { name: button }).focus(); });
      view.rerender(<FinanceConfirmDialog open loading title="Void?" description="Sure?" onConfirm={() => {}} onCancel={() => {}} />);
      expect(document.activeElement, `focus stayed on the disabled ${button}`).toBe(screen.getByRole("dialog"));
    });
  }
  it("control: focus on a field in the dialog stays when loading turns on", async () => {
    const view = render(<FinanceConfirmDialog open title="Task" description="Review it." onConfirm={() => {}} onCancel={() => {}}><input aria-label="Title" /></FinanceConfirmDialog>);
    await settle();
    const field = screen.getByLabelText("Title");
    act(() => { field.focus(); });
    view.rerender(<FinanceConfirmDialog open loading title="Task" description="Review it." onConfirm={() => {}} onCancel={() => {}}><input aria-label="Title" /></FinanceConfirmDialog>);
    expect(document.activeElement).toBe(field);
  });
  it("control: focus on a child button the action's start does not disable stays when loading turns on", async () => {
    const view = render(<FinanceConfirmDialog open title="Task" description="Review it." onConfirm={() => {}} onCancel={() => {}}><button>Pick a date</button></FinanceConfirmDialog>);
    await settle();
    const pick = screen.getByRole("button", { name: "Pick a date" });
    act(() => { pick.focus(); });
    view.rerender(<FinanceConfirmDialog open loading title="Task" description="Review it." onConfirm={() => {}} onCancel={() => {}}><button>Pick a date</button></FinanceConfirmDialog>);
    expect(document.activeElement, "focus left a button that stays live").toBe(pick);
  });
});

describe("F7: finance's dialog, closing, does nothing on a click", () => {
  it("during its exit animation, neither the backdrop nor its buttons call onCancel or onConfirm", async () => {
    const cancel = vi.fn(), confirm = vi.fn();
    const view = render(<FinanceConfirmDialog open title="Void?" description="Sure?" onConfirm={confirm} onCancel={cancel} />);
    await settle();
    view.rerender(<FinanceConfirmDialog open={false} title="Void?" description="Sure?" onConfirm={confirm} onCancel={cancel} />);
    const dialog = screen.queryByRole("dialog", { hidden: true });
    expect(dialog, "the dialog is no longer animating out (the pin needs it present)").not.toBeNull();
    fireEvent.click(dialog!.parentElement!);
    fireEvent.click(screen.getByRole("button", { name: "Cancel", hidden: true }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm", hidden: true }));
    expect(cancel, "a click on the closing dialog cancelled it again").not.toHaveBeenCalled();
    expect(confirm, "a click on the closing dialog confirmed it").not.toHaveBeenCalled();
  });
});

describe("F8: kf:escape (the back gesture) closes the topmost layer only", () => {
  it("a dialog opened over a sheet: the first kf:escape cancels the dialog, the next closes the sheet", async () => {
    const log: string[] = [];
    function Page() {
      useRouteKeyboardShortcuts();
      const [ask, setAsk] = useState(false);
      const [sheet, setSheet] = useState(true);
      return (
        <>
          <SideSheet open={sheet} onClose={() => { log.push("sheet"); setSheet(false); }} title="Edit"><button onClick={() => setAsk(true)}>Ask</button></SideSheet>
          <ConfirmDialog open={ask} title="Leave?" message="Unsaved." onConfirm={() => {}} onCancel={() => { log.push("dialog"); setAsk(false); }} />
        </>
      );
    }
    render(<Page />);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await settle();
    act(() => { window.dispatchEvent(new CustomEvent("kf:escape")); });
    expect(log, "the back gesture closed a layer under the topmost one").toEqual(["dialog"]);
    await settle();
    act(() => { window.dispatchEvent(new CustomEvent("kf:escape")); });
    expect(log).toEqual(["dialog", "sheet"]);
  });
});
