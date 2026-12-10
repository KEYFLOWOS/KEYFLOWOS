#!/usr/bin/env python3
"""
KEYFLOWOS Living Constitution Guard-Mutation Verifier (EG-009 / LC-D41 Phase 5).

Zero-dependency (Python 3.12 stdlib only) mutation-testing engine proving that
critical Living Constitution CI guards actually FAIL when their invariant is
violated (no silent pass-through guards).

Usage:
  python3 tools/mutation_check.py --check
  python3 tools/mutation_check.py --json
"""

from __future__ import annotations

import copy
import json
import os
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from tools import clause_extractor, enforcement_audit, mechanism_map, ontology  # noqa: E402


def _mutant_unjustified_m11_wp8() -> tuple[str, bool, str]:
    """Mutant 1: Strip llmJustification from an M11 WP8 op -> mechanism_map.validate_map MUST reject."""
    doc = copy.deepcopy(mechanism_map.build_map())
    mutated = False
    for op in doc.get("wp8PilotOperations", []):
        if op.get("mechanism") in ("M11", "MECH:M11"):
            op["llmJustification"] = ""
            mutated = True
            break
    if not mutated:
        return ("M1_unjustified_m11_wp8", False, "no M11 op found to mutate")
    errs = mechanism_map.validate_map(doc)
    killed = len(errs) > 0
    return ("M1_unjustified_m11_wp8", killed, errs[0] if errs else "SURVIVED: validate_map accepted empty llmJustification")


def _mutant_ontology_prohibited_synonym() -> tuple[str, bool, str]:
    """Mutant 2: Inject broken edge into ontology graph -> ontology.validate_ontology MUST reject."""
    doc = copy.deepcopy(ontology.build_ontology_doc())
    doc["graph"]["edges"].append({
        "from": "nonexistent:ghost_node",
        "to": "mechanism:M01",
        "relation": "GHOST_LINK",
    })
    errs = ontology.validate_ontology(doc)
    killed = len(errs) > 0
    return ("M2_ontology_dangling_edge", killed, errs[0] if errs else "SURVIVED: validate_ontology accepted dangling edge")


def _mutant_clause_unjustified_m11() -> tuple[str, bool, str]:
    """Mutant 3: Inject an M11 binding clause with missing llmJustification -> clause_extractor.validate_clauses MUST reject."""
    clauses = copy.deepcopy(clause_extractor.extract_all_clauses())
    clauses.append({
        "ruleId": "RULE-MUTANT-M11",
        "text": "Every invoice MUST call an LLM without justification.",
        "sourceKind": "chapter",
        "sourceFile": "constitution/chapters/C01-foundation-and-principles.md",
        "truthClass": "T1",
        "mechanism": "MECH:M11",
        "track": "B",
        "enforcementStatus": "UNENFORCED_PRINCIPLE_ONLY",
        "llmJustification": "",
    })
    errs = clause_extractor.validate_clauses(clauses)
    killed = len(errs) > 0
    return ("M3_clause_unjustified_m11", killed, errs[0] if errs else "SURVIVED: validate_clauses accepted unjustified M11")


def _mutant_register_missing_gap_fields() -> tuple[str, bool, str]:
    """Mutant 4: Corrupt an enforcement gap entry with invalid status -> enforcement_audit.validate_register MUST reject."""
    reg = copy.deepcopy(enforcement_audit.build_gap_register())
    reg["entries"][0]["status"] = "BOGUS_STATUS"
    errs = enforcement_audit.validate_register(reg)
    killed = len(errs) > 0
    return ("M4_register_invalid_status", killed, errs[0] if errs else "SURVIVED: validate_register accepted invalid status")


def _mutant_chapter_privacy_leak() -> tuple[str, bool, str]:
    """Mutant 5: Inject forbidden personal/PII token into a temporary chapter scan -> privacy guard MUST detect."""
    orig_dir = enforcement_audit.CHAPTERS_DIR
    with tempfile.TemporaryDirectory() as tmp:
        leaked = os.path.join(tmp, "C99-mutant.md")
        with open(leaked, "w", encoding="utf-8") as fh:
            fh.write("# C99 Mutant\n\nSecret leaked email: owner.leak@gmail.com\n")
        enforcement_audit.CHAPTERS_DIR = tmp
        try:
            errs = enforcement_audit.check_chapters_privacy()
        finally:
            enforcement_audit.CHAPTERS_DIR = orig_dir
    killed = len(errs) > 0
    return ("M5_chapter_privacy_leak", killed, errs[0] if errs else "SURVIVED: check_chapters_privacy missed leaked email")


def _mutant_chapter_missing_truth_class() -> tuple[str, bool, str]:
    """Mutant 6: Inject a chapter section missing its C01.6 truth-class tag -> truth-class guard MUST detect."""
    orig_dir = enforcement_audit.CHAPTERS_DIR
    with tempfile.TemporaryDirectory() as tmp:
        bad = os.path.join(tmp, "C03-mutant.md")
        with open(bad, "w", encoding="utf-8") as fh:
            fh.write("# C03 Mutant\n\n## C03.99 Untracked Section\n\nNo truth class tag here.\n")
        enforcement_audit.CHAPTERS_DIR = tmp
        try:
            errs = enforcement_audit.check_chapters_truth_classes()
        finally:
            enforcement_audit.CHAPTERS_DIR = orig_dir
    killed = len(errs) > 0
    return ("M6_missing_truth_class_tag", killed, errs[0] if errs else "SURVIVED: check_chapters_truth_classes missed untagged section")


ALL_MUTANTS = [
    _mutant_unjustified_m11_wp8,
    _mutant_ontology_prohibited_synonym,
    _mutant_clause_unjustified_m11,
    _mutant_register_missing_gap_fields,
    _mutant_chapter_privacy_leak,
    _mutant_chapter_missing_truth_class,
]


def run_mutations() -> dict:
    results = []
    for fn in ALL_MUTANTS:
        name, killed, detail = fn()
        results.append({"mutant": name, "killed": killed, "detail": detail})
    total = len(results)
    killed_count = sum(1 for r in results if r["killed"])
    return {
        "schema": "keyflowos.constitution.mutation-report.v1",
        "totalMutants": total,
        "killed": killed_count,
        "survived": total - killed_count,
        "killRatePct": round((killed_count / total) * 100.0, 1) if total else 0.0,
        "results": results,
    }


def main() -> int:
    as_json = "--json" in sys.argv
    report = run_mutations()
    if as_json:
        print(json.dumps(report, indent=2))
    else:
        for r in report["results"]:
            status = "KILLED" if r["killed"] else "SURVIVED"
            print(f"[{status}] {r['mutant']}: {r['detail']}")
        print(
            f"MUTATION CHECK: {report['killed']}/{report['totalMutants']} killed "
            f"({report['killRatePct']}%)"
        )
    return 0 if report["survived"] == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
