# RND-L-LEDGER-273: the authority ledger is still read from the archived #80 only

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **V1-FU-LEDGER-273**
(`WORK-LEDGER.json`: lane `gate`, size S, P1, source: the V1-FU-AUTOPILOT-CONTROL-ROOM return, #273 comment
7367849998, review finding APCR F1; ruling D-399 item 3). Read from `origin/main` at `7ecbb2f6f` (the merge of PR #425)
on 2026-12-03, plus read-only REST reads from this container: every comment of issues #80 and #273, the open pull
requests, and the Autopilot workflow's state and recent runs. Line numbers are on `origin/main` at that commit. Nothing
was posted, edited or merged, and no production system was touched.

## 0. Summary

- Every machine reader of control-room authority (ChatGPT DIRECTIVE, REVIEW, HOLD, RESUME, exact-head merge grants)
  and of AUTO_MERGE records gets its issue number from one constant, `CONTROL_ISSUE = 80`
  (`scripts/agent-control/lib/events.mjs:37`), plus one PowerShell default (`claude-worker.ps1:99`). Nothing reads
  #273 for authority. The grant predicate also refuses, on provenance, any grant whose URL is not on #80
  (`lib/merge-grant.mjs:180-185`), so feeding it #273 comments would not be enough.
- The two writers on that constant (`record-auto-merge.mjs`, `audit-merge-records.mjs --reconcile`) post to #80, which
  is at GitHub's 2,500-comment cap and cannot take another comment.
- The design that holds: the ledger is **an ordered list of issues, `[80, 273]`, in one file**. Readers fold every
  issue in the list (history and new authority together, in the global comment order the fold already uses). Writers
  append only to the last (active) issue. A grant's provenance is "on one of this repository's ledger issues". The next
  rollover appends one number.
- Two facts found on the way change what the move achieves (section 1.3). **(a)** The fold is already fail-closed on
  #80 alone: four comments from the allowlisted account on #80 were edited (and ten on #273), and the fold refuses any
  snapshot that holds an edited allowlisted comment, so today every grant is denied `merge_grant_authority_unverified`.
  **(b)** #273 holds no envelope messages at all: none of its 1,067 comments has a `sender:` or `message_type:` line,
  so there is no HOLD, RESUME or grant on #273 for a reader to find. The gap is real but latent: nothing auto-merges
  today (the Autopilot workflow has been disabled by hand since 2026-11-08, no `impl/*` or `pkt/*` PR is open, and v1
  `wave/*` PRs never pass through this code).
- Recommendation: packet V1-FU-LEDGER-273, re-sized **M** (one ledger file, eight code files, their specs and
  negative controls, docs). Three owner questions, each with a default; none blocks the packet.

## 1. Evidence

### 1.1 Every reader and writer of the control-room issue number

Searched `scripts/`, `.github/workflows/`, `apps/`, `packages/` and `tools` for `issues/80`, `CONTROL_ISSUE`,
`control_room_issue`, `IssueNumber`, `issue_number`, `273`, `merge grant`, `HOLD`, `RESUME` and `fold`. `apps/` and
`packages/` hold none. Tests and fixtures are listed in section 7.

| # | Where (origin/main) | What it reads or writes | Handles #273? |
|---|---|---|---|
| R1 | `scripts/agent-control/lib/events.mjs:37` `export const CONTROL_ISSUE = 80;` | The constant every JS ledger reader and writer below imports. Its comment (`:29-36`) says moving it is an owner ruling; D-399 item 3 is that ruling. | No. `ACTIVE_CONTROL_ISSUE = 273` (`:27`) exists beside it and is used only for event routing (`:159`). |
| R2 | `scripts/agent-control/lib/truth.mjs:28` `fetchComments` | `gh api --paginate --slurp repos/<repo>/issues/80/comments`: the authority fold behind `reconcileWithTruth`, used by `orchestrate.mjs:57` (the Autopilot's decide step, `agent-control-autopilot.yml:204`) and `status.mjs:19`. Error texts name #80 (`:29`, `:32`). | No |
| R3 | `scripts/agent-control/auto-merge-admitted.mjs:157` `controlComments` | Every #80 comment, the only source of grants and holds for both modes: `--grant-only` (`:178-182`, the Agent Control Gate's non-draft step, `agent-control-gate.yml:191`) and the full evaluator (`:221-226`, both snapshots of `--merge`, `agent-control-autopilot.yml:321`, `:413`). | No |
| R4 | `scripts/agent-control/auto-merge-admitted.mjs:114` `chatgptEvidence` | Fetches a ChatGPT REVIEW cited by `semantic_review.reviews[].evidence_location` only when the URL is on `/issues/80#issuecomment-N`; any other location is skipped. | No: a review cited on #273 is never fetched, so it never counts. |
| R5 | `scripts/agent-control/lib/merge-grant.mjs:180-185` `onTargetIssue` | Provenance: the grant's URL must be `https://github.com/<repo>/issues/80#issuecomment-<id>` (or the API form). Otherwise `merge_grant_provenance_not_target_repository` (`:298-300`). | No: a grant on #273 is denied even if the caller passes #273 comments. |
| R6 | `scripts/agent-control/record-auto-merge.mjs:64`, `:72` | Lists every #80 comment (dedupe) and **posts** the AUTO_MERGE record to #80. | No; the post would be refused at the cap. |
| R7 | `scripts/agent-control/audit-merge-records.mjs:71`, `:73` | Lists #80 to audit AUTO_MERGE records; with `--reconcile` (`agent-control-autopilot.yml:458`) **posts** missing ones to #80. | No; same. |
| R8 | `scripts/agent-control/lib/merge-record.mjs:178` | Puts `issue: 80` into every recorder result. | No |
| R9 | `scripts/agent-control/claude-worker.ps1:99` `[int]$IssueNumber = 80` | The local Windows worker: reads the issue with `gh issue view <n> --json comments` (`:621`) and selects the newest valid authority through `select-directive.mjs`; keys its machine lock by issue (`:171`); posts MOMENTUM to it (`:414`); tells Claude to read and post there (`:846-866`). `$Repo` defaults to the pre-move the pre-move repository path (`:98`). | No |
| R10 | `scripts/agent-control/install-claude-worker.ps1:94`; `select-directive.ps1:10`, `select-directive.mjs:12` | Task description and doc text naming #80. | Text only |
| R11 | `.github/workflows/agent-control-gate.yml:11-12`, `:153-158`, `:194` | Comments and the error text name the #80 grant. The gate only applies to `impl/*` and `pkt/*` heads (`:52-59`), and `evaluateGrantGate` refuses any head outside `impl/*` (`lib/admission.mjs:73`). | Text only |
| R12 | `.github/workflows/agent-control-autopilot.yml:129`, `:235`, `:268` | Event routing and wake posting: literal `273`. | **Yes** (V1-FU-AUTOPILOT-CONTROL-ROOM). Literals, pinned by `control-room-routing.spec.mjs`. |
| R13 | `scripts/agent-control/lib/platform-dag.mjs:65` `AUTHORITY_CHANNEL = 'github_issue_80'` | A string the inactive successor-programme contract (`docs/development/KEYFLOWOS_PLATFORM_DAG.yaml:29`) must equal. `platformProgrammeState` has no live caller outside tests. | No; not a live reader. |
| R14 | `scripts/ci/verify-agent-control-wave.mjs:508-514` | `control_room_issue` of a wave record must be a positive integer; any number passes, 80 included. | Not checked against the ledger |
| R15 | `scripts/agent-memory/lib.mjs:941`, `:1040` | Prose strings naming #273 and archived #80 in bundles. | Yes (text) |

The routing spec keeps R1 and R9 as the only allowed numeric #80 bindings (`LEDGER_80`,
`scripts/agent-control/tests/control-room-routing.spec.mjs:43-46`). R2 to R8 bind through R1, which is why the spec
lists one line for eight readers.

### 1.2 What the two issues hold (read 2026-12-03, about 08:45 UTC)

| | #80 | #273 |
|---|---|---|
| Comments | 2,500 (the cap), ids 5750633070 to 7205947661, 2026-09-20 to 2026-11-26T23:52Z; open, not locked | 1,067, ids 7206193634 to 7371834765, from 2026-11-27T00:07Z |
| From the allowlisted account (owner) | 1,107 | 1,067 (all of them) |
| Of those, edited (`updated_at != created_at`) | 4: 7093684005, 7105312247, 7129981422, 7138884562 (2026-11-23/24, prose, no envelope) | 10: 7243886908 ... 7289498623 (2026-11-28 to 11-30, prose, no envelope) |
| Comments with a `sender:` or `message_type:` line | many; 151 ChatGPT-sender authority messages, the newest a HOLD on 2026-11-06 | **none** |
| Merge grants (`merge_authority: true`) | 13; the newest 2026-10-25 for PR #184 (closed unmerged); PR #181's merged | 0 |
| HOLD / RESUME | 2: RESUME KF-EXEC-ACTION-001 (2026-10-05); **HOLD KF-META-STATE-RECOVERY-001** (6692411347, 2026-11-06, `control_effect: HOLD_SET`), never cleared | 0 (two prose "merge-window hold" notes between lanes, 7231142505 and 7236226357, which are not envelopes) |
| AUTO_MERGE records | 1 (6111009728, `github-actions[bot]`, 2026-10-11) | 0 |
| AUTO_EVENT comments | 1,414, the newest 2026-11-24 (D-272 switched wake posting off) | 0 |

Every #273 id is larger than every #80 id, and GitHub comment ids are repository-wide and increasing, so the two
issues concatenate in time order. The fold sorts by `created_at` then comment id (`compareAuthorityOrder`,
`lib/control-envelope.mjs:305-308`) and rejects duplicate ids across the whole input (`:388-392`), so it already
orders a multi-issue input correctly, interleaved or not.

Running `collectAuthority` from main over the downloaded comments: #80 alone, #273 alone and both together all return
`verified: false, code AUTHORITY_EDITED`. The rule is at `lib/control-envelope.mjs:344-345`, `:377-382`: any edited
comment from an allowlisted author makes the snapshot unverifiable, because the prior body could have carried, changed
or withdrawn authority.

### 1.3 The real impact today

- **No automated merge can happen through this code today**, gap or not. The "KEYFLOWOS Agent Autopilot" workflow is
  `disabled_manually` (last run 2026-11-08). The gate's grant step runs only for non-draft `impl/*` and `pkt/*` PRs,
  and none is open (the open PRs are `wave/*` and dependabot). Any run that did happen would deny with
  `merge_grant_authority_unverified`, because of 1.2's edits.
- **v1 merges do not pass through these readers at all.** Under D-222, D-239 and D-278, wave PRs are merged by Claude
  (or the merge queue) after CI is green at the exact head and both independent reviews accept; a HOLD on #273 reaches
  that path only because agents read #273 under CLAUDE.md. That is a person-and-agent check, not a machine one.
- **When the Autopilot is switched back on, the gap becomes fail-open in one direction and fail-closed in the other.**
  Once the edit problem is settled, a HOLD or a revoking REVIEW posted on #273 would be invisible to the merger (it
  would act on the #80 history only), while a grant posted on #273 would be refused on provenance. The AUTO_MERGE
  recorder would fail to post (exit 2) after a merge that already happened, and the audit's `--reconcile` would fail
  the same way.
- **The open #80 HOLD on KF-META-STATE-RECOVERY-001** is the one live piece of #80 authority. A design that read #273
  only would release it silently.

### 1.4 Checked and ruled out

| Suspect | Finding |
|---|---|
| Ordering across two issues needs issue order | No. The fold orders by timestamp then id over the whole input; issue order is irrelevant. |
| Pagination breaks at 2,500 | No. REST `per_page=100` gives 25 pages for #80; `apiAll` (`auto-merge-admitted.mjs:89-97`) and `listAll` (`audit-merge-records.mjs:60-68`, 100-page ceiling per list) both read to the end. Size is the real limit: #80's JSON is about 13.8 MB and #273's 5.9 MB, and `truth.mjs` reads with one `gh --paginate --slurp` into a 64 MB buffer (`:19`). Three or four issues in one call would approach it; one call per issue does not. |
| A grant on #80 for a head still open | None. The newest grant is for PR #184 (closed, 2026-10-25), and no `impl/*` PR is open. |
| Authority hidden in #273's format | #273 messages are prose markdown. The envelope parser reads `key: value` lines anywhere in a body (`lib/control-envelope.mjs:144-170`); none of the 1,067 bodies has a `sender:` or `message_type:` line. |
| The repository move (D-278) breaks provenance | No for the gate and merger: `repository` is `GITHUB_REPOSITORY`, so URLs and repository agree. `truth.mjs:16` and `claude-worker.ps1:98` still default to the pre-move repository path, which works through GitHub's redirect; noted as adjacent, not this gap. |

## 2. Root cause

The control room was moved by routing (D-319, then V1-FU-AUTOPILOT-CONTROL-ROOM) and the ledger was left behind on
purpose, because moving it was an owner ruling. That kept the number in two places, `ACTIVE_CONTROL_ISSUE` and
`CONTROL_ISSUE`, with no model of "a ledger spread over several issues". Every reader takes one issue number, so the
only moves possible were "stay on #80" (stale) or "switch to #273" (which would lose the #80 history and the open hold).
The process cause: CLAUDE.md's rollover rule lists files to update but no code census, and the ledger rule needs the
reverse of routing (read old and new, write new), which a find-and-replace rollover cannot express.

## 3. Prior art inside the repo

- `collectAuthority` and `compareAuthorityOrder` already fold any array of comments in global order and fail closed on
  ambiguity; they need no change to read two issues. `lib/merge-grant.mjs` states that the parser and effect reader
  must not change (`:19-20`); this design keeps that.
- `control-room-routing.spec.mjs` is a census: it scans every live script and workflow for issue bindings, with
  negative controls for each binding form. It can be turned from "only these #80 lines" into "only the ledger file
  names control-room numbers, and every literal equals the ledger's active issue".
- `synthetic-github.mjs` and `merge-grant-fixture.mjs` already stand in for the comments API in CLI-level proofs, and
  the negative controls in `negative-controls.yaml` (NC-F9-PROVENANCE-NOT-CHECKED `:3326`, the `controlComments`
  mutation at `:3373`, NC-F9-CLI-NO-GRANT-INPUT) prove the grant path is live.

## 4. Prior art outside the repo

- **Segmented append-only logs.** Apache Kafka keeps a partition as a sequence of segment files; writers append only to
  the active segment, readers read across segments in offset order, and a roll creates a new active segment without
  touching closed ones (https://kafka.apache.org/documentation/#design_filesystem). The control room is the same shape:
  #80 is a closed segment, #273 the active one, the comment id the offset.
- **Event sourcing.** State is a fold over the whole event log, never over its tail
  (https://martinfowler.com/eaaDev/EventSourcing.html). Dropping old segments drops state, here the open HOLD.
- **Single source of configuration.** A value used by several programs lives in one file they all read, and a check
  holds every other copy equal to it (the same principle as the routing census).

## 5. Options

| | Design | Cost | Risk |
|---|---|---|---|
| A | Switch the constant to 273 (read #273 only, freeze #80) | One line | Releases the #80 HOLD; loses supersession and the hold-floor history; the audit stops seeing the #80 AUTO_MERGE record; the next rollover repeats the loss. |
| B | **Ledger list `[80, 273]` in one file**: readers fold all issues, writers use the last, provenance accepts any ledger issue of the target repository | M | Two issues to read per snapshot (about 35 REST pages). Grants from #80 stay valid, but each binds an exact head, base and branch, so only a PR still at that exact state could use one, and none exists. |
| C | B, but grants accepted only from the active issue (holds and resumes from all) | M | At the next rollover, a grant posted just before the switch for a PR that is still open stops counting, so the PR waits for a re-grant. A HOLD and its RESUME split across issues are still read correctly. |

## 6. Recommendation: option B

### 6.1 Design

1. **One ledger file**, `scripts/agent-control/control-room.json`:
   `{ "ledger": [80, 273], "rollover_at": 2350, "cap": 2500 }`. The active issue is the last entry. JSON, so the
   PowerShell worker (`ConvertFrom-Json`), the JS libraries and the specs read the same file. A small
   `lib/control-room.mjs` exports `LEDGER_ISSUES`, `ACTIVE_CONTROL_ISSUE` (the last) and `isLedgerIssue(n)`, and checks
   on load that the list is non-empty, strictly increasing positive integers.
2. **`events.mjs`** re-exports `ACTIVE_CONTROL_ISSUE` from it and drops `CONTROL_ISSUE`, so no caller can take one
   issue by accident. Readers import `LEDGER_ISSUES`, writers `ACTIVE_CONTROL_ISSUE`.
3. **Readers fold every ledger issue** (R2, R3, R6 dedupe, R7 audit, R9 worker): fetch each issue separately with full
   pagination, concatenate, and hand the array to the unchanged `collectAuthority` / `evaluateMergeGrant` /
   `existingRecordsFor` / `auditMergeRecords`. **Any issue that cannot be read makes the whole snapshot unverified**,
   never a partial fold (a partial fold would hide a newer HOLD). One fetch per issue also keeps each `gh` buffer at
   one issue's size.
4. **Provenance** (R5): `onTargetIssue` accepts `https://github.com/<repo>/issues/<n>#issuecomment-<id>` (or the API
   form) for `n` in `LEDGER_ISSUES` and nothing else. R4 uses the same set for cited ChatGPT reviews.
5. **Writers** (R6, R7) post only to `ACTIVE_CONTROL_ISSUE`; `merge-record.mjs` reports the issue the record was found
   on or posted to, not a constant. A record already on #80 is "already recorded" and is never posted again on #273.
6. **Worker** (R9): `-IssueNumber` defaults to the active issue from the JSON; selection reads every ledger issue
   (one `gh issue view` per issue, comments concatenated) and posts to the active issue. Its machine-lock name stays
   keyed by repository and active issue (see 9, risk 5).
7. **Workflows** keep literal `273` where Actions expressions cannot read a file (`if:` at
   `agent-control-autopilot.yml:129`) and in the two github-script calls; the census pins every literal to the
   ledger's active issue. Error texts in `agent-control-gate.yml` say "control-room ledger" instead of "#80".
8. **Rollover** then means: append the new number to `ledger`, change the workflow literals (the census fails until
   they match), and update the prose CLAUDE.md already lists. CLAUDE.md's rollover rule gains
   `scripts/agent-control/control-room.json` as the first item.

Unchanged: the envelope, the parser, the effect reader, the allowlist, the edit fail-closed rule and the grant binding.
D-399 item 3 rules where admission is read; it does not rule on those.

### 6.2 Packet

- **Id:** V1-FU-LEDGER-273. **Lane:** gate. **Size:** M (the ledger row says S; R2 to R9 plus their specs, negative
  controls and the Windows worker harness are more than S). **Priority:** P1 as listed.
- **Write set:** `scripts/agent-control/control-room.json` (new), `scripts/agent-control/lib/control-room.mjs` (new),
  `lib/events.mjs`, `lib/truth.mjs`, `lib/merge-grant.mjs`, `lib/merge-record.mjs`, `auto-merge-admitted.mjs`,
  `record-auto-merge.mjs`, `audit-merge-records.mjs`, `claude-worker.ps1`, `install-claude-worker.ps1` (text),
  `select-directive.ps1` and `select-directive.mjs` (doc comments), `.github/workflows/agent-control-gate.yml` (text
  only), `scripts/agent-control/negative-controls.yaml` (entries whose `match` text changes, plus the new controls in
  section 8), the specs and helpers in section 7, `docs/development/AGENT_CONTROL_PLANE.md`,
  `docs/development/AGENT_AUTOPILOT_POLICY.yaml` (`execution_authority` text), CLAUDE.md and AGENTS.md (rollover rule
  item).
- **Prohibited:** changing `lib/control-envelope.mjs`, `lib/authority-effects.mjs`, the allowlist or the edit rule;
  re-enabling the Autopilot workflow or turning wake posting on (D-272.4); posting, editing or deleting any comment on
  #80 or #273 from code or proofs; `lib/platform-dag.mjs` and `KEYFLOWOS_PLATFORM_DAG.yaml` (R13, an inactive contract;
  left for its own row); production.
- **Invariants:** fail closed on any unread issue; a grant binds the exact PR, packet, branch, source head, PR head and
  base as today; holds are read over every candidate in global order across all ledger issues; writers never target a
  non-active issue.
- **Proof obligations:** the RED tests of section 7 fail on `7ecbb2f6f` and pass on the head; `node --test
  scripts/agent-control/tests/*.spec.mjs`; `node scripts/agent-control/validate-dag.mjs`; the Agent Control Worker
  Proof workflow (Ubuntu and Windows legs, all negative-control shards LIVE, none VACUOUS); `node --test
  scripts/agent-memory/tests/lib.spec.mjs` if CLAUDE.md, AGENTS.md or agent-memory text changes; two independent
  reviews (security-tenancy and correctness-regression) under D-222.
- **Stop conditions:** a test that pins #80 behaviour cannot be re-pointed without weakening it; the fold needs a parser
  change; the worker cannot read two issues without a lock or dispatch change beyond 6.1 item 6.

## 7. Tests

### 7.1 Existing coverage of these readers

`merge-grant.spec.mjs` (44 tests, provenance at `:126-127`), `admission.spec.mjs` (53), `merge-cli.spec.mjs` (28, reads
`/issues/80/comments` through `helpers/synthetic-github.mjs:67`, asserted at `:99`, `:125`), `merge-record.spec.mjs` (30,
server stub `:314`), `merge-record-audit.spec.mjs` (21, `:179`), `reconcile.spec.mjs` (16), `authority-effects.spec.mjs`
(72; `:2411` asserts the first `gh` call reads `issues/80/comments`), `control-envelope.spec.mjs` (27),
`select-directive.spec.mjs` (25), `control-room-routing.spec.mjs` (6), the Windows worker suite
(`tests/windows/worker-lock.spec.mjs:98`, `:108`, `:286` match "issue 80" in log text), and `negative-controls.yaml`
(323 controls; the F9 ones prove the grant path). All of them model a single issue.

### 7.2 RED tests the packet adds (each fails on `7ecbb2f6f`)

1. **Grant on #273 is honoured** (`merge-grant.spec`): a valid grant whose URL is `.../issues/273#issuecomment-N`,
   exact binding. Main: `merge_grant_provenance_not_target_repository`. Green: `merge_grant_valid`.
2. **Grant on a non-ledger issue is refused** (`merge-grant.spec`): the same grant at `.../issues/999#...`. Passes on
   main and must keep passing: it holds the provenance set exact (a guard, not RED).
3. **HOLD on #273 after a #80 grant denies the merge** (`merge-cli.spec`, synthetic GitHub serving `/issues/80` and
   `/issues/273`): the CLI with `--grant-only` and with `--merge`. Main reads #80 only and admits; green:
   `merge_grant_target_held`, no PUT.
4. **RESUME on #273 releases a #80 HOLD** (`merge-cli.spec`): HOLD_SET on #80, HOLD_CLEAR RESUME on #273, then a new
   grant on #273. Main: held (and provenance-denied); green: granted.
5. **An unreadable ledger issue is unverified, not empty** (`reconcile.spec` for `truth.fetchComments`;
   `merge-cli.spec` for the CLI): #80 reads, #273 returns 500. Main never asks for #273; green: `AUTHORITY_UNVERIFIABLE`
   / evaluator error, no merge.
6. **The recorder posts to the active issue and dedupes across the ledger** (`merge-record.spec`, server stub): (a)
   no record anywhere: exactly one POST, to `/issues/273/comments`; (b) the record already on #80: no POST, outcome
   `ALREADY_RECORDED`. Main posts to #80 in (a) and, if the stub serves #273 only, posts again in (b).
7. **The audit sees records on every ledger issue** (`merge-record-audit.spec`): one record on #80, one on #273, two
   merged impl PRs: clean. Main reports the #273 one missing.
8. **A ChatGPT review cited on #273 is fetched** (`merge-cli.spec`): `evidence_location` on #273 counts; one on #999
   does not.
9. **The ledger is one place** (`control-room-routing.spec`, replacing `LEDGER_80`): (a) `control-room.json` parses,
   is strictly increasing, and its last entry is `ACTIVE_CONTROL_ISSUE`; (b) no live script or workflow binds a
   control-room issue number except through the ledger, and every workflow literal equals the active issue; (c)
   `events.mjs` exports no `CONTROL_ISSUE`. Main fails (a) and (c).
10. **Rollover simulation** (new, `control-room.spec.mjs`): with the ledger injected as `[80, 273, 4000]`, the fetchers
    read all three issues, provenance accepts all three, and the writers post to 4000 only. Proves the next rollover is
    a data change.
11. **Worker** (`tests/windows`, harness): the default issue is the active one; selection sees a DIRECTIVE on #273 and a
    HOLD on #80 in one fold; MOMENTUM posts go to #273. Main reads #80 only.
12. **Edits still fail closed** (`merge-cli.spec`): an edited prose comment from the allowlisted account on #273 makes
    the CLI deny `merge_grant_authority_unverified`. Passes on main for #80; added so the move cannot narrow the rule.

## 8. Guard

- The census in 7.2 item 9: the ledger file is the only place a control-room number is defined, workflow literals are
  pinned to it, and the stale-entry check stays.
- New negative controls, each must be LIVE: NC-LEDGER-READS-ONE-ISSUE (fetch only `LEDGER_ISSUES[0]`; tests 3, 4, 7
  fail), NC-LEDGER-WRITES-ARCHIVED (post to `LEDGER_ISSUES[0]`; test 6 fails), NC-LEDGER-PARTIAL-READ (skip an issue
  that errors; test 5 fails), NC-PROVENANCE-ANY-ISSUE (accept any issue number; test 2 fails). Update the `match` text of
  NC-F9-PROVENANCE-NOT-CHECKED and the `controlComments` control (`negative-controls.yaml:3326`, `:3373`) so they do
  not go VACUOUS.
- A **rollover check** for later: `status.mjs` (or the docs wave) warns when the active issue passes `rollover_at`
  comments. Small and optional; the 2,350 trigger is already in CLAUDE.md, and #273 is at 1,067.

## 9. Risks, including security

1. **The move alone does not make #273 authority effective** (1.2, 1.3): the edit rule keeps every fold unverified,
   and #273 has no envelope messages. Both are owner questions below. Until they are settled, the automated merge path
   stays fail-closed, which is safe.
2. **The HOLD gap is latent, not live:** nothing machine-merges today. It becomes live when the Autopilot is
   re-enabled, and v1 wave merges stay outside these readers either way.
3. **Authority attests an account, not an agent.** Control-room authority is attributed to the allowlisted account,
   and what marks a message as ChatGPT's is its envelope's `sender:` field. `lib/merge-grant.mjs` already states this
   limit for #80; reading #273 applies the same limit to a busier channel where every agent posts. The envelope
   parser errs towards denial when a message is ambiguous. This is a known limit to state, not one the move opens; a
   separate account for the ChatGPT relay would narrow it (owner question 2).
4. **The provenance set must be exact.** Widening it to "any issue of the repository" would let an authority-shaped
   comment on a PR thread or another issue count. Test 2 and NC-PROVENANCE-ANY-ISSUE hold this.
5. **Worker upgrade overlap.** The machine lock is keyed by issue (`claude-worker.ps1:171`). During an upgrade, an old
   worker on #80 and a new one on #273 would hold different locks on one machine. Low risk (#80 takes no new comments,
   and nothing posts envelopes there), but the packet should key the lock by repository only, or document a stop and
   start. NC-WORKER-LOCK-KEYED-BY-ISSUE exists and must stay LIVE or be amended deliberately.
6. **Read cost.** About 35 REST pages per snapshot now, twice for `--merge`, per open `impl/*` PR on the hourly
   reconcile. Within the `GITHUB_TOKEN` rate limit at today's volumes. #80 cannot be cached safely, because edits remain
   possible.
7. **#80 is open and unlocked.** It takes no new comments, but allowlisted comments can still be edited, and any such
   edit fails the fold closed. Locking does not stop the owner editing. Stated, not fixed here.

## 10. Owner questions

- **OQ-RND-L273-01: edited comments on the ledger.** Fourteen prose comments from the allowlisted account (4 on #80,
  10 on #273) were edited, so the fold is permanently unverified and no automated grant can ever pass. Options: keep
  the rule (automation stays off); pin a reviewed list of those exact edits (comment id, `updated_at`, hash of the
  current body, each checked to claim no authority type now), so any new edit still fails closed; or read GitHub's
  edit history for each edited comment and fail closed only when a past revision claimed authority (GraphQL
  `userContentEdits`, not reachable from every runner). **Recommended default:** keep the rule in this packet. Open
  `V1-FU-LEDGER-EDIT-PINS` (S) for the reviewed list, and add "control-room comments are never edited; post a
  correction" to CLAUDE.md and AGENTS.md.
- **OQ-RND-L273-02: who posts machine-read authority on #273, and in what form.** D-399 moves HOLD, RESUME and grants
  to #273, but #273 carries only prose, and owner rulings reach it as prose relays from the Claude lane, which the
  parser ignores by design (`sender` must be `chatgpt`). **Recommended default:** machine-read authority on #273 uses
  the existing #80 envelope unchanged, posted with `sender: chatgpt` by ChatGPT or by the owner. Agents never post
  envelopes with that sender. Prose relays stay records, not machine authority. AGENT_CONTROL_PLANE.md gets the
  template.
- **OQ-RND-L273-03: the local worker.** The routing spec records that retargeting `claude-worker.ps1` is an owner
  ruling, because it starts DIRECTIVE dispatch on #273. **Recommended default:** include it. D-399 item 3 covers
  "readers that still fold #80", and the worker's selection is such a fold. Its posts to #80 would be refused at the
  cap anyway.

Not an owner question, a follow-up candidate: v1 `wave/*` merges (D-239, D-278) check no machine HOLD. A pre-merge
step that folds the ledger and refuses on a HOLD for the wave's packets (`FU-WAVE-MERGE-HOLD-CHECK`, S) would make
D-399's intent hold for the merges that actually happen. It needs OQ-02 settled first.

## 11. Limits

The comment snapshot is from one moment (about 08:45 UTC on 2026-12-03). Deleted comments cannot be seen in a snapshot.
GitHub's refusal of a 2,501st comment is taken from CLAUDE.md and D-319, not tested here, since nothing was posted.
Whether the owner's Windows worker is installed and running was not checked.
