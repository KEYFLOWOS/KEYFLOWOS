#!/usr/bin/env python3
"""Deterministic unit & negative-control tests for Owner Decision LC-D54."""
import copy
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import lc_content_sample
import owner_queue


def test_owner_queue_cleared_by_lc_d54():
    open_qs, answered = owner_queue.open_questions()
    assert len(open_qs) == 0, f"Expected 0 open owner questions after LC-D54, found {len(open_qs)}: {[q['messageId'] for q in open_qs]}"
    for mid in (
        "MSG-Antigravity-20261210T180908Z-002",
        "MSG-Claude-20261209T104800Z-003",
        "MSG-Claude-20261209T185000Z-003",
        "MSG-Claude-20261209T195000Z-003",
        "MSG-Claude-20261209T215000Z-003",
        "MSG-Claude-20261209T235000Z-003",
        "MSG-Claude-20261210T014339Z-002",
        "MSG-Claude-20261210T121800Z-001",
    ):
        assert mid in answered, f"Missing {mid} in answered map"
    print("PASS test_owner_queue_cleared_by_lc_d54 (0 open owner questions)")


def test_lc_d54b_5pct_sample_valid_and_tamper_checked():
    r = subprocess.run([sys.executable, "tools/lc_content_sample.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0 and "LC_CONTENT_SAMPLE_OK" in r.stdout, r.stdout + r.stderr

    doc = lc_content_sample.build_sample(ROOT)
    assert doc["sampleSize"] >= 50, f"Expected ~5% (~66 rows) of 1325 LC-D33 rows, got {doc['sampleSize']}"
    assert lc_content_sample.validate_sample(doc, ROOT) == []

    # Tamper negative control: dropping a sampled row must fail validation
    tampered = copy.deepcopy(doc)
    tampered["sampledRows"].pop()
    errs = lc_content_sample.validate_sample(tampered, ROOT)
    assert any("SAMPLE_ID_SET_DRIFT" in e for e in errs), errs

    # Tamper negative control: missing receipt must fail validation
    tampered2 = copy.deepcopy(doc)
    tampered2["sampledRows"][0]["receiptExists"] = False
    errs2 = lc_content_sample.validate_sample(tampered2, ROOT)
    assert any("MISSING_RECEIPT" in e for e in errs2), errs2
    print(f"PASS test_lc_d54b_5pct_sample_valid_and_tamper_checked (sample={doc['sampleSize']}/{doc['totalLcD33Rows']})")


if __name__ == "__main__":
    test_owner_queue_cleared_by_lc_d54()
    test_lc_d54b_5pct_sample_valid_and_tamper_checked()
    print("ALL LC-D54 TESTS PASSED!")
