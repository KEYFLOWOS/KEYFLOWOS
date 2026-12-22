/**
 * FU-KMA-MT07-PART-A-MANIFEST:
 * Verifies docs/key/mission-acceptance-criteria.json (MT-07-AUTHORITY) and
 * docs/key/MISSION-ACCEPTANCE-CRITERIA.md section 4 match the programme plan's
 * KMA-MT-07-AUTHORITY (part A): required_proof_level 5, depends_on
 * KMA-01-HARNESS + H1-E4-ENFORCE-EXPENSES + H1-E4-ENFORCE-PROCUREMENT, and
 * negative control at the service door (D-399 (2)).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const manifestPath = path.join(root, 'docs/key/mission-acceptance-criteria.json');
const docPath = path.join(root, 'docs/key/MISSION-ACCEPTANCE-CRITERIA.md');
const planPath = path.join(root, 'docs/reconstruction/PROGRAMME-PLAN-001.json');

test('FU-KMA-MT07-PART-A-MANIFEST: MT-07-AUTHORITY manifest record matches PROGRAMME-PLAN-001 part A', () => {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
  const mt07 = manifest.tests.find((t) => t.id === 'MT-07-AUTHORITY');
  const planPacket = plan.packets.find((p) => p.id === 'KMA-MT-07-AUTHORITY');

  assert.ok(mt07, 'MT-07-AUTHORITY entry must exist in mission-acceptance-criteria.json');
  assert.ok(planPacket, 'KMA-MT-07-AUTHORITY packet must exist in PROGRAMME-PLAN-001.json');

  assert.equal(mt07.required_proof_level, 5);
  assert.deepEqual(mt07.depends_on, planPacket.depends_on);
  assert.match(mt07.negative_control, /service-door|service door/i);
  assert.match(mt07.claim, /chat and scheduled/i);
  assert.doesNotMatch(mt07.depends_on.join(','), /S2-E4-AUTHORITY-MATRIX-ANTISPLIT|IA-012/);
});

test('FU-KMA-MT07-PART-A-MANIFEST: MISSION-ACCEPTANCE-CRITERIA.md section 4 matches part A', () => {
  const md = fs.readFileSync(docPath, 'utf8');
  const start = md.indexOf('### MT-07 Authority');
  const end = md.indexOf('### MT-08 Execution');
  assert.ok(start !== -1 && end > start, 'MT-07 section 4 heading must exist');
  const sec = md.slice(start, end);

  assert.match(sec, /H1-E4-ENFORCE-EXPENSES/);
  assert.match(sec, /H1-E4-ENFORCE-PROCUREMENT/);
  assert.match(sec, /L5/);
  assert.match(sec, /service-door|service door/i);
  assert.match(sec, /KMA-MT-07B-AUTHORITY-ALL-ENTRIES/);
});
