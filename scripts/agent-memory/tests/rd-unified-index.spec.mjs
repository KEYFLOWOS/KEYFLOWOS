import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildUnifiedRdIndex, verifyUnifiedRdIndex } from '../../rd/unified-rd-index.mjs';

function makeTempFixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-wg05-'));
  const dossiersDir = path.join(root, 'architecture/rd-atlas/dossiers');
  const rndDir = path.join(root, 'docs/reconstruction/rnd');
  fs.mkdirSync(dossiersDir, { recursive: true });
  fs.mkdirSync(rndDir, { recursive: true });

  const validDossier = {
    id: 'RD-DOSSIER-900-FIXTURE',
    title: 'Fixture R&D Dossier',
    evidenceTier: 'T2',
    createdUtc: '2026-12-23T00:00:00Z',
    horizons: {
      h1Floor: { pattern: 'baseline', whyInsufficient: 'manual' },
      h2Frontier: 'automated policy compiler',
      h3KeyflowSynthesis: 'deterministic unified index',
    },
    negativeAndBypassControls: [
      { id: 'NC-1', name: 'first negative control' },
      { id: 'NC-2', name: 'second negative control' },
    ],
  };

  fs.writeFileSync(
    path.join(dossiersDir, 'RD-DOSSIER-900-FIXTURE.json'),
    JSON.stringify(validDossier, null, 2),
    'utf8',
  );
  fs.writeFileSync(
    path.join(rndDir, 'RND-FIXTURE-A.md'),
    `# RND-FIXTURE-A: deterministic sample record\n\nGap R&D record under D-398.\n${'Evidence details. '.repeat(20)}\n`,
    'utf8',
  );

  return { root, dossiersDir, rndDir, validDossier };
}

test('WG-05 live repo unified R&D index compiles cleanly across RD-GATE-01 dossiers and D-398 records', () => {
  const result = verifyUnifiedRdIndex();
  assert.equal(result.ok, true, `Expected live repo unified R&D index to pass, got issues: ${result.issues.join('; ')}`);
  assert.ok(result.dossiersCount >= 3, `Expected >= 3 RD-DOSSIER-*.json files, got ${result.dossiersCount}`);
  assert.ok(result.rndMarkdownCount >= 30, `Expected >= 30 RND-*.md files, got ${result.rndMarkdownCount}`);
  assert.equal(result.totalRecords, result.dossiersCount + result.rndMarkdownCount);
  assert.equal(result.duplicateIds.length, 0);
  assert.match(result.manifestSha256, /^[0-9a-f]{64}$/);
});

test('NC-WG-05a: duplicate canonical ID across dossiers fails closed', () => {
  const { root, dossiersDir, rndDir, validDossier } = makeTempFixture();
  try {
    fs.writeFileSync(
      path.join(dossiersDir, 'RD-DOSSIER-901-DUP.json'),
      JSON.stringify({ ...validDossier, title: 'Duplicate ID Dossier' }, null, 2),
      'utf8',
    );
    const res = verifyUnifiedRdIndex({ repoRoot: root, dossiersDir, rndDir });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((msg) => msg.includes('DUPLICATE_RD_ID')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('NC-WG-05b: stub or mismatched H1 RND markdown record fails closed', () => {
  const { root, dossiersDir, rndDir } = makeTempFixture();
  try {
    fs.writeFileSync(path.join(rndDir, 'RND-STUB.md'), '# WRONG-HEADING\nToo short.\n', 'utf8');
    const res = verifyUnifiedRdIndex({ repoRoot: root, dossiersDir, rndDir });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((msg) => msg.includes('must begin with canonical ID')));
    assert.ok(res.issues.some((msg) => msg.includes('markdown body too short')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('NC-WG-05c: dossier with fewer than 2 negativeAndBypassControls fails closed', () => {
  const { root, dossiersDir, rndDir, validDossier } = makeTempFixture();
  try {
    fs.writeFileSync(
      path.join(dossiersDir, 'RD-DOSSIER-902-WEAK.json'),
      JSON.stringify(
        {
          ...validDossier,
          id: 'RD-DOSSIER-902-WEAK',
          negativeAndBypassControls: [{ id: 'NC-ONLY-ONE' }],
        },
        null,
        2,
      ),
      'utf8',
    );
    const res = verifyUnifiedRdIndex({ repoRoot: root, dossiersDir, rndDir });
    assert.equal(res.ok, false);
    assert.ok(res.issues.some((msg) => msg.includes('at least 2 negativeAndBypassControls')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('NC-WG-05d: manifestSha256 is deterministic across runs and changes when any R&D artifact mutates', () => {
  const { root, dossiersDir, rndDir } = makeTempFixture();
  try {
    const a = buildUnifiedRdIndex({ repoRoot: root, dossiersDir, rndDir });
    const b = buildUnifiedRdIndex({ repoRoot: root, dossiersDir, rndDir });
    assert.equal(a.manifestSha256, b.manifestSha256);

    fs.appendFileSync(path.join(rndDir, 'RND-FIXTURE-A.md'), '\nAdditional verified finding.\n', 'utf8');
    const c = buildUnifiedRdIndex({ repoRoot: root, dossiersDir, rndDir });
    assert.notEqual(a.manifestSha256, c.manifestSha256);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
