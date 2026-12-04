# HEALTH-BETA-V1: what must be true for Med Domain and CHS to run on KEYFLOWOS

Research draft, 2026-12-02. Read-only. Source: `origin/main` at `dd6fdb05a`; plans from the docs branch `wave/v1-docs-p19` (`a8e0d35e1`). Machine-readable twin: `health-beta-v1.json` in this folder. Not a directive; nothing here is released.

Under D-388, the two businesses are test businesses. Every packet below is written as a general capability for "a strict-tier healthcare business", and its values come from that business's settings. The business names appear only in fixtures, journeys and evidence.

## 0. The answer in one page

1. **Today neither business can go live, and no workflow is live-proven.** The core commerce code is on main and has real-database tests (bookings, deposits, quotes, invoices, payments, stock, team presets). But the live journeys job **fails at main `dd6fdb05a`**: "Journeys and Release 0" failed in both the ai-disabled and key-disabled jobs (run 46780421514, job 143116828265). The failures are B1-B3, D7, E2/E4/E6/E7, F1-F7, G1-G9, H1/H3, I3/I4, K3/K4, L1-L4 and Release 0, on the phone project. Production runs a commit behind main, and the redeploy waits on `DEPLOY-BY-APPROVAL-BOOTSTRAP`. Under "no fake green", even booking an appointment does not count yet.
2. **The healthcare-specific engines exist only as early versions.** They are serial and warranty, import order, dispatch, authority matrix, relationship CRM (caregivers and referrals) and the privacy tier with its consent ledger. Each stores one JSON document in `Business.metaData`, is tested only with mocked Prisma, and has no web screen. Their modules are hidden in v1 (`packages/shared/src/v1-modules.ts:143,324,584,639`). The ruling of D-381 (H1-Q2 a) requires tables before the beta, so all of them need rebuilding on tables.
3. **The rulings already define a safe day one.** D-381 says the healthcare businesses go live on commercial and operational records only, with AI off and a legal sign-off on the data classes. Health data stays out until the phase 7 admission gate (D-360, S3-Q1..Q3). Under that scope, **CHS can go live first** (rollout order 1). **Med Domain gets a governance and dispatch dry run** with test customers only until phase 7 (`H1-BETA-ACCEPT-MEDDOMAIN`), unless the owner and counsel rule otherwise (OQ-HB-04).
4. **Three things the plan misses:**
   - (a) **There is no per-business AI-off switch.** `KEY_DISABLED` is deployment-wide (`apps/server/src/core/config/env.ts:296-307`; `apps/web/src/hooks/use-key-enabled.ts:3-21`, "The switch is the deployment's"). Yet D-381 puts the beta in the same production as AI-on businesses. `H1-BETA-AI-OFF-PROOF` depends on `V1-KEY-OFF-NAV`, which is the deployment-wide nav door. New packets: `HB-BIZ-AI-SWITCH-SERVER/-WEB`.
   - (b) **The legal sign-off on data classes that D-381 requires has no packet.** New packet: `HB-LEGAL-DATA-CLASS-SIGNOFF`.
   - (c) **CHS go-live is coupled to the all-business Stage 2 gate.** `H1-BETA-ACCEPT-CHS` waits on `H1-S2-GATE`, which pulls in 37 unfinished packets (59 points) CHS does not need: E10 social, Continental tiers and daily close, QR, caregiver and aftercare, plus the external rows of `H1-S1-GATE`. New packets: `HB-GATE-SPLIT-DECISION` and `HB-GATE-CHS-DAY1`.
5. **The minimal MUST set is 71 packets and 120 points**, 8 of them new:
   - CHS live plus the shared foundation: 39 packets, **65 points**.
   - Med Domain dry run: 25 packets, **45.5 points**, which can run in parallel with CHS after wave HB-W2.
   - Med Domain live with real clients: 7 packets, **9.5 points**, plus an owner and counsel ruling.
   - SHOULD set: 20 packets, 31 points.
   - Not counted: the remaining v1 launch track (54 todo packets in V1-STATUS), which is a prerequisite for any production beta.

## 1. The two businesses (repo facts only)

### Caribbean Hearing Solutions (CHS)
General type: an audiology clinic that sells and services imported serialised devices through a network of partner clinics.

| Fact | Source |
|---|---|
| Audiology, hearing aid provision, fitting, servicing and a partner-clinic network | `docs/reconstruction/V2-BETA-CONVERGENCE-PLAN.json:148-149` |
| Rollout order 1; privacy tier HEALTHCARE_STRICT | `V2-BETA-CONVERGENCE-PLAN.json:150-151`; `architecture/journeys/caribbean-hearing-solutions.journey.json:5` |
| Patients or caregivers scan a partner-clinic QR code and book an audiology slot within a daily capacity cap | `caribbean-hearing-solutions.journey.json:15-16,40-41` |
| The audiologist links a caregiver co-decision contact and records the partner-clinic source; consent is revocable | `caribbean-hearing-solutions.journey.json:23-32` |
| Money flow: quote, then downpayment invoice, then supplier PO, then goods receipt of a serialised device within 30 days (warning at 21), then signed delivery note, then final invoice | `caribbean-hearing-solutions.journey.json:63-72,88-94` |
| Products: hearing aids (serialised), batteries and drying kits (reorder prompts); 2-year warranty with servicing | `caribbean-hearing-solutions.journey.json:80`; `V2-BETA-CONVERGENCE-PLAN.json:165-171` |
| The 30-day import clock starts at deposit payment; a breach is reported, not blocked | `docs/reconstruction/PROGRAMME-PLAN-001.json:101` (H1-Q6, D-381) |
| Receives referrals from Med Domain: name, phone, reason from a fixed non-clinical list, consent id (free-text reason only after E7) | `PROGRAMME-PLAN-001.json:123` (H1-Q8, D-381) |
| Planned go-live acceptance: QR booking at one partner clinic, one device order from deposit to warranty, one caregiver link, reminders with consent, signed import totals, success variables after two weeks | `PROGRAMME-PLAN-001.json:4139` |
| Roles named: patient or caregiver, audiologist, operations, marketing, owner | journey `actor` fields |

UNKNOWN (owner questions): country and laws; number of partner clinics; staff by role; payment methods and any insurer or third-party payer; suppliers and lead times; warranty terms, and whether one serial covers an aid or a pair; the existing system and the data to import; whether CHS shares an owner with Med Domain.

### Med Domain
General type: a home-care and clinic group run by two founders, with governance controls and a referral partner.

| Fact | Source |
|---|---|
| Integrated healthcare and digital health: HomeCare V1, growing to clinics, lab and group (V5) | `V2-BETA-CONVERGENCE-PLAN.json:120-122` |
| Rollout order 3; HEALTHCARE_STRICT | `V2-BETA-CONVERGENCE-PLAN.json:123-124`; `architecture/journeys/med-domain.journey.json:5` |
| Spend tiers, a rolling anti-splitting cap (7-day window), dual-founder reserved matters, and recusal of a conflicted founder on related-party clinic contracts | `med-domain.journey.json:15-46` |
| The clinical lead verifies clinician licence and malpractice indemnity before rostering; an expired indemnity blocks dispatch | `med-domain.journey.json:59-60,84-85` |
| The coordinator dispatches credentialed clinicians to home visits and logs completion evidence | `med-domain.journey.json:67-68` |
| Explicit consent before referring an audiology patient to CHS | `med-domain.journey.json:75-76,89-90` |
| 6-month cash runway floor; zero-PHI board pack; CMO/CIO kill switch, which takes two people to lift for Med Domain | `med-domain.journey.json:103-112`; `PROGRAMME-PLAN-001.json:239` (S3-Q7) |
| Stage 2 is a dry run with staff and test customers only, until phase 7 | `PROGRAMME-PLAN-001.json:4269` |
| The spend table is a Claude-lane starter with placeholders, never enforced unconfirmed | `docs/reconstruction/BUILD-MAP-001.md:1385` (D-383 A); `OQ-SPEND-BATCH4` |

UNKNOWN: country and laws; the HomeCare V1 service list and who pays; clinician types and headcount; the spend tiers, cap and signers; whether a home-visit record counts as an operational record before the gate; whether the founders also own CHS.

## 2. Day-one workflows and their state on main

The four states:
- **EXISTS-VERIFIED**: code plus a real-database integration test (plus a journey spec where one exists). It is **still not live-proven**, because the journeys job is red.
- **EXISTS-UNPROVEN**: mocked Prisma, an in-memory Map, no test, or hidden in v1.
- **PLANNED**: a packet exists in the plans.
- **GAP**: nothing on main.

The full step table with evidence is in the JSON.

| Workflow | Must | Verified | Unproven | Planned | Gap | Key evidence |
|---|---|---|---|---|---|---|
| WF-CHS-01 Patient books an audiology appointment | yes | 3 | 2 | 0 | 1 | Booking and deposit tables `schema.prisma:3857-3880`; `test/bookings-core.integration.test.ts`; journey F fails on phone. Gap: the public booking takes 1000-character notes (`public-create-booking.dto.ts:75-79`) and the intake route takes uploads (`site.controller.ts:592`) |
| WF-CHS-02 Sell a serialised hearing aid: quote, deposit, PO, serial, delivery, invoice, warranty | yes | 3 | 5 | 0 | 2 | There is **no serial column anywhere in `schema.prisma`**. Import orders and warranties live in metaData JSON (`serial-warranty.controller.ts:63-199`, mocked spec `:22-35`). PO, GRN and DN tables exist but are hidden (`v1-modules.ts:324,639`) |
| WF-CHS-03 Counter sale of batteries and drying kits | yes (PROPOSED) | 1 | 0 | 0 | 0 | Journey L fails on phone; the store is hidden unless the business is legacy (D-263) |
| WF-CHS-04 Aftercare and reorder reminders with consent | SHOULD | 0 | 1 | 0 | 1 | `ConsentRecord` exists (`schema.prisma:11391`), but no engine reminder checks it |
| WF-CHS-05 Caregiver link with revocable consent | SHOULD | 0 | 1 | 0 | 0 | `relationship-crm.controller.ts:77-125` (JSON); `ContactRelationship` is hidden |
| WF-SHARED-REFERRAL Consented referral from Med Domain to CHS | yes | 0 | 1 | 2 | 2 | Referrals stay in the sender's JSON and **the receiver never sees them** (`PROGRAMME-PLAN-001.json:2324`) |
| WF-MED-01 Spend approval, anti-split, dual founders, recusal | yes | 0 | 2 | 0 | 3 | `authority-matrix.service.ts:142-172` on metaData; spec has 36 `vi.fn` mocks; governance is hidden |
| WF-MED-02 Home visit with a credentialed clinician | yes | 1 | 1 | 1 | 2 | Dispatch is JSON and mocked; no crew role or screen; **no credential register** |
| WF-MED-03 Invoice home care, get paid, see runway | yes | 1 | 1 | 0 | 0 | Journeys F7a and H1 fail on phone |
| WF-BOTH-01 Staff on least privilege | yes | 1 | 0 | 0 | 1 | Presets Staff, Admin, Front desk and Bookkeeper (`settings/team/page.tsx:122-164`); no clinician or coordinator preset |
| WF-BOTH-02 Protect patient data | yes | 2 | 1 | 1 | 5 | Tier in metaData, mocked (`healthcare-privacy.service.ts:27,144-164`); **AI-off is deployment-wide only**; no engine audit; no whole-business export; no data-class sign-off |
| WF-BOTH-03 Go live: provision, import, production, rollback | yes | 0 | 0 | 0 | 4 | Journeys red at `dd6fdb05a`; production behind main; no import of serials, deposits or warranties; no per-tenant rollback |

Totals by business:

| Business | Verified | Unproven | Planned | Gap |
|---|---|---|---|---|
| CHS | 7 | 9 | 0 | 4 |
| Med Domain | 2 | 4 | 1 | 5 |
| Referral between them | 0 | 1 | 2 | 2 |
| Shared by both | 3 | 1 | 1 | 10 |

Every PLANNED item and every GAP except four maps to an existing packet. The four that do not are the per-business AI switch, the data-class sign-off, the gate split and the CHS day-one journey, which are the new packets.

## 3. Health-data and legal gates

| Gate | Rule (source) | State now | Blocks day one? |
|---|---|---|---|
| G-D360 | D-360 (`BUILD-MAP-001.md:1362`): health data only under the strict tier with a consent ledger; HIPAA, GDPR and medico-legal checks first | No control matrix, admission switch or legal review (`S3-HD-*` all todo, phase 7) | No under D-381 scope. It blocks clinical records and KEY for healthcare tenants |
| G-DATA-CLASSES | D-381 / H1-Q1 a (`PROGRAMME-PLAN-001.json:43`): commercial and operational records only, AI off, **legal sign-off on data classes** | Ruled; **no packet, no record** | **Yes**: new packet HB-LEGAL-DATA-CLASS-SIGNOFF |
| G-NO-CLINICAL-INTAKE | S3-Q1 a (`:168`) | Not enforced: notes and uploads are accepted on public routes | **Yes**: KP2-HEALTH-INTAKE-BAR-SERVER/-WEB |
| G-AI-OFF | D-381; D-387 J4; `KEY-MATURITY-STAGES-DRAFT.md:125`; D-384/D-389 | Deployment-wide switch only | **Yes**: new packets HB-BIZ-AI-SWITCH-*, then H1-BETA-AI-OFF-PROOF |
| G-SIGNERS | S3-Q2 c (`:180`): external counsel and each business's adviser | Names and dates unknown | **Yes** |
| G-SUBPROCESSORS | S3-Q3 (`:192`): only providers with a signed agreement | No inventory (phase 7) | **Yes**: pull S3-HD-SUBPROCESSOR-DECISION into phase 6, because patient names and appointments are personal data from day one |
| G-AGREEMENTS | H1-BETA-AGREEMENTS (`:3657`) | None | **Yes** |
| G-TABLES | H1-Q2 a and S3-Q4 a (D-381) | Every engine is a metaData JSON document | **Yes** |
| G-NO-HARDCODE | D-388 (`BUILD-MAP-001.md:1390`) | GEN-NO-TENANT-HARDCODE is changes_requested; the continental-ops rename is open | **Yes** |
| G-ENTITLEMENT | H1-Q3 a; D-152 hides procurement, continental_ops, governance and crm_network | No per-business engine switch | **Yes** |
| G-V1-LAUNCH | D-378, D-368; GATE-JOURNEY-RUN, GATE-STAGING-RUN | Journeys job red at `dd6fdb05a`; production behind main | **Yes** |
| G-KILL-SWITCH | S3-Q7 (`:239`) | Ruled; wiring is phase 7 | No, because AI is off |
| G-DISCLOSURE-REGISTER | D-383 C; `programme-designs/RECORD-DISCLOSURE-REGISTER-DRAFT.md` | Draft; OQ-DISCLOSURE-BATCH3 and L10 (who logs a referral) open | No (SHOULD) |
| G-MED-DRY-RUN | `PROGRAMME-PLAN-001.json:4269` | Planned | **Yes for Med Domain real clients**, unless HB-MED-LIVE-DECISION rules otherwise |
| G-STAGE2-COUPLING | H1-BETA-ACCEPT-CHS depends on H1-S2-GATE | Adds 37 packets and 59 points CHS does not use | **Yes** until HB-GATE-SPLIT-DECISION |

## 4. HEALTH-BETA-V1 packet set (MUST, in dependency order)

Points: XS 0.5, S 1, M 2, L 3. **NEW** marks a new stub; every other id exists in `PROGRAMME-PLAN-001.json`. Waves are sized for 50 files or fewer, assuming roughly 5 files per S, 10 per M and 15 per L including tests. The Med Domain track (W8 to W13) can run in parallel with the CHS track (W3 to W7) once W2 has merged.

### Track A: CHS live, plus the shared foundation (39 packets, 65 points)

| Wave | Packet | Lane | Size | Now | Notes |
|---|---|---|---|---|---|
| HB-W0 (decisions) | **HB-GATE-SPLIT-DECISION** | docs | XS | new | Gate a healthcare business on its own MUST set |
| | **HB-LEGAL-DATA-CLASS-SIGNOFF** | docs | S | new | Data-class register per strict-tier business, signed by counsel and the adviser; source of the fixed reason list |
| | H1-BETA-AGREEMENTS | docs | S | 6 todo | |
| | S3-HD-SUBPROCESSOR-DECISION | docs | S | 7, pull to 6 | |
| | H1-BETA-IMPORT-DESIGN | docs | S | 6 todo | |
| HB-W1 | GEN-NO-TENANT-HARDCODE | both | S | in flight | |
| | S3-F-BETA-TENANT-FIXTURES | server | M | 6 todo | |
| | H1-FND-ENGINE-ENTITLEMENT-SERVER | server | M | 6 todo | |
| | H1-FND-ENGINE-AUDIT-TRAIL | server | M | 6 todo | |
| | **HB-BIZ-AI-SWITCH-SERVER** | server | M | new | Enforced at the model-gateway seam that KEY_DISABLED uses; default off for the strict tier |
| HB-W2 | H1-FND-ENGINE-ENTITLEMENT-WEB | web | S | 6 todo | |
| | **HB-BIZ-AI-SWITCH-WEB** | web | S | new | |
| | H1-FND-ISOLATION-HARNESS | server | M | 6 todo | |
| | S3-E7-INTEGRATION-PROOF | server | M | 7, pull to 6 | The tier is read by the intake bar and the AI default |
| | KP2-HEALTH-INTAKE-BAR-SERVER | server | S | 6 todo | Rewire: drop KP2-IA-DESIGN, add HB-LEGAL-DATA-CLASS-SIGNOFF |
| | KP2-HEALTH-INTAKE-BAR-WEB | web | XS | 6 todo | |
| HB-W3 | H1-FND-BETA-ROLES | both | M | 6 todo | |
| | H1-E1-IMPORT-ORDER-SCHEMA | server | M | 6 todo | |
| | H1-E2-SERIAL-SCHEMA | server | M | 6 todo | |
| | H1-E1-DEPOSIT-INVOICE-SERVER | server | M | 6 todo | |
| HB-W4 | H1-E2-SERIAL-INVENTORY-SERVER | server | L | 6 todo | |
| | H1-E1-IMPORT-ORDER-SERVER | server | L | 6 todo | |
| | H1-E2-WARRANTY-SERVER | server | M | 6 todo | |
| HB-W5 | H1-E1-IMPORT-BOARD-WEB | web | M | 6 todo | |
| | H1-E2-SERIAL-WEB | web | M | 6 todo | |
| | H1-E2-WARRANTY-CERT-PDF | server | S | 6 todo | |
| | H1-E2-WARRANTY-WEB | web | M | 6 todo | |
| HB-W6a | H1-BETA-TENANT-PROVISION | server | M | 6 todo | Add the dependency on HB-BIZ-AI-SWITCH-SERVER |
| | H1-BETA-AI-OFF-PROOF | server | S | 6 todo | Rewire: replace V1-KEY-OFF-NAV with HB-BIZ-AI-SWITCH-SERVER |
| HB-W6b | H1-BETA-IMPORT-BATCH-SERVER | server | M | 6 todo | |
| | H1-BETA-IMPORT-CATALOG-STOCK | server | M | 6 todo | |
| | H1-BETA-IMPORT-CUSTOMERS-OPEN-ITEMS | server | M | 6 todo | Rewire: H1-E8-TIER-PRICING-SERVER becomes optional |
| | H1-BETA-IMPORT-WEB | web | M | 6 todo | |
| HB-W7 | H1-BETA-TENANT-EXPORT | server | M | 6 todo | Rewire: export the engines that are on; do not wait for H1-FND-METADATA-RETIRE |
| | H1-BETA-ROLLBACK-RUNBOOK | gate | M | 6 todo | |
| | H1-BETA-ONBOARDING-PLAYBOOK | docs | S | 6 todo | |
| | **HB-JOURNEY-CHS-DAY1** | both | M | new | The MUST scope of H1-S2-JOURNEY-CHS |
| | **HB-GATE-CHS-DAY1** | gate | S | new | |
| | H1-BETA-ACCEPT-CHS | gate | M | 6 todo | Rewire: replace H1-S2-GATE with HB-GATE-CHS-DAY1 |

### Track B: Med Domain dry run (25 packets, 45.5 points)

| Wave | Packets |
|---|---|
| HB-W0 | H1-E8-REFERRAL-DECISION (XS, in progress); H1-E4-ENFORCEMENT-DESIGN (S); H1-E3-DISPATCH-BOOKING-DESIGN (S) |
| HB-W8a | H1-E4-POLICY-SCHEMA (M); H1-E4-POLICY-CHANGE-QUORUM (M); H1-E4-RELATED-PARTY-REGISTER (M); H1-E4-HOLD-RELEASE-CORE (M; E4 re-cut 2026-12-04, needed by H1-E4-ENFORCE-EXPENSES) |
| HB-W8b | H1-E4-ENFORCE-EXPENSES (M); H1-E4-ANTISPLIT-DB-PROOF (M) |
| HB-W9 | H1-E4-ENFORCE-PROCUREMENT (M); H1-E4-KSV-GOVERNANCE-SERVER (S); H1-E4-POLICY-WEB (M); H1-E4-APPROVALS-WEB (M) |
| HB-W10 | H1-E3-DISPATCH-SCHEMA (M); H1-E3-DISPATCH-BOARD-SERVER (M); H1-E3-CREW-ACCESS-SERVER (M); H1-E3-PROOF-PHOTO-SERVER (M; per-business setting, default off for the strict tier); H1-E3-DISPATCH-RESCHEDULE-SERVER (S; E3 re-cut 2026-12-04, needed by H1-E3-DISPATCH-BOARD-WEB) |
| HB-W11 | H1-E3-DISPATCH-BOARD-WEB (M); H1-E3-CREW-MOBILE-WEB (M) |
| HB-W12 | H1-E8-RELATIONSHIP-SCHEMA (M); H1-E8-REFERRAL-SERVER (L); H1-E8-REFERRAL-WEB (M). This is also CHS's referral inbox |
| HB-W13 | H1-S2-JOURNEY-MEDDOMAIN (M); H1-BETA-ACCEPT-MEDDOMAIN (gate M; rewire off H1-S2-GATE) |

Blocking input: OQ-SPEND-BATCH4 (spend tiers). The policy may be built, but an unconfirmed policy is never enforced (D-383 A).

### Track C: Med Domain live with real clients (7 packets, 9.5 points)

HB-W14:
- **HB-MED-LIVE-DECISION** (XS, new)
- S3-E6-REGISTER-DESIGN (S)
- S3-E6-REGISTER-SCHEMA (M)
- S3-E6-CREDENTIAL-SERVER (M)
- S3-E6-CREDENTIAL-DISPATCH-BLOCK (S)
- S3-E6-CREDENTIAL-WEB (M)
- **HB-GATE-MED-LIVE** (S, new)

All the S3-E6 items move from phase 7 to 6. If the ruling is "no", HB-GATE-MED-LIVE also depends on the whole `S3-HD-*` chain to S3-HD-ADMISSION-GATE (phase 7: 12 `S3-HD-*` packets plus the S3-E7 consent-ledger and red-team chain).

### Definitions of done for the new packets (RED then GREEN)

- **HB-BIZ-AI-SWITCH-SERVER**
  - RED: a real-database test with a canary model client. Business A (AI off) triggers a KEY chat, an inbox summary and a scheduled job, and a model call is made.
  - GREEN: zero calls for A, while business B (AI on) in the same process still gets answers. The gateway census covers the per-business check. Turning AI on needs the owner and is audited. A strict-tier business is created with AI off.
- **HB-BIZ-AI-SWITCH-WEB**
  - RED: an AI-off business on an AI-on deployment shows the KEY bubble.
  - GREEN: no KEY door at 375px or desktop for the AI-off business; the AI-on business keeps its doors; Settings shows who switched it and when.
- **HB-LEGAL-DATA-CLASS-SIGNOFF**
  - RED: no record exists.
  - GREEN: a register per business (fields, lawful basis, retention, readers) with signer and date on #273 (content private). The intake reason list and the import refusal list are generated from it and pinned by a test.
- **HB-GATE-SPLIT-DECISION**
  - RED: H1-BETA-ACCEPT-CHS depends on H1-S2-GATE.
  - GREEN: a D-number rules a per-business gate, and the depends_on fields are rewired in the plan.
- **HB-JOURNEY-CHS-DAY1**
  - RED: the e2e-live spec fails at the first missing screen (an assertion, not a crash).
  - GREEN: it passes at 375px and 1440px under ai-disabled and key-disabled at the exact merge head. It covers booking with a fixed reason, quote, required deposit, import order, serial received, signed delivery, final payment, and warranty certificate. Its non-happy paths cover: notes refused; a serial delivered twice refused; delivery without a goods receipt refused; a front-desk member refused prices; a second tenant denied.
- **HB-GATE-CHS-DAY1**
  - RED: a row lacks evidence at the production head.
  - GREEN: every row has a merge commit, a green gating run at that exact head, and production drift-identical to it.
- **HB-MED-LIVE-DECISION**
  - RED: real clients are barred until phase 7.
  - GREEN: a D-number says yes (with a field list) or no (the admission gate path).
- **HB-GATE-MED-LIVE**
  - RED: only test customers.
  - GREEN: every row is proven at the production head and the founders' go is recorded. If HB-MED-LIVE-DECISION is "no", the gate also needs S3-HD-ADMISSION-GATE.

### SHOULD (20 packets, 31 points; weeks 2 to 4 after go-live)

H1-E3-PUBLIC-QR-BOOKING-SERVER/-WEB, KP2-QR-CAMPAIGN-PORTAL-LINK, H1-E8-CAREGIVER-SERVER/-WEB, H1-E8-OUTREACH-CONSENT-GATE, H1-E2-AFTERCARE-TRIGGERS/-WEB, H1-E1-SLA-WATCHER, H1-E1-COLLATED-PACK-PDF, H1-E1-CHAIN-LINKS-WEB, H1-E1-KSV-COMMERCE-SERVER, KP2-STORE-CHECKOUT-ENTITLEMENT-SERVER, H1-BETA-OBSERVABILITY, H1-E4-ENFORCE-REFUNDS, H1-E4-ENFORCE-PAYROLL-CREDIT, S3-HD-BREACH-RUNBOOK, S3-HD-RETENTION-DECISION, S3-E6-RELEASE-REGISTER-SERVER, S3-E6-CREDENTIAL-EXPIRY-WATCHER.

QR booking becomes cheap once Track B's dispatch board exists.

### Prerequisite outside this set (v1 plan, not counted)

GATE-JOURNEY-RUN (journeys green; red today), GATE-STAGING-RUN, MIGRATION-SET-B, V1-FU-DEPLOY-ON-APPROVAL, and DEPLOY-BY-APPROVAL-BOOTSTRAP (owner). The v1 launch track has 54 todo packets (V1-STATUS at `dd6fdb05`).

## 5. Owner questions that block it

| Id | Question | Options | Recommended |
|---|---|---|---|
| OQ-HB-01 | Per-business go-live gate instead of H1-S2-GATE? | (a) per business; (b) keep | (a): the proof level is unchanged and it saves about 59 points before CHS |
| OQ-HB-02 | Countries of operation and the binding laws per business | owner supplies | none (fact). The draft found the T&T Data Protection Act only partly in force |
| OQ-HB-03 | Named external counsel and each business's adviser, and by when | owner supplies | none |
| OQ-HB-04 | Med Domain day one: dry run, or real clients' home-visit records (no clinical content) if counsel agrees | (a) dry run, then live once counsel rules; (b) wait for phase 7; (c) live now | (a) |
| OQ-HB-05 | Do Med Domain and CHS share owners or founders? | yes / no | none (fact). Affects the partner agreement and the related-party register |
| OQ-HB-06 | Move QR booking, caregiver links and reminders out of CHS day-one acceptance to weeks 2 to 4 | (a) yes; (b) no, about 13 more points first, plus the dispatch board from Track B | (a) |
| OQ-HB-07 | Which providers hold the data, in which region, with a signed DPA? | (a) only providers with a DPA; (b) accept the risk | (a), per S3-Q3 |
| OQ-HB-08 | Does production run with KEY_DISABLED/AI_DISABLED today? | yes / no | Build the per-business switch either way (D-387 J4 turns KEY on per business) |
| OQ-HB-09 | Proof photos at a client's home for healthcare | (a) setting, default off for the strict tier; (b) allowed | (a) |
| OQ-HB-10 | CHS facts: partner clinics, staff, payment methods, insurers, warranty terms, serial per aid or pair, suppliers | owner and CHS | none |
| OQ-HB-11 | Med Domain facts: services, payer, clinicians, signers, spend tiers (OQ-SPEND-BATCH4) | owner and Med Domain | none |
| OQ-HB-12 | CHS starting data and its format | owner and CHS | none. Feeds H1-BETA-IMPORT-DESIGN |
| OQ-HB-13 | Rename continental-ops (OQ-RENAME-CONTINENTAL-OPS) | (a) rename and keep aliases; (b) keep | (a), per D-388 |

## 6. Method and limits

- The code state was read with `git show` and `git grep` on `origin/main` (`dd6fdb05a`). CI was read with `gh api .../commits/dd6fdb05a/check-runs` and the journeys job log.
- Plan state comes from `PROGRAMME-PLAN-001.json`, `V1-STATUS.json`, `WORK-LEDGER.json` and `handoff/NEXT.md` on the docs branch.
- "EXISTS-VERIFIED" was checked by the presence of the integration test files and the journey specs. The tests were not run locally.
- Production itself was not inspected.
- No personal data was copied.
