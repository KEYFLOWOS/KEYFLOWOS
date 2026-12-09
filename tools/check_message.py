"""check_message.py - validate inter-worker messages (schema + content rules). Exit 1 on any invalid file.
usage: python3 tools/check_message.py MSG-*.json [--files-dir DIR]
With --files-dir, every ref's sha256 is checked against the file of that name in DIR (catches stale or forged refs)."""
import hashlib, json, os, sys
from jsonschema import Draft202012Validator

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V = Draft202012Validator(json.load(open(os.path.join(ROOT, "schemas", "message.schema.json"))))
NEEDS_REFS = {"REVIEW_REQUEST", "REVIEW_RESULT", "ADMISSION", "REVERSAL", "HOLD", "CONFLICT", "SOURCE_DELIVERY"}


def check(path, files_dir=None):
    errs = []
    try:
        m = json.load(open(path))
    except Exception as e:  # noqa: BLE001
        return [f"NOT_JSON: {e}"]
    errs += [f"SCHEMA: {e.message}" for e in V.iter_errors(m)]
    if errs:
        return errs
    t = m["type"]
    if t in NEEDS_REFS and not m["refs"]:
        errs.append("REFS_REQUIRED: this message type must cite file + sha256")
    if t == "REVIEW_RESULT" and "verdict" not in m:
        errs.append("VERDICT_REQUIRED")
    if t in {"REVIEW_RESULT", "HOLD"} and m.get("verdict") in {"HOLD", "MIXED"} and not m.get("reasonCodes"):
        errs.append("REASON_CODES_REQUIRED for HOLD/MIXED")
    if t in {"ADMISSION", "REVERSAL"} and not (m.get("ledgerSequence") and m.get("ids")):
        errs.append("LEDGER_SEQUENCE_AND_IDS_REQUIRED")
    if t == "DECISION_NEEDED" and "Owner" not in m["to"]:
        errs.append("DECISION_NEEDED_MUST_ADDRESS_OWNER")
    if t == "OWNER_DIRECTIVE":
        q = m.get("ownerQuote") or {}
        if not (q.get("verbatim") and q.get("timeLocal") and q.get("heardBy") == m["from"]):
            errs.append("DIRECTIVE_NEEDS_OWNER_QUOTE: verbatim words, local time, heardBy == from (the relay heard it live)")
        if not m.get("deadlineUtc"):
            errs.append("DIRECTIVE_NEEDS_DEADLINE")
        if "Owner" in m["to"] or not m["to"]:
            errs.append("DIRECTIVE_TO_WORKERS_ONLY")
    # LC-D19: a depth dossier goes to peer review only after an independent attack round judged it FIT (<= 3 rounds)
    if t == "REVIEW_REQUEST" and m["timestampUtc"] >= "2026-12-09T03:45:00Z" and any(
            r["file"].startswith("CL-ONET-") and "-D" in r["file"] and not r["file"].endswith(("-receipt.json",)) and "-SRCX-" not in r["file"] for r in m["refs"]):
        ae = m.get("auditEvidence")
        d001 = any(r["file"].startswith("CL-ONET-") and r["file"].split("-")[3:4] == ["D001"] for r in m["refs"])
        if d001 and m["timestampUtc"] >= "2026-12-09T04:25:00Z" and not (ae and ae.get("verdict") == "FIT" and ((ae.get("round") == 4 and ae.get("exception") == "LC-D19d") or (ae.get("round") == 5 and ae.get("exception") == "LC-D19e"))):
            errs.append("D001_NEEDS_LC_D19D_ROUND4: after the owner's LC-D19d decision, D001 goes to review only with a FIT 4th independent attack round (exception LC-D19d)")
        if not ae:
            errs.append("AUDIT_EVIDENCE_REQUIRED: LC-D19 depth batches need auditEvidence {verdict: FIT, round <= 3, file, sha256} from an independent attack round")
        elif ae["verdict"] == "FIT" and ((ae["round"] == 4 and ae.get("exception") == "LC-D19d") or (ae["round"] == 5 and ae.get("exception") == "LC-D19e")):
            # LC-D19d: one 4th round, D001 only
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if bs != {"D001"}:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D19d allows a 4th attack round for D001 only")
        elif ae["verdict"] == "FIT" and ae["round"] > 3:
            errs.append("FIT_AFTER_ROUND_3: LC-D19 allows at most 3 attack rounds; beyond that only an owner exception applies")
        elif ae["verdict"] == "OWNER_EXCEPTION":
            older = {"D002", "D003", "D101", "D102", "D103", "D104", "D105"}
            batches = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if ae.get("exception") != "LC-D19c" or not batches or not batches <= older:
                errs.append("OWNER_EXCEPTION_SCOPE: only LC-D19c covers this, and only for the older batches D002, D003, D101-D105")
    if m.get("outcome") and t != "ACK":
        errs.append("OUTCOME_ONLY_ON_ACK")
    if m.get("outcome") == "REFUSED" and not m.get("reasonCodes"):
        errs.append("REFUSED_NEEDS_REASON_CODES")
    if not os.path.basename(path).startswith(m["messageId"]):
        errs.append("FILENAME_MUST_START_WITH_MESSAGE_ID")
    if files_dir:
        for r in m["refs"]:
            p = os.path.join(files_dir, r["file"])
            if os.path.exists(p) and hashlib.sha256(open(p, "rb").read()).hexdigest() != r["sha256"]:
                errs.append(f"REF_HASH_MISMATCH: {r['file']}")
    return errs


if __name__ == "__main__":
    args = sys.argv[1:]
    fd = None
    if "--files-dir" in args:
        i = args.index("--files-dir"); fd = args[i + 1]; del args[i:i + 2]
    bad = 0
    for p in args:
        e = check(p, fd)
        print(("OK   " if not e else "BAD  ") + p, *e, sep="\n     " if e else "")
        bad += bool(e)
    sys.exit(1 if bad else 0)
