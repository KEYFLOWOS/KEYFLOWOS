/**
 * P307 R1 edge-case pins (D-331 / D-339):
 *   - <fieldset disabled> (and first-<legend> exemption)
 *   - tabindex="-1" children before first / after last
 *   - positive tabindex controls inside SideSheet (no escape to document)
 *   - radio groups scoped by (form, name), checked & unchecked
 *   - closed <details>/<summary>, visibility: hidden + visible descendant, inert
 *   - child e.preventDefault() on Tab respected
 *   - nested non-modal overlay-stack layer (ContactSelect listbox shape) keeps SideSheet Tab trap active
 *   - QuickSheet R6-4 (removed opener blurs), R8 A6 (higher layer keeps focus),
 *     P273-2 (distinct aria-labelledby IDs), and mid-exit inert / no double-close / reopen.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { useEffect, useRef, useState } from "react";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";

import { SideSheet, QuickSheet } from "../side-sheet";
import { useTopmostEscape } from "@/components/ui/overlay-stack";

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => cleanup());

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 35)); });

function pressTab(shiftKey = false, target: Element | Document = document.activeElement ?? document) {
  return fireEvent.keyDown(target, { key: "Tab", code: "Tab", shiftKey, bubbles: true, cancelable: true });
}

describe("P307 R1: focus trap edge cases", () => {
  it("excludes <fieldset disabled> controls while keeping controls inside its first <legend>", async () => {
    render(
      <SideSheet open onClose={() => {}} title="Fieldset Test">
        <fieldset disabled>
          <legend>
            <button>Legend Button</button>
          </legend>
          <input aria-label="Disabled Field" />
          <button>Fieldset Disabled Button</button>
        </fieldset>
      </SideSheet>,
    );
    await settle();

    const closeBtn = screen.getByRole("button", { name: "Close" });
    const legendBtn = screen.getByRole("button", { name: "Legend Button" });

    // Only Close and Legend Button are tabbable; Fieldset Disabled Button is skipped.
    legendBtn.focus();
    pressTab(false, legendBtn);
    expect(document.activeElement).toBe(closeBtn);

    pressTab(true, closeBtn);
    expect(document.activeElement).toBe(legendBtn);
  });

  it("traps focus when activeElement is a tabindex=-1 child before first or after last", async () => {
    render(
      <SideSheet open closeDisabled onClose={() => {}} title="Banner Focus">
        <div tabIndex={-1} data-testid="top-banner">Top error</div>
        <button>First Active</button>
        <button>Last Active</button>
        <div tabIndex={-1} data-testid="bottom-banner">Bottom summary</div>
      </SideSheet>,
    );
    await settle();

    const topBanner = screen.getByTestId("top-banner");
    const bottomBanner = screen.getByTestId("bottom-banner");
    const firstActive = screen.getByRole("button", { name: "First Active" });
    const lastActive = screen.getByRole("button", { name: "Last Active" });

    // Shift+Tab from top tabindex=-1 banner wraps to Last Active (does not escape!)
    topBanner.focus();
    expect(pressTab(true, topBanner)).toBe(false);
    expect(document.activeElement).toBe(lastActive);

    // Tab from top tabindex=-1 banner advances to First Active
    topBanner.focus();
    expect(pressTab(false, topBanner)).toBe(false);
    expect(document.activeElement).toBe(firstActive);

    // Tab from bottom tabindex=-1 banner wraps to First Active (does not escape!)
    bottomBanner.focus();
    expect(pressTab(false, bottomBanner)).toBe(false);
    expect(document.activeElement).toBe(firstActive);

    // Shift+Tab from bottom tabindex=-1 banner goes to Last Active
    bottomBanner.focus();
    expect(pressTab(true, bottomBanner)).toBe(false);
    expect(document.activeElement).toBe(lastActive);
  });

  it("cycles positive tabindex controls strictly inside the dialog without escaping to document", async () => {
    render(
      <div>
        <button>Outside Button</button>
        <SideSheet open onClose={() => {}} title="Positive TabIndex">
          <button tabIndex={2}>Second Positive</button>
          <button tabIndex={1}>First Positive</button>
          <button>Zero Control</button>
        </SideSheet>
      </div>,
    );
    await settle();

    const firstPos = screen.getByRole("button", { name: "First Positive" });
    const secondPos = screen.getByRole("button", { name: "Second Positive" });
    const closeBtn = screen.getByRole("button", { name: "Close" });
    const zeroCtrl = screen.getByRole("button", { name: "Zero Control" });

    // Order: tabIndex=1 -> tabIndex=2 -> Close (0) -> Zero Control (0) -> wrap to tabIndex=1
    firstPos.focus();
    expect(pressTab(false, firstPos)).toBe(false);
    expect(document.activeElement).toBe(secondPos);

    expect(pressTab(false, secondPos)).toBe(false);
    expect(document.activeElement).toBe(closeBtn);

    expect(pressTab(false, closeBtn)).toBe(false);
    expect(document.activeElement).toBe(zeroCtrl);

    expect(pressTab(false, zeroCtrl)).toBe(false);
    expect(document.activeElement).toBe(firstPos);

    // Reverse from tabIndex=1 wraps to Zero Control
    expect(pressTab(true, firstPos)).toBe(false);
    expect(document.activeElement).toBe(zeroCtrl);
  });

  it("scopes radio groups by (form, name) and keeps unchecked radios tabbable", async () => {
    render(
      <SideSheet open closeDisabled onClose={() => {}} title="Radio Groups">
        <form id="f1">
          <input type="radio" name="plan" aria-label="F1 A" defaultChecked />
          <input type="radio" name="plan" aria-label="F1 B" />
        </form>
        <form id="f2">
          <input type="radio" name="plan" aria-label="F2 A" />
          <input type="radio" name="plan" aria-label="F2 B" />
        </form>
      </SideSheet>,
    );
    await settle();

    const f1a = screen.getByLabelText("F1 A");
    const f2b = screen.getByLabelText("F2 B");

    // Shift+Tab from F1 A wraps to F2 B (F2 is a separate form with unchecked radios -> both tabbable)
    f1a.focus();
    pressTab(true, f1a);
    expect(document.activeElement).toBe(f2b);

    // Tab from F2 B wraps back to F1 A (checked winner of form f1)
    pressTab(false, f2b);
    expect(document.activeElement).toBe(f1a);
  });

  it("handles closed <details>/<summary>, visibility:hidden + visible descendant, and inert", async () => {
    render(
      <SideSheet open closeDisabled onClose={() => {}} title="Visibility & Details">
        <details>
          <summary>Toggle Details</summary>
          <button>Inside Closed Details</button>
        </details>
        <div style={{ visibility: "hidden" }}>
          <button>Invisible Child</button>
          <button style={{ visibility: "visible" }}>Visible Override</button>
        </div>
        <div data-testid="inert-wrap">
          <button>Inert Child</button>
        </div>
      </SideSheet>,
    );
    await settle();
    screen.getByTestId("inert-wrap").setAttribute("inert", "");

    const summary = screen.getByText("Toggle Details");
    const visibleOverride = screen.getByRole("button", { name: "Visible Override" });

    // Only summary and visibleOverride are tabbable
    visibleOverride.focus();
    pressTab(false, visibleOverride);
    expect(document.activeElement).toBe(summary);

    pressTab(true, summary);
    expect(document.activeElement).toBe(visibleOverride);
  });

  it("respects a child calling e.preventDefault() on Tab", async () => {
    render(
      <SideSheet open onClose={() => {}} title="Custom Tab Child">
        <button
          onKeyDown={(e) => {
            if (e.key === "Tab") e.preventDefault();
          }}
        >
          Custom Tab Button
        </button>
      </SideSheet>,
    );
    await settle();

    const customBtn = screen.getByRole("button", { name: "Custom Tab Button" });
    customBtn.focus();
    pressTab(false, customBtn);
    // Focus trap yielded because child prevented default
    expect(document.activeElement).toBe(customBtn);
  });

  it("keeps SideSheet Tab trap active while a nested non-modal overlay-stack listbox (ContactSelect shape) is open", async () => {
    function NestedListbox() {
      const listRef = useRef<HTMLDivElement>(null);
      useTopmostEscape(true, listRef, () => {});
      return (
        <div ref={listRef} role="listbox" aria-label="Contacts">
          <button>Alice</button>
        </div>
      );
    }

    render(
      <SideSheet open onClose={() => {}} title="With Dropdown">
        <NestedListbox />
      </SideSheet>,
    );
    await settle();

    const closeBtn = screen.getByRole("button", { name: "Close" });
    const aliceBtn = screen.getByRole("button", { name: "Alice" });

    aliceBtn.focus();
    pressTab(false, aliceBtn);
    expect(document.activeElement).toBe(closeBtn);
  });
});

describe("P307 R1: QuickSheet R6-4, R8 A6, P273-2, and mid-exit inert/reopen", () => {
  it("R6-4: blurs active element inside exiting QuickSheet when opener was removed from DOM", async () => {
    function Harness() {
      const [showOpener, setShowOpener] = useState(true);
      const [open, setOpen] = useState(false);
      return (
        <div>
          {showOpener && (
            <button onClick={() => setOpen(true)}>Ephemeral Opener</button>
          )}
          <QuickSheet open={open} onClose={() => setOpen(false)} title="Ephemeral">
            <button
              onClick={() => {
                setShowOpener(false);
                setOpen(false);
              }}
            >
              Delete & Close
            </button>
          </QuickSheet>
        </div>
      );
    }

    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Ephemeral Opener" });
    opener.focus();
    fireEvent.click(opener);
    await settle();

    const action = screen.getByRole("button", { name: "Delete & Close" });
    action.focus();
    fireEvent.click(action);
    await settle();

    expect(document.activeElement).toBe(document.body);
  });

  it("P273-2: two open QuickSheets with identical titles have distinct aria-labelledby IDs", async () => {
    render(
      <>
        <QuickSheet open onClose={() => {}} title="Confirm"><p>One</p></QuickSheet>
        <QuickSheet open onClose={() => {}} title="Confirm"><p>Two</p></QuickSheet>
      </>,
    );
    await settle();

    const dialogs = screen.getAllByRole("dialog", { name: "Confirm" });
    expect(dialogs).toHaveLength(2);
    const id0 = dialogs[0].getAttribute("aria-labelledby");
    const id1 = dialogs[1].getAttribute("aria-labelledby");
    expect(id0).toBeTruthy();
    expect(id1).toBeTruthy();
    expect(id0).not.toBe(id1);
  });

  it("R8 A6: QuickSheet open frame does not steal focus from a higher modal layer opened in the same commit", async () => {
    function HigherDialog({ open }: { open: boolean }) {
      const ref = useRef<HTMLDivElement>(null);
      const btnRef = useRef<HTMLButtonElement>(null);
      useTopmostEscape(open, ref, () => {});
      useEffect(() => {
        if (open) btnRef.current?.focus();
      }, [open]);
      if (!open) return null;
      return (
        <div ref={ref} role="dialog" aria-modal="true" aria-label="Higher">
          <button ref={btnRef}>Higher Focus</button>
        </div>
      );
    }

    render(
      <>
        <QuickSheet open onClose={() => {}} title="Lower Quick"><button>Lower</button></QuickSheet>
        <HigherDialog open />
      </>,
    );
    await settle();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Higher Focus" }));
  });

  it("sets inert during QuickSheet exit, ignores mid-exit Close clicks, and restores dialog on mid-exit reopen", async () => {
    const onClose = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(true);
      return (
        <div>
          <button onClick={() => setOpen(true)}>Reopen</button>
          <QuickSheet
            open={open}
            onClose={() => {
              onClose();
              setOpen(false);
            }}
            title="Exit Guard"
          >
            <button>Inside Action</button>
          </QuickSheet>
        </div>
      );
    }

    render(<Harness />);
    await settle();

    const dialog = screen.getByRole("dialog", { name: "Exit Guard" });
    const closeBtn = screen.getByRole("button", { name: "Close" });
    fireEvent.click(closeBtn);

    // Immediately while exiting: role="dialog" gone, inert set, second click does not re-fire onClose
    expect(screen.queryByRole("dialog", { name: "Exit Guard" })).toBeNull();
    expect(dialog.hasAttribute("inert")).toBe(true);
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Reopen mid-exit -> dialog role & non-inert & focus trap restored
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    await settle();
    const reopened = screen.getByRole("dialog", { name: "Exit Guard" });
    expect(reopened.hasAttribute("inert")).toBe(false);
    const inside = screen.getByRole("button", { name: "Inside Action" });
    const reopenClose = screen.getByRole("button", { name: "Close" });
    inside.focus();
    pressTab(false, inside);
    expect(document.activeElement).toBe(reopenClose);
  });
});
