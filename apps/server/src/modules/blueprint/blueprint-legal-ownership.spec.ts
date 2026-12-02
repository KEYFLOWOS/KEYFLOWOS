import { describe, expect, it, vi } from 'vitest';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { BlueprintService } from './blueprint.service';
import type { BlueprintPatch } from './blueprint.types';

function makeBlueprintHarness(initialLegalProfile: Record<string, unknown> = {}) {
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
    legalProfile: { ...initialLegalProfile },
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
      findFirst: vi.fn(async () => null),
    },
  };

  const prisma = {
    client: {
      ...tx,
      $transaction: vi.fn(async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx)),
    },
  };

  const keyGenome = {
    buildIntegrityResult: vi.fn(() => ({
      genomeIntegrity: 10,
      genomeDnaScores: {},
      genomeDnaConfidence: {},
      genomeStage: 'CONCEPT',
      threePillarMinimumMet: false,
      executiveReadinessScore: 10,
      readinessBreakdown: {},
      dnaSections: [],
    })),
  };

  const service = new BlueprintService(
    prisma as never,
    { emit: vi.fn(async () => undefined) } as never,
    { computeFactScores: vi.fn(async () => []) } as never,
    keyGenome as never,
    { computeReadiness: vi.fn(async () => undefined) } as never,
    { backfill: vi.fn(async () => undefined) } as never,
    new EventEmitter2(),
  );

  return { service, stored, tx };
}

describe('V1-FU-BLUEPRINT-LEGAL-OWNERSHIP — server-owned legal-record fields (unit RED -> GREEN)', () => {
  it('BLO-U1: updateBlueprint strips legalProfile.disclaimerAcceptedAt and other server-owned legal-record keys while keeping ordinary legalProfile fields', async () => {
    const { service, stored } = makeBlueprintHarness();
    const patch = {
      legalProfile: {
        hasPhysicalLocation: true,
        regulatedIndustry: false,
        disclaimerAcceptedAt: '2020-01-01T00:00:00.000Z',
        disclaimerAcceptedBy: 'usr_spoof',
        disclaimerVersion: 'v99',
        termsAcceptedAt: '2020-01-01T00:00:00.000Z',
        termsAcceptedBy: 'usr_spoof',
      },
    } as unknown as BlueprintPatch;

    const updated = await service.updateBlueprint('biz_1', patch);

    expect(updated.legalProfile).toEqual({
      hasPhysicalLocation: true,
      regulatedIndustry: false,
    });
    expect(stored.legalProfile).toEqual({
      hasPhysicalLocation: true,
      regulatedIndustry: false,
    });
  });

  it('BLO-U2: inferFromOnboarding strips both answers.disclaimerAcceptedAt and dotted legalProfile.disclaimerAcceptedAt while keeping ordinary answers', async () => {
    const { service, stored } = makeBlueprintHarness();

    const updated = await service.inferFromOnboarding('biz_1', {
      hasPhysicalLocation: true,
      disclaimerAcceptedAt: '2020-02-02T00:00:00.000Z',
      'legalProfile.disclaimerAcceptedAt': '2020-03-03T00:00:00.000Z',
      'legalProfile.disclaimerAcceptedBy': 'usr_spoof',
    });

    expect(updated.legalProfile).toEqual({ hasPhysicalLocation: true });
    expect((stored.legalProfile as Record<string, unknown>).disclaimerAcceptedAt).toBeUndefined();
    expect((stored.legalProfile as Record<string, unknown>).disclaimerAcceptedBy).toBeUndefined();
  });

  it('BLO-U3: updateBlueprint preserves an existing server-recorded disclaimerAcceptedAt when a client patch tries to overwrite or clear it', async () => {
    const serverTimestamp = '2026-12-02T12:00:00.000Z';
    const { service, stored } = makeBlueprintHarness({
      disclaimerAcceptedAt: serverTimestamp,
      hasPhysicalLocation: false,
    });

    await service.updateBlueprint('biz_1', {
      legalProfile: {
        hasPhysicalLocation: true,
        disclaimerAcceptedAt: '1999-01-01T00:00:00.000Z',
      },
    });
    expect(stored.legalProfile).toEqual({
      hasPhysicalLocation: true,
      disclaimerAcceptedAt: serverTimestamp,
    });

    await service.updateBlueprint('biz_1', {
      legalProfile: {
        disclaimerAcceptedAt: null as unknown as string,
      },
    });
    expect((stored.legalProfile as Record<string, unknown>).disclaimerAcceptedAt).toBe(serverTimestamp);
  });
});
