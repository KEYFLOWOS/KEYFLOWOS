# RND-QES-JOURNEY-D1-PHONE-RACE: journey D1 on the phone races its own New Quote fallback

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-QES-JOURNEY-D1-PHONE-RACE**
(lane gate, XS, P1; source: the FU-QUOTE-EDIT-SAVE investigation and lane reviews at `3db246abe`, 2026-12-04).
Read on 2026-12-06 against `origin/main` `34e3ddd4e` (PR #509). Line numbers are on that commit. Test-side diagnosis
from code, plus a stand-in browser probe on a page made locally (section 1.5); no app stack was started, no production
system was touched, no provider traffic was sent.

## 0. Verdict

**Spec (helper) race, not a product defect. Confidence: high for the mechanism, medium for which load phase CI hit.**
`openNewQuote` (`apps/web/e2e/journeys/d-quote-deposit.spec.ts:172-183`) reads the panel's New Quote button **once**
with `count()` right after `settle(page, 1_000)`. On a page still loading, that count is 0 and the helper takes its
fallback. On the phone the fallback's first visible button named exactly "New" is the app shell's bottom-bar New, which
opens the app-wide New menu: that menu has a full-screen click-catcher and **no "New quote" item at all** (its item is
"Quote", a link). The fallback's `.or()` then resolves to the panel's own New Quote button as soon as it renders, and
the click retries against the catcher until the action timeout. The fallback cannot succeed on the phone once taken.

## 1. Evidence

### 1.1 The helper (spec side)

| What | Where | Note |
|---|---|---|
| `openQuotes`: `goto("/app/commerce?tab=pipeline&view=quotes")` then `settle(page, 1_000)` | `d-quote-deposit.spec.ts:158-161` | |
| `settle`: `networkidle` (errors swallowed) plus a fixed wait | `journey-helpers.ts:965-968` | Not a page-loaded signal (RND-E2E-SETTLE-READINESS, RND-E2E-G9-DESKTOP). |
| one-shot read: `if (await direct.count())` on `getByRole("button", { name: /^new quote$/i }).filter({ visible: true })` | `d-quote-deposit.spec.ts:174-175` | `count()` does not wait. |
| fallback 1: `getByRole("button", { name: "New", exact: true }).filter({ visible: true }).first().click()` | `:177` | page-wide, not scoped to `main`. |
| fallback 2: `getByRole("menuitem", { name: /new quote/i }).or(getByRole("button", { name: /new quote/i })).filter({ visible: true }).first().click()` | `:178` | the `.or()` arm also matches the panel's own button. |
| then a web-first wait for the sheet | `:180-181` | |

Callers: D1 KEY on (`:320`) and D1 KEY off (`:340`). The same helper, copied, is in journey B
(`b-catalog.spec.ts:211-221`, called at `:439`, B3 "the line picker lists each once"). K1's opener
(`k-key.spec.ts:219-225`) reads the same `count()` without a fallback (it then skips the sheet: a false pass, already
listed as O2 in RND-E2E-SETTLE-READINESS). The shape dates from the first commit of the specs (`27fe62704`, 2026-11-16).

### 1.2 Why the panel button is not there yet (app side, read, not changed)

The panel's New Quote is rendered unconditionally in the Quotes toolbar, with `aria-label="New Quote"` on every width
(`apps/web/src/app/app/commerce/quotes/quotes-panel.tsx:1046-1052`; its text is `hidden sm:inline`, the name is not). It
is absent in two load phases of the Sales page (`apps/web/src/app/app/commerce/page.tsx`):

| Phase | What is drawn | Panel New Quote | Sales header "New" (RevenueActionMenu) |
|---|---|---|---|
| P1 `shell.workspaceLoading` (until `refreshWorkspace()` answers, `hooks/use-commerce-shell.ts:42-51`) | `ListPageSkeleton` for the whole page (`page.tsx:474`) | absent | absent |
| P2 `shell.loading` (the five reads of `use-commerce-shell.ts:63-69`) | page header, and `TabFrame`'s skeleton (`role="status"`, `aria-label="Loading"`) in place of the panel (`page.tsx:568-569`, `components/tab-frame.tsx:29-31`) | absent | present (`page.tsx:520-522`) |
| loaded | the panel | present | present |

`networkidle` can resolve before the client sends these reads, and one second is not enough on a loaded runner, so the
count can be taken in P1 or P2.

### 1.3 Which "New" the fallback presses, by project

Buttons whose accessible name is exactly "New":

| Control | Where | Phone (375x812) | Desktop (1440x900) |
|---|---|---|---|
| Bottom bar New, `aria-label="New"`, opens the app New menu | `components/layout/mobile-bottom-nav-v2.tsx:145, 162` (`md:hidden`); rendered after `<main>` (`app/app/layout.tsx:146` vs `:89`) | visible, last in DOM order | hidden |
| Header New: `title="New (⌘N)"`, text `New` + `⌘N` both `hidden sm:inline` | `components/layout/app-header.tsx:241-253` | name falls back to the title "New (⌘N)": not exact "New" (derived from code, not measured) | name "New ⌘N": not exact "New" (derived from code, not measured) |
| Sales header New (RevenueActionMenu), items are buttons "New Invoice", "New Quote", ... with no catcher | `app/app/commerce/components/revenue-action-menu.tsx:67-78, 25, 80-118`; in `<main>` | visible in P2 and loaded (not measured at 375 px) | same |

So on the phone:
- count taken in **P2**: `.first()` is the Sales header New (in `main`, before the bottom bar); its "New Quote" item is a
  button, matched by the `.or()` arm; it opens the sheet (`onNewQuote`). The fallback works.
- count taken in **P1**: the Sales header New does not exist; the only visible exact "New" is the bottom bar's, which
  opens the app New menu (`components/layout/new-entity-menu.tsx`). That menu:
  - renders a click-catcher `<div className="fixed inset-0 z-10" onClick={onClose} />` (`:137`) inside the header,
    whose own layer is `relative z-[var(--kf-z-header)]` (`app-header.tsx:144`): the catcher covers the whole viewport
    above the page (local z since FU-OVERLAY-LAYER-TABLE, `50ff981d3`, which moved it from `z-40`);
  - offers "Quote" (`:63`), a `menuitem` link to `/app/commerce?tab=quotes` that navigates and does not open a sheet;
    `/new quote/i` does not match it.
  The `.or()` therefore resolves to the panel's New Quote once P2 ends; Playwright's click finds it visible, enabled
  and stable, but the hit-target check finds the catcher, and retries until `actionTimeout` (20 s live,
  `apps/web/playwright.config.ts:123`). RED.

On the desktop there is no bottom bar and no exact "New" in P1, so the fallback click auto-waits until the Sales header
New renders, and then works: this is why the race is phone-only.

### 1.4 History

The ledger row records intermittent failures under load, on main as well as on the FU-QUOTE-EDIT-SAVE branch. The CI
run ids and the exact failure text were not in the row and were not retrieved for this record (**unverified**: that the
CI message names the catcher `div.fixed.inset-0.z-10`). RND-E2E-SETTLE-READINESS's census classed both `openNewQuote`
copies as "either branch is accepted" (`RND-E2E-SETTLE-READINESS.md:127-128`): the census assumed the header New menu
offers "New quote", which it does not, so the class was not pinned.

### 1.5 Stand-in reproduction (deterministic)

A page made with `page.setContent` in a 375x812 Chromium (local Chrome, `@playwright/test` 1.59.1 from the main clone),
modelling the three facts above: a header layer (`z-index` 30) into which a bottom bar `aria-label="New"` button
inserts a `position:fixed; inset:0; z-index:10` catcher and a menu whose only item is a `menuitem` "Quote"; and a
`<main>` whose `aria-label="New Quote"` button appears after a delay. The helper's logic at main (settle 1 s, `count()`,
fallback) against a 3 s delay: **RED**, `locator.click: Timeout 5000ms exceeded ... <div id="catcher"></div> from
<header>…</header> subtree intercepts pointer events`, retried. With a 200 ms delay: GREEN (direct branch). The
recommended shape (a web-first wait for the panel button, then click) against the 3 s delay: GREEN. The probe was a
scratch script outside the repository; it models the app, it is not the app (**the real stack was not run**).

## 2. Root cause

A one-shot `count()` after a fixed wait decides between two doors, and the fallback door was never checked against the
app: on the phone it opens a menu whose catcher covers everything and which has no "New quote" item, so the fallback is
only taken when the page is still loading and then cannot succeed. Process: the spec was written RED-first before the
screens settled, the settle-readiness census accepted "either branch" without reading the menu's items, and nothing
pins what a fallback door must be.

## 3. Prior art

### 3.1 Inside the repo

- **Wait, then read once** (FU-E2E-SETTLE-READINESS): `rowOf` waits for the row's text before its `count()`
  (`d-quote-deposit.spec.ts:186-194`); `openMoney` waits for its door before counting it (`h-money.spec.ts:220-228`,
  JOURNEY-SPEC-RACES); the readiness helpers `expectTodayLoaded` and siblings (`journey-helpers.ts:970-` ff.), each
  web-first, catching nothing, pinned by `apps/web/src/__tests__/journey-specs-settle-readiness.test.ts`
  (`HELPERS` list and the `beforeRead` pins).
- **Opening the app New menu correctly**: C1 and CD-WA1 open it from Today, check the New button and the item are not
  covered (`coveredButtonFindings`), wait for the named item, then press (`c-customer.spec.ts:195-206`,
  `cd-whatsapp-capture.spec.ts:71-75`). `press()` in `d-quote-deposit.spec.ts:164-168` does the same for any button.
- **Checks of a check** on pages made in the test: `apps/web/e2e/journey-helpers-covering.spec.ts` (`@harness`, the
  mocked `chromium` project) proved RND-E2E-F9-PLACE-ORDER-COVERED's helper race with a deterministic stand-in.
- `apps/web/eslint.config.mjs:57-68` holds no e2e-specific rules (only React rules turned off); the repo has no
  `eslint-plugin-playwright`. Guards for the journeys are vitest source tests, not lint.

### 3.2 Outside the repo (cited from knowledge, not fetched in this session)

- Playwright, Actionability (https://playwright.dev/docs/actionability): `click` waits for visible, stable, enabled and
  "receives events" (the hit target is the element); when another element "intercepts pointer events" it retries until
  the timeout. That is exactly the failure mode here.
- Playwright, Locator `count()` and best practices (https://playwright.dev/docs/best-practices,
  https://playwright.dev/docs/test-assertions): `count()` and `isVisible()` return at once and do not wait; use
  web-first assertions (`expect(locator).toBeVisible()`) that retry, and avoid fixed `waitForTimeout`.
- Playwright, `locator.or()` (https://playwright.dev/docs/api/class-locator#locator-or, since 1.33): the documented
  pattern for "one of two things will appear" is `await expect(a.or(b).first()).toBeVisible()` and then branch on which
  one is visible: wait for either, then read once.
- M. Fowler, "Eradicating Non-Determinism in Tests" (https://martinfowler.com/articles/nonDeterminism.html):
  asynchronous behaviour is waited on by polling for the condition, never by a bare sleep.

## 4. Options

| Option | What | Cost / risk | Verdict |
|---|---|---|---|
| A. Wait for the panel button, no fallback | `await expect(direct.first(), "Sales > Quotes offers New Quote").toBeVisible()`, then `press()` it | Smallest. A Quotes tab without its New Quote fails loudly (it is the door D1 is about). Drops the second door the specs were written to accept. | Acceptable; second choice. |
| B. **Wait for the Quotes tab to have loaded, then read once; a fallback only to the Sales page's own New** | a readiness helper `expectQuotesTabLoaded(page)` (the panel's "Search quotes" box visible, no `role="status"` "Loading" in `main`); then `count()` on the panel button; if 0, `main`'s exact "New" (the Sales header menu) and its `New Quote` button, both through `press()` | One new readiness helper, one shared opener for B and D (and K1's O2). The branch reads a loaded page, so it is deterministic; the fallback is a door that opens the sheet. | **Chosen.** Matches the row ("wait for the panel button, then fall back"), FU-E2E-SETTLE-READINESS's pattern, and keeps the second door. |
| C. `locator.or()` race: `await expect(direct.or(salesNew).first()).toBeVisible()`, then branch | No new helper | The Sales New renders before the panel (P2), so the branch would usually take the fallback: deterministic outcome only because that door works; the D1 phone run would no longer press the panel button it is about. | Rejected. |
| D. Longer `settle` | A number | Sleeps are what the ratchet removes; still a race. | Rejected. |
| E. Product change (give the app New menu a "New quote" that opens the sheet, or drop its catcher) | App packet | Not the defect: the menu's catcher is how it closes on an outside tap, and its "Quote" link is a product choice. | Out of scope; noted for the owner only if wanted. |

## 5. Recommendation (spec and guard only)

Packet **FU-QES-JOURNEY-D1-PHONE-RACE**, lane gate, XS. No app file changes.

1. `journey-helpers.ts`: add `expectQuotesTabLoaded(page)`, web-first, in the shape of the other readiness helpers
   (awaited `expect`s only, no catch, no sleep, no early return): `main`'s `getByRole("textbox", { name: "Search quotes" })`
   (`quotes-panel.tsx` aria-label "Search quotes") visible, then `main.getByRole("status", { name: "Loading" })` count 0.
2. `journey-helpers.ts`: one exported `openNewQuoteSheet(page): Promise<Locator>` used by D (`:172`) and B (`:211`):
   `goto` Quotes, `settle`, `expectQuotesTabLoaded`, then read once: the panel's New Quote (`main`-scoped) if visible,
   else `main.getByRole("button", { name: "New", exact: true })` and then `getByRole("button", { name: /^new quote\b/i })`
   inside the Sales menu; both through `press()` (a cover is named, not retried into a timeout); then the web-first wait
   for `dialog` "New quote". Never the page-wide "New" (the app shell's New is not a door to the sheet).
3. K1's opener (`k-key.spec.ts:219-225`) may take the same helper; whether it should fail when the door is missing is
   O2's open decision in RND-E2E-SETTLE-READINESS and is not decided here.

### RED first (fails on main), then GREEN

- **Harness spec** `apps/web/e2e/journey-helpers-new-quote.spec.ts` (`@harness`, mocked `chromium` project, no stack),
  in the style of `journey-helpers-covering.spec.ts`: a phone viewport page as in section 1.5 (header layer, bottom bar
  "New" opening a full-viewport catcher and a "Quote" menuitem; a `main` with a Sales "New" menu whose "New Quote"
  opens a `dialog` "New quote"; the Quotes toolbar, "Search quotes" box and panel "New Quote" appear after 3 s with a
  `role="status"` "Loading" until then; `goto` replaced by a route that serves this page). Cases:
  1. panel late (3 s): the opener opens the sheet through the panel button. RED on main's logic (the catcher
     intercepts the click; reproduced in section 1.5), GREEN with step 2.
  2. panel never renders, Sales New present: the opener opens the sheet through the Sales menu (the fallback works).
  3. negative control: a page whose only "New" is the app shell's (no Sales New, no panel button) fails with the
     readiness message, not a 20 s click timeout.
  To run the main-shaped logic for the RED, the current helper body is copied into the spec's first commit (it is
  file-local in two specs today), then replaced by the import.
- **Static pins** in `journey-specs-settle-readiness.test.ts`: `expectQuotesTabLoaded` joins `HELPERS` (the existing
  web-first, no-swallow, no-sleep checks), and a pin that in `openNewQuoteSheet` the `expectQuotesTabLoaded(` wait
  stands between the last `settle(`/`goto(` and the `count()` (`beforeRead`). RED on main (no such helper).
- GREEN on the real stack: D1 (both tests) and B3 on the `phone` project with `--repeat-each=10` on a local stack per
  `docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md`, then the next e2e-live run green on both variants.

## 6. Guard (the class: a one-shot branch whose fallback door is never proved)

- The settle-readiness guard already stops a read without a wait between navigation and read for pinned steps; the
  pins above add this one, and the census correction (section 1.4) is recorded here.
- New rule in the same vitest file, journey-wide: in `e2e/journeys/*.ts` no `getByRole("button", { name: "New", exact:
  true })` (or `/^new$/i`) that is not scoped to a container (`main.`, `sheet.`, a named region). The app shell's New
  exists twice (header and phone bottom bar) and opens a menu with a full-viewport catcher; a page-wide match picks a
  different control per project. Census of current matches: `d-quote-deposit.spec.ts:177`, `b-catalog.spec.ts:219`
  (both replaced by step 2); the C1 and CD-WA1 doors use `/^new\b/i` on purpose and go through cover checks and a named
  item wait, and are listed as allowed.
- The harness spec runs on every PR in the mocked job; a fallback door whose item does not exist or is covered fails
  there in seconds instead of as a live timeout.

## 7. Not verified here

- The CI run ids and failure text behind "fails intermittently under load on main too" (taken from the ledger row).
- Which load phase (P1 or P2) CI was in; the analysis says only P1 can fail on the phone.
- The accessible names of the header New button on both projects and the Sales header New's visibility at 375 px
  (derived from markup and Tailwind classes, not measured in a browser).
- That the Sales menu's "New Quote" opens the sheet when the panel mounts after the trigger fires (P2 then loaded):
  read from `page.tsx:522` and the trigger counter, not run.
- No owner question: the fix is spec-only and within the gate lane.
