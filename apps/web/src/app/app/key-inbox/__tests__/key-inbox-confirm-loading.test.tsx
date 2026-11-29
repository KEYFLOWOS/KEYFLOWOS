/**
 * P263 R8 F2 (WEDGE's review of R7): the KeyInbox action confirm (finance's ConfirmDialog, held by `loading` since R7)
 * is held only while its action is in flight. Before, `confirmLoading` was cleared only after the thread and the list
 * were read again, and never if building the request threw, so:
 *   (a) a confirm opened while the list is read again (after an action answered) opened held: "Working...", Cancel,
 *       Escape and the backdrop dead;
 *   (b) a due date that is not a date (new Date(..).toISOString() throws) left the confirm held for good, and every
 *       confirm opened after it.
 * P263 R9 (WEDGE M1): a send that throws (a network failure) is caught: "Action failed" is said, no rejection escapes
 * the confirm's handler, and loading is cleared.
 * Mounted on the real page; its data doors (@/lib/api/key-inbox) are stubbed with server-shaped answers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import type { KeyInboxThread, KeyInboxMessage } from "@/lib/api/key-inbox";

const api = vi.hoisted(() => ({
  fetchThreads: vi.fn(), fetchThread: vi.fn(), fetchThreadTimeline: vi.fn(), executeThreadAction: vi.fn(),
  updateThread: vi.fn(), replyToThread: vi.fn(), analyzeThread: vi.fn(),
}));
const toastMock = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: toastMock.toast, Toaster: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/app/key-inbox",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({ ...(await importOriginal<Record<string, unknown>>()), getStoredBusinessId: () => "biz_inbox" }));
vi.mock("@/lib/api/key-inbox", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...Object.fromEntries(Object.entries(api).map(([k, fn]) => [k, (...args: unknown[]) => fn(...args)])),
}));

import KeyInboxPage from "../page";

const NOW = "2026-11-28T09:00:00.000Z";
function thread(messages?: KeyInboxMessage[]): KeyInboxThread {
  return {
    id: "thr_1", businessId: "biz_inbox", channel: "email", subject: "Quote request", status: "OPEN", priority: "NORMAL",
    lastMessageAt: NOW, aiSummary: "Asks for a quote.", aiTags: [], createdAt: NOW, updatedAt: NOW, messages,
  };
}
function message(actions: KeyInboxMessage["suggestedActions"]): KeyInboxMessage {
  return {
    id: "msg_1", businessId: "biz_inbox", threadId: "thr_1", channel: "email", direction: "INBOUND", contentText: "Hello",
    attachments: [], suggestedActions: actions, createdAt: NOW,
  };
}
const ACTIONS = [
  { type: "mark_done", label: "Mark done", confidence: 0.9 },
  { type: "notify_team", label: "Notify team", confidence: 0.8 },
  { type: "create_task", label: "Create follow-up task", confidence: 0.7, payload: { title: "Send quote", dueDate: "not-a-date" } },
];

/** fetchThreads answers at once until hold() is called; after that, each read waits until released. */
let holding = false;
const heldReads: Array<() => void> = [];
beforeEach(() => {
  holding = false;
  heldReads.length = 0;
  for (const fn of Object.values(api)) fn.mockReset();
  for (const fn of [toastMock.toast.success, toastMock.toast.error]) fn.mockReset();
  api.fetchThreads.mockImplementation(() => holding
    ? new Promise((resolve) => { heldReads.push(() => resolve({ data: [thread()], error: null })); })
    : Promise.resolve({ data: [thread()], error: null }));
  api.fetchThread.mockResolvedValue({ data: thread([message(ACTIONS)]), error: null });
  api.fetchThreadTimeline.mockResolvedValue({ data: [], error: null });
  api.executeThreadAction.mockResolvedValue({ data: { type: "mark_done", success: true, message: "Done" }, error: null });
});
afterEach(() => cleanup());

const dialog = () => screen.queryByRole("dialog");
async function openThread() {
  render(<KeyInboxPage />);
  fireEvent.click(await screen.findByText("Quote request"));
  await screen.findByRole("button", { name: /Mark done/ });
}
function expectLive(confirmName: string) {
  const d = dialog();
  expect(d, "no confirm is open").not.toBeNull();
  expect(within(d!).queryByRole("button", { name: "Working..." }), "the confirm opened held (Working...)").toBeNull();
  const confirm = within(d!).getByRole("button", { name: confirmName }) as HTMLButtonElement;
  expect(confirm.disabled, "the confirm opened held (Working...)").toBe(false);
  expect((within(d!).getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled, "Cancel is dead in a confirm nothing is in flight for").toBe(false);
}

describe("F2: the KeyInbox action confirm is held only while its action is in flight", () => {
  it("(a) a confirm opened while the list is read again, after an action answered, is live; Escape cancels it", async () => {
    await openThread();
    fireEvent.click(screen.getByRole("button", { name: /Mark done/ }));
    holding = true;
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(heldReads.length).toBeGreaterThan(0));
    await waitFor(() => expect(dialog()).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: /Notify team/ }));
    expectLive("Confirm");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await waitFor(() => expect(dialog(), "Escape did not cancel a confirm nothing is in flight for").toBeNull());
    await act(async () => { heldReads.forEach((r) => r()); });
  });
  it("(b) a due date that is not a date: nothing is sent, the owner is told, and this confirm and the next one are live", async () => {
    await openThread();
    fireEvent.click(screen.getByRole("button", { name: /Create follow-up task/ }));
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Confirm" }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(api.executeThreadAction, "an action was sent with a due date that is not a date").not.toHaveBeenCalled();
    expect(toastMock.toast.error, "the owner was not told the due date is not a date").toHaveBeenCalled();
    expectLive("Confirm");
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(dialog()).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: /Notify team/ }));
    expectLive("Confirm");
  });
  it("P263 R9 (WEDGE M1): a send that throws is told as \"Action failed\", leaves no unhandled rejection, and the confirm is live again", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => { unhandled.push(reason); };
    process.on("unhandledRejection", onUnhandled);
    try {
      api.executeThreadAction.mockRejectedValue(new TypeError("Failed to fetch"));
      await openThread();
      fireEvent.click(screen.getByRole("button", { name: /Mark done/ }));
      fireEvent.click(within(dialog()!).getByRole("button", { name: "Confirm" }));
      await waitFor(() => expect(toastMock.toast.error, "a thrown send was not told").toHaveBeenCalledWith("Action failed"));
      await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
      expect(api.executeThreadAction).toHaveBeenCalledTimes(1);
      expectLive("Confirm");
      expect(unhandled, "the thrown send escaped as an unhandled rejection").toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
  it("control: while an action is in flight, its confirm is held; it closes once the action answers", async () => {
    let answer: (v: unknown) => void = () => {};
    api.executeThreadAction.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await openThread();
    fireEvent.click(screen.getByRole("button", { name: /Mark done/ }));
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Confirm" }));
    const working = await within(dialog()!).findByRole("button", { name: "Working..." });
    expect((working as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(dialog(), "Escape closed a confirm whose action is in flight").not.toBeNull();
    await act(async () => { answer({ data: { type: "mark_done", success: true, message: "Done" }, error: null }); });
    await waitFor(() => expect(dialog()).toBeNull());
  });
});
