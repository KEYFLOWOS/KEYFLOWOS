import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluatePrConflicts,
  extractCapabilityIds,
  formatMarkdownSummary,
  matchesLeasePattern,
  parseDependsOn,
} from '../../orchestration/pr-overlap-lease.mjs';

describe('ORCH-01: Atomic File/Domain Overlap, Capability-Lease & Little\'s Law WIP Guard', () => {
  it('POSITIVE CONTROL: disjoint open PRs within WIP cap pass cleanly', () => {
    const res = evaluatePrConflicts({
      currentPr: {
        number: 900,
        title: 'feat(orch): ORCH-01 overlap guard',
        body: 'Implements overlap check.',
        files: ['scripts/orchestration/pr-overlap-lease.mjs'],
      },
      openPrs: [
        {
          number: 899,
          title: 'fix(ui): UI-Wave 8C labels',
          files: ['apps/web/src/app/page.tsx'],
          state: 'OPEN',
        },
      ],
      wipCap: 15,
    });
    assert.equal(res.ok, true);
    assert.deepEqual(res.fileConflicts, []);
    assert.deepEqual(res.capabilityConflicts, []);
    assert.deepEqual(res.leaseConflicts, []);
    assert.equal(res.wipStatus.openCount, 2);
    assert.equal(res.wipStatus.wipExceeded, false);
  });

  it('NEGATIVE CONTROL (Eswaran/Gray 1976 mutual exclusion): fails closed on overlapping open PR files', () => {
    const res = evaluatePrConflicts({
      currentPr: {
        number: 901,
        title: 'refactor(ai): touch ai.module.ts',
        files: ['apps/server/src/modules/ai/ai.module.ts', 'apps/server/src/core/ports/x.ts'],
      },
      openPrs: [
        {
          number: 791,
          title: 'refactor(p08): Wave 11B',
          files: ['apps/server/src/modules/ai/ai.module.ts'],
          state: 'OPEN',
        },
      ],
    });
    assert.equal(res.ok, false);
    assert.equal(res.fileConflicts.length, 1);
    assert.equal(res.fileConflicts[0].prNumber, 791);
    assert.deepEqual(res.fileConflicts[0].files, ['apps/server/src/modules/ai/ai.module.ts']);
  });

  it('NEGATIVE CONTROL (narrow stacked-PR exception): Depends-On allows only declared parent, never undeclared sibling', () => {
    const res = evaluatePrConflicts({
      currentPr: {
        number: 902,
        title: 'feat(ci): stacked follow-up',
        body: 'Depends-On: #783',
        files: ['scripts/ci/runtime-pin.spec.mjs', 'apps/server/src/app.module.ts'],
      },
      openPrs: [
        { number: 783, title: 'CI-Wave 3', files: ['scripts/ci/runtime-pin.spec.mjs'], state: 'OPEN' },
        { number: 786, title: 'Executable Constitution', files: ['apps/server/src/app.module.ts'], state: 'OPEN' },
      ],
    });
    assert.deepEqual(res.declaredDependencies, [783]);
    assert.equal(res.ok, false);
    assert.equal(res.fileConflicts.length, 1);
    assert.equal(res.fileConflicts[0].prNumber, 786);
  });

  it('NEGATIVE CONTROL (cross-chat deduplication): catches duplicate capability ID even on disjoint files', () => {
    const res = evaluatePrConflicts({
      currentPr: {
        number: 903,
        title: 'feat(server): RR-FORWARDREF-GUARD alternate implementation',
        files: ['scripts/ci/forwardref-alt.mjs'],
      },
      openPrs: [
        {
          number: 798,
          title: 'feat(server): RR-FORWARDREF-GUARD forwardRef policy',
          files: ['scripts/ci/forwardref-policy.mjs'],
          state: 'OPEN',
        },
      ],
    });
    assert.equal(res.ok, false);
    assert.equal(res.fileConflicts.length, 0);
    assert.equal(res.capabilityConflicts.length, 1);
    assert.equal(res.capabilityConflicts[0].prNumber, 798);
    assert.deepEqual(res.capabilityConflicts[0].capabilityIds, ['RR-FORWARDREF-GUARD']);
  });

  it('NEGATIVE CONTROL (Gray & Cheriton 1989 TTL leases): active lease blocks other agent; expired lease auto-releases for liveness', () => {
    const now = Date.parse('2026-12-19T16:00:00Z');
    const res = evaluatePrConflicts({
      currentPr: {
        number: 904,
        owner: 'chat-beta',
        files: [
          'apps/server/src/modules/commerce/commerce.service.ts',
          'apps/server/src/modules/bookings/bookings.service.ts',
        ],
      },
      openPrs: [],
      nowMs: now,
      activeLeases: [
        {
          owner: 'chat-alpha',
          patterns: ['apps/server/src/modules/commerce/**'],
          expiresAt: '2026-12-19T18:00:00Z',
        },
        {
          owner: 'crashed-chat-gamma',
          patterns: ['apps/server/src/modules/bookings/**'],
          expiresAt: '2026-12-19T15:00:00Z',
        },
      ],
    });
    assert.equal(res.ok, false);
    assert.equal(res.leaseConflicts.length, 1);
    assert.equal(res.leaseConflicts[0].owner, 'chat-alpha');
    assert.deepEqual(res.leaseConflicts[0].files, ['apps/server/src/modules/commerce/commerce.service.ts']);
  });

  it('Little\'s Law / CONWIP WIP cap flags excess concurrent PRs and ignores closed/merged PRs', () => {
    const openPrs = Array.from({ length: 18 }, (_, i) => ({
      number: 100 + i,
      title: `PR ${i}`,
      files: [`file-${i}.ts`],
      state: 'OPEN',
    }));
    openPrs.push({
      number: 50,
      title: 'Already merged',
      files: ['scripts/orchestration/pr-overlap-lease.mjs'],
      state: 'MERGED',
    });

    const res = evaluatePrConflicts({
      currentPr: {
        number: 905,
        title: 'Clean PR',
        files: ['scripts/orchestration/pr-overlap-lease.mjs'],
      },
      openPrs,
      wipCap: 15,
    });
    assert.equal(res.ok, true);
    assert.equal(res.wipStatus.openCount, 19);
    assert.equal(res.wipStatus.wipExceeded, true);
    assert.ok(res.wipStatus.utilizationRatio > 1.2);
    const md = formatMarkdownSummary(res);
    assert.match(md, /WIP CAP EXCEEDED/);
  });

  it('parses Depends-On, capability IDs, and directory lease globs accurately', () => {
    assert.deepEqual([...parseDependsOn('Stacked-On: #712\nDepends-On: #783')], [712, 783]);
    assert.deepEqual(extractCapabilityIds('feat(ci): ORCH-01 + DM-09A'), ['DM-09A', 'ORCH-01']);
    assert.equal(matchesLeasePattern('apps/web/src/a/b.tsx', 'apps/web/src/a/**'), true);
    assert.equal(matchesLeasePattern('apps/web/src/ab/c.tsx', 'apps/web/src/a/**'), false);
  });
});
