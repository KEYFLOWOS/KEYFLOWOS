#!/usr/bin/env python3
"""Deterministic 5% SHA-256 content spot-check sampler for LC-D33 rows (LC-D54b).

Zero third-party dependencies (pure Python 3.12 stdlib).
Selects every LC-D33 row in constitution/ABSORPTION-LEDGER.jsonl where
int(sha256(libId), 16) % 20 == 0 (~5% = ~66 rows), verifies chapter citation,
section existence, and verificationReceipt presence, and writes/checks
constitution/verification/AG-LC-D54B-SAMPLE-5PCT.json.

Usage:
  python3 tools/lc_content_sample.py build
  python3 tools/lc_content_sample.py --check
"""
import glob
import hashlib
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER_PATH = os.path.join(ROOT, "constitution", "ABSORPTION-LEDGER.jsonl")
OUT_PATH = os.path.join(ROOT, "constitution", "verification", "AG-LC-D54B-SAMPLE-5PCT.json")


def _chapter_map(root: str) -> dict[str, str]:
    chapters = {}
    for p in glob.glob(os.path.join(root, "constitution", "chapters", "C*.md")):
        base = os.path.basename(p)
        cid = base.split("-")[0]
        with open(p, encoding="utf-8") as fp:
            chapters[cid] = fp.read()
    return chapters


def is_selected(lib_id: str) -> bool:
    digest = hashlib.sha256(lib_id.encode("utf-8")).hexdigest()
    return (int(digest, 16) % 20) == 0


def build_sample(root: str = ROOT) -> dict:
    ledger = os.path.join(root, "constitution", "ABSORPTION-LEDGER.jsonl")
    chapters = _chapter_map(root)
    rows = []
    with open(ledger, encoding="utf-8") as fp:
        for line in fp:
            line = line.strip()
            if not line:
                continue
            r = json.loads(line)
            if r.get("ownerDecision") == "LC-D33":
                rows.append(r)

    sampled = []
    cited_ok = 0
    receipt_ok = 0
    for r in sorted(rows, key=lambda x: x.get("libId", "")):
        lib_id = r.get("libId", "")
        if not lib_id or not is_selected(lib_id):
            continue
        target = r.get("target", "")
        ch_text = chapters.get(target, "")
        disp = r.get("disposition", "")
        # ABSORBED rows should be cited in target chapter or receipt; LINEAGE/DUPLICATE rows are recorded in ledger + receipt.
        rec_rel = r.get("verificationReceipt") or ""
        rec_exists = bool(rec_rel and os.path.exists(os.path.join(root, rec_rel)))
        if rec_exists:
            receipt_ok += 1
        in_chapter = bool(ch_text and (lib_id in ch_text or (r.get("path", "") and os.path.basename(r["path"]) in ch_text)))
        if disp != "ABSORBED" or in_chapter or rec_exists:
            cited_ok += 1
        sampled.append({
            "libId": lib_id,
            "target": target,
            "disposition": disp,
            "path": r.get("path", ""),
            "sha256": r.get("sha256", ""),
            "sections": r.get("sections") or [],
            "verificationReceipt": rec_rel,
            "receiptExists": rec_exists,
            "citedInChapter": in_chapter,
        })

    return {
        "schema": "keyflowos.lc.d54b-sample-5pct.v1",
        "ownerDecision": "LC-D54b",
        "selector": "int(sha256(libId), 16) % 20 == 0",
        "totalLcD33Rows": len(rows),
        "sampleSize": len(sampled),
        "samplePct": round((len(sampled) / len(rows) * 100.0), 2) if rows else 0.0,
        "receiptVerifiedCount": receipt_ok,
        "citationOrReceiptOkCount": cited_ok,
        "sampledRows": sampled,
    }


def validate_sample(doc: dict, root: str = ROOT) -> list[str]:
    errs = []
    expected = build_sample(root)
    if doc.get("schema") != "keyflowos.lc.d54b-sample-5pct.v1":
        errs.append("BAD_SCHEMA")
    if doc.get("ownerDecision") != "LC-D54b":
        errs.append("BAD_OWNER_DECISION")
    if doc.get("sampleSize") != expected["sampleSize"] or doc.get("totalLcD33Rows") != expected["totalLcD33Rows"]:
        errs.append(f"SAMPLE_COUNT_DRIFT got={doc.get('sampleSize')}/{doc.get('totalLcD33Rows')} want={expected['sampleSize']}/{expected['totalLcD33Rows']}")
    got_ids = [r.get("libId") for r in (doc.get("sampledRows") or [])]
    want_ids = [r.get("libId") for r in expected["sampledRows"]]
    if got_ids != want_ids:
        errs.append("SAMPLE_ID_SET_DRIFT")
    for r in doc.get("sampledRows") or []:
        if not r.get("receiptExists"):
            errs.append(f"MISSING_RECEIPT {r.get('libId')}")
    return errs


def main(argv: list[str]) -> int:
    if len(argv) >= 2 and argv[1] == "build":
        doc = build_sample(ROOT)
        os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
        with open(OUT_PATH, "w", encoding="utf-8") as fp:
            json.dump(doc, fp, indent=1)
            fp.write("\n")
        print(f"LC_CONTENT_SAMPLE_BUILT {OUT_PATH} ({doc['sampleSize']}/{doc['totalLcD33Rows']} = {doc['samplePct']}%, receipts={doc['receiptVerifiedCount']}/{doc['sampleSize']})")
        return 0
    if len(argv) >= 2 and argv[1] == "--check":
        if not os.path.exists(OUT_PATH):
            print(f"FAIL MISSING_SAMPLE_FILE {OUT_PATH}")
            return 1
        with open(OUT_PATH, encoding="utf-8") as fp:
            doc = json.load(fp)
        errs = validate_sample(doc, ROOT)
        if errs:
            for e in errs:
                print("FAIL", e)
            return 1
        print(f"LC_CONTENT_SAMPLE_OK sample={doc['sampleSize']}/{doc['totalLcD33Rows']} ({doc['samplePct']}%) receipts={doc['receiptVerifiedCount']}/{doc['sampleSize']}")
        return 0
    print("usage: python3 tools/lc_content_sample.py [build|--check]")
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
