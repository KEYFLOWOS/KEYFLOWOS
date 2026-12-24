"""Branch corpus + every control of AUDIT-A1/A2/A3-D307 and both review keys' round-2 (D307 r4) and round-3 (D307 r5), round-4 (D307 r6) and round-5 (D307 r7) and round-6 (D307 r8) controls, all kept (no keep filter)."""
import hashlib, json, sys
ATLAS, OUT = sys.argv[1], sys.argv[2]
sys.path.insert(0, ATLAS + "/tools")
import control_corpus as cc
W = "/home/user/work/d69"
SRC = [(f"{W}/D307r1/AUDIT-A1-D307-r1.json", "reviews/attacks/AUDIT-A1-D307-r1.json"),
       (f"{W}/D307r2/AUDIT-A2-D307-r2.json", "reviews/attacks/AUDIT-A2-D307-r2.json"),
       (f"{W}/D307r3/AUDIT-A3-D307-r3.json", "reviews/attacks/AUDIT-A3-D307-r3.json"),
       (f"{W}/D307r4/CONTROLS-D307-r4-opus.json", "reviews/LC-D36/CONTROLS-D307-r4-opus.json"),
       (f"{W}/D307r4/CONTROLS-D307-r4-sonnet.json", "reviews/LC-D36/CONTROLS-D307-r4-sonnet.json"),
       (f"{W}/D307r5/CONTROLS-D307-r5-opus-delta.json", "reviews/LC-D36/CONTROLS-D307-r5-opus-delta.json"),
       (f"{W}/D307r5/CONTROLS-D307-r5-sonnet-delta.json", "reviews/LC-D36/CONTROLS-D307-r5-sonnet-delta.json"),
       (f"{W}/D307r6/CONTROLS-D307-r6-opus-delta.json", "reviews/LC-D36/CONTROLS-D307-r6-opus-delta.json"),
       (f"{W}/D307r6/CONTROLS-D307-r6-sonnet-delta.json", "reviews/LC-D36/CONTROLS-D307-r6-sonnet-delta.json"),
       (f"{W}/D307r7/CONTROLS-D307-r7-opus-delta.json", "reviews/LC-D36/CONTROLS-D307-r7-opus-delta.json"),
       (f"{W}/D307r7/CONTROLS-D307-r7-sonnet-delta.json", "reviews/LC-D36/CONTROLS-D307-r7-sonnet-delta.json"),
       (f"{W}/D307r8/CONTROLS-D307-r8-opus-delta.json", "reviews/LC-D36/CONTROLS-D307-r8-opus-delta.json"),
       (f"{W}/D307r8/CONTROLS-D307-r8-sonnet-delta.json", "reviews/LC-D36/CONTROLS-D307-r8-sonnet-delta.json")]
base = json.load(open(ATLAS + "/corpus/CONTROL-CORPUS.json"))
key = lambda c: hashlib.sha256(cc._canon([c["occupation"], c["expect"], c["fixture"]]).encode()).hexdigest()
seen = {key(c) for c in base["controls"] if c.get("fixture") and c.get("occupation")}
added = 0
for p, rel in SRC:
    h = cc.sha_file(p)
    got = cc.extract(p, rel)
    n = 0
    for c in got:
        c["source"]["sha256"] = h
        if not c["fixture"] or not c["occupation"]:
            continue
        k = key(c)
        if k in seen:
            continue
        seen.add(k)
        c["keep"] = cc.keep_reason(c) or "pin"
        cid = f'{c["occupation"]}:{c["controlId"]}'
        ids = {x.get("id") for x in base["controls"]}
        c["id"] = cid if cid not in ids else f"{cid}@{rel.rsplit('/', 1)[-1]}"
        c.setdefault("alsoIn", []); c.setdefault("alsoInCount", 0)
        base["controls"].append(c); n += 1
    base["sources"].append({"file": rel, "sha256": h, "controls": len(got)})
    added += n
    print(rel, len(got), "extracted", n, "added")
s = json.dumps(base, indent=1, ensure_ascii=False, sort_keys=True) + "\n"
open(OUT, "w").write(s)
print("controls", len(base["controls"]), "added", added, "sha256", hashlib.sha256(s.encode()).hexdigest())
