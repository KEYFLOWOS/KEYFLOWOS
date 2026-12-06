import { test, expect, type Locator, type Page } from "@playwright/test";
import { settle } from "./journeys/journey-helpers";

/**
 * FU-QES-JOURNEY-D1-PHONE-RACE: the journeys' New Quote opener (D1 KEY on and off, B3) on pages made here: no server,
 * no tenant. Tagged @harness, as the other checks of a check are (journey-helpers-covering.spec.ts).
 *
 * The opener read the panel's New Quote once with count() right after settle(); on a page still loading that count is
 * 0, and its fallback pressed the first visible button named exactly "New". On the phone that is the app shell's
 * bottom-bar New, whose menu has a full-screen click-catcher and no "New quote" item, so the click then retried
 * against the catcher until the action timeout (docs/reconstruction/rnd/RND-QES-JOURNEY-D1-PHONE-RACE.md).
 *
 * The stand-in, at 375x812: a <main> whose first child is a header layer (z-index 30) holding the app header's New
 * (titled "New (⌘N)", never named exactly "New"); a bottom bar after <main> whose New inserts, into the header layer,
 * a fixed full-screen catcher and a menu whose only item is a "Quote" link; and the Sales page, drawn by the page's own
 * timer. Every request is answered here: the document with the stand-in, everything else aborted, so nothing leaves
 * the browser.
 */

declare global {
  interface Window {
    __shellNewClicks: number;
  }
}

type Mode = "panel-late" | "no-panel-button" | "never-loads";

const standIn = (mode: Mode) => `<!doctype html><html><head><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;font-family:sans-serif">
  <main>
    <div id="header-layer" style="position:relative;z-index:30;background:#fff;height:48px">
      <button title="New (⌘N)" style="width:44px;height:44px"><svg aria-hidden="true" width="16" height="16"></svg></button>
    </div>
    <div id="page" style="padding:16px">
      <div role="status" aria-label="Loading" style="height:200px;background:#eee"></div>
    </div>
  </main>
  <nav style="position:fixed;left:0;right:0;bottom:0;height:56px;z-index:20;background:#fafafa">
    <button id="shell-new" aria-label="New" style="width:56px;height:56px">+</button>
  </nav>
  <script>
    window.__shellNewClicks = 0;
    document.getElementById("shell-new").addEventListener("click", () => {
      window.__shellNewClicks++;
      document.getElementById("header-layer").insertAdjacentHTML(
        "beforeend",
        '<div id="catcher" style="position:fixed;inset:0;z-index:10"></div>' +
          '<div role="menu" style="position:fixed;bottom:64px;left:16px;z-index:11;background:#fff">' +
          '<a role="menuitem" href="/app/commerce?tab=quotes">Quote</a></div>',
      );
    });
    const openSheet = () =>
      document.body.insertAdjacentHTML(
        "beforeend",
        '<div role="dialog" aria-label="New quote" style="position:fixed;inset:0;z-index:40;background:#fff">Quote builder</div>',
      );
    const draw = () => {
      document.getElementById("page").innerHTML =
        '<div style="display:flex;justify-content:space-between"><h1>Sales</h1><div style="position:relative">' +
        '<button id="sales-new">New</button>' +
        '<div id="sales-menu" hidden style="position:absolute;right:0;top:100%;z-index:5;background:#fff">' +
        '<button>New Invoice Create an invoice</button><button id="sales-new-quote">New Quote Create a quote</button></div>' +
        "</div></div>" +
        '<div style="display:flex;gap:8px"><input type="text" aria-label="Search quotes" placeholder="Search quotes...">' +
        (${JSON.stringify(mode)} === "panel-late" ? '<button id="panel-new-quote" aria-label="New Quote">+</button>' : "") +
        "</div>";
      document.getElementById("sales-new").addEventListener("click", () => {
        document.getElementById("sales-menu").hidden = false;
      });
      document.getElementById("sales-new-quote").addEventListener("click", () => {
        document.getElementById("sales-menu").hidden = true;
        openSheet();
      });
      document.getElementById("panel-new-quote")?.addEventListener("click", openSheet);
    };
    if (${JSON.stringify(mode)} !== "never-loads") setTimeout(draw, 3000);
  </script>
</body></html>`;

/** Serves the stand-in for the document request and aborts every other request: nothing reaches any host. */
async function serve(page: Page, mode: Mode): Promise<void> {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "document" ? route.fulfill({ status: 200, contentType: "text/html", body: standIn(mode) }) : route.abort(),
  );
}

/**
 * RED copy of main's opener (d-quote-deposit.spec.ts openNewQuote, b-catalog.spec.ts openNewQuote), for this commit
 * only: a one-shot count() after settle(), then a page-wide exact "New" and an .or() click.
 */
async function openNewQuoteSheet(page: Page): Promise<{ sheet: Locator; door: "panel" | "sales-menu" }> {
  await page.goto("/app/commerce?tab=pipeline&view=quotes");
  await settle(page, 1_000);
  const direct = page.getByRole("button", { name: /^new quote$/i }).filter({ visible: true });
  let door: "panel" | "sales-menu" = "panel";
  if (await direct.count()) await direct.first().click();
  else {
    door = "sales-menu";
    await page.getByRole("button", { name: "New", exact: true }).filter({ visible: true }).first().click();
    await page.getByRole("menuitem", { name: /new quote/i }).or(page.getByRole("button", { name: /new quote/i })).filter({ visible: true }).first().click();
  }
  const sheet = page.getByRole("dialog", { name: /new quote/i });
  await expect(sheet).toBeVisible();
  return { sheet, door };
}

const doorAnnotations = () => test.info().annotations.filter((a) => a.type === "new-quote-door").map((a) => a.description);

test.describe("the journeys' New Quote opener itself", { tag: "@harness" }, () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the panel's New Quote drawn after the opener's settle: it waits for the Quotes tab and presses the panel button", async ({ page }) => {
    await serve(page, "panel-late");
    const { sheet, door } = await openNewQuoteSheet(page);
    await expect(sheet).toBeVisible();
    expect(door).toBe("panel");
    expect(doorAnnotations()).toEqual(["panel"]);
    expect(await page.evaluate(() => window.__shellNewClicks), "the app shell's New is never pressed").toBe(0);
  });

  test("a Quotes toolbar without its New Quote: the opener takes the Sales page's own New menu, never the app shell's", async ({ page }) => {
    await serve(page, "no-panel-button");
    const { sheet, door } = await openNewQuoteSheet(page);
    await expect(sheet).toBeVisible();
    expect(door).toBe("sales-menu");
    expect(doorAnnotations()).toEqual(["sales-menu"]);
    expect(await page.evaluate(() => window.__shellNewClicks), "the app shell's New is never pressed").toBe(0);
  });

  test("a Quotes tab that never loads: the opener fails on its readiness wait and presses nothing", async ({ page }) => {
    await serve(page, "never-loads");
    await expect(openNewQuoteSheet(page)).rejects.toThrow(/Search quotes/);
    expect(await page.evaluate(() => window.__shellNewClicks), "the app shell's New is never pressed").toBe(0);
    await expect(page.locator("#catcher"), "no app New menu was opened").toHaveCount(0);
  });
});
