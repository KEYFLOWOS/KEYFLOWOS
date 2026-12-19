/**
 * FU-FOCUS-QUEUE-PENDING-DELETE: when a customer's single delete is pending
 * inside the 5-second Undo window, neither the next-action queue nor the focus
 * view (or AI next actions) offers that customer; clicking Undo brings them back.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const toastCapture = vi.hoisted(() => ({
  lastUndo: null as (() => void) | null,
}));

vi.mock("sonner", () => {
  const toastFn = vi.fn((_msg: string, opts?: { action?: { label?: string; onClick?: () => void } }) => {
    if (opts?.action?.onClick) {
      toastCapture.lastUndo = opts.action.onClick;
    }
    return "toast-id-1";
  });
  return {
    toast: Object.assign(toastFn, {
      info: vi.fn(),
      success: vi.fn(),
      error: vi.fn(),
      dismiss: vi.fn(),
    }),
  };
});

const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
  searchParams: new URLSearchParams(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/app/crm/contacts",
  useSearchParams: () => nav.searchParams,
}));

vi.mock("@/hooks/use-open-composer", () => ({
  useOpenComposer: () => vi.fn(),
}));

import { useContactsPipeline } from "../use-contacts-pipeline";

const BIZ = "biz_fq_del";
const ADA = { id: "c_fq_ada", firstName: "Ada", lastName: "Byron", status: "CLIENT" };
const BEN = { id: "c_fq_ben", firstName: "Ben", lastName: "Baker", status: "LEAD" };

const NEXT_ACTIONS = [
  { id: "na_ada", type: "call", contactId: ADA.id, contactName: "Ada Byron", description: "Call Ada", estimatedTime: 5, priority: "urgent" },
  { id: "na_ben", type: "call", contactId: BEN.id, contactName: "Ben Baker", description: "Call Ben", estimatedTime: 5, priority: "medium" },
];

const AI_NEXT_ACTIONS = [
  { type: "follow_up", contactId: ADA.id, contactName: "Ada Byron", reason: "Overdue", priority: "high" },
  { type: "follow_up", contactId: BEN.id, contactName: "Ben Baker", reason: "New lead", priority: "medium" },
];

beforeEach(() => {
  toastCapture.lastUndo = null;
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "fq-token");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      const json = (status: number, body: unknown) =>
        new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (pathname === "/identity/businesses") return json(200, [{ id: BIZ }]);
      if (pathname === "/identity/me") return json(200, { id: "u_fq", email: "owner@fq.test" });
      if (pathname === `/crm/businesses/${BIZ}/contacts`) return json(200, { contacts: [ADA, BEN], nextCursor: null, hasMore: false });
      if (pathname === `/crm/businesses/${BIZ}/next-actions`) return json(200, NEXT_ACTIONS);
      if (pathname === `/crm/businesses/${BIZ}/ai-next-actions`) return json(200, AI_NEXT_ACTIONS);
      return json(404, { statusCode: 404, message: `not stubbed: ${pathname}` });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("FU-FOCUS-QUEUE-PENDING-DELETE: pending-delete contacts are hidden from queue and focus view", () => {
  it("hides a contact with a pending single delete from nextActions and aiNextActions, and Undo brings them back", async () => {
    const { result, unmount } = renderHook(() => useContactsPipeline());

    await waitFor(() => {
      expect(result.current.contacts.map((c) => c.id)).toEqual([ADA.id, BEN.id]);
      expect(result.current.nextActions.map((a) => a.contactId)).toEqual([ADA.id, BEN.id]);
      expect(result.current.aiNextActions.map((a) => a.contactId)).toEqual([ADA.id, BEN.id]);
    }, { timeout: 4000 });

    // Start single delete on Ada (5s Undo window active).
    await act(async () => {
      await result.current.handleDeleteContact({ id: ADA.id });
    });

    // Neither the list, next-action queue, nor AI next-action list offers Ada while delete is pending.
    expect(result.current.contacts.map((c) => c.id)).toEqual([BEN.id]);
    expect(result.current.nextActions.map((a) => a.contactId)).toEqual([BEN.id]);
    expect(result.current.aiNextActions.map((a) => a.contactId)).toEqual([BEN.id]);
    expect(toastCapture.lastUndo).toBeTypeOf("function");

    // Clicking Undo restores Ada to the list, next-action queue, and AI next-action list.
    act(() => {
      toastCapture.lastUndo?.();
    });

    expect(result.current.contacts.map((c) => c.id)).toContain(ADA.id);
    expect(result.current.nextActions.map((a) => a.contactId)).toEqual([ADA.id, BEN.id]);
    expect(result.current.aiNextActions.map((a) => a.contactId)).toEqual([ADA.id, BEN.id]);

    unmount();
  });
});
