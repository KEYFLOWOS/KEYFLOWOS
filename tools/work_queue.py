#!/usr/bin/env python3
"""work_queue.py - LC-D72b: every remaining unit of dossier work, derived from the branch, for any number of workers.

  python3 tools/work_queue.py build                 write state/WORK-QUEUE.json (prepush and every lease change)
  python3 tools/work_queue.py --check               QUEUE_OK, or WORK_QUEUE_STALE / problems (CI)
  python3 tools/work_queue.py next --worker NAME [--session S] [--model M] [--n 1] [--fetch]
        the next unit this worker may take, with the exact brief (runbooks/templates/) and the commands to claim,
        hand off, check, push and release it. LC-D76: units you already hold (any of your sessions) are listed as HELD,
        never as NEXT; leases are read as pushed (origin/<branch>; --fetch fetches first), and a checkout behind origin
        is told to pull (STALE_CHECKOUT). --record-batch N: up to N (at most 10) lean and ingest RECORD units for one ledger (LC-D76a)
  python3 tools/work_queue.py list [--all]          the queue (READY / WAITING / OWNER_BLOCKED), with live leases
  python3 tools/work_queue.py eligible UNIT --worker NAME [--session S] [--model M]

Unit types (one row per unit, ids are stable and upper case):
  depth   <Dnnn>-DEPTH-AUTHOR, -ATTACK-A<k>, -REPAIR-R<n>, -REVIEW-KEY1/2, -DELTA-KEY<j>-R<n>, -RECORD
          only for a batch of an owner-approved depth scope (tools/atlas_state.py reopens()) that is not certified;
          further depth needs a new owner ruling (LC-D69b), so none is generated without one.
  lean    <Gnnn>-LEAN-AUTHOR, -REVIEW-R<n>, -REPAIR-R2, -RECORD for the needs-dossier labels of the pinned LC-D69
          global-titles queue (2 labels per batch, LC-D69a; G001-G010 as proposed in the queue, then pairs in
          priorityRank order; then the labels the owner gave their own dossier, LC-D75a: G107 Plastic surgeon, whose
          AUTHOR unit the WIP cap does not hold back), and <LOnnn>-LEAN-* for any O*NET code still in Claude's lean
          lane (tools/lean_queue.py).
  alias   GALIAS-<label> for a queue label marked NEEDS_REVIEW: OWNER_BLOCKED (an alias of an alias needs the owner),
          except a label the owner ruled on (LC-D75a, tools/atlas_state.py D75_OWNER_DOSSIER), which goes lean.
  ingest  IG<nnn>-INGEST: 2 of the global labels not on the branch yet, from the pinned, unclassified ingest queue
          scope/CL-GLOBAL-INGEST-D72-r1.json (LC-D72j; source: the B018 hand-off zip, ASSIGNMENTS.json lane GLOBAL_V1).
          The worker writes ONE classification record scope/ingest/IG<nnn>.json (tools/ingest.py; never globals.json or
          the pinned LC-D69 queue) proposing ALIAS / NEEDS_DOSSIER / NEEDS_REVIEW under LC-D69g/LC-D70b; draft crosswalks
          are candidates only. Then IG<nnn>-INGEST-REVIEW-R1 (one independent review), IG<nnn>-INGEST-REPAIR-R2 and
          -REVIEW-R2 after a HOLD (same reviewer; a second HOLD: IG<nnn>-INGEST-OWNER), IG<nnn>-INGEST-RECORD for the
          reviewed ALIAS labels (a globalAliasCovered ledger whose mapFile is the record). Reviewed NEEDS_DOSSIER labels
          become lean batches IL<nnn>-LEAN-* (same number as the pair); NEEDS_REVIEW labels GALIAS-<label> (owner).
          The id is the label pair's fixed ingestBatch, so it never repeats.
Stable ids (LC-D72 r2): a unit id is never reused for different work. LO<nnn> lean-onet batches are numbered by their
position in the full pinned lane (done codes included). If a READY unit's lease is already DONE but its branch evidence
is missing (released --done without the result), the unit is re-issued as <id>-REDO<n> (n = 2, 3, ...): `next` never
offers a unit whose lease is DONE, and the queue never stalls on one. Review keys are slots: a reviewer keeps the slot
it leased (KEY1 or KEY2, in either order); a missing slot is offered whatever order the keys were filed in.
Done = branch evidence (certification in state/ATLAS-STATE.json, a READY hand-off wip/<batch>/r<n>/HANDOFF.json, an
attack audit, a review file) or a DONE lease. Status READY (dependencies done), WAITING, OWNER_BLOCKED (round > 5,
a lean batch still held after its one repair, a critical finding, NEEDS_REVIEW alias, no further depth scope).
Priority: finish before start (record, review, delta, repair, attack, then author, ingest: Little's law keeps work in
progress low), then the owner's order: pilot depth (scope order), the global-titles queue (pilot sectors first, then
reach and relevance, by priorityRank), O*NET lean lane, ingest.
Eligibility (who may NOT take a unit; sessions as recorded in leases, hand-offs, audits and reviews, as
tools/atlas_state.py judges them): the author (author or repair session) of a batch never attacks, reviews or records
it; an attacker never reviews or records it, nor attacks it again in a later round; a reviewer never holds both keys and
the second key runs on a different claude-* model; a delta re-check and a lean re-review go to the same reviewer
session; the recorder is none of author, attacker, reviewer. Only registered, active Claude workers take units.
LC-D74 (owner, live 2026-12-28): every role above is judged by WORKER IDENTITY (tools/worker.py independent: session
root and registry entry), not by session id; a lean or ingest review counts only from a worker independent of every
author/repair session; a live lease held by a worker no longer eligible does not block an eligible one. `next` rotates
among the top eligible units of the best stage per worker (rotation_key), so workers asking together get different units.
New authoring stops while open batches >= 2 x active Claude workers (at least 2; never idle, LC-D21)."""
import glob, hashlib, json, os, re, subprocess, sys

ROOT = os.environ.get("KF_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _rj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _rt(p):
    with open(p, encoding="utf-8") as f:
        return f.read()


def _rb(p):
    with open(p, "rb") as f:
        return f.read()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import worker as W  # noqa: E402
import lease as L  # noqa: E402
import ingest as I  # noqa: E402  (LC-D72j ingest records)

SCHEMA = "peopleworks.atlas.work-queue.v1"
OUT = ("state", "WORK-QUEUE.json")
TEMPLATES = ("runbooks", "templates")
GLOBAL_TOTAL = 1195
INGEST_QUEUE = I.QUEUE                 # LC-D72j: pinned, unclassified; an edit grants nothing (pinned in tools/ingest.py)
INGEST_QUEUE_SHA256 = I.QUEUE_SHA256
RECORD_BATCH_MAX = 10   # LC-D76a: batches one ledger may record (tools/atlas_state.py LC_D76_MAX_BATCHES)
STAGE = {"RECORD": 0, "DELTA": 1, "REVIEW": 1, "REPAIR": 2, "ATTACK": 3, "AUTHOR": 4, "INGEST": 5, "ALIAS": 6}
CLASS = {"depth": 0, "lean-global": 1, "lean-onet": 2, "lean-ingest": 3, "ingest": 4, "alias": 5}
MAX_ROUND, MAX_ATTACK = 5, 3
TEMPLATE_OF = {("depth", "AUTHOR"): "depth-author.txt", ("depth", "ATTACK"): "depth-attack.txt",
               ("depth", "REPAIR"): "depth-repair.txt", ("depth", "REVIEW"): "depth-review-key.txt",
               ("depth", "DELTA"): "depth-delta.txt", ("depth", "RECORD"): "depth-record.txt",
               ("lean", "AUTHOR"): "lean-author.txt", ("lean", "REVIEW"): "lean-review.txt",
               ("lean", "REPAIR"): "lean-author.txt", ("lean", "RECORD"): "lean-record.txt",
               ("alias", "ALIAS"): "global-alias.txt", ("ingest", "INGEST"): "ingest-titles.txt",
               ("ingest", "REPAIR"): "ingest-titles.txt", ("ingest", "REVIEW"): "ingest-review.txt",
               ("ingest", "RECORD"): "ingest-record.txt"}


def P(*a, root=None):
    return os.path.join(root or ROOT, *a)


def jload(p, default=None):
    try:
        return _rj(p)
    except Exception:  # noqa: BLE001
        return default


# --------------------------------------------------------------------------------------------- inputs (branch only)

def collect(root=None):
    """Everything the queue is derived from; tests pass a modified copy to derive()."""
    root = root or ROOT
    st = jload(P("state", "ATLAS-STATE.json", root=root), {}) or {}
    import atlas_state  # noqa: E402  (pinned scopes and queue)
    q = atlas_state.global_queue() or {}
    scopes = []
    for r in atlas_state.reopens():
        sc = r.get("scope") or {}
        scopes.append({"tag": r["tag"], "decision": "/".join(r["decision"]), "batches": [
            {"batch": b.get("batch"), "codes": [c.get("onetCode") for c in b.get("codes") or []],
             "titles": [c.get("title") for c in b.get("codes") or []], "order": b.get("order")} for b in sc.get("batches") or []]})
    try:
        import lean_queue  # noqa: E402
        done, a, _e, rows = lean_queue.load()
        nd = a["newDossiers"]["Claude"]
        lane = []
        for key in nd.get("order", ["heldTierA", "tierB", "tierC"]):
            lane += [c for c in nd.get(key, []) if c not in lane]
        title = {r["code"]: r["title"] for r in rows}
        onet_lane = [{"code": c, "title": title.get(c, "?"), "done": c in done} for c in lane]
    except Exception:  # noqa: BLE001
        onet_lane = []
    iq, iqp = ingest_queue(root)
    man = jload(P("ledgers", "MANIFEST.json", root=root), {}) or {}
    gres = set(((man.get("baseline") or {}).get("ids") or {}).get("globalResolution") or [])
    on_branch = {x.get("id") for x in jload(P("research", "RP-DOSSIER-PURPOSE", "globals.json", root=root), []) or [] if isinstance(x, dict)}
    iview = I.view(root)                                   # LC-D72j: valid classification records (scope/ingest/)
    on_branch |= {x["id"] for v in iview.values() for x in v["labels"]}
    for k in ("admittedIds", "leanCertifiedIds", "depthCertifiedIds", "globalAliasCoveredIds"):
        on_branch |= {i for i in st.get(k) or [] if str(i).startswith("PW-DISC-")}
    on_branch |= {i for i in gres if str(i).startswith("PW-DISC-")}
    return {"lean": sorted(set(st.get("leanCertifiedIds") or [])), "depth": sorted(set(st.get("depthCertifiedIds") or [])),
            "queue": [{"id": k, "title": v.get("title"), "method": v.get("method"), "needsDossier": bool(v.get("needsDossier")),
                       "priorityRank": v.get("priorityRank"), "proposedBatch": v.get("proposedBatch"), "sectors": v.get("sectors") or [],
                       "anchors": v.get("anchorOnetCodes") or [], "ownerDecision": v.get("ownerDecision")} for k, v in q.items()],
            "scopes": scopes, "onetLane": onet_lane, "globalsOnBranch": len({i for i in on_branch if i}),
            "globalIdsOnBranch": sorted(i for i in on_branch if i), "ingestQueue": iq, "ingestProblems": iqp,
            "ingest": iview, "galias": sorted(set(st.get("globalAliasCoveredIds") or [])),
            "certifiedCodes": sorted(set(st.get("admittedIds") or []) | set(st.get("leanCertifiedIds") or [])
                                     | set(st.get("depthCertifiedIds") or []) | set(((man.get("baseline") or {}).get("ids") or {}).get("canonical") or [])),
            "evidence": evidence(root), "leases": L.load_all(root), "workers": W.load_all(root),
            "latestLedger": ((man.get("order") or [{}])[-1]).get("file")}


def evidence(root=None):
    """Hand-offs, attack audits and review files on the branch, reduced to what the state machines need."""
    root = root or ROOT
    ev = {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}
    for p in sorted(glob.glob(P("wip", "*", "r*", "HANDOFF.json", root=root))):
        d = jload(p, {}) or {}
        m = re.search(r"wip/([A-Z0-9]+)/r(\d+)/HANDOFF\.json$", p.replace(os.sep, "/"))
        if m:
            ev["handoffs"].append({"batch": m.group(1), "rev": int(m.group(2)), "status": d.get("status"), "worker": d.get("worker"),
                                   "session": d.get("session"), "model": d.get("model"), "role": d.get("role"),
                                   "payloads": [{"id": x.get("id"), "sha256": x.get("sha256")} for x in d.get("payloads") or []],
                                   "path": os.path.relpath(p, root)})
    for p in sorted(glob.glob(P("reviews", "attacks", "AUDIT-A*-D*-r*.json", root=root))):
        m = re.search(r"AUDIT-A(\d+)-(D\d{3})-r(\d+)\.json$", p)
        d = jload(p, {}) or {}
        if m:
            s = d.get("summary") if isinstance(d.get("summary"), dict) else d
            ev["audits"].append({"batch": m.group(2), "k": int(m.group(1)), "rev": int(m.group(3)), "verdict": s.get("verdict"),
                                 "session": d.get("auditorSession") or s.get("auditorSession"), "critical": bool(d.get("critical")),
                                 "path": os.path.relpath(p, root)})
    for p in sorted(glob.glob(P("reviews", "LC-D36", "REVIEW-D*-r*-reviewer-*.json", root=root))):
        m = re.search(r"REVIEW-(D\d{3})-r(\d+)-reviewer-([A-Za-z0-9.-]+?)(-delta)?\.json$", p)
        d = jload(p, {}) or {}
        if m:
            ev["depthReviews"].append({"batch": m.group(1), "rev": int(m.group(2)), "result": d.get("result"), "session": d.get("reviewerSession"),
                                       "model": d.get("reviewerModel"), "delta": bool(m.group(4)), "critical": any(
                                           "[CRITICAL]" in str(h) for h in d.get("holdReasons") or []), "path": os.path.relpath(p, root)})
    for p in sorted(glob.glob(P("reviews", "LEAN", "REVIEW-*.json", root=root))):
        d = jload(p, {}) or {}
        pl = d.get("payload") if isinstance(d.get("payload"), dict) else {}
        if pl.get("sha256"):
            ev["leanReviews"].append({"sha256": pl.get("sha256"), "result": d.get("result"), "session": d.get("reviewerSession"),
                                      "model": d.get("reviewerModel"), "path": os.path.relpath(p, root)})
    return ev


# --------------------------------------------------------------------------------------------- batches

def global_batches(queue):
    """Stable batches of the needs-dossier labels: the queue's proposed G-batches, then pairs in priorityRank order.
    LC-D75a: labels the owner later gave their own dossier (ownerDecision) never enter those pairs, so G001-G106 keep
    their numbers and labels; they follow as batches of their own (at most 2 per batch, priorityRank order): G107."""
    nd = sorted([x for x in queue if x["needsDossier"]], key=lambda x: (x["priorityRank"] or 10 ** 9, x["id"]))
    groups, rest, owner = {}, [], []
    for x in nd:
        m = re.search(r"GLOBAL-(G\d{3})", str(x.get("proposedBatch") or ""))
        if x.get("ownerDecision"):
            owner.append(x)
            continue
        (groups.setdefault(m.group(1), []).append(x) if m else rest.append(x))
    n = max([int(g[1:]) for g in groups] or [0])
    for i in range(0, len(rest), 2):
        n += 1
        groups[f"G{n:03d}"] = rest[i:i + 2]
    for i in range(0, len(owner), 2):
        n += 1
        groups[f"G{n:03d}"] = owner[i:i + 2]
    return sorted(([b, v] for b, v in groups.items()), key=lambda bv: min(x["priorityRank"] or 10 ** 9 for x in bv[1]))


def unit(uid, cls, kind, role, batch, ids, titles, status, prio, deps=(), rev=None, why="", **elig):
    return {"id": uid, "class": cls, "kind": kind, "role": role, "batch": batch, "ids": list(ids), "titles": list(titles),
            "revision": rev, "status": status, "priority": prio, "dependsOn": list(deps), "why": why, "eligibility": elig}


def lease_done(leases, uid):
    return (leases.get(uid) or {}).get("state") == "DONE"


def reissue(u, leases):
    """A READY unit whose lease is DONE without its branch evidence is re-issued as <id>-REDO<n>: never offered as a
    DONE unit, never a stall (LC-D72 r2)."""
    if u["status"] != "READY" or not lease_done(leases, u["id"]):
        return u
    base, n, prev = u["id"], 1, u["id"]
    while lease_done(leases, prev if n == 1 else f"{base}-REDO{n}"):
        prev = base if n == 1 else f"{base}-REDO{n}"
        n += 1
    lz = leases.get(prev) or {}
    u["id"], u["reissueOf"] = f"{base}-REDO{n}", base
    u["why"] += (f" (re-issued: {prev} was released --done by {lz.get('worker')} at {lz.get('releasedUtc')} but its result is "
                 f"not on the branch, or is void under LC-D74; resume from its hand-off)")
    return u


def key_slots(b, revs, leases):
    """{slot: {session, model}} for the (at most two) reviewer sessions of a depth batch. A session keeps the KEY slot
    it leased (REVIEW-KEY<j> / DELTA-KEY<j>), whatever order the keys were filed in; reviews without a lease (history
    before LC-D72) fill the free slots in the order they were filed."""
    leased = {}
    for uid, d in sorted(leases.items()):
        m = re.match(rf"^{re.escape(b)}-DEPTH-(?:REVIEW|DELTA)-KEY([12])(?:-|$)", uid)
        if m:
            for h in list(d.get("history") or []) + ([d] if d.get("state") == "HELD" else []):
                if h.get("session"):
                    leased.setdefault(h["session"], int(m.group(1)))
    sessions, model = [], {}
    for r in revs:
        if r["session"] and r["session"] not in sessions:
            sessions.append(r["session"])
            model[r["session"]] = r["model"]
    sessions = sessions[:2]
    keys = {}
    for s in sessions:
        j = leased.get(s)
        if j and j not in keys:
            keys[j] = {"session": s, "model": model[s]}
    for s in sessions:
        if s not in [k["session"] for k in keys.values()]:
            keys[next(j for j in (1, 2) if j not in keys)] = {"session": s, "model": model[s]}
    return keys


def lean_batch(b, labels, data, cls, order):
    ids, titles = [x["id"] for x in labels], [x["title"] for x in labels]
    ev, leases = data["evidence"], data["leases"]
    if all(i in set(data["lean"]) for i in ids):
        return [], True
    hos = sorted([h for h in ev["handoffs"] if h["batch"] == b and h["status"] == "READY"], key=lambda h: h["rev"])
    base = dict(cls=cls, kind="lean", batch=b, ids=ids, titles=titles)
    pr = (order,)
    if not hos:  # an AUTHOR lease DONE without a READY hand-off is re-issued (reissue), never a stall
        return [unit(f"{b}-LEAN-AUTHOR", role="AUTHOR", status="READY", prio=pr, rev=1, why="next needs-dossier labels of the LC-D69 queue (2 per batch)", **base)], False
    h = hos[-1]
    shas = {x["sha256"] for x in h["payloads"] if x.get("sha256")}
    # LC-D74: a review counts only from a worker independent of every author/repair session of the batch (different
    # session root, different registered entry); a reviewer who also repaired the batch is void as its reviewer
    authors = [x.get("session") for x in hos if x.get("session")]
    ws = data.get("workers") or {}
    indep = lambda r: all(W.independent(r.get("session"), a, ws)[0] for a in authors)  # noqa: E731
    revs = [r for r in ev["leanReviews"] if r["sha256"] in shas and indep(r)]
    first = [r for r in ev["leanReviews"] if r["sha256"] in {x["sha256"] for x in hos[0]["payloads"] if x.get("sha256")}]
    req = first[0]["session"] if first and h["rev"] > 1 else None
    reset = ""
    if req and not indep(first[0]):
        req, reset = None, (f" (LC-D74: the round-1 reviewer {first[0]['session']} also authored or repaired this batch, so the "
                            "re-check goes to another independent worker)")
    # LC-D74 r4 (G002, reported by Claude-Gauss): only the dossier payloads of the batch labels take a review; a hand-off
    # may also carry followups-<batch> (no review is ever written for it), which kept a fully PASSed batch re-offered for review
    dossiers = [x for x in h["payloads"] if x.get("id") in set(ids)] or h["payloads"]
    if revs and all(any(r["sha256"] == x["sha256"] and r["result"] == "PASS" for r in revs) for x in dossiers):
        return [unit(f"{b}-LEAN-RECORD", role="RECORD", status="READY", prio=pr, rev=h["rev"], deps=[f"{b}-LEAN-REVIEW-R{h['rev']}"],
                     why="every label PASS on the current payload (LC-D52a one independent review)", **base)], False
    if any(r["result"] == "HOLD" for r in revs):
        if h["rev"] >= 2:
            return [unit(f"{b}-LEAN-OWNER", role="REVIEW", status="OWNER_BLOCKED", prio=pr, rev=h["rev"],
                         why="still held after its one repair: goes to the owner (authoring/LEAN_BRIEF.md)", **base)], False
        return [unit(f"{b}-LEAN-REPAIR-R2", role="REPAIR", status="READY", prio=pr, rev=2, deps=[f"{b}-LEAN-REVIEW-R1"],
                     why="reviewer HOLD: one repair, then the same reviewer re-checks", **base)], False
    return [unit(f"{b}-LEAN-REVIEW-R{h['rev']}", role="REVIEW", status="READY", prio=pr, rev=h["rev"],
                 deps=[f"{b}-LEAN-{'AUTHOR' if h['rev'] == 1 else 'REPAIR-R2'}"], requiredSession=req,
                 why="READY hand-off waiting for its independent review" + (" (same reviewer as round 1)" if req else "") + reset, **base)], False


def depth_batch(b, codes, titles, data, order):
    ev, leases = data["evidence"], data["leases"]
    if all(c in set(data["depth"]) for c in codes):
        return [], True
    base = dict(cls="depth", kind="depth", batch=b, ids=codes, titles=titles)
    pr = (order,)
    hos = sorted([h for h in ev["handoffs"] if h["batch"] == b and h["status"] == "READY"], key=lambda h: h["rev"])
    if not hos:  # an AUTHOR lease DONE without a READY hand-off is re-issued (reissue), never a stall
        return [unit(f"{b}-DEPTH-AUTHOR", role="AUTHOR", status="READY", prio=pr, rev=1, why="owner-approved depth batch, not certified", **base)], False
    n = hos[-1]["rev"]
    audits = sorted([a for a in ev["audits"] if a["batch"] == b], key=lambda a: a["k"])
    revs = sorted([r for r in ev["depthReviews"] if r["batch"] == b], key=lambda r: (r["rev"], r["path"]))
    # a critical finding goes to the owner whoever filed it (LC-D74 r2 backlog: judged before the independence filter, so
    # a critical flagged by a reviewer who is not independent is never lost)
    if any(a["critical"] for a in audits) or any(r["critical"] for r in revs):
        return [unit(f"{b}-DEPTH-OWNER", role="REVIEW", status="OWNER_BLOCKED", prio=pr, rev=n, why="critical finding: goes to the owner (LC-D38c/LC-D50c)", **base)], False
    # LC-D74: a review key counts only from a worker independent of every author/repair and attack session of the batch
    ws = data.get("workers") or {}
    others = [h.get("session") for h in hos if h.get("session")] + [a.get("session") for a in audits if a.get("session")]
    revs = [r for r in revs if all(W.independent(r.get("session"), o, ws)[0] for o in others)]
    review_stage = False
    if not audits:
        return [unit(f"{b}-DEPTH-ATTACK-A1", role="ATTACK", status="READY", prio=pr, rev=n, deps=[f"{b}-DEPTH-AUTHOR"], why="attack round 1 (LC-D19, at most 3)", **base)], False
    a = audits[-1]
    if a["rev"] == n and a["verdict"] in ("FIT", "OWNER_EXCEPTION"):
        review_stage = True
    elif a["rev"] == n:
        return [unit(f"{b}-DEPTH-REPAIR-R{n + 1}", role="REPAIR", status="READY", prio=pr, rev=n + 1, deps=[f"{b}-DEPTH-ATTACK-A{a['k']}"],
                     why=f"attack A{a['k']} NOT_FIT: repair the class across both records" + ("; then review round 2 (LC-D38c)" if a["k"] >= MAX_ATTACK else ""), **base)], False
    elif a["k"] < MAX_ATTACK and a["verdict"] not in ("FIT", "OWNER_EXCEPTION"):
        return [unit(f"{b}-DEPTH-ATTACK-A{a['k'] + 1}", role="ATTACK", status="READY", prio=pr, rev=n, deps=[f"{b}-DEPTH-REPAIR-R{n}"],
                     why=f"attack round {a['k'] + 1} on the repaired r{n}", **base)], False
    else:
        review_stage = True
    assert review_stage
    rounds = sorted({r["rev"] for r in revs})
    keys = key_slots(b, revs, leases)  # slot -> reviewer; the same two stay with the batch (LC-D50a)
    cur = [r for r in revs if r["rev"] == n]
    if len(cur) >= 2 and all(r["result"] == "PASS" for r in cur) and len({r["session"] for r in cur}) >= 2:
        return [unit(f"{b}-DEPTH-RECORD", role="RECORD", status="READY", prio=pr, rev=n, why="two PASS keys on the same payload (LC-D36)", **base)], False
    if cur and any(r["result"] == "HOLD" for r in cur):
        if len(rounds) >= MAX_ROUND:
            return [unit(f"{b}-DEPTH-OWNER", role="REVIEW", status="OWNER_BLOCKED", prio=pr, rev=n,
                         why=f"review round {len(rounds) + 1} needs an owner decision (LC-D50c: no owner question until round 6)", **base)], False
        return [unit(f"{b}-DEPTH-REPAIR-R{n + 1}", role="REPAIR", status="READY", prio=pr, rev=n + 1, why="reviewer HOLD: patch, then delta re-checks by the same reviewers (LC-D47/LC-D50)", **base)], False
    out = []
    done_sessions = {r["session"] for r in cur}
    for j in sorted(keys):
        k = keys[j]
        if k["session"] in done_sessions:
            continue
        kind = "DELTA" if rounds and n > rounds[0] else "REVIEW"
        uid = f"{b}-DEPTH-DELTA-KEY{j}-R{n}" if kind == "DELTA" else f"{b}-DEPTH-REVIEW-KEY{j}"
        out.append(unit(uid, role=kind, status="READY", prio=pr, rev=n, keySlot=j, requiredSession=k["session"] if kind == "DELTA" else None,
                        why=("delta re-check of the change by the same reviewer (LC-D50a)" if kind == "DELTA" else f"review key {j} of 2"), **base))
    for j in (1, 2):  # every slot nobody holds yet, in either order (KEY2 may be filed before KEY1)
        if j in keys:
            continue
        other = [k for i, k in keys.items() if i != j]
        extra = {"modelMustDiffer": other[0]["model"]} if other else {}
        out.append(unit(f"{b}-DEPTH-REVIEW-KEY{j}", role="REVIEW", status="READY", prio=pr, rev=n, keySlot=j,
                        why=(f"review key {j} of 2: a different claude-* model from the other key" if other else
                             f"review key {j} of 2 (LC-D36: different claude-* models, neither author nor attacker)"), **extra, **base))
    return out, False


def ingest_queue(root=None):
    """(labels, problems) from the pinned LC-D72j ingest queue; labels is None when it is missing or altered."""
    by_id, _b, errs = I.queue(root)
    if not by_id:
        return None, errs
    return [{"id": x.get("id"), "title": x.get("title"), "batch": x.get("ingestBatch")} for x in by_id.values()], errs


def ingest_units(labels, on_branch_ids, iview=None, galias=(), data=None):
    """IG<nnn>-INGEST for each fixed pair (ingestBatch) of the pinned ingest queue with a label still not on the branch;
    the id is the pair's own, so it never repeats as labels land (LC-D72 r2, LC-D72j). A pair with a valid record
    (tools/ingest.py) moves on: REVIEW -> REPAIR/OWNER or RECORD (reviewed ALIAS labels not yet recorded), and its
    reviewed NEEDS_DOSSIER labels become the lean batch IL<nnn> (LC-D72 r3)."""
    groups = {}
    for x in labels or []:
        groups.setdefault(x["batch"], []).append(x)
    out = []
    for i, (b, xs) in enumerate(sorted(groups.items())):
        v = (iview or {}).get(b)
        if v is not None:
            out += ingest_record_units(b, v, set(galias), (i,), data)
            continue
        miss = [x for x in xs if x["id"] not in on_branch_ids]
        if not miss:
            continue
        out.append(unit(f"{b}-INGEST", "ingest", "ingest", "INGEST", b, [x["id"] for x in miss], [x["title"] for x in miss], "READY", (i,),
                        why="global labels not on the branch yet (pinned LC-D72j ingest queue): bring the titles onto the branch "
                            "and propose ALIAS / NEEDS_DOSSIER under LC-D69g/LC-D70b; draft crosswalks are candidates only"))
    return out


def ingest_record_units(b, v, galias, prio, data):
    """Units of a pair whose classification record is on the branch (tools/ingest.py view)."""
    ids, titles = [x["id"] for x in v["labels"]], [x["title"] for x in v["labels"]]
    base = dict(cls="ingest", kind="ingest", batch=b, ids=ids, titles=titles)
    rev, st = v["revision"], v["state"]
    if st == "CLASSIFIED":
        return [unit(f"{b}-INGEST-REVIEW-R{rev}", role="REVIEW", status="READY", prio=prio, rev=rev,
                     deps=[f"{b}-INGEST" if rev == 1 else f"{b}-INGEST-REPAIR-R2"], requiredSession=v["requiredReviewer"],
                     why="classification record on the branch, waiting for its one independent review (LC-D69g map review)"
                         + (" by the reviewer of round 1" if v["requiredReviewer"] else ""), **base)]
    if st == "HOLD":
        return [unit(f"{b}-INGEST-REPAIR-R2", role="REPAIR", status="READY", prio=prio, rev=2, deps=[f"{b}-INGEST-REVIEW-R1"],
                     why="reviewer HOLD: one repair (revision 2), then the same reviewer re-checks", **base)]
    if st == "OWNER":
        return [unit(f"{b}-INGEST-OWNER", role="REVIEW", status="OWNER_BLOCKED", prio=prio, rev=rev,
                     why="still held after its one repair: goes to the owner (DECISION_NEEDED)", **base)]
    out = []
    alias = [x for x in v["labels"] if x["method"] == "ALIAS" and x["id"] not in galias]
    cert = (data or {}).get("certifiedCodes")
    if cert is not None:  # LC-D72 r3 backlog: an ALIAS whose anchor is not certified (e.g. an LC-D66a alias-only 'All Other'
        for x in [x for x in alias if (x.get("anchorOnetCodes") or [None])[0] not in cert]:   # code) is never recordable
            out.append(unit(f"GALIAS-{x['id'][-16:].upper()}", "alias", "alias", "ALIAS", x["id"], [x["id"]], [x["title"]], "OWNER_BLOCKED", (0,),
                            why=f"ALIAS in {v['file']} to {x.get('anchorOnetCodes')}, which is not breadth-, lean- or depth-certified "
                                "(atlas_state would refuse it: GALIAS_CANONICAL_UNCERTIFIED; an alias of an alias is NEEDS_REVIEW, an owner question)"))
        alias = [x for x in alias if (x.get("anchorOnetCodes") or [None])[0] in cert]
    if alias:
        out.append(unit(f"{b}-INGEST-RECORD", role="RECORD", status="READY", prio=prio, rev=rev, deps=[f"{b}-INGEST-REVIEW-R{rev}"],
                        why="reviewed ALIAS label(s): record them in a globalAliasCovered ledger (mapFile = the record; LC-D69g)",
                        cls="ingest", kind="ingest", batch=b, ids=[x["id"] for x in alias], titles=[x["title"] for x in alias]))
    for x in v["labels"]:
        if x["method"] == "NEEDS_REVIEW":
            out.append(unit(f"GALIAS-{x['id'][-16:].upper()}", "alias", "alias", "ALIAS", x["id"], [x["id"]], [x["title"]], "OWNER_BLOCKED", (0,),
                            why=f"NEEDS_REVIEW in {v['file']}: an owner question (alias of an LC-D66a alias, or an anchor excluded for v1)"))
    nd = [{"id": x["id"], "title": x["title"]} for x in v["labels"] if x["method"] == "NEEDS_DOSSIER"]
    if nd and data is not None:
        us, _done = lean_batch("IL" + b[2:], nd, data, "lean-ingest", prio[0])
        for u in us:
            u["why"] += f" (reviewed NEEDS_DOSSIER labels of {v['file']}, LC-D72j)"
        out += us
    return out


def derive(data):
    units, done_batches, problems = [], 0, []
    for si, sc in enumerate(data["scopes"]):
        for b in sc["batches"]:
            us, done = depth_batch(b["batch"], b["codes"], b["titles"], data, (si, b.get("order") or 0))
            units += us
            done_batches += done
    gb = global_batches(data["queue"])
    for i, (b, labels) in enumerate(gb):
        us, done = lean_batch(b, labels, data, "lean-global", i)
        od = sorted({x["ownerDecision"] for x in labels if x.get("ownerDecision")})
        for u in us if od else ():  # LC-D75a: an owner-ruled NEEDS_REVIEW label, offered as its own lean batch
            u["eligibility"]["ownerDecision"] = od[0]
            u["why"] += f" ({'/'.join(od)}: the owner gave this queue label its own dossier; never an alias)"
        units += us
        done_batches += done
    lane = data["onetLane"]  # LO<nnn> = position of the pair in the FULL pinned lane: stable as codes get done
    for i in range(0, len(lane), 2):
        pair = [x for x in lane[i:i + 2] if not x["done"]]
        if not pair:
            continue
        b = f"LO{i // 2 + 1:03d}"
        us, done = lean_batch(b, [{"id": x["code"], "title": x["title"]} for x in pair], data, "lean-onet", i // 2)
        units += us
    for x in data["queue"]:
        if x["method"] == "NEEDS_REVIEW":
            units.append(unit(f"GALIAS-{x['id'][-16:].upper()}", "alias", "alias", "ALIAS", x["id"], [x["id"]], [x["title"]], "OWNER_BLOCKED", (0,),
                              why="NEEDS_REVIEW: its anchor is only an LC-D66a alias; an alias of an alias needs an owner answer (LC-D69g)"))
    for u in ingest_units(data.get("ingestQueue"), set(data.get("globalIdsOnBranch") or []), data.get("ingest"),
                          data.get("galias") or (), data):
        units.append(u)
    problems += list(data.get("ingestProblems") or [])
    units = [reissue(u, data["leases"]) for u in units]
    for u in units:
        u["rank"] = [STAGE.get(u["role"], 9), CLASS.get(u["class"], 9), *u["priority"], u["id"]]
        u.pop("priority")
        if u["status"] != "OWNER_BLOCKED":
            u["eligibility"].setdefault("claudeOnly", True)
    units.sort(key=lambda u: (0 if u["status"] == "READY" else 1 if u["status"] == "WAITING" else 2, u["rank"]))
    for i, u in enumerate(units, 1):
        u["queuePosition"] = i
    return units, done_batches, problems


def active_claude(workers):
    """Active Claude workers, the legacy coordinator account included."""
    return sorted(n for n, e in workers.items() if e.get("status") == "active" and W.is_claude(e))


def wip_cap(workers):
    return max(2, 2 * len(active_claude(workers)))


def open_batches(units):
    """Batches past authoring and not yet recorded (pick() adds batches whose AUTHOR unit holds a live lease)."""
    return sorted({u["batch"] for u in units if u["role"] not in ("AUTHOR", "INGEST", "ALIAS") and u["status"] != "OWNER_BLOCKED"})


def doc(data):
    units, done_batches, problems = derive(data)
    counts = {}
    for u in units:
        counts.setdefault(u["status"], {}).setdefault(u["role"], 0)
        counts[u["status"]][u["role"]] += 1
    return {"schema": SCHEMA,
            "generatedBy": "tools/work_queue.py build (LC-D72b); derived from the branch (state, pinned scopes, wip hand-offs, audits, reviews, leases); never edited by hand",
            "asOfLedger": data.get("latestLedger"),
            "rule": __doc__.split("Unit types")[0].strip().splitlines()[0],
            "priorityRule": "finish before start (RECORD, DELTA/REVIEW, REPAIR, ATTACK, AUTHOR, INGEST), then owner order: depth scope order, LC-D69 global queue priorityRank (pilot sectors first, then reach/relevance), O*NET lean lane, ingest",
            "wipCap": {"value": wip_cap(data["workers"]), "openBatches": open_batches(units),
                       "rule": "no new AUTHOR unit is offered while open batches >= 2 x active Claude workers (min 2, LC-D21 never idle)"},
            "counts": {"units": len(units), "ready": sum(1 for u in units if u["status"] == "READY"),
                       "waiting": sum(1 for u in units if u["status"] == "WAITING"),
                       "ownerBlocked": sum(1 for u in units if u["status"] == "OWNER_BLOCKED"),
                       "doneBatches": done_batches, "byStatusRole": counts,
                       "remainingLabels": sum(len(u["ids"]) for u in units if u["kind"] == "lean" and u["role"] == "AUTHOR"),
                       "globalsNotOnBranch": max(0, GLOBAL_TOTAL - data["globalsOnBranch"])},
            "units": units, "problems": problems}


def build(root=None, data=None):
    d = doc(data or collect(root))
    p = P(*OUT, root=root)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    body = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
    with open(p, "w", encoding="utf-8") as f:
        f.write(body)
    return d


# --------------------------------------------------------------------------------------------- eligibility

def roles_in_batch(batch, data):
    """[(role, session, model, keySlot)] everyone who has played a role in the batch, from leases and branch evidence."""
    out = []
    for uid, d in data["leases"].items():
        if not uid.startswith(batch + "-"):
            continue
        slot = re.search(r"KEY(\d)", uid)
        for h in list(d.get("history") or []) + ([d] if d.get("state") == "HELD" else []):
            role = L.unit_role(uid)
            out.append(("AUTHOR" if role == "INGEST" else role, h.get("session"), h.get("model"), int(slot.group(1)) if slot else None, h.get("worker")))
    v = (data.get("ingest") or {}).get(batch)
    if v:  # LC-D72j: the classification record's author and every reviewer of the pair
        out.append(("AUTHOR", v.get("authorSession"), v.get("authorModel"), None, v.get("authorWorker")))
        out += [("AUTHOR", s, None, None, None) for s in v.get("authorSessions") or [] if s != v.get("authorSession")]  # LC-D74 r2
        out += [("REVIEW", r.get("session"), r.get("model"), None, None) for r in v.get("allReviews") or []]
    ev = data["evidence"]
    for h in ev["handoffs"]:
        if h["batch"] == batch:
            out.append(("AUTHOR" if h.get("role") in (None, "AUTHOR", "REPAIR") else h["role"], h.get("session"), h.get("model"), None, h.get("worker")))
    for a in ev["audits"]:
        if a["batch"] == batch:
            out.append(("ATTACK", a.get("session"), None, None, None))
    for r in ev["depthReviews"]:
        if r["batch"] == batch:
            out.append(("REVIEW", r.get("session"), r.get("model"), None, None))
    shas = {x.get("sha256") for h in ev["handoffs"] if h["batch"] == batch for x in h.get("payloads") or [] if x.get("sha256")}
    for r in ev.get("leanReviews") or []:  # LC-D74: a lean reviewer is known by its review file too, not only by its lease
        if r.get("sha256") in shas:
            out.append(("REVIEW", r.get("session"), r.get("model"), None, None))
    return [x for x in out if x[1]]


def check_eligible(u, worker, session, model, data):
    """(ok, reason) for one unit and one actor."""
    if u["status"] == "OWNER_BLOCKED":
        return False, f"OWNER_BLOCKED {u['id']}: {u['why']}"
    e = data["workers"].get(worker)
    if not e or e.get("status") != "active":
        return False, f"UNREGISTERED_WORKER {worker}: register first (runbooks/JOIN.md)"
    if not W.is_claude(e):
        return False, f"NOT_CLAUDE {worker}: Claude-lane units only for Claude workers (LC-D36/LC-D68/LC-D69)"
    if model and not str(model).startswith("claude-"):
        return False, f"NOT_CLAUDE_MODEL {model}"
    roles = roles_in_batch(u["batch"], data)
    ws = data.get("workers") or {}
    # LC-D74 (owner, live 2026-12-28): roles are judged by WORKER IDENTITY, not by full session id: every role held in the
    # batch by the same session root or by another root of the same registered worker entry is this actor's role too
    same = lambda s2: not W.independent(session, s2, ws)[0]  # noqa: E731
    mine = {r[0] for r in roles if same(r[1])}
    el = u["eligibility"]
    if el.get("requiredSession") and session != el["requiredSession"]:
        return False, f"SAME_REVIEWER_ONLY {u['id']}: the re-check goes to the reviewer session {el['requiredSession']} (LC-D47/LC-D50a, LEAN_BRIEF)"
    role = u["role"]
    if role in ("AUTHOR", "REPAIR"):
        bad = mine & {"ATTACK", "REVIEW", "DELTA", "RECORD"}
        if bad:
            return False, f"ROLE_CONFLICT {u['id']}: worker {W.worker_of(session, ws)} (session {session}, LC-D74 by worker identity) was {sorted(bad)} of {u['batch']}"
    elif role == "ATTACK":
        bad = mine & {"AUTHOR", "REPAIR", "REVIEW", "DELTA", "RECORD", "ATTACK"}
        if bad:
            return False, f"ROLE_CONFLICT {u['id']}: worker {W.worker_of(session, ws)} (session {session}, LC-D74 by worker identity) was {sorted(bad)} of {u['batch']} (an attacker attacks one round only and never authors, reviews or records)"
    elif role in ("REVIEW", "DELTA"):
        bad = mine & {"AUTHOR", "REPAIR", "ATTACK", "RECORD"}
        if bad:
            return False, f"ROLE_CONFLICT {u['id']}: worker {W.worker_of(session, ws)} (session {session}, LC-D74 by worker identity) was {sorted(bad)} of {u['batch']} (LC_D36_SELF_REVIEW / ATTACKER_REVIEWED)"
        slot = el.get("keySlot")
        if slot:
            other = [r for r in roles if r[0] in ("REVIEW", "DELTA") and r[3] not in (None, slot)]
            # a fresh key goes to a session that holds no other key: neither a lease on the other slot nor a review filed
            # in this batch (reviews carry no slot), whichever key was filed first
            if not el.get("requiredSession") and any(r[0] in ("REVIEW", "DELTA") and same(r[1]) and r[3] != slot for r in roles):
                return False, f"BOTH_KEYS {u['id']}: {W.worker_of(session, ws)} ({session}) holds the other key (LC-D36 two reviewers; LC-D74 two workers)"
            models = {r[2] for r in other if r[2]} | ({el["modelMustDiffer"]} if el.get("modelMustDiffer") else set())
            if model and model in models and not el.get("requiredSession"):
                return False, f"SAME_MODEL {u['id']}: the other key runs on {model}; the two keys need different claude-* models (LC_D36_SAME_MODEL)"
            if not model and models:
                return False, f"MODEL_REQUIRED {u['id']}: give --model; the other key runs on {sorted(models)}"
    elif role == "RECORD":
        bad = mine & {"AUTHOR", "REPAIR", "ATTACK", "REVIEW", "DELTA"}
        if bad:
            return False, f"ROLE_CONFLICT {u['id']}: worker {W.worker_of(session, ws)} (session {session}, LC-D74 by worker identity) was {sorted(bad)} of {u['batch']} (LC_D36_SELF_RECORDED)"
    return True, "ELIGIBLE"


def eligibility(uid, worker, session, model, root=None, data=None):
    data = data or collect(root)
    units, _d, _p = derive(data)
    u = next((x for x in units if x["id"] == uid), None)
    if not u:
        return False, f"UNKNOWN_UNIT {uid}: not in the work queue (done, not yet due, or misspelt; see work_queue.py list)"
    if u["status"] == "WAITING":
        return False, f"WAITING {uid}: depends on {u['dependsOn']}"
    return check_eligible(u, worker, session, model, data)


# --------------------------------------------------------------------------------------------- next + brief

def fill(text, m):
    for k, v in m.items():
        text = text.replace("{{" + k + "}}", str(v))
    return text


def brief(u, worker, session, model, data, root=None):
    kind = "lean" if u["kind"] == "lean" else u["kind"]
    name = TEMPLATE_OF.get((kind, u["role"]))
    head = os.path.join(root or ROOT, *TEMPLATES, "_common.txt")
    body = os.path.join(root or ROOT, *TEMPLATES, name) if name else None
    e = data["workers"].get(worker) or {}
    rev = u.get("revision") or 1
    m = {"UNIT": u["id"], "BATCH": u["batch"], "batch": u["batch"].lower(), "IDS": " ".join(u["ids"]) or "-",
         "TITLES": " / ".join(u["titles"]), "REV": rev, "PREV_REV": max(1, rev - 1), "WORKER": worker, "SESSION": session,
         "MODEL": model or (e.get("models") or ["claude-?"])[0], "DRIVE": e.get("driveFolder") or f"{worker}/",
         "WIP": f"wip/{u['batch']}/r{rev}", "KEY": u["eligibility"].get("keySlot") or "-", "WHY": u["why"],
         "REQUIRED_SESSION": u["eligibility"].get("requiredSession") or "-", "ROLE": u["role"],
         "OTHER_MODEL": u["eligibility"].get("modelMustDiffer") or "-",
         "RECORD": "/".join(I.REC_DIR + (u["batch"] + ".json",)), "INGEST_REVIEW_DIR": "/".join(I.REV_DIR)}
    parts = []
    for p in (head, body):
        if p and os.path.exists(p):
            parts.append(fill(_rt(p), m))
    return "\n".join(parts) if parts else f"(no template for {kind}/{u['role']})"


ROTATE_POOL = 4  # LC-D74: rotate among this many top eligible units of the same stage (at least the number of workers)


def rotation_key(worker, session, uid):
    """A per-worker order among equally urgent units: workers asking at the same moment get different first units,
    so they stop racing for the same lease (LEASE_HELD). Deterministic, so `next` and `claim` agree."""
    return hashlib.sha256(f"{worker}|{str(session or '').split('/', 1)[0]}|{uid}".encode()).hexdigest()


def pick(worker, session, model, data, n=1, at=None, rotate=True):
    """The next eligible units for this worker. LC-D74: among the top eligible units of the best stage (finish before
    start still wins: a RECORD is never displaced by a REVIEW), the order is rotated per worker (rotation_key), pool size
    max(ROTATE_POOL, active Claude workers), so N workers asking together get N different units."""
    units, _d, _p = derive(data)
    at = at or L.now()
    cap = wip_cap(data["workers"])
    opened = sorted(set(open_batches(units)) | {u["batch"] for u in units if u["role"] == "AUTHOR" and L.live(data["leases"].get(u["id"]), at)})
    pool_n = max(ROTATE_POOL, len(active_claude(data["workers"])))
    out, skipped = [], []
    for u in units:
        if u["status"] != "READY":
            continue
        lz = data["leases"].get(u["id"])
        if (lz or {}).get("state") == "DONE":  # never offer a DONE unit (derive re-issues it; belt and braces)
            skipped.append(f"{u['id']}: lease DONE")
            continue
        if L.live(lz, at) and lz.get("worker") == worker:
            # LC-D76 (workers' SYSTEM_ISSUES 2026-12-28): a unit this worker already holds (any of its sessions) is never
            # offered again as NEXT; `next` lists it as HELD (held_by_me) so the worker resumes it instead of re-claiming
            skipped.append(f"{u['id']}: held by you ({lz.get('session')}, token {lz.get('token')}, until {lz.get('expiresUtc')})")
            continue
        if L.live(lz, at):
            if not holder_ineligible(u, lz, data):
                skipped.append(f"{u['id']}: leased by {lz.get('worker')} until {lz.get('expiresUtc')}")
                continue
        # LC-D75a: the owner asked to unblock this one label, so its AUTHOR unit is not held back by the cap
        if u["role"] == "AUTHOR" and len(opened) >= cap and u["batch"] not in opened and not u["eligibility"].get("ownerDecision"):
            skipped.append(f"{u['id']}: WIP cap {cap} reached ({len(opened)} open batches): finish open work first")
            continue
        ok, why = check_eligible(u, worker, session, model, data)
        if not ok:
            skipped.append(why)
            continue
        out.append(u)
        if not rotate and len(out) >= n:
            break
        if rotate and len(out) >= max(n, pool_n) and u["rank"][0] != out[0]["rank"][0]:
            break
    if rotate and out:
        top = [u for u in out if u["rank"][0] == out[0]["rank"][0]][:max(n, pool_n)]
        rest = [u for u in out if u not in top]
        out = sorted(top, key=lambda u: rotation_key(worker, session, u["id"])) + rest
    return out[:n], skipped


def held_by_me(worker, data, at=None):
    """LC-D76: the live leases this worker holds (any session), unit id -> lease; `next` prints them as HELD, never NEXT."""
    at = at or L.now()
    return {uid: lz for uid, lz in sorted(data["leases"].items()) if L.live(lz, at) and lz.get("worker") == worker}


def origin_leases(root=None, branch=None):
    """LC-D76/LC-D76a: the leases in force, unit id -> lease: tools/lease.py pushed_view (the lease ref
    refs/remotes/origin/atlas-leases and the old path leases/ of origin/<branch>, as last fetched, resolved by the
    LC-D76a r2 cutover rules). A lease is in force only once
    pushed, and a checkout that has not fetched since a peer's claim or release shows stale leases (workers'
    SYSTEM_ISSUES: `next` offered units leased seconds earlier by peers). {} when there is no such ref (tests, CI)."""
    return L.pushed_view(root or ROOT, branch)


def fresh_leases(local, pushed):
    """LC-D76: the newer of each lease: the pushed copy wins unless the local one carries a higher fencing token (a local
    claim that is not pushed is not in force, and the queue never offers on the strength of one)."""
    out = dict(local)
    for uid, d in pushed.items():
        lo = out.get(uid)
        if lo is None or int(d.get("fencing") or d.get("token") or 0) >= int(lo.get("fencing") or lo.get("token") or 0):
            out[uid] = d
    return out


def behind_origin(root=None, branch=None):
    """Commits on origin/<branch> (as last fetched) that the checkout does not have (0 when unknown)."""
    import subprocess
    root, branch = root or ROOT, branch or os.environ.get("KF_BRANCH", "atlas-coordination")
    r = subprocess.run(["git", "rev-list", "--count", f"HEAD..origin/{branch}"], cwd=root, capture_output=True, text=True)
    return int(r.stdout.strip()) if r.returncode == 0 and r.stdout.strip().isdigit() else 0


def block_summary(worker, session, model, data, skipped, at=None):
    """LC-D74 r4: why `next` offers nothing, in a few lines: the WIP cap (open batches count whoever may clear them) and
    how many of the open batches this worker can never clear (it held a role in them: other workers must review or
    record them), then the refusals grouped by code."""
    units, _d, _p = derive(data)
    at = at or L.now()
    cap = wip_cap(data["workers"])
    opened = sorted(set(open_batches(units)) | {u["batch"] for u in units if u["role"] == "AUTHOR" and L.live(data["leases"].get(u["id"]), at)})
    lines = []
    if len(opened) >= cap:
        ready = {}
        for u in units:
            if u["status"] == "READY" and u["batch"] in set(opened):
                ready.setdefault(u["batch"], []).append(u)
        mine = [b for b in opened if ready.get(b) and not any(check_eligible(u, worker, session, model, data)[0] for u in ready[b])]
        ing = [b for b in opened if b.startswith("IG")]
        lines.append(f"WIP_CAP {len(opened)} open batches >= cap {cap} (2 x {len(active_claude(data['workers']))} active Claude workers): "
                     f"no new AUTHOR unit is offered to anyone until open batches drop below {cap}. Open: {len(ing)} ingest pair(s), "
                     f"{len(opened) - len(ing)} lean/depth batch(es). {len(mine)} of them {worker} may not clear (it held a role in "
                     "them, LC-D74, or their re-check belongs to another reviewer): only other workers can review or record those, so ask the coordinator to bring an independent "
                     "worker online rather than authoring past the cap.")
    codes = {}
    for x in skipped:
        k = "WIP cap" if "WIP cap" in x else ("leased" if ": leased by " in x else ("lease DONE" if x.endswith(": lease DONE") else x.split()[0]))
        codes[k] = codes.get(k, 0) + 1
    if codes:
        lines.append("REFUSED " + ", ".join(f"{k} {n}" for k, n in sorted(codes.items(), key=lambda kv: (-kv[1], kv[0]))))
    return lines


def lease_holder_ineligible(uid, root=None, data=None, units=None):
    """(True, reason) when the live holder of unit uid may no longer hold it under the current rules (LC-D74). units:
    derive(data)[0] when the caller already has it (LC-D76: tools/independence_audit.py asks for every held lease)."""
    cur = L.load(uid, root)
    if L.is_fence(cur) or L.fence_void(cur):
        return False, ""  # LC-D76a r2/r3: a cutover fence is never taken over (an old lease tool asks this before claiming)
    data = data or collect(root)
    lz = data["leases"].get(uid)
    u = next((x for x in (derive(data)[0] if units is None else units) if x["id"] == uid), None)
    if not u or not lz:
        return False, ""
    ok, why = check_eligible(u, lz.get("worker"), lz.get("session"), lz.get("model"), dict(data, leases={
        k: v for k, v in data["leases"].items() if k != uid}))
    return (not ok), why


def holder_ineligible(u, lz, data):
    """LC-D74 transition: a live lease whose holder may no longer hold this unit under the current rules (e.g. it now
    holds two incompatible roles in the batch by worker identity) does not block an eligible worker; tools/lease.py
    claim takes it over (INELIGIBLE_TAKEN_OVER, history kept)."""
    if not lz or not lz.get("worker"):
        return False
    ok, _why = check_eligible(u, lz.get("worker"), lz.get("session"), lz.get("model"), dict(data, leases={
        k: v for k, v in data["leases"].items() if k != u["id"]}))
    return not ok


def main(argv):
    def opt(k, default=None):
        vals = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == k]
        return vals[-1] if vals else default
    if "--help" in argv or "-h" in argv:
        print(__doc__)
        return 0
    if "--check" in argv:
        want = json.dumps(doc(collect()), indent=1, ensure_ascii=False) + "\n"
        p = P(*OUT)
        errs = []
        if not os.path.exists(p) or _rt(p) != want:
            errs.append("WORK_QUEUE_STALE: state/WORK-QUEUE.json differs from the branch; run python3 tools/work_queue.py build")
        for (kind, role), name in sorted(TEMPLATE_OF.items()):
            if not os.path.exists(P(*TEMPLATES, name)):
                errs.append(f"TEMPLATE_MISSING runbooks/templates/{name}")
        errs += json.loads(want).get("problems") or []
        print("WORK_QUEUE_PROBLEMS\n" + "\n".join(errs) if errs else "QUEUE_OK " + str(json.loads(want)["counts"]["units"]) + " units")
        return 1 if errs else 0
    if not argv:
        print(__doc__)
        return 2
    cmd = argv[0]
    if cmd == "build":
        # LC-D76a r3: every lease tool (old ones too) runs this as its "regenerate" step on the checkout it writes to,
        # after writing a lease and before its commit and gate: an old tool's write over a fence is refused here
        tops = []  # the checkout it builds (KF_ROOT) and the one it runs in (an old tool's temporary worktree)
        for d in (ROOT, os.getcwd()):
            t = subprocess.run(["git", "rev-parse", "--show-toplevel"], cwd=d, capture_output=True, text=True).stdout.strip()
            if t and os.path.realpath(t) not in [os.path.realpath(x) for x in tops]:
                tops.append(t)
        bad = [m for t in tops for m in L.fence_guard(t)]
        if bad:
            print("\n".join(bad))
            return 1
        d = build()
        print(f"WORK_QUEUE_BUILT {d['counts']['units']} units ({d['counts']['ready']} ready, {d['counts']['ownerBlocked']} owner-blocked)")
        return 0
    if cmd in ("next", "list", "eligible") and "--fetch" in argv:
        b = os.environ.get("KF_BRANCH", "atlas-coordination")
        if subprocess.run(["git", "fetch", "-q", "origin", b], cwd=ROOT, capture_output=True, timeout=120).returncode != 0:
            print(f"FETCH_FAILED origin {b}: using the leases as last fetched")
        L.fetch_leases(ROOT)  # LC-D76a: the lease ref (absent until the first lease push creates it)
    data = collect()
    # LC-D76: leases as pushed override a stale local view, so a unit a peer claimed or released since your last pull is
    # judged as it stands; a checkout behind origin is told to pull (hand-offs and reviews too). LC-D76a: "as pushed" is
    # the lease ref refs/heads/atlas-leases over the frozen legacy leases/ of the branch (tools/lease.py pushed_view)
    # LC-D76a r2: the leases in force decide (tools/lease.py live_view: an old tool's lease in the old path stays
    # authoritative while live, a cutover fence stands for the ref copy); never a token race between the two places
    data["leases"] = L.live_view(ROOT)
    nb = behind_origin()
    if nb and cmd in ("next", "list", "eligible"):
        print(f"STALE_CHECKOUT {nb} commit(s) behind origin: leases are read from origin, but pull (git pull --rebase or "
              "tools/sync_push.sh) before you claim so hand-offs and reviews are current too", file=sys.stderr)
    if cmd == "list":
        at = L.now()
        units, _d, _p = derive(data)
        for u in units:
            if u["status"] == "WAITING" and "--all" not in argv:
                continue
            lz = data["leases"].get(u["id"])
            print(f"{u['queuePosition']:>4} {u['id']:<28} {u['status']:<13} {L.status(lz, at) if lz else 'FREE':<8} "
                  f"{(lz or {}).get('worker') or '-':<20} {' '.join(u['ids'])[:60]}")
        return 0
    wk = opt("--worker")
    e = data["workers"].get(wk)
    if not e:
        print(f"UNREGISTERED_WORKER {wk}: register first: python3 tools/worker.py register --name Claude-<handle> --session <id> --model claude-<model> --push")
        return 1
    session = opt("--session") or ((e.get("sessionPrefixes") or [wk])[0])
    model = opt("--model") or (e.get("models") or [None])[0]
    if cmd == "eligible" and len(argv) > 1:
        ok, why = eligibility(argv[1], wk, session, model, data=data)
        print(why)
        return 0 if ok else 1
    if cmd == "next" and "--record-batch" in argv:
        # LC-D76/LC-D76a: up to N (at most 10) eligible lean and ingest RECORD units for one ledger
        # (runbooks/templates/lean-record-batch.txt; tools/atlas_state.py LC_D76_MAX_BATCHES)
        want = max(1, min(RECORD_BATCH_MAX, int(opt("--record-batch", 4))))
        got, _sk = pick(wk, session, model, data, 10 ** 4, rotate=False)
        rec = [u for u in got if u["role"] == "RECORD" and u["kind"] in ("lean", "ingest")][:want]
        if not rec:
            print("NOTHING_ELIGIBLE for a batch record (no lean or ingest RECORD unit this worker may take)")
            return 3
        print("NEXT_BATCH " + " ".join(u["id"] for u in rec))
        lean_u, ing_u = [u for u in rec if u["kind"] == "lean"], [u for u in rec if u["kind"] == "ingest"]
        m = {"UNITS": " ".join(u["id"] for u in rec), "BATCHES": " ".join(u["batch"] for u in rec),
             "LEAN_BATCHES": " ".join(u["batch"] for u in lean_u) or "(none)",
             "INGEST_RECORDS": " ".join("/".join(I.REC_DIR + (u["batch"] + ".json",)) for u in ing_u) or "(none)",
             "IDS": " ".join(i for u in rec for i in u["ids"]), "WORKER": wk, "SESSION": session, "MAX": str(RECORD_BATCH_MAX),
             "MODEL": model or "claude-?", "DRIVE": e.get("driveFolder") or f"{wk}/"}
        print(fill(_rt(P(*TEMPLATES, "lean-record-batch.txt")), m))
        return 0
    if cmd == "next":
        got, skipped = pick(wk, session, model, data, int(opt("--n", 1)))
        held = [f"HELD {uid}  (your lease: session {lz.get('session')}, token {lz.get('token')}, until {lz.get('expiresUtc')}): "
                "finish or release it; it is not offered again" for uid, lz in held_by_me(wk, data).items()]
        if not got:
            for h in held:
                print(h)
            print("NOTHING_ELIGIBLE for " + wk + " (" + session + ", " + str(model) + ")")
            for s in block_summary(wk, session, model, data, skipped):
                print("  " + s)
            for s in skipped[:15]:
                print("  - " + s)
            print("Wait for a lease to expire or a dependency to finish, or take a role in another batch; never take a unit the rules refuse.")
            return 3
        for u in got:
            print(f"NEXT {u['id']}  ({u['class']}, {u['role']}, batch {u['batch']}, queue position {u['queuePosition']})")
            print(f"WHY  {u['why']}")
            h = (data["leases"].get(u["id"]) or {}).get("handoff") or {}
            if h.get("branchPaths") or h.get("driveFiles"):
                print(f"RESUME from the hand-off of {h.get('by')} (token {h.get('token')}, {h.get('atUtc')}): {h.get('note') or ''}")
                for f in h.get("branchPaths") or []:
                    fp = P(f["path"])
                    now_sha = hashlib.sha256(_rb(fp)).hexdigest() if os.path.isfile(fp) else None
                    then = f.get("sha256AtHandoff") or f.get("sha256")
                    print(f"  branch {f['path']}  sha256 {now_sha or 'MISSING'}" + ("" if now_sha == then else f"  (changed since the hand-off: was {then})"))
                for f in h.get("driveFiles") or []:
                    print(f"  drive  {f['name']}  id {f['driveId']}  receipt {f['receiptSha256']}  (folder {h.get('driveFolder')})")
            print("=" * 100)
            print(brief(u, wk, session, model, data))
        if held:
            print("=" * 100)
            for h in held:
                print(h)
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    import signal
    signal.signal(signal.SIGPIPE, signal.SIG_DFL)  # `next ... | head` must not trace back
    sys.exit(main(sys.argv[1:]))
