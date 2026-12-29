"""LC-D76 throughput tooling tests (tools only: no counting rule, scope or denominator changes).

  ReplayCache       tools/atlas_state.py incremental replay: a cached replay equals a full one; an appended ledger
                    replays only itself; corrupting ANY cached input (a review a ledger names, a ledger's bytes, a pinned
                    scope, a tool, the cache file itself) forces a full re-run, which then reports the failure; a replay
                    opens only files the key hashes and starts no process (LC-D76 r4: why this cache is kept).
  FastPath          tools/sync_push.py run-tests (LC-D76 r4): the test files are skipped only when a full run of all of
                    them passed on exactly the same key; ANY change re-runs every file: any file of the working tree
                    (tracked, untracked, ignored, derived, the index), any ref the tests read (atlas-coordination,
                    origin/atlas-coordination, atlas-leases, origin/atlas-leases, origin/main, a new ref, HEAD), the
                    environment, the file list, or the TTL; inputs read by untraced children (grep, python -I, a symlink,
                    git show of a moved ref: review r3) fail instead of a cached PASS; failures are never recorded.
  SeqReservation    tools/ledger_seq.py reserve: SEQ-CL is held only for the push that takes the number (two recorders
                    racing get different numbers, the mutex is left RELEASED); a reserved number is never handed out
                    again (next, resolve-rebase).
  QueueHeld         tools/work_queue.py next never offers a unit the asking worker already holds (any of its sessions):
                    it is listed HELD; leases are read as pushed (origin), so a peer's fresh claim or release counts.
  BatchRecord       one lean ledger recording two independently reviewed batches: each entry is judged on its own
                    batch (LC-D74 independence per entry, 2 labels per batch); every entry of such a ledger names its batch.
Hermetic: temp dirs and throw-away git repositories under tempfile (TMPDIR) only; no network."""
import contextlib, hashlib, json, os, shutil, subprocess, sys, tempfile, threading, time, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
os.environ.setdefault("KF_REGEN", "0")
os.environ.pop("KF_WORKER", None)
import atlas_state, lease as L, ledger_seq as S, sync_push as SP, work_queue as Q, worker as W  # noqa: E402

T0 = "2026-12-28T20:00:00Z"
GIT_ENV = {"GIT_AUTHOR_NAME": "lc-d76-test", "GIT_AUTHOR_EMAIL": "test@invalid", "GIT_COMMITTER_NAME": "lc-d76-test",
           "GIT_COMMITTER_EMAIL": "test@invalid", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


@contextlib.contextmanager
def env(**kv):
    old = {k: os.environ.get(k) for k in kv}
    os.environ.update(kv)
    try:
        yield
    finally:
        for k, v in old.items():
            if v is None:
                os.environ.pop(k, None)
            else:
                os.environ[k] = v


def rj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def wj(p, d):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    b = (json.dumps(d, indent=1) + "\n").encode()
    with open(p, "wb") as f:
        f.write(b)
    return hashlib.sha256(b).hexdigest()


def git(cwd, *a, check=True):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True, check=check, env=dict(os.environ, **GIT_ENV))


# --------------------------------------------------------------------------------------------- replay cache

class ReplayCache(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.t = tempfile.mkdtemp(prefix="lcd76-replay-")
        cls.src = os.path.join(cls.t, "src")
        for sub in ("tools", "ledgers", "state", "scope", "reviews", "decisions", "research", "config", "wip", "schemas"):
            if os.path.isdir(os.path.join(ROOT, sub)):
                shutil.copytree(os.path.join(ROOT, sub), os.path.join(cls.src, sub), ignore=shutil.ignore_patterns("__pycache__"))
        cls.cache = os.path.join(cls.t, "cache")
        man = rj(os.path.join(cls.src, "ledgers", "MANIFEST.json"))
        # a lean ledger in the manifest whose review file is on the branch: the input the corruption cases break
        cls.lean_review = None
        for e in reversed(man["order"]):
            d = rj(os.path.join(cls.src, "ledgers", e["file"]))
            for x in d.get("leanCertified") or []:
                f = os.path.join(cls.src, "reviews", "LEAN", os.path.basename(str((x.get("review") or {}).get("file") or "-")))
                if os.path.isfile(f):
                    cls.lean_review, cls.lean_ledger = os.path.relpath(f, cls.src), e["file"]
                    break
            if cls.lean_review:
                break

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.t, ignore_errors=True)

    def box(self):
        d = tempfile.mkdtemp(prefix="box-", dir=self.t)
        shutil.rmtree(d)
        shutil.copytree(self.src, d)
        return d

    def replay(self, d, cache=True):
        stats = os.path.join(d, "stats.txt")
        e = dict(os.environ, KF_REPLAY_CACHE=self.cache if cache else "0", KF_REPLAY_STATS=stats)
        r = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=d, capture_output=True, text=True, env=e)
        with open(os.path.join(d, "state", "ATLAS-STATE.json"), "rb") as f:
            st = f.read()
        with open(stats) as f:
            last = f.read().splitlines()[-1].split()
        os.remove(stats)
        return r.returncode, r.stdout, st, last[0], int(last[2].split("=")[1])

    def append_ledger(self, d, body):
        man_p = os.path.join(d, "ledgers", "MANIFEST.json")
        man = rj(man_p)
        name = f"CL-LEAN-20261228-A{9000 + len(man['order'])}-r1.json"
        sh = wj(os.path.join(d, "ledgers", name), body)
        man["order"].append({"file": name, "sha256": sh, "driveId": "TEST"})
        wj(man_p, man)
        return name

    def test_cached_equals_full_and_append_replays_only_the_new_ledger(self):
        d = self.box()
        rc0, out0, full0, mode, _n = self.replay(d, cache=False)
        self.assertEqual(mode, "off")
        rc1, out1, st1, mode, _n = self.replay(d)
        rc2, out2, st2, mode2, replayed = self.replay(d)
        self.assertEqual((rc0, out0, full0), (rc1, out1, st1))
        self.assertEqual((rc0, out0, full0), (rc2, out2, st2))
        self.assertEqual((mode2, replayed), ("hit", 0))
        # a new (invalid: no sessions) ledger after the cached prefix: only it is replayed, and the result is the full one
        self.append_ledger(d, {"workerName": "Claude", "timestampUtc": T0, "leanCertified": [{"id": "PW-DISC-" + "b" * 16}]})
        rc3, out3, st3, mode3, replayed3 = self.replay(d)
        rc4, out4, st4, _m, _n = self.replay(d, cache=False)
        self.assertEqual((mode3, replayed3), ("hit", 1))
        self.assertEqual((rc3, out3, st3), (rc4, out4, st4))
        self.assertEqual(rc3, 1)
        self.assertIn("ERROR LEAN_FIELDS_MISSING", out3)

    def assert_corruption_reruns_and_fails(self, mutate, code):
        d = self.box()
        rc, out, _st, _m, _n = self.replay(d)
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.replay(d)[3], "hit")
        mutate(d)
        rc, out, st, mode, replayed = self.replay(d)
        self.assertNotEqual(rc, 0, out)
        self.assertIn(code, out)
        self.assertGreater(replayed, 0)       # the cached prefix was not used past the corrupted input
        rc2, out2, st2, _m, _n = self.replay(d, cache=False)
        self.assertEqual((rc, out, st), (rc2, out2, st2))

    def test_corrupt_review_named_by_a_cached_ledger(self):
        self.assertIsNotNone(self.lean_review, "no lean ledger with its review on the branch")

        def flip(d):
            p = os.path.join(d, self.lean_review)
            with open(p, "rb") as f:
                b = bytearray(f.read())
            b[-2] = ord("x") if b[-2] != ord("x") else ord("y")
            with open(p, "wb") as f:
                f.write(bytes(b))
        self.assert_corruption_reruns_and_fails(flip, "LEAN_REVIEW_FILE")

    def test_corrupt_ledger_bytes_behind_an_unchanged_manifest(self):
        def flip(d):
            p = os.path.join(d, "ledgers", self.lean_ledger)
            with open(p, "ab") as f:
                f.write(b" ")
        self.assert_corruption_reruns_and_fails(flip, "HASH_MISMATCH")

    def test_corrupt_pinned_scope(self):
        def flip(d):
            p = os.path.join(d, *atlas_state.LC_D69C_EXCLUSIONS)
            with open(p, "ab") as f:
                f.write(b"\n")
        self.assert_corruption_reruns_and_fails(flip, "LC_D69C_EXCLUSIONS_ALTERED")

    def test_corrupt_registry_and_tool(self):
        def drop_registry(d):     # every session of a post-LC-D72 ledger is now unregistered
            for f in os.listdir(os.path.join(d, "config", "workers")):
                if f.startswith("Claude-"):
                    os.remove(os.path.join(d, "config", "workers", f))
        self.assert_corruption_reruns_and_fails(drop_registry, "LC_D72_UNREGISTERED_SESSION")

        def tool(d):              # a tool change: a new rule that refuses every lean entry
            p = os.path.join(d, "tools", "atlas_state.py")
            with open(p, encoding="utf-8") as f:
                src = f.read()
            src = src.replace('    i, au, rv, pl = x.get("id"), x.get("authorSession"), x.get("review") or {}, x.get("payload") or {}\n',
                              '    i, au, rv, pl = x.get("id"), x.get("authorSession"), x.get("review") or {}, x.get("payload") or {}\n'
                              '    return [f"TEST_RULE {fname}: {i}"]\n', 1)
            with open(p, "w", encoding="utf-8") as f:
                f.write(src)
        self.assert_corruption_reruns_and_fails(tool, "TEST_RULE")

    def test_input_rewritten_during_the_replay_is_never_cached(self):
        """LC-D76 r3: a review rewritten while the replay runs (after the key was taken) must not leave the result under
        the key of the bytes it was not computed from: the inputs are hashed again after the replay and nothing is
        saved if any changed. Simulated by a tool whose input digest rewrites a review the moment it is asked a second
        time (after the replay, before the save); once the review is back as it was, the next replay is a miss (nothing
        was stored), then a hit."""
        self.assertIsNotNone(self.lean_review, "no lean ledger with its review on the branch")
        d = self.box()
        p = os.path.join(d, "tools", "atlas_state.py")
        with open(p, encoding="utf-8") as f:
            src = f.read()
        race = ("\n_RACE = [0]\n\n\ndef _replay_inputs_digest():\n    _RACE[0] += 1\n    w = os.environ.get('KF_TEST_RACE')\n"
                "    if w and _RACE[0] == 2:\n        with open(w, 'ab') as fh:\n            fh.write(b' ')\n    return _replay_inputs_digest0()\n\n")
        src = src.replace("def _replay_inputs_digest():", "def _replay_inputs_digest0():", 1)
        src = src.replace('\nif __name__ == "__main__":', race + '\nif __name__ == "__main__":', 1)
        with open(p, "w", encoding="utf-8") as f:
            f.write(src)
        rev = os.path.join(d, self.lean_review)
        with open(rev, "rb") as f:
            orig = f.read()
        old_cache, self.cache = self.cache, os.path.join(self.t, "cache-race")
        try:
            with env(KF_TEST_RACE=rev):
                self.assertEqual(self.replay(d)[3], "miss")
            with open(rev, "wb") as f:
                f.write(orig)
            self.assertEqual(self.replay(d)[3], "miss")       # the raced result was not stored
            rc, out, st, mode, n = self.replay(d)
            self.assertEqual((mode, n), ("hit", 0))
            self.assertEqual((rc, out, st)[:2], self.replay(d, cache=False)[:2])
        finally:
            self.cache = old_cache

    def test_every_input_the_replay_reads_is_in_the_key(self):
        """LC-D76 r4 (the replay cache is kept only because it is keyed on the content of every input it reads): a
        replay under an audit hook opens only files the key hashes - under REPLAY_INPUT_ROOTS, the MANIFEST, a ledger of
        the manifest chain (or a mapFile its block names) -, starts no process and reads no ledger outside the chain;
        state/ATLAS-STATE.json is its output. Any new input outside those breaks this test, not the cache."""
        d = self.box()
        probe = os.path.join(self.t, "probe.py")
        with open(probe, "w") as f:
            f.write("import json, os, runpy, sys\n"
                    "root = os.path.realpath(sys.argv[1]); seen, spawned = set(), []\n"
                    "def hook(ev, a):\n"
                    "    if ev == 'open' and isinstance(a[0], (str, bytes)):\n"
                    "        p = os.path.realpath(os.fsdecode(a[0]))\n"
                    "        if p.startswith(root + os.sep): seen.add(os.path.relpath(p, root))\n"
                    "    elif ev in ('subprocess.Popen', 'os.system', 'os.exec', 'os.posix_spawn', 'os.spawn'): spawned.append(ev)\n"
                    "sys.addaudithook(hook)\n"
                    "os.chdir(root); sys.argv = ['tools/atlas_state.py']\n"
                    "try:\n    runpy.run_path('tools/atlas_state.py', run_name='__main__')\nexcept SystemExit:\n    pass\n"
                    "print(json.dumps({'seen': sorted(seen), 'spawned': spawned}))\n")
        r = subprocess.run([sys.executable, "-I", probe, d], capture_output=True, text=True, env=dict(os.environ, KF_REPLAY_CACHE="0"))
        got = json.loads(r.stdout.strip().splitlines()[-1])
        self.assertEqual(got["spawned"], [])
        man = rj(os.path.join(d, "ledgers", "MANIFEST.json"))
        chain = {"ledgers/MANIFEST.json"} | {"ledgers/" + e["file"] for e in man["order"]}
        maps = set()
        for e in man["order"]:
            led = rj(os.path.join(d, "ledgers", e["file"]))
            for k in ("aliasCovered", "globalAliasCovered"):
                if isinstance(led.get(k), dict) and isinstance(led[k].get("mapFile"), str):
                    maps.add(os.path.relpath(os.path.realpath(os.path.join(d, led[k]["mapFile"])), os.path.realpath(d)))
        roots = tuple(r + "/" for r in atlas_state.REPLAY_INPUT_ROOTS)
        outside = [p for p in got["seen"] if not p.startswith(roots) and p not in chain | maps | {"state/ATLAS-STATE.json"}]
        self.assertEqual(outside, [])
        self.assertTrue(any(p.startswith("ledgers/") for p in got["seen"]) and any(p.startswith("reviews/") for p in got["seen"]))

    def test_corrupt_or_foreign_cache_files_are_ignored(self):
        d = self.box()
        rc, out, st, _m, _n = self.replay(d)
        for f in os.listdir(self.cache):
            if f.endswith(".pkl"):
                p = os.path.join(self.cache, f)
                with open(p, "rb") as fh:
                    blob = fh.read()
                with open(p, "wb") as fh:          # a payload that no longer matches its own digest
                    fh.write(blob[:64] + blob[64:-1] + bytes([blob[-1] ^ 1]))
        rc2, out2, st2, mode, _n = self.replay(d)
        self.assertEqual((rc, out, st), (rc2, out2, st2))
        self.assertEqual(mode, "miss")


# --------------------------------------------------------------------------------------------- whole-run fast path (LC-D76 r4)

FAKE_TEST = '''import os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data = open(os.path.join(root, "data", "x.txt")).read()
if os.environ.get("KF_T_WRITE_DURING") == "1":     # the checkout changes while the tests run
    with open(os.path.join(root, "other", "during.txt"), "w") as f:
        f.write("x")
sys.exit(0 if data.strip() == "good" else 1)
'''
# review r3 UNTRACED_CHILD_FALSE_PASS: inputs the per-test tracer could not see (a grep child, a python -I child, a read
# through a symlink made with os.symlink, git show of a moved remote ref)
CHILD_TEST = '''import os, subprocess, sys, tempfile
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ok = subprocess.run(["grep", "-q", "good", "data/g.txt"], cwd=root, env={"PATH": os.environ.get("PATH", "")}).returncode == 0
ok &= subprocess.run([sys.executable, "-I", "-c", "import sys; sys.exit(0 if open('data/p.txt').read().strip() == 'good' else 1)"],
                     cwd=root).returncode == 0
t = tempfile.mkdtemp()
os.symlink(os.path.join(root, "data"), os.path.join(t, "link"))
ok &= open(os.path.join(t, "link", "s.txt")).read().strip() == "good"
r = subprocess.run(["git", "show", "refs/remotes/origin/atlas-coordination:data/r.txt"], cwd=root, capture_output=True, text=True)
ok &= r.stdout.strip() == "good"
sys.exit(0 if ok else 1)
'''


class FastPath(unittest.TestCase):
    """tools/sync_push.py run-tests: the test files are skipped only when a full run of all of them passed on exactly
    the same key (every file of the working tree, HEAD, every ref, the index, the git config, the environment)."""

    def setUp(self):
        self.d = tempfile.mkdtemp(prefix="lcd76-fp-")
        git(self.d, "init", "-q", "-b", "atlas-coordination")
        for p, body in (("data/x.txt", "good\n"), ("data/g.txt", "good\n"), ("data/p.txt", "good\n"), ("data/s.txt", "good\n"),
                        ("data/r.txt", "good\n"), ("other/y.txt", "1\n"), ("other/w.txt", "same\n"), ("tools/t.py", "#\n"),
                        ("state/D.json", "{}\n"), ("leases/L.json", "{}\n"), (".gitignore", "ign/\n"), ("ign/z.txt", "1\n"),
                        ("tests/test_fake.py", FAKE_TEST), ("tests/test_children.py", CHILD_TEST)):
            self.edit(p, body)
        git(self.d, "add", "-A")
        git(self.d, "commit", "-q", "-m", "seed")
        self.leases0 = git(self.d, "commit-tree", "-m", "leases", git(self.d, "rev-parse", "HEAD^{tree}").stdout.strip()).stdout.strip()
        for ref, at in (("refs/remotes/origin/atlas-coordination", "HEAD"), ("refs/heads/atlas-leases", self.leases0),
                        ("refs/remotes/origin/atlas-leases", self.leases0), ("refs/remotes/origin/main", "HEAD")):
            git(self.d, "update-ref", ref, at)

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def edit(self, p, body):
        fp = os.path.join(self.d, *p.split("/"))
        os.makedirs(os.path.dirname(fp), exist_ok=True)
        with open(fp, "w") as f:
            f.write(body)

    def run_tests(self, files=("tests/test_fake.py",), cache=True):
        import io
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = SP.run_tests(list(files), 2, cache, root=self.d)
        return rc, buf.getvalue()

    def assert_full_then_fast(self, why, files=("tests/test_fake.py",)):
        rc, out = self.run_tests(files)
        self.assertEqual(rc, 0, out)
        self.assertNotIn("TEST_CACHED", out, why)
        self.assertIn(f"TESTS_OK {len(files)} run, 0 cached", out, why)
        rc, out = self.run_tests(files)
        self.assertEqual(rc, 0, out)
        self.assertIn(f"TESTS_OK 0 run, {len(files)} cached", out, why)

    def move(self, ref, **files):
        """Point ref at a new commit (on top of it) whose tree has files changed."""
        parent = git(self.d, "rev-parse", ref).stdout.strip()
        e = dict(os.environ, **GIT_ENV, GIT_INDEX_FILE=os.path.join(self.d, ".git", "tmp-index"))
        subprocess.run(["git", "read-tree", parent], cwd=self.d, env=e, check=True)
        for p, body in files.items():
            sha = subprocess.run(["git", "hash-object", "-w", "--stdin"], cwd=self.d, env=e, input=body, text=True,
                                 capture_output=True, check=True).stdout.strip()
            subprocess.run(["git", "update-index", "--add", "--cacheinfo", f"100644,{sha},{p}"], cwd=self.d, env=e, check=True)
        tree = subprocess.run(["git", "write-tree"], cwd=self.d, env=e, capture_output=True, text=True, check=True).stdout.strip()
        os.remove(e["GIT_INDEX_FILE"])
        c = git(self.d, "commit-tree", tree, "-p", parent, "-m", f"move {ref}").stdout.strip()
        git(self.d, "update-ref", ref, c)
        return parent

    def test_fast_path_only_while_no_file_changed(self):
        self.assert_full_then_fast("first run")
        rc, out = self.run_tests(cache=False)                  # by hand (no KF_PREPUSH_CACHE): always the full run
        self.assertIn("TEST_OK tests/test_fake.py", out)
        git(self.d, "config", "core.trustctime", "false")
        p = os.path.join(self.d, "other", "w.txt")
        st = os.stat(p)

        def same_size_mtime_put_back():                        # git's stat cache would still vouch for the old bytes
            with open(p, "r+") as f:
                f.write("SAME\n")
            os.utime(p, ns=(st.st_atime_ns, st.st_mtime_ns))
        # none of these is read by the test: each is still a full run (no partial skipping, no tracing)
        for why, change in (("tracked file the test never reads", lambda: self.edit("other/y.txt", "2\n")),
                            ("derived file", lambda: self.edit("state/D.json", '{"n": 1}\n')),
                            ("lease file", lambda: self.edit("leases/L.json", '{"w": 1}\n')),
                            ("tool", lambda: self.edit("tools/t.py", "# 2\n")),
                            ("untracked file", lambda: self.edit("new/n.txt", "n\n")),
                            ("ignored file", lambda: self.edit("ign/z.txt", "2\n")),
                            ("index only", lambda: git(self.d, "add", "new/n.txt")),
                            ("executable bit", lambda: os.chmod(os.path.join(self.d, "other", "y.txt"), 0o755)),
                            ("same size, mtime put back", same_size_mtime_put_back),
                            ("tracked file deleted", lambda: os.remove(os.path.join(self.d, "other", "y.txt")))):
            change()
            self.assert_full_then_fast(why)

    def test_any_ref_the_tests_read_moving_is_a_full_run(self):
        self.assert_full_then_fast("first run")
        for ref in ("refs/remotes/origin/atlas-coordination", "refs/heads/atlas-leases", "refs/remotes/origin/atlas-leases",
                    "refs/remotes/origin/main", "refs/heads/atlas-coordination"):
            self.move(ref)
            if ref == "refs/heads/atlas-coordination":         # HEAD moved under an unchanged working tree
                git(self.d, "reset", "-q", "--soft", "HEAD")
            self.assert_full_then_fast(ref)
        git(self.d, "branch", "other-branch")                   # a new ref (here a local branch at HEAD)
        self.assert_full_then_fast("new ref")
        git(self.d, "checkout", "-q", "other-branch")           # same commit, same refs, another branch checked out
        self.assert_full_then_fast("HEAD names another branch")

    def test_review_r3_untraced_inputs_fail_instead_of_a_cached_pass(self):
        files = ("tests/test_children.py",)
        self.assert_full_then_fast("first run", files)
        for why, p in (("grep child", "data/g.txt"), ("python -I child", "data/p.txt"), ("read through os.symlink", "data/s.txt")):
            self.edit(p, "bad\n")
            for _ in range(2):                                  # re-run and FAIL, twice: a failure is never recorded
                rc, out = self.run_tests(files)
                self.assertEqual(rc, 1, (why, out))
                self.assertNotIn("TEST_CACHED", out, why)
                self.assertIn("PREPUSH_FAIL tests/test_children.py", out, why)
            self.edit(p, "good\n")
            rc, out = self.run_tests(files)                     # back to the bytes of the recorded pass: that pass holds
            self.assertEqual((rc, "TESTS_OK 0 run, 1 cached" in out), (0, True), (why, out))
        old = self.move("refs/remotes/origin/atlas-coordination", **{"data/r.txt": "bad\n"})   # a fetch: git show reads it
        for _ in range(2):
            rc, out = self.run_tests(files)
            self.assertEqual(rc, 1, out)
            self.assertNotIn("TEST_CACHED", out)
        git(self.d, "update-ref", "refs/remotes/origin/atlas-coordination", old)
        self.assertIn("TESTS_OK 0 run, 1 cached", self.run_tests(files)[1])

    def test_environment_ttl_file_list_and_changes_during_the_run(self):
        self.assert_full_then_fast("first run")
        with env(KF_SOMETHING_NEW="1"):
            self.assert_full_then_fast("a new KF_* switch")
        with env(PYTHONPATH=os.path.join(self.d, "elsewhere")):
            self.assert_full_then_fast("PYTHONPATH")
        with env(LEDGER_BASE_REF="refs/remotes/origin/x"):       # review r3 backlog: any variable, not only KF_*
            self.assert_full_then_fast("LEDGER_BASE_REF")
        with env(KF_PREPUSH_CACHE="1", KF_PREPUSH_FAST_TTL="999"):  # the fast path's own switches are not inputs
            self.assertIn("TESTS_OK 0 run, 1 cached", self.run_tests()[1])
        with env(KF_PREPUSH_FAST_TTL="0"):                      # wall clock is not hashed: a pass counts for the TTL only
            self.assertIn("TESTS_OK 1 run, 0 cached", self.run_tests()[1])
        self.assert_full_then_fast("another file list", ("tests/test_fake.py", "tests/test_children.py"))
        with env(KF_T_WRITE_DURING="1"):                             # the checkout changed while the tests ran: not recorded
            rc, out = self.run_tests()
            self.assertEqual(rc, 0, out)
            self.assertIn("FAST_PATH_NOT_SAVED", out)
        self.assert_full_then_fast("after a run that was not recorded")
        # entries of the old key (r1-r3: leases/, wip/, derived files left out) and of the per-test cache are never read,
        # and a pass recorded in the future counts for nothing
        key = SP.cache_key(self.d, ["tests/test_fake.py"])
        gd = os.path.join(self.d, ".git")
        os.remove(os.path.join(gd, SP.CACHE))
        wj(os.path.join(gd, "kf-prepush-cache.json"), {"keys": [key]})
        wj(os.path.join(gd, "kf-test-cache.json"), {"tests": {"tests/test_fake.py": [{"key": key, "roots": ["data"], "at": time.time()}]}})
        wj(os.path.join(gd, SP.CACHE), {"runs": [{"key": key, "at": time.time() + 3600}, {"key": key}, "junk"]})
        self.assertIn("TESTS_OK 1 run, 0 cached", self.run_tests()[1])
        self.assertIn("TESTS_OK 0 run, 1 cached", self.run_tests()[1])


# --------------------------------------------------------------------------------------------- SEQ-CL reservation

def ledger_body(n, rec):
    return json.dumps({"admissionId": f"CL-LEAN-20261228-A{n}-r1", "ledgerSequence": f"A{n}", "workerName": "Claude",
                       "recorderSession": rec, "timestampUtc": T0, "leanCertified": []}, indent=1) + "\n"


class SeqReservation(unittest.TestCase):
    def setUp(self):
        self.base = tempfile.mkdtemp(prefix="lcd76-seq-")
        self.bare, self.a, self.b = (os.path.join(self.base, x) for x in ("origin.git", "a", "b"))
        git(self.base, "init", "-q", "--bare", "-b", "atlas-coordination", self.bare)
        git(self.base, "clone", "-q", self.bare, self.a)
        git(self.a, "checkout", "-q", "-b", "atlas-coordination")
        shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(self.a, "config", "workers"))
        with env(KF_NOW=T0):
            for name, sess in (("Claude-alice", "sess-alice"), ("Claude-bob", "sess-bob")):
                ok, msg = W.register(name, sess, ["claude-opus-5-6"], root=self.a)
                self.assertTrue(ok, msg)
        os.makedirs(os.path.join(self.a, "ledgers"))
        n0 = "CL-LEAN-20261228-A643-r1.json"
        b0 = ledger_body(643, "sess-x")
        with open(os.path.join(self.a, "ledgers", n0), "w") as f:
            f.write(b0)
        wj(os.path.join(self.a, "ledgers", "MANIFEST.json"), {"order": [{"file": n0, "sha256": hashlib.sha256(b0.encode()).hexdigest(), "driveId": "D0"}]})
        git(self.a, "add", "-A")
        git(self.a, "commit", "-q", "-m", "seed")
        git(self.a, "push", "-q", "origin", "atlas-coordination")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, self.b)

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def origin_lease(self):
        # LC-D76a: SEQ-CL lives on the lease ref (refs/heads/atlas-leases), never on atlas-coordination
        L.fetch_leases(self.a)
        return json.loads(git(self.a, "show", f"{L.tracking_ref()}:leases/SEQ-CL.json").stdout)

    def test_two_recorders_racing_get_different_numbers_and_never_hold_the_mutex(self):
        out = {}
        go = threading.Barrier(2)

        def rec(name, root, sess):
            go.wait()
            out[name] = S.reserve("CL", name, sess, "claude-opus-5-6", root=root)
        with env(**GIT_ENV):
            ts = [threading.Thread(target=rec, args=a) for a in (("Claude-alice", self.a, "sess-alice/rec"), ("Claude-bob", self.b, "sess-bob/rec"))]
            for t in ts:
                t.start()
            for t in ts:
                t.join()
        self.assertTrue(all(ok for ok, _m in out.values()), out)
        nums = sorted(m.split()[2] for _ok, m in out.values())
        self.assertEqual(nums, ["A644", "A645"], out)
        lz = self.origin_lease()
        self.assertEqual(lz["state"], "RELEASED")              # nobody holds SEQ-CL after a reservation
        self.assertEqual(lz["lastIssued"], {"CL": 645})
        self.assertEqual(sorted(h["number"] for h in lz["history"] if h.get("end") == "RESERVED"), ["A644", "A645"])
        git(self.a, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        self.assertEqual(L.check(self.a), [])
        with L.lease_dir(L.live_view(self.a)):                  # LC-D76a: the lease in force (the ref)
            self.assertEqual(S.next_free(self.a), 646)          # never handed out again, though no ledger uses 644/645 yet
        self.assertEqual(git(self.a, "status", "--porcelain").stdout.strip(), "")  # the checkout itself was never touched

    def test_reserve_works_with_unpushed_commits_and_respects_a_legacy_holder(self):
        with env(**GIT_ENV):
            with open(os.path.join(self.a, "ledgers", "note.txt"), "w") as f:
                f.write("my unpushed work\n")
            git(self.a, "add", "-A")
            git(self.a, "commit", "-q", "-m", "unpushed")
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec", "claude-opus-5-6", root=self.a)
            self.assertTrue(ok, msg)
            self.assertIn("RESERVED CL A644", msg)
            self.assertEqual(git(self.a, "log", "-1", "--format=%s").stdout.strip(), "unpushed")
            # LC-D76a r2: the reservation fenced SEQ-CL in the old path, so an old-style hold ON THE BRANCH is refused...
            git(self.b, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
            ok, msg = L.cas_commit(self.b, lambda: L.claim("SEQ-CL", "Claude-bob", "sess-bob/rec", root=self.b)[:2], "hold",
                                   paths=["leases/SEQ-CL.json"], worker="Claude-bob")
            self.assertFalse(ok, msg)
            self.assertIn(f"LEASE_HELD SEQ-CL by {L.FENCE_WORKER}", msg)
            # ...and a hold through the lease ref (lease.py claim SEQ-CL) blocks a reservation until it is released
            ok, msg = L.cas_lease(self.b, lambda: L.claim("SEQ-CL", "Claude-bob", "sess-bob/rec", root=self.b)[:2], "hold", worker="Claude-bob")
            self.assertTrue(ok, msg)
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec", "claude-opus-5-6", root=self.a)
            self.assertFalse(ok)
            self.assertIn("LEASE_HELD SEQ-CL by Claude-bob", msg)
            L.fetch_leases(self.b)
            with L.lease_dir(L.live_view(self.b)):                 # the hold keeps lastIssued
                self.assertEqual(S.next_free(self.b), 645)         # the holder's `next` skips the reserved A644

    def test_lost_race_renumbering_skips_reserved_numbers(self):
        with env(**GIT_ENV):
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec", "claude-opus-5-6", root=self.a)   # A644 reserved
            self.assertTrue(ok, msg)
            # bob, on a stale view, writes A644 by hand (the fallback case) and alice pushes her A644 first
            for repo, sess in ((self.a, "sess-alice/rec"), (self.b, "sess-bob/rec")):
                git(repo, "pull", "-q", "--ff-only", "origin", "atlas-coordination", check=False)
                name, body = "CL-LEAN-20261228-A644-r1.json", ledger_body(644, sess)
                with open(os.path.join(repo, "ledgers", name), "w") as f:
                    f.write(body)
                m = rj(os.path.join(repo, "ledgers", "MANIFEST.json"))
                m["order"].append({"file": name, "sha256": hashlib.sha256(body.encode()).hexdigest(), "driveId": "D"})
                wj(os.path.join(repo, "ledgers", "MANIFEST.json"), m)
                git(repo, "add", "-A")
                git(repo, "commit", "-q", "-m", "record")
            git(self.a, "push", "-q", "origin", "atlas-coordination")
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec2", "claude-opus-5-6", root=self.a)  # A645 reserved meanwhile
            self.assertIn("A645", msg)
            self.assertNotEqual(git(self.b, "pull", "-q", "--rebase", "origin", "atlas-coordination", check=False).returncode, 0)
            ok, msg = S.resolve(self.b, replay=False)
            self.assertTrue(ok, msg)
            self.assertIn("-A646-r1.json", msg)                    # 645 is reserved: the renumbered ledger takes 646


# --------------------------------------------------------------------------------------------- work queue

class QueueHeld(unittest.TestCase):
    def test_held_unit_is_listed_never_offered(self):
        data = Q.collect()
        got, _sk = Q.pick("Claude", "session_live/t", "claude-opus-5-6", data, n=3, at=T0)
        if not got:
            self.skipTest("nothing READY for Claude on the branch now")
        u = got[0]["id"]
        for sess in ("session_live/t", "session_live/other"):     # the same worker under any session
            held = dict(data, leases=dict(data["leases"], **{u: {"state": "HELD", "worker": "Claude", "session": sess,
                                                                   "expiresUtc": "2026-12-28T23:00:00Z", "token": 3}}))
            got2, sk = Q.pick("Claude", "session_live/t", "claude-opus-5-6", held, n=50, at=T0)
            self.assertNotIn(u, [x["id"] for x in got2])
            self.assertTrue(any(s.startswith(f"{u}: held by you") for s in sk), sk[:5])
            self.assertIn(u, Q.held_by_me("Claude", held, at=T0))

    def test_pushed_leases_win_over_a_stale_checkout(self):
        local = {"U1": {"state": "RELEASED", "token": 2, "fencing": 2}, "U2": {"state": "HELD", "token": 4, "fencing": 4},
                 "U3": {"state": "HELD", "token": 1, "fencing": 1}}
        pushed = {"U1": {"state": "HELD", "token": 3, "fencing": 3},        # a peer claimed it since our last pull
                  "U2": {"state": "RELEASED", "token": 4, "fencing": 4},    # released since our last pull
                  "U3": {"state": "HELD", "token": 0, "fencing": 0}}        # older than ours (a local claim not pushed)
        f = Q.fresh_leases(local, pushed)
        self.assertEqual((f["U1"]["state"], f["U2"]["state"], f["U3"]["token"]), ("HELD", "RELEASED", 1))

    def test_origin_leases_read_from_the_fetched_ref(self):
        base = tempfile.mkdtemp(prefix="lcd76-q-")
        try:
            bare, a, b = (os.path.join(base, x) for x in ("o.git", "a", "b"))
            git(base, "init", "-q", "--bare", "-b", "atlas-coordination", bare)
            git(base, "clone", "-q", bare, a)
            git(a, "checkout", "-q", "-b", "atlas-coordination")
            wj(os.path.join(a, "leases", "G001-LEAN-RECORD.json"), {"unit": "G001-LEAN-RECORD", "state": "RELEASED", "token": 1, "fencing": 1})
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "s")
            git(a, "push", "-q", "origin", "atlas-coordination")
            git(base, "clone", "-q", "-b", "atlas-coordination", bare, b)
            wj(os.path.join(a, "leases", "G001-LEAN-RECORD.json"), {"unit": "G001-LEAN-RECORD", "state": "HELD", "worker": "Claude-x", "token": 2, "fencing": 2})
            git(a, "commit", "-q", "-am", "claim")
            git(a, "push", "-q", "origin", "atlas-coordination")
            git(b, "fetch", "-q", "origin")
            self.assertEqual(L.load("G001-LEAN-RECORD", b)["state"], "RELEASED")       # the stale checkout
            self.assertEqual(Q.origin_leases(b)["G001-LEAN-RECORD"]["state"], "HELD")   # as pushed
            self.assertEqual(Q.behind_origin(b), 1)
        finally:
            shutil.rmtree(base, ignore_errors=True)


# --------------------------------------------------------------------------------------------- batch record

class BatchRecord(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = tempfile.mkdtemp(prefix="lcd76-reg-")
        shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(cls.d, "config", "workers"))
        with env(KF_NOW=T0):
            for name, sess in (("Claude-alice", "sess-alice"), ("Claude-bob", "sess-bob"), ("Claude-carol", "sess-carol"),
                               ("Claude-dave", "sess-dave"), ("Claude-rec", "sess-rec")):
                ok, msg = W.register(name, sess, ["claude-opus-5-6"], root=cls.d)
                assert ok, msg
        cls.ws = W.load_all(cls.d)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def entry(self, i, batch, author, reviewer):
        return {"id": f"PW-DISC-{i:016x}", "authorSession": author, "authorBatch": batch, "review": {"session": reviewer, "model": "m"}}

    def ledger(self, entries, recorder="sess-rec/record"):
        return {"workerName": "Claude", "recorderSession": recorder, "timestampUtc": T0, "batches": sorted({x["authorBatch"] for x in entries}),
                "leanCertified": entries}

    def test_each_batch_judged_on_its_own(self):
        ok = self.ledger([self.entry(1, "G901", "sess-alice/a", "sess-bob/r"), self.entry(2, "G901", "sess-alice/a", "sess-bob/r"),
                          self.entry(3, "G902", "sess-carol/a", "sess-dave/r"), self.entry(4, "G902", "sess-carol/a", "sess-dave/r")])
        self.assertEqual(atlas_state.lc_d74_errors("B.json", ok, (W, self.ws)), [])
        self.assertEqual(atlas_state.lc_d76_batch_errors("B.json", ok), [])
        # batch 1's reviewer authored batch 2: allowed (independence is per batch) ...
        cross = self.ledger([self.entry(1, "G901", "sess-alice/a", "sess-bob/r"), self.entry(3, "G902", "sess-bob/a", "sess-dave/r")])
        self.assertEqual(atlas_state.lc_d74_errors("B.json", cross, (W, self.ws)), [])
        # ... but the recorder must be independent of every role of every batch it records
        bad = self.ledger([self.entry(1, "G901", "sess-alice/a", "sess-bob/r"), self.entry(3, "G902", "sess-rec/a", "sess-dave/r")],
                          recorder="sess-rec/record")
        e = atlas_state.lc_d74_errors("B.json", bad, (W, self.ws))
        self.assertTrue(any("leanCertified:PW-DISC-0000000000000003" in x and "recorder" in x for x in e), e)
        self.assertFalse(any("PW-DISC-0000000000000001" in x for x in e), e)

    def test_batch_shape(self):
        three = self.ledger([self.entry(i, "G901", "sess-alice/a", "sess-bob/r") for i in (1, 2, 3)]
                            + [self.entry(4, "G902", "sess-carol/a", "sess-dave/r")])
        self.assertTrue(any("LC_D76_BATCH_SIZE" in x and "G901" in x for x in atlas_state.lc_d76_batch_errors("B.json", three)))
        unnamed = self.ledger([self.entry(1, "G901", "sess-alice/a", "sess-bob/r"), self.entry(3, "G902", "sess-carol/a", "sess-dave/r")])
        del unnamed["leanCertified"][1]["authorBatch"]
        self.assertTrue(any("LC_D76_BATCH_UNNAMED" in x for x in atlas_state.lc_d76_batch_errors("B.json", unnamed)))
        single = {"workerName": "Claude", "batch": "G903", "leanCertified": [{"id": "PW-DISC-1", "authorSession": "s"}]}
        self.assertEqual(atlas_state.lc_d76_batch_errors("S.json", single), [])   # the one-batch form is unchanged

    def test_every_branch_ledger_after_the_d74_prefix_passes(self):
        man = atlas_state.load_manifest()
        errs = []
        npre = atlas_state.d74_prefix(man["order"], errs)
        for e in man["order"][npre:]:
            self.assertEqual(atlas_state.lc_d76_batch_errors(e["file"], rj(os.path.join(ROOT, "ledgers", e["file"]))), [], e["file"])

    def test_batch_record_brief(self):
        t = Q._rt(os.path.join(ROOT, "runbooks", "templates", "lean-record-batch.txt"))
        for must in ("ledger_seq.py reserve CL", "authorBatch", "LC_D74_SAME_WORKER", "--done"):
            self.assertIn(must, t)
        self.assertNotIn("claim SEQ-CL", t)


if __name__ == "__main__":
    unittest.main()
