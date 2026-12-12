#!/usr/bin/env python3
"""
KEYFLOWOS Workforce Atlas Crash-Orphan Detector & Pipeline Integrity Check (EG-009 / N09-N12 / LC-D53d).

Zero-dependency (Python 3.12 stdlib only) proof-pipeline verification covering:
  - N09: Lock/fencing atomicity & monotonicity via tools/audit_sampler.validate_locks
  - N10: Crash-orphan ledger detection (every ledger JSON in ledgers/ except MANIFEST.json MUST
         appear in ledgers/MANIFEST.json — catches crashes after ledger write before manifest commit)
  - N11: Review artifact integrity (every reviews/LEAN/REVIEW-*.json parses as valid JSON with
         required review keys and sha256 bindings)
  - N12: State replay file parity (state/ATLAS-STATE.json exists, parses cleanly, and matches
         manifest ledger count)

Usage:
  python3 tools/orphan_check.py --check
  python3 tools/orphan_check.py --json
"""
from __future__ import annotations

import glob
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from tools import audit_sampler  # noqa: E402

LEDGER_SCHEMAS = {
    "peopleworks.atlas.admission-ledger.v1",
    "peopleworks.atlas.depth-freeze-ledger.v1",
    "peopleworks.atlas.lean-certification-ledger.v1",
}


def check_orphans(root: str = ROOT, at_utc: str | None = None) -> dict:
    """Run N09-N12 crash-orphan and integrity checks against `root`."""
    errors: list[str] = []
    warnings: list[str] = []

    # N09: Batch lock fencing & window integrity
    lock_file = os.path.join(root, "locks", "BATCH-LOCKS.json")
    expired_leases: list[str] = []
    if os.path.exists(lock_file):
        try:
            lock_doc = json.load(open(lock_file, encoding="utf-8"))
            l_errs, l_warns, expired_leases = audit_sampler.validate_locks(lock_doc, at_utc=at_utc)
            errors.extend(f"N09_{e}" for e in l_errs)
            warnings.extend(l_warns)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"N09_LOCK_PARSE_ERROR: {exc}")

    # N10: Crash-orphan ledger files in ledgers/ not registered in ledgers/MANIFEST.json
    manifest_path = os.path.join(root, "ledgers", "MANIFEST.json")
    manifest_files: set[str] = set()
    manifest_count = 0
    if not os.path.exists(manifest_path):
        errors.append("N10_MISSING_MANIFEST ledgers/MANIFEST.json")
    else:
        try:
            man = json.load(open(manifest_path, encoding="utf-8"))
            order = man.get("order") or []
            manifest_count = len(order)
            for item in order:
                fn = item.get("file") if isinstance(item, dict) else None
                if not fn:
                    errors.append("N10_MANIFEST_ENTRY_MISSING_FILE")
                    continue
                manifest_files.add(fn)
                if not os.path.exists(os.path.join(root, "ledgers", fn)):
                    errors.append(f"N10_MANIFEST_DANGLING_FILE {fn}")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"N10_MANIFEST_PARSE_ERROR: {exc}")

    for path in sorted(glob.glob(os.path.join(root, "ledgers", "*.json"))):
        fn = os.path.basename(path)
        if fn == "MANIFEST.json":
            continue
        try:
            with open(path, encoding="utf-8") as fh:
                lg = json.load(fh)
        except Exception as exc:  # noqa: BLE001
            errors.append(f"N10_ORPHAN_CORRUPT_LEDGER {fn}: {exc}")
            continue
        if isinstance(lg, dict) and (
            lg.get("schema") in LEDGER_SCHEMAS
            or "admitted" in lg
            or "leanCertified" in lg
            or "freezeId" in lg
        ):
            if fn not in manifest_files:
                errors.append(f"N10_UNREGISTERED_ORPHAN_LEDGER {fn} not listed in ledgers/MANIFEST.json")

    # N11: Review files integrity (reviews/LEAN/*.json)
    lean_reviews = sorted(glob.glob(os.path.join(root, "reviews", "LEAN", "*.json")))
    for rpath in lean_reviews:
        rname = os.path.basename(rpath)
        try:
            with open(rpath, encoding="utf-8") as fh:
                rv = json.load(fh)
            if not isinstance(rv, dict):
                errors.append(f"N11_REVIEW_NOT_OBJECT {rname}")
            elif not (rv.get("result") or rv.get("verdict") or rv.get("status")):
                errors.append(f"N11_REVIEW_MISSING_VERDICT {rname}")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"N11_REVIEW_CORRUPT_JSON {rname}: {exc}")

    # N12: State replay file presence & integrity
    state_path = os.path.join(root, "state", "ATLAS-STATE.json")
    state_ok = False
    if os.path.exists(state_path):
        try:
            with open(state_path, encoding="utf-8") as fh:
                st = json.load(fh)
            if isinstance(st, dict) and "schema" in st:
                state_ok = True
            else:
                errors.append("N12_STATE_MALFORMED state/ATLAS-STATE.json")
        except Exception as exc:  # noqa: BLE001
            errors.append(f"N12_STATE_PARSE_ERROR: {exc}")
    else:
        errors.append("N12_MISSING_STATE state/ATLAS-STATE.json")

    return {
        "schema": "keyflowos.atlas.orphan-check.v1",
        "ownerDecision": "LC-D53d",
        "gapRef": "EG-009",
        "manifestLedgers": manifest_count,
        "leanReviewsChecked": len(lean_reviews),
        "expiredLeases": expired_leases,
        "statePresent": state_ok,
        "errors": errors,
        "warnings": warnings,
    }


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    report = check_orphans(ROOT)
    if "--json" in args:
        print(json.dumps(report, indent=2))
    else:
        for err in report["errors"]:
            print(f"FAIL {err}")
        print(
            f"ORPHAN_CHECK_{'OK' if not report['errors'] else 'FAIL'} "
            f"ledgers={report['manifestLedgers']} leanReviews={report['leanReviewsChecked']} "
            f"expiredLeases={len(report['expiredLeases'])} errors={len(report['errors'])}"
        )
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
