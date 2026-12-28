"""LC-D75a (owner, live 2026-12-28 14:27 America/Port_of_Spain): Plastic surgeon (PW-DISC-9d2884d68a5db49c, a
NEEDS_REVIEW label of the pinned LC-D69 queue) gets its own lean dossier, like the 11 LC-D73a titles, and is never an
alias. The queue file stays pinned; tools/atlas_state.py reads the label as NEEDS_DOSSIER, tools/work_queue.py offers it
as the lean batch G107 instead of the OWNER_BLOCKED GALIAS-9D2884D68A5DB49C unit, tools/lane_check.py and
tools/atlas_state.py accept its lean dossier and refuse it as an alias. LC-D73a and LC-D74 independence hold.

Stateless (review r1 F1, review r2 F1): no test depends on how far G107 has got on the branch. The offer tests start from
a copy of the branch data with G107 not started (uncertified()/unstarted()), the certified case from the same copy with
the label certified (certified()). LifecycleStates builds, from whatever live state G107 is in, four fresh temp copies of
the branch, each first reset to G107 not authored (reset_g107: real G107 ledgers, wip, reviews and leases dropped in the
copy only) and then taken to (a) not authored, (b) authored with a READY wip hand-off, (c) independently reviewed PASS,
(d) recorded in a real lean ledger and certified; in each it rebuilds the derived files, checks the replay and runs this
file, tests/test_lc_d69.py and tests/test_lc_d72.py there (all must pass)."""
import contextlib, copy, glob, hashlib, json, os, re, shutil, subprocess, sys, tempfile, unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
sys.path.insert(0, os.path.join(ROOT, "tests"))
import atlas_state, ingest as I, lane_check, lease as L, worker as W, work_queue as Q  # noqa: E402
import test_lc_d69 as D69  # noqa: E402  (GBox replay sandbox, lean payload helper)

PS = "PW-DISC-9d2884d68a5db49c"
GALIAS_UNIT = "GALIAS-9D2884D68A5DB49C"
D75 = os.path.join(ROOT, *atlas_state.D75_FILE)
T0 = "2026-12-28T19:00:00Z"
VERBATIM = ("Owner ruling, 2026-12-28, given live to Claude-Gauss: Plastic surgeon (PW-DISC-9d2884d68a5db49c) gets its own "
            "dossier, like the 11 titles in LC-D73. Please record it under the next free LC-D number and unblock it in the "
            "queue (GALIAS-9D2884D68A5DB49C).")


def rj(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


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


def registry():
    """The branch registry plus two fresh test workers, Claude-alice (sess-alice) and Claude-bob (sess-bob)."""
    d = tempfile.mkdtemp(prefix="lcd75-reg-")
    shutil.copytree(os.path.join(ROOT, "config", "workers"), os.path.join(d, "config", "workers"))
    with env(KF_NOW=T0, KF_WORKER=""):
        for name, sess, model in (("Claude-alice", "sess-alice", "claude-opus-5-6"), ("Claude-bob", "sess-bob", "claude-sonnet-5-6")):
            ok, msg = W.register(name, sess, [model], root=d, caller=name)
            assert ok, msg
    return d, W.load_all(d)


def batch_ids(batch, queue=None):
    """The label ids of a global batch (tools/work_queue.py global_batches over the pinned queue)."""
    return [x["id"] for b, labs in Q.global_batches(Q.collect()["queue"] if queue is None else queue) if b == batch for x in labs]


def unstarted(data=None, batches=("G107",)):
    """A copy of the branch work-queue data in which every batch in `batches` is not started: none of its labels
    certified, and no hand-off, review of one of its payloads or lease of its units, whatever the branch has done since."""
    d = copy.deepcopy(Q.collect() if data is None else data)
    ev, bs = d["evidence"], set(batches)
    ids = {i for b in bs for i in batch_ids(b, d["queue"])} | ({PS} if "G107" in bs else set())
    shas = {x.get("sha256") for h in ev["handoffs"] if h["batch"] in bs for x in h["payloads"]}
    ev["handoffs"] = [h for h in ev["handoffs"] if h["batch"] not in bs]
    ev["leanReviews"] = [r for r in ev["leanReviews"] if r["sha256"] not in shas]
    d["lean"] = [i for i in d["lean"] if i not in ids]
    d["leases"] = {k: v for k, v in d["leases"].items() if str(k).split("-")[0] not in bs}
    return d


def uncertified(data=None):
    """unstarted() for G107: Plastic surgeon not lean-certified and no G107 work. Every offer test starts here."""
    return unstarted(data)


def certified(data=None):
    """uncertified() with Plastic surgeon lean-certified (G107 authored, reviewed, recorded and certified)."""
    d = uncertified(data)
    d["lean"] = sorted(set(d["lean"]) | {PS})
    return d


class Decision(unittest.TestCase):
    def test_decision_file(self):
        d = rj(D75)
        self.assertEqual((d["alias"], d["decisionId"], d["timestampUtc"]), ("LC-D75", "CL-OWNER-DECISION-20261228-D75-r1", atlas_state.LC_D75_FROM))
        self.assertIn("live session", d["recordedBy"])
        self.assertEqual(d["ownerAnswers"][0]["verbatim"], VERBATIM)
        self.assertIn("LC-D75a", d["decisions"])
        self.assertNotIn("principleOnly", json.dumps(d))
        self.assertEqual({x["id"] for x in d["ownerDossierLabels"]}, set(atlas_state.D75_OWNER_DOSSIER))
        self.assertEqual(atlas_state.D75_OWNER_DOSSIER, frozenset({PS}))
        self.assertEqual(atlas_state.d75_errors(), [])

    def test_decision_file_must_match(self):
        t = tempfile.mkdtemp()
        try:
            self.assertTrue(atlas_state.d75_errors(t)[0].startswith("LC_D75_OWNER_DOSSIER"))   # missing
            d = rj(D75)
            d["ownerDossierLabels"].append({"id": "PW-DISC-ffffffffffffffff"})
            p = os.path.join(t, *atlas_state.D75_FILE)
            os.makedirs(os.path.dirname(p))
            with open(p, "w") as f:
                json.dump(d, f)
            self.assertTrue(atlas_state.d75_errors(t)[0].startswith("LC_D75_OWNER_DOSSIER"))   # another label
        finally:
            shutil.rmtree(t)

    def test_enforcement_entry_names_the_code(self):
        e = rj(os.path.join(ROOT, "decisions", "ENFORCEMENT.json"))["entries"]["CL-OWNER-DECISION-20261228-D75-r1"]
        self.assertNotIn("principleOnly", e)
        for f in ("tools/atlas_state.py", "tools/work_queue.py", "tools/lane_check.py", "tests/test_lc_d75.py"):
            self.assertIn(f, e["enforcedBy"])
            self.assertTrue(os.path.exists(os.path.join(ROOT, f)), f)

    def test_d73_and_d74_unchanged(self):
        self.assertEqual(len(I.OWNER_DOSSIER), 11)
        self.assertNotIn(PS, I.OWNER_DOSSIER)
        self.assertEqual(I.LC_D74_FROM, "2026-12-28T05:50:00Z")
        self.assertTrue(os.path.exists(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261228-D73-r1.json")))
        self.assertTrue(os.path.exists(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261228-D74-r1.json")))


class Queue(unittest.TestCase):
    def test_pinned_file_untouched_label_reads_needs_dossier(self):
        raw = open(os.path.join(ROOT, *atlas_state.LC_D69G_QUEUE), "rb").read()
        self.assertEqual(hashlib.sha256(raw).hexdigest(), atlas_state.LC_D69G_QUEUE_SHA256)
        pinned, eff = atlas_state.global_queue(raw=True), atlas_state.global_queue()
        self.assertEqual((pinned[PS]["method"], pinned[PS]["needsDossier"], pinned[PS]["recordable"]), ("NEEDS_REVIEW", False, False))
        x = eff[PS]
        self.assertEqual((x["method"], x["needsDossier"], x["recordable"], x["ownerDecision"], x["queueMethod"]),
                         ("NEEDS_DOSSIER", True, False, "LC-D75a", "NEEDS_REVIEW"))
        self.assertEqual({k: v for k, v in eff.items() if k != PS}, {k: v for k, v in pinned.items() if k != PS})
        self.assertEqual(json.loads(raw)["labels"][[y["id"] for y in json.loads(raw)["labels"]].index(PS)]["method"], "NEEDS_REVIEW")
        # an owner ruling never moves a label that is not NEEDS_REVIEW
        self.assertEqual(atlas_state.owner_dossier_entry(dict(pinned[PS], method="ALIAS"))["method"], "ALIAS")

    def test_state_counts_the_pinned_queue(self):
        s = rj(os.path.join(ROOT, "state", "ATLAS-STATE.json"))["v1_globalAliasCovered"]
        self.assertEqual((s["queueAliasLabels"], s["queueNeedsDossierLabels"], s["queueNeedsReviewLabels"]), (261, 211, 1))
        self.assertEqual(s["ownerDossierLabels"]["ids"], [PS])

    def test_offered_as_lean_not_owner_blocked(self):
        units, _d, _p = Q.derive(uncertified())
        self.assertFalse([u for u in units if u["id"] == GALIAS_UNIT])
        mine = [u for u in units if PS in u["ids"]]
        self.assertEqual([(u["id"], u["status"]) for u in mine], [("G107-LEAN-AUTHOR", "READY")])
        u = mine[0]
        self.assertEqual((u["kind"], u["class"], u["batch"], u["ids"]), ("lean", "lean-global", "G107", [PS]))
        self.assertEqual(u["eligibility"]["ownerDecision"], "LC-D75a")

    def test_every_g107_unit_is_lean_never_owner_blocked_as_alias(self):
        """Whatever stage G107 is at on the branch, the label is never the GALIAS unit and only ever the lean batch G107
        (a G107-LEAN-OWNER after a held repair is the ordinary lean ladder, not the alias block)."""
        for units in (Q.derive(Q.collect())[0], rj(os.path.join(ROOT, *Q.OUT))["units"]):
            self.assertFalse([u for u in units if u["id"] == GALIAS_UNIT])
            for u in [u for u in units if PS in u["ids"]]:
                self.assertEqual((u["kind"], u["batch"], u["ids"]), ("lean", "G107", [PS]))
                self.assertTrue(u["id"].startswith("G107-LEAN-"), u["id"])

    def test_certified_label_is_offered_nothing(self):
        data = certified()
        units, _d, _p = Q.derive(data)
        self.assertFalse([u for u in units if PS in u["ids"] or u["batch"] == "G107" or u["id"] == GALIAS_UNIT])
        d, ws = registry()
        try:
            data["workers"] = ws
            got, _s = Q.pick("Claude-alice", "sess-alice", "claude-opus-5-6", data, n=10 ** 4, at=T0)
            self.assertFalse([u for u in got if PS in u["ids"]])
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_existing_batches_keep_numbers_and_labels(self):
        q = Q.collect()["queue"]
        old = [dict(x, needsDossier=False, method="NEEDS_REVIEW", ownerDecision=None) if x["id"] == PS else x for x in q]
        before = {b: [x["id"] for x in labs] for b, labs in Q.global_batches(old)}
        after = {b: [x["id"] for x in labs] for b, labs in Q.global_batches(q)}
        self.assertEqual(after.pop("G107"), [PS])
        self.assertEqual(after, before)
        self.assertTrue(all(len(v) <= 2 for v in after.values()))


class Offer(unittest.TestCase):
    """`next` for a fresh test worker offers G107-LEAN-AUTHOR (the WIP cap does not hold the owner-ruled unit back);
    every other AUTHOR unit still waits for the cap, and LC-D74 independence holds once G107 is authored."""

    @classmethod
    def setUpClass(cls):
        cls.d, ws = registry()
        cls.data = uncertified()
        cls.data["workers"] = ws

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def test_fresh_worker_is_offered_the_author_unit(self):
        units, _d, _p = Q.derive(self.data)
        got, skipped = Q.pick("Claude-alice", "sess-alice", "claude-opus-5-6", self.data, n=10 ** 4, at=T0)
        ids = [u["id"] for u in got]
        self.assertIn("G107-LEAN-AUTHOR", ids)
        self.assertEqual(Q.check_eligible(next(u for u in units if u["id"] == "G107-LEAN-AUTHOR"), "Claude-alice", "sess-alice",
                                          "claude-opus-5-6", self.data), (True, "ELIGIBLE"))

    def test_wip_cap_holds_back_every_other_author_unit(self):
        """Pinned by decision logic, not by how many batches the branch has open or still unauthored: with the cap reached
        (patched to 0) and another global batch made unstarted in the copy, G107-LEAN-AUTHOR is still offered and every
        other AUTHOR unit (that batch's among them) waits."""
        other = [b for b, _labs in Q.global_batches(self.data["queue"]) if b != "G107"][-1]
        data = unstarted(self.data, batches=("G107", other))
        self.assertIn(f"{other}-LEAN-AUTHOR", [u["id"] for u in Q.derive(data)[0]])
        with mock.patch.object(Q, "wip_cap", return_value=0):
            got, skipped = Q.pick("Claude-alice", "sess-alice", "claude-opus-5-6", data, n=10 ** 4, at=T0)
        ids = [u["id"] for u in got]
        self.assertIn("G107-LEAN-AUTHOR", ids)
        self.assertEqual([u["id"] for u in got if u["role"] == "AUTHOR" and u["id"] != "G107-LEAN-AUTHOR"], [])
        self.assertTrue([s for s in skipped if s.startswith(f"{other}-LEAN-AUTHOR: WIP cap")], skipped[:5])
        self.assertFalse([s for s in skipped if s.startswith("G107-")])

    def handed_off(self, author="sess-alice", reviews=()):
        data = copy.deepcopy(self.data)
        ev = data["evidence"]
        ev["handoffs"] = ev["handoffs"] + [
            {"batch": "G107", "rev": 1, "status": "READY", "worker": W.worker_of(author, data["workers"]), "session": author,
             "model": "claude-opus-5-6", "role": "AUTHOR", "payloads": [{"id": PS, "sha256": "a" * 64}], "path": "wip/G107/r1/HANDOFF.json"}]
        ev["leanReviews"] = list(ev["leanReviews"]) + [{"sha256": "a" * 64, "result": r, "session": s, "model": m, "path": "x"}
                                                       for s, m, r in reviews]
        return data

    def unit(self, data):
        return [u for u in Q.derive(data)[0] if u["batch"] == "G107"]

    def test_lc_d74_independence_after_authoring(self):
        data = self.handed_off()
        [u] = self.unit(data)
        self.assertEqual(u["id"], "G107-LEAN-REVIEW-R1")
        ok, why = Q.check_eligible(u, "Claude-alice", "sess-alice/review", "claude-opus-5-6", data)
        self.assertFalse(ok)
        self.assertTrue(why.startswith("ROLE_CONFLICT"), why)
        self.assertEqual(Q.check_eligible(u, "Claude-bob", "sess-bob", "claude-sonnet-5-6", data), (True, "ELIGIBLE"))
        # the author's own PASS is void (LC-D74): still waiting for an independent review, never RECORD
        [u] = self.unit(self.handed_off(reviews=[("sess-alice/review", "claude-opus-5-6", "PASS")]))
        self.assertEqual(u["id"], "G107-LEAN-REVIEW-R1")
        data = self.handed_off(reviews=[("sess-bob", "claude-sonnet-5-6", "PASS")])
        [u] = self.unit(data)
        self.assertEqual(u["id"], "G107-LEAN-RECORD")
        for w, s in (("Claude-alice", "sess-alice"), ("Claude-bob", "sess-bob")):
            self.assertFalse(Q.check_eligible(u, w, s, "claude-opus-5-6", data)[0], w)


class Recording(unittest.TestCase):
    def test_lean_dossier_accepted_from_lc_d75(self):
        d = {"workerName": "Claude", "timestampUtc": T0}
        self.assertEqual(atlas_state.global_lean_errors("X.json", d, {"id": PS}), [])
        self.assertTrue(atlas_state.global_lean_errors("X.json", dict(d, timestampUtc="2026-12-28T18:00:00Z"), {"id": PS})[0]
                        .startswith("LC_D75_BEFORE_DECISION"))
        self.assertTrue(atlas_state.global_lean_errors("X.json", dict(d, workerName="ChatGPT"), {"id": PS})[0].startswith("LC_D69A_LANE"))

    def test_lane_check_accepts_its_dossier(self):
        t = tempfile.mkdtemp()
        try:
            p = os.path.join(t, "P.json")
            with open(p, "w") as f:
                json.dump(D69.payload(occupationId=PS, title="Plastic surgeon", anchorOnetCodes=["29-1249.00"],
                                      globalLabel={"id": PS, "title": "Plastic surgeon", "source": "scope/CL-GLOBAL-TITLES-D69-r5.json"}), f)
            self.assertEqual(lane_check.check_payload(lane_check.load(), p, certified=set()), [])
            with open(p, "w") as f:
                json.dump(D69.payload(occupationId=PS, anchorOnetCodes=["43-4171.00"]), f)
            self.assertTrue(lane_check.check_payload(lane_check.load(), p, certified=set())[0].startswith("LANE_GLOBAL_ANCHOR"))
        finally:
            shutil.rmtree(t)
        self.assertEqual(lane_check.global_queue_labels()[PS]["needsDossier"], True)

    def test_never_recorded_as_an_alias(self):
        box = D69.GBox()
        try:
            rc, out, s = box.galias([(PS, "29-1249.00", box.ledger_for("29-1249.00") or "NONE.json")])
            self.assertNotEqual(rc, 0, out)
            self.assertTrue(D69.errs(out, "GALIAS_NEEDS_DOSSIER"), out)
            self.assertNotIn(PS, s["globalAliasCoveredIds"])
        finally:
            box.close()


SIM_ENV = "LC_D75_SIMULATED"   # set inside every stage copy, so its own LifecycleStates does not recurse
STAGES = ("unauthored", "authored", "reviewed", "certified")   # (a) (b) (c) (d) of review r2 F1
# Simulated lifecycle times, after LC-D75a (18:27Z): register, author lease, review lease, record lease, ledger.
SIM_REG, SIM_AUTH, SIM_REV, SIM_RECL, SIM_REC = ("2026-12-28T18:40:00Z", "2026-12-28T18:41:00Z", "2026-12-28T18:43:00Z",
                                                "2026-12-28T18:45:00Z", "2026-12-28T18:50:00Z")
SIM_ROLES = (("author", "claude-opus-5-6"), ("review", "claude-sonnet-5-6"), ("record", "claude-opus-5-6"))
SIM_SUITES = ("test_lc_d75.py", "test_lc_d69.py", "test_lc_d72.py")


def regenerate(root):
    """The derived-file rebuild of tools/prepush.sh (its `for pass ...; done` loop), run in root."""
    sh = open(os.path.join(ROOT, "tools", "prepush.sh"), encoding="utf-8").read()
    loop = re.search(r"^for pass .*?^done$", sh, re.S | re.M).group(0)
    r = subprocess.run(["bash", "-c", "set -e\n" + loop], cwd=root, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-2000:] + r.stderr[-2000:]


def wj(p, d):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    raw = (json.dumps(d, indent=1) + "\n").encode()
    with open(p, "wb") as f:   # overwrite: the stage copy is ours alone
        f.write(raw)
    return raw


def reset_g107(dst):
    """Take the temp copy back to stage (a) whatever the real branch has done with G107: drop every ledger that certifies
    Plastic surgeon (and its MANIFEST entry), wip/G107/, every review of a Plastic surgeon dossier and every G107 lease.
    Only the copy is touched; the real branch files are never read for writing. Returns what was dropped."""
    gone = []
    mp = os.path.join(dst, "ledgers", "MANIFEST.json")
    man = rj(mp)
    keep = []
    for e in man["order"]:
        lp = os.path.join(dst, "ledgers", e["file"])
        led = rj(lp) if os.path.isfile(lp) else {}
        if PS in (led.get("exactIdList") or []) or PS in {x.get("id") for x in led.get("leanCertified") or [] if isinstance(x, dict)}:
            os.remove(lp)
            gone.append("ledgers/" + e["file"])
        else:
            keep.append(e)
    if len(keep) != len(man["order"]):
        man["order"] = keep
        wj(mp, man)
    if os.path.isdir(os.path.join(dst, "wip", "G107")):
        shutil.rmtree(os.path.join(dst, "wip", "G107"))
        gone.append("wip/G107")
    for p in glob.glob(os.path.join(dst, "leases", "G107-*.json")) + glob.glob(os.path.join(dst, "reviews", "LEAN", f"REVIEW-{PS}-*.json")):
        os.remove(p)
        gone.append(os.path.relpath(p, dst))
    return gone


def sim_workers(dst):
    """Three fresh test workers (author, independent reviewer, recorder) under names the copy's registry does not hold."""
    have, out = W.load_all(dst), []
    with env(KF_NOW=SIM_REG, KF_WORKER=""):
        for role, model in SIM_ROLES:
            k = 0
            while f"Claude-sim75{role}{k or ''}" in have:
                k += 1
            name, sess = f"Claude-sim75{role}{k or ''}", f"sess-sim75{role}{k or ''}"
            ok, msg = W.register(name, sess, [model], root=dst, caller=name)
            assert ok, msg
            have = W.load_all(dst)
            out.append((name, sess, model))
    return out


def leased(dst, unit, who, at, note=""):
    """A real lease, claimed and released DONE through tools/lease.py, for a stage the copy has completed."""
    name, sess, model = who
    ok, msg, tok = L.claim(unit, name, sess, model, root=dst, at=at, check_eligible=False)
    assert ok, msg
    ok, msg = L.release(unit, name, tok, done=True, note=note, root=dst, at=L.plus(at, 1))
    assert ok, msg


def build_stage(dst, stage):
    """A temp copy of the branch with G107 (Plastic surgeon) at a real lifecycle stage: (a) unauthored, (b) authored (a
    READY wip hand-off and its AUTHOR lease DONE), (c) independently reviewed PASS, (d) recorded in a real lean ledger by a
    third worker and certified at replay (LC-D52a, LC-D69a, LC-D72, LC-D74, LC-D75a). Derived files are rebuilt by the
    caller (regenerate). dst must not exist: every stage gets its own fresh directory."""
    shutil.copytree(ROOT, dst, symlinks=True, ignore=shutil.ignore_patterns(".git", "__pycache__"))
    reset_g107(dst)
    if stage == "unauthored":
        return
    au, rv, rc = sim_workers(dst)
    body = D69.payload(occupationId=PS, title="Plastic surgeon", anchorOnetCodes=["29-1249.00"],
                       globalLabel={"id": PS, "title": "Plastic surgeon", "source": "scope/CL-GLOBAL-TITLES-D69-r5.json"})
    pfile = f"LEAN-{PS}-G107r1.json"
    praw = wj(os.path.join(dst, "wip", "G107", "r1", pfile), body)
    psha = hashlib.sha256(praw).hexdigest()
    wj(os.path.join(dst, "wip", "G107", "r1", "HANDOFF.json"),
       {"schema": "peopleworks.atlas.wip-handoff.v1", "unit": "G107-LEAN-AUTHOR", "batch": "G107", "revision": "r1", "role": "AUTHOR",
        "worker": au[0], "session": au[1] + "/author-G107", "model": au[2], "status": "READY",
        "payloads": [{"id": PS, "file": pfile, "sha256": psha, "branchPath": f"wip/G107/r1/{pfile}"}], "note": "test simulation (LC-D75)"})
    leased(dst, "G107-LEAN-AUTHOR", au, SIM_AUTH, note="wip/G107/r1 (test simulation)")
    if stage == "authored":
        return
    rfile = f"REVIEW-{PS}-G107-r1-{rv[2]}-{rv[0]}.json"
    rraw = wj(os.path.join(dst, "reviews", "LEAN", rfile),
              {"schema": "peopleworks.atlas.lean-review.v1", "reviewerSession": rv[1] + "/review-G107", "reviewerWorker": rv[0],
               "reviewerModel": rv[2], "payload": {"file": pfile, "sha256": psha}, "result": "PASS", "checked": "test simulation (LC-D75)",
               "findings": [], "timestampUtc": L.plus(SIM_REV, 1)})
    leased(dst, "G107-LEAN-REVIEW-R1", rv, SIM_REV, note="reviews/LEAN/" + rfile)
    if stage == "reviewed":
        return
    mp = os.path.join(dst, "ledgers", "MANIFEST.json")
    man = rj(mp)
    n = 1 + max(int(m.group(1)) for e in man["order"] for m in [re.search(r"-A(\d+)-r\d+\.json$", e["file"])] if m)
    lid = f"CL-LEAN-20261228-A{n}-r1"
    lraw = wj(os.path.join(dst, "ledgers", lid + ".json"), {
        "schema": "peopleworks.atlas.lean-certification-ledger.v1", "admissionId": lid, "ledgerSequence": f"A{n}", "program": "LC-D52a",
        "workerName": "Claude", "recorderSession": rc[1] + "/record-G107", "recorderWorker": rc[0], "timestampUtc": SIM_REC,
        "authority": "LC-D52a; LC-D69a; LC-D72; LC-D74; LC-D75a (test simulation)", "stage": "LEAN_CERTIFIED_LEDGER_OF_RECORD",
        "batch": "G107", "exactIdCount": 1, "exactIdList": [PS], "admitted": [], "reversals": [],
        "leanCertified": [{"id": PS, "title": "Plastic surgeon", "program": "LC-D52a", "authorSession": au[1] + "/author-G107",
                           "authorBatch": "G107", "payload": {"file": pfile, "sha256": psha, "bytes": len(praw)}, "leanCheck": "LEAN_OK",
                           "review": {"session": rv[1] + "/review-G107", "model": rv[2], "worker": rv[0], "result": "PASS", "file": rfile,
                                      "sha256": hashlib.sha256(rraw).hexdigest(), "branchPath": "reviews/LEAN/" + rfile}}]})
    man["order"].append({"file": lid + ".json", "sha256": hashlib.sha256(lraw).hexdigest(), "driveId": "TEST"})
    wj(mp, man)
    leased(dst, "G107-LEAN-RECORD", rc, SIM_RECL, note=f"ledgers/{lid}.json (test simulation)")


def g107_files(root):
    """sha256 of every file G107 progress lives in, on root."""
    ps = sorted(glob.glob(os.path.join(root, "wip", "G107", "**", "*"), recursive=True) + glob.glob(os.path.join(root, "leases", "G107-*.json"))
                + glob.glob(os.path.join(root, "reviews", "LEAN", f"REVIEW-{PS}-*.json")) + [os.path.join(root, "ledgers", "MANIFEST.json")])
    return {os.path.relpath(p, root): hashlib.sha256(open(p, "rb").read()).hexdigest() for p in ps if os.path.isfile(p)}


def stage_units(root):
    return [u for u in rj(os.path.join(root, *Q.OUT))["units"] if PS in u["ids"] or u["batch"] == "G107" or u["id"] == GALIAS_UNIT]


EXPECT = {"unauthored": [("G107-LEAN-AUTHOR", "READY")], "authored": [("G107-LEAN-REVIEW-R1", "READY")],
          "reviewed": [("G107-LEAN-RECORD", "READY")], "certified": []}


@unittest.skipIf(os.environ.get(SIM_ENV), "inside a stage copy")
class LifecycleStates(unittest.TestCase):
    """Review r2 F1: from ANY live state of G107, a fresh temp copy (its own mkdtemp directory) is taken to each lifecycle
    stage (reset_g107 first, so real G107 files never collide with the simulated ones), its derived files are rebuilt,
    and in each copy this file, tests/test_lc_d69.py and tests/test_lc_d72.py all pass, plus the replay checks below.
    Parametrised over STAGES: one test per stage and per check (generated below the class)."""

    @classmethod
    def setUpClass(cls):
        from concurrent.futures import ThreadPoolExecutor
        cls.before = g107_files(ROOT)
        cls.t = tempfile.mkdtemp(prefix="lcd75-life-")
        cls.roots = {st: os.path.join(cls.t, st) for st in STAGES}
        for st in STAGES:            # file work in-process (it sets os.environ), one copy at a time
            build_stage(cls.roots[st], st)
        jobs = max(1, min(4, int(os.environ.get("KF_PREPUSH_JOBS") or os.cpu_count() or 1)))
        with ThreadPoolExecutor(jobs) as ex:   # each a subprocess: the threads only wait
            list(ex.map(regenerate, cls.roots.values()))
            e = dict(os.environ, **{SIM_ENV: "1"})

            def run(job):
                st, t = job
                p = subprocess.run([sys.executable, os.path.join("tests", t)], cwd=cls.roots[st], env=e, capture_output=True, text=True)
                return job, p.returncode, p.stdout + p.stderr
            cls.suites = {job: (rc, out) for job, rc, out in ex.map(run, [(st, t) for st in STAGES for t in SIM_SUITES])}

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.t, ignore_errors=True)

    def check_replay(self, st):
        root = self.roots[st]
        s = rj(os.path.join(root, "state", "ATLAS-STATE.json"))
        self.assertEqual(s["checks"]["errors"], [])
        self.assertEqual(PS in s["leanCertifiedIds"], st == "certified")
        self.assertNotIn(PS, s["globalAliasCoveredIds"])
        self.assertEqual(s["v1_globalAliasCovered"]["ownerDossierLabels"]["ids"], [PS])   # the pinned queue is unchanged
        self.assertEqual([(u["id"], u["status"]) for u in stage_units(root)], EXPECT[st])
        for c in ("tools/atlas_state.py --check", "tools/lease.py --check", "tools/review_history.py --check", "tools/work_queue.py --check",
                  "tools/independence_audit.py --check", "tools/ledger_seq.py --check", "tools/orphan_check.py --check"):
            r = subprocess.run([sys.executable] + c.split(), cwd=root, capture_output=True, text=True, env=dict(os.environ, PYTHONPATH="."))
            self.assertEqual(r.returncode, 0, f"{st}: {c}\n{r.stdout[-1500:]}{r.stderr[-1500:]}")

    def check_suites(self, st):
        for t in SIM_SUITES:
            rc, out = self.suites[(st, t)]
            self.assertEqual(rc, 0, f"{t} fails with G107 {st}:\n{out[-3000:]}")
            self.assertRegex(out.strip().splitlines()[-1], r"^OK", f"{st}: {t}")

    def test_branch_files_untouched(self):
        """Every stage copy lives under this class's own temp directory, and the real branch's G107 files (wip, leases,
        reviews, ledger MANIFEST) are byte for byte as they were before the copies were built."""
        self.assertTrue(all(os.path.commonpath([os.path.realpath(r), os.path.realpath(self.t)]) == os.path.realpath(self.t)
                            for r in self.roots.values()))
        self.assertNotEqual(os.path.commonpath([os.path.realpath(self.t), os.path.realpath(ROOT)]), os.path.realpath(ROOT))
        self.assertEqual(g107_files(ROOT), self.before)


for _st in STAGES:
    setattr(LifecycleStates, f"test_{_st}_replay", lambda self, st=_st: self.check_replay(st))
    setattr(LifecycleStates, f"test_{_st}_d75_d69_d72_green", lambda self, st=_st: self.check_suites(st))


if __name__ == "__main__":
    unittest.main()
