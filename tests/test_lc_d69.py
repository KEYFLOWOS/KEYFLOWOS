"""LC-D69a/c/d tests.

LC-D69c: the 19 military 55-xxxx codes and 41-2012.00 are excluded for v1: reported as EXCLUDED with a reason
(v1_scopeExclusions), left out of the named figure v1_inScope, the recorded v1 denominator unchanged; a ledger dated from
LC-D69 that admits, certifies or aliases one is refused (EXCLUDED_V1); the pinned exclusions file cannot change silently.
LC-D69a: a lean dossier for a global label (PW-DISC id) is anchored on O*NET codes (tools/lean_check.py), comes from the
queue (tools/lane_check.py) and counts in v1_leanCertified as global.
LC-D69d: the global-title queue is ordered pilot sectors first.
LC-D69g: a global label of the pinned queue with method ALIAS is counted, once recorded from a reviewed map, in
v1_globalAliasCovered (each label once, separate from every other figure), only to its anchor code while that code is
breadth-, lean- or depth-certified at replay; needs-dossier labels, excluded codes and labels outside the queue are refused.

Hermetic: sandboxes copy the branch and drop every ledger dated from LC-D69 (the pre-D69 state), then record synthetic
ledgers and replay with tools/atlas_state.py."""
import atexit, csv, hashlib, json, os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import atlas_state, lane_check, lean_check  # noqa: E402
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d69_prefix  # noqa: E402  (LC-D72: sandbox prefix pin)
import sandbox_pool  # noqa: E402  (LC-D76: pooled sandboxes)

TS = "2026-12-24T12:00:00Z"
TS_PRE = "2026-12-22T23:00:00Z"
MILITARY = 19


def load(p):
    with open(p) as f:
        return json.load(f)


def make_box(d):
    """The pristine Box sandbox: branch parts copied, MANIFEST rewound to before LC-D69, re-pinned, replayed."""
    for sub in ("tools", "ledgers", "state", "scope", "reviews", "decisions", "research"):
        if os.path.isdir(os.path.join(ROOT, sub)):
            shutil.copytree(os.path.join(ROOT, sub), os.path.join(d, sub), symlinks=True)
    m = load(os.path.join(d, "ledgers", "MANIFEST.json"))
    m["order"] = [e for e in m["order"]
                  if str(load(os.path.join(d, "ledgers", e["file"])).get("timestampUtc") or "") < atlas_state.LC_D69_FROM]
    with open(os.path.join(d, "ledgers", "MANIFEST.json"), "w") as f:
        json.dump(m, f, indent=1)
    d69_prefix.repin_d72(d)  # LC-D72: the rewound sandbox is its own pre-D72 history
    r = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=d, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


_BOX_POOL = []


class Box:
    """LC-D76 (speed, same coverage): the pristine sandbox is built once per process (make_box) and every Box gets a
    directory restored byte for byte to it (tests/sandbox_pool.py), not a new copy, rewind and replay."""
    def __init__(self):
        if not _BOX_POOL:
            _BOX_POOL.append(sandbox_pool.Pool(make_box, prefix="lcd69-"))
            atexit.register(_BOX_POOL[0].close)
        self.d = _BOX_POOL[0].get()
        self.n = 900
        self.base = load(self.p("state", "ATLAS-STATE.json"))

    def close(self):
        _BOX_POOL[0].put(self.d)

    def p(self, *a):
        return os.path.join(self.d, *a)

    def replay(self):
        r = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=self.d, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr, load(self.p("state", "ATLAS-STATE.json"))

    def record(self, body):
        self.n += 1
        name = f"CL-LEAN-TEST-A{self.n}-r1.json"
        b = (json.dumps(body, indent=1) + "\n").encode()
        with open(self.p("ledgers", name), "wb") as f:
            f.write(b)
        m = load(self.p("ledgers", "MANIFEST.json"))
        m["order"].append({"file": name, "sha256": hashlib.sha256(b).hexdigest(), "driveId": "TEST"})
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            json.dump(m, f, indent=1)
        if str(json.loads(b).get("timestampUtc") or "") < atlas_state.LC_D72_FROM:
            d69_prefix.repin_d72(self.d)  # LC-D72: a ledger dated before LC-D72 is pre-D72 history (LC-D69 rules unchanged)
        return self.replay()

    def lean_entry(self, i, payload_sha="d" * 64):
        """A complete LC-D52a lean entry with its review file installed under reviews/LEAN."""
        rv = {"result": "PASS", "reviewerSession": "S-rev", "payload": {"sha256": payload_sha}}
        raw = json.dumps(rv).encode()
        fn = f"REVIEW-TEST-{i}.json"
        with open(self.p("reviews", "LEAN", fn), "wb") as f:
            f.write(raw)
        return {"id": i, "authorSession": "S-author", "payload": {"file": "P.json", "sha256": payload_sha}, "leanCheck": "LEAN_OK",
                "review": {"session": "S-rev", "model": "claude-sonnet-5-5", "result": "PASS", "file": fn,
                           "sha256": hashlib.sha256(raw).hexdigest()}}


def errs(out, key):
    return [l for l in out.splitlines() if l.startswith("ERROR " + key)]


class Exclusions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.box = Box()

    @classmethod
    def tearDownClass(cls):
        cls.box.close()

    def test_twenty_excluded_with_reasons(self):
        ex = atlas_state.v1_exclusions()
        self.assertIsNotNone(ex, "scope/V1-SCOPE-EXCLUSIONS.json differs from LC_D69C_EXCLUSIONS_SHA256")
        self.assertEqual(sum(c.startswith("55-") for c in ex), MILITARY)
        self.assertIn("41-2012.00", ex)
        self.assertEqual(len(ex), MILITARY + 1)
        self.assertTrue(all(v.get("followUp") and v.get("ruling") for v in ex.values()))

    def test_state_reports_excluded_and_in_scope(self):
        s = self.box.base
        self.assertEqual(s["v1"]["denominator"], 2211)          # the recorded denominator is not rewritten
        self.assertEqual(s["v1_scopeExclusions"]["excluded"], MILITARY + 1)
        self.assertEqual(s["v1_inScope"]["denominator"], 2211 - MILITARY - 1)
        self.assertEqual(s["v1_inScope"]["covered"], s["v1"]["covered"])

    def test_onet_complete_once_excluded(self):
        s, ex = self.box.base, atlas_state.v1_exclusions()
        onet = [r["code"] for r in csv.DictReader(open(os.path.join(ROOT, "research/RP-DOSSIER-PURPOSE/relevance.csv")))
                if r["universe"] == "ONET"]
        done = set(s["leanCertifiedIds"]) | set(s["depthCertifiedIds"]) | set(s["aliasCoveredIds"])
        self.assertEqual(sorted(c for c in onet if c not in done and c not in ex), [])
        self.assertEqual(sorted(c for c in onet if c not in done), sorted(ex))

    def test_lane_allocation_drops_excluded(self):
        a = lane_check.load()
        self.assertTrue(lane_check.ALLOC.endswith("-r3.json"), lane_check.ALLOC)
        nd = a["newDossiers"]["Claude"]
        allc = set(nd["heldTierA"]) | set(nd.get("tierB", [])) | set(nd["tierC"]) | set(nd.get("tierCAll", []))
        self.assertFalse(allc & set(atlas_state.v1_exclusions()))
        self.assertEqual(lane_check.check_alloc(a), [])


class ExclusionGate(unittest.TestCase):
    def setUp(self):
        self.box = Box()

    def tearDown(self):
        self.box.close()

    def test_lean_of_excluded_refused(self):
        rc, out, s = self.box.record({"workerName": "Claude", "timestampUtc": TS, "recorderSession": "S-rec",
                                      "leanCertified": [self.box.lean_entry("55-3016.00")]})
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, "EXCLUDED_V1"), out)

    def test_admission_of_excluded_refused(self):
        rc, out, s = self.box.record({"workerName": "ChatGPT", "timestampUtc": TS,
                                      "admitted": [{"id": "41-2012.00", "authorWorker": "Claude",
                                                    "keys": {"independentReview": {"worker": "Antigravity"}}}]})
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, "EXCLUDED_V1"), out)

    def test_pre_d69_ledgers_not_judged(self):
        d = {"timestampUtc": TS_PRE, "admitted": [{"id": "41-2012.00"}]}
        self.assertEqual(atlas_state.excluded_errors("X.json", d, atlas_state.v1_exclusions()), [])

    def test_exclusions_file_pinned(self):
        p = self.box.p("scope", "V1-SCOPE-EXCLUSIONS.json")
        with open(p, "a") as f:
            f.write(" ")
        rc, out, s = self.box.replay()
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, "LC_D69C_EXCLUSIONS_ALTERED"), out)

    def test_global_lean_counts_as_global(self):
        q = load(os.path.join(ROOT, "scope", "CL-GLOBAL-TITLES-D69-r5.json"))
        gid = q["labels"][0]["id"]
        rc, out, s = self.box.record({"workerName": "Claude", "timestampUtc": TS, "recorderSession": "S-rec",
                                      "leanCertified": [self.box.lean_entry(gid)]})
        self.assertEqual(rc, 0, out)
        self.assertEqual(s["v1_leanCertified"]["global"], self.box.base["v1_leanCertified"]["global"] + 1)
        self.assertEqual(s["v1_leanCertified"]["onet"], self.box.base["v1_leanCertified"]["onet"])
        self.assertEqual(s["v1"]["covered"], self.box.base["v1"]["covered"])   # breadth unchanged


GID = "PW-DISC-9a5ddf451d364207"


def payload(**over):
    d = {"schema": lean_check.SCHEMA, "occupationId": GID, "title": "Patient access officer",
         "globalLabel": {"id": GID, "title": "Patient access officer", "source": "ledgers/CL-ADMIT-20261208-A005-r1.json"},
         "anchorOnetCodes": ["43-4171.00"],
         "coreDuties": [{"id": "1001", "anchor": "43-4171.00", "duty": "Greet persons entering establishment.", "rows": ["x"]},
                        {"id": "1002", "anchor": "43-4171.00", "duty": "Answer telephones.", "rows": ["x"]},
                        {"id": "G1", "labelSpecific": True, "source": "NHS patient access role profile", "duty": "Register patients.", "rows": ["x"]}]}
    d.update(over)
    return d


class GlobalLabelCheck(unittest.TestCase):
    def codes(self, d, onet=None):
        return [p.split()[0] for p in lean_check.check_global_label(d, onet)]

    def test_valid(self):
        self.assertEqual(lean_check.check_global_label(payload()), [])

    def test_onet_codes_untouched(self):
        self.assertEqual(lean_check.check_global_label({"occupationId": "43-4171.00"}), [])

    def test_label_mismatch(self):
        self.assertIn("LC_D69A_GLOBAL_LABEL:", self.codes(payload(globalLabel={"id": "PW-DISC-0000000000000000", "title": "x", "source": "y"})))

    def test_no_anchor(self):
        self.assertIn("LC_D69A_ANCHORS:", self.codes(payload(anchorOnetCodes=[])))

    def test_excluded_anchor(self):
        d = payload(anchorOnetCodes=["55-3016.00"])
        self.assertIn("LC_D69A_ANCHOR_EXCLUDED", self.codes(d))

    def test_unanchored_duty(self):
        d = payload()
        d["coreDuties"][0]["anchor"] = "11-1011.00"
        self.assertIn("LC_D69A_DUTY_UNANCHORED", self.codes(d))

    def test_label_duty_needs_source(self):
        d = payload()
        d["coreDuties"][2]["source"] = ""
        self.assertIn("LC_D69A_LABEL_DUTY_SOURCE", self.codes(d))

    def test_needs_both_kinds(self):
        d = payload()
        d["coreDuties"] = d["coreDuties"][:2]
        self.assertIn("LC_D69A_NO_LABEL_DUTY:", self.codes(d))
        d = payload()
        d["coreDuties"] = d["coreDuties"][2:]
        self.assertIn("LC_D69A_NO_ANCHORED_DUTY:", self.codes(d))

    def test_onet_fidelity(self):
        t = tempfile.mkdtemp()
        try:
            with open(os.path.join(t, "Task Statements.csv"), "w", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                w.writerow(["O*NET-SOC Code", "Task ID", "Task"])
                w.writerow(["43-4171.00", "1001", "Greet persons entering establishment."])
                w.writerow(["43-4171.00", "1002", "Answer telephones, take messages."])
            self.assertEqual(self.codes(payload(), t), ["LC_D69A_NOT_ANCHOR_TASK"])
        finally:
            shutil.rmtree(t)

    def test_problems_runs_it(self):
        self.assertTrue(any(p.startswith("LC_D69A_ANCHORS") for p in lean_check.problems(payload(anchorOnetCodes=None))))


QUEUE = os.path.join(ROOT, "scope", "CL-GLOBAL-TITLES-D69-r5.json")
PILOT = {"Med Domain", "CHS (Caribbean Hearing Solutions)", "Continental HVAC", "Medicine, doctor and dental offices"}


def queue_labels(**want):
    return [x for x in load(QUEUE)["labels"] if all(x.get(k) == v for k, v in want.items())]


class GlobalQueue(unittest.TestCase):
    def test_queue_sound(self):
        self.assertEqual(lane_check.check_global_queue(), [])

    def test_queue_pinned_and_complete(self):
        q = atlas_state.global_queue()
        self.assertIsNotNone(q, "queue differs from LC_D69G_QUEUE_SHA256")
        src = load(os.path.join(ROOT, "research", "RP-DOSSIER-PURPOSE", "globals.json"))
        self.assertEqual(sorted(q), sorted(g["id"] for g in src))
        self.assertEqual((len(queue_labels(method="ALIAS")), len(queue_labels(needsDossier=True)),
                          len(queue_labels(method="NEEDS_REVIEW"))), (261, 211, 1))
        s = load(os.path.join(ROOT, "state", "ATLAS-STATE.json"))
        g = s["v1_globalAliasCovered"]
        self.assertEqual((g["queueAliasLabels"], g["queueNeedsDossierLabels"], g["queueNeedsReviewLabels"]), (261, 211, 1))

    def test_recordable_aliases_have_certified_anchors(self):
        """Review r1 minor: Plastic surgeon (anchor 29-1249.00, only LC-D66a alias-covered) is held for review, not
        recordable; every ALIAS label's anchor is breadth-, lean- or depth-certified now."""
        s = load(os.path.join(ROOT, "state", "ATLAS-STATE.json"))
        base = set(load(os.path.join(ROOT, "ledgers", "MANIFEST.json"))["baseline"]["ids"]["canonical"])
        cert = set(s["leanCertifiedIds"]) | set(s["depthCertifiedIds"]) | set(s["admittedIds"]) | base
        self.assertEqual([x["title"] for x in queue_labels(method="ALIAS") if x["anchorOnetCodes"][0] not in cert], [])
        nr = queue_labels(method="NEEDS_REVIEW")
        self.assertEqual([(x["title"], x["anchorOnetCodes"], x["recordable"]) for x in nr], [("Plastic surgeon", ["29-1249.00"], False)])
        self.assertIn("29-1249.00", s["aliasCoveredIds"])

    def test_queue_order(self):
        labs = load(QUEUE)["labels"]
        self.assertEqual([x["priorityRank"] for x in labs], list(range(1, len(labs) + 1)))
        nd = [x["needsDossier"] for x in labs]
        self.assertEqual(nd, sorted(nd, reverse=True), "needs-dossier labels come first")
        for group in (queue_labels(needsDossier=True), queue_labels(needsDossier=False, countsInV1AtScoping=False)):
            flags = [bool(PILOT & set(x["sectors"])) for x in group]
            self.assertEqual(flags, sorted(flags, reverse=True), "pilot-sector labels come first")

    def test_alias_refused_only_on_needs_dossier(self):
        """Queue r5 (review r2 minor): aliasRefused on an ALIAS row, or without an LC-D69g reason, is refused."""
        t = tempfile.mkdtemp()
        try:
            for mut in ("alias_row", "no_reason"):
                q = load(QUEUE)
                if mut == "alias_row":
                    x = next(y for y in q["labels"] if y["method"] == "ALIAS")
                    x["aliasRefused"] = {"decision": "LC-D69g", "reason": "x"}
                else:
                    x = next(y for y in q["labels"] if "aliasRefused" in y)
                    x["aliasRefused"]["reason"] = " "
                p = os.path.join(t, "Q.json")
                with open(p, "w") as f:
                    json.dump(q, f)
                old, lane_check.GLOBAL_QUEUE = lane_check.GLOBAL_QUEUE, p
                try:
                    got = lane_check.check_global_queue()
                    self.assertTrue(any(e.startswith(("GLOBAL_QUEUE_ALIAS_REFUSED", "GLOBAL_QUEUE_METHOD")) for e in got), (mut, got[:3]))
                finally:
                    lane_check.GLOBAL_QUEUE = old
        finally:
            shutil.rmtree(t)

    def test_queue_altered_fails_check(self):
        t = tempfile.mkdtemp()
        try:
            q = load(QUEUE)
            q["labels"][0]["method"] = "ALIAS"
            p = os.path.join(t, "Q.json")
            with open(p, "w") as f:
                json.dump(q, f)
            old, lane_check.GLOBAL_QUEUE = lane_check.GLOBAL_QUEUE, p
            try:
                self.assertTrue(any(x.startswith("GLOBAL_QUEUE_METHOD") for x in lane_check.check_global_queue()))
            finally:
                lane_check.GLOBAL_QUEUE = old
        finally:
            shutil.rmtree(t)

    def test_lane_payload(self):
        nd = queue_labels(needsDossier=True)[0]
        al = queue_labels(method="ALIAS")[0]
        t = tempfile.mkdtemp()
        try:
            p = os.path.join(t, "P.json")
            nr = queue_labels(method="NEEDS_REVIEW")[0]
            for occ, anc, want in ((nd["id"], nd["anchorOnetCodes"], None), (al["id"], al["anchorOnetCodes"], "LANE_GLOBAL_IS_ALIAS"),
                                   # LC-D75a: the queue's one NEEDS_REVIEW label (Plastic surgeon) got its own dossier
                                   (nr["id"], nr["anchorOnetCodes"], None if nr["id"] in atlas_state.D75_OWNER_DOSSIER else "LANE_GLOBAL_IS_ALIAS"),
                                   ("PW-DISC-ffffffffffffffff", ["43-4171.00"], "LANE_GLOBAL_NOT_QUEUED"),
                                   (nd["id"], ["43-4171.00"], "LANE_GLOBAL_ANCHOR")):
                with open(p, "w") as f:
                    json.dump(payload(occupationId=occ, anchorOnetCodes=anc), f)
                got = lane_check.check_payload(lane_check.load(), p, certified=set())
                if want is None:
                    self.assertEqual(got, [])
                else:
                    self.assertTrue(got and got[0].startswith(want), got)
        finally:
            shutil.rmtree(t)


class GBox(Box):
    """Box with helpers to record LC-D69g global aliases from a reviewed map."""

    def certs(self):
        code = ("import json, sys; sys.path.insert(0, 'tools'); import atlas_state as a; r = a.replay(a.load_manifest()); "
                "print(json.dumps({'adm': r[0], 'depth': r[5], 'lean': r[7]}))")
        r = subprocess.run([sys.executable, "-c", code], cwd=self.d, capture_output=True, text=True)
        return json.loads(r.stdout.strip().splitlines()[-1])

    def ledger_for(self, c):
        k = self.certs()
        return k["lean"].get(c) or k["depth"].get(c) or k["adm"].get(c)

    def galias(self, labels, map_labels=None, author="S-map-author", reviewer="S-map-rev", recorder="S-map-rec",
               ts=TS, status="REVIEWED", queue_sha=None, worker="Claude", model="claude-sonnet-5-5"):
        self.n += 1
        m = {"schema": atlas_state.GALIAS_MAP_SCHEMA, "ownerDecision": "LC-D69g", "status": status, "authorSession": author,
             "queueFile": "scope/CL-GLOBAL-TITLES-D69-r5.json", "queueSha256": queue_sha or atlas_state.LC_D69G_QUEUE_SHA256,
             "aliases": [{"globalId": g, "onetCode": c, "canonicalLedger": cl} for g, c, cl in (map_labels or labels)]}
        mraw = (json.dumps(m, indent=1) + "\n").encode()
        mf = f"scope/TEST-GALIAS-MAP-{self.n}.json"
        with open(self.p(mf), "wb") as f:
            f.write(mraw)
        msha = hashlib.sha256(mraw).hexdigest()
        rraw = json.dumps({"result": "PASS", "reviewerSession": reviewer, "payload": {"sha256": msha}}).encode()
        rf = f"REVIEW-TEST-GALIAS-{self.n}.json"
        with open(self.p("reviews", "LEAN", rf), "wb") as f:
            f.write(rraw)
        return self.record({"workerName": worker, "timestampUtc": ts, "recorderSession": recorder,
                            "globalAliasCovered": {"mapFile": mf, "mapSha256": msha,
                                                   "review": {"session": reviewer, "model": model, "result": "PASS",
                                                              "file": rf, "sha256": hashlib.sha256(rraw).hexdigest()},
                                                   "labels": [{"globalId": g, "onetCode": c, "canonicalLedger": cl} for g, c, cl in labels]}})


class GlobalAlias(unittest.TestCase):
    def setUp(self):
        self.box = GBox()
        self.al = queue_labels(method="ALIAS")
        self.nd = queue_labels(needsDossier=True)

    def tearDown(self):
        self.box.close()

    def row(self, x, code=None, ledger=None):
        c = code or x["anchorOnetCodes"][0]
        return (x["id"], c, ledger or self.box.ledger_for(c))

    def refused(self, key, rows, **kw):
        rc, out, s = self.box.galias(rows, **kw)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, key), out)
        self.assertEqual(s["v1_globalAliasCovered"]["covered"], self.box.base["v1_globalAliasCovered"]["covered"])
        return out

    def test_counted_separately_each_once(self):
        rows = [self.row(self.al[0]), self.row(self.al[1])]
        rc, out, s = self.box.galias(rows)
        self.assertEqual(rc, 0, out)
        b = self.box.base
        self.assertEqual(b["v1_globalAliasCovered"]["covered"], 0)
        self.assertEqual(s["v1_globalAliasCovered"]["covered"], 2)
        self.assertEqual(s["globalAliasCoveredIds"], sorted(r[0] for r in rows))
        inv1 = set(s["admittedIds"]) | set(load(self.box.p("ledgers", "MANIFEST.json"))["baseline"]["ids"]["globalResolution"])
        self.assertEqual(s["v1_globalAliasCovered"]["alsoInV1Breadth"], sum(r[0] in inv1 for r in rows))
        self.assertTrue(s["v1_globalAliasCovered"]["additive"].startswith("NOT_ADDITIVE"))
        for k in ("v1", "v1_leanCertified", "v1_depthCertified", "v1_aliasCovered", "v1_inScope"):
            self.assertEqual(s[k]["covered"], b[k]["covered"], k)
        rc, out, s = self.box.galias([rows[0]])
        self.assertTrue(errs(out, "GALIAS_DOUBLE"), out)
        self.assertEqual(s["v1_globalAliasCovered"]["covered"], 2)

    def test_breadth_certified_code(self):
        k = self.box.certs()
        x = next((x for x in self.al if x["anchorOnetCodes"][0] in k["adm"]), None)
        if x is None:
            self.skipTest("no queue anchor is breadth-admitted in this state")
        rc, out, s = self.box.galias([self.row(x, ledger=k["adm"][x["anchorOnetCodes"][0]])])
        self.assertEqual(rc, 0, out)
        self.assertIn(x["id"], s["globalAliasCoveredIds"])

    def test_needs_dossier_refused(self):
        self.refused("GALIAS_NEEDS_DOSSIER", [self.row(self.nd[0])])

    def test_not_in_queue_refused(self):
        self.refused("GALIAS_NOT_QUEUED", [("PW-DISC-ffffffffffffffff", "43-4171.00", self.box.ledger_for("43-4171.00"))])

    def test_not_anchor_refused(self):
        x = self.al[0]
        other = next(y["anchorOnetCodes"][0] for y in self.al if y["anchorOnetCodes"] != x["anchorOnetCodes"])
        self.refused("GALIAS_NOT_ANCHOR", [self.row(x, code=other)])

    def test_excluded_code_refused(self):
        self.refused("EXCLUDED_V1", [(self.al[0]["id"], "55-3016.00", "NONE.json")])

    def test_uncertified_refused(self):
        self.refused("GALIAS_CANONICAL_UNCERTIFIED", [self.row(self.al[0], ledger="CL-NOT-A-LEDGER-r1.json")])

    def test_map_must_agree(self):
        r = self.row(self.al[0])
        self.refused("GALIAS_CANONICAL_MISMATCH", [r], map_labels=[(r[0], r[1], "OTHER.json")])
        self.refused("GALIAS_NOT_IN_MAP", [r], map_labels=[self.row(self.al[1])])

    def test_review_and_map_rules(self):
        r = [self.row(self.al[0])]
        self.refused("GALIAS_SELF_REVIEW", r, reviewer="S-map-author")
        self.refused("GALIAS_RECORDER_IS_REVIEWER", r, recorder="S-map-rev")
        self.refused("GALIAS_MAP_DRAFT", r, status="DRAFT")
        self.refused("GALIAS_MAP_QUEUE", r, queue_sha="0" * 64)
        self.refused("GALIAS_BEFORE_DECISION", r, ts=TS_PRE)
        self.refused("GALIAS_LANE", r, worker="Antigravity")
        self.refused("GALIAS_LANE", r, model="gpt-5")

    def test_needs_review_not_recordable(self):
        x = queue_labels(method="NEEDS_REVIEW")[0]
        # LC-D75a: the owner gave Plastic surgeon its own dossier, so it is refused as a needs-dossier label (never an alias)
        key = "GALIAS_NEEDS_DOSSIER" if x["id"] in atlas_state.D75_OWNER_DOSSIER else "GALIAS_NOT_RECORDABLE"
        self.refused(key, [(x["id"], x["anchorOnetCodes"][0], "CL-ALIAS-20261222-A567-r1.json")])

    def test_queue_altered_records_nothing(self):
        with open(self.box.p("scope", "CL-GLOBAL-TITLES-D69-r5.json"), "a") as f:
            f.write(" ")
        self.refused("GALIAS_QUEUE_ALTERED", [self.row(self.al[0])])

    def test_alias_label_gets_no_dossier_at_replay(self):
        x = self.al[0]
        rc, out, s = self.box.galias([self.row(x)])
        self.assertEqual(rc, 0, out)
        rc, out, s = self.box.record({"workerName": "Claude", "timestampUtc": TS, "recorderSession": "S-rec",
                                      "leanCertified": [self.box.lean_entry(x["id"])]})
        self.assertTrue(errs(out, "LC_D69G_GLOBAL_IS_ALIAS"), out)
        self.assertNotIn(x["id"], s["leanCertifiedIds"])
        self.assertIn(x["id"], s["globalAliasCoveredIds"])

    def test_own_dossier_wins(self):
        """galias_holding: a label with its own lean certificate is never counted as an alias (unit level, since at
        replay only needs-dossier labels can be lean-certified and those can never be aliased)."""
        g = {"labels": {"PW-X": {"onetCode": "43-4171.00", "canonicalLedger": "L", "file": "F"}}, "own": set()}
        self.assertEqual(atlas_state.galias_holding(g, {"43-4171.00": "L"}, {}, {}, set(), {}), ["PW-X"])
        self.assertEqual(atlas_state.galias_holding(g, {"43-4171.00": "L"}, {"PW-X": "F2"}, {}, set(), {}), [])
        self.assertEqual(atlas_state.galias_holding(g, {}, {}, {}, set(), {}), [])


class PositionGate(unittest.TestCase):
    """Review r1 MAJOR 1: a ledger listed after the last pre-D69 ledger is judged under LC-D69 whatever its date; a
    backdated or untimestamped one is refused. Each reproduction of the review is a case here."""
    BACK = "2026-12-23T05:00:00Z"

    def setUp(self):
        self.box = Box()

    def tearDown(self):
        self.box.close()

    def refused(self, keys, body):
        rc, out, s = self.box.record(body)
        self.assertNotEqual(rc, 0, out)
        for k in keys:
            self.assertTrue(errs(out, k), (k, out))
        return s

    def test_prefix_pins_the_pre_d69_manifest(self):
        pin = load(os.path.join(ROOT, *atlas_state.LC_D69_PREFIX))
        m = load(os.path.join(ROOT, "ledgers", "MANIFEST.json"))["order"]
        self.assertEqual((pin["entryCount"], pin["lastEntry"]), (660, "CL-ADMIT-20261223-A634-r1.json"))
        self.assertEqual([tuple(x) for x in pin["entries"]], [(e["file"], e["sha256"]) for e in m[:660]])
        self.assertTrue(all(str(load(os.path.join(ROOT, "ledgers", e["file"])).get("timestampUtc") or "") < atlas_state.LC_D69_FROM
                            for e in m[:660]))
        with open(os.path.join(ROOT, *atlas_state.LC_D69_PREFIX), "rb") as f:
            self.assertEqual(hashlib.sha256(f.read()).hexdigest(), atlas_state.LC_D69_PREFIX_SHA256)

    def manifest(self, fn):
        p = self.box.p("ledgers", "MANIFEST.json")
        m = load(p)
        fn(m["order"])
        with open(p, "w") as f:
            json.dump(m, f, indent=1)
        return self.box.replay()

    def mismatch(self, fn):
        rc, out, s = self.manifest(fn)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, "D69_PREFIX_MISMATCH"), out)
        return out, s

    def backdated_lean(self, i="55-3016.00"):
        """Write (not list) a backdated ledger that lean-certifies i; returns its MANIFEST entry."""
        b = (json.dumps({"workerName": "Claude", "timestampUtc": self.BACK, "recorderSession": "S-rec",
                         "leanCertified": [self.box.lean_entry(i)]}, indent=1) + "\n").encode()
        with open(self.box.p("ledgers", "CL-LEAN-TEST-BACK-r1.json"), "wb") as f:
            f.write(b)
        return {"file": "CL-LEAN-TEST-BACK-r1.json", "sha256": hashlib.sha256(b).hexdigest(), "driveId": "TEST"}

    def test_insert_before_pin(self):
        e = self.backdated_lean()
        out, s = self.mismatch(lambda o: o.insert(659, e))
        self.assertTrue(errs(out, "LC_D69_BACKDATED") and errs(out, "EXCLUDED_V1"), out)
        e = self.backdated_lean("PW-DISC-ffffffffffffffff")
        self.mismatch(lambda o: o.insert(0, e))

    def test_pin_moved(self):
        e = self.backdated_lean()
        def move(o):
            last = o.pop(659)
            o.extend([e, last])
        out, s = self.mismatch(move)
        self.assertTrue(errs(out, "LC_D69_BACKDATED") and errs(out, "EXCLUDED_V1"), out)  # judged under LC-D69 from the difference on

    def test_reorder(self):
        def swap(o):
            o[10], o[11] = o[11], o[10]
        self.mismatch(swap)

    def test_removed_entry(self):
        self.mismatch(lambda o: o.pop(300))

    def test_edited_pre_pin_ledger(self):
        f = load(self.box.p("ledgers", "MANIFEST.json"))["order"][200]["file"]
        with open(self.box.p("ledgers", f), "ab") as fh:
            fh.write(b" ")
        with open(self.box.p("ledgers", f), "rb") as fh:
            new = hashlib.sha256(fh.read()).hexdigest()
        rc, out, s = self.box.replay()
        self.assertTrue(errs(out, "HASH_MISMATCH"), out)          # the file alone: its MANIFEST hash fails
        def rehash(o):
            o[200] = dict(o[200], sha256=new)
        self.mismatch(rehash)                                       # MANIFEST re-hashed too: the prefix pin fails

    def test_prefix_file_altered(self):
        with open(self.box.p(*atlas_state.LC_D69_PREFIX), "a") as f:
            f.write(" ")
        rc, out, s = self.box.replay()
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, "D69_PREFIX_FILE_ALTERED"), out)

    def test_backdated_lean_of_excluded(self):
        s = self.refused(["LC_D69_BACKDATED", "EXCLUDED_V1"],
                         {"workerName": "Claude", "timestampUtc": self.BACK, "recorderSession": "S-rec",
                          "leanCertified": [self.box.lean_entry("55-3016.00")]})

    def test_backdated_admission_of_excluded(self):
        self.refused(["LC_D69_BACKDATED", "EXCLUDED_V1"],
                     {"workerName": "ChatGPT", "timestampUtc": self.BACK,
                      "admitted": [{"id": "55-3016.00", "authorWorker": "Antigravity", "keys": {"independentReview": {"worker": "Claude"}}}]})

    def test_backdated_admission_of_one_of_the_nine(self):
        self.refused(["LC_D69_BACKDATED", "LC_D69F_OUTSIDE_BATCH"],
                     {"workerName": "ChatGPT", "timestampUtc": self.BACK,
                      "admitted": [{"id": "43-3071.00", "authorWorker": "Antigravity", "keys": {"independentReview": {"worker": "Claude"}}}]})

    def test_untimestamped_admission_of_one_of_the_nine(self):
        self.refused(["LC_D69_NO_TIMESTAMP", "LC_D69F_OUTSIDE_BATCH"],
                     {"workerName": "ChatGPT",
                      "admitted": [{"id": "43-3071.00", "authorWorker": "Antigravity", "keys": {"independentReview": {"worker": "Claude"}}}]})

    def test_untimestamped_lean_of_excluded(self):
        self.refused(["LC_D69_NO_TIMESTAMP", "EXCLUDED_V1"],
                     {"workerName": "Claude", "recorderSession": "S-rec", "leanCertified": [self.box.lean_entry("55-3016.00")]})



class GlobalLeanAtReplay(unittest.TestCase):
    """Review r1 MAJOR 2: at replay a global lean certificate names a queued needs-dossier label, recorded by Claude."""

    def setUp(self):
        self.box = Box()

    def tearDown(self):
        self.box.close()

    def lean(self, i, worker="Claude", ts=TS):
        body = {"workerName": worker, "recorderSession": "S-rec", "leanCertified": [self.box.lean_entry(i)]}
        if ts:
            body["timestampUtc"] = ts
        return self.box.record(body)

    def test_unqueued_refused(self):
        rc, out, s = self.lean("PW-DISC-ffffffffffffffff")
        self.assertTrue(errs(out, "LC_D69A_GLOBAL_NOT_QUEUED"), out)
        self.assertEqual(s["v1_leanCertified"]["global"], self.box.base["v1_leanCertified"]["global"])

    def test_alias_method_refused(self):
        for x in (queue_labels(method="ALIAS")[0], queue_labels(method="NEEDS_REVIEW")[0]):
            rc, out, s = self.lean(x["id"])
            self.assertTrue(errs(out, "LC_D69G_GLOBAL_IS_ALIAS"), out)
            self.assertEqual(s["v1_leanCertified"]["global"], self.box.base["v1_leanCertified"]["global"])

    def test_other_lane_refused(self):
        rc, out, s = self.lean(queue_labels(needsDossier=True)[0]["id"], worker="Antigravity")
        self.assertTrue(errs(out, "LC_D69A_LANE"), out)

    def test_backdated_unqueued_refused(self):
        rc, out, s = self.lean("PW-DISC-ffffffffffffffff", ts=PositionGate.BACK)
        self.assertTrue(errs(out, "LC_D69_BACKDATED") and errs(out, "LC_D69A_GLOBAL_NOT_QUEUED"), out)

    def test_needs_dossier_label_counts(self):
        rc, out, s = self.lean(queue_labels(needsDossier=True)[0]["id"])
        self.assertEqual(rc, 0, out)
        self.assertEqual(s["v1_leanCertified"]["global"], self.box.base["v1_leanCertified"]["global"] + 1)


if __name__ == "__main__":
    unittest.main()
