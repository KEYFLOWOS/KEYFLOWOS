# Agent memory layer

Working memory for the AI coding agents that build KEYFLOWOS v1 (owner ruling D-253, 2026-11-22, issue #80).
Docs and scripts for the agents' process only: no product code, and no new authority. Everything here either
points at an authoritative source or is derived from one.

**Resuming with no context? Read, in this order, and nothing else first:**

1. `docs/reconstruction/handoff/ORCHESTRATOR-STATE.md`: standing instructions, in-flight work, open owner questions.
2. `docs/reconstruction/handoff/V1-STATUS.md`: what is done, what is ready (generated).
3. The one procedure file below that matches what you are about to do.

Taking over the Claude lane from another account or session? Read `ORCHESTRATOR-TAKEOVER.md` in this folder too: it
says what carries over, what does not (the scheduled loop, background agents, the owner's PC session, private briefs
on the owner's Drive), and the first message to use.

Then run `git fetch origin main && node scripts/agent-memory/status.mjs --check`. It compares packet status and
stall state, not the sha, so it stays "current" across merges that change neither packet status nor stall state. If it
says STALE, packets have landed or crossed the stall budget since the status was generated: regenerate it, and expect
the state file to be behind too. "Current" says nothing about the state file: that is hand-written, carries its own
timestamp, and is only as fresh as that.

| Layer | What it is here | Authoritative? |
|---|---|---|
| Working | The live conversation context | No. Temporary |
| Episodic | Issue #273 (archived predecessor: #80), git history, PRs | Yes. Append-only |
| Semantic | Plan, rulings, state file, generated status | Plan and rulings yes; state file is a checkpoint; status is derived |
| Procedural | The briefs and runbooks in this folder | They restate rulings; the rulings win |
| Consolidation | The rewrite rules below | - |
| Retrieval | `bundle.mjs`, `status.mjs`, `next.mjs`, `board.mjs` | No. Derived projections |

Research this is built on: issue #106 (the owner's memory-architecture research),
`architecture/memory/KEY-MEMORY-CONTEXT-GENOME.md`, `docs/intelligence/research/contracts/CONTEXT-BUNDLE-SCHEMA.yaml`,
`docs/intelligence/research/dossiers/HERMANS-PROGRAMMERS-BRAIN.md`, `docs/intelligence/AGENT-CONTINUITY.md`.
Those are research and historical records; none of them authorizes implementation by itself. D-253 does, for this
folder, `scripts/agent-memory/` and the state and status files in `docs/reconstruction/handoff/` only. This is a projection of the one memory architecture for one consumer (the coding agents), not a second
memory engine (#106 comment 5982170811: "One memory architecture, many projections and consumers").

---

## 1. Working memory: the live context

Research term: "transient working/activation memory", kept "separate from durable canonical memory" (#106 comment
5982274201). Hermans dossier, anti-overload law: "MORE CONTEXT != MORE UNDERSTANDING".
AGENT-CONTINUITY: "Conversation/session memory is temporary. Repository intelligence is durable."

The context is the scarcest resource an orchestrator has. Rules for keeping it small:

- **Delegate wide reads, take back conclusions.** Reading the plan, the build map, a long diff, a CI log or issue
  #273 (or archived #80) goes to a subagent that returns an answer with `file:line`, not the text.
- **Never paste logs.** A suite result is one line: counts, the R0 line as printed, the head sha. Failures: the
  failing test names and the first error, nothing more.
- **One status line per event.** A packet return, a review verdict, a CI result or a merge is one line in the
  conversation and one row in the state file.
- **Point, do not retype.** A child session gets a path to a brief and a packet id (`PACKET-WORKER-BRIEF.md`), not
  the brief. A reviewer gets a path, a sha range and the facts, not a restated procedure.
- **Compile, do not load.** For a packet, read its bundle (`bundle.mjs`), never the whole plan (about 740 KB) or the
  whole build map (about 240 KB).
- **Nothing material lives only in the context.** An owner ruling, a finding, a decision to reorder: write it to
  issue #273 or a file in the turn it happens. "No procedure may require hidden conversational context to execute
  correctly" (#106 comment 5994966639).
- **When the context is getting long** (AGENT-CONTINUITY, "Chat-length risk protocol"): start no new broad
  investigation, finish the current atomic step, rewrite the state file, record the exact next action, and hand
  over to a fresh session. Do not trade continuity for one more tranche.

## 2. Episodic memory: what happened

Research term: "episodic memory". Rule from #106 comment 5981828884: "forgetting should not erase authoritative
evidence/audit history"; raw evidence "is never replaced by summaries" (5982274201).

- **Issue #273** (the active control room, D-319/Q69; archived predecessor: **issue #80**, read-only at GitHub's 2,500-comment cap): every DIRECTIVE, ACK, CLAIM, RETURN, PROGRESS, REVIEW and owner ruling (D-nnn).
- **Control-room rollover rule (2,500-comment cap):** GitHub caps issue comments at 2,500. When the active control-room issue reaches **2,350 comments** (150-comment buffer), the orchestrator opens a successor control-room issue linking back to the retiring issue and its archived predecessors, posts one final pointer comment on the retiring issue naming the new issue number, stops posting operational updates on the retiring issue (never editing or deleting archived comments: an edited allowlisted comment fails every authority read closed), appends the successor to `scripts/agent-control/control-room.json` (the ledger every authority reader folds and whose last entry writers post to; V1-FU-LEDGER-273), and updates `CLAUDE.md`, `AGENTS.md`, `docs/development/agent-memory/*`, `scripts/agent-memory/lib.mjs` (and `scripts/agent-memory/tests/lib.spec.mjs`), and `BOARD.md` (`coord/board`) in the next wave PR. The same PR updates the workflow literals that `scripts/agent-control/tests/control-room-routing.spec.mjs` flags (workflows cannot read the ledger file). Stop the local worker (`claude-worker.ps1`) before that PR merges and restart it from the merged main: it reads `control-room.json` only at start and keys its machine lock by the active issue, so an old and a new worker would not exclude each other.
- **Git history**: commits on main, `pkt/V1-*` branches (a packet's full RED and fix history), wave PRs and their
  review threads.

Append-only and authoritative. **Never loaded whole.** Search it:

```bash
git log --oneline origin/main --grep 'pkt/V1-<ID>'            # a packet's commits on main
git log --oneline origin/main -- <path>                       # what touched a file
git log origin/main --format='%h %s' --grep 'D-2[0-9][0-9]'   # commits that record rulings
gh api 'repos/KEYFLOWOS/KEYFLOWOS/issues/273/comments?since=2026-11-27T00:00:00Z&per_page=100' --jq '.[] | select(.body | test("D-319")) | {id, body}'   # one ruling on #273
```

(`gh issue view <N> --comments`, as `CLAUDE.md` gives it, was refused with HTTP 403 in the cloud sessions on
2026-11-22; the `gh api` form worked.) Where `gh` is not available, use the GitHub issue tools, read the newest page of comments first, and have a
subagent do it and return only the comment id and the ruling text. Summaries in the semantic layer must always
name where the evidence is (a D-nnn, a comment id, a sha, a PR number) so anyone can drill down.

## 3. Semantic memory: what is true now

Research term: "semantic/schema memory". Genome doc section 5, "Canonical versus derived state": canonical state
must be enough to rebuild every derived projection, and a projection links to authority, it does not compete with it.

| File | Kind | Written by |
|---|---|---|
| `docs/reconstruction/V1-PLAN-RECUT.json` | Canonical: the plan of record, every packet | Rulings commits |
| `docs/reconstruction/BUILD-MAP-001.md` | Canonical: every owner ruling D-nnn, once recorded | Rulings commits |
| `docs/reconstruction/handoff/ORCHESTRATOR-STATE.md` | Checkpoint, hand-written: only what cannot be generated | The orchestrator, on every event (section 5) |
| `docs/reconstruction/handoff/V1-STATUS.json`, `V1-STATUS.md` | Derived, GENERATED: status of every packet, counts, critical path, ready list | `node scripts/agent-memory/status.mjs` |
| `docs/reconstruction/handoff/BOARD.md` | Derived, GENERATED: the V1 board (who does what next) from `WORK-LEDGER.json`, with the control-room issue from `scripts/agent-control/control-room.json`. It is meant to replace the hand-kept board on branch `coord/board`; nobody hand-edits it. Not yet: `programme-status.mjs` reads `coord/board` and parses the hand-kept board's `| P123 |` rows; the generated board keeps only the few in-flight rows that carry a P number, in another column layout, so a copy would drop or misread those counts (FU-BOARD-PROGRAMME-STATUS-SOURCE). Run `status.mjs` before `board.mjs`: the board embeds the V1-STATUS main sha | `node scripts/agent-memory/board.mjs` |
| `docs/reconstruction/handoff/MASTER-TIMELINE.json`, `MASTER-TIMELINE.md`, `PACKET-MAP.md` | Derived, GENERATED (D-405): every packet of every plan in milestone and dependency order with its readiness, and the same packets by app and code area | `node scripts/agent-memory/master-timeline.mjs` |
| `docs/reconstruction/V1-HANDOFF-2026-11-20.md`, `handoff/V1-STATUS-2026-11-20.json` | Dated records (20 Nov). Still the reference for build rules and local setup; their counts are superseded by `V1-STATUS.md` | Nobody: do not edit |

Order of authority when two disagree: active control-room ruling (issue #273; archived predecessor: #80), then `BUILD-MAP-001.md` and the plan, then the state file,
then the generated status. A contradiction is reported (CONTRADICTION on #273, under the standing directive), not
silently resolved (#106 comment 5994966639: "A contradiction is a valid state, not an exception to hide").

`V1-STATUS` says how each packet's status was derived and lists the uncertain ones. It sees only main: work on
branches, PRs and child sessions is in the state file's section 3. Each ready row also carries `ready_since` (the newest
evidence commit date among its dependencies, the plan's snapshot date when it has none, or `null` when unknown) and
`stalled: true` when `main_commit_date - ready_since` exceeds the default **14 days** budget (`STALL_BUDGET_DAYS` in
`scripts/agent-memory/lib.mjs`); unknown `ready_since` is never marked stalled. The **Ready but stalled** section in
`V1-STATUS.md` is purely **informational** and deterministic from `main` alone (no wall clock, no branches, no automatic
action, notification, or reassignment — a person decides what a stall means).

## 4. Procedural memory: how to do it

Research term: "procedural/skill memory". #106 comment 5994706532: "automation is not authority"; a learned
procedure is not permission. Each file below restates rules the owner already ruled; none grants anything.

| File | Use it when |
|---|---|
| `PACKET-WORKER-BRIEF.md` | Assigning a packet to a child session (the brief, verbatim, by packet id) |
| `ACCEPTANCE-REVIEW-BRIEF.md` | A packet branch returns: two-lens independent review |
| `CONFIRMATION-REVIEW-BRIEF.md` | A small repair delta needs confirming |
| `WAVE-RUNBOOK.md` | Compacting packets into a wave, proving it, the PR, merge conditions |
| `CHECKLISTS.md` | The repeatable checklists every lane ticks: session start, packet, wave, merge, handoff, advisory review |
| `WORKFLOW-IMPROVEMENTS.md` | D-274: how we speed up with no compromise: the adopted rules every lane follows, owner proposals, research in progress and an experiments log. Read it at session start |
| `LIVE-PROOF-RUNBOOK.md` | Exactly how to run the server proof at one head, the web proof, live journeys and browser sweeps (with RED at the base), and reviews in detached worktrees, on any machine |
| `OWNER-QUESTION-FORMAT.md` | Asking the owner, and recording the answer as D-nnn |
| `MEASUREMENT.md` | Checking what this layer saves, and the resume test |

A procedure changes only with the ruling that changes its rule, in the same commit.

## 5. Consolidation: when each file is rewritten

Research term: "replay/consolidation". Genome doc section 13: consolidation must not delete raw evidence because a
newer belief won, and must not silently overwrite contradictory claims.

| Event | Rewrite | In the same turn |
|---|---|---|
| A PR merges to main | Regenerate `V1-STATUS.*` (`git fetch origin main && node scripts/agent-memory/status.mjs`). State file: remove the merged row from section 3, update next actions; remove from section 2 any ruling that merge carried to main | PROGRESS on #273 (per wave) |
| A packet returns | State file section 3: one row with branch, head sha, verdict so far, next action | RETURN on #273 (per packet) |
| A review verdict arrives | State file section 3: that row's state and next action | - |
| The owner rules | Post D-nnn on #273 first. State file: section 2 gains the ruling, section 4 loses the question. Next rulings commit: `BUILD-MAP-001.md`, and the plan if a packet is added | - |
| A packet is started | State file section 3: one row (child session id, "Building") | - |
| The context is getting long | Whole state file, then hand over | - |

The state file and `V1-STATUS.*` are committed on the next rulings or wave commit; between commits the orchestrator
may keep the state file on its own branch, pushed (an unpushed file is not memory).

**What is dropped from the state file, and where its evidence stays:**

| Dropped | Evidence stays in |
|---|---|
| A merged wave's row, its suite totals and review verdicts | The PR body and review threads; the PROGRESS comment on #273 (or archived #80); the merge commit |
| A returned packet's findings and how each was closed | The RETURN comment on #273 (or archived #80); the `pkt/V1-<ID>` branch history |
| A ruling's summary, once recorded | `BUILD-MAP-001.md` row D-nnn; the #273 (or archived #80) comment |
| An answered owner question | The D-nnn that answered it |
| Yesterday's working rules that became procedure | The runbook; git history of the state file |

The state file is rewritten, never appended to: it should stay about the size it is now. Nothing on #273 or archived #80, no commit
and no `pkt/*` branch is ever deleted or rewritten to make memory smaller.

## 6. Retrieval: the context bundle

Research term: "task-specific projections" (#106 comment 5981894417); genome doc section 12, "Retrieval and Context
Compiler"; contract candidate `CONTEXT-BUNDLE-SCHEMA.yaml`.

```bash
node scripts/agent-memory/bundle.mjs <PACKET-ID>            # Markdown: what a worker or reviewer reads
node scripts/agent-memory/bundle.mjs <PACKET-ID> --json     # the schema-shaped object
node scripts/agent-memory/status.mjs                        # regenerate V1-STATUS.json and V1-STATUS.md
node scripts/agent-memory/status.mjs --check                # exit 1 when the committed status is stale
node scripts/agent-memory/board.mjs                         # regenerate handoff/BOARD.md from WORK-LEDGER.json (run status.mjs first)
node scripts/agent-memory/board.mjs --check                 # exit 1 when the committed BOARD.md is stale
node scripts/agent-memory/master-timeline.mjs               # regenerate handoff/MASTER-TIMELINE.json, MASTER-TIMELINE.md and PACKET-MAP.md (run status.mjs and roadmap.mjs first)
node scripts/agent-memory/master-timeline.mjs --check       # exit 1 when those three files are stale; master-timeline.spec.mjs (MT-17) enforces this in CI (allowing V1-STATUS-only waves)
node --test scripts/agent-memory/tests/*.spec.mjs           # the scripts' own tests
```

Both scripts read `origin/main` through local git (`--ref <ref>` reads another ref, for example a wave branch whose
rulings are not on main yet; `status.mjs` then needs `--stdout`, because the committed files come from origin/main
only). No network, no database. Run `git fetch origin main` first, from a full-history clone: `status.mjs` refuses
to write or `--check` on a shallow clone (`git fetch --unshallow origin`) and only warns under `--stdout`
(FU-STATUS-SHALLOW-CLONE). Its inputs at the ref are the plan, the verification file, the journey census,
`WORK-LEDGER.json` (in-flight rows' `aliases`) and the wave records under `.agent-control/waves/`
(STATUS-ID-ALIAS, D-404): a commit that changes any of them generates the status with `--ref HEAD`, and the write is
refused while the working tree's copy differs from the ref's. A packet built under another id reads done when a fix
or feat commit names a ledger alias of it, or is a reviewed commit of an admitted wave merge whose record lists it
and touches a path of its write set, naming no id-shaped token (FU-L-099, P161, D-399) that is not the packet's own
(`via` in V1-STATUS.json names the route). Wave merges are found on the ref's first-parent history, so regenerate on
a branch rebased on main, not one that merged main in (a wave merged into main meanwhile would be missed: it errs to todo). The
tests (`scripts/agent-memory/tests/*.spec.mjs`) run in CI's Type Check job (`ci-cd.yml`), on its default shallow
checkout; no CI job runs `status.mjs --check` yet (FU-STATUS-CHECK-IN-CI).

`BUILD-MAP-001.md` is an input too (STATUS-RECORDED-DELIVERY part 1). A MOOT check in `V1-VERIFICATION.json` on a
packet nothing delivers must carry `ruling: "D-nnn"`. That must be a row under a "### Owner rulings" heading of
section (g) (a dated "Owner rulings, YYYY-MM-DD" heading; fences and HTML comments ignored), not marked WITHDRAWN, holding a sentence of exactly the form
"<ids> is moot." or "<ids> are moot." with the packet id among the ids (D-394: "`S0-SEC-LANE-DEPLOY` is moot.").
Any other wording, or a row that only names the packet, does not count. No word list can catch every withdrawal, so the check must also carry `later_rows_read`: exactly the later ruled
rows of section (g) (higher D numbers) that cite the ruling or name the packet, each read and found not to undo it.
A new such row makes the list stale and stops the script until it is re-read. For S0-SEC-LANE-DEPLOY under D-394
that is `["D-397", "D-399"]` today. A cited ruling must have exactly one row. One that any other sentence names
with a withdrawal or reversal word cannot be cited even if listed: that test ignores direction (D-247 "WITHDRAWN as
moot by D-248" also spends D-248), which only fails closed. Write the moot sentence as plain text: bold or
italics around it ("**`X` is moot.**") hide it. The form is positive, so a
qualifier in a separate sentence ("`X` is moot. Only if Y.") is not seen: the reviewer of the MOOT check reads the
whole row. The packet then reads done
(`no-evidence+moot`, `prior-status-file+moot`, `ruling` in the row); any other shape stops the script. Commit a
rulings edit before regenerating the status, and use `--ref HEAD`: the write is refused while the tree's build map
differs from the ref's.

Guard G-ALIAS-5 ("named but not counted", RND-STATUS-ID-ALIAS P2.6): `status.mjs --guard` (and `--check`) fails when
a packet that does not read done and has no check is named, over the ref's full history, by:
- a first-parent PR merge message from before PR #419 (`PR_MERGE_CUTOFF` in status.mjs; later merges are counted
  through their wave records, and PR CI never sees a merge message, so a title cannot turn main red after merge);
- a `pkt/V1-<id>` merge;
- a `test` subject;
- a fix, feat, refactor, perf, ci or build subject or body.

Notes:
- "Not done" includes in progress: a packet held in progress (journey red, one side delivered) that a commit names
  fires too.
- Reverting a packet's commits makes the guard fire on the original commits, so the revert PR must carry a check.
- Only a recorded check clears a hit (any verdict; for a cross-reference, a NOT_FOUND whose note names the mention).
- The verification file's `g_alias_5_acknowledged` list holds the hits found when the guard landed. It may only
  shrink (`ledger-sizes.mjs`; adding an entry fails `gate-ledger-monotonic`). An entry leaves when its check lands,
  and an entry that no longer fires stops the guard.
- CI runs `status.mjs --guard --ref HEAD` and the guard's spec in the `gate-ledgers` job, which checks out full
  history. A shallow clone is refused.
- Do not name a not-done plan id in a code or test commit unless the commit delivers it.
- A wave that is not merged yet (FU-G-ALIAS-5-PENDING-WAVE, `RND-G-ALIAS-5-PENDING-WAVE.md`). A wave record counts
  its commits only after the wave's merge, so without this rule the wave's own RED test would fail the guard on the
  wave's own pull request. The guard first finds the base of the change from the ref's tip:
  - a pull request merge commit (two parents, titled exactly "Merge <head> into <base>" with the full shas of
    parent 2 and parent 1, as GitHub builds it): the base is parent 1;
  - any other tip (a branch head): the base is `origin/main`. In a clone without that ref the base is not known and
    nothing is left out: the guard behaves as it did before this rule.

  It then leaves out a commit for a packet when all of these hold at the ref:
  - a record `.agent-control/waves/<name>.yaml` says `wave_branch: wave/<name>`, is not `kind: docs`, and lists the
    packet's plan id exactly;
  - the change itself brings that record: the file is absent at the base, or differs from the base's copy;
  - the ref's first-parent line holds no admitted merge of that wave;
  - the record's `reviewed_head` is a full sha on the first-parent line of the branch head (at a pull request merge
    commit: of parent 2);
  - the commit is `reviewed_head` or an ancestor of it, and is not base line. Base line is the history of the base,
    of `origin/main` where the clone has it, and of every "Merge pull request #N" merge commit the ref holds.

  The guarantee, as the code gives it: nothing reachable from the base is left out, nor anything after
  `reviewed_head`, nor a packet the record does not list, nor anything on the strength of a record the base already
  holds. On main in CI the ref is `origin/main` itself, so the base is the ref and nothing is left out. A git error
  stops the guard. `--guard` prints what it left out ("not a hit"). The status files do not change: the packet
  still reads todo until the merge.

  What this rule gives up: for a wave whose merged record would not make the packet read done (no fix touches its
  write set, or its journey is red), the guard used to stop the pull request. Now the pull request passes and the
  failure is found later: in the merge queue's run, where the queue's commit carries the admitted merge title and
  the wave therefore reads merged (inferred from the titles of main's merges, not observed in a run), or on main
  after a direct merge. The fix then is a check recorded on main, where it is true.

A bundle holds: the packet entry; the full text of each ruling it cites, with the `BUILD-MAP-001.md` line; its
`r0_register` rows; its write set with which files exist; its dependencies' status; and paths (not contents) of the
brief and runbook. It follows the schema's required fields and lists its departures at the end of every bundle. Its
health is DEGRADED when a cited ruling cannot be found; today that is true of two packets, which cite "WH3-1", a
rule that has no D-nnn row.

Limits, stated once: a bundle is a derived projection and "MUST NOT outrank [its] source authority" (schema
invariant). A VALID bundle does not mean the packet's premises about the code are true: the worker still checks
them. Rulings made on #273 (or archived #80) but not yet in `BUILD-MAP-001.md` at the ref are not in the bundle: the state file's
section 2 lists them.
