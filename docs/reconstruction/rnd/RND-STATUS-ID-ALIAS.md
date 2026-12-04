# RND-STATUS-ID-ALIAS: merged work that still reads todo because it landed under another id

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Ledger row FU-STATUS-GENOME-ID-ALIAS (P1).
Read on 2026-12-04 against `origin/main` `34d98e85c` (PR #450). The committed `V1-STATUS.json` was generated at
`63782475a`. Regenerating it in memory at `34d98e85c` changes no packet's status or derivation, so every count below
holds for both commits. Script line numbers are on `34d98e85c`.
**The generators were run; product code was traced, not run.** No code, plan, ledger or `.agent-control` file was
changed. Nothing here is decided.

## 0. Summary

- **Cause.** `status.mjs` marks a v1 plan packet done only when a fix or feat commit subject on main names the
  **plan id** as a whole token (`subjectNamesPacket`, `lib.mjs:79`). Nothing else counts: not the wave record that
  admitted the merge, not the ledger row's `aliases`. Work built under a ledger id, a board P-number or a `-WEB` row
  therefore reads `no-evidence`, which means todo.
- **Why NEXT.md offers it.** `next.mjs` stops offering an alias only while the ledger row is open
  (`takenIds`, `next.mjs:91-93`). When the row is merged, the alias stops counting, the plan id is still todo in
  V1-STATUS, and it comes back as new work.
- **Sweep (section 8).** 22 items read as not done although their work is merged. Two are v1 packets offered to
  build now (the two known cases). Three are v1 packets that read in-progress because their web half landed under a
  `-WEB` id after a PARTIAL check. Ten are ledger follow-ups still `todo` whose work merged under another row: four
  are that row's aliases, six were "folded into" or "closed by" it in their R&D. Three are follow-ups still
  `in-progress` that are the merged `-WEB` rows' own scope. Four are PROGRAMME-PLAN-001 packets whose hand-set
  `status` was not updated after the merge.
- **Recommendation (section 5).** One packet, STATUS-ID-ALIAS (gate, S). `status.mjs` reads the ledger at the ref and
  counts a commit for a plan packet when it names the plan id **or a ledger alias of it**, or when it is inside the
  merge of a wave whose record lists either. All the existing tree, one-side, verification and census rules then
  apply unchanged. Four data edits go with it. A scratch simulation of this rule turns both known cases done and
  changes no other packet (section 4.1).
- **Guard (section 6).** A `--check` rule in `next.mjs`, run in CI. Every packet a merged wave record lists must
  resolve to a plan id, a ledger row or a ledger alias. Every plan id or follow-up a closed ledger row claims must
  read done, or carry a recorded verdict that says why not. A follow-up whose R&D folds it into a packet must name
  that packet's ledger row (`rnd.closed_by`), so the claim is data, not prose.
- **A second finding.** On a shallow clone `status.mjs` silently reports 33 packets done instead of 282, and no CI
  job would notice (section 1.4).

## 1. Evidence

### 1.1 Reproduction

```
git fetch origin '+refs/heads/coord/board:refs/remotes/origin/coord/board'
node scripts/agent-memory/status.mjs --stdout      # and generate() in memory, to read the rows
node scripts/agent-memory/next.mjs --stdout
```

| Plan id | V1-STATUS row | Ready list | NEXT.md "Starts next" | Where the work is on main |
|---|---|---|---|---|
| FU-GENOME-SURFACES-REVENUE (both, P0, launch) | `todo`, `no-evidence`, evidence `[]` | yes (deps met) | Claude lane, item 2 | Server half: wave M31, PR #256, commits `7312c4065` (RED), `13f3825d6`, `45848c7cb`, `0ee9b7c18`, all titled "P106". Web half: wave v1-genome-web, PR #445, merge `aa1a3cd46`, fix `4cad8222c` (22 web files), RED `3f2510d9a`. Ledger row V1-GENOME-SURFACES-REVENUE is `merged` with `aliases: ["FU-GENOME-SURFACES-REVENUE"]`. |
| RR-KEY-SAFETY-POLICY (server, P2, launch) | `todo`, `no-evidence`, evidence `[]` | yes | Antigravity, item 5 | Wave v1-p161, PR #443, merge `53ad9637b`: feat `9e0f10a43` and fixes `86c115ef8`, `ae8d5f647`, `4ce9fe837`, all titled "P161". Ledger row P161 is `merged` with `aliases: ["RR-KEY-SAFETY-POLICY"]`. |

### 1.2 What the subjects say

`subjectNamesPacket` gives these answers (run on `34d98e85c`):

| Subject | Plan id | Names it? | Why |
|---|---|---|---|
| `fix(key-cortex): P161 R4 — ...` | RR-KEY-SAFETY-POLICY | no | only the P-number |
| `chore(agent-control): wave record v1-p161 (V1-P161-RR-KEY-SAFETY-POLICY, R4 head)` | RR-KEY-SAFETY-POLICY | no | the id follows `-`, which the look-behind rejects; it is a chore anyway |
| `fix(genome): render the withheld genome state on every web surface` | FU-GENOME-SURFACES-REVENUE | no | names no id at all |
| `test(genome): RED for the web half of V1-GENOME-SURFACES-REVENUE` | FU-GENOME-SURFACES-REVENUE | no | a different id; a test commit anyway |
| `fix(genome): project finance-derived genome surfaces ... (P106, ...)` | FU-GENOME-SURFACES-REVENUE | no | only the P-number |
| `test(genome): RED proof for FU-GENOME-SURFACES-REVENUE server half (P106, Ruling B4)` (`7312c4065`) | FU-GENOME-SURFACES-REVENUE | yes | but a test commit, not compacted, so it is "other" evidence and changes nothing |
| `feat(wave M202): V1-DECIMALS-WEB (squashed from pkt/V1-DECIMALS-WEB at 7a3a55380)` | DECIMALS-WEB | **yes** | `pkt/V1-<plan id>` in the squash subject |
| `feat(wave M204): V1-PLAN-TABLE-WEB (squashed from pkt/V1-PLAN-TABLE-WEB at f39c1429c)` | PLAN-TABLE | no | `-WEB` follows; the look-ahead rejects it |

So a wave squash names the plan id only when the branch is `pkt/V1-<plan id>`. Whether a merge counts depends on
how the branch was named.

### 1.3 Who it affects

- Both lanes. A builder who takes item 2 or item 5 rebuilds merged, reviewed work. At best they spend a session
  finding that out.
- The counts. 4 points of the v1 launch track read todo (FU-GENOME-SURFACES-REVENUE M, RR-KEY-SAFETY-POLICY M), and 5
  points read in-progress (section 8, B: PLAN-TABLE L, the other two S).
- Dependants. PLAN-TABLE reads in-progress, so SWP-PUBLIC-SITE-MINOR and SWEEP-RERUN-S6 have their dependencies
  unmet. The four PROGRAMME-PLAN-001 packets in section 8 D hold 11 phase-6 packets.

### 1.4 A second finding: a shallow clone gives a silently wrong status

This session's clone was shallow (`git rev-parse --is-shallow-repository` printed `true`; 894 commits on
`origin/main`). There `status.mjs` reported **33 done, 51 in-progress, 312 todo**. After `git fetch --unshallow`
(6,698 commits) it reported **282 / 17 / 97**, which matches the committed file. Nothing warned. The likely
mechanism: on a shallow clone `firstCommitAdding` (`git log --diff-filter=A`) returns the shallow boundary commit,
which appears to add every file, and `commitsSince` (`git.mjs`) sees only the history the clone has. The prior file
has only 19 `merged-main` rows, so 33 done fits.
**No CI job catches it.** No workflow under `.github/workflows/` runs `status.mjs --check`. The agent-memory specs
run in the Type Check job of `ci-cd.yml` with the default shallow checkout, and `lib.spec.mjs:436` only checks that
`--stdout` is deterministic ("works in shallow CI checkouts"). A status file written from a shallow clone could
therefore merge unnoticed. This is a different class, offered as a follow-up in section 7 (OQ-ALIAS-03).

## 2. Root cause

### 2.1 Code

1. **Evidence is keyed on one id.** `buildStatus` (`lib.mjs:660`; the call at `:671`) calls `deriveStatus(p, ...)` →
   `commitEvidence(p.id, ...)` (`lib.mjs:366-368`). That function keeps only commits for which
   `subjectNamesPacket(c.subject, p.id)` is true. No other id enters. With no named commit and no prior-file row,
   the result is `todo / no-evidence` (`lib.mjs:481`).
2. **status.mjs reads no record that knows the other id.** Its inputs are the plan, the prior status file, the
   verification file, the journey census and `git log`. It reads neither the ledger's `aliases` nor the wave records
   under `.agent-control/waves/` (`status.mjs:23-46`). Both of those name the work and are on main.
3. **A recorded check cannot fill the gap.** `applyVerification` (`lib.mjs:56-71`) moves a todo packet only to
   in-progress, and only on PARTIAL. By design it never moves a packet to done "without a commit naming it". A
   VERIFIED verdict on a `no-evidence` row is ignored.
4. **next.mjs drops the alias at merge.** `takenIds` is built from open in-flight rows only (`next.mjs:91-93`;
   `CLOSED_STAGES`, `:24`). Test NX-08 pins it for open rows only. When the row is merged, the plan id is offered
   again from `v1Status.ready` (`:123`), because V1-STATUS still says todo.
5. **Follow-ups and PROGRAMME-PLAN-001 are not derived at all.** A follow-up's `status` and a phase-6 packet's
   `status` are hand-set (`next.mjs:133, 138`). When a merge closes them under another row's id, nothing flips them.

### 2.2 Process

1. **Ids are minted at three levels for one piece of work.** The plan id, a ledger or board id (P161, P106,
   V1-GENOME-SURFACES-REVENUE, PLAN-TABLE-WEB) and a branch or wave packet name (V1-P161-RR-KEY-SAFETY-POLICY). The
   commit convention follows the ledger id (`P161 R4 — ...`), not the plan id. RND-C section 3, cause 3 named the
   general case: "the halves of one capability are built by different lanes under different ids ... and no alias
   joins them".
2. **The alias was recorded, but for a different consumer.** The ledger rule says aliases exist "so a packet in
   flight is never offered again as new work" (`WORK-LEDGER.json` `_about.rules`). It was never wired into the done
   count.
3. **The wave record is checked for reviews, not for ids.** `agent-control-wave.spec.mjs` checks the record's
   reviews and heads. Nothing checks that its `packets` resolve to a plan id.
4. **The fix was hand reconciliation.** The docs waves record each merge in the ledger by hand (for example
   `bcf944a6c`, "V1-GENOME-SURFACES-REVENUE to merged"). They update the ledger row, but no rule says what to do
   with the plan id behind its alias.
5. **A PARTIAL verdict is never re-checked after its gap is merged.** PLAN-TABLE, FU-REMINDER-HONESTY and
   FU-STORE-ORDERS-MONEY-SCOPE were checked at `dd6fdb05a` (2026-12-02, batches 2 and 3). Their web halves landed the
   same day, later (`a383224d7`, `122ec5597` at 19:09Z; `f899b6a3e` at 21:31Z). Those commits touch exactly the files
   the checks name as missing. The verdicts still say PARTIAL.

## 3. Prior art

### 3.1 Inside the repo

| What | Where | What it does for this class |
|---|---|---|
| Ledger `aliases` | `WORK-LEDGER.json` `_about.rules`; `next.mjs:93`; test NX-08 | Joins ids, but only while in flight. 22 in-flight rows carry a non-empty `aliases` list already. Both known cases are fully described by data already on main. |
| PROGRAMME-PLAN-001 `external_ids` | HB-PLAN-TRUTH (PR #425, D-322 to D-324); `next.mjs` `externalIdErrors`; `plan-truth.spec.mjs` | An alias map with evidence for **dependency** ids that are in neither plan (P446, V1-AR-ACCESS-2b, ...). It has `status: done` plus `evidence` (the merge). This is the nearest precedent: a declared id with a merge cited. It covers dependencies only, not v1 rows. |
| Squash subject `squashed from pkt/V1-<id>` | `finish-squash.sh`; for example DECIMALS-WEB | Works when the branch carries the plan id exactly. |
| Compacted subject `pkt/V1-<id> (compacted)` | `compact.sh`; `commitEvidence` | The same, in the certain form. |
| `V1-VERIFICATION.json` checks | D-391 phase 1; `applyVerification` | Settles one-side and subject-only rows. It cannot make a `no-evidence` row done (section 2.1 point 3). |
| RND-E section 4 point 5 | `RND-E-MONEY-MATHS.md:199` | The same class seen before: "P108 built DECIMALS-SERVER under another id, and the plan was never reconciled, so the ready list offers work already done". It was handled by a PARTIAL check, not by a rule. |
| RND-C section 3 point 3; HB-PLAN-TRUTH packet 1 | `RND-C-HALF-BUILT.md:463-465, 566` | Names the cause and proposed "an alias map (plan field or file)". It was built for dependencies only (`external_ids`). |
| Per-file wave records | RND-J, `.agent-control/waves/*.yaml` | Each merge has a durable record with `wave_branch` and `packets`. That is a natural source of evidence, unused by status. |

### 3.2 Outside the repo

These are well-known practices, cited from general knowledge. The pages were not fetched in this session.

- **Git trailers** (`git interpret-trailers`, https://git-scm.com/docs/git-interpret-trailers). These are
  machine-readable `Key: value` lines at the end of a commit message. Tools resolve work items from trailers rather
  than from free text in the subject. The Linux kernel uses `Fixes:` and `Link:`. Gerrit keys a change on
  `Change-Id:`.
- **Conventional Commits footers** (https://www.conventionalcommits.org/en/v1.0.0/#specification). The footer
  (`Refs: #123`) carries references, and the subject stays human-readable.
- **GitHub closing keywords** (https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue).
  The link from a PR to the item it closes is declared once ("Closes #N"), and the item closes when the PR merges.
  No one has to edit the item by hand.
- **Jira development panel and smart commits**
  (https://support.atlassian.com/jira-software-cloud/docs/process-issues-with-smart-commits/). An issue's status
  comes from any commit, branch or PR that carries its key. When an issue moves, its old keys keep resolving to it.
- **Entity resolution / canonical id with an alias table.** This is the standard data-modelling answer. Store one
  canonical id and a table of aliases that point to it. Resolve every incoming reference through the table, and
  require every alias to resolve to exactly one canonical id.

Common thread: declare the link once, in a machine-readable place, at the time the work is admitted. Then resolve
every reader through that link, and validate that every reference resolves.

## 4. Options

| | Option | What changes | Fixes the two known cases? | Cost and risk |
|---|---|---|---|---|
| A | Hand reconciliation only | Record VERIFIED checks, or edit the prior status file | **No.** `applyVerification` cannot make a `no-evidence` row done, and the prior file is a frozen baseline. A fake `feat` commit naming the id would be fabricated evidence. | Cheap, but cannot work without breaking a truth rule. Rejected. |
| B | Ledger aliases in `status.mjs` | `status.mjs` also reads `WORK-LEDGER.json` at the ref. A commit counts for plan id X when its subject names X or an id in the same ledger row as X (the row id or its `aliases`). | RR-KEY-SAFETY-POLICY: **yes**. FU-GENOME-SURFACES-REVENUE: **no**. Its web fix `4cad8222c` names no id, and its server commits name P106, which no row aliases. | Small. The status now depends on the ledger, so the ledger is added to the input check (`treeRefMismatches`). Short tokens such as `P161` and `KTDH` could match unrelated subjects. The tree-overlap rule (`requireDeclaredOverlap`) bounds that only for packets whose `files` are paths: `commitMatchesPacketTree` (`lib.mjs:203`) skips the overlap check when a packet's `files` hold prose, as FU-GENOME-SURFACES-REVENUE's do. The uniqueness check (section 6) is the other bound. |
| C | Plan field `built_as` | Each plan packet lists the other ids its work carries. `commitEvidence` matches any of them. | The same as B, after the data is entered. | The same ids would be written twice (plan and ledger) and would drift. Plan edits must be generated with `--ref HEAD`. |
| D | Wave-record evidence | The commits inside the merge of a wave (`merge^1..merge^2` of "Merge pull request #N from .../<wave_branch>") count for every packet the wave record lists, resolved through B's aliases. | Both, together with B. | Moderate. One `git rev-list` per wave record (29 today), plus resolving the merge commit. The admitting record becomes evidence, which is closer to the Jira/GitHub practice. It does not reach merges before per-file records (M212); those are covered by commit subjects. **It changes a rule:** a commit that names no id (`4cad8222c`) would count, where today a packet is "never done without a commit naming it" (`lib.mjs:58-59`). For a packet with prose `files`, any product fix or feat commit in the wave merge would count. |
| E | Naming discipline only | Require subjects, branches and wave records to carry the plan id (for example a `Packet: <plan id>` trailer) | No (history cannot be rewritten). It prevents new cases. | Cheap. Part of the guard, not a fix. |

### 4.1 Simulation

The simulation is a scratch script outside the repo. It adds the resolved plan id to the subject of each matching
commit, then calls the real `buildStatus` on `34d98e85c`:

| Rule | Done / in-progress / todo | FU-GENOME-SURFACES-REVENUE | RR-KEY-SAFETY-POLICY | Other packets that change |
|---|---|---|---|---|
| today | 282 / 17 / 97 | todo, no-evidence | todo, no-evidence | – |
| B | 283 / 17 / 96 | todo | done, `code-commit-subject` (`4ce9fe83`, `ae8d5f64`, `86c115ef`, `9e0f10a4`) | none |
| B + D | 284 / 17 / 95 | done, `code-commit-subject` (`4cad8222`) | done | none |
| B + D, with `P106` and FU-GENOME-SURFACES-REVENUE added to ledger row P106-GENOME-SERVER's aliases | 284 / 17 / 95 | done (`4cad8222`, `0ee9b7c1`, `45848c7c`, `13f3825d`) | done | none |

"Other packets that change" means status. Under every rule the three packets in the next bullet change derivation
(not status). The second reader reproduced all four rows independently.

- **The last row is the truthful one.** Under B + D alone, FU-GENOME-SURFACES-REVENUE is done on its web commit only.
  The one-side rule does not fire because the packet's `files` name its web half in prose ("apps/web genome hub
  ..."): `missingSides` (`lib.mjs:408-420`) sees a web side only for paths that start `apps/web/`. Adding P106 brings
  the server half in.
- **PLAN-TABLE, FU-REMINDER-HONESTY and FU-STORE-ORDERS-MONEY-SCOPE** move from `code-commit-one-side+partial` to
  `code-commit-subject+partial` under B. Each stays in-progress until its stale PARTIAL is re-checked (section 2.2
  point 5).

## 5. Recommendation

**Packet STATUS-ID-ALIAS.** Lane gate (`scripts/agent-memory`, the Claude lane). Size S. Proof level: script specs in
CI (`scripts/agent-memory/tests/*.spec.mjs` already runs in `ci-cd.yml`). Release 0: none. Respects D-391 (one
ledger; derived lists), D-347 (status from the ref; `--ref HEAD` when an input changes) and D-398.
- **Part B keeps the existing rule.** A packet is "never done without a commit naming it" (`lib.mjs:58-59`); an
  alias only widens which names count.
- **Part D changes that rule.** A commit inside an admitted wave merge counts even when its subject names nothing.
  This needs a ruling (OQ-ALIAS-04). If D is not ruled in, ship B alone: RR-KEY-SAFETY-POLICY turns done, and
  FU-GENOME-SURFACES-REVENUE stays listed until D is ruled or a recorded check plus a commit naming it exists.
- **Part D is restricted.** The wave route only counts commits that touch a path-form entry of the packet's write
  set. For a packet whose `files` are only prose, D counts nothing, so it cannot widen to "any product commit".
  FU-GENOME-SURFACES-REVENUE's `files` name only its server half by path, so its web commit would need a path for
  the web half in the plan (or the packet stays listed until D's ruling says otherwise); B's `P106` alias brings in
  its server half either way.

**Option B + D**, plus data:

1. **Code (`lib.mjs`, `status.mjs`, `git.mjs`).**
   - `status.mjs` reads `WORK-LEDGER.json` and the files under `.agent-control/waves/` at the ref. It builds, for each
     plan id, the set of tokens that are its aliases. That set is the other members of any ledger row (all stages)
     whose id or `aliases` contain the plan id, **minus every other plan id**. Row P444 aliases RR-KEY-SAFE-MODE and
     RR-KEY-RUN-BUDGET, and PHASE6-P0-DESIGNS aliases three programme packets; a commit naming one sibling must not
     count for the other.
   - `commitEvidence` takes that set. A commit is named when its subject names the plan id or any alias, or when it
     lies in the merge of a wave whose record lists either.
   - Every existing rule then applies unchanged: code types, tree overlap, one-side, reverts, verification, journey
     census.
   - The row records the route in a new `via` field (for example `["ledger:P161"]` or `["wave:v1-genome-web"]`).
     `derived_from` keeps its names, so the counts by derivation stay comparable. `uncertain` stays true for
     `code-commit-subject`, as today.
   - `WORK-LEDGER.json` joins `PLAN_PATH`, `VERIFICATION_PATH` and `CENSUS_PATH` in the `treeRefMismatches` write
     guard and in `_generated.inputs`.
2. **next.mjs.** No change is needed for the v1 rows: once they read done they leave `ready`. Keep `takenIds` as it
   is.
3. **Data, in the same docs wave.**
   - Ledger row P106-GENOME-SERVER: add aliases `P106` and `FU-GENOME-SURFACES-REVENUE`.
   - Plan: give FU-GENOME-SURFACES-REVENUE path-form web entries in `files` (the files `4cad8222c` touches). Without
     them, B plus the `P106` alias reads the packet done on its server commits alone, because the one-side rule sees
     no declared web side. With them, the one-side rule holds it until restricted D (or a named web commit) supplies
     the web half. The plan edit is generated with `--ref HEAD` (D-347).
   - Follow-ups FU-L-060, FU-L-062, FU-L-066, FU-L-078, FU-L-011, FU-L-010, FU-L-026, FU-L-029 and FU-L-073 to `done`,
     citing their merged rows; FU-L-065 to `done` for its spec part, with the Release 0 prefix part recorded as moved
     to E2E-LIVE-VISIBLE. FU-L-036, FU-L-048 and FU-L-049 follow the re-check of their plan packets (next point).
   - Each closing row names the follow-ups it folds in (as `aliases`, or as `rnd.closed_by` on the follow-up), so
     G-ALIAS-2 can check them.
   - `V1-VERIFICATION.json`: re-check PLAN-TABLE, FU-REMINDER-HONESTY and FU-STORE-ORDERS-MONEY-SCOPE at the current
     main. The web commits in section 8 B are what to read.
   - PROGRAMME-PLAN-001: GEN-NO-TENANT-HARDCODE to `done` with evidence `0c0c6b018` (PR #409). Set the three design
     packets as OQ-ALIAS-01 rules.

**Failing tests first** (a new `scripts/agent-memory/tests/status-id-alias.spec.mjs`; all pure `buildStatus` /
`buildNext` calls on fixtures, in the style of `status-trees-and-reverts.spec.mjs` and `next.spec.mjs`):

- **SIA-01 (RED on main).** Plan packet `X-POLICY` (server, files `apps/server/a.ts`). Ledger row `P9` is `merged`,
  `aliases: ["X-POLICY"]`. Commit `fix(core): P9 R2 — ...` touches `apps/server/a.ts`. Expect `X-POLICY` done,
  `code-commit-subject`, with `via` naming `P9`. Today: `todo / no-evidence`.
- **SIA-02 (RED on main; a temporary git repo, as `status-trees-and-reverts.spec.mjs` does, or wave membership passed
  in to `buildStatus` as data).** A wave record lists `V1-X-WEB-ROW`. A ledger row `V1-X-WEB-ROW` aliases plan id `X`. The
  wave's merge contains `fix(web): render it` (no id in the subject), touching X's web file. Expect X done, with
  `via` naming the wave.
- **SIA-03 (guard against widening).** An alias token whose commit touches no file of the packet's write set does
  **not** make it done (tree overlap still applies). An alias of an **open** row makes nothing done unless the
  commits are on the ref.
- **SIA-04 (one-side still applies).** A both-lane packet whose aliased commits touch only the server is
  `code-commit-one-side`.
- **SIA-05 (next).** End to end on fixtures: the ready list and `buildNext` pull no longer contain a plan id whose
  aliased work is merged. NX-08 stays green.

GREEN: SIA-01 to SIA-05 pass. `status.mjs` on main shows FU-GENOME-SURFACES-REVENUE and RR-KEY-SAFETY-POLICY done,
and no other status changes beyond the section 5 data edits. NEXT.md no longer lists either.

## 6. Guard

Add these rules to `next.mjs --check` (or a `status.mjs --check-ids`), in the `scripts/agent-memory/tests` CI step.
They are written so that each would have failed on main today.

1. **G-ALIAS-1: every merged wave's packets resolve.** For each `.agent-control/waves/*.yaml`, each entry in
   `packets` must be one of: a v1 or PROGRAMME-PLAN-001 plan id; a ledger row id; an alias on a ledger row; or an
   `external_ids` key. Today `V1-P161-RR-KEY-SAFETY-POLICY` resolves to nothing. So do 13 of the 14 docs-wave names
   (`V1-DOCS-P19` to `V1-DOCS-P32`; `V1-DOCS-P31` is an alias on PHASE6-P0-DESIGNS), `V1-FU-DOMPURIFY-ADVISORY` and
   `V1-FU-LEDGER-273` (m220; it is a follow-up id, but its wave record entry is in no in-flight row). The docs waves need either a
   ledger row each or an explicit "docs wave, no packet" marker. That decision is OQ-ALIAS-02.
2. **G-ALIAS-2: a closed row's plan ids read done.** For every in-flight row at `merged`, `deployed` or `done`, each
   member (row id or alias) that is a v1 plan id must read `done` in V1-STATUS, or carry a `V1-VERIFICATION.json`
   verdict that explains why not. A PROGRAMME-PLAN-001 member must have `status: done`, or appear in a declared list
   of rows that legitimately close only part of it. A `follow_ups` member, or a follow-up whose `rnd.closed_by` names
   the row, must not be `todo` or `in-progress`. Today this fires on the 19 sweep items outside section 8 B. The three
   B packets carry a PARTIAL verdict, which the rule accepts; G-ALIAS-4 warns on them.
3. **G-ALIAS-3: aliases are unique.** No alias token appears on two rows. A row may name several plan ids (P444,
   PHASE6-P0-DESIGNS), and each is matched only by its own id and the row's non-plan tokens. This bounds the risk of
   short tokens such as `P161` in option B.
4. **G-ALIAS-4: no stale PARTIAL.** A PARTIAL verdict whose `checked_at_main` precedes a later commit that names the
   packet (through aliases) is reported as needing a re-check. This is a warning, not an error: the later commit may
   be unrelated.

Going forward (option E, cheap): `finish-squash.sh` and `compact.sh` write a `Packet: <plan id>` trailer for each plan
id the branch closes. `commitEvidence` can read `c.body`, which `commitsSince` already returns, the same way. With
trailers in place, a merge counts without any ledger lookup.

## 7. Owner questions

None blocks the recommendation. Each has a default.

- **OQ-ALIAS-01.** Are the three phase-6 design packets (H1-E3-DISPATCH-BOOKING-DESIGN, H1-E4-ENFORCEMENT-DESIGN,
  KMA-00-CRITERIA-SPEC) done now that their designs merged in PR #449, while the owner questions they raised are
  open? **Default:** done, with the merge as evidence. The open questions stay in `owner_queue` and block the
  dependent build packets through their own rows. This is the orchestrator's call under D-403, not the owner's,
  unless a design is reopened by the answers.
- **OQ-ALIAS-02.** Should docs waves (`V1-DOCS-P*`) carry a ledger row, or a marker in the wave record, so that
  G-ALIAS-1 can hold? **Default:** a `kind: docs` field in the wave record, with no ledger row needed.
- **OQ-ALIAS-03** (the separate class in section 1.4). Should `status.mjs` refuse to write, and warn under `--stdout`,
  when `git rev-parse --is-shallow-repository` is true, and should CI run `status.mjs --check` on a full-history
  checkout? **Default:** yes to both, as follow-up FU-STATUS-SHALLOW-CLONE (gate, XS), with a test in a shallow
  temporary repo. More urgent than it looks: no CI job checks the committed status today.
- **OQ-ALIAS-04.** May a commit that names no id count for a packet because it is inside an admitted wave merge
  whose record lists the packet (option D)? It relaxes "never done without a commit naming it" (`lib.mjs:58-59`).
  **Default:** yes, restricted to commits that touch a path in the packet's write set (section 5). The wave record is
  reviewed, CI-gated and on main, which is stronger provenance than a subject line.

## 8. Sweep: every item whose work is merged but that still reads not done

Method. Four sweeps over `34d98e85c` with full history:

- (i) every in-flight row at `merged`, `deployed` or `done`, with each member resolved against the v1 status, the
  PROGRAMME-PLAN-001 status and the follow-up status;
- (ii) every `packets` entry in every wave record ever committed (`.agent-control/wave-reviews.yaml` history and
  `.agent-control/waves/`; 74 distinct names);
- (iii) every fix or feat subject on main that contains a not-done plan id as a substring rather than a whole token;
- (iv) `next.mjs` pull lists with the 15-item cap removed (a scratch copy), to see where each item would be offered.

"Pull" is the item's position in the party's uncapped pull list. NEXT.md shows the first 8 and NEXT.json the first
15.

**A. v1 plan packets that read todo and are offered for building** (the gap this row names):

| Plan id | V1-STATUS | Pull | Merged as | Evidence |
|---|---|---|---|---|
| FU-GENOME-SURFACES-REVENUE | todo, no-evidence | Claude lane 2 | V1-GENOME-SURFACES-REVENUE (web), P106 / P106-GENOME-SERVER (server) | PR #445 merge `aa1a3cd46`, fix `4cad8222c`; PR #256 (wave M31), fixes `13f3825d6`, `45848c7cb`, `0ee9b7c18` |
| RR-KEY-SAFETY-POLICY | todo, no-evidence | Antigravity 5 | P161 (`pkt/V1-P161-RR-KEY-SAFETY-POLICY`) | PR #443 merge `53ad9637b`; `9e0f10a43`, `86c115ef8`, `ae8d5f647`, `4ce9fe837` |

**B. v1 plan packets that read in-progress, with both halves merged; the web half landed under a `-WEB` id after a
PARTIAL check** (not offered for building, but not counted done, and PLAN-TABLE holds two packets):

| Plan id | V1-STATUS | Web half merged as | Web commit (date) | PARTIAL check |
|---|---|---|---|---|
| PLAN-TABLE | in-progress, code-commit-one-side+partial | PLAN-TABLE-WEB (wave M204, PR #411) | `f899b6a3e` (2026-12-02 21:31Z): `pricing/page.tsx`, `billing-tab.tsx`, +11 | at `dd6fdb05a`, names `pricing/page.tsx` and `billing-tab.tsx` |
| FU-REMINDER-HONESTY | in-progress, code-commit-one-side+partial | FU-REMINDER-HONESTY-WEB (wave M202, PR #409) | `a383224d7` (19:09Z): `financial-flow/page.tsx`, `money-action-cards.tsx`, +3 tests | at `dd6fdb05a`, names those two files |
| FU-STORE-ORDERS-MONEY-SCOPE | in-progress, code-commit-one-side+partial | FU-STORE-ORDERS-MONEY-SCOPE-WEB (wave M202, PR #409) | `122ec5597` (19:09Z): `orders-panel.tsx`, `customers-panel.tsx`, `overview-mode.tsx`, `fulfillment-panel.tsx`, +5 | at `dd6fdb05a`, names those four files |

Whether each web half meets the whole definition of done was **not checked here**. That is the re-check in
section 5, point 3.

**C. Ledger follow-ups still `todo` whose work merged under a closed row.** The first four are the row's aliases.
The last six are not aliases: their own R&D recommendation says "folded into" or "closed by" a merged packet, so
sweep (i) did not reach them; the second reader found them. Pull positions are in the Claude lane's uncapped list;
FU-L-065 is item 15 of NEXT.json today.

| Follow-up | Pull (Claude lane) | Closed by | Evidence |
|---|---|---|---|
| FU-L-060 | 30 | V1-MONEY-OVERVIEW-OWED (alias) | PR #431, merge `9999e883f`; H1, I4 green on main in e2e-live 47137947922 |
| FU-L-062 | 31 | V1-INVOICE-SHARE-DOORS (alias) | PR #432, merge `0a3d18c30`; E6, E7 green in the same run |
| FU-L-066 | 59 | V1-MONEY-OVERVIEW-OWED (alias; "folded into" per its R&D recommendation) | PR #431; D7 green |
| FU-L-078 | 38 | HB-PLAN-TRUTH (alias) | PR #425, merge `7ecbb2f6f`; the row records "eight compacted packets ... recorded" |
| FU-L-011 | 17 | CHECKOUT-GETTING-PAID ("folded into") | fix `9a0f20c5c` names it: "... (FU-L-061, FU-L-011)"; PR #418, merge `eddc0d59e`. FU-L-061 was set done, FU-L-011 was not |
| FU-L-065 | 15 | JOURNEY-SPEC-RACES | fix `c59ad3550`, PR #414, merge `5f56d0dda`. Its R&D moved the Release 0 prefix part to E2E-LIVE-VISIBLE, so only the spec part is closed |
| FU-L-026 | 19 | JOURNEY-SPEC-RACES ("folded into") | as above |
| FU-L-010 | 47 | JOURNEY-SPEC-RACES ("folded into") | as above |
| FU-L-029 | 20 | JOURNEY-STEP-CENSUS ("closed by") | V1-JOURNEY-STEP-CENSUS merged, PR #415 |
| FU-L-073 | 35 | PLAN-TABLE-WEB ("closes when that branch merges") | `f899b6a3e` carries `upgrade-modal.tsx`, `upgrade-prompt.tsx` and `upgrade-modal-plan-table.test.tsx` |

The other follow-ups that closed rows alias (FU-L-028, 045, 046, 061, 063, 077, 079, 087, 088) were set to `done` by
hand. These four were missed.

**D. PROGRAMME-PLAN-001 packets whose hand-set `status` is still `todo` after the merge** (firm, in the Claude
lane's pull):

| Packet | Pull | Merged as | Evidence | Held by it |
|---|---|---|---|---|
| GEN-NO-TENANT-HARDCODE | 90 | ledger row of the same id, `merged` | `0c0c6b018` feat (squash), PR #409, merge `272b228ce` | HB-GATE-CHS-DAY1, MD-PROFILE-HEALTH-ENTERPRISE-DESIGN |
| H1-E3-DISPATCH-BOOKING-DESIGN | 80 | PHASE6-P0-DESIGNS (alias) | PR #449, merge `e8850488b`; `ed015441e` | H1-E3-DISPATCH-SCHEMA, KP2-IA-DESIGN, KP2-BOOKING-TOKEN-SERVER, MD-PARTY-ROLES-DESIGN, MD-CLINIC-RESOURCES-SERVER |
| H1-E4-ENFORCEMENT-DESIGN | 81 | PHASE6-P0-DESIGNS (alias) | as above | H1-E4-POLICY-SCHEMA, H1-E4-ENFORCE-EXPENSES, MD-GOV-REGISTER-DESIGN |
| KMA-00-CRITERIA-SPEC | 82 | PHASE6-P0-DESIGNS (alias) | as above | KMA-00-SPEC |

The three design packets depend on OQ-ALIAS-01.

**E. Ledger follow-ups still `in-progress` that are the merged `-WEB` rows' own scope** (not offered; they move
with section 8 B's re-check):

| Follow-up | Is the web half of | Merged as |
|---|---|---|
| FU-L-036 | PLAN-TABLE | PLAN-TABLE-WEB, `f899b6a3e`, PR #411 |
| FU-L-048 | FU-REMINDER-HONESTY | FU-REMINDER-HONESTY-WEB, `a383224d7`, PR #409 |
| FU-L-049 | FU-STORE-ORDERS-MONEY-SCOPE | FU-STORE-ORDERS-MONEY-SCOPE-WEB, `122ec5597`, PR #409 |

Totals: A 2, B 3, C 10, D 4, E 3, which makes 22.

**Checked and not in this class:**

- Every other closed row's plan-id alias reads done: SWP-CALENDAR-TRUTH, KEY-TOOL-DOMAIN-HIDE,
  SWP-STORE-PUBLIC-POLISH, DECIMALS-WEB, W11-WEB-INVENTORY-REFUSALS, KEY-PASTE-BOX and FU-BOOKING-PAGE-PAYMENT-METHOD.
  Their subjects or squash branches carry the plan id.
- Aliases that are in no plan (BOOKING-FORFEIT-EVENT, CHECKOUT-GETTING-PAID, PUBLIC-BOOKING-SERVICE-INFO,
  MONEY-OVERVIEW-OWED, INVOICE-SHARE-DOORS, KTDH) hold nothing. G-ALIAS-1 would list them for tidying.
- Sweep (iii) found 16 not-done v1 packets. Three are section 8 B. The other 13 all read in-progress for a recorded reason: a PARTIAL verdict,
  journey-red or one-side. Examples are CATALOG-1, CLAIM-LOOP, VAT-BASICS and DECIMALS-SERVER (RND-E's P108 case,
  recorded PARTIAL). None of the 13 is waiting only on an alias.
- Adjacent, a different class: S0-SEC-LANE-DEPLOY is item 1 of the Claude lane's pull. D-394 ruled it moot, but the
  plan has no field for that, so it reads todo (`prior-status-file`). It is not merged work. It is listed here so
  that the docs wave that applies this record can record the ruling (as a MOOT verdict, or by taking it out of the
  plan).

## 9. Second reader

An independent review agent checked this record against the code and history (read-only), with its own scripts.
Verdict: **ACCEPT WITH FIXES**. It confirmed:
- the root cause and the code citations (one line number corrected);
- the 16 cited shas, subjects, dates and touched files;
- the ledger rows, verification checks, plan statuses and dependants;
- every pull position;
- the section 4.1 simulation, reproduced independently.
Fixes applied:
- the sweep gained six `todo` follow-ups (8 C) and three `in-progress` follow-ups (8 E);
- the false claim that CI runs `status.mjs --check` is gone (1.4);
- the alias set now leaves out sibling plan ids (5);
- part D is now stated as a rule change with its own owner question (OQ-ALIAS-04) and restricted to path-form write
  sets;
- G-ALIAS-1, 2 and 3 are corrected; SIA-02 states how it gets wave membership.

# Pass 2 (2026-12-04): packets delivered with no id-naming commit

Read against `origin/main` `f57b9667d` (PR #462); the sweep scripts ran at `4209ec285` (PR #461), and the two heads
differ in no input that changes a row below. Full history (`git rev-parse --is-shallow-repository`: `false`).
Follow-ups: FU-STATUS-VITEST-DECORATOR-MERGED (ledger, R&D needed) and FU-CI-MERGE-QUEUE-STATUS (only on the unmerged
docs wave P36, branch `wave/v1-docs-p36`, PR #465; not in the ledger on main). **The generators were run; product
code was traced, not run.** No code, plan, verification or `.agent-control` file was changed. Nothing here is decided.

## P2.0 Summary

- **The class is wider than pass 1 saw.** STATUS-ID-ALIAS (PR #459) counts a commit when its subject names the plan id
  or a ledger alias, or when a per-file wave record lists the packet (option D). None of these reaches work merged
  before per-file wave records (M212) whose commits name only a board P-number, name the id only in the body, or are
  not of a code type (`ci:`, `docs:`). Pass 1's sweep (iii) read subjects only; pass 2 also read commit bodies and
  merge messages.
- **The Claude lane's "Starts next" list (8 items):** 3 are delivered (FU-VITEST-DECORATOR-METADATA, FU-CI-MERGE-QUEUE,
  RR-OWNER-RULINGS-RECORD), 1 is moot by ruling (S0-SEC-LANE-DEPLOY), 1 is superseded in substance by
  D-332 (2) but needs the owner's answer to OQ-ALIAS2-01 before it can be recorded (S0-DEPENDABOT-FREEZE), and 3 are really open (SWEEP-RERUN-S2, FU-ARCH-MAP-REFRESH, FU-OVERLAY-LAYER-TABLE).
- **The Antigravity lane's list has the same defect, and worse:** all 8 of its "Starts next" items have a merged PR
  that names them (section P2.3). These are candidates: their definitions of done were not re-checked here.
- **Recommendation (P2.5).** One packet, STATUS-RECORDED-DELIVERY (gate, S). A `V1-VERIFICATION.json` check may carry
  `delivered_by` (the merge and the delivering commits). status.mjs verifies every listed commit mechanically and
  counts it through the existing evidence rules. A MOOT check that cites a ruling row naming the packet settles a todo
  packet. Guard G-ALIAS-5 ("named but not counted") makes every remaining case visible. It fires on 17 plan ids on
  main today, some of them cross-reference false positives that a NOT_FOUND check clears.
- **Blocked on a ruling.** Counting a packet done from a recorded check is a rule change (OQ-ALIAS2-02). That part, and
  the data rows that use it, merge only after the owner rules. If the answer is no, the fallback in P2.5 ships the MOOT
  route and the guard alone.
- **Do not rebuild the Antigravity candidates.** None of the 8 should be rebuilt. Each needs a recorded verification
  check, and FU-CONTACTS-AUDIT-FLAKE also needs its 10/10 full-suite load run (P2.3).

## P2.1 Why these packets read todo

| Cause | Where | Hits |
|---|---|---|
| A fix commit names the id only in its body | `commitEvidence` (`lib.mjs:524`) matches `c.subject` only. `commitsSince` already returns `c.body`. | FU-VITEST-DECORATOR-METADATA: `e3741f5eb` subject "fix(server): vitest emits decorator metadata via unplugin-swc in every config"; the body's first line is the id. |
| The delivering commit is not a code type | `CODE_TYPES` = fix, feat, refactor, perf (`lib.mjs:248`). | FU-CI-MERGE-QUEUE: `a217a9caf` is `ci(merge-queue): ...`; TOF-CI-PYTHON-HARVESTER: `745709155`, `c19e1086e` are `ci:` and name the id. RR-OWNER-RULINGS-RECORD: `docs:` only. |
| The commits name a board P-number that no ledger row aliases | `planAliases` reads ledger in-flight rows. The P1xx board rows of November live on `coord/board`, not in the ledger. | FU-VITEST (P3), FU-CI-MERGE-QUEUE (P38), and the Antigravity items (P100, P101, P110, P119, P142, P146, P148, P153). |
| No per-file wave record lists the packet | Option D reads `.agent-control/waves/*.yaml` only, and those begin at M212 (RND-J). The old single `wave-reviews.yaml` is not read, and its history has no M10 or M12 entry anyway. | Every pre-M212 merge: #239 (M10), #241 (M12), #253, #257, #261, #278, #280, #282, #283, #292, #298, #301. |
| A docs packet is delivered by a ruling row, and the commit names the ruling | The commit names D-336, not the packet. A `docs:` type is never code. | RR-OWNER-RULINGS-RECORD. |
| A moot ruling has no place to go | `applyVerification` ignores MOOT unless the derivation is `code-commit-*` (`lib.mjs:65`). | S0-SEC-LANE-DEPLOY (FU-STATUS-MOOT-PACKETS), S0-DEPENDABOT-FREEZE. |

What the evidence does have, in every delivered case: a first-parent merge "Merge pull request #N" whose message names
the plan id, and inside that merge a RED test commit naming the id or a commit naming the P-number that the merge
message pairs with the id ("P101 (FU-HEALTH-MONEY-SCOPE)"). That is enough to find the cases mechanically. It is not
enough to count them without a reader: merge messages are free text and were not reviewed as records.

## P2.2 Per-packet findings: the Claude lane's "Starts next" list on main

| Plan id | V1-STATUS | Finding | Evidence |
|---|---|---|---|
| S0-SEC-LANE-DEPLOY | todo, prior-status-file | **Moot by owner ruling** (D-394; OQ-S0-SEC-LANE-MOOT answered "moot"). Owner-run by design, never delivered. Tracked as FU-STATUS-MOOT-PACKETS. | BUILD-MAP-001.md D-394 ("`S0-SEC-LANE-DEPLOY` is moot"). |
| SWEEP-RERUN-S2 | todo, prior-status-file | **Really open.** All seven step-2 packets except this one are done and its dependencies are met. `docs/reconstruction/sweep-checkpoints/` does not exist, and no commit names the id. The live journey runs of JOURNEYS-GREEN overlap it, but no ruling replaces it (D-172 lists it in the redeploy gate). | `git log --all --grep SWEEP-RERUN-S2`: nothing. |
| FU-VITEST-DECORATOR-METADATA | todo, no-evidence | **Delivered.** PR #239 (wave M10), merge `45d302ef6` (2026-11-25 02:11Z). RED `720b06fe9` (harness spec). Fix `e3741f5eb` (vitest.transform.config.ts plus the five configs; the body names the id). Triage fixes `44151d245` and `e033a76ad`. Review rounds `48d4f1c5c` to `83b6dfc80`. The Release 0 AMENDs are recorded in `8508da0be` under D-272/D-273. The merge message reads "P3 (FU-VITEST-DECORATOR-METADATA)", and `b30b42262` merges `pkt/V1-FU-VITEST-DECORATOR-METADATA`. | `git rev-list 45d302ef6^1..45d302ef6^2` holds all of these. `e3741f5eb` touches `apps/server/vitest.config.ts` (`touchesOwnWritePath`: true). |
| RR-OWNER-RULINGS-RECORD | todo, no-evidence | **Delivered.** Ruling D-336 answers OQ-5 (A/B), OQ-13 (A), OQ-19 (A), OQ-30 (B), MIG-1 (A) and MIG-2 (A). MIG-1 and MIG-2 are the two RR migration approvals (RR-MIGRATION-UNDO-TABLE, RR-MIGRATION-CASH-TARGET), per #273 comment 7243886908. Every answer is the recommended option, so no packet needs re-cutting. The packet's own RED (`grep 'OQ-' BUILD-MAP-001.md`: no match) now matches. Two deviations: the link is #273, not #80, because the control room moved (D-319); and the row is one D row, not six. Neither changes the substance. | `054f5dff8` (2026-11-28, "docs: record owner ruling D-336"). The row first reached main inside `5e1404f2e` (docs compacted), PR #408, merge `1be773a82` (2026-12-02): the D-336 row is absent at `1be773a82^1` and present at `5e1404f2e`. The original commit `054f5dff8` itself reached main later, through PR #425 (merge `7ecbb2f6f`, 2026-12-03). Held for nothing since then: RR-DB-CRYPTO-PROD-GUARD, RR-CONNECTOR-CONFORMANCE, RR-ERASE-BUSINESS-TWO-STEP, RR-MIGRATION-UNDO-TABLE, RR-MIGRATION-CASH-TARGET. |
| S0-DEPENDABOT-FREEZE | todo, prior-status-file | **Superseded by a ruling, in substance; not yet recordable as MOOT.** D-332 does not name this packet, so the supersession is an inference until the owner answers OQ-ALIAS2-01 in a ruling row that names it. D-332 (2) (2026-11-28) replaced the freeze-by-label with triage: "triage the open Dependabot PRs (#203-#213) to merge or close with a reason". Under P305 (DEP-HIGH-TRIAGE) #203 to #207 were closed unmerged with a reason on 2026-11-29. Dependabot itself closed #199 to #202 on 2026-11-13 as up to date. No Dependabot PR has merged since. Not done: the npm `open-pull-requests-limit` is still 5 (`.github/dependabot.yml`), no `frozen-until-v1-gate` label exists, and new Dependabot PRs are open (#353 to #357, #379). The definition of done cannot be met as written, because the nine PRs are closed. | GitHub REST, read only: `pulls/199` to `pulls/207` (state, closed_at, comments). OQ-ALIAS2-01 below. |
| FU-ARCH-MAP-REFRESH | todo, no-evidence | **Really open, and unblocked.** D-394 answers OQ-STATE-27 "yes, after 3k lands", which is the owner authority the packet's definition of done asks for. The "3k" branch (`origin/wave/v1-wave-3k`, head `88268a011`) never merged. **Inference, not a ruling:** its work was re-cut into the M waves, so the condition is spent. An owner confirmation would settle it; the "really open" classification holds either way. The maps were last regenerated on 2026-11-13 (`e918f7fd9`). RR-ARCH-SCAN-CI waits on it. | `git log -- architecture/dependencies.json architecture/inventory.json`. |
| FU-OVERLAY-LAYER-TABLE | todo, prior-status-file | **Really open.** Page-level fixed z-index literals remain in the four files the plan names (`genome-chat-float.tsx:34` z-40; `jarvis-voice.tsx:309,328,336`; `contact-scan-button.tsx:94,99`; `pipeline-toolbar.tsx:312,313,661,666`). `overlay-stacking.test.tsx:395-430` still asserts the z-40, z-[70] and z-[90] literals. There is no static guard spec. D-394 keeps the narrowed definition of done (OQ-STATE-38). | grep on main; about 118 files under `apps/web/src` hold a `fixed ... z-` literal of 30 or more. |
| FU-CI-MERGE-QUEUE | todo, no-evidence | **Delivered, both halves.** Workflow half: PR #241 (wave M12), merge `8dbcb03cb` (2026-11-25). RED `393d953bb` ("pure RED merge_group contract spec for FU-CI-MERGE-QUEUE (P38, D-278)"). `a217a9caf` (`ci(merge-queue)`: merge_group and event-SHA fallbacks in the five required workflows). Review fix `b7a2ba8e4`. Later hardening: `d774bce50` (D-278), `e2415afba` (P317a), `ddf1183d1` (P288). Docs half: `61a2d13f5` ("KEYFLOWOS/KEYFLOWOS references"; WAVE-RUNBOOK "Once the merge queue is on (D-278)"), PR #240, merge `293d7f391`. Today seven workflows carry `merge_group`. `scripts/ci/merge-queue.spec.mjs` runs in `ci-cd.yml:70` and passes 3/3 on main. The queue merges waves: the P36 ledger records #456 to #459. | `git log -S merge_group -- .github/workflows`; `node --test scripts/ci/merge-queue.spec.mjs`. |

Effect, simulated as in pass 1 (scratch script: the delivering commit's subject is rewritten to name the id as a fix,
then the real `buildStatus` runs on `4209ec285`). Recording `e3741f5eb`, `a217a9caf` and `5e1404f2e` moves the counts
from 284 / 17 / 95 to 287 / 17 / 92, and changes no other packet's status. Three items leave the ready list. Six become ready:
RR-MIGRATION-CASH-TARGET, RR-MIGRATION-UNDO-TABLE, RR-DB-CRYPTO-PROD-GUARD, RR-CONNECTOR-CONFORMANCE,
RR-ERASE-BUSINESS-TWO-STEP and FU-BARE-400-AUDIT.

## P2.3 Extended sweep: other not-done plan ids named by a merged PR

Method: for every v1 packet that does not read done, every first-parent "Merge pull request #N" whose message names
the id (FU-NMS-SERVER-METADATA is the exception: #298's message names "NMS-METADATA", and only its two `test(config)` subjects name the id); inside `merge^1..merge^2`, the fix, feat, refactor, perf, ci or build commits that name the id (subject or
body) or a P-number the message pairs with it; then whether each touches the packet's write set
(`touchesOwnWritePath`). **Candidates only: no definition of done was re-checked.**

| Plan id (lane list) | V1-STATUS | PR, merge | Delivering commits (touch the write set) |
|---|---|---|---|
| FU-CORTEX-INSIGHT-CASH-TRUTH (Antigravity 1) | todo, no-evidence | #261 (M39), `d0ce114fb` | P119: RED `567b9fa48` (CICT-01, CICT-02; CICT-02 asserts the remaining balance across cash flow, churn risk and profit opportunities), fix `07c5b9797`. |
| FU-HEALTH-MONEY-SCOPE (Antigravity 2) | todo, no-evidence | #253 (M27), `d2fc23606` | P101: `54f77b5d5` |
| FU-PRESENCE-REVENUE-SCOPE (Antigravity 3) | todo, no-evidence | #253 (M27), `d2fc23606` | P100: `473ab276c`, `8ac1e7f8d`. These touch `modules/site/presence/`, which the plan glob `apps/server/src/modules/*/presence*.ts` does not match: a write-set glob one level too shallow. |
| TOF-KNOWLEDGE-UPLOAD (Antigravity 4) | todo, prior-status-file | #257, `c1cf1b41f` | P110: `5d155a0c0`, `3da1f88f2`. Not checked: the definition of done also asks for the journey K step that covers it to turn green. |
| RR-JOB-TENANT-CONTEXT (Antigravity 5) | todo, no-evidence | #282, `178ef4005` | P148: `4ca815178` |
| FU-COA-SEEDER-AND-INPUT (Antigravity 6) | todo, no-evidence | #280, `2baa961da` | P146: `48c95b03b`, `72cb6d15d` |
| FU-CONTACTS-AUDIT-FLAKE (Antigravity 7) | todo, no-evidence | #278, `d54b3e15a` | P142: `2fc46d57e`, `42cdc01cf`. **Partial:** the definition of done asks for 10/10 passes under full-suite load; PR #278 records one targeted run, so the load run is the open proof item. |
| FU-KEY-SEND-INVOICE-PAID-REFUSE (Antigravity 8) | todo, no-evidence | #283 (M67), `f9c8966b7` | P153: `f50467b35` |
| TOF-CI-PYTHON-HARVESTER | todo, prior-status-file | #301 (M95), `b8debee29` | `745709155`, `c19e1086e` (`ci:`, subject names the id) |
| RR-INDEX-COVERAGE-REPORT | todo, no-evidence | #292 (M81), `ee6501155` | `f17e324fb`, one `test(prisma)` commit for a tests-only write set. Only compact.sh's RED subject counts for a tests-only packet. |
| FU-NMS-SERVER-METADATA | todo, no-evidence | #298 (M91), `25a54d5fc` | `eb45f1ae9`, `a76384071` (`test(config)`). Its files carry "(new)", so it is not read as tests-only. |

The same simulation, with the commits that touch the write set recorded, moves 9 packets to done (284 / 17 / 95 to
293 / 17 / 86): the 7 Antigravity items that have such commits, TOF-CI-PYTHON-HARVESTER and FU-VITEST. All 9 leave the
ready list. No other packet's
status changes; DECIMALS-SERVER changes derivation only, and stays in-progress on its PARTIAL. All 8 Antigravity
"Starts next" items are offered as new work although a merged PR names them.

**None of the 8 Antigravity candidates should be rebuilt.** The second reader checked each against its definition of
done: the merge is first-parent, the cited commits are in range, the RED and product change match the definition, and
the PR head checks passed. Seven are done in substance. FU-CONTACTS-AUDIT-FLAKE lacks only its recorded 10/10 load run.
Each needs a recorded verification check (VERIFIED with `delivered_by` once OQ-ALIAS2-02 is ruled, otherwise the
fallback in P2.5), plus that load run for FU-CONTACTS-AUDIT-FLAKE and the journey K step for TOF-KNOWLEDGE-UPLOAD.

## P2.4 Options

Prior art inside and outside the repo is in pass 1, section 3 (ledger aliases, `external_ids`, git trailers,
Conventional Commits footers, GitHub closing keywords, Jira smart commits, a canonical id with an alias table). Pass 2
adds no new outside source. The recommendation below is pass 1's "declare the link once in a machine-readable place,
then validate every reference" applied to a recorded check.

| | Option | Reaches | Cost and risk |
|---|---|---|---|
| 1 | **Recorded mapping file** (a new `V1-DELIVERED.json`: id, PR, merge, commits), verified by status.mjs and a spec | Every case, including `ci:`, `docs:` and body-only | A fourth hand-kept input next to the plan, the verification file and the ledger. It says "delivered" without saying the definition of done was read. |
| 2 | **VERIFIED route for no-evidence packets** (`applyVerification` lets VERIFIED move todo to done) | Every case | **Rejected as stated.** A packet would read done with no commit at all, and nothing ties the verdict to a merge. It breaks the rule pass 1 kept ("never done without a commit"). |
| 3 | **Ledger `delivered_by` field** | Follow-up rows; not plan packets merged before the ledger existed | The ledger is for in-flight work. Retro rows for M10 or M12 would enter `takenIds` and WIP logic, and pass 1 section 8 C showed the ledger already drifts when reconciled by hand. Wrong home for plan packets. |
| 4 | **Reuse option D on merge messages** (each pre-M212 PR merge becomes a synthetic wave: packets and P-number aliases parsed from its message, commits `merge^1..merge^2`) | 9 of the 14 merged-PR cases in P2.2 and P2.3, mechanically (counting commit bodies) | It would be a second rule change after D-404 (3). It needs a ruling. Merge messages are free text and were not reviewed as records. "P101 (X)" parsing is fragile. `waveRoute` skips commits naming any foreign id (P101, D-278), so it would also need the P-number aliases. It misses `docs:` and tests-only cases. |
| **1+2** | **`delivered_by` on a VERIFIED check in `V1-VERIFICATION.json`** (recommended) | Every case | Reuses the file, its reader, its error check and its review norm (a VERIFIED verdict means the scope and tests the definition of done names were read on main). Adds evidence that is checked mechanically. The rule "never done without a commit" holds: the commit is named by a reviewed record instead of a subject, the same provenance argument D-404 (3) accepted for wave records. |

What option D's code gives the recommended option: `reviewedWaveCommits`'s range rule (`merge^1..head`, an ancestor
check, fail closed), the first-parent log, `touchesOwnWritePath` (the path-form write-set rule of D-404 (3)),
`planIdsNamedBy` (sibling exclusion), `computeRevertedCommits`, the `via` field and the input write guard
(`treeRefMismatches` already covers `V1-VERIFICATION.json`). Option 4's parser is reused as the guard's detector
(P2.6), not as evidence.

## P2.5 Recommendation

**Packet STATUS-RECORDED-DELIVERY.** Lane gate (`scripts/agent-memory`, the Claude lane). Size S. Proof level: script
specs in CI. Release 0: none. Respects D-391 (derived lists, recorded checks), D-347 (`--ref HEAD` when an input
changes), D-404 (3) (path-form write set) and D-398. Folds in FU-STATUS-MOOT-PACKETS, which is the same mechanism for
MOOT.

**Rule change, blocked on OQ-ALIAS2-02.** `applyVerification` states the rule today: "A recorded check never moves it
to done: only a commit does." Letting a reviewed record name the delivering commit relaxes that, as D-404 (3) did for
wave records. So the packet is split:
- **Part 1, no ruling needed:** the MOOT route (item 1, MOOT; item 2, last bullet) and guard G-ALIAS-5 (P2.6). MOOT
  only needs a ruling row that already names the packet, so it applies the owner's words and changes no rule.
- **Part 2, merges only once OQ-ALIAS2-02 is ruled yes:** the `delivered_by` route, the `recorded-delivery+verified`
  derivation, and the data rows that use it.
- **If OQ-ALIAS2-02 is ruled no:** ship part 1 alone. Each delivered packet gets a NOT_FOUND check whose note cites the
  merge and commits, so G-ALIAS-5 stays quiet and the packet stays visible, with the reason, in the status files. It
  closes only through a commit that names it: option E's `Packet:` trailer on new work, or an id-naming commit if the
  packet is ever touched again. This mirrors pass 1's "ship B alone" fallback for option D.

1. **Data shape.** A check may carry
   `delivered_by: [{ "pr": 239, "merge": "<40-hex>", "commits": ["<40-hex>", ...] }]` (a list, because
   FU-CI-MERGE-QUEUE landed in two PRs). This is allowed only with verdict VERIFIED. A MOOT check on a packet with no
   code evidence must carry `ruling: "D-nnn"`, and that ruling row must name the packet id.
2. **Verification in status.mjs, failing closed** (each failure throws, like `verificationErrors`):
   - `merge` is on the ref's first-parent history. Either it has two parents (the range is `merge^1..merge^2`), or it
     is a single-parent squash or compacted commit (then `commits` must be `[merge]`). No branch-name matching is
     needed, so the pre-PR merge subjects ("Merge PR #240: ...", "Merge v1 wave 3a ...") work too.
   - Every listed commit is in that range and is not reverted.
   - Its type is fix, feat, refactor, perf, ci or build. `docs` is allowed only for a packet whose path-form write set
     is all doc paths (RR-OWNER-RULINGS-RECORD).
   - It touches a path-form write-set path that no sibling holds. A prose-only write set records nothing. The rule is
     `touchesOwnWritePath`, plus a doc-path variant for docs packets.
   - **Siblings defined.** They are the other plan ids that the PR merge message names, resolved through ledger aliases
     (`planIdsNamedBy` on the merge's subject and body). For a single-parent squash or compacted commit, the commit's
     own message is used. They are not the whole plan. The whole plan would refuse every shared path: `BUILD-MAP-001.md`
     is also held by S0-LAND-INFLIGHT, S1-RULINGS-RECORD and GATE-JOURNEY-RUN; `.github/workflows/*` by 10 other
     packets; `apps/server/vitest*.config.ts` by FU-UNIT-MOCK-ISOLATION and FU-UNIT-GUARD-CI. Checked on main with the
     real helpers:
     - `e3741f5eb`: #239 names one sibling (FU-PENDING-OWED-WEB). Passes.
     - `a217a9caf`: #241 names eight. Passes.
     - `5e1404f2e`: #408 names no plan id. Passes through the doc-path variant on `BUILD-MAP-001.md`; against the whole
       plan it would fail.
   - Its subject names no other plan id. The test uses `planIdsNamedBy` (plan ids and their aliases), not
     `named.foreignIds` (any id-shaped token), so `a217a9caf`'s "(P38, D-278)" passes.
   - The ruling of a MOOT check is a `| D-nnn |` row in `BUILD-MAP-001.md` at the ref, and that row names the packet id
     as a whole token (`subjectNamesPacket` on the row text). D-394 names S0-SEC-LANE-DEPLOY, so it passes. D-332 does
     not name S0-DEPENDABOT-FREEZE, so that packet cannot go MOOT on D-332.
3. **Derivation.** The verified commits join `ev.code` with `via: ["recorded:V1-VERIFICATION"]`. The one-side rule
   still applies. New `derived_from` values: `recorded-delivery+verified` (done, certain), and `no-evidence+moot` /
   `prior-status-file+moot` (done, certain, the ruling shown). Each gets a legend entry (FU-STATUS-LEGEND-ONE-SIDE is
   the same kind of edit).
4. **Data, in the same docs wave, each after reading the definition of done:**
   - FU-VITEST-DECORATOR-METADATA: VERIFIED, `delivered_by` #239 `45d302ef6`: `e3741f5eb`.
   - FU-CI-MERGE-QUEUE: VERIFIED, #241 `8dbcb03cb`: `a217a9caf`. The docs half (#240, `61a2d13f5`) is cited in the
     note; it is a `docs:` commit of a non-docs packet.
   - RR-OWNER-RULINGS-RECORD: VERIFIED, #408 `1be773a82`: `5e1404f2e`, with the #273-not-#80 deviation noted.
   - S0-SEC-LANE-DEPLOY: MOOT, ruling D-394 (part 1; no ruling needed).
   - S0-DEPENDABOT-FREEZE: MOOT, only once the owner answers OQ-ALIAS2-01 with the default and that answer is recorded
     as a D row naming the packet. Silence is not an answer.
   - Rows above that use `delivered_by` (FU-VITEST, FU-CI-MERGE-QUEUE, RR-OWNER-RULINGS-RECORD) land only with part 2.
   - The P2.3 candidates: VERIFIED with `delivered_by`, PARTIAL or NOT_FOUND, each after a phase-1 style re-check by
     the lane that owns it. FU-PRESENCE-REVENUE-SCOPE also needs its plan glob widened (`modules/**/presence*.ts`,
     with `--ref HEAD`). RR-INDEX-COVERAGE-REPORT and FU-NMS-SERVER-METADATA need the tests-only rule to accept a
     recorded test commit (item 2's type list gains `test` for a tests-only write set).

**Failing tests first** (a new `scripts/agent-memory/tests/status-recorded-delivery.spec.mjs`; pure `buildStatus`
fixtures in the style of `status-id-alias-r2.spec.mjs`, with `delivered_by` resolved to commit lists as option D's
`waves` are):

- **SRD-01 (RED on main).** Gate packet X, files `.github/workflows/ci.yml`. Commit
  `ci(x): add merge_group (P38)` touches it, inside merge M. A VERIFIED check carries `delivered_by` [M: that commit].
  Expect done, `recorded-delivery+verified`, `via: ["recorded:V1-VERIFICATION"]`. Today: `todo / no-evidence`
  (`delivered_by` is ignored).
- **SRD-02 (RED).** The FU-VITEST shape: a `fix` commit whose subject names no id, and whose body names it, recorded.
  Expect done.
- **SRD-03 (RED).** Docs packet D, files `docs/x.md`. A `docs:` commit touching `docs/x.md` is recorded. Expect done.
  The same commit recorded for a non-docs packet throws.
- **SRD-04 (guard).** Each of these throws:
  - a recorded commit outside `merge^1..merge^2`;
  - a merge not on the first parent;
  - a single-parent (squash or compacted) "merge" whose `commits` is anything other than `[merge]`;
  - a reverted commit;
  - a commit touching no own path;
  - a commit naming a sibling plan id;
  - a commit of type `chore`;
  - `delivered_by` with a verdict other than VERIFIED.
- **SRD-08 (shared path).** Packet X and packet Y both hold `apps/server/shared.ts`.
  - The merge message names only X, and the recorded commit touches the shared file: X reads done. Y is not a
    sibling, because the message does not name it.
  - The merge message names both X and Y: the same check throws, because the path does not tell them apart.

  The real-repo half asserts that `e3741f5eb`, `a217a9caf` and `5e1404f2e` pass the sibling and path rules for their
  packets.
- **SRD-05 (RED).** A MOOT check with `ruling: "D-394"` on a todo packet whose id the D-394 fixture row names gives
  `prior-status-file+moot`, done. Each of these throws: no `ruling`; a ruling absent from the build map; a ruling row
  that exists but does not name the packet (the D-332 shape).
- **SRD-06 (real repo, flips SID-09).** Once the data lands, FU-VITEST-DECORATOR-METADATA reads done through
  `recorded:`. SID-09 (`status-id-alias-r2.spec.mjs:173`) pins today's todo "so the gap is visible". It is amended in
  the commit that records the check, and that commit names the amendment. No other SID or SIA test changes.
- **SRD-07 (next).** On fixtures, the ready list and `buildNext` no longer offer a packet with a recorded delivery or a
  moot ruling. NX-08 stays green.

Part 1 carries SRD-05, SRD-07 (moot half) and the G-ALIAS-5 specs. Part 2 carries SRD-01 to SRD-04, SRD-06 and SRD-08.

GREEN, part 1: S0-SEC-LANE-DEPLOY leaves NEXT.md, and no other status changes.

GREEN, part 2: FU-VITEST-DECORATOR-METADATA, FU-CI-MERGE-QUEUE and RR-OWNER-RULINGS-RECORD also leave NEXT.md.
S0-DEPENDABOT-FREEZE leaves only after the owner's ruling row names it. No other status changes beyond the recorded
checks.

## P2.6 Guard: G-ALIAS-5, "named but not counted"

A `--check` rule, added to the G-ALIAS-1 to 4 set of FU-STATUS-ALIAS-GUARDS. It is run in CI on full history: it needs
FU-STATUS-CHECK-IN-CI's `fetch-depth: 0`, and on a shallow clone it must fail, not pass.

- **Rule.** A v1 packet that does not read done, and has no check in `V1-VERIFICATION.json`, is an error when main
  holds delivery-strength evidence naming it. Evidence is read over all of main's history, and the id must match as a
  whole token. Evidence is any of:
  - a first-parent "Merge pull request #N" message (subject or body);
  - a merge commit whose subject contains `pkt/V1-<id>`;
  - a `test` commit subject (a RED proof);
  - a fix, feat, refactor, perf, ci or build commit's subject or body.

  `docs`, `chore` and plan commits do not count, because they mention ids as bookkeeping. A NOT_FOUND check
  acknowledges "named, not delivered" and changes no status (`applyVerification` leaves a todo row alone).
- **RED on main today: 17 ids.** This is the rule exactly as worded above, run with the real helpers at `f57b9667d`,
  and it matches the second reader's count.
  - **Delivered or candidates (13):** TOF-CI-PYTHON-HARVESTER, TOF-KNOWLEDGE-UPLOAD, FU-CORTEX-INSIGHT-CASH-TRUTH,
    FU-CONTACTS-AUDIT-FLAKE, FU-HEALTH-MONEY-SCOPE, FU-PRESENCE-REVENUE-SCOPE, FU-COA-SEEDER-AND-INPUT,
    RR-JOB-TENANT-CONTEXT, RR-INDEX-COVERAGE-REPORT, FU-VITEST-DECORATOR-METADATA, FU-NMS-SERVER-METADATA,
    FU-KEY-SEND-INVOICE-PAID-REFUSE, FU-CI-MERGE-QUEUE.
  - **Cross-reference false positives from commit bodies (4).** Each is cleared by a NOT_FOUND check whose note names
    the mention:
    - SWP-STORE-FRAME: the body of `602a1f063` says it waits.
    - NAV-B-HIDE: the bodies of `1c4870d5d` and `254b16a34`.
    - GATE-JOURNEY-RUN: the body of `02e498e8c`.
    - GATE-SCHEDULER-RUN: the body of `d5219fe6a`.
  - **Not hit, and correctly so:** S0-SEC-LANE-DEPLOY. Its only mention is `2af70f0ca`, a non-first-parent merge of
    main into `pkt/V1-STATUS-ID-ALIAS`. It is settled by its MOOT check, not by this guard. The earlier draft's "15"
    came from a looser script: it counted any merge subject and only commits after the prior-status base, which is
    why the old-history body mentions were missing.

  The test is a fixture spec plus the real repo, as SID-09 does. The fixture checks that each evidence form fires,
  that docs and chore mentions do not, and that any check silences the rule. The trade-off: reading bodies catches
  FU-VITEST (`e3741f5eb`) at the price of the four false positives, each a one-line NOT_FOUND.
- **What it does not catch.** A docs packet delivered under a ruling id (RR-OWNER-RULINGS-RECORD's commits name D-336
  only). The prevention for that, and for the whole class going forward, is option E from pass 1: `finish-squash.sh`
  and `compact.sh` write a `Packet: <plan id>` trailer, and the docs-wave commit that records a ruling names the
  packets it closes.

**Pre-M212 waves.** They have no wave record, and none is written after the fact: a record claims reviews, and a
retro record would be fabricated provenance. They are handled by the recorded check. Its `merge` is the
first-parent merge commit, whatever its subject form, and its range is `merge^1..merge^2`, which is the merged head
those waves were reviewed at. G-ALIAS-5 finds them, because every pre-M212 delivery in this sweep has a PR merge
message or a RED subject naming the id. Merges from M212 on keep option D as built.

## P2.7 Owner questions

Both have defaults. OQ-ALIAS2-02 blocks part 2 of the packet, and OQ-ALIAS2-01 blocks one data row. Part 1 needs
neither.

- **OQ-ALIAS2-01.** S0-DEPENDABOT-FREEZE: is it superseded by D-332 (2) (triage and close, done under P305)?
  **Default:** yes. The answer is recorded as a D row that names S0-DEPENDABOT-FREEZE, and the MOOT check cites that
  row (D-332 itself does not name the packet). Until the owner answers, the packet stays todo. The residual npm `open-pull-requests-limit: 0` is not built, because no
  non-security Dependabot PR has merged since and D-332 chose triage over a freeze. Answer no to have the limit and
  label built as the packet says.
- **OQ-ALIAS2-02.** May a VERIFIED check that names the delivering merge and commits make a packet done, when every
  listed commit passes the mechanical checks of P2.5 item 2? It extends D-404 (3) from wave records to recorded
  checks. **Default:** yes. The check is a reviewed record on main, and it is stronger than a subject line because a
  reader confirmed the definition of done. **Blocking:** part 2 merges only after the ruling. If the answer is no,
  part 1 ships alone with NOT_FOUND acknowledgements (P2.5).

## P2.8 Ledger state after this pass

- FU-STATUS-VITEST-DECORATOR-MERGED: `rnd.state` done, record this file, recommendation as P2.5.
- FU-CI-MERGE-QUEUE-STATUS exists only on `wave/v1-docs-p36` (PR #465, open). It is not on main, so this branch does
  not add it; adding it here would give a duplicate id when P36 merges. When P36 lands, its `rnd` becomes
  `{"cluster": "RND-STATUS-ID-ALIAS", "state": "done", "record": "docs/reconstruction/rnd/RND-STATUS-ID-ALIAS.md",
  "recommendation": <the same line>}`. The cluster is set too: P36 has `cluster: null`.

## P2.9 Second reader (D-398)

An independent reader checked pass 2 at `e9594cb69` against git (full history, commit bodies and merge messages) and
GitHub REST (read only). Verdict: **REVISE**. It confirmed:
- every sha, PR, range membership and first-parent claim;
- all 8 Claude-lane classifications;
- the P2.2 simulation, reproduced exactly.

It also checked the 8 Antigravity candidates against their definitions of done, with the result now in P2.3.

Fixes applied:
- the sibling set is defined (the plan ids the merge message names), with SRD-08 and the three real rows checked;
- G-ALIAS-5's list is now 17, from the rule as written, with its four body-mention false positives named;
- OQ-ALIAS2-02 now blocks part 2, with a "no" fallback;
- a MOOT ruling row must name the packet, so S0-DEPENDABOT-FREEZE waits for the owner;
- minors: CICT-02 and RED `567b9fa48`; the 10/10 load proof; the journey K step; #298's message; the "3k" inference;
  the single-parent case in SRD-04; a prior-art pointer; `054f5dff8` via #425; and a clear "do not rebuild" for the
  Antigravity candidates.
