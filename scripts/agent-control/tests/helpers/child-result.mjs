/**
 * Reading the result of a bounded spawnSync (V1-FU-CI-WINDOWS-PROOF-HANG). A call that ran out its timeout has
 * status null and `error` ETIMEDOUT; read naively it looks like an answer ("no", "nothing happened"), and a negative
 * assertion passes on it. These readers make it a failure that names the call. No side effects on import, so the
 * portable child-bounds.spec.mjs can test them anywhere.
 */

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
  const how = run.status === null ? `signal ${run.signal || 'unknown'}` : `exit ${run.status}`;
  throw new Error(`${what}: the probe gave no answer (${how}): ${String(run.stderr || run.stdout || '').trim()}`);
}

/**
 * The result of a call that must run to its own end: returned unchanged, or a throw naming the call when it timed
 * out, could not start, or was ended by a signal. Its exit status is then the caller's to assert.
 */
export function ranToEnd(run, what) {
  if (run.error) throw new Error(`${what}: did not run to its end (${run.error.code || run.error.message})`);
  if (run.signal) throw new Error(`${what}: ended by signal ${run.signal}`);
  return run;
}
