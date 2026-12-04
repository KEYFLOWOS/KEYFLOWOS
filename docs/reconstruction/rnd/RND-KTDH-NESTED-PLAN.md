# RND-KTDH-NESTED-PLAN: KEY plan writers that store steps nested inside `aiPlan.create`

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Cluster `RND-KTDH-NESTED-PLAN`, follow-up
FU-KTDH-NESTED-PLAN (`WORK-LEDGER.json`; source: the KTDH return, #273 comment 7368143630, wave M216, Part A F4).
Read on 2026-12-04 against `origin/main` at `34d98e85`. Paths are under `apps/server/src/modules/` unless they start
with another root.

**What was run.** The RED census in section 6 was written in a scratch worktree at `34d98e85` and run with the server's
unit config (`vitest run -c vitest.unit.config.ts`); its output is quoted. The census is not committed. The
behaviour of the queued step after the sight refuses it (section 1.3) is traced, not run.

## 0. Summary

- **What is wrong.** KEY-TOOL-DOMAIN-HIDE (KTDH, D-399) puts the business's tool sight on every proposal and plan-step
  writer it knew of. Two writers store plan steps through a **nested** relation write,
  `aiPlan.create({ data: { steps: { create: [...] } } })`, and read no sight: the morning briefing
  (`ai/morning-briefing.service.ts:152`) and the workflow templates (`ai/workflow-template.service.ts:131`).
- **The guard has the same blind spot.** GUARD-KEY-TOOL-SIGHT is not built yet. It exists only as RND-I-KEY-SURFACE
  packet 3 (section 3 of that record), and it is not in `V1-PLAN-RECUT.json` or the ledger as a packet. Its rule K7
  names `keyActionProposal.create` and `aiPlanStep.create` call sites. Read that way it finds 5 sites on main, all
  now checked, and misses both nested writers, plus the planner's (which happens to be checked).
- **Live harm today.** For a business with no campaign records, the morning briefing stores a **pre-approved**
  `draft_campaign_bundle` step (a marketing-module tool, hidden for it) whenever its calendar is under half full
  this week. That includes every new business with no bookings. The business sees a top "Run promotion to fill
  slots" card for an action it cannot take. If governance asks for approval, the plan executor's proposal is refused
  by the sight, and its fallback writes a legacy `AiApprovalItem` for the hidden tool, which checks only the v1
  removals: the owner is asked to approve it (section 1.3). Otherwise the executor refuses it at dispatch and the
  step fails. `fetch_project_status` (projects module) is stored the same way from the workload scan, for almost
  any business with one under-booked member.
- **A third writer.** `AiOversightService.createApprovalItem` (`ai/ai-oversight.service.ts:536`) stores a KEY tool
  name in `AiApprovalItem` with no sight check. KTDH's writer list and K7 do not name it.
- **Recommendation.** One packet, `GUARD-KEY-TOOL-SIGHT` (server, S), built with this follow-up folded in. K7
  becomes an AST census over every writer of a model that stores a KEY tool name (`AiPlanStep`,
  `KeyActionProposal`, `AiApprovalItem`): direct delegate writes, nested relation writes found by following the
  Prisma schema's relations, transaction clients and element access. The packet also makes the briefing, the
  template and the approval-item writers read the sight, as `PlannerService.createPlan` already does. RED proven
  on main (section 6).

## 1. Evidence

### 1.1 Every writer of a KEY plan step or proposal on main

The first eight were found by the probe census (section 6), which looked at `AiPlanStep` and `KeyActionProposal`
only; the last two by the second reader. The probe walks every non-test server source with the TypeScript parser. It
reports any write that creates an `AiPlanStep` or `KeyActionProposal` row, directly or nested, and whether the
enclosing function calls a sight API.

| Site | Shape | Function | Reads the sight |
| --- | --- | --- | --- |
| `ai/feedback-loop.service.ts:120` | `aiPlanStep.create` | `applyFeedbackToPlan` | yes (`keyToolSightRefusal`, :111) |
| `ai/journey-orchestrator.service.ts:176` | `aiPlanStep.create` | `executeJourney` | yes (`toolSight.refusal`, :111) |
| `key-cortex/key-cortex-planner.service.ts:430` | `aiPlanStep.create` | `replanIfNeeded` | yes (`toolSight.refusal`, :425) |
| `key-autonomy/key-action-proposal.service.ts:592` | `keyActionProposal.create` | `create` | yes |
| `key-autonomy/action-boundary/key-action-boundary.service.ts:458` | `keyActionProposal.create` | `prepare` | yes |
| `ai/planner.service.ts:187` | nested `aiPlan.create({ steps: { create } })` | `createPlan` | yes (`registryToolName` keeps only tools `sight.offered`, :20 to :23) |
| `ai/morning-briefing.service.ts:152` | nested `tx.aiPlan.create({ steps: { create } })` in a `$transaction` | `generateBriefing` | **no** |
| `ai/workflow-template.service.ts:131` | nested `aiPlan.create({ steps: { create } })` | `instantiateWorkflow` | **no** |
| `ai/ai-oversight.service.ts:536` | `aiApprovalItem.create` (found by the reviewer, section 10) | `createApprovalItem` | **no** (only `v1ToolRefusalReasonForInvocation`, the unconditional removals, :530) |
| `commerce/quote-stale.listener.ts:57` | `aiApprovalItem.create` | quote-stale listener | not needed: it names a fixed v1 core action; the packet confirms and exempts it with that reason |

Also searched and found no instance:
- `createMany`, `createManyAndReturn`, `upsert` or `connectOrCreate` on either delegate;
- a nested plan-with-steps write through another model's relation (`Business.aiPlans`, `User.aiPlans`,
  `AiGoal.plans`, `ProjectPlan.aiPlan`, `JourneyInstance.plan`, `AiPlanResult.plan`);
- raw SQL `INSERT INTO ai_plan_steps`;
- an `aiPlanStep.update` that changes `toolName`. Every step update sets status, `dependsOn`, results or errors.

`ApprovalRequest.steps` (`approvals/approval-request.service.ts:203`, :233) is also a nested `steps: { create }`
write. It holds approval stages, not KEY tools, so a census keyed on the relation's name alone would flag it. The
probe follows the schema's relation types and correctly leaves it out.

### 1.2 What the two missed writers store

Tools classified by `v1HiddenModuleForTool`, the registry's `effectClass` and `v1ToolRefusalReason`, run in the
probe:

- **Morning briefing.** The briefing cards name `send_message_with_approval`, `create_task` and
  `fetch_business_summary` (v1 core), plus two hidden-module tools:
  - `draft_campaign_bundle` (module `marketing`, `EXTERNAL_EFFECT`; card at :574 to :590). The card is
    `oneClickApprove: true`, so its step is stored with `requiresApproval: false`. The plan is stored with
    `status: 'approved'` and `plan.approved` is emitted (:163, :205). The condition is week utilization under 50%,
    meaning fewer than 18 bookings this week, and zero bookings counts. Bookings is in the default
    `briefingModules` (:98). So every business with the briefing on and a quiet calendar gets this card, with impact
    HIGH and score 40, near the top of the 10 kept. For a business with no `email_campaigns`, `contact_lists` or
    `marketing_campaign_plans` rows the marketing sight is `off`.
  - `fetch_project_status` (module `projects`, `READ`; workload cards at :690 to :720). The "available capacity"
    card fires when any member's assigned work is under half their capacity, which defaults to 8 hours a day
    (`ai/workload-aggregator.service.ts:142`, :162). So almost every new business with one idle member stores it,
    not only one with an overloaded member. A business with no rows in any projects table (`projects`,
    `project_tasks`, `project_plans`, `project_deliverables`, `project_templates`) has projects `off`, so even the
    read is refused.
- **Workflow templates.** The four templates (:28 to :80) name 19 tools. None is a hidden-module tool today, so
  this writer is a **latent** miss. The templates are code, and a new template or an edit that names a
  hidden-module tool would be stored with no check. Side finding, outside this follow-up: 12 of the 19 names are
  not FLOW registry tools at all (`crm_send_message`, `draft_welcome_email`, `projects_create_project`,
  `draft_calendar_invite`, `crm_update_contact_status`, `commerce_generate_draft_invoices`,
  `retainers_bill_overages`, `fetch_expense_report`, `fetch_revenue_summary`, `fetch_overdue_invoices`,
  `fetch_pending_bookings`, `draft_booking_confirmation`; checked with `getToolByName`). Such a step can never run. `PlannerService` drops unregistered names
  (`registryToolName`); the template writer does not. Recorded under section 8 for the orchestrator to raise as
  its own follow-up.

### 1.3 What happens to the stored step (traced)

"Pre-approved" comes from the plan's `status: 'approved'`; the step's `requiresApproval` is not read by the
executor, governance decides. `plan.approved` leads to `PlanExecutorService.enqueuePlanSteps`
(`ai/plan-executor.service.ts:73`), which runs its own governance check first (:163 to :181):

- **Governance asks for approval.** `createStepProposal` (:383) calls `KeyActionProposalService.create`, whose sight
  check throws 403 (`key-autonomy/key-action-proposal.service.ts:548` to :550). The executor catches it and falls
  back to `AiOversightService.createApprovalItem` (:411 to :422). That writes an `AiApprovalItem` holding the hidden
  tool (`ai/ai-oversight.service.ts:530` to :536), checking only the unconditional v1 removals. The step is left
  `awaiting_approval`: the owner is asked to approve an action v1 hides from this business. So the sight on the
  proposal writer is bypassed through a legacy door.
- **Governance lets it run.** `QueueService` checks the unconditional removals (`ai/queue.service.ts:276`), then
  `planStepRunRefusal` (:295, no sight), then `evaluateAutoApproval` (:312), then `ActionDispatcher.dispatch`.
  `FlowOrchestratorService.executeToolAction` refuses it at `ai/flow-orchestrator.service.ts:4990`
  (`v1SightRefusal`, `ForbiddenException`), so nothing hidden is written. The step is marked failed and logged as a
  failed autonomous execution (`ai/action-dispatcher.service.ts:502`). The dispatcher's comment (:76 to :83, open
  review SEC-W9DC-1) says a tool's 403 reaches it as a plain `Error`, so the refusal is likely retried and counted
  toward the business's circuit for that tool. Not run here.

### 1.4 Who it affects

Any business that uses the daily briefing (`GET .../briefing` writes it on first read of the day) and has no rows in
a hidden module the briefing names. Each such business is shown, every day, a recommended action that v1 hides
from it, in a plan that is already approved, and may be asked to approve it through a legacy approval item. This breaks the KTDH promise (D-399, I-5 of RND-I) that a step for a
tool the business does not see "is not stored, so it is never shown, approved or run". It is also the "fake green"
D-392 rules out: the census K7 as written would pass while a writer stores hidden steps.

## 2. Root cause

- **The writer list was hand-made.** RND-I I-5 and K7 listed the writers found by grepping delegate calls
  (`aiPlanStep.create`, `keyActionProposal.create`). A nested relation write creates the same rows without naming
  the `aiPlanStep` delegate, so that grep does not see it. KTDH fixed `PlannerService.createPlan` because it was
  already known as a writer. The briefing and the templates were never on the list.
- **K7 keys on call text, not on the rows written.** A guard that asks "which calls are named X" is only as
  complete as its list of names. The question that stays complete is "which writes can create a row of model M",
  and Prisma's nested writes (`create`, `createMany`, `upsert`, `connectOrCreate` inside a relation field) are
  part of that answer.
- **The legacy approval door was never counted as a writer.** `AiApprovalItem` stores a KEY tool name too, and
  the plan executor falls back to it when the sight refuses a proposal, so the refusal turns into a different
  request for approval.
- **Process.** The KTDH reviewers found it (Part A F4) only because they read the briefing for another reason. No
  test reads the writer set from the code.

## 3. Prior art inside the repo

- **`ai/goal-writer-census.spec.ts`** is the closest model. It is an AST census (`ts.createSourceFile`) of every
  writer of `AiGoal` and `BusinessGoal`. It covers delegate writes through `.`, `?.`, `!`, element access, aliases
  and destructuring; nested relation writes (`NESTED_RELATION_WRITE_OPS`, including `aiPlan.create({ goal:
  { create } })`); raw SQL; and negative controls that plant each shape (:536 onward). Its weakness for this use: the
  nested parents are named by hand (`aiPlan`, `project`, `projectPlan`), so a new relation path to the model would be
  missed. K7 should take the relation map from the Prisma schema instead (section 5, option C).
- **`business-events/business-event-writers-census.spec.ts`** and **`apps/server/src/core/config/status-patch-census.spec.ts`** are
  census-plus-registry guards: every found site must be in a pinned table, with a reason for any exemption.
- **RND-I-KEY-SURFACE section 3** defines K1 to K7 and the negative-control set (RCEN-04 style). This record widens
  K7 only.
- **`PlannerService.registryToolName`** (`ai/planner.service.ts:20`) is the in-repo fix pattern for a nested
  writer. It filters each step's tool through `getToolByName` and `sight.offered`, after one `resolveKeyToolSight`
  per plan.

## 4. Prior art outside the repo

- **Structural search over text search.** Linters that enforce "every X goes through Y" work on the syntax tree, not
  on regular expressions: ESLint's `no-restricted-syntax` with AST selectors, and Semgrep's pattern matching. A
  regex over call text misses aliases, element access and nested object shapes
  ([ESLint selectors](https://eslint.org/docs/latest/extend/selectors),
  [Semgrep pattern syntax](https://semgrep.dev/docs/writing-rules/pattern-syntax)).
- **Prisma nested writes.** Prisma documents that a related record can be created inside the parent's `create` or
  `update` through `create`, `createMany`, `connectOrCreate` and `upsert` on the relation field. A writer census for
  a model must count these as writers of that model
  ([Prisma: relation queries, nested writes](https://www.prisma.io/docs/orm/prisma-client/queries/relation-queries#nested-writes)).
- **Complete mediation** (Saltzer and Schroeder, 1975): every access to a protected object is checked. Here the
  "access" is the storing of a step that will be shown and run. The census is how completeness is shown rather
  than assumed ([OWASP: complete mediation](https://owasp.org/www-project-developer-guide/release/design/web_app_checklist/apply_security_principles/)).

## 5. Options

- **A. Add the two sites to K7's hand list.** Cheap. It repeats the root cause: the next nested or aliased writer is
  missed the same way.
- **B. Regex K7 widened to `steps: { create`.** Catches today's two, but also flags `ApprovalRequest.steps` (a false
  positive, section 1.1). It misses `tx['aiPlan']['create']`, `createMany`, a nested `aiPlans: { create: { steps } }`
  under `business.update`, and any relation field not literally named `steps`.
- **C. AST census over rows written, with relations read from the Prisma schema (recommended).** For each write
  call (`create`, `createMany`, `createManyAndReturn`, `upsert`, `update`, `updateMany`, `connectOrCreate`), the
  delegate gives the model, through any receiver: `this.prisma.client`, `tx`, element access, or an alias. The census
  then walks the argument, following relation fields by their schema type, and flags a write that creates an
  `AiPlanStep`, `KeyActionProposal` or `AiApprovalItem` row directly or at any depth. Raw SQL inserts into their
  tables are flagged as `goal-writer-census` does. Each flagged site must be in a pinned table with
  the sight check it uses, or an exemption with a reason. A site's function must call a named sight API
  (`resolveKeyToolSight`, `keyToolSightRefusal`, `keyToolSightFor`, `keyToolSightInvocationRefusal`, or `.refusal` /
  `.offered` on a value those return) before the write, by source position. The census must also follow a `data`
  object passed by variable, spreads and shorthand properties. Cost: one spec of about 250 lines, reusing `goal-writer-census`'s helpers (export them
  rather than copy them). Risk: the "calls a sight API" test is a heuristic. The pinned table names the exact check
  for each site, and the integration RED below proves the behaviour for the two fixed writers.

## 6. Recommendation (packet)

**`GUARD-KEY-TOOL-SIGHT`** (RND-I packet 3), with this follow-up folded in. It is not in the plan today, so the
orchestrator adds it with this scope.

- **Lane:** server (Claude lane, D-350; same files as KTDH). **Size:** S for K7 and the two writers. The rest of
  K1 to K6 keeps RND-I's sizing, and the orchestrator may split K7 out as `GUARD-KEY-TOOL-SIGHT-K7` if the whole
  census would not land as S.
- **Scope of the K7 part:**
  1. Write `ai/key-tool-sight-writers-census.spec.ts` (unit, server suite) as option C.
  2. Make `MorningBriefingService.generateBriefing` resolve the sight once (`resolveKeyToolSight`). It drops cards
     whose tool the sight refuses (`sight.refusal(card.toolName, card.args)`) before choosing the top 10, so a hidden
     card does not take a place.
  3. Make `WorkflowTemplateService.instantiateWorkflow` refuse a step the sight refuses. It drops the step and
     re-resolves `dependsOnOrders` without it, so a dependency on a dropped step drops that step too. If no step is
     left, it answers a 400 naming the template. Unregistered names follow `PlannerService` (drop them), or stay
     as section 8 decides.
  4. Make `AiOversightService.createApprovalItem` check the sight (`keyToolSightInvocationRefusal`) and refuse as
     the proposal writer does. In `PlanExecutorService.createStepProposal`, a sight refusal from the proposal writer
     marks the step failed with the refusal, rather than falling back to the legacy approval item.
- **RED (fails on main), proven.** The probe below is a cut-down version of the packet's census. It was run in a
  scratch worktree at `34d98e85`:

  ```
  CENSUS wide modules/ai/morning-briefing.service.ts:152 nested aiPlan.create({ steps: { create } }) in generateBriefing sight=false
  CENSUS wide modules/ai/workflow-template.service.ts:131 nested aiPlan.create({ steps: { create } }) in instantiateWorkflow sight=false
  × [K7-NESTED-01] RED: every KEY plan-step and proposal writer, nested writes included, reads the sight or is exempt with a reason
  AssertionError: expected [ …(2) ] to deeply equal []
  + [
  +   "modules/ai/morning-briefing.service.ts:152 aiPlan.create({ steps: { create } }) in generateBriefing",
  +   "modules/ai/workflow-template.service.ts:131 aiPlan.create({ steps: { create } }) in instantiateWorkflow",
  + ]
  ✓ [K7-NESTED-02] NEGATIVE CONTROL: a planted nested writer, via a transaction client and an element access, is found by the wide census and missed by the narrow one
  ```

  The same probe, in "narrow" mode (K7 as RND-I worded it), finds only the 5 delegate sites, all checked. It would
  pass on main, which is the blind spot this follow-up names.

  Limits of the probe (second reader): it counts any call named `refusal` or `offered` anywhere in the function as
  reading the sight, with no check of position or of which tool it covers. The planner, journey and cortex planner
  sites pass because `resolveKeyToolSight` is called in the function. It does not follow a `data` object passed by
  variable, spreads, shorthand `steps`, aliased delegates, raw SQL or an update that sets `toolName`, and it did not
  look at `AiApprovalItem`. The RED stands (both flagged functions call no sight API at all), but the packet's
  census must close these, as option C says.
- **Behavioural RED (real Postgres, the packet adds it to `test/key-v1-domain-hide.integration.test.ts`).**
  - A business with the briefing on, no bookings this week and no marketing rows: `generateBriefing` stores a plan
    with a step `toolName = 'draft_campaign_bundle'` (main), expected none.
  - A business with an overloaded member and no projects rows: no `fetch_project_status` step.
  - A business with campaign rows: the card is stored, which shows the sight is read and not a blanket removal.
  - Governance holds the briefing's campaign step: no `ai_approval_items` row and no `key_action_proposals` row is
    written for it; the step is failed with the refusal (main writes an approval item).
  - The workflow writer: a test-only template entry (injected through the service's template list, not added to
    the shipped templates) naming a hidden-module write tool is not stored for a business without that module.
  - The RED for the behaviour is not run here (no Postgres in this session). The census RED above is.
- **GREEN.** The census lists 10 writers today: 9 read the sight, and the quote-stale listener is exempt with its
  reason. The schema check classifies every model with a `toolName` column: `AiPlanStep`, `KeyActionProposal` and
  `AiApprovalItem` are writers that must read the sight; `AiExecutionLog` and `ToolOutcomeScore` are exempt as
  records of what already ran. The negative controls
  pass. The behavioural cases pass. No existing briefing or template test is weakened: a test that relies on the
  campaign card gives its business campaign rows (D-392: re-point, never delete).
- **Proof level.** Unit for the census, real Postgres for the two writers.
- **Rulings.** D-399 (KTDH: KEY's tools follow the business's module sight), D-329 (no row in BUILD-MAP-001; recorded
  inside D-330 and D-399, source #273 comment 7241905455), D-152, D-219, D-388 (no business
  or module key in code: the census reads the schema and the module list), D-392 (no fake green: the guard must
  count what it claims to count), D-398.

## 7. Guard

The census in option C is the guard. These keep it complete as writer shapes change:

- **The relation map comes from `packages/db/prisma/schema.prisma`.** A new relation that can carry a plan or a step
  (for example a new model with `aiPlans AiPlan[]`) is followed with no code change.
- **The models that store a KEY tool are listed in one constant** (`AiPlanStep`, `KeyActionProposal`,
  `AiApprovalItem`; `AiExecutionLog` and `ToolOutcomeScore` exempt with a reason). A new model that names
  a KEY tool (a column called `toolName` or `tool_name` on a model not in the constant) fails a schema check in the
  same spec until it is added or exempted with a reason.
- **Negative controls, each planted as a source string and each required to be found:**
  - a nested `aiPlan.create({ steps: { create } })` through a transaction client;
  - `tx['aiPlan']['upsert']` with `create.steps.createMany`;
  - `aiPlanStep.createMany`;
  - `business.update({ aiPlans: { create: { steps: { create } } } })`;
  - an aliased delegate (`const plans = tx.aiPlan`);
  - raw SQL `INSERT INTO ai_plan_steps`;
  - an `aiPlanStep.update` whose data sets `toolName`;
  - a writer whose sight call comes after the write.

  One planted `approvalRequest.create({ steps: { create } })` must not be flagged. The probe proved the first four
  and the false-positive control.
- **Known limit.** Tool names held inside JSON are not seen: `ai/goal-tracker.service.ts:264` stores
  `draft_campaign_bundle` inside `BusinessGoal.actions` (:298). That is a suggestion list, not a step, but the census
  publishes the limit, and any reader that turns such JSON into a step passes through a listed writer.
- **Hidden-domain names outside the list.** `projects_create_project` and `retainers_bill_overages` belong to hidden
  domains but are in no module's `keyTools`; if they are ever registered the sight would offer them. Dropping
  unregistered names at the writer covers them today; K1 catches them if they are registered.
- **Shrink-only.** The exemption table may only shrink, with a reason per row, like the other censuses.

## 8. Owner questions

None that block the packet. One decision is for the orchestrator, not the owner:

- **Unregistered template tools** (section 1.2 side finding). Should `instantiateWorkflow` drop the 12 unregistered
  tool names as `PlannerService` does, or should a separate follow-up decide whether the four templates ship in v1
  at all? *Recommended default:* open a separate follow-up, `FU-WORKFLOW-TEMPLATE-TOOLS`, and have this packet drop
  unregistered names at the writer, as the planner does, so no stored step can never run.

## 9. Not verified

- Whether governance holds the briefing's `draft_campaign_bundle` step for approval or dispatches it. Section 1.3
  traces both branches; either way the step is stored and shown.
- Whether `quote-stale.listener.ts:57` ever names a tool the sight could refuse (the packet confirms before exempting).
- Whether the dispatcher retries and counts the sight's 403 toward the circuit (SEC-W9DC-1 says it does today).
- The behavioural RED cases (real Postgres not available in this session).

## 10. Second reader

An independent reviewer subagent read this record and the code at `34d98e85`. **Verdict: ACCEPT WITH FIXES.** It
confirmed the 8 sites and their line numbers, each "reads the sight", the briefing and template facts, and that no
other shape (createMany, upsert, raw SQL, alias, element access, scripts) writes these rows. Findings, all applied:

1. Must-fix: the plan executor's fallback writes an `AiApprovalItem` for a tool the sight refused, so section 1.3 was
   wrong and a third writer was missing. Applied: sections 0, 1.1, 1.3, 2, 6 (scope item 4 and a RED case), 7.
2. Must-fix: GREEN contradicted the guard's `toolName`-column check (`AiApprovalItem`, `AiExecutionLog`,
   `ToolOutcomeScore`). Applied: GREEN classifies all three.
3. Should-fix: the `fetch_project_status` card fires for any under-booked member, and "projects rows" means any
   projects table. Applied in 0 and 1.2.
4. Should-fix: the probe's sight test is loose. Applied: limits stated in section 6, and option C requires named
   sight APIs by position.
5. to 9. Nits: the status-patch census path, D-329's source, the queue's removal check and where "pre-approved"
   comes from, the two hidden-domain template names, and JSON-held tool names. All applied.
