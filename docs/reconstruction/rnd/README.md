# The gap R&D loop (D-398)

Every issue or gap found (a review finding, a phase 1 partial, a journey failure, a follow-up row) passes this loop
before anyone builds a fix. It extends the research-recommendations method of D-261/D-262 (read the sources, merge
duplicates, verify against code, write packets whose definition of done starts with a failing test) to every gap, not
only to the research index.

Gaps are worked in clusters (the `rnd.cluster` field of each follow-up in `WORK-LEDGER.json`), because most gaps share a
root cause and one guard can stop the whole class. One record per cluster: `RND-<cluster>.md` in this folder.

## What a record holds, for each gap in the cluster

1. **Evidence.** What is wrong, reproduced or traced on main (file:line, test, request), and who it affects.
2. **Root cause.** Why the code is this way, and which process let it through (no test at the right level, a review
   that read one side, a status rule, a missing census).
3. **Prior art inside the repo.** Existing helpers, engines, rulings and packets that already solve it or part of it.
   Reuse beats new code (D-388: general capabilities, never special cases).
4. **Prior art outside the repo.** Established practice from standards and well-known sources (for example OWASP for
   access control, WCAG for accessibility, money as integer minor units, the relevant data-protection law), with links.
5. **Options.** Two or three ways forward with their costs and risks.
6. **Recommendation.** One option, as a packet: id, lane, size, the RED test that fails on main, the GREEN condition,
   the proof level, and the rulings it must respect.
7. **Guard.** The check (census, lint rule, spec, ledger) that stops this class of gap coming back.
8. **Owner question,** only where a fact or a decision is genuinely missing, with a recommended default.

## States

`rnd.state` on each follow-up: `needed`, `in-progress`, `done`. `done` requires `rnd.record` (the file) and
`rnd.recommendation` (one line). `scripts/agent-memory/next.mjs` does not offer a follow-up for building until its R&D is
done, and lists the clusters that still need R&D. Each record is reviewed like a packet: a second reader checks the
evidence and the recommendation before the packets it proposes enter the plan.
