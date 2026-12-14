#!/usr/bin/env python3
"""Deterministic unit & negative-control tests for LC-D56 (8-Layer Architectural & ICM Genome)."""

import copy
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))

import ontology


def test_lc_d56_layers_present_and_valid():
    doc = json.load(open(os.path.join(ROOT, "constitution", "ONTOLOGY.json"), encoding="utf-8"))
    assert ontology.validate_ontology(doc) == []
    s = doc["summary"]
    assert s["layers"] == 8, s
    assert s["sweDomains"] == 20, s
    assert s["fitnessFunctions"] == 12, s
    assert s["bioCoherenceLaws"] == 4, s
    assert s["icmLayers"] == 5, s
    assert s["icmForms"] == 5, s

    ag = doc["layers"]["architecturalGenome"]
    assert len(ag["scalabilityAxes"]) == 12
    ce = doc["layers"]["contextEngineering"]
    assert ce["antiShelfDispositions"] == [
        "ALREADY_IN_CODE",
        "PROMOTE_TO_CODE_NOW",
        "DEFERRED_POST_V1",
        "METAPHOR_ONLY",
    ]
    print("PASS test_lc_d56_layers_present_and_valid")


def test_lc_d56_negative_controls_fail_closed():
    base = ontology.build_ontology_doc()
    assert ontology.validate_ontology(base) == []

    bad_swe = copy.deepcopy(base)
    bad_swe["summary"]["sweDomains"] = 19
    errs = ontology.validate_ontology(bad_swe)
    assert any("sweDomains" in e for e in errs), errs

    bad_icm = copy.deepcopy(base)
    bad_icm["summary"]["icmLayers"] = 4
    errs2 = ontology.validate_ontology(bad_icm)
    assert any("icmLayers" in e for e in errs2), errs2

    bad_bio = copy.deepcopy(base)
    bad_bio["summary"]["bioCoherenceLaws"] = 3
    errs3 = ontology.validate_ontology(bad_bio)
    assert any("bioCoherenceLaws" in e for e in errs3), errs3

    print("PASS test_lc_d56_negative_controls_fail_closed")


if __name__ == "__main__":
    test_lc_d56_layers_present_and_valid()
    test_lc_d56_negative_controls_fail_closed()
