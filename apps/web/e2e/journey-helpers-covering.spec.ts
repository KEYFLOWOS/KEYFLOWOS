import { test, expect, type Page } from "@playwright/test";
import { coveredButtonFindings } from "./journeys/journey-helpers";

/**
 * V1-FU-E2E-COVER-HELPER-SCROLL: the journeys' "is this button covered" check
 * (journey-helpers coveringElement, used through coveredButtonFindings by F9's
 * Place Order and the other journey and sweep steps) on pages made here: no
 * server, no tenant. Tagged @harness, as the other checks of a check are.
 *
 * The app sets `html { scroll-behavior: smooth }` (globals.css), so a plain
 * scrollIntoView is an animated scroll. The helper used to scroll, sleep a
 * fixed 150 ms, read the box, and hit-test its points in a later round trip:
 * on a slow runner the box was read mid-scroll and the points landed below the
 * button, on its own column, reported as a cover (e2e-live run 47532744306,
 * F9 desktop). The slow runner is stood in for here by a scrollIntoView that,
 * unless asked for an instant scroll, animates over 600 ms.
 */

const SLOW_SMOOTH_SCROLL = `<script>
  (() => {
    const native = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (arg) {
      if (arg && typeof arg === "object" && arg.behavior === "instant") return native.call(this, arg);
      const from = window.scrollY;
      native.call(this, { ...(typeof arg === "object" ? arg : {}), behavior: "instant" });
      const to = window.scrollY;
      window.scrollTo({ top: from, behavior: "instant" });
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 600);
        window.scrollTo({ top: from + (to - from) * t, behavior: "instant" });
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
  })();
</script>`;

/** A checkout-like column: a long form, the button near the bottom, a 24px gap, a footer. */
const page = (body: string) => `<!doctype html><html style="scroll-behavior:smooth"><head>${SLOW_SMOOTH_SCROLL}</head>
  <body style="margin:0">${body}</body></html>`;

const column = (before: number, extra = "") => `
  <div class="relative max-w-2xl mx-auto px-4" style="max-width:672px;margin:0 auto;padding:32px 16px">
    <div style="height:${before}px">Information, Schedule, Payment</div>
    <div style="display:flex;gap:12px;margin-top:24px">
      <button style="flex:1;height:24px">Back</button>
      <button style="flex:1;height:24px">Place Order</button>
    </div>
    <div style="margin-top:24px;height:40px">Powered by KeyFlowOS</div>
    <div style="height:600px"></div>
  </div>${extra}`;

const findings = (p: Page) => coveredButtonFindings([{ what: "Place Order", locator: p.getByRole("button", { name: "Place Order" }) }]);

test.describe("the covered-button check itself", { tag: "@harness" }, () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("a button reached by a slow smooth scroll is not covered: nothing is reported", async ({ page: p }) => {
    await p.setContent(page(column(4_000)));
    expect(await p.evaluate(() => window.scrollY)).toBe(0);
    expect(await findings(p)).toEqual([]);
  });

  test("a fixed bar over a button already in view is reported", async ({ page: p }) => {
    await p.setContent(
      page(
        column(300, `<div aria-label="Sticky checkout bar" style="position:fixed;left:0;right:0;top:300px;height:200px;z-index:50;background:#eee"></div>`),
      ),
    );
    expect(await findings(p)).toEqual([expect.stringMatching(/^Place Order is covered by <div "Sticky checkout bar".*\(\d+, \d+\); .*; .*$/)]);
  });

  test("a fixed bar over the middle of the screen covers a button scrolled there, and is reported", async ({ page: p }) => {
    await p.setContent(
      page(
        column(4_000, `<div aria-label="Sticky checkout bar" style="position:fixed;left:0;right:0;top:350px;height:200px;z-index:50;background:#eee"></div>`),
      ),
    );
    const found = await findings(p);
    expect(found).toHaveLength(1);
    expect(found[0].match(/<div "Sticky checkout bar"/g)).toHaveLength(3);
  });

  test("a button already in view is not covered: nothing is reported", async ({ page: p }) => {
    await p.setContent(page(column(200)));
    expect(await findings(p)).toEqual([]);
  });
});
