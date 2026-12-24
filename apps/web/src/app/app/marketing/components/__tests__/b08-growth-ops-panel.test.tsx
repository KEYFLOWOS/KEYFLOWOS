import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";

const mockApiPost = vi.fn();

vi.mock("@/lib/api", () => ({
  apiPost: (...args: unknown[]) => mockApiPost(...args),
}));

import { B08GrowthOpsPanel } from "../b08-growth-ops-panel";

beforeEach(() => {
  mockApiPost.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("B08GrowthOpsPanel: GBP Reviews, Short-Video Planner & Market Research Surveillance", () => {
  it("stays collapsed by default to avoid clutter and drafts an approval-gated GBP reply when invoked", async () => {
    mockApiPost.mockResolvedValue({
      data: {
        status: "AWAITING_HUMAN_APPROVAL",
        requiresHumanApproval: true,
        draftReply: "Thank you for your feedback! Please reach our front desk so we can assist further.",
      },
      error: null,
    });

    render(<B08GrowthOpsPanel businessId="biz_b08_test" />);
    expect(screen.queryByTestId("b08-gbp-form")).toBeNull();

    fireEvent.click(screen.getByTestId("b08-growth-ops-toggle"));
    expect(screen.getByTestId("b08-gbp-form")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Business name"), { target: { value: "Island Hearing" } });
    fireEvent.change(screen.getByLabelText("Contact channel hint"), { target: { value: "868-555-0100" } });
    fireEvent.change(screen.getByLabelText("Review comment"), { target: { value: "Great care and quick service" } });
    fireEvent.click(screen.getByRole("button", { name: /Draft Approval-Gated Reply/i }));

    await waitFor(() => {
      expect(screen.getByTestId("b08-gbp-result").textContent).toContain("Thank you for your feedback");
    });
    expect(mockApiPost).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/marketing/businesses/biz_b08_test/gbp/reviews/draft-reply",
      }),
    );
  });

  it("plans a bounded short-video render and runs market research surveillance, showing honest errors on failure", async () => {
    mockApiPost
      .mockResolvedValueOnce({
        data: { status: "PLANNED", aspectRatio: "9:16", durationSec: 30 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: "Insufficient permissions: content requires write access",
        status: 403,
      });

    render(<B08GrowthOpsPanel businessId="biz_b08_test" />);
    fireEvent.click(screen.getByTestId("b08-growth-ops-toggle"));

    fireEvent.click(screen.getByRole("tab", { name: /Short-Video/i }));
    fireEvent.change(screen.getByLabelText("Headline overlay"), { target: { value: "Book Your Free Checkup" } });
    fireEvent.change(screen.getByLabelText("Source media URL"), { target: { value: "https://cdn.example.com/clip.mp4" } });
    fireEvent.click(screen.getByRole("button", { name: /^Plan Bounded Short-Video Render$/i }));

    await waitFor(() => {
      expect(screen.getByTestId("b08-video-result").textContent).toContain('"PLANNED"');
    });

    fireEvent.click(screen.getByRole("tab", { name: /Market Research/i }));
    fireEvent.change(screen.getByLabelText("Competitor name"), { target: { value: "Rival Co" } });
    fireEvent.change(screen.getByLabelText("Offering name"), { target: { value: "Assessment" } });
    fireEvent.click(screen.getByRole("button", { name: /^Run Market Surveillance$/i }));

    const alert = await screen.findByTestId("b08-growth-ops-error");
    expect(alert.textContent).toMatch(/Insufficient permissions/);
  });
});
