/**
 * V1-FU-DOMUTILS-ADVISORY (D-331, D-403; the blocking dependency audit of P317b):
 * `pnpm audit --audit-level high` reports two high advisories for domutils
 * `>=1.3.0 <=4.0.2` (GHSA-42h4-gpjh-8xhf: excessive CPU in removeSubsets();
 * GHSA-67qx-9g9r-35qr: nested feed items multiply media objects in getFeed()),
 * both patched in 4.1.0.
 *
 * Transitive consumers on main include `@types/sanitize-html -> htmlparser2 -> domutils`
 * and `resend -> @react-email/render -> html-to-text -> htmlparser2 -> domutils`.
 * A range-scoped root override (`domutils@>=1.3.0 <4.1.0: ^4.1.0`) holds every
 * transitive consumer at 4.1.0 or newer without altering unrelated packages.
 *
 * What this spec holds:
 *   1. Negative control: reader flags domutils versions >=1.3.0 <4.1.0 (and 4.1.0 prereleases).
 *   2. Every domutils resolved in pnpm-lock.yaml is >= 4.1.0.
 *   3. The root pnpm.overrides pin stays in package.json so removing it fails here.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const LOCK = readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8');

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

/** Versions covered by GHSA-42h4-gpjh-8xhf / GHSA-67qx-9g9r-35qr (>=1.3.0 and <4.1.0). */
function vulnerable(versions) {
  return versions.filter((v) => {
    const n = nums(v);
    if (cmp(n, [1, 3, 0]) < 0) return false;
    const order = cmp(n, [4, 1, 0]);
    return order < 0 || (order === 0 && v.includes('-'));
  });
}

test('the reader finds domutils in packages and snapshots keys only, and flags >=1.3.0 <4.1.0 (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'overrides:',
    '  domutils@>=1.3.0 <4.1.0: ^4.1.0',
    'packages:',
    '  domutils@3.2.2:',
    '    resolution: {}',
    '  domutils@4.1.0:',
    '    resolution: {}',
    '  other-domutils@3.0.0:',
    '    resolution: {}',
    'snapshots:',
    '  domutils@3.2.2:',
    '    dependencies: {}',
  ].join('\n');
  assert.deepEqual(resolved('domutils', sample), ['3.2.2', '4.1.0']);
  assert.deepEqual(vulnerable(['1.2.0', '1.3.0', '3.2.2', '4.0.2', '4.1.0-rc.1', '4.1.0', '4.2.0']), [
    '1.3.0',
    '3.2.2',
    '4.0.2',
    '4.1.0-rc.1',
  ]);
});

test('the lockfile resolves no domutils in >=1.3.0 <4.1.0 (GHSA-42h4-gpjh-8xhf, GHSA-67qx-9g9r-35qr)', () => {
  const versions = resolved('domutils');
  assert.ok(versions.length > 0, 'domutils is resolved transitively');
  const bad = vulnerable(versions);
  assert.deepEqual(bad, [], `vulnerable domutils versions still resolved: ${bad.join(', ')}`);
});

test('the root override that raises domutils >=1.3.0 <4.1.0 to ^4.1.0 stays', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.pnpm?.overrides?.['domutils@>=1.3.0 <4.1.0'], '^4.1.0');
});
