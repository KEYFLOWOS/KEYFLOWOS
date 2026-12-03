# Execution plan 001: from today to 100% of every plan, with no false green

Owner directive (2026-11-30, recorded as D-378): "a well determined plan with end to end no fake green execution until
100% of all plans are done; keep coordinating with Antigravity".

This file sets the **order of execution** and the **definition of done**. It does not replace the plans it orders:
`V1-PLAN-RECUT.json` (v1 packets), `V2-BETA-CONVERGENCE-PLAN.json` (horizons H1 to H3, stages, engines E1 to E12),
`BUILD-MAP-001.md` (rulings) and the board (`BOARD.md` on `coord/board`, one owner per row). Where this file and one
of those disagree, the ruling or plan wins and this file is corrected.

Generated counts live in `docs/reconstruction/handoff/V1-STATUS.md` (`node scripts/agent-memory/status.mjs`). At
`6d0fb04f` (2026-11-30): v1 is 289 of 396 packets done (430 of 570.5 points); 107 todo (56 launch, 51 follow-on).
Those "done" counts are **claimed, not yet proven**: see phase 1.

## 1. Definition of done (no false green)

A packet, wave, gate or stage is done only when all of these hold. A shortcut on any one is a false green.

1. **Tests first.** A RED commit holds tests only and fails on its base for the reason the packet names (an
   assertion, not a crash). The FIX commit holds no test edit, unless its message says why and the test still fails
   on the base.
2. **No weakening.** No skip, todo, `it.fails`, quarantine, swallowed `catch`, loosened census or raised threshold
   to reach green. A test is changed only when an owner ruling changes the behaviour it pins, and the commit cites the
   ruling.
3. **Two independent reviews** (security and correctness) accept the exact head. A later change gets its own delta
   reviews before the head moves on.
4. **Merged through the queue** with CI green at the merge, including the gating journey and census jobs. A failure
   is fixed at its root cause; "flake" is not a cause; one re-run at most, and only with a stated cause.
5. **Product truth.** A user-visible v1 feature is done only when its journey test passes live (e2e-live,
   key-disabled and ai-disabled variants), not when a unit test passes.
6. **In production.** v1 work is done when production runs it: the owner deploys (D-266), and deploy-drift reports
   production identical to the merged commit.
7. **Recorded.** The RETURN is on the control room (#273), the board row is closed, `V1-STATUS` is regenerated and
   `ORCHESTRATOR-STATE.md` is rewritten.
8. **Public repo (D-24).** Security fixes ship with neutral wording; details stay private.

## 2. Lanes and coordination with Antigravity

| Lane | Owns | Notes |
|---|---|---|
| Server lane (Antigravity) | `server` rows on the board, IA-012 and its fixes, the server false-green rows (FG-*) | Posts CLAIM, RETURN and MERGED on #273 |
| Claude lane | `web`, `gate`, `docs` and `both` rows, all independent reviews, the queue, the plan, ORCHESTRATOR-STATE, KEY-TOOL-DOMAIN-HIDE (D-350, after the server lane's ack) | Builds server rows too when the server lane is saturated, by CLAIM on #273 first |
| Owner | Rulings, deploys, GitHub settings, credentials, beta businesses, the owner test | Batched questions only |

Rules: one CLAIM per row before work starts; no two lanes on one row; one wave in the merge queue at a time (D-272);
every wave fits the branch-divergence limit (50 files, 25 commits; split stacked waves when larger). The Claude lane
reviews every server-lane wave and the server lane may review Claude-lane waves as a third, advisory review.

## 3. Phases (in order; a later phase may start early only where its rows do not depend on an unfinished one)

### Phase 0: drain the queue (now)

Order: M171 (#392), M161 (#389), M165 (#390, then **redeploy**), M167 (#391), M175 (#395), M177 (#396, then
**redeploy**), M173 (#393). The server lane's next waves join behind them. IA-012 joins when its fix head is accepted.

### Phase 1: truth reconciliation (makes the "done" counts honest)

1. **FG-STATUS-MJS:** `status.mjs` derives "done" from commit subjects. Change it to evidence that the code is in the
   tree (the packet's tests exist on main and pass), and mark the rest "claimed".
2. Re-verify the 137 "code-commit-subject" and 64 "no-evidence" packets against main: each is proven (test on main
   passing), reopened (a todo row), or retired by a ruling.
3. Map every failing journey leg on main (about 75 tests per run; classified in
   `handoff/FALSE-GREEN-AUDIT-2026-11-28.md`, board rows P247 and P278) to the packet that owns it. A packet whose
   journey leg fails is not done.
4. Output: a regenerated `V1-STATUS` whose "done" is proven, plus the reopened rows on the board.

### Phase 2: close the false-green rows (FALSE-GREEN-AUDIT-2026-11-28)

Critical first: FG-SEC-ATRISK-PRIVATE, FG-SEC-TIMELINE-TENANT, FG-SEC-CONTACTDETAIL-ITFAILS, FG-SHARD-SKIP-TODO,
FG-DB-PKG-TESTS, FG-ETHICS-CACHE-VACUOUS (server lane); FG-E2E-NEVER-RUN (Claude lane, now running), then the HIGH and
MEDIUM rows. The owner rows (FG-GATE-FILES-OWNERS and the D-332 GitHub settings) are in section 5.

### Phase 3: v1 launch build (the 56 launch rows plus the reopened ones)

By dependency, not by lane. The current ready set (`V1-STATUS.md`, "Ready to start, launch track") starts with:
DECIMALS-SERVER, W11-WEB-INVENTORY-REFUSALS, W11-STOREFRONT-PAYPAL-LIST, KEY-TOOL-DOMAIN-HIDE, FU-GENOME-SURFACES-REVENUE
(P0), the FU-*-SCOPE rows, and the journey gaps (B tax and services, D owed and revenue, E decimals, VAT, WhatsApp
share and receipt link, F booking actions, deposit and names, G stock, checkout methods, Orders tab and offline page,
H owed-to-you and claims, J staff explainer). Then the navigation chain: SWP-CALENDAR-TRUTH > NAV-B-HIDE > NAV-B-HIDE-2 >
NAV-B-LINKS > NAV-B-LINKS-KEY, with HIDE-DEV-WEBHOOKS, DECIMALS-WEB, KEY-PASTE-BOX, TOF-TIER-PRICING-WEB, BIZ-SWITCHER.
MIGRATION-SET-B closes the schema.

### Phase 4: v1 gates (in this order; each is a board row with its own proof)

SWEEP-RERUN-S2 to S7 > S0-SEC-LANE-DEPLOY and S0-DEPENDABOT-FREEZE > **GATE-JOURNEY-RUN** (every journey green, both
variants, no exemption) > GATE-SCHEDULER-RUN > **GATE-STAGING-RUN** (provider sandboxes) > GATE-PILOT-10 >
**GATE-OWNER-TEST** > v1 launch, deployed and drift-identical.

### Phase 5: v1 follow-on track (51 rows, on the owner's assignment, D-263)

Including the RR-* ratchets, MEM-CONSOLIDATION-CHECKPOINT, FU-UNIT-MOCK-ISOLATION-2 and the follow-ups recorded in the
2026-11-30 RETURNs (publicListing settings toggle, referral link email, order-token re-mint, deleted storefronts,
documents tab scope maps, two SSE routes, shortcut overlay, finance UI for STAFF, the fixture-prefix race).

### Phase 6: H1 completion, the three-business beta (V2 plan stages 1 and 2)

Stage 1 security and returned-branch sweep (the D-373 re-audit packets, IA-012, KEY-SEC-2/3, the residual list),
then Stage 2 engines E1, E2, E3, E4, E8 (early version merged in M158) and E10, each with the V2 plan's proof level
(D-345: L1 to L6), then the live beta with three businesses.

### Phase 7: Stage 3, governance and AI

E5, E6, E7 (health data only under HIPAA, GDPR and medico-legal checks, D-360), E9, E11 (early version in M158), E12.

### Phase 8: H2 and H3 (Stage 4), and the research waves

H2: the seven kernels K1 to K7 as the canonical map (D-365), every runtime pathway on them at Level 6; the cortex
organ census then retire-or-measure (D-357). H3: personal JARVIS in a separate store (D-354) and Loop 3 governed
evolution (D-358). Research waves R5 to R11 after v1, with MCP off in production (D-352), web knowledge only with
provenance and confidence tags (D-361), higher-order memory only after a benchmark win (D-367).

**100% means:** every row of V1-PLAN-RECUT and V2-BETA-CONVERGENCE-PLAN done by section 1, every board row closed or
retired by a ruling, production drift-identical to main.

## 4. Cadence

- The queue steward (Claude lane) moves one wave at a time and keeps a safety-net check-in.
- After every merge: regenerate V1-STATUS, rewrite ORCHESTRATOR-STATE, post MERGED on #273.
- Weekly on #273: the counts, the phase, what is blocked and on whom.
- The owner gets one batched question list at a time.

## 5. Owner-dependent items (blockers outside the lanes)

Deploys after M165 and M177; GitHub settings (D-332: Dependabot, CodeQL, private vulnerability reporting, the
code-owner and review rule for gate files, the Copilot ruleset); staging provider sandboxes and keys for
GATE-STAGING-RUN (Supabase, WiPay, Gmail, push, a capped AI key for the ai-on variant); the pilot businesses for
GATE-PILOT-10 and the three beta businesses; the owner test; the publicListing settings decision.
