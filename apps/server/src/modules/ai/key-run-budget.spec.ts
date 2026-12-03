/**
 * P444 / RR-KEY-RUN-BUDGET (D-342 Phase 2.7, D-261, D-17):
 * A typed per-turn run budget for KEY (default maxToolCallsPerResponse = 8,
 * maxModelCallsPerTurn = 2) enforced on both Flow (complete + stream) and
 * Cortex tool loops, plus a characterization pin on worst-case ModelGateway
 * provider attempts (9 for complete, 3 for streamComplete).
 *
 * Calls beyond maxToolCallsPerResponse are never silently dropped: each
 * overflow call receives a visible tool result carrying
 *   "not run: this turn's limit is 8 actions; ask again for the rest"
 * paired with its tool_call_id in the follow-up messages and turn results.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FlowOrchestratorService, type FlowToolResult } from './flow-orchestrator.service';
import { RoleEngineService } from './role-engine.service';
import { KeyActionBoundaryService } from '../key-autonomy/action-boundary/key-action-boundary.service';
import { JobRolePolicyService } from '../structure/job-role-policy.service';
import { ModelGatewayService, type StreamChunk } from './model-gateway.service';
import { KeyCortexToolLoopService } from '../key-cortex/key-cortex-tool-loop.service';
import type { RouteDecision } from '../key-cortex/adaptive-router.service';
import type { CortexQuery } from '../key-cortex/key-cortex.types';
import type { PrismaService } from '../../core/prisma/prisma.service';
import type { KeyCortexToolRegistryService } from '../key-cortex/key-cortex-tool-registry.service';
import type { AutonomyOrchestratorService } from '../key-autonomy/autonomy-orchestrator.service';
import type { KeyAutonomySafetyService } from '../key-autonomy/key-autonomy-safety.service';
import type { AutonomyLevelService } from '../key-autonomy/autonomy-level.service';

const BIZ = 'biz_p444_budget';
const USER = 'u_p444_budget';
const LIMIT_TEXT = "not run: this turn's limit is 8 actions; ask again for the rest";

const savedKeyDisabled = process.env.KEY_DISABLED;
const savedKeySafeMode = process.env.KEY_SAFE_MODE;

beforeEach(() => {
  delete process.env.KEY_DISABLED;
  delete process.env.KEY_SAFE_MODE;
});

afterEach(() => {
  if (savedKeyDisabled === undefined) delete process.env.KEY_DISABLED;
  else process.env.KEY_DISABLED = savedKeyDisabled;
  if (savedKeySafeMode === undefined) delete process.env.KEY_SAFE_MODE;
  else process.env.KEY_SAFE_MODE = savedKeySafeMode;
});

function okFlowResult(toolCallId: string, name: string): FlowToolResult {
  return {
    toolCallId,
    name,
    result: { ok: true, ran: name },
    changedEntities: [],
    followOnSuggestions: [],
    family: 'read',
    riskTier: 1,
    success: true,
  };
}

function makeFlowCalls(count: number, name = 'fetch_business_summary') {
  return Array.from({ length: count }, (_, i) => ({
    id: `call_${i + 1}`,
    name,
    arguments: '{}',
  }));
}

function makeFlowOrchestrator(
  toolCalls: Array<{ id: string; name: string; arguments: string }>,
  opts?: {
    evaluate?: (...args: unknown[]) => Promise<Record<string, unknown>>;
    issuePendingConfirmations?: (...args: unknown[]) => Promise<unknown[]>;
  },
) {
  const policy = new JobRolePolicyService();
  const roleEngine = new RoleEngineService({} as never, {} as never, {} as never);
  const governance = {
    evaluate: vi.fn(
      opts?.evaluate ??
        (async () => ({
          allowed: true,
          tier: 1,
          reason: 'ok',
          requiresQuickConfirm: false,
          requiresFormalApproval: false,
          requiresAdminApproval: false,
        })),
    ),
    createApprovalItem: vi.fn(async () => undefined),
  };
  const trackAndComplete = vi
    .fn()
    .mockResolvedValueOnce({
      content: 'Working on it.',
      toolCalls: toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments },
      })),
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    })
    .mockResolvedValueOnce({
      content: 'Finished within turn budget.',
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    });

  let streamTurn = 0;
  const trackAndStream = vi.fn((..._args: unknown[]) => {
    streamTurn += 1;
    if (streamTurn === 1) {
      return (async function* () {
        for (const [index, tc] of toolCalls.entries()) {
          yield {
            type: 'tool_call_delta',
            toolCall: { index, id: tc.id, name: tc.name, argumentsDelta: tc.arguments },
          };
        }
        yield {
          type: 'usage',
          usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2, estimatedCost: 0 },
        };
      })();
    }
    return (async function* () {
      yield { type: 'content_delta', content: 'Finished streamed turn.' };
    })();
  });

  const finalizeStreamSession = vi.fn(async function* () {
    yield { type: 'done' };
  });
  const executeTool = vi.fn(
    async (_biz: string, name: string, _args: unknown, toolCallId: string) =>
      okFlowResult(toolCallId, name),
  );
  const saveConversationHistory = vi.fn(async () => undefined);
  const issuePendingConfirmations = vi.fn(
    opts?.issuePendingConfirmations ??
      (async (_biz: string, checks: Array<{ tc: { id: string; name: string } }>) =>
        checks.map(({ tc }) => ({ id: `conf_${tc.id}`, toolName: tc.name }))),
  );

  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: { log() {}, warn() {}, error() {}, debug() {} },
    governance,
    roleEngine,
    executionLog: { log: async () => undefined, logToolExecution: async () => undefined },
    moduleRef: {
      get: (t: unknown) =>
        t === JobRolePolicyService
          ? policy
          : t === KeyActionBoundaryService
            ? { adopts: () => false }
            : undefined,
    },
    businessGraph: {
      invalidateCache() {},
      getSnapshot: async () => ({ business: { name: 'Biz' } }),
      buildContextString: () => '',
    },
    aiUsage: {
      checkRateLimit() {},
      checkCredits: async () => ({ allowed: true }),
      trackAndComplete,
      trackAndStream,
    },
    memory: { buildContextBlock: async () => ({}), buildPromptSection: () => '' },
    semanticMemory: { search: async () => [] },
    buildAttachmentContext: async () => '',
    buildBlueprintSection: async () => '',
    buildOnboardingDirective: async () => '',
    buildPerceptionSection: async () => '',
    getTriage: () => null,
    selectToolsForRequest: async () => [],
    memberScopeRefusal: async () => null,
    saveConversationHistory,
    enforceDoNotSay: async () => undefined,
    finalizeStreamSession,
    executeTool,
    issuePendingConfirmations,
  }) as FlowOrchestratorService;

  return {
    orchestrator,
    governance,
    trackAndComplete,
    trackAndStream,
    executeTool,
    issuePendingConfirmations,
  };
}

function makeCortexToolLoop() {
  const toolRegistry = {
    getTool: vi.fn((name: string) => ({ name, module: 'crm', riskTier: 1, requiresApproval: false })),
    execute: vi.fn().mockResolvedValue({ success: true, data: { ok: true } }),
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
  const safety = {
    check: vi.fn().mockResolvedValue({ allowed: true }),
    recordExecution: vi.fn().mockResolvedValue(undefined),
  };
  const modelGateway = { complete: vi.fn().mockResolvedValue({ content: 'Done' }) };
  const service = new KeyCortexToolLoopService(
    modelGateway as unknown as ModelGatewayService,
    { client: {} } as unknown as PrismaService,
    toolRegistry as unknown as KeyCortexToolRegistryService,
    undefined,
    autonomyOrchestrator as unknown as AutonomyOrchestratorService,
    safety as unknown as KeyAutonomySafetyService,
    {
      resolve: vi.fn().mockResolvedValue({
        level: 3,
        mode: 'pro_auto',
        maxAutoRiskTier: 3,
        label: 'test',
      }),
    } as unknown as AutonomyLevelService,
  );
  return { service, toolRegistry, autonomyOrchestrator, safety, modelGateway };
}

describe('P444 / RR-KEY-RUN-BUDGET — per-turn tool-call budget and gateway attempt pin', () => {
  it('[P444-BUDGET-01] RED-BEFORE: Flow chat() caps 12 tool calls at 8 executed and returns visible limit refusals for the remaining 4', async () => {
    const { orchestrator, executeTool, trackAndComplete } = makeFlowOrchestrator(makeFlowCalls(12));

    const response = await orchestrator.chat(BIZ, 'Summarize everything', [], undefined, undefined, undefined, undefined, USER);

    expect(executeTool).toHaveBeenCalledTimes(8);
    expect(response.toolResults).toHaveLength(12);
    const overflowResults = response.toolResults!.slice(8);
    for (const r of overflowResults) {
      expect(r.success).toBe(false);
      expect(r.error).toBe(LIMIT_TEXT);
    }

    const followUpCall = trackAndComplete.mock.calls[1][3] as {
      messages: Array<{ role: string; content: string }>;
    };
    const toolMessages = followUpCall.messages.filter((m) => m.role === 'tool');
    expect(toolMessages).toHaveLength(12);
    for (const m of toolMessages.slice(8)) {
      expect(JSON.parse(m.content)).toEqual({ error: LIMIT_TEXT });
    }
  });

  it('[P444-BUDGET-02] RED-BEFORE: Flow streamChat() caps 12 tool calls at 8 executed and returns visible limit refusals for the remaining 4', async () => {
    const { orchestrator, executeTool, trackAndStream } = makeFlowOrchestrator(makeFlowCalls(12));

    const chunks: Array<{ type: string; toolResults?: FlowToolResult[] }> = [];
    for await (const chunk of orchestrator.streamChat(BIZ, 'Summarize everything', [], undefined, undefined, undefined, undefined, USER)) {
      chunks.push(chunk as { type: string; toolResults?: FlowToolResult[] });
    }

    expect(executeTool).toHaveBeenCalledTimes(8);
    const toolResultsChunk = chunks.find((c) => c.type === 'tool_results');
    expect(toolResultsChunk?.toolResults).toHaveLength(12);
    for (const r of toolResultsChunk!.toolResults!.slice(8)) {
      expect(r.success).toBe(false);
      expect(r.error).toBe(LIMIT_TEXT);
    }

    const followUpCall = trackAndStream.mock.calls[1][3] as {
      messages: Array<{ role: string; content: string }>;
    };
    const toolMessages = followUpCall.messages.filter((m) => m.role === 'tool');
    expect(toolMessages).toHaveLength(12);
    for (const m of toolMessages.slice(8)) {
      expect(JSON.parse(m.content)).toEqual({ error: LIMIT_TEXT });
    }
  });

  it('[P444-BUDGET-03] RED-BEFORE: Cortex KeyCortexToolLoopService caps 12 tool calls at 8 executed and skips safety/autonomy/execute for overflow calls', async () => {
    const { service, toolRegistry, safety, autonomyOrchestrator, modelGateway } = makeCortexToolLoop();
    const query: CortexQuery = { text: 'list contacts 12 times', businessId: BIZ, userId: USER };
    const identity = { correlationId: 'c1', sessionId: 's1', commandId: 'cmd1', businessId: BIZ, userId: USER };
    const calls = Array.from({ length: 12 }, (_, i) => ({
      id: `tc_${i + 1}`,
      type: 'function',
      function: { name: 'crm.list_contacts', arguments: '{}' },
    }));

    const result = await service.handleToolCalls(
      { toolCalls: calls },
      [],
      query,
      {} as RouteDecision,
      { temperature: 0.5 },
      'general',
      identity,
    );

    expect(toolRegistry.execute).toHaveBeenCalledTimes(8);
    expect(safety.check).toHaveBeenCalledTimes(8);
    expect(autonomyOrchestrator.evaluate).toHaveBeenCalledTimes(8);
    expect(result?.actions).toHaveLength(12);
    for (const a of result!.actions.slice(8)) {
      expect(a.status).toBe('error');
      expect(a.error).toBe(LIMIT_TEXT);
    }

    const finalMessages = modelGateway.complete.mock.calls[0][0].messages as Array<{
      role: string;
      content: string;
    }>;
    const toolMessages = finalMessages.filter((m) => m.role === 'tool');
    expect(toolMessages).toHaveLength(12);
    for (const m of toolMessages.slice(8)) {
      expect(JSON.parse(m.content)).toMatchObject({ success: false, error: LIMIT_TEXT });
    }
  });

  it('[P444-BUDGET-04] positive control: 3 tool calls run all 3, and governance quick-confirm among admitted calls still requiresConfirmation', async () => {
    const three = makeFlowOrchestrator(makeFlowCalls(3));
    const res3 = await three.orchestrator.chat(BIZ, 'Check 3 things', [], undefined, undefined, undefined, undefined, USER);
    expect(three.executeTool).toHaveBeenCalledTimes(3);
    expect(res3.toolResults).toHaveLength(3);

    const mixedCalls = [
      ...makeFlowCalls(2, 'fetch_business_summary'),
      { id: 'call_write', name: 'crm_create_contact', arguments: '{"firstName":"Ada"}' },
      ...makeFlowCalls(7, 'fetch_business_summary'),
    ];
    const confirmCase = makeFlowOrchestrator(mixedCalls, {
      evaluate: async (_biz, toolName) => ({
        allowed: true,
        tier: toolName === 'crm_create_contact' ? 2 : 1,
        reason: toolName === 'crm_create_contact' ? 'Tier 2 quick confirm' : 'ok',
        requiresQuickConfirm: toolName === 'crm_create_contact',
        requiresFormalApproval: false,
        requiresAdminApproval: false,
      }),
    });
    const confirmRes = await confirmCase.orchestrator.chat(BIZ, 'Add Ada', [], undefined, undefined, undefined, undefined, USER);
    expect(confirmRes.requiresConfirmation).toBe(true);
    expect(confirmCase.executeTool).not.toHaveBeenCalled();
  });

  it('[P444-BUDGET-05] characterization pin: ModelGateway worst-case provider attempts are 9 for complete() and 3 for streamComplete()', async () => {
    const retryable503 = Object.assign(new Error('503 Service Unavailable'), { status: 503 });
    const candidates = {
      primary: { provider: 'openai', model: 'gpt-4o' },
      fallbacks: [
        { provider: 'anthropic', model: 'claude-3-5-sonnet-20241022' },
        { provider: 'google', model: 'gemini-2.0-flash' },
      ],
    };

    const callProvider = vi.fn().mockRejectedValue(retryable503);
    const callProviderStream = vi.fn(async function* () {
      throw retryable503;
      yield { type: 'done' as const };
    });

    const gw = Object.assign(Object.create(ModelGatewayService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} },
      routingTableLoaded: true,
      circuitBreakers: new Map(),
      byokCircuitBreakers: new Map(),
      providerMetrics: new Map(),
      getPreferences: vi.fn().mockResolvedValue({
        aiMode: 'balanced',
        budgetCaps: null,
        byokKeys: {},
      }),
      resolveStrategy: vi.fn().mockReturnValue(candidates),
      filterRetiredCandidates: vi.fn((c: unknown[]) => ({
        candidates: c,
        primaryDroppedAsRetired: false,
        allRetired: false,
      })),
      hasBudgetCaps: vi.fn().mockReturnValue(false),
      filterCandidatesByBudget: vi.fn((c: unknown[]) => c),
      isProviderAvailable: vi.fn().mockReturnValue(true),
      isCircuitOpen: vi.fn().mockReturnValue(false),
      recordProviderError: vi.fn(),
      delay: vi.fn().mockResolvedValue(undefined),
      callProvider,
      callProviderStream,
      noProviderAvailable: vi.fn(() => new Error('No AI providers available')),
    }) as ModelGatewayService;

    await expect(
      gw.complete({
        businessId: BIZ,
        taskCategory: 'general',
        messages: [{ role: 'user', content: 'hi' }],
      }),
    ).rejects.toThrow();
    expect(callProvider).toHaveBeenCalledTimes(9);

    const streamChunks: StreamChunk[] = [];
    for await (const chunk of gw.streamComplete({
      businessId: BIZ,
      taskCategory: 'general',
      messages: [{ role: 'user', content: 'hi' }],
    })) {
      streamChunks.push(chunk);
    }
    expect(callProviderStream).toHaveBeenCalledTimes(3);
    expect(streamChunks.some((c) => c.type === 'error')).toBe(true);
  });
});
