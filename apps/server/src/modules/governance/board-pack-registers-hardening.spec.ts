import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { BoardPackRegistersService } from './board-pack-registers.service';

function makeMockEmitter() {
  return { emit: vi.fn() } as never;
}

function makeMockPrisma(initialMeta: unknown = {}, businessId = 'biz-med') {
  const state = {
    metaData: initialMeta,
  };
  const tx = {
    $queryRaw: vi.fn(async () => [{ id: businessId }]),
    business: {
      findFirst: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
      update: vi.fn(async (args: { data: { metaData: unknown } }) => {
        state.metaData = args.data.metaData;
        return { id: businessId, metaData: state.metaData };
      }),
    },
  };
  const client = {
    business: {
      findUnique: vi.fn(async () => ({ id: businessId, metaData: state.metaData })),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { prisma: { client } as never, state };
}

function makeStrictMeta(extra: Record<string, unknown> = {}) {
  return {
    ...extra,
    healthcarePrivacy: {
      version: 1,
      privacyTier: 'HEALTHCARE_STRICT',
      stripPhiFromExecutiveAggregates: true,
      blockAutonomousClinicalDiagnosis: true,
      blockAutonomousPrescribing: true,
      requireConsentForReferral: true,
      killSwitch: {
        active: false,
        activatedAt: null,
        activatedBy: null,
        reason: null,
        haltedFlows: [],
      },
      consents: [],
    },
  };
}

describe('S3-E5E6 BoardPackRegistersService R1 Security & Correctness Hardening', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('blocks G0/G1/G2 RELEASED bypass, self-signoff, and mutating RELEASED records', async () => {
    const { prisma } = makeMockPrisma(makeStrictMeta(), 'biz-med');
    const service = new BoardPackRegistersService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
    );

    // G0 with RELEASED blocked
    await expect(
      service.upsertReleaseRecord(
        'biz-med',
        'cto-1',
        {
          releaseId: 'REL-BYPASS-1',
          projectName: 'Bypass Attempt',
          versionTag: 'v1.0.0',
          stageGate: 'G0_CONCEPT',
          ownerId: 'cto-1',
          clinicalSafetySignOffBy: null,
          privacyImpactAssessmentRef: null,
          securityProofRef: 'SEC-1',
          rollbackPlanSummary: 'Revert deployment tag cleanly',
          affectedTenantsScope: 'SINGLE_TENANT',
          dataMigrationRequired: false,
          trainingCompleted: false,
          incidentResponseContactId: 'oncall-1',
          targetReleaseDate: '2026-12-15',
          approvalStatus: 'RELEASED',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Self-signoff (clinicalSafetySignOffBy === ownerId) blocked under HEALTHCARE_STRICT
    await expect(
      service.upsertReleaseRecord(
        'biz-med',
        'admin-2',
        {
          releaseId: 'REL-SELF-1',
          projectName: 'Self Signoff',
          versionTag: 'v1.0.0',
          stageGate: 'G4_PRODUCTION',
          ownerId: 'doc-owner',
          clinicalSafetySignOffBy: 'doc-owner',
          privacyImpactAssessmentRef: 'PIA-1',
          securityProofRef: 'SEC-1',
          rollbackPlanSummary: 'Revert deployment tag cleanly',
          affectedTenantsScope: 'SINGLE_TENANT',
          dataMigrationRequired: false,
          trainingCompleted: true,
          incidentResponseContactId: 'oncall-1',
          targetReleaseDate: '2026-12-15',
          approvalStatus: 'APPROVED',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Valid G4 RELEASED -> immutable afterwards
    await service.upsertReleaseRecord(
      'biz-med',
      'cto-1',
      {
        releaseId: 'REL-PROD-1',
        projectName: 'Verified Release',
        versionTag: 'v1.0.0',
        stageGate: 'G4_PRODUCTION',
        ownerId: 'cto-1',
        clinicalSafetySignOffBy: 'cmo-independent',
        privacyImpactAssessmentRef: 'PIA-2026-1',
        securityProofRef: 'SEC-2026-1',
        rollbackPlanSummary: 'Revert deployment tag cleanly',
        affectedTenantsScope: 'SINGLE_TENANT',
        dataMigrationRequired: false,
        trainingCompleted: true,
        incidentResponseContactId: 'oncall-1',
        targetReleaseDate: '2026-12-15',
        approvalStatus: 'RELEASED',
      },
      NOW,
    );

    await expect(
      service.upsertReleaseRecord(
        'biz-med',
        'cto-1',
        {
          releaseId: 'REL-PROD-1',
          projectName: 'Tamper Released',
          versionTag: 'v1.0.1',
          stageGate: 'G0_CONCEPT',
          ownerId: 'cto-1',
          clinicalSafetySignOffBy: null,
          privacyImpactAssessmentRef: null,
          securityProofRef: 'SEC-2026-1',
          rollbackPlanSummary: 'Revert deployment tag cleanly',
          affectedTenantsScope: 'SINGLE_TENANT',
          dataMigrationRequired: false,
          trainingCompleted: false,
          incidentResponseContactId: 'oncall-1',
          targetReleaseDate: '2026-12-15',
          approvalStatus: 'DRAFT',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('deduplicates credential renewals, rejects corrupted expiryDate fail-closed, rejects backward CAPA transitions, and scrubs PHI on writes/reads', async () => {
    const { prisma } = makeMockPrisma(makeStrictMeta(), 'biz-med');
    const service = new BoardPackRegistersService(
      prisma,
      new HealthcarePrivacyService(prisma, makeMockEmitter()),
    );

    // Reject string "false" boolean coercion
    await expect(
      service.upsertCredentialingRecord(
        'biz-med',
        'cmo-1',
        {
          staffId: 'doc-1',
          staffName: 'Dr. Priya Persad',
          role: 'PHYSICIAN',
          credentialType: 'MEDICAL_LICENSE',
          licenseNumber: 'MBTT-1',
          issuer: 'MBTT',
          issuedDate: '1998-05-01', // pre-2000 senior license supported!
          expiryDate: '2026-10-01',
          suspended: 'false' as unknown as boolean,
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Expired license blocks clinical dispatch; renewing same (staffId, credentialType) supersedes it and clears block!
    await service.upsertCredentialingRecord(
      'biz-med',
      'cmo-1',
      {
        staffId: 'doc-1',
        staffName: 'Dr. Priya Persad',
        role: 'PHYSICIAN',
        credentialType: 'MEDICAL_LICENSE',
        licenseNumber: 'MBTT-1',
        issuer: 'MBTT',
        issuedDate: '1998-05-01',
        expiryDate: '2026-10-01',
      },
      NOW,
    );
    const beforeRenew = await service.evaluateCredentialingExpiryWatcher('biz-med', 30, NOW);
    expect(beforeRenew.clinicalDispatchBlocked).toBe(true);

    await service.upsertCredentialingRecord(
      'biz-med',
      'cmo-1',
      {
        staffId: 'doc-1',
        staffName: 'Dr. Priya Persad',
        role: 'PHYSICIAN',
        credentialType: 'MEDICAL_LICENSE',
        licenseNumber: 'MBTT-1-RENEWED',
        issuer: 'MBTT',
        issuedDate: '2026-11-01',
        expiryDate: '2028-11-01',
      },
      NOW,
    );
    const afterRenew = await service.evaluateCredentialingExpiryWatcher('biz-med', 30, NOW);
    expect(afterRenew.totalCredentials).toBe(1);
    expect(afterRenew.clinicalDispatchBlocked).toBe(false);

    // Incident PHI scrubbed on write + backward CAPA transition rejected
    const inc = await service.recordIncidentCapa(
      'biz-med',
      'cmo-1',
      {
        title: 'Incident for Patient: Jane Smith SSN 123.45.6789 DOB: Jan 15, 1980',
        severity: 'HIGH',
        category: 'CLINICAL',
        ownerId: 'ops-1',
        dueDate: '2026-12-10',
      },
      NOW,
    );
    expect(inc.title).not.toContain('123.45.6789');
    expect(inc.title).not.toContain('Jane Smith');

    await service.updateIncidentCapaStatus(
      'biz-med',
      'cmo-1',
      inc.id,
      { status: 'CAPA_ASSIGNED', rootCause: 'Root', correctiveAction: 'Fix', preventiveAction: 'Prevent' },
      NOW,
    );
    await expect(
      service.updateIncidentCapaStatus('biz-med', 'cmo-1', inc.id, { status: 'OPEN' }, NOW),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Board pack with 0 HSSE audits reports 0% pass rate (not false-green 100%) and scrubs staff names on listBoardPacks
    await service.generateMonthlyBoardPack(
      'biz-med',
      'ceo-1',
      {
        periodMonth: '2026-11',
        financials: {
          revenueCents: 1_000_000,
          cogsCents: 200_000,
          operatingExpensesCents: 300_000,
          vatCollectedCents: 100_000,
          vatPaidCents: 50_000,
          cashBalanceCents: 0,
          monthlyBurnCents: 0,
          arOpenCents: 0,
          apOpenCents: 0,
          inventoryVarianceCents: 0,
          consecutiveBreakEvenMonths: 3,
        },
        executiveNotes: 'Discussed Dr. Priya Persad schedule and $12000000 revenue target',
      },
      NOW,
    );
    const packs = await service.listBoardPacks('biz-med');
    expect(packs).toHaveLength(1);
    expect(packs[0]?.registerSummary.hssePassRatePct).toBe(0);
    expect(packs[0]?.financialSummary.runwayFloorBreached).toBe(true);
    expect(packs[0]?.executiveNotes).not.toContain('Priya Persad');
    expect(packs[0]?.executiveNotes).toContain('$12000000');

    // Corrupted credential expiryDate in DB fails closed with ServiceUnavailableException
    const { prisma: badCredPrisma } = makeMockPrisma(
      makeStrictMeta({
        boardPackRegistersStore: {
          version: 1,
          incidents: [],
          credentials: [
            {
              id: 'crd_bad',
              businessId: 'biz-med',
              staffId: 'doc-1',
              staffName: 'Dr. Bad',
              role: 'PHYSICIAN',
              credentialType: 'MEDICAL_LICENSE',
              licenseNumber: 'X',
              issuer: 'MBTT',
              issuedDate: '2025-01-01',
              expiryDate: 'TBD-CORRUPT',
              suspended: false,
              verifiedBy: 'cmo-1',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
            },
          ],
          hsseAudits: [],
          hrDiscipline: [],
          releases: [],
          boardPacks: [],
        },
      }),
      'biz-med',
    );
    const badService = new BoardPackRegistersService(
      badCredPrisma,
      new HealthcarePrivacyService(badCredPrisma, makeMockEmitter()),
    );
    await expect(
      badService.evaluateCredentialingExpiryWatcher('biz-med', 30, NOW),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
