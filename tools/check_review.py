#!/usr/bin/env python3
"""LC-D50 (owner 2026-12-11 live) review-file check. From review round 3 (reviews dated from LC_D50_FROM), a HOLD may
rest only on:
  [REGRESSION]          something an earlier revision of the batch refused is accepted again, or a fixed finding returns;
  [SWEEP:<review file>] the same class as a finding fixed in an earlier round of this batch, found in another op
                        (the cited review must be on the branch under reviews/LC-D36 and be for the same batch);
  [CRITICAL]            a PROTOCOL 11.2 critical failure (fabricated source, missing essential duty, unsafe automation
                        claim, duplicate occupation, failed legal gate); the review must also set "critical": true.
Every other finding goes in "backlogFindings" (declared as a known limitation in the next revision, and fed to the
tools so the class is caught before review); it never holds the batch.
Usage: check_review.py [REVIEW.json ...]   (no args: every reviews/LC-D36/REVIEW-*.json). Exit 1 on any problem."""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LC_D50_FROM = "2026-12-11T10:40:00Z"
TAG = re.compile(r"^\s*\[(REGRESSION|CRITICAL|SWEEP:([^\]]+))\]")


def problems(path):
    d = json.load(open(path))
    if (d.get("timestampUtc") or "") < LC_D50_FROM or int(d.get("reviewRound") or 1) < 3 or d.get("result") != "HOLD":
        return []
    out, b = [], re.search(r"(D\d+)-r(\d+)", str(d.get("batch") or os.path.basename(path)))
    hr = d.get("holdReasons") or []
    if not hr:
        out.append("HOLD with no holdReasons")
    for h in hr:
        t = h if isinstance(h, str) else str(h.get("text") or h.get("tag") or "")
        m = TAG.match(t)
        if not m:
            out.append(f"round {d.get('reviewRound')} hold reason without [REGRESSION]/[SWEEP:file]/[CRITICAL] (LC-D50: put it in backlogFindings): {t[:80]}")
            continue
        if m.group(1) == "CRITICAL" and not d.get("critical"):
            out.append("[CRITICAL] reason but the review does not set critical: true")
        if m.group(2):
            f = os.path.basename(m.group(2).strip())
            p = os.path.join(ROOT, "reviews", "LC-D36", f)
            pb = re.search(r"(D\d+)-r(\d+)", f)
            if not os.path.exists(p) or not b or not pb or pb.group(1) != b.group(1) or int(pb.group(2)) >= int(b.group(2)):
                out.append(f"[SWEEP:{f}] must cite an earlier review of the same batch on the branch")
    return out


def main(argv):
    files = argv or sorted(glob.glob(os.path.join(ROOT, "reviews", "LC-D36", "REVIEW-*.json")))
    bad = 0
    for f in files:
        for p in problems(f):
            bad += 1
            print(f"REVIEW_LD50 {os.path.basename(f)}: {p}")
    print("REVIEW_CHECK_OK" if not bad else f"REVIEW_CHECK_FAIL {bad}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
