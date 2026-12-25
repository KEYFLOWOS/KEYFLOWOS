"""Replay the A1 controls (remapped to r2 params, A1-CONTROLS-REMAPPED-r2.json; r3 adds no params) and the A2 controls
(AUDIT-A2-D312-r2.json, verbatim) on the r3 payload. usage: replay_r3.py ATLAS PAYLOAD OUT.json"""
import json, sys, copy
sys.path.insert(0, sys.argv[1] + "/tools")
from replay_controls import replay
D = "/home/user/work/d69"
P = json.load(open(sys.argv[2])); R = {r["occupationId"]: r for r in P["records"]}
a1 = json.load(open(D + "/D312r1/AUDIT-A1-D312-r1.json"))["controls"]
rm = {c["id"]: c for c in json.load(open(D + "/D312r2/A1-CONTROLS-REMAPPED-r2.json"))}
a2 = json.load(open(D + "/D312r2/AUDIT-A2-D312-r2.json"))["controls"]
rows = []
for src, c in [("A1", c) for c in a1] + [("A2", c) for c in a2]:
    fx = rm[c["id"]]["fixture"] if src == "A1" else c["fixture"]
    exp = c["expect"]
    if c["id"] == "A1-DS-23-swap-deadlocks-approved-use":
        exp = "REJECT"  # r2 design, confirmed by A2's remap
    if c["id"] == "A1-SD-21-early-report-blocks-close":
        exp = "REJECT"  # r3 design (A2-SD-01): a pre-install report never satisfies CLOSED; liveness = report again once installed (upgraded below)
    x = replay(R[c["code"]], copy.deepcopy(fx), "verbatim")
    rej = x["rejectedAt"] is not None
    ok = rej if exp == "REJECT" else not rej
    rows.append({"id": c["id"], "src": src, "expect": exp, "rejectedAt": x["rejectedAt"], "class": x["rejectClass"],
                 "why": (x["why"] or "")[:200], "ok": ok, "declaredRejectAt": c.get("rejectAt")})
# upgraded A1-SD-21: the same events plus a report of the installed revision (installed=true) before the close -> must ACCEPT
c = rm["A1-SD-21-early-report-blocks-close"]; fx = copy.deepcopy(c["fixture"]); ev = fx["events"]
rep = copy.deepcopy(next(e for e in ev if e["op"] == "SD20")); rep["params"]["installed"] = True; rep["at"] = 614.5
ev.insert(len(ev) - 1, rep)
x = replay(R[c["code"]], fx, "verbatim")
rows.append({"id": "A1-SD-21-early-report-blocks-close-UPGRADED-r3 (report again once installed)", "src": "A1+", "expect": "ACCEPT",
             "rejectedAt": x["rejectedAt"], "class": x["rejectClass"], "why": (x["why"] or "")[:200], "ok": x["rejectedAt"] is None, "declaredRejectAt": None})
json.dump(rows, open(sys.argv[3], "w"), indent=1)
bad = [r for r in rows if not r["ok"]]
moved = [r for r in rows if r["ok"] and r["expect"] == "REJECT" and r["declaredRejectAt"] is not None and r["rejectedAt"] != r["declaredRejectAt"]]
print("controls", len(rows), "ok", len(rows) - len(bad), "bad", len(bad))
for r in bad: print("BAD", r)
for r in moved: print("MOVED", r["id"], r["declaredRejectAt"], "->", r["rejectedAt"], r["class"], r["why"][:120])
for r in rows:
    if r["src"] == "A2" and r["id"] in ("A2-SD-01-close-on-not-installed-report", "A2-SD-02-withdraw-approval-under-freeze",
                                        "A2-DS-01-cleaner-explorer-validates-after-handover", "A2-DS-03-no-withdrawal-after-presentation"):
        print("A2", r["id"], r["expect"], r["rejectedAt"], r["class"], r["why"][:160])
