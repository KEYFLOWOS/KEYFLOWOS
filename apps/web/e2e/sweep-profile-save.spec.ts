import type { APIRequestContext, Locator, Page, Response } from "@playwright/test";
import { test, expect, API_URL, coveredButtonFindings, memberOf, settle, signedInContext, type Tenant } from "./journeys/journey-helpers";
import { JOURNEY_VIEWPORTS } from "./journeys/harness-settings";

/**
 * SWP-PROFILE-TEAMSIZE, the browser half (sweep BUG-006 repro; journey A: the
 * owner's business details are saved). The jsdom half is
 * src/app/app/profile/components/__tests__/my-business-teamsize.test.tsx; the
 * server half, test/business-profile-save.integration.test.ts in apps/server.
 *
 * The sweep's steps (scratchpad sweep/onboarding/21-business-profile.mjs):
 * Profile > Business Profile; change the name, tagline and description,
 * optionally pick a team size; Save Business Info; reload. Every save
 * answered 400 "teamSize must be one of: ..." (the form sent SOLO,
 * SMALL_TEAM, ... and "" for no team size), the reason was drawn about 731px
 * above the viewport, only "You have unsaved changes" was in view, and the
 * reload showed the old values.
 *
 * Here, for a fresh owner on a real API and database:
 *   1. The save goes through with no team size chosen, and again with each
 *      team size the form offers; each PATCH answers 200 and the reload shows
 *      what was saved (RED at the base: every PATCH answers 400).
 *   2. Clearing the stored team size clears it: the PATCH sends teamSize
 *      null and answers 200, the API then reads no team size, and the reload
 *      shows none (PTS-COR-1, review; RED before it: the clear was left out
 *      of the PATCH, which answered 200 and kept the stored size while the
 *      form said "Business info updated").
 *   3. A save the server refuses is said where the person is looking and
 *      keeps what they typed: a STAFF member (owner ruling D-11: the profile
 *      is the owner's) presses Save, the real PATCH answers 403, and the
 *      server's words are in a toast and beside the Save button, inside the
 *      viewport, with the typed tagline still in its field (RED at the base:
 *      the reason is only in the page's banner, above the viewport, and no
 *      toast is shown).
 *
 * V1-FU-WEB-SHELL-ROOT-SCROLL (FU-S2-03; docs/reconstruction/rnd/
 * RND-SETTINGS-ROOT-SCROLL.md): the app shell's root never scrolls; the page
 * scrolls in data-scroll-root. At the base the form's empty sr-only status
 * line was laid out against the shell, outside the scroll root, and grew the
 * shell root's scrollable area, so the covered check's scrollIntoView, and
 * the app's own scroll to a refused save, slid the whole shell up (header and
 * sidebar off the top, a bare band at the bottom):
 *   4. In Business mode the shell root has nothing to scroll: its scrollHeight
 *      equals its clientHeight (RED at the base: 1495 against 900, 1705
 *      against 812).
 *   5. A refused save reached by a plain click moves the page scroller only:
 *      the shell root's largest scrollTop stays 0 and the header stays at the
 *      top (RED at the base: 332 and -332 at 1440x900, 168 and -168 at
 *      375x812). This witness runs first, on a freshly opened page, before
 *      anything calls the covered check (which itself scrolled the root at the
 *      base); the case's earlier checks follow, after a reload.
 * The owner case also waits until Team & Scale has finished opening before it
 * saves: the panel mounts at height 0 and animates open, and a save centred
 * while it was still opening was pushed down by up to the panel's height (the
 * sweep's intermittent "covered by the shell root").
 *
 * Both viewports of the journey gate run: 1440x900 (the sweep's) and 375x812
 * (a phone). It is live only (E2E_LIVE=1, a production build, a real API and
 * database: the journey harness's own fixtures, README in e2e/journeys);
 * without E2E_LIVE every case is skipped, so the mocked CI job is unaffected.
 * Run it in the "chromium" project:
 *
 *   E2E_LIVE=1 E2E_VARIANT=ai-disabled E2E_API_URL=... E2E_JWT_SECRET=... \
 *     E2E_NO_SERVER=1 E2E_BASE_URL=... npx playwright test e2e/sweep-profile-save.spec.ts --project=chromium
 */

/** Closes a KEY drawer that opened by itself (not this file's defect), so the screen is reachable. */
async function closeKeyDrawerIfOpen(page: Page): Promise<void> {
  const drawer = page.getByRole("heading", { name: /^KEY$/ }).filter({ visible: true });
  await drawer.first().waitFor({ state: "visible", timeout: 2_000 }).catch(() => {});
  if (!(await drawer.count())) return;
  const close = page.getByRole("button", { name: /^close chat$/i }).filter({ visible: true });
  if (await close.count()) await close.first().click();
  else await page.keyboard.press("Escape");
  await drawer.first().waitFor({ state: "hidden", timeout: 3_000 }).catch(() => {});
}

/** Profile > Business Profile (the mode button reads "Business" on a phone). */
async function openBusinessProfile(page: Page): Promise<void> {
  await page.goto("/app/profile?tab=identity");
  await settle(page, 1_500);
  await closeKeyDrawerIfOpen(page);
  await page.getByRole("button", { name: /^business( profile)?$/i }).filter({ visible: true }).first().click();
  await expect(page.getByPlaceholder("Your Business Name")).toBeVisible();
  // The form fills from the business once it has loaded.
  await expect(page.getByPlaceholder("Your Business Name")).not.toHaveValue("");
}

/**
 * Team & Scale is closed by default: open it and return the team size select. A click that does not open it is tried
 * again.
 *
 * V1-FU-WEB-SHELL-ROOT-SCROLL: the select has a box (so Playwright calls it visible) as soon as the panel mounts, while
 * the panel's wrapper is still 0px tall and animating to its full height (accordion-section.tsx, framer-motion, 0.2s).
 * A save centred before the animation ran was then pushed down by up to the panel's height. So this waits until the
 * panel has finished opening: the region is there, its animated wrapper is exactly as tall as it, and the wrapper is
 * fully opaque. That is false at the start of the animation (wrapper 0px), false part way, and true only once open.
 */
async function teamSizeSelect(page: Page): Promise<Locator> {
  const select = page.getByRole("combobox", { name: "Team size" });
  await expect(async () => {
    if (!(await select.isVisible().catch(() => false))) await page.getByRole("button", { name: /team & scale/i }).click();
    await expect(select).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const region = page.getByRole("region", { name: /team & scale/i });
  await expect
    .poll(
      () =>
        region.evaluateAll((regions) => {
          if (regions.length !== 1) return `${regions.length} Team & Scale regions`;
          const wrapper = regions[0].parentElement;
          if (!wrapper) return "the region has no wrapper";
          const wrapperHeight = Math.round(wrapper.getBoundingClientRect().height);
          const regionHeight = Math.round(regions[0].getBoundingClientRect().height);
          const opacity = getComputedStyle(wrapper).opacity;
          return wrapperHeight === regionHeight && opacity === "1" ? "open" : `opening: wrapper ${wrapperHeight}px of ${regionHeight}px, opacity ${opacity}`;
        }),
      { message: "Team & Scale has finished opening" },
    )
    .toBe("open");
  return select;
}

/**
 * V1-FU-WEB-SHELL-ROOT-SCROLL: waits until the form's empty status line (the element that escaped the scroll root at
 * the base) is on the page, inside the scroll root, absolutely positioned, with no transform left on any ancestor inside
 * the scroll root. While Business mode's entrance animation runs, a transformed ancestor contains the line, so a shell
 * read taken then could pass at the base.
 */
async function businessModeSettled(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.getByTestId("business-settings-load-status").evaluateAll((lines) => {
          if (lines.length !== 1) return `${lines.length} status lines`;
          const scroller = document.querySelector('[data-scroll-root="app"]');
          if (!scroller?.contains(lines[0])) return "the status line is not in the scroll root";
          const position = getComputedStyle(lines[0]).position;
          if (position !== "absolute") return `the status line is ${position}`;
          for (let n = lines[0].parentElement; n && n !== scroller; n = n.parentElement) {
            if (getComputedStyle(n).transform !== "none") return `an ancestor is still transformed (${n.tagName.toLowerCase()})`;
          }
          return "settled";
        }),
      { message: "Business mode's status line is on the page and its entrance has ended" },
    )
    .toBe("settled");
}

/**
 * Run in the page: the app shell's root (the scroll root's ancestor that clips its overflow and is the screen's height),
 * how far it can and did scroll, and the page scroller's scrollTop. Null figures when there is no such root.
 */
function shellRootState() {
  const scroller = document.querySelector<HTMLElement>('[data-scroll-root="app"]');
  let root: HTMLElement | null = null;
  for (let n = scroller?.parentElement ?? null; n; n = n.parentElement) {
    const overflowY = getComputedStyle(n).overflowY;
    if ((overflowY === "hidden" || overflowY === "clip") && n.clientHeight === window.innerHeight) {
      root = n;
      break;
    }
  }
  return {
    found: root !== null,
    scrollHeight: root?.scrollHeight ?? null,
    clientHeight: root?.clientHeight ?? null,
    overflow: root ? root.scrollHeight - root.clientHeight : null,
    scrollTop: root?.scrollTop ?? null,
    scrollerTop: scroller?.scrollTop ?? null,
    headerTop: document.querySelector('main[role="main"] > header')?.getBoundingClientRect().top ?? null,
  };
}

const isProfilePatch = (businessId: string) => (r: Response) =>
  r.request().method() === "PATCH" && r.url().endsWith(`/identity/businesses/${businessId}`);

/**
 * Presses Save Business Info and returns the PATCH's answer. The button is brought to the middle of the screen
 * first, as a person scrolls to it (on a phone the page's last button can sit under the bottom bar until the page is
 * scrolled further), and nothing may cover it there.
 */
async function save(page: Page, businessId: string): Promise<Response> {
  const button = page.getByRole("button", { name: /save business info/i });
  // coveredButtonFindings centres the button first, as a person scrolls to it.
  expect(await coveredButtonFindings([{ what: "Save Business Info", locator: button }])).toEqual([]);
  const answered = page.waitForResponse(isProfilePatch(businessId));
  await button.click();
  return answered;
}

/** The business as the API stores it, read with the owner's token (not through any browser). */
async function storedBusiness(request: APIRequestContext, owner: Tenant) {
  const res = await request.get(`${API_URL}/identity/businesses/${owner.businessId}`, { headers: { Authorization: `Bearer ${owner.token}` } });
  expect(res.status()).toBe(200);
  return (await res.json()) as { name: string; tagline: string | null; description: string | null; teamSize: string | null };
}

/** Whether the element's box lies inside the viewport, as the page is scrolled now. */
async function inViewport(locator: Locator): Promise<boolean> {
  return locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth;
  });
}

for (const [project, viewport] of Object.entries(JOURNEY_VIEWPORTS)) {
  test.describe(`SWP-PROFILE-TEAMSIZE Business Profile save (${project} ${viewport.width}x${viewport.height})`, () => {
    test.use(
      project === "phone"
        ? { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
        : { viewport },
    );

    test("the owner's save goes through with no team size and with each team size offered, survives a reload, and clears the team size", async ({ page, request, owner }) => {
      test.setTimeout(4 * 60_000);
      const name = `${owner.businessName} & Bakes`;
      const tagline = "Fresh from the oven daily";
      const description = "Family bakery in Point Fortin making currants rolls, coconut drops and custom cakes since 2012.";

      await test.step("no team size chosen: the name, tagline and description are saved", async () => {
        await openBusinessProfile(page);
        // V1-FU-WEB-SHELL-ROOT-SCROLL: in Business mode the shell root has nothing to scroll (at the base the empty
        // sr-only status line, laid out against the shell, made it 1495px tall on a 900px screen).
        await businessModeSettled(page);
        expect(await page.evaluate(shellRootState), "the shell root's scrollHeight equals its clientHeight in Business mode").toMatchObject({ found: true, overflow: 0 });
        expect(await (await teamSizeSelect(page)).inputValue(), "a fresh business has no team size").toBe("");
        await page.getByPlaceholder("Your Business Name").fill(name);
        await page.getByPlaceholder("A short tagline for your business").fill(tagline);
        await page.getByRole("textbox", { name: "Business description" }).fill(description);
        const res = await save(page, owner.businessId);
        expect(res.status(), `PATCH answered ${await res.text()}`).toBe(200);
        await expect(page.getByText("You have unsaved changes")).toHaveCount(0);
        expect(await storedBusiness(request, owner)).toMatchObject({ name, tagline, description, teamSize: null });
      });

      const offered: Array<{ value: string; label: string }> = [];
      await test.step("each team size the form offers is saved", async () => {
        const select = await teamSizeSelect(page);
        for (const o of await select.locator("option").all()) {
          const value = (await o.getAttribute("value")) ?? "";
          if (value) offered.push({ value, label: (await o.textContent())?.trim() ?? value });
        }
        expect(offered.length, "the form offers team sizes").toBeGreaterThanOrEqual(4);
        const refused: string[] = [];
        for (const { value, label } of offered) {
          await select.selectOption(value);
          const res = await save(page, owner.businessId);
          if (res.status() !== 200) refused.push(`'${label}' (${value}): ${res.status()} ${(await res.text()).slice(0, 200)}`);
          else expect((await storedBusiness(request, owner)).teamSize, `'${label}'`).toBe(value);
        }
        expect(refused, "every team size the form offers is saved").toEqual([]);
      });

      await test.step("a reload shows what was saved", async () => {
        await openBusinessProfile(page);
        await expect(page.getByPlaceholder("Your Business Name")).toHaveValue(name);
        await expect(page.getByPlaceholder("A short tagline for your business")).toHaveValue(tagline);
        await expect(page.getByRole("textbox", { name: "Business description" })).toHaveValue(description);
        await expect(await teamSizeSelect(page)).toHaveValue(offered[offered.length - 1].value);
      });

      await test.step("clearing the team size clears it, and a reload shows none (PTS-COR-1)", async () => {
        await (await teamSizeSelect(page)).selectOption("");
        await expect(page.getByText("You have unsaved changes")).toBeVisible();
        const res = await save(page, owner.businessId);
        expect(res.status(), `PATCH answered ${await res.text()}`).toBe(200);
        await expect(page.getByText("You have unsaved changes")).toHaveCount(0);
        expect(await storedBusiness(request, owner), "the stored team size is cleared").toMatchObject({ name, tagline, description, teamSize: null });
        expect(res.request().postDataJSON(), "the clear is sent").toHaveProperty("teamSize", null);
        await openBusinessProfile(page);
        await expect(await teamSizeSelect(page)).toHaveValue("");
      });
    });

    test("a refused save is said in view, in a toast and beside Save, and keeps what was typed (a STAFF member, D-11)", async ({ browser, request, owner }) => {
      test.setTimeout(3 * 60_000);
      const staff = await memberOf(request, owner, "profile staff");
      const context = await signedInContext(browser, staff, project === "phone"
        ? { viewport, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
        : { viewport });
      const page = await context.newPage();
      const before = await storedBusiness(request, owner);
      const typed = "Typed by staff, kept after the refusal";

      await test.step("the app's own scroll to the refusal moves the page, not the shell (V1-FU-WEB-SHELL-ROOT-SCROLL)", async () => {
        // First, on a freshly opened page, before anything calls the covered check: at the base that check's
        // scrollIntoView alone scrolled the shell root, so only the app's own refusal scroll can move it here.
        await openBusinessProfile(page);
        await businessModeSettled(page);
        await page.getByPlaceholder("A short tagline for your business").fill(typed);
        const button = page.getByRole("button", { name: /save business info/i });
        await expect(button).toBeEnabled();

        // The listener sits on the shell root itself (it clips its overflow and is the screen's height).
        const installed = await page.evaluate(() => {
          const scroller = document.querySelector<HTMLElement>('[data-scroll-root="app"]');
          for (let n = scroller?.parentElement ?? null; n; n = n.parentElement) {
            const overflowY = getComputedStyle(n).overflowY;
            if ((overflowY === "hidden" || overflowY === "clip") && n.clientHeight === window.innerHeight) {
              const w = window as unknown as { __kfShellMaxScrollTop: number };
              w.__kfShellMaxScrollTop = n.scrollTop;
              n.addEventListener("scroll", () => {
                w.__kfShellMaxScrollTop = Math.max(w.__kfShellMaxScrollTop, n.scrollTop);
              });
              return true;
            }
          }
          return false;
        });
        expect(installed, "the shell root (the scroll root's ancestor that clips and is the screen's height) is found").toBe(true);

        // Save brought to the middle of the screen by scrolling the page scroller alone (no scrollIntoView).
        await button.evaluate((el) => {
          const scroller = document.querySelector<HTMLElement>('[data-scroll-root="app"]')!;
          const b = el.getBoundingClientRect();
          const s = scroller.getBoundingClientRect();
          scroller.scrollTop += b.top + b.height / 2 - (s.top + s.height / 2);
        });
        await expect.poll(() => inViewport(button), { message: "Save is in view" }).toBe(true);
        const ready = await page.evaluate(shellRootState);
        expect(ready.scrollerTop ?? 0, "the page scroller moved to bring Save into view").toBeGreaterThan(0);
        expect(ready.scrollTop, "the shell root has not scrolled before the click").toBe(0);

        // A plain click at Save's centre.
        const box = await button.boundingBox();
        expect(box, "Save has a box").not.toBeNull();
        const answered = page.waitForResponse(isProfilePatch(owner.businessId));
        await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
        const res = await answered;
        expect(res.status(), "the profile is the owner's (D-11)").toBe(403);
        const reason = ((await res.json()) as { message: string }).message;
        const alert = page.getByRole("alert").filter({ hasText: reason });
        await expect(alert, "the refusal is reached, with the server's words").toBeVisible();

        // The refusal's scroll is smooth: read once the alert's box has been unchanged for 10 animation frames.
        await expect
          .poll(
            () =>
              alert.evaluate(
                (el) =>
                  new Promise<boolean>((done) => {
                    let last = "";
                    let still = 0;
                    let frames = 0;
                    const tick = () => {
                      const r = el.getBoundingClientRect();
                      const key = `${r.top},${r.left},${r.width},${r.height}`;
                      still = key === last ? still + 1 : 0;
                      last = key;
                      frames += 1;
                      if (still >= 10) done(true);
                      else if (frames > 120) done(false);
                      else requestAnimationFrame(tick);
                    };
                    requestAnimationFrame(tick);
                  }),
              ),
            { message: "the refusal's box is still for 10 frames" },
          )
          .toBe(true);
        const largest = await page.evaluate(() => (window as unknown as { __kfShellMaxScrollTop: number }).__kfShellMaxScrollTop);
        const after = await page.evaluate(shellRootState);
        test.info().annotations.push({ type: "shell root (refusal witness)", description: JSON.stringify({ ready, after, largest }) });
        console.log(`shell root (refusal witness, ${project}): ${JSON.stringify({ ready, after, largest })}`);
        expect({ largestShellScrollTop: largest, headerTop: after.headerTop }, "the shell root never scrolled and the header stayed at the top").toEqual({
          largestShellScrollTop: 0,
          headerTop: 0,
        });
      });

      // The case's earlier checks, after a reload.
      await openBusinessProfile(page);
      await page.getByPlaceholder("A short tagline for your business").fill(typed);
      const res = await save(page, owner.businessId);
      expect(res.status(), "the profile is the owner's (D-11)").toBe(403);
      const reason = ((await res.json()) as { message: string }).message;
      expect(reason).toBe("Only the business owner can edit the business profile");

      const toast = page.locator("[data-sonner-toast]").filter({ hasText: reason });
      await expect(toast, "a toast says why").toBeVisible();

      const alert = page.getByRole("alert").filter({ hasText: reason });
      await expect(alert, "the reason is beside the Save button").toBeVisible();
      await expect.poll(() => inViewport(alert), { message: "the reason is inside the viewport" }).toBe(true);

      await expect(page.getByPlaceholder("A short tagline for your business"), "what was typed is kept").toHaveValue(typed);
      await expect(page.getByText("You have unsaved changes")).toBeVisible();
      await expect(page.getByRole("button", { name: /save business info/i })).toBeEnabled();
      expect((await storedBusiness(request, owner)).tagline, "nothing was written").toBe(before.tagline);
    });
  });
}
