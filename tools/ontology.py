#!/usr/bin/env python3
"""ontology.py - Unified Machine-Readable Ontology Compiler, Query CLI & CI Validator.

Compiles all 5 ontology layers of the KEYFLOW OS & KEY Living Constitution into one
zero-dependency queryable graph at constitution/ONTOLOGY.json:
  1. epistemic          - C01.6 truth classes (9) & source precedence rules
  2. conceptsAndTaxonomy- C02 KF-CONCEPT-001..042 (42), 7 naming axes, 6 prohibited synonyms, distinctions
  3. workforceAction    - Live schemas/kwm-verbs.json controlled verbs + KWM hierarchy & crosswalks
  4. businessAndSystem  - C08 12 Kernels & 25 Journeys, C06 12 Engines, C05 16 entity clusters & 12 domains
  5. keyCognition       - C04/C03 4 cognition axes, 7 maturity stages, 8 KEY execution stages, Neuro-Atlas

Usage:
  python3 tools/ontology.py build
  python3 tools/ontology.py --check
  python3 tools/ontology.py stats
  python3 tools/ontology.py query <term> [--json]
"""
import argparse
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(ROOT, "constitution", "ONTOLOGY.json")
C01_PATH = os.path.join(ROOT, "constitution", "chapters", "C01-mission-doctrine-and-claims.md")
C02_PATH = os.path.join(ROOT, "constitution", "chapters", "C02-governance-and-decisions.md")
C05_PATH = os.path.join(ROOT, "constitution", "chapters", "C05-architecture-and-code.md")
C08_PATH = os.path.join(ROOT, "constitution", "chapters", "C08-research-and-intelligence.md")
KWM_VERBS_PATH = os.path.join(ROOT, "schemas", "kwm-verbs.json")


def sha256_file(path: str) -> str:
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def parse_truth_classes():
    txt = open(C01_PATH, encoding="utf-8").read()
    idx = txt.find("## C01.6")
    sec = txt[idx:idx + 2500]
    rows = re.findall(r"^\|\s*\*\*([A-Z]+)\*\*\s*\|\s*([^|\n]+?)\s*\|$", sec, re.M)
    classes = [{"id": f"TRUTH:{code}", "code": code, "tag": f"[{code}]", "meaning": meaning.strip(), "sourceChapter": "C01.6"}
               for code, meaning in rows]
    assert len(classes) == 9, f"Expected 9 C01.6 truth classes, parsed {len(classes)}"
    precedence = [
        {"rank": 1, "tier": "reproduced or admitted proof"},
        {"rank": 2, "tier": "code, schema and migrations at a named revision"},
        {"rank": 3, "tier": "owner decisions in this constitution (LC-D and absorbed D-nnn rulings)"},
        {"rank": 4, "tier": "generated maps and audits"},
        {"rank": 5, "tier": "product and strategy specifications"},
        {"rank": 6, "tier": "historical documents"},
        {"rank": 7, "tier": "assumptions"},
    ]
    return {"truthClasses": classes, "currentStatePrecedence": precedence, "conflictRule": "Conflicts are recorded as [OPEN], never silently reconciled (C01.6)."}


def parse_concepts():
    txt = open(C02_PATH, encoding="utf-8").read()
    raw = re.findall(r"^\|\s*`?(KF-CONCEPT-\d{3})`?\s*\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|", txt, re.M)
    concepts = []
    for cid, name, status, definition in raw:
        m = re.search(r"\[(LC|PROVEN|IMPLEMENTED|TARGET|HISTORICAL|EXTERNAL|INFERENCE|OPEN|DEPRECATED)\]", status)
        tclass = m.group(1) if m else "TARGET"
        concepts.append({
            "id": cid,
            "name": name.strip().strip("`*"),
            "truthClass": tclass,
            "statusNote": status.strip(),
            "definition": definition.strip(),
            "sourceChapter": "C02",
        })
    assert len(concepts) == 42, f"Expected 42 KF-CONCEPT rows in C02, parsed {len(concepts)}"

    naming_axes = [
        {"id": "AXIS:IDENTITY", "name": "IDENTITY", "role": "Unique canonical identifier & immutable semantic entity"},
        {"id": "AXIS:LAYER", "name": "LAYER", "role": "Architectural stratum (kernel, domain, surface, control-plane)"},
        {"id": "AXIS:OWNER", "name": "OWNER", "role": "Single semantic owner module or governance authority"},
        {"id": "AXIS:STATUS", "name": "STATUS", "role": "Lifecycle / epistemic posture (C01.6 truth class)"},
        {"id": "AXIS:SCOPE", "name": "SCOPE", "role": "Tenant, business, user, platform, or global boundary"},
        {"id": "AXIS:TEMPORALITY", "name": "TEMPORALITY", "role": "Point-in-time snapshot vs live projection vs durable history"},
        {"id": "AXIS:AUTHORITY", "name": "AUTHORITY", "role": "Binding constitutional law vs analytical proposal vs execution clearance"},
    ]
    prohibited_synonyms = [
        {"term": "BeliefVersion", "useInstead": "KF-CONCEPT-004", "reason": "Prohibited synonym (LIB-01907 §6 / C11.9)"},
        {"term": "FactRevision", "useInstead": "KF-CONCEPT-004", "reason": "Prohibited synonym (LIB-01907 §6 / C11.9)"},
        {"term": "TruthRevision", "useInstead": "KF-CONCEPT-004", "reason": "Prohibited synonym (LIB-01907 §6 / C11.9)"},
        {"term": "GenomeRevisionRecord", "useInstead": "KF-CONCEPT-003", "reason": "Prohibited synonym (LIB-01907 §6 / C11.9)"},
        {"term": "KnowledgeApproval", "useInstead": "KF-CONCEPT-005", "reason": "Prohibited synonym (LIB-01907 §6 / C11.9)"},
        {"term": "LearningConfidenceGate", "useInstead": "KF-CONCEPT-003", "reason": "Prohibited synonym (LIB-01907 §6 / C11.9)"},
    ]
    distinctions = [
        {"id": "DIST:01", "left": "Membership", "right": "Ultimate Ownership", "rule": "Membership is sole tenant access authority (D-104); Business.ownerId alone is refused (C03.10, C08.1)."},
        {"id": "DIST:02", "left": "Human Authority", "right": "KEY Autonomy", "rule": "Human permission/role authority is strictly distinct from KEY delegation/autonomy ceilings (K2 vs K3)."},
        {"id": "DIST:03", "left": "Risk / Impact Tier", "right": "Control Requirement", "rule": "Risk tier is an input, never identical to the required control/evidence envelope (K3)."},
        {"id": "DIST:04", "left": "Approval", "right": "Clearance", "rule": "Approval is human/policy consent evidence; Clearance is exact-action, non-stale authorization to execute."},
        {"id": "DIST:05", "left": "Clearance", "right": "Execution Claim", "rule": "Clearance authorizes an action; Execution Claim is the atomic concurrency lock owning execution (K11)."},
        {"id": "DIST:06", "left": "Idempotency", "right": "Execution Ownership", "rule": "Queue/request dedupe is transport hygiene, not system-wide single-execution ownership (K11)."},
        {"id": "DIST:07", "left": "Business Blueprint", "right": "Business Genome", "rule": "Blueprint is onboarding/formation structure (KF-CONCEPT-002); Genome is living believed state (KF-CONCEPT-003)."},
        {"id": "DIST:08", "left": "Module Readiness", "right": "Action Authorization", "rule": "A configured/ready module never implies authorization to mutate state or call external providers."},
        {"id": "DIST:09", "left": "Projection", "right": "Authoritative Truth", "rule": "Read projections/caches may lag or synthesize and never override authoritative ledgers (LIB-01907)."},
        {"id": "DIST:10", "left": "Learning", "right": "Authority", "rule": "Observed learning/confidence updates never self-grant execution or policy authority (D-336 / LIB-01907)."},
    ]
    return {
        "concepts": concepts,
        "namingAxes": naming_axes,
        "prohibitedSynonyms": prohibited_synonyms,
        "distinctions": distinctions,
    }


def parse_workforce_action():
    kwm = json.load(open(KWM_VERBS_PATH, encoding="utf-8"))
    verb_domains = []
    all_verbs = []
    seen_v = set()
    for dom, verbs in kwm.get("domains", {}).items():
        verb_domains.append({"id": f"KWM-VDOM:{dom}", "domain": dom, "verbs": list(verbs)})
        for v in verbs:
            if v not in seen_v:
                seen_v.add(v)
                all_verbs.append({"id": f"KWM-VERB:{v}", "verb": v, "domains": [dom]})
            else:
                next(x for x in all_verbs if x["verb"] == v)["domains"].append(dom)
    return {
        "kwmVerbsSource": "schemas/kwm-verbs.json",
        "kwmVerbsSha256": sha256_file(KWM_VERBS_PATH),
        "hierarchy": ["occupation", "task", "DWA", "operation"],
        "automationClasses": ["AUTOMATE", "ASSIST", "HUMAN_ONLY"],
        "crosswalkStandards": ["O*NET 31.0", "ISCO-08", "ESCO", "Caribbean/Trinidad & Tobago"],
        "verbDomains": verb_domains,
        "verbs": all_verbs,
        "legalGateStandard": "LC-D8 (primary instrument/official publication in force; secondary overviews HOLD)",
        "sourceChapter": "C07",
    }


def parse_business_and_system():
    c08 = open(C08_PATH, encoding="utf-8").read()
    # Parse 12 kernels from C08.1 table
    k_rows = re.findall(r"^\|\s*`(K\d+)`\s+([^|\n]+?)\s*\|\s*`(KF-KERNEL-\d{3})`\s*\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|\s*([^|\n]+?)\s*\|$", c08, re.M)
    kernels = []
    for kshort, kname, kid, scope, jcol, notes in k_rows:
        jrefs = sorted(set(re.findall(r"\bJ(\d+)\b", jcol)), key=int)
        kernels.append({
            "id": kid,
            "shortId": kshort,
            "name": kname.strip(),
            "ownedScope": scope.strip(),
            "linkedJourneys": [f"KF-JOURNEY-{int(n):03d}" for n in jrefs],
            "notes": notes.strip(),
            "sourceChapter": "C08.1",
        })
    assert len(kernels) == 12, f"Expected 12 kernels in C08.1, parsed {len(kernels)}"

    # Parse 25 canonical journeys from C08.1 line 31
    m_j = re.search(r"\*\*25 canonical journeys[^*]+\*\*\s*(.+?)\*\*Explicit boundary rule", c08)
    assert m_j, "Could not locate 25 canonical journeys line in C08.1"
    j_pairs = re.findall(r"\((\d+)\)\s*([^,]+?)(?:,\s*(?=\(\d+\))|\.\s*$)", m_j.group(1).strip())
    journeys = [
        {"id": f"KF-JOURNEY-{int(num):03d}", "shortId": f"J{num}", "name": name.strip().rstrip("."), "sourceChapter": "C08.1"}
        for num, name in j_pairs
    ]
    assert len(journeys) == 25, f"Expected 25 journeys in C08.1, parsed {len(journeys)}"

    constellations = [
        {"id": "CONST:A", "name": "Birth / Authority / Governance / Action", "journeys": ["KF-JOURNEY-001", "KF-JOURNEY-025", "KF-JOURNEY-015", "KF-JOURNEY-002", "KF-JOURNEY-006"]},
        {"id": "CONST:B", "name": "Knowledge / Intelligence / Action", "journeys": ["KF-JOURNEY-001", "KF-JOURNEY-016", "KF-JOURNEY-017", "KF-JOURNEY-002", "KF-JOURNEY-006"]},
        {"id": "CONST:C", "name": "Customer -> Revenue", "journeys": ["KF-JOURNEY-009", "KF-JOURNEY-003", "KF-JOURNEY-004", "KF-JOURNEY-010", "KF-JOURNEY-021", "KF-JOURNEY-007"]},
        {"id": "CONST:D", "name": "Commitment -> Delivery", "journeys": ["KF-JOURNEY-011", "KF-JOURNEY-008", "KF-JOURNEY-012", "KF-JOURNEY-023", "KF-JOURNEY-007"]},
        {"id": "CONST:E", "name": "External Reality", "journeys": ["KF-JOURNEY-013", "KF-JOURNEY-014", "KF-JOURNEY-018"]},
        {"id": "CONST:F", "name": "Platform Survival", "journeys": ["KF-JOURNEY-018", "KF-JOURNEY-019", "KF-JOURNEY-020", "KF-JOURNEY-024"]},
    ]
    engines = [
        {"id": "ENGINE:E1", "name": "E1-CHAINED-COMMERCE", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E2", "name": "E2-SERIALIZED-WARRANTY", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E3", "name": "E3-FIELD-DISPATCH", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E4", "name": "E4-AUTHORITY-MATRIX", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E5", "name": "E5-BOARD-PACK", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E6", "name": "E6-COMPLIANCE-REGISTERS", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E7", "name": "E7-PRIVACY-RBAC-RAG", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E8", "name": "E8-RELATIONSHIP-CRM", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E9", "name": "E9-DETERMINISTIC-KEY", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E10", "name": "E10-SOCIAL-CREATIVE-CONNECTOR-HUB", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E11", "name": "E11-MEETING-SECRETARY", "sourceChapter": "C06.17"},
        {"id": "ENGINE:E12", "name": "E12-JOURNEY-MAPS-REGISTRY", "sourceChapter": "C06.17"},
    ]
    entity_clusters = [
        "Identity", "Profile/Genome", "CRM", "Commerce", "Bookings/Calendar", "Projects/Time",
        "Finance", "Inventory/Marketplace", "Communications", "Marketing", "AI/Autonomy/Cortex",
        "Genome/Intelligence", "Governance/Compliance", "Connectors", "Operating Kernel", "Community",
    ]
    capability_domains = [
        {"id": "DOMAIN:SALES_CRM", "name": "Sales & CRM", "flowTools": 42, "cortexCaps": 17},
        {"id": "DOMAIN:MARKETING_CONTENT", "name": "Marketing & Content", "flowTools": 32, "cortexCaps": 22},
        {"id": "DOMAIN:COMMERCE_FULFILLMENT", "name": "Commerce & Fulfillment", "flowTools": 47, "cortexCaps": 15},
        {"id": "DOMAIN:FINANCE_ACCOUNTING", "name": "Finance & Accounting", "flowTools": 36, "cortexCaps": 10},
        {"id": "DOMAIN:OPERATIONS_DELIVERY", "name": "Operations & Delivery", "flowTools": 45, "cortexCaps": 36},
        {"id": "DOMAIN:SCHEDULING_BOOKINGS", "name": "Scheduling & Bookings", "flowTools": 14, "cortexCaps": 22},
        {"id": "DOMAIN:SUPPORT_COMMS", "name": "Support & Comms", "flowTools": 13, "cortexCaps": 38},
        {"id": "DOMAIN:LEGAL_GOVERNANCE", "name": "Legal/Contracts/Governance", "flowTools": 28, "cortexCaps": 0},
        {"id": "DOMAIN:ANALYTICS_STRATEGY", "name": "Analytics & Strategy", "flowTools": 18, "cortexCaps": 37},
        {"id": "DOMAIN:PEOPLE_HR", "name": "People & HR", "flowTools": 4, "cortexCaps": 0},
        {"id": "DOMAIN:ASSETS_DOCUMENTS", "name": "Assets & Documents", "flowTools": 7, "cortexCaps": 0},
        {"id": "DOMAIN:ADMIN_SETTINGS", "name": "Admin & Settings", "flowTools": 0, "cortexCaps": 10},
    ]
    return {
        "rootEntity": "Business",
        "prismaModelCount": 441,
        "entityClusters": [{"id": f"CLUSTER:{i+1:02d}", "name": c, "sourceChapter": "C05.3"} for i, c in enumerate(entity_clusters)],
        "capabilityDomains": capability_domains,
        "liveCapabilityTotal": 493,
        "kernels": kernels,
        "journeys": journeys,
        "journeyBoundaryNote": "25 canonical journeys in C08.1 (LIB-00546); J26 open variance tracked in C08.6 [OPEN].",
        "constellations": constellations,
        "engines": engines,
    }


def parse_key_cognition():
    return {
        "cognitionAxes": [
            {"id": "KEY-AXIS:PERSONA", "name": "Persona", "role": "Communicative / role framing (never a permissions gate)", "sourceChapter": "C03.11"},
            {"id": "KEY-AXIS:EXPERTISE_LENS", "name": "ExpertiseLens", "role": "Deterministic domain lens derived from JobRole names with generalist fallback (PR #51)", "sourceChapter": "C03.11"},
            {"id": "KEY-AXIS:REASONING_MODE", "name": "ReasoningMode", "role": "7 analytical reasoning modes", "sourceChapter": "C03.11"},
            {"id": "KEY-AXIS:MODULE", "name": "Module", "role": "Active product/domain module context", "sourceChapter": "C03.11"},
        ],
        "executionSeparationStages": [
            "observation", "reasoning", "proposal", "capability_selection",
            "governance", "approval", "execution", "learning",
        ],
        "maturityStages": [
            {"id": "KEY-STAGE:1", "stage": 1, "name": "Contained", "summary": "KEY switched fully off with nothing left showing"},
            {"id": "KEY-STAGE:2", "stage": 2, "name": "Bounded", "summary": "Every way into KEY goes through one action boundary"},
            {"id": "KEY-STAGE:3", "stage": 3, "name": "Grounded assistant", "summary": "KEY on with real model, cites sources, human confirms"},
            {"id": "KEY-STAGE:4", "stage": 4, "name": "Persistent operator", "summary": "Objectives held across sessions; approved actions execute exactly once"},
            {"id": "KEY-STAGE:5", "stage": 5, "name": "Converged", "summary": "One runtime under chat, query, reasoning, voice with safe recovery"},
            {"id": "KEY-STAGE:6", "stage": 6, "name": "Personal KEY", "summary": "One KEY identity across devices and businesses with isolated scope"},
            {"id": "KEY-STAGE:7", "stage": 7, "name": "Governed self-improvement", "summary": "KEY proposes changes to itself; humans rule on each (D-336)"},
        ],
        "neuroAtlasCoverage": {"totalSections": 45, "strong": 22, "partial": 19, "weak": 3, "missing": 1, "sourceChapter": "C05.8"},
        "missionAcceptanceCriteriaCount": 16,
        "sourceChapter": "C04",
    }


def parse_computational_mechanisms():
    mechanisms = [
        {"id": "MECH:M01", "tier": 1, "code": "deterministic_code", "category": "zero_ai_deterministic", "name": "Deterministic Logic & Finite State Machines", "examples": "double-entry accounting, transition guards, CAS/idempotency locks, arithmetic"},
        {"id": "MECH:M02", "tier": 2, "code": "rules_engine", "category": "zero_ai_deterministic", "name": "Declarative Rule & Policy Engines", "examples": "OPA/Rego authority, consent, tax/VAT, compliance & eligibility checks"},
        {"id": "MECH:M03", "tier": 3, "code": "optimization_solver", "category": "zero_ai_deterministic", "name": "Constraint Satisfaction & Mathematical Optimization", "examples": "OR-Tools dispatch routing, clinic/HVAC scheduling, shift & inventory optimization"},
        {"id": "MECH:M04", "tier": 4, "code": "durable_workflow", "category": "zero_ai_deterministic", "name": "Durable Event-Driven Workflows & Sagas", "examples": "multi-day statecharts, timers, retries, compensation rollbacks, BullMQ/Temporal"},
        {"id": "MECH:M05", "tier": 5, "code": "knowledge_graph_ontology", "category": "zero_ai_deterministic", "name": "Knowledge Graphs & Semantic Ontologies", "examples": "Business Graph traversal, impact analysis, lineage, ONTOLOGY.json queries"},
        {"id": "MECH:M06", "tier": 6, "code": "classical_statistics", "category": "zero_ai_deterministic", "name": "Classical Statistics, Time-Series & Anomaly Detection", "examples": "cash-flow forecasting, Z-scores, churn survival curves, margin/anomaly alerts"},
        {"id": "MECH:M07", "tier": 7, "code": "deterministic_search", "category": "zero_ai_deterministic", "name": "Deterministic Search, Indexing & Ranking", "examples": "PostgreSQL tsvector, BM25, trigram fuzzy matching, exact faceted filters"},
        {"id": "MECH:M08", "tier": 8, "code": "decision_tree_heuristic", "category": "zero_ai_deterministic", "name": "Decision Trees, Scoring Matrices & Heuristics", "examples": "explainable lead/risk scoring, triage priority queues, SLA escalation"},
        {"id": "MECH:M09", "tier": 9, "code": "static_analysis_verifier", "category": "zero_ai_deterministic", "name": "Static Analysis, Formal Verification & Simulation", "examples": "pre_attack.py corpus replay, depth_check.py, ratchets, property/mutation tests"},
        {"id": "MECH:M10", "tier": 10, "code": "deterministic_compiler", "category": "zero_ai_deterministic", "name": "Deterministic Compilers & Document Generators", "examples": "tax invoices, contracts, board packs, compliance registers, lc_sync.py bundle"},
        {"id": "MECH:M11", "tier": 11, "code": "language_model", "category": "probabilistic_language", "name": "Language Models (KEY — Gated Escalation Only)", "examples": "unstructured voice/WhatsApp/email parsing, summarization, creative copy; REQUIRES llmJustification proving M01-M10 insufficient"},
        {"id": "MECH:M12", "tier": 12, "code": "human_judgement", "category": "human_authority", "name": "Human Judgement & Licensed Authority", "examples": "licensed clinical/legal rulings, physical humanAttestation, ethical/policy approvals (D-336, LC-D8)"},
    ]
    accounting = [
        {"id": "ACCT:ELIMINATED", "code": "eliminated", "meaning": "Duty removed entirely by product/process redesign"},
        {"id": "ACCT:AUTOMATED", "code": "automated", "meaning": "Executed end-to-end by zero-AI deterministic mechanisms (M01-M10)"},
        {"id": "ACCT:AI_ASSISTED", "code": "ai_assisted", "meaning": "Deterministic core (M01-M10) paired with justified thin language layer (M11)"},
        {"id": "ACCT:HUMAN_RETAINED", "code": "human_retained", "meaning": "Retained by human actor/licensed authority (M12)"},
        {"id": "ACCT:NEW_WORK_CREATED", "code": "new_work_created", "meaning": "New oversight, audit, calibration, or governance work created by automation"},
    ]
    return {
        "escalationLaw": "Deterministic-First (LC-D7c / LC-D40a / C01.10): select lowest-tier mechanism M01-M10 capable of solving the task; M11 (language_model) requires explicit llmJustification; never use M11 for arithmetic, ledgers, permissions, or state guards.",
        "mechanisms": mechanisms,
        "fiveWayAccounting": accounting,
        "sourceChapter": "C01.10",
    }


def parse_architectural_genome():
    swe_domains = [
        {"id": "SWE:D01", "num": 1, "name": "Organisation", "concepts": "files, folders, naming conventions, directory trees"},
        {"id": "SWE:D02", "num": 2, "name": "Modularity", "concepts": "modules, packages, components, encapsulation"},
        {"id": "SWE:D03", "num": 3, "name": "Architecture", "concepts": "layers, boundaries, kernels, domains"},
        {"id": "SWE:D04", "num": 4, "name": "Relationships", "concepts": "dependencies, coupling, cohesion, dependency graphs"},
        {"id": "SWE:D05", "num": 5, "name": "Abstraction", "concepts": "interfaces, inheritance, composition, polymorphism"},
        {"id": "SWE:D06", "num": 6, "name": "Data", "concepts": "schemas, entities, relationships, normalisation"},
        {"id": "SWE:D07", "num": 7, "name": "Logic", "concepts": "functions, conditions, algorithms, decision trees"},
        {"id": "SWE:D08", "num": 8, "name": "State", "concepts": "state machines, transitions, lifecycle management"},
        {"id": "SWE:D09", "num": 9, "name": "Communication", "concepts": "APIs, events, messages, protocols"},
        {"id": "SWE:D10", "num": 10, "name": "Execution", "concepts": "processes, threads, queues, concurrency"},
        {"id": "SWE:D11", "num": 11, "name": "Scalability", "concepts": "horizontal/vertical scaling, partitioning, 12 scale axes"},
        {"id": "SWE:D12", "num": 12, "name": "Performance", "concepts": "caching, indexing, latency, resource optimisation"},
        {"id": "SWE:D13", "num": 13, "name": "Reliability", "concepts": "fault tolerance, recovery, redundancy"},
        {"id": "SWE:D14", "num": 14, "name": "Security", "concepts": "authentication, authorisation, isolation, permissions"},
        {"id": "SWE:D15", "num": 15, "name": "Validation", "concepts": "types, schemas, constraints, invariants"},
        {"id": "SWE:D16", "num": 16, "name": "Testing", "concepts": "unit, integration, regression, end-to-end testing"},
        {"id": "SWE:D17", "num": 17, "name": "Observability", "concepts": "logs, metrics, traces, auditing"},
        {"id": "SWE:D18", "num": 18, "name": "Evolution", "concepts": "versioning, migrations, refactoring, compatibility"},
        {"id": "SWE:D19", "num": 19, "name": "Governance", "concepts": "policies, enforcement, ownership, compliance"},
        {"id": "SWE:D20", "num": 20, "name": "Intelligence", "concepts": "reasoning, planning, memory, orchestration, evaluation"},
    ]
    fitness_functions = [
        {"id": "FIT:01", "principle": "No circular dependencies", "mechanism": "Automated Tarjan SCC dependency graph ratchet (ARCH-DAG-02)"},
        {"id": "FIT:02", "principle": "Domain isolation", "mechanism": "Import boundary restrictions & ADR-0001 cortex import guard"},
        {"id": "FIT:03", "principle": "No unauthorised access", "mechanism": "Global default-deny AuthGuard, ModuleScopeGuard & 347-table PostgreSQL RLS"},
        {"id": "FIT:04", "principle": "No invalid states", "mechanism": "State machines, DB constraints & Decimal(18,4) money columns"},
        {"id": "FIT:05", "principle": "No duplicate execution", "mechanism": "KeyActionBoundaryService idempotency keys & uniqueness constraints"},
        {"id": "FIT:06", "principle": "No undocumented public interfaces", "mechanism": "DTO contract validation & env-documented.spec.ts"},
        {"id": "FIT:07", "principle": "No incompatible updates", "mechanism": "API compatibility & typed contract tests"},
        {"id": "FIT:08", "principle": "No untraceable changes", "mechanism": "Git history, LC-D42 merge receipts & immutable audit logs"},
        {"id": "FIT:09", "principle": "No conflicting agent writes", "mechanism": "Lane isolation, sync_push.sh, leases & GitHub Merge Queue"},
        {"id": "FIT:10", "principle": "No false greens", "mechanism": "Negative controls, ci-verdict.spec.mjs & non-vacuous eval harness"},
        {"id": "FIT:11", "principle": "No silent architectural degradation", "mechanism": "100+ shrink-only monotonic ratchets & RR-ARCH-SCAN-CI"},
        {"id": "FIT:12", "principle": "No unverified deployment", "mechanism": "Mandatory CI/CD admission gates & human-only production deploy (D-239/D-240)"},
    ]
    bio_coherence_laws = [
        {"id": "COHERE:DNA", "analogy": "DNA & Epigenetics", "softwareMechanism": "Immutable canonical genome (ONTOLOGY + RULES-LEDGER) + O(1) lazy expression + write-time CI proofreading"},
        {"id": "COHERE:CIRCUIT", "analogy": "Electrical Circuits & Reflexes", "softwareMechanism": "Insulated unidirectional DAG + typed Event Bus + millisecond zero-AI reflexes (M01-M10) + Action Boundary fuses"},
        {"id": "COHERE:OPTICS", "analogy": "Light & Optical Coherence", "softwareMechanism": "Phase-locked Single Source of Truth + O(1) compiled SYSTEM-GRAPH.json + tenant-isolated RLS channels"},
        {"id": "COHERE:HOMEOSTASIS", "analogy": "Cybernetic Homeostasis", "softwareMechanism": "Live proprioception (/admin/ops + RR-ARCH-SCAN-CI) + immune negative controls + closed-loop drift repair"},
    ]
    scalability_axes = [
        "Computational", "Data", "Functional", "Structural", "Organisational", "Agentic",
        "Industrial", "Geographic", "Cognitive", "Operational", "Economic", "Temporal",
    ]
    return {
        "governingPrinciple": "Use structure to guide intelligence (ICM), intelligence to resolve uncertainty (M11), and deterministic code to enforce everything that can be formally specified (M01-M10 + 20 SWE Domains).",
        "sweDomains": swe_domains,
        "fitnessFunctions": fitness_functions,
        "bioCoherenceLaws": bio_coherence_laws,
        "scalabilityAxes": scalability_axes,
        "sourceChapter": "C05.14",
    }


def parse_context_engineering():
    icm_layers = [
        {"id": "ICM:L0", "level": 0, "name": "Identity", "function": "Project purpose, authority precedence, and stateless agent orientation"},
        {"id": "ICM:L1", "level": 1, "name": "Routing", "function": "O(1) deterministic routing to only relevant domains, modules, tools, and rules"},
        {"id": "ICM:L2", "level": 2, "name": "Stage Contracts", "function": "Validated machine-readable inputs, outputs, authority class, and RED->GREEN acceptance criteria"},
        {"id": "ICM:L3", "level": 3, "name": "References", "function": "Progressive-disclosure knowledge bundles, standards, and ontology references"},
        {"id": "ICM:L4", "level": 4, "name": "Working Artifacts", "function": "Typed, versioned, SHA-256 hash-verified persistent artifacts and edit surfaces"},
    ]
    icm_forms = [
        {"id": "ICM-FORM:PIPELINE", "name": "Pipeline", "meaning": "Sequential stage-contracted operations (e.g. R&D -> RED test -> implementation -> LC-D42 merge)"},
        {"id": "ICM-FORM:UMBRELLA", "name": "Umbrella", "meaning": "Parent structure coordinating independent non-overlapping lanes (Product, Atlas, Constitution)"},
        {"id": "ICM-FORM:RECORD_LIBRARY", "name": "Record Library", "meaning": "Structured indexed collections (businesses, 2,211 Workforce Atlas occupations, receipts)"},
        {"id": "ICM-FORM:KNOWLEDGE_BUNDLE", "name": "Knowledge Bundle", "meaning": "Reusable compiled rules, research dossiers, and operating principles (Living Constitution)"},
        {"id": "ICM-FORM:CONTEXT_MAP", "name": "Context Map", "meaning": "Machine-readable network of dependencies, blast radius, and responsibilities (SYSTEM-GRAPH + ONTOLOGY)"},
    ]
    rnd_dispositions = [
        "ALREADY_IN_CODE",
        "PROMOTE_TO_CODE_NOW",
        "DEFERRED_POST_V1",
        "METAPHOR_ONLY",
    ]
    return {
        "methodology": "Interpretable Context Methodology (ICM, arXiv:2603.16021) extended with KEYFLOWOS executable constitutional enforcement (LC-D56b)",
        "icmLayers": icm_layers,
        "structuralForms": icm_forms,
        "antiShelfDispositions": rnd_dispositions,
        "sourceChapter": "C05.14",
    }


def build_ontology_doc() -> dict:
    ep = parse_truth_classes()
    ct = parse_concepts()
    wa = parse_workforce_action()
    bs = parse_business_and_system()
    kc = parse_key_cognition()
    cm = parse_computational_mechanisms()
    ag = parse_architectural_genome()
    ce = parse_context_engineering()

    nodes = []
    edges = []

    def add_node(nid, kind, layer, label, truth_class, src_ch):
        nodes.append({"id": nid, "kind": kind, "layer": layer, "label": label, "truthClass": truth_class, "sourceChapter": src_ch})

    # Layer 1 nodes
    for tc in ep["truthClasses"]:
        add_node(tc["id"], "truth_class", "epistemic", tc["code"], "LC", tc["sourceChapter"])

    # Layer 2 nodes & edges
    for c in ct["concepts"]:
        add_node(c["id"], "concept", "conceptsAndTaxonomy", c["name"], c["truthClass"], c["sourceChapter"])
        edges.append({"from": c["id"], "rel": "CONSTRAINED_BY_TRUTH_CLASS", "to": f"TRUTH:{c['truthClass']}", "sourceChapter": "C02"})
    for ax in ct["namingAxes"]:
        add_node(ax["id"], "naming_axis", "conceptsAndTaxonomy", ax["name"], "HISTORICAL", "C11.9")
    for ps in ct["prohibitedSynonyms"]:
        pid = f"PROHIBITED:{ps['term']}"
        add_node(pid, "prohibited_synonym", "conceptsAndTaxonomy", ps["term"], "DEPRECATED", "C11.9")
        edges.append({"from": pid, "rel": "PROHIBITED_IN_FAVOR_OF", "to": ps["useInstead"], "sourceChapter": "C11.9"})
    for dist in ct["distinctions"]:
        add_node(dist["id"], "distinction", "conceptsAndTaxonomy", f"{dist['left']} != {dist['right']}", "LC", "C08.1")

    # Layer 3 nodes & edges
    for vd in wa["verbDomains"]:
        add_node(vd["id"], "kwm_verb_domain", "workforceAction", vd["domain"], "LC", "C07.1")
    for v in wa["verbs"]:
        add_node(v["id"], "kwm_verb", "workforceAction", v["verb"], "LC", "C07.1")
        for dom in v["domains"]:
            edges.append({"from": v["id"], "rel": "IN_VERB_DOMAIN", "to": f"KWM-VDOM:{dom}", "sourceChapter": "C07.1"})

    # Layer 4 nodes & edges
    add_node("ENTITY:Business", "root_entity", "businessAndSystem", "Business", "IMPLEMENTED", "C05.3")
    for cl in bs["entityClusters"]:
        add_node(cl["id"], "entity_cluster", "businessAndSystem", cl["name"], "IMPLEMENTED", cl["sourceChapter"])
        edges.append({"from": cl["id"], "rel": "ROOTED_AT", "to": "ENTITY:Business", "sourceChapter": "C05.3"})
    for dm in bs["capabilityDomains"]:
        add_node(dm["id"], "capability_domain", "businessAndSystem", dm["name"], "IMPLEMENTED", "C05.8")
    for j in bs["journeys"]:
        add_node(j["id"], "journey", "businessAndSystem", j["name"], "HISTORICAL", j["sourceChapter"])
    for k in bs["kernels"]:
        add_node(k["id"], "kernel", "businessAndSystem", k["name"], "HISTORICAL", k["sourceChapter"])
        for jid in k["linkedJourneys"]:
            edges.append({"from": k["id"], "rel": "GOVERNS_JOURNEY", "to": jid, "sourceChapter": "C08.1"})
    for cs in bs["constellations"]:
        add_node(cs["id"], "constellation", "businessAndSystem", cs["name"], "HISTORICAL", "C08.1")
        for jid in cs["journeys"]:
            edges.append({"from": cs["id"], "rel": "GROUPS_JOURNEY", "to": jid, "sourceChapter": "C08.1"})
    for eng in bs["engines"]:
        add_node(eng["id"], "engine", "businessAndSystem", eng["name"], "IMPLEMENTED", eng["sourceChapter"])

    # Layer 5 nodes & edges
    for ax in kc["cognitionAxes"]:
        add_node(ax["id"], "cognition_axis", "keyCognition", ax["name"], "IMPLEMENTED", ax["sourceChapter"])
    for st in kc["maturityStages"]:
        add_node(st["id"], "maturity_stage", "keyCognition", st["name"], "TARGET", "C06.17")
        if st["stage"] > 1:
            edges.append({"from": f"KEY-STAGE:{st['stage']-1}", "rel": "PRECEDES_STAGE", "to": st["id"], "sourceChapter": "C06.17"})

    # Layer 6 nodes & escalation edges (LC-D7c / LC-D40a)
    for m in cm["mechanisms"]:
        add_node(m["id"], "computational_mechanism", "computationalMechanisms", m["code"], "LC", "C01.10")
        if m["tier"] > 1:
            edges.append({"from": f"MECH:M{m['tier']-1:02d}", "rel": "ESCALATES_TO", "to": m["id"], "sourceChapter": "C01.10"})
    for ac in cm["fiveWayAccounting"]:
        add_node(ac["id"], "automation_accounting", "computationalMechanisms", ac["code"], "LC", "C01.10")

    # Layer 7 nodes (LC-D56a Architectural Genome)
    for sd in ag["sweDomains"]:
        add_node(sd["id"], "swe_domain", "architecturalGenome", sd["name"], "LC", "C05.14")
    for ff in ag["fitnessFunctions"]:
        add_node(ff["id"], "fitness_function", "architecturalGenome", ff["principle"], "LC", "C05.14")
    for bc in ag["bioCoherenceLaws"]:
        add_node(bc["id"], "bio_coherence_law", "architecturalGenome", bc["analogy"], "LC", "C05.14")

    # Layer 8 nodes & routing edges (LC-D56b ICM Context Engineering)
    for il in ce["icmLayers"]:
        add_node(il["id"], "icm_layer", "contextEngineering", il["name"], "LC", "C05.14")
        if il["level"] > 0:
            edges.append({"from": f"ICM:L{il['level']-1}", "rel": "ROUTES_TO_LAYER", "to": il["id"], "sourceChapter": "C05.14"})
    for fm in ce["structuralForms"]:
        add_node(fm["id"], "icm_form", "contextEngineering", fm["name"], "LC", "C05.14")

    return {
        "schema": "peopleworks.lc.ontology.v1",
        "ownerDecision": "LC-D11 / LC-D33 / LC-D40 / LC-D56",
        "sources": {
            "C01": sha256_file(C01_PATH)[:12],
            "C02": sha256_file(C02_PATH)[:12],
            "C05": sha256_file(C05_PATH)[:12],
            "C08": sha256_file(C08_PATH)[:12],
            "kwmVerbs": sha256_file(KWM_VERBS_PATH),
        },
        "summary": {
            "layers": 8,
            "nodeCount": len(nodes),
            "edgeCount": len(edges),
            "truthClasses": len(ep["truthClasses"]),
            "canonicalConcepts": len(ct["concepts"]),
            "prohibitedSynonyms": len(ct["prohibitedSynonyms"]),
            "distinctions": len(ct["distinctions"]),
            "kwmVerbDomains": len(wa["verbDomains"]),
            "kwmVerbs": len(wa["verbs"]),
            "kernels": len(bs["kernels"]),
            "journeys": len(bs["journeys"]),
            "engines": len(bs["engines"]),
            "entityClusters": len(bs["entityClusters"]),
            "capabilityDomains": len(bs["capabilityDomains"]),
            "cognitionAxes": len(kc["cognitionAxes"]),
            "maturityStages": len(kc["maturityStages"]),
            "computationalMechanisms": len(cm["mechanisms"]),
            "fiveWayAccounting": len(cm["fiveWayAccounting"]),
            "sweDomains": len(ag["sweDomains"]),
            "fitnessFunctions": len(ag["fitnessFunctions"]),
            "bioCoherenceLaws": len(ag["bioCoherenceLaws"]),
            "icmLayers": len(ce["icmLayers"]),
            "icmForms": len(ce["structuralForms"]),
        },
        "layers": {
            "epistemic": ep,
            "conceptsAndTaxonomy": ct,
            "workforceAction": wa,
            "businessAndSystem": bs,
            "keyCognition": kc,
            "computationalMechanisms": cm,
            "architecturalGenome": ag,
            "contextEngineering": ce,
        },
        "graph": {
            "nodes": nodes,
            "edges": edges,
        },
    }


def validate_ontology(doc: dict) -> list[str]:
    errs = []
    if doc.get("schema") != "peopleworks.lc.ontology.v1":
        errs.append("BAD_SCHEMA")
    graph = doc.get("graph") or {}
    nodes = graph.get("nodes") or []
    edges = graph.get("edges") or []

    ids = [n.get("id") for n in nodes]
    if len(ids) != len(set(ids)):
        seen = set()
        for i in ids:
            if i in seen:
                errs.append(f"DUPLICATE_NODE_ID {i}")
            seen.add(i)
    id_set = set(ids)

    for e in edges:
        if e.get("from") not in id_set:
            errs.append(f"DANGLING_EDGE_FROM {e.get('from')} -> {e.get('to')}")
        if e.get("to") not in id_set:
            errs.append(f"DANGLING_EDGE_TO {e.get('from')} -> {e.get('to')}")

    layers = doc.get("layers") or {}
    ct = layers.get("conceptsAndTaxonomy") or {}
    prohibited = {p["term"].lower() for p in ct.get("prohibitedSynonyms", [])}
    for c in ct.get("concepts", []):
        if c.get("name", "").lower() in prohibited:
            errs.append(f"PROHIBITED_SYNONYM_COLLISION {c['id']} ({c['name']})")

    wa = layers.get("workforceAction") or {}
    live_kwm_sha = sha256_file(KWM_VERBS_PATH)
    if wa.get("kwmVerbsSha256") != live_kwm_sha:
        errs.append(f"KWM_VERBS_STALE ontology={wa.get('kwmVerbsSha256')} live={live_kwm_sha}")

    # Verify minimum layer completeness across all 8 layers
    s = doc.get("summary") or {}
    expected_mins = [
        ("truthClasses", 9), ("canonicalConcepts", 42), ("kernels", 12),
        ("journeys", 25), ("kwmVerbDomains", 13), ("entityClusters", 16),
        ("capabilityDomains", 12), ("cognitionAxes", 4),
        ("computationalMechanisms", 12), ("fiveWayAccounting", 5),
        ("sweDomains", 20), ("fitnessFunctions", 12), ("bioCoherenceLaws", 4),
        ("icmLayers", 5), ("icmForms", 5),
    ]
    for k, mn in expected_mins:
        if s.get(k, 0) < mn:
            errs.append(f"LAYER_UNDERPOPULATED {k}={s.get(k, 0)} < {mn}")
    return errs


def cmd_build():
    doc = build_ontology_doc()
    errs = validate_ontology(doc)
    if errs:
        for e in errs:
            print("FAIL", e)
        return 1
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    open(OUT_PATH, "w", encoding="utf-8").write(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    s = doc["summary"]
    print(f"ONTOLOGY_BUILT {OUT_PATH} ({s['nodeCount']} nodes, {s['edgeCount']} edges across {s['layers']} layers)")
    return 0


def cmd_check():
    if not os.path.exists(OUT_PATH):
        print("FAIL ONTOLOGY_MISSING: run `python3 tools/ontology.py build`")
        return 1
    on_disk = json.load(open(OUT_PATH, encoding="utf-8"))
    errs = validate_ontology(on_disk)
    fresh = build_ontology_doc()
    if on_disk != fresh:
        errs.append("ONTOLOGY_DRIFT: constitution/ONTOLOGY.json out of sync with chapters/kwm-verbs.json (run `python3 tools/ontology.py build`)")
    if errs:
        for e in errs:
            print("FAIL", e)
        return 1
    s = on_disk["summary"]
    print(f"ONTOLOGY_OK nodes={s['nodeCount']} edges={s['edgeCount']} concepts={s['canonicalConcepts']} verbs={s['kwmVerbs']} kernels={s['kernels']} journeys={s['journeys']}")
    return 0


def cmd_stats():
    doc = json.load(open(OUT_PATH, encoding="utf-8"))
    print(json.dumps(doc["summary"], indent=2))
    return 0


def cmd_query(term: str, as_json: bool):
    doc = json.load(open(OUT_PATH, encoding="utf-8"))
    q = term.lower()
    nodes = [n for n in doc["graph"]["nodes"] if q in n["id"].lower() or q in n["label"].lower() or q in n["kind"].lower()]
    node_ids = {n["id"] for n in nodes}
    edges = [e for e in doc["graph"]["edges"] if e["from"] in node_ids or e["to"] in node_ids or q in e["rel"].lower()]
    # Enrich with matching concept definitions & distinctions
    concepts = [c for c in doc["layers"]["conceptsAndTaxonomy"]["concepts"] if q in c["id"].lower() or q in c["name"].lower() or q in c["definition"].lower()]
    distinctions = [d for d in doc["layers"]["conceptsAndTaxonomy"]["distinctions"] if q in d["left"].lower() or q in d["right"].lower() or q in d["rule"].lower()]
    prohibited = [p for p in doc["layers"]["conceptsAndTaxonomy"]["prohibitedSynonyms"] if q in p["term"].lower() or q in p["useInstead"].lower()]
    res = {"query": term, "nodes": nodes, "edges": edges[:30], "concepts": concepts, "distinctions": distinctions, "prohibitedSynonyms": prohibited}
    if as_json:
        print(json.dumps(res, indent=2, ensure_ascii=False))
    else:
        print(f"ONTOLOGY QUERY '{term}': {len(nodes)} nodes, {len(concepts)} concepts, {len(distinctions)} distinctions, {len(prohibited)} prohibited synonyms")
        for n in nodes[:15]:
            print(f"  [{n['layer']}/{n['kind']}] {n['id']} = {n['label']} ({n['truthClass']}, {n['sourceChapter']})")
        for c in concepts[:8]:
            print(f"  DEF {c['id']} ({c['name']}): {c['definition'][:160]}")
        for d in distinctions[:5]:
            print(f"  DIST {d['left']} != {d['right']}: {d['rule']}")
        for p in prohibited:
            print(f"  PROHIBITED '{p['term']}' -> use {p['useInstead']} ({p['reason']})")
    return 0


def main():
    p = argparse.ArgumentParser(description="KEYFLOW OS Living Constitution Unified Ontology Compiler & Query Engine")
    p.add_argument("--check", action="store_true", help="CI check: validate graph & assert zero drift")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("build", help="Compile constitution/ONTOLOGY.json from chapters + kwm-verbs.json")
    sub.add_parser("stats", help="Print ontology layer and graph counts")
    pq = sub.add_parser("query", help="Query concepts, verbs, kernels, journeys, distinctions, or prohibited synonyms")
    pq.add_argument("term", help="Search term or ID (e.g. Genome, KF-KERNEL-004, approve, Clearance)")
    pq.add_argument("--json", action="store_true", help="Emit JSON output")
    args = p.parse_args()
    if args.check:
        sys.exit(cmd_check())
    if args.cmd == "build":
        sys.exit(cmd_build())
    if args.cmd == "stats":
        sys.exit(cmd_stats())
    if args.cmd == "query":
        sys.exit(cmd_query(args.term, args.json))
    p.print_help()
    sys.exit(2)


if __name__ == "__main__":
    main()
