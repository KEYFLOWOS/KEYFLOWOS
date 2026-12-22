import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import {
  classifyEnforcementGrade,
  verifyLivingMemoryInvariants,
  type LivingMemoryBaseline,
  type LivingMemoryGraphSnapshot,
} from '@keyflow/shared';
import { LivingMemoryRuntimeService } from './living-memory-runtime.service';
import { KeyGenesisCognitionController } from './key-genesis-cognition.controller';

describe('Living Memory-to-Code Enforcement Runtime & Controller Proof', () => {
  it('loads architecture/LIVING-MEMORY-GRAPH.json and passes cryptographic + monotonic verification live', () => {
    const svc = new LivingMemoryRuntimeService();
    const status = svc.getStatus();

    expect(status.available).toBe(true);
    expect(status.error).toBeNull();
    expect(status.graphHash).toMatch(/^[a-f0-9]{64}$/);
    expect(status.scannedRuntimeSourceFiles).toBeGreaterThan(2000);
    expect(status.verification?.ok).toBe(true);
    expect(status.verification?.violations).toEqual([]);
    expect(status.bySourceClass?.CONSTITUTION_CLAUSE).toBeGreaterThanOrEqual(529);
    expect(status.bySourceClass?.RD_ARTEFACT).toBeGreaterThanOrEqual(130);
    expect(status.bySourceClass?.MARKDOWN_DOCUMENT).toBeGreaterThanOrEqual(900);
    expect(status.verification?.summary.enforcedE3Plus).toBeGreaterThanOrEqual(600);
  });

  it('lists open E0-E2 obligations filtered by sourceClass and enforces bounded limits', () => {
    const svc = new LivingMemoryRuntimeService();
    const rdOpen = svc.listOpenObligations({ sourceClass: 'RD_ARTEFACT', limit: 15 });

    expect(rdOpen.available).toBe(true);
    expect(rdOpen.totalOpen).toBeGreaterThan(0);
    expect(rdOpen.items.length).toBeLessThanOrEqual(15);
    expect(rdOpen.items.every((item) => item.sourceClass === 'RD_ARTEFACT')).toBe(true);
  });

  it('exposes livingMemory on KeyGenesisCognitionController for SUPER_ADMIN and refuses non-admins fail-closed', async () => {
    const selfModelMock = {
      getCurrent: vi.fn().mockResolvedValue(null),
    };
    const livingMemory = new LivingMemoryRuntimeService();
    const controller = new KeyGenesisCognitionController(
      selfModelMock as never,
      undefined,
      livingMemory,
    );

    const superAdminReq = {
      user: { id: 'admin_1', role: 'SUPER_ADMIN', authKind: 'admin' },
      authKind: 'admin',
    };
    const current = await controller.getCurrent(superAdminReq as never);
    expect(current.livingMemory?.available).toBe(true);
    expect(current.livingMemory?.verification?.ok).toBe(true);

    const direct = controller.getLivingMemory(superAdminReq as never);
    expect(direct.available).toBe(true);

    const obligations = controller.getLivingMemoryObligations(superAdminReq as never, 'RD_ARTEFACT', '10');
    expect(obligations.available).toBe(true);
    expect(obligations.items.length).toBeLessThanOrEqual(10);

    const regularUserReq = { user: { id: 'usr_1', role: 'USER' } };
    expect(() => controller.getLivingMemory(regularUserReq as never)).toThrow(ForbiddenException);
    expect(() =>
      controller.getLivingMemoryObligations(regularUserReq as never, 'RD_ARTEFACT', '10'),
    ).toThrow(ForbiddenException);
  });

  it('adversarial negative controls: classifies E0-E5 strictly and fails closed on amnesia, regression, or hash tamper', () => {
    expect(
      classifyEnforcementGrade({
        runtimeFiles: [],
        wiredRuntimeFiles: [],
        unwiredRuntimeFiles: [],
        testFiles: [],
        ciGateFiles: [],
        totalLiveCallers: 0,
      }),
    ).toBe('E0_UNBOUND_OBLIGATION');

    expect(
      classifyEnforcementGrade({
        runtimeFiles: ['apps/server/src/dead.ts'],
        wiredRuntimeFiles: [],
        unwiredRuntimeFiles: ['apps/server/src/dead.ts'],
        testFiles: ['apps/server/src/dead.spec.ts'],
        ciGateFiles: [],
        totalLiveCallers: 0,
      }),
    ).toBe('E2_CODED_UNWIRED');

    expect(
      classifyEnforcementGrade({
        runtimeFiles: ['apps/server/src/live.ts'],
        wiredRuntimeFiles: ['apps/server/src/live.ts'],
        unwiredRuntimeFiles: [],
        testFiles: ['apps/server/src/live.spec.ts'],
        ciGateFiles: ['scripts/agent-memory/tests/living-memory-enforcement.spec.mjs'],
        totalLiveCallers: 3,
      }),
    ).toBe('E5_CI_GATED_END_TO_END');

    const baseline: LivingMemoryBaseline = {
      schemaVersion: 'keyflow.living-memory-baseline.v1',
      lockedAtUtc: '2026-12-18T00:00:00.000Z',
      minTotalArtifacts: 2000,
      minConstitutionClauses: 529,
      minRdArtefacts: 130,
      minMarkdownDocuments: 900,
      minPacketsAndPrs: 400,
      minEnforcedE3Plus: 600,
      maxPaperGreenViolations: 14,
    };

    const regressed: LivingMemoryGraphSnapshot = {
      schemaVersion: 'keyflow.living-memory-graph.v1',
      generatedAtUtc: '2026-12-18T00:00:00.000Z',
      scannedRuntimeSourceFiles: 3000,
      graphHash: 'bad_hash',
      totals: {
        totalArtifacts: 1999,
        bySourceClass: {
          CONSTITUTION_CLAUSE: 528,
          OWNER_RULING: 171,
          RD_ARTEFACT: 129,
          PACKET_AND_PR: 399,
          MARKDOWN_DOCUMENT: 899,
          RUNTIME_CODE_ENFORCEMENT: 0,
        },
        byGrade: {
          E0_UNBOUND_OBLIGATION: 1200,
          E1_DOCS_OR_TEST_ONLY: 50,
          E2_CODED_UNWIRED: 10,
          E3_RUNTIME_WIRED: 100,
          E4_RUNTIME_AND_TESTED: 400,
          E5_CI_GATED_END_TO_END: 50,
        },
        enforcedE3Plus: 550,
        openObligationsE0ToE2: 400,
        paperGreenViolations: 15,
      },
      paperGreenViolationIds: [],
      openObligationSampleIds: [],
      artifacts: [],
    };

    const verdict = verifyLivingMemoryInvariants(baseline, regressed, 'expected_hash');
    expect(verdict.ok).toBe(false);
    const codes = verdict.violations.map((v) => v.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'INVALID_GRAPH_HASH',
        'AMNESIA_TOTAL_ARTIFACTS_SHRUNK',
        'AMNESIA_CONSTITUTION_SHRUNK',
        'AMNESIA_RD_SHRUNK',
        'AMNESIA_MARKDOWN_SHRUNK',
        'AMNESIA_PACKETS_SHRUNK',
        'ENFORCEMENT_REGRESSION_E3_SHRUNK',
        'PAPER_GREEN_VIOLATION_INCREASED',
      ]),
    );
  });
});
