# Claude lane handoff — 2026-12-17

This file hands the Claude lane of the PeopleWorks Workforce Atlas to the next session. It replaces
`runbooks/HANDOFF-Claude-20261213.md` for current state; that file is still the reference for the lean pipeline
(section 4) and the old correction list (section 6). Read `PROTOCOL.md`, `runbooks/RUNBOOK-Claude.md` and
`authoring/LEAN_BRIEF.md` first.

Session labels: ledgers and payloads keep the lane label `session_017o9EBhgSujo8htk3tDp9Gr/<role>` for continuity. The
work recorded on 2026-12-17 was done by a new Claude session that took the lane over after the owner confirmed (live,
2026-12-17 ~10:35Z) that the previous session had stopped.

## 1. What changed on 2026-12-17

State at 23:00Z: `v1 705/2211 (31.886%)  v2 817/2666 (30.6452%)  paired 112/455  depth 21/2211  lean 526  errors 0`, latest ledger A309; lane_check LANE_OK.

- **New dossiers (LC-D58b tier C):** L243-L263 certified (ledgers A271-A291; lean 485 -> 526, of which 104 corrections in A265-A270 count once). **Claude's LC-D58 tier C allocation is complete: `tools/lean_queue.py` lists nothing and `--check` prints QUEUE_OK.** Several needed one r2 after a HOLD; every HOLD and its fix is in the ledger notes.
- **LC-D55c correction pass, Claude's items h-m, o and A185 (LC-D58d): DONE.** Scope
  `scope/CL-CORRECTION-D55C-r1.json` (168 rows listed over 110 payloads; 156 status changes in 104 dossiers, 155
  partial->missing and 1 covered->partial; item k found no occurrence). Recorded as chunks C016-C021 in ledgers
  A265-A270, each revision reviewed independently (two HOLDs fixed: 13-1199.06 L021c2, 29-9091.00 L112c3).
- **Capability packets E1-E6 (LC-D58e): DONE, specs only.** `scope/CL-PACKETS-D58E-r1.json`; finals E1 r2, E2 r2,
  E3 r3, E4 r2, E5 r2, E6 r2, each with a PASS review; CLAIM leases were outbox seq 222-227. 38 open owner questions
  in total (list in the scope file). Implementation was then authorised by LC-D63 (see below).

- **LC-D63 consistency pass (owner, live 2026-12-17; decision file `decisions/CL-OWNER-DECISION-20261217-D63-r1.json`): DONE for every non-split item.**
  - Scope r1 `scope/CL-CORRECTION-D63-CONSISTENCY-r1.json`: 313 occupations, 930 rows. Scope r2 `-r2.json` adds 35 occupations and 54 item-3 rows. These were found by an out-of-scope detector after r1. `tools/lane_check.py` reads r2 and falls back to r1; tests/test_lc_d63.py covers this.
  - Recorded as chunks D01-D18 in ledgers A292-A309, 348 superseding certifications. Item 1/2 status changes are in D01/D02; every other row is text only.
  - Every correction applies a SWEEP rule: other false item-3 sentences in the same payload were fixed too, tagged "(sweep)".
  - HOLDs were all fixed in place and rechecked, and every ledger note names them. They were stale plans.ts line cites (products :344/:398, warehouses :358-360, Flow :408, KEY :456 at d37089a71f), missed Asset Registry reminder sentences, and missed contact-note guard qualifiers.
  - Left as is: older-pin plans.ts cites for non-item-3 facts in unchanged sentences, such as staff :342 vs :343 now. The facts are true; only the line is old.
  - Reviewers repeatedly flagged that the scope wording "read only on /app/temporal-flow" is slightly too strong: TemporalFlowService.analyze also feeds the Genome brief and command-center snapshot. "No reminder is sent" stays true. This is a candidate one-line r3 if the owner wants it exact.
  - D17/D18 revision.reason names the r2 scope by its working-copy path (/home/user/work/d63/r2/atlas_view/...); the ledgers cite the committed r2.
- **The three LC-D63 split questions sent to the owner are still unanswered; their rows are untouched** (section 3 item 6).
- **E1-E6 implementation (LC-D63, recommended answers): E1 and E6 server slices only.** Product repo, draft PRs **#703** (`impl/atlas-e1-non-phi-guard`) and **#704** (`impl/atlas-e6-archetype-packs`). They supersede #701/#700, which were moved because `scripts/agent-control/tests/yaml.spec.mjs` requires `impl/*`; the old PRs got a pointer comment.
  - Reviews: two independent agent reviews each, plus re-reviews after the fixes. #703 is ACCEPT_WITH_NITS x2. #704 is ACCEPT_WITH_NITS (sonnet) plus REQUEST_CHANGES (opus), on a census blocker that is since fixed (business_events writers census, memory-path registry); its opus re-review is owed.
  - CI fixes pushed: the control artifacts (KF- packet ids, security.dast PENDING sentence for NC-RETURN-ARTIFACT-PASS-PROSE), the REST read-scope census row, the vacuity assertion, the booking-note single event and the main merges.
  - Each PR body lists its remainder.
  - PROGRESS was posted on #273 (comment 7821414048).
  - Nothing is merged: this session cannot run pnpm, so CI is the only proof and merge waits for a proof-capable session or the owner. E3, E2, E5, E4 are not started.

## 2. Where the queue stands

`python3 tools/lean_queue.py --n 100` lists nothing: every code in Claude's newDossiers allocation (held tier A, tier B, tier C >= 35) is certified. Nothing is in flight; no agents or scheduled tasks are running. Going further needs an owner ruling (section 3, item 5).

## 3. Open owner questions (repeat in every update)

1. **Quote-as-estimate rows (LC-D55c item j): RULED (LC-D63, applied).** Was: 30 certified partial rows treat a customer quote as the "estimate"
   duty. The item (j) rule as written would make most of them missing; where the duty is to prepare an estimate for a
   customer, keeping the estimate may be the duty. Rule before any change (scope file items.j.beyondSearch).
2. **Capability packets E1-E6:** 38 owner questions (scope/CL-PACKETS-D58E-r1.json); none blocks the atlas.
3. **D-381 (healthcare live with AI off):** the document generator always calls an AI model
   (documents.service.ts:233-243). Certified healthcare partials that rest on the generator (L243r2 17316, L120c1
   17249, L143c1 4163, L173c1 20415) should be rechecked once the owner rules; L247 drafts FU-ATLAS-DOCUMENT-WITHOUT-AI.
4. **What next for the Claude lane? ANSWERED: (c) then (b), applied above.** Was: The allocation is done. Options: (a) O*NET tier C below score 35; (b) implementation of the E1-E6 packets (needs impl/* authorisation); (c) a corpus consistency pass for the backlog in section 4 and the quote-as-estimate rows once item 1 is ruled. Recommended: (c) then (b).
5. Still open from 2026-12-13: Q1 GLOBAL tier-A labels (aliases vs dossiers), Q2 regulated gaming (blocks
   41-2012.00), Q4 airlines scope (blocks 49-3011.00), Q5 buying gold from the public; the draft follow-ups
   FU-ATLAS-SCHEDULE-FILTERS-INERT, FU-ATLAS-PARKING-NOTICE, FU-ATLAS-COLLECTION-REGISTER need an owner word before
   filing on main.

6. **LC-D63 split questions (sent 2026-12-17, unanswered):** staff coordination (81 partial vs 55 missing), course
   materials drafted with the document generator (10 vs 7), patient information (7774/7791 partial vs 7822 missing).
   Suggested rule: partial only where the app keeps the actual record or schedule the task produces; otherwise missing.

## 4. Backlog found today (not acted on)

- Stale sentences in unlisted rows: 39-3011.00 row 4 and 39-3093.00 row 9 (4466) still say FAQ or policy pages show on
  the public booking page; 39-4031.00 row 5 followUp says "covered" on a partial row; 11-9033.00 timing note "no gap
  row changed" (history).
- Musician rows (L079c2) and photographer equipment rows (L078c1) are still partial; staff-coordination rows are mixed
  in the older corpus (57 missing / 47 partial) — a consistency pass could be proposed to the owner.
- The product's Free plan now allows 1 stock location (plans.ts:360 at 86e768fc87); older dossiers say "no warehouse
  on Free" — check before citing.
- Document approval now records the approver (documents.service.ts:491-497, 514-524 at b12c90e06f); older dossiers
  that say otherwise are a correction candidate.
- Several FU-ATLAS-PUBLIC-BODY-SCOPE amendments were drafted today (L243 e, L244, L247 f, L248): renumber the points
  when filing.

## 5. Working files (restore before continuing)

LC-D63 and E1/E6 work files (briefs, chunk files, reviews, receipts, scope r2 build, out-of-scope detector output, PR review files) are in `CL-HANDOFF-20261217-D63-bundle.tar.gz` (17,165,966 B, sha256 c3256b9d8c8fc7d9bf27691e2338794d068c75c4a230d686f2bfe45b339eabbb), stored on Drive `Claude/` in three parts because the connector caps uploads at ~7 MB: part00 1hZoWfilDs-bkUTqPXNhNzlTXF36Y0VjW (8bec07d7…), part01 1285J1w5iXLtOgOOSbrlV8iEhJZrIXTuz (6edf620a…), part02 1vGIej9EGfat76X6Ph4aL6iQC48BaSuta (0194136e…); all read back byte-exact. Rejoin with `cat …part00 …part01 …part02 > CL-HANDOFF-20261217-D63-bundle.tar.gz`; product worktrees are on the PR branches above.


Bundle on Drive `Claude/`: `CL-HANDOFF-20261217-final-bundle.tar.gz` (Drive id 1usIDoq7j7cf5Un278bWd9C2Zo4POULGM, 6,060,169 B, sha256 6cf0c039a88123c9ffeb8dda6d089cc98e1ff0ace1f7b7c9debe62c2ca655ae7, read back byte-exact; supersedes the 13:49Z interim bundle). It holds the author/reviewer/recorder brief generators
(`scratch/mkauth.py`, `scratch/mkrev.py`, `scratch/REC_GENERIC.txt`, `corr/*_BRIEF.txt`, `packets/*BRIEF*.txt`), the
current queue list, the correction scope scripts, and every batch folder lean-L243 to lean-L263 with reviews and receipts. The 485 certified payloads
as of A264 can be re-downloaded by Drive id from the ledgers (`current_payloads.tsv` in the bundle). Paths assumed:
`/home/user/atlas` (atlas-coordination clone), `/home/user/KEYFLOWOS` (product clone), `/tmp/claude-0/onet31`
(`tools/fetch_onet31.sh`), `/home/user/work`. Drive refuses file references under `/home/user`: stage uploads under
`/home/claude/up/`.

## 6. Next steps

0. Product: watch CI on #703/#704 at their heads; get the owed #704 re-review; then E3, E2, E5, E4 and the E1/E6 remainders (each on an `impl/*` branch with KF- packet ids, `security.dast` PENDING sentence, and source_head refreshed after every main merge). Apply the owner's answers to section 3 item 6 as a new LC-D63 scope revision.

1. Restore section 5; run `python3 tools/atlas_state.py` and `tools/lean_queue.py --n 100`.
2. Only if the owner extends the lane: continue with `python3 scratch/mkauth.py <batch> <i> <j>` (indexes into the queue list, regenerate it
   first), author (Opus) -> `mkrev.py` review (Sonnet) -> r2 if held -> recorder with `REC_GENERIC.txt`, one recorder
   at a time. At most about three authors at once.
3. Put section 3 to the owner.

## 7. Backlog added after the interim handoff

- More certified rows still rated partial where today's corpus rates the same act missing: L054c2 2938 (paint spraying), L075c2 23581 and L087c1 (boilermaker-like rows), 35-3023.01 17593 and 35-2014.00 2172 (meat-cutting siblings), 31-9093 4298 and 43-9071 13298 (vs janitors 9544).
- Staff-coordination and course-material rows are split across the corpus (e.g. L239r2 5829 partial vs L237r2 17031 missing).
- New draft follow-ups filed today, for the owner: FU-ATLAS-DOCUMENT-WITHOUT-AI (L247), FU-ATLAS-CALENDAR-MANUAL-MOVE (L253, a confirmed product defect: dialog-made calendar events cannot be dragged). Amendments today: FU-ATLAS-PUBLIC-BODY-SCOPE (L243, L244, L247, L248, L252, L256: renumber when filing), FU-ATLAS-STUDENT-RECORD (L252), FU-ATLAS-POLICY-BOOK (L254), FU-ATLAS-AIR-CARRIER-SCOPE (L262), FU-ATLAS-PRODUCTION-ORDER (L263).
- Product facts found today that older dossiers may contradict: the Non-PHI guard covers contact notes, tags and custom fields but not booking notes; the Asset Registry expiry reminder is only a temporal event read on the hidden /app/temporal-flow; document approval records the approver; Free plan allows 1 stock location.

## 8. Update 2026-12-18 ~00:30Z

- **LC-D64 (owner, live 2026-12-17 18:54 local, verbatim "Procred as recommemded"):** the three LC-D63 split questions are ruled on the suggested rule. A row is partial only where a v1 page keeps the actual record or schedule the task produces. `decisions/CL-OWNER-DECISION-20261217-D64-r1.json` has sub-rules (1) staff coordination, (2) course materials and (3) patient information.
  - Applied as item 4 of scope `scope/CL-CORRECTION-D63-CONSISTENCY-r3.json`, which `tools/lane_check.py` now picks as the newest LC-D63 revision.
  - Recorded as chunks E01-E04 in ledgers A310-A313: 70 payloads, 52 status changes (35 partial->missing, 17 missing->partial).
  - 25-4022.00 row 22413 was held by review: a staff rota is not kept, so it stays missing. Section 3 item 6 is closed.
- **Product PRs (all drafts, all `impl/*`, KF- packet ids, two reviews each, nothing merged):**

  | PR | Packet | CI | Reviews |
  |---|---|---|---|
  | #703 | E1 Non-PHI guard | green, all 42 checks | ACCEPT_WITH_NITS x2 |
  | #704 | E6 archetype packs | nearly green | ACCEPT_WITH_NITS x2 |
  | #706 | E3 credentials and booking credential gate | running | sonnet ACCEPT_WITH_NITS; opus ACCEPT_WITH_NITS after its r2 re-review |
  | #707 | E2 cadence engine | real failures being fixed: tenant-before-spread and a CodeQL ReDoS | ACCEPT_WITH_NITS x2 |

  - E5 (FEFO lots / units of measure) is being built in `/home/user/build/E5` on `impl/atlas-e5-lots`; E4 is not started.
  - Migration timestamps: E3 20261217120000, E1 20261217200000, E2 20261218010000, E5 20261218020000 or later.
  - Merge still waits for the owner or a session that can run the suites. The control gate's non-draft path also needs a ChatGPT READY_TO_MERGE review and grant.
- **Working files:** `/home/user/work/d64/` holds the LC-D64 briefs, chunks, reviews, receipts and recorder scripts. `/home/user/work/current3/` holds the post-LC-D63 payload map. Product worktrees are in `/home/user/build/E1..E6`.

## 9. Update 2026-12-18 ~01:40Z — all six E-packets have a first-slice PR

| PR | Packet | Branch | CI at head | Reviews |
|---|---|---|---|---|
| #703 | E1 Non-PHI guard | impl/atlas-e1-non-phi-guard | all green (4be839cb7) | ACCEPT_WITH_NITS x2 |
| #704 | E6 archetype packs | impl/atlas-e6-archetype-packs | all green (4dd3db35b) | ACCEPT_WITH_NITS x2 |
| #706 | E3 credentials, booking gate | impl/atlas-e3-credentials-commissions | all green (33ef6cd07) | ACCEPT_WITH_NITS x2 (opus r2) |
| #707 | E2 cadence | impl/atlas-e2-cadence | all green (654830b31) | ACCEPT_WITH_NITS x2 (opus r2) |
| #708 | E5 lots, units | impl/atlas-e5-lots | queued at ad776eb88 (no failures so far) | ACCEPT_WITH_NITS x2 (opus r2) |
| #709 | E4 split payer, dues, membership | impl/atlas-e4-split-payer | 33 green, 2 pending at 8bd452d09 | ACCEPT_WITH_NITS x2 (opus r2) |

- **Review history:** every PR's review files are in `/home/user/work/build/reviews/`, and each PR body lists its remainder.
- **Merging:** nothing is merged. Merge order is E1, E6, E3, E2, E5, E4, rebasing each next PR. Expect text conflicts in `schema.prisma`, `packages/db/src/client.ts`, `architecture/semantic-data-ownership.json` totals, `capabilities.module.ts` and the reusable controller/DTO.
- **After every main merge:** refresh source_head and source_main in `.agent-control/claude-return.yaml`, then make a control-only commit.
- **CI traps found tonight** (all fixed; recorded in `/home/user/work/build/BRIEF_E4.txt`): read-scope census rows, memory-path registry, business_events writers census, gate vacuity, tenant-after-spread, CodeQL ReDoS, catalog boundary, status-patch census, Lint any/no-useless-assignment, packages/api tsc, the booking-overlap 4000-char window, and NC-RETURN-ARTIFACT-PASS-PROSE needing the `security.dast` PENDING sentence.
