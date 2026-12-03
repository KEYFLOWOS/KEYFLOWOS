/**
 * P444 (KEY-RUN-BUDGET & KEY-SAFE-MODE, D-342 Phase 2.7) — R2 RED-BEFORE proof suite.
 *
 * Covers every review item from #273#7363553508:
 *   - [P444-R2-01] Item 1 (CI blocker): .env.example documents KEY_SAFE_MODE=
 *                  so env-documented.spec.ts passes.
 *   - [P444-R2-02] Item 3 (Scope): prompt-canary code (key-prompt-canary.ts,
 *                  key-prompt-canary.spec.ts, and all imports) is removed from P444
 *                  for its own packet RR-KEY-PROMPT-CANARY.
 *   - [P444-R2-03] Item 4a (Minor): maxModelCallsPerTurn is enforced on both Flow
 *                  (chat + streamChat) and Cortex (KeyCortexToolLoopService): when
 *                  maxModelCallsPerTurn === 1, no follow-up model call is issued.
 *   - [P444-R2-04] Item 4b (Minor): under KEY_SAFE_MODE=1, tool calls refused by
 *                  safe mode do NOT consume a run-budget slot on either Cortex
 *                  (KeyCortexToolLoopService) or Flow (chat + streamChat).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FlowOrchestratorService, type FlowToolResult } from './flow-orchestrator.service';
import { RoleEngineService } from './role-engine.service';
import { KeyActionBoundaryService } from '../key-autonomy/action-boundary/key-action-boundary.service';
import { JobRolePolicyService } from '../structure/job-role-policy.service';
import { ModelGatewayService } from './model-gateway.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import { KeyCortexToolLoopService } from '../key-cortex/key-cortex-tool-loop.service';
import { KeyCortexToolRegistryService } from '../key-cortex/key-cortex-tool-registry.service';
import { AutonomyOrchestratorService } from '../key-autonomy/autonomy-orchestrator.service';
import { KeyAutonomySafetyService } from '../key-autonomy/key-autonomy-safety.service';
import { AutonomyLevelService } from '../key-autonomy/autonomy-level.service';
import type { RouteDecision } from '../key-cortex/adaptive-router.service';
import type { CortexQuery } from '../key-cortex/key-cortex.types';
import { createKeyRunBudget, type KeyRunBudget } from './key-run-budget';
import { KEY_SAFE_MODE_REASON } from '../../core/config/env';

const REPO_ROOT = resolve(__dirname, '../../../../..');
const BIZ = 'biz_p444_r2';
const USER = 'u_p444_r2';

let savedSafeMode: string | undefined;
let savedDisabled: string | undefined;

beforeEach(() => {
  savedSafeMode = process.env.KEY_SAFE_MODE;
  savedDisabled = process.env.KEY_DISABLED;
  delete process.env.KEY_SAFE_MODE;
  delete process.env.KEY_DISABLED;
});

afterEach(() => {
  if (savedSafeMode === undefined) delete process.env.KEY_SAFE_MODE;
  else process.env.KEY_SAFE_MODE = savedSafeMode;
  if (savedDisabled === undefined) delete process.env.KEY_DISABLED;
  else process.env.KEY_DISABLED = savedDisabled;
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

function makeFlowHarness(
  toolCalls: Array<{ id: string; name: string; arguments: string }>,
  budgetOverride?: Partial<KeyRunBudget>,
) {
  const policy = new JobRolePolicyService();
  const roleEngine = new RoleEngineService({} as never, {} as never, {} as never);
  const governance = {
    evaluate: vi.fn(async () => ({
      allowed: true,
      tier: 1,
      reason: 'ok',
      requiresQuickConfirm: false,
      requiresFormalApproval: false,
      requiresAdminApproval: false,
    })),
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
      content: 'Follow-up completed.',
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
      yield { type: 'content_delta', content: 'Follow-up stream completed.' };
    })();
  });

  const executeTool = vi.fn(
    async (_biz: string, name: string, _args: unknown, toolCallId: string) =>
      okFlowResult(toolCallId, name),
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
    saveConversationHistory: vi.fn(async () => undefined),
    enforceDoNotSay: async () => undefined,
    finalizeStreamSession: vi.fn(async function* () {
      yield { type: 'done' };
    }),
    executeTool,
    issuePendingConfirmations: vi.fn(async () => []),
    ...(budgetOverride ? { resolveRunBudget: () => createKeyRunBudget(budgetOverride) } : {}),
  }) as FlowOrchestratorService;

  return { orchestrator, executeTool, trackAndComplete, trackAndStream };
}

function makeCortexLoopHarness(budgetOverride?: Partial<KeyRunBudget>) {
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
  const modelGateway = { complete: vi.fn().mockResolvedValue({ content: 'Follow-up done' }) };

  const loop = new KeyCortexToolLoopService(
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

  if (budgetOverride) {
    Object.assign(loop, { resolveRunBudget: () => createKeyRunBudget(budgetOverride) });
  }

  return { loop, toolRegistry, safety, autonomyOrchestrator, modelGateway };
}

describe('P444 R2 review fixes (#273#7363553508)', () => {
  it('[P444-R2-01] .env.example documents KEY_SAFE_MODE so env-documented.spec.ts stays green', () => {
    const envExample = readFileSync(join(REPO_ROOT, '.env.example'), 'utf8');
    expect(envExample).toMatch(/^KEY_SAFE_MODE=/m);
  });

  it('[P444-R2-02] prompt-canary code is removed from P444 (deferred to RR-KEY-PROMPT-CANARY)', () => {
    expect(existsSync(join(REPO_ROOT, 'apps/server/src/modules/ai/key-prompt-canary.ts'))).toBe(false);
    expect(existsSync(join(REPO_ROOT, 'apps/server/src/modules/ai/key-prompt-canary.spec.ts'))).toBe(false);

    for (const rel of [
      'apps/server/src/modules/ai/flow-orchestrator.service.ts',
      'apps/server/src/modules/key-cortex/key-cortex-query-pipeline.service.ts',
      'apps/server/src/modules/key-cortex/key-cortex-tool-loop.service.ts',
    ]) {
      const src = readFileSync(join(REPO_ROOT, rel), 'utf8');
      expect(src, `${rel} must not import or invoke key-prompt-canary`).not.toContain('key-prompt-canary');
    }
  });

  it('[P444-R2-03] maxModelCallsPerTurn is enforced on Flow (chat + streamChat) and Cortex tool loop when capped to 1', async () => {
    const oneRead = [{ id: 'c1', name: 'fetch_business_summary', arguments: '{}' }];

    // Flow chat(): 1 initial model call uses the single allowed model-call slot; no follow-up model call.
    const flowChat = makeFlowHarness(oneRead, { maxModelCallsPerTurn: 1 });
    const chatRes = await flowChat.orchestrator.chat(BIZ, 'Summary', [], undefined, undefined, undefined, undefined, USER);
    expect(flowChat.executeTool).toHaveBeenCalledTimes(1);
    expect(flowChat.trackAndComplete).toHaveBeenCalledTimes(1);
    expect(chatRes.toolResults).toHaveLength(1);

    // Flow streamChat(): same — 1 model call, no follow-up stream call.
    const flowStream = makeFlowHarness(oneRead, { maxModelCallsPerTurn: 1 });
    const chunks: Array<{ type: string }> = [];
    for await (const chunk of flowStream.orchestrator.streamChat(BIZ, 'Summary', [], undefined, undefined, undefined, undefined, USER)) {
      chunks.push(chunk as { type: string });
    }
    expect(flowStream.executeTool).toHaveBeenCalledTimes(1);
    expect(flowStream.trackAndStream).toHaveBeenCalledTimes(1);
    expect(chunks.some((c) => c.type === 'tool_results')).toBe(true);

    // Cortex KeyCortexToolLoopService: initial response already used 1 model call, so maxModelCallsPerTurn=1 skips follow-up modelGateway.complete().
    const cortex = makeCortexLoopHarness({ maxModelCallsPerTurn: 1 });
    const query: CortexQuery = { text: 'summary', businessId: BIZ, userId: USER };
    const identity = { correlationId: 'c1', sessionId: 's1', commandId: 'cmd1', businessId: BIZ, userId: USER };
    const cortexRes = await cortex.loop.handleToolCalls(
      {
        toolCalls: [
          { id: 'tc1', type: 'function', function: { name: 'fetch_business_summary', arguments: '{}' } },
        ],
      },
      [],
      query,
      {} as RouteDecision,
      { temperature: 0.5 },
      'general',
      identity,
    );
    expect(cortex.toolRegistry.execute).toHaveBeenCalledTimes(1);
    expect(cortex.modelGateway.complete).not.toHaveBeenCalled();
    expect(cortexRes?.actions).toHaveLength(1);
  });

  it('[P444-R2-04] safe-mode-refused calls do NOT consume a run-budget slot on Cortex or Flow (4 refused writes + 8 reads still run all 8 reads)', async () => {
    process.env.KEY_SAFE_MODE = '1';

    // 1. Cortex tool loop: 4 refused writes followed by 8 READ calls -> 0 writes, all 8 reads execute!
    const cortex = makeCortexLoopHarness();
    const cortexCalls = [
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `w_${i + 1}`,
        type: 'function',
        function: { name: 'cortex.create_task', arguments: '{"title":"blocked"}' },
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `r_${i + 1}`,
        type: 'function',
        function: { name: 'fetch_business_summary', arguments: '{}' },
      })),
    ];
    const query: CortexQuery = { text: 'do writes then reads', businessId: BIZ, userId: USER };
    const identity = { correlationId: 'c2', sessionId: 's2', commandId: 'cmd2', businessId: BIZ, userId: USER };
    const cortexRes = await cortex.loop.handleToolCalls(
      { toolCalls: cortexCalls },
      [],
      query,
      {} as RouteDecision,
      { temperature: 0.5 },
      'general',
      identity,
    );
    expect(cortex.toolRegistry.execute).toHaveBeenCalledTimes(8);
    expect(cortexRes?.actions.slice(0, 4).every((a) => a.error === KEY_SAFE_MODE_REASON)).toBe(true);
    expect(cortexRes?.actions.slice(4).every((a) => a.status === 'success')).toBe(true);

    // 2. Flow chat(): 4 refused writes followed by 8 READ calls -> 0 writes, all 8 reads execute!
    const mixedFlowCalls = [
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `fw_${i + 1}`,
        name: 'crm_create_contact',
        arguments: '{"firstName":"Blocked"}',
      })),
      ...Array.from({ length: 8 }, (_, i) => ({
        id: `fr_${i + 1}`,
        name: 'fetch_business_summary',
        arguments: '{}',
      })),
    ];
    const flowChat = makeFlowHarness(mixedFlowCalls);
    const chatRes = await flowChat.orchestrator.chat(BIZ, 'Writes then reads', [], undefined, undefined, undefined, undefined, USER);
    expect(flowChat.executeTool).toHaveBeenCalledTimes(8);
    expect(chatRes.toolResults).toHaveLength(12);
    expect(chatRes.toolResults!.slice(0, 4).every((r) => !r.success && r.error === KEY_SAFE_MODE_REASON)).toBe(true);
    expect(chatRes.toolResults!.slice(4).every((r) => r.success)).toBe(true);

    // 3. Flow streamChat(): same — 4 refused writes + 8 reads -> all 8 reads execute!
    const flowStream = makeFlowHarness(mixedFlowCalls);
    const streamChunks: Array<{ type: string; toolResults?: FlowToolResult[] }> = [];
    for await (const chunk of flowStream.orchestrator.streamChat(BIZ, 'Writes then reads', [], undefined, undefined, undefined, undefined, USER)) {
      streamChunks.push(chunk as { type: string; toolResults?: FlowToolResult[] });
    }
    expect(flowStream.executeTool).toHaveBeenCalledTimes(8);
    const resultsChunk = streamChunks.find((c) => c.type === 'tool_results');
    expect(resultsChunk?.toolResults).toHaveLength(12);
    expect(resultsChunk!.toolResults!.slice(0, 4).every((r) => !r.success && r.error === KEY_SAFE_MODE_REASON)).toBe(true);
    expect(resultsChunk!.toolResults!.slice(4).every((r) => r.success)).toBe(true);
  });
});
