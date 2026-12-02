/**
 * FU-REMINDER-HONESTY (web half): the "Send reminders" card on the money action cards never claims a reminder that
 * did not go out. sendInvoiceReminder (lib/client.ts) answers a refusal as { data: null, error } and does not throw,
 * so the card's catch never saw one and it said "Reminders sent to N clients" when the server refused every one (a
 * 409 for an invoice paid or voided since the list was read, a 403 for a member without revenue write). A reminder
 * the server answered with delivered: false (no email on file: logged, not emailed) did not go out either.
 *
 *   RH-M01  every send delivered: one success toast with the real count
 *   RH-M02  a refused send: no success toast; the refusal is shown in the server's words (FAILURE-KIT showRefusal)
 *   RH-M03  some delivered and some refused: no success toast; the toast says how many of how many went out
 *   RH-M04  answered delivered: false: no success toast; the card says it was not emailed
 *   RH-M05  a thrown send (network): no success toast
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { clickAndSettle } from "@/test/settle";

const toastMock = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  message: vi.fn(),
  loading: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), toastMock), Toaster: () => null }));

const sendInvoiceReminderMock = vi.fn();
vi.mock("@/lib/client", () => ({
  sendInvoiceReminder: (...args: unknown[]) => sendInvoiceReminderMock(...args),
  sendStaleQuoteFollowUp: vi.fn(),
}));

import { MoneyActionCards } from "../money-action-cards";
import { REFUSAL_TOAST_ID } from "@/lib/failure-kit";

const PAID_409 = "A reminder can only be sent for a SENT, OVERDUE or PARTIALLY_PAID invoice; this invoice is PAID";

function overdue(n: number) {
  return Array.from({ length: n }, (_, i) => ({ id: `inv_${i + 1}`, status: "OVERDUE" })) as never[];
}

function overview(count: number) {
  return { overdueInvoiceCount: count, overdueInvoices: 100 * count } as never;
}

async function pressSendReminders(n: number) {
  render(<MoneyActionCards overview={overview(n)} invoices={overdue(n)} quotes={[]} businessId="biz_m_1" />);
  await clickAndSettle(screen.getByRole("button", { name: /Send reminders/ }));
}

/** Every string any toast was called with. */
function toastedText(): string {
  const all = [toastMock.success, toastMock.error, toastMock.warning, toastMock.info, toastMock.message].flatMap((m) =>
    m.mock.calls.map((c) => [c[0], (c[1] as { description?: unknown } | undefined)?.description].filter(Boolean).join(" ")),
  );
  return all.join(" | ");
}

const DELIVERED = { data: { delivered: true, channel: "email", paymentUrl: null }, error: null };

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("Money action cards: Send reminders says only what went out (FU-REMINDER-HONESTY)", () => {
  it("RH-M01 every send delivered: one success toast with the real count", async () => {
    sendInvoiceReminderMock.mockResolvedValue(DELIVERED);
    await pressSendReminders(3);
    expect(sendInvoiceReminderMock).toHaveBeenCalledTimes(3);
    expect(toastMock.success).toHaveBeenCalledTimes(1);
    expect(String(toastMock.success.mock.calls[0][0])).toMatch(/Reminders sent to 3 clients/);
    expect(toastMock.error).not.toHaveBeenCalled();
  });

  it("RH-M02 a refused send: no success toast; the refusal is shown in the server's words via showRefusal", async () => {
    sendInvoiceReminderMock.mockResolvedValue({ data: null, error: PAID_409 });
    await pressSendReminders(1);
    expect(toastMock.success).not.toHaveBeenCalled();
    const refusal = toastMock.error.mock.calls.find((c) => (c[1] as { id?: string } | undefined)?.id === REFUSAL_TOAST_ID);
    expect(refusal, "the refusal goes through the failure kit's one refusal toast").toBeTruthy();
    expect(String(refusal![0])).toContain(PAID_409);
    expect(toastedText()).not.toMatch(/Reminders? sent to/);
  });

  it("RH-M03 some delivered and some refused: no success toast; the toast says how many of how many went out", async () => {
    sendInvoiceReminderMock
      .mockResolvedValueOnce(DELIVERED)
      .mockResolvedValueOnce({ data: null, error: PAID_409 })
      .mockResolvedValueOnce(DELIVERED);
    await pressSendReminders(3);
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(toastedText()).toMatch(/2 of 3/);
    expect(toastedText()).toContain(PAID_409);
    expect(toastedText()).not.toMatch(/sent to 3/);
  });

  it("RH-M04 answered delivered: false: no success toast; the card says it was not emailed", async () => {
    sendInvoiceReminderMock.mockResolvedValue({ data: { delivered: false, channel: "manual", paymentUrl: null }, error: null });
    await pressSendReminders(1);
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(toastedText()).toMatch(/not emailed/i);
    expect(toastedText()).not.toMatch(/Reminders? sent to/);
  });

  it("RH-M05 a thrown send (network): no success toast", async () => {
    sendInvoiceReminderMock.mockRejectedValue(new Error("Failed to fetch"));
    await pressSendReminders(2);
    expect(toastMock.success).not.toHaveBeenCalled();
    expect(toastMock.error).toHaveBeenCalled();
  });
});
