#!/usr/bin/env python3
"""Deterministic unit & integration tests for tools/clause_extractor.py (Phase 1 + Phase 5, LC-D41)."""
import json
import os
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import clause_extractor


def test_live_rules_ledger_and_policy_pack():
    r = subprocess.run([sys.executable, "tools/clause_extractor.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0 and "RULES_LEDGER_OK" in r.stdout, r.stdout + r.stderr

    pack = json.load(open(os.path.join(ROOT, "constitution", "POLICY-PACK.json"), encoding="utf-8"))
    assert pack["rulesLedgerSummary"]["totalExtractedClauses"] >= 500
    assert pack["bindingInvariants"]["llmRequiresJustification"] is True
    assert len(pack["bindingInvariants"]["hardBans"]) >= 7
    print("PASS test_live_rules_ledger_and_policy_pack")


def test_red_test_scaffolding_for_both_planes():
    with tempfile.TemporaryDirectory(prefix="scaff-") as d:
        # 1) Orchestration rule -> Python RED test that fails with AssertionError until implemented
        r1 = subprocess.run([sys.executable, "tools/clause_extractor.py", "scaffold", "RULE-LC-D40", "--out", d], cwd=ROOT, capture_output=True, text=True)
        assert r1.returncode == 0 and "SCAFFOLD_OK" in r1.stdout, r1.stdout + r1.stderr
        py_f = r1.stdout.strip().split(" ", 1)[1]
        assert py_f.endswith(".py") and os.path.isfile(py_f)
        run_red = subprocess.run([sys.executable, py_f], capture_output=True, text=True)
        assert run_red.returncode != 0 and "RED:" in (run_red.stdout + run_red.stderr)

        # 2) Production-main rule -> Vitest .spec.ts RED scaffold
        r2 = subprocess.run([sys.executable, "tools/clause_extractor.py", "scaffold", "RULE-D-336", "--out", d], cwd=ROOT, capture_output=True, text=True)
        assert r2.returncode == 0 and "SCAFFOLD_OK" in r2.stdout, r2.stdout + r2.stderr
        ts_f = r2.stdout.strip().split(" ", 1)[1]
        assert ts_f.endswith(".spec.ts") and "expect.fail('RED:" in open(ts_f).read()
    print("PASS test_red_test_scaffolding_for_both_planes")


if __name__ == "__main__":
    test_live_rules_ledger_and_policy_pack()
    test_red_test_scaffolding_for_both_planes()
    print("ALL CLAUSE EXTRACTOR TESTS PASSED!")
