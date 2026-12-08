# C06 — Delivery, plans, verification and current state

- **Chapter of:** the KEYFLOW OS & KEY Living Constitution (index plus chapters, owner decision LC-D11; Antigravity drafting lane, LC-D12).
- **Revision:** C06-r1, a draft by Antigravity dated 2026-12-08, pending a non-author review by Claude or ChatGPT (two-key).
- **Sources absorbed (`ABSORB-C06-1`, 20 library files = 239,322 bytes, plus 4 repository JSON truth files at `main@7e14a152`):**
  - `LIB-01148` `docs/reconstruction/handoff/V1-STATUS.md`
  - `LIB-01147` `docs/reconstruction/handoff/ROADMAP.md`
  - `LIB-01143` `docs/reconstruction/handoff/NEXT.md`
  - `LIB-01144` `docs/reconstruction/handoff/ORCHESTRATOR-STATE.md`
  - `LIB-01146` `docs/reconstruction/handoff/PROGRAMME-STATUS.md`
  - `LIB-01141` `docs/reconstruction/handoff/FALSE-GREEN-AUDIT-2026-11-28.md`
  - `LIB-01138` `docs/reconstruction/V1-HANDOFF-2026-11-20.md`
  - `LIB-01139` `docs/reconstruction/V1-PROGRESS-2026-11-16.md`
  - `LIB-01134` `docs/reconstruction/RECONSTRUCTION-CONTRACT.md`
  - `LIB-00509` `docs/development/EXECUTION_CONTROL_STANDARD.md`
  - `LIB-00513` `docs/development/KEYFLOWOS_PLATFORM_CONVERGENCE_PROGRAMME.md`
  - `LIB-00510` `docs/development/INTAKE-TO-OUTCOME-TRACEABILITY-CHECKPOINT-2026-10-10.md`
  - `LIB-00273` `MIGRATION.md`
  - `LIB-01151` `docs/reconstruction/product/V1-MODULE-SCOPE.md`
  - `LIB-01152` `docs/reconstruction/product/VOLUME-01-CONSTITUTION.md`
  - `LIB-01131` `docs/reconstruction/EXECUTION-PLAN-001.md`
  - `LIB-01133` `docs/reconstruction/PRODUCT-FIRST-EXECUTION-PLAN-2026-10-29.md`
  - `LIB-01137` `docs/reconstruction/SOURCE-CENSUS.md`
  - `LIB-01132` `docs/reconstruction/GOAL-SYSTEM-CENSUS.md`
  - `LIB-01130` `docs/reconstruction/CONNECTOR-STACK-CENSUS.md`
  - Repository JSON truth files read at `KEYFLOWOS/KEYFLOWOS` `main@7e14a152ba962119d680dd76f0050be0c6bda5bf`: `docs/reconstruction/handoff/V1-STATUS.json`, `docs/reconstruction/V1-PLAN-RECUT.json`, `docs/reconstruction/WORK-LEDGER.json`, and `docs/reconstruction/handoff/V1-VERIFICATION.json`.
- **Remaining C06 library backlog:** 70 rows in `constitution/ABSORPTION-LEDGER.jsonl` (`BOARD.md`, `MASTER-TIMELINE.md`, `PACKET-MAP.md`, `rnd/*`, `programme-designs/*`, `product/modules/*`, `product/evidence/*`, `research-recommendations/*`, `sweep-checkpoints/*`, `journeys/JOURNEYS-RED-ROOT-CAUSE-2026-12-02.md`, `IMPLEMENTATION_SPECS_2026-08-09.md`) stay `PENDING` for subsequent `ABSORB-C06-*` batches.

Every material statement carries a truth class (§C01.6). `[LC]` marks rules governed by this Living Constitution. Delivery numbers preserve the exact revision that produced them (`4225f857` vs `7e14a152`) and separate claimed completion from proven completion.

---

## C06.1 Plan of record and current delivery snapshot

1. **Repository main head vs generated status commit.**
   - `KEYFLOWOS/KEYFLOWOS` `main` head at library freeze is `7e14a152ba962119d680dd76f0050be0c6bda5bf` (PR #524 `wave/v1-fu-s3-03`, 2026-12-06T11:15:30Z). `[IMPLEMENTED]` (repo `main@7e14a152`)
   - The generated status files (`V1-STATUS.md`, `V1-STATUS.json`, `NEXT.md`, `ROADMAP.md`, `PROGRAMME-STATUS.md`) inside `main@7e14a152` were generated at commit `4225f85764dd6777cafa25a70980cb8fdbb2c7da` (2026-12-06T10:13:27Z) via `scripts/agent-memory/*.mjs` during docs wave P50. `[IMPLEMENTED]` (`LIB-01148`, `LIB-01147`, `LIB-01143`, `LIB-01146`, `repo main@7e14a152:docs/reconstruction/handoff/V1-STATUS.json`)
   - Between `4225f857` and `7e14a152`, four PRs merged to `main`:
     - `#522` (`ee9ec8183`, `wave/v1-fu-web-shell-root-scroll`: `V1-FU-WEB-SHELL-ROOT-SCROLL` + `FU-S2-03`);
     - `#521` (`20405e4e2`, `wave/v1-fu-s3-02`: `FU-S3-02` Sales KPI strip);
     - `#523` (`f7437b371`, `wave/v1-docs-p50`: `V1-DOCS-P50` docs checkpoint);
     - `#524` (`7e14a152b`, `wave/v1-fu-s3-03`: `FU-S3-03` Sales e2e reads wait for strip loaded state). `[IMPLEMENTED]` (repo `main@7e14a152` git log)

2. **V1 Plan (`V1-PLAN-RECUT.json`) at `4225f857`.**
   - Point scale: `XS = 0.5`, `S = 1`, `M = 2`, `L = 3`. `[LC]` (`LIB-01138`)
   - **Total v1 plan:** `396` packets (`570.5` points), up from initial 166 packets (13 Nov recut) / 181 (16 Nov) / 196 (20 Nov) as reviews and R&D added follow-ups; `70` entries in `r0_register` and `26` moot packets. `[IMPLEMENTED]` (`LIB-01138`, `LIB-01139`, `repo main@7e14a152:docs/reconstruction/V1-PLAN-RECUT.json`)
   - **Counts at `4225f857`:** `[IMPLEMENTED]` (`LIB-01148`, `repo main@7e14a152:docs/reconstruction/handoff/V1-STATUS.json`)

     | Measure | Packets | Points | Share of points | Notes |
     |---|---|---|---|---|
     | Done (claimed) | 303 | 451.0 | 79.1% | Includes 19 counted done on `code-commit-subject` (uncertain) |
     | In progress | 16 | 23.0 | 4.0% | Includes partial/not_found/one-side packets |
     | Todo | 77 | 96.5 | 16.9% | Includes 47 ready (12 launch, 35 follow-on); 17 stalled >14d (5 launch) |
     | **Total v1** | **396** | **570.5** | **100.0%** | **Steps 0–8** |

   - **By track (D-263) at `4225f857`:** `none`: 87/87 done; `launch`: 210 done / 14 in-progress / 31 todo (255 total); `follow-on`: 6 done / 2 in-progress / 46 todo (54 total). `[IMPLEMENTED]` (`LIB-01148`)
   - **By step (0–8) at `4225f857`:** Step 0 (`2/0/1`, 3), Step 1 (`12/0/1`, 13), Step 2 (`6/0/1`, 7), Step 3 (`116/1/32`, 149), Step 4 (`46/2/5`, 53), Step 5 (`73/7/12`, 92), Step 6 (`32/5/3`, 40), Step 7 (`16/1/17`, 34), Step 8 (`0/0/5`, 5). `[IMPLEMENTED]` (`LIB-01148`)

3. **Whole-programme status (`4225f857`).**
   - `PROGRAMME-STATUS.md` reports `1,170` items (`1,683.5` points): `442` done, `34` in-progress, `694` todo — **`34.2%` claimed done by points; `32.6%` proven done by points** (excluding the 19 uncertain v1 rows). `[IMPLEMENTED]` (`LIB-01146`)
   - Breakdown across parts in `PROGRAMME-STATUS.md`: v1 `396` (`570.5` pts, `79.1%`); Board follow-ups outside v1 `254` (`233.5` pts, `48.2%`, 81 unsized defaulting to S=1); Phase 6 `186` (`286` pts, `2.3%`); Phase 7 `192` (`338` pts, `1%`); Phase 8 `142` (`255.5` pts, `1%`). Post-v1 comprises `520` packets (`344` firm, `176` provisional; `879.5` nominal points, range `858`–`1,004.5`). `[IMPLEMENTED]` (`LIB-01146`)
   - **[OPEN] Metric basis discrepancy between `PROGRAMME-STATUS.md` and `ROADMAP.md`:** `PROGRAMME-STATUS.md` (`LIB-01146`) reports `1,683.5` total points and `34.2%` claimed done, whereas `ROADMAP.md` (`LIB-01147`) reports `463.5` done + `1,224.5` to go (`1,688.0` pts, **`27.5%` done** across milestones M0–M5). Under C01.6, both are preserved without silent reconciliation: `ROADMAP.md` excludes non-milestone board rows / spans provisional point ranges across M0–M5, while `PROGRAMME-STATUS.md` sums all 1,170 rows with board rows defaulting to S=1. `[OPEN]` (`LIB-01146`, `LIB-01147`)

4. **Live `WORK-LEDGER.json` queues (`7e14a152`).**
   - `in_flight`: `106` total rows (`83` merged, `1` done, `7` changes_requested, `3` returned, `3` claimed, `8` ready, `1` queued) — `22` open/active items (23 server, 42 web, 21 gate, 13 docs, 7 both across all 106). `[IMPLEMENTED]` (`LIB-01143`, `repo main@7e14a152:docs/reconstruction/WORK-LEDGER.json`)
   - `follow_ups`: `359` total rows (`286` todo, `52` done, `21` in-progress; open todo+in-progress by lane: 158 web, 92 server, 68 gate, 27 docs, 14 both in total file). `[IMPLEMENTED]` (`LIB-01143`, `repo main@7e14a152:docs/reconstruction/WORK-LEDGER.json`)
   - `owner_queue`: `171` total rows (`118` answered, `53` open — 32 on defaults, 5 with no default, remainder restrictive/waiting). `[IMPLEMENTED]` (`LIB-01143`, `LIB-01144`, `repo main@7e14a152:docs/reconstruction/WORK-LEDGER.json`)

---

## C06.2 Wedge scope, product contract and Release 0

1. **V1 wedge ruling (D-263, 2026-11-24).**
   - V1 is scoped to one wedge: **a Trinidad and Tobago service business gets paid faster from WhatsApp, in TTD.** `[LC]` (`LIB-01144`)
   - The launch gate runs only on `track: launch` packets (`255` packets). `track: follow-on` packets (`54` packets: research D-261, memory D-254, store, quick sale, KEY capability) remain part of v1 and ship after launch (D-264, reversible). `wedge_first` money-truth packets go first; store and quick sale are hidden for new businesses at launch (`WEDGE-HIDE-STORE`); 10 real businesses run the launch build before the gate (`GATE-PILOT-10`, D-267). `[LC]` (`LIB-01144`, `LIB-01131`)

2. **Product promises and manual parity (`VOLUME-01-CONSTITUTION.md`, `V1-MODULE-SCOPE.md`).**
   - **Manual parity:** users can execute ordinary business flows (signup/business selection, contacts, quotes/invoices, offline/manual payments, receipts, bookings) without KEY or paid AI providers. `[LC]` (`LIB-01152`, `LIB-01151`)
   - **Money truth:** `quote -> invoice -> payment -> balance -> ledger -> audit` must remain accurate under retry, duplication, partial payment, reversal and refresh. `[LC]` (`LIB-01152`)
   - **Tenant & role scoping:** cross-tenant isolation and in-business private/shared/owned scopes (`D-100` money sight) must hold; route write scopes enforced by `REST-SCOPE-CENSUS-2026-11-13.md` and `rest-scope-census.spec.ts`. `[LC]` (`LIB-01152`, `LIB-01138`)
   - **Release 0 reference baseline (issue #186):** merged into `main` (#197, 39/44 manifests across waves 1–11a) and protected by `r0_register` (`70` entries in `V1-PLAN-RECUT.json`); no Release 0 suite or bound manifest may change except via an `r0_register` `AMEND` row authorized by an explicit owner ruling. `[IMPLEMENTED]` (`LIB-01138`, `LIB-01139`, `LIB-01151`, `repo main@7e14a152:docs/reconstruction/V1-PLAN-RECUT.json`)
   - **Module disposition refinements:** Early 2026-10-29 `V1-MODULE-SCOPE.md` (`LIB-01151`) was updated on 2026-11-12 by `BUILD-MAP-001` rulings: **D-04** puts quotes inside Release 0 (`P0-3`), **D-07** requires tokenized public customer links & receipts while retiring bare-ID pay pages (`P0-5`), **D-18** keeps storefront checkout hardened (`P1-4`), and **D-17** retains both KEY Flow and Cortex pipelines (`D-1`). `[LC]` (`LIB-01151`)

3. **Journeys A–L as v1 finish line.**
   - V1 completion requires all 12 customer/operator Playwright journeys (`apps/web/e2e/journeys/`, A through L) to pass on both mobile (`375×812`) and desktop (`1440×900`) against production builds, in both `ai-disabled` and `key-disabled` variants, via `e2e-live.yml`. `[LC]` (`LIB-01138`, `LIB-01131`, `LIB-01144`)
   - Historical status of `A–L`: at 16 Nov (`LIB-01139`) `0/12` passed (`A–F` tests on main, `G–L` in wave 2b); by 2026-12-06 (`LIB-01144` §0), `e2e-live` run `47583059387` (`e43c87add`, 2026-12-05 23:33Z) recorded `213 passed / 4 failed / 3 skipped` (`ai-disabled`) and `209 passed / 4 failed / 7 skipped` (`key-disabled`), `108` green, `24` tagged, **`2` red (`E4` and `L3`)**, plus `H1` failing after `00:00 UTC` (zoned-range boundary, `47589143379`). `[IMPLEMENTED]` (`LIB-01139`, `LIB-01144`)

---

## C06.3 Execution Control Standard and Definition of Done

1. **Bounded packet states and health (`EXECUTION_CONTROL_STANDARD.md`).**
   - Every active packet holds exactly one state: `CHARACTERIZING | IMPLEMENTING | PROVING | FIXING_PROOF_FAILURES | READY_TO_MERGE | MERGED | CHECKPOINTED | BLOCKED`. `[LC]` (`LIB-00509` §1)
   - Every update classifies health as `GREEN / PROGRESSING`, `YELLOW / FRICTION`, or `RED / BLOCKED`, separating **code/architecture health**, **proof/admission health**, and **repository/process health**. `[LC]` (`LIB-00509` §2, §9)
   - **Momentum alarm:** triggered after 6+ substantive operations without state transition, 2 consecutive identical failures, 2 CI failures without new root cause, or branch-hygiene breach; requires an explicit momentum report and scope ledger (`Declared / Resolved / Remaining / Deferred / Dropped / Superseded`). `[LC]` (`LIB-00509` §3–§4)
   - **No silent scope reduction:** never delete/weaken proof obligations, edit gates to pass, convert failures into skips without justification, or hide unresolved work as docs-only. A failing gate is information. `[LC]` (`LIB-00509` §8)
   - **Execution loop:** `SELECT -> RE-RESOLVE CURRENT MAIN -> CHARACTERIZE ACTUAL CODE -> MAP TO FINDING/JOURNEY/KERNEL -> DEFINE INVARIANTS + FAILURE MATRIX -> HARDEN SURGICAL PACKAGE -> IMPLEMENT -> TEST/MIGRATE/SIMULATE -> FULL CI -> ADVERSARIAL REVIEW -> MERGE -> POST-MERGE VERIFY -> DURABLE CHECKPOINT`. `[LC]` (`LIB-00509` §6)

2. **Packet & wave building rules (`EXECUTION-PLAN-001.md` D-378, `V1-HANDOFF-2026-11-20.md`, `ORCHESTRATOR-STATE.md`).**
   - **Tests first:** RED commit contains tests only and fails on base for the named assertion; FIX commit touches no test without ruling/reason and preserves failure on base. `[LC]` (`LIB-01131` §1, `LIB-01138` §2)
   - **Two independent reviews:** security-tenancy and correctness-regression on the exact head; any later semantic push invalidates old reviews and requires delta review. `[LC]` (`LIB-01131` §1, `LIB-01138` §2, `LIB-00513`)
   - **Branch hygiene & wave compaction:** one PR per wave, merged one wave at a time under `D-239`/`D-240`/`D-272`, within divergence limits (**at most 25 commits and 50 files** vs `main`; compact file-by-file agent work onto clean RED + FIX commits; `.agent-control/*` stays at `main` copy in wave PRs). `[LC]` (`LIB-00509` §10, `LIB-01131` §2, `LIB-01144` §1, §5)
   - **Fixture prefixes & secrets:** new test fixtures register `^[kv]NN[a-z]_$` in `apps/server/test/helpers/fixture-prefixes.json`; never commit secret literals (secret scanning checks every commit in PR range). `[LC]` (`LIB-01138` §2, `LIB-01144` §1)
   - **R&D before building (D-398):** follow-ups and gaps pass R&D (`docs/reconstruction/rnd/`) with failing test + prevention guard before `next.mjs` exposes them to build queues. `[LC]` (`LIB-01144` §1, `repo main@7e14a152:docs/reconstruction/WORK-LEDGER.json`)
   - **Beta business generalization (D-388):** named beta businesses (`CHS`, `Continental HVAC`, `Med Domain`) appear only in fixtures, journeys and evidence; product capabilities remain general and business-configurable (`GEN-NO-TENANT-HARDCODE`). `[LC]` (`LIB-01144` §1)
   - **Whole-programme completion (`LIB-00509` §16, `LIB-01131` §3):** 35/35 convergence packets + all `V1-PLAN-RECUT` & `V2-BETA-CONVERGENCE-PLAN` rows + 26/26 journeys + 12/12 kernels reassessed + production drift-identical to `main`. `[TARGET]` (`LIB-00509` §16, `LIB-01131` §3)

---

## C06.4 Reconstruction Contract and Traceability Standards

1. **Reconstruction contract (`RECONSTRUCTION-CONTRACT.md`, `LIB-01134`, DRAFT framework).**
   - Requires atomic claim schema (`KF-REC-REQ-*`), audit coverage ledgers (`source_uri`, `exact_sha_or_version`, `authority_status`, `implementation_status`, `proof_status`), and recovery of 9 microhistory discovery axes (developer efficiency, AI context engineering, orchestration, nonheadline UX, research analogies, negative knowledge, performance/economics, memory/learning mechanics, rejected alternatives), separating claimed vs measured benefit. `[TARGET]` (`LIB-01134`)
   - 10 target architecture volumes defined (`LIB-01134`); under **LC-D11**, these map into the Living Constitution chapter structure `C00–C11` (`constitution/README.md`). `[LC]` (`LIB-01134`, `CL-OWNER-DECISION-20261208-D11-r1`)

2. **Traceability & source census checkpoints (`LIB-00510`, `LIB-01137`, `LIB-01133`).**
   - `SOURCE-CENSUS.md` (`LIB-01137`): initial 2026-10-29 snapshot at `b1948d2797` counted 143 PRs (62 merged, 57 open, 24 closed), 579 `.md` on `main` vs 923 `.md` on `docs/keyflow-intelligence-foundation` (note: at `7e14a152`, `.md` count on `main` grew to `1,234`, per `LC-LIBRARY-v1`). `[HISTORICAL]` (`LIB-01137`, `LC-LIBRARY-v1`)
   - `INTAKE-TO-OUTCOME-TRACEABILITY-CHECKPOINT-2026-10-10.md` (`LIB-00510`): delivered read-only paginated PR reader `scripts/intelligence/open_pr_inventory.mjs` (39 open PRs at 2026-10-10, avoiding GitHub's 30-item truncation) and defined the unlock lineage `DECLARED -> IMPLEMENTED -> PROVEN -> ADMITTED -> LIVE` (unconnected to automerge). `[IMPLEMENTED]`/`[HISTORICAL]` (`LIB-00510`)

---

## C06.5 Truth Verification, False-Green Audit and `status.mjs`

1. **False-Green Audit of 2026-11-28 (`FALSE-GREEN-AUDIT-2026-11-28.md`, D-331 / D-332).**
   - Audited `main@c950dd11` (note: dated record at `dd6fdb05a` 2026-12-02 notes the 3 critical `FG-SEC-*` leaks `listAtRisk` private contact leak, `BusinessEventService.getTimeline` missing `businessId`, and `crm.contact-detail.spec.ts` `it.fails` were subsequently fixed on `main`). `[HISTORICAL]` / `[IMPLEMENTED]` (`LIB-01141`)
   - **Critical & High gate defects surfaced by D-331:** `verify-vitest-shards.mjs` passing `skipped`/`todo` (`FG-SHARD-SKIP-TODO`); `packages/db` encryption specs absent from CI (`FG-DB-PKG-TESTS`); vacuous assertions (`FG-ETHICS-CACHE-VACUOUS`, `FG-SERVER-VACUOUS`); `e2e-live.yml` previously never run (`FG-E2E-NEVER-RUN`, subsequently fixed and run); untyped server test files (`FG-SERVER-TESTS-UNTYPED`); missing `unit-network-guard` CI run (`FG-UNIT-GUARD-NOT-IN-CI`); `status.mjs` reading commit subjects instead of tree proof (`FG-STATUS-MJS`); `proof:release0` exit 3 rewritten to exit 0 in `ci-cd.yml` (`FG-RELEASE0-EXIT3`); `scripts/deploy.sh` checking "Run Tests" instead of "CI verdict" (`FG-DEPLOY-GATE`). `[HISTORICAL]` / `[OPEN]` (`LIB-01141`)
   - **GitHub security & governance audit (D-332):** Secret scanning + push protection confirmed ON; Dependabot alerts/PRs #203–#213, CodeQL, private vulnerability reporting, `main` codeowners for `.github/**`/`scripts/ci/**`/`scripts/proof-admission/**`, and Copilot ruleset insufficiency remained with the owner. `[OPEN]` (`LIB-01141`, `LIB-01131` §5)

2. **Phase 1 verification ledger (`V1-VERIFICATION.json`, `V1-STATUS.json`).**
   - `V1-VERIFICATION.json` (`7e14a152`) holds `159` recorded checks (`138 VERIFIED`, `16 PARTIAL`, `4 NOT_FOUND`, `1 MOOT`) and `5` `g_alias_5_acknowledged` shrink-only entries (`G-ALIAS-5`). `[IMPLEMENTED]` (`repo main@7e14a152:docs/reconstruction/handoff/V1-VERIFICATION.json`)
   - `status.mjs` derivations at `4225f857`: `130` `code-commit-subject+verified`, `103` `compacted-commit`, `44` `prior-status-file`, `28` `prior-status-file+wave-2b-commit`, `19` `code-commit-subject` (**UNCERTAIN**, still awaiting Phase 1 check), `9` `code-commit-subject+partial`, `5` `code-commit-one-side+partial`, `52` `no-evidence`, `2` `compacted-tests-only`, `1` `prior-status-file+moot`, `1` `prior-status-file+partial`, `1` `code-commit-one-side+verified`, `1` `code-commit-subject+not_found`. `[IMPLEMENTED]` (`LIB-01148`, `repo main@7e14a152:docs/reconstruction/handoff/V1-STATUS.json`)
   - **8 delivered packets uncounted on `4225f857`:** `FU-VITEST-DECORATOR-METADATA`, `TOF-CI-PYTHON-HARVESTER`, `RR-INDEX-COVERAGE-REPORT`, `FU-NMS-SERVER-METADATA`, `RR-OWNER-RULINGS-RECORD`, `FU-OVERLAY-LAYER-TABLE`, `SWEEP-RERUN-S2` (#516), `SWEEP-RERUN-S3` (#520), plus `FU-PRESENCE-REVENUE-SCOPE` (P100 write-set glob mismatch) read `todo` pending owner answer on `OQ-ALIAS2-02` (`delivered_by` check rule). `[IMPLEMENTED]`/`[OPEN]` (`LIB-01144` §3)

---

## C06.6 Critical path, lane allocation and active queue

1. **Remaining v1 critical path (`4225f857`).**
   - Plan-recorded remaining critical path (`11` of `34` steps): `CLAIM-LOOP > DEMO-PREVIEW > HARNESS-REMOVAL > NAV-B-HIDE > NAV-B-HIDE-2 > NAV-B-LINKS > NAV-B-LINKS-KEY > SWEEP-RERUN-S7 > GATE-JOURNEY-RUN > GATE-STAGING-RUN > GATE-OWNER-TEST`. Longest remaining `depends_on` chain (`20` pts): `HARNESS-REMOVAL` onward. `[IMPLEMENTED]` (`LIB-01148`)

2. **Lane model and WIP limits (`WORK-LEDGER.json`, `ORCHESTRATOR-STATE.md`, `EXECUTION-PLAN-001.md`).**
   - `server` lane → **Antigravity** (`WIP limit: 6`); `web`, `docs`, `gate`, `both` → **Claude** (`WIP limit: 3`, owner asked to raise to 6). `[LC]` (`LIB-01144`, `repo main@7e14a152:docs/reconstruction/WORK-LEDGER.json`)
   - Control room: GitHub issue **#273** (`scripts/agent-control/control-room.json` folds `[80, 273]`; `#80` is read-only archive). `[LC]` (`LIB-01144` §1, `AGENTS.md`)

3. **Active resume queues (`NEXT.md`, `ORCHESTRATOR-STATE.md` §0 & §3, `WORK-LEDGER.json`).**
   - **Server lane (Antigravity):** Owner authorized start under **D-411** (#273 7444223174); Claude work order #273 7444225908 sequences:
     1. `V1-QUICK-SALE-SERVER` (`P0`, unblocks Journey L3 revenue = 0 defect / `FU-QUICK-SALE-L3-LEDGER`, branch `pkt/V1-QUICK-SALE-SERVER` `598440b64`);
     2. `V1-FU-REPORTS-ZONED-RANGE-SERVER` (`P0`, fixes Journey H1 midnight/zone boundary, RED test `44e22b4d2`);
     3. `V1-DECIMALS-SERVER` (`P0`, PDF line quantities + Postgres proof + `proof:release0`, unblocks `V1-VAT-BASICS-WEB` for Journey E4);
     4. `IA-012-A` R9 (`P0`, `changes_requested` #273 7394957405/7397754106, private brief `IA-012-R9-PACKET-A-FIX-BRIEF.md`, D-401/D-402/D-404(5));
     5. `P441` R3, `P443` R3 (must keep P161 tools-withheld gate), `P444` R3, `V1-FU-BLUEPRINT-LEGAL-OWNERSHIP` R3, `V1-FU-BLUEPRINT-POOL-CONTENTION` R2 (all `changes_requested` / read-not-run);
     6. Next server follow-ups: `FU-GENOME-EVOLUTION-SURFACES` (P0), `FU-L-042`, `FU-L-068`, `FU-L-069`, `FU-AUDIT-DECISIONS-ADMIN-SCOPE`, `FU-COMMERCE-STATS-CACHE-WRITERS`, `FU-COMMERCE-HEALTH-ROUTE-AUTH`, `FU-SERVER-TEST-AWARENESS-DATE-TIE`.
     - *(Status note: as of `ORCHESTRATOR-STATE.md` 2026-12-06, Antigravity had not yet posted `ACK` on #273 for the first three D-411 rows.)* `[OPEN]` (`LIB-01143`, `LIB-01144`)
   - **Claude lane:** `JOURNEYS-GREEN` (blocked on `V1-QUICK-SALE-SERVER` + `V1-DECIMALS-SERVER`), `V1-FU-E2E-H1-F1-REGRESSION` (waits for `V1-FU-REPORTS-ZONED-RANGE-SERVER`), `V1-VAT-BASICS-WEB` (`7c6fe04b0`, confirmed both lenses, waits for `V1-DECIMALS-SERVER`), `FU-PRODUCT-FORM-LEAVE-WHILE-SAVING` (building locally), `FU-ARCH-MAP-REFRESH` (waits on `OQ-ARCH-3K-WAIVER`), `CLAUDE-LANE-LOOP` (D-391 120-min self-arming chain). *(Note: `#521` `FU-S3-02`, `#522` `V1-FU-WEB-SHELL-ROOT-SCROLL`, `#523` `V1-DOCS-P50`, `#524` `FU-S3-03` subsequently merged into `7e14a152` after the `4225f857` snapshot.)* `[IMPLEMENTED]`/`[OPEN]` (`LIB-01143`, `LIB-01144`, `repo main@7e14a152`)

---

## C06.7 Milestones, Roadmap and Healthcare / Med Domain Overlays

1. **Measured delivery pace and milestone schedule (`ROADMAP.md`, `4225f857`).**
   - Measured speed: `50.7` to `128` pts/week (2026-W47: 24, W48: 128, W49: 0). Lateral post-v1 estimates are conservative (`latest` date = planning date) because post-v1 packets are larger and >50% server lane. `[INFERENCE]`/`[IMPLEMENTED]` (`LIB-01147`)
   - **Milestones M0–M5 (`LIB-01147`):**
     - **M0 (Drain queue & honest counts, Phases 0–2):** 2026-12-06; `22` in flight, `19` uncertain v1 done, `53` open owner questions.
     - **M1 (v1 launch, Phases 3–4, KEY Stage 1 Contained/Off):** `45` packets / `64` pts left (`87.4%` done), `0.5–1.3` build wks, window `2026-12-10` to `2026-12-15`. Unlocks manual business day + 4-part launch gate (Journeys A–F & H–J, owner test, sweep, release evidence).
     - **M2 (v1 follow-on, Phase 5, KEY Stage 1):** `334` packets / `293.5` pts left (`2.3%` done), `2.3–5.8` build wks, `2026-12-26` to `2027-01-25`.
     - **M3 (Phase 6 three-business beta on core engines E1–E4, E8, E10, E12; KEY Stage 2 Bounded):** `177` packets / `279.5` pts left (`2.3%` done), `2.2–5.5` build wks + `4–8` beta wks, `2027-02-07` to `2027-04-29`. Note: firm (non-provisional) Phase 6 packets are released under **D-403** (`#273 7398338492`).
     - **M4 (Phase 7 governance & AI switched on for beta; E5, E6, E7, E9, E11; KEY Stages 3–4):** `186` packets / `334.5` pts left (`1%` done), `2.6–6.6` build wks + `4–8` beta wks, `2027-03-25` to `2027-08-09`. Phases 7 and 8 are NOT released (`D-403`).
     - **M5 (Phase 8 converged KEY on 7 kernels K1–K7, Personal KEY, governed self-improvement, KeyPortal; KEY Stages 5–7):** `137` packets / `253` nominal pts (`231.5–378`) left (`1%` done), `1.8–7.5` build wks, `2027-04-07` to `2027-10-01`.

2. **Healthcare Beta & Med Domain Overlays (`ROADMAP.md` `LIB-01147`, D-393 & D-397).**
   - **Overlay MH (`HEALTH-BETA-V1`, D-393):** Reuses M2/M3 packets (no double-count in programme total); starts after M1; `67` packets (`116.5` pts), `2.9%` done, window `2026-12-30` to `2027-01-28`. Covers CHS-like device clinic live + Med Domain dry run (per-business AI switch-off, counsel-signed data-class register, provider DPAs; live clients gated on `HB-MED-LIVE-DECISION`). `[TARGET]` (`LIB-01147`)
   - **Overlay MD (`MED-DOMAIN-ENTERPRISE`, D-397):** Shares MH/M3 packets; starts after M1; `82` packets (`132.5` pts), `2.2%` done, window `2026-12-31` to `2027-01-30`. Unlocks co-founder spend/reserved-matter approvals, credential-gated dispatch, separation of client/payer/beneficiary/caregiver, local payments, real-payment/expense finance + 6-month runway, strict PHI isolation from marketing/AI/shared-owner businesses, full operation with KEY off. (Aligns with Living Constitution pilot priority **LC-D7**: Med Domain 1st, Continental HVAC 2nd.) `[TARGET]` / `[LC]` (`LIB-01147`, `CL-OWNER-DECISION-20261208-D7-r1`)

---

## C06.8 Runtime, Build, Proof and Production Hold

1. **Production state and redeploy hold (`ORCHESTRATOR-STATE.md`, `V1-HANDOFF-2026-11-20.md`).**
   - Last confirmed production commit: **`5547810c`** (owner redeploy `2026-12-01`). `[IMPLEMENTED]` (`LIB-01144`)
   - Current `main` remains **un-deployed** on hold until the v1 launch gate (**D-172** / **D-266**), waiting on owner bootstrap `DEPLOY-BY-APPROVAL-BOOTSTRAP` for `DEPLOY-dd6fdb05a` (retitled to current `main`). Un-deployed security fixes already on `main` include `86c115ef8` (safety fail closed), `8cc6fd8e5` (public booking staff business-scoped), and `0c4115d25` (server payment methods enforced). `[IMPLEMENTED]` / `[OPEN]` (`LIB-01144` §0 & §3, `LIB-01138` §6)

2. **[OPEN] Runtime and build contradiction (`MIGRATION.md` `LIB-00273` vs `ORCHESTRATOR-STATE.md` `LIB-01144` / `AGENTS.md`).**
   - `MIGRATION.md` (`LIB-00273`) documents Replit removal (env-driven `APP_URL`/`API_URL`/`PUBLIC_BASE_URL`, S3 object storage, OAuth redirect chain, Postgres `DIRECT_URL` vs pooled `DATABASE_URL`), **and claims**: Node `20.x LTS`, pnpm `10.x`, and running NestJS API via `tsx` because workspace packages export `.ts` directly (`tsc` supposedly fails with `SyntaxError`). `[HISTORICAL]` / `[DEPRECATED]` (`LIB-00273`)
   - Newer authoritative repo evidence (`ORCHESTRATOR-STATE.md` `LIB-01144` §0 & §5, `V1-HANDOFF-2026-11-20.md` `LIB-01138` §5, `AGENTS.md` D-21) specifies **Node `22.23.4`** (`.nvmrc`), **pnpm `9.15.0`**, and **mandatory `tsc` compilation** (`pnpm --filter @keyflow/shared --filter @keyflow/db --filter @keyflow/api build` + `pnpm --filter server build` / `node dist/main.js`, plus `npx prisma generate` in `packages/db` per worktree) because `tsx` breaks NestJS `emitDecoratorMetadata` DI. `[IMPLEMENTED]` (`LIB-01144`, `LIB-01138`, `AGENTS.md`)
   - **Disposition:** `LIB-00273` runtime/toolchain claims (`Node 20`, `pnpm 10`, `tsx` production API) are marked `[DEPRECATED]` / superseded by current build truth above; S3, env-URL precedence, and Postgres `DIRECT_URL` guidance in `LIB-00273` remain `[IMPLEMENTED]` pending code verification. `[OPEN]` (`LIB-00273`, `LIB-01144`)

3. **Local proof requirements (`V1-HANDOFF` §5, `ORCHESTRATOR-STATE` §0 & §5).**
   - Postgres 16 (`pgvector`, ICU locale `en-US` / `C.UTF-8`) + Redis; one DB suite at a time; `.env` loaded; `NODE_OPTIONS=--max-old-space-size=6144` (or 8 GB) for server `tsc`/build; web `tsc` requires `npx next typegen` first; lint ratchets (`server <= 3343`, `web <= 26`); `node scripts/proof-admission/run-manifests.mjs --skip-build`; `pnpm --filter server proof:release0 -- --skip-build` (stale after 600s `KF_PROOF_REPORT_STALE`). `[IMPLEMENTED]` (`LIB-01138` §5, `LIB-01144` §5)

---

## C06.9 Active Code-Substrate Censuses

1. **Goal System Writer Census (`GOAL-SYSTEM-CENSUS.md`, `LIB-01132`, baseline `2db5e0879`, enforced by `goal-writer-census.spec.ts`).**
   - Two goal models coexist without `sourceType`/`principal`/`createdBy`/`updatedBy` provenance columns: `AiGoal` (`ai_goals`, written by `key-cortex-planner.service.ts`) and `BusinessGoal` (`business_goals`, written by `goal-tracker.service.ts`). Adding/retiring an unlisted writer fails CI. `/app/goals` is hidden in v1 (`NAV-B-HIDE-2`). `[IMPLEMENTED]` (`LIB-01132`)

2. **Connector Stack Census (`CONNECTOR-STACK-CENSUS.md`, `LIB-01130`, baseline `2db5e0879`, enforced by `connector-stack-census.spec.ts`).**
   - Three coexisting access patterns across 50+ registered files: `core-registry` (`ConnectorRegistryService`), `key-connector` (`KeyConnectorService` / `ProviderRegistryService`), and `direct-connector-status`. `[IMPLEMENTED]` (`LIB-01130`)
   - **Recorded security/architecture gaps in `LIB-01130`:**
     - `IntegrationConnection.authData` (used by `key-connector.service.ts` and `health-check.service.ts`) is **unencrypted JSON at rest** (`sync-engine.service.ts` and `integration-hub.service.ts` also query `db.integrationConnection` directly).
     - `shopify.service.ts` reads **plaintext** `ConnectorStatus.metadata.accessToken` instead of `ConnectorCredentialsService` (diverging from `shopify.controller.ts`).
     - Later planned slices unify connected-account states, encrypt `IntegrationConnection.authData`, fix `shopify.service.ts`, and retire the redundant `key-connector` substrate. `[IMPLEMENTED]` / `[OPEN]` (`LIB-01130`)

---

## C06.10 Successor Platform Convergence Programme (`LIB-00513`)

- `KEYFLOWOS_PLATFORM_CONVERGENCE_PROGRAMME.md` (`LIB-00513`) defines an 11-phase infrastructure/platform convergence DAG (`KEYFLOWOS_PLATFORM_DAG.yaml`, validated by `validate-platform-dag.mjs` and `scripts/agent-control/lib/platform-dag.mjs`): Vercel web, external NestJS/workers, one Prisma/Postgres DB, Supabase Auth, Redis/BullMQ, S3 objects, LiveKit voice, Sentry/OTel, GHCR immutable delivery, off-site backups, GitHub rulesets, secrets convergence, worktree-per-packet, OpenTofu/Ansible IaC. `[TARGET]` (`LIB-00513`)
- **Current state: `INACTIVE_SUCCESSOR` (NOT ACTIVATED).** Activation requires an explicit typed ChatGPT `DIRECTIVE` (`programme_action: ACTIVATE`) on `#80` AND is explicitly blocked by **`KF-META-CONTROL-PARSER-001`** (shared YAML-comment-aware envelope parser) before `KF-PLAT-AUTO-001` may be wired. Cannot override v1 holds or human-only production gates (`production_deployment_or_release`, `production_mutation`, `paid_resource_creation`, `secret_or_oauth_entry_without_safe_connected_writer`). `[IMPLEMENTED]` (`LIB-00513`)

---

## C06.11 Open Owner Queue and Contradictions Summary

1. **Blocking owner items (`NEXT.md`, `ORCHESTRATOR-STATE.md` §4, `V1-HANDOFF` §6):**
   - **Server-lane start & deployments:** paste/confirm server-lane start on #273 (`V1-QUICK-SALE-SERVER`, `V1-FU-REPORTS-ZONED-RANGE-SERVER`, `V1-DECIMALS-SERVER`, `IA-012-A` R9); `DEPLOY-BY-APPROVAL-BOOTSTRAP` & `PROD-FACTS-CHECK`; `OWNER-WORKER-RESTART` (if local worker installed); **rotate leaked credentials** (`STRIPE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, DB password, `NANGO_SECRET_KEY`) and mark GitGuardian false positives (`32402479`, `40161160`, `40739658`–`40739660`); reconnect Vercel; run `keyflowos-tieoff-branches.sh`; purge orphaned commits (`FU-P161-ORPHAN-COMMIT`, `FU-DOCS-P29-ORPHAN-COMMITS`, `FU-P39-ORPHAN-COMMITS`) & delete `docs/v1-docs-p41-census`. `[OPEN]` (`LIB-01143`, `LIB-01144`, `LIB-01138`)
   - **Five immediate Claude-lane rulings (`4225f857`):** `OQ-ALIAS2-02` (unblocks counting 8–9 delivered packets), `OQ-ARCH-3K-WAIVER` (`FU-ARCH-MAP-REFRESH`, rec: yes), `OQ-TIER-LOOKUP-FAIL-FALLBACK` (rec: catalog fallback), `OQ-S2-PART-PAID-REMINDERS` (rec: keep both), `OQ-ATTACHED-ASSETS-DRIVE` (+ history purge call). `[OPEN]` (`LIB-01143`, `LIB-01144`)
   - **Other key OQs:** `OQ-TODAY-QUEUE-SECTION-SCOPE`, `OQ-E3-01..03`, `OQ-E4-01..04`, `OQ-RND-P-01..02` (spend-permitting, wait for owner), `OQ-HB-03/10/11/12` & `OQ-STATE-19` & `OQ-SPEND-BATCH4` (no default), `OQ-TG18C-TITLE-MANIFEST`, `OQ-ALIAS2-01`, `OQ-A1-*` / `OQ-A2-*` / `OQ-ALA-*` / `OQ-ALB-*` (restrictive until ruled), plus `53` total open `owner_queue` rows in `WORK-LEDGER.json`. `[OPEN]` (`LIB-01143`, `LIB-01144`)

2. **Contradictions surfaced in `ABSORB-C06-1`:**
   - **[OPEN]** `LIB-00273` (`MIGRATION.md`: Node 20, pnpm 10, `tsx` API runtime) vs `LIB-01144` / `AGENTS.md` (Node 22.23.4, pnpm 9.15, mandatory `tsc` build).
   - **[OPEN]** `LIB-01146` (`PROGRAMME-STATUS.md`: 1,683.5 pts, 34.2% claimed) vs `LIB-01147` (`ROADMAP.md`: 1,688.0 pts, 27.5% done across M0–M5).
   - **[OPEN]** `LIB-01148` (`V1-STATUS.md` @ `4225f857`: `303/16/77`) inside `main@7e14a152` precedes `#521` (`FU-S3-02`), `#522` (`V1-FU-WEB-SHELL-ROOT-SCROLL`), `#523` (`V1-DOCS-P50`), and `#524` (`FU-S3-03`); regenerating `status.mjs` at `7e14a152` has not yet been run.
   - **[OPEN]** `LIB-01141` (`FALSE-GREEN-AUDIT-2026-11-28.md`) flags `FG-E2E-NEVER-RUN` and 3 `FG-SEC-*` leaks as open, while `LIB-01141` top banner & `LIB-01144` confirm those 3 `FG-SEC-*` leaks and `e2e-live` execution were subsequently addressed (`FG-SHARD-SKIP-TODO`, `FG-DB-PKG-TESTS`, `FG-SERVER-TESTS-UNTYPED`, `FG-UNIT-GUARD-NOT-IN-CI`, `FG-GATE-FILES-OWNERS`, `D-332` GitHub rulesets remain open unless closed in remaining C06/C09 rows).
