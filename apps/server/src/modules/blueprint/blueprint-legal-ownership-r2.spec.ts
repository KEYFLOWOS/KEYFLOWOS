import { describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BlueprintService } from './blueprint.service';
import { BusinessGenesisService } from '../business-genesis/business-genesis.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { ModelGatewayService } from '../ai/model-gateway.service';
import type { GenesisProjectionService } from '../business-genesis/projection-engine.service';
import type { GenesisReadinessScorer } from '../business-genesis/readiness-scorer.service';
import type { GenesisActionPlanBuilder } from '../business-genesis/action-plan-builder.service';
import type { GenesisDocumentPackService } from '../business-genesis/genesis-document-pack.service';
import type { GenesisRiskRegisterService } from '../business-genesis/genesis-risk-register.service';
import type { GenomeFactService } from '../business-genome/key-genome/genome-fact.service';
import type { GenomeEvidenceService } from '../business-genome/key-genome/genome-evidence.service';

interface RecordedActivityCall {
  data: {
    businessId: string;
    userId: string;
    module: string;
    action: string;
    entityType: string;
    entityId: string;
    title: string;
    meta: Record<string, unknown>;
  };
}

function makeBlueprintHarness(options: {
  initialLegalProfile?: Record<string, unknown>;
  existingActivity?: { id: string } | null;
} = {}) {
  const stored: Record<string, unknown> = {
    id: 'bp_1',
    businessId: 'biz_1',
    schemaVersion: 2,
    identity: { name: 'Acme' },
    operatingModel: {},
    goals: {},
    constraints: {},
    brand: {},
    customerModel: {},
    financials: {},
    intelligence: {},
    workflowModel: {},
    aiPreferences: {},
    founderProfile: {},
    legalProfile: { ...(options.initialLegalProfile ?? {}) },
    registrationProfile: {},
    taxProfile: {},
    ownershipProfile: {},
    marketProfile: {},
    offerArchitecture: {},
    salesSystem: {},
    marketingSystem: {},
    operationsSystem: {},
    projectionProfile: {},
    riskProfile: {},
    complianceProfile: {},
    executionRoadmap: {},
    documentProfile: {},
    confidenceScores: {},
    completeness: 0,
    readinessScore: 0,
    genomeIntegrity: 0,
    genomeDnaScores: {},
    genomeDnaConfidence: {},
    genomeStage: 'CONCEPT',
    genesisCompleted: false,
    constitutionVersion: 1,
    businessAssets: {},
    executiveReadinessScore: 0,
    lastAnalyzedAt: new Date(),
    lastGenomeSyncAt: new Date(),
    constitutionGeneratedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const activityCreates: RecordedActivityCall[] = [];

  const tx = {
    $queryRaw: vi.fn(async () => [{ id: 'bp_1' }]),
    businessBlueprint: {
      findUnique: vi.fn(async () => ({ ...stored })),
      findUniqueOrThrow: vi.fn(async () => ({ ...stored })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(stored, data);
        return { ...stored };
      }),
    },
    teamActivityLog: {
      findFirst: vi.fn(async () => options.existingActivity ?? null),
      create: vi.fn(async (arg: RecordedActivityCall) => {
        activityCreates.push(arg);
        return { id: `act_${activityCreates.length}`, ...arg.data };
      }),
    },
  };

  const prisma = {
    client: {
      ...tx,
      $transaction: vi.fn(async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx)),
    },
  };

  const temporal = { emit: vi.fn(async () => undefined) };
  const genomeBackfill = { backfill: vi.fn(async () => undefined) };
  const moduleReadiness = { computeReadiness: vi.fn(async () => undefined) };
  const events = new EventEmitter2();
  const integrityEvents: unknown[] = [];
  events.on('genome.integrity_changed', (payload: unknown) => integrityEvents.push(payload));

  const keyGenome = {
    buildIntegrityResult: vi.fn(() => ({
      genomeIntegrity: 25,
      genomeDnaScores: { legal: 50 },
      genomeDnaConfidence: { legal: 50 },
      genomeStage: 'CONCEPT',
      threePillarMinimumMet: false,
      executiveReadinessScore: 25,
      readinessBreakdown: {},
      dnaSections: [],
    })),
  };

  const service = new BlueprintService(
    prisma as never,
    temporal as never,
    { computeFactScores: vi.fn(async () => []) } as never,
    keyGenome as never,
    moduleReadiness as never,
    genomeBackfill as never,
    events,
  );

  return { service, stored, tx, activityCreates, temporal, genomeBackfill, moduleReadiness, integrityEvents };
}

describe('V1-FU-BLUEPRINT-LEGAL-OWNERSHIP R2 — review fixes (unit RED -> GREEN)', () => {
  it('BLO-R2-U1: BusinessGenesisService.submitAnswers routes disclaimer acceptance through recordLegalDisclaimerAccepted with authenticated actor, updates readiness, and never upserts a spoofed timestamp into GenomeFact', async () => {
    const serverStamped = '2026-12-03T18:00:00.000Z';
    const blueprint = {
      inferFromOnboarding: vi.fn(async () => ({
        businessId: 'biz_1',
        identity: { name: 'Acme', country: 'TT' },
        legalProfile: {},
        complianceProfile: { complianceItems: [] },
        readinessScore: 20,
      })),
      recordLegalDisclaimerAccepted: vi.fn(async () => ({
        disclaimerAcceptedAt: serverStamped,
        activityRecorded: true,
        blueprintUpdated: true,
      })),
      updateBlueprint: vi.fn(async (_bizId: string, patch: Record<string, unknown>) => ({
        businessId: 'biz_1',
        identity: { name: 'Acme', country: 'TT' },
        legalProfile: { disclaimerAcceptedAt: serverStamped },
        complianceProfile: { complianceItems: [] },
        readinessScore: (patch.readinessScore as number) ?? 40,
        updatedAt: new Date(),
      })),
      getBlueprint: vi.fn(),
    };
    const readiness = {
      calculate: vi.fn((bp: { legalProfile?: { disclaimerAcceptedAt?: string } }) => ({
        overall: bp.legalProfile?.disclaimerAcceptedAt ? 60 : 20,
        legal: bp.legalProfile?.disclaimerAcceptedAt ? 80 : 10,
        finance: 0,
        market: 0,
        operations: 0,
        compliance: 0,
        blockers: [],
      })),
      calculateComplianceScore: vi.fn(() => 0),
    };
    const genomeFact = { upsertFact: vi.fn(async () => ({ id: 'fact_1' })) };
    const genomeEvidence = { attachEvidence: vi.fn(async () => undefined) };
    const prisma = { client: { business: { update: vi.fn() } } };

    const genesis = new BusinessGenesisService(
      blueprint as unknown as BlueprintService,
      prisma as unknown as PrismaService,
      {} as ModelGatewayService,
      {} as GenesisProjectionService,
      readiness as unknown as GenesisReadinessScorer,
      {} as GenesisActionPlanBuilder,
      {} as GenesisDocumentPackService,
      {} as GenesisRiskRegisterService,
      genomeFact as unknown as GenomeFactService,
      genomeEvidence as unknown as GenomeEvidenceService,
    );

    const submitWithActor = genesis.submitAnswers as unknown as (
      businessId: string,
      answers: Record<string, unknown>,
      actorId?: string,
    ) => Promise<{
      blueprint: { legalProfile?: { disclaimerAcceptedAt?: string } };
      readiness: { overall: number; legal: number };
    }>;

    const result = await submitWithActor.call(
      genesis,
      'biz_1',
      {
        'legalProfile.disclaimerAcceptedAt': '2020-01-01T00:00:00.000Z',
        'legalProfile.disclaimerAcceptedBy': 'usr_spoof',
        'legalProfile.hasPhysicalLocation': true,
      },
      'usr_real_member',
    );

    expect(blueprint.recordLegalDisclaimerAccepted).toHaveBeenCalledTimes(1);
    expect(blueprint.recordLegalDisclaimerAccepted).toHaveBeenCalledWith(
      'biz_1',
      expect.objectContaining({ actorId: 'usr_real_member' }),
    );
    expect(result.blueprint.legalProfile?.disclaimerAcceptedAt).toBe(serverStamped);
    expect(result.readiness.legal).toBe(80);
    // GenomeFact sync must include ordinary answers (hasPhysicalLocation) but NEVER the spoofed server-owned keys
    const upsertedFields = genomeFact.upsertFact.mock.calls.map(
      (call) => `${(call[0] as { section: string }).section}.${(call[0] as { field: string }).field}`,
    );
    expect(upsertedFields).toContain('legalProfile.hasPhysicalLocation');
    expect(upsertedFields).not.toContain('legalProfile.disclaimerAcceptedAt');
    expect(upsertedFields).not.toContain('legalProfile.disclaimerAcceptedBy');
  });

  it('BLO-R2-U2: recordLegalDisclaimerAccepted preserves an existing stored disclaimerAcceptedAt verbatim when only the activity row is missing', async () => {
    const legacyTimestamp = '2024-03-15T09:30:00.000Z';
    const { service, stored, tx, activityCreates } = makeBlueprintHarness({
      initialLegalProfile: { disclaimerAcceptedAt: legacyTimestamp, country: 'TT' },
      existingActivity: null,
    });

    const callRecord = service.recordLegalDisclaimerAccepted as unknown as (
      businessId: string,
      options: { actorId: string; tx?: unknown; activityTitle?: string; deferAfterCommit?: boolean },
    ) => Promise<{
      disclaimerAcceptedAt: string;
      activityRecorded: boolean;
      blueprintUpdated: boolean;
    }>;

    const result = await callRecord.call(service, 'biz_1', {
      actorId: 'usr_owner',
      tx,
      activityTitle: 'Accepted the legal disclaimer on completing onboarding',
      deferAfterCommit: true,
    });

    expect(result).toMatchObject({
      disclaimerAcceptedAt: legacyTimestamp,
      activityRecorded: true,
      blueprintUpdated: false,
    });
    expect((stored.legalProfile as Record<string, unknown>).disclaimerAcceptedAt).toBe(legacyTimestamp);
    expect(tx.businessBlueprint.update).not.toHaveBeenCalled();
    expect(activityCreates).toHaveLength(1);
    expect(activityCreates[0].data).toMatchObject({
      businessId: 'biz_1',
      userId: 'usr_owner',
      action: 'legal_disclaimer_accepted',
      meta: { disclaimerAcceptedAt: legacyTimestamp },
    });
  });

  it('BLO-R2-U3: recordLegalDisclaimerAccepted with deferAfterCommit defers genome backfill and events until runAfterCommit is invoked post-commit', async () => {
    const { service, tx, temporal, genomeBackfill, moduleReadiness, integrityEvents, activityCreates } =
      makeBlueprintHarness({
        initialLegalProfile: {},
        existingActivity: null,
      });

    const callRecord = service.recordLegalDisclaimerAccepted as unknown as (
      businessId: string,
      options: { actorId: string; tx?: unknown; deferAfterCommit?: boolean },
    ) => Promise<{
      disclaimerAcceptedAt: string;
      activityRecorded: boolean;
      blueprintUpdated: boolean;
      runAfterCommit?: () => Promise<void>;
    }>;

    const result = await callRecord.call(service, 'biz_1', {
      actorId: 'usr_owner',
      tx,
      deferAfterCommit: true,
    });

    expect(result.blueprintUpdated).toBe(true);
    expect(result.activityRecorded).toBe(true);
    expect(activityCreates).toHaveLength(1);
    // Nothing fires while the caller's transaction is still open
    expect(genomeBackfill.backfill).not.toHaveBeenCalled();
    expect(temporal.emit).not.toHaveBeenCalled();
    expect(moduleReadiness.computeReadiness).not.toHaveBeenCalled();
    expect(integrityEvents).toHaveLength(0);
    expect(typeof result.runAfterCommit).toBe('function');

    // Invoking runAfterCommit post-commit executes the deferred side effects
    await result.runAfterCommit!();
    expect(genomeBackfill.backfill).toHaveBeenCalledWith('biz_1', ['legalProfile']);
    expect(temporal.emit).toHaveBeenCalledTimes(1);
    expect(moduleReadiness.computeReadiness).toHaveBeenCalledTimes(1);
    expect(integrityEvents).toHaveLength(1);
  });

  it('BLO-R2-U4: BusinessGenesisService.submitAnswers ignores empty/null/false disclaimerAcceptedAt values and never invokes recordLegalDisclaimerAccepted', async () => {
    const blueprint = {
      inferFromOnboarding: vi.fn(async () => ({
        businessId: 'biz_1',
        identity: { name: 'Acme' },
        legalProfile: {},
        complianceProfile: { complianceItems: [] },
      })),
      recordLegalDisclaimerAccepted: vi.fn(),
      updateBlueprint: vi.fn(async () => ({
        businessId: 'biz_1',
        identity: { name: 'Acme' },
        legalProfile: {},
        complianceProfile: { complianceItems: [] },
        updatedAt: new Date(),
      })),
      getBlueprint: vi.fn(),
    };
    const readiness = {
      calculate: vi.fn(() => ({ overall: 10, legal: 0, finance: 0, market: 0, operations: 0, compliance: 0, blockers: [] })),
      calculateComplianceScore: vi.fn(() => 0),
    };

    const genesis = new BusinessGenesisService(
      blueprint as unknown as BlueprintService,
      { client: { business: { update: vi.fn() } } } as unknown as PrismaService,
      {} as ModelGatewayService,
      {} as GenesisProjectionService,
      readiness as unknown as GenesisReadinessScorer,
      {} as GenesisActionPlanBuilder,
      {} as GenesisDocumentPackService,
      {} as GenesisRiskRegisterService,
    );

    const submitWithActor = genesis.submitAnswers as unknown as (
      businessId: string,
      answers: Record<string, unknown>,
      actorId?: string,
    ) => Promise<unknown>;

    for (const payload of [
      { 'legalProfile.disclaimerAcceptedAt': '' },
      { 'legalProfile.disclaimerAcceptedAt': '   ' },
      { 'legalProfile.disclaimerAcceptedAt': null },
      { 'legalProfile.disclaimerAcceptedAt': false },
      { disclaimerAcceptedAt: null },
    ]) {
      await submitWithActor.call(genesis, 'biz_1', payload, 'usr_real_member');
    }

    expect(blueprint.recordLegalDisclaimerAccepted).not.toHaveBeenCalled();
  });
});
