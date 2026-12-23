"""Remap reviewer fixtures to r5's AC10 interface (approvedUp/approvedDown computed from the entry being decided) and record how
r5 handles each one; writes the remapped fixtures that batch_d303r5.py replays as N-R5-* / R5-* scenarios."""
import json, sys, copy
sys.path.insert(0, "tools")
from scenario_run import execute, get, MISSING
pay = json.load(open(sys.argv[1])); out = sys.argv[2]; srcs = sys.argv[3:]
recs = {r["occupationId"]: r for r in pay["records"]}
res = []
for src in srcs:
    for c in json.load(open(src)):
        r = recs[c["code"]]
        sc0 = next(s for s in r["depth"]["scenarios"] if s.get("expect", "ACCEPT") == "ACCEPT")
        actors = dict(sc0["actors"]); actors.update(c["fixture"].get("actors") or {})
        init = c["fixture"]["initialState"]; evs = copy.deepcopy(c["fixture"]["events"])
        for i, ev in enumerate(evs):
            if ev.get("op") == "AC10" and "approvedUp" not in (ev.get("params") or {}):
                st = execute(r, {"initialState": init, "events": evs[:i], "actors": actors})["state"]
                a = get(st, "adj.amount"); a = 0 if a is MISSING or not isinstance(a, (int, float)) else a
                a = 0 if (ev.get("params") or {}).get("decision") == "REJECTED" else a
                ev.setdefault("params", {}).update(approvedUp=max(a, 0), approvedDown=max(-a, 0))
        x = execute(r, {"initialState": init, "events": evs, "actors": actors})
        res.append({"code": c["code"], "id": c["id"], "expect": c.get("expect", "REJECT"), "why": c.get("why", ""), "source": src.split("/")[-1],
                    "actors": actors, "initialState": init, "events": evs, "rejectedAt": x["rejectedAt"], "rejectClass": x["rejectClass"],
                    "why_engine": x["why"], "final": {k: get(x["state"], k) for k in ("case.status", "case.outcome", "adj.upSum", "adj.downSum", "alloc.state", "promo.state")
                              if get(x["state"], k) is not MISSING}})
json.dump(res, open(out, "w"), indent=1)
for z in res:
    ok = (z["rejectedAt"] is not None) == (z["expect"] == "REJECT")
    print(("OK  " if ok else "DIFF") , z["id"], z["expect"], z["rejectedAt"], z["rejectClass"], z["why_engine"][:110])
