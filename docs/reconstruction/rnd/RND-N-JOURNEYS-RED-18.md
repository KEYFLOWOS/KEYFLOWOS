# RND-N-JOURNEYS-RED-18: why each of the 18 red journey steps fails, and the packets that turn them green

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Cluster `RND-N-JOURNEYS-RED-18`, ledger row
JOURNEYS-GREEN. It follows RND-D-V1-JOURNEYS (72 failures at `dd6fdb05a`) and does not repeat it.
Read on 2026-12-03 against `origin/main` `1e25f78e8`. The live run is e2e-live 47137947922 on main `816b520ce` (jobs
144365138266 ai-disabled, 144365139231 key-disabled). `git diff 816b520ce origin/main -- apps packages` is empty, so
every line number below holds for both commits. Spec paths are under `apps/web/e2e/journeys/`.
**Everything here is traced, not run** (no node_modules in the reading environment). Nothing here is decided.

## 0. Summary

- **Counts.** 62 failed tests (33 ai-disabled, 29 key-disabled) are 18 steps. The 4 extra ai-disabled failures are
  K2 desktop, K3 phone and desktop, K4 phone. The K legs skip themselves under KEY_DISABLED.
- **No cascade.** No journey file runs in serial mode. L1 to L7 are seven separate tests that all stop at the same
  helper line; it is one cause, not a chain.
- **Root-cause classes (first failure of each step):**
  - feature not built: 12 (B2, B3, E4, G7, H3, L1 to L7);
  - built, but different from the spec: 3 (B1, G9, K2);
  - spec defect: 3 (F4, K3, K4).
  - test-environment or seed problem: 0 today, but one is waiting behind QUICK-SALE-WEB (journey L's business, 3.4).
- **Second failures hidden behind the first** (fixing only the first line leaves the step red):
  - B1: no stock field either. B2: nothing writes the service-to-staff link, so it needs a server door.
  - E4: the spec opens Getting paid, not Business profile.
  - F4: once the two spec defects are fixed, the deposit invoice is still a DRAFT, which takes no payment. This is a
    product defect that every deposit booking from the public page meets, not only the journey.
  - G9 desktop, ai-disabled: the spec clicks an off-screen button of the KF Store drawer before it reaches the frame.
- **The "CATALOG-1 chain" is shorter than the ledger says.** CATALOG-1 (server and web) is on main, and the branch
  `origin/pkt/V1-CATALOG-1-WEB` holds nothing main lacks. Not built: SWP-STORE-FRAME, SWP-STORE-OPS-WEB,
  SALES-ORDERS-TAB, QUICK-SALE-WEB (section 2).
- **Nothing is red by design.** No step should be tagged instead of fixed (section 3.5).
- **Recommendation.** Nine packets in section 6. Seven reuse plan or ledger ids. One new id: BOOKING-DEPOSIT-ISSUED.
  Five owner questions in section 8; four of them block a step from going green (OQ-N-01 to OQ-N-04), and OQ-N-05
  covers the spec corrections that E4, F4, K3 and G9 need.

## 1. Evidence: the 18 steps

Class: NB = feature not built; DIFF = built but different from the spec; SPEC = spec defect.
"Both" = phone and desktop, in both variants. File and line of the app code are on main.

| Step | Fails on | Failing assertion (spec:line) | Root cause on main | Class | Packet |
|---|---|---|---|---|---|
| B1 product: name, price, tax, SKU, stock | both | `b-catalog.spec.ts:255`: waits 20 s for a field labelled Tax | `commerce/products/product-form-modal.tsx` labels are Name :503, Price :601, SKU :636, Inventory mode :689. No tax field, no stock field (:727-731 sends the owner to Inventory). Tax: the app is right, D-399 answers OQ-PRODUCT-TAX with one rate per document in v1. Stock (`:258`): no ruling. | DIFF | CATALOG-GAPS |
| B2 service from Schedule | both | `b-catalog.spec.ts:347`: "Schedule > Services offers New service" | `bookings/components/catalog-capacity-tab.tsx:1055-1070`: the Services header has only a "Manage in Store" link. `bookings/page.tsx:849` "Add Service" only switches tab. No service form in Schedule. Server: `site/public-service-booking-info.ts:14` says nothing writes the service-to-staff link. | NB | CATALOG-GAPS |
| B3 each item once in the pickers | both | `b-catalog.spec.ts:425` and `:436`: the service counts 0 in the invoice and quote pickers | `commerce/invoices/new/page.tsx:105, 253-255` and, for the quote sheet, `form-sections/form-line-items-section.tsx:84-90` build options from products only. Services are another table. Products pass. | NB | CATALOG-GAPS |
| E4 VAT number on invoice, receipt, PDF | both | `e-invoice-paid.spec.ts:446`: "Business profile has a VAT number field" | No `vatNumber` anywhere under `apps/web/src`. Server half is there (`identity/dto/update-business.dto.ts:167-170`, `commerce.service.ts:1948-1986`). The PDF is built in the web (`commerce/invoices/[id]/page.tsx:591`). Also: the spec opens `/app/settings/business` (`:444`), which is Getting paid (`lib/nav-config.ts:281`, `settings/business/page.tsx:61`); Business profile is `/app/profile` (`nav-config.ts:279`). | NB | VAT-BASICS (web half) |
| F4 deposit can be taken | phone | `f-bookings.spec.ts:397`: `getByText(/deposit/i).first()` is hidden | The locator resolves to the page `<title>`. The fixture's business name carries the step title ("...optional_deposit..."), and `book/[slug]/page.tsx:601` puts the business name in `document.title`. The deposit line itself is rendered (`checkout-flow.tsx:675-676, 1236-1238`). | SPEC | BOOKING-DEPOSIT-ISSUED |
| F4 (same step) | desktop | `f-bookings.spec.ts:400-401`: Place Order stays disabled | The spec never ticks the terms box. `checkout-flow.tsx:497` needs `termsAccepted`; the box is at `:1380-1387`. Journey G's helper ticks it (`g-sell-online.spec.ts:394-395`); F4 does not. | SPEC | BOOKING-DEPOSIT-ISSUED |
| G7 order in Sales > Orders | both | `g-sell-online.spec.ts:736`: "Sales > Orders (SALES-ORDERS-TAB)" | `commerce/page.tsx` has no Orders tab. | NB | SALES-ORDERS-TAB |
| G9 preview and widgets frame | phone both variants; desktop key-disabled | `g-sell-online.spec.ts:806, 868, 870`: preview blank, both widgets "refused" | `apps/web/next.config.ts:309` sends `X-Frame-Options: DENY` on every route. The preview is an iframe of `/book/<slug>` (`store/components/launch-mode.tsx:156`). The spec is right: D-186 allows the widgets. | DIFF | SWP-STORE-FRAME |
| G9 (same step) | desktop ai-disabled | `g-sell-online.spec.ts:801`: click on a "Launch" door times out, "outside of the viewport" | The door locator matches "Launch & First Revenue" in the KF Store drawer (`components/keyflowos-store-drawer.tsx:68, 283`, mounted off-screen by `app/app/layout.tsx:15`). The step stops before the frame assertions. | SPEC | SWP-STORE-FRAME, then FU-L-035 |
| H3 claims on Money in | both | `h-money.spec.ts:371`: "the 450.00 claim waiting for confirmation" | `app/payments/page.tsx` has no claim list. No web code calls the claim routes, which exist (`commerce.controller.ts:2258, 2265, 2283`). The payments, methods and refund checks pass. | NB | CLAIM-LOOP (web half) |
| K2 KEY only from the header | desktop ai-disabled | `k-key.spec.ts:261`: doors outside the header are `["KEY"]` | The More menu's "KEY" section (`lib/nav-config.ts:314-316`), shown by `layout/desktop-sidebar.tsx:280` when KEY is on. On a phone it sits in a closed drawer, so phone passes. D-150 names seven hubs without KEY; D-263 says KEY is reached from the header. | DIFF | KEY-JOURNEY-K |
| K3 Send, Deep think, Enter | phone and desktop, ai-disabled | `k-key.spec.ts:403`: "Deep think posts ... to KEY's chat" is false | Deep think is a different route by design: a GET stream (`key/chat/use-key-chat-actions.ts:462-550`, `use-key-cognition.ts:83`). The detector accepts only a POST to the chat routes (`k-key.spec.ts:178`). Send and Enter pass. | SPEC | KEY-JOURNEY-K |
| K4 one session list per open | phone ai-disabled | `k-key.spec.ts:425`: expected 1, received 0 | Sessions load when the chat shell mounts, not on each open (`key/chat/key-chat-shell.tsx:17-19`, P433). D-399 answers OQ-JRN-04: "at most one" is allowed. The spec still says exactly one. | SPEC | KEY-JOURNEY-K |
| L1 to L6 quick sale | both | `l-quick-sale.spec.ts:124` (helper `openQuickSale`): "+ New offers Quick sale" | `components/layout/new-entity-menu.tsx` has no Quick sale entry, and `app/app/commerce/quick-sale/` does not exist. The server route is on main (QUICK-SALE-SERVER, `da3b6c0fa`). | NB | QUICK-SALE-WEB (L5 also SALES-ORDERS-TAB) |
| L7 quick sale at 375px | phone, both variants | same line `:124` | Same cause. The desktop run skips itself (`l-quick-sale.spec.ts:344`). | NB | QUICK-SALE-WEB |

Variant notes:

- K2, K3, K4 are skipped under KEY_DISABLED by the spec (`k-key.spec.ts:249, 381, 411`), where K1 holds instead.
  K2 is desktop only and K4 phone only, for the layout reasons in the table.
- G9 fails everywhere, but at a different line on desktop ai-disabled. F4 fails at a different line per device; why
  the `<title>` match did not stop the desktop run is not determined.

Who it affects: every business that takes a deposit on its public page (F4, section 3.2); every Your page preview
and embedded widget (G9); owners who charge VAT (E4) or are paid by bank transfer (H3); product sellers and the
healthcare beta's counter sale (G7, L; D-393).

## 2. The CATALOG-1 chain, reconciled

| Packet | On main? | Evidence |
|---|---|---|
| CATALOG-1 server | yes | `c184f0cce` |
| CATALOG-1 web | yes | `072a5f9e0` (RED, compacted), `442da7151` (fix, compacted), merged with PR #265 (`0580db367`, 2026-11-26) |
| QUICK-SALE-SERVER | yes | `da3b6c0fa` |
| WEDGE-HIDE-STORE | yes | status `done`, `78734dee` |
| SWP-STORE-FRAME, SWP-STORE-OPS-WEB, SALES-ORDERS-TAB, QUICK-SALE-WEB | no | no fix commit names any of them; V1-STATUS `todo` for all four |

- **The branch `origin/pkt/V1-CATALOG-1-WEB`** (`0e964cc4c`, 34 commits from merge-base `0d75cd02d`) changes 48 files.
  46 are byte-identical to the tree at `442da7151`. The other two (`lib/client.ts`, `commerce/page.tsx`) differ only
  because main had moved; their added and removed lines equal the compacted commit's. The branch holds nothing main
  lacks. It can be deleted; that is the orchestrator's call, and nothing was deleted here.
- **Why V1-STATUS still shows CATALOG-1 `in-progress`.** Its derivation is `+journey-red`: census rows B1 and B3 name
  it as owner. V1-VERIFICATION marks it VERIFIED. What B1 and B3 fail on (tax, stock, services in the pickers) is
  CATALOG-GAPS scope; CATALOG-1's scope says services stay in Schedule > Services.
- **Why that blocks four packets.** SWP-STORE-FRAME `depends_on` CATALOG-1. RND-D section 3.6 found this is write-set
  ordering on `next.config.ts`, and the compacted CATALOG-1 web commit does not touch that file. `bundle.mjs
  SWP-STORE-FRAME` prints "NOT READY: a dependency is not done on main".
- **So** JOURNEYS-GREEN's `next_action` ("CATALOG-1 server and web, ...") is stale. The chain starts at
  SWP-STORE-FRAME. It opens when CATALOG-GAPS turns B1 and B3 green, or when the plan drops the dependency.
- **A ruling not yet applied.** D-399 (OQ-JRN-01) confirms moving SWP-STORE-FRAME to launch. The plan and V1-STATUS
  still say `follow-on`, and the census `known_violations.rule3` still lists it as awaiting OQ-JRN-01.

## 3. Root cause

### 3.1 Code

Section 1 gives the code line for each step. Sections 3.2 to 3.4 cover the three that need more.

### 3.2 F4: the deposit invoice is never issued

- `createInvoiceForService` creates every booking invoice as `status: 'DRAFT'` (`commerce.service.ts:662`). The public
  booking draws the deposit invoice up (`bookings.service.ts:2536-2541`) and returns a customer link for it (`:2653`).
  Nothing between those lines changes the status.
- `publicInvoiceUrl` admits a DRAFT because the link is handed out "as the invoice is issued"
  (`commerce.service.ts:5978-5986`). The public booking is one of the callers named there, and it does not issue.
- A DRAFT takes no payment: `assertInvoiceAcceptsPayment` answers 409 (`:4212-4216`), and the shareable gate answers
  null for a DRAFT (`:1740`).
- The journey already says so: the public route draws a DRAFT "which takes no payment (F4 asks for an issued one)"
  (`f-bookings.spec.ts:197-198`), and the F7 seed helper issues it by hand (`:200-202`). F4's last assertion (`:411`)
  fails on this once lines 397 and 401 are repaired. RND-D section 3.4 foresaw it for PUBLIC-BOOKING-SERVICE-INFO
  (merged, wave M209): "F4's own server assertions ... are then the next thing F4 checks."

### 3.3 B1 and B2: more than the ledger row says

- FU-L-064 (CATALOG-GAPS) is lane web: New service, services in the pickers, "product tax field after an owner ruling".
- The ruling came (D-399): no per-product tax in v1. So the tax lines leave the journey (`b-catalog.spec.ts:254-256`
  and the word in the title); the owner question itself offered "drop the expectation from the journey".
- Stock at create is in B1's title and at `:258`, and is in nobody's scope.
- B2 fills a staff member and reads it back from Edit (`b-catalog.spec.ts:355-357, 400-407`). No route writes that link,
  so CATALOG-GAPS is lane both, not web.

### 3.4 Journey L will meet the store gate

- WEDGE-HIDE-STORE (D-263): a business with no store order and no quick sale is not offered Quick sale. The gates
  "land with the entries", QUICK-SALE-WEB included (`packages/shared/src/v1-modules.ts:357-371`).
- Journey L runs on a fresh business with no earlier sale (`l-quick-sale.spec.ts:187`). Journey G had the same
  problem, and D-305 authorised one seeded earlier sale for G only (`g-sell-online.spec.ts:132-160`).
- So QUICK-SALE-WEB built to plan leaves L1 to L7 red at the same line 124: a seed-data cause that does not show yet.

### 3.5 Tagging: nothing is red by design

- Census rules (`journey-census.mjs` header; `stateFromResults`, `journey-census-lib.mjs:296`): a row is red when any
  result failed; `tagged` is only for a tagged test with no pass and no fail; a skipped step never clears red.
- K2, K3 and K4 fail where the KEY UI is on. Under KEY_DISABLED the spec skips them, which is the design. L7's
  desktop skip is also in the spec. The other 15 steps fail in both variants.
- G7, G9, K and L rows have `launch_covered: false` (D-263), which already keeps them out of the launch gate. A tag
  would hide real gaps.

### 3.6 Process

1. **A first failure hides the rest of the step** (F4, B1, B2, E4, G9). The census records red or green, not how far.
2. **Lane-both packets were counted from one side** (VAT-BASICS, CLAIM-LOOP). D-392 rule (1) now catches this.
3. **`depends_on` mixes data dependencies with write-set ordering.** One journey-red packet whose code has landed
   holds four packets that only once shared a file with it.
4. **Rulings were recorded but their edits were not made.** D-399 allowed K4 "at most one", ruled the product tax and
   confirmed a track move. The spec lines and the plan field are unchanged on main.
5. **A gate and a journey fixture were ruled apart.** D-305 seeded journey G for the store gate, not journey L.
6. **Journey fixtures put the step title in user-visible data**, so a page-wide text locator can match the page title.

## 4. Prior art

Inside the repo:

- Services: `ServiceDepositEditor` and `depositProblem` (`catalog-capacity-tab.tsx:531-564`), the service create route
  (`bookings.controller.ts:448`), the `Service.staff` relation, and the review note that the link table does not
  check the business (`public-service-booking-info.ts:24-25`).
- Line pickers: INVOICE-LINE-PAYLOAD's `documentLinePayload` helper (FU-L-080). VAT: `visibleVatNumber`.
- Claims: the three owner routes and D-333. Framing: RND-D section 3.6 and D-186.
- Store gate: `seedPastSale` (`g-sell-online.spec.ts:138-160`), `lib/api/legacy-modules.ts`, D-263, D-304, D-305.
- Spec repairs: the terms tick at `g-sell-online.spec.ts:394-395`; JOURNEY-SPEC-RACES's ratchet spec. Issuing: the
  owner's `PATCH /commerce/invoices/:id/status/sent` door, used by the F7 helper.

Outside the repo:

- Playwright: locators scoped to a region, by role, over page-wide text matches (https://playwright.dev/docs/locators).
- CSP `frame-ancestors` per route, deny by default (OWASP Clickjacking Defense Cheat Sheet,
  https://cheatsheetseries.owasp.org/cheatsheets/Clickjacking_Defense_Cheat_Sheet.html).
- WCAG 2.2, 3.3.4 Error Prevention (Legal, Financial, Data), for the deposit (https://www.w3.org/TR/WCAG22/).
- Fowler, "Eradicating Non-Determinism in Tests": every known-red test needs an owner
  (https://martinfowler.com/articles/nonDeterminism.html).

## 5. Options

| Option | What | Cost | Risk |
|---|---|---|---|
| A. Follow the ledger's order | The chain first (15 failures), then CATALOG-GAPS, K, VAT, claims. | Starts blocked: SWP-STORE-FRAME is NOT READY while B1 and B3 are red. | The six launch steps (B1 to B3, E4, F4, H3) wait behind follow-on work. F4's DRAFT defect is not owned at all. |
| **B. Launch steps first, then the chain** | CATALOG-GAPS, BOOKING-DEPOSIT-ISSUED and CLAIM-LOOP web in parallel, VAT-BASICS web after CLAIM-LOOP; then SWP-STORE-FRAME to QUICK-SALE-WEB; KEY-JOURNEY-K beside them. | Nine packets. Four can run at once (different files). | Needs owner answers for B1 stock, the F4 status and the L seed before those three go green. |
| C. Tag or relax the follow-on steps | Tag G7, G9, K, L; build only the launch six. | Smallest. | Breaks D-368 and the census rules. Hides the healthcare beta's MUST (D-393). Rejected. |

Option B also unblocks the chain by itself: CATALOG-GAPS turns B1 and B3 green, so CATALOG-1 reads `done`.

## 6. Recommendation (packets, in dependency order)

Each packet: RED first on main, then GREEN. Proof per D-265 at the wave head. No journey expectation is lowered
(D-368); every spec edit is named, with its ruling or with section 8's question.

| # | Id | Lane | Size | Track | Needs | Turns green |
|---|---|---|---|---|---|---|
| 1 | CATALOG-GAPS (FU-L-064; the plan must admit it) | both (ledger says web) | M | launch | OQ-N-01 for B1's stock | B1, B2, B3 |
| 2 | BOOKING-DEPOSIT-ISSUED (new) | both (server, journey spec) | S | launch | OQ-N-02; OQ-N-05 for the spec repairs | F4 |
| 3 | CLAIM-LOOP, web half | web | M | launch | plan dependency DECIMALS-SERVER is in progress: see the note below | H3 |
| 4 | VAT-BASICS, web half | web | S | launch | 3 (the plan makes VAT-BASICS depend on CLAIM-LOOP); OQ-N-05 for the spec repair | E4 |
| 5 | SWP-STORE-FRAME | web | S | launch (D-399; plan field to change) | packet 1 merged, or the CATALOG-1 dependency dropped; OQ-N-05 for the door locator | G9 |
| 6 | SWP-STORE-OPS-WEB | web | S | follow-on | 5 | none alone |
| 7 | SALES-ORDERS-TAB | web | M | follow-on | 6 | G7 |
| 8 | QUICK-SALE-WEB | web | M | follow-on (healthcare-beta MUST, D-393) | 7, OQ-N-03 | L1 to L7 |
| 9 | KEY-JOURNEY-K (RND-D 3.10; the plan must admit it) | web and test | S | K3 launch, rest follow-on | OQ-N-04 for K2; OQ-N-05 for K3's detector | K2, K3, K4 |

Packets 1, 2, 3 and 9 share no file and can run in parallel. 4 follows 3. 5 to 8 are a chain. All 18 steps are covered.

Plan dependencies (`V1-PLAN-RECUT.json`), checked with `bundle.mjs`: CLAIM-LOOP and VAT-BASICS both print NOT READY
today. CLAIM-LOOP depends on DECIMALS-SERVER, which is in progress; VAT-BASICS depends on CLAIM-LOOP. The web halves
recommended here read and write through server routes that are already on main (section 1, H3 and E4 rows), so the
builder must either wait for DECIMALS-SERVER to close, or ask the orchestrator to record why the web half does not need
it (a plan note, not a silent skip). Until one of the two is done, packets 3 and 4 are not ready to build.

1. **CATALOG-GAPS.** RED: a web test finds no "New service" button on Schedule > Services and no service option in
   the new-invoice and new-quote pickers; a real-DB integration test that a service saved with staff ids stores the
   link and refuses another business's staff; a web test for B1's stock field (OQ-N-01). GREEN: those pass. The dialog
   saves name, price, duration, staff and deposit under the existing deposit rule. A picked service fills description
   and price and sends no `productId`. The journey's tax lines go, citing D-399. B1, B2, B3 pass on both devices, and
   CATALOG-1 and SWP-SERVICE-DEPOSIT lose `journey_red` for B.
2. **BOOKING-DEPOSIT-ISSUED.** RED: a real-DB integration test through the public booking route with a 25% deposit
   service: the deposit invoice is not DRAFT, its link opens, and the owner's payment record is accepted. On main it
   is DRAFT and the payment answers 409. GREEN: that passes, the booking deposit suites stay green, Release 0
   unchanged. Spec repairs ride along: `f-bookings.spec.ts:397-398` scoped to the checkout region, and the terms box
   ticked before `:401`. F4 passes on both devices. Respect D-26, D-59, D-80, D-244 and FU-PAY-LINK-STATUS-GATE.
3. **CLAIM-LOOP web half.** RED: the plan's `pay-link-claim-copy.test.tsx`, plus a payments-page test: a pending
   bank-transfer claim is listed with its amount, Confirm and "Not yet". GREEN: those pass, Confirm records the
   payment once (the claim id is the idempotency key), H3 passes.
4. **VAT-BASICS web half.** RED: the plan's `public-invoice-vat.test.tsx` (does not exist), plus tests that Business
   profile has a labelled VAT number field and that the owner's invoice page and the jspdf PDF print it only when tax
   is charged. GREEN: those pass and E4 passes, with `:444` opening `/app/profile` (OQ-N-05). The plan's
   `finance/pdf-builder.ts` entry is not what E4 downloads; say so in the return.
5. **SWP-STORE-FRAME.** RED and GREEN as the plan and RND-D 3.6 give them, plus: G9 passes on desktop ai-disabled.
   The header stays a security control. GREEN means the narrow change of the plan and nothing wider: `/book/*` may be
   framed by the same origin only; only the two widget routes may be framed by other sites (D-186); every other route
   keeps `DENY`; payment steps open at top level; the header test asserts that `/app/*` still sends `DENY`.
   If the KF Store drawer still takes the click, scope the door locator at `:799` to `main` (OQ-N-05), or land
   FU-L-035 (HARNESS-REMOVAL web half) first; it removes the drawer.
6. **SWP-STORE-OPS-WEB.** As planned. It gives the orders panel its number, customer and currency for packet 7.
7. **SALES-ORDERS-TAB.** As planned (RED: no Orders tab for a products business). GREEN adds G7 on both devices.
8. **QUICK-SALE-WEB.** As planned, with RND-D 3.7's form checks. RED adds a gate test: a business with an earlier
   sale is offered Quick sale, a new one is not. GREEN: L1 to L7 pass, with journey L's business seeded (OQ-N-03).
9. **KEY-JOURNEY-K.** K4: `toBe(1)` becomes at most one (D-399). K3: RED is a web test that Deep think sends one
   stream request carrying the typed text; if it sends none, that is the product fix (RND-D 3.10); the journey's
   detector also accepts that request (OQ-N-05). K2: per OQ-N-04; RED is a nav test that finds a KEY entry outside
   the header on desktop.

**What stays red after all nine.** Nothing, if the questions take their defaults. Without an answer: B1 (OQ-N-01),
F4 (OQ-N-02), L1 to L7 (OQ-N-03), K2 (OQ-N-04); and without OQ-N-05 the spec repairs cannot ride along, so E4, F4, G9
and K3 stay red even when their code is built.

## 7. Guard

1. **Record after every wave.** `journey-census.mjs record` from the next main run, so `status.mjs` moves the owners.
2. **No page-wide text locator in a journey.** Extend JOURNEY-SPEC-RACES's ratchet spec: `page.getByText(...)` with
   `.first()` and no region scope is counted, and the count may only fall. F4's and G9's misses are this class.
3. **A ruled edit is a ledger row.** When an owner answer changes a spec line or a plan field, the same docs wave adds
   a follow-up naming the file and line. D-399's three unapplied edits are the example.
4. **Census ledgers shrink with the ruling.** Clear SWP-STORE-FRAME from `known_violations.rule3`, citing D-399.
5. **Not built here:** a plan field that separates write-set ordering from data dependencies. It is the cleaner fix
   for process cause 3, and a plan-schema change for the orchestrator to weigh.

## 8. Owner questions

**OQ-N-01. Does the product form take stock at create (journey B1)?** Today it sends the owner to Inventory.
*Recommended:* yes: a "Stock" number field, shown when the mode is Tracked, written through the existing inventory
door after the create. The alternative is a journey edit that sets stock in Inventory.

**OQ-N-02. Is a deposit invoice issued when the customer books on the public page?** Today it is a DRAFT that takes no
payment, and the customer is handed its link. *Recommended:* yes, issued (SENT) in the public booking path only, under the existing public booking rate limits and
with no new notification.

**OQ-N-03. May journey L's business be seeded with one earlier sale, as D-305 allowed for journey G?** Without it the
store gate (D-263) hides Quick sale from L's new business. *Recommended:* yes, the same `seedPastSale`; the new-business
case stays pinned in a web unit test.

**OQ-N-04. K2: does the More menu keep its "KEY" section on desktop?** *Recommended:* no. KEY opens from the header and
Ctrl+J (D-150 names seven hubs without KEY; D-263 says KEY stays reachable from the header, it does not say only); KEY's own screens are reached from inside the drawer. Follow-on track, not launch-blocking.

**OQ-N-05. May these spec corrections ride with their packets without a ruling each?** None changes an expected value:
E4 opens `/app/profile`; F4 scopes its two text locators and ticks the terms box; K3's detector also accepts the Deep
think stream request, and only when that request carries the typed text (this widens a detector, so it is named
separately in its commit); G9's door locator is scoped to `main`. *Recommended:* yes, each named in
its commit and covered by both reviews (D-368 is about relaxing; these do not).

Already ruled, not asked: B1's tax lines (D-399, OQ-PRODUCT-TAX), K4 "at most one" (D-399, OQ-JRN-04), SWP-STORE-FRAME
to launch (D-399, OQ-JRN-01).

## Not verified

A builder must run or check these first. Nothing in this record was executed.

1. The table is read from the two job logs and from code. Re-run each step locally before its RED commit.
2. F4: why `:397` passed on desktop when the `<title>` matched first on phone; whether the token page shows a DRAFT
   deposit invoice at all (only `commerce.service.ts:1740` and the payment guard were read); whether a listener or job
   issues the deposit invoice later.
3. B1: that create, edit, archive and the photo steps pass once tax and stock are settled (`:262-336` read, not run),
   and which inventory route the stock field should call.
4. B3: that the New quote sheet mounts `form-sections/form-line-items-section.tsx` at run time, as the second reader
   found by reading `billing-form-modal.tsx:26,465`.
5. E4: that the web pages already receive `vatNumber` in their payloads; only the server projections were read.
6. G9: why the Launch click failed only on desktop ai-disabled, and that e2e-live serves the production headers.
7. K2: that the matched element is the More section header (inferred from the received list `["KEY"]`). K3: whether
   Deep think sends any request in CI; the log has no network trace. K4: which mount makes desktop's one request.
8. L: that the web gate reads the legacy answer as section 3.4 expects, and that L6's cap read is taken after the seed.
9. Section 2's "byte-identical" is `git diff --stat` on 48 paths plus a sorted added/removed-line comparison of two
   files. Sizes are estimates. `bundle.mjs` was run for SWP-STORE-FRAME only.
