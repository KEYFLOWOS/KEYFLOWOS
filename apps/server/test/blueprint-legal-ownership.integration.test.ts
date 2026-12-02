/**
 * V1-FU-BLUEPRINT-LEGAL-OWNERSHIP — Real-Postgres HTTP & DB proof suite.
 *
 * Verifies against real Postgres and real NestJS controllers/guards/services:
 *   - BLO-I1: A settings:write member sending PATCH /blueprint/businesses/:id with
 *     legalProfile.disclaimerAcceptedAt stores ordinary legalProfile fields while
 *     leaving legalProfile.disclaimerAcceptedAt unset in Postgres.
 *   - BLO-I2: POST /blueprint/businesses/:id/infer/onboarding and
 *     POST /business-genesis/businesses/:id/answers carrying disclaimerAcceptedAt
 *     or "legalProfile.disclaimerAcceptedAt" strip the server-owned field.
 *   - BLO-I3: After a settings:write member attempts those spoofed writes, owner
 *     completion via POST /onboarding-concierge/businesses/:id/complete still
 *     records a server-generated disclaimerAcceptedAt AND a matching
 *     legal_disclaimer_accepted TeamActivityLog row attributed to the owner.
 *   - BLO-I4: Even when legalProfile.disclaimerAcceptedAt is pre-populated in
 *     Postgres with NO legal_disclaimer_accepted activity row (pre-fix drift),
 *     owner completion does NOT return early — it records the owner's acceptance
 *     and activity row; conversely, when BOTH the field AND activity row already
 *     exist, completion does not duplicate the activity row.
 *
 * Fixtures: prefix `v92y_` (registered in test/helpers/fixture-prefixes.json),
 * hard-deleted by raw SQL in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { type INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v92y_';
const ID = {
  owner: `${P}owner`,
  settingsWriter: `${P}writer`,
  bizPatch: `${P}bizPatch`,
  bizInfer: `${P}bizInfer`,
  bizComplete: `${P}bizComplete`,
  bizDrift: `${P}bizDrift`,
  bizAlready: `${P}bizAlready`,
};

describe('V1-FU-BLUEPRINT-LEGAL-OWNERSHIP — real-Postgres HTTP & DB proofs', () => {
  let db: typeof import('@keyflow/db').db;
  let app: INestApplication;
  let currentUser: { id: string; role: string } = { id: ID.owner, role: 'USER' };
  let runWithTenant: typeof import('../src/core/tenant/tenant-context').runWithTenant;

  async function cleanup() {
    const statements = [
      `DELETE FROM team_activity_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM genome_evidence WHERE fact_id IN (SELECT id FROM genome_facts WHERE business_id LIKE ${sqlLikePrefix(P)})`,
      `DELETE FROM genome_facts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM genome_module_readiness WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM business_blueprints WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
    ];
    for (const sql of statements) {
      try {
        await db.$executeRawUnsafe(sql);
      } catch {
        /* best-effort cleanup */
      }
    }
  }

  async function createTestBusiness(id: string) {
    await db.business.create({
      data: {
        id,
        name: `Legal Ownership Biz ${id}`,
        slug: `${P}${id.toLowerCase()}-slug`,
        ownerId: ID.owner,
        currency: 'TTD',
        timezone: 'America/Port_of_Spain',
        country: 'TT',
        onboardingComplete: false,
        onboardingCompletedAt: null,
      },
    });
    await db.membership.createMany({
      data: [
        { id: `${id}_m_owner`, userId: ID.owner, businessId: id, role: 'OWNER', maxApprovalTier: 4 },
        {
          id: `${id}_m_writer`,
          userId: ID.settingsWriter,
          businessId: id,
          role: 'ADMIN',
          permissionScopes: { settings: 'write' },
          maxApprovalTier: 2,
        },
      ],
    });
  }

  beforeAll(async () => {
    const dbMod = await import('@keyflow/db');
    db = dbMod.db;

    const tenantCtxMod = await import('../src/core/tenant/tenant-context');
    runWithTenant = tenantCtxMod.runWithTenant;

    const { PrismaService } = await import('../src/core/prisma/prisma.service');
    const { AuthGuard } = await import('../src/core/auth/auth.guard');
    const { BusinessGuard } = await import('../src/core/auth/business.guard');
    const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
    const { GenomeGateGuard } = await import('../src/core/auth/genome-gate.guard');
    const { TemporalFlowService } = await import('../src/modules/temporal-flow/temporal-flow.service');
    const { GenomeScoringService } = await import(
      '../src/modules/business-genome/key-genome/genome-scoring.service'
    );
    const { KeyGenomeService } = await import(
      '../src/modules/business-genome/key-genome/key-genome.service'
    );
    const { GenomeModuleReadinessService } = await import(
      '../src/modules/business-genome/key-genome/genome-module-readiness.service'
    );
    const { KeyGenomeBackfillService } = await import(
      '../src/modules/business-genome/key-genome/key-genome-backfill.service'
    );
    const { BlueprintService } = await import('../src/modules/blueprint/blueprint.service');
    const { BlueprintController } = await import('../src/modules/blueprint/blueprint.controller');
    const { BusinessGenesisController } = await import(
      '../src/modules/business-genesis/business-genesis.controller'
    );
    const { BusinessGenesisService } = await import(
      '../src/modules/business-genesis/business-genesis.service'
    );
    const { ModelGatewayService } = await import('../src/modules/ai/model-gateway.service');
    const { GenesisProjectionService } = await import(
      '../src/modules/business-genesis/projection-engine.service'
    );
    const { GenesisReadinessScorer } = await import(
      '../src/modules/business-genesis/readiness-scorer.service'
    );
    const { GenesisActionPlanBuilder } = await import(
      '../src/modules/business-genesis/action-plan-builder.service'
    );
    const { GenesisDocumentPackService } = await import(
      '../src/modules/business-genesis/genesis-document-pack.service'
    );
    const { GenesisRiskRegisterService } = await import(
      '../src/modules/business-genesis/genesis-risk-register.service'
    );
    const { GenesisMarketStrategyService } = await import(
      '../src/modules/business-genesis/genesis-market-strategy.service'
    );
    const { OnboardingConciergeController } = await import(
      '../src/modules/onboarding-concierge/onboarding-concierge.controller'
    );
    const { OnboardingConciergeService } = await import(
      '../src/modules/onboarding-concierge/onboarding-concierge.service'
    );
    const { OnboardingStateService } = await import(
      '../src/modules/onboarding-concierge/onboarding-state.service'
    );
    const { DemoDataSeederService } = await import(
      '../src/modules/onboarding-concierge/demo-data-seeder.service'
    );
    const { AiUsageService } = await import('../src/modules/ai/ai-usage.service');
    const { CatalogService } = await import('../src/modules/catalog/catalog.service');

    await cleanup();

    await db.user.createMany({
      data: [
        { id: ID.owner, email: `${P}owner@example.test`, name: 'Owner', role: 'USER' },
        { id: ID.settingsWriter, email: `${P}writer@example.test`, name: 'Settings Writer', role: 'USER' },
      ],
    });

    for (const bizId of [ID.bizPatch, ID.bizInfer, ID.bizComplete, ID.bizDrift, ID.bizAlready]) {
      await createTestBusiness(bizId);
    }

    const prismaWrapper = { client: db };
    const moduleRef = await Test.createTestingModule({
      controllers: [BlueprintController, BusinessGenesisController, OnboardingConciergeController],
      providers: [
        { provide: PrismaService, useValue: prismaWrapper },
        { provide: EventEmitter2, useValue: new EventEmitter2() },
        { provide: TemporalFlowService, useValue: { emit: vi.fn(async () => undefined) } },
        { provide: GenomeScoringService, useValue: { computeFactScores: vi.fn(async () => []) } },
        {
          provide: KeyGenomeService,
          useValue: {
            buildIntegrityResult: vi.fn(() => ({
              genomeIntegrity: 20,
              genomeDnaScores: { founder: 20, business: 20, market: 20 },
              genomeDnaConfidence: { founder: 20, business: 20, market: 20 },
              genomeStage: 'CONCEPT',
              threePillarMinimumMet: false,
              executiveReadinessScore: 20,
              readinessBreakdown: {},
              dnaSections: [],
            })),
            getGenomeIntegrity: vi.fn(async () => ({
              genomeIntegrity: 20,
              genomeDnaScores: { founder: 20, business: 20, market: 20 },
              genomeDnaConfidence: { founder: 20, business: 20, market: 20 },
              genomeStage: 'CONCEPT',
              threePillarMinimumMet: false,
              executiveReadinessScore: 20,
              readinessBreakdown: {},
              dnaSections: [],
            })),
          },
        },
        { provide: GenomeModuleReadinessService, useValue: { computeReadiness: vi.fn(async () => undefined) } },
        { provide: KeyGenomeBackfillService, useValue: { backfill: vi.fn(async () => undefined) } },
        { provide: ModelGatewayService, useValue: {} },
        GenesisProjectionService,
        GenesisReadinessScorer,
        { provide: GenesisActionPlanBuilder, useValue: { build: vi.fn(() => ({})) } },
        { provide: GenesisDocumentPackService, useValue: { generatePack: vi.fn(), getPack: vi.fn() } },
        { provide: GenesisRiskRegisterService, useValue: { generateRisks: vi.fn() } },
        { provide: GenesisMarketStrategyService, useValue: {} },
        { provide: AiUsageService, useValue: {} },
        { provide: CatalogService, useValue: {} },
        { provide: OnboardingStateService, useValue: {} },
        { provide: DemoDataSeederService, useValue: {} },
        BlueprintService,
        BusinessGenesisService,
        OnboardingConciergeService,
        AuthGuard,
        BusinessGuard,
        ModuleScopeGuard,
        GenomeGateGuard,
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({
        canActivate: (ctx: { switchToHttp: () => { getRequest: () => Record<string, unknown> } }) => {
          ctx.switchToHttp().getRequest().user = currentUser;
          return true;
        },
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.use(
      (
        req: { params?: Record<string, string>; url?: string },
        _res: unknown,
        next: () => void,
      ) => {
        const m = typeof req.url === 'string' ? req.url.match(/\/businesses\/([^/?]+)/) : null;
        if (m?.[1]) {
          runWithTenant(m[1], currentUser.id, () => next());
        } else {
          next();
        }
      },
    );
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (db) await cleanup();
  });

  it('BLO-I1: settings:write PATCH /blueprint/businesses/:id cannot set legalProfile.disclaimerAcceptedAt', async () => {
    currentUser = { id: ID.settingsWriter, role: 'USER' };
    const res = await request(app.getHttpServer())
      .patch(`/blueprint/businesses/${ID.bizPatch}`)
      .send({
        legalProfile: {
          hasPhysicalLocation: true,
          disclaimerAcceptedAt: '2020-01-01T00:00:00.000Z',
          disclaimerAcceptedBy: ID.settingsWriter,
        },
      });
    expect(res.status).toBe(200);

    const row = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId: ID.bizPatch } });
    const legal = row.legalProfile as Record<string, unknown>;
    expect(legal.hasPhysicalLocation).toBe(true);
    expect(legal.disclaimerAcceptedAt).toBeUndefined();
    expect(legal.disclaimerAcceptedBy).toBeUndefined();
  });

  it('BLO-I2: infer/onboarding and business-genesis/answers strip disclaimerAcceptedAt and legalProfile.disclaimerAcceptedAt', async () => {
    currentUser = { id: ID.settingsWriter, role: 'USER' };

    const inferRes = await request(app.getHttpServer())
      .post(`/blueprint/businesses/${ID.bizInfer}/infer/onboarding`)
      .send({
        answers: {
          hasPhysicalLocation: true,
          disclaimerAcceptedAt: '2020-02-02T00:00:00.000Z',
          'legalProfile.disclaimerAcceptedAt': '2020-03-03T00:00:00.000Z',
        },
      });
    expect(inferRes.status).toBe(201);

    const genesisRes = await request(app.getHttpServer())
      .post(`/business-genesis/businesses/${ID.bizInfer}/answers`)
      .send({
        answers: {
          regulatedIndustry: false,
          disclaimerAcceptedAt: '2020-04-04T00:00:00.000Z',
          'legalProfile.disclaimerAcceptedAt': '2020-05-05T00:00:00.000Z',
        },
      });
    expect(genesisRes.status).toBe(201);

    const row = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId: ID.bizInfer } });
    const legal = row.legalProfile as Record<string, unknown>;
    expect(legal.hasPhysicalLocation).toBe(true);
    expect(legal.regulatedIndustry).toBe(false);
    expect(legal.disclaimerAcceptedAt).toBeUndefined();
  });

  it('BLO-I3: owner onboarding completion after a settings:write spoof attempt still records disclaimerAcceptedAt and owner legal_disclaimer_accepted activity row', async () => {
    currentUser = { id: ID.settingsWriter, role: 'USER' };
    const spoofPatch = await request(app.getHttpServer())
      .patch(`/blueprint/businesses/${ID.bizComplete}`)
      .send({ legalProfile: { disclaimerAcceptedAt: '2019-01-01T00:00:00.000Z' } });
    expect(spoofPatch.status).toBe(200);

    currentUser = { id: ID.owner, role: 'USER' };
    const completeRes = await request(app.getHttpServer())
      .post(`/onboarding-concierge/businesses/${ID.bizComplete}/complete`)
      .send({});
    expect(completeRes.status).toBe(201);
    expect(completeRes.body).toMatchObject({ complete: true });

    const row = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId: ID.bizComplete } });
    const acceptedAt = (row.legalProfile as Record<string, unknown>).disclaimerAcceptedAt;
    expect(typeof acceptedAt).toBe('string');
    expect(acceptedAt).not.toBe('2019-01-01T00:00:00.000Z');

    const logs = await db.teamActivityLog.findMany({
      where: { businessId: ID.bizComplete, action: 'legal_disclaimer_accepted' },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0].userId).toBe(ID.owner);
    expect(logs[0].meta).toMatchObject({ disclaimerAcceptedAt: acceptedAt });
  });

  it('BLO-I4: pre-existing blueprint disclaimerAcceptedAt without a legal_disclaimer_accepted activity row does NOT block owner completion from recording acceptance, whereas having both skips duplication', async () => {
    // Seed blueprint with a legacy/spoofed disclaimerAcceptedAt directly in Postgres and NO activity row
    await db.businessBlueprint.create({
      data: {
        id: `${P}bp_drift`,
        businessId: ID.bizDrift,
        legalProfile: { disclaimerAcceptedAt: '2018-06-01T00:00:00.000Z', country: 'TT' },
      },
    });

    currentUser = { id: ID.owner, role: 'USER' };
    const driftRes = await request(app.getHttpServer())
      .post(`/onboarding-concierge/businesses/${ID.bizDrift}/complete`)
      .send({});
    expect(driftRes.status).toBe(201);

    const driftRow = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId: ID.bizDrift } });
    const driftAccepted = (driftRow.legalProfile as Record<string, unknown>).disclaimerAcceptedAt;
    expect(typeof driftAccepted).toBe('string');
    expect(driftAccepted).not.toBe('2018-06-01T00:00:00.000Z');
    expect((driftRow.legalProfile as Record<string, unknown>).country).toBe('TT');

    const driftLogs = await db.teamActivityLog.findMany({
      where: { businessId: ID.bizDrift, action: 'legal_disclaimer_accepted' },
    });
    expect(driftLogs).toHaveLength(1);
    expect(driftLogs[0].userId).toBe(ID.owner);
    expect(driftLogs[0].meta).toMatchObject({ disclaimerAcceptedAt: driftAccepted });

    // Contrast: bizAlready has BOTH the field AND a legal_disclaimer_accepted activity row
    const existingTimestamp = '2026-11-01T10:00:00.000Z';
    await db.businessBlueprint.create({
      data: {
        id: `${P}bp_already`,
        businessId: ID.bizAlready,
        legalProfile: { disclaimerAcceptedAt: existingTimestamp },
      },
    });
    await db.teamActivityLog.create({
      data: {
        id: `${P}log_already`,
        businessId: ID.bizAlready,
        userId: ID.owner,
        module: 'settings',
        action: 'legal_disclaimer_accepted',
        entityType: 'business',
        entityId: ID.bizAlready,
        title: 'Accepted the legal disclaimer on completing onboarding',
        meta: { disclaimerAcceptedAt: existingTimestamp },
      },
    });

    const alreadyRes = await request(app.getHttpServer())
      .post(`/onboarding-concierge/businesses/${ID.bizAlready}/complete`)
      .send({});
    expect(alreadyRes.status).toBe(201);

    const alreadyRow = await db.businessBlueprint.findUniqueOrThrow({ where: { businessId: ID.bizAlready } });
    expect((alreadyRow.legalProfile as Record<string, unknown>).disclaimerAcceptedAt).toBe(existingTimestamp);
    const alreadyLogs = await db.teamActivityLog.findMany({
      where: { businessId: ID.bizAlready, action: 'legal_disclaimer_accepted' },
    });
    expect(alreadyLogs).toHaveLength(1);
  });
});
