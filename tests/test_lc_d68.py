"""LC-D68b tests: a paired name counts as covered when its O*NET code is breadth-admitted (old rule), lean-certified
(LC-D52a) or LC-D66a alias-covered; each name once, nothing else moves."""
import json, os, sys, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import atlas_state as A  # noqa: E402

DECISION = os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261222-D68-r1.json")
REG = json.load(open(os.path.join(ROOT, "scope", "CL-SCOPE-20261208-V2-r1.json")))["pairedNameRegister"]["entries"]
STATE = A.build()


def old_rule(admitted):
    return sorted(e["id"] for e in REG if e["status"] == "COVERED_VIA_ADMITTED_CANONICAL" or e["onetCode"] in admitted)


class TestLcD68(unittest.TestCase):
    def setUp(self):
        self.admitted = set(STATE["admittedIds"])
        self.lean = set(STATE["leanCertifiedIds"])
        self.alias = set(STATE["aliasCoveredIds"])
        # a pending name whose code is neither admitted, lean- nor alias-covered in the synthetic cases below
        self.pending = next(e for e in REG if e["status"] != "COVERED_VIA_ADMITTED_CANONICAL"
                            and e["onetCode"] not in self.admitted)
        self.code = self.pending["onetCode"]
        self.same_code = sorted(e["id"] for e in REG if e["onetCode"] == self.code)

    def test_decision_recorded(self):
        d = json.load(open(DECISION))
        self.assertEqual(d["alias"], "LC-D68")
        self.assertIn("lean certification", d["decisions"]["LC-D68b"])
        enf = json.load(open(os.path.join(ROOT, "decisions", "ENFORCEMENT.json")))["entries"]
        e = enf["CL-OWNER-DECISION-20261222-D68-r1"]
        self.assertIn("tools/atlas_state.py", e["enforcedBy"])
        self.assertIn("tests/test_lc_d68.py", e["enforcedBy"])

    def test_count_rises_by_expected_amount(self):
        old = old_rule(self.admitted)
        expected = [e["id"] for e in REG if e["id"] not in old and (e["onetCode"] in self.lean or e["onetCode"] in self.alias)]
        v2 = STATE["v2_withPairedNames"]
        self.assertEqual(v2["pairedNamesCovered"], len(old) + len(expected))
        self.assertEqual(v2["covered"], STATE["v1"]["covered"] + len(old) + len(expected))
        self.assertEqual(v2["pairedNamesPending"], len(REG) - v2["pairedNamesCovered"])
        by = STATE["pairedNamesCoveredIdsBySource"]
        self.assertEqual(by["byBreadth"], old)
        self.assertEqual(sorted(by["byLean"] + by["byAlias"]), sorted(expected))
        self.assertEqual(v2["pairedNamesCoveredBy"], {k: len(v) for k, v in by.items()})
        self.assertEqual(STATE["pairedNamesCoveredIds"], sorted(old + expected))

    def test_lean_only_counts(self):
        _, cov, by = A.paired(set(), {self.code}, set())
        self.assertIn(self.pending["id"], cov)
        self.assertEqual(by["byLean"], self.same_code)

    def test_alias_counts(self):
        _, cov, by = A.paired(set(), set(), {self.code})
        self.assertIn(self.pending["id"], cov)
        self.assertEqual(by["byAlias"], self.same_code)

    def test_neither_does_not_count(self):
        _, cov, by = A.paired(set(), {"00-0000.00"}, {"00-0000.01"})
        self.assertNotIn(self.pending["id"], cov)
        self.assertEqual(by["byLean"] + by["byAlias"], [])

    def test_no_double_count(self):
        n, cov, by = A.paired({self.code}, {self.code}, {self.code})
        self.assertEqual(len(cov), len(set(cov)))
        self.assertIn(self.pending["id"], by["byBreadth"])
        self.assertEqual(by["byLean"] + by["byAlias"], [])
        _, _, by = A.paired(set(), {self.code}, {self.code})
        self.assertEqual(by["byLean"], self.same_code)  # lean wins over alias, counted once
        self.assertEqual(by["byAlias"], [])
        _, cov, by = A.paired(self.admitted, self.lean, self.alias)
        ids = by["byBreadth"] + by["byLean"] + by["byAlias"]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertLessEqual(len(cov), n)

    def test_own_certificate_wins_over_alias(self):
        # LC-D66a: a code with its own lean history is never an alias; it can only count through byLean.
        alias = {"codes": {self.code: {"canonical": "11-1011.00", "canonicalLedger": "x", "file": "x"}}, "own": {self.code}}
        held = A.alias_holding(alias, {"11-1011.00": "x"}, {})
        self.assertNotIn(self.code, held)
        _, cov, _ = A.paired(set(), set(), held)
        self.assertNotIn(self.pending["id"], cov)

    def test_other_counters_unchanged(self):
        orig = A.paired
        try:
            A.paired = lambda admitted, lean=(), aliased=(): orig(admitted)
            before = A.build()
        finally:
            A.paired = orig
        for k in STATE:
            if k in ("v2_withPairedNames", "pairedNamesCoveredIds", "pairedNamesCoveredIdsBySource"):
                continue
            self.assertEqual(STATE[k], before[k], k)
        self.assertEqual(STATE["v2_withPairedNames"]["denominator"], before["v2_withPairedNames"]["denominator"])
        self.assertGreaterEqual(STATE["v2_withPairedNames"]["covered"], before["v2_withPairedNames"]["covered"])

    def test_deterministic(self):
        self.assertEqual(json.dumps(A.build(), sort_keys=True), json.dumps(STATE, sort_keys=True))


if __name__ == "__main__":
    unittest.main()
