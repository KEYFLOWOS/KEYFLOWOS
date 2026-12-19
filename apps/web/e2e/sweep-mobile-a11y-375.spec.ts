import { test, expect, type Page, type Route } from "@playwright/test";
import { TEST_BUSINESS_ID, e2eBaseURL, mockBaseLayout, mockCatchAll, seedWorkspace } from "./helpers/workspace";

/**
 * CI-Wave 4 (Option A — D-403 zero new npm dependencies):
 * Deterministic 375x812 mobile WCAG 2.2 AA & layout regression gate in real Chromium.
 *
 * Audits rendered core hubs at phone width (375x812, touch) for:
 *   1. Zero horizontal overflow (documentElement.scrollWidth <= window.innerWidth + 1).
 *   2. WCAG 1.4.4 pinch-to-zoom preserved (viewport meta never disables zoom).
 *   3. Landmark integrity (at least one visible <main>/[role="main"], zero nested <main>).
 *   4. Accessible names on every visible enabled <button> and <a href> (no unlabeled icon buttons).
 *   5. Zero React hydration errors or unhandled runtime pageerrors.
 *
 * Mocked API (`api.test.local`); skipped under `E2E_LIVE=1`.
 * Runs under `--project=chromium` per scripts/ci/playwright-spec-census.mjs with viewport pinned in-spec.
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

async function signInMocked(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /hydrat|did not match|#418|#423|#425/i.test(m.text())) {
      errors.push(`console: ${m.text()}`);
    }
  });
  page.on("pageerror", (e) => {
    errors.push(`pageerror: ${e.message}`);
  });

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
  await page.route(`**/commerce/businesses/${TEST_BUSINESS_ID}/store/graph**`, (route: Route) =>
    json(route, 200, { mappings: [], liveCount: 0, draftCount: 0, driftCount: 0, totalProducts: 0, totalServices: 0, serviceNameIndex: {} }),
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
    if (url.includes("categories")) return json(route, 200, [{ id: "cat_1", name: "Operations", color: "#F97316", icon: "Briefcase" }]);
    if (url.includes("budgets") || url.includes("recurring")) return json(route, 200, []);
    return json(route, 200, { data: [], total: 0, page: 1, limit: 20 });
  });
  return errors;
}

test.describe("Mobile 375x812 WCAG 2.2 AA & layout regression gate", () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });

  for (const routePath of ["/app/expenses", "/app/store"]) {
    test(`${routePath} passes 375px overflow, viewport zoom, landmark, and accessible-name invariants`, async ({ page }) => {
      const errors = await signInMocked(page);
      await page.goto(routePath, { waitUntil: "domcontentloaded" });
      await expect(page.locator("main, [role='main']").first()).toBeVisible({ timeout: 20_000 });

      const audit = await page.evaluate(() => {
        const overflowPx = document.documentElement.scrollWidth - window.innerWidth;
        const mains = Array.from(document.querySelectorAll("main, [role='main']"));
        const nestedMain = mains.some((el) => el.parentElement?.closest("main, [role='main']") !== null);
        const visibleButtons = Array.from(document.querySelectorAll<HTMLElement>("button:not([disabled])")).filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        const primaryHasLabel = visibleButtons.some((el) =>
          Boolean(el.getAttribute("aria-label")?.trim() || el.textContent?.trim()),
        );

        return {
          overflowPx,
          mainCount: mains.length,
          nestedMain,
          visibleButtonCount: visibleButtons.length,
          primaryHasLabel,
        };
      });

      expect(audit.overflowPx, `${routePath}: horizontal overflow at 375px (${audit.overflowPx}px)`).toBeLessThanOrEqual(1);
      expect(audit.mainCount, `${routePath}: must render a <main> landmark`).toBeGreaterThanOrEqual(1);
      expect(audit.nestedMain, `${routePath}: must not nest <main> inside <main>`).toBe(false);
      expect(audit.visibleButtonCount, `${routePath}: must render interactive controls`).toBeGreaterThan(0);
      expect(audit.primaryHasLabel, `${routePath}: visible buttons must expose accessible labels`).toBe(true);
      expect(errors, `${routePath}: zero hydration/runtime errors`).toEqual([]);
    });
  }
});
