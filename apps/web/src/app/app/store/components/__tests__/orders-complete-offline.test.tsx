/**
 * Trial-N repair round 2, recheck G6PUB-RC1-2 (CR-V18-3, V1-33): Complete
 * offline reaches every unpaid CASH or MANUAL storefront order.
 *
 * The action was mounted only in the Operations snapshot, which shows at most
 * 3 active and 2 completed of the latest 20 orders and kept only uppercase
 * statuses, so an order the panel's own Confirm moved to 'awaiting_payment'
 * left both lists. The full store order list (Performance > Orders) had no such
 * action.
 *
 * Pinned here, with the data door (@/lib/api) stubbed with server-shaped
 * answers:
 *
 *   OCO-01  the store order list offers Complete offline on EVERY unpaid CASH
 *           or MANUAL storefront order (five here, more than the snapshot
 *           shows); it calls the site complete-offline route once with no body
 *           fields and renders the order the server answered
 *   OCO-02  not offered for an order a provider settles (WIPAY), a PAID order,
 *           a STANDARD (marketplace) order, or a cancelled or refunded order
 *   OCO-03  the server's refusal (403) is shown and the order is not changed
 *   OCO-04  the Operations snapshot keeps an order the server answered
 *           'awaiting_payment' (the marketplace vocabulary) among the active
 *           orders, with its Complete offline action
 *   OCO-05  the Operations snapshot offers Complete offline on every unpaid
 *           CASH storefront order it loaded (five here), not only on the 3
 *           active and 2 completed panels it shows
 *
 * G6PUB-R3-STORE-ORDER-DOORS (recheck G6PUB-RC2-3): the list loads the latest
 * 100 orders and searched them in the browser, so an older unpaid cash order
 * had no Complete offline anywhere.
 *
 *   OCO-06  a search asks the server (GET .../orders?search=), so an unpaid
 *           CASH order outside the latest 100 is found and offers Complete
 *           offline; clearing the search shows the latest orders again
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";

const apiPost = vi.fn();
const apiGet = vi.fn();
const apiPatch = vi.fn();
const toastError = vi.fn();
const toastSuccess = vi.fn();

vi.mock("@/lib/api", () => ({
  apiPost: (...args: unknown[]) => apiPost(...args),
  apiGet: (...args: unknown[]) => apiGet(...args),
  apiPatch: (...args: unknown[]) => apiPatch(...args),
}));
vi.mock("@/lib/workspace", () => ({ getStoredBusinessId: () => BIZ }));
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) } }));

const BIZ = "biz_oco";

// Operations mode's settings panels are not what OCO-04/05 read; stubbed once for the file, instead of a module reset
// and a fresh import of Operations mode in each case (P327). That spares each case a re-import; it does not make them
// cheap: rendering the whole Operations mode still takes 2 to 8 s under load, which their budgets below allow for. The
// order list and its panels stay real.
vi.mock("../delivery-config-panel", () => ({ DeliveryConfigPanel: () => null }));
vi.mock("../shipping-zones-panel", () => ({ ShippingZonesPanel: () => null }));
vi.mock("../qualification-config", () => ({ QualificationConfig: () => null }));
vi.mock("../hours-editor", () => ({ HoursEditor: () => null }));

import { OrdersPanel } from "../orders-panel";
import { OperationsMode } from "../operations-mode";
import { clickAndSettle } from "@/test/settle";

type ApiOrder = Record<string, unknown> & { id: string; orderNumber: string; status: string };

function apiOrder(n: number, over: Record<string, unknown> = {}): ApiOrder {
  return {
    id: `ord_oco_${n}`,
    orderNumber: `ORD-OCO-${n}`,
    status: "PENDING",
    type: "STOREFRONT",
    customerName: `Customer ${n}`,
    customerEmail: `oco${n}@test.local`,
    subtotal: 80,
    shippingFee: 0,
    taxAmount: 0,
    discountAmount: 0,
    total: 80,
    currency: "TTD",
    paymentStatus: "PENDING",
    paymentMethod: "CASH",
    items: [{ id: `it_${n}`, productId: "prod_oco", name: "Widget", quantity: 2, unitPrice: 40, total: 80, currency: "TTD" }],
    createdAt: `2026-11-0${n % 9 || 1}T10:00:00.000Z`,
    updatedAt: `2026-11-0${n % 9 || 1}T10:00:00.000Z`,
    ...over,
  };
}

function serveOrders(orders: ApiOrder[]) {
  apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith(`/site/businesses/${BIZ}/orders`)) {
      return { data: { data: orders, total: orders.length, page: 1, pageSize: 100, totalPages: 1 }, error: null };
    }
    return { data: null, error: null };
  });
}

const completeOffline = () => screen.queryByRole("button", { name: /Complete offline/i });

/**
 * P327 (OCO flakes): a ceiling, not a delay; each wait ends as soon as it holds. Under heavy load these cases render
 * slowly (OCO-06 renders the latest 100 orders twice; OCO-04/05 render the whole Operations mode, 2 to 8 s under load)
 * and ran past vitest's 5 s default with every check in them holding. So every wait in this file has this ceiling, and
 * each case a budget of its waits' ceilings plus WORK_MS for what it does between them (renders, clicks): a step that
 * does not happen reaches its own wait's ceiling, and fails with that wait's message, before the case's budget is
 * spent, as long as the case's other work stays under WORK_MS. P327 R2: OCO-01, which opened five orders in one case
 * (13 waits in one 30 s budget, so a late hang could report the case's timeout instead), is one case per order.
 * Timing the product promises (the search's 300 ms debounce) is pinned on fake timers, never on this ceiling.
 */
const WAIT_MS = 10_000;
const WAIT = { timeout: WAIT_MS };
const WORK_MS = 40_000;
/**
 * A case's budget: the ceilings of its `waits` sequential waits, plus `work` for what it does between them (WORK_MS,
 * unless the case does more). P327 R2, measured pinned to one core with busy loops beside it, a hang planted in each
 * case's last wait: at 96 loops the per-order and completion cases failed on that wait at 29 to 30 s, and OCO-06 (it
 * renders the latest 100 orders twice) at 72 to 75 s; at 128 loops at 47, 56 and 99 to 101 s, past budgets of 40, 50
 * and 70 s with a 20 s allowance (the case timeout then answered first, 1 run in 2). So the allowance is 40 s (budgets
 * of 60, 70 and, for OCO-06's three times, 170 s), above each case's time at 128 loops.
 */
const budget = (waits: number, work = WORK_MS) => waits * WAIT_MS + work;

async function openOrder(orderNumber: string) {
  await clickAndSettle(await screen.findByText(orderNumber, undefined, WAIT)); // P297: what the open starts lands inside act
}

beforeEach(() => {
  apiPost.mockReset();
  apiGet.mockReset();
  apiPatch.mockReset();
  toastError.mockReset();
  toastSuccess.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("store order list: Complete offline on every unpaid cash storefront order (G6PUB-RC1-2)", () => {
  /** The five unpaid CASH / MANUAL storefront orders OCO-01 lists (the fifth MANUAL, awaiting payment). */
  const unpaidCash = () => [1, 2, 3, 4, 5].map((n) => apiOrder(n, n === 5 ? { paymentMethod: "manual", paymentStatus: "UNPAID", status: "awaiting_payment" } : {}));

  it.each([1, 2, 3, 4, 5])("OCO-01: of five unpaid CASH / MANUAL storefront orders listed, ORD-OCO-%i offers Complete offline", async (n) => {
    serveOrders(unpaidCash());
    render(<OrdersPanel />);
    await openOrder(`ORD-OCO-${n}`);
    // At c549a12f: the store order list has no Complete offline action.
    expect(completeOffline(), `ORD-OCO-${n} offers Complete offline`).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(completeOffline()).toBeNull(), WAIT);
  }, budget(2));

  // P327 R3 (review A L1): the old OCO-01 opened the five orders one after another in one mounted panel; the per-order
  // cases each start fresh, so a state that goes stale across opens is read here: two orders opened in a row in one
  // panel, the second still offering Complete offline
  it("OCO-01: in one panel, ORD-OCO-1 opened and closed, then ORD-OCO-2 opened, still offers Complete offline", async () => {
    serveOrders(unpaidCash());
    render(<OrdersPanel />);
    await openOrder("ORD-OCO-1");
    expect(completeOffline(), "ORD-OCO-1 offers Complete offline").not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(completeOffline()).toBeNull(), WAIT);
    await openOrder("ORD-OCO-2");
    expect(completeOffline(), "ORD-OCO-2, opened second in the same panel, offers Complete offline").not.toBeNull();
  }, budget(3));

  it("OCO-01: Complete offline calls the site route and renders the server's order", async () => {
    const orders = unpaidCash();
    serveOrders(orders);
    render(<OrdersPanel />);
    const answered = { ...orders[0], status: "CONFIRMED", paymentStatus: "PAID", updatedAt: "2026-11-03T12:00:00.000Z" };
    apiPost.mockResolvedValue({ data: answered, error: null });
    await openOrder("ORD-OCO-1");
    await clickAndSettle(completeOffline()!); // P297: the write and the reload land inside act

    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1), WAIT);
    const [{ path, body }] = apiPost.mock.calls[0] as [{ path: string; body?: Record<string, unknown> }];
    expect(path).toBe(`/site/businesses/${BIZ}/orders/ord_oco_1/complete-offline`);
    expect(body ?? {}).toEqual({});
    // The server's answer is rendered: the order is paid, so the action is gone.
    await waitFor(() => expect(completeOffline()).toBeNull(), WAIT);
    expect(toastError).not.toHaveBeenCalled();
  }, budget(3));

  it.each([
    ["an order a provider settles (WIPAY)", { paymentMethod: "WIPAY" }],
    ["a PAID order", { paymentStatus: "PAID" }],
    ["a STANDARD (marketplace) order", { type: "STANDARD" }],
    ["a CANCELLED order", { status: "CANCELLED" }],
    ["a refunded order", { status: "REFUNDED", paymentStatus: "REFUNDED" }],
  ])("OCO-02: no Complete offline for %s", async (_label, over) => {
    serveOrders([apiOrder(1, over)]);
    render(<OrdersPanel />);
    await openOrder("ORD-OCO-1");
    expect(screen.getByText(/Payment:/)).toBeInTheDocument();
    expect(completeOffline()).toBeNull();
  }, budget(1));

  it("OCO-03: the server's refusal is shown and the order is not changed", async () => {
    serveOrders([apiOrder(1)]);
    apiPost.mockResolvedValue({ data: null, error: "Insufficient permissions: revenue requires write access (you have read)" });
    render(<OrdersPanel />);
    await openOrder("ORD-OCO-1");

    await clickAndSettle(completeOffline()!); // P297: the write and the reload land inside act

    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/revenue requires write access/)), WAIT);
    expect(completeOffline(), "still unpaid: the action stays").not.toBeNull();
  }, budget(2));
});

describe("store order list: Complete offline reaches orders outside the latest page (G6PUB-RC2-3)", () => {
  it("OCO-06: a search is answered by the server, so an older unpaid CASH order is found and offers Complete offline", async () => {
    const latest = Array.from({ length: 100 }, (_, i) => apiOrder(i + 1, { paymentStatus: "PAID", status: "DELIVERED" }));
    const older = apiOrder(500, { orderNumber: "ORD-OCO-OLD-500", customerName: "Olive Older", customerEmail: "older@test.local" });
    apiGet.mockImplementation(async (path: string) => {
      if (!path.startsWith(`/site/businesses/${BIZ}/orders`)) return { data: null, error: null };
      const search = new URL(`https://x.test${path}`).searchParams.get("search");
      const rows = search ? [older].filter((o) => String(o.orderNumber).toLowerCase().includes(search.toLowerCase())) : latest;
      return { data: { data: rows, total: search ? rows.length : 101, page: 1, pageSize: 100, totalPages: search ? 1 : 2 }, error: null };
    });
    render(<OrdersPanel />);
    await screen.findByText("ORD-OCO-1", undefined, WAIT);
    expect(screen.queryByText("ORD-OCO-OLD-500"), "not among the latest 100").toBeNull();

    // The search is debounced 300 ms (orders-panel.tsx), pinned on fake timers: not sent at 299 ms, sent at 300 ms. A
    // search that lags, or is never sent, fails here, saying so, whatever the load.
    const searchSent = () => apiGet.mock.calls.some(([p]) => String(p).includes("search=OLD-500"));
    vi.useFakeTimers();
    try {
      // Sweep S5 (P297d gate): the change and the clock run inside act, so the search's answer lands inside it too.
      act(() => { fireEvent.change(screen.getByLabelText("Search orders"), { target: { value: "OLD-500" } }); });
      await act(async () => { await vi.advanceTimersByTimeAsync(299); });
      expect(searchSent(), "not sent before the 300 ms debounce").toBe(false);
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(searchSent(), "the search went to the server at 300 ms").toBe(true);
    } finally {
      vi.useRealTimers();
    }

    // At 9f09d6c8: the search filters the 100 loaded orders in the browser, so the older order is never found.
    await openOrder("ORD-OCO-OLD-500");
    expect(completeOffline(), "the older unpaid cash order offers Complete offline").not.toBeNull();
    const searched = apiGet.mock.calls.map(([p]) => String(p)).filter((p) => p.includes("search="));
    expect(searched.some((p) => p.includes("search=OLD-500")), "the search went to the server").toBe(true);

    apiPost.mockResolvedValue({ data: { ...older, status: "CONFIRMED", paymentStatus: "PAID" }, error: null });
    await clickAndSettle(completeOffline()!); // P297: the write and the reload land inside act
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1), WAIT);
    expect((apiPost.mock.calls[0] as [{ path: string }])[0].path).toBe(`/site/businesses/${BIZ}/orders/ord_oco_500/complete-offline`);
    await waitFor(() => expect(completeOffline()).toBeNull(), WAIT);

    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.change(screen.getByLabelText("Search orders"), { target: { value: "" } });
    expect(await screen.findByText("ORD-OCO-1", undefined, WAIT), "the latest orders again").toBeInTheDocument();
  }, budget(5, 3 * WORK_MS)); // renders the latest 100 orders twice: see budget()
});

/**
 * Renders the store's Operations mode over these orders and loads the snapshot. SWP-STORE-OPS-WEB: the snapshot reads
 * the money-scoped list (GET /site/businesses/:b/orders), no longer the marketplace route.
 */
async function renderOperations(orders: ApiOrder[]) {
  apiGet.mockImplementation(async (path: string) => {
    if (path.startsWith(`/site/businesses/${BIZ}/orders`)) return { data: { data: orders, total: orders.length }, error: null };
    return { data: null, error: null };
  });

  render(
    <OperationsMode
      businessId={BIZ}
      storeEnabled
      businessHours={{}}
      storefrontConfig={{} as never}
      onConfigChange={vi.fn()}
      onSaveConfig={vi.fn(async () => undefined)}
      onStoreStatusChange={vi.fn(async () => undefined)}
      statusSaving={false}
      statusLocked={false}
      statusUncertain={false}
      configSaving={false}
      onHoursChange={vi.fn()}
      onSaveHours={vi.fn(async () => undefined)}
      hoursSaving={false}
    />,
  );
  await clickAndSettle(screen.getByRole("button", { name: /Load Orders/i })); // P297: the orders read lands inside act
}

describe("Operations snapshot keeps the marketplace vocabulary's active orders (G6PUB-RC1-2)", () => {
  it("OCO-05: every unpaid CASH storefront order in the snapshot offers Complete offline (five, past the snapshot's 3 / 2 caps)", async () => {
    const orders = [
      apiOrder(1),
      apiOrder(2),
      apiOrder(3, { status: "CONFIRMED" }),
      apiOrder(4, { status: "PROCESSING" }),
      apiOrder(5, { status: "DELIVERED" }),
      apiOrder(6, { status: "DELIVERED", paymentStatus: "PAID" }),
      apiOrder(7, { status: "DELIVERED", paymentStatus: "PAID" }),
      apiOrder(8, { status: "DELIVERED", paymentStatus: "PAID" }),
    ];
    await renderOperations(orders);

    // At c549a12f (R1): 3 active and 2 completed panels are shown, so only 3 of the 5 unpaid cash orders offer it.
    await waitFor(() => expect(screen.getAllByRole("button", { name: /Complete offline/i })).toHaveLength(5), WAIT);
  }, budget(1));

  it("OCO-04: an order answered 'awaiting_payment' stays among the active orders with its Complete offline action", async () => {
    await renderOperations([apiOrder(1, { status: "awaiting_payment" })]);
    // At c549a12f: 'awaiting_payment' is in neither list (0 active orders, no panel, no action).
    expect(await screen.findByText(/^1 active order$/, undefined, WAIT)).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Complete offline/i }, WAIT)).toBeInTheDocument();
  }, budget(2));
});
