# KEYFLOWOS Computational Capability Atlas (CCA) & 10-Engine Execution Plan

> **Status:** ADOPTED (Owner Authorization 2026-12-13)
> **Enforced by:** `scripts/ci/cca-enforcement.spec.mjs` (registered in `.github/workflows/ci-cd.yml`)
> **Registries:** `architecture/cca/CCA-REGISTRY.json` · `architecture/cca/WORKFORCE-TO-CCA-MAP.json`
> **Constitutional Alignment:** `packages/shared/src/constitution.ts` (`MECH:M01–M12`, `LC-D7c`, `LC-D40a`, `BAN-001..007`)

---

## 1. Core Architectural Law

**KEY (`MECH:M11`) must never reason from scratch when a deterministic computational engine (`MECH:M01–M10`) is more accurate, cheaper, faster, and verifiable.**

Every business capability in KEYFLOWOS — across all industries and Workforce Atlas occupations — is implemented by binding domain specifications (data, constraints, policies, lifecycles) onto **10 Reusable Specialist Engines (`E01–E10`)**, enforced across **5 non-bypassable verification layers**.

---

## 2. The 10 Reusable Specialist Engines (`E01–E10`)

| Engine | Mechanism | Responsibility | Technology & VPS Posture | Status |
|---|---|---|---|---|
| **E01** | `MECH:M01` | **State Machine Kernel** — typed lifecycles, guards, terminal states, audit traces | Pure zero-dep TS (`packages/shared/src/deterministic/state-machine.ts`) | **Phase A — PROVEN** |
| **E02** | `MECH:M04` | **Transactional Outbox & Durable Saga Engine** — crash-resume steps, LIFO compensation, idempotency | Pure zero-dep TS (`saga-outbox.ts`) + NestJS Prisma bridge (`phase-b-runtime.service.ts`) | **Phase B — PROVEN** |
| **E03** | `MECH:M02` | **Policy-as-Code & Ledger Integrity Kernel** — declarative `allow/deny/escalate` rules + exact integer cents | Pure zero-dep TS (`policy-engine.ts`, `invoice-balance.ts`) + `constitution.ts` | **Phase A — PROVEN** |
| **E04** | `MECH:M03` | **Constraint Optimization Engine** — multi-constraint scheduling, staff rostering, VRPTW routing | TS fast-path (`constraint-scheduler.ts`) + Python OR-Tools/exact sidecar (`apps/compute-engine`) | **Phase A + D — PROVEN** |
| **E05** | `MECH:M06` | **Statistical, Forecasting & Classical ML Engine** — Holt/Holt-Winters, MAD/Z-score, EOQ, RFM clustering | Pure zero-dep TS (`packages/shared/src/deterministic/stats-engine.ts`) | **Phase A — PROVEN** |
| **E06** | `MECH:M08` | **Simulation & Digital Twin Engine** — seeded Monte Carlo runway + discrete-event queue twin | Pure TS (`monte-carlo.ts`) + Python SimPy/DES sidecar (`apps/compute-engine`) | **Phase A + D — PROVEN** |
| **E07** | `MECH:M05`/`M07` | **Knowledge Graph & Hybrid Search Engine** — BFS blast radius, Kahn topo sort, PG RLS graph, BM25 + vector RRF | Pure TS (`impact-graph.ts`, `hybrid-search.ts`) + Postgres CTE/`pgvector` (Reject Neo4j/OpenSearch) | **Phase A + C — PROVEN** |
| **E08** | `MECH:M01`/`M07` | **Signal, OCR, Hardware & Spatial Engine** — linear-time receipt/slip parsers, WGS84/PostGIS geofencing | Pure TS (`spatial-ocr.ts`) + Postgres `PostGIS` + existing Docling/PhoneBridge | **Phase C — PROVEN** |
| **E09** | `MECH:M01`/`M04` | **Homeostasis & SRE Control Loop** — circuit breakers, adaptive backoff, per-tenant fairness, SRE burn-rate | Pure TS (`circuit-breaker.ts`) + NestJS homeostasis telemetry (`phase-b-runtime.service.ts`) | **Phase B — PROVEN** |
| **E10** | `MECH:M09`/`M10` | **Metaprogramming & Proof Factory** — seeded property runner, 6 formal Z3/SMT2 invariants, Spec-to-Module factory | `property-runner.ts` + `architecture/formal/` + `scripts/module-factory/` + CI gates | **Phase A + E — PROVEN** |

### Explicit VPS Technology Rejections (Standing Ruling)
Do **not** deploy Kafka, Kubernetes, Apache Spark, Neo4j, OpenSearch, or Camunda on the single-VPS production host. PostgreSQL 16 + Redis/BullMQ + NestJS + 1 stateless Python compute sidecar (`apps/compute-engine`) satisfies all 25 domains without distributed-cluster ops overhead.

---

## 3. The 5-Layer Enforcement Contract (Zero Fake-Green)

1. **Layer 1 — Type & Database Physics:** Strict TypeScript, Zod/class-validator DTOs (`BAN-006`), `NUMERIC(18,4)` money (`float-money-columns.spec.mjs`), 347-table PostgreSQL RLS (`rls-tenant-coverage.spec.mjs`).
2. **Layer 2 — Declarative State & Policy Contracts:** `E01` StateMachine guards + `E03` fail-closed Policy Engine + `assertMechanismSelection()` (`LC-D40a`).
3. **Layer 3 — Property-Based & Formal Invariant Proofs:** Deterministic seeded randomized property tests (`property-runner.ts` running 200–1,000 trials per invariant in Vitest) + Formal Z3/SMT2 proofs (`architecture/formal/verify_invariants.py` + `crown-jewel-invariants.smt2`) for all 6 crown-jewel invariants with mandatory mutation negative controls.
4. **Layer 4 — AST & Registry CI Censuses:** `scripts/ci/cca-enforcement.spec.mjs` (enforces 15/15 `PROVEN`, zero missing code/proof files, 100% Workforce-to-CCA closure, zero external/LLM imports in `packages/shared/src/deterministic/`, Python compute sidecar `unittest` execution, and formal invariant verification) + `scripts/module-factory/factory.spec.mjs`.
5. **Layer 5 — Runtime Homeostasis & Audit:** Transactional Outbox + Durable Saga checkpoints (`E02`), provider circuit breakers + per-tenant fairness (`E09`), and SRE multi-window burn-rate telemetry.

---

## 4. Phased Execution Record (Phases A–E Complete — 15/15 PROVEN)

- **Phase A (PROVEN):** Plan + registries (`architecture/cca/`), `E01` StateMachine, `E03` Policy-as-Code, `E05` Holt-Winters/EOQ/RFM, `E06a` Monte Carlo Cashflow Twin, `E10a` Property Runner, and CI gate `cca-enforcement.spec.mjs`.
- **Phase B (PROVEN):** `E02` Transactional Outbox + Durable Saga Crash-Resume/LIFO Compensation + Universal Idempotency, `E09` Circuit Breakers + Per-Tenant Fairness + SRE Burn Rate, and NestJS `DeterministicRuntimeService`.
- **Phase C (PROVEN):** `E07` Tenant-Scoped Business Knowledge Graph + Hybrid BM25/Vector RRF Search + PG RLS SQL builders, and `E08` WGS84/PostGIS Spatial Engine + Guaranteed O(n) Linear-Time Receipt & Bank-Slip Parsers.
- **Phase D (PROVEN):** Stateless Python Compute Sidecar (`apps/compute-engine`) wrapping Google OR-Tools (CP-SAT Rostering + VRPTW) and SimPy Discrete-Event Queue Twin + NestJS circuit-broken `ComputeSidecarClient`.
- **Phase E (PROVEN):** 6 Crown-Jewel Formal Invariant Proofs (`architecture/formal/crown-jewel-invariants.smt2` + `verify_invariants.py` with mutation negative controls), `E10` Spec-to-Module Metaprogramming Factory (`scripts/module-factory/`), and 15/15 Workforce-to-CCA closure enforced in CI.
