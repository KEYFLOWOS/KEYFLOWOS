"""atlas_state.py - deterministic replay of every admission / reversal ledger -> state/ATLAS-STATE.json

Every worker runs this instead of counting by hand, so all three derive identical numbers.
Plain code only: no model judgement anywhere in counting.

usage:  python3 tools/atlas_state.py            # replay, write state/ATLAS-STATE.json, exit 1 on any failed check
        python3 tools/atlas_state.py --check    # replay and compare with the committed state file (CI mode)

Inputs (all committed on this branch):
  ledgers/MANIFEST.json   ordered list of ledger files with sha256 + Drive id (append-only)
  ledgers/*.json          byte-exact copies of the Drive ledgers of record
  scope/CL-SCOPE-*.json   paired-name register (scope v2)
"""
import hashlib, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
sha = lambda b: hashlib.sha256(b).hexdigest()


def load_manifest():
    return json.load(open(P("ledgers", "MANIFEST.json")))


def replay(man):
    base = man["baseline"]
    admitted, history, errors, warnings = {}, [], [], []
    depth = {}  # LC-D14: id -> ledger that depth-certified it (PROTOCOL section 15)
    reversed_ever = {}
    ratified = set((man.get("ratifiedReadmissions") or {}).get("ids") or [])
    count = base["combined"]
    bids = base.get("ids") or {}
    baseline_ids = set(bids.get("canonical") or []) | set(bids.get("globalResolution") or [])
    if base.get("idsAvailable") and len(baseline_ids) != base["combined"]:
        errors.append(f"BASELINE_IDS_DISAGREE: {len(baseline_ids)} ids vs combined {base['combined']}")
    for i, ent in enumerate(man["order"]):
        raw = open(P("ledgers", ent["file"]), "rb").read()
        got = sha(raw)
        if got != ent["sha256"]:
            errors.append(f"HASH_MISMATCH {ent['file']} manifest={ent['sha256'][:12]} file={got[:12]}")
            continue
        d = json.loads(raw)
        adm = [x["id"] for x in d.get("admitted") or []]
        rev = [x["id"] for x in (d.get("reversed") or []) + (d.get("reversals") or [])]
        dup_in = [x for x in adm if x in admitted]
        if ent.get("duplicateOf"):
            # Same admissions recorded twice by two workers (e.g. A006). Count once; verify the sets are identical.
            prev = set(next(h for h in history if h["file"] == ent["duplicateOf"])["admittedIds"])
            if set(adm) != prev:
                errors.append(f"DUPLICATE_LEDGER_DIFFERS {ent['file']} vs {ent['duplicateOf']}")
            history.append({"file": ent["file"], "skippedAsDuplicateOf": ent["duplicateOf"], "admittedIds": adm})
            continue
        if dup_in:
            errors.append(f"DOUBLE_ADMISSION {ent['file']}: {dup_in[:5]}")
        base_dup = [x for x in adm if x in baseline_ids]
        if base_dup:
            errors.append(f"BASELINE_DUPLICATE {ent['file']}: {base_dup[:5]} are baseline records (LC-D16a)")
        missing = [x for x in rev if x not in admitted]
        if missing:
            errors.append(f"REVERSAL_OF_UNADMITTED {ent['file']}: {missing[:5]}")
        for x in d.get("admitted") or []:
            author = x.get("authorWorker")
            rv = ((x.get("keys") or {}).get("independentReview") or {}).get("worker")
            if author and rv and rv == author:
                errors.append(f"SELF_REVIEW {ent['file']}: {x['id']} authored and reviewed by {author}")
            if author and d.get("workerName") == author:
                errors.append(f"SELF_RECORDED {ent['file']}: {x['id']} authored by {author}, recorded by {d.get('workerName')}")
            if x["id"] in reversed_ever and not x.get("readmission") and x["id"] not in ratified:
                errors.append(f"READMISSION_WITHOUT_AUTHORITY {ent['file']}: {x['id']} was reversed in {reversed_ever[x['id']]}")
        before = count
        for x in adm:
            admitted[x] = ent["file"]
        for x in rev:
            admitted.pop(x, None)
            depth.pop(x, None)
            reversed_ever[x] = ent["file"]
        for x in d.get("depthCertified") or []:
            author = x.get("authorWorker")
            rv = ((x.get("keys") or {}).get("depthReview") or {})
            if x["id"] not in admitted and x["id"] not in baseline_ids:
                errors.append(f"DEPTH_OF_UNADMITTED {ent['file']}: {x['id']}")
            elif not author or rv.get("result") != "PASS" or not rv.get("worker"):
                errors.append(f"DEPTH_WITHOUT_REVIEW {ent['file']}: {x['id']}")
            elif rv["worker"] == author:
                errors.append(f"DEPTH_SELF_REVIEW {ent['file']}: {x['id']} by {author}")
            elif d.get("workerName") == author:
                errors.append(f"DEPTH_SELF_RECORDED {ent['file']}: {x['id']} by {author}")
            elif x.get("depthCheck") != "DEPTH_OK":
                errors.append(f"DEPTH_CHECK_NOT_PASSED {ent['file']}: {x['id']}")
            else:
                depth[x["id"]] = ent["file"]
        count = base["combined"] + len(admitted)
        # cross-check the ledger's own declared after-count, wherever it declares one
        b = d.get("baseline") or {}
        declared = (b.get("after") or {}).get("combined") if isinstance(b.get("after"), dict) else None
        if declared is None and isinstance(d.get("after"), dict):
            declared = d["after"].get("combined")
        if declared is not None and declared != count:
            errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says {declared}, replay says {count}")
        history.append({"file": ent["file"], "before": before, "after": count, "admitted": len(adm),
                        "reversed": len(rev), "declaredAfter": declared, "admittedIds": adm})
    return admitted, count, history, errors, warnings, depth


def paired(admitted):
    reg = json.load(open(P("scope", "CL-SCOPE-20261208-V2-r1.json")))["pairedNameRegister"]["entries"]
    cov = [e["id"] for e in reg if e["status"] == "COVERED_VIA_ADMITTED_CANONICAL" or e["onetCode"] in admitted]
    return len(reg), cov


def build():
    man = load_manifest()
    admitted, count, history, errors, warnings, depth = replay(man)
    n_pairs, cov = paired(admitted)
    v1d, v2d = man["denominators"]["v1"], man["denominators"]["v2"]
    onet = sum(1 for k in admitted if not k.startswith("PW-DISC-"))
    state = {
        "schema": "peopleworks.atlas.state.v1",
        "generatedBy": "tools/atlas_state.py (deterministic replay; identical output for every worker)",
        "ledgersReplayed": [h["file"] for h in history],
        "baseline": man["baseline"],
        "admittedSinceBaseline": {"total": len(admitted), "onet": onet, "global": len(admitted) - onet},
        "v1": {"covered": count, "denominator": v1d, "percent": round(100 * count / v1d, 4)},
        "v2_withPairedNames": {"covered": count + len(cov), "denominator": v2d,
                               "percent": round(100 * (count + len(cov)) / v2d, 4),
                               "pairedNamesCovered": len(cov), "pairedNamesPending": n_pairs - len(cov)},
        "v1_depthCertified": {"standard": "LC-D14, PROTOCOL section 15 (counts only depth-certified records)",
                              "covered": len(depth), "denominator": v1d, "percent": round(100 * len(depth) / v1d, 4),
                              "admittedDepthPending": count - len(depth),
                              "note": "baseline records (IDs in the manifest since LC-D16a) earn depth by a re-authored deep dossier; they count once, never twice"},
        "v3_withCatalogues": "NOT_COUNTED (needs D5 delta dossiers + a passing second key)",
        "checks": {"errors": errors, "warnings": warnings, "ok": not errors},
        "history": [{k: v for k, v in h.items() if k != "admittedIds"} for h in history],
        "admittedIds": sorted(admitted),
        "pairedNamesCoveredIds": sorted(cov),
        "depthCertifiedIds": sorted(depth),
        "limits": man["limits"],
    }
    return state


def main():
    state = build()
    out = json.dumps(state, indent=1, ensure_ascii=False) + "\n"
    path = P("state", "ATLAS-STATE.json")
    for e in state["checks"]["errors"]:
        print("ERROR", e)
    if "--check" in sys.argv:
        cur = open(path).read() if os.path.exists(path) else ""
        if cur != out:
            print("STATE_STALE: committed state/ATLAS-STATE.json differs from replay; run tools/atlas_state.py and commit")
            sys.exit(1)
    else:
        open(path, "w").write(out)
    s = state
    print(f"v1 {s['v1']['covered']}/{s['v1']['denominator']} ({s['v1']['percent']}%)  "
          f"v2 {s['v2_withPairedNames']['covered']}/{s['v2_withPairedNames']['denominator']} "
          f"({s['v2_withPairedNames']['percent']}%)  paired {s['v2_withPairedNames']['pairedNamesCovered']}/455  "
          f"depth {s['v1_depthCertified']['covered']}/{s['v1_depthCertified']['denominator']}  "
          f"errors {len(s['checks']['errors'])}")
    sys.exit(0 if s["checks"]["ok"] else 1)


if __name__ == "__main__":
    main()
