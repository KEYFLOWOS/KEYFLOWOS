"""LC-D63 tests: consistency-pass corrections must name an item and stay inside scope/CL-CORRECTION-D63-CONSISTENCY-r1.json."""
import json, os, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lane_check as L  # noqa: E402


def payload(**kw):
    f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    json.dump(kw, f)
    f.close()
    return f.name


class TestLcD63(unittest.TestCase):
    def setUp(self):
        self.a = L.load()
        self.cert = L.certified_ids()
        self.occ = sorted(self.cert)[0]

    def test_decision_recorded(self):
        d = json.load(open(os.path.join(ROOT, "decisions", "CL-OWNER-DECISION-20261217-D63-r1.json")))
        self.assertEqual(d["alias"], "LC-D63")
        self.assertEqual([a["verbatim"] for a in d["ownerAnswers"]],
                         ["Proceed as recommended", "Yes, use recommendations", "Yes, that split"])

    def test_names_no_item(self):
        p = payload(occupationId=self.occ, revision={"reason": "LC-D63 consistency"})
        out = L.check_payload(self.a, p, self.cert)
        self.assertTrue(out and out[0].startswith(("LC_D63_NAMES_NO_ITEM", "LC_D63_NO_SCOPE")))

    def test_scope(self):
        if not os.path.exists(L.D63):
            self.skipTest("scope not written yet")
        sc = json.load(open(L.D63))
        self.assertEqual(sc["ownerDecision"], "LC-D63")
        ids = [o["id"] for o in sc["occupations"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(set(ids) <= self.cert)
        outside = sorted(self.cert - set(ids))
        if outside:
            item = sorted(sc["items"])[0]
            p = payload(occupationId=outside[0], revision={"reason": f"LC-D63 item ({item})"})
            self.assertTrue(L.check_payload(self.a, p, self.cert)[0].startswith("LC_D63_NOT_IN_SCOPE"))
            p = payload(occupationId=ids[0], revision={"reason": f"LC-D63 item ({item})"})
            self.assertEqual(L.check_payload(self.a, p, self.cert), [])


if __name__ == "__main__":
    unittest.main()


def test_d63_r2_supersedes_r1():
    import json, os
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    r1 = json.load(open(os.path.join(root, "scope", "CL-CORRECTION-D63-CONSISTENCY-r1.json")))
    r2 = json.load(open(os.path.join(root, "scope", "CL-CORRECTION-D63-CONSISTENCY-r2.json")))
    assert r2["revision"]["r"] == 2
    ids1 = {o["id"] for o in r1["occupations"]}
    ids2 = {o["id"] for o in r2["occupations"]}
    assert ids1 <= ids2 and len(ids2) > len(ids1)
    import tools.lane_check as lc
    assert lc.D63 == lc.D63_REVS[-1] and not lc.D63.endswith("-r1.json")
