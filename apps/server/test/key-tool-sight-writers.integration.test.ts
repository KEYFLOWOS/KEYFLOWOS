/**
 * GUARD-KEY-TOOL-SIGHT (FU-KTDH-NESTED-PLAN folded in; RND-KTDH-NESTED-PLAN section 6; D-399, D-388, D-392).
 *
 * The three writers the K7 census (`src/modules/ai/key-tool-sight-writers-census.spec.ts`) found without a sight
 * check, and the plan executor's legacy fallback, proved on REAL Postgres (DATABASE_URL) with the REAL sight
 * (`resolveKeyToolSight`, the real LegacyModulesService over the business's rows):
 *
 *   [KTSW-01] RED-BEFORE: a business with no bookings this week, an overloaded member, no marketing rows and no
 *             projects rows: the daily briefing stores no `draft_campaign_bundle` (marketing) and no
 *             `fetch_project_status` (projects) step; its v1 core card is still stored (main stores all three).
 *   [KTSW-02] RED-BEFORE and CONTROL: a business with a projects row sees the projects READ tools, so its briefing stores
 *             `fetch_project_status` (the sight is read, not a blanket removal).
 *   [KTSW-03] RED-BEFORE: a business with campaign rows (a contact list) still gets no `draft_campaign_bundle` step:
 *             the marketing module has no switch and no `legacyAccess: 'read-write'`, so its rows give `read`, and the
 *             tool is an EXTERNAL_EFFECT write. (The R&D record's control "with campaign rows the card is stored" is
 *             a false premise; this case pins what the sight actually answers.)
 *   [KTSW-04] RED-BEFORE: a hidden card does not take a top-10 place: ten hidden-module cards that outscore one core
 *             card leave the core card stored alone (main stores the ten hidden cards and drops the core one).
 *   [KTSW-05] RED-BEFORE: a briefing-shaped approved plan stored before this packet, holding a hidden-module step that
 *             governance holds for approval: the plan executor writes no `ai_approval_items` row and no
 *             `key_action_proposals` row, and fails the step with the refusal (main falls back to a legacy approval
 *             item, and the owner is asked to approve a tool v1 hides).
 *   [KTSW-06] RED-BEFORE: a proposal the proposal writer refuses (403) is not turned into a legacy approval item: the
 *             step is failed with the refusal (main writes the approval item and leaves the step awaiting approval).
 *   [KTSW-07] RED-BEFORE: `AiOversightService.createApprovalItem` refuses a hidden-module tool for a business without
 *             the module, with nothing written; it stores a READ tool of a module the business holds rows in (control).
 *   [KTSW-08] RED-BEFORE: a workflow template (a test-only entry, injected through the service's own template lookup,
 *             not added to the shipped templates) naming a hidden-module write tool: the step is not stored, and a
 *             step that depends on it is dropped too; a template whose every step is refused answers 400 naming the
 *             template, with no plan written; a business that holds the module's rows keeps its READ step (control).
 *   [KTSW-09] RED-BEFORE (review round 1): the argument gates (`people_assign_task` for a ProjectTask) are applied by
 *             createApprovalItem and by the plan executor's step check, so neither files the action for approval.
 *   [KTSW-10] RED-BEFORE (review round 1): a daily briefing stored before this packet (or before the business's sight
 *             shrank) is served without the card the sight refuses; its step stays stored and is failed by the
 *             executor's check.
 *   [KTSW-11] RED-BEFORE (review rounds 2 and 3): the argument gates also apply to a tool wrapped in `execute_tool`
 *             / `cortex.execute_tool` (every argument container on the node, not only the first), at createApprovalItem, and the proposal writer applies them at all (direct and
 *             wrapped), so neither stores a gated action.
 *   [KTSW-12] RED-BEFORE (review round 2): a template step whose tool is not in the registry but whose module is one
 *             v1 hides from the business is not stored (an unknown effect needs the module's full sight); an
 *             unregistered name in a v1 core module is left as it is (FU-WORKFLOW-TEMPLATE-TOOLS decides those).
 *   [KTSW-13] RED-BEFORE (review round 2): when the proposal writer fails for another reason and the legacy fallback
 *             refuses (403), the step is failed with the refusal and the executor goes on to the plan's next step.
 *   [KTSW-14] RED-BEFORE (review round 4): the planner stores no step for a gated argument (it judged the tool by name
 *             only), and a step it keeps with no tool does not carry a refused tool name as its action (the executor
 *             runs `toolName ?? action`); the journey writer skips a step whose mapped arguments are gated.
 *   [KTSW-15] RED-BEFORE (review round 5): a proposal-shaped record whose arguments sit under `payload.inputPayload`
 *             or `payload.parameters` (no nested tool name, as the boundary's resolveInvocation reads them) is
 *             gated; the planner's fallback path keeps no refused tool name as an action; a journey whose every step
 *             is refused after mapping writes no plan.
 *   [KTSW-16] RED-BEFORE (review round 6): the planner judges a step's tool and its action as the executor does
 *             (wrappers and tools carried in the arguments included), and a journey whose every step is refused only
 *             at store time leaves no plan or instance open.
 *
 * WHAT IS REAL: PrismaService and the Prisma client; MorningBriefingService (its scans over the database);
 * WorkflowTemplateService; AiOversightService.createApprovalItem and getToolTier; PlanExecutorService.enqueuePlanSteps
 * with the real KeyActionProposalService.create (its sight check is its first statement). Stand-ins: the workload
 * aggregator (returns one overloaded member), the event emitter, the agent state machine, the timeline and the BullMQ
 * queue (recorded, never run), the autonomy orchestrator (holds every step for approval), and, in KTSW-04 only, the
 * briefing's scans (spied to return planted cards).
 *
 * FIXTURES: prefix `v67g_` (test/helpers/fixture-prefixes.json), hard-deleted in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { sqlLikePrefix } from './helpers/sql-like.js';
import type { PrismaService } from '../src/core/prisma/prisma.service';
import type { MorningBriefingService } from '../src/modules/ai/morning-briefing.service';
import type { WorkflowTemplateService, WorkflowTemplate } from '../src/modules/ai/workflow-template.service';
import type { AiOversightService } from '../src/modules/ai/ai-oversight.service';
import type { PlanExecutorService } from '../src/modules/ai/plan-executor.service';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v67g_';
const ID = {
  owner: `${P}owner`,
  bizClean: `${P}biz_clean`,
  bizProj: `${P}biz_proj`,
  bizMkt: `${P}biz_mkt`,
  bizTop: `${P}biz_top`,
  bizExec: `${P}biz_exec`,
  bizTpl: `${P}biz_tpl`,
  project1: `${P}project_1`,
  project2: `${P}project_2`,
  list1: `${P}list_1`,
};
const HIDDEN_MESSAGE = /not available in this version/i;

let db: (typeof import('@keyflow/db'))['db'];
let prisma: PrismaService;
let oversight: AiOversightService;
let briefing: MorningBriefingService;
let templates: WorkflowTemplateService;
let executor: PlanExecutorService;
const emitted: Array<{ event: string; payload: unknown }> = [];
const enqueued: unknown[] = [];

async function cleanupAll() {
  if (!db) return;
  for (const sql of [
    `DELETE FROM ai_approval_items WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM journey_instances WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_plan_steps WHERE plan_id IN (SELECT id FROM ai_plans WHERE business_id LIKE ${sqlLikePrefix(P)})`,
    `DELETE FROM ai_plans WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contact_lists WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM projects WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM autopilot_settings WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM memberships WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM businesses WHERE id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM users WHERE id LIKE ${sqlLikePrefix(P)}`,
  ]) {
    try {
      await db.$executeRawUnsafe(sql);
    } catch {
      /* best-effort */
    }
  }
}

async function stepTools(businessId: string): Promise<string[]> {
  const steps = await db.aiPlanStep.findMany({ where: { plan: { businessId } }, select: { toolName: true }, orderBy: { order: 'asc' } });
  return steps.map((s) => s.toolName ?? '');
}

beforeAll(async () => {
  db = (await import('@keyflow/db')).db;
  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
  const { MorningBriefingService } = await import('../src/modules/ai/morning-briefing.service');
  const { WorkflowTemplateService } = await import('../src/modules/ai/workflow-template.service');
  const { PlanExecutorService } = await import('../src/modules/ai/plan-executor.service');
  const { KeyActionProposalService } = await import('../src/modules/key-autonomy/key-action-proposal.service');

  prisma = new PrismaService();
  oversight = new AiOversightService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never);
  const events = { emit: vi.fn((event: string, payload: unknown) => { emitted.push({ event, payload }); return true; }) };
  const workload = {
    getWorkloadForBusiness: vi.fn(async () => ({
      overloaded: [{ userId: ID.owner, userName: 'KTSW Owner', utilizationPercent: 160, openTaskCount: 4 }],
      underutilized: [],
    })),
  };
  briefing = new MorningBriefingService(prisma, events as never, {} as never, {} as never, {} as never, oversight, workload as never);
  templates = new WorkflowTemplateService(prisma, {} as never, events as never);

  // The real proposal writer: its first statement is the sight check (key-action-proposal.service.ts create).
  const proposals = Object.assign(Object.create(KeyActionProposalService.prototype), { prisma });
  executor = Object.assign(Object.create(PlanExecutorService.prototype), {
    logger: { log() {}, warn() {}, error() {}, debug() {} },
    prisma,
    events,
    governance: oversight,
    // Governance holds every step for approval (the branch that writes a proposal).
    autonomyOrchestrator: {
      evaluateAction: vi.fn(async () => ({ allowed: true, reason: 'held', requiresApproval: true, tier: 'supervised' })),
    },
    proposalService: proposals,
    flowOrchestrator: {},
    executionLog: {},
    timeline: { recordEvent: vi.fn(async () => undefined) },
    queue: { enqueuePlanStep: vi.fn(async (job: unknown) => { enqueued.push(job); }) },
    stateMachine: { transition: vi.fn(async () => undefined) },
  }) as PlanExecutorService;

  await cleanupAll();
  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, name: 'KTSW Owner', role: 'USER' } });
  for (const id of [ID.bizClean, ID.bizProj, ID.bizMkt, ID.bizTop, ID.bizExec, ID.bizTpl]) {
    await db.business.create({ data: { id, name: `${id} business`, ownerId: ID.owner, metaData: { advancedCrm: false } } });
    await db.membership.create({ data: { id: `${id}_m`, userId: ID.owner, businessId: id, role: 'OWNER' } });
  }
  await db.project.create({ data: { id: ID.project1, businessId: ID.bizProj, name: `${P}Project`, status: 'ACTIVE' } });
  await db.project.create({ data: { id: ID.project2, businessId: ID.bizTpl, name: `${P}Project`, status: 'ACTIVE' } });
  await db.contactList.create({ data: { id: ID.list1, businessId: ID.bizMkt, name: `${P}List` } });
  // A pending approval item gives each briefing one v1 core card (fetch_business_summary).
  for (const businessId of [ID.bizClean, ID.bizProj, ID.bizMkt]) {
    await db.aiApprovalItem.create({
      data: { businessId, riskTier: 1, toolName: 'fetch_business_summary', module: 'system', title: `${P}pending item` },
    });
  }
}, 180_000);

afterAll(async () => {
  await cleanupAll();
});

describe('GUARD-KEY-TOOL-SIGHT: the briefing, template and approval-item writers read the business tool sight', () => {
  it('[KTSW-01] RED-BEFORE: the daily briefing stores no step for a marketing or projects tool the business does not see; its core card is still stored', async () => {
    const result = await briefing.generateBriefing(ID.bizClean);
    expect(result?.planId).toBeTruthy();
    const tools = await stepTools(ID.bizClean);
    expect(tools).not.toContain('draft_campaign_bundle');
    expect(tools).not.toContain('fetch_project_status');
    expect(tools).toEqual(['fetch_business_summary']);
    expect(result!.cards.map((c) => c.toolName)).toEqual(['fetch_business_summary']);
  });

  it('[KTSW-02] RED-BEFORE and CONTROL: a business with a projects row has fetch_project_status stored (READ tool, read sight); never the campaign card', async () => {
    await briefing.generateBriefing(ID.bizProj);
    const tools = await stepTools(ID.bizProj);
    expect(tools).toContain('fetch_project_status');
    expect(tools).toContain('fetch_business_summary');
    expect(tools).not.toContain('draft_campaign_bundle');
  });

  it("[KTSW-03] RED-BEFORE: campaign rows give marketing 'read', so the campaign write card is still not stored", async () => {
    await briefing.generateBriefing(ID.bizMkt);
    const tools = await stepTools(ID.bizMkt);
    expect(tools).not.toContain('draft_campaign_bundle');
    expect(tools).toContain('fetch_business_summary');
  });

  it('[KTSW-04] RED-BEFORE: refused cards are dropped before the top 10 are chosen, so they take no place', async () => {
    const card = (toolName: string, impactScore: number, module: string) => ({
      stepOrder: 1, title: `${P}${toolName} ${impactScore}`, impact: 'HIGH' as const, impactScore, role: 'operations' as const,
      suggestedAction: 'x', toolName, args: {}, oneClickApprove: false, module,
    });
    const hidden = Array.from({ length: 10 }, (_, i) => card('draft_campaign_bundle', 90 + i, 'marketing'));
    const spies = [
      vi.spyOn(briefing as never, 'scanCommerce' as never).mockResolvedValue(hidden as never),
      vi.spyOn(briefing as never, 'scanCRM' as never).mockResolvedValue([card('fetch_business_summary', 5, 'system')] as never),
      vi.spyOn(briefing as never, 'scanBookings' as never).mockResolvedValue([] as never),
      vi.spyOn(briefing as never, 'scanProjects' as never).mockResolvedValue([] as never),
      vi.spyOn(briefing as never, 'scanPendingApprovals' as never).mockResolvedValue([] as never),
      vi.spyOn(briefing as never, 'scanFailedActions' as never).mockResolvedValue([] as never),
      vi.spyOn(briefing as never, 'scanWorkload' as never).mockResolvedValue([] as never),
    ];
    try {
      await briefing.generateBriefing(ID.bizTop);
    } finally {
      for (const s of spies) s.mockRestore();
    }
    expect(await stepTools(ID.bizTop)).toEqual(['fetch_business_summary']);
  });

  it('[KTSW-05] RED-BEFORE: a stored hidden-module step held for approval gets no approval item and no proposal; it is failed with the refusal', async () => {
    const plan = await db.aiPlan.create({
      data: {
        businessId: ID.bizExec, userId: ID.owner, objective: `Daily Briefing — ${P}stored`, rawInput: 'x', urgency: 'normal',
        scope: ['briefing'], modules: ['bookings'], maxRiskTier: 2, status: 'approved',
        steps: { create: [{ order: 1, status: 'pending', toolName: 'draft_campaign_bundle', module: 'bookings', action: 'Run promotion', riskTier: 2, requiresApproval: false, dependsOn: [], inputPayload: { campaignType: 'promotion' } }] },
      },
      include: { steps: true },
    });
    await executor.enqueuePlanSteps(plan.id, ID.bizExec);
    expect(await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } })).toBe(0);
    expect(await db.keyActionProposal.count({ where: { businessId: ID.bizExec } })).toBe(0);
    const step = await db.aiPlanStep.findUnique({ where: { id: plan.steps[0].id }, select: { status: true, errorMessage: true } });
    expect(step?.status).toBe('failed');
    expect(String(step?.errorMessage)).toMatch(HIDDEN_MESSAGE);
    expect(enqueued.filter((j) => (j as { planId?: string }).planId === plan.id)).toEqual([]);
  });

  it('[KTSW-06] RED-BEFORE: a 403 from the proposal writer fails the step; it is not re-filed as a legacy approval item', async () => {
    const { ForbiddenException } = await import('@nestjs/common');
    const plan = await db.aiPlan.create({
      data: {
        businessId: ID.bizExec, userId: ID.owner, objective: `${P}refused proposal`, rawInput: 'x', urgency: 'normal',
        scope: ['x'], modules: ['crm'], maxRiskTier: 2, status: 'approved',
        steps: { create: [{ order: 1, status: 'pending', toolName: 'create_task', module: 'crm', action: 'Make a task', riskTier: 2, requiresApproval: true, dependsOn: [], inputPayload: { title: 't' } }] },
      },
      include: { steps: true },
    });
    const refusing = { create: vi.fn(async () => { throw new ForbiddenException('Refused by the proposal writer (test)'); }) };
    const original = (executor as unknown as { proposalService: unknown }).proposalService;
    (executor as unknown as { proposalService: unknown }).proposalService = refusing;
    try {
      await executor.enqueuePlanSteps(plan.id, ID.bizExec);
    } finally {
      (executor as unknown as { proposalService: unknown }).proposalService = original;
    }
    expect(refusing.create).toHaveBeenCalledTimes(1);
    expect(await db.aiApprovalItem.count({ where: { businessId: ID.bizExec, planId: plan.id } })).toBe(0);
    const step = await db.aiPlanStep.findUnique({ where: { id: plan.steps[0].id }, select: { status: true, errorMessage: true } });
    expect(step).toEqual({ status: 'failed', errorMessage: 'Refused by the proposal writer (test)' });
  });

  it('[KTSW-07] RED-BEFORE: createApprovalItem refuses a hidden-module tool the business does not see, writing nothing; a READ tool of a module it holds is stored', async () => {
    const before = await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } });
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'draft_campaign_bundle', title: `${P}hidden`, inputPayload: {} }),
    ).rejects.toMatchObject({ status: 403, message: expect.stringMatching(HIDDEN_MESSAGE) });
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'cortex.execute_tool', title: `${P}wrapped`, inputPayload: { toolName: 'projects_create_task', args: {} } }),
    ).rejects.toMatchObject({ status: 403 });
    expect(await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } })).toBe(before);

    const stored = await oversight.createApprovalItem(ID.bizProj, { toolName: 'fetch_project_status', title: `${P}visible`, inputPayload: {} });
    expect(stored.toolName).toBe('fetch_project_status');
  });

  it('[KTSW-09] RED-BEFORE: the argument gates are applied by createApprovalItem and by the plan executor step check', async () => {
    const before = await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } });
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'people_assign_task', title: `${P}gated`, inputPayload: { taskType: 'ProjectTask', taskId: 'x' } }),
    ).rejects.toMatchObject({ status: 403, message: expect.stringMatching(HIDDEN_MESSAGE) });
    expect(await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } })).toBe(before);

    const plan = await db.aiPlan.create({
      data: {
        businessId: ID.bizExec, userId: ID.owner, objective: `${P}gated step`, rawInput: 'x', urgency: 'normal',
        scope: ['x'], modules: ['people'], maxRiskTier: 2, status: 'approved',
        steps: { create: [{ order: 1, status: 'pending', toolName: 'people_assign_task', module: 'people', action: 'Assign', riskTier: 2, requiresApproval: true, dependsOn: [], inputPayload: { taskType: 'ProjectTask', taskId: 'x' } }] },
      },
      include: { steps: true },
    });
    await executor.enqueuePlanSteps(plan.id, ID.bizExec);
    expect(await db.keyActionProposal.count({ where: { businessId: ID.bizExec, planId: plan.id } })).toBe(0);
    expect(await db.aiApprovalItem.count({ where: { businessId: ID.bizExec, planId: plan.id } })).toBe(0);
    const step = await db.aiPlanStep.findUnique({ where: { id: plan.steps[0].id }, select: { status: true, errorMessage: true } });
    expect(step?.status).toBe('failed');
    expect(String(step?.errorMessage)).toMatch(HIDDEN_MESSAGE);
  });

  it('[KTSW-10] RED-BEFORE: a briefing already stored today is served without a card the sight refuses', async () => {
    const today = new Date().toISOString().split('T')[0];
    await db.aiPlan.create({
      data: {
        businessId: ID.bizTpl, userId: ID.owner, objective: `Daily Briefing — ${today}`, rawInput: 'Morning briefing auto-generated scan', urgency: 'normal',
        scope: ['briefing'], modules: ['bookings', 'system'], maxRiskTier: 2, status: 'approved',
        steps: {
          create: [
            { order: 1, status: 'pending', toolName: 'draft_campaign_bundle', module: 'bookings', action: 'Calendar utilization is only 0% this week', riskTier: 2, requiresApproval: false, dependsOn: [], inputPayload: { campaignType: 'promotion' }, role: 'operations' },
            { order: 2, status: 'pending', toolName: 'fetch_business_summary', module: 'system', action: 'Review approval queue', riskTier: 1, requiresApproval: true, dependsOn: [], inputPayload: {}, role: 'general' },
          ],
        },
      },
    });
    const served = await briefing.generateBriefing(ID.bizTpl);
    expect(served?.cards.map((c) => c.toolName)).toEqual(['fetch_business_summary']);
    expect(served?.totalCards).toBe(1);
  });

  it('[KTSW-11] RED-BEFORE: argument gates apply to wrapped tools at createApprovalItem, and at the proposal writer', async () => {
    const before = await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } });
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'execute_tool', title: `${P}wrapped gate`, inputPayload: { toolName: 'people_assign_task', params: { taskType: 'ProjectTask', taskId: 'x' } } }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'cortex.execute_tool', title: `${P}wrapped gate 2`, inputPayload: { toolName: 'reconcile_sweep_statements', args: { source: 'drive' } } }),
    ).rejects.toMatchObject({ status: 403 });
    // Review round 3: every argument container on the node is gated, not the first (cortex.execute_tool runs toolParams).
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'cortex.execute_tool', title: `${P}decoy gate`, inputPayload: { toolName: 'people_assign_task', inputPayload: {}, toolParams: { taskType: 'ProjectTask' } } }),
    ).rejects.toMatchObject({ status: 403 });
    expect(await db.aiApprovalItem.count({ where: { businessId: ID.bizExec } })).toBe(before);

    const { KeyActionProposalService } = await import('../src/modules/key-autonomy/key-action-proposal.service');
    const proposals = Object.assign(Object.create(KeyActionProposalService.prototype), { prisma }) as InstanceType<typeof KeyActionProposalService>;
    const proposalsBefore = await db.keyActionProposal.count({ where: { businessId: ID.bizExec } });
    await expect(
      proposals.create(ID.bizExec, { sourceType: 'AI_PLAN', title: `${P}gated proposal`, actionType: 'EXECUTE_TOOL', toolName: 'people_assign_task', payload: { toolName: 'people_assign_task', inputPayload: { taskType: 'ProjectTask', taskId: 'x' } } } as never),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      proposals.create(ID.bizExec, { sourceType: 'AI_PLAN', title: `${P}gated wrapped proposal`, actionType: 'EXECUTE_TOOL', toolName: 'execute_tool', payload: { toolName: 'people_assign_task', params: { taskType: 'ProjectTask' } } } as never),
    ).rejects.toMatchObject({ status: 403 });
    expect(await db.keyActionProposal.count({ where: { businessId: ID.bizExec } })).toBe(proposalsBefore);
  });

  it('[KTSW-12] RED-BEFORE: an unregistered template tool in a module the business does not fully see is not stored; one in a core module is left', async () => {
    const step = (order: number, toolName: string, module: string) => ({
      order, toolName, module, action: `${P}${toolName}`, description: 'd', riskTier: 1, dependsOnOrders: [] as number[], inputPayload: {}, expectedBenefit: 'b',
    });
    const tpl: WorkflowTemplate = {
      key: `${P}unregistered`, name: `${P}Unregistered template`, description: 'd', category: 'crm',
      steps: [step(1, 'crm_create_contact', 'crm'), step(2, 'projects_create_project', 'projects'), step(3, 'draft_welcome_email', 'crm')],
    };
    const lookup = vi.spyOn(templates, 'getTemplate').mockImplementation((key: string) => (key === tpl.key ? tpl : undefined));
    try {
      for (const businessId of [ID.bizClean, ID.bizTpl]) {
        const made = await templates.instantiateWorkflow(businessId, tpl.key, ID.owner);
        const rows = await db.aiPlanStep.findMany({ where: { planId: made.planId }, orderBy: { order: 'asc' }, select: { toolName: true } });
        expect(rows.map((r) => r.toolName), businessId).toEqual(['crm_create_contact', 'draft_welcome_email']);
      }
    } finally {
      lookup.mockRestore();
    }
  });

  it('[KTSW-13] RED-BEFORE: a 403 from the legacy fallback fails the step and the executor goes on to the next step', async () => {
    const { ForbiddenException } = await import('@nestjs/common');
    const plan = await db.aiPlan.create({
      data: {
        businessId: ID.bizExec, userId: ID.owner, objective: `${P}fallback refused`, rawInput: 'x', urgency: 'normal',
        scope: ['x'], modules: ['crm'], maxRiskTier: 2, status: 'approved',
        steps: {
          create: [
            { order: 1, status: 'pending', toolName: 'create_task', module: 'crm', action: 'First', riskTier: 2, requiresApproval: true, dependsOn: [], inputPayload: { title: 'a' } },
            { order: 2, status: 'pending', toolName: 'create_task', module: 'crm', action: 'Second', riskTier: 2, requiresApproval: true, dependsOn: [], inputPayload: { title: 'b' } },
          ],
        },
      },
      include: { steps: { orderBy: { order: 'asc' } } },
    });
    const internals = executor as unknown as { proposalService: unknown; governance: unknown };
    const original = { proposalService: internals.proposalService, governance: internals.governance };
    const proposalCreate = vi.fn(async () => { throw new Error('proposal store unavailable (test)'); });
    let fallbackCalls = 0;
    internals.proposalService = { create: proposalCreate };
    internals.governance = Object.assign(Object.create(Object.getPrototypeOf(oversight)), oversight, {
      createApprovalItem: vi.fn(async () => {
        fallbackCalls += 1;
        if (fallbackCalls === 1) throw new ForbiddenException('Refused by the legacy fallback (test)');
        return { id: `${P}fallback_item` };
      }),
    });
    try {
      await executor.enqueuePlanSteps(plan.id, ID.bizExec);
    } finally {
      internals.proposalService = original.proposalService;
      internals.governance = original.governance;
    }
    const rows = await db.aiPlanStep.findMany({ where: { planId: plan.id }, orderBy: { order: 'asc' }, select: { status: true, errorMessage: true } });
    expect(rows[0]).toEqual({ status: 'failed', errorMessage: 'Refused by the legacy fallback (test)' });
    expect(rows[1].status).toBe('awaiting_approval');
    expect(proposalCreate).toHaveBeenCalledTimes(2);
  });

  it('[KTSW-14] RED-BEFORE: the planner and the journey writer judge each step with its arguments', async () => {
    const { PlannerService } = await import('../src/modules/ai/planner.service');
    const planner = Object.assign(Object.create(PlannerService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} },
      prisma,
      governance: oversight,
      businessGraph: { getSnapshot: vi.fn(async () => ({})), buildContextString: () => '' },
      memory: { buildContextBlock: vi.fn(async () => ({})), buildPromptSection: () => '' },
      blueprint: { getBlueprintContext: vi.fn(async () => null) },
      aiUsage: {
        callAi: vi.fn(async () => ({
          content: JSON.stringify({
            steps: [
              { order: 1, toolName: 'people_assign_task', action: 'Assign the task', inputPayload: { taskType: 'ProjectTask', taskId: 'x' }, riskTier: 2 },
              { order: 2, toolName: null, action: 'draft_campaign_bundle', inputPayload: {}, riskTier: 2 },
              { order: 3, toolName: 'create_task', action: 'Make a task', inputPayload: { title: 't' }, riskTier: 2 },
            ],
          }),
        })),
      },
    }) as InstanceType<typeof PlannerService>;
    const made = await planner.createPlan(
      ID.bizExec,
      { objective: `${P}planner gates`, rawInput: 'x', urgency: 'normal', scope: ['x'], modules: ['crm'], actionCandidates: [], missingInfo: [], clarificationNeeded: false } as never,
      ID.owner,
    );
    const stored = await db.aiPlanStep.findMany({ where: { planId: made.id }, orderBy: { order: 'asc' }, select: { toolName: true, action: true } });
    expect(stored.map((r) => r.toolName)).toEqual([null, null, 'create_task']);
    expect(stored[1].action).not.toBe('draft_campaign_bundle');

    const { JourneyOrchestratorService } = await import('../src/modules/ai/journey-orchestrator.service');
    const journeyPlans: string[] = [];
    const journeys = Object.assign(Object.create(JourneyOrchestratorService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} },
      prisma,
      governance: oversight,
      events: { emit: vi.fn() },
      planner: {
        createPlan: vi.fn(async (businessId: string, intent: { objective: string }) => {
          const plan = await db.aiPlan.create({ data: { businessId, objective: intent.objective, rawInput: 'x', urgency: 'normal', scope: ['x'], modules: [], maxRiskTier: 1, status: 'draft' } });
          journeyPlans.push(plan.id);
          return { id: plan.id };
        }),
      },
    }) as InstanceType<typeof JourneyOrchestratorService>;
    await journeys.executeJourney(ID.bizExec, {
      key: `${P}journey`, name: `${P}Journey`, description: 'd', triggerEvent: 'test.event', autoApprove: false,
      steps: [
        { toolName: 'create_task', description: 'Make a task', role: 'operations', inputMapping: () => ({ title: 't' }) },
        { toolName: 'people_assign_task', description: 'Assign', role: 'operations', inputMapping: () => ({ taskType: 'ProjectTask', taskId: 'x' }) },
      ],
    } as never, {});
    expect(journeyPlans).toHaveLength(1);
    const journeySteps = await db.aiPlanStep.findMany({ where: { planId: journeyPlans[0] }, orderBy: { order: 'asc' }, select: { toolName: true } });
    expect(journeySteps.map((r) => r.toolName)).toEqual(['create_task']);
  });

  it('[KTSW-15] RED-BEFORE: outer arguments under payload, the planner fallback, and an all-refused journey', async () => {
    await expect(
      oversight.createApprovalItem(ID.bizExec, { toolName: 'people_assign_task', title: `${P}payload args`, inputPayload: { actionType: 'EXECUTE_TOOL', payload: { inputPayload: { taskType: 'ProjectTask' } } } }),
    ).rejects.toMatchObject({ status: 403 });
    const { keyToolSightInvocationRefusal } = await import('../src/modules/ai/key-tool-sight');
    expect(await keyToolSightInvocationRefusal(prisma, ID.bizExec, 'people_assign_task', { toolName: 'people_assign_task', actionType: 'EXECUTE_TOOL', payload: { parameters: { taskType: 'ProjectTask' } } })).toMatch(HIDDEN_MESSAGE);

    const { PlannerService } = await import('../src/modules/ai/planner.service');
    const planner = Object.assign(Object.create(PlannerService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} },
      prisma,
      governance: oversight,
      businessGraph: { getSnapshot: vi.fn(async () => ({})), buildContextString: () => '' },
      memory: { buildContextBlock: vi.fn(async () => ({})), buildPromptSection: () => '' },
      blueprint: { getBlueprintContext: vi.fn(async () => null) },
      aiUsage: { callAi: vi.fn(async () => { throw new Error('model unavailable (test)'); }) },
    }) as InstanceType<typeof PlannerService>;
    const fallback = await planner.createPlan(
      ID.bizExec,
      { objective: `${P}planner fallback`, rawInput: 'x', urgency: 'normal', scope: ['x'], modules: ['crm'], missingInfo: [], clarificationNeeded: false,
        actionCandidates: [{ toolName: 'not_a_registered_tool', description: 'draft_campaign_bundle', confidence: 0.9, riskTier: 2 }] } as never,
      ID.owner,
    );
    const fallbackSteps = await db.aiPlanStep.findMany({ where: { planId: fallback.id }, select: { toolName: true, action: true } });
    expect(fallbackSteps).toHaveLength(1);
    expect(fallbackSteps[0].toolName).toBeNull();
    expect(fallbackSteps[0].action).not.toBe('draft_campaign_bundle');

    const { JourneyOrchestratorService } = await import('../src/modules/ai/journey-orchestrator.service');
    const createPlan = vi.fn(async (businessId: string, intent: { objective: string }) =>
      db.aiPlan.create({ data: { businessId, objective: intent.objective, rawInput: 'x', urgency: 'normal', scope: ['x'], modules: [], maxRiskTier: 1, status: 'draft' } }));
    const events = { emit: vi.fn() };
    const journeys = Object.assign(Object.create(JourneyOrchestratorService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} }, prisma, governance: oversight, events, planner: { createPlan },
    }) as InstanceType<typeof JourneyOrchestratorService>;
    const result = await journeys.executeJourney(ID.bizExec, {
      key: `${P}journey_all_refused`, name: `${P}All refused`, description: 'd', triggerEvent: 'test.event', autoApprove: true,
      steps: [{ toolName: 'people_assign_task', description: 'Assign', role: 'operations', inputMapping: () => ({ taskType: 'ProjectTask', taskId: 'x' }) }],
    } as never, {});
    expect(result).toBeNull();
    expect(createPlan).not.toHaveBeenCalled();
    expect(events.emit).not.toHaveBeenCalled();
  });

  it('[KTSW-16] RED-BEFORE: the planner judges wrappers and carried tools; a journey refused only at store time is closed', async () => {
    const { PlannerService } = await import('../src/modules/ai/planner.service');
    const planner = Object.assign(Object.create(PlannerService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} },
      prisma,
      governance: oversight,
      businessGraph: { getSnapshot: vi.fn(async () => ({})), buildContextString: () => '' },
      memory: { buildContextBlock: vi.fn(async () => ({})), buildPromptSection: () => '' },
      blueprint: { getBlueprintContext: vi.fn(async () => null) },
      aiUsage: {
        callAi: vi.fn(async () => ({
          content: JSON.stringify({
            steps: [
              { order: 1, toolName: null, action: 'cortex.execute_tool', inputPayload: { toolName: 'draft_campaign_bundle', toolParams: {} }, riskTier: 2 },
              { order: 2, toolName: 'create_task', action: 'Make a task', inputPayload: { toolName: 'draft_campaign_bundle' }, riskTier: 2 },
            ],
          }),
        })),
      },
    }) as InstanceType<typeof PlannerService>;
    const made = await planner.createPlan(
      ID.bizExec,
      { objective: `${P}planner wrappers`, rawInput: 'x', urgency: 'normal', scope: ['x'], modules: ['crm'], actionCandidates: [], missingInfo: [], clarificationNeeded: false } as never,
      ID.owner,
    );
    const stored = await db.aiPlanStep.findMany({ where: { planId: made.id }, orderBy: { order: 'asc' }, select: { toolName: true, action: true } });
    expect(stored[0].action).not.toBe('cortex.execute_tool');
    expect(stored[1].toolName).toBeNull();

    const { JourneyOrchestratorService } = await import('../src/modules/ai/journey-orchestrator.service');
    const plans: string[] = [];
    const journeys = Object.assign(Object.create(JourneyOrchestratorService.prototype), {
      logger: { log() {}, warn() {}, error() {}, debug() {} }, prisma, governance: oversight, events: { emit: vi.fn() },
      planner: {
        createPlan: vi.fn(async (businessId: string, intent: { objective: string }) => {
          const plan = await db.aiPlan.create({ data: { businessId, objective: intent.objective, rawInput: 'x', urgency: 'normal', scope: ['x'], modules: [], maxRiskTier: 1, status: 'draft' } });
          plans.push(plan.id);
          return { id: plan.id };
        }),
      },
    }) as InstanceType<typeof JourneyOrchestratorService>;
    // Step 0's arguments are gated only once step 1 is known to be skipped (its marker lands after the pre-screen).
    const result = await journeys.executeJourney(ID.bizExec, {
      key: `${P}journey_late_refusal`, name: `${P}Late refusal`, description: 'd', triggerEvent: 'test.event', autoApprove: true,
      steps: [
        { toolName: 'people_assign_task', description: 'Assign', role: 'operations',
          inputMapping: (_p: unknown, prev: Array<{ stepIndex?: number }>) => (prev.some((r) => r.stepIndex === 1) ? { taskType: 'ProjectTask', taskId: 'x' } : { taskId: 'x' }) },
        { toolName: 'draft_campaign_bundle', description: 'Hidden', role: 'operations', inputMapping: () => ({}) },
      ],
    } as never, {});
    expect(result).toBeNull();
    expect(plans).toHaveLength(1);
    const plan = await db.aiPlan.findUnique({ where: { id: plans[0] }, select: { status: true } });
    expect(plan?.status).not.toBe('draft');
    const instance = await db.journeyInstance.findFirst({ where: { planId: plans[0] }, select: { status: true } });
    expect(instance?.status).not.toBe('running');
  });

  it('[KTSW-08] RED-BEFORE: a template step for a hidden-module write is not stored, nor a step that depends on it; an all-refused template answers 400 and writes no plan; a READ step is kept where the module has rows', async () => {
    const step = (order: number, toolName: string, module: string, dependsOnOrders: number[] = []) => ({
      order, toolName, module, action: `${P}${toolName}`, description: 'd', riskTier: 1, dependsOnOrders, inputPayload: {}, expectedBenefit: 'b',
    });
    const mixed: WorkflowTemplate = {
      key: `${P}mixed`, name: `${P}Mixed template`, description: 'd', category: 'crm',
      steps: [
        step(1, 'crm_create_contact', 'crm'),
        step(2, 'projects_create_task', 'projects'),
        step(3, 'create_task', 'crm', [2]),
        step(4, 'projects_list', 'projects', [1]),
      ],
    };
    const allHidden: WorkflowTemplate = {
      key: `${P}hidden`, name: `${P}Hidden template`, description: 'd', category: 'crm',
      steps: [step(1, 'projects_create_task', 'projects'), step(2, 'draft_campaign_bundle', 'marketing')],
    };
    const lookup = vi.spyOn(templates, 'getTemplate').mockImplementation((key: string) => (key === mixed.key ? mixed : key === allHidden.key ? allHidden : undefined));
    try {
      const plansBefore = await db.aiPlan.count({ where: { businessId: ID.bizClean } });
      const clean = await templates.instantiateWorkflow(ID.bizClean, mixed.key, ID.owner);
      const cleanSteps = await db.aiPlanStep.findMany({ where: { planId: clean.planId }, orderBy: { order: 'asc' }, select: { toolName: true, dependsOn: true } });
      expect(cleanSteps.map((s) => s.toolName)).toEqual(['crm_create_contact']);

      await expect(templates.instantiateWorkflow(ID.bizClean, allHidden.key, ID.owner)).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining(allHidden.name),
      });
      expect(await db.aiPlan.count({ where: { businessId: ID.bizClean } })).toBe(plansBefore + 1);

      const withRows = await templates.instantiateWorkflow(ID.bizTpl, mixed.key, ID.owner);
      const rowSteps = await db.aiPlanStep.findMany({ where: { planId: withRows.planId }, orderBy: { order: 'asc' }, select: { id: true, toolName: true, dependsOn: true, order: true } });
      expect(rowSteps.map((s) => s.toolName)).toEqual(['crm_create_contact', 'projects_list']);
      expect(rowSteps[1].dependsOn).toEqual([rowSteps[0].id]);
    } finally {
      lookup.mockRestore();
    }
  });
});
