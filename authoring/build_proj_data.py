"""Rebuild the dossier viewer's data files (data/state.json, records.tsv, batches.tsv) from the branch ledgers + state.
usage: build_proj_data.py <kfcoord> <proj>"""
import json, os, sys, csv
K, P = sys.argv[1], sys.argv[2]
FOLDER = {"Antigravity": "1hlfKhi8BQCUt3deAuLn_9z-S85Iq99A9", "Claude": "1PN8M9XGotmBYFZY3EPdU6QAoKcJ0RbDs", "ChatGPT": "1o39hLSYFSqblgZJLjgcSBroyuCrWGywI"}
st = json.load(open(f"{K}/state/ATLAS-STATE.json"))
man = json.load(open(f"{K}/ledgers/MANIFEST.json"))
pilot = json.load(open(f"{K}/scope/CL-PILOT-DEPTH-PRIORITY-20261208-r1.json"))
prank = {x["code"]: x["rank"] for x in pilot["depthOrder"]}
depth = set(st.get("depthCertifiedIds") or [])
rows, batches = {}, {}
for e in man["order"]:
    if e.get("duplicateOf"):
        continue
    d = json.load(open(f"{K}/ledgers/{e['file']}"))
    led = e["file"].replace("-r1.json", "").replace(".json", "")
    for x in d.get("admitted") or []:
        rv = ((x.get("keys") or {}).get("independentReview") or {}).get("worker", "")
        canon = x.get("canonicalCandidate") or (x["id"] if not x["id"].startswith("PW-DISC-") else "")
        rows[x["id"]] = {"id": x["id"], "title": x.get("title", ""), "status": "ADMITTED", "lane": x.get("lane", ""),
                         "author": x.get("authorWorker", ""), "batch": x.get("authorBatch", ""), "canon": canon,
                         "rel": x.get("semanticRelation", ""), "ledger": led, "reviewer": rv,
                         "readmit": "yes" if x.get("readmission") else "", "ratified": "", "reason": ""}
        b = x.get("authorBatch")
        if b and x.get("authorPayloadSha256"):
            batches[b] = (x.get("authorWorker", ""), FOLDER.get(x.get("authorWorker", ""), ""), x["authorPayloadSha256"])
    for x in (d.get("reversals") or []) + (d.get("reversed") or []):
        if x["id"] in rows:
            rows[x["id"]]["status"] = "REVERSED"
            rows[x["id"]]["reason"] = (x.get("defect") or x.get("reason") or "")[:200].replace("\t", " ").replace("\n", " ")
for r in rows.values():
    r["depth"] = "CERTIFIED" if r["id"] in depth else ("PENDING" if r["status"] == "ADMITTED" else "")
    r["pilotRank"] = str(prank.get(r["canon"] or r["id"], ""))
cols = ["id", "title", "status", "lane", "author", "batch", "canon", "rel", "ledger", "reviewer", "readmit", "ratified", "reason", "depth", "pilotRank"]
with open(f"{P}/data/records.tsv", "w") as f:
    f.write("\t".join(cols) + "\n")
    for r in sorted(rows.values(), key=lambda r: r["title"].lower()):
        f.write("\t".join(str(r[c]).replace("\t", " ") for c in cols) + "\n")
old = {}
if os.path.exists(f"{P}/data/batches.tsv"):
    for l in open(f"{P}/data/batches.tsv").read().strip().split("\n")[1:]:
        b, w, fo, s = l.split("\t"); old[b] = (w, fo, s)
old.update(batches)
with open(f"{P}/data/batches.tsv", "w") as f:
    f.write("batch\tworker\tfolder\tsha256\n")
    for b in sorted(old):
        f.write("\t".join([b, *old[b]]) + "\n")
s = {"v1": st["v1"], "v2": st["v2_withPairedNames"], "depth": st["v1_depthCertified"], "baseline": st["baseline"],
     "admittedSinceBaseline": st["admittedSinceBaseline"], "ledgers": len(st["ledgersReplayed"]),
     "pilot": {"scope": pilot["scopeId"], "occupations": len(pilot["depthOrder"]), "status": pilot["status"]},
     "limits": st["limits"]}
json.dump(s, open(f"{P}/data/state.json", "w"), indent=1)
print(len(rows), sum(r["status"] == "ADMITTED" for r in rows.values()), len(old))
