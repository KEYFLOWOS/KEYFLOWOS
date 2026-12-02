# RND-D-V1-JOURNEYS: the red live journeys, their packets, and the launch/follow-on split

R&D record under D-398 (`docs/reconstruction/rnd/README.md`). Cluster `RND-D-V1-JOURNEYS`.
Evidence base: `docs/reconstruction/journeys/JOURNEYS-RED-ROOT-CAUSE-2026-12-02.md` (72 failures in CI's ai-disabled
journeys step at main `dd6fdb05a`, clusters C1 to C15 and C-RACE; called "the report" below). All code citations
were re-read on `origin/main` `dd6fdb05a`. Nothing here is decided: every track change and every journey change is a
recommendation for the owner.

Gaps in this record:

- The 13 follow-ups tagged to this cluster: FU-L-004, FU-L-010, FU-L-015, FU-L-017, FU-L-019, FU-L-026, FU-L-029,
  FU-L-035, FU-L-061 (P0), FU-L-062, FU-L-063 (P0), FU-L-065 (P0), FU-L-067 (P0).
- The v1 plan packets the report names: QUICK-SALE-WEB, SALES-ORDERS-TAB, SWP-CALENDAR-TRUTH, SWP-STORE-PUBLIC-POLISH,
  SWP-STORE-FRAME, and the new CATALOG-GAPS, MONEY-OVERVIEW-OWED and D7 retarget. The last three already have a
  cluster: FU-L-064 is in RND-E-MONEY-MATHS, and FU-L-060 and FU-L-066 are in RND-A-ACCESS-SIGHT. They are listed here
  only so that the census in section 2 adds up to 72. Their records belong to those clusters.

## 0. Summary

1. **Why 72 failures went unnoticed.** `e2e-live.yml` runs on push to main, on a nightly schedule and by hand. It
   never runs on a pull request or in the merge queue. Its job is not in `ci-cd.yml`'s `ci-verdict` `needs:` list
   (`ci-cd.yml:1023-1026`). `main-red-alert.yml` listens only to the "CI/CD Pipeline" workflow. So a red journey never
   blocks a merge and never opens the main-red issue. P287 removed `continue-on-error`, which made the step red, but red
   only after the merge. The journeys README still describes the step as "a RED report ... continues on error" and
   says the workflow runs on "manual dispatch" (`apps/web/e2e/journeys/README.md`, "Running it"), so the documents
   disagree with the workflow. The 65 to 83 red steps on every push since 2026-11-29 (report, Appendix D) became
   background noise, and a new regression in that band can't be seen.
2. **Why the packets were not built, or were built half.** The plan gives each packet a `journeys` field by journey
   letter. Nothing maps a journey *step* to its owning packet. So: (a) steps that no packet's scope covers (B2, B3,
   E6, E7, F1, F3, F4, H1, I4) had no owner; (b) a packet whose scope was written from a sweep bug (SWP-CALENDAR-TRUTH:
   BUG-120, names and Confirm) left out steps of the same journey (F7: Complete, No-show, Cancel with who cancelled);
   (c) `status.mjs` counted lane-both packets done from one side (VAT-BASICS, CLAIM-LOOP). D-392 rule (1) already
   addresses (c).
3. **The track tension resolves mostly in favour of the rulings, with two corrections.** D-263 (2026-11-24)
   moved journeys G and L to the follow-on track, and D-378 (2026-11-30, after D-315 and D-331) set the phase order
   that puts "4 v1 gates" before "5 follow-on" (D-344 only keeps v1 unchanged against the KEY pivot, so it is
   background here). GATE-JOURNEY-RUN's definition
   of done already limits the launch gate to A to F and H to J, plus the G/K/L steps that launch-track packets cover.
   So journeys G and L do not over-reach: they are follow-on journeys, and their specs stay as they are (D-368: no
   spec relaxed). What over-reaches is the CI step, which runs follow-on steps under the same "required" verdict as
   launch steps. Two follow-on packets were put on the wrong track. They were classed as "store" by the file path
   (`book/[slug]`, `/app/store`, `next.config.ts`), but those surfaces are the booking page and Your page that every
   launch business shows:
   - **SWP-STORE-PUBLIC-POLISH: move to launch.** The "Page Not Found" offline branch and the cart drawer belong to
     `/book/<slug>`, journey F's booking flow.
   - **SWP-STORE-FRAME: move to launch.** `X-Frame-Options: DENY` on every route blanks Your page's preview for every
     business, and blocks the booking widget that D-186 allows other sites to embed.
   - **QUICK-SALE-WEB and SALES-ORDERS-TAB: keep on follow-on for the v1 wedge.** D-263 names them, and
     WEDGE-HIDE-STORE hides them. Nothing in a launch journey needs them. They are, however, a healthcare-beta MUST
     under D-393 and D-385(6) (workflow WF-CHS-03, counter sale from stock), whatever their v1 track (section 3.7).
4. **One real contradiction needs a ruling.** D-315(2) and D-331(4) (2026-11-27/28) make failures present on main,
   G steps included (P247 is "launch-track, D-315" and lists G1, G3, G4, G7, G8 and G9), launch-track and blocking.
   D-263 and D-378 put G and L after launch. D-321's redeploy condition no longer applies: D-341 amended it and D-370
   ruled to deploy once M158 merges. Section 5, OQ-JRN-01.
5. **Two booking-record defects not in the report's cluster list.**
   - The web never sends `cancelledBy` (`apps/web/src/lib/client.ts:4033-4039`), and the server reads a missing
     initiator as a customer cancel (`bookings.controller.ts:133`, D-65). So a Cancel the owner presses in the app on a
     booking that holds a paid deposit is recorded as a customer cancel, and the deposit is marked forfeited
     (`bookings.service.ts:668`), even when the business cancelled. No money moves either way: the deposit invoice
     stays PAID and no refund, credit note or posting is written (D-26). What is wrong is the record: a final
     `DEPOSIT_FORFEITED` status where V1-84 wants `DEPOSIT_PAID`. Cancel is offered only from today's strip, so this is
     limited to cancels of today's bookings that hold a paid deposit; how often it happens in production is not known
     from the repository. F7e fails on this. SWP-CALENDAR-TRUTH should carry the web fix (section 3.3) and be raised
     from P2 to P0.
   - **SEC-GJ-2.** The forfeit path logs a contact event type that is not canonical, so the request answers 400 after
     the cancel has committed, and the `booking.cancelled` follow-ups (customer notice, calendar sync, waitlist offer)
     never run. This needs a P0 server packet, BOOKING-FORFEIT-EVENT (section 3.3a), which SWP-CALENDAR-TRUTH depends
     on: without it F7c cannot go green.

## 1. The guard for the class (recommended first)

Two failures of process let this through. No step-level map exists from journey to packet, and the live journeys
sit outside every gate that a merge or the alarms read. The recommended guard has three parts. None of them edits a
journey assertion.

### G1. JOURNEY-STEP-CENSUS (new, lane gate/tooling, size S-M, P0)

A committed file, `docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json`, holds one row per journey test id (A1 ...
L7, sweep specs in the folder included). Each row gives:

- `file:line` and the title;
- the journey letter, and the track that D-263 gives that letter;
- `owners`: the packet ids whose definition of done turns the step green;
- `launch_covered`: true when any owner is launch-track. A G, K or L step with this flag must be green at
  GATE-JOURNEY-RUN, as that gate's definition of done already says;
- `surfaces`: the routes the step drives;
- `state_on_main`: green, red or tagged, with the CI job id that last showed it.

A spec, `scripts/agent-memory/tests/journey-step-census.spec.mjs`, runs in CI with the other agent-memory specs
(D-392 (3)). It fails when:

1. a `test("<ID> ...")` in `apps/web/e2e/journeys/*.spec.ts` has no census row, or a row names a test that does not
   exist;
2. a red launch step (A to F, H to J) has no owner, or an owner whose `track` is not `launch`, unless the row cites a
   ruling id;
3. a packet on the follow-on track writes a file under a route that a launch step drives (`surfaces`), unless a ruling
   is cited. Run on the current plan, this rule catches SWP-STORE-PUBLIC-POLISH (`book/[slug]/page.tsx`) and
   SWP-STORE-FRAME (`next.config.ts` headers for `/book` and `/app/store`);
4. a packet in `V1-PLAN-RECUT.json` has no `track`. 87 packets have none today, including GATE-JOURNEYS-A-F,
   GATE-JOURNEYS-G-L and SWP-LAYERS.

Rule 3 needs a written mapping from file path to route (for example `apps/web/src/app/book/[slug]/**` to
`/book/<slug>`); the packet's definition of done names that mapping and where it lives.

`status.mjs` gets one more rule, as an extension of D-392 rule (1). A packet is not counted done while a census step
it owns is red at the latest recorded e2e-live run on main. The per-step result needs a deterministic source, because
the journeys step's reporter is `github` plus `list` only (`playwright.config.ts:102`) and no machine-readable
per-step result is uploaded today:

- the journeys step adds a JSON or JUnit reporter (`--reporter` is allowed by `ALLOWED_PLAYWRIGHT_VALUE_FLAGS`,
  `scripts/ci/playwright-spec-census.mjs:113-123`) and uploads the report;
- a script reads that report and writes `state_on_main` (with the run's job id) into the census file, which is
  committed;
- `status.mjs` reads only the committed census and never fetches CI itself.

On main at `dd6fdb05a`, this rule would have kept SWP-SERVICE-DEPOSIT and CATALOG-1 (B and F red) and VAT-BASICS and
CLAIM-LOOP (E4, H3 red) out of "done". (On the docs branch, CATALOG-1, VAT-BASICS and CLAIM-LOOP already read
`in-progress` through D-392's V1-VERIFICATION.)

This packet also closes **FU-L-029**:

- P247's triage ("map each red step to its cause and owning packet") becomes the census;
- P278's first half is already on main (`public-flows.spec.ts:5` skips under `E2E_LIVE=1`). Its second half, a live
  proof of `/pay/link`, is covered by journey E's E7/E8 steps on `/pay/link/<token>` (`e-invoice-paid.spec.ts:577-585`).

### G2. E2E-LIVE-VISIBLE (FU-L-067 refined; lane gate, size S, P0)

- `main-red-alert.yml` also listens to `workflow_run` of "E2E Live (Release 0 journey)" on main, but it alerts only on
  newly red steps: it diffs the run's per-step results (G1's report) against the census and opens or updates the
  blocking issue only when a step the census records as green is red, or when a red step has no owner. It does not read
  the workflow conclusion: the journeys are red on every push today (65 to 83, report Appendix D), so alerting on the
  conclusion would keep the issue open and commented on every push and bring back the background noise.
  `main-red-alert.spec.mjs` ([P289-01]) pins the current trigger and is updated in the same packet.
- Bring `apps/web/e2e/journeys/README.md` in line with the workflow: the triggers (push to main, nightly, dispatch)
  and the journeys step being required.
- Release 0 prefix collision (R0-A, part of FU-L-065): add `--workers=1` to both Release 0 steps, in the journeys
  job (`e2e-live.yml:216`) and in the ai-on job (`e2e-live.yml:411`). This removes the parallel phone/desktop start
  without editing `release0-live.spec.ts`, which runs unedited as closedBy evidence (`RUN` has no worker index,
  `release0-live.spec.ts:75`). No Release 0 evidence ruling is needed. `--workers` is allowed by the workflow
  validator, and `playwright-spec-census-r2.spec.mjs:223` fixes the exact command string in a fixture, so that fixture
  is updated to match. The cost is about one minute: the step took 49 s on 2 workers in job 143116828265.
- **The merge gate.** Run the journeys on `merge_group` too, sharded (`--shard`, 4 shards per variant). The full run
  took 31 min on one job at `dd6fdb05a`, and failing tests pad that with timeouts. The check is a ratchet against the
  census, with an honest name: "no journey step regressed". It fails when a step the census records as green is red,
  or when a red step has no open owner. It passes when only steps the census records as red, each owned by an open
  packet, are red. When a red step turns green, the census row must flip in the same PR (`--last-failed` style
  diff), so nothing passes silently. Because the known-red list is an exemption list, D-331(3) needs a ruling first
  (OQ-JRN-02). Until that ruling, only the first three bullets ship. The ratchet then also needs:
  - `--shard` added to the workflow validator's allowlist;
  - `merge_group` accepted by the trigger checks (`playwright-spec-census.mjs:850-905`);
  - the check added to the repository ruleset's required checks (D-332);
  - the sharded run (a 31-minute single job split 4 ways, plus the build) fitting the merge queue's 90-minute check
    timeout.
- FU-L-067's original end state is unchanged. Once every launch-covered step is green, the launch journeys become a
  plain required check with no ratchet, and the census rows for follow-on steps stay as the follow-on plan.

Prior art outside the repo:

- GitHub documents that a required check must run on the `merge_group` event to gate a merge queue (Managing a merge
  queue, https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue).
- Playwright shards a suite across machines (https://playwright.dev/docs/test-sharding).
- The ratchet is the quarantine pattern in Fowler's "Eradicating Non-Determinism in Tests"
  (https://martinfowler.com/articles/nonDeterminism.html). That article's warning is the reason each known-red row
  must have an owner.

### G3. The fixed-sleep ratchet (inside JOURNEY-SPEC-RACES, section 3.2)

A census spec counts fixed sleeps in `apps/web/e2e/journeys`, with two baselines on main: 88 `settle(` call sites
(89 occurrences, less the definition at `journey-helpers.ts:856`) and 30 `waitForTimeout(` calls outside the `settle`
helper (31 occurrences in all). The spec fails when either count rises, and fails on any `expect(page.url())` or `expect(await x.count())` read straight after an
action. This follows Playwright's guidance on web-first assertions and against `waitForTimeout`
(https://playwright.dev/docs/best-practices, https://playwright.dev/docs/test-assertions). The rules match
`eslint-plugin-playwright`'s `no-wait-for-timeout` and `prefer-web-first-assertions`. That plugin is not a dependency
of the repo, so a census spec keeps to the repo's existing ratchet style (`scripts/ci/*.spec.mjs`).

## 2. Census of the 72 CI failures

The report's counts, with an owner and a recommended track for each cluster. "Launch step" means the journey letter is
on the launch track under D-263.

| Cluster | Steps (CI fails) | Journey track | Owner (recommended) | Owner's track | Record |
|---|---|---|---|---|---|
| C1 quick sale | L1-L7 (13) | follow-on | QUICK-SALE-WEB | follow-on (keep) | here, 3.7 |
| C2 Schedule drawer | F6, F7a-e (12) | launch | SWP-CALENDAR-TRUTH (scope refined, P2 to P0), after BOOKING-FORFEIT-EVENT | launch | here, 3.3, 3.3a |
| C3 store polish | G1, G3, G8 (6) | follow-on journey, launch surface | SWP-STORE-PUBLIC-POLISH (plus G1 stock state) | **follow-on to launch** | here, 3.5 |
| C4 catalog | B1, B2, B3 (6) | launch | CATALOG-GAPS (FU-L-064) | launch | RND-E-MONEY-MATHS |
| C5 Money Overview | H1, I4 (4) | launch | MONEY-OVERVIEW-OWED (FU-L-060) | launch | RND-A-ACCESS-SIGHT |
| C6 Getting paid | F3, G4 (4) | launch (F) | CHECKOUT-GETTING-PAID (FU-L-061) | launch | here, 3.1 |
| C7 share doors | E6, E7 (4) | launch | INVOICE-SHARE-DOORS (FU-L-062) | launch | here, 3.8 |
| C8 booking info | F1, F4 (4) | launch | PUBLIC-BOOKING-SERVICE-INFO (FU-L-063) | launch | here, 3.4 |
| C9 KEY | K2, K3, K4 (4) | follow-on (KEY correctness on launch) | KEY-JOURNEY-K | split | here, 3.10 |
| C10 Orders tab | G7 (2) | follow-on | SALES-ORDERS-TAB | follow-on (keep) | here, 3.7 |
| C11 decimals | E2 (2) | launch | DECIMALS-WEB/-SERVER (DECIMALS-WEB in review) | launch | existing packets |
| C12 VAT number | E4 (2) | launch | VAT-BASICS web half (reopen) | launch | existing packet |
| C13 claims on Money in | H3 (2) | launch | CLAIM-LOOP web half (reopen) | launch | existing packet |
| C14 framing | G9 (2) | follow-on journey, launch surface | SWP-STORE-FRAME | **follow-on to launch** | here, 3.6 |
| C15 D7 | D7 (2) | launch | D7 retarget (FU-L-066), test only | launch | RND-A-ACCESS-SIGHT |
| C-RACE | I3 (2), H9 (1) | launch | JOURNEY-SPEC-RACES (FU-L-065/-026) | launch | here, 3.2 |
| **Total** | **72** | | | | |

Release 0 R0-A (1, phone): G2 `--workers=1` above.

A launch step can use data from a follow-on feature, and that is fine. I3 lists "orders" on Today and seeds a store
order (`i-today.spec.ts:315-334`). D-263 keeps the store for a business that already sells, so the census marks I3 as
a launch step whose owner is TODAY-AGGREGATE. The step does not need SALES-ORDERS-TAB.

## 3. Gap by gap

### 3.1 FU-L-061 CHECKOUT-GETTING-PAID (P0): online checkout honours Settings > Getting paid

**Evidence.**

- `apps/web/src/app/book/[slug]/components/checkout-flow.tsx:81-85` has a fixed list (WiPay, PayPal, Cash), and
  `:111-114` filters only WiPay and PayPal. Cash is always offered, and Bank transfer never is.
- Getting paid writes `metaData.cashEnabled` / `bankTransferEnabled` (`settings/business/payments-tab.tsx:502-508,
  536-542`). The Today setup tick reads them (`business-command-center/today.service.ts:204-218`,
  `hasConfiguredPaymentMethod`), together with the gateway credentials and `paymentConfig`; that combined read is the
  right model for the shared reader.
- The server's method gate accepts CASH and MANUAL unconditionally (`payments/storefront-checkout-methods.ts`,
  `STOREFRONT_CHECKOUT_METHODS`; `bookings.controller.ts:316-330`). Hiding Cash in the web alone would leave a direct
  POST able to choose CASH or MANUAL.
- A second, dead vocabulary exists. `commerce/store-readiness.service.ts:275-277` reads only
  `metaData.paymentConfig.{wipay,paypal,googlepay,cash,bankTransfer}.enabled`, which nothing in `apps/web` or
  `apps/server` writes (the only other mention is a test fixture). So store readiness can never see any payment method,
  online or offline. Its `no-payment` check is a blocker ("Customers cannot pay"), so it fails for every business,
  including one with WiPay or PayPal set up, and it shows on Your page (the readiness checklist).
- F3 (launch) and G4 (follow-on) fail on both projects.

**Who it affects.** Customers of every business on the booking page. A bank-transfer-only business cannot be paid by
bank transfer online, and cash is offered after the owner turned it off.

**Root cause.** W11-STOREFRONT-PAYPAL-LIST scoped "Cash is always offered" as a packet decision; no owner ruling says
it. No packet owned "Getting paid drives checkout". Several readers of one setting were written separately, one of
them (store readiness) on a key nobody writes.

**Prior art in the repo.**

- The gateway list (`PaymentsService.getStorefrontGateways`) and its single method rule
  (`storefront-checkout-methods.ts`).
- `OFFLINE_PAYMENT_METHODS` (`site/store-order.service.ts:165`).
- The pay link's offline methods: `pay/link/[token]/page.tsx:158, 530-597`, the bank details from `metaData`, and
  "I've paid by bank transfer" (D-333, CLAIM-LOOP).
- D-18: CASH and MANUAL start no provider session.

**Prior art outside.** Mainstream e-commerce platforms configure manual or offline methods (bank deposit, cash on
delivery) per shop. The checkout lists exactly the enabled ones, and the customer sees the bank details at
confirmation (Shopify, manual payment methods: https://help.shopify.com/en/manual/payments/manual-payments). The
enforcement belongs on the server, because a client-only filter is a missing server-side control (OWASP ASVS V4,
access control on the server: https://owasp.org/www-project-application-security-verification-standard/). For WCAG,
the methods are a single-choice group with a visible group label (1.3.1 Info and Relationships, 4.1.2 Name, Role,
Value), and a refusal names the problem in text (3.3.1 Error Identification), https://www.w3.org/TR/WCAG22/.

**Options.**

1. Web only: read `metaData` from the public business payload in `checkout-flow.tsx`. This is cheap, but the server
   still takes CASH when it is off, and the settings logic is written a fourth time.
2. Both lanes, one reader. A shared `gettingPaidMethods(metaData)` in `packages/shared` covers every method: the
   gateways (WiPay and PayPal, from their credentials) as well as cash and bank transfer. It is used by the gateway
   list (which adds `cash` and `bankTransfer`), by the storefront and booking method gates (BANK_TRANSFER joins the
   offline methods, and CASH, MANUAL or BANK_TRANSFER is refused when its method is off), by the web checkout, by the
   Today tick and by store readiness (the dead `paymentConfig` read is replaced).
3. Option 2 plus a stored typed settings table. That belongs to D-381's "engine records move to tables" and is too
   large for this gap.

**Recommendation: option 2.** Packet CHECKOUT-GETTING-PAID: lane **both** (the ledger says web; this refines it),
size **M**, P0, launch.

- RED:
  - a server unit test: the gateway list for a business with `cashEnabled:false, bankTransferEnabled:true` carries
    `bankTransfer` and not `cash`, and the public checkout with CASH, or with MANUAL, is refused 400
    `PAYMENT_METHOD_NOT_OFFERED` before any write;
  - a server unit test: store readiness for a business with WiPay credentials, or with cash on, does not raise the
    `no-payment` blocker;
  - a real-DB integration test of the same refusal on the public booking route;
  - web `paymentMethodsFor` tests: bank transfer is offered and shows the bank name and account, and cash is hidden
    when off;
  - journey F3 (both steps) and G4.
- GREEN: all of the above pass. `sweep-public-booking-methods.spec.ts` stays green, because its business never saved
  Getting paid, so the default of OQ-JRN-03 applies. Release 0 is unchanged.
- Rulings: D-18, D-69, D-106, D-138, D-333, D-388 (the setting is general and per business).
- Bank transfer at checkout places the order or booking with method BANK_TRANSFER, an offline method like CASH. The
  confirmation shows the stored bank details and the order or booking reference. A deposit or a booking invoice goes
  to its pay link, where the customer can make the "I've paid by bank transfer" claim (CLAIM-LOOP).

### 3.2 FU-L-065 + FU-L-026 + FU-L-010 JOURNEY-SPEC-RACES (P0)

**Evidence.**

- I3 reads `expect(page.url())` synchronously after a click (`i-today.spec.ts:353`). The link lands 219 ms (phone)
  or 3.9 s (desktop) later.
- `openMoney` counts the doors once with `door.count()` after `settle(1s)` (`h-money.spec.ts:223-225`).
- `settle()` is `networkidle` plus a fixed `waitForTimeout(ms)` (`journey-helpers.ts:856-859`), with 88 call sites.
- Under load, the same defect turns up locally in C4, E3, H4, H10, J6, J10, F9, H5, H7a, H8 (report, section 1).
  FU-L-026 also names G5 and H8.
- FU-L-010: `sweep-public-booking-methods.spec.ts:129` loops over two viewports inside a folder that the phone and
  desktop projects both run, so each case runs four times.
- Release 0's own prefix collision is handled by G2's `--workers=1`, without a spec edit.

**Root cause.** The specs were written against a quiet local machine with fixed sleeps. In CI, `workers: 2`
(`playwright.config.ts:101`, since 65ac939d4) and the load expose them. No lint or census forbids the pattern. M189
moved the booking spec into the journeys folder without removing its own viewport loop.

**Prior art.** `journey-helpers.ts:73` already appends `TEST_WORKER_INDEX` to `RUN`, and `expect.poll` is already
used in F5. Outside the repo: Playwright's auto-retrying assertions (`toHaveURL`, `toHaveCount`, `expect.poll`), and
its best-practices page against `waitForTimeout`.

**Options.**

1. Fix only the three CI-visible reads.
2. Fix every read of that shape and add the G3 ratchet.
3. Remove `settle()` entirely. That is large and risky in one packet.

**Recommendation: option 2.** Lane web (test), size S, P0, launch.

- RED: run the journeys under load, either with two runs in parallel or with `stress` (the report's method). I3, H9
  and the local list fail. The ratchet spec fails on a new `settle(` call.
- GREEN: the same load run shows none of these reads failing. The viewport loop is gone and the case runs once per
  project. The ratchet sits at or below both baselines (88 `settle(` call sites, 30 other `waitForTimeout(` calls).
- This does not weaken anything. Each assertion keeps its expected value and gains a retry window, so D-368 ("no
  journey spec is relaxed") holds and no ruling is needed. FU-L-065's "needs owner ruling" is no longer needed,
  because the Release 0 part moves to the workflow (G2).
- Turns green in CI: I3 x2 and H9 (3), plus Release 0 R0-A.

### 3.3 SWP-CALENDAR-TRUTH (existing, launch): refine scope, raise P2 to P0

**Evidence.**

- Schedule embeds `MasterCalendar` (`app/bookings/page.tsx:873-879`). A click opens `CalendarEventDrawer`, which
  prints `contactId`, `staffId` and `assigneeId` in monospace (`app/calendar/event-drawer.tsx:144-160`) and has no
  status actions.
- `BookingDetailDrawer` (`bookings/components/booking-detail-drawer.tsx:625-665`) has Confirm, Complete and Cancel,
  but no No-show and no "who cancelled". It is reached only from `TodayStrip` (`bookings/page.tsx:792, 948`).
- `updateBookingStatus` in the web sends `{ status }` only (`lib/client.ts:4033-4039`). The server defaults a missing
  initiator to `'CUSTOMER'` (`bookings.controller.ts:133`, D-65), and a customer cancel marks a paid deposit forfeited
  (`bookings.service.ts:668`). The forfeit (`forfeitPaidDeposit`, `:814-860`, D-26) moves no money: the deposit
  invoice stays PAID and no refund, credit note or posting is written. It sets `Booking.paymentStatus` to
  `DEPOSIT_FORFEITED`, which is final ("a forfeit is never re-derived"), where V1-84 wants `DEPOSIT_PAID`. No web
  screen reads that status, so the owner does not see it, but every later reader, and any refund the owner makes by
  hand, starts from a wrong record.
- The same forfeit then answers 400 after the cancel commits (SEC-GJ-2, section 3.3a).
- F6 and F7a to F7e fail on both projects (12).

**Who it affects.** Every owner. A booking not on today's strip can't be confirmed, completed, cancelled or marked
no-show from Schedule, and its drawer shows raw ids (BUG-120). Cancel exists only in `BookingDetailDrawer` (for
PENDING and CONFIRMED), which opens only from today's strip, so the wrong forfeit record is limited to cancels of
today's bookings that hold a paid deposit. How often that happens in production cannot be read from the repository.

**Root cause.**

- The packet's scope came from three sweep bugs (BUG-120, -121, -066), not from journey F's definition of done, so
  Complete, No-show and the cancel initiator were never in scope.
- It is P2 and waits on W11-WEB-INVENTORY-REFUSALS only because both create `lib/module-visibility.ts` and edit
  `feature-flags.ts`. That is a write-set overlap, not a data dependency.
- The server's D-65 default was right for old callers, but no web caller was ever made to state the initiator.

**Prior art.**

- In the repo: `BookingDetailDrawer` and its `onStatusChange` (`bookings/page.tsx:493-506`), the server's
  `CANCEL_INITIATORS` and NO_SHOW handling (`bookings.service.ts:595-611, 746`), and V1-84, D-26, D-65 and D-80.
- Outside: booking vocabularies keep confirmed, cancelled and no-show as distinct states, for example schema.org
  `ReservationStatusType` (https://schema.org/ReservationStatusType) and iCalendar `STATUS`
  (https://www.rfc-editor.org/rfc/rfc5545#section-3.8.1.11). Appointment products record who cancelled, because
  cancellation and no-show fees depend on it.
- WCAG: the "who cancelled" choice is a labelled radio group in the confirm dialog (1.3.1, 3.3.2 Labels or
  Instructions), and the result is announced (4.1.3 Status Messages).

**Options.**

1. Give `CalendarEventDrawer` names and every status action. This duplicates the booking drawer.
2. In Schedule's calendar, route BOOKING events to `BookingDetailDrawer`. Add No-show and a required "who cancelled"
   choice (customer or business) to it, and have the web send `cancelledBy`. Names come from the booking read. The
   generic calendar drawer, outside Schedule, stops printing ids (it shows names or nothing).
3. Option 2 plus a server change that makes `cancelledBy` required. That would break older callers and reverse D-65,
   so it needs a ruling and is not recommended.

**Recommendation: option 2.** Lane web, size M, **P0**, launch. Depends on BOOKING-FORFEIT-EVENT (section 3.3a);
if that server fix is not landed first, this packet becomes lane both and carries it.

- RED:
  - a web test: clicking a BOOKING event in `MasterCalendar` scoped to BOOKINGS opens a drawer with the customer's
    and staff member's names, no cuid-shaped text, and Confirm, Complete, No-show and Cancel;
  - a web test: Cancel asks who cancelled, and the POST carries `cancelledBy: "BUSINESS"` when the business is
    chosen;
  - the existing calendar-truth and bookings-waitlist-hidden tests;
  - journey F6 and F7a to F7e.
- GREEN: those pass, and `e2e/calendar-event-drawer.spec.ts` stays green.
- Dependency: either land W11-WEB-INVENTORY-REFUSALS first (S, launch, every dependency done), or let whichever lands
  first create `module-visibility.ts`. The dependency should not hold a P0.
- Turns green: **12**, with BOOKING-FORFEIT-EVENT landed (F7c cannot go green without it).

### 3.3a SEC-GJ-2 BOOKING-FORFEIT-EVENT (new, P0): a deposit forfeit fails the cancel after it commits

**Evidence.**

- `forfeitPaidDeposit` logs a contact event of type `booking.deposit_forfeited` (`bookings.service.ts:855`). That
  type is not in `CONTACT_EVENT_TYPES` (`packages/shared/src/contact-events.ts:86-100`, `delivery_operations`) and has
  no legacy alias.
- `crm-timeline.service.ts:329-340` throws `BadRequestException('Unknown ContactEvent type ...')`, reached through
  `CrmService.logContactEvent` (`crm.service.ts:3097`).
- So the booking commits CANCELLED and DEPOSIT_FORFEITED, and then the request answers 400. The `booking.cancelled`
  emit and timeline row that follow (`bookings.service.ts` around :725-740) never run. Its listeners include the
  customer notification (`flow.listener.ts:473-477`), the calendar sync (`calendar/listeners/bookings.listener.ts:29`)
  and the waitlist offer (`booking-waitlist.listener.ts:223`): the customer is not told, the calendar event stays,
  and the freed slot is not offered.
- In the web, `handleStatusChange` (`bookings/page.tsx:493-506`) acts only on `res.data`, so the owner sees no banner
  and the drawer keeps the old status until a reload.
- The defect is written down only in the journey spec's header (`f-bookings.spec.ts:73-79, 548`). It is not in
  `WORK-LEDGER.json` or the report. The integration test misses it because it stubs `CrmService`
  (`booking-settlement.integration.test.ts:202-205, 436`).

**How it combines with 3.3.** Today every web cancel of a booking with a contact and a paid deposit takes the customer
default and hits the 400. Sending `cancelledBy: BUSINESS` avoids it for business cancels only; a customer cancel
(F7c) still fails. So SWP-CALENDAR-TRUTH's GREEN cannot be met by a web-only packet.

**Root cause.** A new event type was written at the call site without being added to the canonical list, and the only
test of the path replaces the CRM service with a stub.

**Recommendation.** Packet BOOKING-FORFEIT-EVENT: lane server, size XS, **P0**, launch. Add the type to
`CONTACT_EVENT_TYPES`.

- RED: a real-DB integration test against the real `CrmService` (not the stub): a customer cancel of a paid-deposit
  booking with a contact answers 200, emits `booking.cancelled`, and writes both timeline rows. On main it answers 400
  after the commit.
- GREEN: that passes; the existing settlement tests stay green.
- Ledger: SEC-GJ-2 is to be added to `WORK-LEDGER.json` as a follow-up owned by this packet.
- Turns green: none alone; it unblocks F7c for SWP-CALENDAR-TRUTH.

### 3.4 FU-L-063 PUBLIC-BOOKING-SERVICE-INFO (P0)

**Evidence.**

- `/book/<slug>` loads staff (`book/[slug]/page.tsx:429`) but shows them only inside `CheckoutFlow`, not on the
  service card (F1: "the service's staff" not visible).
- Nothing under `book/[slug]/**` shows a deposit before Place order. The service stores PERCENT 25, and F4's own
  read-back passes.
- The server computes the amount in `CommerceService.computeServiceDeposit` (`bookings.service.ts:2498`), and returns
  `depositAmount` only after the booking is placed (`:946`).

**Who it affects.** Every customer of a business that takes deposits. They are never told a deposit is due before
they commit.

**Root cause.** SWP-SERVICE-DEPOSIT (done) scoped the web half as the owner's editor only. F1 and F4 were nobody's
steps.

**Prior art.** `computeServiceDeposit`, `depositPosition` (`booking-payment-status.listener.ts:151`, integer cents),
and `formatAmount` in the web. Outside the repo: disclose the total and the amount due now before the customer
commits. That is ordinary consumer-protection practice for prepayments, and WCAG 3.3.4 (Error Prevention, Legal,
Financial, Data) asks for review before a financial commitment.

**Options.**

1. The web computes the deposit from `depositType`/`depositValue`. This is a second money rule that can drift from
   the server's.
2. The public services payload carries `depositDue` (minor units plus currency), computed by
   `computeServiceDeposit`, and the web prints it on the card and in the checkout summary ("Deposit due now:
   TTD 30.00").

**Recommendation: option 2.** Lane **both** (the ledger says web; this refines it), size S, P0, launch.

- RED:
  - a server unit test: the public services read carries `depositDue: 3000` (minor units) for PERCENT 25 of 120.00;
  - web tests: the service card names its staff, and the checkout shows "Deposit" and "30.00" before Place order;
  - journey F1 and F4.
- GREEN: those pass. F4's own server assertions (the deposit invoice is issued, not DRAFT) are then the next thing
  F4 checks. If one fails, it is recorded as a CONTRADICTION, not covered over.
- Turns green: 4.

### 3.5 SWP-STORE-PUBLIC-POLISH (existing): move follow-on to launch, P3 to P1

**Evidence.**

- `book/[slug]/page.tsx:416-417` sets "This store is currently unavailable" when `storeEnabled === false`, but
  `:1082-1093` renders "Page Not Found ... could not be found" whenever `error && !business`. `/book/<slug>` is the
  **booking page** of journey F (launch), so a service business that takes its page offline shows customers a broken
  link.
- The cart drawer's `text-foreground` classes (`components/cart-drawer.tsx:191, 214, 314, 335, 344`) are the booking
  flow's cart too: journey F's doors go "Add to Cart", then "Proceed to Checkout" (`f-bookings.spec.ts:47-49`).
- Store cards show "Out of Stock" only, never an in-stock state (`components/catalog-grid.tsx:380-382, 557-558`).
- The stepper is not capped at stock. The server refuses an oversell (SWP-STORE-OVERSELL, launch, done), so the cap
  is a correctness aid, not the only control.
- G1, G3 and G8 fail on both projects (6).

**Root cause.** The packet came from store sweep bugs (BUG-103, BUG-109) and sits under journey G. D-263 moved G to
follow-on by letter, so the packet followed, although two of its three fixes are on the launch booking surface.

**Prior art.**

- Outside: HTTP's 503 is the "temporarily unavailable" answer, and RFC 9110 (section 15.6.4) recommends `Retry-After`
  (https://www.rfc-editor.org/rfc/rfc9110#name-503-service-unavailable).
- WCAG 1.4.3 Contrast (Minimum) applies to the cart text.
- E-commerce platforms commonly cap the client quantity at available stock and keep a server-side refusal, because
  stock can change between page load and checkout. Examples are Shopify's "continue selling when out of stock" off by
  default (https://help.shopify.com/en/manual/products/inventory) and reservation-at-checkout patterns.

**Options.**

1. Keep the packet on follow-on. The launch booking page keeps a misleading "Page Not Found" and low-contrast cart
   text.
2. Move the whole packet to launch (S). The stock cap and in-stock label ride along; they are small and safe.
3. Split it: offline message and contrast on launch, stepper and stock label on follow-on. That is more packets for
   little gain.

**Recommendation: option 2,** with the in-stock state added to scope. Lane web, size S, **P1, launch**.

- RED: `store-offline-and-cart.test.tsx`:
  - offline renders "temporarily unavailable" and no "Page Not Found";
  - the stepper stops at available stock;
  - the cart text uses the storefront text colour, checked by a contrast assertion on the computed colours, 4.5:1
    or better;
  - an in-stock product card says "In stock".
  - Journey G1, G3 and G8.
- GREEN: those pass. The sweep repros for BUG-103 and BUG-109 no longer reproduce.
- Under D-263 this sits on the launch track only as a correction of the track (no new scope). Because it touches a
  follow-on journey's steps, OQ-JRN-01 asks the owner to confirm.
- Turns green: 6.

### 3.6 SWP-STORE-FRAME (existing): move follow-on to launch

**Evidence.**

- `apps/web/next.config.ts:307-309` sends `X-Frame-Options: DENY` on every route in production.
- Your page's preview iframes `/book/<slug>` (`app/store/components/launch-mode.tsx:156`). DENY refuses even a
  same-origin frame, so the preview is blank for every business, services-only ones included. Journey F1's second
  step opens `/app/store`, so Your page is a launch surface.
- D-186 lets other websites embed the booking and store widgets, and `/widgets/booking` exists.
- G9 fails on both projects (2).

**Root cause.** The same mis-classification by journey letter, and the same write-set ordering (after NAV-A1 to A3
and CATALOG-1, which also edit `next.config.ts`).

**Prior art.** Outside: CSP `frame-ancestors` per route, which supersedes `X-Frame-Options`
(https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy/frame-ancestors). The OWASP
Clickjacking Defense Cheat Sheet keeps `DENY`/`'none'` as the default and opens framing only where a page is meant
to be embedded (https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html).

**Recommendation.** Move to launch, keeping its current scope. The headers become:

- `/widgets/booking` and `/widgets/cart`: `frame-ancestors *` with no X-Frame-Options (D-186);
- `/book/*`: `frame-ancestors 'self'`;
- everything else: DENY.

`/widgets/pay` is not named by D-186. It stays `'self'`, which is the stricter default under OWASP, so no question is
needed. Lane web, size S, **P1, launch**.

- RED: `next-config-frame-headers.test.ts`, plus `sweep-store-frame.spec.ts`. That spec adds one case: the preview of
  a **services-only** business renders, which is the launch proof that does not lean on journey G.
- GREEN: those pass, G9 passes, and the native DAST header probes stay green.
- Turns green: 2. Moving this packet to launch also shortens the follow-on chain: SWP-STORE-OPS-WEB, then
  SALES-ORDERS-TAB, then QUICK-SALE-WEB.

### 3.7 QUICK-SALE-WEB and SALES-ORDERS-TAB (existing): keep on follow-on

**Evidence.**

- C1 accounts for 13 failures (L1-L7) and C10 for 2 (G7). Both come from features that are not built.
- D-263 says in so many words: "Store checkout, Sales > Orders and Quick sale are not offered to a new business at
  launch".
- WEDGE-HIDE-STORE (done) hides + New > Quick sale and Sales > Orders for a business with no store orders or quick
  sales.
- D-305 seeds journey G's business with an earlier sale, so G tests the case of a business that already sells.
- No launch step (A to F, H to J) needs either screen. I3 reads orders on Today, not in Sales > Orders.

**Are the journeys right?** Yes. G and L are the follow-on journeys D-263 named. Their specs match the packets'
definitions of done, and D-368 keeps them unrelaxed. What is wrong is that the CI step treats them as launch evidence.
The census (G1) and the merge-gate ratchet (G2) fix that without editing a spec.

**One launch-track dependency needs a proof that does not depend on the follow-on UI.** PLAN-TABLE (launch) carries
L6 ("a quick sale does not count toward the invoice cap"), and QUICK-SALE-SERVER (launch) carries L3 (stock and
ledger). Both can only be reached through the follow-on web. Recommendation: each proves its rule with a real-DB
integration test through the API (the quick-sales POST that `g-sell-online.spec.ts:156-159` already uses), and the
census marks L3 and L6 as launch-covered by those tests. L3 and L6 still run in the follow-on journey.

**A legacy seller at launch.** D-263 says a business that already sells keeps these screens. Sales > Orders and the
Quick sale screen were never built, so there is nothing to keep. That business sees its orders in Your page's store
operations panel and on Today. No change is needed. The count of such businesses in production is not needed for this
recommendation.

**Recommendation.** No track change and no journey change. Re-check the dependencies:

- QUICK-SALE-WEB depends on SALES-ORDERS-TAB, which depends on SWP-STORE-OPS-WEB, which depends on SWP-STORE-FRAME,
  which depends on CATALOG-1 (in progress). After 3.6 that chain starts on the launch track.
- QUICK-SALE-WEB's scope calls for "one phone-first screen". Its RED/GREEN should add the WCAG form checks: labelled
  quantity inputs (1.3.1, 3.3.2), a 44 px target size (the repo's own standard, above WCAG 2.5.8's 24 px), and the
  confirm button's result announced (4.1.3).
- Turns green after launch: 15.

**The healthcare beta (D-393).** "Nothing in a launch journey needs them" holds for the v1 wedge, not for the
owner-ruled healthcare beta. The beta plan's MUST workflow WF-CHS-03 (counter sale of accessories from stock:
products with stock, quick sale, stock goes down, receipt link; `programme-designs/health-beta-v1.json:282-293`) cites
`l-quick-sale.spec.ts` L1-L4. So QUICK-SALE-WEB, and SALES-ORDERS-TAB that it depends on (at least for L5), is a
healthcare-beta MUST under D-393 and D-385(6), whatever its v1 track. The beta plan marks that step `EXISTS-VERIFIED`,
which is wrong: L1 to L7 fail, and the web screen does not exist. This is flagged to the health-beta plan's owner and
added to OQ-JRN-01.

### 3.8 FU-L-062 INVOICE-SHARE-DOORS (P1)

**Evidence.**

- E6: the issued invoice's page offers no WhatsApp. WhatsApp exists only in the list and in
  `invoice-mobile-actions.tsx`, not on `commerce/invoices/[id]/page.tsx`. The desktop "offers" list holds only header
  items (report, Appendix C).
- E7: a PAID invoice offers no customer link. Copy link is correctly hidden for PAID (`lib/commerce-status.ts:120-129`,
  D-256).
- The server already serves `GET public/invoice-link/:token/receipt` (`commerce.controller.ts:1981-1986`). It is
  read-only and answers one 404 for an unknown link.

**Prior art.** `canShareInvoicePayLink`, `buildWhatsAppLink` (`lib/whatsapp.ts:211`, E.164 with the business's
country), and the receipt route.

**Root cause.** SWP-INV-DETAIL's scope did not list these two doors, and no step census existed to show it.

**Recommendation.** Lane web, size S, P1, launch.

- WhatsApp on the invoice page follows the same rule as Copy link.
- On a PAID invoice, a "Copy receipt link" (and a WhatsApp version of it) uses the invoice's existing payment-link
  token, so `/public/invoice/<token>` opens the receipt.
- The first step is to characterise the case. If a PAID invoice that was never shared has no token, a small server
  read is needed ("the receipt link of a paid invoice"). The server refuses to mint new pay links for PAID by design
  (D-256), so the packet then becomes lane both. The worker records this as a deviation, not as a silent scope change.
- RED: an invoice-detail-actions test, plus journey E6 and E7.
- GREEN: those pass.
- Turns green: 4.

### 3.9 FU-L-015 + FU-L-017 + FU-L-019 CHECKOUT-BY-ID-HARDENING (P1)

**Evidence.**

- `POST /payments/create-checkout` (`payments.controller.ts:116-130`) reaches `createGenericCheckout`
  (`payments.service.ts:4404-4440`). For `invoice` and `mass_comm`, the viewer must pass the tenant-route test
  (`assertBareIdInvoiceOpen`, `isBareIdAccessOpen`). That is revenue **read** (`commerce.service.ts:1746-1795`).
  D-382 rules that starting a checkout by id needs revenue **write**.
- FU-L-015: the closed answers for the event-ticket and campaign payables are pinned by unit tests only. There is no
  real-HTTP or real-DB proof that an anonymous or non-member caller gets the unknown-id answer and that no provider
  is called. Details are private (D-24).
- FU-L-019: `createCheckout` in `apps/web/src/lib/api/payments-gateway.ts:33-45` has no caller. The only import of
  that module takes `listOpenPayables` (`app/app/commerce/gateway/page.tsx:9`).

**Root cause.** M175 closed the id routes to anonymous callers and left these three as review notes.

**Prior art.** The D-379 projection and the `revenue` scope helper are already in place.

**Recommendation.** One packet, lane server (plus a one-file web deletion), size S, P1, launch. This is a
security-adjacent fix on a surface v1 shows.

- RED:
  - an integration test: a member with revenue read only gets a 403 on the invoice and campaign id checkout;
  - real-HTTP tests: anonymous and non-member callers get the unknown-id answer on `event_ticket` and `mass_comm`,
    with no provider call;
  - a no-references test: `createCheckout` is gone.
- GREEN: those pass, and Release 0 is unchanged. The token route is not touched.
- Turns green: 0 journeys.

### 3.10 KEY-JOURNEY-K (C9, 4 failures): split

**Evidence (report C9).**

- K3: Deep think sends a GET to `/cortex/conscious/stream`, and locally the click sent nothing at all (BUG-040). This
  is a KEY correctness fix: a documented action does nothing. Under D-263 and the correction of 2026-11-24, it is
  **launch**.
- K4: the spec demands exactly one session-list request per open, but P433 loads sessions on mount, so the count is 0.
  The spec over-specifies. The intent is BUG-043's request loop.
- K2 (desktop): KEY doors outside the header. SWP-LAYERS and SWP-KEY-SHELL-SMOKE own them.

**Recommendation.**

- K3 product investigation and fix on launch (web, S).
- K4 changes from `== 1` to `<= 1` per open. That is a journey edit, so it needs a ruling (OQ-JRN-04).
- K2 stays with its layer packets.

### 3.11 FU-L-035 HARNESS-REMOVAL, web half (P1)

**Evidence.**

- These are still on main: `app/book/page.tsx`, `app/public/book/page.tsx`, `app/public/social/page.tsx`,
  `app/env-check/page.tsx`, `app/app/key/chat/simulator/page.tsx`, `app/directory/page.tsx`, and
  `components/keyflowos-store-drawer.tsx`, imported by `app/app/layout.tsx:15`.
- The server directory module is already gone.
- V1-VERIFICATION records HARNESS-REMOVAL as PARTIAL at `dd6fdb05a`.

**Root cause.** A lane-both packet counted done from one side. This is the class D-392 rule (1) now catches.

**Recommendation.** Do the web half under the packet's existing definition of done (route-manifest RED,
no-references test; `/studio`'s redirect allow-listed). Lane web, size M, P1, launch. Take care that
`app/book/page.tsx`, the bare `/book`, is the only booking route removed; `/book/[slug]` stays.

### 3.12 FU-L-004 CI-ACTIONS-PINNED (P2)

**Evidence.** 35 `actions/checkout@v7` uses across 12 workflows, plus tag-pinned `actions/setup-node`,
`pnpm/action-setup@v3`, `actions/upload-artifact`, `vercel/action-deploy@v1` and `stackhawk/hawkscan-action@v3`. Only
`trufflesecurity/trufflehog` is pinned by commit. `dependabot.yml` already updates the `github-actions` ecosystem
weekly.

**Prior art outside.** GitHub's security hardening guide: "pin an action to a full length commit SHA"
(https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions#using-third-party-actions).
Dependabot keeps SHA pins current, with the version in a trailing comment.

**Recommendation.** Widen the follow-up from checkout alone to every `uses:`. Lane gate, size S, P2.

- RED: a spec in `scripts/ci/` (beside `ci-misc-hardening.spec.mjs`) that finds tag-pinned `uses:` lines.
- GREEN: every `uses:` has a 40-hex SHA and a `# vX.Y.Z` comment, and the spec is listed in `ci-cd.yml`'s
  script-spec step.

## 4. Ordered packet list

Order: guards first, then launch money and booking truth by failures fixed, then launch hygiene, then follow-on.
"Fixes" counts CI ai-disabled failures turned green.

| # | Id | Priority | Size | Lane | Track | Fixes | Follow-ups closed |
|---|---|---|---|---|---|---|---|
| 1 | JOURNEY-STEP-CENSUS (new; guard G1, status.mjs rule) | P0 | S-M | gate/tooling | launch | 0 (stops the class) | FU-L-029 |
| 2 | E2E-LIVE-VISIBLE (alarm on newly red steps against the census, README, `--workers=1` on both Release 0 steps; merge-queue ratchet after OQ-JRN-02) | P0 | S | gate | launch | R0-A (1) | FU-L-067 (part), FU-L-065 (Release 0 part) |
| 3 | JOURNEY-SPEC-RACES (web-first waits, sleep ratchet, no viewport loop) | P0 | S | web (test) | launch | 3 (I3 x2, H9) + about 11 latent | FU-L-065, FU-L-026, FU-L-010 |
| 4 | BOOKING-FORFEIT-EVENT (new; SEC-GJ-2; canonical event type, real-CRM test) | P0 | XS | server | launch | 0 (unblocks F7c) | SEC-GJ-2 |
| 4b | SWP-CALENDAR-TRUTH (refined scope; P2 to P0; sends `cancelledBy`; depends on 4, or lane both) | P0 | M | web | launch | 12 (F6, F7a-e) | none |
| 5 | CHECKOUT-GETTING-PAID (one shared Getting paid reader; server gate) | P0 | M | **both** | launch | 4 (F3, G4) | FU-L-061 |
| 6 | PUBLIC-BOOKING-SERVICE-INFO (staff on card; `depositDue` from server) | P0 | S | **both** | launch | 4 (F1, F4) | FU-L-063 |
| 7 | SWP-STORE-PUBLIC-POLISH (+ in-stock label) | P3 to **P1** | S | web | **follow-on to launch** | 6 (G1, G3, G8) | none |
| 8 | SWP-STORE-FRAME | P1 | S | web | **follow-on to launch** | 2 (G9) | none |
| 9 | INVOICE-SHARE-DOORS | P1 | S | web (both if no token) | launch | 4 (E6, E7) | FU-L-062 |
| 10 | CHECKOUT-BY-ID-HARDENING | P1 | S | server (+ web deletion) | launch | 0 | FU-L-015, FU-L-017, FU-L-019 |
| 11 | HARNESS-REMOVAL web half | P1 | M | web | launch | 0 | FU-L-035 |
| 12 | KEY-JOURNEY-K: K3 fix (launch); K4 spec after OQ-JRN-04; K2 with layer packets | P1 / P2 | S | web (+ test) | split | 4 (K2, K3, K4) | none |
| 13 | CI-ACTIONS-PINNED (all `uses:` by SHA; census spec) | P2 | S | gate | launch | 0 | FU-L-004 |
| 14 | SALES-ORDERS-TAB (unchanged) | P1 | M | web | follow-on | 2 (G7) | none |
| 15 | QUICK-SALE-WEB (unchanged; WCAG form checks added to its DoD; healthcare-beta MUST under D-393) | P1 | M | web | follow-on | 13 (L1-L7) | none |

Owned by other clusters or existing packets, needed for the total of 72:

- CATALOG-GAPS (6): RND-E. B1 waits on the product-tax ruling.
- MONEY-OVERVIEW-OWED (4): RND-A.
- D7 retarget (2): RND-A.
- DECIMALS-WEB/-SERVER (2): DECIMALS-WEB is in review.
- VAT-BASICS web half (2) and CLAIM-LOOP web half (2): reopen, per D-392 rule (1).

Sum: 3 + 12 + 4 + 4 + 6 + 2 + 4 + 4 + 2 + 13 from the table, plus 6 + 4 + 2 + 2 + 2 + 2 from other owners, = 72.

## 5. Owner questions

Format per `OWNER-QUESTION-FORMAT.md`: one decision each, with a recommended default.

**OQ-JRN-01. Are journey G and L steps launch-blocking?**

D-263 (2026-11-24) puts G and L after launch, and D-378 (2026-11-30) puts "5 follow-on" after "4 v1 gates" in
EXECUTION-PLAN-001's phase order. D-315(2) makes a finding moved out of a packet a launch-track packet that must land
before v1 launch, and D-331(4) (2026-11-28) reads in full: "Failures present on main (journeys and specs that fail at
head and base alike) are defects, launch-track and blocking, not background." P247 on the board is "launch-track,
D-315" and lists G1, G3, G4, G7, G8 and G9. (D-321's redeploy condition is not part of the question: D-341 amended it
and D-370 ruled to deploy once M158 merges.)

A related point for the same decision: under D-393 and D-385(6), quick sale (WF-CHS-03, MUST) is needed for the
healthcare beta whatever its v1 track, and the beta plan's `EXISTS-VERIFIED` state for that step is wrong (section
3.7).

*Recommended:* D-263 stands, because D-378 set the phase order after D-315 and D-331. G, K and L steps are launch-blocking
only where a launch-track packet covers them. That is already GATE-JOURNEY-RUN's definition of done, and after this
record it includes G1, G3, G4, G8 and G9, through the two packets moved to launch and CHECKOUT-GETTING-PAID. G7 and
L1 to L7 run, stay visible as red in the census, and ship after launch, except that QUICK-SALE-WEB (with
SALES-ORDERS-TAB for L5) is scheduled for the healthcare beta under D-393 and its `EXISTS-VERIFIED` state is
corrected. Confirm the two track moves (SWP-STORE-PUBLIC-POLISH and SWP-STORE-FRAME to launch).

**OQ-JRN-02. May the merge queue gate on a ratchet?**

The ratchet would read "no journey step regressed", with the red steps listed in the census and each owned by an open
packet, before every launch step is green. Under D-331(3), a known-red list is an exemption list and needs a ruling.

*Recommended:* yes. The check's name and summary state what it proves. The census shows every red step and its owner.
GATE-JOURNEY-RUN still requires all launch steps green. The alternative is no merge gate on journeys until they are
all green, which is how the current regressions went unseen.

**OQ-JRN-03. What does checkout offer for a business that never saved Getting paid?**

This is the case where `metaData` has no `cashEnabled` and no `bankTransferEnabled` key. A related question: what
does it offer when every method is off?

*Recommended:*

- Keys absent: Cash is offered, as today, and Bank transfer is not. Only an explicit `false` hides Cash. This keeps
  current businesses taking bookings, and `sweep-public-booking-methods.spec.ts` stays as written.
- Every method off: a booking with no deposit can still be placed with no method, and the confirmation says the
  business will send an invoice (the D-244 invoice pay link). An order, or a booking with a deposit, cannot be placed,
  and the page says the business is not taking online payment yet.

**OQ-JRN-04. May K4 assert "at most one" instead of "exactly one" session-list request per open of the KEY drawer?**

K is a follow-on journey, but this is still a journey edit under D-368.

*Recommended:* yes. The step exists to catch BUG-043's loop ("hundreds in 30 s"), and "at most one" still catches it.
Since P433, sessions load on mount, so "exactly one" fails on correct behaviour.

Not a question (already ruled or not needed):

- The Release 0 prefix collision needs no evidence edit (`--workers=1`, G2).
- Product-level tax (B1) is asked in RND-E.
- FU-L-017 is ruled by D-382.
- `/widgets/pay` framing follows D-186's wording and the stricter OWASP default.

## Second reader (D-398)

Reviewer verdict: REVISE, 2026-12-02. Corrections made in place:

1. SEC-GJ-2 added as a P0 gap (section 3.3a, packet BOOKING-FORFEIT-EVENT): canonical event type plus a test against
   the real CRM service; SWP-CALENDAR-TRUTH depends on it, or becomes lane both.
2. The cancel finding is reworded as a wrong, final `DEPOSIT_FORFEITED` record, not money moved; it is limited to
   cancels from today's strip, and its production frequency is unknown.
3. Section 3.1: store readiness can see no payment method at all (its blocker fails for every business); the Today
   tick also reads the setting; the shared reader covers gateway credentials, and the server gate also refuses MANUAL.
4. OQ-JRN-01 and summary points 3 and 4: the redeploy clause is dropped (D-341, D-370), D-378 replaces D-344 for the
   follow-on track, and D-331(4) is quoted in full.
5. Sections 3.7 and OQ-JRN-01: quick sale is a healthcare-beta MUST (WF-CHS-03, D-393, D-385(6)), and the beta plan's
   `EXISTS-VERIFIED` state for it is wrong.
6. G2: the alarm fires only on newly red steps against the census; `--workers=1` goes on both Release 0 steps
   (`e2e-live.yml:216` and `:411`) with the CI spec fixture updated; the ratchet's needs are listed (shard allowlist,
   `merge_group`, required check, queue timeout).
7. G1: `status.mjs` takes per-step results from a JSON or JUnit reporter plus a script that records them in the
   committed census; it never fetches CI.
8. G3: the sleep baseline is 88 `settle(` call sites plus 30 `waitForTimeout(` calls, as two baselines.
9. The `ci-cd.yml` reference is `:1023-1026`, and the "out of done" claim names main at `dd6fdb05a` as its snapshot.
