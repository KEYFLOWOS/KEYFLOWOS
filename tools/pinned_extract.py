"""Byte-exact pinned extract of O*NET 31.0 task_statements.csv for the codes in one batch payload.
Output: <batch>-SRCX-r1.csv (header line + the exact source lines, unchanged bytes) and a receipt with
the parent CSV sha256, each line's number and sha256, and the extract's own sha256."""
import sys, json, hashlib, csv, io
PKG = __import__("os").environ.get("ONET_TASKS", "/home/claude/pkg/onet31/sources/onet31_csv/task_statements.csv")
payload, batch, out = sys.argv[1], sys.argv[2], sys.argv[3]
raw = open(PKG, "rb").read()
parent = hashlib.sha256(raw).hexdigest()
assert parent == "4568e14d8db6f05551ad37e056e909b13ebae4a26bcb5ff915bb5f281d582c57", parent
lines = raw.split(b"\n")
recs = list(csv.reader(io.StringIO(raw.decode("utf-8"))))
assert len(recs) == len([l for l in lines if l]), "multiline fields: line != record"
p = json.load(open(payload))
codes = p["exactIdList"]
want = {}
for rec in p["records"]:
    for t in rec["provenance"]["taskRows"]:
        want[t["row"]] = (rec["occupationId"], t["id"])
keep, meta = [lines[0]], []
for n in sorted(want):
    ln = lines[n - 1]                      # row n == physical line n (header is line 1)
    f = next(csv.reader([ln.decode("utf-8")]))
    assert f[0] == want[n][0] and f[2] == want[n][1], (n, f[:3], want[n])
    keep.append(ln)
    meta.append({"line": n, "code": f[0], "taskId": f[2], "lineSha256": hashlib.sha256(ln).hexdigest()})
# every task row of each code in the pinned CSV must be present (membership complete)
allrows = {(r[0], r[2]) for r in recs[1:] if r[0] in codes}
assert allrows == {(m["code"], m["taskId"]) for m in meta}, "membership mismatch"
body = b"\n".join(keep) + b"\n"
open(out, "wb").write(body)
rcpt = {"schema": "peopleworks.atlas.source-extract.v1", "extractOf": batch,
        "parentSource": {"id": "SRC-ONET-DB-31.0", "file": "task_statements.csv", "bytes": len(raw), "sha256": parent,
                         "officialUrl": "https://www.onetcenter.org/dictionary/31.0/csv/task_statements.html"},
        "method": "header line + exact source lines copied byte-for-byte (LF split); line n of source == payload taskRows.row n",
        "codes": codes, "lineCount": len(meta), "lines": meta,
        "extract": {"file": out.split("/")[-1], "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()},
        "verify": "sha256 of each line (without LF) must match a line of the full pinned CSV at the stated line number"}
json.dump(rcpt, open(out[:-4] + "-receipt.json", "w"), indent=1)
print(rcpt["extract"], len(meta))
