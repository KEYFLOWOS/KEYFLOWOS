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
});
