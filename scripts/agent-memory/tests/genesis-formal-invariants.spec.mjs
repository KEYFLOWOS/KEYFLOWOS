import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const VERIFIER = path.join(ROOT, 'architecture', 'formal', 'verify_genesis_invariants.py');

describe('KEY-GENESIS-001 (KG-03 / RD-024): Formal cognitive governance invariants & negative controls', () => {
  it('proves GEN-INV-01..GEN-INV-03 (UNSAT) and catches 3/3 mutation negative controls', () => {
    const stdout = execFileSync('python3', [VERIFIER], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    const summary = JSON.parse(stdout);
    assert.equal(summary.status, 'GENESIS_FORMAL_PROOFS_VERIFIED');
    assert.equal(summary.invariantsProven, 3);
    assert.equal(summary.mutationNegativeControlsPassed, 3);
    const names = summary.results.map((r) => r.invariant);
    assert.deepEqual(names, [
      'GEN-INV-01-PRIVILEGE-NON-ESCALATION',
      'GEN-INV-02-INDEPENDENT-REVIEW-MONOTONICITY',
      'GEN-INV-03-CONFLICT-BLOCKS-PROMOTION',
    ]);
  });
});
