#!/usr/bin/env python3
"""ingest.py - LC-D72j: bring the 719 global labels that are not on the branch yet onto it, unit by unit, without
touching the pinned LC-D69 global-titles queue or research/RP-DOSSIER-PURPOSE/globals.json.

Why a separate record (LC-D72 r3): tests/test_lc_d69.py pins globals.json to the reviewed LC-D69 queue
(CL-GLOBAL-TITLES-D69-r5, LC_D69G_QUEUE_SHA256), so an ingest unit that appended rows there could never pass prepush.
Each IG<nnn>-INGEST unit instead writes ONE classification record against the pinned LC-D72j ingest queue
scope/CL-GLOBAL-INGEST-D72-r1.json; globals.json and the D69 queue are never edited.

Files
  scope/CL-GLOBAL-INGEST-D72-r1.json       the pinned ingest queue (QUEUE_SHA256): 719 labels in fixed pairs (ingestBatch)
  scope/ingest/IG<nnn>.json                the classification record of one pair (schema RECORD_SCHEMA), written by the
                                           IG<nnn>-INGEST author; a repair (revision 2) rewrites it, git keeps history
  reviews/INGEST/REVIEW-IG<nnn>-r<k>-<model>-<Claude-handle>.json   the independent review of revision k (schema
                                           REVIEW_SCHEMA); LC-D74 r2: the reviewer's worker is part of the name, so no
                                           review ever overwrites another worker's (a void review stays as history;
                                           tools/review_history.py pins every earlier review file). Files from before
                                           LC-D74 are named REVIEW-IG<nnn>-r<k>-<model>.json.

Life of a pair (tools/work_queue.py derives the units; every step is pushed with tools/sync_push.sh -> prepush):
  IG<nnn>-INGEST            classify: one O*NET 31.0 code per label, semanticRelation, proposedMethod (LC-D69g/LC-D70b)
  IG<nnn>-INGEST-REVIEW-R1  one independent review (LC-D69g: map review), never by the author's WORKER (LC-D74: no
                            session root and no registry entry of the author's); PASS or HOLD
  IG<nnn>-INGEST-REPAIR-R2  after a HOLD: one repair, then the SAME reviewer re-checks (IG<nnn>-INGEST-REVIEW-R2);
                            a second HOLD goes to the owner (IG<nnn>-INGEST-OWNER)
  IG<nnn>-INGEST-RECORD     only for reviewed ALIAS labels: a ledger globalAliasCovered block whose mapFile is the record
                            (tools/atlas_state.py apply_galias, ingest path); recorder = neither author nor reviewer
  NEEDS_DOSSIER labels      feed the lean queue as IL<nnn>-LEAN-* batches (the reviewed record is their queue entry)
  NEEDS_REVIEW labels       owner question (an alias of an LC-D66a alias, or an anchor excluded for v1): OWNER_BLOCKED,
                            except the labels of OWNER_DOSSIER, which the owner gave their own dossiers (LC-D73a)
Counting (tools/atlas_state.py): nothing counts by classification or review. A label with a valid record is "on the
branch" (its title is) for tools/atlas_progress.py; an ALIAS counts in v1_globalAliasCovered only once recorded from a
PASS review (author, reviewer and recorder three WORKERS from LC-D74, ledger dated from LC-D72j); a NEEDS_DOSSIER label counts
only by its own lean dossier. Denominators never change (1,195 global labels).
LC-D74 (owner, live 2026-12-28): a review counts (PASS, HOLD, or as the re-check reviewer) only from a worker independent
of the record's author, whatever its date (state(); view() lists the others as voidReviews), so the Claude-Gauss
self-reviews of its own 360 records count for nothing and the pairs are re-offered to other workers; a review dated from
LC-D74 by the author's worker fails --check (INGEST_SELF_REVIEW). After an independent HOLD on revision 1 the next record
is revision 2 (INGEST_REVISION_AFTER_HOLD). LC-D74 r2: a revision-2 record dated from LC-D74 keeps the revision-1 author
in repair {revision1AuthorSession, revision1AuthorWorker}; both authors count as authors for every independence check
(a repair by another worker never erases the original author).

usage
  python3 tools/ingest.py --check            INGEST_OK, or INGEST_PROBLEMS (prepush, CI)
  python3 tools/ingest.py show IG<nnn>       the pair, its record, reviews and state
  python3 tools/ingest.py skeleton IG<nnn>   a record skeleton for the pair (fill onetCode ... before committing)
Env: KF_ROOT (repository root, tests)."""
import csv, glob, hashlib, json, os, re, sys

ROOT = os.environ.get("KF_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

QUEUE = ("scope", "CL-GLOBAL-INGEST-D72-r1.json")   # LC-D72j: pinned, unclassified; an edit grants nothing
QUEUE_SHA256 = "a0f7b9610630cef0df0426310caeef2921fd32a546dfb8c9c74dc4c3f3461ff2"
REC_DIR = ("scope", "ingest")
REV_DIR = ("reviews", "INGEST")
RECORD_SCHEMA = "peopleworks.atlas.ingest-classification.v1"
REVIEW_SCHEMA = "peopleworks.atlas.ingest-review.v1"
DECISION = "LC-D72j"
LC_D72J_FROM = "2026-12-27T23:41:00Z"   # the owner's live LC-D72j ruling (19:41 America/Port_of_Spain)
LC_D74_FROM = "2026-12-28T05:50:00Z"    # the owner's live LC-D74 ruling (01:50 America/Port_of_Spain): independence by worker
RELATIONS = ("exact", "narrower", "broader", "related", "unstated")
METHODS = ("ALIAS", "NEEDS_DOSSIER", "NEEDS_REVIEW")
# LC-D73a (owner, live 2026-12-28): these reviewed NEEDS_REVIEW labels get their own lean dossier; the records stay as reviewed.
D73_FILE = ("decisions", "CL-OWNER-DECISION-20261228-D73-r1.json")
OWNER_DOSSIER = frozenset((
    "PW-DISC-06d3656b9071a72b",  # Otolaryngologist (IG014)
    "PW-DISC-0779d000f87ad568",  # School registrar (IG016)
    "PW-DISC-3654780a158f0b00",  # Nephrologist (IG117)
    "PW-DISC-3bbbf202b2edbba8",  # Tattoo artist (IG127)
    "PW-DISC-6e4c33e1a520c617",  # Sailmaker (IG130)
    "PW-DISC-a0800997eb2fed3f",  # Notary (IG146)
    "PW-DISC-a36ca8ab8e4fbd05",  # Neurosurgeon (IG152)
    "PW-DISC-bb28c53c96f6ef73",  # Fishing net maker (IG193)
    "PW-DISC-df885ca8c094d365",  # Vascular surgeon (IG284)
    "PW-DISC-f5120805be528dbf",  # Data centre technician (IG330)
    "PW-DISC-fd6e249d141d3697",  # Wig maker (IG352)
))
MAX_REVISION = 2                        # one repair; a second HOLD goes to the owner
BATCH_RX = re.compile(r"^IG\d{3}$")
REV_RX = re.compile(r"^REVIEW-(IG\d{3})-r(\d+)-(claude-[a-z0-9.-]+?)(?:-(Claude(?:-[A-Za-z0-9][A-Za-z0-9_-]{1,39})?))?\.json$")
ONET_RX = re.compile(r"^\d{2}-\d{4}\.\d{2}$")


def P(*a, root=None):
    return os.path.join(root or ROOT, *a)


def _workers(root=None):
    """The registry (tools/worker.py), or (None, {}) when the tool is missing (partial sandboxes)."""
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import worker as W  # noqa: E402
        return W, W.load_all(root)
    except Exception:  # noqa: BLE001
        return None, {}


def independent(a, b, reg):
    """LC-D74: reviewer and author are independent only from different session roots AND different registered worker
    entries (tools/worker.py independent). Without the registry: different session roots."""
    W, ws = reg
    if W is None:
        ra, rb = str(a or "").split("/", 1)[0].casefold(), str(b or "").split("/", 1)[0].casefold()
        return (ra != rb), ("" if ra != rb else f"SAME_SESSION_ROOT {ra}")
    return W.independent(a, b, ws)


def authors(doc):
    """LC-D74 r2: every author session of a record: its authorSession and, for a repair, the revision-1 author
    (repair.revision1AuthorSession). An independence check judges a reviewer or recorder against all of them."""
    d = doc or {}
    out = [d.get("authorSession")]
    rp = d.get("repair") if isinstance(d.get("repair"), dict) else {}
    out.append(rp.get("revision1AuthorSession"))
    return [s for i, s in enumerate(out) if _s(s) and s not in out[:i]]


def independent_of_authors(session, doc, reg):
    """(ok, why) for a session against every author of a record (authors())."""
    for a in authors(doc):
        ok, why = independent(session, a, reg)
        if not ok:
            return False, why
    return True, ""


def _rb(p):
    with open(p, "rb") as f:
        return f.read()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def _load(p):
    try:
        raw = _rb(p)
        return raw, json.loads(raw)
    except (OSError, ValueError):
        return None, None


def _s(x):
    return isinstance(x, str) and bool(x.strip())


# --------------------------------------------------------------------------------------------- inputs

def queue(root=None):
    """({id: label}, {batch: [label, ...]}, problems) of the pinned ingest queue; ({}, {}, problems) if missing/altered."""
    p = P(*QUEUE, root=root)
    if not os.path.exists(p):
        return {}, {}, [f"INGEST_QUEUE_MISSING {'/'.join(QUEUE)}"]
    raw = _rb(p)
    if sha(raw) != QUEUE_SHA256:
        return {}, {}, [f"INGEST_QUEUE_ALTERED {'/'.join(QUEUE)} differs from its pinned sha256 (tools/ingest.py QUEUE_SHA256)"]
    d, errs, by_id, by_batch = json.loads(raw), [], {}, {}
    for x in d.get("labels") or []:
        t = str(x.get("title") or "").lower()
        ok = {"PW-DISC-" + sha(v.encode())[:16] for v in (t, t.replace("-", " "))}
        if x.get("id") not in ok:
            errs.append(f"INGEST_ID_RULE {x.get('id')}: not PW-DISC- + sha256(lower-cased title)[:16]")
        by_id[x.get("id")] = x
        by_batch.setdefault(x.get("ingestBatch"), []).append(x)
    if len(by_id) != len(d.get("labels") or []) or d.get("labelCount") != len(by_id):
        errs.append("INGEST_QUEUE_COUNT: duplicate ids or labelCount disagrees")
    return by_id, by_batch, errs


def onet_titles(root=None):
    """O*NET 31.0 code -> title (relevance.csv); {} if the file is absent (a record then cannot validate)."""
    try:
        with open(P("research", "RP-DOSSIER-PURPOSE", "relevance.csv", root=root), newline="", encoding="utf-8") as f:
            return {r["code"]: r["title"] for r in csv.DictReader(f) if r.get("universe") == "ONET"}
    except OSError:
        return {}


def exclusions(root=None):
    _, d = _load(P("scope", "V1-SCOPE-EXCLUSIONS.json", root=root))
    return set(((d or {}).get("excludedOccupations") or {}).keys())


def records(root=None):
    """{batch: {file, sha256, doc}} for every scope/ingest/*.json (shape not judged here)."""
    out = {}
    for p in sorted(glob.glob(P(*REC_DIR, "*.json", root=root))):
        raw, d = _load(p)
        b = os.path.basename(p)[:-5]
        out[b] = {"file": "/".join(REC_DIR + (os.path.basename(p),)), "sha256": sha(raw) if raw is not None else None,
                  "doc": d if isinstance(d, dict) else None}
    return out


def reviews(root=None):
    """[{file, sha256, batch, rev, model, doc}] for every reviews/INGEST/*.json."""
    out = []
    for p in sorted(glob.glob(P(*REV_DIR, "*.json", root=root))):
        raw, d = _load(p)
        m = REV_RX.match(os.path.basename(p))
        out.append({"file": "/".join(REV_DIR + (os.path.basename(p),)), "name": os.path.basename(p),
                    "sha256": sha(raw) if raw is not None else None, "batch": m.group(1) if m else None,
                    "rev": int(m.group(2)) if m else None, "model": m.group(3) if m else None,
                    "worker": m.group(4) if m else None,
                    "doc": d if isinstance(d, dict) else None})
    return out


# --------------------------------------------------------------------------------------------- rules

def record_errors(batch, rec, qbatch, onet, excl):
    """Problems of one classification record against its pair of the pinned queue (codes INGEST_*)."""
    f, d = rec["file"], rec["doc"]
    if d is None:
        return [f"INGEST_RECORD_JSON {f}: not JSON"]
    e = []
    if not BATCH_RX.match(batch) or batch not in qbatch:
        return [f"INGEST_RECORD_NAME {f}: the file name must be an ingestBatch of {'/'.join(QUEUE)} (IG<nnn>.json)"]
    want = {"schema": RECORD_SCHEMA, "unit": f"{batch}-INGEST", "ingestBatch": batch, "ownerDecision": DECISION,
            "queueFile": "/".join(QUEUE), "queueSha256": QUEUE_SHA256}
    for k, v in want.items():
        if d.get(k) != v:
            e.append(f"INGEST_RECORD_SHAPE {f}: {k} must be {v!r}")
    if d.get("revision") not in range(1, MAX_REVISION + 1):
        e.append(f"INGEST_RECORD_REVISION {f}: revision must be 1 or 2 (a third needs an owner decision)")
    for k in ("authorWorker", "authorSession", "authorModel", "timestampUtc"):
        if not _s(d.get(k)):
            e.append(f"INGEST_RECORD_SHAPE {f}: {k} must be a non-empty string")
    if _s(d.get("authorModel")) and not d["authorModel"].startswith("claude-"):
        e.append(f"INGEST_RECORD_NOT_CLAUDE {f}: authorModel {d['authorModel']} (Claude-lane work is Claude-only)")
    if _s(d.get("timestampUtc")) and d["timestampUtc"] < LC_D72J_FROM:
        e.append(f"INGEST_RECORD_BACKDATED {f}: dated before LC-D72j ({LC_D72J_FROM})")
    if d.get("revision") == 2 and not (isinstance(d.get("repair"), dict) and isinstance(d["repair"].get("findings"), list)
                                       and d["repair"]["findings"] and _s(d["repair"].get("reviewFile"))):
        e.append(f"INGEST_RECORD_REPAIR {f}: revision 2 needs repair {{reviewFile, findings [finding -> fix]}}")
    elif d.get("revision") == 2 and _s(d.get("timestampUtc")) and d["timestampUtc"] >= LC_D74_FROM and not (
            _s(d["repair"].get("revision1AuthorSession")) and _s(d["repair"].get("revision1AuthorWorker"))):
        e.append(f"INGEST_RECORD_REPAIR {f}: a revision 2 from LC-D74 keeps the revision-1 author in repair "
                 "{revision1AuthorSession, revision1AuthorWorker} (a repair never erases the original author; LC-D74)")
    labels = d.get("labels") if isinstance(d.get("labels"), list) else []
    q = {x["id"]: x for x in qbatch.get(batch) or []}
    got = [x.get("id") for x in labels if isinstance(x, dict)]
    if sorted(got) != sorted(q) or len(got) != len(labels):
        e.append(f"INGEST_RECORD_LABELS {f}: labels must be exactly the pair {sorted(q)} of {batch}, each once")
    for x in labels:
        if not isinstance(x, dict) or x.get("id") not in q:
            continue
        i, ql = x["id"], q[x["id"]]
        c, rel, m = x.get("onetCode"), x.get("semanticRelation"), x.get("proposedMethod")
        if x.get("title") != ql.get("title"):
            e.append(f"INGEST_TITLE {f}: {i} title must be {ql.get('title')!r} as in the pinned queue")
        if not (isinstance(c, str) and ONET_RX.match(c) and (c in onet or not onet)):
            e.append(f"INGEST_ONET_CODE {f}: {i} onetCode {c!r} is not an O*NET 31.0 code of relevance.csv")
        elif onet and x.get("onetTitle") != onet[c]:   # (a partial test sandbox without relevance.csv checks the form only)
            e.append(f"INGEST_ONET_TITLE {f}: {i} onetTitle must be {onet[c]!r} (the O*NET title of {c})")
        if rel not in RELATIONS:
            e.append(f"INGEST_RELATION {f}: {i} semanticRelation must be one of {RELATIONS}")
        if m not in METHODS:
            e.append(f"INGEST_METHOD {f}: {i} proposedMethod must be one of {METHODS}")
        if not _s(x.get("evidence")):
            e.append(f"INGEST_EVIDENCE {f}: {i} needs evidence (O*NET title / task statements read, Task IDs)")
        draft = ((ql.get("candidatesOnly") or {}).get("draftCanonicalCandidate"))
        cand = x.get("candidate") if isinstance(x.get("candidate"), dict) else {}
        if draft:
            v = "CONFIRMED" if c == draft else "REJECTED"
            if cand.get("draftCanonicalCandidate") != draft or cand.get("verdict") != v:
                e.append(f"INGEST_CANDIDATE {f}: {i} candidate must be {{draftCanonicalCandidate {draft}, verdict {v}}} "
                         "(the draft crosswalk is a hint only: say whether you confirmed or rejected it)")
        if rel in RELATIONS and m in METHODS:   # LC-D69g / LC-D70b, as lane_check judges the LC-D69 queue
            if rel in ("broader", "related", "unstated") and m != "NEEDS_DOSSIER":
                e.append(f"INGEST_METHOD {f}: {i} is {rel}: only NEEDS_DOSSIER (an alias must equal or narrow its code)")
            if m == "NEEDS_DOSSIER" and rel in ("exact", "narrower") and not _s(x.get("aliasRefused")):
                e.append(f"INGEST_METHOD {f}: {i} is {rel} but NEEDS_DOSSIER: give aliasRefused (the duties of its own, LC-D69g)")
            if m == "NEEDS_REVIEW" and not _s(x.get("reviewNote")):
                e.append(f"INGEST_METHOD {f}: {i} NEEDS_REVIEW needs a reviewNote (the owner question)")
        if isinstance(c, str) and c in excl and m != "NEEDS_REVIEW":
            e.append(f"INGEST_EXCLUDED_V1 {f}: {i} maps to {c}, excluded for v1 (LC-D69c): only NEEDS_REVIEW (an owner question)")
    return e


def review_errors(rv, recs, reg=(None, {})):
    """Problems of one review file (codes INGEST_REVIEW_*). The record it names may be an earlier revision. A review
    dated from LC-D74 by the author's worker (same session root or same registered entry) is INGEST_SELF_REVIEW; an
    earlier one is not an error in the file, but it never counts (state(), LC-D74: invalid for recording)."""
    f, d = rv["file"], rv["doc"]
    if rv["batch"] is None:
        return [f"INGEST_REVIEW_NAME {f}: name must be REVIEW-IG<nnn>-r<k>-<claude-model>-<Claude-handle>.json"]
    if d is None:
        return [f"INGEST_REVIEW_JSON {f}: not JSON"]
    e, b = [], rv["batch"]
    if rv.get("worker") and rv["worker"] != d.get("reviewerWorker"):
        e.append(f"INGEST_REVIEW_NAME {f}: the name says {rv['worker']}, reviewerWorker is {d.get('reviewerWorker')!r} "
                 "(LC-D74 r2: a review file carries its own reviewer's worker; never write another worker's file)")
    elif not rv.get("worker") and _s(d.get("timestampUtc")) and d["timestampUtc"] >= LC_D74_FROM:
        e.append(f"INGEST_REVIEW_NAME {f}: a review from LC-D74 is named REVIEW-{b}-r{rv['rev']}-{rv['model']}-<reviewerWorker>.json "
                 "(unique per reviewer worker and round; earlier review files stay as history)")
    rec = recs.get(b)
    want = {"schema": REVIEW_SCHEMA, "ingestBatch": b, "reviewerModel": rv["model"]}
    for k, v in want.items():
        if d.get(k) != v:
            e.append(f"INGEST_REVIEW_SHAPE {f}: {k} must be {v!r}")
    r = d.get("record") if isinstance(d.get("record"), dict) else {}
    if r.get("file") != "/".join(REC_DIR + (b + ".json",)) or not re.fullmatch(r"[0-9a-f]{64}", str(r.get("sha256") or "")) \
            or r.get("revision") != rv["rev"]:
        e.append(f"INGEST_REVIEW_SHAPE {f}: record must be {{file scope/ingest/{b}.json, sha256, revision {rv['rev']}}}")
    for k in ("reviewerWorker", "reviewerSession", "timestampUtc"):
        if not _s(d.get(k)):
            e.append(f"INGEST_REVIEW_SHAPE {f}: {k} must be a non-empty string")
    if d.get("result") not in ("PASS", "HOLD"):
        e.append(f"INGEST_REVIEW_RESULT {f}: result must be PASS or HOLD")
    if d.get("result") == "HOLD" and not (isinstance(d.get("findings"), list) and d["findings"]):
        e.append(f"INGEST_REVIEW_RESULT {f}: a HOLD names its findings [{{severity, text, fix}}]")
    if rec is None or rec["doc"] is None:
        return e + [f"INGEST_REVIEW_NO_RECORD {f}: scope/ingest/{b}.json is not on the branch"]
    if any(same_session(d.get("reviewerSession"), a) for a in authors(rec["doc"])):
        e.append(f"INGEST_SELF_REVIEW {f}: the author session reviewed its own classification")
    elif _s(d.get("timestampUtc")) and d["timestampUtc"] >= LC_D74_FROM:
        ok, why = independent_of_authors(d.get("reviewerSession"), rec["doc"], reg)
        if not ok:
            e.append(f"INGEST_SELF_REVIEW {f}: reviewer and author are one worker ({why}; LC-D74: a different worker reviews)")
    if r.get("sha256") == rec["sha256"]:
        labs = d.get("labels") if isinstance(d.get("labels"), list) else []
        want_m = {x.get("id"): x.get("proposedMethod") for x in rec["doc"].get("labels") or [] if isinstance(x, dict)}
        got = {x.get("id"): x for x in labs if isinstance(x, dict)}
        if sorted(got) != sorted(want_m):
            e.append(f"INGEST_REVIEW_LABELS {f}: labels must list each label of the record once ({{id, method, agree, note}})")
        elif d.get("result") == "PASS" and any(got[i].get("agree") is not True or got[i].get("method") != want_m[i] for i in want_m):
            e.append(f"INGEST_REVIEW_LABELS {f}: a PASS agrees with every label's proposedMethod (agree true, same method); otherwise HOLD")
    return e


def same_session(a, b):
    return _s(a) and _s(b) and (a == b or a.startswith(b + "/") or b.startswith(a + "/"))


def state(batch, rec, revs, reg=(None, {})):
    """CLASSIFIED / REVIEWED / HOLD / OWNER for the current revision of a valid record, with the reviews on it.
    LC-D74: only a review by a worker independent of the record's author counts (different session root and different
    registered entry), whatever its date; a non-independent review (e.g. the author's own account under another
    sub-session label) is void: it neither passes, nor holds, nor fixes the re-check reviewer."""
    ok = [r for r in revs if r["batch"] == batch and r["doc"]
          and independent_of_authors(r["doc"].get("reviewerSession"), rec["doc"], reg)[0]]
    cur = [r for r in ok if (r["doc"].get("record") or {}).get("sha256") == rec["sha256"]]
    first = sorted([r for r in ok if r["rev"] == 1], key=lambda r: r["name"])
    rev = rec["doc"].get("revision")
    holds = [r for r in cur if r["doc"].get("result") == "HOLD"]
    passes = [r for r in cur if r["doc"].get("result") == "PASS"]
    req = first[0]["doc"].get("reviewerSession") if rev and rev > 1 and first else None
    if req:  # a re-check counts only from the reviewer of round 1
        passes = [r for r in passes if r["doc"].get("reviewerSession") == req]
    if holds:
        return ("OWNER" if rev >= MAX_REVISION else "HOLD"), holds, req
    if passes:
        return "REVIEWED", passes, req
    return "CLASSIFIED", [], req


def method(x):
    """The method that counts for a label: the record's proposedMethod, or NEEDS_DOSSIER where the owner answered (LC-D73a)."""
    m = x["proposedMethod"]
    return "NEEDS_DOSSIER" if m == "NEEDS_REVIEW" and x["id"] in OWNER_DOSSIER else m


def void_reviews(batch, rec, revs, reg):
    """LC-D74: the reviews of this pair that never count because reviewer and author are one worker."""
    out = []
    for r in revs:
        if r["batch"] == batch and r["doc"]:
            ok, why = independent_of_authors(r["doc"].get("reviewerSession"), rec["doc"], reg)
            if not ok:
                out.append({"file": r["file"], "session": r["doc"].get("reviewerSession"), "result": r["doc"].get("result"),
                            "rev": r["rev"], "why": why})
    return out


def held_rev1(batch, rec, revs, reg):
    """LC-D72 r3 backlog: an independent HOLD on revision 1 means the next record is revision 2 (one repair, same
    reviewer); rewriting revision 1 would reset the pair to CLASSIFIED and bypass the rule (INGEST_REVISION_AFTER_HOLD)."""
    return [r for r in revs if r["batch"] == batch and r["doc"] and r["rev"] == 1 and r["doc"].get("result") == "HOLD"
            and (r["doc"].get("record") or {}).get("sha256") != rec["sha256"]
            and independent_of_authors(r["doc"].get("reviewerSession"), rec["doc"], reg)[0]]


def view(root=None):
    """{batch: {...}} for every VALID record: state, reviews, and its labels as queue entries (method, anchor).
    Reads nothing else when there is no record (sandboxes that copy only part of the tree stay unaffected)."""
    if not glob.glob(P(*REC_DIR, "*.json", root=root)):
        return {}
    _by_id, qbatch, qerr = queue(root)
    if qerr:
        return {}
    onet, excl = onet_titles(root), exclusions(root)
    recs, revs = records(root), reviews(root)
    reg = _workers(root)
    out = {}
    for b, rec in recs.items():
        if record_errors(b, rec, qbatch, onet, excl):
            continue
        rv_ok = [r for r in revs if r["batch"] == b and not review_errors(r, recs, reg)]
        if rec["doc"].get("revision") == 1 and held_rev1(b, rec, rv_ok, reg):
            continue  # INGEST_REVISION_AFTER_HOLD (check() reports it)
        st, on, req = state(b, rec, rv_ok, reg)
        out[b] = {"batch": b, "file": rec["file"], "sha256": rec["sha256"], "revision": rec["doc"]["revision"],
                  "authorSession": rec["doc"]["authorSession"], "authorModel": rec["doc"]["authorModel"],
                  "authorWorker": rec["doc"]["authorWorker"], "authorSessions": authors(rec["doc"]), "state": st, "requiredReviewer": req,
                  "reviews": [{"file": r["file"], "sha256": r["sha256"], "session": r["doc"].get("reviewerSession"),
                               "model": r["doc"].get("reviewerModel"), "result": r["doc"].get("result"), "rev": r["rev"]} for r in on],
                  "allReviews": [{"file": r["file"], "session": r["doc"].get("reviewerSession"), "model": r["doc"].get("reviewerModel"),
                                  "result": r["doc"].get("result"), "rev": r["rev"]} for r in rv_ok],
                  "voidReviews": void_reviews(b, rec, rv_ok, reg),
                  "labels": [{"id": x["id"], "title": x["title"], "anchorOnetCodes": [x["onetCode"]], "onetTitle": x["onetTitle"],
                              "semanticRelation": x["semanticRelation"], "method": method(x),
                              "needsDossier": method(x) == "NEEDS_DOSSIER"} for x in rec["doc"]["labels"]]}
    return out


def entries(root=None, reviewed_only=True):
    """PW-DISC id -> queue-like entry for labels of valid records (REVIEWED ones only by default)."""
    out = {}
    for b, v in view(root).items():
        if reviewed_only and v["state"] != "REVIEWED":
            continue
        for x in v["labels"]:
            out[x["id"]] = dict(x, source="ingest", batch=b, recordFile=v["file"], recordSha256=v["sha256"],
                                recordable=x["method"] == "ALIAS", state=v["state"])
    return out


def on_branch_ids(root=None):
    """Labels whose title is on the branch through a valid classification record (reviewed or not)."""
    return sorted(i for v in view(root).values() for i in (x["id"] for x in v["labels"]))


def check(root=None):
    """Every record and review valid; authors and reviewers registered, active Claude workers (LC-D72a)."""
    _by_id, qbatch, errs = queue(root)
    if errs:
        return errs
    onet, excl = onet_titles(root), exclusions(root)
    recs, revs = records(root), reviews(root)
    d73 = _load(P(*D73_FILE, root=root))[1]
    named = {x.get("id") for r in recs.values() if r["doc"] for x in r["doc"].get("labels") or [] if isinstance(x, dict)}
    if named & OWNER_DOSSIER and (not isinstance(d73, dict) or {x.get("id") for x in d73.get("ownerDossierLabels") or [] if isinstance(x, dict)} != OWNER_DOSSIER):
        errs.append(f"INGEST_OWNER_DOSSIER {'/'.join(D73_FILE)}: missing, or its ownerDossierLabels differ from OWNER_DOSSIER (LC-D73a)")
    if recs and not onet:
        errs.append("INGEST_ONET_MISSING: research/RP-DOSSIER-PURPOSE/relevance.csv is needed to judge the O*NET codes of the records")
    reg = _workers(root)
    for b, rec in sorted(recs.items()):
        errs += record_errors(b, rec, qbatch, onet, excl)
    for r in revs:
        errs += review_errors(r, recs, reg)
    for b, rec in sorted(recs.items()):
        if rec["doc"] and rec["doc"].get("revision") == 1:
            hs = held_rev1(b, rec, [r for r in revs if not review_errors(r, recs, reg)], reg)
            if hs:
                errs.append(f"INGEST_REVISION_AFTER_HOLD {rec['file']}: {hs[0]['file']} held revision 1; the repaired record is "
                            "revision 2 with repair {reviewFile, findings} (one repair, the same reviewer re-checks)")
    for p in glob.glob(P(*REC_DIR, "*", root=root)):
        if not p.endswith(".json"):
            errs.append(f"INGEST_STRAY_FILE {os.path.relpath(p, root or ROOT)}: only IG<nnn>.json records live in scope/ingest/")
    W, workers = reg
    if W is None:
        return errs + ["INGEST_REGISTRY_MISSING: tools/worker.py is needed to judge ingest authors and reviewers"]
    who = [(rec["file"], (rec["doc"] or {}).get("authorSession"), (rec["doc"] or {}).get("authorWorker"), (rec["doc"] or {}).get("timestampUtc"))
           for rec in recs.values() if rec["doc"]]
    who += [(r["file"], (r["doc"] or {}).get("reviewerSession"), (r["doc"] or {}).get("reviewerWorker"), (r["doc"] or {}).get("timestampUtc"))
            for r in revs if r["doc"]]
    who += [(rec["file"], rec["doc"]["repair"].get("revision1AuthorSession"), rec["doc"]["repair"].get("revision1AuthorWorker"), None)
            for rec in recs.values() if rec["doc"] and isinstance(rec["doc"].get("repair"), dict)
            and _s(rec["doc"]["repair"].get("revision1AuthorSession"))]
    for f, s, wn, ts in who:
        if not _s(s):
            continue
        e = W.whois(s, workers)
        if not e:
            errs.append(f"INGEST_UNREGISTERED_SESSION {f}: session {s} belongs to no registered worker (tools/worker.py register)")
        elif not W.is_claude(e):
            errs.append(f"INGEST_NOT_CLAUDE {f}: session {s} belongs to {e.get('name')}, not a Claude worker")
        elif _s(ts) and not W.active_at(e, ts):
            errs.append(f"INGEST_NOT_ACTIVE {f}: session {s} belongs to {e.get('name')}, not registered and active at {ts[:20]}")
        elif _s(wn) and wn != e.get("name"):
            errs.append(f"INGEST_WORKER_MISMATCH {f}: session {s} belongs to {e.get('name')}, the file says {wn}")
    v = view(root)
    for b, x in v.items():
        if x["requiredReviewer"]:
            bad = [r for r in revs if r["batch"] == b and r["rev"] == x["revision"] and r["doc"]
                   and r["doc"].get("reviewerSession") != x["requiredReviewer"]]
            errs += [f"INGEST_SAME_REVIEWER {r['file']}: the re-check of revision {x['revision']} goes to {x['requiredReviewer']}" for r in bad]
    return errs


def skeleton(batch, root=None):
    _by_id, qbatch, errs = queue(root)
    if errs or batch not in qbatch:
        return None
    labs = []
    for x in qbatch[batch]:
        draft = (x.get("candidatesOnly") or {}).get("draftCanonicalCandidate")
        lab = {"id": x["id"], "title": x["title"], "onetCode": "NN-NNNN.NN", "onetTitle": "<O*NET 31.0 title of onetCode>",
               "semanticRelation": "exact|narrower|broader|related|unstated", "proposedMethod": "ALIAS|NEEDS_DOSSIER|NEEDS_REVIEW",
               "evidence": "<O*NET title, alternate titles and task statements read (Task IDs); why this relation>"}
        if draft:
            lab["candidate"] = {"draftCanonicalCandidate": draft, "verdict": "CONFIRMED|REJECTED"}
        labs.append(lab)
    return {"schema": RECORD_SCHEMA, "unit": f"{batch}-INGEST", "ingestBatch": batch, "revision": 1, "ownerDecision": DECISION,
            "authority": ["LC-D72j", "LC-D69g", "LC-D70b", "LC-D69a"], "queueFile": "/".join(QUEUE), "queueSha256": QUEUE_SHA256,
            "onetRelease": "O*NET 31.0 (tools/fetch_onet31.sh)", "authorWorker": "<Claude-handle>", "authorSession": "<session>",
            "authorModel": "<claude-model>", "timestampUtc": "<now, UTC>", "labels": labs}


def main(argv):
    if "--check" in argv:
        errs = check()
        n = len(records())
        print("INGEST_PROBLEMS\n" + "\n".join(errs) if errs else f"INGEST_OK {n} record(s), {len(reviews())} review(s)")
        return 1 if errs else 0
    if len(argv) >= 2 and argv[0] in ("show", "skeleton"):
        b = argv[1].split("-")[0].upper()
        if argv[0] == "skeleton":
            s = skeleton(b)
            print(json.dumps(s, indent=1, ensure_ascii=False) if s else f"UNKNOWN_BATCH {b}")
            return 0 if s else 1
        _i, qbatch, _e = queue()
        print(json.dumps({"pair": [{k: x.get(k) for k in ("id", "title", "candidatesOnly")} for x in qbatch.get(b) or []],
                          "record": view().get(b) or (records().get(b) or {}).get("file") or None}, indent=1, ensure_ascii=False))
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
