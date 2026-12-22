#!/usr/bin/env node
/**
 * Runs one negative-control proof and owns its whole process tree (V1-FU-PROOF-HARNESS-WIN-EBUSY, RND-L).
 *
 * proof-mutation.mjs runs proofs synchronously. spawnSync's own timeout kills the shell it started and nothing else,
 * so a stopped `node --test` left its runner and its test-file process running in the temp worktree: on Windows the
 * worktree could then not be deleted (EBUSY), and they could still write into the next run. This supervisor is what
 * proof-mutation.mjs spawns instead: it starts the proof's shell, and on timeout ends the shell and every descendant
 * while the shell is still alive (`taskkill /T /F` on Windows; the shell's own process group elsewhere). On POSIX the
 * group is also ended after a normal exit, so a background process a proof forgot does not outlive it. Only then
 * does the supervisor exit.
 *
 * Input: JSON { command, timeout, nonce } on stdin, read in full before the proof starts (the proof's stdin is empty:
 * the job is never in its environment, where a proof could read it back from /proc). The proof's stdout and stderr
 * pass through unchanged. When the supervisor stopped the proof it writes one last stderr line,
 * `<nonce> STOPPED <json>`, and exits 1; the runner accepts that line only with exit status 1 and removes it from
 * the output. The marker can only ever turn a result into HARNESS (never live), so even a forged one cannot make a
 * control pass. The JSON carries `kill_error` when the tree kill itself failed. Exit status: the proof's, or 1 when it
 * was stopped or ended by a signal.
 */

import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const IS_WINDOWS = process.platform === 'win32';

/**
 * Ends `pid` and every process below it. Never throws. Returns null, or what went wrong (Windows: taskkill's failure,
 * a timeout included; the caller then falls back to ending the shell alone). taskkill itself is bounded by
 * `timeoutMs` (V1-FU-CI-WINDOWS-PROOF-HANG): a stop must never become the wait that hangs.
 */
export function killTree(pid, timeoutMs = 30000, { platform = process.platform, spawnSyncImpl = spawnSync, killImpl = process.kill } = {}) {
  if (!pid) return null;
  if (platform === 'win32') {
    const r = spawnSyncImpl('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8', windowsHide: true, timeout: Math.max(1, Math.floor(timeoutMs)) });
    if (r.status === 0) return null;
    return `taskkill /PID ${pid} /T /F failed (${r.error?.code || `exit ${r.status}`}): ${String(r.stderr || r.stdout || '').trim()}`;
  }
  try {
    killImpl(-pid, 'SIGKILL');
  } catch {
    // the group is already gone
  }
  return null;
}

/**
 * Ends the process tree rooted at `pid`; if the tree kill reports an error (Windows taskkill failure or timeout),
 * records `stopped.kill_error` and falls back to killing the shell child directly.
 */
export function endTreeWithFallback({ pid, killTreeFn = killTree, killChild, stopped }) {
  const failed = killTreeFn(pid);
  if (failed) {
    if (stopped) stopped.kill_error = failed;
    try {
      killChild('SIGKILL');
    } catch {
      // already gone
    }
  }
  return failed;
}

function writeStopped(nonce, payload) {
  if (typeof nonce === 'string' && nonce.length > 0) {
    process.stderr.write(`\n${nonce} STOPPED ${JSON.stringify(payload)}\n`);
  }
}

function main() {
  let job;
  try {
    job = JSON.parse(fs.readFileSync(0, 'utf8'));
  } catch {
    process.stderr.write('proof-supervisor: the job on stdin is not valid JSON\n');
    process.exit(2);
  }
  if (!job || typeof job !== 'object' || typeof job.command !== 'string' || typeof job.nonce !== 'string' || !job.nonce || !Number.isInteger(job.timeout) || job.timeout <= 0) {
    process.stderr.write('proof-supervisor: the job on stdin is missing required fields\n');
    process.exit(2);
  }
  const { command, timeout, nonce } = job;

  let child;
  try {
    child = spawn(command, {
      shell: true,
      cwd: process.cwd(),
      env: process.env,
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
      // Its own process group on POSIX, so the whole tree can be ended at once.
      detached: !IS_WINDOWS,
    });
  } catch (error) {
    writeStopped(nonce, { reason: 'error', code: error?.code || null, message: error?.message || String(error) });
    process.exit(1);
  }

  let stopped = null;
  const endTree = () => {
    endTreeWithFallback({
      pid: child.pid,
      killChild: (signal) => child.kill(signal),
      stopped,
    });
  };
  const timer = setTimeout(() => {
    stopped = { reason: 'timeout', timeout_ms: timeout };
    endTree();
  }, timeout);

  let done = false;
  const finish = (code, signal, error) => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    // POSIX: whatever is left in the proof's group (a background process it forgot) ends with it.
    if (!IS_WINDOWS) killTree(child.pid);
    if (!stopped && error) stopped = { reason: 'error', code: error.code || null, message: error.message };
    if (!stopped && signal) stopped = { reason: 'signal', signal };
    if (stopped) {
      writeStopped(nonce, stopped);
      process.exit(1);
    }
    const exitCode = code ?? 1;
    process.stderr.write(`\n${nonce} EXITED ${exitCode}\n`);
    process.exit(exitCode);
  };
  child.on('error', (error) => finish(null, null, error));
  child.on('exit', (code, signal) => finish(code, signal, null));

  // The runner's backstop (or a person) stopping the supervisor takes the proof's tree with it.
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(sig, () => {
      stopped = { reason: 'signal', signal: sig };
      endTree();
    });
  }
}

const invokedDirectly = (() => {
  try {
    return Boolean(process.argv[1]) && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (invokedDirectly) main();
