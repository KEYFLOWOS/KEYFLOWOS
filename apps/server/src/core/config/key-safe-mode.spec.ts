import { describe, it, expect, afterEach, vi } from 'vitest';
import * as envConfig from './env';
import {
  keySafeMode,
  keyCronsDisabled,
  formatKeySafeModeBootLog,
  KEY_SAFE_MODE_REFUSAL,
} from './env';
import { AiOversightService } from '../../modules/ai/ai-oversight.service';
import { deriveControlRequirement } from '../../modules/key-autonomy/action-boundary/control-clearance';
import { KeyCortexToolLoopService } from '../../modules/key-cortex/key-cortex-tool-loop.service';

function makeOversight() {
  const prisma = {
    client: {
      autopilotSettings: {
        findUnique: vi.fn().mockResolvedValue({
          autonomyLevel: 4,
          blockedTools: [],
          approvedTools: ['crm_create_contact', 'crm_search_contacts', 'fetch_business_summary'],
          approvalTimeoutHours: 24,
        }),
      },
      aiMemory: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    },
  };
  const roleEngine = {
    getRoleDefinition: vi.fn().mockReturnValue(null),
    grantorsOf: vi.fn().mockReturnValue([]),
  };
  const jobRolePolicy = {
    isToolAllowed: vi.fn().mockReturnValue(true),
  };
  return new AiOversightService(
    prisma as never,
    {} as never,
    {} as never,
    roleEngine as never,
    {} as never,
    jobRolePolicy as never,
  );
}

describe('RR-KEY-SAFE-MODE: operator-set partial safe mode (KEY_SAFE_MODE)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keySafeMode() is false by default, activates on KEY_SAFE_MODE=1/true, and is ignored when KEY_DISABLED=1', () => {
    expect(keySafeMode({})).toBe(false);
    expect(keySafeMode({ KEY_SAFE_MODE: '0' })).toBe(false);
    expect(keySafeMode({ KEY_SAFE_MODE: '1' })).toBe(true);
    expect(keySafeMode({ KEY_SAFE_MODE: 'true' })).toBe(true);
    // KEY_DISABLED still wins
    expect(keySafeMode({ KEY_SAFE_MODE: '1', KEY_DISABLED: '1' })).toBe(false);
    expect(keySafeMode({ KEY_SAFE_MODE: 'true', KEY_DISABLED: 'true' })).toBe(false);
  });

  it('formatKeySafeModeBootLog() logs safe-mode entry/exit with raw flag value and KEY_DISABLED status', () => {
    expect(formatKeySafeModeBootLog({})).toBe('[boot] KEY_SAFE_MODE=off (raw=unset, key_disabled=false)');
    expect(formatKeySafeModeBootLog({ KEY_SAFE_MODE: '1' })).toBe(
      '[boot] KEY_SAFE_MODE=on (raw=1, key_disabled=false)',
    );
    expect(formatKeySafeModeBootLog({ KEY_SAFE_MODE: '1', KEY_DISABLED: '1' })).toBe(
      '[boot] KEY_SAFE_MODE=off (raw=1, key_disabled=true)',
    );
  });

  it('keyCronsDisabled() returns true when KEY_SAFE_MODE=1 even with ENABLE_SCHEDULERS_IN_TEST=1', () => {
    expect(keyCronsDisabled({ NODE_ENV: 'test', ENABLE_SCHEDULERS_IN_TEST: '1' })).toBe(false);

    expect(
      keyCronsDisabled({ NODE_ENV: 'test', ENABLE_SCHEDULERS_IN_TEST: '1', KEY_SAFE_MODE: '1' }),
    ).toBe(true);

    // KEY_DISABLED still wins and keeps crons disabled
    const disabledEnv = {
      NODE_ENV: 'test',
      ENABLE_SCHEDULERS_IN_TEST: '1',
      KEY_SAFE_MODE: '1',
      KEY_DISABLED: '1',
    };
    expect(keySafeMode(disabledEnv)).toBe(false);
    expect(keyCronsDisabled(disabledEnv)).toBe(true);
  });

  it('AiOversightService.evaluate blocks non-READ tools (crm_create_contact, crm_delete_contact, unknown) under KEY_SAFE_MODE=1 while allowing READ tools (fetch_business_summary, crm_search_contacts)', async () => {
    const oversight = makeOversight();
    const realKeySafeMode = envConfig.keySafeMode;
    const safeModeSpy = vi.spyOn(envConfig, 'keySafeMode').mockReturnValue(false);

    // Negative control: with flag off, crm_create_contact is allowed under approvedTools
    const offDecision = await oversight.evaluate('biz_1', 'crm_create_contact', 'pro_auto');
    expect(offDecision.allowed).toBe(true);

    // Enable KEY_SAFE_MODE=1 (thread-local spy — zero global process.env mutation)
    safeModeSpy.mockReturnValue(true);

    const writeDecision = await oversight.evaluate('biz_1', 'crm_create_contact', 'pro_auto');
    expect(writeDecision.allowed).toBe(false);
    expect(writeDecision.reason).toBe(KEY_SAFE_MODE_REFUSAL);

    // Non-READ crud mutation tool is refused fail-closed
    const deleteDecision = await oversight.evaluate('biz_1', 'crm_delete_contact', 'pro_auto');
    expect(deleteDecision.allowed).toBe(false);
    expect(deleteDecision.reason).toBe(KEY_SAFE_MODE_REFUSAL);

    // Unknown tool names are refused fail-closed
    const unknownDecision = await oversight.evaluate('biz_1', 'totally_unknown_tool', 'pro_auto');
    expect(unknownDecision.allowed).toBe(false);
    expect(unknownDecision.reason).toBe(KEY_SAFE_MODE_REFUSAL);

    // Negative controls: READ tools (fetch_business_summary + RR-TOOL-EFFECT-METADATA reviewed crm_search_contacts) stay allowed
    const readDecision = await oversight.evaluate('biz_1', 'fetch_business_summary', 'pro_auto');
    expect(readDecision.allowed).toBe(true);
    const searchDecision = await oversight.evaluate('biz_1', 'crm_search_contacts', 'pro_auto');
    expect(searchDecision.allowed).toBe(true);

    // KEY_DISABLED wins over KEY_SAFE_MODE (safe mode is ignored when KEY_DISABLED=1)
    safeModeSpy.mockImplementation(() => realKeySafeMode({ KEY_SAFE_MODE: '1', KEY_DISABLED: '1' }));
    expect(envConfig.keySafeMode()).toBe(false);
    const keyDisabledWins = await oversight.evaluate('biz_1', 'crm_create_contact', 'pro_auto');
    expect(keyDisabledWins.reason).not.toBe(KEY_SAFE_MODE_REFUSAL);
  });

  it('deriveControlRequirement returns DENY code SAFE_MODE for every capability under KEY_SAFE_MODE=1', () => {
    const safeModeSpy = vi.spyOn(envConfig, 'keySafeMode').mockReturnValue(false);
    const baseInput = {
      capability: { name: 'helpdesk_create_ticket', riskTier: 2 },
      surface: 'CHAT' as const,
      principal: {
        userId: 'user_1',
        basis: 'membership' as const,
        membershipId: 'mem_1',
        membershipRole: 'OWNER',
        approvalTier: 3,
      },
      autonomy: {
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 2,
        reason: 'auto',
      },
    };

    // Flag off: normal clearance
    expect(deriveControlRequirement(baseInput)).toEqual({ kind: 'NONE', reason: 'auto' });

    // Flag on: DENY SAFE_MODE even for Tier 1 and even if autonomy already denied
    safeModeSpy.mockReturnValue(true);
    expect(deriveControlRequirement(baseInput)).toEqual({
      kind: 'DENY',
      code: 'SAFE_MODE',
      reason: KEY_SAFE_MODE_REFUSAL,
    });
    expect(
      deriveControlRequirement({
        ...baseInput,
        capability: { name: 'tier1_capability', riskTier: 1 },
        autonomy: { ...baseInput.autonomy, allowed: false, reason: 'policy' },
      }),
    ).toEqual({
      kind: 'DENY',
      code: 'SAFE_MODE',
      reason: KEY_SAFE_MODE_REFUSAL,
    });

    // Untrusted tenant surfaces stay UNTRUSTED_TENANT_BINDING
    expect(
      deriveControlRequirement({
        ...baseInput,
        surface: 'PHONE_STREAM',
      }),
    ).toMatchObject({ kind: 'DENY', code: 'UNTRUSTED_TENANT_BINDING' });
  });

  it('KeyCortexToolLoopService.handleToolCalls refuses cortex.create_task before safety, autonomy, and execute under KEY_SAFE_MODE=1', async () => {
    const safeModeSpy = vi.spyOn(envConfig, 'keySafeMode').mockReturnValue(true);
    const safety = { check: vi.fn().mockResolvedValue({ allowed: true }), recordExecution: vi.fn().mockResolvedValue(undefined) };
    const autonomyOrchestrator = { evaluate: vi.fn().mockResolvedValue({ allowed: true, requiresApproval: false }) };
    const toolRegistry = {
      getTool: vi.fn().mockReturnValue({ name: 'cortex.create_task', module: 'workflow', riskTier: 1, requiresApproval: false }),
      execute: vi.fn().mockResolvedValue({ success: true, data: { id: 'task_1' } }),
    };
    const aiUsage = {
      trackAndComplete: vi.fn().mockResolvedValue({ content: KEY_SAFE_MODE_REFUSAL }),
    };
    const prisma = {
      client: {
        autopilotSettings: { findUnique: vi.fn().mockResolvedValue({ autonomyLevel: 3 }) },
      },
    };

    const loop = new KeyCortexToolLoopService(
      aiUsage as never,
      prisma as never,
      toolRegistry as never,
      undefined,
      autonomyOrchestrator as never,
      safety as never,
    );

    const completion = {
      toolCalls: [
        {
          id: 'tc_1',
          type: 'function',
          function: { name: 'cortex.create_task', arguments: JSON.stringify({ title: 'Follow up client' }) },
        },
      ],
    };

    const safeRes = await loop.handleToolCalls(
      completion,
      [{ role: 'user', content: 'Create a task' }],
      { businessId: 'biz_1', userId: 'user_1', text: 'Create a task' } as never,
      { provider: 'openai', model: 'gpt-4o', complexity: 'medium', includeActions: true } as never,
      { temperature: 0.2 },
      'general',
    );

    expect(safety.check).not.toHaveBeenCalled();
    expect(autonomyOrchestrator.evaluate).not.toHaveBeenCalled();
    expect(toolRegistry.execute).not.toHaveBeenCalled();
    expect(safeRes?.actions[0]?.status).toBe('error');
    expect(safeRes?.actions[0]?.error).toBe(KEY_SAFE_MODE_REFUSAL);
    // Final model call received the safe-mode refusal in the tool message
    const followUpMessages = aiUsage.trackAndComplete.mock.calls[0][3].messages as Array<{ role: string; content: string }>;
    const toolMsg = followUpMessages.find((m) => m.role === 'tool');
    expect(toolMsg?.content).toContain(KEY_SAFE_MODE_REFUSAL);

    // Negative control: with flag off, the same call reaches safety, autonomy, and execute
    safeModeSpy.mockReturnValue(false);
    await loop.handleToolCalls(
      completion,
      [{ role: 'user', content: 'Create a task' }],
      { businessId: 'biz_1', userId: 'user_1', text: 'Create a task' } as never,
      { provider: 'openai', model: 'gpt-4o', complexity: 'medium', includeActions: true } as never,
      { temperature: 0.2 },
      'general',
    );
    expect(safety.check).toHaveBeenCalledTimes(1);
    expect(autonomyOrchestrator.evaluate).toHaveBeenCalledTimes(1);
    expect(toolRegistry.execute).toHaveBeenCalledTimes(1);
  });
});
