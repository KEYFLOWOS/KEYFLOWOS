/**
 * RD-GATE-01: Gating Mechanical R&D Process Enforcement Suite.
 *
 * Automatically executed on every PR by `.github/workflows/ci-cd.yml`
 * (`scripts/agent-memory/tests/*.spec.mjs`) before `pnpm install` (zero third-party deps).
 *
 * Enforces:
 *   1. Canonical RD-DOSSIER-SCHEMA.json integrity (all 10 rules & enums present).
 *   2. Every admitted dossier in `architecture/rd-atlas/dossiers/*.json` passes all 10 RD-GATE-01 rules.
 *   3. Every >= T4 item in `architecture/rd-atlas/MULTI-LENS-RD-CORPUS.json` has live non-test callers
 *      or workflow-wired CI enforcement (closing the paper-green loophole).
 *   4. Seven adversarial mutation/bypass negative controls proving the validator fails closed.
 */
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadRdDossierSchema,
  loadWorkflowCorpus,
  validateAllDossiers,
  validateMultiLensLiveCallers,
  validateRdDossier,
} from '../../rd/validate-rd-dossier.mjs';
import { loadNonTestRuntimeSources } from '../../ci/audit-enforcement-truth.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

describe('RD-GATE-01: Mechanical 10-Rule R&D Process Enforcement', () => {
  let schema;
  let prodSources;
  let workflows;
  let validDossier;

  before(() => {
    schema = loadRdDossierSchema(ROOT);
    prodSources = loadNonTestRuntimeSources(ROOT);
    workflows = loadWorkflowCorpus(ROOT);
    validDossier = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, 'architecture/rd-atlas/dossiers/RD-DOSSIER-001-RD-GATE.json'),
        'utf8',
      ),
    );
  });

  it('declares all 10 canonical RD-GATE-01 rules and required enums in RD-DOSSIER-SCHEMA.json', () => {
    assert.equal(schema.schema, 'keyflowos.rd-atlas.dossier.v1');
    assert.equal(schema.rules.length, 10);
    assert.equal(schema.enums.evidenceTier.length, 9);
    assert.equal(schema.enums.convergenceClassification.length, 9);
    assert.equal(schema.enums.innovationQualityGates.length, 8);
    assert.equal(schema.enums.layeredAssessmentKeys.length, 7);
  });

  it('validates all admitted dossiers in architecture/rd-atlas/dossiers/*.json against all 10 rules', () => {
    const report = validateAllDossiers(ROOT);
    assert.ok(report.results.length >= 2, `expected >= 2 admitted dossiers, got ${report.results.length}`);
    for (const r of report.results) {
      assert.equal(r.ok, true, `${r.file} failed RD-GATE-01:\n${r.errors.join('\n')}`);
    }
  });

  it('closes the MULTI-LENS-RD-CORPUS >= T4 paper-green loophole via live caller & workflow audit', () => {
    const ml = validateMultiLensLiveCallers(ROOT, { prodSources, workflows });
    assert.ok(ml.checkedCount >= 18, `expected >= 18 Multi-Lens items at >= T4, checked ${ml.checkedCount}`);
    assert.equal(
      ml.ok,
      true,
      `Multi-Lens >= T4 live-wiring failures:\n${JSON.stringify(ml.failures, null, 2)}`,
    );
  });

  it('NC-RD-01: rejects T4 promotion citing a 0-caller orphan runtime file', () => {
    const d = clone(validDossier);
    d.evidenceTier = 'T4';
    d.codePaths = ['apps/server/src/modules/synthetic/orphan-unwired.ts'];
    d.ciGatePaths = [];
    // Provide synthetic prodSources containing only the orphan file (exists check mocked via existing file path)
    const emptySources = new Map();
    // Pick a real non-entrypoint runtime file so fs.existsSync passes, while emptySources proves 0 callers
    d.codePaths = ['apps/server/src/modules/ai/evening-sweep.service.ts'];
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources: emptySources, workflows });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R09') && e.includes('0 non-test runtime callers')));
  });

  it('NC-RD-02: blocks >= T4 promotion when all primarySources are ABSTRACT_INSPECTED only', () => {
    const d = clone(validDossier);
    d.evidenceTier = 'T4';
    d.primarySources = d.primarySources.map((s) => ({ ...s, reviewDepth: 'ABSTRACT_INSPECTED' }));
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources, workflows });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R03/R09') && e.includes('reviewDepth')));
  });

  it('NC-RD-03: blocks agent self-certification at T7/T8 without humanSignedProdReceipt', () => {
    const d = clone(validDossier);
    d.evidenceTier = 'T7';
    d.independentAuditRef = 'audit-ref-001';
    delete d.humanSignedProdReceipt;
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources, workflows });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R09') && e.includes('humanSignedProdReceipt')));
  });

  it('NC-RD-04: rejects dossiers missing h2Frontier anti-normalization or rejectedPaths memory', () => {
    const d = clone(validDossier);
    d.horizons.h2Frontier = '';
    d.rejectedPaths = [];
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources, workflows });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R04') && e.includes('h2Frontier')));
    assert.ok(res.errors.some((e) => e.includes('RD-R05') && e.includes('rejectedPaths')));
  });

  it('NC-RD-05: rejects T5 claim citing a CI gate script NOT executed by .github/workflows/', () => {
    const d = clone(validDossier);
    d.evidenceTier = 'T5';
    d.ciGatePaths = ['scripts/rd/validate-rd-dossier.mjs'];
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources, workflows: [] });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R09') && e.includes('NOT executed by any .github/workflows/')));
  });

  it('NC-RD-06: blocks ACCEPTED-DIRECTION verdict when any of the 8 innovation quality gates fails', () => {
    const d = clone(validDossier);
    d.convergence.verdict = 'ACCEPTED-DIRECTION';
    d.innovationQualityGates.reversible = { passed: false, rationale: 'Irreversible schema mutation' };
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources, workflows });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R06') && e.includes('ACCEPTED-DIRECTION')));
  });

  it('NC-RD-07: rejects selfModificationForbidden=false or tampered evaluatorSha256 digest', () => {
    const d = clone(validDossier);
    d.evaluatorSeparation.selfModificationForbidden = false;
    d.evaluatorSeparation.evaluatorSha256 = {
      'scripts/rd/validate-rd-dossier.mjs': '0'.repeat(64),
    };
    const res = validateRdDossier(d, { rootDir: ROOT, schema, prodSources, workflows });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes('RD-R10') && e.includes('selfModificationForbidden')));
    assert.ok(res.errors.some((e) => e.includes('RD-R10') && e.includes('evaluatorSha256 mismatch')));
  });

  it('RD-DOSSIER-003 Wave 6 closeout holds T6 with empirical drain telemetry and pinned evaluatorSha256 digests', () => {
    const raw = fs.readFileSync(
      path.join(ROOT, 'architecture', 'rd-atlas', 'dossiers', 'RD-DOSSIER-003-MERGE-QUEUE-SPECULATIVE-CI.json'),
      'utf8',
    );
    const dossier = JSON.parse(raw);
    assert.equal(dossier.evidenceTier, 'T6');
    assert.ok(
      typeof dossier.independentAuditRef === 'string' &&
        dossier.independentAuditRef.includes('/issues/273#issuecomment-'),
    );
    assert.ok(dossier.empiricalT6Telemetry && dossier.empiricalT6Telemetry.mergedPrsSinceH1Utc >= 100);
    assert.equal(dossier.empiricalT6Telemetry.requiredChecksPreserved, 7);
    assert.ok(Object.keys(dossier.evaluatorSeparation?.evaluatorSha256 || {}).length >= 4);
    const res = validateRdDossier(dossier, { rootDir: ROOT, schema, prodSources, workflows });
    assert.equal(res.ok, true, `RD-DOSSIER-003 failed validation: ${res.errors.join('; ')}`);
  });
});

