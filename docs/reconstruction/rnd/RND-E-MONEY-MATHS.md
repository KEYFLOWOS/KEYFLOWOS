# RND-E-MONEY-MATHS: money and quantity arithmetic

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-E-MONEY-MATHS`. Read from `origin/main` at `dd6fdb05a`
on 2026-12-02, plus `pkt/V1-DECIMALS-WEB` at `7a3a55380` (DECIMALS-WEB, in review). Read-only: no code was changed.
Line numbers are on `origin/main` unless a branch is named.

Follow-ups in the cluster: FU-L-079 (P0), FU-L-080, FU-L-032, FU-L-064. The record also covers the wider class the
cluster belongs to: every place where money or a quantity is parsed, rounded, summed or compared with plain floats or
`parseInt`, on web and server, and the Float money columns in `schema.prisma`.

## 1. Summary

- The decision of record is D-13: integer-cents arithmetic at every write and balance boundary, on the existing Float
  columns, with the Decimal migration (DM-005) staged later (BUILD-MAP-001 "Wave V1+: later, preserved backlog"). The
  helpers exist and are good: `apps/server/src/modules/commerce/money.ts` (V1-22) and its web copy
  `apps/web/src/lib/finance/document-amounts.ts` (SWP-INV-MATH), pinned to each other by a test. Float storage is not
  the defect as long as every write goes through `toCents`. The defect is the writes and parses that do not.
- **FU-L-079 is worse than the follow-up states.** The recurring panel's save body does not match the server at all. The
  panel sends `lineItems`, `taxRate`, `discountType`, `discountValue` and `notes`, with no `amount`, no `startDate` and no
  `metadata`. The server reads `amount`, `startDate` and `metadata.items`, and drops the rest. Traced by reading the
  code, not run: a create from the panel cannot succeed, because `RecurringInvoice.amount` is a required Float and
  `new Date(undefined)` is an invalid date. An edit keeps the old line items, and the edit form opens with no lines
  and tax 0, because `openEdit` hard-codes `items: []` and `taxRate: "0"` and reads nothing from the row. The drawer's
  line list is dead code inside a `{false && (...)}` block. The existing test RSC-01 asserts the empty edit form
  ("at least one line item is required" on Update). The
  `parseInt(quantity) || 1` (2.5 billed as 2, 0.5 billed as 1) sits on data the server never reads today. It becomes
  real under-billing the day the contract is fixed without it. Separately, recurring generation always computes with
  `taxRate: 0` and no discount (`recurring-invoice.service.ts:582-585`), so the panel's preview of tax and discount is
  never what gets billed.
- **DECIMALS-SERVER's code is already on main.** The commits are a88d948b3, cd34756aa and fe547cd87 ("P108"), merged
  in PR #257. They include `assertValidLineQuantity`, the stock whole-units refusal on every write path, KEY tools typed
  `number`, `test/decimal-quantity.integration.test.ts`, and both Release 0 manifest amendments. The plan still marks
  the packet todo and `V1-STATUS.md` lists it as ready to start (#2). Because DECIMALS-SERVER is a todo dependency,
  `node scripts/agent-memory/bundle.mjs DECIMALS-WEB` reports DECIMALS-WEB as "NOT READY" (`lib.mjs:1047`). The one
  definition-of-done item P108 does not prove, "PDF shows 2.5", is met by the web invoice PDF (see packet 7).
- **FU-L-080 covers more pages than the follow-up names.** Two live invoice writers send no `productId`: the new page
  and the edit page. The edit page loads `productId` into state but leaves it out of the save. On those two, the
  server's whole-units check for stock products cannot run. (`invoices-panel.tsx` does the same, but no route reaches
  it; see the cross-record reconciliation below.) Invoice update replaces the lines, so
  an edit-page save also drops a stored `productId` (a stock and margin link).
- **The tax default is on in four forms.** The default is 12.5% in `use-invoice-form.ts`, `use-quote-form.ts`, the
  recurring panel and the settings fallback (`use-business-settings.ts:88,104`). This is against D-165 ("tax off by
  default, with a 12.5% preset"). The two hooks and the recurring panel never read the business rate, so they seed 12.5
  unconditionally, even for a business whose rate is 0 or 15; only the settings fallback depends on a null rate. The
  settings save sends `defaultTaxRate` on every save, so a business with a null rate that saves any unrelated setting
  stores 12.5, which store checkout then charges (traced, not run). The new-invoice page already defaults to blank.
- **11 server write paths round or sum money outside `money.ts`.** They cover store orders, promo discounts, purchase
  orders, payroll, the business levy, currency conversion, time cost, the margin snapshot and landed cost, the recurring
  `amount` fallback, and payroll posting. Each stores a value that can be one cent off the rule used for invoices. For
  example, a store order taxed at 12.5% on 1.16 stores 0.14, where the invoice rule gives 0.15.

## 2. Inventory

### 2.1 Hand-verified money paths, by risk

Risk classes used throughout:
- **Under-billing:** the customer is billed less than the user typed.
- **Wrong amount:** the customer is billed something other than what the user typed, in either direction.
- **Broken write:** the save cannot do what the UI says.
- **Drift:** a stored value is off by up to a cent, or carries sub-cent noise, compared with the D-13 rule.
- **Display only:** nothing stored or billed changes.

| # | Path | What happens | Risk | Status |
|---|---|---|---|---|
| U1 | `commerce/recurring/recurring-panel.tsx:222` | `parseInt(i.quantity) \|\| 1`: 2.5 becomes 2, 0.5 becomes 1 | Under-billing (dormant behind C1) | Open (FU-L-079) |
| U2 | `commerce/invoices/new/page.tsx:155` | same | Under-billing (live route) | Fixed on DECIMALS-WEB |
| U3 | `commerce/invoices/[id]/edit/page.tsx:181` | same | Under-billing | Fixed on DECIMALS-WEB |
| U4 | (withdrawn) `commerce/invoices/invoices-panel.tsx:542` | same, in a file no route reaches (dead on main, on DECIMALS-WEB and at the M202 head) | none a user can reach | Deleted by RND-B packet 4; not a money path |
| U5 | `commerce/quotes/quotes-panel.tsx:520` | same | Under-billing | Fixed on DECIMALS-WEB |
| U6, U7 | `finance/components/revenue-composer.tsx:160, :242` | same (quote, invoice) | Under-billing | Fixed on DECIMALS-WEB |
| W1 | `invoices/new/page.tsx:155`, `invoices/[id]/edit/page.tsx:181` | invoice lines sent without `productId`, so the server's stock whole-units check (`commerce.service.ts:887`) never runs; an edit-page save drops the stored `productId` from existing lines | Wrong amount (part units of stock billed; stock and margin link lost) | Open (FU-L-080); still open on DECIMALS-WEB |
| W2 | `hooks/use-invoice-form.ts:20,32,51`, `hooks/use-quote-form.ts:20,31,53`, `recurring-panel.tsx:93,119`, `settings/business/use-business-settings.ts:88,104` | the two hooks and the recurring panel seed 12.5 unconditionally (they never read the business rate); the settings fallback shows 12.5 when the rate is null, and its save (`use-business-settings.ts:196-198`) then stores 12.5, which store checkout charges (`store-order.service.ts:728`) | Wrong amount (VAT charged at a rate the business did not set) | Open (FU-L-032 remainder) |
| C1 | `recurring-panel.tsx:199-226` against `recurring-invoice.controller.ts:150-176` | the body names fields the server does not read and leaves out `amount`, `startDate` and `metadata`. `openEdit` (`:175-190`) hard-codes `items: []` and `taxRate: "0"`. The drawer's line list (`:787-789`) is dead code inside `{false && (...)}` and reads `rec.lineItems`, which the server never returns | Broken write | Open (in FU-L-079) |
| C2 | `recurring-invoice.service.ts:582-585` | generation uses `taxRate: 0` and no discount; the panel previews both | Wrong amount (preview differs from the bill) | Open (new) |
| D1 | `site/store-order.service.ts:665, 679, 730, 731` | line `price * quantity` and the subtotal are raw floats; tax and total use `Math.round(x * 100) / 100`. Tax is taken after the discount, while invoices take it before (D-164) | Drift on a charged amount | Open |
| D2 | `site/promo-code.service.ts:87` | percent discount by `Math.round`: 10% of 10.05 gives 1.00, the rule gives 1.01 | Drift on a charged amount | Open |
| D3 | `marketplace/marketplace.service.ts:1822-1838` | purchase order subtotal and total are raw float sums, stored | Drift | Open |
| D4 | `payroll/payroll.service.ts:276-283` | `grossPay = Math.round(h * rate * 100) / 100`: 0.25 h at 1.14 gives 0.28, the rule gives 0.29 | Drift on pay | Open |
| D5 | `finance/tax-liability.service.ts:182` | business levy by `Math.round` | Drift on a tax figure | Open |
| D6 | `payments/currency-rates.service.ts:88` | `toTtd` by `Math.round` | Drift | Open |
| D7 | `commerce/time-cost.service.ts:57` | `costAmount` stored by `Math.round` | Drift | Open |
| D8 | `commerce/margin-on-payment.listener.ts:164` | `grossProfit` stored by `Math.round` | Drift | Open |
| D9 | `commerce/landed-cost-engine.service.ts:155-170` | four estimates stored by `Math.round` | Drift (estimates) | Open |
| D10 | `recurring-invoice.service.ts:119, 302, 587-602` | the client's `amount` is stored as sent, unrounded, and billed as the invoice total when there are no `metadata.items` | Drift | Open |
| D11 | `finance/expense-posting.service.ts:564` | payroll gross re-rounded from a Decimal(14,2) | Drift (low: the source is already 2 dp) | Open |
| X1 | `commerce/dto/document-line-item.dto.ts:30` | `MAX_DOCUMENT_AMOUNT` = 99,999,999,999,999, but integer cents stay exact in a double only up to 90,071,992,547,409.92 | Drift above 90 trillion (theoretical) | Open (note) |

Counts of the hand-verified paths: **under-billing 7** (6 fixed on the DECIMALS-WEB branch, 1 open); **wrong amount 3**
(W1, W2, C2); **broken write 1** (C1); **drift 11 plus 1 bound note** (D1 to D11, X1). The rest of the census below is
display only, or parsing whose result the server normalises.

What is already right on main, and should not be touched:
- Invoice, quote, credit note, payment, refund, deposit and balance writes go through `money.ts`.
- Quick sale and recurring generation with `metadata.items` use `computeDocumentAmounts` and `lineAmount`.
- 24 non-test server files import `money.ts`.

### 2.2 Census on main (prototype rules from section 9, measured on 2,926 non-test source files)

| Rule | What it matches | main `dd6fdb05a` | DECIMALS-WEB `7a3a55380` | Classification |
|---|---|---|---|---|
| R1 | `parseInt(` whose argument names a money or quantity field | **15** (web 11, server 4; 12 files) | **9** | 7 document-line writes (U1 to U7). 1 recurring preview (`:380`). 2 purchase order displays. 5 legitimate integers: stock imports at `google-drive.service.ts:1388, 1433` and `marketplace.service.ts:3249`, integer cents at `relationship-crm.controller.ts:180`, ticket count at `ticket-type-form.tsx:62` |
| R2 | `parseFloat(` on a money or quantity name | **119** (web 105, server 14; 43 files) | 119 | 54 document forms (the server recomputes). 10 payment, expense and refund entries (the server rounds by `toCents`). 14 catalog and price inputs. 6 journal balance check (`books-journal-tab.tsx:120-122`, 0.001 tolerance). About 21 displays. 14 server: external imports, OCR and report sums |
| R3 | `Math.round(x * 100) / 100` (ad-hoc cents) | **212** (server 205, web 7; 58 files; an independent re-run found 213, so the exact regex must be pinned) | 212 | 15 in the stored-write paths D1 to D11. 197 in reports, analytics and KEY insights (display). Some hits round non-money values (hours, percentages) |
| R4 | `.toFixed(` on a money name | **276** (server 191, web 85; 97 files) | 276 | Display only. Correct when the value was already rounded to cents; wrong on unrounded values (`1.005.toFixed(2)` is "1.00") |
| S1 | Float columns with a money name in `schema.prisma` | **139** (63 in billing, commerce and orders); not reproduced by the name list in section 9 (an independent re-run gives 119), and the name rule misses money columns named `value`, `rate`, `budget` or `spend`. `schema.prisma` has **333** `Float` columns in all | 139 | Ruled by D-13 for v1; the staged migration is DM-005. Packet 3 freezes all 333 `Float` columns |
| S2 | Float columns with a quantity name | **3** (`QuoteItem.quantity`, `InvoiceItem.quantity`, `MarginSnapshot.quantity`) | 3 | `int4` became `double precision` in MIGRATION-SET-A (D-167) |
| S3 | Decimal columns with a money name | 35 (ledger, bank, tax liability, payroll, receipts, attribution) | 35 | Already numeric |

The 63 billing Float columns include Quote (5), QuoteItem (2), Invoice (5), InvoiceItem (2), Payment (2),
RecurringInvoice.amount, Product (2), ProductTierPrice.price, Service (2), Expense (2), MarketplaceOrder (6),
MarketplaceOrderItem (2), PurchaseOrder (4), PreOrder (3), PromoCode (2) and Subscription/SubscriptionPayment (2). The
full list comes from the census.

## 3. Evidence per follow-up

### FU-L-079 (P0): recurring invoices panel

- **The save body** (`recurring-panel.tsx:199-226`) is `{name, contactId, frequency, nextRunDate, endDate, notes,
  taxRate, discountType, discountValue, lineItems[{description, quantity: parseInt(q) || 1, unitPrice, total}]}`. The
  web client sends it as is (`lib/client.ts:6204`).
- **The server body** (`recurring-invoice.controller.ts:150-176`) is an inline type literal, so the global
  ValidationPipe (`whitelist: true`, no `forbidNonWhitelisted`) does not validate it. `createRecurringInvoice` writes
  `amount: input.amount` and `startDate: new Date(input.startDate)` (`recurring-invoice.service.ts:112-126`). Both are
  required columns (`schema.prisma`, model RecurringInvoice). Nothing on the server reads `lineItems`, and `git grep`
  finds no reader.
- **Effect, traced and not run:**
  - A create from the panel fails as a server error.
  - An edit writes only the name, frequency and dates, and keeps the old lines.
  - The edit form opens with no lines and tax 0, because `openEdit` (`recurring-panel.tsx:175-190`) hard-codes
    `items: []` and `taxRate: "0"` and reads nothing from the row (create defaults to 12.5). RSC-01 in
    `recurring/__tests__/recurring-saved-contact.test.tsx` asserts "at least one line item is required" after Edit.
  - The drawer's line list (`:787-789`) sits inside `{false && (...)}`: it is dead code, and it reads `lineItems`,
    which the server never returns.
- **The web tests mock `fetch` with hand-written rows** that match neither side's real contract. No test posts the
  panel's body to the real controller.
- **Recurring generation** (`recurring-invoice.service.ts:576-602`) validates `metadata.items` with
  `assertValidLineQuantity` and the stock rule (correct, from P108). It then computes `computeDocumentAmounts({lines,
  taxRate: 0})`, so no schedule bills tax or a discount. Without items it bills `schedule.amount` as given (D10).
- **Who is affected:** any owner who sets up a retainer from the panel. Schedules created through other callers
  (`metadata.items` with `amount`) bill correctly, but without tax.

### FU-L-080: `productId` not sent on invoice lines

- `invoices/new/page.tsx:155` and `invoices/[id]/edit/page.tsx:181` send `{description, quantity, unitPrice}`.
  (`invoices-panel.tsx:540-544` does the same, but it is dead and goes with RND-B packet 4.)
- Quotes (`quotes-panel.tsx:522`) and the composer (`revenue-composer.tsx:162`) send `productId`.
- The server's whole-units refusal for stock products is keyed on `item.productId` (`commerce.service.ts:881-888`), so
  on the two live invoice writers a stock product billed at 1.5 is accepted. The DECIMALS-WEB branch blocks part units in
  the form, using the product's `inventoryMode`. The server rule is still bypassed for any caller that leaves out
  `productId`, and the form only knows the explicit `inventoryMode`. The server also treats a product with stock rows as
  tracked.
- The edit page loads `productId` into state (`:94`, `:132`) and has a product select (`:270`), but leaves it out of
  the save. Invoice update replaces the lines, so saving an edit drops the stored `productId` from existing lines,
  which loses the stock and margin link as well as the whole-units check.

### FU-L-032: VAT-BASICS remainder (the money part)

- D-165: tax is off by default, with a 12.5% preset.
- Main defaults tax to 12.5 in the invoice and quote form hooks and the recurring panel unconditionally (they never
  read the business rate, so a business whose rate is 0 or 15 still gets 12.5), and in the settings fallback when the
  business's `defaultTaxRate` is null.
- The settings save sends `defaultTaxRate: parseFloat(form.defaultTaxRate)` on every save
  (`use-business-settings.ts:196-198`). A business with a null rate that saves any unrelated setting therefore stores
  12.5, and store checkout then charges it (`store-order.service.ts:728`, `business.defaultTaxRate ?? 0`). Traced, not
  run.
- The new-invoice page defaults to blank. The result is that the same business gets 12.5% VAT from the panel and 0%
  from the page.
- The VAT number display and the PDF part of FU-L-032 are not arithmetic. They stay as listed in
  `handoff/V1-VERIFICATION.json` (VAT-BASICS, web half missing).

### FU-L-064: CATALOG-GAPS (the money part)

- The only arithmetic in it is the "product tax field after an owner ruling". A tax rate per product means tax per
  line, which changes the rounding rule: the sum of rounded line taxes can differ from the tax on the subtotal by a
  cent per line.
- Today the server has one rate per document, taken on the subtotal and rounded once (`money.ts`
  `computeDocumentAmounts`), which is a consistent and defensible convention.
- This needs the owner question in section 9 before any build. The rest of CATALOG-GAPS (services in the line pickers,
  New service from Schedule) is not a maths gap. It should send `productId` on every line through the same line helper
  as FU-L-080.

## 4. Root cause

1. **Each form converts its own strings.** Seven forms each map their own save payload with inline
   `parseInt`/`parseFloat`. The shared readers (`formNumber`, and on the branch `readLineQuantity`) arrived later and
   were applied to the files in a packet's write set, not to the class. DECIMALS-WEB's write set did not name the
   recurring panel, which its builder found (FU-L-079), nor the `productId` mapping (FU-L-080).
2. **The column change came with no consumer census.** `parseInt` matched the old `int4` quantity column. When
   MIGRATION-SET-A made it `double precision`, nothing listed the readers that still truncated.
3. **There is no contract test between a web form and its server body.**
   - Web tests mock `fetch`.
   - The recurring controller takes an inline body type, which the ValidationPipe skips.
   - So a body with the wrong field names is neither refused by the server nor caught by a test.
   - There are 383 inline `@Body() x: {...}` parameters in server controllers, 82 of them in the commerce, finance,
     payments, site, expenses, marketplace and payroll controllers.
4. **V1-22 covered the invoice and payment boundaries only.** Its census was 6 files: invoices, payments and balances.
   Store orders, purchase orders, payroll, the levy and the cost engines were never in scope. Ad-hoc
   `Math.round(x*100)/100` has no guard, and it is wrong on binary halves (1.005, 0.285).
5. **A plan status rule.** P108 built DECIMALS-SERVER under another id, and the plan was never reconciled, so the ready
   list offers work already done and holds DECIMALS-WEB.

## 5. Prior art inside the repo

- `apps/server/src/modules/commerce/money.ts`:
  - `toCents`, `fromCents`, `roundMoney`, `lineAmount`, `percentOf`, `sumMoney`, `subtractMoney`, `moneyEquals`,
    `computeDocumentAmounts`.
  - Exact decimal by BigInt, half away from zero, one rounding per stored value.
  - The currency argument is already threaded, so 0- and 3-decimal currencies change one place.
- `apps/web/src/lib/finance/document-amounts.ts`:
  - The web copy of the above, plus `formNumber` and `documentAmountsFromForm`.
  - On the branch it adds `readLineQuantity`, `lineQuantityErrors` and `lineTakesWholeUnits`.
  - `__tests__/document-amounts.test.ts` pins it to the server copy on fixed and seeded random cases.
- `apps/server/src/modules/commerce/dto/document-line-item.dto.ts`: `assertValidLineQuantity`, `decimalPlacesOf`,
  `MAX_LINE_QUANTITY_DECIMALS`, `STOCK_TRACKED_WHOLE_UNITS_MESSAGE`, `MAX_DOCUMENT_AMOUNT`.
- Rulings:
  - D-13: cents on Float for v1; TTD and USD; one currency per business.
  - D-164: tax before discount, held for the accountant.
  - D-165: VAT basics.
  - D-166: part quantities on non-stock lines.
  - D-167: one hold migration set.
  - BUILD-MAP-001 "Staged Decimal migration (DM-005), DM-006, DM-007" (V1+, after V1-22, needs D-13).
- The census idiom: `*-census.spec.ts` and ratchet specs, for example
  `apps/server/src/core/config/unused-model-census.spec.ts` (reads `schema.prisma`) and
  `apps/server/src/modules/ai/handler-coverage-ratchet.spec.ts` (a floor that only rises). On the web side:
  `apps/web/src/lib/__tests__/credential-storage-census.spec.ts`.
- The closest prior art for the guard: `apps/server/src/modules/commerce/balance-arithmetic.spec.ts` (V1-36), a money
  arithmetic census with a scanner, a per-file `KNOWN_OUTSIDE_WRITE_SET: Record<file, {count, why}>` that only shrinks,
  a scanner self-test (BA-06) and file:line output on a new hit. It is registered in `scripts/os/ledger-sizes.mjs` as
  `commerce.balance_known_outside` (object-keys, shrink) and its `_sites` sibling (record-count-sum, shrink), so the
  nightly truth cycle treats growth as a gate incident.
- `@keyflow/shared` is already a dependency of both apps, if the two money copies are ever merged.

## 6. Prior art outside the repo

- **Money as a value type with integer minor units.**
  - Martin Fowler's Money pattern stores the amount as an integral number of the currency's smallest unit, and
    allocates remainders explicitly: <https://martinfowler.com/eaaCatalog/money.html>.
  - Payment APIs take integer minor units, with zero-decimal currencies handled per currency:
    <https://docs.stripe.com/currencies>.
- **Exact storage.**
  - The PostgreSQL manual recommends `numeric` where exact storage and calculation are needed, "such as for monetary
    amounts", and warns that float types are inexact:
    <https://www.postgresql.org/docs/current/datatype-numeric.html>.
  - The PostgreSQL wiki lists using `money` or floats for currency under "Don't Do This":
    <https://wiki.postgresql.org/wiki/Don%27t_Do_This>.
  - Prisma maps `Decimal` to Decimal.js, so every reader changes type with the column:
    <https://www.prisma.io/docs/orm/reference/prisma-schema-reference#decimal>.
- **IEEE 754 pitfalls.** 0.1, 1.005 and 1.16 have no exact binary value. Rounding `x * 100` and `toFixed` then round the
  binary neighbour, not the decimal the user typed:
  - Goldberg, "What Every Computer Scientist Should Know About Floating-Point Arithmetic":
    <https://docs.oracle.com/cd/E19957-01/806-3568/ncg_goldberg.html>.
  - MDN `Number.prototype.toFixed`:
    <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Number/toFixed>.
  - The repo's own probe: `Math.round(1.005*100)/100 = 1`, `(1.16*12.5/100)` rounds to 0.14, `3*1.1 =
    3.3000000000000003`.
  - Doubles hold integers exactly only up to 2^53, which is why X1 matters in principle.
- **Currency minor units (ISO 4217).**
  - The list, kept by the maintenance agency (SIX), gives TTD and USD 2 minor units, JPY 0, and BHD, KWD and OMR 3:
    <https://www.six-group.com/en/products-services/financial-information/data-standards.html>.
  - D-13's scope (TTD, USD) is all 2-decimal, so a fixed `* 100` is correct today. The helper's currency argument is
    where a 0- or 3-decimal currency would go.
- **Tax rounding: per line or per invoice.**
  - Both conventions are in use. The CJEU's judgment in C-19/12 (Efir), on rounding VAT amounts, is cited for leaving
    the method to national rules, provided it is applied consistently and neutrally; this record does not go further
    than that judgment: <https://curia.europa.eu/juris/liste.jsf?num=C-19/12>.
  - Per-invoice rounding (one rate on the subtotal, rounded once) is what `money.ts` does. It is simplest when every
    line has the same rate.
  - Mixed rates (zero-rated and standard lines) force at least a per-rate subtotal. That is the FU-L-064 question.
- **Rounding mode.** Half away from zero (D-13's choice, the usual commercial rule) differs from banker's rounding (half
  to even). Mixing modes across code paths is itself a source of one-cent differences. The census makes the single mode
  enforceable.

## 7. Options

**A. Finish the Decimal migration first (DM-005 now).**
- **What it involves:** convert the 63 billing Float columns, then the rest, to `numeric`. Every Prisma reader changes
  from `number` to `Decimal`, JSON carries strings, and the web parses them.
- **Cost:** L to XL. A production data rewrite, under the redeploy hold (D-167 bundled only part quantities, VAT
  number and tier prices). Every consumer is touched.
- **What it does not fix:** none of U1, W1, W2, C1, C2 is a storage problem, and the drift paths D1 to D10 would still
  round wrongly before the write.
- **Risk:** high now. It also reverses D-13's sequencing without new evidence.

**B. Shared helpers on both sides now, no migration (D-13 as ruled).**
- **What it involves:** route every remaining write through `money.ts`, and every form through
  `document-amounts.ts`, with one shared line-payload reader. Fix the recurring contract and the tax default. Add the
  census and the schema ratchet so the class cannot come back.
- **Cost:** about 6 packets, each S or M.
- **Storage:** stored values are canonical `cents / 100` doubles, which round-trip exactly through `toCents` below
  2^53 cents. Float storage then carries no error of its own.
- **Risk:** low. It matches the ruling and the existing helpers.

**C. Both, in sequence (B now; DM-005 stays V1+, made cheap).**
- **What it involves:** B, plus the schema census freezing every existing `Float` column (333), so no new Float money
  column is added without a reason and DM-005's scope can only shrink. When DM-005 is scheduled, the helpers are the only place that changes the
  arithmetic.
- **Optional:** move the two copies into `@keyflow/shared` first. The pinning test already stops drift, so this is
  tidiness, not correctness.

## 8. Recommendation

**Option C: do B now, keep DM-005 in V1+ as D-13 ruled, and freeze the existing Float columns today.** Ordered packets:

| # | Id | Lane | Size | Follow-ups | RED (fails on main) | GREEN |
|---|---|---|---|---|---|---|
| 1 | `RECURRING-SCHEDULE-CONTRACT` | server | S | FU-L-079 (C1 server side, C2, D10) | Integration (Postgres) has two cases. (a) POST a schedule body as the panel sends it today (`lineItems`, no `amount`) expects 400 with a field message; on main it is a 500. (b) A schedule with `metadata.items` [2.5 x 100.00], `metadata.taxRate` 12.5 and `processRecurringInvoices` expects an invoice total of 281.25; on main it is 250.00 | A class DTO for the recurring create and update bodies: `amount` and `startDate` required, `metadata` typed. `metadata.taxRate`, `discountType` and `discountValue` are validated and applied through `computeDocumentAmounts`, with the same rule and order as invoices (D-164 unchanged). The fallback `amount` is stored via `roundMoney`. The P108 recurring cases still pass |
| 2 | `RECURRING-PANEL-MONEY` | web | S | FU-L-079 (U1, C1 web side). Depends on packet 1 and on DECIMALS-WEB (`readLineQuantity` exists only on that branch) | Unit: type quantity 2.5 and price 100, then Save. The POST body should have `metadata.items[0].quantity === 2.5`, `productId` on a product line, `amount` equal to `documentAmountsFromForm(...).total`, and `startDate` set. On main the body has `lineItems[0].quantity === 2` and no `amount`. Edit on a saved schedule opens with its saved lines and its saved tax rate; on main `openEdit` opens with no lines and tax 0 | The panel reads and writes `metadata.items`. `openEdit` loads the row's `metadata.items` and tax rate instead of hard-coding `items: []` and `taxRate: "0"`. Quantities come through `readLineQuantity` (field errors, never a silent 1), and the preview through `documentAmountsFromForm`. The drawer's line list is taken out of its `{false && (...)}` block and lists `metadata.items`. RSC-01 is updated, because it asserted the defect |
| 3 | `MONEY-MATHS-CENSUS` | gate | S | guard for the class. After packet 7 | A scanner self-test, as BA-06 in `balance-arithmetic.spec.ts`: a planted `parseInt(item.quantity)` fixture is found by R1, and a planted new `Float` column fails S1. The census itself is a guard and does not fail on main by design | Built in the shape of `balance-arithmetic.spec.ts` (section 9): R1 is zero outside an allowlist with a reason for each entry (5 integer and stock entries, plus 2 purchase order displays). If packet 3 lands before DECIMALS-WEB and packet 2, the 8 hits they remove (U1 to U7 and `recurring-panel.tsx:380`) are listed as removable entries, each naming the packet that removes it, so the census is green on the day it lands. R2 and R3 are per-file `{count, why}` records that only shrink, not a total ceiling. S1 freezes all 333 `Float` columns as a `model.field` list, and S2 the 3 quantity columns: a new `Float` column fails unless it is listed. A new non-money `Float` column goes in a separate `NON_MONEY_FLOAT` list with a reason, which is not shrink-only; every `Float` column must appear in exactly one of the lists, so the money lists stay shrink-only. R1's allowlist, the R2 and R3 records and the S1 and S2 lists are registered in `scripts/os/ledger-sizes.mjs` with direction `shrink`. The exact regexes are pinned. The spec asserts a minimum number of scanned files and fails if `schema.prisma` is not found. R4 is reported, not failed |
| 4 | `INVOICE-LINE-PAYLOAD` | web | S | FU-L-080 (W1); prepares FU-L-064. Depends on DECIMALS-WEB (`documentLinePayload` goes into the branch's `document-amounts.ts`) | Unit: on the new page and the edit page, choose a tracked product and save. Expect `items[0].productId` to be the product id; on main it is undefined. Edit and save of an invoice whose lines carry a `productId` keeps that `productId`; on main the edit page drops it | One `documentLinePayload(item, products)` in `document-amounts.ts` returns `{description, quantity, unitPrice, productId}` or a field error. The invoice writers use it: the new page, the edit page and any live panel (on main the only live panel that writes invoices is the composer, `revenue-composer.tsx`, which already sends `productId`; it adopts the helper in packet 5 or later). The write set is cut to the two pages plus the helper; `invoices-panel.tsx` is not in it, because it is dead on main, on DECIMALS-WEB and at the M202 head. The other document forms adopt the helper in packets 2 and 5 or later, so the write sets do not overlap. The server refuses 1.5 on that line (already proven in `decimal-quantity.integration.test.ts`) |
| 5 | `TAX-DEFAULT-OFF-WEB` | web | S | FU-L-032 (W2; the money part). After packets 2 and 4 | Unit: for a business with `defaultTaxRate` null, the composer's invoice and quote forms, the quote panel and the recurring panel open with tax blank, and save `taxRate` 0; for a business whose rate is 0 or 15, they open with that rate. Settings shows blank, and after a settings save with the tax field untouched, the PATCH body carries `defaultTaxRate: null`. On main all show 12.5 whatever the business rate, and the settings save sends 12.5 | Every form seeds tax from the business rate, or off. The settings save sends null when the field is blank. A visible "12.5% VAT" preset sets it in one click. The VAT number display and PDF stay in the VAT-BASICS remainder as planned |
| 6 | `SERVER-CENTS-SWEEP` | server | M | D1 to D9, D11, X1 | Unit specs: store order 1 x 1.16 at 12.5% expects tax 0.15 (main 0.14); promo 10% of 10.05 expects 1.01 (main 1.00); payroll 15 min at 1.14 expects 0.29 (main 0.28); purchase order 1 x 0.1 + 1 x 0.2 stores 0.3 exactly (main stores 0.30000000000000004) | D1 to D9 and D11 use `lineAmount`, `percentOf`, `sumMoney` and `roundMoney`. `MAX_DOCUMENT_AMOUNT` is capped at or below 90,071,992,547,409.91, or `toCents` refuses above 2^53. Non-money rounding in the write modules (for example `hoursWorked` at `payroll.service.ts:276`, percentages) goes through a named non-money helper or a reasoned allowlist entry. The store tax order is left as is until D-164 (owner question 2). R3 inside the billing write modules reaches 0 |
| 7 | `PLAN-RECONCILE-DECIMALS-SERVER` | docs | XS | status. Goes first | `status.mjs` lists DECIMALS-SERVER as ready while its RED, GREEN and Release 0 amendments are on main (PR #257), and `bundle.mjs DECIMALS-WEB` reports DECIMALS-WEB "NOT READY" because of it | Mark DECIMALS-SERVER done, with P108 as evidence, after a reviewer checks its definition of done against `decimal-quantity.integration.test.ts`. The "PDF shows 2.5" item is recorded as met by the web invoice PDF (`invoices/[id]/page.tsx:1082-1128`, jspdf, prints `String(line.quantity)`); `finance/pdf-builder.ts` is the accountant-export builder and was a mistaken write-set entry, not a gap. The reviewer cites the proof-admission record for the two manifest re-runs (MET). DECIMALS-WEB becomes mergeable on its own reviews |

Ordering:
- Packet 7 goes first: DECIMALS-WEB is blocked on it, and packets 2 and 4 depend on DECIMALS-WEB.
- Packets 1 and 2 ship in one wave: the P0, and the server half first so the panel has a contract to meet.
- Packet 3 can land with baselines at any point after packet 7, and each later packet lowers its numbers.
- Packets 2, 4 and 5 run one after another, in that order, because their write sets overlap (`recurring-panel.tsx`,
  the invoice and quote panels, the composer and the form hooks). Packet 4's write set is cut to the two invoice
  pages plus the helper; if packets 4 and 5 must run in parallel, packet 4 must not touch the recurring panel, the
  composer or the hooks.
- Packet 6 is last.

Proof level: integration on Postgres for 1, and unit for 2 to 6 (pure functions, plus a web form with mocked `fetch`
whose body is checked against the server DTO's field list). Rulings to respect: D-13, D-164 (no change to the
tax-before-discount order), D-165, D-166, D-167, D-388.

FU-L-064 does not get a packet from this record until owner question 1 is answered. Its non-maths parts go ahead as
planned, using packet 4's line helper.

## 9. Guard (packet 3), as measured on main

A census spec (vitest, in the server suite, reading both apps through the file system as other censuses do). It skips
`*.spec.*`, `*.test.*`, `__tests__` and `test/`. It takes the shape of the repository's existing money census,
`apps/server/src/modules/commerce/balance-arithmetic.spec.ts` (V1-36), rather than a bare total:
- **Per-file records.** R2 and R3 baselines are a per-file `Record<file, {count, why}>`, like `KNOWN_OUTSIDE_WRITE_SET`,
  that may only shrink. A total-count ceiling would let one site be removed and a new one added elsewhere without
  failing; per-file records stop that. A new hit is reported as file:line.
- **Ledger registration.** R1's allowlist, the R2 and R3 per-file records and the S1 and S2 frozen lists are registered
  in `scripts/os/ledger-sizes.mjs` `LEDGERS` with direction `shrink` (as `commerce.balance_known_outside` and
  `commerce.balance_known_outside_sites` are), so the nightly truth cycle treats growth as a gate incident.
- **Self-test (the packet's RED).** As BA-06 does: a planted `parseInt(item.quantity)` fixture is found by R1, and a
  planted new `Float` column fails S1.
- **Gate-vacuity.** Following the rule in `ledger-sizes.mjs`'s header, the spec asserts a minimum number of scanned
  files and fails if `schema.prisma` is not found, so a broken walker never reads as "0 hits".
- **Pinned regexes.** The exact regex for each rule is written in the spec. The counts below came from a prototype; an
  independent re-run on 2,902 files (the prototype read 2,926, probably a different root set) reproduced R1 (15), R2
  (119) and S2 (3) exactly, found 213 for R3 and 232 for R4 (report-only), and 119 for S1.

**Allowlisted files:**
- `apps/web/src/lib/finance/document-amounts.ts`
- `apps/server/src/modules/commerce/money.ts`
- `apps/server/src/modules/commerce/dto/document-line-item.dto.ts`

**Money and quantity names** (case-insensitive, for R1 to R4):
`amount|price|total|subtotal|tax|discount|fee|cost|balance|deposit|quantity|qty|paid|revenue|refund|payout|cents|debit|credit|gross|wage|salary`.
A check of hits whose only money token is a look-alike (`totalPages`, `totalCount`, `feed`, `syntax`, `taxonomy`,
`costume`) found none on main.

**Billing write modules** (for R3's zero rule after packet 6): `apps/server/src/modules/commerce`, `site`, `payments`,
`payroll`, `finance`, `marketplace` and `expenses`, named in the spec. R3 matches any `Math.round(x * 100) / 100`,
including non-money values such as `hoursWorked` (`payroll.service.ts:276`) and percentages; packet 6 moves those to a
named non-money helper or gives each a reasoned allowlist entry, or the zero rule cannot be reached.

**Rules, with what each flags on main today:**

| Rule | Check | Fails when | Flags on main today |
|---|---|---|---|
| R1 | `(Number.)?parseInt(` with a money or quantity name inside its argument | any hit not in the reasoned allowlist | 15. After packets 2 and 4 and DECIMALS-WEB: 7, all allowlisted. If packet 3 lands first, the other 8 (U1 to U7 and `recurring-panel.tsx:380`) are removable entries naming the packet that removes each |
| R2 | `(Number.)?parseFloat(` with a money or quantity name | a file's count above its `{count, why}` record, or a new file | 119 |
| R3 | `Math.round(<expr> * 100) / 100` | a file's count above its `{count, why}` record, a new file, or any hit in the billing write modules after packet 6 | 212 (15 in write paths; independent re-run 213) |
| R4 | `.toFixed(` whose receiver names money | never (report only) | 276 (independent re-run 232; depends on receiver parsing) |
| S1 | every `Float` column in `schema.prisma`, frozen as a `model.field` list | a `Float` column in neither list. A new non-money column (a confidence score, a percentage) goes in the separate `NON_MONEY_FLOAT` list with a reason; the money list is shrink-only | 333 frozen. A money-name rule gave 139 in the prototype but does not reproduce from the name list above (119) and misses money columns named otherwise, for example `Deal.value`, `Contact.lifetimeValue`, `Contact.averageSpend`, `TimeEntry.hourlyRate`, `Project.hourlyRate`, `StaffMember.hourlyRate`, `Contract.contractValue`, `CustomsDeclaration.declaredValue`, `ShippingZone.perKgRate`, `PromoCode.value`, `PromoCode.minOrderValue`, `GenomeGrowthChannel.monthlyBudget` |
| S2 | `Float` column whose name is a quantity | a column not in the frozen list | 3 frozen |

The census prototype used for these numbers was run against `origin/main` and the DECIMALS-WEB branch through
`git show`. Packet 3 re-creates it from the rules above.

A second, wider guard is measured here and **not** recommended for v1: refuse inline `@Body() x: {...}` types in money
controllers (82 today), so the ValidationPipe always sees a class. Packet 1 does this for the recurring controller
only. The rest is a V1+ hardening item.

## 10. Owner questions

1. **Tax per product (FU-L-064).** Should a product or service carry its own tax rate (for example zero-rated items next
   to 12.5% items on one invoice), or does each document keep one tax rate? This decides whether tax is rounded per
   rate group or once per invoice. *Recommended default:* one rate per document in v1 (what the server does today); a
   per-product rate goes to V1+ with the accountant's answer to D-164.
2. **Store checkout tax order (extends D-164).** Invoices take tax on the subtotal before the discount (D-164, held for
   the accountant). Store checkout takes tax after the discount (`store-order.service.ts:729-730`). *Recommended
   default:* add store checkout to the D-164 question and change neither until it is answered, so one answer settles
   both.

No owner question is needed for:
- the Decimal migration's timing (D-13 already rules it);
- the recurring tax fix (it makes the bill match what the form shows);
- the tax default (D-165 already rules it).

## Second reader (D-398)

Reviewer verdict: REVISE (minor), 2026-12-02. None of the corrections changes the recommendation (option C). Corrections
made in place:

1. FU-L-079 causes: the edit form opens empty because `openEdit` hard-codes `items: []` and `taxRate: "0"`; the drawer
   list is dead code inside a `{false && ...}` block. Packet 2's RED and GREEN now name both.
2. DECIMALS-WEB's "NOT READY" comes from `bundle.mjs`, not `V1-STATUS.md`; packet 7 records "PDF shows 2.5" as met by
   the web invoice PDF and `pdf-builder.ts` as a mistaken write-set entry.
3. Tax default: the two hooks and the recurring panel seed 12.5 unconditionally, and the settings save stores 12.5,
   which store checkout charges; both are in packet 5's RED.
4. Packet 6: the purchase-order RED is now 1 x 0.1 + 1 x 0.2 (the old case is exactly 0.5 on main).
5. Ordering: packet 7 goes first; packets 2 and 4 depend on DECIMALS-WEB; packets 2, 4 and 5 run one after another,
   and packet 4's write set is cut to the three invoice writers plus the helper.
6. Packet 3 reworked: per-file `{count, why}` records in the shape of `balance-arithmetic.spec.ts`, registered in
   `scripts/os/ledger-sizes.mjs`; S1 freezes all 333 `Float` columns; a minimum-files-scanned check; a scanner
   self-test as the RED; pinned regexes and named write modules; non-money rounding goes to a helper or a reasoned entry.
7. Packet 4's RED adds "edit and save keeps `productId`" (an edit-page save drops the stored link today).
8. Wording: "Under-billing (production)" is now "(live route)"; the VAT-rounding sentence is attributed to C-19/12.

### Delta check (2026-12-02)

The second reader's delta check accepted all 8 required changes and raised two items, both now fixed in packet 3:
- D1: the 8 hits DECIMALS-WEB and packet 2 remove are listed as removable allowlist entries if packet 3 lands first.
- D2: new non-money `Float` columns go in a separate `NON_MONEY_FLOAT` list, so the money lists stay shrink-only.

### Cross-record reconciliation (2026-12-02)

The second readers of RND-B and RND-C agreed one settlement for dead web code across RND-A, RND-B, RND-C and RND-E.
Changed here:
- **`invoices-panel.tsx` is dead** on main, on `pkt/V1-DECIMALS-WEB` (`7a3a55380`) and at the wave M202 head
  (`6d04a0751`). Its only importer is `commerce/billing/billing-panel.tsx`, which nothing imports, because
  `commerce/billing/page.tsx` redirects to settings. `balance-arithmetic.spec.ts` BA-07 already records it as
  unreachable.
- **Dropped from U4, W1 and `INVOICE-LINE-PAYLOAD`'s write set.** U4 is withdrawn as a money path (the file is
  deleted by RND-B packet 4, the one dead-code deletion packet, after M202 merges). W1 and packet 4 now name the live
  writers only.
- **The invoice writers are the new page, the edit page and any live panel.** On main the only live panel that writes
  invoices is the composer (`revenue-composer.tsx`), which already sends `productId`.
- **Why.** A test of a file no route reaches proves nothing a user can open (D-331 (3)). M202's DECIMALS-WEB edit to
  `invoices-panel.tsx` (9 lines) is in the same position: the coordinator merges M202 as reviewed, and the file goes
  with RND-B packet 4.
- Packet 5's RED no longer names "the invoice panel": the 12.5 seed reaches users through the composer's invoice form,
  which shares `use-invoice-form.ts`.
- The census counts in sections 2.2 and 9 are unchanged: they measure main, where the file still exists. R1's
  `invoices-panel.tsx` hit leaves the census when RND-B packet 4 deletes the file.

## 11. Addendum (2026-12-02): FU-L-082 and FU-L-083

Two follow-ups from the DECIMALS-WEB review (DEC-1, DEC-3) joined the cluster after this record was reviewed. Read
from `origin/main` at `dd6fdb05a` and `pkt/V1-DECIMALS-WEB` at `7a3a55380`, which merges in wave M202 (PR #409). Line
numbers are on main unless the branch is named. Read-only: no code was changed. The cross-record reconciliation above
applies: `invoices-panel.tsx` and `billing-panel.tsx` are dead, so no test or packet below names them.

### 11.1 FU-L-082 (P1, server): the product list serves the stored mode, not the resolved one

- **Evidence.**
  - The rule is one function on the server: `core/inventory/inventory-mode.ts` :59 to :73 (`resolveInventoryMode`,
    `isStockTracked`): an explicit mode wins; otherwise a product with the business's own stock rows (`ownStockRows`,
    D-137) is tracked; otherwise untracked. The document writers apply it: `commerce.service.ts` :856 to :890
    (`assertDocumentLineItems`) refuses a part quantity on a tracked line, keyed on `productId`.
  - The list does not serve it: `GET commerce/businesses/:businessId/products` (`commerce.controller.ts` :320 to :333,
    revenue read) and `GET catalog/businesses/:businessId/products` (`catalog.controller.ts` :34 to :45) both call
    `CatalogService.listProducts` (`catalog.service.ts` :154 to :168), a `findMany` with no select and no stock count:
    `inventoryMode` is the stored column, null for every product whose owner never opened its inventory setting.
  - The forms read only that column: on the branch, `lineTakesWholeUnits` (`lib/finance/document-amounts.ts` :155 to
    :169) answers `inventoryMode === "tracked"`, and its own comment says the list "carries no stock rows". The forms
    load the list through `fetchProducts` (`lib/client.ts` :764, `productSchema` passes unknown fields through).
  - Effect: a product with stock rows and no mode takes 1.5 in every form with no field error. On the two invoice
    pages the line is sent without `productId` (W1, FU-L-080), so the server cannot refuse it and part units of a
    stock product are billed. In the composer and the quote panel the line carries `productId`, so the server refuses
    it after Save with the whole-units message instead of the field error the form shows for an explicit mode.
  - Who: any business that keeps stock for a product without choosing its mode; on main the product form shows such a
    product as "Not set" (`products/product-form-modal.tsx` :694 to :704).
- **Root cause.** The mode rule was centralised as a function on the server ("decided once, for everyone") but not
  served as data, so a reader outside the server can only read the column the rule exists to interpret. Its census
  covered the four server readers; the web readers were never listed. Two web files copy the rule from stock rows they
  fetch separately (`store/components/launch-mode.tsx` :68, `store/storefront-counts.ts` :41) and the branch's new
  reader does not copy it.
- **Prior art inside.** `resolveInventoryMode` and `ownStockRows`; `CatalogService.projectAvailability`
  (`catalog.service.ts` :279 to :295), which already resolves the mode with an own-stock count for the public list.
- **Prior art outside.** A derived field is served beside the stored one rather than replacing it, so a form that
  edits the stored value never writes the derived one back (the read model and write model separation; Fowler, "CQRS",
  https://martinfowler.com/bliki/CQRS.html).
- **Options.**
  - (a) Overwrite `inventoryMode` in the list with the resolved mode, as the follow-up's title says. Rejected: the
    product edit form round-trips the field (`commerce/hooks/use-products.ts` :183 loads it, the modal saves it), so
    opening and saving a "Not set" product would store an explicit `tracked` the owner never chose.
  - (b) Serve a derived `stockTracked: boolean` beside the stored `inventoryMode`, computed by `isStockTracked` with
    the business's own stock count, in `listProducts` (both routes; the packet lists any other product read a line
    form uses). The forms read `stockTracked`; the product form keeps reading `inventoryMode`.
  - (c) Leave the list and have each form fetch stock rows (a fourth web copy of the rule).
- **Recommendation:** option (b), as a new server packet 9, `PRODUCT-STOCK-TRACKED-FIELD`. The web half (one line in
  `lineTakesWholeUnits`: `p.stockTracked === true || p.inventoryMode === "tracked"`) goes into packet 4, whose helper
  lives in the same file. The two store copies may switch to the field later; they are not money paths and are not in
  this packet.

### 11.2 FU-L-083 (P2, web): tests for the live save paths, and an edit page that loads 2.5

- **Which save paths are live.** Checked by import, on main, on the branch and at the M202 head:
  - `quotes/quotes-panel.tsx` is **live**: `commerce/page.tsx` :47 imports it and :509 mounts it as the Quotes tab of
    `/app/commerce` (MOUNT-QUOTES). Its other importer, `billing/billing-panel.tsx`, is dead (see the reconciliation).
  - `finance/components/revenue-composer.tsx` is live: `commerce/page.tsx` :45 and :555.
  - `invoices-panel.tsx` is dead and is left out, as the follow-up's title predates the reconciliation.
  - Inside the composer, the invoice-update branch (branch :262) is unreachable: `editingInvoiceId` is set to an id
    only by the dead `invoices-panel.tsx` (:996, :1101) and its own hook instance; the composer's hook only resets it.
    Recorded for RND-B packet 4's census (an unreachable branch, not a file); the tests below cover the create branch.
- **The live paths, and what DECIMALS-WEB's `invoice-form-quantity.test.tsx` already covers:**

  | # | Path (branch lines) | Covered on the branch | Missing |
  |---|---|---|---|
  | P1 | New invoice page save (`invoices/new/page.tsx`) | IFQ-01, -02, -04, -05, -06 | none |
  | P2 | Edit invoice page save (`invoices/[id]/edit/page.tsx`; load :94, :132 `String(item.quantity)`) | IFQ-03: loads 2, types 2.5 | load a stored 2.5, change only the notes, save: the PATCH carries 2.5 (main sends 2 through `parseInt`, :181) |
  | P3 | Composer quote create (`revenue-composer.tsx` :141 to :199) | IFQ-08a, -08b | none |
  | P4 | Composer invoice create (`revenue-composer.tsx` :227 to :284) | none | 2.5 sent as 2.5 (main :242 sends 2); a stock line with 1.5 sends nothing |
  | P5 | Quote panel builder create (`quotes-panel.tsx` :497 to :555) | none (`quotes-panel.spec.tsx` covers bulk actions only) | 2.5 sent as 2.5 (main :520 sends 2) |
  | P6 | Quote panel edit (`openEditQuote` :588 to :597, save :535) | none | load a stored 2.5, save unchanged: 2.5 and the line's `productId` sent (main sends 2) |
  | P7 | Quote panel duplicate (`duplicateQuote` :676 to :689, then P5's save) | none | a duplicated 2.5 line is created as 2.5 (main sends 2) |
  | P8 | Quote panel extend expiry (`handleExtendExpiry` :408 to :420, resends stored lines) | none | 2.5 and `productId` pass through unchanged (a pin: green on main too) |

  The recurring panel is RND-E packet 2's.
- **Root cause.** DECIMALS-WEB's tests were written per form file it changed, and the review counted the files, not
  the save calls inside them: a form with three save paths (create, edit, duplicate) got one test or none. The
  untouched-edit case is the one that loses data silently (an owner edits a note and the quantity is cut), and no test
  loads a fractional quantity from the server.
- **Prior art inside.** `invoice-form-quantity.test.tsx` (its `installServer`, `sentItems` and fixtures are reusable);
  `quotes-panel.spec.tsx` (mounts the real panel with the real client and a stubbed fetch); the composer harness in
  IFQ-08.
- **Options.** (a) Fold the tests into packets 4 and 5, which rewrite these save paths. (b) A test-only packet that
  lands before packets 4 and 5, so their refactors (the shared line helper, the tax default) run against pins that
  already exist. (c) Leave them to the journeys (too coarse: a journey does not load a stored 2.5).
- **Recommendation:** option (b), packet 8 `DOCUMENT-SAVE-PATH-PINS`. It touches test files only, so it overlaps no
  write set. Its RED is recorded against main `dd6fdb05a` (P2, P4, P5, P6 and P7 fail there); at its own base, after
  M202 merges DECIMALS-WEB, the cases are pins and the RETURN says so (P8 is a pin on both).

### 11.3 Packets

| # | Id | Lane | Size | Follow-ups | RED | GREEN |
|---|---|---|---|---|---|---|
| 8 | `DOCUMENT-SAVE-PATH-PINS` | web (tests only) | XS | FU-L-083 | Web unit, on main `dd6fdb05a`: P2 (edit page loads a stored 2.5, only the notes change, the PATCH carries 2), P4 (composer invoice create sends 2), P5 (quote panel create sends 2), P6 (quote panel edit of a stored 2.5 sends 2) and P7 (a duplicated 2.5 line is created as 2) fail. P8 (extend expiry passes 2.5 and `productId` through) passes on main and is recorded as a pin | All eight paths pinned on the branch base after M202: the quantity sent is the quantity stored or typed; on the quote panel (P6, P8) a line's `productId` survives an edit (the invoice edit page's `productId` case is packet 4's RED, since that page still sends none at this base); a stock line with 1.5 sends nothing. No test names `invoices-panel.tsx` or `billing-panel.tsx`. Because these REDs pass at the packet's own base, its RETURN must include the output of the new tests run against a checkout of `dd6fdb05a` (P2, P4, P5, P6, P7 failing; P8 passing), per D-392 |
| 9 | `PRODUCT-STOCK-TRACKED-FIELD` | server | S | FU-L-082 | Integration (Postgres) through HTTP: `GET commerce/businesses/:b/products` and `GET catalog/businesses/:b/products` for a product with no mode and one own stock row expect `stockTracked: true`; on main the field is absent. Controls: no mode and no stock gives false; an explicit `untracked` with stock gives false; a stock row of another business on the product (D-137) gives false | Both list routes serve `stockTracked` from `isStockTracked` with an own-stock `_count`, in the one query (no extra round trip per product); `inventoryMode` is served as stored. Packet 4 then reads it: web unit, a product `{inventoryMode: null, stockTracked: true}` with 1.5 shows the whole-units field error and sends nothing |

Changes to existing packets:
- **Packet 4 (`INVOICE-LINE-PAYLOAD`)** gains the web half of FU-L-082 (`lineTakesWholeUnits` reads `stockTracked`) and
  its RED case above. It depends on packet 9 for that case only; the `productId` cases do not wait for it.
- **Packet 3 (`MONEY-MATHS-CENSUS`)** may report (not fail) web reads that decide stock tracking from `inventoryMode`
  alone (on the branch: `document-amounts.ts` :168, `launch-mode.tsx` :68, `storefront-counts.ts` :41; the product
  form's own reads are the owner's setting and are exempt). It becomes a failing rule only if the store copies move to
  the field.

### 11.4 Place in the ordering

- Packet 7 first, as before.
- Then wave M202 merges DECIMALS-WEB (PR #409).
- Packet 8 next, before packets 2, 4 and 5: they rewrite the save paths it pins. It touches tests only, so it can
  share a wave with packets 1 or 9.
- Packet 9 after packet 7 and before packet 4 (packet 4's `stockTracked` case reads it). Server lane, so it can run
  beside packets 1 and 8.
- Then packets 2, 4 and 5 one after another, as before; packet 6 last.

Proof level: unit (web, mocked fetch with the body checked against the server DTO's field list) for packet 8;
integration on Postgres for packet 9. Rulings: D-13, D-137, D-166, D-388, D-392.

### Addendum review (2026-12-02)

Second reader: REVISE with two changes, both made. Packet 8's GREEN limits the `productId`-survives-edit pin to the quote panel (the invoice edit page's case is packet 4's RED), and packet 8's RETURN must include a recorded run of its new tests against `dd6fdb05a`. Non-blocking: packet 9 also adds `stockTracked` as a typed field in the web product schema. Final verdict: ACCEPT.
