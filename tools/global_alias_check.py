#!/usr/bin/env python3
"""LC-D55a (owner 2026-12-13 live): deterministic validator for GLOBAL Tier-A alias mappings.

Schema: peopleworks.atlas.global-alias-map.v1
Verifies that:
  1. Every GLOBAL Tier-A label in research/RP-DOSSIER-PURPOSE/relevance.csv (202 labels) appears exactly once.
  2. Each entry's title, canonicalOnetCode, and semanticRelation match research/RP-DOSSIER-PURPOSE/globals.json.
  3. Each entry's canonicalStatus accurately reflects state/ATLAS-STATE.json (leanCertifiedIds / depthCertifiedIds)
     and cites the exact certifying ledger file when certified.
  4. In strict mode (--require-all-certified), every single GLOBAL Tier-A label resolves to a certified canonical O*NET dossier.

Usage:
  python3 tools/global_alias_check.py <alias_map.json> [--require-all-certified]
"""
import csv
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCHEMA = "peopleworks.atlas.global-alias-map.v1"
VALID_STATUSES = {"CERTIFIED_LEAN", "CERTIFIED_DEPTH", "PENDING_CANONICAL"}


def load_reference(root=ROOT):
    rel_path = os.path.join(root, "research", "RP-DOSSIER-PURPOSE", "relevance.csv")
    glob_path = os.path.join(root, "research", "RP-DOSSIER-PURPOSE", "globals.json")
    state_path = os.path.join(root, "state", "ATLAS-STATE.json")
    man_path = os.path.join(root, "ledgers", "MANIFEST.json")

    with open(rel_path, newline="", encoding="utf-8") as f:
        tier_a = {
            r["code"]: r
            for r in csv.DictReader(f)
            if r.get("universe") == "GLOBAL" and r.get("tier") == "A"
        }
    with open(glob_path, encoding="utf-8") as f:
        globals_by_id = {x["id"]: x for x in json.load(f)}
    with open(state_path, encoding="utf-8") as f:
        state = json.load(f)

    # Map certified O*NET id -> certifying ledger file
    lean_ledger = {}
    depth_ledger = {}
    with open(man_path, encoding="utf-8") as f:
        man = json.load(f)
    for ent in man.get("order") or []:
        lf = ent["file"]
        lp = os.path.join(root, "ledgers", lf)
        if not os.path.exists(lp):
            continue
        lg = json.load(open(lp, encoding="utf-8"))
        for lc in lg.get("leanCertified") or []:
            lean_ledger[lc["id"]] = lf
        for dc in lg.get("depthCertified") or []:
            depth_ledger[dc["id"]] = lf

    return tier_a, globals_by_id, state, lean_ledger, depth_ledger


def check_alias_map(doc, root=ROOT, require_all_certified=False):
    errs = []
    if doc.get("schema") != SCHEMA:
        errs.append(f"GLOBAL_ALIAS_BAD_SCHEMA: expected {SCHEMA}, got {doc.get('schema')!r}")
    if doc.get("ownerDecision") != "LC-D55a":
        errs.append("GLOBAL_ALIAS_MISSING_DECISION: ownerDecision must be 'LC-D55a'")

    tier_a, globals_by_id, state, lean_ledger, depth_ledger = load_reference(root)
    lean_ids = set(state.get("leanCertifiedIds") or [])
    depth_ids = set(state.get("depthCertifiedIds") or [])

    aliases = doc.get("aliases")
    if not isinstance(aliases, list):
        return errs + ["GLOBAL_ALIAS_MISSING_LIST: aliases must be a list"]

    seen = set()
    for row in aliases:
        gid = row.get("globalId")
        if not gid:
            errs.append("GLOBAL_ALIAS_MISSING_ID: entry lacks globalId")
            continue
        if gid in seen:
            errs.append(f"GLOBAL_ALIAS_DUPLICATE: {gid}")
            continue
        seen.add(gid)

        if gid not in tier_a:
            errs.append(f"GLOBAL_ALIAS_NOT_TIER_A: {gid} is not a GLOBAL Tier-A row in relevance.csv")
            continue
        gref = globals_by_id.get(gid)
        if not gref:
            errs.append(f"GLOBAL_ALIAS_NOT_IN_GLOBALS: {gid}")
            continue

        if row.get("title") != gref.get("title"):
            errs.append(f"GLOBAL_ALIAS_TITLE_MISMATCH {gid}: {row.get('title')!r} != {gref.get('title')!r}")
        cc = row.get("canonicalOnetCode")
        if cc != gref.get("canonicalCandidate"):
            errs.append(f"GLOBAL_ALIAS_CANONICAL_MISMATCH {gid}: {cc!r} != {gref.get('canonicalCandidate')!r}")
        if row.get("semanticRelation") != gref.get("semanticRelation"):
            errs.append(
                f"GLOBAL_ALIAS_RELATION_MISMATCH {gid}: {row.get('semanticRelation')!r} != {gref.get('semanticRelation')!r}"
            )

        st = row.get("canonicalStatus")
        if st not in VALID_STATUSES:
            errs.append(f"GLOBAL_ALIAS_BAD_STATUS {gid}: {st!r}")
            continue

        expected_st = (
            "CERTIFIED_LEAN"
            if cc in lean_ids
            else ("CERTIFIED_DEPTH" if cc in depth_ids else "PENDING_CANONICAL")
        )
        if st != expected_st:
            errs.append(f"GLOBAL_ALIAS_STATUS_DRIFT {gid} ({cc}): declared {st}, actual {expected_st}")
        if require_all_certified and expected_st == "PENDING_CANONICAL":
            errs.append(f"GLOBAL_ALIAS_UNRESOLVED_CANONICAL {gid}: canonical {cc} is not lean/depth certified")

        if expected_st == "CERTIFIED_LEAN":
            if row.get("canonicalLedger") != lean_ledger.get(cc):
                errs.append(
                    f"GLOBAL_ALIAS_LEDGER_MISMATCH {gid} ({cc}): {row.get('canonicalLedger')!r} != {lean_ledger.get(cc)!r}"
                )
        elif expected_st == "CERTIFIED_DEPTH":
            if row.get("canonicalLedger") != depth_ledger.get(cc):
                errs.append(
                    f"GLOBAL_ALIAS_LEDGER_MISMATCH {gid} ({cc}): {row.get('canonicalLedger')!r} != {depth_ledger.get(cc)!r}"
                )

    missing = sorted(set(tier_a) - seen)
    if missing:
        errs.append(f"GLOBAL_ALIAS_INCOMPLETE: missing {len(missing)} GLOBAL Tier-A labels (first 5: {missing[:5]})")

    counts = doc.get("counts") or {}
    if counts.get("total") != len(aliases):
        errs.append(f"GLOBAL_ALIAS_COUNT_MISMATCH: counts.total={counts.get('total')} != {len(aliases)}")
    return errs


def build_alias_map(out_path, root=ROOT):
    """Deterministically build scope/AG-GLOBAL-TIER-A-ALIASES-*.json from relevance.csv, globals.json, ATLAS-STATE.json."""
    import datetime

    tier_a, globals_by_id, state, lean_ledger, depth_ledger = load_reference(root)
    lean_ids = set(state.get("leanCertifiedIds") or [])
    depth_ids = set(state.get("depthCertifiedIds") or [])

    # Optionally enrich each alias with convertible-component summary from RP-BACKWARD-CONVERSION
    conv_by_occ = {}
    conv_path = os.path.join(root, "research", "RP-BACKWARD-CONVERSION", "CONVERTIBLE-COMPONENTS.json")
    if os.path.exists(conv_path):
        with open(conv_path, encoding="utf-8") as f:
            conv_doc = json.load(f)
        for sc in conv_doc.get("occupationScorecards") or []:
            conv_by_occ[sc["occupationId"]] = sc

    aliases = []
    c_lean = c_depth = c_pend = 0
    for gid in sorted(tier_a.keys()):
        r = tier_a[gid]
        gref = globals_by_id[gid]
        cc = gref["canonicalCandidate"]
        if cc in lean_ids:
            st = "CERTIFIED_LEAN"
            c_lean += 1
            c_ledger = lean_ledger.get(cc)
        elif cc in depth_ids:
            st = "CERTIFIED_DEPTH"
            c_depth += 1
            c_ledger = depth_ledger.get(cc)
        else:
            st = "PENDING_CANONICAL"
            c_pend += 1
            c_ledger = None

        entry = {
            "globalId": gid,
            "title": gref["title"],
            "relevanceTier": "A",
            "relevanceScore": float(r["score"]),
            "canonicalOnetCode": cc,
            "semanticRelation": gref.get("semanticRelation"),
            "canonicalStatus": st,
            "canonicalLedger": c_ledger,
            "sourceLedgers": gref.get("sources") or [],
        }
        if cc in conv_by_occ:
            sc = conv_by_occ[cc]
            entry["inheritedConvertibility"] = {
                "canonicalTitle": sc["title"],
                "convertiblePctAfterTop30": sc["convertiblePctAfterTop30"],
                "topComponents": sc["topComponents"][:5],
            }
        aliases.append(entry)

    doc = {
        "schema": SCHEMA,
        "ownerDecision": "LC-D55a",
        "decisionFile": "decisions/AG-OWNER-DECISION-20261213-D55-r1.json",
        "workerName": "Antigravity",
        "timestampUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "counts": {
            "total": len(aliases),
            "certifiedLean": c_lean,
            "certifiedDepth": c_depth,
            "pendingCanonical": c_pend,
        },
        "aliases": aliases,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(doc, f, indent=1, ensure_ascii=False)
        f.write("\n")
    return doc


def main(argv):
    if argv and argv[0] == "build":
        out_path = argv[1] if len(argv) > 1 else os.path.join(ROOT, "scope", "AG-GLOBAL-TIER-A-ALIASES-20261213-r1.json")
        doc = build_alias_map(out_path)
        c = doc["counts"]
        print(f"BUILT {out_path} total={c['total']} lean={c['certifiedLean']} depth={c['certifiedDepth']} pending={c['pendingCanonical']}")
        argv = [out_path] + [a for a in argv[2:]]

    require_all = "--require-all-certified" in argv
    files = [a for a in argv if a != "--require-all-certified"]
    if not files:
        print("usage: global_alias_check.py [build <out.json>] <alias_map.json> [--require-all-certified]", file=sys.stderr)
        return 2
    rc = 0
    for path in files:
        with open(path, encoding="utf-8") as f:
            doc = json.load(f)
        errs = check_alias_map(doc, require_all_certified=require_all)
        if errs:
            rc = 1
            print(f"GLOBAL_ALIAS_PROBLEMS {path}")
            for e in errs:
                print("  " + e)
        else:
            c = doc.get("counts") or {}
            print(
                f"GLOBAL_ALIAS_OK {path} total={c.get('total')} lean={c.get('certifiedLean')} "
                f"depth={c.get('certifiedDepth')} pending={c.get('pendingCanonical')}"
            )
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
