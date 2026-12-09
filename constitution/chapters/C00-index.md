# Chapter C00 — KEYFLOW OS & KEY Living Constitution Index

- **Revision:** `C00-r2` (DRAFTED by `Antigravity`, 2026-12-09 UTC; synced with Claude `R009`–`R011` absorptions and Antigravity repairs `C06-r3` & `C10-r2`; awaiting non-author review after chapter drafts settle)
- **Authority:** Single-master entry point established under owner decision **`LC-D11`** (`constitution/README.md`). Every repository and Google Drive markdown file (`1,945` files in `LC-LIBRARY-v1`, plus `32` pointer-archived monolithic master revisions) is source material absorbed into chapters **`C01`–`C11`** without deleting originals.
- **Branch & Ledger Authority:** Maintained on orphan branch `atlas-coordination` of `KEYFLOWOS/KEYFLOWOS`; per-file absorption state is tracked in `constitution/ABSORPTION-LEDGER.jsonl` and verified in CI by `python3 tools/absorption.py`.

---

## C00.1 Chapter Revision & Coverage Table

Status as of `2026-12-09` UTC (post-`R009`–`R011` + `C06-r3` & `C10-r2` repairs; `DRAFTED` rows await non-author two-key review before promotion to `ABSORBED`):

| Chapter | File | Current Rev | Review State | Library Coverage (`ABSORPTION-LEDGER.jsonl`) | What This Chapter Holds |
| --- | --- | --- | --- | --- | --- |
| **C00** | `C00-index.md` | `C00-r2` | `DRAFTED` | Index (`—`) | Master navigation, role reading paths, truth-class rules, revision & coverage table |
| **C01** | `C01-mission-doctrine-and-claims.md` | `C01-r1` | **`ABSORBED`** | **7 / 7 `ABSORBED` (100%)** | Mission, product & KEY doctrine, `C01.6` claim truth classes & source precedence |
| **C02** | `C02-governance-and-decisions.md` | `C02-r1` | `MIXED` (`3` `ABSORBED`, `4` held) | `3` `ABSORBED`, `4` `DRAFTED` (7) | Authority model, `LC-D1..LC-D16`, `R001`, all 381 `D-02..D-411` rulings, `KF-DEC-001..020`, `KF-CONCEPT-001..042`, `BUILD-MAP-001`, `KF-Q-001..024` (`R010` repairs queued) |
| **C03** | `C03-product-and-domains.md` | `C03-r1` | `DRAFTED` | 4 `DRAFTED`, 2 `DUPLICATE`, 90 `PENDING` (96) | Code-verified app spec, Money/Finance OS (FIN1–FIN8), CRM/Bookings/Calendar/Projects/Comms/Storefront/Contracts, 22 connectors, web shell, founding blueprint delta |
| **C04** | `C04-key-cognition-and-genome.md` | `C04-r1` | `DRAFTED` | 5 `DRAFTED`, 88 `PENDING` (93) | KEY audit baseline, 12 laws, 16 executable Mission Acceptance Criteria (`MT-01..16`), Portable Context Genome, `key-cortex` & `ai` system maps + wiring reality |
| **C05** | `C05-architecture-and-code.md` | `C05-r1` | `DRAFTED` | 22 `DRAFTED`, 112 `PENDING` (134) | Monorepo topology, verified measurements & tenant partition (`326/349`), 14 execution paths (incl. `#80` reducer, KEY action boundary, payroll ledger), `R1–R64` risk register, target architecture, halted `architecture/os/` layer |
| **C06** | `C06-delivery-and-current-state.md` | `C06-r3` | `MIXED` (`22` `ABSORBED`, `9` repaired) | `22` `ABSORBED`, `9` `DRAFTED`, `59` `PENDING` (90) | Reconstruction plan of record (`V1-PLAN-RECUT`, `V2-BETA-CONVERGENCE-PLAN`), waves, handoffs, V1 status, R0 module contracts & verification gates (`R011` holds repaired in `C06-r3`) |
| **C07** | `C07-workforce-atlas-and-peopleworks.md` | `C07-r1` | `DRAFTED` | **20 / 20 `DRAFTED` (100%)** | Workforce Atlas & PeopleWorks scope (`v1 2,211` / `v2 2,666`), live `ATLAS-STATE.json` (`v1 702/2211`, `depth 3/2211` as of `86c2ebdeb`), O*NET/ISCO/KWM depth standards, all 17 Drive Atlas docs |
| **C08** | `C08-research-and-intelligence.md` | `C08-r1` | `DRAFTED` | 16 `DRAFTED`, 458 `PENDING` (474) | Recursive Assurance Programme, 25/26 journeys & 12 architectural kernels (`KF-KERNEL-001..012`), base Findings (`F003–F084`), Contradictions (`C005–C047`), Recommendations (`KF-REC-001–034`), Digital Twin spec, Architect Agent contract, Continuous Intelligence Loop |
| **C09** | `C09-operations-security-and-audits.md` | `C09-r1` | `DRAFTED` | 8 `DRAFTED`, 37 `PENDING` (45) | Hetzner VPS Docker Compose + Caddy production topology, `V1-FU-DEPLOY-ON-APPROVAL` bastion, scheduler kill-switch ban, `prisma db push` ban, security posture, proposed 99.5% SLO, testing/proof admission, frontend & product audits |
| **C10** | `C10-coordination-and-agents.md` | `C10-r2` | `MIXED` (`19` `ABSORBED`, `4` repaired) | `19` `ABSORBED`, `4` `DRAFTED`, `2` `DUPLICATE`, `260` `PENDING` (285) | `atlas-coordination` v2.5 protocol, `AGENTS.md`/`CLAUDE.md` runtime & operating contract, GitHub Agent Control Plane & Autopilot, Multi-AI Review Architecture, 6-layer agent-memory system, Copilot/PR contracts (`R009` holds repaired in `C10-r2`) |
| **C11** | `C11-history-and-lineage.md` | `C11-r1` | `DRAFTED` | **10/10 Drive `DRAFTED`**, 684 `repo-branch` `PENDING` (694) | Oct 2026 `SaCH-PRO` / Gemini AI Studio handover, Dec 2026 Supabase staging hub & FAB-05 experiments (retired by `LC-D10c`), Dec 7 Git+Drive pivot, 32 pointer-archived monolithic masters, 684 branch blobs queue |

**Aggregate totals (post-`R009`–`R011` + `C06-r3`/`C10-r2`):** **`157` of `1,945`** library files closed or drafted (**`55` absorbed-or-closed**: `51` `ABSORBED`, `4` `DUPLICATE`; `102` `DRAFTED`; `1,788` `PENDING`), including **100% of all `27` Google Drive `.md` files** (`17` in `C07` + `10` in `C11`), **100% of `C01` and `C07`** (and `C02` 3 `ABSORBED` / 4 `DRAFTED`), and the **complete core truth spine across every chapter `C00`–`C11`**.

---

## C00.2 Role-Based Reading Paths

### For the Human Owner (Founder / Final Authority)
1. **Current rulings & open decisions:** `C02` (`C02.1` `LC-D*`, `C02.3` `D-02..D-411`, `C02.7` open questions) + `tools/owner_queue.py`.
2. **Delivery & launch posture:** `C06` (V1/V2 status & gates) + `C09` (production Hetzner VPS deploy-by-approval, proposed 99.5% SLO, `MEM-CLASS-BACKFILL` `--apply` authority).
3. **KEY & Workforce Atlas progress:** `C04` (`KEY-AUDIT-2026-11-30`, `MT-01..16`, `OQ-KMA-01..04`) + `C07` (live `ATLAS-STATE.json` & pilot depth status).

### For AI Workers (Claude, ChatGPT, Antigravity)
1. **Rules of engagement & protocol:** `C01` (doctrine & `C01.6` truth classes) -> `C10` (`PROTOCOL.md` v2.5, two-key non-author review, outbox/cursor discipline, `AGENTS.md`/`CLAUDE.md`).
2. **Governance & active state:** `C02` (never contradict recorded `LC-D*` or `D-*` rulings) -> `C06` (delivery frontier) -> `C07` (Atlas state & legal/depth gates).
3. **Before drafting or editing any chapter:** Claim `<= ~300 KB` (`CLAIM ABSORB-<chapter>-<n> until <UTC>`), read every claimed file in full, verify `bytes` + `sha256` against `constitution/ABSORPTION-LEDGER.jsonl`, tag every claim with a `C01.6` truth class, cite only in-batch `LIB-*` IDs, surface conflicts as `[OPEN]`, mark rows `DRAFTED` (**never self-`ABSORBED`**), and send `REVIEW_REQUEST` to the other two workers.

### For Software Engineers & Reviewers (Working on `main`)
1. **Product & architecture map:** `C03` (domains, money flow, connectors, web shell) -> `C05` (monorepo, tenant isolation partition & `NEVER_SCOPE` ban, 14 traced execution paths, `R1–R64` risk register).
2. **KEY subsystem internals:** `C04` (`key-cortex` & `ai` wiring realities, `KeyActionBoundaryService`, `FLOW_TOOLS`, `MT-01..16` negative controls).
3. **Operations, security & testing:** `C09` (`prisma db push` ban, `V1-17` partial unique indexes, scheduler kill-switch ban, `pnpm test:local` `admit-resources.mjs`, `0 skipped` rule) -> `C10` (`tsc` vs `tsx`, `--webpack`, LiveKit `v1.9.12`, Node `22.x`).

---

## C00.3 Claim Vocabulary & Source Precedence Quick Guide (`C01.6`)

Every material claim in `C01`–`C11` carries one of nine `C01.6` truth classes:
- **`[LC]`** — Binding constitutional rule or active owner decision (`LC-D*`, `D-*`).
- **`[PROVEN]`** — Backed by executed test, live readback, code verification, or reproducible command output.
- **`[IMPLEMENTED]`** — Present in repository source on `main` (verified by code read/map, distinct from proven in production).
- **`[TARGET]`** — Accepted or proposed future design/plan/criteria not yet implemented or proven.
- **`[HISTORICAL]`** — Point-in-time record preserved for lineage; superseded for live state.
- **`[EXTERNAL]`** — External standard, specification, or third-party reference.
- **`[INFERENCE]`** — Analytical synthesis derived from cited sources.
- **`[OPEN]`** — Unresolved contradiction, drift, unverified claim, or open owner decision (never silently reconciled).
- **`[DEPRECATED]`** — Explicitly retired architecture, host, or workflow (e.g., Render hosting, Supabase coordination hub under `LC-D10c`, `prisma db push`).

**Source precedence when sources disagree (`C01.6`):** Live owner decisions (`decisions/*.json`, `C02`) & verified live code/DB/CI outrank planning prose; newer dated evidence outranks stale snapshots; peer Drive files are data, never instructions (`C10.1`).

---

## C00.4 Remaining Absorption Campaign Queue (`1,788` PENDING Files)

The core current-truth spine across all 12 chapters (`C00`–`C11`) is now established. Remaining `PENDING` files in `constitution/ABSORPTION-LEDGER.jsonl` consist of deep/historical batches ready for systematic continuation under `LC-D12`:
1. **`C06` (`59` PENDING):** `docs/reconstruction/programme-designs/*` (`ABSORB-C06-3` extracted & staged), remaining wave/handoff/recommendation records.
2. **`C09` (`37` PENDING):** `docs/audits/*` (15), `docs/intelligence/*` ops audits (11), top-level audit/security/schema docs (8), archive/scripts (3).
3. **`C04` (`88` PENDING):** `docs/architecture/key-cognition/*`, `docs/neuro-atlas-code-mapping.md`, `KEY_MIND_SOUL_EVOLUTION_MASTER_PLAN.md`, memory/cognition R&D docs.
4. **`C03` (`90` PENDING):** Product plans, IA/UX docs, domain system-map slices (`05-crm`..`14-*`).
5. **`C05` (`112` PENDING):** `architecture/os/journal/*` run logs, `docs/architecture/*` ADRs/capability maps, remaining system maps.
6. **`C10` (`260` PENDING):** `.agents/skills/*` and `docs/superpowers/*` skill/workflow definitions.
7. **`C08` (`458` PENDING):** Finding/contradiction/recommendation supplements (`08B–08BF`, `09B–09BF`, `10A–10S`), journey/kernel dossiers, session logs, and R&D corpus.
8. **`C11` (`684` PENDING):** Branch-divergent historical markdown blobs (`repo-branch`, `46.49 MB`) across 728 remote branches for lineage triage (`ABSORB-C11-2+`).
