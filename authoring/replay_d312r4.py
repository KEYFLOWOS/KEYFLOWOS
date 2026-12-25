"""Replay every earlier control of D312 (A1 remapped to the r2 params, A2, A3, the r3 reviewers' sonnet and opus controls) on the r3
and the r4 payloads, verbatim and upgraded, and report every control whose outcome changed from r3 to r4.
usage: replay_r4.py ATLAS R3_PAYLOAD R4_PAYLOAD OUT.json"""
import json, sys, copy
sys.path.insert(0, sys.argv[1] + "/tools")
from replay_controls import replay
D = "/home/user/work/d69"
P3 = {r["occupationId"]: r for r in json.load(open(sys.argv[2]))["records"]}
P4 = {r["occupationId"]: r for r in json.load(open(sys.argv[3]))["records"]}
rm = {c["id"]: c for c in json.load(open(D + "/D312r2/A1-CONTROLS-REMAPPED-r2.json"))}
srcs = [("A1", c, rm[c["id"]]["fixture"]) for c in json.load(open(D + "/D312r1/AUDIT-A1-D312-r1.json"))["controls"]]
srcs += [("A2", c, c["fixture"]) for c in json.load(open(D + "/D312r2/AUDIT-A2-D312-r2.json"))["controls"]]
srcs += [("A3", c, c["fixture"]) for c in json.load(open(D + "/D312r3/AUDIT-A3-D312-r3.json"))["controls"]]
srcs += [("SONNET", c, c["fixture"]) for c in json.load(open(D + "/D312r3/CONTROLS-D312-r3-sonnet.json"))]
srcs += [("OPUS", c, c["fixture"]) for c in json.load(open(D + "/D312r3/CONTROLS-D312-r3-opus.json"))]
rows = []
for src, c, fx in srcs:
    row = {"id": c["id"], "src": src, "code": c["code"], "expect": c["expect"]}
    for tag, PP in (("r3", P3), ("r4", P4)):
        for form in ("verbatim", "upgraded"):
            x = replay(PP[c["code"]], copy.deepcopy(fx), form)
            row[f"{tag}.{form}"] = "ACCEPT" if x["rejectedAt"] is None else f"REJECT {x['rejectClass']} @{x['rejectedAt']}"
            if tag == "r4":
                row[f"{tag}.{form}.why"] = (x["why"] or "")[:200]
    row["changed"] = any(row[f"r3.{f}"] != row[f"r4.{f}"] for f in ("verbatim", "upgraded"))
    rows.append(row)
json.dump(rows, open(sys.argv[4], "w"), indent=1)
by = {}
for r in rows:
    by.setdefault(r["src"], [0, 0])[0] += 1
    by[r["src"]][1] += r["changed"]
print("controls", len(rows), {k: f"{v[0]} ({v[1]} changed r3->r4)" for k, v in by.items()})
rej_acc = [r for r in rows if r["expect"] == "REJECT" and (r["r4.verbatim"] == "ACCEPT" or r["r4.upgraded"] == "ACCEPT")]
print("REJECT-expected accepted on r4:", len(rej_acc))
for r in rej_acc:
    print("  ", r["src"], r["id"], r["r4.verbatim"], r["r4.upgraded"])
for r in rows:
    if r["changed"]:
        print("CHANGED", r["src"], r["id"], r["expect"], "| r3", r["r3.verbatim"], "/", r["r3.upgraded"], "| r4", r["r4.verbatim"], "/", r["r4.upgraded"],
              "|", r["r4.verbatim.why"][:110])
