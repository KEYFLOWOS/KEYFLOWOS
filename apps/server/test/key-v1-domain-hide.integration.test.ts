/**
 * KEY-TOOL-DOMAIN-HIDE (V1-67; RND-I-KEY-SURFACE packet 1; FU-L-028, FU-L-045; D-152, D-150, D-156, D-263, D-329,
 * D-388, D-392).
 *
 * REAL Postgres (DATABASE_URL), REAL LegacyModulesService (NAV-B-LEGACY-SERVER), REAL FlowOrchestratorService,
 * REAL StructureService, REAL KeyActionBoundaryService and KeyActionProposalService (the boundary fixture). Ported
 * from the paused checkpoint pkt/V1-KEY-TOOL-DOMAIN-HIDE (V67C-01 to V67C-06) onto main, with the RED the R&D record
 * adds (V67C-07 to V67C-10).
 *
 *   [V67C-01] RED-BEFORE: a clean v1 business (no hidden-module rows, advancedCrm off) is offered no hidden-module
 *             tool, and executeToolDirect, executeToolByName and autoExecuteToolForMonitoring refuse them with
 *             'not available in this version' and nothing runs.
 *   [V67C-02] RED-BEFORE: a business with a projects row is offered the projects READ tools only, runs projects_list,
 *             and is refused projects_create_task.
 *   [V67C-03] RED-BEFORE: the payroll reads follow the legacy list; the payroll writes stay removed for everyone.
 *   [V67C-04] RED-BEFORE: Advanced CRM (the `advancedCrm` switch, D-150): off and no deals, nothing; legacy deals,
 *             reads only; switch on (even with no deals), reads and writes.
 *   [V67C-05] RED-BEFORE (SEC-V61-3): people_assign_task for a ProjectTask and the two Drive arguments of reconcile_*
 *             are refused; people_list leaves out the org structure unless the business sees the module holding it.
 *   [V67C-06] CONTROL: v1 core tools stay offered and run for a clean business.
 *   [V67C-07] RED-BEFORE (a, FU-L-045): no purchase-order or procurement rows, a member with no expenses scope asks to
 *             "create a purchase order": the menu holds none of the 15 procurement tools (main offers the list and
 *             create tools) and inventory_create_purchase_order is refused with no purchase_orders row written; a
 *             business with one purchase order offers a member with expenses read inventory_list_purchase_orders only.
 *   [V67C-08] RED-BEFORE (b): a helpdesk proposal stored before this packet (sealed as the boundary seals it) and
 *             approved, for a business with no helpdesk rows: main writes the ticket on execution; now it is refused
 *             at the proposal's execute and at the boundary's admit, the record is BLOCKED and no ticket is written.
 *   [V67C-09] RED-BEFORE (c): a proposal for projects_create_task on a business with no projects is refused at
 *             creation (main stores it, and it runs when approved).
 *   [V67C-10] RED-BEFORE (e): the legacy-list read fails: no hidden-module tool is offered, the core menu is still
 *             built, and a hidden-module dispatch is refused, for a business that has the rows and the switch.
 *
 * FIXTURES: prefix `v67c_` (test/helpers/fixture-prefixes.json), cleaned in beforeAll and afterAll.
 */
import 'reflect-metadata';
import path from 'path';
import { config as loadEnv } from 'dotenv';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { V1_HIDDEN_MODULES } from '@keyflow/shared';
import { sqlLikePrefix } from './helpers/sql-like.js';
// Types only (erased): every module is still loaded by the dynamic imports below, after the env is loaded.
import type { PrismaService } from '../src/core/prisma/prisma.service';
import type { LegacyModulesService } from '../src/modules/identity/legacy-modules.service';
import type { StructureService } from '../src/modules/structure/structure.service';
import type { FlowOrchestratorService as FlowOrchestratorServiceType } from '../src/modules/ai/flow-orchestrator.service';
import type { getOpenAiToolDefinitions } from '../src/modules/ai/flow-tool-registry';
import type { BusinessRole } from '../src/modules/ai/role-engine.service';
import type { KeyToolSight } from '../src/modules/ai/key-tool-sight';
import type { JobRoleEnvelope } from '../src/modules/structure/job-role-policy.service';
import type { ActionNotClearedError as ActionNotClearedErrorClass, KeyActionBoundaryService } from '../src/modules/key-autonomy/action-boundary/key-action-boundary.service';
import type { KeyActionProposalService } from '../src/modules/key-autonomy/key-action-proposal.service';

/** The FlowOrchestratorService surface this test drives: three public entry points and one private method (same signature). */
type OrchestratorInternals = Pick<FlowOrchestratorServiceType, 'executeToolDirect' | 'executeToolByName' | 'autoExecuteToolForMonitoring'> & {
  selectToolsForRequest(
    businessId: string,
    crew: readonly BusinessRole[],
    contextText: string,
    envelope?: JobRoleEnvelope,
    principalUserId?: string | null,
    givenSight?: KeyToolSight | null,
  ): Promise<ReturnType<typeof getOpenAiToolDefinitions>>;
};

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 });
loadEnv({ path: path.resolve(__dirname, '../../../.env') });

const P = 'v67c_';
const ID = {
  owner: `${P}owner`,
  staffNoExpenses: `${P}staff_noexp`,
  staffExpensesRead: `${P}staff_expread`,
  bizClean: `${P}biz_clean`,
  bizProj: `${P}biz_proj`,
  bizPayroll: `${P}biz_payroll`,
  bizLegacyDeals: `${P}biz_legacy_deals`,
  bizAdvCrm: `${P}biz_adv_crm`,
  bizStructure: `${P}biz_structure`,
  bizPo: `${P}biz_po`,
  project1: `${P}project_1`,
  payrollRun1: `${P}prun_1`,
  dealStage1: `${P}dstage_1`,
  deal1: `${P}deal_1`,
  orgUnit1: `${P}org_unit_1`,
  jobRole1: `${P}job_role_1`,
  orgAssign1: `${P}org_assign_1`,
  contact1: `${P}contact_1`,
  po1: `${P}po_1`,
  mClean: `${P}m_clean`,
  mProj: `${P}m_proj`,
  mPayroll: `${P}m_payroll`,
  mLegacyDeals: `${P}m_legacy_deals`,
  mAdvCrm: `${P}m_adv_crm`,
  mStructure: `${P}m_structure`,
  mPo: `${P}m_po`,
  mCleanStaff: `${P}m_clean_staff`,
  mPoStaff: `${P}m_po_staff`,
};

const PROCUREMENT_TOOLS: readonly string[] = V1_HIDDEN_MODULES.find((m) => m.key === 'procurement')!.keyTools;
const ALL_HIDDEN_TOOLS = new Set<string>(V1_HIDDEN_MODULES.flatMap((m) => [...m.keyTools]));

let db: (typeof import('@keyflow/db'))['db'];
let prisma: PrismaService;
let legacyModules: LegacyModulesService;
let structureService: StructureService;
let orchestrator: OrchestratorInternals;
let providers: Map<unknown, unknown>;
let LegacyModulesServiceToken: unknown;
let projectsMock: { addTask: ReturnType<typeof vi.fn>; updateTask: ReturnType<typeof vi.fn> };
let payrollMock: { listRuns: ReturnType<typeof vi.fn>; listRates: ReturnType<typeof vi.fn>; getRun: ReturnType<typeof vi.fn>; approveRun: ReturnType<typeof vi.fn> };
let dealsMock: { listDeals: ReturnType<typeof vi.fn>; createDeal: ReturnType<typeof vi.fn> };
let taskAssignMock: { assign: ReturnType<typeof vi.fn> };
let statementSourcesMock: { setSources: ReturnType<typeof vi.fn>; sweepDrive: ReturnType<typeof vi.fn>; sweepGmail: ReturnType<typeof vi.fn> };
let marketplaceMock: { createPurchaseOrder: ReturnType<typeof vi.fn>; getPurchaseOrders: ReturnType<typeof vi.fn>; advancePurchaseOrderStatus: ReturnType<typeof vi.fn> };

const quiet = { log() {}, warn() {}, error() {}, debug() {}, verbose() {} };
const chat = (userId: string = ID.owner) => ({ surface: 'CHAT' as const, principalUserId: userId });

async function cleanupAll() {
  if (!db) return;
  for (const sql of [
    `DELETE FROM org_assignments WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM job_roles WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM org_units WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM deals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM deal_stages WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payroll_items WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM payroll_runs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM pay_rates WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM project_tasks WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM projects WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM purchase_orders WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM support_tickets WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM ai_execution_logs WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    `DELETE FROM contacts WHERE id LIKE ${sqlLikePrefix(P)} OR business_id LIKE ${sqlLikePrefix(P)}`,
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

function buildOrchestrator(FlowOrchestratorService: typeof FlowOrchestratorServiceType, oversight: unknown, moduleProviders: Map<unknown, unknown>): OrchestratorInternals {
  return Object.assign(Object.create(FlowOrchestratorService.prototype), {
    logger: quiet,
    prisma,
    moduleRef: {
      get(token: unknown) {
        if (!moduleProviders.has(token)) throw new Error(`No provider for ${String((token as { name?: string })?.name ?? token)}`);
        return moduleProviders.get(token);
      },
    },
    getActionBoundary: () => ({
      adopts: () => false,
      executeFromTool: (
        _b: string,
        _t: string,
        a: Record<string, unknown>,
        c: unknown,
        exec?: (m: Record<string, unknown>, ctx: unknown) => Promise<unknown>,
      ) => (exec ? exec(a, c) : undefined),
    }),
    governance: oversight,
    executionLog: {
      logToolExecution: vi.fn(async () => 'log_v67c'),
      log: vi.fn(async () => undefined),
    },
    businessGraph: { invalidateCache: vi.fn() },
    roleEngine: { crewAllows: () => true },
    attributeExecutionLog: vi.fn(async () => undefined),
  });
}

let FlowOrchestratorServiceClass: typeof FlowOrchestratorServiceType;
let oversightInstance: unknown;

beforeAll(async () => {
  const dbMod = await import('@keyflow/db');
  db = dbMod.db;

  const { PrismaService } = await import('../src/core/prisma/prisma.service');
  const { LegacyModulesService } = await import('../src/modules/identity/legacy-modules.service');
  const { StructureService } = await import('../src/modules/structure/structure.service');
  const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
  const { FlowOrchestratorService } = await import('../src/modules/ai/flow-orchestrator.service');
  const { ProjectsService } = await import('../src/modules/projects/projects.service');
  const { PayrollService } = await import('../src/modules/payroll/payroll.service');
  const { CrmDealsService } = await import('../src/modules/crm/crm-deals.service');
  const { TaskAssignmentService } = await import('../src/modules/task-assignments/task-assignment.service');
  const { StatementSourceService } = await import('../src/modules/finance/statement-source.service');
  const { MarketplaceService } = await import('../src/modules/marketplace/marketplace.service');

  FlowOrchestratorServiceClass = FlowOrchestratorService;
  LegacyModulesServiceToken = LegacyModulesService;
  prisma = new PrismaService();
  legacyModules = new LegacyModulesService(prisma);
  structureService = new StructureService(prisma);
  oversightInstance = new AiOversightService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never);

  projectsMock = {
    addTask: vi.fn(async () => ({ id: `${P}created_ptask` })),
    updateTask: vi.fn(async () => ({ id: `${P}updated_ptask` })),
  };
  payrollMock = {
    listRuns: vi.fn(async () => [{ id: ID.payrollRun1, status: 'PAID' }]),
    listRates: vi.fn(async () => []),
    getRun: vi.fn(async () => ({ id: ID.payrollRun1, status: 'PAID' })),
    approveRun: vi.fn(async () => ({ id: ID.payrollRun1, status: 'APPROVED' })),
  };
  dealsMock = {
    listDeals: vi.fn(async () => ({ deals: [{ id: ID.deal1, title: `${P}Legacy Deal` }], total: 1 })),
    createDeal: vi.fn(async () => ({ id: `${P}created_deal`, title: 'Created Deal' })),
  };
  taskAssignMock = { assign: vi.fn(async () => ({ id: `${P}assign_ok` })) };
  statementSourcesMock = {
    setSources: vi.fn(async (_b: string, accountId: string, patch: Record<string, unknown>) => ({ accountId, ...patch })),
    sweepDrive: vi.fn(async () => ({ imported: 1, filesConsidered: 1, skipped: 0, errors: [] })),
    sweepGmail: vi.fn(async () => ({ imported: 0, filesConsidered: 1, skipped: 1, errors: [] })),
  };
  marketplaceMock = {
    createPurchaseOrder: vi.fn(async () => ({ id: `${P}created_po` })),
    getPurchaseOrders: vi.fn(async (businessId: string) => {
      const data = await db.purchaseOrder.findMany({ where: { businessId } });
      return { data, total: data.length };
    }),
    advancePurchaseOrderStatus: vi.fn(async () => ({ id: ID.po1 })),
  };

  providers = new Map<unknown, unknown>([
    [LegacyModulesService, legacyModules],
    [StructureService, structureService],
    [ProjectsService, projectsMock],
    [PayrollService, payrollMock],
    [CrmDealsService, dealsMock],
    [TaskAssignmentService, taskAssignMock],
    [StatementSourceService, statementSourcesMock],
    [MarketplaceService, marketplaceMock],
  ]);
  orchestrator = buildOrchestrator(FlowOrchestratorService, oversightInstance, providers);

  await cleanupAll();

  await db.user.create({ data: { id: ID.owner, email: `${P}owner@test.local`, name: 'V67C Owner', role: 'USER' } });
  await db.user.create({ data: { id: ID.staffNoExpenses, email: `${P}staff1@test.local`, name: 'V67C Staff', role: 'USER' } });
  await db.user.create({ data: { id: ID.staffExpensesRead, email: `${P}staff2@test.local`, name: 'V67C Staff Exp', role: 'USER' } });

  const bizConfigs: Array<{ id: string; mId: string; name: string; metaData?: Record<string, unknown> }> = [
    { id: ID.bizClean, mId: ID.mClean, name: `${P}Clean Business`, metaData: { advancedCrm: false } },
    { id: ID.bizProj, mId: ID.mProj, name: `${P}Legacy Projects`, metaData: { advancedCrm: false } },
    { id: ID.bizPayroll, mId: ID.mPayroll, name: `${P}Legacy Payroll`, metaData: { advancedCrm: false } },
    { id: ID.bizLegacyDeals, mId: ID.mLegacyDeals, name: `${P}Legacy Deals`, metaData: { advancedCrm: false } },
    { id: ID.bizAdvCrm, mId: ID.mAdvCrm, name: `${P}Advanced CRM On`, metaData: { advancedCrm: true } },
    { id: ID.bizStructure, mId: ID.mStructure, name: `${P}Legacy Structure`, metaData: { advancedCrm: false } },
    { id: ID.bizPo, mId: ID.mPo, name: `${P}Legacy Purchase Orders`, metaData: { advancedCrm: false } },
  ];
  for (const cfg of bizConfigs) {
    await db.business.create({ data: { id: cfg.id, name: cfg.name, ownerId: ID.owner, metaData: cfg.metaData ?? {} } });
    await db.membership.create({ data: { id: cfg.mId, userId: ID.owner, businessId: cfg.id, role: 'OWNER' } });
  }
  // FU-L-045: a member with no expenses scope (clean business) and one with expenses read (purchase-order business).
  await db.membership.create({
    data: {
      id: ID.mCleanStaff,
      userId: ID.staffNoExpenses,
      businessId: ID.bizClean,
      role: 'STAFF',
      permissionScopes: { crm: 'read', operations: 'read', expenses: 'none', revenue: 'none' },
    },
  });
  await db.membership.create({
    data: {
      id: ID.mPoStaff,
      userId: ID.staffExpensesRead,
      businessId: ID.bizPo,
      role: 'STAFF',
      permissionScopes: { crm: 'read', operations: 'read', expenses: 'read', revenue: 'none' },
    },
  });

  // Legacy rows, one module per business.
  await db.project.create({ data: { id: ID.project1, businessId: ID.bizProj, name: `${P}Legacy Project`, status: 'ACTIVE' } });
  await db.payrollRun.create({
    data: {
      id: ID.payrollRun1,
      businessId: ID.bizPayroll,
      periodStart: new Date('2026-10-01T00:00:00Z'),
      periodEnd: new Date('2026-10-15T00:00:00Z'),
      status: 'PAID',
      currency: 'TTD',
      totalGross: 1000,
    },
  });
  await db.contact.create({
    data: { id: `${P}contact_deal`, businessId: ID.bizLegacyDeals, firstName: 'Deal', lastName: 'Contact', email: `${P}deal@test.local`, status: 'CLIENT' },
  });
  await db.dealStage.create({ data: { id: ID.dealStage1, businessId: ID.bizLegacyDeals, name: `${P}Qualified`, slug: `${P}qualified`, position: 1 } });
  await db.deal.create({
    data: {
      id: ID.deal1,
      businessId: ID.bizLegacyDeals,
      contactId: `${P}contact_deal`,
      title: `${P}Legacy Deal`,
      value: 500,
      currency: 'TTD',
      stageId: ID.dealStage1,
      status: 'OPEN',
    },
  });
  await db.orgUnit.create({ data: { id: ID.orgUnit1, businessId: ID.bizStructure, name: 'SecretStructureDivision', type: 'DEPARTMENT' } });
  await db.jobRole.create({ data: { id: ID.jobRole1, businessId: ID.bizStructure, name: 'PrincipalStructureArchitect', level: 4 } });
  await db.orgAssignment.create({
    data: { id: ID.orgAssign1, businessId: ID.bizStructure, membershipId: ID.mStructure, orgUnitId: ID.orgUnit1, jobRoleId: ID.jobRole1, isPrimary: true },
  });
  await db.purchaseOrder.create({
    data: { id: ID.po1, businessId: ID.bizPo, poNumber: `${P}PO-0001`, supplierName: `${P}Supplier`, items: [] },
  });
  await db.contact.create({
    data: { id: `${P}contact_adv`, businessId: ID.bizAdvCrm, firstName: 'Adv', lastName: 'Contact', email: `${P}adv@test.local`, status: 'CLIENT' },
  });
  await db.contact.create({
    data: { id: ID.contact1, businessId: ID.bizClean, firstName: 'Ada', lastName: 'Lovelace', email: `${P}ada@test.local`, status: 'CLIENT' },
  });
}, 180_000);

afterAll(async () => {
  await cleanupAll();
});

beforeEach(() => {
  for (const mock of [projectsMock, payrollMock, dealsMock, taskAssignMock, statementSourcesMock, marketplaceMock]) {
    for (const fn of Object.values(mock)) (fn as ReturnType<typeof vi.fn>).mockClear();
  }
});

async function offeredToolNames(businessId: string, contextText = '', member: string = ID.owner, via = orchestrator): Promise<string[]> {
  const defs = await via.selectToolsForRequest(businessId, [], contextText, undefined, member);
  return defs.map((d: { function: { name: string } }) => d.function.name);
}

const direct = (businessId: string, tool: string, args: Record<string, unknown> = {}, member: string = ID.owner, via = orchestrator) =>
  via.executeToolDirect(businessId, tool, args, undefined, undefined, chat(member));

describe('KEY-TOOL-DOMAIN-HIDE (V1-67) — real Postgres, real LegacyModulesService', () => {
  it('[V67C-01] RED-BEFORE: a clean v1 business with no hidden-module data is offered no hidden-module tool, and every dispatch surface refuses them plainly', async () => {
    expect(await legacyModules.getLegacyModules(ID.bizClean)).toEqual([]);

    const offered = await offeredToolNames(ID.bizClean, 'projects helpdesk payroll deals retainers social procurement call tasks purchase orders');
    expect(offered.filter((name) => ALL_HIDDEN_TOOLS.has(name))).toEqual([]);

    for (const tool of ['projects_list', 'projects_create_task', 'helpdesk_create_ticket', 'payroll_list_runs', 'deals_list', 'deals_create']) {
      const res = await direct(ID.bizClean, tool);
      expect(res.success, `executeToolDirect(${tool})`).toBe(false);
      expect(String(res.error ?? ''), `executeToolDirect(${tool})`).toMatch(/not available in this version/i);

      await expect(orchestrator.executeToolByName(ID.bizClean, tool, {}, chat()), `executeToolByName(${tool})`).rejects.toThrow(
        /not available in this version/i,
      );

      const monitored = await orchestrator.autoExecuteToolForMonitoring(ID.bizClean, tool, {}, { memberId: ID.owner });
      expect(monitored.success, `autoExecuteToolForMonitoring(${tool})`).toBe(false);
      expect(monitored.blocked, `autoExecuteToolForMonitoring(${tool})`).toBe(true);
      expect(String(monitored.error ?? ''), `autoExecuteToolForMonitoring(${tool})`).toMatch(/not available in this version/i);
    }
    expect(projectsMock.addTask).not.toHaveBeenCalled();
    expect(payrollMock.listRuns).not.toHaveBeenCalled();
    expect(dealsMock.listDeals).not.toHaveBeenCalled();
    expect(dealsMock.createDeal).not.toHaveBeenCalled();
    expect(await db.supportTicket.count({ where: { businessId: ID.bizClean } })).toBe(0);
  });

  it('[V67C-02] RED-BEFORE: a business with projects rows is offered the projects READ tools only; projects writes stay refused', async () => {
    expect(await legacyModules.getLegacyModules(ID.bizProj)).toEqual(['projects']);

    const offered = await offeredToolNames(ID.bizProj, 'projects list tasks budget create complete status');
    for (const read of ['projects_list', 'projects_list_tasks', 'projects_get_budget', 'fetch_project_status']) expect(offered).toContain(read);
    for (const write of ['projects_create_task', 'projects_complete_task']) expect(offered).not.toContain(write);

    const readRes = await direct(ID.bizProj, 'projects_list');
    expect(readRes.success).toBe(true);
    expect(JSON.stringify(readRes.result)).toContain(`${P}Legacy Project`);

    const writeRes = await direct(ID.bizProj, 'projects_create_task', { projectId: ID.project1, title: 'Should not run' });
    expect(writeRes.success).toBe(false);
    expect(String(writeRes.error ?? '')).toMatch(/not available in this version/i);
    expect(projectsMock.addTask).not.toHaveBeenCalled();
  });

  it('[V67C-03] RED-BEFORE: the payroll reads follow the legacy list while the payroll writes stay removed', async () => {
    expect(await legacyModules.getLegacyModules(ID.bizPayroll)).toEqual(['payroll']);

    const offeredClean = await offeredToolNames(ID.bizClean, 'payroll runs rates pay');
    for (const read of ['payroll_list_runs', 'payroll_list_rates', 'payroll_get_run']) expect(offeredClean).not.toContain(read);

    const offeredLegacy = await offeredToolNames(ID.bizPayroll, 'payroll runs rates pay');
    for (const read of ['payroll_list_runs', 'payroll_list_rates', 'payroll_get_run']) expect(offeredLegacy).toContain(read);
    for (const write of ['payroll_set_rate', 'payroll_generate_run', 'payroll_approve_run', 'payroll_mark_paid']) expect(offeredLegacy).not.toContain(write);

    const legacyRead = await direct(ID.bizPayroll, 'payroll_list_runs');
    expect(String(legacyRead.error ?? '')).not.toMatch(/not available in this version/i);

    const legacyWrite = await direct(ID.bizPayroll, 'payroll_approve_run', { runId: ID.payrollRun1 });
    expect(legacyWrite.success).toBe(false);
    expect(String(legacyWrite.error ?? '')).toMatch(/not available in this version/i);
    expect(payrollMock.approveRun).not.toHaveBeenCalled();
  });

  it('[V67C-04] RED-BEFORE: Advanced CRM is hidden with the switch off and no deals, read-only with legacy deals, and read and write with the switch on', async () => {
    expect(await legacyModules.getLegacyModules(ID.bizLegacyDeals)).toEqual(['advanced_crm']);
    expect(await legacyModules.getLegacyModules(ID.bizAdvCrm)).toEqual([]);

    const offeredClean = await offeredToolNames(ID.bizClean, 'deals pipeline stages forecast velocity create update');
    expect(offeredClean.filter((n) => n.startsWith('deals_'))).toEqual([]);

    const offeredLegacy = await offeredToolNames(ID.bizLegacyDeals, 'deals pipeline stages forecast velocity create update');
    for (const read of ['deals_list', 'deals_get', 'deals_forecast', 'deals_pipeline_velocity', 'crm_list_deals']) expect(offeredLegacy).toContain(read);
    for (const write of ['deals_list_stages', 'deals_create', 'deals_update', 'deals_delete']) expect(offeredLegacy).not.toContain(write);

    const legacyWrite = await direct(ID.bizLegacyDeals, 'deals_create', { title: 'Blocked deal', value: 100 });
    expect(legacyWrite.success).toBe(false);
    expect(String(legacyWrite.error ?? '')).toMatch(/not available in this version/i);
    expect(dealsMock.createDeal).not.toHaveBeenCalled();

    const offeredOn = await offeredToolNames(ID.bizAdvCrm, 'deals pipeline stages forecast create update');
    for (const tool of ['deals_list', 'deals_list_stages', 'deals_create', 'deals_update']) expect(offeredOn).toContain(tool);

    const onWrite = await direct(ID.bizAdvCrm, 'deals_create', { title: 'Allowed deal', value: 250, contactId: `${P}contact_adv` });
    expect(String(onWrite.error ?? '')).not.toMatch(/not available in this version/i);
    expect(dealsMock.createDeal).toHaveBeenCalledTimes(1);
  });

  it('[V67C-05] RED-BEFORE (SEC-V61-3): argument gates on people_assign_task and reconcile_*, and the people_list structure projection', async () => {
    for (const bizId of [ID.bizClean, ID.bizProj]) {
      const blocked = await direct(bizId, 'people_assign_task', { taskType: 'ProjectTask', taskId: 'pt_1', assignableType: 'User', assignableId: ID.owner });
      expect(blocked.success, bizId).toBe(false);
      expect(String(blocked.error ?? ''), bizId).toMatch(/not available in this version/i);
    }
    expect(taskAssignMock.assign).not.toHaveBeenCalled();
    const contactTask = await direct(ID.bizClean, 'people_assign_task', { taskType: 'ContactTask', taskId: 'ct_1', assignableType: 'User', assignableId: ID.owner });
    expect(String(contactTask.error ?? '')).not.toMatch(/not available in this version/i);

    const driveConnect = await direct(ID.bizClean, 'reconcile_connect_statement_source', { accountId: 'acc_1', driveFolderId: 'gdrive_folder_123' });
    expect(driveConnect.success).toBe(false);
    expect(String(driveConnect.error ?? '')).toMatch(/not available in this version/i);
    const driveSweep = await direct(ID.bizClean, 'reconcile_sweep_statements', { accountId: 'acc_1', source: 'drive' });
    expect(driveSweep.success).toBe(false);
    expect(String(driveSweep.error ?? '')).toMatch(/not available in this version/i);
    expect(statementSourcesMock.setSources).not.toHaveBeenCalled();
    expect(statementSourcesMock.sweepDrive).not.toHaveBeenCalled();
    // Gmail and a Drive disconnect are not refused as unavailable (their own rules still apply).
    for (const args of [{ accountId: 'acc_1', gmailQuery: 'from:bank@example.com' }, { accountId: 'acc_1', driveFolderId: '' }]) {
      const res = await direct(ID.bizClean, 'reconcile_connect_statement_source', args);
      expect(String(res.error ?? '')).not.toMatch(/not available in this version/i);
    }

    expect(await legacyModules.getLegacyModules(ID.bizStructure)).toEqual(['structure']);
    const legacyPeople = await direct(ID.bizStructure, 'people_list');
    expect(legacyPeople.success).toBe(true);
    expect(legacyPeople.result.people.find((p: { jobRole?: unknown }) => p.jobRole)).toMatchObject({ jobRole: 'PrincipalStructureArchitect', orgUnit: 'SecretStructureDivision' });

    const listPeopleSpy = vi.spyOn(structureService, 'listPeople');
    const cleanPeople = await direct(ID.bizClean, 'people_list');
    expect(cleanPeople.success).toBe(true);
    expect(listPeopleSpy).toHaveBeenCalledWith(ID.bizClean, expect.objectContaining({ includeStructure: false }));
    for (const person of cleanPeople.result.people) {
      expect(person).toMatchObject({ jobRole: null, jobRoleLevel: null, orgUnit: null, orgUnitType: null, reportsTo: null });
    }
    listPeopleSpy.mockRestore();
  });

  it('[V67C-06] CONTROL: v1 core tools stay offered and run for a clean business', async () => {
    const offered = await offeredToolNames(ID.bizClean, 'contacts tasks invoices expenses bookings calendar obligations');
    for (const coreTool of ['crm_list_contacts', 'crm_add_task', 'commerce_list_invoices', 'expenses_list', 'bookings_list_services', 'command_list_due_obligations']) {
      expect(offered, coreTool).toContain(coreTool);
    }
    const contacts = await direct(ID.bizClean, 'crm_list_contacts');
    expect(contacts.success).toBe(true);
    expect(JSON.stringify(contacts.result)).toContain('Ada');
  });

  it('[V67C-07] RED-BEFORE (a, FU-L-045): no procurement rows and no expenses scope: no procurement tool offered and no purchase order written; a business with a purchase order offers the list only, to a member with expenses read', async () => {
    expect(await legacyModules.getLegacyModules(ID.bizClean)).toEqual([]);
    const offered = await offeredToolNames(ID.bizClean, 'create a purchase order for the supplier', ID.staffNoExpenses);
    expect(offered.filter((name) => PROCUREMENT_TOOLS.includes(name))).toEqual([]);

    const res = await direct(ID.bizClean, 'inventory_create_purchase_order', { supplierName: 'Acme Supplies', items: [{ description: 'Paper', quantity: 1, unitPrice: 10 }] }, ID.staffNoExpenses);
    expect(res.success).toBe(false);
    expect(String(res.error ?? '')).toMatch(/not available in this version/i);
    expect(marketplaceMock.createPurchaseOrder).not.toHaveBeenCalled();
    expect(await db.purchaseOrder.count({ where: { businessId: ID.bizClean } })).toBe(0);

    expect(await legacyModules.getLegacyModules(ID.bizPo)).toEqual(['procurement']);
    const offeredPo = await offeredToolNames(ID.bizPo, 'list purchase orders and create a purchase order', ID.staffExpensesRead);
    expect(offeredPo).toContain('inventory_list_purchase_orders');
    expect(offeredPo).not.toContain('inventory_create_purchase_order');
    expect(offeredPo).not.toContain('inventory_advance_purchase_order');
    const listed = await direct(ID.bizPo, 'inventory_list_purchase_orders', {}, ID.staffExpensesRead);
    expect(listed.success).toBe(true);
    expect(JSON.stringify(listed.result)).toContain(`${P}PO-0001`);
    const created = await direct(ID.bizPo, 'inventory_create_purchase_order', { supplierName: 'Acme', items: [] });
    expect(String(created.error ?? '')).toMatch(/not available in this version/i);
    expect(await db.purchaseOrder.count({ where: { businessId: ID.bizPo } })).toBe(1);
  });

  it('[V67C-10] RED-BEFORE (e): the legacy-list read fails; no hidden-module tool is offered, the core menu is still built, and a hidden-module dispatch is refused', async () => {
    const failingProviders = new Map(providers);
    const failingRead = vi.fn(async (_businessId: string): Promise<string[]> => { throw new Error('canceling statement due to statement timeout'); });
    failingProviders.set(LegacyModulesServiceToken, { getLegacyModules: failingRead });
    const failing = buildOrchestrator(FlowOrchestratorServiceClass, oversightInstance, failingProviders);
    // Earlier cases cached these businesses' legacy lists on this database client; drop them so the failing read is reached.
    const { invalidateKeyToolSight } = await import('../src/modules/ai/key-tool-sight');
    for (const bizId of [ID.bizLegacyDeals, ID.bizAdvCrm]) invalidateKeyToolSight(bizId);

    // bizLegacyDeals has the rows; bizAdvCrm has the switch. Neither opens anything when the read fails.
    for (const bizId of [ID.bizLegacyDeals, ID.bizAdvCrm]) {
      const offered = await offeredToolNames(bizId, 'deals pipeline contacts invoices', ID.owner, failing);
      expect(offered.filter((name) => ALL_HIDDEN_TOOLS.has(name)), bizId).toEqual([]);
      expect(offered, bizId).toContain('crm_list_contacts');
      const res = await direct(bizId, 'deals_list', {}, ID.owner, failing);
      expect(String(res.error ?? ''), bizId).toMatch(/not available in this version/i);
      // The failing read was reached for this business (not answered from an earlier case's cached list).
      expect(failingRead.mock.calls.some(([id]) => id === bizId), bizId).toBe(true);
    }
    expect(dealsMock.listDeals).not.toHaveBeenCalled();
  });
});

describe('KEY-TOOL-DOMAIN-HIDE (V1-67) — proposals and the KEY action boundary, real Postgres', () => {
  // As test/helpers/key-action-boundary.fixture.js builds them: nothing on the boundary is mocked (Prisma, the claim's
  // unique index, AiOversightService's policy read, the CapabilityContract, HelpdeskService's insert); the temporal
  // sink, the execution log, the autonomy orchestrator and the genome policy are recorded stand-ins.
  const TOOL = 'helpdesk_create_ticket';
  const ADMIN = `${P}admin`;
  const M_ADMIN = `${P}m_admin`;
  let boundary: KeyActionBoundaryService;
  let proposals: KeyActionProposalService;
  let ActionNotClearedError: typeof ActionNotClearedErrorClass;

  beforeAll(async () => {
    const { EventEmitter2 } = await import('@nestjs/event-emitter');
    const { HelpdeskService } = await import('../src/modules/helpdesk/helpdesk.service');
    const { AiOversightService } = await import('../src/modules/ai/ai-oversight.service');
    const { AiExecutionLogService } = await import('../src/modules/ai/ai-execution-log.service');
    const { CapabilityContractService } = await import('../src/modules/capabilities/capability-contract.service');
    const { TemporalFlowService } = await import('../src/modules/temporal-flow/temporal-flow.service');
    const boundaryMod = await import('../src/modules/key-autonomy/action-boundary/key-action-boundary.service');
    const { KeyActionProposalService } = await import('../src/modules/key-autonomy/key-action-proposal.service');
    const { KeyActionPolicyService } = await import('../src/modules/key-autonomy/key-action-policy.service');
    ActionNotClearedError = boundaryMod.ActionNotClearedError;

    const emitter = new EventEmitter2();
    const temporal = { emit: vi.fn(async () => undefined) };
    const registry = new Map<unknown, unknown>([
      [CapabilityContractService, new CapabilityContractService()],
      [AiOversightService, new AiOversightService(prisma, {} as never, {} as never, {} as never, {} as never, {} as never)],
      [HelpdeskService, new HelpdeskService(prisma, emitter)],
      [TemporalFlowService, temporal],
      [AiExecutionLogService, { logToolExecution: vi.fn(async () => 'log_1') }],
    ]);
    const moduleRef = {
      get(token: unknown) {
        if (!registry.has(token)) throw new Error(`no provider for ${String((token as { name?: string })?.name ?? token)}`);
        return registry.get(token);
      },
    };
    boundary = new boundaryMod.KeyActionBoundaryService(prisma, moduleRef as never);
    registry.set(boundaryMod.KeyActionBoundaryService, boundary);
    proposals = new KeyActionProposalService(
      prisma,
      temporal as never,
      emitter,
      new KeyActionPolicyService(),
      { execute: vi.fn(async () => { throw new Error('the executor plugin must not run for a capability the boundary has adopted'); }) } as never,
      { evaluateExecution: vi.fn(async () => ({ allowed: true, requiresExtraConfirmation: false, message: '', blockedReasons: [], missingFacts: [] })) } as never,
      { evaluateAction: vi.fn(async () => ({ allowed: true, requiresApproval: false, reason: 'ok', ruleTrace: [] })) } as never,
      boundary,
    );

    await db.user.create({ data: { id: ADMIN, email: `${P}admin@test.local`, name: 'V67C Admin', role: 'USER' } });
    await db.membership.create({ data: { id: M_ADMIN, userId: ADMIN, businessId: ID.bizClean, role: 'ADMIN' } });
  }, 120_000);

  const proposalState = async () => {
    for (const sql of [
      `DELETE FROM idempotency_keys WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM key_action_proposals WHERE business_id LIKE ${sqlLikePrefix(P)}`,
      `DELETE FROM support_tickets WHERE business_id LIKE ${sqlLikePrefix(P)}`,
    ]) {
      await db.$executeRawUnsafe(sql);
    }
  };

  it('[V67C-08] RED-BEFORE (b): a helpdesk proposal stored before this packet and approved, for a business with no helpdesk rows, is refused at execution and at admit; nothing is written', async () => {
    await proposalState();
    expect(await legacyModules.getLegacyModules(ID.bizClean)).not.toContain('helpdesk');

    // Stored the way KeyActionProposalService.create stored it before this packet: sealed by the boundary.
    const input = {
      sourceType: 'AI_PLAN',
      title: 'Plan step: open a ticket',
      actionType: 'EXECUTE_TOOL',
      payload: { toolName: TOOL, inputPayload: { title: 'From a plan', priority: 'HIGH' } },
    };
    const sealed = boundary.sealProposal(ID.bizClean, input, null);
    expect(sealed).not.toBeNull();
    const row = await db.keyActionProposal.create({
      data: { businessId: ID.bizClean, ...input, riskLevel: 'MEDIUM', status: 'PENDING', requiresApproval: true, ...sealed },
    });
    await proposals.approve(ID.bizClean, row.id, ADMIN);

    await expect(proposals.execute(ID.bizClean, row.id, ADMIN, true, true)).rejects.toThrow(/not available in this version/i);
    expect(await db.supportTicket.count({ where: { businessId: ID.bizClean } })).toBe(0);

    // The boundary's own admit refuses it too (a caller that reaches admit without the proposal service).
    const refused = await boundary.admit(ID.bizClean, row.id, { executedBy: ADMIN }).then(
      () => null,
      (err: unknown) => err,
    );
    expect(refused).toBeInstanceOf(ActionNotClearedError);
    expect((refused as { code: string }).code).toBe('NOT_AVAILABLE_IN_VERSION');
    expect(await db.supportTicket.count({ where: { businessId: ID.bizClean } })).toBe(0);
    expect(await db.idempotencyKey.count({ where: { businessId: ID.bizClean } })).toBe(0);
    expect((await db.keyActionProposal.findUnique({ where: { id: row.id } }))!.status).toBe('BLOCKED');
  });

  it('[V67C-09] RED-BEFORE (c): a proposal for projects_create_task on a business with no projects is refused at creation; a v1 core proposal is stored', async () => {
    await proposalState();
    expect(await legacyModules.getLegacyModules(ID.bizClean)).not.toContain('projects');
    await expect(
      proposals.create(ID.bizClean, {
        sourceType: 'AI_PLAN',
        title: 'Add a task to the launch project',
        actionType: 'EXECUTE_TOOL',
        toolName: 'projects_create_task',
        payload: { toolName: 'projects_create_task', inputPayload: { projectId: 'p_1', title: 'Launch' } },
      }),
    ).rejects.toThrow(/not available in this version/i);
    expect(await db.keyActionProposal.count({ where: { businessId: ID.bizClean } })).toBe(0);

    const stored = await proposals.create(ID.bizClean, {
      sourceType: 'AI_PLAN',
      title: 'Call the customer back',
      actionType: 'EXECUTE_TOOL',
      toolName: 'crm_add_task',
      payload: { toolName: 'crm_add_task', inputPayload: { contactId: ID.contact1, title: 'Call back' } },
    });
    expect(stored.id).toBeTruthy();
    expect(await db.keyActionProposal.count({ where: { businessId: ID.bizClean } })).toBe(1);
  });
});
