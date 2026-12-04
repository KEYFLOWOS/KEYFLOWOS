# RND-G-ALIAS-5-PENDING-WAVE: the guard fails a wave's own pull request before the merge that would count it

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-G-ALIAS-5-PENDING-WAVE**.
Read from `origin/main` at `4293fa8de` (the merge of PR #470) on 2026-12-04, and from the head
of PR #473 (`wave/v1-swp-store-ops-web` at `ab5787f35`). Local git only. Nothing was posted or merged.

## 0. Summary

- Guard G-ALIAS-5 fails when a v1 plan packet that does not read done, and has no check, is named by a `test` or
  code commit anywhere in the ref's history. A wave record (`.agent-control/waves/<name>.yaml`, option D, D-404)
  counts its commits only once the wave's merge is on the ref's first-parent line.
- At the wave's own pull request the merge does not exist yet. A wave whose fix commits name no id (the D-404 shape)
  and whose RED test names the packet therefore fails the guard on its own pull request, and passes right after the
  merge. PR #473 is the first case: `SWP-STORE-OPS-WEB`, `test d5e47919a`.
- Fix (this packet): the guard, and only the guard, leaves out the commits an unmerged wave will deliver, for the
  packets its record lists. The status files do not change. Everything else fires as before.

## 1. Evidence

- `node scripts/agent-memory/status.mjs --guard --ref HEAD` at `ab5787f35` exits 1:
  `SWP-STORE-OPS-WEB (todo, prior-status-file) is named but not done ...: test d5e47919a`. On `origin/main` it passes.
- The same head merged into main under the admitted title ("Merge pull request #473 from .../wave/v1-swp-store-ops-web",
  a throwaway local merge) passes: the packet reads done through the wave route. So the pull request is red only
  because it is not merged.
- The guard entered CI with PR #470 (`1f022eba3`, the `gate-ledgers` job), merged 2026-12-04 18:55 UTC. No wave pull
  request of a v1 plan packet has passed it at its head since: #470 is the newest merge on main, and its own packet id
  is not a plan id. PR #471 (`SWP-STORE-FRAME`) merged 34 minutes earlier, without the guard step.
- Not every wave is affected. A wave whose fix commits name the packet id reads done at its own head through the
  commit-subject route, so the guard has no candidate. The gap is the wave that follows D-404 (fix commits name no id)
  and proves RED first with a test commit that names the packet.

## 2. Root cause

`readWaves` (status.mjs) resolves a record's commits from `findWaveMerge`, which looks for
"Merge pull request #N from <owner>/<wave branch>" on the ref's first-parent line. That title is written at merge time.
At the branch head there is none, and the commit GitHub builds for a pull request is titled "Merge <head> into
<base>". The guard had no notion of a wave that is recorded but not merged. The process gap: the guard's tests pinned
main and old history, not a wave's own pull request head.

## 3. Prior art inside the repo

- `reviewedWaveCommits` (git.mjs): after the merge, a wave's commits are `merge^1..reviewed_head`. The pending rule is
  the same range, with the base line found without the merge.
- `verify-agent-control-wave.mjs`: a record's `reviewed_head` must be on the first-parent chain of the wave head and
  not already on the base. The pending rule asks the same.
- `PR_MERGE_CUTOFF` (status.mjs): an earlier case of the same class, a rule that pull request CI could not see.

## 4. Prior art outside the repo

A merge gate should judge the result of the merge, not only the branch. GitHub builds the "Merge <head> into
<base>" commit for that reason, and merge queues test the merged result (GitHub Docs, "Managing a merge queue").

## 5. Options

| | Option | Verdict |
|---|---|---|
| A | Record a VERIFIED check in `V1-VERIFICATION.json` inside the wave. | Rejected: it states the packet is verified on main before the code is on main. A false record. |
| B | Add the packet to `g_alias_5_acknowledged`. | Not possible: the list may only shrink (`ledger-sizes.mjs`, `gate-ledger-monotonic`). |
| C | Rename the commits so no `test` subject names the packet. | Rejected: it rewrites reviewed history, hides the RED proof from the rule that reads it, and every later wave meets the same wall. |
| D | The guard leaves out the commits an unmerged wave will deliver, for the packets its record lists. | Chosen. |
| E | Count a pending wave in the status too. | Rejected: the status is a function of what is merged. A packet is not done before its merge. |

## 6. Recommendation: option D, as built

At a ref, a record is **pending** when all hold: its file is `<name>.yaml` and it says `wave_branch: wave/<name>`; it
is not `kind: docs`; the ref's first-parent line holds no admitted merge of that wave (two or more is not pending
either); it lists packets; and `reviewed_head` is a full sha in one of two shapes:

- **branch head:** `reviewed_head` is on the ref's first-parent line;
- **pull request merge commit:** the ref's tip has two parents and is titled exactly "Merge <second parent> into
  <first parent>", `reviewed_head` is on the second parent's first-parent line and is not in the first parent's
  history.

Its **pending commits** are those reachable from `reviewed_head` and not from the **base line**. The base line is the
history of every "Merge pull request #N" merge commit the ref holds (on any parent), of the first parent in the
second shape, and of `origin/main` where the clone has that ref. A commit is left out for a packet only when it is a
pending commit of a record that lists the packet's plan id exactly. `status.mjs --guard` prints each one as
"not a hit".

Why it is safe:

- Old history cannot be excused. Main is a chain of pull request merges, so everything main holds is under one and
  is base line. A `reviewed_head` on main gives no pending commits.
- Main is not excused. There every record is merged, or its commits came under a pull request merge. A wave pushed
  straight onto main with no merge commit has the shape of a branch head; CI on main has `origin/main` equal to the
  ref, which makes everything base line.
- Nothing after `reviewed_head`, no packet the record does not list, no ledger alias, no docs wave.
- After the merge nothing changes: the merged record decides. If the packet does not read done then, main fires.

RED first: GA5-14 to GA5-18 in `scripts/agent-memory/tests/status-recorded-delivery.spec.mjs` (5 of 27 fail on the
base). GREEN: all 27 pass, and the generated status is byte-identical before and after at main, at the head of PR
#473 and at this branch.

## 7. Guard

The spec above runs in the `gate-ledgers` job on full history and in the Type Check job. GA5-15 and GA5-16 are the
negative controls: each case must still fire.

## 8. Limits

- The rule trusts the record as much as the wave gate does. A pull request can write its own record; the two reviews
  and `verify-agent-control-wave.mjs` are what check it. A record under another wave's name is not counted after the
  merge, so main fires then.
- A pull request can pass here and main can fire after the merge, when the merged record does not make the packet
  read done (no fix touches its write set, or its journey is red). That was already true for a wave with no RED test
  commit. The answer is a check recorded on main, where it is true.
- A wave that holds its own nested "Merge pull request" commits gets no excuse for the commits under them: they are
  taken for base line. The guard then fires as it did before this packet.
- A record that lists a ledger alias instead of the plan id is counted after the merge but not excused before it.
- In a clone without `origin/main`, a wave pushed straight onto main is excused until the next pull request merge
  lands on top of it. CI clones have `origin/main`.

## 9. Owner question

None.
