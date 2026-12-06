# RND-QES-JOURNEY-D1-PHONE-RACE: journey D1 on the phone races its own New Quote fallback

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-QES-JOURNEY-D1-PHONE-RACE**
(lane gate, XS, P1; source: the FU-QUOTE-EDIT-SAVE investigation and lane reviews at `3db246abe`, 2026-12-04).
Read on 2026-12-06 against `origin/main` `34e3ddd4e` (PR #509). Line numbers are on that commit. Test-side diagnosis
from code, plus a stand-in browser probe on a page made locally (section 1.5); no app stack was started, no production
system was touched, no provider traffic was sent. `journey-helpers.ts` below is
`apps/web/e2e/journeys/journey-helpers.ts`. Round 2 (2026-12-06) folds in the two lane reviews of `ebc069000`
(correctness CHANGES_REQUESTED, security CONFIRMED); main has since moved to `ce900d639` (PRs #511 to #515), which adds
the e2e lint rules of section 3.1. It leaves the cited helper lines of `d-quote-deposit.spec.ts` (159-183) where they
were. In `journey-helpers.ts`, PR #511 added one line near 398, so at `ce900d639` `settle` is at 966-969 and the
readiness block starts at 971 (965-968 and 970 at `34e3ddd4e`). `revenue-composer.tsx` gained a tier-price block, so
its trigger effect cited below (`:110-116` at `34e3ddd4e`) sits lower at `ce900d639`. Line numbers stay on `34e3ddd4e`.
Round 3 folds in the minors of the round 2 reviews of `65c0345dc` (both CONFIRMED).

## 0. Verdict

**Spec (helper) race, not a product defect. Confidence: high for the mechanism, medium for which load phase CI hit.**
`openNewQuote` (`apps/web/e2e/journeys/d-quote-deposit.spec.ts:172-183`) reads the panel's New Quote button **once**
with `count()` right after `settle(page, 1_000)`. On a page still loading, that count is 0 and the helper takes its
fallback. On the phone the fallback's first visible button named exactly "New" is the app shell's bottom-bar New, which
opens the app-wide New menu: that menu has a full-screen click-catcher and **no "New quote" item at all** (its item is
"Quote", a link). The fallback's `.or()` then resolves to the panel's own New Quote button as soon as it renders, and
the click retries against the catcher until the action timeout. Once taken in P1 (section 1.2), the fallback cannot succeed on the phone.

## 1. Evidence

### 1.1 The helper (spec side)

| What | Where | Note |
|---|---|---|
| `openQuotes`: `goto("/app/commerce?tab=pipeline&view=quotes")` then `settle(page, 1_000)` | `d-quote-deposit.spec.ts:159-162` | |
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
(`apps/web/src/app/app/commerce/quotes/quotes-panel.tsx:1045-1051`; its text is `hidden sm:inline`, the name is not). It
is absent in two load phases of the Sales page (`apps/web/src/app/app/commerce/page.tsx`):

| Phase | What is drawn | Panel New Quote | Sales header "New" (RevenueActionMenu) |
|---|---|---|---|
| P1 `shell.workspaceLoading` (until `refreshWorkspace()` answers, `hooks/use-commerce-shell.ts:42-51`) | `ListPageSkeleton` for the whole page (`page.tsx:474`) | absent | absent |
| P2 `shell.loading` (the five reads of `use-commerce-shell.ts:64-69`) | page header, and `TabFrame`'s skeleton (`role="status"`, `aria-label="Loading"`) in place of the panel (`page.tsx:568-569`, `components/tab-frame.tsx:29-31`) | absent | present (`page.tsx:520-522`) |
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

`<main role="main">` holds the app header too (`AppHeader` is its first child, `app/app/layout.tsx:89-90`), so scoping a
locator to `main` excludes the phone bottom bar but **not** the header New; what excludes the header New is that its name
is never exactly "New". The page's own header (WorkspaceShell's PageHeader, `components/ui/page-header.tsx:61`) is the
firmer scope for the Sales New.

So on the phone:
- count taken in **P2**: `.first()` is the Sales header New (in `main`, before the bottom bar); its "New Quote" item is a
  button, matched by the `.or()` arm. Its handler (`page.tsx:522`) calls `handleTabChange("quotes")` and bumps
  `billing.triggerNewQuote`, which feeds `RevenueComposer` (`page.tsx:627-637`, `finance/components/revenue-composer.tsx:110-116`),
  mounted at page level outside `TabFrame`; it opens its own `BillingFormModal` with `docType="quote"` (title
  "New Quote"). `QuotesPanel` (`page.tsx:570-586`) is passed no `triggerNew`. So this path should open a New Quote
  sheet in P2 whether or not the panel has mounted: read from code, **not run** (section 7).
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
New renders, and then presses it, which should open the composer's sheet as above (not run). The catcher exists only
on the phone path: this is why the race is phone-only.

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
only taken when the page is still loading and, when taken in P1, then cannot succeed. Process: the spec was written RED-first before the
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
  `cd-whatsapp-capture.spec.ts:71-75`). `press()` in `d-quote-deposit.spec.ts:165-169` does the same for any button (file-local there and in four other
  journey specs, `b-catalog`, `cd-whatsapp-capture`, `h-money`, `l-quick-sale`, and in some sweep specs outside
  `e2e/journeys/`; `journey-helpers.ts` exports only `coveredButtonFindings`).
- **Checks of a check** on pages made in the test: `apps/web/e2e/journey-helpers-covering.spec.ts` (`@harness`, the
  mocked `chromium` project) proved RND-E2E-F9-PLACE-ORDER-COVERED's helper race with a deterministic stand-in.
- Lint: at `34e3ddd4e`, `apps/web/eslint.config.mjs:57-68` held no e2e-specific rules. Merged PR #511
  (FU-E2E-LINT-FLOATING-PROMISES, on main at `ce900d639`) added, for `e2e/**/*.ts`, typed
  `@typescript-eslint/no-floating-promises` (`ignoreVoid: false`) and `no-restricted-syntax` selectors for empty or
  swallowed expects, pinned with an exceptions ceiling by `apps/web/src/__tests__/e2e-lint-floating-promises.test.ts`.
  The helper and harness spec recommended here must pass those rules **without any new `eslint-disable` or exception**
  (every wait awaited, nothing caught). The repo has no `eslint-plugin-playwright`; the journey guards are vitest
  source tests.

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
| A. Wait for the panel button, no fallback | `await expect(direct.first(), "Sales > Quotes offers New Quote").toBeVisible()`, then `press()` it | Smallest. A Quotes tab without its New Quote fails loudly. Drops the second door: D1 and B3 were written to accept either door (both open a New Quote sheet), so A is stricter than the journeys' definition, not a restoration of it. | Acceptable; second choice. |
| B. **Wait for the Quotes tab to have loaded, then read once; a fallback only to the Sales page's own New** | a readiness helper `expectQuotesTabLoaded(page)` (the panel's "Search quotes" box visible, no `role="status"` "Loading" in `main`); then `count()` on the panel button; if 0, `main`'s exact "New" (the Sales header menu) and its `New Quote` button, both through `press()` | One new readiness helper, one shared opener for B and D (and K1's O2). The branch reads a loaded page, so it is deterministic. In today's app the fallback is **unreachable**: "Search quotes" and New Quote sit unconditionally in the same toolbar (`quotes-panel.tsx:1006-1051`), so once the tab has loaded the panel button is always there; only the harness exercises the fallback. | **Chosen.** Matches the row ("wait for the panel button, then fall back") and FU-E2E-SETTLE-READINESS's pattern; in practice it is option A plus a fallback kept for a future toolbar without the button. |
| C. `locator.or()` race: `await expect(direct.or(salesNew).first()).toBeVisible()`, then branch | No new helper | The Sales New renders before the panel (P2), so the branch would usually take the fallback: deterministic outcome only because that door works; the D1 phone run would no longer press the panel button it is about. | Rejected. |
| D. Longer `settle` | A number | Sleeps are what the ratchet removes; still a race. | Rejected. |
| E. Product change (give the app New menu a "New quote" that opens the sheet, or drop its catcher) | App packet | Not the defect: the menu's catcher is how it closes on an outside tap, and its "Quote" link is a product choice. | Out of scope; noted for the owner only if wanted. |

## 5. Recommendation (spec, CI list and guard only)

Packet **FU-QES-JOURNEY-D1-PHONE-RACE**, lane gate, XS. No app file changes.

1. `apps/web/e2e/journeys/journey-helpers.ts`: add `expectQuotesTabLoaded(page)`, web-first, in the shape of the other
   readiness helpers (awaited `expect`s only, no catch, no sleep, no early return, no condition, no timeout override):
   `main.getByRole("textbox", { name: "Search quotes", exact: true })` visible (`quotes-panel.tsx:1016`), then
   `main.getByRole("status", { name: "Loading", exact: true })` count 0 (`tab-frame.tsx:31`). `exact: true` because the
   default substring match would also catch "Loading overview", "Loading products" and other statuses.
2. Move `press()` from the specs into `journey-helpers.ts` and export it (it is file-local today in
   `d-quote-deposit.spec.ts:165-169` and four other journey specs, plus some sweep specs outside `e2e/journeys/`; those may keep or drop their copies, not decided here).
3. `journey-helpers.ts`: one exported
   `openNewQuoteSheet(page): Promise<{ sheet: Locator; door: "panel" | "sales-menu" }>` used by D (`:172`) and B (`:211`):
   `goto` Quotes, `settle`, `expectQuotesTabLoaded`, then read once: the panel's New Quote
   (`getByRole("button", { name: /^new quote$/i })`, visible) if present; else the Sales page's own New,
   `main.getByRole("button", { name: "New", exact: true })`, asserted `toHaveCount(1)` before it is pressed, and then its
   `getByRole("button", { name: /^new quote\b/i })` item; both through `press()` (a cover is named, not retried into a
   timeout); then the web-first wait for `dialog` "New quote". Never the app shell's New (header or bottom bar): it is
   not a door to the sheet.
   - **Locator choice for the Sales New:** a role query in `main`, not a `data-walkthrough="commerce-new"` anchor
     (`revenue-action-menu.tsx:73`). Inside `main` the only button named exactly "New" is the Sales one: the header New
     is never named exactly "New" (section 1.3) and the bottom bar is outside `main`. The role query keeps the
     accessible-name check a member relies on, satisfies the container rule of section 6, and the `toHaveCount(1)`
     makes the uniqueness assumption fail loudly if the header's name ever becomes exactly "New". A walkthrough
     attribute is tour plumbing, not a contract.
   - **Fallback tolerance, stated:** D1 and B3 accept either door, as at main; both open a sheet titled "New Quote"
     (the panel's builder, or `RevenueComposer`'s `BillingFormModal`, section 1.3). The fallback is unreachable in
     today's app (section 4, B). To make a silent switch visible, the opener records the door it took with
     `test.info().annotations.push({ type: "new-quote-door", description: "panel" | "sales-menu" })`.
   - **D1 asserts the panel door** (security round 2, M2, accepted): D1 (KEY off and KEY on) expects
     `door === "panel"` on both projects, because the panel button is the door a member uses and the fallback is
     unreachable today. B3 keeps accepting either door (its bullet is about the line picker, not the door). If the
     toolbar ever loses its button, D1 fails naming the door while B3 still reads its picker.
4. K1's opener (`k-key.spec.ts:219-225`) may take the same helper; whether it should fail when the door is missing is
   O2's open decision in RND-E2E-SETTLE-READINESS and is not decided here.
5. **CI:** add `e2e/journey-helpers-new-quote.spec.ts` to the explicit file list of the `e2e-mocked` job's "Run
   Playwright specs (mocked API)" step in `.github/workflows/ci-cd.yml` (lines 648-670 at `34e3ddd4e`, beside
   `e2e/journey-helpers-covering.spec.ts`). No entry in `scripts/ci/playwright-spec-exemptions.json`: the census
   (`scripts/ci/playwright-spec-census.mjs`) must pass because the spec is in the gating list, not because it is exempt.
   Without this step the spec would not run in CI at all.
6. **Lint:** the new helper code and the harness spec comply with the e2e rules merged in PR #511
   (`no-floating-promises`, the swallowed-expect selectors) with no new `eslint-disable` and no raised exceptions
   ceiling.

### RED first (fails on main), then GREEN

**Harness spec** `apps/web/e2e/journey-helpers-new-quote.spec.ts` (`@harness`, mocked `chromium` project, no stack),
in the style of `journey-helpers-covering.spec.ts`. Phone viewport 375x812. Stand-in page: a `<main>` whose first child
is a header layer (`position: relative; z-index: 30`) with a header New button titled "New (⌘N)"; a bottom bar after
`<main>` with an `aria-label="New"` button that inserts, into the header layer, a `position: fixed; inset: 0; z-index: 10`
catcher and a `role="menu"` whose only item is a `menuitem` link "Quote". Per case, timed by the page's own script:

1. **Panel late (the P1 model), RED on main's logic.** Until 3 s the page shows only a `role="status"` "Loading"
   skeleton: **no Sales New, no Search quotes, no panel New Quote**. At 3 s the page header (Sales New, whose menu's
   "New Quote" button opens a `dialog` "New quote"), the toolbar ("Search quotes", panel "New Quote" opening the same
   dialog) render together and "Loading" is removed. Main's logic counts 0 after its `settle` (before 3 s), finds no exact "New" in the
   page header, so its page-wide `.first()` exact "New" is the bottom bar's (the header New is titled "New (⌘N)"); the
   catcher then intercepts the click on the panel button: RED by `actionTimeout` (reproduced in this shape in section
   1.5). GREEN with steps 1 to 3: the opener waits for the toolbar and presses the panel button; the annotation says
   "panel".
2. **Toolbar loads without its New Quote (the fallback).** Same page, but at 3 s the toolbar renders "Search quotes"
   and no New Quote button; the page header's Sales New is drawn at 3 s with it (the same timing as case 1). The
   opener passes `expectQuotesTabLoaded`, counts 0, and opens the sheet through the Sales menu; the returned `door`
   and the annotation are "sales-menu". This case proves the new fallback; it is not a RED (main's logic would take
   the bottom bar's New before 3 s, whose menu has no "New quote", and its `.or()` click would then time out: no panel
   button ever renders, and the Sales menu is never opened).
3. **Negative control, a passing test.** The skeleton never goes away and only the app shell's New exists. The case
   asserts the rejection: `await expect(openNewQuoteSheet(page)).rejects.toThrow(/Search quotes/)` (the readiness
   message, within the expect timeout, not a click timeout), then asserts the shell's New was never pressed: the
   stand-in's bottom-bar button counts its clicks in `window.__shellNewClicks`, and
   `expect(await page.evaluate(() => window.__shellNewClicks)).toBe(0)`, with no catcher in the DOM
   (`toHaveCount(0)`). No `test.fail`, no `try`/`catch`.

How the RED is shown: the first commit of the packet carries the spec with case 1 against main's opener logic (copied
into the spec for that commit only, since it is file-local in two specs today) and records the RED run in the
packet's RETURN; the next commit replaces the copy with the import of `openNewQuoteSheet`. **At the final head the
spec holds no copy of main's helper and no `test.skip`, `test.fail` or `test.fixme`, and all three cases pass as
written.**

**Network:** the stand-in is served by `page.route("**/*", ...)` that fulfils the document request with the page and
aborts every other request, so no request reaches `BASE_URL` (local in CI, but `E2E_BASE_URL` elsewhere) or any other
host. Equivalent: `page.setContent` plus calling the opener's post-navigation part; either way no request leaves the
browser.

**Static pins** in `apps/web/src/__tests__/journey-specs-settle-readiness.test.ts`:
- `expectQuotesTabLoaded` joins `HELPERS` (the existing web-first, no-swallow, no-sleep, no-timeout checks);
- `APP_MARKERS` gains `{ helper: "expectQuotesTabLoaded", file: "app/app/commerce/quotes/quotes-panel.tsx", marker:
  'aria-label="Search quotes"' }` and `{ helper: "expectQuotesTabLoaded", file:
  "app/app/commerce/components/tab-frame.tsx", marker: 'role="status" aria-label="Loading"' }`, so an app rename cannot
  make the `toHaveCount(0)` vacuous;
- a `beforeRead` pin: in `openNewQuoteSheet` the `expectQuotesTabLoaded(` wait stands between the last
  `settle(`/`.goto(` and the `count()` (the read snippet unique in `journey-helpers.ts`).
RED on main (no such helper, no markers entry).

**Live proof, scope stated.** On a local stack per `docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md`
(`AI_DISABLED=1`): D1 **KEY off** and B3 on the `phone` project with `--repeat-each=10`, in the ai-disabled and
key-disabled variants. D1 **KEY on** is tagged `@ai-on`, which `JOURNEY_GREP_INVERT` drops outside the ai-on variant;
that variant needs a capped key and sends provider traffic, so it is **not run for this proof** (its door is the same
shared helper, proved by the harness spec). Then the next e2e-live run green on both non-AI variants.

## 6. Guard (the class: a one-shot branch whose fallback door is never proved)

- The settle-readiness guard already stops a read without a wait between navigation and read for pinned steps; the
  pins above add this one, and the census correction (section 1.4) is recorded here.
- New rule in the same vitest file, journey-wide: in `e2e/journeys/*.ts` no **`getByRole(`** call naming a button
  `{ name: "New", exact: true }` or `/^new$/i` unless it is called on a container locator (not on `page`). Anchored on
  `getByRole(` so text such as the `"New"` in a `toEqual` array (`a-start-business.spec.ts:356`) is not matched. Census
  at `34e3ddd4e`: exactly two matches, `d-quote-deposit.spec.ts:177` and `b-catalog.spec.ts:219`, both replaced by
  step 3. The `/^new\b/i` doors (C1, CD-WA1, `smoke.spec.ts:57`, `:80`) are not targeted by the rule and need no
  allow-list; they go through cover checks and a named item wait. `sweep-wa-inbound-capture.spec.ts:167` is outside
  `journeys/` and scoped to the mobile navigation.
- Rationale, corrected: the app shell's New appears as the header button (never named exactly "New") and the phone
  bottom bar's (exactly "New"); a page-wide exact match therefore picks the bottom bar on the phone whenever the page's
  own New is not drawn, a different control per project and per load phase.
- The harness spec runs in the `e2e-mocked` job **once step 5 lists it** in `ci-cd.yml`; then a fallback door whose
  item does not exist or is covered fails there in seconds instead of as a live timeout.

## 7. Not verified here

- The CI run ids and failure text behind "fails intermittently under load on main too" (taken from the ledger row).
- Which load phase (P1 or P2) CI was in; the analysis says only P1 can fail on the phone.
- The accessible names of the header New button on both projects and the Sales header New's visibility at 375 px
  (derived from markup and Tailwind classes, not measured in a browser).
- That the Sales menu's "New Quote" opens a New Quote sheet: it goes through `billing.triggerNewQuote` to
  `RevenueComposer` (not to `QuotesPanel`, which is passed no `triggerNew`), read from `page.tsx:522, 627-637` and
  `revenue-composer.tsx:110-116`, not run. This is the fallback door of section 5 and the P2 path of section 1.3.
- Whether the composer's sheet carries the paste box D1 KEY on looks for: it is the shared `BillingFormModal`, which
  imports the paste box, but the fallback is unreachable today (section 4, B), so this only matters if it becomes
  reachable.
- No owner question: the fix is spec, CI-list and guard only, within the gate lane.
