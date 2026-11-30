/**
 * FU-CONTACTS-OPEN-DOORS round 3 (board P347; review A of 70b104c6, items C and E; review B's three survivors). The
 * harness is contacts-open-doors-r2.test.tsx's: ContactsPage for real inside the app's providers; only fetch, the Next
 * router and the email composer are stubbed (the fetch stub also records the favorite toggles posted).
 *
 * jsdom has no keyboard activation: a key that is not default-prevented does not then click the control, as a browser
 * does. "The control acts" is shown in two steps: the key is not default-prevented (so a browser activates the control),
 * then the activation a browser would make (a click) does what the control is for, and nothing else.
 *
 *   OD-16  pin  (C; review B 1) X and x on a table row's checkbox and on its favorite button are theirs: not
 *               default-prevented, and the row is not selected (dropping x/X from the row's guard survived)
 *   OD-17  pin  (review B 2) ArrowDown and ArrowUp from a row's checkbox and favorite button still move between rows,
 *               as the row's comment promises (blocking the arrows from nested controls survived)
 *   OD-18  pin  (review B 3) Enter on the favorites chip itself opens the customer (table view) or selects them (list
 *               view) (only Space was tested on the chip)
 *   OD-19  pin  (E) the row's checkbox: Space is not default-prevented, and its activation selects the row, with no
 *               navigation
 *   OD-20  pin  (E; its own case, so its RED shows apart from the checkbox's) the row's favorite button: Enter is not
 *               default-prevented, and its activation posts the favorite toggle, with no navigation
 *   OD-21  pin  (E) the favorites chip's "Remove from favorites" in the kanban, focus and data-quality views (OD-13
 *               covered list and table): Enter and Space are not default-prevented, no navigation, and its activation
 *               posts the toggle for that customer
 *
 * Space on these buttons in the running app also meets KEY's push-to-talk listener (board P398); these cases are about
 * the contacts page's own handlers.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ReactNode } from "react";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { settle } from "@/test/settle";

// Stable objects, as Next gives them: a new URLSearchParams per call re-runs every effect that depends on it.
const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: vi.fn(), forward: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() },
  searchParams: new URLSearchParams(),
  params: {} as Record<string, string>,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => "/app/crm/contacts",
  useSearchParams: () => nav.searchParams,
  useParams: () => nav.params,
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("@/components/email/compose-context", () => ({ useCompose: () => ({ open: () => {} }) }));

import ContactsPage from "../../contacts/page";
import { NavigationContextProvider } from "@/lib/navigation-context";
import { AiContextProvider } from "@/contexts/ai-context";
import { NotesProvider } from "@/components/keyflow/notes-context";
import { GuideProvider } from "@/contexts/guide-context";
import { TtsProvider } from "@/components/tts";
import { KeyChatProvider } from "@/components/key/chat";
import { GenomeProvider } from "@/contexts/genome-context";

const BIZ = "biz_od";
const ADA = { id: "c_od_ada", firstName: "Ada", lastName: "Byron", status: "CLIENT" };
const BEN = { id: "c_od_ben", firstName: "Ben", lastName: "Baker", status: "LEAD" };
/** What GET next-actions answers (FVO-03/05); empty by default. */
let nextActions: unknown[] = [];
/** What GET contacts/favorites answers: Ada is a favorite by default, so the favorites strip shows. */
let favorites: unknown[] = [];
/** The favorite toggles posted (POST .../contacts/<id>/favorite), by path. */
const posts: string[] = [];

function AppProviders({ children }: { children: ReactNode }) {
  return (
    <NavigationContextProvider>
      <AiContextProvider>
        <NotesProvider>
          <GuideProvider>
            <TtsProvider>
              <KeyChatProvider>
                <GenomeProvider>{children}</GenomeProvider>
              </KeyChatProvider>
            </TtsProvider>
          </GuideProvider>
        </NotesProvider>
      </AiContextProvider>
    </NavigationContextProvider>
  );
}

beforeEach(() => {
  nav.router.push.mockClear();
  nextActions = [];
  favorites = [ADA];
  posts.length = 0;
  nav.router.replace.mockClear();
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "od-token");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      const { pathname } = new URL(url, "http://localhost");
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (pathname === "/identity/businesses") return json(200, [{ id: BIZ }]);
      if (pathname === "/identity/me") return json(200, { id: "u_od", email: "owner@od.test" });
      if (pathname === `/crm/businesses/${BIZ}/contacts`) return json(200, { contacts: [ADA, BEN], nextCursor: null, hasMore: false });
      if (pathname === `/crm/businesses/${BIZ}/next-actions`) return json(200, nextActions);
      if (pathname === `/crm/businesses/${BIZ}/contacts/favorites`) return json(200, favorites);
      if (method === "POST" && /\/contacts\/[^/]+\/favorite$/.test(pathname)) {
        posts.push(pathname);
        return json(201, { isFavorite: false, contact: ADA });
      }
      return json(404, { statusCode: 404, message: `not stubbed: ${pathname}` });
    }),
  );
});
afterEach(async () => {
  await settle(50);
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const pagePushes = () => nav.router.push.mock.calls.map(([to]) => String(to)).filter((to) => to.startsWith("/app/crm/contacts/"));

async function mount(view: "focus" | "list" | "table" | "kanban" | "data-quality") {
  window.localStorage.setItem("kf_pipeline_view", view);
  render(<AppProviders><ContactsPage /></AppProviders>);
  await settle(100);
}
/** Ada's chip in the favorites strip (the strip's label is "Favorites"). */
async function favoriteChip() {
  const label = await screen.findByText(/^favorites$/i, {}, { timeout: 4000 });
  const strip = label.closest(".space-y-2") as HTMLElement;
  expect(strip, "the favorites strip is on screen").toBeTruthy();
  return within(strip).getByRole("button", { name: /ada byron/i });
}
/** Ada's row in the table view. */
async function tableRow() {
  await screen.findByRole("grid", { name: "Contacts database table" }, { timeout: 4000 });
  const rows = await screen.findAllByRole("row", {}, { timeout: 4000 });
  const ada = rows.filter((r) => /byron/i.test(r.textContent ?? ""));
  expect(ada, "the table lists Ada once").toHaveLength(1);
  return ada[0];
}

/** Ada's row and its two controls. */
async function adaRowControls() {
  const row = await tableRow();
  return {
    row,
    checkbox: within(row).getByRole("checkbox", { name: /select ada/i }),
    heart: within(row).getByRole("button", { name: /favorites/i }),
  };
}
/** The table's rows that take focus, in order. */
const focusRows = () => Array.from(document.querySelectorAll<HTMLElement>('[role="grid"] tbody tr[tabindex]'));
/** The favorites strip's chip for a name. */
async function chipFor(name: RegExp) {
  const label = await screen.findByText(/^favorites$/i, {}, { timeout: 4000 });
  return within(label.closest(".space-y-2") as HTMLElement).getByRole("button", { name });
}
const settleMs = () => settle(200);

describe("FU-CONTACTS-OPEN-DOORS round 3: a row's and a chip's own controls keep their keys, and act", () => {
  it.each([
    ["checkbox", "x"], ["checkbox", "X"], ["heart", "x"], ["heart", "X"],
  ] as const)("OD-16 pin: %s, %j is the control's: not default-prevented, the row not selected", async (which, key) => {
    await mount("table");
    const { row, checkbox, heart } = await adaRowControls();
    const control = which === "checkbox" ? checkbox : heart;
    control.focus();
    expect(fireEvent.keyDown(control, { key }), "the key is not default-prevented").toBe(true);
    await settleMs();
    expect(row.getAttribute("aria-selected"), "the row is not selected").not.toBe("true");
    expect(pagePushes()).toEqual([]);
    // Control: X on the row itself selects it.
    row.focus();
    expect(fireEvent.keyDown(row, { key }), "the row takes its own X").toBe(false);
    await waitFor(() => expect(row.getAttribute("aria-selected")).toBe("true"));
  });

  it.each([["checkbox"], ["heart"]] as const)("OD-17 pin: ArrowDown and ArrowUp from a row's %s still move between rows", async (which) => {
    await mount("table");
    await tableRow();
    const rows = focusRows();
    expect(rows.length, "two rows").toBe(2);
    const controlIn = (row: HTMLElement) =>
      which === "checkbox" ? within(row).getByRole("checkbox") : within(row).getByRole("button", { name: /favorites/i });
    const fromFirst = controlIn(rows[0]);
    fromFirst.focus();
    expect(fireEvent.keyDown(fromFirst, { key: "ArrowDown" }), "ArrowDown is the row's").toBe(false);
    expect(document.activeElement, "focus moved to the next row").toBe(rows[1]);
    const fromSecond = controlIn(rows[1]);
    fromSecond.focus();
    expect(fireEvent.keyDown(fromSecond, { key: "ArrowUp" }), "ArrowUp is the row's").toBe(false);
    expect(document.activeElement, "focus moved to the previous row").toBe(rows[0]);
  });

  it.each([["table", "Enter"], ["list", "Enter"], ["table", " "], ["list", " "]] as const)("OD-18 pin: %s view, %j on the favorites chip itself opens or selects the customer", async (view, key) => {
    await mount(view);
    const chip = await favoriteChip();
    chip.focus();
    expect(fireEvent.keyDown(chip, { key }), "the chip takes its key").toBe(false);
    if (view === "table") {
      await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
    } else {
      await waitFor(() =>
        expect(screen.getAllByRole("option", { name: /byron/i }).some((o) => o.getAttribute("aria-selected") === "true")).toBe(true),
      { timeout: 4000 });
      expect(pagePushes(), "the list view selects in place").toEqual([]);
    }
  });

  it("OD-19 pin: the row's checkbox: Space is not default-prevented, and its activation selects the row, with no navigation", async () => {
    await mount("table");
    const { row, checkbox } = await adaRowControls();
    checkbox.focus();
    expect(fireEvent.keyDown(checkbox, { key: " " }), "Space is the checkbox's").toBe(true);
    fireEvent.click(checkbox); // what a browser does with a Space the page left alone
    await waitFor(() => expect(row.getAttribute("aria-selected")).toBe("true"));
    expect((checkbox as HTMLInputElement).checked).toBe(true);
    await settleMs();
    expect(pagePushes()).toEqual([]);
  });

  it("OD-20 pin: the row's favorite button: Enter is not default-prevented, and its activation posts the toggle, with no navigation", async () => {
    await mount("table");
    const { heart } = await adaRowControls();
    heart.focus();
    expect(fireEvent.keyDown(heart, { key: "Enter" }), "Enter is the favorite button's").toBe(true);
    fireEvent.click(heart); // what a browser does with an Enter the page left alone
    await waitFor(() => expect(posts).toEqual([`/crm/businesses/${BIZ}/contacts/${ADA.id}/favorite`]));
    await settleMs();
    expect(pagePushes()).toEqual([]);
  });

  it.each([
    ["kanban", "Enter"], ["kanban", " "], ["focus", "Enter"], ["focus", " "], ["data-quality", "Enter"], ["data-quality", " "],
  ] as const)("OD-21 pin: in the %s view, %j on the chip's Remove from favorites is the button's, and it posts the toggle", async (view, key) => {
    favorites = [BEN];
    await mount(view);
    const chip = await chipFor(/ben baker/i);
    const remove = within(chip).getByRole("button", { name: "Remove from favorites" });
    remove.focus();
    expect(fireEvent.keyDown(remove, { key }), "the key is not default-prevented").toBe(true);
    await settleMs();
    expect(pagePushes(), "no navigation").toEqual([]);
    fireEvent.click(remove);
    await waitFor(() => expect(posts).toEqual([`/crm/businesses/${BIZ}/contacts/${BEN.id}/favorite`]));
    expect(pagePushes(), "the removal opens nothing").toEqual([]);
  });
});
