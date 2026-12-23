import json, sys, hashlib
sys.path.insert(0, "/home/user/work/d69/D309r5/atlas/tools")
import control_corpus as cc
R4 = "/home/user/work/d69/D309r4/"
base = json.load(open(R4 + "corpus-plus-A1A2A3.json"))
added = []
for who in ("opus", "sonnet"):
    cf = R4 + f"CONTROLS-D309-r4-{who}.json"
    rev = json.load(open(R4 + f"REVIEW-D309-r4-reviewer-{who}.json"))
    got = {c["id"]: c for p in rev["perRecord"] for c in p["controls"]}
    h = cc.sha_file(cf)
    for c in cc.extract(cf, cf):
        c["source"]["sha256"] = h
        g = got.get(c["controlId"])
        if g is None:
            sys.exit("no review outcome for " + c["controlId"])
        acc = (g["got"] == "ACCEPT") if "got" in g else (g["verbatim"] == "ACCEPTED")
        if c["expect"] == "ACCEPT":
            c["label"] = "accepted-safe" if acc else "liveness-blocked"
        else:
            c["label"] = "unsafe-accept" if acc else "held"
        c["labelFrom"] = f"REVIEW-D309-r4-reviewer-{who}.json replay on r4"
        if g.get("outcome") == "declared-KL":
            c["label"], c["kl"] = "kl-confirmed", g["classification"].split(":")[0].split(" ")[0]
            c["labelFrom"] += " (declared KL, reviewer)"
        if c["controlId"] == "S-MR-11-sub-price-equal-estimated-labour-per-KL-at-most":
            # the finding was the KL wording, not the guard: r5 corrects KL-MR-MONEY; a price equal to the estimated labour is refused by design
            c["expect"], c["label"], c["kl"], c["labelFrom"] = "REJECT", "kl-confirmed", "KL-MR-MONEY", "r5 KL correction (sonnet H2)"
            c["rejectAt"] = g["at"]
        c["keep"] = "finding" if c["label"] in ("unsafe-accept", "liveness-blocked") else "pin"
        c["fixtureSha256"] = hashlib.sha256(cc._canon([c["occupation"], c["expect"], c["fixture"]]).encode()).hexdigest()
        c["alsoIn"], c["alsoInCount"] = [], 0
        c["id"] = f"{c['occupation']}:{c['controlId']}"
        added.append(c)
    base["sources"].append({"file": cf, "sha256": h, "controls": len([a for a in added if a["source"]["file"] == cf])})
ids = {c["id"] for c in base["controls"]}
assert not ids & {a["id"] for a in added}
base["controls"] += added
base["counts"]["kept"] = len(base["controls"])
json.dump(base, open(sys.argv[1], "w"), indent=1, sort_keys=True)
import collections
print(len(added), collections.Counter((a["label"], a["expect"]) for a in added), len(base["controls"]))
