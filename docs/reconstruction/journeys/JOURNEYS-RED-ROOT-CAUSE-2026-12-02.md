# Journeys and Release 0 red on main `dd6fdb05a`: failures and root causes

Investigation only. Nothing was pushed, posted or committed. Probe specs used locally were deleted.

## 0. Headline

- **The failures are not phone-specific.** CI's ai-disabled journeys step failed **72 tests: 36 on phone and 36 on desktop**, almost all the same tests on both projects. The earlier "72 failed / 14 passed" reading joined two Playwright summaries: the **14 passed** belongs to the harness self-check step. The journeys step itself reported **72 failed, 3 skipped, 147 passed**. The annotation list stops after 23 lines, and they are all `[phone]` only because phone sorts first.
- **This is not a regression in `dd6fdb05a`.** The ai-disabled and key-disabled journey jobs have failed on every main push since P287 made them required (75190095b / 2c91be659, 2026-11-29). The count moved between 65 and 83 (table in Appendix D). The remaining failures are mostly journey steps whose packets have not landed, or landed only their server half, plus a few spec bugs.
- **The Release 0 [phone] failure is a proven test-harness bug, not a product bug.** `release0-live.spec.ts` builds its fixture prefix as `RUN = k25a_${Date.now().toString(36)}` with no worker index (`release0-live.spec.ts:75`). In CI the phone and desktop workers start at the same millisecond often enough to collide. The CI log shows both workers printing `[release0-live] run: prefix k25a_mx5ekarf`. The desktop worker bootstrapped `k25a_mx5ekarf_a` first, so the phone worker's bootstrap correctly answered `isNewBusiness:false` (`:170`). Since 2026-11-13 the journey helpers append `TEST_WORKER_INDEX` (`journey-helpers.ts:73`, d5219fe6a). release0-live never got that fix.
- **CI logs can be read from here.** `gh api repos/KEYFLOWOS/KEYFLOWOS/actions/jobs/<job id>/logs` works, and so do the check-run annotations. Only the 1.1 GB artifact was not fetched. Every CI statement below comes from those logs.

## 1. Counts

| Run | Project | Failed | Passed | Skipped |
|---|---|---|---|---|
| CI ai-disabled, `dd6fdb05a`, job 143116828265 | phone + desktop | 72 (36 + 36) | 147 | 3 |
| CI key-disabled, `dd6fdb05a`, job 143116827957 | phone + desktop | 65 | 150 | 7 |
| Local ai-disabled (this container) | phone | 41 | 69 | 1 |
| Local ai-disabled (this container) | desktop | 42 | 67 | 2 |
| CI Release 0, ai-disabled run 2 | phone | 1 (prefix collision) | 1 | |
| Local Release 0, ai-disabled | phone + desktop | 0 | 2 | |

**Key-disabled vs ai-disabled in CI.** Key-disabled has 7 fewer failures. K3 and K4 (phone) and K2 and K3 (desktop) are skipped there as KEY-only, and I3 passes on both projects (see the I3 race, C-RACE). H9 desktop also passes there (the same race).

**Local vs CI.** Every CI failure reproduced locally with the same first assertion and message. The local runs have extra failures only from timing: phone C4, E3, H4, H10, J10 and desktop F9, H5, H7a, H8, H10, J6. Load average on this container was 25 to 35, because other sessions were running vitest at the same time. Each extra failure is a fixed `settle()` sleep followed by a read that does not retry. It is the same defect as the CI-visible I3 and H9 failures, which are clustered under C-RACE. None of them is a product failure.

**Not reproduced.** The second Release 0 [phone] failure on main `5547810c5` (key-disabled job 142632613539, 2026-12-01) was a 500 from `POST /onboarding-concierge/businesses/<B>/complete` (`release0-live.spec.ts:444`). It is not the prefix collision, because owner A seeded fine. The 500's cause is only in that job's `api.log`, which is inside a 1.1 GB artifact that was not downloaded. One candidate: the default 5 s Prisma interactive-transaction timeout on the completion transaction (`onboarding-concierge.service.ts:1272`) under CI load. This is unproven. Next step: download `release0-live-trace-key-disabled` (32 MB) or the job's api.log and grep correlationId `173e11e7-70a7-4fd5-904d-cfd9628cab78`.

## 2. Clusters (CI ai-disabled, 72 failures)

"Real bug" means an owner or customer on today's build hits it. Phone and desktop behave the same unless stated.

| # | Cluster | CI failures | Root cause (file:line) | Kind | Owner in plan | Real users hit it? |
|---|---|---|---|---|---|---|
| C1 | Quick sale not built | 13 (L1-L7 phone, L1-L6 desktop; L7 is phone-only) | `+ New` has no Quick sale. Packet not landed. L5 also needs Sales > Orders (C10). | packet todo | QUICK-SALE-WEB (todo) | Missing feature |
| C2 | Schedule opens future bookings in the generic calendar drawer | 12 (F6, F7a, F7b, F7c, F7d, F7e x2) | Schedule embeds `MasterCalendar` (`bookings/page.tsx:873`). A click opens `CalendarEventDrawer`, which prints raw `contactId`/`staffId` (`calendar/event-drawer.tsx:144-157`) and has no Confirm/Complete/No-show/Cancel. `BookingDetailDrawer` is only reached from `TodayStrip` (`bookings/page.tsx:797`, 947). Since d38f28cdd (2026-05-05). | product web | SWP-CALENDAR-TRUTH (todo; BUG-120) | **Yes**: the owner cannot confirm, complete, cancel or mark no-show on any booking not today, and sees cuid strings |
| C3 | Public store polish | 6 (G1, G3, G8 x2) | G1: store cards show only "Out of Stock", never an in-stock state (`book/[slug]/components/catalog-grid.tsx:382,558`). G3: cart `+` goes past stock (15 with 10 in stock). G8: an offline store renders "Page Not Found" (BUG-109). | product web | SWP-STORE-PUBLIC-POLISH (todo; BUG-103, BUG-109) | **Yes** (G3, G8) |
| C4 | Catalog: product tax, service create, services in pickers | 6 (B1, B2, B3 x2) | B1: the spec fills a **tax** field on the product form. `product-form-modal.tsx` has none and `Product` has no tax column (`schema.prisma`, model Product). B2: Schedule > Setup has no New service. `catalog-capacity-tab.tsx:873-885` sends to "Go to Store", and no "New service" exists anywhere in apps/web. B3: the invoice and quote line pickers list Products only (`commerce/invoices/new/page.tsx:105,246-247`), never booking Services. | B1 spec vs schema (needs ruling); B2, B3 product web | CATALOG-1 and SWP-SERVICE-DEPOSIT are "done", but neither scope covers B1, B2 or B3 | B2 yes; B3 yes (a service cannot be invoiced from the picker) |
| C5 | Money > Overview has no Owed-to-you / You-owe | 4 (H1, I4 x2) | `/app/financial-flow` shows Cash, Safe to spend, Overdue and Net profit only (observed: `{"cash":350,"owedToYou":null,"youOwe":0}`). Today's Pulse shows owed 600 and owe 250, so I4 ("Pulse equals Overview") fails. "You owe" reads 0 because the only payables figure is "TTD 250 Bills Due (30d)" with its amount *before* the label. TODAY-AGGREGATE scope says Pulse "equal to Money > Overview". | product web | No packet owns it (SWP-FIN-OVERVIEW-TRUTH is done but did not add the tiles) | Yes: the Overview never says what you are owed |
| C6 | Checkout ignores Settings > Getting paid | 4 (F3, G4 x2) | `book/[slug]/components/checkout-flow.tsx:81-85,111-114` has a fixed list (WiPay, PayPal, Cash) and always keeps Cash. **Bank transfer is never offered.** `metaData.cashEnabled` / `bankTransferEnabled` are written by `settings/business/payments-tab.tsx` and read by no public path, server or web (only `today.service.ts:207` reads them, for the setup tick). | product web + server (the gateways read) | none exactly (W11-STOREFRONT-PAYPAL-LIST and FU-BOOKING-PAGE-PAYMENT-METHOD are todo and adjacent) | **Yes**: a bank-transfer business cannot be paid by bank transfer online, and Cash is offered when turned off |
| C7 | Invoice share doors | 4 (E6, E7 x2) | E6: the invoice detail page has no WhatsApp share. WhatsApp exists only in the list and in `invoice-mobile-actions.tsx`, not in `commerce/invoices/[id]/page.tsx`. E7: a PAID invoice offers no customer link. Copy link is correctly hidden for PAID (`lib/commerce-status.ts:120-129`, D-256), and no "receipt link" door exists, although the server route does (`public/invoice-link/:token/receipt`). | product web | unowned (SWP-INV-DETAIL scope does not include them) | Yes (minor) |
| C8 | Public booking page: staff and deposit | 4 (F1, F4 x2) | F1: `/book/<slug>` loads staff (`book/[slug]/page.tsx:429`) but shows it only inside `CheckoutFlow`, not on the service listing. F4: no deposit text anywhere in `book/[slug]/**` after Continue, although the service stores `depositRequired` PERCENT 25 (the spec's own read-back passes). | product web | SWP-SERVICE-DEPOSIT (done; web scope was only the owner's editor) | **Yes** (F4): the customer is never told a deposit is due |
| C9 | KEY drawer (journey K, follow-on) | 4 (K3 x2, K4 phone, K2 desktop) | K3: Deep think does not POST to `/ai/.../chat`. It is a GET to `/api/v1/cortex/conscious/stream` (`components/key/chat/use-key-cognition.ts:83`), so the spec's `isChatPost` (`k-key.spec.ts:178`) can never see it. Locally the API log shows **no** conscious/stream request at all, so the click also sent nothing. Send and Enter pass. K4: **0** session-list GETs per open, because sessions now load on mount (P433, 0aa2fd94c / 1ed0ad249, 2026-11-30); the spec demands exactly 1 per open. K2 (desktop only): KEY doors outside the header (bubble, KEY cards, a nav link). | K3 spec detector + probable web bug; K4 spec over-specifies; K2 web | SWP-KEY-CHAT-WEB (done); K2: layer/KEY-shell packets | No (KEY is a follow-on journey) |
| C10 | Sales > Orders tab missing | 2 (G7 x2) | No Orders tab on /app/commerce. | packet todo | SALES-ORDERS-TAB (todo) | Missing feature |
| C11 | Decimals | 2 (E2 x2) | `commerce/invoices/new/page.tsx:155` sends `quantity: parseInt(item.quantity) \|\| 1`, while the preview uses `formNumber`. **The preview says 250, the saved invoice is 200.** No "whole units" message exists anywhere in apps/web. Since cb59202c7 (2026-05-26). | packet todo | DECIMALS-WEB + DECIMALS-SERVER (todo; D-166, BUG-008) | **Yes**: 2.5 hours is silently billed as 2, a money error |
| C12 | VAT number: web half never built | 2 (E4 x2) | No `vatNumber` anywhere in apps/web/src, so Settings > Business profile has no field. Only the server half landed (8345e5d27, P104). V1-STATUS counts VAT-BASICS (lane both) as **done** by commit subject. | product web | VAT-BASICS (status wrong) | Yes: an owner cannot enter a VAT number |
| C13 | Money in: claims not listed | 2 (H3 x2) | NAV-A2 points Money in at `/app/payments`, the Stripe/PayPal/WiPay gateway page. No web code reads the CLAIM-LOOP claims route (no "claim" UI under app/payments or app/money). CLAIM-LOOP (lane both) is counted done from its server commit (a32045757). | product web | CLAIM-LOOP (status wrong) | Yes: pending bank-transfer claims are not on Money in (they are on Today, so E8 passes) |
| C14 | Store preview and widgets cannot be framed | 2 (G9 x2) | X-Frame-Options DENY on preview and widgets (BUG-056). | packet todo | SWP-STORE-FRAME (todo) | Yes (embeds blank) |
| C15 | D7 reads the wrong screens | 2 (D7 x2) | Test bug. D7 reads Money figures from `/app/money`, which became an index under NAV-A2 (705c3ac5c, 2026-11-24; the spec is from e63bcb1a0, 2026-11-16). It also reads "revenue / money in" on Today, but the Pulse is ruled to be cash, owed to you, you owe, profit and safe-to-spend (TODAY-AGGREGATE scope); observed Today text: "Pulse Cash ... Owed to you TTD 400.00 ... You owe ...". Sales passes. Retargeting D7 to Money > Overview still needs C5. | test (and C5) | GATE-JOURNEYS-A-F spec | No |
| C-RACE | Fixed sleep, then a read that does not retry | 3 in CI (I3 x2, H9 desktop); locally +11 under load | I3: `expect(page.url())` is read synchronously right after clicking the Today link (`i-today.spec.ts:353`). A probe shows the link is correct and lands on `/app/commerce/invoices/<id>` 219 ms (phone) or 3.9 s (desktop) later. H9 and the rest of H: `openMoney` counts the doors once with `door.count()` (`h-money.spec.ts:223-225`) after `settle(1s)`. The `HubIndex` links render correctly (probe: all 5 visible) but sometimes after the count. Local-only ones of the same kind: C4 (Ctrl+K before KeyAgent mounts), E3 (invoice list read 1.5 s after goto; at 7.5 s it shows "TTD 0.00 ..."), J6, J10, F9. | test | GATE-JOURNEYS specs | No |

Total: 13+12+6+6+4+4+4+4+4+2+2+2+2+2+2+3 = **72**.

Release 0 (separate step, 1 failure):

| # | Cluster | Failures | Root cause | Kind |
|---|---|---|---|---|
| R0-A | Fixture prefix collision between the phone and desktop workers | 1 (phone, ai-disabled run 2 of `dd6fdb05a`) | `release0-live.spec.ts:75` `RUN = k25a_${Date.now().toString(36)}` with `workers: 2` in CI (`playwright.config.ts`, since 65ac939d4) runs both projects at once. CI log: both workers print `prefix k25a_mx5ekarf`. `mx5ekarf` decodes to 00:43:39.771Z, and the user's business was created 00:43:41.370Z by the other worker. The bootstrap answered `isNewBusiness:false` correctly (`identity.service.ts:2194`). Introduced with the spec (30b3bca87, 2026-11-02) once both projects ran in parallel (GATE-HARNESS). | test / CI harness |
| R0-B | 500 on onboarding complete for owner B (main `5547810c5`, key-disabled) | 1 (earlier run) | Not reproduced. See §1. | unknown |

## 3. Systemic finding: V1-STATUS marks half-built "both"-lane packets as done

`scripts/agent-memory/status.mjs` derives "done" from a code commit subject (`derivation: code-commit-subject`; 134 packets are listed as uncertain in V1-STATUS.md). At least **VAT-BASICS** and **CLAIM-LOOP** are lane both and only their server half is on main. That accounts for C12 and C13. **SWP-SERVICE-DEPOSIT** and **CATALOG-1** are done by their scope, but the journey steps their definition of done names (B and F at both widths) are still red. Per the plan, GATE-JOURNEY-RUN (todo) is where "launch journeys green at 375x812 and 1440x900" is enforced. Until then the journeys step is a RED report that P287 made a required, red check.

## 4. Proposed fix packets, ordered by CI failures turned green

| Order | Id (proposed) | Lane | Size | RED test that proves it | Turns green (CI ai-disabled) |
|---|---|---|---|---|---|
| 1 | QUICK-SALE-WEB (existing, todo) + SALES-ORDERS-TAB (existing, todo) | web | L + M | journey L1-L7, G7; web unit tests per plan | 13 + 2 = **15** (L1-L7 phone, L1-L6 desktop, G7 x2) |
| 2 | SWP-CALENDAR-TRUTH (existing, todo): Schedule's calendar click opens `BookingDetailDrawer` (names, Confirm/Complete/No-show/Cancel with who cancelled) instead of `CalendarEventDrawer` | web | M | web test: clicking a BOOKING event in `MasterCalendar` scoped to BOOKINGS renders the booking drawer with the customer name and no cuid; journey F6/F7 | **12** |
| 3 | SWP-STORE-PUBLIC-POLISH (existing, todo) + an in-stock state on store cards | web | M | catalog-grid test: an in-stock card says so; cart `+` stops at stock; offline slug renders "temporarily unavailable" | **6** (G1, G3, G8) |
| 4 | CATALOG-GAPS (new): (a) New service in Schedule > Setup (create through the existing services POST, with the deposit fields); (b) booking Services in the invoice and quote line pickers; (c) **owner question** on product-level tax: add a field, or rule the B1 step out and edit the spec | web (+ ruling) | M | b-catalog B2/B3; for (c) a ruling cited in the spec | **6** (B2, B3 now; B1 after the ruling) |
| 5 | MONEY-OVERVIEW-OWED (new): Owed to you (A/R aging) and You owe (payables) tiles on `/app/financial-flow`, from the same readers as the Pulse | web | S-M | H1 owed and owe; I4 Pulse equals Overview; a web unit test on financial-flow | **4** (H1, I4), and unblocks D7 Money |
| 6 | CHECKOUT-GETTING-PAID (new): the public gateways read returns cash/bank-transfer enablement from Getting paid; `checkout-flow.tsx` offers exactly those, adds Bank transfer (with the stored bank details), and drops Cash when it is off | both | M | server: gateways read reflects `metaData.cashEnabled`/`bankTransferEnabled`; web: `paymentMethodsFor` test; journey F3/G4 | **4** (F3, G4) |
| 7 | INVOICE-SHARE-DOORS (new): WhatsApp share on the issued invoice page (same rule as Copy link, `canShareInvoicePayLink`); "Copy receipt link" on a PAID invoice (`/public/invoice/<token>` opens the receipt) | web | S | invoice-detail-actions test; journey E6/E7 | **4** |
| 8 | PUBLIC-BOOKING-SERVICE-INFO (new): the service card on `/book/<slug>` names its staff; checkout shows the deposit due (25% of 120 = 30.00) before Place order | web | S-M | book page tests; journey F1/F4 | **4** |
| 9 | JOURNEY-SPEC-RACES (new, test): `await expect(page).toHaveURL(...)` in I3; `openMoney` waits for the door (`door.first().waitFor()` / `expect.poll`) before counting; the same in C4 (wait for the palette input), E3 (wait for the list, not `settle(1500)`), J6, J10 and F9; release0-live `RUN` plus worker index (needs authority: release0-live runs unedited as closedBy evidence) **or** `--workers=1` on the release0 step in e2e-live.yml | test / CI | S | re-run under load (`stress` or two runs in parallel): no failure from these reads | **3** in CI (I3 x2, H9) + Release 0 R0-A; and about 11 latent local ones |
| 10 | KEY-JOURNEY-K (follow-on): K3 detector also accepts the conscious/stream GET, and investigate why Deep think sent no request at all after a failed Send under AI_DISABLED (`use-key-chat-actions.ts:469-480`, `processingRef`); K4 asserts at most 1 (not exactly 1) per open; K2 desktop KEY doors | test + web | S-M | k-key K2-K4 | **4** |
| 11 | D7-SPEC-RETARGET (test): read Money > Overview (`/app/financial-flow`), not the `/app/money` index; drop "revenue" on Today (not in the Pulse ruling) or obtain a ruling adding it | test | S | D7 | **2** (after #5) |
| 12 | DECIMALS-WEB + DECIMALS-SERVER (existing, todo): `parseFloat` with 2 dp on non-stock lines, whole-units message on stock lines | both | M | E2 (saved 2.5, total 250; "whole units" shown; nothing posted for 1.5 of stock) | **2**, and fixes a live under-billing bug |
| 13 | VAT-BASICS-WEB (reopen VAT-BASICS): VAT number field in Business profile; print it on invoice page, public page, receipt and PDF when taxed | web | S-M | E4 | **2** |
| 14 | CLAIM-LOOP-WEB (reopen CLAIM-LOOP) + MONEY-IN screen: payments by method, refunds and pending claims | web | M | H3 | **2** |
| 15 | SWP-STORE-FRAME (existing, todo) | server/web | S | G9 | **2** |
| 16 | STATUS-DERIVATION (agent-memory): a lane-both packet is done only when both halves are found; re-derive VAT-BASICS, CLAIM-LOOP | tooling | S | `scripts/agent-memory/tests` | 0 (stops this recurring) |

The order counts failures only. By risk, the live production bugs come first: #12 (under-billing), #6 (checkout methods), #8 (deposit not disclosed) and #2 (no actions on future bookings).

## 5. Real production bugs users can hit today

1. **E2: decimal quantities are silently truncated.** An owner types 2.5 hours at 100. The form previews TTD 250 and saves an invoice for **TTD 200** (`invoices/new/page.tsx:155`, `parseInt`). This is a money error on every device.
2. **F3/G4: online checkout ignores Settings > Getting paid.** Bank transfer is never offered, and Cash/Manual is offered even when the owner turned cash off (`checkout-flow.tsx:81-114`).
3. **F4: the public booking flow never shows a required deposit** before the customer places the booking.
4. **F6/F7: from Schedule the owner cannot confirm, complete, mark no-show or cancel a booking that is not today.** The calendar drawer shows raw ids instead of names (BUG-120).
5. **G3/G8: the store cart lets a customer add more than the stock** (refused only at checkout), and an offline store shows "Page Not Found" instead of "temporarily unavailable".
6. **B2: an owner cannot create a service in Schedule** (only via Store). **B3: services cannot be picked as invoice or quote lines.**
7. **E4: no way to enter a VAT number** (the server supports it). **H3: bank-transfer claims are not on Money in.** **H1: Money > Overview does not show what you are owed or what you owe.**
8. **E6/E7: no WhatsApp share on an issued invoice's own page, and no receipt link on a paid invoice.**

Not product bugs: D7 (spec reads an index page and a ruled-out Today figure), I3 and H9 (test races), Release 0 R0-A (test prefix collision), K4 (spec over-specified).

## 6. How this was reproduced

Detached at `origin/main` `dd6fdb05a`. Postgres 16 + pgvector and Redis in the container. Database `keyflowos_e2e_inv` (keyflow user), `pnpm install --frozen-lockfile`, `pnpm db:generate`, the shared, db and api package builds, `pnpm db:deploy`. The server was built with `NODE_OPTIONS=--max-old-space-size=6144`. The web was built with `NEXT_PUBLIC_API_BASE_URL=http://localhost:3001` and empty Supabase/site URLs; the first build hit OOM when run in parallel with the server build and was re-run alone. The API was started exactly as e2e-live.yml starts it: `env -i`, `NODE_ENV=test AI_DISABLED=1 DISABLE_SCHEDULERS=1 HIBP_DISABLED=true RATE_LIMIT_MAX_REQUESTS=100000 KEY_DISABLED=` and a per-run `SUPABASE_JWT_SECRET`. There is no seed step: e2e-live.yml has none, and the specs seed their own tenants. Playwright ran with `E2E_LIVE=1 E2E_WEB_COMMAND=standalone E2E_BASE_URL=http://127.0.0.1:5000 E2E_VARIANT=ai-disabled CI=1` (2 workers), `--trace off` and `PW_CHROMIUM_EXECUTABLE=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome`. The key-disabled variant was not run locally; its CI log was used instead. Probes (deleted afterwards) confirmed the Money index links, the Ctrl+K palette, the invoice-list load timing, I3's navigation timing and Today's Pulse text.

Artifacts kept outside the repository (scratch artifacts): `phone-ai-disabled.{log,json}`, `desktop-ai-disabled.{log,json}`, `phone-results.txt`, `desktop-results.txt`, `ci-logs/*.log`, `ci-failed-*.txt`, `ci-errors-*.txt`, `main-journeys-counts.txt`, `api.log`.

## Appendix A. CI failed list, ai-disabled, job 143116828265 (72)
```
[phone] b-catalog.spec.ts:233 B1 Sales > Products > New creates a product (name,
[phone] b-catalog.spec.ts:338 B2 Schedule > Services > New creates a service wit
[phone] b-catalog.spec.ts:412 B3 each product and service appears exactly once i
[phone] d-quote-deposit.spec.ts:513 D7 a deposit counts in Owed and Revenue on T
[phone] e-invoice-paid.spec.ts:358 E2 quantities follow the decimals ruling: 2.5
[phone] e-invoice-paid.spec.ts:435 E4 the VAT number prints on the invoice, the 
[phone] e-invoice-paid.spec.ts:503 E6 once issued, 'WhatsApp' and 'Copy link' sh
[phone] e-invoice-paid.spec.ts:531 E7 the owner records a part payment in cash a
[phone] f-bookings.spec.ts:280 F1 /book/<slug> lists the bookable services with 
[phone] f-bookings.spec.ts:334 F3 only the payment methods enabled in Settings >
[phone] f-bookings.spec.ts:375 F4 an optional deposit can be taken 
[phone] f-bookings.spec.ts:436 F6 the booking shows in Schedule with the custome
[phone] f-bookings.spec.ts:503 F7a the owner confirms a booking, then completes 
[phone] f-bookings.spec.ts:523 F7b completing a booking whose deposit was paid b
[phone] f-bookings.spec.ts:542 F7c the customer cancelled a booking whose deposi
[phone] f-bookings.spec.ts:561 F7d the owner marks a no-show 
[phone] f-bookings.spec.ts:569 F7e the business cancels a booking whose deposit 
[phone] g-sell-online.spec.ts:442 G1 the store shows each listed product once, w
[phone] g-sell-online.spec.ts:499 G3 the cart stops at the stock, and checkout r
[phone] g-sell-online.spec.ts:611 G4 only the payment methods Settings > Getting
[phone] g-sell-online.spec.ts:724 G7 the order shows in Sales > Orders with its 
[phone] g-sell-online.spec.ts:755 G8 an offline store says 'temporarily unavaila
[phone] g-sell-online.spec.ts:786 G9 the in-app preview and the /widgets/* embed
[phone] h-money.spec.ts:279 H1 Money > Overview shows cash, owed to you, you owe
[phone] h-money.spec.ts:329 H3 Money in lists payments by method, refunds and pe
[phone] i-today.spec.ts:315 I3 the Today block lists today's bookings, due invoi
[phone] i-today.spec.ts:380 I4 Pulse equals Money > Overview 
[phone] k-key.spec.ts:380 K3 Send, Deep think and Enter all send the message 
[phone] k-key.spec.ts:410 K4 one session-list request per open of the drawer 
[phone] l-quick-sale.spec.ts:189 L1 + New > Quick sale: pick items and quantitie
[phone] l-quick-sale.spec.ts:225 L2 the sale completes in one confirm 
[phone] l-quick-sale.spec.ts:235 L3 stock goes down, and the ledger posts the sa
[phone] l-quick-sale.spec.ts:259 L4 the receipt link can be shared by WhatsApp o
[phone] l-quick-sale.spec.ts:307 L5 the sale appears in Sales > Orders and in Mo
[phone] l-quick-sale.spec.ts:332 L6 a quick sale does not count toward the invoi
[phone] l-quick-sale.spec.ts:343 L7 the quick sale works at 375px 
[desktop] b-catalog.spec.ts:233 B1 Sales > Products > New creates a product (nam
[desktop] b-catalog.spec.ts:338 B2 Schedule > Services > New creates a service w
[desktop] b-catalog.spec.ts:412 B3 each product and service appears exactly once
[desktop] d-quote-deposit.spec.ts:513 D7 a deposit counts in Owed and Revenue on
[desktop] e-invoice-paid.spec.ts:358 E2 quantities follow the decimals ruling: 2
[desktop] e-invoice-paid.spec.ts:435 E4 the VAT number prints on the invoice, th
[desktop] e-invoice-paid.spec.ts:503 E6 once issued, 'WhatsApp' and 'Copy link' 
[desktop] e-invoice-paid.spec.ts:531 E7 the owner records a part payment in cash
[desktop] f-bookings.spec.ts:280 F1 /book/<slug> lists the bookable services wit
[desktop] f-bookings.spec.ts:334 F3 only the payment methods enabled in Settings
[desktop] f-bookings.spec.ts:375 F4 an optional deposit can be taken 
[desktop] f-bookings.spec.ts:436 F6 the booking shows in Schedule with the custo
[desktop] f-bookings.spec.ts:503 F7a the owner confirms a booking, then complete
[desktop] f-bookings.spec.ts:523 F7b completing a booking whose deposit was paid
[desktop] f-bookings.spec.ts:542 F7c the customer cancelled a booking whose depo
[desktop] f-bookings.spec.ts:561 F7d the owner marks a no-show 
[desktop] f-bookings.spec.ts:569 F7e the business cancels a booking whose deposi
[desktop] g-sell-online.spec.ts:442 G1 the store shows each listed product once,
[desktop] g-sell-online.spec.ts:499 G3 the cart stops at the stock, and checkout
[desktop] g-sell-online.spec.ts:611 G4 only the payment methods Settings > Getti
[desktop] g-sell-online.spec.ts:724 G7 the order shows in Sales > Orders with it
[desktop] g-sell-online.spec.ts:755 G8 an offline store says 'temporarily unavai
[desktop] g-sell-online.spec.ts:786 G9 the in-app preview and the /widgets/* emb
[desktop] h-money.spec.ts:279 H1 Money > Overview shows cash, owed to you, you o
[desktop] h-money.spec.ts:329 H3 Money in lists payments by method, refunds and 
[desktop] h-money.spec.ts:591 H9 'Send to my accountant' asks for the accountant
[desktop] i-today.spec.ts:315 I3 the Today block lists today's bookings, due inv
[desktop] i-today.spec.ts:380 I4 Pulse equals Money > Overview 
[desktop] k-key.spec.ts:248 K2 KEY opens only from the header button (phones too
[desktop] k-key.spec.ts:380 K3 Send, Deep think and Enter all send the message 
[desktop] l-quick-sale.spec.ts:189 L1 + New > Quick sale: pick items and quantit
[desktop] l-quick-sale.spec.ts:225 L2 the sale completes in one confirm 
[desktop] l-quick-sale.spec.ts:235 L3 stock goes down, and the ledger posts the 
[desktop] l-quick-sale.spec.ts:259 L4 the receipt link can be shared by WhatsApp
[desktop] l-quick-sale.spec.ts:307 L5 the sale appears in Sales > Orders and in 
[desktop] l-quick-sale.spec.ts:332 L6 a quick sale does not count toward the inv
```

## Appendix B. CI failed list, key-disabled, job 143116827957 (65)
```
[phone] b-catalog.spec.ts:233 B1 Sales > Products > New creates a product (name,
[phone] b-catalog.spec.ts:338 B2 Schedule > Services > New creates a service wit
[phone] b-catalog.spec.ts:412 B3 each product and service appears exactly once i
[phone] d-quote-deposit.spec.ts:513 D7 a deposit counts in Owed and Revenue on T
[phone] e-invoice-paid.spec.ts:358 E2 quantities follow the decimals ruling: 2.5
[phone] e-invoice-paid.spec.ts:435 E4 the VAT number prints on the invoice, the 
[phone] e-invoice-paid.spec.ts:503 E6 once issued, 'WhatsApp' and 'Copy link' sh
[phone] e-invoice-paid.spec.ts:531 E7 the owner records a part payment in cash a
[phone] f-bookings.spec.ts:280 F1 /book/<slug> lists the bookable services with 
[phone] f-bookings.spec.ts:334 F3 only the payment methods enabled in Settings >
[phone] f-bookings.spec.ts:375 F4 an optional deposit can be taken 
[phone] f-bookings.spec.ts:436 F6 the booking shows in Schedule with the custome
[phone] f-bookings.spec.ts:503 F7a the owner confirms a booking, then completes 
[phone] f-bookings.spec.ts:523 F7b completing a booking whose deposit was paid b
[phone] f-bookings.spec.ts:542 F7c the customer cancelled a booking whose deposi
[phone] f-bookings.spec.ts:561 F7d the owner marks a no-show 
[phone] f-bookings.spec.ts:569 F7e the business cancels a booking whose deposit 
[phone] g-sell-online.spec.ts:442 G1 the store shows each listed product once, w
[phone] g-sell-online.spec.ts:499 G3 the cart stops at the stock, and checkout r
[phone] g-sell-online.spec.ts:611 G4 only the payment methods Settings > Getting
[phone] g-sell-online.spec.ts:724 G7 the order shows in Sales > Orders with its 
[phone] g-sell-online.spec.ts:755 G8 an offline store says 'temporarily unavaila
[phone] g-sell-online.spec.ts:786 G9 the in-app preview and the /widgets/* embed
[phone] h-money.spec.ts:279 H1 Money > Overview shows cash, owed to you, you owe
[phone] h-money.spec.ts:329 H3 Money in lists payments by method, refunds and pe
[phone] i-today.spec.ts:380 I4 Pulse equals Money > Overview 
[phone] l-quick-sale.spec.ts:189 L1 + New > Quick sale: pick items and quantitie
[phone] l-quick-sale.spec.ts:225 L2 the sale completes in one confirm 
[phone] l-quick-sale.spec.ts:235 L3 stock goes down, and the ledger posts the sa
[phone] l-quick-sale.spec.ts:259 L4 the receipt link can be shared by WhatsApp o
[phone] l-quick-sale.spec.ts:307 L5 the sale appears in Sales > Orders and in Mo
[phone] l-quick-sale.spec.ts:332 L6 a quick sale does not count toward the invoi
[phone] l-quick-sale.spec.ts:343 L7 the quick sale works at 375px 
[desktop] b-catalog.spec.ts:233 B1 Sales > Products > New creates a product (nam
[desktop] b-catalog.spec.ts:338 B2 Schedule > Services > New creates a service w
[desktop] b-catalog.spec.ts:412 B3 each product and service appears exactly once
[desktop] d-quote-deposit.spec.ts:513 D7 a deposit counts in Owed and Revenue on
[desktop] e-invoice-paid.spec.ts:358 E2 quantities follow the decimals ruling: 2
[desktop] e-invoice-paid.spec.ts:435 E4 the VAT number prints on the invoice, th
[desktop] e-invoice-paid.spec.ts:503 E6 once issued, 'WhatsApp' and 'Copy link' 
[desktop] e-invoice-paid.spec.ts:531 E7 the owner records a part payment in cash
[desktop] f-bookings.spec.ts:280 F1 /book/<slug> lists the bookable services wit
[desktop] f-bookings.spec.ts:334 F3 only the payment methods enabled in Settings
[desktop] f-bookings.spec.ts:375 F4 an optional deposit can be taken 
[desktop] f-bookings.spec.ts:436 F6 the booking shows in Schedule with the custo
[desktop] f-bookings.spec.ts:503 F7a the owner confirms a booking, then complete
[desktop] f-bookings.spec.ts:523 F7b completing a booking whose deposit was paid
[desktop] f-bookings.spec.ts:542 F7c the customer cancelled a booking whose depo
[desktop] f-bookings.spec.ts:561 F7d the owner marks a no-show 
[desktop] f-bookings.spec.ts:569 F7e the business cancels a booking whose deposi
[desktop] g-sell-online.spec.ts:442 G1 the store shows each listed product once,
[desktop] g-sell-online.spec.ts:499 G3 the cart stops at the stock, and checkout
[desktop] g-sell-online.spec.ts:611 G4 only the payment methods Settings > Getti
[desktop] g-sell-online.spec.ts:724 G7 the order shows in Sales > Orders with it
[desktop] g-sell-online.spec.ts:755 G8 an offline store says 'temporarily unavai
[desktop] g-sell-online.spec.ts:786 G9 the in-app preview and the /widgets/* emb
[desktop] h-money.spec.ts:279 H1 Money > Overview shows cash, owed to you, you o
[desktop] h-money.spec.ts:329 H3 Money in lists payments by method, refunds and 
[desktop] i-today.spec.ts:380 I4 Pulse equals Money > Overview 
[desktop] l-quick-sale.spec.ts:189 L1 + New > Quick sale: pick items and quantit
[desktop] l-quick-sale.spec.ts:225 L2 the sale completes in one confirm 
[desktop] l-quick-sale.spec.ts:235 L3 stock goes down, and the ledger posts the 
[desktop] l-quick-sale.spec.ts:259 L4 the receipt link can be shared by WhatsApp
[desktop] l-quick-sale.spec.ts:307 L5 the sale appears in Sales > Orders and in 
[desktop] l-quick-sale.spec.ts:332 L6 a quick sale does not count toward the inv
```

## Appendix C. CI first errors per failure (ai-disabled)
```
[phone] e2e/journeys/b-catalog.spec.ts:233:7 || TimeoutError: locator.evaluate: Timeout 20000ms exceeded.
[phone] e2e/journeys/b-catalog.spec.ts:338:7 || Error: Schedule > Services offers New service
[phone] e2e/journeys/b-catalog.spec.ts:338:7 || Error: element(s) not found
[phone] e2e/journeys/b-catalog.spec.ts:412:7 || Error: 'Consultation en3ve775' in the invoice picker ["Product...","Curry powder en3ti878","+ New"]
[phone] e2e/journeys/b-catalog.spec.ts:412:7 || Error: 'Consultation en3ve775' in the quote picker ["Select product...","Curry powder en3ti878 — TTD 18.00","+ New Item"]
[phone] e2e/journeys/d-quote-deposit.spec.ts:513:7 || Error: Today: revenue / money in
[phone] e2e/journeys/d-quote-deposit.spec.ts:513:7 || Error: Money: owed
[phone] e2e/journeys/d-quote-deposit.spec.ts:513:7 || Error: Money: revenue / money in
[phone] e2e/journeys/e-invoice-paid.spec.ts:358:7 || Error: the saved quantity
[phone] e2e/journeys/e-invoice-paid.spec.ts:358:7 || Error: the saved total
[phone] e2e/journeys/e-invoice-paid.spec.ts:358:7 || Error: a plain message that stock lines take whole units
[phone] e2e/journeys/e-invoice-paid.spec.ts:435:7 || Error: Business profile has a VAT number field
[phone] e2e/journeys/e-invoice-paid.spec.ts:435:7 || Error: element(s) not found
[phone] e2e/journeys/e-invoice-paid.spec.ts:503:7 || Error: the issued invoice offers WhatsApp (offers: ["Open navigation menu","Ask KEY","Search","New⌘N","Notifications","Home","Sales","Remind","Record Payment","Activity","Payments","Notes","Rena Payerws086
[phone] e2e/journeys/e-invoice-paid.spec.ts:531:7 || Error: the paid invoice offers a link for the customer (offers: ["Open navigation menu","Ask KEY","Search","New⌘N","Notifications","Home","Sales","Activity","Payments2","Notes","Rena Payes4ev844","Print","
[phone] e2e/journeys/f-bookings.spec.ts:280:7 || Error: the service's staff
[phone] e2e/journeys/f-bookings.spec.ts:280:7 || Error: element(s) not found
[phone] e2e/journeys/f-bookings.spec.ts:334:7 || Error: the methods offered are exactly those Getting paid enables
[phone] e2e/journeys/f-bookings.spec.ts:375:7 || Error: expect(locator).toBeVisible() failed
[phone] e2e/journeys/f-bookings.spec.ts:436:7 || Error: the staff member's name
[phone] e2e/journeys/f-bookings.spec.ts:436:7 || Error: element(s) not found
[phone] e2e/journeys/f-bookings.spec.ts:436:7 || Error: raw ids in the booking's detail (BUG-120)
[phone] e2e/journeys/f-bookings.spec.ts:503:7 || Error: the booking of Una Booketlpv506 offers '^confirm'
[phone] e2e/journeys/f-bookings.spec.ts:503:7 || Error: element(s) not found
[phone] e2e/journeys/f-bookings.spec.ts:523:7 || Error: the booking of Dana Depositetq1l966 offers '^(complete|mark (as )?complete)'
[phone] e2e/journeys/f-bookings.spec.ts:523:7 || Error: element(s) not found
[phone] e2e/journeys/f-bookings.spec.ts:542:7 || TimeoutError: page.waitForResponse: Timeout 20000ms exceeded while waiting for event "response"
[phone] e2e/journeys/f-bookings.spec.ts:561:7 || Error: the booking of Wes Bookeu8ym928 offers 'no.?show'
[phone] e2e/journeys/f-bookings.spec.ts:561:7 || Error: element(s) not found
[phone] e2e/journeys/f-bookings.spec.ts:569:7 || Error: the Cancel asks who cancelled: 'we cancelled' keeps the customer's deposit (D-26, V1-84)
[phone] e2e/journeys/f-bookings.spec.ts:569:7 || Error: page.waitForResponse: Test ended.
[phone] e2e/journeys/g-sell-online.spec.ts:442:7 || Error: 'Pepper sauce euyu3746' shows its stock state (in stock): ["📦 Product Pepper sauce euyu3746 TTD 35.00"]
[phone] e2e/journeys/g-sell-online.spec.ts:499:7 || Error: the cart's quantity, after pressing + 14 times from 1 (10 in stock)
[phone] e2e/journeys/g-sell-online.spec.ts:611:7 || Error: the methods offered are exactly those Getting paid enables
[phone] e2e/journeys/g-sell-online.spec.ts:724:7 || Error: Sales > Orders (SALES-ORDERS-TAB)
[phone] e2e/journeys/g-sell-online.spec.ts:724:7 || Error: element(s) not found
[phone] e2e/journeys/g-sell-online.spec.ts:755:7 || Error: 'temporarily unavailable' (BUG-109: 'Page Not Found')
[phone] e2e/journeys/g-sell-online.spec.ts:755:7 || Error: element(s) not found
[phone] e2e/journeys/g-sell-online.spec.ts:755:7 || Error: no 'Page Not Found'
[phone] e2e/journeys/g-sell-online.spec.ts:786:7 || TimeoutError: locator.click: Timeout 20000ms exceeded.
[phone] e2e/journeys/h-money.spec.ts:279:7 || Error: Owed to you, as the A/R aging
[phone] e2e/journeys/h-money.spec.ts:279:7 || Error: You owe, as the balance sheet's payables
[phone] e2e/journeys/h-money.spec.ts:279:7 || Error: This month's profit, as the P&L
[phone] e2e/journeys/h-money.spec.ts:329:7 || Error: the 450.00 claim waiting for confirmation
[phone] e2e/journeys/i-today.spec.ts:315:7 || Error: the invoice's page or sheet
[phone] e2e/journeys/i-today.spec.ts:380:7 || Error: Pulse's owedToYou equals Money > Overview's
[phone] e2e/journeys/i-today.spec.ts:380:7 || Error: Pulse's youOwe equals Money > Overview's
[phone] e2e/journeys/k-key.spec.ts:380:7 || Error: Deep think posts 'who owes me (Deep think f1fc3607)' to KEY's chat (BUG-040: Send and Deep think send nothing)
[phone] e2e/journeys/k-key.spec.ts:410:7 || Error: session-list requests during open 1 (BUG-043: a loop, hundreds in 30 s)
[phone] e2e/journeys/k-key.spec.ts:410:7 || Error: session-list requests during open 2 (BUG-043: a loop, hundreds in 30 s)
[phone] e2e/journeys/l-quick-sale.spec.ts:189:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:189:7 || Error: element(s) not found
[phone] e2e/journeys/l-quick-sale.spec.ts:225:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:225:7 || Error: element(s) not found
[phone] e2e/journeys/l-quick-sale.spec.ts:235:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:235:7 || Error: element(s) not found
[phone] e2e/journeys/l-quick-sale.spec.ts:259:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:259:7 || Error: element(s) not found
[phone] e2e/journeys/l-quick-sale.spec.ts:307:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:307:7 || Error: element(s) not found
[phone] e2e/journeys/l-quick-sale.spec.ts:332:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:332:7 || Error: element(s) not found
[phone] e2e/journeys/l-quick-sale.spec.ts:343:7 || Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your b
[phone] e2e/journeys/l-quick-sale.spec.ts:343:7 || Error: element(s) not found
[desktop] e2e/journeys/b-catalog.spec.ts:233:7 || TimeoutError: locator.evaluate: Timeout 20000ms exceeded.
[desktop] e2e/journeys/b-catalog.spec.ts:338:7 || Error: Schedule > Services offers New service
[desktop] e2e/journeys/b-catalog.spec.ts:338:7 || Error: element(s) not found
[desktop] e2e/journeys/b-catalog.spec.ts:412:7 || Error: 'Consultation f6gwb752' in the invoice picker ["Product...","Curry powder f6gu3934","+ New"]
[desktop] e2e/journeys/b-catalog.spec.ts:412:7 || Error: 'Consultation f6gwb752' in the quote picker ["Select product...","Curry powder f6gu3934 — TTD 18.00","+ New Item"]
[desktop] e2e/journeys/d-quote-deposit.spec.ts:513:7 || Error: Today: revenue / money in
[desktop] e2e/journeys/d-quote-deposit.spec.ts:513:7 || Error: Money: owed
[desktop] e2e/journeys/d-quote-deposit.spec.ts:513:7 || Error: Money: revenue / money in
[desktop] e2e/journeys/e-invoice-paid.spec.ts:358:7 || Error: the saved quantity
[desktop] e2e/journeys/e-invoice-paid.spec.ts:358:7 || Error: the saved total
[desktop] e2e/journeys/e-invoice-paid.spec.ts:358:7 || Error: a plain message that stock lines take whole units
[desktop] e2e/journeys/e-invoice-paid.spec.ts:435:7 || Error: Business profile has a VAT number field
[desktop] e2e/journeys/e-invoice-paid.spec.ts:435:7 || Error: element(s) not found
[desktop] e2e/journeys/e-invoice-paid.spec.ts:503:7 || Error: the issued invoice offers WhatsApp (offers: ["Ask KEY","⌘K","New⌘N","Notifications","User menu","Home","Sales"])
[desktop] e2e/journeys/e-invoice-paid.spec.ts:531:7 || Error: the paid invoice offers a link for the customer (offers: ["Ask KEY","⌘K","New⌘N","Notifications","User menu","Home"])
[desktop] e2e/journeys/f-bookings.spec.ts:280:7 || Error: the service's staff
[desktop] e2e/journeys/f-bookings.spec.ts:280:7 || Error: element(s) not found
[desktop] e2e/journeys/f-bookings.spec.ts:334:7 || Error: the methods offered are exactly those Getting paid enables
[desktop] e2e/journeys/f-bookings.spec.ts:375:7 || Error: expect(locator).toBeVisible() failed
[desktop] e2e/journeys/f-bookings.spec.ts:436:7 || Error: the staff member's name
[desktop] e2e/journeys/f-bookings.spec.ts:436:7 || Error: element(s) not found
[desktop] e2e/journeys/f-bookings.spec.ts:436:7 || Error: raw ids in the booking's detail (BUG-120)
[desktop] e2e/journeys/f-bookings.spec.ts:503:7 || Error: the booking of Una Bookfe4t8670 offers '^confirm'
[desktop] e2e/journeys/f-bookings.spec.ts:503:7 || Error: element(s) not found
[desktop] e2e/journeys/f-bookings.spec.ts:523:7 || Error: the booking of Dana Depositfe8b4961 offers '^(complete|mark (as )?complete)'
[desktop] e2e/journeys/f-bookings.spec.ts:523:7 || Error: element(s) not found
[desktop] e2e/journeys/f-bookings.spec.ts:542:7 || TimeoutError: page.waitForResponse: Timeout 20000ms exceeded while waiting for event "response"
[desktop] e2e/journeys/f-bookings.spec.ts:561:7 || Error: the booking of Wes Bookfestw425 offers 'no.?show'
[desktop] e2e/journeys/f-bookings.spec.ts:561:7 || Error: element(s) not found
[desktop] e2e/journeys/f-bookings.spec.ts:569:7 || Error: the Cancel asks who cancelled: 'we cancelled' keeps the customer's deposit (D-26, V1-84)
[desktop] e2e/journeys/f-bookings.spec.ts:569:7 || Error: page.waitForResponse: Test ended.
[desktop] e2e/journeys/g-sell-online.spec.ts:442:7 || Error: 'Pepper sauce ffiij708' shows its stock state (in stock): ["📦 Product Pepper sauce ffiij708 TTD 35.00 Pepper sauce ffiij708, made in Trinidad Add"]
[desktop] e2e/journeys/g-sell-online.spec.ts:499:7 || Error: the cart's quantity, after pressing + 14 times from 1 (10 in stock)
[desktop] e2e/journeys/g-sell-online.spec.ts:611:7 || Error: the methods offered are exactly those Getting paid enables
[desktop] e2e/journeys/g-sell-online.spec.ts:724:7 || Error: Sales > Orders (SALES-ORDERS-TAB)
[desktop] e2e/journeys/g-sell-online.spec.ts:724:7 || Error: element(s) not found
[desktop] e2e/journeys/g-sell-online.spec.ts:755:7 || Error: 'temporarily unavailable' (BUG-109: 'Page Not Found')
[desktop] e2e/journeys/g-sell-online.spec.ts:755:7 || Error: element(s) not found
[desktop] e2e/journeys/g-sell-online.spec.ts:755:7 || Error: no 'Page Not Found'
[desktop] e2e/journeys/g-sell-online.spec.ts:786:7 || TimeoutError: locator.click: Timeout 20000ms exceeded.
[desktop] e2e/journeys/h-money.spec.ts:279:7 || Error: Owed to you, as the A/R aging
[desktop] e2e/journeys/h-money.spec.ts:279:7 || Error: You owe, as the balance sheet's payables
[desktop] e2e/journeys/h-money.spec.ts:279:7 || Error: This month's profit, as the P&L
[desktop] e2e/journeys/h-money.spec.ts:329:7 || Error: the 450.00 claim waiting for confirmation
[desktop] e2e/journeys/h-money.spec.ts:591:7 || Error: Money offers 'Reports' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money)
[desktop] e2e/journeys/i-today.spec.ts:315:7 || Error: the invoice's page or sheet
[desktop] e2e/journeys/i-today.spec.ts:380:7 || Error: Pulse's cash equals Money > Overview's
[desktop] e2e/journeys/i-today.spec.ts:380:7 || Error: Pulse's owedToYou equals Money > Overview's
[desktop] e2e/journeys/i-today.spec.ts:380:7 || Error: Pulse's youOwe equals Money > Overview's
[desktop] e2e/journeys/k-key.spec.ts:248:7 || Error: KEY doors outside the header (the bubble, KEY cards, a nav link)
[desktop] e2e/journeys/k-key.spec.ts:380:7 || Error: Deep think posts 'who owes me (Deep think fman2724)' to KEY's chat (BUG-040: Send and Deep think send nothing)
[desktop] e2e/journeys/l-quick-sale.spec.ts:189:7 || Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expe
[desktop] e2e/journeys/l-quick-sale.spec.ts:189:7 || Error: element(s) not found
[desktop] e2e/journeys/l-quick-sale.spec.ts:225:7 || Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expe
[desktop] e2e/journeys/l-quick-sale.spec.ts:225:7 || Error: element(s) not found
[desktop] e2e/journeys/l-quick-sale.spec.ts:235:7 || Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expe
[desktop] e2e/journeys/l-quick-sale.spec.ts:235:7 || Error: element(s) not found
[desktop] e2e/journeys/l-quick-sale.spec.ts:259:7 || Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expe
[desktop] e2e/journeys/l-quick-sale.spec.ts:259:7 || Error: element(s) not found
[desktop] e2e/journeys/l-quick-sale.spec.ts:307:7 || Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expe
[desktop] e2e/journeys/l-quick-sale.spec.ts:307:7 || Error: element(s) not found
[desktop] e2e/journeys/l-quick-sale.spec.ts:332:7 || Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expe
[desktop] e2e/journeys/l-quick-sale.spec.ts:332:7 || Error: element(s) not found
```

## Appendix D. Journey job summaries on recent main pushes ([journeys / harness / release0] per job)
```
dd6fdb05a 2026-12-01  [72 failed/14 passed (15.0s)/1 failed] [65 failed/14 passed (11.0s)/2 passed (55.3s)] [66 failed/14 passed (11.5s)/2 passed (56.7s)] [72 failed/14 passed (14.6s)/2 passed (1.4m)]
b172da38f 2026-12-01  [67 failed/14 passed (15.0s)/2 passed (1.3m)] [73 failed/14 passed (15.0s)/2 passed (1.4m)]
f554fb4c0 2026-12-01  [66 failed/14 passed (10.7s)/2 passed (54.5s)] [72 failed/14 passed (15.7s)/2 passed (1.3m)]
90c3d61b7 2026-12-01  [69 failed/14 passed (15.4s)/2 passed (1.4m)] [70 failed/14 passed (11.4s)/2 passed (56.2s)]
4ca5d475b 2026-12-01  [71 failed/14 passed (11.7s)/2 passed (58.0s)] [66 failed/14 passed (11.4s)/2 passed (59.2s)]
5547810c5 2026-12-01  [66 failed/14 passed (10.8s)/2 passed (49.2s)] [70 failed/14 passed (11.4s)/1 failed]
faecf298b 2026-12-01  [65 failed/14 passed (11.1s)/2 passed (55.6s)] [14 passed (15.3s)/2 passed (1.4m)]
d26f34700 2026-12-01  [70 failed/14 passed (11.5s)/2 passed (55.8s)] [65 failed/14 passed (10.1s)/2 passed (53.5s)]
d93e2ddf2 2026-12-01  [67 failed/14 passed (10.9s)/2 passed (52.2s)] [73 failed/14 passed (11.6s)/2 passed (56.5s)]
04d1c6a12 2026-12-01  [72 failed/14 passed (11.9s)/2 passed (1.0m)] [68 failed/14 passed (11.1s)/2 passed (56.5s)]
70301d1c8 2026-12-01  [67 failed/14 passed (10.7s)/2 passed (49.4s)] [73 failed/14 passed (11.8s)/2 passed (1.0m)]
181616078 2026-12-01  [68 failed/14 passed (11.0s)/2 passed (59.0s)] [72 failed/14 passed (13.2s)/2 passed (1.0m)]
7c743f5c4 2026-12-01  [73 failed/14 passed (13.9s)/2 passed (1.1m)] [68 failed/14 passed (11.7s)/2 passed (1.0m)]
aef795c45 2026-12-01  [68 failed/14 passed (11.2s)/2 passed (55.1s)] [73 failed/14 passed (13.8s)/2 passed (1.2m)]
64cd54a4c 2026-12-01  [74 failed/14 passed (14.3s)/2 passed (1.3m)] [69 failed/14 passed (12.9s)/2 passed (1.1m)]
c68536d6e 2026-12-01  [70 failed/14 passed (11.2s)/2 passed (56.0s)] [73 failed/14 passed (11.4s)/2 passed (57.8s)]
05fd68aca 2026-12-01  [70 failed/14 passed (11.1s)/2 passed (54.5s)] [72 failed/14 passed (10.8s)/2 passed (1.0m)]
029ce2cfd 2026-12-01  [70 failed/14 passed (13.9s)/2 passed (59.5s)] [73 failed/14 passed (11.2s)/2 passed (56.4s)]
6d0fb04f8 2026-11-30  [71 failed/14 passed (12.6s)/2 passed (1.0m)] [70 failed/14 passed (10.6s)/2 passed (59.4s)]
0a5cf2098 2026-11-30  [69 failed/14 passed (10.0s)/2 passed (54.7s)] [73 failed/14 passed (10.8s)/2 passed (58.2s)]
3284513e2 2026-11-30  [70 failed/14 passed (13.0s)/2 passed (1.0m)] [73 failed/14 passed (12.8s)/2 passed (1.1m)] [70 failed/14 passed (10.4s)/2 passed (57.4s)] [73 failed/14 passed (11.3s)/2 passed (56.5s)]
350a1c8bc 2026-11-30  [73 failed/14 passed (11.7s)/2 passed (57.6s)] [71 failed/14 passed (11.2s)/2 passed (58.6s)]
6ee705203 2026-11-30  [75 failed/14 passed (11.1s)/2 passed (55.8s)] [78 failed/14 passed (12.1s)/2 passed (1.0m)]
32e9de2f4 2026-11-30  [74 failed/14 passed (15.0s)/2 passed (1.1m)] [78 failed/14 passed (14.2s)/2 passed (1.4m)]
d408d324d 2026-11-30  [83 failed/14 passed (15.1s)/2 passed (1.4m)] [75 failed/14 passed (10.7s)/2 passed (53.5s)]
94367fc59 2026-11-30  [78 failed/14 passed (11.7s)/2 passed (59.4s)] [74 failed/14 passed (11.4s)/2 passed (53.9s)]
7e35025ad 2026-11-30  [78 failed/14 passed (15.8s)/2 passed (1.5m)] [74 failed/14 passed (11.3s)/2 passed (54.2s)]
c61e6811e 2026-11-30  [74 failed/14 passed (10.4s)/2 passed (55.2s)] [78 failed/14 passed (10.9s)/2 passed (54.8s)]
15215f3ec 2026-11-30  [76 failed/14 passed (11.0s)/2 passed (58.3s)] [75 failed/14 passed (12.1s)/2 passed (1.1m)]
d24cddb6a 2026-11-30  [75 failed/14 passed (15.0s)/2 passed (1.3m)] [77 failed/14 passed (11.3s)/2 passed (58.3s)]
ed24a979b 2026-11-30  [78 failed/14 passed (11.2s)/2 passed (55.4s)] [74 failed/14 passed (14.0s)/2 passed (1.1m)]
e49be4610 2026-11-30  [14 passed (12.0s)/2 passed (59.2s)] [14 passed (12.1s)/2 passed (1.0m)]
15ddb1b4b 2026-11-30  [14 passed (15.3s)/2 passed (1.4m)] [14 passed (11.8s)/2 passed (1.0m)]
384ab3fd1 2026-11-30  [75 failed/14 passed (14.2s)/2 passed (1.2m)] []
f9819d7b1 2026-11-30  [76 failed/14 passed (14.8s)/2 passed (1.4m)] [79 failed/14 passed (14.3s)/2 passed (1.3m)]
dd1be01c1 2026-11-30  [76 failed/14 passed (11.3s)/2 passed (55.8s)] [75 failed/14 passed (15.3s)/2 passed (1.1m)]
286d19bc0 2026-11-29  [14 passed (14.5s)/2 passed (1.4m)] [77 failed/14 passed (11.8s)/2 passed (58.1s)]
395fd1f5b 2026-11-29  [78 failed/14 passed (11.0s)/2 passed (52.6s)] [74 failed/14 passed (15.1s)/2 passed (1.5m)]
01b3819fa 2026-11-29  [77 failed/14 passed (14.8s)/2 passed (1.3m)] [74 failed/14 passed (11.3s)/2 passed (54.2s)]
e0c9126fd 2026-11-29  [14 passed (11.8s)/2 passed (1.0m)] [14 passed (11.7s)/2 passed (58.6s)]
```

## Appendix E. Local results, phone (ai-disabled)
```
passed	journeys/a-start-business.spec.ts:250	A3 onboarding opens with the manual form at the top: name, currency (TTD or USD), timezone	13s
passed	journeys/a-start-business.spec.ts:324	A4 the 'what you sell' answer is saved on the business and sets the hubs and the bottom ba	22s
passed	journeys/a-start-business.spec.ts:377	A5 Finish setup lands on Today, with the business name and the Get set up checklist	9s
passed	journeys/a-start-business.spec.ts:166	A1 'Start free' on /pricing carries the plan and currency into /auth/signup	4s
passed	journeys/a-start-business.spec.ts:391	A6 each Get set up step opens its real page and is ticked only when the thing exists	33s
passed	journeys/a-start-business.spec.ts:448	A7 nothing is seeded into the books at onboarding; the sample is a preview	10s
passed	journeys/a-start-business.spec.ts:470	A8 day one shows no percentage, no risk count, no red badge and no 'you owe 0'	9s
passed	journeys/a-start-business.spec.ts:508	A9 no KEY drawer opens by itself	16s
passed	journeys/accountant-box-keys.spec.ts:16	AK-01: a real Escape closes the box, and the window never sees it	9s
failed	journeys/b-catalog.spec.ts:233	B1 Sales > Products > New creates a product (name, price in the business currency, tax, SK	31s
      - TimeoutError: locator.evaluate: Timeout 20000ms exceeded. / Call log: /   - waiting for getByRole('dialog').filter({ visible: true }).last().getByLabel(/^tax/i).first()
failed	journeys/b-catalog.spec.ts:338	B2 Schedule > Services > New creates a service with name, price, duration, staff and an op	28s
      - Error: Schedule > Services offers New service / expect(locator).toBeVisible() failed
failed	journeys/b-catalog.spec.ts:412	B3 each product and service appears exactly once in the invoice and the quote line picker	17s
      - Error: 'Consultation eb02v922' in the invoice picker ["Product...","Curry powder eazyz156","+ New"] / expect(received).toBe(expected) // Object.is equality
      - Error: 'Consultation eb02v922' in the quote picker ["Select product...","Curry powder eazyz156 — TTD 18.00","+ New Item"] / expect(received).toBe(expected) // Object.is equality
passed	journeys/b-catalog.spec.ts:440	B4 'Add to store' lists a product exactly once on /book/<slug>; 'Remove from store' takes 	32s
passed	journeys/b-catalog.spec.ts:484	B5 an edit shows everywhere after one reload (line picker, store page)	33s
passed	journeys/b-catalog.spec.ts:520	B6 archiving hides the item from new documents only	26s
passed	journeys/b-catalog.spec.ts:556	B7 applying a business template twice adds nothing the second time	20s
passed	journeys/c-customer.spec.ts:167	C1 add a customer, quick or full, from Customers and from the header New menu; no banner b	29s
passed	journeys/c-customer.spec.ts:220	C2 the phone number is stored in E.164 with the business's country (+1 868)	10s
passed	journeys/c-customer.spec.ts:244	C3 a refusal (duplicate phone, or no access) keeps the form open and says why	24s
failed	journeys/c-customer.spec.ts:278	C4 every link to a customer opens /app/crm/contacts/<id>: the list, Cmd/Ctrl+K, Today and 	34s
      - Error: expect(locator).toBeVisible() failed / Locator: getByPlaceholder(/search/i).filter({ visible: true }).last()
passed	journeys/c-customer.spec.ts:334	C5 the detail page shows only this customer's quotes, invoices, payments, bookings, notes 	120s
passed	journeys/c-customer.spec.ts:407	C6 labels are plain on a customer's pages: no event codes, raw ids or stored values	59s
passed	journeys/c-customer.spec.ts:459	C7 CSV import, tags, trash and undo work	51s
passed	journeys/c-customer.spec.ts:586	C8 the customer list is the first thing on screen	6s
passed	journeys/cd-whatsapp-capture.spec.ts:94	C-WA1 a pasted WhatsApp message lands on the customer's timeline, found or created by E.16	39s
passed	journeys/cd-whatsapp-capture.spec.ts:142	D-WA1 a customer captured from WhatsApp is quoted: New quote opens with them chosen	24s
passed	journeys/d-quote-deposit.spec.ts:320	D1 KEY off: the manual New quote form builds the same quote from the catalog	11s
passed	journeys/d-quote-deposit.spec.ts:360	D2 edit a draft quote	10s
passed	journeys/d-quote-deposit.spec.ts:379	D3 'WhatsApp' opens the customer's own number with the /quote/<token> link; 'Copy link' wo	14s
passed	journeys/d-quote-deposit.spec.ts:417	D4 the customer's quote page shows the business name and logo, the lines, subtotal, discou	4s
passed	journeys/d-quote-deposit.spec.ts:448	D5 the customer accepts naming the terms version; the owner sees the acceptance on Today	14s
passed	journeys/d-quote-deposit.spec.ts:479	D6 Convert on the accepted quote creates an invoice carrying the lines, tax, discount and 	13s
failed	journeys/d-quote-deposit.spec.ts:513	D7 a deposit counts in Owed and Revenue on Today, Sales and Money	24s
      - Error: Today: revenue / money in / expect(received).toBe(expected) // Object.is equality
      - Error: Money: owed / expect(received).toBe(expected) // Object.is equality
      - Error: Money: revenue / money in / expect(received).toBe(expected) // Object.is equality
passed	journeys/d-quote-deposit.spec.ts:541	D8 a part-paid invoice offers Record balance and Remind	9s
passed	journeys/d-quote-deposit.spec.ts:553	D9 bulk Void never deletes a quote	15s
failed	journeys/e-invoice-paid.spec.ts:397	E3 amounts show in the business currency everywhere	8s
      - Error: expect(received).toMatch(expected) / Expected pattern: /USD|US\$/
passed	journeys/e-invoice-paid.spec.ts:327	E1 the preview total equals the saved total for every mix of discount and tax	32s
failed	journeys/e-invoice-paid.spec.ts:358	E2 quantities follow the decimals ruling: 2.5 on a non-stock line is kept; a stock line ta	32s
      - Error: the saved quantity / expect(received).toBe(expected) // Object.is equality
      - Error: the saved total / expect(received).toBe(expected) // Object.is equality
      - Error: a plain message that stock lines take whole units / expect(locator).toBeVisible() failed
      - Error: nothing is sent for 1.5 of a stock product / expect(received).toEqual(expected) // deep equality
failed	journeys/e-invoice-paid.spec.ts:435	E4 the VAT number prints on the invoice, the receipt and the PDF whenever tax is charged	19s
      - Error: Business profile has a VAT number field / expect(locator).toBeVisible() failed
passed	journeys/e-invoice-paid.spec.ts:482	E5 a draft cannot be shared	9s
failed	journeys/e-invoice-paid.spec.ts:503	E6 once issued, 'WhatsApp' and 'Copy link' share /public/invoice/<token>	10s
      - Error: the issued invoice offers WhatsApp (offers: ["Open navigation menu","Ask KEY","Search","New⌘N","Notifications","Home","Sales","Remind","Record Payment","Activity","Payments","Notes","Rena Payej628609","Email invoice","Send reminder","Record payment","Co
failed	journeys/e-invoice-paid.spec.ts:531	E7 the owner records a part payment in cash and the balance by bank transfer; the customer	21s
      - Error: the paid invoice offers a link for the customer (offers: ["Open navigation menu","Ask KEY","Search","New⌘N","Notifications","Home","Sales","Activity","Payments2","Notes","Rena Payejeoo576","Print","Download PDF"]) / expect(received).not.toBeNull()
passed	journeys/e-invoice-paid.spec.ts:566	E8a the customer says 'I've paid by bank transfer'; Needs you shows it; Confirm records th	16s
passed	journeys/e-invoice-paid.spec.ts:566	E8b the customer says 'I've paid by bank transfer'; Needs you shows it; 'Not yet' leaves t	10s
passed	journeys/e-invoice-paid.spec.ts:663	E10 refund a manual payment (the whole payment)	11s
passed	journeys/e-invoice-paid.spec.ts:682	E11 Duplicate keeps the client, tax, discount and notes	11s
passed	journeys/e-invoice-paid.spec.ts:707	E12 'Download PDF' gives a one-invoice A4 document	11s
passed	journeys/e-invoice-paid.spec.ts:722	E13 a voided invoice's link says it is voided	5s
failed	journeys/f-bookings.spec.ts:280	F1 /book/<slug> lists the bookable services with staff and prices; the owner shares the sl	28s
      - Error: the service's staff / expect(locator).toBeVisible() failed
passed	journeys/f-bookings.spec.ts:315	F2 the time picker offers exactly the free slots the server lists	8s
failed	journeys/f-bookings.spec.ts:334	F3 only the payment methods enabled in Settings > Getting paid are offered; no PayPal for 	14s
      - Error: the methods offered are exactly those Getting paid enables / expect(received).toEqual(expected) // deep equality
      - Error: a time to pick / expect(received).toBeGreaterThan(expected)
failed	journeys/f-bookings.spec.ts:375	F4 an optional deposit can be taken	22s
      - Error: expect(locator).toBeVisible() failed / Locator:  getByText(/deposit/i).first()
failed	journeys/f-bookings.spec.ts:436	F6 the booking shows in Schedule with the customer's and the staff member's names	24s
      - Error: the staff member's name / expect(locator).toBeVisible() failed
      - Error: raw ids in the booking's detail (BUG-120) / expect(received).toEqual(expected) // deep equality
failed	journeys/f-bookings.spec.ts:503	F7a the owner confirms a booking, then completes it: the invoice bills the price	24s
      - Error: the booking of Una Bookelk4f762 offers '^confirm' / expect(locator).toBeVisible() failed
failed	journeys/f-bookings.spec.ts:523	F7b completing a booking whose deposit was paid bills the price less the deposit	32s
      - Error: the booking of Dana Depositelq5f974 offers '^(complete|mark (as )?complete)' / expect(locator).toBeVisible() failed
failed	journeys/f-bookings.spec.ts:542	F7c the customer cancelled a booking whose deposit was paid: the owner records it and the 	35s
      - TimeoutError: page.waitForResponse: Timeout 20000ms exceeded while waiting for event "response" /   476 |     await expect(cancel.first(), `the booking of ${customer} offers Cancel`).toBeVisible();
failed	journeys/f-bookings.spec.ts:561	F7d the owner marks a no-show	27s
      - Error: the booking of Wes Bookemgmb460 offers 'no.?show' / expect(locator).toBeVisible() failed
failed	journeys/f-bookings.spec.ts:569	F7e the business cancels a booking whose deposit was paid: the deposit is not forfeit	14s
      - Error: the Cancel asks who cancelled: 'we cancelled' keeps the customer's deposit (D-26, V1-84) / expect(received).toBe(expected) // Object.is equality
      - Error: page.waitForResponse: Test ended. /   476 |     await expect(cancel.first(), `the booking of ${customer} offers Cancel`).toBeVisible();
passed	journeys/f-bookings.spec.ts:598	F9 no primary button is covered at any point (customer checkout, the owner's booking and c	31s
failed	journeys/g-sell-online.spec.ts:442	G1 the store shows each listed product once, with its stock state	20s
      - Error: 'Pepper sauce endir445' shows its stock state (in stock): ["📦 Product Pepper sauce endir445 TTD 35.00"] / expect(received).toBe(expected) // Object.is equality
passed	journeys/g-sell-online.spec.ts:470	G2 the product page renders from the storefront payload and calls no missing route	21s
failed	journeys/g-sell-online.spec.ts:499	G3 the cart stops at the stock, and checkout refuses an oversell in plain words	53s
      - Error: the cart's quantity, after pressing + 14 times from 1 (10 in stock) / expect(received).toBeLessThanOrEqual(expected)
failed	journeys/g-sell-online.spec.ts:611	G4 only the payment methods Settings > Getting paid enables are offered at checkout	50s
      - Error: the methods offered are exactly those Getting paid enables / expect(received).toEqual(expected) // deep equality
passed	journeys/g-sell-online.spec.ts:650	G5 a paid order has an invoice, a payment and ledger postings, including COGS	37s
failed	journeys/g-sell-online.spec.ts:724	G7 the order shows in Sales > Orders with its number, customer, items and total in the bus	47s
      - Error: Sales > Orders (SALES-ORDERS-TAB) / expect(locator).toBeVisible() failed
failed	journeys/g-sell-online.spec.ts:755	G8 an offline store says 'temporarily unavailable'	47s
      - Error: 'temporarily unavailable' (BUG-109: 'Page Not Found') / expect(locator).toBeVisible() failed
      - Error: no 'Page Not Found' / expect(locator).toHaveCount(expected) failed
failed	journeys/g-sell-online.spec.ts:786	G9 the in-app preview and the /widgets/* embeds render; the full booking page frames only 	50s
      - Error: the preview shows the store (BUG-056: blank, X-Frame-Options DENY) / expect(locator).toBeVisible() failed
      - Error: the cart widget renders inside another site (BUG-056: X-Frame-Options DENY; it shows '') / expect(received).toBe(expected) // Object.is equality
      - Error: the booking widget renders inside another site (it shows '') / expect(received).toBe(expected) // Object.is equality
passed	journeys/g-sell-online.spec.ts:890	G10 no unearned badge on the store page	6s
passed	journeys/g-sell-online.spec.ts:903	G11 /site/<slug> redirects to /book/<slug>, also for a business that published a page in t	6s
failed	journeys/h-money.spec.ts:279	H1 Money > Overview shows cash, owed to you, you owe, this month's profit and safe-to-spen	14s
      - Error: Owed to you, as the A/R aging / expect(received).toBe(expected) // Object.is equality
      - Error: You owe, as the balance sheet's payables / expect(received).toBe(expected) // Object.is equality
passed	journeys/h-money.spec.ts:312	H2 the cash forecast on Money > Overview opens on the ledger's cash	10s
failed	journeys/h-money.spec.ts:329	H3 Money in lists payments by method, refunds and pending bank-transfer claims	20s
      - Error: Money offers 'Money in' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
      - Error: the 450.00 claim waiting for confirmation / expect(received).toMatch(expected)
failed	journeys/h-money.spec.ts:373	H4 add an expense: a category from a list, the date today in Trinidad, a receipt photo fro	11s
      - Error: Money offers 'Expenses & bills' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
passed	journeys/h-money.spec.ts:449	H5 record a bill to pay later, then pay it choosing the account and the method	20s
passed	journeys/h-money.spec.ts:496	H6 void a posted expense, with a confirm step	9s
passed	journeys/h-money.spec.ts:520	H7a marking an expense recurring creates its schedule	13s
passed	journeys/h-money.spec.ts:561	H8 report tabs switch without crashing	30s
passed	journeys/h-money.spec.ts:591	H9 'Send to my accountant' asks for the accountant's email and produces the export ZIP	14s
failed	journeys/h-money.spec.ts:677	H10 no invented figures on the Money screens	25s
      - Error: Money offers 'Expenses & bills' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
passed	journeys/i-today.spec.ts:230	I1 Today has exactly 4 blocks, served by one server read	13s
passed	journeys/i-today.spec.ts:259	I2 Needs you lists approvals and bank-transfer claims, each with its inline actions	11s
failed	journeys/i-today.spec.ts:315	I3 the Today block lists today's bookings, due invoices, tasks and orders, each one tap fr	11s
      - Error: the invoice's page or sheet / expect(received).toMatch(expected)
failed	journeys/i-today.spec.ts:380	I4 Pulse equals Money > Overview	15s
      - Error: Pulse's owedToYou equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
      - Error: Pulse's youOwe equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
passed	journeys/i-today.spec.ts:439	I5 no metaphor labels or invented statistics on a fresh business's Today	9s
passed	journeys/i-today.spec.ts:453	I6 a staff member sees only tiles for their modules, and no Pulse without revenue read	11s
passed	journeys/i-today.spec.ts:490	I7 Today's load at 375px on throttled 3G (tracked against the 3 s budget, not pass/fail)	24s
passed	journeys/j-team.spec.ts:231	J1 the owner invites by email, case-insensitive: the same address in other letters is refu	23s
passed	journeys/j-team.spec.ts:268	J2 the invite offers the role presets Admin, Front desk and Bookkeeper; each grants its ow	10s
passed	journeys/j-team.spec.ts:298	J3 the role control resets after each invite	10s
passed	journeys/j-team.spec.ts:317	J4 a pending invite looks pending and is not counted as a member	11s
passed	journeys/j-team.spec.ts:335	J5 a staff member's menu shows only the hubs they may open	9s
passed	journeys/j-team.spec.ts:349	J6 a refused screen says 'No access, ask the owner', never zeros	13s
passed	journeys/j-team.spec.ts:380	J7 staff cannot read webhook secrets or API keys, nor write stock or projects outside thei	3s
passed	journeys/j-team.spec.ts:425	J8 a removed member is told they were removed	14s
passed	journeys/j-team.spec.ts:450	J9 'My account' is the member's own account, separate from Business profile	10s
failed	journeys/j-team.spec.ts:489	J10 the Staff screen in Schedule says booking staff are not app logins	22s
      - Error: Schedule's Staff screen lists the booking staff member / expect(locator).toBeVisible() failed
skipped	journeys/k-key.spec.ts:194	K1 KEY-off: no KEY UI on any v1 screen, and Ctrl+J opens nothing	3s
passed	journeys/k-key.spec.ts:248	K2 KEY opens only from the header button (phones too) or Ctrl+J, never by itself, and neve	20s
passed	journeys/k-key.spec.ts:295	K2b Space presses the focused control (a button, a tab, a switch); on the page it is still	31s
failed	journeys/k-key.spec.ts:380	K3 Send, Deep think and Enter all send the message	32s
      - Error: Deep think posts 'who owes me (Deep think ewj8k850)' to KEY's chat (BUG-040: Send and Deep think send nothing) / expect(received).toBe(expected) // Object.is equality
failed	journeys/k-key.spec.ts:410	K4 one session-list request per open of the drawer	38s
      - Error: session-list requests during open 1 (BUG-043: a loop, hundreds in 30 s) / expect(received).toBe(expected) // Object.is equality
      - Error: session-list requests during open 2 (BUG-043: a loop, hundreds in 30 s) / expect(received).toBe(expected) // Object.is equality
failed	journeys/l-quick-sale.spec.ts:189	L1 + New > Quick sale: pick items and quantities, take cash or a bank transfer; a customer	28s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
failed	journeys/l-quick-sale.spec.ts:225	L2 the sale completes in one confirm	31s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
failed	journeys/l-quick-sale.spec.ts:235	L3 stock goes down, and the ledger posts the sale and its COGS	32s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
failed	journeys/l-quick-sale.spec.ts:259	L4 the receipt link can be shared by WhatsApp or shown as a QR code, and the customer can 	32s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
failed	journeys/l-quick-sale.spec.ts:307	L5 the sale appears in Sales > Orders and in Money > Money in	29s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
failed	journeys/l-quick-sale.spec.ts:332	L6 a quick sale does not count toward the invoice cap (the plan table)	28s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
failed	journeys/l-quick-sale.spec.ts:343	L7 the quick sale works at 375px	29s
      - Error: + New offers Quick sale (it offers ["Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your business hours","Set up a payment method","Share your booking or sto
passed	journeys/smoke.spec.ts:34	a fresh owner opens Today; no KEY UI under KEY_DISABLED; nothing covers a primary button	45s
passed	journeys/sweep-public-booking-methods.spec.ts:136	a TTD business with no PayPal and no WiPay: Cash only, while the gateway answer is pending	28s
passed	journeys/sweep-public-booking-methods.spec.ts:136	a TTD business with no PayPal and no WiPay: Cash only, while the gateway answer is pending	26s
```

## Appendix F. Local results, desktop (ai-disabled)
```
passed	journeys/a-start-business.spec.ts:250	A3 onboarding opens with the manual form at the top: name, currency (TTD or USD), timezone	16s
passed	journeys/a-start-business.spec.ts:324	A4 the 'what you sell' answer is saved on the business and sets the hubs and the bottom ba	33s
passed	journeys/a-start-business.spec.ts:377	A5 Finish setup lands on Today, with the business name and the Get set up checklist	13s
passed	journeys/a-start-business.spec.ts:166	A1 'Start free' on /pricing carries the plan and currency into /auth/signup	4s
passed	journeys/a-start-business.spec.ts:391	A6 each Get set up step opens its real page and is ticked only when the thing exists	45s
passed	journeys/a-start-business.spec.ts:448	A7 nothing is seeded into the books at onboarding; the sample is a preview	9s
passed	journeys/a-start-business.spec.ts:470	A8 day one shows no percentage, no risk count, no red badge and no 'you owe 0'	6s
passed	journeys/a-start-business.spec.ts:508	A9 no KEY drawer opens by itself	15s
passed	journeys/accountant-box-keys.spec.ts:16	AK-01: a real Escape closes the box, and the window never sees it	11s
failed	journeys/b-catalog.spec.ts:233	B1 Sales > Products > New creates a product (name, price in the business currency, tax, SK	39s
      - TimeoutError: locator.evaluate: Timeout 20000ms exceeded. / Call log: /   - waiting for getByRole('dialog').filter({ visible: true }).last().getByLabel(/^tax/i).first()
failed	journeys/b-catalog.spec.ts:338	B2 Schedule > Services > New creates a service with name, price, duration, staff and an op	28s
      - Error: Schedule > Services offers New service / expect(locator).toBeVisible() failed
failed	journeys/b-catalog.spec.ts:412	B3 each product and service appears exactly once in the invoice and the quote line picker	25s
      - Error: 'Consultation f3mch577' in the invoice picker ["Product...","Curry powder f3map708","+ New"] / expect(received).toBe(expected) // Object.is equality
      - Error: 'Consultation f3mch577' in the quote picker ["Select product...","Curry powder f3map708 — TTD 18.00","+ New Item"] / expect(received).toBe(expected) // Object.is equality
passed	journeys/b-catalog.spec.ts:440	B4 'Add to store' lists a product exactly once on /book/<slug>; 'Remove from store' takes 	29s
passed	journeys/b-catalog.spec.ts:484	B5 an edit shows everywhere after one reload (line picker, store page)	39s
passed	journeys/b-catalog.spec.ts:520	B6 archiving hides the item from new documents only	32s
passed	journeys/b-catalog.spec.ts:556	B7 applying a business template twice adds nothing the second time	25s
passed	journeys/c-customer.spec.ts:167	C1 add a customer, quick or full, from Customers and from the header New menu; no banner b	45s
passed	journeys/c-customer.spec.ts:220	C2 the phone number is stored in E.164 with the business's country (+1 868)	12s
passed	journeys/c-customer.spec.ts:244	C3 a refusal (duplicate phone, or no access) keeps the form open and says why	29s
passed	journeys/c-customer.spec.ts:278	C4 every link to a customer opens /app/crm/contacts/<id>: the list, Cmd/Ctrl+K, Today and 	61s
passed	journeys/c-customer.spec.ts:334	C5 the detail page shows only this customer's quotes, invoices, payments, bookings, notes 	133s
passed	journeys/c-customer.spec.ts:407	C6 labels are plain on a customer's pages: no event codes, raw ids or stored values	71s
passed	journeys/c-customer.spec.ts:459	C7 CSV import, tags, trash and undo work	51s
passed	journeys/c-customer.spec.ts:586	C8 the customer list is the first thing on screen	12s
passed	journeys/cd-whatsapp-capture.spec.ts:94	C-WA1 a pasted WhatsApp message lands on the customer's timeline, found or created by E.16	39s
passed	journeys/cd-whatsapp-capture.spec.ts:142	D-WA1 a customer captured from WhatsApp is quoted: New quote opens with them chosen	30s
passed	journeys/d-quote-deposit.spec.ts:320	D1 KEY off: the manual New quote form builds the same quote from the catalog	15s
passed	journeys/d-quote-deposit.spec.ts:360	D2 edit a draft quote	15s
passed	journeys/d-quote-deposit.spec.ts:379	D3 'WhatsApp' opens the customer's own number with the /quote/<token> link; 'Copy link' wo	19s
passed	journeys/d-quote-deposit.spec.ts:417	D4 the customer's quote page shows the business name and logo, the lines, subtotal, discou	3s
passed	journeys/d-quote-deposit.spec.ts:448	D5 the customer accepts naming the terms version; the owner sees the acceptance on Today	9s
passed	journeys/d-quote-deposit.spec.ts:479	D6 Convert on the accepted quote creates an invoice carrying the lines, tax, discount and 	19s
failed	journeys/d-quote-deposit.spec.ts:513	D7 a deposit counts in Owed and Revenue on Today, Sales and Money	17s
      - Error: Sales: owed / expect(received).toBe(expected) // Object.is equality
      - Error: Sales: revenue / money in / expect(received).toBe(expected) // Object.is equality
      - Error: Today: owed / expect(received).toBe(expected) // Object.is equality
      - Error: Today: revenue / money in / expect(received).toBe(expected) // Object.is equality
      - Error: Money: owed / expect(received).toBe(expected) // Object.is equality
      - Error: Money: revenue / money in / expect(received).toBe(expected) // Object.is equality
passed	journeys/d-quote-deposit.spec.ts:541	D8 a part-paid invoice offers Record balance and Remind	19s
passed	journeys/d-quote-deposit.spec.ts:553	D9 bulk Void never deletes a quote	12s
passed	journeys/e-invoice-paid.spec.ts:397	E3 amounts show in the business currency everywhere	29s
passed	journeys/e-invoice-paid.spec.ts:327	E1 the preview total equals the saved total for every mix of discount and tax	59s
failed	journeys/e-invoice-paid.spec.ts:358	E2 quantities follow the decimals ruling: 2.5 on a non-stock line is kept; a stock line ta	37s
      - Error: the saved quantity / expect(received).toBe(expected) // Object.is equality
      - Error: the saved total / expect(received).toBe(expected) // Object.is equality
      - Error: a plain message that stock lines take whole units / expect(locator).toBeVisible() failed
      - Error: nothing is sent for 1.5 of a stock product / expect(received).toEqual(expected) // deep equality
failed	journeys/e-invoice-paid.spec.ts:435	E4 the VAT number prints on the invoice, the receipt and the PDF whenever tax is charged	18s
      - Error: Business profile has a VAT number field / expect(locator).toBeVisible() failed
passed	journeys/e-invoice-paid.spec.ts:482	E5 a draft cannot be shared	9s
failed	journeys/e-invoice-paid.spec.ts:503	E6 once issued, 'WhatsApp' and 'Copy link' share /public/invoice/<token>	20s
      - Error: the issued invoice offers WhatsApp (offers: ["Ask KEY","⌘K","New⌘N","Notifications","User menu","Home","Sales"]) / expect(received).not.toBeNull()
failed	journeys/e-invoice-paid.spec.ts:531	E7 the owner records a part payment in cash and the balance by bank transfer; the customer	30s
      - Error: the paid invoice offers a link for the customer (offers: ["Ask KEY","⌘K","New⌘N","Notifications","User menu","Home"]) / expect(received).not.toBeNull()
passed	journeys/e-invoice-paid.spec.ts:566	E8a the customer says 'I've paid by bank transfer'; Needs you shows it; Confirm records th	20s
passed	journeys/e-invoice-paid.spec.ts:566	E8b the customer says 'I've paid by bank transfer'; Needs you shows it; 'Not yet' leaves t	15s
passed	journeys/e-invoice-paid.spec.ts:663	E10 refund a manual payment (the whole payment)	13s
passed	journeys/e-invoice-paid.spec.ts:682	E11 Duplicate keeps the client, tax, discount and notes	12s
passed	journeys/e-invoice-paid.spec.ts:707	E12 'Download PDF' gives a one-invoice A4 document	10s
passed	journeys/e-invoice-paid.spec.ts:722	E13 a voided invoice's link says it is voided	4s
failed	journeys/f-bookings.spec.ts:280	F1 /book/<slug> lists the bookable services with staff and prices; the owner shares the sl	27s
      - Error: the service's staff / expect(locator).toBeVisible() failed
      - Error: Your page offers /book/v62j-mx6feknl9-f1-ff7bd209 / expect(received).toBe(expected) // Object.is equality
passed	journeys/f-bookings.spec.ts:315	F2 the time picker offers exactly the free slots the server lists	6s
failed	journeys/f-bookings.spec.ts:334	F3 only the payment methods enabled in Settings > Getting paid are offered; no PayPal for 	14s
      - Error: the methods offered are exactly those Getting paid enables / expect(received).toEqual(expected) // deep equality
      - Error: a time to pick / expect(received).toBeGreaterThan(expected)
failed	journeys/f-bookings.spec.ts:375	F4 an optional deposit can be taken	24s
      - Error: expect(locator).toBeVisible() failed / Locator:  getByText(/deposit/i).first()
failed	journeys/f-bookings.spec.ts:436	F6 the booking shows in Schedule with the customer's and the staff member's names	30s
      - Error: the staff member's name / expect(locator).toBeVisible() failed
      - Error: raw ids in the booking's detail (BUG-120) / expect(received).toEqual(expected) // deep equality
failed	journeys/f-bookings.spec.ts:503	F7a the owner confirms a booking, then completes it: the invoice bills the price	29s
      - Error: the booking of Una Bookfggeq492 offers '^confirm' / expect(locator).toBeVisible() failed
failed	journeys/f-bookings.spec.ts:523	F7b completing a booking whose deposit was paid bills the price less the deposit	36s
      - Error: the booking of Dana Depositfgn85561 offers '^(complete|mark (as )?complete)' / expect(locator).toBeVisible() failed
failed	journeys/f-bookings.spec.ts:542	F7c the customer cancelled a booking whose deposit was paid: the owner records it and the 	35s
      - TimeoutError: page.waitForResponse: Timeout 20000ms exceeded while waiting for event "response" /   476 |     await expect(cancel.first(), `the booking of ${customer} offers Cancel`).toBeVisible();
failed	journeys/f-bookings.spec.ts:561	F7d the owner marks a no-show	30s
      - Error: the booking of Wes Bookfhhuv214 offers 'no.?show' / expect(locator).toBeVisible() failed
failed	journeys/f-bookings.spec.ts:569	F7e the business cancels a booking whose deposit was paid: the deposit is not forfeit	17s
      - Error: the Cancel asks who cancelled: 'we cancelled' keeps the customer's deposit (D-26, V1-84) / expect(received).toBe(expected) // Object.is equality
      - Error: page.waitForResponse: Test ended. /   476 |     await expect(cancel.first(), `the booking of ${customer} offers Cancel`).toBeVisible();
failed	journeys/f-bookings.spec.ts:598	F9 no primary button is covered at any point (customer checkout, the owner's booking and c	32s
      - Error: covered primary buttons in journey F / expect(received).toEqual(expected) // deep equality
failed	journeys/g-sell-online.spec.ts:442	G1 the store shows each listed product once, with its stock state	28s
      - Error: 'Pepper sauce fif32847' shows its stock state (in stock): ["📦 Product Pepper sauce fif32847 TTD 35.00 Pepper sauce fif32847, made in Trinidad Add"] / expect(received).toBe(expected) // Object.is equality
passed	journeys/g-sell-online.spec.ts:470	G2 the product page renders from the storefront payload and calls no missing route	21s
failed	journeys/g-sell-online.spec.ts:499	G3 the cart stops at the stock, and checkout refuses an oversell in plain words	55s
      - Error: the cart's quantity, after pressing + 14 times from 1 (10 in stock) / expect(received).toBeLessThanOrEqual(expected)
failed	journeys/g-sell-online.spec.ts:611	G4 only the payment methods Settings > Getting paid enables are offered at checkout	39s
      - Error: the methods offered are exactly those Getting paid enables / expect(received).toEqual(expected) // deep equality
passed	journeys/g-sell-online.spec.ts:650	G5 a paid order has an invoice, a payment and ledger postings, including COGS	37s
failed	journeys/g-sell-online.spec.ts:724	G7 the order shows in Sales > Orders with its number, customer, items and total in the bus	53s
      - Error: Sales > Orders (SALES-ORDERS-TAB) / expect(locator).toBeVisible() failed
failed	journeys/g-sell-online.spec.ts:755	G8 an offline store says 'temporarily unavailable'	46s
      - Error: 'temporarily unavailable' (BUG-109: 'Page Not Found') / expect(locator).toBeVisible() failed
      - Error: no 'Page Not Found' / expect(locator).toHaveCount(expected) failed
failed	journeys/g-sell-online.spec.ts:786	G9 the in-app preview and the /widgets/* embeds render; the full booking page frames only 	31s
      - Error: Your page has a preview of /book/v62j-mx6fll0823-g9-floho72 / expect(locator).toBeAttached() failed
passed	journeys/g-sell-online.spec.ts:890	G10 no unearned badge on the store page	6s
passed	journeys/g-sell-online.spec.ts:903	G11 /site/<slug> redirects to /book/<slug>, also for a business that published a page in t	10s
failed	journeys/h-money.spec.ts:279	H1 Money > Overview shows cash, owed to you, you owe, this month's profit and safe-to-spen	32s
      - Error: Money offers 'Overview' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
      - Error: Cash, as the balance sheet's cash and bank / expect(received).toBe(expected) // Object.is equality
      - Error: Owed to you, as the A/R aging / expect(received).toBe(expected) // Object.is equality
      - Error: You owe, as the balance sheet's payables / expect(received).toBe(expected) // Object.is equality
      - Error: This month's profit, as the P&L / expect(received).toBe(expected) // Object.is equality
      - Error: Safe to spend, as the safe-to-spend read / expect(received).toBe(expected) // Object.is equality
passed	journeys/h-money.spec.ts:312	H2 the cash forecast on Money > Overview opens on the ledger's cash	19s
failed	journeys/h-money.spec.ts:329	H3 Money in lists payments by method, refunds and pending bank-transfer claims	21s
      - Error: Money offers 'Money in' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
      - Error: the 450.00 claim waiting for confirmation / expect(received).toMatch(expected)
passed	journeys/h-money.spec.ts:373	H4 add an expense: a category from a list, the date today in Trinidad, a receipt photo fro	19s
failed	journeys/h-money.spec.ts:449	H5 record a bill to pay later, then pay it choosing the account and the method	30s
      - Error: Money offers 'Expenses & bills' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
passed	journeys/h-money.spec.ts:496	H6 void a posted expense, with a confirm step	17s
failed	journeys/h-money.spec.ts:520	H7a marking an expense recurring creates its schedule	22s
      - Error: Money offers 'Expenses & bills' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
failed	journeys/h-money.spec.ts:561	H8 report tabs switch without crashing	43s
      - Error: Money offers 'Reports' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
failed	journeys/h-money.spec.ts:591	H9 'Send to my accountant' asks for the accountant's email and produces the export ZIP	18s
      - Error: Money offers 'Reports' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
failed	journeys/h-money.spec.ts:677	H10 no invented figures on the Money screens	28s
      - Error: Money offers 'Overview' (NAV-A2: Money is an index of Overview, Money in, Expenses & bills, Reports and Books; /app/money lands on /app/money) / expect(received).toBeGreaterThan(expected)
passed	journeys/i-today.spec.ts:230	I1 Today has exactly 4 blocks, served by one server read	12s
passed	journeys/i-today.spec.ts:259	I2 Needs you lists approvals and bank-transfer claims, each with its inline actions	15s
failed	journeys/i-today.spec.ts:315	I3 the Today block lists today's bookings, due invoices, tasks and orders, each one tap fr	19s
      - Error: the invoice's page or sheet / expect(received).toMatch(expected)
failed	journeys/i-today.spec.ts:380	I4 Pulse equals Money > Overview	15s
      - Error: Pulse's cash equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
      - Error: Pulse's owedToYou equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
      - Error: Pulse's youOwe equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
      - Error: Pulse's profit equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
      - Error: Pulse's safeToSpend equals Money > Overview's / expect(received).toBe(expected) // Object.is equality
passed	journeys/i-today.spec.ts:439	I5 no metaphor labels or invented statistics on a fresh business's Today	10s
passed	journeys/i-today.spec.ts:453	I6 a staff member sees only tiles for their modules, and no Pulse without revenue read	12s
passed	journeys/i-today.spec.ts:490	I7 Today's load at 375px on throttled 3G (tracked against the 3 s budget, not pass/fail)	24s
passed	journeys/j-team.spec.ts:231	J1 the owner invites by email, case-insensitive: the same address in other letters is refu	32s
passed	journeys/j-team.spec.ts:268	J2 the invite offers the role presets Admin, Front desk and Bookkeeper; each grants its ow	17s
passed	journeys/j-team.spec.ts:298	J3 the role control resets after each invite	18s
passed	journeys/j-team.spec.ts:317	J4 a pending invite looks pending and is not counted as a member	18s
passed	journeys/j-team.spec.ts:335	J5 a staff member's menu shows only the hubs they may open	8s
failed	journeys/j-team.spec.ts:349	J6 a refused screen says 'No access, ask the owner', never zeros	10s
      - Error: Expenses & bills says 'No access' / expect(received).toMatch(expected)
      - Error: Expenses & bills says to ask the owner / expect(received).toMatch(expected)
passed	journeys/j-team.spec.ts:380	J7 staff cannot read webhook secrets or API keys, nor write stock or projects outside thei	4s
passed	journeys/j-team.spec.ts:425	J8 a removed member is told they were removed	14s
passed	journeys/j-team.spec.ts:450	J9 'My account' is the member's own account, separate from Business profile	15s
passed	journeys/j-team.spec.ts:489	J10 the Staff screen in Schedule says booking staff are not app logins	17s
skipped	journeys/k-key.spec.ts:194	K1 KEY-off: no KEY UI on any v1 screen, and Ctrl+J opens nothing	2s
failed	journeys/k-key.spec.ts:248	K2 KEY opens only from the header button (phones too) or Ctrl+J, never by itself, and neve	29s
      - Error: KEY doors outside the header (the bubble, KEY cards, a nav link) / expect(received).toEqual(expected) // deep equality
passed	journeys/k-key.spec.ts:295	K2b Space presses the focused control (a button, a tab, a switch); on the page it is still	37s
failed	journeys/k-key.spec.ts:380	K3 Send, Deep think and Enter all send the message	33s
      - Error: Deep think posts 'who owes me (Deep think ftecp507)' to KEY's chat (BUG-040: Send and Deep think send nothing) / expect(received).toBe(expected) // Object.is equality
passed	journeys/k-key.spec.ts:410	K4 one session-list request per open of the drawer	40s
failed	journeys/l-quick-sale.spec.ts:189	L1 + New > Quick sale: pick items and quantities, take cash or a bank transfer; a customer	30s
      - Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your bus
failed	journeys/l-quick-sale.spec.ts:225	L2 the sale completes in one confirm	34s
      - Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your bus
failed	journeys/l-quick-sale.spec.ts:235	L3 stock goes down, and the ledger posts the sale and its COGS	30s
      - Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your bus
failed	journeys/l-quick-sale.spec.ts:259	L4 the receipt link can be shared by WhatsApp or shown as a QR code, and the customer can 	30s
      - Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your bus
failed	journeys/l-quick-sale.spec.ts:307	L5 the sale appears in Sales > Orders and in Money > Money in	30s
      - Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your bus
failed	journeys/l-quick-sale.spec.ts:332	L6 a quick sale does not count toward the invoice cap (the plan table)	37s
      - Error: + New offers Quick sale (it offers ["Today","Customers","Sales","Money","Your page","Settings","KEY","Contact ⌘⇧C","From WhatsApp","Invoice ⌘⇧I","Quote","Event ⌘⇧E","Booking ⌘⇧B","Expense","Project","Flow","Home","Add a product or service","Set your bus
skipped	journeys/l-quick-sale.spec.ts:343	L7 the quick sale works at 375px	2s
passed	journeys/smoke.spec.ts:34	a fresh owner opens Today; no KEY UI under KEY_DISABLED; nothing covers a primary button	53s
passed	journeys/sweep-public-booking-methods.spec.ts:136	a TTD business with no PayPal and no WiPay: Cash only, while the gateway answer is pending	31s
passed	journeys/sweep-public-booking-methods.spec.ts:136	a TTD business with no PayPal and no WiPay: Cash only, while the gateway answer is pending	25s
```
