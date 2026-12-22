// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { REFUSAL_TOAST_ID } from "@/lib/failure-kit";

const { apiGetMock, apiPostMock, apiPatchMock, apiDeleteMock, toastErrorMock, toastSuccessMock } =
  vi.hoisted(() => ({
    apiGetMock: vi.fn(),
    apiPostMock: vi.fn(),
    apiPatchMock: vi.fn(),
    apiDeleteMock: vi.fn(),
    toastErrorMock: vi.fn(),
    toastSuccessMock: vi.fn(),
  }));

vi.mock("@/lib/api", () => ({
  apiGet: apiGetMock,
  apiPost: apiPostMock,
  apiPatch: apiPatchMock,
  apiDelete: apiDeleteMock,
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz-t1-001",
}));

vi.mock("sonner", () => ({
  toast: {
    error: toastErrorMock,
    success: toastSuccessMock,
  },
}));

vi.mock("../../../marketplace/components/inventory-command-center", () => ({
  InventoryCommandCenter: ({
    onCreatePO,
    onDeleteWarehouse,
  }: {
    onCreatePO: () => void;
    onDeleteWarehouse: (id: string) => void;
  }) => (
    <div>
      <button onClick={onCreatePO}>Trigger Create PO</button>
      <button onClick={() => onDeleteWarehouse("wh-1")}>Trigger Delete WH</button>
    </div>
  ),
}));

vi.mock("@/components/ui/confirm-dialog", () => ({
  ConfirmDialog: ({
    open,
    onConfirm,
  }: {
    open: boolean;
    onConfirm: () => void;
  }) => (open ? <button onClick={onConfirm}>Confirm Delete WH</button> : null),
}));

import { CommerceInventoryWrapper } from "../../../commerce/components/commerce-inventory-wrapper";
import DevelopersSettingsPage from "../page";
import { AutopilotLoops } from "../../../automations/components/autopilot-loops";

const LOOP_FIXTURE = {
  id: "loop-1",
  loopType: "payment_recovery",
  name: "Payment Recovery",
  description: "Follows up overdue invoices",
  enabled: true,
  riskTier: 2,
  config: {},
  stats: { totalRuns: 3, totalActionsCreated: 2, totalItemsMatched: 4 },
  lastRunAt: null,
  nextRunAt: null,
  intervalMin: 60,
  runs: [],
};

describe("RND-B T1/T5 truthful failure outcomes — Developers, Commerce Inventory & Autopilot Loops", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("CommerceInventoryWrapper: refused PO create keeps modal open with refusal alert and toast; thrown warehouse delete surfaces refusal", async () => {
    apiGetMock.mockResolvedValue({ data: [], error: null, status: 200 });
    apiPostMock.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: expenses requires write access (you have read)",
      status: 403,
    });
    apiDeleteMock.mockRejectedValue(new Error("Connection reset during delete"));

    render(<CommerceInventoryWrapper businessId="biz-t1-001" />);
    await waitFor(() => {
      expect(apiGetMock).toHaveBeenCalledTimes(4);
    });

    fireEvent.click(screen.getByText("Trigger Create PO"));
    expect(screen.getByText("New purchase order")).toBeTruthy();

    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        expect.stringContaining("expenses"),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    // Modal must stay open with visible alert instead of closing silently
    expect(screen.getByText("New purchase order")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("expenses");

    // Close modal and trigger warehouse delete network throw
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(screen.getByText("Trigger Delete WH"));
    fireEvent.click(screen.getByText("Confirm Delete WH"));

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        expect.stringContaining("Connection reset during delete"),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(screen.getByRole("alert").textContent).toContain("Connection reset during delete");
  });

  it("DevelopersSettingsPage: network error on loadKeys shows refusal alert instead of 'No API keys yet'", async () => {
    apiGetMock.mockRejectedValue(new Error("API gateway unreachable"));

    render(<DevelopersSettingsPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.getByRole("alert").textContent).toContain("API gateway unreachable");
    expect(screen.queryByText("No API keys yet")).toBeNull();
    expect(toastErrorMock).toHaveBeenCalledWith(
      expect.stringContaining("API gateway unreachable"),
      expect.objectContaining({ id: REFUSAL_TOAST_ID }),
    );
  });

  it("AutopilotLoops: refused toggleLoop & runNow show refusal toast and alert; failed initial load shows error instead of empty state", async () => {
    // 1. Failed initial load must NOT falsely display "No delegation loops available."
    apiGetMock.mockResolvedValueOnce({
      data: null,
      error: "Insufficient permissions: automations requires read access (you have none)",
      status: 403,
    });

    const { unmount } = render(<AutopilotLoops businessId="biz-t1-001" />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
    expect(screen.queryByText("No delegation loops available.")).toBeNull();
    unmount();

    // 2. Loaded loop: refused toggleLoop and refused runNow both surface refusal toast + alert
    vi.clearAllMocks();
    apiGetMock.mockResolvedValue({ data: [LOOP_FIXTURE], error: null, status: 200 });
    apiPatchMock.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: automations requires write access (you have read)",
      status: 403,
    });
    apiPostMock.mockResolvedValue({
      data: null,
      error: "Loop run rate limit exceeded",
      status: 429,
    });

    render(<AutopilotLoops businessId="biz-t1-001" />);

    await waitFor(() => {
      expect(screen.getByText("Payment Recovery")).toBeTruthy();
    });

    fireEvent.click(screen.getByLabelText("Disable loop"));

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        expect.stringContaining("automations"),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(screen.getByRole("alert").textContent).toContain("automations");

    fireEvent.click(screen.getByText("Run"));

    await waitFor(() => {
      expect(toastErrorMock).toHaveBeenCalledWith(
        expect.stringContaining("Loop run rate limit exceeded"),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(screen.getByRole("alert").textContent).toContain("Loop run rate limit exceeded");
  });
});
