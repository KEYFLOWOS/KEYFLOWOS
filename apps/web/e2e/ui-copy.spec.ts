/**
 * SWP-UI-COPY (BUG-124, journeys F and J10), mocked browser proof at 375, 768, 1024 and 1440 px.
 *
 *   UIC-B1  Schedule's Staff screen (Bookings > Setup > Staff) is reached by its tab names at every width, says
 *           booking staff are not app logins, and links to Settings > Team.
 *   UIC-B2  Settings > KEY counts one app login as "1 team member" and one booking staff member as "1 booking staff",
 *           and has no internal tier names.
 *   UIC-B4  every Settings tab has a name at every width (the text is hidden below sm), Settings > KEY's as "KEY AI".
 *   UIC-B3  Calendar's New event sheet says which time zone its times are in, and an end before the start is
 *           refused in plain words with nothing sent.
 *
 * No API: every request to the mocked API host or the same-origin /__api proxy is answered here (page.route).
 * Run: build with NEXT_PUBLIC_API_BASE_URL=http://api.test.local, then
 *   E2E_WEB_COMMAND=standalone E2E_PORT=<free port> pnpm exec playwright test e2e/ui-copy.spec.ts --project=chromium
 */
import { test, expect, type Page, type Route } from "@playwright/test";
import { mockBaseLayout, mockCatchAll, seedWorkspace, TEST_BUSINESS_ID } from "./helpers/workspace";

const WIDTHS = [375, 768, 1024, 1440] as const;

interface Recorded {
  calendarPosts: unknown[];
}

async function mockApi(page: Page): Promise<Recorded> {
  const recorded: Recorded = { calendarPosts: [] };
  await page.route(
    (url) => url.hostname === "api.test.local" || url.pathname.startsWith("/__api/"),
    async (route: Route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      const json = (status: number, body: unknown) =>
        route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      if (path.endsWith("/identity/me")) {
        return json(200, {
          id: "user_e2e", email: "e2e@example.com", name: "E2E Tester", firstName: "E2E", lastName: "Tester",
          role: "OWNER", keyDisabled: false,
        });
      }
      if (path.endsWith(`/bookings/businesses/${TEST_BUSINESS_ID}/staff`)) {
        return json(200, [{ id: "st_1", name: "Shanice Booking", email: null }]);
      }
      if (path.includes(`/ai/settings/workload-config`)) {
        return json(200, { capacityHours: 8, skills: [], authorityGrants: [] });
      }
      if (path.includes("/ai/settings/team-capacity")) {
        return json(200, [{
          id: "m1", name: "Ana Login", type: "membership", dailyCapacityHours: 8, maxHoursPerWeek: null,
          hourlyRate: null, skills: [], utilizationPercent: 0, assignedHours: 0,
        }, {
          id: "s1", name: "Ben Booking", type: "staff", dailyCapacityHours: null, maxHoursPerWeek: 40,
          hourlyRate: null, skills: [], utilizationPercent: 0, assignedHours: 0,
        }, {
          id: "m2", name: "Invitee Pending", type: "membership", dailyCapacityHours: 8, maxHoursPerWeek: null,
          hourlyRate: null, skills: [], utilizationPercent: 0, assignedHours: 0,
        }]);
      }
      // Settings > Team's list: R2 reads it for invitePending.
      if (path.endsWith(`/identity/businesses/${TEST_BUSINESS_ID}/team`)) {
        return json(200, [{ id: "m1", invitePending: false }, { id: "m2", invitePending: true }]);
      }
      if (path.endsWith("/identity/businesses")) {
        return json(200, [{ id: TEST_BUSINESS_ID, name: "E2E Test Business", role: "OWNER", currency: "TTD", timezone: "America/Port_of_Spain" }]);
      }
      if (path.endsWith(`/temporal/businesses/${TEST_BUSINESS_ID}/overview`)) {
        return json(200, {
          today: { bookings: 0, tasksDue: 0, tasksOverdue: 0, events: 0 },
          upcoming: { pendingBookings: 0, confirmedBookings: 0, activeProjects: 0, blockedTasks: 0 },
          capacity: { staffCount: 0, utilizationPct: 0 },
        });
      }
      const cal = `/calendar/businesses/${TEST_BUSINESS_ID}`;
      if (path.endsWith(`${cal}/events`) && req.method() === "GET") {
        return json(200, { events: [], total: 0, truncated: false, cap: 500, limit: 500, nextCursor: null });
      }
      if (path.endsWith(`${cal}/conflicts`)) return json(200, { conflicts: [], scanned: 0 });
      if (path.endsWith(`${cal}/insights`)) {
        return json(200, { from: "", to: "", totalEvents: 0, totalRevenue: 0, byModule: [], byType: [], hints: [] });
      }
      if (path.endsWith(`${cal}/daily-plan`)) {
        return json(200, { date: "2026-12-03", greeting: "", summary: "", topPriorities: [], focusBlocks: [], warnings: [] });
      }
      if (path.endsWith(`${cal}/weekly-capacity`)) {
        return json(200, { weekStart: "2026-11-30", totalScheduledHours: 0, byDay: [], overloadedDays: [], underutilizedDays: [], recommendations: [] });
      }
      if (path.includes(`/calendar/businesses/${TEST_BUSINESS_ID}/events`) && req.method() === "POST") {
        recorded.calendarPosts.push(req.postDataJSON());
        return json(201, { id: "ev_1" });
      }
      // Everything else: the layout mocks and the catch-all registered before this route.
      return route.fallback();
    },
  );
  return recorded;
}

for (const width of WIDTHS) {
  test.describe(`SWP-UI-COPY at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });

    let recorded: Recorded;
    test.beforeEach(async ({ page, context }) => {
      await seedWorkspace(context);
      await mockCatchAll(page);
      await mockBaseLayout(page);
      recorded = await mockApi(page);
    });

    test(`UIC-B1 the Staff screen says booking staff are not app logins and links to Settings > Team (${width})`, async ({ page }) => {
      await page.goto("/app/bookings");
      const main = page.locator("main").first();
      await main.getByRole("button", { name: /^setup$/i }).or(main.getByRole("tab", { name: /^setup$/i })).first().click();
      await main.getByRole("button", { name: /^staff\b/i }).first().click();
      await expect(main.getByText("Shanice Booking").first()).toBeVisible({ timeout: 15_000 });
      const text = (await main.innerText()).replace(/\s+/g, " ");
      expect(text).toMatch(/(not|n't|never)\s.{0,30}(app )?(log ?ins?|sign ?ins?|logins|accounts|users)|(do not|don't|cannot|can't) (sign|log) in/i);
      const link = main.getByRole("link", { name: /settings\s*>\s*team/i }).first();
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute("href", "/app/settings/team");
    });

    test(`UIC-B2 Settings > KEY counts one login as "1 team member" and booking staff apart (${width})`, async ({ page }) => {
      await page.goto("/app/settings/ai");
      const main = page.locator("main").first();
      await expect(main.getByText("Ana Login").first()).toBeVisible({ timeout: 15_000 });
      const text = (await main.innerText()).replace(/\s+/g, " ");
      expect(text).toMatch(/(?<!\d)1 team member(?![a-z])/i);
      // R1 (review A, D-303): booking staff are counted apart from team members.
      expect(text).toMatch(/(?<!\d)1 booking staff(?![a-z])/i);
      expect(text).not.toMatch(/(?<!\d)2 team members/i);
      // R2 (review B): the pending invite is neither counted nor called an app login.
      await expect(main.getByText("Invitee Pending").first()).toBeVisible();
      expect(await main.locator("tr").filter({ hasText: "Invitee Pending" }).first().innerText()).toMatch(/invite pending/i);
      expect(text).not.toMatch(/\bL4\b|Manager-tier|tier-4/i);
      await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toContainText("KEY AI");
    });

    test(`UIC-B4 every Settings tab is named, the page's tab as "KEY AI" (${width})`, async ({ page }) => {
      await page.goto("/app/settings/ai");
      const tabs = page.getByRole("tab");
      await expect(tabs.first()).toBeVisible({ timeout: 15_000 });
      const names = await tabs.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? ""));
      expect(names.filter((n) => !n), "tabs with no name").toEqual([]);
      await expect(page.getByRole("tab", { name: "KEY AI" })).toHaveAttribute("href", "/app/settings/ai");
    });

    test(`UIC-B3 the New event sheet names its time zone and refuses an end before the start (${width})`, async ({ page }) => {
      await page.goto("/app/calendar");
      await page.getByRole("button", { name: /^create$/i }).first().click();
      const sheet = page.getByRole("dialog").filter({ hasText: /new event/i }).first();
      await expect(sheet).toBeVisible({ timeout: 15_000 });
      await expect(sheet.getByText(/America\/Port_of_Spain/)).toBeVisible();
      await sheet.getByPlaceholder(/what is this event/i).fill("Stock count");
      const times = sheet.locator('input[type="datetime-local"]');
      await times.nth(0).fill("2026-12-03T10:00");
      await times.nth(1).fill("2026-12-03T09:30");
      await sheet.getByRole("button", { name: /^create$/i }).click();
      await expect(page.getByText(/the end must be after the start/i).first()).toBeVisible({ timeout: 10_000 });
      expect(recorded.calendarPosts, "nothing is sent").toHaveLength(0);
    });
  });
}
