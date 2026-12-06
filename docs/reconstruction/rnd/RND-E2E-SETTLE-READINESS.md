# RND-E2E-SETTLE-READINESS: one-shot reads of page state right after `settle()` (journeys)

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Packet **FU-E2E-SETTLE-READINESS**, the
"Open" follow-up of RND-E2E-G9-DESKTOP (on `pkt/V1-SWP-STORE-FRAME-R2`). Read on 2026-12-05 at `origin/main`
`cfe8e59af`. Line numbers below are on that commit. Test-side only: no app file changes. No production system was
touched and no provider traffic was sent.

## Verdict

`settle()` is not a page-loaded signal, and 30 journey steps or helpers treat it as one: they count, read or branch
once on page state right after it (or right after a navigation) with no web-first wait for the state they read. 17 of
them can **pass falsely** (an absence read off the loading state, or a branch that skips the check it guards); the
other 13 can only **fail spuriously** (a presence read off the loading state). This packet adds a web-first wait for
the screen's own loaded state to 19 of them (11 false-pass, 8 spurious-fail), through five shared readiness helpers and
step-local waits, and pins each in a guard test. The other 11 (6 false-pass, 5 spurious-fail) need a loaded marker the
app does not draw, or a wait that would also be the step's assertion; they are listed under Open. (Round 1 of this
record counted 26: it bundled three steps into O8 as one, and missed L `pickItem` and the public-booking sweep's
Payment step; review round 2 found both.)

"Loaded" means the screen's reads have answered **without an error**: each helper waits for the loaded state and then
rejects the screen's own error state (see Recommendation). Two of the fixed false passes are live on main:

- H10 passes on a Money > Overview that has crashed (React error #31, see Local proof). With the wait H10 fails, as it
  should; the crash is being fixed separately as FU-WEB-MONEY-OVERVIEW-RECS-CRASH.
- I6 passes on a staff member's Today whose "Due this week" block shows "Could not load what is due: Insufficient
  permissions: operations requires read access (you have none)". With the wait (which rejects that error) I6 fails,
  as it should: I6 claims a staff member sees only tiles for their modules, and this tile is for a module the member
  has no access to. An app defect (Today draws Due this week without checking the member's operations scope,
  `command-center/page.tsx:443-450`), outside a test-side packet, being fixed as FU-WEB-TODAY-DUE-PERMISSION. I6
  stays red until that lands; nothing here is relaxed for it.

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
| 1 | A8 day one, `a-start-business.spec.ts:478` | Today's `main.innerText()`; every check is an absence (%, risks, red badge, "you owe 0") | false pass | `expectTodayLoaded` (all three reads answered, no error notice, KEY switch settled) |
| 2 | B4/B5 `listings()`, `b-catalog.spec.ts:460-461` | `count()` of the product on `/book/<slug>`; 1 and 0 asserted | false pass (the 0 after Remove from store), spurious fail (the 1) | `expectStorePageLoaded` (an h1 that is not an error, 404 or offline h1) |
| 3 | C6 raw labels, `c-customer.spec.ts:450` | each customer tab's `body.innerText()`; every check is an absence | false pass | the tab's header (`Jade <last>`) visible, then its "Loading …" line gone and no error notice (`role=alert`) in `main` |
| 4 | C7 trash, `c-customer.spec.ts:567` | `if (await contacts.count())` Contacts filter | branch skipped; the row wait then fails or reads the wrong list | Contacts filter or the trashed row visible |
| 5 | D `rowOf`, `d-quote-deposit.spec.ts:188` (D2, D3, D6, D8, D9) | `if (await structural.count())` | branch: the fallback locator, row actions then not found (spurious) | the row's text visible |
| 6 | F1 "Your page shares /book/<slug>", `f-bookings.spec.ts:301` | `if (await share.count())`, then `main` text, links and fields; "never /book/<business id>" is an absence | false pass (the absence), spurious fail (the presence) | `expectYourPageLoaded` (G9's doors in `main`) |
| 7 | G1 cards, `g-sell-online.spec.ts:465` | `cardTexts()` (an `evaluate`) | spurious fail | `expectStorePageLoaded` |
| 8 | G10 no unearned badge, `g-sell-online.spec.ts:907` | `body.innerText()`; an absence | false pass | `expectStorePageLoaded` (an h1 that is not an error, 404 or offline h1) |
| 9 | H3 Money in, `h-money.spec.ts:353-355` | `mainText()`, then `tabs.count()` | spurious fail; tabs not read | `expectMoneyInLoaded` (payments and claims reads answered), then a `recorded-payment-row` visible (the recorded payments are a read of their own with no loading line) |
| 10 | H10 no invented figures, `h-money.spec.ts:704` (4 screens) | `mainText()`; every check is an absence | false pass | Overview: `expectMoneyOverviewLoaded`; Expenses & bills: the seeded expense listed; the expense's page: its heading (the vendor); Reports: `expectReportsLoaded` (tabs drawn, "Generating your … report..." gone) |
| 11 | I `openToday`, `i-today.spec.ts:195-203` (every I test that opens Today) | its heading wait matches "Needs you" and "Today", which the loading state already draws; the stability loop can then settle on the loading state | false pass (I5 and I6 absences: I6's "no Pulse" holds on every loading Today, Pulse is drawn only with data), spurious fail (I1) | `expectTodayLoaded` first (the heading wait's `.catch` removed: the helper has already waited) |
| 12 | I4 Money > Overview, `i-today.spec.ts:425` | `main.innerText()` figures | spurious fail | `expectMoneyOverviewLoaded` (Cash Balance drawn, no "Some data failed to load:" banner) |
| 13 | J4 invite pending, `j-team.spec.ts:325` | `if (await membersTab.count())` | branch skipped; the row wait then fails | Members tab or the invite's row visible |
| 14 | J9 My account, `j-team.spec.ts:482-484` | `main.innerText()`; "not the business's profile" is an absence | false pass | the member's email visible ("Signed in as <email>") |
| 15 | K `openToday`, `k-key.spec.ts:191-194` (every K leg that starts on Today) | header KEY door counted (`openDrawer`, `:163`), `keyDoorsOutsideHeader()`, "no push-to-talk under KEY_DISABLED" (`toHaveCount(0)`) | false pass (absences), spurious fail (door not found) | `expectTodayLoaded` (includes `data-key-read="settled"`) |
| 16 | K1 Today under KEY_DISABLED, `k-key.spec.ts:242` | `keyUiFindings()`; an absence | false pass | `expectTodayLoaded` for the Today screen |
| 17 | smoke "no KEY UI", `smoke.spec.ts:45` | `keyUiFindings()`; an absence (required under key-disabled) | false pass | `expectTodayLoaded` |
| 18 | L5 Money in, `l-quick-sale.spec.ts:363-364` | `main.innerText()`; the 22.00 cash payment is a presence | spurious fail | `expectMoneyInLoaded`, then a `recorded-payment-row` visible (a quick sale's payment is listed among the recorded payments, `payments/page.tsx:833`) |
| 19 | L `pickItem`, `l-quick-sale.spec.ts:165` (L1, L2, L3, L4, L5, L7) | `if (await search.count())` on the quick-sale form while it says "Loading…" (`commerce/quick-sale/page.tsx:122`) | branch: the search is not filled, the item's row may then not be listed (spurious) | the search box or the item's row visible |
| 20 | D7 Sales, `d-quote-deposit.spec.ts:537-540` (on `16d4a9927`; classed "Retried" here at `:551` until FU-S3-03) | `main.innerText()` after an `expect.poll` for "a figure after Owed", its timeout swallowed by `.catch(() => {})` | spurious fail (revenue `TTD 0` against 400), and the owed check could pass off the browser's figure | the poll's predicate accepted the placeholder `TTD 0` and its timeout was swallowed, so it was never a wait for the loaded state (RND-SALES-KPI-STRIP-TRUTH 1.5). Fixed by FU-S3-03, not by this packet: `expectSalesFiguresLoaded` (the KPI strip's `data-state="loaded"`, the marker FU-S3-02 added, no tab skeleton left) and the strip read alone; D7's Today and Money > Overview reads wait with `expectTodayLoaded` and `expectMoneyOverviewLoaded` in place of the same poll |

(Rows 10, 11 and 15 each cover several reads: H10 four screens, every I test and every K leg that opens Today. Row 20
was added by FU-S3-03 after this census: the census had classed it "Retried".)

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
| O8 | J8 removed member, `j-team.spec.ts:447` | `body` text, presence only | spurious fail only | Fails loudly, never passes falsely; needs its screen's loaded marker. Left for a follow-up. |
| O9 | J9 account menu, `j-team.spec.ts:471` | `if (await accountMenu.count())` | spurious fail only | As O8. |
| O10 | L4 receipt, `l-quick-sale.spec.ts:337` | `main` text, presence only | spurious fail only | As O8. |
| O11 | Public booking sweep, "once the answer arrives", `sweep-public-booking-methods.spec.ts:206-207` | `paymentChoices(shop)` (a one-shot read) after `settle(shop, 500)`, `toEqual(["cash"])` | false pass (a Payment step that has not yet applied the released gateway answer still shows cash only, which is the expected value) | The step waits for every held read to be answered (`:204-205`), but nothing on the Payment step says the answer has been applied. A wait for `["cash"]` would be the assertion itself. Needs an app marker on the Payment step. |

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
- **Retried:** a read inside `expect.poll` or `expect(...).toPass` whose predicate rejects the loading and failed
  states (`a-start-business.spec.ts:316`, `i-today.spec.ts:310`, `:373`, and b-catalog's polls, at 169, 408, 419 and
  498 on `16d4a9927`: the `b-catalog.spec.ts:430` cited here before is not a poll; each polls for counts or rows that
  the loading state does not draw; also its multi-line polls at 292 (the photo's address stored, through the API,
  `""` rejected), 306 (the photo loaded, `complete` and a width above 0) and 537 (the line picker lists the kept
  product exactly once, which the loading picker does not)). **Rule (FU-S3-03): a poll counts as Retried only when its predicate rejects the
  loading and failed states.** A poll whose predicate a placeholder satisfies returns on the placeholder, and a poll
  whose timeout is caught is not a failing wait: neither is a wait for the loaded state. `d-quote-deposit.spec.ts:551`
  was listed here and was neither (row 20). H1 (`h-money.spec.ts:304-307`, cited here before at 292) has the same
  shape: it polls for a cash figure with `.catch(() => {})`. Money > Overview draws no tile while loading
  (`financial-flow/page.tsx:659`), so its loading half is safe, but on a failed read the Cash Balance tile draws `0`
  and the poll accepts it: a spurious failure only (the books hold 350), owned by FU-MONEY-TILES-REFUSED-ZERO.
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

Absences read off an **event log** the test collects (network calls or console errors), not off page state: G2's
"no call answers 404" (`g-sell-online.spec.ts:498-500`, the `calls` array after the product heading is visible) and
H8's "no page errors while switching report tabs" (`h-money.spec.ts:592`, the `errors` array). A late request or
error after the read is missed, so they can pass falsely, but no page marker bounds them: the honest bound is the
request itself (`waitForResponse` for the reads the step expects). Another class, left open (see Open).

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
  it should. This is an app defect, outside a test-side packet, being fixed separately as
  FU-WEB-MONEY-OVERVIEW-RECS-CRASH. Until it lands H10 is red on this branch for that reason; nothing here is loosened
  for it.
- **Round 2 (review fixes), a fresh database, ai-disabled, phone and desktop.** Smoke, A8, B4, C6, G1, G10, H3, I1,
  I4, I5, I6, K1 to K4 (K2b included), L1 to L5: 36 pass, 2 skip (K1 runs only under key-disabled), 4 fail:
  - I6 on both projects, at `expectTodayLoaded`'s "no Due this week error": the staff member's Today shows "Could not
    load what is due: Insufficient permissions: operations requires read access (you have none)". A real defect the
    stricter readiness exposes (see Verdict); before round 2 (no Due-this-week check) I6 passed on the same build.
  - L3 on both projects, at "the sale posted: 3 x 15" (ledger revenue 0). Not caused here: L3 fails identically with
    `l-quick-sale.spec.ts` at the merge base `cfe8e59af` on the same stack (2 failed). L3 reads the general ledger
    through the API and has no settle-class read; outside this packet.
- **Round 2, key-disabled** (API restarted with `KEY_DISABLED=1`): smoke, A8 and K1 to K4 on phone and desktop: 8 pass,
  6 skip (the KEY-on legs), 0 fail. K1 and smoke read "no KEY UI" only after `data-key-read="settled"`.
- **Guard mutations (round 2).** Each of these, made alone on this branch's code, fails the guard (1 failed, 29
  passed): `today-unavailable` dropped from `expectTodayLoaded`; the store's error-h1 exclusion dropped; a
  `.catch(() => undefined)` on A8's `expectTodayLoaded` call; `expectYourPageLoaded`'s doors widened to `/./`; the
  "Reading payment claims…" wait dropped; L5's `recorded-payment-row` wait dropped. Earlier (round 2, before this
  record's update): `.catch` on a helper call, the store h1 replaced by `body` visible, Cash Balance replaced by
  `locator("*")`; each failed the guard.
- **Guard mutations (round 3).** Each of these, made alone, fails the guard (1 failed, 47 passed): A8's wait wrapped
  as `try { await expectTodayLoaded(page); } catch {}`; smoke's wait wrapped as
  `expect(async () => { await expectTodayLoaded(page); }).toPass({ timeout: 1 }).then(() => {}, () => {})`; an
  early `if (…) return;` in `expectTodayLoaded`; the app's "Reading payment claims…" renamed in `payments/page.tsx`
  (a throwaway edit, reverted; no app change is committed). Round 3 changes no runtime wait except one added absence
  (below), so the stack was not rerun.
- **Guard mutations (round 4).** Each of these, made alone, fails the guard (1 failed, 47 passed): the `await` dropped
  from a wait in `expectTodayLoaded`; the `await` dropped from H3's and L5's `recorded-payment-row` waits and from
  C6's alert and header waits (four mutations, each alone; a reviewer also dropped C6's loading-line `await`, caught);
  smoke's wait wrapped in an un-awaited
  `test.step("wait", async () => { await expectTodayLoaded(page); })`; a `page && await expect(...)` short-circuit
  in `expectTodayLoaded`. Round 4 changes only the guard, so the stack was not rerun.
- **Guard mutations (round 5).** Each fails the guard alone (1 failed, 47 passed): M10, H3's pinned wait behind a comma
  (`await expect(main).toBeVisible(), expect(…recorded-payment-row…).toBeVisible()`); M11, C6's alert wait behind
  `||`; M13, an un-awaited `expect.poll(…)` in `expectTodayLoaded`; N8, a closure holding Overview's banner wait,
  fired un-awaited (`rest();`); N9, `.then(() => undefined, () => undefined)` on a Today wait; N11, L5's pinned wait
  nested after a comma inside another `await expect(`. Guard only; no stack run.
- **Guard mutations (round 6).** Each fails the guard alone (1 failed, 47 passed): the matcher deleted from each of six
  helper waits (`await expect(x, "msg");`): Today's Needs you `toBeVisible()`, its "Loading…", `today-unavailable`,
  the first `command-queue-unavailable` and "Checking what is due…" `toHaveCount(0)`, and Money in's "Loading
  payments…" `toHaveCount(0)`; an uncalled matcher (`….toBeVisible;`, correctness round 5's N13); an un-awaited
  `expect?.(…)` in `expectTodayLoaded` (N12); an object method shorthand (`{ async run() { await expect(…) } }`) fired
  un-awaited in `expectMoneyOverviewLoaded` (security round 5's N13). Guard only; no stack run.
- **Guard mutations (round 7).** Each, made alone, fails the guard: a matcher deleted together with its `;` (ASI) on
  each of seven helper waits, Today's Needs you, "Loading…", `today-unavailable`, first `command-queue-unavailable`,
  Refresh and "Checking what is due…", and Money in's "Loading payments…" (2 failed, 46 passed: the helper's
  matcher check and its marker pin); the same deletion on the step waits of H3, L5, C6's alert and pickItem (1 failed,
  47 passed each); a matcher swapped for `.toBeTruthy()` on Today's "Loading…" and on H3's row, and for
  `.toBeDefined()` on Money in's "Loading payments…" (1 failed, 47 passed each). Guard only; no stack run.
- **Guard mutations (round 8).** Each, made alone, fails the guard (1 failed, 47 passed): in `expectTodayLoaded`,
  two adjacent waits swapped, Needs you with "Loading…" (R1), "Loading…" with `today-unavailable` (R2), and
  "Checking what is due…" with "Could not load what is due" (R3), each of which would let the helper read before
  Today, or Due this week, had answered; and C6's loading regex narrowed in the spec alone from
  `/^Loading\b.*(\.\.\.|…)$/` to `/^Loading\b.*…$/` (T11), which would pass at once on the contact tabs that draw
  "Loading notes..." with three dots. The guard now orders those three pairs and pins C6's whole regex literal.
  Guard only; no stack run.
- **Guard mutations (round 9).** Each, made alone, fails the guard (1 failed, 47 passed): a helper wait moved to
  another receiver, `today-unavailable`, "Checking what is due…" and "Could not load what is due" scoped to
  `needsYou` (N1 to N3; the notice and the Due panel sit outside it, so each wait would pass on the error),
  `command-queue-unavailable` and the KEY-settled marker scoped to `needsYou`, the store page's heading waits on
  `page` instead of `shop`, Overview's failed-reads banner and Money in's claims line scoped to a tab panel; and
  the two Due waits moved above the Needs you wait (N4). Every helper wait's subject is now pinned from its
  receiver (`main.`, `needsYou.` or `shop.`), and the Due waits are ordered after Today is drawn. Guard only; no
  stack run.

## Options

| Option | What | For | Against |
|---|---|---|---|
| **A. Per-step web-first waits for each screen's own loaded state (recommended, built)** | Before the read, `await expect(<the screen's loaded marker>).toBeVisible()` (and, where the screen draws a "Loading …" line, `toHaveCount(0)` on it once the page is drawn). Shared screens get a helper in `journey-helpers.ts`. | Waits for exactly the state the step reads. Bounded by the configured expect timeout; fails with a named message when the screen never loads. No assertion changes, no sleep. | One wait per screen; each needs the screen's marker (some screens have none, see Open). |
| B. A readiness signal in `settle()` | For example: after `networkidle`, wait until no `.animate-pulse` / "Loading" remains in `main`, or wait for the first API response and then `networkidle` again | One change covers every journey | No app-wide marker exists. `animate-pulse` is used in 142 web files, also for live indicators that never stop; `/book` loads with a spinner, Today with a "Loading…" line, Reports with "Generating…". Before hydration a page can show no loading state at all, so an "absence of loading" signal passes early. "First API read then `networkidle`" still resolves between sequential batches (the G9 trace: 800 ms quiet between `/identity/me` and the first batch). A wrong guess here would hide races in all 82 call sites at once. |
| C. A ratchet that flags one-shot reads after `settle()` | Extend `scripts/ci/journey-sleep-ratchet.spec.mjs`: a count of non-retrying reads within N lines of a `settle(` with no `expect(` between, held at a shrink-only ceiling | Stops new instances | Heuristic: of 277 such reads most are safe (after a web-first wait, inside `expect.poll`, on an element already waited for), so a line-window rule is noisy, and a ceiling does not tell a new safe read from a new risky one. |
| D. App-side readiness markers | A `data-*` attribute or `aria-busy` that each screen sets while its reads are out (Today already has `data-key-read`) | The only sound signal for screens whose loaded state looks like their loading state (K1's other screens, A4's menu, J5) | App changes, outside a test-side packet. |

## Recommendation and what was built

Option A, test-side only, on `pkt/FU-E2E-SETTLE-READINESS`:

- `journey-helpers.ts`, each helper a positive wait for the loaded state, then the screen's error states absent:
  - `expectTodayLoaded`: the Needs you block drawn and its "Loading…" gone; no `today-unavailable` notice ("Today
    could not be loaded" / "No business selected"); the command queue's Refresh enabled (it is disabled while the
    queue's read is out, `components/command/command-queue-v2.tsx`) and no `command-queue-unavailable`; Due this week
    answered (no "Checking what is due…") without an error (no "Could not load what is due",
    `command-center/components/due-obligations-panel.tsx:107`); `data-key-read="settled"`.
  - `expectStorePageLoaded`: `/book/<slug>`'s level-1 heading (drawn only after the business, storefront and catalog
    reads, `book/[slug]/page.tsx:1127`), and no level-1 heading that is the error boundary's, the not-found page's or
    the offline notice's (`STORE_PAGE_NOT_LOADED`: "Something went wrong", "Page not found", "Temporarily
    unavailable"; `book/[slug]/error.tsx:57`, `book/[slug]/page.tsx:1153`, `:1167`).
  - `expectMoneyOverviewLoaded`: the Cash Balance tile (drawn only after the overview reads,
    `financial-flow/page.tsx:650`), and no "Some data failed to load:" banner (`:637`). Without the banner check a
    failed read would count as loaded: the tile then shows a cash balance of 0.
  - `expectMoneyInLoaded`: its Recent activity tab drawn, then "Loading payments…" (`payments/page.tsx:444`) and
    "Reading payment claims…" (`:722`) gone. The payments recorded by hand and quick sales are a read of their own
    with no loading line (`:821`, `:833`); a step that reads them waits for a `recorded-payment-row` (H3, L5).
  - `expectYourPageLoaded`: G9's doors (Share, Launch, Design, Preview) inside `main`.
  Each is a web-first `expect` with the configured timeout; none is caught.
- `expectTodayLoaded` checks for `command-queue-unavailable` before the Refresh wait as well as after it: on a queue
  error the app replaces Refresh with Retry, so the Refresh wait alone would fail without naming the cause.
- Known limits: C6 counts a tab as loaded when its loading line is gone and `main` has no `role=alert`. Only the
  contact header (`contact-unavailable`) and the timeline draw a `role=alert` on a failed read; the other contact tabs
  swallow a failed read silently (an empty tab), which C6 then reads as loaded. That is an app gap, follow-up
  FU-WEB-CONTACT-TAB-SILENT-ERRORS; until it lands C6's absences on those tabs can still pass on a failed read. `expectMoneyInLoaded` counts an in-page read error as loaded:
  a failed activity read is a toast and an empty list (`payments/page.tsx:172-177`), and a failed claims or recorded
  read draws "… could not be read" in place of its list (`:721`, `:819`), none of which the helper rejects. The
  steps that use it read presences (H3's payments, L5's 22.00), and H3 and L5 wait for a `recorded-payment-row`, so
  such an error fails them, never passes them.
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
  timeout override, no `return`, `if (`, `try`, `catch` or `.then(`, no `&&`, `||` or ternary (an early return, a
  condition, a short-circuit or a rejection handler cannot skip or swallow a wait), no nested function (`=>`,
  `function`, `async` or `class` after its signature: a closure or method fired un-awaited would float its waits),
  every `expect(`, `expect.poll(` and `expect?.(` in it is awaited (an un-awaited assertion floats, and the step's
  read then runs on whatever is drawn), and every `expect(…)` call in it, matched to its closing parenthesis
  (parentheses counted, not statements split), has a matcher called immediately after that parenthesis (`.to…(` or
  `.not.to…(`). So `await expect(x, "msg");` with its matcher deleted, `….toBeVisible;` uncalled, or a matcher
  deleted together with its `;` (ASI then joins the line to the next wait, which a `;` split read as one statement
  holding the next wait's matcher) asserts nothing and fails the guard; so a screen that never loads fails in it;
- each helper's markers and error exclusions are pinned, each to its own awaited `expect` call and its exact matcher
  (`waitAt`: the call whose arguments name the marker, awaited, with `.toHaveCount(0)` / `.toBeVisible()` /
  `.toBeAttached()` right after its closing parenthesis; a matcher swapped for `.toBeTruthy()` or `.toBeDefined()`,
  which passes at once, fails the pin): Today's eight, the store's h1 then its error-h1 exclusion
  (the `STORE_PAGE_NOT_LOADED` pattern is parsed and checked against the three notices), the Overview's tile then its
  banner, Money in's page then both loading lines, Your page's `main`, its doors pattern and its tab-or-button chain;
- Today's queue-error absence stands before its Refresh wait;
- each fixed step: between its last `settle(`/`goto(`/`reload(`/`openMoney(` (or the start of its helper) and the read
  stands its wait, and nothing in that stretch can swallow it: no `catch`, `try`, `toPass(` or `.then(` (`return` is
  allowed: B4's `listings()` returns its counts), and no un-awaited wrapper around the wait (an un-awaited
  `test.step(`, an async IIFE, a `void`ed call, `Promise.allSettled` or `race`), and every `expect(` and
  `expect.poll(` in it is awaited (`expect.soft(` is not matched, so L5's synchronous `expect.soft(text, …)` read is
  untouched), and every `expect(…)` call in it has a matcher called right after its closing parenthesis (the slice
  is cut at its last `;` for this, since it ends mid-statement at J9's and L5's `expect.soft(text, ` read; H10's
  slice is checked the same way) (comments stripped, so a wait named only in
  a comment does not count); H10's four screens each have theirs; C6 its header, loading-line and
  `role=alert` waits and H3 and L5 their `recorded-payment-row` wait, each pinned as `await expect(` with no `;` or
  `,` before the pinned locator (a comma or `||` cannot hide an un-awaited pinned wait), and these and the other
  inline waits (C7, D, J4, J9, pickItem) also anchored to their own awaited call and exact matcher (`waitAt`). The step slices are not held
  to a short-circuit ban (G1 and smoke use one legitimately);
- each marker the helpers wait on (and H3/L5's `recorded-payment-row`) is looked up in the app source that draws it:
  `command-center/today/today-blocks.tsx` (Needs you, "Loading…", `today-unavailable`), `command-center/page.tsx`
  (`command-queue-unavailable`, `data-key-read`), `components/command/command-queue-v2.tsx` (Refresh, disabled while
  loading), `command-center/components/due-obligations-panel.tsx` ("Checking what is due…", "Could not load what is
  due"), `book/[slug]/error.tsx` and `book/[slug]/page.tsx` (the three error h1s), `financial-flow/page.tsx` (Cash
  Balance, "Some data failed to load:"), `payments/page.tsx` (Recent activity, both loading lines,
  `recorded-payment-row`). Only the marker strings are pinned, so an app rename that would leave an absence check
  vacuous fails the guard, while the app fixes in flight (FU-WEB-MONEY-OVERVIEW-RECS-CRASH,
  FU-WEB-TODAY-DUE-PERMISSION) keep them.

RED on `cfe8e59af`: 29 of 48 cases fail; the 19 that pass are the `settle()` pin and the 18 app-marker lookups (the
app is unchanged). GREEN on this branch: 48 of 48.

Known limits of the guard. It is a source scan that catches the usual mistakes (a dropped wait, a `.catch`, a dropped
`await`, an early return); it does not stop deliberate sabotage. Open, by design:

- N3: it checks a helper's name, not where it comes from: a local no-op of the same name, an import from another
  module, or a swallowing wrapper defined outside the slice passes. (Possible close: check each pinned spec imports
  its helpers from `./journey-helpers` and does not declare them.)
- N4: a navigation that is not a boundary (`goBack`, `goForward`, a link click after the wait) re-navigates without
  restarting the slice.
- N5: an inline wait or a helper's error exclusion inverted (`.not.toBeVisible()` on the recorded row, or
  `.not.toHaveCount(0)` on a helper's error notice) still matches its pin; it fails loudly on a screen that loads
  normally. One softened to `expect.soft` still fails the test at its end, so it is not a false green.
- N6: a module-level `expect.configure({ soft: true })` alias used inside a helper is not seen by the awaited-expect
  check. (Possible close: ban `expect.configure` in `journey-helpers.ts`.)
- N7: false reds. `code()` strips whole-line `//` and block comments only, so a trailing `// try …` comment, or the
  words `try`, `catch` or `if (` inside a string in a slice or helper, fail the guard: loud, never hiding.
  Also loud false reds: `SHORT_CIRCUIT` fires on an optional parameter or type (`opts?: X`), a regex quantifier or a
  `?` ending a message string in a helper; the awaited-expect check fires on a deferred `const p = expect(…); await p`
  and on `await` followed by a line break or two spaces before `expect(` (Prettier emits neither); the floating-wrapper
  check fires on `return test.step(` and on any `fn(async () => …)` in a slice (`page.evaluate(async …)`,
  `.map(async …)`).
- N14: `code()`'s comment stripper is not string-aware: a `/*` inside a string opens a "comment" that runs to the next
  `*/`. G9's test title (`… /widgets/* …`) already makes it skip about 50 lines of `g-sell-online.spec.ts`,
  harmlessly (G1 and G10 lie outside that stretch). Hiding a floating wait this way also needs the pinned text planted
  in a string: deliberate.
- N15: `helper()` ends a helper at the next column-0 `export `, `const `, `function `, `async function ` or `// ──`
  line, so code past that point is not scanned. Loud in every case tried (later pins go missing), and code after the cut cannot un-await the waits
  before it.
- N17: matcher text planted inside a template literal (or other string) right after an `expect(…)`'s closing
  parenthesis is not told apart from a real matcher call: deliberate sabotage.
- N18: `const e = expect(x); await e.toBeVisible();` is a false red (the `expect(…)` has no matcher right after it).
  The specs do not use this form, and in helpers the awaited-expect check bans it anyway.
- N19: a wait whose subject appears twice in a helper is pinned by its first call only. The second
  `command-queue-unavailable` wait in `expectTodayLoaded` (after the Refresh wait) is therefore unpinned: swapping its
  matcher passes the guard. It is redundant at runtime, because a queue error replaces the component that owns the
  enabled Refresh button, so the Refresh wait before it already fails.
- N20: a `;` inside C6's wait message makes the guard fail although nothing is wrong (loud, not silent).
- N21: at step level, a wait re-scoped to another landmark (C6's loading or alert wait to a tab panel, H3's row to
  an `aside`) is not caught: step subjects are pinned by their locator, not their receiver. Left to
  FU-E2E-LINT-FLOATING-PROMISES with the other classes a regex guard cannot close.
- At step level an `if (`, `&&` or ternary around a wait is not banned (K1's `if (path === "/app/command-center")`,
  and G1's and smoke's short-circuits, are legitimate).
- R3: a named async arrow defined in a step and called without `await` (`const w = async () => { await
  expectTodayLoaded(page); }; w();`) is not caught.
- M12: `(0, expect)(…)` or another alias of `expect`, un-awaited, in a helper is not caught (with N6).
- N10: other step-level floating promises (`Promise.any`, an event handler, a named closure as in R3) are not caught.
- X8: an extra un-awaited helper call appended inside another helper is not caught (harmless: the pinned waits stay
  awaited).

The guard approximates with regexes what lint rules check exactly. Follow-up **FU-E2E-LINT-FLOATING-PROMISES**, the
real long-term close for this class. It works on the syntax tree, not on text:

- `@typescript-eslint/no-floating-promises` with type information on `apps/web/e2e` (an un-awaited wait, a closure or
  helper fired without `await`: R3, M12, N10, X8);
- `no-restricted-syntax` selectors for a bare `expect(...)` expression statement (no matcher) and for an uncalled
  matcher member (`expect(x).toBeVisible;`), which need no new dependency;
- if `eslint-plugin-playwright` is adopted: `missing-playwright-await`, `valid-expect` and
  `prefer-web-first-assertions` (a one-shot read where a retrying assertion belongs, and a non-web-first matcher such
  as `.toBeTruthy()` on a locator's state).

This round (7) is the last regex round. Further guard-evasion classes (the deliberate-sabotage forms above and any
new spelling of them) are out of scope for this packet; they are closed by FU-E2E-LINT-FLOATING-PROMISES, not by more
regexes in the guard.

## Open

- O1 to O3 (K1): an app packet to draw `data-key-read` in the shell (the header holds the KEY door on every screen),
  then K1 waits for it on each screen.
- O4 to O11: each needs its screen's loaded marker; O5 to O7 need a marker for "the business's settings / the member's
  access have answered" in the navigation; O11 a marker that the Payment step has applied the gateway answer.
- The action-then-dialog reads and the event-log absences (G2, H8) under "Not in scope".
- H10 now fails on the Money > Overview crash (`financial-flow/page.tsx:812` renders forecast recommendation objects as
  React children), being fixed as FU-WEB-MONEY-OVERVIEW-RECS-CRASH. Until it lands, H10 is red for a real reason.
- I6 now fails on a staff member's Today: Due this week is drawn for a member without operations access and shows its
  permission error. An app follow-up (draw Due this week only for a member who can read operations, or show nothing
  rather than the error), FU-WEB-TODAY-DUE-PERMISSION. Until it lands, I6 is red for a real reason; do not relax it.
- C6 on the contact tabs other than the header and timeline: FU-WEB-CONTACT-TAB-SILENT-ERRORS (see Known limits).
- FU-E2E-LINT-FLOATING-PROMISES: on `apps/web/e2e`, `@typescript-eslint/no-floating-promises` with type information,
  `no-restricted-syntax` selectors for a bare `expect(...)` statement and an uncalled matcher member, and, if
  `eslint-plugin-playwright` is adopted, `missing-playwright-await`, `valid-expect` and
  `prefer-web-first-assertions` (see the guard's known limits). Further guard-evasion classes are closed there.
- L3 (ledger revenue 0 after a quick sale) fails at the merge base too on a local stack; not a settle-class read,
  not investigated here.
- J9's wait names the member's email, which the step then also checks softly: if My account does not show it, the
  step now stops at the wait instead of recording it and reading the rest of the page.
