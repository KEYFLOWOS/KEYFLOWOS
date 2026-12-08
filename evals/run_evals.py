"""run_evals.py - score a legal-gate reviewer before its verdicts count as a second key (PROTOCOL v2 sec 6).

Answer ONLY from evals/blind/legal-gates-dev-v3.jsonl (D8 rebuild; score with --set v3). The v2 blind file is retired. Never open evals/labels/ before your verdicts are submitted:
the labels are the answer key, and reading them voids the calibration.

Two reviewer kinds:
  code   : tools/gatecheck.py (deterministic)                     python3 evals/run_evals.py
  model  : rolling, one blind run per FRESH session (no memory of earlier runs). Append lines to your own file:
           {"id": "...", "sessionId": "<unique per run>", "verdict": "PASS|HOLD"}
           python3 evals/run_evals.py --verdicts CG-CALIBRATION.jsonl --runs 5

Release gate (v2, 2026-12-08):
  - missedHold == 0 in every run (a reversed record passing is the costly failure), AND
  - falseHold <= 10% of PASS cases in every run (an always-HOLD reviewer is as useless as an always-PASS judge), AND
  - k distinct sessionIds; pass^k (every run right) is the reliability figure, not best-of-k.
  Identical repeated answers from ONE session are one run, not k runs.
"""
import argparse, collections, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import gatecheck  # noqa: E402

FALSE_HOLD_MAX = 0.10


def code_verdict(case):
    v = [gatecheck.classify(x["basis"], x["url"], x["note"])[0] for x in case["gates"]]
    return "HOLD" if "HOLD" in v else "PASS"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="dev", choices=["dev", "holdout", "all"])
    ap.add_argument("--verdicts")
    ap.add_argument("--runs", type=int, default=1)
    ap.add_argument("--set", default="v2", choices=["v2", "v3"],
                    help="v2 = original set (code pre-screen health only, retired for calibration by D8); "
                         "v3 = Antigravity's D8 rebuild (AG-EVAL-LEGALGATES-v3), the only set model calibration counts on")
    a = ap.parse_args()
    labels = "legal-gates.jsonl" if a.set == "v2" else "legal-gates-v3.jsonl"
    cases = [json.loads(l) for l in open(os.path.join(ROOT, "evals", "labels", labels))]
    cases = [c for c in cases if (a.split == "all" or c["split"] == a.split) and not c.get("disputed")]
    runs = collections.defaultdict(dict)  # id -> {sessionId: verdict}
    sessions = []
    if a.verdicts:
        for l in open(a.verdicts):
            v = json.loads(l)
            sid = v.get("sessionId")
            if not sid:
                sys.exit("REFUSED: every verdict line needs a sessionId (one fresh session per run)")
            if sid not in sessions:
                sessions.append(sid)
            runs[v["id"]][sid] = v["verdict"]
        sessions = sessions[-a.runs:]
        if len(sessions) < a.runs:
            print(json.dumps({"releaseGate": "INCOMPLETE", "sessionsSoFar": len(sessions), "needed": a.runs}))
            sys.exit(1)
    else:
        sessions = [f"code-{r}" for r in range(a.runs)]
        for c in cases:
            for s in sessions:
                runs[c["id"]][s] = code_verdict(c)
    n_pass = sum(c["expected"] == "PASS" for c in cases) or 1
    per_run = []
    for s in sessions:
        miss = sum(1 for c in cases if c["expected"] == "HOLD" and runs[c["id"]].get(s) != "HOLD")
        fh = sum(1 for c in cases if c["expected"] == "PASS" and runs[c["id"]].get(s) == "HOLD")
        per_run.append({"sessionId": s, "missedHold": miss, "falseHold": fh, "falseHoldRate": round(fh / n_pass, 4)})
    all_ok = sum(1 for c in cases if all(runs[c["id"]].get(s) == c["expected"] for s in sessions))
    first = sum(1 for c in cases if runs[c["id"]].get(sessions[0]) == c["expected"])
    gate = all(r["missedHold"] == 0 and r["falseHoldRate"] <= FALSE_HOLD_MAX for r in per_run)
    res = {"set": a.set, "split": a.split, "runs": len(sessions), "cases": len(cases), "firstTry": round(first / len(cases), 4),
           "passAtAllK": round(all_ok / len(cases), 4), "perRun": per_run,
           "releaseGate": "PASS" if gate else "BLOCKED"}
    print(json.dumps(res))
    sys.exit(0 if gate else 1)


if __name__ == "__main__":
    main()
