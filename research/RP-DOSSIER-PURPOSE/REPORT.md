# RP-DOSSIER-PURPOSE: what KEYFLOW OS needs from an occupation record

Research packet under owner decision LC-D51b (`decisions/CL-OWNER-DECISION-20261211-D51-r1.json`).
Researcher session `session_017o9EBhgSujo8htk3tDp9Gr/research-RP-DOSSIER-PURPOSE`, 2026-12-11, about 10:57 to 11:15 UTC.
It read `/home/user/KEYFLOWOS` (origin/main `04a36de9`) and `atlas-coordination` (`d41d46d8`) without changing them.
The researcher's report was saved here by the orchestrator session, because the subagent could not write markdown.

**Correction (orchestrator, 2026-12-11 after the research):** the report says none of the 8 D114-D117 occupations
is depth-certified. Since then, D114 (31-9092.00, 29-1123.00) has been admitted as ledger A011 (depth 15/2211), and
D115 has passed both keys and is being recorded. The orchestrator also spot-checked claim 1 below: on origin/main,
`wp8PilotOperations` occurs only inside `packages/shared/constitution/MECHANISM-MAP.json`.

Files in this folder:
- `relevance.csv`: 1,489 scored rows.
- `globals.json`.
- `pilot/*.json`: 5 lean dossiers, with sourced O*NET extracts in `pilot/onet/`.
- `followups.json`: 14 draft rows.
- `tools/`: `relevance.py`, `onet_extract.py`, `collect_globals.py`. Each can be re-run.

## 0. Summary for the owner

**What was found**

1. **Nothing in the product reads an atlas dossier.** The only copy of dossier content in KEYFLOW OS is 243 WP8
   operations, stored as data in `packages/shared/constitution/MECHANISM-MAP.json` (`wp8PilotOperations`). A CI test
   checks only that the file is intact.
2. **The product needs small facts about jobs.** Its places for job knowledge are team presets, positions and KEY
   envelopes, flow-router role hints, the authority matrix, onboarding templates, automation templates, journeys and
   the T&T checklist. They need:
   - which modules a role can access;
   - which money decisions a role can approve;
   - which events a role owns;
   - what the business sells, and on what schedule;
   - what recurs;
   - whether the work is licensed.
3. **Scenarios make up 87-91% of the bytes of each depth record, and nothing consumes them.** None of the 43 reviewer
   hold reasons on D114-D117 cites product code; 41 concern operations, guards or state.
4. **The ops-and-guards layer paid off once, through the atlas tool WP8 (`tools/product_map.py`).** It found two
   unsafe behaviours. No WORK-LEDGER row tracks either.
   - U1: KEY or a threshold can produce a "human" approval.
   - U2: voice booking works without verifying the caller.
5. **The lean pilot.**
   - 5 tier-A occupations took about 3.5 minutes of authoring in total. A shared product survey of about 6 minutes
     came first.
   - The pilot produced 37 gap rows (11 covered, 18 partial, 8 missing) and 14 new follow-ups, and found 2 of the 3
     existing FU-ATLAS rows again.
   - For comparison, the depth format took 22-36 hours of elapsed time per two-occupation batch for D114-D117, with
     3-9 revisions per batch.
6. **Relevance tiers.**

   | Universe | A | B | C |
   |---|---|---|---|
   | O*NET (1,016) | 231 | 244 | 541 |
   | Global labels with a local title (473) | 202 | 101 | 170 |

   The other 722 global labels have no local title and are not scored.

**Recommendation**

1. Use the lean format for breadth and gap discovery, tier A first, then tier B. Add the cheap fields that have
   consumers: modules and scopes per role, who decides and up to what money limit, owned event types, and whether the
   work is licensed.
2. Put state machines, negative scenarios and attack rounds in capability packets, written once per capability.
3. Run WP8-style guard mapping per capability family, and file U1 and U2 now.
4. Finish D113-D117 as the owner already ruled.

**Trade-offs**

- The lean format alone misses U1/U2-class security defects.
- Lean records are lighter evidence, so breadth must be reported apart from depth.
- The pilot was not reviewed by anyone else.
- The relevance FIRM prior is an assumption.

## 1. NEEDS

### 1.1 Consumers and the fields each needs

**C1. Team presets**
- Code: `apps/web/src/app/app/settings/team/page.tsx:85-100` (14 modules) and `:131-167` (Staff, Admin, Front desk,
  Bookkeeper); server defaults in `apps/server/src/core/authority/module-vocabulary.ts:46,127`.
- Needs: role label, access level per canonical module, approval tier.

**C2. Positions**
- Code:
  - `JobRole` (`schema.prisma:2311`) and `OrgAssignment` (contact-only staff, preferredChannel);
  - KEY envelope in `apps/server/src/modules/structure/job-role-policy.service.ts:15-60` and
    `ai-oversight.service.ts:222-225`;
  - approval routing in `approval-routing.service.ts:131-137`;
  - `findPeople` in `structure.service.ts:1081` and `flow-tool-registry.ts:7483`.
- Needs: what C1 needs, plus level, reports-to, and whether the role works in the app or by WhatsApp/SMS.

**C3. Flow router**
- Code: `ROLE_HINTS` in `flow-router.service.ts:14-95`; 35 roles in `flow-role-subscriptions.config.ts:14-20`;
  `FlowRoleSubscription` (`schema.prisma:1154`).
- Needs: role key, owned event prefixes, importance filter.

**C4. Authority matrix**
- Code: `authority-matrix.types.ts:3-44`. It is off by default.
- Needs: which decisions need approval, money thresholds, self-approval.

**C5. Industry templates**
- Code: `onboarding-concierge/industry-templates.ts:10-21` (6 industries) and `templates.service.ts:227-300`.
- Needs: keywords, services with price and duration, hours, payment methods, welcome message.

**C6. Automation templates**
- Code: `automation-constants.ts:1-64` (triggers) and `:142-174` (shape). There are 20 templates; none is tied to a
  role or an industry.
- Needs: trigger, actions, business problem, modules, prerequisites.

**C7. Journey census**
- Code: `docs/reconstruction/journeys/JOURNEY-STEP-CENSUS.json`, 134 rows.
- Needs: step, surface, owning role.

**C8. KEY capability map**
- Code: `ai/capability-map/capability-map.seed.ts`.
- Needs: task to tool, mode, risk tier.

**C9. T&T compliance**
- Code: `business-genesis/trinidad-compliance-rules.ts:5-12` (`regulatedIndustry`).
- Needs: licensed or not, and by whom.

**C10. Dispatch crew roles**
- Code: `dispatch-qr.types.ts:1-6`.
- Needs: field role list, maximum jobs per day.

**C11. The Prisma model**, used as evidence of gaps.

**C12. MECHANISM-MAP `wp8PilotOperations`**
- Data only; no code reads it. CI checks only that the file is intact (`scripts/ci/constitution-ratchets.spec.mjs`
  EG-010).

**A1. Atlas WP8 (`tools/product_map.py`)**
- Consumes op verb, object, actor, guards, approverRoles, qualifications, attestation and recipients.
- Produced U1 and U2 (`research/WP8-product-capability-map.md` §5).

No O*NET code appears in product code except in MECHANISM-MAP.json.

### 1.2 Each depth-dossier section, mapped to a consumer

| Section | Share of bytes | Consumer |
|---|---|---|
| journey | | plausible: C5, C6, C7 |
| dutyStates | | none; modules keep their own enums |
| tasks with importance and frequency | about 1% | plausible |
| operations, guards, automation profile | 6-9% | used once by WP8; plausible for C4, C8 and capability packets |
| scenarios | 87-91% | none |
| tools, skills, knowledge | | plausible |
| records | | plausible (C11) |
| measures | | weak |
| T&T note | | plausible (C9) |
| KLs | | none outside the atlas |
| externalAuthorities | | plausible (C9) |

Fields that have consumers but that no format carries today:
- the per-role module and access map;
- owned event prefixes;
- typical services with price and duration;
- whether the role works in the app or by WhatsApp.

## 2. RELEVANCE

The rule is in `tools/relevance.py`: score = FIRM + CUSTOMER + PRODUCT.

| Part | Range | How it is scored |
|---|---|---|
| FIRM | 0-30 | An assumed prior per SOC major group: 39 and 35 score 30; 43, 41, 49 and 37 score 25; 13, 23, 27, 29, 31 and 47 score 20; 11 scores 15; 51, 45, 33, 19 and 17 score 5; 55 scores 0. O*NET has no employer-size data, and bls.gov was blocked by the network policy. |
| CUSTOMER | 0-30 | 20·(CX−1)/4 from `4.C.1.b.1.f`, plus 10·(IM−1)/4 from `4.A.4.a.8`. |
| PRODUCT | 0-40 | 8 points per module family matched by the occupation's own DWAs or software categories, out of 7 families. Medical software is excluded. |

- **Tiers:** A means score ≥ 55 and PRODUCT ≥ 16. B means score ≥ 40. Everything else is C.
- **Global labels** inherit the tier of their canonicalCandidate.
- **Unrated codes:** 105 O*NET codes have no ratings, and 102 of them fall to C.

| Universe | A | B | C | Not scored |
|---|---|---|---|---|
| O*NET | 231 | 244 | 541 | |
| Global labels with a local title | 202 | 101 | 170 | |
| Global labels without a local title | | | | 722 |
| v1 total | 433 | 345 | 711 | 722 |

**Threshold sensitivity (O*NET):**
- A ≥ 60, B ≥ 45 gives 184 / 205 / 627.
- A ≥ 50, B ≥ 35 gives 277 / 271 / 468.

**Sanity check:**
- **Top scores:** Hairdressers 97.4, Barbers, Fitness instructors, Concierges, Retail sales, Receptionists 89.8,
  Bookkeeping clerks 83.2, Accountants 76.2, Lawyers 71.8, HVAC mechanics 61.8.
- **Tier C:** engineers, scientists, 109 of 114 production (51) codes, military.
- **False positives:** Postal Service Clerks 89.7, Probation Officers 55.8, Wind Energy Operations Managers 55.8.
- **False negatives:** Dentists 44.7 (B), Massage Therapists 54.5 (B), Electricians 47.1 (B), Plumbers 42.1 (B).

**Depth work so far:**
- Of the 13 depth-certified occupations at the time of the research, 11 are tier A, 1 is B (LPNs) and 1 is C
  (Legislators).
- In D114-D117, 7 are tier A and Regulatory Affairs Specialists is B (53.4). Stockers is a marginal A (56.0).
- Tier A does not mean the product serves the job today. Med Domain occupations score A, but the product has no
  patient model.

## 3. PILOT

Each lean dossier holds:
- sourced duties with importance;
- tools and records;
- a 6-7-step journey with decisions;
- a T&T note, marked UNVERIFIED where it is;
- a product-gap table that cites code.

| Occupation | Authoring time (UTC) | Gaps: covered / partial / missing |
|---|---|---|
| 39-5012.00 Hairdressers | 11:03:27 to 11:04:16 | 1 / 5 / 2 |
| 43-3031.00 Bookkeeping clerks | 11:04:31 to 11:05:10 | 4 / 3 / 1 |
| 39-9031.00 Fitness instructors | 11:05:15 to 11:05:47 | 1 / 4 / 2 |
| 49-9021.00 HVAC mechanics | 11:05:50 to 11:06:31 | 1 / 5 / 2 |
| 27-4021.00 Photographers | 11:06:34 to 11:06:56 | 4 / 1 / 1 |

The shared product survey took about 6 minutes beforehand. The pilot was not reviewed independently.

**Depth format, for comparison** (elapsed time from claim to latest revision, from git history):

| Batch | Elapsed | Reached |
|---|---|---|
| D114 | 35h40m | r9 PASS |
| D115 | 36h05m | r9 |
| D116 | 33h31m | r7 |
| D117 | 22h14m | A3 NOT_FIT |

Across these batches there were 43 hold reasons, and none cites product code.

**Notable lean gaps:**
- The fitness template sells memberships and class packs (`industry-templates.ts:88,90`), but there is no
  entitlement model. `Subscription` (`schema.prisma:4795`) is the business's own plan.
- The Bookkeeper preset cannot reconcile (`finance.controller.ts:65-73` against `page.tsx:159-165`).
- Dispatch jobs are JSON in `Business.metaData` (`dispatch-qr.service.ts:709-725`). They record no time, parts or
  sign-off (`dispatch-qr.types.ts:172-175`).
- `ConsentRecord` lacks likeness and service-safety consent (`schema.prisma:11396`).
- There is no client e-signature.
- Group classes have no capacity or recurrence.
- There is no counter checkout with tips or commission.

**What the lean format misses, which capability packets will need:**
1. Guard and authority defects (U1/U2 class).
2. Lifecycle negative cases.
3. Attestation and qualification rules.
4. Multi-actor timeouts.
5. Clinical depth, until a patient model exists.

## 4. Open questions for the owner

1. Should the lean format be adopted for D118 onwards, and counted separately from depth?
2. Should capability packets become the home of state machines?
3. Should U1 and U2 be filed now?
4. Should bls.gov be allowed, or should the owner supply the 1,195 global-label list?
5. How should S3 and S4 be defined?
6. Should depth work on Med Domain occupations continue or pause?

## 5. Limits

- The FIRM prior is an assumption, and the module-family lists are a judgement written in code.
- The pilot was not reviewed independently.
- The depth-format times are elapsed time, not effort.
- T&T statements are unverified unless they cite product code.
- The owner's Drive was not read.
