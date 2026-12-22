"""LC-D66b tests: correction-pass revisions must name a planned item and stay inside scope/CL-CORRECTION-D66B-r<n>.json."""
import json, os, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lane_check as L  # noqa: E402


def payload(**kw):
    f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    json.dump(kw, f)
    f.close()
    return f.name


class TestLcD66b(unittest.TestCase):
    def setUp(self):
        self.a = L.load()
        self.cert = L.certified_ids()
        self.sc = json.load(open(L.D66B))
        b = self.sc["batches"][0]["dossiers"][0]
        self.occ, self.item = b["occupationId"], b["items"][0]

    def test_scope_is_reviewed_plan(self):
        self.assertIn("LC-D66b", self.sc["authority"])
        occs = [d["occupationId"] for b in self.sc["batches"] for d in b["dossiers"]]
        self.assertTrue(set(occs) <= self.cert)

    def check(self, reason, occ=None):
        p = payload(occupationId=occ or self.occ, revision={"reason": reason})
        try:
            return L.check_payload(self.a, p, self.cert)
        finally:
            os.unlink(p)

    def test_ok(self):
        self.assertEqual(self.check(f"LC-D66b item ({self.item}) rating correction"), [])

    def test_names_no_item(self):
        self.assertTrue(self.check("LC-D66b correction")[0].startswith("LC_D66B_NAMES_NO_ITEM"))

    def test_unknown_item(self):
        self.assertTrue(self.check("LC-D66b item (C99)")[0].startswith("LC_D66B_UNKNOWN_ITEM"))

    def test_item_not_planned_for_occupation(self):
        other = next(i["id"] for i in self.sc["items"]
                     if i["id"] not in {x for b in self.sc["batches"] for d in b["dossiers"]
                                        if d["occupationId"] == self.occ for x in d["items"]})
        self.assertTrue(self.check(f"LC-D66b item ({other})")[0].startswith("LC_D66B_ITEM_NOT_PLANNED_FOR"))

    def test_other_item_forms(self):
        self.assertTrue(self.check(f"LC-D66b item ({self.item}) and item (C01)")[0].startswith("LC_D66B_OTHER_ITEM"))
        self.assertTrue(self.check(f"LC-D66b item ({self.item}); LC-D55c item (a)")[0].startswith("LC_D66B_OTHER_ITEM"))

    def test_not_in_scope(self):
        planned = {d["occupationId"] for b in self.sc["batches"] for d in b["dossiers"]}
        occ = next(c for c in sorted(self.cert) if c not in planned)
        self.assertTrue(self.check(f"LC-D66b item ({self.item})", occ)[0].startswith("LC_D66B_NOT_IN_SCOPE"))


if __name__ == "__main__":
    unittest.main()
