# RND-K-K12-P41-PROBE-RACE: a negative-control probe written into the real tree races a coverage census

Gap R&D record under D-398 (method: `docs/reconstruction/rnd/README.md`, on `wave/v1-docs-p19`; not yet on main).
Cluster `RND-K-K12-P41-PROBE-RACE`, follow-up FU-K12-P41-PROBE-RACE. Read on 2026-12-03 against `origin/main` at
`0e8662a20`. Line numbers are on that commit.

## 0. Summary

- **What fails.** CI "Run Server Tests (shard 2/4)" failed twice: PR #416, and PR #418 (job 143917189777, head
  `d839edbdc`). The failing case is `apps/server/src/core/config/test-coverage-gating.spec.ts` › "no test file sits
  outside every config that exists". Its message: `1 server test file(s) match no scoped vitest.*.config.ts include
  pattern: test/zz-k12-p41-unhandled-<pid>-<ms>.spec.ts`.
- **Why.** The K12-P41 negative control writes a probe spec into the real repository's `apps/server/test/`. It holds
  it there for the whole child proof run, then deletes it. The coverage census walks `apps/server/test` with
  `readdirSync`. Both specs are in the unit config and can run at the same time in the same shard.
- **Release 0 status.** `proof-admission.spec.ts` is a Release 0 bound suite: `k12-self.json` binds it, and
  `release0-index.json:29` lists `k12-self.json` as a Release 0 manifest. The K12-P41 case title is a required case of
  `k12-self.json`, line 52. The rule says no Release 0 evidence file may be edited without an owner ruling
  (`PACKET-WORKER-BRIEF.md` step 3). `test-coverage-gating.spec.ts` is in no manifest and not in `release0-index.json`.
- **Recommendation.** Build option C now, outside every bound file. The coverage census lists server test files from
  the git index (`git ls-files`), the same source of truth CI's shard check already uses, so a file that exists only
  while another spec runs can no longer be judged. Add a guard: a census of specs that write into the real repository's
  `apps/server/src` or `apps/server/test`. Its only allowed entry is K12-P41, which carries this record's id.
  Option A (the probe runs in a temporary clone) is the root fix at the writer. It needs an owner ruling, because it
  edits a Release 0 bound suite. Owner question in section 8.

## 1. Evidence

- `apps/server/src/core/config/proof-admission.spec.ts:664-708` (K12-P41):
  - `probe = join(REPO, 'apps', 'server', 'test', probeName)`, with `REPO = resolve(process.cwd(), '../..')` (line
    170): the real checkout.
  - `writeFileSync(probe, …)`, then `spawnSync(node, [run-manifests.mjs, '--manifests-dir', dir], { cwd: REPO })`: a
    full child vitest run, up to a 150 s timeout. It takes about 2.5 s locally and longer under CI load.
  - The `finally` block deletes the file: `rmSync(probe)`.
- `apps/server/src/core/config/test-coverage-gating.spec.ts:206-219`: `walk(path.join(SERVER, 'test'))` with
  `fs.readdirSync`. Every file with a `.(spec|test).ts` name must match exactly one scoped `vitest.*.config.ts`.
  `vitest.unit.config.ts` includes `test/**/*.test.ts`, not `test/**/*.spec.ts`, so the probe matches no config and
  is reported as an orphan.
- Both files match `vitest.unit.config.ts` (`src/**/*.spec.ts`). The CI job runs
  `pnpm run test:unit --shard=N/4` (`.github/workflows/ci-cd.yml:772`) with the default forks pool. When the shard
  hash puts both files in the same shard, they can run at the same time in different workers.
- Reproduced deterministically in a scratch worktree. With the probe file present, the census case fails with the CI
  message above. Ten other server specs that walk `apps/server/{src,test}` still pass with the probe present:
  `test-config-coverage`, `gate-vacuity`, `fixture-cleanup-integrity`, `fixture-prefix-registry`,
  `release0-proof-coverage`, `handler-coverage-ratchet`, `timeline-visibility`, `unused-model-census`,
  `status-patch-census` and `scheduler-kill-switch` (that last one fails in the scratch tree for an unrelated
  node_modules reason, before and after). So the CI failures came from this one census. Each walker that also reads
  the files it lists keeps a narrow list-then-read gap: it can hit ENOENT if the probe is deleted between the two
  (section 7, residual risk).
- **Who it affects.** Any PR whose server shard puts the two files together: an intermittent red build that is not
  caused by the PR. It wastes reruns, and it trains people to rerun red builds.

## 2. Root cause

- **Code.** A test writes into the shared working tree that other tests read. The K12-P41 control needs a real,
  untracked file in a real checkout, so that the runner labels its receipt NOT-EXACT-HEAD and the run is judged
  through the real vitest. It used the only checkout at hand, the one under test.
- **Process.** Two changes, each correct on its own, composed into a race:
  - K12-P41 (R0-16 review repairs, `136d62c1e`, 2026-11-01) was safe when it landed. No census judged every file
    under `apps/server/test` against the scoped configs.
  - P318 (FG-SERVER-VACUOUS-NETNEW, D-331, `146959641`, 2026-11-28) added that census. Its review read the census
    and the configs, not the specs that create files transiently.
  - Nothing forbade a spec from writing into tracked source directories, and no census listed the specs that do.
  - The census also defined "a test file that exists" as "a file on disk at this instant". That is wider than what CI
    runs, which is what is in git.

## 3. Prior art inside the repo

- `scripts/ci/verify-vitest-shards.mjs:25,176`: CI's own "every test file ran exactly once" check already defines the
  set as `git ls-files` under `apps/server`, and fails if `git ls-files` fails. Using the same definition in the
  census brings the two gates into agreement.
- `scripts/proof-admission/run-manifests.mjs:34,297`: the proof runner already treats an untracked source file as a
  reason to label a receipt NOT-EXACT-HEAD. Untracked files stay visible to proof.
- `test/helpers/*.js` with `.d.ts` files: the repo's pattern for shared test helpers. They are JavaScript on purpose,
  because of the `rootDir` pin, TS6059 (`test/helpers/sql-like.js` header).
- Specs that need a scratch repository already build one in `mkdtemp` (`session-guard.spec.ts`,
  `admit-resources-packet.spec.ts`, and K12-P40 in `proof-admission.spec.ts` itself).

## 4. Prior art outside the repo

- Hermetic tests: a test must not depend on, or mutate, state shared with other tests. See the Google Testing Blog,
  "Hermetic Servers" (https://testing.googleblog.com/2012/10/hermetic-servers.html), and Bazel's sandboxing of test
  actions (https://bazel.build/docs/sandboxing).
- Vitest runs test files in parallel workers by default (https://vitest.dev/guide/parallelism). File-level isolation
  covers module state, not the filesystem.
- The time-of-check to time-of-use pattern (CWE-367, https://cwe.mitre.org/data/definitions/367.html) describes the
  list-then-read gap of the other walkers.

## 5. Options

| Option | What | Bound files touched | Cost | Risk |
| --- | --- | --- | --- | --- |
| **A. Probe in a temporary clone** | K12-P41 builds `git worktree add --detach <tmp> HEAD` (or `git clone --shared`), symlinks `node_modules` and package `dist`, writes the probe there and runs the runner with `cwd` set to the clone. | `proof-admission.spec.ts` (Release 0 bound) | Checkout of about 7,100 files per run, a few seconds. More moving parts in the probe. | Keeps the control's meaning: an untracked file gives NOT-EXACT-HEAD. Fixes the race at its source for every reader. Needs an owner ruling. `git worktree add` also writes to the shared `.git/worktrees`, so a `clone --shared` into `mkdtemp` is the cleaner variant. |
| **B. Do not run the two together** | Vitest `projects` with `sequence.groupOrder`, so the tree-mutating spec runs alone after every other unit file, or a file lock both specs take. | `vitest.unit.config.ts` (named in two negative-control manifests' commands). The lock variant also edits `proof-admission.spec.ts`. | Adds the bound spec's full time (about 30 s of child runs) as a serial tail on its shard. Changes the config that P318's census parses, and the shard layout `verify-vitest-shards.mjs` checks. | A general fix for every reader, but it carries config-wide risk for a single file. A forgotten new writer races again. |
| **C. Census judges the git index** | `test-coverage-gating.spec.ts` lists files with `git ls-files` (tracked and staged) instead of `readdirSync`. | none | No measurable cost (one `git ls-files`). | Changes the census's scope from "on disk now" to "in the index". See below. |
| C'. Exact-name exemption | Skip files named `zz-k12-p41-unhandled-*`. | none | none | Least preferred. A real file with that name would be hidden. Rejected. |

**Does C weaken the gate?** The gate's stated guarantee is "CI runs every test that exists" (spec header, and the
final `test:ci === 'vitest run'` assertion). CI's checkout is the committed tree, which is exactly the index at
commit time. Under C:
- **Committed file.** Judged, as before. A committed orphan still fails here and in CI.
- **Staged, uncommitted file.** Judged (`git ls-files` lists the index), so `git add` is enough to get the local
  signal.
- **New, never-staged file.** Not judged by this census until it is staged. It cannot reach CI without being staged,
  so it cannot escape CI. The proof runner still labels it ("untracked source file", NOT-EXACT-HEAD).
- **Deleted from disk but still in the index.** Still judged. Matching is by path only, so nothing is read.
- **Failure.** If `git ls-files` fails or lists nothing, the census fails closed: a thrown error, and the existing
  "> 500 files" floor.

So the guarantee about what CI runs is unchanged. The only thing lost is an early local signal for a file nobody has
staged yet, which the proof runner already reports.

## 6. Recommendation (packet)

- **Id:** FU-K12-P41-PROBE-RACE (this follow-up), Claude lane, size S. Branch `pkt/V1-FU-K12-P41-PROBE-RACE` from
  `origin/main` `0e8662a20`.
- **RED, which fails on main:** a new `apps/server/src/core/config/test-file-census-hermetic.spec.ts`. In a
  `mkdtemp` git repository, it puts a committed test file, a staged test file and an untracked probe-shaped file under
  `test/`. It asserts:
  - the census's file lister returns the committed and staged files and not the untracked one;
  - outside a git checkout the lister throws instead of returning nothing;
  - `test-coverage-gating.spec.ts` builds its list from that lister and no longer walks the directories.

  On main, the lister module does not exist and the census walks with `readdirSync`.
- **GREEN:** `test/helpers/tracked-test-files.js` (+ `.d.ts`) wraps `git ls-files -z` with `cwd` at `apps/server`.
  It keeps `.(spec|test).[cm]?[jt]sx?` names outside `node_modules`, `dist` and `coverage`, and fails closed.
  `test-coverage-gating.spec.ts` uses it for `src` and `test`. No Release 0 bound file is edited.
- **Proof level:** the new spec, the edited census, and their neighbours in `src/core/config`, each run several
  times, including with the census and K12-P41 running at the same time. Server lint on the changed files. Per D-265
  the full suite and Release 0 run at the wave head; no bound suite or manifest-bound file is edited.
- **Rulings respected:**
  - D-398 (this record first).
  - D-265 (proof per wave).
  - The Release 0 evidence rule (no edit to `proof-admission.spec.ts`, `k12-self.json`, `release0-index.json` or a
    bound census).
  - No weakened test: K12-P41 is unchanged, and the census guarantee is restated in section 5.

## 7. Guard

1. **Writer census** (in the same new spec). It parses every server spec and test file with the TypeScript AST and
   lists each fs write whose target is rooted in the checkout.
   - **Writes it looks for:** `writeFile`, `appendFile`, `createWriteStream`, `truncate`, `mkdir`, the targets of
     `copyFile`, `cp`, `rename`, `symlink` and `link`, and `open`/`openSync` with a flag that is not read-only. `*Sync`
     names are taken by name. The async names count only when they visibly come from fs: an import, or a `require()`
     of an fs module (renamed and destructured bindings followed), or a call on an fs namespace or on `.promises`.
   - **"Rooted in the checkout":** `__dirname`, `__filename`, `import.meta`, `process.cwd()`,
     `process.env.INIT_CWD`/`PWD`, a zero-argument `resolve()`, or a relative path (the cwd is `apps/server`). This
     holds directly or through variables, template literals, ternaries, `??`/`||` and `..` hops. Variable lookup
     respects scope: a parameter shadows an outer root, and `var` belongs to its function.
   - **What is exempt:** only a path the AST roots in a `tmpdir()` call, or in `mkdtemp`/`mkdtempSync` of a temp
     prefix. A name, string or comment that merely mentions `mkdtemp` or `tmpdir()` exempts nothing.
     `mkdtempSync(join(REPO, 'apps', 'server', 'test', 'zz-'))` is a checkout write. Moving the K12-P41 probe into such
     a directory therefore keeps its allowlist entry required. (Review K12RACE-delta-gates finding 1.)
   - **Cost:** each declaration's root is resolved once and memoised, so a variable reassigned from itself stays
     linear (20 reassignments run in milliseconds).
   - **Allowlist:** the findings must equal a reviewed allowlist **by file and by the source text of each write's
     target**. Today that is `proof-admission.spec.ts`, one write with target `probe`: the K12-P41 negative-control
     probe, `writeFileSync(probe, ...)`, marked with this record and the owner question below. Each of these fails the
     census:
     - a new writer;
     - a second write in the bound file;
     - a different write swapped in for the allowed one;
     - removing the K12-P41 write (option A) without deleting the entry.
   - **Owner review:** the census files are owner-reviewed by convention, and CODEOWNERS requests the owner. The main
     ruleset does not require code-owner review (`require_code_owner_review: false`). Widening
     `ALLOWED_CHECKOUT_WRITERS` therefore needs the owner's explicit sign-off on the PR. That is process, not
     enforcement.
   - **Limits, stated** (also in the spec header): it is static and reads one file at a time. It does not see:
     - writes made by a child process (`spawn`/`exec` of `cp`, `tee`, a script, a nested vitest or proof runner);
     - writes inside a helper module the spec imports, or inside a vitest setup file (`test/unit.setup.js`,
       `test/no-keepalive.setup.js`, any `setupFiles` entry): only `*.spec.*`/`*.test.*` files are parsed;
     - writes through a function that receives the path as a parameter;
     - a root constant imported from another module;
     - a path built by an unknown helper that holds no root in its arguments, or held in an object property;
     - fs functions reached by element access (`fs['writeFileSync']`), a re-export, or `const { writeFile } = fs`;
     - a user function named `tmpdir`, which it takes for the real one.

     The allowlist pins each write's target text, not what that text evaluates to. The index-based census (guard 2)
     does not depend on any of this.
2. **Index as the source of truth.** The census that failed now cannot see a file that is not in git, whoever writes
   it.
3. **Residual risk, not fixed here.** Until option A lands, the other walkers can still hit ENOENT if the probe is
   deleted between their list and their read (`fixture-cleanup-integrity`, `gate-vacuity`, `fixture-prefix-registry`
   and `release0-proof-coverage`; the last two are Release 0 bound). The window is the instant of deletion, and no CI
   failure from it has been seen. Option A closes it for all of them.

## 8. Owner question

**OQ-K12-P41-CLONE.** May `proof-admission.spec.ts` (Release 0 bound, `k12-self.json`) be edited so that K12-P41
writes its probe into a temporary `git clone --shared` of HEAD (with `node_modules` linked) instead of the real
`apps/server/test`, keeping its title, its three assertions and its meaning (untracked file, NOT-EXACT-HEAD, run
rejected on the leaked rejection)?

Recommended default: **yes**, as a separate small packet that runs `proof:release0` itself (D-265) and removes the
writer-census allowlist entry in the same commit. Until it is ruled, option C plus the census keeps CI deterministic
for the failure observed.
