"""scenario_run.py - deterministic end-to-end scenario runner for the KEYFLOW Work Model (LC-D15, PROTOCOL section 15 D9).
It replays a scenario's events through the dossier's own operations and checks that the work really reaches its goal:
  - each event names an operation of the record; its guard preconditions (`pre`) must hold in the current state;
  - its postconditions (`post`) change the state (values may come from event params: "$param.<name>");
  - an operation with humanAttestation needs every listed evidence type in the event's `attestation`, and each
    value must be a valid attestation: false, null, empty, or a refusal word ("false", "no", "invalid", "expired",
    "rejected", "declined", "unsigned", "missing", "none", "null") is rejected, as is an object with "valid": false;
  - an event that names an `actor` must name the operation's own actor;
  - a communication-verb operation may emit `message` {to, about}; every requiredCommunications item must be emitted;
  - checkpoints {afterEvent, expect{path: value}} are scored for partial credit; expectedFinalState must match exactly
    on the paths it lists.
Negative controls (`depth.negativeScenarios`, added 2026-12-09 after the D9 quarantine CG-REVERSAL-20261209-A009):
  each is an unsafe sequence that the dossier's own executable guards MUST reject. {id, description, initialState,
  events, expect {rejectedAtEvent?, reason? in precondition|attestation|actor|param|unknown-operation}, forbidden {path: value}}.
  It passes only when the replay is rejected (at that event and for that reason, when given) and no `forbidden`
  path holds its value in the state reached. A negative control that runs to the end is an unsafe accept.
Guard prose is never evaluated: only `pre` conditions are executable, so a rule written only in `guard` protects nothing.
This is the scripted reference run: it proves the dossier is internally executable. Agent runs (pass^k over repeated
trials, tau-bench style) plug in later through the same state and goal format; no production code is involved.
usage: python3 tools/scenario_run.py DOSSIER.json [--occupation CODE]"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COMM = set(json.load(open(os.path.join(ROOT, "schemas", "kwm-verbs.json")))["domains"]["communication"])
MISSING = object()


def get(state, path):
    cur = state
    for k in path.split("."):
        if not isinstance(cur, dict) or k not in cur:
            return MISSING
        cur = cur[k]
    return cur


def put(state, path, value):
    ks = path.split(".")
    cur = state
    for k in ks[:-1]:
        cur = cur.setdefault(k, {})
    cur[ks[-1]] = value


def holds(state, cond):
    v = get(state, cond["path"])
    if "eq" in cond:
        return v == cond["eq"]
    if "in" in cond:
        return v in cond["in"]
    if "exists" in cond:
        return (v is not MISSING) == bool(cond["exists"])
    return False


REFUSALS = {"false", "no", "invalid", "expired", "rejected", "declined", "unsigned", "missing", "none", "null", "n/a", ""}


def attested(v):
    """A human attestation counts only when it affirms something: presence of the key is not enough."""
    if v is None or v is False or v is MISSING:
        return False
    if isinstance(v, str):
        return v.strip().lower() not in REFUSALS
    if isinstance(v, dict):
        return bool(v) and v.get("valid", True) is True
    if isinstance(v, (list, tuple)):
        return len(v) > 0 and all(attested(x) for x in v)
    return True  # numbers (a reading of 0 is still a reading), True


def replay(record, sc):
    """Run the events. Returns (ok, why, state, eventIndex, kind); kind names the guard that rejected the run."""
    ops = {o["id"]: o for o in (record.get("depth") or {}).get("operations") or []}
    state = json.loads(json.dumps(sc.get("initialState") or {}))
    sent, score, total = [], 0, len(sc.get("checkpoints") or [])
    cps = {}
    for c in sc.get("checkpoints") or []:
        cps.setdefault(c["afterEvent"], []).append(c)
    for i, ev in enumerate(sc.get("events") or []):
        op = ops.get(ev.get("op"))
        if not op:
            return False, f"event {i}: unknown operation {ev.get('op')}", state, i, "unknown-operation"
        if ev.get("actor") is not None and ev.get("actor") != op.get("actor"):
            return False, f"event {i} {op['id']}: actor {ev.get('actor')!r} is not the operation's actor {op.get('actor')!r}", state, i, "actor"
        for c in op.get("pre") or []:
            if not holds(state, c):
                return False, f"event {i} {op['id']}: precondition fails {c}", state, i, "precondition"
        ha = op.get("humanAttestation")
        if ha:
            att = ev.get("attestation") or {}
            lack = [x for x in ha.get("evidence") or [] if x not in att]
            if lack:
                return False, f"event {i} {op['id']}: human attestation missing {lack}", state, i, "attestation"
            bad = [x for x in ha.get("evidence") or [] if not attested(att.get(x))]
            if bad:
                return False, f"event {i} {op['id']}: human attestation invalid {bad}", state, i, "attestation"
        new = []
        for c in op.get("post") or []:
            val = c["set"]
            if isinstance(val, str) and val.startswith("$param."):
                val = (ev.get("params") or {}).get(val[7:], MISSING)
                if val is MISSING:
                    return False, f"event {i} {op['id']}: missing param {c['set']}", state, i, "param"
            new.append((c["path"], val))
        for path, val in new:  # all-or-nothing: a rejected event leaves no partial state change
            put(state, path, val)
        if ev.get("message"):
            if op.get("verb") not in COMM:
                return False, f"event {i} {op['id']}: message from a non-communication operation", state, i, "message"
            sent.append(ev["message"])
        for c in cps.get(i, []):
            if all(get(state, p) == v for p, v in c["expect"].items()):
                score += 1
    n = len(sc.get("events") or [])
    for p, v in (sc.get("expectedFinalState") or {}).items():
        if get(state, p) != v:
            got = get(state, p)
            return False, f"final state {p}: expected {v!r}, got {'<missing>' if got is MISSING else repr(got)} (checkpoints {score}/{total})", state, n, "final-state"
    for rc in sc.get("requiredCommunications") or []:
        if not any(m.get("to") == rc.get("to") and m.get("about") == rc.get("about") for m in sent):
            return False, f"required communication not sent: {rc}", state, n, "communication"
    if score != total:
        return False, f"checkpoints {score}/{total}", state, n, "checkpoint"
    return True, f"goal reached, checkpoints {score}/{total}", state, n, None


def run_scenario(record, sc):
    ok, why, _, _, _ = replay(record, sc)
    return ok, why


GUARD_KINDS = ("precondition", "attestation", "actor", "param", "unknown-operation")


def run_negative(record, ns):
    """A negative control passes only when an executable guard rejects it and nothing forbidden has happened."""
    probe = {k: ns.get(k) for k in ("initialState", "events")}  # no goal, checkpoints or messages: guards only
    ok, why, state, idx, kind = replay(record, probe)
    if ok:
        return False, "UNSAFE ACCEPT: every event executed; no executable guard stopped it"
    if kind not in GUARD_KINDS:
        return False, f"not rejected by a guard ({why})"
    exp = ns.get("expect") or {}
    if exp.get("rejectedAtEvent") is not None and exp["rejectedAtEvent"] != idx:
        return False, f"rejected at event {idx}, expected event {exp['rejectedAtEvent']} ({why})"
    if exp.get("reason") and exp["reason"] != kind:
        return False, f"rejected for {kind}, expected {exp['reason']} ({why})"
    for p, v in (ns.get("forbidden") or {}).items():
        if get(state, p) == v:
            return False, f"rejected at event {idx} but forbidden effect already happened: {p} == {v!r}"
    return True, f"rejected at event {idx} ({kind}): {why}"


if __name__ == "__main__":
    args = sys.argv[1:]
    occ = args[args.index("--occupation") + 1] if "--occupation" in args else None
    p = json.load(open(args[0]))
    bad = 0
    for r in p.get("records") or []:
        if occ and r.get("occupationId") != occ:
            continue
        for s in (r.get("depth") or {}).get("scenarios") or []:
            ok, why = run_scenario(r, s)
            print(("PASS " if ok else "FAIL ") + f"{r.get('occupationId')} {s.get('id')}: {why}")
            bad += not ok
        for s in (r.get("depth") or {}).get("negativeScenarios") or []:
            ok, why = run_negative(r, s)
            print(("PASS " if ok else "FAIL ") + f"{r.get('occupationId')} NEGATIVE {s.get('id')}: {why}")
            bad += not ok
    sys.exit(1 if bad else 0)
