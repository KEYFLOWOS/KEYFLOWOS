import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CapabilityEnginesWorkbench } from "../capability-engines-workbench";

const mockApiPostSimple = vi.fn();

vi.mock("@/lib/api", () => ({
  apiPostSimple: (...args: unknown[]) => mockApiPostSimple(...args),
}));

vi.mock("sonner", () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
  },
}));

describe("CapabilityEnginesWorkbench (LC-D57 Stage 2C)", () => {
  beforeEach(() => {
    mockApiPostSimple.mockReset();
  });

  it("renders all 6 reusable horizontal engine tabs and executes FEFO allocation via live API", async () => {
    mockApiPostSimple.mockResolvedValueOnce({
      data: {
        allocation: {
          sku: "SKU-CONSUMABLE-01",
          requestedQty: 15,
          allocatedQty: 15,
          shortfallQty: 0,
          fulfilled: true,
          allocations: [
            {
              lotId: "lot-soon",
              lotNumber: "LOT-SOON-01",
              quantityAllocated: 10,
              unit: "EACH",
              expiresAt: "2027-01-01",
            },
            {
              lotId: "lot-fresh",
              lotNumber: "LOT-FRESH-02",
              quantityAllocated: 5,
              unit: "EACH",
              expiresAt: "2027-06-01",
            },
          ],
          skippedExpiredLotIds: ["lot-expired"],
        },
        expiryAlerts: [],
      },
    });

    render(<CapabilityEnginesWorkbench businessId="biz-test-1" />);

    expect(screen.getByRole("tab", { name: /FEFO Lots & UOM/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Recall \/ PM Cadence/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Credential Dispatch/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Commission Split/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Split-Payer Billing/i })).toBeTruthy();
    expect(screen.getByRole("tab", { name: /Dues & CE\/CME/i })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Run FEFO Allocation/i }));

    await waitFor(() => {
      expect(mockApiPostSimple).toHaveBeenCalledWith(
        "/businesses/biz-test-1/reusable-capabilities/lots/allocate-fefo",
        expect.objectContaining({ sku: "SKU-CONSUMABLE-01", requestedQty: 15 })
      );
      expect(screen.getByText("LOT-SOON-01")).toBeTruthy();
    });
  });

  it("switches to Split-Payer Billing tab and calls live split-payer API", async () => {
    mockApiPostSimple.mockResolvedValueOnce({
      data: {
        totalMinor: 120_000,
        deductibleAppliedMinor: 15_000,
        primaryShareMinor: 84_000,
        secondaryShareMinor: 36_000,
        lines: [],
      },
    });

    render(<CapabilityEnginesWorkbench businessId="biz-test-2" />);
    fireEvent.click(screen.getByRole("tab", { name: /Split-Payer Billing/i }));
    fireEvent.click(screen.getByRole("button", { name: /Calculate Split-Payer Invoice/i }));

    await waitFor(() => {
      expect(mockApiPostSimple).toHaveBeenCalledWith(
        "/businesses/biz-test-2/reusable-capabilities/billing/split-payer",
        expect.objectContaining({ totalMinor: 120_000 })
      );
      expect(screen.getByText("$840.00")).toBeTruthy();
      expect(screen.getByText("$360.00")).toBeTruthy();
    });
  });
});
