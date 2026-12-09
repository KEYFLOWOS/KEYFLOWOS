# KEYFLOWOS Atlas pipeline R&D — proposed research packet

Status: PROPOSED / not owner-approved / no production authority
Date: 2026-12-09
Evidence baseline: KEYFLOWOS/KEYFLOWOS atlas-coordination@41b144de60f426ddcfa94fb2687c428d47ee1095
Provisional identifier only: ATLAS-RD-PROOF-PIPELINE (allocate canonical ID through existing ledger).

## Context and boundaries

Source: owner-provided `KEYFLOW Workforce Atlas how the dossier pipeline works.docx`, December 9. Live GitHub ledger at the pinned commit: V1 breadth 699/2211; V2 807/2666; V1 depth 0/2211; no replay errors reported. These are distinct measures. Preserve D1-D21 as applicable, exact receipts, non-author review, scope, owner decisions, full chapter review and no production mutation. The canonical branch is an orphan branch and must not merge to main. Existing protocol requires Claude to open tooling changes; this is a proposal to that lane, not an owner directive or admission.

## Evidence and findings (static inspection, not exploit results)

- `tools/check_audit.py`: check() aggregates tags over controls, permits missing payload bytes/hash when no minor finding requires them, accepts outcome strings without re-executing fixtures; identity inequality is textual. KL lookup is union across all records. A malformed evidence-only audit may pass this checker; admission exploitability remains untested. `tools/ship.py` calls the checker when available and has additional checks. Verify full path before classifying impact.
- `authoring/ATTACKER_BRIEF.md`: calls for per-record coverage, three novel attacks, actual execution; checker does not enforce all requirements directly.
- `tools/batch_lock.py`: check() returns true when no active lock; check-at-message-timestamp and current lock snapshots are not historical fencing. ship.py also has git transactions; test stale-writer acceptance through actual send path.
- `PROTOCOL.md` hourly ChatGPT schedule conflicts with `runbooks/RUNBOOK-ChatGPT.md` four-hourly header. Verify actual configured scheduler before edits.
- branch API reports protected=false; effective permissions/rulesets/merge controls not fully verified.

## Proposed work packages (ordered dependencies)

1. Audit proof integrity: strict versioned schema; mandatory exact payload, source and engine digests; stable authenticated actor/session IDs; bind every fixture to occupation, property ID and revision; independent expected-result oracle; actual observed verdict derived from replay, not labels; verify expected reject step/reason, state/effects, accepted-safe liveness. Keep legacy compatibility as non-admission evidence only until explicitly migrated.
2. Per-record proof obligations: derive applicable AC01-11 properties from operations and domain semantics; require reasoned, reviewed N/A evidence. Require coverage by occupation and invariant and control quality. Preserve owner-authorized attack-round caps. Disallow cross-record KL substitution; minor findings retain owner-approved severity rules.
3. Proof-based audit and admission: sign attestations using authenticated worker identity, verify signer authorization and non-author relation, bind model/checklist/reviewer/tool version and exact artifact hash. Keep immutable attestations and receipts separate. Require exact current revision and no unresolved HOLD; use one idempotent admission identity and atomic compare-and-set. Test conflicting reviewers and re-route races.
4. Durable coordination: use existing switchboard and event/cursor mechanisms, not a replacement control plane. Validate leases at side-effect commit, add monotonic fencing tokens, preserve event history, commit cursor after durable result, use idempotent outbox keys and repair partial publication. Evaluate actual schedule configuration, align canonical schedule and runbooks. Restrict branch writes and required checks with owner approval. Preserve one writer per batch and current package cadence until explicitly changed.
5. Certified primitive library: inspect existing KWM verbs, safety patterns and canonical kernel taxonomy before allocating IDs. Extract repeatable patterns with typed contracts, parameters, applicability constraints, invariants, error/recovery behavior and dependency versions. Dossiers instantiate reviewed patterns and document occupation-specific deltas. Independent review of full rendered dossier remains mandatory; reuse proof only for unchanged conditions and exact dependency digests.
6. Systematic verification: use stateful property tests and bounded state exploration for critical paths, generate invalid actor/data/order combinations and positive liveness paths. Keep counterexamples as regressions; mutation tests remove guards, weaken comparisons, swap identities and simulate stale clocks. Explicitly report unexplored bounds and unproved properties. Model-check coordination state machine and selected high-risk workflows before expanding.
7. Occupational truth and jurisdiction: retain existing O*NET/ISCO/ESCO crosswalk and paired-name denominator; review source completeness separately from executable depth. Evidence grades for authoritative sources, field observation, inferred model, unresolved questions. Add validated local variants (Trinidad & Tobago and Caribbean first), without counting aliases as new roles or treating example thresholds as law. Independent expert review for high-risk clinical/legal/financial scenarios; no production approval implied.
8. Product translation: map each operation to existing kernel/capability, UI/voice surface, authority, evidence, event, tool contract, recovery and exact code/test references. Classify as proven, partial, missing, unsafe or unknown. Aggregate requirements by semantic owner instead of creating one module per occupation. Use distinct coverage and readiness metrics. No production code until separately authorized.

## Minimum negative controls (proposed; must run against baseline before fix)

| ID | Case | Expected gate result |
|---|---|---|
| N01 | Audit tags all 11 items on one empty fixture | Reject: missing or inadequate proof |
| N02 | Missing audit payload or SHA-256 | Reject: missing exact artifact |
| N03 | Declared held but actual engine accepts unsafe action | Reject: replay mismatch |
| N04 | Two occupations, only first has AC coverage | Reject: second uncovered |
| N05 | Minor finding on A references limitation only on B | Reject: wrong limitation scope |
| N06 | Same authenticated identity with two display names | Reject: non-independent audit |
| N07 | Approved revision changed by one byte | Reject: stale proof |
| N08 | Expired lock owner publishes after reacquisition | Reject: stale fencing token |
| N09 | Two eligible reviewers race to admit same record/revision | Exactly one admission, no duplicate effects |
| N10 | Crash after upload but before cursor/outbox commit | Resume without duplicate admission; orphan artifact detectable |
| N11 | Mutate a critical guard out of a certified pattern | Negative control must fail and dependent certification becomes stale |
| N12 | N/A emergency claim on an emergency-capable workflow | Reject unsupported N/A |
| N13 | Expected rejection occurs for wrong reason or at wrong step | Reject test as insufficient |
| N14 | Emergency event is rejected because optional data is absent | Reject dossier; liveness violation |
| N15 | Test fixture supplied by author is the only positive oracle | Require independent obligation evidence |

## Controlled pilot experiment

Freeze an exact baseline, source and fixture digest. Select 8-12 previously drafted, diverse occupations (Med Domain/HVAC plus admin). Use separate test-only branches/fixtures; do not submit experimental variants for admission. Compare existing process with proof-first pattern-based process on matched jobs. Measure certified occupations per reviewer-hour, author/reviewer token usage, first-pass acceptance, attack rounds, mutation kill rate for predefined critical mutations, escaped high-severity findings on locked holdout, source-to-task coverage and time-to-close. Proposed promotion criteria: no missed seeded critical/major defect; all mandatory negative controls pass; no weakened gate or false admission; at least 2x certified throughput or a measured material decrease in reviewer effort with no quality regression. Targets are hypotheses, not claims or owner rulings. Report uncertainty due to small sample size and reviewer differences. If experiment fails, retain existing process and repair the proposed design. No changes to denominator or certification rules without owner approval.

## Research sources

- Anthropic, Building effective agents: https://www.anthropic.com/research/building-effective-agents — routing, parallel sectioning, evaluator-optimizer, complexity cost.
- Hypothesis stateful testing: https://hypothesis.readthedocs.io/en/latest/stateful.html — generated action sequences and invariants.
- AWS formal methods experience: https://www.amazon.science/publications/how-amazon-web-services-uses-formal-methods — formal specification and model checking of critical distributed designs.
- Temporal durable execution (reference design, not adoption): https://docs.temporal.io/durable-execution and https://docs.temporal.io/activities — event history, restart and idempotent effects.
- SLSA provenance requirements: https://slsa.dev/spec/v1.2-rc1/build-requirements — authenticated provenance and trust boundaries.
- ILO ISCO: https://ilostat.ilo.org/methods/concepts-and-definitions/classification-occupation/; ESCO: https://esco.ec.europa.eu/en/classification/occupation_main — occupational mapping and regional scope.

## Handoff

Claude: compare against current decisions, taxonomy, switchboard, existing tests, and latest head. Open an isolated research change through existing policy; record exact pre-fix red and post-fix green outputs. ChatGPT and Antigravity: independently attack the proposed checker and coordination invariants, review proof results, and report HOLD/PASS only against exact revisions. Owner: approve or reject policy changes and resource allocation. No schedule, Drive, branch, production or admission mutation was performed in this chat. Direct raw GitHub download from execution container failed DNS, so no test suite was executed. Source inspection used GitHub connector. This document is a handoff proposal, not a completed implementation or certification.
