/**
 * W11-WEB-INVENTORY-REFUSALS (re-cut v1 plan, step 5, lane web; BUG-032): the inventory command centre's stock writes
 * say what the server answered and never show a refused write as applied.
 *
 * SWEEP-P0-SCOPES already made handleTransfer and handleAdjust read their POST's answer (inventory-adjust-refusal
 * .test.tsx). What is left here:
 *
 *   IWR-01  pin         a transfer the server refuses with a 400 (F-40's texts) keeps the modal open with what was
 *                       entered, says the server's words, and reloads nothing
 *   IWR-02  pin         the same for a 404 and a 409 (stock-ownership.ts)
 *   IWR-03  pin         a 201 transfer closes the modal and reloads stock and movements
 *   IWR-04  RED-BEFORE  a transfer refusal is the FAILURE-KIT refusal toast (one refusal id; a missing module scope
 *                       says what the action needs and to ask the owner)
 *   IWR-05  pin         an adjustment refused with a 404 or a 400 keeps the modal open and says the server's words
 *   IWR-06  RED-BEFORE  with reason MANUAL the note is labelled required and an empty note sends no POST; a
 *                       successful adjustment and a successful transfer each say so
 *
 * The request paths and bodies are not changed: the tests read them as the server would receive them.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
const api = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiDelete: vi.fn(),
  getAuthHeaders: () => ({}),
  API_BASE: "http://api.test",
}));
vi.mock("@/lib/api", () => api);
vi.mock("@/lib/download", () => ({ saveAs: vi.fn() }));

import { InventoryCommandCenter } from "../inventory-command-center";
import { REFUSAL_TOAST_ID } from "@/lib/failure-kit";
import { clickAndSettle, settle } from "@/test/settle";

const BASE = "/marketplace/businesses/biz_1";
const MAIN = { id: "wh_1", name: "Main", type: "STORAGE", isActive: true } as never;
const BACK = { id: "wh_2", name: "Back room", type: "STORAGE", isActive: true } as never;
const PRODUCT = { id: "prod_1", name: "Widget", sku: "W-1", price: 10 } as never;
const STOCK = {
  id: "stock_1", productId: "prod_1", warehouseId: "wh_1", quantity: 10, reserved: 0, reorderAt: null,
  product: PRODUCT, warehouse: MAIN,
} as never;

function renderCentre() {
  render(
    <InventoryCommandCenter
      businessId="biz_1"
      basePath={BASE}
      warehouses={[MAIN, BACK]}
      inventory={[STOCK]}
      products={[PRODUCT]}
      purchaseOrders={[]}
      onCreateWarehouse={vi.fn()}
      onEditWarehouse={vi.fn()}
      onDeleteWarehouse={vi.fn()}
      onAddInventory={vi.fn()}
      onCreatePO={vi.fn()}
      onEditPO={vi.fn()}
      onRefresh={vi.fn()}
    />,
  );
}

/** The open modal, found by its heading. */
function modal(heading: string): HTMLElement {
  return screen.getByText(heading).closest('[class*="bg-card"]') as HTMLElement;
}

const TRANSFER = "Inter-Warehouse Transfer";
const ADJUST = "Stock Adjustment";

/** Warehouses > Transfer, choose Widget from Main to Back room, quantity 4, a note; not yet sent. */
async function fillTransfer() {
  renderCentre();
  await settle();
  await clickAndSettle(screen.getByRole("button", { name: "Warehouses" }));
  await clickAndSettle(await screen.findByRole("button", { name: /^transfer$/i }));
  await screen.findByText(TRANSFER);
  const [product, from, to] = within(modal(TRANSFER)).getAllByRole("combobox") as HTMLSelectElement[];
  fireEvent.change(product, { target: { value: "prod_1" } });
  fireEvent.change(from, { target: { value: "wh_1" } });
  fireEvent.change(to, { target: { value: "wh_2" } });
  fireEvent.change(within(modal(TRANSFER)).getByRole("spinbutton"), { target: { value: "4" } });
  fireEvent.change(within(modal(TRANSFER)).getByPlaceholderText(/reason for transfer/i), { target: { value: "restock front" } });
}

async function sendTransfer() {
  api.apiGet.mockClear();
  await clickAndSettle(within(modal(TRANSFER)).getByRole("button", { name: /transfer stock/i }));
}

/** Stock Grid > Adjust on the one row; the modal is open, nothing sent. */
async function openAdjust() {
  renderCentre();
  await settle();
  await clickAndSettle(screen.getByRole("button", { name: /stock grid/i }));
  await clickAndSettle(await screen.findByRole("button", { name: /adjust/i }));
  await screen.findByText(ADJUST);
}

function reloadedStock(): boolean {
  return api.apiGet.mock.calls.some(([path]) => path === `${BASE}/inventory` || path === `${BASE}/inventory/movements`);
}

function expectTransferKept() {
  expect(screen.getByText(TRANSFER)).toBeInTheDocument();
  const [product, from, to] = within(modal(TRANSFER)).getAllByRole("combobox") as HTMLSelectElement[];
  expect(product.value).toBe("prod_1");
  expect(from.value).toBe("wh_1");
  expect(to.value).toBe("wh_2");
  expect((within(modal(TRANSFER)).getByRole("spinbutton") as HTMLInputElement).value).toBe("4");
  expect((within(modal(TRANSFER)).getByPlaceholderText(/reason for transfer/i) as HTMLInputElement).value).toBe("restock front");
}

beforeEach(() => {
  api.apiGet.mockReset();
  api.apiPost.mockReset();
  api.apiDelete.mockReset();
  toast.success.mockReset();
  toast.error.mockReset();
  api.apiGet.mockResolvedValue({ data: null, error: null });
});
afterEach(() => cleanup());

describe("W11-WEB-INVENTORY-REFUSALS: transfer refusals (pins, green after SWEEP-P0)", () => {
  it.each([
    "Insufficient available stock. Available: 3",
    "Source and destination warehouses must be different",
    "Transfer quantity must be a positive whole number",
  ])("[IWR-01] a 400 '%s' keeps the modal with what was entered, says it, and reloads nothing", async (reason) => {
    api.apiPost.mockResolvedValue({ data: null, error: reason, status: 400 });
    await fillTransfer();
    await sendTransfer();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe(reason);
    expectTransferKept();
    expect(reloadedStock()).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
    expect(api.apiPost).toHaveBeenCalledWith({
      path: `${BASE}/inventory/transfer`,
      body: { productId: "prod_1", fromWarehouseId: "wh_1", toWarehouseId: "wh_2", quantity: 4, note: "restock front" },
    });
  });

  it.each([
    [404, "Source inventory not found"],
    [404, "Destination warehouse not found"],
    [409, "A stock row for this product and warehouse is held by another record; ask an operator to repair it"],
  ])("[IWR-02] a %i '%s' keeps the modal with what was entered, says it, and reloads nothing", async (status, reason) => {
    api.apiPost.mockResolvedValue({ data: null, error: reason, status });
    await fillTransfer();
    await sendTransfer();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe(reason);
    expectTransferKept();
    expect(reloadedStock()).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("[IWR-03] a 201 transfer closes the modal and reloads stock and movements", async () => {
    api.apiPost.mockResolvedValue({ data: { id: "mov_1" }, error: null, status: 201 });
    await fillTransfer();
    await sendTransfer();
    await waitFor(() => expect(screen.queryByText(TRANSFER)).toBeNull());
    expect(api.apiGet).toHaveBeenCalledWith(`${BASE}/inventory`);
    expect(api.apiGet).toHaveBeenCalledWith(`${BASE}/inventory/movements`);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("W11-WEB-INVENTORY-REFUSALS: a transfer refusal is the FAILURE-KIT toast (BUG-032)", () => {
  it("[IWR-04] RED-BEFORE: a refused transfer shows the one refusal toast, with the server's words", async () => {
    api.apiPost.mockResolvedValue({ data: null, error: "Insufficient available stock. Available: 3", status: 400 });
    await fillTransfer();
    await sendTransfer();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith(
      "Insufficient available stock. Available: 3",
      expect.objectContaining({ id: REFUSAL_TOAST_ID }),
    );
    expectTransferKept();
  });

  it("[IWR-04] RED-BEFORE: a transfer refused for a missing storefront scope says what it needs and to ask the owner", async () => {
    const guard = "Insufficient permissions: storefront requires write access (you have read)";
    api.apiPost.mockResolvedValue({ data: null, error: guard, status: 403 });
    await fillTransfer();
    await sendTransfer();
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    const [message, options] = toast.error.mock.calls[0];
    expect(message).toContain("storefront write");
    expect(message).toContain(guard);
    expect(options).toEqual(expect.objectContaining({ id: REFUSAL_TOAST_ID, description: "Ask the owner for access." }));
    expectTransferKept();
    expect(reloadedStock()).toBe(false);
  });
});

describe("W11-WEB-INVENTORY-REFUSALS: adjustment refusals (pins)", () => {
  it.each([
    [404, "Inventory stock record not found"],
    [400, "Adjustment would result in negative stock quantity"],
  ])("[IWR-05] a %i '%s' keeps the modal open and says it", async (status, reason) => {
    api.apiPost.mockResolvedValue({ data: null, error: reason, status });
    await openAdjust();
    await clickAndSettle(screen.getByRole("button", { name: "−" }));
    api.apiGet.mockClear();
    await clickAndSettle(screen.getByRole("button", { name: /apply adjustment/i }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe(reason);
    expect(screen.getByText(ADJUST)).toBeInTheDocument();
    expect(reloadedStock()).toBe(false);
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("W11-WEB-INVENTORY-REFUSALS: the Manual adjustment note, and saying a write went through (BUG-032)", () => {
  it("[IWR-06] RED-BEFORE: with reason MANUAL the note is labelled required and an empty note sends no POST", async () => {
    api.apiPost.mockResolvedValue({ data: { id: "stock_1", quantity: 9 }, error: null, status: 201 });
    await openAdjust();
    await clickAndSettle(screen.getByRole("button", { name: "−" }));
    fireEvent.change(within(modal(ADJUST)).getByRole("combobox"), { target: { value: "MANUAL" } });

    expect(within(modal(ADJUST)).getByText(/note \(required\)/i)).toBeInTheDocument();
    expect(within(modal(ADJUST)).getByText(/a note is required for a manual adjustment/i)).toBeInTheDocument();

    await clickAndSettle(screen.getByRole("button", { name: /apply adjustment/i }));
    expect(api.apiPost).not.toHaveBeenCalled();
    expect(screen.getByText(ADJUST)).toBeInTheDocument();

    // A blank note is still empty.
    fireEvent.change(within(modal(ADJUST)).getByPlaceholderText(/additional context/i), { target: { value: "   " } });
    await clickAndSettle(screen.getByRole("button", { name: /apply adjustment/i }));
    expect(api.apiPost).not.toHaveBeenCalled();

    fireEvent.change(within(modal(ADJUST)).getByPlaceholderText(/additional context/i), { target: { value: "found behind the shelf" } });
    await clickAndSettle(screen.getByRole("button", { name: /apply adjustment/i }));
    expect(api.apiPost).toHaveBeenCalledWith({
      path: `${BASE}/inventory/adjust`,
      body: { stockId: "stock_1", quantityChange: -1, reasonCode: "MANUAL", note: "found behind the shelf" },
    });
  });

  it("[IWR-06] with any other reason the note stays optional", async () => {
    await openAdjust();
    expect(within(modal(ADJUST)).getByText(/note \(optional\)/i)).toBeInTheDocument();
    expect(within(modal(ADJUST)).queryByText(/a note is required/i)).toBeNull();
  });

  it("[IWR-06] RED-BEFORE: a successful adjustment says so", async () => {
    api.apiPost.mockResolvedValue({ data: { id: "stock_1", quantity: 9 }, error: null, status: 201 });
    await openAdjust();
    await clickAndSettle(screen.getByRole("button", { name: "−" }));
    await clickAndSettle(screen.getByRole("button", { name: /apply adjustment/i }));
    await waitFor(() => expect(screen.queryByText(ADJUST)).toBeNull());
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("[IWR-06] RED-BEFORE: a successful transfer says so", async () => {
    api.apiPost.mockResolvedValue({ data: { id: "mov_1" }, error: null, status: 201 });
    await fillTransfer();
    await sendTransfer();
    await waitFor(() => expect(screen.queryByText(TRANSFER)).toBeNull());
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
  });
});
