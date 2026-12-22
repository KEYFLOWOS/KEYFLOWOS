# RND-REPORTS-ZONED-RANGE: report ranges read as UTC days (journey H1), and a one-read share link (journey F1)

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Cluster `RND-REPORTS-ZONED-RANGE`. Follow-ups:
FU-REPORTS-ZONED-RANGE-SERVER and FU-E2E-H1-F1-REGRESSION (built), FU-REPORTS-ASOF-ZONED and FU-EXPENSE-DATE-UTC-MIDNIGHT
(same class, R&D still needed for their own fixes). Read on 2026-12-05 against `origin/main` `004acce85`. **Traced, not
run** in this record: the root cause and fix come from the Claude lane's investigation posted on #273 comment 7436175930,
and the code lines below were read at `004acce85`. The live failures are e2e-live run 47450606132 at main `4fb162609`
(jobs 145451093268 ai-disabled and 145451093649 key-disabled). Keep this record current on the packet branches
(`pkt/V1-FU-REPORTS-ZONED-RANGE-SERVER`, `pkt/V1-FU-E2E-H1-F1-REGRESSION`) as the packets change; each packet's review
checks it.

## 0. Summary

- **H1 is not a regression.** Money > Overview's "this month's profit" is compared with the P&L report
  (`h-money.spec.ts`, the "This month's profit, as the P&L" assertion). The reports controller reads a date-only
  `from`/`to` as 00:00 UTC, so the two figures disagree whenever the run reaches H1 after 00:00 UTC while the
  business's zone is still on the previous day (from 00:00 UTC until midnight in the business zone: up to 04:00 UTC
  for UTC-4). In run 47375787172 H1 passed, outside that window; in run 47450606132 H1 failed, inside it; in run
  47506069894 at main `004acce85` (started 09:47 UTC; the run failed on other steps) H1 passed again.
- **F1 is a test race.** The step reads the store's share link once, after a fixed settle, before the link has
  rendered; on the desktop project of one job it read too early.
- **Fix:** server, the reports controller reads a date-only range as the business-zone day (FU-REPORTS-ZONED-RANGE-SERVER,
  server lane under D-408); web e2e, F1 waits for the slug link with its final assertions unchanged, and H1 adds a
  today-range P&L check that stays red until the server fix merges (FU-E2E-H1-F1-REGRESSION, Claude lane).

## 1. Evidence

### 1.1 H1, the reports range

- `apps/server/src/modules/reports/reports.controller.ts:18-26` `parseRange` does `new Date(start)` and `new Date(end)`.
  A date-only ISO string (`2026-12-05`) is parsed as 00:00 UTC of that day (ECMAScript date-only form).
- `pickRange` (`:33-34`) feeds it for every range report: the handlers at about lines 82 (pnl), 101 (cashflow), 137,
  192 and 214 (tax summary, revenue by, expense by; #273 7436175930 lists these five).
- Effect for a business in a negative-offset zone such as America/Port_of_Spain (UTC-4): `to=D` ends at the start of
  day D in UTC, which is 20:00 on D-1 in the business's zone, so day D is dropped; `from=D` starts at 20:00 on D-1, so
  the end of D-1 is taken in. Adjacent ranges overlap and the end day is lost.
- The journey's ledger figure reads `/reports/pnl?from=<first of month>&to=<tomorrow's local day>` (`h-money.spec.ts:194`,
  `localDay(new Date(Date.now() + 86_400_000))`);
  per #273 7436175930 the two figures agree only while UTC and the business's zone are on the same calendar day (at
  run 47450606132 the Overview showed 100 and the P&L read -400).

### 1.2 F1, the share link

- `apps/web/e2e/journeys/f-bookings.spec.ts` step "Your page shares /book/<slug>, never the business id": after
  `page.goto("/app/store")` and `settle(page, 1_500)` the step reads the page once. In run 47450606132 it failed only
  on the desktop project of the ai-disabled job ("Your page offers /book/<slug>": expected true, received false); the
  phone project and the key-disabled job passed. A read before the link renders gives exactly that.

## 2. Root cause, and the process that let it through

- **H1.** The plan's rule for a date-only range is the business-zone day (BUG-029 in SWP-FIN-LEDGER;
  FU-LEDGER-ZONED-FROM for the `from` side). The general ledger was brought in line with it
  (`ledger-balance.service.ts:168` `beginOfZonedDay`, `:183` `endOfZonedDay`; `finance.controller.ts` about line 270).
  The reports controller was never brought in line: no packet named it.
- **Process.**
  1. The journey passed only because runs reached H1 outside the window from 00:00 UTC to midnight in the business
     zone, so a green H1 proved nothing about the zone boundary.
  2. No test runs the reports controller across a zone boundary (a clock past UTC midnight with the business still on
     the previous day).
  3. e2e-live is outside the CI verdict (JOURNEYS-RED-ROOT-CAUSE-2026-12-02; ledger row JOURNEYS-GREEN), so a red
     live journey does not stop a merge.
  4. F1: the step reads once after a fixed settle instead of waiting with an auto-retrying assertion; journey specs
     were already corrected for this class elsewhere (JOURNEY-SPEC-RACES) but F1's share step was not.

## 3. Prior art

- **Inside the repo.** `beginOfZonedDay` and `endOfZonedDay` (`ledger-balance.service.ts`), already used by the general
  ledger with a `lte` reader; the expenses service's calendar-date validation (`isValidCalendarYmd`,
  `expenses.service.ts` about line 147) for refusing impossible days; JOURNEY-SPEC-RACES for polling in journey
  specs (`expect.poll`, `waitFor`).
- **Outside the repo.** A calendar date and an instant are different types (ISO 8601; RFC 3339 section 5.6; the
  TC39 Temporal proposal's `PlainDate` versus `Instant`, https://tc39.es/proposal-temporal/docs/). A date-only
  string parsed by `Date` is UTC midnight (MDN, `Date.parse`,
  https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/parse). Playwright's
  web-first assertions retry until the condition holds instead of reading once
  (https://playwright.dev/docs/test-assertions).

## 4. Options

1. **Convert in the controller (recommended).** In `parseRange`/`pickRange`, a date-only `from` becomes
   `beginOfZonedDay(from, business tz)` and a date-only `to` becomes `endOfZonedDay(to, tz) - 1 ms` (the readers use
   `lte`); timestamps keep their instant. Small, reuses the ledger's helpers, one file plus its test.
2. **Convert in each report service.** Same result, five places to keep in step; rejected.
3. **Leave the server and make the web send instants.** Every caller (web, KEY tools, exports) would have to know the
   zone; rejected.

For F1: wait for the slug link with an auto-retrying locator before the read, keeping the final assertions unchanged
(no weakening), against the alternative of a longer fixed settle (still racy; rejected).

## 5. Recommendation

- **FU-REPORTS-ZONED-RANGE-SERVER** (server, S, P0 ledger priority; server lane under D-408). RED:
  `apps/server/test/reports-zoned-range.integration.test.ts` (on `pkt/V1-FU-REPORTS-ZONED-RANGE-SERVER` at
  `44e22b4d2`, fixture prefix `v66r_`): two zones, adjacent ranges summing to the whole, cash basis and cash flow,
  `startDate`/`endDate`, the timestamp case, 400s, 9999-12-31 and tenancy. GREEN: option 1, plus a clamp at
  9999-12-31, a 400 for a day not on the calendar, and CSV/PDF file names that use the requested days. Proof: the
  integration test on Postgres and the whole server unit suite at the head; two lens reviews. Respects BUG-029 and
  FU-LEDGER-ZONED-FROM; no schema change.
- **FU-E2E-H1-F1-REGRESSION** (web e2e, S, P0). On `pkt/V1-FU-E2E-H1-F1-REGRESSION` at `c2ec4a983`: F1 waits for the
  slug link before reading, final assertions unchanged; H1 adds a today-range P&L check that stays red until the
  server fix merges. It waves after FU-REPORTS-ZONED-RANGE-SERVER.

## 6. Guard

- **Zone boundary test.** The range readers (pnl, cashflow, tax summary, revenue by, expense by) run in a test whose
  clock is past 00:00 UTC while a negative-offset business zone is still on the previous day; the RED test above is
  its first instance and stays in the suite.
- **Date-only parse census.** A census of every place in `apps/server` that turns a date-only string into a `Date`
  (`new Date(<date-only>)`, `Date.parse`), each either converted through the zoned helpers or listed with a reason.
  The two follow-ups of this cluster are members of the class it would find: FU-REPORTS-ASOF-ZONED (a date-only
  `asOf` on the balance sheet and AR/AP aging, `reports.controller.ts` about lines 110-170) and
  FU-EXPENSE-DATE-UTC-MIDNIGHT (expenses and bills stored at 00:00 UTC of their calendar day read as the previous day
  in a zoned read, `expenses.service.ts:150-155`). The census is not built by this cluster's two packets; it is
  proposed here and needs its own row.
- **Journey specs poll.** A journey step reads async-rendered content with an auto-retrying assertion or
  `expect.poll`, never once after a fixed settle (the JOURNEY-SPEC-RACES rule, applied to F1).

## 7. Owner question

None. The plan already rules the date-only range (BUG-029); the lane split is D-408.

## 8. Implementation record (V1-FU-REPORTS-ZONED-RANGE-SERVER)

- **Implemented on branch `fix/v1-fu-reports-zoned-range-server`** (based on `origin/main@525e25376a`):
  - `apps/server/src/modules/reports/reports.controller.ts`: `parseZonedRange` + `ReportsController.pickRange` now resolve date-only `from`/`to`/`startDate`/`endDate` in the business's configured timezone via `beginOfZonedDay` and `endOfZonedDay - 1 ms` (clamped at `9999-12-31T23:59:59.999Z`), reject impossible calendar dates (`2026-02-31`, `2026-02-30`) with `400 BadRequestException`, keep explicit ISO timestamps unchanged, and label CSV/PDF filenames with the requested calendar days (`fromLabel`/`toLabel`) across all five range endpoints (`pnl`, `cashflow`, `tax-summary`, `revenue-by`, `expense-by`).
  - `apps/server/test/reports-zoned-range.integration.test.ts` (prefix `v66r_` registered in `apps/server/test/helpers/fixture-prefixes.json`): official 9-case (`RZR-01..RZR-09`) Postgres integration suite carried verbatim from `pkt/V1-FU-REPORTS-ZONED-RANGE-SERVER@44e22b4d2`.
  - `apps/server/src/modules/reports/reports.controller.spec.ts`: hermetic unit coverage across `America/Port_of_Spain`, `Asia/Kolkata`, explicit timestamps, `9999-12-31` clamp, impossible calendar dates, CSV requested-day filenames, and `asOf`.
  - Follow-ups `FU-REPORTS-ASOF-ZONED` and `FU-EXPENSE-DATE-UTC-MIDNIGHT` remain separate per section 6.

## 9. R&D & implementation record (FU-EXPENSE-DATE-UTC-MIDNIGHT)

### 9.1 Root cause & scope
- In `apps/server/src/modules/expenses/expenses.service.ts`, `parseStrictDateInput` converted a date-only calendar string (`YYYY-MM-DD`, e.g. `"2026-12-05"`) to `00:00:00.000Z` UTC (`utcDate.setUTCFullYear(year, month - 1, day)`), and `validateExpenseDate` returned `parsed.date` unchanged after validating floor/ceiling bounds in the business's IANA timezone.
- For any negative-offset business timezone (including the schema default `America/Port_of_Spain`, UTC-4), `2026-12-05T00:00:00.000Z` is `2026-12-04 20:00` local time — the **previous calendar day**. On the 1st of a month, an expense or bill dated `"2026-12-01"` was stored in November (`2026-11-30 20:00 AST`) and dropped from December P&L, Cashflow, Money > Overview, and General Ledger zoned reads (`date >= beginOfZonedDay(day, tz)`).
- Downstream expense reads in the same service (`getDateRange`, `exportExpensesCSV`, `listBudgets`) also parsed date-only bounds with bare `new Date(...)` or host-local `new Date(y, m - 1, 1)` and formatted CSV dates with `e.date.toISOString().split('T')[0]`, which would disagree with business-zone storage in both negative-offset (`UTC-4`) and positive-offset (`Asia/Tokyo`, `Pacific/Kiritimati`) zones.

### 9.2 Options evaluated
1. **Store date-only inputs at `beginOfZonedDay(day, tz)` in `validateExpenseDate`, and align expense-service date-only range filters, monthly budget windows, and CSV calendar-day formatting to the business timezone (chosen).** Reuses the audited `beginOfZonedDay` / `endOfZonedDay` helpers from `ledger-balance.service.ts` (including DST midnight-jump handling). Explicit ISO timestamps and `Date` instances remain untouched. Existing web display helpers (`expense-utils.ts:displayDay` and `expenses/[id]/page.tsx:expenseMonth`) already format non-midnight-UTC instants in `businessTimeZone(businessId)`.
2. **Store date-only inputs at 12:00 UTC.** Rejected: for zones beyond UTC+12 (`Pacific/Kiritimati`, UTC+14), 12:00 UTC is 02:00 the next day; no single UTC hour maps to the same calendar day across all IANA offsets (`-12` to `+14`).
3. **Change schema column from `DateTime` to Postgres `DATE`.** Rejected: schema migration outside S-scope and breaks explicit timestamp precision on `paidAt` / `date` for callers that send full ISO instants.

### 9.3 Implementation & verification
- `apps/server/src/modules/expenses/expenses.service.ts`:
  - `parseStrictDateInput` returns `calendarDay: trimmed` alongside `calendarYmd` for `YYYY-MM-DD` inputs.
  - `validateExpenseDate` returns `beginOfZonedDay(parsed.calendarDay, tz)` for pure calendar dates (covering `createExpense` `date`/`paidAt`/`dueDate`, `markBillPaid` `paidAt`, and `updateExpense` `date`, plus all atomic ledger postings in `ExpensePostingService`), leaving explicit ISO timestamps and `Date` instances unchanged.
  - `resolveDateRange` (`listExpenses`, `getExpenseSummary`, `getVendorAnalytics`, `getMarginAnalysis`), `exportExpensesCSV` (both filter bounds and CSV `Date` column), and `listBudgets` resolve date-only bounds and month boundaries in the business's IANA timezone via `beginOfZonedDay` / `endOfZonedDay - 1 ms`.
- Verified by `apps/server/src/modules/expenses/expenses-date-zoned.spec.ts` (negative-offset `America/Port_of_Spain`, positive-offset `Asia/Tokyo` & `Pacific/Kiritimati`, month-boundary 1st-of-month case, DST transition day, `createExpense` PAID/BILL, `updateExpense`, `markBillPaid`, explicit ISO instant preservation, `listExpenses` / `exportExpensesCSV` / `listBudgets` zoned consistency) plus existing `expenses-date-bounds*.spec.ts` and real-PostgreSQL expense integration suites.

