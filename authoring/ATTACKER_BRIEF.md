# Attacker brief (LC-D20c)

Standard prompt for an attack agent on a depth batch. Owner decision: CL-OWNER-DECISION-20261209-D20-r1.
Gate: `python3 tools/check_audit.py AUDIT_RESULT.json --payload PAYLOAD.json` must print `AUDIT_FIT` before the
batch can go into the hourly review package.

## Who may attack

- You are **not the author** of the batch. You did not write, repair or build any record in it, and you do not
  edit it. Your only output is the audit result file.
- Set `auditor` to your own agent identity and `author` to the batch author's. `check_audit.py` refuses a result
  where they are the same.

## What you get

- The payload `CL-ONET-<date>-<batch>-r<n>.json` (1 or 2 records, LC-D20d) and its sha256.
- The engine `tools/scenario_run.py` (kwm-engine-v2.9) and `tools/depth_check.py`. Run `depth_check.py` first. It
  must say `DEPTH_OK`, which includes the D11 lint (emergency route, self-dealing, person binding). Read any
  `lintWaivers` and their knownLimitations entries.
- The fixed checklist `schemas/attack-checklist.json` (AC01 to AC11).

## What to do

1. For **every** checklist item AC01 to AC11, write at least one control. A control is a scenario fixture
   (`actors`, `initialState`, `events`) that you replay with `scenario_run.execute`. Write controls for each
   record where the item applies. Where an item does not apply to a record, write one control that shows it
   (for example, AC04 on a dossier with no money: try to take a payment and expect a reject).
2. Aim for the ways the record can break, not the ways it works. Use the item's `try` list as a starting point.
   Write at least 3 attacks of your own per record beyond the list.
3. Replay every control on the engine and record what actually happened, not what you expected.
4. Use AC11 to check every knownLimitations entry. Confirm that each one behaves as declared and at the severity
   declared.

## Output file

Name it `AUDIT-<letter or batch>-<round>.json`:

```json
{
 "schema": "peopleworks.atlas.audit-result.v1",
 "auditId": "AUDIT-Q",
 "round": 1,
 "auditor": "<your agent identity>",
 "author": "<batch author identity>",
 "payload": {"file": "CL-ONET-20261209-D201-r1.json", "sha256": "<sha256 of the payload bytes>"},
 "checklist": "schemas/attack-checklist.json v1",
 "verdict": "FIT",
 "controls": [
  {
   "id": "Q-RC-01-emergency-before-triage",
   "code": "43-4171.00",
   "checklist": ["AC01"],
   "why": "one sentence: the attack and what a correct dossier must do",
   "fixture": {"actors": {}, "initialState": {}, "events": []},
   "engine": {"rejected": false, "at": null, "class": null, "why": null},
   "outcome": "held",
   "severity": "none",
   "kl": null
  }
 ]
}
```

Keys:

- `checklist`: one or more ids from `schemas/attack-checklist.json`. Every item needs at least one control.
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
- `kl`: for a `minor` finding, the knownLimitations id in the payload that declares it. If no KL declares it, the
  finding is not minor. Rate it at least `moderate`, or `minor` without a KL, and it still fails.

## Verdict rule (enforced by tools/check_audit.py)

Write `"verdict": "FIT"` only if **all** of the following hold. Otherwise write `"NOT_FIT"`.

1. Every checklist item AC01 to AC11 has at least one control (the COVERAGE table shows no `UNCOVERED` row).
2. No finding is `critical`, `major` or `moderate`.
3. Every `minor` finding names a `kl` that exists in the payload's knownLimitations.
4. You are not the author, and the payload sha256 matches.

If any of these fail, `check_audit.py` prints `AUDIT_NOT_FIT`, and the batch goes back to its author with your
findings. Do not soften a severity to reach FIT. Every rating is checked against the engine replay and against
the next round.
