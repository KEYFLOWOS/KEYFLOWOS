"""check_orchestration.py - structural checks on the coordination layer itself. Exit 1 on any failure.
Checks (all plain code, no judgement):
  1. outbox/CL-OUTBOX.json: seq starts at 1, is contiguous and strictly increasing; messageIds unique.
  2. Every outbox entry whose message file is on the branch has the same sha256 and type as that file.
  3. Every Claude message file in messages/ appears in the outbox exactly once (no unlisted sends).
  4. Run logs in runs/Claude parse and carry worker, oneLine and a cursorAfter; no two logs share a start time.
  5. Every owner-decision file in decisions/ names who recorded it and says it was recorded live (never by an unattended run).
  6. Every REVIEW_REQUEST in the outbox older than the stale limit without a matching REVIEW_RESULT/STALL on the
     branch is reported (warning only: peers may answer on Drive before Claude mirrors it).
  8. (LC-D15b) Every owner decision in decisions/ is listed in decisions/ENFORCEMENT.json with enforcedBy paths that
     exist, or principleOnly with a reason. A decision recorded without its code fails CI.
  7. Every OWNER_DIRECTIVE on the branch (from any worker) must have, from each worker it addresses, an ACK with
     inReplyTo = the directive and an outcome (DONE / STARTED / REFUSED). Past deadlineUtc without one: FAIL.
  9. (LC-D28) Every depth freeze ledger in ledgers/ is listed in ledgers/MANIFEST.json (a freeze that is not replayed
     freezes nothing: FAIL), and its freezeId matches its file name (warning). Replay itself enforces the freeze rules.
usage: python3 tools/check_orchestration.py [--strict-stale]"""
import glob, hashlib, json, os, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
errs, warns = [], []

ob = json.load(open(J("outbox", "CL-OUTBOX.json")))
ents = ob.get("entries") or []
seqs = [e["seq"] for e in ents]
if seqs != list(range(1, len(seqs) + 1)):
    errs.append(f"OUTBOX_SEQ not contiguous from 1: {seqs[:3]}...{seqs[-3:]}")
mids = [e["messageId"] for e in ents]
dup = {m for m in mids if mids.count(m) > 1}
if dup:
    errs.append(f"OUTBOX_DUPLICATE_MESSAGE {sorted(dup)}")
byid = {e["messageId"]: e for e in ents}

for f in sorted(glob.glob(J("messages", "MSG-Claude-*.json"))):
    mid = os.path.basename(f)[:-5]
    b = open(f, "rb").read()
    if mid not in byid:
        errs.append(f"MESSAGE_NOT_IN_OUTBOX {mid}")
        continue
    e = byid[mid]
    if e.get("sha256") and e["sha256"] != hashlib.sha256(b).hexdigest():
        errs.append(f"OUTBOX_HASH_MISMATCH {mid}")
    if e.get("type") != json.loads(b).get("type"):
        errs.append(f"OUTBOX_TYPE_MISMATCH {mid}")

starts = {}
for f in sorted(glob.glob(J("runs", "Claude", "*.json"))):
    try:
        d = json.load(open(f))
    except Exception as ex:  # noqa: BLE001
        errs.append(f"RUNLOG_NOT_JSON {os.path.basename(f)}: {ex}")
        continue
    for k in ("worker", "oneLine", "cursorAfter"):
        if k not in d:
            (warns if os.path.basename(f) < "20261208T150000Z" else errs).append(f"RUNLOG_MISSING_{k} {os.path.basename(f)}")
    s = d.get("runStartUtc")
    if s and s in starts:
        errs.append(f"RUNLOG_SAME_START {os.path.basename(f)} and {starts[s]}")
    starts[s] = os.path.basename(f)

enf_path = J("decisions", "ENFORCEMENT.json")
enf = (json.load(open(enf_path)).get("entries") or {}) if os.path.exists(enf_path) else {}
for f in sorted(glob.glob(J("decisions", "*.json"))):
    name = os.path.basename(f)[:-5]
    if name in ("ENFORCEMENT", "OWNER-QUEUE-CLOSED"):
        continue
    x = enf.get(name)
    if not x:
        errs.append(f"DECISION_WITHOUT_ENFORCEMENT {name}: add it to decisions/ENFORCEMENT.json with the code that enforces it")
    else:
        gone = [p for p in x.get("enforcedBy") or [] if not os.path.exists(J(p))]
        if gone:
            errs.append(f"DECISION_ENFORCEMENT_MISSING_FILE {name}: {gone}")
        if not x.get("enforcedBy") and not x.get("principleOnly"):
            errs.append(f"DECISION_WITHOUT_ENFORCEMENT {name}: neither enforcedBy nor principleOnly")
    d = json.load(open(f))
    rb = str(d.get("recordedBy", ""))
    if "live session" not in rb:
        errs.append(f"DECISION_NOT_RECORDED_LIVE {os.path.basename(f)}")

now = datetime.datetime.now(datetime.timezone.utc)
answered = set()
for f in glob.glob(J("messages", "*.json")):
    m = json.load(open(f))
    if m.get("type") in ("REVIEW_RESULT", "STALL") and m.get("inReplyTo"):
        answered.add(m["inReplyTo"])
for e in ents:
    if e.get("type") != "REVIEW_REQUEST" or e["messageId"] in answered:
        continue
    st = e["messageId"].split("-")[2]
    try:
        t = datetime.datetime.strptime(st, "%Y%m%dT%H%M%SZ").replace(tzinfo=datetime.timezone.utc)
    except ValueError:
        continue
    age = (now - t).total_seconds() / 3600
    if age > 3:
        warns.append(f"REVIEW_STALE {e['messageId']} to {e.get('to')} open {age:.1f} h")

acks = {}
for f in glob.glob(J("messages", "*.json")):
    m = json.load(open(f))
    if m.get("type") == "ACK" and m.get("outcome") and m.get("inReplyTo"):
        acks.setdefault(m["inReplyTo"], set()).add(m.get("from"))
for f in sorted(glob.glob(J("messages", "*.json"))):
    m = json.load(open(f))
    if m.get("type") != "OWNER_DIRECTIVE":
        continue
    try:
        dl = datetime.datetime.strptime(m["deadlineUtc"], "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.timezone.utc)
    except (KeyError, ValueError):
        errs.append(f"DIRECTIVE_BAD_DEADLINE {m.get('messageId')}")
        continue
    missing = [w for w in m.get("to", []) if w not in acks.get(m["messageId"], set())]
    if missing and now > dl:
        errs.append(f"DIRECTIVE_UNANSWERED {m['messageId']} by {missing} (deadline {m['deadlineUtc']})")
    elif missing:
        warns.append(f"DIRECTIVE_OPEN {m['messageId']} awaiting {missing} until {m['deadlineUtc']}")

man_files = {e["file"] for e in json.load(open(J("ledgers", "MANIFEST.json"))).get("order") or []}
for f in sorted(glob.glob(J("ledgers", "*.json"))):
    try:
        lg = json.load(open(f))
    except Exception:  # noqa: BLE001
        continue
    if not isinstance(lg, dict) or lg.get("schema") != "peopleworks.atlas.depth-freeze-ledger.v1":
        continue
    fn = os.path.basename(f)
    if fn not in man_files:
        errs.append(f"FREEZE_NOT_IN_MANIFEST {fn}: append it to ledgers/MANIFEST.json and commit the regenerated state")
    if lg.get("freezeId") != fn[:-5]:
        warns.append(f"FREEZE_ID_NOT_FILE_NAME {fn}: freezeId {lg.get('freezeId')}")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from owner_queue import open_questions
for q in open_questions()[0]:
    warns.append(f"OWNER_QUESTION_OPEN {q['messageId']} from {q['from']}: put it to the owner in the next live session (LC-D16d)")

import audit_sampler
_audit_report = audit_sampler.compute_secondary_audit_report(ROOT)
for _le in _audit_report["lockErrors"]:
    errs.append(f"AUDIT_SAMPLER_{_le}")

for w in warns:
    print("WARN", w)
for x in errs:
    print("FAIL", x)
print(
    f"orchestration: {len(errs)} failures, {len(warns)} warnings, outbox seq 1..{len(seqs)}, "
    f"secondarySample={_audit_report['selectedForSecondaryAuditCount']}/{_audit_report['totalUniqueLeanCertified']}"
)
sys.exit(1 if errs or ("--strict-stale" in sys.argv and warns) else 0)
