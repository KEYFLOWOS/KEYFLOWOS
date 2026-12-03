# RND-L-PROOF-HARNESS-WIN-EBUSY: a stopped proof leaves its processes in the temp worktree

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`, on the open docs wave, not yet on main).
Follow-up **V1-FU-PROOF-HARNESS-WIN-EBUSY**. Read from `origin/main` at `1e7df3915` (the merge of PR #419) on
2026-12-03, plus the GitHub REST API (job logs and step timings of the "Agent Control Worker Proof" workflow) read
from this container. Line numbers are on `origin/main` at that commit. No production system was touched.

## 1. Evidence

### 1.1 The two failures

| | PR #412, run 47008009932 attempt 1, job 143921322035 | PR #413, job 143957827682 |
|---|---|---|
| Leg | Windows negative controls, shard 1/4 | Windows negative controls, shard 3/4 |
| Control reported not live | `NC-WORKER-LOCK-KEYED-BY-ISSUE` | `NC-WORKER-DRY-RUN-TAKES-NO-MACHINE-LOCK` |
| Detail printed | `VACUOUS ... proof does not pass on the clean tree` | same |
| stderr line | `proof-mutation: could not delete ...\kf-proof-S6rDZV: EBUSY: resource busy or locked, rmdir '...\kf-proof-S6rDZV'` at 6m43s into the step | same for `kf-proof-jf7C3Q`, at 6m29s |
| Shard step duration | 8m28s | 8m27s |
| Same shard, passing runs today | 4m11s, 4m13s, 4m39s | 3m38s, 4m55s, 4m57s |
| Runner post-job cleanup | `Terminate orphan process: pid (5020) (node)`, `pid (6812) (node)` | `pid (5144) (node)`, `pid (7196) (node)` |

Every passing shard log read for comparison (run 47000080263 shards 1 to 4, run 47008009932 attempt 2 shard 1) has
neither an EBUSY line nor any orphan process.

Both controls run a test of `scripts/agent-control/tests/windows/worker-lock.spec.mjs` that starts a real looping
worker (`live()`, `:59-77`: `spawn('powershell', ...)` with no `cwd`, so it inherits the proof's working directory,
the temp worktree) and stops it in a `finally`. Both declare `timeout_ms: 300000` (`negative-controls.yaml:563`,
`:634`).

### 1.2 The path from a stopped proof to EBUSY

`scripts/agent-control/proof-mutation.mjs` at `1e7df3915`:

- `runShell` (`:74-76`) runs each proof as `spawnSync(command, { shell: true, timeout })`. On timeout Node kills the
  shell (`cmd.exe` on Windows, `/bin/sh` elsewhere) and nothing else. `node --test file` is two processes (the
  runner and one child per test file), so a proof that is stopped leaves two `node` processes running, with their
  working directory inside the worktree. Reproduced on Linux in this container: a shell command whose grandchild
  sleeps, run with `timeout: 800`, returns after 802 ms with `status null, signal SIGTERM, error ETIMEDOUT`, and the
  grandchild is still alive afterwards.
- A baseline that did not exit 0 for any reason, a timeout included, is reported as
  `proof does not pass on the clean tree` (`:462-466`), and every result that is not live is printed `VACUOUS`
  (`:499`, and `scripts/ci/worker-proof-shard.mjs:100`).
- The mutated run of the same control still runs in the same directory beside the stopped proof's processes
  (`:445-454`); only the *next* control is moved to a fresh worktree, through `stale` (`:417-423`).
- That move calls `removeWorktree` (`:384-396`): `git worktree remove --force --force` fails, then
  `fs.rmSync(dir, { maxRetries: 5, retryDelay: 200 })`, about 3 s of retries in all. The error names the worktree
  root, not a file in it: every file was deleted and only the directory itself could not be, which is what Windows
  does to a directory that is a running process's current directory (`ERROR_SHARING_VIOLATION`, which libuv maps
  to `EBUSY`). No retry interval helps while the process lives. The orphans lived until the runner killed them at
  the end of the job, two minutes later.

The step-time arithmetic agrees: each failing step was 3.5 to 4.8 minutes longer than the same shard's passing runs
the same day, which is one proof running out its 300 s timeout in place of its normal duration.

### 1.3 What was checked and ruled out

| Suspect | Finding |
|---|---|
| A cleanup failure turns the *next* control VACUOUS | No. A failed delete in the loop is printed and the next control gets a new `mkdtemp` worktree (`:427-430`); the verdicts of every later control in both logs are LIVE. The order is the other way round: the not-live verdict and the EBUSY have one cause, the stopped proof. |
| The clean-tree run shares a temp dir with the previous mutation run | By design (D-274) one worktree is reset to pristine between controls, and a stopped proof forces a new one. But within one control, the mutated run shares the directory with a *stopped* baseline's processes, and those can still write there. |
| A worker lock file | The machine lock lives under the proof's own `kf-tick-*` directory (`harness.mjs:65`), not the worktree. It cannot hold `kf-proof-*`. |
| A git process in the dir | `git worktree remove` and `git status` are synchronous and finished; the orphans the runner names are `node`. |
| A file watcher | No proof or harness file starts one. |
| Windows Defender or indexing holding a file | Would name a file, and would clear within the retries. The error names the directory and outlived the retries. |

### 1.4 What is not established

Why the worker-lock proof itself hung for 300 s on these two runs is not established. Neither log carries the
proof's own output (the harness captures it and prints only the verdict), and the passing runs show the same tests
normally finish. Candidates: the 60 s `live()` wait plus up to six 180 s `worker()` calls on a loaded runner, or a
`powershell` child whose exit is never observed. That is a proof-side question for a follow-up; this record is about
the harness, which must stay correct whatever a proof does.

## 2. Root cause

The runner owns the proof's process only as far as the shell. When it stops a proof, the proof's descendants keep
running in the worktree, holding it on Windows (EBUSY) and able to write into the mutated run of the same control.
And it folds a stopped proof into the proof's own verdict: a timeout on the clean tree is reported as
"proof does not pass on the clean tree" and printed VACUOUS, which reads as a defect in the control rather than a
harness event. The EBUSY line is the visible symptom of the first; the VACUOUS line is the second.

Secondary: a delete that fails is printed once to stderr and is not part of the summary, so nothing machine-readable
says a temp dir was left behind.

## 3. Prior art inside the repo

- PM-18 (`scripts/agent-control/tests/proof-mutation.spec.mjs:499`) already covers a proof that times out leaving a
  writer, but only for the *next* control, which moves to a new worktree. Nothing kills the writer.
- PM-14 already requires a delete that throws EBUSY to be reported, never thrown, through an injectable `rm`.
- `harness.mjs` (`:38-81`) makes each worker proof its own `mkdtemp` world, so proofs never share a temp dir with
  each other.

## 4. Prior art outside the repo

- Node's `fs.rmSync` retries `EBUSY`, `EMFILE`, `ENFILE`, `ENOTEMPTY` and `EPERM` itself when `maxRetries` is set,
  with a linear back-off of `retryDelay` per try. That covers a briefly held file (antivirus, the search indexer); it
  cannot cover a process whose current directory is the target.
- `taskkill /PID <pid> /T /F` ends a process and every descendant on Windows, but only while the root is alive (it
  walks the tree from the root). On POSIX a child started in its own process group (`detached: true`) is ended with
  all its descendants by `process.kill(-pid, signal)`.
- `spawnSync` gives no hook between the timeout and the kill, so the tree has to be owned by a process that is still
  running when the timeout fires.

## 5. Options

| Option | What | Fixes the hold? | Cost and risk |
|---|---|---|---|
| A. Longer `rmSync` retries | raise `maxRetries`/`retryDelay` | **No**: the holder lives until the job ends | Hides nothing, fixes nothing; still worth having for short holds |
| B. Find and kill orphans after the fact | list processes whose parent was the dead shell (`Get-CimInstance` on Windows, `/proc` on Linux) | Mostly | PID reuse, platform code per OS, and a race with processes that re-parent |
| C. A supervisor that owns the tree | run each proof through a small Node supervisor (`spawnSync` on it, as today), which starts the proof shell and, on timeout, kills the whole tree while the root is still alive (`taskkill /T /F`, or the process group), then reports "stopped" on a channel the proof cannot forge | **Yes** | One small file; `runManifest` stays synchronous, so `worker-proof-shard.mjs` and every spec keep their API |
| D. Make `runManifest` async | `spawn` with own timer and tree kill | Yes | Changes the API the shard script and the 28 PM tests use; no gain over C |
| E. Per-proof `TMPDIR` | give each proof run its own temp root | No (the worktree is the cwd, not the temp dir) | Changes what every proof sees; not needed for this defect |

## 6. Recommendation: option C, plus A as a second line, plus a separate verdict

Packet V1-FU-PROOF-HARNESS-WIN-EBUSY. Lane Claude, size S, proof level: script specs on real git in this container
(Linux) and the same specs on `windows-latest` through the existing `scripts/agent-control/tests/*.spec.mjs` glob
in the "Windows proof suites" leg. Rulings respected: D-274 (one reused worktree, reset to pristine), D-279 (the
shards and their aggregate are unchanged), D-398 (this record).

1. **Own the process tree.** `scripts/agent-control/proof-supervisor.mjs` runs the proof shell. On Windows it ends
   the tree with `taskkill /T /F` while the shell is alive; on POSIX the shell gets its own process group, and the
   group is ended on timeout and also after a normal exit (a background process a proof forgot). Only then does the
   supervisor exit 1, writing a line with a per-run random nonce to stderr that says the proof was stopped; the
   runner accepts that line only with exit status 1 and strips it from the proof's output. The job (command,
   timeout, nonce) reaches the supervisor on stdin, never through the environment the proof inherits (a proof could
   read that back from `/proc`; review of `55e9c2e8c`). The marker can only turn a result into HARNESS, never live.
   If `taskkill` fails, the supervisor ends the shell alone, puts the failure in the marker's `kill_error`, and the
   runner records a `KILL_FAILED` harness warning. A backstop timeout on the supervisor itself (proof timeout plus
   two minutes) covers a supervisor that cannot end. A `timeout_ms` that is not a positive integer is a HARNESS
   result at stage `manifest` for that control, and its proof is not run (it threw for the whole run before).
2. **A stopped proof is a harness event, not a verdict.** A baseline that was stopped (timeout, signal or spawn
   error) gives the control `verdict: 'HARNESS'`, `stage: 'baseline-stopped'`, `ok: false`, a detail naming the
   timeout, and its mutated run is not started. Every result carries `verdict`: `LIVE`, `VACUOUS` (the proof still
   passes with the defect, the defect cannot be restored, or the proof fails on the clean tree on its own) or
   `HARNESS` (the worktree could not be made or reset, or the baseline was stopped). `HARNESS` is never live: the
   summary's `vacuous` count stays "not live", the exit status is unchanged, and the aggregate still requires
   `ok: true` for every control. The CLI and the shard script print the verdict, so a harness event no longer reads
   VACUOUS.
3. **Retry the delete with back-off.** `removeDir` retries `EBUSY`, `EPERM`, `ENOTEMPTY`, `EACCES`, `EMFILE` and
   `ENFILE` five times with doubling waits (200 ms to 3.2 s, 6.2 s of waits; with `rmSync`'s own retries inside each
   attempt, about 10 s at worst per stuck path);
   any other error fails at once. `removeWorktree` uses it on its fallback path and reports
   `{ ok: false, code, attempts, detail }` naming the directory.
4. **A cleanup failure never changes a verdict.** It goes to the summary's `harness_warnings`
   (`{ dir, code, attempts, detail }`) and to stderr as `proof-mutation: HARNESS WARNING: ...`, and the next control
   still gets a new `mkdtemp` worktree. The run's exit status does not change for a warning alone (a temp dir left on
   an ephemeral runner); it does for any control that is not live.
5. **Mutated runs never share a directory with a stopped proof**: item 2 skips them, and the tree is gone before the
   next control's reset.

RED tests (new file `scripts/agent-control/tests/proof-mutation-cleanup.spec.mjs`, run by the existing glob in the
portable, Windows-suites and autopilot workflows; all fail at `1e7df3915`):

- PMC-01: a proof that times out on the clean tree with a child holding the worktree: when `runManifest` returns the
  child is dead, the control is `HARNESS` at `baseline-stopped`, not live, and the mutated run never started.
- PMC-02: the CLI prints `HARNESS` for it, never `VACUOUS`, and exits 1.
- PMC-03: `removeWorktree` retries a transient `EBUSY`, `EPERM` and `ENOTEMPTY` with growing waits and succeeds;
  a code that is not transient is not retried.
- PMC-04: `runManifest` with a delete that is busy twice: every verdict is right and there is no warning.
- PMC-05: a delete that stays busy: every verdict is still right (a live one LIVE, a vacuous one VACUOUS), the
  stuck directory is in `harness_warnings` with `EBUSY`, no result names it, and the next control ran in a new
  directory.
- PMC-06: a worktree that cannot be made gives `HARNESS`, not `VACUOUS`, for every control, still not live.
- PMC-07 (POSIX): a background process a proof leaves after exiting 0 is ended before the next control.

Added after the reviews of `55e9c2e8c` (correctness CHANGES_REQUESTED, gates CONFIRMED):

- PMC-01 and PMC-02 also require that the stopped proof's worktree was deleted: no `harness_warnings`, no
  `HARNESS WARNING` or "could not delete" line (correctness finding 1, blocking: without this the `windows-latest`
  run could not show that EBUSY is gone, since a delete failure is a warning by design). PMC-01's grace after the
  run is 250 ms (was 3 s); a Linux zombie, which has released its directory, counts as ended.
- PMC-08: a bad `timeout_ms` (`"5000"`, 0, -1, 1.5) is HARNESS at stage `manifest` and its proof never runs.
- PMC-09 (Linux): a proof that reads the supervisor's job from `/proc` and prints its STOPPED line, exiting 0, is
  not reported stopped.
- `worker-proof-shards.spec.mjs`: the report carries `verdict` and `harness_warnings`, and a HARNESS result is not ok.

On `windows-latest` (wave #421, job 143984073415, at `6a131a7b3`) PMC-01, 02, 03, 06 and 08 passed and PMC-04 and 05
failed: the fixture's `corrupt` control was VACUOUS there and its worktree was never deleted. Cause, in the fixture,
not the harness: Git for Windows creates a worktree's `.git` file hidden (`core.hideDotFiles`), and Windows refuses
`CREATE_ALWAYS` on an existing hidden file, so the proof's `fs.writeFileSync('.git', ...)` threw EPERM, the baseline
failed and `.git` stayed intact. The fixture now rewrites `.git` in place (`r+`, truncate) and exits 3 if it did not
change; PMC-00 checks on each platform that the corrupt mode really breaks `.git`. The same `writeFileSync('.git')`
in `proof-mutation.spec.mjs` (PM-09, PM-11, PM-23, PM-27) most likely does nothing on Windows either; those tests
assert only the controls after it, so they passed there without exercising a broken worktree. Fixed in this packet:
the fixture rewrites `.git` in place through one helper that exits 3 if `.git` did not change, and each of the four
tests now asserts, on every platform, that the breaking control is LIVE and that the next controls ran in a new
worktree. A `NODE_OPTIONS` preload applies the Windows hidden-`.git` rule (create-or-truncate of an existing `.git`
file fails with EPERM) on every platform, so the old fixture fails on Linux too, with the Windows signature
"VACUOUS ... proof does not pass on the clean tree".

## 7. Limits

- Windows has no process group the runner can use after the shell has exited normally: a proof that exits 0 and
  leaves a detached process behind still leaves it (as before; no manifest proof does). The timeout case, the one
  seen in CI, is covered.
- The real proof of the Windows behaviour (`taskkill /T` releasing the directory, so no EBUSY) is the
  `windows-latest` run of these specs and of the shards. This container is Linux: there, deleting a directory that
  is a process's working directory succeeds, so the EBUSY itself is simulated through the injected `rm`.
- A proof that is stopped on the *mutated* tree (timeout, signal, or the supervisor's backstop or ENOBUFS) still
  counts as failing with the defect restored, so the control is LIVE, as before this packet. A proof that hangs only
  when the defect is present therefore passes as live without its assertion ever firing. Not changed here: see
  OQ-PROOF-MUTATED-TIMEOUT in section 8.
- Windows, the backstop: if a proof exits normally while a descendant still holds the inherited stdout or stderr
  pipe, `spawnSync` on the supervisor waits for end of file until the backstop (proof timeout plus two minutes),
  then reports `stopped: { reason: 'supervisor', code: 'ETIMEDOUT' }`: HARNESS on the baseline, not live. Before
  this packet the same case waited only until the proof's own timeout, so it now takes up to two minutes longer. No
  manifest proof does this. The backstop itself (TerminateProcess on Windows) ends the supervisor without its tree;
  that happens only when the supervisor's own timer has already failed.
- POSIX, the separate process group: the proof runs in its own group, so a CI cancel or Ctrl-C reaches it only
  through the supervisor's SIGINT, SIGTERM and SIGHUP handlers, which end the group. A supervisor that is
  SIGKILLed leaves the proof's group running; on CI the runner's orphan cleanup ends it.
- Windows `taskkill /T` walks parent-pid links, so an unrelated orphan whose recorded parent pid was reused by a
  proof's descendant could be ended too. Low risk on a CI runner.
- The shard report (`worker-proof-shard/1`) gains `verdict` on each result and `harness_warnings`, without a schema
  bump. Both are additive: the aggregate reads only `id` and `ok` and ignores them, and the shard specs pass. To be
  named in the RETURN.
- Why the worker-lock proof hung (section 1.4) is not fixed here.

## 8. Owner question

**OQ-PROOF-MUTATED-TIMEOUT.** Should a proof that is stopped on the mutated tree (timeout, signal, backstop) still
count as "failed with the defect restored", making the control LIVE?

- Today, and after this packet: yes. A stopped run exits non-zero, so it counts as failing.
- Recommended answer: no by default. A stopped mutated run is HARNESS (not live). A control whose proof is meant to
  hang under the defect declares it in the manifest, for example `expect_on_defect: timeout`, and only then does a
  timeout count as live.
- Why it is not done here: it changes `negative-controls.yaml` and may turn green controls red (the deadlock
  control, `NC-F2-WAVE-GATE-DEADLOCK`, may rely on it), so it needs a ruling and its own packet.
- Behaviour in this packet: unchanged.
