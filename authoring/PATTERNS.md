# Safety pattern library (LC-D19)

`authoring/patterns.py` turns the gap classes found by ChatGPT's review (CG-A009) and the independent audit rounds 1–5 into reusable building blocks for `authoring/kwm_build.py` specs (engine v2.7).

To use it, write your operations as usual, then:

1. Call `P.apply(spec, <pattern(...)>, ...)`.
2. Write the positive scenarios.
3. Call `P.finalize(spec)`.

`apply` merges guards, params, post lines, quals, approvers, signers and recipients into the spec. `finalize` turns each pattern's negative templates into kit negatives: it finds the base scenario and event index itself, and forbids the op's run counter (`runs.<op>`). Any template whose op never runs in a positive scenario is listed in `spec["_unplaced"]`; add a scenario for it.

Proof: 43-5032.00 Dispatchers, rebuilt from patterns (`/tmp/pat/disp_patterns.py`), is DEPTH_OK with the D10 lint and has 29 generated negatives and 0 hand-written ones.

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

## record_release(op, req, consent, record, to, scope, log)
**Prevents:** release to a caller who is not verified or not named, a revoked or other-patient consent, a stale revision, an incomplete record, more than the minimum necessary, and releases nobody logged. Found in rounds 1–4 (AUDIT-A, AUDIT-C MS-01, AUDIT-G) and in ChatGPT's D101 boundaries.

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

---

### Notes
- With an `$approver` assignment guard, a missing approval is rejected as GUARD before the approval check, so `approval_gate` leaves the negative's reject class open.
- `notification` with a bound recipient (`"@path"`) guards that the path exists. A list recipient needs one guard of your own (D4 requires every op to have an executable guard).
