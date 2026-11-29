/**
 * P307 (FU-SHEET-DIALOG-A11Y, M, launch-track blocking, D-331, a11y):
 *   - SideSheet traps Tab / Shift+Tab inside the open dialog (desktop + phone,
 *     across layout flips, and when all controls are disabled/closeDisabled).
 *   - QuickSheet is a proper modal dialog: role="dialog", aria-modal="true",
 *     aria-labelledby pointing to its unique heading, moves focus in on open
 *     (respecting child autoFocus and higher layers), traps Tab / Shift+Tab,
 *     closes topmost-only on Escape, and returns focus to its opener on close
 *     (blurring if the opener was removed).
 *   - Stacked SideSheet -> QuickSheet: Tab wraps inside QuickSheet while open,
 *     Escape closes QuickSheet alone, focus returns to SideSheet, and SideSheet
 *     focus trap resumes.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { useState } from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";

import { SideSheet, QuickSheet } from "../side-sheet";

let phone = false;
const listeners = new Set<(e: MediaQueryListEvent) => void>();

beforeEach(() => {
  phone = false;
  listeners.clear();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return phone && /max-width/.test(query);
    },
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (e: MediaQueryListEvent) => void) => listeners.delete(fn),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => cleanup());

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 35)); });

function pressTab(shiftKey = false, target: Element | Document = document.activeElement ?? document) {
  return fireEvent.keyDown(target, { key: "Tab", code: "Tab", shiftKey, bubbles: true, cancelable: true });
}

describe("P307 (FU-SHEET-DIALOG-A11Y): SideSheet focus trap", () => {
  it("wraps Tab from last control to first and Shift+Tab from first (or panel) to last", async () => {
    render(
      <div>
        <button>Outside Before</button>
        <SideSheet
          open
          onClose={() => {}}
          title="Edit Invoice"
          footer={<button>Save Invoice</button>}
        >
          <input aria-label="Customer" />
          <button disabled>Disabled Action</button>
          <button hidden>Hidden Action</button>
          <div style={{ display: "none" }}>
            <button>Display None Action</button>
          </div>
          <div aria-hidden="true">
            <button>Aria Hidden Action</button>
          </div>
        </SideSheet>
        <button>Outside After</button>
      </div>,
    );
    await settle();

    const dialog = screen.getByRole("dialog", { name: "Edit Invoice" });
    const closeBtn = screen.getByRole("button", { name: "Close" });
    const saveBtn = screen.getByRole("button", { name: "Save Invoice" });

    // Panel initially focused -> Shift+Tab wraps to last tabbable (Save Invoice)
    expect(document.activeElement).toBe(dialog);
    pressTab(true, dialog);
    expect(document.activeElement).toBe(saveBtn);

    // Tab on last tabbable wraps back to first tabbable (Close button in header)
    pressTab(false, saveBtn);
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab on first tabbable wraps to last tabbable (Save Invoice)
    pressTab(true, closeBtn);
    expect(document.activeElement).toBe(saveBtn);
  });

  it("keeps focus on panel when no tabbable controls exist (closeDisabled + no interactive children)", async () => {
    render(
      <div>
        <button>Outside</button>
        <SideSheet open closeDisabled onClose={() => {}} title="Saving">
          <p>Saving changes…</p>
        </SideSheet>
      </div>,
    );
    await settle();

    const dialog = screen.getByRole("dialog", { name: "Saving" });
    expect(document.activeElement).toBe(dialog);

    const notPreventedForward = pressTab(false, dialog);
    expect(notPreventedForward).toBe(false); // preventDefault() called
    expect(document.activeElement).toBe(dialog);

    const notPreventedBack = pressTab(true, dialog);
    expect(notPreventedBack).toBe(false);
    expect(document.activeElement).toBe(dialog);
  });

  it("pulls focus back into SideSheet if Tab is pressed while focus escaped outside", async () => {
    render(
      <div>
        <button>Outside</button>
        <SideSheet open onClose={() => {}} title="Details">
          <input aria-label="Note" />
        </SideSheet>
      </div>,
    );
    await settle();

    const outside = screen.getByRole("button", { name: "Outside" });
    const closeBtn = screen.getByRole("button", { name: "Close" });
    const note = screen.getByLabelText("Note");
    outside.focus();
    expect(document.activeElement).toBe(outside);

    pressTab(false, outside);
    expect(document.activeElement).toBe(closeBtn);

    outside.focus();
    pressTab(true, outside);
    expect(document.activeElement).toBe(note);
  });

  it("preserves focus trap after desktop -> phone layout flip", async () => {
    render(
      <SideSheet open onClose={() => {}} title="Responsive Sheet" footer={<button>Confirm</button>}>
        <input aria-label="Title" />
      </SideSheet>,
    );
    await settle();

    phone = true;
    act(() => {
      for (const fn of [...listeners]) fn({ matches: true } as MediaQueryListEvent);
    });
    await settle();

    const closeBtn = screen.getByRole("button", { name: "Close" });
    const confirmBtn = screen.getByRole("button", { name: "Confirm" });
    confirmBtn.focus();
    pressTab(false, confirmBtn);
    expect(document.activeElement).toBe(closeBtn);
  });
});

describe("P307 (FU-SHEET-DIALOG-A11Y): QuickSheet modal dialog semantics, focus & stacking", () => {
  it("exposes role=dialog, aria-modal=true, unique aria-labelledby, moves focus in, traps Tab, and returns focus to opener on close", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button onClick={() => setOpen(true)}>Open Quick</button>
          <QuickSheet open={open} onClose={() => setOpen(false)} title="Quick Add">
            <input aria-label="Item Name" />
            <button>Add Item</button>
          </QuickSheet>
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open Quick" });
    opener.focus();
    fireEvent.click(opener);
    await settle();

    const dialog = screen.getByRole("dialog", { name: "Quick Add" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    const labelId = dialog.getAttribute("aria-labelledby");
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId!)?.textContent).toBe("Quick Add");

    // Focus moved into the dialog panel
    expect(document.activeElement).toBe(dialog);

    const closeBtn = screen.getByRole("button", { name: "Close" });
    const addBtn = screen.getByRole("button", { name: "Add Item" });

    // Tab wraps inside QuickSheet
    addBtn.focus();
    pressTab(false, addBtn);
    expect(document.activeElement).toBe(closeBtn);

    pressTab(true, closeBtn);
    expect(document.activeElement).toBe(addBtn);

    // Escape closes QuickSheet and returns focus to opener
    fireEvent.keyDown(document, { key: "Escape", bubbles: true, cancelable: true });
    await settle();
    expect(screen.queryByRole("dialog", { name: "Quick Add" })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("respects child autoFocus in QuickSheet and still returns focus to the real opener on close", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button onClick={() => setOpen(true)}>Launch</button>
          <QuickSheet open={open} onClose={() => setOpen(false)} title="Auto Focus">
            <input autoFocus aria-label="Focused Input" />
          </QuickSheet>
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Launch" });
    opener.focus();
    fireEvent.click(opener);
    await settle();

    const input = screen.getByLabelText("Focused Input");
    expect(document.activeElement).toBe(input);

    fireEvent.keyDown(document, { key: "Escape", bubbles: true, cancelable: true });
    await settle();
    expect(document.activeElement).toBe(opener);
  });

  it("stacked QuickSheet over SideSheet: only QuickSheet traps Tab and closes on Escape, then focus returns to SideSheet and SideSheet resumes trapping", async () => {
    function Stacked() {
      const [sideOpen, setSideOpen] = useState(true);
      const [quickOpen, setQuickOpen] = useState(false);
      return (
        <SideSheet open={sideOpen} onClose={() => setSideOpen(false)} title="Outer Sheet">
          <button onClick={() => setQuickOpen(true)}>Open Inner Quick</button>
          <button>Outer Last</button>
          <QuickSheet open={quickOpen} onClose={() => setQuickOpen(false)} title="Inner Quick">
            <button>Inner Action</button>
          </QuickSheet>
        </SideSheet>
      );
    }

    render(<Stacked />);
    await settle();

    const trigger = screen.getByRole("button", { name: "Open Inner Quick" });
    trigger.focus();
    fireEvent.click(trigger);
    await settle();

    const innerDialog = screen.getByRole("dialog", { name: "Inner Quick" });
    expect(document.activeElement).toBe(innerDialog);

    const innerAction = screen.getByRole("button", { name: "Inner Action" });
    const closeBtns = screen.getAllByRole("button", { name: "Close" });
    const innerClose = closeBtns.find((b) => innerDialog.contains(b))!;

    // Tab wraps ONLY inside Inner Quick (never jumps into Outer Sheet)
    innerAction.focus();
    pressTab(false, innerAction);
    expect(document.activeElement).toBe(innerClose);

    // Escape closes Inner Quick only, returning focus to trigger inside Outer Sheet
    fireEvent.keyDown(document, { key: "Escape", bubbles: true, cancelable: true });
    await settle();
    expect(screen.queryByRole("dialog", { name: "Inner Quick" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Outer Sheet" })).toBeTruthy();
    expect(document.activeElement).toBe(trigger);

    // Outer Sheet now traps Tab again
    const outerLast = screen.getByRole("button", { name: "Outer Last" });
    const outerClose = screen.getByRole("button", { name: "Close" });
    outerLast.focus();
    pressTab(false, outerLast);
    expect(document.activeElement).toBe(outerClose);
  });
});
