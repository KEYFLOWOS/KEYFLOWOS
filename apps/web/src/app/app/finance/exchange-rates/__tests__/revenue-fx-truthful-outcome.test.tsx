/**
 * DISCARDED-ANSWER-DRAIN-MONEY (RND-B packet 5 — Revenue Actions & FX T1 slice):
 *
 * 1. ExchangeRatesPage: refused createExchangeRate / deleteExchangeRate must toast the
 *    server error, keep rows and form state intact, and never toast false success.
 * 2. RevenueActionsTab: refused completeRevenueAction after a one-click execution must
 *    not silently remove the still-PENDING action locally; refused reconcileRevenueActions
 *    must toast the server error.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const {
  toast,
  fetchExchangeRates,
  createExchangeRate,
  deleteExchangeRate,
  fetchRevenueActions,
  completeRevenueAction,
  dismissRevenueAction,
  snoozeRevenueAction,
  reconcileRevenueActions,
  sendInvoiceReminder,
  resendInvoiceReceipt,
  sendStaleQuoteFollowUp,
  convertQuoteToInvoice,
} = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
  fetchExchangeRates: vi.fn(),
  createExchangeRate: vi.fn(),
  deleteExchangeRate: vi.fn(),
  fetchRevenueActions: vi.fn(),
  completeRevenueAction: vi.fn(),
  dismissRevenueAction: vi.fn(),
  snoozeRevenueAction: vi.fn(),
  reconcileRevenueActions: vi.fn(),
  sendInvoiceReminder: vi.fn(),
  resendInvoiceReceipt: vi.fn(),
  sendStaleQuoteFollowUp: vi.fn(),
  convertQuoteToInvoice: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_fx_t1",
}));
vi.mock("@/components/layout/unified-page-shell", () => ({
  UnifiedPageShell: ({ children, headerActions }: { children: React.ReactNode; headerActions?: React.ReactNode }) => (
    <div>
      <div>{headerActions}</div>
      {children}
    </div>
  ),
}));
vi.mock("@/components/key/key-agent", () => ({ openKey: vi.fn() }));
vi.mock("@/app/app/commerce/components/collections-scoring-panel", () => ({
  CollectionsScoringPanel: () => null,
}));
vi.mock("@/lib/api/finance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/finance")>();
  return {
    ...actual,
    fetchExchangeRates,
    createExchangeRate,
    deleteExchangeRate,
  };
});
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchRevenueActions,
    completeRevenueAction,
    dismissRevenueAction,
    snoozeRevenueAction,
    reconcileRevenueActions,
    sendInvoiceReminder,
    resendInvoiceReceipt,
    sendStaleQuoteFollowUp,
    convertQuoteToInvoice,
  };
});

import ExchangeRatesPage from "../page";
import { RevenueActionsTab } from "@/app/app/commerce/components/revenue-actions-tab";

const FX_RATE_FIXTURE = {
  id: "fx_1",
  fromCurrency: "USD",
  toCurrency: "TTD",
  rate: 6.78,
  date: "2026-12-19T00:00:00.000Z",
  source: "manual",
};

const REVENUE_ACTION_FIXTURE = {
  id: "ra_1",
  businessId: "biz_fx_t1",
  type: "OVERDUE_INVOICE" as const,
  status: "PENDING" as const,
  priority: 1,
  title: "Invoice INV-901 overdue",
  detail: "14 days past due",
  relatedType: "invoice",
  relatedId: "inv_901",
  amountAtRisk: 1200,
  createdAt: "2026-12-19T00:00:00.000Z",
  updatedAt: "2026-12-19T00:00:00.000Z",
};

describe("RND-B T1 Revenue Actions & Exchange Rates truthful mutation outcomes", () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.warning.mockReset();
    fetchExchangeRates.mockReset().mockResolvedValue({ data: { items: [FX_RATE_FIXTURE] }, error: null });
    createExchangeRate.mockReset();
    deleteExchangeRate.mockReset();
    fetchRevenueActions.mockReset().mockResolvedValue({ data: { items: [REVENUE_ACTION_FIXTURE] }, error: null });
    completeRevenueAction.mockReset();
    dismissRevenueAction.mockReset();
    snoozeRevenueAction.mockReset();
    reconcileRevenueActions.mockReset();
    sendInvoiceReminder.mockReset();
    resendInvoiceReceipt.mockReset();
    sendStaleQuoteFollowUp.mockReset();
    convertQuoteToInvoice.mockReset();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ExchangeRatesPage: refused delete and refused create toast error, keep row and form intact, and never toast success", async () => {
    deleteExchangeRate.mockResolvedValue({ data: null, error: "Forbidden: finance admin required", status: 403 });
    createExchangeRate.mockResolvedValue({ data: null, error: "Duplicate rate for date", status: 409 });

    render(<ExchangeRatesPage />);
    await screen.findByText("6.78000000");

    // Refused delete must keep the row and toast error
    const delBtn = screen.getAllByRole("button").find((b) => b.querySelector("svg.text-red-500"));
    expect(delBtn).toBeTruthy();
    fireEvent.click(delBtn!);
    await waitFor(() => expect(deleteExchangeRate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: finance admin required"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("6.78000000")).toBeTruthy();

    // Refused create must toast error and keep form open
    fireEvent.click(screen.getByRole("button", { name: /Add Rate/i }));
    fireEvent.change(screen.getByLabelText("Exchange rate"), { target: { value: "6.80" } });
    const dateInput = document.querySelector('input[type="date"]') as HTMLInputElement;
    fireEvent.change(dateInput, { target: { value: "2026-12-19" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Rate/i }));

    await waitFor(() => expect(createExchangeRate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Duplicate rate for date"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Create Rate/i })).toBeTruthy();
  });

  it("RevenueActionsTab: refused completeRevenueAction keeps action visible and refused reconcile toasts error", async () => {
    sendInvoiceReminder.mockResolvedValue({ data: { delivered: true }, error: null });
    completeRevenueAction.mockResolvedValue({ data: null, error: "Forbidden: cannot complete revenue action", status: 403 });
    reconcileRevenueActions.mockResolvedValue({ data: null, error: "Forbidden: revenue write required", status: 403 });

    render(<RevenueActionsTab businessId="biz_fx_t1" currency="TTD" />);
    await screen.findByText("Invoice INV-901 overdue");

    // Refused reconcile must toast error
    fireEvent.click(screen.getByRole("button", { name: /Scan|Reconcile|Refresh/i }));
    await waitFor(() => expect(reconcileRevenueActions).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: revenue write required"));

    // Send reminder succeeds, but completeRevenueAction is refused: action must NOT disappear locally
    fireEvent.click(screen.getByLabelText("Expand"));
    fireEvent.click(screen.getByRole("button", { name: /Send reminder/i }));
    await waitFor(() => expect(completeRevenueAction).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Forbidden: cannot complete revenue action")));
    expect(screen.getByText("Invoice INV-901 overdue")).toBeTruthy();
  });
});
