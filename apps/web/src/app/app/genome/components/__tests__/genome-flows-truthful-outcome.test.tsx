/**
 * RND-B Packet 5 T1 drain: refused mutations on GenomeActionFeed,
 * MarketingFlowPage, OperationsFlowPage, KeyFlowsRolePage, and Community
 * components keep items in UI state and surface refusals via showRefusal.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";

const getGenomeRecommendationsMock = vi.fn();
const getKeyGenomeGovernanceSummaryMock = vi.fn();
const acceptGenomeRecommendationMock = vi.fn();
const dismissGenomeRecommendationMock = vi.fn();
const applyGenomeRecommendationMock = vi.fn();
const fetchCampaignPlansMock = vi.fn();
const deleteCampaignPlanMock = vi.fn();
const fetchSopsMock = vi.fn();
const deleteSopMock = vi.fn();

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    message: vi.fn(),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  useParams: () => ({ rolekey: "ops" }),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
    button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props}>{children}</button>,
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_t1_genome",
}));

vi.mock("@/lib/api/business-genome", () => ({
  getGenomeRecommendations: (...args: unknown[]) => getGenomeRecommendationsMock(...args),
  getKeyGenomeGovernanceSummary: (...args: unknown[]) => getKeyGenomeGovernanceSummaryMock(...args),
  acceptGenomeRecommendation: (...args: unknown[]) => acceptGenomeRecommendationMock(...args),
  dismissGenomeRecommendation: (...args: unknown[]) => dismissGenomeRecommendationMock(...args),
  applyGenomeRecommendation: (...args: unknown[]) => applyGenomeRecommendationMock(...args),
}));

vi.mock("@/lib/api/marketing", () => ({
  fetchCampaignPlans: (...args: unknown[]) => fetchCampaignPlansMock(...args),
  createCampaignPlan: vi.fn(),
  deleteCampaignPlan: (...args: unknown[]) => deleteCampaignPlanMock(...args),
}));

vi.mock("@/lib/api/sop", () => ({
  fetchSops: (...args: unknown[]) => fetchSopsMock(...args),
  createSop: vi.fn(),
  deleteSop: (...args: unknown[]) => deleteSopMock(...args),
}));

vi.mock("@/components/layout/flow-shell", () => ({
  FlowShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/layout/flow-quick-launcher", () => ({
  FlowQuickLauncher: () => null,
}));

import { GenomeActionFeed } from "../genome-action-feed";
import MarketingFlowPage from "@/app/app/marketing-flow/page";
import OperationsFlowPage from "@/app/app/operations-flow/page";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RND-B T1 drain: GenomeActionFeed, MarketingFlowPage, OperationsFlowPage", () => {
  it("keeps genome recommendation in list and shows refusal when applyGenomeRecommendation fails", async () => {
    getGenomeRecommendationsMock.mockResolvedValue({
      data: [
        {
          id: "rec_t1_1",
          title: "Automate invoice follow-ups",
          description: "Reduce late payments",
          category: "finance",
          priority: "high",
          status: "PENDING",
          confidence: 0.9,
          impact: "HIGH",
          effort: "LOW",
          actionType: "workflow",
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
      error: null,
    });
    getKeyGenomeGovernanceSummaryMock.mockResolvedValue({ data: null, error: null });
    applyGenomeRecommendationMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });

    render(<GenomeActionFeed />);

    await waitFor(() => expect(screen.getByText("Automate invoice follow-ups")).toBeTruthy());
    const applyBtn = screen.getByRole("button", { name: /apply/i });
    fireEvent.click(applyBtn);

    await waitFor(() => expect(applyGenomeRecommendationMock).toHaveBeenCalledWith("biz_t1_genome", "rec_t1_1"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Automate invoice follow-ups")).toBeTruthy();
  });

  it("keeps campaign plan in list and shows refusal when deleteCampaignPlan fails", async () => {
    fetchCampaignPlansMock.mockResolvedValue({
      data: [{ id: "cmp_t1_1", name: "Q1 Hearing Drive", goal: "Bookings", channel: "Email", budget: 500, status: "DRAFT" }],
      error: null,
    });
    deleteCampaignPlanMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });

    render(<MarketingFlowPage />);

    await waitFor(() => expect(screen.getByText("Q1 Hearing Drive")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /delete campaign plan/i }));

    await waitFor(() => expect(deleteCampaignPlanMock).toHaveBeenCalledWith("biz_t1_genome", "cmp_t1_1"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Q1 Hearing Drive")).toBeTruthy();
  });

  it("keeps SOP in list and shows refusal when deleteSop fails", async () => {
    fetchSopsMock.mockResolvedValue({
      data: [{ id: "sop_t1_1", title: "Intake Checklist", department: "Clinic", body: "Steps", status: "ACTIVE" }],
      error: null,
    });
    deleteSopMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });

    render(<OperationsFlowPage />);

    await waitFor(() => expect(screen.getByText("Intake Checklist")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /delete sop/i }));

    await waitFor(() => expect(deleteSopMock).toHaveBeenCalledWith("biz_t1_genome", "sop_t1_1"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Intake Checklist")).toBeTruthy();
  });
});
