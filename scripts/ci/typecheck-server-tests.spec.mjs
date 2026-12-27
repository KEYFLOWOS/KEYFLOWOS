/**
 * B-Wave 3 (BOTTLENECK-OS-01): Verifies split `.tsbuildinfo` caches
 * (`server`, `server-tests`, `web`) and incremental shard config layout in
 * `apps/server/tsconfig.test.json` + `scripts/typecheck-server-tests.mjs`.
 *
 * Pure Node 22 built-ins only.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildShardConfigPath,
  buildShardTsBuildInfoPath,
} from '../typecheck-server-tests.mjs';
import { parseYaml } from '../agent-control/lib/yaml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('B-Wave 3: Split .tsbuildinfo caches & incremental typecheck:tests', () => {
  it('enables incremental mode in apps/server/tsconfig.test.json and deterministic shard paths', () => {
    const tsconfig = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'apps', 'server', 'tsconfig.test.json'), 'utf8'),
    );
    assert.equal(tsconfig?.compilerOptions?.incremental, true);

    const cfg1 = buildShardConfigPath(0, '/tmp/tsb');
    const info1 = buildShardTsBuildInfoPath(0, '/tmp/tsb');
    assert.ok(cfg1.endsWith(path.join('tsb', 'tsconfig.shard-1.json')));
    assert.ok(info1.endsWith(path.join('tsb', 'tsconfig.shard-1.tsbuildinfo')));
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
