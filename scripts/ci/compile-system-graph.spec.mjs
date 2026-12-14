// ARCH-GRAPH-03 (LC-D56): Verifies zero-dependency System Graph compiler and
// reverse-dependency blast-radius CLI.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeBlastRadius, summarizeModuleAdjacency } from './module-dag-lib.mjs';
import { runCli } from './compile-system-graph.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');

describe('ARCH-GRAPH-03: System Graph compiler & blast-radius CLI', () => {
  it('compiles deterministic summary JSON for the live NestJS modules graph', () => {
    const res = runCli([], REPO_ROOT);
    assert.equal(res.exitCode, 0);
    const parsed = JSON.parse(res.stdout);
    assert.equal(parsed.schema, 'keyflowos.system-graph.v1');
    assert.ok(parsed.moduleCount >= 50);
    assert.ok(Array.isArray(parsed.topHubs) && parsed.topHubs.length > 0);
    assert.equal(typeof parsed.maxSccSize, 'number');
  });

  it('computes blast radius for both bare module names and nested file paths', () => {
    const resMod = runCli(['--blast', 'ai'], REPO_ROOT);
    const blastMod = JSON.parse(resMod.stdout);
    assert.equal(blastMod.module, 'ai');
    assert.ok(blastMod.directDependents.length > 0);
    assert.ok(blastMod.transitiveDependentCount >= blastMod.directDependents.length);

    const resFile = runCli(
      ['--blast', 'apps/server/src/modules/ai/ai-usage.service.ts'],
      REPO_ROOT,
    );
    const blastFile = JSON.parse(resFile.stdout);
    assert.equal(blastFile.module, 'ai');
    assert.deepEqual(blastFile.directDependents, blastMod.directDependents);
  });

  it('computes exact transitive reverse dependencies on a synthetic graph and fails closed on unknown targets', () => {
    const g = summarizeModuleAdjacency(
      {
        foundation: [],
        billing: ['foundation'],
        commerce: ['billing'],
        portal: ['commerce'],
        isolated: [],
      },
      { modulesDir: 'apps/server/src/modules', forwardRefsByModule: { foundation: 0 } },
    );
    const blast = computeBlastRadius(g, 'foundation');
    assert.equal(blast.inCycle, false);
    assert.deepEqual(blast.directDependents, ['billing']);
    assert.deepEqual(blast.transitiveDependents, ['billing', 'commerce', 'portal']);
    assert.throws(() => computeBlastRadius(g, 'does-not-exist'), /Unknown module/);
  });
});
