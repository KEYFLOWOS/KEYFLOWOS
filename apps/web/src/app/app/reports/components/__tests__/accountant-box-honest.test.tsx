/**
 * ACCOUNTANT-BOX-HONEST (FU-L-012, RND-B packet 6):
 *
 * (a) A 503 answer never mentions "email service" and never overclaims "Nothing was sent"
 *     (a proxy 503 can arrive after upstream delivery started).
 * (b) After a refused send, focus moves back to the Send email button (not left stranded
 *     on the dialog container) while the refusal alert remains announced.
 * (c) A request that hangs past the bounded wait stops "sending", says the send could not
 *     be confirmed (never "nothing was sent"), and unlocks Escape / Cancel so the box closes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const { sendAccountantExportEmail, toast } = vi.hoisted(() => ({
  sendAccountantExportEmail: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return { ...actual, sendAccountantExportEmail };
});

import { SendAccountantExportModal } from "@/components/finance/send-accountant-export-modal";

describe("FU-L-012 (ACCOUNTANT-BOX-HONEST): honest 503 wording, post-refusal focus, bounded timeout", () => {
  beforeEach(() => {
    sendAccountantExportEmail.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  it("(a) a 503 answer shows no 'email service', no server text, and does not overclaim 'Nothing was sent'", async () => {
    sendAccountantExportEmail.mockResolvedValue({
      data: null,
      error: "Service Unavailable: upstream gateway timeout",
      status: 503,
    });

    render(
      <SendAccountantExportModal
        businessId="biz_l012"
        start="2026-11-01"
        end="2026-11-30"
        defaultEmail="cpa@firm.test"
        onClose={vi.fn()}
        onSavedDefault={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Send email/i }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).not.toMatch(/email service/i);
    expect(alert.textContent).not.toMatch(/upstream gateway/i);
    expect(alert.textContent).not.toMatch(/nothing was sent/i);
    expect(alert.textContent).toMatch(/couldn't confirm/i);
  });

  it("(b) after a refused send, focus returns to the Send email button while the alert is announced", async () => {
    sendAccountantExportEmail.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: module 'revenue' requires read access",
      status: 403,
    });

    render(
      <SendAccountantExportModal
        businessId="biz_l012"
        start="2026-11-01"
        end="2026-11-30"
        defaultEmail="cpa@firm.test"
        onClose={vi.fn()}
        onSavedDefault={vi.fn()}
      />,
    );

    const sendBtn = screen.getByRole("button", { name: /Send email/i });
    sendBtn.focus();
    fireEvent.click(sendBtn);

    await screen.findByRole("alert");
    await waitFor(() => {
      expect(document.activeElement).toBe(sendBtn);
    });
  });

  it("(c) a hung request ends after the bounded wait, says send could not be confirmed, and unlocks Escape/Cancel", async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    sendAccountantExportEmail.mockReturnValue(new Promise(() => {}));

    render(
      <SendAccountantExportModal
        businessId="biz_l012"
        start="2026-11-01"
        end="2026-11-30"
        defaultEmail="cpa@firm.test"
        onClose={onClose}
        onSavedDefault={vi.fn()}
      />,
    );

    const sendBtn = screen.getByRole("button", { name: /Send email/i });
    fireEvent.click(sendBtn);
    expect(sendBtn).toBeDisabled();

    // Advance past the 30s bounded wait
    await act(async () => {
      await vi.advanceTimersByTimeAsync(31_000);
    });

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/couldn't confirm the send/i);
    expect(alert.textContent).toMatch(/check with your accountant/i);
    expect(alert.textContent).not.toMatch(/nothing was sent/i);
    expect(sendBtn).not.toBeDisabled();

    // Escape now closes the modal
    fireEvent.keyDown(document.activeElement ?? document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
