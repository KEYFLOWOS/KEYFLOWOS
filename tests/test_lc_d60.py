"""LC-D60 tests: tier B before tier C in Claude's lane; the queue counts only certified dossiers."""
import copy, json, os, sys, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lane_check as L  # noqa: E402
import lean_queue as Q  # noqa: E402


class TestLcD60(unittest.TestCase):
    def setUp(self):
        self.done, self.a, self.excl, self.rows = Q.load()

    def test_queue_check_ok(self):
        self.assertEqual(Q.check(self.done, self.a, self.excl, self.rows), [])

    def test_tier_b_before_c(self):
        nd = self.a["newDossiers"]["Claude"]
        self.assertEqual(nd["order"][:3], ["heldTierA", "tierB", "tierC"])  # LC-D65 appends tierCAll after tierC
        q = Q.queue(set(), self.a)
        self.assertLess(q.index(nd["tierB"][0]), q.index(nd["tierC"][0]))

    def test_certified_codes_leave_queue(self):
        b0 = self.a["newDossiers"]["Claude"]["tierB"][0]
        self.assertNotIn(b0, Q.queue({b0}, self.a))

    def test_orphan_tier_b_is_caught(self):
        b = copy.deepcopy(self.a)
        gone = b["newDossiers"]["Claude"]["tierB"].pop(0)
        if gone not in self.done:
            self.assertIn(f"UNASSIGNED_UNCERTIFIED {gone}", Q.check(self.done, b, self.excl, self.rows))

    def test_lane_check_knows_tier_b(self):
        self.assertEqual(L.check_alloc(self.a), [])
        b = copy.deepcopy(self.a)
        b["newDossiers"]["Claude"]["tierB"].append(b["newDossiers"]["Claude"]["tierC"][0])
        self.assertTrue(L.check_alloc(b))


if __name__ == "__main__":
    unittest.main()
