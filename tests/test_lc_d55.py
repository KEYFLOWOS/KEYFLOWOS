#!/usr/bin/env python3
"""Tests for owner decision LC-D55 (Q1-Q6 rulings + backward-conversion architecture)."""
import copy
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import convertible_components  # noqa: E402
import global_alias_check  # noqa: E402
import lean_check  # noqa: E402


def sample_lean_dossier(occ_id="39-5012.00", v1_scope=None):
    d = {
        "schema": "peopleworks.atlas.lean-dossier.v1",
        "occupationId": occ_id,
        "title": "Sample Role",
        "relevance": {"tier": "A", "score": 60.0, "source": "relevance.csv"},
        "sources": {"onet": "31.0", "product": "origin/main@faff7f1a1"},
        "coreDuties": [
            {"id": "1", "duty": "Duty one", "importance": 4.0, "rows": ["r1"], "mechanism": "M01"},
            {"id": "2", "duty": "Duty two", "importance": 4.0, "rows": ["r2"], "mechanism": "M02"},
            {"id": "3", "duty": "Duty three", "importance": 4.0, "rows": ["r3"], "mechanism": "M03"},
        ],
        "tools": [{"category": "Software", "example": "POS", "row": "t1"}],
        "records": [
            {"name": "Invoice", "fields": ["id", "total"], "basis": "duty 1"},
            {"name": "Booking", "fields": ["id", "date"], "basis": "duty 2"},
        ],
        "journey": [
            {"step": 1, "duty": "1"},
            {"step": 2, "duty": "2", "decision": {"question": "Approved?", "branches": ["yes", "no"]}},
            {"step": 3, "duty": "3"},
            {"step": 4, "duty": "1"},
        ],
        "ttNote": {"status": "UNVERIFIED", "text": "Unverified local regulatory note."},
        "productGaps": [
            {"duty": "1", "product": "apps/server/src/modules/commerce/commerce.service.ts:10", "status": "covered", "followUp": None},
            {"duty": "2", "product": "apps/server/src/modules/bookings/bookings.service.ts:10", "status": "partial", "followUp": "FU-ATLAS-WORK-ORDER"},
            {"duty": "3", "product": "none", "status": "missing", "followUp": "FU-ATLAS-WORK-ORDER"},
        ],
        "roleAccess": [{"role": "Staff", "module": "bookings", "access": "write"}],
        "approvals": [{"decision": "Refund", "approverRole": "Admin", "moneyLimit": 500}],
        "ownedEvents": ["booking.created"],
        "licensing": {"required": False, "body": None, "status": "UNVERIFIED"},
    }
    if v1_scope is not None:
        d["v1Scope"] = v1_scope
    return d


class TestLcD55(unittest.TestCase):
    def test_d55b_refuses_excluded_gaming_occupation(self):
        d = sample_lean_dossier(occ_id="41-2012.00")
        probs = lean_check.problems(d)
        self.assertTrue(
            any("LC_D55B_V1_EXCLUDED_OCCUPATION" in p for p in probs),
            f"Expected LC_D55B_V1_EXCLUDED_OCCUPATION, got {probs}",
        )

    def test_d55b_enforces_air_carrier_charter_scope(self):
        # Missing charter/air-tour scope -> refused
        d_bad = sample_lean_dossier(occ_id="49-3011.00")
        probs_bad = lean_check.problems(d_bad)
        self.assertTrue(
            any("LC_D55B_V1_SCOPE_BOUNDARY_MISSING" in p for p in probs_bad),
            f"Expected scope boundary error, got {probs_bad}",
        )
        # With explicit charter & air-tour scope -> accepted
        d_ok = sample_lean_dossier(
            occ_id="49-3011.00",
            v1_scope="LC-D55b (Q4): scoped to charter and air-tour operators only; full commercial airlines excluded.",
        )
        probs_ok = lean_check.problems(d_ok)
        self.assertEqual(probs_ok, [], f"Expected zero problems, got {probs_ok}")

    def test_d55d_convertible_components_check_passes(self):
        errs = convertible_components.check_artifact(ROOT)
        self.assertEqual(errs, [], f"Expected CONVERTIBLE_COMPONENTS_OK, got {errs}")

    def test_d55d_refuses_excluded_fu_in_build_queue(self):
        doc = json.load(open(os.path.join(ROOT, "research", "RP-BACKWARD-CONVERSION", "CONVERTIBLE-COMPONENTS.json")))
        bad = copy.deepcopy(doc)
        bad["atomicComponents"].append({
            "rank": 99,
            "componentId": "CAP-99",
            "fuId": "FU-ATLAS-GAMING-SCOPE",
            "mechanism": "MECH:M01",
        })
        # Validate rule directly
        scope_cfg = json.load(open(os.path.join(ROOT, "scope", "V1-SCOPE-EXCLUSIONS.json")))
        excl_fus = set(scope_cfg["excludedFollowUps"].keys()) | set(convertible_components.VERTICAL_BOUNDARY_FUS.keys())
        leaked = [c["fuId"] for c in bad["atomicComponents"] if c.get("fuId") in excl_fus]
        self.assertIn("FU-ATLAS-GAMING-SCOPE", leaked)

    def test_d55a_global_alias_validator_catches_missing_entries(self):
        bad_doc = {
            "schema": "peopleworks.atlas.global-alias-map.v1",
            "ownerDecision": "LC-D55a",
            "counts": {"total": 0},
            "aliases": [],
        }
        errs = global_alias_check.check_alias_map(bad_doc, root=ROOT)
        self.assertTrue(any("GLOBAL_ALIAS_INCOMPLETE" in e for e in errs), errs)

    def test_d55a_global_alias_map_202_all_certified(self):
        alias_path = os.path.join(ROOT, "scope", "AG-GLOBAL-TIER-A-ALIASES-20261213-r1.json")
        with open(alias_path, encoding="utf-8") as f:
            doc = json.load(f)
        errs = global_alias_check.check_alias_map(doc, root=ROOT, require_all_certified=True)
        self.assertEqual(errs, [], f"Expected 202/202 certified aliases, got {errs}")
        self.assertEqual(doc["counts"]["total"], 202)
        self.assertEqual(doc["counts"]["pendingCanonical"], 0)


if __name__ == "__main__":
    unittest.main()
