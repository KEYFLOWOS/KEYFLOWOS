"""LC-D58 tests: the lane split holds and tools/lane_check.py refuses work outside Claude's lane."""
import copy, json, os, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lane_check as L  # noqa: E402


def payload(**kw):
    f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    json.dump(kw, f)
    f.close()
    return f.name


class TestLcD58(unittest.TestCase):
    def setUp(self):
        self.a = L.load()

    def test_allocation_sound(self):
        self.assertEqual(L.check_alloc(self.a), [])
        dec = json.load(open(os.path.join(ROOT, self.a["decisionFile"])))
        self.assertEqual(dec["alias"], "LC-D58")

    def test_overlap_and_gap_refused(self):
        b = copy.deepcopy(self.a)
        b["correctionItems"]["Claude"].append("a")
        self.assertTrue(any(x.startswith("CORRECTION_OVERLAP") for x in L.check_alloc(b)))
        b = copy.deepcopy(self.a)
        b["correctionItems"]["Claude"].remove("h")
        self.assertTrue(any(x.startswith("CORRECTION_NOT_COVERED") for x in L.check_alloc(b)))

    def test_excluded_code_refused(self):
        b = copy.deepcopy(self.a)
        b["newDossiers"]["Claude"]["heldTierA"].append("41-2012.00")
        self.assertTrue(any(x.startswith("EXCLUDED_V1") for x in L.check_alloc(b)))

    def test_payloads(self):
        cert = {"x"}
        self.assertEqual(L.check_payload(self.a, payload(occupationId="13-1041.04"), cert), [])
        self.assertTrue(L.check_payload(self.a, payload(occupationId="11-9021.00"), cert))
        ok = payload(occupationId="x", revision={"reason": "LC-D55c item (j) material-estimate partial"})
        self.assertEqual(L.check_payload(self.a, ok, cert), [])
        self.assertTrue(L.check_payload(self.a, payload(occupationId="x", revision={"reason": "LC-D55c item (a)"}), cert))
        self.assertTrue(L.check_payload(self.a, payload(occupationId="x", revision={"reason": "sweep"}), cert))

    def test_review_r2_of_new_dossier(self):
        # A review r2 of a not-yet-certified dossier is still a new dossier: the code rule applies, no item needed.
        r2 = payload(occupationId="47-2021.00", revision={"of": "L172", "r": 2, "reason": "review minors"})
        self.assertEqual(L.check_payload(self.a, r2, set()), [])
        off = payload(occupationId="11-9021.00", revision={"of": "L999", "r": 2, "reason": "review minors"})
        self.assertTrue(L.check_payload(self.a, off, set()))


if __name__ == "__main__":
    unittest.main()
