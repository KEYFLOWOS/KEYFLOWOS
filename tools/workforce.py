#!/usr/bin/env python3
"""workforce.py - LC-D72g: the multi-worker figures shown by the progress counter (state/PROGRESS.*) and the bottleneck
engine (state/BOTTLENECKS.*): registered workers, per-worker throughput, open and stale leases, queue depth.

Deterministic, from the branch only: throughput attributes every session a ledger names to the registered worker that
owns it (tools/worker.py whois; sessions of no registered worker are grouped as UNREGISTERED, which can only be
pre-LC-D72 history); time windows and lease staleness are judged at asOf = the newest branch event (latest ledger
timestamp or lease event), never the wall clock, so the files only change when the branch does.
  python3 tools/workforce.py          print the snapshot as JSON"""
import json, os, sys
from datetime import datetime, timedelta, timezone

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

FMT = "%Y-%m-%dT%H:%M:%SZ"
ROLE_KEYS = (("recorderSession", "ledgersRecorded"), ("authorSession", "recordsAuthored"), ("auditorSession", "attacks"),
             ("session", "reviews"))


def norm(ts):
    s = str(ts or "").strip().replace("Z", "+00:00")
    try:
        t = datetime.fromisoformat(s)
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=timezone.utc)
    return t.astimezone(timezone.utc).strftime(FMT)


_ROLE_KEY_SET = frozenset(k for k, _v in ROLE_KEYS)


def walk(o, key, out):
    if isinstance(o, dict):
        for k, v in o.items():
            walk(v, k, out)
    elif isinstance(o, list):
        for v in o:
            walk(v, key, out)
    elif isinstance(o, str) and key in _ROLE_KEY_SET:
        out.append((key, o))


def snapshot(root=None):
    root = root or ROOT
    workers = W.load_all(root)
    man = _rj(os.path.join(root, "ledgers", "MANIFEST.json"))
    rows, latest = [], ""
    for e in man["order"]:
        try:
            d = _rj(os.path.join(root, "ledgers", e["file"]))
        except Exception:  # noqa: BLE001
            continue
        t = norm(d.get("timestampUtc")) or ""
        latest = max(latest, t)
        found = []
        walk(d, None, found)
        rows.append((t, found, d.get("workerName")))
    as_of = max(latest, L.latest_event(root) or "") or None
    since7 = (datetime.strptime(as_of, FMT).replace(tzinfo=timezone.utc) - timedelta(days=7)).strftime(FMT) if as_of else ""
    per = {}

    def bump(name, k, t):
        p = per.setdefault(name, {"ledgersRecorded": 0, "recordsAuthored": 0, "attacks": 0, "reviews": 0, "last7d": 0})
        p[k] += 1
        if t and t >= since7:
            p["last7d"] += 1
    for t, found, wn in rows:
        if wn in workers and not any(k == "recorderSession" for k, _s in found):
            bump(wn, "ledgersRecorded", t)  # a peer ledger without sessions counts for its registered lane
        for key, s in found:
            e = W.whois(s, workers)
            name = e["name"] if e else ("UNREGISTERED (pre-LC-D72 history)" if wn == "Claude" or not wn else str(wn))
            bump(name, dict(ROLE_KEYS)[key], t)
    ls = L.snapshot(root, as_of)
    try:
        import work_queue  # noqa: E402
        q = work_queue.doc(work_queue.collect(root))
        queue = {"units": q["counts"]["units"], "ready": q["counts"]["ready"], "waiting": q["counts"]["waiting"],
                 "ownerBlocked": q["counts"]["ownerBlocked"], "remainingLabels": q["counts"]["remainingLabels"],
                 "globalsNotOnBranch": q["counts"]["globalsNotOnBranch"], "wipCap": q["wipCap"]["value"],
                 "openBatches": len(q["wipCap"]["openBatches"]), "next": [u["id"] for u in q["units"] if u["status"] == "READY"][:5]}
    except Exception as ex:  # noqa: BLE001
        queue = {"error": f"{type(ex).__name__}: {ex}"}
    return {
        "rule": "LC-D72g: per-worker throughput (sessions attributed by tools/worker.py whois), open and stale leases at asOf "
                "(the newest branch event, never the wall clock) and queue depth (tools/work_queue.py)",
        "asOf": as_of,
        "workers": [{"name": n, "kind": e.get("kind"), "status": e.get("status"), "legacy": bool(e.get("legacy")),
                     "models": e.get("models") or [], "driveFolder": e.get("driveFolder")} for n, e in sorted(workers.items())],
        "throughput": {"definition": "count of roles each worker played in ledgers on the branch: ledgers recorded "
                                     "(recorderSession), records authored (authorSession), attack audits (auditorSession), "
                                     "reviews (review/key session); last7d = the same within 7 days before asOf (ledger time)",
                       "byWorker": {k: per[k] for k in sorted(per)}},
        "leases": {"open": len(ls["open"]), "stale": len(ls["stale"]), "done": ls["done"], "released": ls["released"],
                   "takeovers": ls["takeovers"], "openUnits": ls["open"], "staleUnits": ls["stale"]},
        "queue": queue,
    }


def md(w):
    L_ = ["## Workforce (LC-D72, any number of Claude workers)", "",
          f"{w['rule']}. As of {w['asOf']}.", "",
          "| Worker | Kind | Status | Ledgers recorded | Records authored | Attacks | Reviews | Last 7 d |", "|---|---|---|---|---|---|---|---|"]
    tp = w["throughput"]["byWorker"]
    names = sorted(set(tp) | {x["name"] for x in w["workers"]})
    kinds = {x["name"]: x for x in w["workers"]}
    for n in names:
        p = tp.get(n, {"ledgersRecorded": 0, "recordsAuthored": 0, "attacks": 0, "reviews": 0, "last7d": 0})
        k = kinds.get(n, {})
        L_.append(f"| {n} | {k.get('kind', '-')} | {k.get('status', '-')} | {p['ledgersRecorded']} | {p['recordsAuthored']} | {p['attacks']} | {p['reviews']} | {p['last7d']} |")
    ls, q = w["leases"], w["queue"]
    L_ += ["", f"Leases: {ls['open']} open, {ls['stale']} stale (expired, free to take over), {ls['done']} done, "
               f"{ls['released']} released, {ls['takeovers']} takeovers."]
    for x in ls["staleUnits"]:
        L_.append(f"- STALE {x['unit']} (last holder {x['worker']}, expired {x['expiresUtc']})")
    if "error" in q:
        L_.append(f"Queue: unavailable ({q['error']})")
    else:
        L_.append(f"Queue depth: {q['units']} units ({q['ready']} ready, {q['waiting']} waiting, {q['ownerBlocked']} owner-blocked); "
                  f"{q['remainingLabels']} global labels still to author; {q['globalsNotOnBranch']} global labels not on the branch; "
                  f"WIP cap {q['wipCap']} ({q['openBatches']} open batches). Next: {', '.join(q['next']) or '-'}.")
    return L_


if __name__ == "__main__":
    print(json.dumps(snapshot(), indent=1))
