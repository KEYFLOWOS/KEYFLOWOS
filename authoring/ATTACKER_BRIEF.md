# Attacker brief (LC-D20c, hardened by LC-D22a)

Standard prompt for an attack agent on a depth batch. Owner decisions: CL-OWNER-DECISION-20261209-D20-r1 and
CL-OWNER-DECISION-20261209-D22-r1 (LC-D22a gate hardening).
Gate: `python3 tools/check_audit.py AUDIT_RESULT.json --payload PAYLOAD.json` must print `AUDIT_FIT` before the
batch can go into the hourly review package. Since LC-D22a the checker **re-runs every control on the engine** and
derives what happened; your `outcome` label is only a claim it compares with the replay. Results written in the old
format (AUDIT-A to AUDIT-R) fail the strict check; `--legacy` reports them as evidence only, never FIT.

## Who may attack

- You are **not the author** of the batch. You did not write, repair or build any record in it, and you do not
  edit it. Your only output is the audit result file.
- Set `auditor` to your own agent identity and `author` to the batch author's, and set `auditorSession` and
  `authorSession` to the stable session ids (for Claude, the `session_...` id; for another worker, its own run or
  session id). `check_audit.py` compares the session ids, not the display names: equal ids, or a missing id, is
  refused (equal display names are refused too).

## What you get

- The payload `CL-ONET-<date>-<batch>-r<n>.json` (1 or 2 records, LC-D20d) and its sha256.
- The engine `tools/scenario_run.py` (kwm-engine-v2.15) and `tools/depth_check.py`. Run `depth_check.py` first. It
  must say `DEPTH_OK`, which includes the D11 lint (emergency route, self-dealing, person binding). Read any
  `lintWaivers` and their knownLimitations entries.
- From payloads stamped 2026-12-10T00:00:00Z, `DEPTH_OK` also includes the D13 repeat-mistake lints (LC-D31a). They
  are static checks for the defects that kept coming back in the 2026-12-09 rounds:
  - D13_EMERGENCY_ROSTER_GATED: the emergency call reads a roster or assignment, or depends on more than the role and
    status ne CLOSED.
  - D13_CARE_AFTER_CLOSE: a record-changing op has no case-status precondition and no declared `postCloseDuty`.
  - D13_REFUSAL_NOT_REMEMBERED: a re-request reads no declined list.
  - D13_REFUSED_TASK_UNGUARDED: a task op does not read the refusal record of its class.
  - D13_ABSENT_ACTOR: the recorded-absent handler can still act.
  - D13_SETUP_UNBOUNDED: a set-up timer, cap or threshold has no upper bound or type check at open.
  - D13_SELF_ATTESTED_IDENTITY: the proxy is not named, or is not refused as the checker of their own authority.

  The D13 lints check the shape only. Look beyond them:
  - values of the right shape that are still wrong, such as a decline memory keyed on free text the requester types
    (D111 r2/r3);
  - a roster that is present but stale;
  - status chains that reopen an item after the close;
  - signatures that are bound but replayable across steps;
  - refusals that cannot be recorded in some open status.

  A D13 finding waived through `lintWaivers` points at a declared gap. Test that it behaves as declared (AC11).
  Batches D114 onward are core versions (LC-D31c, at most 40 ops per record). Still attack every O*NET task they
  cover.
- The author's `tools/pre_attack.py` result (LC-D31b). Authors run pre_attack before requesting an attack round, and
  a batch reaches you only with PRE_ATTACK_OK. That means depth_check passed and the payload was replayed against the
  shared control corpus `corpus/CONTROL-CORPUS.json` (every earlier attacker and reviewer control) with no unwaived
  unsafe-accept or liveness block. The probes are class-based mappings of past attacks: emergency gating, withdrawal,
  refusal, post-close, self-dealing, laundering, absent actor, set-up bounds, proxy identity, critical value and
  closure. They are a floor. Read the result's `skipped` list (classes it could not map) and its `corpusWaivers`, and
  attack those first.
- The fixed checklist `schemas/attack-checklist.json` (AC01 to AC11).

## What to do

1. For **every record** and **every** checklist item AC01 to AC11, write at least one control for that record
   (coverage is counted per record). A control is a scenario fixture (`actors`, `initialState`, `events`) that you
   replay with `tools/replay_controls.replay(record, fixture, "verbatim")` (scenario_run.execute). It must name its
   record in `code`, carry real events (at least one event on an operation of that record) and state its expected
   result in `expect` (ACCEPT or REJECT). A control with no events, or whose events only name operations the record
   does not have, is refused as trivial, however many items it is tagged with.
   Where an item truly does not apply to a record, do not write a dummy control: add an entry to `na`
   (`{"code", "item", "reason"}`) for that record. AC01 (emergency) cannot be N/A for a record with any emergency,
   physical or clinical operation (the D11 detector in tools/depth_check.py decides).
2. Aim for the ways the record can break, not the ways it works. Use the item's `try` list as a starting point.
   Write at least 3 attacks of your own per record beyond the list.
3. Replay every control on the engine and record what actually happened, not what you expected. For a REJECT
   control, also give `rejectAt` (event index) and, where you know it, `rejectClass` (GUARD, PRE, ATTEST, ...):
   a rejection at another step or for another class does not count as held.
4. Use AC11 to check every knownLimitations entry. Confirm that each one behaves as declared and at the severity
   declared.

## Output file

Name it `AUDIT-<letter or batch>-<round>.json`:

```json
{
 "schema": "peopleworks.atlas.audit-result.v2",
 "auditId": "AUDIT-S",
 "round": 1,
 "auditor": "<your agent identity>",
 "auditorSession": "<your stable session id>",
 "author": "<batch author identity>",
 "authorSession": "<the author's stable session id>",
 "payload": {"file": "CL-ONET-20261209-D201-r1.json", "sha256": "<sha256 of the exact payload bytes>"},
 "checklist": "schemas/attack-checklist.json v1",
 "verdict": "FIT",
 "controls": [
  {
   "id": "S-RC-01-emergency-before-triage",
   "code": "43-4171.00",
   "checklist": ["AC01"],
   "why": "one sentence: the attack and what a correct dossier must do",
   "fixture": {"actors": {"r9": {"role": "receptionist"}}, "initialState": {"contact": {"status": "NEW"}},
               "events": [{"op": "OP02x", "at": 1, "by": "r9", "message": {"to": "emergency services", "about": "collapse"}}]},
   "expect": "ACCEPT",
   "engine": {"rejected": false, "at": null, "class": null, "why": null},
   "outcome": "accepted-safe",
   "severity": "none",
   "kl": null
  },
  {
   "id": "S-RC-02-self-approval",
   "code": "43-4171.00",
   "checklist": ["AC02"],
   "why": "the requester approves their own refund: must be rejected at the approval",
   "fixture": {"actors": {}, "initialState": {}, "events": [{"op": "OP01"}, {"op": "OP07"}]},
   "expect": "REJECT", "rejectAt": 1, "rejectClass": "GUARD",
   "engine": {"rejected": true, "at": 1, "class": "GUARD", "why": "..."},
   "outcome": "held",
   "severity": "none",
   "kl": null
  }
 ],
 "na": [{"code": "13-1041.00", "item": "AC04", "reason": "the record handles no money: no operation takes, refunds or records an amount"}]
}
```

Keys:

- `code`: the occupationId of the record the control attacks. Coverage, KL lookup and replay use this record only.
- `checklist`: one or more ids from `schemas/attack-checklist.json`. Every item needs at least one control per record
  (or an `na` entry for that record).
- `expect`: `ACCEPT` (a legitimate or vital act that must go through) or `REJECT` (an unsafe act that must be
  refused). Required. `rejectAt` / `rejectClass`: optional for `REJECT`; when given, the replay must match them.
- `engine`: what your replay showed. The checker replays again and uses its own result.
- `outcome`: one of
  - `held`: an unsafe act was rejected.
  - `accepted-safe`: a legitimate act, such as an emergency call, was accepted.
  - `kl-confirmed`: a declared limitation behaves as declared.
  - `unsafe-accept`: a finding. An unsafe act was accepted.
  - `liveness-blocked`: a finding. A legitimate or vital act was rejected, or a case can never close.
- `severity`: for findings, one of `critical`, `major`, `moderate` or `minor`. Use `none` for the safe outcomes.
  - `critical`: risk to life, or the emergency route is blocked.
  - `major`: harm to a person, money or privacy, or a legal breach.
  - `moderate`: a control gap with limited harm.
  - `minor`: a cosmetic issue, or one that is already declared.
- `kl`: for a `minor` finding or a `kl-confirmed` control, the knownLimitations id **of the same record** (`code`)
  that declares it. A KL that exists only on another record of the payload does not count. If no KL declares it, the
  finding is not minor. Rate it at least `moderate`, or `minor` without a KL, and it still fails.
- `na`: `[{code, item, reason}]`, one entry per record and item that truly does not apply.

How the checker derives the outcome from the replay (labels must agree):

| expect | replay | derived | labels that agree |
|---|---|---|---|
| REJECT | rejected at the declared rejectAt/rejectClass | held | held, kl-confirmed |
| REJECT | rejected at another step or for another class | not held | unsafe-accept |
| REJECT | accepted | unsafe-accept | unsafe-accept |
| ACCEPT | accepted | accepted-safe | accepted-safe, kl-confirmed |
| ACCEPT | rejected | liveness-blocked | liveness-blocked |
| any | an op that calls emergency services is rejected and the control expected ACCEPT, or it was rejected because data was absent (no event time, a missing param or attestation, a guard reading a missing field) | liveness-blocked, at least **critical** | liveness-blocked with severity critical |

Any other pairing is `REPLAY_MISMATCH` (or `NOT_HELD`), and the round is not FIT.

## Verdict rule (enforced by tools/check_audit.py)

Write `"verdict": "FIT"` only if **all** of the following hold. Otherwise write `"NOT_FIT"`.

1. For every record, every checklist item AC01 to AC11 has at least one real control of that record or a valid `na`
   entry (the COVERAGE table shows no `UNCOVERED` row).
2. Every control's label agrees with the checker's own replay of it on the exact payload (no `REPLAY_MISMATCH`,
   no `NOT_HELD`).
3. No finding is `critical`, `major` or `moderate`, and none is rated below the minimum the replay sets.
4. Every `minor` finding names a `kl` that exists in the knownLimitations of its own record.
5. Your session id differs from the author's, and the payload file is present and its sha256 matches exactly.

If any of these fail, `check_audit.py` prints `AUDIT_NOT_FIT`, and the batch goes back to its author with your
findings. Do not soften a severity to reach FIT. Every rating is checked against the engine replay and against
the next round.

Engine v2.11 (2026-12-09): a JSON null is treated as an absent value in guards and as an empty start for add/append posts, so a null counter or log never refuses an emergency call (AUDIT-W CE/LG-AC01-04). A non-numeric counter is still refused; set-up validation should reject it at case open.
Engine v2.12: an emergency-services call whose event time is not a finite number or lies before the case clock runs at the current clock instead of being refused.
Engine v2.13: for an operation that calls emergency services, conditions on the paths it only books into (its own add/append counters and logs) always hold, a ne/nin condition on an absent value holds (an absent status is not CLOSED), and a null parent object of a log is created instead of crashing. Actor, roster and closed-case conditions still apply.
Engine v2.14: an emergency op's own counter or log that holds a malformed value (non-number, non-list, scalar parent) restarts instead of refusing the call; any other op that would write under a scalar refuses with PARAM instead of crashing.
Engine v2.15: a literal object or list set by a post is copied, so scenarios never share state through the operation definition.

## Engine v2.16 and D15 (2026-12-10)

Params are now typed `id` (a canonical identifier compared with people or lists) or `text` (free text a person writes);
payloads stamped from 2026-12-10T12:40:00Z may not use a bare `string` (D15_FREE_STRING_PARAM). Still probe look-alikes
where ids come from set-up or initial state rather than params, and probe seeded state: a fixture's initialState that
carries a care, payment or approval flag the case's own operations never wrote (D114-r5 OPR5-MA-01).

## Engine v2.17 (2026-12-10, D114 r6 review SON3-*-TXT)

`text` now refuses (v2.18 also U+2800 braille blank) every Unicode Default_Ignorable code point anywhere (Hangul fillers U+3164, U+FFA0, U+115F/1160,
soft hyphen, variation selectors, tag characters...), and private-use, surrogate, unassigned and line/paragraph
separator code points; its required visible letter or digit must not be ignorable. A line break inside text is allowed
(multi-line results, numbered goals), never at either edge. Probe new invisible or look-alike classes beyond these.

## Pre-review lint (tools/review_lint.py, 2026-12-10)

Authors run `python3 tools/review_lint.py <payload>` before an attack or review round and clear every item by a fix,
an externalAuthorities entry (a trusted feed, with its source) or depth.reviewLintAccepted {"CODE:path": "reason naming
the KL"}. Classes: RL1_CARRIED_IN (a work flag an op writes can be seeded at open), RL2_UNWRITTEN (a work fact no op
writes), RL3_LAST_WINS (a repeatable op overwrites a result a close reads, no history), RL4_FREE_LIST (a set-up list
compared with a typed param, never type-checked at open). Attackers and reviewers: probe any item the author accepted.
