"""batch_lock.py - LC-D20a: one writer per depth batch.

A batch (the family CL-ONET-<date>-Dxxx, any revision) is locked before anyone changes, audits, sends or withdraws it.
Locks live in locks/BATCH-LOCKS.json on the branch: {batch: {holder: live|autopilot, session, sinceUtc, expiresUtc}}.
Commit and push the lock file right after `take` so the other session sees it (pull --rebase first, re-check after).

usage: batch_lock.py take BATCH HOLDER SESSION [--ttl-min 120]   prints "... token N"
       batch_lock.py release BATCH SESSION
       batch_lock.py check BATCH SESSION       exit 1 if another session holds an unexpired lock
       batch_lock.py verify BATCH SESSION TOKEN   exit 1 unless SESSION holds a live lock with exactly fencing TOKEN
       batch_lock.py list
BATCH may be D106, CL-ONET-20261209-D106 or CL-ONET-20261209-D106-r3(.json). Env KF_BATCH_LOCKS overrides the file.

Precedence: a live hold beats autopilot. Autopilot `take` fails while another session holds the batch (live or autopilot);
live `take` fails while another live session holds it, and pre-empts an autopilot hold (the autopilot then fails its
next `check`, and check_message.py refuses its REVIEW_REQUEST with BATCH_LOCKED_BY_OTHER).

Fencing (LC-D22a, N08): every new hold of a batch gets a fencing token one higher than any token ever issued for that
batch (the counter survives release and expiry: top-level "fencing" {batch: last token}). A renewal by the same session
while its lock is live keeps the token. A writer with a side effect (tools/ship.py send) calls verify() at commit time:
no live lock, a lock of another session, or a different token (expired and re-acquired) is refused."""
import datetime, json, os, re, sys, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOLDERS = ("live", "autopilot")
FMT = "%Y-%m-%dT%H:%M:%SZ"


def lock_path(root=None):
    return os.environ.get("KF_BATCH_LOCKS") or os.path.join(root or ROOT, "locks", "BATCH-LOCKS.json")


def batch_key(name):
    """D106 from D106, CL-ONET-20261209-D106, CL-ONET-20261209-D106-r3.json, .../CL-ONET-20261209-D106-SRCX-r3.json."""
    m = re.search(r"(?:^|[-/])(D\d{3})(?:$|[-.])", os.path.basename(str(name)))
    if not m:
        raise ValueError(f"not a depth batch name: {name}")
    return m.group(1)


def now_utc():
    return datetime.datetime.now(datetime.timezone.utc).strftime(FMT)


def _ts(s):
    return datetime.datetime.strptime(s, FMT).replace(tzinfo=datetime.timezone.utc)


def load(path=None):
    p = path or lock_path()
    if not os.path.exists(p):
        return {}
    d = json.load(open(p))
    return d.get("locks", d) if isinstance(d, dict) else {}


def load_fencing(path=None):
    """{batch: last fencing token issued}; tokens already on lock entries count too (older files had no counter)."""
    p = path or lock_path()
    if not os.path.exists(p):
        return {}
    d = json.load(open(p))
    f = dict(d.get("fencing") or {}) if isinstance(d, dict) else {}
    for b, lk in (d.get("locks", {}) if isinstance(d, dict) else {}).items():
        if isinstance(lk, dict) and isinstance(lk.get("token"), int):
            f[b] = max(f.get(b, 0), lk["token"])
    return f


def save(locks, path=None, fencing=None):
    p = path or lock_path()
    os.makedirs(os.path.dirname(p), exist_ok=True)
    fencing = load_fencing(p) if fencing is None else fencing
    doc = {"schema": "peopleworks.atlas.batch-locks.v1",
           "rule": "LC-D20a: one writer per batch. Take the lock before changing, auditing, sending or withdrawing a batch; "
                   "a live hold beats autopilot; unattended runs skip batches held by another session. "
                   "LC-D22a: each new hold gets a higher fencing token; a send re-checks its token at commit.",
           "locks": dict(sorted(locks.items())),
           "fencing": dict(sorted(fencing.items()))}
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(p), prefix=".locks-")
    with os.fdopen(fd, "w") as f:
        f.write(json.dumps(doc, indent=1) + "\n")
    os.replace(tmp, p)


def active(lock, at=None):
    """True when the lock covers time `at` (default now): sinceUtc <= at < expiresUtc."""
    at = at or now_utc()
    return bool(lock) and lock.get("sinceUtc", "") <= at < lock.get("expiresUtc", "")


def holder_of(batch, at=None, path=None):
    lk = load(path).get(batch_key(batch))
    return lk if active(lk, at) else None


def check(batch, session, at=None, path=None):
    """(ok, lock): ok is False when a different session holds an unexpired lock at time `at`."""
    lk = holder_of(batch, at, path)
    return (lk is None or lk["session"] == session), lk


def take(batch, holder, session, ttl_min=120, path=None, at=None):
    if holder not in HOLDERS:
        return False, f"holder must be one of {HOLDERS}"
    b, at = batch_key(batch), at or now_utc()
    locks = load(path)
    cur = locks.get(b)
    note = ""
    if active(cur, at) and cur["session"] != session:
        if holder == "autopilot":
            return False, f"LOCKED {b} by {cur['holder']} session {cur['session']} until {cur['expiresUtc']}: autopilot skips this batch"
        if cur["holder"] == "live":
            return False, f"LOCKED {b} by another live session {cur['session']} until {cur['expiresUtc']}"
        note = f" (pre-empted autopilot session {cur['session']})"
    exp = (_ts(at) + datetime.timedelta(minutes=int(ttl_min))).strftime(FMT)
    fencing = load_fencing(path)
    renew = active(cur, at) and cur["session"] == session and isinstance(cur.get("token"), int)
    token = cur["token"] if renew else fencing.get(b, 0) + 1
    fencing[b] = max(fencing.get(b, 0), token)
    locks[b] = {"holder": holder, "session": session, "sinceUtc": cur["sinceUtc"] if (active(cur, at) and cur["session"] == session) else at,
                "expiresUtc": exp, "token": token}
    if note:
        locks[b]["preempted"] = {"holder": cur["holder"], "session": cur["session"], "atUtc": at}
    save(locks, path, fencing)
    return True, f"TAKEN {b} {holder} {session} until {exp} token {token}{note}"


def token_of(batch, session, at=None, path=None):
    """The fencing token of `session`'s live lock on the batch, or None."""
    lk = holder_of(batch, at, path)
    return lk.get("token") if lk and lk.get("session") == session else None


def verify(batch, session, token, at=None, path=None):
    """(ok, msg) for a side effect at commit time: `session` must hold a live lock on the batch with exactly `token`."""
    b = batch_key(batch)
    lk = load(path).get(b)
    if not lk or not active(lk, at):
        why = "no lock" if not lk else f"lock expired at {lk.get('expiresUtc')}"
        return False, f"LOCK_NOT_HELD {b}: {why}; session {session} must hold a live lock to send (LC-D22a)"
    if lk.get("session") != session:
        return False, f"LOCK_NOT_HELD {b}: held by {lk.get('holder')} session {lk.get('session')}, not {session} (LC-D22a)"
    if token is None or lk.get("token") != token:
        return False, f"STALE_FENCING_TOKEN {b}: this send carries token {token}, the live lock has token {lk.get('token')} (lock re-acquired; LC-D22a)"
    return True, f"LOCK_OK {b} session {session} token {token}"


def release(batch, session, path=None):
    b = batch_key(batch)
    locks = load(path)
    cur = locks.get(b)
    if not cur:
        return True, f"FREE {b} (no lock)"
    if cur["session"] != session and active(cur):
        return False, f"NOT_YOURS {b}: held by {cur['holder']} session {cur['session']} until {cur['expiresUtc']}"
    del locks[b]
    save(locks, path)
    return True, f"RELEASED {b}"


def main(argv):
    ttl = 120
    if "--ttl-min" in argv:
        i = argv.index("--ttl-min"); ttl = int(argv[i + 1]); del argv[i:i + 2]
    if not argv:
        print(__doc__); return 2
    cmd, args = argv[0], argv[1:]
    try:
        if cmd == "take" and len(args) == 3:
            ok, msg = take(args[0], args[1], args[2], ttl)
        elif cmd == "release" and len(args) == 2:
            ok, msg = release(args[0], args[1])
        elif cmd == "check" and len(args) == 2:
            ok, lk = check(args[0], args[1])
            b = batch_key(args[0])
            msg = (f"FREE {b}" if lk is None else f"HELD {b} by {lk['holder']} session {lk['session']} until {lk['expiresUtc']}"
                   + ("" if ok else " (another session: do not change, audit, send or withdraw this batch)"))
        elif cmd == "verify" and len(args) == 3:
            ok, msg = verify(args[0], args[1], int(args[2]) if args[2].lstrip("-").isdigit() else None)
        elif cmd == "list" and not args:
            locks, n = load(), now_utc()
            for b, lk in sorted(locks.items()):
                print(f"{b}  {lk['holder']:<9} {lk['session']:<32} {lk['sinceUtc']} -> {lk['expiresUtc']}  token {lk.get('token', '-')}  {'ACTIVE' if active(lk, n) else 'EXPIRED'}")
            if not locks:
                print("no locks")
            return 0
        else:
            print(__doc__); return 2
    except ValueError as e:
        print(f"ERROR {e}"); return 2
    print(msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
