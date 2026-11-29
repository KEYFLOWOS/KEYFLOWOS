import { test, expect, settle, API_URL, type Tenant } from "./journeys/journey-helpers";
import type { APIRequestContext, Page } from "@playwright/test";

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
 * The social OAuth callback's centring (R1 NIT) is pinned in jsdom
 * (app/app/social/oauth/[platform]/callback/__tests__/callback-centred.test.tsx): the page sits behind the dormant
 * Content Scheduler gate (social/layout.tsx), so in this app a browser never reaches it.
 */

/** Each page, and whether it must scroll (the pages the bug is about: the patched six and Settings). */
const PAGES: Array<{ path: string; mustScroll: boolean }> = [
  { path: "/app/settings/profile", mustScroll: true },
  { path: "/app/profile", mustScroll: true },
  { path: "/app/settings", mustScroll: true },
  { path: "/app/reports", mustScroll: false },
  { path: "/app/money/expenses", mustScroll: false },
  { path: "/app/money", mustScroll: false },
  { path: "/app/finance/settings", mustScroll: false },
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

/** The page's lowest control and the bottom navigation's top, after the scroll root is scrolled to its end. */
async function clearance(page: Page): Promise<{ navTop: number | null; lowest: number | null; what: string; scrollable: boolean }> {
  return page.evaluate(async () => {
    const root = document.querySelector<HTMLElement>('[data-scroll-root="app"]');
    const nav = document.querySelector<HTMLElement>('nav[aria-label="Mobile navigation"]');
    if (!root || !nav) return { navTop: null, lowest: null, what: "no scroll root or bottom navigation", scrollable: false };
    root.scrollTop = root.scrollHeight;
    await new Promise((r) => setTimeout(r, 400));
    const floating = (el: Element) => {
      for (let n: Element | null = el; n && n !== root; n = n.parentElement) {
        const pos = getComputedStyle(n).position;
        if (pos === "fixed" || pos === "sticky") return true;
      }
      return false;
    };
    let lowest: number | null = null;
    let what = "";
    for (const el of Array.from(root.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button]"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || floating(el)) continue;
      const style = getComputedStyle(el);
      if (style.visibility === "hidden" || style.display === "none") continue;
      if (lowest === null || r.bottom > lowest) {
        lowest = r.bottom;
        what = `${el.tagName.toLowerCase()} "${((el as HTMLElement).innerText || el.getAttribute("aria-label") || "").trim().slice(0, 40)}"`;
      }
    }
    return { navTop: nav.getBoundingClientRect().top, lowest, what, scrollable: root.scrollHeight > root.clientHeight };
  });
}

test.describe("on a phone, each page's last control can be scrolled clear of the bottom navigation (FU-SHELL-BOTTOM-PADDING, D-319 Q46)", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test("every listed page's lowest control ends above the bottom navigation once scrolled to the end", async ({ page, request, owner }) => {
    test.setTimeout(6 * 60_000);
    const contact = await post<{ id: string }>(request, owner, `/crm/businesses/${owner.businessId}/contacts`, { firstName: "Keisha", lastName: "Clearance" });
    const expense = await post<{ id: string }>(request, owner, `/expenses/businesses/${owner.businessId}/expenses`, {
      description: "Printer paper", amount: 120, currency: owner.currency, date: new Date().toISOString().slice(0, 10), vendor: "Massy Stores", paymentMethod: "CASH",
    });
    // Enough notes that the contact's timeline is taller than the screen (the page that carried a patch must scroll).
    for (let i = 1; i <= 20; i += 1) {
      await post(request, owner, `/crm/businesses/${owner.businessId}/contacts/${contact.id}/notes`, { body: `Clearance note ${i}: called about the order` });
    }
    const pages = [...PAGES, { path: `/app/crm/contacts/${contact.id}/timeline`, mustScroll: true }, { path: `/app/expenses/${expense.id}`, mustScroll: true }];
    const covered: string[] = [];
    const unproven: string[] = [];
    const measured: string[] = [];
    for (const { path, mustScroll } of pages) {
      await page.goto(path);
      await settle(page, 1_500);
      const landed = new URL(page.url());
      const asked = new URL(path, landed.origin);
      const c = await clearance(page);
      expect(c.navTop, `${path}: the bottom navigation and the scroll root are there`).not.toBeNull();
      measured.push(`${path}: at ${landed.pathname}${landed.search}, lowest ${c.what} at ${c.lowest === null ? "none" : Math.round(c.lowest)}, nav at ${Math.round(c.navTop ?? 0)}, scrollable ${c.scrollable}`);
      if (landed.pathname !== asked.pathname) unproven.push(`${path}: landed on ${landed.pathname}`);
      if (c.lowest === null) unproven.push(`${path}: no control to measure`);
      if (mustScroll && !c.scrollable) unproven.push(`${path}: not taller than the screen, so it does not test the bar`);
      if (c.lowest !== null && c.navTop !== null && c.lowest > c.navTop) covered.push(`${path}: ${c.what} ends at ${Math.round(c.lowest)}, under the bar at ${Math.round(c.navTop)}`);
    }
    test.info().annotations.push({ type: "clearance", description: measured.join("\n") });
    console.log(measured.join("\n"));
    expect(unproven, "pages that measured nothing (wrong page, no control, or too short to test the bar)").toEqual([]);
    expect(covered, "pages whose last control sits under the bottom navigation").toEqual([]);
  });
});
