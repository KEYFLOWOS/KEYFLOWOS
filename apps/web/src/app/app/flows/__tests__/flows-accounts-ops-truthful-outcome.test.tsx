/**
 * RND-B Packet 5 T1 drain: refused mutations on live flows/[id], flows,
 * crm/accounts, portal, retainers, and time-tracking pages surface through
 * showRefusal instead of silently succeeding, closing dialogs, or navigating.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { toast } from "sonner";

const routerPushMock = vi.fn();
const getFlowMock = vi.fn();
const listFlowRunsMock = vi.fn();
const updateFlowMock = vi.fn();
const publishFlowMock = vi.fn();
const deleteFlowMock = vi.fn();
const testFlowMock = vi.fn();
const listFlowsMock = vi.fn();
const revokePortalAccessMock = vi.fn();
const listPortalAccessMock = vi.fn();
const listRetainersMock = vi.fn();
const getRetainerSummaryMock = vi.fn();
const deleteRetainerMock = vi.fn();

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
  useRouter: () => ({ push: routerPushMock, replace: vi.fn(), back: vi.fn() }),
  useParams: () => ({ id: "flow_t1_1" }),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
  },
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_t1_ops",
  ensureWorkspace: vi.fn(async () => "biz_t1_ops"),
}));

vi.mock("@/lib/api/flow", () => ({
  getFlow: (...args: unknown[]) => getFlowMock(...args),
  listFlowRuns: (...args: unknown[]) => listFlowRunsMock(...args),
  getFlowRunSteps: vi.fn(async () => ({ data: { items: [] }, error: null })),
  updateFlow: (...args: unknown[]) => updateFlowMock(...args),
  publishFlow: (...args: unknown[]) => publishFlowMock(...args),
  deleteFlow: (...args: unknown[]) => deleteFlowMock(...args),
  testFlow: (...args: unknown[]) => testFlowMock(...args),
  listFlows: (...args: unknown[]) => listFlowsMock(...args),
  createFlow: vi.fn(),
}));

vi.mock("@/lib/portal", () => ({
  listPortalAccess: (...args: unknown[]) => listPortalAccessMock(...args),
  createPortalAccess: vi.fn(),
  revokePortalAccess: (...args: unknown[]) => revokePortalAccessMock(...args),
}));

vi.mock("@/lib/retainers", () => ({
  listRetainers: (...args: unknown[]) => listRetainersMock(...args),
  getRetainerSummary: (...args: unknown[]) => getRetainerSummaryMock(...args),
  createRetainer: vi.fn(),
  deleteRetainer: (...args: unknown[]) => deleteRetainerMock(...args),
}));

vi.mock("@/app/app/control-tower/components/use-control-tower-data", () => ({
  useControlTowerData: () => ({ businessId: "biz_t1_ops" }),
}));

vi.mock("@/hooks/use-app-layout", () => ({
  useMemberModuleLevels: () => ({
    levels: { crm: "write" },
    loading: false,
  }),
}));

import FlowDetailPage from "@/app/app/flows/[id]/page";
import PortalPage from "@/app/app/portal/page";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RND-B T1 drain: FlowDetailPage and PortalPage truthful refusals", () => {
  it("does not navigate away when deleteFlow is refused on FlowDetailPage", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    getFlowMock.mockResolvedValue({
      data: {
        id: "flow_t1_1",
        name: "Follow-up Flow",
        description: "Desc",
        goal: "Goal",
        status: "DRAFT",
        triggerType: "manual",
        versions: [],
      },
      error: null,
    });
    listFlowRunsMock.mockResolvedValue({ data: { items: [] }, error: null });
    deleteFlowMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });

    try {
      render(<FlowDetailPage />);
      await waitFor(() => expect(screen.getByDisplayValue("Follow-up Flow")).toBeTruthy());

      const deleteBtn = screen.getByRole("button", { name: /delete flow/i });
      fireEvent.click(deleteBtn);

      await waitFor(() => expect(deleteFlowMock).toHaveBeenCalledWith("biz_t1_ops", "flow_t1_1"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
      expect(routerPushMock).not.toHaveBeenCalled();
    } finally {
      confirmSpy.mockRestore();
    }
  });

  it("shows refusal toast and skips reload when revokePortalAccess is refused on PortalPage", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    listPortalAccessMock.mockResolvedValue({
      data: [
        {
          id: "pa_t1_1",
          contactId: "ct_1",
          token: "tok_abc",
          expiresAt: "2027-01-01T00:00:00.000Z",
          enabled: true,
          settings: {},
          lastAccessedAt: null,
          accessCount: 0,
        },
      ],
      error: null,
    });
    revokePortalAccessMock.mockResolvedValue({ data: null, error: "Forbidden", status: 403 });

    try {
      render(<PortalPage />);
      await waitFor(() => expect(listPortalAccessMock).toHaveBeenCalledTimes(1));

      const revokeBtn = await screen.findByRole("button", { name: /revoke portal access/i });
      fireEvent.click(revokeBtn);

      await waitFor(() => expect(revokePortalAccessMock).toHaveBeenCalledWith("biz_t1_ops", "pa_t1_1"));
      await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
      expect(listPortalAccessMock).toHaveBeenCalledTimes(1);
    } finally {
      confirmSpy.mockRestore();
    }
  });
});
