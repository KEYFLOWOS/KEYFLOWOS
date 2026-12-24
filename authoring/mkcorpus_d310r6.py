"""Build corpus-plus (r6): the atlas CONTROL-CORPUS plus EVERY control of the D310 attack audits (A1-A3) and of both review keys
(r4 and r5 delta), deduplicated by fixture; a control the corpus keep rule would drop is kept as a pin."""
import hashlib, json, os, sys
ATLAS = sys.argv[1]; OUT = sys.argv[2]; AUDITS = sys.argv[3:]
sys.path.insert(0, os.path.join(ATLAS, "tools"))
import control_corpus as cc
base = json.load(open(os.path.join(ATLAS, "corpus", "CONTROL-CORPUS.json")))
seen = {c["fixtureSha256"] for c in base["controls"]}
added = 0
for p in AUDITS:
    h = cc.sha_file(p)
    got = cc.extract(p, p)
    base["sources"].append({"file": p, "sha256": h, "controls": len(got)})
    for c in got:
        c["source"]["sha256"] = h
        if not c["fixture"] or not c["occupation"]:
            continue
        k = hashlib.sha256(cc._canon([c["occupation"], c["expect"], c["fixture"]]).encode()).hexdigest()
        r = cc.keep_reason(c) or "pin"
        if k in seen:
            continue
        seen.add(k)
        c["keep"], c["fixtureSha256"], c["alsoIn"], c["alsoInCount"] = r, k, [], 0
        c["id"] = f"{c['occupation']}:{c['controlId']}"
        base["controls"].append(c); added += 1
base["counts"]["plusD310all"] = added
json.dump(base, open(OUT, "w"), sort_keys=True)
print("added", added, "total", len(base["controls"]))
