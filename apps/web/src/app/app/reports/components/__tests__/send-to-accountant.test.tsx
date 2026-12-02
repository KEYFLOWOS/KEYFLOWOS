/**
 * SEND-TO-ACCOUNTANT (board P348; journey H9; rescoped on the CONTRADICTION in #273 7247844523, option (a)).
 *
 * Money > Reports already offers the send (the "Send to accountant" button and the shared SendAccountantExportModal:
 * the recipient's email, pre-filled from Business.accountantEmail and kept with "Remember", the page's period, and the
 * existing POST .../accountant-export/email). Journey H9 fails at it because the box is not a dialog: it is a plain
 * fixed div, with no dialog role, no accessible name, and no Escape, so neither a screen reader nor H9's
 * getByRole("dialog") finds it. The box becomes a modal dialog:
 *
 *   STA-01  the box is a dialog: role="dialog", aria-modal="true", named by its title, described by the period line
 *   STA-02  focus moves into the box on open (the recipient field) and returns to the button that opened it on close
 *   STA-03  Escape closes it (the topmost layer takes Escape); an Escape that ends an IME composition does not
 *   STA-04  while a send is in flight nothing closes it (Escape, Cancel, the X, the backdrop), and its fields and
 *           buttons cannot be used; once the send succeeds it closes
 *   STA-05  control: Cancel, the X and the backdrop close it as before when no send is in flight
 *   STA-06  Reports offers "Send to my accountant", which opens the dialog asking for the accountant's email
 *   STA-08  pin (FIX): Tab and Shift+Tab stay inside the box
 *   STA-09  pin (FIX): the box's Escape does not reach the window, where the app's Escape shortcut listens
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const sendAccountantExportEmail = vi.fn();
vi.mock("@/lib/client", () => ({
  sendAccountantExportEmail: (...args: unknown[]) => sendAccountantExportEmail(...args),
  fetchReport: vi.fn(async () => ({ data: null, error: "not in this test" })),
  downloadAccountantExport: vi.fn(),
  fetchFinanceSettings: vi.fn(async () => ({ data: { accountantEmail: null, mayChangeAccountantEmail: true }, error: null })),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/workspace", () => ({ refreshWorkspace: vi.fn(async () => "biz_sta"), getStoredBusinessId: () => "biz_sta" }));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ headerRight, children }: { headerRight?: React.ReactNode; children?: React.ReactNode }) => (
    <div>
      {headerRight}
      {children}
    </div>
  ),
}));
vi.mock("@/components/keyflow/notes-trigger", () => ({ NotesTrigger: () => null }));
vi.mock("@/components/contacts", () => ({ ContactPickerDrawer: () => null }));
vi.mock("../executive-view", () => ({ ExecutiveView: () => null, AiBriefingCard: () => null }));
vi.mock("../revenue-view", () => ({ RevenueView: () => null }));
vi.mock("../expenses-view", () => ({ ExpensesView: () => null }));
vi.mock("../clients-view", () => ({ ClientsView: () => null }));
vi.mock("../bookings-view", () => ({ BookingsView: () => null }));
vi.mock("../marketing-view", () => ({ MarketingView: () => null }));
vi.mock("../cash-flow-forecast-view", () => ({ CashFlowForecastView: () => null }));
vi.mock("../BooksReportView", () => ({ BooksReportView: () => null }));
vi.mock("../export-pdf", () => ({ exportReportPDF: vi.fn(), exportReportCSV: vi.fn() }));
vi.mock("../revenue-reports-view", () => ({ RevenueReportsView: () => null }));

import { SendAccountantExportModal } from "@/components/finance/send-accountant-export-modal";
import ReportsPage from "../../page";

const START = "2026-11-01";
const END = "2026-11-28";

/** The Reports page's use of the box: a button opens it for the period, and closing it ends it. */
function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open the box</button>
      {open && (
        <SendAccountantExportModal
          businessId="biz_sta"
          start={START}
          end={END}
          defaultEmail={null}
          mayRemember
          onClose={() => setOpen(false)}
          onSavedDefault={() => undefined}
        />
      )}
    </>
  );
}

function openBox() {
  render(<Harness />);
  const opener = screen.getByRole("button", { name: "Open the box" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
}

/** The box, open or not, found by its title (whatever its role, so the controls read the same before and after). */
const box = () => screen.queryByText("Send accountant export");
const theBackdrop = () => document.querySelector<HTMLElement>("[data-testid='accountant-export-backdrop']") ?? (document.querySelector(".bg-black\\/50") as HTMLElement | null);

beforeEach(() => {
  sendAccountantExportEmail.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("Send accountant export is a modal dialog (SEND-TO-ACCOUNTANT, journey H9)", () => {
  it("STA-01: the box is a dialog, modal, named by its title and described by the period it sends", () => {
    openBox();
    // At 9449aa63: no element has the dialog role (a plain fixed div), so H9's getByRole("dialog") finds nothing.
    const dialog = screen.getByRole("dialog", { name: "Send accountant export" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription(new RegExp(`${START}.*${END}`));
  });

  it("STA-02: focus moves to the recipient field on open and returns to the button that opened the box on close", async () => {
    const opener = openBox();
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement), "focus is inside the box").toBe(true);
    expect(document.activeElement).toBe(screen.getByLabelText(/recipient email/i));

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(box()).toBeNull());
    expect(document.activeElement, "focus returns to the opener").toBe(opener);
  });

  it("STA-03: Escape closes the box; an Escape that ends an IME composition does not", async () => {
    openBox();
    expect(box()).not.toBeNull();

    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape", isComposing: true });
    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape", keyCode: 229 });
    expect(box(), "an Escape inside an IME composition leaves the box open").not.toBeNull();

    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape" });
    // At 9449aa63: the box has no Escape at all.
    await waitFor(() => expect(box(), "Escape closes the box").toBeNull());
  });

  it("STA-04: while a send is in flight nothing closes the box and nothing in it can be used; a successful send closes it", async () => {
    let answer: (value: unknown) => void = () => undefined;
    sendAccountantExportEmail.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    openBox();
    fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: "acct@firm.test" } });
    fireEvent.click(screen.getByRole("button", { name: /send email/i }));
    await waitFor(() => expect(sendAccountantExportEmail).toHaveBeenCalledTimes(1));

    // At 9449aa63: Cancel, the X and the backdrop each close the box mid-send.
    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape" });
    expect(box(), "Escape does not close the box while the send is in flight").not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(box(), "Cancel does not close the box while the send is in flight").not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(box(), "the X does not close the box while the send is in flight").not.toBeNull();
    const backdrop = theBackdrop();
    expect(backdrop, "the box has a backdrop").not.toBeNull();
    fireEvent.click(backdrop!);
    expect(box(), "the backdrop does not close the box while the send is in flight").not.toBeNull();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Close" })).toBeDisabled();
    expect(screen.getByLabelText(/recipient email/i)).toBeDisabled();
    expect(screen.getByLabelText(/cover note/i)).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /remember/i })).toBeDisabled();

    await act(async () => { answer({ data: { to: "acct@firm.test", savedAsDefault: false }, error: null }); });
    await waitFor(() => expect(box(), "a successful send closes the box").toBeNull());
  });

  it.each([
    ["Cancel", () => fireEvent.click(screen.getByRole("button", { name: "Cancel" }))],
    ["the X", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    ["the backdrop", () => fireEvent.click(theBackdrop()!)],
  ])("STA-05: control: %s closes the box when no send is in flight", async (_label, close) => {
    openBox();
    expect(box()).not.toBeNull();
    close();
    await waitFor(() => expect(box()).toBeNull());
    expect(sendAccountantExportEmail).not.toHaveBeenCalled();
  });
});

describe("Send accountant export keeps the keyboard in the box (SEND-TO-ACCOUNTANT pins)", () => {
  it("STA-08 pin: Tab from the last control goes to the first, Shift+Tab from the first to the last; the page behind is not reached", () => {
    openBox();
    const dialog = screen.getByRole("dialog");
    const recipient = screen.getByLabelText(/recipient email/i);
    // The first control in the box is its X, the last is Send email (disabled until an address is typed).
    fireEvent.change(recipient, { target: { value: "acct@firm.test" } });
    const first = screen.getByRole("button", { name: "Close" });
    const last = screen.getByRole("button", { name: /send email/i });
    last.focus();
    expect(fireEvent.keyDown(last, { key: "Tab" }), "Tab from the last control is kept in the box").toBe(false);
    expect(document.activeElement).toBe(first);
    expect(fireEvent.keyDown(first, { key: "Tab", shiftKey: true }), "Shift+Tab from the first is kept in the box").toBe(false);
    expect(document.activeElement).toBe(last);
    recipient.focus();
    expect(fireEvent.keyDown(recipient, { key: "Tab" }), "Tab between controls is the browser's").toBe(true);
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("STA-09 pin: the box's Escape does not reach the window (where the app's Escape shortcut listens)", async () => {
    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    try {
      openBox();
      fireEvent.keyDown(document.activeElement ?? document, { key: "Escape" });
      await waitFor(() => expect(box()).toBeNull());
      expect(onWindow.mock.calls.filter(([e]) => (e as KeyboardEvent).key === "Escape"), "the Escape reached the window").toEqual([]);
    } finally {
      window.removeEventListener("keydown", onWindow);
    }
  });
});

describe("Reports: 'Send to my accountant' (SEND-TO-ACCOUNTANT, journey H9)", () => {
  it("STA-06: Reports offers 'Send to my accountant', which opens the dialog asking for the accountant's email", async () => {
    render(<ReportsPage />);
    // At 9449aa63: the button is named "Send to accountant".
    const send = await screen.findByRole("button", { name: "Send to my accountant" });
    await waitFor(() => expect(send).toBeEnabled());
    fireEvent.click(send);
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toContainElement(screen.getByLabelText(/recipient email/i));
  });
});
