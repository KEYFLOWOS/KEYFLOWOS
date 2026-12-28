#!/usr/bin/env python3
"""sync_push.py - LC-D74: pull, regenerate, check and push your commits while many workers push leases every few minutes.

tools/sync_push.sh runs this. Why (workers/SYSTEM_ISSUES, 2026-12-27/28): a full tools/prepush.sh takes 7-30 minutes
while peers push lease and hand-off commits every few minutes, so the old loop (pull --rebase, full prepush, commit the
regenerated files, push) almost never won the race; from round 2 its own "Regenerate derived constitution files" commit
conflicted on derived files and it stopped (SYNC_PUSH_REBASE_STUCK), and prepush left derived files dirty so the next
pull refused. Each round now:

  1. Derived files are never merged and never left dirty: restored to HEAD before anything else.
  2. Your unpushed commits are normalised on their own base: every regenerate-only commit is dropped, and derived
     changes are taken out of your other commits (a commit left empty is dropped) - instead of rebasing them, which is
     what conflicted. Derived = the files prepush's regenerate loop writes: state/*, config/WORKERS.json and
     constitution/{INGESTION-STATE,POLICY-PACK,ONTOLOGY,MECHANISM-MAP}.json, RULES-LEDGER.jsonl in full; the LC-LIVE
     blocks of constitution/chapters/*.md and the latestMeasured block of config/DOSSIER-BOTTLENECK-LEDGER.json in part
     (a hand edit outside those blocks is a real change and is kept).
  3. Rebase onto origin. A ledger conflict is a lost recording race (tools/ledger_seq.py resolve-rebase renumbers your
     unpushed ledger); a lease conflict or any other real conflict aborts the rebase (nothing is left unmerged) and stops.
  4. tools/prepush.sh with KF_PREPUSH_CACHE=1: it always regenerates; it runs the FULL check list unless a full run
     already passed on exactly the same tree of non-fast files (cache in .git/, see cache_key), in which case it runs
     the fast checks only (every tools/ check, which replays every ledger and record, plus the tests that read live
     branch state). Fast files = derived files, leases/, wip/ and OTHER workers' config/workers/<name>.json. So after a
     lost race whose incoming commits touch only those, the next round takes seconds; any change to tools/, tests/,
     ledgers/, scope/, decisions/, reviews/, research/, runbooks/, your own registry entry or any other file forces a
     full prepush.
  5. Commit the regenerated files (one "Regenerate derived constitution files" commit at the tip) and push. A lost push
     sleeps a jittered exponential backoff and starts the next round (which drops that commit again).
Never force-pushes, never rewrites pushed history, never creates or pushes a merge commit (unpushed merges stop it:
SYNC_PUSH_MERGE_COMMIT; linearise them first), and never destroys an uncommitted edit: every round (and again after
prepush) it stops with SYNC_PUSH_DIRTY if a tracked file other than a derived one has uncommitted changes, and it
moves HEAD with git reset --keep, which refuses rather than overwrite (LC-D74 r2); a commit made while prepush ran
stops it too (SYNC_PUSH_HEAD_MOVED, LC-D74 r3: never pushed unchecked). Lease heartbeats work while your commit waits (tools/lease.py
heartbeat commits from a temporary worktree).

usage
  tools/sync_push.sh                         (KF_WORKER=<your worker name>)
  python3 tools/sync_push.py cache-key       the prepush cache key of the working tree
  python3 tools/sync_push.py cache-match     exit 0 when a full prepush already passed on this key
  python3 tools/sync_push.py cache-save KEY  record a passing full prepush (tools/prepush.sh does this)
  python3 tools/sync_push.py run-parallel [-j N] -- FILE...   run python files in parallel (prepush's test files)
Env: KF_BRANCH (atlas-coordination), KF_SYNC_ROUNDS (12), KF_SYNC_BACKOFF (base seconds, 3), KF_SYNC_BACKOFF_MAX (60),
KF_PREPUSH (prepush command, tests), KF_WORKER."""
import concurrent.futures, hashlib, json, os, random, re, subprocess, sys, time

ROOT = os.environ.get("KF_ROOT") or os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PURE_DERIVED = ("state", "config/WORKERS.json", "constitution/INGESTION-STATE.json", "constitution/RULES-LEDGER.jsonl",
                "constitution/POLICY-PACK.json", "constitution/ONTOLOGY.json", "constitution/MECHANISM-MAP.json")
LEDGER = "config/DOSSIER-BOTTLENECK-LEDGER.json"
CHAPTERS = "constitution/chapters/"
FAST_ROOTS = ("leases/", "wip/")
CACHE = "kf-prepush-cache.json"
CACHE_KEEP = 32
REGEN_MSG = "Regenerate derived constitution files"
LIVE_RX = re.compile(r"<!-- LC-LIVE:BEGIN:([A-Z0-9-]+) -->.*?<!-- LC-LIVE:END:\1 -->", re.S)


def git(*a, check=True, root=None, env=None, inp=None):
    r = subprocess.run(["git", *a], cwd=root or ROOT, capture_output=True, text=True, env=env, input=inp)
    if check and r.returncode != 0:
        raise RuntimeError(f"git {' '.join(a)}: {r.stderr.strip()[:400]}")
    return r


def is_pure(p):
    return any(p == d or p.startswith(d + "/") for d in PURE_DERIVED)


def is_partial(p):
    return p == LEDGER or (p.startswith(CHAPTERS) and p.endswith(".md"))


def is_derived_path(p):
    return is_pure(p) or is_partial(p)


def normalized(p, body):
    """The non-derived part of a partially derived file (None for a missing file)."""
    if body is None:
        return None
    if p == LEDGER:
        try:
            d = json.loads(body)
            if isinstance(d, dict):
                d.pop("latestMeasured", None)
            return json.dumps(d, sort_keys=True)
        except ValueError:
            return body
    if p.startswith(CHAPTERS):
        return LIVE_RX.sub(lambda m: f"<LC-LIVE {m.group(1)}>", body)
    return body


def show(ref, p, root=None):
    r = subprocess.run(["git", "show", f"{ref}:{p}"], cwd=root or ROOT, capture_output=True)
    return r.stdout.decode("utf-8", "replace") if r.returncode == 0 else None


def is_fast_path(p, me):
    """A path whose change alone never needs the full prepush (see the module doc, step 4)."""
    if is_pure(p) or p.startswith(FAST_ROOTS):
        return True
    m = re.fullmatch(r"config/workers/([^/]+)\.json", p)
    return bool(m and me and m.group(1) != me)


# --------------------------------------------------------------------------------------------- prepush cache

def cache_key(root=None, me=None):
    """sha256 over (path, content id) of every file in the working tree (tracked and untracked, .gitignore honoured)
    except the fast paths; the partially derived files enter by their non-derived part only."""
    root = root or ROOT
    me = os.environ.get("KF_WORKER") if me is None else me
    gd = git("rev-parse", "--absolute-git-dir", root=root).stdout.strip()
    tmp = os.path.join(gd, f"kf-key-index-{os.getpid()}")
    try:
        if os.path.exists(os.path.join(gd, "index")):
            with open(os.path.join(gd, "index"), "rb") as s, open(tmp, "wb") as d:
                d.write(s.read())
        env = dict(os.environ, GIT_INDEX_FILE=tmp)
        git("add", "-A", "--", ".", root=root, env=env)
        rows = git("ls-files", "-s", root=root, env=env).stdout.splitlines()
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    h = hashlib.sha256()
    for meta, p in sorted((ln.split("\t", 1) for ln in rows), key=lambda r: r[1]):
        if is_fast_path(p, me):
            continue
        if is_partial(p):
            with open(os.path.join(root, p), encoding="utf-8", errors="replace") as f:
                cid = hashlib.sha256(normalized(p, f.read()).encode()).hexdigest()
        else:
            cid = meta.split()[1]
        h.update(f"{p}\t{cid}\n".encode())
    h.update(f"python {sys.version_info[:2]}\n".encode())
    return h.hexdigest()


def _cache_path(root=None):
    return os.path.join(git("rev-parse", "--absolute-git-dir", root=root).stdout.strip(), CACHE)


def cache_load(root=None):
    try:
        with open(_cache_path(root), encoding="utf-8") as f:
            d = json.load(f)
        return d if isinstance(d, dict) and isinstance(d.get("keys"), list) else {"keys": []}
    except (OSError, ValueError):
        return {"keys": []}


def cache_save(key, root=None):
    d = cache_load(root)
    d["keys"] = ([k for k in d["keys"] if k != key] + [key])[-CACHE_KEEP:]
    d["rule"] = ("keys of trees on which a FULL tools/prepush.sh passed (tools/sync_push.py cache_key); a match lets "
                 "prepush run only its fast checks. Local to this clone, never committed.")
    with open(_cache_path(root), "w", encoding="utf-8") as f:
        json.dump(d, f, indent=1)


def cache_match(key, root=None):
    return key in cache_load(root)["keys"]


def run_parallel(files, jobs):
    """Run python files (prepush's test files) with at most jobs at once, slowest-known first; on the first failure the
    files not started yet are skipped. Prints PREPUSH_FAIL <file> and the tail of its output, like prepush."""
    jobs = max(1, min(jobs, os.cpu_count() or 1))
    env = dict(os.environ, PYTHONPATH=".")
    failed = []

    def one(f):
        if failed:
            return f, None, ""
        r = subprocess.run([sys.executable, *f.split()], cwd=ROOT, capture_output=True, text=True, env=env)
        if r.returncode != 0:
            failed.append(f)
        return f, r.returncode, r.stdout + r.stderr
    with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as ex:
        results = list(ex.map(one, files))
    for f, rc, out in results:
        if rc not in (0, None):
            print(f"PREPUSH_FAIL {f}")
            print("\n".join(out.rstrip().splitlines()[-5:]))
            return 1
    return 0


# --------------------------------------------------------------------------------------------- the loop

def log(msg):
    print(msg, flush=True)


GATED_UNTRACKED = ("ledgers/", "scope/", "reviews/", "decisions/", "tools/", "tests/", "config/")


def dirty_split(root=None):
    """(derived, real) paths that differ from HEAD (index or working tree). A partially derived file is real when its
    non-derived part differs (a hand edit). An untracked file under a gated directory (GATED_UNTRACKED) is real too:
    prepush would check it, but the push would not carry it. Reads only; changes nothing."""
    st = git("status", "--porcelain", "--untracked-files=all", root=root).stdout.splitlines()
    rows = [(ln[:2], ln[3:].split(" -> ")[-1]) for ln in st if ln.strip()]
    paths = [p for x, p in rows if x != "??"]
    untracked = [p for x, p in rows if x == "??" and p.startswith(GATED_UNTRACKED) and not is_derived_path(p)]
    der = [p for p in paths if is_pure(p) or (is_partial(p) and normalized(p, show("HEAD", p, root)) == normalized(p, _read(root, p)))]
    return der, [p for p in paths if p not in der] + untracked


def restore_derived(root=None):
    """Put every derived file back to HEAD (dirty regenerations are never carried into a pull or left behind). Returns
    the real (non-derived) dirty paths, which are never touched."""
    der, real = dirty_split(root)
    if der:
        git("checkout", "-q", "HEAD", "--", *der, root=root)
    return real


DIRTY_MSG = ("SYNC_PUSH_DIRTY {paths}: you have uncommitted changes that are not derived files. Nothing was pushed and "
             "your edits are untouched (sync_push never resets them). Commit them (git add + git commit) or stash them "
             "(git stash; then git stash pop after the push), and run tools/sync_push.sh again.")


def merges_in(rng, root=None):
    """Merge commits in a revision range (sync_push pushes linear history only)."""
    return git("rev-list", "--merges", rng, root=root).stdout.split()


MERGE_MSG = ("SYNC_PUSH_MERGE_COMMIT {shas}: your unpushed commits include a merge commit. sync_push pushes linear history "
             "only (it never creates or pushes a merge). Nothing was pushed. Linearise your commits first, e.g. "
             "git rebase origin/{branch} (or git reset --soft origin/{branch} and commit again), then run tools/sync_push.sh again.")


def _read(root, p):
    try:
        with open(os.path.join(root or ROOT, p), encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return None


def normalize_stack(base, root=None):
    """Rebuild base..HEAD with derived changes taken out of every commit; commits left empty (regenerate-only) are
    dropped. Returns (kept, dropped). The working tree's tracked files end at the new HEAD."""
    commits = git("rev-list", "--reverse", f"{base}..HEAD", root=root).stdout.split()
    if not commits:
        return 0, 0
    touched = set()
    for c in commits:
        touched |= set(git("diff-tree", "--no-commit-id", "--name-only", "-r", c, root=root).stdout.split())
    if not any(is_derived_path(p) for p in touched):
        return len(commits), 0
    gd = git("rev-parse", "--absolute-git-dir", root=root).stdout.strip()
    git("update-ref", "refs/kf/sync-backup", "HEAD", root=root)  # undo with: git reset --hard refs/kf/sync-backup
    tmp = os.path.join(gd, f"kf-norm-index-{os.getpid()}")
    env = dict(os.environ, GIT_INDEX_FILE=tmp)
    parent, kept, dropped = base, 0, 0
    try:
        for c in commits:
            git("read-tree", c, root=root, env=env)
            git("rm", "-r", "-q", "-f", "--cached", "--ignore-unmatch", "--", *PURE_DERIVED, root=root, env=env)
            ents = git("ls-tree", "-r", parent, "--", *PURE_DERIVED, root=root).stdout
            if ents.strip():
                git("update-index", "--index-info", root=root, env=env, inp=ents)
            for p in sorted(x for x in set(git("diff-tree", "--no-commit-id", "--name-only", "-r", c, root=root).stdout.split()) | set(
                    git("diff", "--name-only", parent, c, root=root).stdout.split()) if is_partial(x)):
                mine, theirs = show(c, p, root), show(parent, p, root)
                if mine != theirs and normalized(p, mine) == normalized(p, theirs):
                    git("rm", "-q", "-f", "--cached", "--ignore-unmatch", "--", p, root=root, env=env)
                    e = git("ls-tree", parent, "--", p, root=root).stdout
                    if e.strip():
                        git("update-index", "--index-info", root=root, env=env, inp=e)
            tree = git("write-tree", root=root, env=env).stdout.strip()
            if tree == git("rev-parse", f"{parent}^{{tree}}", root=root).stdout.strip():
                dropped += 1
                continue
            fmt = git("log", "-1", "--format=%an%x00%ae%x00%ad%x00%B", "--date=raw", c, root=root).stdout
            an, ae, ad, body = fmt.split("\x00", 3)
            cenv = dict(os.environ, GIT_AUTHOR_NAME=an, GIT_AUTHOR_EMAIL=ae, GIT_AUTHOR_DATE=ad)
            parent = git("commit-tree", tree, "-p", parent, "-F", "-", root=root, env=cenv, inp=body).stdout.strip()
            kept += 1
    finally:
        if os.path.exists(tmp):
            os.remove(tmp)
    # --keep, never --hard: it moves HEAD and the files that differ between the two commits only, and refuses (changing
    # nothing) if one of them has an uncommitted change or an untracked file in the way (LC-D74 r2: never destroy edits)
    r = git("reset", "-q", "--keep", parent, check=False, root=root)
    if r.returncode != 0:
        raise DirtyTree(f"git reset --keep refused: {(r.stderr or r.stdout).strip()[:300]}")
    return kept, dropped


class DirtyTree(Exception):
    pass


def resolve_rebase_conflicts(root=None):
    """Inside a stopped rebase: derived files take upstream (they are regenerated); a partially derived file whose
    upstream change is derived-only takes ours; ledgers go to tools/ledger_seq.py. Returns (ok, message)."""
    unmerged = git("diff", "--name-only", "--diff-filter=U", root=root).stdout.split()
    ledgers = [f for f in unmerged if f.startswith("ledgers/")]
    for f in unmerged:
        if is_pure(f):
            if git("checkout", "-q", "HEAD", "--", f, check=False, root=root).returncode != 0:
                git("rm", "-q", "--cached", "--ignore-unmatch", "--", f, root=root)
            else:
                git("add", "--", f, root=root)
        elif is_partial(f) and normalized(f, show("HEAD", f, root)) == normalized(f, show("REBASE_HEAD^", f, root)):
            body = show("REBASE_HEAD", f, root)
            with open(os.path.join(root or ROOT, f), "w", encoding="utf-8") as fh:
                fh.write(body or "")
            git("add", "--", f, root=root)
        elif f.startswith("leases/"):
            return False, f"SYNC_PUSH_LEASE_CONFLICT {f}: another worker changed this lease; re-read it with tools/lease.py show"
        elif not f.startswith("ledgers/"):
            return False, f"SYNC_PUSH_REAL_CONFLICT {f}: your commit and upstream changed it; rebase by hand (git fetch; git rebase origin/<branch>)"
    if ledgers:
        r = subprocess.run([sys.executable, "tools/ledger_seq.py", "resolve-rebase"], cwd=root or ROOT, capture_output=True, text=True)
        log(r.stdout.strip())
        if r.returncode != 0:
            return False, "SYNC_PUSH_RECORD_RACE: lost a recording race; your commit is kept locally, re-record on the new head\n" + r.stdout[-600:]
    return True, ""


def rebase_onto(upstream, root=None):
    """Rebase the (normalised) local commits onto upstream; never leaves a rebase or an unmerged file behind."""
    r = git("rebase", "-q", upstream, check=False, root=root, env=dict(os.environ, GIT_EDITOR="true"))
    steps = 0
    while r.returncode != 0 and os.path.isdir(os.path.join(git("rev-parse", "--absolute-git-dir", root=root).stdout.strip(), "rebase-merge")):
        steps += 1
        ok, why = resolve_rebase_conflicts(root)
        if not ok or steps > 500:
            git("rebase", "--abort", check=False, root=root)
            return False, why or "SYNC_PUSH_REBASE_LOOP"
        if git("diff", "--cached", "--quiet", check=False, root=root).returncode == 0 and \
                not git("diff", "--name-only", "--diff-filter=U", root=root).stdout.strip():
            r = git("rebase", "--skip", check=False, root=root, env=dict(os.environ, GIT_EDITOR="true"))
        else:
            r = git("rebase", "--continue", check=False, root=root, env=dict(os.environ, GIT_EDITOR="true"))
    if r.returncode != 0:
        git("rebase", "--abort", check=False, root=root)
        return False, "SYNC_PUSH_REBASE_FAILED: " + (r.stderr or r.stdout).strip()[:300]
    return True, ""


def prepush(root=None):
    cmd = os.environ.get("KF_PREPUSH") or "tools/prepush.sh"
    r = subprocess.run(cmd, shell=True, cwd=root or ROOT, capture_output=True, text=True, env=dict(os.environ, KF_PREPUSH_CACHE="1"))
    return r.returncode == 0, (r.stdout + r.stderr).strip()


def commit_regen(root=None):
    git("add", "-A", "--", *[p for p in PURE_DERIVED + (LEDGER,) if os.path.exists(os.path.join(root or ROOT, p))], root=root)
    chap = [ln[3:] for ln in git("status", "--porcelain", "--", CHAPTERS, root=root).stdout.splitlines() if ln.strip()]
    if chap:
        git("add", "--", *chap, root=root)
    if git("diff", "--cached", "--quiet", check=False, root=root).returncode == 0:
        return False
    who = os.environ.get("KF_WORKER") or "unknown"
    git("commit", "-q", "-m", f"{REGEN_MSG}\n\nAtlas-Worker: {who}\nCo-Authored-By: Claude <noreply@anthropic.com>", root=root)
    return True


def sync(root=None, rounds=None):
    root = root or ROOT
    branch = os.environ.get("KF_BRANCH", "atlas-coordination")
    rounds = rounds or int(os.environ.get("KF_SYNC_ROUNDS", "12"))
    base_s, cap_s = float(os.environ.get("KF_SYNC_BACKOFF", "3")), float(os.environ.get("KF_SYNC_BACKOFF_MAX", "60"))
    gd = git("rev-parse", "--absolute-git-dir", root=root).stdout.strip()
    if os.path.isdir(os.path.join(gd, "rebase-merge")) or os.path.isdir(os.path.join(gd, "rebase-apply")):
        git("rebase", "--abort", check=False, root=root)  # an interrupted earlier run: back to your commits
        log("SYNC_PUSH: aborted a rebase left by an interrupted run (your commits are as before it)")
    for n in range(1, rounds + 1):
        # every round, not only the first (LC-D74 r2): an edit made while an earlier round's prepush or backoff ran is
        # never reset, rebased over or pushed unchecked
        dirty = restore_derived(root)
        if dirty:
            log(DIRTY_MSG.format(paths=dirty[:5]))
            return 1
        if git("fetch", "-q", "origin", branch, check=False, root=root).returncode != 0:
            log(f"SYNC_PUSH_FETCH_FAILED origin {branch}")
            return 1
        up = f"origin/{branch}"
        base = git("merge-base", "HEAD", up, root=root).stdout.strip()
        mg = merges_in(f"{base}..HEAD", root)
        if mg:
            log(MERGE_MSG.format(shas=[x[:10] for x in mg[:3]], branch=branch))
            return 1
        try:
            kept, dropped = normalize_stack(base, root)
        except DirtyTree as e:
            log(DIRTY_MSG.format(paths=str(e)))
            return 1
        if dropped:
            log(f"SYNC_PUSH round {n}: dropped {dropped} regenerate-only commit(s) of your own (derived files are rebuilt, never rebased)")
        if not git("rev-list", f"{up}..HEAD", root=root).stdout.strip():
            git("merge", "-q", "--ff-only", up, check=False, root=root)
            log(f"SYNC_PUSH_NOTHING: no commit of yours to push (at {git('rev-parse', '--short', 'HEAD', root=root).stdout.strip()})")
            return 0
        ok, why = rebase_onto(up, root)
        if not ok:
            restore_derived(root)
            log(why)
            return 1
        t0 = time.time()
        head0 = git("rev-parse", "HEAD", root=root).stdout.strip()
        ok, out = prepush(root)
        tail = "\n".join(out.splitlines()[-6:])
        if not ok:
            restore_derived(root)
            log(tail)
            log("SYNC_PUSH_PREPUSH_FAILED: nothing pushed; fix the problem and run tools/sync_push.sh again")
            return 1
        mode = "fast" if "fast path" in out else "full"
        log(next((ln for ln in reversed(out.splitlines()) if ln.startswith("PREPUSH_OK")), "PREPUSH_OK"))
        if git("rev-parse", "HEAD", root=root).stdout.strip() != head0:
            # LC-D74 r3 (review r2 backlog): a commit made while prepush ran was never checked; never push it unchecked
            restore_derived(root)
            log(f"SYNC_PUSH_HEAD_MOVED: a commit was made while prepush ran (HEAD {head0[:10]} -> "
                f"{git('rev-parse', '--short', 'HEAD', root=root).stdout.strip()}); prepush checked the old tree, so nothing was "
                "pushed. Your commits are kept; run tools/sync_push.sh again.")
            return 1
        _der, real = dirty_split(root)
        if real:  # edited while prepush ran: the checked tree is not the one we would push
            restore_derived(root)
            log(DIRTY_MSG.format(paths=real[:5]) + " (changed while prepush ran)")
            return 1
        commit_regen(root)
        mg = merges_in(f"{up}..HEAD", root)
        if mg:  # never reached by this script's own steps (rebase and commit are linear); a guard, never a merge pushed
            log(MERGE_MSG.format(shas=[x[:10] for x in mg[:3]], branch=branch))
            return 1
        if git("-c", "push.negotiate=true", "push", "-q", "origin", f"HEAD:{branch}", check=False, root=root).returncode == 0:
            log(f"SYNC_PUSH_OK {git('rev-parse', '--short', 'HEAD', root=root).stdout.strip()} (round {n}, {mode} prepush {time.time() - t0:.0f}s)")
            return 0
        wait = min(cap_s, base_s * 2 ** (n - 1)) * random.uniform(0.5, 1.5)
        log(f"SYNC_PUSH round {n}: lost the push race ({mode} prepush {time.time() - t0:.0f}s); retrying in {wait:.0f}s. Your lease "
            "heartbeats still work meanwhile (tools/lease.py heartbeat uses a temporary worktree).")
        time.sleep(wait)
    base = git("merge-base", "HEAD", f"origin/{branch}", root=root).stdout.strip()
    try:
        restore_derived(root)
        normalize_stack(base, root)  # leave only your real commits, derived files clean
    except DirtyTree as e:
        log(DIRTY_MSG.format(paths=str(e)))
    log(f"SYNC_PUSH_GAVE_UP after {rounds} rounds (your commits are kept locally; run tools/sync_push.sh again)")
    return 1


def main(argv):
    if argv[:1] == ["cache-key"]:
        print(cache_key())
        return 0
    if argv[:1] == ["cache-match"]:
        return 0 if cache_match(cache_key()) else 1
    if argv[:1] == ["cache-save"] and len(argv) == 2:
        cache_save(argv[1])
        return 0
    if argv[:1] == ["run-parallel"]:
        j = int(argv[argv.index("-j") + 1]) if "-j" in argv else (os.cpu_count() or 1)
        files = argv[argv.index("--") + 1:] if "--" in argv else []
        return run_parallel(files, j)
    if argv in ([], ["sync"]):
        return sync()
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
