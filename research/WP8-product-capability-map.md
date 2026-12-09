# WP8: operation-to-product capability map

Status: RESEARCH, read-only. No production code, and nothing on `main` was changed. This is the WP8 work package of `research/ATLAS-RD-PROOF-PIPELINE.md`, authorised by `decisions/CL-OWNER-DECISION-20261209-D22-r1.json` (LC-D22b as amended). It changes no certification rule, denominator, schedule or admission.

Product ref: `origin/main` = `7e14a152ba962119d680dd76f0050be0c6bda5bf` (merge of PR #524, 2026-12-06). It was read only with `git show`, `git ls-tree` and `git grep`.

Dossiers (243 operations, 13 occupations):

| Payload | Occupations | Ops | proven | partial | missing | unsafe | unknown |
|---|---|---|---|---|---|---|---|
| CL-ONET-20261209-D001-r8 (home health aide) | 31-1121.00 | 31 | 0 | 5 | 26 | 0 | 0 |
| CL-ONET-20261209-D104-r9 | 11-9111.00, 43-3021.00, 43-3031.00, 29-1123.00 | 67 | 2 | 41 | 16 | 8 | 0 |
| CL-ONET-20261209-D103-r7 (HVAC) | 49-9021.00, 13-1051.00, 13-1023.00, 43-5071.00, 49-1011.00 | 81 | 2 | 52 | 23 | 4 | 0 |
| CL-ONET-20261209-D106-r3 | 43-4171.00, 13-1041.00, 43-4161.00 | 64 | 0 | 41 | 19 | 4 | 0 |
| **all** | 13 | **243** | **4** | **139** | **84** | **16** | **0** |

D001-r8 was mapped because the task named it. `/home/claude/out` also holds a later `CL-ONET-20261209-D001-r9.json`, which this run does not cover.

Outputs:
- `tools/product_map.py` is the read-only analysis script, holding the mapping table and the classification rules.
- `research/WP8-product-capability-map-rows.md` has one row for each of the 243 operations. Each row gives the owner, the status of each guard, the code and test references, the surfaces and the tool-contract recovery fields.

Reproduce:

```
python3 tools/product_map.py --repo /home/claude/kfcoord --ref origin/main --json /tmp/wp8.json \
  /home/claude/out/CL-ONET-20261209-D001-r8.json /home/claude/out/CL-ONET-20261209-D104-r9.json \
  /home/claude/out/CL-ONET-20261209-D103-r7.json /home/claude/out/CL-ONET-20261209-D106-r3.json
```

---

## 1. Method

1. **Survey.** I read the following on `origin/main`:
   - the kernel programme;
   - the generated capability registry, plus the source registry it is built from: tool contracts with family, effectClass, idempotency, reversibility, riskTier and manual route;
   - the v1 KEY tool allowlist and the phone-voice receptionist tool set;
   - the Prisma schema model list;
   - the authority, approval, evidence, event and recovery code, together with its specs (listed in section 2).

   On `atlas-coordination` I read `schemas/kwm-verbs.json`, the 13 adopted verb domains, and `authoring/PATTERNS.md`. The guard classes below follow that pattern library: approval_gate, assignment, segregation/no_self_dealing, money_movement, notification, escalation_timeout, emergency_call, physical_isolation, refrigerant_handling, clinical_act, record_release and subject_binding.

2. **Two kinds of requirement for each operation.**
   - **ACTION.** This is the semantic capability that owns the verb and object. There are 51 owners. Each is assigned to one of the 12 kernels, and each operation matches the first owner whose rule fits (`CAPABILITIES` in the script). Requirements are grouped by semantic owner, not by occupation. For example, `bank-reconciliation` serves both 43-3021 and 43-3031, and `physical-isolation` serves both 49-9021 and 49-1011.
   - **GUARDS.** These are derived mechanically from each operation's fields:
     - `approverRoles` and `APPROVE_THEN_EXECUTE` give an approval requirement: `approval-key` when KEY acts, `approval-human` when a person acts. So does an `approve` verb by a human who is not the customer.
     - `qualifications` gives `qualification`.
     - `humanAttestation` gives `attestation`, plus `counterparty-signature` when a client or customer must sign.
     - `recipients` or `requiresMessage` gives `notify-bound`.
     - The guard expressions add more:
       - `$actor = @path` or `$actor in @list` gives `assignment`.
       - `$actor != / nin @path` gives `segregation`.
       - `$now >= @t + @limit` gives `timeout`.
       - Other `$now` bounds give `time-window`.
       - `$x nin @list` gives `idempotency`.
       - A money subject bounded by a limit gives `money-limit`.
       - A `verified…` or `subject` binding gives `subject-binding`.
     - A KEY actor acting `AUTONOMOUS` or `EXECUTE_THEN_INFORM` without a gate gives `key-autonomous`.

   Each guard class maps to one product mechanism (`GUARD_MECHANISMS`).

3. **Evidence check.** Every code path and every test reference (file plus a fragment of the test title) is checked against the ref. A `proven` entry whose test cannot be found drops to `unknown`, and a missing code path also gives `unknown`. In this run every reference resolved, so no entry was downgraded and nothing is `unknown`. UI routes come from the tool contracts and are grep-checked under `apps/web/src`.

4. **Classification**, in this order:
   - `missing`: the ACTION has no product code. This holds even when a mechanism the operation would reuse is unsafe; that mechanism is reported per row as `latent`.
   - `unsafe`: any requirement contradicts a dossier guard.
   - `unknown`: the ACTION is unknown.
   - `partial`: any requirement is partial or missing, or has no test.
   - `proven`: the ACTION and every guard have code and a test.

Columns that the brief asked for and where they come from:

| Column | Source |
|---|---|
| kernel / capability | the semantic owner |
| UI / voice surface | tool contract `manualEquivalentRoute`; `RECEPTIONIST_TOOLS` in `phone-voice.service.ts`; v1 KEY sight from `V1_KEY_TOOLS` |
| authority | the approval / assignment / segregation / qualification guard mechanisms |
| evidence | the attestation mechanism, beside the dossier's own `evidence` text |
| event | BusinessEvent (best-effort) or the module's named events |
| tool contract | registry fields |
| recovery | idempotency and reversibility from the contract |
| code/test references | verified paths and test titles |

## 2. Kernel taxonomy found on origin/main

The canonical catalogue is `docs/intelligence/12-KERNEL-PROGRAMME.md` ("twelve pooled kernels … agents must not silently invent parallel kernels"). There is one dossier per kernel in `docs/intelligence/kernels/`:

| ID | Kernel | Kernel doc | Main code it owns (as used here) |
|---|---|---|---|
| K1 | Tenant Genesis & Identity | `KF-KERNEL-001-TENANT-GENESIS-IDENTITY.md` | tenant scope; `control-clearance.ts` tenant binding per surface |
| K2 | Human Authority & Organization | `KF-KERNEL-002-HUMAN-AUTHORITY-ORGANIZATION.md` | `core/authority/effective-authority.resolver.ts`, `modules/structure/*`, `modules/task-assignments/*`, `modules/governance/authority-matrix.*` |
| K3 | KEY Authority & Governance | `KF-KERNEL-003-KEY-AUTHORITY-GOVERNANCE.md` | `modules/key-autonomy/*` (proposal, control-clearance, safety), `modules/approvals/*`, `ai/v1-tool-allowlist.ts`, `governance/healthcare-privacy.*` |
| K4 | Business Knowledge | `KF-KERNEL-004-BUSINESS-KNOWLEDGE.md` | reports, `fetch_*` read-outs, SOPs |
| K5 | Capability Fabric | `KF-KERNEL-005-CAPABILITY-FABRIC.md` | `modules/ai/flow-tool-registry.ts` (286 tools, generated to `architecture/capability-registry.yaml`), `modules/capabilities/capability-contract.service.ts` |
| K6 | State Transition | `KF-KERNEL-006-STATE-TRANSITION.md` | per-module status machines (e.g. `commerce/quote-workflow.ts`) |
| K7 | Temporal / Event / Workflow | `KF-KERNEL-007-TEMPORAL-EVENT-WORKFLOW.md` | `modules/business-events/*`, `modules/temporal-flow/*`, notifications, bookings |
| K8 | Evidence & Outcome | `KF-KERNEL-008-EVIDENCE-OUTCOME.md` | `modules/evidence/*` |
| K9 | Integration & External Reality | `KF-KERNEL-009-INTEGRATION-EXTERNAL-REALITY.md` | connectors, suppliers |
| K10 | Financial Truth | `KF-KERNEL-010-FINANCIAL-TRUTH.md` | `modules/commerce`, `finance`, `payroll`, `payments` |
| K11 | Recovery & Reliability | `KF-KERNEL-011-RECOVERY-RELIABILITY.md` | IdempotencyKey, KeyActionProposal claim, SagaExecution |
| K12 | Engineering Control Plane | `KF-KERNEL-012-ENGINEERING-CONTROL-PLANE.md` | censuses such as `core/config/approval-model-registry.ts` |

Other taxonomy sources that were read:
- `docs/intelligence/04A-CANONICAL-TAXONOMY-AND-NAMING-REGISTRY.md`, which exists and was not used for mapping.
- `architecture/capability-registry.yaml`: 286 capabilities, with families execute 35, crud 79, read 117, organize 47 and draft 8.
- `core/config/approval-model-registry.ts`, the product's own census of five approval models, with `effectRunsWithoutApproval` flags.

K5 (Capability Fabric) owns no operation as its ACTION. It is the layer every mapped tool contract comes from. K11 and K12 appear only as guard owners or as evidence.

## 3. Aggregate by kernel (semantic owner of the ACTION)

| Kernel | proven | partial | missing | unsafe | unknown | total |
|---|---|---|---|---|---|---|
| K1 Tenant Genesis & Identity | 0 | 0 | 3 | 0 | 0 | 3 |
| K2 Human Authority & Organization | 2 | 23 | 9 | 2 | 0 | 36 |
| K3 KEY Authority & Governance | 0 | 6 | 0 | 5 | 0 | 11 |
| K4 Business Knowledge | 0 | 10 | 0 | 2 | 0 | 12 |
| K6 State Transition | 0 | 21 | 49 | 0 | 0 | 70 |
| K7 Temporal / Event / Workflow | 0 | 12 | 4 | 3 | 0 | 19 |
| K8 Evidence & Outcome | 0 | 21 | 4 | 0 | 0 | 25 |
| K9 Integration & External Reality | 0 | 9 | 3 | 0 | 0 | 12 |
| K10 Financial Truth | 2 | 37 | 12 | 4 | 0 | 55 |
| **all** | **4** | **139** | **84** | **16** | **0** | **243** |

Guard requirements, aggregated by the kernel that owns them. Each guard on each operation is counted once:

| Guard class | Owner | Product mechanism | Mechanism status | Ops | Occupations |
|---|---|---|---|---|---|
| assignment | K2 | TaskAssignment / approval-step assignee | partial | 152 | 13 |
| attestation | K8 | Evidence (photo/file/signature/checklist) | partial | 92 | 13 |
| notify-bound | K7 | notifications / communications | partial | 51 | 12 |
| segregation | K2 | AuthorityMatrix conflict-of-interest | partial | 45 | 11 |
| money-limit | K10 | AuthorityMatrix spend tiers + KEY daily spend ceiling | proven | 22 | 9 |
| approval-human | K3 | ApprovalRequest + AuthorityMatrix | **unsafe** | 20 | 8 |
| key-autonomous | K3 | KEY safety envelope (kill switch, limits, v1 sight) | proven | 23 | 8 |
| idempotency | K11 | IdempotencyKey / per-tool contract | partial | 10 | 7 |
| qualification | K2 | none | **missing** | 31 | 7 |
| time-window | K7 | none at the act level | partial | 9 | 6 |
| approval-key | K3 | KeyActionProposal approve-then-execute | partial | 18 | 5 |
| subject-binding | K1 | tenant scope only | partial | 5 | 4 |
| counterparty-signature | K8 | none | **missing** | 9 | 3 |
| timeout | K7 | dormant stale-approval sweep | partial | 5 | 3 |
| surface (voice) | K1 | phone receptionist | **unsafe** | 3 | 1 |

Per occupation:

| Occupation | proven | partial | missing | unsafe |
|---|---|---|---|---|
| 31-1121.00 Home Health Aides | 0 | 5 | 26 | 0 |
| 11-9111.00 Medical and Health Services Managers | 0 | 16 | 1 | 3 |
| 43-3021.00 Billing and Posting Clerks | 2 | 12 | 3 | 1 |
| 43-3031.00 Bookkeeping, Accounting, and Auditing Clerks | 0 | 10 | 1 | 4 |
| 29-1123.00 Physical Therapists | 0 | 3 | 11 | 0 |
| 49-9021.00 HVAC Mechanics and Installers | 0 | 13 | 13 | 0 |
| 13-1051.00 Cost Estimators | 0 | 12 | 1 | 1 |
| 13-1023.00 Purchasing Agents | 0 | 10 | 6 | 2 |
| 43-5071.00 Shipping, Receiving, and Inventory Clerks | 0 | 8 | 0 | 0 |
| 49-1011.00 First-Line Supervisors of Mechanics | 2 | 9 | 3 | 1 |
| 43-4171.00 Receptionists and Information Clerks | 0 | 21 | 4 | 3 |
| 13-1041.00 Compliance Officers | 0 | 12 | 5 | 0 |
| 43-4161.00 Human Resources Assistants | 0 | 8 | 10 | 1 |

The full table by capability (51 owners) is printed by the script and is listed per row in the rows file.

## 4. What the product already proves

**ACTION capabilities with code and a test that pins the behaviour.** Each of these still becomes `partial` on a given operation when a guard of that operation is not proven.

| Capability | Evidence |
|---|---|
| invoicing | `commerce/invoice-workflow.service.ts` + spec "multiple partials sum…"; `invoice-status-contract.spec.ts` |
| pricing and quotes | `commerce/pricing.service.spec.ts`; `quote-workflow.spec.ts` QW-01…QW-12 (legal transitions, a converted quote is frozen) |
| payment receipt and application | `invoice-workflow.service.spec.ts` (over-payment flagged), `invoice-receipt.listener.spec.ts` |
| overdue recovery | `autopilot/payment-recovery-deferral.spec.ts` (quiet hours, resume, no duplicate task) |
| bank reconciliation | `finance/bank-matching.service.spec.ts` |
| journal posting | `finance/posting.service.spec.ts` (balanced entries only) |
| payments out | `payroll/payroll.service.spec.ts` PS-12 (double click / KEY retry, no second transition); `payroll-mark-paid-authority.spec.ts` PA-05 (KEY payroll writes refused in v1) |
| ledger reports | `reports/ledger-reporting.service.spec.ts` (trial balance zero, P&L/BS tie) |
| booking | `bookings/booking-overlap.spec.ts` (all three booking paths call one overlap guard) |
| work assignment | `task-assignments/task-assignment.service.spec.ts` (idempotent assignment) |
| customer message | `notifications/do-not-contact-enforcement.spec.ts` |
| consent ledger | `governance/healthcare-privacy.spec.ts` (revocable, expirable consent; referral blocked without consent) |
| spend approval tiers | `governance/authority-matrix.spec.ts` (anti-splitting, dual-founder quorum, self-approval blocked); **only when the matrix is enabled** |

**Guard mechanisms that are proven:**
- `money-limit`: `key-autonomy-safety.service.spec.ts` "blocks auto actions that would exceed daily spend limit", together with the matrix spend tiers.
- `key-autonomous`: kill switch, daily action limit, and "requires approval when tool risk tier exceeds maxTierWithoutApproval".

Only 4 operations are proven end to end:
- 43-3021 OP06P and OP06X: KEY compares the payment against the bill.
- 49-1011 OP01 and OP02: plan jobs, assign crews. These two carry no dossier guard beyond the action.

## 5. Unsafe findings: code that contradicts a dossier guard

**U1. Human approval can be produced with no human (`approval-human`).** This affects 13 operations across D104, D103 and D106, plus 7 more where it is latent (the 20 `approval-human` operations in section 3). The evidence:
- `ai/v1-tool-allowlist.ts` lists `approval_create_request` and `approval_decide_step` in `V1_KEY_TOOLS`.
- In `ai/flow-orchestrator.service.ts` (cases `approval_create_request` and `approval_decide_step`), KEY calls `createRequest` with `requesterId: 'key_ai'` and the model-supplied `threshold`. It calls `decideStep` with `approverId: 'key_ai'`.
- The tool contract in `ai/flow-tool-registry.ts` advertises `threshold: 'Auto-approve if amount <= threshold'` and free-form `steps`.
- In `approvals/approval-request.service.ts`, `allowAutoApprove` defaults to true for internal callers. A request under the threshold is stored as `approved` with "Auto-approved: under threshold". This is pinned by the spec "auto-approves when under threshold".
- In `governance/authority-matrix.service.ts`, `evaluateRequest` returns `allowed: true, autoApproveAllowed: true` while the policy is disabled, which is the default. So `SELF_APPROVAL_BLOCKED` and `NON_MEMBER_APPROVER` do not fire.
- The product's own census (`core/config/approval-model-registry.ts`) records that callers commit before step approval and that no listener gates on `approval.step_approved`.

The dossiers need a named role to approve, with attestation. Examples are founders for spend above authority (11-9111 OP07F), the owner for a quote or PO above the limit (13-1051 OP12, 13-1023 OP14), and an HR manager for a record change (43-4161 OP03). The product can show an approved record whose approver is KEY.

**U2. Voice booking without a verified patient.** This affects 43-4171 OP05, OP06 and OP14:
- `phone-voice/phone-voice.service.ts` `RECEPTIONIST_TOOLS` offers `bookings_create_booking`, with no identity-verification step.
- `key-autonomy/action-boundary/control-clearance.ts` marks `PHONE_STREAM` as an untrusted tenant binding ("finding D1, open under VOICE").

The dossier books, cancels and reserves only for a patient verified with two identifiers (OP04).

**Not classified unsafe, but recorded as latent:**
- `ai/ai-oversight.service.ts` `escalateStaleApprovals` would auto-approve tier ≤2 KEY items after a timeout at autonomyLevel ≥3. It has no caller on the ref. If it were wired as a timer, it would contradict every `approval-key` guard.
- The KeyActionProposal path (`approval-key`) is classed partial, not unsafe. Execution after approval is proven ("cannot execute a pending proposal"). But `approve()` accepts a null approver outside the action boundary, the boundary is dormant in v1 (D-399, `key-action-proposal.service.spec.ts`), and approval is checked by tier, never by the dossier's `approverRoles`.

## 6. Top missing and unsafe capabilities, by how many occupations need them

Occupations here are those whose operations land on the gap, out of 13.

| # | Gap | Kind | Owner | Status | Occupations | Ops |
|---|---|---|---|---|---|---|
| 1 | Human approval that cannot be satisfied by KEY or a threshold (U1) | guard | K3 | unsafe | 8 | 20 |
| 2 | Credential / licence gate for the actor or approver | guard | K2 | missing | 7 | 31 |
| 3 | Counterparty (client/customer) signature bound to the act | guard | K8 | missing | 3 | 9 |
| 4 | Spend/quote/PO approval: tiers proven, approver unsafe (U1) | capability | K3 | unsafe on use | 3 | 5 |
| 5 | Recruiting: vacancy, applicant, checks, hiring, badge | capability | K2 | missing | 2 | 9 |
| 6 | Sealed bids / tender opening | capability | K10 | missing | 2 | 7 |
| 7 | Lockout / isolation / energy state | capability | K6 | missing | 2 | 7 |
| 8 | Emergency-services call route | capability | K7 | missing | 2 | 4 |
| 9 | Structured measurement with pass/fail | capability | K8 | missing | 2 | 4 |
| 10 | Identity verification of a caller/requester | capability | K1 | missing | 2 | 3 |
| 11 | Cheque handling | capability | K10 | missing | 2 | 3 |
| 12 | Regulator / statutory report | capability | K9 | missing | 2 | 3 |
| 13 | Insurance / payer claims | capability | K10 | missing | 2 | 2 |
| 14 | Voice booking without verification (U2) | surface | K1 | unsafe | 1 | 3 |

Gaps needed by a single occupation but large in operation count: home-care visit and care plan (15 ops), clinical episode record (11), vital signs and limits (5), refrigerant log (5), medication (4). D001 and the physical-therapist record (29-1123) are almost entirely `missing`. The product has no patient, visit, care-plan, vital-sign or medication model (Prisma model list).

The partial guards are the widest: assignment, attestation, notification and segregation appear in 11 to 13 of 13 occupations. One fix in each owning kernel would move many operations at once:
- **K2:** an assignee check on the domain act. Today it exists only on approval steps.
- **K8:** signer role, geo stamp and counterpart signature on evidence; independence on `evidence.verify`; no hard delete.
- **K7:** recipients bound to case roles and an on-call roster, plus an acknowledgement and timeout timer.

## 7. Limits of this analysis

- **The mapping is heuristic.** The first matching regex rule on verb, object and actor picks the owner. A few placements are arguable. For example, 31-1121 OP05c "nurse not reached…" lands on `medication`, and 49-1011 OP06 "site safety walk" lands on `inspection`. All 243 operations were mapped (0 unmapped), but not all by hand review.
- **Classification depends on the evidence table.** It is only as good as the cited code and tests. "Proven" means a test exists whose title matches the behaviour. The tests were not executed (no test run on `main`, by the read-only rule). Test bodies were not checked against every branch of the dossier guard.
- **Guard derivation is syntactic.** It reads the dossier guard expressions. A guard spelled differently may be missed, for example a money bound not named amount, total or limit.
- **Missing versus partial for domain records.** "Missing" means no model or service for the domain record. Generic primitives (tasks, evidence, time entries) were treated as `partial` only for generic manual work. They were not treated as `partial` for domain records such as visits, clinical episodes, lockouts or refrigerant.
- **Configuration-dependent behaviour is judged on defaults.** This covers the Authority Matrix (disabled by default) and the KEY autonomy profile. A business that enables the matrix closes part of U1 (self-approval, non-member approver) but not the threshold auto-approve or the missing effect gating.
- **Surfaces.** UI surfaces are the contract's manual route, grep-checked in `apps/web/src`; pages were not exercised. Voice covers only the phone receptionist tool list; `apps/voice-agent` was not analysed. Events are reported generically: BusinessEvent emission is best-effort ("swallows errors and does not throw", `business-event.service.spec.ts`).
- **Scope.** This is one product ref at one time, and four dossier revisions, of which D001 is r8 and not the newer r9. Coverage counts and readiness are separate measures. This map is neither, and it makes no admission or certification claim.
