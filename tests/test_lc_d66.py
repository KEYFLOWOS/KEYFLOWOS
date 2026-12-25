"""LC-D66a tests: a recording ledger certifies alias coverage of no-task O*NET codes, counted apart from lean and depth.

Each case copies the branch into a temp dir, records synthetic ledgers there and replays with tools/atlas_state.py.
Every assertion is relative to the sandbox's own starting state, so the suite holds before and after real alias maps
are recorded. Alias codes come from the committed no-task list (scope/ONET-NOTASK-CODES-31.json) minus anything the
sandbox already aliases or certifies; canonicals are synthetic codes certified inside the sandbox. The second class
reruns every case with one alias already recorded."""
import hashlib, json, os, shutil, subprocess, sys, tempfile, unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d69_prefix  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TS = "2026-12-24T12:00:00Z"  # after LC-D69: a ledger appended to the MANIFEST now is judged under LC-D69 (position gate)
MAP = "scope/CL-ONET-ALLOTHER-ALIASES-TEST-r1.json"
FREEZE_SCHEMA = "peopleworks.atlas.depth-freeze-ledger.v1"


def load(p):
    with open(p) as f:
        return json.load(f)


def h(b):
    return hashlib.sha256(b).hexdigest()


class Box:
    """A copy of the branch with helpers to certify synthetic canonicals and record alias maps, reviews and ledgers."""

    def __init__(self, pre_alias=False):
        self.d = tempfile.mkdtemp(prefix="lcd66-")
        for sub in ("tools", "ledgers", "state", "scope", "reviews", "decisions", "research"):
            shutil.copytree(os.path.join(ROOT, sub), os.path.join(self.d, sub), symlinks=True)
        # LC-D69: every no-task code outside the v1 exclusions is now aliased or certified on the branch, and the
        # excluded military codes may not be aliased, so the sandbox drops the branch's own alias ledgers to free codes.
        m = load(self.p("ledgers", "MANIFEST.json"))
        m["order"] = [e for e in m["order"] if "aliasCovered" not in load(self.p("ledgers", e["file"]))]
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            f.write(json.dumps(m, indent=1))
        d69_prefix.repin(self.d)  # the rewound sandbox is its own pre-D69 history
        self.n = 0
        self.used = set()
        self.notask = [c["onetCode"] for c in load(self.p("scope", "ONET-NOTASK-CODES-31.json"))["codes"]]
        rc, out, s = self.replay()
        assert rc == 0, out
        if pre_alias:  # one alias already recorded before the case runs
            code, canon = self.pick(), self.synthetic()
            led = self.certify_lean(canon, "c" * 64)
            e = {"onetCode": code, "canonicalOnetCode": canon, "canonicalLedger": led}
            rel = "scope/CL-ONET-ALLOTHER-ALIASES-PRE-r1.json"
            ms = self.write_map([e], rel=rel)
            rs = self.write_review(ms, name="REVIEW-ALIAS-PRE.json")
            self.alias_ledger([e], ms, rs, map_rel=rel, review_file="REVIEW-ALIAS-PRE.json")
            rc, out, s = self.replay()
            assert rc == 0 and code in s["aliasCoveredIds"], out
        self.base = s
        self.base_queue = self.queue()

    def close(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def p(self, *a):
        return os.path.join(self.d, *a)

    def write(self, rel, obj):
        b = (json.dumps(obj, indent=1) + "\n").encode()
        os.makedirs(os.path.dirname(self.p(rel)), exist_ok=True)
        with open(self.p(rel), "wb") as f:
            f.write(b)
        return h(b)

    def name(self, kind):
        self.n += 1
        return f"CL-{kind}-TEST-A{self.n:03d}-r1.json"

    def add_ledger(self, ledger, name=None, **ent):
        name = name or self.name("LEDGER")
        b = (json.dumps(ledger, indent=1) + "\n").encode()
        with open(self.p("ledgers", name), "wb") as f:
            f.write(b)
        m = load(self.p("ledgers", "MANIFEST.json"))
        m["order"].append(dict({"file": name, "sha256": h(b), "driveId": "TEST"}, **ent))
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            f.write(json.dumps(m, indent=1))
        d69_prefix.history_append(self.d, ledger)
        return name

    def state(self):
        return load(self.p("state", "ATLAS-STATE.json"))

    def run(self, *args):
        r = subprocess.run([sys.executable, *args], cwd=self.d, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr

    def replay(self):
        rc, out = self.run("tools/atlas_state.py")
        return rc, out, self.state()

    def queue(self):
        return [ln.split()[0] for ln in self.run("tools/lean_queue.py", "--n", "100000")[1].splitlines() if ln.strip()]

    def pick(self):
        """A no-task code the sandbox does not alias or certify yet; one still in the lane queue if there is one."""
        s = self.state()
        taken = set(s["aliasCoveredIds"]) | set(s["leanCertifiedIds"]) | set(s["depthCertifiedIds"]) | self.used
        excl = set(load(self.p("scope", "V1-SCOPE-EXCLUSIONS.json"))["excludedOccupations"])  # LC-D69c: never aliased
        free = [c for c in self.notask if c not in taken and c not in excl]
        q = set(self.queue())
        c = ([c for c in free if c in q] or free)[0]
        self.used.add(c)
        return c

    def synthetic(self):
        self.n += 1
        return f"99-99{self.n:02d}.01"

    def certify_lean(self, cid, pay, supersedes=None, name=None):
        name = name or self.name("LEAN")
        rf = f"REVIEW-TEST-{name}"
        rs = self.write(f"reviews/LEAN/{rf}", {"result": "PASS", "reviewerSession": "S-lean-rev", "payload": {"sha256": pay}})
        x = {"id": cid, "authorSession": "S-lean-author", "payload": {"file": "L.json", "sha256": pay}, "leanCheck": "LEAN_OK",
             "review": {"session": "S-lean-rev", "model": "sonnet", "result": "PASS", "file": rf, "sha256": rs}}
        if supersedes:
            x["supersedes"] = supersedes
        return self.add_ledger({"workerName": "Claude", "timestampUtc": TS, "recorderSession": "S-lean-rec", "leanCertified": [x]}, name)

    def write_map(self, entries, author="S-map-author", status="REVIEWED", rel=MAP):
        m = {"schema": "peopleworks.atlas.onet-allother-alias-map.v1", "ownerDecision": "LC-D66a",
             "authorSession": author, "aliases": entries}
        if status is not None:
            m["status"] = status
        return self.write(rel, m)

    def write_review(self, map_sha, session="S-map-rev", name="REVIEW-ALIAS-TEST.json"):
        return self.write(f"reviews/LEAN/{name}", {"result": "PASS", "reviewerSession": session, "payload": {"sha256": map_sha}})

    def alias_ledger(self, codes, map_sha, review_sha, rec="S-alias-rec", rev_session="S-map-rev", ts=TS, map_rel=MAP,
                     review_file="REVIEW-ALIAS-TEST.json", extra=None, **ent):
        led = {"workerName": "Claude", "timestampUtc": ts, "recorderSession": rec, "aliasCovered": {
            "mapFile": map_rel, "mapSha256": map_sha, "codes": codes,
            "review": {"session": rev_session, "model": "sonnet", "result": "PASS", "file": review_file, "sha256": review_sha}}}
        led.update(extra or {})
        return self.add_ledger(led, self.name("ALIAS"), **ent)

    def standard(self):
        """Certify a synthetic canonical, write a one-entry map for a free no-task code and its review."""
        code, canon = self.pick(), self.synthetic()
        led = self.certify_lean(canon, "a" * 64)
        e = {"onetCode": code, "canonicalOnetCode": canon, "canonicalLedger": led}
        ms = self.write_map([e])
        return code, canon, led, e, ms, self.write_review(ms)

    def depth_canonical(self, admitted=False):
        s = self.state()
        # The test reverses this code's depth/breadth ledger and expects it certified nowhere afterwards, so it must not
        # also be lean-certified or alias-covered (a later D69 batch can depth-certify a lean code; keep the fixture hermetic).
        other = set(s.get("leanCertifiedIds") or []) | set(s.get("aliasCoveredIds") or [])
        c = [i for i in s["depthCertifiedIds"] if (not admitted or i in s["admittedIds"]) and i not in other][0]
        led = None
        for ent in load(self.p("ledgers", "MANIFEST.json"))["order"]:
            if c in [x.get("id") for x in (load(self.p("ledgers", ent["file"])).get("depthCertified") or [])]:
                led = ent["file"]
        return c, led


class TestLcD66(unittest.TestCase):
    PRE_ALIAS = False

    def setUp(self):
        self.b = Box(self.PRE_ALIAS)

    def tearDown(self):
        self.b.close()

    def plus(self, *codes):
        return sorted(set(self.b.base["aliasCoveredIds"]) | set(codes))

    def test_baseline_consistent(self):
        s, b = self.b.base, self.b
        self.assertTrue(set(s["aliasCoveredIds"]) <= set(b.notask))
        self.assertFalse(set(s["aliasCoveredIds"]) & set(s["leanCertifiedIds"] + s["depthCertifiedIds"]))
        self.assertEqual(s["v1_aliasCovered"]["covered"], len(s["aliasCoveredIds"]))
        self.assertTrue(s["checks"]["ok"])
        self.assertFalse(set(s["aliasCoveredIds"]) & set(b.base_queue))
        self.assertEqual(len(b.notask), 93)

    def test_valid_alias_accepted_and_lean_count_unchanged(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        rc0, _, s0 = b.replay()  # canonical certified, no new alias yet
        b.alias_ledger([e], ms, rs)
        rc, out, s = b.replay()
        self.assertEqual((rc0, rc), (0, 0), out)
        self.assertNotIn("ALIAS_", out)
        self.assertEqual(s["aliasCoveredIds"], self.plus(code))
        self.assertEqual(s["v1_aliasCovered"]["covered"], len(self.plus(code)))
        self.assertIn(f"alias {len(self.plus(code))}", out)
        self.assertEqual(s["leanCertifiedIds"], s0["leanCertifiedIds"])
        self.assertEqual(s["v1_leanCertified"], s0["v1_leanCertified"])
        self.assertEqual((s["v1"], s["v1_depthCertified"]), (s0["v1"], s0["v1_depthCertified"]))
        self.assertNotIn(code, s["leanCertifiedIds"] + s["depthCertifiedIds"])
        self.assertNotIn(code, b.queue())

    def test_depth_canonical_accepted(self):
        b = self.b
        code = b.pick()
        c, led = b.depth_canonical()
        e = {"onetCode": code, "canonicalOnetCode": c, "canonicalLedger": led}
        ms = b.write_map([e])
        b.alias_ledger([e], ms, b.write_review(ms))
        rc, out, s = b.replay()
        self.assertEqual(rc, 0, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus(code))

    def test_wrong_map_sha_refused(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        b.alias_ledger([e], "0" * 64, rs)
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        self.assertIn("ALIAS_MAP_HASH", out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_canonical_not_certified_refused(self):
        b = self.b
        code, canon = b.pick(), b.synthetic()
        led = b.name("LEAN")
        e = {"onetCode": code, "canonicalOnetCode": canon, "canonicalLedger": led}
        ms = b.write_map([e])
        b.alias_ledger([e], ms, b.write_review(ms))  # recorded before the canonical is certified
        b.certify_lean(canon, "a" * 64, name=led)
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        self.assertIn("ALIAS_CANONICAL_UNCERTIFIED", out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_canonical_mismatch_refused(self):
        b = self.b
        code, canon, led, e, _, _ = b.standard()
        ms = b.write_map([dict(e, canonicalOnetCode=b.base["leanCertifiedIds"][0])])  # map names another canonical
        b.alias_ledger([e], ms, b.write_review(ms))
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        self.assertIn("ALIAS_CANONICAL_MISMATCH", out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_sessions_compared_after_strip_and_casefold(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        b.alias_ledger([e], ms, rs, rec=" s-MAP-author\t")
        rs2 = b.write_review(ms, session="S-MAP-AUTHOR ", name="REVIEW-ALIAS-SELF.json")
        b.alias_ledger([e], ms, rs2, rev_session="S-MAP-AUTHOR ", review_file="REVIEW-ALIAS-SELF.json")
        b.alias_ledger([e], ms, rs, rec="s-map-REV ")
        b.alias_ledger([e], ms, rs, rec=["S-alias-rec"])
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        for err in ("ALIAS_SELF_RECORDED", "ALIAS_SELF_REVIEW", "ALIAS_RECORDER_IS_REVIEWER", "ALIAS_FIELDS_MISSING"):
            self.assertIn(err, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_draft_or_missing_status_refused(self):
        b = self.b
        code, canon, led, e, _, _ = b.standard()
        for k, st in enumerate(("DRAFT (needs independent review)", "(DRAFT)", "NOT REVIEWED - DRAFT", None, "reviewed")):
            rel = f"scope/CL-ONET-ALLOTHER-ALIASES-ST{k}-r1.json"
            ms = b.write_map([e], status=st, rel=rel)
            b.alias_ledger([e], ms, b.write_review(ms, name=f"REVIEW-ST{k}.json"), map_rel=rel, review_file=f"REVIEW-ST{k}.json")
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        self.assertEqual(out.count("ALIAS_MAP_DRAFT"), 5, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_code_must_be_in_notask_list(self):
        b = self.b
        code, canon, led, e, _, _ = b.standard()
        bad = [dict(e, onetCode="NOT-A-CODE"), dict(e, onetCode="41-2012.00")]  # 41-2012.00 has O*NET tasks
        ms = b.write_map(bad)
        b.alias_ledger(bad, ms, b.write_review(ms))
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        self.assertEqual(out.count("ALIAS_NOT_NOTASK"), 2, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_altered_notask_list_refuses_everything(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        n = load(b.p("scope", "ONET-NOTASK-CODES-31.json"))
        n["codes"].append({"onetCode": "41-2012.00", "title": "added by hand"})
        n["codes"].sort(key=lambda x: x["onetCode"])
        n["codeCount"] += 1
        b.write("scope/ONET-NOTASK-CODES-31.json", n)
        b.alias_ledger([e], ms, rs)
        rc, out, s = b.replay()
        self.assertIn("ALIAS_NOTASK_LIST", out)
        self.assertEqual(s["aliasCoveredIds"], [])  # every alias block is refused, earlier ones included

    def test_malformed_input_refused_without_crash(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        b.alias_ledger([code], ms, rs)
        b.alias_ledger([dict(e, onetCode=[code])], ms, rs)
        b.add_ledger({"workerName": "Claude", "timestampUtc": TS, "recorderSession": "S-alias-rec", "aliasCovered": [e]})
        b.add_ledger({"workerName": "Claude", "timestampUtc": TS, "recorderSession": "S-alias-rec",
                      "aliasCovered": {"mapFile": MAP, "mapSha256": ms, "codes": [e], "review": "PASS"}})
        rc, out, s = b.replay()
        self.assertEqual(rc, 1)
        self.assertNotIn("Traceback", out)
        self.assertGreaterEqual(out.count("ALIAS_FIELDS_MISSING"), 4, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_map_outside_scope_refused(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        os.makedirs(b.p("outside"), exist_ok=True)
        shutil.copy(b.p(MAP), b.p("outside", "m.json"))
        os.symlink(os.path.join("..", "outside", "m.json"), b.p("scope", "link.json"))
        b.alias_ledger([e], ms, rs, map_rel="scope/link.json")
        b.alias_ledger([e], ms, rs, map_rel="scope/../outside/m.json")
        rc, out, s = b.replay()
        self.assertEqual(out.count("ALIAS_MAP_FILE"), 2, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_alias_in_freeze_or_duplicate_ledger_refused(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        b.alias_ledger([e], ms, rs, extra={"schema": FREEZE_SCHEMA})
        b.alias_ledger([e], ms, rs, duplicateOf=led)
        rc, out, s = b.replay()
        self.assertEqual(out.count("ALIAS_UNSUPPORTED_LEDGER"), 2, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus())

    def test_other_refusals(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        other = b.pick()
        b.alias_ledger([e], ms, rs, ts="2026-12-22T10:00:00Z")
        b.alias_ledger([dict(e, onetCode=other)], ms, rs)  # a no-task code the map does not hold
        b.alias_ledger([e], ms, rs)
        b.alias_ledger([e], ms, rs)
        b.alias_ledger([e, e], ms, rs)
        rc, out, s = b.replay()
        for err in ("ALIAS_BEFORE_DECISION", "ALIAS_NOT_IN_MAP", "ALIAS_DOUBLE", "ALIAS_DUPLICATE"):
            self.assertIn(err, out)
        self.assertEqual(s["aliasCoveredIds"], self.plus(code))

    def test_alias_holds_when_canonical_superseded(self):
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        b.alias_ledger([e], ms, rs)
        rc, out, s = b.replay()
        self.assertEqual(s["aliasCoveredIds"], self.plus(code))
        n_lean = s["v1_leanCertified"]["covered"]
        b.certify_lean(canon, "b" * 64, supersedes={"file": led, "payloadSha256": "a" * 64, "reason": "corrected"})
        rc, out, s = b.replay()
        self.assertEqual(rc, 0, out)
        self.assertIn(canon, s["leanCertifiedIds"])
        self.assertEqual(s["aliasCoveredIds"], self.plus(code))  # canonicalLedger is an audit field, not a pin
        self.assertEqual(s["v1_leanCertified"]["covered"], n_lean)
        self.assertNotIn(code, b.queue())

    def test_alias_drops_when_canonical_certified_nowhere(self):
        b = self.b
        code = b.pick()
        c, led = b.depth_canonical(admitted=True)
        e = {"onetCode": code, "canonicalOnetCode": c, "canonicalLedger": led}
        ms = b.write_map([e])
        b.alias_ledger([e], ms, b.write_review(ms))
        rc, out, s = b.replay()
        self.assertEqual((rc, code in s["aliasCoveredIds"]), (0, True), out)
        b.add_ledger({"workerName": "Claude", "timestampUtc": TS, "reversed": [{"id": c}]})
        rc, out, s = b.replay()
        self.assertEqual(rc, 0, out)
        self.assertNotIn(c, s["depthCertifiedIds"] + s["leanCertifiedIds"])
        self.assertNotIn(code, s["aliasCoveredIds"])
        self.assertTrue(set(s["aliasCoveredIds"]) <= set(b.base["aliasCoveredIds"]))
        self.assertEqual(code in b.queue(), code in b.base_queue)

    def test_own_certificate_history_wins(self):
        """M5: once a code holds its own depth certificate, an alias never counts for it again, even after the
        certificate is reversed; a new alias for it is refused."""
        b = self.b
        code, canon, led, e, ms, rs = b.standard()
        b.alias_ledger([e], ms, rs)
        adm = {"id": code, "title": "T", "lane": "TEST", "authorWorker": "ChatGPT", "authorBatch": "TEST-B1",
               "keys": {"independentReview": {"worker": "Antigravity", "result": "PASS"}}}
        dc = {"id": code, "authorWorker": "ChatGPT", "authorBatch": "TEST-B1", "depthCheck": "DEPTH_OK",
              "keys": {"depthReview": {"worker": "Antigravity", "result": "PASS"}}}
        b.add_ledger({"workerName": "Claude", "timestampUtc": TS, "admitted": [adm], "depthCertified": [dc]})
        rc, out, s = b.replay()
        self.assertEqual(rc, 0, out)
        self.assertIn(code, s["depthCertifiedIds"])
        self.assertNotIn(code, s["aliasCoveredIds"])
        b.add_ledger({"workerName": "Claude", "timestampUtc": TS, "reversed": [{"id": code}]})
        rc, out, s = b.replay()
        self.assertEqual(rc, 0, out)
        self.assertNotIn(code, s["depthCertifiedIds"] + s["aliasCoveredIds"])
        b.alias_ledger([e], ms, rs)
        rc, out, s = b.replay()
        self.assertIn("ALIAS_ALREADY_CERTIFIED", out)
        self.assertNotIn(code, s["aliasCoveredIds"])

    def test_recorded_map_validator_runs(self):
        b = self.b
        rc, out = b.run("tools/onet_notask.py", "--check")
        self.assertEqual(rc, 0, out)
        rc, out = b.run("tools/allother_alias_check.py", "--recorded")
        self.assertEqual(rc, 0, out)
        self.assertIn("ALIAS_RECORDED_OK", out)


class TestLcD66WithAliasRecorded(TestLcD66):
    """The same cases with one alias already recorded in the sandbox before each case."""
    PRE_ALIAS = True

    def test_recorded_map_validator_runs(self):
        # The synthetic PRE map is not a full LC-D66a map, so recorded mode must find and flag it.
        rc, out = self.b.run("tools/allother_alias_check.py", "--recorded")
        self.assertEqual(rc, 1, out)
        self.assertIn("CL-ONET-ALLOTHER-ALIASES-PRE-r1.json", out)


if __name__ == "__main__":
    unittest.main()
