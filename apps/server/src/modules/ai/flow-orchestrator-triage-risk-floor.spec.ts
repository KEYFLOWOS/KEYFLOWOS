/**
 * RR-TRIAGE-RISK-FLOOR — FlowOrchestratorService regression proof for chat() and streamChat().
 *
 * Verifies that both production entry points resolve pending server-bound confirmations
 * (idempotencyKey flow_confirmation rows without a pre-filter limit), boundary-adopted
 * proposals (keyActionProposal), and requester-attributed formal approvals (aiApprovalItem)
 * from trusted server state and pass them into CognitiveTriageService so bare follow-ups
 * like "thanks" never take the tool-less reflex path while a control is pending.
 */
import { describe, expect, it, vi } from 'vitest';
import { FlowOrchestratorService, type FlowStreamChunk } from './flow-orchestrator.service';
import { AiOversightService } from './ai-oversight.service';
import { AdaptiveRouterService } from '../key-cortex/adaptive-router.service';
import { CognitiveTriageService } from '../key-cortex/cognitive-triage.service';
import { KeyActionBoundaryService } from '../key-autonomy/action-boundary/key-action-boundary.service';

const BIZ = 'biz_triage_floor_1';
const USER = 'user_triage_floor_1';
const OTHER_USER = 'user_triage_floor_other';
const SESSION = 'sess_triage_floor_1';
const OTHER_SESSION = 'sess_triage_floor_other';
const quiet = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };
const usage = { promptTokens: 5, completionTokens: 5, totalTokens: 10, estimatedCost: 0 };

interface StoredApprovalRow {
  id: string;
  businessId: string;
  userId: string | null;
  status: string;
}

interface StoredProposalRow {
  id: string;
  businessId: string;
  userId?: string | null;
  requestedBy?: string | null;
  sessionId?: string | null;
  status: string;
  controlRequirement?: unknown;
  requiresApproval?: boolean | null;
  evidenceExpiresAt?: Date | string | null;
}

function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true;
  for (const [k, cond] of Object.entries(where)) {
    if (k === 'OR' && Array.isArray(cond)) {
      if (!cond.some((sub) => matchesWhere(row, sub as Record<string, unknown>))) return false;
      continue;
    }
    if (cond && typeof cond === 'object' && !Array.isArray(cond) && 'in' in cond) {
      const allowed = (cond as { in: unknown[] }).in;
      if (!allowed.includes(row[k])) return false;
      continue;
    }
    if ((row[k] ?? null) !== (cond ?? null)) return false;
  }
  return true;
}

function makeTriageHarness(opts: {
  pendingConfirmations?: Array<{ response: unknown }>;
  approvalStore?: StoredApprovalRow[];
  proposalStore?: StoredProposalRow[];
  boundaryAdopts?: boolean;
  firstTurnToolCalls?: Array<{ id: string; name: string; arguments: Record<string, unknown> }>;
  requireFormalApproval?: boolean;
}) {
  const triage = new CognitiveTriageService(new AdaptiveRouterService());
  const triageSpy = vi.spyOn(triage, 'triage');
  const buildContextString = vi.fn(() => 'BUSINESS CONTEXT');
  const approvals: StoredApprovalRow[] = [...(opts.approvalStore ?? [])];
  const proposals: StoredProposalRow[] = [...(opts.proposalStore ?? [])];
  let llmCallCount = 0;

  const trackAndComplete = vi.fn(async () => {
    llmCallCount += 1;
    if (llmCallCount === 1 && opts.firstTurnToolCalls?.length) {
      return {
        content: '',
        toolCalls: opts.firstTurnToolCalls.map((tc) => ({
          id: tc.id,
          type: 'function' as const,
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        })),
        usage,
      };
    }
    return { content: 'Noted.', toolCalls: [], usage };
  });

  const trackAndStream = vi.fn(async function* () {
    llmCallCount += 1;
    if (llmCallCount === 1 && opts.firstTurnToolCalls?.length) {
      for (let i = 0; i < opts.firstTurnToolCalls.length; i += 1) {
        const tc = opts.firstTurnToolCalls[i];
        yield {
          type: 'tool_call_delta',
          toolCall: { index: i, id: tc.id, name: tc.name, argumentsDelta: JSON.stringify(tc.arguments) },
        };
      }
      yield { type: 'usage', usage };
      return;
    }
    yield { type: 'content_delta', content: 'Noted.' };
    yield { type: 'usage', usage };
  });

  const prismaClient = {
    flowSession: {
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
      upsert: vi.fn(async ({ create }: { create: Record<string, unknown> }) => create),
    },
    businessEvent: { create: vi.fn(async () => ({ id: 'be_1' })) },
    idempotencyKey: {
      findMany: vi.fn(async (args?: { take?: number }) => {
        const list = opts.pendingConfirmations ?? [];
        return typeof args?.take === 'number' ? list.slice(0, args.take) : list;
      }),
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: 'ik_1' })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    keyActionProposal: {
      findMany: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
        proposals.filter((r) => matchesWhere(r as unknown as Record<string, unknown>, args?.where)),
      ),
    },
    aiApprovalItem: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: StoredApprovalRow = {
          id: `appr_${approvals.length + 1}`,
          businessId: String(data.businessId),
          userId: typeof data.userId === 'string' ? data.userId : null,
          status: 'pending',
        };
        approvals.push(row);
        return row;
      }),
      findFirst: vi.fn(async (args?: { where?: Record<string, unknown> }) =>
        approvals.find((r) => matchesWhere(r as unknown as Record<string, unknown>, args?.where)) ?? null,
      ),
    },
    business: { findUnique: vi.fn(async () => ({ metaData: {} })) },
    membership: { findUnique: vi.fn(async () => ({ role: 'OWNER', permissionScopes: null })) },
  };

  // Real AiOversightService.createApprovalItem wired against the in-memory store so requester attribution is proven end-to-end.
  const governance = Object.assign(Object.create(AiOversightService.prototype), {
    prisma: { client: prismaClient },
    logger: quiet,
    routeAndNotify: vi.fn(async () => undefined),
    getToolTier: () => (opts.requireFormalApproval ? 3 : 1),
    inferModule: () => 'commerce',
    evaluate: vi.fn(async () => ({
      allowed: true,
      requiresQuickConfirm: false,
      requiresFormalApproval: Boolean(opts.requireFormalApproval),
      requiresAdminApproval: false,
      tier: opts.requireFormalApproval ? 3 : 1,
      reason: opts.requireFormalApproval ? 'Tier 3 requires formal approval' : 'auto',
    })),
  });

  const boundaryMock = {
    adopts: vi.fn(() => Boolean(opts.boundaryAdopts)),
  };

  const orchestrator = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quiet,
    prisma: { client: prismaClient },
    governance,
    executionLog: { log: vi.fn(async () => 'log_1'), logToolExecution: vi.fn(async () => 'log_t_1') },
    moduleRef: { get: (t: unknown) => (t === KeyActionBoundaryService ? boundaryMock : undefined) },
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

  return { orchestrator, triageSpy, buildContextString, approvals, proposals, prismaClient, boundaryMock };
}

function activeBoundConfirmation(sessionId: string, requestedBy: string) {
  return {
    response: {
      kind: 'flow_confirmation',
      toolName: 'commerce_delete_invoice',
      argsJson: '{}',
      toolCallId: `tc_${requestedBy}_${sessionId}`,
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
  it('chat() resolves an active server-bound confirmation even behind 10 newer unrelated rows and blocks reflex on "thanks"', async () => {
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

    // 10 newer unrelated members' pending confirmations precede this viewer's active confirmation.
    const unrelatedTen = Array.from({ length: 10 }, (_, idx) =>
      activeBoundConfirmation(`other_sess_${idx}`, `other_user_${idx}`),
    );
    const withConfirm = makeTriageHarness({
      pendingConfirmations: [...unrelatedTen, activeBoundConfirmation(SESSION, USER)],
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

  it('resolves boundary-adopted pending keyActionProposal controls (confirmation vs approval) and isolates other members', async () => {
    // 1) Boundary proposal requiring PRINCIPAL_CONFIRMATION -> CONFIRMATION
    const boundaryConfirm = makeTriageHarness({
      boundaryAdopts: true,
      proposalStore: [
        {
          id: 'prop_other',
          businessId: BIZ,
          requestedBy: OTHER_USER,
          sessionId: OTHER_SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'HUMAN_APPROVAL' },
          requiresApproval: true,
        },
        {
          id: 'prop_mine_confirm',
          businessId: BIZ,
          requestedBy: USER,
          sessionId: SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'PRINCIPAL_CONFIRMATION' },
          requiresApproval: true,
        },
      ],
    });
    expect(boundaryConfirm.boundaryMock.adopts()).toBe(true);
    await boundaryConfirm.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(boundaryConfirm.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'CONFIRMATION' },
    );
    expect(boundaryConfirm.triageSpy.mock.results[0].value.tier).toBe('standard');

    // 2) Boundary proposal requiring HUMAN_APPROVAL -> APPROVAL
    const boundaryApproval = makeTriageHarness({
      boundaryAdopts: true,
      proposalStore: [
        {
          id: 'prop_mine_approval',
          businessId: BIZ,
          requestedBy: USER,
          sessionId: SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'HUMAN_APPROVAL' },
          requiresApproval: true,
        },
      ],
    });
    const chunks: FlowStreamChunk[] = [];
    for await (const c of boundaryApproval.orchestrator.streamChat(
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
    expect(boundaryApproval.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'APPROVAL' },
    );
    expect(boundaryApproval.triageSpy.mock.results[0].value.tier).toBe('standard');
    expect(chunks.some((c) => c.type === 'done')).toBe(true);

    // 3) Another user's/other session's boundary proposal does NOT leak into this viewer's turn.
    const otherOnly = makeTriageHarness({
      boundaryAdopts: true,
      proposalStore: [
        {
          id: 'prop_other_only',
          businessId: BIZ,
          requestedBy: OTHER_USER,
          sessionId: OTHER_SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'HUMAN_APPROVAL' },
          requiresApproval: true,
        },
      ],
    });
    await otherOnly.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(otherOnly.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'NONE' },
    );
  });

  it('persists requester userId when chat() or streamChat() queues a formal approval and resolves APPROVAL on the follow-up "thanks" turn', async () => {
    // 1) chat() creation -> follow-up "thanks" with filter-honoring Prisma stub
    const chatFlow = makeTriageHarness({
      requireFormalApproval: true,
      firstTurnToolCalls: [{ id: 'tc_appr_1', name: 'crm_create_contact', arguments: { firstName: 'Asha' } }],
    });
    const firstReply = await chatFlow.orchestrator.chat(
      BIZ,
      'Create a contact for Asha',
      [],
      undefined,
      undefined,
      undefined,
      undefined,
      SESSION,
      USER,
    );
    expect(firstReply.reply).toMatch(/approval queue/i);
    expect(chatFlow.approvals).toHaveLength(1);
    expect(chatFlow.approvals[0].userId).toBe(USER);

    await chatFlow.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(chatFlow.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'APPROVAL' },
    );
    expect(chatFlow.triageSpy.mock.results[1].value.tier).toBe('standard');

    // Other authenticated member does NOT see USER's attributed approval.
    await chatFlow.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, OTHER_SESSION, OTHER_USER);
    expect(chatFlow.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'NONE' },
    );

    // 2) streamChat() creation -> follow-up "thanks"
    const streamFlow = makeTriageHarness({
      requireFormalApproval: true,
      firstTurnToolCalls: [{ id: 'tc_appr_2', name: 'crm_create_contact', arguments: { firstName: 'Dev' } }],
    });
    const streamInitChunks: FlowStreamChunk[] = [];
    for await (const c of streamFlow.orchestrator.streamChat(
      BIZ,
      'Create a contact for Dev',
      [],
      undefined,
      undefined,
      undefined,
      SESSION,
      USER,
    )) {
      streamInitChunks.push(c);
    }
    expect(streamInitChunks.some((c) => c.type === 'content_delta' && /approval queue/i.test(c.content ?? ''))).toBe(true);
    expect(streamFlow.approvals).toHaveLength(1);
    expect(streamFlow.approvals[0].userId).toBe(USER);

    const streamFollowChunks: FlowStreamChunk[] = [];
    for await (const c of streamFlow.orchestrator.streamChat(
      BIZ,
      'thanks',
      [],
      undefined,
      undefined,
      undefined,
      SESSION,
      USER,
    )) {
      streamFollowChunks.push(c);
    }
    expect(streamFollowChunks.some((c) => c.type === 'done')).toBe(true);
    expect(streamFlow.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'APPROVAL' },
    );

    // 3) Pre-existing legacy unattributed approval item (userId: null) still fails safe as APPROVAL.
    const legacyUnattributed = makeTriageHarness({
      approvalStore: [{ id: 'appr_legacy_null', businessId: BIZ, userId: null, status: 'pending' }],
    });
    await legacyUnattributed.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(legacyUnattributed.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'APPROVAL' },
    );
  });

  it('keeps PENDING boundary proposals active even when evidenceExpiresAt is in the past', async () => {
    const expiredEvidence = makeTriageHarness({
      boundaryAdopts: true,
      proposalStore: [
        {
          id: 'prop_refused_returned_pending',
          businessId: BIZ,
          requestedBy: USER,
          sessionId: SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'HUMAN_APPROVAL' },
          requiresApproval: true,
          evidenceExpiresAt: new Date(Date.now() - 60_000),
        },
      ],
    });
    await expiredEvidence.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(expiredEvidence.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'APPROVAL' },
    );
    expect(expiredEvidence.triageSpy.mock.results[0].value.tier).toBe('standard');
  });

  it('prevents same-sessionId alias collision across authenticated users and isolates memberless fallback', async () => {
    // 1) Authenticated USER with same client sessionId alias must NOT see OTHER_USER's confirmation or proposal.
    const sameAliasOtherUser = makeTriageHarness({
      pendingConfirmations: [activeBoundConfirmation(SESSION, OTHER_USER)],
      proposalStore: [
        {
          id: 'prop_same_alias_other_user',
          businessId: BIZ,
          requestedBy: OTHER_USER,
          userId: OTHER_USER,
          sessionId: SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'HUMAN_APPROVAL' },
          requiresApproval: true,
        },
      ],
    });
    await sameAliasOtherUser.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(sameAliasOtherUser.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'NONE' },
    );

    const streamChunks: FlowStreamChunk[] = [];
    for await (const c of sameAliasOtherUser.orchestrator.streamChat(
      BIZ,
      'thanks',
      [],
      undefined,
      undefined,
      undefined,
      SESSION,
      USER,
    )) {
      streamChunks.push(c);
    }
    expect(sameAliasOtherUser.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'NONE' },
    );
    expect(streamChunks.some((c) => c.type === 'done')).toBe(true);

    // 2) Memberless turn (userId undefined) does NOT leak authenticated OTHER_USER's rows even on matching sessionId.
    await sameAliasOtherUser.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, undefined);
    expect(sameAliasOtherUser.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'NONE' },
    );

    // 3) Memberless turn DOES resolve an unattributed proposal matching its sessionId.
    const memberlessOwned = makeTriageHarness({
      proposalStore: [
        {
          id: 'prop_memberless_same_session',
          businessId: BIZ,
          requestedBy: null,
          userId: null,
          sessionId: SESSION,
          status: 'PENDING',
          controlRequirement: { kind: 'PRINCIPAL_CONFIRMATION' },
          requiresApproval: false,
        },
      ],
    });
    await memberlessOwned.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, undefined);
    expect(memberlessOwned.triageSpy).toHaveBeenLastCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'CONFIRMATION' },
    );
  });

  it('fails safe by suppressing reflex when a pending-control lookup throws or times out', async () => {
    const failedLookup = makeTriageHarness({});
    failedLookup.prismaClient.idempotencyKey.findMany.mockRejectedValueOnce(new Error('DB query timeout'));

    await failedLookup.orchestrator.chat(BIZ, 'thanks', [], undefined, undefined, undefined, undefined, SESSION, USER);
    expect(failedLookup.triageSpy).toHaveBeenCalledWith(
      BIZ,
      'thanks',
      false,
      expect.anything(),
      { effect: 'NONE', pendingControl: 'CONFIRMATION' },
    );
    expect(failedLookup.triageSpy.mock.results[0].value.tier).toBe('standard');
    expect(failedLookup.buildContextString).toHaveBeenCalledTimes(1);
  });
});
