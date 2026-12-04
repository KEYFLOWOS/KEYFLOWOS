# E4 authority matrix: where it must be enforced, and each business's starter table

Packet: `H1-E4-ENFORCEMENT-DESIGN` (PROGRAMME-PLAN-001, phase 6, P0, size S). Status: **DRAFT for two reviews and the
owner**, 2026-12-04. Written by a Claude lane child session under D-241 and the owner directive D-403. Not a ruling.
Releases no build packet. Read from `origin/main` at `d4e188f`. Paths below are under `apps/server/src/` unless they
start with `packages/` or `apps/web/`.

Rulings used, by number:

- **D-40**: command-centre and procurement routes sit under the `operations` scope.
- **D-345**: proof levels L1 to L6.
- **D-381** (H1-Q2): engine records move to tables before the beta.
- **D-383** (A): the Claude lane drafts a starter table per business with placeholder numbers the owner corrects; **an
  unconfirmed policy is never enforced**.
- **D-388**: a general capability configured per business; a named beta business is the first user and the fixture,
  never a branch in code.
- **D-396** (7): proposed and pending the founders' agreement for Med Domain: reserved matters for both founders, a TTD
  spending matrix (500, 2,500, 5,000, both founders above), rolling seven-day anti-splitting, no self-approval.
- **D-24**: findings that touch access control are routed privately; only opaque ids appear here.

## 1. What is built

### 1.1 The matrix (early version, M154)

| Fact | Where |
|---|---|
| Policy: enabled flag, currency, single-signer limit, spend tiers (min, max, approvals, named approvers), anti-splitting (window days, cumulative cap, match on requester, vendor or category), reserved matters (code, quorum, named signers), conflict rules (recusal, no self-approval, no related-party approvers) | `modules/governance/authority-matrix.types.ts:1-44` |
| Default policy is **off**, currency fixed to `'TTD'` | `authority-matrix.types.ts:95-117,99` |
| Stored as `Business.metaData.authorityMatrix`, written under the business-row lock | `modules/governance/authority-matrix.service.ts:182,202-224` |
| Routes: `GET` and `POST evaluate` need operations read; `PUT` needs settings admin and replaces the whole policy at once | `authority-matrix.controller.ts:33-88` |
| No draft or confirmed state: only `enabled` | `authority-matrix.types.ts:37` |
| Evaluation: amount from the payload, single-signer limit, tiers, rolling window over earlier approval requests (up to 2,000 rows), reserved matters, self-approval, approvers must be members, distinct approvers, quorum | `authority-matrix.service.ts:238-541` |
| Conflicted approvers are read from the request payload (`conflictedUserIds`, `relatedPartyUserIds`), so the requester supplies the list | `authority-matrix.service.ts:131-138,438,573` |
| Step and delegation checks: no self-decision, recusal, one person one step, delegate must be a member and a named signer where required | `authority-matrix.service.ts:543-686` |
| Tests mock Prisma | `authority-matrix.spec.ts:1,50` |

### 1.2 Where the matrix runs today

| Fact | Where |
|---|---|
| Only `ApprovalRequestService` calls the matrix: on create (under a per-business advisory lock), on a step decision, on delegation | `modules/approvals/approval-request.service.ts:69-71,160-182,303-305,383-385` |
| Refusal: 403 with code `AUTHORITY_MATRIX_VIOLATION` and the violations joined | `approval-request.service.ts:174-182` |
| An approval request has no link to what it approves: the subject is only in the payload | `packages/db/prisma/schema.prisma:10613-10641` |
| Nothing listens for `approval.step_approved` or `approval.step_rejected` | `approval-request.service.ts:353` (emit); no `@OnEvent('approval.*')` in the server |
| No money-out site files an approval request (section 3) | |
| No real-database test exercises the matrix; the one approvals integration suite leaves it out | `apps/server/test/today-approvals-staff.integration.test.ts:140-175` |
| No web file calls the matrix routes; the expenses page's "Pending approval" means an unpaid bill; the detail page says v1 has no approval chain | `apps/web/src/app/app/expenses/page.tsx:82-83,322`; `apps/web/src/app/app/expenses/[id]/page.tsx:442-444` |

### 1.3 Status fields

There is no "awaiting approval" state on expenses or purchase orders. `Expense.status` is `PAID`, `BILL` or `VOID`,
default `PAID` (`schema.prisma:4955`). `PurchaseOrder.status` defaults to `DRAFT`, with `paymentStatus` `UNPAID` or
`PAID` (`schema.prisma:6064,6090`). Procurement requests (`schema.prisma:10395`) and payroll runs
(`schema.prisma:2416`) have an approve step. Requirement for both: approval checks the authority matrix and refuses
the requester.

## 2. Built, missing, built differently

- **Built:** a careful rule engine with locks, tiers, anti-splitting, quorum and recusal, reachable only through
  approval requests.
- **Missing:** every money-out site (section 3) runs without it. No held state. No link from a request to its subject.
  Nothing releases a held item when approved. No policy versions; one admin can rewrite the policy. No register of
  related parties.
- **Built differently:** the matrix is a check on the approval form, not on the money. A person who never files a
  request is never checked. The default currency is a beta country's currency in code, where D-388 asks for the
  business's own setting.

## 3. Enforcement points

**Rule for every site.** The check runs in the service method (the door), not in the controller, so that every
caller (web, KEY tool, scheduled job) goes through it. KEY's money tools call the same service methods
(`flow-orchestrator.service.ts:5479,6829,8107,8121,8471,8476,5564,8876-8928`), so they are covered with no KEY-specific
code. With no active, **confirmed** policy (D-383 A), the tier, window and reserved-matter rules do not apply and the
site behaves as today, **except** three rules that apply whatever the policy state (fail closed): an AI identity never
approves, an AI-filed request is never auto-approved, and the requester cannot approve their own item.

**Hold, not refuse.** Where the matrix asks for more approvals, the item is saved in a held state with a linked
approval request; paying, issuing or applying it needs the approved state. A plain refusal is used only where holding
makes no sense (an approver deciding their own item).

| # | Site | Where | Rule consulted (request type) | In the beta |
|---|---|---|---|---|
| 1 | Expense create (paid) | `modules/expenses/expenses.service.ts:559` | tiers, window, self | Yes |
| 2 | Expense update that raises the amount | `expenses.service.ts:1156` | as 1, on the new amount | Yes |
| 3 | Bill create (unpaid expense) | `createExpense` with status `BILL`; `modules/expenses/bills.controller.ts:25-29` | as 1 | Yes |
| 4 | Bill mark paid | `expenses.service.ts:773` | must be approved if held | Yes |
| 5 | Recurring expense run | `modules/expenses/recurring-expense.service.ts:564` | as 1; a held run stays held, the schedule continues | Yes |
| 6 | Procurement request submit | `modules/procurement/procurement.service.ts:205` | tiers, window (vendor), reserved | Yes |
| 7 | Procurement approve or reject | `procurement.service.ts` (approve route) | approval checks the authority matrix and refuses the requester | Yes |
| 8 | Procurement issue purchase order | `procurement.service.ts:337` | the request must be approved | Yes |
| 9 | Marketplace purchase order create and advance | `modules/marketplace/marketplace.service.ts:1795`; `modules/marketplace/fulfillment-routing.service.ts:1673` | as 6; window total shared with expenses per vendor | Yes |
| 10 | Refund of a payment | `modules/commerce/commerce.service.ts:4668` | tiers on the refund amount (type `refund`) | Yes |
| 11 | Refund of a gateway charge | `modules/payments/payments-ops.service.ts:157` | as 10 | Yes |
| 12 | Refund of a store order | `modules/site/store-order.service.ts:2687` | as 10 | Yes |
| 13 | Refund of a marketplace order | `marketplace.service.ts:2532` | as 10 | Yes |
| 14 | Credit note issue and apply | `modules/finance/credit-note.service.ts:148,245` | tiers (type `credit_note`) | Yes |
| 15 | Payroll approve | `modules/payroll/payroll.service.ts` (approve route) | approval checks the authority matrix (tiers on the run total) and refuses the requester | Yes |
| 16 | Payroll mark paid | `payroll.service.ts:401` | must be approved | Yes |
| 17 | Authority policy change | `authority-matrix.service.ts:195` | reserved matter of the current policy (`H1-E4-POLICY-CHANGE-QUORUM`) | Yes |
| 18 | Member role, scopes or approval tier raised | `modules/identity/identity.service.ts:1436,1516-1536`; `modules/structure/structure.service.ts:608-617` | reserved matter `authority.grant` when the business configures it | Yes |
| 19 | Any approval decision | approvals service | an AI identity never approves; a human approver is always required (any policy state) | Yes |
| 20 | Any request filed by an AI identity | approvals service | never auto-approved (any policy state) | Yes |
| 21 | Provider-started refunds (webhooks) | `modules/payments/payments.service.ts:1973,2917` | recorded and reported, not blocked: the money has already moved | Report only |
| 22 | Contracts create or change | `modules/contracts/contracts.service.ts:134,194` | none in the beta | **Out** |
| 23 | Manual journal entries | `modules/finance/finance.controller.ts:135-138` | none in the beta; listed in the governance report | **Out** |
| 24 | AI governance settings | `modules/ai/ai-oversight.service.ts:440` | none in the beta (KEY is off for the healthcare tenants, D-381) | **Out** |
| — | Write-offs, bank transfers, payouts | none exist in the server | — | n/a |

Refusal and hold wording (plain, one sentence, no internal codes in the text; the code stays in the response body):

| Case | Words |
|---|---|
| Over the member's limit | "This needs approval because it is over your limit of {limit} {currency}. It is saved and waiting for approval." |
| Window cap | "This needs approval because payments to {vendor} in the last {days} days would pass {cap} {currency}. It is saved and waiting for approval." |
| Reserved matter | "This is a reserved matter ({label}). It needs {quorum} of: {signers}. It is saved and waiting for their approval." |
| Pay or issue a held item | "This can't be paid yet. It is waiting for approval." |
| Self-approval | "You can't approve something you asked for." |
| Recused | "You can't approve this because you are listed as related to {counterparty}." |
| AI approver | "KEY can't approve. A person must decide." |
| Currency mismatch | "This needs approval because it is in {currency}, and your approval limits are set in {policyCurrency}." |
| Policy not confirmed | (no wording: tiers, window and reserved matters do not apply, D-383 A; the AI and self-approval rules still do) |

Access-control finding outside this design's scope: one, given the opaque id **E4-F1** and passed to the orchestrator
privately (D-24). It is not needed to read this design.

## 4. Starter tables (placeholders until the owner confirms)

D-383 (A): drafted by the Claude lane; the owner corrects every number; never enforced until confirmed. The pattern is
the usual delegation-of-authority shape: a single-signer limit, a second signer above it, both founders or the board
above a top line, a rolling window against splitting, and a short list of reserved matters. Values below in brackets
are placeholders. The Med Domain numbers are those D-396 (7) records as **proposed**, still pending the founders'
agreement. D-388: these are the two businesses' own settings, not product behaviour.

### 4.1 Med Domain

| Setting | Value |
|---|---|
| Currency | TTD |
| Single signer up to | 500 |
| Tier 2: 500.01 to 2,500 | [1] approver other than the requester, with tier [2] or above |
| Tier 3: 2,500.01 to 5,000 | [2] distinct approvers |
| Above 5,000 | both founders |
| Anti-splitting | on; 7 days rolling; match on [vendor and requester]; cap [5,000]; over the cap: [both founders], no auto-approve |
| Reserved matters (both founders) | policy change; member approval tier raised; new contract or payer agreement over [5,000]; borrowing; sale of assets over [5,000]; [owner to add] |
| Self-approval | blocked |
| Related parties | from the register (`H1-E4-RELATED-PARTY-REGISTER`); recused |

The band edges, "both founders above 5,000", the 7-day window and no self-approval are the D-396 (7) proposal. The
approver counts per band and the matching rules in brackets are placeholders of this draft, pending the founders'
agreement under D-396 (7).

### 4.2 Continental

| Setting | Value |
|---|---|
| Currency | [TTD] |
| Single signer up to | [placeholder] |
| Tier 2 | [placeholder] range: 1 approver other than the requester |
| Tier 3 | [placeholder] range: 2 distinct approvers |
| Top line | above [placeholder]: [named owner(s)] |
| Anti-splitting | on; [7] days rolling; match on vendor; cap [placeholder] |
| Reserved matters | policy change; member approval tier raised; [owner to list] |
| Self-approval | blocked |
| Related parties | from the register |

Open with the owner: `OQ-SPEND-BATCH4` (WORK-LEDGER) holds these facts; this section is the form they fill.

### 4.3 Product defaults (any business)

Policy off until the business confirms one. When a business turns it on, the starting values are its own currency, no
tiers, anti-splitting on at 7 days with no cap set, self-approval blocked, recusal on. The owner is asked to confirm
these defaults (OQ-E4-01).

## 5. What stays out of the beta

Contracts, manual journals and AI-governance settings (rows 22 to 24); blocking provider-started refunds (row 21);
approval routing by job role and delegation rules (`DelegationRule`, `schema.prisma:2482-2500`, used only by AI
approval routing, `modules/ai/approval-routing.service.ts:108`); any web screen for approvals beyond
`H1-E4-APPROVALS-WEB` and `H1-E4-POLICY-WEB`.

## 6. Packets

These changes are applied to `PROGRAMME-PLAN-001.json` in wave V1-DOCS-P31 (2026-12-04). The in-flight server-lane item
`V1-E4-POLICY-STATES` (draft, confirmed, active; WORK-LEDGER, alias of `H1-E4-POLICY-SCHEMA`) is that schema packet.
This design adds **one** scope line to it: the policy currency defaults to the business's own currency (4.3). The
parent lane passes that line to the server lane; nothing else in the in-flight item changes.

| Id | Change | Scope | Definition of done | Depends on | Size |
|---|---|---|---|---|---|
| `H1-E4-POLICY-SCHEMA` | provisional to **firm**; one scope line added (the currency default; see above) | As planned, plus the `confirmed` state of D-383 (A) (in flight as `V1-E4-POLICY-STATES`) and the policy currency defaulting to the business's own (4.3) | As planned, plus: an unconfirmed policy evaluates as off for the tier, window and reserved-matter rules only; the three fail-closed rules of section 3 (an AI identity never approves, an AI-filed request is never auto-approved, the requester cannot approve) apply in every policy state, proven by a test with no policy, an unconfirmed policy and a confirmed one | unchanged | M |
| `H1-E4-HOLD-RELEASE-CORE` | **new** | `ApprovalRequest.subjectType` and `subjectId`; a general "held" helper each door calls; a listener on step approved or rejected that releases or rejects the subject in one transaction; idempotent | RED (real database): an approved request leaves its subject held (no listener). GREEN: approval releases exactly once; rejection marks it rejected; a replayed event changes nothing; a subject from another tenant is refused | `H1-E4-POLICY-SCHEMA` | M |
| `H1-E4-ENFORCE-EXPENSES` | confirmed; sites 1 to 5 | As planned; adds the `HELD` expense status | As planned | `H1-E4-ENFORCEMENT-DESIGN`, `H1-E4-POLICY-SCHEMA`, `H1-E4-HOLD-RELEASE-CORE` (**dependency change**: the hold-release core is added) | M |
| `H1-E4-ENFORCE-PROCUREMENT` | confirmed; sites 6 to 9 | As planned, plus: the requester cannot approve; a purchase order is issued only from an approved request | As planned, plus those two cases; self-refusal is tested with and without a confirmed policy | `H1-E4-ENFORCE-EXPENSES` | M |
| `H1-E4-ENFORCE-REFUNDS` | **replaces `H1-E4-ENFORCE-OTHER-MONEY-OUT`** (provisional to firm, new id, narrowed to refunds: sites 10 to 13). **Dependency change:** `H1-E4-ENFORCE-PROCUREMENT` is replaced by `H1-E4-ENFORCE-EXPENSES`, since refunds share no window with purchase orders (OQ-E4-03) | The four refund doors | RED: per door, an over-limit refund completes. GREEN: held with the rule named; release pays it once | `H1-E4-ENFORCE-EXPENSES` | M |
| `H1-E4-ENFORCE-PAYROLL-CREDIT` | **new** (the rest of the old OTHER-MONEY-OUT): sites 14 to 16; it lands last of the money-out packets, so it carries the census | Credit notes and payroll; the money-out census test | RED: case E4-F3 (private brief). GREEN: the requester's own approval is refused, with and without a confirmed policy; held over the cap; a census test lists every money-out write in section 3 (sites 1 to 16) with its matrix call or a ruled exemption | `H1-E4-ENFORCE-EXPENSES`, `H1-E4-ENFORCE-PROCUREMENT`, `H1-E4-ENFORCE-REFUNDS` | M |
| `H1-E4-ENFORCE-AUTHORITY-GRANTS` | **new**: site 18 | Raising a member's role, scopes or approval tier is the reserved matter `authority.grant` when configured | RED: one admin raises a member's approval tier with the matter configured; it takes effect. GREEN: it is held and waits for the quorum; lowering is immediate. `H1-E4-POLICY-CHANGE-QUORUM` holds policy versions only, not member changes, so the hold uses the hold-release core | `H1-E4-POLICY-CHANGE-QUORUM`, `H1-E4-HOLD-RELEASE-CORE` | S |
| `H1-E4-ENFORCE-KEY-PROPOSALS` | **provisional to firm; IA-012 dependency removed; M to S**: sites 19 and 20 | Because the doors enforce (rule of section 3), KEY's money tools are covered already. This packet makes the requirement hold in the approvals service whatever the policy state: an AI identity never approves or auto-approves; a human approver is always required. The KEY action boundary stays dormant in v1 (D-399 (2)) and is not needed | RED: case E4-F2 (private brief). GREEN: an AI identity's decision is refused and its filed request stays pending for a person, with and without a confirmed policy; on the general approvals-service step decision the requester of a request cannot decide its step, with and without a confirmed policy; with KEY off nothing changes | `H1-E4-ENFORCE-EXPENSES` | S |
| `H1-E4-POLICY-CHANGE-QUORUM`, `H1-E4-RELATED-PARTY-REGISTER`, `H1-E4-ANTISPLIT-DB-PROOF`, `H1-E4-POLICY-WEB`, `H1-E4-APPROVALS-WEB`, `H1-E4-KSV-GOVERNANCE-SERVER` | confirmed, no change | | | | |
| `H1-E4-KSV-GOVERNANCE-SERVER` | one scope line | Also lists manual journals and provider-started refunds (rows 21 and 23) | | | |

**Rewiring of the retired id `H1-E4-ENFORCE-OTHER-MONEY-OUT`.** `MD-HR-PAY-INPUTS-SERVER` (payroll approval) depends on
`H1-E4-ENFORCE-PAYROLL-CREDIT`. In `med-domain-enterprise.json` the spend-matrix row cites `H1-E4-ENFORCE-PAYROLL-CREDIT`,
the refunds and credit-notes row cites `H1-E4-ENFORCE-REFUNDS` (refunds) and `H1-E4-ENFORCE-PAYROLL-CREDIT` (credit notes),
the payroll-inputs row and its packet cite `H1-E4-ENFORCE-PAYROLL-CREDIT`. `ROADMAP-UNLOCKS.json` is regenerated. These
rewirings are applied with the re-cut to `PROGRAMME-PLAN-001.json` in the docs wave.

Net: +3 packets (M + M + S), one M becomes S: +4 points. `H1-S2-GATE` should add `H1-E4-ENFORCE-PAYROLL-CREDIT` and
`H1-E4-ENFORCE-AUTHORITY-GRANTS` to its dependencies.

## 7. Owner questions

| Id | Question | Recommended default |
|---|---|---|
| OQ-E4-01 | Product defaults when a business turns approvals on (section 4.3), including the currency coming from the business, not fixed in code. | Accept 4.3. |
| OQ-E4-02 | Hold or refuse: when a payment needs more approvals, is it saved and held (recommended) or refused outright? | Hold. |
| OQ-E4-03 | Refunds: do refunds count toward the same window cap as expenses for one counterparty? | No: refunds have their own tiers and no window in the beta. |
| OQ-E4-04 | Is raising a member's approval tier a reserved matter by default, or only when a business configures it? | Only when configured; listed in both starter tables. |
| OQ-E4-05 | The numbers in 4.1 and 4.2 (`OQ-SPEND-BATCH4`). | No default: the owner and the founders supply them (D-383 A, D-396 (7)). |
