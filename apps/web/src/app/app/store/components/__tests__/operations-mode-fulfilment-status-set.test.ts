import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { FULFILMENT_TIMELINE_STATUSES, fulfilmentView } from "../operations-mode";
import type { Order } from "../fulfillment-panel";

function readServerFulfilmentTimelineStatuses(): string[] {
  const serverFile = resolve(
    __dirname,
    "../../../../../../../server/src/modules/site/store-order.service.ts",
  );
  const src = readFileSync(serverFile, "utf8");
  const match = src.match(/const\s+FULFILMENT_TIMELINE_STATUSES\s*:\s*ReadonlySet<string>\s*=\s*new\s+Set\(\[([\s\S]*?)\]\);/);
  if (!match) {
    throw new Error("Could not locate FULFILMENT_TIMELINE_STATUSES in store-order.service.ts");
  }
  return [...match[1].matchAll(/['"]([a-z0-9_]+)['"]/gi)].map((m) => m[1].toLowerCase()).sort();
}

describe("FU-SOW-FULFILMENT-STATUS-SET: client fulfilment view matches server FULFILMENT_TIMELINE_STATUSES", () => {
  it("pins exact parity between client and server FULFILMENT_TIMELINE_STATUSES", () => {
    const serverSet = readServerFulfilmentTimelineStatuses();
    const clientSet = [...FULFILMENT_TIMELINE_STATUSES].sort();
    expect(serverSet.length).toBeGreaterThan(0);
    expect(clientSet).toEqual(serverSet);
  });

  it("drops payment, refund, and unknown timeline entries while keeping allowed fulfilment entries", () => {
    const rawOrder = {
      id: "ord_1",
      orderNumber: "ORD-001",
      status: "SHIPPED",
      type: "PHYSICAL",
      customerName: "Alex",
      customerEmail: "alex@example.com",
      total: 450,
      currency: "TTD",
      paymentStatus: "PAID",
      items: [{ id: "it_1", name: "Widget", quantity: 2, unitPrice: 225, total: 450 }],
      metadata: {
        taxRate: 0.125,
        refundedTotal: 50,
        statusTimeline: [
          { status: "placed", timestamp: "2026-12-01T10:00:00Z", note: "Order received" },
          { status: "awaiting_payment", timestamp: "2026-12-01T10:01:00Z", note: "Invoice #99" },
          { status: "PAID", timestamp: "2026-12-01T10:05:00Z", note: "TTD 450 via card" },
          { status: "  Shipped  ", timestamp: "2026-12-02T09:00:00Z", note: "Courier #42" },
          { status: "refunded", timestamp: "2026-12-03T08:00:00Z", note: "Partial refund TTD 50" },
          { status: "partially_refunded", timestamp: "2026-12-03T08:05:00Z" },
          { status: "payment_failed", timestamp: "2026-12-01T10:02:00Z" },
          { status: "disputed", timestamp: "2026-12-04T08:00:00Z" },
          { status: "custom_internal_money_event", timestamp: "2026-12-04T09:00:00Z" },
          { status: "delivered", timestamp: "2026-12-05T12:00:00Z" },
        ],
      },
    } as unknown as Order;

    const view = fulfilmentView(rawOrder);
    expect("total" in view).toBe(false);
    expect("currency" in view).toBe(false);
    expect("paymentStatus" in view).toBe(false);
    expect(view.items).toEqual([{ id: "it_1", name: "Widget", quantity: 2 }]);
    expect(view.metadata?.statusTimeline).toEqual([
      { status: "placed", timestamp: "2026-12-01T10:00:00Z", note: "Order received" },
      { status: "  Shipped  ", timestamp: "2026-12-02T09:00:00Z", note: "Courier #42" },
      { status: "delivered", timestamp: "2026-12-05T12:00:00Z" },
    ]);
  });

  it("handles missing or non-array timeline safely without leaking extra metadata", () => {
    const view = fulfilmentView({
      id: "ord_2",
      orderNumber: "ORD-002",
      status: "PENDING",
      type: "PHYSICAL",
      customerName: "Sam",
      customerEmail: "sam@example.com",
      items: [],
      metadata: { promoCode: "SAVE50" },
    } as unknown as Order);
    expect(view.metadata).toBeUndefined();
  });
});
