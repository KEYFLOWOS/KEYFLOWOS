/**
 * Stops a child process the proofs started, within a bound (V1-FU-CI-WINDOWS-PROOF-HANG, RND-CI-WINDOWS-HANG).
 *
 * `child.kill(); await exited` waited forever when the exit never came: one Windows suites run in about a hundred
 * hung 86 minutes in worker-lock.spec.mjs with no output. stopChild(child, label, ms) waits for the exit at most `ms`;
 * the Windows tree kill can add up to about 1 s, and the failure report's process listing up to 15 s:
 *
 *   1. the first kill: child.kill() (SIGTERM on POSIX; TerminateProcess on Windows), then wait up to half the bound;
 *   2. the tree kill: killTree (proof-supervisor.mjs: `taskkill /T /F` on Windows, the process group elsewhere, which
 *      reaches a child spawned `detached: true`), then child.kill('SIGKILL') for a child that is no group leader;
 *      then wait for the rest of the bound;
 *   3. still running: print and throw an error naming the label and the pid, with the tail of `log` (the worker's
 *      worker.log) and the processes still running, so the next occurrence carries its own diagnosis. The child is
 *      unreferenced first, so a leftover cannot keep the test file alive.
 *
 * scripts/agent-control/tests/child-bounds.spec.mjs holds that nothing else in the Windows proofs awaits a child's
 * exit, and proves this helper's bound on every platform.
 */

import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { killTree } from '../../proof-supervisor.mjs';

const IS_WINDOWS = process.platform === 'win32';
const LOG_TAIL_LINES = 40;
const LISTING_TIMEOUT_MS = 15000;

const gone = (child) => child.exitCode !== null || child.signalCode !== null;

function kill(child, signal) {
  try {
    child.kill(signal);
  } catch {
    // already gone
  }
}

/** Resolves true when the child exits by `until` (an epoch ms), false when the deadline comes first. */
function exitBy(child, until) {
  if (gone(child)) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (value) => {
      clearTimeout(timer);
      child.removeListener('exit', onExit);
      resolve(value);
    };
    const onExit = () => done(true);
    const timer = setTimeout(() => done(gone(child)), Math.max(0, until - Date.now()));
    child.once('exit', onExit);
  });
}

function logTail(file) {
  if (!file) return '';
  try {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    return `--- last ${LOG_TAIL_LINES} lines of ${file}\n${lines.slice(-LOG_TAIL_LINES - 1).join('\n')}`;
  } catch (error) {
    return `--- ${file}: ${error.code || error.message}`;
  }
}

function processes() {
  const run = IS_WINDOWS
    ? spawnSync('powershell', ['-NoProfile', '-Command', 'Get-Process powershell,pwsh,git,node -ErrorAction SilentlyContinue | Format-Table Id,ProcessName,StartTime -AutoSize | Out-String -Width 200'], { encoding: 'utf8', windowsHide: true, timeout: LISTING_TIMEOUT_MS })
    : spawnSync('ps', ['-eo', 'pid,ppid,pgid,stat,etime,comm'], { encoding: 'utf8', timeout: LISTING_TIMEOUT_MS });
  const listing = (String(run.stdout || '').trim() || String(run.stderr || '').trim()).split(/\r?\n/).map((l) => l.slice(0, 200)).join('\n');
  return `--- processes still running${run.error ? ` (listing failed: ${run.error.code || run.error.message})` : ''}\n${listing}`;
}

/**
 * Ends `child` within `ms` or throws naming `label` and its pid. Returns once the child has exited.
 * @param {import('node:child_process').ChildProcess} child
 * @param {string} label what the child is, for the error
 * @param {number} ms the bound
 * @param {{ log?: string }} [options] a log file whose tail the error carries
 */
export async function stopChild(child, label, ms, { log } = {}) {
  if (!child || gone(child)) return;
  const pid = child.pid;
  const start = Date.now();
  const deadline = start + ms;
  const notes = [];

  kill(child);
  if (await exitBy(child, start + Math.floor(ms / 2))) return;

  const failed = killTree(pid, Math.max(1000, deadline - Date.now()));
  if (failed) notes.push(failed);
  kill(child, 'SIGKILL');
  if (await exitBy(child, deadline)) return;

  try {
    child.unref();
    for (const stream of [child.stdin, child.stdout, child.stderr]) stream?.destroy();
  } catch {
    // best effort: the error below is what matters
  }
  const message = [
    `${label}: pid ${pid} did not exit within ${ms} ms of being stopped (kill, then tree kill)`,
    ...notes,
    logTail(log),
    processes(),
  ].filter(Boolean).join('\n');
  process.stderr.write(`${message}\n`);
  throw new Error(message);
}
