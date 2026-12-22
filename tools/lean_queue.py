#!/usr/bin/env python3
"""LC-D60 (owner 2026-12-14 live): the Claude lane's lean queue, from certified state, not from ledger text.

  python3 tools/lean_queue.py [--n N] [--exclude CODE ...]   next N codes in Claude's lane order
  python3 tools/lean_queue.py --check                        QUEUE_OK, or fails if an uncertified O*NET tier A or B
                                                             code is in nobody's lane and not excluded for v1

The old batch queue (handoff bundle templates/queue.py) skipped every code named anywhere in a ledger, including codes
cited only as precedents in notes, so 110 tier B codes were wrongly treated as done. This queue counts a code as done
only when it is in leanCertifiedIds or depthCertifiedIds of state/ATLAS-STATE.json. Order: heldTierA, tierB (score
order), tierC (score order), per scope/CL-LANE-ALLOCATION-20261214-r1.json."""
import csv, glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load():
    s = json.load(open(os.path.join(ROOT, "state", "ATLAS-STATE.json")))
    # LC-D66a: a no-task code alias-covered by a recording ledger is done too (no lean dossier is written for it)
    done = set(s.get("leanCertifiedIds") or []) | set(s.get("depthCertifiedIds") or []) | set(s.get("aliasCoveredIds") or [])
    revs = sorted(glob.glob(os.path.join(ROOT, "scope", "CL-LANE-ALLOCATION-*-r*.json")),
                  key=lambda f: int(re.search(r"-r(\d+)\.json$", f).group(1)))
    a = json.load(open(revs[-1]))  # newest allocation revision (LC-D65)
    excl = json.load(open(os.path.join(ROOT, "scope", "V1-SCOPE-EXCLUSIONS.json")))["excludedOccupations"]
    rows = [r for r in csv.DictReader(open(os.path.join(ROOT, "research/RP-DOSSIER-PURPOSE/relevance.csv")))
            if r["universe"] == "ONET"]
    return done, a, excl, rows


def queue(done, a, exclude=()):
    nd = a["newDossiers"]["Claude"]
    out = []
    for key in nd.get("order", ["heldTierA", "tierB", "tierC"]):
        out += [c for c in nd.get(key, []) if c not in done and c not in exclude and c not in out]
    return out


def check(done, a, excl, rows):
    nd = a["newDossiers"]["Claude"]
    lane = set(nd["heldTierA"]) | set(nd.get("tierB", [])) | set(nd["tierC"]) | set(nd.get("tierCAll", []))
    orphans = [r["code"] for r in rows if r["tier"] in ("A", "B") and r["code"] not in done
               and r["code"] not in lane and r["code"] not in excl]
    return [f"UNASSIGNED_UNCERTIFIED {c}" for c in orphans]


def main(argv):
    done, a, excl, rows = load()
    if "--check" in argv:
        p = check(done, a, excl, rows)
        print("QUEUE_PROBLEMS\n" + "\n".join(p) if p else "QUEUE_OK")
        return 1 if p else 0
    n = int(argv[argv.index("--n") + 1]) if "--n" in argv else 2
    ex = argv[argv.index("--exclude") + 1:] if "--exclude" in argv else []
    title = {r["code"]: (r["tier"], r["score"], r["title"]) for r in rows}
    for c in queue(done, a, ex)[:n]:
        t = title.get(c, ("?", "?", "?"))
        print(c, t[0], t[1], t[2])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
