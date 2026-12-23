import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockApiGet = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  apiGet: mockApiGet,
}));

import { SupplierSourceRiskPanel } from "../supplier-source-risk-panel";

describe("SupplierSourceRiskPanel", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("stays collapsed on mount, fetches live source-risk and landed-costs on expand, and renders both tabs in tenant currency", async () => {
    mockApiGet
      .mockResolvedValueOnce({
        data: {
          businessId: "biz_proc_1",
          totalProducts: 6,
          productsAtRisk: 2,
          riskDistribution: { critical: 1, high: 1, medium: 0, low: 0, none: 4 },
          products: [
            {
              productId: "prod_ite_shell",
              productName: "Custom ITE Acoustic Shell",
              riskLevel: "high",
              riskScore: 65,
              supplierCount: 1,
              hasBackupSource: false,
              avgLeadTimeDays: 18,
              signals: [
                {
                  type: "single_supplier",
                  severity: "high",
                  message: "Single supplier dependency",
                },
              ],
            },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            productId: "prod_ite_shell",
            productName: "Custom ITE Acoustic Shell",
            sourceCost: 1200,
            shippingEstimate: 144,
            dutiesEstimate: 180,
            packagingCost: 36,
            transactionCost: 33.6,
            landedCostEstimate: 1593.6,
            currency: "TTD",
            hasSourceLinks: true,
            sourceCount: 1,
            breakdown: {
              sourceCostPct: 75.3,
              shippingPct: 9.0,
              dutiesPct: 11.3,
              packagingPct: 2.3,
              transactionPct: 2.1,
            },
          },
        ],
        error: null,
      });

    render(<SupplierSourceRiskPanel businessId="biz_proc_1" />);
    expect(mockApiGet).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("supplier-risk-toggle"));

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith(
        "/commerce/businesses/biz_proc_1/insights/source-risk",
      );
      expect(mockApiGet).toHaveBeenCalledWith(
        "/commerce/businesses/biz_proc_1/insights/landed-costs",
      );
    });

    expect(await screen.findByText("Custom ITE Acoustic Shell")).toBeInTheDocument();
    expect(screen.getByText(/Single supplier dependency/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Landed Costs/i }));
    const table = await screen.findByTestId("landed-costs-table");
    expect(table.textContent).toContain("TTD 1,593.60");
    expect(table.textContent).toContain("TTD 1,200.00");
  });

  it("handles split-scope refusal honestly without crashing or faking zeros", async () => {
    mockApiGet
      .mockResolvedValueOnce({
        data: {
          businessId: "biz_proc_2",
          totalProducts: 3,
          productsAtRisk: 0,
          riskDistribution: { critical: 0, high: 0, medium: 0, low: 0, none: 3 },
          products: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: "Insufficient permissions: revenue read scope required",
      });

    render(<SupplierSourceRiskPanel businessId="biz_proc_2" />);
    fireEvent.click(screen.getByTestId("supplier-risk-toggle"));

    expect(await screen.findByTestId("source-risk-summary")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Landed Costs/i }));
    const err = await screen.findByTestId("landed-costs-error");
    expect(err.textContent).toMatch(/revenue read scope required/i);
    expect(screen.queryByTestId("landed-costs-table")).toBeNull();
  });
});
