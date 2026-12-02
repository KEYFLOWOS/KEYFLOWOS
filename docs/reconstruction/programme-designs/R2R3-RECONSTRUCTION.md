# R2/R3 reconstruction (D-383 B): what the terms meant, and a candidate list so nothing is lost

Read at `origin/wave/v1-docs-p19` `2d0f01cb` (plan files, BUILD-MAP rulings to D-383) and `origin/main` `5547810c`
(code). Control-room comments on issue #273 were read, not written. Nothing in the repository was changed.

Short names: **BM** = `docs/reconstruction/BUILD-MAP-001.md`; **V2** = `docs/reconstruction/V2-BETA-CONVERGENCE-PLAN.json`;
**PP** = `docs/reconstruction/PROGRAMME-PLAN-001.json`; **v1** = `docs/reconstruction/V1-PLAN-RECUT.json`; **board** =
`BOARD.md` on `coord/board`.

## 1. Finding

**No document in the repository defines "R2" or "R3" as a release or a backlog.** The strings "Release 1",
"Release 2" and "Release 3" do not occur anywhere in the repository. The only release names in the plans are
**Release 0** (BM wave R0, `BM:258`), **V1** (`BM:301`) and **V1+**, "later, preserved backlog" (`BM:370-395`).

"R2/R3" appears as a backlog in two lines of one file, both written by the server lane on 2026-11-30:

- `V2:280`: Stage 4 gate, "Remaining R2/R3 + KeyPortal + 7-Kernel convergence + ...".
- `V2:489`: packet `S4-SEVEN-KERNEL-AND-JARVIS`, "... KeyPortal, R2/R3 scale backlog, and Loop 3 Governed Evolution".

**Where the term comes from: the control room, not a file.** Issue #273 comment 7265997568 (server lane handoff,
2026-11-30 01:16 UTC, three hours before the V2 plan was committed) relays the owner's direction:

> Right after `41 / 41` (100% V1), blitz **R2 + R3** in phases aimed at plugging >= 3 live beta businesses into the
> app (Phase 1: R2 Security/Privacy/Ops/Resilience + fast-sweep of the 24 already-returned R2/R3 packets; Phase 2:
> AI/Intelligence/Agentic/RAG/Harness/UI + owner's custom beta features; Phase 3: 3-business beta -> feedback-driven R3).

The same comment counts "`37 / 41` R1 items done", and the server lane's other comments call that list "Ring 1 hard V1
blockers" (#273 7259653577, 7263686320, 7270134749; board row P309). So in that vocabulary **R1 is the 41 hard v1
blockers, R2 is what follows v1 up to and into the beta, and R3 is what the beta's feedback asks for.** One more use:
#273 7266138070 (owner ruling on P400) says the vitest 4 upgrade "is re-cut later as an R2 packet". No comment lists
the R2 or R3 items, and "Ring 2" and "Ring 3" are never written out. D-383 then ruled that the phrase means everything
after v1 (#273 7314587300).

### Nearest defined concepts (five other things called R2 or R3)

| Concept | Where defined | What R2 and R3 are there |
|---|---|---|
| R&D waves R1 to R11 | #273 7243027282 (2026-11-28); D-336 (`BM:1338`) says they "stay queued behind v1" | R1 to R4 together are "the 39 already-specified follow-on R&D packets (36 RR-*, 3 MEM-*)" in v1; which packet is in which wave is not written anywhere. R5 to R11 are seven programmes (RAG, evals, Context Genome, skills, action boundary, MCP, multi-agent) |
| Genome adoption waves | `docs/intelligence/research/fictional-intelligence-genome/GENOME-V0.1-FOUR-AUDIT-CONVERGENCE.md:57-68` | R2 "behavioral adoption" (four items), R3 "generalization only after proof" (five items) |
| Architecture risk register | `architecture/architecture-risks.md:49-50` | R2 = key-cortex is one very large module (category "Scale"); R3 = tenant-isolation coverage (marked stale at `:3-18`). The V2 plan cites this register's ids elsewhere (R27 at `V2:301`, R26 at `V2:315`), so "R2/R3 scale backlog" may have been read this way by some |
| Risk tiers | `docs/architecture/key-cognition/procedure-spec.v0.schema.json:34`; `docs/intelligence/KEYFLOWOS-CONTINUOUS-ASSURANCE-SECURITY-SURVEILLANCE-QUALITY-RESEARCH-001.md:453` | R0 to R4 are risk levels of an action, not scope |
| Review rounds | hundreds of RETURNs on #273 | R1, R2, R3 are repair rounds of one packet |

`PP` already records that the term had no definition (`PP` packet `H2-S4-SCOPE-KEYPORTAL-R2R3`, "existing_state").

## 2. Candidate list and where each item is covered now

Coverage keys: **v1** (packet id and its status in `docs/reconstruction/handoff/V1-STATUS.json`), **PP** (programme
packet), **board** (row), **KP2** (`KEYPORTAL-PACKETS.json`), **ruled** (a ruling settled or dropped it),
**NOT COVERED**.

### A. From the definition itself (#273 7265997568, 7266138070)

| # | Item | Source | Meaning | Covered by |
|---|---|---|---|---|
| A1 | R2 phase 1: security, privacy, operations, resilience | #273 7265997568 | hardening before real businesses | PP Stage 1 (`H1-S1-*`), IA-012, KEY-SEC rows, board FG-* rows |
| A2 | Fast sweep of "24 already-returned R2/R3 packets" | #273 7265997568 | land branches already returned | PP `H1-S1-SWEEP-RECONCILE`. Note: it counts 15 branches (waves S1 to S6, `V2:356`), not 24; the reconcile packet should settle the number |
| A3 | R2 phase 2: AI, agentic, RAG, harness | #273 7265997568 | KEY capability after v1 | PP `S3-E7-*`, `S3-E9-*`, `RW-R5-*` to `RW-R11-*`; board P441 to P445 |
| A4 | R2 phase 2: UI and the owner's custom beta features | #273 7265997568 | the engines the three businesses need | PP `H1-E1-*`, `H1-E2-*`, `H1-E3-*`, `H1-E4-*`, `H1-E8-*`, `H1-E10-*` |
| A5 | R3: work driven by beta feedback | #273 7265997568 | a backlog that does not exist until the beta runs | **NOT COVERED**: no packet collects, triages and cuts beta feedback |
| A6 | vitest 4 upgrade "as an R2 packet" | #273 7266138070; board P400 | dev-tool major, moderates only | **NOT COVERED** in PP (board P400 is the stale branch kept as reference) |

### B. R&D waves and genome waves

| # | Item | Source | Meaning | Covered by |
|---|---|---|---|---|
| B1 | R&D waves R1 to R4 | #273 7243027282 | 36 RR-* and 3 MEM-* follow-on packets | v1, follow-on track: 36 RR-* todo and 3 MEM-* todo in V1-STATUS (EXECUTION-PLAN phase 5) |
| B2 | R&D waves R5 to R11 | #273 7243027282; D-336 | seven unpacketised programmes | PP `RW-WAVES-DEFINITION`, `RW-R5-*` to `RW-R11-*` |
| B3 | Genome R2-A: health-to-control on one action | GENOME-V0.1-FOUR-AUDIT-CONVERGENCE.md:58 | degraded health tightens what KEY may do | v1 `RR-HEALTH-TIGHTENS-CONTROL` (follow-on, todo) |
| B4 | Genome R2-B: memory freshness experiment under #148 | same, :59 | does stale memory hurt by domain | **NOT COVERED** (#148 was ported as a deferred record by D-141; `MEM-EVAL-SUITE` is done but has no freshness experiment) |
| B5 | Genome R2-C: one goal or commitment lineage journey | same, :60 | trace a goal from source to action | PP `H2-K1-IDENTITY-DESIGN`, `H2-K1-IDENTITY-CONTRACT`, `KMA-MT-01-IDENTITY-CONTINUITY`; v1 `RR-GOAL-WRITER-CENSUS` (done) |
| B6 | Genome R2-D: structured disagreement and merge among workers | same, :61 | multi-agent work with a record | PP `RW-R11-A2A-DESIGN` |
| B7 | Genome R3: wider action boundary, SAFE_MODE, capability-registry consolidation, commitment semantics, runtime meta-learning | same, :63-68 | generalise after proof | v1 `RR-ACTION-BOUNDARY-NEXT-CAPABILITY`, `RR-KEY-SAFE-MODE`; board P444; PP `RW-R9-DESIGN`, `H2-K6-CAPABILITY-PROJECTIONS`, `H2-K7-LEARNING-*`, `H3-L3-*` |
| B8 | Architecture risk R2: split key-cortex | architecture/architecture-risks.md:49 | the largest module | v1 `RR-KEY-CORTEX-SIZE-RATCHET`; board P440, P446; PP `H2-ORGAN-*`, `H2-KERNEL-REGISTRY-CORTEX` (a ratchet, a census and ownership; no split is planned) |
| B9 | Architecture risk R3: tenant extension coverage | architecture/architecture-risks.md:50 | tables outside the tenant filter | ruled out by evidence: marked stale at `:3-18` (303 of 348 scoped, 15 operations) |

### C. BUILD-MAP "Wave V1+: later, preserved backlog" (`BM:370-395`)

| # | Item | Source | Meaning | Covered by |
|---|---|---|---|---|
| C1 | D-2 consolidation: cockpit redirect stubs, extra KEY entry points, dead billing stack | BM:374 | remove unreachable code | **NOT COVERED** as a whole (parts: v1 `HARNESS-REMOVAL`, board P446) |
| C2 | `DEFAULT_BUSINESS_ID` sweep of `client.ts` | BM:375 | no demo-tenant default | done on main: no occurrence in `apps/web/src/lib/client.ts` |
| C3 | Bookings BK-04, 05, 07, 08 | BM:376 | slot picker, old test pages, deposit settings, cancel after deposit | v1 `SWP-BOOKING-SLOTS` (done), `HARNESS-REMOVAL` (todo), `SWP-SERVICE-DEPOSIT` (done); cancel policy ruled D-26 |
| C4 | Storefront SSP-BP-04 to 08, BP-PC-06 to 08; portal web route; KP-1..35 | BM:377 | finish the customer page | v1 V1-18, V1-33, W11 store packets (done); KP2 packets (46) |
| C5 | Staged Decimal migration | BM:378 | money columns as decimals | v1 `DECIMALS-SERVER`, `DECIMALS-WEB` (launch, todo), `MIGRATION-SET-A` (done) |
| C6 | Payment tenancy: FK to Business, Payment under the tenant filter | BM:379 | tie payments to a business in the schema | tenant-filter half ruled out by evidence (architecture-risks.md:19-27: never scope `Payment`); FK half **NOT COVERED** |
| C7 | Identity: suspension state, invite reconcile, `ownerId` FK | BM:380 | suspend a member; owner integrity | owner helper done (v1 `W11-OWNER-HELPER-D11`); suspension **NOT COVERED** (D-11 ruled profile editing only) |
| C8 | Contacts CT-BP-06: firstName contract | BM:381 | one rule for the name field | **NOT COVERED** (D-25 ruled purge and audit, not this) |
| C9 | Flow-run keys from `Date.now`, duplicate OVERDUE authority | BM:382 | stable identity for timed work | **NOT COVERED** (v1 `RR-CRON-OCCURRENCE-LOCK`, done, covers cron occurrences only) |
| C10 | Tests never type-checked; package specs never run | BM:383 | harness honesty | board P290 (merged), P285, P351 |
| C11 | Soft-delete coverage (14 of 33 models) | BM:384 | deleted rows stay hidden everywhere | **NOT COVERED** (single fixes only) |
| C12 | Migration drift gate, FTS trigger, stray SQL scripts, silent findMany cap | BM:385 | schema matches migrations | **NOT COVERED** |
| C13 | Public-surface ledger and 429 tests | BM:386 | every public route listed and throttled | partly: KP2-LINK-COMPAT-PINS (customer routes), v1 `RR-WEBHOOK-INGRESS-CENSUS` (done) |
| C14 | KEY surfaces that report success for stubs | BM:387 | no fake success | board P446 |
| C15 | D-1: eight execution authorities, dead AutomationService, playbook honesty | BM:388 | one way to execute | PP `H2-K6-EXECUTION-DESIGN`, `H2-K6-EXECUTOR-CONVERGE`, `H2-K1-AUTHORITY-STORES-*` |
| C16 | Webhook processing lifecycle; legacy `/webhooks/stripe` | BM:389 | one record per provider event, replay-safe | **NOT COVERED** (D-05 authorised the legacy handler change; v1 `W1F-STORE-STRIPE-R0` done is narrower) |
| C17 | ScheduledAgentJob lease, FlowRunner durable delay, `invoice.overdue` identity | BM:390 | timed work survives a restart | **NOT COVERED** (PP `RW-R9-DESIGN` is design only, for sagas) |
| C18 | Invitation model | BM:391 | invites as records, not placeholder users | **NOT COVERED** |
| C19 | Global unique-conflict answer (P2002 to 409) | BM:391 | a duplicate is 409, never 500 | **NOT COVERED** |
| C20 | AUTH shadow, KEY capability contract test, registry drift gate, release receipt | BM:391 | gates | v1 `RR-AUTHORITY-SHADOW-PARITY` (done), `RR-ARCH-SCAN-CI`; PP `H2-RUNTIME-REGISTRY-KERNEL-COLUMNS`, `H2-L6-EVIDENCE-HARNESS` |
| C21 | `/readyz` Redis probe, migration-parity probe | BM:392 | readiness tells the truth | v1 `RR-SLO-AVAILABILITY-LEDGER` (done); parity probe goes with C12 |
| C22 | Deferred domain: ticketing and events | BM:393 | sell tickets | KP2 phase 7 |
| C23 | Deferred domains: SEO (GSC, GA4) and Shopify | BM:393 | hidden in v1 (NAV-B-HIDE) | **NOT COVERED**: nothing plans their return or removal |
| C24 | Deferred domains: projects and time billing, contracts, documents, retainers, change orders | BM:393; `docs/FREELANCER_HARDENING_ROADMAP.md:7-140` | the freelancer set | **NOT COVERED** (v1 `RR-CHANGE-ORDER-APPROVE-COMMAND` is one fix) |
| C25 | Deferred domain: helpdesk | BM:393; `docs/MASTER_ROLLOUT_PLAN.md:155` | tickets with threads and SLAs | **NOT COVERED** |
| C26 | Deferred domains: people-flow, gamification | BM:393 | HR and points | **NOT COVERED** (PP `S3-E6-HR-REGISTER-SERVER` is a register, not people-flow) |
| C27 | Deferred domains: Network and Index, public directory | BM:393; `KEYFLOWOS-STRATEGY.md:331` (MU-5) | businesses find each other; customers find businesses | **NOT COVERED** (D-376, D-377 only made the existing reads safe; v1 `HARNESS-REMOVAL` deletes the mock) |
| C28 | Deferred domain: inbound email and SMS | BM:393 | capture beyond WhatsApp | **NOT COVERED** (v1 `WEDGE-WA-INBOUND-CAPTURE` is WhatsApp) |
| C29 | Deferred domains: growth engine and paid ads | BM:393 | ads | PP `H1-E10-SCOPE-DECISION` |
| C30 | Deferred: voice metering, subscription lifecycle and AI metering | BM:393 | charge for usage | board P443; v1 `PLAN-TABLE` (done); ruled D-335 |
| C31 | Deferred: knowledge lineage, privacy derived state, connector fencing, recovery, cognition | BM:393 | KEY internals | PP `RW-R7-*`, `S3-HD-SUBJECT-RIGHTS`, `RW-R10-*`, `RW-R9-DESIGN`, `H2-K*` |
| C32 | Deferred: release canary | BM:393 | ship to a few first | **NOT COVERED** (v1 `RR-KEY-PROMPT-CANARY` is a prompt canary) |
| C33 | Deferred: admin route gate, keystore and API-key admin scopes | BM:393 | admin doors | done: v1 `RR-ADMIN-SHELL-SERVER-GATE`; `keystore-admin-guard.spec.ts` (V2 `S1-B`) |
| C34 | PR-sourced later items and control-plane work | BM:394-395 | old PRs | ruled: D-141 tied every one off |

### D. Named in the current plans but with no row

| # | Item | Source | Meaning | Covered by |
|---|---|---|---|---|
| D1 | publicListing settings toggle | `docs/reconstruction/EXECUTION-PLAN-001.md:92`, `:127` | the owner's switch for D-376 | **NOT COVERED** (the board lists it only as an owner decision) |
| D2 | Referral link email | EXECUTION-PLAN-001.md:92; `apps/server/src/modules/site/customer-referral.service.ts:21` | D-301's emailed link has no template | **NOT COVERED** |
| D3 | Order-token re-mint | EXECUTION-PLAN-001.md:92 | replace an older-format order link with a random one on request | **NOT COVERED** |
| D4 | Deleted storefronts | EXECUTION-PLAN-001.md:92 | a deleted business's public page | **NOT COVERED** |
| D5 | Five more follow-ups: documents tab scope maps, two SSE routes, shortcut overlay, finance UI for STAFF, fixture-prefix race | EXECUTION-PLAN-001.md:92-93 | from the 2026-11-30 RETURNs | **NOT COVERED** as named rows (the SSE routes may be board P314 and P315) |
| D6 | "sw.js" item | `V2:356`; PP `H1-S1-SWJS-HARDENING` says no record names it | service worker hardening | Pointer found: `docs/OPEN_GAPS_2026-08-09.md:10-28` (cache names are bumped by hand; still true at `apps/web/public/sw.js:23-28`). Give this to `H1-S1-SWJS-HARDENING`; it also answers D-383 (D) |

### E. Older roadmaps

| # | Item | Source | Meaning | Covered by |
|---|---|---|---|---|
| E1 | KEY tool layers for inventory, contracts, documents | `docs/MASTER_ROLLOUT_PLAN.md:113-136` | KEY can act on stock, contracts and files | **NOT COVERED** as product scope (v1 `KEY-TOOL-ALLOWLIST` and `KEY-TOOL-DOMAIN-HIDE` narrow the tools for v1) |
| E2 | Quote-to-cash completion; small completions; deep finance write UI | MASTER_ROLLOUT_PLAN.md:137-152 | sell and get paid | v1 (done: quotes, part payment, refunds, credit notes, pay links, journal UI) |
| E3 | Storefront intelligence is "fabricated end to end" | MASTER_ROLLOUT_PLAN.md:156-157; code at `apps/server/src/modules/site/presence/storefront-intelligence.service.ts` | advice with no real basis | **NOT COVERED** (not re-verified here; D-303 and D-331 forbid untrue claims) |
| E4 | The learning organ: assumption, hypothesis and experiment registers, metric dictionary, decision log | MASTER_ROLLOUT_PLAN.md:161-171 | the business records what it believes and tests | **NOT COVERED** (PP `H2-K7-LEARNING-*` is KEY's own learning; `S3-E5-*` is success variables) |
| E5 | Deployment | MASTER_ROLLOUT_PLAN.md:175-187 | reach production | done (owner deploys, D-266) |
| E6 | One app instance only: 28 crons with no single-runner guard | `docs/OPEN_GAPS_2026-08-09.md:37-41` | two replicas double every job | v1 `RR-CRON-OCCURRENCE-LOCK` (done), `GATE-SCHEDULER-RUN` (todo) |
| E7 | Offline-first PWA | `KEYFLOWOS-STRATEGY.md:317-322` (MU-3) | work with no signal | **NOT COVERED** (only an offline page exists) |
| E8 | Tiered access and billing | KEYFLOWOS-STRATEGY.md MU-6 | plans and limits | v1 `PLAN-TABLE` (done); D-335 |
| E9 | Client portal | FREELANCER_HARDENING_ROADMAP.md:87-105 | customers see their own work | KP2-CLIENT-ACCOUNT-SERVER, KP2-CLIENT-ACCOUNT-WEB |
| E10 | Embeddable portal widget; own domain or short link | `docs/KEYPORTAL_IMPLEMENTATION_PLAN.md` section 5 | the portal off-site | KP2-PORTAL-EMBED-WEB; board P345, P346 (custom-domain form bugs) |
| E11 | Plugin candidates: social scheduler, design assets, Zapier, vector store, observability | `docs/PLUGIN_INTEGRATION_ROADMAP.md:102-110` | optional integrations | PP `H1-E10-*`, `RW-R5-*`, `RW-R6-OTEL-TRACE-SPINE`, `RW-R10-MCP-FABRIC-DESIGN` |

`docs/KEYFLOWOS_WORLD_PLUGGED_OS_MASTER_PLAN.md`, `docs/KEY_GENOME_ROADMAP.md`, `KEY_10_ROADMAP_v2.md` and
`docs/KEYFLOWOS_100_PERCENT_ROADMAP.md` are vision or completed-phase documents; they name no release after the first
and add no item not already in the rows above.

## 3. The not-covered list: proposed stubs

30 of the 66 candidate rows are marked NOT COVERED. Sizes as in the plans (XS 0.5, S 1, M 2). Phases are EXECUTION-PLAN phases.

| Rows | Stub id | Title | Size | Phase |
|---|---|---|---|---|
| A5 | R23-BETA-FEEDBACK-LOOP | A feedback record per beta business, triaged weekly into packets; this list is "R3" | S | 6 |
| A6 | R23-VITEST4-RECUT | vitest 4 upgrade re-cut from current main in waves of at most 50 files | M | 6 |
| B4 | R23-MEMORY-FRESHNESS-EVAL | One offline experiment: does stale memory change answers, by domain | S | 8 |
| C1 | R23-DEAD-SURFACES-REMOVAL | Remove the dead billing stack and redirect stubs, each with reachability proof | M | 8 |
| C6 | R23-PAYMENT-BUSINESS-FK-DECISION | Ruling: add the Payment to Business foreign key after a production data check, or retire it | XS | 8 |
| C7 | R23-MEMBER-SUSPENSION | A suspended member is refused everywhere and keeps their records | M | 7 |
| C8 | R23-CONTACT-FIRSTNAME-CONTRACT | One rule for the contact name on every write path | S | 8 |
| C9, C17 | R23-TIMED-WORK-IDENTITY | Stable keys for flow runs, one OVERDUE authority, a durable delay and job lease | M | 7 |
| C11 | R23-SOFT-DELETE-CENSUS | Census of soft-deleted models and their readers, with a shrinking allow-list | M | 7 |
| C12 | R23-MIGRATION-DRIFT-GATE | CI fails when the schema and the migrations disagree; a parity probe at start | S | 6 |
| C16 | R23-WEBHOOK-LIFECYCLE | One stored lifecycle per provider event; the legacy Stripe route joins it | M | 7 |
| C18 | R23-INVITATION-MODEL | Invitations as their own records | M | 7 |
| C19 | R23-UNIQUE-CONFLICT-409 | A duplicate write answers 409 with a plain reason on every route | S | 6 |
| C23 to C28 | R23-HIDDEN-DOMAINS-RULING | Owner ruling per hidden domain (SEO, Shopify, projects and time, contracts, documents, retainers, helpdesk, people-flow, gamification, network and directory, inbound email and SMS): return, with a packet list, or retire | S | 7 |
| C32 | R23-RELEASE-CANARY | Ruling: is a staged release wanted at this size; if yes, a design | XS | 8 |
| D1 | R23-PUBLIC-LISTING-TOGGLE | The owner's listing switch in Settings (after the owner's decision) | S | 5 |
| D2 | R23-REFERRAL-LINK-EMAIL | The referral link is emailed after the address is verified (D-301) | S | 5 |
| D3 | R23-ORDER-TOKEN-REMINT | A member can replace an old order link with a random one | S | 5 |
| D4 | R23-DELETED-STOREFRONT-PUBLIC | Every public read of a deleted business answers the common not-found | S | 5 |
| D5 | R23-PHASE5-ROWS | Open board rows for the five follow-ups named in EXECUTION-PLAN phase 5 | XS | 5 |
| E1 | R23-KEY-ORGAN-TOOLS-RULING | Ruling: which KEY tool layers (stock, contracts, documents) return after v1 | S | 7 |
| E3 | R23-STOREFRONT-INTELLIGENCE-TRUTH | Check the store advice against real data; remove what cannot be backed | M | 6 |
| E4 | R23-BUSINESS-LEARNING-REGISTERS-DESIGN | Design: assumption, experiment and decision registers for a business | S | 8 |
| E7 | R23-OFFLINE-FIRST-RULING | Ruling: is offline use wanted beyond the crew app; if not, retire MU-3 | XS | 8 |

24 stubs, 30 points (8 M, 12 S, 4 XS). C23 to C28 share one ruling because each domain needs the owner's return-or-retire answer
before any packet can be sized; D1 to D5 belong to the v1 follow-on track (phase 5), not to R2 or R3, and are listed
so they are not lost.

**Recommended to retire rather than build:** B9 (already done), C2 (done), the tenant-filter half of C6 (unsafe by
the register's own note), E5 (done).

## 4. What to confirm with the owner

1. Is the reading above right: R1 = the 41 hard v1 blockers, R2 = after v1 through the beta, R3 = what beta feedback
   asks for? If yes, R2 is the programme plan's phases 6 and 7 plus the stubs above, and R3 starts empty.
2. The hidden domains (C23 to C28): return or retire, per domain.
