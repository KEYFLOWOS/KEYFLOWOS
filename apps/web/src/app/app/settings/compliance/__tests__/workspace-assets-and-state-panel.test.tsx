import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { WorkspaceAssetsAndStatePanel } from "../workspace-assets-and-state-panel";

const mockApiGet = vi.fn();
const mockApiPostSimple = vi.fn();
const mockApiPut = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => mockApiGet(...args),
  apiPostSimple: (...args: unknown[]) => mockApiPostSimple(...args),
  apiPut: (...args: unknown[]) => mockApiPut(...args),
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}));

describe("WorkspaceAssetsAndStatePanel (LC-D57 Stage 2D)", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPostSimple.mockReset();
    mockApiPut.mockReset();
  });

  it("loads persisted workspace state and previews Non-PHI intake field filtering", async () => {
    mockApiGet.mockResolvedValueOnce({
      data: {
        businessId: "biz-1",
        state: { siteAssets: [], inventoryLots: [], updatedAt: null },
        summary: {
          asOf: "2027-01-01T00:00:00.000Z",
          complianceMode: "NON_PHI_PRACTICE",
          expiryAlerts: [],
          cadenceActions: [],
          expiringCredentialsCount: 0,
          lapsedMembershipsCount: 0,
          trackedAssetsCount: 2,
          trackedLotsCount: 4,
        },
      },
    });
    mockApiPostSimple.mockResolvedValueOnce({
      data: {
        mode: "NON_PHI_PRACTICE",
        allowedFields: [{ key: "fullName", label: "Full Name" }],
        hiddenFields: [{ key: "diagnosis", label: "Diagnosis" }],
      },
    });

    render(<WorkspaceAssetsAndStatePanel businessId="biz-1" />);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith("/businesses/biz-1/reusable-capabilities/state");
      expect(screen.getByText("2")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Preview Intake Field Boundary/i }));

    await waitFor(() => {
      expect(mockApiPostSimple).toHaveBeenCalledWith(
        "/businesses/biz-1/reusable-capabilities/intake/filter-fields",
        expect.objectContaining({ fields: expect.any(Array) })
      );
      expect(screen.getByText("Diagnosis")).toBeTruthy();
    });
  });
});
