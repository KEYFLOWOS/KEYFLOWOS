/**
 * B-Wave 3 (BOTTLENECK-OS-01): Verifies split `.tsbuildinfo` caches
 * (`server`, `server-tests`, `web`) and incremental shard flags in
 * `scripts/typecheck-server-tests.mjs`.
 *
 * Pure Node 22 built-ins only.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildShardTsBuildInfoPath,
  buildTscShardArgs,
} from '../typecheck-server-tests.mjs';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('B-Wave 3: Split .tsbuildinfo caches & incremental typecheck:tests', () => {
  it('generates deterministic per-shard .tsbuildinfo paths and incremental tsc args', () => {
    const p1 = buildShardTsBuildInfoPath(0, '/tmp/tsb');
    const p2 = buildShardTsBuildInfoPath(3, '/tmp/tsb');
    assert.ok(p1.endsWith(path.join('tsb', 'shard-1.tsbuildinfo')));
    assert.ok(p2.endsWith(path.join('tsb', 'shard-4.tsbuildinfo')));

    const args = buildTscShardArgs('/tmp/tsconfig.shard-1.json', p1);
    assert.deepEqual(args, [
      '-p',
      '/tmp/tsconfig.shard-1.json',
      '--noEmit',
      '--incremental',
      '--tsBuildInfoFile',
      p1,
    ]);
  });

  it('ci-cd.yml defines three independent split .tsbuildinfo caches for server, server-tests, and web', () => {
    const ciText = fs.readFileSync(
      path.join(ROOT, '.github', 'workflows', 'ci-cd.yml'),
      'utf8',
    );
    const doc = parseYaml(ciText);
    const steps = doc?.jobs?.['lint-and-typecheck']?.steps ?? [];
    const cacheSteps = steps.filter((s) =>
      String(s?.uses ?? '').startsWith('actions/cache@'),
    );
    const keys = cacheSteps.map((s) => String(s?.with?.key ?? ''));

    assert.ok(
      keys.some((k) => k.startsWith('tsc-check-server-v1-')),
      'Expected split server .tsbuildinfo cache key',
    );
    assert.ok(
      keys.some((k) => k.startsWith('tsc-check-server-tests-v1-')),
      'Expected split server-tests .tsbuildinfo cache key',
    );
    assert.ok(
      keys.some((k) => k.startsWith('tsc-check-web-v1-')),
      'Expected split web .tsbuildinfo cache key',
    );
  });
});
