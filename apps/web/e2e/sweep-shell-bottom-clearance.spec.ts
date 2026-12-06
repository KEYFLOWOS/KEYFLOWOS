import { test, expect, settle, API_URL, type Tenant } from "./journeys/journey-helpers";
import { test as plain, type APIRequestContext, type Page } from "@playwright/test";

/**
 * FU-SHELL-BOTTOM-PADDING (board P243; owner ruling D-319, question 46): on a phone, every page of the app can be
 * scrolled until its last control is clear of the fixed bottom navigation.
 *
 * The app's scroll root (app/app/layout.tsx, data-scroll-root="app") pads its bottom (pb-28 below md), but the page
 * wrapper inside it (components/transitions/page-transition.tsx) was h-full: a page taller than the screen overflows
 * that box, and the padding sits at the box's end, under the overflow, not under the page. So the page's last controls
 * end under the bottom bar. Four pages patched this locally (pb-24), two with their own pb-28; the fix is once, in the
 * shell, and the patches go.
 *
 * The pages: the four that carried a local patch (My account, Your business, the bookings catalog, a contact's
 * timeline), the two with their own pb-28 (the genome hub, an expense's page), and long pages with no patch at all
 * (Settings, Reports, Finance settings, and others), which are the ones covered at the base.
 *
 * Live only (E2E_LIVE=1; README in e2e/journeys), at 375x812. For each page: the scroll root is scrolled to its end,
 * and the lowest control in the page (a button, link, field or [role=button] not inside a fixed or sticky layer) must
 * end above the top of the bottom navigation.
 *
 * R1 (review A, MINOR: a page could pass proving nothing): each page must have landed on the path asked for (not an
 * error, sign-in or other redirect), must have a control to measure, and the pages the bug is about (the six that
 * carried a patch, and Settings) must be taller than the screen, so the scroll root really scrolls. The contact's
 * timeline gets enough notes to be.
 *
 * (R1: /app/expenses is listed by the page it shows, /app/money/expenses: the old path redirects there, which the
 * landing check caught.)
 *
 * R2 (review A of cbea2996):
 * - MINOR: an error page passed every check (app/app/error.tsx is min-h-screen, with "Try Again" and a link, at the
 *   requested path). A page showing the error boundary ("Something went wrong", role=alert) now fails as unproven.
 * - MINOR: in the installed app on an iPhone the bar sits higher by the safe-area inset (mobile-bottom-nav-v2 pads
 *   it), while the scroll root's pb-28 did not: the last controls ended flush with the bar. The scroll root now adds
 *   env(safe-area-inset-bottom); each lowest control must end at least 8px above the bar; and the sweep runs again with
 *   an iPhone's insets (34px at the bottom, CDP Emulation.setSafeAreaInsetsOverride).
 * - NITs: Reports and Finance settings must scroll (they were RED at the base); a page asked with a query must keep it
 *   (/app/bookings?tab=catalog); a control clipped out of view by an overflow ancestor (KEY chat's off-canvas "New
 *   chat") is not counted. The check's own guarantees run without a server (@harness, below).
 *
 * V1-FU-WEB-SHELL-ROOT-SCROLL (FU-S2-03; docs/reconstruction/rnd/RND-SETTINGS-ROOT-SCROLL.md, section 5.1 step 5): the
 * app shell's root never scrolls; the page scrolls in data-scroll-root. On each page, once the scroll root is scrolled to
 * its end, the shell root (the scroll root's ancestor that clips its overflow and is the screen's height) has not
 * scrolled and has nothing to scroll: its scrollTop is 0 and its scrollHeight equals its clientHeight. Business mode of
 * the profile is checked at both widths by e2e/sweep-profile-save.spec.ts.
 *
 * The social OAuth callback's centring (R1 NIT) is pinned in jsdom
 * (app/app/social/oauth/[platform]/callback/__tests__/callback-centred.test.tsx): the page sits behind the dormant
 * Content Scheduler gate (social/layout.tsx), so in this app a browser never reaches it.
 */

/** Each page, and whether it must scroll (the pages the bug is about: the patched six and Settings). */
const PAGES: Array<{ path: string; mustScroll: boolean }> = [
  { path: "/app/settings/profile", mustScroll: true },
  { path: "/app/profile", mustScroll: true },
  { path: "/app/settings", mustScroll: true },
  { path: "/app/reports", mustScroll: true },
  { path: "/app/money/expenses", mustScroll: false },
  { path: "/app/money", mustScroll: false },
  { path: "/app/finance/settings", mustScroll: true },
  { path: "/app/bookings?tab=catalog", mustScroll: true },
  { path: "/app/genome", mustScroll: true },
  { path: "/app/settings/team", mustScroll: false },
];

const auth = (t: Tenant) => ({ Authorization: `Bearer ${t.token}` });

async function post<T>(request: APIRequestContext, owner: Tenant, path: string, data: unknown): Promise<T> {
  const res = await request.post(`${API_URL}${path}`, { headers: auth(owner), data });
  const text = await res.text();
  expect(res.status(), `POST ${path}: ${text.slice(0, 300)}`).toBe(201);
  return JSON.parse(text) as T;
}

/** How far above the bar's top the lowest control must end (R2: flush is not clear). */
const MARGIN = 8;

/** The app shell's root: how far it can scroll and has scrolled (null when there is no such root). */
type ShellRoot = { scrollTop: number; scrollHeight: number; clientHeight: number } | null;
type Clearance = { navTop: number | null; lowest: number | null; what: string; scrollable: boolean; errorShown: boolean; shell: ShellRoot };

/**
 * Run in the page: the page's lowest visible control and the bottom navigation's top, after the scroll root is scrolled
 * to its end; and whether the error boundary is showing. A control does not count when it is inside a fixed or sticky
 * layer, hidden, or clipped out of view by an ancestor that clips its overflow (R2 NIT 6).
 */
async function measure(): Promise<Clearance> {
  const root = document.querySelector<HTMLElement>('[data-scroll-root="app"]');
  const nav = document.querySelector<HTMLElement>('nav[aria-label="Mobile navigation"]');
  const errorShown = Array.from(document.querySelectorAll('[role="alert"]')).some((el) => /something went wrong/i.test(el.textContent ?? ""));
  if (!root || !nav) return { navTop: null, lowest: null, what: "no scroll root or bottom navigation", scrollable: false, errorShown, shell: null };
  root.scrollTop = root.scrollHeight;
  await new Promise((r) => setTimeout(r, 400));
  let shell: ShellRoot = null;
  for (let n = root.parentElement; n; n = n.parentElement) {
    const overflowY = getComputedStyle(n).overflowY;
    if ((overflowY === "hidden" || overflowY === "clip") && n.clientHeight === window.innerHeight) {
      shell = { scrollTop: n.scrollTop, scrollHeight: n.scrollHeight, clientHeight: n.clientHeight };
      break;
    }
  }
  const floating = (el: Element) => {
    for (let n: Element | null = el; n && n !== root; n = n.parentElement) {
      const pos = getComputedStyle(n).position;
      if (pos === "fixed" || pos === "sticky") return true;
    }
    return false;
  };
  const clipped = (el: Element, r: DOMRect) => {
    for (let n: Element | null = el.parentElement; n && n !== root; n = n.parentElement) {
      const style = getComputedStyle(n);
      if (style.overflowX === "visible" && style.overflowY === "visible") continue;
      const c = n.getBoundingClientRect();
      if (r.right <= c.left || r.left >= c.right || r.bottom <= c.top || r.top >= c.bottom) return true;
    }
    return false;
  };
  let lowest: number | null = null;
  let what = "";
  for (const el of Array.from(root.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button]"))) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0 || floating(el) || clipped(el, r)) continue;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none") continue;
    if (lowest === null || r.bottom > lowest) {
      lowest = r.bottom;
      what = `${el.tagName.toLowerCase()} "${((el as HTMLElement).innerText || el.getAttribute("aria-label") || "").trim().slice(0, 40)}"`;
    }
  }
  return { navTop: nav.getBoundingClientRect().top, lowest, what, scrollable: root.scrollHeight > root.clientHeight, errorShown, shell };
}
const clearance = (page: Page) => page.evaluate(measure);

/** What makes a page's measure prove nothing (wrong page, an error page, no control, too short to test the bar). */
function unprovenBy(path: string, landed: URL, c: Clearance, mustScroll: boolean): string[] {
  const asked = new URL(path, landed.origin);
  const out: string[] = [];
  if (landed.pathname !== asked.pathname) out.push(`${path}: landed on ${landed.pathname}`);
  // R2 NIT 4: a query asked for (a tab) is part of the page.
  for (const [k, v] of asked.searchParams) if (landed.searchParams.get(k) !== v) out.push(`${path}: landed without ${k}=${v}`);
  // R2 MINOR: the error boundary is not the page.
  if (c.errorShown) out.push(`${path}: the error boundary is showing`);
  if (c.lowest === null) out.push(`${path}: no control to measure`);
  if (mustScroll && !c.scrollable) out.push(`${path}: not taller than the screen, so it does not test the bar`);
  return out;
}
/** A page whose lowest control is not at least MARGIN px above the bar. */
const underBar = (path: string, c: Clearance) =>
  c.lowest !== null && c.navTop !== null && c.lowest > c.navTop - MARGIN ? [`${path}: ${c.what} ends at ${Math.round(c.lowest)}, the bar at ${Math.round(c.navTop)} (needs ${MARGIN}px)`] : [];

/** V1-FU-WEB-SHELL-ROOT-SCROLL: a page on which the shell root is missing, has scrolled, or has overflow to scroll. */
const shellMoved = (path: string, c: Clearance) =>
  c.shell === null
    ? [`${path}: no shell root (an ancestor of the scroll root that clips its overflow and is the screen's height)`]
    : c.shell.scrollTop !== 0 || c.shell.scrollHeight !== c.shell.clientHeight
      ? [`${path}: the shell root's scrollTop is ${c.shell.scrollTop} and its scrollHeight ${c.shell.scrollHeight} against its clientHeight ${c.shell.clientHeight}`]
      : [];

/** The pages, with the contact's timeline and an expense seeded for this tenant. */
async function seededPages(request: APIRequestContext, owner: Tenant) {
  const contact = await post<{ id: string }>(request, owner, `/crm/businesses/${owner.businessId}/contacts`, { firstName: "Keisha", lastName: "Clearance" });
  const expense = await post<{ id: string }>(request, owner, `/expenses/businesses/${owner.businessId}/expenses`, {
    description: "Printer paper", amount: 120, currency: owner.currency, date: new Date().toISOString().slice(0, 10), vendor: "Massy Stores", paymentMethod: "CASH",
  });
  // Enough notes that the contact's timeline is taller than the screen (the page that carried a patch must scroll).
  for (let i = 1; i <= 20; i += 1) {
    await post(request, owner, `/crm/businesses/${owner.businessId}/contacts/${contact.id}/notes`, { body: `Clearance note ${i}: called about the order` });
  }
  return [...PAGES, { path: `/app/crm/contacts/${contact.id}/timeline`, mustScroll: true }, { path: `/app/expenses/${expense.id}`, mustScroll: true }];
}

/** The sweep: each page scrolled to its end, measured, and checked (the safe-area inset, when given, set first). */
async function sweep(page: Page, pages: Array<{ path: string; mustScroll: boolean }>, insetLabel: string) {
  const covered: string[] = [];
  const unproven: string[] = [];
  const measured: string[] = [];
  const moved: string[] = [];
  for (const { path, mustScroll } of pages) {
    await page.goto(path);
    await settle(page, 1_500);
    const landed = new URL(page.url());
    const c = await clearance(page);
    expect(c.navTop, `${path}: the bottom navigation and the scroll root are there`).not.toBeNull();
    measured.push(`${path}: at ${landed.pathname}${landed.search}, lowest ${c.what} at ${c.lowest === null ? "none" : Math.round(c.lowest)}, nav at ${Math.round(c.navTop ?? 0)}, scrollable ${c.scrollable}${c.errorShown ? ", ERROR BOUNDARY" : ""}, shell root ${c.shell ? `${c.shell.scrollTop} of ${c.shell.scrollHeight}/${c.shell.clientHeight}` : "none"}`);
    unproven.push(...unprovenBy(path, landed, c, mustScroll));
    covered.push(...underBar(path, c));
    moved.push(...shellMoved(path, c));
  }
  test.info().annotations.push({ type: `clearance${insetLabel}`, description: measured.join("\n") });
  console.log(`clearance${insetLabel}\n${measured.join("\n")}`);
  expect(unproven, "pages that measured nothing (wrong page, an error page, no control, or too short to test the bar)").toEqual([]);
  expect(covered, `pages whose last control is not ${MARGIN}px clear of the bottom navigation`).toEqual([]);
  expect(moved, "pages on which the shell root scrolled or can scroll (V1-FU-WEB-SHELL-ROOT-SCROLL)").toEqual([]);
}

test.describe("on a phone, each page's last control can be scrolled clear of the bottom navigation (FU-SHELL-BOTTOM-PADDING, D-319 Q46)", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("every listed page's lowest control ends at least 8px above the bottom navigation once scrolled to the end", async ({ page, request, owner }) => {
    test.setTimeout(6 * 60_000);
    await sweep(page, await seededPages(request, owner), "");
  });

  test("R2: the same in the installed app on an iPhone (safe-area inset 34px at the bottom)", async ({ page, request, owner }) => {
    test.setTimeout(6 * 60_000);
    // What an installed web app on a notched iPhone reports (viewport-fit=cover, app/layout.tsx).
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 47, bottom: 34, left: 0, right: 0 } });
    await sweep(page, await seededPages(request, owner), " (safe-area bottom 34px)");
  });
});

/**
 * R2: the check's own guarantees, on pages made here (no server, no tenant): a page that would pass the old checks
 * must fail the new ones. Tagged @harness, as the journeys' self-check is.
 */
plain.describe("the clearance check itself (R2)", { tag: "@harness" }, () => {
  plain.use({ viewport: { width: 375, height: 812 } });
  const shell = (inner: string) => `<!doctype html><html><body style="margin:0">
    <div data-scroll-root="app" style="height:812px;overflow-y:auto">${inner}</div>
    <nav aria-label="Mobile navigation" style="position:fixed;left:0;right:0;bottom:16px;height:62px"></nav></body></html>`;

  plain("an error page at the path asked is not proof: the error boundary is reported", async ({ page }) => {
    await page.setContent(shell(`<div style="min-height:1200px" role="alert"><h2>Something went wrong</h2><button>Try Again</button><a href="/app">Dashboard</a></div><div style="height:120px"></div>`));
    const c = await clearance(page);
    expect(c.errorShown).toBe(true);
    expect(unprovenBy("/app/genome", new URL("http://localhost/app/genome"), c, true)).toEqual(["/app/genome: the error boundary is showing"]);
  });

  plain("a control flush with the bar is under it (the margin is 8px)", async ({ page }) => {
    // The bar's top is at 812 - 16 - 62 = 734; the button ends there exactly.
    await page.setContent(shell(`<div style="height:1200px"></div><button style="display:block;height:44px;margin:0">Last</button><div style="height:${812 - 734}px"></div>`));
    const c = await clearance(page);
    expect(Math.round(c.lowest!)).toBe(734);
    expect(underBar("/app/settings", c)).toHaveLength(1);
  });

  plain("a control clipped out of view by an overflow ancestor is not counted", async ({ page }) => {
    await page.setContent(shell(`<div style="height:300px;overflow:hidden;position:relative"><button style="position:absolute;top:900px">New chat</button><button>Send</button></div><div style="height:200px"></div>`));
    const c = await clearance(page);
    expect(c.what).toBe('button "Send"');
  });

  plain("a page that lost the query it was asked with is not the page", () => {
    const c: Clearance = { navTop: 734, lowest: 600, what: "button", scrollable: true, errorShown: false, shell: null };
    expect(unprovenBy("/app/bookings?tab=catalog", new URL("http://localhost/app/bookings"), c, true)).toEqual(["/app/bookings?tab=catalog: landed without tab=catalog"]);
    expect(unprovenBy("/app/bookings?tab=catalog", new URL("http://localhost/app/bookings?tab=catalog"), c, true)).toEqual([]);
  });
});
