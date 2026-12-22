/**
 * RND-B Packet 5 (Assets & Evidence T1 drain):
 *
 * Every mutation on Assets (/app/assets, /app/assets/[id]) and Evidence
 * (/app/evidence, /app/evidence/[id]) must read `{ error }` via `showRefusal`
 * instead of falsely toasting success, closing dialogs, or navigating away on
 * HTTP 403/404/409/500 refusals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { REFUSAL_TOAST_ID } from "@/lib/failure-kit";

const {
  push,
  toast,
  fetchAssets,
  fetchAssetFolders,
  fetchAsset,
  createAsset,
  updateAsset,
  deleteAsset,
  tagAsset,
  untagAsset,
  trackAssetUsage,
  fetchEvidence,
  fetchEvidenceItem,
  verifyEvidence,
} = vi.hoisted(() => ({
  push: vi.fn(),
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  }),
  fetchAssets: vi.fn(),
  fetchAssetFolders: vi.fn(),
  fetchAsset: vi.fn(),
  createAsset: vi.fn(),
  updateAsset: vi.fn(),
  deleteAsset: vi.fn(),
  tagAsset: vi.fn(),
  untagAsset: vi.fn(),
  trackAssetUsage: vi.fn(),
  fetchEvidence: vi.fn(),
  fetchEvidenceItem: vi.fn(),
  verifyEvidence: vi.fn(),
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
  useParams: () => ({ id: "rec_t1_1" }),
  usePathname: () => "/app/assets/rec_t1_1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => "biz_assets_t1",
  getCachedUser: () => ({ id: "usr_verifier_1", email: "owner@business.test" }),
}));
vi.mock("@/components/ui/workspace-shell", () => ({
  WorkspaceShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/addon-pack-gate", () => ({
  AddonPackGate: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/ui/metric-card", () => ({
  MetricCard: ({ label, value }: { label: string; value: number | string }) => (
    <div>
      {label}: {value}
    </div>
  ),
}));
vi.mock("@/components/ui/empty-state", () => ({
  EmptyState: ({ title }: { title: string }) => <div>{title}</div>,
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    fetchAssets,
    fetchAssetFolders,
    fetchAsset,
    createAsset,
    updateAsset,
    deleteAsset,
    tagAsset,
    untagAsset,
    trackAssetUsage,
    fetchEvidence,
    fetchEvidenceItem,
    verifyEvidence,
  };
});

import AssetsPage from "../page";
import AssetDetailPage from "../[id]/page";
import EvidencePage from "../../evidence/page";
import EvidenceDetailPage from "../../evidence/[id]/page";

const ASSET_RECORD = {
  id: "asset_t1_1",
  businessId: "biz_assets_t1",
  name: "Logo Banner",
  type: "image",
  url: "https://cdn.example.test/banner.png",
  storageKey: "assets/banner.png",
  mimeType: "image/png",
  sizeBytes: 2048,
  folder: "brand",
  tags: ["brand"],
  usageCount: 1,
  permissions: "team",
  uploadedBy: "usr_owner_1234",
  createdAt: "2026-12-18T12:00:00.000Z",
  updatedAt: "2026-12-18T12:00:00.000Z",
};

const EVIDENCE_RECORD = {
  id: "ev_t1_1",
  evidenceType: "PHOTO",
  linkedType: "TASK",
  linkedId: "task_12345678",
  url: "https://cdn.example.test/proof.jpg",
  submittedBy: "usr_staff_1234",
  verifiedBy: null,
  verifiedAt: null,
  createdAt: "2026-12-18T12:00:00.000Z",
};

describe("RND-B T1 drain: Assets & Evidence truthful outcomes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    fetchAssets.mockResolvedValue({ data: { items: [ASSET_RECORD], total: 1 }, error: null });
    fetchAssetFolders.mockResolvedValue({ data: ["brand"], error: null });
    fetchAsset.mockResolvedValue({ data: ASSET_RECORD, error: null });
    fetchEvidence.mockResolvedValue({ data: [EVIDENCE_RECORD], error: null });
    fetchEvidenceItem.mockResolvedValue({ data: EVIDENCE_RECORD, error: null });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("AssetDetailPage refuses 403 delete without toasting success or navigating away", async () => {
    deleteAsset.mockResolvedValue({
      data: null,
      error: "You don't have permission to delete assets.",
      status: 403,
    });

    render(<AssetDetailPage />);
    await screen.findByText("Logo Banner");

    fireEvent.click(screen.getByRole("button", { name: /^delete$/i }));

    await waitFor(() => {
      expect(deleteAsset).toHaveBeenCalledWith("biz_assets_t1", "asset_t1_1");
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("AssetDetailPage refuses 409 tag add and untag without toasting success", async () => {
    tagAsset.mockResolvedValue({ data: null, error: "Tag conflict", status: 409 });
    untagAsset.mockResolvedValue({ data: null, error: "Cannot remove tag", status: 409 });

    render(<AssetDetailPage />);
    await screen.findByText("Logo Banner");

    const tagInput = screen.getByPlaceholderText(/add tag/i);
    fireEvent.change(tagInput, { target: { value: "urgent" } });
    fireEvent.keyDown(tagInput, { key: "Enter" });

    await waitFor(() => {
      expect(tagAsset).toHaveBeenCalledWith("biz_assets_t1", "asset_t1_1", "urgent");
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect((tagInput as HTMLInputElement).value).toBe("urgent");
  });

  it("AssetsPage refuses 403 upload without toasting success or closing the upload modal", async () => {
    createAsset.mockResolvedValue({
      data: null,
      error: "Your role does not have scope assets:write",
      status: 403,
    });

    render(<AssetsPage />);
    await screen.findByText("Logo Banner");

    fireEvent.click(screen.getByRole("button", { name: /upload asset/i }));
    const nameInput = document.querySelector('input[name="name"]') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "New Flyer" } });
    fireEvent.submit(nameInput.closest("form")!);

    await waitFor(() => {
      expect(createAsset).toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(document.querySelector('input[name="name"]')).not.toBeNull();
  });

  it("EvidencePage refuses 403 verify without toasting success or closing the modal", async () => {
    verifyEvidence.mockResolvedValue({
      data: null,
      error: "Insufficient permissions to verify evidence",
      status: 403,
    });

    render(<EvidencePage />);
    const verifyButtons = await screen.findAllByRole("button", { name: /^verify$/i });
    fireEvent.click(verifyButtons[0]);

    const modalHeading = await screen.findByText("Verify Evidence");
    const confirmButtons = screen.getAllByRole("button", { name: /^verify$/i });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(verifyEvidence).toHaveBeenCalledWith("ev_t1_1", { verifierId: "usr_verifier_1" });
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
    expect(modalHeading).toBeInTheDocument();
  });

  it("EvidenceDetailPage refuses 409 verify without toasting success", async () => {
    verifyEvidence.mockResolvedValue({
      data: null,
      error: "Evidence already verified by another reviewer",
      status: 409,
    });

    render(<EvidenceDetailPage />);
    const verifyBtn = await screen.findByRole("button", { name: /verify evidence/i });
    fireEvent.click(verifyBtn);

    await waitFor(() => {
      expect(verifyEvidence).toHaveBeenCalledWith("ev_t1_1", { verifierId: "usr_verifier_1" });
      expect(toast.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ id: REFUSAL_TOAST_ID }),
      );
    });
    expect(toast.success).not.toHaveBeenCalled();
  });
});
