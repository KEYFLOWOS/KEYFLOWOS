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

from tools import (  # noqa: E402
    audit_sampler,
    clause_extractor,
    depth_check,
    enforcement_audit,
    lean_check,
    mechanism_map,
    ontology,
    orphan_check,
)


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


def _mutant_depth_unjustified_m11() -> tuple[str, bool, str]:
    """Mutant 7 (EG-008/EG-009): Inject M11 op without llmJustification into depth_check -> MUST reject."""
    errs = depth_check.check_mechanisms(
        [{"id": "op_mutant", "mechanism": "M11", "llmJustification": ""}],
        oid="99-9999.00",
        require=True,
    )
    killed = len(errs) > 0
    return ("M7_depth_unjustified_m11", killed, errs[0] if errs else "SURVIVED: depth_check accepted unjustified M11")


def _mutant_lean_invalid_mechanism() -> tuple[str, bool, str]:
    """Mutant 8 (EG-008/EG-009): Inject invalid mechanism M99 into lean_check -> MUST reject."""
    errs = lean_check.check_lean_mechanisms(
        {"batch": "L165", "coreDuties": [{"id": "101", "mechanism": "M99"}]},
        require_mechanisms=True,
    )
    killed = len(errs) > 0
    return ("M8_lean_invalid_mechanism", killed, errs[0] if errs else "SURVIVED: lean_check accepted invalid mechanism M99")


def _mutant_audit_sampler_fencing_regression() -> tuple[str, bool, str]:
    """Mutant 9 (EG-007/EG-009): Corrupt batch lock with token > fencing -> audit_sampler MUST reject."""
    bad_locks = {
        "locks": {
            "D999": {
                "holder": "live",
                "session": "sess_mutant",
                "sinceUtc": "2026-12-12T10:00:00Z",
                "expiresUtc": "2026-12-12T12:00:00Z",
                "token": 5,
            }
        },
        "fencing": {"D999": 2},
    }
    errs, _warns, _exp = audit_sampler.validate_locks(bad_locks, at_utc="2026-12-12T11:00:00Z")
    killed = len(errs) > 0
    return ("M9_audit_sampler_fencing_regression", killed, errs[0] if errs else "SURVIVED: audit_sampler missed fencing regression")


def _mutant_orphan_unregistered_ledger() -> tuple[str, bool, str]:
    """Mutant 10 (EG-009 N10): Plant an unregistered crash-orphan ledger in temp dir -> orphan_check MUST detect."""
    with tempfile.TemporaryDirectory() as tmp:
        os.makedirs(os.path.join(tmp, "ledgers"), exist_ok=True)
        os.makedirs(os.path.join(tmp, "state"), exist_ok=True)
        with open(os.path.join(tmp, "ledgers", "MANIFEST.json"), "w", encoding="utf-8") as fh:
            json.dump({"order": []}, fh)
        with open(os.path.join(tmp, "state", "ATLAS-STATE.json"), "w", encoding="utf-8") as fh:
            json.dump({"schema": "peopleworks.atlas.state.v1"}, fh)
        with open(os.path.join(tmp, "ledgers", "CL-LEAN-20261212-A999-r1.json"), "w", encoding="utf-8") as fh:
            json.dump({"schema": "peopleworks.atlas.lean-certification-ledger.v1", "leanCertified": []}, fh)
        rep = orphan_check.check_orphans(tmp)
    killed = any("N10_UNREGISTERED_ORPHAN_LEDGER" in e for e in rep["errors"])
    return (
        "M10_orphan_unregistered_ledger",
        killed,
        rep["errors"][0] if rep["errors"] else "SURVIVED: orphan_check missed unregistered ledger",
    )


ALL_MUTANTS = [
    _mutant_unjustified_m11_wp8,
    _mutant_ontology_prohibited_synonym,
    _mutant_clause_unjustified_m11,
    _mutant_register_missing_gap_fields,
    _mutant_chapter_privacy_leak,
    _mutant_chapter_missing_truth_class,
    _mutant_depth_unjustified_m11,
    _mutant_lean_invalid_mechanism,
    _mutant_audit_sampler_fencing_regression,
    _mutant_orphan_unregistered_ledger,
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
