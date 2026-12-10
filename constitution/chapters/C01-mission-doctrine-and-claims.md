# C01 — Mission, doctrine and claim vocabulary

- **Chapter of:** the KEYFLOW OS & KEY Living Constitution (index plus chapters, owner decision LC-D11).
- **Revision:** `C01-r2` (ABSORBED & amended by `Antigravity` under `LC-D33` / `LC-D40`, 2026-12-10 UTC; preserves all `7/7` peer-reviewed `ABSORBED` sources from `C01-r1` and adds binding `C01.10` Deterministic-First Computational Mechanism Ladder, Five-Way Accounting & Zero Principle-Only Governance doctrine).
- **Sources absorbed:** LIB-00495, LIB-00496, LIB-00497, LIB-00543, LIB-00544, LIB-00545, LIB-00268.
  - These are `docs/canon/{00,01,README}`, `docs/intelligence/{00,01,02}` and `KEYFLOWOS-STRATEGY.md`, read on main `7e14a152`.
  - The master's own §1 and §5 in `candidate-r26` are also absorbed.
- **Effect:** once this chapter is admitted, these sources are absorbed. Readers need not open them; they remain in LC-LIBRARY-v1 as lineage.

Every material statement carries a truth class (§C01.6). `[LC]` marks a statement this constitution now governs by owner decision. Source references use the library ID, for example `(LIB-00496)`.

## C01.1 What KEYFLOW OS is

1. **Definition.** KEYFLOW OS is a governed, AI-native operating system for organizations. It represents a business as a continuously evolving network of people, customers, money, work, time, obligations, communications, evidence, knowledge, rules and external systems. It connects these into end-to-end flows. It lets humans, software and AI observe, decide, act, verify outcomes and learn, within explicit authority, financial, security and governance boundaries. [LC][CANONICAL in source] (LIB-00497, LIB-00496)
2. **Thesis.** KEYFLOW OS is a **governed business-state transition system** with an AI-native intelligence layer. It is not a bundle of business applications. The product goal is operational continuity, not feature aggregation. [LC] (LIB-00496, LIB-00545)
3. **Mission.** A signal from the real world should become, in turn:
   - trusted context;
   - a decision;
   - an authorized action;
   - a verified outcome;
   - institutional learning.
   This should happen without the organization reconstructing context across disconnected systems. [LC] (LIB-00496)
4. **KEY** is the intelligence and orchestration layer. It observes, understands, reasons, recommends, acts within authority and learns from outcomes. KEY may observe, reason, recommend, draft, coordinate and execute **only** within explicit authority, policy, risk, readiness and approval boundaries. [LC] (LIB-00544, LIB-00496)
5. **The workforce mission.** Master §1 sets two linked objectives:
   - understand the complete spectrum of workers and work;
   - turn that understanding into end-to-end software capabilities in KEYFLOW OS, with PeopleWorks as the reference.

   The 11-step transformation is: enumerate, understand, profile, decompose, reconstruct, compare, converge, redistribute, recompose, implement and measure, refine. It is the method by which the operating system learns what businesses need. It does not compete with the thesis above. Chapter C07 holds the atlas. [LC] (master §1)
6. **First businesses served.** Med Domain first, Continental HVAC second (LC-D7). Doctors' offices, salons and groceries remain priority businesses with no order assigned. [LC]

## C01.2 Human agency and authority doctrine

1. Humans keep final institutional agency. [LC] (LIB-00496)
2. Human authority and KEY autonomy are **separate axes**. A human being authorized to do something does not mean KEY may do it autonomously, and the reverse also holds. [LC] (LIB-00496, LIB-00545)
3. **Manual capability parity.** A user must never need AI to perform a business capability that KEY may perform on the user's behalf. [LC][TARGET] (LIB-00496)
4. **Intelligence before autonomy.** KEY becomes more useful before it becomes more autonomous. Autonomy expands only on independently verified performance, through progressive autonomy (see C04). [LC] (LIB-00496)

## C01.3 The ten constitutional principles

These are [LC] principles, from LIB-00496 unless noted.

1. **Continuity over fragmentation.** Business state flows across domains without re-entry or loss of meaning.
2. **Evidence before confidence.** Assertions, observations and inferences keep their provenance, confidence, freshness and conflicts. A weaker assertion must never silently overwrite a stronger verified one (LIB-00545).
3. **Intelligence without unchecked authority.**
4. **Financial truth is special.** A material monetary state transition needs:
   - an accounting interpretation;
   - provenance and a currency basis;
   - an effective date;
   - an idempotency identity;
   - a reversal strategy.
5. **Authority must be current.** A stale permission snapshot must not authorize a newly admitted action.
6. **The thing approved must equal the thing executed.** Any material change to an approved action invalidates the approval and clearance.
7. **Provider success is not business truth.** An API response, a local record, a delivery event, a click, a lead and a sale are different facts and must not be collapsed into one.
8. **Reversibility and auditability.** A high-impact action carries traceable intent, actor lineage, policy basis, effect, and a compensation or reversal strategy.
9. **External systems remain external.** Provider semantics live in adapters, so core business meaning survives replacing a provider.
10. **Upgradeability is architectural.** The system evolves by strengthening bounded components, never by wholesale rewrites.

## C01.4 Operating loops and the causal model

**The organization loop:** observe → understand → prioritize → decide → authorize → act → verify → learn → adapt. [LC]

**KEY's loop, nested inside it:** perception → context → reasoning → governance → action → observation → evidence → memory and learning. [LC] (LIB-00496)

**The causal model, read as the question each stage answers:** [LC][TARGET] (LIB-00545)

| Stage | Question it answers |
|---|---|
| Observation or signal | What arrived from the real world or an external system? |
| Business Graph | What is true? |
| Business Genome | What does it mean? |
| KEY | What should happen? |
| Capability | What action exists? |
| Authority, policy and readiness | May this exact invocation happen? |
| Clearance | Is this exact action presently authorized to execute? |
| Execution claim | Which execution process may consume the clearance? |
| Execution and state transition | What changed? |
| Event, evidence and outcome | What was produced? This feeds back to the Business Graph and evolves the Genome. |

**The action law.** Before an action executes, every gate below must pass, in order: [LC][TARGET][PARTIALLY IMPLEMENTED in source] (LIB-00496)

1. The capability exists.
2. The principal has effective authority.
3. The constitution and policy permit it.
4. Readiness is satisfied.
5. The risk or control requirement is satisfied.
6. Budget or spend authority is satisfied.
7. Evidence and current context are sufficient.
8. The exact action is cleared.
9. An execution claim is obtained.

Then: execute, verify the outcome, and record the evidence.

**Supporting rules:**
- **Clearance and execution claim are distinct.** The claim lifecycle is CLEARANCE_GRANTED → atomic claim → CLAIMED → RUNNING → SUCCEEDED or FAILED. [LC][TARGET] (LIB-00545)
- **Action fingerprint:** a hash of the business ID, capability name and version, normalized parameters, affected entities and risk tier. [LC][TARGET] (LIB-00545)
- **Principal lineage** is never one actor field. It is requestedBy, proposedBy, approvedBy, executedBy, executedFor and delegatedBy. [LC][TARGET] (LIB-00545)
- **Hierarchical clearance.** A parent plan clears child actions only when their exact capability identities and material parameters were inside the approved parent snapshot. [LC][TARGET] (LIB-00545)
- **Control outcomes:** AUTO, DIRECT_HUMAN, QUICK_CONFIRM, FORMAL_APPROVAL, ADMIN_APPROVAL, STEP_UP_AUTH, EXPLICIT_DELEGATION and BLOCK. The impact tier (how consequential an action is) is distinct from the control requirement (what control this invocation needs). [LC][TARGET] (LIB-00545)

## C01.5 Knowledge model and readiness

These are [LC][TARGET] definitions, from LIB-00544 and LIB-00545.

- **Business Genesis.** The formation and discovery of the business's intent and context. Business Birth is human, tenant, knowledge and operating initialization together, not inserting one row.
- **Business Blueprint.** What operators declare or configure. It is an input to knowledge formation and is not automatically observed truth.
- **Knowledge kernel.** Source → observation → semantic normalization → fact definition → assertion (with evidence, confidence, verification, freshness and risk) → resolution policy → resolved fact.
- **Business Genome.** What KEY should currently believe about the business: interpreted, evidence-aware knowledge, with its confidence, gaps, stage, readiness, risk and actionability. Blueprint and Genome are **not** synonyms.
- **Living Business Constitution.** The versioned, governed expression of one business's operating understanding and rules, inside the product. It is distinct from this document, which governs KEYFLOW OS itself.
- **Business Graph.** The operational, knowledge, evidence and authority graphs plus temporal history. It is not the Prisma database; persistence is one substrate.
- **Readiness lattice.** Knowledge, operational, connectivity, compliance, authority and action readiness are separate. The invariant: onboarding complete ≠ Genome healthy ≠ module ready ≠ action authorized ≠ automation safe.
- **Synthetic data.** Demo or bootstrap data must be classified, so it cannot contaminate financial truth, learning, the Genome, analytics or readiness.
- **The nine planes:**
  1. experience;
  2. business semantic model;
  3. capability fabric;
  4. KEY intelligence;
  5. authority and governance;
  6. domain execution;
  7. coordination, flow and time;
  8. business state and operational graph;
  9. integration and infrastructure.

  The engineering control plane sits outside them. Chapter C05 maps the planes to code.
- **Reusable kernel for replication:** identity, tenancy, authority, constitution and policy, capabilities and actions, approvals and clearance, execution claims and idempotency, events, evidence and audit, workflow and time, connectors, knowledge and memory, AI reasoning, notifications, observability, documents and files. Domain products add their own ontology on top. [LC][TARGET] (LIB-00496)

## C01.6 Claim vocabulary and source precedence (binding on every chapter)

**Truth classes.** Every material claim in this constitution carries one or more of these: [LC] (LIB-00495, LIB-00497; adopted by LC-D10 and LC-D11)

| Class | Meaning |
|---|---|
| **IMPLEMENTED** | Evidenced in the repository at a named revision |
| **PROVEN** | Admitted at a declared proof scope |
| **TARGET** | Accepted direction, not yet proven |
| **HISTORICAL** | Earlier intent, kept for lineage |
| **EXTERNAL** | Law, a standard or research, with its version and date |
| **INFERENCE** | Synthesis, not a source fact |
| **OPEN** | Unresolved or contradictory |
| **DEPRECATED** | Superseded direction |
| **LC** | Governed by this constitution by owner decision |

**Precedence for current-state claims:**
1. reproduced or admitted proof;
2. code, schema and migrations at a named revision;
3. owner decisions in this constitution (LC-D and the absorbed D-nnn rulings);
4. generated maps and audits;
5. product and strategy specifications;
6. historical documents;
7. assumptions.

Conflicts are recorded, never silently reconciled. [LC]

**Precedence for target-state claims:** owner decisions, then accepted architecture decisions, then accepted journey, kernel or packet convergence, then the current target specification, then historical intent. The gap between target and implementation always stays visible. [LC]

**Evidence cautions:** [LC] (LIB-00495)
- "Exists in code" does not mean "works in production".
- "Test source exists" does not mean "test passes".
- "Passes locally" does not mean "admitted at scope".
- "Approved proposal" does not mean "execution clearance".
- "Provider accepted" does not mean "business outcome occurred".

## C01.7 Non-goals

KEYFLOW OS must not become: [LC] (LIB-00496)
- a chatbot wrapped around disconnected CRUD modules;
- an integration collection without shared semantics;
- an agent with authority inferred from its capability;
- an accounting ledger detached from commercial operations;
- a dashboard that confuses correlation with causation;
- a workflow engine that hides the exact business action being authorized;
- a universal schema that forces every provider into lossy sameness.

## C01.8 Market position and strategy lineage

All of this section is [HISTORICAL] as of 2026-07-20 (LIB-00268) unless marked otherwise. It is kept because its strategic sections were declared current at the time; its module-status table was already stale then. Current product state is in C03 and C06.

- **Positioning.**
  - An all-in-one business OS for small and medium service businesses, **Caribbean-first** (TTD currency, Trinidad time zone), AI-native and phone-first.
  - Wedge: "free booking page plus instant invoicing", with collecting money in under 5 minutes.
  - The named competitors were Jobber, Housecall Pro, Square Appointments, Fresha, Flowlu and Zoho One.
- **Pricing proposal.** Free; Flow at US$29 a month; Flow Pro at US$79; Flow Business at US$149. The unit economics were assumptions and never validated. [HISTORICAL][INFERENCE in source]
- **North star.** Monthly Active Businesses: businesses that complete at least one booking or send at least one invoice in a month. Supporting metrics: time to first value under 5 minutes, revenue processed, and booking completion rate. [HISTORICAL; status as a governing metric is OPEN]
- **Growth loops.** Powered-by branding on public pages, WhatsApp sharing, referrals, automated success stories, and local events and associations. [HISTORICAL]
- **The 2026-07 roadmap and its later fate.** The quick wins (QW-1 to QW-5), sprint wins (SW-1 to SW-5) and major upgrades (MU-1 to MU-6) were superseded by the v1 programme. Payments, notifications, WhatsApp, the copilot, offline use, recurring invoices, a directory and billing tiers were re-scoped through BUILD-MAP-001 and the V1 plan; see C06. [HISTORICAL; superseded]
- **The intelligence programme checkpoint of 2026-09-17** (`KFG-2026-09-17-01`). It accepted the **KeyFlow Growth Engine** as a flagship under journey J9. The engine covers:
  - market intelligence;
  - brand and positioning;
  - segmentation;
  - content;
  - organic social;
  - email and lifecycle;
  - SEO;
  - paid ads;
  - landing coordination;
  - lead capture and attribution;
  - experiments;
  - budget optimization;
  - a Growth Cockpit;
  - a policy-bounded growth autopilot.

  The architecture then stood at 26 journeys, 12 kernels and 35 execution packets, with no production implementation authorized. Chapter C08 holds the journeys and kernels. [HISTORICAL] (LIB-00543)
- **The five historical pillars** (market wedge, cutting-edge intelligence, adaptability, ease of use, virality) were extended into the operating principles of C01.3. [HISTORICAL → LC via C01.3]

## C01.9 Open items for this chapter

- **[OPEN]** The final algebra for human authority is not frozen (LIB-00545, caution 6). Chapter C02 tracks it.
- **[OPEN]** Whether Monthly Active Businesses is the governing north-star metric. This needs an owner decision.
- ~~**[OPEN]** How the five-way automation accounting (D9 and the research plan) relates to this chapter's readiness lattice.~~ **Resolved under `LC-D40`** (`C01.10`, `constitution/ONTOLOGY.json`, `constitution/MECHANISM-MAP.json`): readiness lattice tracks operational maturity, while five-way accounting (`eliminated | automated | ai_assisted | human_retained | new_work_created`) tracks workforce disposition orthogonal to computational mechanism (`M01`–`M12`). `[LC]`

---

## C01.10 Deterministic-First Computational Mechanism Ladder, Five-Way Accounting & Code-Enforced Governance (`LC-D7c` / `LC-D40`) `[LC]`

1. **Deterministic-First Escalation Law (`LC-D7c`, `LC-D40a`, `D-392`, `D-403`) `[LC]`:** KEYFLOW OS executes on a **Deterministic Core + Thin AI Interface** architecture. Every engine, capability domain, build packet, and workflow operation MUST choose the lowest-tier computational mechanism on the 12-step ladder capable of solving the task reliably:
   - **Zero-AI Deterministic Core (`M01`–`M10` — preferred default; millisecond latency, near-zero cost, 100% auditable, zero hallucination):**
     - `M01 deterministic_code` (pure logic, double-entry accounting, finite state machines, CAS/idempotent locks)
     - `M02 rules_engine` (declarative policy, authority, consent, tax/VAT, compliance rules)
     - `M03 optimization_solver` (constraint satisfaction, scheduling, technician dispatch routing, allocation)
     - `M04 durable_workflow` (event choreography, timers, retries, sagas & compensation rollbacks)
     - `M05 knowledge_graph_ontology` (typed entity/relationship traversal, impact analysis, `ONTOLOGY.json`)
     - `M06 classical_statistics` (time-series forecasting, anomaly detection, Z-scores, churn/health math)
     - `M07 deterministic_search` (inverted indexes, `tsvector`, BM25, trigram matching, exact faceted filtering)
     - `M08 decision_tree_heuristic` (explainable scoring matrices, triage queues, SLA priority escalation)
     - `M09 static_analysis_verifier` (linters, formal checks, corpus replay `pre_attack.py`, build-failing ratchets)
     - `M10 deterministic_compiler` (schema-driven invoice, contract, compliance register, and bundle generation)
   - **Probabilistic Language Layer (`M11 language_model` — gated escalation):** Allowed **only** with an explicit `llmJustification` proving why `M01`–`M10` cannot handle genuine unstructured language, ambiguity, voice/message interpretation, or creative synthesis. Never permitted as the authoritative source for arithmetic, ledger posting, permission checks, or state-transition guards.
   - **Human Authority Layer (`M12 human_judgement`):** Mandatory for licensed clinical/legal decisions, physical acts (`humanAttestation`), ethical/policy rulings, and irreversible human-gated actions (`D-336`, `LC-D8`).
2. **Five-Way Automation Accounting (`LC-D7c`, `LC-D40a`) `[LC]`:** Every duty or operation is accounted into exactly one of five dispositions — `eliminated`, `automated` (zero-AI deterministic `M01`–`M10`), `ai_assisted` (hybrid `M01`–`M10` core + `M11`), `human_retained` (`M12`), or `new_work_created` — and dossier coverage is never reported as live automation capability.
3. **Zero Principle-Only Governance Law (`LC-D15b`, `LC-D40b`) `[LC]`:** KEYFLOW OS does not govern via unenforced prose where code enforcement is applicable. Every binding constitutional rule is audited in `constitution/ENFORCEMENT-GAP-REGISTER.json` and checked in blocking CI by `tools/enforcement_audit.py --check`, alongside `tools/ontology.py --check` and `tools/mechanism_map.py --check`. No new `principleOnly` owner decisions may be added once grandfathered items are accounted for. `[LC]` (`decisions/AG-OWNER-DECISION-20261210-D40-r1.json`)
