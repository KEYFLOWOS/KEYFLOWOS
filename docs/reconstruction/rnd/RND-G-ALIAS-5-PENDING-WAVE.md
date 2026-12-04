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
- The cost: a wave whose merged record would not make the packet read done is no longer stopped at its pull
  request. It is found in the merge queue or on main (section 8).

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

The rule was hardened after two independent reviews of `81cf258dc` (both accepted it; their tightening points are in).

**The base of the change** is read from the ref's tip alone:

- **pull request merge commit:** the tip has two parents and is titled exactly "Merge <second parent> into <first
  parent>" with full shas. The base is the first parent, always;
- **branch head:** any other tip. The base is `origin/main`. In a clone without that ref the base cannot be known,
  and nothing is pending: the guard behaves as it did before this packet.

At a ref with a known base, a record is **pending** when all hold: the change itself brings it (its file is absent at
the base, or differs from the base's copy); its file is `<name>.yaml` and it says `wave_branch: wave/<name>`; it is
not `kind: docs`; the ref's first-parent line holds no admitted merge of that wave (two or more is not pending
either); it lists packets; and `reviewed_head` is a full sha on the first-parent line of the branch head (at a pull
request merge commit: of the second parent).

Its **pending commits** are those reachable from `reviewed_head` and not from the **base line**: the history of the
base, of `origin/main` where the clone has it, and of every "Merge pull request #N" merge commit the ref holds (on
any parent). A commit is left out for a packet only when it is a pending commit of a record that lists the packet's
plan id exactly. `status.mjs --guard` prints each one as "not a hit". A git error stops the guard.

Why it is safe:

- Nothing the base holds can be excused, whatever main's history looks like (direct pushes included): the base's
  whole history is excluded by commit, not by a title.
- A record main already holds excuses nothing in a later change. A stale record (a wave that was squash-merged, or
  merged under another name) therefore cannot be reused by a branch built on its old `reviewed_head`.
- Main is not excused in CI. There the ref is `origin/main`, so the base is the ref: every record is the base's own
  and every commit is base line.
- Nothing after `reviewed_head`, no packet the record does not list, no ledger alias, no docs wave.
- After the merge nothing changes: the merged record decides. If the packet does not read done then, main fires.

RED first, twice. GA5-14 to GA5-18 in `scripts/agent-memory/tests/status-recorded-delivery.spec.mjs` (5 of 27 fail on
main's code). GA5-19 to GA5-23 for the hardening (4 of 32 fail on `81cf258dc`'s code; GA5-20 and half of GA5-19 close
gaps the reviewers found by mutation). GREEN: all 32 pass, and the generated status is byte-identical with and
without the change.

## 7. Guard

The spec above runs in the `gate-ledgers` job on full history and in the Type Check job. GA5-15, GA5-16 and GA5-19 to
GA5-22 are the negative controls: each case must still fire.

## 8. Limits

- **The trade.** For a wave whose merged record would not make the packet read done (no fix touches its write set,
  or its journey is red), the guard used to stop the wave's pull request. Now the pull request passes and the failure
  is found later. That is prevention at pull request time turned into detection at merge time. The safety net is
  the `merge_group` run of the same job: the queue's commit carries the admitted title
  ("Merge pull request #N from <owner>/<wave branch>"), so the wave reads merged there and the merged record decides
  before main moves. This is inferred from the titles of main's merges; a queue commit was not observed. With a
  direct merge, main turns red and needs a check recorded on main. (A wave with no commit naming the packet is a
  different case: the guard fires for it nowhere, before or after this packet.)
- **Follow-up idea, not built:** excuse a packet only when it would read done after the merge (evaluate the record
  as if merged, for the guard only). That would make the pull request's verdict equal the queue's.
- The rule trusts the record as much as the wave gate does. A pull request writes its own record; the two reviews
  and `verify-agent-control-wave.mjs` are what check it.
- Honest shapes that still fire, as before this packet:
  - main merged into the wave "backwards" (first parent main), which takes `reviewed_head` off the first-parent line;
  - a packet pull request merged into the wave ("Merge pull request #N" inside the wave): the commits under it are
    taken for base line;
  - a wave name reused after one admitted merge of that name is on main;
  - a record that lists a ledger alias instead of the plan id (counted after the merge, not excused before it).
- Pre-existing and unchanged: at a wave branch head that has merged main, another wave's packet that is done on main
  only through its wave record reads todo (that wave's merge is not on this branch's first-parent line), so the
  guard can fire for the other wave. The pull request merge commit, which CI checks, is not affected. A local
  `--guard --ref HEAD` on a wave branch can mislead in this way.
- The base line also uses `origin/main` where the clone has it; CI clones do (`fetch-depth: 0`; inferred, not
  observed in a run). A branch head depends on that ref being current: a stale `origin/main` in a local clone
  excludes less than CI would. The pull request merge commit does not depend on it.

## 9. Owner question

None.
