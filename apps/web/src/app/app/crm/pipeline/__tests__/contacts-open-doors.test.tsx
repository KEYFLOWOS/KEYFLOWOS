/**
 * FU-CONTACTS-OPEN-DOORS (board P347; journey C4, "every door to a customer opens /app/crm/contacts/<id>"): the doors
 * on the Customers page that FU-C4-FOCUS-OPEN's reviews found still open nothing.
 *
 * Outside the list view there is no side panel (pipeline-tab-content.tsx's expandedPanel renders only in the list),
 * so selecting a customer there shows nothing: the URL stays at /app/crm/contacts.
 *
 *   OD-01  RED-BEFORE  the favorites strip in the table view opens the customer's page
 *   OD-02  RED-BEFORE  the favorites strip in the focus view opens the customer's page
 *   OD-03  control     the favorites strip in the list view selects the customer in place (the side panel Release 0
 *                      edits through), with no navigation
 *   OD-04  RED-BEFORE  a click on a table view row opens the customer's page
 *   OD-05  RED-BEFORE  Enter and Space on a focused table view row open the customer's page
 *   OD-06  RED-BEFORE  a focus view card is a tab stop (role button, tabIndex 0) and Enter opens the customer's page,
 *                      exactly once
 *   OD-07  RED-BEFORE  Space on a focus view card opens the customer's page, exactly once
 *   OD-08  control     in the list view the cards are not tab stops: the listbox is the one tab stop, and Enter on it
 *                      selects the focused customer in place, once (a second toggle would deselect), with no navigation
 *   OD-09  control     a key pressed on a link inside a focus card (its email, phone or WhatsApp) is that link's: the
 *                      card does not open; without openOnKey the card takes no keys at all
 * Round 1 (review A):
 *   OD-10  pin         a focus card is a button, not an option: it carries no aria-selected (a button has no selected
 *                      state), while the list's card (an option) keeps it
 *   OD-11  pin         Enter and Space on a focus card are default-prevented, so Space does not scroll the page and
 *                      Enter does not submit a form around it; another key is not (R2, WEDGE NIT: pinned by the
 *                      dispatch's own answer; a keydown never submits a form in jsdom, so an onSubmit check there
 *                      could not fail and is gone)
 *
 * ContactsPage renders for real inside the app's providers (as focus-view-open.test.tsx mounts it); only fetch, the
 * Next router and the email composer are stubbed.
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
import { ContactCard } from "@/components/contacts/contact-card";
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

async function mount(view: "focus" | "list" | "table") {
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
/** Ada's card in the focus view (its accessible name is "<name> - <status>"). */
async function focusCard() {
  expect(await screen.findByText(/^(all contacts|contacts requiring action)$/i, {}, { timeout: 4000 })).toBeInTheDocument();
  const cards = screen.getAllByLabelText(/^ada byron - /i);
  expect(cards, "the focus view shows Ada's card once").toHaveLength(1);
  return cards[0];
}

describe("FU-CONTACTS-OPEN-DOORS: every door to a customer on the Customers page opens their page", () => {
  it("OD-01 RED-BEFORE: the favorites strip in the table view opens the customer's page", async () => {
    await mount("table");
    fireEvent.click(await favoriteChip());
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
  });

  it("OD-02 RED-BEFORE: the favorites strip in the focus view opens the customer's page", async () => {
    await mount("focus");
    fireEvent.click(await favoriteChip());
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
  });

  it("OD-03 control: the favorites strip in the list view selects the customer in place, with no navigation", async () => {
    favorites = [BEN];
    await mount("list");
    // The list selects its first customer (Ada) by itself once loaded: wait for that before the click.
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: /byron/i }).some((o) => o.getAttribute("aria-selected") === "true")).toBe(true),
    { timeout: 4000 });
    const label = await screen.findByText(/^favorites$/i, {}, { timeout: 4000 });
    fireEvent.click(within(label.closest(".space-y-2") as HTMLElement).getByRole("button", { name: /ben baker/i }));
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: /baker/i }).some((o) => o.getAttribute("aria-selected") === "true")).toBe(true),
    { timeout: 4000 });
    expect(pagePushes()).toEqual([]);
  });

  it("OD-04 RED-BEFORE: a click on a table view row opens the customer's page", async () => {
    await mount("table");
    fireEvent.click(await tableRow());
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
  });

  it.each([["Enter"], [" "]])("OD-05 RED-BEFORE: %j on a focused table view row opens the customer's page", async (key) => {
    await mount("table");
    const row = await tableRow();
    row.focus();
    expect(document.activeElement).toBe(row);
    fireEvent.keyDown(row, { key });
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
  });

  it.each([["OD-06", "Enter"], ["OD-07", " "]])("%s RED-BEFORE: a focus view card is a tab stop and %j opens the customer's page once", async (_id, key) => {
    await mount("focus");
    const card = await focusCard();
    expect(card.getAttribute("role")).toBe("button");
    expect(card.tabIndex).toBe(0);
    card.focus();
    expect(document.activeElement, "the card takes focus").toBe(card);
    fireEvent.keyDown(card, { key });
    await waitFor(() => expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]), { timeout: 4000 });
    // Nothing else opens it a second time once the key's work is done.
    await settle(200);
    expect(pagePushes()).toEqual([`/app/crm/contacts/${ADA.id}`]);
  });

  it("OD-08 control: in the list view the listbox is the one tab stop, and Enter selects the focused customer once", async () => {
    await mount("list");
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: /byron/i }).some((o) => o.getAttribute("aria-selected") === "true")).toBe(true),
    { timeout: 4000 });
    const listbox = screen.getByRole("listbox", { name: "Contacts list" });
    expect(listbox.tabIndex).toBe(0);
    const stops = [...listbox.querySelectorAll<HTMLElement>("[tabindex]")].filter((el) => el.tabIndex >= 0);
    expect(stops, "no card inside the listbox is a tab stop").toEqual([]);
    expect(within(listbox).queryAllByRole("button", { name: / - (lead|client)/i }), "the cards stay options, not buttons").toEqual([]);
    listbox.focus();
    fireEvent.keyDown(listbox, { key: "ArrowDown" });
    fireEvent.keyDown(listbox, { key: "ArrowDown" });
    fireEvent.keyDown(listbox, { key: "Enter" });
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: /baker/i }).some((o) => o.getAttribute("aria-selected") === "true")).toBe(true),
    { timeout: 4000 });
    await settle(200);
    expect(screen.getAllByRole("option", { name: /baker/i }).some((o) => o.getAttribute("aria-selected") === "true"), "selected once, not toggled back").toBe(true);
    expect(pagePushes()).toEqual([]);
  });

  it("OD-09 control: a key on a link inside a focus card is the link's; without openOnKey the card takes no keys", () => {
    const onClick = vi.fn();
    const cat = { id: "c_od_cat", firstName: "Cat", lastName: "Cole", status: "LEAD", email: "cat@od.test", phone: "+18685550100" };
    const { unmount } = render(<ContactCard contact={cat} onClick={onClick} openOnKey />);
    const card = screen.getByRole("button", { name: /^cat cole - lead$/i });
    const inner = [...card.querySelectorAll<HTMLElement>("a")];
    expect(inner.length, "the card shows its contact links").toBeGreaterThan(0);
    for (const link of inner) {
      fireEvent.keyDown(link, { key: "Enter" });
      fireEvent.keyDown(link, { key: " " });
    }
    expect(onClick).not.toHaveBeenCalled();
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.keyDown(card, { key: "a" });
    expect(onClick).toHaveBeenCalledTimes(1);
    unmount();
    render(<ContactCard contact={cat} onClick={onClick} />);
    const option = screen.getByRole("option", { name: /^cat cole - lead$/i });
    expect(option.hasAttribute("tabindex")).toBe(false);
    fireEvent.keyDown(option, { key: "Enter" });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  const card = { id: "c_od_dee", firstName: "Dee", lastName: "Dunn", status: "LEAD" };

  it("OD-10 pin: a focus card (a button) carries no aria-selected; the list's card (an option) keeps it", () => {
    const { unmount } = render(<ContactCard contact={card} onClick={vi.fn()} openOnKey isSelected />);
    const button = screen.getByRole("button", { name: /^dee dunn - lead$/i });
    expect(button.hasAttribute("aria-selected"), "no aria-selected on a button").toBe(false);
    unmount();
    render(<ContactCard contact={card} onClick={vi.fn()} isSelected />);
    expect(screen.getByRole("option", { name: /^dee dunn - lead$/i }).getAttribute("aria-selected")).toBe("true");
  });

  it.each([["Enter"], [" "]])("OD-11 pin: %j on a focus card is default-prevented (no scroll, no form submit)", (key) => {
    const onClick = vi.fn();
    render(<ContactCard contact={card} onClick={onClick} openOnKey />);
    const button = screen.getByRole("button", { name: /^dee dunn - lead$/i });
    // fireEvent returns dispatchEvent's answer: false when a handler called preventDefault.
    expect(fireEvent.keyDown(button, { key }), `${JSON.stringify(key)} is default-prevented`).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(fireEvent.keyDown(button, { key: "a" }), "another key is left alone").toBe(true);
  });
});

