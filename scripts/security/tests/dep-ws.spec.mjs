/**
 * V1-FU-WS-ADVISORY (D-331, D-332; the blocking dependency audit of P317b):
 * `pnpm audit --audit-level high` reports a high advisory for ws
 * `>=8.0.0 <8.23.0` (GHSA-37g9-w4hg-h9qr: memory exhaustion through unbounded
 * automatic pong responses), patched in 8.23.0. It was published on
 * 2026-12-01 and failed the Security Scan of every head from then on
 * (first seen in merge-queue run 46734038784).
 *
 * Paths at main 90c3d61b7 or later (2026-12-01), from the lockfile: ws 8.21.0
 * under jsdom; ws 8.21.1 under socket.io-adapter (the server's realtime
 * gateway), openai, @supabase/realtime-js, @livekit/agents and its openai
 * plugin, and @storybook/core; ws 8.23.1 already resolved under engine.io.
 * apps/server also declares ws directly (^8.21.1 before this packet). The
 * declared floor moves to 8.23.0, and a range-scoped root override holds the
 * transitive consumers, as P305a holds minimatch and
 * V1-FU-CROSS-SPAWN-ADVISORY holds cross-spawn. The range leaves any other
 * major line alone.
 *
 * What it holds:
 *   1. every ws the lockfile resolves in the 8.x line is >= 8.23.0;
 *   2. the root override that keeps it there is present, so removing it fails
 *      here and not at the next lockfile regeneration;
 *   3. the server's own declared range does not admit a version below 8.23.0.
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

/** The 8.x versions in `versions` that the advisory covers (below 8.23.0, prereleases of 8.23.0 included). */
function vulnerable(versions) {
  return versions.filter((v) => {
    const n = nums(v);
    if (n[0] !== 8) return false;
    const order = cmp(n, [8, 23, 0]);
    return order < 0 || (order === 0 && v.includes('-'));
  });
}

test('the reader finds ws in packages and snapshots keys only, and flags 8.x below 8.23.0 (negative control)', () => {
  const sample = [
    "lockfileVersion: '9.0'",
    'overrides:',
    '  ws@>=8.0.0 <8.23.0: ^8.23.0',
    'packages:',
    '  ws@7.5.14:',
    '    resolution: {}',
    '  ws@8.21.1:',
    '    resolution: {}',
    '  ws@8.23.1:',
    '    resolution: {}',
    "  '@types/ws@8.18.1':",
    '    resolution: {}',
    '  jws@4.0.1:',
    '    resolution: {}',
    'snapshots:',
    '  ws@8.21.1(bufferutil@4.0.9):',
    '    optionalDependencies:',
    '      bufferutil: 4.0.9',
    '  engine.io@6.6.10:',
    '    dependencies:',
    '      ws: 8.21.0',
  ].join('\n');
  assert.deepEqual(resolved('ws', sample), ['7.5.14', '8.21.1', '8.23.1']);
  assert.deepEqual(vulnerable(['7.5.14', '8.21.1', '8.23.1']), ['8.21.1']);
  assert.deepEqual(vulnerable(['8.0.0', '8.22.2', '8.23.0-rc.1', '8.23.0', '8.23.1', '9.0.0', '7.5.14']), [
    '8.0.0',
    '8.22.2',
    '8.23.0-rc.1',
  ]);
});

test('the lockfile resolves no ws 8.x below 8.23.0 (GHSA-37g9-w4hg-h9qr)', () => {
  const versions = resolved('ws');
  assert.ok(versions.length > 0, 'ws is resolved (engine.io and socket.io need it)');
  const low = vulnerable(versions);
  assert.deepEqual(low, [], `ws 8.x below 8.23.0 still resolved: ${low.join(', ')}`);
});

test('the root override that raises ws 8.x below 8.23.0 stays', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.pnpm?.overrides?.['ws@>=8.0.0 <8.23.0'], '^8.23.0');
});

test("the server's declared ws range starts at 8.23.0 or later", () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'apps', 'server', 'package.json'), 'utf8'));
  const declared = pkg.dependencies?.ws;
  assert.match(declared ?? '', /^\^8\.\d+\.\d+$/, `apps/server declares ws as a caret 8.x range (found ${declared})`);
  assert.ok(cmp(nums(declared.slice(1)), [8, 23, 0]) >= 0, `apps/server declares ws ${declared}, which admits a version below 8.23.0`);
});
