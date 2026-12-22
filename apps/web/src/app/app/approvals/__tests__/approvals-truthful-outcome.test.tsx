/**
 * DISCARDED-ANSWER-DRAIN-MONEY (RND-B packet 5 — approvals T1 slice):
 *
 * Every mutation on the Approvals detail page (approve, reject, cancel) and
 * Approvals list page (delete, create) must inspect `{ error }` returned by
 * the API client instead of assuming `await` throws on HTTP 4xx/5xx. On a
 * refused answer (403/404/409), it must show the refusal, never toast success,
 * never navigate away on failed cancel, and never close the create modal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const {
  push,
  toast,
  fetchApprovalRequest,
  fetchApprovalRequests,
  fetchPendingApprovalsForMe,
  approveRequest,
  rejectRequest,
  cancelApprovalRequest,
  deleteApprovalRequest,
  createApprovalRequest,
  fetchTeamMembers,
} = vi.hoisted(() => ({
  push: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
  fetchApprovalRequest: vi.fn(),
  fetchApprovalRequests: vi.fn(),
  fetchPendingApprovalsForMe: vi.fn(),
  approveRequest: vi.fn(),
  rejectRequest: vi.fn(),
  cancelApprovalRequest: vi.fn(),
  deleteApprovalRequest: vi.fn(),
  createApprovalRequest: vi.fn(),
  fetchTeamMembers: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ id: "apr_t1_1" }),
  usePathname: () => "/app/approvals/apr_t1_1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_apr_t1",
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../components/ai-approvals-panel", () => ({
  AiApprovalsPanel: () => null,
}));
vi.mock("../components/governance-screening-panel", () => ({
  GovernanceScreeningPanel: () => null,
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchApprovalRequest,
    fetchApprovalRequests,
    fetchPendingApprovalsForMe,
    approveRequest,
    rejectRequest,
    cancelApprovalRequest,
    deleteApprovalRequest,
    createApprovalRequest,
    fetchTeamMembers,
  };
});

import ApprovalDetailPage from "../[id]/page";
import ApprovalsPage from "../page";

const PENDING_REQ = {
  id: "apr_t1_1",
  title: "Discount Approval",
  description: "20% off quote",
  requestType: "quote_discount",
  status: "pending",
  createdAt: "2026-12-19T12:00:00.000Z",
  updatedAt: "2026-12-19T12:00:00.000Z",
  requesterId: "user_req",
  steps: [{ id: "step_1", stepOrder: 0, approverId: "user_apr", status: "pending" }],
};

describe("RND-B T1 Approvals truthful mutation outcomes", () => {
  beforeEach(() => {
    push.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    fetchApprovalRequest.mockReset().mockResolvedValue({ data: PENDING_REQ, error: null });
    fetchApprovalRequests.mockReset().mockResolvedValue({ data: { items: [PENDING_REQ], total: 1 }, error: null });
    fetchPendingApprovalsForMe.mockReset().mockResolvedValue({ data: [], error: null });
    fetchTeamMembers.mockReset().mockResolvedValue([]);
    approveRequest.mockReset();
    rejectRequest.mockReset();
    cancelApprovalRequest.mockReset();
    deleteApprovalRequest.mockReset();
    createApprovalRequest.mockReset();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("Detail page: refused approve/reject/cancel show error toast, never toast success, and cancel does not navigate away", async () => {
    approveRequest.mockResolvedValue({ data: null, error: "Forbidden: not assigned approver", status: 403 });
    rejectRequest.mockResolvedValue({ data: null, error: "Conflict: already decided", status: 409 });
    cancelApprovalRequest.mockResolvedValue({ data: null, error: "Forbidden: only requester may cancel", status: 403 });

    render(<ApprovalDetailPage />);
    await screen.findByText("Discount Approval");

    fireEvent.click(screen.getByRole("button", { name: /^Approve$/i }));
    await waitFor(() => expect(approveRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: not assigned approver"));
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Reject$/i }));
    await waitFor(() => expect(rejectRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Conflict: already decided"));
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Cancel Request/i }));
    await waitFor(() => expect(cancelApprovalRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: only requester may cancel"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalledWith("/app/approvals");
  });

  it("List page: refused delete and refused create show error toast, never toast success, and keep create modal open", async () => {
    deleteApprovalRequest.mockResolvedValue({ data: null, error: "Forbidden: cannot delete approval", status: 403 });
    createApprovalRequest.mockResolvedValue({ data: null, error: "Validation failed: invalid approver", status: 400 });

    render(<ApprovalsPage />);
    await screen.findByText("Discount Approval");

    // Refused delete
    const deleteBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.text-red-500"));
    expect(deleteBtns.length).toBeGreaterThan(0);
    fireEvent.click(deleteBtns[0]!);
    await waitFor(() => expect(deleteApprovalRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: cannot delete approval"));
    expect(toast.success).not.toHaveBeenCalled();

    // Refused create
    fireEvent.click(screen.getByRole("button", { name: /New Request/i }));
    fireEvent.change(screen.getByPlaceholderText("Approval title"), { target: { value: "Big PO" } });
    fireEvent.change(screen.getByPlaceholderText("user-id-1, user-id-2"), { target: { value: "usr_1" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Request/i }));

    await waitFor(() => expect(createApprovalRequest).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Validation failed: invalid approver"));
    expect(toast.success).not.toHaveBeenCalled();
    // Create modal stays open so the user does not lose their input
    expect(screen.getByText("New Approval Request")).toBeTruthy();
  });
});
