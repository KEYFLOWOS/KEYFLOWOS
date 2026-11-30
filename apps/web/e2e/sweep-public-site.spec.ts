import { test, expect } from "@playwright/test";

/**
 * SWP-PUBLIC-SITE-MINOR (board P371; sweep BUG-126, BUG-076; journey A), the browser half. The jsdom half is
 * src/app/auth/signup/__tests__/signup-plan-carry.test.tsx.
 *
 *   SPS-01  RED-BEFORE  BUG-126: the homepage's "View Demo" goes to the pricing page (D-187 `viewdemo`), never to
 *                       /app, which sends a visitor with no session to /auth/login. The link and its label ("See
 *                       pricing", D-303: there is no demo) land with P238 (the homepage is its file); this case turns
 *                       green on a head with P238's change
 *   SPS-02  RED-BEFORE  BUG-076: on /pricing in USD, the Flow plan's "Start Free Trial" opens sign-up with the plan and
 *                       currency, which sign-up says back (and keeps nothing until an account is created: P371 R1)
 *
 * No API is needed: the public pages render without one, and every request off the web server is refused.
 *
 *   npx playwright test e2e/sweep-public-site.spec.ts --project=chromium
 */

test.describe("SWP-PUBLIC-SITE-MINOR: the public site's doors", () => {
  test("SPS-01 RED-BEFORE: View Demo goes to /pricing, not /auth/login", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await page.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    await page.goto("/");
    const demo = page.getByRole("link", { name: /^(view demo|see pricing)$/i });
    await expect(demo).toBeVisible();
    await demo.click();
    await page.waitForURL((url) => url.pathname !== "/", { timeout: 60_000 });
    expect(new URL(page.url()).pathname, "View Demo never lands on the sign-in page").not.toBe("/auth/login");
    expect(new URL(page.url()).pathname).toBe("/pricing");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("SPS-02 RED-BEFORE: /pricing's Flow Start Free Trial in USD carries into sign-up", async ({ page, baseURL }) => {
    const origin = new URL(baseURL!).origin;
    await page.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    await page.goto("/pricing");
    await page.getByRole("button", { name: /^usd \$$/i }).click();
    const flow = page.locator("a", { hasText: /start free trial/i }).and(page.locator('[href*="plan=FLOW"]'));
    await expect(flow).toHaveAttribute("href", "/auth/signup?plan=FLOW&currency=USD");
    await flow.click();
    await page.waitForURL((url) => url.pathname === "/auth/signup", { timeout: 60_000 });
    expect(new URL(page.url()).search).toBe("?plan=FLOW&currency=USD");
    await expect(page.getByText("Plan picked on the pricing page: Flow, in USD.")).toBeVisible();
    // Journey A's step A1 (journeys/a-start-business.spec.ts, live only) reads the page for these two words.
    await expect(page.getByText(/\bFlow\b/).first()).toBeVisible();
    await expect(page.getByText(/\bUSD\b/).first()).toBeVisible();
    // P371 R1: kept only once a sign-up succeeds (with its email), never on opening the page; the unit specs drive a
    // sign-up to completion (signup-plan-carry.test.tsx), which needs the API this spec does not have.
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.localStorage.getItem("kf_signup_choice"))).toBeNull();
  });
});

