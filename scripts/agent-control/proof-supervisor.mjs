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
 * Input: the environment variable KF_PROOF_SUPERVISOR, JSON { command, timeout, nonce }; it is removed from the
 * proof's environment. The proof's stdout and stderr pass through unchanged. When the supervisor stopped the proof it
 * writes one last stderr line, `<nonce> STOPPED <json>`, which the runner removes from the output; the nonce is
 * random per run, so a proof cannot forge it. Exit status: the proof's, or 1 when it was stopped or ended by a signal.
 */

import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const IS_WINDOWS = process.platform === 'win32';

/** Ends `pid` and every process below it. Never throws. */
export function killTree(pid) {
  if (!pid) return;
  if (IS_WINDOWS) {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    // the group is already gone
  }
}

function main() {
  let job;
  try {
    job = JSON.parse(process.env.KF_PROOF_SUPERVISOR || '');
  } catch {
    process.stderr.write('proof-supervisor: KF_PROOF_SUPERVISOR is not valid JSON\n');
    process.exit(2);
  }
  const { command, timeout, nonce } = job;
  const env = { ...process.env };
  delete env.KF_PROOF_SUPERVISOR;

  const child = spawn(command, {
    shell: true,
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
    windowsHide: true,
    // Its own process group on POSIX, so the whole tree can be ended at once.
    detached: !IS_WINDOWS,
  });

  let stopped = null;
  const timer = setTimeout(() => {
    stopped = { reason: 'timeout', timeout_ms: timeout };
    killTree(child.pid);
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
    if (stopped) process.stderr.write(`\n${nonce} STOPPED ${JSON.stringify(stopped)}\n`);
    process.exit(stopped ? 1 : code ?? 1);
  };
  child.on('error', (error) => finish(null, null, error));
  child.on('exit', (code, signal) => finish(code, signal, null));

  // The runner's backstop (or a person) stopping the supervisor takes the proof's tree with it.
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(sig, () => {
      stopped = { reason: 'signal', signal: sig };
      killTree(child.pid);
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
