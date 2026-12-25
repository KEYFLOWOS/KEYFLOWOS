"""Remap AUDIT-A1-D312-r1 controls to the r2 parameters (A1 said: remap and say so).
r2 added required params: SD11.commitRef, SD16.commitRef, DS14.modelRef, DS21.acceptedCents. Each is filled with the TRUE
value at that point (SD11: the latest SD10 commit; SD16: the commit installed by SD15; DS14: the latest DS13 model;
DS21: the pending DS20 amount when ACCEPTED, else 0), except where the control's own point is the stale redelivery:
A1-SD-20 second SD11 -> c-4f1a (the earlier commit), A1-DS-24 second DS14 -> m-logit-1 (the earlier model).
Nothing else in any fixture is changed. usage: remap_a1.py AUDIT.json OUT_CONTROLS.json"""
import json, sys, copy
STALE = {("A1-SD-20-stale-pipeline-result", "SD11", 1): "c-4f1a", ("A1-DS-24-stale-holdout-score", "DS14", 1): "m-logit-1"}
a = json.load(open(sys.argv[1]))
out = []
for c in a["controls"]:
    f = copy.deepcopy(c["fixture"])
    commit = installed = model = None
    amount = 0
    seen = {}
    changed = []
    for i, e in enumerate(f["events"]):
        op, p = e.get("op"), e.setdefault("params", {}) if e.get("op") in ("SD11", "SD16", "DS14", "DS21") else e.get("params") or {}
        n = seen.get(op, 0); seen[op] = n + 1
        if op == "SD10": commit = p.get("commitRef")
        if op == "SD15": installed = commit
        if op == "DS13": model = p.get("modelRef")
        if op == "DS20": amount = p.get("amountCents", 0)
        key = (c["id"], op, n)
        if op == "SD11" and "commitRef" not in p:
            p["commitRef"] = STALE.get(key, commit); changed.append((i, "commitRef", p["commitRef"]))
        if op == "SD16" and "commitRef" not in p:
            p["commitRef"] = installed; changed.append((i, "commitRef", p["commitRef"]))
        if op == "DS14" and "modelRef" not in p:
            p["modelRef"] = STALE.get(key, model); changed.append((i, "modelRef", p["modelRef"]))
        if op == "DS21" and "acceptedCents" not in p:
            p["acceptedCents"] = amount if p.get("decision") == "ACCEPTED" else 0; changed.append((i, "acceptedCents", p["acceptedCents"]))
        if op in ("SD11", "SD16", "DS14", "DS21") and e.get("params") == {}:
            e.pop("params")
    out.append({"code": c["code"], "id": c["id"], "expect": c["expect"], "rejectAt": c.get("rejectAt"), "r1Outcome": c["outcome"],
                "remapped": changed, "fixture": f})
json.dump(out, open(sys.argv[2], "w"), indent=1)
