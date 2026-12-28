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
| **Universal Live Burn-Down & Ever-Evolving Ledger** | `architecture/LIVE-BURNDOWN-AND-LEDGER.md` (`architecture/LIVE-BURNDOWN-AND-LEDGER.json`) | `node scripts/ci/compile-burndown-ledger.mjs --check` |
| **Canonical Organism DNA (`16` Genes, `100%` Module Map)** | `architecture/ORGANISM-DNA.json` | `node --test scripts/ci/organism-dna-gate.spec.mjs` |
| **Culture-As-Code Anti-Repeat Immune Ledger** | `architecture/MISTAKE-AND-DRIFT-LEDGER.json` | `node --test scripts/ci/organism-dna-gate.spec.mjs` |
| **Constitutional Convergence Epoch (HLC Merkle-CRDT)** | `architecture/CONVERGENCE-EPOCH.json` | `node scripts/ci/converge-living-truth.mjs --check` |
| **Unbounded N-Stream Conflict-Free Orchestrator (`ORCH-N-STREAM-01`)** | `scripts/orchestration/n-stream-orchestrator.mjs` | `node --test scripts/agent-memory/tests/n-stream-orchestration.spec.mjs` |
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

## Live Ground-Truth Snapshot (`origin/main@bb22edf05`, 2026-12-24)

Run `node scripts/ci/audit-enforcement-truth.mjs` and `node scripts/os/os-heartbeat.mjs` to recompute live at any time.

### 1. Living Constitution (`563` Clauses) — Real Live-Caller Truth
- **Wired in Runtime Code (`apps/` or `packages/` with live callers):** `312`
- **CI / Workflow / Static-Gate Enforced:** `36` (`348` total `ENFORCED_IN_CODE`)
- **Paper-Green / Registry-Only Runtime Files (`0` non-test callers):** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Test/Fixture-Only `productionFiles` Citations:** `0` *(permanently locked at 0 by `rd-atlas-integrity.spec.mjs`)*
- **Orchestration-Plane (`57`) · Deferred Post-V1 (`17`) · Superseded (`14`) · Human/Policy (`20`) · Process (`107`)**

### 2. Remaining Structural & Wiring Debt (Honest Open Gaps on `origin/main@bb22edf05`)
- **Circular Module Dependency Cluster:** `module-dag-baseline.json` holds `maxSccSize=48`, `bidirectionalPairs=37`, `forwardRefCount=217` (`76` files / `177` ratcheted sites).
- **Code & Schema Hygiene:** `80` server files `>1,000L` (`19` `>2,000L`, `15` legacy god-file ratchets), `21` web `>1,000L`, `13,105L` `schema.prisma` (`448` models), and `1,065` bare catches (`405` server + `660` web).
- **Security & Supply Chain:** `0` Critical/High npm CVEs (`#1046` `domutils >=4.1.0` merged); `auth.public_handlers` slashed to `117` (down from `219`); `tenant.acknowledged_unscoped=0`; `events.known_dead=0`; `billing.unenforced_limits=0`. `RR-DB-CRYPTO-PROD-GUARD` remains held on owner `OQ-5`.
- **Living OS & Multi-Agent Coordination:** `architecture/os/state/STATE.md` refreshed to `2026-12-24` and guarded by `scripts/os/os-heartbeat.mjs` (`.github/workflows/os-heartbeat.yml`). Pre-code multi-chat file leasing lives in `scripts/orchestration/file-lease.mjs` (`architecture/os/state/ACTIVE_FILE_LEASES.json`).
- **Legacy Docs Hygiene:** `docs/` contains historical roadmap/audit markdown files; treat them as **historical archive**, never live state.

### 3. Active Convergence Snapshot (Owner Approved 11-Arena + `IMMUNE-OS-01` Plan, 2026-12-24)
- **Merged on `origin/main`:** `#1046` (`domutils` 0 High/Crit CVEs), `#1025` (`RD-DOSSIER-003` T6), `#1039` (`RR-OPENSOURCE-PROVIDER-SPLIT`), `#1036` (`FU-L-030`), `#1142`–`#1147` (strict typing).
- **Active Wave 0 Operational Fixes & Rebased Fabric/Compute Queue:** `#1154` (EveningSweep 8 E2E 500s), `#1155` (`ORCH-02` GraphQL pagination), `#1156` (nightly `ci-cd.yml` secret scan range), `#1050`/`#1057` (`D2`/`H11` E2E), `#1054`/`#1055`/`#1058`/`#1059`/`#1062` (Federated Inference Fabric), `#1064`/`#1070` (`EVENT-ORCH-01/02`).
- **Production (`keyflowos.com`):** Awaits human-only deployment gates (`D-239`/`D-240`, `DEPLOY-BY-APPROVAL-BOOTSTRAP`, `GATE-STAGING-RUN`, `GATE-PILOT-10`, `GATE-OWNER-TEST`, `OQ-5`).

## Live Compiled Map Accounting (Auto-Synced — Zero Drift)

<!-- AUTO-MAP:START -->
> **Compiled by `node scripts/ci/live-map.mjs --write` (Zero-Drift Merkle Root: `ef04f76265733397`)**

| Live L0 Dimension | Exact Compiled Count |
|---|---:|
| Runtime Non-Test Source Files (`apps/` + `packages/`) | `3612` |
| Mapped HTTP / Next.js Routes & Pages | `2614` |
| Domain Event Flows Tracked | `326` |
| Prisma Schema Models (`13104L`) | `448` |
| Living Constitution (`563` Clauses): Wired Runtime / CI-Gated | `312` / `36` (`0` paper-green) |
| NestJS Module DAG: `maxSccSize` / Bidirectional Pairs / `forwardRef`s | `39` / `22` / `160` |
| Monoliths `>1,000L` (Server / Web) & Server `>2,000L` | `61` / `21` (`17` `>2,000L`) |
| R&D Atlas Taxonomy Queue / Multi-Lens Corpus | `27/undefined` / `23` |
<!-- AUTO-MAP:END -->
