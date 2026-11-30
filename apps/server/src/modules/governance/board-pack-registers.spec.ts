import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AuthGuard } from '../../core/auth/auth.guard';
import { BusinessGuard } from '../../core/auth/business.guard';
import {
  MODULE_SCOPE_KEY,
  ModuleScopeGuard,
} from '../../core/auth/module-scope.guard';
import { RateLimitGuard } from '../../core/guards/rate-limit.guard';
import { HealthcarePrivacyService } from './healthcare-privacy.service';
import { BoardPackRegistersService } from './board-pack-registers.service';
import { BoardPackRegistersController } from './board-pack-registers.controller';

function makeMockEmitter() {
  return { emit: vi.fn() } as never;
}

function makeMockPrisma(initialMeta: unknown = {}, businessId = 'biz-med') {
  const state = {
    metaData: initialMeta,
    lockedIds: [] as string[],
  };

  const tx = {
    $queryRaw: vi.fn(async (...args: unknown[]) => {
      const id = args.find((a) => typeof a === 'string') as string | undefined;
      state.lockedIds.push(id ?? businessId);
      return [{ id: id ?? businessId }];
    }),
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

function makeStrictPrivacyMeta(extra: Record<string, unknown> = {}) {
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

describe('S3-E5E6 BoardPackRegistersService & BoardPackRegistersController', () => {
  const NOW = Date.parse('2026-11-30T12:00:00.000Z');

  it('tracks Incident/CAPA lifecycle with mandatory root-cause/CAPA before close and evaluates clinician credentialing & indemnity expiry watchers', async () => {
    const { prisma, state } = makeMockPrisma(
      makeStrictPrivacyMeta({ preservedKey: 'stay-intact' }),
      'biz-med',
    );
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new BoardPackRegistersService(prisma, privacy);

    const incident = await service.recordIncidentCapa(
      'biz-med',
      'cmo-1',
      {
        title: 'Delayed specimen courier handoff for patient john.doe@example.com MRN: MD-77412',
        severity: 'HIGH',
        category: 'CLINICAL',
        ownerId: 'ops-lead-1',
        dueDate: '2026-12-10',
        dutyOfCandourNotified: true,
      },
      NOW,
    );
    expect(incident.status).toBe('OPEN');
    expect(state.lockedIds.length).toBeGreaterThan(0);

    // Closing directly without rootCause / correctiveAction / preventiveAction must fail
    await expect(
      service.updateIncidentCapaStatus(
        'biz-med',
        'cmo-1',
        incident.id,
        { status: 'VERIFIED_CLOSED' },
        NOW,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Progress through CAPA_ASSIGNED -> VERIFIED_CLOSED with full CAPA fields
    const assigned = await service.updateIncidentCapaStatus(
      'biz-med',
      'cmo-1',
      incident.id,
      {
        status: 'CAPA_ASSIGNED',
        rootCause: 'Dispatch handoff checklist omitted backup courier slot',
        correctiveAction: 'Added mandatory backup courier assignment at dispatch',
        preventiveAction: 'Weekly cold-chain dispatch audit',
      },
      NOW,
    );
    expect(assigned.status).toBe('CAPA_ASSIGNED');

    const closed = await service.updateIncidentCapaStatus(
      'biz-med',
      'cmo-1',
      incident.id,
      { status: 'VERIFIED_CLOSED' },
      NOW,
    );
    expect(closed.status).toBe('VERIFIED_CLOSED');
    expect(closed.closedAt).toBeTruthy();

    // Terminal state immutable
    await expect(
      service.updateIncidentCapaStatus(
        'biz-med',
        'cmo-1',
        incident.id,
        { status: 'INVESTIGATING' },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Register 3 credentials: 1 expired, 1 expiring within 20 days, 1 active far future
    await service.upsertCredentialingRecord(
      'biz-med',
      'cmo-1',
      {
        staffId: 'doc-1',
        staffName: 'Dr. Priya Persad',
        role: 'CONTRACT_PHYSICIAN',
        credentialType: 'MALPRACTICE_INDEMNITY',
        licenseNumber: 'IND-TT-9001',
        issuer: 'Medical Protection TT',
        issuedDate: '2025-11-01',
        expiryDate: '2026-11-15', // expired 15 days ago!
      },
      NOW,
    );
    await service.upsertCredentialingRecord(
      'biz-med',
      'cmo-1',
      {
        staffId: 'doc-2',
        staffName: 'Dr. Devon Charles',
        role: 'CONTRACT_PHYSICIAN',
        credentialType: 'MEDICAL_LICENSE',
        licenseNumber: 'MBTT-4421',
        issuer: 'Medical Board of Trinidad & Tobago',
        issuedDate: '2025-12-15',
        expiryDate: '2026-12-20', // expiring in 20 days
      },
      NOW,
    );
    await service.upsertCredentialingRecord(
      'biz-med',
      'cmo-1',
      {
        staffId: 'tech-1',
        staffName: 'Kerry Ali',
        role: 'HVAC_TECHNICIAN',
        credentialType: 'HVAC_CERT',
        licenseNumber: 'HVAC-882',
        issuer: 'TTBS',
        issuedDate: '2026-01-01',
        expiryDate: '2028-01-01',
      },
      NOW,
    );

    const watcher = await service.evaluateCredentialingExpiryWatcher('biz-med', 30, NOW);
    expect(watcher.expiredCount).toBe(1);
    expect(watcher.expiringSoonCount).toBe(1);
    expect(watcher.activeCount).toBe(1);
    expect(watcher.clinicalDispatchBlocked).toBe(true);
    expect(watcher.alerts.some((a) => a.staffId === 'doc-1' && a.status === 'EXPIRED')).toBe(true);
    expect(watcher.alerts.some((a) => a.staffId === 'doc-2' && a.status === 'EXPIRING_SOON')).toBe(
      true,
    );
    expect((state.metaData as Record<string, unknown>).preservedKey).toBe('stay-intact');
  });

  it('enforces the 15-field Stage-Gated Project Release Register under HEALTHCARE_STRICT', async () => {
    const { prisma } = makeMockPrisma(makeStrictPrivacyMeta(), 'biz-med');
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new BoardPackRegistersService(prisma, privacy);

    // Attempting G3/G4 without clinicalSafetySignOffBy + privacyImpactAssessmentRef + trainingCompleted + APPROVED fails closed!
    await expect(
      service.upsertReleaseRecord(
        'biz-med',
        'cto-1',
        {
          releaseId: 'REL-2026-001',
          projectName: 'HomeCare Clinical Intake Gateway',
          versionTag: 'v1.0.0',
          stageGate: 'G3_CLINICAL_PRIVACY_SIGN_OFF',
          ownerId: 'cto-1',
          clinicalSafetySignOffBy: null,
          privacyImpactAssessmentRef: null,
          securityProofRef: 'PR-378-SEC-PASS',
          rollbackPlanSummary: 'Revert container tag to v0.9.9 and disable feature flag',
          affectedTenantsScope: 'SINGLE_TENANT',
          dataMigrationRequired: false,
          trainingCompleted: false,
          incidentResponseContactId: 'oncall-1',
          targetReleaseDate: '2026-12-15',
          approvalStatus: 'PENDING_DUAL_SIGNOFF',
        },
        NOW,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    // Valid G3/G4 release with all 15 fields & clinical/privacy sign-offs succeeds
    const release = await service.upsertReleaseRecord(
      'biz-med',
      'cto-1',
      {
        releaseId: 'REL-2026-001',
        projectName: 'HomeCare Clinical Intake Gateway',
        versionTag: 'v1.0.0',
        stageGate: 'G4_PRODUCTION',
        ownerId: 'cto-1',
        clinicalSafetySignOffBy: 'cmo-dr-smith',
        privacyImpactAssessmentRef: 'PIA-2026-MED-01',
        securityProofRef: 'PR-378-SEC-PASS',
        rollbackPlanSummary: 'Revert container tag to v0.9.9 and disable feature flag',
        affectedTenantsScope: 'SINGLE_TENANT',
        dataMigrationRequired: false,
        trainingCompleted: true,
        incidentResponseContactId: 'oncall-1',
        targetReleaseDate: '2026-12-15',
        approvalStatus: 'APPROVED',
      },
      NOW,
    );
    expect(release.releaseId).toBe('REL-2026-001');
    expect(release.stageGate).toBe('G4_PRODUCTION');
    expect(release.clinicalSafetySignOffBy).toBe('cmo-dr-smith');
  });

  it('generates an aggregate de-identified Monthly Board Pack with integer-cent P&L, 6-month runway floor, break-even tracker, and ZERO PHI leakage', async () => {
    const { prisma } = makeMockPrisma(makeStrictPrivacyMeta(), 'biz-med');
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new BoardPackRegistersService(prisma, privacy);

    await service.recordIncidentCapa(
      'biz-med',
      'cmo-1',
      {
        title: 'Clinic incident involving Jane Smith SSN 123-45-6789 jane@clinic.tt',
        severity: 'CRITICAL',
        category: 'DATA_PRIVACY',
        ownerId: 'dpo-1',
        dueDate: '2026-12-05',
        dutyOfCandourNotified: true,
      },
      NOW,
    );
    await service.recordHsseIpcAudit(
      'biz-med',
      'hsse-1',
      {
        auditType: 'IPC_CLINIC',
        locationName: 'Port of Spain Clinic',
        auditDate: '2026-11-20',
        scorePct: 92,
        criticalFindingsCount: 0,
        status: 'PASS',
      },
      NOW,
    );
    await service.recordHrDiscipline(
      'biz-med',
      'hr-1',
      {
        staffId: 'emp-77',
        stage: 'FIRST_WRITTEN',
        reasonCategory: 'ATTENDANCE',
        summary: 'Late arrival warning issued to emp-77 phone 868-555-0144',
        issuedDate: '2026-11-18',
      },
      NOW,
    );

    const pack = await service.generateMonthlyBoardPack(
      'biz-med',
      'ceo-1',
      {
        periodMonth: '2026-11',
        financials: {
          revenueCents: 12_000_000, // $120,000
          cogsCents: 4_500_000, // $45,000
          operatingExpensesCents: 9_000_000, // $90,000 -> netIncome = -$15,000
          vatCollectedCents: 1_500_000,
          vatPaidCents: 600_000,
          cashBalanceCents: 40_000_000, // $400,000
          monthlyBurnCents: 10_000_000, // $100,000/mo -> 4.0 months runway (< 6m floor!)
          arOpenCents: 2_200_000,
          apOpenCents: 1_800_000,
          inventoryVarianceCents: -120_000,
          consecutiveBreakEvenMonths: 1,
        },
        executiveNotes: 'Review patient jane@clinic.tt SSN 123-45-6789 before board meeting',
      },
      NOW,
    );

    expect(pack.financialSummary.grossProfitCents).toBe(7_500_000);
    expect(pack.financialSummary.netIncomeCents).toBe(-1_500_000);
    expect(pack.financialSummary.netVatPayableCents).toBe(900_000);
    expect(pack.financialSummary.runwayMonthsTenths).toBe(40); // 4.0 months
    expect(pack.financialSummary.runwayFloorBreached).toBe(true); // < 6.0 months!
    expect(pack.financialSummary.breakEvenMonthsRemaining).toBe(2); // 3 - 1
    expect(pack.registerSummary.openIncidentsBySeverity.CRITICAL).toBe(1);
    expect(pack.registerSummary.hssePassRatePct).toBe(100);
    expect(pack.registerSummary.hrOpenWarningsCount).toBe(1);
    expect(pack.deIdentified).toBe(true);
    expect(pack.zeroPhiVerified).toBe(true);

    // Verify ZERO raw PHI/PII appears anywhere in the serialized Board Pack
    const serialized = JSON.stringify(pack);
    expect(serialized).not.toContain('jane@clinic.tt');
    expect(serialized).not.toContain('123-45-6789');
    expect(serialized).not.toContain('868-555-0144');
    expect(serialized).not.toContain('Jane Smith');
  });

  it('fails closed on corrupted Business.metaData and enforces guards & module scopes on BoardPackRegistersController', async () => {
    const { prisma } = makeMockPrisma(
      { boardPackRegistersStore: { version: 99 } },
      'biz-med',
    );
    const privacy = new HealthcarePrivacyService(prisma, makeMockEmitter());
    const service = new BoardPackRegistersService(prisma, privacy);

    await expect(
      service.evaluateCredentialingExpiryWatcher('biz-med', 30, NOW),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    const guards = Reflect.getMetadata(GUARDS_METADATA, BoardPackRegistersController);
    expect(guards).toEqual([
      AuthGuard,
      BusinessGuard,
      ModuleScopeGuard,
      RateLimitGuard,
    ]);

    const proto = BoardPackRegistersController.prototype as unknown as Record<
      string,
      unknown
    >;
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.listBoardPacks as object),
    ).toEqual({ module: 'operations', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.generateBoardPack as object),
    ).toEqual({ module: 'operations', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.getCredentialingAlerts as object),
    ).toEqual({ module: 'operations', minLevel: 'read' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.recordIncident as object),
    ).toEqual({ module: 'operations', minLevel: 'write' });
    expect(
      Reflect.getMetadata(MODULE_SCOPE_KEY, proto.upsertRelease as object),
    ).toEqual({ module: 'operations', minLevel: 'write' });

    const controller = new BoardPackRegistersController(service);
    await expect(
      controller.generateBoardPack('biz-med', {}, undefined as never),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
