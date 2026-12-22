/**
 * RND-B Packet 5 (Receipts & Lead Forms T1 drain):
 *
 * Deleting a receipt (/app/continental-ops/receipts) or deleting/toggling a lead
 * form (LeadFormsPanel) must check `{ error }` via `showRefusal` instead of
 * removing the row from state, emitting events, or toasting success on 403/409.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { REFUSAL_TOAST_ID } from "@/lib/failure-kit";

const {
  toast,
  fetchReceipts,
  createReceipt,
  deleteReceipt,
  updateLeadForm,
  deleteLeadForm,
  fetchLeadFormSubmissions,
  emitEvent,
} = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
  fetchReceipts: vi.fn(),
  createReceipt: vi.fn(),
  deleteReceipt: vi.fn(),
  updateLeadForm: vi.fn(),
  deleteLeadForm: vi.fn(),
  fetchLeadFormSubmissions: vi.fn(),
  emitEvent: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_r1_t1",
}));
vi.mock("@/components/layout/unified-page-shell", () => ({
  UnifiedPageShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/ui/data-table", () => ({
  DataTable: ({
    data,
    columns,
  }: {
    data: Array<Record<string, unknown>>;
    columns: Array<{ key: string; render?: (r: Record<string, unknown>) => React.ReactNode; getValue?: (r: Record<string, unknown>) => unknown }>;
  }) => (
    <div>
      {data.map((row, idx) => (
        <div key={String(row.id ?? idx)} data-testid={`row-${String(row.id)}`}>
          {columns.map((col) => (
            <span key={col.key}>
              {col.render ? col.render(row) : col.getValue ? String(col.getValue(row)) : String(row[col.key] ?? "")}
            </span>
          ))}
        </div>
      ))}
    </div>
  ),
}));
vi.mock("@/lib/api/continental-ops", () => ({
  fetchReceipts,
  createReceipt,
  deleteReceipt,
}));
vi.mock("@/lib/module-events", () => ({
  moduleEvents: { emit: emitEvent, on: vi.fn(), off: vi.fn() },
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    updateLeadForm,
    deleteLeadForm,
    fetchLeadFormSubmissions,
  };
});

import ReceiptsPage from "../page";
import { LeadFormsPanel } from "../../../marketing/components/lead-forms-panel";

const RECEIPT_ROW = {
  id: "rcpt_t1_1",
  receiptNumber: "RCP-001",
  invoiceId: "inv_t1_1",
  invoice: { invoiceNumber: "INV-001" },
  amount: 250,
  paymentMethod: "cash",
  receivedAt: "2026-12-18T12:00:00.000Z",
};

const FORM_ROW = {
  id: "form_t1_1",
  businessId: "biz_r1_t1",
  name: "Clinic Intake Form",
  description: "New enquiry intake",
  fields: [{ name: "email", label: "Email", type: "email", required: true }],
  isActive: true,
  settings: {},
  _count: { submissions: 0 },
  createdAt: "2026-12-18T12:00:00.000Z",
  updatedAt: "2026-12-18T12:00:00.000Z",
};

describe("RND-B T1 drain: Receipts & Lead Forms truthful refusal outcomes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchReceipts.mockResolvedValue({ data: { items: [RECEIPT_ROW] }, error: null });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ReceiptsPage refuses 403 delete without removing the receipt row or toasting success", async () => {
    deleteReceipt.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: revenue requires write access",
      status: 403,
    });

    render(<ReceiptsPage />);
    await screen.findByText("RCP-001");

    const row = screen.getByTestId("row-rcpt_t1_1");
    const deleteBtn = row.querySelector("button") as HTMLButtonElement;
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(deleteReceipt).toHaveBeenCalledWith("biz_r1_t1", "rcpt_t1_1");
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("RCP-001")).toBeInTheDocument();
  });

  it("LeadFormsPanel refuses 403 toggle without mutating state or toasting success", async () => {
    updateLeadForm.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: crm requires write access",
      status: 403,
    });
    const setForms = vi.fn();

    render(
      <LeadFormsPanel
        businessId="biz_r1_t1"
        forms={[FORM_ROW as never]}
        setForms={setForms}
      />,
    );

    const toggleBtn = screen.getByRole("button", { name: /deactivate form/i });
    fireEvent.click(toggleBtn);

    await waitFor(() => {
      expect(updateLeadForm).toHaveBeenCalledWith("biz_r1_t1", "form_t1_1", { isActive: false });
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(setForms).not.toHaveBeenCalled();
  });

  it("LeadFormsPanel refuses 403 delete without mutating state, emitting delete event, or toasting success", async () => {
    deleteLeadForm.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: crm requires write access",
      status: 403,
    });
    const setForms = vi.fn();

    render(
      <LeadFormsPanel
        businessId="biz_r1_t1"
        forms={[FORM_ROW as never]}
        setForms={setForms}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /delete form/i }));
    const confirmDeleteBtn = await screen.findByRole("button", { name: /^delete$/i });
    fireEvent.click(confirmDeleteBtn);

    await waitFor(() => {
      expect(deleteLeadForm).toHaveBeenCalledWith("biz_r1_t1", "form_t1_1");
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(setForms).not.toHaveBeenCalled();
    expect(emitEvent).not.toHaveBeenCalled();
  });
});
