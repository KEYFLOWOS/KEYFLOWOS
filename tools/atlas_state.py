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
    if m and int(m.group(1)[1:]) >= 118:
        errs.append(f"LC_D52_DEPTH_CLOSED {fname}: {i} depth admission of occupation dossiers closed after D117; D118+ use the lean format (LC-D52a/d)")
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


def replay(man):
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
                if x["id"] in reversed_ever and not x.get("readmission") and x["id"] not in ratified:
                    errors.append(f"READMISSION_WITHOUT_AUTHORITY {ent['file']}: {x['id']} was reversed in {reversed_ever[x['id']]}")
                continue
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


def paired(admitted):
    reg = json.load(open(P("scope", "CL-SCOPE-20261208-V2-r1.json")))["pairedNameRegister"]["entries"]
    cov = [e["id"] for e in reg if e["status"] == "COVERED_VIA_ADMITTED_CANONICAL" or e["onetCode"] in admitted]
    return len(reg), cov


def build():
    man = load_manifest()
    admitted, count, history, errors, warnings, depth, frozen, lean = replay(man)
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
        "v1_leanCertified": {"standard": "LC-D52a lean dossier (tools/lean_check.py) + one independent review; separate from breadth and depth",
                             "covered": len(lean), "denominator": v1d, "percent": round(100 * len(lean) / v1d, 4)},
        "v3_withCatalogues": "NOT_COUNTED (needs D5 delta dossiers + a passing second key)",
        "checks": {"errors": errors, "warnings": warnings, "ok": not errors},
        "history": [{k: v for k, v in h.items() if k != "admittedIds"} for h in history],
        "admittedIds": sorted(admitted),
        "pairedNamesCoveredIds": sorted(cov),
        "depthCertifiedIds": sorted(depth),
        "depthFrozen": [frozen[k] for k in sorted(frozen)],
        "leanCertifiedIds": sorted(lean),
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
          f"errors {len(s['checks']['errors'])}")
    sys.exit(0 if s["checks"]["ok"] else 1)


if __name__ == "__main__":
    main()
