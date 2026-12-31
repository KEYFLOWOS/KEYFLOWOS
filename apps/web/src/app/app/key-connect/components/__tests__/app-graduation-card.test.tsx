import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { REPLACEABLE_APP_CATEGORIES } from "@keyflow/shared";
import { AppGraduationCard } from "../app-graduation-card";

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => mockApiGet(...args),
  apiPost: (...args: unknown[]) => mockApiPost(...args),
}));

describe("AppGraduationCard (UH-09)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          businessId: "biz-1",
          categories: REPLACEABLE_APP_CATEGORIES,
          totalMonthlyLowCents: 41500,
          totalMonthlyHighCents: 227900,
          totalAnnualLowCents: 498000,
          totalAnnualHighCents: 2734800,
        },
      },
      error: null,
    });
  });

  it("renders all 15 replaceable SaaS categories and exact $415–$2,279/mo full-stack savings range", async () => {
    render(<AppGraduationCard businessId="biz-1" />);

    await waitFor(() => {
      expect(screen.getByText("15 replaceable categories")).toBeTruthy();
    });

    expect(screen.getByText(/Full stack potential: \$415–\$2,279\/mo/)).toBeTruthy();
    expect(screen.getByText("Scheduling & Appointments")).toBeTruthy();
    expect(screen.getByText("No-Code Workflow Automation Glue")).toBeTruthy();
  });

  it("enforces fail-closed 1-click decommission when SHA-256 archive gate fails and approves when verified", async () => {
    mockApiPost
      .mockResolvedValueOnce({
        data: null,
        error: "GRADUATION_GATES_UNMET: GATE_ARCHIVE_SNAPSHOT required",
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            approved: true,
            decommissionId: "decomm_scheduling_1",
          },
        },
        error: null,
      });

    render(<AppGraduationCard businessId="biz-1" />);

    await waitFor(() => {
      expect(screen.getByText("Scheduling & Appointments")).toBeTruthy();
    });

    const decommButtons = screen.getAllByRole("button", { name: /Decommission/i });
    fireEvent.click(decommButtons[0]);

    // Attempt without SHA-256 checksum -> fail-closed rejection surfaced
    fireEvent.click(screen.getByRole("button", { name: /Verify Gates/i }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("GRADUATION_GATES_UNMET");
    });

    // Provide 64-char SHA-256 checksum -> approved
    fireEvent.change(screen.getByLabelText("Archive SHA-256"), {
      target: { value: "a".repeat(64) },
    });
    fireEvent.click(screen.getByRole("button", { name: /Verify Gates/i }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain("decomm_scheduling_1");
    });
  });

  it("renders explicit error alert when catalog API fails without fabricating savings", async () => {
    mockApiGet.mockResolvedValueOnce({ data: null, error: "Forbidden" });
    render(<AppGraduationCard businessId="biz-1" />);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Forbidden");
    });
  });
});
