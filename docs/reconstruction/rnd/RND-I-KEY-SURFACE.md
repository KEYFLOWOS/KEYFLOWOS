# RND-I-KEY-SURFACE: KEY never offers a tool for a module v1 hides (gap R&D record, D-398)

- Cluster: `RND-I-KEY-SURFACE`, 2 follow-ups (both P1; the packets run in the Claude lane under D-350, see below):
  FU-L-028 ("KEY-TOOL-DOMAIN-HIDE (D-350)") and FU-L-045 ("KEY purchase-order tools still offered in v1",
  W11-WEB-INVENTORY-REFUSALS review IWR-D3).
- Evidence base: origin/main `dd6fdb05a`. Every claim below was read with `git show origin/main:<file>` or
  `git grep origin/main`. Also read: `pkt/V1-KEY-TOOL-DOMAIN-HIDE` at `50053788a` (the server lane's paused checkpoint,
  base `c950dd114`, 678 commits behind main; it is the only pushed checkpoint: a local merged checkpoint `fb058610a`
  mentioned on #273 7282005840 was never pushed and is not available), `wave/v1-wave-m202` at `6d04a0751` (PR #409, which hides the
  purchase-order doors on the web) and the plan rows for KEY-TOOL-DOMAIN-HIDE, KEY-TOOL-ALLOWLIST, NAV-B-LEGACY-SERVER,
  NAV-B-HIDE and RR-INTENT-PARSER-ONE-TOOL-LIST in `V1-PLAN-RECUT.json`.
- Rulings that bind every packet here: D-152 (hide the screens v1 does not promise, after the usage count), D-150 (the
  Advanced CRM switch), D-156 (payroll), D-219 (KEY tools for hidden modules are left to KEY-TOOL-ALLOWLIST and
  KEY-TOOL-DOMAIN-HIDE), D-263 (the wedge; a business already selling keeps store, read and write), D-329 (the owner's
  answer to the packet's helpdesk contradiction: amend the key-action-boundary integration tests in place, Release 0
  manifests and titles untouched; recorded on the control room, #273 7241905455, see section 5), D-350 (the packet
  moves to the Claude lane on the server lane's acknowledgement; Antigravity acknowledged on #273 7297056487,
  2026-12-01, and the Claude lane took the packet on #273 7298175286), D-17 (two KEY pipelines, Flow and Cortex), D-388 (general
  capabilities, no special cases), D-392 (nothing fake counts as real), D-24 (public repository).
- Nothing in product code was changed for this record.

## 0. The finding in one paragraph

The hidden-module list is already one list. `packages/shared/src/v1-modules.ts` names 56 hidden modules, their tables,
their web routes and their KEY tools, and `v1-tool-allowlist.ts` classifies every one of the 295 FLOW tools as either
v1 core (114) or a tool of exactly one hidden module (181, in 28 modules). The classification is not applied. On main
the only per-tool filter on KEY's menus and at dispatch is the unconditional v1 removal (5 FLOW tools: custom code and
the four payroll writes), so the other 176 hidden-module tools (in 27 modules, since `key_extras`'s only tool is
removed) are offered and run for every business whose member's role and module scopes allow them. The purchase-order tools are the visible case: wave M202 hides the purchase-order
doors on the web behind a procurement flag, while KEY's general crew still offers a member with no expenses scope a
tool that lists purchase orders and one that creates them. The plan already has the packet (KEY-TOOL-DOMAIN-HIDE, P1,
M, todo, launch track) and a paused checkpoint branch has most of its code. What the checkpoint and the plan scope
both miss is the second pipeline: the KEY cortex chat builds its own tool menu (FLOW tools mirrored into the cortex
registry, plus 46 dotted organ tools that no module list classifies, 43 of which reach the menu), and it filters that
menu by the unconditional removals only. A third executor, the KEY action boundary, writes its one adopted capability
(`helpdesk_create_ticket`) itself. One per-business answer, read by both pipelines' menus, at every bottom executor
(including the action boundary) and at proposal and plan-step creation, plus a census that every tool and every menu goes through it, stops the class. In OWASP terms this is
excessive functionality (LLM06:2025 Excessive Agency) and function-level authorization (API5:2023): the model is
handed functions the product has withdrawn.

## 1. Gaps, one by one

### FU-L-028 (P1): KEY-TOOL-DOMAIN-HIDE is not applied on main

- **Evidence.**
  - The list: `packages/shared/src/v1-modules.ts` :104 (`V1_HIDDEN_MODULES`, 56 entries), each with `keyTools` (:98);
    `v1-tool-allowlist.ts` :33 (`V1_KEY_TOOLS`, 114 names) and :174 to :198 (`HIDDEN_TOOL_TO_MODULE`,
    `v1ToolModuleFamily`). Measured with a throwaway script over the two files and `flow-tool-registry.ts` :251
    (`FLOW_TOOLS`): 295 FLOW tools, 114 core, 181 in hidden modules, 0 unclassified, 0 in both (the V61-01 case in
    `v1-tool-allowlist.spec.ts` :79 already pins this).
  - The menu: `flow-orchestrator.service.ts` :2208 to :2284 (`selectToolsForRequest`) filters by the crew's role
    allowlist, then by `isToolAllowedInV1` (:2235, unconditional removals only), then by the member's module scopes,
    then caps at 128 by keyword relevance. Nothing reads the business's hidden modules. A throwaway approximation of
    the general crew's patterns (`role-engine.service.ts` :379, blocked :383), including `isToolAllowed`'s
    `ROLE_BASELINE_TOOLS` (:190, :767 to :800), gives 235 candidate tools before the scope filter and the cap, 126 of
    them in 24 hidden modules (projects, contracts, Advanced CRM deals, payroll reads, helpdesk, retainers, social,
    procurement, the inbox and structure baseline reads and others). Without the baseline the figures are 226 and 123
    in 23. Reproduced by the second reader; the packet re-measures with the real crew logic.
  - Dispatch: every FLOW execution through the orchestrator ends in `executeToolAction` (:4981), reached from
    `executeTool` (:4406, after `memberScopeRefusal` :4700), `executeToolByName` (:4660, voice and webhooks),
    `autoExecuteToolForMonitoring` (:9774, Pro Auto) and `executeToolDirectly` (:4368: the efferent bridge, the cortex
    action executor plugin, the action dispatcher and conversational AI). Each checks `v1ToolRefusalReason` only. 18
    files use the synchronous v1 refusal (counted with `git grep`), none with a business.
  - A third executor: `KeyActionBoundaryService` (`key-autonomy/action-boundary/key-action-boundary.service.ts`) adopts
    one capability, `helpdesk_create_ticket` (:54 to :55), and writes the ticket itself through
    `HelpdeskService.createTicketRow` (:720) inside `admit`. It is reached from member chat (the orchestrator calls
    `boundary.prepare` :4009 for an adopted tool, then `boundary.confirmAndExecute` :4077, which calls `admit`), from
    approved proposals (`KeyActionProposalService.executeThroughBoundary` calls `boundary.admit` :1280), and from
    `executeToolAction`'s own case (:7558 to :7564, through `executeFromTool`). Only the last entry passes a check at
    `executeToolAction`. See I-7.
  - The per-business answer exists: `LegacyModulesService.getLegacyModules` (`identity/legacy-modules.service.ts` :123,
    one read-only SELECT over the same module tables, NAV-B-LEGACY-SERVER, done) behind
    `GET identity/businesses/:businessId/legacy-modules` (`identity.controller.ts` :1189). The Advanced CRM switch is
    `metaData.advancedCrm` (`core/prisma/business-meta.ts` :109 to :160). KEY reads neither.
  - The second pipeline: `KeyCortexToolRegistryService.buildGatewayDefinitions` (`key-cortex-tool-registry.service.ts`
    :774) filters by `isToolAllowedInV1` only and is called with no business by the KEY cortex chat
    (`key-cortex-query-pipeline.service.ts` :661, :1382) and the cortex actions service (`key-cortex-actions.service.ts`
    :525). The registry holds every FLOW tool, mirrored by `key-cortex-efferent-bridge.service.ts` :104, and 46 dotted
    organ and legacy tool names (47 registrations; `key-cortex-organ-tool-authority.ts`: 31 mapped, 15 owner-only,
    pinned in `key-cortex-organ-tool-authority.spec.ts` :144 to :156). Three of the 15 (`cortex.send_email`,
    `cortex.send_message`, `cortex.generate_report`) are unconditional removals, so the cortex chat menu carries 43
    dotted tools. At least six act in hidden modules (the five `key_inbox.*` tools twin `inbox_*`, module `key_inbox`;
    `storelink.create_portal_access` twins `portal_grant_access`, module `portal`), and `key_connector.*` must be
    decided against the hidden `connectors` module ("Connections other than Gmail", `v1-modules.ts` :469).
    `v1ToolModuleFamily` answers `''` for every dotted name. The cortex menu does not filter by member scope; calls are
    screened afterwards by `memberToolLoop`.
  - A third menu, the planner prompt's fixed list (`intent-parser.service.ts` :70 to :130, injected at :155), is
    already its own packet (RR-INTENT-PARSER-ONE-TOOL-LIST, P2, after KEY-TOOL-DOMAIN-HIDE).
- **Who it affects.** Every business without records in a hidden module (every new business): KEY offers and runs
  projects, contracts, deals, helpdesk, retainers, social, procurement and other tools for screens the member cannot
  open, so its writes land in modules nobody can see (D-392), and the KEY menu disagrees with the web.
- **Root cause.** KEY-TOOL-ALLOWLIST classified the tools and left applying the classification to this packet (its
  header, `v1-tool-allowlist.ts` :18 to :21, says so), which was the plan's order. This packet then stopped twice: a
  pre-flight contradiction (helpdesk's tool is called by Release 0 action-boundary cases), answered by D-329, and the
  pause for the mass audit; D-350 moved it to the Claude lane, and the handover was acknowledged on #273 7297056487
  (2026-12-01). The plan scope names
  one pipeline only ("where the member-chat tool list is built and at dispatch", write set
  `flow-orchestrator.service.ts` and `v1-tool-allowlist.ts`), so even as planned the cortex menu stays open. The
  process gap: the v1 refusal had to be added surface by surface, and KEY-TOOL-ALLOWLIST took four review rounds
  (R1 to R4 in `v1-tool-allowlist.spec.ts` :150 to :772) finding surfaces one at a time; no census lists the menus and
  the executors.
- **Prior art inside.**
  - The checkpoint `pkt/V1-KEY-TOOL-DOMAIN-HIDE` (`99ec54c88` RED, `50053788a` code): `v1ToolDomainRefusalReason`,
    `isToolAllowedForBusinessInV1`, `getAllowedV1FlowToolsForBusiness`, `v1ToolArgumentRefusalReason`
    (people_assign_task with a project task, the two Drive arguments), a `people_list` structure projection, a
    `resolveBusinessToolContext` reading the legacy list and the Advanced CRM switch, and the integration test
    `key-v1-domain-hide.integration.test.ts` (V67C-01 to V67C-06, real Postgres, real LegacyModulesService). It wires
    the Flow menu, `memberScopeRefusal`, `executeToolByName`, Pro Auto and the confirm and govern paths (its
    `v1BlockedDecision` wrap at three sites covers the action boundary's chat `prepare` path). It does not touch the
    cortex registry, proposal or plan-step creation, the action boundary's `admit` from stored proposals, or
    `executeToolAction`'s domain check (that line gets the argument check only), and it reads the legacy list again on
    every menu build and every dispatch. Only `50053788a` is available to build from.
  - `isReadOnlyTool` and the registry's `effectClass` (RR-TOOL-EFFECT-CLASS): the read and write split the plan needs.
  - `KEY_ORGAN_TOOL_AUTHORITY` twins: the dotted tools already name the FLOW tool whose rule they follow, so a twin
    inherits its twin's module with no second list.
  - The web side: `apps/web/src/lib/api/legacy-modules.ts` (WEDGE-HIDE-STORE, one reader of the same answer, fail
    closed) and, on M202, `apps/web/src/lib/module-visibility.ts` (`useModuleVisible`, flag-only until NAV-B-HIDE adds
    the legacy answer).
- **Prior art outside.** OWASP Top 10 for LLM Applications 2025, LLM06 Excessive Agency ("excessive functionality":
  extensions offering functions the application does not need; mitigation: minimise the extensions and their
  functions), https://genai.owasp.org/llmrisk/llm062025-excessive-agency/. OWASP API Security Top 10 2023, API5 Broken
  Function Level Authorization, https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/.
  Feature toggles: one toggle router consulted at every toggle point, rather than each point deciding,
  https://martinfowler.com/articles/feature-toggles.html.
- **Options.** (a) Finish the checkpoint as planned (Flow pipeline only), and leave the cortex menu to a follow-up.
  (b) One per-business "module sight" answer, computed once per turn, read by every menu and by every bottom executor
  (FLOW `executeToolAction`, the cortex registry's `execute`, and the KEY action boundary's `prepare` and `admit`),
  with the tool-to-module map extended to dotted tools. (c) A data-layer refusal in each hidden module's services (fails closed everywhere, but REST routes of those
  modules stay live for legacy businesses, and the menu would still offer tools that then fail).
- **Recommendation:** option (b), as packet 1 (`KEY-TOOL-DOMAIN-HIDE`, re-based on main from the checkpoint) and
  packet 2 (`KEY-CORTEX-TOOL-SIGHT`), with the census as packet 3. Section 4 gives the mechanism.

### FU-L-045 (P1, folds into packet 1): KEY purchase-order tools still offered

- **Evidence.**
  - Classification is right: the procurement module (`v1-modules.ts` :639 to :655) lists the 12 `procurement_*` tools
    and the three purchase-order tools `inventory_list_purchase_orders`, `inventory_create_purchase_order` and
    `inventory_advance_purchase_order`, with the note that it is "also the Purchase Orders tab of inventory".
  - Offered anyway: the general crew approves `inventory_*` (`role-engine.service.ts` :379), the operations crew
    `inventory_*` and `procurement_*` (:313), and the operations detector routes "purchase order", "procurement",
    "supplier" to operations (:167). The list and create tools have no entry in `CANONICAL_MODULE_TOOLS`
    (`structure/job-role-policy.service.ts` :117 onwards; only the advance tool is there, at expenses write, :193 to
    :197), so `keyMemberMenuScopes` answers no scope and every member is offered them. Their handlers
    (`flow-orchestrator.service.ts` :5555 to :5583) list and create through `MarketplaceService` like the REST routes
    RND-A FU-L-042 found ungated.
  - The web hides the door: on M202, `apps/web/src/lib/feature-flags.ts` adds the `procurement` flag (off in
    production) and `module-visibility.ts` `useModuleVisible("procurement")` gates the Purchase Orders tab
    (`inventory-po-hidden.test.tsx`). The tools' `manualEquivalentRoute` is `/app/inventory` (`flow-tool-registry.ts`
    :1481, :1502, :1537): a route v1 keeps, so a route-level check would not catch that the door inside it is gone.
- **Root cause.** As FU-L-028; the purchase-order tools are the case the W11 review saw because M202 hid their door in
  the same week.
- **Prior art inside.** The procurement entry already lists the tools, so packet 1 needs no new data for them.
- **Recommendation:** no packet of its own. Packet 1's RED gains a purchase-order case (section 2). Cross-record:
  RND-A packet 3 (`FU-PURCHASE-ORDER-SCOPE`) gates the two REST routes at expenses read and write; its write set
  should add the matching `CANONICAL_MODULE_TOOLS` entries (expenses read for the list tool, expenses write for the
  create tool), so that a business that keeps procurement (legacy read) does not offer the list to a member without
  expenses read. Those new entries change `job-role-tool-families.spec.ts` :1447 and :1449 (both tools recorded as
  ungranted), a Release 0 edited suite named in the plan's r0_impact, so RND-A's packet needs its own r0 note. Packet
  1's legacy clause in RED (a) uses a member who holds expenses read, so it tests the sight and not the scope whichever
  packet lands first. Until NAV-B-HIDE upgrades `useModuleVisible` to the legacy answer, a business with purchase orders
  sees no tab on the web while KEY offers it the list read-only: a recorded residual that NAV-B-HIDE closes.

### Discovered in the same class (no follow-up row yet; covered by packets 1 to 3)

- **I-1. The cortex menu and the dotted tools.** Evidence above (FU-L-028, second pipeline). Packet 2.
- **I-2. The legacy rule is not one rule.** The checkpoint says a business with records in a hidden module keeps read
  tools only, following the KEY-TOOL-DOMAIN-HIDE plan scope ("a module in the list keeps its read tools (writes stay
  withheld)") and NAV-B-HIDE's read-only view. `v1-modules.ts` :339 to :354 (`store`) and `lib/api/legacy-modules.ts`
  say a business on the store list keeps it "read and write" (D-263). Store classifies no KEY tool today, so nothing
  breaks yet, but the checkpoint hard-codes read-only for every module and special-cases `advanced_crm` by key
  (`hiddenMod.key === 'advanced_crm'`, checkpoint `v1-tool-allowlist.ts` :344). That branch is not a D-388 breach:
  D-388 bars named businesses as branches, and a module key is not a business. Moving the switch into the list is
  still the better design: it is the general capability, configured through the business's own settings, that D-388
  points to, and it keeps one answer for KEY and the web. Packet 1 moves both facts into the list:
  `legacyAccess: 'read' | 'read-write'` (default `read`; `store` is `read-write`, D-263) and, on `hide-advanced`
  entries, `switch: 'advancedCrm'` (the business-settings key, D-150), so code reads the entry and never a module key.
- **I-3. Argument gates are incomplete.** The checkpoint gates `people_assign_task` for `ProjectTask`; its schema also
  takes `AutopilotTask` (`flow-tool-registry.ts` ~:7152). Nothing on main makes that a hidden-module record:
  `autopilot_tasks` (`schema.prisma` :4694) is in no hidden module's `tables` (`automations` lists `automations`,
  `automation_flows` and `delegation_loops`, `v1-modules.ts` :803 to :812). So packet 1 adds no AutopilotTask gate.
  Packet 3's rule K3 lists it; a gate follows only if a classification step first adds `autopilot_tasks` to a module's
  `tables` with evidence that only a hidden screen shows it. K3 finds the other argument gates.
- **I-4. The customer handoff tool is a helpdesk tool.** `memberless-key-tools.ts` :38 to :41 offers
  `helpdesk_create_ticket` to turns with no member as the handoff to a human, and `phone-voice.service.ts` :453 calls
  it. Under D-329 it is refused for a business with no helpdesk records, which is consistent (the ticket would land in
  a screen nobody opens), but then a memberless assistant must not promise a handoff it cannot make. Record-only
  question OQ-RND-I-01 (section 5). The cut covers the phone path too: `executeToolByName` passes the sight in
  `executeToolAction`. A further memberless handoff surface: `ai/conversational-ai.service.ts` :249 tells the inbound
  conversation model to emit a `hand_off` action with `toolName: "helpdesk_create_ticket"`, and :307 runs it through
  `executeToolDirectly`.
- **I-5. Proposals and plan steps are stored with no domain check.** `KeyActionProposalService.create`
  (`key-action-proposal.service.ts` :541, check at :546) and the planner's `registryToolName` (`planner.service.ts`
  :20 to :21) check the unconditional removal only. On main no domain check exists anywhere, so a proposal or plan step
  for a hidden-module tool is stored and shown, and then **runs** when approved. Once the executors check the sight,
  it would be stored and then refused at approval (D-392: a proposal nobody can carry out); packet 1 checks the same
  sight at creation instead. Main has five writers: `keyActionProposal.create` at `key-action-proposal.service.ts`
  :590 and `key-action-boundary.service.ts` :428, and `aiPlanStep.create` at `ai/feedback-loop.service.ts` :109,
  `ai/journey-orchestrator.service.ts` :163 and `key-cortex/key-cortex-planner.service.ts` :421. None of the three
  plan-step writers imports the allowlist.
- **I-6. Cost and freshness.** The checkpoint calls `resolveBusinessToolContext` (one read-only transaction of 56
  EXISTS branches with a 10 s statement timeout, plus a business read) on every menu build and every dispatch, and once
  more inside `people_list`. Packet 1 resolves it once per turn and passes it down. The answer can grow and shrink: a
  REST write can give a hidden module its first row, and the owner can turn the Advanced CRM switch off or a delete or
  soft delete (`deleted_at`) can take a business off the legacy list. A cached answer that has shrunk would offer
  hidden write tools for the cache's lifetime, which fails open. So: the business settings (one row) are read uncached
  or the cache is invalidated on the settings write; the legacy list alone is cached, per instance, with a stated TTL,
  and invalidated on row deletes where the deleting service can do so; per-instance caches may disagree across server
  instances for up to that TTL, and that is stated. If the legacy-list read fails or times out, the sight fails
  closed: no legacy modules and the switch off, and the turn continues (the checkpoint's `Promise.all` lets the
  failure abort the turn). `executeToolAction` is also reached outside a turn (Pro Auto, phone, webhooks, proposal
  approval, the plan queue): an executor given no sight resolves one through the cache and never defaults to allow.
- **I-7. The KEY action boundary is a third executor, and D-329 leaves it with nothing reachable.** Evidence above
  (FU-L-028, dispatch). The sight check must sit in the boundary's `prepare` and in `admit`; at minimum in `admit`, so
  that a helpdesk proposal stored before packet 1 deploys is refused at approval rather than written. The boundary's
  only adopted capability is `helpdesk_create_ticket`, the tool this packet hides: under the proposed rule no business
  can write a helpdesk ticket in v1 (no records means off, records mean read only), so the boundary's one capability is
  unreachable for every business. The Release 0 manifest titles name that tool (`action-001-real-db.json` :12 to :14
  and `action-001-negative-controls.json`), and D-329 keeps the titles verbatim while the amended cases in
  `key-action-boundary.integration.test.ts` and `key-action-boundary-surfaces.integration.test.ts` switch to
  `crm_add_task`, which is not boundary-adopted. The amended cases would then either stop exercising the boundary or
  carry titles naming a tool their bodies do not use (D-392). Three more test files call the tool and need a plan:
  `key-plan-authority.integration.test.ts`, `owner-role-key.integration.test.ts` and
  `plan-executor-approval-resume.integration.test.ts`. D-329 answers the two files only, not the boundary's capability,
  so this is owner question OQ-RND-I-02 (section 5); the boundary work is a separate packet, not packet 1.

## 2. Packets, ordered by risk

| # | Packet | Priority | Lane | Size | Closes | RED (fails on main) | GREEN | Rulings |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `KEY-TOOL-DOMAIN-HIDE` (existing plan packet, re-based on main from the checkpoint) | P1 | Claude lane (D-350, acknowledged #273 7297056487) | M (the boundary's v1 capability is NOT in this packet: see OQ-RND-I-02 and `KEY-BOUNDARY-V1-CAPABILITY`) | FU-L-028 (Flow pipeline), FU-L-045, I-2, I-5, I-6, I-7 | Real Postgres, the checkpoint's V67C-01 to V67C-06 re-run on main, plus: (a) FU-L-045: a business with no purchase-order or procurement rows; a member with no expenses scope asks the chat to "create a purchase order"; the menu holds none of the 15 procurement tools (main offers the list and create tools) and a dispatch of `inventory_create_purchase_order` is refused with no `purchase_orders` row written; a business with one purchase order is offered `inventory_list_purchase_orders` only, to a member who holds expenses read (so the case tests the sight, not the scope, whichever of this packet and RND-A's FU-PURCHASE-ORDER-SCOPE lands first). (b) A helpdesk proposal stored, then approved, for a business with no helpdesk records: main writes the ticket through the action boundary's `admit`; expected refused with nothing written. (c) A proposal created for `projects_create_task` on a business with no projects is refused at creation (main stores it, and it runs when approved). (d) The store entry's `legacyAccess: 'read-write'` and the Advanced CRM `switch` are read from the list (a unit case with a synthetic module entry, so no module key is named in code). (e) The legacy-list read fails: the sight is no legacy modules and the switch off, hidden tools are absent, and the turn continues. | The checkpoint's GREEN on main; one `KeyToolSight` resolved once per turn, cached as I-6 states (settings uncached or invalidated on write, legacy list per instance with a stated TTL, fail closed on a failed read); an executor given no sight resolves one and never defaults to allow; the sight check sits in `executeToolAction` (so `executeTool`, `executeToolByName`, Pro Auto, `executeToolDirectly` and the cortex bridge all pass it), in the action boundary's `prepare` and `admit` (so stored proposals made before the fix are refused), and at all five proposal and plan-step writers (I-5); the plan's `r0_impact` reads AMEND under D-329 with the key-action-boundary cases amended in place; the boundary consequence (I-7) and the three further test files that call `helpdesk_create_ticket` handled as OQ-RND-I-02 decides; key-action-boundary suites and journey K green. | D-152, D-150, D-156, D-219, D-263, D-329, D-350, D-388, D-392 |
| 2 | `KEY-CORTEX-TOOL-SIGHT` | P1 | Claude lane (D-350; shares key-cortex and ai files with packet 1) | S | I-1 | Unit plus real Postgres: the KEY cortex chat's tool definitions for a business with no inbox, portal or projects records include `key_inbox.list_threads`, `storelink.create_portal_access` and `projects_list` on main; expected absent, and the cortex registry's `execute` refuses each plainly with nothing written. | `buildGatewayDefinitions(businessId, sight)` filters by the same sight; every dotted tool has a module: a twin inherits its twin's, the others are named in `KEY_ORGAN_TOOL_AUTHORITY`'s file (no second list), with `key_connector.*` decided against the `connectors` module; the registry's `execute` checks the sight, resolving it from `ctx.businessId`. | D-17, D-152, D-119, D-131, D-388 |
| 3 | `GUARD-KEY-TOOL-SIGHT` | P1 (start with 1, ratchet) | Claude lane (census; same files as packets 1 and 2) | S | the class | The census run on main fails: K2 lists the 46 unclassified dotted tools, K4 the 6 menu sites that do not read the sight (the Flow menu, three cortex call sites, the planner prompt, the conversational-AI prompt), K5 the executors without the check (including the action boundary), K7 the five creation sites. | Rules K1 to K7 in section 3 green; the pending lists only shrink; negative controls as RCEN-04 does. | D-152, D-219, D-388 |
| 4 | `PLAN-RECONCILE-KEY-SURFACE` | P1 (goes first) | docs | XS | records | `status.mjs` and the plan describe KEY-TOOL-DOMAIN-HIDE with `r0_impact: KEEP` and no D-329; BUILD-MAP-001 has no D-329 row although `BOARD.md` on `coord/board` :253 ("`r0_impact: AMEND` per D-329") and the checkpoint's RED commit `99ec54c88` cite it. | D-329 recorded in BUILD-MAP-001 with its source (#273 7241905455, 2026-11-28); optionally D-322 to D-324, which have no rows either; the packet's `r0_impact` set to AMEND (key-action-boundary cases amended in place, manifests untouched); its scope names the cortex half (or points to packet 2), the action boundary (I-7), FU-L-045's RED and the checkpoint branch; FU-L-028 and FU-L-045 point to packet 1. | D-329, D-350, D-392 |

Ordering notes: packet 4 first (a docs change, so the packet the builder opens says what was ruled). Packet 1 next, in
the Claude lane (D-350, acknowledged); it starts from main and reuses the checkpoint's functions and test file rather
than rebasing 678 commits. Packet 3 starts with packet 1 in ratchet mode, so packets 1 and 2 shrink a pinned list.
Packet 2 follows packet 1 (it reads the sight packet 1 creates). RR-INTENT-PARSER-ONE-TOOL-LIST and NAV-B-LINKS-KEY
keep their plan places and read the same sight. Cross-record: RND-A packet 3 (FU-PURCHASE-ORDER-SCOPE) adds the two
purchase-order KEY scope entries (FU-L-045 above); that changes Release 0 edited `job-role-tool-families.spec.ts`
:1447 and :1449, so RND-A's packet carries its own r0 note, and packet 1's RED (a) holds in either order because its
legacy clause uses a member with expenses read.

Proof level: real Postgres for 1 and 2 (the legacy answer is a SQL read), unit for 3, docs for 4.

## 3. The guard: a KEY tool-sight census

One spec beside `v1-tool-allowlist.spec.ts` (vitest, server suite), reading the module list, the FLOW registry, the
organ authority tables and the server sources through the shared route and source index RND-A packet 7 builds (or a
plain file walk until it lands). Rules:

| Rule | Check | Fails when | On main |
| --- | --- | --- | --- |
| K1 | Every FLOW tool is v1 core or in exactly one hidden module's `keyTools` | a tool in neither or both (already V61-01) | 0 (295 tools: 114 core, 181 hidden) |
| K2 | Every dotted cortex tool has a module: its twin's, a named module key, or `v1_core` | an unclassified dotted name | 46 unclassified (43 of them on the cortex menu; 3 are unconditional removals) |
| K3 | A v1-core tool whose handler (its `executeToolAction` case and one service hop) reads a hidden module's table (table names from the list, mapped to Prisma models through `@@map`) declares an argument gate or a reasoned exemption | a core tool reaching a hidden table with neither | not measured here; known: `people_assign_task` (project tasks; `AutopilotTask` is listed for classification, since `autopilot_tasks` is in no hidden module's tables), the two Drive arguments of `reconcile_*`, `people_list` (structure). The packet's first commit measures and lists |
| K4 | Every builder of a model tool menu reads the sight: callers of `getOpenAiToolDefinitions()`, `buildGatewayDefinitions(`, and any prompt that lists tool names | a menu builder without the sight; non-menu uses are listed with a reason (the platform capability catalogue `capability-contract.service.ts` :105, the job-role policy :687 and :741, the efferent bridge's registration :104) | 6 menu sites without it: the Flow menu (:2216), three cortex call sites, the planner prompt, the conversational-AI prompt (`conversational-ai.service.ts` :249) |
| K5 | The sight check runs in every executor of a model tool: `executeToolAction`, the cortex registry's `execute`, and the action boundary's `prepare` and `admit` (a structural pin: the first statement after the unconditional removal); a new executor fails the census | the check moves, or an executor appears that is not on the list | the check is absent from all of them |
| K6 | Generated integration cases: for every hidden module with tools, a business with no rows is offered none and refused each; one with rows is offered its `READ` tools only (or all, for `legacyAccess: 'read-write'`, or with its `switch` on) | a module the list adds without passing | n/a (new; iterates the list, so a new module is covered without a new test) |
| K7 | Every `keyActionProposal.create` and `aiPlanStep.create` site checks the sight, or is listed with a reason | a creation site with neither | 5 sites without it: proposals `key-action-proposal.service.ts` :590 and `key-action-boundary.service.ts` :428; plan steps `ai/feedback-loop.service.ts` :109, `ai/journey-orchestrator.service.ts` :163 and `key-cortex/key-cortex-planner.service.ts` :421 |

Negative controls: a synthetic hidden module with one read and one write tool; a fake menu builder that skips the
sight; a second executor without the check (so K5 is shown to catch one); a creation site without the check; a dotted
tool with no module; an exemption with no reason. Known blind spot: a tool whose manual door is a tab
inside a v1 route (the purchase-order tab inside `/app/inventory`) is caught only because the list names its tools
(K1), not by its `manualEquivalentRoute`; the census publishes that limit.

## 4. The general mechanism (D-388)

- **One answer per business, from data.** `v1ModuleSight(module, { legacyKeys, settings }) -> 'off' | 'read' | 'full'`
  in `packages/shared` (beside the list, no imports, like the list itself): a module whose entry names a `switch`
  that the business's settings turn on is `full`; a module on the business's legacy list is its entry's
  `legacyAccess` (`read` by default, `full` for `read-write`); any other hidden module is `off`. No business and no
  module key appears in code: what differs between businesses is their own records and their own settings.
- **Server.** `KeyToolSight` (ai module), resolved once per turn from `LegacyModulesService` and the business
  settings; answers `offered(tool)` and `refusal(tool, args)`. The settings are read uncached (or invalidated on
  write); only the legacy list is cached, per instance, with a stated TTL (I-6). A failed legacy read gives the
  fail-closed sight (no legacy modules, switch off) and the turn continues; an executor given no sight resolves one
  and never defaults to allow. The tool's module comes from the list (FLOW tools), the twin or the named module
  (dotted tools), or an argument gate (core tools that can reach a hidden module); read or write comes from the
  registry's `effectClass`. Applied at the menus (the Flow menu, the cortex menu, the planner prompt, the
  conversational-AI prompt), at every bottom executor (`executeToolAction`, the cortex registry's `execute`, the
  action boundary's `prepare` and `admit`), and at the five proposal and plan-step writers.
- **Web.** NAV-B-HIDE upgrades `useModuleVisible` to the same function over `useLegacyModule`, so KEY and the screens
  give one answer per business. The build-time flags stay a development override on the web (on in development, off
  in production); the server has no flag, so in development KEY may hide a module the web shows. That is accepted and
  stated in packet 1's RETURN.
- **Why not per-surface checks.** That is what KEY-TOOL-ALLOWLIST did for the unconditional removals, at 18 call
  sites over four review rounds. A per-business check is asynchronous and needs a business, so copying it to 18 sites
  would repeat that pattern; the bottom executors and the menu builders are few, and the census pins them.

## 5. Owner questions and records

- **OQ-RND-I-01 (record only; decided by D-329).** With helpdesk hidden for a business that has no tickets, a turn
  with no member (a customer on a memberless surface, a phone caller) cannot file the handoff ticket. *Recommended
  default:* accept, as D-329 rules; packet 1 checks whether any memberless surface's instructions promise a handoff
  and, where one does, has the assistant give the business's own contact route for such a business instead of saying a
  human will follow up. Not verified here which memberless surfaces are live in v1; packet 1 lists them, including
  `memberless-key-tools.ts`, the phone path (`phone-voice.service.ts` :453) and the conversational-AI `hand_off`
  (`conversational-ai.service.ts` :249, run at :307).
- **OQ-RND-I-02 (owner question): the KEY action boundary under D-329.** The boundary's only adopted capability is
  `helpdesk_create_ticket`, which packet 1 hides for every business with no helpdesk records and makes read-only for
  the rest, so the boundary has no reachable capability in v1 (I-7). D-329 amends the two key-action-boundary test
  files to `crm_add_task` with the Release 0 titles verbatim, but `crm_add_task` is not boundary-adopted, so the
  amended cases either stop exercising the boundary or carry titles naming a tool they do not use (D-392); three more
  test files (`key-plan-authority`, `owner-role-key`, `plan-executor-approval-resume` integration tests) also call the
  tool. Options: (i) a separate packet, `KEY-BOUNDARY-V1-CAPABILITY` (Claude lane, M, with its own tests), that
  generalises the boundary (its outcome type and effect writer, envelope, chat confirmation and approval registry entry,
  all built around the helpdesk ticket today) and adopts ONE capability the owner names for the boundary's purpose,
  landing with or before packet 1; the owner is also asked to let the amended Release 0 titles name that capability,
  amending D-329's "titles verbatim" (D-392: a manifest must not name a tool its test does not run); (ii) give the
  helpdesk entry `legacyAccess: 'read-write'`, rejected: it keeps helpdesk writes for some businesses against the plan's
  read-only rule with no ruling; (iii) accept a dormant boundary in v1 and retitle the cases. *Recommended default:*
  (i) as that separate packet, with (iii) as the fallback if the owner names no capability. Adopting `crm_add_task`
  inside packet 1 is NOT recommended: it would silently re-architect the boundary and put every `crm_add_task` call
  on every surface behind sealed proposals, and D-329 named `crm_add_task` only as a test example. Packet 1 does not
  carry the boundary work under either answer; it only hides the helpdesk tool and refuses stored helpdesk proposals.
- **Record: D-329 has no BUILD-MAP-001 row.** `BOARD.md` on `coord/board` :253 ("`r0_impact: AMEND` per D-329") and
  the checkpoint's RED commit `99ec54c88` cite it as the answer to the helpdesk contradiction (Option A: amend
  `key-action-boundary.integration.test.ts` and `key-action-boundary-surfaces.integration.test.ts` in place, Release 0
  manifests untouched, titles verbatim). The plan itself does not cite it: its `r0_impact` still reads KEEP. Its
  source is #273 comment 7241905455 (2026-11-28). Packet 4 records it from that source, and may record D-322 to D-324,
  which have no rows either.
- **Record: D-350.** The packet moves to the Claude lane on the server lane's acknowledgement. Antigravity acknowledged
  on #273 7297056487 (2026-12-01), and the Claude lane took the packet on #273 7298175286. Only the pushed checkpoint
  `50053788a` is available; the local `fb058610a` was never pushed.

No other decision is missing: D-152, D-150, D-156, D-219, D-263, D-329 and D-388 decide the rest, apart from
OQ-RND-I-02.

## 6. Outside references

- OWASP Top 10 for LLM Applications 2025, LLM06 Excessive Agency:
  https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
- OWASP API Security Top 10 2023, API5 Broken Function Level Authorization:
  https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/
- OWASP Authorization Cheat Sheet (deny by default, check on every request):
  https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- Feature toggles (toggle router and toggle points): https://martinfowler.com/articles/feature-toggles.html

## Second reader (D-398)

Verdict: **REVISE**, applied in place on 2026-12-02. The central finding, the counts (295, 114, 181 in 28 modules) and
FU-L-045 were confirmed against origin/main `f7341721e`, which differs from `dd6fdb05a` only in a dependency override.
Corrections:

1. D-350: the handover is acknowledged (#273 7297056487, 2026-12-01; taken on #273 7298175286). Packets 1 to 3 are in
   the Claude lane; the "waits for the acknowledgement" text is removed; only `50053788a` is available, not `fb058610a`.
2. The KEY action boundary is added as a third executor (`prepare` :4009, `confirmAndExecute` :4077,
   `executeThroughBoundary` :1280 into `admit`); the sight check sits in `prepare` and `admit`, and packet 1's RED (b)
   is now a stored helpdesk proposal that main writes on approval and the GREEN refuses.
3. Guard: K5 covers every executor including the boundary; K7 added for the five creation sites; K4 on main is 6 sites
   (adds the conversational-AI prompt); a second-executor negative control added.
4. Packet 1 names all five proposal and plan-step writers (proposal :590, boundary :428, feedback loop :109, journey
   orchestrator :163, cortex planner :421).
5. I-5: on main a hidden-tool proposal or plan step is stored and then runs on approval; refusal at approval would only
   follow the executor check, and packet 1 checks at creation.
6. I-2: the read-only rule is attributed to the KEY-TOOL-DOMAIN-HIDE plan scope and NAV-B-HIDE, not D-152; the
   `advanced_crm` key branch is not a D-388 breach, though moving the switch into the list is the better design.
7. I-3: the AutopilotTask gate is dropped from packet 1, since `autopilot_tasks` is in no hidden module's tables; K3
   lists it for classification.
8. I-6: the "only grows" claim is removed; the answer can shrink, settings are read uncached or invalidated, the legacy
   list has a per-instance TTL and is invalidated on deletes, a failed read fails closed and the turn continues (RED
   (e)), and an executor with no sight resolves one.
9. D-329 is sourced to #273 7241905455 and cited from `BOARD.md` on `coord/board` :253, not the plan; packet 4 may
   also record D-322 to D-324.
10. D-329's consequence for the action boundary is stated (I-7): its one capability becomes unreachable in v1, the
    Release 0 titles name it while the amended cases use `crm_add_task`, and three more test files call it; owner
    question OQ-RND-I-02 added with a recommended default.
11. General crew figures include `ROLE_BASELINE_TOOLS`: 235 candidates, 126 tools in 24 hidden modules.
12. Figures: the 176 offered tools sit in 27 modules; the cortex menu carries 43 dotted tools (46 names, 3 removed),
    K2 still counts 46; `key_connector.*` is listed against `connectors`; the route citations are :1481, :1502, :1537.
13. Cross-record with RND-A: FU-PURCHASE-ORDER-SCOPE changes Release 0 edited `job-role-tool-families.spec.ts` :1447
    and :1449 and needs an r0 note; packet 1's purchase-order legacy case uses a member with expenses read.

### Delta check (2026-12-02)

The second reader's delta check accepted all 13 corrections and required one change: OQ-RND-I-02's default is no longer to adopt `crm_add_task` inside packet 1. The default is now a separate packet, `KEY-BOUNDARY-V1-CAPABILITY`, adopting one owner-named capability, with the Release 0 titles amended with authority, and a dormant boundary (iii) as the fallback. Packet 1's size and scope are updated to match. The general-crew figures are marked reproduced. Optional, left to packet 3: K5's structural pin must be restated for the boundary's `admit`, which has no unconditional-removal check. Final verdict: ACCEPT.
