# Orchestrator state (live checkpoint)

Last written: 2026-12-06 UTC (with docs wave P50; #273 gathered to the RETURNs of #521 and #522) by the Claude lane (`session_017o9EBgNyts2ZrVypgsj2uz`, Claude Code on the web,
in the owner's `keyflowos` environment; it took over from `session_017o9EBdXaznxECRGVsz38y9`, ACK #273 7397603272, stop notice of the old session 7397678016, owner confirmation 7397709872). Main `2f4729bb5`
(waves M203 to M222, PRs #410 to #432; docs waves P19 #425, P21 #430, P22 #433, P23 #434 to P28 #439, P29 #440, P30 #444, P31 #449, P32 #450, P33 #455 and P34 #456; CI repair V1-FU-DOMPURIFY-ADVISORY #442; genome web #445 (V1-GENOME-SURFACES-REVENUE); P161 #443; journeys catalog #446; KEY paste box #447; booking page payment method #448; KEY journey K #452; board refresh #453; booking deposit issued (F4) #454; docs waves P34 #456 and P35 #457; WEB-RUNTIME-ADVISORY-FLOORS #458; STATUS-ID-ALIAS #459; K2 rail #461; BOOKING-PAY-METHOD-MINORS #462; KEY-PASTE-BOX-MINORS #463; GUARD-KEY-TOOL-SIGHT #464; B1 spec #460; docs waves P36 #465, P37 #466 and P38 #468; V1-FU-CI-WINDOWS-PROOF-HANG #467; V1-FU-OVERLAY-LAYER-TABLE #469; V1-SWP-STORE-FRAME #471; V1-STATUS-RECORDED-DELIVERY part 1 #470; V1-TEST-LOCK-PROBE-HELPER #472; docs wave P39 #474; V1-FU-G-ALIAS-5-PENDING-WAVE #475; SWP-STORE-OPS-WEB #473; docs wave P40 #477; SALES-ORDERS-TAB #476; V1-FU-QUOTE-EDIT-SAVE #478; V1-FU-CONTACT-EDIT-DOOR #479; docs wave P41 #480 (D-408, D-409, the lane rows, the census at run 47506069894); docs wave P42 #481; V1-FU-E2E-B1-SAVE-RACE #482; V1-QUICK-SALE-WEB #483; V1-CLAIM-LOOP-WEB #484; V1-FU-E2E-B6-ARCHIVE-RACE #485; V1-FU-QUICK-SALE-MONEY-IN #486; docs wave P43 #487 (D-410); V1-FU-GENOME-TS-FIGURES #488; docs wave P44 #489 (the census at run 47534053375, 5 red); V1-FU-E2E-COVER-HELPER-SCROLL #490 (the F9 intermittent); docs wave P45 #491; FU-E2E-G5-CART-QTY-PHONE #493; FU-E2E-COVER-SPEC-MARGIN #494; FU-SERVER-TEST-TS-FIGURES-SWEEP #495; FU-WEB-CONTACT-REREAD-ARIA-RACE #496; FU-E2E-SWEEP-OPENCART-STILL #497; FU-E2E-RATCHET-ABORTSIGNAL #498; FU-SERVER-TEST-ID-NEEDLES #499; docs wave P46 #500 (D-411); FU-E2E-F7B-DEPOSIT-PENDING #492; FU-E2E-RATCHET-BYPASSES #501; FU-SERVER-TEST-ID-MASK-LITERAL-KEY #502; FU-CI-SPEC-SUITE-THROW-EXITS-0 #504; FU-E2E-F7-SETTLE-HARDEN #503; V1-SWP-STORE-FRAME round 2 #505 (G9); FU-CI-SUITE-PROBE-HARDEN with FU-E2E-RATCHET-BYPASSES-2 #506; FU-WEB-MONEY-OVERVIEW-RECS-CRASH #507; FU-WEB-TODAY-DUE-PERMISSION #508; FU-E2E-SETTLE-READINESS #509; FU-E2E-LINT-FLOATING-PROMISES #511 (#510 closed unmerged); docs wave P47 #512; the M1 status reconciliation #513 (v1 287 / 18 / 91 to 301 / 16 / 79 done / in progress / todo); TOF-TIER-PRICING-WEB #514; docs wave P48 #515; SWEEP-RERUN-S2 #516 (the browser sweep checkpoint after step 2); docs wave P49 #517; W11-WEB-ACTION-DETAIL-WRAP #518; FU-QES-JOURNEY-D1-PHONE-RACE #519; SWEEP-RERUN-S3 #520 (the browser sweep checkpoint after step 3), merged). Open: wave PR #521 (FU-S3-02, the Sales KPI strip, auto-merge) and wave PR #522 (V1-FU-WEB-SHELL-ROOT-SCROLL, which folds in FU-S2-03, auto-merge). FU-PRODUCT-FORM-LEAVE-WHILE-SAVING is being built (local). Docs wave P50 is on branch `docs/v1-docs-p50` (local, not pushed): the merges of #517 to #520, the step-3 sweep follow-ups FU-S3-01, FU-S3-02 and FU-S3-03, two R&D records landed as done (RND-SETTINGS-ROOT-SCROLL for FU-S2-03, RND-SALES-KPI-STRIP-TRUTH for FU-S3-02 and FU-S3-03), three rows from the KPI record (FU-SALES-REFUSED-PAGE, FU-COMMERCE-STATS-CACHE-WRITERS, triage row FU-COMMERCE-HEALTH-ROUTE-AUTH) and the review minors of #517 to #522; it carries no ruling. v1 reads 303 / 16 / 77 (done / in progress / todo): W11-WEB-ACTION-DETAIL-WRAP counts; SWEEP-RERUN-S2 and SWEEP-RERUN-S3 are merged but read todo, because their only commits are `docs:` on a docs-only write set, which no status route counts yet (section 3). Milestone M1: 297 done of 342 (45 left). **Production: last confirmed `5547810c` (owner redeploy 2026-12-01);
the redeploy of current main waits for the owner (`DEPLOY-dd6fdb05a`, retitled to current main, behind `DEPLOY-BY-APPROVAL-BOOTSTRAP`); it carries security-relevant fixes merged since that deploy: `86c115ef8` (safety results fail closed), `8cc6fd8e5` (public booking staff scoped to the business), `0c4115d25` (payment methods enforced on the server).** The
plan of execution is `docs/reconstruction/EXECUTION-PLAN-001.md` (D-378). Rewrite in place on every merge, packet
return or owner ruling; never append. What you remove stays in git history and on issues #80 and #273.

Purpose: everything a fresh session, on any account or tool, needs to carry on the v1 programme without the
conversation that produced it. Read `docs/development/agent-memory/README.md` first.

**This file holds only what cannot be generated.** Work in flight, follow-ups and owner questions live in
`docs/reconstruction/WORK-LEDGER.json` (D-391); the next actions are generated into `NEXT.md`.

| Fact | Where it lives |
|---|---|
| Which packets are done, counts, critical path | `V1-STATUS.md` in this folder (generated: `node scripts/agent-memory/status.mjs`) |
| What to do now, per lane | `NEXT.md` (generated: `node scripts/agent-memory/next.mjs` from the ledger) |
| One packet's scope, rulings, write set, dependencies | `node scripts/agent-memory/bundle.mjs <PACKET-ID>` |
| Rulings | `docs/reconstruction/BUILD-MAP-001.md` section (g) (rulings not yet on main: section 2 below) |
| How to brief a worker, review a return, build and merge a wave, ask the owner | `docs/development/agent-memory/` |
| What happened, in order, with evidence | GitHub issue #273 (active control room; #80 is read-only history) and git history |

## 0. Current state: the next session starts here (2026-12-06)

**Taking over from another account or session: read `docs/development/agent-memory/ORCHESTRATOR-TAKEOVER.md` first.**

**Resume point (owner, 2026-12-03: "always have a point of reference", so that work starts from it without a gap).**
The session that holds the lane now (`session_017o9EBgNyts2ZrVypgsj2uz`, in the `keyflowos` environment) passes every
check of `ORCHESTRATOR-TAKEOVER.md` section 0 (2026-12-04): it runs proofs, so the rows below are worked from here.
A session that fails a check does R&D, reviews by reading (marked "read, not run"), records and docs waves only, and
merges only docs-only waves; a code packet or code wave waits until a session that passes every check has run
`WAVE-RUNBOOK.md` section 2 at the wave head, and no gate there or in section 5 is relaxed.
In a worktree, a server proof needs the database client generated and the shared packages built first
(`npx prisma generate` in `packages/db`, then `pnpm --filter @keyflow/shared --filter @keyflow/db --filter @keyflow/api build`);
without them the build fails and nearly every test file fails to load, which is not a result (2026-12-04, twice).
A worktree has no `.env` (it is ignored by git): copy the main checkout's `.env` into the worktree root before the suite.

| Order | Work that needed a session that can run proofs | Lane | Start from | First command |
| --- | --- | --- | --- | --- |
| 1 | Live journeys: the census holds e2e-live run 47583059387 (push, main `e43c87add`, 2026-12-05 23:33Z, the first run since the A-journey fixes to run end to end), recorded in docs wave P47 from the list-reporter log lines of jobs 145871880977 (ai-disabled: 213 passed, 4 failed, 3 skipped) and 145871881177 (key-disabled: 209 passed, 4 failed, 7 skipped): 108 green, 24 tagged, 2 red. Red only E4 and L3 (phone and desktop, both jobs). F7b, F7c, F7e, F9, G5 and G9 green in both jobs after their fixes (#492, #503, #493, #505), so FU-E2E-F7B-DEPOSIT-PENDING and FU-E2E-G5-CART-QTY-PHONE are done. The live run for #507 was cancelled. Run 47589143379 (main `17dd2db2e`, after #508, completed 01:13Z; jobs 145891250295 and 145891250553), read from the job logs and not recorded in the census, gave 211/6/3 and 207/6/7: red E4, H1 and L3 at both widths in both jobs. H1 reached the step after 00:00 UTC (the known zoned-range failure, V1-FU-REPORTS-ZONED-RANGE-SERVER). H10 and I6 were green. Run 47592707585 (main `34e3ddd4e`, #509) was in progress: record the next completed run that reaches H1 before the zone boundary. FU-E2E-SETTLE-READINESS (#509) makes the journey steps wait for each screen's loaded state; it exposed two real app defects that the steps had passed over: H10 (Money > Overview crashed on forecast recommendations, fixed by #507) and I6 (Today showed a staff member without operations access a permission error, fixed by #508). Red: E4 (the VAT-BASICS web half, `pkt/V1-VAT-BASICS-WEB` `7c6fe04b0`, both lenses CONFIRMED in round 2, RETURN #273 7444801091; it waves only after V1-DECIMALS-SERVER merges, D-411) and L3 (revenue 0, expected 45; V1-QUICK-SALE-SERVER, FU-QUICK-SALE-L3-LEDGER; it fails the same way on a local stack): both wait on the server lane, which has not ACKed (resume row 2). H1 still fails for a run that reaches it after 00:00 UTC while the business zone is still on the previous day (V1-FU-REPORTS-ZONED-RANGE-SERVER); H1 and F1 have no plan owner (owner decision); `pkt/V1-FU-E2E-H1-F1-REGRESSION` (`36d0c2723`, both lenses CONFIRMED) waits for that server row and must drop the superseded G9 commit `7c572269d` when it waves. FU-E2E-LINT-FLOATING-PROMISES merged (#511, `b6e282728`, reviewed head `4fe59ebca`) and TOF-TIER-PRICING-WEB merged (#514, `c838398b2`, reviewed head `c8f4ecca9`, RETURN #273 7450298415). SWEEP-RERUN-S2 merged (#516, `36dc23cf7`, reviewed head `e0cde49d3`, RETURN #273 7451744325): swept main `55144cfe3` on a local stack; step-2 bugs 10 closed, 0 reopened; no new blocker or major; journeys matched the census (E4 and L3 red, H1 red only before 04:00 UTC); its follow-ups are FU-S2-01, FU-S2-02 (owner question OQ-S2-PART-PAID-REMINDERS), FU-S2-03 and FU-S2-05. FU-QES-JOURNEY-D1-PHONE-RACE merged (#519, `16d4a9927`, reviewed head `156191ef6`, RETURN #273 7452663143) and W11-WEB-ACTION-DETAIL-WRAP merged (#518, `9542caf67`, reviewed head `92653317a`, RETURN 7452416773). SWEEP-RERUN-S3 merged (#520, `2f4729bb5`, reviewed head `9d301871f`, RETURN 7453743043): swept main `36dc23cf7` on a local stack; no new blocker or major on a step-3 surface; one new major outside step 3, FU-S3-02 (the Sales KPI strip shows browser-computed zeros in place of the server's figures while loading and after a failed or refused read); follow-ups FU-S3-01 and FU-S3-03. In flight: wave PR #521 (FU-S3-02, `pkt/FU-S3-02` `ff9faa952`, RETURN 7455511781) and wave PR #522 (V1-FU-WEB-SHELL-ROOT-SCROLL, `pkt/V1-FU-WEB-SHELL-ROOT-SCROLL` `dc1914804`, RETURN 7455521561), both on auto-merge; FU-PRODUCT-FORM-LEAVE-WHILE-SAVING (web, M, P1) is being built locally: both lenses CONFIRMED earlier heads, a last commit and the live proof are pending. Wave PR #521 hit a server test it does not touch (FU-SERVER-TEST-AWARENESS-DATE-TIE, a timestamp tie in a key-cortex test) | web | ledger rows `JOURNEYS-GREEN` and the D-408 rows; in flight V1-FU-WEB-SHELL-ROOT-SCROLL; follow-ups FU-S3-02, FU-S3-03, FU-SALES-REFUSED-PAGE, FU-PRODUCT-FORM-LEAVE-WHILE-SAVING, FU-QUICK-SALE-L3-LEDGER, FU-E2E-LINT-GAPS, FU-E2E-SETTLE-STEP-RESCOPE, FU-WEB-CONTACT-TAB-SILENT-ERRORS, FU-S2-*, the FU-TIER-* review follow-ups; RND-E2E-SETTLE-READINESS; RND-REPORTS-ZONED-RANGE; RND-PRODUCT-FORM-LEAVE-WHILE-SAVING; RND-SALES-KPI-STRIP-TRUTH; RND-SETTINGS-ROOT-SCROLL | see wave PRs #521 and #522 through CI to merge and record them; finish FU-PRODUCT-FORM-LEAVE-WHILE-SAVING (last commit, live proof, RETURN, wave PR); record the next completed e2e-live run on main; then the R&D-done packets FU-S3-03 (after #521), FU-SALES-REFUSED-PAGE, then the web follow-ups by priority (FU-WEB-CONTACT-TAB-SILENT-ERRORS first), each through R&D first where the ledger says needed |
| 2 | Server lane started (D-411, owner 2026-12-05, #273 7444223174: the owner approved starting it for L3 and the other server rows), on the D-408 rows (#273 7436053235, 7436175930); the Claude lane's work order #273 7444225908 (the ledger's order of work, not the owner's ruling) orders them: V1-QUICK-SALE-SERVER (journey L3: establish what of `pkt/V1-QUICK-SALE-SERVER` 598440b64 is on main; the quick-sale endpoint and receipt link for journey L; the L3 gap of #273 7436681134, the quick-sale answer's order has no invoiceId; RED server test first), V1-FU-REPORTS-ZONED-RANGE-SERVER (the H1 root cause; RED test at `44e22b4d2`), V1-DECIMALS-SERVER (finish: PDF line quantities, the Postgres run and a proof:release0 re-run at the head; it unblocks the VAT-BASICS web half); IA-012-A R9 stays on its own work order, taken when a server-lane slot is free (resume row 4; WIP limit 6); follow-ups FU-REPORTS-ASOF-ZONED and FU-EXPENSE-DATE-UTC-MIDNIGHT. D-411 admits no new packet. The owner relays the work order into Antigravity; as gathered for docs wave P50 (2026-12-06) the server lane (Antigravity) has not ACKed on #273, so none of these rows has started. Since docs wave P50 the server lane also has FU-COMMERCE-STATS-CACHE-WRITERS (R&D done), the triage row FU-COMMERCE-HEALTH-ROUTE-AUTH and FU-SERVER-TEST-AWARENESS-DATE-TIE. The owner paste block (the server-lane start block) was given to the owner in chat; the owner pastes it into Antigravity. Journeys E4 and L3 stay red until then | server | ledger rows `V1-QUICK-SALE-SERVER`, `V1-FU-REPORTS-ZONED-RANGE-SERVER`, `V1-DECIMALS-SERVER` | the server lane ACKs on #273 and starts V1-QUICK-SALE-SERVER (AGENTS.md "Server lane (Antigravity) session start"); two Claude-lane lens reviews per RETURN |
| 3 | Docs wave P50 (this branch, `docs/v1-docs-p50`, local, not pushed; no ruling), then FU-ARCH-MAP-REFRESH once the owner rules OQ-ARCH-3K-WAIVER (built at `pkt/V1-FU-ARCH-MAP-REFRESH` `b7fdb69b1`, local, not pushed; security CONFIRMED, correctness CHANGES_REQUESTED only on authority: D-394's "after 3k lands" is not met, wave 3k never merged), then the Workforce Atlas: D-410 ("Parallel, V1 first"; "Split", on main since #487) puts the structured role and workflow map in the repository and keeps its raw sources private on the owner's Drive; v1 keeps priority. Docs wave P49 merged (#517, `7bdc446c0`, reviewed head `74a04991a`, RETURN #273 7452337702; both lenses CONFIRMED, their notes carried in P50) | docs | ledger rows `V1-DOCS-P49`, `V1-FU-ARCH-MAP-REFRESH`, `V1-VAT-BASICS-WEB`; follow-ups FU-ATLAS-PRESET-SCOPES, FU-ATLAS-FINANCE-JOURNEY, FU-FLOW-ROUTER-PREFIX-ORDER, FU-S2-05, FU-S3-CHECKPOINT-NOTES, FU-DOCS-P49-REVIEW-NOTES | push docs wave P50, two reviews, its PR and merge under D-239; FU-ARCH-MAP-REFRESH after the ruling (cite it, regenerate at the then-current main if it moved, re-confirm both lenses); then the Atlas data file in the repository (public-safe fields only), behind v1 work |
| 4 | IA-012-A R9 (server lane; on its own work order, taken when a server-lane slot is free, per work order #273 7444225908): OQ-TG18H-KEY-LEG answered, D-404 (5), option (a) of the private R9 brief; work order #273 7397754106 (cited by the ledger row with the R8 review 7394957405). The server lane now starts each session from AGENTS.md "Server lane (Antigravity) session start" (P37) | server | ledger row `IA-012-A`; the private brief `IA-012-R9-PACKET-A-FIX-BRIEF.md` (owner relays it) | server lane R9; then two reviews and the proof run at the head |
| 5 | RND-G pass 2 server packets, offered to the server lane in order: UPSERT-INSERT-IF-ABSENT (3), TX-CAUGHT-ERRORS (4, after LEGAL-OWNERSHIP), TX-AFTER-COMMIT-EFFECTS (5a), TX-AFTER-COMMIT-BLUEPRINT (5b, after 5a, POOL-CONTENTION and packet 1) | server | `docs/reconstruction/rnd/RND-G-DATA-INTEGRITY.md` section P2.6 | each RED first per the record; Release 0 bound suites are not edited |
| 6 | Owner items (2026-12-06): paste the server-lane start block into Antigravity (given in chat; no Antigravity ACK on #273 yet for QUICK-SALE-SERVER, REPORTS-ZONED-RANGE-SERVER and DECIMALS-SERVER; E4 and L3 wait on it); the five rulings the Claude lane waits on: OQ-ALIAS2-02, OQ-ARCH-3K-WAIVER, OQ-TIER-LOOKUP-FAIL-FALLBACK, OQ-S2-PART-PAID-REMINDERS, OQ-ATTACHED-ASSETS-DRIVE (with it: whether a history purge is needed, since untracking does not remove files from history); the production redeploy of current main after the bootstrap (`DEPLOY-dd6fdb05a`; it carries the security-relevant fixes `86c115ef8`, `8cc6fd8e5`, `0c4115d25`); OQ-ALIAS2-02 (seven packets delivered on main read todo until it is ruled, section 3); OQ-ARCH-3K-WAIVER (waive D-394's "after 3k lands" for FU-ARCH-MAP-REFRESH; recommended: yes); OQ-ATTACHED-ASSETS-DRIVE (which tracked attachments move to the Drive; it holds FU-ATTACHED-ASSETS-DRIVE-REVIEW, P1, so no agent touches the folder first); OQ-S2-PART-PAID-REMINDERS (both reminder entries on a part-paid invoice row?; recommended: keep both); OQ-TIER-LOOKUP-FAIL-FALLBACK; OQ-TODAY-QUEUE-SECTION-SCOPE (hide Today's Command Queue section for a member without operations access, as Due this week now is?); reconnect Vercel; plan owners for H1 and F1 (census rule 2); OQ-TG18C-TITLE-MANIFEST; OQ-STATE-19; the Claude-lane WIP limit to 6 (now 3); a GitHub Support purge of the orphaned commits (FU-P161-ORPHAN-COMMIT, FU-DOCS-P29-ORPHAN-COMMITS, FU-P39-ORPHAN-COMMITS); delete the superseded branch `docs/v1-docs-p41-census` (FU-BRANCH-P41-CENSUS-DELETE); the scope of FU-QUICK-SALE-REFUND (whether Money in refunds a quick sale and shows a partial-refund marker). The E4 spec OK and the server-lane start were answered by D-411. Owner questions still open (15 were answered on 2026-12-05 by D-409, #273 7436361548). Release 0: OQ-TG18C-TITLE-MANIFEST (not put to the owner; #273 7436578275; until ruled the title and manifest stay untouched). Process: OQ-WORKFLOW-TEMPLATE-TOOLS, OQ-ALIAS2-01, OQ-ALIAS2-02; OQ-STATE-19 (facts not known to the owner; open). Priority arenas (D-407): OQ-A1-R0, OQ-A1-MKT-00, OQ-A1-R1 to R4 (Arena 1); OQ-A2-01 to 07 (Arena 2; OQ-A2-02 touches the v1 launch track); OQ-ALA-R1, R3, R4, R8, R9 and OQ-ALB-01 to 03 (alignment audits). Every open question of 2026-12-04 from the arenas and the audits is restrictive until ruled: no change, nothing admitted or released; its recommended answer is advice, not a default in force | owner | ledger `owner_queue`; `docs/reconstruction/research/RESEARCH-2026-12-04.md` | ask the owner in chat, together |
| 7 | Review follow-ups of the waves merged 2026-12-04 and later (the eleven tiered-pricing rows of #514, FU-TIER-* and FU-CONTACT-SCHEMA-PRICING-TIER, four of them added in docs wave P49; the FU-S2-* rows of #516; the FU-S3-* rows of #520 and the review minors of #517 to #522 added in docs wave P50 (FU-W11-ACTION-TITLE-TRUNCATE-TEST, FU-QES-D1-GUARD-NAME-BLIND-SPOTS, FU-NEXT-MERGED-UNCOUNTED-READY, FU-PRODUCT-FORM-LEAVE-NOTES, FU-SHELL-ROOT-SCROLL-HARNESS-CLIP, FU-WEB-VITEST-LOAD-TIMEOUTS); FU-GUARD-*, FU-KPB-*, FU-BPM-*, FU-BDI-*, FU-TLP-*, FU-SOW-*, FU-SOT-*, FU-CED-*, FU-QES-*, FU-G-ALIAS-5-TEST-PINS, FU-SRD-*, FU-SSF-*, FU-KJK-MORE-PANEL-LOCATOR, FU-BOARD-PROGRAMME-STATUS-SOURCE, FU-WORKFLOW-TEMPLATE-TOOLS) and the status re-check FU-STATUS-STORE-FRAME-RECHECK (SWP-STORE-FRAME reads in progress until its stale NOT_FOUND check is replaced) and the defects the research of 2026-12-04 found (FU-REVIEW-REQUEST-CONSENT, FU-SOCIAL-PUBLISHED-ON-ALL-FAILED, FU-MKT-BRIEF-NOT-STORED, FU-PLAN-SOCIAL-POSTS-DEAD-LIMIT, FU-LEAD-FORM-DUPLICATE-RULE, FU-PLAN-STALE-PREMISES); D-405 (a) done in docs wave P40: the 12 coverage and 5 principle packets the owner accepted are follow-up rows with R&D needed, each with dependencies and a definition of done (RED and GREEN for 14; for three the R&D record must name the failing check first); none is released (D-398 and D-403 hold); generated-file checks not in CI (FU-TIMELINE-CHECK-IN-CI, FU-ROADMAP-PROGRAMME-STATUS-CHECK): through R&D first where the ledger says needed (D-398) | web, server, gate | ledger follow-ups | R&D record per cluster, then build |
| 8 | Proof owed: the server lane returns sent back on 2026-12-03 by reviews read and not run (P441, P443, P444, LEGAL-OWNERSHIP, POOL-CONTENTION, IA-012 A); each is re-run at its next returned head. P443 R3 must keep P161's tools-withheld gate | any | each review on #273 says "read, not run" | re-run the packet proof at the returned head (`LIVE-PROOF-RUNBOOK.md`) |

For the server lane (Antigravity): FU-GENOME-EVOLUTION-SURFACES (P0), record section 6.2. Whoever holds the lane
keeps this table true in every docs wave: a row leaves when its packet returns, a row enters when an R&D record is
accepted or a read-only review is posted.

**Start here (D-391; the loop is bound to one session and must be recreated by whoever holds the Claude lane: ledger
row `CLAUDE-LANE-LOOP`. It is a chain of one-shot tasks named `KEYFLOWOS autonomous loop (D-391)` in
`session_017o9EBgNyts2ZrVypgsj2uz`, every two hours since 2026-12-04T03:20Z (the old session's chain was disabled at the takeover); the 03:45Z tick of 2026-12-06 ran (#273 7450957213) and re-arms every 120 minutes (each tick is a new task id; find the pending one by name): each tick first schedules
the next, unless one is already pending, so a tick that never runs ends the chain silently. Check on every tick, and whenever the owner
writes, that exactly one is pending. The old hourly task, `trig_01PhJSJn65YApLpraZieHNih`, failed with access denied on 2026-12-03 and
belongs to the stopped session): `node scripts/agent-memory/status.mjs && node scripts/agent-memory/next.mjs && node
scripts/agent-memory/roadmap.mjs`, then read `NEXT.md` and `ROADMAP.md`. Edit the ledger on every state change, never
only this file.**

1. **Merged on 2026-12-02/03:** M203 #410 (V1-FU-TAR-ADVISORY), M204 #411
   (V1-PLAN-TABLE-WEB), M205 #412 (V1-BOOKING-CANCEL-TRUTH, V1-FU-M202-FOLLOWUPS), M206 #413
   (V1-FU-CI-PWSH-PROVISION), M207 #414 (V1-JOURNEY-SPEC-RACES), M208 #415 (V1-JOURNEY-STEP-CENSUS), M209 #416
   (V1-PUBLIC-BOOKING-SERVICE-INFO), M210 #417 (V1-RECURRING-INVOICES-FIX), M211 #418 (V1-CHECKOUT-GETTING-PAID),
   M212 #419 (V1-FU-PIPE-WAVE-RECORD-PER-FILE), M213 #420 (V1-FU-K12-P41-PROBE-RACE), M214 #421
   (V1-FU-PROOF-HARNESS-WIN-EBUSY), M215 #422 (V1-FU-AUTOPILOT-CONTROL-ROOM, "APCR"), M216 #423
   (V1-KEY-TOOL-DOMAIN-HIDE, "KTDH", D-399 option (a)), docs wave P19 #425 (D-322 to D-324, D-398 to D-400, the R&D
   records, the ledger, HB-PLAN-TRUTH), M217 #426 (V1-FU-STATUS-INPUT-GUARD), M218 #427 (V1-SWP-CALENDAR-TRUTH),
   M219 #428 (V1-SWP-STORE-PUBLIC-POLISH), M220 #429 (V1-FU-LEDGER-273), docs wave P21 #430 and M221 #431
   (V1-MONEY-OVERVIEW-OWED), M222 #432 (V1-INVOICE-SHARE-DOORS, lane both per RND-D 3.8, merge `0a3d18c30`) and docs wave P22 #433
   (the takeover guide, D-401, merge `7d857607e`), docs wave P23 #434 (the takeover records, merge `816b520ce`) and docs wave P24 #435
   (live run 47137947922 in the step census: 19 steps red to green, v1 done 276 to 280; RND-M; merge `85ef61b8a`). M212 and M214 on have their review
   records in `.agent-control/waves/`, M205 in `wave-reviews.yaml`; every wave has its RETURN on #273.
   **Merged on 2026-12-04:** docs waves P29 #440 and P30 #444, genome web #445 (merge `aa1a3cd46`), then
   P161 #443 (wave `v1-p161`, reviewed head `4ce9fe837`, merge `53ad9637b`), JOURNEYS-GREEN CATALOG-GAPS #446 (B2, B3;
   reviewed head `d2e298c36`, merge `9341078ba`), KEY-PASTE-BOX #447 (reviewed head `c0b068577`, merge `2ba9b8188`),
   docs wave P31 #449 (PHASE6-P0-DESIGNS and the plan re-cut; reviewed head `76ff8a02e`, merge `e8850488b`) and
   FU-BOOKING-PAGE-PAYMENT-METHOD #448 (reviewed head `50e46c302`, merge `63782475a`), docs wave P32 #450 (merge `34d98e85c`), then
   KEY-JOURNEY-K #452 (partial: K3 and K4 land, K2 stays red; reviewed head `c9dd37f21`, merge `5f4b9555b`),
   BOARD-REFRESH #453 (reviewed head `55dc0582c`, merge `7758afc82`; it replaced the closed #451, because the secret scan
   reads every commit in the range), BOOKING-DEPOSIT-ISSUED (F4) #454 (reviewed head `76c4e5aad`, merge `cc72ffd04`),
   docs wave P33 #455 (merge `1acd7ce5c`) and docs wave P34 #456 (the three R&D records; reviewed head `74d026a72`; merge `97e2002b8`),
   docs wave P35 #457 (D-404; merge `2d7cfa95f`), WEB-RUNTIME-ADVISORY-FLOORS #458 (reviewed head `a2298ddc5`, merge `ae83c6689`) and
   STATUS-ID-ALIAS #459 (option D, D-404 (3); reviewed head `0e81b5ac4`, merge `41fbc9625`).
   Lessons from M218 to M220: a new `NEXT_PUBLIC_FF_*` flag needs `.env.example` and turbo `web#build.env`
   (env-documented.spec); web lint refuses a synchronous setState inside an effect; pwsh on the CI runner colours and
   wraps a thrown message, so tests compare the words, not the layout. From M221 and M222: a new server test file
   with `any` bindings can push test lint over its warning cap (type them, never raise the cap); when the reviewed
   head moves, rebuild the wave from the new head (the gate wants it on the first-parent chain).
   From #451 to #454 (now in `CHECKLISTS.md` section B): a credential-shaped test fixture is built at run time from the
   first commit, because the secret scan reads every commit in the range; a review that claims server test files
   type-check runs `pnpm --filter server typecheck:tests` (or a shard over the changed test files) and says which,
   because `apps/server/tsconfig.json` excludes tests. The identity-boundary bare-flag marker case can race its 1s
   margin under CI load (failed once on #453, passed on re-run): FU-IDENTITY-BOUNDARY-LEGACY-MARKER-RACE.
2. **Control room after M220:** the ledger fold, merge grants and the local worker read every issue in
   `scripts/agent-control/control-room.json` (`[80, 273]`); #80 is read-only history. The owner restarts the local
   worker from updated main (ledger row `OWNER-WORKER-RESTART`); `FU-WORKER-LOCK-ROLLOVER` makes later rollovers safe.
3. **Antigravity (server lane), WIP limit 6 (D-399).** IA-012 Packet A R8 (`33c1a2f75`, RETURN 7385790229) was sent back on
   2026-12-03 by reviews read and not run (#273 7394957405); round 9 is built from the private brief
   `IA-012-R9-PACKET-A-FIX-BRIEF.md`, written by the Claude lane and handed to the owner in chat (the owner saves it to
   the Drive and relays it to Antigravity), to the scope of D-401 (#273 7380141272). B1 R7 (`402d05e22`,
   7359139891) and B2 R7 (`32e8977c5`, 7361540615) wait for reviews against the private brief
   `IA-012-R7-PACKET-B-FIX-BRIEF.md`; A does not merge without B. V1-FU-BLUEPRINT-LEGAL-OWNERSHIP got
   R2 (`1efeab052`) and POOL-CONTENTION (`7e2234fcd`) returned on 2026-12-03 and were sent back by reviews read and not
   run (#273 7392015145, 7392015547). P441, P443 and P444 returned R2 on 2026-12-03 and were sent back by reviews read and not run (#273 7388844706, 7388845113, 7388845596); P161 is merged (#443), so P443 R3 must keep its tools-withheld gate.
4. **Next for the Claude lane (builds wait for the resume point above):** reviews of IA-012 B1 and B2 stay blocked on A (ledger row IA-012-B; B is stacked on the old A head `5f87e114c` and is reviewed once A is accepted and B is rebased on it; without the private B brief this account reviews afresh by reading, as it did for A, so ask the owner to paste `IA-012-R7-PACKET-B-FIX-BRIEF.md`); delta reviews as the server lane returns
   (IA-012 A R9, and R3 of P441, P443, P444, LEGAL-OWNERSHIP, then POOL-CONTENTION R2); JOURNEYS-GREEN: R&D done
   (RND-N, nine packets in order, section 6); CATALOG-GAPS (#446), F4 (#454) and K3, K4 (#452) merged; K2 (#461) and B1
   (#460) merged, the live run records them (resume row 1); CATALOG-1 closed and SWP-STORE-FRAME merged (#471); the review
   minors merged (#462, #463); five child packets of 2026-12-04 merged (#467, #469, #470 part 1, #471, #472), then #474 (docs wave P39), #475 (the G-ALIAS-5 pending-wave fix) and #473 (SWP-STORE-OPS-WEB); docs wave P40 merged (#477, `4fb162609`) and SALES-ORDERS-TAB merged (#476, `004acce85`, 2026-12-05T09:47:43Z); the two owner-defect fixes merged (#478 V1-FU-QUOTE-EDIT-SAVE, `42786019d`; #479 V1-FU-CONTACT-EDIT-DOOR, `1e20f1207`) and docs wave P41 merged (#480, `ced35490b`), then P42 (#481), the B1 and B6 spec races (#482, #485) and the QUICK-SALE-WEB and CLAIM-LOOP-WEB web halves (#483, #484), V1-FU-QUICK-SALE-MONEY-IN (#486, `8add0b8b5`), docs wave P43 (#487, `48a8a84ce`), V1-FU-GENOME-TS-FIGURES (#488, `f21203745`), docs wave P44 (#489, `7cc678950`) V1-FU-E2E-COVER-HELPER-SCROLL (#490, `84f235af2`), docs wave P45 (#491, `99d570085`), FU-E2E-G5-CART-QTY-PHONE (#493, `ec0ea0784`), FU-E2E-COVER-SPEC-MARGIN (#494, `a24afd9ce`) and FU-SERVER-TEST-TS-FIGURES-SWEEP (#495, `6698dbdac`) on 2026-12-05; the F7b spec fix waits in wave PR #492 (resume row 1); the server lane started under D-411 (resume row 2); the web slices of the live journeys are in the ledger under D-408 (resume row 1);
   V1-GENOME-SURFACES-REVENUE web half merged (#445); R&D done for FU-AUDIT-DECISIONS-ADMIN-SCOPE (RND-O; OQ-AUDIT-ADMIN-R0-FIXTURE answered yes by D-409) and for
   FU-KEY-DIRECT-GATEWAY-METERING (RND-P; three server packets after P443 R3), both for the server lane; the review follow-ups in the ledger, each through R&D first (D-398).
5. **Owner's machine (not reachable from the second account; the owner relays, uses a session of their own account, or shares the KEYFLOWOS folder with this account through Remote Control so this session can attach it, which the owner chose on 2026-12-04 for the deploy bootstrap):** the Remote Control session `session_01TnVBvFZiFvLXoVVSxdintS` ("KEYFLOWOS ops (owner PC)",
   environment `env_01EEJmDXNJZhPzGEiNYc1JRG`); send tasks with `send_message`, read results with `list_events`. It asks
   the owner before anything that touches the server or credentials. The server address is never written on GitHub.
6. **Owner:** the deploy-by-approval bootstrap and the redeploy, the read-only production facts check, and the
   questions in section 4.

## 1. Standing instructions from the owner

- **D-399 (2026-12-03): use Antigravity to do more work.** Its WIP limit is 6 (`_about.wip_limits`). Merge admission
  (HOLD, RESUME, exact-head grants) is on #273, and since M220 every reader folds the issues in
  `scripts/agent-control/control-room.json`. Open owner questions take their defaults unless they have none.

- **D-398 (2026-12-02): every gap goes through R&D before it is built.** Method: `docs/reconstruction/rnd/README.md`;
  records per cluster in that folder; `next.mjs` holds follow-ups out of the build lists until their cluster's record is
  done. Run clusters with P0 gaps first, at most three R&D jobs at once.

- **D-390 (2026-12-02): coordinate every piece of feedback across five places.** This chat, the PC session
  (`session_01TnVBvFZiFvLXoVVSxdintS`), Antigravity (via an owner paste block), #273 (public-safe), and the private
  Drive sheet `KEYFLOWOS-COORDINATION.md` (file id `1NaAvFcOl1bdV2uZCMOG1e0hZW0YaXMOQ`, unshared; private links only. The connector cannot
  rewrite a file's contents, so a changed private index is a new dated file; live state is NEXT.md). Do all five on every verdict, ruling or state change.

- **D-388 (2026-12-02): the beta businesses are test businesses, not hard-integrated.** Build general capabilities
  that a business like them configures for itself; a named business appears only in fixtures, journeys and evidence.
  Apply this to every packet, review and owner question (ask for the product default and the business's own setting
  separately). Check: `GEN-NO-TENANT-HARDCODE`.

- **D-274 (2026-11-24): speed up with no compromise, record every operating decision, and do R&D on the best
  strategies.** The adopted rules (full waves, early wave PRs, plan pre-flight, root fixes, live-run hygiene), the
  owner proposals (a GitHub organization plus the merge queue; a path-scoped Windows proof) and the research in
  progress are in `docs/development/agent-memory/WORKFLOW-IMPROVEMENTS.md`. Every lane reads it at session start.
- **D-271 (2026-11-24): v1 is the priority. D-268's pause is lifted, and packet work resumes in the D-263 wedge
  order.**
  - The KEY Builder design and plan (D-268 to D-270) are parked until v1 is completed. They stay on branch
    `ccr-1eadc8f4-aqfqne`: `docs/key-builder/KEY-BUILDER-DESIGN-001.md`, `KEY-BUILDER-PLAN-001.md` and `research/`.
  - Sessions in other tools (Antigravity) claim like every lane: an atomic claim push (CHECKLISTS B1) and a CLAIM on #80.
- **D-272 (2026-11-24, #80 comment 7121024415): the owner's merge go and four answers.**
  - Merge under D-239, one at a time, in this order: (1) PR #228, merged as 142e5f9e; (2) PR #230, the rulings and the
    wedge re-cut (`wave/v1-rulings-3n`); (3) PR #229, wave 3m (money first); (4) `wave/3j-second-lane` after it is
    split. Each needs main merged in, CI green at the exact head, both reviews accepted, head, mergeability and scope
    re-verified, and a merge commit with the head pinned. Only an owner ruling changes the order. The production deploy
    stays the owner's (D-266).
  - The Release 0 AMEND for FU-VITEST-DECORATOR-METADATA only if the before/after shows a tightening (question 20).
  - Contract term extraction refuses external URLs (FU-OUTBOUND-ATTACHMENT-URL, now in the plan).
  - SEC-KEY-CUSTOM-LOGIC (P0, now in the plan) and switching off the autopilot's #80 posting: approved, Antigravity
    lane. "Batch 2 safe defaults #5-#10": held for the owner.
- Finish v1 (plan of record: `docs/reconstruction/V1-PLAN-RECUT.json`). Keep going until it is done.
- **v1 is re-cut to one wedge (D-263, 2026-11-24, #80 comment 7118009265):** a Trinidad and Tobago service business
  gets paid faster from WhatsApp, in TTD. The launch gate runs on packets with `track: launch` only; `track:
  follow-on` packets (research D-261, memory D-254, store, quick sale, KEY capability) stay in v1 and ship after launch
  (D-264, reversible). Money truth first: packets with `wedge_first` go first. Store and quick sale are hidden for new
  businesses at launch (WEDGE-HIDE-STORE). Ten real businesses run the launch build before the gate (GATE-PILOT-10,
  D-267). Production is redeployed by the owner (D-266).
- **Proof per wave (D-265):** each packet gets tests-first commits, two reviews, touched-folder tests and the type
  check; the full server suite and Release 0 run once at each wave head before its PR (per packet only when it edits a
  Release 0 bound suite or a manifest-bound file).
- Tests first. Two independent reviews per packet (security-tenancy, correctness-regression), no cap on rounds: every
  real finding is fixed in the pass that finds it (the owner declined a round cap).
- Release 0 stays MET. No production deploy, no staging change, no real provider traffic, no test against a
  production database, no weakened test or gate, no fabricated evidence, no secrets in chat or browser code.
- Merge authority (D-239, D-240): the orchestrator may merge a v1 wave PR, and a small CI repair PR that unblocks a
  wave, when CI is green at the exact head, both independent reviews accept, and head, mergeability and scope are
  re-verified; merge commit with expectedHeadSha pinned.
- Parallel sessions (D-241): independent packets are built in child sessions; the orchestrator re-verifies each return
  with its own acceptance review before it enters a wave PR. Hold at most four at once: nine at once hit the
  account's 5-hour usage limit on 2026-11-22 and stopped every session for two hours. From 20:00 UTC hold three: the
  seven-day Fable limit is spent (it was due to reset 2026-11-25 19:00 UTC; check before relying on it), so every
  session runs on Opus (`model:
  claude-opus-5-5` in create_session), which shares the 5-hour limit with the orchestrator.
- Owner decisions are asked in batches with a recommendation first. Record each ruling on issue #273 (the active control room) as D-nnn at once.
- Agent memory layer (D-253, "Both, in parallel"): Track 1 is `docs/development/agent-memory/` and
  `scripts/agent-memory/` (docs and scripts only); Track 2 is a separate research session.
- KEY's memory system is built inside v1 once the owner approves the Track 2 design (D-254).
- Keep a recorded point of reference at all times (owner, 2026-12-03: "keep going and always have a point of
  reference", so that when a blocked step is unblocked the work starts from it without a gap): the resume point table
  in section 0. Blocked work is never parked silently; it gets a row with where to start and what to run first.
- Post-v1 release (D-403, OWNER-DIR-POSTV1-PHASE6-001, #273 7398338492; owner, 2026-12-04: "We basically need to build out
  all deterministic packets end to end. Limit unnecessary dependencies."): the firm (not provisional) phase-6 packets of
  `PROGRAMME-PLAN-001.json` are released under the v1 rules (tests first, two reviews, CI green at the exact head, wave
  PRs, no production; a packet is done only with merge evidence in the plan). Provisional phase-6 packets wait for
  their design; phases 7 and 8 are not released. No new third-party dependency unless it is unavoidable and justified
  in the RETURN.
- Aim and order of work after v1 (D-406, D-407; owner, 2026-12-04, #273 7421007713 and 7421486131): the product should
  remove as many job specs, work operations and worker tiers as it can. Arena 1 is the social media baseline; Arena 2 is
  the verticals (the beta businesses, a hairdresser, doctors' offices and clinics) holding no patient health data; then
  the wider job-type census in order of sure wins. Every finding is checked against the existing documents, code, pull
  requests and plans. Every proposed packet says plainly what it is, what it does, why it matters and which packets it
  relates to. This sets an order only: nothing proposed is admitted or released (D-398 and D-403 hold), and the full
  research documents are private with the owner (index: `docs/reconstruction/research/RESEARCH-2026-12-04.md`).
- Master timeline (D-405; owner, 2026-12-04, #273 7420565355: "Go ahead, accept, proceed as recommended"): the timeline
  and packet map are generated (`node scripts/agent-memory/master-timeline.mjs`); building follows timeline order, Claude
  lane first; five conflicts took their recommended defaults (D-405 (b)), which the owner may override; the 17 packets
  the owner accepted with the pack are follow-up rows since docs wave P40 (R&D needed; none released). After any change to the
  ledger, a plan or V1-STATUS, re-run it and `--check` it: no workflow does yet.
- Private briefs (owner, 2026-12-04, after a brief was lost a third time: "please ensure you rebuild it and make it
  accessible", "save them to the google drive"): a private brief is written to a file, saved to the owner's Google
  Drive through the Drive connector, and sent to the owner as a file in the same turn; never kept only in chat. A lost
  brief is rebuilt from two fresh reviews of the code at the reviewed head. On #273 only its name, date and head.
- Everything needed to continue must be pushed to GitHub (owner, 2026-11-22: "ensure every step of the way our work
  is accessible so that it can be continued by another account or software").

## 2. Rulings not yet on main

D-411 (OWNER-DIR-E4-SPEC-AND-SERVER-LANE-START, owner, 2026-12-05, shortly before 19:43Z, in the owner's Claude session,
"Yes and yes"; recorded on #273 7444223174): (1) the owner OKs the journey E4 spec change for VAT-BASICS-WEB, which goes
to two lens reviews with its wave hold unchanged; (2) the owner approves starting the server lane now for L3 and the
other server rows. The order of work is the Claude lane's work order #273 7444225908, not the ruling. It admits no new packet. It is in
`BUILD-MAP-001.md` section (g), on main since docs wave P46 (#500). Everything to D-411 is on main
(D-408 and D-409 with docs wave P41, #480; D-410 with docs wave P43, #487; D-411 with docs wave P46, #500). Docs waves P44 (#489), P45 (#491), P47 (#512),
P48 (#515), P49 (#517) and P50, and the M1 status reconciliation (#513), carry no ruling.

## 3. Work in flight (what git on main cannot show)

Main is at `2f4729bb5` (the merge of #520). The ledger holds every row; this table is the summary. Merged on
2026-12-04 and 2026-12-05 and dropped from this table (evidence in the ledger rows and the PRs): everything to V1-FU-CONTACT-EDIT-DOOR
#479 (`1e20f1207`) and docs wave P41 #480 (`ced35490b`), then docs wave P42 #481 (`96353aa6a`, RETURN #273 7437419145),
V1-FU-E2E-B1-SAVE-RACE #482 (`9fedde29f`, reviewed head `701f45b53`, RETURN #273 7437611401), V1-QUICK-SALE-WEB #483
(`3681b57d7`, reviewed head `7e0ee5473`, RETURN 7436939591), V1-CLAIM-LOOP-WEB #484 (`5976d5ad0`, reviewed head
`0bf75d2e4`, RETURN 7436870344) and V1-FU-E2E-B6-ARCHIVE-RACE #485 (`43e632440`, reviewed head `7276bee2d`, RETURN
7438213283), V1-FU-QUICK-SALE-MONEY-IN #486 (`8add0b8b5`, reviewed head `5b347eec3`, RETURN 7439090078),
docs wave P43 #487 (`48a8a84ce`, reviewed head `6f4464782`, RETURN 7439298794), V1-FU-GENOME-TS-FIGURES #488 (`f21203745`, reviewed head `c4569bc4b`, RETURN 7439592047), docs wave P44 #489 (`7cc678950`, reviewed head `0498dc3d1`, RETURN 7440841552) V1-FU-E2E-COVER-HELPER-SCROLL #490 (`84f235af2`, reviewed head `31fed3c95`, RETURN 7441251599; F9 green in both jobs at run 47545438292, so FU-E2E-F9-PLACE-ORDER-COVERED is done), docs wave P45 #491 (`99d570085`, reviewed head `2e500a886`, RETURN 7441968751), FU-E2E-G5-CART-QTY-PHONE #493 (`ec0ea0784`, reviewed head `beec73dbc`, RETURN 7442045862; in progress until a live run after the merge shows G5 green), FU-E2E-COVER-SPEC-MARGIN #494 (`a24afd9ce`, reviewed head `028c4d21e`, RETURN 7443281171) and FU-SERVER-TEST-TS-FIGURES-SWEEP #495 (`6698dbdac`, reviewed head `ee6e11ff6`, RETURN 7443503128); then FU-WEB-CONTACT-REREAD-ARIA-RACE #496 (`9b09f9c6a`, reviewed head `8826adcef`), FU-E2E-SWEEP-OPENCART-STILL #497 (`692e6ff45`, `cb5915e88`), FU-E2E-RATCHET-ABORTSIGNAL #498 (`0a8be14b6`, `ca1ff85f3`), FU-SERVER-TEST-ID-NEEDLES #499 (`1cf00614f`, `7b6731085`), docs wave P46 #500 (`e99062eb0`, `8fe571deb`), FU-E2E-F7B-DEPOSIT-PENDING #492 (`0da9aa75b`, `e1cfd3194`), FU-E2E-RATCHET-BYPASSES #501 (`6f69f095b`, `116fb30dd`), FU-SERVER-TEST-ID-MASK-LITERAL-KEY #502 (`26a3557b3`, `c9010cb9a`), FU-CI-SPEC-SUITE-THROW-EXITS-0 #504 (`cfe8e59af`, `e04f7ddb0`), FU-E2E-F7-SETTLE-HARDEN #503 (`07bebc97f`, `740788b61`), V1-SWP-STORE-FRAME round 2 #505 (`9380c3bed`, `9300fcbb9`), FU-CI-SUITE-PROBE-HARDEN with FU-E2E-RATCHET-BYPASSES-2 #506 (`e43c87add`, `02e61d674`), FU-WEB-MONEY-OVERVIEW-RECS-CRASH #507 (`d02603123`, `035d468a8`), FU-WEB-TODAY-DUE-PERMISSION #508 (`17dd2db2e`, `3c3d1f39f`), FU-E2E-SETTLE-READINESS #509 (`34e3ddd4e`, `15dc050fc`), FU-E2E-LINT-FLOATING-PROMISES #511 (`b6e282728`, `4fe59ebca`), docs wave P47 #512 (`55144cfe3`, `8bd3abf1f`, RETURN 7449423697), the M1 status reconciliation #513 (`7c9354cad`, `685e9495f`, RETURN 7449957839; eleven retro alias rows, the re-done checks, `g_alias_5_acknowledged` 13 to 5) and TOF-TIER-PRICING-WEB #514 (`c838398b2`, `c8f4ecca9`, RETURN 7450298415; seven review follow-ups FU-TIER-* and FU-CONTACT-SCHEMA-PRICING-TIER, owner question OQ-TIER-LOOKUP-FAIL-FALLBACK; four more rows from the reviews' minors in docs wave P49), docs wave P48 #515 (`ce900d639`, `68be1aebd`, RETURN 7451105026) and SWEEP-RERUN-S2 #516 (`36dc23cf7`, `e0cde49d3`, RETURN 7451744325; follow-ups FU-S2-01, FU-S2-02, FU-S2-03, FU-S2-05), docs wave P49 #517 (`7bdc446c0`, `74a04991a`, RETURN 7452337702), W11-WEB-ACTION-DETAIL-WRAP #518 (`9542caf67`, `92653317a`, RETURN 7452416773), FU-QES-JOURNEY-D1-PHONE-RACE #519 (`16d4a9927`, `156191ef6`, RETURN 7452663143) and SWEEP-RERUN-S3 #520 (`2f4729bb5`, `9d301871f`, RETURN 7453743043; follow-ups FU-S3-01, FU-S3-02, FU-S3-03); RETURNs and MERGED notes in the ledger rows. #503 failed the Windows proof suites job once on an hourly-sweep test it does not touch and passed on one re-run (FU-CI-WIN-HOURLY-SILENT-EXIT). #482 and #484 each failed the Windows proof suites job once on a test they do not touch and passed on one
re-run (FU-WIN-ORCHESTRATE-CLI-EXIT1).

| Work | Branch | State | Next action |
| --- | --- | --- | --- |
| P441, P443, P444 (server lane) | `pkt/V1-P441-*` `379835f27`, `pkt/V1-P443-*` `daffcc988`, `pkt/V1-P444-*` `001a3d2f9` | R2 returned and sent back 2026-12-03 (reviews read, not run) | server lane R3 per #273 7388844706, 7388845113, 7388845596; then two reviews and the proof run |
| IA-012 A (server lane) | `pkt/IA-012-R5A-ACTION-BOUNDARY-CORE` `33c1a2f75` | R8 sent back 2026-12-03 (#273 7394957405); the R9 private brief was rebuilt 2026-12-04 from two fresh reviews (verdict REJECT, MAJOR findings) and saved to the owner's Drive | server lane R9 per `IA-012-R9-PACKET-A-FIX-BRIEF.md` (owner relays it); `OQ-TG18H-KEY-LEG` answered by D-404 (5), option (a) of the private brief |
| IA-012 B1, B2 (server lane) | `pkt/IA-012-R7B1-*` `402d05e22`, `pkt/IA-012-R7B2-*` `32e8977c5` | returned (R7) | Claude lane reviews against the private B brief |
| Blueprint legal ownership and pool contention (server lane) | `pkt/V1-FU-BLUEPRINT-LEGAL-OWNERSHIP` `1efeab052`, `pkt/V1-FU-BLUEPRINT-POOL-CONTENTION` `7e2234fcd` | both sent back 2026-12-03 (reviews read, not run; #273 7392015145, 7392015547) | server lane R3 of LEGAL-OWNERSHIP (one blocker; D-402 (1): restore the assertion), then POOL-CONTENTION R2; then two reviews and the proof run |
| JOURNEYS-GREEN (Claude lane, web) | none open | claimed: 2 red at run 47583059387 (E4 L3), recorded in docs wave P47; both wait on the server lane | resume row 1 |
| FU-E2E-H1-F1-REGRESSION (Claude lane, web e2e, P0) | `pkt/V1-FU-E2E-H1-F1-REGRESSION` `36d0c2723` | returned: round 1 correctness REJECTED (journey sleep ratchet), fixed; round 2 CONFIRMED by both lenses; RETURN #273 7436695126; the branch also carries the G9 commit `7c572269d` | waits: waves after V1-FU-REPORTS-ZONED-RANGE-SERVER merges |
| VAT-BASICS-WEB (Claude lane, web, P0, E4) | `pkt/V1-VAT-BASICS-WEB` `7c6fe04b0` | round 1 at `eddc56731`: correctness CHANGES_REQUESTED (the E4 spec repair was not on the branch), security CONFIRMED; round 2 both lenses CONFIRMED at `7c6fe04b0`, RETURN #273 7444801091; security note FU-SERVER-VAT-NUMBER-FORMAT (LOW) | waves only after V1-DECIMALS-SERVER merges (D-411); merge main and re-run the gates first |
| QUICK-SALE-SERVER, FU-REPORTS-ZONED-RANGE-SERVER, DECIMALS-SERVER (server lane, P0; D-408, D-411) | `pkt/V1-QUICK-SALE-SERVER` `598440b64`, `pkt/V1-FU-REPORTS-ZONED-RANGE-SERVER` `44e22b4d2` (RED test only), `pkt/V1-DECIMALS-SERVER` `9aef41eaf` | ready; the server lane started under D-411 but has not ACKed on #273 (as gathered for docs wave P50, 2026-12-06) | the owner pastes the server-lane start block; then the server lane, in the order of work order #273 7444225908; IA-012-A R9 when a slot is free |
| V1-STATUS-RECORDED-DELIVERY part 2 (Claude lane, gate) | none | waits on OQ-ALIAS2-02 | build the delivered_by route once ruled |
| Done on main but not countable yet | none | eight packets are delivered on main, but no route of today counts them (their commits are `ci:`, `test`, `docs:`, carry no conventional type, or name the id only in the body or as P3): FU-VITEST-DECORATOR-METADATA, TOF-CI-PYTHON-HARVESTER, RR-INDEX-COVERAGE-REPORT, FU-NMS-SERVER-METADATA, RR-OWNER-RULINGS-RECORD, FU-OVERLAY-LAYER-TABLE, SWEEP-RERUN-S2 (merged in #516) and SWEEP-RERUN-S3 (merged in #520; for each, the write set is one docs file and the commits are `docs:`; a docs wave record counts for nothing). FU-PRESENCE-REVENUE-SCOPE is delivered too (P100), but its plan write-set glob misses `modules/site/presence/` (a plan change) | they read todo until OQ-ALIAS2-02 is answered and part 2 (`delivered_by` on a VERIFIED check) is built; do not rebuild them |
| FU-S3-02 (Claude lane, web, P1, major: the Sales KPI strip) | `pkt/FU-S3-02` `ff9faa952` | R&D done (RND-SALES-KPI-STRIP-TRUTH, landed in P50); built; RETURN #273 7455511781; wave PR #521 open on auto-merge; CI hit FU-SERVER-TEST-AWARENESS-DATE-TIE (a server test #521 does not touch) | CI green at the exact head, merge under D-239, record it; then FU-S3-03 |
| V1-FU-WEB-SHELL-ROOT-SCROLL (Claude lane, web, S; folds in FU-S2-03) | `pkt/V1-FU-WEB-SHELL-ROOT-SCROLL` `dc1914804` | R&D done (RND-SETTINGS-ROOT-SCROLL, landed in P50); built; RETURN #273 7455521561; wave PR #522 open on auto-merge | CI green at the exact head, merge under D-239, record it |
| FU-PRODUCT-FORM-LEAVE-WHILE-SAVING (Claude lane, web, M, P1) | local, not pushed | building: both lenses CONFIRMED earlier heads; a last commit and the live proof pending | finish, push, RETURN on #273, wave PR |
| Docs wave V1-DOCS-P50 (Claude lane, docs) | `docs/v1-docs-p50` (local, not pushed) | built: ledger: #517 (row V1-DOCS-P49), #518 (W11-WEB-ACTION-DETAIL-WRAP), #519 (FU-QES-JOURNEY-D1-PHONE-RACE done) and #520 (V1-SWEEP-RERUN-S3) merged; FU-S3-01 to FU-S3-03; the two R&D records copied verbatim from `rnd/fu-s2-03-root-scroll` (`4cd4347b1`) and `rnd/fu-s3-02-kpi-strip` (`ca483d597`); FU-S2-03 R&D done and row V1-FU-WEB-SHELL-ROOT-SCROLL; FU-SALES-REFUSED-PAGE, FU-COMMERCE-STATS-CACHE-WRITERS, FU-COMMERCE-HEALTH-ROUTE-AUTH; the review minors; this file, generated files | push, two reviews, docs wave PR, merge under D-239 |
| FU-ARCH-MAP-REFRESH (Claude lane, docs, P2) | `pkt/V1-FU-ARCH-MAP-REFRESH` `b7fdb69b1` (local, not pushed) | the maps regenerated by the scanners at main `55144cfe3`; security CONFIRMED; correctness CHANGES_REQUESTED only on authority: D-394 answered OQ-STATE-27 "yes, after 3k lands" and wave 3k never merged | waits on the owner: OQ-ARCH-3K-WAIVER (recommended: yes); then cite the ruling, regenerate at the then-current main if it moved, re-confirm both lenses, push and wave |
| Workforce Atlas (Claude lane, docs; D-410) | none yet | sources surveyed (schema proposal, role seed, source inventory; private working notes, not in the repository) | the Atlas data file in the repository, public-safe fields only, after v1 work in hand |
| Docs wave V1-DOCS-P51 (Claude atlas lane, docs; owner ruling LC-D52c of 2026-12-12, Workforce Atlas lane, recorded outside this repository) | `claude/wizardly-meitner-r8933l` | built 2026-12-12 on main `8c73a95f9`: two server-lane follow-up rows from the Atlas WP8 product map and research packet RP-DOSSIER-PURPOSE, FU-ATLAS-HUMAN-APPROVAL-NOT-HUMAN (U1, P1) and FU-ATLAS-VOICE-BOOKING-UNVERIFIED (U2, P2), both R&D needed; generated files; ACK #273 7641359046. This row only: the rest of this file is as last written on 2026-12-06 | two reviews, docs wave PR, merge by the owner or under D-239 |
| FU-GENOME-EVOLUTION-SURFACES (server lane, P0) | none yet | follow-up, R&D done (RND-M 6.2) | the owner relays it to Antigravity; then two reviews |
| Deploy by approval, then the redeploy of current main (`DEPLOY-dd6fdb05a`, retitled) | on main | bootstrap not done; last confirmed production `5547810c` | owner bootstrap through the PC session, first run watched; then the owner deploys current main, which carries the security-relevant fixes `86c115ef8`, `8cc6fd8e5` and `0c4115d25` |

How every proof was run is in `docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md`.

## 4. Open questions waiting for the owner (ask together)

The list is `owner_queue` in `WORK-LEDGER.json` (status `open`); `NEXT.md` prints it. Under D-399 every question with
a default took it. Open on 2026-12-06 (53 in the ledger: OQ-TODAY-QUEUE-SECTION-SCOPE added in docs wave P47, OQ-ARCH-3K-WAIVER and OQ-TIER-LOOKUP-FAIL-FALLBACK in docs wave P48, OQ-S2-PART-PAID-REMINDERS and OQ-ATTACHED-ASSETS-DRIVE in docs wave P49; none added in docs wave P50; the bullets below list the open ones and the recent answers):
- **The Claude lane waits on five rulings (2026-12-06):** OQ-ALIAS2-02, OQ-ARCH-3K-WAIVER, OQ-TIER-LOOKUP-FAIL-FALLBACK,
  OQ-S2-PART-PAID-REMINDERS and OQ-ATTACHED-ASSETS-DRIVE (each below). For OQ-ATTACHED-ASSETS-DRIVE the owner's answer
  should also say whether a history purge is needed (docs wave P49 review note).
- **New in docs wave P49 (2026-12-06):** OQ-S2-PART-PAID-REMINDERS: a part-paid invoice's row menu offers both
  "Remind" (WhatsApp, with the balance) and "Send reminder" (email); should it offer both? Default: unchanged until
  ruled; recommended: keep both (different channels), and the sweep step selects the exact name (FU-S2-02).
  OQ-ATTACHED-ASSETS-DRIVE: which files in the tracked attachments folder (`attached_assets/`) move to the owner's
  Drive and stop being tracked (D-390, D-410), and which stay? Default: no change until ruled, nothing in the folder is
  moved, untracked or deleted; no recommended answer (the owner's material). It holds FU-ATTACHED-ASSETS-DRIVE-REVIEW
  (P1), which the generated map now shows as waiting on an owner answer, not ready to code.
- **New in docs wave P48 (2026-12-06):** OQ-ARCH-3K-WAIVER: waive D-394's condition "after 3k lands" for
  FU-ARCH-MAP-REFRESH so the refreshed maps (regenerated at main `55144cfe3`) can merge now? Default: no change until
  ruled; recommended: yes. OQ-TIER-LOOKUP-FAIL-FALLBACK: when the client price lookup fails after a change of client,
  fall back to the catalog price (with a note) rather than keep the previous client's tier price? Default: unchanged
  until ruled; recommended: fall back.
- **Still the one that unblocks counting:** OQ-ALIAS2-02 (V1-STATUS-RECORDED-DELIVERY part 2): seven packets delivered
  on main read todo until it is ruled (section 3, "Done on main but not countable yet").
- **New 2026-12-06 (with a default):** OQ-TODAY-QUEUE-SECTION-SCOPE: a staff member without operations access still sees Today's Command Queue section with its "No operations access" note (D-40, D-96); hide it, as Due this week now is (#508)? Default: unchanged until ruled; recommended: hide it.
- **With no default (facts only the owner has, asked in the private fielding form):** OQ-HB-03 (counsel and
  advisers), OQ-HB-10, OQ-HB-11, OQ-HB-12 (operating facts and starting data), OQ-STATE-19 (two production settings; on 2026-12-05 the owner said the
  facts are not known to them, and the Claude lane recommends treating both RR packets as P0 until shown otherwise; open),
  OQ-SPEND-BATCH4 (spend-approval facts; blocks V1-E4-POLICY-STATES).
- **Answered 2026-12-05 by D-409 (OWNER-DIR-OQ-BATCH-2026-12-05, #273 7436361548, "B&C. All recommended"), 15
  questions, each as recommended:** OQ-AUDIT-ADMIN-R0-FIXTURE (the fixture line an AMEND row, the new manifest an
  addition), OQ-R0-RACE-BARRIER-MECHANICS, OQ-IDENTITY-RACE-WAIT and OQ-TLP-D11-BOUND yes (mechanics only, titles and
  assertions unchanged, each change one r0_register AMEND row in its packet); OQ-TG18C-TITLE-MANIFEST is NOT answered
  (the title and manifest change was not put to the owner; #273 7436578275): it stays open and IA-012-A R9 leaves the
  title and manifest untouched; OQ-IA012-HUMAN-ROUTE
  and OQ-IA012-LOOP-SENDS as the private brief recommends; OQ-SALES-ORDERS-WRITE-ACTIONS keep; OQ-CONTACT-BIRTHDAY-FIELD
  yes; OQ-QUOTE-EDIT-AFTER-SEND drafts only (expiry extension excepted); OQ-QUOTE-SEND-REMOVED-CUSTOMER refuse with a
  message; OQ-STORE-STOCK-COUNT low stock only; OQ-SOW-ORDER-CURRENCY the order's currency; OQ-BPM-PAYLINK-HOSTS own
  origins and named providers; OQ-KPB-NEXT-DAY the coming Friday; OQ-GUARD-BRIEFING-CARD no card in v1. New
  follow-ups: FU-CONTACT-BIRTHDAY-FIELD, FU-STORE-STOCK-COUNT-LOW-ONLY, FU-QUOTE-EDIT-DRAFTS-ONLY,
  FU-QUOTE-SEND-REMOVED-CUSTOMER-SERVER. Noted with it: for GATE-OWNER-TEST the owner will run the journeys.
  Earlier answers (D-401, D-402, D-404) are in the ledger rows.
- **Open (2026-12-04):** OQ-RND-P-01 (one AI action, one charge) and OQ-RND-P-02 (background AI work at a limit); the
  both have defaults that permit spend, so they wait for the owner and block packet B of RND-P (packet A, the
  census, may proceed once P443 R3 is merged). The site-level detail of RND-P is in a private brief with the owner
  (`RND-P-KEY-DIRECT-GATEWAY-METERING-PRIVATE-BRIEF.md`), not in the repository.
- **Open, process and review questions of 2026-12-04:** OQ-WORKFLOW-TEMPLATE-TOOLS, OQ-ALIAS2-01, OQ-ALIAS2-02
  (blocks V1-STATUS-RECORDED-DELIVERY part 2).
- **Open, priority arenas and alignment audits (D-407; each restrictive until ruled; detail private, with the
  owner):** OQ-A1-R0, OQ-A1-MKT-00, OQ-A1-R1 to R4 (Arena 1); OQ-A2-01 to 07 (Arena 2; OQ-A2-02 touches the v1 launch
  track); OQ-ALA-R1, R3, R4, R8, R9 and OQ-ALB-01 to 03 (alignment audits).
- **Open from docs wave P31 (with defaults):** OQ-E3-01 to OQ-E3-05, OQ-E4-01 to OQ-E4-04, OQ-KMA-01 to OQ-KMA-04;
  and OQ-GENOME-F7 (private D-233 display question, owner call).
- **Standing rule for a new question with a default, until the owner answers:** a default that restricts holds now
  and a returning packet is reviewed against it; a default that permits or adds something waits. `NEXT.md` prints a
  count "on their default until ruled"; read it with this rule.
- **Owner call, no default:** an amended-away commit of the P161 branch is still fetchable from the public remote
  (follow-up FU-P161-ORPHAN-COMMIT): ask GitHub to purge it, or accept. The same call covers the old pre-squash
  commits of the docs branches for waves P29 and P30 and of the phase-6 designs branch (follow-up
  FU-DOCS-P29-ORPHAN-COMMITS) and two replaced commits of the docs wave P39 branch (follow-up FU-P39-ORPHAN-COMMITS);
  detail and ids with the owner.
- **Lesson (2026-12-04):** a record about an open gap is reviewed by the security lens BEFORE its
  branch is pushed; site-level detail of an open gap goes to a private brief held by the owner, and the public
  ledger never says where such detail was. A public branch cannot be unpublished; a rebuild only removes the ref.
- **OQ-PROOF-MUTATED-TIMEOUT** (from M214): a proof stopped by its timeout once the defect is restored still counts
  LIVE. Recommended: treat it as HARNESS unless the manifest declares the timeout as the expected failure.
- **Owner items of 2026-12-05 (no question id unless named):** reconnect Vercel; plan owners for journey steps H1 and
  F1 (census rule 2); OQ-TG18C-TITLE-MANIFEST; OQ-STATE-19; raise the Claude-lane WIP limit to 6
  (`_about.wip_limits.claude` is 3); ask GitHub Support to purge the orphaned commits (above); delete the superseded
  branch `docs/v1-docs-p41-census` (`2d287cb26`; the cloud session's proxy refuses ref deletion; FU-BRANCH-P41-CENSUS-DELETE);
  the scope of FU-QUICK-SALE-REFUND. The E4 spec OK and the server-lane start were answered by D-411 (#273 7444223174).
- **Owner actions that follow D-399 answers:** OQ-RND-F-02 (turn on private vulnerability reporting in the repository
  settings) and OQ-RND-H-01 (set a production DSN only once Sentry is on the processor list).

Format: `docs/development/agent-memory/OWNER-QUESTION-FORMAT.md`. Release 0 evidence changes only by an owner ruling.
Older numbered questions (1 to 50) are in this file's git history and on #80.

## 5. How to work here (learned the hard way)

The procedures themselves are in `docs/development/agent-memory/WAVE-RUNBOOK.md`. Kept here: what is specific to
this machine and this week.

- Node 22.23.4 at `/opt/node-22.23.4/bin` (the `keyflowos` environment's setup script installs it; put it first on PATH). Load env for DB tests: `set -a; . /home/user/KEYFLOWOS/.env; set +a`.
- One local Postgres and Redis: never run two DB suites at once, never edit a worktree while its suite runs. After a
  worker restart, `service postgresql start; service redis-server start`. An ECONNREFUSED run is not a result.
- Proof at a head: `rm -f dist/.tsbuildinfo; pnpm build; pnpm vitest run; pnpm proof:release0 -- --skip-build` in
  `apps/server`. Web: set NEXT_PUBLIC_API_BASE_URL and NEXT_PUBLIC_SITE_URL, `npx next typegen`, `npx tsc --noEmit`,
  `pnpm vitest run`, `pnpm lint --max-warnings 26`. tsc needs `NODE_OPTIONS=--max-old-space-size=6144`.
- Branch-divergence gate: a PR may differ from main by at most 25 commits and 50 files. Compact each packet into one
  tests-only RED commit and one fix commit (`scratchpad/compact.sh` shows how; the steps are now in the runbook);
  keep full history on the pkt/* branch. Release 0 evidence edits ride the fix commit. `.agent-control/*` stays at
  main's copy in wave PRs.
- Release 0 manifests bind cases exactly: new tests go in new spec files. Never edit a Release 0 evidence file without
  an owner ruling.
- Plan premises can be false (three were today): check what a packet says about the code before building on it, and
  trace callers before claiming who is affected.
- A reviewer's acceptance is by reading unless it says it ran something; re-run suite and R0 yourself at the wave head.
- Worktrees are disposable: every branch named in section 3 is pushed to origin, except those marked "local, not
  pushed" (as of docs wave P50: `pkt/V1-FU-ARCH-MAP-REFRESH`, `docs/v1-docs-p50` (it carries copies of the two `rnd/*` records) and the FU-PRODUCT-FORM-LEAVE-WHILE-SAVING build),
  which exist only in this session's container until pushed. A fresh session recreates what it
  needs with `git worktree add <dir> origin/<branch>`. Nothing in this file depends on one container.
- The account's usage limits are shared by all sessions: hold three child sessions at most while on Opus, and keep
  reviews to the diff.
- The v1 packet list with status, for the owner: https://claude.ai/artifact/Mndtokmke47nFSMcsYhHiC (published 2026-12-03 by the second
  account from V1-STATUS.json and WORK-LEDGER.json; the first account's page, 3jRzGxzXvPXtVZeRoJuraK, is no longer updated). A page is
  private to the account that made it: a later account publishes its own and replaces this link.
- Gather #273 from the time of the previous tick's gather, not from the time that tick ended. On 2026-12-03 two
  RETURNs (IA-012 A R8 at 16:59Z, P161 at 17:14Z) arrived while a tick was working, and the next tick read comments
  only from 17:40Z, so both waited six hours. Each tick writes its gather time in its PROGRESS note; the next reads from there.
- The status scripts read main's whole history. In a shallow clone `status.mjs` reports a wrong count without an error (21 done, not
  276, at depth 1 on 2026-12-03): run `git rev-parse --is-shallow-repository` first and fetch main in full if it prints `true`.
  `programme-status.mjs` reads `origin/coord/board:BOARD.md` and drops the whole board section without an error when that ref is
  missing (254 rows on 2026-12-03): run `git fetch origin '+refs/heads/coord/board:refs/remotes/origin/coord/board'` first and check
  that `board_included` is still true.
- Private briefs on the owner's Drive and the private fielding form are not readable from the second account: the owner pastes the
  brief or the answers into the chat (never on #273).

- Release 0 and the server suite need `.env` loaded in the shell that runs them (`set -a; . ../../.env; set +a`);
  without it a database suite fails to start and R0 is REJECTED for no product reason.
- Never chain proof runs with a waiter that greps a log for words a previous run also printed ("chain finished at"
  matched "previous chain finished at"): another run checked out a different head mid-suite. Run heads in one strict
  sequential script that checks the head before and after each step.
- A container restart stops Postgres and Redis. Check `pg_isready` and `redis-cli ping` before every proof run.
- jsdom cannot show React event timing between the capture and bubble listeners: a menu closed in the capture phase
  passed its unit test and broke every menu item in a browser. Menu, focus and animation changes need the live run.

- Lesson from #476 (2026-12-04): a pull request run and the merge queue run can disagree on guard G-ALIAS-5. On the
  pull request the wave is pending and left out; on the queue commit it reads merged, and a packet that owns a journey
  step recorded red is then held in progress and counted. Before queueing such a wave, record its check in a docs wave
  that merges first (FU-G-ALIAS-5-JOURNEY-HELD).
- Lessons from 2026-12-04 (#473 to #476): when a ruling says the plan takes an edge or a row "in the next docs
  packet", that docs wave must carry it or a follow-up row for it: D-300's two edges were never added, a child built
  SALES-ORDERS-TAB without the store gate and only a lane review caught it (fixed in docs wave P40). Agents working
  at the same time each get a private scratch subfolder, database, Redis database index and ports
  (`LIVE-PROOF-RUNBOOK.md` section 4): two investigations overwrote each other's files in the shared scratch folder.
  In a fresh worktree `pnpm db:generate` can replay another worktree's turbo cache hit and generate nothing
  (FU-TURBO-DB-GENERATE-CACHE): run `npx prisma generate` in `packages/db`.
- Lessons from 2026-11-25/26: two packets confirmed alone can still clash in a wave, so never skip the wave proof;
  match tests on href or exact names, not link text; a container restart kills local agents (read their transcript's
  last report, then use fresh reviewers); the server build needs an 8 GB heap; when main moves while a wave PR waits,
  merge main in (a push cancels the old CI run, whose verdict then fails closed); after any docs merge, grep for
  conflict markers before committing (`git grep -n '^<<<<<<< '`): one slipped into this file on 2026-11-26.
- Lessons from 2026-12-01 (M175 to M199): before a RETURN, run the whole unit suite (not only the touched folders;
  `flow-tool-registry.ts` cites guards by line number), `typecheck:tests`, the touched integration suites and
  `node scripts/proof-admission/run-manifests.mjs --only <manifest>` for any manifest suite it touches; a concurrency
  test must not read lock state and statement text from one sample; a new advisory can fail every head, so check
  `pnpm audit --audit-level high` when the Security Scan goes red.
