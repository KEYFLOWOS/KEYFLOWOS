/**
 * P263 R7-4 (the local Chromium review of R6): the app's Escape shortcut (use-keyboard-shortcuts: Escape dispatches
 * kf:escape, which goes up one route level) does nothing when a layer took the Escape (it prevented the default) or a
 * layer is open (components/ui/overlay-stack). On /app/expenses/[id], Escape in the delete confirm cancelled it and
 * also went back to the expenses list.
 * Mounted on the real ExpenseDetailPage and the real shortcut hooks, as the app shell mounts them.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";

const BUSINESS = "biz_r7_esc";
const EXPENSE_ID = "exp_r7_esc";
const nav = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() }),
  Toaster: () => null,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => `/app/expenses/${EXPENSE_ID}`,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: EXPENSE_ID }),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("@/lib/workspace", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getStoredBusinessId: () => BUSINESS,
}));
vi.mock("@/hooks/use-upload", () => ({ useUpload: () => ({ uploadFile: vi.fn(), isUploading: false, progress: 0 }) }));
vi.mock("@/hooks/use-drive-upload", () => ({ useDriveUpload: () => ({ uploadToDrive: vi.fn(async () => true) }) }));

import ExpenseDetailPage from "../[id]/page";
import { useKeyboardShortcuts, useRouteKeyboardShortcuts } from "@/hooks/use-keyboard-shortcuts";

const EXPENSE = {
  id: EXPENSE_ID, description: "Printer toner", amount: 120, currency: "TTD", date: "2026-11-01T00:00:00.000Z",
  vendor: "Office Depot", paymentMethod: "cash", tags: [], isRecurring: false, status: "PAID", categoryId: null,
  createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z",
};
function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  return { ok: status < 400, status, statusText: "OK", headers: new Headers({ "content-type": "application/json" }), json: async () => JSON.parse(text) as unknown, text: async () => text, clone() { return this; } } as unknown as Response;
}
beforeEach(() => {
  nav.push.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    if (pathname.endsWith(`/expenses/businesses/${BUSINESS}/expenses/${EXPENSE_ID}`)) return jsonResponse(200, EXPENSE);
    if (pathname.endsWith("expense-categories") || pathname.endsWith("expense-budgets")) return jsonResponse(200, []);
    return jsonResponse(200, {});
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** The app shell's shortcut hooks. */
function Shell() {
  useKeyboardShortcuts();
  useRouteKeyboardShortcuts();
  return null;
}
const escapeOn = (el: Element) => act(() => { fireEvent.keyDown(el, { key: "Escape" }); });

describe("R7-4: the app's Escape shortcut leaves a page alone when a layer took the Escape", () => {
  it("Escape in the delete confirm cancels the confirm only: the page is not left", async () => {
    render(<><Shell /><ExpenseDetailPage /></>);
    await screen.findByRole("heading", { name: "Office Depot" });
    fireEvent.click(screen.getByRole("button", { name: /Delete expense/ }));
    const dialog = await screen.findByRole("dialog");
    escapeOn(document.activeElement && dialog.contains(document.activeElement) ? document.activeElement : dialog);
    expect(screen.queryByRole("dialog"), "Escape did not cancel the confirm").toBeNull();
    expect(nav.push, "Escape in the confirm also left the expense page").not.toHaveBeenCalled();
  });
  it("control: with nothing open, Escape goes up to the expenses list", async () => {
    render(<><Shell /><ExpenseDetailPage /></>);
    await screen.findByRole("heading", { name: "Office Depot" });
    escapeOn(document.body);
    expect(nav.push).toHaveBeenCalledWith("/app/expenses");
  });
});

describe("R7-4 in Chromium's order: the document's listeners, a microtask checkpoint, then the window's", () => {
  /** keydown listeners on document and window, in the order they were added, while still attached. */
  const listeners = { document: [] as EventListenerOrEventListenerObject[], window: [] as EventListenerOrEventListenerObject[] };
  beforeEach(() => {
    listeners.document.length = 0;
    listeners.window.length = 0;
    for (const [name, target] of [["document", document], ["window", window]] as const) {
      const add = target.addEventListener.bind(target);
      const remove = target.removeEventListener.bind(target);
      vi.spyOn(target, "addEventListener").mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | AddEventListenerOptions) => {
        if (t === "keydown") listeners[name].push(l);
        add(t, l, o);
      });
      vi.spyOn(target, "removeEventListener").mockImplementation((t: string, l: EventListenerOrEventListenerObject, o?: boolean | EventListenerOptions) => {
        if (t === "keydown") { const i = listeners[name].indexOf(l); if (i >= 0) listeners[name].splice(i, 1); }
        remove(t, l, o);
      });
    }
  });
  afterEach(() => vi.restoreAllMocks());
  /** A trusted Escape bubbling past the document to the window, with React's commit between them (the confirm the
   * document's listener cancelled is gone, and no layer is open, by the time the window's listeners run). */
  async function escapeWithCheckpoint(target: Element) {
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    Object.defineProperty(e, "target", { value: target });
    for (const name of ["document", "window"] as const) {
      for (const l of [...listeners[name]]) {
        if (!listeners[name].includes(l)) continue;
        await act(async () => {
          if (typeof l === "function") l.call(name === "document" ? document : window, e); else l.handleEvent(e);
          await Promise.resolve();
        });
      }
    }
  }
  it("Escape in the delete confirm: the confirm closes, and the page is not left (the Escape was marked handled)", async () => {
    render(<><Shell /><ExpenseDetailPage /></>);
    await screen.findByRole("heading", { name: "Office Depot" });
    fireEvent.click(screen.getByRole("button", { name: /Delete expense/ }));
    const dialog = await screen.findByRole("dialog");
    await escapeWithCheckpoint(dialog);
    expect(screen.queryByRole("dialog"), "Escape did not cancel the confirm").toBeNull();
    expect(nav.push, "the window's shortcut ran on an Escape the confirm had taken").not.toHaveBeenCalled();
  });
});

describe("R7-4: kf:escape (also sent by the mobile back gesture) leaves the page alone while a layer is open", () => {
  it("with the delete confirm open, kf:escape does not go up a level; with nothing open it does", async () => {
    render(<><Shell /><ExpenseDetailPage /></>);
    await screen.findByRole("heading", { name: "Office Depot" });
    fireEvent.click(screen.getByRole("button", { name: /Delete expense/ }));
    await screen.findByRole("dialog");
    act(() => { window.dispatchEvent(new CustomEvent("kf:escape")); });
    expect(nav.push, "the back gesture left the page under an open confirm").not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    act(() => { window.dispatchEvent(new CustomEvent("kf:escape")); });
    expect(nav.push).toHaveBeenCalledWith("/app/expenses");
  });
});
