/**
 * FU-SOT-STALE-ROWS-ON-SWITCH, FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE,
 * FU-SOT-FAILED-READ-EMPTY-LIST:
 *
 *   SOT-01 (FU-SOT-FAILED-READ-EMPTY-LIST): a failed orders read shows an error
 *          state with a Retry button instead of "No orders found", and Retry
 *          reloads the list.
 *   SOT-02 (FU-SOT-STALE-ROWS-ON-SWITCH): switching businesses (including via
 *          another tab's storage event) immediately clears the previous
 *          business's orders and open sheet and drops any late answer from the
 *          previous business.
 *   SOT-03 (FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE): write actions (Mark as, Cancel,
 *          Issue Refund, Complete offline) are offered only to a member whose
 *          module scope permits them, and money actions (Issue Refund, Complete
 *          offline) are never offered on a row served without money.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

let currentBiz = "biz_sot_a";
const apiGet = vi.fn();
const apiPost = vi.fn();
const apiPatch = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();

vi.mock("@/lib/api", () => ({
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPost: (...args: unknown[]) => apiPost(...args),
  apiPatch: (...args: unknown[]) => apiPatch(...args),
}));
vi.mock("@/lib/workspace", () => ({
  getStoredBusinessId: () => currentBiz,
}));
vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => toastError(...args),
    success: (...args: unknown[]) => toastSuccess(...args),
  },
}));

import { OrdersPanel } from "../orders-panel";

function orderFixture(id: string, orderNumber: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    businessId: currentBiz,
    orderNumber,
    status: "PENDING",
    type: "STOREFRONT",
    customerName: `Customer ${orderNumber}`,
    customerEmail: `${orderNumber.toLowerCase()}@test.local`,
    subtotal: 100,
    shippingFee: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 100,
    currency: "TTD",
    paymentStatus: "PENDING",
    paymentMethod: "CASH",
    items: [
      { id: `${id}_it`, productId: "prod_1", name: "Item", quantity: 1, unitPrice: 100, total: 100, currency: "TTD" },
    ],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

function redactedDeliveredOrderFixture(id: string, orderNumber: string) {
  return {
    id,
    businessId: currentBiz,
    orderNumber,
    status: "DELIVERED",
    type: "STOREFRONT",
    customerName: `Customer ${orderNumber}`,
    customerEmail: `${orderNumber.toLowerCase()}@test.local`,
    items: [{ id: `${id}_it`, productId: "prod_1", name: "Item", quantity: 1 }],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

function ordersPage(rows: unknown[]) {
  return { data: { data: rows, total: rows.length, page: 1, pageSize: 100, totalPages: 1 }, error: null };
}

beforeEach(() => {
  currentBiz = "biz_sot_a";
  apiGet.mockReset();
  apiPost.mockReset();
  apiPatch.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("OrdersPanel — FU-SOT-FAILED-READ-EMPTY-LIST, FU-SOT-STALE-ROWS-ON-SWITCH, FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE", () => {
  it("SOT-01 (FU-SOT-FAILED-READ-EMPTY-LIST): shows an error alert with Retry instead of 'No orders found', and Retry reloads", async () => {
    let attempts = 0;
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/my-access")) return { data: null, error: null };
      attempts += 1;
      if (attempts === 1) {
        return { data: null, error: "Orders service temporarily unavailable" };
      }
      return ordersPage([orderFixture("ord_retry_1", "ORD-RETRY-1")]);
    });

    render(<OrdersPanel />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Orders service temporarily unavailable");
    expect(screen.queryByText(/No orders found/i)).toBeNull();

    const retryBtn = screen.getByRole("button", { name: /retry/i });
    fireEvent.click(retryBtn);

    await screen.findByText("ORD-RETRY-1");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("SOT-02 (FU-SOT-STALE-ROWS-ON-SWITCH): cross-tab business switch clears previous rows immediately and drops late responses from the old business", async () => {
    let resolveSecondA: ((val: unknown) => void) | null = null;
    let resolveB: ((val: unknown) => void) | null = null;
    let aCalls = 0;

    apiGet.mockImplementation((path: string) => {
      if (path.includes("/my-access")) return Promise.resolve({ data: null, error: null });
      if (path.includes("/biz_sot_a/orders")) {
        aCalls += 1;
        if (aCalls === 1) {
          return Promise.resolve(ordersPage([orderFixture("ord_a1", "ORD-BIZ-A")]));
        }
        return new Promise((r) => {
          resolveSecondA = r;
        });
      }
      if (path.includes("/biz_sot_b/orders")) {
        return new Promise((r) => {
          resolveB = r;
        });
      }
      return Promise.resolve(ordersPage([]));
    });

    render(<OrdersPanel />);
    await screen.findByText("ORD-BIZ-A");

    // Open A's detail sheet before switching
    fireEvent.click(screen.getByText("ORD-BIZ-A"));
    await screen.findByText("Order ORD-BIZ-A");

    // Switch to business B via another browser tab's localStorage storage event
    currentBiz = "biz_sot_b";
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "kf_business_id", newValue: "biz_sot_b" }));
    });

    // Previous business rows and open sheet must vanish immediately while B loads
    await waitFor(() => {
      expect(screen.queryByText("ORD-BIZ-A")).toBeNull();
      expect(screen.queryByText("Order ORD-BIZ-A")).toBeNull();
    });

    // Even if a late response from A arrives now, it must be dropped
    if (resolveSecondA) {
      await act(async () => {
        resolveSecondA!(ordersPage([orderFixture("ord_a_late", "ORD-LATE-A")]));
      });
    }

    // Now B's response lands
    expect(resolveB).not.toBeNull();
    await act(async () => {
      resolveB!(ordersPage([orderFixture("ord_b1", "ORD-BIZ-B")]));
    });

    await screen.findByText("ORD-BIZ-B");
    expect(screen.queryByText("ORD-BIZ-A")).toBeNull();
    expect(screen.queryByText("ORD-LATE-A")).toBeNull();
  });

  it("SOT-03a (FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE): read-only member sees no status change, cancel, complete-offline, or refund actions", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/my-access")) {
        return { data: { modules: { storefront: "read", revenue: "read" } }, error: null };
      }
      return ordersPage([
        orderFixture("ord_p1", "ORD-PENDING-1", { status: "PENDING" }),
        orderFixture("ord_d1", "ORD-DELIV-1", { status: "DELIVERED", paymentStatus: "PAID" }),
      ]);
    });

    render(<OrdersPanel />);
    await screen.findByText("ORD-PENDING-1");
    await waitFor(() => {
      expect(apiGet.mock.calls.some(([p]) => String(p).includes("/my-access"))).toBe(true);
    });

    fireEvent.click(screen.getByText("ORD-PENDING-1"));
    await screen.findByText("Order ORD-PENDING-1");
    expect(screen.queryByRole("button", { name: /Mark as/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Cancel$/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Complete offline/i })).toBeNull();

    // Open delivered order — refund must also be hidden without revenue write
    fireEvent.click(screen.getByText("ORD-DELIV-1"));
    await screen.findByText("Order ORD-DELIV-1");
    expect(screen.queryByRole("button", { name: /Issue Refund/i })).toBeNull();
  });

  it("SOT-03b (FU-SOT-WRITE-ACTIONS-WITHOUT-SCOPE): never offers Issue Refund on a delivered order served without money", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/my-access")) {
        return { data: { modules: { storefront: "write", revenue: "none" } }, error: null };
      }
      return ordersPage([redactedDeliveredOrderFixture("ord_red_1", "ORD-REDACTED-DELIV")]);
    });

    render(<OrdersPanel />);
    await screen.findByText("ORD-REDACTED-DELIV");
    fireEvent.click(screen.getByText("ORD-REDACTED-DELIV"));
    await screen.findByText("Order ORD-REDACTED-DELIV");

    expect(screen.queryByRole("button", { name: /Issue Refund/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Complete offline/i })).toBeNull();
  });

  it("SOT-04 (FU-SOT-ROW-MARKUP-NESTING): order row button contains only phrasing markup (no nested div or p elements)", async () => {
    apiGet.mockImplementation(async (path: string) => {
      if (path.includes("/my-access")) {
        return { data: { modules: { storefront: "write", revenue: "write" } }, error: null };
      }
      return ordersPage([orderFixture("ord_m1", "ORD-MARKUP-1")]);
    });

    render(<OrdersPanel />);
    const refEl = await screen.findByText("ORD-MARKUP-1");
    const rowButton = refEl.closest("button");
    expect(rowButton).not.toBeNull();
    expect(rowButton!.querySelectorAll("div, p, section, article, ul, ol, li").length).toBe(0);
  });
});
