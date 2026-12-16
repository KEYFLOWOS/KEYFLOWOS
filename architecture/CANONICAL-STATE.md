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
| **Living Constitution (`529` Clauses)** | `packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json` | `node --test scripts/ci/constitution-371-enforcement.spec.mjs` |
| **Computational R&D Atlas (`E01–E10`, `50` Divisions)** | `architecture/rd-atlas/README.md` | `node --test scripts/ci/rd-atlas-integrity.spec.mjs` |
| **Multi-Lens R&D Corpus (Bio/Physics/20-SWE/ICM/Econ)** | `architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json` | `node --test scripts/ci/rd-atlas-integrity.spec.mjs` |
| **Computational Capability Atlas (`E01–E10`)** | `architecture/cca/CCA-REGISTRY.json` | `node --test scripts/ci/cca-enforcement.spec.mjs` |
| **Real-World Business Autonomy (`13` Workflows)** | `architecture/benchmark-001/BENCHMARK-001.json` | `node scripts/ci/audit-enforcement-truth.mjs --json` |
| **Active Control Room (Historical/Worker Lane)** | GitHub Issue `#273` (`scripts/agent-control/control-room.json`) | `gh issue view 273 --comments` |

---

## Live Ground-Truth Snapshot (`origin/main@bb3e476bd` vs. Live Prod `fe0e6a609`)

Run `node scripts/ci/audit-enforcement-truth.mjs` to recompute live at any time.

### 1. Living Constitution (`529` Clauses) — Real Live-Caller Truth
- **Wired in Runtime Code (`apps/` or `packages/` with live callers):** `310`
- **CI / Workflow / Static-Gate Enforced:** `24`
- **Paper-Green / Registry-Only Runtime Files (`0` non-test callers):** `3` (`RULE-D-124`, `RULE-D-208`, `RULE-KF-DEC-019`)
- **Test/Fixture-Only `productionFiles` Citations:** `7` (`RULE-D-187`, `RULE-D-213`, `RULE-D-228`, `RULE-D-293`, `RULE-D-302`, `RULE-D-382`, `RULE-C06-LC-016`)
- **Orchestration-Plane (`42`) · Deferred Post-V1 (`17`) · Process/Human/Superseded (`126`)**

### 2. Remaining Structural & Wiring Debt (Honest Open Gaps)
- **Circular Module Dependency Cluster:** `module-dag-baseline.json` holds `maxSccSize=58`, `bidirectionalPairs=48`, `forwardRefCount=219`.
- **Direct `ModelGateway` Callers (`6`):** Addressed by `PR #655` (`U05-R1`, `CODE_REMEDIATIONS_VERIFIED_GREEN`, held open for merge + `LIM-02` live 18-journey proof).
- **Coded-but-Unwired Stage 2 Modules (`6` modules at `T3` on `main`):**
  - `ite-order-validator.ts`, `decision-rule-extractor.service.ts`, `contract-risk-evaluator.ts` → **wired by open `PR #674` (`D02`)**.
  - `google-business-profile-ops.ts`, `short-video-render-bridge.ts`, `research-surveillance-mission.ts` → **need live NestJS controller/scheduler wiring**.
- **R&D Atlas Queue:** `50/50` taxonomy divisions in `research-taxonomy.json` and `15/15` seed papers in `source-register.json` are still in `RESEARCH_QUEUE` / `RESEARCH_ONLY`; `20` Multi-Lens R&D items are now tracked with `T0–T8` tiers in `MULTI-LENS-RD-CORPUS.json`.
- **Legacy Docs Hygiene:** `docs/` contains 35+ historical roadmap/audit markdown files from Jul–Nov 2026; treat them as **historical archive**, never live state.

### 3. Active Parallel Lanes (Do Not Duplicate — Coordinate)
- **`U05-R1` (`LC-D40a`):** `PR #655` (`36/36` green, independent re-audit `CODE_REMEDIATIONS_VERIFIED_GREEN`, held open pending merge + `LIM-02`).
- **Stage 3 Wave D (`D01–D05`):** `PRs #673`, `#674`, `#675`, `#676` (all `36/36` green & `MERGEABLE/CLEAN`).
- **`KEY-GENESIS-001` (`KG-01..KG-09`):** `PRs #656–#658`, `#660`, `#663–#664`, `#671`.
- **Wave 3 Hardening:** `#668` and `#669` **MERGED**; `#661`, `#662`, `#670`, `#672` open.
- **Production (`keyflowos.com`):** Still on `fe0e6a609` (Stage 1); Stage 2 (`#648–#654`) + `#659`, `#665`, `#667–#669` are merged on `origin/main` awaiting human deploy.
