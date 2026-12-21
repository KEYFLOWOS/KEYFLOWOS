/**
 * RR-TRIAGE-RISK-FLOOR — FlowOrchestratorService regression proof for chat() and streamChat().
 *
 * Verifies that both production entry points resolve pending server-bound confirmations
 * (idempotencyKey flow_confirmation rows) and formal approvals (aiApprovalItem pending rows)
 * from trusted server state and pass them into CognitiveTriageService so bare follow-ups
 * like "thanks" never take the tool-less reflex path while a control is pending.
 */
import { describe, expect, it, vi } from 'vitest';
import { FlowOrchestratorService, type FlowStreamChunk } from './flow-orchestrator.service';
import { AdaptiveRouterService } from '../key-cortex/adaptive-router.service';
import { CognitiveTriageService } from '../key-cortex/cognitive-triage.service';
import { KeyActionBoundaryService } from '../key-autonomy/action-boundary/key-action-boundary.service';

const BIZ = 'biz_triage_floor_1';
const USER = 'user_triage_floor_1';
const SESSION = 'sess_triage_floor_1';
const quiet = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };
const usage = { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0 };

function makeTriageHarness(opts: {
  pendingConfirmations?: Array<{ response: unknown }>;
  pendingApproval?: { id: string } | null;
}) {
  const triage = new CognitiveTriageService(new AdaptiveRouterService());
  const triageSpy = vi.spyOn(triage, 'triage');
  const buildContextString = vi.fn(() => 'BUSINESS CONTEXT');

  const trackAndComplete = vi.fn(async () => ({
    content: 'Noted.',
    toolCalls: [],
    usage,
  }));

  const trackAndStream = vi.fn(async function* () {
    yield { type: 'text_delta', text: 'Noted.' };
    yield { type: 'done', usage };
  });

  const prismaClient = {
    flowSession: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => create),
    },
    businessEvent: { create: vi.fn(async () => ({ id: 'be_1' })) },
    idempotencyKey: {
      findMany: vi.fn(async () => opts.pendingConfirmations ?? []),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'ik_1' })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    aiApprovalItem: {
      findFirst: vi.fn(async () => opts.pendingApproval ?? null),
    },
    membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })) },
  };

  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quiet,
    prisma: { client: prismaClient },
    governance: {
      evaluate: vi.fn(async () => ({
        allowed: true,
        requiresQuickConfirm: false,
        requiresFormalApproval: false,
        requiresAdminApproval: false,
        tier: 1,
        reason: 'auto',
      })),
      createApprovalItem: vi.fn(async () => ({ id: 'appr_1' })),
      getToolTier: () => 1,
    },
    executionLog: { log: vi.fn(async () => 'log_1'), logToolExecution: vi.fn(async () => 'log_t_1') },
    moduleRef: { get: (t: unknown) => (t === KeyActionBoundaryService ? { adopts: () => false } : undefined) },
    businessGraph: {
      invalidateCache() {},
      getSnapshot: async () => ({ business: { name: 'Triage Biz' } }),
      buildContextString,
    },
    roleEngine: { getSystemPromptForCrew: () => 'You are KEY.' },
    aiUsage: { checkRateLimit() {}, checkCredits: async () => ({ allowed: true }), trackAndComplete, trackAndStream },
    memory: { buildContextBlock: async () => ({}), buildPromptSection: () => '' },
    semanticMemory: { search: vi.fn(async () => []) },
    genomeExtractor: { extractFromTurn: vi.fn(async () => undefined) },
    buildBlueprintSection: async () => '',
    buildOnboardingDirective: async () => '',
    buildPerceptionSection: async () => '',
    getTriage: () => triage,
    selectToolsForRequest: async () => [],
    resolveTurnAuthority: async () => ({ primary: 'general', crew: ['general'], scores: {} }),
    enforceDoNotSay: async () => undefined,
  }) as unknown as FlowOrchestratorService;

  return { orchestrator, triageSpy, buildContextString, trackAndComplete, trackAndStream };
}

function activeBoundConfirmation(sessionId: string, requestedBy: string) {
  return {
    response: {
      kind: 'flow_confirmation',
      toolName: 'commerce_delete_invoice',
      argsJson: '{}',
      toolCallId: 'tc_pending_1',
      requestedBy,
      crew: ['general'],
      role: 'general',
      surface: 'CHAT',
      sessionId,
      issuedAt: new Date(Date.now() - 10_000).toISOString(),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    },
  };
}

describe('RR-TRIAGE-RISK-FLOOR (FlowOrchestratorService chat & streamChat)', () => {
  it('chat() resolves an active server-bound confirmation and blocks reflex on "thanks"', async () => {
    const clean = makeTriageHarness({});
    await clean.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(clean.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'NONE' },
    );
    expect(clean.triageSpy.mock.results[0].value.tier).toBe('reflex');
    expect(clean.buildContextString).not.toHaveBeenCalled();

    const withConfirm = makeTriageHarness({
      pendingConfirmations: [activeBoundConfirmation(SESSION, USER)],
    });
    await withConfirm.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(withConfirm.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'CONFIRMATION' },
    );
    expect(withConfirm.triageSpy.mock.results[0].value.tier).toBe('standard');
    expect(withConfirm.buildContextString).toHaveBeenCalled();
  });

  it('streamChat() resolves a pending approval item and blocks reflex on "thanks"', async () => {
    const withApproval = makeTriageHarness({ pendingApproval: { id: 'appr_pending_1' } });
    const chunks: FlowStreamChunk[] = [];
    for await (const c of withApproval.orchestrator.streamChat(
      BIZ,
      'thanks',
      [],
      undefined,
      undefined,
      undefined,
      SESSION,
      USER,
    )) {
      chunks.push(c);
    }

    expect(withApproval.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'APPROVAL' },
    );
    expect(withApproval.triageSpy.mock.results[0].value.tier).toBe('standard');
    expect(withApproval.buildContextString).toHaveBeenCalled();
    expect(chunks.some((c) => c.type === 'done')).toBe(true);
  });
});
