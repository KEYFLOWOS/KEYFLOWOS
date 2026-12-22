/**
 * RND-B Packet 5 (Content Ops & AI Output Templates T1 drain):
 *
 * Every mutation on Content Ops (/app/content-ops, /app/content-ops/[id]) and
 * Settings > Output Templates (/app/settings/output-templates) must inspect
 * `{ error }` via `showRefusal` instead of toasting success on HTTP 403/409
 * refusals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { REFUSAL_TOAST_ID } from "@/lib/failure-kit";

const {
  push,
  toast,
  fetchContentRequests,
  fetchContentRequestPipeline,
  fetchContentRequest,
  fetchContentDeliveryStatus,
  deleteContentRequest,
  createContentRequest,
  submitContentRequest,
  deliverContentRequest,
  apiGet,
  apiPost,
  apiPut,
  apiDelete,
} = vi.hoisted(() => ({
  push: vi.fn(),
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
  fetchContentRequests: vi.fn(),
  fetchContentRequestPipeline: vi.fn(),
  fetchContentRequest: vi.fn(),
  fetchContentDeliveryStatus: vi.fn(),
  deleteContentRequest: vi.fn(),
  createContentRequest: vi.fn(),
  submitContentRequest: vi.fn(),
  deliverContentRequest: vi.fn(),
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push,
    replace: vi.fn(),
    back: vi.fn(),
    refresh: vi.fn(),
    prefetch: vi.fn(),
  }),
  useParams: () => ({ id: "creq_t1_1" }),
  usePathname: () => "/app/content-ops/creq_t1_1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_cops_t1",
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/addon-pack-gate", () => ({
  AddonPackGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/lib/api", () => ({
  apiGet,
  apiPost,
  apiPut,
  apiDelete,
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchContentRequests,
    fetchContentRequestPipeline,
    fetchContentRequest,
    fetchContentDeliveryStatus,
    deleteContentRequest,
    createContentRequest,
    submitContentRequest,
    deliverContentRequest,
  };
});

import ContentOpsPage from "../page";
import ContentRequestDetailPage from "../[id]/page";
import OutputTemplatesPage from "../../settings/output-templates/page";

const CONTENT_REQ_RECORD = {
  id: "creq_t1_1",
  businessId: "biz_cops_t1",
  source: "user_request",
  contentTypes: ["blog_post"],
  businessGoal: "Launch Q1 Service Guide",
  targetAudience: "Clinic owners",
  offer: null,
  priority: "normal",
  status: "draft" as const,
  dueDate: null,
  approvalRequired: true,
  invoiceOnDelivery: false,
  assignedTeamMemberIds: [],
  deliverableFileIds: [],
  deliverables: [],
  reviewNotes: [],
  createdAt: "2026-12-18T12:00:00.000Z",
  updatedAt: "2026-12-18T12:00:00.000Z",
};

const TEMPLATE_RECORD = {
  id: "tpl_t1_1",
  name: "Formal Proposal",
  category: "documents" as const,
  tone: "formal",
  formality: "high",
  targetLength: "comprehensive",
  requiredSections: ["Executive Summary"],
  customInstructions: null,
  isDefault: false,
  createdAt: "2026-12-18T12:00:00.000Z",
};

describe("RND-B T1 drain: Content Ops & Output Templates truthful outcomes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchContentRequests.mockResolvedValue({ data: [CONTENT_REQ_RECORD], error: null });
    fetchContentRequestPipeline.mockResolvedValue({ data: { counts: { draft: 1 } }, error: null });
    fetchContentRequest.mockResolvedValue({ data: CONTENT_REQ_RECORD, error: null });
    fetchContentDeliveryStatus.mockResolvedValue({ data: null, error: null });
    apiGet.mockResolvedValue({ data: [TEMPLATE_RECORD], error: null });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("ContentOpsPage refuses 403 delete without toasting success", async () => {
    deleteContentRequest.mockResolvedValue({
      data: null,
      error: "You don't have permission to delete content requests.",
      status: 403,
    });

    render(<ContentOpsPage />);
    await screen.findByText("Launch Q1 Service Guide");

    fireEvent.click(screen.getByTitle("Delete"));

    await waitFor(() => {
      expect(deleteContentRequest).toHaveBeenCalledWith("biz_cops_t1", "creq_t1_1");
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("ContentRequestDetailPage refuses 409 submit without toasting success", async () => {
    submitContentRequest.mockResolvedValue({
      data: null,
      error: "Content request cannot be submitted in its current state.",
      status: 409,
    });

    render(<ContentRequestDetailPage />);
    await screen.findByText("Launch Q1 Service Guide");

    fireEvent.click(screen.getByRole("button", { name: /^submit$/i }));

    await waitFor(() => {
      expect(submitContentRequest).toHaveBeenCalledWith("biz_cops_t1", "creq_t1_1");
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("OutputTemplatesPage refuses 403 delete and set-default without toasting success", async () => {
    apiDelete.mockResolvedValue({
      data: null,
      error: "Missing scope settings:write",
      status: 403,
    });
    apiPost.mockResolvedValue({
      data: null,
      error: "Missing scope settings:write",
      status: 403,
    });

    render(<OutputTemplatesPage />);
    await screen.findByText("Formal Proposal");

    fireEvent.click(screen.getByTitle("Delete"));
    await waitFor(() => {
      expect(apiDelete).toHaveBeenCalledWith(
        "/api/ai/businesses/biz_cops_t1/output-templates/tpl_t1_1",
      );
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle("Set as default"));
    await waitFor(() => {
      expect(apiPost).toHaveBeenCalledWith({
        path: "/api/ai/businesses/biz_cops_t1/output-templates/tpl_t1_1/set-default",
        body: {},
      });
    });
    expect(toast.success).not.toHaveBeenCalled();
  });
});
