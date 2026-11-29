import { test, expect, type Page, type Route } from "@playwright/test";
import { TEST_BUSINESS_ID, e2eBaseURL, mockBaseLayout, mockCatchAll, seedWorkspace } from "./helpers/workspace";

/**
 * P307 (FU-SHEET-DIALOG-A11Y): real Chromium focus-trap & dialog-a11y proof.
 *
 * Opens the real commerce SideSheet (`ExpenseFormSideSheet` on `/app/expenses`)
 * at both desktop (1440x900) and phone (375x812) viewports, presses real
 * Chromium `Tab` and `Shift+Tab` across the entire sheet (including its portaled
 * `display: contents` body and footer slots), and asserts:
 *   1. Focus moves into `[role="dialog"]` on open.
 *   2. Every `Tab` and `Shift+Tab` stays strictly inside `[role="dialog"]`,
 *      visits multiple distinct controls, and wraps cleanly from last -> first
 *      and first -> last without ever escaping to the app shell behind it.
 *   3. `Escape` closes the sheet and returns focus to the opener button.
 *
 * Mocked API (`api.test.local`); skipped under `E2E_LIVE=1`.
 */

test.skip(process.env.E2E_LIVE === "1", "mocked sweep: runs without a live API");

const ALL = [
  "crm",
  "revenue",
  "bookings",
  "projects",
  "content",
  "expenses",
  "automations",
  "storefront",
  "settings",
  "ai",
  "team",
  "analytics",
  "operations",
  "connect",
];

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const JWT_SHAPED = `${b64url({ alg: "none", typ: "JWT" })}.${b64url({
  sub: "user_e2e",
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.e2e`;

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const NOW = new Date().toISOString();

async function signInExpenses(page: Page): Promise<void> {
  await seedWorkspace(page.context());
  await page.context().addCookies([{ name: "kf_token", value: JWT_SHAPED, url: e2eBaseURL(), sameSite: "Lax" }]);
  await page.context().addInitScript((token) => window.localStorage.setItem("kf_token", token), JWT_SHAPED);
  await mockCatchAll(page);
  await mockBaseLayout(page, { business: { sells: "services", advancedCrm: false } });
  await page.route(/\/identity\/businesses(\?.*)?$/, (route: Route) =>
    json(route, 200, [{ id: TEST_BUSINESS_ID, name: "E2E Test Business", currency: "TTD" }]),
  );
  await page.route(`**/identity/businesses/${TEST_BUSINESS_ID}/my-access**`, (route: Route) =>
    json(route, 200, { modules: Object.fromEntries(ALL.map((m) => [m, "write"])) }),
  );
  await page.route(`**/onboarding-concierge/businesses/${TEST_BUSINESS_ID}/onboarding-state**`, (route: Route) =>
    json(route, 200, { onboardingComplete: true, onboardingCompletedAt: NOW, threePillarMet: true, step: "complete" }),
  );
  await page.route(new RegExp(`/crm/businesses/${TEST_BUSINESS_ID}/contacts`), (route: Route) =>
    json(route, 200, { contacts: [], total: 0, nextCursor: null, hasMore: false }),
  );
  await page.route(new RegExp(`/projects/businesses/${TEST_BUSINESS_ID}`), (route: Route) => json(route, 200, []));
  await page.route(new RegExp(`/bookings/businesses/${TEST_BUSINESS_ID}/services`), (route: Route) =>
    json(route, 200, []),
  );
  await page.route(new RegExp(`/expenses/businesses/${TEST_BUSINESS_ID}/`), (route: Route) => {
    const url = route.request().url();
    if (url.includes("/summary")) {
      return json(route, 200, {
        period: "30d",
        startDate: NOW,
        endDate: NOW,
        total: 0,
        count: 0,
        averageExpense: 0,
        largestExpense: null,
        comparison: { prevTotal: 0, prevCount: 0, changePercent: 0, direction: "flat" },
        byCategory: [],
        byPaymentMethod: [],
        monthlyTrend: [],
        dailyTrend: [],
        tags: [],
      });
    }
    if (url.includes("categories")) {
      return json(route, 200, [{ id: "cat_1", name: "Operations", color: "#F97316", icon: "Briefcase" }]);
    }
    if (url.includes("budgets")) return json(route, 200, []);
    if (url.includes("recurring")) return json(route, 200, []);
    return json(route, 200, { data: [], total: 0, page: 1, limit: 20 });
  });
}

const VIEWPORTS = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "phone", width: 375, height: 812, mobile: true },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`P307 SideSheet focus trap in real Chromium (${vp.name} ${vp.width}x${vp.height})`, () => {
    test.use(
      vp.mobile
        ? { viewport: { width: vp.width, height: vp.height }, isMobile: true, hasTouch: true }
        : { viewport: { width: vp.width, height: vp.height } },
    );

    test("Tab and Shift+Tab wrap strictly inside SideSheet and Escape returns focus to opener", async ({ page }) => {
      await signInExpenses(page);
      await page.goto("/app/expenses");

      const opener = page.getByRole("button", { name: /^add expense$/i }).filter({ visible: true }).first();
      await expect(opener).toBeVisible({ timeout: 20_000 });
      await opener.focus();
      await opener.click();

      const dialog = page.getByRole("dialog", { name: "New Expense" });
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await expect(dialog).toHaveAttribute("aria-modal", "true");

      // Wait for open-frame focus move into the dialog
      await expect
        .poll(async () =>
          dialog.evaluate((el) => Boolean(document.activeElement && el.contains(document.activeElement))),
        )
        .toBe(true);

      // Forward Tab 25 times: focus must never leave the dialog and must wrap around
      const visitedForward: string[] = [];
      for (let i = 0; i < 25; i += 1) {
        await page.keyboard.press("Tab");
        const state = await dialog.evaluate((el) => {
          const a = document.activeElement as HTMLElement | null;
          return {
            inside: Boolean(a && el.contains(a)),
            id: a
              ? `${a.tagName}:${a.getAttribute("aria-label") || a.getAttribute("placeholder") || a.textContent?.trim().slice(0, 30) || ""}`
              : "NONE",
          };
        });
        expect(state.inside, `Tab step ${i + 1} escaped dialog (active=${state.id})`).toBe(true);
        visitedForward.push(state.id);
      }

      const uniqueForward = new Set(visitedForward);
      expect(uniqueForward.size, "Tab should cycle across multiple controls inside the sheet").toBeGreaterThanOrEqual(3);
      // Since 25 > number of controls in New Expense, we must have wrapped back to an already-visited control
      expect(visitedForward.length).toBeGreaterThan(uniqueForward.size);

      // Backward Shift+Tab 25 times: focus must never leave the dialog
      for (let i = 0; i < 25; i += 1) {
        await page.keyboard.press("Shift+Tab");
        const inside = await dialog.evaluate((el) => Boolean(document.activeElement && el.contains(document.activeElement)));
        expect(inside, `Shift+Tab step ${i + 1} escaped dialog`).toBe(true);
      }

      // Escape closes the sheet and returns focus to the opener button
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden({ timeout: 10_000 });
      await expect(opener).toBeFocused({ timeout: 5_000 });
    });
  });
}
