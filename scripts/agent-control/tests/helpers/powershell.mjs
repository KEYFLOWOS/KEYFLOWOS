/**
 * Shared PowerShell discovery for the control-plane proofs.
 *
 * Locally a missing PowerShell skips the PowerShell-backed proofs. In CI the
 * workflow sets KF_REQUIRE_POWERSHELL=1, and then a missing PowerShell is a
 * failure: a proof suite that silently skips its PowerShell half would report
 * green without having run the worker's authority or verdict logic at all.
 */

import { spawnSync } from 'node:child_process';

function find() {
  for (const bin of ['pwsh', 'powershell']) {
    // Bounded (V1-FU-CI-WINDOWS-PROOF-HANG): a probe that hangs reads as no PowerShell, which fails under KF_REQUIRE_POWERSHELL=1.
    const probe = spawnSync(bin, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'], { encoding: 'utf8', timeout: 60000 });
    if (probe.status === 0) return bin;
  }
  return null;
}

export const PS = find();

if (!PS && process.env.KF_REQUIRE_POWERSHELL === '1') {
  throw new Error('KF_REQUIRE_POWERSHELL=1 but neither pwsh nor powershell is available');
}

/**
 * Each Windows proof's own bound, passed as `{ timeout: TEST_TIMEOUT_MS }` (V1-FU-CI-WINDOWS-PROOF-HANG): a stuck
 * async test fails by its name, not the file's. The slowest seen took 67 s. A synchronous test cannot be interrupted
 * by its timer; its child calls carry their own timeouts and the runner's --test-timeout bounds its file.
 * child-bounds.spec.mjs holds every test( in tests/windows to an options object with `timeout`.
 */
export const TEST_TIMEOUT_MS = 300000;

/**
 * The yes/no answer of a spawnSync probe that exits 0 for yes and 1 for no (V1-FU-CI-WINDOWS-PROOF-HANG). Anything
 * else is no answer and throws naming the probe: a timeout (status null, `error` ETIMEDOUT), a signal, another exit
 * code, a spawn error. A bounded probe that timed out must never read as "no", or a negative assertion
 * (`!taskExists()`) would pass on it. child-bounds.spec.mjs rule 4 keeps `.status` from being read off a call.
 */
export function yesNo(run, what) {
  if (run.error) throw new Error(`${what}: the probe gave no answer (${run.error.code || run.error.message})`);
  if (run.status === 0) return true;
  if (run.status === 1) return false;
  const how = run.status === null ? `signal ${run.signal}` : `exit ${run.status}`;
  throw new Error(`${what}: the probe gave no answer (${how}): ${String(run.stderr || run.stdout || '').trim()}`);
}

/** node:test `skip` option for a PowerShell-backed proof. */
export const needsPowerShell = PS ? false : 'no PowerShell available';

/**
 * Windows-only suites call this in every test. It FAILS off Windows rather
 * than skipping, so a runner that cannot execute the Windows proofs can never
 * report them as passed (WORKER-CI-PLATFORM-001).
 */
export function requireWindows(assert) {
  assert.equal(process.platform, 'win32', 'this proof must run on Windows; it is not skipped elsewhere');
  assert.ok(PS, 'Windows PowerShell must be available');
}

export default { PS, needsPowerShell, requireWindows, TEST_TIMEOUT_MS, yesNo };
