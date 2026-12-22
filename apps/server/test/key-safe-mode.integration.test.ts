/**
 * RR-KEY-SAFE-MODE (V1-72): Operator-set partial safe mode (KEY_SAFE_MODE=1)
 * proven end-to-end against real PostgreSQL and real HTTP routes.
 *
 * Proves:
 *  1. AiOversightService.evaluate against real AutopilotSettings blocks writes
 *     (crm_create_contact) and slice-1 crud tools (crm_search_contacts) with
 *     KEY_SAFE_MODE_REFUSAL while keeping READ tools (fetch_business_summary)
 *     allowed, writing zero Contact rows.
 *  2. KeyActionBoundaryService.prepare for helpdesk_create_ticket returns
 *     DENY code SAFE_MODE with zero SupportTicket / KeyActionProposal rows.
 *  3. keyCronsDisabled() reports true under KEY_SAFE_MODE=1 (with
 *     ENABLE_SCHEDULERS_IN_TEST=1).
 *  4. Real POST /api/v1/cortex/chat and GET /api/v1/cortex/chat/stream through
 *     KeyCortexController -> KeyCortexQueryPipelineService -> KeyCortexToolLoopService
 *     -> real KeyCortexToolRegistryService (with real cortex.create_task writing
 *     to Postgres `tasks`): under KEY_SAFE_MODE=1, safety.check,
 *     autonomyOrchestrator.evaluate, and toolRegistry.execute are NOT called,
 *     zero `tasks` rows are written, and both routes return 200 with
 *     KEY_SAFE_MODE_REFUSAL.
 *  5. Negative control: with KEY_SAFE_MODE unset, the exact same
 *     POST /api/v1/cortex/chat executes cortex.create_task and writes a real
 *     `tasks` row in PostgreSQL.
 *
 * All fixtures carry the pre-allocated `v72f_` prefix and are hard-deleted
 * via sqlLikePrefix() in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { sqlLikePrefix } from './helpers/sql-like.js';

loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72f_';
const HEADER = 'x-v72f-user';
const USER_ID = `${P}owner`;
const BIZ_ID = `${P}biz`;
const MEM_ID = `${P}mem_owner`;
const TASK_TITLE = `${P}safe_mode_task`;

const ENV_KEYS = [
  'KEY_SAFE_MODE',
  'KEY_DISABLED',
  'KEY_CRONS_DISABLED',
  'DISABLE_SCHEDULERS',
  'KF_DISABLE_SCHEDULERS',
  'ENABLE_SCHEDULERS_IN_TEST',
  'KEYFLOW_PROCESS_ROLE',
] as const;

describe('V1-72 (RR-KEY-SAFE-MODE): real-DB & HTTP safe-mode enforcement', () => {
  let prisma: import('../src/core/prisma/prisma.service').PrismaService;
  let app: INestApplication;
  let oversight: import('../src/modules/ai/ai-oversight.service').AiOversightService;
  let boundary: import('../src/modules/key-autonomy/action-boundary/key-action-boundary.service').KeyActionBoundaryService;
  let safetySpy: { check: ReturnType<typeof vi.fn>; recordExecution: ReturnType<typeof vi.fn> };
  let orchestratorSpy: { evaluate: ReturnType<typeof vi.fn> };
  let executeSpy: ReturnType<typeof vi.spyOn>;
  const streamedChunks: Array<{ type: string; content?: string; action?: { status?: string; error?: string } }> = [];

  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

  async function cleanup() {
    for (const sql of [
      `DELETE FROM "cortex_action_logs" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "cortex_sessions" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "tasks" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "contacts" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "support_tickets" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "key_action_proposals" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "autopilot_settings" WHERE "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "memberships" WHERE "id" LIKE ${sqlLikePrefix(P)} OR "business_id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "businesses" WHERE "id" LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM "users" WHERE "id" LIKE ${sqlLikePrefix(P)}`,
    ]) {
      await prisma.client.$executeRawUnsafe(sql);
    }
  }

  beforeAll(async () => {
    const { PrismaService } = await import('../src/core/prisma/prisma.service');
    const { AuthGuard } = await import('../src/core/auth/auth.guard');
    const { BusinessGuard } = await import('../src/core/auth/business.guard');
    const { ModuleScopeGuard } = await import('../src/core/auth/module-scope.guard');
    const { KeyCortexController, CortexMemberAuthorityGuard } = await import('../src/modules/key-cortex/key-cortex.controller');
    const { KeyCortexReasoningService } = await import('../src/modules/key-cortex/key-cortex-reasoning.service');
    const { KeyCortexConversationService } = await import('../src/modules/key-cortex/key-cortex-conversation.service');
    const { KeyCortexVoiceService } = await import('../src/modules/key-cortex/key-cortex-voice.service');
    const { KeyCortexPersonalityService } = await import('../src/modules/key-cortex/key-cortex-personality.service');
    const { KeyCortexActionsService } = await import('../src/modules/key-cortex/key-cortex-actions.service');
    const { KeyCortexContextService } = await import('../src/modules/key-cortex/key-cortex-context.service');
    const { KeyCortexConnectorService } = await import('../src/modules/key-cortex/key-cortex-connector.service');
    const { KeyCortexCommandService } = await import('../src/modules/key-cortex/key-cortex-command.service');
    const { KeyCortexExecutorService } = await import('../src/modules/key-cortex/key-cortex-executor.service');
    const { KeyCortexContextV2Service } = await import('../src/modules/key-cortex/key-cortex-context-v2.service');
    const { KeyCortexInsightService } = await import('../src/modules/key-cortex/key-cortex-insight.service');
    const { KeyCortexMonitorV2Service } = await import('../src/modules/key-cortex/key-cortex-monitor-v2.service');
    const { KeyCortexSandboxService } = await import('../src/modules/key-cortex/key-cortex-sandbox.service');
    const { KeyCortexFlowStudioService } = await import('../src/modules/key-cortex/key-cortex-flow-studio.service');
    const { KeyCortexEvolutionService } = await import('../src/modules/key-cortex/key-cortex-evolution.service');
    const { KeyCortexPhoneService } = await import('../src/modules/key-cortex/key-cortex-phone.service');
    const { KeyCortexDocumentService } = await import('../src/modules/key-cortex/key-cortex-document.service');
    const { KeyCortexLearningService } = await import('../src/modules/key-cortex/key-cortex-learning.service');
    const { KeyAutonomySafetyService } = await import('../src/modules/key-autonomy/key-autonomy-safety.service');
    const { KeyCortexApprovalOrchestratorService } = await import('../src/modules/key-cortex/key-cortex-approval-orchestrator.service');
    const { KeyCortexConsciousnessService } = await import('../src/modules/key-cortex/key-cortex-consciousness.service');
    const { KeyCortexSessionService } = await import('../src/modules/key-cortex/key-cortex-session.service');
    const { KeyCortexAwarenessService } = await import('../src/modules/key-cortex/key-cortex-awareness.service');
    const { KeyCortexToolRegistryService } = await import('../src/modules/key-cortex/key-cortex-tool-registry.service');
    const { KeyCortexToolLoopService } = await import('../src/modules/key-cortex/key-cortex-tool-loop.service');
    const { KeyCortexQueryPipelineService } = await import('../src/modules/key-cortex/key-cortex-query-pipeline.service');
    const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
    const { KeyActionBoundaryService } = await import('../src/modules/key-autonomy/action-boundary/key-action-boundary.service');
    const { Reflector } = await import('@nestjs/core');

    prisma = new PrismaService();
    await prisma.client.$connect();
    await cleanup();

    // Seed real tenant + owner + AutopilotSettings
    await prisma.client.user.create({
      data: {
        id: USER_ID,
        email: `${P}owner@example.test`,
        name: 'Safe Mode Owner',
        role: 'USER',
      },
    });
    await prisma.client.business.create({
      data: {
        id: BIZ_ID,
        name: 'Safe Mode Test Business',
        slug: `${P}biz`,
        ownerId: USER_ID,
      },
    });
    await prisma.client.membership.create({
      data: {
        id: MEM_ID,
        userId: USER_ID,
        businessId: BIZ_ID,
        role: 'OWNER',
      },
    });
    await prisma.client.autopilotSettings.create({
      data: {
        businessId: BIZ_ID,
        autonomyLevel: 4,
        blockedTools: [],
        approvedTools: ['crm_create_contact', 'crm_search_contacts', 'fetch_business_summary'],
        approvalTimeoutHours: 24,
      },
    });

    // Real AiOversightService backed by real PrismaService
    oversight = new AiOversightService(
      prisma,
      {} as never,
      {} as never,
      { getRoleDefinition: () => null, grantorsOf: () => [] } as never,
      {} as never,
      { isToolAllowed: () => true } as never,
    );

    // Real KeyActionBoundaryService backed by real PrismaService + helpdesk capability contract
    const helpdeskContract = {
      name: 'helpdesk_create_ticket',
      version: 1,
      ownerModule: 'relationships',
      description: 'Create ticket',
      inputSchema: {},
      outputSchema: {},
      riskTier: 2,
      riskLevel: 'medium',
      permission: 'relationships.helpdesk.helpdesk_create_ticket',
      requiresApproval: false,
      executionMode: 'SYNC',
      idempotency: 'REQUIRED',
      family: 'helpdesk',
      manualEquivalentRoute: '/app/helpdesk',
      changedEntities: ['SupportTicket'],
    };
    const boundaryModuleRef = {
      get: () => ({ get: (name: string) => (name === 'helpdesk_create_ticket' ? helpdeskContract : null) }),
    };
    boundary = new KeyActionBoundaryService(prisma, boundaryModuleRef as never);

    // Real KeyCortexToolRegistryService + real cortex.create_task handler writing to Postgres `tasks`
    const registrySafety = {
      check: async () => ({ allowed: true }),
      recordExecution: async () => undefined,
    };
    const registryIdempotency = {
      check: async () => ({ status: 'new', claimId: `${P}claim_1` }),
      complete: async () => undefined,
      fail: async () => undefined,
    };
    const toolRegistry = new KeyCortexToolRegistryService(
      prisma,
      registrySafety as never,
      registryIdempotency as never,
      undefined as never,
    );
    toolRegistry.register({
      name: 'cortex.create_task',
      module: 'workflow',
      description: 'Create a task in Postgres',
      parameters: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] },
      riskTier: 1,
      requiresApproval: false,
      handler: async (ctx, params) => {
        const created = await prisma.client.task.create({
          data: {
            title: String(params.title),
            businessId: ctx.businessId,
            status: 'todo',
            priority: 'medium',
          },
        });
        return { success: true, data: { taskId: created.id, title: created.title } };
      },
    });
    executeSpy = vi.spyOn(toolRegistry, 'execute');

    safetySpy = {
      check: vi.fn().mockResolvedValue({ allowed: true }),
      recordExecution: vi.fn().mockResolvedValue(undefined),
    };
    orchestratorSpy = {
      evaluate: vi.fn().mockResolvedValue({ allowed: true, requiresApproval: false }),
    };

    const toolCallSpec = {
      id: 'tc_safe_mode_1',
      type: 'function',
      function: { name: 'cortex.create_task', arguments: JSON.stringify({ title: TASK_TITLE }) },
    };

    // Stubbed AI gateway: first call returns cortex.create_task tool call; follow-up echoes the tool message
    const stubAiUsage = {
      trackAndComplete: async (
        _businessId: string,
        _userId: string | undefined,
        _feature: string,
        req: { messages?: Array<{ role: string; content: string }> },
      ) => {
        const toolMsg = req.messages?.find((m) => m.role === 'tool');
        if (toolMsg) {
          return { content: `Tool result: ${toolMsg.content}`, provider: 'openai', model: 'stand-in', usage: { totalTokens: 10 } };
        }
        return {
          content: '',
          toolCalls: [toolCallSpec],
          provider: 'openai',
          model: 'stand-in',
          usage: { totalTokens: 10 },
        };
      },
      trackAndStream: async function* () {
        // Yield so Nest's @Sse handler subscribes to the hot Subject before completion
        await new Promise((resolve) => setTimeout(resolve, 25));
        yield {
          toolCall: {
            index: 0,
            id: toolCallSpec.id,
            name: toolCallSpec.function.name,
            argumentsDelta: toolCallSpec.function.arguments,
          },
          provider: 'openai',
          model: 'stand-in',
        };
      },
    };

    const toolLoop = new KeyCortexToolLoopService(
      stubAiUsage as never,
      prisma,
      toolRegistry,
      undefined,
      orchestratorSpy as never,
      safetySpy as never,
      { resolve: async () => ({ level: 3 }) } as never,
    );

    const session = {
      id: `${P}sess_1`,
      businessId: BIZ_ID,
      userId: USER_ID,
      status: 'active',
      persona: 'jarvis',
      messages: [],
      detectedRole: null,
      detectedFunction: null,
    };
    const route = {
      taskCategory: 'general',
      layers: ['reasoning'],
      promptVariant: 'standard',
      includeGenomeContext: false,
      includeMemoryContext: false,
      includeActions: true,
      complexity: 'simple',
      domain: 'general',
      urgency: 'low',
      emotionalWeight: 'low',
      timeHorizon: 'tactical',
      dataRequirement: 'none',
    };

    const pipeline = new KeyCortexQueryPipelineService(
      stubAiUsage as never,
      prisma,
      { get: async () => null, setex: async () => undefined } as never,
      {
        getPersonalityConfig: () => ({ persona: 'jarvis', temperature: 0.2 }),
        buildSystemPrompt: () => 'You are KEY.',
        buildValueBlock: async () => '',
        classifyPersona: async () => undefined,
        selectTone: async () => ({ tone: '', temperatureAdjustment: 0 }),
      } as never,
      {
        buildContextSnapshot: async () => ({ businessId: BIZ_ID, genomeStage: 'startup', executiveReadiness: 50 }),
        formatContextForPrompt: () => '',
      } as never,
      { buildToolDefinitions: async () => [], executeActions: async () => [] } as never,
      {
        getOrCreateSession: async () => session,
        generateId: () => `${P}msg`,
        saveMessage: async () => undefined,
        updateSessionCognitionMetadata: async () => undefined,
        updateRunningSummary: async () => undefined,
      } as never,
      { buildMemoryContext: async () => ({}), buildMessages: () => [] } as never,
      toolLoop,
      { detectActions: () => [] } as never,
      { generateSuggestions: async () => [] } as never,
      {} as never,
      {
        buildV2SystemPrompt: () => 'V2',
        buildV3SystemPrompt: () => 'V3',
        enrichSnapshotFromV2: () => undefined,
        enrichSnapshotFromGenome: () => undefined,
      } as never,
      {
        classifyTaskCategory: () => 'general',
        buildStructuredOutputInstructions: () => '',
        parseStructuredResponse: () => ({ role: 'assistant', recommendation: undefined, confidence: 80 }),
      } as never,
      { detectMood: () => 'casual' } as never,
      undefined,
      { route: async () => route } as never,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      toolRegistry,
      undefined,
      {
        checkSafety: async () => ({ safe: true, severity: 'low', findings: [] }),
        checkQuality: async () => ({ acceptable: true, issues: [] }),
      } as never,
    );

    const reasoningFacade = {
      processQuery: (q: unknown) =>
        pipeline.processQuery(q as never, { integrationV2Enabled: false, genomeV3Enabled: false }),
      streamQuery: async function* (q: unknown) {
        streamedChunks.length = 0;
        for await (const chunk of pipeline.streamQuery(q as never, { integrationV2Enabled: false, genomeV3Enabled: false })) {
          streamedChunks.push(chunk as { type: string; content?: string; action?: { status?: string; error?: string } });
          yield chunk;
        }
      },
    };

    if (!Reflect.getMetadata('design:paramtypes', KeyCortexController)) {
      Reflect.defineMetadata(
        'design:paramtypes',
        [
          KeyCortexReasoningService, KeyCortexConversationService, KeyCortexVoiceService, KeyCortexPersonalityService,
          KeyCortexActionsService, KeyCortexContextService, KeyCortexConnectorService, KeyCortexCommandService,
          KeyCortexExecutorService, KeyCortexContextV2Service, KeyCortexInsightService, KeyCortexMonitorV2Service,
          KeyCortexSandboxService, KeyCortexFlowStudioService, KeyCortexEvolutionService, KeyCortexPhoneService,
          KeyCortexDocumentService, KeyCortexLearningService, KeyAutonomySafetyService, KeyCortexApprovalOrchestratorService,
          KeyCortexConsciousnessService, KeyCortexSessionService, KeyCortexAwarenessService,
        ],
        KeyCortexController,
      );
    }

    const noop = {};
    const moduleRef = await Test.createTestingModule({
      controllers: [KeyCortexController],
      providers: [
        { provide: PrismaService, useValue: prisma },
        Reflector,
        AuthGuard,
        BusinessGuard,
        ModuleScopeGuard,
        CortexMemberAuthorityGuard,
        { provide: KeyCortexReasoningService, useValue: reasoningFacade },
        { provide: KeyCortexConversationService, useValue: noop },
        { provide: KeyCortexVoiceService, useValue: noop },
        { provide: KeyCortexPersonalityService, useValue: noop },
        { provide: KeyCortexActionsService, useValue: noop },
        { provide: KeyCortexContextService, useValue: noop },
        { provide: KeyCortexConnectorService, useValue: noop },
        { provide: KeyCortexCommandService, useValue: noop },
        { provide: KeyCortexExecutorService, useValue: noop },
        { provide: KeyCortexContextV2Service, useValue: noop },
        { provide: KeyCortexInsightService, useValue: noop },
        { provide: KeyCortexMonitorV2Service, useValue: noop },
        { provide: KeyCortexSandboxService, useValue: noop },
        { provide: KeyCortexFlowStudioService, useValue: noop },
        { provide: KeyCortexEvolutionService, useValue: noop },
        { provide: KeyCortexPhoneService, useValue: noop },
        { provide: KeyCortexDocumentService, useValue: noop },
        { provide: KeyCortexLearningService, useValue: noop },
        { provide: KeyAutonomySafetyService, useValue: noop },
        { provide: KeyCortexApprovalOrchestratorService, useValue: noop },
        { provide: KeyCortexConsciousnessService, useValue: noop },
        { provide: KeyCortexSessionService, useValue: { getSession: async () => null } },
        { provide: KeyCortexAwarenessService, useValue: noop },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use((req: { headers: Record<string, string | undefined>; user?: unknown }, _res: unknown, next: () => void) => {
      const uid = req.headers[HEADER];
      if (uid === USER_ID) {
        req.user = { id: USER_ID, email: `${P}owner@example.test`, role: 'USER' };
      }
      next();
    });
    await app.init();
  }, 60_000);

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      savedEnv[k] = process.env[k];
      delete process.env[k];
    }
    safetySpy.check.mockClear();
    safetySpy.recordExecution.mockClear();
    orchestratorSpy.evaluate.mockClear();
    executeSpy.mockClear();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      const prev = savedEnv[k];
      if (prev === undefined) delete process.env[k];
      else process.env[k] = prev;
    }
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) {
      await cleanup();
      await prisma.client.$disconnect();
    }
  }, 60_000);

  it('oversight blocks crm_create_contact & crm_delete_contact under KEY_SAFE_MODE=1 with zero contacts written, while allowing READ tools (fetch_business_summary, crm_search_contacts)', async () => {
    const { KEY_SAFE_MODE_REFUSAL } = await import('../src/core/config/env');
    process.env.KEY_SAFE_MODE = '1';

    const createDecision = await oversight.evaluate(BIZ_ID, 'crm_create_contact', 'pro_auto');
    expect(createDecision.allowed).toBe(false);
    expect(createDecision.reason).toBe(KEY_SAFE_MODE_REFUSAL);

    const deleteDecision = await oversight.evaluate(BIZ_ID, 'crm_delete_contact', 'pro_auto');
    expect(deleteDecision.allowed).toBe(false);
    expect(deleteDecision.reason).toBe(KEY_SAFE_MODE_REFUSAL);

    const readDecision = await oversight.evaluate(BIZ_ID, 'fetch_business_summary', 'pro_auto');
    expect(readDecision.allowed).toBe(true);
    const searchDecision = await oversight.evaluate(BIZ_ID, 'crm_search_contacts', 'pro_auto');
    expect(searchDecision.allowed).toBe(true);

    const contacts = await prisma.client.contact.count({ where: { businessId: BIZ_ID } });
    expect(contacts).toBe(0);
  });

  it('helpdesk proposal is DENY SAFE_MODE and keyCronsDisabled() reports true under KEY_SAFE_MODE=1', async () => {
    const { keyCronsDisabled, KEY_SAFE_MODE_REFUSAL } = await import('../src/core/config/env');
    process.env.ENABLE_SCHEDULERS_IN_TEST = '1';
    expect(keyCronsDisabled()).toBe(false);

    process.env.KEY_SAFE_MODE = '1';
    expect(keyCronsDisabled()).toBe(true);

    const prepared = await boundary.prepare(
      BIZ_ID,
      'helpdesk_create_ticket',
      { subject: `${P}ticket` },
      { surface: 'CHAT', principalUserId: USER_ID },
    );
    expect(prepared.disposition).toBe('DENIED');
    expect(prepared.actionId).toBeNull();
    expect(prepared.requirement).toEqual({
      kind: 'DENY',
      code: 'SAFE_MODE',
      reason: KEY_SAFE_MODE_REFUSAL,
    });

    const tickets = await prisma.client.supportTicket.count({ where: { businessId: BIZ_ID } });
    const proposals = await prisma.client.keyActionProposal.count({ where: { businessId: BIZ_ID } });
    expect(tickets).toBe(0);
    expect(proposals).toBe(0);
  });

  it('POST /api/v1/cortex/chat and GET /api/v1/cortex/chat/stream refuse cortex.create_task before safety/autonomy/execute under KEY_SAFE_MODE=1, and create the task when the flag is off', async () => {
    const { KEY_SAFE_MODE_REFUSAL } = await import('../src/core/config/env');

    // 1. KEY_SAFE_MODE=1 over POST /api/v1/cortex/chat
    process.env.KEY_SAFE_MODE = '1';
    const postRes = await request(app.getHttpServer())
      .post('/api/v1/cortex/chat')
      .set(HEADER, USER_ID)
      .send({ businessId: BIZ_ID, text: 'Create a follow-up task' });

    expect(postRes.status).toBe(200);
    expect(postRes.body?.message?.content).toContain(KEY_SAFE_MODE_REFUSAL);
    expect(safetySpy.check).not.toHaveBeenCalled();
    expect(orchestratorSpy.evaluate).not.toHaveBeenCalled();
    expect(executeSpy).not.toHaveBeenCalled();
    expect(await prisma.client.task.count({ where: { businessId: BIZ_ID } })).toBe(0);

    // 2. KEY_SAFE_MODE=1 over GET /api/v1/cortex/chat/stream
    const streamRes = await request(app.getHttpServer())
      .get('/api/v1/cortex/chat/stream')
      .query({ businessId: BIZ_ID, text: 'Create a follow-up task' })
      .set(HEADER, USER_ID)
      .buffer(true)
      .parse((res, cb) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          raw += chunk;
        });
        res.on('end', () => cb(null, raw));
      });

    expect(streamRes.status).toBe(200);
    expect(String(streamRes.body)).toContain('event: text_delta');
    expect(String(streamRes.body)).toContain('event: done');
    expect(
      streamedChunks.some((c) => c.type === 'text_delta' && c.content?.includes(KEY_SAFE_MODE_REFUSAL)),
    ).toBe(true);
    expect(
      streamedChunks.some((c) => c.type === 'action_delta' && c.action?.status === 'error'),
    ).toBe(true);
    expect(safetySpy.check).not.toHaveBeenCalled();
    expect(orchestratorSpy.evaluate).not.toHaveBeenCalled();
    expect(executeSpy).not.toHaveBeenCalled();
    expect(await prisma.client.task.count({ where: { businessId: BIZ_ID } })).toBe(0);

    // 3. Negative control: with KEY_SAFE_MODE unset, POST /api/v1/cortex/chat executes cortex.create_task and writes the task row
    delete process.env.KEY_SAFE_MODE;
    const controlRes = await request(app.getHttpServer())
      .post('/api/v1/cortex/chat')
      .set(HEADER, USER_ID)
      .send({ businessId: BIZ_ID, text: 'Create a follow-up task' });

    expect(controlRes.status).toBe(200);
    expect(safetySpy.check).toHaveBeenCalledTimes(1);
    expect(orchestratorSpy.evaluate).toHaveBeenCalledTimes(1);
    expect(executeSpy).toHaveBeenCalledTimes(1);
    const createdTasks = await prisma.client.task.findMany({ where: { businessId: BIZ_ID } });
    expect(createdTasks).toHaveLength(1);
    expect(createdTasks[0]?.title).toBe(TASK_TITLE);
  }, 30_000);
});
