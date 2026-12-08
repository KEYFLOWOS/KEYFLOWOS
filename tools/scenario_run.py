"""scenario_run.py - deterministic end-to-end scenario runner for the KEYFLOW Work Model (LC-D15, PROTOCOL section 15 D9).
It replays a scenario's events through the dossier's own operations and checks that the work really reaches its goal:
  - each event names an operation of the record; its guard preconditions (`pre`) must hold in the current state;
  - its postconditions (`post`) change the state (values may come from event params: "$param.<name>");
  - an operation with humanAttestation needs every listed evidence type in the event's `attestation`;
  - a communication-verb operation may emit `message` {to, about}; every requiredCommunications item must be emitted;
  - checkpoints {afterEvent, expect{path: value}} are scored for partial credit; expectedFinalState must match exactly
    on the paths it lists.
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


def run_scenario(record, sc):
    ops = {o["id"]: o for o in (record.get("depth") or {}).get("operations") or []}
    state = json.loads(json.dumps(sc.get("initialState") or {}))
    sent, score, total = [], 0, len(sc.get("checkpoints") or [])
    cps = {}
    for c in sc.get("checkpoints") or []:
        cps.setdefault(c["afterEvent"], []).append(c)
    for i, ev in enumerate(sc.get("events") or []):
        op = ops.get(ev.get("op"))
        if not op:
            return False, f"event {i}: unknown operation {ev.get('op')}"
        for c in op.get("pre") or []:
            if not holds(state, c):
                return False, f"event {i} {op['id']}: precondition fails {c}"
        ha = op.get("humanAttestation")
        if ha:
            have = set((ev.get("attestation") or {}).keys())
            lack = [x for x in ha.get("evidence") or [] if x not in have]
            if lack:
                return False, f"event {i} {op['id']}: human attestation missing {lack}"
        for c in op.get("post") or []:
            val = c["set"]
            if isinstance(val, str) and val.startswith("$param."):
                val = (ev.get("params") or {}).get(val[7:], MISSING)
                if val is MISSING:
                    return False, f"event {i} {op['id']}: missing param {c['set']}"
            put(state, c["path"], val)
        if ev.get("message"):
            if op.get("verb") not in COMM:
                return False, f"event {i} {op['id']}: message from a non-communication operation"
            sent.append(ev["message"])
        for c in cps.get(i, []):
            if all(get(state, p) == v for p, v in c["expect"].items()):
                score += 1
    for p, v in (sc.get("expectedFinalState") or {}).items():
        if get(state, p) != v:
            got = get(state, p)
            return False, f"final state {p}: expected {v!r}, got {'<missing>' if got is MISSING else repr(got)} (checkpoints {score}/{total})"
    for rc in sc.get("requiredCommunications") or []:
        if not any(m.get("to") == rc.get("to") and m.get("about") == rc.get("about") for m in sent):
            return False, f"required communication not sent: {rc}"
    if score != total:
        return False, f"checkpoints {score}/{total}"
    return True, f"goal reached, checkpoints {score}/{total}"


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
    sys.exit(1 if bad else 0)
