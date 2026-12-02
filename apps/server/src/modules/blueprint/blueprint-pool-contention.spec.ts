import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BlueprintController } from './blueprint.controller';
import { BlueprintService } from './blueprint.service';
import { GenomeScoringService } from '../business-genome/key-genome/genome-scoring.service';
import { GenomeEvidenceService } from '../business-genome/key-genome/genome-evidence.service';
import { GenomeModuleReadinessService } from '../business-genome/key-genome/genome-module-readiness.service';
import { IdentityController } from '../identity/identity.controller';
import { BusinessGenesisController } from '../business-genesis/business-genesis.controller';

function makeStoredBlueprint() {
  return {
    id: 'bp_pool_1',
    businessId: 'biz_pool_1',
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
    legalProfile: {},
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
}

function makePoolIsolationHarness() {
  const stored = makeStoredBlueprint();
  const basePoolCalls: string[] = [];
  const txQueries: string[] = [];

  const failOnBasePool = (name: string) =>
    vi.fn(async () => {
      basePoolCalls.push(name);
      throw new Error(`Pool self-deadlock hazard: caller-tx path touched base prisma.client.${name}`);
    });

  const baseClient = {
    genomeFact: {
      findMany: failOnBasePool('genomeFact.findMany'),
      update: failOnBasePool('genomeFact.update'),
    },
    genomeEvidence: {
      aggregate: failOnBasePool('genomeEvidence.aggregate'),
    },
    genomeModuleReadiness: {
      upsert: failOnBasePool('genomeModuleReadiness.upsert'),
    },
    businessBlueprint: {
      findUnique: failOnBasePool('businessBlueprint.findUnique'),
      findUniqueOrThrow: failOnBasePool('businessBlueprint.findUniqueOrThrow'),
      update: failOnBasePool('businessBlueprint.update'),
    },
    teamActivityLog: {
      findFirst: failOnBasePool('teamActivityLog.findFirst'),
      create: failOnBasePool('teamActivityLog.create'),
    },
    $queryRaw: failOnBasePool('$queryRaw'),
    $executeRaw: failOnBasePool('$executeRaw'),
    $transaction: failOnBasePool('$transaction'),
  };

  const factRow = {
    id: 'fact_1',
    businessId: 'biz_pool_1',
    section: 'identity',
    domain: 'identity',
    field: 'name',
    value: 'Acme',
    valueType: 'string',
    sourceModule: 'blueprint',
    sourceType: 'USER_INPUT',
    sourceEntityType: 'business_blueprint',
    sourceEntityId: 'bp_pool_1',
    completenessScore: 1,
    qualityScore: 0.5,
    confidenceScore: 0.8,
    freshnessScore: 1,
    operationalReadinessScore: 1,
    verificationStatus: 'USER_VERIFIED',
    riskIfWrong: 'LOW',
    lastVerifiedAt: new Date(),
    expiresAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const tx = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
      txQueries.push(sql);
      return [{ id: 'bp_pool_1' }];
    }),
    $executeRaw: vi.fn(async (strings: TemplateStringsArray) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings);
      txQueries.push(sql);
      return 0;
    }),
    genomeFact: {
      findMany: vi.fn(async () => [factRow]),
      update: vi.fn(async () => factRow),
    },
    genomeEvidence: {
      aggregate: vi.fn(async () => ({
        _avg: { evidenceStrength: 0.8 },
        _count: { id: 1 },
        _max: { createdAt: new Date() },
      })),
    },
    genomeModuleReadiness: {
      upsert: vi.fn(async () => ({})),
    },
    businessBlueprint: {
      findUnique: vi.fn(async () => ({ ...stored })),
      findUniqueOrThrow: vi.fn(async () => ({ ...stored })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        Object.assign(stored, data);
        return { ...stored };
      }),
    },
    teamActivityLog: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'act_1' })),
    },
  };

  const prisma = { client: baseClient };
  const evidenceService = new GenomeEvidenceService(prisma as never);
  const scoringService = new GenomeScoringService(prisma as never, evidenceService);
  const readinessService = new GenomeModuleReadinessService(prisma as never);
  const keyGenome = {
    buildIntegrityResult: vi.fn(() => ({
      genomeIntegrity: 20,
      genomeDnaScores: {},
      genomeDnaConfidence: {},
      genomeStage: 'CONCEPT',
      threePillarMinimumMet: false,
      executiveReadinessScore: 20,
      readinessBreakdown: {},
      dnaSections: [],
    })),
  };

  const service = new BlueprintService(
    prisma as never,
    { emit: vi.fn(async () => undefined) } as never,
    scoringService,
    keyGenome as never,
    readinessService,
    { backfill: vi.fn(async () => undefined) } as never,
    new EventEmitter2(),
  );

  return { service, tx, basePoolCalls, txQueries };
}

describe('V1-FU-BLUEPRINT-POOL-CONTENTION — single-connection caller tx, lock_timeout, and per-business write limits (unit RED -> GREEN)', () => {
  it('BPC-U1: updateBlueprint inside a caller transaction never touches the base prisma pool (fact scoring and readiness run on tx)', async () => {
    const { service, tx, basePoolCalls } = makePoolIsolationHarness();

    await service.updateBlueprint('biz_pool_1', { identity: { tagline: 'Fast' } }, tx as never);

    expect(basePoolCalls).toEqual([]);
    expect(tx.genomeFact.findMany).toHaveBeenCalledTimes(1);
    expect(tx.genomeEvidence.aggregate).toHaveBeenCalledTimes(1);
    expect(tx.genomeFact.update).toHaveBeenCalledTimes(1);
    expect(tx.genomeModuleReadiness.upsert).toHaveBeenCalled();
  });

  it('BPC-U2: recordLegalDisclaimerAccepted inside a caller transaction never touches the base prisma pool', async () => {
    const { service, tx, basePoolCalls } = makePoolIsolationHarness();

    const result = await service.recordLegalDisclaimerAccepted('biz_pool_1', {
      actorId: 'usr_owner',
      tx: tx as never,
    });

    expect(typeof result.disclaimerAcceptedAt).toBe('string');
    expect(basePoolCalls).toEqual([]);
    expect(tx.genomeFact.findMany).toHaveBeenCalledTimes(1);
    expect(tx.genomeModuleReadiness.upsert).toHaveBeenCalled();
  });

  it('BPC-U3: lockBlueprintRecord sets a transaction-local lock_timeout before acquiring FOR NO KEY UPDATE', async () => {
    const { service, tx, txQueries } = makePoolIsolationHarness();

    await service.updateBlueprint('biz_pool_1', { identity: { tagline: 'Bounded' } }, tx as never);

    const lockTimeoutIdx = txQueries.findIndex((q) => /lock_timeout/i.test(q));
    const forUpdateIdx = txQueries.findIndex((q) => /FOR NO KEY UPDATE/i.test(q));
    expect(lockTimeoutIdx).toBeGreaterThanOrEqual(0);
    expect(forUpdateIdx).toBeGreaterThan(lockTimeoutIdx);
  });

  it('BPC-U4: blueprint and business-profile write routes carry per-route, per-business rate-limit guards', () => {
    const routes: Array<{ label: string; handler: object }> = [
      { label: 'BlueprintController.update', handler: BlueprintController.prototype.update },
      { label: 'BlueprintController.inferFromOnboarding', handler: BlueprintController.prototype.inferFromOnboarding },
      { label: 'BlueprintController.inferFromEvents', handler: BlueprintController.prototype.inferFromEvents },
      { label: 'BlueprintController.updateDnaSection', handler: BlueprintController.prototype.updateDnaSection },
      { label: 'IdentityController.updateBusiness', handler: IdentityController.prototype.updateBusiness },
      { label: 'BusinessGenesisController.submitAnswers', handler: BusinessGenesisController.prototype.submitAnswers },
    ];

    for (const { label, handler } of routes) {
      const guards = (Reflect.getMetadata(GUARDS_METADATA, handler) ?? []) as Array<{ name?: string }>;
      const hasWriteLimitGuard = guards.some((g) => g?.name === 'BusinessWriteRateLimitGuard');
      expect(hasWriteLimitGuard, `${label} must carry BusinessWriteRateLimitGuard`).toBe(true);
    }
  });
});
