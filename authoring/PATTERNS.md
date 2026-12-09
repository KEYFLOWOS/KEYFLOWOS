# Safety pattern library (LC-D19)

`authoring/patterns.py` turns the gap classes found by ChatGPT's review (CG-A009) and the independent audit rounds 1–5 into reusable building blocks for `authoring/kwm_build.py` specs (engine v2.7; the emergency call revised for v2.10).

To use it, write your operations as usual, then:

1. Call `P.apply(spec, <pattern(...)>, ...)`.
2. Write the positive scenarios.
3. Call `P.finalize(spec)`.

`apply` merges guards, params, post lines, quals, approvers, signers and recipients into the spec. `finalize` turns each pattern's negative templates into kit negatives: it finds the base scenario and event index itself, and forbids the op's run counter (`runs.<op>`). Any template whose op never runs in a positive scenario is listed in `spec["_unplaced"]`; add a scenario for it.

Proof: 43-5032.00 Dispatchers, rebuilt from patterns (`authoring/example_dispatcher_patterns.py`), is DEPTH_OK with the D10 lint and has 35 generated negatives, 3 generated liveness positives and 0 hand-written negatives. It uses `emergency_call`, `subject_binding` and `no_self_dealing` as well as the older patterns. The AUDIT-R patterns (`handover`, `refusal_close`, `partial_payments`, `required_setup`, `alternate_decider`) are used in `authoring/batch_d106r4.py` (D106-r4) and `authoring/batch_d109.py` (D109-r1), both DEPTH_OK with no lint waivers. The repeatable emergency call (LC-D20b) is used in `authoring/batch_d106r5.py` (D106-r5); D001-r10 (`authoring/batch_d001r10.py`) applies the same rule by hand to its emergency calls OP18 and OP18b.

---

## assignment(op, path, other, in_list=False)
**Prevents:** someone in the right role but not assigned to this case acts. Examples: an unassigned aide gives medicine; a lead who is not on the job confirms. Found in rounds 2 and 3 (AUDIT-C, AUDIT-E).

**Adds:** `$actor=@path` (or `$actor in @list`), and the negative "unassigned-person".

## approval_gate(op, roles, quals, assigned, other, auto)
**Prevents:** "approve then execute" that is only a label: no approver, the wrong approver, or an off-duty or unassigned approver. Found in round 1 (AUDIT-A) and round 2.

**Adds:** `approverRoles`/`approverQuals`, optionally `$approver=@assigned`, and the negatives "no-approval" and "approver-not-assigned".

## money_movement(op, limit, total, keys, amount, key, currency, payee, requester, involved, approvers, ...)
**Prevents:**
- per-event limits (1,180 + 2,000 against 2,500);
- duplicate payments, refills or bills;
- wrong currency or payee;
- an approver who is also the requester;
- later audits by people who handled the money.

Found in rounds 1–4 (AUDIT-B H1, AUDIT-A, AUDIT-D A1/A2, AUDIT-H A1/A2).

**Adds:** headroom `$amount<=@limit-@total`, a running total `+=`, an idempotency key `nin`/`<<`, optional currency, payee, approval and involvement list. **Negatives:** over-headroom, duplicate, wrong-currency, wrong-payee, no-approval.

## record_release(op, verify_op, req, consent, record, to, scope, log, verify_guards)
**Prevents:** release to a caller who is not verified or not named, a revoked or other-patient consent, a stale revision, an incomplete record, more than the minimum necessary, and releases nobody logged. Found in rounds 1–4 (AUDIT-A, AUDIT-C MS-01, AUDIT-G) and in ChatGPT's D101 boundaries.

**Adds:** `<req>.requesterVerified` is written by the verify step `verify_op` (with your `verify_guards`, such as two identifiers matching the record). It is never a standing flag in the case data. **Negatives:** release-without-verify-step (the release placed where the verify step would run), wrong-recipient, revoked-consent, stale-revision, incomplete-record, beyond-scope.

## clinical_act(op, licence, assigned, other, patient, order, attest_key) + observation_window(op, given_at, window)
**Prevents:** medicine given:
- by an unassigned or unlicensed person;
- without verified identity or consent;
- on an inactive or other-patient order, or with the wrong drug or dose;
- despite an allergy conflict or deterioration;
- as a double dose;
- on a false sign-off.

It also prevents a reaction being ruled out before the observation window has passed on the clock. Found by CG-A009, CG-D102 and rounds 1–4.

**Adds:** 9 negatives. Events need `at` times when you use the window.

## physical_isolation(lock_op, prove_op, work_ops, unlock_op, energise_op, crew, owner, authorised_qual, other)
**Prevents:**
- a stale lockout after re-energising;
- work under someone else's lock;
- working before zero energy is proven;
- energising with personal locks still on, or by someone who isn't the owner;
- closing on old test or commissioning results after more work.

Found by CG-A009 and rounds 3–4 (AUDIT-F H1/H2).

**Adds:** a personal lock list and count, an energy epoch, and "any work clears test, commissioning and sign-off".

## refrigerant_handling(recover_op, open_ops, charge_op, cert, other, circuit)
**Prevents:** opening or brazing a charged circuit with no recovery, a recharge outside the nameplate weight, and uncertified handling. Found in round 4 (AUDIT-H AH-H1).

## segregation(op, involved, record_ops, involved_person)
**Prevents:** independence that is only declared, e.g. the person who prepared, approved or wrote off something also audits or inspects it. Found in rounds 3–5 (AUDIT-F A2, AUDIT-H A1/A2, AUDIT-I).

**Adds:** an involved-persons list built with `<<$actor` and the guard `$actor nin @involved`.

## closure(op, conds, prereq_ops, pending)
**Prevents:** closing with a prerequisite missing or something pending, such as a job closed untested, a visit closed while the nurse decision is pending, or a case closed with an open referral. Found in rounds 2–4.

**Adds:** re-check guards, plus one "close-before-<op>" negative per prerequisite op (the close is placed where that op would run).

## notification(op, recipients)
**Prevents:** silent alerts ("reported" with nothing sent) and messages to anyone. Found in rounds 3–4 (AUDIT-E/F, AUDIT-H V1).

**Adds:** recipients (a list or `"@case.path"`), mandatory sending, and the negatives "silent" and "wrong-recipient".

## escalation_timeout(alert_op, esc_op, sent, limit, alert_to, esc_to)
**Prevents:** typed waits ("waited 25 minutes") and early escalation. Found in rounds 2–3 (AUDIT-C D001, AUDIT-E D102).

**Adds:** the alert stamps `$now`; escalation is allowed only when `$now>=@sent+@limit`.

## qualified_choice(op, param, allowed_path)
**Prevents:** a crew, supplier or recipient chosen from outside the qualified, on-shift or invited list. Found in round 3 (AUDIT-F P3) and round 4.

## emergency_call(op, roster, other, recipients, status, closed, flag, stamp, close_op, about, counter, log, repeat)
**Prevents:** no route to emergency services, and a further call refused. Examples: a patient triaged routine who collapses later; an urgent patient who deteriorates before a clinician timeout; a second receptionist on shift who cannot place the call because only the case owner may; no clinician on the roster; a second call (an update, a second ambulance, deterioration after the first call) refused because the step had already run. Found in AUDIT-O (O-RC-01 to O-RC-04) and AUDIT-R (R-RC-AC11-06, a third call refused by the run-once rule); LC-D20b: an emergency call is never refused while the case is open.

**Adds:**
- The op's `pre` is replaced by `<status>!=<closed>`, so the call is allowed in every open status, with no triage, GPS, prior-message or check-in precondition.
- Anyone on the shift roster in the op's role may place it (`$actor in @roster`), not only the case owner.
- It must send, and only to the bound emergency recipients.
- Every call is recorded: the op is `repeatable`. Each call adds 1 to `counter` (default `<root>.emergencyCalls`, shared by every emergency op on the same root) and appends the caller to `<log>.callers` and the call time to `<log>.times` (default log `<root>.emergencyCallLog`; the time only when the engine stamps it, i.e. emergency recipients or a `stamp`).
- The re-entry guard that D4_REPEATABLE_UNGUARDED requires is `<counter>! OR <counter>>=0`: it reads the counter the op changes and holds for every count the op can produce, so it never blocks a further call.
- Optionally it sets `flag` to true and stamps `stamp:=$now`. A stamped call needs event times.
- `repeat` defaults to true when the recipients are emergency services (the engine's detector). An op of this pattern used for another any-time route (for example a withdrawal that itself closes the case) keeps the run-once rule unless `repeat=True`.

**First call.** The engine (v2.10) has no conditional or set-once post, so a repeatable op cannot leave a field untouched on a later run: `stamp` holds the LATEST call. The first call is the first entry of `<log>.times` (the clock never runs backwards). A guard that must judge the first call (on time, or a timer that runs from the call) adds the alternative `first_call_within(<log>.times, LIMIT)`, i.e. `$firstCallAt in @<log>.times AND $firstCallAt<=LIMIT`, with `firstCallAt` an optional number param (`"num 0..1000000 opt"`) that KEY fills from the log: a logged call within the limit proves the first call was within it, and a time not in the log never passes. Keep the stamp clause beside it, so a case with one call (or only on-time calls) needs no citation. A guard in the other direction ("the call was late") cannot be proven from one citation; it reads the latest call, which can only allow an extra report, never skip one.

**Negatives:** off-roster-person, after-`<close_op>`-closed (the call placed right after the close, in a positive scenario that never made the call), silent, wrong-recipient. No negative refuses a further call.

**Liveness positives (generated by `finalize`):** `L-<op>-callable-from-earliest-status` (the call as the case's first event), `L-<op>-callable-from-mid-status` (the call halfway through a positive scenario that never made it) and `L-<op>-second-and-third-call-accepted` (two more calls right after the first; run count 2 and 3).

## subject_binding(ops, record_subject, case_subject, other, allow_new, or_cond)
**Prevents:** an act on another person's record, such as a balance statement for another patient's bill, a booking that overwrites another patient's appointment, a programme place for someone who never asked, or a salary answer about a colleague. Found in AUDIT-O (O-RC-05, O-RC-06, O-RC-10, O-HR-05).

**Adds:** `<record_subject>=@<case_subject>` on every op in `ops`. `record_subject` can be a state path or a `$param`. `allow_new` lets an absent record pass (nothing to overwrite). `or_cond` adds an alternative, such as the subject's own request.

**Negative:** other-subject-… (the record names someone else; it hits whichever op in `ops` runs first).

## no_self_dealing(ops, subject_paths, person, who, unless, required, auto_neg)
**Prevents:** the subject of an approve, verify, apply, issue, score or resolve act performing it themselves. Examples: an officer who issues or scores their own licence, an HR assistant who processes their own pay change, a receptionist who resolves a complaint about themselves. Found in AUDIT-O (O-CO-04, O-CO-05, O-HR-02, O-RC-07).

**Adds:** `$actor!=@<path>` for each subject path (`who="approver"` checks the approving person instead). `unless` adds an OR clause; for example, the subject may only refer the complaint, never resolve it. `required=False` lets a record with no subject pass.

**Negative per path:** subject-…-is-… The case data names `person` as the subject. Pass the person who acts at that event in the positive scenario, so the only change is that the subject is now the one acting.

With `auto_neg=False` the guard is added without a negative. Use it for defence in depth on a later op, where the same rule is already proven at the op where it first bites; there, changing the subject would fail an earlier op first.

## handover(op, owner, roster, by_other, to_person, then, conflicts_eq, conflicts_in, qualified, owned, release_when, release_base, pooled, roster_people, base)
**Prevents:** a case that can never move on because its owner left: every later step is bound to the person who opened it and nobody can take it over. Examples: a receptionist goes off shift after triage, an investigator leaves before the mandatory regulator report, an HR assistant leaves with an inquiry half answered. Found in AUDIT-R (R-RC-AC06-08, R-CO-AC06-03, R-HR-AC10-02).

**Adds:**
- A logged handover op (param `to`, repeatable): run by the outgoing owner, or by anyone on the roster once the owner is off it (or once `release_when` holds). The new owner must be on the roster (and on `qualified`), must not be the current owner and must not be on a conflict path or list. It rewrites the owner path, so every op bound `$actor=@<owner>` follows the new owner, and appends to `<owner root>.handovers`.
- `owned` ops get their owner binding from the pattern (do not also add `assignment` to them): the owner, or anyone on the roster who is not conflicted once the owner is off the roster or `release_when` holds (for example after an emergency call or an overdue-report escalation).
- `pooled` ops (a shared queue): anyone on the roster who is not conflicted.

**Negatives:** handover to someone off the roster, to the current owner, by a rostered non-owner while the owner is on the roster, to a person on the first conflict list; each owned op taken over by a rostered non-owner before the release; each pooled op by someone off the roster.

**Liveness positives:** `L-<op>-handover-then-<then>-by-new-owner`; `L-<owned>-by-rostered-colleague-after-release`; `L-<pooled>-by-another-rostered-person`.

## refusal_close(op, close_op, status, open_statuses, reasons, after_op, live_reason, reason_guards, false_reasons, unservable, unservable_live, decided_op, live_base)
**Prevents:** a request that is rightly refused (not verified, not entitled, consent revoked, withdrawn) staying open forever because no step records the refusal and the close step only accepts served outcomes. Found in AUDIT-R (R-HR-AC06-05, R-HR-AC11-06).

**Adds:** a refusal op (param `reason`, enum) allowed only from the open statuses, setting the status to REFUSED and recording the reason; `reason_guards` keep each reason honest (NOT_VERIFIED only when verification did not pass, and so on). The close op also accepts REFUSED and records the status it closed from (`<root>.closedFrom`). With `unservable`, the close op may also close an OPEN request that can never be served (recorded as closedFrom OPEN); an open request that can be served still cannot close.

**Negatives:** an unlisted reason (PARAM); each `false_reasons` reason used where its guard is false; a refusal after `decided_op`.

**Liveness positives:** `L-<op>-refused-request-closes`; `L-<close_op>-unservable-open-request-closes`.

## partial_payments(op, limit, total, keys, status, payable, amount, key, other_status, live_from, **money_movement options)
**Prevents:** money steps that run once per case, so a split payment or a payment against a stated balance can never be recorded, and the running-total guard is never used. Found in AUDIT-R (R-RC-AC04-06, R-RC-AC04-07, R-CO-AC04-05).

**Adds:** everything in `money_movement`, plus: the op is repeatable and its precondition becomes `<status> in <payable>` (every payable status, e.g. OPEN and BALANCE_DUE). Each part stays within the remaining headroom and needs a receipt number never used before.

**Negatives:** a first part then the full amount (over the remaining headroom); a first part re-using the receipt number; payment in a non-payable status (`other_status`).

**Liveness positives:** `L-<op>-paid-in-two-parts`; `L-<op>-paid-from-<status>` for each `live_from` status.

## required_setup(op, items, live_unless) + alternate_decider(op, primary, alternate, conflicts_eq, who, alt_person, base)
**Prevents:** a case that opens with a broken set-up and stalls later: no reporting due time, no escalation contact (or a conflicted one), no second officer to verify and close, no one who may decide a change. Found in AUDIT-R (R-CO-AC05-06, R-CO-AC02-08, R-CO-AC10-02, R-HR-AC10-01, R-HR-AC02-03).

**Adds:** `required_setup` puts each item's check on the case-open op: a bare path must exist; a tuple `(name, cond, init_mutation)` may be conditional (`case.reportable=false OR case.reportDueAt?`) or check validity (`case.escalationTo nin @case.involved`). `alternate_decider` makes the decider the primary when present and not conflicted (not the employee or the requester), otherwise the named alternate; `who="approver"` checks the approving person.

**Negatives:** one per set-up item at the open op (`setup-<name>`, with the path removed or made invalid); the alternate deciding while the primary is available.

**Liveness positives:** `L-<op>-opens-<name>` (the case opens without the field when it is not needed); `L-<op>-alternate-decides-when-primary-vacant`.

**Kit support (authoring/kwm_build.py):** guards accept `a OR b AND c` (AND binds tighter); a negative's init value `DROP` removes the path; an event's 7th item `{"approval": id}` names the approving person.

**Replay note:** a fixture written before a set-up field existed is refused at case open when replayed verbatim (its case data lacks the field). That is the intended result for a broken set-up, but it also hides where the dossier's later guards act; replay such fixtures in the `upgraded` form too (tools/replay_controls.py), which overlays them on the dossier's own set-up data.

---

### Notes
- With an `$approver` assignment guard, a missing approval is rejected as GUARD before the approval check, so `approval_gate` leaves the negative's reject class open.
- `neg(..., after_of=op)` places a template's op right after another op (for example, after the close), and `neg(..., first_of=[ops])` targets whichever of several ops runs first. Use `first_of` when one rule guards several ops, so an init mutation does not trip an earlier op.
- `notification` with a bound recipient (`"@path"`) guards that the path exists. A list recipient needs one guard of your own (D4 requires every op to have an executable guard).
