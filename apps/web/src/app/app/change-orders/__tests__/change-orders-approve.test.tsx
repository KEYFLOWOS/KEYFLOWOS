import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const apiGetMock = vi.fn();
const apiPostMock = vi.fn();
const apiPatchMock = vi.fn();
const apiDeleteMock = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGetMock(...args),
  apiPost: (...args: unknown[]) => apiPostMock(...args),
  apiPatch: (...args: unknown[]) => apiPatchMock(...args),
  apiDelete: (...args: unknown[]) => apiDeleteMock(...args),
}));

vi.mock("../../control-tower/components/use-control-tower-data", () => ({
  useControlTowerData: () => ({ businessId: "biz_co_1" }),
}));

vi.mock("@/components/ui/use-confirm-dialog", () => ({
  useConfirmDialog: () => ({
    confirm: vi.fn().mockResolvedValue(true),
    confirmDialog: null,
  }),
}));

vi.mock("framer-motion", () => ({
  motion: {
    div: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
  },
}));

import ChangeOrdersPage from "../page";

describe("ChangeOrdersPage — RR-CHANGE-ORDER-APPROVE-COMMAND", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiGetMock.mockResolvedValue({
      data: [
        {
          id: "co_pending_1",
          projectId: "proj_1",
          title: "Add extra lighting",
          description: "Hallway fixtures",
          additionalAmount: 450,
          additionalHours: 4,
          status: "PENDING_APPROVAL",
          approvedAt: null,
          createdAt: "2026-12-19T10:00:00.000Z",
        },
      ],
    });
    apiPostMock.mockResolvedValue({
      data: {
        id: "co_pending_1",
        status: "APPROVED",
        approvedBy: "user_1",
        approvedAt: "2026-12-19T12:00:00.000Z",
      },
    });
  });

  it("calls POST /change-orders/businesses/:businessId/:id/approve (not PATCH) when clicking Approve", async () => {
    render(<ChangeOrdersPage />);

    const approveBtn = await screen.findByRole("button", { name: /^approve$/i });
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(apiPostMock).toHaveBeenCalledWith({
        path: "/change-orders/businesses/biz_co_1/co_pending_1/approve",
        body: {},
      });
    });

    expect(apiPatchMock).not.toHaveBeenCalled();
  });
});
