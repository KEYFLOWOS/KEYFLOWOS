"""LC-D62 tests: LC-D57 engines count only with a v1 page cited; no unconditional 'under More' claim; LC-D62 corrections stay in scope."""
import json, os, sys, tempfile, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lane_check as L  # noqa: E402


def payload(**kw):
    f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False)
    json.dump(kw, f)
    f.close()
    return f.name


class TestLcD62(unittest.TestCase):
    def setUp(self):
        self.a = L.load()

    def test_scope_files(self):
        more = json.load(open(L.D62_MORE))
        eng = json.load(open(L.D62_ENGINES))
        self.assertEqual(more["ownerDecision"], "LC-D62")
        self.assertEqual(eng["ownerDecision"], "LC-D62")
        ids = [o["id"] for o in more["occupations"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertGreater(len(ids), 0)
        self.assertTrue(set(ids) <= L.certified_ids())

    def test_packet_scope(self):
        pk = json.load(open(os.path.join(ROOT, "scope", "CL-PACKET-D62-IMAGE-UPLOAD-r1.json")))
        self.assertEqual(pk["ownerDecision"], "LC-D62")
        self.assertIn(pk["status"], ("TO_WRITE", "WRITTEN", "REVIEWED"))
        self.assertTrue(any("no product code" in r for r in pk["rules"]))
        if pk["status"] == "REVIEWED":
            self.assertEqual(set(pk["ownerAnswers"]) - {"time"}, {"photos", "heic", "variantPhotos", "oldImages", "deleteWhen", "pre1"})

    def test_more_unconditional_refused(self):
        p = payload(occupationId="13-1041.04", productGapsNote="Projects is deferred by the v1 gate, reachable today under More until NAV-B-HIDE lands.")
        self.assertTrue(any(x.startswith("LC_D62_MORE_UNCONDITIONAL") for x in L.check_payload(self.a, p, set())))
        ok = payload(occupationId="13-1041.04", productGapsNote="deferred by the v1 gate; under More only when its dormant flag is on or the business already used the module.")
        self.assertFalse(any(x.startswith("LC_D62") for x in L.check_payload(self.a, ok, set())))

    def test_engine_needs_v1_page(self):
        bad = payload(occupationId="13-1041.04", productGaps=[{"duty": "1", "status": "partial", "why": "packages/shared/src/capabilities/recall-cadence.ts:10"}])
        self.assertTrue(any(x.startswith("LC_D62_ENGINE_WITHOUT_V1_PAGE") for x in L.check_payload(self.a, bad, set())))
        good = payload(occupationId="13-1041.04", productGaps=[{"duty": "1", "status": "partial", "why": "packages/shared/src/capabilities/recall-cadence.ts:10 via apps/web/src/app/app/settings/compliance/page.tsx:1"}])
        self.assertFalse(any(x.startswith("LC_D62") for x in L.check_payload(self.a, good, set())))
        missing = payload(occupationId="13-1041.04", productGaps=[{"duty": "1", "status": "missing", "why": "packages/shared/src/capabilities/recall-cadence.ts:10"}])
        self.assertFalse(any(x.startswith("LC_D62") for x in L.check_payload(self.a, missing, set())))

    def test_correction_scope(self):
        occ = json.load(open(L.D62_MORE))["occupations"][0]["id"]
        p = payload(occupationId=occ, revision={"reason": "LC-D62c: More wording"})
        self.assertEqual(L.check_payload(self.a, p, {occ}), [])
        out = sorted(L.certified_ids() - L.scope_ids(L.D62_MORE) - L.scope_ids(L.D62_ENGINES) - L.d61_ids())[0]
        q = payload(occupationId=out, revision={"reason": "LC-D62a: engine re-check"})
        self.assertTrue(any(x.startswith("LC_D62_NOT_IN_SCOPE") for x in L.check_payload(self.a, q, {out})))


if __name__ == "__main__":
    unittest.main()
