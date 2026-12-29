"""LC-D72 tests: the open multi-worker dossier system (registry, queue, leases, recording, hand-off, onboarding, gate).

Hermetic: no network (sockets refused), scratch files and throw-away git repositories only under tempfile (TMPDIR);
the branch is never written. Git races are simulated with a local bare repository and two clones."""
import contextlib, copy, hashlib, json, os, shutil, socket, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
os.environ.setdefault("KF_REGEN", "0")
os.environ.pop("KF_WORKER", None)  # tests pass the caller explicitly; a pusher's KF_WORKER must not leak in
import worker as W, lease as L, work_queue as Q, ledger_seq as S, atlas_state, ingest as I  # noqa: E402

T0 = "2026-12-28T10:00:00Z"
GIT_ENV = {"GIT_AUTHOR_NAME": "lc-d72-test", "GIT_AUTHOR_EMAIL": "test@invalid", "GIT_COMMITTER_NAME": "lc-d72-test",
           "GIT_COMMITTER_EMAIL": "test@invalid", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}


class NoNetwork(contextlib.ContextDecorator):
    def __enter__(self):
        self.orig = socket.socket

        def refuse(*a, **k):
            raise AssertionError("network access attempted")
        socket.socket = refuse
        return self

    def __exit__(self, *a):
        socket.socket = self.orig


@contextlib.contextmanager
def env(**kv):
    old = {k: os.environ.get(k) for k in kv}
    os.environ.update({k: v for k, v in kv.items()})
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


def wr(p, body):
    with open(p, "w", encoding="utf-8") as f:
        f.write(body)


def scratch():
    d = tempfile.mkdtemp(prefix="lcd72-")
    shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(d, "config", "workers"))
    return d


def reg(root, name, session, models=("claude-opus-5-6",)):
    with env(KF_NOW=T0):
        ok, msg = W.register(name, session, list(models), root=root)
    assert ok, msg
    return msg


def git(cwd, *a, check=True):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True, check=check, env=dict(os.environ, **GIT_ENV))


class Registry(unittest.TestCase):
    def setUp(self):
        self.d = scratch()

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    @NoNetwork()
    def test_register_and_check(self):
        self.assertIn("REGISTERED Claude-alice", reg(self.d, "Claude-alice", "sess-alice"))
        self.assertEqual(W.check(self.d), [])
        self.assertEqual(W.whois("sess-alice/author-g001", root=self.d)["name"], "Claude-alice")
        self.assertEqual(W.whois("Claude-alice/review-x", root=self.d)["name"], "Claude-alice")  # own name is a prefix
        self.assertEqual(W.whois("session_live/recorder-X", root=self.d)["name"], "Claude")       # legacy seed
        self.assertIsNone(W.whois("sess-alicex/y", root=self.d))
        idx = rj(os.path.join(self.d, "config", "WORKERS.json"))
        self.assertIn("Claude-alice", idx["workers"])

    def test_refusals(self):
        reg(self.d, "Claude-alice", "sess-alice")
        cases = [(("Claude-alice", "s2", ["claude-opus-5-6"]), "WORKER_EXISTS"), (("Claude", "s3", ["claude-opus-5-6"]), "WORKER_NAME"),
                 (("ChatGPT", "s4", ["claude-opus-5-6"]), "WORKER_NAME"), (("bob", "s5", ["claude-opus-5-6"]), "WORKER_NAME"),
                 (("Claude-bob", "s6", ["gpt-5"]), "WORKER_MODELS"), (("Claude-bob", "sess-alice", ["claude-opus-5-6"]), "WORKER_PREFIX_TAKEN"),
                 (("Claude-bob", "a/b", ["claude-opus-5-6"]), "WORKER_PREFIXES")]
        for args, code in cases:
            with env(KF_NOW=T0):
                ok, msg = W.register(*args, root=self.d)
            self.assertFalse(ok, args)
            self.assertIn(code, msg, args)

    def test_peer_edit_stale_index_and_personal_data(self):
        reg(self.d, "Claude-alice", "sess-alice")
        p = W.entry_path("Claude-alice", self.d)
        e = rj(p)
        e["lastWriter"] = "Claude-bob"
        wr(p, W.dump(e))
        errs = W.check(self.d)
        self.assertTrue(any(x.startswith("WORKER_PEER_EDIT") for x in errs), errs)
        self.assertTrue(any(x.startswith("WORKERS_STALE") for x in errs), errs)
        e["lastWriter"], e["note"] = "Claude-alice", "reach me at someone@example.com"
        wr(p, W.dump(e))
        W.build(self.d)
        self.assertTrue(any(x.startswith("WORKER_PERSONAL_DATA") for x in W.check(self.d)))

    def test_legacy_seeds_present_and_branch_clean(self):
        self.assertEqual(W.check(ROOT), [])
        os.remove(W.entry_path("ChatGPT", self.d))
        W.build(self.d)
        self.assertTrue(any(x.startswith("WORKER_LEGACY_MISSING") for x in W.check(self.d)))


class Leases(unittest.TestCase):
    def setUp(self):
        self.d = scratch()
        reg(self.d, "Claude-alice", "sess-alice")
        reg(self.d, "Claude-bob", "sess-bob", ("claude-sonnet-5-6",))

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    @NoNetwork()
    def test_stale_takeover_fencing_and_handoff(self):
        u, d = "ADHOC-TAKEOVER", self.d
        ok, msg, t1 = L.claim(u, "Claude-alice", "sess-alice/author", "claude-opus-5-6", 10, root=d, at=T0)
        self.assertTrue(ok, msg)
        os.makedirs(os.path.join(d, "wip", "G900", "r1"))
        wr(os.path.join(d, "wip", "G900", "r1", "HANDOFF.json"), '{"status": "IN_PROGRESS"}\n')
        ok, msg = L.handoff(u, "Claude-alice", t1, ["wip/G900/r1"], ["P.json:DRIVE1:" + "a" * 64], "half done", root=d, at="2026-12-28T10:02:00Z")
        self.assertTrue(ok, msg)
        ok, msg, _ = L.claim(u, "Claude-bob", "sess-bob/author", "claude-sonnet-5-6", 30, root=d, at="2026-12-28T10:05:00Z")
        self.assertFalse(ok)
        self.assertIn("LEASE_HELD", msg)
        ok, msg, t2 = L.claim(u, "Claude-bob", "sess-bob/author", "claude-sonnet-5-6", 30, root=d, at="2026-12-28T10:11:00Z")
        self.assertTrue(ok, msg)
        self.assertIn("took over", msg)
        self.assertEqual(t2, t1 + 1)
        cur = L.load(u, d)
        self.assertEqual(cur["history"][-1]["end"], "EXPIRED_TAKEN_OVER")
        self.assertEqual(cur["handoff"]["branchPaths"][0]["path"], "wip/G900/r1/HANDOFF.json")   # resume from alice's files
        self.assertEqual(cur["handoff"]["driveFiles"][0]["driveId"], "DRIVE1")
        self.assertIn("held by Claude-bob", L.heartbeat(u, "Claude-alice", t1, root=d, at="2026-12-28T10:12:00Z")[1])
        self.assertIn("STALE_FENCING_TOKEN", L.heartbeat(u, "Claude-bob", t1, root=d, at="2026-12-28T10:12:00Z")[1])
        self.assertFalse(L.verify(u, "Claude-alice", t1, root=d, at="2026-12-28T10:12:00Z")[0])
        self.assertTrue(L.verify(u, "Claude-bob", t2, root=d, at="2026-12-28T10:12:00Z")[0])
        self.assertEqual(L.check(d), [])
        # r2: no brittle pin - resuming in the same r<N> and changing the file is fine; integrity comes from the READY
        # hand-off's own declared payload hashes, and a lease that is not DONE needs its files to exist
        wr(os.path.join(d, "wip", "G900", "r1", "P.json"), '{"x": 1}\n')
        wr(os.path.join(d, "wip", "G900", "r1", "HANDOFF.json"), json.dumps({"status": "READY", "payloads": [
            {"id": "P", "file": "P.json", "branchPath": "wip/G900/r1/P.json", "sha256": hashlib.sha256(b'{"x": 1}\n').hexdigest()}]}) + "\n")
        self.assertEqual(L.check(d), [])
        wr(os.path.join(d, "wip", "G900", "r1", "P.json"), '{"x": 2}\n')
        self.assertTrue(any(x.startswith("WIP_PAYLOAD_HASH") for x in L.check(d)), L.check(d))
        wr(os.path.join(d, "wip", "G900", "r1", "P.json"), '{"x": 1}\n')
        os.rename(os.path.join(d, "wip", "G900", "r1", "HANDOFF.json"), os.path.join(d, "wip", "G900", "r1", "H.bak"))
        self.assertTrue(any(x.startswith("HANDOFF_MISSING") for x in L.check(d)))
        self.assertTrue(L.release(u, "Claude-bob", t2, done=True, root=d, at="2026-12-28T10:20:00Z")[0])
        self.assertEqual(L.check(d), [])  # a DONE lease does not need its hand-off files any more
        ok, msg, _ = L.claim(u, "Claude-alice", "sess-alice/author", "claude-opus-5-6", 10, root=d, at="2026-12-28T10:30:00Z")
        self.assertIn("UNIT_DONE", msg)
        snap = L.snapshot(d, "2026-12-28T10:30:00Z")
        self.assertEqual((snap["done"], snap["takeovers"]), (1, 1))

    def test_claim_refusals(self):
        d = self.d
        self.assertIn("UNREGISTERED_WORKER", L.claim("ADHOC-X", "Claude-zed", "z", root=d, at=T0)[1])
        self.assertIn("SESSION_NOT_YOURS", L.claim("ADHOC-X", "Claude-alice", "sess-bob/x", root=d, at=T0)[1])
        self.assertIn("MODEL_NOT_LISTED", L.claim("ADHOC-X", "Claude-alice", "sess-alice/x", "claude-sonnet-5-6", root=d, at=T0)[1])
        self.assertIn("BAD_TTL", L.claim("ADHOC-X", "Claude-alice", "sess-alice/x", ttl=999, root=d, at=T0)[1])
        self.assertIn("NOT_CLAUDE", L.claim("ADHOC-X", "ChatGPT", "x", root=d, at=T0)[1])
        self.assertIn("BAD_UNIT", L.claim("adhoc x", "Claude-alice", "sess-alice/x", root=d, at=T0)[1])

    def test_lease_race_over_git(self):
        """Two workers claim the same unit; the push that loses fails cleanly and re-reads; nothing is force-pushed."""
        base = tempfile.mkdtemp(prefix="lcd72git-")
        try:
            bare, a, b = (os.path.join(base, x) for x in ("origin.git", "a", "b"))
            git(base, "init", "-q", "--bare", "-b", "atlas-coordination", bare)
            git(base, "clone", "-q", bare, a)
            git(a, "checkout", "-q", "-b", "atlas-coordination")
            shutil.copytree(os.path.join(self.d, "config"), os.path.join(a, "config"))
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "seed")
            git(a, "push", "-q", "origin", "atlas-coordination")
            git(base, "clone", "-q", "-b", "atlas-coordination", bare, b)
            first = git(a, "rev-parse", "HEAD").stdout.strip()
            u = "ADHOC-RACE"
            won = {}

            def alice_wins(n):  # runs inside bob's attempt, after bob committed and before bob pushes
                if n == 1:
                    won["a"] = L.cas_commit(a, lambda: L.claim(u, "Claude-alice", "sess-alice/w", root=a, at=T0)[:2], "alice claims", [f"leases/{u}.json"])
            with env(**GIT_ENV, KF_REGEN="0"), NoNetwork():
                res = L.cas_commit(b, lambda: L.claim(u, "Claude-bob", "sess-bob/w", root=b, at=T0)[:2], "bob claims", [f"leases/{u}.json"], hook=alice_wins)
            self.assertTrue(won["a"][0], won)
            self.assertFalse(res[0], res)
            self.assertIn("LEASE_HELD", res[1])
            git(b, "fetch", "-q", "origin")
            up = json.loads(git(b, "show", f"origin/atlas-coordination:leases/{u}.json").stdout)
            self.assertEqual((up["worker"], up["token"]), ("Claude-alice", 1))
            self.assertEqual(git(b, "rev-parse", "HEAD").stdout, git(b, "rev-parse", "origin/atlas-coordination").stdout)  # no stray commit
            self.assertEqual(git(b, "merge-base", "--is-ancestor", first, "origin/atlas-coordination", check=False).returncode, 0)
            self.assertEqual(git(b, "status", "--porcelain").stdout.strip(), "")
        finally:
            shutil.rmtree(base, ignore_errors=True)


def wq_data(workers, **over):
    d = {"lean": [], "depth": [], "queue": [], "scopes": [], "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
         "evidence": {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}, "leases": {}, "workers": workers,
         "latestLedger": None}
    d.update(over)
    return d


class Eligibility(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = scratch()
        reg(cls.d, "Claude-alice", "sess-alice")
        reg(cls.d, "Claude-bob", "sess-bob", ("claude-sonnet-5-6", "claude-opus-5-6"))
        # LC-D74: independence is by worker identity, so every independent role below comes from its own worker
        reg(cls.d, "Claude-carol", "sess-carol", ("claude-opus-5-6",))
        reg(cls.d, "Claude-dave", "sess-dave", ("claude-sonnet-5-6", "claude-opus-5-6"))
        reg(cls.d, "Claude-erin", "sess-erin", ("claude-opus-5-6",))
        cls.workers = W.load_all(cls.d)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def depth(self, audits=(), reviews=(), revs=(1,)):
        ev = {"handoffs": [{"batch": "D900", "rev": r, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [], "path": "x"} for r in revs],
              "audits": list(audits), "depthReviews": list(reviews), "leanReviews": []}
        sc = [{"tag": "LC_DTEST", "decision": "x", "batches": [{"batch": "D900", "codes": ["11-1111.00", "22-2222.00"], "titles": ["A", "B"], "order": 1}]}]
        return wq_data(self.workers, scopes=sc, evidence=ev)

    def units(self, data):
        return {u["id"]: u for u in Q.derive(data)[0] if u["batch"] == "D900"}

    def elig(self, data, uid, session, model="claude-opus-5-6", worker="Claude-bob"):
        return Q.check_eligible(self.units(data)[uid], worker, session, model, data)

    def test_depth_pipeline_and_roles(self):
        # LC-D74: author alice, attacker carol, review keys bob and dave, recorder erin (five workers)
        aud = {"batch": "D900", "k": 1, "rev": 1, "verdict": "FIT", "session": "sess-carol/attack", "critical": False, "path": "a"}
        self.assertIn("D900-DEPTH-AUTHOR", self.units(self.depth(revs=())))
        self.assertIn("D900-DEPTH-ATTACK-A1", self.units(self.depth()))
        data = self.depth([aud])
        self.assertEqual(sorted(self.units(data)), ["D900-DEPTH-REVIEW-KEY1", "D900-DEPTH-REVIEW-KEY2"])
        self.assertIn("ROLE_CONFLICT", self.elig(data, "D900-DEPTH-REVIEW-KEY1", "sess-alice/author")[1])   # author never reviews
        self.assertIn("ROLE_CONFLICT", self.elig(data, "D900-DEPTH-REVIEW-KEY1", "sess-carol/attack")[1])   # attacker never reviews
        self.assertIn("ROLE_CONFLICT", self.elig(data, "D900-DEPTH-REVIEW-KEY1", "sess-carol/review1", worker="Claude-carol")[1])  # LC-D74: nor under a new label
        self.assertTrue(self.elig(data, "D900-DEPTH-REVIEW-KEY1", "sess-bob/review1")[0])
        r1 = {"batch": "D900", "rev": 1, "result": "PASS", "session": "sess-bob/review1", "model": "claude-opus-5-6", "delta": False, "critical": False, "path": "r1"}
        data = self.depth([aud], [r1])
        self.assertEqual(sorted(self.units(data)), ["D900-DEPTH-REVIEW-KEY2"])
        self.assertIn("SAME_MODEL", self.elig(data, "D900-DEPTH-REVIEW-KEY2", "sess-dave/review2", "claude-opus-5-6", "Claude-dave")[1])
        self.assertTrue(self.elig(data, "D900-DEPTH-REVIEW-KEY2", "sess-dave/review2", "claude-sonnet-5-6", "Claude-dave")[0])
        self.assertIn("BOTH_KEYS", self.elig(data, "D900-DEPTH-REVIEW-KEY2", "sess-bob/review2", "claude-sonnet-5-6")[1])   # LC-D74: same worker
        data["leases"] = {"D900-DEPTH-REVIEW-KEY1": {"state": "DONE", "history": [{"session": "sess-bob/review1", "model": "claude-opus-5-6", "token": 1, "end": "DONE"}]}}
        self.assertIn("BOTH_KEYS", self.elig(data, "D900-DEPTH-REVIEW-KEY2", "sess-bob/review1", "claude-sonnet-5-6")[1])
        r2 = dict(r1, session="sess-dave/review2", model="claude-sonnet-5-6", path="r2")
        data = self.depth([aud], [r1, r2])
        self.assertEqual(sorted(self.units(data)), ["D900-DEPTH-RECORD"])
        for s, w in (("sess-alice/author", "Claude-alice"), ("sess-carol/attack", "Claude-carol"), ("sess-bob/review1", "Claude-bob"),
                     ("sess-bob/recorder", "Claude-bob"), ("sess-dave/recorder", "Claude-dave")):
            self.assertIn("ROLE_CONFLICT", self.elig(data, "D900-DEPTH-RECORD", s, worker=w)[1], s)
        self.assertTrue(self.elig(data, "D900-DEPTH-RECORD", "sess-erin/recorder", worker="Claude-erin")[0])
        held = dict(r2, result="HOLD")
        self.assertEqual(sorted(self.units(self.depth([aud], [r1, held]))), ["D900-DEPTH-REPAIR-R2"])
        data = self.depth([aud], [r1, held], revs=(1, 2))
        us = self.units(data)
        self.assertEqual(sorted(us), ["D900-DEPTH-DELTA-KEY1-R2", "D900-DEPTH-DELTA-KEY2-R2"])
        self.assertIn("SAME_REVIEWER_ONLY", self.elig(data, "D900-DEPTH-DELTA-KEY2-R2", "sess-dave/review9", "claude-sonnet-5-6", "Claude-dave")[1])
        self.assertTrue(self.elig(data, "D900-DEPTH-DELTA-KEY2-R2", "sess-dave/review2", "claude-sonnet-5-6", "Claude-dave")[0])
        five = [dict(held, rev=r, path=f"h{r}") for r in range(1, 6)]
        self.assertEqual(self.units(self.depth([aud], five, revs=(1, 2, 3, 4, 5)))["D900-DEPTH-OWNER"]["status"], "OWNER_BLOCKED")
        crit = dict(aud, critical=True)
        self.assertEqual(self.units(self.depth([crit]))["D900-DEPTH-OWNER"]["status"], "OWNER_BLOCKED")
        nf = dict(aud, verdict="NOT_FIT")
        self.assertIn("D900-DEPTH-REPAIR-R2", self.units(self.depth([nf])))
        data = self.depth([nf], revs=(1, 2))
        self.assertIn("D900-DEPTH-ATTACK-A2", self.units(data))
        self.assertIn("ROLE_CONFLICT", self.elig(data, "D900-DEPTH-ATTACK-A2", "sess-carol/attack", worker="Claude-carol")[1])  # one round per attacker

    def test_lean_and_worker_kinds(self):
        q = [{"id": "PW-DISC-" + c * 16, "title": c, "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": i,
              "proposedBatch": None, "sectors": [], "anchors": []} for i, c in enumerate("ab", 1)]
        q.append({"id": "PW-DISC-" + "c" * 16, "title": "Plastic surgeon", "method": "NEEDS_REVIEW", "needsDossier": False,
                  "priorityRank": 9, "proposedBatch": None, "sectors": [], "anchors": []})
        data = wq_data(self.workers, queue=q)
        us = {u["id"]: u for u in Q.derive(data)[0]}
        self.assertEqual(us["G001-LEAN-AUTHOR"]["status"], "READY")
        self.assertEqual(us["GALIAS-" + "C" * 16]["status"], "OWNER_BLOCKED")
        self.assertIn("OWNER_BLOCKED", Q.check_eligible(us["GALIAS-" + "C" * 16], "Claude-bob", "s", None, data)[1])
        self.assertIn("NOT_CLAUDE", Q.check_eligible(us["G001-LEAN-AUTHOR"], "ChatGPT", "x", None, data)[1])
        self.assertIn("UNREGISTERED", Q.check_eligible(us["G001-LEAN-AUTHOR"], "Claude-zed", "x", None, data)[1])
        sha = "f" * 64
        data["evidence"]["handoffs"] = [{"batch": "G001", "rev": 1, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                                         "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [{"id": q[0]["id"], "sha256": sha}, {"id": q[1]["id"], "sha256": sha[:-1] + "e"}], "path": "x"}]
        us = {u["id"]: u for u in Q.derive(data)[0]}
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(us["G001-LEAN-REVIEW-R1"], "Claude-alice", "sess-alice/author", None, data)[1])
        self.assertTrue(Q.check_eligible(us["G001-LEAN-REVIEW-R1"], "Claude-bob", "sess-bob/rev", "claude-sonnet-5-6", data)[0])
        data["evidence"]["leanReviews"] = [{"sha256": sha, "result": "HOLD", "session": "sess-bob/rev", "model": "claude-sonnet-5-6", "path": "r"}]
        self.assertIn("G001-LEAN-REPAIR-R2", {u["id"] for u in Q.derive(data)[0]})
        # the WIP cap: with one batch open and a live AUTHOR lease elsewhere, no new authoring is offered past 2 x workers
        cap = Q.wip_cap(self.workers)   # grows with every worker registered on the branch: size the queue past it (LC-D72 r3)
        q2 = q[:2] + [dict(q[0], id=f"PW-DISC-{i:016x}", title=f"t{i}", priorityRank=10 + i) for i in range(2 * cap + 4)]
        data = wq_data(self.workers, queue=q2)
        at = "2026-12-28T10:00:00Z"
        self.assertEqual(cap, 2 * len(Q.active_claude(self.workers)))
        leases = {f"G{n:03d}-LEAN-AUTHOR": {"state": "HELD", "worker": "Claude-alice", "session": f"sess-alice/a{n}", "expiresUtc": "2026-12-28T12:00:00Z", "token": 1}
                  for n in range(1, cap + 1)}
        data["leases"] = leases
        got, skipped = Q.pick("Claude-bob", "sess-bob/a", "claude-sonnet-5-6", data, at=at)
        self.assertEqual(got, [])
        self.assertTrue(any("WIP cap" in s for s in skipped), skipped)


class Recording(unittest.TestCase):
    def ledger(self, n, who, date="20261228"):
        name = f"CL-LEAN-{date}-A{n}-r1.json"
        body = json.dumps({"admissionId": name[:-5], "ledgerSequence": f"A{n}", "recorderSession": who, "timestampUtc": T0}, indent=1) + "\n"
        return name, body

    def write(self, repo, name, body):
        wr(os.path.join(repo, "ledgers", name), body)
        m = rj(os.path.join(repo, "ledgers", "MANIFEST.json"))
        m["order"].append({"file": name, "sha256": hashlib.sha256(body.encode()).hexdigest(), "driveId": "D-" + name})
        wr(os.path.join(repo, "ledgers", "MANIFEST.json"), json.dumps(m, indent=1) + "\n")
        git(repo, "add", "-A")
        git(repo, "commit", "-q", "-m", "record " + name)

    def race(self, date_b):
        base = tempfile.mkdtemp(prefix="lcd72rec-")
        try:
            bare, a, b = (os.path.join(base, x) for x in ("origin.git", "a", "b"))
            git(base, "init", "-q", "--bare", "-b", "atlas-coordination", bare)
            git(base, "clone", "-q", bare, a)
            git(a, "checkout", "-q", "-b", "atlas-coordination")
            os.makedirs(os.path.join(a, "ledgers"))
            n0, b0 = self.ledger(643, "sess-x")
            wr(os.path.join(a, "ledgers", n0), b0)
            wr(os.path.join(a, "ledgers", "MANIFEST.json"), json.dumps({"order": [
                {"file": n0, "sha256": hashlib.sha256(b0.encode()).hexdigest(), "driveId": "D0"}]}, indent=1) + "\n")
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "seed")
            git(a, "push", "-q", "origin", "atlas-coordination")
            git(base, "clone", "-q", "-b", "atlas-coordination", bare, b)
            with NoNetwork():
                self.assertEqual(S.next_free(a), 644)
                self.assertEqual(S.next_free(b), 644)            # both read 644 at once (no mutex held: the fallback case)
            na, ba = self.ledger(644, "sess-alice/rec")
            nb, bb = self.ledger(644, "sess-bob/rec", date_b)
            self.write(a, na, ba)
            self.write(b, nb, bb)
            git(a, "push", "-q", "origin", "atlas-coordination")
            won = git(a, "rev-parse", "HEAD").stdout.strip()
            self.assertNotEqual(git(b, "push", "-q", "origin", "atlas-coordination", check=False).returncode, 0)  # lost the race
            self.assertNotEqual(git(b, "pull", "-q", "--rebase", "origin", "atlas-coordination", check=False).returncode, 0)
            with NoNetwork():
                ok, msg = S.resolve(b, replay=False)
            self.assertTrue(ok, msg)
            self.assertIn("RENUMBERED", msg)
            git(b, "-c", "core.editor=true", "rebase", "--continue")
            git(b, "push", "-q", "origin", "atlas-coordination")
            git(b, "fetch", "-q", "origin")
            self.assertEqual(git(b, "merge-base", "--is-ancestor", won, "origin/atlas-coordination", check=False).returncode, 0)  # never rewritten
            m = json.loads(git(b, "show", "origin/atlas-coordination:ledgers/MANIFEST.json").stdout)
            files = [e["file"] for e in m["order"]]
            self.assertEqual(files[:2], [n0, na])
            self.assertTrue(files[2].endswith("-A645-r1.json") and files[2].startswith(f"CL-LEAN-{date_b}"), files)
            d = json.loads(git(b, "show", f"origin/atlas-coordination:ledgers/{files[2]}").stdout)
            self.assertEqual((d["admissionId"], d["ledgerSequence"], d["renumbered"]["from"]), (files[2][:-5], "A645", nb))
            self.assertEqual(json.loads(git(b, "show", f"origin/atlas-coordination:ledgers/{na}").stdout)["recorderSession"], "sess-alice/rec")
            for e in m["order"]:
                body = git(b, "show", f"origin/atlas-coordination:ledgers/{e['file']}").stdout
                self.assertEqual(hashlib.sha256(body.encode()).hexdigest(), e["sha256"])
            self.assertEqual([x.split()[1] for x in S.reupload_pending(b)], [files[2]])   # r1 backlog: tracked until re-uploaded
            self.assertTrue(m["order"][2]["driveReuploadNeeded"])
        finally:
            shutil.rmtree(base, ignore_errors=True)

    def test_two_recorders_same_file_name(self):
        with env(**GIT_ENV):
            self.race("20261228")

    def test_two_recorders_same_number_other_date(self):
        with env(**GIT_ENV):
            self.race("20261229")

    def test_next_needs_the_recorder_mutex(self):
        d = scratch()
        try:
            reg(d, "Claude-alice", "sess-alice")
            with env(KF_NOW=T0):
                ok, _m, tok = L.claim("SEQ-CL", "Claude-alice", "sess-alice/rec", root=d, at=T0)
                self.assertTrue(ok)
                self.assertTrue(L.verify("SEQ-CL", "Claude-alice", tok, root=d, at=T0)[0])
                self.assertIn("LEASE_HELD", L.claim("SEQ-CL", "Claude", "session_live/rec", root=d, at=T0)[1])
        finally:
            shutil.rmtree(d, ignore_errors=True)
        r = subprocess.run([sys.executable, "tools/ledger_seq.py", "next", "CL", "--worker", "Claude", "--token", "1"], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 1)
        self.assertIn("SEQ_LEASE_REQUIRED", r.stdout)


class Onboarding(unittest.TestCase):
    # LC-D76 r3 (worker report, urgent): these used to need a FREE unit in the LIVE queue (Q.collect() / work_queue.py next
    # on the checkout): once every unit was leased and the open-batch cap reached, they failed in every worker's prepush
    # and no push could land (a branch-wide deadlock). They now judge the branch's queue with no leases and no cap (the
    # brief and the CLI are what is tested, not who holds what right now), fall back to a fixture unit when the queue
    # itself is empty, and test_fully_leased_at_cap_queue checks the fully leased, at-cap case itself.

    @staticmethod
    def free_view(data):
        """The branch's queue data with every unit free (no leases)."""
        return dict(data, leases={})

    @NoNetwork()
    def test_next_output_on_the_branch(self):
        data = self.free_view(Q.collect())
        real = Q.wip_cap
        Q.wip_cap = lambda _ws: 10 ** 6                       # the open-batch cap is live state too
        try:
            got, _sk = Q.pick("Claude", "session_live/author-g", "claude-opus-5-6", data, at="2026-12-28T00:00:00Z")
        finally:
            Q.wip_cap = real
        if not got:                                            # the queue itself is finished: a fixture unit
            lean = [{"id": "PW-DISC-" + "a" * 16, "title": "a", "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": 1,
                     "proposedBatch": None, "sectors": [], "anchors": []}]
            data = dict(data, queue=lean, scopes=[], onetLane=[], ingestQueue=[], evidence={"handoffs": [], "audits": [],
                                                                                             "depthReviews": [], "leanReviews": []})
            got, _sk = Q.pick("Claude", "session_live/author-g", "claude-opus-5-6", data, at="2026-12-28T00:00:00Z")
        self.assertTrue(got)
        u = got[0]
        text = Q.brief(u, "Claude", "session_live/author-g", "claude-opus-5-6", data)
        for must in (f"python3 tools/lease.py claim {u['id']} --worker Claude --session session_live/author-g", "lease.py handoff",
                     "tools/sync_push.sh", f"lease.py release {u['id']}", "never force-push", "live session", "wip/"):
            self.assertIn(must, text)
        self.assertNotIn("{{", text)

    def test_cli_next_and_unregistered(self):
        r = subprocess.run([sys.executable, "tools/work_queue.py", "next", "--worker", "Claude", "--session", "session_live/t"], cwd=ROOT, capture_output=True, text=True)
        # NEXT when a unit is free, NOTHING_ELIGIBLE (exit 3) when every unit is leased or the cap is reached: both are
        # correct answers on a live branch, never a crash
        self.assertIn(r.returncode, (0, 3), r.stdout[-500:] + r.stderr[-500:])
        self.assertTrue(r.stdout.startswith("NEXT ") if r.returncode == 0 else "NOTHING_ELIGIBLE for Claude" in r.stdout, r.stdout[:300])
        r = subprocess.run([sys.executable, "tools/work_queue.py", "next", "--worker", "Claude-nobody"], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 1)
        self.assertIn("UNREGISTERED_WORKER", r.stdout)

    def test_fully_leased_at_cap_queue(self):
        """The deadlock case: every unit of the branch's queue leased by someone else and the open-batch cap reached.
        next answers NOTHING_ELIGIBLE (never an error), and the brief of a unit still renders."""
        data = Q.collect()
        units = Q.derive(data)[0]
        lz = {u["id"]: {"state": "HELD", "worker": "Claude-someone-else", "session": "sess-x/y", "model": "claude-opus-5-6",
                        "expiresUtc": "2999-01-01T00:00:00Z", "token": 1, "role": u["role"]} for u in units}
        real_inel, real_cap = Q.holder_ineligible, Q.wip_cap
        Q.holder_ineligible = lambda *_a: False
        Q.wip_cap = lambda _ws: 0
        try:
            got, skipped = Q.pick("Claude", "session_live/t", "claude-opus-5-6", dict(data, leases=lz), at="2026-12-28T00:00:00Z")
        finally:
            Q.holder_ineligible, Q.wip_cap = real_inel, real_cap
        self.assertEqual(got, [])
        if units:   # review r3 backlog: the old assert ended in "or x" (always true); every skip names the lease or the cap
            self.assertTrue(skipped)
            bad = [x for x in skipped if "leased by Claude-someone-else" not in x and "WIP cap" not in x]
            self.assertEqual(bad, [], bad[:3])
            text = Q.brief(units[0], "Claude", "session_live/t", "claude-opus-5-6", data)
            self.assertIn(units[0]["id"], text)

    def test_queue_file_current_and_deterministic(self):
        want = json.dumps(Q.doc(Q.collect()), indent=1, ensure_ascii=False) + "\n"
        self.assertEqual(Q._rt(os.path.join(ROOT, *Q.OUT)), want)
        self.assertEqual(json.dumps(Q.doc(Q.collect()), indent=1, ensure_ascii=False) + "\n", want)
        for name in set(Q.TEMPLATE_OF.values()) | {"_common.txt"}:
            self.assertTrue(os.path.exists(os.path.join(ROOT, "runbooks", "templates", name)), name)
        self.assertTrue(os.path.exists(os.path.join(ROOT, "runbooks", "JOIN.md")))


class Gate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = scratch()
        reg(cls.d, "Claude-alice", "sess-alice")
        cls.reg = (W, W.load_all(cls.d))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def errs(self, d, name="CL-LEAN-20261228-A700-r1.json", seen=None):
        return atlas_state.lc_d72_errors(name, d, seen or {}, self.reg)

    def test_rules(self):
        ok = {"workerName": "Claude", "timestampUtc": T0, "recorderSession": "sess-alice/rec",
              "leanCertified": [{"authorSession": "session_live/a", "review": {"session": "sess-alice/rev"}}]}
        self.assertEqual(self.errs(ok), [])
        bad = copy.deepcopy(ok)
        bad["leanCertified"][0]["review"]["session"] = "stranger/rev"
        self.assertTrue(any(e.startswith("LC_D72_UNREGISTERED_SESSION") for e in self.errs(bad)))
        self.assertTrue(any(e.startswith("LC_D72_BACKDATED") for e in self.errs(dict(ok, timestampUtc="2026-12-26T00:00:00Z"))))
        self.assertTrue(any(e.startswith("LC_D72_NO_TIMESTAMP") for e in self.errs(dict(ok, timestampUtc=""))))
        self.assertTrue(any(e.startswith("LC_D72_NO_RECORDER") for e in self.errs({k: v for k, v in ok.items() if k != "recorderSession"})))
        self.assertTrue(any(e.startswith("LC_D72_SEQ_DUPLICATE") for e in self.errs(ok, seen={("CL", 700): "CL-ADMIT-20261227-A700-r1.json"})))
        self.assertTrue(any(e.startswith("LC_D72_NOT_ACTIVE") for e in self.errs(dict(ok, timestampUtc="2026-12-28T09:00:00Z"))))  # before alice registered
        self.assertEqual(self.errs({"workerName": "ChatGPT", "timestampUtc": T0}, "CG-ADMIT-20261228-A050-r1.json"), [])
        self.assertTrue(any(e.startswith("LC_D72_UNREGISTERED_WORKER") for e in self.errs({"workerName": "Mystery", "timestampUtc": T0})))

    def test_branch_prefix_pinned_and_clean(self):
        man = rj(os.path.join(ROOT, "ledgers", "MANIFEST.json"))
        errs = []
        n = atlas_state.d72_prefix(man["order"], errs)
        self.assertEqual(errs, [])
        self.assertGreaterEqual(n, 668)
        pin = rj(os.path.join(ROOT, *atlas_state.LC_D72_PREFIX))
        self.assertEqual(pin["entries"][667][0], "CL-ADMIT-20261225-A643-r1.json")
        bad = copy.deepcopy(man["order"])
        bad[100]["sha256"] = "0" * 64
        e2 = []
        self.assertEqual(atlas_state.d72_prefix(bad, e2), 100)
        self.assertTrue(e2 and e2[0].startswith("D72_PREFIX_MISMATCH"))

# ------------------------------------------------------------------------------------------ LC-D72 r2 (review round 1)

def git_fixture(seed_dir):
    """bare origin + clone `a` on atlas-coordination seeded with config/ from seed_dir; returns (base, bare, a)."""
    base = tempfile.mkdtemp(prefix="lcd72r2-")
    bare, a = os.path.join(base, "origin.git"), os.path.join(base, "a")
    git(base, "init", "-q", "--bare", "-b", "atlas-coordination", bare)
    git(base, "clone", "-q", bare, a)
    git(a, "checkout", "-q", "-b", "atlas-coordination")
    shutil.copytree(os.path.join(seed_dir, "config"), os.path.join(a, "config"))
    git(a, "add", "-A")
    git(a, "commit", "-q", "-m", "seed")
    git(a, "push", "-q", "origin", "atlas-coordination")
    return base, bare, a


class SeqMutexNeverBricked(unittest.TestCase):
    """CRITICAL SEQ_MUTEX_BRICKED: release --done on SEQ-CL must never stop later recorders."""
    def setUp(self):
        self.d = scratch()
        reg(self.d, "Claude-alice", "sess-alice")
        reg(self.d, "Claude-bob", "sess-bob", ("claude-sonnet-5-6",))

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    @NoNetwork()
    def test_reviewer_case_release_done_then_claim_again(self):
        d = self.d
        ok, msg, t1 = L.claim("SEQ-CL", "Claude-alice", "sess-alice/rec", root=d, at=T0)
        self.assertTrue(ok, msg)
        ok, msg = L.release("SEQ-CL", "Claude-alice", t1, done=True, root=d, at="2026-12-28T10:05:00Z")   # the old template
        self.assertTrue(ok, msg)
        self.assertIn("--done ignored", msg)
        self.assertEqual(L.load("SEQ-CL", d)["state"], "RELEASED")
        ok, msg, t2 = L.claim("SEQ-CL", "Claude-bob", "sess-bob/rec", root=d, at="2026-12-28T10:06:00Z")
        self.assertTrue(ok, msg)
        self.assertNotIn("UNIT_DONE", msg)
        self.assertEqual(t2, t1 + 1)
        self.assertEqual(L.check(d), [])
        # expiry: the mutex can always be taken over after its TTL
        ok, msg, t3 = L.claim("SEQ-CL", "Claude-alice", "sess-alice/rec", root=d, at="2026-12-28T12:07:00Z")
        self.assertTrue(ok and "took over" in msg, msg)
        self.assertTrue(L.verify("SEQ-CL", "Claude-alice", t3, root=d, at="2026-12-28T12:08:00Z")[0])
        # a SEQ-* lease left DONE by an older tool: --check reports it and the next claim repairs it
        cur = L.load("SEQ-CL", d)
        cur["state"] = "DONE"
        L.save(cur, d)
        self.assertTrue(any(x.startswith("LEASE_MUTEX_DONE") for x in L.check(d)))
        ok, msg, t4 = L.claim("SEQ-CL", "Claude-bob", "sess-bob/rec", root=d, at="2026-12-28T12:09:00Z")
        self.assertTrue(ok, msg)
        self.assertIn("repaired", msg)
        self.assertEqual(t4, t3 + 1)
        self.assertEqual(L.check(d), [])
        # an ordinary unit still becomes DONE and is never claimed again
        ok, _m, tk = L.claim("ADHOC-W", "Claude-bob", "sess-bob/w", root=d, at=T0)
        L.release("ADHOC-W", "Claude-bob", tk, done=True, root=d, at=T0)
        self.assertIn("UNIT_DONE", L.claim("ADHOC-W", "Claude-alice", "sess-alice/w", root=d, at=T0)[1])

    def test_cli_release_done_on_seq(self):
        e = dict(os.environ, KF_ROOT=self.d, KF_NOW=T0, KF_REGEN="0")
        e.pop("KF_WORKER", None)
        run = lambda *a: subprocess.run([sys.executable, os.path.join(ROOT, "tools", "lease.py"), *a], capture_output=True, text=True, env=e)  # noqa: E731
        r = run("claim", "SEQ-CL", "--worker", "Claude-alice", "--session", "sess-alice/rec", "--no-push")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = run("release", "SEQ-CL", "--worker", "Claude-alice", "--token", "1", "--done", "--no-push")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = run("claim", "SEQ-CL", "--worker", "Claude-bob", "--session", "sess-bob/rec", "--no-push")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("token 2", r.stdout)

    def test_templates_never_release_the_mutex_done(self):
        texts = [Q._rt(os.path.join(ROOT, "runbooks", "templates", n)) for n in sorted(os.listdir(os.path.join(ROOT, "runbooks", "templates")))]
        texts.append(Q._rt(os.path.join(ROOT, "runbooks", "JOIN.md")))
        for t in texts:
            for ln in t.splitlines():
                if "release SEQ-CL" in ln or "release SEQ-" in ln:
                    self.assertNotIn(" --done", ln.replace("WITHOUT --done", "").replace("without --done", ""), ln)
        # LC-D76: the record templates take the number by reservation (SEQ-CL released in the same push), never a hold
        for n in ("depth-record.txt", "lean-record.txt", "ingest-record.txt"):
            rec = Q._rt(os.path.join(ROOT, "runbooks", "templates", n))
            self.assertIn("python3 tools/ledger_seq.py reserve CL --worker {{WORKER}} --session {{SESSION}}", rec, n)
            self.assertNotIn("claim SEQ-CL", rec, n)


class HandoffNeverLosesFiles(unittest.TestCase):
    """MAJOR HANDOFF_DATA_LOSS: a failed hand-off leaves the uncommitted files intact and reports it."""
    def setUp(self):
        self.d = scratch()
        reg(self.d, "Claude-alice", "sess-alice")
        self.base, self.bare, self.a = git_fixture(self.d)
        a = self.a
        with env(**GIT_ENV, KF_REGEN="0"):
            ok, msg = L.cas_commit(a, lambda: L.claim("ADHOC-H", "Claude-alice", "sess-alice/w", ttl=300, root=a, at=T0)[:2], "claim", ["leases/ADHOC-H.json"], worker="Claude-alice")
        self.assertTrue(ok, msg)
        self.tok = L.load("ADHOC-H", a)["token"]
        os.makedirs(os.path.join(a, "wip", "G900", "r1"))
        wr(os.path.join(a, "wip", "G900", "r1", "notes.txt"), "v1\n")
        git(a, "add", "-A")
        git(a, "commit", "-q", "-m", "wip notes")
        git(a, "push", "-q", "origin", "atlas-coordination")
        self.files = {"wip/G900/r1/HANDOFF.json": b'{"status": "IN_PROGRESS", "note": "half done"}\n',  # new, untracked
                      "wip/G900/r1/notes.txt": b"v2 - uncommitted work\n"}                             # tracked, modified
        for f, body in self.files.items():
            with open(os.path.join(a, f), "wb") as fh:
                fh.write(body)

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)
        shutil.rmtree(self.base, ignore_errors=True)

    def handoff(self):
        a = self.a
        with env(**GIT_ENV, KF_REGEN="0"), NoNetwork():
            return L.cas_commit(a, lambda: L.handoff("ADHOC-H", "Claude-alice", self.tok, ["wip/G900/r1"], root=a, at="2026-12-28T10:30:00Z"),
                                "handoff", ["leases/ADHOC-H.json", "wip/G900/r1"], keep=["wip/G900/r1"], worker="Claude-alice", tries=2)

    def intact(self):
        for f, body in self.files.items():
            with open(os.path.join(self.a, f), "rb") as fh:
                self.assertEqual(fh.read(), body, f)
        gd = os.path.join(self.a, ".git", "lc-d72-handoff-backup")
        self.assertEqual(os.listdir(gd) if os.path.isdir(gd) else [], [])  # backup cleaned up once written back

    def test_unreachable_origin(self):
        git(self.a, "remote", "set-url", "origin", os.path.join(self.base, "nowhere.git"))
        ok, msg = self.handoff()
        self.assertFalse(ok)
        self.assertIn("FETCH_FAILED", msg)
        self.assertIn("left intact", msg)
        self.intact()

    def test_unpushed_local_commit(self):
        wr(os.path.join(self.a, "other.txt"), "x\n")
        git(self.a, "add", "other.txt")
        git(self.a, "commit", "-q", "-m", "local only")
        ok, msg = self.handoff()
        self.assertFalse(ok)
        self.assertIn("UNPUSHED_LOCAL_COMMITS", msg)
        self.intact()

    def test_push_always_rejected(self):
        hook = os.path.join(self.bare, "hooks", "pre-receive")
        wr(hook, "#!/bin/sh\nexit 1\n")
        os.chmod(hook, 0o755)
        ok, msg = self.handoff()
        self.assertFalse(ok)
        self.assertIn("PUSH_GAVE_UP", msg)
        self.intact()
        self.assertEqual(git(self.a, "rev-parse", "HEAD").stdout, git(self.a, "rev-parse", "origin/atlas-coordination").stdout)

    def test_success_and_review_files_need_prepush(self):
        os.makedirs(os.path.join(self.a, "reviews", "LEAN"))
        wr(os.path.join(self.a, "reviews", "LEAN", "REVIEW-x.json"), "{}\n")
        with env(**GIT_ENV, KF_REGEN="0"), NoNetwork():
            ok, msg = L.cas_commit(self.a, lambda: L.handoff("ADHOC-H", "Claude-alice", self.tok, ["wip/G900/r1", "reviews/LEAN/REVIEW-x.json"],
                                                             root=self.a, at="2026-12-28T10:30:00Z"), "handoff", ["leases/ADHOC-H.json"], keep=["wip/G900/r1"], worker="Claude-alice")
        self.assertFalse(ok)
        self.assertIn("HANDOFF_REVIEW_NOT_PUSHED", msg)
        self.intact()
        ok, msg = self.handoff()
        self.assertTrue(ok, msg)
        self.intact()
        git(self.a, "fetch", "-q", "origin")
        self.assertEqual(git(self.a, "show", "origin/atlas-coordination:wip/G900/r1/notes.txt").stdout, "v2 - uncommitted work\n")
        body = git(self.a, "log", "-1", "--format=%B", "origin/atlas-coordination").stdout
        self.assertIn("Atlas-Worker: Claude-alice", body)
        h = json.loads(git(self.a, "show", "origin/atlas-coordination:leases/ADHOC-H.json").stdout)["handoff"]
        self.assertEqual(sorted(x["path"] for x in h["branchPaths"]), sorted(self.files))
        self.assertTrue(all("sha256AtHandoff" in x for x in h["branchPaths"]))


class StableIdsAndKeySlots(unittest.TestCase):
    """MAJOR INGEST_STALL and KEY_SLOT_DEADLOCK; `next` never offers a DONE unit."""
    @classmethod
    def setUpClass(cls):
        cls.d = scratch()
        reg(cls.d, "Claude-alice", "sess-alice")
        reg(cls.d, "Claude-bob", "sess-bob", ("claude-sonnet-5-6", "claude-opus-5-6"))
        reg(cls.d, "Claude-carol", "sess-carol", ("claude-opus-5-6",))
        reg(cls.d, "Claude-dave", "sess-dave", ("claude-sonnet-5-6",))
        cls.workers = W.load_all(cls.d)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def ids(self, data, prefix=""):
        return [u["id"] for u in Q.derive(data)[0] if u["id"].startswith(prefix)]

    def never_done(self, data, worker="Claude-carol", session="sess-carol/x", model="claude-opus-5-6"):
        got, _sk = Q.pick(worker, session, model, data, n=50, at=T0, rotate=False)  # strict priority order (LC-D74 rotation off)
        for u in got:
            self.assertNotEqual((data["leases"].get(u["id"]) or {}).get("state"), "DONE", u["id"])
        return got

    def test_ingest_ids_unique_over_more_than_100_labels(self):
        labels = [{"id": f"PW-DISC-{i:016x}", "title": f"t{i}", "batch": f"IG{i // 2 + 1:03d}"} for i in range(250)]
        data = wq_data(self.workers, ingestQueue=labels, globalIdsOnBranch=[])
        ids = self.ids(data, "IG")
        self.assertEqual((len(ids), len(set(ids))), (125, 125))
        on = [x["id"] for x in labels[:100]]                                       # the first 100 labels landed
        data = wq_data(self.workers, ingestQueue=labels, globalIdsOnBranch=on)
        self.assertEqual(self.ids(data, "IG")[:2], ["IG051-INGEST", "IG052-INGEST"])
        self.assertEqual(len(self.ids(data, "IG")), 75)
        done = {"IG051-INGEST": {"state": "DONE", "worker": "Claude-bob", "token": 1}}
        data = wq_data(self.workers, ingestQueue=labels, globalIdsOnBranch=on + [labels[100]["id"]], leases=done)   # 1 of 2 landed
        us = {u["id"]: u for u in Q.derive(data)[0] if u["class"] == "ingest"}
        self.assertIn("IG051-INGEST-REDO2", us)
        self.assertEqual(us["IG051-INGEST-REDO2"]["ids"], [labels[101]["id"]])
        self.assertEqual([u["id"] for u in self.never_done(data)][:1], ["IG051-INGEST-REDO2"])
        data = wq_data(self.workers, ingestQueue=labels, globalIdsOnBranch=on + [labels[100]["id"], labels[101]["id"]], leases=done)
        self.assertEqual([u["id"] for u in self.never_done(data)][:1], ["IG052-INGEST"])
        self.assertTrue(Q.eligibility("IG052-INGEST", "Claude-carol", "sess-carol/x", "claude-opus-5-6", data=data)[0])

    def test_ingest_queue_pinned_on_the_branch(self):
        labels, errs = Q.ingest_queue()
        self.assertEqual(errs, [])
        self.assertEqual(len(labels), 719)
        data = Q.collect()
        ingested = set(I.on_branch_ids(ROOT))                # LC-D72 r3: labels with a classification record are on the branch
        self.assertEqual(set(x["id"] for x in labels) & set(data["globalIdsOnBranch"]), ingested)
        self.assertEqual(data["globalsOnBranch"] + len(labels) - len(ingested), Q.GLOBAL_TOTAL)   # denominators unchanged: 476 + 719
        d = scratch()
        try:
            os.makedirs(os.path.join(d, "scope"))
            body = Q._rt(os.path.join(ROOT, *Q.INGEST_QUEUE)).replace('"UNCLASSIFIED"', '"ALIAS"', 1)
            wr(os.path.join(d, *Q.INGEST_QUEUE), body)
            self.assertTrue(Q.ingest_queue(d)[1][0].startswith("INGEST_QUEUE_ALTERED"))
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_onet_lane_ids_stable(self):
        lane = [{"code": f"1{i}-0000.00", "title": f"T{i}", "done": i < 2} for i in range(4)]
        self.assertEqual([u["batch"] for u in Q.derive(wq_data(self.workers, onetLane=lane))[0] if u["class"] == "lean-onet"], ["LO002"])

    def depth(self, reviews=(), leases=None, revs=(1,)):
        ev = {"handoffs": [{"batch": "D999", "rev": r, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [], "path": "x"} for r in revs],
              "audits": [{"batch": "D999", "k": 1, "rev": 1, "verdict": "FIT", "session": "sess-alice/attack", "critical": False, "path": "a"}],
              "depthReviews": list(reviews), "leanReviews": []}
        sc = [{"tag": "T", "decision": "x", "batches": [{"batch": "D999", "codes": ["11-1111.00", "22-2222.00"], "titles": ["A", "B"], "order": 1}]}]
        return wq_data(self.workers, scopes=sc, evidence=ev, leases=leases or {})

    def test_key2_filed_before_key1_does_not_deadlock(self):
        k2 = {"batch": "D999", "rev": 1, "result": "PASS", "session": "sess-bob/review2", "model": "claude-sonnet-5-6", "delta": False, "critical": False, "path": "r2"}
        leases = {"D999-DEPTH-REVIEW-KEY2": {"state": "DONE", "worker": "Claude-bob", "token": 1,
                                             "history": [{"worker": "Claude-bob", "session": "sess-bob/review2", "model": "claude-sonnet-5-6", "token": 1, "end": "DONE"}]}}
        data = self.depth([k2], leases)
        us = {u["id"]: u for u in Q.derive(data)[0] if u["batch"] == "D999"}
        self.assertEqual(sorted(us), ["D999-DEPTH-REVIEW-KEY1"])                    # the missing slot, not KEY2 again
        self.assertEqual(us["D999-DEPTH-REVIEW-KEY1"]["eligibility"]["modelMustDiffer"], "claude-sonnet-5-6")
        got = self.never_done(data, "Claude-carol", "sess-carol/review1", "claude-opus-5-6")
        self.assertEqual([u["id"] for u in got], ["D999-DEPTH-REVIEW-KEY1"])
        self.assertIn("BOTH_KEYS", Q.check_eligible(us["D999-DEPTH-REVIEW-KEY1"], "Claude-bob", "sess-bob/review2", "claude-opus-5-6", data)[1])
        self.assertIn("BOTH_KEYS", Q.check_eligible(us["D999-DEPTH-REVIEW-KEY1"], "Claude-bob", "sess-bob/review9", "claude-sonnet-5-6", data)[1])  # LC-D74: same worker
        self.assertIn("SAME_MODEL", Q.check_eligible(us["D999-DEPTH-REVIEW-KEY1"], "Claude-dave", "sess-dave/review9", "claude-sonnet-5-6", data)[1])
        k1 = dict(k2, session="sess-carol/review1", model="claude-opus-5-6", path="r1")
        leases["D999-DEPTH-REVIEW-KEY1"] = {"state": "DONE", "worker": "Claude-carol", "token": 1,
                                            "history": [{"worker": "Claude-carol", "session": "sess-carol/review1", "model": "claude-opus-5-6", "token": 1, "end": "DONE"}]}
        self.assertEqual(self.ids(self.depth([k2, k1], leases), "D999"), ["D999-DEPTH-RECORD"])
        # key 2 (filed first) holds: after the repair each reviewer re-checks in ITS slot
        data = self.depth([dict(k2, result="HOLD"), k1], leases, revs=(1, 2))
        us = {u["id"]: u for u in Q.derive(data)[0] if u["batch"] == "D999"}
        self.assertEqual(sorted(us), ["D999-DEPTH-DELTA-KEY1-R2", "D999-DEPTH-DELTA-KEY2-R2"])
        self.assertEqual(us["D999-DEPTH-DELTA-KEY2-R2"]["eligibility"]["requiredSession"], "sess-bob/review2")
        self.assertEqual(us["D999-DEPTH-DELTA-KEY1-R2"]["eligibility"]["requiredSession"], "sess-carol/review1")

    def test_key1_first_still_works_and_done_units_are_reissued(self):
        k1 = {"batch": "D999", "rev": 1, "result": "PASS", "session": "sess-carol/review1", "model": "claude-opus-5-6", "delta": False, "critical": False, "path": "r1"}
        self.assertEqual(self.ids(self.depth([k1]), "D999"), ["D999-DEPTH-REVIEW-KEY2"])
        # KEY1 released --done without a review on the branch: re-issued, never offered as a DONE unit
        leases = {"D999-DEPTH-REVIEW-KEY1": {"state": "DONE", "worker": "Claude-carol", "token": 1, "releasedUtc": T0,
                                             "history": [{"worker": "Claude-carol", "session": "sess-carol/review1", "model": "claude-opus-5-6", "token": 1, "end": "DONE"}]}}
        data = self.depth([], leases)
        self.assertEqual(sorted(self.ids(data, "D999")), ["D999-DEPTH-REVIEW-KEY1-REDO2", "D999-DEPTH-REVIEW-KEY2"])
        got = self.never_done(data, "Claude-carol", "sess-carol/review1", "claude-opus-5-6")
        self.assertEqual([u["id"] for u in got], ["D999-DEPTH-REVIEW-KEY1-REDO2"])   # same slot: carol may resume key 1
        self.assertIn("BOTH_KEYS", Q.check_eligible({u["id"]: u for u in Q.derive(data)[0]}["D999-DEPTH-REVIEW-KEY2"], "Claude-carol", "sess-carol/review1", "claude-sonnet-5-6", data)[1])
        lean = [{"id": "PW-DISC-" + "a" * 16, "title": "a", "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": 1,
                 "proposedBatch": None, "sectors": [], "anchors": []}]
        lz = {"G001-LEAN-AUTHOR": {"state": "DONE", "worker": "Claude-bob", "token": 1}, "G001-LEAN-AUTHOR-REDO2": {"state": "DONE", "worker": "Claude-bob", "token": 1}}
        data = wq_data(self.workers, queue=lean, leases=lz)
        self.assertEqual(self.ids(data, "G001"), ["G001-LEAN-AUTHOR-REDO3"])
        self.assertEqual([u["id"] for u in self.never_done(data)], ["G001-LEAN-AUTHOR-REDO3"])
        # pick itself never returns a unit whose lease is DONE even if derive offered one
        u = Q.derive(wq_data(self.workers, queue=lean))[0][0]
        orig = Q.derive
        try:
            Q.derive = lambda _d: ([dict(u)], 0, [])
            got, sk = Q.pick("Claude-carol", "sess-carol/a", "claude-opus-5-6", wq_data(self.workers, queue=lean, leases={u["id"]: {"state": "DONE"}}), at=T0)
        finally:
            Q.derive = orig
        self.assertEqual(got, [])
        self.assertTrue(any("lease DONE" in x for x in sk))


class OwnEntryOnly(unittest.TestCase):
    """MINOR PEER_ENTRY_WRITE: a worker changes only its own registry entry."""
    def setUp(self):
        self.d = scratch()
        reg(self.d, "Claude-alice", "sess-alice")
        reg(self.d, "Claude-bob", "sess-bob", ("claude-sonnet-5-6",))

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def test_mutate_binds_to_the_caller(self):
        d = self.d
        add = lambda e: e["sessionPrefixes"].append("hijack") or "added"  # noqa: E731
        ok, msg = W.mutate("Claude-alice", add, root=d, caller="Claude-bob")
        self.assertFalse(ok)
        self.assertIn("WORKER_PEER_EDIT", msg)
        self.assertNotIn("hijack", W.load_all(d)["Claude-alice"]["sessionPrefixes"])
        self.assertIn("WORKER_PEER_EDIT", W.mutate("Claude", add, root=d, caller="Claude-bob")[1])   # nor the legacy account
        self.assertIn("WORKER_PEER_EDIT", W.mutate("Claude-alice", add, root=d, caller="")[1])       # KF_WORKER unset
        self.assertTrue(W.mutate("Claude-alice", lambda e: "hb", root=d, caller="Claude-alice")[0])
        with env(KF_NOW=T0):
            self.assertIn("WORKER_PEER_EDIT", W.register("Claude-carol", "sess-carol", ["claude-opus-5-6"], root=d, caller="Claude-bob")[1])
        os.makedirs(os.path.join(d, "decisions"))
        wr(os.path.join(d, "decisions", "CL-OWNER-DECISION-TEST.json"), json.dumps({"recordedBy": "live session", "text": "retire Claude-alice"}))
        ok, msg = W.mutate("Claude-alice", lambda e: e.update(status="retired", retiredUtc=T0) or "retired", root=d, caller="Claude-bob",
                           owner_decision="CL-OWNER-DECISION-TEST")
        self.assertTrue(ok, msg)
        self.assertEqual(W.load_all(d)["Claude-alice"]["lastOwnerDecision"], "CL-OWNER-DECISION-TEST")
        self.assertEqual(W.check(d), [])

    def test_commit_attribution(self):
        base, _bare, a = git_fixture(self.d)
        try:
            b0 = git(a, "rev-parse", "HEAD").stdout.strip()
            with env(**GIT_ENV, KF_REGEN="0", KF_NOW=T0), NoNetwork():
                ok, msg = L.cas_commit(a, lambda: W.mutate("Claude-alice", lambda e: "hb", root=a, caller="Claude-alice"), "hb",
                                       ["config/workers/Claude-alice.json", "config/WORKERS.json"], worker="Claude-alice")
            self.assertTrue(ok, msg)
            self.assertEqual(W.attribution_errors(b0, a, caller="Claude-alice"), [])
            p = os.path.join(a, "config", "workers", "Claude-alice.json")
            e = rj(p)
            e["note"] = "edited by bob"
            wr(p, W.dump(e))
            self.assertTrue(any(x.startswith("WORKER_PEER_EDIT_UNCOMMITTED") for x in W.attribution_errors(b0, a, caller="Claude-bob")))
            self.assertEqual(W.attribution_errors(b0, a, caller="Claude-alice"), [])
            W.build(a)
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "peer edit\n\nAtlas-Worker: Claude-bob")
            errs = W.attribution_errors(b0, a, caller="Claude-bob")
            self.assertTrue(any(x.startswith("WORKER_PEER_EDIT_COMMIT") and "Claude-alice.json" in x for x in errs), errs)
            self.assertEqual(W.check(a), [])          # lastWriter alone cannot see it: the attribution check does
        finally:
            shutil.rmtree(base, ignore_errors=True)


# --------------------------------------------------------------------------------------------- LC-D72 r3: ingest records

BUTCHER = "PW-DISC-" + hashlib.sha256(b"butcher").hexdigest()[:16]
AIT = "PW-DISC-" + hashlib.sha256(b"artificial insemination technician").hexdigest()[:16]
TS_I = "2026-12-28T10:30:00Z"


def ingest_root():
    """A scratch root with the pinned ingest queue, the O*NET universe, the v1 exclusions, the pinned LC-D69 queue and a
    registry with three Claude workers (tests of tools/ingest.py and the atlas_state ingest path; the branch is untouched)."""
    d = scratch()
    for rel in (I.QUEUE, ("research", "RP-DOSSIER-PURPOSE", "relevance.csv"), ("scope", "V1-SCOPE-EXCLUSIONS.json"), atlas_state.LC_D69G_QUEUE):
        os.makedirs(os.path.join(d, *rel[:-1]), exist_ok=True)
        shutil.copy2(os.path.join(ROOT, *rel), os.path.join(d, *rel))
    for n, s_ in (("Claude-ia", "sess-ia"), ("Claude-ib", "sess-ib"), ("Claude-ic", "sess-ic")):
        reg(d, n, s_, ("claude-opus-5-6", "claude-sonnet-5-6"))
    return d


def ingest_record(**over):
    rec = I.skeleton("IG003")
    rec.update({"authorWorker": "Claude-ia", "authorSession": "sess-ia/ingest", "authorModel": "claude-opus-5-6", "timestampUtc": TS_I})
    lab = {x["id"]: x for x in rec["labels"]}
    lab[BUTCHER].update({"onetCode": "51-3021.00", "onetTitle": "Butchers and Meat Cutters", "semanticRelation": "exact",
                         "proposedMethod": "ALIAS", "evidence": "fixture", "candidate": {"draftCanonicalCandidate": "51-3021.00", "verdict": "CONFIRMED"}})
    lab[AIT].update({"onetCode": "45-2021.00", "onetTitle": "Animal Breeders", "semanticRelation": "narrower", "proposedMethod": "NEEDS_DOSSIER",
                     "evidence": "fixture", "aliasRefused": "duties of its own",
                     "candidate": {"draftCanonicalCandidate": "45-2021.00", "verdict": "CONFIRMED"}})
    rec.update(over)
    return rec


def put(d, rel, obj):
    p = os.path.join(d, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    body = (json.dumps(obj, indent=1) + "\n").encode()
    with open(p, "wb") as f:
        f.write(body)
    return hashlib.sha256(body).hexdigest()


def ingest_review(d, rec_sha, rev=1, session="sess-ib/review", result="PASS", agree=True, model="claude-sonnet-5-6", rec=None):
    rec = rec or ingest_record()
    # LC-D74 r2: a review file is named per reviewer worker and round (tools/review_history.py, tools/ingest.py)
    return put(d, f"reviews/INGEST/REVIEW-IG003-r{rev}-{model}-Claude-{session[5:7]}.json", {
        "schema": I.REVIEW_SCHEMA, "unit": f"IG003-INGEST-REVIEW-R{rev}", "ingestBatch": "IG003",
        "record": {"file": "scope/ingest/IG003.json", "sha256": rec_sha, "revision": rev}, "reviewerWorker": "Claude-" + session[5:7],
        "reviewerSession": session, "reviewerModel": model, "result": result,
        "labels": [{"id": x["id"], "method": x["proposedMethod"], "agree": agree} for x in rec["labels"]],
        "findings": [] if result == "PASS" else [{"severity": "MAJOR", "text": "x", "fix": "y"}], "timestampUtc": TS_I})


class IngestRecords(unittest.TestCase):
    """LC-D72 r3 [SWEEP:ingest]: an ingest unit writes scope/ingest/IG<nnn>.json, never globals.json or the D69 queue."""

    def setUp(self):
        self.d = ingest_root()

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def codes(self):
        return sorted({e.split()[0] for e in I.check(self.d)})

    def test_valid_record_review_and_view(self):
        sh = put(self.d, "scope/ingest/IG003.json", ingest_record())
        self.assertEqual(I.check(self.d), [])
        self.assertEqual(I.view(self.d)["IG003"]["state"], "CLASSIFIED")
        self.assertEqual(I.entries(self.d), {})                       # nothing is a queue entry before its review
        self.assertEqual(sorted(I.on_branch_ids(self.d)), sorted([BUTCHER, AIT]))   # but the titles are on the branch
        ingest_review(self.d, sh)
        self.assertEqual(I.check(self.d), [])
        e = I.entries(self.d)
        self.assertEqual((e[BUTCHER]["method"], e[BUTCHER]["anchorOnetCodes"], e[AIT]["needsDossier"]), ("ALIAS", ["51-3021.00"], True))

    def test_refusals(self):
        cases = [
            (dict(labels=[x for x in ingest_record()["labels"] if x["id"] == BUTCHER]), "INGEST_RECORD_LABELS"),
            (dict(queueSha256="0" * 64), "INGEST_RECORD_SHAPE"),
            (dict(authorModel="gpt-5"), "INGEST_RECORD_NOT_CLAUDE"),
            (dict(timestampUtc="2026-12-27T20:00:00Z"), "INGEST_RECORD_BACKDATED"),
            (dict(revision=3), "INGEST_RECORD_REVISION"),
            (dict(authorSession="sess-nobody/x"), "INGEST_UNREGISTERED_SESSION"),
        ]
        for over, code in cases:
            put(self.d, "scope/ingest/IG003.json", ingest_record(**over))
            self.assertIn(code, self.codes(), (over, I.check(self.d)[:3]))
        for mut, code in [(dict(semanticRelation="related"), "INGEST_METHOD"), (dict(title="Butchers"), "INGEST_TITLE"),
                          (dict(onetCode="51-3021.99"), "INGEST_ONET_CODE"), (dict(onetTitle="Butcher"), "INGEST_ONET_TITLE"),
                          (dict(candidate={"draftCanonicalCandidate": "51-3021.00", "verdict": "REJECTED"}), "INGEST_CANDIDATE"),
                          (dict(onetCode="55-1011.00", onetTitle=I.onet_titles(self.d).get("55-1011.00")), "INGEST_EXCLUDED_V1"),
                          (dict(evidence=" "), "INGEST_EVIDENCE")]:
            rec = ingest_record()
            next(x for x in rec["labels"] if x["id"] == BUTCHER).update(mut)
            put(self.d, "scope/ingest/IG003.json", rec)
            self.assertIn(code, self.codes(), (mut, I.check(self.d)[:3]))
        rec = ingest_record()
        next(x for x in rec["labels"] if x["id"] == AIT).pop("aliasRefused")   # exact/narrower but NEEDS_DOSSIER: say why
        put(self.d, "scope/ingest/IG003.json", rec)
        self.assertIn("INGEST_METHOD", self.codes())
        put(self.d, "scope/ingest/IG999.json", ingest_record())
        self.assertIn("INGEST_RECORD_NAME", self.codes())

    def test_review_rules_and_states(self):
        sh = put(self.d, "scope/ingest/IG003.json", ingest_record())
        ingest_review(self.d, sh, session="sess-ia/ingest")
        self.assertIn("INGEST_SELF_REVIEW", self.codes())
        shutil.rmtree(os.path.join(self.d, "reviews"))
        ingest_review(self.d, sh, agree=False)
        self.assertIn("INGEST_REVIEW_LABELS", self.codes())             # a PASS agrees with every label, else HOLD
        shutil.rmtree(os.path.join(self.d, "reviews"))
        ingest_review(self.d, sh, result="HOLD")
        self.assertEqual(I.check(self.d), [])
        self.assertEqual(I.view(self.d)["IG003"]["state"], "HOLD")
        rec2 = ingest_record(revision=2, repair={"reviewFile": "REVIEW-IG003-r1-claude-sonnet-5-6-Claude-ib.json", "findings": ["x -> y"],
                                                 "revision1AuthorSession": "sess-ia/ingest", "revision1AuthorWorker": "Claude-ia"})
        sh2 = put(self.d, "scope/ingest/IG003.json", rec2)
        self.assertEqual(I.view(self.d)["IG003"]["state"], "CLASSIFIED")
        self.assertEqual(I.view(self.d)["IG003"]["requiredReviewer"], "sess-ib/review")
        ingest_review(self.d, sh2, rev=2, session="sess-ic/other", model="claude-opus-5-6", rec=rec2)
        self.assertIn("INGEST_SAME_REVIEWER", self.codes())
        os.remove(os.path.join(self.d, "reviews", "INGEST", "REVIEW-IG003-r2-claude-opus-5-6-Claude-ic.json"))
        ingest_review(self.d, sh2, rev=2, result="HOLD", rec=rec2)
        self.assertEqual(I.view(self.d)["IG003"]["state"], "OWNER")    # a second HOLD goes to the owner

    def test_queue_follows_the_record(self):
        workers = W.load_all(self.d)
        labels, _e = Q.ingest_queue(self.d)

        def units(**kw):
            data = wq_data(workers, ingestQueue=labels, globalIdsOnBranch=[], ingest=I.view(self.d), **kw)
            return data, {u["id"]: u for u in Q.derive(data)[0] if u["batch"] in ("IG003", "IL003") or u["kind"] == "alias"}
        _d, us = units()
        self.assertIn("IG003-INGEST", us)
        sh = put(self.d, "scope/ingest/IG003.json", ingest_record())
        data, us = units()
        self.assertEqual([u for u in us if u.startswith("IG003")], ["IG003-INGEST-REVIEW-R1"])
        ok, why = Q.check_eligible(us["IG003-INGEST-REVIEW-R1"], "Claude-ia", "sess-ia/ingest", "claude-sonnet-5-6", data)
        self.assertEqual((ok, why.split()[0]), (False, "ROLE_CONFLICT"))
        self.assertTrue(Q.check_eligible(us["IG003-INGEST-REVIEW-R1"], "Claude-ib", "sess-ib/review", "claude-sonnet-5-6", data)[0])
        ingest_review(self.d, sh)
        data, us = units()
        self.assertEqual(sorted(us), ["IG003-INGEST-RECORD", "IL003-LEAN-AUTHOR"])
        self.assertEqual((us["IG003-INGEST-RECORD"]["ids"], us["IL003-LEAN-AUTHOR"]["ids"]), ([BUTCHER], [AIT]))
        for who in (("Claude-ia", "sess-ia/ingest"), ("Claude-ib", "sess-ib/review")):
            self.assertFalse(Q.check_eligible(us["IG003-INGEST-RECORD"], *who, "claude-opus-5-6", data)[0], who)
        self.assertTrue(Q.check_eligible(us["IG003-INGEST-RECORD"], "Claude-ic", "sess-ic/rec", "claude-opus-5-6", data)[0])
        _d, us = units(galias=[BUTCHER])
        self.assertEqual(sorted(us), ["IL003-LEAN-AUTHOR"])            # recorded: only the lean dossier is left
        rec = ingest_record()
        next(x for x in rec["labels"] if x["id"] == BUTCHER).update(proposedMethod="NEEDS_REVIEW", reviewNote="anchor is an LC-D66a alias")
        sh = put(self.d, "scope/ingest/IG003.json", rec)
        shutil.rmtree(os.path.join(self.d, "reviews"))
        ingest_review(self.d, sh, rec=rec)
        _d, us = units()
        g = [u for u in us.values() if u["kind"] == "alias" and u["ids"] == [BUTCHER]]
        self.assertEqual([u["status"] for u in g], ["OWNER_BLOCKED"])
        shutil.rmtree(os.path.join(self.d, "reviews"))
        ingest_review(self.d, sh, result="HOLD", rec=rec)
        _d, us = units()
        self.assertIn("IG003-INGEST-REPAIR-R2", us)

    def test_templates_never_touch_globals_or_the_d69_queue(self):
        t = Q._rt(os.path.join(ROOT, "runbooks", "templates", "ingest-titles.txt"))
        self.assertNotIn("Append the rows", t)
        self.assertIn("NEVER edit research/RP-DOSSIER-PURPOSE/globals.json", t)
        self.assertIn("scope/ingest/", t.replace("{{RECORD}}", "scope/ingest/IG001.json"))
        for (kind, role), name in Q.TEMPLATE_OF.items():
            self.assertTrue(os.path.exists(os.path.join(ROOT, "runbooks", "templates", name)), name)
        self.assertEqual([L.unit_role(u) for u in ("IG001-INGEST", "IG001-INGEST-REVIEW-R1", "IG001-INGEST-RECORD", "IG001-INGEST-REPAIR-R2")],
                         ["INGEST", "REVIEW", "RECORD", "REPAIR"])
        self.assertEqual(Q.INGEST_QUEUE_SHA256, I.QUEUE_SHA256)


class AtlasStateIngestPath(unittest.TestCase):
    """tools/atlas_state.py: a reviewed ingest record is a queue entry only for ledgers dated from LC-D72j; ALIAS ->
    globalAliasCovered (three sessions, certified anchor), NEEDS_DOSSIER -> lean; everything else refused."""

    def setUp(self):
        self.d = ingest_root()
        self.sh = put(self.d, "scope/ingest/IG003.json", ingest_record())
        self.rv = ingest_review(self.d, self.sh)
        self.old = atlas_state.ROOT
        atlas_state.ROOT = self.d
        atlas_state._INGEST_CACHE.clear()

    def tearDown(self):
        atlas_state.ROOT = self.old
        atlas_state._INGEST_CACHE.clear()
        shutil.rmtree(self.d, ignore_errors=True)

    def ledger(self, **over):
        b = {"mapFile": "scope/ingest/IG003.json", "mapSha256": self.sh, "mapAuthorSession": "sess-ia/ingest",
             "review": {"file": "REVIEW-IG003-r1-claude-sonnet-5-6-Claude-ib.json", "sha256": self.rv, "session": "sess-ib/review",
                        "model": "claude-sonnet-5-6", "result": "PASS"},
             "labels": [{"globalId": BUTCHER, "onetCode": "51-3021.00", "canonicalLedger": "L.json"}]}
        b.update(over)
        return {"workerName": "Claude", "recorderSession": "sess-ic/record", "timestampUtc": TS_I, "globalAliasCovered": b}

    def apply(self, d, admitted=None):
        galias, errors = {"labels": {}, "own": set()}, []
        atlas_state.apply_galias("X.json", d, galias, admitted if admitted is not None else {"51-3021.00": "L.json"}, {}, {}, set(), {}, errors)
        return galias["labels"], [e.split()[0] for e in errors]

    def test_alias_recorded_from_a_reviewed_record(self):
        self.assertEqual(self.apply(self.ledger()), ({BUTCHER: {"onetCode": "51-3021.00", "canonicalLedger": "L.json", "file": "X.json"}}, []))

    def test_alias_refusals(self):
        d = self.ledger()
        d["recorderSession"] = "sess-ib/review"
        self.assertIn("GALIAS_RECORDER_IS_REVIEWER", self.apply(d)[1])
        d = self.ledger()
        d["recorderSession"] = "sess-ia/ingest"
        self.assertIn("GALIAS_SELF_RECORDED", self.apply(d)[1])
        self.assertIn("GALIAS_MAP_HASH", self.apply(self.ledger(mapSha256="0" * 64))[1])
        self.assertIn("GALIAS_MAP_AUTHOR", self.apply(self.ledger(mapAuthorSession="sess-ic/x"))[1])
        d = self.ledger()
        d["timestampUtc"] = "2026-12-27T23:00:00Z"
        self.assertIn("GALIAS_BEFORE_DECISION", self.apply(d)[1])
        self.assertIn("GALIAS_NEEDS_DOSSIER", self.apply(self.ledger(labels=[{"globalId": AIT, "onetCode": "45-2021.00", "canonicalLedger": "L.json"}]),
                                                        {"45-2021.00": "L.json"})[1])
        self.assertIn("GALIAS_CANONICAL_UNCERTIFIED", self.apply(self.ledger(), admitted={})[1])
        os.remove(os.path.join(self.d, "reviews", "INGEST", "REVIEW-IG003-r1-claude-sonnet-5-6-Claude-ib.json"))
        atlas_state._INGEST_CACHE.clear()
        self.assertIn("GALIAS_MAP_DRAFT", self.apply(self.ledger())[1])  # no PASS review: nothing is recorded

    def test_lean_of_an_ingest_label(self):
        d = {"workerName": "Claude", "timestampUtc": TS_I}
        self.assertEqual(atlas_state.global_lean_errors("X.json", d, {"id": AIT}), [])
        self.assertTrue(atlas_state.global_lean_errors("X.json", d, {"id": BUTCHER})[0].startswith("LC_D69G_GLOBAL_IS_ALIAS"))
        self.assertTrue(atlas_state.global_lean_errors("X.json", dict(d, timestampUtc="2026-12-27T23:00:00Z"), {"id": AIT})[0]
                        .startswith("LC_D69A_GLOBAL_NOT_QUEUED"))
        os.remove(os.path.join(self.d, "reviews", "INGEST", "REVIEW-IG003-r1-claude-sonnet-5-6-Claude-ib.json"))
        atlas_state._INGEST_CACHE.clear()
        self.assertTrue(atlas_state.global_lean_errors("X.json", d, {"id": AIT})[0].startswith("LC_D69A_GLOBAL_NOT_QUEUED"))

    def test_branch_records_valid_and_pins_hold(self):
        atlas_state.ROOT = self.old
        self.assertEqual(I.check(ROOT), [])
        self.assertIsNotNone(atlas_state.global_queue())     # the LC-D69 queue is untouched (LC_D69G_QUEUE_SHA256)



class TestOwnerDossierD73(unittest.TestCase):
    """LC-D73a: the owner gave the 11 alias-of-an-alias labels their own dossiers; no other NEEDS_REVIEW label moves."""
    def test_only_the_named_labels_become_dossiers(self):
        i = sorted(I.OWNER_DOSSIER)[0]
        self.assertEqual(len(I.OWNER_DOSSIER), 11)
        self.assertEqual(I.method({"id": i, "proposedMethod": "NEEDS_REVIEW"}), "NEEDS_DOSSIER")
        self.assertEqual(I.method({"id": i, "proposedMethod": "ALIAS"}), "ALIAS")
        self.assertEqual(I.method({"id": "PW-DISC-9d2884d68a5db49c", "proposedMethod": "NEEDS_REVIEW"}), "NEEDS_REVIEW")

    def test_branch_queue_offers_dossiers_not_owner_questions(self):
        # LC-D74 (merged at the LC-D74 rebase): the labels read as NEEDS_DOSSIER whatever the pair's state, but the queue
        # offers their dossier only once the record is REVIEWED by a worker independent of its author; until then (the
        # author's own reviews are void) the pair is offered for that review. tests/test_lc_d74.py MergeWithLCD73a.
        ent = I.entries(ROOT, reviewed_only=False)
        units, _done, _problems = Q.derive(Q.collect())
        for i in I.OWNER_DOSSIER:
            self.assertTrue(ent[i]["needsDossier"])
            self.assertFalse(ent[i]["recordable"])
            self.assertFalse([u for u in units if i in u["ids"] and u["class"] == "alias"])
            if ent[i]["state"] != "REVIEWED":
                self.assertFalse([u for u in units if i in u["ids"] and u["kind"] == "lean"], i)
                self.assertTrue([u for u in units if i in u["ids"] and u["id"].startswith(ent[i]["batch"] + "-INGEST-REVIEW")], i)
        # LC-D75a (owner, live 2026-12-28): Plastic surgeon is no longer owner-blocked; it goes lean (tests/test_lc_d75.py)
        self.assertFalse([u for u in units if u["id"] == "GALIAS-9D2884D68A5DB49C"])

    def test_decision_file_must_match(self):
        old = I.OWNER_DOSSIER
        try:
            I.OWNER_DOSSIER = frozenset(sorted(old)[1:])
            self.assertTrue([x for x in I.check(ROOT) if x.startswith("INGEST_OWNER_DOSSIER")])
        finally:
            I.OWNER_DOSSIER = old


if __name__ == "__main__":
    unittest.main(verbosity=1)
