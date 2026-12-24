/**
 * FU-WEB-TODAY-DUE-PERMISSION: Today's "Due this week" block follows the member's operations level.
 *
 * WHY: "Due this week" reads GET /command/businesses/:id/items/due, which ModuleScopeGuard keeps behind operations
 * read (command.controller.ts, D-40). Today drew the block, and fired its read, for every member, so a STAFF member
 * whose scope map grants no operations saw "Could not load what is due: Insufficient permissions: operations requires
 * read access (you have none)" on their home screen, a tile for a module that is not theirs (journey I6: a staff
 * member sees only tiles for their own modules).
 *
 * The web learns the level the way the command queue already does (lib/module-access.ts): the queue read (GET
 * .../items, the same guard and scope) is refused with ModuleScopeGuard's 403 naming "you have none". Until the
 * queue has answered, the block is not drawn and its read is not sent; a refusal naming none keeps it away; any other
 * answer (success, a 5xx, no answer) draws it as before, and a failure of its own read is still said (an error is
 * never hidden from a member who may read it).
 *
 * The real page is mounted with the real client (lib/api/command.ts, lib/api.ts); only `fetch`, the router and the
 * toaster are stubbed. Every read not under test answers 503.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, act } from "@testing-library/react";
import { GenomeProvider } from "@/contexts/genome-context";
import type { CommandItem, DueObligation } from "@/lib/api/command";
import { selectBusiness } from "@/lib/workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(),
    refresh: vi.fn(), prefetch: vi.fn(),
  }),
  usePathname: () => "/app/command-center",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), {
    success: vi.fn(), error: vi.fn(), message: vi.fn(),
    warning: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn(),
  }),
  Toaster: () => null,
}));

const BIZ = "biz_fu_today_due";
const NOW = "2026-12-05T10:00:00.000Z";
/** The first mount in a file also compiles the page. */
const PAGE_CASE_MS = 30_000;

type Answer = { status: number; body: unknown };
interface Sent { method: string; path: string }

/** ModuleScopeGuard's refusal, as GlobalHttpExceptionFilter answers it. */
function forbidden(path: string, have: string): Answer {
  return {
    status: 403,
    body: {
      statusCode: 403,
      message: `Insufficient permissions: operations requires read access (you have ${have})`,
      error: "Forbidden",
      timestamp: NOW,
      path,
    },
  };
}

const unavailable: Answer = { status: 503, body: { message: "Service Unavailable" } };

function jsonResponse(status: number, body: unknown): Response {
  const text = JSON.stringify(body);
  const statusText = status === 200 ? "OK" : status === 403 ? "Forbidden" : "Service Unavailable";
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => JSON.parse(text) as unknown,
    text: async () => text,
    clone() { return jsonResponse(status, body); },
  } as unknown as Response;
}

const QUEUE_PATH = `/command/businesses/${BIZ}/items`;
const DUE_PATH = `/command/businesses/${BIZ}/items/due`;

/** Serve the queue read (GET items) and the due read (GET items/due); every other request answers 503. */
function serve({ items, due }: { items: (path: string) => Answer; due: (path: string) => Answer }) {
  const sent: Sent[] = [];
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const { pathname } = new URL(url, "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    sent.push({ method, path: pathname });
    if (method === "GET" && pathname.endsWith(QUEUE_PATH)) {
      const answer = items(pathname);
      return jsonResponse(answer.status, answer.body);
    }
    if (method === "GET" && pathname.endsWith(DUE_PATH)) {
      const answer = due(pathname);
      return jsonResponse(answer.status, answer.body);
    }
    return jsonResponse(unavailable.status, unavailable.body);
  }));
  return {
    queueReads: () => sent.filter((r) => r.method === "GET" && r.path.endsWith(QUEUE_PATH)),
    dueReads: () => sent.filter((r) => r.method === "GET" && r.path.endsWith(DUE_PATH)),
  };
}

function obligation(id: string, title: string, businessId: string = BIZ): DueObligation {
  const item: CommandItem = {
    id, businessId, sourceModule: "finance", sourceType: null, sourceId: null,
    title, description: null, category: "MONEY", actionType: "REVIEW", status: "OPEN",
    priority: 50, urgency: 50, impactScore: 50, expectedValue: null, currency: null,
    riskTier: 1, requiresApproval: false, executableByKey: false, executionTool: null, executionPayload: null,
    recommendedBy: null, ownerType: null, ownerId: null, dueAt: null, snoozedUntil: null,
    completedAt: null, dismissedAt: null, createdAt: NOW, updatedAt: NOW,
  };
  return {
    ...item, kind: "OBLIGATION", owedToType: null, owedToId: null, owedToLabel: "Tax office", seriesId: null,
    dischargedAt: null, dischargeRef: null, overdue: false, daysUntilDue: 2,
  };
}

const RETURN_DUE = obligation("ci_fu_due_1", "File the quarterly return");
const listed: Answer = { status: 200, body: { items: [], total: 0 } };
const dueThisWeek = (items: DueObligation[]): Answer => ({
  status: 200,
  body: { window: { from: NOW, to: NOW, days: 7 }, total: items.length, overdueCount: 0, items },
});

async function renderToday() {
  const { default: Page } = await import("@/app/app/command-center/page");
  render(
    <GenomeProvider>
      <Page />
    </GenomeProvider>,
  );
  await screen.findByRole("heading", { level: 2, name: /^today$/i }, { timeout: 10_000 });
}

/** Let any read a just-settled answer would start go out, and its answer land. */
const settle = () => new Promise((r) => setTimeout(r, 100));

beforeEach(() => {
  window.localStorage.setItem("kf_business_id", BIZ);
  window.localStorage.setItem("activeBusinessId", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("FU-WEB-TODAY-DUE-PERMISSION: Today's Due this week follows the member's operations level", () => {
  it("[DTW-1] RED-BEFORE: a member without operations read (queue read 403, you have none) is shown neither Due this week nor Command Queue (D-414), no permission error, and the due read is never sent", async () => {
    const api = serve({ items: (path) => forbidden(path, "none"), due: (path) => forbidden(path, "none") });
    await renderToday();
    // Wait until the queue read settles (403 naming "you have none"): both sections stay hidden.
    await waitFor(() => expect(document.querySelector('[data-queue-read="settled"]')).toBeTruthy(), { timeout: 10_000 });
    await settle();

    expect(api.queueReads().length).toBeGreaterThan(0);
    expect(api.dueReads()).toHaveLength(0);
    expect(screen.queryByText(/Command Queue/i)).toBeNull();
    expect(screen.queryByTestId("command-actions-withheld")).toBeNull();
    expect(screen.queryByText(/No operations access/i)).toBeNull();
    expect(screen.queryByText("Due this week")).toBeNull();
    expect(screen.queryByText("Checking what is due…")).toBeNull();
    expect(screen.queryByText(/Could not load what is due/)).toBeNull();
    expect(screen.queryByText(/Insufficient permissions/)).toBeNull();
  }, PAGE_CASE_MS);

  it("[DTW-2] a member with operations read (the queue read succeeds): Due this week and Command Queue are drawn, due read once", async () => {
    const api = serve({ items: () => listed, due: () => dueThisWeek([RETURN_DUE]) });
    await renderToday();
    await screen.findByText(RETURN_DUE.title, {}, { timeout: 10_000 });
    expect(screen.getByText("Due this week")).toBeTruthy();
    expect(screen.getByText("Command Queue (0)")).toBeTruthy();
    await settle();
    expect(api.dueReads()).toHaveLength(1);
    expect(screen.queryByText(/Could not load what is due/)).toBeNull();
  }, PAGE_CASE_MS);

  it("[DTW-3] a member with operations read whose due read fails (503): the block is drawn and says the read failed, with Try again", async () => {
    const api = serve({ items: () => listed, due: () => unavailable });
    await renderToday();
    await screen.findByText(/^Could not load what is due/, {}, { timeout: 10_000 });
    expect(screen.getByText("Due this week")).toBeTruthy();
    expect(screen.getByRole("button", { name: /try again/i })).toBeTruthy();
    expect(api.dueReads().length).toBeGreaterThan(0);
  }, PAGE_CASE_MS);

  it("[DTW-4] a queue read that says nothing about the level (503) does not hide the block: it is drawn, its read is sent, and its own failure is said", async () => {
    const api = serve({ items: () => unavailable, due: () => unavailable });
    await renderToday();
    await screen.findByTestId("command-queue-unavailable", {}, { timeout: 10_000 });
    await screen.findByText(/^Could not load what is due/, {}, { timeout: 10_000 });
    expect(screen.getByText("Due this week")).toBeTruthy();
    expect(api.dueReads().length).toBeGreaterThan(0);
  }, PAGE_CASE_MS);

  it("[DTW-5] a switch from a business where the member reads operations (A) to one where they hold none (B): B's due read is never sent, no Command Queue, No operations access note, refusal, load error or loading state of the due panel ever shows while B's queue read is out or after it lands, A's rows are gone, and switching back to A brings both blocks back", async () => {
    const A = BIZ;
    const B = "biz_fu_today_due_b";
    const A_DUE = obligation("ci_fu_due_a", "File the quarterly return", A);
    const sent: Sent[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      const method = (init?.method ?? "GET").toUpperCase();
      sent.push({ method, path: pathname });
      if (method === "GET" && pathname.endsWith(`/command/businesses/${A}/items`)) return jsonResponse(200, { items: [], total: 0 });
      if (method === "GET" && pathname.endsWith(`/command/businesses/${A}/items/due`)) {
        const answer = dueThisWeek([A_DUE]);
        return jsonResponse(answer.status, answer.body);
      }
      if (method === "GET" && pathname.endsWith(`/command/businesses/${B}/items`)) {
        // B's queue refusal is held, so the state between the switch and B's answer can be watched.
        await new Promise((r) => setTimeout(r, 150));
        const answer = forbidden(pathname, "none");
        return jsonResponse(answer.status, answer.body);
      }
      if (method === "GET" && pathname.endsWith(`/command/businesses/${B}/items/due`)) {
        const answer = forbidden(pathname, "none");
        return jsonResponse(answer.status, answer.body);
      }
      return jsonResponse(unavailable.status, unavailable.body);
    }));
    const reads = (biz: string, route: "items" | "due") =>
      sent.filter((r) => r.method === "GET" && r.path.endsWith(`/command/businesses/${biz}/items${route === "due" ? "/due" : ""}`));

    await renderToday();
    await screen.findByText(A_DUE.title, {}, { timeout: 10_000 });
    expect(screen.getByText("Due this week")).toBeTruthy();
    expect(screen.getByText("Command Queue (0)")).toBeTruthy();

    // Watch every change to the page from the switch until B's refusal has landed.
    const FORBIDDEN_TEXT = /Insufficient permissions|Could not load what is due|Checking what is due|No operations access|Command Queue/;
    const seen: string[] = [];
    const check = () => {
      const text = document.body.textContent ?? "";
      const hit = FORBIDDEN_TEXT.exec(text);
      if (hit) seen.push(hit[0]);
      if (text.includes(A_DUE.title)) seen.push(`A's row: ${A_DUE.title}`);
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    try {
      act(() => { selectBusiness(B); });
      check();
      // The in-between window: B's queue read is out.
      await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
      check();
      expect(reads(B, "items").length).toBeGreaterThan(0);
      // B's refusal lands, and anything it would start has time to go out and answer.
      await waitFor(() => expect(document.querySelector('[data-queue-read="settled"]')).toBeTruthy(), { timeout: 10_000 });
      await act(async () => { await new Promise((r) => setTimeout(r, 150)); });
      check();
    } finally {
      observer.disconnect();
    }
    expect(reads(B, "due")).toHaveLength(0);
    expect(seen).toEqual([]);
    expect(screen.queryByText("Due this week")).toBeNull();
    expect(screen.queryByText(/Command Queue/i)).toBeNull();
    expect(screen.queryByTestId("command-actions-withheld")).toBeNull();

    // Back to A: both blocks, and A's rows, return.
    const aDueBefore = reads(A, "due").length;
    act(() => { selectBusiness(A); });
    await screen.findByText(A_DUE.title, {}, { timeout: 10_000 });
    expect(screen.getByText("Due this week")).toBeTruthy();
    expect(screen.getByText("Command Queue (0)")).toBeTruthy();
    expect(reads(A, "due").length).toBeGreaterThan(aDueBefore);
    expect(reads(B, "due")).toHaveLength(0);
  }, PAGE_CASE_MS);
});
