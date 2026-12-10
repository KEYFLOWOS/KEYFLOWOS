"""check_message.py - validate inter-worker messages (schema + content rules). Exit 1 on any invalid file.
usage: python3 tools/check_message.py MSG-*.json [--files-dir DIR]
With --files-dir, every ref's sha256 is checked against the file of that name in DIR (catches stale or forged refs)."""
import hashlib, json, os, re, sys
from jsonschema import Draft202012Validator

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import batch_lock  # noqa: E402  LC-D20a

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V = Draft202012Validator(json.load(open(os.path.join(ROOT, "schemas", "message.schema.json"))))
NEEDS_REFS = {"REVIEW_REQUEST", "REVIEW_RESULT", "ADMISSION", "REVERSAL", "HOLD", "CONFLICT", "SOURCE_DELIVERY"}


DEPTH_REF = re.compile(r"^CL-ONET-\d{8}-(D\d{3})-r\d+\.json$")


def depth_batches(refs):
    """{Dxxx: [refs]} for the depth payloads (not receipts, not SRCX extracts) a message cites, plus their receipts/SRCX."""
    out = {}
    for r in refs:
        mm = DEPTH_REF.match(r["file"])
        if mm:
            out.setdefault(mm.group(1), [])
    for r in refs:
        mm = re.match(r"^CL-ONET-\d{8}-(D\d{3})-", r["file"])
        if mm and mm.group(1) in out:
            out[mm.group(1)].append(r)
    return out


def package_errors(m):
    """LC-D20e: one REVIEW_REQUEST may carry several depth batches, each with its own audit evidence. Each batch is
    checked by the unchanged LC-D19 rules as if it were sent alone (its own refs + its own auditEvidence)."""
    errs, byb = [], m["auditEvidenceByBatch"]
    batches = depth_batches(m["refs"])
    if m.get("auditEvidence"):
        errs.append("PACKAGE_EVIDENCE_AMBIGUOUS: use auditEvidenceByBatch or auditEvidence, not both")
    for b in sorted(set(byb) - set(batches)):
        errs.append(f"PACKAGE_EVIDENCE_WITHOUT_BATCH: {b} has audit evidence but no payload ref")
    for b, refs in sorted(batches.items()):
        sub = dict(m, refs=refs)
        sub.pop("auditEvidenceByBatch", None)
        if b in byb:
            sub["auditEvidence"] = byb[b]
        else:
            sub.pop("auditEvidence", None)
        errs += [f"{b}: {e}" for e in d19_errors(sub)]
    return errs


def lock_errors(m):
    """LC-D20a: a REVIEW_REQUEST for a depth batch is refused when, at the message's time, the batch lock is held by a
    session other than the message's lockSession."""
    if m["type"] != "REVIEW_REQUEST":
        return []
    errs = []
    for b in sorted(depth_batches(m["refs"])):
        ok, lk = batch_lock.check(b, m.get("lockSession"), at=m["timestampUtc"])
        if not ok:
            errs.append(f"BATCH_LOCKED_BY_OTHER: {b} is held by {lk['holder']} session {lk['session']} "
                        f"({lk['sinceUtc']} to {lk['expiresUtc']}); this message's lockSession is {m.get('lockSession')!r}")
    return errs


def d19_errors(m):
    """LC-D19/D19c/D19d/D19e audit-evidence rules for one REVIEW_REQUEST (refs + auditEvidence). Unchanged rules;
    LC-D20e packages call this once per batch with that batch's refs and evidence."""
    errs, t = [], m["type"]
    # LC-D19: a depth dossier goes to peer review only after an independent attack round judged it FIT (<= 3 rounds)
    if t == "REVIEW_REQUEST" and m["timestampUtc"] >= "2026-12-09T03:45:00Z" and any(
            r["file"].startswith("CL-ONET-") and "-D" in r["file"] and not r["file"].endswith(("-receipt.json",)) and "-SRCX-" not in r["file"] for r in m["refs"]):
        ae = m.get("auditEvidence")
        d001 = any(r["file"].startswith("CL-ONET-") and r["file"].split("-")[3:4] == ["D001"] for r in m["refs"])
        if d001 and m["timestampUtc"] >= "2026-12-09T04:25:00Z" and not (ae and ae.get("verdict") == "FIT" and ((ae.get("round") == 4 and ae.get("exception") == "LC-D19d") or (ae.get("round") == 5 and ae.get("exception") == "LC-D19e"))) \
                and not (ae and ae.get("verdict") == "OWNER_EXCEPTION" and ae.get("round") == 5 and ae.get("exception") == "LC-D19f") \
                and not (ae and ae.get("verdict") == "OWNER_EXCEPTION" and ae.get("exception") == "LC-D24"):
            errs.append("D001_NEEDS_LC_D19D_ROUND4: after the owner's LC-D19d decision, D001 goes to review only with a FIT 4th independent attack round (exception LC-D19d)")
        if not ae:
            errs.append("AUDIT_EVIDENCE_REQUIRED: LC-D19 depth batches need auditEvidence {verdict: FIT, round <= 3, file, sha256} from an independent attack round")
        elif ae["verdict"] == "FIT" and ((ae["round"] == 4 and ae.get("exception") == "LC-D19d") or (ae["round"] == 5 and ae.get("exception") == "LC-D19e")):
            # LC-D19d: one 4th round, D001 only
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if bs != {"D001"}:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D19d allows a 4th attack round for D001 only")
        elif ae["verdict"] == "FIT" and ae["round"] == 4 and ae.get("exception") == "LC-D24b":
            # LC-D24b (owner 2026-12-09): one last repair and attack round for D107 and D109 only
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if not bs or not bs <= {"D107", "D109"}:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D24b allows a 4th attack round for D107 and D109 only")
        elif ae["verdict"] == "FIT" and ae["round"] == 4 and ae.get("exception") == "LC-D29":
            # LC-D29 (owner 2026-12-09 16:10 AST): one repair and one 4th attack round for D113 only
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if bs != {"D113"}:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D29 allows a 4th attack round for D113 only")
        elif ae["verdict"] == "FIT" and ae["round"] == 5 and ae.get("exception") == "LC-D30":
            # LC-D30 (owner 2026-12-09): D113 repair (990 open to any aide/assistant while open) + one 5th attack round
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if bs != {"D113"}:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D30 allows a 5th attack round for D113 only")
        elif ae["verdict"] == "FIT" and ae["round"] > 3:
            errs.append("FIT_AFTER_ROUND_3: LC-D19 allows at most 3 attack rounds; beyond that only an owner exception applies")
        elif ae["verdict"] == "OWNER_EXCEPTION" and ae.get("exception") == "LC-D24":
            # LC-D24 (owner 2026-12-09): D001, D002, D106, D108, D110 go to review after their last repair, every remaining
            # gap listed; the evidence must name the final audit and list the open findings
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            scope = {"D001", "D002", "D106", "D108", "D110"}
            if m["timestampUtc"] >= "2026-12-09T18:34:00Z":
                scope |= {"D107", "D109"}  # LC-D27 (owner 2026-12-09 14:34 AST): D107, D109 sent with gaps listed after round 4
            if m["timestampUtc"] >= "2026-12-09T20:10:00Z":
                scope |= {"D111", "D112"}  # LC-D29 (owner 2026-12-09 16:10 AST): D111, D112 sent with gaps listed after round 3
            if m["timestampUtc"] >= "2026-12-10T00:44:00Z":
                scope |= {"D113"}  # LC-D32 (owner 2026-12-09 20:44 AST): D113 repaired once (r6), sent with gaps listed
            if m["timestampUtc"] >= "2026-12-10T11:22:00Z":
                scope |= {"D114", "D115"}  # LC-D34 (owner 2026-12-10 07:22 AST): D114, D115 repaired once (r4), sent with gaps listed
                # LC-D34 / LC-D35 (owner 2026-12-10 07:22 AST): revision floors, D114/D115 r4+, D113 r7+
                floors = {"D113": (7, "LC_D35_REVISION"), "D114": (4, "LC_D34_REVISION"), "D115": (4, "LC_D34_REVISION")}
                for r in m["refs"]:
                    parts = r["file"].split("-")
                    if r["file"].startswith("CL-ONET-") and len(parts) > 4 and parts[3] in floors and parts[4][:1] == "r":
                        rev = int("".join(ch for ch in parts[4][1:] if ch.isdigit()) or 0)
                        need, code = floors[parts[3]]
                        if rev < need:
                            errs.append(f"{code}: {parts[3]} is sent under its owner exception only from revision r{need}")
            if not bs or not bs <= scope:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D24 covers D001, D002, D106, D108 and D110 (and D107, D109 from LC-D27) only")
            if not ae.get("openFindings"):
                errs.append("LC_D24_GAPS_NOT_LISTED: an LC-D24 send lists every remaining gap in auditEvidence.openFindings")
        elif ae["verdict"] == "OWNER_EXCEPTION" and ae.get("exception") == "LC-D19g":
            # LC-D19g: D106 split into D106 + D109, sent after its round-3 fixes
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if not bs or not bs <= {"D106", "D109"} or ae.get("round") != 3:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D19g covers D106 and D109 only, after round 3")
        elif ae["verdict"] == "OWNER_EXCEPTION" and ae.get("exception") == "LC-D19f":
            # LC-D19f: D001 goes to review after its round-5 repair, D001 only
            bs = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if bs != {"D001"} or ae.get("round") != 5:
                errs.append("OWNER_EXCEPTION_SCOPE: LC-D19f covers D001 only, after round 5")
        elif ae["verdict"] == "OWNER_EXCEPTION":
            older = {"D002", "D003", "D101", "D102", "D103", "D104", "D105"}
            batches = {r["file"].split("-")[3] for r in m["refs"] if r["file"].startswith("CL-ONET-") and len(r["file"].split("-")) > 3}
            if ae.get("exception") != "LC-D19c" or not batches or not batches <= older:
                errs.append("OWNER_EXCEPTION_SCOPE: only LC-D19c covers this, and only for the older batches D002, D003, D101-D105")
    return errs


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
    if t == "REVIEW_REQUEST" and m.get("auditEvidenceByBatch"):
        errs += package_errors(m)
    else:
        errs += d19_errors(m)
    errs += lock_errors(m)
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
