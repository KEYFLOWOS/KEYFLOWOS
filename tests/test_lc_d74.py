"""LC-D74 tests: independence by worker identity, the Claude-Gauss re-check, and the push-contention fixes.

Owner, live 2026-12-28 ~01:50 America/Port_of_Spain (decisions/CL-OWNER-DECISION-20261228-D74-r1.json): "Different worker
must check" - two roles that must be independent come from different session roots and different registered workers.
Hermetic: no network (sockets refused); scratch files and throw-away git repositories only under tempfile (TMPDIR); the
branch is never written. Branch-reading tests assert invariants that hold as other workers progress, not fixed counts."""
import contextlib, glob, hashlib, json, os, shutil, socket, subprocess, sys, tempfile, threading, time, unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tests"))
os.environ.setdefault("KF_REGEN", "0")
os.environ.pop("KF_WORKER", None)
import worker as W, lease as L, work_queue as Q, ingest as I, atlas_state, independence_audit as A, sync_push as SP  # noqa: E402
import review_history as RH  # noqa: E402
import d69_prefix  # noqa: E402

T0 = "2026-12-28T10:00:00Z"
GAUSS = "session_017o9EBfcDqyJSyU383iT3Ka"
GIT_ENV = {"GIT_AUTHOR_NAME": "lc-d74-test", "GIT_AUTHOR_EMAIL": "test@invalid", "GIT_COMMITTER_NAME": "lc-d74-test",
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


def wr(p, body):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w", encoding="utf-8") as f:
        f.write(body if isinstance(body, str) else json.dumps(body, indent=1) + "\n")


def git(cwd, *a, check=True):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True, check=check, env=dict(os.environ, **GIT_ENV))


def registry(extra=()):
    """The branch registry plus test workers: Claude-alice (root sess-alice), Claude-bob (two roots sess-bob, sess-bob2),
    Claude-agent (an agent spawned by alice's account, registered under its own entry and root)."""
    d = tempfile.mkdtemp(prefix="lcd74-reg-")
    shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(d, "config", "workers"))
    with env(KF_NOW=T0):
        for name, sess, models in (("Claude-alice", "sess-alice", ["claude-opus-5-6"]), ("Claude-bob", "sess-bob", ["claude-sonnet-5-6"]),
                                   ("Claude-agent", "sess-agent", ["claude-opus-5-6"])) + tuple(extra):
            ok, msg = W.register(name, sess, models, root=d)
            assert ok, msg
        ok, msg = W.mutate("Claude-bob", lambda e: e["sessionPrefixes"].append("sess-bob2") or "added", root=d, caller="Claude-bob")
        assert ok, msg
    return d, W.load_all(d)


class Identity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d, cls.ws = registry()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def test_same_root_self_review_refused(self):
        ok, why = W.independent("sess-alice/author-G001", "sess-alice/review-G001", self.ws)
        self.assertFalse(ok)
        self.assertIn("SAME_SESSION_ROOT", why)
        ok, why = W.independent(f"{GAUSS}/ingest-IG001", f"{GAUSS}/ingest-review-a1", self.ws)   # the Gauss pattern
        self.assertFalse(ok)
        ok, _ = W.independent("unregistered-x/a", "UNREGISTERED-X/b", self.ws)   # case cannot pass a root off as another
        self.assertFalse(ok)

    def test_same_worker_two_roots_refused(self):
        ok, why = W.independent("sess-bob/author", "sess-bob2/review", self.ws)
        self.assertFalse(ok)
        self.assertIn("SAME_WORKER Claude-bob", why)
        ok, why = W.independent("w1-s1/review-G001", "w1-author-G012/x", self.ws)   # Claude-w1's two registered roots
        self.assertFalse(ok)
        self.assertIn("SAME_WORKER Claude-w1", why)

    def test_separately_registered_agent_allowed(self):
        self.assertTrue(W.independent("sess-alice/author", "sess-agent/review", self.ws)[0])
        self.assertTrue(W.independent("sess-alice/author", "sess-bob/review", self.ws)[0])
        self.assertTrue(W.independent(f"{GAUSS}/ingest-IG001", "w1-s1/review-IG001", self.ws)[0])
        self.assertEqual(W.worker_of("sess-agent/x", self.ws), "Claude-agent")
        self.assertEqual(W.worker_of("nobody/x", self.ws), "root:nobody")

    def test_queue_eligibility_by_worker(self):
        q = [{"id": "PW-DISC-" + c * 16, "title": c, "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": i,
              "proposedBatch": None, "sectors": [], "anchors": []} for i, c in enumerate("ab", 1)]
        sha = "e" * 64
        ev = {"handoffs": [{"batch": "G001", "rev": 1, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [{"id": q[0]["id"], "sha256": sha}], "path": "x"}],
              "audits": [], "depthReviews": [], "leanReviews": []}
        data = {"lean": [], "depth": [], "queue": q, "scopes": [], "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
                "evidence": ev, "leases": {}, "workers": self.ws, "latestLedger": None}
        u = {x["id"]: x for x in Q.derive(data)[0]}["G001-LEAN-REVIEW-R1"]
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(u, "Claude-alice", "sess-alice/review-G001", None, data)[1])   # same root
        self.assertTrue(Q.check_eligible(u, "Claude-agent", "sess-agent/review-G001", None, data)[0])                 # own entry
        # a review by the author's own worker never counts; an independent one does
        data["evidence"]["leanReviews"] = [{"sha256": sha, "result": "PASS", "session": "sess-alice/rev", "model": "m", "path": "r"}]
        self.assertIn("G001-LEAN-REVIEW-R1", {x["id"] for x in Q.derive(data)[0]})
        data["evidence"]["leanReviews"] = [{"sha256": sha, "result": "PASS", "session": "sess-bob2/rev", "model": "m", "path": "r"}]
        self.assertIn("G001-LEAN-RECORD", {x["id"] for x in Q.derive(data)[0]})
        u = {x["id"]: x for x in Q.derive(data)[0]}["G001-LEAN-RECORD"]
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(u, "Claude-bob", "sess-bob/record", None, data)[1])           # reviewer's other root
        self.assertTrue(Q.check_eligible(u, "Claude-agent", "sess-agent/record", None, data)[0])

    def test_repairing_reviewer_cannot_recheck_and_its_lease_does_not_block(self):
        """G013: Claude-Gauss reviewed round 1, repaired the batch and claimed its round-2 review."""
        q = [{"id": "PW-DISC-" + c * 16, "title": c, "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": i,
              "proposedBatch": None, "sectors": [], "anchors": []} for i, c in enumerate("ab", 1)]
        s1, s2 = "1" * 64, "2" * 64
        ev = {"handoffs": [{"batch": "G001", "rev": 1, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [{"id": q[0]["id"], "sha256": s1}], "path": "x"},
                           {"batch": "G001", "rev": 2, "status": "READY", "session": "sess-bob2/repair", "worker": "Claude-bob",
                            "model": "claude-sonnet-5-6", "role": "REPAIR", "payloads": [{"id": q[0]["id"], "sha256": s2}], "path": "y"}],
              "audits": [], "depthReviews": [],
              "leanReviews": [{"sha256": s1, "result": "HOLD", "session": "sess-bob/review", "model": "m", "path": "r1"}]}
        lz = {"G001-LEAN-REVIEW-R2": {"state": "HELD", "worker": "Claude-bob", "session": "sess-bob/review", "model": "claude-sonnet-5-6",
                                      "expiresUtc": "2026-12-28T12:00:00Z", "token": 1, "role": "REVIEW"}}
        data = {"lean": [], "depth": [], "queue": q, "scopes": [], "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
                "evidence": ev, "leases": lz, "workers": self.ws, "latestLedger": None}
        u = {x["id"]: x for x in Q.derive(data)[0]}["G001-LEAN-REVIEW-R2"]
        self.assertIsNone(u["eligibility"].get("requiredSession"))
        self.assertIn("LC-D74", u["why"])
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(u, "Claude-bob", "sess-bob/review", "claude-sonnet-5-6", data)[1])
        self.assertTrue(Q.holder_ineligible(u, lz["G001-LEAN-REVIEW-R2"], data))
        got, _sk = Q.pick("Claude-agent", "sess-agent/r", "claude-opus-5-6", data, at=T0)
        self.assertEqual([x["id"] for x in got], ["G001-LEAN-REVIEW-R2"])
        # bob's own PASS on the repaired payload never counts
        data["evidence"]["leanReviews"].append({"sha256": s2, "result": "PASS", "session": "sess-bob/review", "model": "m", "path": "r2"})
        self.assertIn("G001-LEAN-REVIEW-R2", {x["id"] for x in Q.derive(data)[0]})

    def test_audit_voids_a_done_recheck_by_the_repairing_reviewer(self):
        """LC-D74 r4 (G013 r2, a90468b): the round-1 reviewer repaired the batch, then re-checked it and released its
        review lease DONE before LC-D74 landed. The audit lists every review file of that worker on the batch (round 1
        and the re-check) and its review lease holds as void, never an independent worker's review, and the queue
        re-offers the re-check to another worker."""
        q = [{"id": "PW-DISC-" + c * 16, "title": c, "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": i,
              "proposedBatch": None, "sectors": [], "anchors": []} for i, c in enumerate("ab", 1)]
        s1, s2 = "1" * 64, "2" * 64
        ev = {"handoffs": [{"batch": "G001", "rev": 1, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [{"id": q[0]["id"], "sha256": s1}], "path": "x"},
                           {"batch": "G001", "rev": 2, "status": "READY", "session": "sess-bob2/repair", "worker": "Claude-bob",
                            "model": "claude-sonnet-5-6", "role": "REPAIR", "payloads": [{"id": q[0]["id"], "sha256": s2}], "path": "y"}],
              "audits": [], "depthReviews": [],
              "leanReviews": [{"sha256": s1, "result": "HOLD", "session": "sess-bob/review", "model": "m", "path": "reviews/LEAN/r1.json"},
                              {"sha256": s2, "result": "PASS", "session": "sess-bob/review", "model": "m", "path": "reviews/LEAN/r2.json"},
                              {"sha256": s1, "result": "PASS", "session": "sess-agent/review", "model": "m", "path": "reviews/LEAN/ok.json"}]}
        done = lambda uid: {"state": "DONE", "worker": "Claude-bob", "session": "sess-bob/review", "model": "claude-sonnet-5-6",  # noqa: E731
                            "token": 1, "role": "REVIEW", "releasedUtc": "2026-12-28T05:51:06Z",
                            "history": [{"worker": "Claude-bob", "session": "sess-bob/review", "model": "claude-sonnet-5-6",
                                         "role": "REVIEW", "token": 1, "end": "DONE"}]}
        lz = {"G001-LEAN-REVIEW-R1": done("R1"), "G001-LEAN-REVIEW-R2": done("R2")}
        data = {"lean": [], "depth": [], "queue": q, "scopes": [], "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
                "evidence": ev, "leases": lz, "workers": self.ws, "latestLedger": None}
        bv = A.batch_void("G001", data)
        self.assertEqual([r["file"] for r in bv["voidReviews"]], ["reviews/LEAN/r1.json", "reviews/LEAN/r2.json"])
        self.assertTrue(all(r["worker"] == "Claude-bob" and "SAME_WORKER" in r["why"] for r in bv["voidReviews"]))
        self.assertEqual(sorted(h["lease"] for h in bv["voidLeaseHolds"]), ["leases/G001-LEAN-REVIEW-R1.json", "leases/G001-LEAN-REVIEW-R2.json"])
        units = {x["id"]: x for x in Q.derive(data)[0]}
        u = [x for k, x in units.items() if k.startswith("G001-LEAN-REVIEW-R2-REDO")]
        self.assertEqual(len(u), 1, sorted(units))                      # re-offered, never counted as reviewed
        self.assertIn("void under LC-D74", u[0]["why"])
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(u[0], "Claude-bob", "sess-bob/review", "claude-sonnet-5-6", data)[1])
        self.assertTrue(Q.check_eligible(u[0], "Claude-agent", "sess-agent/review", "claude-opus-5-6", data)[0])
        with mock.patch.object(Q, "collect", return_value=data):
            doc = A.doc(data)
        self.assertEqual([b["batch"] for b in doc["batches"]], ["G001"])
        self.assertEqual(doc["summary"]["leanVoidReviews"], ["reviews/LEAN/r1.json", "reviews/LEAN/r2.json"])

    def lean_data(self, payloads_r1, reviews, extra_handoffs=(), leases=None):
        q = [{"id": "PW-DISC-" + c * 16, "title": c, "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": i,
              "proposedBatch": None, "sectors": [], "anchors": []} for i, c in enumerate("ab", 1)]
        ev = {"handoffs": [{"batch": "G001", "rev": 1, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": payloads_r1, "path": "x"}] + list(extra_handoffs),
              "audits": [], "depthReviews": [], "leanReviews": reviews}
        return q, {"lean": [], "depth": [], "queue": q, "scopes": [], "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
                   "evidence": ev, "leases": leases or {}, "workers": self.ws, "latestLedger": None}

    def test_recorder_independent_of_author_reviewer_and_repairer_by_worker(self):
        """LC-D74 r4 (Claude-Gauss: work_queue next offered G011-LEAN-RECORD to G011's author). The recorder must be a
        worker independent of the author, the reviewer and the repairer, whatever sub-session label it asks under."""
        a, b = "PW-DISC-" + "a" * 16, "PW-DISC-" + "b" * 16
        s1, s2 = "1" * 64, "2" * 64
        _q, data = self.lean_data([{"id": a, "sha256": s1}, {"id": b, "sha256": s2}],
                                  [{"sha256": s, "result": "PASS", "session": "sess-bob/review", "model": "m", "path": "r" + s[0]} for s in (s1, s2)])
        u = {x["id"]: x for x in Q.derive(data)[0]}["G001-LEAN-RECORD"]
        for w, sess in (("Claude-alice", "sess-alice/record-G001"), ("Claude-bob", "sess-bob2/record")):   # author; reviewer (other root)
            ok, why = Q.check_eligible(u, w, sess, "claude-opus-5-6", data)
            self.assertFalse(ok, w)
            self.assertIn("ROLE_CONFLICT", why)
        self.assertTrue(Q.check_eligible(u, "Claude-agent", "sess-agent/record", "claude-opus-5-6", data)[0])
        got, _sk = Q.pick("Claude-alice", "sess-alice/next", "claude-opus-5-6", data, n=5, at=T0)
        self.assertNotIn("G001-LEAN-RECORD", [x["id"] for x in got])
        # a repairer is an author too: an r2 repair by the agent makes it ineligible to record
        data["evidence"]["handoffs"].append({"batch": "G001", "rev": 2, "status": "READY", "session": "sess-agent/repair",
                                             "worker": "Claude-agent", "model": "claude-opus-5-6", "role": "REPAIR",
                                             "payloads": [{"id": a, "sha256": s1}, {"id": b, "sha256": s2}], "path": "y"})
        u = {x["id"]: x for x in Q.derive(data)[0]}.get("G001-LEAN-RECORD")
        if u:
            self.assertFalse(Q.check_eligible(u, "Claude-agent", "sess-agent/record", "claude-opus-5-6", data)[0])

    def test_followups_payload_never_blocks_a_passed_batch(self):
        """LC-D74 r4 (Claude-Gauss: G002 re-review reappears for the worker who passed it). A hand-off may carry
        followups-<batch> besides the dossiers; no review is written for it, so once every dossier has an independent
        PASS the batch goes to RECORD and the review is never re-offered (not even as -REDO<n> after its lease is DONE)."""
        a, b = "PW-DISC-" + "a" * 16, "PW-DISC-" + "b" * 16
        s1, s2, s3 = "1" * 64, "2" * 64, "3" * 64
        done = {"state": "DONE", "worker": "Claude-bob", "session": "sess-bob/review", "model": "claude-sonnet-5-6", "token": 1,
                "role": "REVIEW", "releasedUtc": T0, "history": [{"worker": "Claude-bob", "session": "sess-bob/review", "role": "REVIEW",
                                                                 "token": 1, "end": "DONE"}]}
        _q, data = self.lean_data([{"id": a, "sha256": s1}, {"id": b, "sha256": s2}, {"id": "followups-G001", "sha256": s3}],
                                  [{"sha256": s, "result": "PASS", "session": "sess-bob/review", "model": "m", "path": "r" + s[0]} for s in (s1, s2)],
                                  leases={"G001-LEAN-REVIEW-R1": done})
        ids = [x["id"] for x in Q.derive(data)[0] if x["batch"] == "G001"]
        self.assertEqual(ids, ["G001-LEAN-RECORD"])
        got, _sk = Q.pick("Claude-bob", "sess-bob/review", "claude-sonnet-5-6", data, n=5, at=T0)
        self.assertFalse([x for x in got if x["batch"] == "G001"])
        # one dossier still without a PASS: the review is still needed
        data["evidence"]["leanReviews"].pop()
        self.assertTrue([x for x in Q.derive(data)[0] if x["id"].startswith("G001-LEAN-REVIEW-R1")])

    def test_next_explains_the_wip_cap(self):
        """LC-D74 r4: open batches a worker may not clear still count against the WIP cap (it bounds unreviewed work for
        everyone), and `next` says so plainly with the numbers instead of a bare list of refusals."""
        a, b = "PW-DISC-" + "a" * 16, "PW-DISC-" + "b" * 16
        _q, data = self.lean_data([{"id": a, "sha256": "1" * 64}, {"id": b, "sha256": "2" * 64}], [])
        with mock.patch.object(Q, "wip_cap", return_value=1):
            got, sk = Q.pick("Claude-alice", "sess-alice/next", "claude-opus-5-6", data, n=5, at=T0)
            self.assertEqual(got, [])                                       # its own batch's review: refused; new authoring: capped
            lines = Q.block_summary("Claude-alice", "sess-alice/next", "claude-opus-5-6", data, sk, at=T0)
        self.assertTrue(lines[0].startswith("WIP_CAP 1 open batches >= cap 1"), lines)
        self.assertIn("1 of them Claude-alice may not clear", lines[0])
        self.assertIn("ROLE_CONFLICT", lines[1])

    def test_lease_takeover_of_ineligible_holder(self):
        d = tempfile.mkdtemp(prefix="lcd74-lease-")
        try:
            shutil.copytree(os.path.join(self.d, "config"), os.path.join(d, "config"))
            ok, msg, tok = L.claim("G001-LEAN-REVIEW-R2", "Claude-bob", "sess-bob/review", "claude-sonnet-5-6", root=d, at=T0, check_eligible=False)
            self.assertTrue(ok, msg)
            orig, orig_e = L._holder_ineligible, L._eligible
            try:
                L._holder_ineligible = lambda root, unit: (True, "ROLE_CONFLICT test")
                L._eligible = lambda *a: (True, "ok")
                ok, msg, _t = L.claim("G001-LEAN-REVIEW-R2", "Claude-bob", "sess-bob/review", "claude-sonnet-5-6", root=d, at="2026-12-28T10:05:00Z")
                self.assertFalse(ok)
                self.assertIn("HOLDER_INELIGIBLE", msg)
                ok, msg, t2 = L.claim("G001-LEAN-REVIEW-R2", "Claude-agent", "sess-agent/review", "claude-opus-5-6", root=d, at="2026-12-28T10:06:00Z")
                self.assertTrue(ok, msg)
                self.assertIn("no longer eligible", msg)
                self.assertEqual(t2, tok + 1)
                h = L.load("G001-LEAN-REVIEW-R2", d)["history"][-1]
                self.assertEqual((h["end"], h["worker"]), ("INELIGIBLE_TAKEN_OVER", "Claude-bob"))
                L._holder_ineligible = lambda root, unit: (False, "")
                ok, msg, _t = L.claim("G001-LEAN-REVIEW-R2", "Claude-alice", "sess-alice/x", "claude-opus-5-6", root=d, at="2026-12-28T10:07:00Z")
                self.assertIn("LEASE_HELD", msg)   # an eligible holder still blocks
            finally:
                L._holder_ineligible, L._eligible = orig, orig_e
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_rotation_spreads_workers(self):
        q = [{"id": f"PW-DISC-{i:016x}", "title": f"t{i}", "method": "NEEDS_DOSSIER", "needsDossier": True, "priorityRank": i,
              "proposedBatch": None, "sectors": [], "anchors": []} for i in range(1, 13)]
        data = {"lean": [], "depth": [], "queue": q, "scopes": [], "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
                "evidence": {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}, "leases": {}, "workers": self.ws,
                "latestLedger": None}
        firsts = {Q.pick(w, s, None, data, at=T0)[0][0]["id"] for w, s in (("Claude-alice", "sess-alice"), ("Claude-bob", "sess-bob"),
                                                                            ("Claude-agent", "sess-agent"), ("Claude-w1", "w1-s1"))}
        self.assertGreater(len(firsts), 1)                                    # workers asking together get different units
        top = {u["id"] for u in Q.pick("Claude-alice", "sess-alice", None, data, n=50, at=T0, rotate=False)[0][:max(Q.ROTATE_POOL, len(Q.active_claude(self.ws)))]}
        self.assertTrue(firsts <= top)                                        # only among the top eligible units
        self.assertEqual(Q.pick("Claude-bob", "sess-bob", None, data, at=T0)[0], Q.pick("Claude-bob", "sess-bob", None, data, at=T0)[0])


def gauss_void_fixture(d, n_rev1=1, n_rev2=1):
    """Copy into d real Claude-Gauss records with ONLY Gauss's own (void) reviews of them, never a later independent
    review (LC-D74 r2: the fixture must not depend on how far the re-check on the branch has come). Returns
    (rev1 batches, rev2 batches)."""
    for rel in (I.QUEUE, I.D73_FILE, ("scope", "V1-SCOPE-EXCLUSIONS.json"), ("research", "RP-DOSSIER-PURPOSE", "relevance.csv")):
        os.makedirs(os.path.join(d, *rel[:-1]), exist_ok=True)
        shutil.copy(os.path.join(ROOT, *rel), os.path.join(d, *rel))
    recs, revs = I.records(), I.reviews()
    pinned = {f for f, _s in rj(os.path.join(ROOT, *RH.PIN))["files"]}
    gauss_rv = {}
    for r in revs:
        if r["batch"] and r["file"] in pinned and str((r["doc"] or {}).get("reviewerSession") or "").split("/", 1)[0] == GAUSS:
            gauss_rv.setdefault(r["batch"], []).append(r)
    # LC-D74 r3 (found by tests/test_lc_d74_sweep.py): only records still as the owner ruled on them - the record a pinned
    # Gauss review judged, byte for byte - never one re-held, repaired (by Gauss or another worker) since
    same = lambda b: any((r["doc"].get("record") or {}).get("sha256") == recs[b]["sha256"] for r in gauss_rv.get(b, []))  # noqa: E731
    pick = lambda rev, n: [b for b in sorted(recs) if (recs[b]["doc"] or {}).get("revision") == rev  # noqa: E731
                           and (recs[b]["doc"] or {}).get("authorSession", "").split("/", 1)[0] == GAUSS and same(b)][:n]
    r1, r2 = pick(1, n_rev1), pick(2, n_rev2)
    os.makedirs(os.path.join(d, "scope", "ingest"), exist_ok=True)
    os.makedirs(os.path.join(d, "reviews", "INGEST"), exist_ok=True)
    for b in r1 + r2:
        shutil.copy(os.path.join(ROOT, "scope", "ingest", b + ".json"), os.path.join(d, "scope", "ingest", b + ".json"))
        for r in gauss_rv[b]:
            shutil.copy(os.path.join(ROOT, *r["file"].split("/")), os.path.join(d, *r["file"].split("/")))
    return r1, r2


class IngestRecheck(unittest.TestCase):
    """LC-D74b on a hermetic copy of real Gauss records and their (void) Gauss reviews."""
    def setUp(self):
        self.d, self.ws = registry()
        (self.rev1,), (self.rev2,) = gauss_void_fixture(self.d)

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def review(self, b, session, worker, result="PASS", ts=T0, model="claude-sonnet-5-6", named=True):
        rec = I.records(self.d)[b]
        labs = [{"id": x["id"], "method": x["proposedMethod"], "agree": result == "PASS", "note": "test"} for x in rec["doc"]["labels"]]
        body = {"schema": I.REVIEW_SCHEMA, "ingestBatch": b, "reviewerModel": model, "reviewerWorker": worker, "reviewerSession": session,
                "timestampUtc": ts, "record": {"file": rec["file"], "sha256": rec["sha256"], "revision": rec["doc"]["revision"]},
                "result": result, "labels": labs}
        if result == "HOLD":
            body["findings"] = [{"severity": "MAJOR", "text": "t", "fix": "f"}]
        name = f"REVIEW-{b}-r{rec['doc']['revision']}-{model}" + (f"-{worker}" if named else "") + ".json"
        wr(os.path.join(self.d, "reviews", "INGEST", name), body)
        return name

    @NoNetwork()
    def test_gauss_self_reviews_are_void_and_reoffered(self):
        v = I.view(self.d)
        for b in (self.rev1, self.rev2):
            self.assertEqual(v[b]["state"], "CLASSIFIED", b)                  # Gauss's PASS counts for nothing
            self.assertTrue(v[b]["voidReviews"])
            self.assertTrue(all(r["session"].startswith(GAUSS) for r in v[b]["voidReviews"]))
            self.assertIsNone(v[b]["requiredReviewer"])                      # a void round-1 HOLD fixes no re-check reviewer
        self.assertEqual(I.check(self.d), [])                                # the old files stay on the branch (history)
        units = Q.ingest_record_units(self.rev2, v[self.rev2], set(), (0,), None)
        self.assertEqual([u["id"] for u in units], [f"{self.rev2}-INGEST-REVIEW-R2"])  # the author's repair goes to another worker
        data = {"leases": {}, "workers": self.ws, "ingest": v, "evidence": {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}}
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(units[0], "Claude-Gauss", f"{GAUSS}/fresh-label", "claude-opus-5-6", data)[1])
        self.assertTrue(Q.check_eligible(units[0], "Claude-bob", "sess-bob/review", "claude-sonnet-5-6", data)[0])
        # an independent worker's PASS makes it REVIEWED (and recordable by a third worker)
        self.review(self.rev2, "sess-bob/review", "Claude-bob")
        v = I.view(self.d)
        self.assertEqual(v[self.rev2]["state"], "REVIEWED")
        self.assertEqual(I.check(self.d), [])

    @NoNetwork()
    def test_new_self_review_fails_check(self):
        self.review(self.rev1, f"{GAUSS}/another-label", "Claude-Gauss", ts="2026-12-28T06:00:00Z", model="claude-opus-5-6")
        errs = I.check(self.d)
        self.assertTrue(any("INGEST_SELF_REVIEW" in e and "SAME_SESSION_ROOT" in e for e in errs), errs)
        self.assertEqual(I.view(self.d)[self.rev1]["state"], "CLASSIFIED")

    @NoNetwork()
    def test_rewritten_revision_1_after_an_independent_hold(self):
        """LC-D72 r3 backlog MINOR 1: after an r1 HOLD the next record must be revision 2."""
        self.review(self.rev1, "sess-bob/review", "Claude-bob", result="HOLD")
        self.assertEqual(I.view(self.d)[self.rev1]["state"], "HOLD")
        p = os.path.join(self.d, "scope", "ingest", self.rev1 + ".json")
        d = rj(p)
        d["labels"][0]["evidence"] += " (rewritten, still revision 1)"
        wr(p, d)
        errs = I.check(self.d)
        self.assertTrue(any("INGEST_REVISION_AFTER_HOLD" in e for e in errs), errs)
        self.assertNotIn(self.rev1, I.view(self.d))

    @NoNetwork()
    def test_same_model_rereview_keeps_the_void_review(self):
        """LC-D74 r2 CRITICAL 2: a re-reviewer on Gauss's model writes its own file; Gauss's void review stays."""
        before = {os.path.basename(p): open(p, "rb").read() for p in glob.glob(os.path.join(self.d, "reviews", "INGEST", "*.json"))}
        self.assertTrue(before)
        name = self.review(self.rev1, "sess-agent/review", "Claude-agent", model="claude-opus-5-6")
        self.assertEqual(name, f"REVIEW-{self.rev1}-r1-claude-opus-5-6-Claude-agent.json")
        self.assertNotIn(name, before)
        for n, raw in before.items():                                         # every void review is still there, unchanged
            self.assertEqual(open(os.path.join(self.d, "reviews", "INGEST", n), "rb").read(), raw)
        v = I.view(self.d)[self.rev1]
        self.assertEqual(v["state"], "REVIEWED")
        self.assertTrue(v["voidReviews"])                                     # still listed (the audit keeps the pair)
        self.assertEqual(I.check(self.d), [])
        # an old-style name for a review from LC-D74, or a name carrying another worker, is refused
        os.remove(os.path.join(self.d, "reviews", "INGEST", name))
        self.review(self.rev1, "sess-agent/review", "Claude-agent", model="claude-sonnet-5-6", named=False)
        self.assertTrue(any("INGEST_REVIEW_NAME" in e for e in I.check(self.d)), I.check(self.d))
        os.remove(os.path.join(self.d, "reviews", "INGEST", f"REVIEW-{self.rev1}-r1-claude-sonnet-5-6.json"))
        n2 = self.review(self.rev1, "sess-agent/review", "Claude-agent", model="claude-sonnet-5-6")
        os.rename(os.path.join(self.d, "reviews", "INGEST", n2), os.path.join(self.d, "reviews", "INGEST", n2.replace("Claude-agent", "Claude-bob")))
        self.assertTrue(any("INGEST_REVIEW_NAME" in e and "Claude-bob" in e for e in I.check(self.d)), I.check(self.d))

    @NoNetwork()
    def test_repair_by_another_worker_keeps_the_original_author(self):
        """LC-D74 r2 backlog: a revision 2 by another worker names the revision-1 author, who stays an author."""
        p = os.path.join(self.d, "scope", "ingest", self.rev2 + ".json")
        d = rj(p)
        orig_s, orig_w = d["authorSession"], d["authorWorker"]
        d.update(authorSession="sess-bob/repair", authorWorker="Claude-bob", authorModel="claude-sonnet-5-6", timestampUtc=T0)
        wr(p, d)
        self.assertTrue(any("INGEST_RECORD_REPAIR" in e and "revision1AuthorSession" in e for e in I.check(self.d)), I.check(self.d))
        d["repair"].update(revision1AuthorSession=orig_s, revision1AuthorWorker=orig_w)
        wr(p, d)
        self.assertEqual(I.check(self.d), [])
        v = I.view(self.d)
        self.assertEqual(v[self.rev2]["authorSessions"], ["sess-bob/repair", orig_s])
        self.review(self.rev2, f"{GAUSS}/fresh-review", "Claude-Gauss", model="claude-opus-5-6")   # the original author reviews
        errs = I.check(self.d)
        self.assertTrue(any("INGEST_SELF_REVIEW" in e for e in errs), errs)
        self.assertEqual(I.view(self.d)[self.rev2]["state"], "CLASSIFIED")
        os.remove(os.path.join(self.d, "reviews", "INGEST", f"REVIEW-{self.rev2}-r2-claude-opus-5-6-Claude-Gauss.json"))
        v = I.view(self.d)
        u = Q.ingest_record_units(self.rev2, v[self.rev2], set(), (0,), None)[0]
        data = {"leases": {}, "workers": self.ws, "ingest": v, "evidence": {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}}
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(u, "Claude-Gauss", f"{GAUSS}/x", "claude-opus-5-6", data)[1])
        self.assertIn("ROLE_CONFLICT", Q.check_eligible(u, "Claude-bob", "sess-bob2/x", "claude-sonnet-5-6", data)[1])
        self.assertTrue(Q.check_eligible(u, "Claude-agent", "sess-agent/x", "claude-opus-5-6", data)[0])
        gal = {"workerName": "Claude", "recorderSession": "sess-alice/rec", "timestampUtc": T0, "globalAliasCovered": {
            "mapFile": "scope/ingest/" + self.rev2 + ".json", "mapAuthorSession": "sess-bob/repair", "review": {"session": f"{GAUSS}/rv"}}}
        orig = atlas_state.ROOT
        try:
            atlas_state.ROOT = self.d
            e = atlas_state.lc_d74_errors("G.json", gal, (W, self.ws))
        finally:
            atlas_state.ROOT = orig
        self.assertTrue(any("map author" in x and GAUSS in x and "map reviewer" in x for x in e), e)

    def test_uncertified_alias_anchor_never_offered_for_recording(self):
        """LC-D72 r3 backlog MINOR 2: an ALIAS to a code that is not certified is withheld (OWNER_BLOCKED)."""
        v = {"file": "scope/ingest/IG999.json", "revision": 1, "state": "REVIEWED", "requiredReviewer": None,
             "labels": [{"id": "PW-DISC-" + "a" * 16, "title": "x", "anchorOnetCodes": ["11-9199.00"], "method": "ALIAS"},
                        {"id": "PW-DISC-" + "b" * 16, "title": "y", "anchorOnetCodes": ["11-1011.00"], "method": "ALIAS"}]}
        us = Q.ingest_record_units("IG999", v, set(), (0,), {"certifiedCodes": ["11-1011.00"]})
        rec = [u for u in us if u["role"] == "RECORD"]
        self.assertEqual(rec[0]["ids"], ["PW-DISC-" + "b" * 16])
        blocked = [u for u in us if u["status"] == "OWNER_BLOCKED"]
        self.assertEqual(blocked[0]["ids"], ["PW-DISC-" + "a" * 16])
        self.assertIn("GALIAS_CANONICAL_UNCERTIFIED", blocked[0]["why"])


class GaussAuditOnBranch(unittest.TestCase):
    """The branch as it stands: invariants that hold however far the re-check has come."""
    @NoNetwork()
    def test_no_gauss_review_counts_and_gauss_is_never_offered_its_own_pairs(self):
        data = Q.collect()
        ws = data["workers"]
        gauss = [b for b, v in data["ingest"].items() if v["authorWorker"] == "Claude-Gauss"]
        self.assertTrue(gauss)
        for b in gauss:
            v = data["ingest"][b]
            for r in v["reviews"]:
                self.assertTrue(W.independent(r["session"], v["authorSession"], ws)[0], (b, r))
        units = [u for u in Q.derive(data)[0] if u["batch"] in set(gauss) and u["role"] in ("REVIEW", "RECORD") and u["status"] == "READY"]
        for u in units[:40]:
            self.assertFalse(Q.check_eligible(u, "Claude-Gauss", f"{GAUSS}/any-new-label", "claude-opus-5-6", data)[0], u["id"])
        got, _sk = Q.pick("Claude-Gauss", f"{GAUSS}/next", "claude-opus-5-6", data, n=50, at=T0)
        self.assertFalse([u["id"] for u in got if u["batch"] in set(gauss)])

    @NoNetwork()
    def test_an_independent_rereview_keeps_every_invariant(self):
        """LC-D74 r2 CRITICAL 1: the r1 tests broke as soon as one worker re-reviewed IG001. Here, on a copy of every
        ingest record and review, independent workers re-review the first pairs the queue offers (one on Gauss's own
        model): the pairs become REVIEWED, Gauss's void reviews stay on disk and in voidReviews, and the checks pass."""
        d, ws = registry()
        try:
            for rel in (("reviews", "INGEST"), ("reviews", "LEAN"), ("scope", "ingest")):
                shutil.copytree(os.path.join(ROOT, *rel), os.path.join(d, *rel))
            for rel in (RH.PIN, I.QUEUE, I.D73_FILE, ("scope", "V1-SCOPE-EXCLUSIONS.json"), ("research", "RP-DOSSIER-PURPOSE", "relevance.csv")):
                os.makedirs(os.path.join(d, *rel[:-1]), exist_ok=True)
                shutil.copy(os.path.join(ROOT, *rel), os.path.join(d, *rel))
            pinned = {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]}
            for r in I.reviews(d):   # back to the state the owner ruled on: only the pinned (pre-LC-D74) reviews, whatever has
                if r["file"] not in pinned:   # been re-reviewed on the branch since (the test never depends on that progress)
                    os.remove(os.path.join(d, *r["file"].split("/")))
            v = I.view(d)
            todo = [b for b in sorted(v) if v[b]["state"] == "CLASSIFIED" and v[b]["authorWorker"] == "Claude-Gauss"][:2]
            self.assertEqual(len(todo), 2)
            recs = I.records(d)
            for b, (w, sess, model) in zip(todo, (("Claude-w2", "w2-s1/review-" + todo[0], "claude-sonnet-5-6"),
                                                  ("Claude-agent", "sess-agent/review-" + todo[1], "claude-opus-5-6"))):
                rev = recs[b]["doc"]["revision"]
                wr(os.path.join(d, "reviews", "INGEST", RH.name("INGEST", b, "-", rev, model, w)), ingest_review_body(recs[b], w, sess, model))
            self.assertEqual(I.check(d), [])
            self.assertEqual(RH.check(d), [])
            v2 = I.view(d)
            for b in todo:
                self.assertEqual(v2[b]["state"], "REVIEWED", b)
                self.assertTrue(v2[b]["voidReviews"], b)
            gauss = {b for b, x in v2.items() if x["authorWorker"] == "Claude-Gauss"}
            self.assertTrue(all(v2[b]["voidReviews"] for b in gauss))         # the audit keeps listing every Gauss pair
        finally:
            shutil.rmtree(d, ignore_errors=True)

    @NoNetwork()
    def test_hold_then_repair_by_another_worker_then_independent_rereview(self):
        """LC-D74 r3 CRITICAL: Claude-w2 HOLDs a Gauss pair (revision 1), Claude-w3 (not the author) files revision 2 with
        the revision-1 author kept, and w2 (independent of w3 and of Gauss) re-checks it. Every check passes at each
        step, the audit calls the repair w3's (never the author's), and only w2 is offered the re-check."""
        d, ws = registry()
        try:
            for rel in (("reviews", "INGEST"), ("reviews", "LEAN"), ("scope", "ingest")):
                shutil.copytree(os.path.join(ROOT, *rel), os.path.join(d, *rel))
            for rel in (RH.PIN, I.QUEUE, I.D73_FILE, ("scope", "V1-SCOPE-EXCLUSIONS.json"), ("research", "RP-DOSSIER-PURPOSE", "relevance.csv")):
                os.makedirs(os.path.join(d, *rel[:-1]), exist_ok=True)
                shutil.copy(os.path.join(ROOT, *rel), os.path.join(d, *rel))
            pinned = {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]}
            for r in I.reviews(d):
                if r["file"] not in pinned:
                    os.remove(os.path.join(d, *r["file"].split("/")))
            v = I.view(d)
            b = next(x for x in sorted(v) if v[x]["state"] == "CLASSIFIED" and v[x]["authorWorker"] == "Claude-Gauss"
                     and v[x]["revision"] == 1)
            rec = I.records(d)[b]
            g_sess, g_w = rec["doc"]["authorSession"], rec["doc"]["authorWorker"]
            # 1. w2 holds revision 1
            hold = RH.name("INGEST", b, "-", 1, "claude-sonnet-5-6", "Claude-w2")
            body = ingest_review_body(rec, "Claude-w2", f"w2-s1/review-{b}", "claude-sonnet-5-6", result="HOLD")
            body["findings"] = [{"severity": "MAJOR", "text": "evidence cites no task statement", "fix": "cite Task IDs"}]
            wr(os.path.join(d, "reviews", "INGEST", hold), body)
            self.assertEqual((I.check(d), RH.check(d)), ([], []))
            self.assertEqual(I.view(d)[b]["state"], "HOLD")
            # 2. w3, not the author, repairs: revision 2 keeps the revision-1 author
            doc = json.loads(json.dumps(rec["doc"]))
            doc.update(revision=2, authorWorker="Claude-w3", authorSession=f"w3-s1/repair-{b}", authorModel="claude-opus-5-5",
                       timestampUtc="2026-12-28T10:05:00Z",
                       repair={"reviewFile": "reviews/INGEST/" + hold, "findings": ["evidence cites no task statement -> Task IDs cited"],
                               "revision1AuthorSession": g_sess, "revision1AuthorWorker": g_w})
            doc["labels"][0]["evidence"] += " (repair: Task IDs cited)"
            wr(os.path.join(d, "scope", "ingest", b + ".json"), doc)
            self.assertEqual((I.check(d), RH.check(d)), ([], []))
            v = I.view(d)[b]
            self.assertEqual((v["state"], v["requiredReviewer"]), ("CLASSIFIED", f"w2-s1/review-{b}"))
            self.assertEqual(v["authorSessions"], [f"w3-s1/repair-{b}", g_sess])
            rep = A.repair_attribution(v, ws)
            self.assertEqual((rep["repairByAuthor"], rep["repairWorker"], rep["revision1AuthorWorker"]), (False, "Claude-w3", "Claude-Gauss"))
            u = Q.ingest_record_units(b, v, set(), (0,), None)[0]
            self.assertEqual(u["id"], f"{b}-INGEST-REVIEW-R2")
            data = {"leases": {}, "workers": ws, "ingest": I.view(d),
                    "evidence": {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}}
            self.assertTrue(Q.check_eligible(u, "Claude-w2", f"w2-s1/review-{b}", "claude-sonnet-5-6", data)[0])  # the round-1 reviewer
            for w, s, m in (("Claude-Gauss", f"{GAUSS}/x", "claude-opus-5-6"), ("Claude-w3", "w3-s1/x", "claude-opus-5-5")):
                self.assertFalse(Q.check_eligible(u, w, s, m, data)[0], w)
            # 3. w2 re-checks revision 2: PASS
            wr(os.path.join(d, "reviews", "INGEST", RH.name("INGEST", b, "-", 2, "claude-sonnet-5-6", "Claude-w2")),
               ingest_review_body(I.records(d)[b], "Claude-w2", f"w2-s1/review-{b}", "claude-sonnet-5-6", ts="2026-12-28T10:10:00Z"))
            self.assertEqual((I.check(d), RH.check(d)), ([], []))
            v = I.view(d)[b]
            self.assertEqual(v["state"], "REVIEWED")
            self.assertTrue(v["voidReviews"])                                 # Gauss's own review stays void and listed
            self.assertFalse(A.repair_attribution(v, ws)["repairByAuthor"])
            # the same pair repaired by Gauss itself is still the author's repair
            doc.update(authorWorker=g_w, authorSession=f"{GAUSS}/repair-{b}", authorModel="claude-opus-5-6")
            wr(os.path.join(d, "scope", "ingest", b + ".json"), doc)
            v = I.view(d)[b]
            self.assertTrue(A.repair_attribution(v, ws)["repairByAuthor"])
        finally:
            shutil.rmtree(d, ignore_errors=True)

    @NoNetwork()
    def test_audit_file_lists_every_affected_unit(self):
        a = rj(os.path.join(ROOT, *A.OUT))
        self.assertEqual(A.render(a), A.render(A.doc()))                  # derived, current (D74_AUDIT_STALE otherwise)
        recs = I.records()
        gauss = {b for b, r in recs.items() if (r["doc"] or {}).get("authorWorker") == "Claude-Gauss"}
        gauss_reviews = [r for r in I.reviews() if r["batch"] in gauss and str((r["doc"] or {}).get("reviewerSession", "")).startswith(GAUSS)]
        listed = {x["batch"]: x for x in a["ingest"]}
        self.assertTrue(gauss <= set(listed))                               # all of Gauss's pairs (360 when ruled)
        self.assertEqual(sum(len(x["voidReviews"]) for x in a["ingest"]), a["summary"]["ingestVoidReviews"])
        self.assertGreaterEqual(a["summary"]["ingestVoidReviews"], len(gauss_reviews))
        # LC-D74 r3: a repair counts as the author's only when the repairer is the revision-1 author's WORKER; a revision 2
        # filed by another worker (repair.revision1AuthorSession names Gauss) is that worker's repair
        def by_author(doc):
            r1 = (doc.get("repair") or {}).get("revision1AuthorSession") or doc["authorSession"]
            return doc["revision"] == 2 and not W.independent(doc["authorSession"], r1, W.load_all())[0]
        self.assertEqual(a["summary"]["ingestRepairsByAuthor"], sum(1 for x in a["ingest"] if by_author(recs[x["batch"]]["doc"])))
        for x in a["ingest"]:
            doc = recs[x["batch"]]["doc"]
            self.assertEqual(x["repairByAuthor"], by_author(doc), x["batch"])
            if doc["revision"] == 2:
                self.assertEqual(x["repairWorker"], doc["authorWorker"], x["batch"])
            else:
                self.assertIsNone(x["repairWorker"], x["batch"])
        self.assertTrue(gauss)
        self.assertEqual(sorted(a["summary"]["leanBatchesChecked"]), [f"G{n:03d}" for n in range(1, 14)])
        if "G013" in a["summary"]["leanBatchesChecked"] and a["summary"]["leanBatchesChecked"]["G013"] == "AFFECTED":
            self.assertIn("G013", a["summary"]["batchesAffected"] + a["summary"]["historyPinnedUnchanged"])


class MergeWithLCD73a(unittest.TestCase):
    """LC-D74 r4: Claude-Gauss's LC-D73a (decisions/CL-OWNER-DECISION-20261228-D73-r1.json: 11 alias-of-an-alias labels
    get their own lean dossiers) and LC-D74 both hold. The 11 labels read NEEDS_DOSSIER (never an alias, never an owner
    question), but their dossier is offered only once the pair is REVIEWED by a worker independent of its author: Gauss's
    own reviews of those pairs are void like every other."""
    def sandbox(self):
        d, ws = registry()
        for rel in (("reviews", "INGEST"), ("reviews", "LEAN"), ("scope", "ingest")):
            shutil.copytree(os.path.join(ROOT, *rel), os.path.join(d, *rel))
        for rel in (RH.PIN, I.QUEUE, I.D73_FILE, ("scope", "V1-SCOPE-EXCLUSIONS.json"), ("research", "RP-DOSSIER-PURPOSE", "relevance.csv")):
            os.makedirs(os.path.join(d, *rel[:-1]), exist_ok=True)
            shutil.copy(os.path.join(ROOT, *rel), os.path.join(d, *rel))
        pinned = {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]}
        for r in I.reviews(d):            # only the reviews the owners ruled on (whatever the re-check has done since)
            if r["file"] not in pinned:
                os.remove(os.path.join(d, *r["file"].split("/")))
        return d, ws

    @NoNetwork()
    def test_owner_dossier_labels_wait_for_an_independent_review_then_go_lean(self):
        d, ws = self.sandbox()
        try:
            v = I.view(d)
            i = sorted(I.OWNER_DOSSIER)[0]
            b = [k for k, x in v.items() if i in {y["id"] for y in x["labels"]}][0]
            lab = [y for y in v[b]["labels"] if y["id"] == i][0]
            self.assertEqual((lab["method"], lab["needsDossier"]), ("NEEDS_DOSSIER", True))     # LC-D73a
            self.assertEqual(v[b]["state"], "CLASSIFIED")                                      # LC-D74b: Gauss's review is void
            self.assertTrue(all(r["session"].startswith(GAUSS) for r in v[b]["voidReviews"]))
            self.assertNotIn(i, I.entries(d))
            data = {"leases": {}, "workers": ws, "ingest": v, "lean": [], "certifiedCodes": None,
                    "evidence": {"handoffs": [], "audits": [], "depthReviews": [], "leanReviews": []}}
            us = Q.ingest_record_units(b, v[b], set(), (0,), data)
            self.assertEqual([u["id"] for u in us], [f"{b}-INGEST-REVIEW-R{v[b]['revision']}"])
            self.assertIn("ROLE_CONFLICT", Q.check_eligible(us[0], "Claude-Gauss", f"{GAUSS}/fresh", "claude-opus-5-6", data)[1])
            self.assertTrue(Q.check_eligible(us[0], "Claude-w2", "w2-s1/review", "claude-sonnet-5-6", data)[0])
            rec = I.records(d)[b]
            rev = rec["doc"]["revision"]
            wr(os.path.join(d, "reviews", "INGEST", RH.name("INGEST", b, "-", rev, "claude-sonnet-5-6", "Claude-w2")),
               ingest_review_body(rec, "Claude-w2", "w2-s1/review-" + b, "claude-sonnet-5-6"))
            self.assertEqual(I.check(d), [])
            self.assertEqual(RH.check(d), [])
            v = I.view(d)
            self.assertEqual(v[b]["state"], "REVIEWED")
            e = I.entries(d)[i]
            self.assertEqual((e["needsDossier"], e["recordable"]), (True, False))
            data["ingest"] = v
            us = Q.ingest_record_units(b, v[b], set(), (0,), data)
            self.assertFalse([u for u in us if u["class"] == "alias" and i in u["ids"]])         # never an owner question now
            self.assertTrue([u for u in us if u["id"] == "IL" + b[2:] + "-LEAN-AUTHOR" and i in u["ids"]], [u["id"] for u in us])
        finally:
            shutil.rmtree(d, ignore_errors=True)

    @NoNetwork()
    def test_gauss_decision_file_and_enforcement_entry_unchanged(self):
        """Never edited by this patch: Gauss's LC-D73 stands as recorded (a90468b)."""
        r = git(ROOT, "log", "--format=%H", "--", "decisions/CL-OWNER-DECISION-20261228-D73-r1.json", check=False)
        if r.returncode != 0 or not r.stdout.split():
            self.skipTest("no git history")
        first = r.stdout.split()[-1]
        b = subprocess.run(["git", "show", f"{first}:decisions/CL-OWNER-DECISION-20261228-D73-r1.json"], cwd=ROOT, capture_output=True).stdout
        with open(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261228-D73-r1.json"), "rb") as f:
            self.assertEqual(f.read(), b)
        g = rj(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261228-D73-r1.json"))
        self.assertEqual(g["alias"], "LC-D73")
        self.assertIn("ownerDossierLabels", g)
        ours = rj(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261228-D74-r1.json"))
        self.assertEqual((ours["alias"], ours["timestampUtc"]), ("LC-D74", "2026-12-28T05:50:00Z"))
        self.assertEqual(ours["ownerAnswers"][0]["verbatim"], "Different worker must check (Recommended)")
        self.assertEqual(sorted(ours["decisions"]), ["LC-D74a", "LC-D74b", "LC-D74c", "LC-D74d"])
        enf = rj(os.path.join(ROOT, "decisions", "ENFORCEMENT.json"))["entries"]
        self.assertIn("LC-D73a", enf["CL-OWNER-DECISION-20261228-D73-r1"]["note"])
        self.assertTrue(enf["CL-OWNER-DECISION-20261228-D74-r1"]["note"].startswith("LC-D74a"))


def ingest_review_body(rec, worker, session, model, result="PASS", ts=T0):
    labs = [{"id": x["id"], "method": x["proposedMethod"], "agree": result == "PASS", "note": "test"} for x in rec["doc"]["labels"]]
    return {"schema": I.REVIEW_SCHEMA, "unit": f"{rec['doc']['ingestBatch']}-INGEST-REVIEW-R{rec['doc']['revision']}",
            "ingestBatch": rec["doc"]["ingestBatch"], "reviewerModel": model, "reviewerWorker": worker, "reviewerSession": session,
            "timestampUtc": ts, "record": {"file": rec["file"], "sha256": rec["sha256"], "revision": rec["doc"]["revision"]},
            "result": result, "labels": labs}


def record_at(batch, want_sha):
    """The bytes of scope/ingest/<batch>.json at the commit where its sha256 was want_sha (git history), or None."""
    rel = f"scope/ingest/{batch}.json"
    r = git(ROOT, "log", "--format=%H", "--", rel, check=False)
    for h in (r.stdout.split() if r.returncode == 0 else []):
        b = subprocess.run(["git", "show", f"{h}:{rel}"], cwd=ROOT, capture_output=True).stdout
        if b and hashlib.sha256(b).hexdigest() == want_sha:
            return b
    return None


class ReviewHistory(unittest.TestCase):
    """LC-D74 r2 CRITICAL 2: review files are history; later ones are named per reviewer worker and round."""
    @classmethod
    def setUpClass(cls):
        cls.d, cls.ws = registry()
        for rel in (("reviews", "INGEST"), ("reviews", "LEAN"), ("scope", "ingest")):
            shutil.copytree(os.path.join(ROOT, *rel), os.path.join(cls.d, *rel))
        for rel in (RH.PIN, I.QUEUE, I.D73_FILE, ("scope", "V1-SCOPE-EXCLUSIONS.json"), ("research", "RP-DOSSIER-PURPOSE", "relevance.csv")):
            os.makedirs(os.path.join(cls.d, *rel[:-1]), exist_ok=True)
            shutil.copy(os.path.join(ROOT, *rel), os.path.join(cls.d, *rel))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def test_the_branch_passes_and_every_gauss_review_is_pinned(self):
        self.assertEqual(RH.check(ROOT), [])
        pinned = {f for f, _s in rj(os.path.join(ROOT, *RH.PIN))["files"]}
        own = {b for b, x in I.records().items() if str((x["doc"] or {}).get("authorSession") or "").startswith(GAUSS)}
        gauss = [r["file"] for r in I.reviews() if r["batch"] in own and str((r["doc"] or {}).get("reviewerSession") or "").startswith(GAUSS)]
        self.assertTrue(gauss)
        self.assertTrue(set(gauss) <= pinned)                                 # Gauss's 398 void reviews stay as history
        self.assertTrue(any(f.startswith("reviews/LEAN/") and "G013" in f for f in pinned))

    @NoNetwork()
    def test_overwrite_removal_and_foreign_names_refused(self):
        d = self.d
        self.assertEqual(RH.check(d), [])
        rec = I.records(d)
        pinned = {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]}
        # a pinned (pre-LC-D74) Gauss review, never a later one: the branch gains independent reviews as the re-check goes on
        # LC-D74 r3: independent of the live records too. The pair may since have been held and repaired (revision 2 by
        # another worker): prefer a pair still at the revision the pinned review judged, else put the pinned revision
        # back in the sandbox from git history; either way drop the pair's later (unpinned) reviews.
        cands = [r for r in I.reviews(d) if r["file"] in pinned and r["batch"] in rec
                 and str((r["doc"] or {}).get("reviewerSession") or "").startswith(GAUSS)]
        self.assertTrue(cands)
        same = [r for r in cands if (r["doc"].get("record") or {}).get("sha256") == rec[r["batch"]]["sha256"]]
        old = (same or cands)[0]
        b = old["batch"]
        if not same:
            raw_rec = record_at(b, old["doc"]["record"]["sha256"])
            if raw_rec is None:
                self.skipTest(f"the revision of {b} that the pinned review judged is not in this checkout's history")
            with open(os.path.join(d, "scope", "ingest", b + ".json"), "wb") as f:
                f.write(raw_rec)
        for r in I.reviews(d):
            if r["batch"] == b and r["file"] not in pinned:
                os.remove(os.path.join(d, *r["file"].split("/")))
        rec = I.records(d)
        self.assertEqual(rec[b]["sha256"], old["doc"]["record"]["sha256"])
        p_old = os.path.join(d, *old["file"].split("/"))
        raw = open(p_old, "rb").read()
        try:
            # the r1 bug: a same-model re-reviewer writes over Gauss's void review
            wr(p_old, ingest_review_body(rec[b], "Claude-agent", "sess-agent/review", old["model"]))
            self.assertTrue(any("REVIEW_HISTORY_ALTERED" in e and "overwritten" in e for e in RH.check(d)), RH.check(d)[:3])
            os.remove(p_old)
            self.assertTrue(any("REVIEW_HISTORY_ALTERED" in e and "removed" in e for e in RH.check(d)))
        finally:
            with open(p_old, "wb") as f:
                f.write(raw)
        good = os.path.join(d, "reviews", "INGEST", RH.name("INGEST", b, "-", old["rev"], old["model"], "Claude-agent"))
        wr(good, ingest_review_body(rec[b], "Claude-agent", "sess-agent/review", old["model"]))
        lean = os.path.join(d, "reviews", "LEAN", RH.name("LEAN", "PW-DISC-" + "a" * 16, "G999", 2, "claude-sonnet-5-6", "Claude-bob"))
        wr(lean, {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": "sess-bob2/review", "reviewerModel": "claude-sonnet-5-6",
                  "payload": {"file": "x", "sha256": "0" * 64}, "result": "PASS", "findings": [], "timestampUtc": T0})
        try:
            self.assertEqual(RH.check(d), [])
            self.assertEqual(I.check(d), [])
            # a file named for another worker, an unnamed one, or a model that disagrees
            for bad, body in ((good.replace("Claude-agent", "Claude-bob"), ingest_review_body(rec[b], "Claude-agent", "sess-agent/review", old["model"])),
                              (os.path.join(d, "reviews", "INGEST", f"REVIEW-{b}-r{old['rev']}-claude-sonnet-4-9.json"),
                               ingest_review_body(rec[b], "Claude-agent", "sess-agent/review", "claude-sonnet-4-9")),
                              (lean.replace("Claude-bob", "Claude-alice"), rj(lean)),
                              (lean.replace("claude-sonnet-5-6", "claude-opus-5-6"), rj(lean))):
                self.assertFalse(os.path.exists(bad), bad)                    # never a pinned file
                wr(bad, body)
                try:
                    self.assertTrue(any("REVIEW_NAME" in e for e in RH.check(d)), (bad, RH.check(d)))
                finally:
                    os.remove(bad)
        finally:
            os.remove(good)
            os.remove(lean)
        self.assertEqual(RH.check(d), [])


class ReviewKinds(unittest.TestCase):
    """LC-D74 r3 REGRESSION: review_history accepts every legitimate review kind with the naming rule that applies to it,
    and refuses only overwrites of pinned files and new files that break those rules."""
    USED = ("REVIEW-LC-D73-r", "REVIEW-LC-D75", "REVIEW-LC-D74b", "REVIEW-GALIAS-r6", "REVIEW-CL-ONET-ALLOTHER-ALIASES-20261230",
            "REVIEW-CL-CORRECTION-D75", "REVIEW-lane-check-d75", "REVIEW-PW-DISC-aaaaaaaaaaaaaaaa", "REVIEW-11-1011.00-IL001",
            "REVIEW-11-1011.00-D901", "REVIEW-whatever", ".hidden", "REVIEW-IG901")

    @classmethod
    def setUpClass(cls):
        """A sandbox independent of how the branch moves on (the r3 sweep found these tests failing once REVIEW-LC-D73-r1
        and a GALIAS r6 were committed): the branch's review files minus every later one and every name used here, under a
        sandbox pin of exactly what is left (RH.PIN_SHA256 patched for the class)."""
        cls.d, cls.ws = registry()
        for rel in (("reviews", "INGEST"), ("reviews", "LEAN")):
            shutil.copytree(os.path.join(ROOT, *rel), os.path.join(cls.d, *rel))
        pinned = {f for f, _s in rj(os.path.join(ROOT, *RH.PIN))["files"]}
        for f, _h in RH.current(cls.d):
            if (f not in pinned and os.path.basename(f) not in RH.PLACEHOLDERS) or os.path.basename(f).startswith(cls.USED):
                os.remove(os.path.join(cls.d, *f.split("/")))
        os.makedirs(os.path.join(cls.d, "scope"), exist_ok=True)
        raw = RH.render_pin([x for x in RH.current(cls.d) if os.path.basename(x[0]) not in RH.PLACEHOLDERS])
        with open(os.path.join(cls.d, *RH.PIN), "wb") as f:
            f.write(raw)
        cls.patcher = mock.patch.object(RH, "PIN_SHA256", hashlib.sha256(raw).hexdigest())
        cls.patcher.start()

    @classmethod
    def tearDownClass(cls):
        cls.patcher.stop()
        shutil.rmtree(cls.d, ignore_errors=True)

    def lean(self, name, body):
        p = os.path.join(self.d, "reviews", "LEAN", name)
        self.assertFalse(os.path.exists(p), name)
        wr(p, body)
        return p

    def ok(self, name, body):
        p = self.lean(name, body)
        try:
            self.assertEqual(RH.check(self.d), [], name)
        finally:
            os.remove(p)

    def refused(self, name, body, code="REVIEW_NAME"):
        p = self.lean(name, body)
        try:
            errs = RH.check(self.d)
            self.assertTrue(any(code in e and name in e for e in errs), (name, errs))
        finally:
            os.remove(p)

    def patch_body(self, rid, result="HOLD"):
        return {"reviewId": rid, "reviewer": "independent review agent (not the builder)", "reviewerModel": "claude-sonnet-5-6",
                "patchSha256": "0" * 64, "result": result, "findings": [], "backlog": [], "verified": [], "prepush": "PREPUSH_OK"}

    def dossier_body(self, session, model="claude-sonnet-5-6", payload="LEAN-PW-DISC-aaaaaaaaaaaaaaaa-G901r1.json"):
        return {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": session, "reviewerModel": model,
                "payload": {"file": payload, "sha256": "1" * 64}, "result": "PASS", "findings": [], "timestampUtc": T0}

    def test_branch_passes(self):
        self.assertEqual(RH.check(self.d), [])

    def test_patch_and_lc_reviews(self):
        """The coordinator's patch reviews (REVIEW-LC-D73-r1/r2/r3 and slugged forms, as for LC-D68/D69)."""
        for n in ("REVIEW-LC-D73-r1.json", "REVIEW-LC-D73-r2.json", "REVIEW-LC-D73-r3.json", "REVIEW-LC-D75-r1.json",
                  "REVIEW-LC-D74b-r1.json", "REVIEW-LC-D75-test-hermetic-r2.json", "REVIEW-LC-D75-depth-patch-r1.json"):
            self.ok(n, self.patch_body(n[:-5]))
        self.refused("REVIEW-LC-D75-r1.json", {"reviewId": "REVIEW-LC-D75-r1", "findings": []})       # no verdict
        self.refused("REVIEW-LC-D75-r1.json", "not json")
        # a dossier review can never take a coordinator name to dodge the per-worker rule
        self.refused("REVIEW-LC-D75-r1.json", self.dossier_body("sess-bob/review"))

    def test_rename_note(self):
        """LC-D74 r4: a patch renamed at rebase keeps its reviews byte for byte; one note maps them (REVIEW_RENAME_NOTE)."""
        r1 = self.lean("REVIEW-LC-D73-r1.json", self.patch_body("REVIEW-LC-D73-r1", "HOLD"))
        try:
            h = hashlib.sha256(open(r1, "rb").read()).hexdigest()
            good = {"schema": RH.RENAME_SCHEMA, "fromAlias": "LC-D73", "toAlias": "LC-D75", "status": "RENAME_NOTE", "note": "renamed at rebase",
                    "reviews": [{"file": "reviews/LEAN/REVIEW-LC-D73-r1.json", "sha256": h}]}
            self.ok("REVIEW-LC-D75-RENAME-NOTE.json", good)
            self.refused("REVIEW-LC-D75-RENAME-NOTE.json", dict(good, reviews=[{"file": "reviews/LEAN/REVIEW-LC-D73-r1.json", "sha256": "0" * 64}]),
                         "REVIEW_RENAME_NOTE")                                   # bytes differ from the note
            self.refused("REVIEW-LC-D75-RENAME-NOTE.json", dict(good, toAlias="LC-D76"), "REVIEW_RENAME_NOTE")   # name and toAlias differ
            self.refused("REVIEW-LC-D75-RENAME-NOTE.json", dict(good, note=""), "REVIEW_RENAME_NOTE")
            self.refused("REVIEW-LC-D75-RENAME-NOTE.json", dict(good, reviews=[{"file": "reviews/LEAN/REVIEW-GALIAS-r5.json", "sha256": h}]),
                         "REVIEW_RENAME_NOTE")                                   # not a patch review of fromAlias
            self.refused("REVIEW-LC-D75-RENAME-NOTE.json", dict(good, reviews=[{"file": "reviews/LEAN/REVIEW-LC-D73-r2.json", "sha256": h}]),
                         "REVIEW_RENAME_NOTE")                                   # missing
            self.refused("REVIEW-LC-D75-RENAME-NOTES.json", good)                 # any other name: REVIEW_NAME
        finally:
            os.remove(r1)

    def test_galias_and_alias_map_reviews(self):
        g5 = rj(os.path.join(ROOT, "reviews", "LEAN", "REVIEW-GALIAS-r5.json"))
        self.ok("REVIEW-GALIAS-r6.json", dict(g5, payload={"file": "GALIAS-MAP-r6.json", "sha256": "2" * 64}))
        self.ok("REVIEW-CL-ONET-ALLOTHER-ALIASES-20261230-r5-lean.json", dict(g5, payload={"file": "CL-ONET-ALLOTHER-ALIASES-20261230-r5.json", "sha256": "3" * 64}))
        self.refused("REVIEW-GALIAS-r6.json", dict(g5, result=None, verdict=None))

    def test_correction_and_code_reviews(self):
        self.ok("REVIEW-CL-CORRECTION-D75-r1.json", {"reviewId": "REVIEW-CL-CORRECTION-D75-r1", "result": "PASS", "findings": []})
        self.ok("REVIEW-lane-check-d75-r1.json", {"schema": "peopleworks.atlas.code-review.v1", "result": "PASS"})

    def test_lean_and_depth_dossier_reviews(self):
        for name, sess, model in (("REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-r1-claude-sonnet-5-6-Claude-bob.json", "sess-bob/review", "claude-sonnet-5-6"),
                                  ("REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-r2-claude-opus-5-6-Claude-agent.json", "sess-agent/review", "claude-opus-5-6"),
                                  ("REVIEW-11-1011.00-IL001-r1-claude-sonnet-5-6-Claude-bob.json", "sess-bob2/review", "claude-sonnet-5-6"),
                                  ("REVIEW-11-1011.00-D901-r1-claude-opus-5-6-Claude-alice.json", "sess-alice/review", "claude-opus-5-6"),
                                  ("REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-r1-claude-opus-5-6-Claude.json", None, "claude-opus-5-6")):
            if sess is None:   # the coordinator's own registered "Claude" entry
                e = self.ws["Claude"]
                sess = W.prefixes(e)[0] + "/subagent-review"
            self.ok(name, self.dossier_body(sess, model))
        bob = self.dossier_body("sess-bob/review")
        self.refused("REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-r1-claude-sonnet-5-6-Claude-alice.json", bob)   # another worker's name
        self.refused("REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-r1-claude-opus-5-6-Claude-bob.json", bob)     # model disagrees
        self.refused("REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-claude-sonnet-5-6.json", bob)                 # old form, no worker/round
        self.refused("REVIEW-whatever.json", bob)

    def test_ingest_reviews(self):
        body = {"schema": I.REVIEW_SCHEMA, "reviewerWorker": "Claude-bob", "reviewerSession": "sess-bob/review",
                "reviewerModel": "claude-sonnet-5-6", "result": "PASS"}
        p = os.path.join(self.d, "reviews", "INGEST", "REVIEW-IG901-r1-claude-sonnet-5-6-Claude-bob.json")
        wr(p, body)
        try:
            self.assertEqual(RH.check(self.d), [])
        finally:
            os.remove(p)
        for bad in ("REVIEW-IG901-r1-claude-sonnet-5-6.json", "REVIEW-IG901-r1-claude-sonnet-5-6-Claude-alice.json", "REVIEW-GALIAS-r9.json"):
            p = os.path.join(self.d, "reviews", "INGEST", bad)
            wr(p, body)
            try:
                self.assertTrue(any("REVIEW_NAME" in e and bad in e for e in RH.check(self.d)), bad)
            finally:
                os.remove(p)

    def test_overwrite_dotfile_and_subdirectory_refused(self):
        p = os.path.join(self.d, "reviews", "LEAN", "REVIEW-GALIAS-r5.json")
        raw = open(p, "rb").read()
        try:
            wr(p, dict(json.loads(raw), notes=["rewritten"]))
            self.assertTrue(any("REVIEW_HISTORY_ALTERED" in e and "REVIEW-GALIAS-r5.json" in e for e in RH.check(self.d)))
            p2 = os.path.join(self.d, "reviews", "LEAN", "REVIEW-LC-D72-r3.json")
            raw2 = open(p2, "rb").read()
            wr(p2, self.patch_body("REVIEW-LC-D72-r3", "PASS"))             # a pinned patch review is history too
            self.assertTrue(any("REVIEW_HISTORY_ALTERED" in e and "REVIEW-LC-D72-r3.json" in e for e in RH.check(self.d)))
            with open(p2, "wb") as f:
                f.write(raw2)
        finally:
            with open(p, "wb") as f:
                f.write(raw)
        self.refused(".hidden.json", self.patch_body("x"))
        sub = os.path.join(self.d, "reviews", "LEAN", "sub")
        os.makedirs(sub)
        wr(os.path.join(sub, "REVIEW-LC-D75-r1.json"), self.patch_body("x"))
        try:
            self.assertTrue(any("REVIEW_NAME reviews/LEAN/sub" in e for e in RH.check(self.d)))
        finally:
            shutil.rmtree(sub)
        self.assertEqual(RH.check(self.d), [])


class ReviewHistoryGuards(unittest.TestCase):
    """LC-D74 r3 (review r2 backlog): a pushed review is never rewritten (check_diff), and the re-pin helper only adds."""
    @NoNetwork()
    def test_check_diff_refuses_rewrite_and_removal_of_a_pushed_review(self):
        d = tempfile.mkdtemp(prefix="lcd74-rhdiff-")
        try:
            git(d, "init", "-q", "-b", "atlas-coordination")
            wr(os.path.join(d, "reviews", "LEAN", "REVIEW-LC-D75-r1.json"), {"reviewId": "REVIEW-LC-D75-r1", "result": "HOLD"})
            wr(os.path.join(d, "reviews", "INGEST", "REVIEW-IG901-r1-claude-sonnet-5-6-Claude-bob.json"), {"result": "PASS"})
            git(d, "add", "-A")
            git(d, "commit", "-q", "-m", "pushed")
            git(d, "tag", "pushed")
            self.assertEqual(RH.check_diff("pushed", d), [])
            wr(os.path.join(d, "reviews", "LEAN", "REVIEW-LC-D75-r2.json"), {"reviewId": "REVIEW-LC-D75-r2", "result": "PASS"})
            self.assertEqual(RH.check_diff("pushed", d), [])                  # a new round is a new file: fine
            wr(os.path.join(d, "reviews", "LEAN", "REVIEW-LC-D75-r1.json"), {"reviewId": "REVIEW-LC-D75-r1", "result": "PASS"})
            os.remove(os.path.join(d, "reviews", "INGEST", "REVIEW-IG901-r1-claude-sonnet-5-6-Claude-bob.json"))
            errs = RH.check_diff("pushed", d)
            self.assertTrue(any("REVIEW-LC-D75-r1.json" in e and "rewritten" in e for e in errs), errs)
            self.assertTrue(any("REVIEW-IG901" in e and "removed" in e for e in errs), errs)
        finally:
            shutil.rmtree(d, ignore_errors=True)

    @NoNetwork()
    def test_repin_only_adds(self):
        d, _ws = registry()
        try:
            for rel in (("reviews", "INGEST"), ("reviews", "LEAN")):
                shutil.copytree(os.path.join(ROOT, *rel), os.path.join(d, *rel))
            os.makedirs(os.path.join(d, "tools"))
            for f in ("review_history.py", "worker.py"):
                shutil.copy(os.path.join(ROOT, "tools", f), os.path.join(d, "tools", f))
            os.makedirs(os.path.join(d, "scope"))
            shutil.copy(os.path.join(ROOT, *RH.PIN), os.path.join(d, *RH.PIN))
            pin0 = open(os.path.join(d, *RH.PIN), "rb").read()
            p = os.path.join(d, "reviews", "LEAN", "REVIEW-GALIAS-r5.json")
            raw = open(p, "rb").read()
            wr(p, dict(json.loads(raw), notes=["altered"]))
            with self.assertRaises(AssertionError) as cm:                    # an altered pinned file is never blessed
                d69_prefix.repin_review_history(d)
            self.assertIn("REPIN_REFUSED", str(cm.exception))
            with open(p, "wb") as f:
                f.write(raw)
            bad = os.path.join(d, "reviews", "LEAN", "REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-claude-sonnet-5-6.json")
            wr(bad, {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": "sess-bob/r", "reviewerModel": "claude-sonnet-5-6",
                     "payload": {"file": "LEAN-x-G901r1.json", "sha256": "1" * 64}, "result": "PASS"})
            with self.assertRaises(AssertionError):                          # nor a misnamed new one
                d69_prefix.repin_review_history(d)
            os.remove(bad)
            self.assertEqual(open(os.path.join(d, *RH.PIN), "rb").read(), pin0)   # refusals wrote nothing
            wr(os.path.join(d, "reviews", "LEAN", "REVIEW-LC-D75-r1.json"), {"reviewId": "REVIEW-LC-D75-r1", "result": "PASS"})
            d69_prefix.repin_review_history(d)
            files = {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]}
            self.assertIn("reviews/LEAN/REVIEW-LC-D75-r1.json", files)
            self.assertTrue({f for f, _s in json.loads(pin0)["files"]} <= files)
        finally:
            shutil.rmtree(d, ignore_errors=True)


class RebaseR4(unittest.TestCase):
    """LC-D74 r4 (rebase onto a90468b): legacy-named reviews pushed before the code landed are pinned only from a ref that
    predates it; the MANIFEST prefix re-pin only adds; the renamed patch's reviews stay byte for byte under a rename note."""
    @NoNetwork()
    def test_legacy_names_pinned_only_from_before_the_code_landed(self):
        d, _ws = registry()
        try:
            for rel in (("reviews", "INGEST"), ("reviews", "LEAN")):
                shutil.copytree(os.path.join(ROOT, *rel), os.path.join(d, *rel))
            os.makedirs(os.path.join(d, "scope"))
            shutil.copy(os.path.join(ROOT, *RH.PIN), os.path.join(d, *RH.PIN))
            pinned = {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]}
            for f, _h in RH.current(d):
                if f not in pinned and os.path.basename(f) not in RH.PLACEHOLDERS:
                    os.remove(os.path.join(d, *f.split("/")))
            body = {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": "sess-bob/r", "reviewerModel": "claude-sonnet-5-6",
                    "payload": {"file": "LEAN-PW-DISC-aaaaaaaaaaaaaaaa-G901r1.json", "sha256": "1" * 64}, "result": "PASS"}
            old = os.path.join(d, "reviews", "LEAN", "REVIEW-PW-DISC-aaaaaaaaaaaaaaaa-G901-claude-sonnet-5-6.json")
            wr(old, body)
            git(d, "init", "-q", "-b", "atlas-coordination")
            git(d, "add", "-A")
            git(d, "commit", "-q", "-m", "pushed under the old naming, before tools/review_history.py landed")
            git(d, "tag", "before")
            os.makedirs(os.path.join(d, "tools"))
            for f in ("review_history.py", "worker.py"):
                shutil.copy(os.path.join(ROOT, "tools", f), os.path.join(d, "tools", f))
            pin0 = open(os.path.join(d, *RH.PIN), "rb").read()
            with self.assertRaises(AssertionError):                           # without --legacy-from: refused
                d69_prefix.repin_review_history(d)
            local = os.path.join(d, "reviews", "LEAN", "REVIEW-PW-DISC-bbbbbbbbbbbbbbbb-G902-claude-sonnet-5-6.json")
            wr(local, dict(body, payload={"file": "LEAN-PW-DISC-bbbbbbbbbbbbbbbb-G902r1.json", "sha256": "2" * 64}))
            with self.assertRaises(AssertionError):                           # a misnamed file not on the ref: refused
                d69_prefix.repin_review_history(d, legacy_ref="before")
            os.remove(local)
            wr(old, dict(body, result="HOLD"))
            with self.assertRaises(AssertionError):                           # a legacy file changed since: refused
                d69_prefix.repin_review_history(d, legacy_ref="before")
            self.assertEqual(open(os.path.join(d, *RH.PIN), "rb").read(), pin0)
            wr(old, body)
            git(d, "add", "-A")
            git(d, "commit", "-q", "-m", "the code lands")
            git(d, "tag", "landed")
            with self.assertRaises(AssertionError):                           # a ref that has the code blesses nothing legacy
                d69_prefix.repin_review_history(d, legacy_ref="landed")
            d69_prefix.repin_review_history(d, legacy_ref="before")
            self.assertIn("reviews/LEAN/" + os.path.basename(old), {f for f, _s in rj(os.path.join(d, *RH.PIN))["files"]})
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_prefix_repin_only_adds(self):
        d = tempfile.mkdtemp(prefix="lcd74-pfx-")
        try:
            os.makedirs(os.path.join(d, "tools"))
            os.makedirs(os.path.join(d, "ledgers"))
            os.makedirs(os.path.join(d, "scope"))
            shutil.copy(os.path.join(ROOT, "tools", "atlas_state.py"), os.path.join(d, "tools", "atlas_state.py"))
            order = [{"file": f"CL-ADMIT-2026120{i}-A00{i}-r1.json", "sha256": str(i) * 64} for i in range(1, 4)]
            man = lambda o: wr(os.path.join(d, "ledgers", "MANIFEST.json"), {"order": o})  # noqa: E731
            man(order[:2])
            d69_prefix.repin_d74(d, add_only=True)
            man(order)
            d69_prefix.repin_d74(d, add_only=True)                            # a later ledger is added
            pin = open(os.path.join(d, *atlas_state.LC_D74_PREFIX), "rb").read()
            self.assertEqual(json.loads(pin)["entryCount"], 3)
            man([dict(order[0], sha256="9" * 64)] + order[1:])
            with self.assertRaises(AssertionError) as cm:                     # a pinned entry re-hashed: refused
                d69_prefix.repin_d74(d, add_only=True)
            self.assertIn("REPIN_REFUSED", str(cm.exception))
            man(order[1:])
            with self.assertRaises(AssertionError):                           # removed: refused
                d69_prefix.repin_d74(d, add_only=True)
            self.assertEqual(open(os.path.join(d, *atlas_state.LC_D74_PREFIX), "rb").read(), pin)
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_renamed_reviews_and_note_on_the_branch(self):
        note = rj(os.path.join(ROOT, "reviews", "LEAN", "REVIEW-LC-D74-RENAME-NOTE.json"))
        self.assertEqual((note["fromAlias"], note["toAlias"]), ("LC-D73", "LC-D74"))
        self.assertIn("this patch was renamed LC-D74 at rebase because LC-D73 was taken by a live owner decision recorded by "
                      "Claude-Gauss", note["note"])
        self.assertEqual([x["file"] for x in note["reviews"]], [f"reviews/LEAN/REVIEW-LC-D73-r{k}.json" for k in (1, 2, 3)])
        for x in note["reviews"]:
            with open(os.path.join(ROOT, *x["file"].split("/")), "rb") as f:
                self.assertEqual(hashlib.sha256(f.read()).hexdigest(), x["sha256"])
        self.assertEqual(rj(os.path.join(ROOT, "reviews", "LEAN", "REVIEW-LC-D73-r3.json"))["result"], "PASS")
        self.assertEqual([e for e in RH.check() if "RENAME" in e or "REVIEW-LC-D73-r" in e], [])


class LedgerGate(unittest.TestCase):
    """LC-D74d: ledgers after the pinned pre-D74 prefix need independent workers; the past stays valid."""
    @classmethod
    def setUpClass(cls):
        cls.d, cls.ws = registry()

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def ledger(self, author, reviewer, recorder, ts=T0):
        return {"workerName": "Claude", "recorderSession": recorder, "timestampUtc": ts,
                "leanCertified": [{"id": "PW-DISC-" + "a" * 16, "authorSession": author, "review": {"session": reviewer, "model": "m"}}]}

    def test_same_worker_roles_refused_independent_allowed(self):
        e = atlas_state.lc_d74_errors("X.json", self.ledger("sess-bob/author", "sess-bob2/review", "sess-agent/rec"), (W, self.ws))
        self.assertTrue(any("LC_D74_SAME_WORKER" in x and "SAME_WORKER Claude-bob" in x for x in e), e)
        e = atlas_state.lc_d74_errors("X.json", self.ledger("sess-alice/author", "sess-alice/review", "sess-agent/rec"), (W, self.ws))
        self.assertTrue(any("SAME_SESSION_ROOT" in x for x in e), e)
        e = atlas_state.lc_d74_errors("X.json", self.ledger("sess-alice/author", "sess-bob/review", "sess-bob2/rec"), (W, self.ws))
        self.assertTrue(any("reviewer" in x and "recorder" in x for x in e), e)
        self.assertEqual(atlas_state.lc_d74_errors("X.json", self.ledger("sess-alice/author", "sess-bob/review", "sess-agent/rec"), (W, self.ws)), [])
        e = atlas_state.lc_d74_errors("X.json", self.ledger("sess-alice/a", "sess-bob/r", "sess-agent/c", ts="2026-12-28T05:00:00Z"), (W, self.ws))
        self.assertTrue(any("LC_D74_BACKDATED" in x for x in e), e)
        depth = {"workerName": "Claude", "recorderSession": "sess-agent/rec", "timestampUtc": T0, "depthCertified": [{
            "id": "11-1011.00", "authorSession": "sess-alice/a", "attackAudit": {"auditorSession": "w2-s1/attack"},
            "keys": {"depthReviews": [{"session": "w3-s1/k1"}, {"session": "w3-author-G011/k2"}]}}]}
        e = atlas_state.lc_d74_errors("D.json", depth, (W, self.ws))
        self.assertTrue(any("reviewer key 1" in x and "reviewer key 2" in x and "Claude-w3" in x for x in e), e)
        gal = {"workerName": "Claude", "recorderSession": "sess-agent/rec", "timestampUtc": T0, "globalAliasCovered": {
            "mapFile": "scope/ingest/IG001.json", "mapAuthorSession": f"{GAUSS}/ingest-IG001", "review": {"session": f"{GAUSS}/rv"}}}
        e = atlas_state.lc_d74_errors("G.json", gal, (W, self.ws))
        self.assertTrue(any("map author" in x and "map reviewer" in x for x in e), e)

    def test_repairer_counts_as_author_in_the_ledger_gate(self):
        """LC-D74 r2 HIGH: the G013 pattern - w1 authored r1, Claude-Gauss reviewed r1, repaired r2 and then claims the
        r2 review. The ledger names only authorSession w1; the gate reads the repairer from the batch's hand-offs."""
        d = tempfile.mkdtemp(prefix="lcd74-g013-")
        orig = atlas_state.ROOT
        try:
            for rev, role, sess, w in ((1, "AUTHOR", "w1-s1/author-G999", "Claude-w1"), (2, "REPAIR", f"{GAUSS}/repair-G999", "Claude-Gauss")):
                wr(os.path.join(d, "wip", "G999", f"r{rev}", "HANDOFF.json"), {"schema": "peopleworks.atlas.wip-handoff.v1", "batch": "G999",
                                                                              "revision": rev, "role": role, "session": sess, "worker": w, "status": "READY"})
            atlas_state.ROOT = d
            self.assertEqual(atlas_state.batch_author_sessions("G999"), ["w1-s1/author-G999", f"{GAUSS}/repair-G999"])

            def led(reviewer, recorder="w3-s1/rec", batch_key="authorBatch"):
                x = {"id": "PW-DISC-" + "a" * 16, "authorSession": "w1-s1/author-G999", "review": {"session": reviewer, "model": "m"}}
                top = {"workerName": "Claude", "recorderSession": recorder, "timestampUtc": T0, "leanCertified": [x]}
                if batch_key == "authorBatch":
                    x["authorBatch"] = "G999"
                else:
                    top["batch"] = "G999"
                return top
            for key in ("authorBatch", "batch"):
                e = atlas_state.lc_d74_errors("L.json", led(f"{GAUSS}/review-G999", batch_key=key), (W, self.ws))
                self.assertTrue(any("LC_D74_SAME_WORKER" in x and "author" in x and "reviewer" in x and GAUSS in x for x in e), (key, e))
            e = atlas_state.lc_d74_errors("L.json", led("w2-s1/review-G999", recorder=f"{GAUSS}/rec"), (W, self.ws))
            self.assertTrue(any("author" in x and "recorder" in x and GAUSS in x for x in e), e)       # nor records it
            self.assertEqual(atlas_state.lc_d74_errors("L.json", led("w2-s1/review-G999"), (W, self.ws)), [])
            x = led("w2-s1/review-G999")
            x["leanCertified"][0]["repairSessions"] = ["w3-s1/repair"]                                     # an explicit repairer too
            self.assertTrue(any("author" in m and "recorder" in m for m in atlas_state.lc_d74_errors("L.json", x, (W, self.ws))))
        finally:
            atlas_state.ROOT = orig
            shutil.rmtree(d, ignore_errors=True)

    def test_depth_critical_from_a_non_independent_reviewer_still_goes_to_the_owner(self):
        """LC-D74 r2 backlog: the critical-finding check runs before the independence filter."""
        ev = {"handoffs": [{"batch": "D900", "rev": 1, "status": "READY", "session": "sess-alice/author", "worker": "Claude-alice",
                            "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [], "path": "x"}],
              "audits": [{"batch": "D900", "k": 1, "rev": 1, "verdict": "FIT", "session": "sess-agent/attack", "critical": False, "path": "a"}],
              "depthReviews": [{"batch": "D900", "rev": 1, "result": "HOLD", "session": "sess-alice/review", "model": "claude-sonnet-5-6",
                                "delta": False, "critical": True, "path": "r"}], "leanReviews": []}
        sc = [{"tag": "LC_DTEST", "decision": "x", "batches": [{"batch": "D900", "codes": ["11-1111.00"], "titles": ["A"], "order": 1}]}]
        data = {"lean": [], "depth": [], "queue": [], "scopes": sc, "onetLane": [], "globalsOnBranch": Q.GLOBAL_TOTAL,
                "evidence": ev, "leases": {}, "workers": self.ws, "latestLedger": None}
        us = {u["id"]: u for u in Q.derive(data)[0] if u["batch"] == "D900"}
        self.assertEqual(list(us), ["D900-DEPTH-OWNER"])
        self.assertEqual(us["D900-DEPTH-OWNER"]["status"], "OWNER_BLOCKED")

    @NoNetwork()
    def test_past_records_still_valid(self):
        man = atlas_state.load_manifest()
        errs = []
        n = atlas_state.d74_prefix(man["order"], errs)
        self.assertEqual(errs, [])
        pre = [e for e in man["order"] if str(rj(os.path.join(ROOT, "ledgers", e["file"])).get("timestampUtc") or "") < atlas_state.LC_D74_FROM]
        self.assertGreaterEqual(n, len(pre))                                 # every ledger before LC-D74 is in the pinned prefix
        r = subprocess.run([sys.executable, "tools/atlas_state.py", "--check"], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout[-800:])
        self.assertNotIn("LC_D74_", r.stdout)
        # the coordinator's attack+review history (D002, D117, D301-D313) is reported, never invalidated
        a = rj(os.path.join(ROOT, *A.OUT))
        for b in a["historyPinned"]:
            self.assertFalse([u for u in a["batches"] if u["batch"] == b["batch"]])

    def test_prefix_pin_in_a_sandbox(self):
        """The pin works like the LC-D69/D72 pins: altering it, or a pre-D74 ledger appended as history, behave."""
        d = tempfile.mkdtemp(prefix="lcd74-pin-")
        try:
            for sub in ("tools", "ledgers", "scope"):
                shutil.copytree(os.path.join(ROOT, sub), os.path.join(d, sub), symlinks=True)
            m = rj(os.path.join(d, "ledgers", "MANIFEST.json"))
            d69_prefix.repin_d74(d, count=len(m["order"]) - 1)
            raw = open(os.path.join(d, *atlas_state.LC_D74_PREFIX), "rb").read()
            self.assertEqual(rj(os.path.join(d, *atlas_state.LC_D74_PREFIX))["entryCount"], len(m["order"]) - 1)
            src = open(os.path.join(d, "tools", "atlas_state.py")).read()
            self.assertIn(hashlib.sha256(raw).hexdigest(), src)
        finally:
            shutil.rmtree(d, ignore_errors=True)


# --------------------------------------------------------------------------------------------- push contention

FAKE_PREPUSH = r'''#!/usr/bin/env bash
# test stand-in for tools/prepush.sh: regenerates the derived files, and is slow unless the cache matches
set -e
cd "$(dirname "$0")/.."
python3 tools/regen.py
if [ -n "${FAKE_RACE_DIR:-}" ] && [ ! -e .git/raced ]; then   # a peer pushes while this prepush runs: our push loses
  touch .git/raced
  ( cd "$FAKE_RACE_DIR" && git fetch -q origin && git reset -q --hard origin/atlas-coordination && echo '{"race": 1}' > leases/race.json \
    && git add -A && git commit -q -m "LC-D72c lease claim race" && git push -q origin atlas-coordination )
fi
if [ -n "${FAKE_EDIT:-}" ] && [ ! -e .git/edited ]; then      # the user edits a tracked file while this prepush runs
  touch .git/edited; echo "# edited during prepush" >> "$FAKE_EDIT"
fi
if [ -n "${FAKE_COMMIT:-}" ] && [ ! -e .git/committed ]; then  # the user commits while this prepush runs
  touch .git/committed; echo '{"late": 1}' > "$FAKE_COMMIT"; git add "$FAKE_COMMIT"; git commit -q -m "late commit"
fi
key=$(python3 tools/sync_push.py cache-key)
if [ "${KF_PREPUSH_CACHE:-0}" = "1" ] && python3 tools/sync_push.py cache-match; then
  echo fast >> .git/prepush-runs; echo "PREPUSH_OK (fast path: test)"; exit 0
fi
echo full >> .git/prepush-runs
sleep "${FAKE_FULL_SECONDS:-1.5}"
python3 tools/sync_push.py cache-save "$key"
echo PREPUSH_OK
'''
REGEN = r'''import json, os, glob
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.makedirs(os.path.join(root, "state"), exist_ok=True)
leases = sorted(os.path.basename(p) for p in glob.glob(os.path.join(root, "leases", "*.json")))
reviews = sorted(os.path.basename(p) for p in glob.glob(os.path.join(root, "reviews", "*.json")))
with open(os.path.join(root, "state", "SUMMARY.json"), "w") as f:
    json.dump({"leases": leases, "reviews": reviews}, f, indent=1)
with open(os.path.join(root, "constitution", "INGESTION-STATE.json"), "w") as f:
    json.dump({"n": len(leases) + len(reviews)}, f)
'''


class PushContention(unittest.TestCase):
    def setUp(self):
        self.base = tempfile.mkdtemp(prefix="lcd74-push-")
        self.bare = os.path.join(self.base, "origin.git")
        git(self.base, "init", "-q", "--bare", "-b", "atlas-coordination", self.bare)
        seed = os.path.join(self.base, "seed")
        git(self.base, "clone", "-q", self.bare, seed)
        git(seed, "checkout", "-q", "-b", "atlas-coordination")
        os.makedirs(os.path.join(seed, "tools"))
        os.makedirs(os.path.join(seed, "constitution"))
        for f in ("sync_push.py", "sync_push.sh"):
            shutil.copy(os.path.join(ROOT, "tools", f), os.path.join(seed, "tools", f))
        wr(os.path.join(seed, "tools", "prepush.sh"), FAKE_PREPUSH)
        os.chmod(os.path.join(seed, "tools", "prepush.sh"), 0o755)
        os.chmod(os.path.join(seed, "tools", "sync_push.sh"), 0o755)
        wr(os.path.join(seed, "tools", "regen.py"), REGEN)
        wr(os.path.join(seed, "tools", "gate.py"), "X = 1\n")
        wr(os.path.join(seed, "config", "workers", "Claude-me.json"), {"name": "Claude-me"})
        wr(os.path.join(seed, "config", "workers", "Claude-peer.json"), {"name": "Claude-peer"})
        wr(os.path.join(seed, "config", "DOSSIER-BOTTLENECK-LEDGER.json"), {"bounds": [1], "latestMeasured": {"m": 1}})
        wr(os.path.join(seed, "constitution", "chapters", "C02.md"), "head\n<!-- LC-LIVE:BEGIN:X -->\nv1\n<!-- LC-LIVE:END:X -->\ntail\n")
        os.makedirs(os.path.join(seed, "leases"))
        wr(os.path.join(seed, "leases", "L0.json"), {"n": 0})
        subprocess.run([sys.executable, "tools/regen.py"], cwd=seed, check=True)
        git(seed, "add", "-A")
        git(seed, "commit", "-q", "-m", "seed")
        git(seed, "push", "-q", "origin", "atlas-coordination")
        self.me = os.path.join(self.base, "me")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, self.me)

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def peer(self, name, n, every, stop, touch=None):
        d = os.path.join(self.base, name)
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, d)
        for i in range(n):
            if stop.is_set():
                break
            for _try in range(20):
                git(d, "fetch", "-q", "origin")
                git(d, "reset", "-q", "--hard", "origin/atlas-coordination")
                wr(os.path.join(d, "leases", f"{name}-{i}.json"), {"by": name, "i": i})
                if touch and i == touch[0]:
                    wr(os.path.join(d, *touch[1].split("/")), touch[2])
                subprocess.run([sys.executable, "tools/regen.py"], cwd=d, check=True)   # peers commit derived files too
                git(d, "add", "-A")
                git(d, "commit", "-q", "-m", f"LC-D72c lease claim {name}-{i}")
                if git(d, "push", "-q", "origin", "atlas-coordination", check=False).returncode == 0:
                    break
            time.sleep(every)

    def my_commits(self, stacked_regen=2):
        """A review commit plus leftover regenerate-only commits from earlier lost rounds (the SYSTEM_ISSUES case)."""
        wr(os.path.join(self.me, "reviews", "REVIEW-X.json"), {"result": "PASS"})
        git(self.me, "add", "-A")
        git(self.me, "commit", "-q", "-m", "review X")
        for k in range(stacked_regen):
            subprocess.run([sys.executable, "tools/regen.py"], cwd=self.me, check=True)
            wr(os.path.join(self.me, "state", "SUMMARY.json"), {"stale": k})
            git(self.me, "add", "-A")
            git(self.me, "commit", "-q", "-m", SP.REGEN_MSG)

    def sync(self, **extra):
        e = dict(os.environ, **GIT_ENV)
        e.update(KF_WORKER="Claude-me", KF_SYNC_BACKOFF="0.3", KF_SYNC_BACKOFF_MAX="1", KF_SYNC_ROUNDS="25", FAKE_FULL_SECONDS="1.5")
        e.update(extra)
        return subprocess.run(["tools/sync_push.sh"], cwd=self.me, capture_output=True, text=True, env=e, timeout=300)

    def runs(self):
        p = os.path.join(self.me, ".git", "prepush-runs")
        return open(p).read().split() if os.path.exists(p) else []

    @NoNetwork()
    def test_race_with_two_peers_pushing_leases_converges(self):
        self.my_commits()
        stop = threading.Event()
        peers = [threading.Thread(target=self.peer, args=(n, 8, 0.4, stop)) for n in ("peer1", "peer2")]
        for t in peers:
            t.start()
        time.sleep(0.5)
        try:
            r = self.sync()
        finally:
            stop.set()
            for t in peers:
                t.join()
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 0, out)
        self.assertIn("SYNC_PUSH_OK", out)
        self.assertNotIn("STUCK", out)
        self.assertIn("dropped 2 regenerate-only commit(s)", out)
        runs = self.runs()
        # LC-D76 r4: every round after a lost race is a full prepush (the fetch moved origin/atlas-coordination: a new key)
        self.assertIn("lost the push race", out)                               # it did lose at least once while peers pushed
        self.assertEqual(runs.count("fast"), 0, (runs, out))
        self.assertEqual(runs.count("full"), out.count("lost the push race") + 1, (runs, out))
        git(self.me, "fetch", "-q", "origin")
        log = git(self.me, "log", "--format=%s", "origin/atlas-coordination").stdout.splitlines()
        self.assertEqual(log.count("review X"), 1)
        mine = git(self.me, "log", "--format=%s", "origin/atlas-coordination", "--author=lc-d74-test").stdout
        self.assertLessEqual(log[:2].count(SP.REGEN_MSG), 1)                  # at most one regenerate commit, at the tip
        self.assertEqual(git(self.me, "status", "--porcelain", "--untracked-files=no").stdout.strip(), "")  # nothing dirty
        self.assertFalse(os.path.isdir(os.path.join(self.me, ".git", "rebase-merge")))
        self.assertEqual(git(self.me, "rev-list", "--merges", "origin/atlas-coordination").stdout.strip(), "")   # linear history
        summ = json.loads(git(self.me, "show", "origin/atlas-coordination:state/SUMMARY.json").stdout)
        self.assertIn("REVIEW-X.json", summ["reviews"])                        # derived files regenerated, not merged
        self.assertTrue(mine)

    @NoNetwork()
    def test_cached_prepush_soundness(self):
        """LC-D76 r4: the fast-path key changes with ANY file (leases/, wip/, derived files and another worker's entry
        too: nothing is left out any more), with HEAD or any ref, and with the environment; the same checkout, refs and
        environment give the same key."""
        with env(KF_WORKER="Claude-me"):
            k0 = SP.cache_key(self.me)
            self.assertEqual(SP.cache_key(self.me), k0)
            changed = [("leases/L9.json", "{}"), ("wip/G1/r1/HANDOFF.json", "{}"), ("state/SUMMARY.json", "{}"),
                       ("constitution/INGESTION-STATE.json", "{}"), ("config/workers/Claude-peer.json", '{"name": "Claude-peer", "x": 1}'),
                       ("config/DOSSIER-BOTTLENECK-LEDGER.json", '{"bounds": [1], "latestMeasured": {"m": 2}}'),
                       ("constitution/chapters/C02.md", "head\n<!-- LC-LIVE:BEGIN:X -->\nv2\n<!-- LC-LIVE:END:X -->\ntail\n"),
                       ("tools/gate.py", "X = 2\n"), ("tests/t.py", "1\n"), ("ledgers/L.json", "{}"), ("reviews/R.json", "{}"),
                       ("scope/S.json", "{}"), ("decisions/D.json", "{}"), ("config/workers/Claude-me.json", '{"name": "Claude-me", "x": 1}')]
            for path, body in changed:
                p = os.path.join(self.me, *path.split("/"))
                old = open(p).read() if os.path.exists(p) else None
                wr(p, body)
                self.assertNotEqual(SP.cache_key(self.me), k0, path)
                if old is None:
                    os.remove(p)
                    d = os.path.dirname(p)
                    while d != self.me and not os.listdir(d):
                        os.rmdir(d)
                        d = os.path.dirname(d)
                else:
                    wr(p, old)
                self.assertEqual(SP.cache_key(self.me), k0, path)
            head = git(self.me, "rev-parse", "HEAD").stdout.strip()
            for ref in ("refs/remotes/origin/atlas-coordination", "refs/heads/atlas-leases", "refs/remotes/origin/atlas-leases"):
                git(self.me, "update-ref", ref, git(self.me, "commit-tree", "-p", head, "-m", ref,
                                                    git(self.me, "rev-parse", "HEAD^{tree}").stdout.strip()).stdout.strip())
                self.assertNotEqual(SP.cache_key(self.me), k0, ref)
        with env(KF_WORKER="Claude-other"):
            self.assertNotEqual(SP.cache_key(self.me), SP.cache_key(self.me, files=["x"]))

    @NoNetwork()
    def test_incoming_tools_change_forces_a_full_prepush(self):
        self.my_commits(stacked_regen=0)
        stop = threading.Event()
        # the peer pushes lease commits, one of which also changes tools/gate.py: the next round must run the full prepush
        t = threading.Thread(target=self.peer, args=("peer1", 6, 0.5, stop, (1, "tools/gate.py", "X = 99\n")))
        t.start()
        time.sleep(0.3)
        try:
            r = self.sync(FAKE_FULL_SECONDS="2")
        finally:
            stop.set()
            t.join()
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 0, out)
        git(self.me, "fetch", "-q", "origin")
        self.assertIn("X = 99", git(self.me, "show", "origin/atlas-coordination:tools/gate.py").stdout)
        runs = self.runs()
        # every round is a full one (LC-D76 r4: incoming commits move origin/atlas-coordination, a new key each time)
        self.assertEqual(runs.count("fast"), 0, (runs, out))
        self.assertGreaterEqual(runs.count("full"), 2 if "lost the push race" in out else 1, (runs, out))
        # the last full run was recorded, but the pushed tip is NOT covered by it: the regenerate commit and the push
        # moved HEAD and origin/atlas-coordination after the check, so the next prepush is a full run again
        self.assertTrue(SP.cache_load(self.me)["runs"])
        with env(**GIT_ENV, KF_WORKER="Claude-me", KF_SYNC_BACKOFF="0.3", KF_SYNC_BACKOFF_MAX="1", KF_SYNC_ROUNDS="25"):
            self.assertFalse(SP.cache_match(SP.cache_key(self.me), self.me))

    @NoNetwork()
    def test_real_conflict_aborts_cleanly(self):
        wr(os.path.join(self.me, "tools", "gate.py"), "X = 'mine'\n")
        git(self.me, "add", "-A")
        git(self.me, "commit", "-q", "-m", "my gate")
        other = os.path.join(self.base, "other")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, other)
        wr(os.path.join(other, "tools", "gate.py"), "X = 'theirs'\n")
        git(other, "add", "-A")
        git(other, "commit", "-q", "-m", "their gate")
        git(other, "push", "-q", "origin", "atlas-coordination")
        r = self.sync()
        self.assertEqual(r.returncode, 1)
        self.assertIn("SYNC_PUSH_REAL_CONFLICT tools/gate.py", r.stdout)
        self.assertFalse(os.path.isdir(os.path.join(self.me, ".git", "rebase-merge")))    # never left mid-rebase
        self.assertEqual(git(self.me, "diff", "--name-only", "--diff-filter=U").stdout.strip(), "")
        self.assertEqual(git(self.me, "log", "-1", "--format=%s").stdout.strip(), "my gate")  # your commit is kept

    def race_clone(self):
        d = os.path.join(self.base, "racer")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, d)
        return d

    @NoNetwork()
    def test_edit_during_prepush_is_never_lost_or_pushed(self):
        """LC-D74 r2 HIGH: a tracked file edited while prepush runs stops the push; the edit stays in the tree."""
        self.my_commits(stacked_regen=1)
        r = self.sync(FAKE_EDIT="tools/gate.py")
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 1, out)
        self.assertIn("SYNC_PUSH_DIRTY", out)
        self.assertIn("tools/gate.py", out)
        self.assertIn("# edited during prepush", open(os.path.join(self.me, "tools", "gate.py")).read())
        git(self.me, "fetch", "-q", "origin")
        self.assertNotIn("review X", git(self.me, "log", "--format=%s", "origin/atlas-coordination").stdout)   # nothing pushed
        self.assertEqual(git(self.me, "status", "--porcelain", "--untracked-files=no").stdout.split(), ["M", "tools/gate.py"])

    @NoNetwork()
    def test_commit_during_prepush_is_never_pushed_unchecked(self):
        """LC-D74 r3 (review r2 backlog): a commit made while prepush runs stops the push; both commits stay local."""
        self.my_commits(stacked_regen=0)
        r = self.sync(FAKE_COMMIT="reviews/REVIEW-LATE.json")
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 1, out)
        self.assertIn("SYNC_PUSH_HEAD_MOVED", out)
        git(self.me, "fetch", "-q", "origin")
        pushed = git(self.me, "log", "--format=%s", "origin/atlas-coordination").stdout
        self.assertNotIn("late commit", pushed)
        self.assertNotIn("review X", pushed)
        self.assertIn("late commit", git(self.me, "log", "--format=%s", "HEAD").stdout)
        r = self.sync()                                                   # the next run checks the new tree and pushes
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        git(self.me, "fetch", "-q", "origin")
        self.assertIn("late commit", git(self.me, "log", "--format=%s", "origin/atlas-coordination").stdout)

    @NoNetwork()
    def test_edit_during_backoff_is_never_reset(self):
        """LC-D74 r2 HIGH, the reviewer's case: lose the race, edit a tracked file during the backoff. The old round 2
        ran git reset --hard and silently reverted it, then pushed. Now round 2 refuses and the edit stays."""
        self.my_commits(stacked_regen=1)
        e = dict(os.environ, **GIT_ENV)
        e.update(KF_WORKER="Claude-me", KF_SYNC_BACKOFF="4", KF_SYNC_BACKOFF_MAX="4", KF_SYNC_ROUNDS="5", FAKE_FULL_SECONDS="0.2",
                 FAKE_RACE_DIR=self.race_clone())
        pr = subprocess.Popen(["tools/sync_push.sh"], cwd=self.me, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=e)
        lines, edited = [], False
        for ln in pr.stdout:
            lines.append(ln)
            if "lost the push race" in ln and not edited:
                with open(os.path.join(self.me, "tools", "gate.py"), "a") as f:
                    f.write("# my edit during the backoff\n")
                edited = True
        pr.wait(timeout=120)
        out = "".join(lines)
        self.assertTrue(edited, out)
        self.assertEqual(pr.returncode, 1, out)
        self.assertIn("SYNC_PUSH_DIRTY", out)
        self.assertNotIn("SYNC_PUSH_OK", out)
        self.assertIn("# my edit during the backoff", open(os.path.join(self.me, "tools", "gate.py")).read())
        git(self.me, "fetch", "-q", "origin")
        self.assertNotIn("review X", git(self.me, "log", "--format=%s", "origin/atlas-coordination").stdout)
        self.assertIn("review X", git(self.me, "log", "--format=%s", "-5").stdout)                        # your commit is kept

    @NoNetwork()
    def test_merge_commits_are_never_pushed(self):
        """LC-D74 r2 MEDIUM: a local merge (e.g. git pull without --rebase) stops sync_push; nothing is pushed or rewritten."""
        self.my_commits(stacked_regen=1)
        other = os.path.join(self.base, "other")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, other)
        wr(os.path.join(other, "ledgers", "PEER.json"), {"peer": 1})
        git(other, "add", "-A")
        git(other, "commit", "-q", "-m", "peer ledger")
        git(other, "push", "-q", "origin", "atlas-coordination")
        git(self.me, "fetch", "-q", "origin")
        git(self.me, "merge", "-q", "--no-ff", "--no-edit", "origin/atlas-coordination")
        head = git(self.me, "rev-parse", "HEAD").stdout.strip()
        tip = git(self.me, "rev-parse", "origin/atlas-coordination").stdout.strip()
        r = self.sync()
        out = r.stdout + r.stderr
        self.assertEqual(r.returncode, 1, out)
        self.assertIn("SYNC_PUSH_MERGE_COMMIT", out)
        self.assertEqual(git(self.me, "rev-parse", "HEAD").stdout.strip(), head)                   # your history untouched
        git(self.me, "fetch", "-q", "origin")
        self.assertEqual(git(self.me, "rev-parse", "origin/atlas-coordination").stdout.strip(), tip)  # nothing pushed
        # linearised as the message says, it goes through, with no merge and the peer's ledger intact
        git(self.me, "rebase", "-q", "origin/atlas-coordination")
        r = self.sync()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        git(self.me, "fetch", "-q", "origin")
        self.assertEqual(git(self.me, "rev-list", "--merges", "origin/atlas-coordination").stdout.strip(), "")
        self.assertEqual(rj(os.path.join(self.me, "ledgers", "PEER.json")), {"peer": 1})
        for c in git(self.me, "rev-list", f"{tip}..origin/atlas-coordination").stdout.split():  # no pushed commit deletes it
            self.assertNotIn("ledgers/PEER.json", git(self.me, "diff-tree", "--no-commit-id", "--name-only", "-r", "--diff-filter=D", c).stdout)

    @NoNetwork()
    def test_dirty_derived_files_never_block(self):
        """SYSTEM_ISSUES: prepush left config/DOSSIER-BOTTLENECK-LEDGER.json dirty and the next pull refused."""
        self.my_commits(stacked_regen=0)
        wr(os.path.join(self.me, "config", "DOSSIER-BOTTLENECK-LEDGER.json"), {"bounds": [1], "latestMeasured": {"m": 7}})
        wr(os.path.join(self.me, "state", "SUMMARY.json"), {"dirty": True})
        r = self.sync()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        wr(os.path.join(self.me, "tools", "gate.py"), "uncommitted\n")
        r = self.sync()
        self.assertEqual(r.returncode, 1)
        self.assertIn("SYNC_PUSH_DIRTY", r.stdout)
        git(self.me, "checkout", "-q", "--", "tools/gate.py")
        wr(os.path.join(self.me, "reviews", "NEW.json"), {"uncommitted": True})   # LC-D74 r2: prepush would check it, the push would not carry it
        r = self.sync()
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("SYNC_PUSH_DIRTY", r.stdout)
        self.assertIn("reviews/NEW.json", r.stdout)
        self.assertTrue(os.path.exists(os.path.join(self.me, "reviews", "NEW.json")))


class LeaseWhileWaiting(unittest.TestCase):
    """SYSTEM_ISSUES: lease heartbeat refused UNPUSHED_LOCAL_COMMITS while a review commit waited; handoff vs template."""
    def setUp(self):
        self.reg, _ws = registry()
        self.base = tempfile.mkdtemp(prefix="lcd74-lease-")
        self.bare, self.a = os.path.join(self.base, "origin.git"), os.path.join(self.base, "a")
        git(self.base, "init", "-q", "--bare", "-b", "atlas-coordination", self.bare)
        git(self.base, "clone", "-q", self.bare, self.a)
        git(self.a, "checkout", "-q", "-b", "atlas-coordination")
        shutil.copytree(os.path.join(self.reg, "config"), os.path.join(self.a, "config"))
        git(self.a, "add", "-A")
        git(self.a, "commit", "-q", "-m", "seed")
        git(self.a, "push", "-q", "origin", "atlas-coordination")

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)
        shutil.rmtree(self.reg, ignore_errors=True)

    @NoNetwork()
    def test_heartbeat_while_a_review_commit_waits(self):
        a = self.a
        with env(**GIT_ENV, KF_REGEN="0"):
            ok, msg = L.cas_commit(a, lambda: L.claim("ADHOC-R", "Claude-alice", "sess-alice/r", ttl=60, root=a, at=T0)[:2], "claim",
                                   ["leases/ADHOC-R.json"], worker="Claude-alice")
            self.assertTrue(ok, msg)
            tok = L.load("ADHOC-R", a)["token"]
            wr(os.path.join(a, "reviews", "REVIEW-Y.json"), {"result": "PASS"})
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "review Y (waiting for sync_push)")
            mine = git(a, "rev-parse", "HEAD").stdout.strip()
            ok, msg = L.cas_commit(a, lambda: L.heartbeat("ADHOC-R", "Claude-alice", tok, 120, root=a, at="2026-12-28T10:30:00Z"), "hb",
                                   ["leases/ADHOC-R.json"], worker="Claude-alice")
            self.assertFalse(ok)
            self.assertIn("UNPUSHED_LOCAL_COMMITS", msg)                     # the old path refuses ...
            self.assertTrue(L._local_work_waiting(a))
            ok, msg = L.cas_commit_isolated(a, lambda r: (lambda: L.heartbeat("ADHOC-R", "Claude-alice", tok, 120, root=r, at="2026-12-28T10:30:00Z")),
                                            "hb", ["leases/ADHOC-R.json"], worker="Claude-alice")
            self.assertTrue(ok, msg)                                          # ... the worktree path pushes it
        self.assertEqual(git(a, "rev-parse", "HEAD").stdout.strip(), mine)  # your commit and checkout untouched
        up = json.loads(git(a, "show", "origin/atlas-coordination:leases/ADHOC-R.json").stdout)
        self.assertEqual(up["expiresUtc"], "2026-12-28T12:30:00Z")
        self.assertEqual(git(a, "worktree", "list").stdout.count("\n"), 1)   # the temporary worktree is gone

    @NoNetwork()
    def test_handoff_folds_in_own_wip_commits(self):
        a = self.a
        with env(**GIT_ENV, KF_REGEN="0"):
            ok, msg = L.cas_commit(a, lambda: L.claim("ADHOC-H", "Claude-alice", "sess-alice/w", ttl=60, root=a, at=T0)[:2], "claim",
                                   ["leases/ADHOC-H.json"], worker="Claude-alice")
            self.assertTrue(ok, msg)
            tok = L.load("ADHOC-H", a)["token"]
            wr(os.path.join(a, "wip", "G900", "r1", "HANDOFF.json"), {"status": "IN_PROGRESS"})
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "wip (as the old brief said)")
            note = L.absorb_wip_commits(a, ["wip/G900/r1"])
            self.assertIn("absorbed 1", note)
            ok, msg = L.cas_commit(a, lambda: L.handoff("ADHOC-H", "Claude-alice", tok, ["wip/G900/r1"], root=a, at="2026-12-28T10:10:00Z"),
                                   "handoff", ["leases/ADHOC-H.json", "wip/G900/r1"], keep=["wip/G900/r1"], worker="Claude-alice")
            self.assertTrue(ok, msg)
            # a commit that touches anything else is never folded in
            wr(os.path.join(a, "reviews", "R.json"), "{}")
            wr(os.path.join(a, "wip", "G900", "r1", "HANDOFF.json"), {"status": "READY"})
            git(a, "add", "-A")
            git(a, "commit", "-q", "-m", "mixed")
            self.assertEqual(L.absorb_wip_commits(a, ["wip/G900/r1"]), "")


class SmallFixes(unittest.TestCase):
    def test_help_and_drive_form_and_receipt_worker(self):
        for tool, args in (("worker.py", ["add-session", "--help"]), ("lease.py", ["heartbeat", "--help"]), ("work_queue.py", ["next", "--help"])):
            r = subprocess.run([sys.executable, os.path.join("tools", tool), *args], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, tool)
            self.assertTrue(r.stdout.startswith(tool + " - "), tool)
        d = tempfile.mkdtemp(prefix="lcd74-w-")
        try:
            shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(d, "config", "workers"))
            with env(KF_NOW=T0):
                ok, msg = W.register("Claude-zed", "zed-s1", ["claude-opus-5-6"], root=d)
                self.assertTrue(ok, msg)
                self.assertEqual(W.load_all(d)["Claude-zed"]["driveFolder"], "Claude/Claude-zed/")
                ok, msg = W.register("Claude-yan", "yan-s1", ["claude-opus-5-6"], drive="Claude-yan/", root=d)
                self.assertFalse(ok)
                self.assertIn("WORKER_DRIVE_FOLDER", msg)
            self.assertFalse([e for e in W.check(d) if "WORKER_DRIVE_FOLDER" in e])   # entries registered before LC-D74 keep theirs
            local = os.path.join(d, "p.json")
            wr(local, "{}")
            out = os.path.join(d, "r.json")
            r = subprocess.run([sys.executable, "tools/make_receipt.py", local, local, "DRIVEID", "-", "null", "test", out], cwd=ROOT,
                               capture_output=True, text=True, env=dict(os.environ, KF_WORKER="Claude-w3"))
            self.assertEqual(r.returncode, 0, r.stderr)
            self.assertEqual(rj(out)["workerName"], "Claude-w3")
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_templates(self):
        t = lambda n: open(os.path.join(ROOT, "runbooks", "templates", n), encoding="utf-8").read()  # noqa: E731
        la = t("lean-author.txt")
        self.assertNotIn("Commit {{WIP}}/, run lease.py handoff", la)
        self.assertIn("Do NOT commit {{WIP}}/ yourself", la)
        self.assertIn("re-cite path:line", la)
        self.assertIn('declares NO "combined"', t("lean-record.txt"))
        self.assertIn("WORKER IDENTITY", t("_common.txt"))
        # LC-D74 r2: review files are named per reviewer worker and round, and never replace another file
        self.assertIn("REVIEW-{{BATCH}}-r{{REV}}-{{MODEL}}-{{WORKER}}.json", t("ingest-review.txt"))
        self.assertIn("REVIEW-<id>-{{BATCH}}-r{{REV}}-{{MODEL}}-{{WORKER}}.json", t("lean-review.txt"))
        self.assertIn("revision1AuthorSession", t("ingest-titles.txt"))
        self.assertIn("HANDOFF.json", t("lean-record.txt"))
        ex = RH.name("INGEST", "IG001", "-", 1, "claude-opus-5-6", "Claude-w2")
        self.assertTrue(RH.INGEST_RX.match(ex) and I.REV_RX.match(ex).group(4) == "Claude-w2", ex)
        self.assertTrue(RH.LEAN_RX.match(RH.name("LEAN", "PW-DISC-" + "a" * 16, "G013", 2, "claude-opus-5-6", "Claude-w2")))
        join = open(os.path.join(ROOT, "runbooks", "JOIN.md"), encoding="utf-8").read()
        self.assertIn("--drive-folder Claude/Claude-<handle>/", join)
        self.assertNotIn("--drive-folder Claude-<handle>/", join)

    def test_lc_sync_converges(self):
        st = os.path.join(ROOT, "constitution", "INGESTION-STATE.json")
        before = open(st, "rb").read()
        d = tempfile.mkdtemp(prefix="lcd74-lc-")
        try:
            for sub in ("tools", "constitution", "decisions", "state", "config"):
                shutil.copytree(os.path.join(ROOT, sub), os.path.join(d, sub), symlinks=True)
            for _ in range(2):
                subprocess.run([sys.executable, "tools/lc_sync.py", "sync"], cwd=d, capture_output=True, check=True)
            a = open(os.path.join(d, "constitution", "INGESTION-STATE.json"), "rb").read()
            time.sleep(1.1)
            subprocess.run([sys.executable, "tools/lc_sync.py", "sync"], cwd=d, capture_output=True, check=True)
            self.assertEqual(open(os.path.join(d, "constitution", "INGESTION-STATE.json"), "rb").read(), a)   # updatedUtc kept
        finally:
            shutil.rmtree(d, ignore_errors=True)
        self.assertEqual(open(st, "rb").read(), before)


if __name__ == "__main__":
    unittest.main(verbosity=1)
