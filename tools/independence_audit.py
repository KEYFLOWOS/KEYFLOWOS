#!/usr/bin/env python3
"""independence_audit.py - LC-D74: every unit of work where one worker held two roles that must be independent.

The owner ruled live (2026-12-28 ~01:50 America/Port_of_Spain, LC-D74) that independence is judged by WORKER IDENTITY:
two roles that must be independent come from different session roots (the part before the first '/') and different
registered worker entries (tools/worker.py independent). Under LC-D72 independence was judged per full session id, so
one account could author, review and repair under '<root>/<role>-<unit>' sub-session labels. This report lists, from
the branch only, every batch where that happened and what the queue does about it now:

  ingest  every IG<nnn> pair whose reviews are void (reviewer = the author's worker): the record stays authored, the
          review is re-offered to other workers (tools/work_queue.py), a repair by the author is re-reviewed by a
          different worker (LC-D74b); repairByAuthor names the repairer by worker (LC-D74 r3: a repair by another
          worker is that worker's, never the author's)
  batches every lean/depth batch (hand-offs, leases, audits, reviews) where one worker held two incompatible roles
          (author/repair vs attack/review/delta/record; attack vs review/delta/record; review vs record; review key 1 vs
          key 2), with the voided role, its void review files and lease holds (voidReviews, voidLeaseHolds; LC-D74 r4:
          whatever their date, e.g. the G013 r2 re-check by Claude-Gauss, who repaired G013) and the unit now offered
          (LC-D74c)
  leases  live leases whose holder is no longer eligible under LC-D74 (an eligible worker may take them over)

  python3 tools/independence_audit.py build     write state/D74-INDEPENDENCE-AUDIT.json (prepush regenerates it)
  python3 tools/independence_audit.py --check   AUDIT_OK, or D74_AUDIT_STALE (CI)
Derived and deterministic (no wall clock): it changes only when the branch changes. Report only: it counts nothing and
grants nothing; the rules live in tools/worker.py, tools/ingest.py, tools/work_queue.py, tools/lease.py and
tools/atlas_state.py. Env: KF_ROOT (repository root, tests)."""
import json, os, sys

ROOT = os.environ.get("KF_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import worker as W  # noqa: E402
import lease as L  # noqa: E402
import work_queue as Q  # noqa: E402

SCHEMA = "peopleworks.atlas.d74-independence-audit.v1"
OUT = ("state", "D74-INDEPENDENCE-AUDIT.json")
DECISION = "decisions/CL-OWNER-DECISION-20261228-D74-r1.json"
LEAN_CHECKED = tuple(f"G{n:03d}" for n in range(1, 14))   # the owner brief: check G001-G013
INCOMPATIBLE = {frozenset(p) for p in (("AUTHOR", "ATTACK"), ("AUTHOR", "REVIEW"), ("AUTHOR", "DELTA"), ("AUTHOR", "RECORD"),
                                       ("ATTACK", "REVIEW"), ("ATTACK", "DELTA"), ("ATTACK", "RECORD"), ("REVIEW", "RECORD"),
                                       ("DELTA", "RECORD"))}


def norm(role):
    return "AUTHOR" if role in ("AUTHOR", "REPAIR", "INGEST") else role


def repair_attribution(v, ws):
    """LC-D74 r3: who wrote revision 1 and who repaired it (revision 2), by WORKER. A revision-2 record names its own
    author (the repairer); from LC-D74 it also keeps the revision-1 author in repair {revision1AuthorSession,
    revision1AuthorWorker} (tools/ingest.py authors()). A record without those fields predates LC-D74 r2 and was rewritten
    by its own author (the 38 Claude-Gauss repairs). repairByAuthor is True only when the repairer is the revision-1
    author's WORKER (tools/worker.py independent), never merely because the record is revision 2."""
    sessions = v.get("authorSessions") or [v["authorSession"]]
    if v.get("revision") != 2:
        return {"revision1AuthorWorker": v["authorWorker"], "revision1AuthorSession": v["authorSession"],
                "repairWorker": None, "repairSession": None, "repairByAuthor": False}
    r1s = sessions[1] if len(sessions) > 1 and sessions[1] else v["authorSession"]
    r1w = W.worker_of(r1s, ws) if r1s != v["authorSession"] else v["authorWorker"]
    return {"revision1AuthorWorker": r1w, "revision1AuthorSession": r1s, "repairWorker": v["authorWorker"],
            "repairSession": v["authorSession"], "repairByAuthor": not W.independent(v["authorSession"], r1s, ws)[0]}


def batch_conflicts(batch, data):
    """[{worker, roles, sessions, pairs}] of the workers that held two incompatible roles in this batch."""
    ws = data["workers"]
    by = {}
    for role, s, _m, slot, _w in Q.roles_in_batch(batch, data):
        w = W.worker_of(s, ws)
        e = by.setdefault(w, {"roles": set(), "sessions": set(), "slots": set()})
        e["roles"].add(norm(role))
        e["sessions"].add(s)
        if role in ("REVIEW", "DELTA") and slot:
            e["slots"].add(slot)
    out = []
    for w, e in sorted(by.items()):
        pairs = sorted("+".join(sorted(p)) for p in INCOMPATIBLE if p <= e["roles"])
        if len(e["slots"]) > 1:
            pairs.append("REVIEW key 1+REVIEW key 2")
        if pairs:
            out.append({"worker": w, "roles": sorted(e["roles"]), "sessions": sorted(e["sessions"]), "incompatible": pairs})
    return out


def batch_void(batch, data):
    """LC-D74 r4: the review files and lease holds of a lean/depth batch that count for nothing because their worker is
    not independent of an author or repair session of the batch (whatever their date: e.g. G013 r2, re-checked on
    2026-12-28 by Claude-Gauss, who had repaired the batch). Same rule as tools/work_queue.py lean_batch()/depth_batch()."""
    ws = data["workers"]
    ev = data["evidence"]
    authors = sorted({s for role, s, _m, _k, _w in Q.roles_in_batch(batch, data) if norm(role) == "AUTHOR"})

    def why(s):
        for a in authors:
            ok, w = W.independent(s, a, ws)
            if not ok:
                return f"{w} (author/repair session {a})"
        return None
    shas = {x.get("sha256") for h in ev["handoffs"] if h["batch"] == batch for x in h.get("payloads") or [] if x.get("sha256")}
    reviews = []
    for r in [x for x in ev.get("leanReviews") or [] if x.get("sha256") in shas] + [x for x in ev["depthReviews"] if x["batch"] == batch]:
        w = why(r.get("session"))
        if w:
            reviews.append({"file": r["path"].replace(os.sep, "/"), "session": r.get("session"), "worker": W.worker_of(r.get("session"), ws),
                            "result": r.get("result"), "why": w})
    holds = []
    for uid, lz in sorted(data["leases"].items()):
        if not uid.startswith(batch + "-") or norm(L.unit_role(uid)) == "AUTHOR":
            continue
        for h in list(lz.get("history") or []) + ([lz] if lz.get("state") == "HELD" else []):
            w = why(h.get("session"))
            if w:
                holds.append({"lease": f"leases/{uid}.json", "session": h.get("session"), "worker": h.get("worker"),
                              "role": L.unit_role(uid), "end": h.get("end") or lz.get("state"), "why": w})
    return {"voidReviews": sorted(reviews, key=lambda x: x["file"]), "voidLeaseHolds": holds}


def doc(data=None, root=None):
    data = data or Q.collect(root)
    units, _d, _p = Q.derive(data)
    by_batch = {}
    for u in units:
        by_batch.setdefault(u["batch"], []).append(u["id"])
    ingest = []
    for b, v in sorted((data.get("ingest") or {}).items()):
        if not v.get("voidReviews"):
            continue
        rep = repair_attribution(v, data["workers"])
        ingest.append({"batch": b, "record": v["file"], "recordSha256": v["sha256"], "revision": v["revision"],
                       "authorWorker": rep["revision1AuthorWorker"], "authorSession": rep["revision1AuthorSession"],
                       "repairWorker": rep["repairWorker"], "repairSession": rep["repairSession"],
                       "repairByAuthor": rep["repairByAuthor"],
                       "voidReviews": v["voidReviews"], "stateNow": v["state"],
                       "unitsNow": sorted(set(by_batch.get(b, []) + by_batch.get("IL" + b[2:], []))),
                       "action": ("re-review of the author's repair (revision 2) by a different worker" if rep["repairByAuthor"] else
                                  "re-review of another worker's repair (revision 2) by a worker independent of both authors"
                                  if v["revision"] == 2 else
                                  "re-review by a worker other than the author's") + " (LC-D74b); the record stays authored"})
    batches = []
    names = set()
    for h in data["evidence"]["handoffs"]:
        names.add(h["batch"])
    for uid in data["leases"]:
        b = uid.split("-")[0]
        if not b.startswith(("SEQ", "ADHOC", "IG", "GALIAS")):
            names.add(b)
    for a in data["evidence"]["audits"] + data["evidence"]["depthReviews"]:
        names.add(a["batch"])
    history, checked = [], []
    for b in sorted(names):
        c = batch_conflicts(b, data)
        if c and by_batch.get(b):
            batches.append({"batch": b, "conflicts": c, "unitsNow": sorted(by_batch.get(b, [])), **batch_void(b, data),
                            "action": "the role held against an earlier role of the same worker is void: a review counts only "
                                      "from a worker independent of every author and repair session, and a re-check whose "
                                      "round-1 reviewer also repaired the batch goes to another independent worker (LC-D74c)"})
        elif c:
            history.append({"batch": b, "conflicts": c,
                            "status": "finished before LC-D74 (no open unit); its ledgers are in the pinned pre-D74 MANIFEST "
                                      "prefix and stay valid (LC-D74d: no past ledger or record is invalidated)"})
    for b in LEAN_CHECKED:
        c = batch_conflicts(b, data)
        active = b in names
        checked.append({"batch": b, "status": "AFFECTED" if c else ("independent" if active else "no work on the branch yet"),
                        "unitsNow": sorted(by_batch.get(b, [])), **batch_void(b, data)})
    leases, units = [], None
    for uid, lz in sorted(data["leases"].items()):
        if lz.get("state") != "HELD" or L.special(uid):
            continue
        units = Q.derive(data)[0] if units is None else units   # LC-D76: derived once, not once per held lease
        bad, why = Q.lease_holder_ineligible(uid, data=data, units=units)
        if bad:
            leases.append({"unit": uid, "holder": lz.get("worker"), "session": lz.get("session"), "token": lz.get("token"),
                           "why": why, "action": "an eligible worker may take it over (tools/lease.py claim: INELIGIBLE_TAKEN_OVER)"})
    return {"schema": SCHEMA,
            "generatedBy": "tools/independence_audit.py build (LC-D74); derived from the branch, never edited by hand",
            "ownerDecision": "LC-D74", "decisionFile": DECISION,
            "rule": "Two roles that must be independent come from different session roots and different registered workers "
                    "(tools/worker.py independent). Roles held against that rule are void; the work is re-offered to other workers.",
            "summary": {"ingestPairsAffected": len(ingest), "ingestVoidReviews": sum(len(x["voidReviews"]) for x in ingest),
                        "ingestRepairsByAuthor": sum(1 for x in ingest if x["repairByAuthor"]),
                        "ingestRecordsKeptAuthored": len(ingest),
                        "batchesAffected": [x["batch"] for x in batches], "leasesHeldByIneligible": [x["unit"] for x in leases],
                        "leanBatchesChecked": {x["batch"]: x["status"] for x in checked},
                        "historyPinnedUnchanged": [x["batch"] for x in history],
                        "leanVoidReviews": [r["file"] for x in batches for r in x["voidReviews"]]},
            "ingest": ingest, "batches": batches, "leases": leases, "leanChecked": checked, "historyPinned": history}


def render(d):
    return json.dumps(d, indent=1, ensure_ascii=False) + "\n"


def build(root=None):
    d = doc(root=root)
    p = os.path.join(root or ROOT, *OUT)
    with open(p, "w", encoding="utf-8") as f:
        f.write(render(d))
    return d


def main(argv):
    if "--check" in argv:
        p = os.path.join(ROOT, *OUT)
        want = render(doc())
        try:
            with open(p, encoding="utf-8") as f:
                ok = f.read() == want
        except OSError:
            ok = False
        print("AUDIT_OK " + str(json.loads(want)["summary"]["ingestPairsAffected"]) + " ingest pair(s) re-offered" if ok else
              "D74_AUDIT_STALE: state/D74-INDEPENDENCE-AUDIT.json differs from the branch; run python3 tools/independence_audit.py build")
        return 0 if ok else 1
    if argv[:1] == ["build"]:
        d = build()
        print(f"D74_AUDIT_BUILT {d['summary']['ingestPairsAffected']} ingest pair(s), {len(d['batches'])} batch(es), {len(d['leases'])} lease(s)")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
