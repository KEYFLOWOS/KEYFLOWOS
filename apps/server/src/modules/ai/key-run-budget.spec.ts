/**
 * RR-KEY-RUN-BUDGET, FU-GUARD-CHAT-APPROVAL-HONESTY, and FU-GUARD-FLOW-EXECUTE-403 unit proofs.
 *
 * Covers:
 *   1. Flow chat (complete & stream): 12 model tool calls execute at most 8 (DEFAULT_KEY_RUN_BUDGET),
 *      the remaining 4 receive `not run: this turn's limit is 8 actions; ask again for the rest`,
 *      and all 12 tool results appear in the follow-up model call's messages.
 *   2. Negative control: 3 tool calls execute all 3.
 *   3. Governance & quick-confirm still run on the first 8 calls (a quick-confirm tool among the
 *      first 8 returns requiresConfirmation: true and executes nothing).
 *   4. KeyCortexToolLoopService: 12 tool calls invoke toolRegistry.execute 8 times and return 4
 *      budget-exceeded tool messages in the follow-up call; 3 tool calls invoke execute 3 times.
 *   5. ModelGatewayService characterization: pins worst-case provider attempts per complete() (9:
 *      3 candidates x 3 attempts on retryable 503) and per stream() (3: 3 candidates x 1 attempt).
 *   6. FU-GUARD-CHAT-APPROVAL-HONESTY: formal-approval replies await createApprovalItem and never
 *      claim "added to your approval queue" when the approval writer refuses (complete & stream).
 *   7. FU-GUARD-FLOW-EXECUTE-403: executePlan catches createApprovalItem refusals and marks the
 *      step blocked instead of crashing plan execution.
 */
import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { FlowOrchestratorService, type FlowMessage, type FlowToolResult } from './flow-orchestrator.service';
import { KeyActionBoundaryService } from '../key-autonomy/action-boundary/key-action-boundary.service';
import { KeyCortexToolLoopService } from '../key-cortex/key-cortex-tool-loop.service';
import type { CortexQuery } from '../key-cortex/key-cortex.types';
import type { RouteDecision } from '../key-cortex/adaptive-router.service';
import type { AiUsageService } from './ai-usage.service';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { KeyCortexToolRegistryService } from '../key-cortex/key-cortex-tool-registry.service';
import { ModelGatewayService, type GatewayMessage } from './model-gateway.service';
import { bindTrustedOperation, createTrustedEscalationEvidence } from './llm-mechanism-registry';
import {
  DEFAULT_KEY_RUN_BUDGET,
  createKeyRunBudget,
  toolCallBudgetExceededMessage,
} from './key-run-budget';

const BIZ = 'biz_budget_1';
const OWNER = 'u_budget_owner';
const usage = { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0 };
const quiet = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };

interface MockSessionRow {
  id: string;
  businessId: string;
  userId: string | null;
  messages: FlowMessage[];
  createdAt: Date;
  updatedAt: Date;
}

interface MockGovernanceDecision {
  allowed: boolean;
  requiresQuickConfirm: boolean;
  requiresFormalApproval: boolean;
  requiresAdminApproval: boolean;
  tier: number;
  reason: string;
}

function makeToolCallList(count: number, toolName = 'crm_list_contacts') {
  return Array.from({ length: count }, (_, idx) => ({
    id: `tc_${idx + 1}`,
    type: 'function' as const,
    function: {
      name: toolName,
      arguments: JSON.stringify({ limit: idx + 1 }),
    },
  }));
}

function makeFlowHarness(options: {
  onComplete?: (callIndex: number, messages: GatewayMessage[]) => Record<string, unknown>;
  onStream?: (callIndex: number, messages: GatewayMessage[]) => AsyncGenerator<Record<string, unknown>>;
  governanceEvaluate?: (toolName: string) => MockGovernanceDecision;
  createApprovalItem?: () => Promise<Record<string, unknown>>;
}) {
  const sessions = new Map<string, MockSessionRow>();
  const executedTools: Array<{ id: string | undefined; name: string }> = [];
  const followUpMessagesSeen: GatewayMessage[][] = [];
  let completeCallIndex = 0;
  let streamCallIndex = 0;

  const trackAndComplete = vi.fn(async (...args: unknown[]) => {
    completeCallIndex += 1;
    const req = args.find(
      (a): a is { messages: GatewayMessage[] } =>
        Boolean(a) && typeof a === 'object' && Array.isArray((a as { messages?: unknown }).messages),
    );
    const msgs = req?.messages ?? [];
    if (completeCallIndex > 1) followUpMessagesSeen.push(msgs);
    return options.onComplete
      ? options.onComplete(completeCallIndex, msgs)
      : { content: 'All done.', toolCalls: [], usage };
  });

  const trackAndStream = vi.fn(async function* (...args: unknown[]) {
    streamCallIndex += 1;
    const req = args.find(
      (a): a is { messages: GatewayMessage[] } =>
        Boolean(a) && typeof a === 'object' && Array.isArray((a as { messages?: unknown }).messages),
    );
    const msgs = req?.messages ?? [];
    if (streamCallIndex > 1) followUpMessagesSeen.push(msgs);
    if (options.onStream) {
      yield* options.onStream(streamCallIndex, msgs);
    } else {
      yield { type: 'text', content: 'Stream done.' };
      yield { type: 'done', usage };
    }
  });

  const prismaClient = {
    flowSession: {
      findFirst: vi.fn(async ({ where }: { where: { id: string } }) => sessions.get(where.id) ?? null),
      findMany: vi.fn(async () => [...sessions.values()]),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { id: string };
          create: { id: string; businessId: string; userId?: string | null; messages: FlowMessage[] };
          update: { messages: FlowMessage[] };
        }) => {
          const existing = sessions.get(where.id);
          if (existing) {
            existing.messages = structuredClone(update.messages);
            existing.updatedAt = new Date();
            return existing;
          }
          const row: MockSessionRow = {
            id: create.id,
            businessId: create.businessId,
            userId: create.userId ?? null,
            messages: structuredClone(create.messages),
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          sessions.set(row.id, row);
          return row;
        },
      ),
    },
    businessEvent: { create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'be_1', ...data })) },
    idempotencyKey: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'ik_1', ...data })),
      findUnique: vi.fn(async () => null),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })) },
  };

  const createApprovalItem = vi.fn(
    options.createApprovalItem ?? (async () => ({ id: 'appr_1' })),
  );

  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quiet,
    prisma: { client: prismaClient },
    governance: {
      evaluate: vi.fn(async (_biz: string, toolName: string) =>
        options.governanceEvaluate
          ? options.governanceEvaluate(toolName)
          : {
              allowed: true,
              requiresQuickConfirm: false,
              requiresFormalApproval: false,
              requiresAdminApproval: false,
              tier: 1,
              reason: 'auto',
            },
      ),
      createApprovalItem,
      getToolTier: () => 1,
    },
    executionLog: { log: vi.fn(async () => 'log_1'), logToolExecution: vi.fn(async () => 'log_t_1') },
    moduleRef: { get: (t: unknown) => (t === KeyActionBoundaryService ? { adopts: () => false } : undefined) },
    businessGraph: {
      invalidateCache() {},
      getSnapshot: async () => ({ business: { name: 'Budget Biz' } }),
      buildContextString: () => '',
    },
    roleEngine: { getSystemPromptForCrew: () => 'You are KEY.' },
    aiUsage: {
      checkRateLimit() {},
      checkCredits: async () => ({ allowed: true }),
      trackAndComplete,
      trackAndStream,
    },
    memory: { buildContextBlock: async () => ({}), buildPromptSection: () => '' },
    semanticMemory: { search: vi.fn(async () => []) },
    genomeExtractor: { extractFromTurn: vi.fn(async () => undefined) },
    buildBlueprintSection: async () => '',
    buildOnboardingDirective: async () => '',
    buildPerceptionSection: async () => '',
    getTriage: () => null,
    selectToolsForRequest: async () => [],
    resolveTurnAuthority: async () => ({ primary: 'general', crew: ['general'], scores: {} }),
    enforceDoNotSay: async () => undefined,
    resolveToolSight: async () => undefined,
    v1BlockedDecision: async () => null,
    memberScopeRefusal: async () => null,
    issuePendingConfirmations: vi.fn(
      async (_biz: string, items: Array<{ tc: { id: string; name: string; arguments: Record<string, unknown> } }>) =>
        items.map(({ tc }) => ({ id: `pc_${tc.id}`, toolName: tc.name, arguments: tc.arguments })),
    ),
    executeTool: vi.fn(async (_biz: string, name: string, _args: Record<string, unknown>, toolCallId?: string) => {
      executedTools.push({ id: toolCallId, name });
      return {
        toolCallId: toolCallId ?? 'tc_ok',
        name,
        success: true,
        result: { ok: true, id: toolCallId },
        changedEntities: [],
        followOnSuggestions: [],
        family: 'crud',
        riskTier: 1,
      };
    }),
  });

  return {
    orchestrator: orchestrator as FlowOrchestratorService,
    executedTools,
    followUpMessagesSeen,
    createApprovalItem,
    trackAndComplete,
  };
}

describe('RR-KEY-RUN-BUDGET: typed per-turn tool-call budget (Flow & Cortex) + gateway characterization', () => {
  it('createKeyRunBudget defaults to 8 tool calls per response and 2 model calls per turn', () => {
    expect(createKeyRunBudget()).toEqual(DEFAULT_KEY_RUN_BUDGET);
    expect(DEFAULT_KEY_RUN_BUDGET.maxToolCallsPerResponse).toBe(8);
    expect(DEFAULT_KEY_RUN_BUDGET.maxModelCallsPerTurn).toBe(2);
    expect(toolCallBudgetExceededMessage(8)).toBe(
      "not run: this turn's limit is 8 actions; ask again for the rest",
    );
  });

  it('Flow chat complete: 12 tool calls execute 8 and return 4 explicit not-run budget results in follow-up messages', async () => {
    const calls = makeToolCallList(12);
    const { orchestrator, executedTools, followUpMessagesSeen } = makeFlowHarness({
      onComplete: (idx) =>
        idx === 1
          ? { content: null, toolCalls: calls, usage }
          : { content: 'Handled the first 8 actions.', toolCalls: [], usage },
    });

    const result = await orchestrator.chat(
      BIZ,
      'Check everything',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    );

    expect(executedTools).toHaveLength(8);
    expect(result.toolResults).toHaveLength(12);

    const budgetResults = (result.toolResults ?? []).filter(
      (r) => !r.success && r.notExecuted && r.error?.includes("not run: this turn's limit"),
    );
    expect(budgetResults).toHaveLength(4);
    expect(budgetResults.map((r) => r.toolCallId)).toEqual(['tc_9', 'tc_10', 'tc_11', 'tc_12']);

    expect(followUpMessagesSeen).toHaveLength(1);
    const toolMsgs = followUpMessagesSeen[0].filter((m) => m.role === 'tool');
    expect(toolMsgs).toHaveLength(12);
    const budgetToolMsgs = toolMsgs.filter((m) =>
      String(m.content).includes("not run: this turn's limit is 8 actions"),
    );
    expect(budgetToolMsgs).toHaveLength(4);
  });

  it('Flow chat complete negative control: 3 tool calls execute all 3 with zero budget refusals', async () => {
    const calls = makeToolCallList(3);
    const { orchestrator, executedTools } = makeFlowHarness({
      onComplete: (idx) =>
        idx === 1
          ? { content: null, toolCalls: calls, usage }
          : { content: 'All 3 done.', toolCalls: [], usage },
    });

    const result = await orchestrator.chat(
      BIZ,
      'Check 3 things',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    );

    expect(executedTools).toHaveLength(3);
    expect(result.toolResults).toHaveLength(3);
    expect(result.toolResults?.every((r) => r.success)).toBe(true);
  });

  it('Flow chat complete: governance & quick-confirm still run for the first 8 calls', async () => {
    const calls = makeToolCallList(10);
    calls[2].function.name = 'crm_create_contact';
    const { orchestrator, executedTools } = makeFlowHarness({
      onComplete: () => ({ content: 'Confirm please.', toolCalls: calls, usage }),
      governanceEvaluate: (toolName) =>
        toolName === 'crm_create_contact'
          ? {
              allowed: true,
              requiresQuickConfirm: true,
              requiresFormalApproval: false,
              requiresAdminApproval: false,
              tier: 2,
              reason: 'Needs quick confirm',
            }
          : {
              allowed: true,
              requiresQuickConfirm: false,
              requiresFormalApproval: false,
              requiresAdminApproval: false,
              tier: 1,
              reason: 'auto',
            },
    });

    const result = await orchestrator.chat(
      BIZ,
      'Run mixed batch',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    );

    expect(result.requiresConfirmation).toBe(true);
    expect(result.pendingConfirmations).toHaveLength(1);
    expect(executedTools).toHaveLength(0);
    // Calls 9 & 10 beyond the limit still carry explicit not-run tool results.
    const budgetResults = (result.toolResults ?? []).filter((r) =>
      r.error?.includes("not run: this turn's limit"),
    );
    expect(budgetResults).toHaveLength(2);
  });

  it('Flow chat stream: 12 tool calls execute 8 and emit 4 budget-exceeded results to stream & follow-up', async () => {
    const { orchestrator, executedTools, followUpMessagesSeen } = makeFlowHarness({
      onStream: async function* (idx) {
        if (idx === 1) {
          for (let i = 0; i < 12; i++) {
            yield {
              type: 'tool_call_delta',
              toolCall: {
                index: i,
                id: `tc_${i + 1}`,
                name: 'crm_list_contacts',
                arguments: JSON.stringify({ limit: i + 1 }),
              },
            };
          }
          yield { type: 'done', usage };
        } else {
          yield { type: 'text', content: 'Stream handled 8.' };
          yield { type: 'done', usage };
        }
      },
    });

    const events: Array<{ type: string; toolResults?: FlowToolResult[]; content?: string }> = [];
    for await (const ev of orchestrator.streamChat(
      BIZ,
      'Stream 12',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    )) {
      events.push(ev as { type: string; toolResults?: FlowToolResult[]; content?: string });
    }

    expect(executedTools).toHaveLength(8);
    const resultsEvent = events.find((e) => e.type === 'tool_results');
    expect(resultsEvent?.toolResults).toHaveLength(12);
    const overBudget = (resultsEvent?.toolResults ?? []).filter((r) =>
      String(r.error ?? '').includes("not run: this turn's limit is 8 actions"),
    );
    expect(overBudget).toHaveLength(4);
    expect(followUpMessagesSeen).toHaveLength(1);
    const followUpBudget = followUpMessagesSeen[0].filter(
      (m) => m.role === 'tool' && String(m.content).includes("not run: this turn's limit is 8 actions"),
    );
    expect(followUpBudget).toHaveLength(4);
  });

  it('KeyCortexToolLoopService: 12 tool calls invoke toolRegistry.execute 8 times and return 4 budget-exceeded messages', async () => {
    const execute = vi.fn(async () => ({ success: true, data: { ok: true } }));
    const trackAndComplete = vi.fn(async () => ({ content: 'Cortex done.', usage }));
    const service = new KeyCortexToolLoopService(
      { trackAndComplete } as unknown as AiUsageService,
      { client: { business: { findUnique: vi.fn(async () => null) } } } as unknown as PrismaService,
      { execute, getTool: vi.fn(() => ({ module: 'crm', riskTier: 1, requiresApproval: false })) } as unknown as KeyCortexToolRegistryService,
      undefined,
      undefined,
      undefined,
      undefined,
    );

    const query = { businessId: BIZ, userId: OWNER, message: 'Do 12 things' } as unknown as CortexQuery;
    const route = { mode: 'balanced' } as unknown as RouteDecision;

    const res12 = await service.handleToolCalls(
      { toolCalls: makeToolCallList(12) },
      [{ role: 'user', content: 'Do 12 things' }],
      query,
      route,
      {},
      'general',
    );

    expect(execute).toHaveBeenCalledTimes(8);
    expect(res12?.actions).toHaveLength(12);
    const followUpReq = (trackAndComplete.mock.calls[0] as unknown as Array<{ messages: GatewayMessage[] }>)[3];
    const overBudgetMsgs = followUpReq.messages.filter(
      (m) => m.role === 'tool' && String(m.content).includes("not run: this turn's limit is 8 actions"),
    );
    expect(overBudgetMsgs).toHaveLength(4);

    // Negative control: 3 calls execute all 3
    execute.mockClear();
    await service.handleToolCalls(
      { toolCalls: makeToolCallList(3) },
      [{ role: 'user', content: 'Do 3 things' }],
      { businessId: BIZ, userId: OWNER, message: 'Do 3 things' } as unknown as CortexQuery,
      route,
      {},
      'general',
    );
    expect(execute).toHaveBeenCalledTimes(3);
  });

  it('ModelGatewayService characterization: pins worst-case provider attempts per complete() (9) and per stream() (3)', async () => {
    const retryable503 = Object.assign(new Error('503 Service Unavailable'), { status: 503 });
    const callProvider = vi.fn(async () => {
      throw retryable503;
    });
    const callProviderStream = vi.fn(() => ({
      [Symbol.asyncIterator]() {
        return {
          next: async () => {
            throw retryable503;
          },
        };
      },
    }));

    const gw = Object.assign(Object.create(ModelGatewayService.prototype), {
      logger: quiet,
      prisma: { client: {} },
      preferencesCache: new Map(),
      routingTable: {},
      routingTableLoaded: true,
      lifecycleCatalog: [],
      byokEncryptionAvailable: false,
      circuitBreakers: new Map(),
      delay: vi.fn(async () => undefined),
      loadRoutingConfig: vi.fn(async () => undefined),
      getPreferences: vi.fn(async () => ({
        aiMode: 'balanced',
        providerMode: 'platform',
        fallbackEnabled: true,
      })),
      resolveStrategy: vi.fn(() => ({
        primary: { provider: 'openai', model: 'gpt-4o-mini' },
        fallbacks: [
          { provider: 'anthropic', model: 'claude-3-5-haiku' },
          { provider: 'google', model: 'gemini-2.5-flash' },
        ],
      })),
      isProviderAvailable: vi.fn(() => true),
      isCircuitOpen: vi.fn(() => false),
      recordProviderError: vi.fn(),
      recordProviderSuccess: vi.fn(),
      callProvider,
      callProviderStream,
    }) as ModelGatewayService;

    const pingMessages: GatewayMessage[] = [{ role: 'user', content: 'ping' }];
    await expect(
      gw.complete({
        businessId: BIZ,
        taskCategory: 'general',
        operationId: 'chat',
        trustedBinding: bindTrustedOperation('chat'),
        escalationEvidence: createTrustedEscalationEvidence('chat', pingMessages),
        messages: pingMessages,
      }),
    ).rejects.toThrow();
    // 3 candidates x (MAX_RETRIES + 1 = 3 attempts) = 9 provider attempts
    expect(callProvider).toHaveBeenCalledTimes(9);

    const streamChunks: Array<{ type: string }> = [];
    for await (const chunk of gw.streamComplete({
      businessId: BIZ,
      taskCategory: 'general',
      operationId: 'chat',
      trustedBinding: bindTrustedOperation('chat'),
      escalationEvidence: createTrustedEscalationEvidence('chat', pingMessages),
      messages: pingMessages,
    })) {
      streamChunks.push(chunk as { type: string });
    }
    expect(streamChunks.some((c) => c.type === 'error')).toBe(true);
    // 3 candidates x 1 attempt (stream does not retry per candidate) = 3 provider attempts
    expect(callProviderStream).toHaveBeenCalledTimes(3);
  });
});

describe('FU-GUARD-CHAT-APPROVAL-HONESTY & FU-GUARD-FLOW-EXECUTE-403', () => {
  it('Flow chat complete & stream do NOT claim "added to your approval queue" when createApprovalItem refuses', async () => {
    const calls = makeToolCallList(1, 'crm_delete_contact');
    const formalDecision = (): MockGovernanceDecision => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval: true,
      requiresAdminApproval: false,
      tier: 3,
      reason: 'High impact delete',
    });

    const completeHarness = makeFlowHarness({
      onComplete: () => ({ content: null, toolCalls: calls, usage }),
      governanceEvaluate: formalDecision,
      createApprovalItem: async () => {
        throw new ForbiddenException('Not allowed to queue this tool');
      },
    });
    const completeRes = await completeHarness.orchestrator.chat(
      BIZ,
      'Delete contact',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    );
    expect(completeRes.reply).not.toContain('added to your approval queue');
    expect(completeRes.reply).toContain("couldn't add");
    expect(completeRes.reply).toContain('Not allowed to queue this tool');

    const streamHarness = makeFlowHarness({
      onStream: async function* () {
        yield {
          type: 'tool_call_delta',
          toolCall: { index: 0, id: 'tc_1', name: 'crm_delete_contact', arguments: '{}' },
        };
        yield { type: 'done', usage };
      },
      governanceEvaluate: formalDecision,
      createApprovalItem: async () => {
        throw new ForbiddenException('Approval writer refused');
      },
    });
    const deltas: string[] = [];
    for await (const ev of streamHarness.orchestrator.streamChat(
      BIZ,
      'Delete contact',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    )) {
      if (ev.type === 'content_delta' && ev.content) deltas.push(ev.content);
    }
    const streamReply = deltas.join('');
    expect(streamReply).not.toContain('added to your approval queue');
    expect(streamReply).toContain("couldn't add");
    expect(streamReply).toContain('Approval writer refused');

    // Negative control: when createApprovalItem succeeds, reply still says "added to your approval queue"
    const okHarness = makeFlowHarness({
      onComplete: () => ({ content: null, toolCalls: calls, usage }),
      governanceEvaluate: formalDecision,
      createApprovalItem: async () => ({ id: 'appr_ok' }),
    });
    const okRes = await okHarness.orchestrator.chat(
      BIZ,
      'Delete contact',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      OWNER,
    );
    expect(okRes.reply).toContain('added to your approval queue');
  });

  it('executePlan catches createApprovalItem 403 refusal and marks the step blocked instead of crashing', async () => {
    const updateStepStatus = vi.fn(async () => undefined);
    const updatePlanStatus = vi.fn(async () => undefined);
    const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
      logger: quiet,
      prisma: {
        client: {
          aiPlan: {
            findFirst: vi.fn(async () => ({
              id: 'plan_1',
              businessId: BIZ,
              status: 'approved',
              objective: 'Run risky step',
              maxRiskTier: 3,
              role: null,
              steps: [
                {
                  id: 'step_1',
                  order: 1,
                  action: 'Delete contact',
                  description: 'Delete contact',
                  toolName: 'crm_delete_contact',
                  inputPayload: { contactId: 'c_1' },
                  dependsOn: [],
                  role: null,
                },
              ],
            })),
          },
        },
      },
      planner: { updatePlanStatus, updateStepStatus },
      businessGraph: { invalidateCache: vi.fn() },
      executionLog: { log: vi.fn(async () => 'log_1') },
      resolveToolSight: async () => undefined,
      v1BlockedDecision: async () => null,
      governance: {
        evaluate: vi.fn(async () => ({
          allowed: true,
          requiresQuickConfirm: false,
          requiresFormalApproval: true,
          requiresAdminApproval: true,
          tier: 4,
          reason: 'Admin approval required',
        })),
        createApprovalItem: vi.fn(async () => {
          throw new ForbiddenException('Approval writer refused invocation');
        }),
      },
    }) as FlowOrchestratorService;

    const outcome = await orchestrator.executePlan(BIZ, 'plan_1', OWNER);

    expect(outcome.stepsSkipped).toBe(1);
    expect(outcome.stepsFailed).toBe(0);
    expect(outcome.results).toEqual([
      {
        stepId: 'step_1',
        action: 'Delete contact',
        status: 'blocked',
        error: 'Approval writer refused invocation',
      },
    ]);
    expect(updateStepStatus).toHaveBeenCalledWith(
      'step_1',
      'blocked',
      null,
      'Approval writer refused invocation',
    );
  });
});
