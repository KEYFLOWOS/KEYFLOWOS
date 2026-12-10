#!/usr/bin/env python3
"""mechanism_map.py - Deterministic-First Computational Mechanism Classifier & Gate (LC-D7c / LC-D40a).

Maps all 12 KEYFLOW Engines (E1-E12), 12 Capability Domains (493 capabilities), and 243 WP8 pilot
operations onto the 12-mechanism ladder (M01-M10 zero-AI deterministic -> M11 gated LLM -> M12 human)
and 5-way automation accounting, enforcing mandatory llmJustification on every M11 assignment.

Usage:
  python3 tools/mechanism_map.py build
  python3 tools/mechanism_map.py --check
  python3 tools/mechanism_map.py summary
"""
import argparse
import collections
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WP8_ROWS_PATH = os.path.join(ROOT, "research", "WP8-product-capability-map-rows.md")
ONTOLOGY_PATH = os.path.join(ROOT, "constitution", "ONTOLOGY.json")
OUT_PATH = os.path.join(ROOT, "constitution", "MECHANISM-MAP.json")

VALID_MECHS = {f"MECH:M{i:02d}" for i in range(1, 13)}
ZERO_AI_MECHS = {f"MECH:M{i:02d}" for i in range(1, 11)}
VALID_ACCT = {"eliminated", "automated", "ai_assisted", "human_retained", "new_work_created"}

ENGINE_MAP = [
    {"id": "ENGINE:E1", "name": "E1-CHAINED-COMMERCE", "primary": "MECH:M01", "secondary": ["MECH:M04", "MECH:M10"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Quote->Invoice->Payment->Ledger->Receipt is pure deterministic state machine, exact arithmetic, and durable saga compensation."},
    {"id": "ENGINE:E2", "name": "E2-SERIALIZED-WARRANTY", "primary": "MECH:M01", "secondary": ["MECH:M02", "MECH:M04"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Serial tracking, warranty eligibility rules, and claim lifecycles are 100% deterministic state and policy rules."},
    {"id": "ENGINE:E3", "name": "E3-FIELD-DISPATCH", "primary": "MECH:M03", "secondary": ["MECH:M01", "MECH:M04"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Technician routing, skill/availability matching, and booking slot assignment are constraint satisfaction / OR-Tools optimization."},
    {"id": "ENGINE:E4", "name": "E4-AUTHORITY-MATRIX", "primary": "MECH:M02", "secondary": ["MECH:M01", "MECH:M09"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Effective Authority, delegation bounds, explicit denials, and clearance checks MUST be deterministic policy rules, never probabilistic."},
    {"id": "ENGINE:E5", "name": "E5-BOARD-PACK", "primary": "MECH:M10", "secondary": ["MECH:M06", "MECH:M11"], "accounting": "ai_assisted", "usesLlm": True, "llmJustification": "Deterministic compiler + statistics produce all exact financial/KPI figures; M11 optionally drafts executive narrative commentary over verified numbers.", "rationale": "Ledger-compiled metrics + optional executive prose summary."},
    {"id": "ENGINE:E6", "name": "E6-COMPLIANCE-REGISTERS", "primary": "MECH:M02", "secondary": ["MECH:M10", "MECH:M04"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Statutory deadlines, retention periods, audit logs, and compliance registers are pure declarative rules, timers, and schema compilers."},
    {"id": "ENGINE:E7", "name": "E7-PRIVACY-RBAC-RAG", "primary": "MECH:M02", "secondary": ["MECH:M07", "MECH:M11"], "accounting": "ai_assisted", "usesLlm": True, "llmJustification": "RBAC/tenancy/PII redaction and indexed retrieval run deterministically (M02/M07); M11 synthesizes answers from permission-filtered passages.", "rationale": "Zero-trust deterministic retrieval + gated language synthesis."},
    {"id": "ENGINE:E8", "name": "E8-RELATIONSHIP-CRM", "primary": "MECH:M06", "secondary": ["MECH:M08", "MECH:M04"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Relationship health scores, churn risk, lead stage transitions, and follow-up cadences are classical statistics, scoring trees, and durable workflows."},
    {"id": "ENGINE:E9", "name": "E9-DETERMINISTIC-KEY", "primary": "MECH:M01", "secondary": ["MECH:M02", "MECH:M05", "MECH:M09"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "Action boundary, execution claims, clearance fingerprints, safety shell, and Business Graph lookups are explicitly 100% deterministic."},
    {"id": "ENGINE:E10", "name": "E10-SOCIAL-CREATIVE-CONNECTOR-HUB", "primary": "MECH:M04", "secondary": ["MECH:M01", "MECH:M11"], "accounting": "ai_assisted", "usesLlm": True, "llmJustification": "Connector OAuth, webhook HMAC, scheduling, and delivery retries are deterministic (M01/M04); M11 generates creative social/marketing copy and interprets inbound DMs.", "rationale": "Deterministic connector fabric + thin creative/NL layer."},
    {"id": "ENGINE:E11", "name": "E11-MEETING-SECRETARY", "primary": "MECH:M11", "secondary": ["MECH:M04", "MECH:M10"], "accounting": "ai_assisted", "usesLlm": True, "llmJustification": "Unstructured multi-speaker meeting audio/transcripts require M11 to extract action items and summarize nuance before deterministic task/event dispatch (M04).", "rationale": "Genuine unstructured natural-language task backed by deterministic dispatch."},
    {"id": "ENGINE:E12", "name": "E12-JOURNEY-MAPS-REGISTRY", "primary": "MECH:M05", "secondary": ["MECH:M09", "MECH:M10"], "accounting": "automated", "usesLlm": False, "llmJustification": None, "rationale": "System maps, ontology graphs, journey/kernel impact matrices, and ratchets are pure graph traversal and static analysis."},
]

DOMAIN_MAP = [
    {"id": "DOMAIN:SALES_CRM", "name": "Sales & CRM", "totalCaps": 59, "primary": "MECH:M08", "usesLlm": True, "accounting": "ai_assisted", "llmJustification": "Pipeline stages, quotes, and lead scoring are deterministic (M01/M08); M11 assists only on unstructured email/DM drafting & call notes."},
    {"id": "DOMAIN:MARKETING_CONTENT", "name": "Marketing & Content", "totalCaps": 54, "primary": "MECH:M11", "usesLlm": True, "accounting": "ai_assisted", "llmJustification": "Campaign delivery, opt-in compliance, and attribution are deterministic (M02/M04/M06); M11 generates creative copy & campaign ideation."},
    {"id": "DOMAIN:COMMERCE_FULFILLMENT", "name": "Commerce & Fulfillment", "totalCaps": 62, "primary": "MECH:M01", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:FINANCE_ACCOUNTING", "name": "Finance & Accounting", "totalCaps": 46, "primary": "MECH:M01", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:OPERATIONS_DELIVERY", "name": "Operations & Delivery", "totalCaps": 81, "primary": "MECH:M04", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:SCHEDULING_BOOKINGS", "name": "Scheduling & Bookings", "totalCaps": 36, "primary": "MECH:M03", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:SUPPORT_COMMS", "name": "Support & Comms", "totalCaps": 51, "primary": "MECH:M04", "usesLlm": True, "accounting": "ai_assisted", "llmJustification": "Ticket routing, SLA timers, and channel delivery are deterministic (M04/M08); M11 interprets unstructured customer messages and drafts replies."},
    {"id": "DOMAIN:LEGAL_GOVERNANCE", "name": "Legal/Contracts/Governance", "totalCaps": 28, "primary": "MECH:M02", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:ANALYTICS_STRATEGY", "name": "Analytics & Strategy", "totalCaps": 55, "primary": "MECH:M06", "usesLlm": True, "accounting": "ai_assisted", "llmJustification": "KPIs, forecasts, and anomaly detection MUST run via classical statistics/SQL (M06); M11 optionally explains verified anomalies in plain English."},
    {"id": "DOMAIN:PEOPLE_HR", "name": "People & HR", "totalCaps": 4, "primary": "MECH:M02", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:ASSETS_DOCUMENTS", "name": "Assets & Documents", "totalCaps": 7, "primary": "MECH:M07", "usesLlm": False, "accounting": "automated", "llmJustification": None},
    {"id": "DOMAIN:ADMIN_SETTINGS", "name": "Admin & Settings", "totalCaps": 10, "primary": "MECH:M02", "usesLlm": False, "accounting": "automated", "llmJustification": None},
]


def classify_wp8_operation(verb: str, obj: str, owner: str) -> tuple[str, str, str | None]:
    """Deterministic classifier mapping a WP8 KWM operation (verb + object + owner) onto M01-M12 + 5-way accounting."""
    v = verb.lower().strip()
    o = (obj + " " + owner).lower()
    # Physical / clinical / emergency / licensed human acts -> M12
    if v in ("care", "move", "handle", "assemble", "install", "repair", "clean", "perform", "inspect") or any(k in o for k in ("patient", "emergency", "990", "clinical", "physical", "vital", "medication", "hvac", "refrigerant", "equipment")):
        if v in ("care", "move", "handle", "assemble", "install", "repair", "clean"):
            return "MECH:M12", "human_retained", None
    if v in ("authorize", "approve", "reject", "revoke", "consent") or "authority" in o or "policy" in o or "compliance" in o:
        return "MECH:M02", "automated", None
    if v in ("schedule", "reserve", "assign", "delegate", "allocate") or "dispatch" in o or "route" in o or "roster" in o:
        return "MECH:M03", "automated", None
    if v in ("price", "quote", "invoice", "pay", "reconcile", "refund", "transfer", "acquire", "consume", "replenish"):
        return "MECH:M01", "automated", None
    if v in ("notify", "request", "acknowledge", "escalate", "initiate", "pause", "resume", "complete", "compensate", "synchronize"):
        return "MECH:M04", "automated", None
    if v in ("retrieve", "identify", "connect"):
        return "MECH:M07", "automated", None
    if v in ("monitor", "detect", "measure", "compare", "predict", "optimize"):
        return "MECH:M06", "automated", None
    if v in ("verify", "audit", "constrain", "enforce", "investigate", "review"):
        return "MECH:M09", "automated", None
    if v in ("classify", "segment"):
        return "MECH:M08", "automated", None
    if v in ("capture", "transform", "update", "record", "maintain", "refer", "remember", "learn", "associate"):
        return "MECH:M01", "automated", None
    if v in ("summarize", "interpret", "negotiate", "recommend", "plan"):
        return "MECH:M11", "ai_assisted", f"Verb '{v}' processes unstructured or ambiguous human context before deterministic M01-M10 action execution."
    return "MECH:M01", "automated", None


def parse_wp8_operations():
    txt = open(WP8_ROWS_PATH, encoding="utf-8").read()
    cur_batch = ""
    cur_occ = ""
    ops = []
    for ln in txt.splitlines():
        if ln.startswith("## "):
            cur_batch = ln[3:].strip()
        elif ln.startswith("### "):
            cur_occ = ln[4:].strip()
        elif ln.startswith("| ") and not ln.startswith("| class ") and not ln.startswith("|---"):
            cols = [c.strip() for c in ln.strip("|").split("|")]
            if len(cols) < 5:
                continue
            status_cls, op_id, avo, owner = cols[0], cols[1], cols[2], cols[3]
            # Parse "actor / verb / object"
            parts = [p.strip() for p in avo.split("/")]
            verb = parts[1] if len(parts) >= 2 else ""
            obj = parts[2] if len(parts) >= 3 else avo
            mech, acct, just = classify_wp8_operation(verb, obj, owner)
            ops.append({
                "batch": cur_batch,
                "occupation": cur_occ,
                "opId": op_id,
                "wp8Status": status_cls,
                "verb": verb,
                "mechanism": mech,
                "zeroAiDeterministic": mech in ZERO_AI_MECHS,
                "accounting": acct,
                "llmJustification": just,
            })
    return ops


def build_map() -> dict:
    ops = parse_wp8_operations()
    assert len(ops) == 243, f"Expected 243 WP8 operations, parsed {len(ops)}"

    eng_zero_ai = sum(1 for e in ENGINE_MAP if not e["usesLlm"])
    dom_zero_ai = sum(1 for d in DOMAIN_MAP if not d["usesLlm"])
    cap_zero_ai = sum(d["totalCaps"] for d in DOMAIN_MAP if not d["usesLlm"])
    cap_total = sum(d["totalCaps"] for d in DOMAIN_MAP)
    op_by_mech = collections.Counter(o["mechanism"] for o in ops)
    op_by_acct = collections.Counter(o["accounting"] for o in ops)
    op_zero_ai = sum(1 for o in ops if o["zeroAiDeterministic"])
    op_llm = sum(1 for o in ops if o["mechanism"] == "MECH:M11")
    op_human = sum(1 for o in ops if o["mechanism"] == "MECH:M12")

    return {
        "schema": "peopleworks.lc.mechanism-map.v1",
        "ownerDecision": "LC-D7c / LC-D40a",
        "sources": {
            "wp8RowsSha256": hashlib.sha256(open(WP8_ROWS_PATH, "rb").read()).hexdigest(),
            "ontologySha256": hashlib.sha256(open(ONTOLOGY_PATH, "rb").read()).hexdigest() if os.path.exists(ONTOLOGY_PATH) else None,
        },
        "summary": {
            "engines": {"total": len(ENGINE_MAP), "zeroAiDeterministic": eng_zero_ai, "thinAiHybrid": len(ENGINE_MAP) - eng_zero_ai},
            "domains": {"total": len(DOMAIN_MAP), "zeroAiDomains": dom_zero_ai, "hybridDomains": len(DOMAIN_MAP) - dom_zero_ai, "totalCapabilities": cap_total, "zeroAiDomainCapabilities": cap_zero_ai},
            "wp8PilotOperations": {
                "total": len(ops),
                "zeroAiDeterministic": op_zero_ai,
                "zeroAiPercent": round(100.0 * op_zero_ai / len(ops), 1),
                "llmEscalated": op_llm,
                "llmPercent": round(100.0 * op_llm / len(ops), 1),
                "humanRetained": op_human,
                "humanPercent": round(100.0 * op_human / len(ops), 1),
                "byMechanism": dict(sorted(op_by_mech.items())),
                "byAccounting": dict(sorted(op_by_acct.items())),
            },
        },
        "engines": ENGINE_MAP,
        "capabilityDomains": DOMAIN_MAP,
        "wp8PilotOperations": ops,
    }


def validate_map(doc: dict) -> list[str]:
    errs = []
    for label, items, mkey in [
        ("engine", doc.get("engines", []), "primary"),
        ("domain", doc.get("capabilityDomains", []), "primary"),
        ("wp8_op", doc.get("wp8PilotOperations", []), "mechanism"),
    ]:
        for it in items:
            m = it.get(mkey)
            if m not in VALID_MECHS:
                errs.append(f"BAD_MECHANISM {label} {it.get('id') or it.get('opId')}: {m}")
            if it.get("accounting") not in VALID_ACCT:
                errs.append(f"BAD_ACCOUNTING {label} {it.get('id') or it.get('opId')}: {it.get('accounting')}")
            uses_llm = (m == "MECH:M11") or bool(it.get("usesLlm"))
            if uses_llm and not (isinstance(it.get("llmJustification"), str) and len(it["llmJustification"].strip()) >= 20):
                errs.append(f"UNJUSTIFIED_LLM_ESCALATION {label} {it.get('id') or it.get('opId')} (LC-D40a requires llmJustification proving M01-M10 insufficient)")
    return errs


def main():
    p = argparse.ArgumentParser(description="Deterministic-First Computational Mechanism Classifier & Gate (LC-D40a)")
    p.add_argument("--check", action="store_true", help="CI check: validate mechanism map & enforce M11 llmJustification")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("build", help="Compile constitution/MECHANISM-MAP.json")
    sub.add_parser("summary", help="Print deterministic vs AI vs human breakdown")
    args = p.parse_args()

    if args.cmd == "build":
        doc = build_map()
        errs = validate_map(doc)
        if errs:
            for e in errs: print("FAIL", e)
            sys.exit(1)
        open(OUT_PATH, "w", encoding="utf-8").write(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
        s = doc["summary"]["wp8PilotOperations"]
        print(f"MECHANISM_MAP_BUILT {OUT_PATH} (WP8: {s['zeroAiDeterministic']}/{s['total']} = {s['zeroAiPercent']}% zero-AI deterministic, {s['llmEscalated']} LLM-escalated, {s['humanRetained']} human-retained)")
        sys.exit(0)
    if args.check:
        if not os.path.exists(OUT_PATH):
            print("FAIL MECHANISM_MAP_MISSING: run `python3 tools/mechanism_map.py build`")
            sys.exit(1)
        on_disk = json.load(open(OUT_PATH, encoding="utf-8"))
        errs = validate_map(on_disk)
        fresh = build_map()
        if on_disk != fresh:
            errs.append("MECHANISM_MAP_DRIFT: run `python3 tools/mechanism_map.py build`")
        if errs:
            for e in errs: print("FAIL", e)
            sys.exit(1)
        s = on_disk["summary"]["wp8PilotOperations"]
        print(f"MECHANISM_MAP_OK engines={on_disk['summary']['engines']['zeroAiDeterministic']}/12_zeroAI wp8_ops={s['zeroAiDeterministic']}/{s['total']} ({s['zeroAiPercent']}% zero-AI) llm={s['llmEscalated']} human={s['humanRetained']}")
        sys.exit(0)
    if args.cmd == "summary":
        print(json.dumps(json.load(open(OUT_PATH, encoding="utf-8"))["summary"], indent=2))
        sys.exit(0)
    p.print_help()
    sys.exit(2)


if __name__ == "__main__":
    main()
