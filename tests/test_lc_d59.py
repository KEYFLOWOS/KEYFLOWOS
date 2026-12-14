"""LC-D59 verification tests: KEYFLOWOS Forge Option A sequencing, 6-layer pipeline, and constitutional invariants."""
from __future__ import annotations

import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class TestLcD59KeyflowosForge(unittest.TestCase):
    def test_decision_and_forge_architecture_integrity(self) -> None:
        dec = json.loads((ROOT / "decisions/AG-OWNER-DECISION-20261214-D59-r1.json").read_text())
        self.assertEqual(dec["alias"], "LC-D59")
        for sub in ("LC-D59a", "LC-D59b", "LC-D59c", "LC-D59d"):
            self.assertIn(sub, dec["decision"])

        reg = json.loads((ROOT / "scope/KEYFLOWOS-FORGE-ARCHITECTURE.json").read_text())
        self.assertEqual(reg["ownerDecision"], "LC-D59")
        self.assertEqual(reg["strategy"], "OPTION_A_SHARED_ENGINE_MODE_A_THEN_MODE_B")

        # Mode A (Self-Building OS) strictly precedes Mode B (Workspace Software Studio)
        mode_ids = [m["modeId"] for m in sorted(reg["modes"], key=lambda x: x["order"])]
        self.assertEqual(mode_ids, ["MODE_A_SELF_BUILDING_OS", "MODE_B_WORKSPACE_SOFTWARE_STUDIO"])

        # All 6 Forge layers present in strict order with deterministic core guarantees
        layers = reg["layers"]
        self.assertEqual([l["layer"] for l in layers], [1, 2, 3, 4, 5, 6])
        for layer in layers:
            self.assertTrue(layer["deterministicCore"], f"{layer['id']} must retain a deterministic core")
            self.assertTrue(len(layer["enforces"]) >= 3, f"{layer['id']} must enumerate enforced guards")

        # Non-negotiable constitutional invariants
        inv = reg["invariants"]
        self.assertTrue(inv["humanOnlyProductionDeploy"])
        self.assertFalse(inv["allowTenantHardcoding"])
        self.assertTrue(inv["requireNegativeControlTests"])
        self.assertTrue(inv["requireBudgetCap"])
        self.assertFalse(inv["allowUnverifiedPromotion"])


if __name__ == "__main__":
    unittest.main()
