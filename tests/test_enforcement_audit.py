#!/usr/bin/env python3
"""Deterministic unit & failure tests for tools/enforcement_audit.py and tools/mechanism_map.py (LC-D40)."""
import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import enforcement_audit
import mechanism_map


def test_live_enforcement_and_mechanism_map():
    r1 = subprocess.run([sys.executable, "tools/mechanism_map.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert r1.returncode == 0 and "MECHANISM_MAP_OK" in r1.stdout, r1.stdout + r1.stderr

    r2 = subprocess.run([sys.executable, "tools/enforcement_audit.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert r2.returncode == 0 and "ENFORCEMENT_AUDIT_OK" in r2.stdout, r2.stdout + r2.stderr
    print("PASS test_live_enforcement_and_mechanism_map")


def test_mechanism_map_blocks_unjustified_llm():
    doc = mechanism_map.build_map()
    assert mechanism_map.validate_map(doc) == []

    bad = copy.deepcopy(doc)
    bad["engines"][0]["primary"] = "MECH:M11"
    bad["engines"][0]["usesLlm"] = True
    bad["engines"][0]["llmJustification"] = None
    errs = mechanism_map.validate_map(bad)
    assert any("UNJUSTIFIED_LLM_ESCALATION" in e for e in errs), errs
    print("PASS test_mechanism_map_blocks_unjustified_llm")


def test_enforcement_audit_guards_in_sandbox():
    with tempfile.TemporaryDirectory(prefix="enf-sbx-") as sbx:
        for sub in ("tools", "constitution", "decisions"):
            shutil.copytree(os.path.join(ROOT, sub), os.path.join(sbx, sub))

        def run_check():
            r = subprocess.run([sys.executable, "tools/enforcement_audit.py", "--check"], cwd=sbx, capture_output=True, text=True)
            return r.returncode, r.stdout + r.stderr

        # 1) Clean copy passes
        rc, out = run_check()
        assert rc == 0 and "ENFORCEMENT_AUDIT_OK" in out, out

        # 2) Adding a new principleOnly owner decision MUST FAIL (LC-D40b)
        ep = os.path.join(sbx, "decisions", "ENFORCEMENT.json")
        enf = json.load(open(ep, encoding="utf-8"))
        enf["entries"]["TEST-OWNER-DECISION-D99-r1"] = {"principleOnly": "lazy skip"}
        open(ep, "w", encoding="utf-8").write(json.dumps(enf, indent=1) + "\n")
        rc, out = run_check()
        assert rc == 1 and "NEW_PRINCIPLE_ONLY_FORBIDDEN" in out, out
        del enf["entries"]["TEST-OWNER-DECISION-D99-r1"]
        open(ep, "w", encoding="utf-8").write(json.dumps(enf, indent=1) + "\n")

        # 3) Injecting a raw public IP into a chapter MUST FAIL CHAPTER_PRIVACY_IP
        c01 = os.path.join(sbx, "constitution", "chapters", "C01-mission-doctrine-and-claims.md")
        orig = open(c01, encoding="utf-8").read()
        open(c01, "w", encoding="utf-8").write(orig + "\nLeaked server 198.51.100.77\n")
        rc, out = run_check()
        assert rc == 1 and "CHAPTER_PRIVACY_IP" in out, out

        # 4) Adding a substantive section without any C01.6 truth class MUST FAIL SECTION_MISSING_TRUTH_CLASS
        open(c01, "w", encoding="utf-8").write(orig + "\n## C01.99 Untracked Prose Section\n\nNo truth tag here.\n")
        rc, out = run_check()
        assert rc == 1 and "SECTION_MISSING_TRUTH_CLASS" in out, out
    print("PASS test_enforcement_audit_guards_in_sandbox")


if __name__ == "__main__":
    test_live_enforcement_and_mechanism_map()
    test_mechanism_map_blocks_unjustified_llm()
    test_enforcement_audit_guards_in_sandbox()
    print("ALL ENFORCEMENT AUDIT & MECHANISM MAP TESTS PASSED!")
