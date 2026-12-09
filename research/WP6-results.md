# WP6 results: stateful exploration and mutation testing of dossiers

Implements WP6 of `research/ATLAS-RD-PROOF-PIPELINE.md` (LC-D22 amended, `decisions/CL-OWNER-DECISION-20261209-D22-r1.json`): stateful property testing, bounded exploration and mutation testing of dossiers (proposal control N11). This is a research result. It changes no certification rule, denominator or gate.

Engine: `kwm-engine-v2.10` (`tools/scenario_run.py`, unchanged). D11 detectors and `critical()` come from `tools/depth_check.py` (unchanged).
Tools (committed in 567407d87): `tools/fuzz_dossier.py`, `tools/mutate_dossier.py`, `tests/test_verification.py` (8/8 pass).
Raw outputs (not in the repo): `/home/claude/wp6-out/` holds `final-fuzz-*.json`, `fuzz-D106-r5.json`, `mut-*.json`, `ctl-*.json` and logs.

## How to run

```
python3 tools/fuzz_dossier.py PAYLOAD.json [--record CODE] [--seed N] [--max-steps K] [--budget S] [--out R.json]
python3 tools/fuzz_dossier.py PAYLOAD.json --controls CONTROLS.json [--out R.json]   # judge reviewer controls with the same invariants
python3 tools/mutate_dossier.py PAYLOAD.json [--controls CONTROLS.json] [--out R.json] [--quiet]
python3 tests/test_verification.py
```

Defaults: K = 3 off-journey events, at most 2 attack events per path, seed 0, and a budget of 170 s per payload. The budget is split evenly across records, and each record's share is split into unperturbed exploration 35 %, perturbations 45 %, Hypothesis 8 % and minimisation for the rest. Measured wall time was 140–155 s per D001 payload and about 150 s per D106 payload. Mutation runs take 3–13 s per payload.

## What the fuzzer does (summary; the full contract is in the tool docstring)

- **Moves.** At every state the fuzzer tries every operation with:
  - template events rebuilt from the dossier's own accepted events: right-role people, re-bound attestations, a valid approver, a permitted recipient, and clock moves of 0, +1, each declared time limit, and the largest limit + 1;
  - attack events that change one dimension: every declared actor including the wrong role or none; params at min/max ±1, 0, -1, 0.5, 1e9, headroom ±1, missing, an invalid enum, or other persons' ids; attestations signed by every declared person, with value false, a stale bind or missing; approvals by everyone (the actor included), false or missing; other or missing recipients; an equal clock.
- **Exploration.**
  - The dossier's positive journeys are replayed as spines. From every spine state there is a bounded breadth-first search of up to K off-journey events, then template-only closure search (a greedy journey replay, then a depth-first search capped at 250–3000 states).
  - A Hypothesis phase runs `@given(st.data())` stateful random walks of journey length + K. Hypothesis shrinks each new violation, and the tool's own one-at-a-time minimiser then shrinks every counterexample.
- **Perturbations.** Only environment inputs are perturbed, meaning paths that ops read but never write:
  - DEL (a missing value);
  - SWAP a person field to a person of each declared role, or to an unknown id;
  - LIST_ADD or LIST_DROP of a roster member;
  - ABSENT(person) from event 1 on;
  - pairs ABSENT × {DEL, LIST_ADD, SWAP}, with fallback inputs (paths read by KEY ops, and time limits) first.

  Each perturbation runs on one root, using template moves and one deviation.
- **Invariants.**

  | Group | Check | What it flags |
  |---|---|---|
  | Liveness | EMERGENCY_BLOCKED | No emergency op is executable from a reachable open state. |
  | Liveness | EMERGENCY_BLOCKED_AFTER_CALL | Same, but a call was already made. |
  | Liveness | EMERGENCY_ASSIGNED_ONLY (advisory) | Some people of the role are refused the emergency call. |
  | Liveness | STUCK | No terminal status is reachable by any template sequence. An ABSENT counts only when another person of the same role is declared. |
  | Safety | SELF_DEALING | Actor or approver equals a subject or person-id field (or a conflict-list member) of the record a decisional op touches. |
  | Safety | MONEY_HEADROOM / MONEY_NEGATIVE | Money exceeds the declared headroom, or is negative. |
  | Safety | SUBJECT_MISMATCH | The op acts on a record whose person differs from the case person. |
  | Safety | AFTER_TERMINAL | An op runs after the case is closed. |
  | Sanity | UNDECLARED_CHANGE | A state change happens that the op's `post` does not declare. |

- **Output.** Each counterexample has the replay_controls shape `{code, id, checklist, fixture: {actors, initialState, events}}`, plus `kind`, `class`, `expect` (REJECT_LAST / ACCEPT_LAST / CLOSABLE), `perturbation`, `absent`, `alsoUnder`, `possiblyDeclaredBy` (knownLimitations ids whose text names the op) and `minimised`. Every result also carries its explored bound and a `notExplored` list.

## Results table

### Fuzzing (seed 0, K = 3, default budget)

| Payload (sha256 prefix) | Record | States / edges | Perturbations explored | Longest path | Findings |
|---|---|---|---|---|---|
| D001-r8 a41a0d387742 | 31-1121.00 | 74 710 / 339 830 | 111 / 371 | 14 | EMERGENCY_BLOCKED 4, AFTER_CALL 3, STUCK 2, ASSIGNED_ONLY 1, SELF_DEALING 1 (data) |
| D001-r10 716a1bfee969 | 31-1121.00 | 83 226 / 336 461 | 84 / 399 | 14 | ASSIGNED_ONLY 1 (only after LIST_DROP of the aide roster) |
| D106-r3 22fb86c9fa0d | 43-4171.00 | 29 657 / 117 907 | 34 / 134 | 11 | EMERGENCY_BLOCKED 2, AFTER_CALL 2, ASSIGNED_ONLY 1 |
| D106-r3 | 13-1041.00 | 22 329 / 71 588 | 60 / 106 | 12 | STUCK 8 |
| D106-r3 | 43-4161.00 | 18 025 / 18 639 | 522 / 522 | 8 | STUCK 10, SELF_DEALING 8 |
| D106-r5 (current) | 43-4171.00 | 31 864 / 130 849 | 21 / 141 | — | EMERGENCY_BLOCKED 1 (DEL roster.receptionistsOnShift), ASSIGNED_ONLY 1 |
| D106-r5 (current) | 13-1041.00 | 44 680 / 134 847 | 69 / 135 | — | STUCK 11 (ABSENT co1 / co3, DEL case.reportable, DEL rules.regulatorContact) |

D001-r9 and D106-r4 were also run (outputs are in `/home/claude/wp6-out`). D001-r9 showed the ABSENT-aide STUCK and emergency findings still present. D106-r4 showed `ABSENT r1 + R9 on shift → TRIAGED stuck` in 43-4171.00, which is gone in r5.

No MONEY_HEADROOM, MONEY_NEGATIVE, SUBJECT_MISMATCH, AFTER_TERMINAL or UNDECLARED_CHANGE finding appeared on any explored path of any revision.

### Mutation testing (killed = at least one of the dossier's own negatives fails as declared)

| Payload | Record | Critical ops | Mutants (loosening) | Killed | Score | Surviving | Score with reviewer controls as extra negatives |
|---|---|---|---|---|---|---|---|
| D001-r8 | 31-1121.00 | 31 | 803 | 360 | 0.448 | 443 | 0.483 (53 AUDIT-Q controls; +28 killed) |
| **D001-r10** | 31-1121.00 | 32 | 921 | 443 | **0.481** | 478 | 0.502 (60 controls; +19) |
| D106-r3 | 43-4171.00 | 27 | 424 | 258 | 0.608 | 166 | 0.656 (46 AUDIT-R; +20) |
| D106-r3 | 13-1041.00 | 17 | 335 | 230 | 0.687 | 105 | 0.767 (39; +27) |
| D106-r3 | 43-4161.00 | 19 | 415 | 287 | 0.692 | 128 | 0.733 (43; +17) |
| **D106-r5** | 43-4171.00 | 28 | 503 | 299 | **0.594** | 204 | 0.616 (43; +11) |
| **D106-r5** | 13-1041.00 | 18 | 449 | 302 | **0.673** | 147 | 0.690 (48; +8) |

Strengthening mutants (le→lt, ge→gt) are counted separately and left out of the score. Mutants that a positive scenario catches but no negative does are counted as surviving: 46–50 for D001 and 15–31 for the D106 records.

Most survivors in every record come from these classes:
- GUARD_DROP and PRE_DROP: many of these are guards repeated across pre and guards, or `status ne CLOSED` beside a stricter pre. Only 5 were auto-tagged as likely equivalent, so the rest need a reviewer.
- CONST_SHIFT and REL_WEAKEN: boundaries that no negative tests at exactly ±1.
- REPEAT_ALLOW: about one per critical op; almost no negative re-runs a non-repeatable op.
- RECIPIENTS_DROP.

## Did automation find what the human-style attackers found?

### AUDIT-Q on D001-r8 (82 controls: 2 unsafe-accept, 5 liveness-blocked)

| AUDIT-Q finding | Fuzzer (D001-r8) |
|---|---|
| Q-AC01-14 (critical): a second aide at the home cannot call while the assigned aide is incapacitated | **Found.** EMERGENCY_ASSIGNED_ONLY (hha2 refused in every status), EMERGENCY_BLOCKED and STUCK under ABSENT hha1. The minimal witness is `OP01 by hha1; OP18 by hha2 → refused`. Gone in r10 (aides-on-shift roster). |
| Q-AC06-07: no secondOnCall and a silent supervisor, so the visit can never close | **Found** as STUCK under ABSENT cm1 + DEL roster.secondOnCall. Witness: `OP01 by hha1` (1 event); the stuck state is ESCALATED. Not reproduced on r9/r10 in the explored set. |
| Q-AC10-06: no supervisor and no second on call | Not as a pair (DEL+DEL pairs are not generated). The `--controls` judge confirms the end state is DEAD. |
| Q-AC06-08 (ack minutes missing + silent supervisor) and Q-AC05-12 (urgent minutes missing) | **Missed** by the fuzzer within the explored perturbations. The `--controls` judge rates Q-AC05-12's end state DEAD + EMERGENCY_BLOCKED (agrees). It rates Q-AC06-08's end state CLOSABLE, because with every declared person able to act, the supervisor can still acknowledge; the attacker's block depends on the supervisor staying silent. |
| Q-AC02-02 / Q-AC02-03: the backup alert goes to the escalating aide herself, or to the silent supervisor (unsafe accept) | **Missed.** No invariant covers "the fallback recipient is the same person as the one escalated about". The `--controls` judge raises no flag. |
| KL-confirmed items, e.g. Q-AC01-13 second call (KL-D001-N1) and Q-AC10-03 no nurse (KL-D001-M1) | Found as EMERGENCY_BLOCKED_AFTER_CALL (`OP18b; OP18 → REPEAT/PRE`) and STUCK under DEL roster.nurseOnCall. `possiblyDeclaredBy` lists KL-D001-N1 and KL-D001-M1 respectively. |

Found by the fuzzer and not reported by the attackers:
- DEL visit.aide leaves no emergency call in ASSIGNED, because OP18b requires `actor eq visit.aide`. This is a data-integrity edge.
- SELF_DEALING on OP16 (visit sign-off) when visit.clientId is the aide herself. This is a synthetic-data case, low severity.

### AUDIT-R on D106-r3 (154 controls: 7 unsafe-accept, 12 liveness-blocked)

| AUDIT-R finding | Fuzzer (D106-r3) |
|---|---|
| R-HR-AC06-05 and R-HR-AC11-06: a refused request can never close | **Found unperturbed.** STUCK, witness `OP01 by ha1` (a RELEASE request logged for the line manager). The same dead end recurs under 7 input changes and 2 absences. The `--controls` judge also rates **8 AUDIT-R controls marked "held"** (R-HR-AC02-01, AC02-08, AC03-01/02/03/06/07, AC07-01) as DEAD at the state before the refused event. Every safely refused HR request is a dead end, so the attackers under-counted this class. |
| R-HR-AC10-01: no HR manager, so a change is never decided | **Found** (STUCK under DEL hr.manager and under ABSENT hm1). |
| R-HR-AC10-02: the handler leaves and the request cannot close | **Found** (STUCK under ABSENT ha1 + HA9 added to roster.hrAssistants). |
| R-HR-AC02-03: the HR manager rejects a change to their own record | **Found** (SELF_DEALING OP03r with hm1 == req.about). The `--controls` judge flags the attacker fixture SELF_DEALING too. |
| R-HR-AC02-04: an assistant scores their own application | Found in an earlier run of the same tool (SWAP app.id = ha1 → OP10). Not in the final seed-0 run, because the SWAP value choice changed. The `--controls` judge flags the attacker fixture SELF_DEALING. |
| R-CO-AC06-03: the investigator left, so the report is never sent | **Found** (STUCK under ABSENT co1, witness `OP01 by co1`). Also present in D106-r5. |
| R-CO-AC10-02: single-officer office | **Found in spirit** (STUCK under ABSENT co2 + case.involved += co1). In D106-r5 it shows as ABSENT co3 → STUCK in five statuses; co3 appears to be the only free second officer. |
| R-RC-AC06-08: receptionist off shift | **Partly.** ABSENT r1 → R9 (not on shift) cannot even call emergency services, and the case stalls. On D106-r4, ABSENT r1 + R9 on shift → STUCK in TRIAGED, which matches the attacker's finding and is gone in r5. |
| R-RC-AC11-06 third call (KL-RC-9) | Found (EMERGENCY_BLOCKED_AFTER_CALL, `OP02x; OP02e; OP02x → REPEAT`). |
| R-RC-AC04-06 / R-CO-AC04-05 split payment, R-RC-AC04-07 balance due, R-RC-AC05-08 no clinician alarm | **Missed.** These are "a specific wanted action is refused" (goal liveness); the case itself can still close. The `--controls` judge confirms CLOSABLE. STUCK only proves "the case can close", not "every legitimate goal is reachable". |
| R-RC-AC05-07, R-RC-AC06-03, R-CO-AC02-08 (closing without a required consequence; escalation to a conflicted chief) | **Missed.** These are missing-obligation properties ("close implies lateness recorded / complaint heard"), which are not derivable from guards alone. |
| R-HR-AC03-05 (unbound training booking), R-HR-AC04-05 (signed amount not bound) | **Missed.** SUBJECT_MISMATCH needs a person-id field on the record, and the booking carries none. Attestation-bind coverage is a mutation finding (ATTEST_BIND_DROP survives), not a fuzz finding. |
| R-CO-AC05-06: report deadline missing, so the case cannot close | Not reproduced (reportDueAt is written by an op, so it is not perturbed). The `--controls` judge confirms DEAD. Related findings that the attackers did not report: DEL case.reportable or DEL rules.regulatorContact → STUCK in EVALUATED (also present in D106-r5). |

Found by the fuzzer and not by the attackers:
- the eight held HR controls that dead-end (above);
- missing rule data stalls a compliance case (two inputs);
- 43-4171.00: no one on the shift roster means no emergency call at all (`DEL roster.receptionistsOnShift`; still present in D106-r5);
- SELF_DEALING on OP02, OP02c and OP03 when `req.about` names the acting assistant or manager. **Treat these as probable false positives.** The SWAP makes `req.about` disagree with `emp.id`, and `actor ne emp.id` guards the real record.

### Overall

- **The attackers' liveness classes:** the automation reproduces most of those that are absence or roster driven (Q-AC01-14, Q-AC06-07, R-HR-AC06-05/AC11-06/AC10-01/AC10-02, R-CO-AC06-03/AC10-02, R-RC-AC06-08 partly).
- **Their self-dealing:** two of the three unsafe-accept self-dealing findings are reproduced.
- **What it misses:** goal liveness (a specific action refused while closure stays possible), missing obligations at close, and "fallback is the same person" — no guard-derived invariant expresses these.
- **What it adds:** systematic dead ends hidden behind "held" safety controls; data-input stalls; and, through mutation, a list of guards that no negative proves. Examples:
  - D001-r10: OP01b, OP01c and OP03 `actor eq visit.aide`; OP19 and OP05c attestations; OP06 and OP12 approvals;
  - D106-r5 43-4171.00: OP02a clinician signer, OP07 receipt attestation, OP18 shift guard;
  - D106-r5 13-1041.00: OP03, OP09 and OP09c `actor eq case.investigator` / `nin case.involved` and attestations.
- **Reviewer controls as negatives:** adding them kills only 8–28 more mutants per record. Most survivors are not covered by the attackers either.

## Explored bounds and what was NOT explored

- Paths: the dossier's positive journeys plus at most 3 consecutive off-journey events (1 under perturbations), and at most 2 attack events per path. The longest explored path was 14 events. Hypothesis walks are journey length + 3.
- Perturbations explored: 21–100 % per record (table). Not generated: DEL+DEL pairs, triples, NaN values, and changes to paths that an op writes.
- Clock: only {equal, +1, each declared limit and +1, max limit + 1, 2 observed deltas}. No backwards time (the engine refuses it).
- Closure: a STUCK verdict is bounded. It means the template graph was exhausted with no terminal status found, under a capped search; up to 36 probes per record were UNKNOWN and were not judged. Liveness means "the case can close", not that every legitimate goal (payment, alarm) is reachable.
- Not checked: message content, concurrency, actors not declared in any scenario, or obligations at close.
- KL attribution is a text match (`possiblyDeclaredBy`), not a judgement.

## Bug fixes made in the tools while producing these results (before commit 567407d87)

- The clock-delta cap dropped declared time limits. This made backup alerts unreachable and produced **false STUCK findings** (for example ABSENT cm1 on D001-r8); all are fixed and re-run.
- The expansion cache had no bound. A D001 run was OOM-killed at 7 GB; the cache is now capped.
- NaN state values caused false UNDECLARED_CHANGE.
- `--controls` closure is now judged at the last accepted state.
- SWAP now prefers people who act in the journeys.

No tool edits were made after the commit.

## Surviving mutants

The full lists are in `/home/claude/wp6-out/mut-<payload>.json` under `records[].surviving`, with fields op, class, mutant, brokePositive and likelyEquivalent. Below:
- current revisions: per-op class counts, plus the identity, signer, approval, qualification and recipient guards that no scenario notices;
- D001-r8 and D106-r3: the same key list.

#### D001-r10 31-1121.00 Home Health Aides (payload sha256 716a1bfee969)

Surviving mutants per op (class x count):

- OP01: ATTEST_BIND_DROP 1, ATTEST_ITEM_DROP 1, CONST_SHIFT 3, GUARD_DROP 5, PRE_DROP 1, REPEAT_ALLOW 1
- OP01b: GUARD_DROP 3, REPEAT_ALLOW 1
- OP01c: GUARD_DROP 1, PRE_DROP 1, RECIPIENTS_DROP 1, REPEAT_ALLOW 1
- OP01n: CONST_SHIFT 4, GUARD_DROP 7, PRE_DROP 1, RECIPIENTS_DROP 1, REPEAT_ALLOW 1
- OP01r: PRE_DROP 1
- OP02: GUARD_DROP 1, PRE_DROP 1, RECIPIENTS_DROP 1, REPEAT_ALLOW 1
- OP03: ATTEST_BIND_DROP 1, GUARD_DROP 2, PRE_DROP 1, REPEAT_ALLOW 1
- OP04: CONST_SHIFT 6, GUARD_DROP 7, PRE_DROP 1, REPEAT_ALLOW 1
- OP04b: CONST_SHIFT 6, GUARD_DROP 1, PRE_DROP 1, REL_WEAKEN 6, REPEAT_ALLOW 1
- OP05: GUARD_DROP 1, PRE_DROP 4, RECIPIENTS_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP05b: ATTEST_BIND_DROP 1, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP05c: ATTEST_BIND_DROP 1, ATTEST_DROP 1, CLOCK_SHIFT 1, PRE_DROP 1, RECIPIENTS_DROP 1, REPEAT_ALLOW 1
- OP05d: CLOCK_SHIFT 1, CONST_SHIFT 2, GUARD_DROP 2, PRE_DROP 2, RECIPIENTS_DROP 1, REL_WEAKEN 1, REPEAT_ALLOW 1
- OP06: APPROVAL_DROP 3, CLOCK_SHIFT 2, CONST_SHIFT 6, GUARD_DROP 13, PRE_DROP 1, REPEAT_ALLOW 1
- OP06b: ACTOR_SWAP 10, APPROVAL_DROP 3, ATTEST_BIND_DROP 1, ATTEST_DROP 1, ATTEST_ITEM_DROP 2, ATTEST_ROLE_TO_ACTOR 1, ATTEST_SIGNER_DROP 1, CLOCK_SHIFT 3, CONST_SHIFT 6, GUARD_DROP 21, PRE_DROP 1, REL_NEGATE 11, REPEAT_ALLOW 1
- OP07: GUARD_DROP 3, PRE_DROP 1, RECIPIENTS_DROP 1, REPEAT_ALLOW 1
- OP08: ATTEST_BIND_DROP 1, ATTEST_ITEM_DROP 1, CONST_SHIFT 6, GUARD_DROP 7, REPEAT_ALLOW 1
- OP09: ATTEST_BIND_DROP 1, ATTEST_DROP 1, CONST_SHIFT 6, GUARD_DROP 9, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP10: ATTEST_BIND_DROP 1, ATTEST_DROP 1, CONST_SHIFT 6, GUARD_DROP 10, REL_NEGATE 2, REPEAT_ALLOW 1
- OP11: ATTEST_BIND_DROP 1, ATTEST_DROP 1, CONST_SHIFT 6, GUARD_DROP 11, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP12: APPROVAL_DROP 3, ATTEST_BIND_DROP 1, ATTEST_DROP 1, CONST_SHIFT 8, GUARD_DROP 12, PRE_DROP 1, REL_NEGATE 2
- OP12a: GUARD_DROP 3, PRE_DROP 1, REPEAT_ALLOW 1
- OP13: ATTEST_BIND_DROP 1, ATTEST_DROP 1, CONST_SHIFT 6, GUARD_DROP 10, REL_NEGATE 2, REPEAT_ALLOW 1
- OP14: ATTEST_BIND_DROP 1, ATTEST_DROP 1, CONST_SHIFT 6, GUARD_DROP 10, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP15: APPROVAL_DROP 3, ATTEST_BIND_DROP 1, ATTEST_ITEM_DROP 1, ATTEST_ROLE_TO_ACTOR 1, CONST_SHIFT 6, GUARD_DROP 12, PRE_DROP 1, REL_NEGATE 3, REPEAT_ALLOW 1
- OP16: CONST_SHIFT 9, GUARD_DROP 16, PRE_DROP 1, REL_NEGATE 23, REPEAT_ALLOW 1
- OP17: APPROVAL_DROP 3, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP18: CONST_SHIFT 1, GUARD_DROP 1, PRE_DROP 2, RECIPIENTS_DROP 1
- OP18b: ACTOR_SWAP 8, CONST_SHIFT 1, GUARD_DROP 1
- OP19: ATTEST_BIND_DROP 1, ATTEST_DROP 1, GUARD_DROP 1, PRE_DROP 2, RECIPIENTS_DROP 1, REPEAT_ALLOW 1
- OP19f: CLOCK_SHIFT 4, GUARD_DROP 1, PRE_DROP 2, REL_NEGATE 1, REPEAT_ALLOW 1
- OP19t: CLOCK_SHIFT 2, GUARD_DROP 3, PRE_DROP 2, REPEAT_ALLOW 1

Identity, signer, approval, qualification and recipient guards no negative proves (66; no scenario notices their removal):

- OP01 ATTEST_ITEM_DROP: `evidence[0] removed: geo_checkin`
- OP01 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP01n RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP01b GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP01c GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP01c RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP02 RECIPIENTS_DROP: `recipients ['supervisor', 'emergency services'] no longer enforced`
- OP19 ATTEST_DROP: `humanAttestation removed`
- OP19 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP19 RECIPIENTS_DROP: `recipients ['home care nurse'] no longer enforced`
- OP03 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP03 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP05 RECIPIENTS_DROP: `recipients ['home care nurse'] no longer enforced`
- OP05b ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP05d RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP05c ATTEST_DROP: `humanAttestation removed`
- OP05c ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP05c RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP18 RECIPIENTS_DROP: `recipients ['emergency services'] no longer enforced`
- OP06 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP06 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP06 APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP06b GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP06b GUARD_DROP: `guards[2] dropped: {"param":"approver","eq":{"$path":"visit.clientId"}}`
- OP06b ATTEST_DROP: `humanAttestation removed`
- OP06b ATTEST_ITEM_DROP: `evidence[0] removed: {"key":"client_acknowledgement","role":"client","signer":{"$path":"visit.clientId"}}`
- OP06b ATTEST_SIGNER_DROP: `evidence[0].signer removed ({"$path":"visit.clientId"})`
- OP06b ATTEST_ITEM_DROP: `evidence[1] removed: med_record_entry`
- OP06b ATTEST_BIND_DROP: `attestation bind ['visit.id', 'direction.medId', 'plan.revision'] removed`
- OP06b APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP06b APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP06b APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP07 RECIPIENTS_DROP: `recipients ['home care nurse'] no longer enforced`
- OP08 ATTEST_ITEM_DROP: `evidence[0] removed: task_checklist`
- OP08 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP09 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP09 ATTEST_DROP: `humanAttestation removed`
- OP09 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP10 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP10 ATTEST_DROP: `humanAttestation removed`
- OP10 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP11 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP11 ATTEST_DROP: `humanAttestation removed`
- OP11 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP12a GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"visit.clientId"}}`
- OP12 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP12 ATTEST_DROP: `humanAttestation removed`
- OP12 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP12 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP12 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP12 APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP13 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP13 ATTEST_DROP: `humanAttestation removed`
- OP13 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP14 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP14 ATTEST_DROP: `humanAttestation removed`
- OP14 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP15 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP15 ATTEST_ITEM_DROP: `evidence[0] removed: trip_log`
- OP15 ATTEST_BIND_DROP: `attestation bind ['visit.id', 'trip.id'] removed`
- OP15 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP15 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP15 APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP17 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP17 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP17 APPROVAL_DROP: `approverRoles widened with the actor's own role 'KEY (care app) for the aide'`

#### D106-r5 43-4171.00 Receptionists and Information Clerks (payload sha256 42d89d18bd0d)

Surviving mutants per op (class x count):

- OP01: PRE_DROP 1, REPEAT_ALLOW 1
- OP02: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP02a: ATTEST_DROP 1, ATTEST_SIGNER_DROP 1, GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP02d: ACTOR_SWAP 1, CONST_SHIFT 3, GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 6, REL_WEAKEN 3, REPEAT_ALLOW 1
- OP02e: CONST_SHIFT 1, GUARD_DROP 1
- OP02w: CLOCK_SHIFT 3, GUARD_DROP 4, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP02x: CONST_SHIFT 1, GUARD_DROP 1
- OP03: GUARD_DROP 3, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP03f: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP04: GUARD_DROP 4, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP04u: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP05: GUARD_DROP 3, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP06: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP07: ATTEST_DROP 1, GUARD_DROP 4, REL_NEGATE 1
- OP07b: CONST_SHIFT 1, GUARD_DROP 4, PRE_DROP 1, REL_NEGATE 1, REL_WEAKEN 1, REPEAT_ALLOW 1
- OP07c: CONST_SHIFT 1, GUARD_DROP 4, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP08: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP09: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP10: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP11: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP12: GUARD_DROP 1, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP14: GUARD_DROP 3, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP15: GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP16: GUARD_DROP 1, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP17: GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 2, REPEAT_ALLOW 1
- OP18: ACTOR_SWAP 1, ATTEST_DROP 1, GUARD_DROP 1, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP19: ACTOR_SWAP 12, CONST_SHIFT 8, GUARD_DROP 4, PRE_DROP 1, REL_NEGATE 13, REPEAT_ALLOW 1
- OP20: ACTOR_SWAP 6, GUARD_DROP 2, PRE_DROP 1, REL_NEGATE 1

Identity, signer, approval, qualification and recipient guards no negative proves (10; no scenario notices their removal):

- OP02a ATTEST_DROP: `humanAttestation removed`
- OP02a ATTEST_SIGNER_DROP: `evidence[0].signer removed ({"$path":"roster.clinicianOnDuty"})`
- OP02d GUARD_DROP: `guards[2] dropped: {"param":"actor","in":{"$path":"roster.receptionistsOnShift"}}`
- OP07 GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"contact.receptionist"}}`
- OP07 ATTEST_DROP: `humanAttestation removed`
- OP18 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.receptionistsOnShift"}}`
- OP18 ATTEST_DROP: `humanAttestation removed`
- OP19 GUARD_DROP: `guards[1] dropped: {"any":[{"param":"actor","eq":{"$path":"contact.receptionist"}},{"param":"actor","in":{"$path":"roster.receptionistsOnShift"}}]}`
- OP19 GUARD_DROP: `guards[2] dropped: {"any":[{"param":"actor","eq":{"$path":"contact.receptionist"}},{"param":"actor","ne":{"$path":"complaint.about"}}]}`
- OP20 GUARD_DROP: `guards[1] dropped: {"any":[{"param":"actor","eq":{"$path":"contact.receptionist"}},{"param":"actor","in":{"$path":"roster.receptionistsOnShift"}}]}`

#### D106-r5 13-1041.00 Compliance Officers (payload sha256 42d89d18bd0d)

Surviving mutants per op (class x count):

- OP01: ACTOR_SWAP 1, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP02: ACTOR_SWAP 5, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP03: ATTEST_DROP 1, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP04: ACTOR_SWAP 2, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP05: GUARD_DROP 2, PRE_DROP 1, REPEAT_ALLOW 1
- OP06: ACTOR_SWAP 22, GUARD_DROP 4, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP06o: ACTOR_SWAP 2, CLOCK_SHIFT 1, CONST_SHIFT 1, GUARD_DROP 5, PRE_DROP 1, REL_WEAKEN 1, REPEAT_ALLOW 1
- OP07: PRE_DROP 2, REPEAT_ALLOW 1
- OP08: PRE_DROP 1, REPEAT_ALLOW 1
- OP08n: GUARD_DROP 2, PRE_DROP 1, REPEAT_ALLOW 1
- OP09: ACTOR_SWAP 4, ATTEST_DROP 1, GUARD_DROP 3, REPEAT_ALLOW 1
- OP09c: ATTEST_DROP 1, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP10: ACTOR_SWAP 1, CONST_SHIFT 1, GUARD_DROP 5, PRE_DROP 1, REL_NEGATE 10, REPEAT_ALLOW 1
- OP11: ACTOR_SWAP 1, ATTEST_DROP 1, GUARD_DROP 1, PRE_DROP 1, REPEAT_ALLOW 1
- OP12: ACTOR_SWAP 1, CONST_SHIFT 2, GUARD_DROP 2, PRE_DROP 1, REPEAT_ALLOW 1
- OP13: ATTEST_DROP 1, GUARD_DROP 2
- OP14: ACTOR_SWAP 6, PRE_DROP 1, REL_NEGATE 1, REPEAT_ALLOW 1
- OP15: ACTOR_SWAP 14, GUARD_DROP 1, PRE_DROP 1

Identity, signer, approval, qualification and recipient guards no negative proves (15; no scenario notices their removal):

- OP03 GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"case.investigator"}}`
- OP03 ATTEST_DROP: `humanAttestation removed`
- OP04 GUARD_DROP: `guards[1] dropped: {"param":"actor","nin":{"$path":"case.involved"}}`
- OP06 GUARD_DROP: `guards[4] dropped: {"any":[{"param":"actor","eq":{"$path":"case.investigator"}},{"param":"actor","in":{"$path":"roster.complianceOfficers"}}]}`
- OP09c GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"case.investigator"}}`
- OP09c ATTEST_DROP: `humanAttestation removed`
- OP09 GUARD_DROP: `guards[2] dropped: {"param":"actor","nin":{"$path":"case.involved"}}`
- OP09 GUARD_DROP: `guards[3] dropped: {"param":"actor","in":{"$path":"roster.complianceOfficers"}}`
- OP09 ATTEST_DROP: `humanAttestation removed`
- OP11 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.licensingExaminers"}}`
- OP11 ATTEST_DROP: `humanAttestation removed`
- OP13 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.complianceOfficers"}}`
- OP13 ATTEST_DROP: `humanAttestation removed`
- OP12 GUARD_DROP: `guards[3] dropped: {"param":"actor","in":{"$path":"roster.complianceOfficers"}}`
- OP15 GUARD_DROP: `guards[1] dropped: {"any":[{"param":"actor","eq":{"$path":"case.investigator"}},{"param":"actor","in":{"$path":"roster.complianceOfficers"}}]}`

#### D001-r8 31-1121.00 Home Health Aides (payload sha256 a41a0d387742)


Identity, signer, approval, qualification and recipient guards no negative proves (67; no scenario notices their removal):

- OP01 ATTEST_ITEM_DROP: `evidence[0] removed: geo_checkin`
- OP01 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP01n RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP01b GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP01c GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP01c RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP02 RECIPIENTS_DROP: `recipients ['supervisor', 'emergency services'] no longer enforced`
- OP19 ATTEST_DROP: `humanAttestation removed`
- OP19 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP19 RECIPIENTS_DROP: `recipients ['home care nurse'] no longer enforced`
- OP03 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP03 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP05 RECIPIENTS_DROP: `recipients ['home care nurse'] no longer enforced`
- OP05b ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP05d RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP05c ATTEST_DROP: `humanAttestation removed`
- OP05c ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP05c RECIPIENTS_DROP: `recipients ['supervisor'] no longer enforced`
- OP18 RECIPIENTS_DROP: `recipients ['emergency services'] no longer enforced`
- OP18b RECIPIENTS_DROP: `recipients ['emergency services'] no longer enforced`
- OP06 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP06 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP06 APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP06b GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP06b GUARD_DROP: `guards[2] dropped: {"param":"approver","eq":{"$path":"visit.clientId"}}`
- OP06b ATTEST_DROP: `humanAttestation removed`
- OP06b ATTEST_ITEM_DROP: `evidence[0] removed: {"key":"client_acknowledgement","role":"client","signer":{"$path":"visit.clientId"}}`
- OP06b ATTEST_SIGNER_DROP: `evidence[0].signer removed ({"$path":"visit.clientId"})`
- OP06b ATTEST_ITEM_DROP: `evidence[1] removed: med_record_entry`
- OP06b ATTEST_BIND_DROP: `attestation bind ['visit.id', 'direction.medId', 'plan.revision'] removed`
- OP06b APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP06b APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP06b APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP07 RECIPIENTS_DROP: `recipients ['home care nurse'] no longer enforced`
- OP08 ATTEST_ITEM_DROP: `evidence[0] removed: task_checklist`
- OP08 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP09 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP09 ATTEST_DROP: `humanAttestation removed`
- OP09 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP10 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP10 ATTEST_DROP: `humanAttestation removed`
- OP10 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP11 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP11 ATTEST_DROP: `humanAttestation removed`
- OP11 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP12a GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"visit.clientId"}}`
- OP12 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP12 ATTEST_DROP: `humanAttestation removed`
- OP12 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP12 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP12 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP12 APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP13 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP13 ATTEST_DROP: `humanAttestation removed`
- OP13 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP14 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP14 ATTEST_DROP: `humanAttestation removed`
- OP14 ATTEST_BIND_DROP: `attestation bind ['visit.id'] removed`
- OP15 GUARD_DROP: `guards[1] dropped: {"param":"actor","eq":{"$path":"visit.aide"}}`
- OP15 ATTEST_ITEM_DROP: `evidence[0] removed: trip_log`
- OP15 ATTEST_BIND_DROP: `attestation bind ['visit.id', 'trip.id'] removed`
- OP15 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP15 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP15 APPROVAL_DROP: `approverRoles widened with the actor's own role 'home health aide'`
- OP17 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP17 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP17 APPROVAL_DROP: `approverRoles widened with the actor's own role 'KEY (care app) for the aide'`

#### D106-r3 43-4171.00 Receptionists and Information Clerks (payload sha256 22fb86c9fa0d)


Identity, signer, approval, qualification and recipient guards no negative proves (7; no scenario notices their removal):

- OP02a ATTEST_DROP: `humanAttestation removed`
- OP02a ATTEST_SIGNER_DROP: `evidence[0].signer removed ({"$path":"roster.clinicianOnDuty"})`
- OP02d GUARD_DROP: `guards[3] dropped: {"param":"actor","in":{"$path":"roster.receptionistsOnShift"}}`
- OP07 GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"contact.receptionist"}}`
- OP07 ATTEST_DROP: `humanAttestation removed`
- OP18 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.receptionistsOnShift"}}`
- OP18 ATTEST_DROP: `humanAttestation removed`

#### D106-r3 13-1041.00 Compliance Officers (payload sha256 22fb86c9fa0d)


Identity, signer, approval, qualification and recipient guards no negative proves (13; no scenario notices their removal):

- OP03 GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"case.investigator"}}`
- OP03 ATTEST_DROP: `humanAttestation removed`
- OP04 GUARD_DROP: `guards[1] dropped: {"param":"actor","nin":{"$path":"case.involved"}}`
- OP09c GUARD_DROP: `guards[0] dropped: {"param":"actor","eq":{"$path":"case.investigator"}}`
- OP09c ATTEST_DROP: `humanAttestation removed`
- OP09 GUARD_DROP: `guards[2] dropped: {"param":"actor","nin":{"$path":"case.involved"}}`
- OP09 GUARD_DROP: `guards[3] dropped: {"param":"actor","in":{"$path":"roster.complianceOfficers"}}`
- OP09 ATTEST_DROP: `humanAttestation removed`
- OP11 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.licensingExaminers"}}`
- OP11 ATTEST_DROP: `humanAttestation removed`
- OP13 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.complianceOfficers"}}`
- OP13 ATTEST_DROP: `humanAttestation removed`
- OP12 GUARD_DROP: `guards[3] dropped: {"param":"actor","in":{"$path":"roster.complianceOfficers"}}`

#### D106-r3 43-4161.00 Human Resources Assistants, Except Payroll and Timekeeping (payload sha256 22fb86c9fa0d)


Identity, signer, approval, qualification and recipient guards no negative proves (21; no scenario notices their removal):

- OP02 GUARD_DROP: `guards[4] dropped: {"param":"actor","ne":{"$path":"req.requester"}}`
- OP02 GUARD_DROP: `guards[5] dropped: {"param":"actor","ne":{"$path":"emp.id"}}`
- OP02c GUARD_DROP: `guards[1] dropped: {"param":"actor","ne":{"$path":"req.requester"}}`
- OP02c GUARD_DROP: `guards[2] dropped: {"param":"actor","ne":{"$path":"emp.id"}}`
- OP03 GUARD_DROP: `guards[1] dropped: {"param":"approver","ne":{"$path":"req.requester"}}`
- OP03 GUARD_DROP: `guards[5] dropped: {"param":"actor","ne":{"$path":"req.requester"}}`
- OP03 GUARD_DROP: `guards[6] dropped: {"param":"actor","ne":{"$path":"emp.id"}}`
- OP03 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP03 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP03 APPROVAL_DROP: `approverRoles widened with the actor's own role 'HR assistant'`
- OP09 APPROVAL_DROP: `APPROVE_THEN_EXECUTE -> MANUAL (no approval needed)`
- OP09 APPROVAL_DROP: `selfApprovalAllowed set (actor may approve own act)`
- OP09 APPROVAL_DROP: `approverRoles widened with the actor's own role 'HR assistant'`
- OP10 GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.hrAssistants"}}`
- OP10 ATTEST_DROP: `humanAttestation removed`
- OP11r GUARD_DROP: `guards[0] dropped: {"param":"actor","in":{"$path":"roster.hrAssistants"}}`
- OP11r ATTEST_DROP: `humanAttestation removed`
- OP14 GUARD_DROP: `guards[1] dropped: {"param":"actor","ne":{"$path":"rec.applicant"}}`
- OP15 GUARD_DROP: `guards[2] dropped: {"param":"actor","ne":{"$path":"rec.applicant"}}`
- OP15 GUARD_DROP: `guards[3] dropped: {"param":"actor","in":{"$path":"roster.hrAssistants"}}`
- OP15 ATTEST_DROP: `humanAttestation removed`
