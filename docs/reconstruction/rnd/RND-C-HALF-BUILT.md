# RND-C-HALF-BUILT: features built on one side only

Gap R&D record under D-398 (`rnd/README.md`). Cluster `RND-C-HALF-BUILT`. Read from `origin/main` at `dd6fdb05a` on
2026-12-02, with the plan and records on the docs branch. Read-only: no code was changed, no test suite was run. Line
numbers are on `origin/main`. Counts marked "prototype" come from throwaway scanners run over an export of
`origin/main` (section 9 gives their rules); the guard packets re-create them with pinned rules.

Follow-ups in the cluster (14): FU-L-014, FU-L-027, FU-L-030, FU-L-033, FU-L-034, FU-L-037, FU-L-038, FU-L-039, FU-L-040,
FU-L-051, FU-L-052, FU-L-053, FU-L-058, FU-L-078. The record also covers the wider class: a capability counted done
while one of its halves is missing. The halves are a screen and its backend, a route and its door, a packet and the
test, browser spec or registry entry its definition of done names, and a guard and the data that arms it.

## 1. Summary

- **All 14 follow-ups are confirmed on main, two with corrections.**
  - FU-L-037 rests on "Data Inbox is hidden in v1", which is not true on main. The screen is in the More menu
    (`lib/nav-config.ts:324`), and the Today and Sales quick actions link to it (`command-center/page.tsx:88`,
    `commerce/page.tsx:106`). NAV-B-HIDE, which would decide whether it is hidden, is still todo.
  - FU-L-078's eight compacted packets are mostly complete. Seven have their missing half on main, landed under board
    numbers (P45, P46, P69, P70, P72, P89, P103). One, FU-LEDGER-ZONED-FROM, really is partial: the ledger page still
    shows dates in the viewer's time zone.
- **Three findings that no follow-up named.**
  - **Recorded verdicts do not reach the committed status.** `status.mjs` reads `V1-VERIFICATION.json` from the ref it
    is given, `origin/main` by default, and the file exists only on the docs branch. A missing file silently becomes
    "no checks". The docs branch's own committed `V1-STATUS.json`, generated from `origin/main`, therefore counts
    DEMO-PREVIEW, OPS-CONSOLE-READONLY, RR-EVAL-HARNESS-NO-VACUOUS, SWP-QUERY-CORS-HEADERS and W11-QUERY-DTO-COERCION as
    done, although recorded checks found each of them PARTIAL. It says 281 done, 10 in progress and 105 todo. Run with
    `--ref HEAD`, the count is 277, 15 and 104: the five move from done to in progress, CATALOG-1 moves the other way
    (in progress to done, one-side and verified), and DECIMALS-SERVER moves from todo to in progress (`+partial`), so
    the net change in done is 4. Main's own committed `V1-STATUS.json` is older still (generated at `bd7897774`: 286,
    0 and 110). The gap closes for main when PR #408 (wave M201) merges, because it carries `V1-VERIFICATION.json`. The
    residual design gap is the silent "no checks" and a status written from `origin/main` on a branch with newer
    verdicts, which recurs whenever the docs branch is ahead of main.
  - **17 done packets name a browser spec that no CI job runs.** Each named spec is accounted for only by a `live-sweep`
    exemption in `scripts/ci/playwright-spec-exemptions.json` (31 entries: 30 sweep specs plus `live-journey.spec.ts`).
    `ci-cd.yml` and `e2e-live.yml` run neither. The two specs FU-L-037 and FU-L-038 ask for would join them.
  - **Many dead doors on both sides** (prototype counts):
    - 199 to 609 of 2,261 server routes have no web caller (the range depends on how strict the match is; the second
      reader's scan gave 166 to 559, the same shape);
    - 269 of 1,396 exported web client functions have no caller;
    - about 269 of 1,466 web source files are imported by nothing;
    - **six client functions call a path no server route serves, and two of them are on live screens:**
      `cancelApprovalRequest` (the approval detail page, which then says the request was cancelled) and
      `updateCrossModuleWorkflow` (Automations, where saving a workflow always errors). The other four
      (`toggleTrigger`, `checkTaskEvidence`, `runSimulation`, `scoreSEO`) have no caller;
    - the whole `app/app/money/components/` folder (8 files) is imported by nothing, on main and at the wave M202 head.
      It holds six of the seven bare `?tab=pipeline` links that FU-L-058 asks to repoint.
- **Wave M202 (PR #409) edits code no screen renders.** `money-action-cards.tsx` is imported by nothing on main and
  nothing at the M202 head (`6d04a0751`). M202 edits it (+18 lines) and adds `money-action-cards-reminders.test.tsx`,
  which is the file's only importer. M202 also edits `invoices-panel.tsx`, which no route reaches. That edit and that
  test prove nothing a user can reach (D-331 (3)). FU-L-077 and FU-L-046 (RND-B) remain follow-ups against the merged
  code: the coordinator merges M202 as reviewed and fixes them as follow-up packets. The dead files go with the one
  deletion packet (RND-B packet 4).
- **Root cause, in one line.** "Done" is counted from commits, and nothing checks that every half the definition of
  done names exists on main and runs. The halves are the web side, a test, a browser spec, a registry entry, a caller,
  and a value that arms a guard. Section 4 has the detail.
- **Recommendation.** Fix each gap with the existing helpers. Add a two-tier guard:
  - hard zero rules where the check is precise: named artifacts, reader-sight flags with an open default, and
    verdicts read at the right ref (a warning and a refusal in `status.mjs`'s write path);
  - a ratchet to zero for client paths with no route (six on main; the two live ones are fixed by packet 16, the four
    dead ones go with RND-B packet 4);
  - shrink-only ratchets where the check is noisy: routes with no caller, client functions with no caller, files
    nothing imports. The route rule reads RND-A's route index. The file rule is the one shared web reachability
    census, built on `balance-arithmetic.spec.ts` BA-07's existing walker, which RND-B packet 1 also reuses.

  That is 17 packets (section 8: 1 to 16, with packet 15 split into 15a and 15b). FU-L-027 needs no new packet,
  because the server lane has already claimed it as V1-FU-BLUEPRINT-POOL-CONTENTION. FU-L-037 waits on NAV-B-HIDE.
- **Dead code has one owner.** Every unreachable web file named here is deleted by RND-B packet 4
  (DEAD-FAKE-SUCCESS-DELETE), after wave M202 merges. This record's packet 9 shrinks to the one live link.
- **One owner question:** whether D-394 covers the research index's OQ-3, 6, 7, 8 and 9 as recommended (section 10).

## 2. Inventory

Decision key: **finish** builds the missing half; **hide** removes the door and keeps the code; **remove** deletes the
code; **record** corrects a record or plan and changes no product code.

| FU | Gap (verified on main) | Half missing | Decision | Covered by a packet already? |
|---|---|---|---|---|
| FU-L-014 | Two public routes answer a closed invoice id differently from an unknown one. The routes and the difference are in the private notes (D-24) | uniform answer | finish | No. It is next to RND-D 3.9 (CHECKOUT-BY-ID-HARDENING) and RND-A packet 8 (FU-BARE-ID-INVOICE-LIVE); sequence after both |
| FU-L-027 | Blueprint writes can hold pooled connections longer than they should: readiness runs while the caller's transaction is open, and the readiness probe shares the same pool. Measured on #273 7318441028 | load limits, readiness outside the transaction | finish | **Yes:** V1-FU-BLUEPRINT-POOL-CONTENTION, claimed by the server lane (#273 7318786787, WORK-LEDGER in_flight). No new packet |
| FU-L-030 | The KEY onboarding card's "Seed sample contact" (`comprehensive-cards.tsx:848-857, :909`) calls `seedDemoData` (`lib/api/onboarding-concierge.ts:134`), then POST seed-demo (`onboarding-concierge.controller.ts:62-67`). That writes a demo contact and a DRAFT invoice, against D-157 | a door that should not exist | remove | No (DEMO-PREVIEW's residual) |
| FU-L-033 | `getGenomeIntelligence` defaults `readsRevenue` to true (`key-cortex-genome-bridge.service.ts:155-157`). **Five** callers leave the option out, not one: `key-cortex-consciousness.service.ts:1805`, `key-cortex-evolution.service.ts:878, 1132, 1489` and `key-cortex-genome-context.service.ts:65`. Four of them go through `as any`, which hides the call from the type checker. Four of the five are dead code; only `getGenomeEnrichedContext` is live, and it is projected at the edge | closed default; real-DB proof of GRD-03/04; delete the four dead callers | finish | No |
| FU-L-034 | `test/key-cortex-self-model.integration.test.ts:514` gives `selfModel` to a platform SUPER_ADMIN with no membership. D-189 says owner only | owner-only self-model | finish | No |
| FU-L-037 | `apps/web/e2e/sweep-data-inbox.spec.ts` is absent. Data Inbox is **reachable** on main (see section 1) | browser leg | hold on NAV-B-HIDE | NAV-B-HIDE decides whether the screen stays |
| FU-L-038 | `apps/web/e2e/sweep-public-events.spec.ts` is absent. The server fix (`fb9744d4`) is on main | browser leg | finish | No |
| FU-L-039 | `GET api/admin/ops/console` (`admin-ops-console.controller.ts:12-24`, service 810 lines) has no web caller and no admin page | the screen | finish (D-237) | No |
| FU-L-040 | `OWED_STATUSES` leaves out PARTIALLY_CREDITED (`lib/commerce-status.ts:25-30`). CH-33 pins that exclusion (`collections-health.test.tsx:598-610`). The server's list rows already serve a credit-aware `remaining` | the web half | finish | No |
| FU-L-051 | The server stores `attachmentContext` separately (`flow-orchestrator.service.ts:198-203, :2570-2593`), but nothing in `apps/web/src` reads it. `test/attachment-persist-separate.integration.test.ts` is absent | web chip; real-DB proof | finish | No |
| FU-L-052 | `negative-controls.yaml` has no eval-harness entry. Its 323 entries all target the agent-control plane, and it runs on Windows shards with no app install | mutation proof | finish after a spike (section 3) | No. RR-KEY-FAKE-MODEL-TRAJECTORY (todo) names the same file |
| FU-L-053 | (a) `getSalesReps` defaults `includeRevenue` to true (`sales-team.service.ts:41-42`). (b) Every catalog entry is `unverified`, so the lifecycle guard refuses nothing (`model-lifecycle-catalog.ts:13, :53-71`). (c) D-322 to D-324 are on #273 (7239023024) but not in BUILD-MAP. (d) `09d29c4d6` edited four Release 0-bound suites without a recorded review; `24ba3109c` edited suites no manifest binds, but did not meet its own `r0_impact` KEEP | closed default; catalog data; records | finish (a); owner question (b); record (c, d) | (b) next to P441 in flight |
| FU-L-058 | The one live bare link is `commerce-hub.tsx:71` ("Invoices & Pipeline"). The Money buttons are in `money/components/*`, which nothing imports. FinancePipeline is imported by nothing but tests. `payment-record-modal.tsx` holds both the unmounted modal (`:125`) and helpers (`:46-104`) imported by 6 files, 4 of them live | a link; dead code | finish (link), remove (dead code) | Partly: the dead code goes with RND-B packet 4 (DEAD-FAKE-SUCCESS-DELETE), the one deletion packet; packet 9 here keeps only the link |
| FU-L-078 | Of the 8 compacted packets, 7 are complete on main and FU-LEDGER-ZONED-FROM is partial. Five `V1-*` dependency ids are not plan ids, so `next.mjs` never offers H1-BETA-AI-OFF-PROOF or H1-BETA-ROLLBACK-RUNBOOK, and H1-S1-GATE carries three of them among its 16 unknown ids | records; one web half | record + finish | No |

## 3. Evidence per follow-up

### FU-L-014 (P1): public id routes that tell an existing record from an unknown one

- **Evidence.**
  - M175 (V1-AR-ACCESS-2a, D-379) closed the four bare invoice-id routes. Each now answers a non-member with the
    unknown-id answer: `commerce.controller.ts:1025-1042`, `payments.controller.ts:44-50, :98-107` and the invoice
    payables of `create-checkout` (`payments.service.ts:4404-4440`).
  - The M175 review noted two other anonymous-reachable routes that still answer a closed record differently from an
    unknown one, without reading or paying anything. Their names and the difference are kept private (D-24), and this
    record does not repeat them.
  - What can be checked in public: `core/auth/public-surface.spec.ts` lists every anonymous-reachable handler, and no
    test compares the closed answer with the unknown answer for each id-taking handler in that list. Uniform-answer
    tests exist only for the routes M175 touched.
- **Root cause.** The class rule "an id alone opens nothing, and its answer is the unknown answer" (D-379) was applied
  to the routes one packet named. There is no table of public id-taking handlers that every new handler must join.
- **Prior art inside.**
  - The D-379 helpers `assertBareIdInvoiceOpen` and `isBareIdAccessOpen`.
  - The AST route walker in `public-surface.spec.ts` and `public-surface-ast.spec.ts`.
- **Prior art outside.**
  - CWE-204, "Observable Response Discrepancy": <https://cwe.mitre.org/data/definitions/204.html>.
  - OWASP WSTG, testing for account enumeration (the same pattern for record ids):
    <https://owasp.org/www-project-web-security-testing-guide/latest/4-Web_Application_Security_Testing/03-Identity_Management_Testing/04-Testing_for_Account_Enumeration_and_Guessable_User_Account>.
- **Decision: finish.**
  - Packet 5 below adds a table-driven real-HTTP test over every public id-taking handler: closed and unknown must give
    the same status and the same body, and write nothing.
  - The two routes are named in the private brief that goes with the packet.

### FU-L-027 (P1): pool starvation and readiness. Already claimed

- **Evidence.** The detail is measured on #273 7318441028 and is not repeated here until the fix merges (D-24
  practice, as for FU-L-014). In outline:
  - a blueprint write runs the readiness computation on pooled connections while the caller's transaction is still
    open, so one write holds a connection and asks for more;
  - under concurrent writes this can starve the shared pool, and other requests then wait or fail;
  - the readiness probe uses the same pool, so it joins the same queue;
  - the blueprint write routes need per-business limits.
- **Plan check.** Covered by V1-FU-BLUEPRINT-POOL-CONTENTION (server lane, claimed, behind
  V1-FU-BLUEPRINT-LEGAL-OWNERSHIP). No second packet.
- **Input for that packet (advisory).**
  - **RED.** A real-DB test with the pool cut to a small `max`. N blueprint writers hold the row, and a read on
    another route must still answer within the pool's timeout. On main it times out.
  - **GREEN.** Readiness and the other post-write work leave the transaction, or run after commit. The blueprint and
    profile write routes get per-business limits.
  - **Readiness probe.** It should not need a free connection from the same pool to answer. Use a dedicated connection
    or a short separate timeout, and the probe then reports "pool saturated" instead of hanging.
- **Prior art outside.**
  - On pool sizing and why a small pool under contention beats a large one:
    <https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing>.
  - Readiness and liveness are separate questions:
    <https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/>.

### FU-L-030 (P1): the sample-data door that D-157 closed

- **Evidence.**
  - KEY emits the `payments-storefront-contacts` card (`flow-orchestrator.service.ts:2057`).
  - For a business with no contact, the card shows "Seed sample contact" (`comprehensive-cards.tsx:905-911`), which
    calls `seedDemoData` (`:848-857`), then `lib/api/onboarding-concierge.ts:134-137`, then POST
    `onboarding-concierge/businesses/:id/seed-demo` (`onboarding-concierge.controller.ts:62-67`).
  - That route seeds through `seedDemoDataAsOwner` (`demo-data-seeder.service.ts:109`), which writes a demo contact
    **and** a DRAFT `DEMO-` invoice, though the button promises a contact.
  - `OnboardingConciergeService.seedDemoData` (`onboarding-concierge.service.ts:1224-1225`) has no caller.
  - No web test pins the button. The route is pinned by `test/demo-seed-owner.integration.test.ts` and by the
    controller spec. No proof-admission manifest names either.
- **Root cause.**
  - DEMO-PREVIEW (lane server) stopped `/complete` from seeding.
  - Its scope says the route must be "removed or left unreachable from the UI", and the web door belongs to no
    packet's write set.
  - A server-lane packet cannot close a web door, and nothing lists web callers of a route that a ruling retired.
- **Options.**
  - (a) **Hide:** remove only the button and the client helper. The route stays as an owner-only door that nothing
    uses.
  - (b) **Remove:** take out the button, the helper, the route, the dead service method and the seeder's write paths.
    Keep the count filter that ignores legacy demo rows (`subscriptions.service.ts`, BUG-094), because existing
    businesses still hold them.
- **Decision: remove (b).**
  - D-157 (later than D-84) stops creating sample rows. The checklist shows the sample as static data.
  - D-388 keeps sample data in fixtures.
  - An unused owner door is attack surface with no user.

### FU-L-033 and FU-L-053 (a) (P1): reader-sight flags that default to full sight

- **Evidence.**
  - `getGenomeIntelligence(businessId, options = {})` sets `readsRevenue = options.readsRevenue !== false`
    (`key-cortex-genome-bridge.service.ts:153-157`).
  - Five callers leave the option out, and **four of the five are dead code**:
    - `getGenomeStage` (`key-cortex-consciousness.service.ts:1802-1810`) is reached only from
      `getConsciousnessSnapshot` (`:1121`), and that has **no caller**.
    - `syncWithGenome` (`key-cortex-evolution.service.ts:811`, call at `:878`), `adaptFromGenome` (`:1476`, call at
      `:1489`) and `getGenomeLearningReport` (`:1088`, the "evolution report", call at `:1132`) have **no caller** in
      `apps/server`. `KeyCortexEvolutionService` is injected only into `key-cortex.controller.ts:1644`, which calls only
      `explainDecision`, and none of the three carries a `@Cron` or `@Interval`.
    - `getGenomeEnrichedContext` (`key-cortex-genome-context.service.ts:64-65`) is the **only live** omitting caller. It
      reads the business-level context, and each reader-facing consumer projects it at the edge:
      `genome-context.service.ts:155-156` and `:228` (`genomeContextForReader`), and
      `key-cortex-query-pipeline.service.ts:336-341` and `:1213-1217`.
    - A sixth call, `enrichContextWithGenome` (bridge `:646`), passes its own options through.
  - So no member is served revenue through these today. The hazard is the next caller, and four of the five calls go
    through `(this.genomeBridgeService as any)`, so a type change would not reach them.
  - FU-L-053 (a) is the same shape: `getSalesReps(businessId, options?)` sets
    `includeRevenue = options?.includeRevenue !== false` (`sales-team.service.ts:41-42`). The only caller passes it
    (`conversion.controller.ts:76-77`).
  - **Class measured (prototype rule F):** 16 server sites in 11 files default a reader's money sight to open, with
    `!== false` or `= true` on `readsRevenue`, `includeRevenue` or `withMoney`:
    - `blueprint.service.ts:443`
    - `business-command-center.service.ts:1145, 1193`
    - `command-center-key-genome-bridge.service.ts:40`
    - `genome-chat.service.ts:70, 211, 380, 412`
    - `key-genome-governance.service.ts:76`
    - `sales-team.service.ts:42`
    - `contact-insight.service.ts:506, 850`
    - `crm-stats.service.ts:966, 1201`
    - `key-cortex-genome-bridge.service.ts:157`
    - `relationship-health.service.ts:57`

    The web hits of the same pattern (`showPrices ?? true` on the storefront) are store display settings, not reader
    sight.
  - GRD-03 and GRD-04 are unit specs on mocks. The real-DB suite `test/key-genome-finance-scope.integration.test.ts`
    (GFS-01 to GFS-22) covers the REST routes and the organ tools, not the bridge's reader path.
- **Root cause.** These projectors were written as "full sight unless told otherwise", so that existing callers kept
  working, and nothing requires a caller to decide. `as any` removes the last check that could.
- **Prior art.**
  - Inside: the projectors `blueprintForReader`, `genomeContextForReader` and `readsRevenueFor`, and RND-A's planned
    `MONEY_PROJECTORS` registry (RND-A packet 7).
  - Outside: OWASP Authorization Cheat Sheet, "deny by default":
    <https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html>; Saltzer and Schroeder's
    fail-safe defaults: <https://web.mit.edu/Saltzer/www/publications/protection/>.
- **Options.**
  - (a) Flip each default to closed. One-line changes, but a business-level caller then silently loses data.
  - (b) Make the flag **required**, with no default, so every caller states its sight. Business-level callers pass
    `{ readsRevenue: true }` and say why. Remove the `as any` casts so the compiler enforces it.
- **Decision: finish with (b).** Delete the four dead callers (`getConsciousnessSnapshot` with `getGenomeStage`, and
  `syncWithGenome`, `adaptFromGenome` and `getGenomeLearningReport`) instead of annotating them. Most of the `as any`
  casts go with them.

### FU-L-034 (P2): the self-model for a platform admin who is not a member

- **Evidence.**
  - `GET cortex/context` is guarded by `CortexBusinessOwnerGuard` (owner or platform SUPER_ADMIN, D-129). It always
    builds `selfModel` (`key-cortex.controller.ts:2639-2667`).
  - The real-DB test at `test/key-cortex-self-model.integration.test.ts:514-525` asserts that a SUPER_ADMIN with no
    membership receives it.
- **Rulings.**
  - D-189 (`keyself`): KEY's knowledge of its own setup is "Owner-only, inside KEY's context".
  - D-46: a non-member SUPER_ADMIN does not act as the owner (cited at `onboarding-concierge.controller.ts:56`).
  - D-384 (1): a platform admin does not silently bypass owner checks.
  - D-129 still admits the platform admin to the rest of the context. Only the self-model section is owner-only.
- **Root cause.** The packet's test encoded the D-129 rule (route access) for a field that D-189 rules separately.
- **Decision: finish.** No owner question: D-189 is explicit and later than D-129. The test at :514 is corrected,
  which tightens it, and the correction is recorded with D-189 as its authority (D-378: no weakening).

### FU-L-037 (P2) and FU-L-038 (P2): browser legs that were never written, and the 31 that never run

- **Evidence.**
  - W11-QUERY-DTO-COERCION names `e2e/sweep-data-inbox.spec.ts`, and SWP-QUERY-CORS-HEADERS names
    `e2e/sweep-public-events.spec.ts`. Neither exists, and 41 other sweep specs do.
  - Of the 41 `apps/web/e2e/sweep-*.spec.ts` files, 10 run in `ci-cd.yml`'s `e2e-mocked` job (`ci-cd.yml:657-666`).
    Of the other 31, 30 are accounted for in `scripts/ci/playwright-spec-exemptions.json` under category `live-sweep`
    ("requiring running backend + Postgres"), and 1 (`sweep-undo-toast-signout`) under `toast-overlap-followup`. The 31
    `live-sweep` entries are those 30 sweep specs plus `live-journey.spec.ts`. No CI job runs them: neither
    `e2e-mocked` nor `e2e-live.yml`'s journeys include them. A CORS preflight needs the real server, so a mocked spec
    could not carry FU-L-038.
  - **17 done packets name one of these never-run specs as their browser proof:** SWP-LAYERS, SWP-PROFILE-TEAMSIZE,
    SWP-KEY-CHAT-WEB, MOUNT-QUOTES, SWP-INV-MATH, SWP-INV-FORM-UX, SWP-CONTACT-QUICKADD, SWP-INV-LIST,
    SWP-REMOVED-MEMBER-NOTICE, SWP-INV-DETAIL, SWP-INV-REFUND-UI, EXPENSES-HUB-1, EXPENSES-HUB-2, SWP-INV-MONEY-TOTALS,
    SWP-CONTACT-DETAIL, SWP-TEAM-WEB and SWP-FIN-WEB-CRASHES.
  - Data Inbox is not hidden: `nav-config.ts:324` (More, KEY), `command-center/page.tsx:88` and `commerce/page.tsx:106`.
    The More entry sits in the KEY section, which `sectionsForKey` (V1-KEY-OFF-NAV) drops while KEY is off or unknown,
    so with KEY off Data Inbox is reachable only through the two quick launchers. It is reachable either way.
  - The match of the 17 is a plan-text match: it shows that each packet names the spec, not that the spec is its only
    browser proof. Some may also have journey steps.
  - The public events preflight is used by the public pages: `X-Visitor-Id` is set by `app/_lib/presence-sdk.ts:201`
    and `lib/client.ts:5765`.
- **Root cause.**
  - The sweep specs were written to reproduce bugs by hand against a live stack.
  - The Playwright census (P287) made each spec account for itself, and these were accounted for as exempt rather than
    run.
  - A definition of done that names a spec is then met by the file existing, not by the spec running, which is the
    false green D-392 rule (5) forbids.
- **Options.**
  - (a) Write both specs as named. They become two more `live-sweep` exemptions, and nothing runs them.
  - (b) Carry each browser leg in a journey step, since `e2e-live.yml` runs journeys automatically, and record the
    deviation.
  - (c) Make the live sweeps run: a second automatic, AI-off job in `e2e-live.yml` against the same stack, or a move
    under `journeys/`. Then write the two specs as named.
- **Decision.**
  - (c) as packet 12 (LIVE-SWEEPS-RUN). It gives the 17 packets the browser proof they claim, and any sweep that fails
    sends its packet back to in-progress.
  - FU-L-038 then writes `sweep-public-events.spec.ts` as named (packet 13).
  - FU-L-037 waits for NAV-B-HIDE. If Data Inbox stays visible, the spec is written as named. If NAV-B-HIDE hides it,
    the check is recorded MOOT with that packet as the reason. NAV-B-HIDE is todo, its scope waits on a production
    usage count, and it does not name Data Inbox, so the wait could be long. An option for the coordinator: write
    `sweep-data-inbox.spec.ts` under packet 12 now, and record it MOOT later if NAV-B-HIDE hides the screen.

### FU-L-039 (P2): the engineering console with no screen

- **Evidence.**
  - `AdminOpsConsoleController` serves `GET api/admin/ops/console` behind `AuthGuard` and `AdminGuard`, with
    `Cache-Control: no-store` (`admin-ops-console.controller.ts:12-24`).
  - No file in `apps/web/src` references `admin/ops`, `ops-console` or `opsConsole`. The admin area (`app/admin/`) has
    pages for AI usage, analytics, businesses, events, feature flags, system and users, but no console.
  - Commit `6ea235c0f` is titled "server half". The packet was counted done.
- **Decision: finish (D-237).**
  - A read-only admin page, with explicit stale and unavailable states.
  - A test that no credential reaches the client bundle.
  - The page goes behind the separate admin sign-in (D-290/D-291).

### FU-L-040 (P1): web owed figures that leave out part-credited invoices

- **Evidence.**
  - `OWED_STATUSES` is PENDING, SENT, OVERDUE and PARTIALLY_PAID (`lib/commerce-status.ts:25-30`). Its comment still
    says list rows "carry no credit-note rows".
  - CH-33 (`collections-health.test.tsx:598-610`) asserts web equals the server list less PARTIALLY_CREDITED.
  - The server half is on main: list and detail serve a credit-aware `remaining` (commits `086193a0`, `b49cd36f`).
  - Effect: a 500 invoice credited by 100 owes 400 on the server and 0 on the Payments tab, the cash-flow card and the
    Sales hero.
- **Decision: finish** under the packet's own definition of done (D-256).

### FU-L-051 (P2): the attachment chip and the real-DB proof

- **Evidence.**
  - The server persists the fenced extraction apart from the member's text (`flow-orchestrator.service.ts:198-203`).
  - On read, it moves legacy inline text into `attachmentContext` and fences it (`:2570-2593`).
  - The web maps only `m.attachments` when it reloads a session (`use-key-chat-actions.ts:201`), and nothing reads
    `attachmentContext`. A reopened chat therefore shows no sign that the member attached anything.
  - The named `test/attachment-persist-separate.integration.test.ts` is absent. The proof is the mocked unit spec
    `modules/ai/attachment-persist-separate.spec.ts`.
- **Decision: finish** (D-261).

### FU-L-052 (P2): negative controls for the eval harness

- **Evidence.**
  - RR-EVAL-HARNESS-NO-VACUOUS's definition of done asks that `proof-mutation.mjs` report both new negative controls
    killed. `scripts/agent-control/negative-controls.yaml` has 323 entries, and none mentions the eval harness.
  - Every entry mutates the control plane (most target `scripts/agent-control/*`; about 40 target `.github/workflows`,
    4 `.agent-control` and 3 `docs`); none mutates `apps/`.
  - The manifest runs in `agent-control-worker-proof.yml` on four Windows shards. Each restores a defect in one
    throwaway `git worktree` (`proof-mutation.mjs:15-20`) that has no workspace install, so a server `vitest` proof
    command has no `node_modules` there.
  - RR-KEY-FAKE-MODEL-TRAJECTORY (todo) names the same manifest.
- **Root cause.** The definition of done named a mechanism built for the control plane without checking that it can run
  a server proof.
- **Options.**
  - (a) Put two entries in the Windows manifest. They would fail for want of an install, or slow every shard.
  - (b) A server negative-controls manifest, run by the same runner in a job that has the workspace installed. This
    needs a spike: the worktree must resolve the server's dependencies, for example by linking the install.
  - (c) Record a one-off mutation run as evidence. That is no guard.
- **Decision.** Spike (b) first, as packet 11. If the runner cannot run a server proof, packet 11 falls back to (c) and
  the definition-of-done change goes to the owner. That fallback, and only it, would be an owner question.

### FU-L-053 (b, c, d) (P1): a guard with no data, rulings that are not on record, and suite edits nobody reviewed

- **(b) The lifecycle guard is dormant.**
  - `model-lifecycle-catalog.ts:13` says every entry starts `unverified` "pending owner ruling OQ-3", and all 13 are
    (`:53-71`). The guard therefore refuses nothing.
  - The research index recorded OQ-3 with a recommendation (`research-recommendations/README.md`, OQ-3). D-394 ruled
    every open question that carried a recommendation, but its list (WORK-LEDGER `owner_queue`, 67 entries) does not
    include OQ-3. The index's own questions OQ-1 to OQ-9 (`research-recommendations/README.md:252-262`) are not in the
    ledger at all. OQ-3, OQ-6, OQ-7, OQ-8 and OQ-9 carry recommendations; OQ-1, 2, 4 and 5 are production facts.
  - P441 (KEY model refresh, server lane, returned) works on the same seam.
  - This is a missing decision, so it goes to section 10.
- **(c) D-322 to D-324 are missing from the record.**
  - BUILD-MAP goes from D-321 to D-325. D-325's own text says "numbered D-325 to D-327 because the server lane recorded
    its own D-322 to D-324 from the same owner message, #273 7239023024".
  - That comment holds D-322 (KEY-05 amended in place), D-323 (the narrow Release 0 AMEND of
    `public-payment-intent.integration.test.ts`, no case or assertion changed) and D-324 (P266 moved to follow-on).
    Commit `0b8fc87ab` cites D-323.
  - Fix: record them in BUILD-MAP, citing the comment.
- **(d) Suite edits with no recorded review.** Read from the diffs, not run. Each commit's test files were compared
  with the manifests in `scripts/proof-admission/`:
  - `09d29c4d6` (RR-LEGACY-FALLBACK-REMOVE) edits **four** suites that Release 0 binds:
    - `job-role-tool-families.spec.ts`: five reasoned exemptions and `command_create_item`, plus
      `EXTRA_SCOPED_GOVERNED_TOOLS`, which puts those five tools under a gate;
    - `job-role-policy.service.spec.ts`;
    - `key-cortex/__tests__/key-cortex-query-pipeline.service.spec.ts`;
    - `test/ops-scope-command-procurement.integration.test.ts`.

    The diffs read as additive (expected-list expansions and one `command_create_item: 'write'` entry). But the
    packet's own `r0_impact` said `job-role-tool-families.spec.ts` would "stay green unchanged", and none of the four
    edits is recorded as a reviewed amendment.
  - `24ba3109c` (RR-DISPATCH-NO-BLIND-RETRY) edits **no suite a manifest binds**, so "Release 0" is the wrong label
    for it. It changes DS-02, DS-03 and DS-07 in `flow-orchestrator-dispatch-status.spec.ts`, three counts in
    `key-plan-authority.integration.test.ts`, and `action-dispatcher.service.spec.ts` (93 lines). Each old retry
    assertion is kept for a READ tool and replaced, for a WRITE tool, by a stricter one: one attempt, and an
    `OUTCOME_UNKNOWN:` error. Circuit counting is unchanged. That is a behaviour change the packet intended, not a weaker
    test. But its `r0_impact` KEEP ("key-plan-authority ... re-run unchanged") was not met, and the definition of done
    said DS-02 to DS-06 "stay unchanged". Neither deviation is recorded. Whether the `action-001-negative-controls.json`
    find strings in `action-dispatcher.service.ts` stayed byte-identical, as that `r0_impact` required, is not checked
    here; packet 1's reviewer checks it.
  - Both go into `V1-VERIFICATION.json` as reviewed deviations. Neither needs a code change.

### FU-L-058 (P2): MOUNT-QUOTES leftovers

- **Evidence.**
  - Seven bare `?tab=pipeline` links remain. Only one is mounted: `commerce-hub.tsx:71` ("Invoices & Pipeline"). It is
    rendered by `commerce-overview-tab.tsx:465`, which `commerce/page.tsx:493` shows on the snapshot tab.
  - The other six are in components nothing imports: `money-cash-hero.tsx:65, :79` (the "Invoice" buttons OQ-STATE-28
    names), `money-flow-bar.tsx:58, :68`, `pipeline-preview.tsx:61` and `money-action-cards.tsx:130`.
  - All eight files in `app/app/money/components/` are imported by nothing, not even a test, on main. `money/page.tsx`
    is a `HubIndex` (NAV-A2).
  - **`money-action-cards.tsx` is imported by nothing on main and at the wave M202 head (`6d04a0751`).** M202 (PR #409)
    edits it (+18 lines) and adds `money-action-cards-reminders.test.tsx`, which becomes that file's only importer. M202
    also edits `invoices-panel.tsx`, which no route reaches. That edit and that test prove nothing a user can reach
    (D-331 (3)).
  - `finance-pipeline.tsx` is imported by nothing but test mocks (`commerce-no-pipeline-tab.test.tsx:92`,
    `gmail-connect-confirm.test.tsx:69`, `quotes-panel-mounted.test.tsx:142`).
  - `payment-record-modal.tsx` exports the unmounted `PaymentRecordModal` (`:125`, imported only by
    `finance-pipeline.tsx:24`). It also exports `newPaymentAttemptKey`, `newPaymentAttempt` and `attemptIdempotencyKey`
    (`:46-104`), which six files import. **Four of them are live:** `invoices/[id]/page.tsx:68`,
    `invoices/new/page.tsx:33`, `quotes-panel.tsx:83` and `revenue-composer.tsx:9`. **Two are not:**
    `invoices-panel.tsx:75` is imported only by `commerce/billing/billing-panel.tsx`, which nothing imports, because
    `commerce/billing/page.tsx` redirects to `/app/settings/billing`; and `use-pipeline-actions.ts:23` is imported only by
    `invoices-panel.tsx` and `finance-pipeline.tsx`, both unreachable.
  - **Prior art this record first missed.** `balance-arithmetic.spec.ts:509-514` (`UNREACHABLE_WRITE_SET_WEB`, BA-07)
    already records `invoices-panel.tsx` as unreachable, through a `routeReachableWebFiles()` walker registered in
    `ledger-sizes.mjs` as `commerce.balance_unreachable_web` (shrink). It is the web reachability walker every record
    here reuses (packet 15a).
- **Root cause.** Unmounting a screen (NAV-A2, MOUNT-QUOTES) removed the route and left the component tree and its
  outbound links in place, and nothing reports a component that nothing imports. This is the converse of
  `nav-reachability.spec.ts`, which reports pages that have no door.
- **Decision.**
  - Repoint the one live link to `/app/commerce/invoices` (packet 9, XS).
  - Everything else goes to the one dead-code deletion packet, RND-B packet 4 (DEAD-FAKE-SUCCESS-DELETE), after wave
    M202 merges: the payment-attempt helpers move to `lib/finance/payment-attempt.ts` (four live importers updated);
    `FinancePipeline`, the `PaymentRecordModal` component, `billing-panel.tsx`, `invoices-panel.tsx`,
    `use-pipeline-actions.ts`, all of `money/components/*` and their six links, and the tests of those files are
    removed; BA-07's `UNREACHABLE_WRITE_SET_WEB` shrinks in the same PR. This record plans no deletion of its own, and
    neither does RND-A packet 12.

### FU-L-078 (P1): the eight compacted packets and the five dependency ids

- **Evidence.** For each packet, the write set's other half on main:

  | Packet | Compacted commits touched | Other half on main | Verdict to record |
  |---|---|---|---|
  | SWP-KEY-SHELL-SMOKE | web | `test/identity-me-key-disabled.integration.test.ts` (`c27ae257c`, P89) | VERIFIED (server half under P89) |
  | SWP-INV-DETAIL | web | `test/invoice-sent-at.integration.test.ts` (`6af256c17`, P45) | VERIFIED |
  | EXPENSES-HUB-1 | web | `test/bill-pay-account.integration.test.ts` (`d354fc598`, P103) | VERIFIED |
  | SWP-SERVICE-DEPOSIT | web | `test/service-deposit-settings.integration.test.ts` (`a143cc9fa`, P69) | VERIFIED |
  | SWP-FIN-OVERVIEW-TRUTH | web | `test/finance-overview-truth.integration.test.ts` (`c71a0e04c`, P70) | VERIFIED |
  | SWP-FIN-CASH-SOURCES | web | `0b544c38b` RED CP-32 to CP-34, `519a26545` fix (P72) | VERIFIED |
  | WEDGE-WA-INBOUND-CAPTURE | web | `test/wa-inbound-capture.integration.test.ts` (`d8d3dcd9c`, P46) | VERIFIED |
  | FU-LEDGER-ZONED-FROM | server | **web half missing.** `finance/ledger/page.tsx:208-211` formats dates with `formatDateSafe`, which is `toLocaleDateString` with no `timeZone` (`lib/date-safe.ts:36-43`), so dates show in the viewer's zone. The definition of done says "dates in business zone" | PARTIAL |

  The VERIFIED rows rest on the presence and titles of the server-half tests and commits. The phase 1 reviewer reads
  each definition of done against them before recording.
- **The five ids.**
  - V1-AR-ACCESS-1, V1-AR-ACCESS-2a and V1-AR-ACCESS-2b (M165, M175, M177), V1-KEY-OFF-NAV (`ab509b353`) and
    V1-FU-DEPLOY-ON-APPROVAL (`6039aa0cb`) are merged on main, but they are wave or board ids, not ids in either plan.
  - `next.mjs` (`:111-116`) treats them as unknown. `NEXT.json` lists 16 firm packets as unresolvable. Two of them
    (H1-BETA-AI-OFF-PROOF and H1-BETA-ROLLBACK-RUNBOOK) are held only by these ids, and H1-S1-GATE holds three of them
    among its 16 unknown ids.
- **Root cause.** The two lanes name the same work differently: board P-numbers and wave ids against plan ids. Nothing
  maps one to the other, so a half built under a P-number looks unbuilt, and a dependency on a wave id never resolves.
- **Decision: record**, plus one small web packet for the ledger dates. The ledger page reuses the existing
  `businessTimeZone` and `formatDate` from `app/app/expenses/components/expense-utils.ts:72-84, :220`.

## 4. Root cause (common)

1. **Done is counted from commits, not from the artifacts the definition of done names.**
   - `status.mjs` counts a packet done when a fix commit names it, either in the compacted form or by subject.
   - D-392 rule (1) added the one-side check, but it does not re-derive compacted packets (FU-L-078).
   - Nothing checks that each test, browser spec or registry entry a definition of done names exists and runs:
     FU-L-037, FU-L-038, FU-L-051, FU-L-052.
2. **Recorded verdicts do not reach the count.** Phase 1 checks are recorded in `V1-VERIFICATION.json` on the docs
   branch. `status.mjs` reads that file at `origin/main`, where it is absent, and a missing file silently reads as "no
   checks", so a status written from `origin/main` on the docs branch still counts the five PARTIAL packets as done
   (section 1). PR #408 and landing the docs branch (D-347) fix it once. A warning and a write refusal in `status.mjs`
   stop it recurring.
3. **The halves of one capability are built by different lanes under different ids.** The server lane ships a half
   under a board P-number, the web half waits in another packet, and no alias joins them (FU-L-078, FU-L-039,
   FU-L-040, FU-L-051).
4. **Nothing measures doors in either direction.**
   - `nav-reachability.spec.ts` checks one direction only: pages against nav entries.
   - Nothing lists server routes with no caller (FU-L-039), web helpers or doors a ruling retired (FU-L-030; RND-D's
     dead `createCheckout`), components nothing mounts (FU-L-058), or client paths no route serves (six on main, two of
     them on live screens).
5. **Defaults fail open, and casts hide calls from the compiler** (FU-L-033, FU-L-053 a). A guard whose data was left
   for an owner question is counted done while it refuses nothing (FU-L-053 b).
6. **Browser specs are accounted for by exemption, not by running** (31 `live-sweep` entries, 30 of them sweep specs;
   17 done packets lean on them).
7. **Rulings live only in the control room** (D-322 to D-324), so a reviewer reading BUILD-MAP finds a commit citing a
   ruling that is not there.

## 5. Prior art inside the repo

- **Censuses with shrink-only ledgers.**
  - `nav-reachability.spec.ts` (pages with no nav door; the allowlist "is the backlog").
  - `newly-reachable-screens-mount.test.tsx` (every newly opened screen mounts).
  - `key-cortex-dead-routes-census.spec.ts` (P446: dead cortex handlers retired and pinned).
  - `inventory-reachability.spec.ts`.
  - `commerce/balance-arithmetic.spec.ts` (per-file `{count, why}` records, a scanner self-test, registered in
    `scripts/os/ledger-sizes.mjs` with direction `shrink`). Its BA-07 (`:476-514`) already has a web reachability
    walker, `routeReachableWebFiles()`, and a shrink-only `UNREACHABLE_WRITE_SET_WEB` that lists `invoices-panel.tsx`.
    It is the base of the one shared web reachability census (packet 15a). Today it follows a barrel as a whole file;
    the shared helper follows barrels name by name.
- **Route walkers.** `core/auth/public-surface.spec.ts` and `public-surface-ast.spec.ts` (TypeScript AST over every
  controller). RND-A packet 7 builds one shared route index (disk cache keyed by content hash, or `globalSetup`), and
  this record's door census reads that index.
- **Spec accounting.** `scripts/ci/playwright-spec-census.mjs` (every e2e spec gated, journey or exempt) and
  `playwright-spec-exemptions.json` (shrink-only).
- **Status machinery.** `scripts/agent-memory/lib.mjs`: `code-commit-one-side`, the `+verified`, `+partial` and `+moot`
  verdict tags, and `verificationErrors`. `next.mjs` already lists unresolvable dependency ids.
- **Helpers to reuse.**
  - `assertBareIdInvoiceOpen` and `isBareIdAccessOpen` (D-379).
  - `blueprintForReader` and `genomeContextForReader` (reader projection).
  - `businessTimeZone` and `formatDate` (`expense-utils.ts`).
  - `fenceUntrusted` and `ensureFencedAttachmentContext`.
- **Records.**
  - `V1-VERIFICATION.json` (verdicts).
  - RND-A packet 7, RND-B packets 1 and 4, RND-D 3.9 and 3.11 (HARNESS-REMOVAL web half, the same one-side class) and
    RND-E's contract-test point (no test between a web form and its server body).

## 6. Prior art outside the repo

- **Dead code and unused exports.** Knip finds unused files, exports and dependencies from a real module graph:
  <https://knip.dev>. The guard's web rules follow its model (entry points, then reachability), not a name grep. Name
  greps confuse local functions with exports, as the `toggleTrigger` collision showed.
- **Feature toggles and dormant code are inventory with a carrying cost.** Remove a toggle once it has done its job:
  <https://martinfowler.com/articles/feature-toggles.html>. The same applies to a guard left waiting for data: it should
  report "inactive", not pass.
- **Contract tests between consumer and provider.** A consumer-driven contract fails when a client calls a path or
  shape the provider does not serve: <https://docs.pact.io/>; <https://martinfowler.com/bliki/ContractTest.html>. Rule E
  (a client path with no route) is the cheapest form of this, and packet 16's REDs (a web unit test that checks the
  request path against the server route) are the per-door form.
- **Mutation testing.** A proof that survives its own defect is vacuous: <https://stryker-mutator.io/docs/>. The
  repository's `proof-mutation.mjs` applies the same idea.
- **Definition of done.** Work is done only when the increment meets every item of the definition of done:
  <https://scrumguides.org/scrum-guide.html>. Counting "done" from a commit while a named item is missing is the
  failure that guide warns against.
- **Fail-safe defaults.** Saltzer and Schroeder: <https://web.mit.edu/Saltzer/www/publications/protection/>; OWASP
  "deny by default": <https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html>.
- **Enumeration by response difference.** CWE-204: <https://cwe.mitre.org/data/definitions/204.html>.
- **Pool sizing and probes.** <https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing>;
  <https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/>.
- **Formatting dates in a zone.** `Intl.DateTimeFormat`'s `timeZone` option:
  <https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/DateTimeFormat/DateTimeFormat>.

## 7. Options

**A. Fix each gap by hand, with no guard.**
- **Cost:** about 12 packets, mostly XS or S.
- **Risk:** the class comes back. Five of the 14 follow-ups are themselves leftovers of earlier "done" packets.

**B. Fix each gap, and add one wide census as a hard gate at once.**
- **What it involves:** routes with no caller, dead exports and unimported files, all failing CI.
- **Risk:** the precise counts are not known. Routes with no caller are 199 or 609 depending on the matching rule,
  because many legitimate routes are called by KEY tools, webhooks, the public API or admin scripts, not by the web. A
  noisy gate gets disabled: `nav-reachability.spec.ts` records exactly this lesson when it explains why its rule is
  binary.

**C. Fix each gap, and add a two-tier guard.**
- **Hard rules, zero tolerated,** where the check is precise:
  - artifacts a done packet's definition of done names;
  - reader-sight flags with an open default;
  - verdicts read at the ref the status is generated for (a warning and a write refusal in `status.mjs`);
  - plan dependency ids that resolve.
- **A ratchet to zero** for client paths with no route: six on main, the two live ones fixed first (packet 16), the
  four dead ones removed by RND-B packet 4.
- **Shrink-only ratchets** where it is noisy: routes with no caller, client functions with no caller, and files
  nothing imports. Each is a per-file `{count, why}` with reason classes, registered in `scripts/os/ledger-sizes.mjs`.
  The route rule reads RND-A's shared route index; the file rule is the shared web reachability helper lifted from
  BA-07.
- **Cost:** 17 packets (section 8: 1 to 16, with 15 split in two), most of them S.
- **Risk:** low. The ratchets fail only on growth.

## 8. Recommendation

**Option C.** Ordered packets:

| # | Id | Lane | Size | Follow-ups | RED (fails on main) | GREEN | Rulings |
|---|---|---|---|---|---|---|---|
| 1 | `HB-PLAN-TRUTH` | docs + gate | S | FU-L-078, FU-L-053 (c, d) | (a) A `scripts/agent-memory/tests` case: `next.mjs` reports H1-BETA-AI-OFF-PROOF and H1-BETA-ROLLBACK-RUNBOOK as unresolvable, held by V1-KEY-OFF-NAV and V1-FU-DEPLOY-ON-APPROVAL, which are merged on main. (b) A planted fixture: a temporary git repo with a ref whose `V1-VERIFICATION.json` is absent (or differs) and a working tree whose file records a PARTIAL verdict; `status.mjs` writing from that ref gives no warning, writes the files, and counts the packet done. The fixture does not use the live 281 and 277, which move with every merge and will not hold after PR #408 | An alias map (plan field or file) for the 27 distinct unknown dependency ids (72 edges in `PROGRAMME-PLAN-001.json`): the five merged `V1-*` ids resolve as done with their merge commits, and each of the other 22 (stage ids, board P-numbers, IA-012, KEY-SEC-2/3) is resolved as done with evidence or listed as open. `status.mjs` (rule A4, in its write path): warns on stderr whenever the verification file is absent at the ref; refuses to write the committed files (not under `--stdout` or `--check`) when the working tree's `V1-VERIFICATION.json` or plan differs from the ref's, and names the fix (`--ref HEAD`, or land the docs branch, D-347); `--check` is unchanged, so CI on main is unaffected. V1-VERIFICATION records the eight compacted packets (7 VERIFIED with their server-half commits, FU-LEDGER-ZONED-FROM PARTIAL) and the suite edits of `09d29c4d6` (four Release 0-bound suites) and `24ba3109c` (unmet `r0_impact` KEEP) as reviewed deviations. D-322 to D-324 enter BUILD-MAP citing #273 7239023024. Size S, not XS: the alias triage of 27 ids, the `status.mjs` change, ten verification records and three rulings. Release 0: none | D-347, D-378, D-391, D-392 |
| 2 | `HB-DOD-ARTIFACT-CENSUS` | gate | S | the class (FU-L-037, -038, -051, -052) | Scanner self-test: a planted done packet that names a missing test fails. The census on main fails and lists W11-QUERY-DTO-COERCION and SWP-QUERY-CORS-HEADERS (real gaps), FU-C4-CMDK-SEARCH (its test landed as `command-palette-open.test.tsx`), SWP-BOOKING-PAYMENT-GATE (carried by FU-BOOKING-PAGE-PAYMENT-METHOD under D-245) and RR-TOOL-EFFECT-METADATA (names `key-safe-mode.spec.ts` as a suite to keep green; that suite is not on main yet, P444). Rule A2 fails RR-EVAL-HARNESS-NO-VACUOUS (registry entries named, none found) | For every packet counted done, each test, spec or registry entry named in `files` or `definition_of_done` resolves on main: a bare `e2e/x` name may resolve anywhere under `apps/web/e2e/`, and a glob must match at least one file. Otherwise the packet carries a recorded deviation in V1-VERIFICATION (`carried_by`, `renamed_to`, `keep_green_pending`), or it is in progress. Rule A3 reports a named spec that only a `live-sweep` exemption accounts for (17 today) until packet 12 lands, then fails on it. Runs in CI with the agent-memory specs | D-378, D-392 |
| 3 | `SIGHT-FLAG-REQUIRED` | server | S | FU-L-033, FU-L-053 (a) | Type tests (the RED): `// @ts-expect-error` on `getSalesReps(biz)` and on `getGenomeIntelligence(biz)`, each with no options. On main both calls compile, so each directive is unused and `tsc` fails; after the fix the calls are errors and the directives hold, so the RED still compiles. Real-DB integration: through the bridge's reader path, a member with revenue none gets no finance DNA, stage or opportunities, which is GRD-03 and GRD-04 on Postgres. Main has unit proof only (the gap is proof level, not behaviour) | The reader-sight flag is required at all 16 sites (rule F counts 0 in `apps/server/src`). Business-level callers pass `{ readsRevenue: true }` with a one-line reason. As defence in depth, the runtime default is closed: a unit case calling through an untyped boundary (`(svc as unknown as Loose).getSalesReps(biz)`) gets no revenue field; it compiles both before and after. The four dead callers are deleted, not annotated: `getConsciousnessSnapshot` with `getGenomeStage`, and `syncWithGenome`, `adaptFromGenome` and `getGenomeLearningReport`. The remaining `as any` casts on the genome bridge are removed | D-100, D-128, D-234, D-388 |
| 4 | `TOF-SELF-MODEL-OWNER-ONLY` | server | XS | FU-L-034 | Real-DB: a platform SUPER_ADMIN with no membership calls `GET cortex/context` and gets 200 with the context but no `selfModel` (main: present; the case at `:514` asserts it) | `selfModel` is built only for a caller with an OWNER membership. A SUPER_ADMIN who is the owner by membership still gets it, and the rest of the context is unchanged (D-129). The correction of `:514` is recorded with D-189 as its authority | D-46, D-129, D-189, D-384 (1) |
| 5 | `PUBLIC-ID-ANSWER-UNIFORM` | server | S | FU-L-014 | Real-HTTP, table-driven over every anonymous-reachable handler that takes a record id (from the public-surface walker): an existing record the caller may not open and an unknown id give the same status and the same body, and nothing is written. It fails on main for the two routes in the private brief | Both answer the unknown-id answer. A new public id-taking handler fails the table until it is added. Sequence after RND-D 3.9 (CHECKOUT-BY-ID-HARDENING) and RND-A packet 8 (FU-BARE-ID-INVOICE-LIVE), whose write sets overlap; merge into 3.9 if the brief shows the same files | D-24, D-379, D-382 |
| 6 | `DEMO-SEED-DOOR-REMOVE` | both | S | FU-L-030 | Web unit: the `payments-storefront-contacts` card for a business with no contact renders no "Seed sample contact" control (main: rendered). Real-DB: POST `.../seed-demo` as the owner gets 404 and writes nothing (main: writes a contact and a `DEMO-` invoice) | Button, client helper, route, the dead `OnboardingConciergeService.seedDemoData` and the seeder's write paths removed. `demo-seed-owner.integration.test.ts` and the controller spec cases replaced by the 404 case; `demo-data-seeder.service.spec.ts` is replaced to match. The legacy demo-row count filter stays. **Release 0 contact:** `onboarding-concierge.service.spec.ts` is bound by `release0-edited-suites.json` (every passing case required); it mocks `DemoDataSeederService` and asserts `demoSeeder.seedDemoData` is not called in at least 7 cases. Default **KEEP**: the `DemoDataSeederService` class and its `seedDemoData` signature stay (no caller is left, and no write path), so that suite is untouched and stays green. Deleting the class instead is an **AMEND** of a Release 0 suite, which needs recorded authority (as D-323 did) before the packet starts. The packet's `r0_impact` states which | D-84, D-157, D-388; D-323 (precedent, only if AMEND) |
| 7 | `CREDIT-AWARE-OWED-WEB` | web | S | FU-L-040 | Web unit: a 500 invoice PARTIALLY_CREDITED by 100 (list row `remaining` 400) owes 400 on the Payments tab, the cash-flow card and the Sales hero (main: 0). CH-33 then asserts web equals the server list exactly (main: less PARTIALLY_CREDITED) | `OWED_STATUSES` includes PARTIALLY_CREDITED, and owed sums read the server's `remaining`. The comment at `commerce-status.ts:19-23` is corrected | D-256 |
| 8 | `LEDGER-ZONED-DATES-WEB` | web | XS | FU-L-078 (FU-LEDGER-ZONED-FROM web half) | Web unit with the test zone at UTC: a ledger line at `2026-03-10T02:00:00Z` for a business in `America/Port_of_Spain` renders "Mar 9, 2026" (main: "Mar 10, 2026") | Dates use the business zone through the existing `businessTimeZone` and `formatDate`, lifted from `expense-utils.ts` into `lib/` with no behaviour change. FU-LEDGER-ZONED-FROM re-recorded VERIFIED | D-392 |
| 9 | `MOUNT-QUOTES-TIDY` | web | XS | FU-L-058 (the live link) | Web unit: the commerce hub's invoices entry links to `/app/commerce/invoices` (main: `?tab=pipeline`, which opens Quotes) | Link repointed and labelled "Invoices". Nothing else: the dead files (`FinancePipeline`, the `PaymentRecordModal` component, `money/components/*` and its six links, `billing-panel.tsx`, `invoices-panel.tsx`, `use-pipeline-actions.ts`), the helper move to `lib/finance/payment-attempt.ts` (four live importers) and the three `vi.mock` lines naming `finance-pipeline` go to RND-B packet 4, the one deletion packet | D-392, D-394 (OQ-STATE-28, -30) |
| 10 | `ATTACHMENT-CHIP-AND-DB-PROOF` | both | S | FU-L-051 | Web unit: reopening a session whose member turn has `attachmentContext` shows the member's text and one attachment chip, and never the fenced text (main: no chip; nothing reads the field). Real-DB: the named `test/attachment-persist-separate.integration.test.ts` (absent on main) shows a turn with an attachment stored as text plus `attachmentContext`, and a legacy inline row replayed fenced | As the packet's definition of done. The chip shows name and type only | D-261 |
| 11 | `EVAL-HARNESS-NEGATIVE-CONTROLS` | gate | XS (spike) | FU-L-052 | A run of `proof-mutation.mjs` with a server manifest holding the two eval-harness controls reports both killed. On main the manifest does not exist, and artifact rule A2 fails | A server negative-controls manifest, run in a job that has the workspace installed (the spike proves the worktree resolves server dependencies). RR-KEY-FAKE-MODEL-TRAJECTORY uses the same manifest. If the spike fails, a recorded one-off run is the evidence, and the definition-of-done change goes to the owner | D-378, D-392 |
| 12 | `LIVE-SWEEPS-RUN` | gate | M | the class (17 done packets); unblocks 13. After RND-D G1 and G2 (JOURNEY-STEP-CENSUS, E2E-LIVE-VISIBLE) | Rule A3 of packet 2 fails on the 17 named specs that only a `live-sweep` exemption accounts for | `e2e-live.yml` runs the live-sweep specs automatically, AI off, against its existing stack (a second job, or the specs moved under `journeys/`). The `live-sweep` exemption category is emptied and removed. A sweep that fails sends its packet to in-progress, with a recorded check (no fake green). The Playwright census contract (`playwright-spec-census*.spec.mjs`) is updated, and the new live-sweep steps join G1's step census. RND-D G1 and G2 edit the same workflow and census, so this packet runs after both. Size M is optimistic: 30 hand-written repro specs against a fresh stack will need fixture work, and some will fail and reopen done packets; that outcome is correct, and the plan leaves room for it | D-378, D-392 (5) |
| 13 | `PUBLIC-EVENTS-SWEEP` | web | XS | FU-L-038 | Artifact rule A1 lists SWP-QUERY-CORS-HEADERS. The new spec's preflight case fails against the server at `fb9744d4^` (recorded RED), because the fix is already on main | `e2e/sweep-public-events.spec.ts` as named: a public page's presence call with `X-Visitor-Id` passes the preflight from an allowed origin, and an unlisted header is still refused. It runs in packet 12's job | D-392 |
| 14 | `OPS-CONSOLE-WEB` | web | M | FU-L-039 | Web unit: the admin console page renders each figure with its timestamp, plus a stale state and an unavailable state; a bundle test finds no credential (main: no page) | As the packet's definition of done, behind the admin sign-in | D-237, D-290, D-291 |
| 15a | `HB-DOOR-CENSUS-WEB` | gate | S to M | the class (FU-L-058; RND-D FU-L-019); the one web reachability census | Scanner self-tests: a planted client helper calling an unserved path fails rule E; a planted unimported file grows rule D; KeySuggestionCards reads dead (only a barrel names it) and `KeyChatPanel` live (reached through two barrels by name). On main rule E lists six unserved client paths | **Rule D is the one shared web reachability census** for RND-A, RND-B and RND-C: BA-07's `routeReachableWebFiles()` is lifted into a shared helper (no third walker) and extended to follow barrels name by name (`export { x } from`, `export *`, renamed exports), ignoring type-only imports. Entries are every Next special file (`page`, `layout`, `route`, `loading`, `error`, `not-found`, `template`, `default`, `global-error`, `middleware`, `instrumentation`, metadata images, `sitemap`, `robots`, `manifest`), dynamic `import()`, and the root files that import `src`. RND-B packet 1 imports the helper; if RND-B packet 1 is ready first, the lift is its first commit, to this specification. Rule C counts by symbol reference, including `export const x = async (...)` forms. Rule E is a ratchet to zero: a shrink-only list holds the four dead hits (`toggleTrigger`, `checkTaskEvidence`, `runSimulation`, `scoreSEO`, removed by RND-B packet 4) and the two live ones as `pending:16` until packet 16 lands. Rule E resolves `${API_BASE}`, `apiPost({ path })`, `fetchWithAuthRetry(...)` and prefix helpers (`finBase`), and handles `@Controller()` with method-level paths and files with two controllers. Rules C and D are per-file `{count, why}` records, shrink-only, registered in `ledger-sizes.mjs` with fail-closed kinds. A minimum number of files scanned is asserted. Independent of RND-A packet 7, so it lands early | D-388, D-392 |
| 15b | `HB-ROUTE-CALLER-CENSUS` | gate | M | the class (FU-L-030, -039) | Scanner self-test: a planted route with no caller grows its controller's record and fails | Rule B on RND-A packet 7's route index. Its matching rule is pinned before any baseline is taken: the whole-path rule, after resolving path-prefix helpers (`finBase`-style constants, `${API_BASE}`), written with its known blind spots in the spec header. Per-controller `{count, why}` records with a controller-level reason class (`key-tool`, `webhook`, `public-api`, `admin-script`, `pending:<packet>`), as `balance-arithmetic.spec.ts` does, not a per-route triage. Shrink-only, registered in `ledger-sizes.mjs`. After RND-A packet 7 | D-388, D-392 |
| 16 | `CLIENT-PATH-LIVE-DOORS` | web | S | the two live rule E doors | Web unit per door, mocked fetch, the request path checked against the server route's decorators: (a) cancelling on the approval detail page (`approvals/[id]/page.tsx:153`, `cancelApprovalRequest`, `approvals.ts:122-125`) sends the path the server serves (`approval.controller.ts:190`, `@Controller()`); main sends `/approvals/:id/cancel`, which no route serves. (b) Saving a workflow in Automations (`automations/components/flow-list.tsx:127`, `:139`, `updateCrossModuleWorkflow`, `client.ts:10451-10459`) sends `PATCH /api/flows/businesses/:b/cross-module-workflows/:key` (`flow.controller.ts:35`, `:90`); main sends `/flow/...`, so every save errors | Both client functions call the served route; the packet first confirms that the served approval route has the cancel meaning before repointing. Rule E's `pending:16` entries are removed. The approval page's success words, which ignore the answer today, are fixed by RND-B packet 5 (T1 class). The unreachable `projects/components/workflow-config.tsx` goes with RND-B packet 4 | D-392 |

**No new packet** for:
- **FU-L-027.** It is V1-FU-BLUEPRINT-POOL-CONTENTION, already claimed. Section 3 gives advisory RED and GREEN.
- **FU-L-037.** It waits on NAV-B-HIDE. If Data Inbox stays visible, the spec is written as named and runs under
  packet 12. If it is hidden, the check is recorded MOOT with NAV-B-HIDE as the reason.
- **FU-L-053 (b).** It waits on owner question 1 (D-394 and the research index's recommended questions) and is applied
  through P441.

**Ordering.**
- **First:** 1 and 2 correct the count and stop new false greens. They touch only docs and `scripts/agent-memory`.
  15a can land early too, because RND-B packet 1 reuses its web reachability helper.
- **The P1 product fixes:** 3, 5, 6, 7 and 16 (two live broken doors).
  - 3 and 4 can share a wave: different files, both server.
  - 4 rebases after IA-012 Packet A if that packet touches `key-cortex.controller.ts`.
  - 5 runs after RND-D 3.9 and RND-A packet 8.
  - 6 states KEEP or AMEND for its Release 0 contact before it starts.
- **Then** 8, 9, 10, 13 and 14 (P2, web).
  - 9 is only the live link; it no longer overlaps wave M202 or RND-B packet 4. Any packet that touches
    `quotes-panel.tsx`, `revenue-composer.tsx`, `invoices-panel.tsx`, `money-action-cards.tsx` or `customers-panel.tsx`
    runs after wave M202 (PR #409) merges.
  - 13 waits for 12.
- **Last:** 11 (spike), 12 and 15b. 12 waits for RND-D G1 and G2. 15b needs RND-A packet 7's route index.

**Proof levels.**
- Integration on Postgres for 3 (GRD-03/04), 4, 5, 6 (server half) and 10 (server half).
- Web unit for 6 (web half), 7, 8, 9, 10 (web half) and 14.
- Browser for 12 and 13.
- Web unit for 16.
- Script specs for 1, 2, 11, 15a and 15b.

**Turns green.** Records: five PARTIAL packets move out of the "done" count (honest, not new work). Journeys: none
directly; packet 12 may turn some red.

## 9. Guard, as measured on main

Four packets: `HB-DOD-ARTIFACT-CENSUS` (packet 2, the hard rules on the plan), `HB-PLAN-TRUTH` (packet 1, rule A4 in
`status.mjs`'s write path), and `HB-DOOR-CENSUS-WEB` and `HB-ROUTE-CALLER-CENSUS` (packets 15a and 15b, the code
rules). All skip `*.spec.*`, `*.test.*`, `__tests__`, `__mocks__`, `test/` and `e2e/` when they scan product code.
Each asserts a minimum number of files scanned and fails when an input is missing, so a broken walker never reads as
zero hits (the rule in `ledger-sizes.mjs`'s header). Each has a self-test that plants a defect.

| Rule | Check | Fails when | On main (prototype) |
|---|---|---|---|
| A1 | Each test or spec file named in a done packet's `files` or definition of done resolves on main | an unresolved name with no recorded deviation | 693 names in 281 done packets; 7 unresolved. Of those, 2 are real (W11-QUERY-DTO-COERCION, SWP-QUERY-CORS-HEADERS), 1 is an unrecorded rename (FU-C4-CMDK-SEARCH), 1 is carried by D-245 (SWP-BOOKING-PAYMENT-GATE), 1 names a suite to keep green that is not on main yet (RR-TOOL-EFFECT-METADATA), and 2 are resolver cases (an `e2e/` name living under `journeys/`; a `*-plain-status` glob) |
| A2 | A registry a definition of done names with a count of entries (`negative-controls.yaml (two entries)`) holds that many entries citing the packet | fewer | 1 (RR-EVAL-HARNESS-NO-VACUOUS); RR-KEY-FAKE-MODEL-TRAJECTORY is next (todo) |
| A3 | A named browser spec is run by a CI job, not only exempted | reported until packet 12, then a failure | 17 done packets; 31 `live-sweep` exemptions (30 sweep specs plus `live-journey.spec.ts`) |
| A4 | The verification file at the ref equals the working tree's when the committed status is written. Not a CI check (on main the ref and the tree are the same file, so it could never fail there): a stderr warning when the file is absent at the ref, and a write refusal in `status.mjs` (packet 1) | `status.mjs` refuses to write | Differs today on the docs branch: 5 packets counted done that are recorded PARTIAL, plus CATALOG-1 and DECIMALS-SERVER moving (281 against 277 done) |
| A5 | Every `depends_on` id in either plan resolves (a plan id or an alias with merge evidence) | an unknown id | 72 unknown dependency edges in `PROGRAMME-PLAN-001.json` (of 1,028), naming **27 distinct ids**; 0 in the recut plan. `next.mjs` holds 16 firm todo packets on them. 5 of the 27 are merged `V1-*` ids. The other 22 (stage ids S1-* to S4-*, board P-numbers P251, P358, P384, P418, P444 and P446, IA-012, KEY-SEC-2/3) each need a decision in packet 1: resolve as done with evidence, or list as open |
| B | Server routes with no web caller, per controller `{count, why}` | a controller's count grows, or a new controller appears | 2,261 routes in 178 controllers. 199 have no caller when a route may match the tail of a web path; 609 when only a whole-path match counts. They sit in 57 to 104 controllers, led by key-cortex (48 to 50), finance (47, strict) and marketplace (42, strict). The second reader's scan gave 166 to 559 in 51 to 97 controllers, the same shape. The count moves by a factor of 3 with the rule, so packet 15b pins the whole-path rule (after resolving prefix helpers) before any baseline, and a later rule change is a recorded re-baseline. Most hits are KEY-tool, webhook, admin, public-API, cron or SSE routes, or routes called through runtime-built paths, and take a reason class; short generic tails (`/:id`, `/status`) cause false negatives under the tail rule |
| C | Exported functions of the web client layer (`lib/api/*.ts`, `lib/client.ts`) with no caller | a file's count grows | 269 of 1,396 (173 in `lib/client.ts`), including RND-D's `createCheckout` (`payments-gateway.ts:34`). Name matching misses `toggleTrigger` because a local function shares its name, so the packet uses symbol references, and counts `export const x = async (...)` forms too |
| D | Web source files no route reaches: the one shared web reachability census, built on BA-07's `routeReachableWebFiles()` and following barrels name by name, type-only imports ignored; entries are every Next special file, dynamic `import()` and the root files that import `src` | a directory's count grows | about 269 of 1,466 (205 directly), 186 under `app/app`; 18 to 30 are imported only by tests, depending on the rule (the second reader got 266 and 203 on 1,463 files). Includes all of `money/components`, `finance-pipeline.tsx`, `billing-panel.tsx`, `invoices-panel.tsx` and `use-pipeline-actions.ts`. Barrel re-exports are the main source of false negatives, which binding resolution removes. RND-B's binding-aware walk measured about 297 of 1,463 non-test files unreachable |
| E | Web client paths that no server route serves | growth; a ratchet that reaches 0 when packet 16 and RND-B packet 4 land | **6 real, 2 of them live** (each verified by hand against the controller decorators): `cancelApprovalRequest` (`approvals.ts:122-125`, `DELETE .../approvals/:id/cancel`; served is `DELETE businesses/:businessId/approvals/:approvalId`, `approval.controller.ts:190`; **live**, `approvals/[id]/page.tsx:153`); `updateCrossModuleWorkflow` (`client.ts:10451-10459`, `PATCH /flow/...`; served is `/api/flows/...`, `flow.controller.ts:35`, `:90`; **live**, `automations/components/flow-list.tsx:127`, `:139`); `toggleTrigger` (`omnichannel.ts:191`, leaves out the business segment); `checkTaskEvidence` (`evidence.ts:74-81`; the `evidence-check` path is really unserved under `@Controller()`, `evidence.controller.ts:24`, `:103`, which this record first called a walker case); `runSimulation` and `scoreSEO` (`client.ts:8918`, `:8931`; served under `/ai/businesses/...`). The last four have no caller. The record's first walker missed the `@Controller()` plus prefix and `${API_BASE}` cases. False-positive risks: base-path helpers, string constants and comments, `@Controller()` with method-level paths, two-controller files, Next route handlers and external URLs |
| F | Server reader-sight flags with an open default (`!== false`, `= true` on `readsRevenue`, `includeRevenue`, `withMoney` and the like) | any | 16 sites in 11 files (section 3), reproduced exactly by the second reader; a wider name search finds no further default. The name list is a published constant, so a new flag name has to join it |

Rules B to D take the shape of `balance-arithmetic.spec.ts`: per-file records that only shrink, a reason for each
entry, and file:line output on a new hit, registered in `scripts/os/ledger-sizes.mjs` with direction `shrink`. Rule B
reads RND-A packet 7's shared route index rather than parsing again (RND-A FU-L-008). Rule D is the shared web
reachability helper lifted from BA-07, which RND-B packet 1 also imports; RND-A packet 12 drops its own reachability
companion. Rule B's reason classes are
published with the census, as `nav-reachability.spec.ts` publishes its three. `todo-connect`-style entries (a real
backend with no door) name the packet that builds the door; OPS-CONSOLE-READONLY's route is the first.

The prototypes behind these numbers were regex walkers over an export of `origin/main`. Their rules are as stated
above. They are not committed, and the packets re-create them from the rules with an AST and a real module graph.

## 10. Owner questions

1. **Does D-394 cover the research index's OQ-3, 6, 7, 8 and 9, as recommended?** D-394 rules "every open owner
   question that carried a recommendation or default", and points to WORK-LEDGER's `owner_queue` for the list. That
   list (67 entries) holds none of the research index's own questions OQ-1 to OQ-9
   (`research-recommendations/README.md:252-262`). Five of them carry a recommendation (OQ-3, 6, 7, 8 and 9); OQ-1, 2,
   4 and 5 are production facts. Whether "every" reaches them is genuinely ambiguous, so the question is asked once for
   the batch; asking only about OQ-3 would leave the other four in the same state. OQ-3 (the model catalog) is the one
   this cluster needs. Its recommendation:
   - a like-for-like replacement for routed ids the provider has retired;
   - ids nobody can confirm are removed from the default table.

   Until a status is filled in, `RR-MODEL-LIFECYCLE-GUARD` refuses nothing. OQ-3 is part decision, part fact: the
   replacement choice is a decision with a recommendation, while the deprecation status of each routed id is a public
   fact an agent can draft from the providers' published deprecation pages, with no provider traffic, for the owner to
   confirm.
   *Recommended default:* yes, D-394 rules all five as the index recommended. P441 (in flight on the same seam) fills
   the catalog, and the guard's spec gains a case that fails while every entry is `unverified` and a live route uses
   the model. A dormant guard then reports itself instead of passing.

No owner question is needed for:
- FU-L-030: D-157 rules it.
- FU-L-034: D-189 rules it.
- FU-L-037: NAV-B-HIDE under D-152 decides it.
- FU-L-039: D-237 rules it.
- FU-L-058: D-394 rules it, and the cross-record settlement puts its dead code in RND-B packet 4.
- FU-L-052: decided unless its spike fails (packet 11).
- FU-L-027: claimed and designed by the server lane.

## Second reader (D-398)

Reviewer verdict: REVISE, 2026-12-02. The record's evidence, root cause and two-tier guard stand. Corrections made in
place:

1. Rule E: six client paths have no route, not one; two are live (`cancelApprovalRequest`, which hits a non-existent
   cancel path while the page says it worked, and `updateCrossModuleWorkflow`, which uses the wrong path prefix); the
   evidence-controller flag is real; rule E is a ratchet to zero; new packet 16 fixes the two live doors with a RED each;
   the approval page's words go to RND-B packet 5.
2. FU-L-058: `invoices-panel.tsx` and `use-pipeline-actions.ts` are not live; four live importers, not six; BA-07 is cited
   as prior art; `money-action-cards.tsx` is imported by nothing on main or at the M202 head, so M202's edit to it and
   its test prove nothing a user can reach.
3. Ownership: one dead-code deletion packet (RND-B packet 4, after M202 merges); one web reachability census (packet
   15a's rule D, built on BA-07's walker, following barrels name by name, reused by RND-B packet 1); packet 9 shrinks to
   the one live link; packets touching the M202 files wait for M202.
4. FU-L-033 and packet 3: four of the five callers are dead and are deleted, not annotated; only
   `getGenomeEnrichedContext` is live, projected at the edge; packet 3's RED is a type test that still compiles after the
   fix.
5. Packet 6: its Release 0 contact (`onboarding-concierge.service.spec.ts`) is named; default KEEP, or AMEND with
   recorded authority.
6. Finding (a): the 281/10/105 file is the docs branch's own; main's is 286/0/110; CATALOG-1 and DECIMALS-SERVER also
   move; it resolves for main when #408 merges; `status.mjs` warns when the verification file is missing and refuses to
   write when the tree's file differs from the ref's; packet 1's RED is a fixture; A4 moves into packet 1's write path.
7. FU-L-053 (d): four Release 0-bound suites in `09d29c4d6`; `24ba3109c` binds none, but its `r0_impact` KEEP was not
   met, and `action-dispatcher.service.spec.ts` is named.
8. Packet 12 runs after RND-D G1 and G2, and plans room for reopened packets.
9. Counts: 41 sweep specs; 31 `live-sweep` entries are 30 sweeps plus `live-journey.spec.ts`; 27 distinct unknown ids
   (72 edges); packet 1 is size S and cites D-391.
10. Packet 15 split: 15a (rules C, D and E and the shared web helper, independent of RND-A packet 7) first; 15b (rule
    B on RND-A packet 7's route index) after, with its matching rule pinned before any baseline.
11. Owner question widened to "does D-394 cover OQ-3, 6, 7, 8 and 9", noting that the routed-id status is a public fact an
    agent can draft.
12. Recommended items taken: the FU-L-037 nuance and the option to write its spec under packet 12; FU-L-027's
    operational detail trimmed to neutral wording until the fix merges; FU-L-052's manifest-target wording.
