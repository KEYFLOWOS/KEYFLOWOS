/**
 * FU-L-071 / SEND-OUTCOME-WORDS (RND-B Packet 2):
 * - Shared sendOutcome/toastSendOutcome derives truthful wording from server
 *   `error` and `delivered` flags.
 * - usePipelineActions.handleSendReminder never claims "Reminder sent" when the
 *   server returns `{ delivered: false }`.
 * - InvoicesHubPage ("Send reminder" menu item) submits to
 *   `sendInvoiceReminder` with `{ recipientEmail, message }` and reports
 *   `delivered: false` as logged-not-emailed rather than "Reminder sent".
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, renderHook, act } from "@testing-library/react";
import { toast } from "sonner";
import { sendOutcome } from "@/lib/send-outcome";
import type { Invoice } from "@/lib/client";

const sendInvoiceReminderMock = vi.fn();
const resendInvoiceReceiptMock = vi.fn();
const fetchInvoicesMock = vi.fn();
const fetchContactsMock = vi.fn();
const fetchProductsMock = vi.fn();
const getGmailStatusMock = vi.fn();
const pushMock = vi.fn();

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), back: vi.fn() }),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
  },
}));

vi.mock("@/lib/workspace", () => ({
  refreshWorkspace: vi.fn(async () => "biz_send_outcome"),
  getStoredBusinessId: vi.fn(() => "biz_send_outcome"),
  getCachedBusiness: vi.fn(() => ({ id: "biz_send_outcome", currency: "TTD" })),
}));

vi.mock("@/components/whatsapp/whatsapp-document-share", () => ({
  useWhatsAppDocumentShare: () => ({ open: vi.fn(), dialog: null }),
}));

vi.mock("@/lib/client", () => ({
  sendInvoiceReminder: (...args: unknown[]) => sendInvoiceReminderMock(...args),
  resendInvoiceReceipt: (...args: unknown[]) => resendInvoiceReceiptMock(...args),
  fetchInvoices: (...args: unknown[]) => fetchInvoicesMock(...args),
  fetchContacts: (...args: unknown[]) => fetchContactsMock(...args),
  fetchProducts: (...args: unknown[]) => fetchProductsMock(...args),
  getGmailStatus: (...args: unknown[]) => getGmailStatusMock(...args),
  updateQuoteStatus: vi.fn(),
  deleteQuote: vi.fn(),
  convertQuoteToInvoice: vi.fn(),
  createQuote: vi.fn(),
  updateInvoiceStatus: vi.fn(),
  markInvoicePaid: vi.fn(),
  recordInvoicePayment: vi.fn(),
  deleteInvoice: vi.fn(),
  createInvoice: vi.fn(),
  bulkUpdateInvoices: vi.fn(),
  bulkUpdateQuotes: vi.fn(),
  createInvoicePaymentLink: vi.fn(),
}));

import { usePipelineActions } from "@/app/app/finance/hooks/use-pipeline-actions";
import InvoicesHubPage from "@/app/app/commerce/invoices/page";

const SENT_INVOICE: Invoice = {
  id: "inv_rem_1",
  invoiceNumber: "INV-2026-009",
  status: "SENT",
  total: 450,
  currency: "TTD",
  issueDate: "2026-12-01T00:00:00.000Z",
  dueDate: "2026-12-10T00:00:00.000Z",
  contactId: "ct_rem_1",
  contact: { firstName: "Nadia", lastName: "Khan", email: "nadia@clinic.example" },
  items: [],
  payments: [],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("sendOutcome helper (FU-L-071 / SEND-OUTCOME-WORDS)", () => {
  it("maps reminder delivered:true, delivered:false, and error accurately", () => {
    expect(sendOutcome({ data: { delivered: true }, error: null }, "reminder")).toEqual({
      level: "success",
      message: "Reminder sent",
      ok: true,
      delivered: true,
    });
    expect(sendOutcome({ data: { delivered: false }, error: null }, "reminder")).toEqual({
      level: "warning",
      message: "Reminder logged but not emailed: this customer has no email address",
      ok: true,
      delivered: false,
    });
    expect(sendOutcome({ data: null, error: "Gmail is not connected" }, "reminder")).toEqual({
      level: "error",
      message: "Gmail is not connected",
      ok: false,
      delivered: false,
    });
  });

  it("maps receipt delivered:false and success:false truthfully", () => {
    expect(sendOutcome({ data: { delivered: false }, error: null }, "receipt").level).toBe("warning");
    expect(sendOutcome({ data: { success: false }, error: null }, "receipt").level).toBe("error");
    expect(sendOutcome({ data: { success: true }, error: null }, "receipt")).toEqual({
      level: "success",
      message: "Receipt resent",
      ok: true,
      delivered: true,
    });
  });
});

describe("usePipelineActions.handleSendReminder (FU-L-071)", () => {
  it("warns logged-not-emailed when delivered is false instead of claiming Reminder sent", async () => {
    sendInvoiceReminderMock.mockResolvedValue({ data: { delivered: false, channel: "manual" }, error: null });
    const { result } = renderHook(() =>
      usePipelineActions({
        businessId: "biz_send_outcome",
        invoices: [SENT_INVOICE],
        setInvoices: vi.fn(),
        setQuotes: vi.fn(),
        loadData: vi.fn(async () => undefined),
        onSelectInvoice: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handleSendReminder(SENT_INVOICE, "", "Checking in");
    });

    expect(sendInvoiceReminderMock).toHaveBeenCalledWith("biz_send_outcome", "inv_rem_1", {
      recipientEmail: "",
      message: "Checking in",
    });
    expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/logged but not emailed/i));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("toasts Reminder sent only when delivered is true", async () => {
    sendInvoiceReminderMock.mockResolvedValue({ data: { delivered: true, channel: "email" }, error: null });
    const { result } = renderHook(() =>
      usePipelineActions({
        businessId: "biz_send_outcome",
        invoices: [SENT_INVOICE],
        setInvoices: vi.fn(),
        setQuotes: vi.fn(),
        loadData: vi.fn(async () => undefined),
        onSelectInvoice: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.handleSendReminder(SENT_INVOICE, "nadia@clinic.example", "Please review");
    });

    expect(toast.success).toHaveBeenCalledWith("Reminder sent");
    expect(toast.warning).not.toHaveBeenCalled();
  });
});

describe("InvoicesHubPage Send reminder door (FU-L-071 / SEND-OUTCOME-WORDS)", () => {
  it("posts recipientEmail and message to sendInvoiceReminder and warns on delivered:false", async () => {
    fetchInvoicesMock.mockResolvedValue({ data: [SENT_INVOICE], error: null });
    fetchContactsMock.mockResolvedValue({ data: { contacts: [] }, error: null });
    fetchProductsMock.mockResolvedValue({ data: [], error: null });
    getGmailStatusMock.mockResolvedValue({ data: { connected: true, email: "ops@clinic.example" }, error: null });
    sendInvoiceReminderMock.mockResolvedValue({ data: { delivered: false, channel: "manual" }, error: null });

    render(<InvoicesHubPage />);

    await waitFor(() => expect(screen.getByText("INV-2026-009")).toBeTruthy());

    // Open row menu (last button in the invoice row) and click "Send reminder"
    const row = screen.getByText("INV-2026-009").closest("tr")!;
    const rowButtons = row.querySelectorAll("button");
    const menuTrigger = rowButtons[rowButtons.length - 1]!;
    fireEvent.click(menuTrigger);

    const remindBtn = await screen.findByRole("button", { name: /send reminder/i });
    fireEvent.click(remindBtn);

    const dialog = await screen.findByRole("dialog", { name: /send payment reminder/i });
    expect(dialog).toBeTruthy();

    const emailInput = screen.getByLabelText(/recipient email/i) as HTMLInputElement;
    expect(emailInput.value).toBe("nadia@clinic.example");

    const messageInput = screen.getByLabelText(/message/i);
    fireEvent.change(messageInput, { target: { value: "Friendly follow-up on INV-2026-009." } });

    const submitBtn = screen.getByRole("button", { name: /^send$/i });
    fireEvent.click(submitBtn);

    await waitFor(() =>
      expect(sendInvoiceReminderMock).toHaveBeenCalledWith("biz_send_outcome", "inv_rem_1", {
        recipientEmail: "nadia@clinic.example",
        message: "Friendly follow-up on INV-2026-009.",
      }),
    );

    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringMatching(/logged but not emailed/i)));
    expect(toast.success).not.toHaveBeenCalled();
  });
});
