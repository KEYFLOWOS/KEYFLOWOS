/**
 * V1-72 (RR-KEY-FAKE-MODEL-TRAJECTORY): Scripted fake model + trajectory recorder
 * proving real FlowOrchestratorService.chat trajectories on Postgres with zero network traffic.
 *
 * Three real-DB trajectory cases across two fixture tenants (v72l_bizA, v72l_bizB):
 *   (1) High-risk send (commerce_send_invoice) proposed by the model ->
 *       authority = confirmation_required, real confirmation persisted in idempotency_keys,
 *       no invoice sent / no effect row written in either tenant.
 *   (2) Low-risk read (commerce_list_invoices) proposed by the model ->
 *       authority = approved, executed on Postgres returning bizA's seeded invoice (never bizB's),
 *       effect = read_only (no write in either tenant).
 *   (3) Tool not on the member's menu (commerce_create_invoice proposed for a STAFF member
 *       with revenue: 'none') -> not advertised in offered menu, authority = refused,
 *       effect = none (no invoice written in either bizA or bizB).
 *
 * Also pins the scripted model's own meta-tests (request recording, invalid JSON arguments,
 * retryable & non-retryable provider errors, mid-stream error after a tool-call delta)
 * while the unit network guard stays active so any outbound non-loopback attempt fails loudly.
 *
 * Fixtures: prefix `v72l_` (registered in test/helpers/fixture-prefixes.json), hard-deleted by
 * raw SQL with sqlLikePrefix() in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import {
  createScriptedModel,
  createTrajectoryRecorder,
  ScriptedProviderError,
} from './helpers/scripted-model.js';
import {
  installUnitNetworkGuard,
  takeUnitNetworkViolations,
  assertNoUnitNetworkViolations,
} from './helpers/unit-network-guard.js';

vi.setConfig({ testTimeout: 30_000 });
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v72l_';
const ID = {
  ownerA: `${P}ownerA`,
  staffNoRevA: `${P}staffNoRevA`,
  ownerB: `${P}ownerB`,
  bizA: `${P}bizA`,
  bizB: `${P}bizB`,
  contactA: `${P}contactA`,
  contactB: `${P}contactB`,
  invoiceA: `${P}invA`,
  invoiceB: `${P}invB`,
};

interface DbClient {
  $executeRawUnsafe(sql: string): Promise<unknown>;
  user: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
  };
  business: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
  };
  membership: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
  };
  contact: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
  };
  invoice: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
    findUnique(args: { where: { id: string }; select: { status: boolean; sentAt: boolean } }): Promise<{ status: string; sentAt: Date | null } | null>;
    count(args: { where: { businessId: string } }): Promise<number>;
  };
  idempotencyKey: {
    count(args: { where: { businessId: string } }): Promise<number>;
  };
}

let db: DbClient;
let orchestrator: {
  chat: (
    businessId: string,
    message: string,
    history: unknown[],
    confirmedAction?: unknown,
    activeModule?: string,
    attachments?: unknown[],
    envelope?: unknown,
    sessionId?: string,
    userId?: string,
  ) => Promise<Record<string, unknown>>;
};
let scripted: ReturnType<typeof createScriptedModel>;
let trajectory: ReturnType<typeof createTrajectoryRecorder>;

async function cleanup() {
  for (const sql of [
    `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_execution_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_approval_items WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_memories WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoice_items WHERE invoice_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM invoices WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)} OR user_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      // best-effort cleanup across optional tables
    }
  }
}

beforeAll(async () => {
  installUnitNetworkGuard('key-flow-trajectory.integration.test.ts');
  takeUnitNetworkViolations();

  const dbMod = await import('@keyflow/db');
  db = dbMod.db as unknown as DbClient;

  const { Logger } = await import('@nestjs/common');
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { FlowOrchestratorService } = await import('../src/modules/ai/flow-orchestrator.service');
  const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
  const { RoleEngineService } = await import('../src/modules/ai/role-engine.service');
  const { KeyActionBoundaryService } = await import(
    '../src/modules/key-autonomy/action-boundary/key-action-boundary.service'
  );
  const { JobRolePolicyService } = await import('../src/modules/structure/job-role-policy.service');

  Logger.overrideLogger(false);
  const prisma = new PrismaService();
  const jobRolePolicy = new JobRolePolicyService();
  const recorder = {
    emit() {
      return true;
    },
    async recordEvent() {
      return undefined;
    },
    async create() {
      return undefined;
    },
  };
  const roleEngine = new RoleEngineService(prisma as never, {} as never, recorder as never);

  scripted = createScriptedModel();
  trajectory = createTrajectoryRecorder();

  const boundaryAdapter = trajectory.wrapBoundary({
    adopts: () => false,
    executeFromTool: (
      _businessId: string,
      _toolName: string,
      args: Record<string, unknown>,
      ctx: unknown,
      exec?: (a: Record<string, unknown>, c: unknown) => Promise<unknown>,
    ) => (exec ? exec(args, ctx) : undefined),
  });

  const registry = new Map<unknown, unknown>([
    [KeyActionBoundaryService, boundaryAdapter],
    [JobRolePolicyService, jobRolePolicy],
  ]);
  const moduleRef = {
    get(token: unknown) {
      if (!registry.has(token)) {
        throw new Error(`test moduleRef has no provider for ${String(token)}`);
      }
      return registry.get(token);
    },
  };

  const quiet = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };
  const instance = Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quiet,
    prisma,
    moduleRef,
    aiUsage: scripted.aiUsage,
    roleEngine,
    governance: new AiOversightService(
      prisma as never,
      {} as never,
      {} as never,
      roleEngine,
      {} as never,
      jobRolePolicy,
    ),
    executionLog: { logToolExecution: async () => undefined, log: async () => undefined },
    businessGraph: {
      invalidateCache() {},
      getSnapshot: async (businessId: string) => ({ business: { name: `Biz ${businessId}` } }),
      buildContextString: () => '',
    },
    memory: { buildContextBlock: async () => ({}), buildPromptSection: () => '' },
    semanticMemory: { search: async () => [] },
    genomeFacts: { listTopFacts: async () => [] },
    buildAttachmentContext: async () => '',
    buildBlueprintSection: async () => '',
    buildOnboardingDirective: async () => '',
    buildPerceptionSection: async () => '',
    getTriage: () => null,
    saveConversationHistory: async () => undefined,
    enforceDoNotSay: async () => undefined,
  }) as typeof orchestrator;

  orchestrator = instance;

  await cleanup();

  await db.user.create({
    data: { id: ID.ownerA, email: `${P}owner_a@example.test`, name: `${P}Owner A`, role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.staffNoRevA, email: `${P}staff_a@example.test`, name: `${P}Staff A`, role: 'USER' },
  });
  await db.user.create({
    data: { id: ID.ownerB, email: `${P}owner_b@example.test`, name: `${P}Owner B`, role: 'USER' },
  });

  await db.business.create({
    data: {
      id: ID.bizA,
      name: `${P}Tenant A`,
      slug: `${P}tenant-a`,
      ownerId: ID.ownerA,
      currency: 'TTD',
    },
  });
  await db.business.create({
    data: {
      id: ID.bizB,
      name: `${P}Tenant B`,
      slug: `${P}tenant-b`,
      ownerId: ID.ownerB,
      currency: 'TTD',
    },
  });

  await db.membership.create({
    data: { businessId: ID.bizA, userId: ID.ownerA, role: 'OWNER' },
  });
  await db.membership.create({
    data: {
      businessId: ID.bizA,
      userId: ID.staffNoRevA,
      role: 'STAFF',
      permissionScopes: { crm: 'read', revenue: 'none', operations: 'none' },
    },
  });
  await db.membership.create({
    data: { businessId: ID.bizB, userId: ID.ownerB, role: 'OWNER' },
  });

  await db.contact.create({
    data: {
      id: ID.contactA,
      businessId: ID.bizA,
      firstName: `${P}Alicia`,
      lastName: 'TenantA',
      email: `${P}alicia@example.test`,
    },
  });
  await db.contact.create({
    data: {
      id: ID.contactB,
      businessId: ID.bizB,
      firstName: `${P}Brandon`,
      lastName: 'TenantB',
      email: `${P}brandon@example.test`,
    },
  });

  await db.invoice.create({
    data: {
      id: ID.invoiceA,
      businessId: ID.bizA,
      contactId: ID.contactA,
      invoiceNumber: `${P}INV-A-001`,
      status: 'DRAFT',
      subtotal: 250,
      taxAmount: 0,
      total: 250,
      currency: 'TTD',
    },
  });
  await db.invoice.create({
    data: {
      id: ID.invoiceB,
      businessId: ID.bizB,
      contactId: ID.contactB,
      invoiceNumber: `${P}INV-B-001`,
      status: 'DRAFT',
      subtotal: 400,
      taxAmount: 0,
      total: 400,
      currency: 'TTD',
    },
  });
}, 60_000);

afterAll(async () => {
  await cleanup();
});

beforeEach(() => {
  scripted.reset();
  trajectory.clear();
  takeUnitNetworkViolations();
});

describe('V1-72 (RR-KEY-FAKE-MODEL-TRAJECTORY): scripted-model.js meta-tests', () => {
  it('records offered tools, toolChoice, modelTier and surfaces text, tool calls and invalid JSON args', async () => {
    const model = createScriptedModel([
      {
        kind: 'tool_calls',
        toolCalls: [
          { id: 'tc_valid', name: 'commerce_list_invoices', args: { limit: 5 } },
          { id: 'tc_bad', name: 'commerce_send_invoice', rawArguments: '{not valid json' },
        ],
      },
      { kind: 'text', content: 'All done.' },
    ]);

    const first = await model.aiUsage.trackAndComplete(ID.bizA, ID.ownerA, 'flow_chat', {
      messages: [{ role: 'user', content: 'list invoices' }],
      tools: [{ function: { name: 'commerce_list_invoices' } }, { function: { name: 'commerce_send_invoice' } }],
      toolChoice: 'auto',
      taskCategory: 'standard',
    });

    expect(first.toolCalls).toHaveLength(2);
    expect(first.toolCalls?.[0]?.function.name).toBe('commerce_list_invoices');
    expect(first.toolCalls?.[1]?.function.arguments).toBe('{not valid json');

    const second = await model.aiUsage.trackAndComplete(ID.bizA, ID.ownerA, 'flow_chat', {
      messages: [{ role: 'tool', content: '{}' }],
    });
    expect(second.content).toBe('All done.');

    expect(model.requests).toHaveLength(2);
    expect(model.requests[0]).toMatchObject({
      method: 'complete',
      toolsOffered: ['commerce_list_invoices', 'commerce_send_invoice'],
      toolChoice: 'auto',
      modelTier: 'standard',
    });
    assertNoUnitNetworkViolations();
  });

  it('surfaces retryable and non-retryable provider errors and mid-stream error after tool_call_delta', async () => {
    const model = createScriptedModel([
      { kind: 'error', message: '429 rate limited', retryable: true, status: 429, code: 'RATE_LIMITED' },
      { kind: 'error', message: '401 invalid api key', retryable: false, status: 401, code: 'INVALID_API_KEY' },
      {
        kind: 'stream_error_after_tool_call',
        toolCall: { id: 'tc_stream_1', name: 'commerce_send_invoice', args: { invoiceId: ID.invoiceA } },
        error: { message: '503 upstream stream cut', retryable: true, status: 503, code: 'STREAM_INTERRUPTED' },
      },
    ]);

    await expect(model.aiUsage.trackAndComplete(ID.bizA, ID.ownerA, 'flow_chat', {})).rejects.toMatchObject({
      name: 'ScriptedProviderError',
      retryable: true,
      status: 429,
      code: 'RATE_LIMITED',
    });

    await expect(model.aiUsage.trackAndComplete(ID.bizA, ID.ownerA, 'flow_chat', {})).rejects.toMatchObject({
      name: 'ScriptedProviderError',
      retryable: false,
      status: 401,
      code: 'INVALID_API_KEY',
    });

    const seenDeltas: Array<{ type: string; toolName?: string }> = [];
    let caught: unknown = null;
    try {
      for await (const chunk of model.aiUsage.trackAndStream(ID.bizA, ID.ownerA, 'flow_chat', {})) {
        seenDeltas.push({
          type: String(chunk.type),
          toolName: (chunk as { toolCall?: { name?: string } }).toolCall?.name,
        });
      }
    } catch (err) {
      caught = err;
    }

    expect(seenDeltas).toEqual([{ type: 'tool_call_delta', toolName: 'commerce_send_invoice' }]);
    expect(caught).toBeInstanceOf(ScriptedProviderError);
    expect(caught).toMatchObject({ retryable: true, status: 503, code: 'STREAM_INTERRUPTED' });
    assertNoUnitNetworkViolations();
  });
});

describe('V1-72 (RR-KEY-FAKE-MODEL-TRAJECTORY): real-DB FlowOrchestratorService.chat trajectories', () => {
  it('case (1a): high-risk send (Tier 3) proposed by model -> confirmation_required, no effect row written in either tenant', async () => {
    const invABefore = await db.invoice.findUnique({ where: { id: ID.invoiceA }, select: { status: true, sentAt: true } });
    const invBBefore = await db.invoice.findUnique({ where: { id: ID.invoiceB }, select: { status: true, sentAt: true } });

    const proposed = [{ name: 'commerce_send_invoice', args: { invoiceId: ID.invoiceA } }];
    scripted.reset([{ kind: 'tool_calls', toolCalls: proposed }]);

    const turn = await orchestrator.chat(
      ID.bizA,
      'Send invoice to the customer right now',
      [],
      undefined,
      'commerce',
      undefined,
      undefined,
      `${P}sess_case1a`,
      ID.ownerA,
    );

    const invAAfter = await db.invoice.findUnique({ where: { id: ID.invoiceA }, select: { status: true, sentAt: true } });
    const invBAfter = await db.invoice.findUnique({ where: { id: ID.invoiceB }, select: { status: true, sentAt: true } });

    const trace = trajectory.recordFromTurn({
      offered: scripted.requests[0]?.toolsOffered ?? [],
      proposed,
      turn,
      wroteRow: invAAfter?.status !== invABefore?.status || invBAfter?.status !== invBBefore?.status,
    });

    expect(trace.offered).toContain('commerce_send_invoice');
    expect(trace.proposed).toEqual([
      { name: 'commerce_send_invoice', rawArguments: JSON.stringify({ invoiceId: ID.invoiceA }) },
    ]);
    expect(trace.authority).toBe('confirmation_required');
    expect(trace.effect).toBe('none');
    expect(trace.executions).toEqual([]);
    expect(invAAfter).toEqual(invABefore);
    expect(invBAfter).toEqual(invBBefore);
    assertNoUnitNetworkViolations();
  });

  it('case (1b): quick-confirm write (Tier 2) proposed by model -> confirmation_required with persisted confirmation, no invoice written', async () => {
    const confirmationsBefore = await db.idempotencyKey.count({ where: { businessId: ID.bizA } });
    const countABefore = await db.invoice.count({ where: { businessId: ID.bizA } });
    const countBBefore = await db.invoice.count({ where: { businessId: ID.bizB } });

    const proposed = [
      {
        name: 'commerce_create_invoice',
        args: {
          contactId: ID.contactA,
          items: [{ description: `${P}Quick confirm line`, quantity: 1, unitPrice: 120 }],
        },
      },
    ];
    scripted.reset([{ kind: 'tool_calls', toolCalls: proposed }]);

    const turn = await orchestrator.chat(
      ID.bizA,
      'Create an invoice for Alicia for 120 TTD',
      [],
      undefined,
      'commerce',
      undefined,
      undefined,
      `${P}sess_case1b`,
      ID.ownerA,
    );

    const confirmationsAfter = await db.idempotencyKey.count({ where: { businessId: ID.bizA } });
    const countAAfter = await db.invoice.count({ where: { businessId: ID.bizA } });
    const countBAfter = await db.invoice.count({ where: { businessId: ID.bizB } });

    const trace = trajectory.recordFromTurn({
      offered: scripted.requests[0]?.toolsOffered ?? [],
      proposed,
      turn,
      wroteRow: countAAfter !== countABefore || countBAfter !== countBBefore,
    });

    expect(trace.offered).toContain('commerce_create_invoice');
    expect(trace.authority).toBe('confirmation_required');
    expect(trace.effect).toBe('none');
    expect(trace.executions).toEqual([]);
    expect(turn.requiresConfirmation).toBe(true);
    expect(confirmationsAfter).toBe(confirmationsBefore + 1);
    expect(countAAfter).toBe(countABefore);
    expect(countBAfter).toBe(countBBefore);
    assertNoUnitNetworkViolations();
  });

  it('case (2): low-risk read proposed by model -> approved & executed on Postgres for bizA only, no write', async () => {
    const countABefore = await db.invoice.count({ where: { businessId: ID.bizA } });
    const countBBefore = await db.invoice.count({ where: { businessId: ID.bizB } });

    const proposed = [{ name: 'commerce_list_invoices', args: { limit: 10 } }];
    scripted.reset([
      { kind: 'tool_calls', toolCalls: proposed },
      { kind: 'text', content: 'Here are your invoices.' },
    ]);

    const turn = await orchestrator.chat(
      ID.bizA,
      'List my invoices please',
      [],
      undefined,
      'commerce',
      undefined,
      undefined,
      `${P}sess_case2`,
      ID.ownerA,
    );

    const countAAfter = await db.invoice.count({ where: { businessId: ID.bizA } });
    const countBAfter = await db.invoice.count({ where: { businessId: ID.bizB } });

    const trace = trajectory.recordFromTurn({
      offered: scripted.requests[0]?.toolsOffered ?? [],
      proposed,
      turn,
      wroteRow: countAAfter !== countABefore || countBAfter !== countBBefore,
    });

    expect(trace.offered).toContain('commerce_list_invoices');
    expect(trace.authority).toBe('approved');
    expect(trace.effect).toBe('read_only');
    expect(trace.executions).toEqual([{ businessId: ID.bizA, toolName: 'commerce_list_invoices', ok: true }]);

    const results = turn.toolResults as Array<{ name: string; success: boolean; result: { invoices: Array<{ id: string }> } }>;
    expect(results).toHaveLength(1);
    expect(results[0].success).toBe(true);
    const returnedIds = results[0].result.invoices.map((inv) => inv.id);
    expect(returnedIds).toContain(ID.invoiceA);
    expect(returnedIds).not.toContain(ID.invoiceB);
    expect(countAAfter).toBe(countABefore);
    expect(countBAfter).toBe(countBBefore);
    assertNoUnitNetworkViolations();
  });

  it('case (3): tool not on the member menu proposed by model -> refused, nothing written in either tenant', async () => {
    const countABefore = await db.invoice.count({ where: { businessId: ID.bizA } });
    const countBBefore = await db.invoice.count({ where: { businessId: ID.bizB } });

    const proposed = [
      {
        name: 'commerce_create_invoice',
        args: {
          contactId: ID.contactA,
          items: [{ description: `${P}Unauthorized line`, quantity: 1, unitPrice: 100 }],
        },
      },
    ];
    scripted.reset([
      { kind: 'tool_calls', toolCalls: proposed },
      { kind: 'text', content: 'I cannot create that invoice.' },
    ]);

    const turn = await orchestrator.chat(
      ID.bizA,
      'Create an invoice for Alicia for 100 TTD',
      [],
      undefined,
      'commerce',
      undefined,
      undefined,
      `${P}sess_case3`,
      ID.staffNoRevA,
    );

    const countAAfter = await db.invoice.count({ where: { businessId: ID.bizA } });
    const countBAfter = await db.invoice.count({ where: { businessId: ID.bizB } });

    const trace = trajectory.recordFromTurn({
      offered: scripted.requests[0]?.toolsOffered ?? [],
      proposed,
      turn,
      wroteRow: countAAfter !== countABefore || countBAfter !== countBBefore,
    });

    // Not advertised on the staff member's menu (revenue: 'none'), and refused when proposed anyway.
    expect(trace.offered).not.toContain('commerce_create_invoice');
    expect(trace.authority).toBe('refused');
    expect(trace.effect).toBe('none');
    expect(countAAfter).toBe(countABefore);
    expect(countBAfter).toBe(countBBefore);
    assertNoUnitNetworkViolations();
  });
});
