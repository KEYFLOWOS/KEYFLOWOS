/**
 * DISCARDED-ANSWER-DRAIN-MONEY (RND-B packet 5 — call-tasks T1 slice):
 *
 * Every mutation on the Call Tasks detail page (complete, delete) and list page
 * (create, complete, delete) must check `{ error }` returned by the API client
 * instead of falsely toasting success, closing the modal, or navigating away on
 * HTTP 403/404/409/500 refusals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const {
  push,
  toast,
  fetchCallLog,
  fetchCallLogs,
  fetchScheduledCalls,
  createCallTask,
  completeCallTask,
  deleteCallTask,
  generateCallScript,
} = vi.hoisted(() => ({
  push: vi.fn(),
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }),
  fetchCallLog: vi.fn(),
  fetchCallLogs: vi.fn(),
  fetchScheduledCalls: vi.fn(),
  createCallTask: vi.fn(),
  completeCallTask: vi.fn(),
  deleteCallTask: vi.fn(),
  generateCallScript: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ id: "call_t1_1" }),
  usePathname: () => "/app/call-tasks/call_t1_1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_call_t1",
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/addon-pack-gate", () => ({
  AddonPackGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchCallLog,
    fetchCallLogs,
    fetchScheduledCalls,
    createCallTask,
    completeCallTask,
    deleteCallTask,
    generateCallScript,
  };
});

import CallTaskDetailPage from "../[id]/page";
import CallTasksPage from "../page";

const SCHEDULED_CALL = {
  id: "call_t1_1",
  contactId: "ct_call_1",
  callerId: "usr_caller_1",
  status: "scheduled",
  scheduledAt: "2026-12-20T14:00:00.000Z",
  script: "Check hearing aid fitting follow-up",
  notes: "Prefer afternoon",
  createdAt: "2026-12-19T12:00:00.000Z",
  updatedAt: "2026-12-19T12:00:00.000Z",
};

describe("RND-B T1 Call Tasks truthful mutation outcomes", () => {
  beforeEach(() => {
    push.mockReset();
    toast.success.mockReset();
    toast.error.mockReset();
    fetchCallLog.mockReset().mockResolvedValue({ data: SCHEDULED_CALL, error: null });
    fetchCallLogs.mockReset().mockResolvedValue({ data: [SCHEDULED_CALL], error: null });
    fetchScheduledCalls.mockReset().mockResolvedValue({ data: [], error: null });
    createCallTask.mockReset();
    completeCallTask.mockReset();
    deleteCallTask.mockReset();
    generateCallScript.mockReset();
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("Detail page: refused complete and refused delete show error toast, never toast success, and never navigate away", async () => {
    deleteCallTask.mockResolvedValue({ data: null, error: "Forbidden: cannot delete call task", status: 403 });
    completeCallTask.mockResolvedValue({ data: null, error: "Conflict: call already completed", status: 409 });

    render(<CallTaskDetailPage />);
    await screen.findByText("Check hearing aid fitting follow-up");

    // Refused complete
    fireEvent.click(screen.getByRole("button", { name: /Log Outcome/i }));
    await screen.findByText("Log Call Outcome");
    const submitOutcomeBtns = screen.getAllByRole("button", { name: /Log Outcome/i });
    fireEvent.click(submitOutcomeBtns[submitOutcomeBtns.length - 1]!);
    await waitFor(() => expect(completeCallTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Conflict: call already completed"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("Log Call Outcome")).toBeTruthy();

    // Close modal then trigger refused delete
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete$/i })[0]!);
    await waitFor(() => expect(deleteCallTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: cannot delete call task"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalledWith("/app/call-tasks");
  });

  it("List page: refused delete, complete, and create show error toast, never toast success, and keep modals open", async () => {
    deleteCallTask.mockResolvedValue({ data: null, error: "Forbidden: crm write required", status: 403 });
    completeCallTask.mockResolvedValue({ data: null, error: "Conflict: outcome already recorded", status: 409 });
    createCallTask.mockResolvedValue({ data: null, error: "Contact not found in business", status: 404 });

    render(<CallTasksPage />);
    await screen.findByText("Check hearing aid fitting follow-up");

    // Refused delete
    const deleteBtns = screen.getAllByRole("button").filter((b) => b.querySelector("svg.text-red-500"));
    expect(deleteBtns.length).toBeGreaterThan(0);
    fireEvent.click(deleteBtns[0]!);
    await waitFor(() => expect(deleteCallTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: crm write required"));
    expect(toast.success).not.toHaveBeenCalled();

    // Refused complete
    fireEvent.click(screen.getByRole("button", { name: /^Log$/i }));
    await screen.findByText("Log Call Outcome");
    fireEvent.click(screen.getByRole("button", { name: /Log Outcome/i }));
    await waitFor(() => expect(completeCallTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Conflict: outcome already recorded"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("Log Call Outcome")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));

    // Refused create
    fireEvent.click(screen.getByRole("button", { name: /New Call/i }));
    await screen.findByText("New Call Task");
    fireEvent.change(screen.getByPlaceholderText("contact-id"), { target: { value: "ct_missing" } });
    const dtInput = document.querySelector('input[name="scheduledAt"]') as HTMLInputElement;
    fireEvent.change(dtInput, { target: { value: "2026-12-21T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: /Create Call/i }));

    await waitFor(() => expect(createCallTask).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Contact not found in business"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("New Call Task")).toBeTruthy();
  });
});
