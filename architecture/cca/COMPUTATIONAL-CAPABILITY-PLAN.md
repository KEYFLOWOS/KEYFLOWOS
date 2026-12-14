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

| Engine | Mechanism | Responsibility | Technology & VPS Posture | Phase |
|---|---|---|---|---|
| **E01** | `MECH:M01` | **State Machine Kernel** — typed lifecycles, guards, terminal states, audit traces | Pure zero-dep TS (`packages/shared/src/deterministic/state-machine.ts`) | **Phase A (PROVEN)** |
| **E02** | `MECH:M04` | **Transactional Outbox & Durable Saga Engine** — crash-resume steps, idempotency, compensations | PostgreSQL outbox + checkpoints + existing `BullMQ` (no Kafka/Temporal yet) | **Phase B (TARGET)** |
| **E03** | `MECH:M02` | **Policy-as-Code & Ledger Integrity Kernel** — declarative `allow/deny/escalate` rules with traces + Merkle audit chain | Pure zero-dep TS (`packages/shared/src/deterministic/policy-engine.ts`) + `core/authority/` | **Phase A (PROVEN)** |
| **E04** | `MECH:M03` | **Constraint Optimization Engine** — multi-constraint scheduling, staff rostering, VRPTW routing | TS fast-path (`constraint-scheduler.ts`) + stateless Python `OR-Tools` sidecar (Phase D) | **Phase A (SEED) → D** |
| **E05** | `MECH:M06` | **Statistical, Forecasting & Classical ML Engine** — Holt/Holt-Winters, MAD/Z-score anomaly, EOQ safety stock, RFM clustering | Pure zero-dep TS (`packages/shared/src/deterministic/stats-engine.ts`) | **Phase A (PROVEN)** |
| **E06** | `MECH:M08` | **Simulation & Digital Twin Engine** — seeded Monte Carlo cashflow runway + discrete-event operations twin | Pure zero-dep TS (`monte-carlo.ts`) + `SimPy` sidecar (Phase D) | **Phase A (PROVEN) → D** |
| **E07** | `MECH:M05`/`M07` | **Knowledge Graph & Hybrid Search Engine** — BFS blast radius, Kahn topo sort, PG typed graph, BM25 + `pgvector` RRF | Pure TS (`impact-graph.ts`) + Postgres CTE/`pgvector` (Reject Neo4j/OpenSearch) | **Phase A (SEED) → C** |
| **E08** | `MECH:M01`/`M07` | **Signal, OCR, Hardware & Spatial Engine** — Docling OCR, slip parsers, PhoneBridge 32 capabilities, PostGIS | Existing `docling` + `phone-bridge.ts` + Postgres `PostGIS` (Phase C) | **Phase C (TARGET)** |
| **E09** | `MECH:M01`/`M04` | **Homeostasis & SRE Control Loop** — circuit breakers, adaptive backoff, per-tenant fairness, OTel SLOs | NestJS + Redis + OpenTelemetry → `/admin/ops` | **Phase B (TARGET)** |
| **E10** | `MECH:M09`/`M10` | **Metaprogramming & Proof Factory** — seeded property testing, Z3 formal proofs, AST censuses, spec-to-module generator | Zero-dep `property-runner.ts` + 61 AST censuses + Z3 (Phase C) + Factory (Phase E) | **Phase A (PROVEN) → C/E** |

### Explicit VPS Technology Rejections (Standing Ruling)
Do **not** deploy Kafka, Kubernetes, Apache Spark, Neo4j, OpenSearch, or Camunda on the single-VPS production host. PostgreSQL 16 + Redis/BullMQ + NestJS + 1 optional stateless Python compute sidecar (`apps/compute-engine`) satisfies all 25 domains without distributed-cluster ops overhead.

---

## 3. The 5-Layer Enforcement Contract (Zero Fake-Green)

1. **Layer 1 — Type & Database Physics:** Strict TypeScript, Zod/class-validator DTOs (`BAN-006`), `NUMERIC(18,4)` money (`float-money-columns.spec.mjs`), 347-table PostgreSQL RLS (`rls-tenant-coverage.spec.mjs`).
2. **Layer 2 — Declarative State & Policy Contracts:** `E01` StateMachine guards + `E03` fail-closed Policy Engine + `assertMechanismSelection()` (`LC-D40a`).
3. **Layer 3 — Property-Based & Formal Invariant Proofs:** Deterministic seeded randomized property tests (`property-runner.ts` running 500–1,000 trials per invariant in Vitest) + Z3 formal models (`architecture/formal/`, Phase C) for the 6 crown-jewel invariants (financial conservation, tenant non-interference, payment uniqueness, booking exclusion, approval gate, ratchet monotonicity).
4. **Layer 4 — AST & Registry CI Censuses:** `scripts/ci/cca-enforcement.spec.mjs` (blocks merge if any `PROVEN`/`IMPLEMENTED` CCA primitive points to missing code or proof files, uses `MECH:M11` on a `zeroAi` capability, drops below registry floor, or leaves orphaned Workforce mappings) + `phase4-deterministic-engines.spec.mjs` (enforces zero third-party/LLM imports in `packages/shared/src/deterministic/`).
5. **Layer 5 — Runtime Homeostasis & Audit:** Transactional Outbox lag alerting, circuit breakers (`E09`), and tamper-evident audit hashes surfaced on `/admin/ops`.

---

## 4. Phased Roadmap (Phases A–E)

- **Phase A (Implemented & Enforced in this PR):** Adopt plan + registries (`architecture/cca/`), ship `E01` StateMachine Kernel, `E03` Policy-as-Code Kernel, upgraded `E05` (Holt-Winters + EOQ + RFM), `E06a` Monte Carlo Cashflow Simulator, `E10a` Deterministic Seeded Property-Testing Runner, 1,000-trial property proofs across money/state/policy/scheduling/stats/graph/simulation, and CI gate `scripts/ci/cca-enforcement.spec.mjs`.
- **Phase B (Next Wave):** `E02` PostgreSQL Transactional Outbox + Durable Saga Checkpoints + Universal Idempotency Guard + `E09` Circuit Breakers & Per-Tenant Fairness Queues.
- **Phase C:** 6 Z3 formal invariant specs (`architecture/formal/`), `E07` PG Typed Knowledge Graph + RRF Hybrid Search, `PostGIS` spatial extension.
- **Phase D:** Stateless internal Python Compute Sidecar (`apps/compute-engine`) wrapping Google OR-Tools (CP-SAT + VRPTW) and SimPy discrete-event twin.
- **Phase E:** `E10` Spec-to-Module Metaprogramming Factory (`tools/module-factory/`).
