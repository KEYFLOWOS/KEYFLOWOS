/**
 * CI-SPEED-02D: Tests and negative controls for Graham's LPT Vitest shard planner
 * (`scripts/ci/plan-vitest-shards.mjs`) and `verify-vitest-shards.mjs --exclude-web-e2e`.
 *
 * Pure Node 22 built-ins only (runs before `pnpm install` in ci-cd.yml).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_TIMINGS_PATH,
  loadTimingsMap,
  partitionLpt,
  selectLptShard,
} from './plan-vitest-shards.mjs';
import { verifyShards } from './verify-vitest-shards.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

describe('CI-SPEED-02D: Graham LPT Vitest shard planner & web shard verification', () => {
  it('partitions files exhaustively and disjointly across 1..8 shards, including newly added unprofiled files', () => {
    const files = Array.from({ length: 37 }, (_, i) => ({
      key: `apps/web/src/f-${String(i).padStart(2, '0')}.test.tsx`,
      value: `apps/web/src/f-${String(i).padStart(2, '0')}.test.tsx`,
    }));
    const timings = {
      'apps/web/src/f-00.test.tsx': 45_000,
      'apps/web/src/f-01.test.tsx': 32_000,
      'apps/web/src/f-02.test.tsx': 28_000,
      'apps/web/src/f-03.test.tsx': 19_000,
      // f-04..f-36 deliberately omitted (brand-new files!)
    };

    for (const shardCount of [1, 2, 3, 4, 6, 8]) {
      const seen = new Set();
      for (let shardIndex = 1; shardIndex <= shardCount; shardIndex += 1) {
        const slice = selectLptShard(files, { shardIndex, shardCount, timings, defaultMs: 2500 });
        for (const f of slice) {
          assert.equal(seen.has(f), false, `duplicate file ${f} for shardCount=${shardCount}`);
          seen.add(f);
        }
      }
      assert.equal(seen.size, files.length, `all ${files.length} files must be assigned for shardCount=${shardCount}`);
    }
  });

  it('balances heavy files across shards and respects shardBiasMs for e2e/smoke overhead on shards 1 & 2', () => {
    const items = [
      { key: 'a.test.ts', value: 'a.test.ts' },
      { key: 'b.test.ts', value: 'b.test.ts' },
      { key: 'c.test.ts', value: 'c.test.ts' },
      { key: 'd.test.ts', value: 'd.test.ts' },
      { key: 'e.test.ts', value: 'e.test.ts' },
      { key: 'f.test.ts', value: 'f.test.ts' },
    ];
    const timings = {
      'a.test.ts': 60_000,
      'b.test.ts': 55_000,
      'c.test.ts': 50_000,
      'd.test.ts': 45_000,
      'e.test.ts': 30_000,
      'f.test.ts': 25_000,
    };

    // Without bias: max load should be tightly balanced
    const unbiased = partitionLpt(items, { shardCount: 4, timings });
    assert.ok(Math.max(...unbiased.loads) <= 75_000, `expected balanced makespan <= 75s, got ${unbiased.loads}`);

    // With +90s bias on shard 1 (simulating test:e2e): heaviest files must land on shards 2, 3, 4 first!
    const biased = partitionLpt(items, { shardCount: 4, timings, shardBiasMs: [90_000, 15_000, 0, 0] });
    assert.equal(biased.bins[0].includes('a.test.ts'), false, 'shard 1 with +90s bias must not absorb the heaviest integration suite');
    assert.equal(biased.bins.flat().length, items.length);
  });

  it('negative controls: rejects invalid shardIndex/shardCount and falls back cleanly on missing/malformed timings JSON', () => {
    const items = [{ key: 'x.spec.ts', value: 'x.spec.ts' }];
    assert.throws(() => partitionLpt(items, { shardCount: 0 }), /Invalid shardCount/);
    assert.throws(() => selectLptShard(items, { shardIndex: 5, shardCount: 4 }), /Invalid shardIndex/);
    assert.throws(() => selectLptShard(items, { shardIndex: 0, shardCount: 4 }), /Invalid shardIndex/);

    const fallbackMissing = loadTimingsMap('/nonexistent/vitest-timings.json');
    assert.equal(fallbackMissing.defaultMs, 2500);
    assert.deepEqual(fallbackMissing.files, {});

    assert.equal(fs.existsSync(DEFAULT_TIMINGS_PATH), true, 'committed scripts/ci/vitest-timings.json must exist');
    const committed = loadTimingsMap(DEFAULT_TIMINGS_PATH);
    assert.ok(committed.defaultMs > 0);
  });

  it('verify-vitest-shards --exclude-web-e2e excludes ONLY apps/web/e2e/** & *.e2e.spec.* under apps/web and fails closed otherwise', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-speed-02d-web-shards-'));
    try {
      const git = (...args) =>
        execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], {
          cwd: tmp,
          encoding: 'utf8',
        });
      git('init', '-b', 'main');
      fs.mkdirSync(path.join(tmp, 'apps/web/src'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'apps/web/e2e'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'shards'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'apps/web/src/a.test.tsx'), '// unit a\n');
      fs.writeFileSync(path.join(tmp, 'apps/web/src/b.spec.ts'), '// unit b\n');
      fs.writeFileSync(path.join(tmp, 'apps/web/src/c.e2e.spec.ts'), '// e2e c\n');
      fs.writeFileSync(path.join(tmp, 'apps/web/e2e/home.spec.ts'), '// playwright e2e\n');
      git('add', '.');
      git('commit', '-m', 'init');

      const writeReport = (name, files) => {
        const testResults = files.map((f) => ({
          name: path.join(tmp, f),
          status: 'passed',
          assertionResults: [{ fullName: `${f} works`, title: 'works', status: 'passed' }],
        }));
        fs.writeFileSync(
          path.join(tmp, 'shards', name),
          JSON.stringify({
            success: true,
            numFailedTestSuites: 0,
            numFailedTests: 0,
            numPendingTestSuites: 0,
            numTotalTests: files.length,
            numPassedTests: files.length,
            numPendingTests: 0,
            numTodoTests: 0,
            testResults,
          }),
        );
      };

      writeReport('shard-1.json', ['apps/web/src/a.test.tsx']);
      writeReport('shard-2.json', ['apps/web/src/b.spec.ts']);

      // Valid: 2 unit files covered, e2e excluded
      const okRes = verifyShards({
        rootDir: tmp,
        subdir: 'apps/web',
        shardsDir: path.join(tmp, 'shards'),
        totalShards: 2,
        excludeWebE2e: true,
        allowlist: {},
      });
      assert.equal(okRes.ok, true, okRes.problems.join('\n'));

      // Negative control 1: missing unit file b.spec.ts MUST fail closed!
      writeReport('shard-2.json', []);
      const missRes = verifyShards({
        rootDir: tmp,
        subdir: 'apps/web',
        shardsDir: path.join(tmp, 'shards'),
        totalShards: 2,
        excludeWebE2e: true,
        allowlist: {},
      });
      assert.equal(missRes.ok, false);
      assert.ok(missRes.problems.some((p) => p.includes('apps/web/src/b.spec.ts')));

      // Negative control 2: --exclude-web-e2e MUST be rejected on apps/server!
      assert.throws(
        () =>
          verifyShards({
            rootDir: tmp,
            subdir: 'apps/server',
            shardsDir: path.join(tmp, 'shards'),
            totalShards: 2,
            excludeWebE2e: true,
            allowlist: {},
          }),
        /exclude-web-e2e.*apps\/web/,
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ci-cd.yml wires 4-shard test-web + fail-closed test-web-verify into ci-verdict', () => {
    const ci = fs.readFileSync(path.join(ROOT, '.github/workflows/ci-cd.yml'), 'utf8');
    assert.match(ci, /test-web:/);
    assert.match(ci, /test-web-verify:/);
    assert.match(ci, /verify-vitest-shards\.mjs --shards-dir \.proof\/web-shards --total-shards 4 --subdir apps\/web --exclude-web-e2e/);
    assert.match(ci, /test-web=\$\{\{\s*needs\.test-web\.result\s*\}\}/);
    assert.match(ci, /test-web-verify=\$\{\{\s*needs\.test-web-verify\.result\s*\}\}/);
  });
});
