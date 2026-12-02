/**
 * V1-FU-BLUEPRINT-POOL-CONTENTION — Real-Postgres pool contention, lock_timeout,
 * and per-business write rate-limit proofs.
 *
 * Verifies against real Postgres:
 *   - BPC-I1: On a constrained pg pool (max: 6, connectionTimeoutMillis: 2500),
 *     18 concurrent writers for bizA (6 caller-transaction writers + 12
 *     non-transaction writers) plus concurrent queries for an unrelated tenant
 *     bizB complete with ZERO pool connect timeouts and 100% bizB availability.
 *   - BPC-I2: When a holder locks bizLock's blueprint row past lock_timeout,
 *     a concurrent updateBlueprint writer times out cleanly via Postgres
 *     transaction-local lock_timeout (55P03 -> 503 ServiceUnavailableException)
 *     in < 4.5s and returns its pooled connection instead of hanging 15s.
 *   - BPC-I3: Real HTTP BlueprintController, IdentityController, and
 *     BusinessGenesisController enforce per-route, per-business 429 rate limits
 *     across distinct X-Forwarded-For client IPs without throttling a second
 *     unrelated business on the same route.
 *
 * Fixtures: prefix `v93d_` (registered in test/helpers/fixture-prefixes.json),
 * hard-deleted by raw SQL in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { ServiceUnavailableException, type INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v93d_';
const ID = {
  owner: `${P}owner`,
  bizContend: `${P}bizContend`,
  bizInnocent: `${P}bizInnocent`,
  bizLock: `${P}bizLock`,
  bizRateA: `${P}bizRateA`,
  bizRateB: `${P}bizRateB`,
};

function isPoolTimeoutError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /timeout exceeded when trying to connect|connection pool|P2024|timed out fetching a new connection/i.test(msg);
}

describe('V1-FU-BLUEPRINT-POOL-CONTENTION — real-Postgres pool, lock_timeout, and per-business rate-limit proofs', () => {
  let db: typeof import('@keyflow/db').db;
  let smallPrisma: PrismaClient;
  let app: INestApplication;
  let currentUser: { id: string; role: string } = { id: ID.owner, role: 'USER' };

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

  async function createBiz(id: string) {
    await db.business.create({
      data: {
        id,
        name: `Pool Contention Biz ${id}`,
        slug: `${P}${id.toLowerCase()}-slug`,
        ownerId: ID.owner,
        currency: 'TTD',
        timezone: 'America/Port_of_Spain',
        country: 'TT',
      },
    });
    await db.membership.create({
      data: { id: `${id}_m_owner`, userId: ID.owner, businessId: id, role: 'OWNER', maxApprovalTier: 4 },
    });
  }

  beforeAll(async () => {
    const dbMod = await import('@keyflow/db');
    db = dbMod.db;

    await cleanup();

    await db.user.create({
      data: { id: ID.owner, email: `${P}owner@example.test`, name: 'Pool Owner', role: 'USER' },
    });

    for (const id of [ID.bizContend, ID.bizInnocent, ID.bizLock, ID.bizRateA, ID.bizRateB]) {
      await createBiz(id);
    }

    // Seed blueprint + 6 genome facts for bizContend so computeFactScores & computeReadiness do real DB work
    await db.businessBlueprint.create({
      data: {
        id: `${P}bp_contend`,
        businessId: ID.bizContend,
        identity: { name: 'Contend Co' },
      },
    });
    for (let i = 0; i < 6; i++) {
      await db.genomeFact.create({
        data: {
          id: `${P}fact_${i}`,
          businessId: ID.bizContend,
          section: 'identity',
          domain: `identity.field_${i}`,
          field: `field_${i}`,
          value: `val_${i}`,
          valueType: 'string',
          sourceType: 'USER_INPUT',
          verificationStatus: 'USER_VERIFIED',
          riskIfWrong: 'LOW',
        },
      });
    }

    await db.businessBlueprint.create({
      data: {
        id: `${P}bp_lock`,
        businessId: ID.bizLock,
        identity: { name: 'Lock Co' },
      },
    });

    // Dedicated constrained PrismaClient pool (connection_limit=6, pool_timeout=2s)
    // to deterministically reproduce the shared-pool self-deadlock hazard without
    // disturbing other suites.
    const baseUrl = process.env.DATABASE_URL ?? '';
    const sep = baseUrl.includes('?') ? '&' : '?';
    smallPrisma = new PrismaClient({
      datasourceUrl: `${baseUrl}${sep}connection_limit=6&pool_timeout=2`,
    });

    // Real HTTP app for BPC-I3 (per-route, per-business rate limits across Blueprint, Identity, Genesis)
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
    const { IdentityController } = await import('../src/modules/identity/identity.controller');
    const { IdentityService } = await import('../src/modules/identity/identity.service');
    const { IdentitySignupService } = await import('../src/modules/identity/identity-signup.service');
    const { IdentityPasswordService } = await import('../src/modules/identity/identity-password.service');
    const { AuthSecurityService } = await import('../src/modules/identity/auth-security.service');
    const { BusinessContextService } = await import('../src/modules/identity/business-context.service');
    const { AiUsageService } = await import('../src/modules/ai/ai-usage.service');
    const { SupabaseAdminService } = await import('../src/core/auth/supabase-admin.service');
    const { REDIS_CLIENT } = await import('../src/core/redis/redis.constants');

    const prismaWrapper = { client: db };
    const moduleRef = await Test.createTestingModule({
      controllers: [BlueprintController, BusinessGenesisController, IdentityController],
      providers: [
        { provide: PrismaService, useValue: prismaWrapper },
        { provide: REDIS_CLIENT, useValue: null },
        { provide: EventEmitter2, useValue: new EventEmitter2() },
        { provide: TemporalFlowService, useValue: { emit: vi.fn(async () => undefined) } },
        { provide: GenomeScoringService, useValue: { computeFactScores: vi.fn(async () => []) } },
        {
          provide: KeyGenomeService,
          useValue: {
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
        {
          provide: IdentityService,
          useValue: {
            assertBusinessOwner: vi.fn(async () => undefined),
            updateBusiness: vi.fn(async (businessId: string, body: Record<string, unknown>) => ({
              id: businessId,
              ...body,
            })),
          },
        },
        { provide: IdentitySignupService, useValue: {} },
        { provide: IdentityPasswordService, useValue: {} },
        { provide: AuthSecurityService, useValue: { enforce: vi.fn(async () => undefined) } },
        { provide: BusinessContextService, useValue: {} },
        { provide: AiUsageService, useValue: {} },
        { provide: SupabaseAdminService, useValue: {} },
        BlueprintService,
        BusinessGenesisService,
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
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (smallPrisma) await smallPrisma.$disconnect();
    if (db) await cleanup();
  });

  it('BPC-I1: 18 concurrent writers (6 caller-tx + 12 non-tx) on a max-6 pg pool suffer 0 pool connect timeouts and leave innocent tenant queries 100% healthy', async () => {
    const { GenomeEvidenceService } = await import(
      '../src/modules/business-genome/key-genome/genome-evidence.service'
    );
    const { GenomeScoringService } = await import(
      '../src/modules/business-genome/key-genome/genome-scoring.service'
    );
    const { GenomeModuleReadinessService } = await import(
      '../src/modules/business-genome/key-genome/genome-module-readiness.service'
    );
    const { BlueprintService } = await import('../src/modules/blueprint/blueprint.service');

    const smallPrismaWrapper = { client: smallPrisma };
    const evidence = new GenomeEvidenceService(smallPrismaWrapper as never);
    const scoring = new GenomeScoringService(smallPrismaWrapper as never, evidence);
    const readiness = new GenomeModuleReadinessService(smallPrismaWrapper as never);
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
    const svc = new BlueprintService(
      smallPrismaWrapper as never,
      { emit: vi.fn(async () => undefined) } as never,
      scoring,
      keyGenome as never,
      readiness,
      { backfill: vi.fn(async () => undefined) } as never,
      new EventEmitter2(),
    );

    const poolTimeouts: string[] = [];
    const innocentErrors: string[] = [];

    const callerTxWriters = Array.from({ length: 6 }, (_, i) =>
      smallPrisma
        .$transaction(
          async (tx) => {
            // Simulate completion / auto-configure holding business row then writing blueprint inside tx
            await tx.$queryRaw`SELECT id FROM businesses WHERE id = ${ID.bizContend} FOR NO KEY UPDATE`;
            await svc.updateBlueprint(
              ID.bizContend,
              { identity: { tagline: `tx-writer-${i}` } },
              tx as never,
            );
          },
          { maxWait: 10_000, timeout: 15_000 },
        )
        .catch((err: unknown) => {
          if (isPoolTimeoutError(err)) {
            poolTimeouts.push(`caller-tx-${i}: ${err instanceof Error ? err.message : String(err)}`);
          } else {
            throw err;
          }
        }),
    );

    const nonTxWriters = Array.from({ length: 12 }, (_, i) =>
      svc
        .updateBlueprint(ID.bizContend, { identity: { mission: `nontx-writer-${i}` } })
        .catch((err: unknown) => {
          if (isPoolTimeoutError(err)) {
            poolTimeouts.push(`non-tx-${i}: ${err instanceof Error ? err.message : String(err)}`);
          }
        }),
    );

    const innocentQueries = Array.from({ length: 6 }, (_, i) =>
      new Promise<void>((resolve) => setTimeout(resolve, i * 25)).then(() =>
        smallPrisma.business
          .findUniqueOrThrow({ where: { id: ID.bizInnocent }, select: { id: true } })
          .then(() => undefined)
          .catch((err: unknown) => {
            innocentErrors.push(`innocent-${i}: ${err instanceof Error ? err.message : String(err)}`);
          }),
      ),
    );

    await Promise.all([...callerTxWriters, ...nonTxWriters, ...innocentQueries]);

    expect(poolTimeouts).toEqual([]);
    expect(innocentErrors).toEqual([]);
  });

  it('BPC-I2: lockBlueprintRecord aborts a blocked writer via transaction-local lock_timeout (< 4.5s) as ServiceUnavailableException instead of hanging', async () => {
    const { BlueprintService } = await import('../src/modules/blueprint/blueprint.service');
    const prismaWrapper = { client: db };
    const svc = new BlueprintService(
      prismaWrapper as never,
      { emit: vi.fn(async () => undefined) } as never,
      { computeFactScores: vi.fn(async () => []) } as never,
      {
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
      } as never,
      { computeReadiness: vi.fn(async () => undefined) } as never,
      { backfill: vi.fn(async () => undefined) } as never,
      new EventEmitter2(),
    );

    let releaseLock!: () => void;
    const holdPromise = db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM business_blueprints WHERE business_id = ${ID.bizLock} FOR UPDATE`;
        await new Promise<void>((resolve) => {
          releaseLock = resolve;
          setTimeout(resolve, 6_000);
        });
      },
      { maxWait: 5_000, timeout: 10_000 },
    );

    // Give the holder a moment to acquire the row lock
    await new Promise((r) => setTimeout(r, 150));

    const start = Date.now();
    let caught: unknown = null;
    try {
      await svc.updateBlueprint(ID.bizLock, { identity: { tagline: 'blocked' } });
    } catch (err: unknown) {
      caught = err;
    } finally {
      releaseLock?.();
      await holdPromise.catch(() => undefined);
    }

    const elapsedMs = Date.now() - start;
    expect(caught).toBeInstanceOf(ServiceUnavailableException);
    expect(elapsedMs).toBeLessThan(4_500);
  });

  it('BPC-I3: blueprint, genesis answers, and business profile write routes enforce per-route per-business 429 limits across distinct client IPs without throttling another business', async () => {
    currentUser = { id: ID.owner, role: 'USER' };

    // 1. PATCH /blueprint/businesses/:id hits 429 for bizRateA even with a distinct X-Forwarded-For per call
    const bpStatuses: number[] = [];
    for (let i = 0; i < 35; i++) {
      const res = await request(app.getHttpServer())
        .patch(`/blueprint/businesses/${ID.bizRateA}`)
        .set('X-Forwarded-For', `10.0.1.${i + 1}`)
        .send({ identity: { tagline: `tag-${i}` } });
      bpStatuses.push(res.status);
    }
    expect(bpStatuses[0]).toBe(200);
    expect(bpStatuses).toContain(429);

    // An unrelated business bizRateB on the exact same route is NOT throttled
    const bpOther = await request(app.getHttpServer())
      .patch(`/blueprint/businesses/${ID.bizRateB}`)
      .set('X-Forwarded-For', '10.0.1.99')
      .send({ identity: { tagline: 'other-biz-ok' } });
    expect(bpOther.status).toBe(200);

    // 2. PATCH /identity/businesses/:id hits 429 for bizRateA across distinct IPs
    const idStatuses: number[] = [];
    for (let i = 0; i < 35; i++) {
      const res = await request(app.getHttpServer())
        .patch(`/identity/businesses/${ID.bizRateA}`)
        .set('X-Forwarded-For', `10.0.2.${i + 1}`)
        .send({ name: `Name ${i}` });
      idStatuses.push(res.status);
    }
    expect(idStatuses[0]).toBe(200);
    expect(idStatuses).toContain(429);

    const idOther = await request(app.getHttpServer())
      .patch(`/identity/businesses/${ID.bizRateB}`)
      .set('X-Forwarded-For', '10.0.2.99')
      .send({ name: 'Other Biz Name' });
    expect(idOther.status).toBe(200);

    // 3. POST /business-genesis/businesses/:id/answers hits 429 for bizRateA across distinct IPs
    const genStatuses: number[] = [];
    for (let i = 0; i < 35; i++) {
      const res = await request(app.getHttpServer())
        .post(`/business-genesis/businesses/${ID.bizRateA}/answers`)
        .set('X-Forwarded-For', `10.0.3.${i + 1}`)
        .send({ answers: { hasPhysicalLocation: true } });
      genStatuses.push(res.status);
    }
    expect(genStatuses[0]).toBe(201);
    expect(genStatuses).toContain(429);
  });
});
