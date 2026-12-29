#!/usr/bin/env python3
"""ledger_seq.py - LC-D72d: collision-free ledger numbers when several Claude workers record.

Every Claude-lane ledger (CL-ADMIT, CL-LEAN, CL-ALIAS, CL-GALIAS, ...) shares one number series A<n> under the prefix CL.
Two recorders that both take "highest + 1" at once would write two ledgers with the same number.

1. Reservation (the normal path, LC-D76). SEQ-CL is a mutex only for the instant of choosing a number: one
   compare-and-swap push of leases/SEQ-CL.json (to the lease ref refs/heads/atlas-leases, LC-D76a; never the branch)
   takes the next free number, records it in the lease (lastIssued) and leaves the mutex RELEASED in the same commit, so no recorder ever holds SEQ-CL across its prepush or push (the old
   flow held it 30-60 min while every other recorder waited). A lost push re-reads origin and takes the next number.
   It never touches the branch or your checkout, so it works while your own commits wait for their push.
     python3 tools/ledger_seq.py reserve CL --worker W --session S [--model M]     prints e.g. RESERVED CL A651 ...
   The legacy hold still works (python3 tools/lease.py claim SEQ-CL ... then
     python3 tools/ledger_seq.py next CL --worker W --token N        prints e.g. A644, refused without the live lease)
   and a reservation is refused while someone holds SEQ-CL that way (LEASE_HELD): release it right after `next`.
   LC-D76a r2 (safe cutover): an old-tool recorder's SEQ-CL hold in the old path leases/ on the branch counts too (a
   reservation is refused while it is live; its release there is honoured); the first reservation after it fences
   SEQ-CL in the old path, so an old `lease.py claim SEQ-CL` / `ledger_seq.py next` is refused from then on
   (LEASE_HELD by Claude-MIGRATED-TO-atlas-leases: pull to get the new tools).
   Numbers already reserved are never handed out again (next_free counts lastIssued); a reserved number that is never
   used leaves a gap, which is allowed (only duplicates are refused).
2. Lost race repair (the fallback, run by tools/sync_push.sh). If a pull --rebase still meets another recorder's
   ledger (both appended to ledgers/MANIFEST.json, or both wrote the same ledger file name), this renumbers OUR
   not-yet-pushed ledger to the next free number (file name, admissionId/reversalId/freezeId/ledgerId, ledgerSequence,
   a "renumbered" note), appends it after upstream's entries, regenerates the state and checks the replay. Pushed
   history is never rewritten: only the local commit being replayed changes. If the replay then disagrees (for
   example a declared count that the other ledger changed), it refuses (RECORD_RACE_NEEDS_REDO): sync_push aborts the
   rebase and the recorder re-records on the new head. A renumbered ledger must be re-uploaded to the recorder's Drive
   folder with a new receipt (the old Drive copy stays; it is never deleted), then driveId is updated.
     python3 tools/ledger_seq.py resolve-rebase [--no-replay]
3. python3 tools/ledger_seq.py --check     next free number per prefix; duplicates after the LC-D72 prefix (CI)
Env: KF_ROOT (tests)."""
import json, os, re, subprocess, sys, hashlib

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
SEQ_RX = re.compile(r"^([A-Z]{2})-([A-Z]+)-([0-9]{8})-A([0-9]+)-(r[0-9]+)\.json$")
ID_KEYS = ("admissionId", "reversalId", "freezeId", "ledgerId")


def git(root, *a, check=True):
    return subprocess.run(["git", *a], cwd=root, capture_output=True, text=True, check=check)


def numbers(files, prefix):
    out = set()
    for f in files:
        m = SEQ_RX.match(os.path.basename(f))
        if m and m.group(1) == prefix:
            out.add(int(m.group(4)))
    return out


def last_issued(root=None, prefix="CL"):
    """LC-D76: the highest number reserved through the SEQ-<prefix> lease (0 when none). LC-D76a: read through
    tools/lease.py load, so inside a lease push it is the lease in force (tools/lease.py resolve)."""
    import lease as L  # noqa: E402
    try:
        v = ((L.load(f"SEQ-{prefix}", root or ROOT) or {}).get("lastIssued") or {}).get(prefix)
    except (OSError, ValueError, AttributeError):
        return 0
    return v if isinstance(v, int) and v > 0 else 0


def origin_numbers(root=None, prefix="CL"):
    """LC-D76a: the numbers of the ledgers on origin/<branch> as last fetched (a reservation runs in your checkout,
    which may be behind origin)."""
    b = os.environ.get("KF_BRANCH", "atlas-coordination")
    r = git(root or ROOT, "ls-tree", "--name-only", f"origin/{b}", "ledgers/", check=False)
    return numbers(r.stdout.split(), prefix) if r.returncode == 0 else set()


def next_free(root=None, prefix="CL"):
    root = root or ROOT
    files = os.listdir(os.path.join(root, "ledgers"))
    man = _rj(os.path.join(root, "ledgers", "MANIFEST.json"))
    used = numbers(files, prefix) | numbers([e["file"] for e in man["order"]], prefix) | origin_numbers(root, prefix)
    return max(max(used or {0}), last_issued(root, prefix)) + 1


def reserve_apply(root, prefix, worker, session, model=None, at=None):
    """LC-D76: take the next free number and leave SEQ-<prefix> RELEASED, in one file change (the caller commits and
    pushes it as one compare-and-swap). Returns (ok, message, number)."""
    import lease as L  # noqa: E402
    at = at or L.now()
    unit = f"SEQ-{prefix}"
    ok, why = L.holder_ok(root, worker, session, model)
    if not ok:
        return False, why, None
    cur = L.load(unit, root) or {}
    if L.live(cur, at) and not (cur.get("worker") == worker and cur.get("session") == session):
        return False, (f"LEASE_HELD {unit} by {cur.get('worker')} session {cur.get('session')} until {cur.get('expiresUtc')} "
                       "(a recorder in the old hold-through-push flow; it releases after its push, or the lease expires)"), None
    n = next_free(root, prefix)
    token = max(int(cur.get("fencing") or 0), int(cur.get("token") or 0)) + 1
    hist = list(cur.get("history") or [])
    hist.append({"worker": worker, "session": session, "model": model, "role": "RECORD", "token": token, "sinceUtc": at,
                 "endUtc": at, "end": "RESERVED", "number": f"A{n:03d}",
                 "note": "LC-D76 reservation: the mutex was held only for this compare-and-swap push"})
    issued = dict(cur.get("lastIssued") or {})
    issued[prefix] = n
    d = {"schema": L.SCHEMA, "unit": unit, "state": "RELEASED", "worker": worker, "session": session, "model": model,
         "role": "RECORD", "token": token, "fencing": token, "sinceUtc": at, "heartbeatUtc": at, "expiresUtc": L.plus(at, 1),
         "ttlMin": 1, "releasedUtc": at, "handoff": cur.get("handoff") or {"branchPaths": [], "driveFiles": [], "note": "", "atUtc": None},
         "history": hist, "lastIssued": issued, "rule": L.RULE}
    L.save(d, root)
    return True, f"RESERVED {prefix} A{n:03d} ({unit} token {token}; released in the same push)", n


def reserve(prefix, worker, session, model=None, root=None):
    """Reserve a number: one compare-and-swap push of SEQ-<prefix> to the lease ref (LC-D76a, tools/lease.py
    cas_lease). The branch and your checkout are untouched, so it works while your own commits wait. Returns (ok, msg)."""
    import lease as L  # noqa: E402
    root = root or ROOT
    return L.cas_lease(root, lambda: reserve_apply(root, prefix, worker, session, model)[:2],
                       f"LC-D76 reserve ledger number {prefix} by {worker}", worker=worker)


def renumber_doc(d, old, new):
    """Rewrite the ledger's own id fields from the old file stem to the new one."""
    os_, ns = old[:-5], new[:-5]
    for k in ID_KEYS:
        if d.get(k) == os_:
            d[k] = ns
    if "ledgerSequence" in d:
        d["ledgerSequence"] = "A" + SEQ_RX.match(new).group(4)
    return d


def resolve(root=None, replay=True):
    """Resolve the ledger conflicts of the rebase step in progress. Returns (ok, message)."""
    root = root or ROOT
    if git(root, "rev-parse", "-q", "--verify", "REBASE_HEAD", check=False).returncode != 0:
        return False, "NO_REBASE: run inside a stopped git rebase (tools/sync_push.sh calls this)"
    unmerged = git(root, "diff", "--name-only", "--diff-filter=U").stdout.split()
    other = [f for f in unmerged if not f.startswith("ledgers/")]
    if other:
        return False, f"REAL_CONFLICT outside ledgers/: {other}"
    show = lambda ref, p: git(root, "show", f"{ref}:{p}", check=False)  # noqa: E731
    up = json.loads(show("HEAD", "ledgers/MANIFEST.json").stdout)
    mine = json.loads(show("REBASE_HEAD", "ledgers/MANIFEST.json").stdout)
    base_r = show("REBASE_HEAD^", "ledgers/MANIFEST.json")
    base = json.loads(base_r.stdout) if base_r.returncode == 0 else {"order": []}
    seen = {(e["file"], e["sha256"]) for e in base["order"]}
    new_entries = [e for e in mine["order"] if (e["file"], e["sha256"]) not in seen]
    up_pairs = {(e["file"], e["sha256"]) for e in up["order"]}
    new_entries = [e for e in new_entries if (e["file"], e["sha256"]) not in up_pairs]  # already upstream: idempotent
    up_files = {e["file"] for e in up["order"]} | set(git(root, "ls-tree", "--name-only", "HEAD", "ledgers/").stdout.split())
    up_files = {os.path.basename(f) for f in up_files}
    order, notes = list(up["order"]), []
    for e in new_entries:
        old = e["file"]
        raw = show("REBASE_HEAD", f"ledgers/{old}").stdout
        m = SEQ_RX.match(old)
        name, body = old, raw
        if m:
            used = numbers(up_files, m.group(1)) | numbers([x["file"] for x in order], m.group(1))
            if int(m.group(4)) in used or old in up_files:
                try:  # LC-D76: never take a number upstream has reserved for another recorder (LC-D76a: the lease ref)
                    import lease as L  # noqa: E402
                    L.fetch_leases(root)
                    li = ((L.live_view(root).get(f"SEQ-{m.group(1)}") or {}).get("lastIssued") or {}).get(m.group(1))
                except (ValueError, AttributeError):
                    li = None
                n = max(max(used), li if isinstance(li, int) else 0) + 1
                name = f"{m.group(1)}-{m.group(2)}-{m.group(3)}-A{n:03d}-{m.group(5)}.json"
                d = renumber_doc(json.loads(raw), old, name)
                d["renumbered"] = {"from": old, "fromSha256": e["sha256"], "rule": "LC-D72d",
                                   "reason": "lost a recording race before push; renumbered by tools/ledger_seq.py resolve-rebase",
                                   "driveReuploadNeeded": True}
                body = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
                notes.append(f"RENUMBERED {old} -> {name} (re-upload to your Drive folder with a new receipt, then update driveId)")
        with open(os.path.join(root, "ledgers", name), "w", encoding="utf-8") as f:
            f.write(body)
        if name != old:
            if old in up_files:
                git(root, "checkout", "-q", "HEAD", "--", f"ledgers/{old}")  # upstream's ledger of that name stays as it is
            else:
                git(root, "rm", "-q", "--cached", "--ignore-unmatch", f"ledgers/{old}", check=False)
                if os.path.exists(os.path.join(root, "ledgers", old)):
                    os.remove(os.path.join(root, "ledgers", old))
        ent = dict(e, file=name, sha256=hashlib.sha256(body.encode()).hexdigest())
        if name != old:
            ent["renumberedFrom"] = old
            ent["driveReuploadNeeded"] = True  # --check lists it until the recorder re-uploads, fixes driveId and drops this flag
        order.append(ent)
    up["order"] = order
    with open(os.path.join(root, "ledgers", "MANIFEST.json"), "w", encoding="utf-8") as f:
        f.write(json.dumps(up, indent=1, ensure_ascii=False) + "\n")
    git(root, "add", "-A", "ledgers")
    if replay and os.path.exists(os.path.join(root, "tools", "atlas_state.py")):
        r = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=root, capture_output=True, text=True)
        if r.returncode != 0:
            return False, "RECORD_RACE_NEEDS_REDO: after renumbering the replay fails; re-record on the new head:\n" + (r.stdout + r.stderr)[-800:]
        git(root, "add", "-A", "state")
    return True, "\n".join(notes + [f"LEDGER_RACE_RESOLVED {len(new_entries)} ledger(s) appended after upstream"])


def check(root=None):
    root = root or ROOT
    sys.path.insert(0, os.path.join(root, "tools"))
    import atlas_state  # noqa: E402
    man = _rj(os.path.join(root, "ledgers", "MANIFEST.json"))
    errs = []
    npre = atlas_state.d72_prefix(man["order"], errs)
    seen = {}
    for i, e in enumerate(man["order"]):
        m = SEQ_RX.match(e["file"])
        if not m:
            continue
        k = (m.group(1), int(m.group(4)))
        if k in seen and i >= npre:
            errs.append(f"LEDGER_SEQ_DUPLICATE {e['file']}: {k[0]} A{k[1]} already used by {seen[k]}")
        seen.setdefault(k, e["file"])
    return errs, {p: next_free(root, p) for p in sorted({k[0] for k in seen})}


def reupload_pending(root=None):
    """MANIFEST entries renumbered by resolve-rebase whose Drive copy still has the old number (r1 backlog): the
    recorder re-uploads the renumbered ledger with a new receipt, sets driveId and removes driveReuploadNeeded."""
    man = _rj(os.path.join(root or ROOT, "ledgers", "MANIFEST.json"))
    return [f"LEDGER_DRIVE_REUPLOAD_PENDING {e['file']} (was {e.get('renumberedFrom')}; driveId {e.get('driveId')})"
            for e in man["order"] if e.get("driveReuploadNeeded")]


def main(argv):
    if "--check" in argv:
        errs, nxt = check()
        print("LEDGER_SEQ_PROBLEMS\n" + "\n".join(errs) if errs else "LEDGER_SEQ_OK next " + " ".join(f"{p}:A{n:03d}" for p, n in nxt.items()))
        for x in reupload_pending():  # reported, not blocking: the push that renumbered must still land
            print(x)
        return 1 if errs else 0
    if argv[:1] == ["resolve-rebase"]:
        ok, msg = resolve(replay="--no-replay" not in argv)
        print(msg)
        return 0 if ok else 2
    if argv[:1] == ["reserve"] and len(argv) >= 2:
        opt = lambda k: argv[argv.index(k) + 1] if k in argv and argv.index(k) + 1 < len(argv) else None  # noqa: E731
        wk, ses = opt("--worker"), opt("--session")
        me = os.environ.get("KF_WORKER")
        if me and wk and me != wk:
            print(f"WORKER_MISMATCH: KF_WORKER is {me} but --worker is {wk}; a worker acts only for itself")
            return 1
        if not wk or not ses:
            print("usage: ledger_seq.py reserve CL --worker W --session S [--model M]")
            return 2
        if "--no-push" in argv:
            ok, msg, _n = reserve_apply(ROOT, argv[1], wk, ses, opt("--model"))
            msg += " (LOCAL ONLY: not in force until pushed)"
        else:
            ok, msg = reserve(argv[1], wk, ses, opt("--model"))
        print(msg)
        return 0 if ok else 1
    if argv[:1] == ["next"] and len(argv) >= 2:
        prefix = argv[1]
        wk = argv[argv.index("--worker") + 1] if "--worker" in argv else None
        tok = argv[argv.index("--token") + 1] if "--token" in argv else None
        import lease  # noqa: E402
        lease.fetch_leases(ROOT)
        with lease.lease_dir(lease.live_view(ROOT)):  # LC-D76a: the lease in force (lease ref over the legacy file)
            ok, why = lease.verify(f"SEQ-{prefix}", wk, int(tok) if tok and tok.isdigit() else None)
            nxt = next_free(prefix=prefix) if ok else None
        if not ok:
            print(f"SEQ_LEASE_REQUIRED: {why}\n  claim it first: python3 tools/lease.py claim SEQ-{prefix} --worker {wk} --session <your session> --ttl-min 60")
            return 1
        print(f"A{nxt:03d}")
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
