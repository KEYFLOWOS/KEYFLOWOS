# RND-J-WAVE-RECORD-PER-FILE: one wave review record per branch, not one shared file

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`, which is on the open docs wave
`wave/v1-docs-p19` and not yet on main). Follow-up **FU-PIPE-WAVE-RECORD-PER-FILE**. Read from `origin/main` at
`0e8662a20` (the merge of PR #416) on 2026-12-03, plus the GitHub REST API (pull requests and their issue events)
read from this container. Line numbers are on `origin/main` at that commit. No production system was touched.

## 1. Evidence

### 1.1 Every wave rewrites one shared file

The wave gate (`scripts/ci/verify-agent-control-wave.mjs`, run by `.github/workflows/agent-control-gate.yml:137-149`
on every `pull_request` and `merge_group`) reads the dual-review record of a `wave/*` PR from exactly one path:

- `verify-agent-control-wave.mjs:22` `WAVE_REVIEWS_REL = '.agent-control/wave-reviews.yaml'`;
- `:25` `ALLOWED_CONTROL_FILES = new Set([WAVE_REVIEWS_REL])`, the only file a commit after `reviewed_head` may edit
  (`:169`, `:497`);
- `:701` (`pull_request`) and `:795` (`merge_group`) read that blob at the PR head sha;
- `:381-393` binds the record to the branch through its `wave_branch` field.

So the file's content is different on every wave branch by construction (`wave_branch`, `reviewed_head`, packets,
comments and reviewer ids all differ), and every wave PR changes it.

Measured on main: each of the last 20 first-parent merges on `origin/main` (PR #395 to PR #416) changed
`.agent-control/wave-reviews.yaml`; no other file was changed by more than 4 of those 20 merges. The file has 24
commits since it was created on 2026-11-29 (`d53096b64`).

### 1.2 One merge dequeues every other queued wave

GitHub issue events, 2026-12-03 (UTC):

| Event | #412 (M205) | #413 (M206) | #415 (M208) |
|---|---|---|---|
| PR #414 merged at 00:03:13 | removed from queue 00:03:13 | 00:03:13 | 00:03:14 |
| PR #416 merged at 01:00:38 | removed from queue 01:00:38 | 01:00:39 | 01:00:39 |

Two merges, six dequeues, each within one second of the merge. Each dequeued wave then has to merge main (resolving
the record by hand), push, rerun the full required CI at the new head, re-record the reviews (the record names the
reviewed head) and re-enqueue. `git merge-tree --write-tree origin/main origin/wave/v1-wave-m211` on 2026-12-03
still reports `.agent-control/wave-reviews.yaml` as conflicted (alongside one real code conflict).

### 1.3 Every reader and writer of the record

`grep -rn "wave-reviews"` over `scripts/`, `.github/`, `docs/`, `.agent-control/`, `AGENTS.md`, `CLAUDE.md`
(excluding archived handoffs):

| Path | Role |
|---|---|
| `scripts/ci/verify-agent-control-wave.mjs` | the only reader; the gate |
| `scripts/ci/agent-control-wave.spec.mjs` | its spec (P288-1..7), in the gating script-specs step of `ci-cd.yml:70` |
| `.github/workflows/agent-control-gate.yml:132-136` | a comment naming the file |
| `.agent-control/wave-reviews.example.yaml` | the template (asserted to exist by P288-1) |
| `.agent-control/wave-reviews.yaml` | the record itself; written by hand by the orchestrator in each wave |

No `scripts/agent-memory/*` script, no other workflow and no other spec reads it. No doc in
`docs/development/` describes it (the runbook only says `.agent-control/*` stays at main's copy in a wave PR,
`WAVE-RUNBOOK.md:47`).

## 2. Root cause

P288 (D-331) chose a fixed path so the verifier could find the record without trusting anything but the PR head
tree. A fixed path holding per-branch content is a shared mutable cell: any two branches that each write it conflict
with each other, whatever the content. The design was reviewed for security (binding, lineage, symlinks, replay,
evil merges) but not for concurrency, because the merge queue (D-278) arrived after it and P288's real-git tests run
one wave at a time.

A second, latent finding while tracing the readers: today a record inherited from main is accepted if its
`wave_branch` matches. Any PR that is not a wave PR (no wave gate applies to it) could put a legacy record naming a
future branch `wave/X` on main; a branch `wave/X` that merges main then passes on an unreviewed `reviewed_head`. The
tail rule does not catch it, because the record arrives through a clean merge of base. The fix below closes this for
both the new and the legacy path.

## 3. Prior art inside the repo

- The packet gate already uses per-branch control files read at the PR head (`active-packet.yaml`,
  `claude-return.yaml` bound by `implementation_branch`), but those live on `impl/*`/`pkt/*` branches that never
  queue together, so they never hit this.
- `readBlobAtCommit` (`:114-154`) already reads any path at an exact commit and refuses symlinks; it works unchanged
  for a per-branch path.
- `verifyFirstParentTail` (`:165-295`) already takes an `allowPredicate`; it only needs the branch's own path.

## 4. Prior art outside the repo

- Changesets (`.changeset/<random>.md`) and towncrier (`newsfragments/<issue>.<type>`) solved the same problem for
  changelogs: one file per change instead of one shared file, precisely so parallel PRs do not conflict.
- Git merge drivers: `.gitattributes` can name a driver (`merge=ours`, `merge=union`), but a custom driver has to be
  defined in each clone's git config, which GitHub's servers do not have. GitHub's merge button and merge queue do
  not document honoring repository merge drivers, and the queue builds its temporary branch server side. A driver
  would only help local merges.

## 5. Options

| Option | What | Fixes queue conflicts? | Cost and risk |
|---|---|---|---|
| A. Per-branch file | `.agent-control/waves/<name>.yaml` for `wave/<name>`; the gate derives the path from the PR head ref | **Yes**: two waves add different paths, which never conflict | One small file per wave stays on main (about 0.5 KB each; it also keeps every wave's record, which today is overwritten). Needs a rule that a wave touches only its own record, or a wave could plant a record for another branch (section 2) |
| B. One file keyed by branch | `wave-reviews.yaml` becomes a map `branch: record` | **No**: two branches appending at the same place (end of file) still conflict textually | Same fail-closed parsing, no gain |
| C. Merge driver | `.gitattributes` `merge=ours` / `union` on the file | **No** on GitHub (server-side merges and the queue do not run repository merge drivers); `union` would also concatenate two YAML mappings into an invalid record | Looks fixed locally, fails on the queue |
| D. Record outside git | review record as a PR comment or check run, read by API | Yes | Changes who can write the record (anyone who can comment), adds an API dependency to the `pull_request` path, and re-opens D-331's design. Not proportionate |

## 6. Recommendation: option A, as packet V1-FU-PIPE-WAVE-RECORD-PER-FILE

Lane Claude, size S, proof level: script specs (`node --test scripts/ci/agent-control-wave.spec.mjs`) with real-git
fixtures, plus CLI smoke runs. Rulings respected: D-331 (dual reviews, fail-closed `merge_group`), D-278 (merge
queue), D-398 (this record).

Rules the verifier enforces after the change:

1. **Path from the branch.** `wave/<name>` maps to `.agent-control/waves/<name>.yaml`. `<name>` must match
   `^[A-Za-z0-9][A-Za-z0-9._-]*$`, without `..` and without a `.lock` suffix; any other wave branch name fails
   closed (`WAVE_BRANCH_NAME_UNSUPPORTED`). All 13 `wave/*` branches on the remote today conform. The record still
   carries `wave_branch`, and it must still equal the head ref.
2. **Own record only.** In the PR's own change set (`git merge-base base head` to `head`), the only review-record
   path a wave may add, change or delete is its own. Touching another branch's record, or the legacy file while it
   uses a per-branch record, fails (`WAVE_FOREIGN_RECORD_EDITED`). This also stops a per-branch wave from reviving
   the shared file, which is the guard against the conflict class (section 7).
3. **Authored on the branch.** The own record must be in that change set. A record inherited from main (planted by
   another PR, or left by an earlier wave of the same name) is not accepted (`WAVE_RECORD_NOT_AUTHORED_ON_BRANCH`).
4. **After `reviewed_head`,** single-parent commits may edit only the own record path; merges of base keep the
   existing clean-merge-tree, side-merge, conflict and evil-merge rules, with the allowed set narrowed to that one path.
5. **Non-wave PRs** (packet, chore, dependabot, everything that is not `wave/*`) may not add, change or delete
   anything under `.agent-control/waves/` (`NON_WAVE_RECORD_EDITED`), on `pull_request` and on `merge_group`.
6. **Merge queue:** for each PR in the batch the path comes from the PR's `head.ref` returned by the API (as today),
   the record is read at that PR's head sha, and rules 2 and 3 are checked against `merge_group.base_sha`.
7. **Missing record** fails closed (`WAVE_RECORD_MISSING`, with the `BLOB_MISSING` detail). A symlinked record, or a
   symlinked `waves` directory, fails (`BLOB_UNSAFE_MODE` / missing).

RED tests (added first to `scripts/ci/agent-control-wave.spec.mjs`, all fail on main because the per-branch path
does not exist):

- WRPF-1: the branch-to-path mapping and its refusals; which paths count as review records.
- WRPF-2: `validateWaveReviewRecord` refuses any `recordPath` that is not the branch's own record or the legacy file,
  and the only path allowed after `reviewed_head` is that `recordPath`.
- WRPF-3: `pull_request` on real git: own record after `reviewed_head` passes, and re-recording it passes; a code edit
  after review fails; a foreign record after `reviewed_head` or inside the reviewed range fails; a per-branch wave that
  also rewrites the legacy file fails; a missing record fails; a record naming another branch fails; a symlinked own
  record fails; a record planted on main for a future branch and inherited by a clean merge fails as not authored; a
  nested wave branch name fails.
- WRPF-4: two waves each with their own record: after the first merges into main, the second still merges with no
  conflict and passes the gate before and after merging main; the same two waves on the legacy file conflict (the
  root cause, reproduced).
- WRPF-5: `merge_group` batches: two per-branch waves pass, each with the record of its own `head.ref`; a wave
  without its own record, a wave carrying another wave's record, and a non-wave PR editing `waves/` each fail.
- WRPF-6: `pull_request` non-wave branches (`chore/*`, `pkt/*`, `impl/*`) touching `.agent-control/waves/` fail.
- WRPF-7: transition: a legacy-file wave that wrote the legacy file itself passes; one that also touches `waves/`
  fails; one that only inherited a planted legacy record from main fails (this case passes on main today).
- WRPF-8: the template, `.agent-control/README.md`, `WAVE-RUNBOOK.md` and `AGENT_CONTROL_PLANE.md` name the
  per-branch path, and the template stays outside `waves/`.

GREEN: all of the above pass and P288-1..7 pass with assertions of equal or greater strength.

## 7. Guard

The class is "a fixed path whose content is per-branch". The guard is rule 2 in the gate itself: a wave PR whose
change set touches any review record other than its own fails CI, so no wave can write a shared record again, and
WRPF-3 keeps the no-conflict property under test. The census in section 1.1 (files changed by more than a few of the
last 20 wave merges) found no other such file today; `package.json` and `pnpm-lock.yaml` (4 and 3 of 20) are real
shared dependencies, not per-branch cells.

## 8. Migration and back-compat

- **Transition.** Waves already open (#412, #413, #415, #417, #418 on 2026-12-03) wrote the legacy file. The verifier
  keeps accepting it, but only when the per-branch record is absent **and** the branch itself changed the legacy file
  (rule 3 applies to it too, which is stricter than main today), with the tail allowance narrowed to that file.
  Per-branch wins when both exist. Those waves still conflict with each other on the legacy file until they are
  through; new waves stop adding to it.
- **Writing a record (new waves).** After both reviews accept `reviewed_head`, add one commit that creates only
  `.agent-control/waves/<name>.yaml` (template: `.agent-control/wave-reviews.example.yaml`). Re-recording after a
  repair edits only that file.
- **Removal.** When no open `wave/*` PR changes `.agent-control/wave-reviews.yaml` (check: for each open wave PR,
  `gh api repos/KEYFLOWOS/KEYFLOWOS/pulls/<n>/files --jq '.[].filename'` does not list it), a follow-up
  (FU-PIPE-WAVE-RECORD-LEGACY-REMOVAL) deletes the legacy file from main, sets `LEGACY_WAVE_RECORD_ACCEPTED` to
  `false` and then removes the fallback branch, and flips WRPF-7's pass case to expect `WAVE_RECORD_MISSING`. The
  legacy file is not deleted in this packet, because deleting it would give every open wave a modify/delete conflict.
- **Existing tests:** P288-1..4, 6 and 7 are unchanged. P288-5 now runs each of its assertions twice, once per
  record location, with `recordPath` passed explicitly, so every negative case still fails for its own reason.
- **Pre-existing limit, unchanged:** on `pull_request` the gate runs the PR's own copy of the verifier (the
  workflow's own comment says so for the packet steps). Rules 2 to 5 bind honest branches and the merge queue run;
  they are not a defence against a PR that edits the verifier, which is what review and CODEOWNERS are for.

## 9. Owner question

None. No fact is missing.
