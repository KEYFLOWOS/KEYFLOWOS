# KEYFLOW OS — Independent Software Engineering & Computational R&D Technical Assessment

> **Audit Anchor:** `KEYFLOWOS/KEYFLOWOS` `origin/main` @ `a5c478be0dcac2f6bc471b84ceadc53c8abaa349` (15 December 2026)  
> **Reviewed Specification:** *Computational Intelligence R&D Master Specification v2.0* (`KEYFLOWOS_Computational_RnD_Master_v2.0.md` + 9-file `KEYFLOWOS_RnD_Developer_Review_v2.0.zip`)  
> **Review Posture:** Independent, critical, evidence-graded engineering assessment. No speculative claims are elevated to operational proof; all defects, call counts, and file anchors are verified directly from `origin/main@a5c478be0`.

---

## Executive Verdict & Four Independent Challenges to Spec v2.0

ChatGPT's *Computational Intelligence R&D Master Specification v2.0* gets the **single most important diagnosis right**: KEYFLOW OS has built a substantial library of deterministic engines (`E01–E10`, 15 `CCA` primitives, 14 modules in `packages/shared/src/deterministic/`, plus an OR-Tools/SimPy compute sidecar), **yet most of those engines are still decoupled from the native NestJS transactional write paths that mutate real tenant data.** Labeling all 15 capabilities `PROVEN` in `architecture/cca/CCA-REGISTRY.json` reflects unit/contract presence — **not** runtime operational enforcement.

At the same time, an independent forensic audit of `origin/main@a5c478be0` surfaces **four critical engineering disagreements** with Spec v2.0 that must be corrected before authorizing work:

1. **Do NOT duplicate `InvoiceWorkflowService` (`U02`):** Spec v2.0's bounded search missed that `apps/server/src/modules/commerce/invoice-workflow.service.ts` *already* enforces compare-and-set state transitions (`V1-42`, `V1-44`, `V1-82`, `CS-06`: refuses `PAID → SENT` and refuses `VOID` with net funds received) and `balance-arithmetic.spec.ts` enforces `invoiceBalanceOfStoredRows` across server and web. Wrapping it in `state-machine.ts` would create a harmful second authority plane. Instead, consolidate `DeterministicRuntimeService.evaluateInvoiceTransition` onto `InvoiceWorkflowService`'s canonical transition table and add an AST gate banning raw `prisma.invoice.update({ data: { status } })`.
2. **Invert the sequencing — close verified live defects BEFORE building a 50-division bibliographic pipeline:** Acquiring 30 external data categories (OpenAlex, Crossref, DBLP, Software Heritage, Zenodo, MIPLIB, SMT-LIB, NIST SARD) across 50 divisions *before* closing **three verified live defects** on `origin/main@a5c478be0` (fail-open non-PHI mode, non-atomic FEFO stock allocation race, bypassable `ModelGatewayService` escalation gate) would create research bureaucracy ahead of production safety. Make R&D **demand-pulled** by actual workflow bottlenecks and recurring LLM escalations.
3. **Replace the synthetic Python `execution_gate.py` with a TypeScript Compiler (`ts-morph`) + Vitest Mutation Gate:** `execution_gate.py` trusts caller-supplied JSON receipts and cannot parse NestJS `@Controller`/`@OnEvent`/`@Cron` entrypoints, DI graphs, or Prisma write sinks. Real anti-bypass enforcement must live inside `scripts/ci/` using TypeScript AST analysis bound to exact git SHAs and real PostgreSQL integration/mutation tests.
4. **Keep Evolutionary R&D (AlphaEvolve / FunSearch / MAP-Elites / CEGIS) strictly off the single production VPS:** Production runs on one Ubuntu VPS (`37.27.27.0`, recently ~75.6% disk / ~44% RAM). Evolutionary candidate search must execute exclusively in ephemeral, network-isolated (`--network=none`), cgroup-bounded CI/sandbox workers and submit ordinary PRs through `LC-D42` — never on the production host and never with self-admission authority.

---

## Standard of Evidence Rubric (Applied Throughout This Assessment)

Per Section 10 of the Review Brief, every capability in this assessment is strictly graded on a **9-level evidence ladder** (no level implies a higher level):

| Level | Label | Meaning |
|---|---|---|
| **L0** | Theoretically possible | Mathematically sound; no codebase artifact. |
| **L1** | Scientifically demonstrated | Published peer-reviewed/preprint result on external benchmarks. |
| **L2** | Experimentally reproduced | Independently replicated with raw output and pinned environment. |
| **L3** | Implemented in source code | Pure library, solver, or service file exists on `origin/main`. |
| **L4** | Unit / contract tested | Deterministic unit, property, or SMT tests pass in CI. |
| **L5** | Integrated into actual workflows | Native production business module invokes the mechanism on live routes/events. |
| **L6** | Enforced at execution boundaries | All applicable entrypoints (HTTP, KEY, cron, queue, webhook) are compelled through the authority boundary; bypasses fail CI/runtime. |
| **L7** | Independently verified | Negative controls, concurrency races, mutation-guard removal, and LLM-disabled / KEY-disabled real-DB journeys pass. |
| **L8** | Operationally demonstrated | Exact deployed commit SHA verified in staging/production traces with zero regressions. |
| **L9** | Measurably beneficial | Matched baseline-vs-after operational telemetry (latency, error rate, token spend, quality parity) with uncertainty bounds. |

---

## Deliverable 1 — Comprehensive Technical Architecture Review

### 1.1 Current Architectural Reality on `origin/main@a5c478be0`

KEYFLOW OS is a pnpm monorepo (`NestJS` API server in `apps/server`, `Next.js` App Router web client in `apps/web`, shared pure TypeScript kernels in `packages/shared`, Prisma/PostgreSQL schema in `packages/db`, stateless Python FastAPI sidecar in `apps/compute-engine`, and formal Z3/CI governance scripts in `architecture/formal/` and `scripts/ci/`).

Across the codebase, **three architectural planes** currently coexist:

```mermaid
flowchart TD
    subgraph Entrypoints["Entrypoints (All Must Converge)"]
        HTTP["REST Controllers (apps/server/src/modules/*)"]
        KEY["KEY AI Tools (FlowOrchestratorService)"]
        CRON["@Cron / @Interval & BullMQ Queues"]
        HOOK["Webhooks (Meta, Payments, Email)"]
    end

    subgraph PlaneA["Plane A: Native Domain Services (Authoritative Writes Today)"]
        INV["InvoiceWorkflowService (CAS State Machine + Balance)"]
        BOOK["BookingsService (47 Prisma writes; ad-hoc transitions)"]
        CAP["WorkspaceCapabilityStore (FEFO JSON blob; race risk)"]
        COMM["CommerceService (141 Prisma writes; refunds/discounts)"]
        AIGW["ModelGatewayService + AiUsageService (400+ LLM call refs)"]
    end

    subgraph PlaneB["Plane B: Deterministic CCA Kernels (E01-E10)"]
        SM["state-machine.ts (0 prod callers)"]
        SAGA["saga-outbox.ts (0 prod callers)"]
        POL["policy-engine.ts (0 prod callers)"]
        SCHED["constraint-scheduler.ts (3 prod callers)"]
        STATS["stats-engine.ts (3 prod callers) + monte-carlo.ts (1)"]
        GRAPH["impact-graph.ts (1) + hybrid-search.ts (2)"]
        OCR["spatial-ocr.ts (0 prod callers)"]
        CB["circuit-breaker.ts (1 prod caller; DUPLICATED)"]
        PY["apps/compute-engine OR-Tools/SimPy (0 prod callers)"]
    end

    subgraph PlaneC["Plane C: Governance & Proof (CI / Registry)"]
        REG["CCA-REGISTRY.json (15/15 labeled PROVEN)"]
        CONST["CONSTITUTION-EVIDENCE-REGISTRY.json (344 ENFORCED_IN_CODE)"]
        Z3["architecture/formal/verify_invariants.py (6 Z3 proofs)"]
    end

    HTTP --> PlaneA
    KEY --> PlaneA
    CRON --> PlaneA
    HOOK --> PlaneA
    HTTP -->|"Advisory /deterministic/* only"| PlaneB
    KEY -->|"Select tools (forecast, monte-carlo)"| PlaneB
    PlaneA -.->|"Sparse wiring today"| PlaneB
    PlaneC -.->|"Static file/regex/unit checks"| PlaneB
```

### 1.2 Architectural Strengths Worth Preserving (Retain)

1. **Single-VPS Discipline:** PostgreSQL (with RLS + `pgvector` HNSW + `tsvector`), Redis/BullMQ, NestJS, and a single stateless Python compute sidecar (`apps/compute-engine`) avoid premature distributed-systems bloat (correctly excluding Kafka, Kubernetes, Spark, Neo4j, OpenSearch, Camunda).
2. **Pure Kernel Separation (`packages/shared/src/deterministic/`):** Putting zero-I/O mathematical kernels in `packages/shared` enables fast unit/property testing, deterministic replay, and shared server/web arithmetic (exemplified by `invoiceBalanceOfStoredRows`).
3. **Strong Existing Security & Structural CI Ratchets:** KEYFLOW OS already has unusually high-grade static security tests that many production systems lack — including `tenant-body-override.spec.ts`, `phantom-injection.spec.ts`, `rest-read-scope-census.spec.ts`, `off-http-tenant-context.spec.mjs` (`EG-024`), `balance-arithmetic.spec.ts`, `census-hidden.integration.test.ts`, and `verify_invariants.py` (Z3).
4. **Native Battle-Tested Pioneers:** `InvoiceWorkflowService` (`V1-42/44/82`), `UnifiedMemoryRetrievalService` (Engine E07 hybrid BM25+HNSW+RRF), `BookingOptimizerService` (E04/E05), and `Marketing` M-Waves 1–5 (`growth-marketing.ts` + E09 circuit breaker) prove the exact pattern we need to generalize across the rest of the codebase.

### 1.3 Fundamental Architectural Weaknesses (Challenge & Fix)

1. **The "Side-Endpoint Illusion" (`DeterministicController`):** `apps/server/src/modules/deterministic/deterministic.controller.ts` exposes `E01/E03/E04/E05/E06/E09` over HTTP accepting caller-supplied DTO facts. An advisory endpoint is **not** an execution boundary; native services can mutate Prisma rows without ever invoking it.
2. **Duplicate Primitives:** Two separate `CircuitBreaker` implementations coexist (`apps/server/src/core/utils/circuit-breaker.ts` used by `ModelGatewayService` and `ResilientEmitterService` vs. `packages/shared/src/deterministic/circuit-breaker.ts` used by `ViralConversionLoopService`). Similarly, `InvoiceWorkflowService` and `state-machine.ts` define separate invoice transition tables.
3. **Registry-vs-Runtime Gap:** `CCA-REGISTRY.json` marks all 15 capabilities `PROVEN`, while `scripts/ci/cca-enforcement.spec.mjs` checks file presence, exports, and targeted specs — not whether native business write paths actually call them.
4. **Optional Governance Doors:** `ModelGatewayService.complete()` skips `assertMechanismSelection` whenever `request.llmJustification` is `undefined`, and `NonPhiBoundaryService.resolveBusinessComplianceMode()` silently falls back to `'STANDARD'` on lookup failure.

---

## Deliverable 2 — Scientific & Computational Feasibility Assessment

### 2.1 What Is Technically Achievable Today (Without LLMs)

Over 85% of deterministic business operations in KEYFLOW OS — scheduling, routing, invoicing, ledger reconciliation, inventory FEFO/EOQ, demand forecasting, no-show risk scoring, cash-runway stress testing, RBAC/ABAC policy authorization, impact analysis, full-text + graph retrieval, and SLO load shedding — are **completely solved by classical mathematics and computer science (L1/L2 proven for decades)** with sub-50ms latency, zero token cost, zero hallucination risk, and mathematical auditability.

| Problem Family | Proven Classical Mechanism | Complexity / Single-VPS Runtime | LLM Needed? |
|---|---|---|---|
| Entity lifecycles (Booking, Invoice, Order, Dispatch) | Finite State Machines / Harel Statecharts + DB Optimistic CAS (`E01`) | $O(\lvert G \rvert)$ guards, `< 1 ms` | **Never** |
| Crash-safe multi-step workflows & webhooks | Transactional Outbox + Idempotency Key + Fencing Lease (`E02`) | $O(1)$ per step, DB-atomic | **Never** |
| Discounts, refunds, approvals, tenant/PHI boundaries | Fail-closed ABAC/Decision Table + Integer-cent Ledger (`E03`) | $O(\lvert R \rvert)$ rules, `< 1 ms` | **Never** |
| Technician dispatch, multi-staff rostering, VRPTW | Greedy + OR-Tools CP-SAT / MIP (`E04`) | `< 10 ms` greedy; `0.1–3 s` CP-SAT for ≤ 500 tasks | **Never** |
| Demand forecasting, EOQ, safety stock, RFM, no-show risk | Seasonal Naive, Holt-Winters ETS, Empirical Bayes / Logistic Regression (`E05`) | `< 20 ms` per tenant | **Never** |
| Clinic throughput, staffing bottlenecks, cash runway | Seeded Monte Carlo + SimPy Discrete-Event Simulation (`E06`) | `50–500 ms` for 1,000 trials | **Never** |
| Dependency blast radius & hybrid memory search | Kahn Topo Sort / BFS + PostgreSQL `tsvector` BM25 + HNSW RRF (`E07`) | $O(V+E)$; `< 30 ms` indexed SQL | **Optional** (embeddings only; BM25 baseline is zero-LLM) |
| Receipts, bank slips, geofencing, zone quotes | Grammar/Regex/Checksum parser + PostGIS (`E08`) + optional local OCR | `< 10 ms` structured; `100–400 ms` OCR | **Only** for messy unparseable fallback |
| Provider rate limits, queue fairness, backpressure | Hysteresis Circuit Breaker + Token Bucket / PID Control (`E09`) | $O(1)$, `< 1 ms` | **Never** |
| Invariant verification, code generation, heuristic tuning | Property-based testing + Z3 SMT + Spec-to-Module + Offline CEGIS/MAP-Elites (`E10`) | Seconds in CI; offline batch for R&D | **Optional** (offline candidate mutation only) |

### 2.2 Where LLMs Remain Genuinely Necessary (Bounded `MECH:M11`)

LLMs add real, irreplaceable value in **four bounded roles** — and ONLY behind typed input/output schemas and zero direct mutation authority:
1. **Ambiguous natural-language intent translation** (turning a WhatsApp voice note or messy owner message into a typed `CommandProposal` that then enters the exact same `E01–E09` pipeline).
2. **Unstructured human communication drafting** (empathetic invoice reminders, localized Trinidad & Tobago / Caribbean marketing hooks, clinical appointment follow-up copy — strictly non-PHI where applicable).
3. **Unstructured document extraction fallback** (when deterministic regex/grammar/OCR confidence falls below threshold, returning candidate fields with spans for arithmetic reconciliation + human review).
4. **Offline R&D candidate proposal** (AlphaEvolve/FunSearch-style mutation of pure heuristic functions inside an isolated sandbox evaluated by a frozen non-LLM verifier).

### 2.3 Hard Feasibility Limits (Challenging Over-Optimism)

- **No exact-once across arbitrary external APIs (`E02`):** If a third-party gateway (e.g., local bank or WhatsApp provider) lacks idempotency keys, no saga algorithm guarantees *at-most-once* external delivery under mid-request network partitions — only **at-least-once + post-effect reconciliation**.
- **Straight-line Haversine distance ≠ Caribbean road ETA (`E04`/`E08`):** Optimizing Continental HVAC technician routing in Trinidad & Tobago using Euclidean/Haversine distance ignores Uriah Butler / Churchill-Roosevelt traffic bottlenecks; production VRP requires cached road travel-time matrices (OSRM/Valhalla or historical travel-time tables).
- **SMT proofs prove the *model*, not the TypeScript runtime (`E10`):** `architecture/formal/crown-jewel-invariants.smt2` proves algebraic properties of an abstract SMT encoding. Without **refinement tests + guard-removal mutation tests** against the real NestJS/Prisma code, a green Z3 run can coexist with a broken production service.

---

## Deliverable 3 — Source-Code & Execution-Path Gap Analysis (`origin/main@a5c478be0`)

### 3.1 Exact 14-Module Production Caller Census (`packages/shared/src/deterministic/`)

Every exported function/class across all 14 deterministic kernel files was grepped across `apps/server/src/modules/` (excluding `*.spec.ts`, `*.test.ts`, and the advisory `deterministic/deterministic.controller.ts`):

| Kernel File | Engine / CCA | Exports | Real Prod Module Callers | Actual Prod Consumers on `origin/main@a5c478be0` | Evidence Grade |
|---|---|---:|---:|---|---|
| `state-machine.ts` | `E01` / `CCA-001` | 4 | **0** | *(None — `commerce` uses separate `InvoiceWorkflowService`; `bookings` ad-hoc)* | **L4** (Unit/CI only) |
| `saga-outbox.ts` | `E02` / `CCA-002` | 6 | **0** | *(None)* | **L4** (Unit/CI only) |
| `policy-engine.ts` | `E03` / `CCA-003` | 3 | **0** | *(None)* | **L4** (Unit/CI only) |
| `constraint-scheduler.ts` | `E04` / `CCA-004` | 1 | **3** | `bookings/booking-optimizer.service.ts`, `capabilities/capability-ai-tools.service.ts`, `capabilities/reusable-capabilities.controller.ts` | **L5** (Integrated; not compulsory on writes) |
| `invoice-balance.ts` | `E03` / `CCA-005` | 2+ | **1+ & Web** | `commerce/ready-to-send.service.ts` + web surfaces enforced by `balance-arithmetic.spec.ts` | **L6** (Enforced via CI ratchet) |
| `stats-engine.ts` | `E05` / `CCA-006` | 6 | **3** | `ai/business-graph.service.ts`, `ai/flow-orchestrator.service.ts`, `bookings/booking-optimizer.service.ts` | **L5** (Not in `commerce`/`inventory-risk`) |
| `monte-carlo.ts` | `E06` / `CCA-007` | 1 | **1** | `ai/flow-orchestrator.service.ts` | **L5** (Not in `commerce-ai` cashflow) |
| `impact-graph.ts` | `E07` / `CCA-008` | 1 | **1** | `ai/business-graph.service.ts` | **L5** |
| `apps/compute-engine` (`roster_vrp.py`, `discrete_event_sim.py`) | `E04`/`E06` / `CCA-009,010` | 2 solvers | **0** | *(Only `DeterministicController` via `ComputeSidecarClient`)* | **L4** (Sidecar + unit tests only) |
| `hybrid-search.ts` | `E07` / `CCA-011` | 10 | **2** | `key-cortex/key-cortex-document.service.ts`, `key-cortex/unified-memory-retrieval.service.ts` | **L6** (Unified P1 memory path) |
| `spatial-ocr.ts` | `E08` / `CCA-012` | 8 | **0** | *(None)* | **L4** (Unit/CI only) |
| `circuit-breaker.ts` | `E09` / `CCA-013` | 6 | **1** | `marketing/viral-conversion-loop.service.ts` *(DUPLICATED by `core/utils/circuit-breaker.ts`)* | **L5** (Fragmented across 2 implementations) |
| `property-runner.ts` + `verify_invariants.py` | `E10` / `CCA-014,015` | 2 + Z3 | **CI-only** | `scripts/ci/` & `core/deterministic/*.spec.ts` | **L4** (CI proof; needs mutation refinement) |
| `constitutional-clearance.ts` | Gov | 15 | **1** | `ai/agent-state-machine.service.ts` | **L5** |
| `constitutional-guards.ts` | Gov | 10 | **6** | `agent-trigger`, `knowledge-ingestion`, `unified-memory-writer`, `trend-radar`, `viral-media-pipeline`, `marketing.controller` | **L6** |
| `growth-marketing.ts` | Mkt | 24 | **5** | `viral-growth.dto`, `growth-bandit`, `trend-radar`, `viral-conversion-loop`, `viral-media-pipeline` | **L6** |

> **Critical Quantitative Takeaway:** Across the 6 core transactional business modules on `origin/main@a5c478be0`, there are **501 direct Prisma mutation call sites** (`crm`: 267, `commerce`: 141, `bookings`: 47, `expenses`: 18, `social`: 15, `marketing`: 13). Yet `state-machine.ts`, `saga-outbox.ts`, `policy-engine.ts`, `spatial-ocr.ts`, and `apps/compute-engine` currently have **zero** direct production callers inside those domain write services.

### 3.2 Three Verified Live Defects Proved on `origin/main@a5c478be0`

#### Defect D-01 (P0 Security / Compliance): Fail-Open Non-PHI Compliance Boundary
- **Anchor:** `apps/server/src/core/capabilities/non-phi-boundary.service.ts:60-92`
- **Observed Behavior:** `resolveBusinessComplianceMode()` returns `'STANDARD'` (which disables PHI rejection!) whenever `businessId` is falsy (L66), the DB row is missing (L73), or `prisma.business.findUnique` throws any transient DB/timeout error (L87–91).
- **Constitutional / Safety Impact:** A transient database hiccup or malformed context silently downgrades a `NON_PHI_PRACTICE` medical/clinic tenant (Med Domain, Caribbean Hearing Solutions, Doctors Offices) into `'STANDARD'` mode, permitting prohibited PHI ingestion.
- **Required Fix (`U06`):** Fail **closed** — throw `ServiceUnavailableException` (or default to strict `'NON_PHI_PRACTICE'` quarantine) on DB error or unresolvable tenant; add negative integration test injecting a Prisma rejection and asserting HTTP `503` / `403` with zero persisted rows.

#### Defect D-02 (P0 Data Integrity): Non-Atomic FEFO Stock Allocation TOCTOU Race
- **Anchor:** `apps/server/src/modules/capabilities/workspace-capability-store.service.ts:215-248`
- **Observed Behavior:** Despite its JSDoc claiming *"Atomically allocate and consume stock"*, `consumeLotsFefo()` calls `await this.getState(businessId)` (L225), runs pure `allocateLotsFefo(...)` in memory (L226), and persists via `await this.patchState(...)` (L242) with **no** `prisma.$transaction`, **no** `SELECT ... FOR UPDATE`, and **no** optimistic version compare-and-set.
- **Impact:** Two simultaneous consumption requests for 10 units of a lot with 12 units both read `12`, both succeed allocating `10`, and the second write silently overwrites the first — causing double-allocation and phantom inventory for medical/hearing-aid/hardware lot tracking.
- **Required Fix (`U04`):** Execute inside a `Serializable` transaction or row-locked `SELECT ... FOR UPDATE` (or versioned CAS loop with bounded retry) + concurrent `Promise.all` integration test asserting conservation ($\sum \text{allocated} + \text{remaining} = \text{initial}$).

#### Defect D-03 (P0 Governance): Optional / Bypassable LLM Escalation Gate
- **Anchor:** `apps/server/src/modules/ai/model-gateway.service.ts:876-895`
- **Observed Behavior:**
  1. `complete(request)` only validates `assertMechanismSelection` inside `if (request.llmJustification !== undefined)` (L893). Any caller omitting `llmJustification` completely bypasses `LC-D40a`.
  2. `completeMetered()` (L876) is enforced in unit tests (`p0-enforcement-hardening.spec.ts`), yet live domain callers go through `AiUsageService.callAi()` / `trackAndComplete()` without mandatory typed `operationId` eligibility checks.
  3. `assertMechanismSelection` currently validates justification string length (`'short'` throws) rather than checking an authoritative registry of deterministic-only vs. LLM-eligible operations.
- **Required Fix (`U05`):** Require a typed `operationId` + `mechanismDecision` on every `ModelGatewayService.complete()` call; reject deterministic-only `operationId`s at the gateway boundary (HTTP `403` / `DETERMINISTIC_MECHANISM_REQUIRED`); verify zero egress in `LLM_DISABLED` mode.

---

## Deliverable 4 — Catalogue of Recommended Computational Mechanisms (Consolidated into `E01–E10`)

Following Section 7 (**consolidate and extend `E01–E10`, do not create a parallel architecture**), below is the retention, refactoring, and extension map for all 10 engines:

| Engine | Retain | Consolidate / Refactor | High-Value Extensions (Demand-Pulled) | Target Evidence |
|---|---|---|---|---|
| **E01** State Machines | `InvoiceWorkflowService`, `state-machine.ts` | Unify invoice transition table (remove drift between `InvoiceWorkflowService` & `DeterministicRuntimeService`); wire `BookingsService` write paths through E01 + DB version CAS. | Hierarchical sub-states (Harel statecharts) for multi-step clinic/HVAC job lifecycles (`SCHEDULED → EN_ROUTE → ON_SITE → COMPLETED → INVOICED`). | L4 → **L7** |
| **E02** Outbox / Saga | `saga-outbox.ts` | Bind to a real Prisma `outbox_events` table + BullMQ worker using fencing tokens & idempotency keys for WhatsApp/Meta/Stripe/Calendar side effects. | Compensating actions for failed payment/calendar syncs + reconciliation sweeper for uncertain gateway timeouts. | L4 → **L7** |
| **E03** Policy / Ledger | `invoiceBalanceOfStoredRows`, `policy-engine.ts` | Wire `policy-engine.ts` inside native refund, discount, purchase-order, and model-escalation mutations using **server-loaded facts** (never DTO role/amount claims). | Tenant policy versioning + fail-closed decision audit receipts (`PolicyDecisionLog`). | L4/L6 → **L7** |
| **E04** Optimization | `constraint-scheduler.ts`, `booking-optimizer.service.ts`, `roster_vrp.py` | Wire `BookingOptimizerService` & HVAC dispatch to invoke `ComputeSidecarClient` (`roster_vrp.py` OR-Tools CP-SAT) above threshold ($N > 15$ jobs) with fast greedy fallback. | Road travel-time matrix caching (Trinidad & Tobago / regional zones), multi-skill + time-window + break constraints, small-case exact oracle verifier. | L4/L5 → **L7** |
| **E05** Statistics / Classical ML | `stats-engine.ts` | Wire into `inventory-risk.service.ts`, `commerce-ai.service.ts`, and `bookings-ai.service.ts` to replace LLM numerical analysis. | Rolling-origin backtesting (WAPE/MAE vs. seasonal naive baseline), empirical Bayes / logistic regression **no-show predictor**, quantile safety stock, change-point drift detector (CUSUM/Page-Hinkley). | L5 → **L7** |
| **E06** Simulation / Digital Twin | `monte-carlo.ts`, `discrete_event_sim.py` | Wire `monte-carlo.ts` into `commerce-ai.service.ts:cashFlowForecast` and `discrete_event_sim.py` into clinic/salon capacity planning (`CAOH`, `Hair by Jill`, `Caribbean Hearing Solutions`). | Seeded scenario comparison with explicit arrival-conservation checks ($\text{arrived} = \text{served} + \text{abandoned} + \text{waiting} + \text{in\_service}$). | L4/L5 → **L6** |
| **E07** Graph & Hybrid Search | `hybrid-search.ts`, `impact-graph.ts`, `UnifiedMemoryRetrievalService` | Maintain single E07 retrieval spine; enforce PostgreSQL RLS integration tests (not just query-builder unit tests). | Operational dependency graph linking SKUs → Lots → Bookings → Invoices → Staff for real-time blast-radius alerts. | L6 → **L7** |
| **E08** Documents & Spatial | `spatial-ocr.ts` | Wire into `documents.service.ts` and `connect/signature-parser.service.ts` as the **mandatory deterministic-first pass** before any LLM fallback. | Arithmetic cross-check (`subtotal + VAT == total`), Trinidad & Tobago VAT/receipt grammar templates, PostGIS service-zone polygon checks for HVAC quotes. | L4 → **L6** |
| **E09** Homeostasis / SRE | `circuit-breaker.ts`, `ViralConversionLoopService` | **Delete duplicate** `apps/server/src/core/utils/circuit-breaker.ts` (or re-export from `@keyflow/shared`) so `ModelGatewayService`, `ResilientEmitterService`, and Meta/WhatsApp connectors share one E09 breaker + SLO registry. | Per-tenant token-bucket fair queueing + adaptive worker concurrency control with hysteresis and hard emergency stop. | L5 → **L7** |
| **E10** Proof & Synthesis | `property-runner.ts`, `verify_invariants.py`, `scripts/module-factory/` | Add `ts-morph` Entrypoint-to-Sink Census Gate + Vitest guard-removal mutation suite in CI. | Isolated offline R&D lab (MAP-Elites / CEGIS / bounded evolutionary benchmark harness) targeting E04/E05 heuristics first. | L4 → **L7** |

---

## Deliverable 5 — Assessment of Unnecessary LLM Dependencies

A grep census across non-test `apps/server/src/modules/` identified **400+ LLM call references** across 25 modules (concentrated in `ai`: 228, `key-cortex`: 94, `commerce`: 20, `crm`: 16, `communications`: 11, `email-marketing`: 8, `voice`: 8, `bookings`: 4, `calendar`: 4).

### 5.1 Immediate Deterministic Replacements (Zero Quality Loss, 100% Token Elimination)

| Current LLM Call Site on `origin/main@a5c478be0` | What It Currently Uses an LLM For | Deterministic Replacement (`E01–E09`) | Expected Impact |
|---|---|---|---|
| `bookings/bookings-ai.service.ts:243` (`scheduleOptimizer`) | Asking LLM to suggest schedule optimizations from serialized booking text | **`E04`** `constraint-scheduler.ts` / `booking-optimizer.service.ts` + `roster_vrp.py` | Zero hallucinated overlapping slots; `< 50 ms`; `$0` tokens |
| `bookings/bookings-ai.service.ts:316` (`noShowPredictor`) | Asking LLM to guess appointment no-show probability | **`E05`** Beta-Binomial Empirical Bayes / logistic scoring over customer history, lead time, day-of-week, deposit status | Calibrated probabilities; deterministic; `< 5 ms`; `$0` tokens |
| `bookings/bookings-ai.service.ts:434` (`revenueInsights`) | Asking LLM to summarize booking revenue patterns | **`E05`** SQL aggregation + `stats-engine.ts` trend/anomaly detection (optional template rendering) | Exact numbers; zero arithmetic hallucinations |
| `commerce/commerce-ai.service.ts:280` (`analyzeRevenue`) | Calling `aiUsage.callAi` for revenue analysis | **`E05`** `stats-engine.ts` + existing `revenue-reporting.service.ts` / `margin-analysis.service.ts` | Exact cent-level conservation; instant response |
| `commerce/commerce-ai.service.ts:359` (`suggestPricing`) | Calling `aiUsage.callAi` for product pricing suggestions | **`E05` + `E03`** Margin-floor guard + elasticity / landed-cost bands (`landed-cost-engine.service.ts`) | Prevents below-cost hallucinated discounts |
| `commerce/commerce-ai.service.ts:410` (`cashFlowForecast`) | Calling `aiUsage.callAi` to forecast cash flow | **`E05` + `E06`** `stats-engine.ts` (ETS) + `monte-carlo.ts` (seeded P10/P50/P90 runway bands) | Mathematically reproducible quantiles; `$0` tokens |
| `email-marketing/campaign-intelligence.service.ts` (`getSendTimeRecommendations` / `preSendValidation`) | LLM-assisted campaign checks where statistical open-rate binning suffices | **`E05`** Per-segment hour-of-week empirical lift + deterministic compliance rules | Deterministic; zero latency spike |
| `documents/documents.service.ts:226` & `connect/signature-parser.service.ts` | Direct LLM parsing on structured text/PDFs | **`E08`** `spatial-ocr.ts` deterministic parser + arithmetic check FIRST; LLM only when `confidence < 0.85` | 60–85% fewer vision/text LLM calls (to be measured on staging corpus) |

### 5.2 Legitimate Bounded LLM Uses (Retain Behind `MECH:M11` Gate)

- `commerce-ai.service.ts:311` (`generateInvoiceReminder`) — natural-language tone tailoring (fed exact pre-computed `invoiceBalanceOfStoredRows` numbers!).
- `bookings-ai.service.ts:93` (`naturalLanguageSearch`) — parsing messy free-text queries into a strict Zod filter AST (executed deterministically by `executeNlSearch`).
- `communications/content-ai.service.ts` & `call-tasks/call-script.service.ts` — creative human copywriting.
- `key-inbox/key-inbox-intelligence.service.ts` & `ai/flow-orchestrator.service.ts` — ambiguous intent disambiguation & multi-turn conversational reasoning.

---

## Deliverable 6 — Proposed Architecture for Deterministic-First Execution

### 6.1 The Single Authoritative Execution Spine (No Second Plane)

Every mutating business operation — whether triggered by REST HTTP, KEY AI tool, BullMQ worker, `@Cron`, webhook, or mobile offline replay — **must** enter the same native domain service boundary, which executes a strict 6-stage deterministic transaction:

```mermaid
sequenceDiagram
    participant Caller as Caller (HTTP / KEY / Webhook / Cron)
    participant Auth as Auth + Business + ModuleScope Guard
    participant Native as Native Domain Service (Single Authority)
    participant E3 as E03 Policy Engine (Server Facts Only)
    participant E1 as E01 State Machine / E04 Solver
    participant DB as PostgreSQL (Tx + RLS + Version CAS)
    participant E2 as E02 Outbox Table + Worker (E09 Breaker)

    Caller->>Auth: Typed Command + IdempotencyKey
    Auth->>Native: Verified {businessId, actorId, scopes}
    Native->>DB: BEGIN TX + SELECT aggregate FOR UPDATE (or version)
    DB-->>Native: Authoritative Server State (role, limits, status, version)
    Native->>E3: evaluatePolicy(serverFacts, command) [Fail-Closed]
    alt Denied
        E3-->>Caller: 403 PolicyDenied (Zero Writes, No LLM Fallback!)
    end
    Native->>E1: transition(state, event, serverFacts) / verifyConstraints()
    alt Illegal Transition or Conflict
        E1-->>Caller: 409 Conflict / Infeasible (Zero Writes)
    end
    Native->>DB: UPDATE ... WHERE id=$1 AND version=$v (CAS) + INSERT outbox_events + INSERT policy_receipt
    DB-->>Native: COMMIT
    Native-->>Caller: Committed Effect + Receipt ID
    DB->>E2: Async Fencing Dispatcher (E09 CircuitBreaker) -> External Effect
```

### 6.2 Reference TypeScript Implementation Pattern (Drop-In for NestJS + Prisma)

```ts
// apps/server/src/core/deterministic/authoritative-command.ts
import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@keyflow/db';

export interface AuthoritativeContext {
  readonly businessId: string;
  readonly actorId: string;
  readonly entrypoint: 'http' | 'key_tool' | 'webhook' | 'cron' | 'queue';
  readonly idempotencyKey: string;
}

export interface PolicyVerdict {
  readonly allowed: boolean;
  readonly policyVersion: string;
  readonly reasonCode: string;
  readonly approvalId?: string;
}

/**
 * Single authoritative execution contract for transactional business writes.
 * Guarantees: server-loaded facts, fail-closed E03 policy, E01 transition check,
 * optimistic/locked DB commit, atomic E02 outbox write, and zero LLM dependency.
 */
export async function executeAuthoritativeMutation<TFacts, TEffect>(
  prisma: { $transaction: <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => Promise<T> },
  ctx: AuthoritativeContext,
  handlers: {
    loadFacts: (tx: Prisma.TransactionClient) => Promise<TFacts>;
    evaluatePolicy: (facts: TFacts) => PolicyVerdict;
    evaluateTransition: (facts: TFacts) => { ok: true; nextState: string } | { ok: false; reason: string };
    commit: (tx: Prisma.TransactionClient, facts: TFacts, nextState: string) => Promise<TEffect>;
    buildOutboxEvent?: (effect: TEffect) => { eventType: string; payload: Record<string, unknown> };
  },
): Promise<{ effect: TEffect; policyVersion: string }> {
  return prisma.$transaction(async (tx) => {
    const facts = await handlers.loadFacts(tx);

    // Fail-closed E03 Policy check from DB-loaded facts (never caller DTO claims)
    const policy = handlers.evaluatePolicy(facts);
    if (!policy.allowed) {
      throw new ForbiddenException({
        code: policy.reasonCode,
        policyVersion: policy.policyVersion,
        entrypoint: ctx.entrypoint,
      });
    }

    // Authoritative E01 State Transition / E04 Feasibility check
    const transition = handlers.evaluateTransition(facts);
    if (!transition.ok) {
      throw new ConflictException({
        code: 'ILLEGAL_STATE_TRANSITION',
        reason: transition.reason,
      });
    }

    const effect = await handlers.commit(tx, facts, transition.nextState);

    // Atomic E02 Outbox insertion in the exact same DB transaction
    if (handlers.buildOutboxEvent) {
      const ev = handlers.buildOutboxEvent(effect);
      await tx.idempotencyKey.upsert({
        where: {
          businessId_idempotencyKey: {
            businessId: ctx.businessId,
            idempotencyKey: `outbox:${ctx.idempotencyKey}`,
          },
        },
        create: {
          businessId: ctx.businessId,
          idempotencyKey: `outbox:${ctx.idempotencyKey}`,
          status: 'pending',
          response: ev as unknown as Prisma.InputJsonValue,
        },
        update: {},
      });
    }

    return { effect, policyVersion: policy.policyVersion };
  });
}
```

### 6.3 Mandatory LLM Escalation Registry Schema (`U05`)

Every operation invoking `ModelGatewayService` must declare its eligibility in a single versioned manifest (`packages/shared/src/deterministic/operation-mechanism-registry.ts`):

```ts
export type MechanismMode = 'DETERMINISTIC_ONLY' | 'DETERMINISTIC_FIRST_LLM_FALLBACK' | 'LLM_BOUNDED';

export interface OperationMechanismSpec {
  readonly operationId: string;
  readonly mode: MechanismMode;
  readonly primaryEngines: readonly ('E01' | 'E02' | 'E03' | 'E04' | 'E05' | 'E06' | 'E07' | 'E08' | 'E09' | 'E10')[];
  readonly allowedLlmReasonCodes: readonly ('AMBIGUOUS_NL_INTENT' | 'CREATIVE_COPY' | 'LOW_CONFIDENCE_OCR' | 'NOVEL_SYNTHESIS')[];
  readonly maxTokensPerCall: number;
}
```

At runtime, `ModelGatewayService.complete()` rejects:
1. Any call missing `operationId` or `mechanismReasonCode`.
2. Any call whose `operationId` is registered `DETERMINISTIC_ONLY` (even if a caller passes a long text string!).
3. Any call when `LLM_DISABLED=1` or `KEY_DISABLED=1` (returning deterministic fallback or clean refusal with `llmCalls === 0`).

---

## Deliverable 7 — Detailed Implementation Specifications & Engineering Work Packages (`U00–U07`)

Re-ordered from Spec v2.0 based on real-code risk severity on `origin/main@a5c478be0`:

| Packet | Priority | Scope & Exact Target Files | Concrete Acceptance Criteria & Negative Controls |
|---|---|---|---|
| **U00 — AST Entrypoint & Sink Census Gate** | **P0 (First)** | Add `scripts/ci/execution-closure-census.spec.mjs` (`ts-morph`) scanning all `@Controller`, `FlowOrchestratorService` tool handlers, `@Cron`, `@OnEvent`, and `prisma.*.create/update/delete` sinks for `Booking`, `Invoice`, `Refund`, `InventoryLot`. | Removing a guard call in a service fails CI; adding an unmapped write sink fails CI; outputs exact-head `architecture/cca/EXECUTION-CENSUS.json`. |
| **U06 — Fail-Closed Non-PHI & Tenant Boundaries** | **P0 (Defect D-01)** | Fix `apps/server/src/core/capabilities/non-phi-boundary.service.ts:60-92` so missing tenant/DB errors fail CLOSED (`ServiceUnavailableException` or strict `NON_PHI_PRACTICE`), never silently `'STANDARD'`. | Negative test: mock DB throw during `resolveBusinessComplianceMode` → request refused `503`/`403`, zero PHI stored across HTTP, KEY memory, and background ingestion. |
| **U03 — Refund & Discount Authority Binding** | **P0** | Wire `packages/shared/src/deterministic/policy-engine.ts` (`E03`) inside native refund & discount write methods in `apps/server/src/modules/commerce/commerce.service.ts`. Load actor role, discount cap, and approval record from DB inside `$transaction`. | Negative tests: forged DTO `role: 'OWNER'`, expired approval, missing policy row (fail-closed), concurrent double-refund, cross-tenant IDOR, `LLM_DISABLED=1`. |
| **U01 — Booking Lifecycle & Double-Booking Lock** | **P0** | Wire `state-machine.ts` (`E01`) + slot overlap check inside `$transaction` with advisory/row lock (`pg_advisory_xact_lock` on `(businessId, staffId, slotBucket)`) across all 47 booking write sites in `apps/server/src/modules/bookings/bookings.service.ts` (HTTP, KEY, calendar, waitlist). | Negative tests: 2 concurrent `Promise.all` bookings for identical staff+slot → exactly 1 succeeds, 1 returns `409`; illegal `CANCELLED → COMPLETED` rejected; `LLM_DISABLED=1` & `KEY_DISABLED=1` pass. |
| **U02 — Invoice Equivalence & Anti-Bypass Lock** | **P0 (Refactored from Spec v2.0)** | **Keep** `InvoiceWorkflowService` as sole authority. Consolidate `DeterministicRuntimeService.evaluateInvoiceTransition` to call `InvoiceWorkflowService`'s canonical transition map. Add AST guard banning raw `prisma.invoice.update({ data: { status } })` outside `invoice-workflow.service.ts`. | Mutation test: introducing a raw `prisma.invoice.update({ data: { status: 'PAID' } })` in `commerce.service.ts` fails CI; existing `V1-42/44/82` & `balance-arithmetic.spec.ts` stay 100% green. |
| **U05 — Mandatory LLM Escalation & De-LLM Wave 1** | **P1 (Defect D-03)** | Make `operationId` mandatory in `ModelGatewayService.complete()`; remove `if (request.llmJustification !== undefined)` bypass; replace LLM calls in `bookings-ai.service.ts` (`scheduleOptimizer`, `noShowPredictor`, `revenueInsights`) & `commerce-ai.service.ts` (`analyzeRevenue`, `suggestPricing`, `cashFlowForecast`) with `E04`/`E05`/`E06`. Unify duplicate `CircuitBreaker` (`E09`). | Negative test: calling `modelGateway.complete` for `booking.schedule_optimize` throws `DETERMINISTIC_MECHANISM_REQUIRED`; full booking + invoice + forecast E2E journey passes with outbound LLM network blocked (`0` calls). |
| **U04 — Atomic FEFO Allocation + Native Inventory Forecasting** | **P1 (Defect D-02)** | Fix `workspace-capability-store.service.ts:215-248` (`consumeLotsFefo`) with transactional row lock / version CAS; wire `stats-engine.ts` (`forecastDemandAndEoq`) into `commerce/inventory-risk.service.ts` to produce advisory purchase proposals with WAPE vs. seasonal naive baseline. | Concurrent 5-way `Promise.all(consumeLotsFefo)` test proves exact conservation ($\sum \text{allocated} + \text{remaining} = \text{initial}$, never negative); sparse/zero-demand series handled cleanly without NaN. |
| **U07 — Demand-Pulled R&D Atlas & Isolated Evolutionary Lab** | **P2** | Commit `architecture/rd-atlas/` (Master Spec v2.0 + JSON registries + this independent audit) on a review branch; build isolated Docker sandbox (`--network=none`) running `E04` dispatch benchmark comparing Greedy vs. CP-SAT vs. MAP-Elites / CEGIS on synthetic Trinidad & Tobago HVAC/clinic schedules. | Frozen evaluator digest verified; sealed holdout separated from discovery cases; candidate cannot modify evaluator or import secrets; equal compute budgets logged. |

---

## Deliverable 8 — Enforcement & Verification Framework (No-False-Green Gate)

### 8.1 Multi-Layer Enforcement Stack

| Layer | Mechanism | What It Catches That Earlier Layers Miss |
|---|---|---|
| **1. Compiler AST Gate (`ts-morph`)** | Parses `apps/server/src/modules/**/*.ts` in CI | Unwired controllers, raw `prisma.<model>.update` bypassing native authority, hidden LLM SDK imports/aliases (`openai`, `@anthropic-ai/sdk`, `fetch('https://api.openai...')`). |
| **2. Database Physics (PostgreSQL)** | `CHECK (quantity_available >= 0)`, `UNIQUE (business_id, idempotency_key)`, RLS policies, `pg_advisory_xact_lock`, version CAS | Race conditions, concurrent double-bookings/double-refunds, cross-tenant leaks even if application code has a bug. |
| **3. Guard-Removal Mutation Control** | Programmatically comments out/forces `true` on one guard in a temp copy and runs the integration test | Detects "fake green" tests that pass even when the E01/E03/Non-PHI guard is deleted! |
| **4. Real-DB Concurrency & Replay Suite** | `Promise.all` parallel HTTP/service invocations against test PostgreSQL | Proves FEFO conservation, slot exclusivity, and webhook idempotency under real lock contention. |
| **5. Network-Blocked Disabled-Mode Journeys** | `LLM_DISABLED=1` and `KEY_DISABLED=1` with outbound LLM hosts blocked via `nock`/socket guard | Proves zero hidden transitive LLM dependency for core business operations. |
| **6. Signed Exact-SHA CI Receipts** | Extends `AG-PR-MERGE-*` / `CONSTITUTION-EVIDENCE-REGISTRY.json` with `commitSha`, `entrypointCensusHash`, `mutationControlPassed`, `llmCallsObserved: 0` | Prevents stale evidence or manual `PROVEN` label inflation. |

### 8.2 Executable Acceptance Test Specification (Vitest — Ready for `U01` / `U04` / `U06`)

```ts
// Example executable negative-control suite for U06 (D-01) & U04 (D-02)
import { describe, it, expect, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';
import { NonPhiBoundaryService } from '../../core/capabilities/non-phi-boundary.service';

describe('U06 Negative Control: NonPhiBoundaryService MUST fail closed on lookup error', () => {
  it('refuses to silently downgrade to STANDARD when Prisma throws', async () => {
    const svc = new NonPhiBoundaryService();
    const brokenPrisma = {
      business: {
        findUnique: vi.fn().mockRejectedValue(new Error('P1001: connection timeout')),
      },
    };
    // MUST throw ServiceUnavailableException OR return 'NON_PHI_PRACTICE' — NEVER 'STANDARD'
    await expect(svc.resolveBusinessComplianceMode(brokenPrisma, 'biz_clinic_1')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});

// Example executable AST Anti-Bypass Check (scripts/ci/execution-closure-census.spec.mjs)
// Asserts zero raw `prisma.invoice.update` status mutations outside InvoiceWorkflowService
// and zero direct `new OpenAI(` / `new Anthropic(` calls outside ModelGatewayService.
```

---

## Deliverable 9 — Prioritized Development Roadmap (16 Weeks, 4 Phases)

```mermaid
flowchart LR
    P1["Phase 1 (Weeks 1-3): Stop the Bleeding<br/>U00 AST Census + U06 Fail-Closed Non-PHI<br/>+ U02 Invoice Lock + U04a Atomic FEFO"]
    P2["Phase 2 (Weeks 4-7): Authoritative Transactional Spine<br/>U03 Refund/Discount E03 Policy<br/>+ U01 Booking E01/Lock + E02 Real Outbox"]
    P3["Phase 3 (Weeks 8-11): De-LLM & Deterministic Intelligence<br/>U05 Mandatory LLM Gate + De-LLM bookings-ai/commerce-ai<br/>+ U04b Native Inventory EOQ + E09 Single CircuitBreaker"]
    P4["Phase 4 (Weeks 12-16): Controlled R&D Lab & Field Proof<br/>U07 Isolated Sandbox + E04 HVAC/Clinic Dispatch Pilot<br/>+ Staging/Canary Telemetry (L8 -> L9)"]

    P1 --> P2 --> P3 --> P4
```

| Phase | Milestones & Exit Gate | Pilot Verticals Directly Unlocked |
|---|---|---|
| **Phase 1 (W1–W3)** | `M1`: AST Census Gate live; D-01 (Non-PHI fail-closed) & D-02 (FEFO concurrency) closed with real-DB negative tests; `U02` invoice bypass impossible; `architecture/rd-atlas/` published on review branch. | **Med Domain**, **Caribbean Hearing Solutions**, **Doctors Offices** (safe non-PHI + lot tracking). |
| **Phase 2 (W4–W7)** | `M2`: `U03` Refund/Discount E03 server-fact policy enforced; `U01` Booking double-booking lock + E01 state machine enforced across HTTP/KEY/waitlist; real PostgreSQL `outbox_events` + fencing worker (`E02`). | **Hair by Jill**, **CAOH**, **Continental HVAC** (zero double-bookings, leak-proof refunds/discounts). |
| **Phase 3 (W8–W11)** | `M3`: `U05` mandatory `operationId` registry in `ModelGatewayService` (D-03 closed); 6 numerical LLM methods replaced by `E04`/`E05`/`E06`; `E08` deterministic-first parsing wired; single `E09` circuit breaker; `LLM_DISABLED=1` & `KEY_DISABLED=1` E2E green. | **All Verticals** (lower token burn, deterministic speed, works cleanly if LLM provider goes down). |
| **Phase 4 (W12–W16)** | `M4`: Demand-pulled R&D sandbox (`--network=none`) runs `E04` dispatch pilot (Greedy vs. CP-SAT vs. MAP-Elites/CEGIS on sealed holdout); shadow comparison on staging; baseline-vs-after telemetry reaches **L8/L9**. | **Continental HVAC** dispatch optimization + **CAOH / Clinic** throughput simulation. |

---

## Deliverable 10 — Estimated Resources, Infrastructure, Costs & Technical Risks

### 10.1 Engineering Effort & Team Profile (AI-Accelerated under `LC-D42`)

| Workstream | Human-Only Estimate | AI-Assisted + Human Review Estimate | Primary Roles |
|---|---|---|---|
| Phase 1 (`U00`, `U06`, `U02`, `U04a`, `rd-atlas`) | 3–4 eng-weeks | **1–1.5 weeks** | Senior Backend/DB Engineer + Independent Reviewer |
| Phase 2 (`U03`, `U01`, `E02` Outbox) | 6–8 eng-weeks | **2–3 weeks** | Senior Backend/Prisma Engineer + QA/Security Reviewer |
| Phase 3 (`U05` Gate, De-LLM Wave 1, `U04b`, `E08`, `E09`) | 6–8 eng-weeks | **2–3 weeks** | Full-Stack/ML Systems Engineer + AI Gateway Owner |
| Phase 4 (`U07` Sandbox Lab, `E04` Pilot, Staging L8/L9) | 5–6 eng-weeks | **2–3 weeks** | Operations Research / Systems Engineer + Independent Verifier |
| **Total (Phases 1–4)** | **20–26 eng-weeks** | **7–10.5 weeks** | 1–2 Senior Engineers + AI Coding Swarm + Human Deploy Gate (`D-239`) |

### 10.2 Infrastructure & Operating Cost Model (Single-VPS Preserved)

- **Production VPS (`37.27.27.0` — Ubuntu 24.04, ~150 GB disk):** **Zero new production infrastructure required** for Phases 1–3. Note: root disk is already at **75.6%** — prune old Docker build caches/images and configure log rotation before adding `outbox_events` / telemetry retention (`\$0/mo` incremental).
- **Compute Sidecar (`apps/compute-engine` — OR-Tools + SimPy):** Runs as a memory-capped container (`--memory=1g --cpus=1.0`, request timeout `5 s`) alongside `api` and `web` on the existing VPS (`\$0/mo` incremental).
- **Offline Evolutionary R&D Lab (`U07`):** Must **NOT** run on the production VPS. Run on GitHub Actions runners or an ephemeral spot/dev box (`\$10–\$50/mo` compute + optional capped `\$25–\$100/mo` LLM mutation budget when testing Arm E against non-LLM Arms A–D).
- **Expected Token Cost Reduction:** Replacing the 6 numerical LLM endpoints (`scheduleOptimizer`, `noShowPredictor`, `revenueInsights`, `analyzeRevenue`, `suggestPricing`, `cashFlowForecast`) + `E08` deterministic-first document parsing eliminates 100% of LLM spend on those paths; exact dollar savings **must not be projected as fact** until measured in Phase 4 staging/production traces (**L9**).

### 10.3 Top Technical Risks & Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| **Breaking live tenant mutations while tightening `U01`/`U03`/`U06`** | High | Feature-flagged **shadow evaluation first** (log divergences without blocking for 72h on staging), then enforce fail-closed with instant rollback. |
| **Migration / lock contention on hot `bookings` or `inventory_lots` rows** | High | Keep `$transaction` scope strictly to DB reads/writes (zero external HTTP calls inside transactions); use short-lived `pg_advisory_xact_lock` + 5s `statement_timeout`. |
| **Evaluator gaming / benchmark overfitting in `U07` evolutionary lab** | High | Separate repository directory + CODEOWNERS for frozen evaluators; sealed holdout dataset hashed outside candidate sandbox; hard invariants checked before objective score; zero auto-merge. |
| **Single-VPS disk exhaustion (75.6% used today)** | Medium | Add automated `docker image prune` (keeping `:rollback` tag!), PostgreSQL outbox archival TTL (30 days), and disk alert at 80% before Phase 2. |
| **Research scope creep (50 divisions before production closure)** | Medium | Enforce **demand-pull rule**: no new R&D division enters deep acquisition unless linked to a concrete KEYFLOW workflow bottleneck or recurring `MECH:M11` escalation log. |

---

## Deliverable 11 — Continuous Computational Improvement & Additional Research Recommendations

### 11.1 How to Combine Evolutionary AI Research with Conventional Engineering Safely

Rather than giving an autonomous agent open-ended repo edit authority (the core safety hazard of unguarded Darwin Gödel Machine setups), combine the cited research paradigms into a **5-Arm Controlled Discovery Pipeline** strictly scoped to pure, deterministic, side-effect-free kernel functions (`packages/shared/src/deterministic/` and `apps/compute-engine/solvers/`):

```mermaid
flowchart TD
    TELEM["Production Telemetry (L8/L9):<br/>Unresolved cases, high-latency solves,<br/>recurring MECH:M11 LLM escalations"] --> QUEUE["Demand-Pulled Problem Queue<br/>(e.g., E04 Dispatch Hard Cases)"]
    QUEUE --> FREEZE["Frozen Verifier & Sealed Holdout<br/>(Immutable SHA, Separate Owner)"]
    subgraph Sandbox["Isolated Ephemeral Sandbox (--network=none, CPU/RAM capped)"]
        A["Arm A: Current Native Baseline"]
        B["Arm B: Seeded Param / Grid Search"]
        C["Arm C: Grammar/AST + CEGIS (SMT)"]
        D["Arm D: MAP-Elites Quality-Diversity Archive"]
        E["Arm E: Bounded LLM Mutation (FunSearch / AlphaEvolve / ShinkaEvolve)"]
    end
    FREEZE --> Sandbox
    Sandbox -->|"Hard Invariant Filter (0 violations)"| ARCHIVE["Behavioral Quality-Diversity Archive<br/>(Indexed by problem regime, e.g., fleet size x tightness)"]
    ARCHIVE -->|"Top Candidates Only"| HOLDOUT["Independent Sealed Holdout + Full Regression"]
    HOLDOUT -->|"Pass + Beat Arm A-D"| PR["Ordinary GitHub PR -> LC-D42 Gate -> Human / Native Review"]
```

- **From Meissner et al. (2026) & MAP-Elites:** Keep an *archive of specialized heuristics* indexed by tenant regime (e.g., small 3-chair salon vs. 25-tech HVAC fleet) and aim candidate search specifically at **unresolved/suboptimal failure cases**, while re-running full regression before promotion.
- **From FunSearch / AlphaEvolve / ShinkaEvolve:** Use LLM mutation strictly as **Arm E**, forced to beat non-LLM Arms A–D under equal compute/dollar budgets, with AST deduplication and novelty rejection.
- **From CEGIS (Solar-Lezama) & Formal Verification:** Use Z3/SMT counterexamples to synthesize exact guard/routing rules where discrete constraints dominate — zero LLM required.
- **From GEPA:** Restrict prompt evolution strictly to the bounded `MECH:M11` language layer (copywriting / NL intent parsing), and whenever a prompt stabilizes into repeatable patterns, **distill it out of the LLM into E01/E03/E08 code**.
- **From Autonomic Computing (MAPE-K):** Allow `E09` to self-tune *operational parameters* (concurrency limits, backoff cooldowns) within hard safety envelopes — never policy rules, billing, tenant boundaries, or evaluators.

### 11.2 High-Leverage Additional Research Areas Missing from Spec v2.0

1. **Conformal Prediction (Vovk / Shafer & Vovk):** Distribution-free, finite-sample calibrated prediction intervals for `E05` demand forecasting & cashflow runway — far stronger than parametric Gaussian assumptions on sparse SMB/Caribbean datasets.
2. **Datalog / Incremental View Maintenance (Differential Dataflow / IVM):** Directly applicable to `E03` policy evaluation, `E07` impact graphs, and real-time margin/inventory alerts without recomputing full tenant graphs on every write.
3. **Contract-Driven / Session-Type Protocol Verification & TLA+ Light Models:** Formalizing multi-agent coordination leases (`atlas-coordination` / `E02` fencing tokens) where subtle partial-failure race bugs live.
4. **Deterministic Simulation Testing (FoundationDB / TigerBeetle style):** Running NestJS + E01/E02/E09 workflows under a deterministic seeded clock + fault-injecting storage/network layer to reproduce rare webhook/outage races in milliseconds.
5. **Local Road-Network Routing (Contraction Hierarchies / OSRM):** Essential for realistic Caribbean HVAC & medical delivery VRP (`E04`/`E08`), where straight-line distance systematically misprices urban congestion.

---

## Deliverable 12 — Clear Definition of Operational Completion (The Closure Law)

A computational capability in KEYFLOW OS **SHALL NOT** be marked operationally complete based on a paper summary, a file in `packages/shared/`, a `PROVEN` JSON label, unit tests, or an advisory `/deterministic/*` endpoint.

An operation $O$ bound to engine(s) $E$ is **Operationally Complete (`L7` for Merge / `L8` for Release / `L9` for Value Claim)** if and only if **all 7 gates** hold for the exact commit SHA:

1. **Entrypoint Completeness:** The AST census enumerates 100% of applicable entrypoints (`HTTP`, `KEY`, `webhook`, `cron`, `queue`) and DB write sinks for $O$ with zero unresolved critical dynamic edges.
2. **Authoritative Consumption:** Every entrypoint executes through the single native owner boundary backed by $E$ (or an audited native equivalent like `InvoiceWorkflowService`), deriving actor, role, tenant, and state strictly from locked/versioned database records.
3. **Anti-Bypass & Mutation Proof:** Removing or weakening the guard causes at least one real-DB integration or CI AST test to fail red.
4. **Concurrency, Replay & Tenancy Proof:** Concurrent race tests, duplicate idempotency-key replays, cross-tenant IDOR attempts, and fail-closed error-injection tests all pass against PostgreSQL with RLS active.
5. **Model-Independence Proof (for deterministic operations):** Full end-to-end journeys pass under both `LLM_DISABLED=1` (with outbound LLM egress blocked, `llmCalls === 0`) and `KEY_DISABLED=1`.
6. **Exact-SHA Staged Runtime Receipt (`L8`):** Staging/canary traces bound to the exact deployed commit SHA confirm real execution through $E$ with rollback verified.
7. **Measured Operational Outcome (`L9`):** Matched before/after metrics (latency, failure rate, token calls, accuracy/conservation) are recorded with sample size and uncertainty — never inferred from benchmarks or synthetic mocks.

---

*Prepared independently from `KEYFLOWOS/KEYFLOWOS@a5c478be0dcac2f6bc471b84ceadc53c8abaa349` and `KEYFLOWOS_RnD_Developer_Review_v2.0.zip`.*
