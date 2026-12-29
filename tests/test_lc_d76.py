"""LC-D76a (owner, live 2026-12-29: "Yes, up to 10 per record") and the lease ref of the same build.

  BatchLedgerReplay  the real branch in a sandbox (symlinks; only ledgers/MANIFEST.json and config/workers/ differ): the
                     last 5 single-batch lean ledgers and the last 5 single-record ingest ledgers after the LC-D74 prefix
                     are taken out and re-recorded as ONE batch ledger by an independent recorder.
                       - 10 batches: replay clean, and exactly the same labels counted as on the branch;
                       - 11 batches: LC_D76_BATCH_CAP, and nothing in the ledger is counted;
                       - one batch self-reviewed: that batch fails and the whole ledger is refused (LC_D76_LEDGER_REFUSED);
                       - a recorder who reviewed one of the batches: refused (LC_D74_SAME_WORKER), nothing counted;
                       - ingest-only batch ledger (globalAliasCoveredBatches) records every block; a non-ingest or repeated
                         block, or one dated before LC-D76a, is refused.
  LeaseRef           tools/lease.py cas_lease: two workers racing for one unit (one wins, the other gets LEASE_HELD after
                     its push is refused and it re-reads); heartbeat, release, hand-off and a ledger-number reservation
                     never move atlas-coordination, a claim moves it only by its unit's one-off cutover fence; the cutover
                     registers the fence holder and fences SEQ-CL, idempotently; a live lease in the old path is honoured
                     (never outranked by a ref token: review r1 LEASE_MERGE_TOKEN_DROPS_HOLD); prepush's --check-diff
                     refuses a commit that writes leases/ to the branch.
  Cutover            LC-D76a r2 safe cutover against the REAL pre-LC-D76a tools (tests/fixtures/pre_d76a_tools, byte for
                     byte) run as old-tool processes: an old claim while a new lease is held (review r1
                     LEASE_TRANSITION_DOUBLE_CLAIM) and an old SEQ-CL hold during a new reservation are refused / honoured;
                     concurrent migrations; an old-tool heartbeat and release of a pre-cutover lease are honoured; a unit
                     that reaches the queue after the cutover is fenced from old tools.
  RecordBatchQueue   tools/work_queue.py next --record-batch caps at 10 and takes lean and ingest RECORD units.
  CompiledPython     no .pyc is tracked, and compiled python is never part of the fast-path key (LC-D76 r4).
Hermetic: temp dirs and throw-away git repositories under tempfile (TMPDIR); the branch is only read."""
import contextlib, copy, hashlib, json, os, shutil, subprocess, sys, tempfile, threading, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
os.environ.setdefault("KF_REGEN", "0")
os.environ.pop("KF_WORKER", None)
import atlas_state as A, lease as L, ledger_seq as S, sync_push as SP, work_queue as Q, worker as W  # noqa: E402

GIT_ENV = {"GIT_AUTHOR_NAME": "lc-d76-test", "GIT_AUTHOR_EMAIL": "test@invalid", "GIT_COMMITTER_NAME": "lc-d76-test",
           "GIT_COMMITTER_EMAIL": "test@invalid", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
TS = "2026-12-29T10:30:00Z"          # the batch ledgers' date (from LC-D76a)
REC = "Claude-d76rec"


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
    b = (json.dumps(d, indent=1, ensure_ascii=False) + "\n").encode()
    with open(p, "wb") as f:
        f.write(b)
    return hashlib.sha256(b).hexdigest()


def git(cwd, *a, check=True):
    return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True, check=check, env=dict(os.environ, **GIT_ENV))


# --------------------------------------------------------------------------------------------- batch ledgers on the branch

def pick_ledgers(order, npre):
    """The last 5 single-batch lean ledgers (global labels only) and the last 6 single-record ingest ledgers after the
    LC-D74 prefix: [(file, doc)] each."""
    lean, ing = [], []
    for e in order[npre:]:
        d = rj(os.path.join(ROOT, "ledgers", e["file"]))
        lc = d.get("leanCertified") or []
        other = any(d.get(k) for k in ("admitted", "depthCertified", "aliasCovered", "globalAliasCovered", A.GALIAS_BATCHES))
        if lc and not other and all(str(x.get("id", "")).startswith("PW-") and not x.get("supersedes") for x in lc) \
                and len({x.get("authorBatch") or d.get("batch") for x in lc}) == 1 and len(lc) <= 2:
            lean.append((e["file"], d))
        g = d.get("globalAliasCovered")
        if isinstance(g, dict) and A.INGEST_MAP_RX.fullmatch(str(g.get("mapFile") or "")) and not lc and not d.get(A.GALIAS_BATCHES):
            ing.append((e["file"], d))
    return lean[-6:], ing[-6:]


class BatchLedgerReplay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.man = A.load_manifest()
        errs = []
        cls.npre = A.d74_prefix(cls.man["order"], errs)
        cls.lean, cls.ing = pick_ledgers(cls.man["order"], cls.npre)
        if len(cls.lean) < 6 or len(cls.ing) < 6:
            raise unittest.SkipTest("the branch has fewer than 6 lean and 6 ingest single-batch ledgers after the LC-D74 prefix")
        cls.box = tempfile.mkdtemp(prefix="lcd76-box-")
        for top in sorted(os.listdir(ROOT)):
            if top in (".git", "ledgers", "config"):
                continue
            os.symlink(os.path.join(ROOT, top), os.path.join(cls.box, top))
        os.makedirs(os.path.join(cls.box, "ledgers"))
        for f in os.listdir(os.path.join(ROOT, "ledgers")):
            if f != "MANIFEST.json":
                os.symlink(os.path.join(ROOT, "ledgers", f), os.path.join(cls.box, "ledgers", f))
        shutil.copytree(os.path.join(ROOT, "config"), os.path.join(cls.box, "config"))  # a copy: register() writes here
        with env(KF_NOW=A.LC_D76_FROM):
            ok, msg = W.register(REC, "sess-d76rec", ["claude-opus-5-6"], root=cls.box)
            assert ok, msg
        cls.old_root = A.ROOT
        A.ROOT = cls.box
        cls.base = cls.replay(cls.man)
        assert cls.base["errors"] == [], cls.base["errors"][:5]

    @classmethod
    def tearDownClass(cls):
        A.ROOT = cls.old_root
        A._INGEST_CACHE.clear()
        shutil.rmtree(cls.box, ignore_errors=True)

    @classmethod
    def replay(cls, man):
        A._INGEST_CACHE.clear()
        galias = {"labels": {}, "own": set()}
        admitted, _count, _h, errors, _w, _depth, _frozen, lean = A.replay(man, None, galias)
        return {"errors": errors, "lean": set(lean), "galias": set(galias["labels"])}

    def batch_ledger(self, lean, ing, recorder="sess-d76rec/record", n=999):
        entries = []
        for _f, d in lean:
            for x in d["leanCertified"]:
                entries.append(dict(copy.deepcopy(x), authorBatch=x.get("authorBatch") or d.get("batch")))
        ids = [x["id"] for x in entries] + [lab["globalId"] for _f, d in ing for lab in d["globalAliasCovered"]["labels"]]
        doc = {"schema": "peopleworks.atlas.lean-certification-ledger.v1", "admissionId": f"CL-LEAN-20261229-A{n}-r1",
               "ledgerSequence": f"A{n}", "program": "LC-D52a", "workerName": "Claude", "recorderSession": recorder,
               "timestampUtc": TS, "authority": "LC-D76a batch record (test)", "exactIdCount": len(ids), "exactIdList": ids,
               "admitted": [], "reversals": []}
        if entries:
            doc["batches"] = sorted({x["authorBatch"] for x in entries})
            doc["leanCertified"] = entries
        if ing:
            doc[A.GALIAS_BATCHES] = [copy.deepcopy(d["globalAliasCovered"]) for _f, d in ing]
        return doc

    def with_ledger(self, doc, drop, n=999):
        """The branch manifest without the ledgers in drop, with doc appended (written into the sandbox)."""
        name = f"CL-LEAN-20261229-A{n}-r1.json"
        sh = wj(os.path.join(self.box, "ledgers", name), doc)
        man = copy.deepcopy(self.man)
        gone = {f for f, _d in drop}
        man["order"] = [e for e in man["order"] if e["file"] not in gone] + [{"file": name, "sha256": sh, "driveId": "test"}]
        return name, man

    def labels(self, lean, ing):
        return ({x["id"] for _f, d in lean for x in d["leanCertified"]},
                {lab["globalId"] for _f, d in ing for lab in d["globalAliasCovered"]["labels"]})

    def test_ten_batches_record_exactly_what_the_ten_ledgers_did(self):
        lean, ing = self.lean[-5:], self.ing[-5:]
        name, man = self.with_ledger(self.batch_ledger(lean, ing), lean + ing)
        self.assertEqual(A.ledger_batches(rj(os.path.join(self.box, "ledgers", name))), (sorted({d["batch"] for _f, d in lean}), [
            A.INGEST_MAP_RX.fullmatch(d["globalAliasCovered"]["mapFile"]).group(1) for _f, d in ing]))
        r = self.replay(man)
        self.assertEqual(r["errors"], [])
        self.assertEqual((r["lean"], r["galias"]), (self.base["lean"], self.base["galias"]))   # one record, same certificates
        ll, gl = self.labels(lean, ing)
        self.assertTrue(ll <= r["lean"] and gl <= r["galias"])

    def assertRefused(self, r, name, lean, ing, *codes):
        self.assertTrue(any(e.startswith(f"LC_D76_LEDGER_REFUSED {name}") for e in r["errors"]), r["errors"][:6])
        for c in codes:
            self.assertTrue(any(e.startswith(c) for e in r["errors"]), (c, r["errors"][:6]))
        ll, gl = self.labels(lean, ing)
        self.assertFalse(ll & r["lean"], "a refused batch ledger counts nothing")
        self.assertFalse(gl & r["galias"], "a refused batch ledger counts nothing")

    def test_eleven_batches_refused(self):
        lean, ing = self.lean[-6:], self.ing[-5:]
        name, man = self.with_ledger(self.batch_ledger(lean, ing), lean + ing)
        self.assertRefused(self.replay(man), name, lean, ing, "LC_D76_BATCH_CAP")

    def test_one_self_reviewed_batch_fails_the_whole_ledger(self):
        lean, ing = self.lean[-5:], self.ing[-5:]
        doc = self.batch_ledger(lean, ing)
        x = doc["leanCertified"][-1]                   # the last batch: its reviewer is its own author
        x["review"]["session"] = x["authorSession"]
        name, man = self.with_ledger(doc, lean + ing)
        self.assertRefused(self.replay(man), name, lean, ing, "LEAN_SELF_REVIEW")
        doc = self.batch_ledger(lean, ing)               # an ingest batch reviewed by its record's author
        doc[A.GALIAS_BATCHES][0]["review"]["session"] = doc[A.GALIAS_BATCHES][0]["mapAuthorSession"]
        name, man = self.with_ledger(doc, lean + ing)
        self.assertRefused(self.replay(man), name, lean, ing)

    def test_recorder_who_reviewed_one_batch_refused(self):
        lean, ing = self.lean[-5:], self.ing[-5:]
        for rv in (lean[2][1]["leanCertified"][0]["review"]["session"], ing[3][1]["globalAliasCovered"]["review"]["session"]):
            rec = rv.split("/", 1)[0] + "/record-d76"      # the same session root as that batch's reviewer
            name, man = self.with_ledger(self.batch_ledger(lean, ing, recorder=rec), lean + ing)
            self.assertRefused(self.replay(man), name, lean, ing, "LC_D74_SAME_WORKER")

    def test_ingest_batch_recording(self):
        ing = self.ing[-4:]
        name, man = self.with_ledger(self.batch_ledger([], ing), ing)
        r = self.replay(man)
        self.assertEqual(r["errors"], [])
        self.assertEqual(r["galias"], self.base["galias"])
        sess = A.role_sessions(rj(os.path.join(self.box, "ledgers", name)))   # each record is its own LC-D74 scope with the recorder
        for _f, d in ing:
            sc = f"{A.GALIAS_BATCHES}:{A.INGEST_MAP_RX.fullmatch(d['globalAliasCovered']['mapFile']).group(1)}"
            self.assertEqual(sorted({role for s_, role, _x in sess if s_ == sc}), ["map author", "map reviewer", "recorder"])
        doc = self.batch_ledger([], ing)
        doc[A.GALIAS_BATCHES].append(copy.deepcopy(doc[A.GALIAS_BATCHES][0]))
        name, man = self.with_ledger(doc, ing)
        self.assertRefused(self.replay(man), name, [], ing, "LC_D76_BATCH_DUPLICATE")
        doc = self.batch_ledger([], ing)
        doc["timestampUtc"] = "2026-12-29T09:00:00Z"
        name, man = self.with_ledger(doc, ing)
        self.assertRefused(self.replay(man), name, [], ing, "LC_D76_BEFORE_DECISION")
        doc = self.batch_ledger([], ing)
        doc[A.GALIAS_BATCHES][1]["mapFile"] = "scope/CL-GLOBAL-ALIAS-MAP.json"
        self.assertTrue(any(e.startswith("LC_D76_INGEST_ONLY") for e in A.lc_d76_batch_errors("X.json", doc)))

    def test_decision_file_and_cap(self):
        self.assertEqual(A.d76_errors(ROOT), [])
        self.assertEqual(A.LC_D76_MAX_BATCHES, 10)
        self.assertEqual(rj(os.path.join(ROOT, *A.LC_D76_DECISION))["maxBatchesPerLedger"], 10)
        self.assertTrue(A.d76_errors(tempfile.gettempdir() + "/no-such-root"))


# --------------------------------------------------------------------------------------------- the lease ref

class LeaseRef(unittest.TestCase):
    def setUp(self):
        self.base = tempfile.mkdtemp(prefix="lcd76-lease-")
        self.bare, self.a, self.b = (os.path.join(self.base, x) for x in ("origin.git", "a", "b"))
        git(self.base, "init", "-q", "--bare", "-b", "atlas-coordination", self.bare)
        git(self.base, "clone", "-q", self.bare, self.a)
        git(self.a, "checkout", "-q", "-b", "atlas-coordination")
        shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(self.a, "config", "workers"))
        with env(KF_NOW="2026-12-29T10:00:00Z"):
            for name, sess in (("Claude-alice", "sess-alice"), ("Claude-bob", "sess-bob")):
                ok, msg = W.register(name, sess, ["claude-opus-5-6"], root=self.a)
                self.assertTrue(ok, msg)
        os.makedirs(os.path.join(self.a, "ledgers"))
        b0 = json.dumps({"admissionId": "CL-LEAN-20261229-A900-r1", "workerName": "Claude", "timestampUtc": TS}) + "\n"
        with open(os.path.join(self.a, "ledgers", "CL-LEAN-20261229-A900-r1.json"), "w") as f:
            f.write(b0)
        wj(os.path.join(self.a, "ledgers", "MANIFEST.json"), {"order": [{"file": "CL-LEAN-20261229-A900-r1.json",
                                                                         "sha256": hashlib.sha256(b0.encode()).hexdigest()}]})
        # a lease in the old path (written by a tool before LC-D76a), live until 15:00: it stays authoritative there
        with env(KF_NOW="2026-12-29T10:00:00Z"):
            L.claim("ADHOC-LEGACY", "Claude-bob", "sess-bob/w", ttl=300, root=self.a)
        git(self.a, "add", "-A")
        git(self.a, "commit", "-q", "-m", "seed")
        git(self.a, "push", "-q", "origin", "atlas-coordination")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, self.b)
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:01:00Z"):
            ok, msg = L.migrate(self.a)            # the cutover: fence holder registered, SEQ-CL fenced, ADHOC-LEGACY mirrored
        self.assertTrue(ok, msg)
        self.main0 = self.origin_main()

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def origin_main(self):
        return git(self.base, "--git-dir", self.bare, "rev-parse", "refs/heads/atlas-coordination").stdout.strip()

    def ref_lease(self, unit):
        r = git(self.base, "--git-dir", self.bare, "show", f"refs/heads/{L.lease_ref()}:leases/{unit}.json", check=False)
        return json.loads(r.stdout) if r.returncode == 0 else None

    def main_lease(self, unit):
        r = git(self.base, "--git-dir", self.bare, "show", f"refs/heads/atlas-coordination:leases/{unit}.json", check=False)
        return json.loads(r.stdout) if r.returncode == 0 else None

    def assertOnlyFences(self, since, units):
        """atlas-coordination moved only by cutover fences, exactly for these units."""
        files = git(self.base, "--git-dir", self.bare, "diff", "--name-only", since, "refs/heads/atlas-coordination").stdout.split()
        self.assertEqual(sorted(files), sorted(f"leases/{u}.json" for u in units))
        for u in units:
            self.assertTrue(L.is_fence(self.main_lease(u)), u)

    def test_cutover_registers_the_fence_holder_and_fences_seq_cl(self):
        e = rj(os.path.join(self.a, "config", "workers", f"{L.FENCE_WORKER}.json")) if os.path.exists(
            os.path.join(self.a, "config", "workers", f"{L.FENCE_WORKER}.json")) else json.loads(
            git(self.base, "--git-dir", self.bare, "show", f"refs/heads/atlas-coordination:config/workers/{L.FENCE_WORKER}.json").stdout)
        self.assertEqual((e["status"], e["kind"]), ("retired", "claude"))
        self.assertTrue(L.is_fence(self.main_lease("SEQ-CL")))
        self.assertFalse(L.is_fence(self.main_lease("ADHOC-LEGACY")))       # live: not fenced, honoured in the old path
        self.assertEqual(self.ref_lease("ADHOC-LEGACY")["mirrorOf"], "atlas-coordination:leases/ADHOC-LEGACY.json")
        git(self.b, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        self.assertEqual(L.check(self.b), [])
        self.assertEqual(W.check(self.b), [])
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:02:00Z"):               # idempotent
            ok, msg = L.migrate(self.b)
        self.assertTrue(ok, msg)
        self.assertIn("no change to push", msg)
        self.assertEqual(self.origin_main(), self.main0)

    def test_race_for_one_unit_through_the_lease_ref(self):
        """Bob's push is refused because Alice's claim landed first (the hook runs Alice's claim between Bob's read and
        his push): Bob re-reads and gets LEASE_HELD; one holder, one token; atlas-coordination moved only by the unit's
        one-off fence."""
        out = {}
        at = "2026-12-29T10:05:00Z"

        def alice_first(n):
            if n == 1:
                out["alice"] = L.cas_lease(self.a, lambda: L.claim("ADHOC-RACE", "Claude-alice", "sess-alice/w", ttl=60, root=self.a, at=at)[:2],
                                           "alice claims", worker="Claude-alice")
        with env(**GIT_ENV, KF_NOW=at):
            out["bob"] = L.cas_lease(self.b, lambda: L.claim("ADHOC-RACE", "Claude-bob", "sess-bob/w", ttl=60, root=self.b, at=at)[:2],
                                     "bob claims", worker="Claude-bob", hook=alice_first)
        self.assertTrue(out["alice"][0], out)
        self.assertFalse(out["bob"][0], out)
        self.assertIn("LEASE_HELD ADHOC-RACE by Claude-alice", out["bob"][1])
        lz = self.ref_lease("ADHOC-RACE")
        self.assertEqual((lz["worker"], lz["token"], lz["state"]), ("Claude-alice", 1, "HELD"))
        self.assertOnlyFences(self.main0, ["ADHOC-RACE"])

    def test_concurrent_claims_on_two_units_both_land(self):
        go, out = threading.Barrier(2), {}

        def run(name, root, unit):
            go.wait()
            out[name] = L.cas_lease(root, lambda: L.claim(unit, name, f"sess-{name[7:]}/w", ttl=60, root=root, at="2026-12-29T10:05:00Z")[:2],
                                    f"{name} claims", worker=name)
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:05:00Z"):
            ts = [threading.Thread(target=run, args=x) for x in (("Claude-alice", self.a, "ADHOC-A"), ("Claude-bob", self.b, "ADHOC-B"))]
            for t in ts:
                t.start()
            for t in ts:
                t.join()
        self.assertTrue(all(ok for ok, _m in out.values()), out)
        self.assertEqual((self.ref_lease("ADHOC-A")["worker"], self.ref_lease("ADHOC-B")["worker"]), ("Claude-alice", "Claude-bob"))
        self.assertOnlyFences(self.main0, ["ADHOC-A", "ADHOC-B"])

    def test_lease_operations_move_the_branch_only_by_a_units_first_fence(self):
        cli = lambda root, *a: subprocess.run([sys.executable, os.path.join(ROOT, "tools", "lease.py"), *a], cwd=root,  # noqa: E731
                                              capture_output=True, text=True, env=dict(os.environ, KF_ROOT=root, KF_NOW="2026-12-29T10:10:00Z", **GIT_ENV))
        head_a = git(self.a, "rev-parse", "HEAD").stdout.strip()
        r = cli(self.a, "claim", "ADHOC-X", "--worker", "Claude-alice", "--session", "sess-alice/w", "--ttl-min", "60")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        main1 = self.origin_main()
        self.assertOnlyFences(self.main0, ["ADHOC-X"])                       # the claim fenced ADHOC-X once
        for args in (("heartbeat", "ADHOC-X", "--worker", "Claude-alice", "--token", "1"),
                     ("release", "ADHOC-X", "--worker", "Claude-alice", "--token", "1", "--done")):
            r = cli(self.a, *args)
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.ref_lease("ADHOC-X")["state"], "DONE")
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:11:00Z"):
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec", "claude-opus-5-6", root=self.a)
        self.assertTrue(ok, msg)
        self.assertIn("RESERVED CL A901", msg)
        self.assertEqual(self.ref_lease("SEQ-CL")["lastIssued"], {"CL": 901})
        # heartbeat, release and the reservation (SEQ-CL was fenced by the cutover) never moved the branch; the checkout
        # and its working tree are untouched by all of it
        self.assertEqual(self.origin_main(), main1)
        self.assertEqual(git(self.a, "rev-parse", "HEAD").stdout.strip(), head_a)
        self.assertEqual(git(self.a, "status", "--porcelain").stdout.strip(), "")
        # dual read: the live lease in the old path blocks a claim on it (it is only mirrored into the ref)
        r = cli(self.a, "claim", "ADHOC-LEGACY", "--worker", "Claude-alice", "--session", "sess-alice/w")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("LEASE_HELD ADHOC-LEGACY by Claude-bob", r.stdout)
        # a peer sees it all: list / work_queue's pushed view
        L.fetch_leases(self.b)
        git(self.b, "fetch", "-q", "origin")
        with env(KF_NOW="2026-12-29T10:12:00Z"):
            self.assertEqual(L.live_view(self.b)["ADHOC-X"]["state"], "DONE")
            self.assertEqual(Q.origin_leases(self.b)["SEQ-CL"]["lastIssued"], {"CL": 901})
            with L.lease_dir(L.live_view(self.b)):
                self.assertEqual(S.next_free(self.b), 902)         # a reserved number is never handed out again
        self.assertEqual(L.check_diff("origin/atlas-coordination", self.a), [])

    def test_ref_token_never_outranks_a_live_old_path_hold(self):
        """Review r1 LEASE_MERGE_TOKEN_DROPS_HOLD: the ref's SEQ-CL is RELEASED with token 22 (two reservations by an
        earlier patched tool) while an old-tool recorder holds SEQ-CL in the old path with token 21. The hold wins: a
        reservation is refused, the holder's `next` works, and once it releases (in the old path) a reservation takes a
        token above both and fences SEQ-CL."""
        at = "2026-12-29T10:20:00Z"
        with env(**GIT_ENV, KF_NOW=at):
            old = git(self.a, "rev-parse", "origin/" + L.lease_ref()).stdout.strip()
            git(self.a, "fetch", "-q", "origin")
            git(self.a, "reset", "-q", "--hard", "origin/atlas-coordination")
            ref = {"schema": L.SCHEMA, "unit": "SEQ-CL", "state": "RELEASED", "worker": "Claude-alice", "session": "sess-alice/rec",
                   "model": None, "role": "RECORD", "token": 22, "fencing": 22, "sinceUtc": at, "heartbeatUtc": at,
                   "expiresUtc": at, "ttlMin": 1, "releasedUtc": at, "handoff": {}, "history": [], "lastIssued": {"CL": 905}, "rule": L.RULE}
            new = L._commit_leases(self.a, old, {"SEQ-CL": L._dump(ref)}, "an earlier tool's reservations")
            git(self.a, "push", "-q", "origin", f"{new}:refs/heads/{L.lease_ref()}")
            hold = {"schema": L.SCHEMA, "unit": "SEQ-CL", "state": "HELD", "worker": "Claude-bob", "session": "sess-bob/rec", "model": None,
                    "role": "RECORD", "token": 21, "fencing": 21, "sinceUtc": at, "heartbeatUtc": at, "expiresUtc": "2026-12-29T11:20:00Z",
                    "ttlMin": 60, "handoff": {"branchPaths": [], "driveFiles": [], "note": "", "atUtc": None}, "history": [], "rule": L.RULE}
            wj(os.path.join(self.a, "leases", "SEQ-CL.json"), hold)            # (an old tool wrote it over the fence's place)
            git(self.a, "add", "-A")
            git(self.a, "commit", "-q", "-m", "old-tool SEQ-CL hold")
            git(self.a, "push", "-q", "origin", "atlas-coordination")
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec", "claude-opus-5-6", root=self.b)
            self.assertFalse(ok, msg)
            self.assertIn("LEASE_HELD SEQ-CL by Claude-bob", msg)
            L.fetch_leases(self.b)
            git(self.b, "fetch", "-q", "origin")
            with L.lease_dir(L.live_view(self.b)):
                self.assertEqual(L.verify("SEQ-CL", "Claude-bob", 21)[0], True)  # the old holder still holds it
                self.assertEqual(S.next_free(self.b), 906)                       # and never re-issues a reserved number
            # the holder releases in the old path (the new tool writes it there: same holder, same token)
            r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "lease.py"), "release", "SEQ-CL", "--worker", "Claude-bob",
                                "--token", "21"], cwd=self.b, capture_output=True, text=True, env=dict(os.environ, KF_ROOT=self.b))
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.assertIn("old-path lease", r.stdout)
            self.assertEqual(self.main_lease("SEQ-CL")["state"], "RELEASED")
            ok, msg = S.reserve("CL", "Claude-alice", "sess-alice/rec", "claude-opus-5-6", root=self.b)
            self.assertTrue(ok, msg)
            self.assertIn("RESERVED CL A906 (SEQ-CL token 23", msg)
            self.assertTrue(L.is_fence(self.main_lease("SEQ-CL")))
            self.assertEqual(self.main_lease("SEQ-CL")["prior"]["state"], "RELEASED")

    def test_handoff_pushes_wip_to_the_branch_then_the_lease_to_the_ref(self):
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:05:00Z"):
            ok, msg = L.cas_lease(self.a, lambda: L.claim("ADHOC-H", "Claude-alice", "sess-alice/w", ttl=60, root=self.a)[:2],
                                  "claim", worker="Claude-alice")
            self.assertTrue(ok, msg)
            git(self.a, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
            wj(os.path.join(self.a, "wip", "G900", "r1", "HANDOFF.json"), {"batch": "G900", "status": "DRAFT"})
            r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "lease.py"), "handoff", "ADHOC-H", "--worker", "Claude-alice",
                                "--token", "1", "--path", "wip/G900/r1", "--note", "half way"], cwd=self.a, capture_output=True, text=True,
                               env=dict(os.environ, KF_ROOT=self.a))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        files = git(self.base, "--git-dir", self.bare, "ls-tree", "-r", "--name-only", "refs/heads/atlas-coordination").stdout.split()
        self.assertIn("wip/G900/r1/HANDOFF.json", files)                         # the hand-off files are branch content
        self.assertTrue(L.is_fence(self.main_lease("ADHOC-H")))                  # the old path has the fence only
        h = self.ref_lease("ADHOC-H")["handoff"]
        self.assertEqual(([p["path"] for p in h["branchPaths"]], h["note"]), (["wip/G900/r1/HANDOFF.json"], "half way"))


# --------------------------------------------------------------------------------------------- LC-D76a r2: safe cutover

OLD_TOOLS = os.path.join(ROOT, "tests", "fixtures", "pre_d76a_tools")
OLD_SHA = {"lease.py": "2834b65c6f82556aebf8799a558e88869906a18f5e4469294a2b5546d5b97324",       # tools/ at 7baff31f
           "ledger_seq.py": "284247d0e96cf353bf26c182176ac325ee84331ea33f8b02c88e44f23d8e8693"}


class Cutover(unittest.TestCase):
    """The tools BEFORE LC-D76a (tests/fixtures/pre_d76a_tools: tools/lease.py and tools/ledger_seq.py of 7baff31f,
    byte for byte) keep running in old-tool workers until they pull. A throw-away origin goes through the real
    sequence: the pre-cutover branch (old tools) -> an old-tool lease -> the cutover commit (new tools) -> new-tool
    workers. The old tools run as processes, either from a stale copy still loaded (OLD_TOOLS with KF_ROOT, as an
    old process does after its fast-forward) or from an old checkout itself (its claim fast-forwards to the new
    branch first)."""

    U2 = "Claude-newa"      # new tools
    U3 = "Claude-newb"      # new tools
    OLD = "Claude-oldr"     # old tools until it pulls
    Q1, Q2 = "G901-LEAN-RECORD", "G902-LEAN-RECORD"

    def setUp(self):
        for f, sha in OLD_SHA.items():
            with open(os.path.join(OLD_TOOLS, f), "rb") as fh:
                self.assertEqual(hashlib.sha256(fh.read()).hexdigest(), sha, f"{f} is not the pre-LC-D76a tool")
        self.base = tempfile.mkdtemp(prefix="lcd76-cut-")
        self.bare = os.path.join(self.base, "origin.git")
        self.seed, self.old = os.path.join(self.base, "seed"), os.path.join(self.base, "old")
        git(self.base, "init", "-q", "--bare", "-b", "atlas-coordination", self.bare)
        git(self.base, "clone", "-q", self.bare, self.seed)
        git(self.seed, "checkout", "-q", "-b", "atlas-coordination")
        shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(self.seed, "tools"), ignore=shutil.ignore_patterns("__pycache__"))
        for f in OLD_SHA:
            shutil.copy(os.path.join(OLD_TOOLS, f), os.path.join(self.seed, "tools", f))
        shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(self.seed, "config", "workers"))
        with env(KF_NOW="2026-12-29T09:00:00Z"):
            for name in (self.U2, self.U3, self.OLD):
                ok, msg = W.register(name, f"sess-{name[7:]}", ["claude-opus-5-6"], root=self.seed)
                self.assertTrue(ok, msg)
        os.makedirs(os.path.join(self.seed, "ledgers"))
        b0 = json.dumps({"admissionId": "CL-LEAN-20261229-A900-r1", "workerName": "Claude", "timestampUtc": TS}) + "\n"
        with open(os.path.join(self.seed, "ledgers", "CL-LEAN-20261229-A900-r1.json"), "w") as f:
            f.write(b0)
        wj(os.path.join(self.seed, "ledgers", "MANIFEST.json"), {"order": [{"file": "CL-LEAN-20261229-A900-r1.json",
                                                                            "sha256": hashlib.sha256(b0.encode()).hexdigest()}]})
        self.queue([self.Q1])
        git(self.seed, "add", "-A")
        git(self.seed, "commit", "-q", "-m", "pre-cutover branch (old lease tools)")
        git(self.seed, "push", "-q", "origin", "atlas-coordination")
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, self.old)
        # an old-tool lease taken before the cutover, live until 13:00
        r = self.old_tool("claim", "ADHOC-PRE", "--worker", self.OLD, "--session", "sess-oldr/w", "--ttl-min", "240", at="2026-12-29T09:00:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        # the cutover commit: the new tools land on the branch
        git(self.seed, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        for f in OLD_SHA:
            shutil.copy(os.path.join(ROOT, "tools", f), os.path.join(self.seed, "tools", f))
        git(self.seed, "add", "-A")
        git(self.seed, "commit", "-q", "-m", "LC-D76 cutover: the new lease tools")
        git(self.seed, "push", "-q", "origin", "atlas-coordination")
        self.new = {}
        for name in (self.U2, self.U3):
            self.new[name] = os.path.join(self.base, name)
            git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, self.new[name])

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def queue(self, units):
        wj(os.path.join(self.seed, "state", "WORK-QUEUE.json"), {"units": [{"id": u, "role": "RECORD", "status": "READY"} for u in units]})

    def run_tool(self, script, cwd, args, at, **kv):
        e = dict(os.environ, **dict(dict(KF_NOW=at, KF_REGEN="0", **GIT_ENV), **kv))
        e.pop("KF_WORKER", None)
        return subprocess.run([sys.executable, script, *args], cwd=cwd, capture_output=True, text=True, env=e)

    def old_tool(self, *args, at, script="lease.py", stale=True):
        """An old-tool process: stale=True runs the pre-LC-D76a code still loaded (OLD_TOOLS) on the old checkout;
        stale=False runs the checkout's own tools/ (pre-cutover until its first claim fast-forwards it)."""
        if stale:  # its other modules (worker, work_queue) come from the checkout, as for a process loaded before the pull
            return self.run_tool(os.path.join(OLD_TOOLS, script), self.old, args, at, KF_ROOT=self.old,
                                 PYTHONPATH=os.path.join(self.old, "tools"))
        return self.run_tool(os.path.join(self.old, "tools", script), self.old, args, at)

    def new_tool(self, who, *args, at, script="lease.py"):
        return self.run_tool(os.path.join(ROOT, "tools", script), self.new[who], args, at, KF_ROOT=self.new[who])

    def show(self, ref, unit):
        r = git(self.base, "--git-dir", self.bare, "show", f"{ref}:leases/{unit}.json", check=False)
        return json.loads(r.stdout) if r.returncode == 0 else None

    def main_lease(self, unit):
        return self.show("refs/heads/atlas-coordination", unit)

    def ref_lease(self, unit):
        return self.show(f"refs/heads/{L.lease_ref()}", unit)

    def test_old_tool_claim_while_a_new_lease_is_held_is_refused(self):
        """Review r1 LEASE_TRANSITION_DOUBLE_CLAIM: a new-tool worker claims ADHOC-X (lease ref), then a stale old-tool
        worker claims ADHOC-X: refused (LEASE_HELD by the fence holder), nothing pushed; the next lease push keeps the
        new holder's lease."""
        r = self.new_tool(self.U2, "claim", "ADHOC-X", "--worker", self.U2, "--session", "sess-newa/w", at="2026-12-29T10:00:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        head = git(self.base, "--git-dir", self.bare, "rev-parse", "refs/heads/atlas-coordination").stdout.strip()
        r = self.old_tool("claim", "ADHOC-X", "--worker", self.OLD, "--session", "sess-oldr/w", at="2026-12-29T10:01:00Z")
        self.assertNotEqual(r.returncode, 0, r.stdout)
        self.assertIn(f"LEASE_HELD ADHOC-X by {L.FENCE_WORKER}", r.stdout)
        self.assertIn("MIGRATED-TO-atlas-leases", r.stdout)
        self.assertEqual(git(self.base, "--git-dir", self.bare, "rev-parse", "refs/heads/atlas-coordination").stdout.strip(), head)
        r = self.new_tool(self.U3, "claim", "ADHOC-Y", "--worker", self.U3, "--session", "sess-newb/w", at="2026-12-29T10:02:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        lz = self.ref_lease("ADHOC-X")
        self.assertEqual((lz["worker"], lz["token"], lz["state"]), (self.U2, 1, "HELD"))
        r = self.new_tool(self.U3, "claim", "ADHOC-X", "--worker", self.U3, "--session", "sess-newb/w", at="2026-12-29T10:03:00Z")
        self.assertIn(f"LEASE_HELD ADHOC-X by {self.U2}", r.stdout)
        # the old tool's own `verify` and a forged release attempt see the fence, never a lease of theirs
        r = self.old_tool("verify", "ADHOC-X", "--worker", self.OLD, "--token", "1", at="2026-12-29T10:04:00Z")
        self.assertNotEqual(r.returncode, 0)

    def test_old_seq_cl_hold_during_a_new_reservation(self):
        """Review r1 LEASE_MERGE_TOKEN_DROPS_HOLD: an old-tool recorder holds SEQ-CL in the old path when the new tools
        arrive. A reservation is refused while it holds it; its old `ledger_seq next` and old release work (the old gate
        accepts the fences around it); then a reservation takes the next number and fences SEQ-CL, and an old claim of
        SEQ-CL is refused from then on."""
        r = self.old_tool("claim", "SEQ-CL", "--worker", self.OLD, "--session", "sess-oldr/rec", "--ttl-min", "60", at="2026-12-29T10:00:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        tok = r.stdout.split("token ")[1].split()[0]
        r = self.new_tool(self.U2, "reserve", "CL", "--worker", self.U2, "--session", "sess-newa/rec", "--model", "claude-opus-5-6",
                          at="2026-12-29T10:05:00Z", script="ledger_seq.py")
        self.assertNotEqual(r.returncode, 0, r.stdout)
        self.assertIn(f"LEASE_HELD SEQ-CL by {self.OLD}", r.stdout)
        self.assertFalse(L.is_fence(self.main_lease("SEQ-CL")))              # the live hold is never fenced over
        r = self.new_tool(self.U3, "migrate", at="2026-12-29T10:05:30Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertFalse(L.is_fence(self.main_lease("SEQ-CL")))
        self.assertEqual(self.ref_lease("SEQ-CL")["mirrorOf"], "atlas-coordination:leases/SEQ-CL.json")   # mirrored only
        r = self.old_tool("next", "CL", "--worker", self.OLD, "--token", tok, at="2026-12-29T10:06:00Z", script="ledger_seq.py")
        self.assertEqual((r.returncode, r.stdout.strip()), (0, "A901"), r.stdout + r.stderr)
        r = self.old_tool("release", "SEQ-CL", "--worker", self.OLD, "--token", tok, at="2026-12-29T10:07:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)                 # honoured: the old gate passes with fences
        self.assertEqual(self.main_lease("SEQ-CL")["state"], "RELEASED")
        r = self.new_tool(self.U2, "reserve", "CL", "--worker", self.U2, "--session", "sess-newa/rec", "--model", "claude-opus-5-6",
                          at="2026-12-29T10:08:00Z", script="ledger_seq.py")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn(f"RESERVED CL A901 (SEQ-CL token {int(tok) + 1}", r.stdout)   # A901 was never recorded: no gap rule broken
        self.assertTrue(L.is_fence(self.main_lease("SEQ-CL")))
        r = self.old_tool("claim", "SEQ-CL", "--worker", self.OLD, "--session", "sess-oldr/rec", at="2026-12-29T10:09:00Z")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(f"LEASE_HELD SEQ-CL by {L.FENCE_WORKER}", r.stdout)
        r = self.old_tool("next", "CL", "--worker", self.OLD, "--token", tok, at="2026-12-29T10:10:00Z", script="ledger_seq.py")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("SEQ_LEASE_REQUIRED", r.stdout)

    def test_concurrent_migrations(self):
        """Three new-tool workers run the cutover at the same moment: one registry entry, one fence per unit, the live
        old lease neither fenced nor lost; a fourth run changes nothing."""
        clones = list(self.new.values()) + [os.path.join(self.base, "c3")]
        git(self.base, "clone", "-q", "-b", "atlas-coordination", self.bare, clones[2])
        go, out = threading.Barrier(3), {}

        def run(i, root):
            go.wait()
            out[i] = L.migrate(root, worker=[self.U2, self.U3, self.U2][i])
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:00:00Z", KF_REGEN="0"):
            ts = [threading.Thread(target=run, args=(i, c)) for i, c in enumerate(clones)]
            for t in ts:
                t.start()
            for t in ts:
                t.join()
        self.assertTrue(all(ok for ok, _m in out.values()), out)
        log = lambda *p: git(self.base, "--git-dir", self.bare, "log", "--format=%H", "refs/heads/atlas-coordination", "--", *p).stdout.split()  # noqa: E731
        self.assertEqual(len(log(f"config/workers/{L.FENCE_WORKER}.json")), 1)
        for u in ("SEQ-CL", self.Q1):
            self.assertEqual(len(log(f"leases/{u}.json")), 1, u)              # fenced exactly once, never overwritten
            self.assertTrue(L.is_fence(self.main_lease(u)), u)
        pre = self.main_lease("ADHOC-PRE")
        self.assertEqual((pre["worker"], pre["state"]), (self.OLD, "HELD"))
        self.assertEqual(self.ref_lease("ADHOC-PRE")["mirrorOf"], "atlas-coordination:leases/ADHOC-PRE.json")
        head = git(self.base, "--git-dir", self.bare, "rev-parse", "refs/heads/atlas-coordination").stdout.strip()
        lref = git(self.base, "--git-dir", self.bare, "rev-parse", f"refs/heads/{L.lease_ref()}").stdout.strip()
        with env(**GIT_ENV, KF_NOW="2026-12-29T10:01:00Z", KF_REGEN="0"):
            ok, msg = L.migrate(clones[0])
        self.assertTrue(ok, msg)
        self.assertIn("no change to push", msg)
        self.assertEqual(git(self.base, "--git-dir", self.bare, "rev-parse", "refs/heads/atlas-coordination").stdout.strip(), head)
        self.assertEqual(git(self.base, "--git-dir", self.bare, "rev-parse", f"refs/heads/{L.lease_ref()}").stdout.strip(), lref)
        # the migrated branch passes the OLD and the new structure checks
        git(clones[0], "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        r = self.run_tool(os.path.join(OLD_TOOLS, "lease.py"), clones[0], ["--check"], "2026-12-29T10:02:00Z", KF_ROOT=clones[0],
                          PYTHONPATH=os.path.join(clones[0], "tools"))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("LEASES_OK", r.stdout)
        self.assertEqual(L.check(clones[0]), [])
        self.assertEqual(W.check(clones[0]), [])

    def test_old_tool_release_of_a_pre_cutover_lease(self):
        """An old-tool lease taken before the cutover stays valid: after the migration its holder's old heartbeat and old
        release are honoured (in the old path); new tools respect it while it is live and take it over only after the
        release, with a higher token, fencing it; an old re-claim is refused. A holder that pulled the new tools
        heartbeats its pre-cutover lease in the old path too."""
        r = self.new_tool(self.U2, "migrate", at="2026-12-29T10:00:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        tok = str(self.main_lease("ADHOC-PRE")["token"])
        r = self.old_tool("heartbeat", "ADHOC-PRE", "--worker", self.OLD, "--token", tok, "--ttl-min", "120", at="2026-12-29T10:10:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.main_lease("ADHOC-PRE")["expiresUtc"], "2026-12-29T12:10:00Z")   # honoured in the old path
        r = self.new_tool(self.U2, "claim", "ADHOC-PRE", "--worker", self.U2, "--session", "sess-newa/w", at="2026-12-29T10:11:00Z")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(f"LEASE_HELD ADHOC-PRE by {self.OLD}", r.stdout)
        # the holder pulled the new tools for a moment: its heartbeat still goes to the old path (same holder, same token)
        r = self.run_tool(os.path.join(ROOT, "tools", "lease.py"), self.old, ["heartbeat", "ADHOC-PRE", "--worker", self.OLD, "--token", tok,
                                                                              "--ttl-min", "90"], "2026-12-29T10:12:00Z", KF_ROOT=self.old)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("old-path lease", r.stdout)
        self.assertEqual(self.main_lease("ADHOC-PRE")["expiresUtc"], "2026-12-29T11:42:00Z")
        r = self.old_tool("release", "ADHOC-PRE", "--worker", self.OLD, "--token", tok, at="2026-12-29T10:13:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)                 # the old gate accepts the fenced branch
        self.assertEqual(self.main_lease("ADHOC-PRE")["state"], "RELEASED")
        r = self.new_tool(self.U2, "claim", "ADHOC-PRE", "--worker", self.U2, "--session", "sess-newa/w", at="2026-12-29T10:14:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn(f"token {int(tok) + 1}", r.stdout)
        f = self.main_lease("ADHOC-PRE")
        self.assertTrue(L.is_fence(f))
        self.assertEqual((f["prior"]["state"], f["prior"]["worker"]), ("RELEASED", self.OLD))
        r = self.old_tool("claim", "ADHOC-PRE", "--worker", self.OLD, "--session", "sess-oldr/w", at="2026-12-29T10:15:00Z")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn(f"LEASE_HELD ADHOC-PRE by {L.FENCE_WORKER}", r.stdout)
        self.assertEqual((self.ref_lease("ADHOC-PRE")["worker"], self.ref_lease("ADHOC-PRE")["state"]), (self.U2, "HELD"))

    def test_new_unit_after_cutover_is_fenced_from_old_tools(self):
        """A unit that appears in the queue after the cutover (a content push adds G902) is fenced by the next new-tool
        lease push; the old checkout's own claim (it fast-forwards to the new branch first, then judges with the old
        code) is refused, as it is for the units fenced at the cutover."""
        r = self.new_tool(self.U2, "migrate", at="2026-12-29T10:00:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(L.is_fence(self.main_lease(self.Q1)))
        self.assertIsNone(self.main_lease(self.Q2))
        git(self.seed, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        self.queue([self.Q1, self.Q2])
        git(self.seed, "add", "-A")
        git(self.seed, "commit", "-q", "-m", "a new batch reaches the queue")
        git(self.seed, "push", "-q", "origin", "atlas-coordination")
        r = self.new_tool(self.U3, "claim", "ADHOC-Z", "--worker", self.U3, "--session", "sess-newb/w", at="2026-12-29T10:05:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(L.is_fence(self.main_lease(self.Q2)))                   # fenced by the next lease push
        for unit, stale in ((self.Q2, False), (self.Q1, True), ("ADHOC-Z", True)):
            r = self.old_tool("claim", unit, "--worker", self.OLD, "--session", "sess-oldr/w", at="2026-12-29T10:06:00Z", stale=stale)
            self.assertNotEqual(r.returncode, 0, unit + r.stdout)
            self.assertIn(f"LEASE_HELD {unit} by {L.FENCE_WORKER}", r.stdout)
        self.assertIsNone(self.ref_lease(self.Q2))                               # nobody holds it: it is only fenced
        with env(KF_NOW="2026-12-29T10:07:00Z"):
            L.fetch_leases(self.new[self.U2])
            git(self.new[self.U2], "fetch", "-q", "origin")
            self.assertNotIn(self.Q2, L.live_view(self.new[self.U2]))           # a fence with no prior stands for no lease


    # ----------------------------------------------------------------------------------- LC-D76a r3: old code paths

    OLD_WQ = ('''"""The worst old work_queue (review r2 backlog: an old lease.py loaded from a stale tools/ copy with KF_ROOT
imports the OLD work_queue, which judges the retired fence holder ineligible - UNREGISTERED_WORKER - and the claimer
eligible): every live holder is ineligible, every claimer eligible."""


def lease_holder_ineligible(uid, root=None, data=None):
    return True, f"UNREGISTERED_WORKER Claude-MIGRATED-TO-atlas-leases: register first (runbooks/JOIN.md)"


def holder_ineligible(u, lz, data):
    return True


def eligibility(uid, worker, session, model, root=None, data=None):
    return True, "ELIGIBLE"
''')

    def old_wq_tool(self, *args, at, regen=True):
        """The old lease.py (OLD_TOOLS, byte for byte) with the OLD work_queue first on sys.path and KF_ROOT on the old
        checkout; regen as an old tool does it by default (its "regenerate" step runs the checkout's tools)."""
        d = os.path.join(self.base, "old-work-queue")
        if not os.path.isdir(d):
            os.makedirs(d)
            with open(os.path.join(d, "work_queue.py"), "w") as f:
                f.write(self.OLD_WQ)
        return self.run_tool(os.path.join(OLD_TOOLS, "lease.py"), self.old, list(args), at, KF_ROOT=self.old,
                             PYTHONPATH=os.pathsep.join([d, os.path.join(self.old, "tools")]), KF_REGEN="1" if regen else "0")

    def hold_on_ref(self, who, unit, at):
        with env(**GIT_ENV, KF_NOW=at, KF_REGEN="0"):
            ok, msg = L.cas_lease(self.new[who], lambda r=None: L.claim(unit, who, f"sess-{who[7:]}/w", ttl=300, root=r or self.new[who],
                                                                       check_eligible=False)[:2], f"claim {unit}", worker=who)
        self.assertTrue(ok, msg)
        return int(msg.split("token ")[1].split()[0])

    def main_head(self):
        return git(self.base, "--git-dir", self.bare, "rev-parse", "refs/heads/atlas-coordination").stdout.strip()

    def test_old_work_queue_never_takes_over_a_fence(self):
        """Review r2 backlog: an old lease.py whose work_queue is the OLD one (KF_ROOT from a stale tools/ copy) took over
        a fence (INELIGIBLE_TAKEN_OVER) and claimed a unit another worker held on the lease ref. Now its commit never
        leaves: its "regenerate" step (tools/work_queue.py build of the checkout it writes to, which it has just
        fast-forwarded to the new tools) refuses the write over the fence, the OLD gate fails (GATE_FAILED) and its cas
        loop undoes the commit. Nothing reaches origin; the fence and the ref holder stand. The same for an old release
        of the fence under its label (the first step of a two-step takeover)."""
        tok = self.hold_on_ref(self.U2, self.Q1, "2026-12-29T10:00:00Z")
        self.assertTrue(L.fence_ok(self.main_lease(self.Q1)))
        head = self.main_head()
        r = self.old_wq_tool("claim", self.Q1, "--worker", self.OLD, "--session", "sess-oldr/w", at="2026-12-29T10:01:00Z")
        self.assertNotEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("GATE_FAILED (nothing pushed)", r.stdout)
        self.assertIn(f"LEASE_UNREGISTERED leases/{self.Q1}.json: holder {L.GUARD_HOLDER}", r.stdout)
        self.assertEqual(self.main_head(), head)
        self.assertTrue(L.fence_ok(self.main_lease(self.Q1)))
        self.assertEqual((self.ref_lease(self.Q1)["worker"], self.ref_lease(self.Q1)["token"]), (self.U2, tok))
        st = git(self.old, "status", "--porcelain", "--untracked-files=no").stdout.strip()
        self.assertEqual(st, "", st)                                              # the old checkout is left clean
        fence_tok = str(self.main_lease(self.Q1)["token"])
        r = self.old_wq_tool("release", self.Q1, "--worker", L.FENCE_WORKER, "--token", fence_tok, at="2026-12-29T10:02:00Z")
        self.assertNotEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("GATE_FAILED", r.stdout)
        self.assertEqual(self.main_head(), head)
        r = self.new_tool(self.U3, "claim", self.Q1, "--worker", self.U3, "--session", "sess-newb/w", at="2026-12-29T10:03:00Z")
        self.assertIn(f"LEASE_HELD {self.Q1} by {self.U2}", r.stdout)

    def test_a_write_over_a_fence_that_lands_counts_for_nothing(self):
        """Defence in depth, for an old write that does reach origin (its regenerate step switched off, KF_REGEN=0): the
        file it leaves is VOID. The ref holder still holds the unit (new claim refused, its verify passes, the old
        taker's fails), the derived files read nothing from it, --check reports LEASE_FENCE_VOID, and the next lease
        push puts the fence back (same prior, the void file kept under voided); the old taker's heartbeat is then
        refused by its own tool."""
        tok = self.hold_on_ref(self.U2, self.Q1, "2026-12-29T10:00:00Z")
        r = self.old_wq_tool("claim", self.Q1, "--worker", self.OLD, "--session", "sess-oldr/w", at="2026-12-29T10:01:00Z", regen=False)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)                    # it landed: INELIGIBLE_TAKEN_OVER
        self.assertIn("took over a lease whose holder is no longer eligible", r.stdout)
        void = self.main_lease(self.Q1)
        self.assertTrue(L.fence_void(void))
        self.assertEqual(void["worker"], self.OLD)
        vtok = str(void["token"])
        u2, u3 = self.new[self.U2], self.new[self.U3]
        for c in (u2, u3):
            git(c, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        with env(KF_NOW="2026-12-29T10:02:00Z"):
            L.fetch_leases(u2)
            v = L.live_view(u2)
            self.assertEqual((v[self.Q1]["worker"], v[self.Q1]["token"]), (self.U2, tok))
            self.assertGreaterEqual(v[self.Q1]["fencing"], int(vtok))
            self.assertNotIn(self.Q1, L.load_all(u2))                              # derived files: nothing from it
        self.assertTrue(any(e.startswith(f"LEASE_FENCE_VOID leases/{self.Q1}.json") for e in L.check(u2)), L.check(u2))
        r = self.new_tool(self.U2, "verify", self.Q1, "--worker", self.U2, "--token", str(tok), at="2026-12-29T10:03:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        r = self.new_tool(self.U3, "verify", self.Q1, "--worker", self.OLD, "--token", vtok, at="2026-12-29T10:03:00Z")
        self.assertNotEqual(r.returncode, 0, r.stdout)
        r = self.new_tool(self.U3, "claim", self.Q1, "--worker", self.U3, "--session", "sess-newb/w", at="2026-12-29T10:04:00Z")
        self.assertIn(f"LEASE_HELD {self.Q1} by {self.U2}", r.stdout)
        prior_before = git(self.base, "--git-dir", self.bare, "log", "--format=%H", "refs/heads/atlas-coordination", "--",
                           f"leases/{self.Q1}.json").stdout.split()[-1]
        first = json.loads(git(self.base, "--git-dir", self.bare, "show", f"{prior_before}:leases/{self.Q1}.json").stdout)
        r = self.new_tool(self.U3, "migrate", at="2026-12-29T10:05:00Z")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        f = self.main_lease(self.Q1)
        self.assertTrue(L.fence_ok(f))
        self.assertEqual(f["prior"], first["prior"])
        self.assertEqual(f["voided"][0]["worker"], self.OLD)
        git(u3, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        self.assertEqual(L.check(u3), [])
        r = self.old_wq_tool("heartbeat", self.Q1, "--worker", self.OLD, "--token", vtok, at="2026-12-29T10:06:00Z", regen=False)
        self.assertNotEqual(r.returncode, 0, r.stdout)
        self.assertIn(f"LEASE_NOT_HELD {self.Q1}: held by {L.FENCE_WORKER}", r.stdout)
        self.assertEqual((self.ref_lease(self.Q1)["worker"], self.ref_lease(self.Q1)["token"]), (self.U2, tok))


class CompiledPython(unittest.TestCase):
    """LC-D76 r4: the fast-path key (tools/sync_push.py cache_key) hashes every file of the working tree, derived files
    included; only compiled python (a by-product of its source, rewritten by imports) is left out, and none is tracked."""
    def test_compiled_python_is_never_an_input(self):
        d = tempfile.mkdtemp(prefix="lcd76-pyc-")
        try:
            git(d, "init", "-q")
            for rel, body in (("tools/a.py", "x = 1\n"), ("tools/__pycache__/a.cpython-313.pyc", "\0bytes"), ("tests/b.pyc", "\0")):
                os.makedirs(os.path.dirname(os.path.join(d, rel)), exist_ok=True)
                with open(os.path.join(d, rel), "w") as f:
                    f.write(body)
            git(d, "add", "-A", "-f")
            git(d, "commit", "-q", "-m", "s")     # even a TRACKED .pyc (the branch had one) is left out of the key
            self.assertEqual([p for p, _c in SP.content_rows(d)], ["tools/a.py"])
            tracked = set(git(ROOT, "ls-files", "*.pyc").stdout.split()) - set(git(ROOT, "ls-files", "--deleted").stdout.split())
            self.assertFalse(tracked, "no compiled python is tracked on the branch")
        finally:
            shutil.rmtree(d, ignore_errors=True)


class RecordBatchQueue(unittest.TestCase):
    def test_cap_and_kinds(self):
        self.assertEqual(Q.RECORD_BATCH_MAX, A.LC_D76_MAX_BATCHES)
        src = Q._rt(os.path.join(ROOT, "tools", "work_queue.py"))
        self.assertIn('u["kind"] in ("lean", "ingest")', src)
        t = Q._rt(os.path.join(ROOT, "runbooks", "templates", "lean-record-batch.txt"))
        for must in ("globalAliasCoveredBatches", "LC_D76_LEDGER_REFUSED", "{{MAX}}", "{{INGEST_RECORDS}}", "ledger_seq.py reserve CL"):
            self.assertIn(must, t)
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "work_queue.py"), "next", "--worker", REC, "--record-batch", "50"],
                           cwd=ROOT, capture_output=True, text=True)
        self.assertIn("UNREGISTERED_WORKER", r.stdout)       # only registered workers
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "work_queue.py"), "next", "--worker", "Claude", "--record-batch", "50"],
                           cwd=ROOT, capture_output=True, text=True)
        self.assertIn(r.returncode, (0, 3), r.stdout[-500:] + r.stderr[-500:])
        if r.returncode == 0:
            units = r.stdout.splitlines()[0].split()[1:]
            self.assertTrue(1 <= len(units) <= 10, units)     # never more than 10 batches for one ledger
            self.assertTrue(all(u.endswith("-RECORD") and (u.startswith(("G", "IL", "IG"))) for u in units), units)


if __name__ == "__main__":
    unittest.main()
