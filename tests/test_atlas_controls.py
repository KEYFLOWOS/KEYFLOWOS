import json
import os
import tempfile
import unittest

from tools import audit_sampler, depth_check, lean_check, orphan_check


class TestAtlasControls(unittest.TestCase):
    def test_audit_sampler_is_deterministic_and_risk_tiered(self):
        a1 = audit_sampler.should_secondary_audit("29-1071.00", relevance_tier="B")
        a2 = audit_sampler.should_secondary_audit("29-1071.00", relevance_tier="B")
        self.assertEqual(a1, a2)
        self.assertEqual(a1["riskTier"], "HIGH")
        self.assertEqual(a1["sampleRatePct"], 20)

        med = audit_sampler.should_secondary_audit("43-4051.00", relevance_tier="B")
        self.assertEqual(med["riskTier"], "MEDIUM")
        self.assertEqual(med["sampleRatePct"], 10)

        std = audit_sampler.should_secondary_audit("43-4051.00", relevance_tier="C")
        self.assertEqual(std["riskTier"], "STANDARD")
        self.assertEqual(std["sampleRatePct"], 5)

    def test_audit_sampler_prune_preserves_monotonic_fencing(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "BATCH-LOCKS.json")
            doc = {
                "schema": "peopleworks.atlas.batch-locks.v1",
                "locks": {
                    "D110": {
                        "holder": "live",
                        "session": "s1",
                        "sinceUtc": "2026-12-10T10:00:00Z",
                        "expiresUtc": "2026-12-10T12:00:00Z",
                        "token": 3,
                    },
                    "D111": {
                        "holder": "live",
                        "session": "s2",
                        "sinceUtc": "2026-12-12T10:00:00Z",
                        "expiresUtc": "2026-12-12T16:00:00Z",
                        "token": 2,
                    },
                },
                "fencing": {"D110": 3, "D111": 2},
            }
            with open(p, "w", encoding="utf-8") as fh:
                json.dump(doc, fh)
            pruned = audit_sampler.prune_expired_locks(p, at_utc="2026-12-12T11:00:00Z")
            self.assertEqual(pruned, ["D110"])
            after = json.load(open(p, encoding="utf-8"))
            self.assertNotIn("D110", after["locks"])
            self.assertIn("D111", after["locks"])
            self.assertEqual(after["fencing"]["D110"], 3)

    def test_lean_check_mechanism_ladder_and_cutoff(self):
        # Pre-cutoff L150 without mechanism remains valid (non-breaking for active batches)
        self.assertEqual(
            lean_check.check_lean_mechanisms({"batch": "L150", "coreDuties": [{"id": "1"}]}),
            [],
        )
        # Post-cutoff L165+ requires mechanism
        errs = lean_check.check_lean_mechanisms({"batch": "L165", "coreDuties": [{"id": "1"}]})
        self.assertTrue(any("missing mechanism" in e for e in errs))
        # Valid M01 passes; M11 requires llmJustification >= 15 chars
        self.assertEqual(
            lean_check.check_lean_mechanisms({"batch": "L165", "coreDuties": [{"id": "1", "mechanism": "M01"}]}),
            [],
        )
        m11_bad = lean_check.check_lean_mechanisms(
            {"batch": "L165", "coreDuties": [{"id": "1", "mechanism": "M11", "llmJustification": "too short"}]}
        )
        self.assertTrue(any("llmJustification" in e for e in m11_bad))
        m11_ok = lean_check.check_lean_mechanisms(
            {
                "batch": "L165",
                "coreDuties": [
                    {
                        "id": "1",
                        "mechanism": "M11",
                        "llmJustification": "Open-ended narrative drafting cannot be solved by M01-M10 templates.",
                    }
                ],
            }
        )
        self.assertEqual(m11_ok, [])

    def test_depth_check_mechanism_ladder(self):
        self.assertEqual(depth_check.check_mechanisms([{"id": "op1", "mechanism": "MECH:M05"}], "11-1011.00", require=True), [])
        bad = depth_check.check_mechanisms([{"id": "op1", "mechanism": "M11"}], "11-1011.00", require=True)
        self.assertTrue(any("D16_UNJUSTIFIED_M11" in e for e in bad))

    def test_orphan_check_passes_on_live_repo(self):
        rep = orphan_check.check_orphans()
        self.assertEqual(rep["errors"], [], f"Unexpected orphan_check errors: {rep['errors']}")
        self.assertTrue(rep["statePresent"])


if __name__ == "__main__":
    unittest.main()
