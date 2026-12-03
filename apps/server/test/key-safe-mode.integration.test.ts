/**
 * P444 / RR-KEY-SAFE-MODE (V1-72) — Real-Postgres integration proof suite.
 *
 * Prefix: `v72f_` (registered in `apps/server/test/helpers/fixture-prefixes.json`
 * as `{ prefix: 'v72f_', owner: 'apps/server/test/key-safe-mode.integration.test.ts', packet: 'V1-72 (RR-KEY-SAFE-MODE)' }`).
 *
 * Proves against REAL Postgres (`DATABASE_URL`), REAL `KeyCortexQueryPipelineService`,
 * REAL `KeyCortexToolLoopService`, REAL `KeyActionBoundaryService`, REAL `AiOversightService`,
 * and REAL `KeyCortexCerebellumService`:
 *   - [V72F-01] Cortex chat POST (`processQuery`): with `KEY_SAFE_MODE=1`, a stubbed gateway
 *               returning `cortex.create_task` executes ZERO tools, skips `safety.check` and
 *               `autonomyOrchestrator.evaluate`, writes ZERO task rows in Postgres, and returns
 *               the safe-mode refusal; negative control with flag off executes normally.
 *   - [V72F-02] Cortex chat stream (`streamQuery`): with `KEY_SAFE_MODE=1`, a stubbed gateway
 *               yielding `cortex.create_task` executes ZERO tools, skips safety/autonomy, and
 *               writes ZERO task rows in Postgres.
 *   - [V72F-03] Helpdesk proposal (`KeyActionBoundaryService.prepare`): with `KEY_SAFE_MODE=1`,
 *               a helpdesk proposal is denied with `DENY` `code: 'SAFE_MODE'` and writes ZERO
 *               support tickets to Postgres.
 *   - [V72F-04] KEY crons (`KeyCortexCerebellumService.scheduledConsolidation`): with
 *               `KEY_SAFE_MODE=1` (even when `ENABLE_SCHEDULERS_IN_TEST=1`), `keyCronsDisabled()`
 *               is true and the cron returns early before touching Postgres or Redis.
 */
import 'reflect-metadata';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import type { PrismaService } from '../src/core/prisma/prisma.service';
import type { KeyActionBoundaryService } from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import type { ModelGatewayService, StreamChunk } from '../src/modules/ai/model-gateway.service';
import type { RedisService } from '../src/core/redis/redis.service';
import type { KeyCortexPersonalityService } from '../src/modules/key-cortex/key-cortex-personality.service';
import type { KeyCortexContextService } from '../src/modules/key-cortex/key-cortex-context.service';
import type { KeyCortexActionsService } from '../src/modules/key-cortex/key-cortex-actions.service';
import type { KeyCortexSessionService } from '../src/modules/key-cortex/key-cortex-session.service';
import type { KeyCortexPromptContextService } from '../src/modules/key-cortex/key-cortex-prompt-context.service';
import type { KeyCortexActionDetectionService } from '../src/modules/key-cortex/key-cortex-action-detection.service';
import type { KeyCortexSuggestionService } from '../src/modules/key-cortex/key-cortex-suggestion.service';
import type { KeyCortexGenomeContextService } from '../src/modules/key-cortex/key-cortex-genome-context.service';
import type { KeyCortexSystemPromptService } from '../src/modules/key-cortex/key-cortex-system-prompt.service';
import type { KeyCortexStructuredOutputService } from '../src/modules/key-cortex/key-cortex-structured-output.service';
import type { KeyCortexMoodDetectionService } from '../src/modules/key-cortex/key-cortex-mood-detection.service';
import type { KeyCortexToolRegistryService } from '../src/modules/key-cortex/key-cortex-tool-registry.service';
import type { AutonomyOrchestratorService } from '../src/modules/key-autonomy/autonomy-orchestrator.service';
import type { KeyAutonomySafetyService } from '../src/modules/key-autonomy/key-autonomy-safety.service';
import type { AutonomyLevelService } from '../src/modules/key-autonomy/autonomy-level.service';
import type { AiMemoryService } from '../src/modules/ai/ai-memory.service';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

// Allow helpdesk_create_ticket to pass v1 module sight so safe mode is tested on the boundary itself
// (same D-399 pattern as key-action-boundary.integration.test.ts).
const helpdeskSight = vi.hoisted(() => ({ seesHelpdesk: true }));
vi.mock('@keyflow/shared', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@keyflow/shared')>();
  const capabilityModule = actual.V1_HIDDEN_MODULES.find((m) =>
    (m.keyTools as readonly string[]).includes('helpdesk_create_ticket'),
  )?.key;
  return {
    ...actual,
    v1ModuleSight: (...args: Parameters<typeof actual.v1ModuleSight>) =>
      helpdeskSight.seesHelpdesk && args[0].key === capabilityModule
        ? 'full'
        : actual.v1ModuleSight(...args),
  };
});

const P = 'v72f_';
const ID = {
  owner: `${P}owner`,
  bizA: `${P}bizA`,
  mOwner: `${P}m_owner`,
  contactA: `${P}contactA`,
};

let db: typeof import('@keyflow/db')['db'];
let prisma: PrismaService;
let boundary: KeyActionBoundaryService;
let savedEnv: Record<string, string | undefined> = {};

const ENV_KEYS = [
  'KEY_SAFE_MODE',
  'KEY_DISABLED',
  'KEY_CRONS_DISABLED',
  'DISABLE_SCHEDULERS',
  'KF_DISABLE_SCHEDULERS',
  'ENABLE_SCHEDULERS_IN_TEST',
] as const;

async function wipeActionState(): Promise<void> {
  for (const sql of [
    `DELETE FROM contact_tasks WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM support_tickets WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM autopilot_settings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_memories WHERE business_id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    await db.$executeRawUnsafe(sql);
  }
}

async function cleanupAll(): Promise<void> {
  await wipeActionState();
  for (const sql of [
    `DELETE FROM contacts WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort cleanup */
    }
  }
}

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;
  const { PrismaService: PrismaServiceCtor } = await import('../src/core/prisma/prisma.service');
  const { EventEmitter2 } = await import('@nestjs/event-emitter');
  const { HelpdeskService } = await import('../src/modules/helpdesk/helpdesk.service');
  const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
  const { AiExecutionLogService } = await import('../src/modules/ai/ai-execution-log.service');
  const { CapabilityContractService } = await import(
    '../src/modules/capabilities/capability-contract.service'
  );
  const { TemporalFlowService } = await import(
    '../src/modules/temporal-flow/temporal-flow.service'
  );
  const { KeyActionBoundaryService: BoundaryCtor } = await import(
    '../src/modules/key-autonomy/action-boundary/key-action-boundary.service'
  );

  prisma = new PrismaServiceCtor();
  const emitter = new EventEmitter2();
  const registry = new Map<unknown, unknown>([
    [CapabilityContractService, new CapabilityContractService()],
    [
      AiOversightService,
      new AiOversightService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never),
    ],
    [HelpdeskService, new HelpdeskService(prisma, emitter)],
    [TemporalFlowService, { emit: vi.fn(async () => undefined) }],
    [AiExecutionLogService, { logToolExecution: vi.fn(async () => 'log_1') }],
  ]);
  const moduleRef = {
    get(token: unknown) {
      if (!registry.has(token)) {
        throw new Error(`no provider for ${String((token as { name?: string })?.name ?? token)}`);
      }
      return registry.get(token);
    },
  };
  boundary = new BoundaryCtor(prisma, moduleRef as never);
  registry.set(BoundaryCtor, boundary);

  await cleanupAll();

  await db.user.create({
    data: { id: ID.owner, email: `${P}owner@test.local`, name: 'V72F Owner', role: 'USER' },
  });
  await db.business.create({
    data: { id: ID.bizA, name: `${P}Safe Mode Business`, ownerId: ID.owner },
  });
  await db.membership.create({
    data: { id: ID.mOwner, userId: ID.owner, businessId: ID.bizA, role: 'OWNER' },
  });
  await db.contact.create({
    data: { id: ID.contactA, businessId: ID.bizA, firstName: 'Ada' },
  });
});

afterAll(async () => {
  if (db) await cleanupAll();
});

beforeEach(async () => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  await wipeActionState();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

async function buildCortexPipelineWithRealPostgres(opts: {
  completeImpl?: () => Promise<unknown>;
  streamImpl?: () => AsyncGenerator<StreamChunk>;
}) {
  const { KeyCortexQueryPipelineService } = await import(
    '../src/modules/key-cortex/key-cortex-query-pipeline.service'
  );
  const { KeyCortexToolLoopService } = await import(
    '../src/modules/key-cortex/key-cortex-tool-loop.service'
  );

  const complete = vi.fn(
    opts.completeImpl ??
      (async () => ({
        content: 'Assistant response',
        provider: 'openai',
        model: 'gpt-4o',
        usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, estimatedCost: 0.001 },
        latencyMs: 5,
        fallbackUsed: false,
      })),
  );

  const streamComplete = vi.fn(
    opts.streamImpl ??
      (async function* (): AsyncGenerator<StreamChunk> {
        yield {
          type: 'content_delta',
          content: 'Streamed response',
          provider: 'openai',
          model: 'gpt-4o',
        };
        yield { type: 'done' };
      }),
  );

  const modelGateway = { complete, streamComplete } as unknown as ModelGatewayService;

  const toolRegistry = {
    getTool: vi.fn((name: string) => ({
      name,
      module: 'cortex',
      riskTier: 2,
      requiresApproval: false,
    })),
    buildGatewayDefinitions: vi.fn().mockReturnValue([]),
    execute: vi.fn(
      async (_name: string, ctx: { businessId: string }, _args: Record<string, unknown>) => {
        const created = await db.contactTask.create({
          data: {
            id: `${P}task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            businessId: ctx.businessId,
            contactId: ID.contactA,
            title: 'Safe mode test task',
            status: 'OPEN',
          },
        });
        return { success: true, data: { id: created.id } };
      },
    ),
  };

  const safety = {
    check: vi.fn().mockResolvedValue({ allowed: true }),
    recordExecution: vi.fn().mockResolvedValue(undefined),
  };

  const autonomyOrchestrator = {
    evaluate: vi.fn().mockResolvedValue({
      allowed: true,
      requiresApproval: false,
      tier: 'full',
      confidence: 1,
      reason: 'ok',
      ruleTrace: [],
      createdAt: new Date(),
    }),
  };

  const autonomyLevelService = {
    resolve: vi.fn().mockResolvedValue({
      level: 3,
      mode: 'pro_auto',
      maxAutoRiskTier: 3,
      label: 'test',
    }),
  };

  const toolLoop = new KeyCortexToolLoopService(
    modelGateway,
    prisma,
    toolRegistry as unknown as KeyCortexToolRegistryService,
    undefined,
    autonomyOrchestrator as unknown as AutonomyOrchestratorService,
    safety as unknown as KeyAutonomySafetyService,
    autonomyLevelService as unknown as AutonomyLevelService,
  );

  const pipeline = new KeyCortexQueryPipelineService(
    modelGateway,
    prisma,
    { get: vi.fn(), setex: vi.fn() } as unknown as RedisService,
    {
      getPersonalityConfig: vi.fn().mockReturnValue({ persona: 'jarvis', temperature: 0.5 }),
      buildSystemPrompt: vi.fn().mockReturnValue('You are KEY.'),
      buildValueBlock: vi.fn().mockResolvedValue(''),
      classifyPersona: vi.fn().mockResolvedValue(undefined),
      selectTone: vi.fn().mockResolvedValue({ tone: '', temperatureAdjustment: 0 }),
    } as unknown as KeyCortexPersonalityService,
    {
      buildContextSnapshot: vi.fn().mockResolvedValue({
        businessId: ID.bizA,
        genomeStage: 'startup',
        executiveReadiness: 50,
      }),
      formatContextForPrompt: vi.fn().mockReturnValue('Context'),
    } as unknown as KeyCortexContextService,
    {
      buildToolDefinitions: vi.fn().mockResolvedValue([]),
      executeActions: vi.fn().mockResolvedValue([]),
    } as unknown as KeyCortexActionsService,
    {
      getOrCreateSession: vi.fn().mockResolvedValue({
        id: `${P}sess_1`,
        businessId: ID.bizA,
        userId: ID.owner,
        status: 'active',
        persona: 'jarvis',
        voice: 'echo',
        mood: 'focused',
        preferredProvider: 'openai',
        messages: [],
        detectedRole: null,
        detectedFunction: null,
      }),
      generateId: vi.fn().mockReturnValue(`${P}msg_1`),
      saveMessage: vi.fn().mockResolvedValue(undefined),
      updateSessionCognitionMetadata: vi.fn().mockResolvedValue(undefined),
      updateRunningSummary: vi.fn().mockResolvedValue(undefined),
    } as unknown as KeyCortexSessionService,
    {
      buildMemoryContext: vi.fn().mockResolvedValue({}),
      buildMessages: vi.fn().mockReturnValue([{ role: 'user', content: 'Create a task' }]),
    } as unknown as KeyCortexPromptContextService,
    toolLoop,
    { detectActions: vi.fn().mockReturnValue([]) } as unknown as KeyCortexActionDetectionService,
    { generateSuggestions: vi.fn().mockResolvedValue([]) } as unknown as KeyCortexSuggestionService,
    {
      getGenomeEnrichedContext: vi.fn().mockResolvedValue({
        recommendations: [],
        signals: [],
        dnaScores: {},
        genomeStage: 'startup',
      }),
      getRankedRecommendations: vi.fn().mockResolvedValue([]),
      shouldSuggestProactiveAction: vi.fn().mockResolvedValue(false),
      getProactiveSuggestions: vi.fn().mockResolvedValue([]),
    } as unknown as KeyCortexGenomeContextService,
    {
      buildV3SystemPrompt: vi.fn().mockReturnValue('V3 prompt'),
      buildV2SystemPrompt: vi.fn().mockReturnValue('V2 prompt'),
      enrichSnapshotFromGenome: vi.fn(),
      enrichSnapshotFromV2: vi.fn(),
    } as unknown as KeyCortexSystemPromptService,
    {
      classifyTaskCategory: vi.fn().mockReturnValue('general'),
      buildStructuredOutputInstructions: vi.fn().mockReturnValue(''),
      parseStructuredResponse: vi.fn().mockReturnValue({
        role: 'assistant',
        recommendation: 'Done',
        confidence: 90,
      }),
    } as unknown as KeyCortexStructuredOutputService,
    { detectMood: vi.fn().mockReturnValue('casual') } as unknown as KeyCortexMoodDetectionService,
  );

  return { pipeline, toolRegistry, safety, autonomyOrchestrator, complete, streamComplete };
}

describe('P444 / RR-KEY-SAFE-MODE (V1-72) — real-Postgres integration', () => {
  it('[V72F-01] Cortex chat POST refuses cortex.create_task under KEY_SAFE_MODE=1 with zero DB rows and zero safety/autonomy calls; flag off executes normally', async () => {
    const { KEY_SAFE_MODE_REASON } = await import('../src/core/config/env');
    let callNum = 0;
    const { pipeline, toolRegistry, safety, autonomyOrchestrator } =
      await buildCortexPipelineWithRealPostgres({
        completeImpl: async () => {
          callNum += 1;
          if (callNum % 2 === 1) {
            return {
              content: '',
              provider: 'openai',
              model: 'gpt-4o',
              toolCalls: [
                {
                  id: 'tc_safe_1',
                  type: 'function',
                  function: { name: 'cortex.create_task', arguments: '{"title":"Follow up"}' },
                },
              ],
              usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, estimatedCost: 0.001 },
              latencyMs: 5,
              fallbackUsed: false,
            };
          }
          return {
            content: KEY_SAFE_MODE_REASON,
            provider: 'openai',
            model: 'gpt-4o',
            usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20, estimatedCost: 0.001 },
            latencyMs: 5,
            fallbackUsed: false,
          };
        },
      });

    process.env.KEY_SAFE_MODE = '1';
    const safeRes = await pipeline.processQuery(
      {
        businessId: ID.bizA,
        userId: ID.owner,
        text: 'Create a follow-up task',
        enableActions: true,
      },
      { integrationV2Enabled: false, genomeV3Enabled: false },
    );

    expect(toolRegistry.execute).not.toHaveBeenCalled();
    expect(safety.check).not.toHaveBeenCalled();
    expect(autonomyOrchestrator.evaluate).not.toHaveBeenCalled();
    expect(safeRes.actions?.[0]).toMatchObject({ status: 'error', error: KEY_SAFE_MODE_REASON });
    const tasksUnderSafeMode = await db.contactTask.count({ where: { businessId: ID.bizA } });
    expect(tasksUnderSafeMode).toBe(0);

    // Negative control: with KEY_SAFE_MODE off, the same Cortex chat executes and persists the task row.
    delete process.env.KEY_SAFE_MODE;
    const normalRes = await pipeline.processQuery(
      {
        businessId: ID.bizA,
        userId: ID.owner,
        text: 'Create a follow-up task',
        enableActions: true,
      },
      { integrationV2Enabled: false, genomeV3Enabled: false },
    );

    expect(toolRegistry.execute).toHaveBeenCalledTimes(1);
    expect(normalRes.actions?.[0]).toMatchObject({ status: 'success' });
    const tasksAfterNormal = await db.contactTask.count({ where: { businessId: ID.bizA } });
    expect(tasksAfterNormal).toBe(1);
  });

  it('[V72F-02] Cortex chat stream refuses cortex.create_task under KEY_SAFE_MODE=1 with zero DB rows and zero safety/autonomy calls', async () => {
    const { KEY_SAFE_MODE_REASON } = await import('../src/core/config/env');
    const { pipeline, toolRegistry, safety, autonomyOrchestrator } =
      await buildCortexPipelineWithRealPostgres({
        completeImpl: async () => ({
          content: KEY_SAFE_MODE_REASON,
          provider: 'openai',
          model: 'gpt-4o',
          usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0.001 },
          latencyMs: 3,
          fallbackUsed: false,
        }),
        streamImpl: async function* (): AsyncGenerator<StreamChunk> {
          yield {
            type: 'tool_call_delta',
            provider: 'openai',
            model: 'gpt-4o',
            toolCall: {
              index: 0,
              id: 'tc_stream_1',
              name: 'cortex.create_task',
              argumentsDelta: '{"title":"Streamed task"}',
            },
          };
          yield { type: 'done' };
        },
      });

    process.env.KEY_SAFE_MODE = '1';
    const chunks: Array<{ type: string; content?: string }> = [];
    for await (const chunk of pipeline.streamQuery(
      {
        businessId: ID.bizA,
        userId: ID.owner,
        text: 'Create a follow-up task via stream',
        enableActions: true,
      },
      { integrationV2Enabled: false, genomeV3Enabled: false },
    )) {
      chunks.push(chunk as { type: string; content?: string });
    }

    expect(chunks.length).toBeGreaterThan(0);
    expect(toolRegistry.execute).not.toHaveBeenCalled();
    expect(safety.check).not.toHaveBeenCalled();
    expect(autonomyOrchestrator.evaluate).not.toHaveBeenCalled();
    const tasksUnderSafeMode = await db.contactTask.count({ where: { businessId: ID.bizA } });
    expect(tasksUnderSafeMode).toBe(0);
  });

  it('[V72F-03] Helpdesk proposal through KeyActionBoundaryService is denied with DENY SAFE_MODE and writes zero support tickets', async () => {
    const { KEY_SAFE_MODE_REASON } = await import('../src/core/config/env');
    await db.autopilotSettings.create({
      data: {
        businessId: ID.bizA,
        autonomyLevel: 4,
        approvedTools: ['helpdesk_create_ticket'],
        blockedTools: [],
      },
    });

    process.env.KEY_SAFE_MODE = '1';
    const prepared = await boundary.prepare(
      ID.bizA,
      'helpdesk_create_ticket',
      { title: 'Safe mode test ticket', description: 'Should be denied' },
      { surface: 'CHAT', principalUserId: ID.owner },
    );

    expect(prepared.disposition).toBe('DENIED');
    expect(prepared.requirement).toEqual({
      kind: 'DENY',
      code: 'SAFE_MODE',
      reason: KEY_SAFE_MODE_REASON,
    });
    const tickets = await db.supportTicket.count({ where: { businessId: ID.bizA } });
    expect(tickets).toBe(0);
  });

  it('[V72F-04] KEY crons report disabled under KEY_SAFE_MODE=1 and return before reading Postgres or Redis', async () => {
    const { keyCronsDisabled } = await import('../src/core/config/env');
    const { KeyCortexCerebellumService } = await import(
      '../src/modules/key-cortex/key-cortex-cerebellum.service'
    );

    process.env.ENABLE_SCHEDULERS_IN_TEST = '1';
    expect(keyCronsDisabled()).toBe(false);

    process.env.KEY_SAFE_MODE = '1';
    expect(keyCronsDisabled()).toBe(true);

    const findManySpy = vi.spyOn(prisma.client.business, 'findMany');
    const redisStub = {
      setNx: vi.fn(),
      get: vi.fn(),
      set: vi.fn(),
    } as unknown as RedisService;

    const cerebellum = new KeyCortexCerebellumService(
      prisma,
      {} as unknown as AiMemoryService,
      redisStub,
    );

    await cerebellum.scheduledConsolidation();
    expect(findManySpy).not.toHaveBeenCalled();
    expect(vi.mocked(redisStub.setNx)).not.toHaveBeenCalled();
  });
});
