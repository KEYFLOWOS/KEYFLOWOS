#!/usr/bin/env python3
"""lease.py - LC-D72c: leases on units of dossier work, for any number of independent Claude workers.

A lease says "worker W (session S, model M) is doing unit U until T, fencing token N". It lives in its own file
leases/<UNIT>.json on its OWN ref, refs/heads/atlas-leases (LC-D76a), never on atlas-coordination: claim, heartbeat and
release push one commit to that ref and do not move the main branch (only a unit's first acquisition after the cutover
pushes its one-off fence there, see below), so they do not race tools/sync_push.sh and a peer's lease change does not
touch your rebase or your derived files (once fetched it moves a ref, so the next prepush runs every test: LC-D76 r4
fast path). The push is the compare-and-swap:
tools/lease.py fetches the ref, re-reads the lease, writes it, commits on top of the ref as fetched and pushes (never
forced); a push that loses the race is re-read and re-evaluated, so it either succeeds on a still-free unit or fails
cleanly with LEASE_HELD. Pushed history is never rewritten.
LC-D76a r2, the SAFE CUTOVER while old-tool workers keep running old tools until they pull (they only know the old
path leases/ on atlas-coordination): every unit a new tool holds, SEQ-* and every unheld queue unit get a FENCE in the
old path - a lease held by the retired entry Claude-MIGRATED-TO-atlas-leases until 9999 - pushed to the branch BEFORE
any lease of that unit goes to the ref, so an old claim or `ledger_seq next` gets LEASE_HELD (if you see
MIGRATED-TO-atlas-leases, pull to get the new tools). Dual read: an old tool's lease in the old path (not a fence) stays
authoritative while it is live - new tools never claim or reserve over it, and its holder's heartbeat, release or
hand-off goes on in the old path (honoured; mirrored into the ref for information). The derived state/ files are built
from the main branch alone (a fence stands for the old file it replaced), so they never depend on the ref. Migration
(registry entry, fences, mirrors) is idempotent and race-safe: `lease.py migrate`, and every lease push runs it first.
LC-D76a r3: fences are never taken over by old code paths (e.g. an old lease.py whose OLD work_queue, loaded from a stale
tools/ copy with KF_ROOT, judges the retired fence holder ineligible): tools/work_queue.py build - the "regenerate" step
every old lease tool runs on the checkout it writes to before its commit and gate - refuses a write over a fence
(fence_guard: the old gate fails, nothing is pushed); a write that reaches the branch anyway is VOID (fence_void: the
lease ref decides, load_all ignores it, --check LEASE_FENCE_VOID) and the next lease push puts the fence back.
handoff pushes its wip/ files to the branch first (they are content), then the lease. `git fetch origin atlas-leases` or `lease.py list --fetch` refreshes
your view; tools/work_queue.py next --fetch does it too.

usage
  lease.py claim UNIT --worker W --session S [--model M] [--ttl-min 120] [--no-push]   prints "... token N"
  lease.py heartbeat UNIT --worker W --token N [--ttl-min 120] [--no-push]             extend a live lease
  lease.py handoff UNIT --worker W --token N [--path wip/...]... [--drive NAME:DRIVEID:RECEIPTSHA256]... [--note TEXT]
  lease.py release UNIT --worker W --token N [--done] [--note TEXT] [--no-push]   (--done is ignored for SEQ-*)
  lease.py verify UNIT --worker W --token N            exit 1 unless W holds a live lease with exactly token N
  lease.py show UNIT | list [--all]                     wall-clock view (HELD / STALE / RELEASED / DONE)
  lease.py --check                                      LEASES_OK or the problems (CI; no wall clock)
  lease.py --check-diff origin/atlas-coordination        LC-D76a (prepush): no unpushed commit adds or changes leases/
                                                        or removes a cutover fence
  lease.py migrate [--worker W]                         LC-D76a r2: run the cutover now (idempotent; lease pushes do it)

Rules
  - Only a registered, active Claude worker (tools/worker.py) whose session belongs to it and whose model it lists may
    claim; a unit of the work queue must also be eligible for that worker/session/model (tools/work_queue.py
    eligibility: the author of a batch never attacks, reviews or records it, and so on). SEQ-<PREFIX> (the recorder's
    ledger-number mutex, tools/ledger_seq.py) and ADHOC-<name> units need no queue entry.
  - TTL at most 360 minutes (PROTOCOL 11.1: claims at most 6 hours); default 120. Heartbeat before it runs out.
  - Expiry is automatic: once expiresUtc has passed any eligible worker may claim the unit; the claim records the
    takeover in history and keeps the hand-off, so the new holder resumes from the files it names.
  - SEQ-<PREFIX> is a mutex, never a unit of work: it is never DONE. release --done on it releases it (the --done is
    ignored and said so), and a SEQ-* lease left DONE by an older tool is re-acquirable (claim repairs it); --check
    reports LEASE_MUTEX_DONE. So the ledger-number mutex can always be taken again after a release or an expiry.
  - Fencing: every new hold gets a token one higher than any token ever issued for the unit (the counter survives
    release and expiry). Side effects (recording, sending a review) call verify with their token first.
  - Hand-off: work in progress lives where every worker can read it: wip/<batch>/r<N>/ on the branch, or the holder's
    own Drive folder with receipts, named in the lease's handoff block (never only a private scratch directory).
    handoff commits (and pushes) only wip/ files; a reviews/ file it names must already be pushed through
    tools/sync_push.sh (prepush). A failed handoff (fetch, push, race) never deletes the uncommitted hand-off files: they
    are backed up under .git/ first and always written back (LC-D72 r2).
  - The hand-off names paths, not pins: the sha256 recorded is informational (sha256AtHandoff); `work_queue.py next`
    shows the current hash of each file derived from the branch, and --check only requires the files of a lease that is
    not DONE to exist, plus the payload hashes that a READY wip/<batch>/r<N>/HANDOFF.json itself declares.
  - A DONE unit is never claimed again.
  - LC-D74: a live lease whose holder is no longer eligible for the unit (two incompatible roles in its batch by worker
    identity) does not block: an eligible worker's claim takes it over (INELIGIBLE_TAKEN_OVER, history kept) and the
    holder cannot renew it (HOLDER_INELIGIBLE). heartbeat works while your own commits wait for tools/sync_push.sh: it
    is committed and pushed from a temporary worktree of origin (your checkout is untouched). handoff folds unpushed
    commits that touch only the hand-off paths back in (the unit brief used to say "commit wip/, then handoff").
Env: KF_ROOT (repository root), KF_NOW (fixed UTC time, tests), KF_BRANCH (default atlas-coordination), KF_REGEN=0
(skip regenerating derived state after a change; tests)."""
import datetime, glob, hashlib, json, os, re, shutil, subprocess, sys, threading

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

FMT = "%Y-%m-%dT%H:%M:%SZ"
SCHEMA = "peopleworks.atlas.lease.v1"
UNIT_RX = re.compile(r"^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+){0,8}$")
MAX_TTL, DEFAULT_TTL = 360, 120
STATES = ("HELD", "RELEASED", "DONE")
HANDOFF_ROOTS = ("wip/", "reviews/")
RULE = ("LC-D72c: one lease file per unit; git push is the compare-and-swap (a lost race is undone and re-read, never "
        "force-pushed); TTL <= 360 min with heartbeat; an expired lease may be taken over by any eligible worker, keeping "
        "the hand-off; each new hold gets a higher fencing token; a DONE unit is never claimed again.")
REGEN = (("tools/work_queue.py", "build"), ("tools/atlas_progress.py",), ("tools/bottleneck_engine.py",))


def now():
    return os.environ.get("KF_NOW") or datetime.datetime.now(datetime.timezone.utc).strftime(FMT)


def ts(s):
    return datetime.datetime.strptime(s, FMT).replace(tzinfo=datetime.timezone.utc)


def plus(t, minutes):
    return (ts(t) + datetime.timedelta(minutes=int(minutes))).strftime(FMT)


_TL = threading.local()  # LC-D76a: per thread, the lease directories every load/save uses (materialised lease-ref views)


def _dirs():
    if not hasattr(_TL, "dirs"):
        _TL.dirs = []
    return _TL.dirs


def ldir(root=None):
    if _dirs():
        return _dirs()[-1]
    return os.path.join(root or ROOT, "leases")


# --------------------------------------------------------------------------------------------- LC-D76a: the lease ref
# Leases live on their own ref, refs/heads/atlas-leases (tree: leases/<UNIT>.json), never on atlas-coordination, so a
# claim, heartbeat or release never moves the main branch and never races tools/sync_push.py. cas_lease() pushes one
# commit whose parent is the ref as fetched: a plain (never forced) push is the compare-and-swap; a lost race re-reads
# the ref and re-evaluates. Backward compatibility (LC-D76a r2, the safe cutover below): the old path leases/ on
# atlas-coordination is read too; an old tool's lease there stays authoritative for its unit until it ends, and every
# unit a new tool holds is fenced there first, so old tools that have not pulled get LEASE_HELD instead of claiming it
# again. The derived state/ files are built from the main branch only (its leases/, a fence standing for the old file
# it replaced), so a lease change never alters them. Env KF_LEASE_REF (default atlas-leases).

def lease_ref():
    return os.environ.get("KF_LEASE_REF", "atlas-leases")


def tracking_ref():
    return f"refs/remotes/origin/{lease_ref()}"


def _g(root, *args, env=None, inp=None):
    return subprocess.run(["git", *args], cwd=root, capture_output=True, env=env, input=inp)


def _rev(root, ref):
    r = _g(root, "rev-parse", "-q", "--verify", ref + "^{commit}")
    return r.stdout.decode().strip() if r.returncode == 0 else None


def _tree_leases(root, ref, sub="leases/"):
    """unit -> raw bytes of every leases/<UNIT>.json in ref ({} when the ref or the directory is missing)."""
    r = _g(root, "ls-tree", "-z", "--name-only", ref, sub)
    if r.returncode != 0:
        return {}
    names = [n.decode() for n in r.stdout.split(b"\0") if n.endswith(b".json")]
    if not names:
        return {}
    r = _g(root, "cat-file", "--batch", inp="".join(f"{ref}:{n}\n" for n in names).encode())
    out, buf, i = {}, r.stdout, 0
    for n in names:
        nl = buf.index(b"\n", i)
        head = buf[i:nl].split()
        if len(head) < 3 or head[1] != b"blob":
            i = nl + 1
            continue
        size = int(head[2])
        out[os.path.basename(n)[:-5]] = buf[nl + 1:nl + 1 + size]
        i = nl + 1 + size + 1
    return out


def _parse(raw):
    try:
        d = json.loads(raw)
    except ValueError:
        return None
    return d if isinstance(d, dict) else None


def _tok(d):
    return int((d or {}).get("fencing") or (d or {}).get("token") or 0)


def _last_event(d):
    t = max(str((d or {}).get(k) or "") for k in ("sinceUtc", "heartbeatUtc", "releasedUtc"))
    return max([t] + [str(h.get("endUtc") or "") for h in (d or {}).get("history") or [] if isinstance(h, dict)])


def merge_newest(*layers):
    """unit -> lease over layers of COPIES OF ONE SOURCE (oldest first): the copy with the highest fencing token, then
    the later event, then HELD. lastIssued is the per-prefix maximum. Not used to combine the old path with the lease ref
    (tokens there are counted independently: resolve() decides that by the cutover fence, LC-D76a r2)."""
    out, issued = {}, {}
    for layer in layers:
        for u, d in (layer or {}).items():
            if not isinstance(d, dict):
                continue
            for k, v in ((d.get("lastIssued") or {}) if isinstance(d.get("lastIssued"), dict) else {}).items():
                if isinstance(v, int):
                    issued.setdefault(u, {})[k] = max(v, issued.get(u, {}).get(k, 0))
            o = out.get(u)
            if o is None or (_tok(d), _last_event(d), d.get("state") == "HELD") >= (_tok(o), _last_event(o), o.get("state") == "HELD"):
                out[u] = d
    for u, li in issued.items():
        if out[u].get("lastIssued") != li:
            out[u] = dict(out[u], lastIssued=li)
    return out


# --------------------------------------------------------------------------------------------- LC-D76a r2: safe cutover
# Old tools (before LC-D76a) only know leases/ on atlas-coordination and their own old prepush. The cutover keeps every
# one of them safe while they keep running until they pull:
#   1. FENCES. A fence is a lease file in the old path, held by the retired registry entry FENCE_WORKER until 9999, that
#      the OLD lease.py reads as a live foreign lease: an old claim gets "LEASE_HELD <unit> by
#      Claude-MIGRATED-TO-atlas-leases" and an old `ledger_seq next` is refused. The fence passes the old --check (its
#      holder is registered, its session is the holder's, ttlMin <= 360), so the old gate still accepts an old tool's
#      release, heartbeat or hand-off of a lease it took before the cutover. The fence keeps the old file it replaced
#      under "prior". Fenced: SEQ-* and every unit of state/WORK-QUEUE.json that has no live lease in the old path
#      (fence pass, run by every new-tool lease push, so units that appear later are fenced too) and every unit a new
#      tool acquires (claim, reservation, LC-D74 takeover): a lease is written to the lease ref ONLY after a fence for
#      its unit is on origin/atlas-coordination. The fence push is a plain push of one commit on the fetched tip (the
#      compare-and-swap); an old tool's claim races it on the same branch, so exactly one of them lands.
#   2. DUAL READ (resolve()). A lease file in the old path that is NOT a fence was written by an old tool (before or
#      after the cutover) and is authoritative for its unit: new tools treat it as held while it is live (SEQ-CL
#      included) and never claim or reserve over it; its holder's heartbeat, release, hand-off or renewal goes on in the
#      old path (old tool, or a new tool writing the old path from a temporary worktree), so it is honoured, and a copy
#      is mirrored into the ref (mirrorOf; informational, never authoritative). Fencing tokens of the two places are
#      never ranked against each other; a new hold takes a token above every copy (old path, prior, ref).
#   3. A fence is never written over a live old-path lease except by an acquisition that the rules allow over it (the
#      same holder's reservation, an LC-D74 takeover), and never removed (--check-diff: LEASE_FENCE_REMOVED).
# The registry entry, the fence pass and the mirrors are idempotent and race-safe: each is a compare-and-swap push that
# is re-evaluated from a fresh fetch after a lost race, so several new-tool workers may run them at once.
FENCE_WORKER = "Claude-MIGRATED-TO-atlas-leases"
FENCE_SESSION = FENCE_WORKER + "/git-pull-for-the-new-lease-tools"
FENCE_EXPIRES = "9999-12-31T23:59:59Z"
FENCE_MODEL = "claude-cutover-fence"
FENCE_RULE = ("LC-D76a cutover fence: the lease of this unit lives on refs/heads/atlas-leases (tools/lease.py), not here. An old "
              "lease tool sees LEASE_HELD and must not claim it: if you see MIGRATED-TO-atlas-leases, pull to get the new tools "
              "(runbooks/JOIN.md).")
MIRROR_KEYS = ("mirrorOf", "mirroredUtc")


def is_fence(d):
    return isinstance(d, dict) and d.get("worker") == FENCE_WORKER


def fence_ok(d):
    """A fence as tools/lease.py writes it: HELD by the fence holder's own session until FENCE_EXPIRES."""
    return is_fence(d) and d.get("state") == "HELD" and d.get("session") == FENCE_SESSION and d.get("expiresUtc") == FENCE_EXPIRES


def fence_void(d):
    """LC-D76a r3: an old-path lease file that an OLD lease tool wrote over a fence - its history names the fence holder,
    but it is no fence (an old claim that took the fence over: an old work_queue, e.g. loaded from a stale tools/ copy
    with KF_ROOT, judges the retired fence holder ineligible; or an old release of the fence under its label followed by
    a claim). Fences are never taken over: such a file is VOID - the unit stays fenced, the lease ref alone decides who
    holds it (resolve), load_all reads nothing from it, --check reports it (LEASE_FENCE_VOID) and the next lease push
    puts the fence back (fence_targets)."""
    return isinstance(d, dict) and not is_fence(d) and any(
        isinstance(h, dict) and h.get("worker") == FENCE_WORKER for h in (d.get("history") or []) if isinstance(d.get("history"), list))


def fence_broken(d):
    """A fence an old tool changed (fence_void, or the fence holder's lease no longer HELD as written: an old release of
    it under its label): restored by the next lease push."""
    return fence_void(d) or (is_fence(d) and not fence_ok(d))


# LC-D76a r3: the holder that tools/work_queue.py build (which every old lease tool runs as its "regenerate" step, from the
# checkout it writes to, before its commit and gate) puts on an old-path lease file written over a fence in the working
# tree, so the OLD gate refuses that commit (LEASE_UNREGISTERED) and nothing is pushed: see fence_guard.
GUARD_HOLDER = "REFUSED-fence-of-MIGRATED-TO-atlas-leases:git-pull-then-run-python3-tools/lease.py-from-your-own-checkout"


def fence_guard(root=None):
    """LC-D76a r3: [message] for every leases/<U>.json in the working tree of root that differs from HEAD where HEAD's
    copy is a fence (or a void one): an old lease tool wrote over it (only old tools write leases/ in a working tree, and
    new tools never change a fence). Each such file gets GUARD_HOLDER as its holder (its own holder kept as
    refusedHolder), so the old tool's gate fails with GATE_FAILED and its cas loop undoes the commit; a new tool's
    prepush stops on the message. Nothing outside leases/ is touched."""
    root = root or ROOT
    r = _g(root, "diff", "--name-only", "-z", "HEAD", "--", "leases/")
    if r.returncode != 0:
        return []
    out = []
    for rel in sorted(os.fsdecode(x) for x in r.stdout.split(b"\0") if x):
        head = _parse(_g(root, "show", f"HEAD:{rel}").stdout or b"null")
        fp = os.path.join(root, rel)
        if not (is_fence(head) or fence_void(head)) or not os.path.isfile(fp):
            continue
        try:
            d = _rj(fp)
        except Exception:  # noqa: BLE001  (not JSON: the old gate refuses it anyway)
            d = None
        if isinstance(d, dict) and d.get("worker") != GUARD_HOLDER:
            d = dict(d, worker=GUARD_HOLDER, refusedHolder=d.get("worker"))
            with open(fp, "w", encoding="utf-8") as f:
                f.write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
        out.append(f"LEASE_FENCE_OVERWRITE {rel}: an old lease tool wrote over this unit's cutover fence; refused (fences are never "
                   f"taken over: its lease lives on refs/heads/{lease_ref()}). git pull, then use python3 tools/lease.py from your "
                   "own up-to-date checkout (runbooks/JOIN.md; LC-D76a r3)")
    return out


def _mirror(d):
    return isinstance(d, dict) and bool(d.get("mirrorOf"))


def _unmirror(d):
    return {k: v for k, v in d.items() if k not in MIRROR_KEYS} if isinstance(d, dict) else d


def _dump(d):
    return (json.dumps(d, indent=1, ensure_ascii=False) + "\n").encode()


def make_fence(unit, prior, at, voided=None):
    """voided (LC-D76a r3): the broken fence or void file this fence replaces, kept for the record (never read)."""
    t = max(_tok(prior), int((prior or {}).get("token") or 0) if isinstance((prior or {}).get("token"), int) else 0, 1)
    d = {"schema": SCHEMA, "unit": unit, "state": "HELD", "worker": FENCE_WORKER, "session": FENCE_SESSION, "model": FENCE_MODEL,
         "role": unit_role(unit), "token": t, "fencing": t, "sinceUtc": at, "heartbeatUtc": at, "expiresUtc": FENCE_EXPIRES,
         "ttlMin": MAX_TTL, "handoff": {"branchPaths": [], "driveFiles": [], "note": "", "atUtc": None}, "history": [],
         "rule": FENCE_RULE, "movedTo": "refs/heads/" + lease_ref(), "prior": prior if isinstance(prior, dict) else None}
    if isinstance(voided, dict):
        d["fencing"] = max(t, _tok(voided), voided.get("token") if isinstance(voided.get("token"), int) else 0)
        d["voided"] = [voided]
    return d


def fence_entry(at):
    """The registry entry that holds the fences: retired (it can never claim), Claude kind so the old --check accepts it."""
    return {"schema": W.SCHEMA, "name": FENCE_WORKER, "kind": "claude", "legacy": False, "models": [FENCE_MODEL],
            "sessionPrefixes": [], "driveFolder": W.drive_form(FENCE_WORKER), "registeredUtc": at, "heartbeatUtc": at,
            "status": "retired", "retiredUtc": at, "lastWriter": FENCE_WORKER,
            "registeredBySession": "tools/lease.py (LC-D76a cutover; no session: not a worker)",
            "note": ("LC-D76a cutover: not a worker. It only holds the fences in the old lease path leases/ on atlas-coordination "
                     "that keep old lease tools from claiming units whose leases now live on refs/heads/atlas-leases. Written "
                     "by tools/lease.py, retired from the start, never claims.")}


def resolve(legacy, ref):
    """LC-D76a r2: the leases in force, unit -> lease, from the old path (legacy: leases/ of atlas-coordination; may hold
    fences) and the lease ref. Per unit:
      - old-path file is a FENCE: the ref copy (not a mirror), else the old file the fence replaced (prior); the same for a
        VOID file (fence_void: an old tool wrote over the fence; LC-D76a r3), whose tokens still count for fencing;
      - old-path file is a lease (an old tool's): it is authoritative: a live copy wins (the old file first: old tools
        cannot see the ref), else the higher (token, event) of the old file and a non-mirror ref copy;
      - no old-path file: the ref copy.
    fencing becomes the highest token of every copy (so a new hold takes a token above all of them) and lastIssued the
    per-prefix maximum (a reserved ledger number is never handed out again)."""
    out = {}
    for u in sorted(set(legacy or {}) | set(ref or {})):
        Ld = (legacy or {}).get(u) if isinstance((legacy or {}).get(u), dict) else None
        Rd = (ref or {}).get(u) if isinstance((ref or {}).get(u), dict) else None
        real = Rd if Rd is not None and not _mirror(Rd) else None
        prior = Ld.get("prior") if is_fence(Ld) and isinstance(Ld.get("prior"), dict) else None
        if is_fence(Ld) or fence_void(Ld):  # LC-D76a r3: a void file (an old tool's write over a fence) is never honoured
            base = real or prior
        elif Ld is not None:
            cands = [Ld] + ([real] if real else [])
            alive = [c for c in cands if live(c)]
            base = alive[0] if alive else max(cands, key=lambda c: (_tok(c), _last_event(c)))
        else:
            base = Rd
        if base is None:
            continue
        copies = [x for x in (None if is_fence(Ld) else Ld, Rd, prior, base) if isinstance(x, dict)]
        d = _unmirror(dict(base))
        fen = max([_tok(x) for x in copies] + [x.get("token") for x in copies if isinstance(x.get("token"), int)])
        if fen > int(d.get("fencing") or 0):
            d["fencing"] = fen
        issued = {}
        for x in copies:
            for k, v in ((x.get("lastIssued") or {}) if isinstance(x.get("lastIssued"), dict) else {}).items():
                if isinstance(v, int):
                    issued[k] = max(v, issued.get(k, 0))
        if issued:
            d["lastIssued"] = issued
        out[u] = d
    return out


def fetch_leases(root=None):
    """Fetch the lease ref into refs/remotes/origin/<ref>. False when origin has no lease ref yet (or no origin)."""
    root = root or ROOT
    r = _g(root, "fetch", "-q", "origin", f"+refs/heads/{lease_ref()}:{tracking_ref()}")
    return r.returncode == 0


def _layer(root, ref):
    return {u: _parse(b) for u, b in _tree_leases(root, ref).items()}


def _worktree_layer(root):
    out = {}
    for p in sorted(glob.glob(os.path.join(root, "leases", "*.json"))):
        try:
            d = _rj(p)
        except Exception:  # noqa: BLE001
            continue
        if isinstance(d, dict):
            out[os.path.basename(p)[:-5]] = d
    return out


def pushed_view(root=None, branch=None):
    """The leases in force as pushed: resolve(leases/ of origin/<branch>, the lease ref), both as last fetched. {} when
    neither exists (a checkout without origin: tests, CI)."""
    root, branch = root or ROOT, branch or os.environ.get("KF_BRANCH", "atlas-coordination")
    return resolve(_layer(root, f"origin/{branch}"), _layer(root, tracking_ref()))


def live_view(root=None, branch=None):
    """What `work_queue.py next` and `lease.py show/list/verify` judge by: pushed_view(); a checkout without
    origin/<branch> reads its working tree's leases/ as the old path."""
    root, branch = root or ROOT, branch or os.environ.get("KF_BRANCH", "atlas-coordination")
    legacy = _layer(root, f"origin/{branch}") if _rev(root, f"origin/{branch}") else _worktree_layer(root)
    return resolve(legacy, _layer(root, tracking_ref()))


def _write_view(view, d):
    os.makedirs(d, exist_ok=True)
    for u, x in view.items():
        with open(os.path.join(d, f"{u}.json"), "w", encoding="utf-8") as f:
            f.write(json.dumps(x, indent=1, ensure_ascii=False) + "\n")


class lease_dir:
    """Context manager: every load/save/load_all inside uses this directory (pre-filled with view) instead of
    <root>/leases. Removes it on exit."""

    def __init__(self, view):
        import tempfile
        self.view, self.dir = view, tempfile.mkdtemp(prefix="kf-leases-")

    def __enter__(self):
        _write_view(self.view, self.dir)
        _dirs().append(self.dir)
        return self.dir

    def __exit__(self, *exc):
        _dirs().remove(self.dir)
        shutil.rmtree(self.dir, ignore_errors=True)
        return False


def _ident_env(root):
    env = dict(os.environ)
    for k, cfg in (("GIT_AUTHOR_NAME", "user.name"), ("GIT_AUTHOR_EMAIL", "user.email")):
        if not env.get(k) and _g(root, "config", cfg).returncode != 0:
            env[k] = "atlas-lease" if k.endswith("NAME") else "atlas-lease@localhost"
    env.setdefault("GIT_COMMITTER_NAME", env.get("GIT_AUTHOR_NAME") or _g(root, "config", "user.name").stdout.decode().strip() or "atlas-lease")
    env.setdefault("GIT_COMMITTER_EMAIL", env.get("GIT_AUTHOR_EMAIL") or _g(root, "config", "user.email").stdout.decode().strip() or "atlas-lease@localhost")
    return env


def _commit_leases(root, old, changed, msg):
    """A commit on top of old (None: a root commit) whose tree is old's with the changed {unit: bytes} files replaced."""
    import tempfile
    fd, idx = tempfile.mkstemp(prefix="kf-lease-index-")
    os.close(fd)
    os.remove(idx)
    env = dict(_ident_env(root), GIT_INDEX_FILE=idx)
    try:
        r = _g(root, "read-tree", old, env=env) if old else _g(root, "read-tree", "--empty", env=env)
        if r.returncode != 0:
            raise RuntimeError(r.stderr.decode()[:300])
        for u, body in sorted(changed.items()):
            blob = _g(root, "hash-object", "-w", "--stdin", inp=body).stdout.decode().strip()
            _g(root, "update-index", "--add", "--cacheinfo", f"100644,{blob},leases/{u}.json", env=env)
        tree = _g(root, "write-tree", env=env).stdout.decode().strip()
        r = _g(root, "commit-tree", tree, *(["-p", old] if old else []), "-m", msg, env=env)
        if r.returncode != 0:
            raise RuntimeError(r.stderr.decode()[:300])
        return r.stdout.decode().strip()
    finally:
        if os.path.exists(idx):
            os.remove(idx)


def check_units(units, root=None):
    """The --check rules for the given lease files of the current lease directory (a lease push gates on these)."""
    root = root or ROOT
    errs, workers = [], W.load_all(root)
    for u in units:
        d = load(u, root)
        errs += [e for e in _check_one(f"leases/{u}.json", u, d, workers, root)]
    return errs


def _takes_root(fn):
    import inspect
    try:
        return len(inspect.signature(fn).parameters) >= 1
    except (TypeError, ValueError):
        return False


def queue_units(root, rev):
    """The unit ids of state/WORK-QUEUE.json at rev (the committed queue; [] when missing)."""
    r = _g(root, "show", f"{rev}:state/WORK-QUEUE.json")
    if r.returncode != 0:
        return []
    try:
        return [u["id"] for u in json.loads(r.stdout).get("units") or [] if isinstance(u, dict) and UNIT_RX.match(str(u.get("id") or ""))]
    except (ValueError, AttributeError):
        return []


def fence_targets(root, branch, legacy, at, extra=()):
    """unit -> prior (the old-path file a fence replaces, or None): SEQ-CL, every SEQ-* and every queue unit of
    origin/<branch> whose old-path file is missing, released, expired or a mutex left DONE - never a live old-tool lease,
    a finished (DONE) unit or a fence. extra: units being acquired now (fenced even over a live lease: the caller's
    acquisition was judged allowed over it). LC-D76a r3: a fence an old tool broke (fence_broken: written over, or
    released under its label), queued or not, is fenced again, with the prior of its last intact fence."""
    units = set(queue_units(root, f"origin/{branch}")) | {"SEQ-CL"} | {u for u in legacy if is_mutex(u)}
    units |= {u for u, d in legacy.items() if fence_broken(d)}
    out = {}
    for u in sorted(units | set(extra)):
        present, d = u in legacy, legacy.get(u)
        if fence_ok(d):
            continue
        if fence_broken(d):
            out[u] = _fence_prior(root, f"origin/{branch}", u, d)
            continue
        if present and not isinstance(d, dict) and u not in extra:
            continue
        if u not in extra and d is not None and (live(d, at) or (d.get("state") == "DONE" and not is_mutex(u))):
            continue
        out[u] = d if isinstance(d, dict) else None
    return out


def _fence_prior(root, rev, unit, d):
    """The prior of the last intact fence of unit on rev's history (the old file the first fence replaced), so a
    restored fence stands for the same thing as before the old tool's write (the derived files do not change)."""
    if is_fence(d) and isinstance(d.get("prior"), dict):
        return d["prior"]
    r = _g(root, "log", "--format=%H", rev, "--", f"leases/{unit}.json")
    for c in r.stdout.decode().split()[:200]:
        x = _parse(_g(root, "show", f"{c}:leases/{unit}.json").stdout or b"null")
        if fence_ok(x):
            return x.get("prior") if isinstance(x.get("prior"), dict) else None
    return None


def _push_fences(root, branch, targets, at, worker, legacy=None):
    """One commit on the fetched origin/<branch> tip adding the fences; a plain push (the compare-and-swap with old
    tools' claims and every other push to the branch). True when it landed. legacy: the old path as read, so a broken
    fence's file is kept in the new fence (voided)."""
    tip = _rev(root, f"origin/{branch}")
    if not tip:
        return False
    body = (f"LC-D76a cutover: fence {len(targets)} unit(s) in the old lease path ({', '.join(sorted(targets)[:6])}"
            f"{' ...' if len(targets) > 6 else ''})\n\nAn old lease tool now sees LEASE_HELD by {FENCE_WORKER} for them: their leases "
            f"live on refs/heads/{lease_ref()} (tools/lease.py). If you see MIGRATED-TO-atlas-leases, pull to get the new tools."
            f"\n\nAtlas-Worker: {worker or os.environ.get('KF_WORKER') or FENCE_WORKER}")
    lg = legacy or {}
    new = _commit_leases(root, tip, {u: _dump(make_fence(u, p, at, voided=lg.get(u) if fence_broken(lg.get(u)) else None))
                                     for u, p in targets.items()}, body)
    if _g(root, "push", "-q", "origin", f"{new}:refs/heads/{branch}").returncode != 0:
        return False
    _g(root, "update-ref", f"refs/remotes/origin/{branch}", new)
    return True


def ensure_registry(root=None, branch=None):
    """(ok, note): the fence holder's registry entry is on origin/<branch> (registered by the first new-tool lease push,
    from a temporary worktree with the derived files regenerated; a lost race re-reads and finds it there)."""
    root, branch = root or ROOT, branch or os.environ.get("KF_BRANCH", "atlas-coordination")
    if _g(root, "cat-file", "-e", f"origin/{branch}:config/workers/{FENCE_WORKER}.json").returncode == 0:
        return True, ""

    def make_apply(wt):
        def apply():
            p = W.entry_path(FENCE_WORKER, wt)
            if os.path.exists(p):
                return True, f"{FENCE_WORKER} already registered"
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8") as f:
                f.write(W.dump(fence_entry(now())))
            W.build(wt)
            return True, f"REGISTERED {FENCE_WORKER} (retired; holds the old-path fences)"
        return apply
    ok, msg = cas_commit_isolated(root, make_apply, f"LC-D76a cutover: register {FENCE_WORKER}, the holder of the old-path fences",
                                  paths=["config/workers"], worker=FENCE_WORKER)
    return ok, (msg or "registered") if ok else msg


def _legacy_write(root, apply_fn, units, msg, worker):
    """A lease taken by an old tool before or after the cutover goes on in the old path (honoured there): its holder's
    heartbeat, release, hand-off or renewal is written to leases/<unit>.json on the branch from a temporary worktree
    (old-style compare-and-swap, derived files regenerated); a fence that landed meanwhile refuses it."""
    if not _takes_root(apply_fn):
        return False, f"LEGACY_HOLD {units}: this lease lives in the old path; use tools/lease.py to change it"
    ok, out = cas_commit_isolated(root, lambda wt: (lambda: apply_fn(wt)),
                                  msg + "\n\nLC-D76a cutover: this lease was taken in the old path leases/ on the branch and is honoured "
                                  "there until it is released or expires", paths=[f"leases/{u}.json" for u in units], worker=worker)
    return ok, out + " (old-path lease: written in leases/ on the branch, LC-D76a cutover)"


def cas_lease(root, apply_fn, msg, worker=None, tries=8, hook=None, branch=None):
    """LC-D76a: apply_fn() (re-evaluated on every try) against the leases in force (resolve()), then push the lease files
    it changed as one commit on refs/heads/<lease ref> whose parent is the ref as fetched (no ref yet: a root commit). A
    plain push: if a peer moved the ref meanwhile it is refused, and the next try re-reads.
    LC-D76a r2 (safe cutover), before that push: the fence holder is registered (once), and every unit the commit writes
    plus every unfenced SEQ-* / queue unit gets its fence on origin/<branch> (a plain push of one commit; a lost race
    re-reads). A change to a lease that lives in the old path (an old tool's, same holder and token) is written there
    instead (_legacy_write). Live old-path leases are mirrored into the ref (informational). Nothing else of the old path
    is copied: old-path and ref tokens are never ranked against each other. hook(n) runs just before the n-th ref push
    (tests). apply_fn may take the root to act on (needed only for old-path leases). Returns (ok, msg)."""
    import random, time
    root, branch = root or ROOT, branch or os.environ.get("KF_BRANCH", "atlas-coordination")
    trailer = f"\n\nAtlas-Worker: {worker or os.environ.get('KF_WORKER') or 'unknown'}"
    last, pushes, fails, rounds = "", 0, 0, 0
    while fails < tries and rounds < 4 * tries:
        rounds += 1
        if _g(root, "fetch", "-q", "origin", branch).returncode != 0:
            return False, f"FETCH_FAILED origin {branch}"
        ok, note = ensure_registry(root, branch)
        if not ok:
            return False, f"CUTOVER_REGISTRY_FAILED: {note}"
        if note:
            continue  # registered just now: re-read the branch
        had_ref = fetch_leases(root)
        old = _rev(root, tracking_ref()) if had_ref else None
        refb = _tree_leases(root, old) if old else {}
        ref = {u: _parse(b) for u, b in refb.items()}
        legacy = _layer(root, f"origin/{branch}")
        at = now()
        view = resolve(legacy, ref)
        with lease_dir(view) as d:
            ok, last = apply_fn()
            if not ok:
                return False, last
            now_b = {os.path.basename(p)[:-5]: _rb(p) for p in glob.glob(os.path.join(d, "*.json"))}
            touched = {u: b for u, b in now_b.items() if (_dump(view[u]) if u in view else None) != b}
            errs = check_units(sorted(touched), root)
        if errs:
            return False, "GATE_FAILED (nothing pushed): " + "; ".join(errs[:5])
        docs = {u: json.loads(b) for u, b in touched.items()}
        old_path = [u for u, D in docs.items() if isinstance(legacy.get(u), dict) and not is_fence(legacy[u]) and not fence_void(legacy[u])
                    and D.get("worker") == legacy[u].get("worker") and D.get("token") == legacy[u].get("token")]
        if old_path:
            return _legacy_write(root, apply_fn, old_path, msg, worker)
        acquire = [u for u in docs if not fence_ok(legacy.get(u))]
        targets = fence_targets(root, branch, legacy, at, extra=acquire)
        if targets:
            if not _push_fences(root, branch, targets, at, worker, legacy):
                fails += 1
                time.sleep(min(2.0, 0.05 * (2 ** fails)) * random.random())
            continue  # re-read with the fences in place (or after the lost race)
        mirrors = {}
        for u, Ld in legacy.items():
            if u in touched or not isinstance(Ld, dict) or is_fence(Ld) or fence_void(Ld) or not live(Ld, at):
                continue
            Rd = ref.get(u)
            if Rd is None or (_mirror(Rd) and _unmirror(Rd) != Ld):
                mirrors[u] = _dump(dict(Ld, mirrorOf=f"{branch}:leases/{u}.json", mirroredUtc=at))
        changed = dict(mirrors, **touched)
        changed = {u: b for u, b in changed.items() if refb.get(u) != b}
        if not changed:
            return True, last + " (no change to push)"
        body = msg + (f"\n\nLC-D76a: {len(mirrors)} live old-path lease(s) mirrored (informational; the old path stays authoritative "
                      "for them until they end)" if mirrors else "") + \
            "\n\nLC-D76a lease change (tools/lease.py cas_lease: a push to refs/heads/" + lease_ref() + " is the compare-and-swap; " + \
            branch + " carries only the cutover fences)" + trailer
        new = _commit_leases(root, old, changed, body)
        pushes += 1
        if hook:
            hook(pushes)
        r = _g(root, "push", "-q", "origin", f"{new}:refs/heads/{lease_ref()}")
        if r.returncode == 0:
            _g(root, "update-ref", tracking_ref(), new)
            return True, last + f" (pushed {lease_ref()} {new[:8]}{'; created the lease ref' if not old else ''})"
        fails += 1
        time.sleep(min(2.0, 0.05 * (2 ** fails)) * random.random())
    return False, f"PUSH_GAVE_UP after {tries} lost races on {lease_ref()} / {branch}: {last}"


def migrate(root=None, worker=None):
    """LC-D76a cutover, idempotent (`lease.py migrate`; every lease push does the same first): register the fence holder,
    fence SEQ-* and every unheld queue unit in the old path, mirror the live old-path leases into the ref."""
    return cas_lease(root or ROOT, lambda r=None: (True, "MIGRATED"), "LC-D76a cutover: fence the old lease path, mirror live old leases",
                     worker=worker or FENCE_WORKER)


def check_diff(base, root=None):
    """LC-D76a: unpushed commits (base..HEAD) never add or change leases/ on the main branch: leases live on the lease
    ref (tools/lease.py), and the old path only gets the cutover fences, which tools/lease.py pushes itself. Removing an
    old lease file is allowed, removing a fence is not (old tools would claim the unit again: LEASE_FENCE_REMOVED)."""
    root = root or ROOT
    r = _g(root, "diff", "--name-status", "--no-renames", f"{base}...HEAD", "--", "leases/")
    errs = []
    for ln in r.stdout.decode().splitlines():
        if not ln:
            continue
        st, p = ln[0], ln.split("\t", 1)[1]
        if st in "AMT":
            errs.append(f"LEASE_ON_MAIN {p}: leases live on refs/heads/{lease_ref()} (tools/lease.py pushes them); never commit leases/ to the branch (LC-D76a)")
        elif st == "D":
            mb = _g(root, "merge-base", base, "HEAD").stdout.decode().strip() or base
            if is_fence(_parse(_g(root, "show", f"{mb}:{p}").stdout or b"null")):
                errs.append(f"LEASE_FENCE_REMOVED {p}: a cutover fence keeps old lease tools from claiming this unit; never remove it (LC-D76a)")
    return errs


def lpath(unit, root=None):
    return os.path.join(ldir(root), f"{unit}.json")


def load(unit, root=None):
    p = lpath(unit, root)
    return _rj(p) if os.path.exists(p) else None


def load_all(root=None):
    out = {}
    for p in sorted(glob.glob(os.path.join(ldir(root), "*.json"))):
        try:
            d = _rj(p)
        except Exception:  # noqa: BLE001
            continue
        if is_fence(d):  # LC-D76a r2: a cutover fence stands for the old file it replaced (derived files never change)
            d = d.get("prior")
        elif fence_void(d):  # LC-D76a r3: an old tool's write over a fence counts for nothing
            d = None
        if isinstance(d, dict):
            out[os.path.basename(p)[:-5]] = d
    return out


def save(d, root=None):
    os.makedirs(ldir(root), exist_ok=True)
    with open(lpath(d["unit"], root), "w", encoding="utf-8") as f:
        f.write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")


def live(d, at=None):
    """True when the lease is HELD and at < expiresUtc."""
    return bool(d) and d.get("state") == "HELD" and (at or now()) < str(d.get("expiresUtc") or "")


def status(d, at=None):
    if not d:
        return "FREE"
    if d.get("state") == "HELD":
        return "HELD" if live(d, at) else "STALE"
    return d.get("state")


def sha_file(p):
    return hashlib.sha256(_rb(p)).hexdigest()


def special(unit):
    return unit.startswith("SEQ-") or unit.startswith("ADHOC-")


def is_mutex(unit):
    """SEQ-<PREFIX>: the recorder's ledger-number mutex. Never DONE, always re-acquirable (LC-D72 r2)."""
    return str(unit or "").startswith("SEQ-")


def holder_ok(root, worker, session, model):
    workers = W.load_all(root)
    e = workers.get(worker)
    if not e:
        return False, f"UNREGISTERED_WORKER {worker}: register first (python3 tools/worker.py register ...; runbooks/JOIN.md)"
    if e.get("status") != "active":
        return False, f"WORKER_RETIRED {worker}"
    if not W.is_claude(e):
        return False, f"NOT_CLAUDE {worker}: units of the dossier queue are Claude-lane work (LC-D36/LC-D68/LC-D69)"
    owner = W.whois(session, workers)
    if not owner or owner.get("name") != worker:
        return False, (f"SESSION_NOT_YOURS {session}: it belongs to {owner.get('name') if owner else 'nobody'}; use a session "
                       f"id under one of your prefixes {W.prefixes(e)} or add yours with worker.py add-session")
    if model and model not in (e.get("models") or []):
        return False, f"MODEL_NOT_LISTED {model}: {worker} lists {e.get('models')}; add it by re-registering a new handle or ask in JOIN"
    return True, ""


def _eligible(root, unit, worker, session, model):
    if special(unit):
        return True, "special unit"
    try:
        import work_queue  # noqa: E402
    except ImportError:
        return False, "UNKNOWN_UNIT: tools/work_queue.py is missing"
    return work_queue.eligibility(unit, worker, session, model, root=root)


def _holder_ineligible(root, unit):
    """LC-D74: (True, reason) when the live holder of unit is no longer eligible for it (work_queue rules)."""
    try:
        import work_queue  # noqa: E402
    except ImportError:
        return False, ""
    try:
        return work_queue.lease_holder_ineligible(unit, root=root)
    except Exception:  # noqa: BLE001  (a partial sandbox without the queue inputs: never a takeover)
        return False, ""


def claim(unit, worker, session, model=None, ttl=DEFAULT_TTL, root=None, at=None, check_eligible=True):
    """(ok, msg, token). Pure file operation on root; cas_commit wraps it for the branch."""
    at = at or now()
    if not UNIT_RX.match(unit or ""):
        return False, f"BAD_UNIT {unit}: upper-case id like G001-LEAN-AUTHOR, D314-DEPTH-ATTACK-A1, SEQ-CL", None
    if not 1 <= int(ttl) <= MAX_TTL:
        return False, f"BAD_TTL {ttl}: 1..{MAX_TTL} minutes", None
    ok, why = holder_ok(root, worker, session, model)
    if not ok:
        return False, why, None
    cur = load(unit, root)
    repaired = ""
    if cur and cur.get("state") == "DONE":
        if not is_mutex(unit):
            return False, f"UNIT_DONE {unit}: finished by {cur.get('worker')} (token {cur.get('token')})", None
        cur = dict(cur, state="RELEASED")  # a mutex is never DONE: an old `release --done` must not brick recording
        repaired = " (repaired a mutex left DONE: SEQ-* is never DONE)"
    taken_inelig = ""
    if live(cur, at):
        bad, why_bad = _holder_ineligible(root, unit) if check_eligible and not special(unit) else (False, "")
        if cur.get("worker") == worker and cur.get("session") == session:
            if bad:
                return False, f"HOLDER_INELIGIBLE {unit}: you may no longer hold it ({why_bad}); release it", None
            cur["heartbeatUtc"], cur["expiresUtc"], cur["ttlMin"] = at, plus(at, ttl), int(ttl)
            save(cur, root)
            return True, f"RENEWED {unit} {worker} until {cur['expiresUtc']} token {cur['token']}", cur["token"]
        if not bad:
            return False, f"LEASE_HELD {unit} by {cur.get('worker')} session {cur.get('session')} until {cur.get('expiresUtc')}", None
        taken_inelig = why_bad  # LC-D74: the holder now holds incompatible roles in this batch; an eligible worker takes over
    if check_eligible:
        ok, why = _eligible(root, unit, worker, session, model)
        if not ok:
            return False, why, None
    hist = list((cur or {}).get("history") or [])
    if cur and cur.get("state") == "HELD":
        hist.append({"worker": cur.get("worker"), "session": cur.get("session"), "model": cur.get("model"), "role": cur.get("role"),
                     "token": cur.get("token"), "sinceUtc": cur.get("sinceUtc"), "endUtc": at,
                     "end": "INELIGIBLE_TAKEN_OVER" if taken_inelig else "EXPIRED_TAKEN_OVER",
                     **({"why": taken_inelig} if taken_inelig else {})})
    token = max(int((cur or {}).get("fencing") or 0), int((cur or {}).get("token") or 0)) + 1
    role = unit_role(unit)
    d = {"schema": SCHEMA, "unit": unit, "state": "HELD", "worker": worker, "session": session, "model": model, "role": role,
         "token": token, "fencing": token, "sinceUtc": at, "heartbeatUtc": at, "expiresUtc": plus(at, ttl), "ttlMin": int(ttl),
         "handoff": (cur or {}).get("handoff") or {"branchPaths": [], "driveFiles": [], "note": "", "atUtc": None},
         "history": hist, "rule": RULE}
    if isinstance((cur or {}).get("lastIssued"), dict):
        d["lastIssued"] = cur["lastIssued"]  # LC-D76: the numbers reserved through SEQ-* survive an old-style hold
    save(d, root)
    took = ((f" (took over a lease whose holder is no longer eligible under LC-D74: {taken_inelig})" if taken_inelig else
             " (took over an expired lease; resume from its handoff)") if cur and cur.get("state") == "HELD" else "")
    return True, f"CLAIMED {unit} {worker} until {d['expiresUtc']} token {token}{took}{repaired}", token


def unit_role(unit):
    """The role of a unit id: its LAST role token (IG001-INGEST-REVIEW-R1 is a REVIEW, IG001-INGEST an INGEST)."""
    m = re.findall(r"-(AUTHOR|ATTACK|REPAIR|REVIEW|DELTA|RECORD|INGEST|ALIAS)(?=-|$)", unit)
    if unit.startswith("SEQ-"):
        return "RECORD"
    return m[-1] if m else ("INGEST" if unit.startswith("INGEST") else "ADHOC")


def _held_by(unit, worker, token, root, at, allow_expired=False):
    cur = load(unit, root)
    if is_fence(cur):
        return None, (f"LEASE_NOT_HELD {unit}: its lease moved to refs/heads/{lease_ref()} (cutover fence in the old path; if you "
                      "see MIGRATED-TO-atlas-leases, pull to get the new tools)")
    if not cur or cur.get("state") != "HELD":
        return None, f"LEASE_NOT_HELD {unit}: {status(cur, at)}"
    if cur.get("worker") != worker:
        return None, f"LEASE_NOT_HELD {unit}: held by {cur.get('worker')}, not {worker}"
    if token is None or int(token) != cur.get("token"):
        return None, f"STALE_FENCING_TOKEN {unit}: you give {token}, the lease has {cur.get('token')} (re-acquired by someone)"
    if not allow_expired and not live(cur, at):
        return None, f"LEASE_EXPIRED {unit} at {cur.get('expiresUtc')}: claim it again (another worker may take it over)"
    return cur, ""


def heartbeat(unit, worker, token, ttl=DEFAULT_TTL, root=None, at=None):
    at = at or now()
    cur, why = _held_by(unit, worker, token, root, at)
    if not cur:
        return False, why
    if not 1 <= int(ttl) <= MAX_TTL:
        return False, f"BAD_TTL {ttl}"
    cur["heartbeatUtc"], cur["expiresUtc"], cur["ttlMin"] = at, plus(at, ttl), int(ttl)
    save(cur, root)
    return True, f"HEARTBEAT {unit} until {cur['expiresUtc']} token {cur['token']}"


def expand(root, paths):
    out = []
    for p in paths:
        p = p.rstrip("/")
        if not any((p + "/").startswith(r) for r in HANDOFF_ROOTS) or ".." in p.split("/"):
            raise ValueError(f"HANDOFF_PATH {p}: hand-off files live under {', '.join(HANDOFF_ROOTS)} on the branch")
        full = os.path.join(root, p)
        if os.path.isdir(full):
            for dp, _dn, fn in sorted(os.walk(full)):
                out += [os.path.relpath(os.path.join(dp, f), root) for f in sorted(fn)]
        elif os.path.isfile(full):
            out.append(p)
        else:
            raise ValueError(f"HANDOFF_PATH_MISSING {p}: write and commit the file first")
    return sorted(set(out))


def committed_unchanged(root, path):
    """True when path is tracked in git at HEAD and the working copy equals it (so it went through a normal push)."""
    r = subprocess.run(["git", "ls-files", "--error-unmatch", "--", path], cwd=root, capture_output=True, text=True)
    if r.returncode != 0:
        return False
    return subprocess.run(["git", "diff", "--quiet", "HEAD", "--", path], cwd=root, capture_output=True).returncode == 0


def handoff(unit, worker, token, paths=(), drive=(), note="", root=None, at=None):
    root, at = root or ROOT, at or now()
    cur, why = _held_by(unit, worker, token, root, at)
    if not cur:
        return False, why
    try:
        files = expand(root, paths)
    except ValueError as ex:
        return False, str(ex)
    unpushed = [f for f in files if f.startswith("reviews/") and not committed_unchanged(root, f)]
    if unpushed:
        return False, (f"HANDOFF_REVIEW_NOT_PUSHED {unpushed[:3]}: review files go through tools/sync_push.sh (prepush) first; "
                       f"handoff only commits wip/ files")
    dfs = []
    for x in drive:
        parts = x.split(":")
        if len(parts) != 3 or not re.fullmatch(r"[0-9a-f]{64}", parts[2]):
            return False, f"HANDOFF_DRIVE {x}: give NAME:DRIVEID:RECEIPTSHA256 (a Drive file in your own folder, with its receipt)"
        dfs.append({"name": parts[0], "driveId": parts[1], "receiptSha256": parts[2]})
    e = W.load_all(root).get(worker) or {}
    cur["handoff"] = {"branchPaths": [{"path": f, "sha256AtHandoff": sha_file(os.path.join(root, f))} for f in files],
                      "driveFiles": dfs, "driveFolder": e.get("driveFolder"), "note": note or "", "atUtc": at, "by": worker,
                      "token": cur["token"]}
    save(cur, root)
    return True, f"HANDOFF {unit}: {len(files)} branch file(s), {len(dfs)} Drive file(s)"


def release(unit, worker, token, done=False, note="", root=None, at=None):
    at = at or now()
    cur, why = _held_by(unit, worker, token, root, at, allow_expired=True)
    if not cur:
        return False, why
    ignored = ""
    if done and is_mutex(unit):
        done, ignored = False, " (--done ignored: SEQ-* is the ledger-number mutex and is never DONE)"
    cur["history"] = list(cur.get("history") or []) + [
        {"worker": worker, "session": cur.get("session"), "model": cur.get("model"), "role": cur.get("role"), "token": cur["token"],
         "sinceUtc": cur.get("sinceUtc"), "endUtc": at, "end": "DONE" if done else "RELEASED", "note": note or ""}]
    cur["state"] = "DONE" if done else "RELEASED"
    cur["releasedUtc"] = at
    save(cur, root)
    return True, f"{'DONE' if done else 'RELEASED'} {unit} token {cur['token']}{ignored}"


def verify(unit, worker, token, root=None, at=None):
    cur, why = _held_by(unit, worker, token, root, at or now())
    return (True, f"LEASE_OK {unit} {worker} token {token}") if cur else (False, why)


def check(root=None):
    """Structure only (no wall clock): CI-safe."""
    root = root or ROOT
    errs, workers = [], W.load_all(root)
    for p in sorted(glob.glob(os.path.join(ldir(root), "*.json"))):
        rel = os.path.relpath(p, root)
        try:
            d = _rj(p)
        except Exception as ex:  # noqa: BLE001
            errs.append(f"LEASE_INVALID {rel}: {ex}")
            continue
        errs += _check_one(rel, os.path.basename(p)[:-5], d, workers, root)
        if is_fence(d):
            errs += _check_fence(rel, os.path.basename(p)[:-5], d)
        elif fence_void(d):
            errs.append(f"LEASE_FENCE_VOID {rel}: an old lease tool wrote over this unit's cutover fence (holder {d.get('worker')}): "
                        f"it counts for nothing (the lease lives on refs/heads/{lease_ref()}); run python3 tools/lease.py migrate "
                        "to put the fence back (LC-D76a r3)")
    return errs + wip_errors(root)


def _check_fence(rel, u, d):
    """LC-D76a r2: a cutover fence is HELD by the fence holder's own session until FENCE_EXPIRES; prior is the old file
    it replaced (or null)."""
    errs = []
    if not fence_ok(d):
        errs.append(f"LEASE_FENCE {rel}: a cutover fence is HELD by {FENCE_SESSION} until {FENCE_EXPIRES} (an old tool changed it: "
                    "python3 tools/lease.py migrate puts it back)")
    pr = d.get("prior")
    if pr is not None and (not isinstance(pr, dict) or pr.get("unit") != u or is_fence(pr)):
        errs.append(f"LEASE_FENCE {rel}: prior is null or the old lease of {u} it replaced")
    vd = d.get("voided")
    if vd is not None and (not isinstance(vd, list) or not all(isinstance(x, dict) and fence_broken(x) for x in vd)):
        errs.append(f"LEASE_FENCE {rel}: voided lists only the broken fences / void files it replaced")
    return errs


def _check_one(rel, u, d, workers, root):
    errs = []
    if not isinstance(d, dict) or d.get("schema") != SCHEMA or d.get("unit") != u or not UNIT_RX.match(u):
        return [f"LEASE_INVALID {rel}: schema {SCHEMA} and unit equal to the file name"]
    if d.get("state") not in STATES:
        errs.append(f"LEASE_STATE {rel}: {d.get('state')}")
    if is_mutex(u) and d.get("state") == "DONE":
        errs.append(f"LEASE_MUTEX_DONE {rel}: SEQ-* is never DONE (claim it again to repair; release without --done)")
    if d.get("worker") not in workers:
        errs.append(f"LEASE_UNREGISTERED {rel}: holder {d.get('worker')} is not in config/workers/")
    elif (W.whois(d.get("session"), workers) or {}).get("name") != d.get("worker"):
        errs.append(f"LEASE_SESSION {rel}: session {d.get('session')} does not belong to {d.get('worker')}")
    if not isinstance(d.get("token"), int) or d.get("token") < 1 or d.get("fencing", 0) < d.get("token", 0):
        errs.append(f"LEASE_TOKEN {rel}: token >= 1 and fencing >= token")
    toks = [h.get("token") for h in d.get("history") or [] if isinstance(h.get("token"), int)]
    if toks != sorted(toks) or (toks and d.get("token", 0) < toks[-1]):
        errs.append(f"LEASE_TOKEN {rel}: fencing tokens must only grow")
    try:
        if not 1 <= int(d.get("ttlMin")) <= MAX_TTL or plus(d["sinceUtc"], 0) > d["expiresUtc"]:
            errs.append(f"LEASE_TTL {rel}")
    except Exception:  # noqa: BLE001
        errs.append(f"LEASE_TTL {rel}: sinceUtc/expiresUtc/ttlMin")
    for f in (d.get("handoff") or {}).get("branchPaths") or []:
        fp = os.path.join(root, f.get("path", ""))
        if d.get("state") != "DONE" and not os.path.isfile(fp):  # the next holder resumes from it
            errs.append(f"HANDOFF_MISSING {rel}: {f.get('path')} is not on the branch (a lease that is not DONE resumes from it)")
    return errs


def wip_errors(root=None):
    """A READY wip/<batch>/r<N>/HANDOFF.json is what reviewers and recorders take: every payload it declares with a
    branchPath must be on the branch with exactly the sha256 it declares (derived from the hand-off itself, not pinned)."""
    root, errs = root or ROOT, []
    for p in sorted(glob.glob(os.path.join(root, "wip", "*", "r*", "HANDOFF.json"))):
        rel = os.path.relpath(p, root)
        try:
            d = _rj(p)
        except Exception as ex:  # noqa: BLE001
            errs.append(f"WIP_HANDOFF_INVALID {rel}: {ex}")
            continue
        if not isinstance(d, dict) or d.get("status") != "READY":
            continue
        for x in d.get("payloads") or []:
            bp = (x or {}).get("branchPath") if isinstance(x, dict) else None
            if not bp:
                continue
            fp = os.path.join(root, bp)
            if ".." in str(bp).split("/") or not os.path.isfile(fp):
                errs.append(f"WIP_PAYLOAD_MISSING {rel}: {bp} is not on the branch")
            elif sha_file(fp) != x.get("sha256"):
                errs.append(f"WIP_PAYLOAD_HASH {rel}: {bp} differs from the sha256 the READY hand-off declares")
    return errs


def snapshot(root=None, as_of=None):
    """Deterministic lease figures for the counter and the engine: STALE is judged at as_of (a branch time), never the
    wall clock."""
    out = {"open": [], "stale": [], "released": 0, "done": 0, "takeovers": 0}
    for u, d in sorted(load_all(root).items()):
        st = status(d, as_of) if as_of else d.get("state")
        out["takeovers"] += sum(1 for h in d.get("history") or [] if h.get("end") == "EXPIRED_TAKEN_OVER")
        row = {"unit": u, "worker": d.get("worker"), "role": d.get("role"), "token": d.get("token"), "expiresUtc": d.get("expiresUtc")}
        if st == "HELD":
            out["open"].append(row)
        elif st == "STALE":
            out["stale"].append(row)
        elif st == "DONE":
            out["done"] += 1
        else:
            out["released"] += 1
    return out


def latest_event(root=None):
    t = ""
    for d in load_all(root).values():
        for k in ("sinceUtc", "heartbeatUtc", "releasedUtc"):
            t = max(t, str(d.get(k) or ""))
        for h in d.get("history") or []:
            t = max(t, str(h.get("endUtc") or ""))
    return t or None


# --------------------------------------------------------------------------------------------- git compare-and-swap

def git(root, *args, check=True):
    return subprocess.run(["git", *args], cwd=root, capture_output=True, text=True, check=check)


def regen(root):
    if os.environ.get("KF_REGEN") == "0":
        return
    for cmd in REGEN:
        if os.path.exists(os.path.join(root, cmd[0])):
            subprocess.run([sys.executable, *cmd], cwd=root, capture_output=True, text=True)


def _head_blob(root, rel, ref="HEAD"):
    r = subprocess.run(["git", "show", f"{ref}:{rel}"], cwd=root, capture_output=True)
    return r.stdout if r.returncode == 0 else None


def _snapshot_keep(root, keep):
    """The hand-off files that differ from HEAD (new or changed). Files equal to HEAD are not snapshotted, so a
    fast-forward updates them instead of a stale copy being written back over newer upstream content (LC-D72 r3)."""
    snap = {}
    for k in keep:
        full = os.path.join(root, k)
        files = [os.path.join(dp, f) for dp, _d, fn in os.walk(full) for f in fn] if os.path.isdir(full) else ([full] if os.path.isfile(full) else [])
        for f in files:
            rel = os.path.relpath(f, root).replace(os.sep, "/")
            body = _rb(f)
            if _head_blob(root, rel) != body:
                snap[rel] = body
    return snap


def _backup_keep(root, snap):
    """Copy the hand-off files under .git/ before anything touches them, so even a crash cannot lose them."""
    if not snap:
        return None
    gd = git(root, "rev-parse", "--git-dir", check=False).stdout.strip()
    if not gd:
        return None
    base = os.path.join(root, gd, "lc-d72-handoff-backup", f"{now().replace(':', '')}-{os.getpid()}")
    for f, body in snap.items():
        os.makedirs(os.path.dirname(os.path.join(base, f)), exist_ok=True)
        with open(os.path.join(base, f), "wb") as fh:
            fh.write(body)
    return base


def _restore_keep(root, snap):
    """Write every hand-off file back exactly as it was (a no-op after a successful commit of the same bytes)."""
    for f, body in snap.items():
        full = os.path.join(root, f)
        if not os.path.isfile(full) or _rb(full) != body:
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "wb") as fh:
                fh.write(body)
    return all(os.path.isfile(os.path.join(root, f)) and _rb(os.path.join(root, f)) == b for f, b in snap.items())


def gate(root):
    """The checks every lease/registry push must pass before it leaves (prepush runs them too)."""
    return check(root) + W.check(root)


def cas_commit(root, apply_fn, msg, paths=(), tries=5, hook=None, keep=(), worker=None, owner_decision=None):
    """Fetch, fast-forward, apply_fn() (re-evaluated on every try), commit the paths plus derived state, gate, push.

    Requires a clean tracked tree (apart from the hand-off files in keep) and no unpushed commits of your own (push your
    work first with tools/sync_push.sh), so undoing a lost race only ever drops the one commit made here. The keep files
    (uncommitted hand-off files) are backed up under .git/ first and written back on EVERY exit - success, refusal,
    FETCH_FAILED, UNPUSHED_LOCAL_COMMITS, GATE_FAILED, PUSH_GAVE_UP or an exception - so a failed hand-off never loses
    them. The commit carries the trailer "Atlas-Worker: <worker>" (tools/worker.py --check-diff attributes registry
    edits by it). Returns (ok, msg)."""
    branch = os.environ.get("KF_BRANCH", "atlas-coordination")
    keep = [k.rstrip("/") for k in keep]
    dirty = [ln[3:] for ln in git(root, "status", "--porcelain", "--untracked-files=no").stdout.splitlines() if ln.strip()]
    dirty = [p for p in dirty if not any(p == k or p.startswith(k + "/") for k in keep)]
    if dirty:
        return False, f"DIRTY_TREE {dirty[:3]}: commit and push your other changes with tools/sync_push.sh, then retry"
    snap = _snapshot_keep(root, keep)
    backup = _backup_keep(root, snap)
    trailer = f"\n\nAtlas-Worker: {worker or os.environ.get('KF_WORKER') or 'unknown'}" + (f"\nOwner-Decision: {owner_decision}" if owner_decision else "")
    ok, out = False, ""
    try:
        ok, out = _cas_loop(root, apply_fn, msg + "\n\nLC-D72 lease/registry change (tools/lease.py cas_commit: git push = compare-and-swap)" + trailer,
                            paths, tries, hook, snap, branch)
    finally:
        intact = _restore_keep(root, snap)
        if snap and intact and backup:
            shutil.rmtree(backup, ignore_errors=True)
        if snap and not ok:
            out += (f" (hand-off files left intact in your working tree: {sorted(snap)[:5]}{' ...' if len(snap) > 5 else ''})" if intact
                    else f" (HANDOFF_RESTORE_FAILED: copies are in {backup})")
    return ok, out


def _cas_loop(root, apply_fn, msg, paths, tries, hook, snap, branch, detached=False):
    last = ""
    for n in range(1, tries + 1):
        if git(root, "fetch", "-q", "origin", branch, check=False).returncode != 0:
            return False, f"FETCH_FAILED origin {branch}"
        if detached:  # a private worktree (cas_commit_isolated): always start from the newest origin
            git(root, "reset", "-q", "--hard", f"origin/{branch}")
        head, up = git(root, "rev-parse", "HEAD").stdout.strip(), git(root, "rev-parse", f"origin/{branch}").stdout.strip()
        if head != up and git(root, "merge-base", "--is-ancestor", "HEAD", f"origin/{branch}", check=False).returncode != 0:
            return False, "UNPUSHED_LOCAL_COMMITS: push your own commits first (tools/sync_push.sh), then retry"
        stale = [f for f in snap if head != up and _head_blob(root, f, head) != _head_blob(root, f, f"origin/{branch}")]
        if stale:  # upstream changed a file you also changed (e.g. from another clone): never write the older copy over it
            return False, (f"HANDOFF_STALE_CONFLICT {stale[:3]}: upstream changed these since your checkout; merge them by hand "
                           "(git fetch; git diff HEAD origin/" + branch + " -- <file>), then hand off again")
        for f in snap:  # out of the way of the fast-forward (backed up and always written back by cas_commit)
            if git(root, "cat-file", "-e", f"HEAD:{f}", check=False).returncode == 0:
                git(root, "checkout", "-q", "HEAD", "--", f)
            elif os.path.exists(os.path.join(root, f)):
                os.remove(os.path.join(root, f))
        if head != up:
            git(root, "merge", "-q", "--ff-only", f"origin/{branch}")
        _restore_keep(root, snap)
        ok, last = apply_fn()
        if not ok:
            for p in ["leases", "config"]:
                git(root, "checkout", "-q", "HEAD", "--", p, check=False)
            return False, last
        regen(root)
        git(root, "add", "-A", "--", *[p for p in list(paths) + ["state", "config/WORKERS.json"] if os.path.exists(os.path.join(root, p))])
        if git(root, "diff", "--cached", "--quiet", check=False).returncode == 0:
            return True, last + " (no change to push)"
        git(root, "commit", "-q", "-m", msg)
        errs = gate(root)
        if errs:
            git(root, "reset", "-q", "--hard", "HEAD~1")  # our own unpushed commit only
            return False, "GATE_FAILED (nothing pushed): " + "; ".join(errs[:5])
        if hook:
            hook(n)
        if git(root, "push", "-q", "origin", f"HEAD:{branch}", check=False).returncode == 0:
            return True, last + f" (pushed {git(root, 'rev-parse', '--short', 'HEAD').stdout.strip()})"
        git(root, "reset", "-q", "--hard", "HEAD~1")  # our own unpushed commit only; then re-read upstream and retry
    return False, f"PUSH_GAVE_UP after {tries} tries: {last}"


def _branch():
    return os.environ.get("KF_BRANCH", "atlas-coordination")


def _local_work_waiting(root):
    """True when the checkout has commits not on origin or tracked changes (a review waiting for its push)."""
    b = _branch()
    git(root, "fetch", "-q", "origin", b, check=False)
    ahead = git(root, "rev-list", "--count", f"origin/{b}..HEAD", check=False).stdout.strip()
    dirty = git(root, "status", "--porcelain", "--untracked-files=no", check=False).stdout.strip()
    return (ahead not in ("", "0")) or bool(dirty)


def cas_commit_isolated(root, make_apply, msg, paths=(), worker=None, tries=5):
    """cas_commit in a temporary detached worktree of origin/<branch> (LC-D74): the caller's checkout, its unpushed
    commits and its working tree are never touched. make_apply(worktree_root) returns the apply function."""
    b = _branch()
    if git(root, "fetch", "-q", "origin", b, check=False).returncode != 0:
        return False, f"FETCH_FAILED origin {b}"
    gd = git(root, "rev-parse", "--absolute-git-dir", check=False).stdout.strip()
    wt = os.path.join(gd, f"kf-lease-wt-{os.getpid()}")
    shutil.rmtree(wt, ignore_errors=True)
    git(root, "worktree", "prune", check=False)
    r = git(root, "worktree", "add", "-q", "--detach", wt, f"origin/{b}", check=False)
    if r.returncode != 0:
        return False, f"WORKTREE_FAILED: {r.stderr.strip()[:200]}"
    try:
        trailer = f"\n\nAtlas-Worker: {worker or os.environ.get('KF_WORKER') or 'unknown'}"
        ok, out = _cas_loop(wt, make_apply(wt), msg + "\n\nLC-D72 lease change from a temporary worktree (LC-D74: your "
                            "unpushed commits stay as they are)" + trailer, paths, tries, None, {}, b, detached=True)
    finally:
        git(root, "worktree", "remove", "--force", wt, check=False)
        shutil.rmtree(wt, ignore_errors=True)
        git(root, "worktree", "prune", check=False)
    return ok, out + (" (from a temporary worktree; your checkout and unpushed commits are untouched)" if ok else "")


def _held_by_view(unit, worker, token):
    with lease_dir(live_view(ROOT)):
        return _held_by(unit, worker, token, ROOT, now())[1]


def absorb_wip_commits(root, wip):
    """The unit brief used to say 'commit wip/, then lease.py handoff', but cas_commit refuses unpushed commits
    (UNPUSHED_LOCAL_COMMITS). LC-D74: when every unpushed commit touches only the hand-off paths, they are undone with
    git reset --soft (the files stay, staged, in the working tree) and handoff commits them itself. Returns a note."""
    b = _branch()
    if git(root, "fetch", "-q", "origin", b, check=False).returncode != 0:
        return ""
    base = git(root, "merge-base", "HEAD", f"origin/{b}", check=False).stdout.strip()
    head = git(root, "rev-parse", "HEAD").stdout.strip()
    if not base or base == head:
        return ""
    files = [f for f in git(root, "diff", "--name-only", base, "HEAD").stdout.split() if f]
    if not files or not all(any(f == w or f.startswith(w + "/") for w in wip) for f in files):
        return ""
    n = git(root, "rev-list", "--count", f"{base}..HEAD").stdout.strip()
    git(root, "reset", "-q", "--soft", base)
    return f" (absorbed {n} unpushed commit(s) of your hand-off files: handoff commits wip/ itself)"


def main(argv):
    def opt(k, many=False, default=None):
        vals = [argv[i + 1] for i, a in enumerate(argv[:-1]) if a == k]
        return vals if many else (vals[-1] if vals else default)
    if "--help" in argv or "-h" in argv:
        print(__doc__)
        return 0
    if "--check-diff" in argv:  # LC-D76a (prepush): unpushed commits never add or change leases/ on the branch
        errs = check_diff(opt("--check-diff"))
        print("LEASES_PROBLEMS\n" + "\n".join(errs) if errs else "LEASE_DIFF_OK")
        return 1 if errs else 0
    if "--check" in argv:
        errs = check()
        print("LEASES_PROBLEMS\n" + "\n".join(errs) if errs else f"LEASES_OK {len(load_all())} lease file(s)")
        return 1 if errs else 0
    if not argv:
        print(__doc__)
        return 2
    cmd, unit = argv[0], (argv[1] if len(argv) > 1 and not argv[1].startswith("--") else None)
    wk, tok, ttl = opt("--worker"), opt("--token"), int(opt("--ttl-min", default=DEFAULT_TTL))
    tok = int(tok) if tok and tok.lstrip("-").isdigit() else None
    if cmd in ("list", "show", "verify") and "--fetch" in argv:
        _g(ROOT, "fetch", "-q", "origin", _branch())  # the old path (fences, old tools' leases) and the lease ref
        fetch_leases(ROOT)
    view = live_view(ROOT)  # LC-D76a r2: resolve(the old path leases/ of origin/<branch>, the lease ref), as last fetched
    if cmd in ("list", "show"):
        at = now()
        rows = view if cmd == "list" else ({unit: view[unit]} if unit and view.get(unit) else {})
        for u, d in sorted(rows.items()):
            st = status(d, at)
            if cmd == "list" and "--all" not in argv and st in ("DONE", "RELEASED"):
                continue
            print(f"{u:<34} {st:<8} {d.get('worker') or '-':<22} {d.get('role') or '-':<7} token {d.get('token')} until {d.get('expiresUtc')}"
                  + (f"  handoff {len((d.get('handoff') or {}).get('branchPaths') or [])} branch / {len((d.get('handoff') or {}).get('driveFiles') or [])} drive" if d.get("handoff") else ""))
            if cmd == "show":
                print(json.dumps(d, indent=1))
        if not rows:
            print("no leases" if cmd == "list" else f"FREE {unit}")
        return 0
    if cmd == "verify":
        with lease_dir(view):
            ok, msg = verify(unit, wk, tok)
        print(msg)
        return 0 if ok else 1
    # r: the root to act on - None inside a lease push (the leases in force), a temporary worktree of the branch for a
    # lease that lives in the old path (LC-D76a r2 cutover: honoured there)
    actions = {
        "claim": lambda r=None: claim(unit, wk, opt("--session"), opt("--model"), ttl, root=r)[:2],
        "heartbeat": lambda r=None: heartbeat(unit, wk, tok, ttl, root=r),
        "handoff": lambda r=None: handoff(unit, wk, tok, opt("--path", True), opt("--drive", True), opt("--note") or "", root=r or ROOT),
        "release": lambda r=None: release(unit, wk, tok, "--done" in argv, opt("--note") or "", root=r),
    }
    if cmd == "migrate":
        ok, msg = migrate(ROOT, worker=wk)
        print(msg)
        return 0 if ok else 1
    if cmd not in actions or not unit:
        print(__doc__)
        return 2
    me = os.environ.get("KF_WORKER")
    if me and wk and me != wk:
        print(f"WORKER_MISMATCH: KF_WORKER is {me} but --worker is {wk}; a worker acts only for itself")
        return 1
    if "--no-push" in argv:
        ok, msg = actions[cmd]()
        msg += " (LOCAL ONLY: not in force until pushed)"
    elif cmd == "handoff":
        # LC-D76a: the hand-off files are branch content (wip/ on atlas-coordination, pushed as before); the lease itself
        # (its handoff block) goes to the lease ref only after they are pushed
        wip = [p.rstrip("/") for p in opt("--path", True) if p.startswith("wip/")]
        absorbed, ok, msg = (absorb_wip_commits(ROOT, wip) if wip else ""), True, ""
        cur = live_view(ROOT).get(unit)
        held = bool(cur) and cur.get("state") == "HELD" and cur.get("worker") == wk and cur.get("token") == tok
        if wip and not held:
            ok, msg = False, (_held_by_view(unit, wk, tok) or f"LEASE_NOT_HELD {unit}")
        elif wip:
            ok, msg = cas_commit(ROOT, lambda: (True, f"WIP {unit}"), f"LC-D72c hand-off files of {unit} by {wk}", paths=wip,
                                 keep=wip, worker=wk)
        if ok:
            ok, msg2 = cas_lease(ROOT, actions[cmd], f"LC-D72c lease {cmd} {unit} by {wk}", worker=wk)
            msg = msg2 + (f" [wip: {msg}]" if msg else "")
        msg += absorbed
    else:
        # LC-D76a: claim, heartbeat and release push to the lease ref only; atlas-coordination never moves, so they never
        # race tools/sync_push.py and work while your own commits wait for their push
        ok, msg = cas_lease(ROOT, actions[cmd], f"LC-D72c lease {cmd} {unit} by {wk}", worker=wk)
    print(msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
