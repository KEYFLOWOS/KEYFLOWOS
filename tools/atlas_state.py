"""atlas_state.py - deterministic replay of every admission / reversal ledger -> state/ATLAS-STATE.json

Every worker runs this instead of counting by hand, so all three derive identical numbers.
Plain code only: no model judgement anywhere in counting.

usage:  python3 tools/atlas_state.py            # replay, write state/ATLAS-STATE.json, exit 1 on any failed check
        python3 tools/atlas_state.py --check    # replay and compare with the committed state file (CI mode)

Inputs (all committed on this branch):
  ledgers/MANIFEST.json   ordered list of ledger files with sha256 + Drive id (append-only)
  ledgers/*.json          byte-exact copies of the Drive ledgers of record
  scope/CL-SCOPE-*.json   paired-name register (scope v2)

Ledger kinds, told apart by their "schema" field:
  admission / reversal ledgers   admitted[], reversed[]/reversals[], depthCertified[]
  depth freeze ledgers (LC-D28)  peopleworks.atlas.depth-freeze-ledger.v1, schemas/depth-freeze.schema.json.
      A freeze moves IDs out of depthCertifiedIds into depthFrozen; breadth (v1/v2) never moves. It is refused
      whole (nothing frozen) on any failed check. It lifts only when a later depthCertified entry for the same
      ID certifies a newer revision of the frozen batch (higher rN, different payload sha256) with a depth
      reviewer and recorder other than the freezing worker. PROTOCOL section 19.
  alias recording (LC-D66a)      aliasCovered {mapFile, mapSha256, review, codes[]}: a code from scope/ONET-NOTASK-CODES-31.json
      counts in aliasCoveredIds / v1_aliasCovered (never in lean or depth) while its canonical stays lean- or depth-certified.
  paired names (LC-D68b)         a register name counts in v2 when breadth-admitted (old rule), else when its code is in
      leanCertifiedIds, else in aliasCoveredIds; pairedNamesCoveredBy shows which rule counted it. Each name counts once.
"""
import hashlib, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *a: os.path.join(ROOT, *a)
sha = lambda b: hashlib.sha256(b).hexdigest()


FREEZE_SCHEMA = "peopleworks.atlas.depth-freeze-ledger.v1"
HEX64 = re.compile(r"^[0-9a-f]{64}$")


def batch_rev(b):
    """'CL-ONET-20261209-D108-r6' -> ('CL-ONET-20261209-D108', 6); anything else -> (b, None)."""
    m = re.match(r"^(.+)-r(\d+)$", b or "")
    return (m.group(1), int(m.group(2))) if m else (b, None)


def freeze_shape_errors(d):
    """Required fields of schemas/depth-freeze.schema.json, checked in plain code (no jsonschema dependency)."""
    bad = []
    for k in ("freezeId", "workerName", "parentReceiptSha256", "exactIdList", "frozenBatch", "frozenRevision",
              "frozenPayloadSha256", "evidence"):
        if d.get(k) in (None, "", []):
            bad.append(f"missing {k}")
    if d.get("workerName") not in (None, "Claude", "ChatGPT", "Antigravity"):
        bad.append(f"unknown worker {d.get('workerName')}")
    for k in ("parentReceiptSha256", "frozenPayloadSha256"):
        if d.get(k) and not HEX64.match(str(d[k])):
            bad.append(f"{k} is not a sha256")
    ids = d.get("exactIdList") or []
    if len(ids) != len(set(ids)):
        bad.append("duplicate IDs in exactIdList")
    if d.get("exactIdCount") is not None and d["exactIdCount"] != len(ids):
        bad.append(f"exactIdCount {d['exactIdCount']} != {len(ids)}")
    if d.get("frozenBatch") and batch_rev(d["frozenBatch"])[1] != d.get("frozenRevision"):
        bad.append("frozenRevision does not match the rN of frozenBatch")
    ev = d.get("evidence") or []
    if not isinstance(ev, list) or any(not isinstance(e, dict) or not e.get("file") or not HEX64.match(str(e.get("sha256", "")))
                                      for e in ev):
        bad.append("evidence entries need file and sha256")
    return bad


def load_manifest():
    return json.load(open(P("ledgers", "MANIFEST.json")))


LC_D36_FROM = "2026-12-10T12:00:00Z"
# LC-D37 (owner 2026-12-10 ~08:20 AST): D114-r4 held by both LC-D36 reviewers; repair r5 and re-review, r4 never counts
LC_D36_REVISION_FLOOR = {"D114": 9, "D115": 8, "D116": 7}  # LC-D39: D114 r5 held in round 2; r6 on engine v2.16, review round 3; LC-D38c: D115 r4 held in round 1, automatic r5; LC-D43: D115 r5 held in round 2, r6 round 3; LC-D44: D114 r6 held in round 3, r7 round 4; LC-D38c: D116 r4 held in round 1, automatic r5; LC-D45: D115 r6 held in round 3, r7 round 4; LC-D46: D116 r5 held in round 2, r6 round 3; LC-D47: D114 r7 held on minors only, patch r8 + delta recheck; LC-D48: D115 r7 held in round 4, r8 round 5; LC-D49: D116 r6 held in round 3, r7 round 4; LC-D50b: D114 r9 by chained deltas


_SEV = re.compile(r"\((minor|moderate|major|serious|critical|high|medium|low)\b", re.I)

# LC-D51a (owner 2026-12-11 live): attack audits run before the LC-D36 program never recorded the attacker's model.
# Only these audits, pinned by sha256 and present under reviews/attacks, may carry this marker as auditorModel.
UNRECORDED_MODEL = "UNRECORDED (pre-LC-D36 audit)"
PRE_LC_D36_AUDITS = {
    "5ae7a72df36b92f5ff51738bc6361cd70bd6cbeef07cf8f0d947e2bad865279d": "AUDIT-A3-D114-r3.json",
    "54e1b25580644eae577a55ddcd2438b75b6cd0ecbfaa2177bb5e4233833b549b": "AUDIT-A3-D115-r3.json",
    "91f05a04d5ce72333ab70698cdf6e79f3930fb16a5fec8c1995efc3fa009c452": "AUDIT-A3-D116-r3.json",
}


def lc_d51_audit_errors(fname, i, atk):
    if atk.get("auditorModel") != UNRECORDED_MODEL:
        return []
    want = PRE_LC_D36_AUDITS.get(atk.get("sha256"))
    p = os.path.join(ROOT, "reviews", "attacks", want or "-")
    if not want or os.path.basename(str(atk.get("file") or "")) != want or not os.path.exists(p) or sha(open(p, "rb").read()) != atk["sha256"]:
        return [f"LC_D51_UNRECORDED_MODEL {fname}: {i} the unrecorded-model marker is allowed only for the pinned pre-LC-D36 audits on the branch"]
    return []


def lc_d47_delta_errors(fname, i, r, batch=None):
    """LC-D47/LC-D50 (owner 2026-12-10/11 live): the same reviewer stays with a batch and re-checks only the change.
    A key with delta {priorReview, sha256} is valid if the prior review is on the branch under reviews/LC-D36 with that
    sha256, was written by this same session for the same batch (Dnnn) at an earlier revision, is not critical, and its
    own chain of delta links ends at a full review by this same session. (LC-D47's minor-only limit is widened by
    LC-D50a to any non-critical hold.)"""
    errs, seen, cur, rev_now = [], set(), r.get("delta") or {}, None
    m = re.search(r"-(D\d+)-r(\d+)", str(batch or ""))
    want_b, rev_now = (m.group(1), int(m.group(2))) if m else (None, None)
    first = True
    while True:
        fn, want = str(cur.get("priorReview") or ""), cur.get("sha256")
        p = os.path.join(ROOT, "reviews", "LC-D36", os.path.basename(fn))
        if not fn or not want or not os.path.exists(p) or fn in seen:
            return errs + [f"LC_D47_DELTA_PRIOR_MISSING {fname}: {i} delta key needs priorReview on the branch (reviews/LC-D36) and its sha256"]
        seen.add(fn)
        raw = open(p, "rb").read()
        if sha(raw) != want:
            return errs + [f"LC_D47_DELTA_PRIOR_HASH {fname}: {i} {fn} sha256 differs"]
        pr = json.loads(raw)
        if pr.get("reviewerSession") != r.get("session"):
            errs.append(f"LC_D47_DELTA_OTHER_REVIEWER {fname}: {i} only the reviewer who reviewed before may delta-check ({pr.get('reviewerSession')})")
        if first and pr.get("critical") and not r.get("ownerDecision"):
            errs.append(f"LC_D47_DELTA_AFTER_CRITICAL {fname}: {i} a critical hold goes to the owner")
        pb = re.search(r"(D\d+)-r(\d+)", str(pr.get("batch") or fn))
        if want_b and pb and (pb.group(1) != want_b or int(pb.group(2)) >= rev_now):
            errs.append(f"LC_D50_DELTA_OTHER_BATCH {fname}: {i} {fn} is not an earlier revision of {want_b}")
        first = False
        if not pr.get("delta"):
            return errs
        cur = pr["delta"]

# LC-D52d closed depth admission after D117; LC-D68a (owner 2026-12-22 live) reopens it for the Claude lane only, for
# the 14 pilot codes in a committed scope file pinned here by sha256. Any change to that file grants nothing until this
# pin changes under a new owner ruling.
LC_D52_CLOSED_AFTER = "2026-12-12T01:41:20Z"  # CL-ADMIT-20261212-A014-r1 (D117), the last depth ledger under LC-D52d
LC_D68_FROM = "2026-12-22T21:10:00Z"
LC_D68_DECISION = ("decisions", "CL-OWNER-DECISION-20261222-D68-r1.json")
LC_D68_SCOPE = ("scope", "CL-DEPTH-REOPEN-D68-r1.json")
LC_D68_SCOPE_SHA256 = "ffbdfd8af3e1669ad3a83707fb816ce62bb72708f80469bec93e665494c18e8a"


def lc_d68_scope():
    """The pinned LC-D68a scope (batches of codes), or None if the file is missing or altered."""
    try:
        with open(P(*LC_D68_SCOPE), "rb") as f:
            raw = f.read()
    except OSError:
        return None
    if sha(raw) != LC_D68_SCOPE_SHA256:
        return None
    return json.loads(raw)


BATCH_CANON = re.compile(r"((?:CL|CG|AG)-ONET-\d{8})-(D\d{3})-r([1-9]\d*)")  # exact form; matched with fullmatch only


def lc_d68_batch(scope, batch):
    """The scope batch that authorBatch names, or None. A new batch matches CL-ONET-<8 digits>-Dnnn-r<N>; a batch with
    batchBase (D002, the frozen 49-9098.00) matches that exact base at any rN; minRevision is checked by the caller."""
    m = BATCH_CANON.fullmatch(batch) if isinstance(batch, str) else None
    if not scope or not m:
        return None
    for b in scope.get("batches") or []:
        if b.get("batch") != m.group(2):
            continue
        if b.get("batchBase"):
            if f"{m.group(1)}-{m.group(2)}" == b["batchBase"]:
                return b
        elif re.fullmatch(re.escape(scope.get("batchPrefix") or "CL-ONET-") + r"\d{8}", m.group(1)):
            return b
    return None


def lc_d68_gate(fname, d, x):
    """LC-D52d / LC-D68a. An entry is closed if (a) its authorBatch names D118 or later anywhere (unanchored search, as
    before LC-D68), or (b) its ledger is dated after the last D117 ledger and either its authorBatch names any D-batch
    or it is an LC-D36 or Claude-authored entry (so stale numbers, malformed or missing batch names cannot reopen
    depth). A closed entry counts only if its batch is exactly <XX>-ONET-<8 digits>-D<nnn>-r<N> and is a Claude-lane
    LC-D36 entry of a batch in the pinned LC-D68a scope, for a code listed under that batch, at or above its
    minRevision, in a ledger dated at or after the decision, with the decision file on the branch, every review and the
    attack on a claude-* model and no review or recording by another worker. Everything else is refused, whatever
    the lane. Entries that are not closed are untouched (every ledger recorded before LC-D68)."""
    i, b = x.get("id"), x.get("authorBatch")
    bs = b if isinstance(b, str) else ""
    loose = re.search(r"-(D\d+)-r(\d+)", bs)
    ts = d.get("timestampUtc") or ""
    claude_entry = x.get("program") == "LC-D36" or x.get("authorWorker") == "Claude"
    if not ((loose and int(loose.group(1)[1:]) >= 118) or (ts > LC_D52_CLOSED_AFTER and (loose or claude_entry))):
        return []
    m = BATCH_CANON.fullmatch(bs)
    closed = f"LC_D52_DEPTH_CLOSED {fname}: {i} depth admission of occupation dossiers closed after D117; D118+ use the lean format (LC-D52a/d)"
    scope = lc_d68_scope()
    if scope is None:
        return [closed, f"LC_D68_SCOPE_ALTERED {fname}: {i} {'/'.join(LC_D68_SCOPE)} is missing or differs from its pinned sha256"]
    if not m:
        return [closed + f"; authorBatch {b!r} is not exactly <XX>-ONET-<8 digits>-D<nnn>-r<N>"]
    sb = lc_d68_batch(scope, bs)
    if sb is None:
        return [closed + f"; {bs} is not an LC-D68a batch"]
    errs = []
    if ts < LC_D68_FROM:
        errs.append(f"LC_D68_BEFORE_DECISION {fname}: {i} ledger dated before LC-D68a ({LC_D68_FROM})")
    if not os.path.isfile(P(*LC_D68_DECISION)):
        errs.append(f"LC_D68_DECISION_MISSING {fname}: {i} {'/'.join(LC_D68_DECISION)} is not on the branch")
    if d.get("workerName") != "Claude" or x.get("program") != "LC-D36" or x.get("authorWorker") != "Claude":
        errs.append(f"LC_D68_LANE {fname}: {i} LC-D68a reopens depth for the Claude lane only (workerName and authorWorker Claude, program LC-D36)")
    keys = [r for r in ((x.get("keys") or {}).get("depthReviews") or []) if isinstance(r, dict)]
    atk = x.get("attackAudit") if isinstance(x.get("attackAudit"), dict) else {}
    if (x.get("keys") or {}).get("depthReview") or any(not str(r.get("model") or "").startswith("claude-")
            or r.get("worker") not in (None, "Claude") for r in keys) or not str(atk.get("auditorModel") or "").startswith("claude-"):
        errs.append(f"LC_D68_LANE {fname}: {i} every LC-D68a review key and the attack audit run on a claude-* model, by no other worker")
    if i not in [c.get("onetCode") for c in sb.get("codes") or []]:
        errs.append(f"LC_D68_NOT_IN_SCOPE {fname}: {i} is not listed under LC-D68a batch {sb.get('batch')}")
    if sb.get("minRevision") and int(m.group(3)) < sb["minRevision"]:
        errs.append(f"LC_D68_REVISION {fname}: {i} {sb.get('batch')} counts under LC-D68a only from r{sb['minRevision']}")
    return [closed] + errs if errs else []


def lc_d68_breadth_errors(fname, d, x, reversed_ever):
    """LC-D68f (owner 2026-12-22 live): an admitted (breadth) entry in an LC-D68a batch is allowed only for the 7 pilot
    codes in the scope's breadthAdmissions, recorded with that code's depthCertified entry of the same batch in the same
    ledger. A code reversed earlier carries readmission {reversedIn: the reversal the scope names, which must be its
    latest reversal, authority naming LC-D68f}; this overrides those reversals and no other. Lane, batch, code, date and
    revision are checked by lc_d68_gate. Entries outside LC-D68a batches are untouched."""
    scope = lc_d68_scope()
    if scope is None or lc_d68_batch(scope, x.get("authorBatch")) is None:
        return []
    i = x.get("id")
    allowed = {e.get("onetCode"): e for e in scope.get("breadthAdmissions") or []}
    if i not in allowed:
        return [f"LC_D68F_NOT_BREADTH {fname}: {i} LC-D68f admits breadth only for {sorted(allowed)}"]
    errs = []
    if not any(y.get("id") == i and y.get("authorBatch") == x.get("authorBatch") for y in d.get("depthCertified") or []):
        errs.append(f"LC_D68F_BREADTH_WITHOUT_DEPTH {fname}: {i} is admitted only with its depthCertified entry of {x.get('authorBatch')} in the same ledger")
    ra = x.get("readmission")
    if i in reversed_ever:
        last = reversed_ever[i][:-5] if reversed_ever[i].endswith(".json") else reversed_ever[i]
        if not isinstance(ra, dict) or ra.get("reversedIn") != allowed[i].get("reversedIn") or ra.get("reversedIn") != last \
                or "LC-D68f" not in str(ra.get("authority") or ""):
            errs.append(f"LC_D68F_READMISSION {fname}: {i} needs readmission {{reversedIn: {last}, authority naming LC-D68f}}")
    elif ra:
        errs.append(f"LC_D68F_READMISSION {fname}: {i} was never reversed; it carries no readmission")
    return errs


def lc_d36_errors(fname, d, x):
    """LC-D36 (owner 2026-12-10 ~08:00 AST): the all-Claude dossier program. Independence is checked by session id and
    model instead of worker name. A record entry with "program": "LC-D36" must carry authorSession, an attackAudit
    {file, sha256, auditorSession, auditorModel}, and keys.depthReviews: at least two PASS reviews {session, model,
    result, file, sha256}. Every session differs from the author's; no reviewer is the attacker; the two reviewers
    run on different models; the ledger's recorderSession is not the author's. Ledgers dated before LC_D36_FROM may not
    use the program."""
    errs, i = [], x.get("id")
    if (d.get("timestampUtc") or "") < LC_D36_FROM:
        return [f"LC_D36_BEFORE_DECISION {fname}: {i}"]
    au = x.get("authorSession")
    atk = x.get("attackAudit") or {}
    revs = ((x.get("keys") or {}).get("depthReviews")) or []
    rec = d.get("recorderSession")
    if not au or not rec or not atk.get("auditorSession") or not atk.get("sha256") or not atk.get("auditorModel"):
        return [f"LC_D36_FIELDS_MISSING {fname}: {i} needs authorSession, recorderSession and attackAudit with auditorSession, auditorModel, sha256"]
    errs.extend(lc_d51_audit_errors(fname, i, atk))
    if len(revs) < 2 or any(r.get("result") != "PASS" or not r.get("session") or not r.get("model") or not r.get("sha256") for r in revs):
        errs.append(f"LC_D36_REVIEWS {fname}: {i} needs two PASS reviews, each with session, model and sha256")
        return errs
    for r in [r for r in revs if r.get("delta")]:
        errs.extend(lc_d47_delta_errors(fname, i, r, x.get("authorBatch")))
    rs = [r["session"] for r in revs]
    if len(set(rs)) != len(rs):
        errs.append(f"LC_D36_SAME_REVIEWER {fname}: {i}")
    if au in rs or au == atk["auditorSession"]:
        errs.append(f"LC_D36_SELF_REVIEW {fname}: {i} author session {au} attacked or reviewed its own batch")
    if atk["auditorSession"] in rs:
        errs.append(f"LC_D36_ATTACKER_REVIEWED {fname}: {i} the attacker may not hold a review key")
    if len({r["model"] for r in revs}) < 2:
        errs.append(f"LC_D36_SAME_MODEL {fname}: {i} the two reviewers must run on different models")
    if rec == au:
        errs.append(f"LC_D36_SELF_RECORDED {fname}: {i} recorded by its author session")
    # LC-D38c standing rule: review round 1 needs nothing more; round 2 (the one automatic repair after a HOLD) cites the
    # held review and may not follow a critical finding; any later round cites an owner decision file on the branch.
    rr = x.get("reviewRound", 1)
    if rr == 2:
        ph = x.get("priorHold") or {}
        if not ph.get("file") or not ph.get("sha256"):
            errs.append(f"LC_D38_PRIOR_HOLD_MISSING {fname}: {i} review round 2 must cite the held review (priorHold file, sha256)")
        elif ph.get("critical"):
            errs.append(f"LC_D38_CRITICAL_NEEDS_OWNER {fname}: {i} a critical finding goes to the owner, not to an automatic repair")
    elif rr not in (1, 2, 3, 4, 5):  # LC-D50c: repairs run without the owner up to round 5
        od = str(x.get("ownerDecision") or "")
        if not od or not os.path.exists(os.path.join(ROOT, "decisions", od + ".json")):
            errs.append(f"LC_D38_OWNER_DECISION_MISSING {fname}: {i} review round {rr} needs an owner decision recorded on the branch")
    m = re.search(r"-(D\d+)-r(\d+)", str(x.get("authorBatch") or ""))
    errs.extend(lc_d68_gate(fname, d, x))
    if m and m.group(1) in LC_D36_REVISION_FLOOR and int(m.group(2)) < LC_D36_REVISION_FLOOR[m.group(1)]:
        errs.append(f"LC_D37_REVISION {fname}: {i} {m.group(1)} counts under LC-D36 only from r{LC_D36_REVISION_FLOOR[m.group(1)]} (owner decision LC-D37/LC-D38b)")
    return errs


LC_D52_FROM = "2026-12-12T01:30:00Z"


def lean_errors(fname, d, x):
    """LC-D52a (owner 2026-12-12 live): a lean dossier counts once it is LEAN_OK and one independent reviewer passes it.
    Entry: {id, authorSession, payload {file, sha256}, leanCheck "LEAN_OK", review {session, model, result, file,
    sha256}}. The review file lives under reviews/LEAN with that sha256, names the same payload sha256 and reviewer
    session, and says PASS. Reviewer and recorder sessions differ from the author's."""
    i, au, rv, pl = x.get("id"), x.get("authorSession"), x.get("review") or {}, x.get("payload") or {}
    if (d.get("timestampUtc") or "") < LC_D52_FROM:
        return [f"LEAN_BEFORE_DECISION {fname}: {i}"]
    if not au or not d.get("recorderSession") or not pl.get("sha256") or x.get("leanCheck") != "LEAN_OK":
        return [f"LEAN_FIELDS_MISSING {fname}: {i} needs authorSession, recorderSession, payload sha256 and leanCheck LEAN_OK"]
    if rv.get("result") != "PASS" or not rv.get("session") or not rv.get("model"):
        return [f"LEAN_REVIEW {fname}: {i} needs a PASS review with session and model"]
    errs = []
    if rv["session"] == au:
        errs.append(f"LEAN_SELF_REVIEW {fname}: {i}")
    if d.get("recorderSession") == au:
        errs.append(f"LEAN_SELF_RECORDED {fname}: {i}")
    p = os.path.join(ROOT, "reviews", "LEAN", os.path.basename(str(rv.get("file") or "-")))
    if not os.path.exists(p) or sha(open(p, "rb").read()) != rv.get("sha256"):
        errs.append(f"LEAN_REVIEW_FILE {fname}: {i} review file missing from reviews/LEAN or sha256 differs")
    else:
        r = json.loads(open(p, "rb").read())
        if r.get("result") != "PASS" or r.get("reviewerSession") != rv["session"] or (r.get("payload") or {}).get("sha256") != pl["sha256"]:
            errs.append(f"LEAN_REVIEW_MISMATCH {fname}: {i} review file must say PASS by this session for this payload sha256")
    return errs


LC_D66_FROM = "2026-12-22T10:09:00Z"
ALIAS_MAP_SCHEMA = "peopleworks.atlas.onet-allother-alias-map.v1"
NOTASK_FILE = ("scope", "ONET-NOTASK-CODES-31.json")  # tools/onet_notask.py builds it from pinned O*NET 31.0


def same_session(a, b):
    """LC-D66a independence: session ids compare after strip() and casefold(), so case or whitespace cannot pass a
    session off as another."""
    return a.strip().casefold() == b.strip().casefold()


def load_json(path):
    try:
        with open(path, "rb") as f:
            raw = f.read()
        return raw, json.loads(raw)
    except (OSError, ValueError):
        return None, None


def notask_codes():
    """The committed list of O*NET 31.0 codes with zero task statements, or None if it is missing or altered."""
    _, n = load_json(P(*NOTASK_FILE))
    codes = n.get("codes") if isinstance(n, dict) else None
    if not isinstance(codes, list) or not all(isinstance(c, dict) and isinstance(c.get("onetCode"), str) for c in codes):
        return None
    ids = [c["onetCode"] for c in codes]
    if ids != sorted(set(ids)) or n.get("codeCount") != len(ids) or n.get("codesSha256") != sha("\n".join(ids).encode()):
        return None
    return set(ids)


def _str(x):
    return isinstance(x, str) and x.strip() != ""


def alias_block_errors(fname, d, b):
    """LC-D66a (owner 2026-12-22 live): a recording ledger may carry aliasCovered {mapFile, mapSha256, review {session,
    model, result, file, sha256}, codes [{onetCode, canonicalOnetCode, canonicalLedger}]}. The map is a committed file
    whose real path is under scope/, with that sha256, schema ALIAS_MAP_SCHEMA, ownerDecision LC-D66a, a string
    authorSession and status exactly "REVIEWED" (anything else, or none, is ALIAS_MAP_DRAFT); the review file lives
    under reviews/LEAN with that sha256, says PASS by that session and names the map sha256 as payload. Author,
    reviewer and recorder are three different sessions (strip + casefold). Returns (errors, map entries by onetCode);
    any error refuses the whole block."""
    if (d.get("timestampUtc") or "") < LC_D66_FROM:
        return [f"ALIAS_BEFORE_DECISION {fname}"], {}
    rec, mf, ms, rv = d.get("recorderSession"), b.get("mapFile"), b.get("mapSha256"), b.get("review")
    if not _str(rec) or not _str(mf) or not _str(ms) or not isinstance(b.get("codes"), list) or not isinstance(rv, dict):
        return [f"ALIAS_FIELDS_MISSING {fname}: needs string recorderSession, mapFile and mapSha256, a codes list and a review object"], {}
    scope = os.path.realpath(P("scope"))
    p = os.path.realpath(P(mf))
    if not p.startswith(scope + os.sep) or not os.path.isfile(p):
        return [f"ALIAS_MAP_FILE {fname}: {mf} does not resolve to a file under scope/"], {}
    raw, m = load_json(p)
    if raw is None or sha(raw) != ms:
        return [f"ALIAS_MAP_HASH {fname}: {mf} sha256 differs or the file is not JSON"], {}
    if not isinstance(m, dict) or m.get("schema") != ALIAS_MAP_SCHEMA or m.get("ownerDecision") != "LC-D66a" \
            or not _str(m.get("authorSession")) or not isinstance(m.get("aliases"), list):
        return [f"ALIAS_MAP_SHAPE {fname}: map needs schema {ALIAS_MAP_SCHEMA}, ownerDecision LC-D66a, a string authorSession and aliases"], {}
    if m.get("status") != "REVIEWED":
        return [f"ALIAS_MAP_DRAFT {fname}: {mf} status is {str(m.get('status'))[:40]!r}; only a REVIEWED map is recorded"], {}
    au = m["authorSession"]
    if rv.get("result") != "PASS" or not _str(rv.get("session")) or not _str(rv.get("model")):
        return [f"ALIAS_REVIEW {fname}: needs a PASS review with string session and model"], {}
    errs = []
    if same_session(rv["session"], au):
        errs.append(f"ALIAS_SELF_REVIEW {fname}: map author {au} reviewed it")
    if same_session(rec, au):
        errs.append(f"ALIAS_SELF_RECORDED {fname}: map author {au} recorded it")
    if same_session(rec, rv["session"]):
        errs.append(f"ALIAS_RECORDER_IS_REVIEWER {fname}: {rec} reviewed and recorded the map")
    rraw, r = load_json(P("reviews", "LEAN", os.path.basename(str(rv.get("file") or "-"))))
    if rraw is None or sha(rraw) != rv.get("sha256"):
        errs.append(f"ALIAS_REVIEW_FILE {fname}: review file missing from reviews/LEAN, not JSON, or sha256 differs")
    elif not isinstance(r, dict) or r.get("result") != "PASS" or r.get("reviewerSession") != rv["session"] \
            or not isinstance(r.get("payload"), dict) or r["payload"].get("sha256") != ms:
        errs.append(f"ALIAS_REVIEW_MISMATCH {fname}: review file must say PASS by this session for this map sha256")
    entries = {}
    for e in m["aliases"]:
        if not isinstance(e, dict) or not isinstance(e.get("onetCode"), str):
            return errs + [f"ALIAS_MAP_SHAPE {fname}: every map entry needs a string onetCode"], {}
        entries[e["onetCode"]] = e
    return errs, entries


def apply_alias(fname, d, alias, lean, depth, errors):
    """Each code is accepted only if it is a string in the committed no-task list, in the map with the same canonical
    and canonicalLedger, that ledger is the one certifying the canonical (lean or depth) at this point of the replay (an
    audit check at recording time only, not a continuing pin), the code has never been lean- or depth-certified itself
    (M5: a code's own certificate history always wins over an alias), and it is not already alias-covered by an alias
    that still holds. alias = {"codes": id -> {canonical, canonicalLedger, file}, "own": ids ever certified}."""
    alias["own"].update(lean)
    alias["own"].update(depth)
    b = d.get("aliasCovered")
    if b is None:
        return
    if not isinstance(b, dict):
        errors.append(f"ALIAS_FIELDS_MISSING {fname}: aliasCovered must be an object")
        return
    errs, entries = alias_block_errors(fname, d, b)
    if errs:
        errors.extend(errs)
        return
    notask = notask_codes()
    if notask is None:
        errors.append(f"ALIAS_NOTASK_LIST {fname}: {'/'.join(NOTASK_FILE)} is missing or altered (codesSha256); nothing is recorded")
        return
    seen, codes = set(), alias["codes"]
    for x in b["codes"]:
        if not isinstance(x, dict) or not all(_str(x.get(k)) for k in ("onetCode", "canonicalOnetCode", "canonicalLedger")):
            errors.append(f"ALIAS_FIELDS_MISSING {fname}: {str(x)[:60]} needs string onetCode, canonicalOnetCode and canonicalLedger")
            continue
        i, c, cl = x["onetCode"], x["canonicalOnetCode"], x["canonicalLedger"]
        e = entries.get(i)
        if i in seen:
            errors.append(f"ALIAS_DUPLICATE {fname}: {i} listed twice")
        elif i not in notask:
            errors.append(f"ALIAS_NOT_NOTASK {fname}: {i} is not an O*NET 31.0 code with zero task statements")
        elif e is None:
            errors.append(f"ALIAS_NOT_IN_MAP {fname}: {i}")
        elif e.get("canonicalOnetCode") != c or e.get("canonicalLedger") != cl:
            errors.append(f"ALIAS_CANONICAL_MISMATCH {fname}: {i} map says {e.get('canonicalOnetCode')} via {e.get('canonicalLedger')}")
        elif cl not in (lean.get(c), depth.get(c)):
            errors.append(f"ALIAS_CANONICAL_UNCERTIFIED {fname}: {i} canonical {c} is not certified by {cl} at this point")
        elif i in alias["own"]:
            errors.append(f"ALIAS_ALREADY_CERTIFIED {fname}: {i} has its own lean or depth certificate history")
        elif i in codes and (codes[i]["canonical"] in lean or codes[i]["canonical"] in depth):
            errors.append(f"ALIAS_DOUBLE {fname}: {i} already alias-covered in {codes[i]['file']}")
        else:
            codes[i] = {"canonical": c, "canonicalLedger": cl, "file": fname}
        seen.add(i)


def alias_holding(alias, lean, depth):
    """An alias holds while its canonical is certified by any current ledger (lean or depth): a superseding revision
    keeps it; a freeze or reversal that leaves the canonical certified nowhere drops it. A code that has ever been
    lean- or depth-certified itself is never counted as an alias (M5)."""
    own = alias["own"] | set(lean) | set(depth)
    return sorted(i for i, a in alias["codes"].items()
                  if (a["canonical"] in lean or a["canonical"] in depth) and i not in own)


def replay(man, alias=None):
    alias = {"codes": {}, "own": set()} if alias is None else alias  # LC-D66a, filled in place (see apply_alias)
    base = man["baseline"]
    admitted, history, errors, warnings = {}, [], [], []
    lean = {}   # LC-D52a: id -> ledger that lean-certified it
    lean_sha = {}  # LC-D52a: id -> payload sha256 of the certified (latest) revision
    depth = {}  # LC-D14: id -> ledger that depth-certified it (PROTOCOL section 15)
    cert = {}   # id -> who/what certified it: author, batch, payload sha, reviewer, recorder (LC-D28 checks)
    frozen = {}  # LC-D28: id -> the freeze that suspends its depth certificate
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
        if "aliasCovered" in d and (d.get("schema") == FREEZE_SCHEMA or ent.get("duplicateOf")):
            errors.append(f"ALIAS_UNSUPPORTED_LEDGER {ent['file']}: aliasCovered is recorded only in an ordinary ledger, not a freeze or duplicate ledger")
        if d.get("schema") == FREEZE_SCHEMA:
            before_depth = len(depth)
            n = apply_freeze(ent["file"], d, depth, cert, frozen, errors)
            declared_after = d.get("after") if isinstance(d.get("after"), dict) else {}
            if declared_after.get("combined") is not None and declared_after["combined"] != count:
                errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says {declared_after['combined']}, replay says {count}")
            if declared_after.get("depthCertified") is not None and declared_after["depthCertified"] != len(depth):
                errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says depth {declared_after['depthCertified']}, replay says {len(depth)}")
            history.append({"file": ent["file"], "before": count, "after": count, "admitted": 0, "reversed": 0,
                            "declaredAfter": declared_after.get("combined"), "depthFrozen": n,
                            "depthBefore": before_depth, "depthAfter": len(depth), "admittedIds": []})
            continue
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
            if x.get("program") == "LC-D36":
                errors.extend(lc_d36_errors(ent["file"], d, x))
                errors.extend(lc_d68_breadth_errors(ent["file"], d, x, reversed_ever))
                if x["id"] in reversed_ever and not x.get("readmission") and x["id"] not in ratified:
                    errors.append(f"READMISSION_WITHOUT_AUTHORITY {ent['file']}: {x['id']} was reversed in {reversed_ever[x['id']]}")
                continue
            if lc_d68_batch(lc_d68_scope(), x.get("authorBatch")) is not None:
                errors.extend(lc_d68_gate(ent["file"], d, x))  # LC-D68f: a non-LC-D36 entry in an LC-D68a batch is refused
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
        lifted = []
        adm_sha = {x["id"]: x.get("authorPayloadSha256") for x in d.get("admitted") or []}
        for x in d.get("depthCertified") or []:
            author = x.get("authorWorker")
            rv = ((x.get("keys") or {}).get("depthReview") or {})
            if x["id"] not in admitted and x["id"] not in baseline_ids:
                errors.append(f"DEPTH_OF_UNADMITTED {ent['file']}: {x['id']}")
            elif x.get("program") == "LC-D36" and lc_d36_errors(ent["file"], d, x):
                errors.extend(lc_d36_errors(ent["file"], d, x))
            elif x.get("program") != "LC-D36" and lc_d68_gate(ent["file"], d, x):
                errors.extend(lc_d68_gate(ent["file"], d, x))
            elif x.get("program") != "LC-D36" and (not author or rv.get("result") != "PASS" or not rv.get("worker")):
                errors.append(f"DEPTH_WITHOUT_REVIEW {ent['file']}: {x['id']}")
            elif x.get("program") != "LC-D36" and rv["worker"] == author:
                errors.append(f"DEPTH_SELF_REVIEW {ent['file']}: {x['id']} by {author}")
            elif x.get("program") != "LC-D36" and d.get("workerName") == author:
                errors.append(f"DEPTH_SELF_RECORDED {ent['file']}: {x['id']} by {author}")
            elif x.get("depthCheck") != "DEPTH_OK":
                errors.append(f"DEPTH_CHECK_NOT_PASSED {ent['file']}: {x['id']}")
            elif x["id"] in frozen and not lift_ok(ent["file"], d, x, frozen[x["id"]], adm_sha, errors):
                pass  # stays frozen; lift_ok recorded why
            else:
                if x["id"] in frozen:
                    lifted.append(x["id"])
                    frozen.pop(x["id"])
                depth[x["id"]] = ent["file"]
                cert[x["id"]] = {"file": ent["file"], "author": author, "batch": x.get("authorBatch"),
                                 "payloadSha256": x.get("authorPayloadSha256") or adm_sha.get(x["id"]),
                                 "reviewer": rv.get("worker") or "LC-D36:" + ",".join(r.get("session", "") for r in (x.get("keys") or {}).get("depthReviews") or []),
                                 "recorder": d.get("workerName") if x.get("program") != "LC-D36" else "LC-D36:" + str(d.get("recorderSession"))}
        for x in d.get("leanCertified") or []:
            le = lean_errors(ent["file"], d, x)
            sup = x.get("supersedes")
            if le:
                errors.extend(le)
            elif sup is not None:
                # A corrected revision replaces the certified one, counts once, and must name exactly what it replaces.
                prior = lean.get(x["id"])
                if not isinstance(sup, dict) or not prior:
                    errors.append(f"LEAN_SUPERSEDE_NOTHING {ent['file']}: {x['id']} is not lean-certified yet")
                elif sup.get("file") != prior or sup.get("payloadSha256") != lean_sha.get(x["id"]):
                    errors.append(f"LEAN_SUPERSEDE_MISMATCH {ent['file']}: {x['id']} must name {prior} and its payload sha256")
                elif (x.get("payload") or {}).get("sha256") == lean_sha.get(x["id"]):
                    errors.append(f"LEAN_SUPERSEDE_SAME {ent['file']}: {x['id']} revision has the same payload")
                elif not str(sup.get("reason") or "").strip():
                    errors.append(f"LEAN_SUPERSEDE_REASON {ent['file']}: {x['id']} needs a reason")
                else:
                    lean[x["id"]] = ent["file"]
                    lean_sha[x["id"]] = x["payload"]["sha256"]
            elif x["id"] in lean:
                errors.append(f"LEAN_DOUBLE {ent['file']}: {x['id']} already lean-certified in {lean[x['id']]}")
            else:
                lean[x["id"]] = ent["file"]
                lean_sha[x["id"]] = x["payload"]["sha256"]
        apply_alias(ent["file"], d, alias, lean, depth, errors)
        count = base["combined"] + len(admitted)
        # cross-check the ledger's own declared after-count, wherever it declares one
        b = d.get("baseline") or {}
        declared = (b.get("after") or {}).get("combined") if isinstance(b.get("after"), dict) else None
        if declared is None and isinstance(d.get("after"), dict):
            declared = d["after"].get("combined")
        if declared is not None and declared != count:
            errors.append(f"COUNT_DISAGREES {ent['file']}: ledger says {declared}, replay says {count}")
        h = {"file": ent["file"], "before": before, "after": count, "admitted": len(adm),
             "reversed": len(rev), "declaredAfter": declared, "admittedIds": adm}
        if lifted:
            h["depthFreezeLifted"] = sorted(lifted)
        history.append(h)
    return admitted, count, history, errors, warnings, depth, frozen, lean


def apply_freeze(fname, d, depth, cert, frozen, errors):
    """LC-D28. All-or-nothing: any failed check freezes nothing from this ledger. Returns the number frozen."""
    errs = [f"FREEZE_MALFORMED {fname}: {b}" for b in freeze_shape_errors(d)]
    w = d.get("workerName")
    ids = d.get("exactIdList") or []
    if not errs:
        for i in ids:
            if i in frozen:
                errs.append(f"FREEZE_ALREADY_FROZEN {fname}: {i} is already frozen by {frozen[i]['freezeLedger']}")
                continue
            if i not in depth:
                errs.append(f"FREEZE_OF_UNCERTIFIED {fname}: {i} is not depth-certified; nothing to freeze")
                continue
            c = cert.get(i) or {}
            if c.get("batch") != d["frozenBatch"]:
                errs.append(f"FREEZE_BATCH_MISMATCH {fname}: {i} is certified from {c.get('batch')}, not {d['frozenBatch']}")
            if c.get("payloadSha256") and c["payloadSha256"] != d["frozenPayloadSha256"]:
                errs.append(f"FREEZE_PAYLOAD_MISMATCH {fname}: {i} certified payload {c['payloadSha256'][:12]}, freeze names {d['frozenPayloadSha256'][:12]}")
            if w == c.get("author"):
                errs.append(f"FREEZE_BY_AUTHOR {fname}: {i} authored by {w}; the author may not freeze its own batch")
            if w in (c.get("reviewer"), c.get("recorder")):
                errs.append(f"FREEZE_BY_CERTIFIER {fname}: {i} was certified by {w} in {c.get('file')}; the certifier may not freeze it")
    if errs:
        errors.extend(errs)
        return 0
    fid = d.get("freezeId") or fname[:-5]
    for i in ids:
        frozen[i] = {"id": i, "freezeLedger": fid, "freezeFile": fname, "workerName": w,
                     "frozenBatch": d["frozenBatch"], "frozenPayloadSha256": d["frozenPayloadSha256"],
                     "certifiedIn": cert[i]["file"]}
        depth.pop(i)
    return len(ids)


def lift_ok(fname, d, x, fz, adm_sha, errors):
    """LC-D28 lift: newer revision of the frozen batch, different payload sha, reviewed and recorded by a non-freezer."""
    i = x["id"]
    reviewer = ((x.get("keys") or {}).get("depthReview") or {}).get("worker")
    fw = str(fz["workerName"] or "").casefold()
    gpt = fw == "chatgpt"
    for r in ((x.get("keys") or {}).get("depthReviews") or []):  # LC-D36 keys (LC-D68a review F3): every key, not only depthReview
        if not isinstance(r, dict):
            continue
        txt = " ".join(str(r.get(k) or "") for k in ("worker", "session", "model")).casefold()
        if fw and (fw in txt or (gpt and str(r.get("model") or "").casefold().startswith(("gpt", "o1", "o3", "o4", "openai")))):
            reviewer = fz["workerName"]
    if fw and fw in str(d.get("recorderSession") or "").casefold():
        reviewer = fz["workerName"]
    fb, fr = batch_rev(fz["frozenBatch"])
    nb, nr = batch_rev(x.get("authorBatch"))
    sha_new = x.get("authorPayloadSha256") or adm_sha.get(i)
    why = None
    if fz["workerName"] in (reviewer, d.get("workerName")):
        why = f"FREEZE_LIFT_BY_FREEZER {fname}: {i} frozen by {fz['workerName']}, who may not review or record its lift"
    elif nb != fb or nr is None or fr is None or nr <= fr:
        why = f"FREEZE_LIFT_NOT_NEWER {fname}: {i} frozen at {fz['frozenBatch']}; {x.get('authorBatch')} is not a newer revision of it"
    elif not sha_new:
        why = f"FREEZE_LIFT_NO_PAYLOAD_SHA {fname}: {i} lift must carry authorPayloadSha256 of the repaired payload"
    elif sha_new == fz["frozenPayloadSha256"]:
        why = f"FREEZE_LIFT_SAME_PAYLOAD {fname}: {i} re-certifies the frozen payload {sha_new[:12]}"
    if why:
        errors.append(why)
        return False
    return True


def paired(admitted, lean=(), aliased=()):
    """Paired names (scope v2). A name is covered by the first source that holds, in this fixed order, so it counts once:
    byBreadth  register status COVERED_VIA_ADMITTED_CANONICAL or its O*NET code in the replayed breadth admitted set;
    byLean     (LC-D68b) its code in the final leanCertifiedIds (a superseded revision counts once; no revision, no count);
    byAlias    (LC-D68b) its code in aliasCoveredIds as alias_holding gives them (LC-D66a: a code with its own lean or
               depth certificate history is never an alias, and an alias drops when its canonical is certified nowhere).
    Returns (register size, covered ids, {source: sorted ids})."""
    reg = json.load(open(P("scope", "CL-SCOPE-20261208-V2-r1.json")))["pairedNameRegister"]["entries"]
    lean, aliased = set(lean), set(aliased)
    by = {"byBreadth": [], "byLean": [], "byAlias": []}
    for e in reg:
        if e["status"] == "COVERED_VIA_ADMITTED_CANONICAL" or e["onetCode"] in admitted:
            by["byBreadth"].append(e["id"])
        elif e["onetCode"] in lean:
            by["byLean"].append(e["id"])
        elif e["onetCode"] in aliased:
            by["byAlias"].append(e["id"])
    by = {k: sorted(v) for k, v in by.items()}
    cov = sorted(by["byBreadth"] + by["byLean"] + by["byAlias"])
    return len(reg), cov, by


def build():
    man = load_manifest()
    alias = {"codes": {}, "own": set()}
    admitted, count, history, errors, warnings, depth, frozen, lean = replay(man, alias)
    aliased = alias_holding(alias, lean, depth)
    n_pairs, cov, cov_by = paired(admitted, lean, aliased)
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
                               "pairedNamesCovered": len(cov), "pairedNamesPending": n_pairs - len(cov),
                               "pairedNamesCoveredBy": {k: len(v) for k, v in cov_by.items()},
                               "coverageRule": "LC-D68b: breadth admission, else lean-certified code (LC-D52a), else LC-D66a alias; each name once"},
        "v1_depthCertified": {"standard": "LC-D14, PROTOCOL section 15 (counts only depth-certified records)",
                              "covered": len(depth), "denominator": v1d, "percent": round(100 * len(depth) / v1d, 4),
                              "admittedDepthPending": count - len(depth),
                              "note": "baseline records (IDs in the manifest since LC-D16a) earn depth by a re-authored deep dossier; they count once, never twice"},
        "v1_leanCertified": {"standard": "LC-D52a lean dossier (tools/lean_check.py) + one independent review; separate from breadth and depth",
                             "covered": len(lean), "denominator": v1d, "percent": round(100 * len(lean) / v1d, 4)},
        "v1_aliasCovered": {"standard": "LC-D66a alias of a no-task O*NET code to a certified sibling; not a dossier; separate from breadth, depth and lean",
                            "covered": len(aliased), "denominator": v1d, "percent": round(100 * len(aliased) / v1d, 4)},
        "v3_withCatalogues": "NOT_COUNTED (needs D5 delta dossiers + a passing second key)",
        "checks": {"errors": errors, "warnings": warnings, "ok": not errors},
        "history": [{k: v for k, v in h.items() if k != "admittedIds"} for h in history],
        "admittedIds": sorted(admitted),
        "pairedNamesCoveredIds": sorted(cov),
        "pairedNamesCoveredIdsBySource": cov_by,
        "depthCertifiedIds": sorted(depth),
        "depthFrozen": [frozen[k] for k in sorted(frozen)],
        "leanCertifiedIds": sorted(lean),
        "aliasCoveredIds": aliased,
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
          f"lean {s['v1_leanCertified']['covered']}  "
          f"alias {s['v1_aliasCovered']['covered']}  "
          f"errors {len(s['checks']['errors'])}")
    sys.exit(0 if s["checks"]["ok"] else 1)


if __name__ == "__main__":
    main()
