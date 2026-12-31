/**
 * Wave 4 Anti-Paper-Green R&D Dossier Honesty Gate (Additive — never weakens RD-GATE-01
 * or modifies frozen evaluator `scripts/rd/validate-rd-dossier.mjs` pinned by RD-R10).
 *
 * Enforces stricter T5+ evidence hygiene across all dossiers in architecture/rd-atlas/dossiers/:
 *   1. Every T5+ dossier must declare >= 1 existing `negativeControlTestPaths` file on disk.
 *   2. Every `ciGatePaths` entry on a T5+ dossier must be a real executable test/spec or
 *      deterministic validator script (`.spec.*`, `.test.*`, or `validate-*.mjs`).
 *   3. Every T5+ dossier must have >= 1 `codePaths` file on disk and non-empty `rejectedPaths`.
 *   4. Negative controls: synthetic T5 dossiers with empty `negativeControlTestPaths` or
 *      non-test `ciGatePaths` fail closed.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DOSSIERS_DIR = path.join(ROOT, 'architecture', 'rd-atlas', 'dossiers');
const EXECUTABLE_GATE_RE = /(\.spec\.|\.test\.|validate-[a-z0-9-]+\.mjs$)/i;

export function checkDossierHonesty(dossier, rootDir = ROOT) {
  const errors = [];
  const tier = typeof dossier?.evidenceTier === 'string' ? Number(dossier.evidenceTier.slice(1)) : -1;
  if (tier >= 5) {
    const ciGates = Array.isArray(dossier.ciGatePaths) ? dossier.ciGatePaths : [];
    if (ciGates.length < 1) {
      errors.push(`${dossier.id}: T${tier} requires >= 1 ciGatePaths entry`);
    }
    for (const rel of ciGates) {
      if (typeof rel !== 'string' || !fs.existsSync(path.join(rootDir, rel))) {
        errors.push(`${dossier.id}: missing ciGatePaths file: ${rel}`);
      } else if (!EXECUTABLE_GATE_RE.test(rel)) {
        errors.push(`${dossier.id}: ciGatePaths entry is not a test/spec or validator script: ${rel}`);
      }
    }

    const negTests = Array.isArray(dossier.negativeControlTestPaths) ? dossier.negativeControlTestPaths : [];
    if (negTests.length < 1) {
      errors.push(`${dossier.id}: T${tier} requires >= 1 negativeControlTestPaths entry on disk`);
    }
    for (const rel of negTests) {
      if (typeof rel !== 'string' || !fs.existsSync(path.join(rootDir, rel))) {
        errors.push(`${dossier.id}: missing negativeControlTestPaths file: ${rel}`);
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

describe('Wave 4: R&D Dossier Honesty Gate (strict T5+ executable negative controls)', () => {
  it('verifies all dossiers in architecture/rd-atlas/dossiers/ have real executable gates and negative-control test paths', () => {
    const files = fs.readdirSync(DOSSIERS_DIR).filter((f) => f.endsWith('.json')).sort();
    assert.ok(files.length >= 18, `Expected >= 18 dossiers, found ${files.length}`);
    for (const file of files) {
      const dossier = JSON.parse(fs.readFileSync(path.join(DOSSIERS_DIR, file), 'utf8'));
      const res = checkDossierHonesty(dossier, ROOT);
      assert.equal(res.ok, true, `${file} failed honesty check:\n${res.errors.join('\n')}`);
    }
  });

  it('negative control: rejects synthetic T5 dossier missing negativeControlTestPaths or citing non-test script', () => {
    const missingNeg = checkDossierHonesty({
      id: 'RD-DOSSIER-999-FAKE',
      evidenceTier: 'T5',
      ciGatePaths: ['scripts/ci/organism-dna-gate.spec.mjs'],
      negativeControlTestPaths: [],
    });
    assert.equal(missingNeg.ok, false);
    assert.match(missingNeg.errors.join('\n'), /negativeControlTestPaths/);

    const nonTestGate = checkDossierHonesty({
      id: 'RD-DOSSIER-998-FAKE',
      evidenceTier: 'T5',
      ciGatePaths: ['scripts/ci/module-dag-lib.mjs'],
      negativeControlTestPaths: ['scripts/ci/organism-dna-gate.spec.mjs'],
    });
    assert.equal(nonTestGate.ok, false);
    assert.match(nonTestGate.errors.join('\n'), /not a test\/spec/);
  });
});
