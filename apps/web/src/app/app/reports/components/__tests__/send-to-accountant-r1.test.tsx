/**
 * SEND-TO-ACCOUNTANT round 1 (board P348; review A of 2283c25e). The harness is send-to-accountant.test.tsx's: the
 * shared SendAccountantExportModal opened from a button, the send stubbed and held by hand.
 *
 *   SR-01  RED-BEFORE  (S1, S2) a send is asked once however often Send is pressed before the box re-renders (submit()
 *                      had no guard of its own; only `disabled` stopped a second send, a second email)
 *   SR-02  pin         (S1, S2) while a send is in flight, Send email is disabled, and Send without saving cannot be
 *                      pressed (a send withdraws it; were it shown, it would be disabled)
 *   SR-03  RED-BEFORE  (S3) an Escape that ends an IME composition is the box's too: it does not reach the window
 *                      (where the app's Escape shortcut listens), and it does not close the box
 *   SR-04  pin         (S4) while every control is disabled, Tab keeps focus on the box
 *   SR-05  pin         (S5) the box is aria-busy while a send is in flight, and not after
 *   SR-06  RED-BEFORE  (L1) when a send starts, focus moves to the box (the Send button it was on is disabled, and
 *                      focus dropped to the page's body)
 *   SR-07  RED-BEFORE  (L2) a workspace with no mail sender is told so in plain words ("Nothing was sent: email isn't
 *                      set up for this workspace yet."), and the server's operator text (RESEND_API_KEY) is not shown
 *   SR-07b RED-BEFORE  (sweep S2 review MINOR) a 503 is not said to be a missing mail sender: this route answers no
 *                      sender with a 400 and a mail failure with a 500, so a 503 is the service in front of it; the box
 *                      says the email service did not answer, and still shows no server text
 *   SR-08  RED-BEFORE  (L3) the box says what it sends in plain words, with no brand: "Sends the accountant export ZIP
 *                      for <start> to <end> as an email attachment." (its description too)
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import React, { useState } from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const sendAccountantExportEmail = vi.fn();
vi.mock("@/lib/client", () => ({
  sendAccountantExportEmail: (...args: unknown[]) => sendAccountantExportEmail(...args),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";
import { SendAccountantExportModal } from "@/components/finance/send-accountant-export-modal";

const START = "2026-11-01";
const END = "2026-11-28";
/** The server's answer when no mail sender is configured (accountant-export-email.service.ts). */
const NO_SENDER = "Email sender is not configured. Set RESEND_API_KEY and EMAIL_FROM_ADDRESS to enable accountant emails.";
/** The server's binding refusal of a saveRecipient (connector-exports.ts). */
const SAVE_REFUSAL = "Insufficient permissions: saving the accountant's email address, which receives the business's books (the accountant export), needs settings admin access (you have none)";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open the box</button>
      {open && (
        <SendAccountantExportModal businessId="biz_sr" start={START} end={END} defaultEmail={null} mayRemember onClose={() => setOpen(false)} onSavedDefault={() => undefined} />
      )}
    </>
  );
}
function openBox() {
  render(<Harness />);
  const opener = screen.getByRole("button", { name: "Open the box" });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: "acct@firm.test" } });
}
/** A send held until `release` is called with the server's answer. */
function holdSends() {
  const releases: Array<(v: unknown) => void> = [];
  sendAccountantExportEmail.mockImplementation(() => new Promise((resolve) => { releases.push(resolve); }));
  return releases;
}
const sendButton = () => screen.getByRole("button", { name: /send email/i });

beforeEach(() => {
  sendAccountantExportEmail.mockReset();
  vi.mocked(toast.error).mockClear();
});
afterEach(() => cleanup());

describe("SEND-TO-ACCOUNTANT R1: one send at a time, said plainly (review A)", () => {
  it("SR-01 RED-BEFORE: Send pressed twice before the box re-renders asks for one send", async () => {
    const releases = holdSends();
    openBox();
    // Two presses in one batch: the second sees the button as it was (not yet disabled).
    act(() => { sendButton().click(); sendButton().click(); });
    await waitFor(() => expect(sendAccountantExportEmail).toHaveBeenCalled());
    expect(sendAccountantExportEmail, "one email, not two").toHaveBeenCalledTimes(1);
    await act(async () => { releases.forEach((r) => r({ data: { to: "acct@firm.test", savedAsDefault: false }, error: null })); });
  });

  it("SR-02 pin: while a send is in flight, Send email and Send without saving are disabled", async () => {
    // A refused save first, so "Send without saving" is offered.
    sendAccountantExportEmail.mockResolvedValueOnce({ data: null, error: SAVE_REFUSAL, status: 403 });
    openBox();
    fireEvent.click(sendButton());
    const unsaved = await screen.findByRole("button", { name: /send without saving/i });
    const releases = holdSends();
    fireEvent.click(unsaved);
    await waitFor(() => expect(sendAccountantExportEmail).toHaveBeenCalledTimes(2));
    // "Send without saving" cannot be pressed again mid-send: it is withdrawn when a send starts (or, if shown, disabled).
    const again = screen.queryByRole("button", { name: /send without saving/i });
    expect(again === null || (again as HTMLButtonElement).disabled, "Send without saving pressable mid-send").toBe(true);
    expect(sendButton()).toBeDisabled();
    await act(async () => { releases[0]({ data: { to: "acct@firm.test", savedAsDefault: false }, error: null }); });
  });

  it("SR-03 RED-BEFORE: an Escape that ends an IME composition neither reaches the window nor closes the box", () => {
    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    try {
      openBox();
      fireEvent.keyDown(document.activeElement ?? document, { key: "Escape", isComposing: true });
      fireEvent.keyDown(document.activeElement ?? document, { key: "Escape", keyCode: 229 });
      expect(onWindow.mock.calls.filter(([e]) => (e as KeyboardEvent).key === "Escape"), "an Escape reached the window").toEqual([]);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    } finally {
      window.removeEventListener("keydown", onWindow);
    }
  });

  it("SR-04 pin: while every control is disabled, Tab keeps focus on the box", async () => {
    const releases = holdSends();
    openBox();
    fireEvent.click(sendButton());
    await waitFor(() => expect(sendButton()).toBeDisabled());
    const dialog = screen.getByRole("dialog");
    expect(fireEvent.keyDown(document.activeElement ?? document, { key: "Tab" }), "Tab is kept in the box").toBe(false);
    expect(document.activeElement).toBe(dialog);
    expect(fireEvent.keyDown(document.activeElement ?? document, { key: "Tab", shiftKey: true })).toBe(false);
    expect(document.activeElement).toBe(dialog);
    await act(async () => { releases[0]({ data: { to: "acct@firm.test", savedAsDefault: false }, error: null }); });
  });

  it("SR-05 pin: the box is aria-busy while a send is in flight, and not after", async () => {
    const releases = holdSends();
    openBox();
    expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-busy");
    fireEvent.click(sendButton());
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true"));
    await act(async () => { releases[0]({ data: null, error: "Nothing to export", status: 422 }); });
    await waitFor(() => expect(screen.getByRole("dialog")).not.toHaveAttribute("aria-busy"));
  });

  it("SR-06 RED-BEFORE: when a send starts, focus moves to the box, not the page's body", async () => {
    const releases = holdSends();
    openBox();
    const send = sendButton();
    send.focus();
    fireEvent.click(send);
    await waitFor(() => expect(send).toBeDisabled());
    // At 2283c25e: the focused Send button is disabled and focus drops to <body>.
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
    await act(async () => { releases[0]({ data: { to: "acct@firm.test", savedAsDefault: false }, error: null }); });
  });

  it("SR-07 RED-BEFORE: no mail sender: plain words, and the server's operator text is not shown", async () => {
    sendAccountantExportEmail.mockResolvedValue({ data: null, error: NO_SENDER, status: 400 });
    openBox();
    fireEvent.click(sendButton());
    const said = await screen.findByRole("alert");
    // At 2283c25e: "Nothing was sent. Email sender is not configured. Set RESEND_API_KEY and EMAIL_FROM_ADDRESS…".
    expect(said).toHaveTextContent("Nothing was sent: email isn't set up for this workspace yet.");
    expect(document.body.textContent).not.toMatch(/RESEND_API_KEY|EMAIL_FROM_ADDRESS/);
    expect(vi.mocked(toast.error).mock.calls.map(([m]) => String(m)).join(" ")).not.toMatch(/RESEND_API_KEY|EMAIL_FROM_ADDRESS/);
  });

  it("SR-07b RED-BEFORE: a 503 is not claimed to be a missing mail sender, and shows no server text", async () => {
    sendAccountantExportEmail.mockResolvedValue({ data: null, error: "Service Unavailable: mail provider unreachable (RESEND_API_KEY rate limit)", status: 503 });
    openBox();
    fireEvent.click(sendButton());
    // FU-L-012: a proxy 503 may arrive after upstream delivery started, so it never says "email service" or "Nothing was sent".
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't confirm the send because KEYFLOWOS didn't answer. Check with your accountant before sending again.",
    );
    expect(document.body.textContent).not.toMatch(/isn't set up/);
    expect(document.body.textContent).not.toMatch(/RESEND_API_KEY|mail provider unreachable/);
  });

  it("SR-08 RED-BEFORE: the box says what it sends with no brand, the end date set apart from the next word", () => {
    openBox();
    const dialog = screen.getByRole("dialog");
    const line = `Sends the accountant export ZIP for ${START} to ${END} as an email attachment.`;
    // At 2283c25e: "... as an email attachment via Keyflow's mailer."
    expect(dialog).toHaveAccessibleDescription(line);
    expect(dialog.textContent).not.toMatch(/Keyflow/);
  });
});
