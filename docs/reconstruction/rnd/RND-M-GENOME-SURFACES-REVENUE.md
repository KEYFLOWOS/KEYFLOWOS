# RND-M-GENOME-SURFACES-REVENUE: what of the old genome branch is not on main, and how to finish it

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Cluster `RND-M-GENOME-SURFACES-REVENUE`,
ledger row V1-GENOME-SURFACES-REVENUE (alias FU-GENOME-SURFACES-REVENUE). Read on 2026-12-03 against `origin/main` at
`816b520ce`. Line numbers are on that commit. "Branch" means `origin/pkt/V1-FU-GENOME-SURFACES-REVENUE` at
`aa1b5544c` (2026-11-23; merge-base `b94477a7a`; 35 commits, 69 files, +4811/-316).

**Every behavioural claim here is traced, not run.** This environment has no `node_modules`. Section 9 lists what a
builder must run first.

## 0. Summary

- **What the branch holds.** Three stacked packets and two trailing RED commits:
  1. FU-KEY-ACTION-GENOME-PROJECTION (`fa3812246`..`67d0b5e32`). **On main, identical** (`4d48a53de`, `b4b6bcf00`).
  2. FU-GENOME-EVOLUTION-SURFACES (`80d38762c`..`1c3567096`, 26 files, +1376/-71). **Not on main, and not tracked.**
     It is in no plan, ledger, build map or status file. Main covers three of its cases and half-covers five.
  3. FU-GENOME-SURFACES-REVENUE (`c7544acf5`..`aa1b5544c`, 48 files, +2260/-264). Server half **on main, rewritten**
     (wave M31, PR #256, row P106-GENOME-SERVER). Web half **not on main**.
- **The server contract did not change.** Main's fresh server build returns the same shape the branch's web half was
  written for: composites as `null`, named in `withheldForRevenue`. The branch's web diff applies to main cleanly
  (`git apply --check`), except two components main has deleted.
- **What a non-revenue reader sees on main today.** The server withholds correctly. The web was never told. The
  genome hub, the profile genome tab and the executive brief throw on `null.replace` or `null.toFixed`. The genome orb
  and the KEY chat chip show `0%` (section 1.3).
- **Still leaking on main (server).** `GET evolution-proposals` serves financial and sales proposals, with their
  patch, to any member. Approve returns the whole integrity result. `GenomeGateGuard`'s refusal carries
  `genomeIntegrity`. `audit/decisions` serves money verdicts (section 1.2).
- **Recommendation.** Two packets, no rebuild of the server half. **FU-GENOME-SURFACES-REVENUE** (web, M): port the
  branch's web half by patch and add what it missed. **FU-GENOME-EVOLUTION-SURFACES** (server, M, new plan entry):
  re-port by hand, tests first, because the diff does not apply. Keep the old branch as reference until both merge.
  Do not merge it.

## 1. Evidence

### 1.1 Packet 1, FU-KEY-ACTION-GENOME-PROJECTION: on main

The packet touched seven files. `git diff 67d0b5e32 b4b6bcf00` is empty over five of them: main's compacted commits
equal the branch at the packet's last commit. The other two, `temporal-flow.service.ts` and `fixture-prefixes.json`,
differ only through later work on main; the packet's own hunks are identical. `V1-STATUS.json` says `done`, evidence `b4b6bcf0`. Nothing to do.

### 1.2 Packet 2, FU-GENOME-EVOLUTION-SURFACES: not on main, not tracked

- **Tracking.** The id appears once on main: `docs/key/KEY-AUDIT-2026-11-30.md:359`, under "Returned but never
  merged", noted "(not on the board)". It is absent from `V1-PLAN-RECUT.json`, `WORK-LEDGER.json`,
  `BUILD-MAP-001.md` and `V1-STATUS.json`. It has no remote branch of its own. The only copy is inside this branch.
- **Case by case**, against the branch's `apps/server/test/genome-evolution-surfaces.integration.test.ts` (763 lines,
  fixture prefix `v76g_`, not registered on main) and `genome-evolution-surfaces-readers.spec.ts`:

| Case | Asserts, for a member without revenue read | Main today |
| --- | --- | --- |
| GES-01 | the proposals list serves only non-financial proposals | **No.** `genome-evolution.controller.ts:33-40` returns `service.list` whole. No module scope on the route. |
| GES-02, 02b, 12 | create, approve, reject, edit of a financial proposal need revenue write (D-128) | **No.** `settings:write` only (`:42-98`). |
| GES-03 | approve answers without the genome integrity result | **No.** `genome-evolution.service.ts:140-171` returns `{ proposal, genome }` whole. |
| GES-04 | generate-from-temporal-flow makes and answers only non-financial proposals | **Partial.** The reader reaches the temporal analysis (`:56-64`, service `:86-100`). No `moneySections: false`, no filter on the answer. |
| GES-05, 06 | command centre items, executive brief and mode briefs quote only non-financial proposals | **Partial.** Filtered by section name only: `business-command-center.service.ts:349-351`, `business-intelligence.service.ts:50-52`, `key-executive-mode.service.ts:303`. The filter is narrower than the branch's. The branch used `isFinancialGenomeEvolution`, which also reads the text and patch. |
| GES-06b | mode briefs drop the sales candidate made from paid invoices | **Yes**, by section: `key-executive-mode.service.ts:261`. |
| GES-07 | `audit/decisions`: money verdicts withheld, rule-trace metadata and confidence left out, totals count what is served | **No.** `key-cortex-audit.controller.ts:141-155` returns the 50 latest rows whole. |
| GES-08, 08b | timeline `genome.updated` and constitution rows lose composite scores and the "from 52% to 57%" summary | **No.** `withoutCompositeScores` and `carriesCompositeScores` do not exist on main. |
| GES-09, 14 | experiments bridged from a FINANCIAL recommendation need revenue read; start, complete, cancel need revenue write | **Partial.** The list filters by text (`key-genome.controller.ts:525-545`). By id is open (`:555-560`). No provenance check. Actions need `settings:write` only. |
| GES-11 | the governance summary does not list such experiments | **Partial.** Text only: `key-genome-governance.service.ts:105`. |
| GES-15 | the genome gate's refusal carries no integrity | **No.** `genome-gate.guard.ts:26-31`. |
| GER-01, 02 | brief export and `run_comprehensive_analysis` pass their reader | **Yes.** `genome-document-pack.controller.ts:33-41`, `intelligence-adapter.service.ts:115-120`. |

- **Web reach.** `evolution-proposals-panel.tsx:57` reads the list and prints the reason (`:211`) and the patch as
  JSON (`:225`). The profile genome tab renders this list, so GES-01 is not API-only.
- **Stale on main.** `git diff 67d0b5e32 1c3567096 | git apply --check` fails on 15 files. Since the merge-base
  main changed `temporal-flow.service.ts` (+773/-45), `key-genome.controller.ts` (+106/-19), the evolution controller
  and service, and the audit controller. Main also moved one rule: the `business` DNA score is now withheld
  (`genome-finance-scope.ts:731-734` allow-list; `blueprint.controller.ts:118-131` returns `business: null`). The
  branch's guard fix says the missing pillars "are not money sections and stay". On main that is wrong for
  `business`.

### 1.3 Packet 3, FU-GENOME-SURFACES-REVENUE

**Server half: on main, rewritten.** Ruling B4 had it built fresh. Compared by behaviour:
- Same helper file and export names: `genome-composites-for-reader.ts` (563 lines on main, 305 on the branch), with
  `readsRevenueFor`, `genomeIntegrityForReader`, `blueprintForReader`, `constitutionVersionForReader`,
  `growthChannelForReader`, `marketingSnapshotForReader`. Same contract (`:11-12`): withhold as `null` plus
  `withheldForRevenue`, never recompute.
- Main's `genome-surfaces-revenue.integration.test.ts` holds every SR id the branch has and adds SR-18, 19, 21, 22.
- Main goes further: mixed sections are scrubbed (`risk.financialRisks`, `:104-163`) and `business` DNA is withheld.

**The final RED-only commit `aa1b5544c` (round-3 findings), against main:**

| Id | Asserts | Main |
| --- | --- | --- |
| SR-17 | genome-chat history stores and serves no money DNA value, money field list or integrity text | **Satisfied.** Same test at `genome-surfaces-revenue.integration.test.ts:1133`. Storage: `genome-chat.service.ts:272-297`. Read: `:122-182`. |
| MGC-01..03 | signals, recommendations and the memory event filed from the marketing snapshot are classified as the snapshot is | **Satisfied.** Same spec on main, `genome-marketing-growth-classifier.spec.ts:28,46,72`. Code: `genome-finance-scope.ts:176,215-218,242-250,256`. |
| MGW-01 | the marketing-growth panel renders a withheld snapshot as withheld, without a crash | **Not satisfied.** `key-genome-marketing-growth-panel.tsx:328` and `:355` call `snapshot.channelDiversificationScore.toFixed(0)`; `:328` calls `snapshot.overallRisk.toLowerCase()`. Both are `null` from `marketingSnapshotForReader` (`:542-563`). The branch has this RED and no GREEN. |

**Web half: not on main.** No file under `apps/web/src` mentions `withheldForRevenue`. The web types still say
`number` where the server says `number | null`:

| Web type on main (`apps/web/src/lib`) | Server type on main |
| --- | --- |
| `api/business-genome.ts:39-45,58-63`, `api/intelligence.ts:92-94`: composites `number`, stage `string` | `genome-composites-for-reader.ts:94-99`, `business-intelligence.types.ts:45-48`: `| null` |
| `api/business-command-center.ts:53-55,64-66,89-91,135-138` | `business-command-center.types.ts:59-62,99,123` |
| `blueprint-types.ts:432` `completeness: number`; `api/business-genome.ts:1933,1935` | `null` from `blueprintForReader` (`:376`) and `marketingSnapshotForReader` (`:549`) |

**What a non-revenue reader sees on main, per surface:**

| Surface (mount) | Code on main | Result with the withheld shape |
| --- | --- | --- |
| Genome hub hero (`/app/genome`) | `genome-hero.tsx:149` `genome.genomeStage.replace` | TypeError. The page falls to `app/app/error.tsx`. |
| Genome orb (hub, profile tab, KEY chat preview) | `genome-orb.tsx:74,75,82,241-248` | `0%` integrity on a rose ring, stage "Unknown", readiness `0%`. A wrong number. |
| Executive brief (`/app/intelligence`) | `executive-brief-panel.tsx:118` `stage.replace`; `:109` | TypeError. |
| Profile genome overview | `genome-overview.tsx:178`; `:144-191` | TypeError. |
| Profile reports panel | `genome-reports-panel.tsx:140`; `:97,136` | TypeError. |
| Profile DNA sections list, constitution panel | `dna-sections-list.tsx:33`, `constitution-panel.tsx:206-208` | "Integrity: %"; a grade colour computed from `null`. |
| Marketing-growth panel | `key-genome-marketing-growth-panel.tsx:328,355` | TypeError. |
| KEY chat chip | `key-genome-chip.tsx:37,60-61` | "Genome 0%" until the three pillars are met. |
| KEY chat history, onboarding genome step, genome chat toast | `key-chat-history.tsx:126`, `genome-chat-step.tsx:59` (`business ?? 0`), `genome-chat-panel.tsx:226` | A "Business" bar at 0; "Genome Integrity is now null%". **The branch fixes none of these.** |
| Command centre cards | `command-health-strip.tsx:26-33` and the genome and KEY genome cards | **Not mounted.** TODAY-4BLOCK removed them from the page (`command-center/page.tsx:3-7`). Nothing imports them. `getBusinessCommandCenterSnapshot` has no caller. |

**Stale in the branch's web half.**
- `components-v2/command-health-strip-v2.tsx` and `mission-control-hero.tsx` are deleted on main (`2b97265e5`). The
  branch's test `genome-withheld-state.test.tsx` imports the first, so it cannot be copied whole.
- Every other web file the branch edits is unchanged on main since the merge-base, except `constitution-panel.tsx`
  (hunks land with a 26-line offset).
- One defect in the branch: `genome-overview.tsx` still colours the DNA icon with `scoreColor(0)` when withheld.

**Who it affects.** Any member without revenue read who opens the genome hub, the profile genome tab, Intelligence
or KEY chat: broken pages or a false `0%`. Through section 1.2, the same member reads financial proposals.

## 2. Root cause

- **Code.** The server and the web each declare the response types by hand. Ruling B4 split the packet by lane. The
  server half merged with `| null`. The web declarations stayed `number`, so `tsc` (strict is on,
  `apps/web/tsconfig.json:7`) could not flag one of the dozen unguarded uses.
- **Process.**
  - A `both`-lane packet was tracked by its server half. `V1-STATUS.json` shows FU-GENOME-SURFACES-REVENUE as `todo`
    with no evidence; board row P106 shows "merged". Neither says "web half open".
  - The server tests assert JSON. No test renders a web surface with the withheld shape, so CI cannot see the crash.
  - FU-GENOME-EVOLUTION-SURFACES was built stacked inside another packet's branch and never got a plan row. When the
    top packet was rebuilt fresh, the middle one was lost. The KEY audit noticed it and nothing followed.
  - The read-scope census lists the open routes (`REST-READ-SCOPE-CENSUS.md:376,863`) as "open, follow-up", with no
    packet id. A recorded gap without an owner packet stays open.

## 3. Prior art inside the repo

- `genome-composites-for-reader.ts` and `genome-finance-scope.ts` on main: every projection the server packet needs
  already exists. `isFinancialGenomeEvolution` and `readableGenomeEvolutionEvents` are on main
  (`key-action-genome-projection.ts:73,152`). Packet 2 calls them. It adds no new classifier.
- The branch's `apps/web/src/lib/genome-withheld.ts` (22 lines): `isServedScore`, `pctOrWithheld`, `stageOrWithheld`,
  `WITHHELD_LABEL`. One helper for every surface (D-388: a general capability, not a per-card fix).
- `apps/web/src/app/app/store/components/money-withheld.tsx`: the store's wording for the same state.
- `apps/web/src/components/ui/__tests__/overlay-stack-census.test.ts`: the pattern for a source census in web tests.
  `apps/server/src/core/config/rest-read-scope-census.spec.ts`: the AST reader for controller handlers.
- Release 0: `scripts/proof-admission/manifests/cortex-audit-tenant.json` binds
  `cortex-audit-tenant.integration.test.ts` and `key-cortex-audit.controller.spec.ts`, with
  `allowAdditionalCases: false`. The branch changed the controller and edited neither suite.

## 4. Prior art outside the repo

- OWASP API Security Top 10 2023, API3 Broken Object Property Level Authorization: authorise each property a
  response exposes (https://owasp.org/API-Security/editions/2023/en/0xa3-broken-object-property-level-authorization/).
- CWE-203, Observable Discrepancy: a total, a rank or a count can reveal a withheld value
  (https://cwe.mitre.org/data/definitions/203.html). Hence "withhold, do not recompute".
- TypeScript `strictNullChecks`: a nullable type makes the compiler demand the null case at every use
  (https://www.typescriptlang.org/tsconfig/#strictNullChecks). The cheapest guard is a truthful type.
- WCAG 2.2, 1.4.1 Use of Color: a withheld state needs text, not only a grey ring
  (https://www.w3.org/TR/WCAG22/#use-of-color).

## 5. Options

| Option | What | Cost | Risk |
| --- | --- | --- | --- |
| **A. Merge or rebase the old branch** | Bring all 35 commits to main. | High. | Rejected. It re-adds a second server implementation of what M31 already merged (same file names, different bodies), and conflicts in at least ten server files. The ledger row forbids it. |
| **B. Port the web half by patch, re-port packet 2 by hand** | Web: apply the branch's web diff minus the two deleted files, then add what it missed. Server: write the GES tests first from the branch's file, then the fixes against main's helpers. | Web M, server M. | The web patch was written for the same contract, so little drift. The server port needs care in `temporal-flow.service.ts` and around the Release 0 bound audit suites. |
| **C. Rewrite both from scratch** | Ignore the branch. | Higher than B. | Throws away three review rounds of findings on packet 2 and a web diff that applies cleanly. |

## 6. Recommendation: option B, as two packets

### 6.1 FU-GENOME-SURFACES-REVENUE (plan id; ledger row V1-GENOME-SURFACES-REVENUE), web half

- **Lane** web. **Size** M. Branch from current main.
- **Port, do not rewrite.** `git diff b94477a7a aa1b5544c -- apps/web`, without `command-health-strip-v2.tsx` and
  `mission-control-hero.tsx`, applies to main. Split it into the tests-first commit and the fix commit.
- **RED, fails on main:**
  - `apps/web/src/app/app/genome/__tests__/genome-withheld-state.test.tsx`: the branch's GWS-01..05 without the two
    deleted components. Add one case each for `GenomeHero`, `GenomeOverview`, `ExecutiveBriefPanel`,
    `GenomeReportsPanel`, `ConstitutionPanel`, `KeyGenomeChip`, the pillar bars and the chat-panel toast. Each renders
    the withheld shape and asserts: no throw; the text has "Withheld"; the text has no `null`, `NaN`, `undefined`,
    and no `0%` for a withheld field. On main these throw or print `0%`.
  - `.../business-genome/__tests__/marketing-growth-withheld.test.tsx`: the branch's MGW-01 and MGW-02 as written.
    MGW-01 throws on main.
  - The census of section 7.1.
- **GREEN:**
  - `lib/genome-withheld.ts` and the type changes in the four `lib` files of section 1.3, plus
    `GenomeMarketingGrowthSnapshot` and the growth channel type.
  - Every surface in the section 1.3 table renders through the helper. That includes the four the branch missed:
    the marketing-growth panel, the two pillar-bar files, the chat-panel toast, the DNA icon colour.
  - The unmounted command centre cards get the branch's edits too. They must compile once the types are truthful,
    and the edits apply cleanly. Deleting dead cards is a separate hygiene packet.
  - `tsc --noEmit` and web lint pass. A revenue reader's rendering is unchanged (GWS-04, MGW-02).
- **Proof level:** the two test files, the census, the tests of every web folder touched, web type check and lint.
  Full suites and Release 0 at the wave head (D-265). No server file changes.
- **Rulings:** D-100, D-128, D-233, D-234, Ruling B4, D-388, D-398.

### 6.2 FU-GENOME-EVOLUTION-SURFACES (new plan entry and ledger row), server

- **Lane** server. **Size** M. P0 on the launch track for the same reason as its parent (D-263: KEY safety fixes
  stay on launch). Depends on nothing unmerged.
- **Re-port by hand.** The patch does not apply (section 1.2). Read `80d38762c`..`1c3567096` as the specification.
- **RED, fails on main:** `apps/server/test/genome-evolution-surfaces.integration.test.ts`, ported from the branch
  with a newly registered fixture prefix. Failing on main: GES-01, 02, 02b, 03, 04, 07, 08, 08b, 09, 11, 12, 14, 15.
  Pins expected to pass: GES-05, 06, 06b, 10, 13, GER-01, GER-02. Add one case to GES-05/06: a proposal in a served
  section whose reason states a figure is not quoted. Add to GES-15: the refusal does not name `business` in
  `missingPillars` for a reader without revenue read (main's rule, section 1.2). Update `genome-gate.guard.spec.ts`
  as the branch's `d9d9bfd20` does, keeping the owner assertion.
- **GREEN:** each failing case passes, using main's `readsRevenueFor`, `genomeIntegrityForReader` and
  `isFinancialGenomeEvolution`. The three section-name filters of GES-05/06 call `isFinancialGenomeEvolution`.
  Revenue readers and internal callers are unchanged. No assertion weakened.
- **Proof level:** the new test, the specs of each folder touched, server type check and lint. **This packet runs
  `proof:release0` itself** (D-265): it changes `key-cortex-audit.controller.ts`, whose spec and integration test are
  bound by `cortex-audit-tenant.json`. Do not edit either bound suite. If a bound case fails, stop and post
  CONTRADICTION.
- **Also in the definition of done.** Classify each of the 16 `calculateGenomeIntegrity` call sites, including the
  three that section 9 leaves untraced, as internal or reaching a response; the census of section 7.2 records the
  result. Decide the governance summary's "Genome overall" for a reader without revenue read (section 9) and pin it
  with a test.
- **Not closed by this packet.** It projects `audit/decisions` by revenue scope only. `REST-READ-SCOPE-CENSUS.md:863`
  also asks for an admin scope on that route. That row stays open and keeps its own packet id; the builder must not
  mark it closed.
- **Rulings:** D-100, D-128, D-233, D-234, D-238, D-265, D-398.

### 6.3 The old branch, and the order

- Keep `origin/pkt/V1-FU-GENOME-SURFACES-REVENUE` as the reference until both packets merge. Then delete it. Never
  merge it.
- The two packets touch different lanes and can run in parallel. If only one can start, start 6.2: it closes a leak.
- In the same wave, census lines `REST-READ-SCOPE-CENSUS.md:376,386,863` gain the packet id.

### 6.4 Ruling ids used

| Id | One-line meaning |
| --- | --- |
| D-100 | A member without revenue read sees no money signals at all. |
| D-128 | The KEY genome's financial rows are written with revenue write and read with revenue read. |
| D-233 | A finance DNA score is finance, on every surface, and must not be inferable from a grade, rank or summary. |
| D-234 | Sales-derived performance data is finance by default; ambiguous provenance fails closed. |
| D-238 | Proposal-family events follow D-234: a financial proposal is withheld or redacted; status and risk are no side channel. |
| Ruling B4 | Owner, batch B, 2026-11-26 (issue #80 comment 7179130521; not in `BUILD-MAP-001.md`): the server half is built fresh on main; the web half is left to Claude. |

## 7. Guard

1. **Web census** (in 6.1), `apps/web/src/__tests__/genome-withheld-census.test.ts`, on the overlay-stack census
   pattern:
   - The composite fields in `lib/api/business-genome.ts`, `intelligence.ts`, `business-command-center.ts` and
     `lib/blueprint-types.ts` are declared with `| null`. This keeps `tsc` as the first guard.
   - Every non-test file under `apps/web/src` that reads `genomeIntegrity`, `executiveReadinessScore`, `genomeStage`,
     `sourceGenomeIntegrity`, `sourceGenomeStage`, `keyGenomeOverall`, `keyGenomeReadiness`, `keyGenomeConfidence`,
     `channelDiversificationScore`, `overallRisk` or `blendedCac` imports `@/lib/genome-withheld`, or sits on a
     reviewed allowlist with a reason.
   - No such file applies `?? 0` or `|| 0` to one of those fields, or to `genomeDnaScores.<key>`. That pattern is
     what turns "withheld" into "0%".
   - Limit: it is a text census. A value passed through a prop under another name is not seen. The render tests of
     6.1 cover the surfaces known today.
2. **Server census** (in 6.2), `apps/server/src/core/config/genome-reader-projection-census.spec.ts`, on the
   read-scope census's AST reader:
   - Every non-test caller of `calculateGenomeIntegrity` and of `GenomeEvolutionService.list` outside
     `blueprint.service.ts` is in a file that calls `genomeIntegrityForReader`, `readsRevenueFor` or
     `isFinancialGenomeEvolution`, or is on an allowlist with a reason (internal, no reader). Main has 16 call
     sites of the first in 11 files. `genome-gate.guard.ts:17` and `genome-evolution.service.ts:155` are the two
     known leaks.
   - Limit: it proves a projection is called in the file, not that its result is returned. The integration tests
     prove the response.
3. **Process.** A `both`-lane packet whose halves merge apart gets one ledger row per half at the split. A packet
   built stacked on another gets its own plan entry before its first commit.

## 8. Owner question

None. The rulings cover the scope. FU-GENOME-EVOLUTION-SURFACES enters the plan after this record's review.

## 9. Not verified: a builder must run these first

- Nothing was executed: no test, no `tsc`, no lint. Every "throws", "shows 0%" and "satisfied" above is a trace.
- Run main's `genome-surfaces-revenue.integration.test.ts` and `genome-marketing-growth-classifier.spec.ts` to
  confirm SR-17 and MGC-01..03 pass on main.
- Apply the web patch, then run web `tsc --noEmit`. The truthful types may flag use sites this record did not list.
- Render each surface of the section 1.3 table with the withheld shape, to confirm which throw and which print `0%`.
- The 16 `calculateGenomeIntegrity` call sites were listed, not each classified. `flow-orchestrator.service.ts:1978`,
  `onboarding-state.service.ts:74` and `onboarding-concierge.service.ts:1397` were not traced to a response.
- Whether the Release 0 cases of `cortex-audit-tenant.json` still pass once `audit/decisions` is projected.
- Whether the governance summary's recomputed "Genome overall" for a non-revenue reader
  (`key-genome-governance.service.ts:131,220-233`) should be `null` like the other composites. It is computed from
  served sections only, but it differs from the P106 contract. Section 6.2 makes this a definition-of-done item.
- GES-04 and GES-09 are "partial" from reading the handlers. The exact failing assertions need the RED run.
