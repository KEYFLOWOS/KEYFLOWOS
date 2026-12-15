"""LC-D61 tests: no Claude payload claims a product-image upload; LC-D61 corrections stay inside the listed scope."""
import json, os, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lane_check as L  # noqa: E402


def payload(text_extra="", **kw):
    f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    d = dict(kw)
    if text_extra:
        d["note"] = text_extra
    json.dump(d, f)
    f.close()
    return f.name


class TestLcD61(unittest.TestCase):
    def setUp(self):
        self.a = L.load()
        self.scope = json.load(open(L.D61))

    def test_scope_file(self):
        self.assertEqual(self.scope["ownerDecision"], "LC-D61")
        ids = [o["id"] for o in self.scope["occupations"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertGreater(len(ids), 0)

    def test_claim_refused(self):
        p = payload("v1 uploads include a product image and a business logo", occupationId="13-1041.04")
        self.assertTrue(any(x.startswith("LC_D61_PRODUCT_IMAGE_UPLOAD") for x in L.check_payload(self.a, p, set())))
        ok = payload("a product image is an https link only", occupationId="13-1041.04")
        self.assertEqual(L.check_payload(self.a, ok, set()), [])

    def test_correction_scope(self):
        occ = self.scope["occupations"][0]["id"]
        p = payload(occupationId=occ, revision={"reason": "LC-D61: remove the product-image upload claim"})
        self.assertEqual(L.check_payload(self.a, p, {occ}), [])
        out = sorted(L.certified_ids() - L.d61_ids() - L.scope_ids(L.D62_MORE))[0]  # LC-D62c lets an LC-D61 revision also fix the More wording
        q = payload(occupationId=out, revision={"reason": "LC-D61: remove the claim"})
        self.assertTrue(any(x.startswith("LC_D61_NOT_IN_SCOPE") for x in L.check_payload(self.a, q, {out})))

    def test_list_with_not_a_complete_list_still_caught(self):
        p = payload("v1 uploads include a receipt and a product image (not a complete list)", occupationId="13-1041.04")
        self.assertTrue(L.check_payload(self.a, p, set()))


if __name__ == "__main__":
    unittest.main()
