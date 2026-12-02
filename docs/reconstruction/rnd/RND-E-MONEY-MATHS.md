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
  `new Date(undefined)` is an invalid date. An edit keeps the old line items, and the edit form opens with no lines.
  The existing test RSC-01 asserts that this happens ("at least one line item is required" on Update). The
  `parseInt(quantity) || 1` (2.5 billed as 2, 0.5 billed as 1) sits on data the server never reads today. It becomes
  real under-billing the day the contract is fixed without it. Separately, recurring generation always computes with
  `taxRate: 0` and no discount (`recurring-invoice.service.ts:582-585`), so the panel's preview of tax and discount is
  never what gets billed.
- **DECIMALS-SERVER's code is already on main.** The commits are a88d948b3, cd34756aa and fe547cd87 ("P108"), merged
  in PR #257. They include `assertValidLineQuantity`, the stock whole-units refusal on every write path, KEY tools typed
  `number`, `test/decimal-quantity.integration.test.ts`, and both Release 0 manifest amendments. The plan still marks
  the packet todo and `V1-STATUS.md` lists it as ready to start (#2). That status also holds DECIMALS-WEB as "NOT
  READY".
- **FU-L-080 covers more pages than the follow-up names.** Three invoice writers send no `productId`: the new page, the
  edit page and `invoices-panel.tsx` (create). The edit page loads `productId` into state but leaves it out of the save.
  On those three, the server's whole-units check for stock products cannot run.
- **The tax default is on in four forms.** The default is 12.5% in `use-invoice-form.ts`, `use-quote-form.ts`, the
  recurring panel and the settings fallback (`use-business-settings.ts:88,104`). This is against D-165 ("tax off by
  default, with a 12.5% preset"). The new-invoice page already defaults to blank.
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
| U2 | `commerce/invoices/new/page.tsx:155` | same | Under-billing (production) | Fixed on DECIMALS-WEB |
| U3 | `commerce/invoices/[id]/edit/page.tsx:181` | same | Under-billing | Fixed on DECIMALS-WEB |
| U4 | `commerce/invoices/invoices-panel.tsx:542` | same | Under-billing | Fixed on DECIMALS-WEB |
| U5 | `commerce/quotes/quotes-panel.tsx:520` | same | Under-billing | Fixed on DECIMALS-WEB |
| U6, U7 | `finance/components/revenue-composer.tsx:160, :242` | same (quote, invoice) | Under-billing | Fixed on DECIMALS-WEB |
| W1 | `invoices/new/page.tsx:155`, `invoices/[id]/edit/page.tsx:181`, `invoices-panel.tsx:540-544` | invoice lines sent without `productId`, so the server's stock whole-units check (`commerce.service.ts:887`) never runs | Wrong amount (part units of stock billed) | Open (FU-L-080); still open on DECIMALS-WEB |
| W2 | `hooks/use-invoice-form.ts:20,32,51`, `hooks/use-quote-form.ts:20,31,53`, `recurring-panel.tsx:93,119`, `settings/business/use-business-settings.ts:88,104` | tax defaults to 12.5 when the business has no rate | Wrong amount (VAT charged by a business that set none) | Open (FU-L-032 remainder) |
| C1 | `recurring-panel.tsx:199-226` against `recurring-invoice.controller.ts:150-176` | the body names fields the server does not read and leaves out `amount`, `startDate` and `metadata`. The drawer reads `rec.lineItems` (`:789`), which the server never returns | Broken write | Open (in FU-L-079) |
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

### 2.2 Census on main (prototype rules from section 7, measured on 2,926 non-test source files)

| Rule | What it matches | main `dd6fdb05a` | DECIMALS-WEB `7a3a55380` | Classification |
|---|---|---|---|---|
| R1 | `parseInt(` whose argument names a money or quantity field | **15** (web 11, server 4; 12 files) | **9** | 7 document-line writes (U1 to U7). 1 recurring preview (`:380`). 2 purchase order displays. 5 legitimate integers: stock imports at `google-drive.service.ts:1388, 1433` and `marketplace.service.ts:3249`, integer cents at `relationship-crm.controller.ts:180`, ticket count at `ticket-type-form.tsx:62` |
| R2 | `parseFloat(` on a money or quantity name | **119** (web 105, server 14; 43 files) | 119 | 54 document forms (the server recomputes). 10 payment, expense and refund entries (the server rounds by `toCents`). 14 catalog and price inputs. 6 journal balance check (`books-journal-tab.tsx:120-122`, 0.001 tolerance). About 21 displays. 14 server: external imports, OCR and report sums |
| R3 | `Math.round(x * 100) / 100` (ad-hoc cents) | **212** (server 205, web 7; 58 files) | 212 | 15 in the stored-write paths D1 to D11. 197 in reports, analytics and KEY insights (display) |
| R4 | `.toFixed(` on a money name | **276** (server 191, web 85; 97 files) | 276 | Display only. Correct when the value was already rounded to cents; wrong on unrounded values (`1.005.toFixed(2)` is "1.00") |
| S1 | Float columns with a money name in `schema.prisma` | **139** (63 in billing, commerce and orders) | 139 | Ruled by D-13 for v1; the staged migration is DM-005 |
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
  - The edit form opens with no lines, because the server returns `metadata.items` and the panel reads `lineItems`.
    RSC-01 in `recurring/__tests__/recurring-saved-contact.test.tsx` asserts "at least one line item is required" after
    Edit.
  - The drawer's line list (`:789`) is always empty.
- **The web tests mock `fetch` with hand-written rows** that match neither side's real contract. No test posts the
  panel's body to the real controller.
- **Recurring generation** (`recurring-invoice.service.ts:576-602`) validates `metadata.items` with
  `assertValidLineQuantity` and the stock rule (correct, from P108). It then computes `computeDocumentAmounts({lines,
  taxRate: 0})`, so no schedule bills tax or a discount. Without items it bills `schedule.amount` as given (D10).
- **Who is affected:** any owner who sets up a retainer from the panel. Schedules created through other callers
  (`metadata.items` with `amount`) bill correctly, but without tax.

### FU-L-080: `productId` not sent on invoice lines

- `invoices/new/page.tsx:155` and `invoices/[id]/edit/page.tsx:181` send `{description, quantity, unitPrice}`.
  `invoices-panel.tsx:540-544` does the same.
- Quotes (`quotes-panel.tsx:522`) and the composer (`revenue-composer.tsx:162`) send `productId`.
- The server's whole-units refusal for stock products is keyed on `item.productId` (`commerce.service.ts:881-888`), so
  on the three invoice writers a stock product billed at 1.5 is accepted. The DECIMALS-WEB branch blocks part units in
  the form, using the product's `inventoryMode`. The server rule is still bypassed for any caller that leaves out
  `productId`, and the form only knows the explicit `inventoryMode`. The server also treats a product with stock rows as
  tracked.

### FU-L-032: VAT-BASICS remainder (the money part)

- D-165: tax is off by default, with a 12.5% preset.
- Main defaults tax to 12.5 in the invoice and quote form hooks, the recurring panel, and the settings fallback when
  the business's `defaultTaxRate` is null.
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
  - Both conventions are in use. VAT law generally leaves the method to national rules, provided it is applied
    consistently and neutrally. See the CJEU's judgment in C-19/12 (Efir) on rounding VAT amounts:
    <https://curia.europa.eu/juris/liste.jsf?num=C-19/12>.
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
- **What it involves:** B, plus the schema census freezing the Float money list, so no new Float money column is
  added and DM-005's scope can only shrink. When DM-005 is scheduled, the helpers are the only place that changes the
  arithmetic.
- **Optional:** move the two copies into `@keyflow/shared` first. The pinning test already stops drift, so this is
  tidiness, not correctness.

## 8. Recommendation

**Option C: do B now, keep DM-005 in V1+ as D-13 ruled, and freeze new Float money columns today.** Ordered packets:

| # | Id | Lane | Size | Follow-ups | RED (fails on main) | GREEN |
|---|---|---|---|---|---|---|
| 1 | `RECURRING-SCHEDULE-CONTRACT` | server | S | FU-L-079 (C1 server side, C2, D10) | Integration (Postgres) has two cases. (a) POST a schedule body as the panel sends it today (`lineItems`, no `amount`) expects 400 with a field message; on main it is a 500. (b) A schedule with `metadata.items` [2.5 x 100.00], `metadata.taxRate` 12.5 and `processRecurringInvoices` expects an invoice total of 281.25; on main it is 250.00 | A class DTO for the recurring create and update bodies: `amount` and `startDate` required, `metadata` typed. `metadata.taxRate`, `discountType` and `discountValue` are validated and applied through `computeDocumentAmounts`, with the same rule and order as invoices (D-164 unchanged). The fallback `amount` is stored via `roundMoney`. The P108 recurring cases still pass |
| 2 | `RECURRING-PANEL-MONEY` | web | S | FU-L-079 (U1, C1 web side) | Unit: type quantity 2.5 and price 100, then Save. The POST body should have `metadata.items[0].quantity === 2.5`, `productId` on a product line, `amount` equal to `documentAmountsFromForm(...).total`, and `startDate` set. On main the body has `lineItems[0].quantity === 2` and no `amount`. Edit opens with the saved lines | The panel reads and writes `metadata.items`. Quantities come through `readLineQuantity` (field errors, never a silent 1), and the preview through `documentAmountsFromForm`. The drawer lists `metadata.items`. RSC-01 is updated, because it asserted the defect |
| 3 | `MONEY-MATHS-CENSUS` | gate | S | guard for the class | The census spec with today's counts frozen as the ceiling. It fails on main only when given the R1 zero rule for document lines: 7 hits (U1 to U7) | R1 is zero outside an allowlist with a reason for each entry (5 integer and stock entries, plus 2 purchase order displays). R2 and R3 are ratchets at their measured baselines, falling as packets land. R3 must be zero inside the billing write modules after packet 6. S1 and S2 are frozen: a new Float money or quantity column fails. R4 is reported, not failed |
| 4 | `INVOICE-LINE-PAYLOAD` | web | S | FU-L-080 (W1); prepares FU-L-064 | Unit: on the new page, edit page and invoices panel, choose a tracked product and save. Expect `items[0].productId` to be the product id; on main it is undefined | One `documentLinePayload(item, products)` in `document-amounts.ts` returns `{description, quantity, unitPrice, productId}` or a field error. All seven document forms use it. The server refuses 1.5 on that line (already proven in `decimal-quantity.integration.test.ts`) |
| 5 | `TAX-DEFAULT-OFF-WEB` | web | S | FU-L-032 (W2; the money part) | Unit: for a business with `defaultTaxRate` null, the invoice panel, quote panel, composer and recurring panel open with tax blank, and save `taxRate` 0. Settings shows blank. On main all show 12.5 | Every form seeds tax from the business rate, or off. A visible "12.5% VAT" preset sets it in one click. The VAT number display and PDF stay in the VAT-BASICS remainder as planned |
| 6 | `SERVER-CENTS-SWEEP` | server | M | D1 to D9, D11, X1 | Unit specs: store order 1 x 1.16 at 12.5% expects tax 0.15 (main 0.14); promo 10% of 10.05 expects 1.01 (main 1.00); payroll 15 min at 1.14 expects 0.29 (main 0.28); purchase order 3 x 0.1 + 1 x 0.2 stores 0.5 exactly | D1 to D9 and D11 use `lineAmount`, `percentOf`, `sumMoney` and `roundMoney`. `MAX_DOCUMENT_AMOUNT` is capped at or below 90,071,992,547,409.91, or `toCents` refuses above 2^53. The store tax order is left as is until D-164 (owner question 2). R3 inside the billing write modules reaches 0 |
| 7 | `PLAN-RECONCILE-DECIMALS-SERVER` | docs | XS | status | `status.mjs` lists DECIMALS-SERVER as ready while its RED, GREEN and Release 0 amendments are on main (PR #257) | Mark DECIMALS-SERVER done, with P108 as evidence, after a reviewer checks its definition of done against `decimal-quantity.integration.test.ts`. DECIMALS-WEB becomes mergeable on its own reviews |

Ordering:
- Packets 1 and 2 ship in one wave: the P0, and the server half first so the panel has a contract to meet.
- Packet 7 is independent, and can go first to unblock DECIMALS-WEB.
- Packet 3 can land with baselines before 4 to 6, and each later packet lowers its numbers.
- Packets 4 and 5 run in parallel.
- Packet 6 is last.

Proof level: integration on Postgres for 1, and unit for 2 to 6 (pure functions, plus a web form with mocked `fetch`
whose body is checked against the server DTO's field list). Rulings to respect: D-13, D-164 (no change to the
tax-before-discount order), D-165, D-166, D-167, D-388.

FU-L-064 does not get a packet from this record until owner question 1 is answered. Its non-maths parts go ahead as
planned, using packet 4's line helper.

## 9. Guard (packet 3), as measured on main

A census spec (vitest, in the server suite, reading both apps through the file system as other censuses do). It skips
`*.spec.*`, `*.test.*`, `__tests__` and `test/`.

**Allowlisted files:**
- `apps/web/src/lib/finance/document-amounts.ts`
- `apps/server/src/modules/commerce/money.ts`
- `apps/server/src/modules/commerce/dto/document-line-item.dto.ts`

**Money and quantity names** (case-insensitive):
`amount|price|total|subtotal|tax|discount|fee|cost|balance|deposit|quantity|qty|paid|revenue|refund|payout|cents|debit|credit|gross|wage|salary`.

**Rules, with what each flags on main today:**

| Rule | Check | Fails when | Flags on main today |
|---|---|---|---|
| R1 | `(Number.)?parseInt(` with a money or quantity name inside its argument | any hit not in the reasoned allowlist | 15. After packets 2 and 4 and DECIMALS-WEB: 7, all allowlisted |
| R2 | `(Number.)?parseFloat(` with a money or quantity name | count above baseline | 119 |
| R3 | `Math.round(<expr> * 100) / 100` | count above baseline, or any hit in commerce, site, payments, payroll, finance, marketplace or expenses write services after packet 6 | 212 (15 in write paths) |
| R4 | `.toFixed(` whose receiver names money | never (report only) | 276 |
| S1 | `Float` column whose name is money in `schema.prisma` | a column not in the frozen list | 139 frozen |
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
