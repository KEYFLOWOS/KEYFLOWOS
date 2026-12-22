#!/usr/bin/env node
/**
 * AUTO-PROOF-MUTATION — generic negative-control runner.
 *
 * A proof that cannot fail proves nothing. This runner takes a manifest in
 * which each critical claim declares:
 *   - the defect to restore (an exact text substitution), and
 *   - the proof command that MUST fail once the defect is restored.
 *
 * It then verifies, for each entry:
 *   1. the proof passes on the unmutated tree, and
 *   2. the proof fails on the mutated tree.
 * Either half missing means the negative control is vacuous.
 *
 * Isolation: mutations are applied inside a throwaway `git worktree` built
 * from a commit-ish. The working tree, the branch and main are never touched.
 * One worktree serves the whole run (FU-CI-NC-WORKTREE-REUSE, D-274): before
 * each control it is reset to the exact commit and must then be pristine (no
 * change, untracked or ignored file, HEAD at the commit), or that control fails
 * without running. Creating and removing a full worktree per control was 89% of
 * the Windows worker proof's hour.
 *
 * Process ownership and verdicts (V1-FU-PROOF-HARNESS-WIN-EBUSY, RND-L): each proof runs under proof-supervisor.mjs,
 * which ends the proof's whole process tree when it is stopped (and, on POSIX, after it exits), so nothing a proof
 * started holds or writes the worktree once its run is over. Every result carries a verdict: LIVE, VACUOUS (the
 * proof still passes with the defect, the defect cannot be restored, or the proof fails on the clean tree by itself)
 * or HARNESS (the worktree could not be made or reset, or the proof was stopped on the clean tree). Only LIVE passes.
 * A temp dir that cannot be deleted (EBUSY on Windows) is retried with back-off and, if it stays, reported as a
 * harness warning naming it: it never decides a verdict.
 *
 * Usage:
 *   node scripts/agent-control/proof-mutation.mjs --manifest <path> [--ref HEAD] [--json]
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './lib/yaml.mjs';

function arg(name, fallback = null) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function run(cmd, args, options = {}) {
  return spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options });
}

/** Variables that tell git which repository, index or tree to use: the runner's own git calls never inherit them. */
const GIT_LOCATION_VARS = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES',
  'GIT_NAMESPACE',
];
const gitEnv = () => {
  const env = { ...process.env };
  for (const name of GIT_LOCATION_VARS) delete env[name];
  return env;
};

/** git in `cwd`, discovering the repository from there. */
function git(cwd, ...args) {
  return run('git', args, { cwd, env: gitEnv() });
}

/** git pinned to one worktree: never discovered through its `.git` file, which a proof may have rewritten. */
function pinned(worktree, ...args) {
  // No filesystem monitor: the reset's view of the tree must be git's own, never a monitor's token (review I2).
  return run('git', ['-c', 'core.fsmonitor=false', `--git-dir=${worktree.gitDir}`, `--work-tree=${worktree.dir}`, ...args], { cwd: worktree.dir, env: gitEnv() });
}

const samePath = (a, b) => {
  try {
    return fs.realpathSync.native(a) === fs.realpathSync.native(b);
  } catch {
    return false;
  }
};

const SUPERVISOR = fileURLToPath(new URL('./proof-supervisor.mjs', import.meta.url));
/** How long past its own timeout a proof's supervisor may take to end the tree before the runner stops it too. */
const SUPERVISOR_BACKSTOP_MS = 120_000;
/** Largest timeout_ms whose backstop still fits Node's 32-bit signed timer limit without overflowing. */
export const MAX_TIMEOUT_MS = 2_147_483_647 - SUPERVISOR_BACKSTOP_MS;

/**
 * A proof, run in its worktree under proof-supervisor.mjs, which owns its process tree: when the proof is stopped,
 * every process it started is ended before this returns (spawnSync's own timeout ends only the shell, RND-L). It
 * inherits no git location variable: git in the proof finds the worktree. Returns { status, stdout, stderr, stopped },
 * `stopped` null for a proof that ran to its end, else { reason: 'timeout' | 'signal' | 'error' | 'supervisor', ... }.
 */
export function runProof(command, cwd, timeout, options = {}) {
  const limit = timeout || 900_000;
  const nonce = `KF-PROOF-SUPERVISOR-${randomBytes(16).toString('hex')}`;
  const supervisor = options.supervisor || SUPERVISOR;
  // The job goes over stdin, never the environment the proof inherits.
  const run = spawnSync(process.execPath, [supervisor], {
    cwd,
    env: gitEnv(),
    input: JSON.stringify({ command, timeout: limit, nonce }),
    encoding: 'utf8',
    timeout: limit + SUPERVISOR_BACKSTOP_MS,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  let stderr = run.stderr || '';
  let stopped = null;
  let proofExited = false;
  const stoppedMarker = `${nonce} STOPPED `;
  const stoppedAt = stderr.lastIndexOf(`\n${stoppedMarker}`);
  // The supervisor exits 1 whenever it writes the marker; with any other status the line is not its own.
  if (stoppedAt >= 0 && run.status === 1) {
    const end = stderr.indexOf('\n', stoppedAt + 1);
    const line = stderr.slice(stoppedAt + 1, end < 0 ? undefined : end);
    try {
      stopped = JSON.parse(line.slice(stoppedMarker.length));
    } catch {
      stopped = { reason: 'signal', signal: 'unknown' };
    }
    stderr = stderr.slice(0, stoppedAt) + (end < 0 ? '' : stderr.slice(end + 1));
  } else if (typeof run.status === 'number' && !run.error && !run.signal) {
    // A proof that ran to its end is confirmed by the supervisor's EXITED <status> line; without it, the supervisor
    // itself failed (e.g. exit 2 on invalid stdin, uncaught exception, or missing script) — never a proof verdict.
    const exitedLine = `\n${nonce} EXITED ${run.status}`;
    const exitedAt = stderr.lastIndexOf(exitedLine);
    if (exitedAt >= 0) {
      const afterMarker = exitedAt + exitedLine.length;
      if (afterMarker === stderr.length || stderr[afterMarker] === '\n') {
        proofExited = true;
        stderr = stderr.slice(0, exitedAt) + (afterMarker < stderr.length ? stderr.slice(afterMarker + 1) : '');
      }
    }
  }
  if (!stopped && (!proofExited || run.error || run.signal)) {
    stopped = {
      reason: 'supervisor',
      code: run.error?.code || null,
      signal: run.signal || null,
      status: run.status ?? null,
    };
  }
  return { status: run.status, stdout: run.stdout || '', stderr, stopped };
}

/** What stopped a proof, in words. */
function describeStop(stopped) {
  if (stopped.reason === 'timeout') return `timed out after ${stopped.timeout_ms} ms (its process tree was ended)`;
  if (stopped.reason === 'signal') return `was ended by ${stopped.signal}`;
  if (stopped.reason === 'error') return `could not be started (${stopped.code || stopped.message})`;
  const detail = stopped.code || stopped.signal || (stopped.status !== null && stopped.status !== undefined ? `exit ${stopped.status}` : 'unknown');
  return `did not finish: its supervisor was stopped (${detail})`;
}

/** Errors a delete can meet while another process still holds the path (Windows) and that are worth a retry. */
const TRANSIENT_DELETE_ERRORS = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES', 'EMFILE', 'ENFILE']);
/**
 * The waits before each retry of a delete: doubling, 6.2 s in all. Each attempt also runs rmSync's own retries (3, at
 * 100/200/300 ms), so a path that stays stuck costs about 10 s before it is reported.
 */
const DELETE_WAITS_MS = [200, 400, 800, 1600, 3200];
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/**
 * Deletes `dir` (recursively; absent is fine), retrying a transient error with back-off. `rm` and `sleep` are seams for
 * tests. Returns { ok: true, attempts } or { ok: false, attempts, code, detail } with the directory named in `detail`.
 */
export function removeDir(dir, { rm = fs.rmSync, sleep = sleepSync, waits = DELETE_WAITS_MS } = {}) {
  for (let attempts = 1; ; attempts += 1) {
    try {
      rm(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      return { ok: true, attempts };
    } catch (error) {
      const code = error?.code || null;
      if (!TRANSIENT_DELETE_ERRORS.has(code) || attempts > waits.length) {
        return { ok: false, attempts, code, detail: `could not delete ${dir} (${attempts} attempt${attempts === 1 ? '' : 's'}): ${error?.message || error}` };
      }
      sleep(waits[attempts - 1]);
    }
  }
}

export function applyMutation(root, mutation) {
  const file = path.join(root, mutation.file);
  if (!fs.existsSync(file)) return { ok: false, reason: `file not found: ${mutation.file}` };
  const before = fs.readFileSync(file, 'utf8');

  // The worktree is a fresh checkout, so on Windows git rewrites LF to CRLF.
  // A multi-line `find` written with LF would then never match and the control
  // would report VACUOUS for a bookkeeping reason rather than a real one.
  // Match the file's own convention instead of assuming either.
  const fileUsesCrlf = before.includes('\r\n');
  const toFileEol = (text) => {
    const lf = String(text).replace(/\r\n/g, '\n');
    return fileUsesCrlf ? lf.replace(/\n/g, '\r\n') : lf;
  };
  mutation = { ...mutation, find: toFileEol(mutation.find), replace: toFileEol(mutation.replace) };

  const occurrences = before.split(mutation.find).length - 1;
  if (occurrences === 0) return { ok: false, reason: `mutation target not found in ${mutation.file}` };
  if (occurrences > 1 && !mutation.replace_all) {
    return { ok: false, reason: `mutation target occurs ${occurrences} times in ${mutation.file}; refusing an ambiguous edit` };
  }
  const after = mutation.replace_all
    ? before.split(mutation.find).join(mutation.replace)
    : before.replace(mutation.find, mutation.replace);
  if (after === before) return { ok: false, reason: 'mutation produced no change' };
  fs.writeFileSync(file, after, 'utf8');
  return { ok: true, occurrences };
}

/**
 * Every file in a worktree's own git dir (HEAD, ORIG_HEAD, commondir, gitdir, logs/HEAD, and anything a proof adds:
 * config.worktree, refs/worktree/*, BISECT_*, a lock, a rebase), each with a hash of its content; the index is left
 * out (the runner restores it). Two worktrees in the same state have the same string.
 */
function gitDirState(gitDir) {
  const entries = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(gitDir, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      const full = path.join(gitDir, name);
      if (entry.isDirectory()) {
        // An empty directory counts too: git reads a bare rebase-merge/ as a rebase in progress (review A2).
        entries.push(`${name}/`);
        walk(name);
      } else if (entry.isSymbolicLink()) entries.push(`${name} -> ${fs.readlinkSync(full)}`);
      else if (name !== 'index') entries.push(`${name} ${createHash('sha256').update(fs.readFileSync(full)).digest('hex')}`);
    }
  };
  walk('');
  return entries.sort().join('\n');
}

const hashOf = (file) => (fs.existsSync(file) && fs.statSync(file).isFile() ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : 'absent');

/** Every file under `dir` (none if it is absent), each with a hash of its content. */
function filesState(dir) {
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return 'absent';
  const entries = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(name);
      else entries.push(`${name} ${hashOf(path.join(dir, name))}`);
    }
  };
  walk('');
  return entries.sort().join(',');
}

/**
 * Everything outside the worktree that decides how a checkout is written, as git in this worktree reads it: the
 * effective config at every scope with its origin (repository, global, XDG, system and included files: core.autocrlf,
 * filters, core.attributesFile, core.hooksPath), the repository's info/attributes and info/exclude, the global and
 * system attributes files, and the hooks (main's fresh `worktree add` per control ran post-checkout). A proof may
 * change any of them; main's next fresh worktree was then checked out under the new ones, so a change means a new
 * worktree (reviews PM-22, A1).
 */
function sharedState(worktree) {
  const config = pinned(worktree, 'config', '--list', '--show-origin', '--show-scope', '-z');
  const varOf = (name) => {
    const got = pinned(worktree, 'var', name);
    return got.status === 0 ? got.stdout.trim() : '';
  };
  const hooks = pinned(worktree, 'rev-parse', '--path-format=absolute', '--git-path', 'hooks');
  return [
    `config ${createHash('sha256').update(config.status === 0 ? config.stdout : `unreadable ${config.stderr}`).digest('hex')}`,
    `info/attributes ${hashOf(path.join(worktree.commonDir, 'info', 'attributes'))}`,
    `info/exclude ${hashOf(path.join(worktree.commonDir, 'info', 'exclude'))}`,
    `attributes (global) ${hashOf(varOf('GIT_ATTR_GLOBAL'))}`,
    `attributes (system) ${hashOf(varOf('GIT_ATTR_SYSTEM'))}`,
    `hooks ${hooks.status === 0 ? filesState(hooks.stdout.trim()) : 'unreadable'}`,
  ].join('\n');
}

/**
 * Every path in the worktree but `.git`, with its type and mode (and a file's link count): what a fresh checkout makes.
 * `read-tree` rewrites a file whose stat changed, but never a directory's mode nor a mode git does not track (a
 * read-only file on Windows), so these are compared after the reset (review A3).
 */
function treeState(dir) {
  const entries = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (name === '.git') continue;
      const st = fs.lstatSync(path.join(dir, name));
      const kind = st.isDirectory() ? 'd' : st.isSymbolicLink() ? 'l' : 'f';
      entries.push(`${kind} ${(st.mode & 0o7777).toString(8)} ${kind === 'f' ? st.nlink : ''} ${name}`);
      if (kind === 'd') walk(name);
    }
  };
  walk('');
  return entries.sort().join('\n');
}

/** The worktree's own `.git` file, as `worktree add` wrote it (review A4); null if it cannot be read. */
function dotGitOf(dir) {
  try {
    return fs.readFileSync(path.join(dir, '.git'), 'utf8');
  } catch {
    return null;
  }
}

/**
 * Resets a worktree the runner made (addWorktree's record: { dir, gitDir, commonDir, state, shared, index, indexSecond })
 * to exactly `commit` (a full
 * commit id, resolved once by the caller) and checks it is what a fresh worktree at that commit is. Returns
 * { ok: true } or { ok: false, detail }; on { ok: false } the caller makes a new worktree.
 *
 * What a fresh worktree is, and how each part is held:
 *  - git in the directory finds this worktree's own git dir (a proof may rewrite `.git` to point anywhere, the main
 *    repository included): checked by discovery, as the proof will see it;
 *  - its git dir holds what it held when the worktree was made (HEAD detached at the commit, no per-worktree config,
 *    ref, bisect, lock or rebase): compared with the record; any difference is not pristine. The runner never writes
 *    a ref: an attached HEAD a proof made can never move a branch;
 *  - the repository's config and info/attributes, info/exclude are as they were (else a new worktree, checked out
 *    under the new ones, as main's fresh worktree per control was);
 *  - every tracked file as committed, written as this checkout writes it (core.autocrlf included): the index made
 *    with the worktree is put back, with its own mtime second, then `read-tree -u --reset` rewrites every file whose
 *    stat differs from it; a file a proof rewrote and staged is rewritten from its blob, and no skip-worktree or
 *    assume-unchanged flag and no sparse checkout survive. Keeping the index's mtime keeps git re-reading the
 *    entries checked out in that second ("racy" entries), so a same-size rewrite in that second is caught too;
 *  - no untracked or ignored file: `clean -ffdx`, then `status --porcelain --ignored` must be empty.
 * Every git call that changes anything is pinned to the recorded git dir and the directory, and nothing here writes
 * the repository's config or any ref.
 *
 * Known limits, each failing closed or outside what any manifest proof does:
 *  - a file is rewritten when its stat (size, mtime, inode) differs from the fresh index; a proof that rewrites a
 *    tracked file and then forges its stat back is not seen (main's fresh worktree per control was);
 *  - a checkout that does not round-trip (a smudge filter with no matching clean) may be reported not pristine where a
 *    fresh worktree would have run the proof: the control fails, it is never run on a wrong tree;
 *  - on Windows, a process a proof starts and leaves running after the proof itself exits normally can still write
 *    into the next control's tree (on POSIX the supervisor ends the proof's process group after it exits); a proof
 *    that is stopped (timeout, signal) has its whole tree ended by the supervisor, and the next control also gets a
 *    new worktree (runManifest). No proof in negative-controls.yaml starts a detached process;
 *  - on a case-insensitive filesystem (Windows), a case-only rename of a tracked file keeps its stat, so the reset
 *    keeps the new spelling; no manifest proof renames a file;
 *  - an untracked .gitattributes a proof leaves is applied to the files read-tree rewrites (clean runs after it): the
 *    rewrite then shows modified and the reset reports not pristine, except in a write that straddles a second;
 *    no manifest proof writes a .gitattributes;
 *  - the global and system attributes files are watched through `git var GIT_ATTR_GLOBAL` / `GIT_ATTR_SYSTEM`, which
 *    need git 2.42 or later (windows-latest has it); older git leaves them unwatched;
 *  - the worktree root's own mode is not compared (its children are); no manifest proof changes modes;
 *  - removeWorktree's fallback finds the runner's own record by the directory's name; a record git named with a
 *    suffix (a clash with a stale one) is left behind, never another worktree's removed.
 */
export function resetToPristine(worktree, commit) {
  if (
    !worktree || !worktree.dir || !worktree.gitDir || !worktree.commonDir || worktree.state === undefined || worktree.shared === undefined
    || worktree.tree === undefined || worktree.dotGit === undefined || !worktree.index || worktree.indexSecond === undefined
  ) {
    return { ok: false, detail: 'not a worktree the runner made' };
  }
  // 1. The directory must still be this worktree (read only, by discovery, as the proof will see it).
  const gitDir = git(worktree.dir, 'rev-parse', '--absolute-git-dir');
  const top = git(worktree.dir, 'rev-parse', '--show-toplevel');
  if (gitDir.status !== 0 || top.status !== 0 || !samePath(gitDir.stdout.trim(), worktree.gitDir) || !samePath(top.stdout.trim(), worktree.dir)) {
    return { ok: false, detail: `the worktree's .git no longer leads to its own git dir (${(gitDir.stdout || gitDir.stderr).trim()})` };
  }
  if (dotGitOf(worktree.dir) !== worktree.dotGit) return { ok: false, detail: "the worktree's .git file differs from the one git wrote" };
  // 2. Its git dir is as it was made.
  let state;
  try {
    state = gitDirState(worktree.gitDir);
  } catch (error) {
    return { ok: false, detail: `cannot read the worktree's git dir: ${error.message}` };
  }
  if (state !== worktree.state) {
    const made = new Set(worktree.state.split('\n'));
    const changed = state.split('\n').filter((line) => !made.has(line)).map((line) => line.split(' ')[0]);
    return { ok: false, detail: `the worktree's git dir differs from a fresh one: ${changed.slice(0, 5).join(', ') || 'entries removed'}` };
  }
  let shared;
  try {
    shared = sharedState(worktree);
  } catch (error) {
    return { ok: false, detail: `cannot read the repository's config: ${error.message}` };
  }
  if (shared !== worktree.shared) return { ok: false, detail: 'the git config, attributes or hooks changed since the worktree was made' };
  const target = pinned(worktree, 'rev-parse', '--verify', '--quiet', `${commit}^{commit}`);
  if (target.status !== 0) return { ok: false, detail: `cannot resolve ${commit}` };
  const resolved = target.stdout.trim();
  const sparse = pinned(worktree, 'config', '--bool', 'core.sparseCheckout');
  if (sparse.stdout.trim() === 'true') return { ok: false, detail: 'sparse checkout is on' };
  // 3. The fresh index back, then the tree from it: neither moves HEAD nor writes a ref.
  try {
    const index = path.join(worktree.gitDir, 'index');
    fs.writeFileSync(index, worktree.index);
    fs.utimesSync(index, worktree.indexSecond, worktree.indexSecond);
  } catch (error) {
    return { ok: false, detail: `cannot restore the index: ${error.message}` };
  }
  const reset = pinned(worktree, 'read-tree', '-u', '--reset', resolved);
  if (reset.status !== 0) return { ok: false, detail: `git read-tree failed: ${reset.stderr.trim()}` };
  const clean = pinned(worktree, 'clean', '-q', '-ffdx');
  if (clean.status !== 0) return { ok: false, detail: `git clean failed: ${clean.stderr.trim()}` };
  // 4. Check the result.
  const status = pinned(worktree, 'status', '--porcelain', '--ignored', '--untracked-files=all');
  if (status.status !== 0 || status.stdout.trim() !== '') {
    return { ok: false, detail: `not pristine after reset: ${(status.stdout || status.stderr).trim().slice(0, 400)}` };
  }
  const listed = pinned(worktree, 'ls-files', '-v', '-z');
  const flagged = listed.status !== 0 ? ['(git ls-files failed)'] : listed.stdout.split('\0').filter((entry) => entry && !entry.startsWith('H '));
  if (flagged.length > 0) return { ok: false, detail: `index not in normal state after reset: ${flagged.slice(0, 5).join(', ')}` };
  const attached = pinned(worktree, 'symbolic-ref', '-q', 'HEAD');
  if (attached.status === 0) return { ok: false, detail: `HEAD is attached to ${attached.stdout.trim()}` };
  const head = pinned(worktree, 'rev-parse', 'HEAD');
  if (head.status !== 0 || head.stdout.trim() !== resolved) return { ok: false, detail: `HEAD is not ${resolved} after reset` };
  let tree;
  try {
    tree = treeState(worktree.dir);
  } catch (error) {
    return { ok: false, detail: `cannot read the worktree: ${error.message}` };
  }
  if (tree !== worktree.tree) return { ok: false, detail: 'a path in the worktree has a type or mode a fresh checkout does not give it' };
  return { ok: true };
}

/**
 * Makes a worktree detached at `commit` and records what a fresh one is: its own git dir (read once, before any proof
 * runs; every later git call is pinned to it), that git dir's files and directories, the config, attributes and hooks
 * a checkout reads, every path's type and mode, the `.git` file, and its index with the second it was written. Returns
 * the record { dir, gitDir, commonDir, state, shared, tree, dotGit, index, indexSecond } or { dir: null, detail }.
 */
export function addWorktree(repoRoot, commit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-proof-'));
  const added = git(repoRoot, 'worktree', 'add', '--detach', dir, commit);
  if (added.status !== 0) {
    // A checkout that failed part way may leave the directory and git's record of it: remove both.
    removeWorktree(repoRoot, dir);
    return { dir: null, detail: added.stderr.trim() };
  }
  const gitDir = git(dir, 'rev-parse', '--absolute-git-dir');
  if (gitDir.status !== 0) {
    removeWorktree(repoRoot, dir);
    return { dir: null, detail: `cannot read the new worktree's git dir: ${gitDir.stderr.trim()}` };
  }
  const record = { dir, gitDir: gitDir.stdout.trim() };
  const commonDir = run('git', [`--git-dir=${record.gitDir}`, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir, env: gitEnv() });
  if (commonDir.status !== 0) {
    removeWorktree(repoRoot, dir);
    return { dir: null, detail: `cannot read the repository's git dir: ${commonDir.stderr.trim()}` };
  }
  record.commonDir = commonDir.stdout.trim();
  try {
    const index = path.join(record.gitDir, 'index');
    record.index = fs.readFileSync(index);
    // The second the index was written, rounded down (from nanoseconds: a float in milliseconds can round up into
    // the next second, review I1): put back with it, git re-reads the entries of that second.
    record.indexSecond = Number(fs.statSync(index, { bigint: true }).mtimeNs / 1_000_000_000n);
    record.state = gitDirState(record.gitDir);
    record.shared = sharedState(record);
    record.tree = treeState(dir);
    record.dotGit = dotGitOf(dir);
    if (record.dotGit === null) throw new Error('no .git file');
  } catch (error) {
    removeWorktree(repoRoot, dir);
    return { dir: null, detail: `cannot record the new worktree: ${error.message}` };
  }
  return record;
}

/**
 * The runner's own record of `dir` in the repository (`<common dir>/worktrees/<name>`), only if that record's `gitdir`
 * file names `dir`'s `.git`: never another worktree's.
 */
function ownAdminDir(repoRoot, dir) {
  const common = git(repoRoot, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  if (common.status !== 0) return null;
  const candidate = path.join(common.stdout.trim(), 'worktrees', path.basename(dir));
  try {
    const named = fs.readFileSync(path.join(candidate, 'gitdir'), 'utf8').trim();
    // Compared by real path: on Windows git writes forward slashes and the temp dir may be an 8.3 short name.
    return path.basename(named) === '.git' && samePath(path.dirname(path.resolve(named)), dir) ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Removes a worktree, locked or not (`--force` twice). One a proof broke (its .git rewritten) cannot be removed by git:
 * its directory is deleted and then its own record in the repository, and nothing else (no repository-wide
 * `git worktree prune`, which would drop other worktrees' records too: review A5). A delete that meets EBUSY, EPERM,
 * ENOTEMPTY, EACCES, EMFILE or ENFILE (Windows, while another process holds a path) is retried with back-off
 * (removeDir, TRANSIENT_DELETE_ERRORS); one that still fails
 * is reported, never thrown, so the run still ends with its summary. `rm` and `options.sleep` are seams for tests.
 * Returns { ok: true } or { ok: false, dir, code, attempts, detail }.
 */
export function removeWorktree(repoRoot, dir, rm = fs.rmSync, options = {}) {
  if (!dir) return { ok: true };
  const removed = git(repoRoot, 'worktree', 'remove', '--force', '--force', dir);
  if (removed.status === 0) return { ok: true };
  const admin = ownAdminDir(repoRoot, dir);
  for (const target of admin ? [dir, admin] : [dir]) {
    const gone = removeDir(target, { rm, sleep: options.sleep });
    if (!gone.ok) return { ok: false, dir: target, code: gone.code, attempts: gone.attempts, detail: gone.detail };
  }
  return { ok: true };
}

/** The label a result is printed with: only a live control is LIVE; a harness event is never VACUOUS. */
export function labelOf(result) {
  if (result?.ok === true) return 'LIVE   ';
  return result?.verdict === 'HARNESS' ? 'HARNESS' : 'VACUOUS';
}

/**
 * Runs every control of `manifest`. Options: repoRoot, ref; and, as seams for tests, rm and sleep (the delete and its
 * back-off wait) and log (where harness warnings are written; stderr by default). Returns
 * { total, live, vacuous (every control not live), harness_errors (controls with verdict HARNESS),
 *   harness_warnings ([{ dir, code, attempts, detail }]: temp dirs that could not be deleted), results }.
 */
export function runManifest(manifest, options = {}) {
  const repoRoot = options.repoRoot || process.cwd();
  const ref = options.ref || 'HEAD';
  const log = options.log || ((line) => process.stderr.write(line));
  const results = [];
  const warnings = [];
  const controls = manifest.negative_controls || [];
  const summarize = () => ({
    total: results.length,
    live: results.filter((r) => r.ok).length,
    vacuous: results.filter((r) => !r.ok).length,
    harness_errors: results.filter((r) => r.verdict === 'HARNESS').length,
    harness_warnings: warnings,
    results,
  });
  if (controls.length === 0) return summarize();

  // A worktree that cannot be deleted is a warning about this machine's temp dir, never a control's verdict: the next
  // control always gets a new one (addWorktree's own mkdtemp).
  const discard = (dir) => {
    const removed = removeWorktree(repoRoot, dir, options.rm, { sleep: options.sleep });
    if (removed.ok) return;
    warnings.push({ dir: removed.dir || dir, code: removed.code || null, attempts: removed.attempts || 1, detail: removed.detail });
    log(`proof-mutation: HARNESS WARNING: ${removed.detail}; a temp dir is left behind, and no verdict depends on it\n`);
  };
  // A tree kill that failed (taskkill on Windows): the supervisor fell back to ending the shell alone, so processes may
  // be left in the worktree. A warning, like a delete that failed; the stopped proof is already HARNESS or stale.
  const killWarning = (entry, run) => {
    if (!run.stopped?.kill_error) return;
    warnings.push({ dir: worktree.dir, code: 'KILL_FAILED', attempts: 1, detail: `${entry.id}: ${run.stopped.kill_error}` });
    log(`proof-mutation: HARNESS WARNING: ${entry.id}: ${run.stopped.kill_error}\n`);
  };

  // The ref is resolved once, in the repository (never inside the worktree, where a proof's own commit would move
  // HEAD): every control starts from this exact commit.
  const resolved = git(repoRoot, 'rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
  const commit = resolved.status === 0 ? resolved.stdout.trim() : null;
  let worktree = commit ? addWorktree(repoRoot, commit) : { dir: null, detail: `cannot resolve ${ref}` };
  if (!worktree.dir) {
    for (const entry of controls) results.push({ id: entry.id, ok: false, verdict: 'HARNESS', stage: 'worktree', detail: `HARNESS: ${worktree.detail}` });
    return summarize();
  }

  // A proof that was stopped has had its process tree ended by its supervisor; the next control still runs in a new
  // worktree at a new path, as a second line.
  let stale = null;

  try {
    for (const entry of controls) {
      let pristine = stale ? { ok: false, detail: stale } : resetToPristine(worktree, commit);
      stale = null;
      if (!pristine.ok) {
        // Whatever the last proof left, the next control gets what the per-control design gave it: a fresh worktree
        // at the commit, checked the same way. Only if that too cannot be made pristine does this control fail.
        discard(worktree.dir);
        worktree = addWorktree(repoRoot, commit);
        pristine = worktree.dir ? resetToPristine(worktree, commit) : { ok: false, detail: worktree.detail };
      }
      if (!pristine.ok) {
        // Never run a control on a tree that is not exactly the commit: its verdict would prove nothing.
        results.push({ id: entry.id, ok: false, verdict: 'HARNESS', stage: 'reset', detail: `HARNESS: ${pristine.detail}` });
        if (!worktree.dir) break;
        continue;
      }

      // 0. The timeout must be a positive integer within Node's 32-bit timer limit (absent: the default). Anything
      // else is the manifest's error, not a verdict, and the proof is not run.
      if (
        entry.timeout_ms !== undefined
        && entry.timeout_ms !== null
        && !(Number.isInteger(entry.timeout_ms) && entry.timeout_ms > 0 && entry.timeout_ms <= MAX_TIMEOUT_MS)
      ) {
        results.push({
          id: entry.id,
          claim: entry.claim || null,
          ok: false,
          verdict: 'HARNESS',
          stage: 'manifest',
          detail: `HARNESS: timeout_ms must be a positive integer <= ${MAX_TIMEOUT_MS} (milliseconds), got ${JSON.stringify(entry.timeout_ms)}; the proof was not run`,
        });
        continue;
      }

      const proofOptions = options.supervisor ? { supervisor: options.supervisor } : undefined;

      // 1. Baseline: the proof must pass before the defect is restored. A proof that was stopped here says nothing
      // about the control: a harness event, not live, and the mutated run is not started.
      const baseline = runProof(entry.proof_command, worktree.dir, entry.timeout_ms, proofOptions);
      killWarning(entry, baseline);
      if (baseline.stopped) {
        stale = `the last proof was stopped (${baseline.stopped.reason})`;
        results.push({
          id: entry.id,
          claim: entry.claim || null,
          ok: false,
          verdict: 'HARNESS',
          stage: 'baseline-stopped',
          baseline_passed: false,
          detail: `HARNESS: the proof ${describeStop(baseline.stopped)} on the clean tree, so this control has no verdict`,
        });
        continue;
      }
      const baselinePassed = baseline.status === 0;

      // 2. Restore the defect.
      const mutated = applyMutation(worktree.dir, entry.mutation);
      if (!mutated.ok) {
        results.push({ id: entry.id, ok: false, verdict: 'VACUOUS', stage: 'mutation', detail: mutated.reason, baseline_passed: baselinePassed });
        continue;
      }

      // 3. The proof must now fail. If it still passes, it never tested the claim. (A proof stopped by timeout/signal
      // here counts as failing, as it always has: RND-L section 7; a supervisor or spawn failure means the proof
      // never ran, so that is HARNESS, never LIVE.)
      const after = runProof(entry.proof_command, worktree.dir, entry.timeout_ms, proofOptions);
      killWarning(entry, after);
      if (after.stopped) stale = `the last proof was stopped (${after.stopped.reason})`;
      if (after.stopped && (after.stopped.reason === 'supervisor' || after.stopped.reason === 'error')) {
        results.push({
          id: entry.id,
          claim: entry.claim || null,
          ok: false,
          verdict: 'HARNESS',
          stage: 'mutated-stopped',
          baseline_passed: baselinePassed,
          detail: `HARNESS: the proof ${describeStop(after.stopped)} on the mutated tree, so this control has no verdict`,
        });
        continue;
      }
      const failedAsRequired = after.status !== 0;

      const ok = baselinePassed && failedAsRequired;
      results.push({
        id: entry.id,
        claim: entry.claim || null,
        ok,
        verdict: ok ? 'LIVE' : 'VACUOUS',
        baseline_passed: baselinePassed,
        failed_when_defect_restored: failedAsRequired,
        detail: baselinePassed
          ? failedAsRequired
            ? 'negative control is live'
            : 'VACUOUS: proof still passes with the defect restored'
          : 'proof does not pass on the clean tree',
      });
    }
  } finally {
    discard(worktree.dir);
  }

  // Controls never reached (the worktree could not be recreated) are reported, never silently dropped.
  for (const entry of controls.slice(results.length)) results.push({ id: entry.id, ok: false, verdict: 'HARNESS', stage: 'worktree', detail: 'HARNESS: no worktree' });

  return summarize();
}

const invokedDirectly = process.argv[1] && process.argv[1].endsWith('proof-mutation.mjs');
if (invokedDirectly) {
  const manifestPath = arg('--manifest', 'scripts/agent-control/negative-controls.yaml');
  if (!fs.existsSync(manifestPath)) {
    process.stderr.write(`manifest not found: ${manifestPath}\n`);
    process.exit(2);
  }
  const manifest = parseYaml(fs.readFileSync(manifestPath, 'utf8'));
  const summary = runManifest(manifest, { repoRoot: process.cwd(), ref: arg('--ref', 'HEAD') });

  if (process.argv.includes('--json')) {
    process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  } else {
    for (const r of summary.results) {
      process.stdout.write(`${labelOf(r)}  ${r.id}  ${r.detail}\n`);
    }
    process.stdout.write(`\n${summary.live}/${summary.total} negative controls are live\n`);
    if (summary.harness_errors) process.stdout.write(`${summary.harness_errors} control(s) have no verdict (HARNESS): not live\n`);
    if (summary.harness_warnings.length) process.stdout.write(`${summary.harness_warnings.length} temp dir(s) could not be deleted (HARNESS WARNING, see stderr); no verdict depends on them\n`);
  }
  process.exit(summary.vacuous === 0 ? 0 : 1);
}

export default { runManifest, applyMutation, labelOf };
