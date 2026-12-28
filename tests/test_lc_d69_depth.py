"""LC-D69b/e/f tests: depth stays open for the Claude lane for the 14 codes pinned in scope/CL-DEPTH-REOPEN-D69-r1.json
(batches D307-D313, 2 codes each, every LC-D69d sector covered; the list approved live, LC-D69e); the 9 codes without
breadth are admitted only in their own batch, with their depth entry in the same ledger, and nowhere else (LC-D69f,
LC_D69F_*), as LC-D68f did for D301-D306.

Hermetic from the start: each case copies the branch into a temp dir, drops every ledger that records a D69 scope batch
(d69_batch_ledger, judged as the gate judges it), so the sandbox starts from the pre-D69 state whether or not D307+
ledgers have landed, installs a stand-in decision file if the branch does not carry one yet, records a synthetic ledger
and replays with tools/atlas_state.py. Assertions are relative to the sandbox's own starting state."""
import hashlib, json, os, shutil, subprocess, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import atlas_state  # noqa: E402
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import d69_prefix  # noqa: E402  (LC-D72: sandbox prefix pin)

TS = "2026-12-24T12:00:00Z"           # after LC-D69b
TS_BETWEEN = "2026-12-23T01:00:00Z"   # after LC-D68a, before LC-D69b
SCOPE = os.path.join("scope", "CL-DEPTH-REOPEN-D69-r1.json")
DECISION = os.path.join("decisions", "CL-OWNER-DECISION-20261223-D69-r1.json")
SECTORS = ["Med Domain", "CHS (Caribbean Hearing Solutions)", "Continental HVAC", "Warehouse", "Security",
           "Medicine, doctor and dental offices", "Finance", "Software", "AI", "Tech"]


def load(p):
    with open(p) as f:
        return json.load(f)


def d69_batch_ledger(d):
    """True if every entry of a real ledger is an entry of an LC-D69b scope batch in a ledger dated from LC-D69b."""
    sc = atlas_state.lc_d69_scope()
    if not sc or str(d.get("timestampUtc") or "") < atlas_state.LC_D69_FROM:
        return False
    entries = (d.get("admitted") or []) + (d.get("depthCertified") or [])
    if not entries or d.get("reversals") or d.get("reversed"):
        return False
    return all(atlas_state.lc_d68_batch(sc, str(x.get("authorBatch") or "")) for x in entries)


class Box:
    def __init__(self):
        self.d = tempfile.mkdtemp(prefix="lcd69-")
        for sub in ("tools", "ledgers", "state", "scope", "reviews", "decisions", "research"):
            if os.path.isdir(os.path.join(ROOT, sub)):
                shutil.copytree(os.path.join(ROOT, sub), os.path.join(self.d, sub), symlinks=True)
        if not os.path.exists(self.p(DECISION)):
            with open(self.p(DECISION), "w") as f:
                json.dump({"schema": "peopleworks.atlas.owner-decision.v1", "alias": "LC-D69",
                           "decisionId": "CL-OWNER-DECISION-20261223-D69-r1", "timestampUtc": atlas_state.LC_D69_FROM,
                           "decisions": {"LC-D69b": "test stand-in"}}, f)
        m = load(self.p("ledgers", "MANIFEST.json"))
        m["order"] = [e for e in m["order"] if not d69_batch_ledger(load(self.p("ledgers", e["file"])))]
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            json.dump(m, f, indent=1)
        d69_prefix.repin_d72(self.d)  # LC-D72: the rewound sandbox is its own pre-D72 history
        self.n = 900
        rc, out, self.base = self.replay()
        assert rc == 0, out

    def close(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def p(self, *a):
        return os.path.join(self.d, *a)

    def replay(self):
        r = subprocess.run([sys.executable, "tools/atlas_state.py"], cwd=self.d, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr, load(self.p("state", "ATLAS-STATE.json"))

    def record(self, entries, admitted=(), ts=TS, worker="Claude", recorder="S-recorder"):
        self.n += 1
        name = f"CL-ADMIT-TEST-A{self.n}-r1.json"
        b = (json.dumps({"workerName": worker, "timestampUtc": ts, "recorderSession": recorder,
                         "admitted": list(admitted), "depthCertified": list(entries)}, indent=1) + "\n").encode()
        with open(self.p("ledgers", name), "wb") as f:
            f.write(b)
        m = load(self.p("ledgers", "MANIFEST.json"))
        m["order"].append({"file": name, "sha256": hashlib.sha256(b).hexdigest(), "driveId": "TEST"})
        with open(self.p("ledgers", "MANIFEST.json"), "w") as f:
            json.dump(m, f, indent=1)
        if str(json.loads(b).get("timestampUtc") or "") < atlas_state.LC_D72_FROM:
            d69_prefix.repin_d72(self.d)  # LC-D72: a ledger dated before LC-D72 is pre-D72 history (LC-D69 rules unchanged)
        return self.replay()


def rec(i, batch, **over):
    """A complete LC-D36 Claude-lane depth (or breadth) entry; over replaces fields."""
    x = {"id": i, "title": "T", "authorWorker": "Claude", "program": "LC-D36", "depthCheck": "DEPTH_OK",
         "authorSession": "S-author", "authorBatch": batch, "authorPayloadSha256": "e" * 64,
         "attackAudit": {"file": "AUDIT.json", "sha256": "a" * 64, "auditorSession": "S-attack", "auditorModel": "claude-sonnet-5-5"},
         "keys": {"depthReviews": [{"session": "S-rev1", "model": "claude-opus-5-5", "result": "PASS", "file": "R1.json", "sha256": "b" * 64},
                                   {"session": "S-rev2", "model": "claude-sonnet-5-5", "result": "PASS", "file": "R2.json", "sha256": "c" * 64}]}}
    x.update(over)
    return x


def errs(out, key):
    return [l for l in out.splitlines() if l.startswith("ERROR " + key)]


class ScopeFile(unittest.TestCase):
    def test_pinned_and_shaped(self):
        sc = atlas_state.lc_d69_scope()
        self.assertIsNotNone(sc, "scope file missing or differs from LC_D69_SCOPE_SHA256")
        self.assertEqual((sc["ownerDecision"], sc["lane"], sc["program"]), ("LC-D69b", "Claude", "LC-D36"))
        self.assertEqual((sc["ownerApproval"]["list"], sc["ownerApproval"]["breadthAdmissions"], sc["breadthDecision"]),
                         ("LC-D69e", "LC-D69f", "LC-D69f"))
        self.assertEqual(sc["decisionTimestampUtc"], atlas_state.LC_D69_FROM)
        codes = [c["onetCode"] for b in sc["batches"] for c in b["codes"]]
        self.assertEqual((len(codes), len(set(codes)), sc["codeCount"]), (14, 14, 14))
        self.assertEqual([b["batch"] for b in sc["batches"]], [f"D{n}" for n in range(307, 314)])
        self.assertTrue(all(len(b["codes"]) == 2 for b in sc["batches"]))
        d68 = {c["onetCode"] for b in atlas_state.lc_d68_scope()["batches"] for c in b["codes"]}
        self.assertFalse(set(codes) & d68, "a D68 code listed again")

    def test_every_owner_sector_has_a_code(self):
        sc = atlas_state.lc_d69_scope()
        have = {s for b in sc["batches"] for c in b["codes"] for s in c["sectors"]}
        self.assertEqual(sorted(set(SECTORS) - have), [])

    def test_no_excluded_or_already_certified_code(self):
        sc = atlas_state.lc_d69_scope()
        excl = atlas_state.v1_exclusions()
        box = Box()
        try:
            dep = set(box.base["depthCertifiedIds"])
            adm = set(box.base["admittedIds"]) | set(load(box.p("ledgers", "MANIFEST.json"))["baseline"]["ids"]["canonical"])
        finally:
            box.close()
        for b in sc["batches"]:
            for c in b["codes"]:
                self.assertNotIn(c["onetCode"], excl)
                self.assertNotIn(c["onetCode"], dep)
                # breadthAdmit exactly when the pre-D69 state has no breadth entry
                self.assertEqual(bool(c.get("breadthAdmit")), c["onetCode"] not in adm, c["onetCode"])
        self.assertEqual(sorted(e["onetCode"] for e in sc["breadthAdmissions"]),
                         sorted(c["onetCode"] for b in sc["batches"] for c in b["codes"] if c.get("breadthAdmit")))
        self.assertTrue(all(e["reversedIn"] is None for e in sc["breadthAdmissions"]))


class Gate(unittest.TestCase):
    def setUp(self):
        self.box = Box()

    def tearDown(self):
        self.box.close()

    def refused(self, key, entries, admitted=(), **kw):
        rc, out, s = self.box.record(entries, admitted, **kw)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, key), out)
        self.assertEqual(s["v1_depthCertified"]["covered"], self.box.base["v1_depthCertified"]["covered"])
        return out, s

    def test_baseline_code_certified(self):
        rc, out, s = self.box.record([rec("11-3071.00", "CL-ONET-20261224-D310-r1")])
        self.assertEqual(rc, 0, out)
        self.assertIn("11-3071.00", s["depthCertifiedIds"])
        self.assertEqual(s["v1_depthCertified"]["covered"], self.box.base["v1_depthCertified"]["covered"] + 1)

    def test_admitted_code_certified(self):
        rc, out, s = self.box.record([rec("15-2051.00", "CL-ONET-20261224-D312-r1")])
        self.assertEqual(rc, 0, out)
        self.assertIn("15-2051.00", s["depthCertifiedIds"])

    def test_breadth_and_depth_together(self):
        b = "CL-ONET-20261224-D307-r1"
        rc, out, s = self.box.record([rec("49-9062.00", b), rec("29-1181.00", b)], [rec("49-9062.00", b), rec("29-1181.00", b)])
        self.assertEqual(rc, 0, out)
        self.assertEqual(s["v1"]["covered"], self.box.base["v1"]["covered"] + 2)
        self.assertEqual(s["v1_depthCertified"]["covered"], self.box.base["v1_depthCertified"]["covered"] + 2)

    def test_not_admitted_code_needs_breadth(self):
        self.refused("DEPTH_OF_UNADMITTED", [rec("49-9062.00", "CL-ONET-20261224-D307-r1")])

    def test_code_in_other_batch(self):
        self.refused("LC_D69_NOT_IN_SCOPE", [rec("11-3071.00", "CL-ONET-20261224-D311-r1")])

    def test_code_outside_scope(self):
        self.refused("LC_D69_NOT_IN_SCOPE", [rec("15-1253.00", "CL-ONET-20261224-D312-r1")])

    def test_before_decision(self):
        self.refused("LC_D69_BEFORE_DECISION", [rec("11-3071.00", "CL-ONET-20261223-D310-r1")], ts=TS_BETWEEN)

    def test_decision_missing(self):
        os.remove(self.box.p(DECISION))
        self.refused("LC_D69_DECISION_MISSING", [rec("11-3071.00", "CL-ONET-20261224-D310-r1")])

    def test_scope_altered(self):
        with open(self.box.p(SCOPE), "a") as f:
            f.write(" ")
        self.refused("LC_D69_SCOPE_ALTERED", [rec("11-3071.00", "CL-ONET-20261224-D310-r1")])

    def test_non_claude_model(self):
        x = rec("11-3071.00", "CL-ONET-20261224-D310-r1")
        x["keys"]["depthReviews"][1]["model"] = "gpt-5"
        self.refused("LC_D69_LANE", [x])

    def test_non_claude_recorder(self):
        self.refused("LC_D69_LANE", [rec("11-3071.00", "CL-ONET-20261224-D310-r1")], worker="Antigravity")

    def test_d314_stays_closed(self):
        self.refused("LC_D52_DEPTH_CLOSED", [rec("11-3071.00", "CL-ONET-20261224-D314-r1")])

    def test_lc_d36_checks_still_apply(self):
        x = rec("11-3071.00", "CL-ONET-20261224-D310-r1")
        x["keys"]["depthReviews"][1]["model"] = "claude-opus-5-5"
        self.refused("LC_D36_SAME_MODEL", [x])


class Breadth(unittest.TestCase):
    def setUp(self):
        self.box = Box()

    def tearDown(self):
        self.box.close()

    def refused(self, key, entries, admitted):
        rc, out, s = self.box.record(entries, admitted)
        self.assertNotEqual(rc, 0, out)
        self.assertTrue(errs(out, key), out)

    def test_breadth_without_depth(self):
        self.refused("LC_D69F_BREADTH_WITHOUT_DEPTH", [], [rec("43-3071.00", "CL-ONET-20261224-D311-r1")])

    def test_breadth_of_baseline_code(self):
        b = "CL-ONET-20261224-D311-r1"
        self.refused("LC_D69F_NOT_BREADTH", [rec("11-3013.01", b)], [rec("11-3013.01", b)])

    def test_never_reversed_carries_no_readmission(self):
        b = "CL-ONET-20261224-D311-r1"
        x = rec("43-3071.00", b, readmission={"reversedIn": "CG-REVERSAL-20261209-A009-r1", "authority": "LC-D69f"})
        self.refused("LC_D69F_READMISSION", [rec("43-3071.00", b)], [x])

    def test_all_nine_in_their_batches(self):
        sc = atlas_state.lc_d69_scope()
        dep, adm = [], []
        for bt in sc["batches"]:
            b = f"CL-ONET-20261224-{bt['batch']}-r1"
            for c in bt["codes"]:
                if c.get("breadthAdmit"):
                    dep.append(rec(c["onetCode"], b))
                    adm.append(rec(c["onetCode"], b))
        self.assertEqual(len(adm), 9)
        rc, out, s = self.box.record(dep, adm)
        self.assertEqual(rc, 0, out)
        self.assertEqual(s["v1"]["covered"], self.box.base["v1"]["covered"] + 9)
        self.assertEqual(s["v1_depthCertified"]["covered"], self.box.base["v1_depthCertified"]["covered"] + 9)

    def test_breadth_in_another_d69_batch(self):
        b = "CL-ONET-20261224-D309-r1"   # 43-3071.00 is listed under D311
        self.refused("LC_D69F_NOT_BREADTH", [rec("43-3071.00", b)], [rec("43-3071.00", b)])

    def test_breadth_of_listed_code_without_flag(self):
        b = "CL-ONET-20261224-D310-r1"   # 11-3071.00 is listed under D310 but already has breadth
        self.refused("LC_D69F_NOT_BREADTH", [rec("11-3071.00", b)], [rec("11-3071.00", b)])

    def test_breadth_in_a_d68_batch(self):
        b = "CL-ONET-20261224-D301-r1"
        self.refused("LC_D69F_OUTSIDE_BATCH", [rec("43-3071.00", b)], [rec("43-3071.00", b)])

    def test_ordinary_admission_outside_batch(self):
        x = {"id": "43-3071.00", "authorWorker": "Antigravity", "authorBatch": "AG-ONET-20261224-B901-r1",
             "keys": {"independentReview": {"worker": "ChatGPT"}}}
        self.refused("LC_D69F_OUTSIDE_BATCH", [], [x])

    def test_other_codes_untouched_outside_batch(self):
        x = {"id": "PW-DISC-9a5ddf451d364207", "authorWorker": "Antigravity", "authorBatch": "AG-GLOBAL-20261224-B901-r1",
             "keys": {"independentReview": {"worker": "ChatGPT"}}}
        rc, out, s = self.box.record([], [x], worker="ChatGPT")
        self.assertFalse(errs(out, "LC_D69F_OUTSIDE_BATCH"), out)

    def test_non_lc_d36_breadth_refused(self):
        b = "CL-ONET-20261224-D311-r1"
        x = rec("43-3071.00", b, program=None)
        self.refused("LC_D52_DEPTH_CLOSED", [rec("43-3071.00", b)], [x])


if __name__ == "__main__":
    unittest.main()
