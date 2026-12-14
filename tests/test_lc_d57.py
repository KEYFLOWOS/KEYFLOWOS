"""LC-D57 verification tests: locked pilot priority order, non-PHI boundary law, and reusable capability engine coverage."""
from __future__ import annotations

import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class TestLcD57PilotAndReusableCapabilities(unittest.TestCase):
    def test_decision_and_registry_integrity(self) -> None:
        dec = json.loads((ROOT / "decisions/AG-OWNER-DECISION-20261214-D57-r1.json").read_text())
        self.assertEqual(dec["alias"], "LC-D57")

        reg = json.loads((ROOT / "scope/PILOT-ROLLOUT-AND-CAPABILITIES.json").read_text())
        self.assertEqual(reg["ownerDecision"], "LC-D57")

        waves = reg["pilotWaves"]
        self.assertEqual([w["priority"] for w in waves], [1, 2, 3, 4, 5])

        # Priority 1: Med Domain + Caribbean Hearing Solutions + Non-PHI Clinics
        p1_slugs = [p["slug"] for p in waves[0]["pilots"]]
        self.assertEqual(
            p1_slugs,
            ["med_domain", "caribbean_hearing_solutions", "clinic_ops_non_phi"],
        )
        # Priority 2..4 exact sequence
        self.assertEqual([p["slug"] for p in waves[1]["pilots"]], ["continental_hvac"])
        self.assertEqual([p["slug"] for p in waves[2]["pilots"]], ["hair_by_jill"])
        self.assertEqual([p["slug"] for p in waves[3]["pilots"]], ["caoh"])

        # Strict Non-PHI law on all non-PHI workspaces & valid engine references
        engines = set(reg["reusableEngines"])
        self.assertEqual(len(engines), 6)
        for wave in waves:
            for pilot in wave["pilots"]:
                self.assertFalse(pilot["phiAllowed"], f"{pilot['slug']} must enforce non-PHI boundary")
                for eng in pilot["requiredEngines"]:
                    self.assertIn(eng, engines, f"Unknown reusable engine {eng} referenced by {pilot['slug']}")


if __name__ == "__main__":
    unittest.main()
