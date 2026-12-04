/**
 * Stops a child process the proofs started (V1-FU-CI-WINDOWS-PROOF-HANG, RND-CI-WINDOWS-HANG).
 *
 * RED: today's stop, extracted unchanged from worker-lock.spec.mjs (`child.kill(); await exited`). It has no
 * bound: a child that ignores the kill, or whose exit is never observed, holds the caller forever.
 */

export async function stopChild(child, label, ms) {
  void label;
  void ms;
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => { child.on('exit', (code) => resolve(code)); });
  child.kill();
  await exited;
}
