import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

const mockApiGet = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => mockApiGet(...args),
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_evening_sweep_test",
}));

import { EveningSweepPanel } from "../evening-sweep-panel";

beforeEach(() => {
  mockApiGet.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("B03 EveningSweepPanel: deterministic evening sweep & weekly accountability rollup", () => {
  it("renders bottlenecks, DNC suppression badge, exact business currency, carry-over items, and 7-day rollup", async () => {
    mockApiGet.mockResolvedValue({
      data: {
        businessId: "biz_evening_sweep_test",
        sweptAtIso: "2026-12-22T22:00:00Z",
        llmCalls: 0,
        engine: "deterministic-evening-sweep-v1",
        summary: {
          overdueInvoicesCount: 2,
          overdueTotalCents: 145000,
          dncSuppressedOverdueCount: 1,
          unansweredEnquiriesCount: 1,
          pendingApprovalsCount: 1,
          unconfirmedTomorrowBookingsCount: 2,
          totalActionableBottlenecks: 4,
        },
        bottlenecks: [
          {
            id: "bn_inv_1",
            entityType: "invoice",
            entityId: "inv_1",
            rootCause: "DNC_SUPPRESSED_CONTACT",
            title: "INV-0102 overdue 14d (DNC contact)",
            commercialImpactCents: 85000,
            ageHours: 336,
            dncEligible: false,
            recommendedAction: "Do not auto-message; review manually per DNC preference.",
            requiresApproval: true,
          },
        ],
        carryOverForMorningBrief: ["Follow up on 2 unconfirmed tomorrow bookings"],
        weeklyRollup: {
          periodDays: 7,
          completedBookings: 18,
          cancelledOrNoShowBookings: 2,
          paidInvoicesCount: 11,
          paidRevenueCents: 920000,
          outstandingInvoicesCount: 2,
          outstandingCents: 145000,
          bookingCompletionRatePct: 90,
        },
      },
      error: null,
    });

    render(<EveningSweepPanel currency="USD" />);

    expect(await screen.findByTestId("evening-sweep-bottlenecks")).toBeTruthy();
    expect(screen.getByTestId("evening-sweep-actionable-count").textContent).toBe("4");
    expect(screen.getByTestId("evening-sweep-overdue-value").textContent).toMatch(/1,450/);
    expect(screen.getByText(/DNC Suppressed — No Automated Outreach/i)).toBeTruthy();
    expect(screen.getByText(/Human Approval Required/i)).toBeTruthy();
    expect(screen.getByText(/Follow up on 2 unconfirmed tomorrow bookings/i)).toBeTruthy();
    expect(screen.getByTestId("evening-sweep-weekly-rollup").textContent).toContain("90%");
    expect(screen.getByText(/Deterministic · 0 LLM calls/i)).toBeTruthy();
  });

  it("fails visibly on 403/503 without faking zero bottlenecks or an all-clear banner", async () => {
    mockApiGet.mockResolvedValue({
      data: null,
      error: "Insufficient permissions: revenue requires read access",
      status: 403,
    });

    render(<EveningSweepPanel currency="TTD" />);

    const alert = await screen.findByTestId("evening-sweep-error");
    expect(alert.textContent).toMatch(/Insufficient permissions/);
    await waitFor(() => {
      expect(screen.queryByTestId("evening-sweep-clear")).toBeNull();
      expect(screen.queryByTestId("evening-sweep-actionable-count")).toBeNull();
    });
  });
});
