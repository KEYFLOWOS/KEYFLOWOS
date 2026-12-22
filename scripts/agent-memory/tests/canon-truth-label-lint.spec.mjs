import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintCanonDocument, lintCanonRepo, TRUTH_LABELS } from '../canon-truth-label-lint.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'canon-truth-label-lint.mjs');

test('CTL-01 (negative control): a canon fixture with no Status line is flagged', () => {
  const errors = lintCanonDocument('docs/canon/fixture.md', '# Fixture\n\nNo status header here.\n', {
    requireHeaderStatus: true,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /missing header "Status:" line/i);
});

test('CTL-02 (negative control): a Status line without a recognized truth label is flagged', () => {
  const errors = lintCanonDocument('docs/canon/fixture.md', '# Fixture\n\nStatus: DRAFT (2026-12-19)\n', {
    requireHeaderStatus: true,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /missing recognized truth label/i);
});

test('CTL-03 (negative control): a Status line without an ISO date is flagged', () => {
  const errors = lintCanonDocument('docs/canon/fixture.md', '# Fixture\n\nStatus: [IMPLEMENTED]\n', {
    requireHeaderStatus: true,
  });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /missing ISO date/i);
});

test('CTL-04 (control): bracketed and unbracketed truth labels with ISO dates pass; fenced code blocks are ignored', () => {
  for (const label of TRUTH_LABELS) {
    assert.deepEqual(
      lintCanonDocument('docs/canon/ok.md', `# Doc\n\nStatus: [${label}] (2026-12-19)\n`, { requireHeaderStatus: true }),
      [],
      `bracketed ${label} must pass`,
    );
    assert.deepEqual(
      lintCanonDocument('docs/canon/ok.md', `# Doc\n\nStatus: ${label} v1.0 (2026-12-19)\n`, { requireHeaderStatus: true }),
      [],
      `bare ${label} must pass`,
    );
  }
  const withFence = '# Doc\n\nStatus: HISTORICAL (2026-09-24)\n\n```text\nStatus: unlabelled inside fence\n```\n';
  assert.deepEqual(lintCanonDocument('docs/canon/fenced.md', withFence, { requireHeaderStatus: true }), []);
});

test('CTL-05 (live gate): every canon and product status document in the repo passes truth-label lint', () => {
  const { checkedFiles, errors } = lintCanonRepo(ROOT);
  assert.ok(checkedFiles.filter((f) => f.startsWith('docs/canon/')).length >= 3, 'scanned at least 3 docs/canon files');
  assert.deepEqual(errors, []);
});

test('CTL-06 (CLI end-to-end): exits 0 on repo root and exits 1 on a temp repo with an unlabelled canon fixture', () => {
  const ok = spawnSync(process.execPath, [SCRIPT, '--root', ROOT], { encoding: 'utf8' });
  assert.equal(ok.status, 0, `${ok.stdout}${ok.stderr}`);
  assert.match(ok.stdout, /0 violations/);

  const tmp = mkdtempSync(join(tmpdir(), 'canon-lint-'));
  try {
    mkdirSync(join(tmp, 'docs/canon'), { recursive: true });
    writeFileSync(join(tmp, 'docs/canon/bad.md'), '# Unlabelled\n\nStatus: WIP\n');
    const bad = spawnSync(process.execPath, [SCRIPT, '--root', tmp], { encoding: 'utf8' });
    assert.equal(bad.status, 1, 'unlabelled fixture must exit 1');
    assert.match(bad.stderr, /missing recognized truth label/i);
    assert.match(bad.stderr, /missing ISO date/i);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
