import { describe, it, expect, beforeEach } from "vitest";
import { FlightRecorderStore, flightRecorder, sanitizeClientText } from "../flight-recorder";
import { rankByAdaptiveUsage } from "../adaptive-ranking";
import {
  checkAndEmitUndoForDeletePath,
  clearTrackedAiEntities,
  emitAiDraftEditDiff,
  trackAiToolResultEntities,
} from "../ai-draft-diff";

describe("Client Flight Recorder & Adaptive UI Ranking", () => {
  let store: FlightRecorderStore;

  beforeEach(() => {
    store = new FlightRecorderStore();
    flightRecorder.reset();
    clearTrackedAiEntities();
  });

  it("scrubs tokens, emails, and card numbers before storing breadcrumbs", () => {
    const clean = sanitizeClientText(
      "Authorization Bearer tok_secret_12345 user jane@company.tt card 4242-4242-4242-4242",
    );
    expect(clean).not.toContain("tok_secret_12345");
    expect(clean).not.toContain("jane@company.tt");
    expect(clean).not.toContain("4242-4242-4242-4242");
  });

  it("detects rage clicks (>=3 clicks within 1s) and dead clicks (zero DOM/API activity)", () => {
    const t0 = 1_700_000_000_000;
    store.recordRouteChange("/app/commerce", t0);

    const c1 = store.recordClick("button:Save Invoice", t0 + 100);
    const c2 = store.recordClick("button:Save Invoice", t0 + 300);
    const c3 = store.recordClick("button:Save Invoice", t0 + 500);
    expect(c1.rageClick).toBe(false);
    expect(c2.rageClick).toBe(false);
    expect(c3.rageClick).toBe(true);

    // Dead click when DOM did not mutate and no API activity occurred
    const isDead = store.recordDeadClickIfInactive("button:BrokenBtn", t0 + 600, false, t0 + 1150);
    expect(isDead).toBe(true);

    // Negative control: NOT a dead click when DOM mutated
    const notDead = store.recordDeadClickIfInactive("button:WorkingBtn", t0 + 700, true, t0 + 1250);
    expect(notDead).toBe(false);

    const events = store.drainEventQueue();
    expect(events.some((e) => e.eventName === "friction.rage_click")).toBe(true);
    expect(events.some((e) => e.eventName === "friction.dead_click")).toBe(true);
  });

  it("detects route thrash (A -> B -> A within 5s)", () => {
    const t0 = 1_700_000_000_000;
    store.recordRouteChange("/app/crm", t0);
    store.recordRouteChange("/app/commerce", t0 + 1500);
    const res = store.recordRouteChange("/app/crm", t0 + 3000);
    expect(res.thrashDetected).toBe(true);
    const events = store.drainEventQueue();
    expect(events.some((e) => e.eventName === "friction.route_thrash")).toBe(true);
  });

  it("auto-queues api.error_5xx and api.slow while skipping /analytics/ paths to prevent recursion", () => {
    const t0 = 1_700_000_000_000;
    store.recordRouteChange("/app/finance", t0);

    store.recordApiCall(
      { method: "POST", path: "/analytics/businesses/b1/events/batch", status: 500, durationMs: 2500 },
      t0 + 100,
    );
    expect(store.peekEventQueueLength()).toBe(0);

    store.recordApiCall(
      { method: "GET", path: "/commerce/businesses/b1/invoices", status: 200, durationMs: 1650, correlationId: "req-slow-1" },
      t0 + 200,
    );
    store.recordApiCall(
      { method: "POST", path: "/commerce/businesses/b1/invoices", status: 502, durationMs: 300, correlationId: "req-502-2" },
      t0 + 300,
    );

    const snap = store.getSnapshot(t0 + 400);
    expect(snap.latestCorrelationId).toBe("req-502-2");

    const queued = store.drainEventQueue();
    expect(queued.map((e) => e.eventName)).toEqual(["api.slow", "api.error_5xx"]);
  });

  it("adaptively boosts recently and frequently used modules via exponential recency decay", () => {
    const now = 1_700_000_000_000;
    const items = [{ id: "crm" }, { id: "commerce" }, { id: "bookings" }];
    const usage = {
      bookings: { count: 8, lastUsedMs: now - 60_000 },
      crm: { count: 2, lastUsedMs: now - 30 * 24 * 60 * 60 * 1000 },
    };
    const ranked = rankByAdaptiveUsage(items, usage, now);
    expect(ranked.map((i) => i.id)).toEqual(["bookings", "crm", "commerce"]);
  });

  it("Wire 5: detects deleting an AI-created entity within 5 minutes and ignores expired or unrelated deletes", () => {
    const t0 = 1_700_000_000_000;
    const tracked = trackAiToolResultEntities(
      "create_invoice",
      { invoice: { id: "inv_ai_9876" } },
      { sessionId: "sess_1", variantKey: "standard:v2" },
      t0,
    );
    expect(tracked).toEqual(["inv_ai_9876"]);

    // Negative control: unrelated entity delete does NOT fire undo_within_5m
    expect(checkAndEmitUndoForDeletePath("/commerce/businesses/b1/invoices/inv_other_111", t0 + 10_000)).toBeNull();

    // Deleting the AI-created entity 90s later fires undo_within_5m
    const matched = checkAndEmitUndoForDeletePath("/commerce/businesses/b1/invoices/inv_ai_9876", t0 + 90_000);
    expect(matched?.entityId).toBe("inv_ai_9876");
    expect(matched?.variantKey).toBe("standard:v2");

    const queued = flightRecorder.drainEventQueue();
    expect(queued.some((e) => e.eventName === "ai.undo_within_5m")).toBe(true);
  });

  it("Wire 5: emits draft_approved_no_edit vs draft_edited based on user changes", () => {
    emitAiDraftEditDiff({
      module: "commerce",
      draftText: "Invoice total: TTD 500",
      finalText: "Invoice total: TTD 500",
    });
    emitAiDraftEditDiff({
      module: "commerce",
      draftText: "Invoice total: USD 500",
      finalText: "Invoice total: TTD 500 + 12.5% VAT",
    });

    const queued = flightRecorder.drainEventQueue();
    expect(queued.map((e) => e.eventName)).toEqual([
      "ai.draft_approved_no_edit",
      "ai.draft_edited",
    ]);
  });
});
