# RND-CI-WINDOWS-HANG: the Windows proof suites job hangs with no output and no bound

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`). Follow-up **FU-CI-WINDOWS-PROOF-HANG**
(added to the ledger by the P36 docs wave, PR #465, `wave/v1-docs-p36`; this branch adds the same row with its R&D fields, see
section 9). Read from `origin/main` at `4209ec285` (the merge of PR #461) on 2026-12-04, plus the GitHub REST API
(run lists, job timings and job logs of the "Agent Control Worker Proof" workflow) read from this container. Line
numbers are on `origin/main` at that commit. No production system was touched; no product code changed.

What was run and what was only read is marked in each place. This container is Linux with no `pwsh`, so no Windows
proof was run here: every Windows statement is read from logs or code ("read, not run").

## 1. Evidence

### 1.1 The hung job

| | Hung | Passing, same day |
|---|---|---|
| Job | 145085062220, run 47345161939, `merge_group` for PR #460, head `e8888ac2d` | 145089862492 (queue head for #461, `8824db474`, built on top of #460's head); 145138745801 (#461 re-queued, `4209ec285`) |
| Step | `node --test scripts/agent-control/tests/*.spec.mjs scripts/agent-control/tests/windows/*.spec.mjs`, bash, `KF_REQUIRE_POWERSHELL=1`, Node **20.18.1** (`setup-node`, not 22) | same |
| Step start | 13:40:10Z | |
| Last line | 13:43:00Z `ok 717 - unreadable output is not a decision even when the selector exits 0` | `ok 717` then `ok 718` ... `# tests 827`, `# fail 0` |
| Then | nothing for 86 minutes; at 15:09:54Z the check-run annotation "The job has exceeded the maximum execution time of 1h30m0s", then `The operation was canceled.`: the job's own `timeout-minutes: 90` | job total 3m57s and 6m19s |
| Queue | the PR timeline has `removed_from_merge_queue` at 15:06:20Z; ruleset 28066634 "main: merge queue" has `check_response_timeout_minutes: 90`. The queue gave up 3.5 minutes before the job's equal bound | |

The other legs of the same run were green: the portable leg, the gate and all four negative-control shards
(13:43 to 13:51Z). Only the suites leg hung.

Rate: of the last 100 runs of the workflow, 90 succeeded and 9 were cancelled (the second reader, counting by time
window, gets 88 and 9 among the 97 runs before 15:20Z). Every cancelled one other than 47345161939 was a
`pull_request` run cancelled by a newer push (`cancel-in-progress`), with no job in it running past about 5 minutes. Over the 40 most recent green
runs the suites job took 3.0 to 6.3 minutes (median 4.6). So this is one hang in about 100 runs, not a slow suite.

### 1.2 Which file: `windows/worker-lock.spec.mjs`, certain; which test: not established

In both passing logs `ok 718` to `ok 725` are the eight tests of `scripts/agent-control/tests/windows/worker-lock.spec.mjs`
(718 `two checkouts, one issue`, 719 `a different issue number`, 720 `the modes that never wake claude`, 721 to 724
the synchronous lock tests, 725 `four workers started at once`). `ok 717` is the last test of
`windows/worker-code-missing.spec.mjs`. Bash expands the two globs in order, sorted, so `worker-lock` is the next file
after `worker-code-missing`.

How the runner reports (Node's file-level concurrency): `node --test` with several files runs each file in its own
child process, several at once, and reports them **in the order the files were given**. A file's results are passed
through live only while it is the file the runner is waiting on; a later file's results are buffered, however early
they finish, until every earlier file has ended. Run here on Node 22.23.5 (E1, section 1.5): a file blocked for 20 s
held back the results of a later file that had finished at once; nothing of either printed until the first ended.
Node 20.18.1 was not run here; the passing logs show the same file-level behaviour. In job 145089862492 `ok 718` to
`ok 725` print together with `ok 717`.

So after 13:43:00Z the runner was waiting on `worker-lock.spec.mjs`, and that file never ended. Later files
(`worker-prewake`, `worker-retry`, `worker-worktree-path`, `worker-worktree`) may well have finished; their output was
buffered behind it.

Which test inside the file is **not established**. A missing `ok 718` does not show that 718 hung. Job 145138745801
(passing) shows finished results of the file the runner is waiting on held back while a later test of the same file
ran: `ok 718` to `ok 724` print together at 15:10:52.62, 66 s after `ok 717`, and `ok 725` separately at 15:11:03.14.
725's `duration_ms` is 66605 and the tests of a file run one after another, so 725 started by about 15:09:56 and 718 to
724 had all ended by then: their results waited about 56 s while 725 ran, most of it synchronous (four `makeWorld`,
48 `git` calls through `spawnSync`, and four `install`). So a test process blocked in a synchronous call can hold
back results already finished. The locus is **a test of `worker-lock.spec.mjs`; which one is not established.**

### 1.3 Two earlier hangs, same file, same shape

`RND-L-PROOF-HARNESS-WIN-EBUSY.md` section 1.4 left one question open: "why the worker-lock proof itself hung for
300 s ... is not established". Its two cases ran single tests of this same file through `--test-name-pattern`:

| Job | Test (from `negative-controls.yaml:551-634`) | Outcome |
|---|---|---|
| 143921322035 (PR #412, shard 1) | `a different issue number is a different lock` (719) | ran out its 300 s proof timeout |
| 143957827682 (PR #413, shard 3) | `the modes that never wake claude` (720) | ran out its 300 s proof timeout |
| 145085062220 (PR #460, suites) | a test of the file, which one not established (section 1.2) | ran for 86 minutes, cancelled |

All three are the tests that hold a **live worker**: `live()` (`worker-lock.spec.mjs:59-77`) starts the real looping
worker with `startWorker` (`harness.mjs:158-160`, `spawn('powershell', ..., { stdio: 'ignore' })`, one tick then
`Start-Sleep 3600`) and stops it with `child.kill(); await exited` (`:66`). Only this file starts live workers
(`startWorker` has no other caller), and no test of this file that holds no live worker (721, 722, 724) has been seen
to hang.

Re-read today from the two earlier job logs: at job end the runner terminated orphans `pid (5020) (node)`,
`pid (6812) (node)` and `pid (5144) (node)`, `pid (7196) (node)`, about two minutes after each proof was stopped.
**Only `node`**: no `powershell`, no `git`. The hung job itself carries no process evidence: its "Cleaning up
orphan processes" lists nothing, because the timeout kill took the whole tree. What follows rests on the two earlier
cases only. The runner's orphan cleanup finds every process the job started, so at
that moment the test process was alive and waiting while no worker and no git it had started was. A wait that is
inside a `worker()` call, inside `live()`'s poll, or inside a `git` call would have left a `powershell` or `git` beside
it.

### 1.4 Every wait in the file's tests, and which are bounded

Test 718's path in detail; the other tests share these helpers.

| Wait | Where | Bound |
|---|---|---|
| 12 `git` calls per world, two worlds | `harness.mjs:23-27` (`git()`), via `makeWorld` `:38-76` | **none** (`spawnSync` without `timeout`) |
| `git worktree prune`, twice | `harness.mjs:78-80` (`cleanup`) | **none** |
| `install(a)`, `install(b)`, `tick(b)`, `worker(b, '-Status')` | `harness.mjs:148-150` | 180 s each |
| `live(a)` reaching its first idle tick | `worker-lock.spec.mjs:68-75` | 60 s, then `stop()` and throw |
| `first.stop()`: `child.kill(); await exited` | `worker-lock.spec.mjs:66`, called at `:71` and in `finally` `:112` | **none** |
| the worker's own lock mutex | `claude-worker.ps1:558-559` (`Global\KEYFLOWOS-claude-worker-lock`, `WaitOne(30000)`) | 30 s, then proceeds without it |
| the runner itself | the step has no `--test-timeout`; job `timeout-minutes: 90` (`agent-control-worker-proof.yml`, `suites`) | 90 min, equal to the queue's check timeout |

The bounded waits of every test in the file are far below 86 minutes, counting each 180 s `worker()` call (an
`install` included) and each poll at its full bound: 718, 4 x 180 s + 60 s = 13 min; 719, 3 x 180 s + 60 s = 10 min;
720, install plus six modes, 7 x 180 s + 60 s = 22 min; 721, 722 and 724, 2 to 3 x 180 s = 6 to 9 min; 723,
3 x 180 s + 60 s = 10 min; 725, 4 x 180 s + a 90 s poll = 13.5 min. Most tests are about 10 to 14 minutes, the worst
22, and the slowest test actually seen took 67 s. A bounded call that runs out its bound also fails its test, which
ends it. So an 86-minute silence needs one of the unbounded waits: a `git` call (`git()`, `cleanup()`), or
`await exited` (`:66`, and test 725's `await c.exited` at `:292`).

A third candidate, named for completeness: the file's process staying alive after its last test because a
`ChildProcess` handle is still referenced (a worker that was never killed). E4 shows this shape on Linux. It also has
no bound today; option B's bounded stop and the runner's `--test-timeout` cover it. Section 1.3's orphan evidence from the two earlier
cases (about 2 minutes after the proof shell was killed: node alive, no git, no powershell) fits `await exited` after
the worker had gone, and fits a `git` call not at all. The hung job itself cannot say which.

`spawnSync`'s `timeout` really bounds the 180 s calls even when a grandchild keeps the pipe open: Node's synchronous
runner kills the child and closes the stdio pipes on timeout. Run here (E3): `sh -c 'sleep 8 & ...'` with
`timeout: 1000` returns at 1001-1003 ms in all three shapes. That code path is shared by every platform (read, not run
on Windows).

### 1.5 Experiments run in this container (Linux, Node 22.23.5)

- **E1, ordering and buffering.** Files `a` (three 0.5 s tests), `b` (one test blocked 20 s in `spawnSync('sleep')`),
  `c` (one instant test), `node --test a b c`: `a`'s results at 0-1 s, then nothing until 20 s, then `b`'s and `c`'s.
  `c` had finished at once.
- **E2, `--test-timeout` on a synchronous hang.** Same files with `--test-timeout=3000`: done in 3.0 s; `b` is
  `not ok - b.spec.mjs ... test timed out after 3000ms`, cancelled; `c` passes. The runner bounds the **file** and kills
  its process, but can name only the file: the test's own timer cannot fire while its event loop is blocked.
- **E3, `spawnSync` timeout with a grandchild holding the pipe.** Returns at the timeout (above).
- **E4, an awaited exit that never comes.** A test that spawns `sleep 30` and awaits its `exit`: with
  `{ timeout: 2000 }` on the test and `--test-timeout=5000`, the test is `not ok - d0 awaits an exit that never comes
  ... timed out after 2000ms`, the next test in the file runs, and the file is then ended at 5 s because the leftover
  child keeps it alive. With `--test-timeout` alone the report names only the file.

Not run: anything on Windows, Node 20.18.1 itself (fetching a Node 20 build was not permitted in this session), and
the worker under PowerShell.

## 2. Root cause

**Mechanism, as far as the evidence reaches.** A test in `worker-lock.spec.mjs` (which one is not established) waits
for something with no bound, about once in a hundred Windows runs; the two earlier cases point at the wait for the
killed worker's `exit` (`await exited`), with the timeout-less `git` calls of the harness and a still-referenced child
handle as the other candidates.
Why that `exit` would not arrive on Windows is not established: `child.kill()` is `TerminateProcess`, and Node
observes the exit through a wait on the process handle. The record does not guess further; the packet below makes the
next occurrence name the wait itself.

**Process.** Three things let one stuck wait cost 86 minutes and a queue slot:

1. **No wait in the Windows proofs is required to be bounded.** The harness bounds `worker()` (180 s) but not
   `git()` or `cleanup()`, the spec bounds `live()`'s poll but not `stop()`, and no test has a `timeout`. Of the 70
   `spawnSync`/`execSync`/`execFileSync` calls under `scripts/agent-control/tests/`, 59 pass no `timeout` (a lexical
   count, run here; some are inside fixture source strings).
2. **The runner has no bound either.** The step passes no `--test-timeout`, so a stuck file holds the step, and the
   reporting order hides every later file's results behind it.
3. **The job's bound equals the queue's.** `suites` has `timeout-minutes: 90`, the same as the merge queue's check
   timeout, so the queue gives up first and the PR is removed with no failure named. A job that takes 3 to 6 minutes
   has no reason to be allowed 90.

The EBUSY packet (`V1-FU-PROOF-HARNESS-WIN-EBUSY`) bounded and tree-killed every negative-control proof
(`proof-supervisor.mjs`), which is why those two earlier hangs cost 300 s each. The suites leg runs the same tests
without that supervisor.

## 3. Prior art inside the repo

- `scripts/agent-control/proof-supervisor.mjs:32` `killTree(pid)`: `taskkill /PID <pid> /T /F` on Windows, the
  process group elsewhere; returns the failure instead of throwing. The bounded stop below reuses it, but it is not
  bounded itself: its Windows `spawnSync('taskkill', ...)` at `:35` has no `timeout`, so the packet gives it one. Its
  POSIX branch, `process.kill(-pid, 'SIGKILL')`, ends only a process-group leader (a child spawned `detached: true`).
- `harness.mjs:148-150` `worker()`: `spawnSync(..., { timeout: 180000 })`; `install.spec.mjs:29`,
  `worker.spec.mjs:109/182/383`, `merge-cli.spec.mjs:76/448`: the same pattern in other specs.
- `worker-lock.spec.mjs:68` and `:276`: deadlines on polls that `assert` and stop, the shape every wait should have.
- `negative-controls.yaml` `timeout_ms: 300000` per proof, enforced by the supervisor (RND-L-PROOF-HARNESS-WIN-EBUSY).
- `scripts/ci/worker-proof-workflow.spec.mjs`: the contract of this workflow. It pins the suites command exactly
  (`SUITES`, `:53`, checked at `:166-167`), so adding a flag to the step is a change to the contract, made there first.
- `scripts/ci/journey-sleep-ratchet.spec.mjs` with the shrink-only ceilings in `scripts/os/ledger-sizes.mjs`: the
  repo's ratchet style for a census that cannot go to zero in one packet.

## 4. Prior art outside the repo

- Node test runner: `--test-timeout` ("a number of milliseconds the test execution will fail after"; subtests inherit
  it) and the per-test `timeout` option, https://nodejs.org/api/test.html and
  https://nodejs.org/api/cli.html#--test-timeout. The flag is in Node 20 from 20.11 (from memory: to be confirmed by
  the RED run on `windows-latest`, which uses 20.18.1). E2 and E4 show what each names.
- `child_process.spawnSync` `timeout` and `killSignal`, https://nodejs.org/api/child_process.html. A synchronous wait
  can only be bounded by its own `timeout`: no test timer can interrupt it (E2).
- GitHub Actions `jobs.<job_id>.timeout-minutes` and `jobs.<job_id>.steps[*].timeout-minutes`
  (https://docs.github.com/en/actions/writing-workflows/workflow-syntax-for-github-actions), and the merge queue's
  status-check timeout (https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue).
  A check that fails inside the queue removes the PR with a named failure; one that outlives the queue's timeout
  removes it with none.
- `taskkill /T /F` ends a process and its descendants while the root lives (Microsoft `taskkill` reference); Node's
  `child.kill()` on Windows is `TerminateProcess` of the one process.

## 5. Options

| Option | What | Stops a hang holding the queue? | Names the stuck wait? | Cost and risk |
|---|---|---|---|---|
| A. CI bounds only | `suites` job `timeout-minutes: 20`, step `timeout-minutes: 15`, step `node --test --test-timeout=600000 ...` | Yes: fails in at most 15 min, with a failure | The file only, for a synchronous hang (E2) | XS; the contract spec changes first. The flake stays |
| B. A, plus every wait in the Windows proofs bounded and self-naming, plus a census | as A, and: `git()`/`cleanup()` get `timeout` and throw naming the command; one `stopChild(child, label, ms)` helper (kill, wait with a deadline, then `killTree`, wait again, then throw naming pid, label and what `Get-Process` still shows) replaces `await exited` at `worker-lock.spec.mjs:66` and `:292`; each test in `tests/windows/` gets `{ timeout }`; a census spec holds all of it | Yes | Yes: the test, and the wait inside it | S; touches test code only, no worker or product code |
| C. B, plus the harness made asynchronous | `spawn` with own timers instead of `spawnSync`, so every wait is interruptible by the test timer | Yes | Yes | M; rewrites the harness every Windows spec uses, for no gain over B's explicit bounds |

A retry of the step on timeout was considered and rejected: it would hide the flake and double the time to failure.

## 6. Recommendation: option B, as one packet

**Packet V1-FU-CI-WINDOWS-PROOF-HANG.** Lane: gate (Claude), size S, priority P1. Proof level: script specs run on
Linux in this container and on `windows-latest` through the existing suites leg; three consecutive green suites runs
under 8 minutes at the packet head. Rulings respected: D-279 (the gate, shards and aggregate are unchanged; only the
suites leg's bounds and the specs change), D-398 (this record), D-388 (one general helper and one census, not a fix
for one test), WORKER-CI-PLATFORM-001 (Windows proofs still fail elsewhere rather than skip).

RED first, all failing at `4209ec285`:

1. **Workflow contract** (`scripts/ci/worker-proof-workflow.spec.mjs`, new cases): the `suites` job's
   `timeout-minutes` is at most 20; its proof step has a `timeout-minutes` at most 15; the step runs the suites with
   `--test-timeout=<ms>`, where `<ms>` is **strictly less** than the step's timeout with a margin of at least
2 minutes, so the runner reports the file before the step is killed (600000 against 15 min passes; equality fails); `negative-controls` has `timeout-minutes` at most
   30 (each shard takes 5 to 7 minutes and every proof is already supervisor-bounded at 300 s). Trade-off: one 300 s
   proof timeout made a shard about 8.5 minutes (RND-L-PROOF-HARNESS-WIN-EBUSY), so a shard in which many proofs each
   ran out 300 s could reach 30 minutes and be cancelled without its report. That still fails closed: the
   "Windows worker proof" aggregate fails whenever a shard is cancelled or its report is missing (every such run read
   failed it). It is not a weakening; it trades a lost report for a 60-minute shorter wait. Every bound is strictly
   below 90, the queue's. Fails on main: 90, no step timeout, no flag. `SUITES` (`:53`) becomes the command with the
   flag.
2. **Bounded-children census** (new portable spec, `scripts/agent-control/tests/child-bounds.spec.mjs`, so it runs on
   ubuntu too): over `scripts/agent-control/tests/windows/*.mjs`, `scripts/agent-control/tests/helpers/*.mjs`, and every module
   the Windows proofs' stop path imports (at least `scripts/agent-control/proof-supervisor.mjs`, resolved from the
   helper's imports by the spec itself so a new import is covered too),
   comments and string literals stripped, (a) every `spawnSync`, `execSync`, `execFileSync` call passes `timeout`;
   (b) no `await` of a child's exit outside the helper (`.exited`, `once(<child>, 'exit')`, `new Promise` on
   `'exit'`); (c) every `test(` in `tests/windows/*.spec.mjs` passes an options object with `timeout`. Fails on main
   at `harness.mjs:24`, `:79`, `helpers/powershell.mjs:14`, `install.spec.mjs:74/80/145/162/180`,
   `proof-supervisor.mjs:35`, `worker-lock.spec.mjs:66` and `:292`, and on all 46 lexical `test(` call sites of
   `tests/windows/` (call sites, not runtime tests: `worker-code-missing` builds tests in a loop; the lexical rule
   still covers them). For the rest of `tests/` a
   shrink-only ceiling (the 59 count of section 2, re-counted by the spec itself on main), in the
   `journey-sleep-ratchet` style.
3. **Behaviour of the stop** (same spec, runs on every platform): a child that ignores the first kill (on POSIX one
   that traps `SIGTERM`, spawned `detached: true` so `killTree`'s process-group kill reaches it, and `stopChild`
   falling back to `child.kill('SIGKILL')` when the group kill fails; on Windows a `powershell` whose child holds it,
   read, not run) is ended by `stopChild(child, 'probe', 2000)` within its bound, and a child that cannot be ended makes it throw with the pid
   and the label within the bound, never hang. Today's `child.kill(); await exited` hangs on the POSIX case, so the
   RED test fails by its own `timeout`.

GREEN: the three specs pass on Linux and in the Windows suites leg; `killTree`'s `taskkill` call passes a `timeout`
(for example 30 s) and returns the failure as it already does; `worker-lock.spec.mjs` uses `stopChild` in
`live()` and in test 725's `finally`; `git()` and `cleanup()` pass `timeout: 60000` and throw
`git <args> timed out after 60 s in <cwd>`; each Windows test passes `{ timeout: 300000 }` (the slowest test seen
took 67 s); the step runs `node --test --test-timeout=600000 ...` under `timeout-minutes: 15` in a job of 20. When the
helper times out it prints the tail of the worker's `worker.log` and the `Get-Process powershell,git,node` it sees,
so the next occurrence carries its own diagnosis.

Order: after the open docs wave (P36) merges, since its ledger row is the one this record fills.

## 7. Guard

- `child-bounds.spec.mjs` (RED 2 and 3): a new Windows proof, or a module its stop path imports, cannot add an
  unbounded child wait, and a Windows proof cannot add a test without a timeout; the rest of `tests/` cannot add one either (ceiling only shrinks).
- `worker-proof-workflow.spec.mjs` (RED 1): the suites and shard legs cannot be allowed as long as the queue's
  timeout again, and the suites step cannot drop `--test-timeout`.
- Together they turn the class "a proof waits forever and the queue times out with no name" into "a proof fails in
  at most 15 minutes, naming the test and the wait".

## 8. Owner question

None. The bounds are CI configuration inside the gate lane, and the merge queue's own 90-minute check timeout is left
as it is (it stays the outer backstop). If the owner prefers a tighter queue timeout, that is a repository setting,
not part of this packet.

## 9. Ledger note

`FU-CI-WINDOWS-PROOF-HANG` exists on `wave/v1-docs-p36` (PR #465, open) and not yet on `main`. This branch, cut
from `origin/main` as the R&D job asked, appends the same row with identical fields and only `rnd` changed
(`cluster`, `state: done`, `record`, `recommendation`). Merging it into the P36 wave will conflict at the end of
`follow_ups`; the resolution is the P36 list with this row's `rnd` object.

Size: the row keeps `size: XS` (identical to the P36 row, by design), while this record sizes the packet **S** (a
helper, a census spec, contract cases and harness edits). Whoever enters V1-FU-CI-WINDOWS-PROOF-HANG into the plan
should take S.
