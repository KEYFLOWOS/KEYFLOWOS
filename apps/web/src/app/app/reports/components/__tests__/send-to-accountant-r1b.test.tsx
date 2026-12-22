/**
 * SEND-TO-ACCOUNTANT round 1, review B (board P348; P231 worker, real Chromium): the survivors review A's round left. The
 * harness is send-to-accountant-r1.test.tsx's. (The box's Escape reaching the window under real keyboard input is a
 * browser-only defect, pinned live in e2e/journeys/accountant-box-keys.spec.ts.)
 *
 *   SB-01  pin  another layer open above the box (one registered with the overlay stack after it) has the Tab key: the
 *               box does not trap it (the trap that ignored isTopmostLayer survived)
 *   SB-02  pin  Tab while every control is disabled throws nothing (the no-focusable branch removed survived: focus
 *               stayed only because the default was prevented before `undefined.focus()` threw)
 *   SB-03  pin  focus outside the box (on the page behind it): Tab enters at the box's first control, Shift+Tab at its
 *               last (the "outside" check removed survived)
 *   SB-05  pin  (FIX) with a layer open above the box, Escape is that layer's: it closes, and the box stays (the box's
 *               capture-phase Escape acts only while the box is the topmost layer)
 *   SB-04  RED-BEFORE  a send that throws is said ("Nothing was sent: the export could not be sent. Try again.") and
 *               leaves the box usable: Send is enabled again, and Cancel closes it (inFlight reset in the finally); at
 *               2283c25e the rejection escaped submit() unhandled and nothing was said
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useRef, useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const sendAccountantExportEmail = vi.fn();
vi.mock("@/lib/client", () => ({
  sendAccountantExportEmail: (...args: unknown[]) => sendAccountantExportEmail(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SendAccountantExportModal } from "@/components/finance/send-accountant-export-modal";
import { useOverlayLayer } from "@/components/ui/overlay-stack";

/** A layer opened above the box (as a list or a confirm opened from it would be). */
function LayerAbove({ onClose = () => {} }: { onClose?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useOverlayLayer(true, ref, onClose);
  return <div ref={ref} role="listbox" aria-label="Layer above"><button type="button">Above one</button><button type="button">Above two</button></div>;
}

function Harness({ withLayerAbove = false }: { withLayerAbove?: boolean }) {
  const [open, setOpen] = useState(false);
  const [above, setAbove] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open the box</button>
      <button type="button">Behind the box</button>
      {withLayerAbove && <button type="button" onClick={() => setAbove(true)}>Open a layer above</button>}
      {open && (
        <SendAccountantExportModal businessId="biz_sb" start="2026-11-01" end="2026-11-28" defaultEmail={null} mayRemember onClose={() => setOpen(false)} onSavedDefault={() => undefined} />
      )}
      {above && <LayerAbove onClose={() => setAbove(false)} />}
    </>
  );
}
function openBox(withLayerAbove = false) {
  render(<Harness withLayerAbove={withLayerAbove} />);
  fireEvent.click(screen.getByRole("button", { name: "Open the box" }));
  fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: "acct@firm.test" } });
}
const sendButton = () => screen.getByRole("button", { name: /send email/i });

beforeEach(() => {
  sendAccountantExportEmail.mockReset();
});
afterEach(() => cleanup());

describe("SEND-TO-ACCOUNTANT R1 (review B): the box's keyboard, every branch", () => {
  it("SB-01 pin: a layer above the box has the Tab key; the box does not trap it", () => {
    openBox(true);
    fireEvent.click(screen.getByRole("button", { name: "Open a layer above" }));
    const aboveTwo = screen.getByRole("button", { name: "Above two" });
    aboveTwo.focus();
    // The box's last control is not focused, so its trap would not wrap from here; Tab from the layer's last control is
    // the layer's (or the browser's), not the box's: the box neither prevents it nor moves focus into itself.
    expect(fireEvent.keyDown(aboveTwo, { key: "Tab" }), "the box took a Tab that belongs to the layer above").toBe(true);
    expect(document.activeElement).toBe(aboveTwo);
  });

  it("SB-05 pin: with a layer above the box, Escape closes that layer and the box stays", () => {
    openBox(true);
    fireEvent.click(screen.getByRole("button", { name: "Open a layer above" }));
    const above = screen.getByRole("button", { name: "Above one" });
    above.focus();
    fireEvent.keyDown(above, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "Layer above" }), "the layer above closes").toBeNull();
    expect(screen.getByRole("dialog"), "the box stays").toBeInTheDocument();
  });

  it("SB-02 pin: Tab while every control is disabled throws nothing", async () => {
    let release: (v: unknown) => void = () => {};
    sendAccountantExportEmail.mockImplementation(() => new Promise((resolve) => { release = resolve; }));
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => { errors.push(e.error ?? e.message); e.preventDefault(); };
    window.addEventListener("error", onError);
    try {
      openBox();
      fireEvent.click(sendButton());
      await waitFor(() => expect(sendButton()).toBeDisabled());
      fireEvent.keyDown(document.activeElement ?? document, { key: "Tab" });
      fireEvent.keyDown(document.activeElement ?? document, { key: "Tab", shiftKey: true });
      expect(errors, "an error thrown in the box's key listener").toEqual([]);
      expect(document.activeElement).toBe(screen.getByRole("dialog"));
    } finally {
      window.removeEventListener("error", onError);
      await act(async () => { release({ data: { to: "acct@firm.test", savedAsDefault: false }, error: null }); });
    }
  });

  it("SB-03 pin: focus on the page behind: Tab enters at the box's first control, Shift+Tab at its last", () => {
    openBox();
    const behind = screen.getByRole("button", { name: "Behind the box" });
    behind.focus();
    expect(fireEvent.keyDown(behind, { key: "Tab" })).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Close" }));
    behind.focus();
    expect(fireEvent.keyDown(behind, { key: "Tab", shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(sendButton());
  });

  it("SB-04 RED-BEFORE: a send that throws is said, and leaves the box usable: Send enabled again, and Cancel closes it", async () => {
    sendAccountantExportEmail.mockRejectedValue(new TypeError("Failed to fetch"));
    const errors: unknown[] = [];
    const onRejection = (e: PromiseRejectionEvent) => { errors.push(e.reason); e.preventDefault(); };
    window.addEventListener("unhandledrejection", onRejection);
    try {
      openBox();
      await act(async () => { fireEvent.click(sendButton()); });
      // R1 (review B): the failure is said (at 2283c25e the rejection escaped submit() unhandled, and nothing was said).
      expect(await screen.findByRole("alert")).toHaveTextContent("Nothing was sent: the export could not be sent. Try again.");
      expect(errors, "the failure escaped as an unhandled rejection").toEqual([]);
      await waitFor(() => expect(sendButton()).not.toBeDisabled());
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      window.removeEventListener("unhandledrejection", onRejection);
    }
  });
});
