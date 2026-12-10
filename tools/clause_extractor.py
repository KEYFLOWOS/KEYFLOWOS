#!/usr/bin/env python3
"""clause_extractor.py - Exhaustive Living Constitution Clause Extractor, Policy-Pack Compiler & RED-Test Scaffolder (LC-D41).

Phase 1 + Phase 5 engine:
  1. Exhaustively extracts EVERY binding clause across C01-C11 & decisions/:
     - All decisions/*OWNER-DECISION*.json (LC-D7..LC-D41+)
     - All 380 verbatim repository rulings D-02..D-411 in C02.3
     - All 20 KF-DEC-001..020 architectural decisions in C02
     - All prose [LC] constitutional clauses across C01-C11
  2. Deterministically classifies every clause onto the 12-mechanism ladder (M01-M10 zero-AI first,
     gated M11 LLM, M12 human), execution plane (orchestration / production-main / both),
     enforcement status, and automation track (track_a_declarative_policy / track_b_code_pr / track_h_human_only).
  3. Compiles:
     - constitution/RULES-LEDGER.jsonl  (exhaustive per-clause enforcement ledger)
     - constitution/POLICY-PACK.json    (runtime-ready declarative policy pack exported to main)
  4. Scaffolds deterministic RED tests for any unenforced RULE-xxxx (`scaffold <ruleId>`).

Usage:
  python3 tools/clause_extractor.py build
  python3 tools/clause_extractor.py --check
  python3 tools/clause_extractor.py summary
  python3 tools/clause_extractor.py scaffold <ruleId> [--out <dir>]
"""
import argparse
import collections
import glob
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHAPTERS_DIR = os.path.join(ROOT, "constitution", "chapters")
DECISIONS_DIR = os.path.join(ROOT, "decisions")
ENFORCEMENT_PATH = os.path.join(DECISIONS_DIR, "ENFORCEMENT.json")
ONTOLOGY_PATH = os.path.join(ROOT, "constitution", "ONTOLOGY.json")
GAP_REG_PATH = os.path.join(ROOT, "constitution", "ENFORCEMENT-GAP-REGISTER.json")
RULES_LEDGER_PATH = os.path.join(ROOT, "constitution", "RULES-LEDGER.jsonl")
POLICY_PACK_PATH = os.path.join(ROOT, "constitution", "POLICY-PACK.json")

ZERO_AI_MECHS = {f"MECH:M{i:02d}" for i in range(1, 11)}
VALID_MECHS = {f"MECH:M{i:02d}" for i in range(1, 13)}


def sha256_file(path: str) -> str:
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def classify_clause(text: str, source_kind: str, truth_class: str, enforced_files: list[str] | None = None) -> dict:
    """Deterministic zero-AI classifier assigning M01-M12, plane, status, and Track A/B/H."""
    t = text.lower()
    enforced_files = enforced_files or []

    # 1. Mechanism classification (M01-M10 deterministic first -> M11 -> M12)
    mech = "MECH:M01"
    llm_just = None
    if any(k in t for k in ("owner approval", "owner merge", "human ruling", "owner decision", "live session with the owner", "licensed", "clinical", "human judgement", "pilot order", "lane assignment", "pause living constitution")):
        mech = "MECH:M12"
    elif any(k in t for k in ("ci ", "ci-", "ratchet", "test", "vitest", "spec", "eslint", "lint", "prisma db push", "import-boundary", "check_orchestration", "depth_check", "pre_attack", "corpus", "audit", "verification", "receipt", "no fake green", "0 skipped", "evals")):
        mech = "MECH:M09"
    elif any(k in t for k in ("rls", "app_guard", "auth", "permission", "authority", "membership", "planlimit", "guard", "consent", "privacy", "gdpr", "risc", "policy", "deny", "kill switch", "kill-switch", "d-336", "autonomy", "clearance", "legal gate", "statute", "two-key", "self-review")):
        mech = "MECH:M02"
    elif any(k in t for k in ("schedule", "dispatch", "routing", "capacity", "booking", "optimization", "or-tools", "waitlist", "shift")):
        mech = "MECH:M03"
    elif any(k in t for k in ("workflow", "bullmq", "queue", "cron", "scheduler", "disable_schedulers", "saga", "compensation", "retry", "event", "webhook", "outbox", "cursor", "loop", "hourly", "cadence", "rollover", "handoff")):
        mech = "MECH:M04"
    elif any(k in t for k in ("ontology", "taxonomy", "synonym", "genome", "blueprint", "business graph", "kernel", "journey", "concept", "lineage", "living constitution", "absorption")):
        mech = "MECH:M05"
    elif any(k in t for k in ("forecast", "anomaly", "score", "churn", "kpi", "metric", "statistics", "margin", "safe-to-spend", "safe to spend", "health")):
        mech = "MECH:M06"
    elif any(k in t for k in ("search", "tsvector", "index", "retrieval", "rag", "query")):
        mech = "MECH:M07"
    elif any(k in t for k in ("triage", "priority", "ranking", "tier", "severity", "classification", "scoring")):
        mech = "MECH:M08"
    elif any(k in t for k in ("bundle", "compile", "generate", "board.md", "master-timeline", "packet-map", "invoice pdf", "board pack", "register", "document pack")):
        mech = "MECH:M10"
    elif any(k in t for k in ("llm", "language model", "gpt", "prompt", "summarize", "voice", "transcript", "copywriting")):
        mech = "MECH:M11"
        llm_just = "Clause governs unstructured natural-language, voice, or prompt-based AI behavior after deterministic M01-M10 controls."
    else:
        mech = "MECH:M01"

    # 2. Plane classification
    orch_hits = any(k in t for k in ("atlas-coordination", "atlas_state", "depth_check", "check_message", "check_orchestration", "absorption.py", "lc_sync", "outbox", "dossier", "o*net", "kwm", "workforce atlas", "living constitution", "lc-d", "runbook", "protocol.md"))
    main_hits = any(k in t for k in ("apps/server", "apps/web", "packages/", "prisma", "nestjs", "next.js", "postgres", "redis", "bullmq", "stripe", "wipay", "paypal", "supabase", "risc", "invoice", "booking", "crm", "payroll", "key-cortex", "flow_tools", "modelgateway", "v1-", "release 0", "hetzner", "caddy", "d-"))
    if source_kind == "owner_decision_json":
        plane = "both" if main_hits else "orchestration"
    elif orch_hits and main_hits:
        plane = "both"
    elif orch_hits:
        plane = "orchestration"
    else:
        plane = "production-main"

    # 3. Status classification
    if truth_class in ("DEPRECATED", "HISTORICAL") or "withdrawn" in t or "superseded" in t:
        status = "SUPERSEDED_OR_WITHDRAWN"
    elif source_kind == "owner_decision_json":
        has_code = any(x.endswith((".py", ".js", ".mjs", ".ts", ".yml", ".json")) and not x.startswith(("runbooks/", "authoring/")) for x in enforced_files)
        status = "ENFORCED_IN_CODE" if has_code else "HUMAN_OR_POLICY_ONLY"
    elif mech == "MECH:M12":
        status = "HUMAN_OR_POLICY_ONLY"
    elif plane == "orchestration" and any(k in t for k in ("truth class", "c01.6", "absorption", "lc-d33", "lc-d40", "lc_sync", "ontology", "mechanism", "two-key", "privacy", "decisions-as-code")):
        status = "ENFORCED_IN_CODE"
    elif any(k in t for k in ("enforced by", "spec.ts", "ratchet", "implemented", "merged", "gate", "verified", "test:unit", "public-surface", "backfill")):
        status = "PARTIALLY_ENFORCED"
    else:
        status = "UNENFORCED_PRINCIPLE_ONLY"

    # 4. Automation track (Phase 5)
    if mech == "MECH:M12" or status in ("HUMAN_OR_POLICY_ONLY", "SUPERSEDED_OR_WITHDRAWN"):
        track = "track_h_human_only"
    elif mech in ("MECH:M02", "MECH:M05", "MECH:M10") and plane == "orchestration":
        track = "track_a_declarative_policy"
    else:
        track = "track_b_code_pr"

    return {
        "mechanism": mech,
        "zeroAiDeterministic": mech in ZERO_AI_MECHS,
        "llmJustification": llm_just,
        "plane": plane,
        "enforcementStatus": status,
        "track": track,
    }


def extract_all_clauses() -> list[dict]:
    enf_entries = json.load(open(ENFORCEMENT_PATH, encoding="utf-8")).get("entries", {}) if os.path.exists(ENFORCEMENT_PATH) else {}
    clauses = []
    seen_ids = set()

    def add_clause(rec):
        rid = rec["ruleId"]
        assert rid not in seen_ids, f"Duplicate ruleId: {rid}"
        seen_ids.add(rid)
        clauses.append(rec)

    # 1. All live decisions/*OWNER-DECISION*.json (LC-D7..LC-D41+)
    for p in sorted(glob.glob(os.path.join(DECISIONS_DIR, "*OWNER-DECISION*.json"))):
        base = os.path.basename(p)
        key = base[:-5]
        d = json.load(open(p, encoding="utf-8"))
        m = re.search(r"-D(\d+[a-z]?)-r\d+", base)
        alias = d.get("alias") or (f"LC-D{m.group(1)}" if m else key)
        dec_obj = d.get("decision") or {}
        summary = " ".join(f"{k}: {v}" for k, v in dec_obj.items()) if isinstance(dec_obj, dict) else str(dec_obj)
        summary = re.sub(r"\s+", " ", summary).strip()
        einfo = enf_entries.get(key, {})
        eb = einfo.get("enforcedBy", [])
        cls = classify_clause(summary, "owner_decision_json", "LC", eb)
        if einfo.get("principleOnly"):
            cls["enforcementStatus"] = "HUMAN_OR_POLICY_ONLY"
        add_clause({
            "ruleId": f"RULE-{alias}",
            "sourceKind": "owner_decision_json",
            "sourceRef": f"decisions/{base}",
            "truthClass": "LC",
            "enforcedBy": eb,
            "summary": summary[:280],
            **cls,
        })

    # 2. All D-02..D-411 repository owner rulings in C02.3
    c02_path = os.path.join(CHAPTERS_DIR, "C02-governance-and-decisions.md")
    c02_lines = open(c02_path, encoding="utf-8").read().splitlines()
    for i, ln in enumerate(c02_lines, 1):
        m = re.match(r"^\|\s*`(D-\d+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|", ln)
        if m:
            did, tcell, text = m.group(1), m.group(2), m.group(3).strip()
            tm = re.search(r"\[(LC|PROVEN|IMPLEMENTED|TARGET|HISTORICAL|EXTERNAL|INFERENCE|OPEN|DEPRECATED)\]", tcell)
            tclass = tm.group(1) if tm else "LC"
            cls = classify_clause(text, "repo_ruling_D", tclass)
            rid = f"RULE-{did}"
            if rid in seen_ids:
                rid = f"RULE-{did}-L{i}"
            add_clause({
                "ruleId": rid,
                "sourceKind": "repo_ruling_D",
                "sourceRef": f"constitution/chapters/C02-governance-and-decisions.md#L{i}",
                "truthClass": tclass,
                "enforcedBy": [],
                "summary": text[:280],
                **cls,
            })

    # 3. All KF-DEC-001..020 architectural decisions in C02
    for i, ln in enumerate(c02_lines, 1):
        m = re.match(r"^\|\s*`?(KF-DEC-\d{3})`?\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|", ln)
        if m:
            kid, title, st = m.group(1), m.group(2).strip(), m.group(3).strip()
            tm = re.search(r"\[(LC|PROVEN|IMPLEMENTED|TARGET|HISTORICAL|EXTERNAL|INFERENCE|OPEN|DEPRECATED)\]", st)
            tclass = tm.group(1) if tm else "TARGET"
            cls = classify_clause(title + " " + st, "arch_decision_KF_DEC", tclass)
            add_clause({
                "ruleId": f"RULE-{kid}",
                "sourceKind": "arch_decision_KF_DEC",
                "sourceRef": f"constitution/chapters/C02-governance-and-decisions.md#L{i}",
                "truthClass": tclass,
                "enforcedBy": [],
                "summary": f"{title} ({st})"[:280],
                **cls,
            })

    # 4. All prose [LC] clauses across C01-C11 (excluding C02 D-nnn and LC-D tables already extracted)
    for p in sorted(glob.glob(os.path.join(CHAPTERS_DIR, "C*.md"))):
        bn = os.path.basename(p)
        ch = bn[:3]
        if ch == "C00":
            continue
        cnt = 0
        for i, ln in enumerate(open(p, encoding="utf-8").read().splitlines(), 1):
            if "[LC]" not in ln:
                continue
            if re.match(r"^\|\s*`(D-\d+|LC-D)", ln) or ln.startswith("- **Claim vocabulary:**"):
                continue
            cnt += 1
            clean = re.sub(r"\s+", " ", ln.strip())
            cls = classify_clause(clean, "chapter_lc_clause", "LC")
            add_clause({
                "ruleId": f"RULE-{ch}-LC-{cnt:03d}",
                "sourceKind": "chapter_lc_clause",
                "sourceRef": f"constitution/chapters/{bn}#L{i}",
                "truthClass": "LC",
                "enforcedBy": [],
                "summary": clean[:280],
                **cls,
            })

    return clauses


def build_policy_pack(clauses: list[dict]) -> dict:
    """Compile compact runtime-ready declarative policy pack for export to origin/main."""
    onto = json.load(open(ONTOLOGY_PATH, encoding="utf-8"))
    by_mech = collections.Counter(c["mechanism"] for c in clauses)
    by_status = collections.Counter(c["enforcementStatus"] for c in clauses)
    by_plane = collections.Counter(c["plane"] for c in clauses)
    by_track = collections.Counter(c["track"] for c in clauses)
    zero_ai = sum(1 for c in clauses if c["zeroAiDeterministic"])

    return {
        "schema": "peopleworks.lc.policy-pack.v1",
        "ownerDecision": "LC-D40 / LC-D41",
        "ontologySha256": sha256_file(ONTOLOGY_PATH),
        "rulesLedgerSummary": {
            "totalExtractedClauses": len(clauses),
            "zeroAiDeterministicCount": zero_ai,
            "zeroAiDeterministicPercent": round(100.0 * zero_ai / max(1, len(clauses)), 1),
            "byMechanism": dict(sorted(by_mech.items())),
            "byStatus": dict(sorted(by_status.items())),
            "byPlane": dict(sorted(by_plane.items())),
            "byTrack": dict(sorted(by_track.items())),
        },
        "bindingInvariants": {
            "deterministicFirstLadder": [m["code"] for m in onto["layers"]["computationalMechanisms"]["mechanisms"]],
            "llmRequiresJustification": True,
            "prohibitedSynonyms": [p["term"] for p in onto["layers"]["conceptsAndTaxonomy"]["prohibitedSynonyms"]],
            "truthClasses": [t["code"] for t in onto["layers"]["epistemic"]["truthClasses"]],
            "hardBans": [
                {"id": "BAN-001", "rule": "prisma db push forbidden in production & CI deploy scripts", "source": "C09.2 / EG-015"},
                {"id": "BAN-002", "rule": "No new key-cortex direct execution/approval imports bypassing Flow substrate", "source": "ADR-0001 / EG-019"},
                {"id": "BAN-003", "rule": "No new direct ModelGatewayService callers bypassing centralized AI metering", "source": "RND-P / EG-014"},
                {"id": "BAN-004", "rule": "No KEY auto-applying self/genome evolution proposals without explicit human ruling", "source": "D-336 / EG-022"},
                {"id": "BAN-005", "rule": "No scoping Payment, MarketplaceOrder, or WebhookEvent with tenant WhereUniqueInput", "source": "C05.2 / LIB-00280"},
                {"id": "BAN-006", "rule": "No new inline @Body() object literal types bypassing NestJS ValidationPipe", "source": "C05.9 / EG-025"},
                {"id": "BAN-007", "rule": "No @Cron or setInterval scheduler ignoring DISABLE_SCHEDULERS=1 / NODE_ENV=test", "source": "C09 / EG-023"},
            ],
        },
    }


def validate_clauses(clauses: list[dict]) -> list[str]:
    errs = []
    ids = [c["ruleId"] for c in clauses]
    if len(ids) != len(set(ids)):
        errs.append("DUPLICATE_RULE_ID")
    for c in clauses:
        if c["mechanism"] not in VALID_MECHS:
            errs.append(f"BAD_MECHANISM {c['ruleId']} {c['mechanism']}")
        if c["mechanism"] == "MECH:M11" and not c.get("llmJustification"):
            errs.append(f"UNJUSTIFIED_LLM_CLAUSE {c['ruleId']}")
    if len(clauses) < 450:
        errs.append(f"EXTRACTION_TOO_SMALL {len(clauses)} < 450")
    return errs


def scaffold_red_test(rule_id: str, out_dir: str) -> str:
    clauses = [json.loads(l) for l in open(RULES_LEDGER_PATH, encoding="utf-8") if l.strip()]
    match = next((c for c in clauses if c["ruleId"] == rule_id), None)
    if not match:
        sys.exit(f"ERR ruleId not found: {rule_id}")
    os.makedirs(out_dir, exist_ok=True)
    safe = re.sub(r"[^A-Za-z0-9_]", "_", rule_id).lower()
    if match["plane"] == "orchestration":
        fp = os.path.join(out_dir, f"test_enforce_{safe}.py")
        doc_summary = match["summary"].replace('"""', "'''")
        body = (
            f'#!/usr/bin/env python3\n'
            f'"""RED-test scaffold for {rule_id} ({match["mechanism"]}, {match["sourceRef"]}).\n'
            f'Summary: {doc_summary}\n"""\n'
            f'def test_enforce_{safe}():\n'
            f'    raise AssertionError("RED: implement deterministic {match["mechanism"]} enforcement for {rule_id}")\n\n'
            f'if __name__ == "__main__":\n'
            f'    test_enforce_{safe}()\n'
        )
    else:
        fp = os.path.join(out_dir, f"enforce-{safe}.spec.ts")
        body = (
            f'/**\n'
            f' * RED-test scaffold for {rule_id} ({match["mechanism"]}, {match["sourceRef"]})\n'
            f' * Summary: {match["summary"]}\n'
            f' */\n'
            f"import {{ describe, it, expect }} from 'vitest';\n\n"
            f"describe('Constitutional enforcement: {rule_id}', () => {{\n"
            f"  it('enforces {rule_id} deterministically via {match['mechanism']}', () => {{\n"
            f"    expect.fail('RED: implement deterministic {match['mechanism']} enforcement for {rule_id}');\n"
            f"  }});\n"
            f"}});\n"
        )
    open(fp, "w", encoding="utf-8").write(body)
    return fp


def main():
    p = argparse.ArgumentParser(description="Exhaustive Living Constitution Clause Extractor & Policy-Pack Compiler (LC-D41)")
    p.add_argument("--check", action="store_true", help="Blocking CI gate verifying RULES-LEDGER.jsonl & POLICY-PACK.json")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("build", help="Extract all clauses into RULES-LEDGER.jsonl and compile POLICY-PACK.json")
    sub.add_parser("summary", help="Print extraction & mechanism distribution summary")
    ps = sub.add_parser("scaffold", help="Generate a deterministic RED-test scaffold for any RULE-xxxx")
    ps.add_argument("rule_id")
    ps.add_argument("--out", default="/tmp/lc_scaffolds")
    args = p.parse_args()

    if args.cmd == "build":
        clauses = extract_all_clauses()
        errs = validate_clauses(clauses)
        if errs:
            for e in errs: print("FAIL", e)
            sys.exit(1)
        pack = build_policy_pack(clauses)
        open(RULES_LEDGER_PATH, "w", encoding="utf-8").write("".join(json.dumps(c, ensure_ascii=False) + "\n" for c in clauses))
        open(POLICY_PACK_PATH, "w", encoding="utf-8").write(json.dumps(pack, indent=1, ensure_ascii=False) + "\n")
        s = pack["rulesLedgerSummary"]
        print(f"RULES_LEDGER_BUILT {len(clauses)} clauses ({s['zeroAiDeterministicCount']}/{len(clauses)} = {s['zeroAiDeterministicPercent']}% zero-AI M01-M10) -> {RULES_LEDGER_PATH} & {POLICY_PACK_PATH}")
        sys.exit(0)

    if args.check:
        if not (os.path.exists(RULES_LEDGER_PATH) and os.path.exists(POLICY_PACK_PATH)):
            print("FAIL RULES_LEDGER_MISSING: run `python3 tools/clause_extractor.py build`")
            sys.exit(1)
        on_disk_rules = [json.loads(l) for l in open(RULES_LEDGER_PATH, encoding="utf-8") if l.strip()]
        on_disk_pack = json.load(open(POLICY_PACK_PATH, encoding="utf-8"))
        errs = validate_clauses(on_disk_rules)
        fresh_rules = extract_all_clauses()
        fresh_pack = build_policy_pack(fresh_rules)
        if on_disk_rules != fresh_rules or on_disk_pack != fresh_pack:
            errs.append("RULES_LEDGER_DRIFT: run `python3 tools/clause_extractor.py build`")
        if errs:
            for e in errs: print("FAIL", e)
            sys.exit(1)
        s = on_disk_pack["rulesLedgerSummary"]
        print(f"RULES_LEDGER_OK clauses={s['totalExtractedClauses']} zeroAI={s['zeroAiDeterministicPercent']}% status={s['byStatus']}")
        sys.exit(0)

    if args.cmd == "summary":
        print(json.dumps(json.load(open(POLICY_PACK_PATH, encoding="utf-8"))["rulesLedgerSummary"], indent=2))
        sys.exit(0)

    if args.cmd == "scaffold":
        fp = scaffold_red_test(args.rule_id, args.out)
        print(f"SCAFFOLD_OK {fp}")
        sys.exit(0)

    p.print_help()
    sys.exit(2)


if __name__ == "__main__":
    main()
