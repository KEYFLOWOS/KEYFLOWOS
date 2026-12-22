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
| **Ultimate Everyday-Apps Harness & App-Replacement Atlas (`C1–C9`, `UH-01..UH-09`, `33` OSS Repos)** | `architecture/rd-atlas/ULTIMATE-HARNESS-ATLAS.json` + `architecture/rd-atlas/dossiers/RD-DOSSIER-004-ULTIMATE-HARNESS.json` | `node --test scripts/ci/uh01-deterministic-harness.spec.mjs` |
| **Computational Capability Atlas (`E01–E10`)** | `architecture/cca/CCA-REGISTRY.json` | `node --test scripts/ci/cca-enforcement.spec.mjs` |
| **Real-World Business Autonomy (`13` Workflows)** | `architecture/benchmark-001/BENCHMARK-001.json` | `node scripts/ci/audit-enforcement-truth.mjs --json` |
| **De-Monolithization Master Plan (`DM-01..DM-10`)** | `architecture/DEMONOLITHIZATION-PLAN.json` | `gh pr list --state open --limit 100 --json number,title,files` |
| **Active Control Room (Historical/Worker Lane)** | GitHub Issue `#273` (`scripts/agent-control/control-room.json`) | `gh issue view 273 --comments` |

---

## Live Ground-Truth Snapshot (`origin/main@525e25376` vs. Live Prod `fe0e6a609`)

Run `node scripts/ci/audit-enforcement-truth.mjs` to recompute live at any time.

### 1. Living Constitution (`529` Clauses) — Real Live-Caller Truth
- **Wired in Runtime Code (`apps/` or `packages/` with live callers):** `318`
- **CI / Workflow / Static-Gate Enforced:** `26`
- **Paper-Green / Registry-Only Runtime Files (`0` non-test callers):** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Test/Fixture-Only `productionFiles` Citations:** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Orchestration-Plane (`42`) · Deferred Post-V1 (`17`) · Process/Human/Superseded (`126`)**

### 2. Remaining Structural & Wiring Debt (Honest Open Gaps)
- **Circular Module Dependency Cluster:** `module-dag-baseline.json` holds `maxSccSize=58`, `bidirectionalPairs=48`, `forwardRefCount=219` (active shatter in parallel Waves `5B/6/10A-10E/11A`: `#717, #722, #735-#739, #741`).
- **Code & Schema Monoliths (`DM-01..DM-10`):** Baseline on `525e25376` has `98` server `>1,000L` (`22` `>2,000L`), `37` web `>1,000L` (`3` `>2,000L`), and `13,031L` `schema.prisma`. Waves **DM-01..DM-06** (`#740, #742, #743, #744, #745, #746`) shatter `9` zero-collision god files (`18,485L`), add the Twelve-Factor API/Worker bulkhead, and wire the shrink-only CI fitness ratchet. Waves **DM-07..DM-10** unlock automatically as prerequisite PRs in `architecture/DEMONOLITHIZATION-PLAN.json` merge to `main`.
- **Direct `ModelGateway` Callers (`6`):** Irreducible wiring/census baseline (`ai.module.ts`, `ai-usage.service.ts`, `ai.controller.ts`, plus 3 static census files); `U05-R1` (`PR #655`) is **MERGED** on `main` (formal closure still awaits live-backend 18-journey `LIM-02` proof + independent reviewer sign-off).
- **Tracked Stage 2 & R&D Modules:** **9/9 `[T4_WIRED]`** (`0` coded-but-unwired modules remaining after `#674` + `#688` merged!).
- **R&D Atlas Queue:** `50/50` taxonomy divisions in `research-taxonomy.json` and `15/15` seed papers in `source-register.json` are still in `RESEARCH_QUEUE` / `RESEARCH_ONLY`; `20` Multi-Lens R&D items are tracked with `T0–T8` tiers in `MULTI-LENS-RD-CORPUS.json`.
- **Legacy Docs Hygiene:** `docs/` contains historical roadmap/audit markdown files (e.g., `FREELANCER_HARDENING_ROADMAP.md`, `PRODUCTION_READINESS.md`); treat them as **historical archive**, never live state.

### 3. Active Convergence Snapshot
- **Merged on `origin/main`:** `U05-R1` (`#655`), Stage 3 Wave D (`#673–#676`), `KEY-GENESIS-001` (`#656–#671`), `Unkillable` (`#682–#686`), `wave4c` (`#681`), B08 + Symbol Anchors (`#688`), Runtime fixes & CI mirror (`#689, #690`), Dependabot zero-alerts (`#691`), Python pins (`#693`).
- **Open De-Monolithization & Living Memory PRs (Antigravity lane):** Living Memory (`#718`), `DM-01` (`#740`), `DM-02` (`#742`), `DM-03` (`#743`), `DM-04` (`#744`), `DM-05` (`#745`), `DM-06` (`#746`).
- **Production (`keyflowos.com`):** Still on `fe0e6a609` (Stage 1); `origin/main` awaits human-only deployment (`D-239`/`D-240`).
