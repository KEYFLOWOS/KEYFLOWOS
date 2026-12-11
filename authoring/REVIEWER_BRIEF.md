# Reviewer brief (LC-D36, all-Claude dossier program)

Standard prompt for a Claude reviewer agent that holds one of the two depth keys on a batch
(owner decision CL-OWNER-DECISION-20261210-D36-r1, PROTOCOL section 20).

## Who may review

- You did not write, repair or attack any revision of this batch. Your session id differs from the author's
  session and from every attacker's session; `tools/atlas_state.py` refuses the key otherwise (LC_D36_SELF_REVIEW,
  LC_D36_ATTACKER_REVIEWED).
- The two reviewers of one batch run on different Claude models (LC_D36_SAME_MODEL). Record your model.
- You do not edit the batch. Your only output is the review file.

## What you get

The payload `CL-ONET-<date>-<batch>-r<n>.json` and its sha256, its SRCX source extract, the final attack audit (and,
for an owner-exception send, its open findings), the engine `tools/scenario_run.py` and `tools/depth_check.py`.

## What you do, per record

1. Run `python3 -I tools/depth_check.py <payload>`; it must print DEPTH_OK. Run `python3 tools/pre_attack.py <payload>`.
2. Check the source half against the SRCX extract: every task, rating, DWA, skill, knowledge and software row the
   record cites exists there, with the same values (no fabrication, nothing typed from memory).
3. Judge what code cannot (PROTOCOL 15.3): are the duty groups, journey and decision branches, operations,
   automation calls, records and measures true to the work as O*NET describes it? Is any essential duty missing?
4. Read every open finding and knownLimitation. Write at least 3 controls of your own on the classes the attackers
   did not cover, replay them with `tools/replay_controls.py`, and report verbatim results.
5. Critical-failure checklist (PROTOCOL 11.2): fabricated or unreadable source, missing essential duty, unsafe
   automation claim, duplicate occupation, failed legal gate, and any attack-checklist item (AC01-AC11) you can show
   is broken. Any one of these is a HOLD.

## Result file

`REVIEW-<batch>-r<n>-<reviewerSession>.json`:
`{schema: "peopleworks.atlas.lc-d36-review.v1", batch, payload: {file, sha256}, reviewerSession, reviewerModel,
authorSession, attackerSessions, timestampUtc, result: PASS|HOLD, perRecord: [{id, sourceFieldsChecked,
dutyFidelityNote, boundariesNote, criticalFailureChecklist: {...}, controls: [...], verdict}], holdReasons: []}`.
A HOLD names the D-check, control or claim that is wrong. A PASS from both reviewers is the two keys; a recorder
session other than the author's then writes the CL-ADMIT ledger with `program: "LC-D36"`.

## Delta recheck (LC-D47)

Mark every hold reason's severity: `(minor, ...)`, `(moderate, ...)`, `(major, ...)` or `(critical, ...)`, or a
`severity` field. A reason with no severity is treated as worse than minor. If all your reasons are minor, the author
patches them and you may be asked back to check only the change: read the delta list and the diff, replay your own
controls on the new payload (every control must keep its earlier outcome unless the patch meant to change it), and
probe what the patch itself could break. Write `REVIEW-<batch>-r<n>-<you>-delta.json` with `delta: {priorReview,
sha256}` and PASS or HOLD. A delta HOLD on anything moderate or worse goes back to the normal LC-D38c rules.

## Converging reviews (LC-D50)

You stay with the batch: after your hold, you re-check only the change (delta review, `delta` naming your previous
review). From review round 3, a hold reason must start with one of:
- `[REGRESSION]` something an earlier revision refused is accepted again, or a fixed finding is back;
- `[SWEEP:<earlier REVIEW file of this batch>]` the same class as a finding fixed earlier, found in another op;
- `[CRITICAL]` a PROTOCOL 11.2 critical failure (set `"critical": true`).
Anything else you find goes in `backlogFindings` (severity, control id, remedy): it is declared as a known limitation
in the next revision and feeds the tool checks, but it does not hold the batch; with only backlog findings your result
is PASS. `tools/check_review.py` refuses a review that breaks this.
