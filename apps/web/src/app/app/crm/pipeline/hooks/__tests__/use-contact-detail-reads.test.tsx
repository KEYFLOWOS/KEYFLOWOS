/**
 * FU-CONTACT-PANEL-PRUNE (board P31; acceptance CDC-5, Codex P2 on #236): the list's side panel stops loading what it
 * no longer shows.
 *
 * SWP-CONTACT-DETAIL retired the side panel's tabs (BUG-062): ContactDetail draws no health strip, journey, conversation
 * context or cross-journey, and the panels that did (timeline-tab-panel and the other *-tab-panel.tsx) are mounted
 * nowhere. useContactDetail still sent GET health-metrics, journey, conversation-context and cross-journey on every
 * selection, and kept a conversation-context refresh, for nothing on screen.
 *
 * The reads are counted where they leave the web (fetch), with the real client and the real hook:
 *   UCD-01  the auto-select of the first contact sends the detail and revenue-summary reads, once each, and none of the
 *           four retired reads
 *   UCD-02  selecting a contact sends the detail, revenue-summary and insight-card reads, once each, and none of the
 *           four retired reads
 *   UCD-03  the hook no longer hands out the retired data or the conversation-context refresh
 *   UCD-04  control: what the panel shows still arrives (the contact, its revenue summary, its insight card)
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { settle } from "@/test/settle";
import { useContactDetail } from "../use-contact-detail";
import type { Contact } from "@/lib/client";

const BIZ = "biz_ucd";
const RETIRED = /\/contacts\/[^/]+\/(health-metrics|journey|conversation-context|cross-journey)(\?|$)/;

/** The path of every request the web sends, in order. */
let sent: string[] = [];

function pathOf(input: RequestInfo | URL): string {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  return new URL(raw, "http://web.test").pathname;
}

function answer(path: string): unknown {
  const id = path.split("/contacts/")[1]?.split("/")[0] ?? "c_1";
  if (path.endsWith("/revenue-summary")) return { contactId: id, currency: "TTD", lifetimeRevenue: 0, outstanding: 0, invoiceCount: 0 };
  if (path.endsWith("/insight-card")) return { contactId: id, stale: false, summary: "Insight", generatedAt: "2026-11-28T10:00:00.000Z" };
  if (/\/contacts\/[^/]+$/.test(path)) {
    return {
      contact: { id, businessId: BIZ, firstName: "Ana", lastName: "Lopez", email: "ana@ucd.test", status: "LEAD", tags: [], createdAt: "2026-11-01T10:00:00.000Z" },
      events: [], notes: [], tasks: [], invoices: [], bookings: [], customFieldValues: [],
    };
  }
  return {};
}

beforeEach(() => {
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const path = pathOf(input);
    sent.push(path);
    // P31 R2 (S4 review NIT): a retired read answers 404, so on the code before the prune UCD-04 is a clean control (a
    // plain failed read, no schema error under P297d's gate); UCD-01/02 still see that it was sent.
    if (RETIRED.test(path)) return new Response(JSON.stringify({ statusCode: 404, message: "Not Found" }), { status: 404, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify(answer(path)), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const contacts = [
  { id: "c_1", firstName: "Ana", lastName: "Lopez", email: "ana@ucd.test", status: "LEAD", tags: [] },
  { id: "c_2", firstName: "Ben", lastName: "Ali", email: "ben@ucd.test", status: "CUSTOMER", tags: [] },
] as unknown as Contact[];

const count = (re: RegExp) => sent.filter((p) => re.test(p)).length;
const detailOf = (id: string) => new RegExp(`/crm/businesses/${BIZ}/contacts/${id}$`);
const revenueOf = (id: string) => new RegExp(`/crm/businesses/${BIZ}/contacts/${id}/revenue-summary$`);
const insightOf = (id: string) => new RegExp(`/crm/businesses/${BIZ}/contacts/${id}/insight-card$`);

describe("the contact side panel reads only what it shows (FU-CONTACT-PANEL-PRUNE, CDC-5)", () => {
  it("UCD-01: the auto-select of the first contact sends the detail and revenue-summary reads once each, and no retired read", async () => {
    renderHook(() => useContactDetail(BIZ, contacts));
    await waitFor(() => expect(count(detailOf("c_1"))).toBe(1));
    await waitFor(() => expect(count(revenueOf("c_1"))).toBe(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    // At 9449aa63: health-metrics, journey, conversation-context and cross-journey are read for c_1 too.
    expect(sent.filter((p) => RETIRED.test(p)), JSON.stringify(sent)).toEqual([]);
    expect(sent).toHaveLength(2);
  });

  it("UCD-02: selecting a contact sends the detail, revenue-summary and insight-card reads once each, and no retired read", async () => {
    const { result } = renderHook(() => useContactDetail(BIZ, contacts));
    await waitFor(() => expect(count(detailOf("c_1"))).toBe(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    sent = [];

    act(() => { result.current.selectContact("c_2"); });
    await waitFor(() => expect(count(detailOf("c_2"))).toBe(1));
    await waitFor(() => expect(count(revenueOf("c_2"))).toBe(1));
    await waitFor(() => expect(count(insightOf("c_2"))).toBe(1));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    // At 9449aa63: the four retired reads are sent for c_2 as well.
    expect(sent.filter((p) => RETIRED.test(p)), JSON.stringify(sent)).toEqual([]);
    expect(sent).toHaveLength(3);
  });

  it("UCD-03: the hook no longer hands out the retired data or the conversation-context refresh", async () => {
    const { result } = renderHook(() => useContactDetail(BIZ, contacts));
    // P31 R1 (P297d gate): the hook's own reads land inside act before the test ends (they updated it afterwards).
    await settle(50);
    // At 9449aa63: all five are returned (the panel's ContactDetail accepts them and draws none).
    for (const key of ["healthMetrics", "journeyMilestones", "crossJourney", "conversationContext", "handleRefreshConversationContext"]) {
      expect(result.current, key).not.toHaveProperty(key);
    }
  });

  it("UCD-04: control: the contact, its revenue summary and its insight card still arrive", async () => {
    const { result } = renderHook(() => useContactDetail(BIZ, contacts));
    act(() => { result.current.selectContact("c_2"); });
    await waitFor(() => expect(result.current.selectedContact?.id).toBe("c_2"));
    await waitFor(() => expect(result.current.revenueSummary).not.toBeNull());
    await waitFor(() => expect(result.current.insightSnapshot).not.toBeNull());
    expect(result.current.detailError).toBeNull();
  });
});
