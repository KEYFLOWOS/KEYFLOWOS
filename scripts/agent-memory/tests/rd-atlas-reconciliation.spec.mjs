/**
 * ATLAS-RECON-01: Gating R&D Atlas Promotion-Proof Integrity Enforcer.
 *
 * Automatically executed pre-install on every PR by `.github/workflows/ci-cd.yml`
 * (`scripts/agent-memory/tests/*.spec.mjs`).
 *
 * Prevents fake-green R&D Atlas promotions:
 *   1. Every source-register.json paper with admissionStatus !== 'RESEARCH_ONLY'
 *      MUST declare >= 1 existing codePaths and >= 1 existing proofSpecs on disk.
 *   2. Every research-taxonomy.json division with status !== 'RESEARCH_QUEUE'
 *      MUST declare >= 1 existing codePaths and >= 1 existing proofSpecs on disk.
 *   3. Adversarial negative controls verify synthetic unbacked promotions fail closed.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function validatePromotedEntries(entries, baseStatus, statusField, rootDir = ROOT) {
  const violations = [];
  let promotedCount = 0;

  for (const entry of entries) {
    if (entry[statusField] === baseStatus) continue;
    promotedCount += 1;
    const codePaths = Array.isArray(entry.codePaths) ? entry.codePaths : [];
    const proofSpecs = Array.isArray(entry.proofSpecs) ? entry.proofSpecs : [];

    if (codePaths.length < 1) {
      violations.push(`${entry.id}: promoted (${entry[statusField]}) without >= 1 codePaths`);
    }
    if (proofSpecs.length < 1) {
      violations.push(`${entry.id}: promoted (${entry[statusField]}) without >= 1 proofSpecs`);
    }
    for (const rel of [...codePaths, ...proofSpecs]) {
      if (typeof rel !== 'string' || !fs.existsSync(path.join(rootDir, rel))) {
        violations.push(`${entry.id}: cites missing path "${rel}"`);
      }
    }
  }
  return { ok: violations.length === 0, promotedCount, violations };
}

describe('ATLAS-RECON-01: R&D Atlas Promotion-Proof Integrity Gate', () => {
  it('enforces real codePaths and proofSpecs on every promoted source-register.json paper', () => {
    const sr = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'architecture/rd-atlas/source-register.json'), 'utf8'),
    );
    const res = validatePromotedEntries(sr.sources, 'RESEARCH_ONLY', 'admissionStatus', ROOT);
    assert.ok(res.promotedCount >= 12, `expected >= 12 reconciled adapted papers, got ${res.promotedCount}`);
    assert.equal(res.ok, true, `source-register promotion violations:\n${res.violations.join('\n')}`);
  });

  it('enforces real codePaths and proofSpecs on every promoted research-taxonomy.json division', () => {
    const tax = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'architecture/rd-atlas/research-taxonomy.json'), 'utf8'),
    );
    const res = validatePromotedEntries(tax, 'RESEARCH_QUEUE', 'status', ROOT);
    assert.ok(res.promotedCount >= 20, `expected >= 20 reconciled divisions, got ${res.promotedCount}`);
    assert.equal(res.ok, true, `research-taxonomy promotion violations:\n${res.violations.join('\n')}`);
  });

  it('negative control: rejects synthetic promoted paper or division lacking real files on disk', () => {
    const badPaper = validatePromotedEntries(
      [{ id: 'RD-999', admissionStatus: 'ADAPTED_IN_CODE', codePaths: [], proofSpecs: [] }],
      'RESEARCH_ONLY',
      'admissionStatus',
      ROOT,
    );
    assert.equal(badPaper.ok, false);
    assert.ok(badPaper.violations.some((v) => v.includes('RD-999') && v.includes('codePaths')));

    const badDivision = validatePromotedEntries(
      [
        {
          id: 'R-99',
          status: 'IMPLEMENTED_IN_CI',
          codePaths: ['apps/server/src/nonexistent-fake-file.ts'],
          proofSpecs: ['scripts/ci/nonexistent.spec.mjs'],
        },
      ],
      'RESEARCH_QUEUE',
      'status',
      ROOT,
    );
    assert.equal(badDivision.ok, false);
    assert.ok(badDivision.violations.some((v) => v.includes('R-99') && v.includes('missing path')));
  });
});
