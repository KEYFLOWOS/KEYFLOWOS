# RND-A-ACCESS-SIGHT: who may see money, and what each route answers (gap R&D record, D-398)

- Cluster: `RND-A-ACCESS-SIGHT`, 15 follow-ups (three P0): FU-L-008, -020, -031, -041, -042, -043, -054, -055, -057,
  -060, -066, -068, -069, -070, -072.
- Evidence base: origin/main `dd6fdb05a`. Every claim below was read with `git show origin/main:<file>` or
  `git grep origin/main`. Earlier evidence: the phase 1 checks in `handoff/V1-VERIFICATION.json` (CLAIM-LOOP,
  SWP-CENSUS-MARKETPLACE, SWP-CENSUS-V1-B, FU-PROPOSAL-MONEY-TAG), the independent reviews of
  FU-STORE-ORDERS-MONEY-SCOPE-WEB, W11-WEB-INVENTORY-REFUSALS and FU-REMINDER-HONESTY-WEB, and the censuses on main
  (`REST-READ-SCOPE-CENSUS.md`, `REST-SCOPE-CENSUS-2026-11-13.md`, `public-surface`, `owner-rule-census`).
- Rulings that bind every packet here: D-100 (a member without revenue read sees no money signals at all), D-128, D-233,
  D-234 (authorization follows the data's provenance and meaning; ambiguous fails closed), D-238, D-99 and D-181
  (`connectorauth`), D-138, D-388 (general capabilities, no special cases), D-392 (nothing fake counts as real),
  D-394 (the OQ-STATE answers), D-24 (public repository: this record names route families and the missing check class,
  never request payloads).
- Nothing in product code was changed for this record.

## 0. The finding in one paragraph

Route-level scope and field-level sight are two different questions, and the repository only has a systematic answer
to the first. The REST scope censuses record, for each route, one module scope chosen by hand by the route's controller
(`marketplace` routes were given `storefront`, `command` routes `operations`), and their specs check only that the
named scope is a real module, never what fields the route returns. The read census even records the marketplace
purchase-order list as a `storefront:read` follow-up while its sibling routes enforce `expenses:write`. Money does not
live in one module: an order is storefront data that carries revenue, a command item is operations data that can carry cash and burn, a deal is
CRM data that carries sales value. So a member who legitimately reads storefront, operations or CRM data is served money
fields inside it, unless someone wrote a per-route projection. Those projections exist (W7 to W10 money signals,
FU-STORE-ORDERS-MONEY-SCOPE, the genome and KEY sight packets), each written for the routes one packet named; the
sibling route on another controller that serves the same rows was missed every time, and the next review found it.
The read census also lets a gap sit as `open` indefinitely: 37 rows on main already say "follow-up: `revenue:read`"
and have no packet. In OWASP terms this is API3:2023 Broken Object Property Level Authorization (and CWE-213, exposure
through incompatible policies), not missing authentication. One general guard, a money-sight census that knows which
fields are money from the schema, stops the class.

## 1. Gaps, one by one

### FU-L-068 (P0): the marketplace order routes serve money to members without revenue read

- **Evidence.** `apps/server/src/modules/marketplace/marketplace.controller.ts`: the order list and order detail
  (`getOrders` :158, `getOrder` :169) call `MarketplaceService.getOrders/getOrder` with no reader and no projection.
  The controller's guard chain (:31) is membership plus `ModuleScopeGuard`, and neither handler names a scope, so
  any member gets the full row: totals, item prices, payment fields. The same rows are served correctly by the site
  order routes (`site.controller.ts` :385, :415 through `StoreOrderService.listOrdersForReader` /
  `getOrderForReader`, `store-order.service.ts` :1273, :2498, with `FULFILMENT_ORDER_SELECT` and
  `redactOrderMetadataForFulfilment`). The same family on the marketplace controller also includes the store
  dashboard (`getDashboard`, revenue figures), order cross-links (`getOrderCrossLinks` :450, which says in its own
  comment that "the order, revenue, expenses, project and margin ... stay") and the contact order history (:467,
  contact visibility only). Who it affects: every member of the business without revenue read, whatever their
  storefront level (the handlers name no scope). The web review SOM-1 shows two screens still read these routes
  (store overview recent orders and the fulfilment and refund panel), so the amounts are shown on screen today.
- **Root cause.** FU-STORE-ORDERS-MONEY-SCOPE projected the routes its packet named (site). The reviews read that
  side; nobody listed every route that reads `marketplaceOrder`. The read census row for these routes says
  `storefront:read`, a module chosen by hand for the controller and never checked against the fields returned.
  Because fulfilment stays open to every member (D-112) and the site routes are also unscoped, the fix is the
  projection, not a storefront gate.
- **Prior art inside.** `listOrdersForReader`, `getOrderForReader`, `redactOrderForFulfilment` (one projection, already
  tested in `test/store-orders-money-scope.integration.test.ts`); `readsRevenueFor`
  (`genome-composites-for-reader.ts`); `BlueprintReaderInterceptor` (a response-projection interceptor that projects
  write responses identically to reads).
- **Prior art outside.** OWASP API Security Top 10 2023, API3 Broken Object Property Level Authorization
  (https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/): "cherry-pick
  specific object properties ... avoid generic methods such as to_json()". OWASP Top 10 2021 A01 Broken Access Control
  (https://owasp.org/Top10/A01_2021-Broken_Access_Control/). CWE-213 (https://cwe.mitre.org/data/definitions/213.html).
- **Options.** (a) Call the site projection from the marketplace handlers (smallest; two places now share one
  projector). (b) Route both controllers through one `OrderReadService.forReader` and delete the marketplace order
  reads (cleaner, larger). (c) Gate the marketplace order reads at revenue read (breaks fulfilment for staff: D-112
  keeps fulfilment open to every member).
- **Recommendation:** packet `FU-MONEY-SIGHT-MARKETPLACE-ORDERS` (below), option (a) for list, detail and the
  dashboard; cross-links and contact order history answer their money members only to revenue readers.

### FU-L-069 (P0) merged with the census's open money rows: money reads with no money scope at all

- **Evidence.** `apps/server/src/modules/commerce/commerce-insights.controller.ts`: the class guard is the rate
  limiter only (:16); each GET adds `AuthGuard, BusinessGuard` and no module scope. The landed-cost, margin
  (business and product), margin-history and insights-overview reads return cost, selling price and gross margin
  per product. The POST routes on the same controller (:154 to :210) already require `revenue:read`, so the
  controller disagrees with itself. The web review SOM-2 saw the Profit panel fetch the margin read for a withheld
  member. This is not one route: `REST-READ-SCOPE-CENSUS.md` on main lists **37 membership-only GET rows whose own
  reason says "follow-up: `revenue:read`"**: the ten commerce insights reads, nine AI strategic reads (dashboard,
  revenue forecast, profitability, risks, opportunities, pricing advisor, seasonal patterns, actions, weekly plan, all
  `AuthGuard, BusinessGuard` only in `ai.controller.ts` around :1143 to :1200), retainers (3), trade-ops receipts (2),
  subscriptions billing (5), product cost profile (1), SEO revenue attribution (1), catalog lists (2) and four finance
  configuration reads (chart of accounts, tax rates, exchange rates).
- **Root cause.** The read census (P143, `rest-read-scope-census.spec.ts`) made every member GET accountable, which was
  right, but `open` is a passing disposition: the census is green with 429 open rows, so "recorded" was read as
  "handled", and no ledger row was generated from an open row that names a money scope.
- **Prior art inside.** The same controller's POST routes (`@RequireModuleScope('revenue','read')` +
  `ModuleScopeGuard`); `FG-SEC-CROSS-BIZ-REV-ALS` (P313) closed the cross-business intelligence read the same way.
- **Prior art outside.** OWASP API5:2023 Broken Function Level Authorization; OWASP Authorization Cheat Sheet, "deny by
  default" and "validate permissions on every request"
  (https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html); ASVS 4.0.3 V4.1.3 (least privilege)
  and V4.1.5 (fail securely).
- **Options.** (a) Gate every row whose whole answer is money at `revenue:read` (insights money reads, AI strategic,
  retainers, receipts, cost profile, attribution) and decide the mixed ones by field. (b) Project instead of gate (the
  answers are wholly money, so a projection is an empty shape: gating is honest and simpler). (c) Leave the census as
  is and add rows to the ledger (does not stop new ones).
- **Recommendation:** packet `FU-MONEY-READ-OPEN-ROWS`, option (a). Configuration reads (chart of accounts, tax rates,
  exchange rates) are not performance signals but are only used by money screens: gate them at revenue read or
  expenses read with `@RequireModuleScope('revenue','read')` plus `@RequireAlternativeModuleScope('expenses','read')`
  (the existing alternative-scope capability, D-388), not a hand-written check in the handler.
  Subscription billing is the business's own plan spend: gate at `settings:read`, as the census's sibling rows do.
  The four risk reads that carry no money field (source risk and inventory risk, business-wide and per product) take
  `storefront:read`; the insights overview, which embeds margin cards, takes `revenue:read`. Three rows are not
  money reads and are re-dispositioned with a stated reason instead of gated: the two catalog lists return whole
  `Product` rows (money fields only the public storefront prices `price` and `compareAtPrice`; the cost profile is a
  relation and is not included) and whole `Service` rows (the public list `price` and the deposit policy shown on the
  booking page), and non-revenue screens read them; the subscription limit check
  (`SubscriptionsController.checkLimit`) is a plan-limit check with no money field. If a cost field is found on either
  path, it is projected out. The web side: the Profit panel and the AI strategic screens will get 403, so each needs a
  withheld state (D-392), in this packet or a web companion, rather than a failing panel.

### FU-L-042 (P0): two purchase-order routes lack their module scope; three census rows are stale

- **Evidence.** `marketplace.controller.ts` :299 (list purchase orders) and :310 (create a purchase order) carry no
  `@RequireModuleScope` and the create skips `assertPurchaseOrderMember`. The list answers supplier contact details,
  line prices and totals to any member; the create files a draft order (it posts no money; receipt goes through the
  gated advance route). Update (:326) and advance (:403) already require `expenses:write` (PR195-BOOKS-DOORS).
  `REST-SCOPE-CENSUS-2026-11-13.md` rows at :1937 and :1951 still say `deferred` although both routes are now
  gated, and :1941 says create is deferred to a follow-up that was never filed. The web door was removed by
  W11-WEB-INVENTORY-REFUSALS (flag-hidden), so BUG-057 is closed on the screen and open on the server (review IWR-D1).
- **Root cause.** The packet that gated the receipt doors (D-146) scoped "doors that post money", which was right
  for its finding, and left read and create to a follow-up recorded only in prose. The census accepts `deferred`
  with no expiry.
- **Prior art inside.** `updatePurchaseOrder` and `advancePurchaseOrderStatus` (same controller); `assertPurchaseOrderMember`.
- **Prior art outside.** OWASP API1:2023 BOLA / API5:2023 BFLA; ASVS V4.1.3.
- **Options.** (a) `expenses:read` on the list and `expenses:write` plus the member check on create, matching the
  siblings (D-146). (b) `operations` for both (D-40 names operations for the procurement module's own routes; these
  are the marketplace's purchase-order routes, whose siblings use expenses). (c) Refuse both while the procurement
  module is hidden (the hidden-module refusal belongs to NAV-B-HIDE).
- **Recommendation:** packet `FU-PURCHASE-ORDER-SCOPE`, option (a), plus the three stale census rows moved to
  `applied`. The web still fetches the purchase-order list in three screens (`inventory/page.tsx` :78,
  `commerce/components/commerce-inventory-wrapper.tsx` :56, `marketplace/components/inventory-command-center.tsx`
  :303). Even though they are flag-hidden today, the packet states what each shows once the list is gated: a withheld
  state for a member without expenses read, not an empty list or an error panel (D-392).

### FU-L-054 (P1): command items carry money to operations readers

- **Evidence.** `finance-intelligence.service.ts` :806 to :870 mirrors every FIN8 detection into `CommandItem` with
  `category 'MONEY'`, the detection text (cash, burn, runway in the business currency; the comment at :46 to :51 says
  so), `expectedValue` (the amount), `impactScore` (derived from the amount, so a proxy of it) and a fixed currency.
  `command-generator.service.ts` writes invoice and quote totals and expense amounts into `expectedValue` the same
  way (:83 to :157). `command.controller.ts` serves every item to `operations:read` (D-40). `CommandService` applies a
  contact-visibility filter (the V1-08 rule, `contactVisibilityFilter`) to these reads but no money projection.
- **Root cause.** The command spine was designed as a cross-module mirror; its read rule was decided by the spine's
  own module, and the writers copy money in as text and numbers. W11-RUNWAY-LEDGER-CASH added a separate
  `commandBody` text so other-currency figures stay out, which shows the problem was seen and handled for one detector
  field only. D-394 (OQ-STATE-01) rules the strip.
- **Prior art inside.** `commandBody` (FIN8's alternative text for the mirror); `withoutStoredMoney` (CRM's
  money-free projection of a stored row, `crm.service.ts` :242); the contact-visibility filter in `CommandService`
  (a per-reader projection on the same reads, so the hook already exists).
- **Prior art outside.** OWASP API3:2023 (property-level authorization on every read of a mirrored record);
  data-minimisation at the copy point (GDPR Art. 5(1)(c) as a design principle: do not copy a field where its reader
  rule cannot follow it).
- **Options.** (a) Read-side projection: for a reader without revenue read, an item whose category is `MONEY`, whose
  source module is finance or commerce, or whose `expectedValue` is set, is served with `expectedValue`, `currency`
  and `impactScore` null and a money-free title and description (stored at write as `moneyFreeTitle` /
  `moneyFreeDescription`, fail closed to a neutral line when absent). (b) Write-side: never copy figures into the
  mirror; the item links to its source and the source's own rule applies (cleaner, loses the figures for revenue
  readers on the command screen). (c) Hide money items from non-revenue readers entirely (simplest, but staff lose the
  task that a receipt is missing, which carries no amount).
- **Recommendation:** packet `FU-COMMAND-ITEM-MONEY-SIGHT`, option (a). It covers every writer, not only FIN8.

### FU-L-055 (P1): status-based money figures on the Sales screen, and deal values

- **Evidence.** The question was raised in ORCHESTRATOR-STATE on 2026-11-22 without a file reference, and D-394
  (OQ-STATE-03) approved "the proposed small packet". On main the Sales hub (`/app/commerce`, nav module `revenue`)
  reads `GET commerce/.../stats`, which is gated at `revenue:read` (`commerce-ai.controller.ts` :39 to :44), so the
  KPI strip's status breakdown (paid, outstanding, overdue) is not served to a member without revenue read. What is
  served: deal values. `crm-deals.controller.ts` (list deals, one deal, contact deals, forecast, velocity) answers
  `Deal.value` and the forecast's value sums to `crm:read`; `crm-deals.service.ts` withholds by contact visibility
  only. The deal pipeline's per-stage totals are therefore the status-based money figures a CRM-only member sees.
- **Root cause.** D-100 was applied to the contact record (W7 to W10) but not to deals; D-234 names "sales volume and
  values ... forecasts" as finance, which reaches deals, and no packet read deals against it.
- **Prior art inside.** `contact-insight.service.ts` :567 already withholds lifetime value because it "adds paid
  invoices to won deals", so won deal value is treated as money in one place and served in another.
- **Options.** (a) Withhold deal value and every value aggregate below revenue read (literal D-234). (b) Keep the value
  a rep typed on an open deal, withhold won and lost values and all aggregates (forecast, stage sums, velocity value).
  (c) Leave deals open and fix only the web screen.
- **Recommendation:** packet `FU-SALES-MONEY-WITHHELD` (server and web), option (a). D-234 already decides it (sales
  values and forecasts need revenue read; ambiguous fails closed), so OQ-RND-A-01 is record-only and does not block
  the packet. A business that wants its sales roles to see deal values grants them revenue read in role settings
  (D-388: configured per business, not special-cased). Option (b) would be an owner exception to D-234 and is not
  built unless the owner asks.

### FU-L-041 (P1): untagged legacy proposals are still decided by wording

- **Evidence.** `genome-finance-scope.ts` :497 to :530 (`isFinancialProposal`): a row with `carriesMoney` null goes
  through the text heuristic; a legacy row whose action type or module is on the non-money lists and whose text the
  heuristic does not recognise as money is served to a member without revenue read. Phase 1 (batch 2) notes that the
  packet's own definition of done said "untagged rows fail closed; no wording case decides alone", and that its test
  section 3 asserts such a row is visible. The legacy migration writer named in the write set was not in the diff.
- **Root cause.** The structural tag fixed new rows; the old rows were left on the heuristic the tag replaced, and the
  test pinned that behaviour instead of the definition of done.
- **Prior art inside.** `isStructurallyFinancialProposal`, the creation-time tagger and
  `proposal-money-tag-census.spec.ts` (every writer stamps the tag).
- **Prior art outside.** OWASP Authorization Cheat Sheet, "deny by default"; D-227/D-234 in this repository say the
  same.
- **Options.** (a) One-off backfill that stamps `carriesMoney` on legacy rows from structure only, then treat null as
  financial. (b) Treat null as financial now with no backfill (hides some harmless legacy proposals from non-revenue
  readers; acceptable under D-234). (c) Keep the heuristic for legacy rows (contradicts the definition of done).
- **Recommendation:** packet `FU-PROPOSAL-LEGACY-FAIL-CLOSED`, (b) first then (a) in the same packet; the test that
  asserts a legacy row visible is changed to assert it withheld, and the RETURN says so as an intended reversal under
  D-234, not a weakened gate.

### FU-L-020 (P1): the bare-id invoice read serves soft-deleted invoices

- **Evidence.** `commerce.controller.ts` :1036 to :1043 (`GET commerce/invoices/:invoiceId`) calls
  `CommerceService.getInvoiceForViewer` (:1758), which calls `isBareIdAccessOpen` (:1779, selects `businessId` only)
  and then `getInvoiceWithBusiness` (:1687), which reads with no scope (`readOperatorInvoice(invoiceId)`). The tenant
  route reads with `{ businessId, deletedAt: null }` (:1717). So a revenue reader of the business opens a deleted
  invoice by id; the same `isBareIdAccessOpen` gate also fronts the payment status poll and the checkout payables
  (`payments.service.ts` :1125, :4418). Same-tenant only; no cross-tenant exposure.
- **Root cause.** Soft delete is a per-query filter, so each read path must remember it; the bare-id path was rebuilt
  for D-379 (who may open it) and the lifecycle filter was not part of that question.
- **Prior art inside.** `readOperatorInvoice(invoiceId, scope)` already takes the scope; the tenant path passes
  `deletedAt: null`.
- **Prior art outside.** Prisma soft-delete extension pattern
  (https://www.prisma.io/docs/orm/prisma-client/client-extensions/middleware/soft-delete-middleware); ASVS V4.2.1
  (sensitive data access by direct reference).
- **Options.** (a) `isBareIdAccessOpen` selects `deletedAt` and closes on a deleted row (one fix covers all three
  callers). (b) Filter in `getInvoiceWithBusiness` only (misses the status poll). (c) A client extension that filters
  `deletedAt` for every invoice read (wide; the trash and restore reads need deleted rows).
- **Recommendation:** packet `FU-BARE-ID-INVOICE-LIVE`, option (a).

### FU-L-043 (P1, resolves to reconcile): the connector authenticate route's check differs from the plain ruling text

- **Evidence.** `connector.controller.ts` :223 to :238: a connector that is already connected answers its status to any
  member; otherwise `assertConnectorBindingAuthority` (:149) requires settings admin, with gmail and the Google Suite
  connections answered first by their owner rules (D-11, D-42, D-99). D-181 says connect, sync and test need settings
  admin; its amendment A1 keeps the status reads open to every member, and `R0-CMF6-K04`
  (`gmail-connect-binding.integration.test.ts` :1928) pins the open status answer.
  `sweep-credential-writers-r2-scope.integration.test.ts` :331 to :349 pins the refusal for a member without
  settings admin on a binding connector.
- **Root cause.** None in code: the census reason and the ruling text describe one rule in two ways.
- **Recommendation:** packet `FU-CONNECTOR-AUTH-RECONCILE` (docs and one test): the census row cites D-181 (A1),
  D-11 and D-99; add one integration case for a non-Google OAuth connector that is not connected (member without
  settings admin refused). No product change. If the connector status reads later move to `settings:read` (the read
  census proposes it), the open status answer here moves with them.

### FU-L-057 (P1): redaction prefixes

- **Evidence.** `core/security/redaction.ts`: the identifier exemption ruled by D-394 (OQ-STATE-25) is already on
  main (`IDENTIFIER_KEY` :315, applied in `deepRedact` :342). The provider-key pattern (:249) covers `sk-ant-`,
  `sk-proj-`, `sk-svcacct-`, `sk-admin-`, `xoxb-`, `ghp_`, `github_pat_` and generic `sk-`; it does not cover the three
  prefixes the ruling adds (the three provider key prefixes listed in D-394, OQ-STATE-25).
- **Prior art outside.** GitHub secret scanning's supported patterns
  (https://docs.github.com/en/code-security/secret-scanning/introduction/supported-secret-scanning-patterns) and the
  gitleaks rule set, which use the same prefixes.
- **Recommendation:** packet `FU-REDACTION-KEY-PREFIXES` (XS). Test inputs are assembled at run time from fragments
  so the repository never contains a string that a secret scanner reads as a live key (D-24).

### FU-L-031 (P1): CLAIM-LOOP web half

- **Evidence.** Phase 1 batch 1: the server half is on main (`CommerceController.listPaymentClaims`, applied at
  `revenue:write`, pinned in the read census), but no web code calls the claims routes; Money in
  (`app/payments/page.tsx`) has no pending-claims list, and the write set's pay-link claim copy test does not exist.
- **Access angle.** The list and the confirm and "not yet" actions are revenue-write doors; the screen must not render
  them for a revenue reader without write (the server answers 403, and a button that always fails is a D-392 defect).
- **Recommendation:** packet `FU-CLAIM-LOOP-WEB` (web, M), as the original write set, with the module-level gate from
  `useMemberModuleLevels` (`hooks/use-app-layout.ts` :619).

### FU-L-060 and FU-L-066 (P1, merged): Money > Overview has no "Owed to you" and "You owe"; journey D7 reads the wrong screen

- **Evidence.** `JOURNEYS-RED-ROOT-CAUSE-2026-12-02.md` cluster C5 (H1, I4) and C15 (D7). The Overview page reads
  `GET finance/.../overview` (`financial-flow/page.tsx` :277), the same reader the Pulse uses
  (`today.service.ts` :1068 to :1081: `outstandingInvoices`, `billsDue`), but renders neither figure. D7 reads the
  `/app/money` index, which NAV-A2 turned into an index page.
- **Access angle.** Both screens sit under the revenue module and the Pulse is null without revenue read (D-57); the
  new tiles must take their withheld state from the same overview answer, not from a second client-side rule.
- **Recommendation:** one packet `MONEY-OVERVIEW-OWED` (web, S) that adds the two tiles from the overview fields and
  retargets D7 in a second commit (the retarget is a test-only change that cannot go green before the tiles exist).

### FU-L-070 and FU-L-072 (P1, merged): money screens that draw invented numbers, and money components nothing mounts

- **Evidence.** `store/components/customers-panel.tsx` :183 plots a fixed series of six values labelled as the last six
  months beside the real average order value. The same class: `budgeting/page.tsx` :225 draws "Budget performance"
  bars from a fixed array with a fixed current month (nav Money > Budgets); `components/key/KeyBusinessHealth.tsx`
  :192 and :452 falls back to a mock context with revenue sparklines when its fetch fails (nothing imports it today).
  `money/components/money-action-cards.tsx` is imported nowhere; a stem-based import scan of `apps/web/src/app` and
  `components` finds about 188 files nothing imports, about 20 of them money screens left behind by NAV-A2 (approximate:
  barrel re-exports can hide an import, so the packet uses a real import graph).
- **Root cause.** `no-fabricated-screens.spec.ts` catches a whole screen with no data source; it does not catch a
  screen that has a data source and also draws a fixed series. Nothing checks for unreachable components.
- **Prior art outside.** Knip (https://knip.dev) for unused files and exports.
- **Recommendation:** packet `FU-WEB-MONEY-HONESTY` (web, S): remove the fixed series (or draw real history where the
  server already serves it) and extend `no-fabricated-screens.spec.ts` (section 3). The unmounted money components,
  and every other unreachable web file, are deleted by RND-B packet 4 (DEAD-FAKE-SUCCESS-DELETE), the one dead-code
  deletion packet; unreachable components are counted by the one web reachability census, RND-C packet 15a's rule D
  (cross-record reconciliation below).

### FU-L-008 (P3, absorbed into the guard): the scope census is slow

- **Evidence.** `rest-scope-census.spec.ts` (3,330 lines) and `rest-read-scope-census.spec.ts` (968 lines) each walk and
  parse every server source file with the TypeScript compiler inside synchronous test cases; 44 spec and test files
  call `ts.createSourceFile` and none share a parsed route index.
- **Recommendation:** the guard packet builds one shared route index (parsed once per test run) that the existing two
  censuses and the new one read. Vitest runs spec files in separate workers, so a module-level shared index would not
  share a parse across files: the index is cached on disk keyed by file content hash, or built once in `globalSetup`.
  That closes FU-L-008 and keeps a third census from adding a third full parse.

## 2. Packets, ordered by risk

| # | Packet | Priority | Lane | Size | Closes | RED (fails on main) | GREEN | Rulings |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `FU-MONEY-SIGHT-MARKETPLACE-ORDERS` | P0 | server | M | FU-L-068 (and review SOM-1 server side) | Real-DB integration through HTTP: two actors, a member with storefront read and revenue none, and a member with storefront none and revenue none, each read the marketplace order list, one order, the store dashboard and the order cross-links; a deep key walk finds no field from the money registry (section 3) and no payment field. On main the list and detail carry `total`, item prices and payment fields for both. The money registry comes from packet 7; if packet 7 has not landed, the test uses an explicit key list that packet 7 later replaces. | Same tests pass; a revenue reader's answers are byte-identical to today's (control case); the site and marketplace reads call one projector. | D-100, D-234, D-112, D-388, D-24 |
| 2 | `FU-MONEY-READ-OPEN-ROWS` | P0 | server | M | FU-L-069 and the 37 open read-census rows that name `revenue:read` | Real-DB integration through HTTP: a member with revenue none gets 403 from one representative read of each family (insights margin, insights overview, AI strategic forecast, retainers list, receipts list, product cost profile); on main each answers 200 with figures. | Every listed row leaves `open`: the money reads are `applied` at `revenue:read` (or `settings:read` for the business's own subscription billing); the catalog lists and the subscription limit check are re-dispositioned with a stated reason (public prices / no money field), or projected if a cost field is found on the path; the census spec fails if any `open` row names `revenue:read`; revenue readers unchanged. Configuration reads use `@RequireAlternativeModuleScope`; the Profit panel and AI strategic screens show a withheld state. | D-100, D-128, D-233, D-234, D-388, D-392 |
| 3 | `FU-PURCHASE-ORDER-SCOPE` | P0 | server | S | FU-L-042 (BUG-057 server remainder) | Real-DB integration through HTTP: a member with expenses none lists purchase orders (main 200, expected 403) and creates one (main 201, expected 403); a platform super-admin who is not a member cannot create one. | Both routes gated like their siblings; census rows :1937, :1941, :1951 become `applied`; the three web screens that fetch the list (inventory page, commerce inventory wrapper, inventory command center) show a withheld state for a member without expenses read. | D-146, D-46, D-40 (reading recorded), D-392, D-24 |
| 4 | `FU-COMMAND-ITEM-MONEY-SIGHT` | P1 | server | S | FU-L-054 | Real-DB integration through HTTP: after a FIN8 scan and the command generator run on a business with an overdue invoice and a cash-risk detection, a member with operations read and revenue none lists, opens and pages the due list; no money-registry field, no currency amount in title or description. Main serves cash, burn, runway and amounts. | Every command read applies one projector; writers store a money-free text; the projector fails closed when it is absent. | D-100, D-394 (OQ-STATE-01), D-234, D-107, D-40 |
| 5 | `FU-SALES-MONEY-WITHHELD` | P1 | server + web | S | FU-L-055 | Real-DB integration through HTTP: a member with crm read and revenue none lists deals, opens one, reads forecast and velocity; deal value and value sums absent (D-234 as written, option (a)). Web unit test: the pipeline shows counts and no amounts in the withheld state. | Server projection on the deals reads; web pipeline and Sales screens show the withheld state. | D-100, D-234, D-388; OQ-RND-A-01 (record only) |
| 6 | `FU-PROPOSAL-LEGACY-FAIL-CLOSED` | P1 | server | S | FU-L-041 | Real-DB integration: a legacy proposal (`carriesMoney` null) with a non-money action and wording the heuristic does not read as money is withheld from a revenue-none reader; main serves it. | Null is financial; the backfill stamps legacy rows from structure; the old visibility assertion is replaced, and the RETURN names the reversal. | D-226, D-227, D-234, D-238 |
| 7 | `GUARD-MONEY-SIGHT-CENSUS` | P1 (start in parallel with 1 to 3) | server | M | FU-L-008 and the class | The census spec run on main fails and lists the unaccounted money-bearing routes (section 3). | Every money-bearing member route is gated, projected through a registered projector, or carries a `money-exempt` row with a reason class or ruling; the pending list only shrinks; one shared route index (disk cache keyed by content hash, or built in `globalSetup`); the money-field registry is a committed file with a drift check; the name rule, expected false-positive classes and known blind spots are published with the census. | D-100, D-234, D-310, D-388 |
| 8 | `FU-BARE-ID-INVOICE-LIVE` | P1 | server | XS | FU-L-020 | Real-DB integration through HTTP: the owner soft-deletes an invoice, then opens it by bare id (main 200, expected 404) and polls its payment status (expected the same answer as an unknown id). | One check in `isBareIdAccessOpen` covers all three callers. | D-379, D-374, D-95 |
| 9 | `FU-REDACTION-KEY-PREFIXES` | P1 | server | XS | FU-L-057 | Unit: run-time-assembled strings with each of the three ruled prefixes are replaced by the secret marker; main leaves them. | Pattern extended; linear-time spec still holds. | D-394 (OQ-STATE-25), D-24 |
| 10 | `FU-CLAIM-LOOP-WEB` | P1 | web | M | FU-L-031 | Web unit tests: Money in lists pending claims with Confirm and "Not yet" for a revenue writer, hides the doors for a revenue reader without write; the pay-link claim copy test. Both absent on main. | As the CLAIM-LOOP write set. | CLAIM-LOOP rulings, D-392 |
| 11 | `MONEY-OVERVIEW-OWED` | P1 | web | S | FU-L-060, FU-L-066 | Web unit test on `financial-flow`: "Owed to you" and "You owe" render the overview's `outstandingInvoices` and `billsDue`; journeys H1, I4, then D7 retargeted. | H1, I4, D7 green in the live journey run. | D-57, TODAY-AGGREGATE scope, D-392 |
| 12 | `FU-WEB-MONEY-HONESTY` | P1 | web | S | FU-L-070 (FU-L-072's deletions go to RND-B packet 4) | The extended `no-fabricated-screens.spec.ts` fails on main naming the customers panel series and the budgeting chart. | Fixed series removed or replaced by real data; the guard green. No deletions and no reachability census here: RND-B packet 4 deletes the dead money components and RND-C packet 15a counts unreachable files. Runs after wave M202 (PR #409) merges, because M202 edits `customers-panel.tsx`. | D-392 |
| 13 | `FU-CONNECTOR-AUTH-RECONCILE` | P2 | server (test, census text) | XS | FU-L-043 | Integration: a member without settings admin starting a non-Google OAuth connector that is not connected is refused (expected to pass on main: a pin, not a RED; recorded as such). | Census reason cites D-181 A1, D-11, D-99. | D-181, D-11, D-99 |

Ordering notes: 1 to 3 are open reads or writes of money or supplier data today. 4 and 5 are the same leak on
mirrored or adjacent data. 7 should start at once in ratchet mode (section 3), so that 1 to 5 shrink a pinned list
instead of hunting by hand; it is listed after the P0 fixes only because it does not itself close a leak. Packet 1's
RED uses packet 7's money registry, or an explicit key list until that registry lands. Packet 5 is not blocked by an
owner question: D-234 decides it (section 5). Packet 13 is the only one whose test is a pin rather than a RED: the code
already does what the rulings say.

## 3. The guard: a money-sight census

### Design

- **What it scans.** Every member route under `apps/server/src` (GET and SSE first; write routes' responses in a
  second phase, as `BlueprintReaderInterceptor` showed write responses can echo withheld fields), read from one shared
  route index (cached on disk by file content hash, or built once in `globalSetup`, because Vitest runs spec files in
  separate workers): the controller's and handler's guards, the enforced `@RequireModuleScope`, the handler body, the
  controller's private helpers, and one hop into the service methods it calls (the same reach as the read census's
  secret-read detector, `rest-read-scope-census.spec.ts`).
- **How it decides a field is money.** From the schema, not from wording. A registry (`money-fields.ts`, a committed
  file that the spec regenerates in memory from `packages/db/prisma/schema.prisma` and compares, failing on drift; the
  spec never writes it) lists every numeric or decimal field whose name is in a money
  vocabulary (total, subtotal, amount, price, cost, revenue, margin, balance, fee, tax, discount, paid, owed, profit,
  value, budget, salary, payout, refund, cash, burn, runway, and their camel-case compounds), plus fields annotated
  `/// @money` in the schema for derived signals the names do not show (lead score with invoice terms, payment
  reliability, finance DNA scores: D-100, D-233), minus fields annotated `/// @money-public` (catalogue prices shown on
  the public storefront). The exact name rule is published with the census: a naive rule over the schema matches 108
  models and 210 numeric fields, against the 68 models measured below, so the stricter rule used must be written down.
  `/// @money` and `/// @money-public` are a new convention (the schema already uses `///` doc comments; comments do
  not change migrations). A route is money-bearing when its reach reads a registry model with no `select`, with a
  `select` or `_sum`/`_avg` that names a registry field, or returns an object literal with a registry key. The same
  registry feeds the integration tests' deep key walk (`expectNoMoneyKeys`), so the census and the tests cannot
  disagree about what money is.
- **How a route passes.** (1) An enforced `revenue:read` or `expenses:read` scope. (2) A registered projector on its
  reach: `MONEY_PROJECTORS` lists the functions that withhold money for a reader (`withoutStoredMoney`,
  `getOrderForReader`, `listOrdersForReader`, `blueprintForReader`, `projectAiMemoryRowsForReader`, the command-item
  projector to come); the census checks the projector is called on the path, and each projector must have a test with
  a revenue-none reader. (3) A row in `MONEY-SIGHT-CENSUS.md` with disposition `money-exempt` and a reason class
  (`public-price`, `config-not-performance`, `platform-admin`, `own-record`, `count-only`) or a ruling (`D-<n>`).
  (4) In ratchet mode only, a `pending` row naming the packet that will fix it.
- **How it avoids false positives.** It reads `select` objects, so a fulfilment select passes. It ignores pagination
  `total` keys unless they come from a sum over a registry field. Platform-admin routes (`AdminGuard`) are a reason
  class, not a failure. Public catalogue prices are annotated out in the schema, where a reviewer sees the decision.
  Negative controls (as RCEN-04 does): a synthetic route reading a money model whole fails, the same with a fulfilment
  select passes, a fake projector name fails, a `money-exempt` row with no reason fails, a stale row fails. Expected
  false-positive classes, each triaged to a reason class or a `select` rather than an ad hoc exception:
  - counters named with the vocabulary (`totalTokens`, `totalRows`, `totalRecipients`, `totalCustomers`,
    `paidInvoiceCount`), and pagination `total`/`_count`;
  - non-currency budgets and hours (`budgetHours`, `estimatedTotalHours`, the token budget in AI usage);
  - rates and percentages that are configuration (`taxRate`, `defaultTaxRate`, `discountValue` as a percent);
  - scores and targets of goals (`targetValue`, `baselineValue`, `scoreValue`);
  - public catalogue prices (`Product.price`, `compareAtPrice`, service prices);
  - platform-admin cost reads;
  - CRM reads projected two hops away.
- **What it cannot see.** A name-based registry also has false negatives: money inside `Json` columns
  (`PurchaseOrder.items` with `unitPrice`, order `metadata`), money in free text (`CommandItem.title`/`description`,
  the AI strategic narratives, proposals), aggregates under non-vocabulary keys built in a second-hop service, raw SQL,
  provider and LLM output, and derived proxies without an annotation (`CommandItem.impactScore`). The census finds
  money-bearing routes; it cannot prove the absence of money in text, so money-free text needs its own test (as packet 4
  has).
- **How it stops the class.** No `open` disposition: a money-bearing route is gated, projected, exempt with a reason,
  or pending with a packet id; the pending count is pinned and may only fall. A new route that serves money with none
  of these fails CI on the pull request that adds it, which is the review step that missed the sibling routes every
  time before.

### What it would flag on main today (first estimate, not reproduced)

A throwaway approximation of the scan above (TypeScript AST over a snapshot of `apps/server/src` at `dd6fdb05a`;
select-aware; one service hop; projector recognition by the names listed above; not committed) gives:

| Measure | Count |
| --- | ---: |
| Models with at least one money field (name rule) | 68 |
| Member GET and SSE routes | 938 |
| Of those, money-bearing | 262 |
| Gated by `revenue:read` or `expenses:read` | 95 |
| Not gated, but a recognised projector is on the path | 37 |
| **Flagged: money-bearing, not gated, no recognised projector** | **130** |

The flagged routes include the families above (marketplace orders, dashboard and cross-links; commerce insights;
the AI strategic reads; command items; deals and accounts; purchase orders; retainers) and also families no follow-up
names yet: growth-intelligence journeys and attribution (attributed revenue), customs declarations and shipments
(declared value, duties, shipping cost), pre-orders (deposits), payroll rates under `operations:read` (D-310 already
rules payroll amounts are money under D-100), project budgets
under `projects:read`, AI usage cost reads, and promo-code values. Some are expected to be exempt after triage
(platform-admin AI usage, promo values as marketing configuration, booking list prices if OQ-RND-A-02 keeps them
visible),
and some flags will be false positives of the approximation (CRM routes that do apply `withoutStoredMoney` through a
second hop). The census packet's first commit is that triage, as `pending`, `money-exempt` or a new follow-up per row
(payroll rows cite D-310). 130 is a first, unreproduced estimate, not a count of confirmed leaks and not a bound: the
approximation's route population (938) differs from the read census's (922: 916 member GETs plus 6 member SSE) on the
same commit, and a name-based registry also misses money held in JSON columns, free text and derived proxies, so the
census packet re-measures with the committed scanner and reports both its false-positive triage and its known blind
spots.

### Web companion (in `FU-WEB-MONEY-HONESTY`)

- `no-fabricated-screens.spec.ts` gains a second rule: a nav-reachable component may not render a numeric array literal
  of four or more values as a chart or series (allow list for axis ticks and layout constants, each with a reason).
  On main it names the customers panel and the budgeting chart.
- The reachability census this section first proposed is dropped here. The one web reachability census is RND-C
  packet 15a's rule D, built on `balance-arithmetic.spec.ts` BA-07's walker and following barrels name by name.

## 4. Options for the general mechanism (why a census and not a data-layer filter)

1. **Status quo plus census (recommended).** Projections stay explicit and close to the data that needs them; the census
   makes every money-bearing route accountable. Cost: one M packet; no behaviour change by itself.
2. **Declarative projection.** A `@MoneySight(projector)` decorator and one interceptor that applies the projector for a
   reader without revenue read (generalising `BlueprintReaderInterceptor`). Good for whole-row families (orders,
   command items); a poor fit for aggregates, where the right answer is to refuse the route. Can be added later on
   top of option 1, and the census accepts the decorator as a projector.
3. **Data-layer filter.** A Prisma client extension that nulls money fields for the request's reader (from the tenant
   context). Fails closed everywhere, including KEY tools, but the server reads money to compute and post (ledger,
   totals, payment matching), and a filter at the data layer would silently corrupt those computations. Rejected.

## 5. Owner questions

- **OQ-RND-A-01 (record only; decided by D-234; does not block packet 5).** May a member with CRM read but no revenue
  read see deal values? D-234 names "sales volume and values ... forecasts" as needing revenue read and says ambiguous
  rows fail closed, so this is not a missing decision. Record only: packet 5 applies D-234 as written (option a); a
  business that wants sales roles to see values grants revenue read (D-388). Option (b) needs an owner exception to
  D-234 and is not built unless the owner asks.
- **OQ-RND-A-02 (census triage, not blocking a P0).** Is the price on a single booking or calendar event a money signal
  under D-100? A booking's stored price may be a discounted or custom amount rather than the service's public list
  price, and a deposit is billed money (D-80); D-296 (Front desk: bookings write and CRM read, no revenue) is a
  practical reason to keep list prices visible. **Recommended default:** a booking shows its service's public list
  price to bookings readers; a price that differs from the list price, deposits and amounts paid, and every total or
  income summary need revenue read (D-234: ambiguous fails closed).
- **OQ-RND-A-03 (record only).** A withheld member still sees order items and quantities (needed for fulfilment) and the
  public storefront prices, so can estimate an order's gross value (review of FU-STORE-ORDERS-MONEY-SCOPE-WEB).
  **Recommended default:** accept and record as a residual under D-100; fulfilment needs quantities, and the prices are
  public.

No other decision is missing: D-100, D-128, D-233, D-234, D-238, D-146, D-181 (with A1), D-310 (payroll amounts are
money), D-379 and D-394 already decide the rest.

## 6. Outside references

- OWASP Top 10 2021, A01 Broken Access Control: https://owasp.org/Top10/A01_2021-Broken_Access_Control/
- OWASP API Security Top 10 2023: API1 BOLA, API3 Broken Object Property Level Authorization, API5 BFLA:
  https://owasp.org/API-Security/editions/2023/en/0x11-t10/
- OWASP ASVS (4.0.3 V4 Access Control; 5.0 V8 Authorization, including field-level access):
  https://owasp.org/www-project-application-security-verification-standard/
- OWASP Authorization Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- CWE-213, Exposure of Sensitive Information Due to Incompatible Policies: https://cwe.mitre.org/data/definitions/213.html
- NestJS serialization (response allow-lists by group): https://docs.nestjs.com/techniques/serialization
- Prisma soft delete: https://www.prisma.io/docs/orm/prisma-client/client-extensions/middleware/soft-delete-middleware
- GitHub secret scanning patterns:
  https://docs.github.com/en/code-security/secret-scanning/introduction/supported-secret-scanning-patterns
- Knip, unused files and exports: https://knip.dev

## Second reader (D-398)

Reviewer verdict: REVISE (small), 2026-12-02. Corrections made in place:

1. Root cause (section 0, FU-L-068): the module scope was chosen by hand per controller and never checked against the
   fields returned; the purchase-order `storefront:read` row is cited.
2. FU-L-068: affects every member without revenue read, whatever their storefront level; packet 1's RED adds a second
   actor with storefront none, and notes its dependency on packet 7's registry.
3. FU-L-069: four risk routes (source and inventory, business-wide and per product), not two; the overview takes
   `revenue:read`.
4. Packet 2's GREEN: the two catalog lists and the subscription limit check are re-dispositioned with a reason, not
   gated; every row leaves `open`; the web withheld states are named.
5. Configuration reads use the existing `@RequireAlternativeModuleScope` (D-388), not a hand-written check.
6. Packet 3: the three web screens that fetch purchase orders show a withheld state once gated (D-392).
7. Guard: 130 is a first, unreproduced estimate, not a bound (938 against the read census's 922); the name rule, the
   expected false-positive classes and the blind spots are published; the route index uses a disk cache or
   `globalSetup`; the money-field registry is a committed file with a drift check.
8. D-310 cited for payroll rows and in the list of rulings that decide the rest.
9. OQ-RND-A-01 is record-only under D-234 and packet 5 is unblocked; OQ-RND-A-02's default withholds any price that
   differs from the list price, and deposits (D-80).
10. Wording softened per D-24: the on-screen sentence, and the three key prefixes are referred to by ruling only.

### Cross-record reconciliation (2026-12-02)

The second readers of RND-B and RND-C agreed one settlement for dead web code across RND-A, RND-B, RND-C and RND-E.
Changed here:
- **Packet 12 (`FU-WEB-MONEY-HONESTY`)** keeps only its fixed-series fixes (the customers panel series and the
  budgeting chart, with the `no-fabricated-screens.spec.ts` rule). It drops its deletions: the unmounted money
  components (all 8 files of `money/components/`, including `money-action-cards.tsx`) go to RND-B packet 4
  (DEAD-FAKE-SUCCESS-DELETE), the one dead-code deletion packet, which runs after wave M202 (PR #409) merges. The
  third fixed series, in `components/key/KeyBusinessHealth.tsx`, is in a file nothing imports; it goes to the same
  deletion if the shared census confirms it unreachable.
- **Its reachability companion is dropped.** The one web reachability census is RND-C packet 15a's rule D, built on
  BA-07's existing walker; RND-B packet 1 reuses it. Three censuses over the same graph would disagree.
- **Packet 12 runs after M202 merges**, because M202 edits `customers-panel.tsx`.
- **Why.** Three records claimed the same dead files and three planned the same census. `money-action-cards.tsx` is
  imported by nothing on main or at the M202 head, so it belongs with the other unreachable files in one deletion that
  keeps the web typecheck passing.
- Packet 7's shared route index is unchanged; RND-C packet 15b's route rule reads it.
