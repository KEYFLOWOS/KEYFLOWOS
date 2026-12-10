"""absorption.py - the Living Constitution absorption ledger (owner decision LC-D11).
Every LC-LIBRARY file has exactly one row in constitution/ABSORPTION-LEDGER.jsonl.
usage:
  python3 tools/absorption.py --init <register.json>   create the ledger (deterministic targets; refuses to overwrite)
  python3 tools/absorption.py                          print coverage; exit 1 on any invalid row (CI)
Dispositions:
  PENDING                 not yet read for meaning
  ABSORBED                content now held by master section(s) in `sections`; needs `by` and `reviewedBy` (two-key, reviewer != author, OR under LC-D33: by=Antigravity, reviewedBy=Antigravity-verifier, ownerDecision=LC-D33, chapterRevision, and existing verificationReceipt under constitution/verification/)
  SUPERSEDED              replaced by a newer source named in `supersededBy` (libId or master section); needs `by`
  DUPLICATE               byte-identical to `duplicateOf`
  LINEAGE                 historical only; summarised in chapter C11 (needs `sections`, `by`)
  DRAFTED                 written into a chapter draft by `by` (sections named), awaiting verification/review
  CLAIMED                 a worker holds a lease: `by`, `leaseUntilUtc`"""
import json, os, re, sys, collections, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join(ROOT, "constitution", "ABSORPTION-LEDGER.jsonl")
CH = ["C00", "C01", "C02", "C03", "C04", "C05", "C06", "C07", "C08", "C09", "C10", "C11"]
RULES = [  # first match wins: (regex on path, chapter)
    (r"^(docs/canon/|KEYFLOWOS-STRATEGY|docs/intelligence/0[0-2]-)", "C01"),
    (r"(DECISION-REGISTER|BUILD-MAP|docs/intelligence/0[4-6]|OWNER-QUESTION|RULING)", "C02"),
    (r"^(docs/reconstruction/|docs/development/(KEYFLOWOS_PLATFORM|EXECUTION|V1|INTAKE)|MIGRATION\.md|docs/build-specs/)", "C06"),
    (r"^(AGENTS\.md|CLAUDE\.md|\.agents/|\.github/|docs/development/(agent-memory|AGENT|MULTI)|docs/superpowers/|PROTOCOL\.md|runbooks/)", "C10"),
    (r"^(docs/system-map/0[346]|docs/key|docs/architecture/key-cognition|architecture/memory|docs/key-genome|docs/intelligence/(KEY|research/fictional))", "C04"),
    (r"^(architecture/atlas|.*PeopleWorks|.*ATLAS|.*Atlas|.*ONET|.*Section5[89]|0[1-6]-[a-z-]+\.md$)", "C07"),
    (r"^(architecture/|docs/architecture/|docs/system-map/|docs/neuro-atlas|docs/business-organism|packages/|apps/)", "C05"),
    (r"^(DEPLOYMENT|SECURITY|MAINTENANCE|docs/ops/|docs/audits/|docs/.*AUDIT|FRONTEND_PAGE_AUDIT|KEYFLOWOS-PRODUCT-AUDIT|docs/TESTING|docs/.*DEPLOY|docs/.*SECURITY|scripts/)", "C09"),
    (r"^(docs/intelligence/|docs/rd/|docs/research)", "C08"),
    (r"^(KEYFLOW_BLUEPRINT|KEYFLOW_CRM_SPEC|KEY_10_ROADMAP|README\.md|docs/)", "C03"),
]
def target(row):
    if row["source"] == "repo-branch": return "C11"
    p = row["path"]
    for rx, c in RULES:
        if re.search(rx, p): return c
    return "C11" if row["source"] == "drive" else "C03"
VALID = {"PENDING", "DRAFTED", "ABSORBED", "SUPERSEDED", "DUPLICATE", "LINEAGE", "CLAIMED"}
def load():
    return [json.loads(l) for l in open(LEDGER)] if os.path.exists(LEDGER) else []
def init(reg_path):
    if os.path.exists(LEDGER): sys.exit("ledger exists; refusing to overwrite")
    reg = json.load(open(reg_path)); rows = []
    for f in reg["files"]:
        r = {"libId": f["libId"], "source": f["source"], "path": f["path"], "sha256": f["sha256"], "bytes": f["bytes"],
             "target": None, "disposition": "PENDING"}
        r["target"] = target(r)
        if f.get("duplicateOf"): r.update(disposition="DUPLICATE", duplicateOf=f["duplicateOf"])
        rows.append(r)
    os.makedirs(os.path.dirname(LEDGER), exist_ok=True)
    open(LEDGER, "w").write("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows))
    print("initialised", len(rows))
def _valid_d33_absorption(r):
    rec = r.get("verificationReceipt")
    return (
        r.get("ownerDecision") == "LC-D33"
        and r.get("by") == "Antigravity"
        and r.get("reviewedBy") == "Antigravity-verifier"
        and bool(r.get("sections"))
        and bool(r.get("chapterRevision"))
        and isinstance(rec, str)
        and rec.startswith("constitution/verification/")
        and os.path.isfile(os.path.join(ROOT, rec))
    )
def check():
    rows, errs = load(), []
    ids = [r["libId"] for r in rows]
    if len(ids) != len(set(ids)): errs.append("DUPLICATE_ROW")
    now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for r in rows:
        d = r.get("disposition")
        if d not in VALID: errs.append(f"BAD_DISPOSITION {r['libId']}")
        if r.get("target") not in CH: errs.append(f"BAD_TARGET {r['libId']}")
        if d == "ABSORBED":
            std_two_key = (
                bool(r.get("sections")) and bool(r.get("by")) and bool(r.get("reviewedBy"))
                and r["by"] != r["reviewedBy"]
                and r["reviewedBy"] != "Antigravity-verifier"
            )
            if not (std_two_key or _valid_d33_absorption(r)):
                errs.append(f"ABSORBED_WITHOUT_TWO_KEY {r['libId']}")
        if d == "SUPERSEDED" and not (r.get("supersededBy") and r.get("by")): errs.append(f"SUPERSEDED_WITHOUT_SOURCE {r['libId']}")
        if d == "DUPLICATE" and not r.get("duplicateOf"): errs.append(f"DUPLICATE_WITHOUT_ORIGINAL {r['libId']}")
        if d == "LINEAGE" and not (r.get("sections") and r.get("by")): errs.append(f"LINEAGE_WITHOUT_SECTION {r['libId']}")
        if d == "DRAFTED" and not (r.get("sections") and r.get("by")): errs.append(f"DRAFTED_WITHOUT_SECTION {r['libId']}")
        if d == "CLAIMED" and not (r.get("by") and r.get("leaseUntilUtc")): errs.append(f"CLAIM_WITHOUT_LEASE {r['libId']}")
    by = collections.Counter(r["disposition"] for r in rows)
    done = sum(by[k] for k in ("ABSORBED", "SUPERSEDED", "DUPLICATE", "LINEAGE"))
    tgt = collections.Counter(r["target"] for r in rows)
    print(f"absorption {done}/{len(rows)} absorbed-or-closed, drafted {by['DRAFTED']}, ({100*done/max(1,len(rows)):.1f}%) " + " ".join(f"{k}={v}" for k, v in sorted(by.items())))
    print("by chapter: " + " ".join(f"{c}={tgt[c]}" for c in CH if tgt[c]))
    # LC-D18b: every drafted row gets a full non-author review; drafting may not outrun review. While the unreviewed
    # DRAFTED backlog is above DRAFT_CAP, a commit that raises it (new drafts or re-drafts) fails.
    prev = previous_drafted()
    if by["DRAFTED"] > DRAFT_CAP:
        print(f"WARN DRAFT_BACKLOG {by['DRAFTED']} unreviewed DRAFTED rows (cap {DRAFT_CAP}): review first, no new drafting (LC-D18b)")
        if prev is not None and by["DRAFTED"] > prev:
            errs.append(f"DRAFT_CAP_EXCEEDED backlog rose {prev} -> {by['DRAFTED']} while above the cap of {DRAFT_CAP} (LC-D18b)")
    for e in errs[:20]: print("FAIL", e)
    return 1 if errs else 0


DRAFT_CAP = int(os.environ.get("LC_DRAFT_CAP", "120"))  # about two full review runs


def previous_drafted():
    """DRAFTED count in the parent commit's ledger, or None when there is no parent (or no git)."""
    import subprocess
    try:
        out = subprocess.run(["git", "show", "HEAD~1:constitution/ABSORPTION-LEDGER.jsonl"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    except Exception:
        return None
    return sum(1 for ln in out.splitlines() if ln.strip() and json.loads(ln).get("disposition") == "DRAFTED")
if __name__ == "__main__":
    if len(sys.argv) > 2 and sys.argv[1] == "--init": init(sys.argv[2])
    else: sys.exit(check())
