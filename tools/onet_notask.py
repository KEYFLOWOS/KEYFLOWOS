#!/usr/bin/env python3
"""LC-D66a: the committed list of O*NET 31.0 codes that have zero task statements (scope/ONET-NOTASK-CODES-31.json).
tools/atlas_state.py records an alias only for a code in this list (ALIAS_NOT_NOTASK). Plain code, stdlib only.

  python3 tools/onet_notask.py build --onet DIR    write the list from DIR/occupation_data.csv + task_statements.csv
                                                   (DIR from tools/fetch_onet31.sh; the archive pin is checked there)
  python3 tools/onet_notask.py --check [--onet DIR] CI: shape, order, codeCount, codesSha256 and the archive pin;
                                                   with --onet also rebuild and compare byte for byte
Prints NOTASK_OK / NOTASK_BAD. Exit 0 / 1."""
import csv, hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "scope", "ONET-NOTASK-CODES-31.json")
SCHEMA = "peopleworks.atlas.onet-notask-codes.v1"
CODE = re.compile(r"^\d{2}-\d{4}\.\d{2}$")


def sha_bytes(b):
    return hashlib.sha256(b).hexdigest()


def archive_pin():
    m = re.search(r"^PIN=([0-9a-f]{64})$", open(os.path.join(ROOT, "tools", "fetch_onet31.sh")).read(), re.M)
    return m.group(1) if m else None


def codes_sha(ids):
    return sha_bytes("\n".join(ids).encode())


def build(onet):
    files = {n: os.path.join(onet, n) for n in ("occupation_data.csv", "task_statements.csv")}
    with open(files["occupation_data.csv"], newline="", encoding="utf-8") as f:
        occ = {r["O*NET-SOC Code"]: r["Title"] for r in csv.DictReader(f)}
    with open(files["task_statements.csv"], newline="", encoding="utf-8") as f:
        has_tasks = {r["O*NET-SOC Code"] for r in csv.DictReader(f)}
    ids = sorted(c for c in occ if c not in has_tasks)
    doc = {
        "schema": SCHEMA,
        "decision": "LC-D66a (decisions/CL-OWNER-DECISION-20261222-D66-r1.json)",
        "rule": "Every O*NET-SOC code in occupation_data.csv with no row in task_statements.csv.",
        "source": {"release": "O*NET 31.0", "archive": "db_31_0_csv.zip", "archiveSha256": archive_pin(),
                   "files": {n: sha_bytes(open(p, "rb").read()) for n, p in sorted(files.items())}},
        "generatedBy": "tools/onet_notask.py build --onet <dir from tools/fetch_onet31.sh>",
        "codeCount": len(ids),
        "codesSha256": codes_sha(ids),
        "codes": [{"onetCode": c, "title": occ[c]} for c in ids],
    }
    return json.dumps(doc, indent=1, ensure_ascii=False) + "\n"


def problems(onet=None):
    try:
        raw = open(OUT, encoding="utf-8").read()
        d = json.loads(raw)
    except (OSError, ValueError) as e:
        return [f"unreadable {OUT}: {e}"]
    bad = []
    codes = d.get("codes") if isinstance(d, dict) else None
    if not isinstance(d, dict) or d.get("schema") != SCHEMA or not isinstance(codes, list):
        return ["schema or codes list missing"]
    if any(not isinstance(c, dict) or not isinstance(c.get("onetCode"), str) or not CODE.match(c["onetCode"])
           or not str(c.get("title") or "").strip() for c in codes):
        bad.append("every entry needs an O*NET-SOC onetCode and a title")
        return bad
    ids = [c["onetCode"] for c in codes]
    if ids != sorted(set(ids)):
        bad.append("codes must be sorted and unique")
    if d.get("codeCount") != len(ids):
        bad.append(f"codeCount {d.get('codeCount')} != {len(ids)}")
    if d.get("codesSha256") != codes_sha(ids):
        bad.append("codesSha256 does not match the codes")
    if (d.get("source") or {}).get("archiveSha256") != archive_pin():
        bad.append("source.archiveSha256 is not the pin in tools/fetch_onet31.sh")
    if onet and build(onet) != raw:
        bad.append(f"differs from a rebuild from {onet}")
    return bad


def main(argv):
    onet = argv[argv.index("--onet") + 1] if "--onet" in argv else None
    if argv[:1] == ["build"]:
        if not onet:
            print("usage: onet_notask.py build --onet DIR", file=sys.stderr)
            return 2
        open(OUT, "w", encoding="utf-8").write(build(onet))
    p = problems(onet)
    if p:
        print("NOTASK_BAD\n" + "\n".join(p))
        return 1
    d = json.load(open(OUT, encoding="utf-8"))
    print(f"NOTASK_OK {os.path.relpath(OUT, ROOT)} codes={d['codeCount']} codesSha256={d['codesSha256'][:12]}"
          + (" (rebuilt from O*NET and identical)" if onet else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
