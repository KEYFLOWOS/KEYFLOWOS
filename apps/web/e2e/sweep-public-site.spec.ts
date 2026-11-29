import { test, expect } from "@playwright/test";

/**
 * SWP-PUBLIC-SITE-MINOR (board P371; sweep BUG-126, BUG-076; journey A), the browser half. The jsdom half is
 * src/app/auth/signup/__tests__/signup-plan-carry.test.tsx.
 *
 *   SPS-01  RED-BEFORE  BUG-126: the homepage's "View Demo" goes to the pricing page (D-187 `viewdemo`), never to
 *                       /app, which sends a visitor with no session to /auth/login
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
    const demo = page.getByRole("link", { name: /view demo/i });
    await expect(demo).toBeVisible();
    await demo.click();
    await page.waitForURL((url) => url.pathname !== "/", { timeout: 60_000 });
    expect(new URL(page.url()).pathname, "View Demo never lands on the sign-in page").not.toBe("/auth/login");
    expect(new URL(page.url()).pathname).toBe("/pricing");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});
