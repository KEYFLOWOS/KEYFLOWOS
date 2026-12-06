# RND-SALES-KPI-STRIP-TRUTH: Sales shows browser-computed zeros in place of the server's money figures

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-ups **FU-S3-02** (web, major:
truthfulness on money: D-339 and FAILURE-KIT's "never shown as zeros"; D-249 to D-252 for the one server rule) and its test half **FU-S3-03** (minor), proposed by the
step-3 sweep checkpoint (`docs/reconstruction/sweep-checkpoints/step-3.md` on `wave/v1-sweep-rerun-s3`, sections 4.5
and 5). Read on 2026-12-06 at `origin/main` `16d4a9927` (PR #519). Line numbers below are on that commit.

Local probes only: two throwaway jsdom tests in this worktree (deleted, not committed) that render the real strip, and
the real Sales page with its tabs stubbed, over a stubbed stats read. The private stack (web 3601, API 5601, database
`keyflow_rnd_s302`, Redis db 12) was not needed and not started: the server half of the refusal is already pinned by
`apps/server/test/money-totals-partial-payments.integration.test.ts` MT-07 (lines 803-827). No production system was
touched and no provider traffic was sent.

## 0. Verdict

- **Confirmed by reading and by probe.** The Sales KPI strip (`commerce-kpi-strip.tsx`) draws figures it computes in
  the browser from the invoices and quotes it is handed, under a different rule from the server's (PAID totals only as
  revenue), until its own server read answers. It keeps them for good when that read fails or is refused, because it
  stores the server's answer only when the answer carries data and never reads the error. Before the lists arrive
  those figures are `TTD 0`. So Sales says "Revenue TTD 0, Owed TTD 0" while loading, and permanently after a failed
  read, for a business that is owed money: a silent all-clear on receivables.
- **The refusal hypothesis holds.** `/app/commerce` has no member-level gate, and the strip is mounted for every
  member. A member without revenue read who opens the page by its address gets 403 on the stats read and on the lists;
  the strip then draws `TTD 0`, `TTD 0`, `—` and `0%` beside the raw refusal sentence, not the no-access state. The
  server is right (it returns no figure, MT-07); only the web draws zeros. No other business's data is shown.
- **A sibling on the same screen.** The header's "Revenue Pulse" chip (`commerce-header-right.tsx`, from
  `use-commerce-overview.ts:13-17`) is the same defect class: it sums PAID invoice totals in the browser, all time,
  under a tooltip that says "this month", and shows `TTD 0 collected` while loading, on failure, on refusal, and for a
  deposit-only book once loaded. The server already answers this month's received cash (`monthlyPaid`, `apps/server/src/modules/commerce/commerce-stats.service.ts:324`).
- **The tests accepted the placeholder.** Journey D7's Sales read waits for "a figure after Owed", and `TTD 0` is a
  figure. `sweep-deposit-totals` reads Sales after a fixed delay. RND-E2E-SETTLE-READINESS classed D7's read
  "Retried" (safe); that class was wrong for this read.
- **Recommendation.** One web packet, **FU-S3-02** (S): one stats read for the page through the FAILURE-KIT's
  `readState`, feeding the strip and the chip, with loading, failed and no-access states and a `data-state` loaded
  marker; no browser computation of these figures at all. Then **FU-S3-03** (XS): the journey and sweep wait for that
  marker, J6 gains Sales, and RND-E2E-SETTLE-READINESS is corrected.

## 1. Evidence

### 1.1 The strip (`apps/web/src/app/app/commerce/components/commerce-kpi-strip.tsx`)

| Lines | What it does | Consequence |
|---|---|---|
| 22-39 | `computeStats(invoices, quotes)`: revenue is the sum of `PAID` invoice totals; owed and overdue net payments (`invoiceRemainingOwed`, from FU-PENDING-OWED-WEB); conversion is accepted quotes over all quotes | a second rule for revenue, unlike the server's (deposits and part payments are revenue, D-249, D-250; SWP-INV-MONEY-TOTALS) |
| 80 | `serverStats` starts `null` | nothing says the read is pending |
| 82-89 | one effect reads `fetchCommerceStats(businessId)`; line 86: `if (!cancelled && res.data) setServerStats(res.data)` | a failed or refused answer (`data: null`) is ignored: no state change, no message. A failed re-read keeps the earlier answer; a refused one keeps the browser figures |
| 89 | the read re-runs when `invoices.length`, `quotes.length` or `products.length` changes | the read is re-sent after the lists load; until then the figures are the browser's |
| 91-104 | `stats` is the server's answer if there is one, else `clientStats` | browser figures stand in for the server's whenever the server has not answered |
| 106-132 | each tile is `formatCurrencyCompact(n, currency)`; Overdue is `—` when the count is 0; Conversion `${rate}%` | with empty lists: `TTD 0`, `TTD 0`, `—`, `0%` |
| 99, 122 | the Overdue tile shows a figure only when `invoiceStatusBreakdown.OVERDUE.count > 0` | wrong key even once answered (round 2, B1): the server's `overdueAmount` is the remaining balance of invoices past due **by status or by due date** (`commerce-stats.service.ts:161`), in the business currency; nothing on the server sets `OVERDUE` by itself (only the status PATCH reaches it). A SENT or part-paid invoice past its due date has `overdueAmount > 0` and an OVERDUE count of 0, so the tile reads `—` (reviewer probe: `overdueAmount: 300`, no OVERDUE status, gives `Overdue —`); an OVERDUE invoice in another currency gives the opposite, `TTD 0` as a figure. The Snapshot hero on the same screen counts overdue by date (`commerce-overview-tab.tsx:447`, `invoiceMoney`) |

`fetchCommerceStats` (`apps/web/src/lib/client.ts:10103-10106`) goes through client.ts `apiGet` (471-532), which on
any non-2xx answer returns `{ data: fallback ?? null, error: <server message or statusText> }` (509-517) and drops the
status. The FAILURE-KIT already reads such answers: `readState` (`lib/failure-kit.ts:150-159`) knows a
ModuleScopeGuard refusal by its exact sentence when the status is absent (`asGuardAnswer`, 88-94).

### 1.2 What the member sees (probe, real strip, stubbed stats read)

| Stats read | Lists handed to the strip | Strip text on main |
|---|---|---|
| pending | empty (the shell is still loading) | `Revenue TTD 0 · Owed TTD 0 · Overdue — · Conversion 0%` |
| pending | one PARTIALLY_PAID invoice, 1,000 with 400 paid | `Revenue TTD 0 · Owed TTD 600 · Overdue — · Conversion 0%` |
| failed (500 with words, or an empty error as HTTP/2 gives) | empty | `Revenue TTD 0 · Owed TTD 0 · Overdue — · Conversion 0%` |
| failed | the PARTIALLY_PAID invoice | `Revenue TTD 0 · Owed TTD 600 · …` (revenue wrong for good) |
| refused (revenue none) | empty | `Revenue TTD 0 · Owed TTD 0 · Overdue — · Conversion 0%` |
| answered: revenue 400, owed 600, conversion 50 | either | `Revenue TTD 400 · Owed TTD 600 · Overdue — · Conversion 50%` |

The strip text is concatenated by jsdom's `textContent` (`RevenueTTD 0OwedTTD 0…`); the rows above are spaced for
reading. The second row shows that even loaded browser figures are wrong under the server's rule (the 400 deposit is not
revenue to `computeStats`). Journey D7's observation (`REVENUE TTD 0 OWED TTD 0`, expected 400 and 600) is row 1: both
the lists and the stats read were still out when it read.

### 1.3 The refusal hypothesis, traced

1. **Server.** `GET /commerce/businesses/:b/stats` runs `AuthGuard, BusinessGuard, ModuleScopeGuard` with
   `@RequireModuleScope('revenue', 'read')` (`apps/server/src/modules/commerce/commerce-ai.controller.ts:39-45`). The
   lists the page reads need revenue read too (`commerce.controller.ts:321-322` products, `811-812` invoices,
   `1112-1113` quotes). MT-07 pins a 403 with no figure in the body, also from a warm cache. Correct; no change.
2. **Navigation.** The Sales hub needs revenue (`lib/nav-config.ts:216`), so a member known to have revenue none is not
   shown it (`canOpenModule`, 443-449; `useMemberModuleLevels`, `hooks/use-app-layout.ts:619`). That hides the door,
   not the page.
3. **The page.** There is no `commerce/layout.tsx` and `commerce/page.tsx` reads no member levels (its sibling
   `commerce/products/page.tsx:50-51` does). It mounts the strip unconditionally (`page.tsx:539-547`).
4. **The shell.** `use-commerce-shell.ts:92-95` sets `error` to the first list read's error, the raw guard sentence.
   `CommerceBanners` prints it in an amber line (`commerce-banners.tsx:39-44`) and the tab's `TabFrame` prints
   "Couldn't load this view" with the raw sentence (`tab-frame.tsx:48-63`).
5. **Probe of the page** (real page, real strip, banners and TabFrame; tab bodies stubbed; the shell stub answers the
   refusal as the real hook does): the page text reads, in order, the raw refusal, `Revenue TTD 0 Owed TTD 0 Overdue —
   Conversion 0%`, the tabs, and "Couldn't load this view" with the raw refusal. No `NoAccessState`, no "ask the owner".

So the hypothesis holds: the member sees zeros instead of the no-access state. The refusal is loud elsewhere on the page,
but the money tiles contradict it with an all-clear.

### 1.4 The header chip (same screen, same class)

`use-commerce-overview.ts:13-17` sums `Number(inv.total)` over `PAID` invoices, all time; `commerce-header-right.tsx`
shows it as "<figure> collected" (30-33) under the tooltip "Total payments collected this month across all invoices"
(21). It is drawn from `sm` widths up (desktop sweeps see it). Loading, failed and refused all read `TTD 0 collected`;
a deposit-only month reads `TTD 0 collected` when loaded. The server's stats already carry `monthlyPaid`, this month's
received cash net of refunds (`commerce-stats.service.ts:324`), which is close to what the tooltip promises, with three differences the chip's words must carry (round 2, N3): it is
net of refunds and can be below zero (comment at 323); the month starts at the server's local midnight on the 1st
(`new Date(y, m, 1)`, line 270), not in the business's time zone; and it is the business currency's bucket only (the
answer names it in `currency`, line 380), not "across all invoices".

### 1.5 The tests that accepted the placeholder (FU-S3-03)

- **D7, `apps/web/e2e/journeys/d-quote-deposit.spec.ts:529-546`** (the Sales entry is 523). After `settle(page, 2_000)`
  it polls `amountAfter(text, OWED) !== null` for up to 15 s (537-540), with `.catch(() => {})`, then reads `main` once
  and soft-checks owed 600 and revenue 400. `TTD 0` satisfies the predicate at once, so the poll returns on the
  placeholder; and a timeout is swallowed, so the poll is never a failing wait. The result is a spurious failure on
  revenue (0 against 400). The owed check can also pass off the browser's figure (row 2 of 1.2: the browser's 600 is
  right by coincidence), so it does not prove that the server's owed figure is shown.
- **`apps/web/e2e/sweep-deposit-totals.spec.ts:85-90, 123-133`.** `mainText` reads `main` once after `settle(page,
  2_000)`; in both full sweep runs on desktop it read only the header. Line 129 branches on that one read
  (`if (/outstanding revenue/i.test(text))`): a Snapshot still loading skips the hero checks, a false pass of those two
  checks. Line 131 checks `/TTD 400 collected/` against all of `main`, header included (round 2, B3): once the chip
  shows this month's received cash, a deposit taken this month makes the chip read `TTD 400 collected` too, so that
  check would pass on the chip whether or not the hero is drawn or right. The Collections step (135-146) waits for its
  card first and is fine.
- **RND-E2E-SETTLE-READINESS, "Retried" (`docs/reconstruction/rnd/RND-E2E-SETTLE-READINESS.md:123-124`)** lists
  `d-quote-deposit.spec.ts:551` (537-540 now) as safe because the read is inside `expect.poll`. A poll is a wait for
  the loaded state only when its predicate rejects the loading state; this one accepts it. Same shape, checked here:
  H1 (`h-money.spec.ts:304-307`; RND-E2E-SETTLE-READINESS cites it at its old line 292) polls for a cash figure with
  `.catch(() => {})`. Money > Overview draws no tile while loading (`financial-flow/page.tsx:659`), so H1's loading
  half is safe, but on a failed read the Cash Balance tile draws `0` (that is
  FU-MONEY-TILES-REFUSED-ZERO) and the poll accepts it: a spurious failure only (the books hold 350). The other
  "Retried" entries (`a-start-business.spec.ts:317`, `i-today.spec.ts:312`, `:375`, and b-catalog's polls now at 169, 408, 419, 498;
  the cited `b-catalog.spec.ts:430` is not a poll at this base) poll for
  counts or rows that the loading state does not draw, and stay safe.
- **J6 (`apps/web/e2e/journeys/j-team.spec.ts:352-387`)** checks "a refused screen says No access, never zeros" on
  Expenses and Settings > Team only (366-369). Its zero pattern (382) matches `TTD 0.00`, not the strip's compact
  `TTD 0` nor `0%`. Its member is invited with bookings and crm read only; the spec does not state that revenue is
  `none` for the modules left out.

### 1.6 Who reads the strip and the chip

| Consumer | Where | Effect of the fix |
|---|---|---|
| Sales page | `commerce/page.tsx:146` (overview hook), `:519` (chip), `:539-547` (strip) | the page owns one stats read and hands it to both |
| Unit: PO-W09 | `commerce/__tests__/pending-owed-web.test.tsx:281-292` renders the strip with `businessId={null}` and pins the browser fallback's owed `TTD 600` | the fallback is removed; PO-W09 is replaced (section 6) |
| Unit: PO-W15 | same file, 632-655, lists `commerce-kpi-strip.tsx` (637) among files that must import `OWED_STATUSES` | the strip no longer computes owed; its entry is replaced by a stronger static check (section 6) |
| Unit: eight page tests | `quotes-panel-mounted`, `sales-orders-tab`, `sales-products-door`, `gmail-connect-confirm`, `commerce-no-pipeline-tab`, `quote-for-customer-url`, `commerce-tab-follows-url`, `contact-send-quote-door` stub both components to `null`, and none stubs `@/lib/client` | **affected** (round 2, B2): the read moves into `page.tsx`, which they render. The reviewer's probe (one page-level effect calling the real `fetchCommerceStats`) failed 7 of 17 cases of `sales-orders-tab.test.tsx` on the act() console check, and `apiGet` warned that the `@/lib/api` stub has no `API_BASE`. Each file gains a `vi.mock` of the new hook (a fixed `loaded` answer); they enter FU-S3-02's scope |
| Snapshot hero | `commerce-overview-tab.tsx:93-125`, `:464` | gains a `data-testid` so FU-S3-03 can read it alone (round 2, B3); no change to what it shows |
| Journey D7 | `d-quote-deposit.spec.ts:523-546` | waits for the marker (FU-S3-03) |
| Sweep | `sweep-deposit-totals.spec.ts:123-133` | waits for the marker (FU-S3-03) |
| Journey J6 | `j-team.spec.ts:366-369` | gains Sales (FU-S3-03) |
| Layout | `components/ui/workspace-shell.tsx:174` (`metricStrip` slot) | none: the states keep the strip's grid and height |

Not consumers: `use-commerce-ai-hub.ts`, `insights/commerce-insights-tab.tsx` read the stats for themselves.
`billing/billing-panel.tsx:196-197` and `money/hooks/use-money-hub.ts:48-64` have the same "data used, error never
read" shape, but neither is mounted (the billing page redirects, as RND-B-TRUTHFUL-UI records, and `useMoneyHub` has no
importer); they are left to the census (section 7).

## 2. Root cause

- **Code.** The strip was written as "show something now, refine when the server answers": an optimistic fallback. For
  money that is the wrong default, because the fallback is a different rule and its empty case is a zero that reads as
  an answer. The effect never reads `res.error`, so failure and refusal are the same as "not yet". The chip is the same
  idea, older (it predates SWP-INV-MONEY-TOTALS and was never moved to the server figure).
- **Process.** FU-PENDING-OWED-WEB corrected the fallback's owed rule and pinned it (PO-W09), which made the fallback
  look sanctioned; no test ever looked at the strip before the server answers or after it fails. FAILURE-KIT adoption is
  screen by screen, and Sales was not one of the adopting screens. The journey's poll looked like a wait, and the
  readiness census counted it by its form (`expect.poll`) rather than by what its predicate accepts.

## 3. Prior art inside the repo

- **FAILURE-KIT** (`lib/failure-kit.ts`): `readState(res, { what })` gives `ok`, `no-access` (PR195's words) or
  `failed`, on either transport, with an empty error counted as a failure. `NoAccessState`
  (`components/ui/no-access-state.tsx`, title `No access - ask the owner`, `role="status"`, `data-state="no-access"`).
- **The same tile pattern, already built:** Expenses' `blockState` (`app/app/expenses/page.tsx:332-333`: `No access`,
  `Couldn't load`, `…`) with one `ReadState` per block, and the rule "nothing of an earlier read stays on screen behind
  a refusal or a failure" (`components/use-expenses-data.ts:221-226`). Money > Overview's newer tiles show `—` and "Not
  available" with no answer (`financial-flow/page.tsx:666-693`, M221).
- **Loaded markers for tests:** Today's `data-key-read` (`command-center/page.tsx:396`) and the journey helpers
  `expectTodayLoaded`, `expectMoneyOverviewLoaded`, `expectQuotesTabLoaded` (`e2e/journeys/journey-helpers.ts:991-1070`).
- **The server figure is already right and single-sourced:** SWP-INV-MONEY-TOTALS, D-249 to D-252, MT-01 to MT-20.
- **Related rows:** FU-MONEY-TILES-REFUSED-ZERO (todo, S, web: Money > Overview's older tiles show `TTD 0` on a refused
  or failed read). Same class, different screen; it can reuse the label helper this record proposes, and the two can
  ride one wave. FU-PENDING-OWED-WEB (`0a595a174`, `357c4f8b2`) last changed the strip's browser computation.

## 4. Prior art outside the repo

- **Loading and error are states, not data.** React's own guidance for data fetching treats pending and error as
  explicit states to render (react.dev, "Suspense" and "useEffect: fetching data"); TanStack Query's status model
  (`pending`, `error`, `success`) is the common shape. A default value standing in for an unanswered read is the
  anti-pattern both avoid.
- **Do not present an unknown as a value.** Nielsen Norman Group's "visibility of system status" heuristic, and GOV.UK
  Design System guidance on loading and errors: say that data is loading or could not be loaded; never show a figure
  that is not the system's answer.
- **Accessibility.** WCAG 2.2 SC 4.1.3 (Status Messages): a loading or failed state must be announced without moving
  focus (`role="status"`, `aria-busy`, `role="alert"` for a failure).
- **Access control on the client.** OWASP ASVS V4 (access control) and the OWASP Top 10 A01: the server enforces; the
  client must not misrepresent a denial. Showing zeros for a denied read is a misrepresentation, not a leak.

## 5. Options

| Option | What | Verdict |
|---|---|---|
| A. **Server figures only, through the kit, one read per page** | `useCommerceStatsRead` owns the read and its `ReadState`; the strip and the chip render from it; the strip shows `…` while loading, "Couldn't load" and a Retry on failure, `NoAccessState` on refusal; `data-state` says which | **Chosen.** Smallest truthful change; reuses the kit; one source (D-249 to D-252); one request instead of two readers |
| B. Keep a browser figure, but only once the lists have loaded, and through `invoiceMoney` (the hero's mirror) | the strip computes like the Snapshot hero until the server answers | Rejected: still a second rule (conversion, revenue window), still needs all three states, and a refused member's empty lists still give zeros |
| C. Hide the strip until the server answers | no placeholder | Rejected: a failure or a refusal would be silent (the strip just never appears), against FAILURE-KIT's "nothing fails silently" (and, by analogy, D-107 and D-135) |
| D. Gate the whole page on `useMemberModuleLevels` (revenue none) | a no-access page instead of reads | Not alone: unknown levels hide nothing (WOS-R1), so the strip still needs its own refused state. Worth doing as the page-level half (packet FU-SALES-REFUSED-PAGE below) |

## 6. Recommendation

### Packet FU-S3-02, web, S, major (blocking class: truthfulness on money, D-339)

**Scope (allowed):** `commerce/components/commerce-kpi-strip.tsx`, a new `commerce/hooks/use-commerce-stats-read.ts`,
`commerce/components/commerce-header-right.tsx`, `commerce/hooks/use-commerce-overview.ts` (the `revenuePulse` goes),
`commerce/page.tsx` (wiring only), `lib/failure-kit.ts` (one label helper), the Expenses page (adopts the helper, no
change in words), `lib/client.ts` (the `CommerceStats` type only: add the `currency` the server already answers),
`commerce/components/commerce-overview-tab.tsx` (a `data-testid="sales-revenue-hero"` on `RevenueHero`, nothing else),
the eight page tests in 1.6 (each stubs `useCommerceStatsRead`), `pending-owed-web.test.tsx` (PO-W09, PO-W15) and the
new tests below. **Not in scope:** the server, any other part of `lib/client.ts`, what the Snapshot hero computes, the
page-level refused state (next packet).

**Exact fix.**

1. `useCommerceStatsRead(businessId, refreshKey)` returns `{ read, stats, refreshing, retry }`, where `read` is
   `{ kind: "loading" }` or the kit's `ReadState`. It calls `fetchCommerceStats`, classifies the answer with
   `readState(res, { what: "the sales figures" })`, and keeps `stats` only on `ok`. A generation counter drops answers
   for an older read or another business; a change of `businessId` resets to `loading` with no stats. A re-read
   (`refreshKey` change, `retry`) keeps the last `ok` figures with `refreshing: true` while it is out; if it fails or is
   refused, the figures are dropped and the state is said (nothing of an earlier read stays behind a failure). No
   `businessId` is `loading`, never a figure. `refreshKey` is today's trigger, `${invoices.length}|${quotes.length}|
   ${products.length}`, so the strip re-reads after a new invoice. The server clears its 60 s stats cache on the
   CommerceService writes (section 8), so that re-read is current for writes made through those paths.
2. `CommerceKpiStrip` takes `{ read, stats, refreshing, onRetry }` and no lists; figures are formatted in the answer's
   own `currency` (the bucket they are in), not the shell's `businessCurrency`, which holds a default until the
   business is read (round 2, N7). `computeStats` and its
   imports (`OWED_STATUSES`, `invoiceRemainingOwed`, `safeInvoiceAmount`) are removed. The root carries
   `data-testid="commerce-kpi-strip"` and `data-state` = `loading` | `refreshing` | `loaded` | `failed` | `no-access`,
   and `aria-busy` while loading or refreshing.
   - `loading`: the four labelled tiles, each value `…` (the kit label), no digit anywhere; no score bar.
   - `failed`: the four tiles read `Couldn't load`, and one line under them, `role="alert"`, with the kit's message and a
     Retry button that calls `retry`.
   - `no-access`: `<NoAccessState variant="inline" message={read.message} />` in place of the tiles.
   - `loaded` / `refreshing`: the server's `totalRevenue`, `outstandingAmount`, `overdueAmount` and
     `quoteConversionRate`. Overdue keys on `overdueAmount` alone (round 2, B1): the figure when it is above 0, `None`
     when it is exactly 0, whatever the status counts say. The OVERDUE status count is not read: the server's figure
     is due-date based, like the Snapshot hero's, so the two agree. `—` is not used on a loaded strip.
3. `lib/failure-kit.ts` gains `readStateLabel(read: ReadState | { kind: "loading" }): string` returning `…`, `Couldn't
   load` or `No access` (lifted from Expenses' `blockState`, which then uses it; same words). FU-MONEY-TILES-REFUSED-ZERO
   can adopt it.
4. The header chip takes the same read. On `loaded` / `refreshing` it shows `monthlyPaid` in the answer's currency
   with its own words, **"received this month"** (never the bare "collected" the hero uses), and when `monthlyPaid` is
   below zero it says **"<figure> net refunds this month"** with the figure's absolute value, never a negative figure
   called received. Its tooltip becomes "Payments received this calendar month, less refunds, in <currency>." (no
   "across all invoices": other currencies are not in it; round 2, N3). Otherwise it is not drawn (the strip carries
   the state). The browser
   `revenuePulse` in `use-commerce-overview.ts` is removed.
5. `page.tsx` calls the hook once and passes the result to both.

**Tests first** (`apps/web/src/app/app/commerce/components/__tests__/commerce-kpi-strip-truth.test.tsx`, jsdom, the
real strip and hook over a stubbed `fetchCommerceStats`). Every state case reads each tile's value element on its own
(the tiles carry `data-testid="kpi-value"`) and asserts it has no digit; the failed state's alert carries the
server's words, which may hold digits, so the no-digit rule applies to the tiles, and the stubbed failure words in
the tests are digit-free (round 2, N8). Where the whole text is checked, the pattern is
`/[A-Z]{3}\s?0(?![\d.,k])|(?<!\d)0%/`, which needs no word boundary: jsdom's `textContent` joins the labels and
values with no space (`RevenueTTD 0Owed…`), and the round-1 pattern with `\b` matched nothing on main (round 2, N1).

| Id | Case | RED on main (from the probe) | GREEN |
|---|---|---|---|
| KST-01 | stats held pending; lists empty, then a PARTIALLY_PAID 1,000 / 400 paid | `TTD 0`, `TTD 0`, `0%`; then `TTD 600` from the browser | `data-state="loading"`, `aria-busy`, four labels, values `…`, no digit |
| KST-02 | stats answer 500 with words; and `error: ""` | browser figures kept for good | `data-state="failed"`, `Couldn't load` tiles, alert with "Couldn't load the sales figures", Retry re-reads |
| KST-03 | stats answer the guard sentence (`revenue requires read access (you have none)`), no status | `TTD 0`, `TTD 0`, `0%` | `data-state="no-access"`, `No access - ask the owner` and the kit's reason, no tile |
| KST-04 | stats answer BusinessGuard's `Unable to verify business access` (403) | browser figures | `failed`, not `no-access` (the kit's rule) |
| KST-05 | stats answer revenue 400, owed 600, conversion 50, while the lists say a PAID-only rule would give 0 | figures right, no marker | `data-state="loaded"`, `TTD 400`, `TTD 600`, `50%` (control on figures; RED on the marker) |
| KST-06 | answered, then a list length changes and the re-read fails | the old figures stay | `failed`, the old figures gone |
| KST-07 | answered, then a re-read held pending | old figures, no marker | the old figures, `data-state="refreshing"`, `aria-busy` |
| KST-08 | an answer for an older read arrives after a newer one | (main keeps the last effect's answer) | dropped; control |
| KST-09 | `businessId` null | browser figures (PO-W09's case) | `loading`, no digit. **Replaces PO-W09** |
| KST-10 | static: the strip imports none of `OWED_STATUSES`, `invoiceRemainingOwed`, `safeInvoiceAmount`, declares no `invoices` prop, declares no private owed-status `Set`, and has no `.status ===` filter (PO-W15's negative half kept, round 2, N4) | RED | GREEN. **Replaces the strip's PO-W15 entry**, which no longer applies (the strip computes no owed figure); the other twelve PO-W15 entries stay |
| KST-11 | the chip: answered `monthlyPaid` 400 for a deposit-only month; `monthlyPaid` -50; and pending, failed, refused | `TTD 0 collected` in all five | `TTD 400 received this month`; `TTD 50 net refunds this month` (no `-`); not drawn in the other three; the word `collected` never appears in the chip |
| KST-12 | page level (as the probe in 1.3): shell and stats refused | page text holds `TTD 0` at least twice (the probe stubbed the chip; with it rendered, jsdom ignores `hidden sm:flex` and the chip adds a third) | the page text has no `TTD 0` (N1's pattern) and holds `No access - ask the owner` |
| KST-14 | answered `overdueAmount: 300` with no `OVERDUE` in the status breakdown (a SENT invoice past due) | `Overdue —` | `TTD 300`, never `None` or `—` (round 2, B1) |
| KST-15 | answered with an `OVERDUE` count of 1 and `overdueAmount: 0` (the OVERDUE invoice is in another currency) | `TTD 0` shown as an overdue figure | `None` |
| KST-16 | answered in `currency: "USD"` while the page's `businessCurrency` is still the default | figures labelled with the page's currency | figures labelled `USD` (round 2, N7) |
| KST-13 | `readStateLabel` for each kind; Expenses' tiles unchanged | n/a (new helper) | same three words as Expenses today; Expenses' existing tests stay green |

Removing PO-W09 and the PO-W15 entry is not a weakened test: the computation they pinned is deleted, and KST-09 and
KST-10 are stricter (no browser figure at all). The packet's PR must say so in its review notes.

**Proof level.** Unit RED-before at the packet's base, GREEN at its head. Browser proof on a private stack at the
head: Playwright holds the stats response (`page.route`, then fulfil late) and the strip shows `loading` with no
`TTD 0`; aborts it and the strip shows `failed`; a STAFF member with revenue none opens `/app/commerce` and sees
`No access - ask the owner` in the strip. Two independent reviews (OWNER-DIR-V1-STANDING-001).

**Rulings to respect.** D-339 (truthfulness blocks at every round), D-249 to D-252 (one server rule for revenue and
owed; D-107 and D-135 are runway-alarm rulings and are cited only by analogy, round 2, N10), D-57 (revenue figures need revenue read), FAILURE-KIT's "no access is never shown as
zeros", D-388 (a general helper, not a Sales special case).

### Packet FU-S3-03, web (e2e and docs), XS, minor, after FU-S3-02

1. `expectSalesFiguresLoaded(page)` in `journey-helpers.ts`: the strip is visible, its `data-state` becomes `loaded`
   (failing with the state it shows, so `failed` and `no-access` are named), and no `TabFrame` "Loading" status is left
   in `main`.
2. D7: the Sales entry calls it after `goto`; the placeholder-accepting poll and its `.catch` go for Sales. Today and
   Money > Overview use `expectTodayLoaded` and `expectMoneyOverviewLoaded` in place of the same poll (both exist).
3. `sweep-deposit-totals.spec.ts`: the Sales step waits with the helper instead of `settle(page, 2_000)`; the hero checks
   at 129-132 become unconditional (the Snapshot always draws the hero once loaded, `commerce-overview-tab.tsx:464`)
   and read **only the hero element** (`getByTestId("sales-revenue-hero")`, added by FU-S3-02), not `main`, so the
   chip's figure cannot satisfy them (round 2, B3). The strip's Revenue and Owed checks read the strip element
   (`commerce-kpi-strip`). A check is added that the chip, where drawn, says `received this month` and not
   `collected`. D7 reads the strip element for Sales in the same way, so its `IN` pattern (which contains `collected`)
   cannot meet the hero's or the chip's words.
4. J6: add `["Sales", "/app/commerce"]`; widen its zero pattern to the compact form (`TTD 0` not followed by a digit,
   `.`, `,` or `k`) and to `0%` (round 2, N9); and before the screens, assert through the API that the J6 member's
   revenue level is `none` (its `my-access` answer), so the step cannot pass for a member who was given revenue read
   by default.
5. `RND-E2E-SETTLE-READINESS.md`: move D7's Sales read from "Retried" to "AT-RISK, fixed" (cause: the predicate accepts
   the placeholder and the timeout is swallowed; fixed by FU-S3-03); add the rule "a poll counts as Retried only when its
   predicate rejects the loading and failed states"; note H1 (`h-money.spec.ts:304-307`, cited there at
   292) as the same shape, spurious failure only, owned by FU-MONEY-TILES-REFUSED-ZERO; correct its `b-catalog.spec.ts:430`
   citation (not a poll at this base).

The browser proof reads a tenant whose stats were not read in the previous minute, so no cached answer from before the
seed is in play (section 8).

RED: with the stats response held 16 s on a private stack, D7's Sales step on main reads `TTD 0` and fails on figures
(or passes owed off the browser's 600); with FU-S3-03 it waits and reads 600 and 400. With the response aborted, the step
fails with "the strip says failed", not with a wrong figure.

### Packet FU-SALES-REFUSED-PAGE, web, XS, minor (proposed id; may ride the same wave)

The page-level half of 1.3: `use-commerce-shell` keeps each list read's `ReadState`; `CommerceBanners` and `TabFrame`
say a refusal through `NoAccessState` and a failure through the kit's words instead of the raw sentence; when
`useMemberModuleLevels()` says revenue `none`, the page shows `NoAccessState` and sends no revenue reads (unknown hides
nothing). RED and GREEN per path (round 2, N6):

- **Levels known `none`:** RED, the page text holds the raw `Insufficient permissions: …` twice (banner and tab); GREEN,
  one `NoAccessState` for the page, no strip, no revenue request sent, the raw sentence at most once (as the kit's
  reason, which appends the server's words).
- **Levels unknown (not answered, or the read failed), reads refused:** RED, as above plus the strip's zeros; GREEN,
  exactly one `NoAccessState` on screen: the banner and the tab defer to the strip's (or the page shows one and the
  strip and banner say nothing), never three copies of the reason. The test counts `[data-state="no-access"]` = 1.

## 7. Guard

- KST-01 to KST-13 pin the three states, the marker and the absence of a browser figure on this screen.
- J6 with Sales (FU-S3-03) pins it in the browser for a refused member.
- The readiness rule added to RND-E2E-SETTLE-READINESS stops a poll that accepts a placeholder from being counted safe.
- For the class, a rule for TRUTHFUL-UI-CENSUS (RND-B, packet 1; not built yet): **T7, an api read whose `.data` is
  used and whose `.error` is never read in the same function** (report-only first, like T4 and T5). The archetype is
  `commerce-kpi-strip.tsx:85-86`; the census would also list `billing-panel.tsx:196-197` and `use-money-hub.ts:52-64`
  (unmounted today).

## 8. Risks

- **A failure is now visible where a figure used to be.** Intended; a transient failure shows "Couldn't load" with
  Retry rather than an all-clear.
- **Flicker on re-reads.** Avoided by keeping the last server figures while a re-read is out (`refreshing`).
- **Two sources on the Snapshot.** The strip (server) and the Snapshot hero (browser mirror, `invoiceMoney`) both say
  what is owed. Both follow the same rule, but can briefly differ after a change. Left as an open question.
- **The refusal is recognised by the guard's exact sentence** (client.ts drops the status). If the server's sentence
  changes, a refusal falls to `failed`: still no zero, only less kind words. The kit already pins the sentence.
- **Test churn.** PO-W09 and one PO-W15 entry are replaced, and the eight page tests gain a hook stub; reviewers must
  see the reason (section 6).
- **"Loaded" is the server's answer, which is cached for 60 s** (`commerce-stats.service.ts:209-213`). Round 2's N2 said
  only the AI command path clears it; the code says otherwise: `commerce.service.ts` clears it (as `statsCache`, the
  same service, injected at 567) on its invoice and payment writes, among them `createInvoice` (1233),
  `updateInvoiceStatus` (2952), `convertQuoteToInvoice` (3839), `recordPayment` (4220), `markPaymentRefunded` (4840) and
  `updateInvoice` (5648). The residual risk is real but narrower: services outside `CommerceService` that write invoice
  or payment rows hold no reference to the stats service (`payments/payments.service.ts`,
  `commerce/payment-evidence.service.ts`, `commerce/invoice-workflow.service.ts`, `commerce/recurring-invoice.service.ts`,
  `site/store-order.service.ts`, `marketplace/commerce-integration.service.ts`, `trash/trash.controller.ts`,
  `key-cortex/key-cortex-actions.service.ts`); unless a given path routes through `CommerceService`, a write there
  leaves the cached answer standing for up to a minute, and the strip (server) can then disagree with the Snapshot hero
  (browser mirror) after such a write. Proposed server follow-up **FU-COMMERCE-STATS-CACHE-WRITERS** (server lane,
  Antigravity; S): census every invoice and payment writer, clear the stats cache on each that does not route through
  `CommerceService`, with an integration test per writer (read stats, write through that path, read again within the
  TTL, expect the new figure).
- **`monthlyPaid` semantics** (round 2, N3). Net of refunds (can be below zero), month start at the server's local
  midnight, business currency only. The chip's words in section 6 step 4 carry all three ("received this month",
  "net refunds this month" for a negative month, "less refunds, in <currency>"). The month boundary in the business's
  own time zone is a server matter and belongs with FU-COMMERCE-STATS-CACHE-WRITERS or its own row (same lane): until
  then, around the 1st the chip can count a payment in the month the server's clock is in.

## 9. Open questions (reviewer defaults; nothing for the owner)

1. Fold FU-SALES-REFUSED-PAGE into FU-S3-02? Default: separate XS packet in the same wave, to keep FU-S3-02's review on
   the money figures.
2. The chip when there is no answer: hidden, or `—`? Default: hidden; the strip says the state.
3. Settled in round 2 (B1): Overdue keys on `overdueAmount`; `None` only when it is exactly 0; `—` is not used on a
   loaded strip. No longer open.
4. Should the Snapshot hero read the server's stats too? Default: not in this packet; raise a follow-up only if the two
   are seen to differ.

## Round 2 (correctness review of `4bce43d30`, CHANGES_REQUESTED)

| Finding | How it was handled |
|---|---|
| B1, Overdue keyed on the OVERDUE status count | Accepted. 1.1 gains the row (strip 99, 122; server `overdueAmount` is due-date based, `commerce-stats.service.ts:161`; nothing sets OVERDUE by itself). Fix step 2 keys the tile on `overdueAmount` (figure above 0, `None` at exactly 0, status count not read), consistent with the Snapshot hero. Open question 3 closed. KST-14 (300 past due, no OVERDUE status, shows `TTD 300`) and KST-15 (OVERDUE count with `overdueAmount` 0 shows `None`) added |
| B2, the eight page tests are affected | Accepted. 1.6 now marks them affected (the read moves into `page.tsx`; the reviewer's probe failed 7 of 17 `sales-orders-tab` cases). FU-S3-02's scope lists them; each stubs `useCommerceStatsRead` |
| B3, the sweep's hero check could pass on the chip | Accepted. The hero gains `data-testid="sales-revenue-hero"` (FU-S3-02 scope); FU-S3-03 reads the hero and the strip by element, never `main`; the chip's words are "received this month" (never "collected"), checked in KST-11 and in the sweep |
| N1, zero regex vs jsdom text joining | Accepted. Tiles are read per element for the no-digit rule; the whole-text pattern is `/[A-Z]{3}\s?0(?![\d.,k])|(?<!\d)0%/`, with no `\b` |
| N2, stats cache cleared only by the AI path | Checked and corrected: `CommerceService` clears it on its invoice and payment writes (lines in section 8). Recorded the narrower residual (writers outside `CommerceService`) as a risk and proposed **FU-COMMERCE-STATS-CACHE-WRITERS** (server, Antigravity). FU-S3-03's browser proof uses a tenant not read in the last minute. Step 1's "follows a new invoice" now says which writes that holds for |
| N3, `monthlyPaid` semantics | Accepted. 1.4 states them; the chip says "received this month", "net refunds this month" for a negative month (no negative figure called received), tooltip "this calendar month, less refunds, in <currency>"; the time-zone month start is a server item (section 8); KST-11 covers the negative month |
| N4, KST-10 dropped PO-W15's negative half | Accepted. KST-10 also forbids a private owed-status Set and a `.status ===` filter |
| N5, slips | Accepted. H3 corrected to H1 (304-307; 292 in the settle record); `b-catalog.spec.ts:430` noted as not a poll at this base, with the real poll lines; KST-12 RED says "at least twice" and explains the third (the chip, stubbed in the probe) |
| N6, FU-SALES-REFUSED-PAGE GREEN only on the known-none path | Accepted. RED/GREEN stated per path; on the unknown path exactly one `NoAccessState` |
| N7, currency | Accepted. Figures use the answer's `currency`; the `CommerceStats` type gains it (scope); KST-16 |
| N8, digits in the failed alert | Accepted. The no-digit rule applies to the tiles; the stubbed failure words are digit-free |
| N9, J6 | Accepted. J6 also rejects `0%` and asserts the member's revenue level is `none` before the screens |
| N10, D-107 / D-135 citations | Accepted. The header and the rulings line cite D-339 and FAILURE-KIT for the classification; D-107 and D-135 only by analogy (option C's wording kept as "never silent" by analogy) |

