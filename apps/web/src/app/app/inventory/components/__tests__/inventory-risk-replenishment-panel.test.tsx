import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockApiGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  apiGet: mockApiGet,
}));

import { InventoryRiskReplenishmentPanel } from "../inventory-risk-replenishment-panel";

describe("InventoryRiskReplenishmentPanel", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("stays collapsed by default, fetches live /insights/inventory-risk on expand, and loads at-risk SKU into E05 EOQ planner", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        businessId: "biz_inv_1",
        totalProducts: 12,
        outOfStockCount: 1,
        lowStockCount: 2,
        unverifiedCount: 1,
        products: [
          {
            productId: "prod_hearing_batt",
            productName: "Size 312 Hearing Aid Batteries",
            inventoryMode: "tracked",
            fulfillmentModel: "own_stock",
            totalQty: 2,
            reservedQty: 0,
            availableQty: 2,
            hasReorderThreshold: true,
            riskLevel: "high",
            signals: [
              {
                type: "low_stock",
                severity: "high",
                message: "Low stock at Main Clinic: 2 units (reorder at 10)",
              },
            ],
          },
        ],
      },
      error: null,
    });

    render(<InventoryRiskReplenishmentPanel businessId="biz_inv_1" procurementVisible={false} />);

    // Collapsed by default: zero extra network call on initial mount
    expect(mockApiGet).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("inventory-risk-eoq-toggle"));

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith(
        "/commerce/businesses/biz_inv_1/insights/inventory-risk",
      );
    });

    expect(await screen.findByText("Size 312 Hearing Aid Batteries")).toBeInTheDocument();
    expect(screen.getByTestId("inventory-risk-summary").textContent).toContain("12");
    expect(screen.getByText(/Engine E05 · 0 LLM calls/i)).toBeInTheDocument();

    // Load at-risk SKU into deterministic EOQ planner
    fireEvent.click(screen.getByRole("button", { name: /Load in EOQ Planner/i }));
    expect(screen.getByTestId("eoq-plan-output").textContent).toMatch(/Reorder \d+ units/);

    // Procurement link remains hidden when procurementVisible is false (W11-WEB-INVENTORY-REFUSALS)
    expect(screen.queryByTestId("eoq-procurement-link")).toBeNull();
  });

  it("renders an honest error alert on risk scan refusal and validates invalid EOQ inputs without crashing", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: null,
      error: "Insufficient permissions: storefront read scope required",
    });

    render(<InventoryRiskReplenishmentPanel businessId="biz_inv_2" procurementVisible={true} />);
    fireEvent.click(screen.getByTestId("inventory-risk-eoq-toggle"));

    const errBox = await screen.findByTestId("inventory-risk-error");
    expect(errBox.textContent).toMatch(/storefront read scope required/i);
    expect(screen.queryByTestId("inventory-risk-summary")).toBeNull();

    // Procurement link appears when procurementVisible is true and reorder is triggered
    expect(screen.getByTestId("eoq-procurement-link")).toHaveAttribute("href", "/app/procurement/new");

    // Negative control: invalid negative demand value fails closed with validation message
    fireEvent.change(screen.getByLabelText("Monthly demand series"), {
      target: { value: "10, -5, 12" },
    });
    expect(screen.getByTestId("eoq-validation-error").textContent).toMatch(/non-negative/i);
    expect(screen.queryByTestId("eoq-plan-output")).toBeNull();
  });
});
