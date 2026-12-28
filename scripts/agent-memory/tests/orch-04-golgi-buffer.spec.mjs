import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  buildInterferenceGraph,
  classifyPacket,
  computeDorfmanCap,
  evaluateExocytosisValve,
  extractDependsRefs,
  extractPacketTrailers,
  formatGolgiReport,
  packVesicles,
  runGolgiBufferPlan,
  verifyChaperoneCertificate,
} from '../../orchestration/golgi-buffer.mjs';
import {
  inMemoryMergeTree,
  inspectGitBranches,
  materializeVesicleBranch,
  verifyVesiclesInMemory,
} from '../../orchestration/golgi-buffer-cli.mjs';
import {
  buildProofCertificate,
  buildVerificationSteps,
  classifyVesicleFiles,
  evaluateEslintDelta,
} from '../../orchestration/golgi-verify-vesicle.mjs';

function makePacket(overrides = {}) {
  const id = overrides.id ?? 'PKT-A';
  return {
    id,
    branch: `feat/${id.toLowerCase()}`,
    headSha: 'a'.repeat(40),
    files: ['apps/server/src/modules/crm/a.service.ts'],
    linesChanged: 120,
    commitMessages: `feat: ${id}\n\nPacket: ${id}`,
    verified: true,
    ...overrides,
  };
}

describe('ORCH-04: Pre-GitHub Enzymatic Code Buffer & Golgi Vesicle Packer', () => {
  it('Dorfman optimal batch cap computes k* = clamp(floor(1/sqrt(p)), minK, maxK) and fails closed', () => {
    assert.equal(computeDorfmanCap(0.04, 1, 6), 5); // 1/0.2 = 5
    assert.equal(computeDorfmanCap(0.01, 1, 6), 6); // clamped to maxK
    assert.equal(computeDorfmanCap(0.25, 1, 6), 2); // 1/0.5 = 2
    assert.equal(computeDorfmanCap(0.95, 1, 6), 1); // high flake rate -> singleton
    assert.equal(computeDorfmanCap(1.0, 1, 6), 1);
    assert.equal(computeDorfmanCap(Number.NaN, 1, 6), 6);
  });

  it('extracts Packet: trailers and Depends-On/Stacked-On refs deterministically', () => {
    const body = [
      'feat: stacked packet',
      'Depends-On: feat/parent-a',
      'Stacked-On: #1184',
      'Packet: RR-CASH-TARGET',
      'Packet: RR-MIGRATION-CASH-TARGET',
      'Packet: RR-CASH-TARGET',
    ].join('\n');
    assert.deepEqual(extractPacketTrailers(body), [
      'RR-CASH-TARGET',
      'RR-MIGRATION-CASH-TARGET',
    ]);
    assert.deepEqual(extractDependsRefs(body), ['#1184', 'feat/parent-a']);
  });

  it('NEGATIVE CONTROL (Chaperone QC): quarantines empty diffs, unverified packets, merge conflicts, and governance/frozen-evaluator paths', () => {
    const empty = classifyPacket(makePacket({ id: 'EMPTY', files: [] }));
    assert.equal(empty.chaperonePassed, false);
    assert.ok(empty.rejections.includes('EMPTY_DIFF'));

    const unverified = classifyPacket(makePacket({ id: 'UNVER', verified: false }));
    assert.equal(unverified.chaperonePassed, false);
    assert.ok(unverified.rejections.includes('LOCAL_VERIFICATION_FAILED'));

    const conflicted = classifyPacket(
      makePacket({
        id: 'CONF',
        mergeTreeCleanWithBase: false,
        mergeTreeError: 'CONFLICT (content): Merge conflict in foo.ts',
      }),
    );
    assert.equal(conflicted.chaperonePassed, false);
    assert.ok(conflicted.rejections.some((r) => r.startsWith('BASE_MERGE_CONFLICT:')));

    const govHit = classifyPacket(
      makePacket({
        id: 'GOV',
        files: ['scripts/ci/verify-governance-integrity.mjs'],
      }),
    );
    assert.equal(govHit.chaperonePassed, false);
    assert.ok(govHit.rejections.some((r) => r.startsWith('PROTECTED_PATHS_TOUCHED:')));

    const frozenEval = classifyPacket(
      makePacket({
        id: 'FROZEN',
        files: ['scripts/rd/evaluators/e01.mjs'],
      }),
    );
    assert.equal(frozenEval.chaperonePassed, false);
    assert.ok(frozenEval.rejections.some((r) => r.startsWith('PROTECTED_PATHS_TOUCHED:')));
  });

  it('NEGATIVE CONTROL (Proteasome): holds packets overlapping open GitHub PRs and propagates holds downstream', () => {
    const p1 = classifyPacket(
      makePacket({
        id: 'RR-LLM-ADMISSION',
        branch: 'feat/rr-llm-admission',
        files: ['apps/server/src/modules/ai/model-gateway.service.ts'],
      }),
    );
    const p2 = classifyPacket(
      makePacket({
        id: 'RR-DOWNSTREAM',
        branch: 'feat/rr-downstream',
        files: ['apps/server/src/modules/ai/other.ts'],
        dependsOn: ['feat/rr-llm-admission'],
      }),
    );
    const p3 = classifyPacket(
      makePacket({
        id: 'RR-CLEAN',
        branch: 'feat/rr-clean',
        files: ['apps/web/src/__tests__/ratchet.test.ts'],
      }),
    );

    const graph = buildInterferenceGraph([p1, p2, p3], {
      '1184': ['apps/server/src/modules/ai/model-gateway.service.ts'],
    });
    assert.deepEqual(
      graph.admitted.map((p) => p.id),
      ['RR-CLEAN'],
    );
    assert.equal(graph.heldOnOpenPr.length, 2);
    assert.deepEqual(graph.heldOnOpenPr[0].blockingPrs, {
      'apps/server/src/modules/ai/model-gateway.service.ts': ['1184'],
    });
    assert.ok(graph.heldOnOpenPr[1].reason.includes('DEPENDENCY_HELD_ON_OPEN_PR'));
  });

  it('NEGATIVE CONTROL (Proteasome): detects dependency cycles fail-closed and quarantines cyclic packets', () => {
    const a = classifyPacket(
      makePacket({
        id: 'CYC-A',
        branch: 'feat/cyc-a',
        files: ['apps/server/src/a.ts'],
        dependsOn: ['CYC-B'],
      }),
    );
    const b = classifyPacket(
      makePacket({
        id: 'CYC-B',
        branch: 'feat/cyc-b',
        files: ['apps/server/src/b.ts'],
        dependsOn: ['CYC-A'],
      }),
    );
    const c = classifyPacket(
      makePacket({
        id: 'OK-C',
        branch: 'feat/ok-c',
        files: ['apps/server/src/c.ts'],
      }),
    );

    const graph = buildInterferenceGraph([a, b, c], {});
    assert.deepEqual(
      graph.admitted.map((p) => p.id),
      ['OK-C'],
    );
    assert.deepEqual(
      graph.quarantined.map((q) => q.id).sort(),
      ['CYC-A', 'CYC-B'],
    );
    assert.ok(graph.quarantined.every((q) => q.reasons.includes('DEPENDENCY_CYCLE_DETECTED')));
  });

  it('Golgi Packer: packs disjoint standard packets into 1 vesicle, isolates Prisma migrations (Rule 9), separates BLRD large diffs, and splits overlapping/budget-exceeding packets', () => {
    const std1 = classifyPacket(
      makePacket({ id: 'V1-A', branch: 'feat/v1-a', files: ['apps/web/src/a.ts'], linesChanged: 100 }),
    );
    const std2 = classifyPacket(
      makePacket({ id: 'V1-B', branch: 'feat/v1-b', files: ['apps/server/src/b.ts'], linesChanged: 150 }),
    );
    const stdOverlap = classifyPacket(
      makePacket({ id: 'V1-C', branch: 'feat/v1-c', files: ['apps/server/src/b.ts'], linesChanged: 80 }),
    );
    const mig = classifyPacket(
      makePacket({
        id: 'RR-MIG-1',
        branch: 'feat/rr-mig-1',
        files: [
          'packages/db/prisma/schema.prisma',
          'packages/db/prisma/migrations/20261227010000_test/migration.sql',
        ],
        linesChanged: 60,
      }),
    );
    const migConsumer = classifyPacket(
      makePacket({
        id: 'RR-CONSUMER-1',
        branch: 'feat/rr-consumer-1',
        files: ['apps/server/src/modules/finance/consumer.ts'],
        linesChanged: 90,
        dependsOn: ['feat/rr-mig-1'],
      }),
    );
    const largeDiff = classifyPacket(
      makePacket({
        id: 'BULK-LINT-1',
        branch: 'consolidated/lint-1',
        files: Array.from({ length: 30 }, (_, i) => `apps/server/src/bulk-${i}.spec.ts`),
        linesChanged: 2200,
      }),
    );

    const graph = buildInterferenceGraph(
      [std1, std2, stdOverlap, mig, migConsumer, largeDiff],
      {},
    );
    const packed = packVesicles(graph.admitted, {
      historicalFailRate: 0.04, // Dorfman k* = 5
      maxFilesPerVesicle: 40,
      maxLinesPerVesicle: 4000,
    });

    // std1 + std2 pack into 1 STANDARD vesicle; stdOverlap gets a separate STANDARD vesicle;
    // mig is ISOLATED_MIGRATION; migConsumer depends on mig's vesicle; largeDiff is BLRD LARGE_DIFF.
    const byPacket = (pktId) => packed.vesicles.find((v) => v.packets.some((p) => p.id === pktId));
    assert.equal(byPacket('V1-A').vesicleId, byPacket('V1-B').vesicleId);
    assert.notEqual(byPacket('V1-C').vesicleId, byPacket('V1-B').vesicleId);
    assert.equal(byPacket('RR-MIG-1').lane, 'ISOLATED_MIGRATION');
    assert.equal(byPacket('RR-MIG-1').packets.length, 1);
    assert.ok(byPacket('RR-CONSUMER-1').dependsOnVesicles.includes(byPacket('RR-MIG-1').vesicleId));
    assert.equal(byPacket('BULK-LINT-1').lane, 'LARGE_DIFF');
    assert.notEqual(byPacket('BULK-LINT-1').vesicleId, byPacket('V1-A').vesicleId);

    // Every constituent Packet: trailer is preserved on the fused vesicle
    assert.ok(byPacket('V1-A').trailerBlock.includes('Packet: V1-A'));
    assert.ok(byPacket('V1-A').trailerBlock.includes('Packet: V1-B'));
    assert.ok(packed.metrics.ciRunsSaved > 0);
  });

  it('NEGATIVE CONTROL (SNARE Exocytosis Valve): blocks release under WIP freeze, busy merge queue, unmet vesicle deps, or live PR overlap; admits cleanly when clear', () => {
    const plan = runGolgiBufferPlan({
      baseRef: 'origin/main',
      baseSha: '1'.repeat(40),
      packets: [
        makePacket({ id: 'P1', branch: 'feat/p1', files: ['apps/web/src/p1.ts'] }),
        makePacket({ id: 'P2', branch: 'feat/p2', files: ['apps/server/src/p2.ts'] }),
      ],
      openPrFiles: {},
      githubState: { openPrCount: 31, mergeQueueDepth: 0 },
    });

    assert.equal(plan.vesicles.length, 1);
    assert.equal(plan.exocytosis[0].allowed, false);
    assert.ok(plan.exocytosis[0].reasons.includes('WIP_CAP_EXCEEDED:31>=15'));

    // Busy merge queue also blocks even when openPrCount < 15
    const busyMq = evaluateExocytosisValve(plan.vesicles[0], {
      openPrCount: 4,
      mergeQueueDepth: 2,
      openPrFiles: {},
    });
    assert.equal(busyMq.allowed, false);
    assert.ok(busyMq.reasons.includes('MERGE_QUEUE_BUSY:2>0'));

    // Live overlap detected at docking time blocks even with owner waiver
    const liveOverlap = evaluateExocytosisValve(
      plan.vesicles[0],
      {
        openPrCount: 4,
        mergeQueueDepth: 0,
        openPrFiles: { '999': ['apps/web/src/p1.ts'] },
        ownerWaiver: true,
      },
      { allowOwnerWaiver: true },
    );
    assert.equal(liveOverlap.allowed, false);
    assert.ok(liveOverlap.reasons.some((r) => r.startsWith('LIVE_OPEN_PR_OVERLAP:')));

    // Clear membrane allows docking
    const clear = evaluateExocytosisValve(plan.vesicles[0], {
      openPrCount: 4,
      mergeQueueDepth: 0,
      openPrFiles: {},
    });
    assert.equal(clear.allowed, true);
    assert.deepEqual(clear.reasons, []);

    // Manifest SHA-256 is 100% deterministic across identical runs
    const plan2 = runGolgiBufferPlan({
      baseRef: 'origin/main',
      baseSha: '1'.repeat(40),
      packets: [
        makePacket({ id: 'P1', branch: 'feat/p1', files: ['apps/web/src/p1.ts'] }),
        makePacket({ id: 'P2', branch: 'feat/p2', files: ['apps/server/src/p2.ts'] }),
      ],
      openPrFiles: {},
      githubState: { openPrCount: 31, mergeQueueDepth: 0 },
    });
    assert.equal(plan.manifestSha256, plan2.manifestSha256);
    assert.ok(formatGolgiReport(plan).includes('ORCH-04 Pre-GitHub Golgi Buffer Plan'));
  });

  it('REAL GIT INTEGRATION: inspects real branches, proves in-memory git merge-tree fusion & conflict detection, and materializes a clean Vesicle branch without touching the working tree', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-orch04-golgi-'));
    const git = (args) =>
      execFileSync('git', args, {
        cwd: tmp,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();

    try {
      git(['init', '-b', 'main']);
      git(['config', 'user.email', 'golgi@test.local']);
      git(['config', 'user.name', 'Golgi Test']);
      fs.writeFileSync(path.join(tmp, 'shared.txt'), 'line1\nline2\n');
      git(['add', 'shared.txt']);
      git(['commit', '-m', 'chore: initial base']);
      const baseSha = git(['rev-parse', 'HEAD']);

      // Branch 1: clean disjoint packet A
      git(['checkout', '-b', 'feat/pkt-alpha', 'main']);
      fs.writeFileSync(path.join(tmp, 'alpha.ts'), 'export const alpha = 1;\n');
      git(['add', 'alpha.ts']);
      git(['commit', '-m', 'feat: alpha\n\nPacket: PKT-ALPHA']);

      // Branch 2: clean disjoint packet B
      git(['checkout', '-b', 'feat/pkt-beta', 'main']);
      fs.writeFileSync(path.join(tmp, 'beta.ts'), 'export const beta = 2;\n');
      git(['add', 'beta.ts']);
      git(['commit', '-m', 'feat: beta\n\nPacket: PKT-BETA']);

      // Branch 3 & 4: real conflicting edits on shared.txt
      git(['checkout', '-b', 'feat/conflict-1', 'main']);
      fs.writeFileSync(path.join(tmp, 'shared.txt'), 'conflict-one\nline2\n');
      git(['add', 'shared.txt']);
      git(['commit', '-m', 'feat: conflict 1\n\nPacket: PKT-C1']);

      git(['checkout', '-b', 'feat/conflict-2', 'main']);
      fs.writeFileSync(path.join(tmp, 'shared.txt'), 'conflict-two\nline2\n');
      git(['add', 'shared.txt']);
      git(['commit', '-m', 'feat: conflict 2\n\nPacket: PKT-C2']);

      git(['checkout', 'main']);

      // Negative control: inMemoryMergeTree detects real 3-way conflict between conflict-1 and conflict-2
      const badMerge = inMemoryMergeTree(tmp, 'feat/conflict-1', 'feat/conflict-2', baseSha);
      assert.equal(badMerge.clean, false);
      assert.equal(badMerge.treeSha, null);

      // Positive control: inspect + plan + verifyVesiclesInMemory fuses alpha + beta into 1 clean vesicle
      const inspected = inspectGitBranches(tmp, 'main', ['feat/pkt-alpha', 'feat/pkt-beta']);
      const plan = runGolgiBufferPlan({
        baseRef: 'main',
        baseSha: inspected.baseSha,
        packets: inspected.packets,
        githubState: { openPrCount: 2, mergeQueueDepth: 0 },
      });
      assert.equal(plan.vesicles.length, 1);
      assert.equal(plan.exocytosis[0].allowed, true);

      const fusion = verifyVesiclesInMemory(tmp, inspected.baseSha, inspected.packets, plan);
      assert.equal(fusion.length, 1);
      assert.equal(fusion[0].clean, true);
      assert.match(fusion[0].fusedTreeSha, /^[0-9a-f]{40}$/i);

      // Materialize fused vesicle branch with zero working-tree mutation
      const mat = materializeVesicleBranch(
        tmp,
        inspected.baseSha,
        plan.vesicles[0],
        fusion[0].fusedTreeSha,
        'buffer/vesicle-01',
      );
      assert.equal(mat.ref, 'refs/heads/buffer/vesicle-01');
      // Working tree on main is still untouched
      assert.equal(git(['status', '--porcelain']), '');
      assert.equal(git(['rev-parse', '--abbrev-ref', 'HEAD']), 'main');
      // Materialized commit contains BOTH files and BOTH Packet: trailers
      const matFiles = git(['diff', '--name-only', `main..${mat.commitSha}`]).split('\n').sort();
      assert.deepEqual(matFiles, ['alpha.ts', 'beta.ts']);
      const matMsg = git(['log', '-1', '--format=%B', mat.commitSha]);
      assert.ok(matMsg.includes('Packet: PKT-ALPHA'));
      assert.ok(matMsg.includes('Packet: PKT-BETA'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('Chaperone Certifier: partitions mixed monorepo files, flags missing DATABASE_URL fail-closed, and rejects tampered or mismatched certificates at the SNARE valve', () => {
    const partition = classifyVesicleFiles([
      'apps/server/src/modules/crm/a.service.ts',
      'apps/server/src/modules/crm/a.service.spec.ts',
      'apps/server/test/a.integration.test.ts',
      'apps/web/src/components/x.tsx',
      'apps/web/src/components/__tests__/x.test.tsx',
      'packages/db/prisma/schema.prisma',
      'scripts/orchestration/golgi-buffer.mjs',
      'scripts/agent-memory/tests/orch-04-golgi-buffer.spec.mjs',
    ]);
    assert.equal(partition.serverProdFiles.length, 1);
    assert.equal(partition.serverUnitSpecFiles.length, 1);
    assert.equal(partition.serverIntegrationTestFiles.length, 1);
    assert.equal(partition.webProdFiles.length, 1);
    assert.equal(partition.webTestFiles.length, 1);
    assert.equal(partition.migrationFiles.length, 1);
    assert.equal(partition.nodeTestFiles.length, 1);
    assert.equal(partition.scriptJsFiles.length, 2);

    // Without DATABASE_URL, server-vitest-integration requires DATABASE_URL (fail-closed)
    const stepsNoDb = buildVerificationSteps(partition, { baseSha: 'abc', hasDatabaseUrl: false });
    const dbStep = stepsNoDb.find((s) => s.id === 'server-vitest-integration');
    assert.equal(dbStep?.requiresEnv, 'DATABASE_URL');

    // Certificate with UNVERIFIED_MISSING_ENV MUST NOT be certified (anti-false-green)
    const unverifiedCert = buildProofCertificate({
      vesicleId: 'vesicle-01',
      baseSha: '1'.repeat(40),
      vesicleCommitSha: '2'.repeat(40),
      vesicleTreeSha: '3'.repeat(40),
      packetTrailers: ['PKT-A'],
      files: ['apps/server/test/a.integration.test.ts'],
      steps: [
        { id: 'governance-integrity', status: 'PASS', exitCode: 0, durationMs: 50, command: 'node ...' },
        { id: 'guard-the-bar', status: 'PASS', exitCode: 0, durationMs: 50, command: 'node ...' },
        { id: 'server-vitest-integration', status: 'UNVERIFIED_MISSING_ENV', exitCode: null, durationMs: 0, command: 'pnpm ...' },
      ],
      verifiedAtUtc: '2026-12-27T00:00:00.000Z',
    });
    assert.equal(unverifiedCert.certified, false);

    // Valid certificate passes SNARE valve with requireCertificate: true
    const vesicle = {
      vesicleId: 'vesicle-01',
      files: ['apps/web/src/components/x.tsx'],
      allChaperoneVerified: true,
      dependsOnVesicles: [],
    };
    const validCert = buildProofCertificate({
      vesicleId: 'vesicle-01',
      baseSha: '1'.repeat(40),
      vesicleCommitSha: '2'.repeat(40),
      vesicleTreeSha: '3'.repeat(40),
      packetTrailers: ['PKT-A'],
      files: ['apps/web/src/components/x.tsx'],
      steps: [
        { id: 'governance-integrity', status: 'PASS', exitCode: 0, durationMs: 50, command: 'node ...' },
        { id: 'guard-the-bar', status: 'PASS', exitCode: 0, durationMs: 50, command: 'node ...' },
      ],
      verifiedAtUtc: '2026-12-27T00:00:00.000Z',
    });
    assert.equal(validCert.certified, true);
    assert.equal(verifyChaperoneCertificate(vesicle, validCert, '3'.repeat(40)).valid, true);

    const allowed = evaluateExocytosisValve(
      vesicle,
      { openPrCount: 2, mergeQueueDepth: 0, certificate: validCert, fusedTreeSha: '3'.repeat(40) },
      { requireCertificate: true },
    );
    assert.equal(allowed.allowed, true);

    // Negative control 1: tampered certificate SHA-256 fails closed
    const tampered = { ...validCert, packetTrailers: ['PKT-A', 'FORGED'] };
    assert.ok(
      verifyChaperoneCertificate(vesicle, tampered, '3'.repeat(40)).reasons.includes(
        'CERTIFICATE_SHA256_MISMATCH',
      ),
    );

    // Negative control 2: wrong Git tree SHA fails closed
    const wrongTree = evaluateExocytosisValve(
      vesicle,
      { openPrCount: 2, mergeQueueDepth: 0, certificate: validCert, fusedTreeSha: '4'.repeat(40) },
      { requireCertificate: true },
    );
    assert.equal(wrongTree.allowed, false);
    assert.ok(wrongTree.reasons.some((r) => r.startsWith('CERT:TREE_SHA_MISMATCH:')));

    // Negative control 3: missing certificate when requireCertificate: true fails closed
    const missing = evaluateExocytosisValve(
      vesicle,
      { openPrCount: 2, mergeQueueDepth: 0 },
      { requireCertificate: true },
    );
    assert.equal(missing.allowed, false);
    assert.ok(missing.reasons.includes('CERT:MISSING_CHAPERONE_CERTIFICATE'));
  });

  it('ESLint Ratchet: passes unchanged/shrunk legacy warnings with 0 errors and fails closed on +1 warning, any error, or any warning in a brand-new file', () => {
    const root = '/repo/apps/server';
    const baseWarnings = new Map([['src/legacy.ts', 5]]);
    const newFiles = new Set(['src/brand-new.ts']);

    // Positive control: legacy warnings stayed <= 5 (shrunk to 4), brand-new has 0 warnings, 0 errors
    const passRes = evaluateEslintDelta(
      [
        { filePath: '/repo/apps/server/src/legacy.ts', errorCount: 0, warningCount: 4 },
        { filePath: '/repo/apps/server/src/brand-new.ts', errorCount: 0, warningCount: 0 },
      ],
      baseWarnings,
      newFiles,
      root,
    );
    assert.equal(passRes.passed, true);

    // Negative control 1: legacy file grew by +1 warning -> FAIL
    const grew = evaluateEslintDelta(
      [{ filePath: '/repo/apps/server/src/legacy.ts', errorCount: 0, warningCount: 6 }],
      baseWarnings,
      newFiles,
      root,
    );
    assert.equal(grew.passed, false);
    assert.ok(grew.violations[0].includes('warnings grew 5 -> 6'));

    // Negative control 2: brand-new file has 1 warning -> FAIL
    const newWarn = evaluateEslintDelta(
      [{ filePath: '/repo/apps/server/src/brand-new.ts', errorCount: 0, warningCount: 1 }],
      baseWarnings,
      newFiles,
      root,
    );
    assert.equal(newWarn.passed, false);
    assert.ok(newWarn.violations[0].includes('new file'));

    // Negative control 3: any ESLint error -> FAIL even if warnings shrank
    const errRes = evaluateEslintDelta(
      [{ filePath: '/repo/apps/server/src/legacy.ts', errorCount: 1, warningCount: 0 }],
      baseWarnings,
      newFiles,
      root,
    );
    assert.equal(errRes.passed, false);
    assert.ok(errRes.violations[0].includes('1 error(s)'));
  });
});
