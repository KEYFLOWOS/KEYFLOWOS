# Orchestrator state (live checkpoint)

Last written: 2026-12-01 ~22:10 UTC by the Claude lane (`session_01TnVBvFAnsdkiqtdcH2kV3W`, Claude Code). Main
`5547810c` (M177 merged). **Production runs `5547810c` (owner redeploy 2026-12-01 14:39 to 14:49 UTC through the deploy-only key; health check ok; one migration, `20261130000000_business_public_listing`; no drift against main at that time).** The plan of
execution is `docs/reconstruction/EXECUTION-PLAN-001.md` (D-378). Rewrite in place on every merge, packet return or
owner ruling; never append. What you remove stays in git history and on issues #80 and #273.

Purpose: everything a fresh session, on any account or tool, needs to carry on the v1 programme without the
conversation that produced it. Read `docs/development/agent-memory/README.md` first.

**This file holds only what cannot be generated.** Who does what next lives on the live board: `BOARD.md` on branch `coord/board`, one owner per row. The checklists every lane ticks are in `docs/development/agent-memory/CHECKLISTS.md`.

| Fact | Where it lives |
|---|---|
| Which packets are done, counts, critical path, what is ready to start | `V1-STATUS.md` in this folder (generated: `node scripts/agent-memory/status.mjs`) |
| One packet's scope, rulings, write set, dependencies | `node scripts/agent-memory/bundle.mjs <PACKET-ID>` |
| Rulings | `docs/reconstruction/BUILD-MAP-001.md` (rulings given after the last rulings commit: section 2 below) |
| How to brief a worker, review a return, build and merge a wave, ask the owner | `docs/development/agent-memory/` |
| What happened, in order, with evidence | GitHub issue #80 (control room) and git history |

## 0. Current state: the next session starts here (2026-12-02 ~13:15 UTC)

**Start here (D-391; loop: scheduled task `trig_01PhJSJn65YApLpraZieHNih`, every two hours into this session): `node scripts/agent-memory/status.mjs && node scripts/agent-memory/next.mjs && node scripts/agent-memory/roadmap.mjs`, then read
`docs/reconstruction/handoff/NEXT.md` (what to do now) and `ROADMAP.md` (the whole programme on one timeline). Work in flight, follow-ups and owner questions live in
`docs/reconstruction/WORK-LEDGER.json`; edit the ledger on every state change, never only this file.**

**Update 2026-12-02 (it supersedes the IA-012 lines below).**
- **IA-012 R6** (RETURN #273 7329446826): Packet A `4f8ee5e9f` and Packet B `495dc23f2` both CHANGES_REQUESTED x2 (#273 7346466189).
  Private R7 briefs: `key-audit-private/IA-012-R7-PACKET-A-FIX-BRIEF.md` and `...-PACKET-B-FIX-BRIEF.md`, both on the
  owner's Drive (unshared); the owner pastes the links to the server lane. Packet B must be split (84 files vs main):
  A, then B1 (intake, content, approvals), then B2 (proactive). Web work owed by the Claude lane after B lands is listed
  in the Packet B brief.
- **D-389 (answered 2026-12-02):** D-384 ruling 2 covers every KEY-originated send (chat tools and the inbox reply
  tool too); person-started sends keep working. `R6A-S1` is released to the server lane.
- **Rulings:** D-386 (24 `R23-*` packets enter the programme plan) and D-387 (maturity stages; five `KMS-*` items after a
  scan of main for existing work). Programme count: 1082 packets, 1533.5 points, 36.1% claimed, 22.4% proven.
- **Walkthrough with the owner:** batch 3 (disclosure register, ten legal defaults) is asked and waiting; batch 4
  (15 spend-approval questions) needs facts from the owner.
- **Redeploy of main `dd6fdb05a`** still waits for the owner to say "Deploy" in the PC session.
- **Board is stale** (last commit 2026-11-30): P446 shows todo though merged in M195; follow-up rows not yet added.
- Review queue after IA-012: P444, P161, P443, P441 (server lane must merge main in first).

1. **Read `docs/reconstruction/EXECUTION-PLAN-001.md` first** (D-378): the phases and the definition of done. The
   running count for the whole programme is `handoff/PROGRAMME-STATUS.md`
   (`node scripts/agent-memory/status.mjs && node scripts/agent-memory/programme-status.mjs` after every merge).
2. **Merged since the last rewrite:** M189 #402 (sweep S2: P338, P348), M175 #395 (V1-AR-ACCESS-2a under D-374 and
   D-379), M177 #396 (V1-AR-ACCESS-2b). The queue is empty. The owner redeployed main `5547810c` on 2026-12-01 (reported by the owner's PC session from
   `deploy.sh` and the health endpoint; the cloud session cannot reach production to check it independently).
   **Merged after the redeploy:** M191 #403 and M193 #404 (the two onboarding fixes), M197 #406 (race tests read lock
   state and statement text consistently; a test from M191 had failed once in the merge queue), M199 #407
   (V1-FU-WS-ADVISORY: ws raised to 8.23.x after a high advisory failed the dependency audit on every head), M195 #405
   (P446, server lane). Production is five waves behind main: **the owner has been asked to redeploy; M199 is a
   security fix.** **Server-lane reviews:** IA-012 R5 Packet A `df5a1ec9` and Packet B `d1a9fee5`: CHANGES_REQUESTED
   by both reviews each (#273 7321565048, 7323380125); private R6 briefs in `key-audit-private/` and on the owner's
   Drive; rulings D-384 and D-385 given. Queued for review: P444, P161, P443, P441 (main must be merged in first).
   **Lessons kept:** a concurrency test must not read lock state and statement text from one sample; before a RETURN
   run the whole unit suite, `typecheck:tests`, the touched integration suites and their manifests; a new advisory
   can fail every head, so check `pnpm audit --audit-level high` when the Security Scan goes red.
   **Owner rulings D-381 to D-385** (D-381 and D-383 answer all 35 programme questions; D-384 and D-385 are the IA-012, flow-authority and beta-store rulings); drafts for the owner are in
   `docs/reconstruction/programme-designs/` (the spend-approval starter is held privately, D-24).
3. **Owner rulings of 2026-12-01** (#273 7307273192; in BUILD-MAP): D-379, an invoice id alone opens nothing for a
   non-member, live link or not (built in M175: operators keep the id routes, customers use the token routes; no
   customer page used an id route). D-380, IA-012 approvals: a loop approval lasts until its settings change, the
   owner may self-approve, a designated approver's click is the approval. **Lesson kept:** run
   `node scripts/proof-admission/run-manifests.mjs --only <manifest>` locally before any RETURN that touches a
   manifest suite; and run the whole unit suite, not only the touched folders, when a fix moves lines in a large
   service file (`flow-tool-registry.ts` cites guards by line number; M175 CI caught a stale one).
4. **Programme plan (owner request, 2026-12-01).** `docs/reconstruction/PROGRAMME-PLAN-001.json` is a DRAFT for owner
   ratification: phases 6 to 8 cut into 356 v1-sized packets (201 firm, 155 provisional), each checked against main,
   with 35 owner questions (also in the session scratch `programme/OWNER-QUESTIONS.md`, sent to the owner). It
   releases nothing. Count at `5547810c`: 1006 packets, 1432.5 points, 38% claimed done, 23.5% proven. The cut's
   findings about the merged Stage 2 and 3 engines are on #273 (7309091443) for the server lane to answer.
5. **Owner's machine.** The owner's PC is reachable through a Remote Control session `session_01TnVBvFZiFvLXoVVSxdintS`
   ("KEYFLOWOS ops (owner PC)", environment `env_01EEJmDXNJZhPzGEiNYc1JRG`): send it tasks with `send_message`, read
   results with `list_events` (kinds `result`); it asks the owner in its own window before anything that touches the
   server or credentials. Done through it: D-332 settings checked (all on), Production environment restricted to
   `main` with the owner as required reviewer and admin bypass off, a deploy-only SSH key on the server (forced
   command: `ping` and `deploy`), and the four `DEPLOY_*` secrets in the Production environment. The server address
   is never written on GitHub.
6. **Deploy by approval (M181) is on main but not usable yet.** One-time bootstrap in `docs/DEPLOY_RUNBOOK.md`
   ("Deploy by approval"): a normal deploy of main, the server checks under the wrapper's clean environment, then the
   owner points the key's forced command at `scripts/deploy-by-key.sh`. The first run is done with the owner watching.
7. **Server lane (Antigravity).** IA-012 R4 `abe4d746d`: CHANGES_REQUESTED (#273 7298327385); its three rulings are
   given (D-380); the private R5 brief (`key-audit-private/IA-012-R5-FIX-BRIEF.md`) still has to reach the server lane
   through the owner. P446 `36e047e44`: CHANGES_REQUESTED, combined verdict #273 7303566542 plus addendum 7307273581
   (an order-dependent new spec). Re-review both when R5 and R2 return.
8. **Next for the Claude lane:** the redeploy check (drift) once the owner deploys; the owner's answers to the 35
   programme questions, then firm up the provisional packets; KEY-TOOL-DOMAIN-HIDE (D-350); phase 1 (FG-STATUS-MJS,
   re-verify the 139 uncertain packets); the journey gaps (P247, P278); bring `BOARD.md` up to date (it is behind
   main) and add the follow-up rows below; land this docs branch on main (D-347).
9. **Follow-up rows to add to the board.** From M181 and earlier: `deploy.sh`'s own CI gate should read the workflow
   run; a preflight that checks the Production environment settings; wrapper log-filing hardening; pin
   `actions/checkout` by commit; two specs that mock `bullmq` without a registry reset; the authority-inventory
   classifier stops early if its cursor row is deleted; a spec that leaves fake timers on (`test/unit.setup.js`);
   `rest-scope-census.spec.ts` long synchronous cases; Dependabot's 64 moderate and low advisories. From M189: the
   moved booking live spec runs four times (drop its own viewport loop); the default payment method can change when a
   slow gateway read arrives; accountant box focus after a refused send, unclosable while sending, 503 wording; stale
   spec paths. From M175: two other public routes still tell an existing invoice id from an unknown one without
   reading or paying anything (details private, D-24); campaign and ticket checkout closed answers pinned at unit level
   only; operator success on the id routes proven through harness identity only; whether starting a checkout by id
   should need revenue write (owner question); two web comments and three prose line citations are stale; a dead web
   checkout helper; the operator id read does not filter soft-deleted invoices. The two live specs M189 moved have
   not been seen green since the move.

## 1. Standing instructions from the owner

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
- Owner decisions are asked in batches with a recommendation first. Record each ruling on issue #80 as D-nnn at once.
- Agent memory layer (D-253, "Both, in parallel"): Track 1 is `docs/development/agent-memory/` and
  `scripts/agent-memory/` (docs and scripts only); Track 2 is a separate research session.
- KEY's memory system is built inside v1 once the owner approves the Track 2 design (D-254).
- Everything needed to continue must be pushed to GitHub (owner, 2026-11-22: "ensure every step of the way our work
  is accessible so that it can be continued by another account or software").

## 2. Rulings not yet on main

Every ruling to D-285 is on main (M16, PR #248). D-273 (Antigravity's FU-VITEST-DECORATOR-METADATA Release 0 AMENDs) is
referred to on the board but is not yet a row.
- **D-286 to D-290** reached main with M22's docs squash (merged 2026-11-26). Each is
  on #80 (OWNER RULINGS 7178159751; D-290 7178888690). Summary in section 4's last paragraph.
- **D-291 to D-298** (owner answers to questions 57 to 63, 2026-11-26) are on main (docs squashes of M30 onwards). D-291 `/api/admin/*` requires the admin sign-in (server packet P202);
  D-292 favorites strip and duplicate banner stay above the search; D-293 CLIENT reads "Client"; D-294 a tab reads
  KEY_DISABLED once, until reload; D-295 Release 0 AMEND of WOS-C01's final assertion only (TODAY-4BLOCK); D-296 the
  role presets stay read-only; D-297 board numbering and server rows for Antigravity; D-298 (owner question 63) Journey I2/I3/I4 leave TODAY-4BLOCK for P206/P205/P207.
- **P12 setup-only Release 0 AMEND approved** (owner, relayed on #80 7136747457).
- **The merge queue is on for main** (D-278, ruleset 28066634). Lanes enqueue and never merge directly. From a cloud
  session, GraphQL is refused: enqueue with `gh api -X PUT repos/KEYFLOWOS/KEYFLOWOS/pulls/<n>/ccr/auto_merge -f
  merge_method=merge`.

## 3. Work in flight (what git on main cannot show)

Main is at `d93e2ddf2`. Production runs `0a5cf2098` (behind; owner redeploy due).

| Work | Branch / PR | State | Next action |
| --- | --- | --- | --- |
| IA-012 (server lane) | `pkt/IA-012-R5A-ACTION-BOUNDARY-CORE` `4f8ee5e9f`, `pkt/IA-012-R5B-PROACTIVE-INTAKE-GOVERNANCE` `495dc23f2` | R6 changes requested x2 each (#273 7346466189) | owner ruling on D-384 scope, server lane R7 (A, B1, B2), re-reviews |
| P446 (server lane) | `pkt/V1-P446-KEY-CORTEX-DEAD-ROUTES` `36e047e44` | correctness changes requested; security review unfinished | finish the security review, post the combined verdict |
| Deploy by approval | on main | bootstrap not done | owner bootstrap through the PC session, first run watched |
| `wave/v1-docs-p19` | docs | rulings D-341 to D-378, this file, EXECUTION-PLAN-001 | land on main as a docs wave (D-347) |

How every proof was run (the server proof at an exact head, the web proof, live journeys and sweeps with the API on
`keyflowos_e2e`, browser RED at the base, and reviews in detached worktrees) is written down step by step in
`docs/development/agent-memory/LIVE-PROOF-RUNBOOK.md`. Any tool can repeat it.

## 4. Open questions waiting for the owner (ask together)

Format: `docs/development/agent-memory/OWNER-QUESTION-FORMAT.md`. Safe defaults apply until ruled, but never to Release 0 evidence: that changes only by an owner ruling.

1. FIN8 command-item mirrors show cash, burn and runway to operations readers; D-100 reads as no money signals without
   revenue read. Proposed packet: strip figures from the mirrors.
2. Runway rollout order. Default applied: W11-RUNWAY-LEDGER-CASH merges with W11-CASH-READERS-LEDGER and
   W11-RUNWAY-BURN-CURRENCY.
3. Other status-based money figures on the Sales screen (one small follow-up packet proposed).
4. `adjustInventory` and the Google Sheets stock apply bypass the D-139 reserved floor and lock (pre-existing; not
   cross-tenant). Proposed packet FU-STOCK-ADJUST-AND-SHEETS-FLOOR (P1); the Excel import movement should name its
   uploader (default: yes).
5. Should the agent-memory tests and `status.mjs --check` run in CI? (Default: not until asked.)
6. A cash shortfall on the command item ranks like zero cash (runway packet deviation). Should a shortfall rank
   highest? (Default: as built.)
7. Should the server's own storage host (`S3_PUBLIC_URL`) be exempt from the document-fetch guard when it is private
    (self-hosted MinIO)? (Default: keep refusing.)
8. Should a filtered general ledger's running balance start from the account's true opening balance instead of zero?
    (Default: as built, column labelled.)
9. Should `GET chart-of-accounts` (membership-only; names and codes, seeds defaults on read) require a module scope?
    (Default: unchanged.)
10. The memory design's own questions Q1-Q14 (`docs/intelligence/research/memory/OPEN-QUESTIONS-FOR-OWNER.md`), on their
    recommended defaults until ruled (D-257).

11. Should D-258 extend to the mirror doors (RevenueAction FIN_* complete/dismiss, command MONEY items complete/dismiss/
    bulk, command generate/auto-scan, signals resolve/dismiss) and refuse a non-member SUPER_ADMIN the intelligence scan?
    (Default: tracked, unchanged.)
12. Should a PARTIALLY_CREDITED invoice that still owes be remindable (D-260 counts it as sent; the gate refuses it)?
    (Default: refused.)
13. release0-live AMEND: contacts page h1 "Customers" (spec ~286, ~475)? (Default: h1 stays "Contacts", menu says
    "Customers".)
14. Should the menu fail open (show every hub) when the my-access read fails? (Default: yes; the server is the gate.)

15. The research index's 41 owner questions (`docs/reconstruction/research-recommendations/README.md` section 6 on
    branch `docs/v1-research-recommendations`): OQ-1 (MCP servers in production) and OQ-4 (bank access tokens in
    production) decide whether RR-MCP-TENANT-BOUND and RR-BANK-TOKEN-ENCRYPT become P0. (Defaults: as recommended.)

16. Store order lists/detail for members without revenue read: money-stripped rows (default), queue-status rows only,
    or none? Also: should store analytics routes require storefront read, and are checkout_complete counts and
    confirmed/shipped order counts "sales volume" under D-234? (Defaults: money-stripped rows; no storefront gate;
    counts visible.)
17. Should a failed KEY turn still save the member's question? (Default: no, as built.) Attachment caps 24k per file
    and 96k per turn, with a visible note to the member when truncated: acceptable? (Default: yes.)

18. Hand-written (MANUAL) timeline notes are visible to every member ("client paid $12,000" reaches bookings-only
    members): treat as revenue-owned? (Default: as built.)
19. Production facts that set two RR priorities: is MCP_REMOTE_SERVERS set in production (RR-MCP-TENANT-BOUND -> P0)?
    Are there BankConnection rows with access tokens (RR-BANK-TOKEN-ENCRYPT -> P0)?

20. **Ruled by D-272.2: the AMEND goes ahead only if the before/after shows a tightening; otherwise it holds.** (a)
    reads as a tightening (a bad email now gets its 400); (b) widens an expected message, so it holds unless the diff
    shows otherwise. Background: Turning DTO validation
    on in vitest broke two bound cases whose premise came from unvalidated tests: (a) crm-contact-duplicate "whitespace-
    padded email passes the DTO ... 409" (release0-landed.json): production answers 400 at @IsEmail. Default: restate
    as 400 (service trim still proven by the next case). (b) key-cortex-tenant-binding "SUPER_ADMIN naming no tenant is
    refused" on GET conscious/stream: still refused, no service called, but the message is the pipe's "Bad Request".
    Default: widen that route's expected message only. The packet also fixed a real production defect: every POST
    create-event (and ticket types with a sale window) was 400 (@IsISO8601 after @Type(Date)).
21. MEM-SEMANTIC-SIGHT gated the semantic backfill to settings:admin (STAFF were allowed before). Ratify? (Default: yes.)
22. With sells unknown (first settings read failed, nothing cached), a services business loses Schedule until refocus
    (FU-NAV-A1-CODEX-224). Differs from the "unknown hides nothing" rule for member levels. (Default: accept.)
23. RR-GATEWAY-TYPED-FAILURES: should an Anthropic 400 "credit balance is too low" count as exhausted quota (opens the
    platform circuit)? (Default as built: bad_request, not counted.)
24. MEM-TEMPORAL-MEMORY-ROUTES-SIGHT (orchestrator chose B): structured temporal memory rows now also apply the
    money/expense text taint and provenance rule, so a member with a partial module map (e.g. no crm) loses contact
    summaries and provenance-less pattern summaries; FU-TEMPORAL-FLOW-INBOX-SCOPE's v71w:515 expectation narrowed.
    Every-module readers and owners unchanged. (Default: B.)
25. RR-REDACTION-BY-CONTENT: ~9.6% of random 15-digit ids (and 17-digit platform ids) pass Luhn and become <card>,
    now also in KEY tool answers (externalPostId, platformId). Exempt *Id/_id keys from card matching? (Asked the lane
    to exempt them; confirm.) Also: add sk_live_, xoxp-, AIza prefixes?
26. FU-CORTEX-PATTERNS-SIGHT: KEY goals_create_plan plans as KEY_SYSTEM_ACTOR_ID, so an owner's goal plans lose money
    patterns (plans are readable business-wide). Plan as the turn's member instead? (Default: keep as built.)
27. Codex on #227: AGENTS.md asks architecture/ maps to be regenerated after architecture changes; CLAUDE.md forbids a
    programme-map refresh without authority. Approve one reviewed packet FU-ARCH-MAP-REFRESH for waves 3a-3k? (Default: yes, after 3k lands.)
28. MOUNT-QUOTES: Money's "Invoice" buttons and the hub's "Invoices & Pipeline" push a bare `?tab=pipeline`, which now
    opens Quotes. Repoint them to `/app/commerce/invoices`? (Default: a small follow-up packet repoints them.)
29. MOUNT-QUOTES: keep the explicit, confirmed bulk Delete on the Quotes list? (Default: keep; no status option deletes.)
30. MOUNT-QUOTES: FinancePipeline and the payment-record modal screen are now mounted by no route. Remove them, or
    remount the modal? (Default: remove in a follow-up.)
31. D-264: should the launch wait for the research (D-261) and memory (D-254) packets after all? (Default: no; they
    follow launch.) And confirm the precedence used in PR #230: where D-263 and D-264 differ on a research or
    memory packet that fixes KEY, D-263 wins, so KEY correctness fixes are on launch. Seven packets rest on it:
    RR-INTENT-PARSER-ONE-TOOL-LIST, RR-CORTEX-TYPED-RESULT, RR-LEARNING-OUTCOME-SEMANTICS, RR-REFLECTION-HONEST,
    FU-FLOW-SAVE-EXECUTED-TOOL-TURN, FU-OPENAI-FINISH-REASON, FU-CORTEX-EXECUTE-STRUCTURED-DTO (the rule and all 17
    moves: the plan's `wedge.correction_2026_11_24`). Under the same rule's tiebreak MEM-HONEST-RETRIEVAL,
    MEM-TEMPORAL-EMBED-DEDUP, MEM-CONSOLIDATION-CHECKPOINT and RR-UNDO-DURABLE stay on follow-on; say if any should
    be on launch. (Default: as applied.)
Questions 32 to 35 were ruled as D-277, D-276, D-278/D-279 and D-275 (section 2).

36. FU-ME-NOTIFICATIONS-SCOPE (D-276) leaves a settings-none member (front desk) with no menu path to the
    Notifications page's Push tab, the only place to turn on push for their own device (the push routes are every
    member's own). Move the push opt-in under My account in a follow-up? (Default: ship as ruled; follow-up proposed.)
37. Three follow-ups from today's reviews are in the plan as `follow-on` for you to assign or drop:
    FU-NOTIFICATIONS-PAGE-REFUSED, FU-STUDIO-PAGE-SCOPE, FU-E2E-MOCKED-SESSION-TOKEN. (Default: Claude lane after M11.)
38. An earlier session's pre-flight (A3) narrowed FU-OVERLAY-LAYER-TABLE's definition of done from "no z-index literal
    outside the table" to "no position:fixed z-index literal >= 30" without a ruling (found by M11's security
    confirmation). Keep the narrowing? (Default: keep, it is layering only; say if the full guard is wanted.) Two more
    follow-ups are in the plan as `follow-on`: FU-UNDO-TOAST-SIGNOUT, FU-FOCUS-QUEUE-PENDING-DELETE.
**Ruled 2026-11-25 (D-280 to D-283, #80 7159721276):** SEC-WAW-1 excluded (D-280), FU-REQUIRE-AUTH-REMOUNT on launch (D-281), push opt-in under My account (D-282, answers 36), the six follow-ups to the Claude lane after P41 (D-283, answers 37). The merge queue is on (D-278 done, ruleset 28066634).
39. The runbooks now let a local proof run on Node 22.23.5 (/opt/node22) when the pinned 22.23.4 is absent, provided the
    proof says so; CI keeps its own pin. Accept? (Default: yes, disclosed.) Also: put FU-REQUIRE-AUTH-REMOUNT (the shell
    remounts on every navigation) on the launch track? (Recommended: yes.) And SEC-WAW-1: inbound WhatsApp text stays
    out of KEY's automatic prompts unless the owner asks (default: excluded).

**Ruled 2026-11-25 (D-284, D-285):** Timeline paging at launch; form submissions under All.


50. **USAGE-COUNT-SCRIPT for SWP-FIN-OVERVIEW-TRUTH.** The plan asks for the count of live businesses with DRAFT or APPROVED payroll runs. That needs production data, so only you can run it. (Default: run it before the production redeploy.)




**Ruled 2026-11-27 (D-309 to D-312, the orchestrator session):** 43 = D-309 (bookings or store write), 49 = D-310 (payroll is money), 70 = D-311 (overnight hours supported, P229), 66 = D-312 (case studies unpublished).

**Ruled 2026-11-27 (D-307, D-308, #273 7224705459):** 74 = D-307 (2-hour default after a notification; never irreversible), 75 = D-308 (no deferring minors).

**Ruled 2026-11-27 (D-304, D-305, #273 7215057644):** 72 = D-304 (gate the checkout, not the listing), 71 = D-305 (seed a past order in journey G).

**Ruled 2026-11-27 (D-299 to D-303, #273 7208594106 and 7209041016):** 65 = D-299, 67 (store gate) = D-300, 42 = D-301, 54 = D-302, 66 first half = D-303.

**Ruled 2026-11-26 (D-298, #80 7189605548):** 63 = D-298.

**Ruled 2026-11-26 (D-291 to D-296, #80 7188960928):** 57 = D-291, 58 = D-292, 59 = D-293, 60 = D-294, 61 = D-295, 62 = D-296.

**Ruled 2026-11-25/26 (D-286 to D-290, #80 7178159751 and 7178888690):** 52 (P90 gates all 46, Option A) = D-286; 51 and 55 (refunds stay as built; FU-REFUND-GATEWAY-REFUSE withdrawn) = D-287; 56 (only an OWNER changes owner alerts) = D-288; 53 (CONTACTS-LIST-FIRST, list first on phones, cards collapsed on desktop) = D-289; the Owner Console only via the separate admin sign-in = D-290 (owner step: set ADMIN_EMAIL and ADMIN_PASSWORD_HASH in production before the redeploy).

## 5. How to work here (learned the hard way)

The procedures themselves are in `docs/development/agent-memory/WAVE-RUNBOOK.md`. Kept here: what is specific to
this machine and this week.

- Node 22.23.4 at `/opt/node-22.23.4/bin` where it exists; this week's container has only `/opt/node22` (22.23.5). Load env for DB tests: `set -a; . /home/user/KEYFLOWOS/.env; set +a`.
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
- Worktrees are disposable: every branch named in section 3 is pushed to origin. A fresh session recreates what it
  needs with `git worktree add <dir> origin/<branch>`. Nothing in this file depends on one container.
- The account's usage limits are shared by all sessions: hold three child sessions at most while on Opus, and keep
  reviews to the diff.
- The v1 packet list with status, for the owner: https://claude.ai/artifact/3jRzGxzXvPXtVZeRoJuraK

- Release 0 and the server suite need `.env` loaded in the shell that runs them (`set -a; . ../../.env; set +a`);
  without it a database suite fails to start and R0 is REJECTED for no product reason.
- Never chain proof runs with a waiter that greps a log for words a previous run also printed ("chain finished at"
  matched "previous chain finished at"): another run checked out a different head mid-suite. Run heads in one strict
  sequential script that checks the head before and after each step.
- A container restart stops Postgres and Redis. Check `pg_isready` and `redis-cli ping` before every proof run.
- jsdom cannot show React event timing between the capture and bubble listeners: a menu closed in the capture phase
  passed its unit test and broke every menu item in a browser. Menu, focus and animation changes need the live run.

- Lessons from 2026-11-25/26: two packets confirmed alone can still clash in a wave, so never skip the wave proof;
  match tests on href or exact names, not link text; a container restart kills local agents (read their transcript's
  last report, then use fresh reviewers); the server build needs an 8 GB heap; when main moves while a wave PR waits,
  merge main in (a push cancels the old CI run, whose verdict then fails closed); after any docs merge, grep for
  conflict markers before committing (`git grep -n '^<<<<<<< '`): one slipped into this file on 2026-11-26.
