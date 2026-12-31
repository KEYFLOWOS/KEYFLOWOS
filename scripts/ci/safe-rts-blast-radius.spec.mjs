import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { classifyChangedPaths, computeConstructiveCacheKey } from './safe-rts.mjs';
import { selectAffectedTestSlices } from './safe-rts-blast-radius.mjs';

const SYNTHETIC_MANIFEST = {
  files: [
    { path: 'apps/web/src/lib/key-void/void-entity-extractors.ts', imports: [] },
    { path: 'apps/web/src/lib/key-void/void-command-engine.ts', imports: ['./void-entity-extractors'] },
    {
      path: 'apps/web/src/lib/key-void/__tests__/void-command-engine.test.ts',
      imports: ['../void-command-engine'],
    },
    { path: 'apps/web/src/components/unrelated/widget.tsx', imports: [] },
    { path: 'apps/web/src/components/unrelated/widget.test.tsx', imports: ['./widget'] },
    { path: 'apps/server/src/modules/finance/a.service.ts', imports: [] },
    { path: 'apps/server/src/modules/finance/a.service.spec.ts', imports: ['./a.service'] },
    { path: 'apps/server/src/modules/crm/b.service.ts', imports: [] },
    { path: 'apps/server/src/modules/crm/b.service.spec.ts', imports: ['./b.service'] },
    { path: 'scripts/agent-room/agent-room-engine.mjs', imports: [] },
    { path: 'scripts/agent-room/agent-room-gate.spec.mjs', imports: ['./agent-room-engine.mjs'] },
  ],
};

describe('CI-SAFE-RTS-02 (Wave 21): K-Hop Structural Blast-Radius Test Slice Selector', () => {
  it('RTS-01: selects exact transitive web test slice on isolated leaf change without running unrelated server tests', () => {
    const res = selectAffectedTestSlices(
      ['apps/web/src/lib/key-void/void-entity-extractors.ts'],
      { manifest: SYNTHETIC_MANIFEST, maxSliceRatio: 0.5 },
    );
    assert.equal(res.fallbackToFullSuite, false);
    assert.deepEqual(res.affectedWebTests, [
      'apps/web/src/lib/key-void/__tests__/void-command-engine.test.ts',
    ]);
    assert.deepEqual(res.affectedServerTests, []);
    assert.ok(res.estimatedSpeedupPct >= 70);
  });

  it('RTS-02 (Negative Control): fails closed to full suite on shared foundation edits (packages/shared, package.json, workflows)', () => {
    for (const file of ['packages/shared/src/money.ts', 'package.json', '.github/workflows/ci-cd.yml']) {
      const res = selectAffectedTestSlices([file], { manifest: SYNTHETIC_MANIFEST });
      assert.equal(res.fallbackToFullSuite, true, `Expected fail-closed for ${file}`);
      assert.match(res.reason, /SHARED_FOUNDATION_TOUCHED/);
    }
  });

  it('RTS-03 (Negative Control): fails closed when a changed code file is missing from a stale topology manifest', () => {
    const res = selectAffectedTestSlices(['apps/web/src/brand-new-unindexed.ts'], {
      manifest: SYNTHETIC_MANIFEST,
    });
    assert.equal(res.fallbackToFullSuite, true);
    assert.match(res.reason, /UNINDEXED_SOURCE_FILE/);
  });

  it('RTS-04 (Negative Control): fails closed when manifest is missing or diff is empty', () => {
    assert.equal(selectAffectedTestSlices([], { manifest: SYNTHETIC_MANIFEST }).fallbackToFullSuite, true);
    assert.equal(
      selectAffectedTestSlices(['apps/web/src/lib/key-void/void-entity-extractors.ts'], {
        manifestPath: 'nonexistent-manifest.json',
      }).fallbackToFullSuite,
      true,
    );
  });

  it('RTS-05: classifies scripts/agent-room and scripts/architecture as scoped script-spec PRs while keeping push/merge_group full-suite', () => {
    const prScoped = classifyChangedPaths(
      ['scripts/agent-room/agent-room-engine.mjs', 'architecture/agent-room/events.jsonl'],
      { eventName: 'pull_request' },
    );
    assert.equal(prScoped.runAll, false);
    assert.equal(prScoped.runScriptSpecs, true);
    assert.equal(prScoped.runE2e, false);
    assert.equal(prScoped.runServer, false);

    const mergeGroup = classifyChangedPaths(['scripts/agent-room/agent-room-engine.mjs'], {
      eventName: 'merge_group',
    });
    assert.equal(mergeGroup.runAll, true);

    const key1 = computeConstructiveCacheKey({
      lockHash: 'aaa',
      schemaHash: 'bbb',
      tsconfigHash: 'ccc',
      nodeVersion: '22.23.4',
      lane: 'web',
    });
    const key2 = computeConstructiveCacheKey({
      lockHash: 'aaa',
      schemaHash: 'ddd',
      tsconfigHash: 'ccc',
      nodeVersion: '22.23.4',
      lane: 'web',
    });
    assert.notEqual(key1, key2);
  });

  it('RTS-06 (Live Manifest Proof): computes exact affected test slice against the live SPATIAL-TOPOLOGY-MANIFEST.json', () => {
    const res = selectAffectedTestSlices([
      'apps/web/src/lib/key-void/void-entity-extractors.ts',
    ]);
    assert.equal(res.fallbackToFullSuite, false, `Unexpected fallback: ${res.reason}`);
    assert.ok(
      res.affectedWebTests.includes('apps/web/src/lib/key-void/__tests__/void-command-engine.test.ts'),
      'Expected void-command-engine.test.ts in live affected slice',
    );
    assert.equal(res.affectedServerTests.length, 0);
    assert.ok(res.estimatedSpeedupPct >= 90);
  });
});
