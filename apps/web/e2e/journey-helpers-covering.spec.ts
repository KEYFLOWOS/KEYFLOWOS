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

  // Review repair 1 (security M1 / correctness MINOR 1): a cover that shows a moment after the scroll is still a cover.
  // The old helper slept 150 ms before it hit-tested; these hold the helper to sampling for at least that long.
  const LATE_BAR = `<div aria-label="Late bar" style="position:fixed;left:0;right:0;top:350px;height:200px;z-index:50;background:#eee"></div>`;

  test("a fixed bar a scroll listener shows 100 ms after the scroll is reported", async ({ page: p }) => {
    await p.setContent(
      page(
        column(4_000) +
          `<script>
            addEventListener("scroll", () => setTimeout(() => {
              if (!document.querySelector('[aria-label="Late bar"]')) document.body.insertAdjacentHTML("beforeend", ${JSON.stringify(LATE_BAR)});
            }, 100), { once: true });
          </script>`,
      ),
    );
    const found = await findings(p);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('<div "Late bar"');
  });

  test("a fixed bar an IntersectionObserver on the button shows is reported", async ({ page: p }) => {
    await p.setContent(
      page(
        column(4_000) +
          `<script>
            const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Place Order");
            new IntersectionObserver((entries, io) => {
              if (!entries.some((e) => e.isIntersecting)) return;
              io.disconnect();
              document.body.insertAdjacentHTML("beforeend", ${JSON.stringify(LATE_BAR)});
            }).observe(button);
          </script>`,
      ),
    );
    const found = await findings(p);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('<div "Late bar"');
  });

  // The stability wait itself (correctness NIT 1): after the instant scroll the button keeps moving for 4 animation
  // frames (40 px a frame, 160 px up in all), then rests. The points are taken where it comes to rest.
  // FU-E2E-COVER-SPEC-MARGIN: the movement is driven frame by frame from the page's own requestAnimationFrame, not by
  // a 300 ms CSS transform transition. A compositor transition's start stays pending until the compositor reports it,
  // and under load (8+ workers on 4 CPUs) that took two frames or more: the box read the same on three frames before
  // the button had moved, the helper's 150 ms window closed before the button's middle reached the bar (or caught it
  // mid-way, at extra points), and the case read [] or six bar points. Stepping the box on each frame makes the
  // button's movement a fixed number of frames, whatever the wall clock or the compositor does.
  const MOVES_ON_SCROLL = `<script>
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Place Order");
      addEventListener("scroll", () => {
        let step = 0;
        const move = () => {
          step += 1;
          button.style.transform = \`translateY(\${-40 * step}px)\`;
          if (step < 4) requestAnimationFrame(move);
        };
        requestAnimationFrame(move);
      }, { once: true });
    </script>`;

  // FU-E2E-COVER-SPEC-MARGIN (correctness NIT 1): the button the helper holds is removed, or hidden, on the fifth frame
  // after the scroll, inside the sampling window. Its box is then all zeros; the helper used to hit-test (0, 0) and
  // report "<html> at (0, 0)" as a cover. It must fail, saying why, and never read as not covered.
  const LOSES_BUTTON_ON_FRAME_5 = (how: "remove" | "hide") => `<script>
      const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Place Order");
      addEventListener("scroll", () => {
        let frames = 0;
        const tick = () => {
          frames += 1;
          if (frames < 5) return requestAnimationFrame(tick);
          ${how === "remove" ? "button.remove();" : "button.style.display = 'none';"}
        };
        requestAnimationFrame(tick);
      }, { once: true });
    </script>`;

  // Security review round 2, M2: a late layout shift (a lazy image, a font swap, a banner above) that moves the button
  // after its box has been still for a few frames, by less than half its height, under a fixed bar. The points are
  // re-read from the box on every sample, so the bar over the button's new middle is reported.
  test("a late layout shift that moves the button 15 px under a fixed bar 100 ms after the scroll is reported", async ({ page: p }) => {
    await p.setContent(
      page(`<div id="spacer" style="height:4000px"></div>
        <button style="display:block;width:300px;height:40px;margin:0 auto">Place Order</button>
        <div style="height:1200px"></div>
        <div aria-label="Bar" style="position:fixed;left:0;right:0;top:300px;height:140px;z-index:50;background:#eee"></div>
        <script>
          addEventListener("scroll", () => setTimeout(() => {
            document.getElementById("spacer").style.height = "3985px";
          }, 100), { once: true });
        </script>`),
    );
    const found = await findings(p);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('<div "Bar"');
  });

  test("a button that keeps moving after the scroll is measured where it comes to rest: not covered, nothing reported", async ({ page: p }) => {
    await p.setContent(page(column(4_000) + MOVES_ON_SCROLL));
    expect(await findings(p)).toEqual([]);
  });

  test("a button that keeps moving after the scroll and comes to rest under a fixed bar is reported", async ({ page: p }) => {
    // Centred, the button rests at y ~450; after the transition its middle is at ~290, inside this bar (220..360).
    const bar = `<div aria-label="Sticky checkout bar" style="position:fixed;left:0;right:0;top:220px;height:140px;z-index:50;background:#eee"></div>`;
    await p.setContent(page(column(4_000, bar) + MOVES_ON_SCROLL));
    const found = await findings(p);
    expect(found).toHaveLength(1);
    expect(found[0].match(/<div "Sticky checkout bar"/g)).toHaveLength(3);
  });

  for (const how of ["remove", "hide"] as const) {
    test(`a button that is ${how === "remove" ? "removed" : "hidden"} while it is being checked fails clearly, not as covered at (0, 0) or as not covered`, async ({ page: p }) => {
      await p.setContent(page(column(4_000) + LOSES_BUTTON_ON_FRAME_5(how)));
      await expect(findings(p)).rejects.toThrow(/the button to check was detached or lost its box while it was being checked/);
    });
  }

  // FU-E2E-COVER-SPEC-MARGIN (correctness NIT 2): the helper's waits are animation frames, so a page that stops painting
  // after the up-front visibility check (it went hidden, or its frames are throttled) used to hold the call until the
  // test's own timeout. Stood in for here by a requestAnimationFrame that, once the scroll has happened, never calls back.
  test("a page that stops painting frames while the button is being checked fails clearly within the 2 s cap", async ({ page: p }) => {
    await p.setContent(
      page(column(4_000) + `<script>addEventListener("scroll", () => { window.requestAnimationFrame = () => 0; }, { once: true });</script>`),
    );
    const started = Date.now();
    await expect(findings(p)).rejects.toThrow(/the page stopped painting frames while the button was being checked/);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});
