/**
 * DISCARDED-ANSWER-DRAIN-MONEY (RND-B packet 5 — CRM Deals T1 slice):
 *
 * Every mutation across AddDealModal (createDeal), DealsBoardView (bulkMoveDealStage,
 * moveDealStage, updateDeal, winDeal, loseDeal), and DealsListView (bulkMoveDealStage,
 * moveDealStage, winDeal, loseDeal, deleteDeal) must inspect `{ error }` (and partial
 * `failed` counts on bulk moves) returned by the API client rather than silently
 * succeeding, clearing selection, or closing modals on HTTP 403/404/409/500 refusals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import type { Deal, DealStage, WonLostReason } from "@/lib/client";

const {
  toast,
  createDeal,
  fetchContacts,
  bulkMoveDealStage,
  moveDealStage,
  updateDeal,
  winDeal,
  loseDeal,
  deleteDeal,
} = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  }),
  createDeal: vi.fn(),
  fetchContacts: vi.fn(),
  bulkMoveDealStage: vi.fn(),
  moveDealStage: vi.fn(),
  updateDeal: vi.fn(),
  winDeal: vi.fn(),
  loseDeal: vi.fn(),
  deleteDeal: vi.fn(),
}));

vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/crm/deals",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/components/ui/use-confirm-dialog", () => ({
  useConfirmDialog: () => ({
    confirm: vi.fn().mockResolvedValue(true),
    confirmDialog: null,
  }),
}));
vi.mock("@/lib/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/client")>();
  return {
    ...actual,
    createDeal,
    fetchContacts,
    bulkMoveDealStage,
    moveDealStage,
    updateDeal,
    winDeal,
    loseDeal,
    deleteDeal,
  };
});

import { AddDealModal } from "../add-deal-modal";
import { DealsBoardView } from "../deals-board-view";
import { DealsListView } from "../deals-list-view";

const AT = "2026-12-19T12:00:00.000Z";
const STAGE_A: DealStage = {
  id: "st_a",
  businessId: "biz_deals_t1",
  name: "Qualified",
  slug: "qualified",
  position: 0,
  category: "OPEN",
  isDefault: true,
  archivedAt: null,
  createdAt: AT,
  updatedAt: AT,
};
const STAGE_B: DealStage = {
  id: "st_b",
  businessId: "biz_deals_t1",
  name: "Proposal",
  slug: "proposal",
  position: 1,
  category: "OPEN",
  isDefault: false,
  archivedAt: null,
  createdAt: AT,
  updatedAt: AT,
};
const DEAL_1: Deal = {
  id: "deal_1",
  businessId: "biz_deals_t1",
  title: "Hearing Aid Package",
  value: 4500,
  currency: "TTD",
  stageId: STAGE_A.id,
  stage: STAGE_A,
  status: "OPEN",
  contactId: "ct_1",
  contact: { id: "ct_1", firstName: "Jane", lastName: "Doe", displayName: "Jane Doe", email: "jane@example.com" },
  tags: [],
  createdAt: AT,
  updatedAt: AT,
};
const REASON_WON: WonLostReason = {
  id: "rsn_won",
  businessId: "biz_deals_t1",
  kind: "WON",
  label: "Best fit",
  slug: "best-fit",
  position: 0,
  isDefault: true,
  archivedAt: null,
  createdAt: AT,
  updatedAt: AT,
};

describe("RND-B T1 CRM Deals truthful mutation outcomes", () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.warning.mockReset();
    createDeal.mockReset();
    fetchContacts.mockReset().mockResolvedValue({
      data: { contacts: [{ id: "ct_1", firstName: "Jane", lastName: "Doe", displayName: "Jane Doe" }] },
      error: null,
    });
    bulkMoveDealStage.mockReset();
    moveDealStage.mockReset();
    updateDeal.mockReset();
    winDeal.mockReset();
    loseDeal.mockReset();
    deleteDeal.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("AddDealModal: refused createDeal surfaces server error and never calls onCreated", async () => {
    createDeal.mockResolvedValue({ data: null, error: "Forbidden: crm write required", status: 403 });
    const onCreated = vi.fn();

    render(
      <AddDealModal
        open={true}
        businessId="biz_deals_t1"
        stageId={STAGE_A.id}
        stageName={STAGE_A.name}
        onCancel={vi.fn()}
        onCreated={onCreated}
      />,
    );

    const contactBtn = await screen.findByText("Jane Doe");
    fireEvent.click(contactBtn);
    fireEvent.change(screen.getByPlaceholderText(/maintenance contract/i), { target: { value: "New HVAC Deal" } });
    fireEvent.click(screen.getByRole("button", { name: /Create deal/i }));

    await waitFor(() => expect(createDeal).toHaveBeenCalledTimes(1));
    await screen.findByText("Forbidden: crm write required");
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("DealsBoardView: refused winDeal shows error toast, keeps modal open, and does not call onChanged", async () => {
    winDeal.mockResolvedValue({ data: null, error: "Conflict: deal already closed", status: 409 });
    const onChanged = vi.fn();

    render(
      <DealsBoardView
        businessId="biz_deals_t1"
        deals={[DEAL_1]}
        stages={[STAGE_A, STAGE_B]}
        reasons={[REASON_WON]}
        onChanged={onChanged}
      />,
    );

    fireEvent.click(screen.getByTitle("Mark won"));
    await screen.findByText("Mark deal as won");
    fireEvent.change(screen.getByPlaceholderText(/win\/loss analysis/i), { target: { value: "Signed contract" } });
    const markWonBtns = screen.getAllByRole("button", { name: /^Mark won$/i });
    fireEvent.click(markWonBtns[markWonBtns.length - 1]!);

    await waitFor(() => expect(winDeal).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Conflict: deal already closed"));
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByText("Mark deal as won")).toBeTruthy();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it("DealsListView: refused deleteDeal and refused moveDealStage toast server error and never call onChanged", async () => {
    deleteDeal.mockResolvedValue({ data: null, error: "Forbidden: cannot delete deal", status: 403 });
    moveDealStage.mockResolvedValue({ data: null, error: "Stage is archived", status: 400 });
    const onChanged = vi.fn();

    render(
      <DealsListView
        businessId="biz_deals_t1"
        loading={false}
        deals={[DEAL_1]}
        stages={[STAGE_A, STAGE_B]}
        reasons={[REASON_WON]}
        onChanged={onChanged}
      />,
    );

    const row = screen.getByText("Hearing Aid Package").closest("tr")!;
    const stageSelect = row.querySelector("select") as HTMLSelectElement;
    fireEvent.change(stageSelect, { target: { value: STAGE_B.id } });
    await waitFor(() => expect(moveDealStage).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Stage is archived"));
    expect(onChanged).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTitle("Delete"));
    await waitFor(() => expect(deleteDeal).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Forbidden: cannot delete deal"));
    expect(onChanged).not.toHaveBeenCalled();
  });
});
