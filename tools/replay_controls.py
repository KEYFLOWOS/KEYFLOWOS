"""replay_controls.py - replay a reviewer's negative-control fixtures verbatim against a (repaired) dossier payload and
report, for each, whether the dossier rejects it, where and why. A control the dossier accepts is an unsafe accept.
Fixtures are the reviewer's exact events; engine v2 rejects untyped attestations ("ok") at once, so each control is
also replayed in an `upgraded` form where every "ok" becomes a valid typed attestation by a qualified person of the
right role, bound to the current state (false stays false), params the op no longer takes are dropped and new required
params are copied from the dossier's own positive scenarios, sign-offs and approvals the op now requires are supplied valid: that form tests the dossier's own guards.
A fixture may carry `actors` {id: {role, qualifications}} and name them in event.by / approval.by; the upgraded form
keeps every person the fixture names and fills only the ones it leaves out.
usage: replay_controls.py CONTROLS.json PAYLOAD.json [--out RESULT.json]   (CONTROLS: [{code, id, fixture}])
Exit 1 if any control (verbatim or upgraded) is accepted."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scenario_run import execute, get, MISSING

ctl = json.load(open(sys.argv[1]))
recs = {r["occupationId"]: r for r in json.load(open(sys.argv[2]))["records"]}
res, bad = [], 0
for c in ctl:
    r = recs.get(c["code"])
    if not r:
        continue
    f = c["fixture"]
    ops = {o["id"]: o for o in r["depth"]["operations"]}
    sc0 = next((s for s in r["depth"]["scenarios"] if s.get("expect", "ACCEPT") == "ACCEPT"), {})
    actors = dict(sc0.get("actors") or {})
    actors.update(f.get("actors") or {})  # a fixture may add its own people, e.g. an unqualified manager, and name them in event.by
    init = json.loads(json.dumps(sc0.get("initialState") or {}))

    def deep(a, b):
        for k, v in b.items():
            if isinstance(v, dict) and isinstance(a.get(k), dict):
                deep(a[k], v)
            else:
                a[k] = v
    deep(init, f.get("initialState") or {})
    out = {"code": c["code"], "id": c["id"]}
    for form in ("verbatim", "upgraded"):
        evs = json.loads(json.dumps(f["events"]))
        st = init if form == "upgraded" else (f.get("initialState") or {})
        if form == "upgraded":
            for i, ev in enumerate(evs):
                o = ops.get(ev["op"])
                if not o:
                    continue
                ref = next((e for s_ in r["depth"]["scenarios"] if s_.get("expect", "ACCEPT") == "ACCEPT" for e in s_["events"] if e["op"] == ev["op"] and e.get("params")), {})
                for k in o.get("params") or {}:
                    if k not in (ev.get("params") or {}) and k in (ref.get("params") or {}):
                        ev.setdefault("params", {})[k] = ref["params"][k]
                for k in list((ev.get("params") or {})):
                    if k not in (o.get("params") or {}):
                        ev["params"].pop(k)
                role = o["actor"]
                pid = next((p for p, a in actors.items() if a.get("role") == role and set(o.get("qualifications") or []) <= set(a.get("qualifications") or [])), None)
                human = not str(o.get("actor", "")).startswith("KEY") and (o.get("automation") or {}).get("act") in ("MANUAL", "APPROVE_THEN_EXECUTE")
                if pid and (o.get("humanAttestation") or o.get("qualifications") or human):
                    if not ev.get("by"):  # keep an attacker-chosen person; fill only when the fixture names none
                        ev["by"] = pid
                    pid = ev["by"]
                cur = execute(r, {"initialState": st, "events": evs[:i], "actors": actors})["state"]
                bind = {p: get(cur, p) for p in (o.get("humanAttestation") or {}).get("bind") or [] if get(cur, p) is not MISSING}
                roles = {(x if isinstance(x, str) else x["key"]): (role if isinstance(x, str) else x.get("role", role)) for x in (o.get("humanAttestation") or {}).get("evidence") or []}
                au = o.get("automation") or {}
                if "APPROVE_THEN_EXECUTE" in (au.get("decide"), au.get("act")) and "approval" not in ev:
                    apr = next((p for p, a in actors.items() if a.get("role") in (o.get("approverRoles") or []) and p != ev.get("by")
                                and set(o.get("approverQualifications") or []) <= set(a.get("qualifications") or [])), None)
                    ev["approval"] = {"by": apr, "value": True}  # the fixture predates the approval rule: supply a valid one
                for k in roles:
                    if form == "upgraded" and k not in (ev.get("attestation") or {}):
                        ev.setdefault("attestation", {})[k] = "ok"  # the fixture predates this sign-off: supply a valid one
                for k, v in list((ev.get("attestation") or {}).items()):
                    if isinstance(v, dict):
                        continue  # already typed by the fixture (attacker's signer and value): keep it exactly
                    who = next((p for p, a in actors.items() if a.get("role") == roles.get(k, role)), pid)
                    ev["attestation"][k] = {"by": who, "value": v == "ok" or v is True, "bind": bind}
        x = execute(r, {"initialState": st, "events": evs, "actors": actors})
        ok = x["rejectedAt"] is not None
        bad += not ok
        out[form] = {"rejected": ok, "at": x["rejectedAt"], "class": x["rejectClass"], "why": x["why"]}
    res.append(out)
    print(f"{c['code']} {c['id']}: verbatim {out['verbatim']['class'] or 'ACCEPTED'} @{out['verbatim']['at']}; upgraded {out['upgraded']['class'] or 'ACCEPTED'} @{out['upgraded']['at']} - {out['upgraded']['why']}")
if "--out" in sys.argv:
    json.dump(res, open(sys.argv[sys.argv.index("--out") + 1], "w"), indent=1)
sys.exit(1 if bad else 0)
