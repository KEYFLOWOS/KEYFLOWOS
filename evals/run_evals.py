"""run_evals.py - score a legal-gate reviewer against the golden set before its verdicts count.

Two reviewer kinds:
  code   : tools/gatecheck.py (deterministic)                 python3 evals/run_evals.py
  model  : a worker's own verdicts file, one JSON per line     python3 evals/run_evals.py --verdicts my.jsonl --runs 5
           {"id": "...", "run": 1, "verdict": "PASS|HOLD"}    (the same case answered once per run)

Rules (PROTOCOL v2 sec 6):
  - Dev split is for tuning. The holdout split is scored only at release; never use holdout cases to tune.
  - Release gate: zero missed HOLDs (a reversed record passing is the failure that cost 19 + 20 reversals),
    and pass^k - every one of k runs correct - is the reliability figure, not best-of-k.
  - A record is HOLD if any of its legal gates is HOLD. FLAG counts as PASS-with-note.
"""
import argparse, collections, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import gatecheck  # noqa: E402


def code_verdict(case):
    v = [gatecheck.classify(x["basis"], x["url"], x["note"])[0] for x in case["gates"]]
    return "HOLD" if "HOLD" in v else "PASS"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="dev", choices=["dev", "holdout", "all"])
    ap.add_argument("--verdicts")
    ap.add_argument("--runs", type=int, default=1)
    a = ap.parse_args()
    cases = [json.loads(l) for l in open(os.path.join(ROOT, "evals", "golden-legal-gates.jsonl"))]
    cases = [c for c in cases if (a.split == "all" or c["split"] == a.split) and not c.get("disputed")]
    runs = collections.defaultdict(dict)
    if a.verdicts:
        for l in open(a.verdicts):
            v = json.loads(l); runs[v["id"]][v.get("run", 1)] = v["verdict"]
    else:
        for c in cases:
            for r in range(1, a.runs + 1):
                runs[c["id"]][r] = code_verdict(c)
    tally = collections.Counter(); misses = []
    for c in cases:
        got = [runs[c["id"]].get(r) for r in range(1, a.runs + 1)]
        ok = [x == c["expected"] for x in got]
        tally["cases"] += 1
        tally["first_try_ok"] += ok[0]
        tally["all_k_ok"] += all(ok)
        if c["expected"] == "HOLD" and any(x != "HOLD" for x in got):
            tally["missed_hold"] += 1; misses.append(("MISSED_HOLD", c["id"], c["title"]))
        if c["expected"] == "PASS" and any(x == "HOLD" for x in got):
            tally["false_hold"] += 1; misses.append(("FALSE_HOLD", c["id"], c["title"]))
    n = tally["cases"]
    res = {"split": a.split, "runs": a.runs, "cases": n,
           "firstTry": round(tally["first_try_ok"] / n, 4), "passAtAllK": round(tally["all_k_ok"] / n, 4),
           "missedHold": tally["missed_hold"], "falseHold": tally["false_hold"],
           "releaseGate": "PASS" if tally["missed_hold"] == 0 else "BLOCKED"}
    print(json.dumps(res))
    for m in misses:
        print(*m)
    sys.exit(0 if res["releaseGate"] == "PASS" else 1)


if __name__ == "__main__":
    main()
