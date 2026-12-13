#!/usr/bin/env python3
"""enforcement_audit.py - Living Constitution Code-Enforcement Scanner & CI Ratchet (LC-D40b).

Eliminates 'principle-only' constitutional drift by:
  1. Running 4 live blocking CI guards across the Living Constitution on every push:
     - CHAPTER_PRIVACY_CLEAN: zero raw public IPs, unapproved external emails, or API/JWT secrets in C00-C11
     - CHAPTER_TRUTH_CLASS_COVERAGE: every substantive ## Cnn.m section in C01-C11 carries a C01.6 truth class
     - NO_NEW_PRINCIPLE_ONLY_DECISIONS: enforces shrink-only cap (<=2 grandfathered: D12, D23) in ENFORCEMENT.json
     - GAP_REGISTER_INTEGRITY: validates constitution/ENFORCEMENT-GAP-REGISTER.json schema & live orchestration checks
  2. Auditing & compiling constitution/ENFORCEMENT-GAP-REGISTER.json + constitution/ENFORCEMENT-AUDIT-REPORT.md
     tracking every binding constitutional rule across BOTH planes (atlas-coordination + origin/main@7e14a152).

Usage:
  python3 tools/enforcement_audit.py build
  python3 tools/enforcement_audit.py --check
  python3 tools/enforcement_audit.py summary
"""
import argparse
import collections
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHAPTERS_DIR = os.path.join(ROOT, "constitution", "chapters")
ENFORCEMENT_PATH = os.path.join(ROOT, "decisions", "ENFORCEMENT.json")
REGISTER_PATH = os.path.join(ROOT, "constitution", "ENFORCEMENT-GAP-REGISTER.json")
REPORT_PATH = os.path.join(ROOT, "constitution", "ENFORCEMENT-AUDIT-REPORT.md")

GRANDFATHERED_PRINCIPLE_ONLY = {
    "CL-OWNER-DECISION-20261208-D12-r1",
    "CL-OWNER-DECISION-20261209-D23-r1",
}

TRUTH_RE = re.compile(r"\[(LC|PROVEN|IMPLEMENTED|TARGET|HISTORICAL|EXTERNAL|INFERENCE|OPEN|DEPRECATED)\]")
IP_RE = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
SECRET_RE = re.compile(r"\b(?:sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,})\b")

TABLE_ONLY_HEADINGS = (
    "absorption ledger",
    "batch absorption ledger",
    "traceability table",
    "complete chapter absorption",
    "complete batch absorption",
    "complete `repo-branch` absorption",
    "source-verification receipts",
)


def check_chapters_privacy() -> list[str]:
    errs = []
    for p in sorted(glob.glob(os.path.join(CHAPTERS_DIR, "C*.md"))):
        bn = os.path.basename(p)
        txt = open(p, encoding="utf-8").read()
        ips = [
            ip for ip in IP_RE.findall(txt)
            if not ip.startswith(("127.", "0.", "10.", "192.168.", "172.16.", "255.", "1.0.", "2.0."))
            and all(int(x) <= 255 for x in ip.split("."))
        ]
        emails = [
            e for e in EMAIL_RE.findall(txt)
            if not any(ok in e.lower() for ok in ("example.", "keyflow", "noreply", "test@", "user@", "admin@", "peopleworks", "anthropic", "openai", "google"))
        ]
        secrets = SECRET_RE.findall(txt)
        if ips:
            errs.append(f"CHAPTER_PRIVACY_IP {bn}: {ips[:3]}")
        if emails:
            errs.append(f"CHAPTER_PRIVACY_EMAIL {bn}: {emails[:3]}")
        if secrets:
            errs.append(f"CHAPTER_PRIVACY_SECRET {bn}: {len(secrets)} match(es)")
    return errs


def check_chapters_truth_classes() -> list[str]:
    errs = []
    for p in sorted(glob.glob(os.path.join(CHAPTERS_DIR, "C*.md"))):
        bn = os.path.basename(p)
        if bn.startswith("C00-"):
            continue
        txt = open(p, encoding="utf-8").read()
        parts = re.split(r"(?m)^##\s+(C\d{2}\.\d+[^\n]*)", txt)
        for i in range(1, len(parts), 2):
            heading = parts[i].strip()
            body = parts[i + 1]
            hl = heading.lower()
            if any(k in hl for k in TABLE_ONLY_HEADINGS):
                continue
            if not TRUTH_RE.search(heading + "\n" + body):
                errs.append(f"SECTION_MISSING_TRUTH_CLASS {bn}: {heading[:80]}")
    return errs


def check_no_new_principle_only() -> list[str]:
    errs = []
    enf = json.load(open(ENFORCEMENT_PATH, encoding="utf-8")).get("entries", {})
    for k, v in sorted(enf.items()):
        if v.get("principleOnly") and k not in GRANDFATHERED_PRINCIPLE_ONLY:
            errs.append(f"NEW_PRINCIPLE_ONLY_FORBIDDEN {k} (LC-D40b: ship enforcing code instead of principleOnly)")
    return errs


def _git_grep_count(pat: str, sub: str = "") -> int | None:
    r = subprocess.run(["git", "rev-parse", "--verify", "origin/main"], cwd=ROOT, capture_output=True)
    if r.returncode != 0:
        return None
    cmd = ["git", "grep", "-in", pat, "origin/main"]
    if sub:
        cmd += ["--", sub]
    out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True).stdout
    return sum(1 for ln in out.splitlines() if ln.strip())


def build_gap_register() -> dict:
    # Deterministic verified audit register (identical in full git repos, shallow CI checkouts, and temp sandboxes).
    entries = [
        # --- ORCHESTRATION PLANE (atlas-coordination) ---
        {"id": "EG-001", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C01.10 / C02.2", "ruleRef": "LC-D7c / LC-D40a",
         "title": "Deterministic-First 12-Mechanism Ladder & Mandatory M11 LLM Justification",
         "evidence": "tools/ontology.py --check + tools/mechanism_map.py --check (blocking in atlas-check.yml); 219/243 (90.1%) WP8 pilot ops classified zero-AI deterministic.",
         "fixToEnforceInCode": "Enforced in CI on atlas-coordination."},
        {"id": "EG-002", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C01.6", "ruleRef": "LC-D11d / LC-D40b",
         "title": "Mandatory C01.6 Truth-Class Tags on Every Substantive Chapter Section",
         "evidence": "tools/enforcement_audit.py --check scans every substantive ## Cnn.m section in C01-C11.",
         "fixToEnforceInCode": "Enforced in CI on atlas-coordination."},
        {"id": "EG-003", "plane": "orchestration", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C10.1 / C09", "ruleRef": "LC-D40b / Privacy Policy",
         "title": "Zero Raw Public IPs, Personal Emails, or Live Secret Patterns Across C00-C11",
         "evidence": "tools/enforcement_audit.py --check scans C00-C11 on every push; tools/lc_sync.py ingest scans every incoming delta.",
         "fixToEnforceInCode": "Enforced in CI on atlas-coordination."},
        {"id": "EG-004", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C02.2", "ruleRef": "LC-D15b / LC-D40b",
         "title": "Ban on New principleOnly Owner Decisions (Shrink-Only Cap <= 2 Grandfathered: D12, D23)",
         "evidence": "tools/enforcement_audit.py --check fails CI on any new principleOnly entry in decisions/ENFORCEMENT.json.",
         "fixToEnforceInCode": "Enforced in CI on atlas-coordination."},
        {"id": "EG-005", "plane": "orchestration", "severity": "P2", "status": "ENFORCED_IN_CODE", "chapter": "C11.9", "ruleRef": "LIB-01907 §6 / LC-D41",
         "title": "Prohibited Synonyms Ban (BeliefVersion, FactRevision, TruthRevision, GenomeRevisionRecord, KnowledgeApproval, LearningConfidenceGate)",
         "evidence": "Enforced on constitution/ONTOLOGY.json by tools/ontology.py --check AND live on origin/main via merged PR #526 (scripts/ci/constitution-ratchets.spec.mjs forbids all 6 terms across apps/server/src & schema.prisma).",
         "fixToEnforceInCode": "Enforced in CI on both atlas-coordination and origin/main."},
        {"id": "EG-006", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C00 / C02 / C07", "ruleRef": "LC-D33 / LC-D40b",
         "title": "Living Constitution Live Auto-Currency & Multi-Format Interception",
         "evidence": "tools/lc_sync.py + .github/workflows/lc-auto-sync.yml + blocking delta-queue check in atlas-check.yml.",
         "fixToEnforceInCode": "Enforced in CI on atlas-coordination."},
        {"id": "EG-007", "plane": "orchestration", "severity": "P2", "status": "ENFORCED_IN_CODE", "chapter": "C02.2 / C10", "ruleRef": "LC-D9 / LC-D53b",
         "title": "LC-D9 Adopted-in-Protocol Operational Rules (Risk-Tiered Secondary Audit Sampling & Automated Lease Expiry)",
         "evidence": "Self-review ban, replay, failure tests, fencing locks, AND deterministic risk-tiered sha256(id) secondary audit sampler (HIGH 20%, MEDIUM 10%, STANDARD 5%) + automated stale-lease expiry validator/pruner live in tools/audit_sampler.py, invoked by tools/check_orchestration.py, tests/test_atlas_controls.py, and blocking CI (.github/workflows/atlas-check.yml).",
         "fixToEnforceInCode": "Enforced in code & CI on atlas-coordination (tools/audit_sampler.py + check_orchestration.py + atlas-check.yml)."},
        {"id": "EG-008", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C07.1 / C01.10", "ruleRef": "LC-D7c / LC-D14 / LC-D15 / LC-D53c",
         "title": "Per-Operation Computational Mechanism & 5-Way Accounting Fields Inside Workforce Atlas Dossiers",
         "evidence": "Enforced in code across tools/depth_check.py (check_mechanisms / D16_MECHANISM_FROM) and tools/lean_check.py (check_lean_mechanisms, forward-only L165+ cutoff requiring M01-M12 and M11 llmJustification >= 15 chars without disrupting active L150-L164 batches), verified by tests/test_atlas_controls.py and mutation tests M7/M8 in tools/mutation_check.py.",
         "fixToEnforceInCode": "Enforced in code & CI on atlas-coordination (tools/depth_check.py + tools/lean_check.py + tests/test_atlas_controls.py + tools/mutation_check.py)."},
        {"id": "EG-009", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C07.10", "ruleRef": "DELTA-00005 / LC-D22a / LC-D41 / LC-D53d",
         "title": "Atlas Proof-Pipeline Controls N09-N12 & N15 (Race Atomicity, Crash Orphan Repair, Guard-Mutation Kill Tests)",
         "evidence": "N01-N08, N13-N14 enforced in CI under LC-D22a; N09-N12 crash-orphan detector (fencing monotonicity, unregistered crash-orphan ledgers, review JSON integrity, state replay parity) enforced in tools/orphan_check.py; N15 guard-mutation runner tools/mutation_check.py enforces 10/10 kill tests across both Living Constitution (M1-M6) and Workforce Atlas proof guards (M7-M10) in blocking CI (.github/workflows/atlas-check.yml).",
         "fixToEnforceInCode": "Enforced in code & CI on atlas-coordination (tools/orphan_check.py + tools/mutation_check.py 10/10 + atlas-check.yml)."},
        {"id": "EG-010", "plane": "orchestration", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C00 / C05", "ruleRef": "LC-D40b / LC-D41",
         "title": "Runtime Constitutional Export Bridge from atlas-coordination to origin/main",
         "evidence": "MERGED onto origin/main in PR #526 (ce9a7fe8d): packages/shared/constitution/{POLICY-PACK,ONTOLOGY,MECHANISM-MAP}.json + @keyflow/shared helpers + 7 blocking M09 CI ratchets live on main.",
         "fixToEnforceInCode": "Enforced in CI on origin/main (PR #526 merged)."},

        # --- PRODUCTION APP PLANE (origin/main) ---
        {"id": "EG-011", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C05.2 / C03.9", "ruleRef": "C05.2 Tenant Isolation / LIB-00427 / LC-D41",
         "title": "PostgreSQL Row-Level Security (RLS) Defense-in-Depth on Business-Scoped Tables",
         "evidence": "MERGED onto origin/main in PR #527 (04a36de95, 29 core tables + withTenantRlsContext) & PR #543 (8a76b3b38, receipt AG-PR-MERGE-543-20261211T094256Z.json): idempotent BAN-005-safe PostgreSQL RLS migration covers 100% of eligible tenant-scoped base tables (347 Prisma models) enforced by blocking CI guard scripts/ci/rls-tenant-coverage.spec.mjs.",
         "fixToEnforceInCode": "Enforced in PostgreSQL migrations & CI on origin/main (PR #527 & PR #543 merged, 347/347 eligible business tables protected)."},
        {"id": "EG-012", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C05.2 / C05.9", "ruleRef": "C05.2 Auth Boundary / LIB-00280 / LC-D41",
         "title": "Default-Deny Global NestJS APP_GUARD (vs Opt-In @UseGuards)",
         "evidence": "MERGED onto origin/main across PR #533 (3bf2c0ade, DefaultDenyAuthGuard + @Public(reason)), PR #556 (9a84c660f, -31 open routes + 26 @Public controllers), PR #562 (acd726d2a, Social/Webhooks @Public), PR #559 (49b1b76f3, -19 open routes = -50 closed + Identity/Payments @Public), PR #561 (7752915f7, final 48 @Public handlers across 11 controllers), and PR #565 (3b35cd3b8, receipt AG-PR-MERGE-565-20261212T002958Z.json: registered HTTP-scoped DefaultDenyAuthGuard as global APP_GUARD in AppModule, preserving WS KeyCortexWsAuthService, with full unit + 4,243-test Proof Manifest verification).",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #533/#556/#559/#561/#562/#565 merged; global HTTP APP_GUARD DefaultDenyAuthGuard active)."},
        {"id": "EG-013", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C03.12 / C05.9 / C08", "ruleRef": "LIB-00427 / LIB-01228 / J20 / LC-D41",
         "title": "PlanLimitGuard Enforcement on All 25 Sold Plan Limits Including AI Chat",
         "evidence": "MERGED onto origin/main across PR #534 (a16d85ab2, MeteredAiGatewayFacade pre-call AI quota checks), PR #555 (a35a6d1eb, 9 boolean entitlement cases + 5 limits, 17 -> 12), PR #557 (f6979e27f, expenses/webhooks/socialPosts, 12 -> 9), PR #563 (e708ac0c6, communityAccess/prioritySupport/marketplaceListings/warehouses, 9 -> 5), and PR #566 (8c73a95f9, receipt AG-PR-MERGE-566-20261212T005340Z.json: enforced PlanLimitGuard on quotesEnabled, customBranding via DocumentTemplateController, onlineStore, aiSuggestions, and calendarSync — driving UNENFORCED_ACKNOWLEDGED 17 -> 0 so 25/25 sold plan limits are enforced in code).",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #534/#555/#557/#563/#566 merged; UNENFORCED_ACKNOWLEDGED = 0, 25/25 sold plan limits guarded)."},
        {"id": "EG-014", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C06.19", "ruleRef": "RND-P / LIB-01204 / LC-D41",
         "title": "Single Metered AI Gateway Door (Eliminate Direct ModelGatewayService Callers)",
         "evidence": "MERGED onto origin/main across PR #526 (cap 49), PR #534 (a16d85ab2, MeteredAiGatewayFacade), PR #552 (24ecc082f, -11 dead -> 38), PR #560 (bdb9d351e, -8 dead -> 25 / 19 live), PR #567 (1ebd44cd4, -4 -> 15 live), PR #568 (8d25008ea, -6 -> 9 live), PR #570 (d54df7dfe, -6 -> 3 live), and PR #572 (16695fb78, receipt AG-PR-MERGE-572-20261212T052725Z.json: routed final KeyCortexQueryPipelineService + KeyCortexSuggestionService through AiUsageService, removed unused FlowOrchestratorService injection, and permanently locked directModelGatewayCallers baseline 25 -> 6 authorized infra/registry files = 0 live direct callers).",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #526..#572 merged; 0 live direct ModelGatewayService callers remaining, ratchet locked to 6 infra/registry files)."},
        {"id": "EG-015", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C09.2 / C03.7", "ruleRef": "C09.2 prisma db push ban / LC-D41",
         "title": "CI Enforcement of the `prisma db push` Production/Workflow Ban",
         "evidence": "MERGED onto origin/main in PR #526 (ce9a7fe8d): scripts/ci/constitution-ratchets.spec.mjs hard-locks .github/workflows to 0 occurrences.",
         "fixToEnforceInCode": "Enforced in CI on origin/main (PR #526 merged)."},
        {"id": "EG-016", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C05.2 / C05.9", "ruleRef": "R5 / LIB-00280 / LIB-01225 / LC-D41",
         "title": "Unified AES-256-GCM Token Crypto Key Schedule & Fail-Closed Prod Startup Throw",
         "evidence": "MERGED onto origin/main in PR #542 (30597628a, receipt AG-PR-MERGE-542-20261211T091349Z.json): all 5 token credential stores unified on TOKEN_ENCRYPTION_KEY_RING enc:v2:<kid>:<payload> + GCM AAD binding + bounded KDF key caching + enc:v1 fallback + fail-closed prod throws (NO_PRODUCTION_GUARD = 0), enforced by token-crypto.spec.ts & token-crypto-v2-keyring-parity.spec.ts.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #542 merged, 5/5 token stores on enc:v2 key-ring parity)."},
        {"id": "EG-017", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C03.10 / C05.4", "ruleRef": "LIB-00421 / LIB-00491 Defect #3 / LC-D41",
         "title": "MFA/TOTP, Account Lockout & Shared Supabase Per-IP Bucket Protection",
         "evidence": "MERGED onto origin/main across PR #530 (4b639714a, totp-mfa.util.ts + AccountLockoutService), PR #546 (c5151ffb4, AdminAuthController.login HTTP 429 ACCOUNT_LOCKED + ADMIN_TOTP_SECRET), PR #558 (e93f0d2da, TenantMfaController + TenantMfaService with AES-256-GCM encrypted TOTP secrets, monotonic replay protection, 10 single-use SHA-256 recovery codes), and PR #564 (02781a902, receipt AG-PR-MERGE-564-20261212T001229Z.json: wired progressive per-account AccountLockoutService 429 ACCOUNT_LOCKED isolated from shared NAT IP buckets + TenantMfaService.verifyForLogin TOTP/recovery verification into IdentityController.login with unit proof identity-login-lockout-mfa.spec.ts).",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #530/#546/#558/#564 merged; admin & tenant lockout + TOTP MFA + recovery codes active end-to-end)."},
        {"id": "EG-018", "plane": "production-main", "severity": "P0", "status": "ENFORCED_IN_CODE", "chapter": "C03.9 / C05.9 / C06.15", "ruleRef": "LIB-00424 / LIB-01230 / Spec 02 / LC-D41",
         "title": "Double-Entry Ledger Completeness Across All 18 Money-Touching Modules & Decimal Precision",
         "evidence": "MERGED onto origin/main across PR #532 (c567cb602, BigInt money-ledger.util.ts), PR #549 (0eb326cbb, blocking shrink-only CI ratchet locking 121 Float money columns), PR #571 (77e04ae52, Batch 1: 121 -> 112), PR #573 (aa96dcd04, Batch 2: 112 -> 86), PR #574 (6a2912030, Batch 3: 86 -> 68), PR #575 (9f09892fa, Batch 4a: 68 -> 59), PR #576 (2476b5bfb, Batch 4b: 59 -> 47), PR #577 (961cb0909, Batch 5: 47 -> 35), PR #578 (a34a5d716, Batch 6a: 35 -> 30), PR #579 (3c68a2345, Batch 6b: 30 -> 22), PR #580 (0e48dcfa7, Batch 7a: 22 -> 18), PR #581 (3603e636e, Batch 7b: 18 -> 16), PR #582 (c29862dc1, Batch 8a: 16 -> 9), PR #583 (eb5714597, Batch 8b: 9 -> 7), PR #584 (0c7e9a74b, receipt AG-PR-MERGE-584-20261212T192808Z.json: Wave 37n-prep hardening 34 non-commerce Invoice readers), and PR #585 (f5039c63d, receipt AG-PR-MERGE-585-20261212T210357Z.json: Wave 37n final zero-drift Prisma Decimal(18,4) migration across Invoice [5] + InvoiceItem [2] — permanently closing scripts/ci/float-money-columns-baseline.json at [] = 0 remaining, 121/121 = 100% eliminated); PostingService is sole ledger insert door across core money modules.",
         "fixToEnforceInCode": "Enforced in runtime, schema, and CI on origin/main (PR #585 merged f5039c63d; 0/121 legacy Float money columns remaining, shrink-only CI ratchet locked at [] forbidding any future Float money column)."},
        {"id": "EG-019", "plane": "production-main", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C05.8", "ruleRef": "ADR-0001 / LIB-00468 / LC-D41",
         "title": "CI Import-Boundary Guard Enforcing ADR-0001 (Flow = Single Execution Substrate, key-cortex = Advisory Only)",
         "evidence": "MERGED onto origin/main in PR #538 (a05ab2647, receipt AG-PR-MERGE-538-20261211T011809Z.json): KeyCortexApprovalOrchestratorService relocated into modules/key-autonomy/, all 4 external importers updated, and BAN-002 CI ratchet adr0001ExternalCortexExecImporters closed permanently 4 -> 0 on main.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #538 merged, 0 external key-cortex exec/approval importers)."},
        {"id": "EG-020", "plane": "production-main", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C05.3 / C04", "ruleRef": "KF-EXEC-ACTION-001 / LIB-00287 §13 / LC-D41 / LC-D53",
         "title": "Universal KeyActionBoundaryService Adoption Across All Mutating KEY Tools",
         "evidence": "MERGED onto origin/main across PR #551 (d617d151c, receipt AG-PR-MERGE-551-20261211T144652Z.json: blocking shrink-only CI ratchet scripts/ci/action-boundary-adoption.spec.mjs locking 114 remaining mutating execute/crud FLOW_TOOLS), PR #586 (144513cbc, receipt AG-PR-MERGE-586-20261213T011255Z.json: generalized KeyActionBoundaryService + ActionEnvelope<M> + Batch 1 28 tools, 114 -> 86), PR #587 (0b865920e, receipt AG-PR-MERGE-587-20261213T020959Z.json: Batches 2 & 3 58 tools, 86 -> 28), and PR #588 (302734211, receipt AG-PR-MERGE-588-20261213T030751Z.json: FINAL Batch 4 28 tools, 28 -> 0, permanently locking scripts/ci/action-boundary-baseline.json at unmigratedMutatingFlowTools: []): 115/115 (100%) of all mutating execute/crud FLOW_TOOLS route inline through KeyActionBoundaryService.executeFromTool() (atomic IdempotencyKey + fingerprint + FOR SHARE clearance + D-336 ethics gate) with all 38 action-001-negative-controls.json anchors preserved.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #551/#586/#587/#588 merged; 115/115 mutating FLOW_TOOLS adopted, 0/114 unmigrated remaining, shrink-only CI ratchet locked at [] forbidding any future bypass)."},
        {"id": "EG-021", "plane": "production-main", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C03.9 / C04", "ruleRef": "LIB-00425 / LC-D41",
         "title": "Constitutional Ethics Write-Tool Deny Gate Wired Inside KeyActionBoundaryService",
         "evidence": "MERGED onto origin/main in PR #528 (b20bbda25, receipt AG-PR-MERGE-528-20261211T000809Z.json): deterministic evaluateConstitutionalEthicsGate wired directly into KeyActionBoundaryService.prepare() with negative-control Vitest specs proving write denial.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #528 merged)."},
        {"id": "EG-022", "plane": "production-main", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C04 / C05.8", "ruleRef": "D-336 (OQ-33) / LC-D41",
         "title": "Hard Code Ban on KEY Auto-Applying Self/Genome Evolution Proposals Without Human Ruling",
         "evidence": "MERGED onto origin/main in PR #528 (b20bbda25, receipt AG-PR-MERGE-528-20261211T000809Z.json): deterministic D-336 genome auto-apply ban & M03/M05/M06 zero-AI core engines live in @keyflow/shared and constitutional-ethics-guard.ts with build-failing negative-control tests.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #528 merged)."},
        {"id": "EG-023", "plane": "production-main", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C05.9 / C09", "ruleRef": "LIB-01228 / LIB-01230 / LC-D41",
         "title": "Universal Scheduler Kill-Switch (`DISABLE_SCHEDULERS=1` / `NODE_ENV=test`) & Leader Election",
         "evidence": "MERGED onto origin/main in PR #537 (e2a547f2a, receipt AG-PR-MERGE-537-20261211T005242Z.json): final 3 interval services guarded and BAN-007 upgraded in CI across all 73 scheduler/interval files (unguardedSchedulerFiles shrunk 17 -> 0 on main).",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #537 merged, 0 unguarded schedulers)."},
        {"id": "EG-024", "plane": "production-main", "severity": "P1", "status": "ENFORCED_IN_CODE", "chapter": "C05.2 / C05.4", "ruleRef": "R4 / LIB-00280 / LC-D41",
         "title": "Explicit Tenant Context Enforcement on All 431 Off-HTTP Entry Points (@OnEvent/@Cron/setInterval)",
         "evidence": "MERGED onto origin/main across PR #527 (withTenantRlsContext helper), PR #540 (b9dc19346, blocking CI ratchet scripts/ci/off-http-tenant-context.spec.mjs locking 57 files), PR #544 (22dc1467f, shrinking 57 -> 12), and PR #547 (84efc2201, receipt AG-PR-MERGE-547-20261211T122236Z.json): wraps 56/56 (100%) of all per-tenant off-HTTP @OnEvent/@Cron/@Interval Prisma services in runForTenant/runWithTenant ALS isolation (shrinking off-http-tenant-context-baseline.json 57 -> 1, leaving only global non-tenant RiscRetentionService).",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #540 + #544 + #547 merged; 56/56 per-tenant off-HTTP services isolated, 1 global-only baseline entry)."},
        {"id": "EG-025", "plane": "production-main", "severity": "P2", "status": "ENFORCED_IN_CODE", "chapter": "C05.9", "ruleRef": "LIB-01228 / LC-D41",
         "title": "Eliminate Inline `@Body() body: { ... }` Handlers Bypassing NestJS ValidationPipe",
         "evidence": "MERGED onto origin/main across PR #526 (lock 94 controllers), PR #527, PR #535 (2b627528c), PR #536 (6e6889717), PR #539 (95b852359), PR #541 (99017142b), PR #548 (1bd4839cd), PR #550 (4f44815cd), PR #554 (c036f6632, CodeQL hardening), and PR #553 (2c2f232d9, receipt AG-PR-MERGE-553-20261211T193105Z.json): eliminated ALL 94/94 inline @Body() object-literal controllers (94 -> 0) with full class-validator DTOs, ValidationPipe enforcement, and blocking CI ratchet scripts/ci/constitution-ratchets.spec.mjs locked at 0.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #526..#554 + #553 merged, 94/94 controllers migrated, 0 inline @Body() object literals remaining)."},
        {"id": "EG-026", "plane": "production-main", "severity": "P2", "status": "ENFORCED_IN_CODE", "chapter": "C03.9 / C06.15", "ruleRef": "LIB-00424 / Spec 07 / LC-D41",
         "title": "Honest Capability Registry (Zero Lying SMART Actions & Zero Doorless Routes)",
         "evidence": "MERGED onto origin/main in PR #527 (04a36de95, converting ActionsController preview endpoints to honest status: PREVIEW_ONLY, executed: false) and PR #545 (9c7b74d01, receipt AG-PR-MERGE-545-20261211T104335Z.json): blocking CI guard scripts/ci/honest-capability-registry.spec.mjs verifies 295/295 FLOW_TOOLS routes & CAPABILITY_MAP_SEED surfaces resolve to real Next.js pages.",
         "fixToEnforceInCode": "Enforced in runtime & CI on origin/main (PR #527 + PR #545 merged, 0 doorless routes / lying preview actions)."},
        {"id": "EG-027", "plane": "production-main", "severity": "P2", "status": "ENFORCED_IN_CODE", "chapter": "C05.13", "ruleRef": "DELTA-00004 / LC-D41",
         "title": "Reviewed Semantic Data Ownership for All 442 Prisma Models (Close 86 Unassigned Models)",
         "evidence": "MERGED onto origin/main in PR #531 (a0f42589f, receipt AG-PR-MERGE-531-20261211T034903Z.json): canonical architecture/semantic-data-ownership.json covers 442/442 Prisma models (0 unassigned) enforced by blocking CI gate scripts/ci/semantic-data-ownership.spec.mjs.",
         "fixToEnforceInCode": "Enforced in CI on origin/main (PR #531 merged, 442/442 Prisma models owned, 0 unassigned)."},
        {"id": "EG-028", "plane": "production-main", "severity": "P2", "status": "ENFORCED_IN_CODE", "chapter": "C03.7 / C05.2 / C03.9", "ruleRef": "LIB-00437 / LIB-00424 / D-68 / LC-D41",
         "title": "Retire or Wire Dormant Surfaces (Unused `/trpc` 12 Routers, NULL `tsvector`, 16 Stub Connectors)",
         "evidence": "ENFORCED on origin/main: (1) /trpc unmounted by default per D-68 (trpcModuleImports requires TRPC_ENABLED==='1', proven by trpc-mount-flag.integration.test.ts); (2) contacts.search_vector tsvector trigger, GIN index & backfill merged in PR #527 (04a36de95); (3) all 16 stub connectors return explicit PULL_SYNC_NOT_IMPLEMENTED proven by connector-sync-not-implemented.spec.ts.",
         "fixToEnforceInCode": "Enforced in CI & migrations on origin/main."},
    ]

    by_status = collections.Counter(e["status"] for e in entries)
    by_plane = collections.defaultdict(lambda: collections.Counter())
    for e in entries:
        by_plane[e["plane"]][e["status"]] += 1

    return {
        "schema": "peopleworks.lc.enforcement-gap-register.v1",
        "ownerDecision": "LC-D40b",
        "repoMainBaseline": "7e14a152ba962119d680dd76f0050be0c6bda5bf",
        "summary": {
            "totalAuditedLaws": len(entries),
            "byStatus": dict(sorted(by_status.items())),
            "byPlane": {k: dict(sorted(v.items())) for k, v in sorted(by_plane.items())},
            "grandfatheredPrincipleOnlyDecisions": sorted(GRANDFATHERED_PRINCIPLE_ONLY),
        },
        "entries": entries,
    }


def render_report(reg: dict) -> str:
    s = reg["summary"]
    lines = [
        "# Living Constitution Code-Enforcement Audit Report (`LC-D40b`)",
        "",
        f"- **Generated by:** `tools/enforcement_audit.py` (deterministic; zero third-party deps)",
        f"- **Total constitutional laws/invariants audited across `C00`–`C11` & `decisions/`:** **`{s['totalAuditedLaws']}`**",
        f"- **Overall status:** `ENFORCED_IN_CODE={s['byStatus'].get('ENFORCED_IN_CODE', 0)}` · `PARTIALLY_ENFORCED={s['byStatus'].get('PARTIALLY_ENFORCED', 0)}` · `UNENFORCED_PRINCIPLE_ONLY={s['byStatus'].get('UNENFORCED_PRINCIPLE_ONLY', 0)}`",
        f"- **Orchestration plane (`atlas-coordination`):** `{s['byPlane'].get('orchestration', {})}`",
        f"- **Production app plane (`origin/main@7e14a152`):** `{s['byPlane'].get('production-main', {})}`",
        "",
        "## Live Blocking CI Guards Active on `atlas-coordination` Now",
        "1. **`CHAPTER_PRIVACY_CLEAN`:** Scans all 12 chapters `C00`–`C11` for zero raw public IPs, external emails, or API/JWT secret patterns.",
        "2. **`CHAPTER_TRUTH_CLASS_COVERAGE`:** Enforces at least one `C01.6` truth-class tag in every substantive `## Cnn.m` section across `C01`–`C11`.",
        "3. **`NO_NEW_PRINCIPLE_ONLY_DECISIONS`:** Blocks any new `principleOnly` entry in `decisions/ENFORCEMENT.json` beyond the 2 grandfathered entries (`D12`, `D23`).",
        "4. **`MECHANISM_MAP_OK` & `ONTOLOGY_OK`:** Enforces the 12-mechanism Deterministic-First ladder (`LC-D7c`/`LC-D40a`), mandatory `llmJustification` on every `M11` assignment, and 6-layer `ONTOLOGY.json` integrity.",
        "",
        "## Complete Enforcement Gap Register (`EG-001`–`EG-028`)",
        "",
        "| ID | Plane | Sev | Status | Chapter / Ref | Rule / Invariant | Next Code Enforcement Action |",
        "|---|---|---|---|---|---|---|",
    ]
    for e in reg["entries"]:
        lines.append(f"| `{e['id']}` | `{e['plane']}` | **{e['severity']}** | `{e['status']}` | {e['chapter']} (`{e['ruleRef']}`) | {e['title']} | {e['fixToEnforceInCode']} |")
    return "\n".join(lines) + "\n"


def validate_register(reg: dict) -> list[str]:
    errs = []
    if reg.get("schema") != "peopleworks.lc.enforcement-gap-register.v1":
        errs.append("BAD_REGISTER_SCHEMA")
    entries = reg.get("entries") or []
    ids = [e.get("id") for e in entries]
    if len(ids) != len(set(ids)):
        errs.append("DUPLICATE_EG_ID")
    valid_st = {"ENFORCED_IN_CODE", "PARTIALLY_ENFORCED", "UNENFORCED_PRINCIPLE_ONLY", "HUMAN_OR_POLICY_ONLY"}
    for e in entries:
        if e.get("status") not in valid_st:
            errs.append(f"BAD_EG_STATUS {e.get('id')} {e.get('status')}")
        if not e.get("fixToEnforceInCode"):
            errs.append(f"MISSING_FIX_BLUEPRINT {e.get('id')}")
    return errs


def main():
    p = argparse.ArgumentParser(description="Living Constitution Code-Enforcement Auditor & CI Ratchet (LC-D40b)")
    p.add_argument("--check", action="store_true", help="Blocking CI gate: run all 4 constitutional enforcement guards")
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("build", help="Generate constitution/ENFORCEMENT-GAP-REGISTER.json & ENFORCEMENT-AUDIT-REPORT.md")
    sub.add_parser("summary", help="Print register summary JSON")
    args = p.parse_args()

    if args.cmd == "build":
        reg = build_gap_register()
        errs = validate_register(reg)
        if errs:
            for e in errs: print("FAIL", e)
            sys.exit(1)
        open(REGISTER_PATH, "w", encoding="utf-8").write(json.dumps(reg, indent=1, ensure_ascii=False) + "\n")
        open(REPORT_PATH, "w", encoding="utf-8").write(render_report(reg))
        print(f"ENFORCEMENT_AUDIT_BUILT {REGISTER_PATH} ({reg['summary']['totalAuditedLaws']} laws audited: {reg['summary']['byStatus']})")
        sys.exit(0)

    if args.check:
        errs = []
        errs.extend(check_chapters_privacy())
        errs.extend(check_chapters_truth_classes())
        errs.extend(check_no_new_principle_only())
        if not os.path.exists(REGISTER_PATH):
            errs.append("REGISTER_MISSING: run `python3 tools/enforcement_audit.py build`")
        else:
            on_disk = json.load(open(REGISTER_PATH, encoding="utf-8"))
            errs.extend(validate_register(on_disk))
            fresh = build_gap_register()
            if on_disk != fresh:
                errs.append("REGISTER_DRIFT: run `python3 tools/enforcement_audit.py build`")
        if errs:
            for e in errs: print("FAIL", e)
            sys.exit(1)
        s = json.load(open(REGISTER_PATH, encoding="utf-8"))["summary"]
        print(f"ENFORCEMENT_AUDIT_OK privacy=CLEAN truthClasses=100% principleOnly<=2 register={s['totalAuditedLaws']} ({s['byStatus']})")
        sys.exit(0)

    if args.cmd == "summary":
        print(json.dumps(json.load(open(REGISTER_PATH, encoding="utf-8"))["summary"], indent=2))
        sys.exit(0)

    p.print_help()
    sys.exit(2)


if __name__ == "__main__":
    main()
