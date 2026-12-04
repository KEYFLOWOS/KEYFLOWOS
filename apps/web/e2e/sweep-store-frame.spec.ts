import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test, expect, type Page, type Request, type Route } from "@playwright/test";
import { e2eBaseURL, mockCatchAll } from "./helpers/workspace";
import { framingRefused } from "./journeys/journey-text";

/**
 * SWP-STORE-FRAME (BUG-056, owner ruling D-186 "framing"), the browser half. The config half is
 * src/__tests__/next-config-frame-headers.test.ts (SSF-01..05); the widget's payment hand-off is
 * src/app/widgets/cart/[slug]/__tests__/cart-widget-top-level-pay.test.tsx (SSF-W1..W3).
 *
 * D-186: other websites may embed the booking and store widgets; the full booking page shows only inside the app.
 * Before this packet the production server sent X-Frame-Options: DENY on every route, so Chromium refused every frame
 * below, the in-app preview of /book/<slug> included.
 *
 *   SSB-01 another website frames /widgets/cart/<slug>: it renders (the store's product shows inside the frame).
 *   SSB-02 another website frames /widgets/booking/<slug>: it renders ("Book an Appointment").
 *   SSB-03 another website frames /book/<slug>: Chromium refuses it, and the answer forbids it (frame-ancestors).
 *   SSB-04 another website frames /app/store and /auth/login: refused (X-Frame-Options DENY).
 *   SSB-05 the app frames /book/<slug> (as Your page's preview does): it renders.
 *   SSB-06 the app frames /auth/login (any other route): refused, even for the app itself.
 *
 * "Another website" is a real loopback server of the test's own on another origin (localhost when the app is
 * 127.0.0.1, or the reverse), as in journey G9: a page Playwright fulfils has no address, and Chromium's local-network
 * checks would block its frames whatever the app's headers say. Mocked API (api.test.local); skipped under E2E_LIVE.
 *   NEXT_PUBLIC_API_BASE_URL=http://api.test.local pnpm run build, then
 *   E2E_WEB_COMMAND=standalone E2E_PORT=5300 pnpm exec playwright test e2e/sweep-store-frame.spec.ts --project=chromium
 * Production build only: the dev server sends the same headers, but the RED this guards was a production-only rule.
 */

test.skip(process.env.E2E_LIVE === "1", "mocked sweep: runs without a live API");

const SLUG = "ssf-shop";
const PRODUCT = { id: "prod_ssf_guava", name: "Guava cheese SSF", price: 22 };

async function mockStorefront(page: Page): Promise<void> {
  await mockCatchAll(page);
  await page.route(`**/site/storefront/public/${SLUG}**`, (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ products: [PRODUCT], storeCheckout: true, services: [], staff: [] }),
    }),
  );
}

type Framed = { verdict: "rendered" | "refused" | string; text: string; headers: Record<string, string> | null };

/**
 * Loads `framerUrl` (a page whose first iframe points at `target`) and reports what the frame came to: "refused" when
 * Chromium refused it (the document's load blocked by its response, or Chrome's error page), "rendered" once the
 * frame shows `shows`, else "still loading" or the failure named. Never judged by text that has not loaded yet.
 */
async function framed(page: Page, framerUrl: string, target: string, shows: RegExp): Promise<Framed> {
  let failure = "";
  const onFailed = (r: Request) => {
    // Any document load in the child frame, so a redirect (a signed-out /app route answers 307 to sign-in) counts.
    if (r.resourceType() === "document" && r.frame() !== page.mainFrame()) failure = r.failure()?.errorText ?? "failed";
  };
  page.on("requestfailed", onFailed);
  const answer = page
    .waitForResponse((r) => r.url() === target && r.request().resourceType() === "document", { timeout: 30_000 })
    .catch(() => null);
  await page.goto(framerUrl);
  const res = await answer;
  let verdict = "still loading";
  let text = "";
  for (const until = Date.now() + 20_000; Date.now() < until; ) {
    if (failure) {
      verdict = /ERR_BLOCKED_BY_RESPONSE/.test(failure) ? "refused" : `failed (${failure})`;
      break;
    }
    const frame = page.frames().find((f) => f !== page.mainFrame());
    if (frame?.url().startsWith("chrome-error:")) {
      verdict = "refused";
      break;
    }
    if (frame && frame.url() === target) {
      text = (await frame.locator("body").innerText({ timeout: 2_000 }).catch(() => "")).replace(/\s+/g, " ");
      if (shows.test(text)) {
        verdict = "rendered";
        break;
      }
    }
    await page.waitForTimeout(250);
  }
  page.off("requestfailed", onFailed);
  return { verdict, text, headers: res ? res.headers() : null };
}

const web = new URL(e2eBaseURL());
let server: Server;
let otherSite = "";

test.beforeAll(async () => {
  const attr = (v: string) => v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  server = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://another.site").searchParams.get("path") ?? "/";
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><body><h1>Another site</h1><iframe src="${attr(`${web.origin}${path}`)}" width="420" height="700"></iframe></body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  otherSite = `http://${web.hostname === "localhost" ? "127.0.0.1" : "localhost"}:${(server.address() as AddressInfo).port}`;
});
test.afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

const fromOtherSite = (page: Page, path: string, shows: RegExp) =>
  framed(page, `${otherSite}/embed?path=${encodeURIComponent(path)}`, `${web.origin}${path}`, shows);

/** The app itself frames `path`: an app page (the sign-in page, which needs no session) gets an iframe of it. */
async function fromTheApp(page: Page, path: string, shows: RegExp): Promise<Framed> {
  const framer = `${web.origin}/auth/login?ssf-framer=1`;
  await page.route(framer, (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      body: `<!doctype html><html><body><h1>The app</h1><iframe src="${path}" width="420" height="700"></iframe></body></html>`,
    }),
  );
  return framed(page, framer, `${web.origin}${path}`, shows);
}

test.describe("SWP-STORE-FRAME: who may frame which page (D-186)", () => {
  test.beforeEach(async ({ page }) => {
    await mockStorefront(page);
  });

  test("SSB-01 another website frames the cart widget: it renders", async ({ page }) => {
    const path = `/widgets/cart/${SLUG}`;
    const r = await fromOtherSite(page, path, new RegExp(PRODUCT.name));
    expect(r.headers, `${path} answers`).not.toBeNull();
    expect(r.headers?.["x-frame-options"], `${path} sends no X-Frame-Options`).toBeUndefined();
    expect(framingRefused(r.headers ?? {}, otherSite, web.origin), `${path}: CSP ${r.headers?.["content-security-policy"]}`).toBe(false);
    expect(r.verdict, `the cart widget inside another site shows '${r.text.slice(0, 120)}'`).toBe("rendered");
  });

  test("SSB-02 another website frames the booking widget: it renders", async ({ page }) => {
    const path = `/widgets/booking/${SLUG}`;
    const r = await fromOtherSite(page, path, /book an appointment/i);
    expect(r.headers?.["x-frame-options"], `${path} sends no X-Frame-Options`).toBeUndefined();
    expect(r.verdict, `the booking widget inside another site shows '${r.text.slice(0, 120)}'`).toBe("rendered");
  });

  test("SSB-03 another website frames the full booking page: refused", async ({ page }) => {
    const path = `/book/${SLUG}`;
    const r = await fromOtherSite(page, path, /./);
    expect(r.headers, `${path} answers`).not.toBeNull();
    expect(r.headers?.["content-security-policy"], path).toContain("frame-ancestors 'self'");
    expect(framingRefused(r.headers ?? {}, otherSite, web.origin), `${path}'s answer forbids another site`).toBe(true);
    expect(r.verdict, `Chromium refuses ${path} inside another site`).toBe("refused");
  });

  for (const path of ["/app/store", "/auth/login"]) {
    test(`SSB-04 another website frames ${path}: refused`, async ({ page }) => {
      const r = await fromOtherSite(page, path, /./);
      expect(r.verdict, `Chromium refuses ${path} inside another site (X-Frame-Options ${r.headers?.["x-frame-options"]})`).toBe("refused");
    });
  }

  test("SSB-05 the app frames the full booking page (Your page's preview): it renders", async ({ page }) => {
    const path = `/book/${SLUG}`;
    const r = await fromTheApp(page, path, /\S/);
    expect(r.headers?.["x-frame-options"], path).toBe("SAMEORIGIN");
    expect(r.verdict, `${path} inside the app shows '${r.text.slice(0, 120)}'`).toBe("rendered");
  });

  test("SSB-06 the app frames any other route: refused", async ({ page }) => {
    const path = "/auth/signup";
    const r = await fromTheApp(page, path, /./);
    expect(r.headers?.["x-frame-options"], path).toBe("DENY");
    expect(r.verdict, `Chromium refuses ${path} even inside the app`).toBe("refused");
  });
});
