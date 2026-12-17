import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContinuitySnapshot,
  findExpiredDivergenceOverrides,
} from '../../genesis/sync-coordination-state.mjs';

describe('KEY-GENESIS-001 (KG-09): Cross-Agent Continuity & Anti-Amnesia Sync Engine', () => {
  it('detects cross-PR file collisions, orders CI override unblockers first, and emits deterministic SHA-256 hash', () => {
    const nowMs = Date.parse('2026-12-16T01:00:00.000Z');
    const snap = buildContinuitySnapshot({
      mainHeadSha: '23851495b',
      todayIsoDate: '2026-12-16',
      nowMs,
      overridesYaml: `
overrides:
  - branch: claude/retired-branch
    expires: 2026-12-15
`,
      openPrs: [
        {
          number: 657,
          headRefName: 'genesis/kg02',
          mergeStateStatus: 'BLOCKED',
          updatedAt: '2026-12-16T00:30:00.000Z',
          files: ['packages/db/prisma/schema.prisma', 'apps/server/test/helpers/fixture-prefixes.json'],
        },
        {
          number: 667,
          headRefName: 'fix/d04-finance',
          mergeStateStatus: 'BLOCKED',
          updatedAt: '2026-12-16T00:40:00.000Z',
          files: ['packages/db/prisma/schema.prisma'],
        },
        {
          number: 665,
          headRefName: 'chore/remove-expired-divergence-override',
          mergeStateStatus: 'CLEAN',
          updatedAt: '2026-12-16T00:45:00.000Z',
          files: ['.github/branch-divergence-overrides.yml'],
        },
        {
          number: 656,
          headRefName: 'genesis/kg01',
          mergeStateStatus: 'CLEAN',
          updatedAt: '2026-12-14T00:00:00.000Z',
          files: ['architecture/genesis/MISSION-STATE.json'],
        },
      ],
    });

    assert.equal(snap.schema, 'keyflowos.genesis.continuity-snapshot.v1');
    assert.match(snap.snapshotSha256, /^[a-f0-9]{64}$/);
    assert.equal(snap.repoWideBlockers.length, 1);
    assert.equal(snap.repoWideBlockers[0].code, 'REPO_WIDE_CI_BLOCKER');

    // Collision detection on schema.prisma between #657 and #667
    assert.deepEqual(snap.collisions, [
      { file: 'packages/db/prisma/schema.prisma', prNumbers: [657, 667] },
    ]);

    // Stale PR detection (> 24h) catches #656
    assert.equal(snap.stalePrs.length, 1);
    assert.equal(snap.stalePrs[0].number, 656);

    // Merge order puts override unblocker (#665) #1 and clean non-colliding (#656) #2
    assert.equal(snap.recommendedMergeOrder[0].number, 665);
    assert.equal(snap.recommendedMergeOrder[1].number, 656);
  });

  it('negative control: ignores valid future-dated overrides and catches past-dated overrides', () => {
    const expired = findExpiredDivergenceOverrides(
      `
overrides:
  - branch: archive/future-ok
    expires: 2026-12-31
  - branch: old/expired-branch
    expires: 2026-12-15
`,
      '2026-12-16',
    );
    assert.equal(expired.length, 1);
    assert.equal(expired[0].branch, 'old/expired-branch');
  });
});
