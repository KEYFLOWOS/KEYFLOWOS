# RND-E2E-SETTLE-READINESS: one-shot reads of page state right after `settle()` (journeys)

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Packet **FU-E2E-SETTLE-READINESS**, the
"Open" follow-up of RND-E2E-G9-DESKTOP (on `pkt/V1-SWP-STORE-FRAME-R2`). Read on 2026-12-05 at `origin/main`
`cfe8e59af`. Line numbers below are on that commit. Test-side only: no app file changes. No production system was
touched and no provider traffic was sent.

## Verdict

`settle()` is not a page-loaded signal, and 26 journey steps or helpers treat it as one: they count, read or branch
once on page state right after it (or right after a navigation) with no web-first wait for the state they read. 16 of
them can **pass falsely** (an absence read off the loading state, or a branch that skips the check it guards); the
other 10 can only **fail spuriously** (a presence read off the loading state). This packet adds a web-first wait for
the screen's own loaded state to 18 of them (11 false-pass, 7 spurious-fail), through five shared readiness helpers and
step-local waits, and pins each in a guard test. The other 8 (5 false-pass, 3 spurious-fail) need a loaded marker the
app does not draw, or a wait that would also be the step's assertion; they are listed under Open.

One of the fixed false passes is live on main: H10 passes on a Money > Overview that has crashed (React error #31,
see Local proof). With the wait H10 fails, as it should; the crash is an app defect for a follow-up.

## Mechanism

1. `apps/web/e2e/journeys/journey-helpers.ts:965-968`: `settle(page, ms)` is
   `waitForLoadState("networkidle")` (its timeout caught) plus `waitForTimeout(ms)`.
2. `networkidle` means no request for 500 ms. After `goto` resolves on the load event, a client page still has to
   hydrate, resolve its workspace (`GET /identity/me`) and only then send its own reads, often in sequential batches.
   RND-E2E-G9-DESKTOP's network trace on `/app/store` shows `networkidle` at 656 ms, the app's first API read at
   696 ms, and the page drawn at 2332 ms. Between batches the page can also sit quiet for more than 500 ms (the same
   trace: 696 ms to 1498 ms), so even "wait for the first API read, then `networkidle`" would resolve early.
3. While its reads are out, a page draws its loading state: a skeleton (`/app/store`, `/app/financial-flow`), a
   "Loading …" line (Today's blocks, every customer tab, Money in), "Generating your … report..." (Reports), or a
   spinner with no heading (`/book/<slug>`). KEY UI is fail-closed until the KEY switch read settles
   (`hooks/use-key-enabled.ts`), so before it no KEY UI renders on any build.
4. A read that does not retry (`count()`, `innerText()`, `evaluate`, `allInnerTexts()`, or a retrying `toHaveCount(0)`,
   which passes at its first poll) made in that window sees the loading state. Under CI load the fixed `ms` after
   `networkidle` is not enough (RND-E2E-G9-DESKTOP: 3 failures in 5 runs of G9 desktop ai-disabled).

What the loading state does to a step depends on the read:

- an **absence** ("no percentage", "no raw label", "no KEY UI", "never the business id") passes on a page that has
  drawn nothing: a false pass;
- a **branch** (`if (await x.count()) await x.click()`) skips the door it guards, so the step goes on without it:
  a false pass when the rest of the step is an absence, a spurious failure when it is a presence;
- a **presence** (a figure, a row, a name) fails for no product reason: a spurious failure.

## Census

Scope: every `.ts` file under `apps/web/e2e/journeys/`, every read that does not retry (`count()`, `all()`,
`isVisible()`, `isEnabled()`, `textContent()`, `innerText()`, `allInnerTexts()`, `evaluate`/`evaluateAll`,
`getAttribute()`, `inputValue()`, `boundingBox()`, `page.url()`, and a retrying absence such as `toHaveCount(0)`,
which passes at its first poll) and the branches built on them, made after one of the 82 `settle()` calls or a
navigation (`goto`, `reload`, Money's door) before anything else waits for the state the read needs. 277 such reads
exist in all; most follow a web-first wait or an action and are out of scope (see "Not in scope").

### AT-RISK, fixed here

| # | Step (file:line on `cfe8e59af`) | Read | Without the wait | Wait added |
|---|---|---|---|---|
| 1 | A8 day one, `a-start-business.spec.ts:478` | Today's `main.innerText()`; every check is an absence (%, risks, red badge, "you owe 0") | false pass | `expectTodayLoaded` |
| 2 | B4/B5 `listings()`, `b-catalog.spec.ts:460-461` | `count()` of the product on `/book/<slug>`; 1 and 0 asserted | false pass (the 0 after Remove from store), spurious fail (the 1) | `expectStorePageLoaded` |
| 3 | C6 raw labels, `c-customer.spec.ts:450` | each customer tab's `body.innerText()`; every check is an absence | false pass | the tab's header (`Jade <last>`) visible, then its "Loading …" line gone |
| 4 | C7 trash, `c-customer.spec.ts:567` | `if (await contacts.count())` Contacts filter | branch skipped; the row wait then fails or reads the wrong list | Contacts filter or the trashed row visible |
| 5 | D `rowOf`, `d-quote-deposit.spec.ts:188` (D2, D3, D6, D8, D9) | `if (await structural.count())` | branch: the fallback locator, row actions then not found (spurious) | the row's text visible |
| 6 | F1 "Your page shares /book/<slug>", `f-bookings.spec.ts:301` | `if (await share.count())`, then `main` text, links and fields; "never /book/<business id>" is an absence | false pass (the absence), spurious fail (the presence) | `expectYourPageLoaded` (G9's doors in `main`) |
| 7 | G1 cards, `g-sell-online.spec.ts:465` | `cardTexts()` (an `evaluate`) | spurious fail | `expectStorePageLoaded` |
| 8 | G10 no unearned badge, `g-sell-online.spec.ts:907` | `body.innerText()`; an absence | false pass | `expectStorePageLoaded` |
| 9 | H3 Money in, `h-money.spec.ts:353-355` | `mainText()`, then `tabs.count()` | spurious fail; tabs not read | `expectMoneyInLoaded` |
| 10 | H10 no invented figures, `h-money.spec.ts:704` (4 screens) | `mainText()`; every check is an absence | false pass | Overview: `expectMoneyOverviewLoaded`; Expenses & bills: the seeded expense listed; the expense's page: its heading (the vendor); Reports: `expectReportsLoaded` (tabs drawn, "Generating your … report..." gone) |
| 11 | I `openToday`, `i-today.spec.ts:195-203` (every I test that opens Today) | its heading wait matches "Needs you" and "Today", which the loading state already draws; the stability loop can then settle on the loading state | false pass (I5 and I6 absences: I6's "no Pulse" holds on every loading Today, Pulse is drawn only with data), spurious fail (I1) | `expectTodayLoaded` first |
| 12 | I4 Money > Overview, `i-today.spec.ts:425` | `main.innerText()` figures | spurious fail | `expectMoneyOverviewLoaded` |
| 13 | J4 invite pending, `j-team.spec.ts:325` | `if (await membersTab.count())` | branch skipped; the row wait then fails | Members tab or the invite's row visible |
| 14 | J9 My account, `j-team.spec.ts:482-484` | `main.innerText()`; "not the business's profile" is an absence | false pass | the member's email visible ("Signed in as <email>") |
| 15 | K `openToday`, `k-key.spec.ts:191-194` (every K leg that starts on Today) | header KEY door counted (`openDrawer`, `:163`), `keyDoorsOutsideHeader()`, "no push-to-talk under KEY_DISABLED" (`toHaveCount(0)`) | false pass (absences), spurious fail (door not found) | `expectTodayLoaded` (includes `data-key-read="settled"`) |
| 16 | K1 Today under KEY_DISABLED, `k-key.spec.ts:242` | `keyUiFindings()`; an absence | false pass | `expectTodayLoaded` for the Today screen |
| 17 | smoke "no KEY UI", `smoke.spec.ts:45` | `keyUiFindings()`; an absence (required under key-disabled) | false pass | `expectTodayLoaded` |
| 18 | L5 Money in, `l-quick-sale.spec.ts:363-364` | `main.innerText()` | spurious fail | `expectMoneyInLoaded` |

(Rows 10, 11 and 15 each cover several reads: H10 four screens, every I test and every K leg that opens Today.)

### AT-RISK, left open

| # | Step (file:line) | Read | Risk | Why not fixed here |
|---|---|---|---|---|
| O1 | K1 the nine other screens, `k-key.spec.ts:242` | `keyUiFindings()` and the paste box `count()` on Customers, Sales, Schedule, Money, Your page, Settings, New quote, New invoice, New booking | false pass | KEY UI waits on the KEY switch read, and only Today says when it has settled (`data-key-read`). A page's data being drawn does not prove it (separate read). Needs an app-side marker in the shell (for example `data-key-read` on the header), a separate app packet. |
| O2 | K1 "New quote" and "New booking" openers, `k-key.spec.ts:220`, `:229` | `if (await direct.count())` before the sheet is opened | false pass (the sheet's KEY UI is never looked at) | Same step as O1. A hard wait for the door would also turn "this screen has no such door" into a failure: a decision for the K1 owner. |
| O3 | K1 "Settings > KEY is not offered", `k-key.spec.ts:253` | `toHaveCount(0)` | false pass | Same as O1 (Settings draws its KEY entry only once the switch read says KEY is on). |
| O4 | A6 Get set up steps, `a-start-business.spec.ts:428-429` | `page.url()` and a "not found" heading `count()` per step link | false pass (a client-side bounce to Today or onboarding after the read is missed) | Seven destinations, each with its own loaded state; a bounce is a later navigation, so the honest wait is per destination (or `expect(page).not.toHaveURL` held for a window, which is a sleep). |
| O5 | A4 desktop hubs, `a-start-business.spec.ts:362` | `toHaveCount(0)` for Schedule on a products business | false pass | Before the business's settings are known the menu already hides Schedule (`lib/nav-config.ts hubsForSells(null)`), so the menu shows no difference to wait for. Needs an app marker. |
| O6 | A4 phone bottom bar, `a-start-business.spec.ts:351-355` | `evaluateAll` of the bar's names, `toEqual` five | spurious fail (before the settings are known the bar has no hub slots, `bottomBarFor(null)`) | A wait for five entries would be the assertion itself. |
| O7 | J5 a member's hubs, `j-team.spec.ts:343` (`menuNames`) | the menu's names, `toEqual` three hubs | spurious fail (unknown access hides nothing, D-276) | Same as O6: no marker for "the member's access has answered". |
| O8 | J8 removed member, `j-team.spec.ts:447`; J9 account menu, `:471`; L4 receipt, `l-quick-sale.spec.ts:337` | `body`/`main` text, presence only; `if (await accountMenu.count())` | spurious fail only | Fails loudly, never passes falsely; each needs its own screen's loaded marker. Left for a follow-up. |

G9 (`g-sell-online.spec.ts:807`, `door.all()` after `settle`) is the same class and is fixed on
`pkt/V1-SWP-STORE-FRAME-R2` (RND-E2E-G9-DESKTOP, option A). This branch does not touch G9;
`expectYourPageLoaded` reuses that fix's locator (Your page's doors inside `main`).

### SAFE

- **Guarded by a web-first wait for what is read** (navigation line, then the wait): `a-start-business.spec.ts`
  121-124, 254-257, 396-397, 441-442; `b-catalog.spec.ts` 324-326, 353-356, 403-406, 427-430, 553-556;
  `c-customer.spec.ts` 324-328, 334-336, 377-378 (then 388-390, read in up to three rounds until every seeded record
  shows: a presence, retried), 598-601 (`toBeInViewport` before `boundingBox`); `d-quote-deposit.spec.ts` 433-434,
  476-480; `e-invoice-paid.spec.ts` 412-417, 431-432, 585-588 (the invoice number visible before the Bank transfer
  branch), 598-602, 691-694; `f-bookings.spec.ts` 290-291; `g-sell-online.spec.ts` 736-739, 763-769, 782-784 (a
  presence before the absence); `h-money.spec.ts` 446-448, 477-479, 501-504, 568-575 (tabs visible before
  `allInnerTexts`); `j-team.spec.ts` 367-372 (the refusal waited for), 498-503; `k-key.spec.ts` 318-320, 339-342,
  352-356, 534-538; `l-quick-sale.spec.ts` 351-354; `accountant-box-keys.spec.ts` 17-20.
- **Retried:** every read inside `expect.poll` or `expect(...).toPass` (`a-start-business.spec.ts:316`,
  `b-catalog.spec.ts:430`, `d-quote-deposit.spec.ts:551`, `h-money.spec.ts:292`, `i-today.spec.ts:310`, `:373`);
  Money's door (`h-money.spec.ts:225` waits for the door before it counts it, JOURNEY-SPEC-RACES); J1's invite form
  (`j-team.spec.ts:128-140`, pressed until the field shows).
- **Either branch is accepted:** B and D `openNewQuote` (`b-catalog.spec.ts:214`, `d-quote-deposit.spec.ts:175`):
  Sales > Quotes' New Quote, else the header New menu's New quote; both end on a web-first wait for the sheet.
- **A defensive close:** the "Close chat" `count()` before a click (`f-bookings.spec.ts:670`, `i-today.spec.ts:193`,
  `j-team.spec.ts:464`, `l-quick-sale.spec.ts:152`, `smoke.spec.ts:64`): A9 and K2 assert the KEY drawer never opens
  by itself; a drawer that did open late would make the next click fail loudly, never pass.
- **The read waits for its element:** `coveredButtonFindings` (C1 `:200`, smoke `:53`) runs `locator.evaluate`, which
  waits for the element to be attached; what it reports is an overlay at that moment, not page data.
- **Retried navigation:** `g-sell-online.spec.ts:930` (the URL is annotated, then `toHaveURL`).

### Not in scope (another class)

Reads straight after an action that may or may not open a dialog (`if (await confirm.count()) await confirm.click()`
after Remove, Void, Accept, Delete: `b-catalog.spec.ts:339`, `:486`, `:547`; `c-customer.spec.ts:477-542`;
`d-quote-deposit.spec.ts:467`, `:585-605`; `e-invoice-paid.spec.ts:681`, `:697`; `g-sell-online.spec.ts:306-316`,
`:773`; `j-team.spec.ts:137`). They race the dialog, not the page's loading state. They were not censused here; a
follow-up can apply the same rule (wait for the dialog or for the action's own answer).

## Local proof

A private stack built from this branch's head (production standalone web build, real API with `NODE_ENV=test`,
`AI_DISABLED=1`, Postgres and Redis, a database of its own, dropped afterwards), variant ai-disabled, phone and
desktop.

- **Mechanism (throwaway probe, never committed).** With the browser CPU throttled 6x (as RND-E2E-G9-DESKTOP's probe
  did), each of Today, Money > Overview, Money in and `/book/<slug>` was opened three times per project and checked at
  the moment `settle(page, 1_000)` returned: in 8 of 24 openings the screen had not yet loaded (Today 3, Overview 2,
  Money in 2, `/book` 1). The readiness helper then waited, and passed, in all 24.
- **After the fix:** the affected tests (A8, B4, C6, C7, D3, D8, D9, F1, G1, G10, H3, H10, I1, I4, I5, I6, J4, J9, K2,
  L5 and the harness smoke, 44 runs): 42 pass. H10 fails on both projects, at `expectMoneyOverviewLoaded`.
- **H10 is a real false pass on main.** Money > Overview crashes for H10's tenant (one seeded expense): the error
  boundary "Something went wrong" replaces the page, with React error #31 ("object with keys {title, description,
  impact}") in the console. `financial-flow/page.tsx:812` renders each of the forecast's `recommendations` as a React
  child, and the forecast answer sends objects. On main H10 passes on both projects (run against the same stack:
  2 passed), because it reads the crash page and finds no invented figure on it. With the readiness wait it fails, as
  it should. This is an app defect, outside a test-side packet: a follow-up for the Money lane (render each
  recommendation's title and description, and a test that the overview renders a forecast with recommendations).

## Options

| Option | What | For | Against |
|---|---|---|---|
| **A. Per-step web-first waits for each screen's own loaded state (recommended, built)** | Before the read, `await expect(<the screen's loaded marker>).toBeVisible()` (and, where the screen draws a "Loading …" line, `toHaveCount(0)` on it once the page is drawn). Shared screens get a helper in `journey-helpers.ts`. | Waits for exactly the state the step reads. Bounded by the configured expect timeout; fails with a named message when the screen never loads. No assertion changes, no sleep. | One wait per screen; each needs the screen's marker (some screens have none, see Open). |
| B. A readiness signal in `settle()` | For example: after `networkidle`, wait until no `.animate-pulse` / "Loading" remains in `main`, or wait for the first API response and then `networkidle` again | One change covers every journey | No app-wide marker exists. `animate-pulse` is used in 142 web files, also for live indicators that never stop; `/book` loads with a spinner, Today with a "Loading…" line, Reports with "Generating…". Before hydration a page can show no loading state at all, so an "absence of loading" signal passes early. "First API read then `networkidle`" still resolves between sequential batches (the G9 trace: 800 ms quiet between `/identity/me` and the first batch). A wrong guess here would hide races in all 82 call sites at once. |
| C. A ratchet that flags one-shot reads after `settle()` | Extend `scripts/ci/journey-sleep-ratchet.spec.mjs`: a count of non-retrying reads within N lines of a `settle(` with no `expect(` between, held at a shrink-only ceiling | Stops new instances | Heuristic: of 277 such reads most are safe (after a web-first wait, inside `expect.poll`, on an element already waited for), so a line-window rule is noisy, and a ceiling does not tell a new safe read from a new risky one. |
| D. App-side readiness markers | A `data-*` attribute or `aria-busy` that each screen sets while its reads are out (Today already has `data-key-read`) | The only sound signal for screens whose loaded state looks like their loading state (K1's other screens, A4's menu, J5) | App changes, outside a test-side packet. |

## Recommendation and what was built

Option A, test-side only, on `pkt/FU-E2E-SETTLE-READINESS`:

- `journey-helpers.ts`: `expectTodayLoaded` (Needs you block drawn, its "Loading…" gone, `data-key-read="settled"`),
  `expectStorePageLoaded` (`/book/<slug>`'s level-1 heading: drawn only after the business, storefront and catalog
  reads, `book/[slug]/page.tsx:1127`), `expectMoneyOverviewLoaded` (the Cash Balance tile, drawn only after the
  overview reads, `financial-flow/page.tsx:650`), `expectMoneyInLoaded` (its Recent activity tab drawn, then
  "Loading payments…" gone, `payments/page.tsx:444`), `expectYourPageLoaded` (G9's doors inside `main`). Each is a
  web-first `expect` with the configured timeout; none is caught.
- The steps in the "fixed" table call them, or wait for their own marker, between the navigation and the read.
  `settle()` is unchanged.
- No assertion was removed, softened, made conditional, caught or retried; no expected value changed. Every wait is
  new, hard and bounded. J9's wait names the member's email, which the step then also checks softly: if My account
  does not show it, the step now stops there instead of recording it and reading the rest of the page.
- No fixed sleep: `scripts/ci/journey-sleep-ratchet.spec.mjs` passes with `SETTLE_CALLS_CEILING` and
  `WAIT_FOR_TIMEOUT_CEILING` unchanged.

Option C is not built: a heuristic ceiling would add noise without telling safe reads from risky ones. Option D is the
follow-up for the Open rows.

## Guard

`apps/web/src/__tests__/journey-specs-settle-readiness.test.ts` (vitest, no Playwright runtime):

- each readiness helper asserts with `expect(...)`, has no `.catch(`, no sleep, no `toPass`, no `expect.soft` and no
  timeout override, so a screen that never loads fails in it; `expectTodayLoaded` checks all three of its markers;
  `expectMoneyInLoaded` waits for the page before the absence;
- each fixed step: between its last `settle(`/`goto(`/`reload(`/`openMoney(` (or the start of its helper) and the read
  stands its wait, not caught (comments stripped, so a wait named only in a comment does not count); H10's four
  screens each have theirs.

RED on `cfe8e59af`: 26 of 27 cases fail (the 27th pins `settle()` unchanged). GREEN on this branch: 27 of 27.

## Open

- O1 to O3 (K1): an app packet to draw `data-key-read` in the shell (the header holds the KEY door on every screen),
  then K1 waits for it on each screen.
- O4 to O8: each needs its screen's loaded marker; O5 to O7 need a marker for "the business's settings / the member's
  access have answered" in the navigation.
- The action-then-dialog reads under "Not in scope".
- H10 now fails on the Money > Overview crash (`financial-flow/page.tsx:812` renders forecast recommendation objects as
  React children): an app follow-up in the Money lane. Until it lands, H10 is RED for a real reason.
