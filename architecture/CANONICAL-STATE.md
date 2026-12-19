# KEYFLOWOS — Canonical ICM L0/L1 Front Door (`architecture/CANONICAL-STATE.md`)

> **READ THIS FIRST IN EVERY CHAT, AGENT SESSION, OR COMPACTION RECOVERY.**
> This file is the single L0/L1 Interpretable Context Methodology (`arXiv:2603.16021`) entry point for KEYFLOWOS across Antigravity, Claude, ChatGPT, Codex, and CLI agents.
> **Anti-Amnesia Rule:** Never create another standalone roadmap/audit markdown document in `docs/`. Update `architecture/ENFORCEMENT-AND-RD-LEDGER.json` and this file instead.

---

## L0 — Non-Negotiable Constitutional Invariants

1. **No Fake Greens / No Self-Certification:** Source code, passing mocked tests, or docs do NOT prove operational enforcement. Every capability is graded on the **9-tier ladder (`T0`–`T8`)** and must prove live runtime callers (`>= T4`) and CI/AST enforcement (`>= T5`). Constitutional closures (`U05`, `U05-R1`, `D-03`, etc.) require independent verification — never self-certify.
2. **Production Deploy & VPS Ops Are Strictly Human-Only (`D-239`/`D-240`):** Agents never trigger `deploy-production.yml` or mutate `37.27.27.0`.
3. **Global Reusable Platform (`D-388`):** Never hard-code tenant or business names into product logic, routes, or schemas. Build configurable, industry-agnostic engines.
4. **Zero Unapproved Dependencies (`D-403`) & Monotonic Ratchets:** Never add npm packages without explicit approval, and never weaken CI ratchets or negative controls.
5. **Deterministic-First Execution (`LC-D40a`):** Use deterministic code for math, state machines, routing, and policy enforcement; invoke LLMs only with verifiable escalation evidence.

---

## L1 — Authoritative Routing Table (Single Sources of Truth)

| Domain | Authoritative Repo File | Live Verification Command |
|---|---|---|
| **Unified Enforcement & R&D Ledger** | `architecture/ENFORCEMENT-AND-RD-LEDGER.json` | `node scripts/ci/audit-enforcement-truth.mjs` |
| **Living Constitution (`563` Clauses v2)** | `packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json` | `node --test scripts/ci/constitution-371-enforcement.spec.mjs` |
| **Constitutional Compiler & 6-Platform Projections** | `scripts/constitution/compile-constitution.mjs` | `node scripts/constitution/compile-constitution.mjs --check` |
| **Universal Agent Harness & Inbound MCP Gateway** | `packages/shared/src/agent-harness/` · `apps/server/src/modules/mcp-governance/` | `pnpm --filter server exec vitest run src/modules/mcp-governance/mcp-governance.spec.ts` |
| **Computational R&D Atlas (`E01–E10`, `50` Divisions)** | `architecture/rd-atlas/README.md` | `node --test scripts/ci/rd-atlas-integrity.spec.mjs` |
| **Multi-Lens R&D Corpus (Bio/Physics/20-SWE/ICM/Econ)** | `architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json` | `node --test scripts/ci/rd-atlas-integrity.spec.mjs` |
| **Computational Capability Atlas (`E01–E10`)** | `architecture/cca/CCA-REGISTRY.json` | `node --test scripts/ci/cca-enforcement.spec.mjs` |
| **Real-World Business Autonomy (`13` Workflows)** | `architecture/benchmark-001/BENCHMARK-001.json` | `node scripts/ci/audit-enforcement-truth.mjs --json` |
| **Active Control Room (Historical/Worker Lane)** | GitHub Issue `#273` (`scripts/agent-control/control-room.json`) | `gh issue view 273 --comments` |

---

## Live Ground-Truth Snapshot (`feat/executable-constitution-waves-a-f` on `origin/main@5aa8f27` vs. Live Prod `fe0e6a609`)

Run `node scripts/ci/audit-enforcement-truth.mjs` to recompute live at any time.

### 1. Living Constitution (`563` Clauses v2) — Real Live-Caller Truth
- **Wired in Runtime Code (`apps/` or `packages/` with live callers):** `312`
- **CI / Workflow / Static-Gate Enforced:** `36`
- **JSON-Only / Paper-Green Runtime Files:** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Unwired Registry-Only Runtime Files (`0` non-test callers):** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Test/Fixture-Only `productionFiles` Citations:** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Orchestration-Plane (`57`) · Deferred Post-V1 (`17`) · Process/Directive (`107`) · Human/Policy (`20`) · Superseded (`14`)**
- **Executable Governance & Universal AI Harness (Waves A–F):**
  - Universal PR tamper gate (`.github/workflows/constitutional-governance-gate.yml`) + `CODEOWNERS` governance paths + `--dry-run` Ruleset `28066634` owner script (`scripts/governance/apply-ruleset-hardening.sh`)
  - Constitutional Compiler (`scripts/constitution/compile-constitution.mjs`) generating SHA-256 verified projections for ChatGPT, Codex, Claude Web/Code, Antigravity, and KEY + fail-closed `PreToolUse` guard (`scripts/agent-harness/pre-tool-guard.mjs`) + `.githooks/`
  - Browser-safe RFC 2104 HMAC-SHA256 evidence validator (`packages/shared/src/governance/evidence-validator.ts`), 8 live signed constitutional runtime probes (`ConstitutionalRuntimeProbeService`), hash-chained governance audit listener (`ConstitutionalAuditListenerService`), live `withStrictTenantRls` callers, and 6-Mechanism Enforcement Dashboard on `/admin/cognition`
  - Universal 12-Step `KeyflowAgentHarness` + 6 platform adapters (`packages/shared/src/agent-harness/`), pure-leaf inbound governed MCP Server (`McpGovernanceModule` — 7 JSON-RPC 2.0 tools), Agent Bridge `v0.5.0` policy/OAuth/evidence module (`infrastructure/agent-bridge/policy-bridge-v05.mjs`), 8-vector adversarial compliance suite, and 10,500-trial formal property proofs (`.github/workflows/agent-compliance.yml`)

### 2. Remaining Structural & Wiring Debt (Honest Open Gaps)
- **Circular Module Dependency Cluster:** `module-dag-baseline.json` holds `maxSccSize=57`, `bidirectionalPairs=44`, `forwardRefCount=219` (zero regression across Waves A–F).
- **Direct `ModelGateway` Callers (`6`):** Irreducible wiring/census baseline (`ai.module.ts`, `ai-usage.service.ts`, `ai.controller.ts`, plus 3 static census files); `U05-R1` (`PR #655`) is **MERGED** on `main` (formal closure still awaits live-backend 18-journey `LIM-02` proof + independent reviewer sign-off).
- **Tracked Stage 2 & R&D Modules:** **9/9 `[T4_WIRED]`** (`0` coded-but-unwired modules remaining).
- **R&D Atlas Queue:** `50/50` taxonomy divisions in `research-taxonomy.json` and `15/15` seed papers in `source-register.json` are still in `RESEARCH_QUEUE` / `RESEARCH_ONLY`; `20` Multi-Lens R&D items are tracked with `T0–T8` tiers in `MULTI-LENS-RD-CORPUS.json`.
- **Legacy Docs Hygiene:** `docs/` contains historical roadmap/audit markdown files; treat them as **historical archive**, never live state.

### 3. Active Convergence Snapshot & Human-Only Actions
- **Merged on `origin/main`:** `U05-R1` (`#655`), Stage 3 Wave D (`#673–#676`), `KEY-GENESIS-001` (`#656–#671`), `Unkillable` (`#682–#686`), `wave4c` (`#681`), B08 + Symbol Anchors (`#688`), Python pins (`#693`).
- **Human-Only Actions Pending Post-Merge:**
  1. Apply GitHub Ruleset `28066634` hardening: `bash scripts/governance/apply-ruleset-hardening.sh --apply`
  2. Deploy Agent Bridge `v0.5.0` to Supabase staging: `bash infrastructure/agent-bridge/deploy-staging.sh --apply`
  3. Production (`keyflowos.com`) deploy from `fe0e6a609` via owner-triggered `deploy-production.yml` (`D-239`/`D-240`).
