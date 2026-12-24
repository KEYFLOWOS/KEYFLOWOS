/**
 * UK-04 — KEY Pocket Mobile Loop, Fixed Approvals Array/Uppercase Handling & 30s Quick-Start Spec.
 */
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockApiGet = vi.fn();
const mockApiPost = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_pocket_1",
}));

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => mockApiGet(...args),
  apiPost: (...args: unknown[]) => mockApiPost(...args),
}));

vi.mock("@/lib/client", () => ({
  fetchAiExecutionLogs: vi.fn().mockResolvedValue({ data: [] }),
}));

vi.mock("@/lib/api/key-agent", () => ({
  fetchAgentConfig: vi.fn().mockResolvedValue({ data: null }),
  updateAgentConfig: vi.fn().mockResolvedValue({ data: null }),
}));

vi.mock("@/components/layout/unified-page-shell", () => ({
  UnifiedPageShell: ({ children, headerActions }: { children: React.ReactNode; headerActions?: React.ReactNode }) => (
    <div>
      <div>{headerActions}</div>
      {children}
    </div>
  ),
}));

vi.mock("@/components/ui/section-card", () => ({
  SectionCard: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

vi.mock("next/dynamic", () => ({
  default: () => () => <div data-testid="mock-voice" />,
}));

import { KeyWorkerPageContent } from "../key-worker-page-content";

describe("UK-04: KEY Pocket Loop, Live Pulse, Safe Batch Approval & 30s Quick-Start", () => {
  beforeEach(() => {
    mockApiGet.mockReset();
    mockApiPost.mockReset();
    mockApiPost.mockResolvedValue({ data: { ok: true } });
  });

  it("renders live Morning Briefing pulse, fixes array+UPPERCASE PENDING approvals, and batch-approves ONLY low-risk drafts", async () => {
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/key/commands")) {
        return { data: [{ id: "cmd_1", rawInput: "Check overdue", mode: "ask", status: "COMPLETED", riskLevel: "LOW", createdAt: "2026-12-16T10:00:00Z" }] };
      }
      if (path.includes("/ai/approvals")) {
        // Real server returns an array of KeyActionProposal rows with UPPERCASE status: "PENDING"
        return {
          data: [
            { id: "prop_low_1", title: "Draft WhatsApp follow-up", summary: "Polite check-in", riskLevel: "LOW", status: "PENDING", sourceType: "VOICE_CALL" },
            { id: "prop_high_1", title: "Refund TTD 1500 invoice", summary: "High-risk refund", riskLevel: "HIGH", status: "PENDING" },
          ],
        };
      }
      if (path.includes("/briefing/morning")) {
        return { data: { revenueToday: 1250, openInvoices: 4, schedule: [{ id: "a1" }, { id: "a2" }], activeLeads: 3 } };
      }
      if (path.includes("/ai/governance")) {
        return { data: { mode: "assisted", maxAutoTier: 1, blockedTools: [] } };
      }
      return { data: null };
    });

    render(<KeyWorkerPageContent />);

    await waitFor(() => {
      expect(screen.getByTestId("pulse-revenue").textContent).toBe("$1,250");
      expect(screen.getByTestId("pulse-open-invoices").textContent).toBe("4");
      expect(screen.getByTestId("pulse-schedule").textContent).toBe("2");
      expect(screen.getByTestId("pulse-approvals").textContent).toBe("2");
    });

    // Both uppercase PENDING approvals render (including Voice badge and High-risk warning)
    expect(screen.getByText("Draft WhatsApp follow-up")).toBeTruthy();
    expect(screen.getByText("Refund TTD 1500 invoice")).toBeTruthy();
    expect(screen.getAllByText("Voice").length).toBeGreaterThanOrEqual(2);

    // 1-Tap Approve All Low-Risk resolves ONLY prop_low_1 and NEVER touches prop_high_1
    const batchBtn = screen.getByRole("button", { name: /Approve All Low-Risk \(1\)/i });
    fireEvent.click(batchBtn);

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledTimes(1);
    });
    expect(mockApiPost).toHaveBeenCalledWith({
      path: "/ai/businesses/biz_pocket_1/ai/approvals/prop_low_1/resolve",
      body: { resolution: "approved" },
    });
  });

  it("shows 30-Second Quick-Start for fresh workspaces and degrades pulse honestly on 503", async () => {
    mockApiGet.mockImplementation(async (path: string) => {
      if (path.includes("/briefing/morning")) {
        return { data: null, error: "Service Unavailable", status: 503 };
      }
      if (path.includes("/key/commands")) return { data: [] };
      if (path.includes("/ai/approvals")) return { data: [] };
      return { data: null };
    });

    render(<KeyWorkerPageContent />);

    await waitFor(() => {
      expect(screen.getByText("30-Second Quick-Start")).toBeTruthy();
      expect(screen.getByTestId("pulse-revenue").textContent).toBe("—");
      expect(screen.getByTestId("pulse-open-invoices").textContent).toBe("—");
    });

    const textarea = screen.getByPlaceholderText(/Mobile auto detailing/i);
    fireEvent.change(textarea, { target: { value: "Island Bakehouse Port of Spain cakes from TTD 250" } });
    fireEvent.click(screen.getByRole("button", { name: /Generate First Quote & Workspace/i }));

    await waitFor(() => {
      expect(mockApiPost).toHaveBeenCalledWith(
        expect.objectContaining({
          path: "/ai/businesses/biz_pocket_1/key/command",
          body: expect.objectContaining({ mode: "draft" }),
        }),
      );
    });
  });
});
