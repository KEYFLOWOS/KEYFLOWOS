#!/usr/bin/env python3
"""lease.py - LC-D72c: leases on units of dossier work, for any number of independent Claude workers.

A lease says "worker W (session S, model M) is doing unit U until T, fencing token N". It lives in its own file
leases/<UNIT>.json on the branch, so two workers never edit the same file unless they race for the same unit, and the
git push is the compare-and-swap: tools/lease.py fetches, re-reads the lease, writes it, commits only that file (plus the
derived state it feeds) and pushes; a push that loses the race is undone (only that one unpushed commit) and the claim
is re-evaluated against the new upstream, so it either succeeds on a still-free unit or fails cleanly with LEASE_HELD.
Nothing is ever force-pushed and pushed history is never rewritten.

usage
  lease.py claim UNIT --worker W --session S [--model M] [--ttl-min 120] [--no-push]   prints "... token N"
  lease.py heartbeat UNIT --worker W --token N [--ttl-min 120] [--no-push]             extend a live lease
  lease.py handoff UNIT --worker W --token N [--path wip/...]... [--drive NAME:DRIVEID:RECEIPTSHA256]... [--note TEXT]
  lease.py release UNIT --worker W --token N [--done] [--note TEXT] [--no-push]   (--done is ignored for SEQ-*)
  lease.py verify UNIT --worker W --token N            exit 1 unless W holds a live lease with exactly token N
  lease.py show UNIT | list [--all]                     wall-clock view (HELD / STALE / RELEASED / DONE)
  lease.py --check                                      LEASES_OK or the problems (CI; no wall clock)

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
import datetime, glob, hashlib, json, os, re, shutil, subprocess, sys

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


def ldir(root=None):
    return os.path.join(root or ROOT, "leases")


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
        u = os.path.basename(p)[:-5]
        if d.get("schema") != SCHEMA or d.get("unit") != u or not UNIT_RX.match(u):
            errs.append(f"LEASE_INVALID {rel}: schema {SCHEMA} and unit equal to the file name")
            continue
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
    return errs + wip_errors(root)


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
    if cmd in ("list", "show"):
        at = now()
        rows = load_all() if cmd == "list" else ({unit: load(unit)} if unit and load(unit) else {})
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
        ok, msg = verify(unit, wk, tok)
        print(msg)
        return 0 if ok else 1
    actions = {
        "claim": lambda: claim(unit, wk, opt("--session"), opt("--model"), ttl)[:2],
        "heartbeat": lambda: heartbeat(unit, wk, tok, ttl),
        "handoff": lambda: handoff(unit, wk, tok, opt("--path", True), opt("--drive", True), opt("--note") or "", root=ROOT),
        "release": lambda: release(unit, wk, tok, "--done" in argv, opt("--note") or ""),
    }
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
    elif cmd == "heartbeat" and _local_work_waiting(ROOT):
        # LC-D74: a reviewer whose review commit is still waiting to win a push race keeps its lease alive: the heartbeat
        # is committed and pushed from a temporary worktree on origin, leaving the checkout and its commits untouched
        ok, msg = cas_commit_isolated(ROOT, lambda r: (lambda: heartbeat(unit, wk, tok, ttl, root=r)),
                                      f"LC-D72c lease {cmd} {unit} by {wk}", paths=[f"leases/{unit}.json"], worker=wk)
    else:
        wip = [p.rstrip("/") for p in (opt("--path", True) if cmd == "handoff" else []) if p.startswith("wip/")]
        absorbed = absorb_wip_commits(ROOT, wip) if wip else ""
        ok, msg = cas_commit(ROOT, actions[cmd], f"LC-D72c lease {cmd} {unit} by {wk}", paths=[f"leases/{unit}.json"] + wip,
                             keep=wip, worker=wk)
        msg += absorbed
    print(msg)
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
