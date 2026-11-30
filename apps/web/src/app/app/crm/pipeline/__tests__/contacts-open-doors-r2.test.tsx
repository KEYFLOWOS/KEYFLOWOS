/**
 * FU-CONTACTS-OPEN-DOORS round 2 (board P347; review A of 2fe617ad). The harness is contacts-open-doors.test.tsx's:
 * ContactsPage renders for real inside the app's providers; only fetch, the Next router and the email composer are
 * stubbed.
 *
 *   OD-12  RED-BEFORE  (MAJOR) Enter and Space on a table row's own controls (its checkbox, its favorite button) are
 *                      those controls': no navigation, and the key is not default-prevented (the row took them and
 *                      opened the customer, so the control never fired)
 *   OD-13  RED-BEFORE  (MAJOR) Enter and Space on the favorites chip's "Remove from favorites" button are the
 *                      button's, in the list and the table views: no navigation or selection, not default-prevented
 *   OD-14  pin         (MEDIUM, a test gap: removing openOnKey from this list survived every case) a card under
 *                      "Contacts Requiring Action" in the focus view is a button and a tab stop, and Enter opens the
 *                      customer's page (the OD cases had no next action, so that list never showed)
 *   OD-15  pin         (LOW, a test gap: selecting in place there survived) the favorites strip in the kanban and
 *                      data-quality views opens the customer's page; only the list view, which has the panel, selects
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
  nav.router.replace.mockClear();
  window.localStorage.clear();
  window.localStorage.setItem("kf_token", "od-token");
  window.localStorage.setItem("kf_business_id", BIZ);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const { pathname } = new URL(url, "http://localhost");
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
      if (pathname === "/identity/businesses") return json(200, [{ id: BIZ }]);
      if (pathname === "/identity/me") return json(200, { id: "u_od", email: "owner@od.test" });
      if (pathname === `/crm/businesses/${BIZ}/contacts`) return json(200, { contacts: [ADA, BEN], nextCursor: null, hasMore: false });
      if (pathname === `/crm/businesses/${BIZ}/next-actions`) return json(200, nextActions);
      if (pathname === `/crm/businesses/${BIZ}/contacts/favorites`) return json(200, favorites);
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
describe("FU-CONTACTS-OPEN-DOORS round 2: a door's own controls keep their keys; every view's door opens the page", () => {
  it.each([["Enter"], [" "]])("OD-12 RED-BEFORE: %j on a table row's checkbox and favorite button is theirs: no navigation, not default-prevented", async (key) => {
    await mount("table");
    const row = await tableRow();
    const controls = [
      within(row).getByRole("checkbox", { name: /select ada/i }),
      within(row).getByRole("button", { name: /favorites/i }),
    ];
    for (const control of controls) {
      control.focus();
      const notPrevented = fireEvent.keyDown(control, { key });
      // At 2fe617ad: the row's handler takes the key, prevents its default and opens Ada's page.
      expect(notPrevented, `${control.getAttribute("aria-label")}: the key is not default-prevented`).toBe(true);
    }
    await settle(200);
    expect(pagePushes(), "no navigation from a key on the row's own controls").toEqual([]);
    // Control: the row itself still opens on the key.
    row.focus();
    fireEvent.keyDown(row, { key });
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
  });

  it.each([
    ["list", "Enter"], ["list", " "], ["table", "Enter"], ["table", " "],
  ] as const)("OD-13 RED-BEFORE: in the %s view, %j on the favorites chip's Remove button is the button's", async (view, key) => {
    favorites = [BEN];
    await mount(view);
    if (view === "list") {
      await waitFor(() =>
        expect(screen.getAllByRole("option", { name: /byron/i }).some((o) => o.getAttribute("aria-selected") === "true")).toBe(true),
      { timeout: 4000 });
    }
    const label = await screen.findByText(/^favorites$/i, {}, { timeout: 4000 });
    const chip = within(label.closest(".space-y-2") as HTMLElement).getByRole("button", { name: /ben baker/i });
    const remove = within(chip).getByRole("button", { name: "Remove from favorites" });
    remove.focus();
    const notPrevented = fireEvent.keyDown(remove, { key });
    // At 2fe617ad: the chip's handler takes the key and opens (or selects) Ben.
    expect(notPrevented, "the key is not default-prevented").toBe(true);
    await settle(200);
    expect(pagePushes(), "no navigation").toEqual([]);
    if (view === "list") {
      expect(screen.getAllByRole("option", { name: /baker/i }).some((o) => o.getAttribute("aria-selected") === "true"), "Ben is not selected").toBe(false);
    }
  });

  it("OD-14 pin: a card under Contacts Requiring Action is a tab stop and Enter opens the customer's page", async () => {
    nextActions = [{ id: "na_od14", type: "call", contactId: BEN.id, contactName: "Ben Baker", description: "Call Ben about his quote", estimatedTime: 5, priority: "urgent" }];
    await mount("focus");
    const heading = await screen.findByText(/^contacts requiring action$/i, {}, { timeout: 4000 });
    const section = heading.closest(".space-y-3") as HTMLElement;
    expect(section, "the Contacts Requiring Action list").toBeTruthy();
    const requiring = await within(section).findByLabelText(/^ben baker - /i, {}, { timeout: 4000 });
    // Without openOnKey this list's card would be an option with no tab stop and no key.
    expect(requiring.getAttribute("role")).toBe("button");
    expect(requiring.tabIndex).toBe(0);
    requiring.focus();
    fireEvent.keyDown(requiring, { key: "Enter" });
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${BEN.id}`]), { timeout: 4000 });
  });

  it.each([["kanban"], ["data-quality"]] as const)("OD-15 pin: the favorites strip in the %s view opens the customer's page", async (view) => {
    await mount(view);
    fireEvent.click(await favoriteChip());
    // Only "list" selects in place (its panel shows the selection); here nothing would show a selection.
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
  });
});
