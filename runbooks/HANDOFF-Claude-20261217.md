# Claude lane handoff — 2026-12-17

This file hands the Claude lane of the PeopleWorks Workforce Atlas to the next session. It replaces
`runbooks/HANDOFF-Claude-20261213.md` for current state; that file is still the reference for the lean pipeline
(section 4) and the old correction list (section 6). Read `PROTOCOL.md`, `runbooks/RUNBOOK-Claude.md` and
`authoring/LEAN_BRIEF.md` first.

Session labels: ledgers and payloads keep the lane label `session_017o9EBhgSujo8htk3tDp9Gr/<role>` for continuity. The
work recorded on 2026-12-17 was done by a new Claude session that took the lane over after the owner confirmed (live,
2026-12-17 ~10:35Z) that the previous session had stopped.

## 1. What changed on 2026-12-17

State at 13:55Z: `v1 705/2211 (31.886%)  v2 817/2666 (30.6452%)  paired 112/455  depth 21/2211  lean 503  errors 0`, latest ledger A279.

- **New dossiers (LC-D58b tier C):** L243-L251 certified (A271-A279; lean 485 -> 503). Several needed one r2 after a HOLD; every HOLD and its fix is in the ledger notes.
- **LC-D55c correction pass, Claude's items h-m, o and A185 (LC-D58d): DONE.** Scope
  `scope/CL-CORRECTION-D55C-r1.json` (168 rows listed over 110 payloads; 156 status changes in 104 dossiers, 155
  partial->missing and 1 covered->partial; item k found no occurrence). Recorded as chunks C016-C021 in ledgers
  A265-A270, each revision reviewed independently (two HOLDs fixed: 13-1199.06 L021c2, 29-9091.00 L112c3).
- **Capability packets E1-E6 (LC-D58e): DONE, specs only.** `scope/CL-PACKETS-D58E-r1.json`; finals E1 r2, E2 r2,
  E3 r3, E4 r2, E5 r2, E6 r2, each with a PASS review; CLAIM leases were outbox seq 222-227. 38 open owner questions
  in total (list in the scope file). Implementation is not authorised (PROTOCOL section 7).

## 2. Where the queue stands

`python3 tools/lean_queue.py --n 100` lists the codes left in Claude's lane. 23 codes were left at 13:55Z.
In flight at handoff: L252 (reviewed PASS, not yet recorded), L253 (r2 after a HOLD on a wrong precedent ledger name), L254 (in review), L255 and L256 (being written). Their folders are in the bundle; a later session checks each folder for review/ PASS files before recording, and re-runs authoring for any batch with no final payloads.

## 3. Open owner questions (repeat in every update)

1. **Quote-as-estimate rows (LC-D55c item j):** 30 certified partial rows treat a customer quote as the "estimate"
   duty. The item (j) rule as written would make most of them missing; where the duty is to prepare an estimate for a
   customer, keeping the estimate may be the duty. Rule before any change (scope file items.j.beyondSearch).
2. **Capability packets E1-E6:** 38 owner questions (scope/CL-PACKETS-D58E-r1.json); none blocks the atlas.
3. **D-381 (healthcare live with AI off):** the document generator always calls an AI model
   (documents.service.ts:233-243). Certified healthcare partials that rest on the generator (L243r2 17316, L120c1
   17249, L143c1 4163, L173c1 20415) should be rechecked once the owner rules; L247 drafts FU-ATLAS-DOCUMENT-WITHOUT-AI.
4. Still open from 2026-12-13: Q1 GLOBAL tier-A labels (aliases vs dossiers), Q2 regulated gaming (blocks
   41-2012.00), Q4 airlines scope (blocks 49-3011.00), Q5 buying gold from the public; the draft follow-ups
   FU-ATLAS-SCHEDULE-FILTERS-INERT, FU-ATLAS-PARKING-NOTICE, FU-ATLAS-COLLECTION-REGISTER need an owner word before
   filing on main.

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

Bundle on Drive `Claude/`: `CL-HANDOFF-20261217T1349Z-bundle.tar.gz` (Drive id 1gNu4qmHAB_9T6B3MKYeGG6bxeNuZodHU, 5,200,976 B, sha256 6479fb7689f13a1eb71965094e50c834ddaad601c885e0811bd4a4ebfa8a888e, read back byte-exact); a later bundle, if any, supersedes it and is named in a later revision of this file. It holds the author/reviewer/recorder brief generators
(`scratch/mkauth.py`, `scratch/mkrev.py`, `scratch/REC_GENERIC.txt`, `corr/*_BRIEF.txt`, `packets/*BRIEF*.txt`), the
current queue list, the correction scope scripts, and every batch folder lean-L243 onward. The 485 certified payloads
as of A264 can be re-downloaded by Drive id from the ledgers (`current_payloads.tsv` in the bundle). Paths assumed:
`/home/user/atlas` (atlas-coordination clone), `/home/user/KEYFLOWOS` (product clone), `/tmp/claude-0/onet31`
(`tools/fetch_onet31.sh`), `/home/user/work`. Drive refuses file references under `/home/user`: stage uploads under
`/home/claude/up/`.

## 6. Next steps

1. Restore section 5; run `python3 tools/atlas_state.py` and `tools/lean_queue.py --n 100`.
2. Continue the tier C queue: `python3 scratch/mkauth.py <batch> <i> <j>` (indexes into the queue list, regenerate it
   first), author (Opus) -> `mkrev.py` review (Sonnet) -> r2 if held -> recorder with `REC_GENERIC.txt`, one recorder
   at a time. At most about three authors at once.
3. Put section 3 to the owner.
