/**
 * P444 / RR-KEY-SAFE-MODE (D-342 Phase 2.7, D-261, D-262, D-17, D-73):
 * Partial operator-set safe mode (KEY_SAFE_MODE).
 *
 * When KEY_SAFE_MODE=1 (and KEY_DISABLED is not set):
 *   - keySafeMode() is true (false by default; KEY_DISABLED still wins).
 *   - keyCronsDisabled() is true (autonomous producers stop).
 *   - AiOversightService.evaluate blocks every non-READ tool (!isReadOnlyTool)
 *     with 'KEY is in safe mode: it can read and answer but not act', while
 *     READ tools (e.g. fetch_business_summary, and crm_search_contacts under
 *     RR-TOOL-EFFECT-METADATA) stay allowed.
 *   - deriveControlRequirement returns DENY code SAFE_MODE for every capability.
 *   - KeyCortexToolLoopService.handleToolCalls refuses every non-READ tool
 *     before safety.check, autonomyOrchestrator.evaluate, and toolRegistry.execute.
 *   - main.ts logs KEY_SAFE_MODE at boot and docs/DEPLOY_RUNBOOK.md documents it.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as env from './env';
import { AiOversightService } from '../../modules/ai/ai-oversight.service';
import { deriveControlRequirement } from '../../modules/key-autonomy/action-boundary/control-clearance';
import { KeyCortexToolLoopService } from '../../modules/key-cortex/key-cortex-tool-loop.service';
import type { RouteDecision } from '../../modules/key-cortex/adaptive-router.service';
import type { CortexQuery } from '../../modules/key-cortex/key-cortex.types';
import type { PrismaService } from '../prisma/prisma.service';
import type { AiExecutionLogService } from '../../modules/ai/ai-execution-log.service';
import type { AiMemoryService } from '../../modules/ai/ai-memory.service';
import type { RoleEngineService } from '../../modules/ai/role-engine.service';
import type { ApprovalRoutingService } from '../../modules/ai/approval-routing.service';
import type { JobRolePolicyService } from '../../modules/structure/job-role-policy.service';
import type { ModelGatewayService } from '../../modules/ai/model-gateway.service';
import type { KeyCortexToolRegistryService } from '../../modules/key-cortex/key-cortex-tool-registry.service';
import type { AutonomyOrchestratorService } from '../../modules/key-autonomy/autonomy-orchestrator.service';
import type { KeyAutonomySafetyService } from '../../modules/key-autonomy/key-autonomy-safety.service';
import type { AutonomyLevelService } from '../../modules/key-autonomy/autonomy-level.service';

const SAFE_MODE_REASON = 'KEY is in safe mode: it can read and answer but not act';
const REPO_ROOT = resolve(__dirname, '../../../../..');
const ENV_KEYS = [
  'KEY_SAFE_MODE',
  'KEY_DISABLED',
  'KEY_CRONS_DISABLED',
  'DISABLE_SCHEDULERS',
  'KF_DISABLE_SCHEDULERS',
  'ENABLE_SCHEDULERS_IN_TEST',
  'NODE_ENV',
] as const;

let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

function makeOversight() {
  const prisma = {
    client: {
      autopilotSettings: {
        findUnique: vi.fn().mockResolvedValue({
          autonomyLevel: 4,
          blockedTools: [],
          approvedTools: ['crm_create_contact', 'fetch_business_summary', 'crm_search_contacts'],
          approvalTimeoutHours: 24,
        }),
      },
      aiMemory: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    },
  };
  const roleEngine = {
    getRoleDefinition: vi.fn().mockReturnValue({ maxRiskTier: 4, autonomyLevel: 4 }),
    grantorsOf: vi.fn().mockReturnValue(['operator']),
  };
  const jobRolePolicy = { isToolAllowed: vi.fn().mockReturnValue(true) };
  return new AiOversightService(
    prisma as unknown as PrismaService,
    {} as unknown as AiExecutionLogService,
    {} as unknown as AiMemoryService,
    roleEngine as unknown as RoleEngineService,
    {} as unknown as ApprovalRoutingService,
    jobRolePolicy as unknown as JobRolePolicyService,
  );
}

describe('P444 / RR-KEY-SAFE-MODE — partial operator safe mode', () => {
  it('[P444-SAFE-01] RED-BEFORE: env.keySafeMode() is exported, false by default, true on KEY_SAFE_MODE=1/true, and yields to KEY_DISABLED', () => {
    const keySafeMode = (env as Record<string, unknown>).keySafeMode as (() => boolean) | undefined;
    expect(typeof keySafeMode).toBe('function');

    expect(keySafeMode!()).toBe(false);

    process.env.KEY_SAFE_MODE = '1';
    expect(keySafeMode!()).toBe(true);

    process.env.KEY_SAFE_MODE = 'TRUE';
    expect(keySafeMode!()).toBe(true);

    process.env.KEY_SAFE_MODE = '0';
    expect(keySafeMode!()).toBe(false);

    // KEY_DISABLED still wins (safe mode is ignored when KEY is completely disabled).
    process.env.KEY_SAFE_MODE = '1';
    process.env.KEY_DISABLED = '1';
    expect(env.keyDisabled()).toBe(true);
    expect(keySafeMode!()).toBe(false);
  });

  it('[P444-SAFE-02] RED-BEFORE: keyCronsDisabled() is true when KEY_SAFE_MODE=1 in production or opted-in test env', () => {
    process.env.NODE_ENV = 'production';
    expect(env.keyCronsDisabled()).toBe(false);

    process.env.KEY_SAFE_MODE = '1';
    expect(env.keyCronsDisabled()).toBe(true);

    process.env.NODE_ENV = 'test';
    process.env.ENABLE_SCHEDULERS_IN_TEST = '1';
    expect(env.keyCronsDisabled()).toBe(true);

    delete process.env.KEY_SAFE_MODE;
    expect(env.keyCronsDisabled()).toBe(false);
  });

  it('[P444-SAFE-03] RED-BEFORE: with KEY_SAFE_MODE=1, AiOversightService.evaluate blocks non-READ tools with safe-mode reason while READ tools stay allowed', async () => {
    const oversight = makeOversight();

    // Flag off: crm_create_contact is allowed (positive control).
    const normalWrite = await oversight.evaluate('biz_1', 'crm_create_contact');
    expect(normalWrite.allowed).toBe(true);

    // Flag on: non-READ tools (write, unknown, MCP, dotted cortex) are blocked with the safe-mode reason.
    process.env.KEY_SAFE_MODE = '1';
    for (const nonReadTool of ['crm_create_contact', 'no_such_tool', 'mcp__stripe__refund', 'cortex.create_task']) {
      const decision = await oversight.evaluate('biz_1', nonReadTool);
      expect(decision.allowed, nonReadTool).toBe(false);
      expect(decision.reason, nonReadTool).toBe(SAFE_MODE_REASON);
    }

    // Registered READ tools remain allowed under safe mode (crm_search_contacts reviewed read-only under RR-TOOL-EFFECT-METADATA).
    const readSummary = await oversight.evaluate('biz_1', 'fetch_business_summary');
    expect(readSummary.allowed).toBe(true);
    const readSearch = await oversight.evaluate('biz_1', 'crm_search_contacts');
    expect(readSearch.allowed).toBe(true);
  });

  it('[P444-SAFE-04] RED-BEFORE: with KEY_SAFE_MODE=1, deriveControlRequirement returns DENY code SAFE_MODE for every capability', () => {
    const input = {
      capability: { name: 'helpdesk_create_ticket', riskTier: 2 },
      surface: 'CHAT' as const,
      principal: {
        userId: 'u_owner',
        basis: 'membership' as const,
        membershipId: 'm_1',
        membershipRole: 'OWNER',
        approvalTier: 4,
      },
      autonomy: {
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'auto-approved',
      },
    };

    // Flag off: normal clearance (NONE).
    expect(deriveControlRequirement(input)).toEqual({ kind: 'NONE', reason: 'auto-approved' });

    // Flag on: DENY SAFE_MODE (even if autonomy was already blocked or allowed).
    process.env.KEY_SAFE_MODE = '1';
    expect(deriveControlRequirement(input)).toEqual({
      kind: 'DENY',
      code: 'SAFE_MODE',
      reason: SAFE_MODE_REASON,
    });
    expect(
      deriveControlRequirement({
        ...input,
        autonomy: { ...input.autonomy, allowed: false, reason: SAFE_MODE_REASON },
      }),
    ).toEqual({
      kind: 'DENY',
      code: 'SAFE_MODE',
      reason: SAFE_MODE_REASON,
    });
  });

  it('[P444-SAFE-05] RED-BEFORE: with KEY_SAFE_MODE=1, KeyCortexToolLoopService refuses non-READ cortex tools before safety, autonomy and execute', async () => {
    const toolRegistry = {
      getTool: vi.fn((name: string) => ({ name, module: 'cortex', riskTier: 2, requiresApproval: false })),
      execute: vi.fn().mockResolvedValue({ success: true, data: { id: 'task_1' } }),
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
    const modelGateway = { complete: vi.fn().mockResolvedValue({ content: 'Safe mode response' }) };
    const loop = new KeyCortexToolLoopService(
      modelGateway as unknown as ModelGatewayService,
      { client: {} } as unknown as PrismaService,
      toolRegistry as unknown as KeyCortexToolRegistryService,
      undefined,
      autonomyOrchestrator as unknown as AutonomyOrchestratorService,
      safety as unknown as KeyAutonomySafetyService,
      {
        resolve: vi.fn().mockResolvedValue({ level: 3, mode: 'pro_auto', maxAutoRiskTier: 3, label: 'test' }),
      } as unknown as AutonomyLevelService,
    );

    const query: CortexQuery = { text: 'create a task', businessId: 'biz_1', userId: 'u_1' };
    const identity = { correlationId: 'c1', sessionId: 's1', commandId: 'cmd1', businessId: 'biz_1', userId: 'u_1' };
    const calls = [{ id: 'tc_1', type: 'function', function: { name: 'cortex.create_task', arguments: '{"title":"Follow up"}' } }];

    process.env.KEY_SAFE_MODE = '1';
    const safeRes = await loop.handleToolCalls(
      { toolCalls: calls },
      [],
      query,
      {} as RouteDecision,
      { temperature: 0.5 },
      'general',
      identity,
    );

    expect(toolRegistry.execute).not.toHaveBeenCalled();
    expect(safety.check).not.toHaveBeenCalled();
    expect(autonomyOrchestrator.evaluate).not.toHaveBeenCalled();
    expect(safeRes?.actions[0]).toMatchObject({ status: 'error', error: SAFE_MODE_REASON });
    const finalMessages = modelGateway.complete.mock.calls[0][0].messages as Array<{ role: string; content: string }>;
    const toolMsg = finalMessages.find((m) => m.role === 'tool');
    expect(JSON.parse(toolMsg!.content)).toMatchObject({ success: false, error: SAFE_MODE_REASON });

    // Negative control: with flag off, the same call executes normally.
    delete process.env.KEY_SAFE_MODE;
    const normalRes = await loop.handleToolCalls(
      { toolCalls: calls },
      [],
      query,
      {} as RouteDecision,
      { temperature: 0.5 },
      'general',
      identity,
    );
    expect(toolRegistry.execute).toHaveBeenCalledTimes(1);
    expect(normalRes?.actions[0]).toMatchObject({ status: 'success' });
  });

  it('[P444-SAFE-06] RED-BEFORE: main.ts logs KEY_SAFE_MODE at boot and DEPLOY_RUNBOOK.md documents KEY_SAFE_MODE', () => {
    const mainSrc = readFileSync(join(REPO_ROOT, 'apps/server/src/main.ts'), 'utf8');
    const runbook = readFileSync(join(REPO_ROOT, 'docs/DEPLOY_RUNBOOK.md'), 'utf8');

    expect(mainSrc).toMatch(/KEY_SAFE_MODE|keySafeMode/);
    expect(runbook).toContain('KEY_SAFE_MODE');
  });
});
