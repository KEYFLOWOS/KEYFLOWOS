# KEY GENESIS (`KEY-GENESIS-001`) — Source-Anchored Architecture Audit & Research Consolidation

- **Mission ID:** `KEY-GENESIS-001`
- **Audit Anchor:** `origin/main@23851495b` (`2026-12-15`)
- **System Graph Baseline:** `architecture/genesis/system-graph-baseline.json` (`111` NestJS modules, `1,435` files, `371` module edges, `maxSccSize=58`, `48` bidirectional pairs, `219` `forwardRef`s)
- **Mission Ledger:** `architecture/genesis/MISSION-STATE.json`

## 1. Consolidation-First Audit Finding

Before introducing any new infrastructure, the full repository at `main@23851495b` was audited. Roughly 70% of the required deterministic, cognitive, governance, and coordination primitives already exist across 7 active subsystems and **must be consolidated rather than duplicated**:

1. **Structural & Spatial Graph:** `scripts/ci/compile-system-graph.mjs` + `scripts/ci/module-dag-lib.mjs` (`<15ms` blast-radius analysis over `111` NestJS modules) and `packages/shared/src/deterministic/impact-graph.ts` (`E07`). Static `architecture/architecture.json` (`95` nodes) lags live code and is complemented by the generated `system-graph-baseline.json`.
2. **Operational & Metacognitive Self-Model:** `apps/server/src/modules/key-cortex/key-cortex-operational-self-model.service.ts` (ephemeral request-time projection with `D-141` honest `unavailableSections`) + `key-cortex-metacognition.service.ts` + `key-cortex-consciousness.service.ts` + `key-cortex-reflection.service.ts` + `shadow-replay-optimizer.service.ts`. **Gap:** ephemeral, non-versioned, non-bitemporal, lacks code/structural graph, constitutional runtime binding, and 4-valued epistemic contradiction handling.
3. **Constitutional & Formal Proof Plane:** `packages/shared/constitution/CONSTITUTION-EVIDENCE-REGISTRY.json` (`529` clauses: `344` `ENFORCED_IN_CODE`, `42` `ENFORCED_ON_ORCHESTRATION_PLANE`, `95` `DEFINITION_OR_PROCESS_DIRECTIVE`, `17` `HUMAN_OR_POLICY_ONLY`, `17` `DEFERRED_POST_V1`, `14` `SUPERSEDED_OR_WITHDRAWN`), `architecture/cca/CCA-REGISTRY.json` (`E01–E10`, `15/15 PROVEN`), and `architecture/formal/crown-jewel-invariants.smt2` (`6` Z3 invariants). **Gap:** static code/proof mapping only; lacks live deployed SHA & runtime probe binding and a formal Privilege Non-Escalation / Independent-Review Monotonicity invariant (#7).
4. **Governed LLM Gateway & Deterministic-First Law:** `apps/server/src/modules/ai/model-gateway.service.ts`, `metered-ai-gateway.facade.ts`, and `llm-mechanism-registry.ts` (`LC-D40a`, `11` `DETERMINISTIC_ONLY` operations). **Gap:** cognitive/self-evolution operations are not yet registered; `KG-04` integrates on top of PR `#655` (`u05-r1`).
5. **Durable Execution & Homeostasis:** `apps/server/src/core/deterministic/phase-b-runtime.service.ts` (`E01` StateMachine, `E02` `DurableSagaRunner` over Prisma `SagaExecution`/`SagaStep`/`IdempotencyKey`, `E03` PolicyEngine + `ConflictLedger`, `E09` `CircuitBreakerRegistry` + `computeSloBurnRate`, `D-380` `verifyScheduledLoopApproval`). **Gap:** no durable mission orchestrator with monotonic fencing tokens & crash-resume over packet DAGs.
6. **Self-Improvement & Sandboxes:** PR `#632` Compounding Engine (`friction-ledger.service.ts`, `scripts/os/friction-to-packets.mjs`) and PR `#639` KEYFLOWOS Forge (`forge.service.ts`, `scripts/forge/run-forge-sandbox.mjs`). **Gap:** Forge sandbox checks generated template strings rather than real `git worktree` diffs, real `tsc`/`vitest`/negative-control execution, forbidden-path boundary enforcement, and independent review verification.
7. **Shared Multi-Agent Coordination:** GitHub `#273` control room + `docs/reconstruction/WORK-LEDGER.json` + KEY Coordination Hub staging (`osbfsyetfhlgxebyjsly.supabase.co`, `keyflow-agent-hub-staging`) + Google Drive `KEYFLOWOS Agent Coordination/`.

## 2. 12-Domain Research Consolidation (`RD-016`–`RD-027`)

All 12 mandated scientific domains have been appended to `architecture/rd-atlas/source-register.json` with explicit honest status (`admissionStatus: "RESEARCH_ONLY"`, `replicationStatus: "NOT_RUN"`, `productionStatus: "NOT_VERIFIED"` until each target packet's proof gate passes):

- `RD-016` Cybernetics (Ashby / Beer VSM) → S1–S5 control separation (`KG-03`, `KG-04`)
- `RD-017` Autonomic Computing (Kephart & Chess MAPE-K) → closed self-cognition loop (`KG-05`, `KG-08`)
- `RD-018` Computational Reflection (Maes 1987) → causally connected auto-discovered self-model (`KG-02`, `KG-08`)
- `RD-019` Self-Aware Computing (Kounev et al. LRA-M) → 8-facet honest degradation model (`KG-02`, `KG-07`)
- `RD-020` Distributed Systems (Kleppmann fencing tokens) → single-winner mission leases & crash-resume (`KG-05`)
- `RD-021` Control Theory (Hellerstein et al. feedback control) → `E09` circuit breakers & bounded repair budgets (`KG-04`, `KG-05`)
- `RD-022` Temporal Databases (Snodgrass bitemporal model) → `validFrom`/`validTo` × `recordedAt` × `HISTORICAL|CURRENT|PROPOSED` (`KG-02`, `KG-07`)
- `RD-023` Knowledge Representation (Belnap 4-valued epistemic logic) → `TRUE|FALSE|UNKNOWN|CONFLICT` claim ledger (`KG-02`, `KG-07`)
- `RD-024` Formal Methods (De Moura & Bjorner Z3 SMT) → invariant #7 Privilege Non-Escalation & Independent-Review Monotonicity (`KG-03`, `KG-06`, `KG-08`)
- `RD-025` Metacognition (Nelson & Narens; Brier/ECE calibration) → calibrated autonomy damping (`KG-02`)
- `RD-026` Causal Inference (Pearl DAGs & counterfactual attribution) → `E07` impact DAG + counterfactual shadow replay (`KG-02`, `KG-08`)
- `RD-027` Software Engineering (DeMillo mutation testing & isolated verification) → `git worktree` sandbox + test-weakening negative controls (`KG-06`, `KG-08`)

## 3. Packet Execution Order

`KG-01` → `KG-02` → `KG-03` (+ `KG-04` after PR `#655`) → `KG-05` → `KG-06` → `KG-07` → `KG-08` (`KEY-GENESIS-MILESTONE-001`).
