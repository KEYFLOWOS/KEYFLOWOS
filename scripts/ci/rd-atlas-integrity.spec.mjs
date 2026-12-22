import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ATLAS_DIR = path.join(ROOT, 'architecture', 'rd-atlas');

function validateUniqueIds(records, prefix, expectedMin) {
  if (!Array.isArray(records) || records.length < expectedMin) {
    return { ok: false, reason: `expected at least ${expectedMin} records, got ${records?.length ?? 0}` };
  }
  const seen = new Set();
  for (const rec of records) {
    const id = rec?.id;
    if (typeof id !== 'string' || !id.startsWith(prefix)) {
      return { ok: false, reason: `invalid id "${id}" (expected prefix "${prefix}")` };
    }
    if (seen.has(id)) {
      return { ok: false, reason: `duplicate id "${id}"` };
    }
    seen.add(id);
  }
  return { ok: true, count: seen.size };
}

describe('architecture/rd-atlas integrity & anti-fake-green controls', () => {
  it('contains canonical Master Specification v2.0 and Independent Engineering Assessment anchored to a5c478be0', () => {
    const masterPath = path.join(ATLAS_DIR, 'MASTER-SPECIFICATION-v2.0.md');
    const auditPath = path.join(ATLAS_DIR, 'INDEPENDENT-ENGINEERING-ASSESSMENT-v2.0.md');
    const master = fs.readFileSync(masterPath, 'utf8');
    const audit = fs.readFileSync(auditPath, 'utf8');

    assert.ok(master.includes('a5c478be0dcac2f6bc471b84ceadc53c8abaa349'), 'Master spec must cite exact audit anchor');
    assert.ok(audit.includes('a5c478be0dcac2f6bc471b84ceadc53c8abaa349'), 'Independent assessment must cite exact audit anchor');
    assert.ok(audit.includes('InvoiceWorkflowService'), 'Independent assessment must record U02 native InvoiceWorkflowService equivalence');
  });

  it('validates 15 unique seed sources, 30 data categories, and 50 research divisions', () => {
    const sources = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'source-register.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'data-catalog.json'), 'utf8'));
    const taxonomy = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'research-taxonomy.json'), 'utf8'));

    const sCheck = validateUniqueIds(sources.sources, 'RD-', 15);
    assert.equal(sCheck.ok, true, sCheck.reason);

    for (const s of sources.sources) {
      assert.ok(typeof s.reviewDepth === 'string' && s.reviewDepth.length > 0, `${s.id} missing reviewDepth`);
      assert.ok(typeof s.admissionStatus === 'string' && s.admissionStatus.length > 0, `${s.id} missing admissionStatus`);
    }

    const cCheck = validateUniqueIds(catalog.records, 'D', 30);
    assert.equal(cCheck.ok, true, cCheck.reason);

    const tCheck = validateUniqueIds(taxonomy, 'R-', 50);
    assert.equal(tCheck.ok, true, tCheck.reason);
  });

  it('negative control: rejects duplicate IDs or invalid prefix in registry payloads', () => {
    const dupCheck = validateUniqueIds([{ id: 'RD-001' }, { id: 'RD-001' }], 'RD-', 2);
    assert.equal(dupCheck.ok, false);
    assert.match(dupCheck.reason, /duplicate id/);

    const badPrefix = validateUniqueIds([{ id: 'XX-001' }], 'RD-', 1);
    assert.equal(badPrefix.ok, false);
    assert.match(badPrefix.reason, /invalid id/);
  });

  it('enforces ICM L0/L1 Canonical Front Door wiring in AGENTS.md, CLAUDE.md, and architecture/CANONICAL-STATE.md', () => {
    const canonicalStatePath = path.join(ROOT, 'architecture', 'CANONICAL-STATE.md');
    const agentsMd = fs.readFileSync(path.join(ROOT, 'AGENTS.md'), 'utf8');
    const claudeMd = fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8');

    assert.ok(fs.existsSync(canonicalStatePath), 'architecture/CANONICAL-STATE.md must exist');
    const canonicalState = fs.readFileSync(canonicalStatePath, 'utf8');
    assert.ok(canonicalState.includes('architecture/ENFORCEMENT-AND-RD-LEDGER.json'), 'CANONICAL-STATE.md must route to ENFORCEMENT-AND-RD-LEDGER.json');
    assert.ok(canonicalState.includes('node scripts/ci/audit-enforcement-truth.mjs'), 'CANONICAL-STATE.md must route to audit-enforcement-truth.mjs');
    assert.ok(agentsMd.includes('architecture/CANONICAL-STATE.md'), 'AGENTS.md must point to architecture/CANONICAL-STATE.md');
    assert.ok(claudeMd.includes('architecture/CANONICAL-STATE.md'), 'CLAUDE.md must point to architecture/CANONICAL-STATE.md');
  });

  it('validates MULTI-LENS-RD-CORPUS.json (>= 20 items, valid T0-T8 evidence tiers, real codePaths on >= T3 items)', () => {
    const validTiers = new Set(['T0', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8']);
    const corpus = JSON.parse(fs.readFileSync(path.join(ATLAS_DIR, 'MULTI-LENS-RD-CORPUS.json'), 'utf8'));

    assert.equal(corpus.schema, 'keyflowos.rd-atlas.multi-lens-corpus.v1');
    const mlCheck = validateUniqueIds(corpus.items, 'ML-', 20);
    assert.equal(mlCheck.ok, true, mlCheck.reason);

    for (const item of corpus.items) {
      assert.ok(validTiers.has(item.evidenceTier), `${item.id} has invalid evidenceTier "${item.evidenceTier}"`);
      assert.ok(Array.isArray(item.codePaths), `${item.id} must declare codePaths array`);
      if (Number(item.evidenceTier.slice(1)) >= 3) {
        assert.ok(item.codePaths.length >= 1, `${item.id} (${item.evidenceTier}) must cite >= 1 real codePath`);
      }
      for (const rel of item.codePaths) {
        assert.ok(fs.existsSync(path.join(ROOT, rel)), `${item.id} cites missing codePath: ${rel}`);
      }
    }
  });

  it('validates ENFORCEMENT-AND-RD-LEDGER.json and live audit-enforcement-truth.mjs negative controls', async () => {
    const ledgerPath = path.join(ROOT, 'architecture', 'ENFORCEMENT-AND-RD-LEDGER.json');
    const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    assert.equal(ledger.schema, 'keyflowos.canonical.enforcement-and-rd-ledger.v1');
    assert.equal(ledger.constitution529Truth.totalClauses, 563);
    assert.ok(Array.isArray(ledger.codedButUnwiredRuntimeModulesOnMain));
    assert.ok(Array.isArray(ledger.activeParallelLanesRegistry) && ledger.activeParallelLanesRegistry.length >= 4);

    const { classifyConstitutionEntries, runEnforcementTruthAudit } = await import('./audit-enforcement-truth.mjs');
    const liveReport = runEnforcementTruthAudit(ROOT);
    assert.equal(liveReport.constitutionAudit.totalClauses, 563);
    assert.equal(liveReport.constitutionAudit.missingProductionFiles.length, 0, 'Zero ENFORCED_IN_CODE clauses may cite missing files');
    assert.equal(liveReport.constitutionAudit.jsonOnlyPaperGreen.length, 0, 'Zero ENFORCED_IN_CODE clauses may cite JSON/YAML-only files');
    assert.equal(liveReport.constitutionAudit.unwiredRuntimeFiles.length, 0, 'Zero ENFORCED_IN_CODE clauses may cite 0-caller unwired runtime files');
    assert.equal(liveReport.constitutionAudit.testOrFixtureOnlyProductionFiles.length, 0, 'Zero ENFORCED_IN_CODE clauses may cite test/fixture-only productionFiles');
    assert.ok(liveReport.rdAtlas.multiLensItems >= 20, 'Live audit must read >= 20 Multi-Lens corpus items');

    // Negative controls: auditor must catch unwired runtime files, test-only, and JSON-only paper-green files
    const syntheticSources = new Map([
      ['apps/server/src/modules/fake/orphan-guard.ts', 'export function orphanGuard() { return true; }'],
      ['apps/server/src/modules/fake/live-caller.ts', 'import { realGuard } from "./real-guard"; export const x = realGuard();'],
      ['apps/server/src/modules/fake/real-guard.ts', 'export function realGuard() { return true; }'],
    ]);
    const syntheticAudit = classifyConstitutionEntries(
      [
        { ruleId: 'SYN-WIRED', status: 'ENFORCED_IN_CODE', productionFiles: ['apps/server/src/modules/fake/real-guard.ts'] },
        { ruleId: 'SYN-UNWIRED', status: 'ENFORCED_IN_CODE', productionFiles: ['apps/server/src/modules/fake/orphan-guard.ts'] },
        { ruleId: 'SYN-JSON-ONLY', status: 'ENFORCED_IN_CODE', productionFiles: ['packages/shared/constitution/POLICY-PACK.json'] },
        { ruleId: 'SYN-TEST-ONLY', status: 'ENFORCED_IN_CODE', productionFiles: ['apps/server/src/modules/fake/fake.spec.ts'] },
      ],
      syntheticSources,
      ROOT,
    );
    assert.equal(syntheticAudit.wiredRuntimeAppOrPkg, 1);
    assert.equal(syntheticAudit.unwiredRuntimeFiles.length, 1);
    assert.equal(syntheticAudit.unwiredRuntimeFiles[0].ruleId, 'SYN-UNWIRED');
    assert.equal(syntheticAudit.jsonOnlyPaperGreen.length, 1);
    assert.equal(syntheticAudit.jsonOnlyPaperGreen[0].ruleId, 'SYN-JSON-ONLY');
    assert.equal(syntheticAudit.testOrFixtureOnlyProductionFiles.length, 1);
    assert.equal(syntheticAudit.testOrFixtureOnlyProductionFiles[0].ruleId, 'SYN-TEST-ONLY');
  });
});
