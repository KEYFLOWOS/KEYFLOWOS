/**
 * V1-FU-DOMPURIFY-ADVISORY (D-331, D-332; the blocking dependency audit of P317b):
 * `pnpm audit --audit-level high` reports a high advisory for dompurify
 * `<3.5.0` (GHSA-hrxw-jjj6-2g2j: SAFE_FOR_TEMPLATES bypass through a nested
 * form element), patched in 3.5.0. It failed the Security Scan of PR #440 on
 * 2026-12-04 (job 144740913392), a docs-only head, so it fails every head.
 *
 * Path at main d4e188fa5, from the lockfile: dompurify 3.4.2, held there by the
 * root override `dompurify: ^3.4.0` and reached by the web app through
 * isomorphic-dompurify 3.12.0 and by jspdf 4.2.1. The override's floor
 * moves to 3.5.0, as V1-FU-WS-ADVISORY moved ws.
 *
 * What it holds:
 *   1. every dompurify the lockfile resolves is >= 3.5.0;
 *   2. the root override that keeps it there admits nothing below 3.5.0, so
 *      lowering it fails here and not at the next lockfile regeneration.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const LOCK = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');
const FLOOR = [3, 5, 0];

function cmp(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}
function nums(v) {
  return v.split(/[-+]/)[0].split('.').map((n) => Number(n));
}

/** Every resolved version of `name` in the keys of `lock`'s packages and snapshots sections. */
function resolved(name, lock = LOCK) {
  const start = lock.indexOf('\npackages:\n');
  assert.ok(start >= 0, 'pnpm-lock.yaml has a top-level packages: section');
  const esc = name.replace(/[/@.-]/g, (c) => `\\${c}`);
  const re = new RegExp(`^  '?${esc}@(\\d+\\.\\d+\\.\\d+[^:('\\s]*)`, 'gm');
  return [...new Set([...lock.slice(start).matchAll(re)].map((m) => m[1]))];
}

/** The versions in `versions` that the advisory covers (below 3.5.0, prereleases of 3.5.0 included). */
function vulnerable(versions) {
  return versions.filter((v) => {
    const order = cmp(nums(v), FLOOR);
    return order < 0 || (order === 0 && v.includes('-'));
  });
}

test('the reader finds dompurify in packages and snapshots keys only, and flags below 3.5.0 (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'overrides:',
    '  dompurify: ^3.5.0',
    'packages:',
    '  dompurify@3.4.2:',
    '    resolution: {}',
    '  dompurify@3.5.1:',
    '    resolution: {}',
    '  isomorphic-dompurify@3.12.0:',
    '    resolution: {}',
    "  '@types/dompurify@3.0.5':",
    '    resolution: {}',
    'snapshots:',
    '  isomorphic-dompurify@3.12.0(@noble/hashes@1.8.0):',
    '    dependencies:',
    '      dompurify: 3.4.2',
  ].join('\n');
  assert.deepEqual(resolved('dompurify', sample), ['3.4.2', '3.5.1']);
  assert.deepEqual(vulnerable(['2.5.8', '3.4.2', '3.5.0-rc.1', '3.5.0', '3.5.1', '4.0.0']), ['2.5.8', '3.4.2', '3.5.0-rc.1']);
});

test('the lockfile resolves no dompurify below 3.5.0 (GHSA-hrxw-jjj6-2g2j)', () => {
  const versions = resolved('dompurify');
  assert.ok(versions.length > 0, 'dompurify is resolved (the web app sanitises HTML with it)');
  const low = vulnerable(versions);
  assert.deepEqual(low, [], `dompurify below 3.5.0 still resolved: ${low.join(', ')}`);
});

test('the root override that holds dompurify admits nothing below 3.5.0', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const declared = pkg.pnpm?.overrides?.dompurify;
  assert.match(declared ?? '', /^\^\d+\.\d+\.\d+$/, `the root override is a caret range (found ${declared})`);
  assert.ok(cmp(nums(declared.slice(1)), FLOOR) >= 0, `the root override ${declared} admits a version below 3.5.0`);
});
