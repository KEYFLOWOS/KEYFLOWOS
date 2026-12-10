#!/usr/bin/env python3
"""Deterministic unit & failure tests for tools/ontology.py (Unified 5-Layer Living Constitution Ontology)."""
import copy
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import ontology


def test_live_ontology_valid_and_queryable():
    rc = subprocess.run([sys.executable, "tools/ontology.py", "--check"], cwd=ROOT, capture_output=True, text=True)
    assert rc.returncode == 0 and "ONTOLOGY_OK" in rc.stdout, rc.stdout + rc.stderr

    q = subprocess.run([sys.executable, "tools/ontology.py", "query", "BeliefVersion", "--json"], cwd=ROOT, capture_output=True, text=True)
    assert q.returncode == 0
    data = json.loads(q.stdout)
    assert len(data["prohibitedSynonyms"]) == 1 and data["prohibitedSynonyms"][0]["useInstead"] == "KF-CONCEPT-004"

    q2 = subprocess.run([sys.executable, "tools/ontology.py", "query", "approve", "--json"], cwd=ROOT, capture_output=True, text=True)
    assert q2.returncode == 0
    d2 = json.loads(q2.stdout)
    assert any(n["id"] == "KWM-VERB:approve" for n in d2["nodes"])
    print("PASS test_live_ontology_valid_and_queryable")


def test_ontology_failure_guards():
    base = ontology.build_ontology_doc()
    assert ontology.validate_ontology(base) == []

    # 1) Duplicate node ID rejected
    dup = copy.deepcopy(base)
    dup["graph"]["nodes"].append(copy.deepcopy(dup["graph"]["nodes"][0]))
    errs = ontology.validate_ontology(dup)
    assert any("DUPLICATE_NODE_ID" in e for e in errs), errs

    # 2) Dangling edge rejected
    dang = copy.deepcopy(base)
    dang["graph"]["edges"].append({"from": "KF-KERNEL-001", "rel": "BROKEN", "to": "NO-SUCH-NODE", "sourceChapter": "C08.1"})
    errs = ontology.validate_ontology(dang)
    assert any("DANGLING_EDGE_TO" in e for e in errs), errs

    # 3) Prohibited synonym collision rejected
    col = copy.deepcopy(base)
    col["layers"]["conceptsAndTaxonomy"]["concepts"][0]["name"] = "BeliefVersion"
    errs = ontology.validate_ontology(col)
    assert any("PROHIBITED_SYNONYM_COLLISION" in e for e in errs), errs

    # 4) Stale kwm-verbs SHA rejected
    stale = copy.deepcopy(base)
    stale["layers"]["workforceAction"]["kwmVerbsSha256"] = "0" * 64
    errs = ontology.validate_ontology(stale)
    assert any("KWM_VERBS_STALE" in e for e in errs), errs

    # 5) Sandbox drift detection catches hand-tampered ONTOLOGY.json
    with tempfile.TemporaryDirectory(prefix="onto-sbx-") as sbx:
        for sub in ("tools", "constitution", "schemas"):
            shutil.copytree(os.path.join(ROOT, sub), os.path.join(sbx, sub))
        p = os.path.join(sbx, "constitution", "ONTOLOGY.json")
        tampered = json.load(open(p, encoding="utf-8"))
        tampered["summary"]["nodeCount"] = 9999
        open(p, "w", encoding="utf-8").write(json.dumps(tampered, indent=1) + "\n")
        r = subprocess.run([sys.executable, "tools/ontology.py", "--check"], cwd=sbx, capture_output=True, text=True)
        assert r.returncode == 1 and "ONTOLOGY_DRIFT" in (r.stdout + r.stderr), r.stdout + r.stderr
    print("PASS test_ontology_failure_guards")


if __name__ == "__main__":
    test_live_ontology_valid_and_queryable()
    test_ontology_failure_guards()
    print("ALL ONTOLOGY TESTS PASSED!")
