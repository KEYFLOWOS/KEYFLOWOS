# Lean occupation dossier brief (LC-D52a, owner 2026-12-12)

Why: the Workforce Atlas maps job roles and their workflows against what KEYFLOW OS does (ruling D-410), so the
product team can see what a job needs that the product lacks. Research `research/RP-DOSSIER-PURPOSE/REPORT.md` found
that the product consumes small facts about jobs (role module access, who approves what money, owned events, what a
business sells and when, licensing) and that nothing consumes per-occupation state machines. State machines,
scenarios and attack rounds now belong in capability packets written against product code (LC-D52b).

## Author (one session per dossier batch; at most 2 occupations per batch, LC-D20)

1. Pick the next tier-A occupations from `research/RP-DOSSIER-PURPOSE/relevance.csv` (then tier B) that are not yet in
   `leanCertifiedIds` or `depthCertifiedIds` of `state/ATLAS-STATE.json`.
2. Source every duty, tool and record from the pinned O*NET 31.0 CSVs; copy task statements exactly with their Task ID.
   Never type an O*NET fact from memory.
3. Read the product on `main` (start from section 1.1 of the research report: team presets, positions and KEY
   envelopes, flow router role hints, authority matrix, industry templates, automation templates, journey census,
   T&T rules, dispatch roles, Prisma schema). Every covered or partial gap row cites `path:line` on main.
4. Write the dossier in schema `peopleworks.atlas.lean-dossier.v1` (see `tools/lean_check.py` docstring), run
   `python3 tools/lean_check.py --onet <pinned csv dir> <file>` until LEAN_OK. Mark the T&T note UNVERIFIED unless it
   cites a verified source.
5. Draft follow-up rows for real product gaps in the WORK-LEDGER FU-* shape, in the batch folder (they are filed on main
   only through the v1 docs-wave process).

## Reviewer (one independent session, a different model from the author where possible)

Check, and only this: (a) every O*NET fact against the pinned CSVs; (b) the duties, journey and records are true to the
work; (c) every product-gap row against the cited code on main: is the status right, is a gap missed for a core duty;
(d) role access, approvals, owned events and licensing are plausible and not invented as fact. Write
`reviews/LEAN/REVIEW-<occupation>-<batch>-<you>.json` with {schema "peopleworks.atlas.lean-review.v1", reviewerSession,
reviewerModel, payload {file, sha256}, result PASS|HOLD, findings [{severity, text, fix}]}. HOLD only for a wrong O*NET
fact, a wrong gap status, a missed gap for a core duty, or an invented legal/licensing claim; anything else is a note.
One repair and the same reviewer re-checks; still held after that goes to the owner.

## Recorder (a session other than the author)

Upload the dossier and review to Drive `Claude/` with receipts and readback, write a `CL-LEAN-<date>-A<n>-r1.json`
ledger with `leanCertified` entries {id, authorSession, payload {file, sha256}, leanCheck "LEAN_OK", review {session,
model, result, file, sha256}} and `recorderSession`, append it to `ledgers/MANIFEST.json`, regenerate state. It counts in
`v1_leanCertified`, separate from breadth and depth.

## Correcting a certified lean dossier (revision)

When a certified lean dossier is found wrong (for example, it calls a capability usable that v1 hides), it is
corrected as a new revision, never edited in place:
- The author writes `LEAN-<occ>-<batch>r<n>.json` with a top-level `revision` field
  `{"of": "<batch>", "r": n, "reason": "...", "changes": ["one line per changed row or field"]}`.
- One independent reviewer, not the author, reviews the revision in full and checks that every change is listed.
- The recorder writes a new `CL-LEAN-...` ledger whose entry carries
  `"supersedes": {"file": "<ledger that certified the current revision>", "payloadSha256": "<its payload sha256>", "reason": "..."}`.
- `tools/atlas_state.py` refuses LEAN_SUPERSEDE_NOTHING (nothing certified to replace), LEAN_SUPERSEDE_MISMATCH (wrong
  ledger or payload named), LEAN_SUPERSEDE_SAME (identical payload) and LEAN_SUPERSEDE_REASON (no reason). The
  revision replaces the old one and the dossier still counts once.

Every product row is checked against the v1 visibility gate (`packages/shared/src/v1-modules.ts`, V1_HIDDEN_MODULES):
a capability a v1 customer cannot reach never makes a duty covered.
