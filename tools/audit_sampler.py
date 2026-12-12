#!/usr/bin/env python3
"""
KEYFLOWOS Deterministic Secondary Audit Sampler & Automated Lease Expiry (EG-007 / LC-D9 / LC-D53b).

Zero-dependency (Python 3.12 stdlib only):
  1. Risk-tiered deterministic sha256(occupationId) secondary-audit sampler:
       - HIGH risk (Tier A, licensing.required == True, or regulated SOC prefix 29-/23-/13-/33-): 20%
       - MEDIUM risk (Tier B): 10%
       - STANDARD risk (Tier C or unspecified): 5%
  2. Automated batch-lock lease expiry validator & monotonic-fencing pruner:
       - Validates locks/BATCH-LOCKS.json schema, timestamps (sinceUtc < expiresUtc), and fencing
         monotonicity (lock.token <= fencing[batch] whenever present).
       - Reports expired leases and optionally prunes them atomically (--prune-expired) while
         strictly preserving the monotonic fencing counter (LC-D22a / N08).

Usage:
  python3 tools/audit_sampler.py --check
  python3 tools/audit_sampler.py --json
  python3 tools/audit_sampler.py --prune-expired
"""
from __future__ import annotations

import datetime
import glob
import hashlib
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FMT = "%Y-%m-%dT%H:%M:%SZ"
REGULATED_SOC_PREFIXES = ("29-", "23-", "13-", "33-")
TIER_RATES = {
    "HIGH": 20,
    "MEDIUM": 10,
    "STANDARD": 5,
}


def now_utc() -> str:
    return datetime.datetime.now(datetime.timezone.utc).strftime(FMT)


def _parse_ts(ts: str) -> datetime.datetime:
    return datetime.datetime.strptime(ts, FMT).replace(tzinfo=datetime.timezone.utc)


def risk_tier_of(occ_id: str, relevance_tier: str | None = None, licensed: bool = False) -> str:
    """Deterministic risk tier classification for secondary audit sampling (LC-D9)."""
    tier = (relevance_tier or "").strip().upper()
    if licensed or tier == "A" or any(str(occ_id).startswith(p) for p in REGULATED_SOC_PREFIXES):
        return "HIGH"
    if tier == "B":
        return "MEDIUM"
    return "STANDARD"


def sample_bucket(occ_id: str) -> int:
    """Deterministic bucket 0..99 derived solely from sha256(occupationId)."""
    digest = hashlib.sha256(str(occ_id).strip().encode("utf-8")).hexdigest()
    return int(digest[:8], 16) % 100


def should_secondary_audit(occ_id: str, relevance_tier: str | None = None, licensed: bool = False) -> dict:
    """Deterministic secondary-audit selection verdict for an occupation id."""
    risk = risk_tier_of(occ_id, relevance_tier=relevance_tier, licensed=licensed)
    rate = TIER_RATES[risk]
    bucket = sample_bucket(occ_id)
    return {
        "occupationId": str(occ_id),
        "riskTier": risk,
        "sampleRatePct": rate,
        "bucket": bucket,
        "selectedForSecondaryAudit": bucket < rate,
    }


def validate_locks(doc: dict, at_utc: str | None = None) -> tuple[list[str], list[str], list[str]]:
    """
    Validate locks/BATCH-LOCKS.json structure, timestamps, and fencing monotonicity.
    Returns (errors, warnings, expired_batch_keys).
    """
    errs: list[str] = []
    warns: list[str] = []
    expired: list[str] = []
    at = at_utc or now_utc()

    if not isinstance(doc, dict):
        return (["LOCK_DOC_NOT_OBJECT"], [], [])

    locks = doc.get("locks")
    fencing = doc.get("fencing") or {}
    if not isinstance(locks, dict):
        return (["LOCK_DOC_MISSING_LOCKS_MAP"], [], [])
    if not isinstance(fencing, dict):
        errs.append("LOCK_DOC_BAD_FENCING_MAP")
        fencing = {}

    for batch, lk in sorted(locks.items()):
        if not isinstance(lk, dict):
            errs.append(f"LOCK_ENTRY_NOT_OBJECT {batch}")
            continue
        since = lk.get("sinceUtc")
        expires = lk.get("expiresUtc")
        if not since or not expires:
            errs.append(f"LOCK_MISSING_TIMESTAMPS {batch}")
            continue
        try:
            ts_since = _parse_ts(str(since))
            ts_exp = _parse_ts(str(expires))
        except ValueError as exc:
            errs.append(f"LOCK_BAD_TIMESTAMP {batch}: {exc}")
            continue
        if ts_exp <= ts_since:
            errs.append(f"LOCK_INVERTED_WINDOW {batch}: sinceUtc={since} >= expiresUtc={expires}")
            continue

        tok = lk.get("token")
        if tok is not None:
            if not isinstance(tok, int) or tok < 1:
                errs.append(f"LOCK_INVALID_TOKEN {batch}: {tok!r}")
            else:
                fence_val = fencing.get(batch)
                if isinstance(fence_val, int) and tok > fence_val:
                    errs.append(f"LOCK_FENCING_REGRESSION {batch}: lock token {tok} > fencing {fence_val}")

        if str(expires) <= at:
            expired.append(batch)
            warns.append(f"LEASE_EXPIRED {batch} holder={lk.get('holder')} session={lk.get('session')} expired={expires}")

    return errs, warns, expired


def prune_expired_locks(lock_file: str, at_utc: str | None = None) -> list[str]:
    """Atomically remove expired lease entries while preserving the monotonic fencing table."""
    if not os.path.exists(lock_file):
        return []
    doc = json.load(open(lock_file, encoding="utf-8"))
    errs, _warns, expired = validate_locks(doc, at_utc=at_utc)
    if errs or not expired:
        return []
    locks = dict(doc.get("locks") or {})
    fencing = dict(doc.get("fencing") or {})
    for batch in expired:
        lk = locks.pop(batch, None)
        if isinstance(lk, dict) and isinstance(lk.get("token"), int):
            fencing[batch] = max(int(fencing.get(batch, 0)), lk["token"])
    doc["locks"] = dict(sorted(locks.items()))
    doc["fencing"] = dict(sorted(fencing.items()))
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(lock_file), prefix=".locks-prune-")
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(doc, indent=1) + "\n")
    os.replace(tmp, lock_file)
    return expired


def compute_secondary_audit_report(root: str = ROOT, at_utc: str | None = None) -> dict:
    """Build deterministic secondary-audit sample report across certified ledgers + lease check."""
    selected = []
    total_checked = 0
    seen: set[str] = set()

    for path in sorted(glob.glob(os.path.join(root, "ledgers", "CL-LEAN-*.json"))):
        try:
            lg = json.load(open(path, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            continue
        for entry in lg.get("leanCertified") or []:
            occ_id = str(entry.get("id") or "").strip()
            if not occ_id or occ_id in seen:
                continue
            seen.add(occ_id)
            total_checked += 1
            verdict = should_secondary_audit(occ_id, relevance_tier=entry.get("relevanceTier"))
            if verdict["selectedForSecondaryAudit"]:
                verdict["ledger"] = os.path.basename(path)
                selected.append(verdict)

    lock_file = os.path.join(root, "locks", "BATCH-LOCKS.json")
    if os.path.exists(lock_file):
        lock_doc = json.load(open(lock_file, encoding="utf-8"))
        lock_errs, lock_warns, expired = validate_locks(lock_doc, at_utc=at_utc)
    else:
        lock_errs, lock_warns, expired = [], [], []

    return {
        "schema": "keyflowos.atlas.audit-sampler.v1",
        "ownerDecision": "LC-D9 / LC-D53b",
        "gapRef": "EG-007",
        "totalUniqueLeanCertified": total_checked,
        "selectedForSecondaryAuditCount": len(selected),
        "selectedSamplePreview": selected[:20],
        "lockErrors": lock_errs,
        "lockWarnings": lock_warns,
        "expiredLeases": expired,
    }


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if "--prune-expired" in args:
        lock_file = os.path.join(ROOT, "locks", "BATCH-LOCKS.json")
        pruned = prune_expired_locks(lock_file)
        print(f"PRUNED_EXPIRED_LEASES: {len(pruned)} {pruned}")
    report = compute_secondary_audit_report(ROOT)
    if "--json" in args:
        print(json.dumps(report, indent=2))
    else:
        for err in report["lockErrors"]:
            print(f"FAIL {err}")
        print(
            f"AUDIT_SAMPLER_OK checked={report['totalUniqueLeanCertified']} "
            f"secondarySample={report['selectedForSecondaryAuditCount']} "
            f"expiredLeases={len(report['expiredLeases'])} errors={len(report['lockErrors'])}"
        )
    return 1 if report["lockErrors"] else 0


if __name__ == "__main__":
    sys.exit(main())
