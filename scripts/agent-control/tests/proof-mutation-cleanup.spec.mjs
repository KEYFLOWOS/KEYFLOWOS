/**
 * V1-FU-PROOF-HARNESS-WIN-EBUSY (RND-L, D-398): a stopped proof and a temp dir that cannot be deleted never decide a
 * negative control's verdict.
 *
 * On windows-latest a worker proof ran into its 300 s timeout. spawnSync killed the shell and nothing else, so the
 * proof's two node processes kept the temp worktree as their working directory: the next delete failed with EBUSY
 * ("could not delete ...kf-proof-XXXX"), and the stopped baseline was printed "VACUOUS ... proof does not pass on the
 * clean tree" (PR #412 shard 1, PR #413 shard 3). This container is Linux, where a process's working directory can be
 * deleted, so the Windows EBUSY is simulated through the injected `rm`; the real tree kill is proven by these same
 * specs on windows-latest (the "Windows proof suites" leg runs scripts/agent-control/tests/*.spec.mjs).
 *
 *   PMC-00  fixture  the corrupt mode really breaks a worktree's .git on this platform (on windows-latest it did not:
 *                its .git is hidden, so writeFileSync failed with EPERM, the baseline failed and PMC-04/05 saw VACUOUS)
 *   PMC-01  RED  a proof that times out on the clean tree with a child holding the worktree: when runManifest returns
 *                the child is dead, the control is HARNESS at stage 'baseline-stopped', not live, and its mutated run
 *                never started
 *   PMC-02  RED  the CLI prints that control HARNESS, never VACUOUS, and exits 1
 *   PMC-03  RED  removeWorktree retries a transient EBUSY, EPERM or ENOTEMPTY with growing waits, and succeeds; an
 *                error that is not transient is not retried, and the failure names the directory
 *   PMC-04  RED  runManifest with a delete that is busy twice: every verdict is right and there is no warning
 *   PMC-05  RED  a delete that stays busy: every verdict is still right (LIVE stays LIVE, VACUOUS stays VACUOUS), the
 *                stuck directory is a harness warning naming it, no result names it, and the next control ran in a
 *                new directory
 *   PMC-06  RED  a worktree that cannot be made: every control is HARNESS, never VACUOUS, and still not live
 *   PMC-07  RED  (POSIX) a background process a proof leaves after exiting is ended before the next control
 *
 * Correctness review of 55e9c2e8c (finding 1, blocking): on windows-latest these specs are the proof that the
 * worktree is really deleted once the tree is ended, so PMC-01 and PMC-02 also require no harness warning and no
 * "could not be deleted" line, and PMC-01 allows the tree no grace beyond 250 ms after the run returns (finding 7).
 *   PMC-08  RED  a timeout_ms that is not a positive integer is a HARNESS error for that control, and its proof never
 *                runs (it threw ERR_OUT_OF_RANGE for the whole run: gates review finding 4)
 *   PMC-09  RED  (Linux) a proof that reads the supervisor's environment and prints its STOPPED line, then exits 0,
 *                is not reported stopped (correctness finding 2, gates finding 1)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as runner from '../proof-mutation.mjs';
import { killTree, endTreeWithFallback } from '../proof-supervisor.mjs';

const RUNNER = fileURLToPath(new URL('../proof-mutation.mjs', import.meta.url));

/** Every throwaway directory a test made, and every process a fixture proof started: cleared when the file is done. */
const made = [];
const pidDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-pids-'));
made.push(pidDir);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch (error) {
    return error.code === 'EPERM';
  }
  // A zombie has ended (its working directory and handles are released); only its exit status waits for the reaper.
  if (process.platform === 'linux') {
    try {
      return fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').pop().split(' ')[0] !== 'Z';
    } catch {
      return false;
    }
  }
  return true;
};
const recordedPids = (prefix) =>
  fs.readdirSync(pidDir).filter((f) => f.startsWith(prefix)).map((f) => Number(fs.readFileSync(path.join(pidDir, f), 'utf8'))).filter(Boolean);
process.on('exit', () => {
  for (const pid of recordedPids('')) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      // already gone
    }
  }
  for (const dir of made) {
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // under the temp dir
    }
  }
});

/** Waits up to `ms` for every pid to be gone; returns the ones still alive. */
function survivors(pids, ms = 3000) {
  const end = Date.now() + ms;
  let left = pids.filter(alive);
  while (left.length && Date.now() < end) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    left = left.filter(alive);
  }
  return left;
}

const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

/**
 * A throwaway repository: claim.txt holds "good"; `node proof.mjs [mode]` passes only while the claim is good, and
 * logs "<mode> <cwd>" to KF_PMC_LOG. Modes:
 *   hold     start a child that keeps the worktree as its working directory, then never exit (a hung node --test)
 *   leave    start a child that outlives the proof, then exit as usual
 *   corrupt  break the worktree's .git after judging, so the runner must delete the worktree itself. Git for Windows
 *            creates a worktree's .git file hidden (core.hideDotFiles), and Windows refuses to open an existing
 *            hidden file for CREATE_ALWAYS, so fs.writeFileSync('.git') fails there with EPERM: the file is rewritten
 *            in place ('r+', truncate) instead, and the proof exits 3 if .git did not change (PMC-00)
 */
function fixtureRepo() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-fixture-'));
  made.push(dir);
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 'fixture@example.test');
  git(dir, 'config', 'user.name', 'Fixture');
  git(dir, 'config', 'core.autocrlf', 'false');
  fs.writeFileSync(path.join(dir, 'claim.txt'), 'good\n');
  fs.writeFileSync(
    path.join(dir, 'proof.mjs'),
    [
      "import fs from 'node:fs';",
      "import path from 'node:path';",
      "import { spawn } from 'node:child_process';",
      "const mode = process.argv[2] || 'plain';",
      "if (process.env.KF_PMC_LOG) fs.appendFileSync(process.env.KF_PMC_LOG, mode + ' ' + process.cwd() + '\\n');",
      "const child = (tag) => spawn(process.execPath, ['-e', \"require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000);\", path.join(process.env.KF_PMC_PIDS, tag + '-' + process.pid)], { stdio: 'ignore' });",
      "const ok = fs.readFileSync('claim.txt', 'utf8').includes('good');",
      "if (mode === 'hold') {",
      "  child('hold');",
      "  setInterval(() => {}, 1000);",
      "} else {",
      "  if (mode === 'leave') {",
      "    const c = child('leave');",
      "    c.unref();",
      "    const end = Date.now() + 5000;",
      "    while (!fs.readdirSync(process.env.KF_PMC_PIDS).some((f) => f === 'leave-' + process.pid) && Date.now() < end) {}",
      "  }",
      "  if (mode === 'corrupt') {",
      "    const fd = fs.openSync('.git', 'r+');",
      "    fs.ftruncateSync(fd, 0);",
      "    fs.writeSync(fd, 'gitdir: /nonexistent/broken\\n', 0);",
      "    fs.closeSync(fd);",
      "    if (!fs.readFileSync('.git', 'utf8').includes('/nonexistent/broken')) process.exit(3);",
      "  }",
      "  process.exit(ok ? 0 : 1);",
      "}",
      '',
    ].join('\n'),
  );
  git(dir, 'add', '-A');
  git(dir, 'commit', '-qm', 'fixture');
  return { dir, ref: git(dir, 'rev-parse', 'HEAD') };
}

const control = (id, mode = '', extra = {}) => ({
  id,
  claim: `claim ${id}`,
  proof_command: `node proof.mjs ${mode}`.trim(),
  mutation: { file: 'claim.txt', find: 'good', replace: 'bad' },
  ...extra,
});

function withEnv(vars, fn) {
  const before = {};
  for (const [k, v] of Object.entries(vars)) {
    before[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(before)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

/** A fresh log file outside every repository, and its parsed lines ([mode, cwd]). */
function newLog() {
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-log-'));
  made.push(logDir);
  const file = path.join(logDir, 'runs.txt');
  const lines = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]) : []);
  return { file, lines };
}

const busyError = (code, target) => Object.assign(new Error(`${code}: resource busy or locked, rmdir '${target}'`), { code });

test('PMC-00 fixture: on this platform the corrupt mode really breaks a worktree\'s .git and exits 0 on the clean tree', () => {
  const { dir, ref } = fixtureRepo();
  const wtParent = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-wt-'));
  made.push(wtParent);
  const wt = path.join(wtParent, 'wt');
  git(dir, 'worktree', 'add', '-q', '--detach', wt, ref);
  const before = fs.readFileSync(path.join(wt, '.git'), 'utf8');
  const r = spawnSync(process.execPath, ['proof.mjs', 'corrupt'], { cwd: wt, encoding: 'utf8', env: { ...process.env, KF_PMC_LOG: '', KF_PMC_PIDS: pidDir } });
  assert.equal(r.status, 0, `the corrupt proof passes on the clean tree: ${r.stdout}${r.stderr}`);
  const after = fs.readFileSync(path.join(wt, '.git'), 'utf8');
  assert.notEqual(after, before);
  assert.equal(after, 'gitdir: /nonexistent/broken\n');
});

test('PMC-01 RED: a proof stopped on the clean tree is a harness event, its process tree is gone, and its mutated run never starts', () => {
  const { dir, ref } = fixtureRepo();
  const log = newLog();
  const warned = [];
  const summary = withEnv({ KF_PMC_LOG: log.file, KF_PMC_PIDS: pidDir }, () =>
    runner.runManifest({ negative_controls: [control('hold', 'hold', { timeout_ms: 3000 })] }, { repoRoot: dir, ref, log: (line) => warned.push(line) }),
  );
  const [only] = summary.results;
  const held = recordedPids('hold-');
  assert.ok(held.length >= 1, 'the fixture proof started its child');
  assert.deepEqual(survivors(held, 250), [], 'every process the stopped proof started is gone when the run returns');
  // The Windows proof of the fix: with the tree ended, the worktree is deleted (no EBUSY, so no warning).
  assert.deepEqual(summary.harness_warnings, [], 'the stopped proof\'s worktree was deleted');
  assert.deepEqual(warned, [], 'no harness warning was written');
  assert.equal(only.ok, false, JSON.stringify(only));
  assert.equal(only.verdict, 'HARNESS', JSON.stringify(only));
  assert.equal(only.stage, 'baseline-stopped', JSON.stringify(only));
  assert.match(only.detail, /timed out after 3000 ms/);
  assert.doesNotMatch(only.detail, /VACUOUS|does not pass on the clean tree/);
  assert.equal(summary.live, 0, 'a stopped proof is never live');
  assert.deepEqual(log.lines().map(([mode]) => mode), ['hold'], 'the mutated run did not start beside a stopped proof');
});

test('PMC-02 RED: the CLI prints a stopped proof as HARNESS, never VACUOUS, and exits 1', () => {
  const { dir, ref } = fixtureRepo();
  const manifestDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-manifest-'));
  made.push(manifestDir);
  const manifest = path.join(manifestDir, 'manifest.yaml');
  fs.writeFileSync(manifest, [
    'version: 1',
    'negative_controls:',
    '  - id: NC-PMC-HOLD',
    '    mutation:',
    '      file: claim.txt',
    '      find: good',
    '      replace: bad',
    '    proof_command: node proof.mjs hold',
    '    timeout_ms: 3000',
    '',
  ].join('\n'));
  const r = spawnSync(process.execPath, [RUNNER, '--manifest', manifest, '--ref', ref], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, KF_PMC_PIDS: pidDir, KF_PMC_LOG: '' },
    timeout: 120_000,
  });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^HARNESS\s+NC-PMC-HOLD\s+.*timed out/m, r.stdout);
  assert.doesNotMatch(r.stdout, /VACUOUS/, r.stdout);
  assert.match(r.stdout, /0\/1 negative controls are live/);
  assert.doesNotMatch(r.stdout + r.stderr, /could not be deleted|could not delete|HARNESS WARNING/, r.stdout + r.stderr);
});

for (const code of ['EBUSY', 'EPERM', 'ENOTEMPTY']) {
  test(`PMC-03 RED: removeWorktree retries a transient ${code} with growing waits and then deletes the directory`, () => {
    const { dir } = fixtureRepo();
    // Not a worktree git knows, so `git worktree remove` fails and the runner deletes the directory itself.
    const stuck = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-stuck-'));
    made.push(stuck);
    fs.writeFileSync(path.join(stuck, 'f.txt'), 'x');
    let calls = 0;
    const rm = (target, options) => {
      calls += 1;
      if (calls <= 2) throw busyError(code, target);
      fs.rmSync(target, options);
    };
    const waits = [];
    const outcome = runner.removeWorktree(dir, stuck, rm, { sleep: (ms) => waits.push(ms) });
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    assert.equal(calls, 3, 'two failures, then the delete that works');
    assert.equal(waits.length, 2, `a wait before each retry: ${waits}`);
    assert.ok(waits[0] > 0 && waits[1] > waits[0], `the waits grow: ${waits}`);
    assert.equal(fs.existsSync(stuck), false, 'the directory is gone');
  });
}

test('PMC-03 RED: an error that is not transient is not retried, and the failure names the directory and the code', () => {
  const { dir } = fixtureRepo();
  const stuck = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-stuck-'));
  made.push(stuck);
  let calls = 0;
  const waits = [];
  const outcome = runner.removeWorktree(dir, stuck, (target) => {
    calls += 1;
    throw busyError('EINVAL', target);
  }, { sleep: (ms) => waits.push(ms) });
  assert.equal(outcome.ok, false);
  assert.equal(calls, 1);
  assert.deepEqual(waits, []);
  assert.equal(outcome.code, 'EINVAL');
  assert.ok(outcome.detail.includes(stuck), outcome.detail);
});

/** An `rm` that fails with EBUSY `times` times for each path (Infinity: always), then deletes for real. */
function busyRm(times) {
  const seen = new Map();
  const failures = [];
  const rm = (target, options) => {
    const n = (seen.get(target) || 0) + 1;
    seen.set(target, n);
    if (n <= times) {
      failures.push(target);
      throw busyError('EBUSY', target);
    }
    fs.rmSync(target, options);
  };
  return { rm, failures };
}

test('PMC-04 RED: a delete that is busy for a moment is retried, and every verdict is right with no warning', () => {
  const { dir, ref } = fixtureRepo();
  const log = newLog();
  const busy = busyRm(2);
  const warnings = [];
  const summary = withEnv({ KF_PMC_LOG: log.file, KF_PMC_PIDS: pidDir }, () =>
    runner.runManifest(
      { negative_controls: [control('corrupt', 'corrupt'), control('second'), control('third')] },
      { repoRoot: dir, ref, rm: busy.rm, sleep: () => {}, log: (line) => warnings.push(line) },
    ),
  );
  assert.ok(busy.failures.length >= 2, `the busy delete was reached (the broken worktree is deleted by the runner): ${JSON.stringify(summary.results)}`);
  assert.deepEqual(summary.results.map((r) => [r.id, r.verdict, r.ok]), [['corrupt', 'LIVE', true], ['second', 'LIVE', true], ['third', 'LIVE', true]]);
  assert.deepEqual(summary.harness_warnings, []);
  assert.deepEqual(warnings, []);
});

test('PMC-05 RED: a delete that stays busy is a harness warning naming the directory, and changes no verdict', () => {
  const { dir, ref } = fixtureRepo();
  const log = newLog();
  const busy = busyRm(Infinity);
  const lines = [];
  const vacuous = control('vacuous', '', { proof_command: 'node -e "process.exit(0)"' });
  const summary = withEnv({ KF_PMC_LOG: log.file, KF_PMC_PIDS: pidDir }, () =>
    runner.runManifest(
      { negative_controls: [control('corrupt', 'corrupt'), control('second'), vacuous] },
      { repoRoot: dir, ref, rm: busy.rm, sleep: () => {}, log: (line) => lines.push(line) },
    ),
  );
  for (const stuck of new Set(busy.failures)) made.push(stuck);
  assert.deepEqual(summary.results.map((r) => [r.id, r.verdict, r.ok]), [['corrupt', 'LIVE', true], ['second', 'LIVE', true], ['vacuous', 'VACUOUS', false]], JSON.stringify(summary.results));
  assert.equal(summary.live, 2);
  assert.equal(summary.vacuous, 1, 'not-live count: only the vacuous control');

  const ran = log.lines();
  const first = ran.find(([mode]) => mode === 'corrupt')[1];
  const second = ran.find(([mode]) => mode === 'plain')[1];
  assert.notEqual(path.resolve(second), path.resolve(first), 'the next control ran in a new directory');

  assert.ok(Array.isArray(summary.harness_warnings) && summary.harness_warnings.length >= 1, JSON.stringify(summary));
  const stuckWarning = summary.harness_warnings.find((w) => fs.realpathSync(w.dir) === fs.realpathSync(first));
  assert.ok(stuckWarning, `a warning names the stuck worktree ${first}: ${JSON.stringify(summary.harness_warnings)}`);
  assert.equal(stuckWarning.code, 'EBUSY');
  assert.ok(stuckWarning.attempts > 1, 'it was retried before giving up');
  assert.ok(lines.some((l) => /HARNESS WARNING/.test(l) && l.includes(stuckWarning.dir)), lines.join('\n'));
  for (const r of summary.results) assert.ok(!String(r.detail).includes(stuckWarning.dir), `a result names the stuck dir: ${JSON.stringify(r)}`);
});

test('PMC-06 RED: a worktree that cannot be made is a harness error for every control, never VACUOUS, never live', () => {
  const { dir } = fixtureRepo();
  const summary = runner.runManifest(
    { negative_controls: [control('a'), control('b')] },
    { repoRoot: dir, ref: '0000000000000000000000000000000000000000', log: () => {} },
  );
  assert.deepEqual(summary.results.map((r) => [r.id, r.verdict, r.ok]), [['a', 'HARNESS', false], ['b', 'HARNESS', false]]);
  assert.equal(summary.live, 0);
});

test('PMC-07 RED (POSIX): a process a proof leaves running after it exits is ended before the next control', { skip: process.platform === 'win32' ? 'Windows has no process group to end once the shell has exited (RND-L section 7)' : false }, () => {
  const { dir, ref } = fixtureRepo();
  const log = newLog();
  const summary = withEnv({ KF_PMC_LOG: log.file, KF_PMC_PIDS: pidDir }, () =>
    runner.runManifest({ negative_controls: [control('leave', 'leave'), control('second')] }, { repoRoot: dir, ref, log: () => {} }),
  );
  const left = recordedPids('leave-');
  assert.ok(left.length >= 1, 'the fixture proof started its child');
  assert.deepEqual(survivors(left), [], 'no process a proof left outlives it');
  assert.deepEqual(summary.results.map((r) => [r.id, r.verdict]), [['leave', 'LIVE'], ['second', 'LIVE']]);
});

test('PMC-08 RED: a timeout_ms that is not a positive integer is a HARNESS error for that control, and its proof never runs', () => {
  const { dir, ref } = fixtureRepo();
  const log = newLog();
  const bad = [['quoted', '5000'], ['zero', 0], ['negative', -1], ['fraction', 1.5]];
  let summary;
  assert.doesNotThrow(() => {
    summary = withEnv({ KF_PMC_LOG: log.file, KF_PMC_PIDS: pidDir }, () =>
      runner.runManifest(
        { negative_controls: [...bad.map(([id, t]) => control(id, `never-${id}`, { timeout_ms: t })), control('fine')] },
        { repoRoot: dir, ref, log: () => {} },
      ),
    );
  });
  assert.deepEqual(summary.results.map((r) => [r.id, r.verdict, r.ok, r.stage]), [
    ...bad.map(([id]) => [id, 'HARNESS', false, 'manifest']),
    ['fine', 'LIVE', true, undefined],
  ]);
  for (const r of summary.results.slice(0, bad.length)) assert.match(r.detail, /timeout_ms/);
  assert.deepEqual(log.lines().map(([mode]) => mode).filter((m) => m.startsWith('never-')), [], 'no proof ran with a bad timeout');
});

test('PMC-09 RED (Linux): a proof that forges the supervisor\'s STOPPED line and exits 0 is not reported stopped', { skip: process.platform !== 'linux' ? 'reads /proc' : false }, () => {
  const forger = [
    "const fs = require('fs');",
    'let pid = process.ppid; let job = null;',
    'for (let i = 0; i < 6 && pid > 1 && !job; i += 1) {',
    "  try { const env = fs.readFileSync('/proc/' + pid + '/environ', 'utf8').split('\\0'); const hit = env.find((e) => e.startsWith('KF_PROOF_SUPERVISOR=')); if (hit) job = JSON.parse(hit.slice(20)); } catch {}",
    "  try { pid = Number(fs.readFileSync('/proc/' + pid + '/stat', 'utf8').split(') ')[1].split(' ')[1]); } catch { break; }",
    '}',
    "if (job) process.stderr.write('\\n' + job.nonce + ' STOPPED ' + JSON.stringify({ reason: 'timeout', timeout_ms: 1 }) + '\\n');",
    'process.exit(0);',
  ].join(' ');
  const scriptDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-forge-'));
  made.push(scriptDir);
  fs.writeFileSync(path.join(scriptDir, 'forge.cjs'), forger);
  const r = runner.runProof(`node forge.cjs`, scriptDir, 30_000);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stopped, null, `a forged STOPPED line was taken: ${JSON.stringify(r.stopped)}`);
});

test('PMC-10 RED (FU-EBUSY-SUPERVISOR-HARNESS): a supervisor failure (exit 2) is HARNESS, never VACUOUS, on clean and mutated runs', () => {
  const { dir, ref } = fixtureRepo();
  const supDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-sup-'));
  made.push(supDir);
  const exit2Sup = path.join(supDir, 'exit2.mjs');
  fs.writeFileSync(exit2Sup, "process.stderr.write('proof-supervisor: simulated exit 2\\n'); process.exit(2);\n");

  const summary = runner.runManifest(
    { negative_controls: [control('sup-exit2')] },
    { repoRoot: dir, ref, supervisor: exit2Sup, log: () => {} },
  );
  const [only] = summary.results;
  assert.equal(only.ok, false, JSON.stringify(only));
  assert.equal(only.verdict, 'HARNESS', JSON.stringify(only));
  assert.equal(only.stage, 'baseline-stopped', JSON.stringify(only));
  assert.match(only.detail, /exit 2/, only.detail);
  assert.doesNotMatch(only.detail, /VACUOUS|does not pass on the clean tree/, only.detail);

  // Mutated run supervisor crash must never be counted LIVE.
  const counterFile = path.join(supDir, 'calls.txt');
  const failSecondSup = path.join(supDir, 'fail-second.mjs');
  fs.writeFileSync(
    failSecondSup,
    [
      "import fs from 'node:fs';",
      `const n = (fs.existsSync(${JSON.stringify(counterFile)}) ? Number(fs.readFileSync(${JSON.stringify(counterFile)}, 'utf8')) : 0) + 1;`,
      `fs.writeFileSync(${JSON.stringify(counterFile)}, String(n));`,
      'const job = JSON.parse(fs.readFileSync(0, "utf8"));',
      'if (n === 1) { process.stderr.write(`\\n${job.nonce} EXITED 0\\n`); process.exit(0); }',
      "process.stderr.write('proof-supervisor: mutated-run exit 2\\n');",
      'process.exit(2);',
      '',
    ].join('\n'),
  );
  const mutatedSummary = runner.runManifest(
    { negative_controls: [control('sup-mutated-exit2')] },
    { repoRoot: dir, ref, supervisor: failSecondSup, log: () => {} },
  );
  const [mutatedOnly] = mutatedSummary.results;
  assert.equal(mutatedOnly.ok, false, JSON.stringify(mutatedOnly));
  assert.equal(mutatedOnly.verdict, 'HARNESS', JSON.stringify(mutatedOnly));
  assert.equal(mutatedOnly.stage, 'mutated-stopped', JSON.stringify(mutatedOnly));
  assert.equal(mutatedSummary.live, 0);
});

test('PMC-11 RED (FU-EBUSY-SUPERVISOR-HARNESS): a proof spawn failure (sync throw or E2BIG) is HARNESS, never VACUOUS', () => {
  const { dir, ref } = fixtureRepo();
  // Command containing a NUL byte makes child_process.spawn throw synchronously inside proof-supervisor.mjs.
  const syncFail = runner.runManifest(
    { negative_controls: [control('spawn-nul', '', { proof_command: 'node\0bad' })] },
    { repoRoot: dir, ref, log: () => {} },
  );
  assert.equal(syncFail.results[0].verdict, 'HARNESS', JSON.stringify(syncFail.results[0]));
  assert.equal(syncFail.results[0].ok, false);
  assert.equal(syncFail.results[0].stage, 'baseline-stopped');
  assert.match(syncFail.results[0].detail, /could not be started/);

  // Oversized command hitting OS E2BIG on POSIX (or command-line limit on Windows) also reports HARNESS, never VACUOUS.
  const bigCmd = `node -e "process.exit(0)" ${'x'.repeat(250_000)}`;
  const e2big = runner.runManifest(
    { negative_controls: [control('spawn-e2big', '', { proof_command: bigCmd })] },
    { repoRoot: dir, ref, log: () => {} },
  );
  assert.equal(e2big.results[0].verdict, 'HARNESS', JSON.stringify(e2big.results[0]));
  assert.equal(e2big.results[0].ok, false);
  assert.equal(e2big.results[0].stage, 'baseline-stopped');
});

test('PMC-12 (FU-EBUSY-SUPERVISOR-HARNESS): a real proof exiting 2 is still VACUOUS on baseline (not confused with supervisor exit 2)', () => {
  const { dir, ref } = fixtureRepo();
  const summary = runner.runManifest(
    { negative_controls: [control('proof-exit2', '', { proof_command: 'node -e "process.exit(2)"' })] },
    { repoRoot: dir, ref, log: () => {} },
  );
  const [only] = summary.results;
  assert.equal(only.ok, false);
  assert.equal(only.verdict, 'VACUOUS', JSON.stringify(only));
  assert.match(only.detail, /does not pass on the clean tree/);
});

test('PMC-13 (FU-EBUSY-SUPERVISOR-HARNESS): timeout_ms above MAX_TIMEOUT_MS is rejected as HARNESS without running the proof', () => {
  const { dir, ref } = fixtureRepo();
  const log = newLog();
  const summary = withEnv({ KF_PMC_LOG: log.file, KF_PMC_PIDS: pidDir }, () =>
    runner.runManifest(
      { negative_controls: [control('too-big', 'never-big', { timeout_ms: runner.MAX_TIMEOUT_MS + 1 })] },
      { repoRoot: dir, ref, log: () => {} },
    ),
  );
  assert.equal(summary.results[0].verdict, 'HARNESS', JSON.stringify(summary.results[0]));
  assert.equal(summary.results[0].stage, 'manifest');
  assert.match(summary.results[0].detail, /timeout_ms/);
  assert.deepEqual(log.lines(), [], 'proof must not run when timeout_ms exceeds MAX_TIMEOUT_MS');
});

test('PMC-14 (FU-EBUSY-SUPERVISOR-HARNESS): STOPPED marker with non-1 exit status is ignored unless EXITED confirms normal completion', () => {
  const supDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-marker-'));
  made.push(supDir);
  const fakeSup = path.join(supDir, 'fake-marker-exit0.mjs');
  fs.writeFileSync(
    fakeSup,
    [
      "import fs from 'node:fs';",
      "const job = JSON.parse(fs.readFileSync(0, 'utf8'));",
      'process.stderr.write(`\\n${job.nonce} STOPPED ${JSON.stringify({ reason: "timeout", timeout_ms: 1 })}\\n${job.nonce} EXITED 0\\n`);',
      'process.exit(0);',
      '',
    ].join('\n'),
  );
  const r = runner.runProof('node -e "process.exit(0)"', supDir, 30_000, { supervisor: fakeSup });
  assert.equal(r.status, 0);
  assert.equal(r.stopped, null, `STOPPED marker with exit 0 must not be treated as stopped: ${JSON.stringify(r.stopped)}`);
});

test('PMC-15 (FU-EBUSY-EXIT1-MARKER-TEST): exit-1 marker check distinguishes STOPPED, malformed STOPPED, EXITED 1, missing marker, and non-1 STOPPED', () => {
  const supDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-exit1-'));
  made.push(supDir);

  const writeSup = (name, lines) => {
    const p = path.join(supDir, name);
    fs.writeFileSync(p, ["import fs from 'node:fs';", "const job = JSON.parse(fs.readFileSync(0, 'utf8'));", ...lines, ''].join('\n'));
    return p;
  };

  // 1) Exit 1 with valid STOPPED marker -> stopped parsed and marker stripped from stderr.
  const stoppedExit1 = writeSup('stopped-exit1.mjs', [
    'process.stderr.write(`before\\n${job.nonce} STOPPED ${JSON.stringify({ reason: "timeout", timeout_ms: 42 })}\\nafter\\n`);',
    'process.exit(1);',
  ]);
  const rStopped = runner.runProof('node -e "process.exit(0)"', supDir, 30_000, { supervisor: stoppedExit1 });
  assert.equal(rStopped.status, 1);
  assert.deepEqual(rStopped.stopped, { reason: 'timeout', timeout_ms: 42 });
  assert.equal(rStopped.stderr, 'beforeafter\n');

  // 2) Exit 1 with malformed STOPPED JSON -> fails closed as signal/unknown stop.
  const badJsonExit1 = writeSup('badjson-exit1.mjs', [
    'process.stderr.write(`\\n${job.nonce} STOPPED {not-json\\n`);',
    'process.exit(1);',
  ]);
  const rBad = runner.runProof('node -e "process.exit(0)"', supDir, 30_000, { supervisor: badJsonExit1 });
  assert.equal(rBad.status, 1);
  assert.deepEqual(rBad.stopped, { reason: 'signal', signal: 'unknown' });

  // 3) Exit 1 with EXITED 1 marker (no STOPPED) -> normal proof failure (stopped === null) and marker stripped.
  const normalExit1 = writeSup('exited-1.mjs', [
    'process.stderr.write(`proof failed\\n${job.nonce} EXITED 1\\n`);',
    'process.exit(1);',
  ]);
  const rNormal = runner.runProof('node -e "process.exit(1)"', supDir, 30_000, { supervisor: normalExit1 });
  assert.equal(rNormal.status, 1);
  assert.equal(rNormal.stopped, null, `EXITED 1 must not be marked stopped: ${JSON.stringify(rNormal.stopped)}`);
  assert.equal(rNormal.stderr, 'proof failed');

  // 4) Exit 1 with NEITHER STOPPED nor EXITED 1 -> supervisor failure (HARNESS), never a normal proof exit 1.
  const bareExit1 = writeSup('bare-exit1.mjs', [
    'process.stderr.write("supervisor crashed before spawning proof\\n");',
    'process.exit(1);',
  ]);
  const rBare = runner.runProof('node -e "process.exit(1)"', supDir, 30_000, { supervisor: bareExit1 });
  assert.equal(rBare.status, 1);
  assert.deepEqual(rBare.stopped, { reason: 'supervisor', code: null, signal: null, status: 1 });

  // 5) Non-1 exit status (exit 2) carrying STOPPED + EXITED 2 -> STOPPED is ignored because status !== 1.
  const stoppedExit2 = writeSup('stopped-exit2.mjs', [
    'process.stderr.write(`\\n${job.nonce} STOPPED ${JSON.stringify({ reason: "timeout", timeout_ms: 9 })}\\n${job.nonce} EXITED 2\\n`);',
    'process.exit(2);',
  ]);
  const rExit2 = runner.runProof('node -e "process.exit(2)"', supDir, 30_000, { supervisor: stoppedExit2 });
  assert.equal(rExit2.status, 2);
  assert.equal(rExit2.stopped, null, `STOPPED with exit 2 must be ignored: ${JSON.stringify(rExit2.stopped)}`);
});

test('PMC-16 (FU-EBUSY-TASKKILL-FALLBACK-TEST): Windows taskkill failure falls back to direct child SIGKILL and surfaces KILL_FAILED harness warning', () => {
  // 1) Windows killTree success path calls taskkill /PID <pid> /T /F with bounded integer timeout.
  const calls = [];
  const ok = killTree(4321, 15_000.9, {
    platform: 'win32',
    spawnSyncImpl: (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      return { status: 0, stdout: '', stderr: '' };
    },
  });
  assert.equal(ok, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, 'taskkill');
  assert.deepEqual(calls[0].args, ['/PID', '4321', '/T', '/F']);
  assert.equal(calls[0].opts.timeout, 15_000);
  assert.equal(calls[0].opts.windowsHide, true);

  // 2) Windows taskkill non-zero exit returns error diagnostic; ETIMEDOUT reports error code; timeout clamps >= 1.
  const exitErr = killTree(4321, 0, {
    platform: 'win32',
    spawnSyncImpl: (_cmd, _args, opts) => {
      assert.equal(opts.timeout, 1);
      return { status: 128, stdout: '', stderr: 'ERROR: Access is denied.\n' };
    },
  });
  assert.match(exitErr, /taskkill \/PID 4321 \/T \/F failed \(exit 128\): ERROR: Access is denied\./);

  const timeoutErr = killTree(4321, 500, {
    platform: 'win32',
    spawnSyncImpl: () => ({ status: null, error: { code: 'ETIMEDOUT' }, stdout: '', stderr: 'timed out' }),
  });
  assert.match(timeoutErr, /taskkill \/PID 4321 \/T \/F failed \(ETIMEDOUT\): timed out/);

  // 3) endTreeWithFallback attaches stopped.kill_error and falls back to killChild('SIGKILL') when taskkill fails.
  const stoppedFail = { reason: 'timeout', timeout_ms: 500 };
  const signals = [];
  const resFail = endTreeWithFallback({
    pid: 4321,
    killTreeFn: (pid) => killTree(pid, 500, {
      platform: 'win32',
      spawnSyncImpl: () => ({ status: 1, stdout: '', stderr: 'access denied' }),
    }),
    killChild: (sig) => {
      signals.push(sig);
    },
    stopped: stoppedFail,
  });
  assert.match(resFail, /taskkill \/PID 4321 \/T \/F failed/);
  assert.equal(stoppedFail.kill_error, resFail);
  assert.deepEqual(signals, ['SIGKILL']);

  // Fallback swallows a killChild throw when the shell already exited.
  assert.doesNotThrow(() => {
    endTreeWithFallback({
      pid: 4321,
      killTreeFn: () => 'taskkill /PID 4321 /T /F failed (ENOENT): missing',
      killChild: () => {
        throw new Error('ESRCH');
      },
      stopped: { reason: 'timeout', timeout_ms: 500 },
    });
  });

  // When taskkill succeeds, no kill_error is set and direct SIGKILL fallback is not needed.
  const stoppedOk = { reason: 'timeout', timeout_ms: 500 };
  const signalsOk = [];
  assert.equal(
    endTreeWithFallback({
      pid: 4321,
      killTreeFn: () => null,
      killChild: (sig) => signalsOk.push(sig),
      stopped: stoppedOk,
    }),
    null,
  );
  assert.equal('kill_error' in stoppedOk, false);
  assert.deepEqual(signalsOk, []);

  // 4) End-to-end: supervisor emitting STOPPED with kill_error produces HARNESS verdict + KILL_FAILED warning.
  const { dir, ref } = fixtureRepo();
  const supDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pmc-taskkill-'));
  made.push(supDir);
  const killFailSup = path.join(supDir, 'taskkill-fail-sup.mjs');
  fs.writeFileSync(
    killFailSup,
    [
      "import fs from 'node:fs';",
      "const job = JSON.parse(fs.readFileSync(0, 'utf8'));",
      'process.stderr.write(`\\n${job.nonce} STOPPED ${JSON.stringify({ reason: "timeout", timeout_ms: 50, kill_error: "taskkill /PID 4321 /T /F failed (exit 128): Access is denied." })}\\n`);',
      'process.exit(1);',
      '',
    ].join('\n'),
  );
  const summary = runner.runManifest(
    { negative_controls: [control('taskkill-fallback')] },
    { repoRoot: dir, ref, supervisor: killFailSup, log: () => {} },
  );
  assert.equal(summary.results[0].verdict, 'HARNESS', JSON.stringify(summary.results[0]));
  assert.equal(summary.results[0].stage, 'baseline-stopped');
  assert.equal(summary.harness_warnings.some((w) => w.code === 'KILL_FAILED' && /taskkill \/PID 4321/.test(w.detail)), true, JSON.stringify(summary.harness_warnings));
});


