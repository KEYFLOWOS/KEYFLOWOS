"""LC-D72 r3 end-to-end proof: units are completed and PUSHED through the real gates, in a throw-away copy.

Review r2 [SWEEP:ingest]: the ingest template appended labels to research/RP-DOSSIER-PURPOSE/globals.json, which
tests/test_lc_d69.py pins to the LC-D69 queue, so no ingest unit could ever pass prepush. This file proves the repair
the only way that counts - by doing the work as the templates say, in a temporary origin + clone of this checkout, and
pushing it with tools/sync_push.sh (which runs the full tools/prepush.sh, tests/test_lc_d69.py included):

  IngestEndToEnd   one real 2-label pair of the pinned LC-D72j ingest queue (IG003: Butcher, Artificial insemination
                   technician): register three workers, claim, classify (scope/ingest/IG003.json), PUSH (full prepush);
                   independent review (reviews/INGEST), push; record the reviewed ALIAS label (ledger number by
                   tools/ledger_seq.py reserve, LC-D76: SEQ-CL never held; CL-GALIAS ledger whose mapFile is the record), PUSH (full prepush).
                   The ALIAS counts in v1_globalAliasCovered, the NEEDS_DOSSIER label becomes lean batch IL003, the
                   D69 queue and globals.json are byte-identical, notYetOnBranch falls by 2.
  Sweep            every other unit type, from the documented outputs of its template:
                   lean author, review (HOLD), repair, same-reviewer re-check and record of IL003 (the ingest NEEDS_DOSSIER label,
                   recorded in a CL-LEAN ledger); LC-D74 r2: an independent re-review of two Claude-Gauss pairs (IG001 r1,
                   IG045 r2, on Gauss's own model) pushed through the FULL prepush;
                   depth author/attack/repair/review-key/delta outputs (wip HANDOFF, AUDIT, LC-D36 reviews, -delta);
                   depth record (the template's model ledger re-recorded after LC-D72 by a registered recorder, in a
                   rewound sandbox: no owner-approved depth scope is open on the branch, LC-D69b); global alias
                   (OWNER_BLOCKED, never offered); then one more full prepush + push over all of it.

It runs prepush itself (about 6 minutes a run), so it is NOT in tools/prepush.sh; run it by hand after changing a
template, a gate or this flow:   python3 tests/test_lc_d72_e2e.py
KF_E2E_FAST=1 replaces the full prepush runs by the fast gates (for iterating only; the proof is the full run).
Hermetic: nothing outside tempfile (TMPDIR) is written; no network; the classification and dossier contents here are
test fixtures, never recorded on the branch."""
import hashlib, json, os, re, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d69_prefix  # noqa: E402

FAST = os.environ.get("KF_E2E_FAST") == "1"
GIT_ENV = {"GIT_AUTHOR_NAME": "lc-d72-e2e", "GIT_AUTHOR_EMAIL": "e2e@invalid", "GIT_COMMITTER_NAME": "lc-d72-e2e",
           "GIT_COMMITTER_EMAIL": "e2e@invalid", "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
FAST_GATES = ["tools/atlas_state.py --check", "tools/ingest.py --check", "tools/work_queue.py --check", "tools/lane_check.py --check",
              "tools/atlas_progress.py --check", "tools/bottleneck_engine.py --check", "tools/worker.py --check", "tools/lease.py --check",
              "tools/ledger_seq.py --check", "tools/orphan_check.py --check", "tools/check_review.py", "tools/enforcement_audit.py --check",
              "tools/review_history.py --check", "tools/independence_audit.py --check"]
REBUILD = ["tools/atlas_state.py", "tools/worker.py build", "tools/work_queue.py build", "tools/independence_audit.py build",
           "tools/bottleneck_engine.py --update-measured",
           "tools/atlas_progress.py", "tools/bottleneck_engine.py"]
A, B, C = "Claude-e2ea", "Claude-e2eb", "Claude-e2ec"
D, E = "Claude-e2ed", "Claude-e2ee"   # LC-D74: depth needs five independent workers (author, attacker x2 here, two keys)
MODEL = {A: "claude-opus-5-6", B: "claude-sonnet-5-6", C: "claude-opus-5-6", D: "claude-opus-5-6", E: "claude-sonnet-5-6"}
PAIR = "IG003"
BUTCHER, AIT = "PW-DISC-" + hashlib.sha256(b"butcher").hexdigest()[:16], "PW-DISC-" + hashlib.sha256(b"artificial insemination technician").hexdigest()[:16]


def sha(b):
    return hashlib.sha256(b).hexdigest()


# LC-D76 (the pre-existing fast-mode failure): the seed is this checkout, i.e. the live branch, and every unit this flow
# drives (IG003 classified afresh, the independent re-review of Gauss's IG001 r1 / IG045 r2, the lean batches IL003 /
# IL001 of their NEEDS_DOSSIER labels) has since been done for real by the workforce, so the queue no longer offered them
# (IG003-INGEST missing; StopIteration on the IG001 re-review). rewind() takes exactly that later work back out of the
# seed, the way the branch looked before it: the pair's record and reviews (FRESH), or the reviews by anyone but the
# record's author (REREVIEW: the author's own reviews stay, void under LC-D74), every ledger that recorded one of those
# pairs' labels (alias or lean; only ledgers after the pinned pre-D74 MANIFEST prefix, which are not pinned) and the
# lean reviews of those labels. Nothing else changes, so the flow is again what it proves, whatever the branch has done.
FRESH, REREVIEW = (PAIR,), ("IG001", "IG045")


def rewind(seed):
    """Rewind the seed for FRESH and REREVIEW (see above). Returns the removed review paths (for the history re-pin)."""
    sys.path.insert(0, os.path.join(seed, "tools"))
    import atlas_state, ingest as I  # noqa: E402
    q = rj(os.path.join(seed, *I.QUEUE))
    ql = q.get("labels") if isinstance(q, dict) else q
    labels = {x["id"] for x in ql if x.get("ingestBatch") in FRESH + REREVIEW}
    assert labels, "REWIND: no labels for the rewound pairs in the ingest queue"
    gone = []
    for b in FRESH:
        if os.path.exists(os.path.join(seed, "scope", "ingest", f"{b}.json")):
            os.remove(os.path.join(seed, "scope", "ingest", f"{b}.json"))
    rdir = os.path.join(seed, "reviews", "INGEST")
    for f in sorted(os.listdir(rdir)):
        m = re.match(r"REVIEW-(IG\d{3})-", f)
        if not m or m.group(1) not in FRESH + REREVIEW:
            continue
        if m.group(1) in REREVIEW:
            au = rj(os.path.join(seed, "scope", "ingest", f"{m.group(1)}.json")).get("authorWorker")
            if rj(os.path.join(rdir, f)).get("reviewerWorker") == au:
                continue
        os.remove(os.path.join(rdir, f))
        gone.append(f"reviews/INGEST/{f}")
    ldir = os.path.join(seed, "reviews", "LEAN")
    for f in sorted(os.listdir(ldir)):
        if any(f.startswith(f"REVIEW-{i}-") for i in labels):
            os.remove(os.path.join(ldir, f))
            gone.append(f"reviews/LEAN/{f}")
    man = rj(os.path.join(seed, "ledgers", "MANIFEST.json"))
    npin = len(rj(os.path.join(seed, *atlas_state.LC_D74_PREFIX))["entries"])
    keep = []
    for k, e in enumerate(man["order"]):
        d = rj(os.path.join(seed, "ledgers", e["file"]))
        ids = {x.get("id") for x in d.get("leanCertified") or [] if isinstance(x, dict)}
        for _sc, blk in atlas_state.galias_blocks(d):
            ids |= {x.get("globalId") for x in blk.get("labels") or [] if isinstance(x, dict)}
        if ids & labels:
            assert k >= npin, f"REWIND: {e['file']} records a rewound label inside the pinned pre-D74 prefix"
            os.remove(os.path.join(seed, "ledgers", e["file"]))
            continue
        keep.append(e)
    man["order"] = keep
    with open(os.path.join(seed, "ledgers", "MANIFEST.json"), "w", encoding="utf-8") as f:
        json.dump(man, f, indent=1, ensure_ascii=False)
        f.write("\n")
    sys.path.remove(os.path.join(seed, "tools"))
    for mod in ("atlas_state", "ingest", "worker", "lease", "work_queue"):
        sys.modules.pop(mod, None)
    return set(gone)


def rj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


class Repo:
    """A bare origin and a work clone holding this checkout's files (tracked and new, as they are now)."""

    def __init__(self):
        self.t = tempfile.mkdtemp(prefix="lcd72e2e-")
        seed = os.path.join(self.t, "seed")
        files = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT, capture_output=True, check=True).stdout
        for rel in [f for f in files.decode().split("\0") if f]:
            src = os.path.join(ROOT, rel)
            if not os.path.isfile(src) or rel.startswith(("wip/", "leases/")):  # no stray local work or leases in the seed
                continue
            dst = os.path.join(seed, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(src, dst)
        dropped = rewind(seed)
        d69_prefix.repin_review_history(seed, drop=lambda f: f in dropped)   # the seed deliberately drops those review files
        for _ in range(2):   # the derived files of the rewound seed (the replay, queue, audit, progress, bottlenecks)
            for c in REBUILD:
                subprocess.run([sys.executable, *c.split()], cwd=seed, capture_output=True, text=True, check=True)
        self.git(seed, "init", "-q", "-b", "atlas-coordination")
        self.git(seed, "add", "-A")
        self.git(seed, "commit", "-q", "-m", "e2e seed")
        self.git(self.t, "clone", "-q", "--bare", seed, "origin.git")
        self.git(self.t, "clone", "-q", "-b", "atlas-coordination", "origin.git", "work")
        shutil.rmtree(seed)
        self.w = os.path.join(self.t, "work")
        # LC-D76a r2: the cutover (fence holder registered, SEQ-* and the queue fenced in the old lease path) happens with
        # the first lease push of the new tools; do it up front so the flow starts from a cut-over branch
        self.py("tools/lease.py migrate --worker Claude")
        self.git(self.w, "pull", "-q", "--ff-only", "origin", "atlas-coordination")

    def close(self):
        shutil.rmtree(self.t, ignore_errors=True)

    @staticmethod
    def rb(p):
        with open(p, "rb") as f:
            return f.read()

    def env(self, worker=None):
        e = {k: v for k, v in os.environ.items() if not k.startswith("KF_")}
        e.update(GIT_ENV)
        if worker:
            e["KF_WORKER"] = worker
        return e

    def git(self, cwd, *a, check=True):
        return subprocess.run(["git", *a], cwd=cwd, capture_output=True, text=True, check=check, env=self.env())

    def run(self, cmd, worker=None, check=True):
        r = subprocess.run(cmd, cwd=self.w, capture_output=True, text=True, env=self.env(worker), shell=isinstance(cmd, str))
        if check and r.returncode != 0:
            raise AssertionError(f"{cmd} -> {r.returncode}\n{r.stdout[-3000:]}\n{r.stderr[-3000:]}")
        return r

    def py(self, args, worker=None, check=True):
        return self.run([sys.executable, *args.split()] if isinstance(args, str) else [sys.executable, *args], worker, check)

    def p(self, *a):
        return os.path.join(self.w, *a)

    def write(self, rel, obj):
        os.makedirs(os.path.dirname(self.p(rel)), exist_ok=True)
        body = (json.dumps(obj, indent=1, ensure_ascii=False) + "\n").encode()
        with open(self.p(rel), "wb") as f:
            f.write(body)
        return sha(body)

    def state(self):
        return rj(self.p("state", "ATLAS-STATE.json"))

    def queue(self):
        """The queue derived afresh from the work tree (never writes: lease claims need a clean tree)."""
        out = self.py(["-c", "import sys,json;sys.path.insert(0,'tools');import work_queue as Q;print(json.dumps(Q.derive(Q.collect())[0]))"]).stdout
        return {u["id"]: u for u in json.loads(out)}

    def now(self):
        return self.py(["-c", "import sys;sys.path.insert(0,'tools');import lease;print(lease.now())"]).stdout.strip()

    def push(self, worker, msg, full):
        """Commit everything and push it the way a worker does: tools/sync_push.sh (full prepush) - or, for the steps in
        between, the same rebuild plus the fast gates and a plain push (the full run at the checkpoints covers them)."""
        self.git(self.w, "add", "-A")
        if self.git(self.w, "diff", "--cached", "--quiet", check=False).returncode:
            self.git(self.w, "commit", "-q", "-m", f"{msg}\n\nAtlas-Worker: {worker}")
        if full and not FAST:
            if not self.git(self.w, "rev-list", "origin/atlas-coordination..HEAD").stdout.strip():
                # nothing left to push (every output already went up): run the full prepush over the tree as it is
                r = self.run(["tools/prepush.sh"], worker, check=False)
                out = r.stdout + r.stderr
                assert r.returncode == 0 and "PREPUSH_OK" in out, out[-4000:]
                return out
            r = self.run(["tools/sync_push.sh"], worker, check=False)
            out = r.stdout + r.stderr
            assert r.returncode == 0 and "PREPUSH_OK" in out and "SYNC_PUSH_OK" in out, out[-4000:]
            return out
        # a unit's first claim fences it in the old lease path (LC-D76a r2): those leases/-only commits rebase cleanly
        self.git(self.w, "pull", "-q", "--rebase", "origin", "atlas-coordination")
        for _ in range(2):
            for c in REBUILD:
                self.py(c, worker)
        for c in FAST_GATES + ["tools/worker.py --check --check-diff origin/atlas-coordination"]:
            r = self.py(c, worker, check=False)
            assert r.returncode == 0, f"{c}\n{r.stdout[-2500:]}{r.stderr[-1500:]}"
        self.git(self.w, "add", "-A")
        if self.git(self.w, "diff", "--cached", "--quiet", check=False).returncode:
            self.git(self.w, "commit", "-q", "-m", f"Regenerate derived files\n\nAtlas-Worker: {worker}")
        self.git(self.w, "push", "-q", "origin", "atlas-coordination")
        return "FAST_GATES_OK"

    def lease_doc(self, unit):
        """LC-D76a: a lease as pushed to the lease ref refs/heads/atlas-leases (leases never go to atlas-coordination)."""
        self.git(self.w, "fetch", "-q", "origin", "+refs/heads/atlas-leases:refs/remotes/origin/atlas-leases")
        return json.loads(self.git(self.w, "show", "refs/remotes/origin/atlas-leases:leases/" + unit + ".json").stdout)

    def lease(self, args, worker):
        return self.py(f"tools/lease.py {args}", worker)

    def claim(self, unit, worker, session, ttl=120):
        out = self.lease(f"claim {unit} --worker {worker} --session {session} --model {MODEL[worker]} --ttl-min {ttl}", worker).stdout
        m = re.search(r"token (\d+)", out)
        assert m, out
        return m.group(1)

    def refused(self, unit, worker, session):
        r = self.py(f"tools/lease.py claim {unit} --worker {worker} --session {session} --model {MODEL[worker]}", worker, check=False)
        assert r.returncode != 0, r.stdout
        return r.stdout + r.stderr

    def canonical_ledger(self, code):
        return self.py(["-c", "import sys,json;sys.path.insert(0,'tools');import atlas_state as a;m=json.load(open('ledgers/MANIFEST.json'));"
                              "r=a.replay(m);b=set((m['baseline'].get('ids') or {}).get('canonical') or []);"
                              f"c='{code}';print(r[5].get(c) or r[7].get(c) or r[0].get(c) or ('BASELINE' if c in b else 'NONE'))"]).stdout.strip()

    def manifest_append(self, rel, drive="E2E-DRIVE-ID"):
        man = rj(self.p("ledgers", "MANIFEST.json"))
        with open(self.p(rel), "rb") as f:
            man["order"].append({"file": os.path.basename(rel), "sha256": sha(f.read()), "driveId": drive})
        with open(self.p("ledgers", "MANIFEST.json"), "w", encoding="utf-8") as f:
            json.dump(man, f, indent=1, ensure_ascii=False)
            f.write("\n")


def session(worker, role):
    return f"{worker}/{role}"


class IngestEndToEnd(unittest.TestCase):
    """One real ingest pair, classify -> review -> record, pushed through the full prepush (incl. tests/test_lc_d69.py)."""

    @classmethod
    def setUpClass(cls):
        cls.r = Repo()
        cls.pinned = {p: sha(Repo.rb(os.path.join(cls.r.w, p)))
                      for p in ("research/RP-DOSSIER-PURPOSE/globals.json", "scope/CL-GLOBAL-TITLES-D69-r5.json", "scope/CL-GLOBAL-INGEST-D72-r1.json")}
        for w in (A, B, C, D, E):
            cls.r.py(f"tools/worker.py register --name {w} --session {w} --model {MODEL[w]} --push", w)
        cls.base_state = cls.r.state()
        cls.base_progress = rj(cls.r.p("state", "PROGRESS.json"))
        cls.log = []

    @classmethod
    def tearDownClass(cls):
        if os.environ.get("KF_E2E_KEEP") == "1":
            print("kept", cls.r.t)
        else:
            cls.r.close()

    def test_ingest_unit_end_to_end_then_sweep(self):
        r = self.r
        self.ingest_classify(r)
        self.ingest_review(r)
        self.ingest_record(r)
        self.ingest_rereview_gauss(r)
        for p, h in self.pinned.items():   # the LC-D69 queue and globals.json are never touched
            self.assertEqual(sha(Repo.rb(r.p(p))), h, p)
        self.sweep_lean(r)
        self.sweep_depth(r)
        self.sweep_alias(r)
        out = r.push(C, "e2e sweep: every unit type's documented outputs", full=True)   # full prepush over all of it
        if not FAST:
            self.assertIn("PREPUSH_OK", out)

    # ------------------------------------------------------------------------------------------- ingest

    def ingest_classify(self, r):
        q = r.queue()
        self.assertIn(f"{PAIR}-INGEST", q)
        self.assertEqual(sorted(q[f"{PAIR}-INGEST"]["ids"]), sorted([BUTCHER, AIT]))
        nxt = r.py(f"tools/work_queue.py next --worker {A} --session {session(A, 'ingest')}").stdout
        self.assertIn("NEXT ", nxt)
        brief = r.py(f"tools/work_queue.py eligible {PAIR}-INGEST --worker {A} --session {session(A, 'ingest')}").stdout
        self.assertIn("ELIGIBLE", brief)
        tok = r.claim(f"{PAIR}-INGEST", A, session(A, "ingest"))
        sk = json.loads(r.py(f"tools/ingest.py skeleton {PAIR}").stdout)
        sk.update({"authorWorker": A, "authorSession": session(A, "ingest"), "authorModel": MODEL[A], "timestampUtc": r.now()})
        lab = {x["id"]: x for x in sk["labels"]}
        lab[BUTCHER].update({"onetCode": "51-3021.00", "onetTitle": "Butchers and Meat Cutters", "semanticRelation": "exact",
                             "proposedMethod": "ALIAS", "evidence": "E2E FIXTURE: O*NET 51-3021.00 reported title Butcher; same duties",
                             "candidate": {"draftCanonicalCandidate": "51-3021.00", "verdict": "CONFIRMED"}})
        lab[AIT].update({"onetCode": "45-2021.00", "onetTitle": "Animal Breeders", "semanticRelation": "narrower",
                         "proposedMethod": "NEEDS_DOSSIER", "evidence": "E2E FIXTURE: insemination is one task family of 45-2021.00",
                         "aliasRefused": "E2E FIXTURE: semen handling, herd health records and AI certification are duties of its own",
                         "candidate": {"draftCanonicalCandidate": "45-2021.00", "verdict": "CONFIRMED"}})
        r.write(f"scope/ingest/{PAIR}.json", sk)
        self.assertIn("INGEST_OK", r.py("tools/ingest.py --check").stdout)
        r.push(A, f"{PAIR}-INGEST: classification record", full=True)   # THE review-r2 defect: this push used to fail
        r.lease(f"release {PAIR}-INGEST --worker {A} --token {tok} --done --note scope/ingest/{PAIR}.json", A)
        q = r.queue()
        self.assertNotIn(f"{PAIR}-INGEST", q)
        self.assertIn(f"{PAIR}-INGEST-REVIEW-R1", q)
        prog = rj(r.p("state", "PROGRESS.json"))
        g0 = self.base_progress["bySource"]["global"]["notYetOnBranch"]["value"]
        self.assertEqual(prog["bySource"]["global"]["notYetOnBranch"]["value"], g0 - 2)
        gi = r.state()["v1_globalIngest"]   # LC-D74: the branch holds Claude-Gauss's other 359 records, so every pair is classified
        self.assertEqual(gi["classified"], gi["queueLabels"])
        # classifying reviews nothing: as many reviewed as on the branch (Gauss's self-reviews are void; independent
        # re-reviews by other workers have landed since this line said 0)
        self.assertEqual(gi["reviewed"], self.base_state["v1_globalIngest"]["reviewed"])

    def ingest_review(self, r):
        self.assertIn("ROLE_CONFLICT", r.refused(f"{PAIR}-INGEST-REVIEW-R1", A, session(A, "ingest")))
        self.assertIn("ROLE_CONFLICT", r.refused(f"{PAIR}-INGEST-REVIEW-R1", A, session(A, "fresh-review-label")))  # LC-D74
        tok = r.claim(f"{PAIR}-INGEST-REVIEW-R1", B, session(B, "review"))
        rec_sha = sha(Repo.rb(r.p("scope", "ingest", f"{PAIR}.json")))
        rec = rj(r.p("scope", "ingest", f"{PAIR}.json"))
        r.write(f"reviews/INGEST/REVIEW-{PAIR}-r1-{MODEL[B]}-{B}.json", {
            "schema": "peopleworks.atlas.ingest-review.v1", "unit": f"{PAIR}-INGEST-REVIEW-R1", "ingestBatch": PAIR,
            "record": {"file": f"scope/ingest/{PAIR}.json", "sha256": rec_sha, "revision": 1},
            "reviewerWorker": B, "reviewerSession": session(B, "review"), "reviewerModel": MODEL[B], "result": "PASS",
            "labels": [{"id": x["id"], "method": x["proposedMethod"], "agree": True, "note": "E2E FIXTURE"} for x in rec["labels"]],
            "findings": [], "timestampUtc": r.now()})
        self.assertIn("INGEST_OK", r.py("tools/ingest.py --check").stdout)
        r.push(B, f"{PAIR}-INGEST-REVIEW-R1: PASS", full=False)
        r.lease(f"release {PAIR}-INGEST-REVIEW-R1 --worker {B} --token {tok} --done", B)
        q = r.queue()
        self.assertIn(f"{PAIR}-INGEST-RECORD", q)
        self.assertEqual(q[f"{PAIR}-INGEST-RECORD"]["ids"], [BUTCHER])
        self.assertIn("IL003-LEAN-AUTHOR", q)
        self.assertEqual(q["IL003-LEAN-AUTHOR"]["ids"], [AIT])
        self.assertEqual(r.state()["v1_globalAliasCovered"]["covered"], self.base_state["v1_globalAliasCovered"]["covered"])  # nothing counted yet

    def ingest_record(self, r):
        self.assertIn("ROLE_CONFLICT", r.refused(f"{PAIR}-INGEST-RECORD", B, session(B, "review")))
        self.assertIn("ROLE_CONFLICT", r.refused(f"{PAIR}-INGEST-RECORD", A, session(A, "ingest")))
        tok = r.claim(f"{PAIR}-INGEST-RECORD", C, session(C, "record"))
        # LC-D76: the number by reservation (one push; SEQ-CL is left released in the same commit, never held)
        n = r.py(f"tools/ledger_seq.py reserve CL --worker {C} --session {session(C, 'record')} --model {MODEL[C]}", C).stdout.split()[2]
        self.assertRegex(n, r"^A\d{3,}$")
        r.git(r.w, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        self.assertEqual(r.lease_doc("SEQ-CL")["state"], "RELEASED")    # LC-D76a: on the lease ref, never the branch
        ts = r.now()
        name = f"CL-GALIAS-{ts[:10].replace('-', '')}-{n}-r1.json"
        rec_rel = f"scope/ingest/{PAIR}.json"
        rv_name = f"REVIEW-{PAIR}-r1-{MODEL[B]}-{B}.json"
        rec_sha = sha(Repo.rb(r.p(rec_rel)))
        rv_sha = sha(Repo.rb(r.p("reviews", "INGEST", rv_name)))
        cl = r.canonical_ledger("51-3021.00")
        self.assertNotEqual(cl, "NONE")
        r.write(f"ledgers/{name}", {
            "schema": "peopleworks.atlas.global-alias-coverage-ledger.v1", "admissionId": name[:-5], "ledgerSequence": n,
            "program": "LC-D69g", "workerName": "Claude", "recorderSession": session(C, "record"), "timestampUtc": ts,
            "authority": f"LC-D69g; LC-D70b; LC-D72j ({rec_rel})", "stage": "GLOBAL_ALIAS_COVERAGE_LEDGER_OF_RECORD",
            "exactIdCount": 1, "exactIdList": [BUTCHER], "admitted": [], "reversals": [],
            "globalAliasCovered": {"mapFile": rec_rel, "mapSha256": rec_sha, "mapAuthorSession": session(A, "ingest"),
                                   "review": {"file": rv_name, "sha256": rv_sha, "session": session(B, "review"), "model": MODEL[B], "result": "PASS"},
                                   "labels": [{"globalId": BUTCHER, "onetCode": "51-3021.00", "canonicalLedger": cl}]}})
        r.manifest_append(f"ledgers/{name}")
        r.py("tools/atlas_state.py")
        st = r.state()
        self.assertEqual(st["checks"]["errors"], [])
        self.assertIn(BUTCHER, st["globalAliasCoveredIds"])
        self.assertEqual(st["v1_globalAliasCovered"]["covered"], self.base_state["v1_globalAliasCovered"]["covered"] + 1)
        r.push(C, f"{PAIR}-INGEST-RECORD: {name}", full=True)
        r.lease(f"release {PAIR}-INGEST-RECORD --worker {C} --token {tok} --done --note {name}", C)
        q = r.queue()
        self.assertFalse([u for u in q if u.startswith(f"{PAIR}-INGEST")], [u for u in q if u.startswith(PAIR)])
        gi = r.state()["v1_globalIngest"]
        self.assertEqual((gi["classified"], gi["reviewed"], gi["aliasRecorded"]), (gi["queueLabels"], self.base_state["v1_globalIngest"]["reviewed"] + 2,
                                                                                  self.base_state["v1_globalIngest"]["aliasRecorded"] + 1))
        b0 = self.base_state["v1_globalIngest"]["reviewedByMethod"]
        self.assertEqual(gi["reviewedByMethod"], {"ALIAS": b0["ALIAS"] + 1, "NEEDS_DOSSIER": b0["NEEDS_DOSSIER"] + 1, "NEEDS_REVIEW": b0["NEEDS_REVIEW"]})

    def ingest_rereview_gauss(self, r):
        """LC-D74 r2: the re-check the owner asked for, as ingest-review.txt says: an independent worker on Gauss's own
        model (claude-opus-5-6) re-reviews a revision-1 and a revision-2 (author-repaired) Gauss pair, then a FULL
        prepush + push - the step that broke tests/test_lc_d74.py in review r1 (and overwrote Gauss's review file)."""
        q = r.queue()
        for b, rev in (("IG001", 1), ("IG045", 2)):
            rec_rel = f"scope/ingest/{b}.json"
            rec = rj(r.p(rec_rel))
            self.assertEqual((rec["authorWorker"], rec["revision"]), ("Claude-Gauss", rev))
            uid = next(u for u in q if q[u]["batch"] == b and q[u]["role"] == "REVIEW")
            self.assertIsNone(q[uid]["eligibility"].get("requiredSession"))        # a void r1 review fixes nobody
            self.assertIn("ROLE_CONFLICT", r.py(f"tools/work_queue.py eligible {uid} --worker Claude-Gauss --session "
                                                "session_017o9EBfcDqyJSyU383iT3Ka/any-new-label", check=False).stdout)
            void = {f: sha(Repo.rb(r.p("reviews", "INGEST", f))) for f in os.listdir(r.p("reviews", "INGEST")) if f.startswith(f"REVIEW-{b}-")}
            self.assertTrue(void)
            tok = r.claim(uid, D, session(D, f"review-{b}"))
            name = r.py(f"tools/review_history.py name INGEST {b} - {rev} {MODEL[D]} {D}").stdout.strip()
            self.assertEqual(name, f"REVIEW-{b}-r{rev}-claude-opus-5-6-{D}.json")
            self.assertNotIn(name, void)
            r.write(f"reviews/INGEST/{name}", {
                "schema": "peopleworks.atlas.ingest-review.v1", "unit": uid, "ingestBatch": b,
                "record": {"file": rec_rel, "sha256": sha(Repo.rb(r.p(rec_rel))), "revision": rev},
                "reviewerWorker": D, "reviewerSession": session(D, f"review-{b}"), "reviewerModel": MODEL[D], "result": "PASS",
                "labels": [{"id": x["id"], "method": x["proposedMethod"], "agree": True, "note": "E2E FIXTURE"} for x in rec["labels"]],
                "findings": [], "timestampUtc": r.now()})
            self.assertIn("INGEST_OK", r.py("tools/ingest.py --check").stdout)
            self.assertIn("REVIEW_HISTORY_OK", r.py("tools/review_history.py --check").stdout)
            for f, h in void.items():                                               # Gauss's void reviews stay, unchanged
                self.assertEqual(sha(Repo.rb(r.p("reviews", "INGEST", f))), h, f)
            self.rr_tokens = getattr(self, "rr_tokens", []) + [(uid, tok)]
        r.push(D, "IG001/IG045 independent re-review (LC-D74)", full=True)
        for uid, tok in self.rr_tokens:
            r.lease(f"release {uid} --worker {D} --token {tok} --done", D)
        st = r.py(["-c", "import sys,json;sys.path.insert(0,'tools');import ingest as I;v=I.view();"
                         "print(json.dumps({b:[v[b]['state'],len(v[b]['voidReviews'])] for b in ('IG001','IG045')}))"]).stdout
        got = json.loads(st)
        self.assertEqual(got["IG001"][0], "REVIEWED")
        self.assertEqual(got["IG045"][0], "REVIEWED")
        self.assertTrue(got["IG001"][1] and got["IG045"][1])
        audit = rj(r.p("state", "D74-INDEPENDENCE-AUDIT.json"))
        listed = {x["batch"]: x for x in audit["ingest"]}
        self.assertEqual(listed["IG001"]["stateNow"], "REVIEWED")                  # still listed, with its void reviews
        q = r.queue()
        self.assertFalse([u for u in q if u.startswith(("IG001-INGEST-REVIEW", "IG045-INGEST-REVIEW"))])
        self.assertTrue([u for u in q if u.startswith("IL001-LEAN-AUTHOR")])       # IG001's NEEDS_DOSSIER labels go on

    # ------------------------------------------------------------------------------------------- sweep

    def sweep_lean(self, r):
        """lean-author.txt / lean-review.txt / lean-record.txt outputs for IL003 (the reviewed NEEDS_DOSSIER label)."""
        b, wip = "IL003", "wip/IL003/r1"
        tok = r.claim(f"{b}-LEAN-AUTHOR", A, session(A, "lean-author"))
        step0 = r.py(["-c", "import sys;sys.path.insert(0,'tools');import atlas_state as a;"
                            f"print([(lambda q:q and (q['title'],q['method'],q['anchorOnetCodes']))(a.global_label(i)) for i in ['{AIT}']])"]).stdout
        self.assertIn("NEEDS_DOSSIER", step0)
        pl = {"schema": "peopleworks.atlas.lean-dossier.v1", "occupationId": AIT, "title": "Artificial insemination technician",
              "note": "E2E DRY-RUN FIXTURE (tests/test_lc_d72_e2e.py): not a dossier, never recorded on the branch",
              "globalLabel": {"id": AIT, "title": "Artificial insemination technician", "source": f"scope/ingest/{PAIR}.json"},
              "anchorOnetCodes": ["45-2021.00"], "relevance": {"tier": "C", "score": 10, "source": "fixture"},
              "coreDuties": [{"id": "1", "anchor": "45-2021.00", "duty": "fixture duty one", "rows": ["x"]},
                             {"id": "2", "anchor": "45-2021.00", "duty": "fixture duty two", "rows": ["x"]},
                             {"id": "G1", "labelSpecific": True, "source": "fixture", "duty": "fixture label duty", "rows": ["x"]}],
              "tools": [{"category": "c", "example": "e", "row": "r"}],
              "records": [{"name": "a", "fields": ["f"], "basis": "b"}, {"name": "b", "fields": ["f"], "basis": "b"}],
              "journey": [{"step": 1, "duty": "1"}, {"step": 2, "duty": "2", "decision": {"question": "q", "branches": ["a", "b"]}},
                          {"step": 3, "duty": "G1"}, {"step": 4, "duty": "1"}],
              "ttNote": {"status": "UNVERIFIED", "text": "fixture"},
              "productGaps": [{"duty": i, "product": "-", "status": "missing", "followUp": "fixture"} for i in ("1", "2", "G1")],
              "roleAccess": [{"role": "r", "module": "m", "access": "read"}], "approvals": [], "approvalsNote": "none",
              "ownedEvents": [], "ownedEventsNote": "none", "licensing": {"required": "unknown", "body": None, "status": "UNVERIFIED"}}
        pfile = f"{wip}/LEAN-{AIT}-{b}r1.json"
        psha = r.write(pfile, pl)
        self.assertIn("LEAN_OK", r.py(f"tools/lean_check.py {pfile}").stdout)
        lane = r.py(f"tools/lane_check.py {pfile}", check=False)
        self.assertEqual(lane.returncode, 0, lane.stdout)        # the ingest label is a queue label for lane_check
        r.write(f"{wip}/HANDOFF.json", {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": f"{b}-LEAN-AUTHOR", "batch": b, "revision": 1,
                                        "role": "AUTHOR", "worker": A, "session": session(A, "lean-author"), "model": MODEL[A], "status": "READY",
                                        "payloads": [{"id": AIT, "file": os.path.basename(pfile), "sha256": psha, "branchPath": pfile}],
                                        "note": "E2E dry run"})
        r.lease(f"handoff {b}-LEAN-AUTHOR --worker {A} --token {tok} --path {wip} --note e2e", A)
        r.lease(f"release {b}-LEAN-AUTHOR --worker {A} --token {tok} --done --note {pfile}", A)
        self.assertIn(f"{b}-LEAN-REVIEW-R1", r.queue())
        # review
        self.assertIn("ROLE_CONFLICT", r.refused(f"{b}-LEAN-REVIEW-R1", A, session(A, "lean-author")))
        tok = r.claim(f"{b}-LEAN-REVIEW-R1", B, session(B, "lean-review"))
        rv1 = f"reviews/LEAN/REVIEW-{AIT}-{b}-r1-{MODEL[B]}-{B}.json"      # lean-review.txt: per worker and round (LC-D74 r2)
        r.write(rv1, {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": session(B, "lean-review"), "reviewerModel": MODEL[B],
                      "payload": {"file": os.path.basename(pfile), "sha256": psha}, "result": "HOLD",
                      "findings": [{"severity": "MAJOR", "text": "E2E FIXTURE finding", "fix": "E2E FIXTURE fix"}], "timestampUtc": r.now()})
        r.push(B, f"{b}-LEAN-REVIEW-R1 HOLD", full=False)
        r.lease(f"release {b}-LEAN-REVIEW-R1 --worker {B} --token {tok} --done", B)
        # repair (lean-author.txt, revision 2) by the author; the same reviewer re-checks
        q = r.queue()
        self.assertIn(f"{b}-LEAN-REPAIR-R2", q)
        self.assertIn("ROLE_CONFLICT", r.refused(f"{b}-LEAN-REPAIR-R2", B, session(B, "lean-repair")))   # the reviewer never repairs
        tok = r.claim(f"{b}-LEAN-REPAIR-R2", A, session(A, "lean-repair"))
        wip2 = "wip/IL003/r2"
        pl["note"] += " (revision 2: E2E FIXTURE repair)"
        pfile = f"{wip2}/LEAN-{AIT}-{b}r2.json"
        psha = r.write(pfile, pl)
        self.assertIn("LEAN_OK", r.py(f"tools/lean_check.py {pfile}").stdout)
        r.write(f"{wip2}/HANDOFF.json", {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": f"{b}-LEAN-REPAIR-R2", "batch": b, "revision": 2,
                                         "role": "REPAIR", "worker": A, "session": session(A, "lean-repair"), "model": MODEL[A], "status": "READY",
                                         "payloads": [{"id": AIT, "file": os.path.basename(pfile), "sha256": psha, "branchPath": pfile}],
                                         "note": "E2E dry run repair"})
        r.lease(f"handoff {b}-LEAN-REPAIR-R2 --worker {A} --token {tok} --path {wip2} --note e2e", A)
        r.lease(f"release {b}-LEAN-REPAIR-R2 --worker {A} --token {tok} --done --note {pfile}", A)
        q = r.queue()
        self.assertEqual(q[f"{b}-LEAN-REVIEW-R2"]["eligibility"].get("requiredSession"), session(B, "lean-review"))
        tok = r.claim(f"{b}-LEAN-REVIEW-R2", B, session(B, "lean-review"))
        rv = f"reviews/LEAN/REVIEW-{AIT}-{b}-r2-{MODEL[B]}-{B}.json"
        rvsha = r.write(rv, {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": session(B, "lean-review"), "reviewerModel": MODEL[B],
                             "payload": {"file": os.path.basename(pfile), "sha256": psha}, "result": "PASS", "findings": [], "timestampUtc": r.now()})
        self.assertTrue(os.path.exists(r.p(rv1)))                               # the round-1 review stays
        self.assertIn("REVIEW_HISTORY_OK", r.py("tools/review_history.py --check").stdout)
        r.push(B, f"{b}-LEAN-REVIEW-R2 PASS", full=False)
        r.lease(f"release {b}-LEAN-REVIEW-R2 --worker {B} --token {tok} --done", B)
        self.assertIn(f"{b}-LEAN-RECORD", r.queue())
        # record
        self.assertIn("ROLE_CONFLICT", r.refused(f"{b}-LEAN-RECORD", B, session(B, "lean-review")))
        self.assertIn("ROLE_CONFLICT", r.refused(f"{b}-LEAN-RECORD", A, session(A, "lean-record")))   # the author/repairer neither
        tok = r.claim(f"{b}-LEAN-RECORD", C, session(C, "lean-record"))
        n = r.py(f"tools/ledger_seq.py reserve CL --worker {C} --session {session(C, 'lean-record')} --model {MODEL[C]}", C).stdout.split()[2]
        r.git(r.w, "pull", "-q", "--ff-only", "origin", "atlas-coordination")
        ts = r.now()
        name = f"CL-LEAN-{ts[:10].replace('-', '')}-{n}-r1.json"
        before = r.state()["v1_leanCertified"]["covered"]
        r.write(f"ledgers/{name}", {
            "schema": "peopleworks.atlas.lean-certification-ledger.v1", "admissionId": name[:-5], "ledgerSequence": n, "program": "LC-D52a",
            "workerName": "Claude", "recorderSession": session(C, "lean-record"), "timestampUtc": ts, "authority": "LC-D52a; LC-D69a; LC-D72; LC-D72j",
            "batch": b, "exactIdList": [AIT],
            "leanCertified": [{"id": AIT, "title": "Artificial insemination technician", "program": "LC-D52a", "authorSession": session(A, "lean-author"),
                               "authorBatch": b, "payload": {"file": os.path.basename(pfile), "sha256": psha, "driveFileId": "E2E", "receiptSha256": "0" * 64},
                               "leanCheck": "LEAN_OK", "review": {"session": session(B, "lean-review"), "model": MODEL[B], "result": "PASS",
                                                                 "file": os.path.basename(rv), "sha256": rvsha, "branchPath": rv}}],
            "counts": {"leanCertified": 1}, "baseline": {"before": before, "after": before + 1, "denominator": 2211},
            "truthBoundaries": {"note": "E2E DRY-RUN FIXTURE"}})
        r.manifest_append(f"ledgers/{name}")
        r.py("tools/atlas_state.py")
        st = r.state()
        self.assertEqual(st["checks"]["errors"], [])
        self.assertIn(AIT, st["leanCertifiedIds"])
        r.push(C, f"{b}-LEAN-RECORD {name}", full=False)
        r.lease(f"release {b}-LEAN-RECORD --worker {C} --token {tok} --done --note {name}", C)
        self.assertFalse([u for u in r.queue() if u.startswith(b)])
        self.assertEqual(r.state()["v1_globalIngest"]["leanCertified"], self.base_state["v1_globalIngest"]["leanCertified"] + 1)

    def sweep_depth(self, r):
        """depth-author/attack/repair/review-key/delta outputs (files as the templates name them) pass every gate and
        drive the depth state machine; depth-record: the template's model ledger, re-recorded after LC-D72 by a registered
        recorder, is accepted by tools/atlas_state.py in a rewound sandbox (no depth scope is open on the branch)."""
        b = "D990"
        files = {}
        files[f"wip/{b}/r1/CL-ONET-20261228-{b}-r1.json"] = {"note": "E2E DRY-RUN FIXTURE payload"}
        psha1 = r.write(f"wip/{b}/r1/CL-ONET-20261228-{b}-r1.json", files[f"wip/{b}/r1/CL-ONET-20261228-{b}-r1.json"])
        r.write(f"wip/{b}/r1/HANDOFF.json", {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": f"{b}-DEPTH-AUTHOR", "batch": b, "revision": 1,
                                             "role": "AUTHOR", "worker": A, "session": session(A, "depth-author"), "model": MODEL[A], "status": "READY",
                                             "payloads": [{"id": "payload", "file": f"CL-ONET-20261228-{b}-r1.json", "sha256": psha1,
                                                           "branchPath": f"wip/{b}/r1/CL-ONET-20261228-{b}-r1.json"}], "note": "E2E dry run"})
        r.write(f"reviews/attacks/AUDIT-A1-{b}-r1.json", {"auditorSession": session(B, "attack"), "auditorModel": MODEL[B],
                                                          "summary": {"verdict": "NOT_FIT"}, "critical": False, "note": "E2E DRY-RUN FIXTURE"})
        psha2 = r.write(f"wip/{b}/r2/CL-ONET-20261228-{b}-r2.json", {"note": "E2E DRY-RUN FIXTURE payload r2"})
        r.write(f"wip/{b}/r2/HANDOFF.json", {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": f"{b}-DEPTH-REPAIR-R2", "batch": b, "revision": 2,
                                             "role": "REPAIR", "worker": A, "session": session(A, "depth-author"), "model": MODEL[A], "status": "READY",
                                             "payloads": [{"id": "payload", "file": f"CL-ONET-20261228-{b}-r2.json", "sha256": psha2,
                                                           "branchPath": f"wip/{b}/r2/CL-ONET-20261228-{b}-r2.json"}], "note": "E2E dry run"})
        r.write(f"reviews/attacks/AUDIT-A2-{b}-r2.json", {"auditorSession": session(C, "attack"), "auditorModel": MODEL[C],
                                                          "summary": {"verdict": "FIT"}, "critical": False, "note": "E2E DRY-RUN FIXTURE"})
        stages = [self.depth_units(r, b)]
        for key, (w, model) in enumerate([("e2e-x", "claude-opus-5-6"), ("e2e-y", "claude-sonnet-5-6")], 1):
            r.write(f"reviews/LC-D36/REVIEW-{b}-r2-reviewer-{model}.json", {
                "schema": "peopleworks.atlas.lc-d36-review.v1", "batch": f"CL-ONET-20261228-{b}-r2", "reviewRound": 1,
                "reviewerSession": session(D if key == 1 else E, f"review-{b}"), "reviewerModel": model, "result": "HOLD" if key == 1 else "PASS",
                "holdReasons": ["fixture hold"] if key == 1 else [], "payload": {"sha256": psha2}, "timestampUtc": r.now(), "note": "E2E DRY-RUN FIXTURE"})
        stages.append(self.depth_units(r, b))
        psha3 = r.write(f"wip/{b}/r3/CL-ONET-20261228-{b}-r3.json", {"note": "E2E DRY-RUN FIXTURE payload r3"})
        r.write(f"wip/{b}/r3/HANDOFF.json", {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": f"{b}-DEPTH-REPAIR-R3", "batch": b, "revision": 3,
                                             "role": "REPAIR", "worker": A, "session": session(A, "depth-author"), "model": MODEL[A], "status": "READY",
                                             "payloads": [{"id": "payload", "file": f"CL-ONET-20261228-{b}-r3.json", "sha256": psha3,
                                                           "branchPath": f"wip/{b}/r3/CL-ONET-20261228-{b}-r3.json"}], "note": "E2E dry run"})
        stages.append(self.depth_units(r, b))
        for key, model in ((1, "claude-opus-5-6"), (2, "claude-sonnet-5-6")):
            r.write(f"reviews/LC-D36/REVIEW-{b}-r3-reviewer-{model}-delta.json", {
                "schema": "peopleworks.atlas.lc-d36-review.v1", "batch": f"CL-ONET-20261228-{b}-r3", "reviewRound": 2,
                "reviewerSession": session(D if key == 1 else E, f"review-{b}"), "reviewerModel": model, "result": "PASS", "holdReasons": [],
                "delta": {"priorReview": f"REVIEW-{b}-r2-reviewer-{model}.json", "sha256": "0" * 64}, "payload": {"sha256": psha3},
                "timestampUtc": r.now(), "note": "E2E DRY-RUN FIXTURE"})
        stages.append(self.depth_units(r, b))
        self.assertEqual(stages[0], [f"{b}-DEPTH-REVIEW-KEY1", f"{b}-DEPTH-REVIEW-KEY2"], stages)
        self.assertEqual(stages[1], [f"{b}-DEPTH-REPAIR-R3"], stages)
        self.assertEqual(sorted(stages[2]), [f"{b}-DEPTH-DELTA-KEY1-R3", f"{b}-DEPTH-DELTA-KEY2-R3"], stages)
        self.assertEqual(stages[3], [f"{b}-DEPTH-RECORD"], stages)
        self.assertIn("REVIEW_CHECK_OK", r.py("tools/check_review.py").stdout)
        r.push(A, f"{b}: depth dry-run outputs (author, attack, repair, review keys, delta)", full=False)
        self.depth_record_sandbox(r)

    def depth_units(self, r, b):
        code = ("import sys,json;sys.path.insert(0,'tools');import work_queue as Q;d=Q.collect();"
                f"d['scopes']=[{{'tag':'E2E','decision':'x','batches':[{{'batch':'{b}','codes':['99-9990.00','99-9991.00'],'titles':['A','B'],'order':1}}]}}];"
                f"print(json.dumps(sorted(u['id'] for u in Q.derive(d)[0] if u['batch']=='{b}')))")
        return json.loads(r.py(["-c", code]).stdout)

    def depth_record_sandbox(self, r):
        sb = tempfile.mkdtemp(prefix="lcd72e2e-depth-")
        try:
            for sub in ("tools", "ledgers", "state", "scope", "reviews", "decisions", "research", "config"):
                shutil.copytree(r.p(sub), os.path.join(sb, sub), symlinks=True)
            model = "CL-ADMIT-20261225-A643-r1.json"   # depth-record.txt names it as the model ledger
            man = rj(os.path.join(sb, "ledgers", "MANIFEST.json"))
            man["order"] = [e for e in man["order"] if e["file"] != model]
            with open(os.path.join(sb, "ledgers", "MANIFEST.json"), "w") as f:
                json.dump(man, f, indent=1)
            pre = [e for e in man["order"]]
            d69_prefix.repin_d72(sb, count=len([e for e in pre if e["file"] in {x[0] for x in rj(r.p("scope", "LC-D72-MANIFEST-PREFIX.json"))["entries"]}]))
            led = rj(os.path.join(sb, "ledgers", model))
            ts = r.now()
            n = r.py(["-c", "import sys;sys.path.insert(0,'tools');import ledger_seq as S;print(S.next_free(prefix='CL'))"]).stdout.strip()
            name = f"CL-ADMIT-{ts[:10].replace('-', '')}-A{int(n):03d}-r1.json"
            led.update({"admissionId": name[:-5], "ledgerSequence": f"A{int(n):03d}", "timestampUtc": ts, "recorderSession": session(C, "depth-record")})
            body = (json.dumps(led, indent=1) + "\n").encode()
            with open(os.path.join(sb, "ledgers", name), "wb") as f:
                f.write(body)
            man["order"].append({"file": name, "sha256": sha(body), "driveId": "E2E"})
            with open(os.path.join(sb, "ledgers", "MANIFEST.json"), "w") as f:
                json.dump(man, f, indent=1)
            out = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=sb, capture_output=True, text=True)
            # LC-D74: the model ledger's author, attackers and reviewers are all the coordinator account's sessions (one
            # worker), so re-recorded after the pinned pre-D74 prefix it is refused; as pre-D74 history it stays valid
            self.assertIn("LC_D74_SAME_WORKER", out.stdout + out.stderr)
            d69_prefix.repin_d74(sb)
            out = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=sb, capture_output=True, text=True)
            st = rj(os.path.join(sb, "state", "ATLAS-STATE.json"))
            self.assertEqual((out.returncode, st["checks"]["errors"]), (0, []), out.stdout[-2000:])
            for x in led["depthCertified"]:
                self.assertIn(x["id"], st["depthCertifiedIds"])
            led["recorderSession"] = "Claude-unregistered/recorder"     # and the LC-D72 gate still bites
            body = (json.dumps(led, indent=1) + "\n").encode()
            with open(os.path.join(sb, "ledgers", name), "wb") as f:
                f.write(body)
            man["order"][-1]["sha256"] = sha(body)
            with open(os.path.join(sb, "ledgers", "MANIFEST.json"), "w") as f:
                json.dump(man, f, indent=1)
            out = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=sb, capture_output=True, text=True)
            self.assertIn("LC_D72_UNREGISTERED_SESSION", out.stdout + out.stderr)
        finally:
            shutil.rmtree(sb, ignore_errors=True)

    def sweep_alias(self, r):
        q = r.queue()
        ga = [u for u in q.values() if u["kind"] == "alias"]
        self.assertTrue(all(u["status"] == "OWNER_BLOCKED" for u in ga))
        if not ga:   # LC-D76: the branch may have no owner question left (LC-D75a unblocked the last one): make one
            out = r.py(["-c", "import sys,json;sys.path.insert(0,'tools');import work_queue as Q;d=Q.collect();"
                              "b=next(k for k,v in sorted(d['ingest'].items()) if v['state']=='REVIEWED');"
                              "d['ingest'][b]['labels'][0]['method']='NEEDS_REVIEW';"
                              "u=[x for x in Q.derive(d)[0] if x['kind']=='alias'];"
                              f"print(json.dumps([(x['id'],x['status'],Q.check_eligible(x,'{A}','{session(A, 'x')}','{MODEL[A]}',d)) for x in u]))"]).stdout
            got = json.loads(out)
            self.assertTrue(got and all(st == "OWNER_BLOCKED" and not el[0] and "OWNER_BLOCKED" in el[1] for _i, st, el in got), got)
        for u in ga:
            out = r.py(f"tools/work_queue.py eligible {u['id']} --worker {A} --session {session(A, 'x')}", check=False)
            self.assertNotEqual(out.returncode, 0)
            self.assertIn("OWNER_BLOCKED", out.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
