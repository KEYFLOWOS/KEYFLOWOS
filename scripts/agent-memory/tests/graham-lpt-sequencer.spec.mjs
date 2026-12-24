import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createGrahamLptSequencer,
  loadTimingsMap,
  partitionSpecsGrahamLpt,
} from '../../ci/graham-lpt-sequencer.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function gitLsFiles(subdir) {
  return execFileSync('git', ['ls-files', '--', subdir], { cwd: ROOT, encoding: 'utf8' })
    .split(/\r?\n/)
    .filter((f) => /\.(spec|test)\.[cm]?[jt]sx?$/.test(f) && !/(?:^|\/)(?:dist|node_modules)\//.test(f))
    .sort();
}

describe('BOTTLENECK-OS-01 / B-Wave 2: Graham LPT Vitest Sequencer & Real Suite Proofs', () => {
  it('loads committed scripts/ci/vitest-timings.json with >= 1,200 real measured server files', () => {
    const timings = loadTimingsMap(path.join(ROOT, 'scripts', 'ci', 'vitest-timings.json'));
    const count = Object.keys(timings).length;
    assert.ok(count >= 1200, `Expected >= 1200 measured files in vitest-timings.json, got ${count}`);
    assert.ok(
      timings['apps/server/test/bank-token-encryption.integration.test.ts'] > 60_000,
      'Must capture real heavy outlier bank-token-encryption.integration.test.ts',
    );
  });

  it('produces an exact disjoint exhaustive partition across all real apps/server integration tests and isolates heavy outliers', () => {
    const timings = loadTimingsMap(path.join(ROOT, 'scripts', 'ci', 'vitest-timings.json'));
    const integrationFiles = gitLsFiles('apps/server').filter((f) => /\.integration\.test\.ts$/.test(f));
    assert.ok(integrationFiles.length >= 100);

    const specs = integrationFiles.map((rel) => ({ moduleId: path.join(ROOT, rel), rel }));
    const seen = new Set();
    const shardLoads = [];
    const shardSets = [];

    for (let s = 1; s <= 4; s += 1) {
      const slice = partitionSpecsGrahamLpt(specs, {
        shardIndex: s,
        shardCount: 4,
        timingsMap: timings,
        repoRoot: ROOT,
      });
      const set = new Set();
      let load = 0;
      for (const item of slice) {
        assert.equal(seen.has(item.rel), false, `Duplicate file across shards: ${item.rel}`);
        seen.add(item.rel);
        set.add(item.rel);
        load += timings[item.rel] || 10_000;
      }
      shardLoads.push(load);
      shardSets.push(set);
    }

    assert.equal(seen.size, integrationFiles.length, 'Union of 4 shards must equal 100% of integration tests');

    // Heavy monster bank-token-encryption (369s) must NOT share a shard with schema-sync-path (85s) or ai-memory-copies (70s)
    const heavy1 = 'apps/server/test/bank-token-encryption.integration.test.ts';
    const heavy2 = 'apps/server/test/schema-sync-path.integration.test.ts';
    const heavy3 = 'apps/server/test/ai-memory-copies-rewrite.integration.test.ts';
    const s1 = shardSets.findIndex((set) => set.has(heavy1));
    const s2 = shardSets.findIndex((set) => set.has(heavy2));
    const s3 = shardSets.findIndex((set) => set.has(heavy3));
    assert.notEqual(s1, s2, 'Top 2 heaviest integration suites must be on different shards');
    assert.notEqual(s1, s3, 'Heaviest suite must not share a shard with 3rd heaviest suite');

    // Total load balance: 2nd-4th shards must be tightly balanced within 1.15x of each other
    const nonMonsterLoads = shardLoads.filter((_, idx) => idx !== s1);
    const maxOther = Math.max(...nonMonsterLoads);
    const minOther = Math.min(...nonMonsterLoads);
    assert.ok(
      maxOther / minOther <= 1.15,
      `Non-monster integration shards should balance <= 1.15x, got ${(maxOther / minOther).toFixed(3)}x (${shardLoads.join(', ')})`,
    );
  });

  it('produces an exact disjoint exhaustive partition across all 765 real apps/web/src unit specs', () => {
    const webFiles = gitLsFiles('apps/web/src');
    assert.ok(webFiles.length >= 700, `Expected >= 700 web unit specs, got ${webFiles.length}`);

    const specs = webFiles.map((rel) => ({ moduleId: path.join(ROOT, rel), rel }));
    const seen = new Set();
    const counts = [];
    for (let s = 1; s <= 4; s += 1) {
      const slice = partitionSpecsGrahamLpt(specs, {
        shardIndex: s,
        shardCount: 4,
        timingsMap: {},
        repoRoot: ROOT,
      });
      counts.push(slice.length);
      for (const item of slice) {
        assert.equal(seen.has(item.rel), false, `Duplicate web spec across shards: ${item.rel}`);
        seen.add(item.rel);
      }
    }
    assert.equal(seen.size, webFiles.length, 'Union of 4 web shards must equal 100% of apps/web/src specs');
    assert.ok(Math.min(...counts) >= 100, `Every web shard must receive substantive work: ${counts.join(', ')}`);
  });

  it('NC-LPT-ORDER-INVARIANT: reversed input order produces bit-identical shard membership', async () => {
    const fakeBase = class {
      constructor(ctx) {
        this.ctx = ctx;
      }
      async sort(files) {
        return files;
      }
    };
    const Sequencer = createGrahamLptSequencer(fakeBase, {
      repoRoot: ROOT,
      timingsPath: path.join(ROOT, 'scripts', 'ci', 'vitest-timings.json'),
    });
    const seq = new Sequencer({ config: { shard: { index: 2, count: 4 } } });
    const files = gitLsFiles('apps/server/src').slice(0, 60).map((rel) => ({
      moduleId: path.join(ROOT, rel),
    }));
    const forward = (await seq.shard(files)).map((f) => f.moduleId);
    const reversed = (await seq.shard([...files].reverse())).map((f) => f.moduleId);
    assert.deepEqual(forward, reversed, 'Shard partition must be invariant to filesystem discovery order');
  });

  it('wires GrahamLptSequencer into server integration, server unit, and web vitest configs', () => {
    for (const rel of [
      'apps/server/vitest.integration.config.ts',
      'apps/server/vitest.unit.config.ts',
      'apps/web/vitest.config.ts',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      assert.match(src, /createGrahamLptSequencer/, `${rel} must use createGrahamLptSequencer`);
      assert.match(src, /sequencer:\s*GrahamLptSequencer/, `${rel} must register GrahamLptSequencer`);
    }
  });
});
